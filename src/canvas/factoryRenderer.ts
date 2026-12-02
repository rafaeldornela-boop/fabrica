import { SimulationEngine } from '../engine/simulation';
import { FacilityState, FacilityType, MachineId, WorkerId, WorkerState } from '../engine/types';
import { IsoCamera, worldToScreen } from './isoMath';
import {
  drawIsoBox,
  drawIsoCylinder,
  drawIsoFloorRect,
  drawIsoText,
  drawShadowEllipse,
  fillPolygon,
} from './lowPolyPrimitives';

export type SelectedEntity =
  | { kind: 'machine'; machineId: MachineId; openTalk?: boolean }
  | { kind: 'worker'; workerId: WorkerId; machineId: MachineId }
  | { kind: 'employee'; employeeId: string }
  | { kind: 'raw_stock' }
  | { kind: 'dispatch_stock' }
  | { kind: 'vehicle' }
  | { kind: 'facility'; facilityId: string };

export interface PickTarget {
  kind: SelectedEntity['kind'];
  machineId?: MachineId;
  workerId?: WorkerId;
  employeeId?: string;
  facilityId?: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export function getEntityKey(
  entity: Pick<PickTarget, 'kind' | 'machineId' | 'workerId' | 'employeeId' | 'facilityId'> | null
): string | null {
  if (!entity) return null;
  switch (entity.kind) {
    case 'machine':
      return `machine:${entity.machineId ?? ''}`;
    case 'worker':
      return `worker:${entity.workerId ?? ''}`;
    case 'employee':
      return `employee:${entity.employeeId ?? ''}`;
    case 'facility':
      return `facility:${entity.facilityId ?? ''}`;
    default:
      return entity.kind;
  }
}

export interface RenderContextState {
  selectedEntity: SelectedEntity | null;
  hoveredEntityKey: string | null;
  observingMachineId: MachineId | null;
  isTitleScreen: boolean;
  realTimeSec: number;
}

let cachedBgWidth = 0;
let cachedBgHeight = 0;
let cachedBgGradient: CanvasGradient | null = null;

export function renderFactoryDiorama(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): PickTarget[] {
  // Fundo arquitetônico industrial com vinheta suave (gradiente em cache)
  if (!cachedBgGradient || cachedBgWidth !== width || cachedBgHeight !== height) {
    const bg = ctx.createRadialGradient(
      width * 0.52,
      height * 0.44,
      30,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.82
    );
    bg.addColorStop(0, '#1e2733');
    bg.addColorStop(0.6, '#141a24');
    bg.addColorStop(1, '#0c1017');
    cachedBgGradient = bg;
    cachedBgWidth = width;
    cachedBgHeight = height;
  }
  ctx.fillStyle = cachedBgGradient;
  ctx.fillRect(0, 0, width, height);

  // Laje de concreto extrudada + sombra projetada
  drawDioramaBaseSlab(ctx, cam, engine.management.expansionLevel);

  // Paredes cutaway industriais e claraboias com feixes de luz natural
  drawCutawayWallsAndSunbeams(ctx, cam);

  // Marcações de piso por setor
  drawSectorFloorMarkings(ctx, cam, uiState);

  // Painter's sort por profundidade (wx + wy crescente)
  const drawables: Array<{ depth: number; draw: () => void }> = [];
  const pickTargets: PickTarget[] = [];

  drawables.push({
    depth: 3.9,
    draw: () => {
      const box = drawRawStockPallet(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'raw_stock', bounds: box });
    },
  });

  drawables.push({
    depth: 5.6,
    draw: () => {
      const box = drawPressMachine(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'machine', machineId: 'press', bounds: box });
    },
  });

  drawables.push({
    depth: 8.05,
    draw: () => drawConveyorBelt1(ctx, cam, engine, uiState),
  });

  drawables.push({
    depth: 10.2,
    draw: () => drawScrapBin(ctx, cam, engine.scrappedAtAssembly),
  });

  drawables.push({
    depth: 10.6,
    draw: () => {
      const box = drawAssemblyMachine(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'machine', machineId: 'assembly', bounds: box });
    },
  });

  drawables.push({
    depth: 13.0,
    draw: () => drawConveyorBelt2(ctx, cam, engine, uiState),
  });

  drawables.push({
    depth: 15.25,
    draw: () => {
      const box = drawPackagingMachine(ctx, cam, engine, uiState);
      pickTargets.push({
        kind: 'machine',
        machineId: 'packaging',
        bounds: box,
      });
    },
  });

  drawables.push({
    depth: 17.55,
    draw: () => {
      const box = drawDispatchPallet(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'dispatch_stock', bounds: box });
    },
  });

  drawables.push({
    depth: 20.6,
    draw: () => {
      const box = drawDeliveryVehicle(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'vehicle', bounds: box });
    },
  });

  engine.management.facilities.forEach((facility, index) => {
    const placement = getFacilityPlacement(facility, index, engine.management.facilities);
    drawables.push({
      depth: placement.x + placement.y + 0.2,
      draw: () => {
        const box = drawFacilityBuilding(ctx, cam, facility, placement, uiState);
        pickTargets.push({ kind: 'facility', facilityId: facility.id, bounds: box });
      },
    });
  });

  // Equipe administrativa e técnica aparece nos departamentos correspondentes.
  const additionalStaff = engine.management.employees.filter((employee) => employee.active && employee.shift === engine.management.activeShift && !employee.linkedWorkerId);
  additionalStaff.forEach((employee, staffIndex) => {
    const placement = getStaffPlacement(employee.role, staffIndex, engine.management.facilities);
    if (!placement) return;
    const onBreak = ['coffee_break', 'chatting', 'bathroom'].includes(employee.breakBehavior ?? 'working');
    const breakSpot = employee.breakBehavior === 'coffee_break' ? { x: 4.7, y: 8.8 } : employee.breakBehavior === 'chatting' ? { x: 5.5, y: 7.7 } : { x: 10.7, y: 5.8 };
    const position = onBreak ? breakSpot : placement;
    drawables.push({ depth: position.x + position.y + 0.28, draw: () => {
      const bounds = drawManagementEmployee(ctx, cam, employee, position.x, position.y, uiState);
      pickTargets.push({ kind: 'employee', employeeId: employee.id, bounds });
    } });
  });

  (['marcos', 'clara', 'tiago'] as WorkerId[]).forEach((wid) => {
    const assignedEmployee = engine.management.employees.find((employee) => employee.active && employee.shift === engine.management.activeShift && employee.linkedWorkerId === wid);
    const w = engine.workers[wid];
    if (!assignedEmployee) {
      // Marca visualmente no piso que o posto está sem operador no turno atual
      if (!uiState.isTitleScreen) {
        drawables.push({
          depth: w.x + w.y - 0.1,
          draw: () => drawEmptyOperatorSpot(ctx, cam, w.x, w.y, uiState.realTimeSec),
        });
      }
      return;
    }
    const displayWorker: WorkerState = { ...w, name: assignedEmployee.name, competence: assignedEmployee.skill / 100, initiative: assignedEmployee.initiative / 100, reliability: assignedEmployee.reliability / 100 };
    drawables.push({
      depth: w.x + w.y,
      draw: () => {
        const box = drawWorker(ctx, cam, displayWorker, engine, uiState);
        pickTargets.push({
          kind: 'worker',
          machineId: w.machineId,
          workerId: wid,
          bounds: box,
        });
      },
    });
  });

  drawables.sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < drawables.length; i++) {
    drawables[i].draw();
  }

  // Pulsos ambientais (fumaça de óleo, faíscas discretas, arcos de impacto)
  drawVisualPulses(ctx, cam, engine);

  // Rótulos limpos das estações (ocultos na tela inicial para manter composição pura)
  if (!uiState.isTitleScreen) {
    drawMachineLabels(ctx, cam, engine, uiState);
  }

  // Retícula discreta quando o jogador está usando "Observar de perto"
  if (uiState.observingMachineId && !uiState.isTitleScreen) {
    drawObservationReticle(ctx, cam, uiState.observingMachineId, uiState.realTimeSec);
  }

  return pickTargets;
}

