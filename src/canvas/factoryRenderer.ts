import { SimulationEngine } from '../engine/simulation';
import {
  FacilityState,
  FacilityType,
  InstalledAuxMachine,
  MachineId,
  ProductId,
  WorkerId,
  WorkerState,
} from '../engine/types';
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
  | { kind: 'aux_machine'; auxMachineId: string }
  | { kind: 'worker'; workerId: WorkerId; machineId: MachineId }
  | { kind: 'employee'; employeeId: string }
  | { kind: 'raw_stock' }
  | { kind: 'dispatch_stock' }
  | { kind: 'vehicle' }
  | { kind: 'facility'; facilityId: string };

export interface PickTarget {
  kind: SelectedEntity['kind'];
  machineId?: MachineId;
  auxMachineId?: string;
  workerId?: WorkerId;
  employeeId?: string;
  facilityId?: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export function getEntityKey(
  entity: Pick<
    PickTarget,
    'kind' | 'machineId' | 'auxMachineId' | 'workerId' | 'employeeId' | 'facilityId'
  > | null
): string | null {
  if (!entity) return null;
  switch (entity.kind) {
    case 'machine':
      return `machine:${entity.machineId ?? ''}`;
    case 'aux_machine':
      return `aux_machine:${entity.auxMachineId ?? ''}`;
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

function getProductPalette(productId: ProductId, defective: boolean) {
  if (defective) {
    return { top: '#c4c7cd', right: '#a67f66', left: '#85624d', boxTop: '#c9a476' };
  }
  switch (productId) {
    case 'reinforced_panel':
      return { top: '#e2bc7d', right: '#b88c48', left: '#8f692e', boxTop: '#d6aa63' };
    case 'precision_assembly':
      return { top: '#bae6fd', right: '#38bdf8', left: '#0284c7', boxTop: '#9ecfe0' };
    case 'automotive_module':
      return { top: '#7dd3fc', right: '#2563eb', left: '#1d4ed8', boxTop: '#7db5e0' };
    case 'smart_enclosure':
      return { top: '#ddd6fe', right: '#8b5cf6', left: '#6d28d9', boxTop: '#b7a6e8' };
    default:
      return { top: '#e2e8f0', right: '#94a3b8', left: '#64748b', boxTop: '#dfb982' };
  }
}

export function getAuxBayCoords(bayIndex: number): { x: number; y: number } {
  if (bayIndex === 0) return { x: 13.05, y: 1.55 };
  if (bayIndex === 1) return { x: 16.05, y: 1.55 };
  if (bayIndex === 2) return { x: 20.1, y: 3.15 };
  return { x: 23.3, y: 3.15 };
}

export function renderFactoryDiorama(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): PickTarget[] {
  if (!cachedBgGradient || cachedBgWidth !== width || cachedBgHeight !== height) {
    const bg = ctx.createRadialGradient(
      width * 0.52,
      height * 0.44,
      30,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.85
    );
    bg.addColorStop(0, '#1f2937');
    bg.addColorStop(0.58, '#141b26');
    bg.addColorStop(1, '#0b1018');
    cachedBgGradient = bg;
    cachedBgWidth = width;
    cachedBgHeight = height;
  }
  ctx.fillStyle = cachedBgGradient;
  ctx.fillRect(0, 0, width, height);

  const expansionLevel = engine.management.expansionLevel;
  const totalWidth = 12 + expansionLevel * 7.5;

  // 1. Laje industrial escalável, avenida frontal e canteiro de obras se em expansão
  drawDioramaBaseSlab(ctx, cam, engine, uiState.realTimeSec);

  // 2. Paredes cutaway industriais extensíveis + iluminação natural
  drawCutawayWallsAndSunbeams(ctx, cam, expansionLevel, totalWidth);

  // 3. Marcações de setores, corredores de circulação e acessos
  drawSectorFloorMarkings(ctx, cam, engine, uiState, totalWidth);

  // 4. Galpão Produtivo Ala 2 (piso e pórtico traseiro desenhados antes das máquinas internas)
  const prodHall = engine.management.facilities.find((f) => f.type === 'production_hall');
  if (prodHall && prodHall.constructionRemainingMin <= 0) {
    drawProductionHallFloorAndBack(ctx, cam, engine, uiState.realTimeSec);
  }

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

  // Empilhadeira animada circulando no corredor logístico da fábrica
  const forkliftPos = computeForkliftPose(uiState.realTimeSec, expansionLevel, engine);
  drawables.push({
    depth: forkliftPos.x + forkliftPos.y + 0.15,
    draw: () => drawAnimatedForklift(ctx, cam, forkliftPos, engine),
  });

  // Veículo de entrega animado na via frontal
  drawables.push({
    depth: 22.4,
    draw: () => {
      const box = drawDeliveryVehicle(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'vehicle', bounds: box });
    },
  });

  // Prédios e instalações proporcionais
  engine.management.facilities.forEach((facility, index) => {
    const placement = getFacilityPlacement(facility, index, engine.management.facilities);
    const depthOffset = facility.type === 'production_hall' ? -3.4 : 0.35;
    drawables.push({
      depth: placement.x + placement.y + placement.w * 0.4 + placement.d * 0.4 + depthOffset,
      draw: () => {
        const box = drawFacilityBuilding(ctx, cam, facility, placement, uiState);
        pickTargets.push({ kind: 'facility', facilityId: facility.id, bounds: box });
      },
    });
  });

  // Máquinas paralelas/auxiliares instaladas no Galpão Ala 2 e Módulo 2
  for (const aux of engine.management.installedAuxMachines) {
    const bay = getAuxBayCoords(aux.bayIndex);
    drawables.push({
      depth: bay.x + bay.y + 1.9,
      draw: () => {
        const box = drawAuxMachine(ctx, cam, aux, bay.x, bay.y, engine, uiState);
        pickTargets.push({ kind: 'aux_machine', auxMachineId: aux.id, bounds: box });
      },
    });
  }

  // Equipe administrativa, técnica e operadores extras circulando nos setores
  const additionalStaff = engine.management.employees.filter(
    (employee) =>
      employee.active &&
      employee.shift === engine.management.activeShift &&
      !employee.linkedWorkerId
  );
  additionalStaff.forEach((employee, staffIndex) => {
    const placement = getStaffPlacement(
      employee.role,
      staffIndex,
      engine.management.facilities,
      uiState.realTimeSec
    );
    if (!placement) return;
    const onBreak = ['coffee_break', 'chatting', 'bathroom'].includes(
      employee.breakBehavior ?? 'working'
    );
    const breakSpot =
      employee.breakBehavior === 'coffee_break'
        ? { x: 4.1, y: 7.75 }
        : employee.breakBehavior === 'chatting'
          ? { x: 5.45, y: 7.1 }
          : { x: 1.5, y: 7.75 };
    const position = onBreak ? breakSpot : placement;
    drawables.push({
      depth: position.x + position.y + 0.3,
      draw: () => {
        const bounds = drawManagementEmployee(
          ctx,
          cam,
          employee,
          position.x,
          position.y,
          uiState
        );
        pickTargets.push({ kind: 'employee', employeeId: employee.id, bounds });
      },
    });
  });

  // Operadores principais da linha (Marcos, Clara, Tiago)
  (['marcos', 'clara', 'tiago'] as WorkerId[]).forEach((wid) => {
    const assignedEmployee = engine.management.employees.find(
      (employee) =>
        employee.active &&
        employee.shift === engine.management.activeShift &&
        employee.linkedWorkerId === wid
    );
    const w = engine.workers[wid];
    if (!assignedEmployee) {
      if (!uiState.isTitleScreen) {
        drawables.push({
          depth: w.x + w.y - 0.1,
          draw: () => drawEmptyOperatorSpot(ctx, cam, w.x, w.y, uiState.realTimeSec),
        });
      }
      return;
    }
    const displayWorker: WorkerState = {
      ...w,
      name: assignedEmployee.name,
      competence: assignedEmployee.skill / 100,
      initiative: assignedEmployee.initiative / 100,
      reliability: assignedEmployee.reliability / 100,
    };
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

  // Pulsos ambientais (fumaça, faíscas, +1 caixa)
  drawVisualPulses(ctx, cam, engine);

  // Rótulos limpos das estações e células paralelas
  if (!uiState.isTitleScreen) {
    drawMachineLabels(ctx, cam, engine, uiState);
  }

  // Retícula discreta de observação
  if (uiState.observingMachineId && !uiState.isTitleScreen) {
    drawObservationReticle(ctx, cam, uiState.observingMachineId, uiState.realTimeSec);
  }

  return pickTargets;
}

function drawDioramaBaseSlab(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  realTimeSec: number
): void {
  const expansionLevel = engine.management.expansionLevel;
  const totalWidth = 12 + expansionLevel * 7.5;

  // Sombra projetada sob o terreno industrial completo
  const s0 = worldToScreen(cam, 0.2, 0.2, -0.62);
  const s1 = worldToScreen(cam, totalWidth + 0.3, 0.2, -0.62);
  const s2 = worldToScreen(cam, totalWidth + 0.3, 12.15, -0.62);
  const s3 = worldToScreen(cam, 0.2, 12.15, -0.62);
  fillPolygon(ctx, [s0, s1, s2, s3], 'rgba(3, 6, 12, 0.56)');

  // Laje principal da fábrica (0..12, 0..10)
  drawIsoBox(ctx, cam, 0, 0, -0.48, 12, 10, 0.48, {
    top: '#2d3746',
    right: '#1e2632',
    left: '#151c26',
    stroke: 'rgba(255, 255, 255, 0.05)',
  });

  // Grade de juntas de dilatação do piso principal
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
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

  // Expansões físicas do parque industrial (7.5 un. por módulo)
  for (let level = 0; level < expansionLevel; level++) {
    const x = 12 + level * 7.5;
    drawIsoBox(ctx, cam, x, 0, -0.48, 7.5, 10, 0.48, {
      top: level === 0 ? '#313c4d' : '#344154',
      right: '#202936',
      left: '#171f2b',
      stroke: 'rgba(255,255,255,0.05)',
    });
    for (let gx = 1; gx < 7.5; gx += 1.5) {
      const a = worldToScreen(cam, x + gx, 0, 0.004);
      const b = worldToScreen(cam, x + gx, 10, 0.004);
      ctx.strokeStyle = 'rgba(255,255,255,0.032)';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    drawIsoText(
      ctx,
      cam,
      x + 3.75,
      0.32,
      level === 0 ? 'EXPANSÃO · ALA 2' : 'EXPANSÃO · ALA 3',
      'rgba(210,224,238,0.34)',
      8
    );
  }

  // Canteiro de obras animado enquanto uma expansão está em andamento
  if (engine.management.expansionRemainingMin > 0) {
    const ex = 12 + expansionLevel * 7.5;
    drawIsoBox(ctx, cam, ex, 0.2, -0.48, 7.2, 9.6, 0.4, {
      top: '#4b4539',
      right: '#353027',
      left: '#26221c',
      stroke: 'rgba(235, 160, 48, 0.28)',
    });
    drawIsoFloorRect(
      ctx,
      cam,
      ex + 0.2,
      0.4,
      6.8,
      9.2,
      -0.06,
      'rgba(235, 160, 48, 0.07)',
      'rgba(235, 160, 48, 0.55)',
      1.5
    );
    // Pilares de aço sendo erguidos + guindaste giratório
    const craneAngle = Math.sin(realTimeSec * 0.9) * 0.7;
    drawIsoBox(ctx, cam, ex + 3.3, 4.4, -0.08, 0.55, 0.55, 2.4, {
      top: '#f0b94b',
      right: '#c98e27',
      left: '#966718',
    });
    const jibEndX = ex + 3.55 + Math.cos(craneAngle) * 2.5;
    const jibEndY = 4.65 + Math.sin(craneAngle) * 2.2;
    const jibTop = worldToScreen(cam, ex + 3.55, 4.65, 2.32);
    const jibTip = worldToScreen(cam, jibEndX, jibEndY, 2.38);
    ctx.save();
    ctx.strokeStyle = '#f0b94b';
    ctx.lineWidth = Math.max(2, 3 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(jibTop.x, jibTop.y);
    ctx.lineTo(jibTip.x, jibTip.y);
    ctx.stroke();
    ctx.restore();

    drawCompactCanvasBadge(
      ctx,
      cam,
      ex + 3.6,
      4.8,
      2.65,
      `OBRA ${Math.ceil(engine.management.expansionRemainingMin)}m`,
      '#eba030',
      '#111722'
    );
  }

  // Via asfaltada frontal contínua (acesso logístico + docas)
  drawIsoBox(ctx, cam, 0, 10.0, -0.48, totalWidth, 1.85, 0.41, {
    top: '#202630',
    right: '#171c24',
    left: '#10141b',
    stroke: 'rgba(255, 255, 255, 0.04)',
  });
  // Calçada de concreto entre fábrica e via
  drawIsoFloorRect(ctx, cam, 0, 9.75, totalWidth, 0.25, 0.008, '#414d5e');
  // Faixa tracejada central da avenida
  ctx.save();
  ctx.strokeStyle = 'rgba(229, 185, 76, 0.42)';
  ctx.lineWidth = Math.max(1.2, 1.6 * cam.zoom);
  ctx.setLineDash([8 * cam.zoom, 7 * cam.zoom]);
  const rA = worldToScreen(cam, 0.3, 10.95, -0.06);
  const rB = worldToScreen(cam, totalWidth - 0.3, 10.95, -0.06);
  ctx.beginPath();
  ctx.moveTo(rA.x, rA.y);
  ctx.lineTo(rB.x, rB.y);
  ctx.stroke();
  ctx.restore();

  // Baia demarcada de embarque do caminhão
  drawIsoFloorRect(
    ctx,
    cam,
    9.25,
    10.08,
    2.55,
    1.12,
    -0.055,
    'rgba(229, 177, 67, 0.07)',
    'rgba(229, 177, 67, 0.42)',
    1.2
  );
}

function drawCutawayWallsAndSunbeams(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  expansionLevel: number,
  totalWidth: number
): void {
  // Parede noroeste (wx = 0, wy = 0..10)
  drawIsoBox(ctx, cam, -0.22, 0, 0, 0.22, 10, 2.35, {
    top: '#47556b',
    right: '#344053',
    left: '#252e3c',
  });
  drawIsoBox(ctx, cam, -0.02, 0, 0, 0.05, 10, 0.38, {
    top: '#2a3341',
    right: '#212935',
    left: '#1a212b',
  });
  // Janelas industriais altas (noroeste)
  [1.4, 5.4].forEach((wy) => {
    drawIsoBox(ctx, cam, -0.04, wy, 1.32, 0.06, 3.0, 0.68, {
      top: '#9bcce8',
      right: '#84bada',
      left: '#5c8ead',
    });
  });

  // Parede nordeste contínua ao longo da fábrica expandida (wy = 0, wx = 0..totalWidth)
  drawIsoBox(ctx, cam, 0, -0.22, 0, totalWidth, 0.22, 2.35, {
    top: '#47556b',
    right: '#2c3747',
    left: '#273140',
  });
  drawIsoBox(ctx, cam, 0, -0.02, 0, totalWidth, 0.05, 0.38, {
    top: '#2a3341',
    right: '#1e2530',
    left: '#1a212b',
  });

  // Janelas clerestório nordeste (repetem nos módulos expandidos!)
  const winStarts = [1.8, 6.6];
  if (expansionLevel >= 1) winStarts.push(13.2, 16.4);
  if (expansionLevel >= 2) winStarts.push(20.6, 23.8);
  for (const wx of winStarts) {
    drawIsoBox(ctx, cam, wx, -0.04, 1.32, 2.5, 0.06, 0.68, {
      top: '#9bcce8',
      right: '#6ea4c4',
      left: '#84bada',
    });
  }

  // Pilares metálicos estruturais
  const pillars = [0, 5.1, 11.74];
  if (expansionLevel >= 1) pillars.push(15.6, 19.24);
  if (expansionLevel >= 2) pillars.push(23.1, 26.74);
  for (const px of pillars) {
    drawIsoBox(ctx, cam, px, -0.22, 0, 0.26, 0.26, 2.48, {
      top: '#5d6e87',
      right: '#414f64',
      left: '#2d3746',
    });
  }

  // Feixes suaves de luz natural
  drawIsoFloorRect(ctx, cam, 0.1, 1.5, 2.4, 2.8, 0.006, 'rgba(246, 211, 138, 0.045)');
  drawIsoFloorRect(ctx, cam, 5.8, 0.4, 3.2, 2.2, 0.006, 'rgba(246, 211, 138, 0.04)');
}

function drawSectorFloorMarkings(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState,
  totalWidth: number
): void {
  // Corredor principal de circulação logística / empilhadeira
  drawIsoFloorRect(
    ctx,
    cam,
    0.15,
    5.16,
    totalWidth - 0.3,
    0.54,
    0.006,
    'rgba(18, 25, 36, 0.38)',
    'rgba(229, 177, 67, 0.34)',
    1.1
  );
  // Corredor transversal de acesso à ala de apoio
  drawIsoFloorRect(
    ctx,
    cam,
    5.52,
    5.7,
    0.52,
    4.0,
    0.006,
    'rgba(18, 25, 36, 0.32)',
    'rgba(148, 163, 184, 0.2)',
    1
  );

  // Setores produtivos da linha principal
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
      dx: 4.2,
      dy: 3.75,
      accent: 'rgba(74, 178, 212, 0.58)',
      fill: 'rgba(74, 178, 212, 0.07)',
      label: '02 MONTAGEM',
    },
    {
      id: 'packaging',
      wx: 6.2,
      wy: 6.0,
      dx: 3.15,
      dy: 3.15,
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
    const labelWx = s.id === 'assembly' ? s.wx + s.dx - 0.75 : s.wx + s.dx * 0.5;
    const labelWy = s.wy + s.dy - 0.25;
    drawIsoText(
      ctx,
      cam,
      labelWx,
      labelWy,
      s.label,
      isSelected ? '#f8fafc' : s.accent,
      9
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
    dispatchSelected
      ? '#f8fafc'
      : dispatchHovered
        ? '#e2e8f0'
        : 'rgba(229, 177, 67, 0.36)',
    dispatchSelected ? 2.2 : 1.2
  );
  drawIsoText(
    ctx,
    cam,
    10.5,
    8.75,
    'EXPEDIÇÃO',
    dispatchSelected ? '#f8fafc' : 'rgba(229, 177, 67, 0.68)',
    8
  );

  // Baias extras no Módulo 2 (se expandido)
  if (engine.management.expansionLevel >= 2) {
    [2, 3].forEach((idx) => {
      const b = getAuxBayCoords(idx);
      drawIsoFloorRect(
        ctx,
        cam,
        b.x - 0.15,
        b.y - 0.15,
        2.5,
        2.05,
        0.008,
        'rgba(74, 178, 212, 0.05)',
        'rgba(74, 178, 212, 0.35)',
        1.1
      );
      drawIsoText(ctx, cam, b.x + 1.1, b.y + 1.72, `BAIA L3-0${idx - 1}`, 'rgba(125,211,252,0.55)', 7);
    });
  }
}

function drawProductionHallFloorAndBack(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  realTimeSec: number
): void {
  // Piso epóxi técnico do Galpão Ala 2
  drawIsoFloorRect(
    ctx,
    cam,
    12.25,
    0.35,
    6.95,
    4.7,
    0.01,
    'rgba(48, 72, 96, 0.38)',
    'rgba(96, 165, 250, 0.55)',
    1.6
  );
  // Demarcação das 2 baias internas de máquinas paralelas
  [0, 1].forEach((bayIdx) => {
    const b = getAuxBayCoords(bayIdx);
    drawIsoFloorRect(
      ctx,
      cam,
      b.x - 0.18,
      b.y - 0.18,
      2.56,
      2.6,
      0.014,
      'rgba(235, 160, 48, 0.06)',
      'rgba(235, 160, 48, 0.45)',
      1.2
    );
    drawIsoText(
      ctx,
      cam,
      b.x + 1.1,
      b.y + 2.22,
      `BAIA L2-0${bayIdx + 1}`,
      'rgba(245, 194, 107, 0.68)',
      7
    );
  });

  // Colunas de aço traseiras e viga de ponte rolante
  [12.3, 15.65, 19.0].forEach((px) => {
    drawIsoBox(ctx, cam, px, 0.36, 0, 0.22, 0.22, 2.38, {
      top: '#60748d',
      right: '#435369',
      left: '#2f3b4d',
    });
  });
  // Trilho longitudinal da ponte rolante (viga amarela industrial)
  drawIsoBox(ctx, cam, 12.3, 0.4, 2.24, 6.9, 0.18, 0.18, {
    top: '#eba030',
    right: '#c47e1c',
    left: '#995e10',
  });
  // Carro da ponte rolante deslizando suavemente quando há máquinas ativas na Ala 2
  const anyAuxRunning = engine.management.installedAuxMachines.some(
    (m) => m.status === 'RUNNING' || m.status === 'INSTALLING'
  );
  const craneX = anyAuxRunning
    ? 15.6 + Math.sin(realTimeSec * 0.55) * 2.1
    : 14.2;
  drawIsoBox(ctx, cam, craneX, 0.45, 2.08, 0.42, 4.35, 0.16, {
    top: '#f2b84b',
    right: '#cc8f24',
    left: '#9d6a14',
  });
}

interface FacilityPlacement {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  wallTop: string;
  wallRight: string;
  wallLeft: string;
  accent: string;
  sign: string;
  label: string;
}

function getFacilityPlacement(
  facility: FacilityState,
  index: number,
  all: FacilityState[]
): FacilityPlacement {
  const sameTypeIndex = all
    .filter((item) => item.type === facility.type)
    .findIndex((item) => item.id === facility.id);

  const positions: Record<FacilityType, FacilityPlacement> = {
    locker_room: {
      x: 0.35,
      y: 5.9,
      w: 2.35,
      d: 1.75,
      h: 1.55,
      wallTop: '#566d84',
      wallRight: '#3c4e61',
      wallLeft: '#2a3847',
      accent: '#90c2db',
      sign: 'VESTIÁRIO',
      label: 'VESTIÁRIO',
    },
    cafeteria: {
      x: 2.95,
      y: 5.9,
      w: 2.45,
      d: 1.85,
      h: 1.65,
      wallTop: '#8f6c4a',
      wallRight: '#694e34',
      wallLeft: '#4e3925',
      accent: '#eab863',
      sign: 'REFEITÓRIO',
      label: 'REFEITÓRIO',
    },
    rest_area: {
      x: 0.35,
      y: 7.95,
      w: 2.35,
      d: 1.75,
      h: 1.5,
      wallTop: '#4a7569',
      wallRight: '#35574e',
      wallLeft: '#253f38',
      accent: '#82cba7',
      sign: 'DESCANSO',
      label: 'DESCANSO',
    },
    admin_office: {
      x: 2.95,
      y: 7.95,
      w: 2.48,
      d: 1.82,
      h: 2.05,
      wallTop: '#506785',
      wallRight: '#374961',
      wallLeft: '#263447',
      accent: '#8db9e6',
      sign: 'ADMIN',
      label: 'ADMINISTRAÇÃO',
    },
    vending: {
      x: 5.62,
      y: 6.2 + sameTypeIndex * 0.95,
      w: 0.48,
      d: 0.62,
      h: 1.05,
      wallTop: '#4b617a',
      wallRight: '#314257',
      wallLeft: '#223042',
      accent: '#e8a44d',
      sign: '',
      label: 'LANCHES',
    },
    spare_machine: {
      x: 10.05,
      y: 1.35,
      w: 1.65,
      d: 2.05,
      h: 1.25,
      wallTop: '#646e78',
      wallRight: '#465059',
      wallLeft: '#323a42',
      accent: '#e2ae52',
      sign: 'RESERVA',
      label: 'MÁQ. RESERVA',
    },
    production_hall: {
      x: 12.25,
      y: 0.35,
      w: 6.95,
      d: 4.7,
      h: 2.38,
      wallTop: '#4d647d',
      wallRight: '#34475c',
      wallLeft: '#253445',
      accent: '#60a5fa',
      sign: 'ALA 2',
      label: 'GALPÃO ALA 2',
    },
    hr_office: {
      x: 12.35,
      y: 5.85,
      w: 2.25,
      d: 1.85,
      h: 1.9,
      wallTop: '#516987',
      wallRight: '#394c63',
      wallLeft: '#273649',
      accent: '#93c5fd',
      sign: 'RH',
      label: 'RH',
    },
    sales_office: {
      x: 14.85,
      y: 5.85,
      w: 2.25,
      d: 1.85,
      h: 1.95,
      wallTop: '#63577d',
      wallRight: '#493f5e',
      wallLeft: '#342c45',
      accent: '#c4b5fd',
      sign: 'VENDAS',
      label: 'VENDAS',
    },
    research_office: {
      x: 17.3,
      y: 5.85,
      w: 2.05,
      d: 1.85,
      h: 1.85,
      wallTop: '#4a6b7d',
      wallRight: '#334d5c',
      wallLeft: '#233845',
      accent: '#67e8f9',
      sign: 'PESQUISA',
      label: 'PESQUISAS',
    },
    warehouse: {
      x: 12.35 + sameTypeIndex * 7.45,
      y: 7.95,
      w: 2.45,
      d: 1.82,
      h: 2.15,
      wallTop: '#76634b',
      wallRight: '#574835',
      wallLeft: '#403425',
      accent: '#d6b078',
      sign: 'ESTOQUE',
      label: 'ALMOXARIFADO',
    },
    loading_dock: {
      x: 15.0 + sameTypeIndex * 7.65,
      y: 7.95,
      w: 2.18,
      d: 1.88,
      h: 1.9,
      wallTop: '#5f6a78',
      wallRight: '#454f5b',
      wallLeft: '#313943',
      accent: '#eba030',
      sign: 'DOCA',
      label: 'DOCA CARGA',
    },
    quality_lab: {
      x: 17.35,
      y: 7.95,
      w: 2.0,
      d: 1.82,
      h: 1.78,
      wallTop: '#457063',
      wallRight: '#315449',
      wallLeft: '#233d35',
      accent: '#6ee7b7',
      sign: 'QUALIDADE',
      label: 'QUALIDADE',
    },
    rd_lab: {
      x: 19.8,
      y: 0.45,
      w: 3.4,
      d: 2.35,
      h: 2.25,
      wallTop: '#4f6482',
      wallRight: '#374861',
      wallLeft: '#263447',
      accent: '#a78bfa',
      sign: 'CENTRO P&D',
      label: 'LABORATÓRIO P&D',
    },
    training_center: {
      x: 23.45,
      y: 0.45,
      w: 3.25,
      d: 2.35,
      h: 1.95,
      wallTop: '#7c6a4a',
      wallRight: '#5c4e36',
      wallLeft: '#433826',
      accent: '#f2cb79',
      sign: 'TREINO',
      label: 'TREINAMENTO',
    },
    marketing_office: {
      x: 19.8,
      y: 5.85,
      w: 2.4,
      d: 1.85,
      h: 1.95,
      wallTop: '#73577b',
      wallRight: '#553f5c',
      wallLeft: '#3d2c42',
      accent: '#f0abfc',
      sign: 'MARCA',
      label: 'MARKETING',
    },
    recreation_area: {
      x: 22.5,
      y: 5.85,
      w: 4.1,
      d: 1.85,
      h: 1.35,
      wallTop: '#487562',
      wallRight: '#345849',
      wallLeft: '#254035',
      accent: '#86efac',
      sign: 'LAZER',
      label: 'ÁREA DE LAZER',
    },
  };

  return (
    positions[facility.type] ?? {
      x: 1 + index * 2.4,
      y: 8,
      w: 2.1,
      d: 1.7,
      h: 1.6,
      wallTop: '#52677b',
      wallRight: '#394a5b',
      wallLeft: '#273442',
      accent: '#9ac1d5',
      sign: '',
      label: facility.name.toUpperCase(),
    }
  );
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
  const h = p.h;

  // Base e destaque de seleção/hover
  if (facility.type !== 'production_hall' || underConstruction) {
    drawShadowEllipse(
      ctx,
      cam,
      p.x + p.w * 0.52,
      p.y + p.d * 0.52,
      p.w * 0.72,
      p.d * 0.72,
      0.22
    );
  }
  drawIsoFloorRect(
    ctx,
    cam,
    p.x - 0.1,
    p.y - 0.1,
    p.w + 0.2,
    p.d + 0.2,
    0.012,
    isSelected
      ? 'rgba(248,250,252,0.12)'
      : underConstruction
        ? 'rgba(235,160,48,0.09)'
        : 'rgba(180,194,211,0.045)',
    isSelected
      ? '#f8fafc'
      : isHovered
        ? '#cbd5e1'
        : issue
          ? 'rgba(239,68,68,0.88)'
          : `${p.accent}66`,
    isSelected ? 2.2 : 1.15
  );

  // Animação ativa de construção (andaimes, paredes subindo, braço de grua, faísca de solda)
  if (underConstruction) {
    const wallRise = Math.max(0.28, h * 0.46 + Math.sin(realTimeSec * 1.4) * 0.04);
    drawIsoBox(ctx, cam, p.x, p.y, 0, p.w, p.d, 0.16, {
      top: '#6e6556',
      right: '#50493e',
      left: '#3a342c',
    });
    // Paredes parciais em concreto/alvenaria
    drawIsoBox(ctx, cam, p.x + 0.08, p.y + 0.08, 0.16, p.w - 0.16, 0.16, wallRise, {
      top: '#788496',
      right: '#596575',
      left: '#414b59',
    });
    drawIsoBox(ctx, cam, p.x + 0.08, p.y + 0.08, 0.16, 0.16, p.d - 0.16, wallRise, {
      top: '#788496',
      right: '#596575',
      left: '#414b59',
    });
    // Pilares de aço/andaime nos 4 cantos
    const corners = [
      [p.x + 0.08, p.y + 0.08],
      [p.x + p.w - 0.18, p.y + 0.08],
      [p.x + 0.08, p.y + p.d - 0.18],
      [p.x + p.w - 0.18, p.y + p.d - 0.18],
    ];
    for (const [cx, cy] of corners) {
      drawIsoBox(ctx, cam, cx, cy, 0.16, 0.1, 0.1, h * 0.9, {
        top: '#eab347',
        right: '#b98324',
        left: '#8a5f17',
      });
    }
    // Faísca intermitente de soldagem na obra
    if (Math.sin(realTimeSec * 11 + p.x) > 0.65) {
      const sp = worldToScreen(cam, p.x + p.w * 0.5, p.y + 0.2, 0.16 + wallRise);
      ctx.save();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(2.5, 4 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (facility.type === 'production_hall') {
    // Galpão Produtivo Ala 2: estrutura aberta cutaway (colunas frontais laterais + letreiro de fachada)
    drawIsoBox(ctx, cam, p.x, p.y + p.d - 0.22, 0, 0.22, 0.22, 2.38, {
      top: '#60748d',
      right: '#435369',
      left: '#2f3b4d',
    });
    drawIsoBox(ctx, cam, p.x + p.w - 0.22, p.y + p.d - 0.22, 0, 0.22, 0.22, 2.38, {
      top: '#60748d',
      right: '#435369',
      left: '#2f3b4d',
    });
    // Marquise / fachada superior do galpão
    drawIsoBox(ctx, cam, p.x, p.y + p.d - 0.24, 2.15, p.w, 0.24, 0.26, {
      top: '#556c87',
      right: '#3b4e66',
      left: '#29384a',
    });
    drawIsoBox(ctx, cam, p.x + 0.2, p.y + p.d - 0.02, 2.2, p.w - 0.4, 0.04, 0.1, {
      top: '#60a5fa',
      right: '#3b82f6',
      left: '#2563eb',
    });
  } else if (facility.type === 'vending') {
    drawIsoBox(ctx, cam, p.x, p.y, 0, p.w, p.d, h, {
      top: p.wallTop,
      right: p.wallRight,
      left: p.wallLeft,
    });
    drawIsoBox(ctx, cam, p.x + 0.07, p.y + p.d - 0.05, 0.36, p.w - 0.14, 0.07, 0.48, {
      top: '#bae6fd',
      right: '#59a6bf',
      left: '#38768c',
    });
    drawIsoBox(ctx, cam, p.x + 0.1, p.y + p.d - 0.05, 0.12, p.w - 0.2, 0.08, 0.14, {
      top: '#eba030',
      right: '#b87616',
      left: '#85530d',
    });
  } else if (facility.type === 'spare_machine') {
    // Máquina reserva robusta na baia de manutenção
    drawIsoBox(ctx, cam, p.x + 0.08, p.y + 0.1, 0, p.w - 0.16, p.d - 0.2, 0.24, {
      top: '#47525e',
      right: '#313a45',
      left: '#222931',
    });
    drawIsoBox(ctx, cam, p.x + 0.2, p.y + 0.25, 0.24, p.w - 0.4, p.d - 0.55, 0.92, {
      top: '#7d8894',
      right: '#57626e',
      left: '#3f4852',
    });
    drawIsoCylinder(
      ctx,
      cam,
      p.x + p.w * 0.5,
      p.y + p.d * 0.48,
      1.16,
      0.34,
      0.2,
      '#e2ae52',
      '#9e7328'
    );
    drawIsoBox(ctx, cam, p.x + 0.2, p.y + p.d - 0.28, 0.24, p.w - 0.4, 0.14, 0.62, {
      top: '#c9933c',
      right: '#9a6d26',
      left: '#704e19',
    });
  } else if (facility.type === 'recreation_area') {
    // Área de lazer: deck verde com pergolado e mesas sombreadas
    drawIsoBox(ctx, cam, p.x, p.y, 0, p.w, p.d, 0.14, {
      top: '#3f7356',
      right: '#2e5740',
      left: '#21402f',
    });
    // Pavilhão lateral sombreado
    drawIsoBox(ctx, cam, p.x + 0.15, p.y + 0.15, 0.14, 1.55, p.d - 0.3, 1.15, {
      top: p.wallTop,
      right: p.wallRight,
      left: p.wallLeft,
    });
    drawIsoBox(ctx, cam, p.x + 0.1, p.y + 0.1, 1.29, 1.65, p.d - 0.2, 0.12, {
      top: p.accent,
      right: '#59a675',
      left: '#3e7d55',
    });
    // Pergolado aberto com mesas
    [2.05, 3.05].forEach((ox) => {
      drawIsoCylinder(ctx, cam, p.x + ox, p.y + 0.95, 0.14, 0.32, 0.28, '#d9c298', '#9c835c');
      drawIsoCylinder(ctx, cam, p.x + ox, p.y + 0.95, 0.44, 0.46, 0.08, '#86efac', '#4ade80');
    });
    // Árvores low-poly ornamentais
    drawIsoCylinder(ctx, cam, p.x + 3.72, p.y + 0.45, 0.14, 0.08, 0.45, '#7c5c3e', '#594029');
    drawIsoCylinder(ctx, cam, p.x + 3.72, p.y + 0.45, 0.56, 0.34, 0.48, '#4ade80', '#228046');
  } else {
    // Arquitetura industrial proporcional (base, corpo, janelas, portas com marquise, platibanda e equipamentos de cobertura)
    const isTwoStory =
      facility.type === 'admin_office' ||
      facility.type === 'hr_office' ||
      facility.type === 'sales_office' ||
      facility.type === 'marketing_office' ||
      facility.type === 'rd_lab';
    const isWarehouse = facility.type === 'warehouse' || facility.type === 'loading_dock';
    const isLab =
      facility.type === 'research_office' ||
      facility.type === 'quality_lab' ||
      facility.type === 'rd_lab';

    // Rodapé / embasamento de concreto
    drawIsoBox(ctx, cam, p.x - 0.03, p.y - 0.03, 0, p.w + 0.06, p.d + 0.06, 0.18, {
      top: '#475569',
      right: '#334155',
      left: '#243040',
    });

    // Corpo principal do prédio
    drawIsoBox(ctx, cam, p.x, p.y, 0.18, p.w, p.d, h - 0.18, {
      top: p.wallTop,
      right: p.wallRight,
      left: p.wallLeft,
      stroke: 'rgba(255,255,255,0.06)',
    });

    // Platibanda / beiral arquitetônico no topo + faixa de identidade visual
    drawIsoBox(ctx, cam, p.x - 0.04, p.y - 0.04, h, p.w + 0.08, p.d + 0.08, 0.13, {
      top: '#384659',
      right: '#293545',
      left: '#1e2734',
    });
    drawIsoBox(ctx, cam, p.x, p.y + p.d - 0.01, h - 0.14, p.w, 0.04, 0.11, {
      top: p.accent,
      right: p.accent,
      left: p.wallLeft,
    });

    if (isWarehouse) {
      // Telhado industrial com nervuras + porta seccional grande + doca
      const ribs = 4;
      for (let r = 0; r < ribs; r++) {
        drawIsoBox(
          ctx,
          cam,
          p.x + 0.18 + r * ((p.w - 0.36) / ribs),
          p.y + 0.14,
          h + 0.13,
          0.22,
          p.d - 0.28,
          0.11,
          { top: '#8c99a8', right: '#637180', left: '#495563' }
        );
      }
      // Grande porta seccional industrial na fachada frontal
      drawIsoBox(
        ctx,
        cam,
        p.x + p.w * 0.2,
        p.y + p.d - 0.02,
        0.18,
        p.w * 0.6,
        0.06,
        1.12,
        { top: '#cbd5e1', right: '#8d9cb0', left: '#64748b' }
      );
      if (facility.type === 'loading_dock') {
        // Rampa niveladora amarela e batentes de doca
        drawIsoBox(ctx, cam, p.x + 0.22, p.y + p.d + 0.02, 0.02, p.w - 0.44, 0.22, 0.2, {
          top: '#eba030',
          right: '#b87616',
          left: '#85530d',
        });
      }
    } else {
      // Fachada frontal (sul): porta de acesso com marquise + janela panorâmica
      const doorW = Math.min(0.46, p.w * 0.22);
      const doorX = p.x + 0.22;
      drawIsoBox(ctx, cam, doorX, p.y + p.d - 0.02, 0.18, doorW, 0.07, 0.72, {
        top: '#dce7f2',
        right: '#94a9bf',
        left: '#657a91',
      });
      // Marquise de entrada sobre a porta
      drawIsoBox(ctx, cam, doorX - 0.08, p.y + p.d, 0.9, doorW + 0.16, 0.24, 0.07, {
        top: p.accent,
        right: '#475569',
        left: '#334155',
      });
      // Faixa de janelas envidraçadas no térreo
      const winColor =
        facility.type === 'cafeteria' || facility.type === 'training_center'
          ? { top: '#fde68a', right: '#e0b758', left: '#a68232' }
          : isLab
            ? { top: '#bae6fd', right: '#5bb4d6', left: '#3882a1' }
            : { top: '#a8d1ea', right: '#669bbd', left: '#467391' };
      drawIsoBox(
        ctx,
        cam,
        doorX + doorW + 0.16,
        p.y + p.d - 0.02,
        0.38,
        Math.max(0.55, p.w - (doorW + 0.56)),
        0.06,
        0.52,
        winColor
      );
      // Janela lateral direita (fachada leste)
      drawIsoBox(
        ctx,
        cam,
        p.x + p.w - 0.02,
        p.y + 0.28,
        0.38,
        0.06,
        Math.max(0.55, p.d - 0.56),
        0.52,
        winColor
      );

      // Segundo pavimento envidraçado em prédios corporativos e P&D
      if (isTwoStory) {
        drawIsoBox(
          ctx,
          cam,
          p.x + 0.18,
          p.y + p.d - 0.02,
          1.12,
          p.w - 0.36,
          0.06,
          0.52,
          winColor
        );
        drawIsoBox(
          ctx,
          cam,
          p.x + p.w - 0.02,
          p.y + 0.24,
          1.12,
          0.06,
          p.d - 0.48,
          0.52,
          winColor
        );
      }

      // Equipamentos arquitetônicos na cobertura (claraboias, HVAC, exaustores, antena)
      if (isLab) {
        // Claraboias técnicas + unidade de ar filtrado
        drawIsoBox(ctx, cam, p.x + 0.24, p.y + 0.28, h + 0.13, p.w * 0.45, p.d * 0.44, 0.22, {
          top: '#bae6fd',
          right: '#599bb8',
          left: '#3b738c',
        });
        drawIsoBox(ctx, cam, p.x + p.w - 0.72, p.y + 0.32, h + 0.13, 0.48, 0.48, 0.3, {
          top: '#cbd5e1',
          right: '#8d9cb0',
          left: '#64748b',
        });
      } else {
        // Unidade condensadora HVAC
        drawIsoBox(ctx, cam, p.x + p.w * 0.58, p.y + 0.26, h + 0.13, 0.52, 0.42, 0.24, {
          top: '#b8c4d4',
          right: '#7e8e9e',
          left: '#596775',
        });
        if (facility.type === 'admin_office' || facility.type === 'sales_office') {
          // Pequena torre de comunicação corporativa
          drawIsoCylinder(
            ctx,
            cam,
            p.x + 0.36,
            p.y + 0.36,
            h + 0.13,
            0.05,
            0.52,
            '#cbd5e1',
            '#64748b'
          );
        } else if (facility.type === 'cafeteria') {
          // Exaustor de cozinha / claraboia
          drawIsoCylinder(
            ctx,
            cam,
            p.x + 0.52,
            p.y + 0.5,
            h + 0.13,
            0.22,
            0.18,
            '#e2d2b5',
            '#9c8867'
          );
        }
      }
    }
  }

  // Rótulo limpo do prédio
  if (facility.type !== 'vending') {
    drawIsoText(
      ctx,
      cam,
      p.x + p.w * 0.5,
      p.y + p.d + 0.22,
      p.label,
      issue ? '#f87171' : p.accent,
      7.5
    );
  }

  if (underConstruction || underRepair) {
    const mins = Math.ceil(
      underConstruction ? facility.constructionRemainingMin : facility.repairRemainingMin
    );
    drawCompactCanvasBadge(
      ctx,
      cam,
      p.x + p.w * 0.5,
      p.y + p.d * 0.5,
      h + 0.45,
      `${mins}m`,
      '#eba030',
      '#111722'
    );
  } else if (issue) {
    const bob = Math.sin(realTimeSec * 4) * 0.06;
    drawCompactCanvasBadge(
      ctx,
      cam,
      p.x + p.w * 0.5,
      p.y + p.d * 0.5,
      h + 0.48 + bob,
      '!',
      '#ef4444',
      '#ffffff'
    );
  }

  return computeWorldBounds(cam, p.x - 0.1, p.y - 0.1, p.x + p.w + 0.1, p.y + p.d + 0.1, h + 0.45);
}

function drawAuxMachine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  aux: InstalledAuxMachine,
  bx: number,
  by: number,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isSelected =
    uiState.selectedEntity?.kind === 'aux_machine' &&
    uiState.selectedEntity.auxMachineId === aux.id;
  const isHovered = uiState.hoveredEntityKey === `aux_machine:${aux.id}`;
  const isRobotic = aux.type === 'aux_compact_line';
  const prodColors = getProductPalette(engine.management.currentProduct, false);

  drawShadowEllipse(ctx, cam, bx + 1.1, by + 1.0, 2.2, 2.0, 0.28);

  if (isSelected || isHovered) {
    drawIsoFloorRect(
      ctx,
      cam,
      bx - 0.14,
      by - 0.14,
      2.48,
      2.28,
      0.016,
      isSelected ? 'rgba(248,250,252,0.14)' : 'rgba(148,163,184,0.08)',
      isSelected ? '#f8fafc' : '#cbd5e1',
      isSelected ? 2.2 : 1.4
    );
  }

  // Animação de chegada/instalação de máquina nova
  if (aux.installRemainingMin > 0) {
    const progress =
      aux.installDurationMin > 0
        ? Math.max(0.15, 1 - aux.installRemainingMin / aux.installDurationMin)
        : 0.5;
    drawIsoBox(ctx, cam, bx, by, 0, 2.2, 1.9, 0.42, {
      top: '#475569',
      right: '#334155',
      left: '#1e293b',
    });
    // Equipamento sendo baixado sobre a base
    const liftZ = 0.42 + (1 - progress) * 0.65 + Math.sin(uiState.realTimeSec * 2.5) * 0.04;
    drawIsoBox(ctx, cam, bx + 0.25, by + 0.25, liftZ, 1.7, 1.4, 1.05, {
      top: isRobotic ? '#7c3aed' : '#0284c7',
      right: isRobotic ? '#5b21b6' : '#0369a1',
      left: isRobotic ? '#4c1d95' : '#075985',
    });
    drawMaintenanceCone(ctx, cam, bx + 2.15, by + 1.95);
    drawCompactCanvasBadge(
      ctx,
      cam,
      bx + 1.1,
      by + 0.95,
      liftZ + 1.35,
      `INST. ${Math.ceil(aux.installRemainingMin)}m`,
      '#eba030',
      '#111722'
    );
    return computeWorldBounds(cam, bx - 0.15, by - 0.15, bx + 2.35, by + 2.15, 2.5);
  }

  // Base industrial da célula paralela
  drawIsoBox(ctx, cam, bx, by, 0, 2.2, 1.9, 0.46, {
    top: '#3f4f63',
    right: '#2c394a',
    left: '#1d2734',
  });

  // Cabine CNC / Célula Robotizada com visor frontal e cabeçote móvel real
  drawIsoBox(ctx, cam, bx + 0.12, by + 0.14, 0.46, 1.96, 1.62, 1.28, {
    top: isRobotic ? '#5b4b8a' : '#2f5f7d',
    right: isRobotic ? '#423569' : '#22475e',
    left: isRobotic ? '#2f254c' : '#183446',
  });

  // Visor técnico frontal mostrando o cabeçote em movimento
  drawIsoBox(ctx, cam, bx + 0.32, by + 1.73, 0.72, 1.56, 0.06, 0.72, {
    top: '#0f172a',
    right: '#1e293b',
    left: '#0f172a',
  });

  // Movimento real do pórtico/braço dentro ou acima da célula
  const active = aux.status === 'RUNNING';
  const headX = active
    ? bx + 0.65 + Math.sin(aux.cycleProgress * Math.PI * 2) * 0.45
    : bx + 0.95;
  const headZ = active
    ? 1.18 - Math.pow(Math.sin(aux.cycleProgress * Math.PI * 2), 2) * 0.24
    : 1.24;
  drawIsoBox(ctx, cam, headX, by + 1.72, headZ, 0.34, 0.12, 0.26, {
    top: isRobotic ? '#f59e0b' : '#38bdf8',
    right: isRobotic ? '#d97706' : '#0284c7',
    left: isRobotic ? '#b45309' : '#0369a1',
  });

  // Peça usinada / saída de caixa na lateral direita
  if (active) {
    const slide = aux.cycleProgress > 0.65 ? (aux.cycleProgress - 0.65) / 0.35 : 0;
    drawIsoBox(ctx, cam, bx + 2.08 + slide * 0.28, by + 0.75, 0.46, 0.32, 0.32, 0.24, {
      top: prodColors.top,
      right: prodColors.right,
      left: prodColors.left,
    });
  }

  // Farol/sinalizador de topo
  const lampColor =
    aux.status === 'RUNNING'
      ? '#34d399'
      : aux.status === 'MAINTENANCE'
        ? '#f59e0b'
        : '#ef4444';
  drawIsoCylinder(ctx, cam, bx + 1.88, by + 0.35, 1.74, 0.1, 0.18, lampColor, lampColor);

  if (aux.status === 'MAINTENANCE') {
    drawMaintenanceCone(ctx, cam, bx + 2.2, by + 1.9);
  }

  return computeWorldBounds(cam, bx - 0.15, by - 0.15, bx + 2.4, by + 2.15, 2.2);
}

interface ForkliftPose {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  forkZ: number;
  carryingBox: boolean;
}

function computeForkliftPose(
  realTimeSec: number,
  expansionLevel: number,
  engine: SimulationEngine
): ForkliftPose {
  const maxX = expansionLevel >= 1 ? 13.4 : 10.6;
  const waypoints = [
    { x: 1.3, y: 5.42, pause: 1.8, carry: false }, // Próximo à matéria-prima
    { x: 5.4, y: 5.42, pause: 0.2, carry: true },
    { x: maxX, y: 5.42, pause: 1.6, carry: true }, // Expedição / Ala 2
    { x: 5.4, y: 5.42, pause: 0.2, carry: false },
  ];
  const speed = 1.65;
  let totalTime = 0;
  const segs: Array<{
    from: (typeof waypoints)[number];
    to: (typeof waypoints)[number];
    moveT: number;
    pauseT: number;
  }> = [];
  for (let i = 0; i < waypoints.length; i++) {
    const from = waypoints[i];
    const to = waypoints[(i + 1) % waypoints.length];
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const moveT = dist / speed;
    segs.push({ from, to, moveT, pauseT: from.pause });
    totalTime += from.pause + moveT;
  }

  let t = (realTimeSec * 0.9) % totalTime;
  for (const s of segs) {
    if (t < s.pauseT) {
      const liftPhase = Math.sin((t / s.pauseT) * Math.PI);
      return {
        x: s.from.x,
        y: s.from.y,
        dirX: s.to.x >= s.from.x ? 1 : -1,
        dirY: 0,
        forkZ: 0.08 + liftPhase * 0.24,
        carryingBox: s.from.carry && (engine.management.rawMaterial > 0 || engine.management.finishedGoods > 0),
      };
    }
    t -= s.pauseT;
    if (t < s.moveT) {
      const p = t / s.moveT;
      return {
        x: s.from.x + (s.to.x - s.from.x) * p,
        y: s.from.y + (s.to.y - s.from.y) * p,
        dirX: s.to.x >= s.from.x ? 1 : -1,
        dirY: 0,
        forkZ: 0.14,
        carryingBox: s.to.carry && (engine.management.rawMaterial > 0 || engine.management.finishedGoods > 0),
      };
    }
    t -= s.moveT;
  }
  return { x: 1.3, y: 5.42, dirX: 1, dirY: 0, forkZ: 0.12, carryingBox: false };
}

function drawAnimatedForklift(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  pose: ForkliftPose,
  engine: SimulationEngine
): void {
  const { x, y, dirX, forkZ, carryingBox } = pose;
  drawShadowEllipse(ctx, cam, x, y, 0.92, 0.56, 0.28);

  // Rodas
  drawIsoBox(ctx, cam, x - 0.3, y - 0.22, 0, 0.16, 0.44, 0.14, {
    top: '#1f2937',
    right: '#111827',
    left: '#090d14',
  });
  drawIsoBox(ctx, cam, x + 0.14, y - 0.22, 0, 0.16, 0.44, 0.14, {
    top: '#1f2937',
    right: '#111827',
    left: '#090d14',
  });

  // Corpo amarelo industrial + contrapeso
  drawIsoBox(ctx, cam, x - 0.34, y - 0.2, 0.12, 0.68, 0.4, 0.28, {
    top: '#f5b038',
    right: '#d48d1e',
    left: '#a36811',
  });
  // Gaiola de proteção do operador
  drawIsoBox(ctx, cam, x - 0.22, y - 0.17, 0.4, 0.44, 0.34, 0.34, {
    top: '#334155',
    right: '#1e293b',
    left: '#0f172a',
  });
  // Mastro vertical na frente conforme direção
  const mastX = dirX > 0 ? x + 0.34 : x - 0.42;
  drawIsoBox(ctx, cam, mastX, y - 0.18, 0.08, 0.08, 0.36, 0.72, {
    top: '#64748b',
    right: '#475569',
    left: '#334155',
  });
  // Garfos e carga transportada
  const forkX = dirX > 0 ? x + 0.42 : x - 0.72;
  drawIsoBox(ctx, cam, forkX, y - 0.14, forkZ, 0.32, 0.28, 0.04, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });
  if (carryingBox) {
    const prod = getProductPalette(engine.management.currentProduct, false);
    drawIsoBox(ctx, cam, forkX + 0.02, y - 0.14, forkZ + 0.04, 0.28, 0.28, 0.24, {
      top: prod.boxTop,
      right: prod.right,
      left: prod.left,
    });
  }
}

function getStaffPlacement(
  role: string,
  index: number,
  facilities: FacilityState[],
  realTimeSec: number
): { x: number; y: number } | null {
  const walk = Math.sin(realTimeSec * 0.9 + index * 1.7) * 0.35;
  const map: Record<string, { facility: FacilityType; x: number; y: number }> = {
    hr: { facility: 'hr_office', x: 13.4, y: 7.78 },
    sales: { facility: 'sales_office', x: 15.9, y: 7.78 },
    researcher: { facility: 'research_office', x: 18.2, y: 7.78 },
    quality: { facility: 'quality_lab', x: 18.2, y: 9.82 },
    marketer: { facility: 'marketing_office', x: 20.9, y: 7.78 },
    engineer: { facility: 'rd_lab', x: 21.3, y: 2.95 },
    trainer: { facility: 'training_center', x: 24.9, y: 2.95 },
    manager: { facility: 'admin_office', x: 4.1, y: 9.82 },
  };
  if (role === 'operator')
    return {
      x: 5.8 + (index % 3) * 0.55 + walk * 0.3,
      y: 5.55 + (Math.floor(index / 3) % 2) * 0.3,
    };
  if (role === 'mechanic')
    return {
      x: 4.3 + (index % 2) * 0.5 + walk * 0.6,
      y: 4.85 + (index % 3) * 0.2,
    };
  if (role === 'supervisor')
    return {
      x: 5.2 + walk * 1.4,
      y: 5.38 + (index % 2) * 0.2,
    };
  if (role === 'cleaner')
    return {
      x: 2.8 + walk * 1.1,
      y: 7.82 + (index % 2) * 0.12,
    };
  const placement = map[role];
  if (!placement) return null;
  const active = facilities.some(
    (facility) =>
      facility.type === placement.facility &&
      facility.constructionRemainingMin <= 0 &&
      facility.repairRemainingMin <= 0
  );
  return active
    ? {
        x: placement.x + (index % 2) * 0.3 + walk * 0.25,
        y: placement.y + Math.floor(index / 2) * 0.22,
      }
    : null;
}

function drawManagementEmployee(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  employee: { id: string; role: string; name: string; breakBehavior?: string },
  x: number,
  y: number,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const timeSec = uiState.realTimeSec;
  const isSelected =
    uiState.selectedEntity?.kind === 'employee' &&
    uiState.selectedEntity.employeeId === employee.id;
  const bob = Math.abs(Math.sin(timeSec * 3.1 + x * 2)) * 0.03;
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
  drawShadowEllipse(ctx, cam, x, y, 0.31, 0.3, 0.2);
  drawIsoBox(ctx, cam, x - 0.085, y - 0.07, 0, 0.17, 0.15, 0.3, {
    top: '#3c4a5a',
    right: '#293746',
    left: '#1d2935',
  });
  drawIsoBox(ctx, cam, x - 0.12, y - 0.1, 0.3 + bob, 0.24, 0.2, 0.31, {
    top: color.top,
    right: color.side,
    left: color.left,
  });
  drawIsoBox(ctx, cam, x - 0.09, y - 0.08, 0.62 + bob, 0.18, 0.17, 0.18, {
    top: '#e2bd9b',
    right: '#bf9472',
    left: '#9c7254',
  });
  if (['mechanic', 'quality', 'researcher', 'engineer'].includes(employee.role)) {
    drawIsoBox(ctx, cam, x - 0.125, y - 0.105, 0.79 + bob, 0.25, 0.23, 0.075, {
      top: '#e8c34f',
      right: '#b48e2e',
      left: '#86691d',
    });
  } else {
    drawIsoBox(ctx, cam, x + 0.08, y + 0.02, 0.44 + bob, 0.11, 0.08, 0.11, {
      top: color.prop,
      right: '#9aa6b3',
      left: '#667483',
    });
  }
  const breakLabel =
    employee.breakBehavior === 'coffee_break'
      ? '☕'
      : employee.breakBehavior === 'chatting'
        ? '···'
        : employee.breakBehavior === 'bathroom'
          ? 'WC'
          : '';
  if (breakLabel) {
    const marker = worldToScreen(cam, x, y, 1.05 + bob);
    ctx.save();
    ctx.fillStyle = 'rgba(12,18,27,.94)';
    ctx.strokeStyle = '#e7b45e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, Math.max(8, 10 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff0c8';
    ctx.font = `700 ${Math.max(8, Math.round(9 * cam.zoom))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(breakLabel, marker.x, marker.y + 0.5);
    ctx.restore();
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
  const tier = press.modelTier ?? 1;

  const vibAmp = active && mis > 8 ? Math.min(0.062, (mis - 8) * 0.00072) : 0;
  const jitterX = vibAmp > 0 ? Math.sin(uiState.realTimeSec * 46) * vibAmp : 0;
  const jitterY =
    vibAmp > 0 ? Math.cos(uiState.realTimeSec * 39) * vibAmp * 0.72 : 0;

  drawShadowEllipse(ctx, cam, 2.8, 2.8, 2.2, 2.2, 0.28);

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
    top: tier === 3 ? '#3b4a5e' : '#4b5a6e',
    right: tier === 3 ? '#263242' : '#354254',
    left: '#1a2330',
  });

  // Mesa de matriz
  drawIsoBox(ctx, cam, 2.25, 2.25, 0.55, 1.1, 1.1, 0.2, {
    top: '#9ba9bb',
    right: '#68798e',
    left: '#4a596c',
  });

  // 4 colunas verticais de guia
  const cols = [
    [2.08, 2.08],
    [3.38, 2.08],
    [2.08, 3.38],
    [3.38, 3.38],
  ];
  for (const [cx, cy] of cols) {
    drawIsoBox(ctx, cam, cx, cy, 0.55, 0.14, 0.14, 1.55, {
      top: tier >= 2 ? '#e2e8f0' : '#d4dde8',
      right: '#97a7ba',
      left: '#67788d',
    });
  }

  // Chapa entrando / estampada / saindo conforme ciclo real
  const prodColors = getProductPalette(engine.management.currentProduct, false);
  const sheetX = active
    ? press.cycleProgress < 0.22
      ? 2.05 + (press.cycleProgress / 0.22) * 0.43
      : press.cycleProgress > 0.78
        ? 2.48 + ((press.cycleProgress - 0.78) / 0.22) * 0.85
        : 2.48
    : 2.48;
  drawIsoBox(ctx, cam, sheetX, 2.48, 0.75, 0.64, 0.64, 0.06, {
    top: prodColors.top,
    right: prodColors.right,
    left: prodColors.left,
  });

  // Cabeçote hidráulico animado + haste cromada do pistão
  const strokeCurve =
    press.status === 'RUNNING'
      ? Math.pow(Math.sin(press.cycleProgress * Math.PI), 2)
      : press.status === 'MAINTENANCE'
        ? 0.05
        : 0.2;
  const ramZ = 1.4 - strokeCurve * 0.58;
  const skewShift = active && mis > 10 ? -(mis / 100) * 0.075 * strokeCurve : 0;

  // Haste do pistão conectando coroa ao cabeçote (movimento mecânico visível)
  drawIsoCylinder(
    ctx,
    cam,
    2.8 + jitterX * 0.6,
    2.8 + jitterY * 0.6,
    ramZ + 0.34,
    0.16,
    Math.max(0.15, 2.05 - (ramZ + 0.34)),
    '#e2e8f0',
    '#94a3b8'
  );

  // Cabeçote (cor evolui nos modelos Servo/CNC)
  const ramColors =
    tier === 3
      ? { top: '#38bdf8', right: '#0284c7', left: '#0369a1' }
      : tier === 2
        ? { top: '#60a5fa', right: '#2563eb', left: '#1d4ed8' }
        : { top: '#f0943e', right: '#d86d1f', left: '#a84f14' };
  drawIsoBox(
    ctx,
    cam,
    2.22 + jitterX + skewShift,
    2.22 + jitterY,
    ramZ,
    1.16,
    1.16,
    0.34,
    ramColors
  );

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
    0.34,
    {
      top: heatWarmth ? '#6e727c' : tier === 3 ? '#2c3d52' : '#4b657a',
      right: '#354b5e',
      left: '#273848',
    }
  );
  drawIsoCylinder(
    ctx,
    cam,
    2.8 + jitterX * 0.5,
    2.8 + jitterY * 0.5,
    2.39,
    tier >= 2 ? 0.46 : 0.42,
    0.44,
    heatWarmth ? '#e59a24' : tier === 3 ? '#38bdf8' : '#6b7e94',
    heatWarmth ? '#b87616' : tier === 3 ? '#0284c7' : '#4a5b6f'
  );

  // Painel elétrico lateral
  drawIsoBox(ctx, cam, 2.02, 3.62, 0.15, 0.65, 0.25, 1.05, {
    top: '#4c5b6e',
    right: '#344152',
    left: '#202a38',
  });

  // Instalação ou manutenção ativa (cones + luz de alerta giratória + faísca)
  if (press.installRemainingMin > 0) {
    drawInstallRigOverlay(ctx, cam, 2.8, 2.8, 2.9, press.installRemainingMin, uiState.realTimeSec);
    drawMaintenanceCone(ctx, cam, 3.85, 3.72);
  } else if (press.status === 'MAINTENANCE' || press.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 3.85, 3.72);
    drawMaintenanceBeacon(ctx, cam, 2.15, 3.72, 1.32, uiState.realTimeSec);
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
  drawIsoBox(ctx, cam, 3.65, 2.45, 0.55, 2.3, 0.7, 0.18, {
    top: '#1e2836',
    right: '#344254',
    left: '#121923',
  });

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

  for (const item of engine.belt1) {
    const x = 3.72 + item.progress * 2.0;
    const yOffset = item.defective ? item.skewAngle * 0.3 : 0;
    const pal = getProductPalette(item.productId, item.defective);
    drawIsoBox(ctx, cam, x, 2.66 + yOffset, 0.73, 0.28, 0.28, 0.06, {
      top: pal.top,
      right: pal.right,
      left: pal.left,
    });
  }

  const buf = engine.assemblyInputBuffer;
  for (let i = 0; i < Math.min(6, buf.length); i++) {
    const item = buf[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const pal = getProductPalette(item.productId, item.defective);
    drawIsoBox(
      ctx,
      cam,
      5.85 + col * 0.14,
      2.52 + col * 0.28,
      0.74 + row * 0.065,
      0.22,
      0.22,
      0.055,
      { top: pal.top, right: pal.right, left: pal.left }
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
      { top: '#cbd5e1', right: '#a37e67', left: '#64748b' }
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
  const tier = asm.modelTier ?? 1;
  const jamShake =
    asm.jammedAnimTimer > 0 ? Math.sin(uiState.realTimeSec * 42) * 0.036 : 0;

  drawShadowEllipse(ctx, cam, 7.2, 2.8, 2.2, 1.9, 0.26);

  drawIsoBox(ctx, cam, 6.2, 2.05, 0, 2.0, 1.5, 0.62, {
    top: '#495a6e',
    right: '#354456',
    left: '#232e3c',
  });
  drawIsoBox(ctx, cam, 6.38, 2.2, 0.62, 1.64, 1.2, 0.12, {
    top: '#8295ab',
    right: '#5d6f85',
    left: '#435366',
  });

  // Peça em montagem com garras de fixação animadas
  const prodColors = getProductPalette(engine.management.currentProduct, false);
  const clampGap =
    asm.status === 'RUNNING'
      ? 0.04 + Math.abs(Math.cos(asm.cycleProgress * Math.PI)) * 0.12
      : 0.14;
  drawIsoBox(ctx, cam, 6.84 - clampGap, 2.66, 0.74, 0.12, 0.28, 0.14, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });
  drawIsoBox(ctx, cam, 7.42 + clampGap, 2.66, 0.74, 0.12, 0.28, 0.14, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });

  if (asm.status === 'RUNNING') {
    drawIsoBox(ctx, cam, 7.0 + jamShake, 2.62, 0.74, 0.36, 0.36, 0.13, {
      top: prodColors.top,
      right: prodColors.right,
      left: prodColors.left,
    });
  }

  if (tier === 3) {
    // Tier 3 (M-400): Braço robótico articulado industrial real
    const sweep = asm.status === 'RUNNING' ? Math.sin(asm.cycleProgress * Math.PI * 2) : 0;
    const dip = asm.status === 'RUNNING' ? Math.pow(Math.sin(asm.cycleProgress * Math.PI), 2) : 0;
    drawIsoCylinder(ctx, cam, 7.2, 2.28, 0.74, 0.26, 0.32, '#334155', '#1e293b');
    const shoulder = worldToScreen(cam, 7.2, 2.28, 1.14);
    const elbow = worldToScreen(cam, 7.2 + sweep * 0.26, 2.46, 1.82 - dip * 0.16);
    const wrist = worldToScreen(cam, 7.18 + sweep * 0.18 + jamShake, 2.75, 1.32 - dip * 0.34);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(4, 6.5 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(3, 5 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(elbow.x, elbow.y);
    ctx.lineTo(wrist.x, wrist.y);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(elbow.x, elbow.y, Math.max(3, 4.5 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Pórtico azul-petróleo (Tier 1/2) com carro deslizante e eixo vertical pneumático
    const gantryTop = tier === 2 ? '#38bdf8' : '#4aa3b5';
    const gantryRight = tier === 2 ? '#0284c7' : '#347d8c';
    const gantryLeft = tier === 2 ? '#0369a1' : '#255e6b';
    drawIsoBox(ctx, cam, 6.45, 2.15, 0.74, 0.2, 0.2, 1.15, {
      top: gantryTop,
      right: gantryRight,
      left: gantryLeft,
    });
    drawIsoBox(ctx, cam, 7.75, 2.15, 0.74, 0.2, 0.2, 1.15, {
      top: gantryTop,
      right: gantryRight,
      left: gantryLeft,
    });
    drawIsoBox(ctx, cam, 6.42, 2.12, 1.85, 1.56, 0.28, 0.22, {
      top: tier === 2 ? '#7dd3fc' : '#5bb8cb',
      right: gantryRight,
      left: gantryLeft,
    });

    const slideX =
      asm.status === 'RUNNING'
        ? 6.95 + Math.sin(asm.cycleProgress * Math.PI * 2) * 0.34 + jamShake
        : 7.05;
    const dipZ =
      asm.status === 'RUNNING'
        ? 1.38 - Math.pow(Math.sin(asm.cycleProgress * Math.PI), 2) * 0.38
        : 1.44;
    // Haste vertical do atuador
    drawIsoCylinder(
      ctx,
      cam,
      slideX + 0.16,
      2.62,
      dipZ + 0.38,
      0.06,
      Math.max(0.12, 1.86 - (dipZ + 0.38)),
      '#e2e8f0',
      '#94a3b8'
    );
    drawIsoBox(ctx, cam, slideX, 2.48, dipZ, 0.32, 0.34, 0.42, {
      top: '#f0b94b',
      right: '#cf932a',
      left: '#a16e1a',
    });
  }

  const airLeak = engine.factoryIssues.assemblyLeak;
  if (airLeak >= 12 && !engine.factoryIssues.assemblyLeakFixed) {
    const pulse = (uiState.realTimeSec * (1.2 + airLeak * 0.012)) % 1;
    const puff = worldToScreen(cam, 7.22, 2.58, 0.98);
    ctx.save();
    ctx.globalAlpha = (1 - pulse) * Math.min(0.34, airLeak / 240);
    ctx.strokeStyle = '#b9d5df';
    ctx.lineWidth = Math.max(1, cam.zoom);
    ctx.beginPath();
    ctx.arc(
      puff.x + pulse * 7 * cam.zoom,
      puff.y - pulse * 5 * cam.zoom,
      (2 + pulse * 5) * cam.zoom,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();
  }

  drawIsoBox(ctx, cam, 7.65, 3.6, 0, 0.55, 0.45, 0.92, {
    top: '#5b6c80',
    right: '#3f4e60',
    left: '#2d3948',
  });

  if (asm.installRemainingMin > 0) {
    drawInstallRigOverlay(ctx, cam, 7.2, 2.8, 2.3, asm.installRemainingMin, uiState.realTimeSec);
    drawMaintenanceCone(ctx, cam, 8.38, 3.5);
  } else if (asm.status === 'MAINTENANCE' || asm.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 8.38, 3.5);
    drawMaintenanceBeacon(ctx, cam, 7.9, 3.82, 1.05, uiState.realTimeSec);
  }

  return computeWorldBounds(cam, 6.0, 1.9, 8.45, 4.1, 2.35);
}

function drawConveyorBelt2(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): void {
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

  for (const item of engine.belt2) {
    const y = 3.72 + item.progress * 2.38;
    const xOffset = item.defective ? item.skewAngle * 0.25 : 0;
    const pal = getProductPalette(item.productId, item.defective);
    drawIsoBox(ctx, cam, 7.82 + xOffset, y, 0.73, 0.32, 0.3, 0.14, {
      top: pal.top,
      right: pal.right,
      left: pal.left,
    });
  }

  const buf = engine.packagingInputBuffer;
  for (let i = 0; i < Math.min(6, buf.length); i++) {
    const item = buf[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const pal = getProductPalette(item.productId, item.defective);
    drawIsoBox(
      ctx,
      cam,
      7.72 + col * 0.28,
      6.16,
      0.74 + row * 0.13,
      0.24,
      0.24,
      0.11,
      { top: pal.top, right: pal.right, left: pal.left }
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
  const tier = pack.modelTier ?? 1;
  const bearingWear = engine.factoryIssues.packagingBearingWear;
  const bearingJitter =
    bearingWear >= 28 ? Math.sin(uiState.realTimeSec * 34) * (bearingWear / 100) * 0.035 : 0;
  drawShadowEllipse(ctx, cam, 7.85, 7.4, 2.25, 1.9, 0.26);

  drawIsoBox(ctx, cam, 6.8, 6.45, 0, 2.1, 1.7, 0.62, {
    top: '#47596b',
    right: '#344454',
    left: '#232f3d',
  });

  // Túnel selador (evolui de verde-esmeralda para aço inox + scanner óptico no Tier 3)
  const tunnelTop =
    bearingWear > 62
      ? '#9e7644'
      : bearingWear > 34
        ? '#8d8654'
        : tier === 3
          ? '#64748b'
          : tier === 2
            ? '#34d399'
            : '#42a377';
  drawIsoBox(ctx, cam, 7.05 + bearingJitter, 6.65, 0.62, 1.45, 1.25, 0.92, {
    top: tunnelTop,
    right: tier === 3 ? '#475569' : '#2f825d',
    left: tier === 3 ? '#334155' : '#226346',
  });

  // Braços dobradores de abas animados na entrada/saída
  const flapFold =
    pack.status === 'RUNNING' ? Math.sin(pack.cycleProgress * Math.PI * 2) * 0.14 : 0;
  drawIsoBox(ctx, cam, 6.96, 6.92 + flapFold, 0.85, 0.12, 0.24, 0.26, {
    top: '#cbd5e1',
    right: '#94a3b8',
    left: '#64748b',
  });

  // Cabeçote aplicador de fita animado
  const sealDip =
    pack.status === 'RUNNING' ? Math.pow(Math.sin(pack.cycleProgress * Math.PI), 2) * 0.16 : 0;
  drawIsoBox(ctx, cam, 7.35 + bearingJitter, 6.9, 1.54 - sealDip, 0.78, 0.68, 0.24, {
    top: bearingWear > 62 ? '#d79b45' : tier === 3 ? '#38bdf8' : '#60c294',
    right: tier === 3 ? '#0284c7' : '#3a9168',
    left: tier === 3 ? '#0369a1' : '#296e4e',
  });

  // Rolo de fita diminuindo visualmente
  const tapeRatio = engine.factoryIssues.tapeRemaining / engine.factoryIssues.tapeCapacity;
  const tapeRadius = Math.max(0.055, 0.21 * Math.min(1.15, tapeRatio));
  const tapeColor = tapeRatio <= 0.3 ? '#d17b32' : '#e5b357';
  drawIsoCylinder(
    ctx,
    cam,
    7.75 + bearingJitter,
    7.25,
    1.78 - sealDip,
    tapeRadius,
    tapeRadius * 0.9,
    tapeColor,
    '#b88835'
  );

  // Rampa de saída + empurrador pneumático
  drawIsoBox(ctx, cam, 8.9, 6.95, 0.42, 0.68, 0.68, 0.16, {
    top: '#637387',
    right: '#465466',
    left: '#323e4d',
  });
  const prod = getProductPalette(engine.management.currentProduct, false);
  if (pack.status === 'RUNNING' && pack.cycleProgress > 0.5) {
    const slide = (pack.cycleProgress - 0.5) / 0.5;
    drawIsoBox(ctx, cam, 8.68 + slide * 0.62, 7.08, 0.58, 0.38, 0.38, 0.3, {
      top: prod.boxTop,
      right: '#bd9055',
      left: '#99713d',
    });
  }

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

  if (pack.installRemainingMin > 0) {
    drawInstallRigOverlay(ctx, cam, 7.8, 7.3, 2.25, pack.installRemainingMin, uiState.realTimeSec);
    drawMaintenanceCone(ctx, cam, 8.95, 8.35);
  } else if (pack.status === 'MAINTENANCE' || pack.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 8.95, 8.35);
    drawMaintenanceBeacon(ctx, cam, 8.65, 8.0, 0.85, uiState.realTimeSec);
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
  drawIsoBox(ctx, cam, 9.75, 6.6, 0, 1.45, 1.6, 0.14, {
    top: '#a87c4b',
    right: '#845d32',
    left: '#654523',
  });

  const totalBoxes = Math.max(
    engine.management.finishedGoods,
    engine.goodPacked + engine.defectivePacked
  );
  const visualBoxes = Math.min(27, Math.floor(totalBoxes / 4) + (totalBoxes > 0 ? 1 : 0));
  const prod = getProductPalette(engine.management.currentProduct, false);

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
        top: i % 4 === 0 ? prod.boxTop : '#dfb982',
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
      9.25,
      10.08,
      2.55,
      1.12,
      -0.04,
      isSelected ? 'rgba(248, 250, 252, 0.14)' : 'rgba(203, 213, 225, 0.08)',
      isSelected ? '#f8fafc' : '#cbd5e1',
      isSelected ? 2.2 : 1.4
    );
  }

  // Caminhão se desloca suavemente na pista frontal ao sair/retornar de rota
  let drawTruck = true;
  let vx = 9.55;
  let vy = 10.22;
  let rolling = false;

  if (trip.active) {
    if (trip.phase === 'return' && trip.remainingMin <= 8) {
      // Retornando suavemente pela pista
      const p = Math.max(0, Math.min(1, trip.remainingMin / 8));
      vx = 9.55 - p * 8.5;
      vy = 10.65 - (1 - p) * 0.43;
      rolling = true;
    } else if (trip.phase === 'travel' && trip.stopIndex === 0 && trip.remainingMin > 16) {
      // Saindo da doca pela avenida à direita
      const depart = Math.min(1, (uiState.realTimeSec % 6) / 6);
      vx = 9.55 + depart * 6.5;
      vy = 10.65;
      rolling = true;
    } else {
      drawTruck = false;
    }
  }

  if (drawTruck) {
    const wheelBob = rolling ? Math.sin(uiState.realTimeSec * 22) * 0.015 : 0;
    drawShadowEllipse(ctx, cam, vx + 0.95, vy + 0.42, 2.1, 0.95, 0.34);

    // Rodas
    drawIsoBox(ctx, cam, vx + 0.25, vy + 0.04, -0.04, 0.26, 0.74, 0.24, {
      top: '#242b35',
      right: '#171d24',
      left: '#0f1318',
    });
    drawIsoBox(ctx, cam, vx + 1.42, vy + 0.04, -0.04, 0.26, 0.74, 0.24, {
      top: '#242b35',
      right: '#171d24',
      left: '#0f1318',
    });

    // Baú industrial
    drawIsoBox(ctx, cam, vx, vy + 0.06, 0.14 + wheelBob, 1.28, 0.7, 0.78, {
      top: '#e2e8f0',
      right: '#b8c4d4',
      left: '#8e9eb2',
    });
    drawIsoBox(ctx, cam, vx + 0.02, vy + 0.74, 0.38 + wheelBob, 1.24, 0.03, 0.13, {
      top: '#eba030',
      right: '#c9821f',
      left: '#a36614',
    });

    // Cabine frontal
    drawIsoBox(ctx, cam, vx + 1.3, vy + 0.08, 0.14 + wheelBob, 0.58, 0.66, 0.65, {
      top: '#4b86a8',
      right: '#356887',
      left: '#244b63',
    });
    drawIsoBox(ctx, cam, vx + 1.6, vy + 0.12, 0.44 + wheelBob, 0.29, 0.58, 0.27, {
      top: '#a9d5ec',
      right: '#7ab3d1',
      left: '#538aa8',
    });

    // Faróis acesos quando em movimento
    if (rolling) {
      const hl = worldToScreen(cam, vx + 1.92, vy + 0.4, 0.32);
      ctx.save();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.beginPath();
      ctx.arc(hl.x, hl.y, Math.max(3, 5 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (!trip.active && !uiState.isTitleScreen && engine.management.route.length > 0) {
      drawCompactCanvasBadge(
        ctx,
        cam,
        vx + 0.9,
        vy + 0.4,
        1.18,
        `${engine.management.route.length}`,
        '#42ba84',
        '#0c151c'
      );
    }
  }

  if (trip.active) {
    const pulse = Math.sin(uiState.realTimeSec * 3.5) * 0.04;
    drawIsoText(ctx, cam, 10.5, 10.62, 'EM ROTA', '#eba030', 8);
    if (!uiState.isTitleScreen) {
      drawCompactCanvasBadge(
        ctx,
        cam,
        10.5,
        10.52,
        0.55 + pulse,
        `${Math.max(1, Math.ceil(trip.remainingMin))}m`,
        '#eba030',
        '#111722'
      );
    }
  }

  return computeWorldBounds(cam, 9.2, 10.0, 11.85, 11.25, 1.1);
}

function drawInstallRigOverlay(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz: number,
  remainingMin: number,
  realTimeSec: number
): void {
  const pulse = Math.sin(realTimeSec * 5) * 0.05;
  drawCompactCanvasBadge(
    ctx,
    cam,
    wx,
    wy,
    wz + pulse,
    `INST. ${Math.ceil(remainingMin)}m`,
    '#38bdf8',
    '#0c151c'
  );
}

function drawMaintenanceBeacon(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz: number,
  realTimeSec: number
): void {
  const p = worldToScreen(cam, wx, wy, wz);
  const bright = Math.sin(realTimeSec * 8) > 0;
  ctx.save();
  ctx.fillStyle = bright ? '#fbbf24' : '#92400e';
  ctx.beginPath();
  ctx.arc(p.x, p.y, Math.max(3, 4.2 * cam.zoom), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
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
  const workTilt = isRepairing ? Math.sin(uiState.realTimeSec * 7) * 0.04 : 0;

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

  drawIsoBox(ctx, cam, w.x - 0.13, w.y - 0.1, 0, 0.26, 0.2, 0.34 + bob * 0.4, {
    top: '#384659',
    right: '#293545',
    left: '#1e2734',
  });
  drawIsoBox(ctx, cam, w.x - 0.16 + workTilt, w.y - 0.13, 0.34 + bob, 0.32, 0.26, 0.4, vest);
  drawIsoBox(ctx, cam, w.x - 0.12 + workTilt, w.y - 0.11, 0.74 + bob, 0.24, 0.22, 0.22, {
    top: '#e7c19e',
    right: '#cf9f7a',
    left: '#b3835f',
  });
  drawIsoBox(ctx, cam, w.x - 0.14 + workTilt, w.y - 0.13, 0.94 + bob, 0.28, 0.26, 0.1, {
    top: '#f2c94c',
    right: '#d9ab2e',
    left: '#b58a1c',
  });

  if (w.behavior === 'checking_clipboard') {
    drawIsoBox(ctx, cam, w.x + 0.15, w.y + 0.05, 0.56 + bob, 0.16, 0.12, 0.05, {
      top: '#e2e8f0',
      right: '#94a3b8',
      left: '#64748b',
    });
  } else if (w.behavior === 'checking_belt' && w.id === 'marcos' && engine.incident.stage >= 1) {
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

  const breakLabel =
    w.behavior === 'coffee_break'
      ? '☕'
      : w.behavior === 'chatting'
        ? '···'
        : w.behavior === 'bathroom'
          ? 'WC'
          : '';
  if (breakLabel) {
    const marker = worldToScreen(cam, w.x, w.y, 1.36 + bob);
    ctx.save();
    ctx.fillStyle = 'rgba(12, 18, 27, 0.94)';
    ctx.strokeStyle = '#e7b45e';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, Math.max(8, 10 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff0c8';
    ctx.font = `700 ${Math.max(8, Math.round(9 * cam.zoom))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(breakLabel, marker.x, marker.y + 0.5);
    ctx.restore();
  }

  if (!uiState.isTitleScreen && w.concernLevel > 0.42 && w.behavior !== 'repairing') {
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
      ctx.globalAlpha = (1 - t) * 0.72;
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
    const isInstalling = m.installRemainingMin > 0;
    const isDowntime = m.status === 'MAINTENANCE' || m.status === 'ADJUSTING';
    const isNoTape = s.id === 'packaging' && engine.factoryIssues.tapeRemaining <= 0;
    const isStopped = m.status === 'NO_MATERIAL' || isNoTape;
    const isStarvedOrBlocked = m.status === 'STARVED' || m.status === 'BLOCKED';

    const label = isInstalling
      ? `${m.code} · ${Math.ceil(m.installRemainingMin)}m`
      : isDowntime
        ? `${m.code} · ${Math.ceil(m.downtimeRemainingMin)}m`
        : isStopped
          ? `${m.code} · !`
          : m.code;

    const statusDotColor = isStopped
      ? '#ef4444'
      : isInstalling
        ? '#38bdf8'
        : isDowntime || isStarvedOrBlocked
          ? '#eba030'
          : '#42ba84';

    drawLabelPlate(
      ctx,
      cam,
      p.x,
      p.y,
      label,
      statusDotColor,
      isSelected ? '#f8fafc' : isHovered ? '#cbd5e1' : isStopped ? '#ef4444' : isDowntime ? '#eba030' : s.accent,
      isSelected,
      isStopped ? '#fca5a5' : isDowntime ? '#fbbf24' : '#e6edf5'
    );
  }

  // Rótulos das máquinas paralelas no Galpão Ala 2
  const selectedAuxId =
    uiState.selectedEntity?.kind === 'aux_machine'
      ? uiState.selectedEntity.auxMachineId
      : null;
  for (const aux of engine.management.installedAuxMachines) {
    const bay = getAuxBayCoords(aux.bayIndex);
    const p = worldToScreen(cam, bay.x + 1.1, bay.y + 0.95, 2.25);
    const isSelected = selectedAuxId === aux.id;
    const label =
      aux.installRemainingMin > 0
        ? `${aux.code} · ${Math.ceil(aux.installRemainingMin)}m`
        : aux.downtimeRemainingMin > 0
          ? `${aux.code} · ${Math.ceil(aux.downtimeRemainingMin)}m`
          : aux.code;
    const dot =
      aux.status === 'RUNNING'
        ? '#42ba84'
        : aux.status === 'INSTALLING'
          ? '#38bdf8'
          : aux.status === 'NO_MATERIAL'
            ? '#ef4444'
            : '#eba030';
    drawLabelPlate(
      ctx,
      cam,
      p.x,
      p.y,
      label,
      dot,
      isSelected ? '#f8fafc' : '#38bdf8',
      isSelected,
      '#e6edf5'
    );
  }
}

function drawLabelPlate(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  px: number,
  py: number,
  label: string,
  dotColor: string,
  borderColor: string,
  isSelected: boolean,
  textColor: string
): void {
  ctx.save();
  ctx.font = `600 ${Math.max(10, Math.round(11 * cam.zoom))}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(label).width;
  const dotR = Math.max(2.5, 3 * cam.zoom);
  const padX = 7 * cam.zoom;
  const boxW = textW + padX * 2 + dotR * 2 + 5;
  const boxH = Math.max(18, 20 * cam.zoom);

  ctx.fillStyle = isSelected ? 'rgba(15, 23, 34, 0.96)' : 'rgba(15, 21, 30, 0.88)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = isSelected ? 1.8 : 1.1;
  ctx.beginPath();
  ctx.roundRect(px - boxW * 0.5, py - boxH * 0.5, boxW, boxH, 4);
  ctx.fill();
  ctx.stroke();

  const dotX = px - boxW * 0.5 + padX + dotR;
  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(dotX, py, dotR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, dotX + dotR + 5, py + 0.5);
  ctx.restore();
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
  const pad = 10;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}