function drawDioramaBaseSlab(ctx: CanvasRenderingContext2D, cam: IsoCamera, expansionLevel: number): void {
  // Sombra suave abaixo da plataforma
  const s0 = worldToScreen(cam, 0.2, 0.2, -0.58);
  const s1 = worldToScreen(cam, 12.2, 0.2, -0.58);
  const s2 = worldToScreen(cam, 12.2, 10.2, -0.58);
  const s3 = worldToScreen(cam, 0.2, 10.2, -0.58);
  fillPolygon(ctx, [s0, s1, s2, s3], 'rgba(3, 6, 11, 0.52)');

  // Bloco de concreto da fábrica
  drawIsoBox(ctx, cam, 0, 0, -0.46, 12, 10, 0.46, {
    top: '#2c3543',
    right: '#1e2530',
    left: '#151b24',
    stroke: 'rgba(255, 255, 255, 0.05)',
  });

  // Faixa de segurança perimetral sutil na borda frontal
  drawIsoFloorRect(
    ctx,
    cam,
    0.15,
    9.72,
    11.7,
    0.16,
    0.005,
    'rgba(229, 154, 36, 0.24)'
  );

  // Baia de carga frontal-direita para o veículo de entrega
  drawIsoBox(ctx, cam, 9.25, 10.0, -0.46, 2.55, 1.05, 0.42, {
    top: '#242c38',
    right: '#19202a',
    left: '#121821',
    stroke: 'rgba(255, 255, 255, 0.04)',
  });
  drawIsoFloorRect(
    ctx,
    cam,
    9.38,
    10.06,
    2.28,
    0.9,
    -0.03,
    'rgba(229, 177, 67, 0.06)',
    'rgba(229, 177, 67, 0.32)',
    1.1
  );

  // Grade de juntas de dilatação do piso
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  for (let gx = 1; gx < 12; gx++) {
    const a = worldToScreen(cam, gx, 0, 0.004);
    const b = worldToScreen(cam, gx, 10, 0.004);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let gy = 1; gy < 10; gy++) {
    const a = worldToScreen(cam, 0, gy, 0.004);
    const b = worldToScreen(cam, 12, gy, 0.004);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Novos módulos de terreno são anexados à direita sem deslocar a linha de produção original.
  for (let level = 0; level < expansionLevel; level++) {
    const x = 12 + level * 4;
    drawIsoBox(ctx, cam, x, 0, -0.46, 4, 10, 0.46, {
      top: '#303b4a', right: '#202936', left: '#171f2b',
      stroke: 'rgba(255,255,255,0.05)',
    });
    drawIsoFloorRect(ctx, cam, x + 0.12, 0.12, 3.76, 9.76, 0.004, 'rgba(105,128,151,0.035)', 'rgba(160,178,198,0.10)', 1);
    for (let gx = 1; gx < 4; gx++) {
      const a = worldToScreen(cam, x + gx, 0, 0.004);
      const b = worldToScreen(cam, x + gx, 10, 0.004);
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    drawIsoText(ctx, cam, x + 2, 0.55, `MÓDULO ${level + 1}`, 'rgba(210,221,233,0.32)', 8);
  }
}

function drawCutawayWallsAndSunbeams(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera
): void {
  // Parede noroeste (wx = 0, wy = 0..10)
  drawIsoBox(ctx, cam, -0.2, 0, 0, 0.2, 10, 2.25, {
    top: '#445166',
    right: '#323d4f',
    left: '#242c39',
  });
  // Rodapé escuro
  drawIsoBox(ctx, cam, -0.02, 0, 0, 0.05, 10, 0.35, {
    top: '#2a3341',
    right: '#212935',
    left: '#1a212b',
  });
  // Janelas altas (parede noroeste)
  drawIsoBox(ctx, cam, -0.04, 1.6, 1.25, 0.06, 2.8, 0.65, {
    top: '#9bcce8',
    right: '#84bada',
    left: '#5c8ead',
  });
  drawIsoBox(ctx, cam, -0.04, 5.6, 1.25, 0.06, 2.8, 0.65, {
    top: '#9bcce8',
    right: '#84bada',
    left: '#5c8ead',
  });

  // Parede nordeste (wy = 0, wx = 0..12)
  drawIsoBox(ctx, cam, 0, -0.2, 0, 12, 0.2, 2.25, {
    top: '#445166',
    right: '#2b3544',
    left: '#273140',
  });
  drawIsoBox(ctx, cam, 0, -0.02, 0, 12, 0.05, 0.35, {
    top: '#2a3341',
    right: '#1e2530',
    left: '#1a212b',
  });
  // Janelas altas (parede nordeste)
  drawIsoBox(ctx, cam, 2.0, -0.04, 1.25, 3.0, 0.06, 0.65, {
    top: '#9bcce8',
    right: '#6ea4c4',
    left: '#84bada',
  });
  drawIsoBox(ctx, cam, 6.8, -0.04, 1.25, 3.0, 0.06, 0.65, {
    top: '#9bcce8',
    right: '#6ea4c4',
    left: '#84bada',
  });

  // Pilares metálicos verticais
  [0, 5.1, 11.74].forEach((px) => {
    drawIsoBox(ctx, cam, px, -0.2, 0, 0.26, 0.26, 2.4, {
      top: '#596980',
      right: '#3f4c60',
      left: '#2d3746',
    });
  });

  // Feixes suaves de luz da manhã projetados das janelas no piso
  drawIsoFloorRect(
    ctx,
    cam,
    0.1,
    1.7,
    2.4,
    2.6,
    0.006,
    'rgba(246, 211, 138, 0.045)'
  );
  drawIsoFloorRect(
    ctx,
    cam,
    5.8,
    0.4,
    3.2,
    2.2,
    0.006,
    'rgba(246, 211, 138, 0.04)'
  );
}

function drawSectorFloorMarkings(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  uiState: RenderContextState
): void {
  const sectors: Array<{
    id: MachineId;
    wx: number;
    wy: number;
    dx: number;
    dy: number;
    accent: string;
    fill: string;
    label: string;
  }> = [
    {
      id: 'press',
      wx: 0.7,
      wy: 1.2,
      dx: 3.3,
      dy: 3.7,
      accent: 'rgba(235, 160, 48, 0.62)',
      fill: 'rgba(235, 160, 48, 0.075)',
      label: '01 PRENSAGEM',
    },
    {
      id: 'assembly',
      wx: 5.5,
      wy: 1.2,
      dx: 4.3,
      dy: 3.8,
      accent: 'rgba(74, 178, 212, 0.58)',
      fill: 'rgba(74, 178, 212, 0.07)',
      label: '02 MONTAGEM',
    },
    {
      id: 'packaging',
      wx: 6.2,
      wy: 6.0,
      dx: 3.2,
      dy: 3.2,
      accent: 'rgba(66, 186, 132, 0.58)',
      fill: 'rgba(66, 186, 132, 0.07)',
      label: '03 EMBALAGEM',
    },
  ];

  const selectedMachineId =
    uiState.selectedEntity?.kind === 'machine'
      ? uiState.selectedEntity.machineId
      : null;

  for (const s of sectors) {
    const isSelected = selectedMachineId === s.id;
    const isHovered = uiState.hoveredEntityKey === `machine:${s.id}`;
    drawIsoFloorRect(
      ctx,
      cam,
      s.wx,
      s.wy,
      s.dx,
      s.dy,
      0.009,
      isSelected ? 'rgba(248, 250, 252, 0.11)' : s.fill,
      isSelected ? '#f8fafc' : isHovered ? '#cbd5e1' : s.accent,
      isSelected ? 2.4 : isHovered ? 1.9 : 1.3
    );
    const labelWx = s.id === 'assembly' ? s.wx + s.dx - 0.72 : s.wx + s.dx * 0.5;
    const labelWy = s.id === 'assembly' ? s.wy + s.dy - 0.32 : s.wy + s.dy - 0.26;
    drawIsoText(
      ctx,
      cam,
      labelWx,
      labelWy,
      s.label,
      isSelected ? '#f8fafc' : s.accent,
      10
    );
  }

  // Área de expedição
  const dispatchSelected = uiState.selectedEntity?.kind === 'dispatch_stock';
  const dispatchHovered = uiState.hoveredEntityKey === 'dispatch_stock';
  drawIsoFloorRect(
    ctx,
    cam,
    9.45,
    6.15,
    2.1,
    2.85,
    0.009,
    dispatchSelected ? 'rgba(248, 250, 252, 0.11)' : 'rgba(229, 177, 67, 0.055)',
    dispatchSelected ? '#f8fafc' : dispatchHovered ? '#e2e8f0' : 'rgba(229, 177, 67, 0.36)',
    dispatchSelected ? 2.2 : 1.2
  );
  drawIsoText(
    ctx,
    cam,
    10.5,
    8.75,
    'EXPEDIÇÃO',
    dispatchSelected ? '#f8fafc' : 'rgba(229, 177, 67, 0.68)',
    9
  );
}

interface FacilityPlacement { x: number; y: number; w: number; d: number; color: string; accent: string; }

function getFacilityPlacement(facility: FacilityState, index: number, all: FacilityState[]): FacilityPlacement {
  const sameTypeIndex = all.filter((item) => item.type === facility.type).findIndex((item) => item.id === facility.id);
  const positions: Record<FacilityType, FacilityPlacement> = {
    locker_room: { x: 0.55, y: 6.05, w: 1.75, d: 1.35, color: '#52677b', accent: '#9ac1d5' },
    cafeteria: { x: 2.55, y: 6.05, w: 2.05, d: 1.55, color: '#816344', accent: '#e7b45e' },
    rest_area: { x: 0.65, y: 7.95, w: 1.85, d: 1.35, color: '#42695f', accent: '#83c5a4' },
    vending: { x: 5.0 + sameTypeIndex * 0.85, y: 6.95, w: 0.62, d: 0.72, color: '#36475b', accent: '#e8a44d' },
    admin_office: { x: 2.85, y: 8.02, w: 2.15, d: 1.45, color: '#4b607c', accent: '#8bb4dc' },
    warehouse: { x: 12.35 + sameTypeIndex * 1.85, y: 6.45, w: 1.62, d: 2.45, color: '#665541', accent: '#c6a16e' },
    loading_dock: { x: 14.2 + sameTypeIndex * 1.75, y: 6.45, w: 1.55, d: 2.45, color: '#5b6470', accent: '#e5b143' },
    hr_office: { x: 12.25, y: 0.55, w: 1.62, d: 1.52, color: '#4b607c', accent: '#8bb4dc' },
    sales_office: { x: 14.1, y: 0.55, w: 1.62, d: 1.52, color: '#5c526f', accent: '#c3a3ee' },
    research_office: { x: 12.25, y: 2.55, w: 1.62, d: 1.52, color: '#475f70', accent: '#80c9de' },
    quality_lab: { x: 14.1, y: 2.55, w: 1.62, d: 1.52, color: '#42665d', accent: '#8ac8a7' },
    marketing_office: { x: 16.25, y: 0.55, w: 1.62, d: 1.52, color: '#68536f', accent: '#d2a1d8' },
    rd_lab: { x: 18.1, y: 0.55, w: 1.62, d: 1.52, color: '#4d5c70', accent: '#92b8df' },
    training_center: { x: 16.25, y: 2.55, w: 1.62, d: 1.52, color: '#706044', accent: '#e6c27b' },
    recreation_area: { x: 18.1, y: 2.55, w: 1.62, d: 1.52, color: '#42695f', accent: '#83c5a4' },
    spare_machine: { x: 16.25, y: 4.55, w: 1.8, d: 1.45, color: '#59616a', accent: '#d5a34e' },
  };
  return positions[facility.type] ?? { x: 1 + index, y: 8, w: 1.4, d: 1.2, color: '#52677b', accent: '#9ac1d5' };
}

function drawFacilityBuilding(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  facility: FacilityState,
  p: FacilityPlacement,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const realTimeSec = uiState.realTimeSec;
  const isSelected =
    uiState.selectedEntity?.kind === 'facility' &&
    uiState.selectedEntity.facilityId === facility.id;
  const isHovered = uiState.hoveredEntityKey === `facility:${facility.id}`;
  const underConstruction = facility.constructionRemainingMin > 0;
  const underRepair = facility.repairRemainingMin > 0;
  const issue = Boolean(facility.issue);
  const h = facility.type === 'vending' ? 0.95 : facility.type === 'warehouse' ? 1.55 : facility.type === 'rd_lab' ? 1.25 : 1.05;
  drawShadowEllipse(ctx, cam, p.x + p.w / 2, p.y + p.d / 2, p.w * 0.72, p.d * 0.7, 0.18);
  drawIsoFloorRect(ctx, cam, p.x - 0.08, p.y - 0.08, p.w + 0.16, p.d + 0.16, 0.012,
    isSelected ? 'rgba(248,250,252,0.12)' : underConstruction ? 'rgba(226,168,75,0.08)' : 'rgba(180,194,211,0.055)',
    isSelected ? '#f8fafc' : isHovered ? '#cbd5e1' : issue ? 'rgba(235,112,91,0.85)' : `${p.accent}88`,
    isSelected ? 2.2 : 1.2);
  if (underConstruction) {
    drawIsoBox(ctx, cam, p.x, p.y, 0, p.w, p.d, 0.18, { top: '#6e624e', right: '#514838', left: '#3f392f' });
    for (let i = 0; i < 3; i++) {
      const xx = p.x + 0.16 + i * (p.w - 0.32) / 2;
      drawIsoBox(ctx, cam, xx, p.y + 0.12, 0.18, 0.07, p.d - 0.24, 0.7, { top: '#d8b36d', right: '#9c7943', left: '#765a32' });
    }
  } else if (facility.type === 'vending') {
    drawIsoBox(ctx, cam, p.x, p.y, 0, p.w, p.d, h, { top: '#60758d', right: '#35465b', left: '#263447' });
    drawIsoBox(ctx, cam, p.x + 0.08, p.y + 0.09, 0.42, p.w - 0.16, 0.08, 0.34, { top: '#9fd3d0', right: '#477780', left: '#31525c' });
    drawIsoBox(ctx, cam, p.x + 0.13, p.y + 0.08, 0.12, p.w - 0.26, 0.1, 0.1, { top: '#e7b45e', right: '#9f6d2b', left: '#754c1e' });
  } else if (facility.type === 'spare_machine') {
    // Equipamento antigo: carcaça robusta, volante exposto e faixa de segurança.
    drawIsoBox(ctx, cam, p.x + 0.12, p.y + 0.22, 0, p.w - 0.24, p.d - 0.35, 0.18, { top: '#444d56', right: '#303941', left: '#202830' });
    drawIsoBox(ctx, cam, p.x + 0.24, p.y + 0.3, 0.18, 0.82, 0.72, 0.82, { top: '#7e8589', right: '#525b61', left: '#3e484f' });
    drawIsoBox(ctx, cam, p.x + 1.12, p.y + 0.38, 0.18, 0.38, 0.62, 0.58, { top: '#b17c3e', right: '#805528', left: '#5e3e1e' });
    drawIsoCylinder(ctx, cam, p.x + 0.68, p.y + 0.82, 0.72, 0.28, 0.09, '#d5a34e', '#78572e');
    drawIsoBox(ctx, cam, p.x + 0.2, p.y + 0.16, 0.86, p.w - 0.4, 0.12, 0.09, { top: '#efc45c', right: '#a87a2f', left: '#79561f' });
    drawIsoText(ctx, cam, p.x + 0.9, p.y + 1.0, 'RESERVA', '#f4d18b', 6);
  } else {
    drawIsoBox(ctx, cam, p.x, p.y, 0, p.w, p.d, h, { top: p.color, right: '#303d4b', left: '#222d39' });
    drawIsoBox(ctx, cam, p.x + 0.08, p.y + 0.08, h, p.w - 0.16, p.d - 0.16, 0.12, { top: p.accent, right: '#7a8b9c', left: '#536477' });
    // Portas e janelas deixam a função do prédio legível no diorama.
    drawIsoBox(ctx, cam, p.x + p.w * 0.16, p.y + p.d - 0.16, 0.1, p.w * 0.2, 0.08, 0.55, { top: '#a7c4d7', right: '#597b91', left: '#3a5669' });
    drawIsoBox(ctx, cam, p.x + p.w * 0.62, p.y + p.d - 0.16, 0.12, 0.28, 0.1, 0.58, { top: '#d2dce5', right: '#738599', left: '#4f6072' });
    if (facility.type === 'cafeteria') {
      drawIsoCylinder(ctx, cam, p.x + p.w * 0.72, p.y + p.d * 0.55, h + 0.13, 0.18, 0.08, '#e6d7b8', '#a58b62');
    }
    if (facility.type === 'rest_area') {
      drawIsoBox(ctx, cam, p.x + p.w * 0.54, p.y + p.d * 0.55, 0.24, 0.62, 0.24, 0.12, { top: '#8cb6a3', right: '#44685a', left: '#345347' });
    }
    if (facility.type === 'admin_office') {
      drawIsoBox(ctx, cam, p.x + p.w * 0.48, p.y + p.d * 0.46, h + 0.13, 0.55, 0.36, 0.06, { top: '#c7d3df', right: '#78899a', left: '#56687a' });
    }
    if (facility.type === 'warehouse') {
      for (let i = 0; i < 3; i++) drawIsoBox(ctx, cam, p.x + 0.35 + i * 0.48, p.y + 0.65, 0.2, 0.35, 0.48, 0.55, { top: '#bca47c', right: '#816a4c', left: '#604d38' });
    }
    if (facility.type === 'loading_dock') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + p.d - 0.28, 0.03, p.w - 0.36, 0.3, 0.25, { top: '#d5a34e', right: '#946c30', left: '#715025' });
      drawIsoBox(ctx, cam, p.x + 0.35, p.y + 0.18, 0.18, 0.65, 0.55, 0.52, { top: '#bdc8d3', right: '#7b8b9c', left: '#526174' });
    }
    if (facility.type === 'hr_office') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.54, 0.22, 0.85, 0.36, 0.14, { top: '#d4b98c', right: '#8e7859', left: '#66543e' });
      drawIsoBox(ctx, cam, p.x + 0.82, p.y + 0.14, 0.32, 0.44, 0.08, 0.45, { top: '#a8c8da', right: '#587b91', left: '#3c596d' });
      drawIsoText(ctx, cam, p.x + 0.82, p.y + 0.45, 'RH', '#f0d9b5', 7);
    }
    if (facility.type === 'sales_office') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.52, 0.2, 0.86, 0.34, 0.15, { top: '#8c7da5', right: '#5b4b70', left: '#3e334d' });
      drawIsoBox(ctx, cam, p.x + 0.75, p.y + 0.15, 0.31, 0.48, 0.08, 0.38, { top: '#d8c8e3', right: '#8e7ca0', left: '#635472' });
      drawIsoText(ctx, cam, p.x + 0.82, p.y + 0.45, 'VENDAS', '#ead9f2', 6);
    }
    if (facility.type === 'research_office') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.52, 0.2, 1.06, 0.35, 0.13, { top: '#8cb2c3', right: '#58778a', left: '#3c5667' });
      drawIsoCylinder(ctx, cam, p.x + 0.42, p.y + 0.33, 0.55, 0.10, 0.22, '#a4d7da', '#4f8b96');
      drawIsoCylinder(ctx, cam, p.x + 0.88, p.y + 0.31, 0.55, 0.10, 0.18, '#d3b8e7', '#80659a');
    }
    if (facility.type === 'quality_lab') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.56, 0.2, 1.05, 0.32, 0.14, { top: '#9dc6b2', right: '#567f6e', left: '#3a5d50' });
      drawIsoCylinder(ctx, cam, p.x + 0.8, p.y + 0.30, 0.55, 0.08, 0.28, '#d6e3ed', '#6c8499');
      drawIsoBox(ctx, cam, p.x + 0.35, p.y + 0.18, 0.24, 0.28, 0.14, 0.2, { top: '#dce7ec', right: '#8399a8', left: '#536b7b' });
    }
    if (facility.type === 'marketing_office') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.52, 0.2, 0.9, 0.34, 0.15, { top: '#ae86b5', right: '#74577e', left: '#513c5b' });
      drawIsoBox(ctx, cam, p.x + 0.48, p.y + 0.12, 0.28, 0.72, 0.08, 0.45, { top: '#edc3d8', right: '#a16f8d', left: '#76506a' });
      drawIsoText(ctx, cam, p.x + 0.85, p.y + 0.43, 'MARCA', '#f2d5e9', 6);
    }
    if (facility.type === 'rd_lab') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.55, 0.2, 1.12, 0.34, 0.16, { top: '#a8bed8', right: '#667f9a', left: '#455c76' });
      drawIsoBox(ctx, cam, p.x + 0.62, p.y + 0.17, 0.28, 0.42, 0.38, 0.52, { top: '#c8d4df', right: '#758a9e', left: '#536879' });
      drawIsoCylinder(ctx, cam, p.x + 1.25, p.y + 0.34, 0.45, 0.13, 0.12, '#e7b45e', '#9b6c2c');
    }
    if (facility.type === 'training_center') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.48, 0.2, 1.12, 0.38, 0.12, { top: '#c7b28c', right: '#8c7754', left: '#64533d' });
      for (let i = 0; i < 3; i++) drawIsoBox(ctx, cam, p.x + 0.25 + i * 0.42, p.y + 0.12, 0.1, 0.22, 0.18, 0.28, { top: '#92a6b7', right: '#5b7083', left: '#405466' });
      drawIsoText(ctx, cam, p.x + 0.85, p.y + 0.34, 'CURSOS', '#f0dfb7', 6);
    }
    if (facility.type === 'recreation_area') {
      drawIsoBox(ctx, cam, p.x + 0.18, p.y + 0.48, 0.15, 0.9, 0.36, 0.12, { top: '#8cc5a5', right: '#4d8068', left: '#315847' });
      drawIsoCylinder(ctx, cam, p.x + 0.45, p.y + 0.25, 0.2, 0.16, 0.10, '#d7bd8b', '#80674a');
      drawIsoBox(ctx, cam, p.x + 0.96, p.y + 0.19, 0.22, 0.38, 0.32, 0.14, { top: '#b5d9c4', right: '#6f9b83', left: '#4e755f' });
    }
  }
  const labels: Record<FacilityType, string> = {
    locker_room: 'VESTIÁRIO', cafeteria: 'CAFÉ / REFEITÓRIO', rest_area: 'DESCANSO', vending: 'LANCHES', admin_office: 'ADMINISTRAÇÃO', warehouse: 'ALMOXARIFADO', loading_dock: 'DOCA', hr_office: 'RH', sales_office: 'VENDAS', research_office: 'PESQUISA', quality_lab: 'QUALIDADE', marketing_office: 'MARKETING', rd_lab: 'P&D', training_center: 'TREINAMENTO', recreation_area: 'LAZER', spare_machine: 'MÁQUINA RESERVA',
  };
  drawIsoText(ctx, cam, p.x + p.w / 2, p.y + p.d + 0.18, labels[facility.type], issue ? '#f38b78' : p.accent, 8);
  if (underConstruction || underRepair) {
    const mins = Math.ceil(underConstruction ? facility.constructionRemainingMin : facility.repairRemainingMin);
    drawCompactCanvasBadge(
      ctx,
      cam,
      p.x + p.w * 0.5,
      p.y + p.d * 0.5,
      h + 0.35,
      `${mins}m`,
      '#eba030',
      '#111722'
    );
  } else if (issue) {
    const bob = Math.sin(realTimeSec * 4) * 0.05;
    drawCompactCanvasBadge(
      ctx,
      cam,
      p.x + p.w * 0.5,
      p.y + p.d * 0.5,
      h + 0.38 + bob,
      '!',
      '#ef4444',
      '#ffffff'
    );
  }
  return computeWorldBounds(cam, p.x - 0.1, p.y - 0.1, p.x + p.w + 0.1, p.y + p.d + 0.1, h + 0.4);
}


function getStaffPlacement(role: string, index: number, facilities: FacilityState[]): { x: number; y: number } | null {
  const map: Record<string, { facility: FacilityType; x: number; y: number }> = {
    hr: { facility: 'hr_office', x: 12.95, y: 1.52 }, sales: { facility: 'sales_office', x: 14.85, y: 1.52 },
    researcher: { facility: 'research_office', x: 12.95, y: 3.55 }, quality: { facility: 'quality_lab', x: 14.85, y: 3.55 },
    marketer: { facility: 'marketing_office', x: 16.95, y: 1.52 }, engineer: { facility: 'rd_lab', x: 18.85, y: 1.52 },
    trainer: { facility: 'training_center', x: 16.95, y: 3.55 },
    manager: { facility: 'admin_office', x: 3.65, y: 8.7 },
  };
  if (role === 'operator') return { x: 5.8 + (index % 3) * 0.55, y: 6.0 + (Math.floor(index / 3) % 2) * 0.38 };
  if (role === 'mechanic') return { x: 3.8 + (index % 2) * 0.45, y: 4.2 + (index % 3) * 0.35 };
  if (role === 'supervisor') return { x: 5.15 + (index % 2) * 0.5, y: 5.2 + (index % 3) * 0.25 };
  if (role === 'cleaner') return { x: 2.3 + (index % 3) * 0.8, y: 7.4 + (index % 2) * 0.4 };
  const placement = map[role];
  if (!placement) return null;
  const active = facilities.some((facility) => facility.type === placement.facility && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0);
  return active ? { x: placement.x + (index % 2) * 0.22, y: placement.y + Math.floor(index / 2) * 0.22 } : null;
}

function drawManagementEmployee(ctx: CanvasRenderingContext2D, cam: IsoCamera, employee: { id: string; role: string; name: string; breakBehavior?: string }, x: number, y: number, uiState: RenderContextState): { minX: number; minY: number; maxX: number; maxY: number } {
  const timeSec = uiState.realTimeSec;
  const isSelected =
    uiState.selectedEntity?.kind === 'employee' &&
    uiState.selectedEntity.employeeId === employee.id;
  const bob = Math.sin(timeSec * 2.4 + x * 3) * 0.018;
  const palette: Record<string, { top: string; side: string; left: string; prop: string }> = {
    operator: { top: '#e2a24e', side: '#b9782f', left: '#875521', prop: '#e8c45b' },
    mechanic: { top: '#e19a45', side: '#a9682c', left: '#75451e', prop: '#cbd5e1' },
    supervisor: { top: '#4b89aa', side: '#2f5e79', left: '#21475d', prop: '#e1c58a' },
    manager: { top: '#65718c', side: '#434e69', left: '#303950', prop: '#d8dfe7' },
    cleaner: { top: '#6da58f', side: '#477661', left: '#315747', prop: '#d9c49b' },
    hr: { top: '#9a83bb', side: '#6e5b8d', left: '#4e4168', prop: '#f0e5ce' },
    sales: { top: '#b78aaf', side: '#835e81', left: '#5a405b', prop: '#e9e1d1' },
    researcher: { top: '#6aa8b6', side: '#477987', left: '#315460', prop: '#c5e7e6' },
    quality: { top: '#6ba98a', side: '#47785f', left: '#315341', prop: '#e8edf0' },
    marketer: { top: '#bb86a8', side: '#885c7a', left: '#613f57', prop: '#f2d9e8' },
    engineer: { top: '#7996b8', side: '#536e8f', left: '#384f6d', prop: '#c8d6e5' },
    trainer: { top: '#c4a76e', side: '#8d7548', left: '#665331', prop: '#e8ddc6' },
  };
  const color = palette[employee.role] ?? palette.manager;
  if (isSelected) {
    drawSelectionRing(ctx, cam, x, y, 0.42);
  }
  drawShadowEllipse(ctx, cam, x, y, 0.31, 0.30, 0.2);
  drawIsoBox(ctx, cam, x - 0.085, y - 0.07, 0, 0.17, 0.15, 0.30, { top: '#3c4a5a', right: '#293746', left: '#1d2935' });
  drawIsoBox(ctx, cam, x - 0.12, y - 0.1, 0.30 + bob, 0.24, 0.2, 0.31, { top: color.top, right: color.side, left: color.left });
  drawIsoBox(ctx, cam, x - 0.09, y - 0.08, 0.62 + bob, 0.18, 0.17, 0.18, { top: '#e2bd9b', right: '#bf9472', left: '#9c7254' });
  if (['mechanic','quality','researcher','engineer'].includes(employee.role)) {
    drawIsoBox(ctx, cam, x - 0.125, y - 0.105, 0.79 + bob, 0.25, 0.23, 0.075, { top: '#e8c34f', right: '#b48e2e', left: '#86691d' });
  } else {
    drawIsoBox(ctx, cam, x + 0.08, y + 0.02, 0.44 + bob, 0.11, 0.08, 0.11, { top: color.prop, right: '#9aa6b3', left: '#667483' });
  }
  if (employee.role === 'mechanic' || employee.role === 'engineer') {
    drawIsoBox(ctx, cam, x + 0.13, y - 0.02, 0.43 + bob, 0.17, 0.05, 0.05, { top: '#cbd5e1', right: '#94a3b8', left: '#64748b' });
  }
  const breakLabel = employee.breakBehavior === 'coffee_break' ? '☕' : employee.breakBehavior === 'chatting' ? '···' : employee.breakBehavior === 'bathroom' ? 'WC' : '';
  if (breakLabel) {
    const marker = worldToScreen(cam, x, y, 1.05 + bob);
    ctx.save(); ctx.fillStyle = 'rgba(12,18,27,.94)'; ctx.strokeStyle = '#e7b45e'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(marker.x, marker.y, Math.max(8, 10 * cam.zoom), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff0c8'; ctx.font = `700 ${Math.max(8, Math.round(9 * cam.zoom))}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(breakLabel, marker.x, marker.y + 0.5); ctx.restore();
  }
  return computeWorldBounds(cam, x - 0.3, y - 0.3, x + 0.32, y + 0.32, 1.15);
}

function drawRawStockPallet(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isSelected = uiState.selectedEntity?.kind === 'raw_stock';
  const isHovered = uiState.hoveredEntityKey === 'raw_stock';
  const raw = engine.management.rawMaterial;
  const layers = raw <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil(raw / 35)));

  if (isSelected || isHovered) {
    drawIsoFloorRect(
      ctx,
      cam,
      0.42,
      2.08,
      1.16,
      1.44,
      0.014,
      isSelected ? 'rgba(248, 250, 252, 0.12)' : 'rgba(203, 213, 225, 0.06)',
      isSelected ? '#f8fafc' : '#cbd5e1',
      isSelected ? 2.2 : 1.4
    );
  }

  drawShadowEllipse(ctx, cam, 1.0, 2.8, 1.1, 1.3, 0.24);
  drawIsoBox(ctx, cam, 0.55, 2.2, 0, 0.9, 1.2, 0.14, {
    top: '#a57948',
    right: '#7f5930',
    left: '#614222',
  });
  for (let i = 0; i < layers; i++) {
    drawIsoBox(ctx, cam, 0.66, 2.35, 0.14 + i * 0.085, 0.68, 0.9, 0.072, {
      top: '#a4b2c4',
      right: '#6d7f94',
      left: '#4c5b6e',
    });
  }

  if (!uiState.isTitleScreen && raw <= 35) {
    drawCompactCanvasBadge(
      ctx,
      cam,
      1.0,
      2.8,
      0.85,
      raw <= 0 ? '0' : `${Math.round(raw)}`,
      raw <= 0 ? '#ef4444' : '#eba030',
      raw <= 0 ? '#ffffff' : '#111722'
    );
  }

  return computeWorldBounds(cam, 0.42, 2.08, 1.56, 3.52, 0.95);
}

function drawPressMachine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const press = engine.machines.press;
  const mis = engine.incident.misalignment;
  const active = press.status === 'RUNNING';

  // Tremor sutil proporcional ao desalinhamento (sem alerta artificial!)
  const vibAmp = active && mis > 8 ? Math.min(0.062, (mis - 8) * 0.00072) : 0;
  const jitterX = vibAmp > 0 ? Math.sin(uiState.realTimeSec * 46) * vibAmp : 0;
  const jitterY =
    vibAmp > 0 ? Math.cos(uiState.realTimeSec * 39) * vibAmp * 0.72 : 0;

  drawShadowEllipse(ctx, cam, 2.8, 2.8, 2.15, 2.15, 0.28);

  // Eco visual discreto de vibração no piso quando desalinhada
  if (active && mis >= 24) {
    const pulse = (uiState.realTimeSec * 2.1) % 1;
    const p = worldToScreen(cam, 2.8, 2.8, 0.02);
    ctx.strokeStyle = `rgba(245, 168, 42, ${(1 - pulse) * Math.min(0.38, mis / 145)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(
      p.x,
      p.y,
      (0.95 + pulse * 0.58) * cam.unitW * 0.5,
      (0.95 + pulse * 0.58) * cam.unitH * 0.5,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  // Base pesada da prensa
  drawIsoBox(ctx, cam, 2.0, 2.0, 0, 1.6, 1.6, 0.55, {
    top: '#4b5a6e',
    right: '#354254',
    left: '#202a38',
  });

  // Mesa de matriz
  drawIsoBox(ctx, cam, 2.25, 2.25, 0.55, 1.1, 1.1, 0.2, {
    top: '#9ba9bb',
    right: '#68798e',
    left: '#4a596c',
  });

  // 4 Colunas verticais
  const cols = [
    [2.08, 2.08],
    [3.38, 2.08],
    [2.08, 3.38],
    [3.38, 3.38],
  ];
  for (const [cx, cy] of cols) {
    drawIsoBox(ctx, cam, cx, cy, 0.55, 0.14, 0.14, 1.55, {
      top: '#d4dde8',
      right: '#97a7ba',
      left: '#67788d',
    });
  }

  // Cabeçote animado
  const strokeCurve =
    press.status === 'RUNNING'
      ? Math.pow(Math.sin(press.cycleProgress * Math.PI), 2)
      : press.status === 'MAINTENANCE'
        ? 0.05
        : 0.2;
  const ramZ = 1.38 - strokeCurve * 0.58;
  // Quando desalinhada, o cabeçote desloca discretamente para a esquerda (-X)
  const skewShift = active && mis > 10 ? -(mis / 100) * 0.075 * strokeCurve : 0;

  drawIsoBox(
    ctx,
    cam,
    2.22 + jitterX + skewShift,
    2.22 + jitterY,
    ramZ,
    1.16,
    1.16,
    0.34,
    {
      top: '#f0943e',
      right: '#d86d1f',
      left: '#a84f14',
    }
  );

  // Chapa sendo estampada sobre a matriz
  drawIsoBox(ctx, cam, 2.48, 2.48, 0.75, 0.64, 0.64, 0.06, {
    top: '#d2dce8',
    right: '#94a3b8',
    left: '#64748b',
  });

  // Coroa superior + cilindro hidráulico
  const heatWarmth = press.temperature > 62;
  drawIsoBox(
    ctx,
    cam,
    2.0 + jitterX * 0.5,
    2.0 + jitterY * 0.5,
    2.05,
    1.6,
    1.6,
    0.32,
    {
      top: heatWarmth ? '#6e727c' : '#4b657a',
      right: '#354b5e',
      left: '#273848',
    }
  );
  drawIsoCylinder(
    ctx,
    cam,
    2.8 + jitterX * 0.5,
    2.8 + jitterY * 0.5,
    2.37,
    0.42,
    0.42,
    heatWarmth ? '#e59a24' : '#6b7e94',
    heatWarmth ? '#b87616' : '#4a5b6f'
  );

  // Painel elétrico lateral
  drawIsoBox(ctx, cam, 2.02, 3.62, 0.15, 0.65, 0.25, 1.05, {
    top: '#4c5b6e',
    right: '#344152',
    left: '#202a38',
  });

  // Cone de manutenção quando parada
  if (press.status === 'MAINTENANCE' || press.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 3.85, 3.72);
  }

  return computeWorldBounds(cam, 1.8, 1.8, 3.9, 3.95, 2.95);
}

function drawConveyorBelt1(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): void {
  drawShadowEllipse(ctx, cam, 4.8, 2.8, 2.3, 0.9, 0.2);

  drawIsoBox(ctx, cam, 3.8, 2.55, 0, 0.14, 0.5, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });
  drawIsoBox(ctx, cam, 5.65, 2.55, 0, 0.14, 0.5, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });

  // Trilho da esteira
  drawIsoBox(ctx, cam, 3.65, 2.45, 0.55, 2.3, 0.7, 0.18, {
    top: '#1e2836',
    right: '#344254',
    left: '#121923',
  });

  // Taliscas animadas
  const count = 7;
  for (let i = 0; i < count; i++) {
    const t = (i / count + engine.belt1Offset) % 1;
    const x = 3.7 + t * 2.15;
    const a = worldToScreen(cam, x, 2.48, 0.735);
    const b = worldToScreen(cam, x, 3.12, 0.735);
    ctx.strokeStyle = 'rgba(155, 172, 192, 0.34)';
    ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Chapas estampadas em trânsito
  for (const item of engine.belt1) {
    const x = 3.72 + item.progress * 2.0;
    const yOffset = item.defective ? item.skewAngle * 0.3 : 0;
    drawIsoBox(ctx, cam, x, 2.66 + yOffset, 0.73, 0.28, 0.28, 0.06, {
      top: item.defective ? '#c2c5cb' : '#e2e8f0',
      right: item.defective ? '#a68067' : '#94a3b8',
      left: item.defective ? '#8c6954' : '#64748b',
    });
  }

  // Fila acumulada na bandeja de entrada da Montagem
  const buf = engine.assemblyInputBuffer;
  for (let i = 0; i < Math.min(6, buf.length); i++) {
    const item = buf[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawIsoBox(
      ctx,
      cam,
      5.85 + col * 0.14,
      2.52 + col * 0.28,
      0.74 + row * 0.065,
      0.22,
      0.22,
      0.055,
      {
        top: item.defective ? '#c2c5cb' : '#e2e8f0',
        right: item.defective ? '#a68067' : '#94a3b8',
        left: item.defective ? '#8c6954' : '#64748b',
      }
    );
  }
  if (!uiState.isTitleScreen && buf.length >= 3) {
    drawCompactCanvasBadge(
      ctx,
      cam,
      5.95,
      2.7,
      1.22,
      `×${buf.length}`,
      buf.length >= 5 ? '#ef4444' : '#eba030',
      buf.length >= 5 ? '#ffffff' : '#111722'
    );
  }
}

function drawScrapBin(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  scrappedCount: number
): void {
  drawShadowEllipse(ctx, cam, 5.95, 4.45, 0.85, 0.85, 0.22);
  drawIsoBox(ctx, cam, 5.6, 4.1, 0, 0.7, 0.7, 0.52, {
    top: '#44464f',
    right: '#595b66',
    left: '#2b2d34',
  });
  const layers = Math.min(5, Math.ceil(scrappedCount / 2));
  for (let i = 0; i < layers; i++) {
    drawIsoBox(
      ctx,
      cam,
      5.7 + (i % 2) * 0.12,
      4.2 + ((i + 1) % 2) * 0.1,
      0.24 + i * 0.065,
      0.34,
      0.32,
      0.055,
      {
        top: '#cbd5e1',
        right: '#a37e67',
        left: '#64748b',
      }
    );
  }
}

function drawAssemblyMachine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const asm = engine.machines.assembly;
  const jamShake =
    asm.jammedAnimTimer > 0 ? Math.sin(uiState.realTimeSec * 42) * 0.036 : 0;

  drawShadowEllipse(ctx, cam, 7.2, 2.8, 2.2, 1.9, 0.26);

  // Bancada principal
  drawIsoBox(ctx, cam, 6.2, 2.05, 0, 2.0, 1.5, 0.62, {
    top: '#495a6e',
    right: '#354456',
    left: '#232e3c',
  });

  // Tampo de encaixe
  drawIsoBox(ctx, cam, 6.38, 2.2, 0.62, 1.64, 1.2, 0.12, {
    top: '#8295ab',
    right: '#5d6f85',
    left: '#435366',
  });

  // Pórtico azul-petróleo da montadora
  drawIsoBox(ctx, cam, 6.45, 2.15, 0.74, 0.2, 0.2, 1.15, {
    top: '#4aa3b5',
    right: '#347d8c',
    left: '#255e6b',
  });
  drawIsoBox(ctx, cam, 7.75, 2.15, 0.74, 0.2, 0.2, 1.15, {
    top: '#4aa3b5',
    right: '#347d8c',
    left: '#255e6b',
  });
  drawIsoBox(ctx, cam, 6.42, 2.12, 1.85, 1.56, 0.28, 0.22, {
    top: '#5bb8cb',
    right: '#3d8d9e',
    left: '#2d6e7d',
  });

  // Braço/pinça deslizante
  const slideX =
    asm.status === 'RUNNING'
      ? 6.65 + Math.sin(asm.cycleProgress * Math.PI * 2) * 0.36 + jamShake
      : 7.05;
  const dipZ =
    asm.status === 'RUNNING'
      ? 1.38 - Math.pow(Math.sin(asm.cycleProgress * Math.PI), 2) * 0.36
      : 1.44;
  drawIsoBox(ctx, cam, slideX, 2.48, dipZ, 0.32, 0.34, 0.45, {
    top: '#f0b94b',
    right: '#cf932a',
    left: '#a16e1a',
  });

  // Peça em montagem sobre a bancada
  if (asm.status === 'RUNNING') {
    drawIsoBox(ctx, cam, 7.0 + jamShake, 2.62, 0.74, 0.36, 0.36, 0.12, {
      top: '#d7e2ee',
      right: '#5da6c2',
      left: '#437c94',
    });
  }

  // Pequenos sopros junto à linha pneumática: sinal visual discreto de perda de pressão.
  const airLeak = engine.factoryIssues.assemblyLeak;
  if (airLeak >= 12 && !engine.factoryIssues.assemblyLeakFixed) {
    const pulse = (uiState.realTimeSec * (1.2 + airLeak * 0.012)) % 1;
    const puff = worldToScreen(cam, 7.22, 2.58, 0.98);
    ctx.save();
    ctx.globalAlpha = (1 - pulse) * Math.min(0.34, airLeak / 240);
    ctx.strokeStyle = '#b9d5df';
    ctx.lineWidth = Math.max(1, cam.zoom);
    ctx.beginPath();
    ctx.arc(puff.x + pulse * 7 * cam.zoom, puff.y - pulse * 5 * cam.zoom, (2 + pulse * 5) * cam.zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Armário de componentes ao lado
  drawIsoBox(ctx, cam, 7.65, 3.6, 0, 0.55, 0.45, 0.92, {
    top: '#5b6c80',
    right: '#3f4e60',
    left: '#2d3948',
  });

  if (asm.status === 'MAINTENANCE' || asm.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 8.38, 3.5);
  }

  return computeWorldBounds(cam, 6.0, 1.9, 8.45, 4.1, 2.35);
}

function drawConveyorBelt2(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): void {
  // Vai de y = 3.6 até y = 6.35 em x = 7.65..8.35
  drawShadowEllipse(ctx, cam, 8.0, 4.95, 0.9, 2.75, 0.2);

  drawIsoBox(ctx, cam, 7.75, 3.78, 0, 0.5, 0.14, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });
  drawIsoBox(ctx, cam, 7.75, 6.02, 0, 0.5, 0.14, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });

  drawIsoBox(ctx, cam, 7.65, 3.6, 0.55, 0.7, 2.75, 0.18, {
    top: '#1e2836',
    right: '#344254',
    left: '#121923',
  });

  // Taliscas animadas
  const count = 8;
  for (let i = 0; i < count; i++) {
    const t = (i / count + engine.belt2Offset) % 1;
    const y = 3.68 + t * 2.55;
    const a = worldToScreen(cam, 7.68, y, 0.735);
    const b = worldToScreen(cam, 8.32, y, 0.735);
    ctx.strokeStyle = 'rgba(155, 172, 192, 0.34)';
    ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Conjuntos montados na esteira 2
  for (const item of engine.belt2) {
    const y = 3.72 + item.progress * 2.38;
    const xOffset = item.defective ? item.skewAngle * 0.25 : 0;
    drawIsoBox(ctx, cam, 7.82 + xOffset, y, 0.73, 0.32, 0.3, 0.14, {
      top: item.defective ? '#cbd0d6' : '#d6eef5',
      right: item.defective ? '#a68268' : '#4fa2bd',
      left: item.defective ? '#876750' : '#35788f',
    });
  }

  // Fila acumulada na entrada da Embalagem
  const buf = engine.packagingInputBuffer;
  for (let i = 0; i < Math.min(6, buf.length); i++) {
    const item = buf[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawIsoBox(
      ctx,
      cam,
      7.72 + col * 0.28,
      6.16,
      0.74 + row * 0.13,
      0.24,
      0.24,
      0.11,
      {
        top: item.defective ? '#cbd0d6' : '#d6eef5',
        right: item.defective ? '#a68268' : '#4fa2bd',
        left: item.defective ? '#876750' : '#35788f',
      }
    );
  }
  if (!uiState.isTitleScreen && buf.length >= 3) {
    drawCompactCanvasBadge(
      ctx,
      cam,
      8.0,
      6.2,
      1.3,
      `×${buf.length}`,
      buf.length >= 5 ? '#ef4444' : '#eba030',
      buf.length >= 5 ? '#ffffff' : '#111722'
    );
  }
}

function drawPackagingMachine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const pack = engine.machines.packaging;
  const bearingWear = engine.factoryIssues.packagingBearingWear;
  const bearingJitter = bearingWear >= 28 ? Math.sin(uiState.realTimeSec * 34) * (bearingWear / 100) * 0.035 : 0;
  drawShadowEllipse(ctx, cam, 7.85, 7.4, 2.25, 1.9, 0.26);

  // Base da empacotadora
  drawIsoBox(ctx, cam, 6.8, 6.45, 0, 2.1, 1.7, 0.62, {
    top: '#47596b',
    right: '#344454',
    left: '#232f3d',
  });

  // Túnel selador verde-esmeralda industrial
  drawIsoBox(ctx, cam, 7.05 + bearingJitter, 6.65, 0.62, 1.45, 1.25, 0.92, {
    top: bearingWear > 62 ? '#9e7644' : bearingWear > 34 ? '#8d8654' : '#42a377',
    right: '#2f825d',
    left: '#226346',
  });

  // Cabeçote aplicador de fita animado
  const sealDip =
    pack.status === 'RUNNING'
      ? Math.pow(Math.sin(pack.cycleProgress * Math.PI), 2) * 0.14
      : 0;
  drawIsoBox(ctx, cam, 7.35 + bearingJitter, 6.9, 1.54 - sealDip, 0.78, 0.68, 0.24, {
    top: bearingWear > 62 ? '#d79b45' : '#60c294',
    right: '#3a9168',
    left: '#296e4e',
  });

  // O rolo diminui visualmente conforme o material é consumido.
  const tapeRatio = engine.factoryIssues.tapeRemaining / engine.factoryIssues.tapeCapacity;
  const tapeRadius = Math.max(0.055, 0.2 * tapeRatio);
  const tapeColor = tapeRatio <= 0.3 ? '#d17b32' : '#e5b357';
  drawIsoCylinder(ctx, cam, 7.75 + bearingJitter, 7.25, 1.78 - sealDip, tapeRadius, tapeRadius * 0.9, tapeColor, '#b88835');

  // Rampa de saída para o palete
  drawIsoBox(ctx, cam, 8.9, 6.95, 0.42, 0.68, 0.68, 0.16, {
    top: '#637387',
    right: '#465466',
    left: '#323e4d',
  });

  // Caixa saindo da empacotadora no fim do ciclo
  if (pack.status === 'RUNNING' && pack.cycleProgress > 0.55) {
    const slide = (pack.cycleProgress - 0.55) / 0.45;
    drawIsoBox(ctx, cam, 8.75 + slide * 0.55, 7.08, 0.58, 0.38, 0.38, 0.3, {
      top: '#d9b179',
      right: '#bd9055',
      left: '#99713d',
    });
  }

  // Indicador discreto no corpo da empacotadora
  const blink = Math.sin(uiState.realTimeSec * 4) > 0;
  const lamp = worldToScreen(cam, 7.1, 7.9, 1.42);
  ctx.fillStyle =
    pack.status === 'RUNNING'
      ? '#34d399'
      : pack.status === 'MAINTENANCE'
        ? '#ef4444'
        : blink
          ? '#eab308'
          : '#854d0e';
  ctx.beginPath();
  ctx.arc(lamp.x, lamp.y, Math.max(2, 2.8 * cam.zoom), 0, Math.PI * 2);
  ctx.fill();

  if (pack.status === 'MAINTENANCE' || pack.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 8.95, 8.35);
  }

  return computeWorldBounds(cam, 6.65, 6.3, 9.45, 8.4, 2.2);
}

function drawDispatchPallet(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  drawShadowEllipse(ctx, cam, 10.45, 7.4, 1.5, 1.6, 0.25);

  // Palete de madeira
  drawIsoBox(ctx, cam, 9.75, 6.6, 0, 1.45, 1.6, 0.14, {
    top: '#a87c4b',
    right: '#845d32',
    left: '#654523',
  });

  // Pilha crescente de caixas expedidas (reflete estoque pronto e produção do turno)
  const totalBoxes = Math.max(
    engine.management.finishedGoods,
    engine.goodPacked + engine.defectivePacked
  );
  const visualBoxes = Math.min(27, Math.floor(totalBoxes / 4) + (totalBoxes > 0 ? 1 : 0));

  for (let i = 0; i < visualBoxes; i++) {
    const layer = Math.floor(i / 9);
    const inLayer = i % 9;
    const gx = inLayer % 3;
    const gy = Math.floor(inLayer / 3);
    drawIsoBox(
      ctx,
      cam,
      9.84 + gx * 0.43,
      6.7 + gy * 0.47,
      0.14 + layer * 0.34,
      0.38,
      0.41,
      0.32,
      {
        top: '#dfb982',
        right: '#c1955b',
        left: '#9a7340',
      }
    );
  }

  if (!uiState.isTitleScreen && engine.management.finishedGoods >= 10) {
    drawCompactCanvasBadge(
      ctx,
      cam,
      10.45,
      7.4,
      0.7 + Math.floor(visualBoxes / 9) * 0.34,
      `${engine.management.finishedGoods}`,
      engine.management.finishedGoods >= 28 ? '#eba030' : '#243346',
      engine.management.finishedGoods >= 28 ? '#111722' : '#e6edf5'
    );
  }

  return computeWorldBounds(cam, 9.5, 6.3, 11.4, 8.6, 1.55);
}

function drawDeliveryVehicle(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isSelected = uiState.selectedEntity?.kind === 'vehicle';
  const isHovered = uiState.hoveredEntityKey === 'vehicle';
  const trip = engine.management.trip;

  if (isSelected || isHovered) {
    drawIsoFloorRect(
      ctx,
      cam,
      9.38,
      10.06,
      2.28,
      0.9,
      -0.02,
      isSelected ? 'rgba(248, 250, 252, 0.14)' : 'rgba(203, 213, 225, 0.08)',
      isSelected ? '#f8fafc' : '#cbd5e1',
      isSelected ? 2.2 : 1.4
    );
  }

  if (!trip.active) {
    const vx = 9.55;
    const vy = 10.14;
    drawShadowEllipse(ctx, cam, vx + 0.95, vy + 0.38, 2.0, 0.9, 0.32);

    // Rodas escuras
    drawIsoBox(ctx, cam, vx + 0.25, vy + 0.04, -0.02, 0.24, 0.72, 0.22, {
      top: '#242b35',
      right: '#171d24',
      left: '#0f1318',
    });
    drawIsoBox(ctx, cam, vx + 1.38, vy + 0.04, -0.02, 0.24, 0.72, 0.22, {
      top: '#242b35',
      right: '#171d24',
      left: '#0f1318',
    });

    // Baú de carga branco-cinza industrial
    drawIsoBox(ctx, cam, vx, vy + 0.06, 0.14, 1.24, 0.68, 0.74, {
      top: '#e2e8f0',
      right: '#b8c4d4',
      left: '#8e9eb2',
    });
    // Faixa âmbar lateral no baú
    drawIsoBox(ctx, cam, vx + 0.02, vy + 0.72, 0.36, 1.2, 0.03, 0.12, {
      top: '#eba030',
      right: '#c9821f',
      left: '#a36614',
    });

    // Cabine frontal azul-industrial
    drawIsoBox(ctx, cam, vx + 1.26, vy + 0.08, 0.14, 0.56, 0.64, 0.62, {
      top: '#4b86a8',
      right: '#356887',
      left: '#244b63',
    });
    // Para-brisa
    drawIsoBox(ctx, cam, vx + 1.56, vy + 0.12, 0.44, 0.27, 0.56, 0.26, {
      top: '#a9d5ec',
      right: '#7ab3d1',
      left: '#538aa8',
    });

    // Indicador de pronto quando há rota configurada
    if (!uiState.isTitleScreen && engine.management.route.length > 0) {
      drawCompactCanvasBadge(
        ctx,
        cam,
        vx + 0.9,
        vy + 0.4,
        1.15,
        `${engine.management.route.length}`,
        '#42ba84',
        '#0c151c'
      );
    }
  } else {
    // Em rota: sombra discreta na baia + marcador de retorno em tempo real
    const pulse = Math.sin(uiState.realTimeSec * 3.5) * 0.04;
    drawIsoText(ctx, cam, 10.5, 10.52, 'EM ROTA', '#eba030', 8);
    if (!uiState.isTitleScreen) {
      drawCompactCanvasBadge(
        ctx,
        cam,
        10.5,
        10.45,
        0.52 + pulse,
        `${Math.max(1, Math.ceil(trip.remainingMin))}m`,
        '#eba030',
        '#111722'
      );
    }
  }

  return computeWorldBounds(cam, 9.3, 9.95, 11.75, 11.0, 1.05);
}

function drawWorker(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  w: WorkerState,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const bob = Math.abs(Math.sin(w.walkCycle)) * 0.06;
  const isRepairing = w.behavior === 'repairing';
  const workTilt = isRepairing
    ? Math.sin(uiState.realTimeSec * 7) * 0.04
    : 0;

  const isSelected =
    uiState.selectedEntity?.kind === 'worker' &&
    uiState.selectedEntity.workerId === w.id;
  if (isSelected) {
    drawSelectionRing(ctx, cam, w.x, w.y, 0.46);
  }
  drawShadowEllipse(ctx, cam, w.x, w.y, 0.45, 0.45, 0.26);

  const vestColors: Record<WorkerId, { top: string; right: string; left: string }> = {
    marcos: { top: '#eb9d38', right: '#c97d22', left: '#9e5e15' },
    clara: { top: '#4eb3c9', right: '#358da1', left: '#266c7d' },
    tiago: { top: '#4cb584', right: '#348f65', left: '#246c4b' },
  };
  const vest = vestColors[w.id];

  // Pernas
  drawIsoBox(ctx, cam, w.x - 0.13, w.y - 0.1, 0, 0.26, 0.2, 0.34 + bob * 0.4, {
    top: '#384659',
    right: '#293545',
    left: '#1e2734',
  });

  // Tronco / colete
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.16 + workTilt,
    w.y - 0.13,
    0.34 + bob,
    0.32,
    0.26,
    0.4,
    vest
  );

  // Cabeça
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.12 + workTilt,
    w.y - 0.11,
    0.74 + bob,
    0.24,
    0.22,
    0.22,
    {
      top: '#e7c19e',
      right: '#cf9f7a',
      left: '#b3835f',
    }
  );

  // Capacete de segurança
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.14 + workTilt,
    w.y - 0.13,
    0.94 + bob,
    0.28,
    0.26,
    0.1,
    {
      top: '#f2c94c',
      right: '#d9ab2e',
      left: '#b58a1c',
    }
  );

  // Prop discreto conforme comportamento (prancheta, peça conferida ou ferramenta)
  if (w.behavior === 'checking_clipboard') {
    drawIsoBox(ctx, cam, w.x + 0.15, w.y + 0.05, 0.56 + bob, 0.16, 0.12, 0.05, {
      top: '#e2e8f0',
      right: '#94a3b8',
      left: '#64748b',
    });
  } else if (w.behavior === 'checking_belt' && w.id === 'marcos' && engine.incident.stage >= 1) {
    // Marcos segurando chapa para conferir contra a luz
    drawIsoBox(ctx, cam, w.x + 0.16, w.y - 0.08, 0.6 + bob, 0.18, 0.18, 0.04, {
      top: '#cbd5e1',
      right: '#a68067',
      left: '#64748b',
    });
  } else if (isRepairing) {
    drawIsoBox(ctx, cam, w.x + 0.14, w.y - 0.1, 0.54 + bob, 0.22, 0.06, 0.06, {
      top: '#cbd5e1',
      right: '#94a3b8',
      left: '#64748b',
    });
  }

  // Marcador diegético clicável para pausas espontâneas.
  const breakLabel = w.behavior === 'coffee_break' ? '☕' : w.behavior === 'chatting' ? '···' : w.behavior === 'bathroom' ? 'WC' : '';
  if (breakLabel) {
    const marker = worldToScreen(cam, w.x, w.y, 1.36 + bob);
    ctx.save();
    ctx.fillStyle = 'rgba(12, 18, 27, 0.94)';
    ctx.strokeStyle = '#e7b45e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, Math.max(8, 10 * cam.zoom), 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff0c8';
    ctx.font = `700 ${Math.max(8, Math.round(9 * cam.zoom))}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(breakLabel, marker.x, marker.y + 0.5);
    ctx.restore();
  }

  // Sinal sutil de observação/dúvida sobre o operador quando percebe algo (não entrega a causa!)
  if (
    !uiState.isTitleScreen &&
    w.concernLevel > 0.42 &&
    w.behavior !== 'repairing'
  ) {
    const bubble = worldToScreen(cam, w.x, w.y, 1.32 + bob);
    const pulse = 0.78 + Math.sin(uiState.realTimeSec * 3.2) * 0.22;
    ctx.save();
    ctx.globalAlpha = pulse * 0.85;
    ctx.fillStyle = 'rgba(20, 26, 36, 0.9)';
    ctx.strokeStyle = 'rgba(235, 160, 48, 0.7)';
    ctx.lineWidth = 1.2;
    const r = Math.max(7, 9 * cam.zoom);
    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f5c26b';
    ctx.font = `700 ${Math.max(9, Math.round(11 * cam.zoom))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('···', bubble.x, bubble.y);
    ctx.restore();
  }

  return computeWorldBounds(cam, w.x - 0.35, w.y - 0.35, w.x + 0.35, w.y + 0.35, 1.25);
}

function drawMaintenanceCone(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number
): void {
  drawIsoBox(ctx, cam, wx - 0.14, wy - 0.14, 0, 0.28, 0.28, 0.06, {
    top: '#ea580c',
    right: '#c2410c',
    left: '#9a3412',
  });
  drawIsoCylinder(ctx, cam, wx, wy, 0.06, 0.11, 0.34, '#f8fafc', '#ea580c');
}

function drawVisualPulses(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  for (let i = 0; i < engine.pulsePool.length; i++) {
    const p = engine.pulsePool[i];
    if (!p.active) continue;
    const t = Math.min(1, p.ageSec / p.maxAgeSec);
    const pt = worldToScreen(cam, p.x, p.y, p.z);

    if (p.kind === 'oil_puff') {
      ctx.save();
      ctx.globalAlpha = (1 - t) * (p.intense ? 0.42 : 0.24);
      ctx.fillStyle = p.intense ? '#cbd5e1' : '#94a3b8';
      const radius = (5 + t * 14) * cam.zoom;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (p.kind === 'press_stroke') {
      ctx.save();
      ctx.globalAlpha = (1 - t) * (p.intense ? 0.52 : 0.24);
      ctx.strokeStyle = p.intense ? '#f59e0b' : '#cbd5e1';
      ctx.lineWidth = (p.intense ? 2 : 1.2) * cam.zoom;
      ctx.beginPath();
      ctx.ellipse(
        pt.x,
        pt.y,
        (10 + t * 24) * cam.zoom,
        (5 + t * 12) * cam.zoom,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    } else if (p.kind === 'spark') {
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(1.5, (3 - t * 2) * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (p.kind === 'scrap_toss') {
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#a37e67';
      ctx.lineWidth = 1;
      const sz = 5 * cam.zoom;
      ctx.fillRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz * 0.7);
      ctx.strokeRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz * 0.7);
      ctx.restore();
    } else if (p.kind === 'box_done') {
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.7;
      ctx.fillStyle = '#4ade80';
      ctx.font = `700 ${Math.max(10, Math.round(11 * cam.zoom))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('+1', pt.x, pt.y);
      ctx.restore();
    }
  }
}

function drawSelectionRing(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  radiusWorld: number
): void {
  const pt = worldToScreen(cam, wx, wy, 0.02);
  ctx.save();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(
    pt.x,
    pt.y,
    radiusWorld * cam.unitW * 0.6,
    radiusWorld * cam.unitH * 0.6,
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();
  ctx.restore();
}

function drawEmptyOperatorSpot(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  realTimeSec: number
): void {
  const pt = worldToScreen(cam, wx, wy, 0.02);
  const alpha = 0.48 + Math.sin(realTimeSec * 2.5) * 0.18;
  ctx.save();
  ctx.strokeStyle = `rgba(235, 160, 48, ${alpha})`;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.ellipse(pt.x, pt.y, 0.34 * cam.unitW * 0.6, 0.34 * cam.unitH * 0.6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawCompactCanvasBadge(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz: number,
  text: string,
  bgColor: string,
  textColor: string
): void {
  const p = worldToScreen(cam, wx, wy, wz);
  ctx.save();
  ctx.font = `700 ${Math.max(9, Math.round(10 * cam.zoom))}px "JetBrains Mono", monospace`;
  const w = Math.max(18, ctx.measureText(text).width + 10);
  const h = Math.max(16, 17 * cam.zoom);
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(p.x - w * 0.5, p.y - h * 0.5, w, h, 4);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, p.x, p.y + 0.5);
  ctx.restore();
}

function drawMachineLabels(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): void {
  const specs: Array<{
    id: MachineId;
    wx: number;
    wy: number;
    wz: number;
    accent: string;
  }> = [
    { id: 'press', wx: 2.8, wy: 2.8, wz: 3.3, accent: '#eba030' },
    { id: 'assembly', wx: 7.2, wy: 2.8, wz: 2.68, accent: '#4ab2d4' },
    { id: 'packaging', wx: 7.8, wy: 7.3, wz: 2.65, accent: '#42ba84' },
  ];

  const selectedMachineId =
    uiState.selectedEntity?.kind === 'machine'
      ? uiState.selectedEntity.machineId
      : null;

  for (const s of specs) {
    const m = engine.machines[s.id];
    const p = worldToScreen(cam, s.wx, s.wy, s.wz);
    const isSelected = selectedMachineId === s.id;
    const isHovered = uiState.hoveredEntityKey === `machine:${s.id}`;
    const isDowntime = m.status === 'MAINTENANCE' || m.status === 'ADJUSTING';
    const isNoTape = s.id === 'packaging' && engine.factoryIssues.tapeRemaining <= 0;
    const isStopped = m.status === 'NO_MATERIAL' || isNoTape;
    const isStarvedOrBlocked = m.status === 'STARVED' || m.status === 'BLOCKED';

    const label = isDowntime
      ? `${m.code} · ${Math.ceil(m.downtimeRemainingMin)}m`
      : isStopped
        ? `${m.code} · !`
        : m.code;

    const statusDotColor = isStopped
      ? '#ef4444'
      : isDowntime || isStarvedOrBlocked
        ? '#eba030'
        : '#42ba84';

    ctx.save();
    ctx.font = `600 ${Math.max(10, Math.round(11 * cam.zoom))}px "JetBrains Mono", monospace`;
    const textW = ctx.measureText(label).width;
    const dotR = Math.max(2.5, 3 * cam.zoom);
    const padX = 7 * cam.zoom;
    const boxW = textW + padX * 2 + dotR * 2 + 5;
    const boxH = Math.max(18, 20 * cam.zoom);

    ctx.fillStyle = isSelected
      ? 'rgba(15, 23, 34, 0.96)'
      : 'rgba(15, 21, 30, 0.88)';
    ctx.strokeStyle = isSelected
      ? '#f8fafc'
      : isHovered
        ? '#cbd5e1'
        : isStopped
          ? '#ef4444'
          : isDowntime
            ? '#eba030'
            : s.accent;
    ctx.lineWidth = isSelected ? 1.8 : 1.1;

    ctx.beginPath();
    ctx.roundRect(p.x - boxW * 0.5, p.y - boxH * 0.5, boxW, boxH, 4);
    ctx.fill();
    ctx.stroke();

    // Ponto de estado visual imediato
    const dotX = p.x - boxW * 0.5 + padX + dotR;
    ctx.fillStyle = statusDotColor;
    ctx.beginPath();
    ctx.arc(dotX, p.y, dotR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isStopped ? '#fca5a5' : isDowntime ? '#fbbf24' : '#e6edf5';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, dotX + dotR + 5, p.y + 0.5);
    ctx.restore();
  }
}

function drawObservationReticle(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  machineId: MachineId,
  realTimeSec: number
): void {
  const centerMap: Record<MachineId, { wx: number; wy: number; wz: number }> = {
    press: { wx: 2.8, wy: 2.8, wz: 1.2 },
    assembly: { wx: 7.2, wy: 2.8, wz: 1.0 },
    packaging: { wx: 7.8, wy: 7.3, wz: 1.0 },
  };
  const c = centerMap[machineId];
  const p = worldToScreen(cam, c.wx, c.wy, c.wz);
  const r = (46 + Math.sin(realTimeSec * 3.4) * 3) * cam.zoom;

  ctx.save();
  ctx.strokeStyle = 'rgba(245, 194, 107, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function computeWorldBounds(
  cam: IsoCamera,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  zMax: number
): { minX: number; minY: number; maxX: number; maxY: number } {
  const corners = [
    worldToScreen(cam, x0, y0, 0),
    worldToScreen(cam, x1, y0, 0),
    worldToScreen(cam, x1, y1, 0),
    worldToScreen(cam, x0, y1, 0),
    worldToScreen(cam, x0, y0, zMax),
    worldToScreen(cam, x1, y0, zMax),
    worldToScreen(cam, x1, y1, zMax),
    worldToScreen(cam, x0, y1, zMax),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  // Padding generoso para toque confortável em celular
  const pad = 10;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}
