import { getShiftRoutinePhase } from '../engine/clock';
import { SimulationEngine } from '../engine/simulation';
import {
  EXPANSION_WING_WIDTH,
  FacilityWorldPlacement,
  formatGridCoord,
  getAllModularHalls,
  getCampusWidth,
  getFacilityWorldPlacement,
  getHallBounds,
  getHallSlotWorldRect,
  getMachineWorldRect,
  getOperationalHalls,
  getWingOriginX,
  isSlotOccupied,
} from '../engine/factoryLayout';
import { STATION_COORDS } from '../engine/workers';
import {
  EmployeeBubble,
  EmployeeState,
  FacilityState,
  FacilityType,
  FactoryHall,
  InstalledAuxMachine,
  MachineId,
  MachineState,
  ProductId,
  WorkerId,
  WorkerState,
} from '../engine/types';
import {
  ENVIRONMENT_PORTALS,
  EnvironmentPortalSpec,
  FactoryEnvironmentId,
  SECONDARY_OUTSIDE_FACILITIES,
} from './environments';
import { IsoCamera, worldToScreen } from './isoMath';
import {
  drawIsoBox,
  drawIsoCylinder,
  drawIsoFloorRect,
  drawIsoText,
  drawOrientedIsoBox,
  drawShadowEllipse,
  fillPolygon,
} from './lowPolyPrimitives';
import {
  renderDispatchEnvironment,
  renderSupportEnvironment,
  renderWarehouseEnvironment,
  SecondaryRenderHelpers,
} from './secondaryEnvironments';

export type SelectedEntity =
  | { kind: 'machine'; machineId: MachineId; openTalk?: boolean }
  | { kind: 'aux_machine'; auxMachineId: string }
  | { kind: 'hall_slot'; hallId: string; wingIndex: number; gridX: number; gridY: number }
  | { kind: 'worker'; workerId: WorkerId; machineId: MachineId }
  | { kind: 'employee'; employeeId: string }
  | { kind: 'raw_stock' }
  | { kind: 'dispatch_stock' }
  | { kind: 'vehicle' }
  | { kind: 'facility'; facilityId: string }
  | { kind: 'portal'; portalId: string; targetEnv: FactoryEnvironmentId };

export interface PickTarget {
  kind: SelectedEntity['kind'];
  machineId?: MachineId;
  auxMachineId?: string;
  hallId?: string;
  wingIndex?: number;
  gridX?: number;
  gridY?: number;
  workerId?: WorkerId;
  employeeId?: string;
  facilityId?: string;
  portalId?: string;
  targetEnv?: FactoryEnvironmentId;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export function getEntityKey(
  entity: Pick<
    PickTarget,
    | 'kind'
    | 'machineId'
    | 'auxMachineId'
    | 'hallId'
    | 'gridX'
    | 'gridY'
    | 'workerId'
    | 'employeeId'
    | 'facilityId'
    | 'portalId'
  > | null
): string | null {
  if (!entity) return null;
  switch (entity.kind) {
    case 'machine':
      return `machine:${entity.machineId ?? ''}`;
    case 'aux_machine':
      return `aux_machine:${entity.auxMachineId ?? ''}`;
    case 'hall_slot':
      return `hall_slot:${entity.hallId ?? ''}:${entity.gridX ?? 0}:${entity.gridY ?? 0}`;
    case 'worker':
      return `worker:${entity.workerId ?? ''}`;
    case 'employee':
      return `employee:${entity.employeeId ?? ''}`;
    case 'facility':
      return `facility:${entity.facilityId ?? ''}`;
    case 'portal':
      return `portal:${entity.portalId ?? ''}`;
    default:
      return entity.kind;
  }
}

export interface RenderContextState {
  selectedEntity: SelectedEntity | null;
  hoveredEntityKey: string | null;
  observingMachineId: MachineId | null;
  activeEnvironment?: FactoryEnvironmentId;
  isTitleScreen: boolean;
  realTimeSec: number;
}

let cachedBgWidth = 0;
let cachedBgHeight = 0;
let cachedBgGradient: CanvasGradient | null = null;

const smokeSprites: HTMLImageElement[] = [];
let smokeSpritesRequested = false;

function ensureSmokeSprites(): HTMLImageElement[] {
  if (!smokeSpritesRequested && typeof Image !== 'undefined') {
    smokeSpritesRequested = true;
    ['/sprites/smoke_puff_0.png', '/sprites/smoke_puff_1.png'].forEach((src) => {
      const img = new Image();
      img.src = src;
      smokeSprites.push(img);
    });
  }
  return smokeSprites;
}

function drawSteamPuff(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz: number,
  phase: number,
  sizePx = 24,
  alpha = 0.24,
  tintDark = false
): void {
  const sprites = ensureSmokeSprites();
  const img = sprites[Math.floor(phase * 2) % Math.max(1, sprites.length)];
  const rise = (phase % 1) * 0.72;
  const driftX = Math.sin(phase * Math.PI * 2) * 0.08;
  const p = worldToScreen(cam, wx + driftX, wy, wz + rise);
  const fade = Math.sin((phase % 1) * Math.PI) * alpha;
  if (fade <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = fade;
  const scale = (0.65 + (phase % 1) * 0.65) * cam.zoom;
  const drawSize = sizePx * scale;
  if (img && img.complete && img.naturalWidth > 0 && !tintDark) {
    ctx.drawImage(img, p.x - drawSize * 0.5, p.y - drawSize * 0.5, drawSize, drawSize);
  } else {
    ctx.fillStyle = tintDark ? 'rgba(71, 85, 105, 0.85)' : 'rgba(226, 232, 240, 0.85)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, drawSize * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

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

  const activeEnv = uiState.activeEnvironment ?? 'factory';
  if (activeEnv === 'warehouse' || activeEnv === 'dispatch' || activeEnv === 'support') {
    const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;
    const secondaryHelpers: SecondaryRenderHelpers = {
      drawEmployee: (c, cm, emp, x, y, nowMin, eng) =>
        drawManagementEmployee(c, cm, emp, x, y, nowMin, uiState, eng),
      drawPortal: (c, cm, portal, hoveredKey, rTime) =>
        drawEnvironmentPortal(c, cm, portal, hoveredKey, rTime),
      drawBadge: (c, cm, wx, wy, wz, text, bg, fg) =>
        drawCompactCanvasBadge(c, cm, wx, wy, wz, text, bg, fg),
      computeBounds: (cm, x0, y0, x1, y1, zMax) =>
        computeWorldBounds(cm, x0, y0, x1, y1, zMax),
      getProductPalette: (prodId, defective) => getProductPalette(prodId, defective),
    };
    const secondaryTargets =
      activeEnv === 'warehouse'
        ? renderWarehouseEnvironment(
            ctx,
            cam,
            engine,
            {
              selectedEntityKey: getEntityKey(uiState.selectedEntity),
              hoveredEntityKey: uiState.hoveredEntityKey,
              realTimeSec: uiState.realTimeSec,
              isTitleScreen: uiState.isTitleScreen,
            },
            secondaryHelpers
          )
        : activeEnv === 'dispatch'
          ? renderDispatchEnvironment(
              ctx,
              cam,
              engine,
              {
                selectedEntityKey: getEntityKey(uiState.selectedEntity),
                hoveredEntityKey: uiState.hoveredEntityKey,
                realTimeSec: uiState.realTimeSec,
                isTitleScreen: uiState.isTitleScreen,
              },
              secondaryHelpers
            )
          : renderSupportEnvironment(
              ctx,
              cam,
              engine,
              {
                selectedEntityKey: getEntityKey(uiState.selectedEntity),
                hoveredEntityKey: uiState.hoveredEntityKey,
                realTimeSec: uiState.realTimeSec,
                isTitleScreen: uiState.isTitleScreen,
              },
              secondaryHelpers
            );
    void absNow;
    return secondaryTargets as PickTarget[];
  }

  const expansionLevel = engine.management.expansionLevel;
  const totalWidth = getCampusWidth(expansionLevel);
  const allHalls = getAllModularHalls(engine.management.facilities);
  const operationalHalls = allHalls.filter((h) => h.operational);

  // 1. Laje industrial escalável, terrenos de expansão e avenida frontal
  drawDioramaBaseSlab(ctx, cam, engine, allHalls, uiState.realTimeSec);

  // 2. Paredes cutaway industriais extensíveis + iluminação natural + infra industrial
  const runningCount = Object.values(engine.machines).filter((m) => m.status === 'RUNNING').length;
  drawCutawayWallsAndSunbeams(ctx, cam, expansionLevel, totalWidth, uiState.realTimeSec, runningCount);

  // 3. Marcações de setores, corredores, estoque MP, oficina de manutenção e expedição
  drawSectorFloorMarkings(ctx, cam, engine, uiState, totalWidth);

  // Painter's sort por profundidade (wx + wy crescente)
  const drawables: Array<{ depth: number; draw: () => void }> = [];
  const pickTargets: PickTarget[] = [];

  // 4. Galpões modulares produtivos (piso técnico, paredes traseiras, grade interativa 4x2 e ponte rolante)
  for (const hall of operationalHalls) {
    drawModularHallFloorAndSlots(
      ctx,
      cam,
      hall,
      engine,
      uiState,
      pickTargets
    );
  }

  // Bancada fixa da Oficina de Manutenção (área separada no canto nordeste da planta inicial)
  drawables.push({
    depth: 11.1,
    draw: () => drawMaintenanceWorkshopProps(ctx, cam, engine),
  });

  drawables.push({
    depth: 2.35,
    draw: () => {
      drawWarehouseBackRacks(ctx, cam, engine);
    },
  });

  drawables.push({
    depth: 5.05,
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

  // Empilhadeira real conduzida por tarefas físicas de logística
  const forkliftPos = computeForkliftPose(uiState.realTimeSec, expansionLevel, engine);
  const forkliftSeatedDriverId =
    engine.management.forklift.phase !== 'boarding' &&
    engine.management.forklift.phase !== 'idle'
      ? engine.management.forklift.operatorEmployeeId
      : null;
  drawables.push({
    depth:
      forkliftPos.x >= 11.6
        ? 85 + forkliftPos.x * 0.1
        : forkliftPos.x + forkliftPos.y + 0.15,
    draw: () => {
      const fkBounds = drawAnimatedForklift(ctx, cam, forkliftPos, engine);
      if (forkliftSeatedDriverId) {
        pickTargets.push({
          kind: 'employee',
          employeeId: forkliftSeatedDriverId,
          bounds: fkBounds,
        });
      }
    },
  });

  // Veículo de entrega animado na via frontal (sempre à frente na rua)
  drawables.push({
    depth: 190,
    draw: () => {
      const box = drawDeliveryVehicle(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'vehicle', bounds: box });
    },
  });

  // Portas e acessos físicos para Almoxarifado, Expedição e Setores Administrativos/Apoio
  if (!uiState.isTitleScreen) {
    ENVIRONMENT_PORTALS.filter((p) => p.sourceEnv === 'factory').forEach((portal) => {
      drawables.push({
        depth:
          portal.orientation === 'south_arch'
            ? 95 + portal.x + portal.y
            : portal.x + portal.y + portal.d + 0.6,
        draw: () => {
          const box = drawEnvironmentPortal(
            ctx,
            cam,
            portal,
            uiState.hoveredEntityKey,
            uiState.realTimeSec
          );
          pickTargets.push({
            kind: 'portal',
            portalId: portal.id,
            targetEnv: portal.targetEnv,
            bounds: box,
          });
        },
      });
    });
  }

  // Apenas infraestrutura produtiva e máquina reserva ficam na vista principal;
  // salas administrativas, RH, P&D, refeitório e logística pesada têm seus próprios ambientes dedicados.
  engine.management.facilities.forEach((facility, index) => {
    if (SECONDARY_OUTSIDE_FACILITIES.has(facility.type)) return;
    const placement = getFacilityPlacement(facility, index, engine.management.facilities);
    const isBuiltHall =
      facility.type === 'production_hall' && facility.constructionRemainingMin <= 0;
    const depth = isBuiltHall
      ? 55 + placement.x * 0.45
      : placement.x + placement.y + placement.w * 0.45 + placement.d * 0.45 + 0.35;
    drawables.push({
      depth,
      draw: () => {
        const box = drawFacilityBuilding(ctx, cam, facility, placement, uiState);
        if (!isBuiltHall) {
          pickTargets.push({ kind: 'facility', facilityId: facility.id, bounds: box });
        } else {
          const marqueeBox = computeWorldBounds(
            cam,
            placement.x + 0.4,
            placement.y + placement.d - 0.3,
            placement.x + placement.w - 0.4,
            placement.y + placement.d + 0.15,
            placement.h + 0.25
          );
          pickTargets.push({ kind: 'facility', facilityId: facility.id, bounds: marqueeBox });
        }
      },
    });
  });

  // Máquinas instaladas dentro dos galpões modulares (nunca fora de um galpão!)
  const opHallIds = new Set(operationalHalls.map((h) => h.id));
  for (const aux of engine.management.installedAuxMachines) {
    if (!opHallIds.has(aux.hallId)) continue;
    const rect = getMachineWorldRect(
      aux.wingIndex,
      aux.gridX,
      aux.gridY,
      aux.footprintW,
      aux.footprintH
    );
    drawables.push({
      depth: 22 + (rect.x + rect.w * 0.5) * 0.55 + (rect.y + rect.d * 0.5) * 1.15,
      draw: () => {
        const box = drawAuxMachine(ctx, cam, aux, rect, engine, uiState);
        pickTargets.push({ kind: 'aux_machine', auxMachineId: aux.id, bounds: box });
      },
    });
  }

  const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;

  // Marcador de posto sem operador ativo nas estações principais
  if (!uiState.isTitleScreen) {
    (['press', 'assembly', 'packaging'] as MachineId[]).forEach((mId) => {
      const hasOperatorOnPost = engine.management.employees.some(
        (emp) =>
          emp.active &&
          !emp.onDayOff &&
          emp.shift === engine.management.activeShift &&
          emp.assignedMachineId === mId &&
          !emp.activeLogisticsTaskId &&
          emp.refusingUntilMin <= absNow &&
          emp.breakBehavior !== 'training'
      );
      if (!hasOperatorOnPost) {
        const spot = STATION_COORDS[mId];
        drawables.push({
          depth: spot.x + spot.y - 0.15,
          draw: () => drawEmptyOperatorSpot(ctx, cam, spot.x, spot.y, uiState.realTimeSec),
        });
      }
    });
  }

  // Equipe operacional de chão de fábrica (operadores, mecânicos, supervisores, limpeza, QA em ronda)
  const OFFICE_ROLES_IN_SUPPORT = new Set([
    'manager',
    'hr',
    'sales',
    'marketer',
    'researcher',
    'engineer',
    'trainer',
  ]);
  const forkliftDriverId = forkliftSeatedDriverId;
  const additionalStaff = engine.management.employees.filter(
    (employee) =>
      employee.active &&
      !employee.onDayOff &&
      employee.shift === engine.management.activeShift &&
      !employee.linkedWorkerId &&
      employee.id !== forkliftDriverId &&
      !OFFICE_ROLES_IN_SUPPORT.has(employee.role)
  );
  additionalStaff.forEach((employee, staffIndex) => {
    const fallbackPlacement = getStaffPlacement(
      employee.role,
      staffIndex,
      engine,
      operationalHalls,
      uiState.realTimeSec
    );
    const posX = employee.worldX ?? fallbackPlacement?.x;
    const posY = employee.worldY ?? fallbackPlacement?.y;
    if (posX === undefined || posY === undefined) return;
    if (posX > totalWidth + 0.5) return;
    const isSouthExpansionStaff = posX >= 11.8 && posY >= 5.8;
    drawables.push({
      depth: isSouthExpansionStaff ? 100 + posX + posY + 0.3 : posX + posY + 0.3,
      draw: () => {
        const bounds = drawManagementEmployee(
          ctx,
          cam,
          employee,
          posX,
          posY,
          absNow,
          uiState,
          engine
        );
        pickTargets.push({ kind: 'employee', employeeId: employee.id, bounds });
      },
    });
  });

  // Funcionários com representação detalhada vinculada (podem mudar de máquina ou função)
  (['marcos', 'clara', 'tiago'] as WorkerId[]).forEach((wid) => {
    const assignedEmployee = engine.management.employees.find(
      (employee) =>
        employee.active &&
        !employee.onDayOff &&
        employee.shift === engine.management.activeShift &&
        employee.linkedWorkerId === wid
    );
    if (!assignedEmployee || assignedEmployee.id === forkliftDriverId) return;
    const w = engine.workers[wid];
    const displayWorker: WorkerState = {
      ...w,
      name: assignedEmployee.name,
      competence: assignedEmployee.skill / 100,
      initiative: assignedEmployee.initiative / 100,
      reliability: assignedEmployee.reliability / 100,
      activeBubble: assignedEmployee.activeBubble ?? w.activeBubble,
    };
    drawables.push({
      depth: w.x + w.y,
      draw: () => {
        const box = drawWorker(ctx, cam, displayWorker, assignedEmployee, absNow, engine, uiState);
        if (assignedEmployee.carryingMaterial) {
          const isRaw = assignedEmployee.carryingMaterial === 'raw_material';
          drawIsoBox(ctx, cam, w.x + 0.14, w.y - 0.05, 0.38, 0.2, 0.18, 0.14, {
            top: isRaw ? '#a4b2c4' : '#d8a667',
            right: isRaw ? '#6d7f94' : '#b28247',
            left: isRaw ? '#4c5b6e' : '#855d2f',
          });
        }
        pickTargets.push({
          kind: 'employee',
          employeeId: assignedEmployee.id,
          bounds: box,
        });
      },
    });
  });

  drawables.sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < drawables.length; i++) {
    drawables[i].draw();
  }

  // Pistas físicas observáveis no chão (caixa de ferramenta em reparo/desgaste, ronda de QA)
  if (!uiState.isTitleScreen) {
    drawFloorOperationalClues(ctx, cam, engine, uiState.realTimeSec);
  }

  // Pulsos ambientais (fumaça, faíscas, +1 caixa)
  drawVisualPulses(ctx, cam, engine);

  // Rótulos limpos das estações e células paralelas
  if (!uiState.isTitleScreen) {
    drawMachineLabels(ctx, cam, engine, uiState);
    drawShiftAtmosphereOverlay(ctx, width, height, engine);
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
  allHalls: FactoryHall[],
  realTimeSec: number
): void {
  const expansionLevel = engine.management.expansionLevel;
  const totalWidth = getCampusWidth(expansionLevel);

  // Sombra projetada sob o terreno industrial completo
  const s0 = worldToScreen(cam, 0.2, 0.2, -0.62);
  const s1 = worldToScreen(cam, totalWidth + 0.3, 0.2, -0.62);
  const s2 = worldToScreen(cam, totalWidth + 0.3, 12.15, -0.62);
  const s3 = worldToScreen(cam, 0.2, 12.15, -0.62);
  fillPolygon(ctx, [s0, s1, s2, s3], 'rgba(3, 6, 12, 0.56)');

  // Laje principal da fábrica inicial (0..12, 0..10)
  drawIsoBox(ctx, cam, 0, 0, -0.48, 12, 10, 0.48, {
    top: '#2d3746',
    right: '#1e2632',
    left: '#151c26',
    stroke: 'rgba(255, 255, 255, 0.05)',
  });

  // Grade de juntas de dilatação do piso principal
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.036)';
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

  // Expansões físicas do parque industrial (9.5 un. por ala modular)
  for (let wing = 1; wing <= expansionLevel; wing++) {
    const wx = getWingOriginX(wing);
    drawIsoBox(ctx, cam, wx, 0, -0.48, EXPANSION_WING_WIDTH, 10, 0.48, {
      top: wing % 2 === 1 ? '#313c4d' : '#344154',
      right: '#202936',
      left: '#171f2b',
      stroke: 'rgba(255,255,255,0.05)',
    });

    // Juntas de concreto do terreno expandido
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    for (let gx = 1.5; gx < EXPANSION_WING_WIDTH; gx += 1.9) {
      const a = worldToScreen(cam, wx + gx, 0, 0.004);
      const b = worldToScreen(cam, wx + gx, 10, 0.004);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Se ainda não há galpão construído nesta ala, mostra terreno terraplanado aguardando galpão (sem baias soltas!)
    const hasHallInWing = allHalls.some((h) => h.wingIndex === wing);
    if (!hasHallInWing) {
      const hb = getHallBounds(wing);
      drawIsoFloorRect(
        ctx,
        cam,
        hb.x,
        hb.y,
        hb.w,
        hb.d,
        0.008,
        'rgba(148, 163, 184, 0.055)',
        'rgba(148, 163, 184, 0.28)',
        1.2
      );
      // Balizadores de terreno nos 4 cantos do lote do galpão
      [
        [hb.x + 0.14, hb.y + 0.14],
        [hb.x + hb.w - 0.14, hb.y + 0.14],
        [hb.x + 0.14, hb.y + hb.d - 0.14],
        [hb.x + hb.w - 0.14, hb.y + hb.d - 0.14],
      ].forEach(([bx, by]) => {
        drawIsoBox(ctx, cam, bx - 0.06, by - 0.06, 0, 0.12, 0.12, 0.28, {
          top: '#eba030',
          right: '#b87616',
          left: '#85530d',
        });
      });
      drawIsoText(
        ctx,
        cam,
        hb.x + hb.w * 0.5,
        hb.y + hb.d * 0.5 - 0.18,
        `TERRENO PRODUTIVO · ALA ${wing + 1}`,
        'rgba(203, 213, 225, 0.48)',
        8.5
      );
      drawIsoText(
        ctx,
        cam,
        hb.x + hb.w * 0.5,
        hb.y + hb.d * 0.5 + 0.35,
        'CONSTRUA UM GALPÃO NA ABA PLANTA',
        'rgba(235, 160, 48, 0.52)',
        7
      );
    }

    // Área sul livre para circulação logística e acesso às alas produtivas
    drawIsoFloorRect(
      ctx,
      cam,
      wx + 0.2,
      5.92,
      EXPANSION_WING_WIDTH - 0.4,
      3.84,
      0.005,
      'rgba(18, 26, 38, 0.24)',
      'rgba(148, 163, 184, 0.14)',
      1
    );
    drawIsoText(
      ctx,
      cam,
      wx + EXPANSION_WING_WIDTH * 0.5,
      7.85,
      `PÁTIO DE MANOBRA · ALA ${wing + 1}`,
      'rgba(148, 163, 184, 0.34)',
      6.6
    );
  }

  // Canteiro de obras arquitetônico animado enquanto uma expansão de terreno está em andamento
  if (engine.management.expansionRemainingMin > 0) {
    const ex = getWingOriginX(expansionLevel + 1);
    const ew = EXPANSION_WING_WIDTH - 0.3;
    drawIsoBox(ctx, cam, ex, 0.15, -0.48, ew, 9.7, 0.4, {
      top: '#4b4539',
      right: '#353027',
      left: '#26221c',
      stroke: 'rgba(235, 160, 48, 0.28)',
    });
    drawIsoFloorRect(
      ctx,
      cam,
      ex + 0.25,
      0.4,
      ew - 0.5,
      9.2,
      -0.06,
      'rgba(235, 160, 48, 0.08)',
      'rgba(235, 160, 48, 0.58)',
      1.5
    );
    // Pilares metálicos e mureta em elevação no perímetro da nova ala
    const wallRise = 0.72 + Math.sin(realTimeSec * 1.1) * 0.04;
    drawIsoBox(ctx, cam, ex + 0.35, 0.45, -0.06, ew - 0.85, 0.18, wallRise, {
      top: '#788496',
      right: '#596575',
      left: '#414b59',
    });
    [0.35, ew * 0.5, ew - 0.65].forEach((px) => {
      drawIsoBox(ctx, cam, ex + px, 0.45, -0.06, 0.22, 0.22, 2.25, {
        top: '#eab347',
        right: '#c98e27',
        left: '#966718',
      });
      drawIsoBox(ctx, cam, ex + px, 4.9, -0.06, 0.22, 0.22, 2.1, {
        top: '#eab347',
        right: '#c98e27',
        left: '#966718',
      });
    });
    // Pilha de tijolos/vigotas e tapume de segurança
    drawIsoBox(ctx, cam, ex + 1.15, 7.6, -0.06, 1.4, 0.8, 0.48, {
      top: '#b96d49',
      right: '#8f4f32',
      left: '#693721',
    });
    drawIsoBox(ctx, cam, ex + 0.25, 9.35, -0.06, ew - 0.5, 0.12, 0.55, {
      top: '#eba030',
      right: '#b87616',
      left: '#85530d',
    });

    const craneAngle = Math.sin(realTimeSec * 0.9) * 0.7;
    const cx = ex + EXPANSION_WING_WIDTH * 0.46;
    drawIsoBox(ctx, cam, cx, 4.4, -0.08, 0.55, 0.55, 2.75, {
      top: '#f0b94b',
      right: '#c98e27',
      left: '#966718',
    });
    const jibEndX = cx + 0.25 + Math.cos(craneAngle) * 3.0;
    const jibEndY = 4.65 + Math.sin(craneAngle) * 2.5;
    const jibTop = worldToScreen(cam, cx + 0.25, 4.65, 2.66);
    const jibTip = worldToScreen(cam, jibEndX, jibEndY, 2.72);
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
      cx + 0.3,
      4.8,
      2.95,
      `OBRA · ${Math.ceil(engine.management.expansionRemainingMin)}m`,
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
  totalWidth: number,
  realTimeSec: number,
  runningCount: number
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

  // Tubulação industrial de ar comprimido/vapor na parede noroeste
  drawIsoBox(ctx, cam, -0.01, 0.25, 0.96, 0.07, 9.4, 0.08, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });
  drawIsoBox(ctx, cam, -0.01, 0.25, 0.82, 0.06, 9.4, 0.06, {
    top: '#eab308',
    right: '#ca8a04',
    left: '#a16207',
  });

  // Parede nordeste contínua ao longo de todo o complexo industrial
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

  // Tubulação aérea contínua e eletrocalha na parede nordeste
  drawIsoBox(ctx, cam, 0.2, -0.01, 1.02, Math.max(4, totalWidth - 0.4), 0.07, 0.08, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });
  drawIsoBox(ctx, cam, 0.2, -0.01, 0.88, Math.max(4, totalWidth - 0.4), 0.06, 0.06, {
    top: '#38bdf8',
    right: '#0284c7',
    left: '#0369a1',
  });

  // Janelas clerestório nordeste (escalam automaticamente com qualquer número de alas)
  const winStarts = [1.8, 6.4];
  for (let wing = 1; wing <= expansionLevel; wing++) {
    const wx = getWingOriginX(wing);
    winStarts.push(wx + 1.2, wx + 5.2);
  }
  for (const wx of winStarts) {
    drawIsoBox(ctx, cam, wx, -0.04, 1.32, 2.6, 0.06, 0.68, {
      top: '#9bcce8',
      right: '#6ea4c4',
      left: '#84bada',
    });
  }

  // Exaustores industriais giratórios na parede nordeste
  const fanSpeed = 2.4 + runningCount * 1.8;
  [0.75, 4.95, 9.2].forEach((fx, idx) => {
    drawIsoBox(ctx, cam, fx, -0.03, 1.44, 0.56, 0.08, 0.56, {
      top: '#475569',
      right: '#334155',
      left: '#1e293b',
    });
    const center = worldToScreen(cam, fx + 0.28, 0.02, 1.72);
    const angle = realTimeSec * fanSpeed + idx * 1.1;
    const r = 7 * cam.zoom;
    ctx.save();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1.2, 1.8 * cam.zoom);
    for (let b = 0; b < 3; b++) {
      const a = angle + (b * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(center.x, center.y);
      ctx.lineTo(center.x + Math.cos(a) * r, center.y + Math.sin(a) * r * 0.72);
      ctx.stroke();
    }
    ctx.restore();
  });

  // Pilares metálicos estruturais ao longo da parede traseira
  const pillars = [0, 5.1, 9.7, 11.78];
  for (let wing = 1; wing <= expansionLevel; wing++) {
    const wx = getWingOriginX(wing);
    pillars.push(wx + 4.65, wx + EXPANSION_WING_WIDTH - 0.22);
  }
  for (const px of pillars) {
    drawIsoBox(ctx, cam, px, -0.22, 0, 0.26, 0.26, 2.48, {
      top: '#5d6e87',
      right: '#414f64',
      left: '#2d3746',
    });
  }

  // Extintores de incêndio nos pilares principais + placas de segurança
  [0.18, 5.28, 9.88].forEach((ex) => {
    drawIsoCylinder(ctx, cam, ex, 0.14, 0.42, 0.085, 0.34, '#ef4444', '#b91c1c');
    drawIsoBox(ctx, cam, ex - 0.04, 0.04, 0.94, 0.18, 0.04, 0.16, {
      top: '#facc15',
      right: '#eab308',
      left: '#ca8a04',
    });
  });

  // Luminárias industriais suspensas na parede nordeste com cone de luz suave
  [2.9, 7.6].forEach((lx) => {
    drawIsoBox(ctx, cam, lx, 0.08, 2.15, 0.38, 0.16, 0.09, {
      top: '#64748b',
      right: '#475569',
      left: '#fef08a',
    });
    drawIsoFloorRect(ctx, cam, lx - 0.35, 0.35, 1.1, 1.2, 0.005, 'rgba(254, 240, 138, 0.032)');
  });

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
  // Corredor principal de circulação logística / empilhadeira (conectando toda a planta)
  drawIsoFloorRect(
    ctx,
    cam,
    0.15,
    5.15,
    totalWidth - 0.3,
    0.64,
    0.006,
    'rgba(18, 25, 36, 0.42)',
    'rgba(229, 177, 67, 0.36)',
    1.1
  );
  // Faixas de travessia de pedestres no corredor principal
  for (let cx = 5.45; cx < totalWidth - 1.5; cx += 9.5) {
    for (let s = 0; s < 3; s++) {
      drawIsoFloorRect(
        ctx,
        cam,
        cx + 0.08,
        5.22 + s * 0.18,
        0.48,
        0.09,
        0.009,
        'rgba(226, 232, 240, 0.22)'
      );
    }
  }
  // Corredor transversal de acesso à ala de apoio (Ala 1)
  drawIsoFloorRect(
    ctx,
    cam,
    5.48,
    5.78,
    0.58,
    3.92,
    0.006,
    'rgba(18, 25, 36, 0.34)',
    'rgba(148, 163, 184, 0.2)',
    1
  );

  // Área física completa do Almoxarifado (Noroeste)
  const rawSelected = uiState.selectedEntity?.kind === 'raw_stock';
  const rawHovered = uiState.hoveredEntityKey === 'raw_stock';
  const whCongested = Boolean(engine.management.warehouse?.aisleCongested);
  drawIsoFloorRect(
    ctx,
    cam,
    0.16,
    0.32,
    1.58,
    4.72,
    0.008,
    rawSelected
      ? 'rgba(248, 250, 252, 0.12)'
      : whCongested
        ? 'rgba(235, 160, 48, 0.08)'
        : 'rgba(148, 163, 184, 0.08)',
    rawSelected
      ? '#f8fafc'
      : rawHovered
        ? '#cbd5e1'
        : whCongested
          ? 'rgba(235, 160, 48, 0.58)'
          : 'rgba(148, 163, 184, 0.42)',
    rawSelected ? 2.1 : 1.15
  );
  // Subzona de separação / balcão
  drawIsoFloorRect(
    ctx,
    cam,
    0.22,
    3.44,
    0.96,
    0.58,
    0.009,
    'rgba(56, 189, 248, 0.07)',
    'rgba(56, 189, 248, 0.28)',
    0.9
  );
  // Subzona de recebimento / conferência na entrada do corredor
  drawIsoFloorRect(
    ctx,
    cam,
    0.22,
    4.52,
    1.04,
    0.46,
    0.009,
    'rgba(235, 160, 48, 0.08)',
    'rgba(235, 160, 48, 0.34)',
    0.9
  );
  // Faixa de circulação interna do almoxarifado
  drawIsoFloorRect(
    ctx,
    cam,
    1.26,
    0.4,
    0.42,
    4.56,
    0.009,
    'rgba(18, 25, 36, 0.32)',
    'rgba(229, 177, 67, 0.22)',
    0.8
  );
  drawIsoText(
    ctx,
    cam,
    0.94,
    4.92,
    'ALMOXARIFADO',
    rawSelected ? '#f8fafc' : 'rgba(186, 202, 220, 0.78)',
    6.7
  );

  // Área separada de Oficina de Manutenção (Nordeste da planta inicial)
  drawIsoFloorRect(
    ctx,
    cam,
    9.85,
    0.45,
    1.95,
    4.52,
    0.008,
    'rgba(30, 41, 59, 0.42)',
    'rgba(235, 160, 48, 0.42)',
    1.2
  );
  drawIsoText(
    ctx,
    cam,
    10.82,
    4.18,
    'MANUTENÇÃO',
    'rgba(235, 160, 48, 0.72)',
    6.8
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
      wx: 1.85,
      wy: 1.25,
      dx: 2.3,
      dy: 3.65,
      accent: 'rgba(235, 160, 48, 0.62)',
      fill: 'rgba(235, 160, 48, 0.075)',
      label: '01 PRENSAGEM',
    },
    {
      id: 'assembly',
      wx: 5.5,
      wy: 1.25,
      dx: 4.15,
      dy: 3.7,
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
    const labelWx = s.id === 'assembly' ? s.wx + s.dx - 0.85 : s.wx + s.dx * 0.5;
    const labelWy = s.wy + s.dy - 0.22;
    drawIsoText(
      ctx,
      cam,
      labelWx,
      labelWy,
      s.label,
      isSelected ? '#f8fafc' : s.accent,
      8.5
    );
  }

  // Área separada de Expedição (Sudeste, conectada diretamente à baia do caminhão)
  const dispatchSelected = uiState.selectedEntity?.kind === 'dispatch_stock';
  const dispatchHovered = uiState.hoveredEntityKey === 'dispatch_stock';
  drawIsoFloorRect(
    ctx,
    cam,
    9.48,
    6.0,
    2.25,
    3.58,
    0.009,
    dispatchSelected ? 'rgba(248, 250, 252, 0.11)' : 'rgba(229, 177, 67, 0.065)',
    dispatchSelected
      ? '#f8fafc'
      : dispatchHovered
        ? '#e2e8f0'
        : 'rgba(229, 177, 67, 0.44)',
    dispatchSelected ? 2.2 : 1.3
  );
  drawIsoText(
    ctx,
    cam,
    10.6,
    9.32,
    'EXPEDIÇÃO',
    dispatchSelected ? '#f8fafc' : 'rgba(229, 177, 67, 0.78)',
    8
  );
}

function drawMaintenanceWorkshopProps(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  // Bancada de ferramentas + armário técnico na parede norte da Oficina de Manutenção
  drawIsoBox(ctx, cam, 10.02, 0.55, 0, 1.55, 0.52, 0.58, {
    top: '#64748b',
    right: '#475569',
    left: '#334155',
  });
  // Caixa de ferramentas vermelha sobre a bancada
  drawIsoBox(ctx, cam, 10.16, 0.66, 0.58, 0.52, 0.3, 0.28, {
    top: '#ef4444',
    right: '#b91c1c',
    left: '#991b1b',
  });
  // Armário cinza de peças sobressalentes
  drawIsoBox(ctx, cam, 11.15, 0.58, 0, 0.52, 0.48, 1.12, {
    top: '#718096',
    right: '#4a5568',
    left: '#2d3748',
  });
  // Estante/bancada lateral de peças (ponto de retirada em { x: 9.45, y: 3.85 })
  drawIsoBox(ctx, cam, 9.28, 3.25, 0, 0.58, 0.44, 0.48, {
    top: '#526377',
    right: '#3b4a5c',
    left: '#283444',
  });
  const totalParts = Object.values(engine.management.spareParts).reduce((s, n) => s + n, 0);
  if (totalParts > 0) {
    drawIsoBox(ctx, cam, 9.35, 3.31, 0.48, 0.24, 0.22, 0.16, {
      top: '#d97706',
      right: '#b45309',
      left: '#92400e',
    });
    if (totalParts >= 6) {
      drawIsoBox(ctx, cam, 9.58, 3.32, 0.48, 0.22, 0.2, 0.14, {
        top: '#38bdf8',
        right: '#0284c7',
        left: '#0369a1',
      });
    }
  }
  // Balizadores de separação entre Montagem e Manutenção
  [1.2, 2.6, 4.1].forEach((by) => {
    drawIsoCylinder(ctx, cam, 9.88, by, 0, 0.06, 0.46, '#eba030', '#a16207');
  });
  // Tambores industriais de lubrificante/fluido na oficina
  drawIsoCylinder(ctx, cam, 11.42, 1.38, 0, 0.19, 0.52, '#3b82f6', '#1d4ed8');
  drawIsoCylinder(ctx, cam, 11.45, 1.82, 0, 0.19, 0.52, '#f59e0b', '#b45309');
  // Carrinho móvel de ferramentas
  drawIsoBox(ctx, cam, 10.35, 1.45, 0.08, 0.52, 0.34, 0.42, {
    top: '#dc2626',
    right: '#b91c1c',
    left: '#991b1b',
  });
  drawIsoBox(ctx, cam, 10.37, 1.47, 0.5, 0.48, 0.3, 0.04, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });
  // Grelhas de drenagem no corredor industrial
  [4.8, 7.6].forEach((gx) => {
    drawIsoFloorRect(ctx, cam, gx, 4.85, 0.65, 0.24, 0.008, '#1e293b', '#475569', 1);
  });
}

function drawModularHallFloorAndSlots(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  hall: FactoryHall,
  engine: SimulationEngine,
  uiState: RenderContextState,
  pickTargets: PickTarget[]
): void {
  const b = getHallBounds(hall.wingIndex);

  // Fundação elevada + piso epóxi técnico do galpão modular
  drawIsoBox(ctx, cam, b.x, b.y, 0, b.w, b.d, 0.07, {
    top: '#32475e',
    right: '#243547',
    left: '#1a2735',
    stroke: 'rgba(96, 165, 250, 0.38)',
  });

  // Faixa de circulação interna (corredores laterais e corredor frontal)
  drawIsoFloorRect(
    ctx,
    cam,
    b.x + 0.1,
    b.y + b.d - 0.48,
    b.w - 0.2,
    0.36,
    0.078,
    'rgba(15, 23, 34, 0.4)',
    'rgba(235, 160, 48, 0.42)',
    1.1
  );

  // Parede lateral esquerda baixa (divisória entre alas com janela técnica)
  drawIsoBox(ctx, cam, b.x, b.y, 0.07, 0.14, b.d - 0.45, 1.55, {
    top: '#4f657e',
    right: '#384b61',
    left: '#283647',
  });
  // Parede traseira interna do galpão com acabamento claro
  drawIsoBox(ctx, cam, b.x, b.y, 0.07, b.w, 0.16, 2.36, {
    top: '#526882',
    right: '#394b61',
    left: '#2b3a4c',
  });
  // Janelas clerestório do galpão
  [0.85, 3.6, 6.35].forEach((ox) => {
    drawIsoBox(ctx, cam, b.x + ox, b.y + 0.14, 1.48, 1.85, 0.05, 0.62, {
      top: '#bae6fd',
      right: '#7dd3fc',
      left: '#38bdf8',
    });
  });

  // Colunas estruturais traseiras de aço
  [0.04, b.w * 0.5 - 0.1, b.w - 0.24].forEach((ox) => {
    drawIsoBox(ctx, cam, b.x + ox, b.y + 0.04, 0.07, 0.22, 0.22, b.h - 0.07, {
      top: '#647991',
      right: '#46586e',
      left: '#313f50',
    });
  });

  // Grade produtiva 4x2 interativa (espaços reais para instalação de máquinas)
  for (let gy = 0; gy < hall.gridRows; gy++) {
    for (let gx = 0; gx < hall.gridCols; gx++) {
      const slot = getHallSlotWorldRect(hall.wingIndex, gx, gy);
      const occupant = isSlotOccupied(
        hall.id,
        engine.management.installedAuxMachines,
        gx,
        gy
      );
      const slotKey = `hall_slot:${hall.id}:${gx}:${gy}`;
      const isSelected =
        uiState.selectedEntity?.kind === 'hall_slot' &&
        uiState.selectedEntity.hallId === hall.id &&
        uiState.selectedEntity.gridX === gx &&
        uiState.selectedEntity.gridY === gy;
      const isHovered = uiState.hoveredEntityKey === slotKey;

      drawIsoFloorRect(
        ctx,
        cam,
        slot.x + 0.06,
        slot.y + 0.06,
        slot.w - 0.12,
        slot.d - 0.12,
        0.082,
        occupant
          ? 'rgba(56, 189, 248, 0.08)'
          : isSelected
            ? 'rgba(235, 160, 48, 0.24)'
            : isHovered
              ? 'rgba(96, 165, 250, 0.18)'
              : 'rgba(15, 23, 34, 0.26)',
        occupant
          ? 'rgba(56, 189, 248, 0.22)'
          : isSelected
            ? '#eba030'
            : isHovered
              ? '#93c5fd'
              : 'rgba(148, 163, 184, 0.34)',
        isSelected ? 2.1 : isHovered ? 1.6 : 1.0
      );

      if (!occupant) {
        const coord = formatGridCoord(gx, gy);
        drawIsoText(
          ctx,
          cam,
          slot.x + slot.w * 0.5,
          slot.y + slot.d * 0.5,
          isHovered || isSelected ? `+ ${coord}` : coord,
          isSelected
            ? '#fde68a'
            : isHovered
              ? '#e0f2fe'
              : 'rgba(186, 208, 230, 0.45)',
          7.2
        );
        const bounds = computeWorldBounds(
          cam,
          slot.x + 0.12,
          slot.y + 0.12,
          slot.x + slot.w - 0.12,
          slot.y + slot.d - 0.12,
          0.25
        );
        pickTargets.push({
          kind: 'hall_slot',
          hallId: hall.id,
          wingIndex: hall.wingIndex,
          gridX: gx,
          gridY: gy,
          bounds,
        });
      }
    }
  }

  // Trilho longitudinal da ponte rolante (viga amarela industrial)
  drawIsoBox(ctx, cam, b.x + 0.06, b.y + 0.12, b.h - 0.24, b.w - 0.12, 0.18, 0.18, {
    top: '#eba030',
    right: '#c47e1c',
    left: '#995e10',
  });

  // Carro da ponte rolante deslizando quando há máquinas ativas neste galpão
  const hallMachines = engine.management.installedAuxMachines.filter(
    (m) => m.hallId === hall.id
  );
  const anyActive = hallMachines.some(
    (m) => m.status === 'RUNNING' || m.status === 'INSTALLING'
  );
  const craneOffset = anyActive
    ? b.w * 0.5 + Math.sin(uiState.realTimeSec * 0.55 + hall.wingIndex) * (b.w * 0.32)
    : b.w * 0.28;
  drawIsoBox(ctx, cam, b.x + craneOffset, b.y + 0.22, b.h - 0.4, 0.42, b.d - 0.52, 0.16, {
    top: '#f2b84b',
    right: '#cc8f24',
    left: '#9d6a14',
  });
}

type FacilityPlacement = FacilityWorldPlacement;

function getFacilityPlacement(
  facility: FacilityState,
  _index: number,
  all: FacilityState[]
): FacilityPlacement {
  const sameTypeIndex = all
    .filter((item) => item.type === facility.type)
    .findIndex((item) => item.id === facility.id);
  return getFacilityWorldPlacement(facility.type, Math.max(0, sameTypeIndex));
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
    // Galpão Produtivo Modular: colunas frontais, treliças cutaway de cobertura e fachada de acesso
    drawIsoBox(ctx, cam, p.x, p.y + p.d - 0.22, 0.07, 0.22, 0.22, h - 0.07, {
      top: '#647991',
      right: '#46586e',
      left: '#313f50',
    });
    drawIsoBox(ctx, cam, p.x + p.w - 0.22, p.y + p.d - 0.22, 0.07, 0.22, 0.22, h - 0.07, {
      top: '#647991',
      right: '#46586e',
      left: '#313f50',
    });
    // Coluna central de portão frontal (com grande vão livre de acesso à esquerda e direita)
    drawIsoBox(ctx, cam, p.x + p.w * 0.5 - 0.1, p.y + p.d - 0.2, 0.07, 0.2, 0.2, h - 0.07, {
      top: '#5d7187',
      right: '#415266',
      left: '#2d3a4a',
    });
    // Beiral e platibanda frontal do galpão
    drawIsoBox(ctx, cam, p.x - 0.04, p.y + p.d - 0.26, h - 0.22, p.w + 0.08, 0.28, 0.26, {
      top: '#556c87',
      right: '#3b4e66',
      left: '#29384a',
    });
    // Treliças laterais de telhado cutaway (mostrando cobertura real sem ocultar o interior)
    drawIsoBox(ctx, cam, p.x - 0.04, p.y, h - 0.14, 0.24, p.d, 0.16, {
      top: '#5f7691',
      right: '#44576e',
      left: '#314052',
    });
    drawIsoBox(ctx, cam, p.x + p.w - 0.2, p.y, h - 0.14, 0.24, p.d, 0.16, {
      top: '#5f7691',
      right: '#44576e',
      left: '#314052',
    });
    // Faixa traseira de cobertura com claraboia (corte arquitetônico no topo)
    drawIsoBox(ctx, cam, p.x, p.y - 0.04, h - 0.06, p.w, 0.55, 0.14, {
      top: '#647991',
      right: '#47596e',
      left: '#314052',
    });
    // Faixa luminosa de identificação na fachada do galpão
    drawIsoBox(ctx, cam, p.x + 0.24, p.y + p.d - 0.01, h - 0.16, p.w - 0.48, 0.05, 0.1, {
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
  rect: { x: number; y: number; w: number; d: number },
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const { x: bx, y: by, w: bw, d: bd } = rect;
  const isSelected =
    uiState.selectedEntity?.kind === 'aux_machine' &&
    uiState.selectedEntity.auxMachineId === aux.id;
  const isHovered = uiState.hoveredEntityKey === `aux_machine:${aux.id}`;
  const isRobotic = aux.type === 'aux_compact_line';
  const isAssembly = aux.type === 'aux_assembly_cell';
  const isPaintBooth = aux.type === 'aux_paint_booth';
  const isPaintAuto = aux.type === 'aux_paint_auto';
  const prodColors = getProductPalette(engine.management.currentProduct, false);
  const floorZ = 0.07;

  drawShadowEllipse(ctx, cam, bx + bw * 0.5, by + bd * 0.52, bw * 0.92, bd * 0.92, 0.28);

  if (isSelected || isHovered) {
    drawIsoFloorRect(
      ctx,
      cam,
      bx - 0.08,
      by - 0.08,
      bw + 0.16,
      bd + 0.16,
      floorZ + 0.02,
      isSelected ? 'rgba(248,250,252,0.16)' : 'rgba(148,163,184,0.1)',
      isSelected ? '#f8fafc' : '#cbd5e1',
      isSelected ? 2.2 : 1.4
    );
  }

  // Animação física de montagem / instalação respeitando a área exata do equipamento
  if (aux.installRemainingMin > 0) {
    const progress =
      aux.installDurationMin > 0
        ? Math.max(0.15, 1 - aux.installRemainingMin / aux.installDurationMin)
        : 0.5;
    // Perímetro de segurança de obra
    drawIsoFloorRect(
      ctx,
      cam,
      bx - 0.06,
      by - 0.06,
      bw + 0.12,
      bd + 0.12,
      floorZ + 0.02,
      'rgba(235, 160, 48, 0.14)',
      'rgba(235, 160, 48, 0.78)',
      1.6
    );
    // Base chumbada no piso
    drawIsoBox(ctx, cam, bx, by, floorZ, bw, bd, 0.28, {
      top: '#475569',
      right: '#334155',
      left: '#1e293b',
    });
    // Pilares de andaime nos 4 cantos da área ocupada
    [
      [bx + 0.06, by + 0.06],
      [bx + bw - 0.14, by + 0.06],
      [bx + 0.06, by + bd - 0.14],
      [bx + bw - 0.14, by + bd - 0.14],
    ].forEach(([px, py]) => {
      drawIsoBox(ctx, cam, px, py, floorZ + 0.28, 0.08, 0.08, 1.48, {
        top: '#f0b94b',
        right: '#c48920',
        left: '#8c5e12',
      });
    });
    // Chassi do equipamento descendo sobre a base
    const liftZ =
      floorZ + 0.3 + (1 - progress) * 0.62 + Math.sin(uiState.realTimeSec * 2.5) * 0.035;
    drawIsoBox(ctx, cam, bx + 0.18, by + 0.18, liftZ, bw - 0.36, bd - 0.36, 0.92, {
      top:
        isPaintBooth || isPaintAuto
          ? '#ec4899'
          : isRobotic
            ? '#7c3aed'
            : isAssembly
              ? '#0d9488'
              : '#0284c7',
      right:
        isPaintBooth || isPaintAuto
          ? '#be185d'
          : isRobotic
            ? '#5b21b6'
            : isAssembly
              ? '#0f766e'
              : '#0369a1',
      left:
        isPaintBooth || isPaintAuto
          ? '#9d174d'
          : isRobotic
            ? '#4c1d95'
            : isAssembly
              ? '#115e59'
              : '#075985',
    });
    // Faísca de solda durante a montagem
    if (Math.sin(uiState.realTimeSec * 12 + bx) > 0.62) {
      const sp = worldToScreen(cam, bx + bw * 0.5, by + bd * 0.45, liftZ + 0.55);
      ctx.save();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(2.5, 4 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawMaintenanceCone(ctx, cam, bx + bw - 0.12, by + bd + 0.08);
    drawCompactCanvasBadge(
      ctx,
      cam,
      bx + bw * 0.5,
      by + bd * 0.5,
      liftZ + 1.25,
      `INST. ${Math.ceil(aux.installRemainingMin)}m`,
      '#eba030',
      '#111722'
    );
    return computeWorldBounds(cam, bx - 0.1, by - 0.1, bx + bw + 0.1, by + bd + 0.1, 2.35);
  }

  const active = aux.status === 'RUNNING';
  const lampColor =
    aux.status === 'RUNNING'
      ? '#34d399'
      : aux.status === 'MAINTENANCE'
        ? '#f59e0b'
        : '#ef4444';

  if (isPaintAuto) {
    // 2×2: Célula de Pintura Robotizada (câmara eletrostática, exaustor, 2 braços de spray e tambores de tinta)
    drawIsoBox(ctx, cam, bx, by, floorZ, bw, bd, 0.24, {
      top: '#38465a',
      right: '#273242',
      left: '#1b2330',
    });
    // Tambores de tinta ciano e magenta na lateral esquerda
    drawIsoCylinder(ctx, cam, bx + 0.28, by + 0.35, floorZ + 0.24, 0.17, 0.46, '#22d3ee', '#0e7490');
    drawIsoCylinder(ctx, cam, bx + 0.28, by + 0.78, floorZ + 0.24, 0.17, 0.46, '#f472b6', '#be185d');
    // Câmara traseira e teto filtrante
    drawIsoBox(ctx, cam, bx + 0.55, by + 0.12, floorZ + 0.24, bw - 0.68, 0.24, 1.48, {
      top: '#64748b',
      right: '#475569',
      left: '#334155',
    });
    drawIsoBox(ctx, cam, bx + 0.55, by + 0.12, floorZ + 1.72, bw - 0.68, bd - 0.26, 0.2, {
      top: '#94a3b8',
      right: '#64748b',
      left: '#475569',
    });
    // Exaustor no teto
    drawIsoCylinder(ctx, cam, bx + bw * 0.62, by + 0.55, floorZ + 1.92, 0.24, 0.26, '#e2e8f0', '#64748b');
    // Mesa giratória de pintura
    drawIsoCylinder(ctx, cam, bx + bw * 0.6, by + bd * 0.6, floorZ + 0.24, 0.54, 0.22, '#475569', '#1e293b');
    // Peça recebendo acabamento
    if (active) {
      const coatDone = aux.cycleProgress > 0.55;
      drawIsoBox(ctx, cam, bx + bw * 0.6 - 0.22, by + bd * 0.6 - 0.22, floorZ + 0.46, 0.44, 0.44, 0.24, {
        top: coatDone ? '#f472b6' : prodColors.top,
        right: coatDone ? '#db2777' : prodColors.right,
        left: coatDone ? '#be185d' : prodColors.left,
      });
    }
    // Braços duplos de pulverização eletrostática
    const sweepA = active ? Math.sin(aux.cycleProgress * Math.PI * 2) * 0.38 : 0;
    const armOriginL = worldToScreen(cam, bx + 0.85, by + 0.52, floorZ + 1.25);
    const armTipL = worldToScreen(cam, bx + bw * 0.52 + sweepA * 0.45, by + bd * 0.56, floorZ + 0.86);
    const armOriginR = worldToScreen(cam, bx + bw - 0.34, by + 0.52, floorZ + 1.25);
    const armTipR = worldToScreen(cam, bx + bw * 0.68 - sweepA * 0.45, by + bd * 0.58, floorZ + 0.86);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(3, 5 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(armOriginL.x, armOriginL.y);
    ctx.lineTo(armTipL.x, armTipL.y);
    ctx.stroke();
    ctx.strokeStyle = '#f472b6';
    ctx.beginPath();
    ctx.moveTo(armOriginR.x, armOriginR.y);
    ctx.lineTo(armTipR.x, armTipR.y);
    ctx.stroke();
    if (active && Math.sin(uiState.realTimeSec * 9) > -0.2) {
      ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
      ctx.beginPath();
      ctx.arc(armTipL.x, armTipL.y, Math.max(5, 8 * cam.zoom), 0, Math.PI * 2);
      ctx.arc(armTipR.x, armTipR.y, Math.max(5, 8 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    drawIsoCylinder(ctx, cam, bx + 0.72, by + bd - 0.25, floorZ + 1.92, 0.1, 0.18, lampColor, lampColor);
  } else if (isPaintBooth) {
    // 2×1: Cabine de Pintura Industrial (túnel ventilado, janela panorâmica, tambores e bico spray)
    drawIsoBox(ctx, cam, bx, by, floorZ, bw, bd, 0.34, {
      top: '#3e4e62',
      right: '#2b394a',
      left: '#1e2836',
    });
    // Tambores de tinta na lateral esquerda
    drawIsoCylinder(ctx, cam, bx + 0.24, by + 0.28, floorZ + 0.34, 0.14, 0.38, '#38bdf8', '#0284c7');
    drawIsoCylinder(ctx, cam, bx + 0.24, by + 0.64, floorZ + 0.34, 0.14, 0.38, '#f472b6', '#be185d');
    // Cabine fechada com painel vítreo frontal
    drawIsoBox(ctx, cam, bx + 0.45, by + 0.08, floorZ + 0.34, bw - 0.56, bd - 0.16, 1.12, {
      top: '#e2e8f0',
      right: '#94a3b8',
      left: '#64748b',
    });
    drawIsoBox(ctx, cam, bx + 0.62, by + bd - 0.1, floorZ + 0.52, bw - 0.9, 0.06, 0.66, {
      top: active ? '#fbcfe8' : '#93c5fd',
      right: active ? '#f472b6' : '#3b82f6',
      left: '#1e3a8a',
    });
    // Exaustor no teto da cabine
    drawIsoCylinder(ctx, cam, bx + bw * 0.64, by + bd * 0.45, floorZ + 1.46, 0.2, 0.26, '#cbd5e1', '#64748b');
    // Bico de pintura oscilando atrás do visor
    if (active) {
      const nozzleX = bx + 0.72 + (Math.sin(aux.cycleProgress * Math.PI * 2) * 0.5 + 0.5) * (bw - 1.15);
      const np = worldToScreen(cam, nozzleX, by + bd - 0.12, floorZ + 0.9);
      ctx.save();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(np.x, np.y, Math.max(3, 5 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawIsoCylinder(ctx, cam, bx + bw - 0.26, by + 0.26, floorZ + 1.46, 0.09, 0.18, lampColor, lampColor);
  } else if (isRobotic) {
    // 2×2: Linha Modular Robotizada (grande célula com guarda-corpo, 2 mesas e braço articulado)
    drawIsoBox(ctx, cam, bx, by, floorZ, bw, bd, 0.24, {
      top: '#384759',
      right: '#273342',
      left: '#1b2430',
    });
    // Grade de proteção de segurança nas bordas traseira e lateral
    drawIsoBox(ctx, cam, bx + 0.06, by + 0.06, floorZ + 0.24, bw - 0.12, 0.08, 0.72, {
      top: '#eba030',
      right: '#b87616',
      left: '#85530d',
    });
    drawIsoBox(ctx, cam, bx + 0.06, by + 0.06, floorZ + 0.24, 0.08, bd - 0.12, 0.72, {
      top: '#eba030',
      right: '#b87616',
      left: '#85530d',
    });
    // Gabinete de controle CNC/CLP à esquerda
    drawIsoBox(ctx, cam, bx + 0.24, by + 0.32, floorZ + 0.24, 0.78, 1.15, 1.38, {
      top: '#5b4b8a',
      right: '#423569',
      left: '#2f254c',
    });
    drawIsoBox(ctx, cam, bx + 0.36, by + 1.44, floorZ + 0.78, 0.52, 0.05, 0.44, {
      top: '#38bdf8',
      right: '#0284c7',
      left: '#0369a1',
    });
    // Mesa de entrada e mesa de saída
    drawIsoBox(ctx, cam, bx + 0.32, by + bd - 1.15, floorZ + 0.24, 1.15, 0.85, 0.56, {
      top: '#64748b',
      right: '#475569',
      left: '#334155',
    });
    drawIsoBox(ctx, cam, bx + bw - 1.45, by + bd - 1.15, floorZ + 0.24, 1.15, 0.85, 0.56, {
      top: '#64748b',
      right: '#475569',
      left: '#334155',
    });
    // Peças nas mesas
    if (active) {
      drawIsoBox(ctx, cam, bx + 0.68, by + bd - 0.9, floorZ + 0.8, 0.38, 0.36, 0.2, {
        top: prodColors.top,
        right: prodColors.right,
        left: prodColors.left,
      });
      if (aux.cycleProgress > 0.55) {
        drawIsoBox(ctx, cam, bx + bw - 1.05, by + bd - 0.9, floorZ + 0.8, 0.4, 0.38, 0.26, {
          top: prodColors.boxTop,
          right: prodColors.right,
          left: prodColors.left,
        });
      }
    }
    // Pedestal central e braço robótico articulado varrendo a célula 2×2
    const rx = bx + bw * 0.54;
    const ry = by + bd * 0.45;
    drawIsoCylinder(ctx, cam, rx, ry, floorZ + 0.24, 0.38, 0.52, '#334155', '#1e293b');
    const sweep = active ? Math.sin(aux.cycleProgress * Math.PI * 2) : 0;
    const dip = active ? Math.pow(Math.sin(aux.cycleProgress * Math.PI), 2) : 0;
    const shoulder = worldToScreen(cam, rx, ry, floorZ + 0.86);
    const elbow = worldToScreen(cam, rx + sweep * 0.58, ry + 0.25, floorZ + 1.88 - dip * 0.22);
    const wrist = worldToScreen(cam, rx + sweep * 0.96, ry + 0.72, floorZ + 1.18 - dip * 0.28);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(4.5, 7 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = Math.max(3.5, 5.2 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(elbow.x, elbow.y);
    ctx.lineTo(wrist.x, wrist.y);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(elbow.x, elbow.y, Math.max(3, 4.8 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawIsoCylinder(ctx, cam, bx + 0.62, by + 0.55, floorZ + 1.62, 0.11, 0.2, lampColor, lampColor);
  } else if (isAssembly) {
    // 2×1: Estação de Montagem Automática (bancada dupla alongada com mini-esteira e 2 pórticos)
    drawIsoBox(ctx, cam, bx, by, floorZ, bw, bd, 0.42, {
      top: '#3e5263',
      right: '#2c3d4c',
      left: '#1e2b36',
    });
    // Mini-esteira longitudinal percorrendo a bancada 2×1
    drawIsoBox(ctx, cam, bx + 0.14, by + bd * 0.34, floorZ + 0.42, bw - 0.28, bd * 0.38, 0.12, {
      top: '#1e293b',
      right: '#334155',
      left: '#0f172a',
    });
    // Peça deslizando pela mini-esteira interna
    if (active) {
      const px = bx + 0.28 + aux.cycleProgress * (bw - 0.92);
      drawIsoBox(ctx, cam, px, by + bd * 0.42, floorZ + 0.54, 0.34, 0.3, 0.18, {
        top: prodColors.top,
        right: prodColors.right,
        left: prodColors.left,
      });
    }
    // Dois pórticos pneumáticos sincronizados
    [0.24, 0.66].forEach((frac, idx) => {
      const gx = bx + bw * frac;
      drawIsoBox(ctx, cam, gx, by + 0.14, floorZ + 0.42, 0.55, bd - 0.28, 0.92, {
        top: '#1d6f73',
        right: '#155458',
        left: '#0e3c3f',
      });
      const dip = active
        ? Math.pow(Math.sin((aux.cycleProgress + idx * 0.4) * Math.PI * 2), 2) * 0.26
        : 0;
      drawIsoBox(ctx, cam, gx + 0.12, by + bd * 0.36, floorZ + 0.98 - dip, 0.3, 0.3, 0.32, {
        top: '#38bdf8',
        right: '#0284c7',
        left: '#0369a1',
      });
    });
    drawIsoCylinder(ctx, cam, bx + bw - 0.26, by + 0.28, floorZ + 1.34, 0.09, 0.18, lampColor, lampColor);
  } else {
    // 1×1: Célula CNC Modular compacta
    drawIsoBox(ctx, cam, bx, by, floorZ, bw, bd, 0.4, {
      top: '#3f4f63',
      right: '#2c394a',
      left: '#1d2734',
    });
    drawIsoBox(ctx, cam, bx + 0.1, by + 0.1, floorZ + 0.4, bw - 0.2, bd - 0.2, 1.18, {
      top: '#2f5f7d',
      right: '#22475e',
      left: '#183446',
    });
    // Visor frontal com cabeçote CNC em movimento real
    drawIsoBox(ctx, cam, bx + 0.24, by + bd - 0.12, floorZ + 0.62, bw - 0.48, 0.06, 0.68, {
      top: '#0f172a',
      right: '#1e293b',
      left: '#0f172a',
    });
    const headX = active
      ? bx + bw * 0.36 + Math.sin(aux.cycleProgress * Math.PI * 2) * (bw * 0.22)
      : bx + bw * 0.42;
    const headZ = active
      ? floorZ + 1.06 - Math.pow(Math.sin(aux.cycleProgress * Math.PI * 2), 2) * 0.22
      : floorZ + 1.12;
    drawIsoBox(ctx, cam, headX, by + bd - 0.13, headZ, 0.28, 0.12, 0.24, {
      top: '#38bdf8',
      right: '#0284c7',
      left: '#0369a1',
    });
    if (active && aux.cycleProgress > 0.68) {
      drawIsoBox(ctx, cam, bx + bw - 0.16, by + bd * 0.44, floorZ + 0.4, 0.26, 0.26, 0.2, {
        top: prodColors.top,
        right: prodColors.right,
        left: prodColors.left,
      });
    }
    drawIsoCylinder(ctx, cam, bx + bw - 0.28, by + 0.28, floorZ + 1.58, 0.09, 0.18, lampColor, lampColor);
  }

  if (aux.status === 'MAINTENANCE') {
    drawMaintenanceCone(ctx, cam, bx + bw - 0.1, by + bd + 0.08);
    drawMaintenanceBeacon(ctx, cam, bx + bw * 0.5, by + bd * 0.5, floorZ + 1.65, uiState.realTimeSec);
  }

  return computeWorldBounds(cam, bx - 0.08, by - 0.08, bx + bw + 0.08, by + bd + 0.08, 2.05);
}

function drawEnvironmentPortal(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  portal: EnvironmentPortalSpec,
  hoveredEntityKey: string | null,
  realTimeSec: number
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isHovered = hoveredEntityKey === `portal:${portal.id}`;
  const pulse = isHovered ? 0.15 : Math.sin(realTimeSec * 2.2) * 0.04;

  // Tapete / sinalização de acesso no piso
  drawIsoFloorRect(
    ctx,
    cam,
    portal.x - 0.15,
    portal.y - 0.12,
    portal.w + 0.3,
    portal.d + 0.24,
    0.015,
    isHovered ? 'rgba(255,255,255,0.16)' : 'rgba(15, 23, 34, 0.45)',
    isHovered ? '#f8fafc' : portal.accent,
    isHovered ? 2.2 : 1.3
  );

  // Pórtico arquitetônico (batentes laterais + lintel + placa iluminada)
  const frameColor = { top: '#64748b', right: '#475569', left: '#334155' };
  const doorInner = {
    top: isHovered ? '#38bdf8' : '#1b2636',
    right: '#0f172a',
    left: '#0b121c',
  };
  if (portal.orientation === 'west_wall' || portal.orientation === 'east_wall') {
    drawIsoBox(ctx, cam, portal.x, portal.y, 0.02, portal.w, 0.14, portal.h, frameColor);
    drawIsoBox(ctx, cam, portal.x, portal.y + portal.d - 0.14, 0.02, portal.w, 0.14, portal.h, frameColor);
    drawIsoBox(ctx, cam, portal.x, portal.y, portal.h, portal.w, portal.d, 0.22, {
      top: portal.accent,
      right: '#334155',
      left: '#1e293b',
    });
    drawIsoBox(
      ctx,
      cam,
      portal.x + 0.06,
      portal.y + 0.16,
      0.02,
      Math.max(0.14, portal.w - 0.12),
      portal.d - 0.32,
      portal.h - 0.04,
      doorInner
    );
  } else {
    drawIsoBox(ctx, cam, portal.x, portal.y, 0.02, 0.16, portal.d, portal.h, frameColor);
    drawIsoBox(ctx, cam, portal.x + portal.w - 0.16, portal.y, 0.02, 0.16, portal.d, portal.h, frameColor);
    drawIsoBox(ctx, cam, portal.x, portal.y, portal.h, portal.w, portal.d, 0.22, {
      top: portal.accent,
      right: '#334155',
      left: '#1e293b',
    });
    drawIsoBox(
      ctx,
      cam,
      portal.x + 0.18,
      portal.y + 0.08,
      0.02,
      portal.w - 0.36,
      Math.max(0.16, portal.d - 0.16),
      portal.h - 0.04,
      doorInner
    );
  }

  // Letreiro acima do portal
  const platePos = worldToScreen(
    cam,
    portal.x + portal.w * 0.5,
    portal.y + portal.d * 0.5,
    portal.h + 0.45 + pulse
  );
  drawLabelPlate(
    ctx,
    cam,
    platePos.x,
    platePos.y,
    portal.label,
    portal.accent,
    isHovered ? '#f8fafc' : portal.accent,
    isHovered,
    '#f8fafc'
  );

  return computeWorldBounds(
    cam,
    portal.x - 0.2,
    portal.y - 0.2,
    portal.x + portal.w + 0.2,
    portal.y + portal.d + 0.2,
    portal.h + 0.55
  );
}

interface ForkliftPose {
  x: number;
  y: number;
  headingAngle: number;
  wheelPhase: number;
  forkZ: number;
  carryingBox: boolean;
  carryingMaterial: 'raw_material' | 'finished_goods' | 'intermediate_parts' | null;
  hasDriver: boolean;
  moving: boolean;
  visualState: string;
}

function computeForkliftPose(
  realTimeSec: number,
  _expansionLevel: number,
  engine: SimulationEngine
): ForkliftPose {
  const fk = engine.management.forklift;
  const seated = Boolean(
    fk.operatorEmployeeId && fk.phase !== 'boarding' && fk.phase !== 'idle'
  );
  const moving =
    seated &&
    (fk.phase === 'to_origin' || fk.phase === 'to_destination');
  const loadPulse =
    seated && (fk.visualState === 'LOAD' || fk.visualState === 'UNLOAD')
      ? Math.sin(realTimeSec * 4.5) * 0.025
      : 0;
  const fallbackAngle = Math.atan2(fk.dirY || 0, fk.dirX >= 0 ? 1 : -1);
  return {
    x: fk.x,
    y: fk.y,
    headingAngle: fk.headingAngle ?? fallbackAngle,
    wheelPhase: fk.wheelPhase ?? 0,
    forkZ: Math.max(0.06, fk.forkZ + loadPulse),
    carryingBox: seated && fk.carryingMaterial !== null && fk.carryingQuantity > 0,
    carryingMaterial: seated ? fk.carryingMaterial : null,
    hasDriver: seated,
    moving,
    visualState: fk.visualState ?? 'IDLE',
  };
}

function drawAnimatedForklift(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  pose: ForkliftPose,
  engine: SimulationEngine
): { minX: number; minY: number; maxX: number; maxY: number } {
  const { x, y, headingAngle, wheelPhase, forkZ, carryingBox, carryingMaterial, hasDriver, moving } =
    pose;
  const cos = Math.cos(headingAngle);
  const sin = Math.sin(headingAngle);
  const bob = moving ? Math.sin(wheelPhase * 2) * 0.012 : 0;

  drawShadowEllipse(ctx, cam, x, y, 1.08, 0.72, 0.3);

  // 4 pneus industriais orientados no eixo do chassi
  const wheelOffsets: Array<[number, number]> = [
    [-0.26, -0.22],
    [-0.26, 0.22],
    [0.24, -0.22],
    [0.24, 0.22],
  ];
  wheelOffsets.forEach(([lx, ly]) => {
    const wx = x + cos * lx - sin * ly;
    const wy = y + sin * lx + cos * ly;
    drawOrientedIsoBox(ctx, cam, wx, wy, 0, 0.2, 0.12, 0.18, headingAngle, {
      top: '#242b35',
      right: '#111827',
      left: '#090d14',
    });
  });

  // Chassi e contrapeso traseiro amarelo industrial
  drawOrientedIsoBox(ctx, cam, x - cos * 0.04, y - sin * 0.04, 0.12 + bob, 0.78, 0.46, 0.28, headingAngle, {
    top: '#f5b038',
    right: '#d48d1e',
    left: '#a36811',
  });
  // Gaiola de proteção do operador (overhead guard)
  drawOrientedIsoBox(ctx, cam, x - cos * 0.08, y - sin * 0.08, 0.4 + bob, 0.48, 0.38, 0.38, headingAngle, {
    top: '#334155',
    right: '#1e293b',
    left: '#0f172a',
  });

  // Operador sentado na cabine olhando na direção real do movimento
  if (hasDriver) {
    const dx = x - cos * 0.04;
    const dy = y - sin * 0.04;
    drawOrientedIsoBox(ctx, cam, dx, dy, 0.44 + bob, 0.22, 0.2, 0.22, headingAngle, {
      top: '#3b82f6',
      right: '#2563eb',
      left: '#1d4ed8',
    });
    drawIsoCylinder(ctx, cam, dx, dy, 0.66 + bob, 0.085, 0.12, '#f1c29b', '#d9a47a');
    drawIsoCylinder(ctx, cam, dx, dy, 0.75 + bob, 0.095, 0.05, '#facc15', '#ca8a04');
    // Giroflex âmbar pulsando no teto durante deslocamento e carga
    const beaconX = x - cos * 0.22;
    const beaconY = y - sin * 0.22;
    drawIsoCylinder(ctx, cam, beaconX, beaconY, 0.78 + bob, 0.048, 0.08, '#fbbf24', '#d97706');
  }

  // Mastro vertical telescópico à frente da cabine
  const mastX = x + cos * 0.38;
  const mastY = y + sin * 0.38;
  drawOrientedIsoBox(ctx, cam, mastX, mastY, 0.06, 0.09, 0.4, 0.78 + forkZ * 0.35, headingAngle, {
    top: '#64748b',
    right: '#475569',
    left: '#334155',
  });

  // Garfos duplos articulados subindo e descendo com `forkZ`
  const forkX = x + cos * 0.56;
  const forkY = y + sin * 0.56;
  [-0.1, 0.1].forEach((sideOffset) => {
    const fx = forkX - sin * sideOffset;
    const fy = forkY + cos * sideOffset;
    drawOrientedIsoBox(ctx, cam, fx, fy, forkZ, 0.36, 0.06, 0.035, headingAngle, {
      top: '#cbd5e1',
      right: '#64748b',
      left: '#475569',
    });
  });

  // Carga física apoiada sobre os garfos acompanhando altura e ângulo
  if (carryingBox) {
    const loadX = x + cos * 0.6;
    const loadY = y + sin * 0.6;
    drawOrientedIsoBox(ctx, cam, loadX, loadY, forkZ + 0.035, 0.34, 0.34, 0.045, headingAngle, {
      top: '#a57948',
      right: '#7f5930',
      left: '#614222',
    });
    if (carryingMaterial === 'raw_material') {
      for (let layer = 0; layer < 3; layer++) {
        drawOrientedIsoBox(
          ctx,
          cam,
          loadX,
          loadY,
          forkZ + 0.08 + layer * 0.055,
          0.3,
          0.3,
          0.046,
          headingAngle,
          { top: '#a4b2c4', right: '#6d7f94', left: '#4c5b6e' }
        );
      }
    } else {
      const prod = getProductPalette(
        engine.management.forklift.carryingProductId ?? engine.management.currentProduct,
        false
      );
      drawOrientedIsoBox(ctx, cam, loadX, loadY, forkZ + 0.08, 0.3, 0.3, 0.25, headingAngle, {
        top: prod.boxTop,
        right: prod.right,
        left: prod.left,
      });
    }
  }

  return computeWorldBounds(cam, x - 0.72, y - 0.52, x + 0.72, y + 0.52, 1.05);
}

function getStaffPlacement(
  role: string,
  index: number,
  engine: SimulationEngine,
  operationalHalls: FactoryHall[],
  realTimeSec: number
): { x: number; y: number } | null {
  const facilities = engine.management.facilities;
  const walk = Math.sin(realTimeSec * 0.85 + index * 1.7) * 0.45;

  if (role === 'operator') {
    // Operadores extras circulam pelos galpões modulares ativos (ou pela linha principal)
    if (operationalHalls.length > 0) {
      const hall = operationalHalls[index % operationalHalls.length];
      const hb = getHallBounds(hall.wingIndex);
      return {
        x: hb.x + hb.w * (0.28 + ((index * 0.29) % 0.5)) + walk * 0.8,
        y: hb.y + hb.d - 0.3,
      };
    }
    return {
      x: 5.75 + (index % 3) * 0.55 + walk * 0.35,
      y: 5.5 + (Math.floor(index / 3) % 2) * 0.22,
    };
  }

  if (role === 'mechanic') {
    // Mecânicos patrulham entre a Oficina de Manutenção e máquinas em serviço/instalação
    const maintMachine = (['press', 'assembly', 'packaging'] as MachineId[]).find(
      (id) =>
        engine.machines[id].status === 'MAINTENANCE' ||
        engine.machines[id].installRemainingMin > 0
    );
    if (maintMachine === 'press') return { x: 3.6 + walk * 0.25, y: 4.35 };
    if (maintMachine === 'assembly') return { x: 8.1 + walk * 0.25, y: 4.25 };
    if (maintMachine === 'packaging') return { x: 8.85 + walk * 0.25, y: 8.35 };
    return {
      x: 10.65 + walk * 0.5,
      y: 4.32 + (index % 2) * 0.26,
    };
  }

  if (role === 'supervisor') {
    const span = Math.min(14, getCampusWidth(engine.management.expansionLevel) * 0.42);
    return {
      x: 5.8 + (Math.sin(realTimeSec * 0.32 + index) * 0.5 + 0.5) * span,
      y: 5.38 + (index % 2) * 0.16,
    };
  }

  if (role === 'cleaner') {
    return {
      x: 2.8 + walk * 1.15,
      y: 7.84 + (index % 2) * 0.1,
    };
  }

  if (role === 'storekeeper') {
    return {
      x: 1.38,
      y: 2.65 + walk * 1.25,
    };
  }

  const roleToFacility: Partial<Record<string, FacilityType>> = {
    hr: 'hr_office',
    sales: 'sales_office',
    researcher: 'research_office',
    marketer: 'marketing_office',
    engineer: 'rd_lab',
    trainer: 'training_center',
    manager: 'admin_office',
  };
  const facType = roleToFacility[role];
  if (!facType) return null;
  const activeFac = facilities.find(
    (facility) =>
      facility.type === facType &&
      facility.constructionRemainingMin <= 0 &&
      facility.repairRemainingMin <= 0
  );
  if (!activeFac) return null;
  const placement = getFacilityWorldPlacement(facType, 0);
  return {
    x: placement.doorX + walk * 0.35 + (index % 2) * 0.22,
    y: placement.doorY,
  };
}

function getEmployeeAppearance(id: string): {
  skin: { top: string; right: string; left: string };
  pants: { top: string; right: string; left: string };
} {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  const skins = [
    { top: '#e7c19e', right: '#cf9f7a', left: '#b3835f' },
    { top: '#d8a67d', right: '#b8835b', left: '#966642' },
    { top: '#f0cfb2', right: '#d6ae8b', left: '#b88d68' },
    { top: '#b87d56', right: '#97613e', left: '#784a2d' },
    { top: '#8c5a3c', right: '#6e442b', left: '#52311e' },
  ];
  const pantsList = [
    { top: '#3c4a5a', right: '#293746', left: '#1d2935' },
    { top: '#364152', right: '#252f3d', left: '#1a222d' },
    { top: '#475569', right: '#334155', left: '#1e293b' },
    { top: '#3f493f', right: '#2d362d', left: '#1f261f' },
  ];
  return {
    skin: skins[hash % skins.length],
    pants: pantsList[(hash >>> 3) % pantsList.length],
  };
}

function drawCoffeeCupProp(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz: number,
  realTimeSec: number
): void {
  drawIsoCylinder(ctx, cam, wx, wy, wz, 0.045, 0.085, '#f8fafc', '#cbd5e1');
  const steamPhase = (realTimeSec * 1.4) % 1;
  const p = worldToScreen(cam, wx, wy, wz + 0.1 + steamPhase * 0.18);
  ctx.save();
  ctx.globalAlpha = (1 - steamPhase) * 0.55;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = Math.max(1, 1.2 * cam.zoom);
  ctx.beginPath();
  ctx.arc(p.x + Math.sin(realTimeSec * 4) * 1.5, p.y, Math.max(1.8, 2.8 * cam.zoom), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawManagementEmployee(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  employee: EmployeeState,
  x: number,
  y: number,
  absNow: number,
  uiState: RenderContextState,
  engine: SimulationEngine
): { minX: number; minY: number; maxX: number; maxY: number } {
  const timeSec = uiState.realTimeSec;
  const isSelected =
    uiState.selectedEntity?.kind === 'employee' &&
    uiState.selectedEntity.employeeId === employee.id;
  const beh = employee.breakBehavior ?? 'working';
  const isNapping = beh === 'napping';
  const isSlacking = beh === 'slacking' || beh === 'loitering';
  const isCoffee = beh === 'coffee_break' || beh === 'resting';
  const isRefusing = beh === 'refusing' || employee.refusingUntilMin > absNow;
  const isTraining = beh === 'training';
  const activeTicket =
    employee.role === 'mechanic' && employee.activeTicketId
      ? engine.management.maintenanceTickets.find((t) => t.id === employee.activeTicketId)
      : undefined;
  const isMechanicWalking =
    employee.role === 'mechanic' &&
    employee.mechanicTargetX !== undefined &&
    employee.mechanicTargetY !== undefined &&
    Math.hypot(employee.mechanicTargetX - x, employee.mechanicTargetY - y) > 0.25;
  const isMechanicFakingPhone =
    Boolean(activeTicket?.isFakingWork && activeTicket.fakingMinutesAccum >= 3.2 && activeTicket.fakingMinutesAccum < 7.2);
  const walkCycle = employee.walkCycle ?? timeSec * 3.1 + x * 2;
  const bob = isNapping ? 0 : Math.abs(Math.sin(walkCycle)) * (isMechanicWalking ? 0.055 : 0.04);
  const armSweep =
    beh === 'working' && !isRefusing
      ? activeTicket?.stage === 'repairing' && !activeTicket.isFakingWork
        ? Math.sin(timeSec * 6.5 + x) * 0.06
        : Math.sin(timeSec * 3.6 + x) * 0.035
      : 0;
  const napNod = isNapping ? Math.sin(timeSec * 1.4) * 0.025 : 0;
  const appearance = getEmployeeAppearance(employee.id);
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
    storekeeper: { top: '#3c968b', side: '#276b63', left: '#1b4a45', prop: '#e5b143' },
    marketer: { top: '#bb86a8', side: '#885c7a', left: '#613f57', prop: '#f2d9e8' },
    engineer: { top: '#7996b8', side: '#536e8f', left: '#384f6d', prop: '#c8d6e5' },
    trainer: { top: '#c4a76e', side: '#8d7548', left: '#665331', prop: '#e8ddc6' },
  };
  const color = palette[employee.role] ?? palette.manager;
  if (isSelected) {
    drawSelectionRing(ctx, cam, x, y, 0.5);
  }
  drawShadowEllipse(ctx, cam, x, y, 0.42, 0.4, 0.22);
  drawIsoBox(ctx, cam, x - 0.11, y - 0.095, 0, 0.22, 0.19, 0.36, appearance.pants);
  drawIsoBox(ctx, cam, x - 0.15 + armSweep * 0.3, y - 0.125, 0.36 + bob, 0.3, 0.25, isNapping ? 0.31 : 0.38, {
    top: color.top,
    right: color.side,
    left: color.left,
  });
  drawIsoBox(
    ctx,
    cam,
    x - 0.11 + (isNapping ? 0.05 : 0),
    y - 0.1 + (isNapping ? 0.04 : 0),
    (isNapping ? 0.67 : 0.74) + bob + napNod,
    0.22,
    0.21,
    0.22,
    appearance.skin
  );
  if (['mechanic', 'quality', 'researcher', 'engineer', 'operator', 'storekeeper', 'supervisor'].includes(employee.role)) {
    drawIsoBox(
      ctx,
      cam,
      x - 0.15 + (isNapping ? 0.05 : 0),
      y - 0.13 + (isNapping ? 0.04 : 0),
      (isNapping ? 0.88 : 0.95) + bob + napNod,
      0.3,
      0.28,
      0.09,
      {
        top:
          employee.role === 'operator'
            ? '#f2c94c'
            : employee.role === 'quality'
              ? '#e2e8f0'
              : employee.role === 'storekeeper'
                ? '#38bdf8'
                : employee.role === 'supervisor'
                  ? '#7dd3fc'
                  : '#e8c34f',
        right:
          employee.role === 'quality'
            ? '#94a3b8'
            : employee.role === 'storekeeper' || employee.role === 'supervisor'
              ? '#0284c7'
              : '#b48e2e',
        left:
          employee.role === 'quality'
            ? '#64748b'
            : employee.role === 'storekeeper' || employee.role === 'supervisor'
              ? '#0369a1'
              : '#86691d',
      }
    );
  }

  if (isCoffee) {
    drawCoffeeCupProp(ctx, cam, x + 0.18, y + 0.05, 0.56 + bob, timeSec);
  } else if (isSlacking || isMechanicFakingPhone) {
    drawIsoBox(ctx, cam, x + 0.16, y + 0.06, 0.6 + bob, 0.09, 0.12, 0.035, {
      top: '#7dd3fc',
      right: '#0284c7',
      left: '#0f172a',
    });
  } else if (isTraining) {
    drawIsoBox(ctx, cam, x + 0.12, y + 0.03, 0.48 + bob, 0.14, 0.1, 0.04, {
      top: '#a7f3d0',
      right: '#34d399',
      left: '#065f46',
    });
  } else if (employee.role === 'cleaner' && beh === 'working') {
    const broomShift = Math.sin(timeSec * 4.2 + x) * 0.14;
    drawIsoBox(ctx, cam, x + 0.13 + broomShift, y + 0.08, 0.02, 0.24, 0.09, 0.06, {
      top: '#d9c49b',
      right: '#a88f64',
      left: '#7a6543',
    });
    drawIsoCylinder(ctx, cam, x + 0.18 + broomShift, y + 0.1, 0.08, 0.02, 0.48, '#cbd5e1', '#94a3b8');
  } else if (employee.role === 'mechanic' && beh === 'working') {
    const carryingParts =
      activeTicket &&
      (activeTicket.stage === 'fetching_parts' ||
        (activeTicket.stage === 'repairing' && isMechanicWalking && activeTicket.partsConsumed.length > 0));
    if (carryingParts) {
      drawIsoBox(ctx, cam, x + 0.11, y - 0.02, 0.36 + bob, 0.16, 0.14, 0.12, {
        top: '#f59e0b',
        right: '#d97706',
        left: '#92400e',
      });
    } else if (activeTicket?.stage === 'inspecting' || activeTicket?.stage === 'testing') {
      drawIsoBox(ctx, cam, x + 0.12, y + 0.02, 0.46 + bob, 0.13, 0.11, 0.03, {
        top: '#e2e8f0',
        right: '#94a3b8',
        left: '#64748b',
      });
    } else {
      drawIsoBox(ctx, cam, x + 0.12, y - 0.04, 0.46 + bob + armSweep, 0.18, 0.05, 0.05, {
        top: '#cbd5e1',
        right: '#94a3b8',
        left: '#64748b',
      });
    }
  } else if (employee.role === 'storekeeper' && beh === 'working') {
    const skState = employee.storekeeperState;
    if (skState?.carryingItemId) {
      const isRawCarry = skState.carryingItemId === 'raw_material';
      drawIsoBox(ctx, cam, x + 0.11, y - 0.02, 0.36 + bob, 0.18, 0.15, 0.13, {
        top: isRawCarry ? '#a4b2c4' : '#e0aa5c',
        right: isRawCarry ? '#6d7f94' : '#b28247',
        left: isRawCarry ? '#4c5b6e' : '#855d2f',
      });
    } else {
      drawIsoBox(ctx, cam, x + 0.12, y + 0.02, 0.46 + bob, 0.13, 0.1, 0.03, {
        top: '#e2e8f0',
        right: '#94a3b8',
        left: '#64748b',
      });
    }
  } else if (employee.carryingMaterial) {
    const isRaw = employee.carryingMaterial === 'raw_material';
    drawIsoBox(ctx, cam, x + 0.12, y - 0.04, 0.36 + bob, 0.2, 0.18, 0.14, {
      top: isRaw ? '#a4b2c4' : '#d8a667',
      right: isRaw ? '#6d7f94' : '#b28247',
      left: isRaw ? '#4c5b6e' : '#855d2f',
    });
  } else if (!['mechanic', 'quality', 'researcher', 'engineer', 'operator', 'storekeeper'].includes(employee.role)) {
    drawIsoBox(ctx, cam, x + 0.08, y + 0.02, 0.44 + bob, 0.11, 0.08, 0.11, {
      top: color.prop,
      right: '#9aa6b3',
      left: '#667483',
    });
  }

  const breakLabel =
    beh === 'coffee_break'
      ? '☕'
      : beh === 'bathroom'
        ? 'WC'
        : beh === 'resting'
          ? '~'
          : isNapping
            ? 'Zzz'
            : beh === 'slacking'
              ? '📱'
              : isRefusing
                ? '✕'
                : isTraining
                  ? '📘'
                  : beh === 'complaining'
                    ? '!'
                    : '';
  const mechLabel =
    !breakLabel && employee.role === 'mechanic' && activeTicket && !uiState.isTitleScreen
      ? activeTicket.stage === 'dispatching'
        ? '➔'
        : activeTicket.stage === 'inspecting'
          ? '🔍'
          : activeTicket.stage === 'fetching_parts'
            ? '📦'
            : activeTicket.stage === 'awaiting_parts' || activeTicket.stage === 'awaiting_qualification'
              ? '⏳'
              : activeTicket.stage === 'repairing'
                ? '🔧'
                : activeTicket.stage === 'testing'
                  ? '✓'
                  : ''
      : '';
  const supPhase = employee.role === 'supervisor' ? employee.supervisorState?.phase : undefined;
  const supLabel =
    !breakLabel && employee.role === 'supervisor' && !uiState.isTitleScreen
      ? supPhase === 'investigating'
        ? '🔍'
        : supPhase === 'conversing'
          ? '💬'
          : supPhase === 'moving'
            ? '📋'
            : ''
      : '';
  const qaPhase = employee.role === 'quality' ? employee.qaState?.phase : undefined;
  const qaLabel =
    !breakLabel && employee.role === 'quality' && !uiState.isTitleScreen
      ? qaPhase === 'collecting_sample'
        ? '📦'
        : qaPhase === 'inspecting'
          ? '🔎'
          : qaPhase === 'conversing'
            ? '💬'
            : qaPhase === 'recording'
              ? '📝'
              : qaPhase === 'waiting'
                ? '⏳'
                : qaPhase === 'walking' || qaPhase === 'returning'
                  ? '📋'
                  : '📋'
      : '';
  const skPhase = employee.role === 'storekeeper' ? employee.storekeeperState?.phase : undefined;
  const skLabel =
    !breakLabel && employee.role === 'storekeeper' && !uiState.isTitleScreen
      ? skPhase === 'walking_to_dock' || skPhase === 'checking_inbound'
        ? '📋'
        : skPhase === 'putting_away'
          ? '📦'
          : skPhase === 'searching_shelf' || skPhase === 'separating'
            ? '🧰'
            : skPhase === 'inventory_count'
              ? '🔍'
              : skPhase === 'delivering'
                ? '➔'
                : ''
      : '';
  const logisticsLabel =
    !breakLabel && !mechLabel && !supLabel && !qaLabel && !skLabel && employee.carryingMaterial && !uiState.isTitleScreen
      ? '📦'
      : '';
  const overheadLabel = breakLabel || mechLabel || supLabel || qaLabel || skLabel || logisticsLabel;
  if (overheadLabel) {
    const marker = worldToScreen(cam, x, y, 1.32 + bob);
    ctx.save();
    ctx.fillStyle = 'rgba(12,18,27,.94)';
    ctx.strokeStyle =
      beh === 'complaining' || isRefusing
        ? '#ef4444'
        : isTraining || activeTicket?.stage === 'testing'
          ? '#42ba84'
          : isNapping || beh === 'slacking'
            ? '#a855f7'
            : activeTicket?.stage === 'awaiting_parts' || activeTicket?.stage === 'awaiting_qualification'
              ? '#ef4444'
              : qaPhase === 'waiting' || skPhase === 'checking_inbound' || skPhase === 'inventory_count'
                ? '#eba030'
                : qaPhase === 'inspecting' ||
                    qaPhase === 'collecting_sample' ||
                    qaPhase === 'recording' ||
                    skPhase === 'putting_away'
                  ? '#34d399'
                  : activeTicket ||
                      supPhase === 'investigating' ||
                      qaPhase === 'conversing' ||
                      skPhase === 'searching_shelf' ||
                      skPhase === 'separating' ||
                      skPhase === 'delivering'
                    ? '#38bdf8'
                    : '#e7b45e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, Math.max(9.5, 11.5 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle =
      beh === 'complaining' || isRefusing
        ? '#fca5a5'
        : isTraining || activeTicket?.stage === 'testing' || qaPhase === 'inspecting' || qaPhase === 'recording'
          ? '#a7f3d0'
          : '#fff0c8';
    ctx.font = `700 ${Math.max(9, Math.round(10.5 * cam.zoom))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(overheadLabel, marker.x, marker.y + 0.5);
    ctx.restore();
  }

  if (!uiState.isTitleScreen && employee.activeBubble && absNow < employee.activeBubble.expiresAtMin) {
    drawSpeechBubble(ctx, cam, x, y, (overheadLabel ? 1.66 : 1.42) + bob, employee.activeBubble, absNow);
  }

  return computeWorldBounds(cam, x - 0.38, y - 0.38, x + 0.4, y + 0.4, 1.38);
}

function drawIndustrialRack(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  w: number,
  d: number,
  fillCount: number,
  boxColor: { top: string; right: string; left: string }
): void {
  const steel = { top: '#64748b', right: '#475569', left: '#334155' };
  const postW = 0.055;
  // 4 colunas metálicas verticais da estante
  const posts = [
    [wx, wy],
    [wx + w - postW, wy],
    [wx, wy + d - postW],
    [wx + w - postW, wy + d - postW],
  ];
  for (const [px, py] of posts) {
    drawIsoBox(ctx, cam, px, py, 0, postW, postW, 1.06, steel);
  }
  // 3 prateleiras com caixas proporcionais ao estoque físico real
  const levels = [0.22, 0.58, 0.94];
  let placed = 0;
  for (let l = 0; l < levels.length; l++) {
    const z = levels[l];
    drawIsoBox(ctx, cam, wx, wy, z, w, d, 0.04, {
      top: '#94a3b8',
      right: '#64748b',
      left: '#475569',
    });
    for (let slot = 0; slot < 2; slot++) {
      if (placed >= fillCount) continue;
      placed += 1;
      const sx = wx + 0.07 + slot * ((w - 0.16) * 0.5);
      const sy = wy + 0.08;
      const boxW = Math.max(0.18, (w - 0.24) * 0.48);
      const boxD = Math.max(0.22, d - 0.16);
      drawIsoBox(ctx, cam, sx, sy, z + 0.04, boxW, boxD, 0.22, boxColor);
    }
  }
}

function drawWarehouseBackRacks(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  const wh = engine.management.warehouse;
  const items = wh ? Object.values(wh.items) : [];
  const totalParts = items
    .filter((i) => i.category === 'spare_part')
    .reduce((acc, i) => acc + i.physical, 0);
  const totalSupplies = items
    .filter((i) => i.category === 'packaging' || i.category === 'consumable')
    .reduce((acc, i) => acc + i.physical, 0);

  const partsSlots = Math.max(1, Math.min(6, Math.ceil(totalParts / 5)));
  const suppliesSlots = Math.max(1, Math.min(6, Math.ceil(totalSupplies / 40)));

  drawShadowEllipse(ctx, cam, 0.68, 0.84, 1.05, 0.95, 0.22);
  drawIndustrialRack(ctx, cam, 0.24, 0.42, 0.88, 0.84, partsSlots, {
    top: '#60a5fa',
    right: '#3b82f6',
    left: '#1d4ed8',
  });

  drawShadowEllipse(ctx, cam, 0.68, 1.84, 1.05, 0.92, 0.22);
  drawIndustrialRack(ctx, cam, 0.24, 1.44, 0.88, 0.82, suppliesSlots, {
    top: '#d6aa63',
    right: '#b0803f',
    left: '#855c27',
  });
}

function drawRawStockPallet(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isSelected = uiState.selectedEntity?.kind === 'raw_stock';
  const isHovered = uiState.hoveredEntityKey === 'raw_stock';
  const wh = engine.management.warehouse;
  const raw = wh ? wh.items.raw_material.physical : engine.management.rawMaterial;
  const layers = raw <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil(raw / 35)));

  if (isSelected || isHovered) {
    drawIsoFloorRect(
      ctx,
      cam,
      0.16,
      0.32,
      1.58,
      4.72,
      0.014,
      isSelected ? 'rgba(248, 250, 252, 0.10)' : 'rgba(203, 213, 225, 0.05)',
      isSelected ? '#f8fafc' : '#cbd5e1',
      isSelected ? 2.2 : 1.4
    );
  }

  // 1. Pallet principal de matéria-prima (chapas metálicas)
  drawShadowEllipse(ctx, cam, 0.72, 2.86, 1.05, 1.15, 0.24);
  drawIsoBox(ctx, cam, 0.28, 2.42, 0, 0.86, 0.9, 0.13, {
    top: '#a57948',
    right: '#7f5930',
    left: '#614222',
  });
  for (let i = 0; i < layers; i++) {
    drawIsoBox(ctx, cam, 0.36, 2.52, 0.13 + i * 0.075, 0.7, 0.7, 0.065, {
      top: '#a4b2c4',
      right: '#6d7f94',
      left: '#4c5b6e',
    });
  }

  // Barra visual de nível de matéria-prima (leitura sem texto)
  const rawBadgeColor =
    raw <= 10 ? '#ef4444' : raw <= 26 ? '#eba030' : '#42ba84';
  drawIsoBox(ctx, cam, 0.28, 3.24, 0.04, 0.86, 0.1, 0.08, {
    top: rawBadgeColor,
    right: raw <= 10 ? '#b91c1c' : '#334155',
    left: '#1e293b',
  });

  // 2. Balcão de separação e atendimento do almoxarifado
  drawShadowEllipse(ctx, cam, 0.7, 3.74, 0.96, 0.62, 0.2);
  drawIsoBox(ctx, cam, 0.26, 3.5, 0, 0.88, 0.46, 0.54, {
    top: '#94a3b8',
    right: '#475569',
    left: '#334155',
  });
  // Prancheta / terminal no balcão
  drawIsoBox(ctx, cam, 0.34, 3.58, 0.54, 0.22, 0.18, 0.05, {
    top: '#38bdf8',
    right: '#0284c7',
    left: '#0f172a',
  });
  const readyReqs = wh ? wh.requests.filter((r) => r.status === 'ready_for_pickup').length : 0;
  if (readyReqs > 0) {
    drawIsoBox(ctx, cam, 0.72, 3.58, 0.54, 0.28, 0.24, 0.2, {
      top: '#f59e0b',
      right: '#d97706',
      left: '#92400e',
    });
  }

  // 3. Área de saída / staging interno
  const activePicking = wh
    ? wh.requests.filter((r) => r.status === 'separating' || r.status === 'ready_for_pickup' || r.status === 'delivering').length
    : 0;
  drawIsoBox(ctx, cam, 0.28, 4.12, 0, 0.72, 0.32, 0.06, {
    top: '#8c653a',
    right: '#694a29',
    left: '#4d351c',
  });
  if (activePicking > 0) {
    drawIsoBox(ctx, cam, 0.36, 4.16, 0.06, 0.26, 0.24, 0.2, {
      top: '#d6aa63',
      right: '#b0803f',
      left: '#855c27',
    });
  }

  // 4. Área de recebimento & conferência (volumes chegando / avariados)
  const inboundWaiting = wh
    ? wh.inboundOrders.filter(
        (o) =>
          o.status === 'arrived_dock' ||
          o.status === 'checking' ||
          o.status === 'discrepancy_hold' ||
          o.status === 'awaiting_putaway'
      )
    : [];
  const hasDamagedStock = wh ? Object.values(wh.items).some((it) => it.damaged > 0) : false;
  if (inboundWaiting.length > 0) {
    drawIsoBox(ctx, cam, 0.28, 4.56, 0, 0.78, 0.4, 0.1, {
      top: '#a57948',
      right: '#7f5930',
      left: '#614222',
    });
    const crateCount = Math.min(3, inboundWaiting.length);
    for (let c = 0; c < crateCount; c++) {
      const damagedOrder = inboundWaiting[c]?.damagedQty > 0;
      drawIsoBox(ctx, cam, 0.32 + c * 0.24, 4.62, 0.1, 0.2, 0.26, 0.22, {
        top: damagedOrder ? '#fca5a5' : '#eab347',
        right: damagedOrder ? '#dc2626' : '#c08420',
        left: damagedOrder ? '#991b1b' : '#8a5f17',
      });
    }
  }
  if (hasDamagedStock) {
    drawIsoBox(ctx, cam, 1.06, 4.62, 0, 0.22, 0.24, 0.22, {
      top: '#f87171',
      right: '#dc2626',
      left: '#991b1b',
    });
  }
  if (wh?.aisleCongested) {
    drawIsoBox(ctx, cam, 1.28, 4.18, 0, 0.32, 0.32, 0.26, {
      top: '#e2a24e',
      right: '#b9782f',
      left: '#875521',
    });
  }

  const openAlerts = wh ? wh.alerts.filter((a) => !a.resolved).length : 0;
  if (!uiState.isTitleScreen && (raw <= 35 || openAlerts > 0)) {
    drawCompactCanvasBadge(
      ctx,
      cam,
      0.86,
      3.48,
      1.12,
      raw <= 0 ? '0' : openAlerts > 0 ? '!' : `${Math.round(raw)}`,
      raw <= 0 || openAlerts > 0 ? '#ef4444' : '#eba030',
      raw <= 0 || openAlerts > 0 ? '#ffffff' : '#111722'
    );
  }

  return computeWorldBounds(cam, 0.16, 0.32, 1.72, 5.04, 1.45);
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

  const faultJitter = press.spontaneousFault ? 0.028 : 0;
  const vibAmp =
    active && (mis > 8 || faultJitter > 0)
      ? Math.min(0.068, Math.max(0, mis - 8) * 0.00072 + faultJitter)
      : 0;
  const jitterX = vibAmp > 0 ? Math.sin(uiState.realTimeSec * 46) * vibAmp : 0;
  const jitterY =
    vibAmp > 0 ? Math.cos(uiState.realTimeSec * 39) * vibAmp * 0.72 : 0;

  drawShadowEllipse(ctx, cam, 2.8, 2.8, 2.2, 2.2, 0.28);

  if (press.status === 'NO_MATERIAL' || press.status === 'MAINTENANCE' || press.spontaneousFault || press.commissioningStalled) {
    const pulse = (uiState.realTimeSec * 2.2) % 1;
    const p = worldToScreen(cam, 2.8, 2.8, 0.03);
    const ringRgb = press.status === 'NO_MATERIAL' ? '239, 68, 68' : '235, 160, 48';
    ctx.strokeStyle = `rgba(${ringRgb}, ${(1 - pulse) * 0.58})`;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, (1.1 + pulse * 0.5) * cam.unitW * 0.5, (1.1 + pulse * 0.5) * cam.unitH * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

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

  // Vapor pneumático sutil (ou fumaça escura em falha) sobre o cilindro da prensa
  if (active || press.spontaneousFault) {
    const puffPhase = (uiState.realTimeSec * (press.spontaneousFault ? 0.95 : 0.45)) % 1;
    drawSteamPuff(
      ctx,
      cam,
      2.8,
      2.8,
      2.86,
      puffPhase,
      press.spontaneousFault ? 28 : 20,
      press.spontaneousFault ? 0.34 : 0.18,
      Boolean(press.spontaneousFault)
    );
  }

  // Painel elétrico lateral
  drawIsoBox(ctx, cam, 2.02, 3.62, 0.15, 0.65, 0.25, 1.05, {
    top: '#4c5b6e',
    right: '#344152',
    left: '#202a38',
  });

  drawMachineUpgradesOverlay(ctx, cam, press, 2.0, 2.0, 1.6, 1.6, 2.39, uiState.realTimeSec);
  drawSpontaneousFaultOverlay(ctx, cam, press, 2.8, 2.8, 2.1, uiState.realTimeSec);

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
  const faultJitter =
    asm.status === 'RUNNING' && (asm.spontaneousFault || asm.vibration > 3.5)
      ? Math.sin(uiState.realTimeSec * 36) * 0.022
      : 0;
  const warmHeat = asm.temperature > 60;

  drawShadowEllipse(ctx, cam, 7.2, 2.8, 2.2, 1.9, 0.26);

  if (asm.status === 'NO_MATERIAL' || asm.status === 'MAINTENANCE' || asm.spontaneousFault || asm.commissioningStalled) {
    const pulse = (uiState.realTimeSec * 2.2) % 1;
    const p = worldToScreen(cam, 7.2, 2.8, 0.03);
    const ringRgb = asm.status === 'NO_MATERIAL' ? '239, 68, 68' : '235, 160, 48';
    ctx.strokeStyle = `rgba(${ringRgb}, ${(1 - pulse) * 0.56})`;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, (1.1 + pulse * 0.45) * cam.unitW * 0.5, (1.1 + pulse * 0.45) * cam.unitH * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawIsoBox(ctx, cam, 6.2 + faultJitter * 0.4, 2.05, 0, 2.0, 1.5, 0.62, {
    top: warmHeat ? '#686a74' : '#495a6e',
    right: '#354456',
    left: '#232e3c',
  });
  drawIsoBox(ctx, cam, 6.38 + faultJitter * 0.5, 2.2, 0.62, 1.64, 1.2, 0.12, {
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

  drawMachineUpgradesOverlay(ctx, cam, asm, 6.2, 2.05, 2.0, 1.5, 2.07, uiState.realTimeSec);
  drawSpontaneousFaultOverlay(ctx, cam, asm, 7.2, 2.8, 1.85, uiState.realTimeSec);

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
  const faultShake =
    pack.status === 'RUNNING' && pack.spontaneousFault
      ? Math.sin(uiState.realTimeSec * 38) * 0.024
      : 0;
  const bearingJitter =
    (bearingWear >= 28 ? Math.sin(uiState.realTimeSec * 34) * (bearingWear / 100) * 0.035 : 0) + faultShake;
  drawShadowEllipse(ctx, cam, 7.85, 7.4, 2.25, 1.9, 0.26);

  if (pack.status === 'NO_MATERIAL' || pack.status === 'MAINTENANCE' || pack.spontaneousFault || pack.commissioningStalled || engine.factoryIssues.tapeRemaining <= 0) {
    const pulse = (uiState.realTimeSec * 2.2) % 1;
    const p = worldToScreen(cam, 7.85, 7.4, 0.03);
    const ringRgb = pack.status === 'NO_MATERIAL' || engine.factoryIssues.tapeRemaining <= 0 ? '239, 68, 68' : '235, 160, 48';
    ctx.strokeStyle = `rgba(${ringRgb}, ${(1 - pulse) * 0.58})`;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, (1.12 + pulse * 0.48) * cam.unitW * 0.5, (1.12 + pulse * 0.48) * cam.unitH * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawIsoBox(ctx, cam, 6.8, 6.45, 0, 2.1, 1.7, 0.62, {
    top: '#47596b',
    right: '#344454',
    left: '#232f3d',
  });

  // Túnel selador (evolui de verde-esmeralda para aço inox + scanner óptico no Tier 3)
  const warmPack = pack.temperature > 60;
  const tunnelTop =
    bearingWear > 62 || warmPack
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

  drawMachineUpgradesOverlay(ctx, cam, pack, 6.8, 6.45, 2.1, 1.7, 1.54, uiState.realTimeSec);
  drawSpontaneousFaultOverlay(ctx, cam, pack, 7.8, 7.3, 1.85, uiState.realTimeSec);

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

  // Estoque recém-chegado na doca de recebimento aguardando empilhadeira
  const dockRaw = engine.management.logisticsZones?.receivingDockRaw ?? 0;
  if (dockRaw >= 1) {
    const dockLayers = Math.max(1, Math.min(4, Math.ceil(dockRaw / 24)));
    drawIsoBox(ctx, cam, 9.0, 9.1, 0, 0.72, 0.72, 0.1, {
      top: '#a57948',
      right: '#7f5930',
      left: '#614222',
    });
    for (let i = 0; i < dockLayers; i++) {
      drawIsoBox(ctx, cam, 9.06, 9.16, 0.1 + i * 0.075, 0.6, 0.6, 0.06, {
        top: '#a4b2c4',
        right: '#6d7f94',
        left: '#4c5b6e',
      });
    }
  }

  // Caminhão se desloca suavemente na pista frontal ao sair/retornar de rota
  let drawTruck = true;
  let vx = 9.55;
  let vy = 10.22;
  let rolling = false;

  if (trip.active) {
    if (trip.phase === 'loading') {
      // Estacionado na doca recebendo carga física pela empilhadeira/operador
      drawTruck = true;
      rolling = false;
    } else if (trip.phase === 'return' && trip.remainingMin <= 8) {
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
    drawShadowEllipse(ctx, cam, vx + 1.45, vy + 0.55, 3.2, 1.35, 0.36);

    // 3 eixos robustos
    [0.32, 0.95, 2.38].forEach((tx) => {
      drawIsoBox(ctx, cam, vx + tx, vy + 0.04, -0.04, 0.32, 1.04, 0.3, {
        top: '#242b35',
        right: '#171d24',
        left: '#0f1318',
      });
    });

    // Baú industrial proporcional (~2.0m de baú + cabine)
    drawIsoBox(ctx, cam, vx, vy + 0.06, 0.2 + wheelBob, 2.02, 1.0, 1.15, {
      top: '#e2e8f0',
      right: '#b8c4d4',
      left: '#8e9eb2',
    });
    drawIsoBox(ctx, cam, vx + 0.04, vy + 1.04, 0.56 + wheelBob, 1.94, 0.03, 0.17, {
      top: '#eba030',
      right: '#c9821f',
      left: '#a36614',
    });

    // Cabine frontal em escala real
    drawIsoBox(ctx, cam, vx + 2.06, vy + 0.09, 0.2 + wheelBob, 0.84, 0.94, 0.96, {
      top: '#4b86a8',
      right: '#356887',
      left: '#244b63',
    });
    drawIsoBox(ctx, cam, vx + 2.48, vy + 0.14, 0.64 + wheelBob, 0.42, 0.84, 0.42, {
      top: '#a9d5ec',
      right: '#7ab3d1',
      left: '#538aa8',
    });

    // Faróis acesos quando em movimento
    if (rolling) {
      const hl = worldToScreen(cam, vx + 2.94, vy + 0.54, 0.42);
      ctx.save();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.68)';
      ctx.beginPath();
      ctx.arc(hl.x, hl.y, Math.max(4, 6 * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (!trip.active && !uiState.isTitleScreen && engine.management.route.length > 0) {
      drawCompactCanvasBadge(
        ctx,
        cam,
        vx + 1.4,
        vy + 0.5,
        1.65,
        `${engine.management.route.length}`,
        '#42ba84',
        '#0c151c'
      );
    }
  }

  if (trip.active) {
    const pulse = Math.sin(uiState.realTimeSec * 3.5) * 0.04;
    if (trip.phase === 'loading') {
      drawIsoText(ctx, cam, 10.65, 10.82, 'CARREGANDO', '#38bdf8', 8);
      if (!uiState.isTitleScreen) {
        drawCompactCanvasBadge(
          ctx,
          cam,
          10.65,
          10.72,
          1.55 + pulse,
          `${trip.loadedBoxes ?? 0}/${trip.plannedLoadBoxes ?? 0}`,
          '#38bdf8',
          '#0c151c'
        );
      }
    } else {
      drawIsoText(ctx, cam, 10.65, 10.82, 'EM ROTA', '#eba030', 8);
      if (!uiState.isTitleScreen) {
        drawCompactCanvasBadge(
          ctx,
          cam,
          10.65,
          10.72,
          0.75 + pulse,
          `${Math.max(1, Math.ceil(trip.remainingMin))}m`,
          '#eba030',
          '#111722'
        );
      }
    }
  }

  return computeWorldBounds(cam, 9.2, 10.0, 12.6, 11.45, 1.45);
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
  // Pórtico provisório de montagem ao redor do equipamento em substituição
  drawIsoFloorRect(
    ctx,
    cam,
    wx - 1.05,
    wy - 0.95,
    2.1,
    1.9,
    0.02,
    'rgba(56, 189, 248, 0.12)',
    'rgba(235, 160, 48, 0.72)',
    1.6
  );
  [
    [wx - 0.96, wy - 0.88],
    [wx + 0.88, wy - 0.88],
    [wx - 0.96, wy + 0.82],
    [wx + 0.88, wy + 0.82],
  ].forEach(([px, py]) => {
    drawIsoBox(ctx, cam, px, py, 0, 0.08, 0.08, Math.min(2.2, wz - 0.35), {
      top: '#f0b94b',
      right: '#c48920',
      left: '#8c5e12',
    });
  });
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

function drawMachineUpgradesOverlay(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  machine: MachineState,
  bx: number,
  by: number,
  bw: number,
  bd: number,
  topZ: number,
  realTimeSec: number
): void {
  const upg = machine.installedUpgrades;
  if (!upg || upg.length === 0) return;

  // Conforto: Ar-condicionado no posto
  if (upg.includes('comfort_ac')) {
    drawIsoBox(ctx, cam, bx + 0.14, by + 0.14, topZ, 0.44, 0.34, 0.22, {
      top: '#e2e8f0',
      right: '#94a3b8',
      left: '#64748b',
    });
    drawIsoBox(ctx, cam, bx + 0.19, by + 0.44, topZ + 0.04, 0.32, 0.05, 0.14, {
      top: '#38bdf8',
      right: '#0284c7',
      left: '#0369a1',
    });
  }
  // Conforto: Banco ergonômico / apoio lombar junto ao operador
  if (upg.includes('comfort_seat') || upg.includes('comfort_lumbar')) {
    drawIsoCylinder(ctx, cam, bx - 0.18, by + bd * 0.65, 0.02, 0.16, 0.34, '#38bdf8', '#1e293b');
    if (upg.includes('comfort_lumbar')) {
      drawIsoBox(ctx, cam, bx - 0.32, by + bd * 0.58, 0.34, 0.07, 0.2, 0.26, {
        top: '#60a5fa',
        right: '#2563eb',
        left: '#1d4ed8',
      });
    }
  }
  // Conforto: Manopla ergonômica amarela
  if (upg.includes('comfort_grip')) {
    drawIsoBox(ctx, cam, bx + 0.08, by + bd - 0.04, 0.92, 0.22, 0.1, 0.08, {
      top: '#facc15',
      right: '#ca8a04',
      left: '#a16207',
    });
  }
  // Performance: Guias retificadas / correia cromada
  if (upg.includes('perf_guides') || upg.includes('perf_belt')) {
    drawIsoBox(ctx, cam, bx + bw - 0.14, by + 0.14, 0.66, 0.1, bd - 0.28, 0.12, {
      top: '#f8fafc',
      right: '#cbd5e1',
      left: '#94a3b8',
    });
  }
  // Performance: Lubrificação automática (tanque de óleo lateral)
  if (upg.includes('perf_auto_lube')) {
    drawIsoCylinder(ctx, cam, bx + bw + 0.04, by + 0.32, 0.18, 0.11, 0.42, '#f59e0b', '#b45309');
  }
  // Performance: Sensor óptico (farol ciano pulsante)
  if (upg.includes('perf_optical_sensor')) {
    const led = worldToScreen(cam, bx + bw * 0.5, by + bd, 1.28);
    ctx.save();
    ctx.fillStyle = Math.sin(realTimeSec * 6) > 0 ? '#22d3ee' : '#0ea5e9';
    ctx.beginPath();
    ctx.arc(led.x, led.y, Math.max(2.2, 3.2 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Performance: Amortecedor de base
  if (upg.includes('perf_damper')) {
    drawIsoBox(ctx, cam, bx - 0.04, by + bd - 0.16, 0.02, 0.18, 0.18, 0.12, {
      top: '#475569',
      right: '#334155',
      left: '#1e293b',
    });
  }
}

function drawSpontaneousFaultOverlay(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  machine: MachineState,
  wx: number,
  wy: number,
  wz: number,
  realTimeSec: number
): void {
  const fault = machine.spontaneousFault;
  if (!fault || machine.status !== 'RUNNING') return;
  const pulse = (realTimeSec * 2.8) % 1;
  const p = worldToScreen(cam, wx, wy, wz);
  ctx.save();
  ctx.globalAlpha = (1 - pulse) * 0.55;
  ctx.strokeStyle = fault.kind === 'sensor_drift' ? '#38bdf8' : '#f59e0b';
  ctx.lineWidth = Math.max(1.2, 1.8 * cam.zoom);
  ctx.beginPath();
  ctx.arc(p.x, p.y, (6 + pulse * 14) * cam.zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz: number,
  bubble: EmployeeBubble,
  absNow: number
): void {
  const remaining = bubble.expiresAtMin - absNow;
  if (remaining <= 0) return;
  const pt = worldToScreen(cam, wx, wy, wz);
  const raw = bubble.text.trim();
  const display = raw.length > 34 ? `${raw.slice(0, 33)}…` : raw;
  const alpha = remaining < 1.5 ? Math.max(0.15, remaining / 1.5) : 1;

  const borderColor =
    bubble.kind === 'complaint'
      ? '#ef4444'
      : bubble.kind === 'alert' || bubble.kind === 'request'
        ? '#eba030'
        : '#4ab2d4';

  ctx.save();
  ctx.globalAlpha = alpha;
  const fontSize = Math.max(9, Math.round(10 * cam.zoom));
  ctx.font = `600 ${fontSize}px sans-serif`;
  const textW = ctx.measureText(display).width;
  const padX = Math.max(6, 8 * cam.zoom);
  const boxW = Math.min(220, textW + padX * 2);
  const boxH = Math.max(18, 22 * cam.zoom);
  const bx = pt.x - boxW * 0.5;
  const by = pt.y - boxH - 5;

  ctx.fillStyle = 'rgba(13, 20, 31, 0.94)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 6);
  ctx.fill();
  ctx.stroke();

  // Ponteiro do balão
  ctx.fillStyle = 'rgba(13, 20, 31, 0.94)';
  ctx.beginPath();
  ctx.moveTo(pt.x - 4, by + boxH - 0.5);
  ctx.lineTo(pt.x + 4, by + boxH - 0.5);
  ctx.lineTo(pt.x, by + boxH + 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#eef4fa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(display, pt.x, by + boxH * 0.5 + 0.5, boxW - padX * 1.4);
  ctx.restore();
}

function drawWorker(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  w: WorkerState,
  emp: EmployeeState,
  absNow: number,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isNapping = w.behavior === 'napping';
  const isSlacking = w.behavior === 'slacking' || w.behavior === 'loitering';
  const isComplaining = w.behavior === 'complaining';
  const isRefusing = w.behavior === 'refusing' || emp.refusingUntilMin > absNow;
  const isTraining = w.behavior === 'training';
  const bob = isNapping ? 0 : Math.abs(Math.sin(w.walkCycle)) * 0.06;
  const isRepairing = w.behavior === 'repairing';
  const workTilt = isRepairing ? Math.sin(uiState.realTimeSec * 7) * 0.04 : 0;
  const napNod = isNapping ? Math.sin(uiState.realTimeSec * 1.4) * 0.025 : 0;

  const isSelected =
    (uiState.selectedEntity?.kind === 'employee' && uiState.selectedEntity.employeeId === emp.id) ||
    (uiState.selectedEntity?.kind === 'worker' && uiState.selectedEntity.workerId === w.id);
  if (isSelected) {
    drawSelectionRing(ctx, cam, w.x, w.y, 0.54);
  }
  drawShadowEllipse(ctx, cam, w.x, w.y, 0.54, 0.54, 0.26);

  const vestColors: Record<WorkerId, { top: string; right: string; left: string }> = {
    marcos: { top: '#eb9d38', right: '#c97d22', left: '#9e5e15' },
    clara: { top: '#4eb3c9', right: '#358da1', left: '#266c7d' },
    tiago: { top: '#4cb584', right: '#348f65', left: '#246c4b' },
  };
  const roleOverrideColors: Partial<Record<string, { top: string; right: string; left: string }>> = {
    mechanic: { top: '#e19a45', right: '#a9682c', left: '#75451e' },
    supervisor: { top: '#4b89aa', right: '#2f5e79', left: '#21475d' },
    quality: { top: '#6ba98a', right: '#47785f', left: '#315341' },
    cleaner: { top: '#6da58f', right: '#477661', left: '#315747' },
  };
  const vest = (emp.role !== 'operator' && roleOverrideColors[emp.role]) || vestColors[w.id];
  const appearance = getEmployeeAppearance(emp.id);
  const workMotion = w.behavior === 'working' && !isRefusing ? Math.sin(uiState.realTimeSec * 4 + w.x) * 0.025 : 0;

  drawIsoBox(ctx, cam, w.x - 0.15, w.y - 0.12, 0, 0.3, 0.24, 0.4 + bob * 0.4, appearance.pants);
  drawIsoBox(ctx, cam, w.x - 0.19 + workTilt + workMotion, w.y - 0.15, 0.4 + bob, 0.38, 0.3, isNapping ? 0.38 : 0.46, vest);
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.14 + workTilt + (isNapping ? 0.05 : 0),
    w.y - 0.13 + (isNapping ? 0.04 : 0),
    (isNapping ? 0.74 : 0.86) + bob + napNod,
    0.28,
    0.26,
    0.26,
    appearance.skin
  );
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.165 + workTilt + (isNapping ? 0.05 : 0),
    w.y - 0.155 + (isNapping ? 0.04 : 0),
    (isNapping ? 0.98 : 1.1) + bob + napNod,
    0.33,
    0.31,
    0.11,
    {
      top: emp.role === 'quality' ? '#e2e8f0' : '#f2c94c',
      right: emp.role === 'quality' ? '#94a3b8' : '#d9ab2e',
      left: emp.role === 'quality' ? '#64748b' : '#b58a1c',
    }
  );

  if (w.behavior === 'coffee_break' || w.behavior === 'resting') {
    drawCoffeeCupProp(ctx, cam, w.x + 0.2, yOffset(w.y, 0.06), 0.66 + bob, uiState.realTimeSec);
  } else if (w.behavior === 'checking_clipboard' || isTraining) {
    drawIsoBox(ctx, cam, w.x + 0.18, w.y + 0.06, 0.66 + bob, 0.18, 0.14, 0.05, {
      top: isTraining ? '#a7f3d0' : '#e2e8f0',
      right: isTraining ? '#34d399' : '#94a3b8',
      left: '#64748b',
    });
  } else if (isSlacking) {
    // Celular brilhando na mão enquanto enrola
    drawIsoBox(ctx, cam, w.x + 0.19, w.y + 0.07, 0.66 + bob, 0.1, 0.14, 0.035, {
      top: '#7dd3fc',
      right: '#0284c7',
      left: '#0f172a',
    });
  } else if (w.behavior === 'checking_belt' && w.machineId === 'press' && engine.incident.stage >= 1) {
    drawIsoBox(ctx, cam, w.x + 0.19, w.y - 0.09, 0.7 + bob, 0.2, 0.2, 0.045, {
      top: '#cbd5e1',
      right: '#a68067',
      left: '#64748b',
    });
  } else if (isRepairing) {
    drawIsoBox(ctx, cam, w.x + 0.16, w.y - 0.11, 0.64 + bob, 0.25, 0.07, 0.07, {
      top: '#cbd5e1',
      right: '#94a3b8',
      left: '#64748b',
    });
  }

  const activeMachineId = emp.assignedMachineId ?? w.machineId;
  const machineStalled = emp.assignedMachineId ? engine.machines[activeMachineId]?.commissioningStalled : false;
  const breakLabel =
    w.behavior === 'coffee_break'
      ? '☕'
      : w.behavior === 'bathroom'
        ? 'WC'
        : w.behavior === 'resting'
          ? '~'
          : isNapping
            ? 'Zzz'
            : w.behavior === 'slacking'
              ? '📱'
              : isRefusing
                ? '✕'
                : isTraining
                  ? '📘'
                  : isComplaining
                    ? '!'
                    : machineStalled
                      ? '?'
                      : '';
  if (breakLabel) {
    const marker = worldToScreen(cam, w.x, w.y, 1.56 + bob);
    ctx.save();
    ctx.fillStyle = 'rgba(12, 18, 27, 0.94)';
    ctx.strokeStyle =
      isComplaining || isRefusing
        ? '#ef4444'
        : isTraining
          ? '#42ba84'
          : isNapping || w.behavior === 'slacking'
            ? '#a855f7'
            : '#e7b45e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, Math.max(9.5, 11.5 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isComplaining || isRefusing ? '#fca5a5' : isTraining ? '#a7f3d0' : '#fff0c8';
    ctx.font = `700 ${Math.max(9, Math.round(10.5 * cam.zoom))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(breakLabel, marker.x, marker.y + 0.5);
    ctx.restore();
  }

  const activeBubble = emp.activeBubble ?? w.activeBubble;
  if (!uiState.isTitleScreen && activeBubble && absNow < activeBubble.expiresAtMin) {
    drawSpeechBubble(ctx, cam, w.x, w.y, (breakLabel ? 1.88 : 1.58) + bob, activeBubble, absNow);
  }

  return computeWorldBounds(cam, w.x - 0.42, w.y - 0.42, w.x + 0.42, w.y + 0.42, 1.42);
}

function yOffset(y: number, dy: number): number {
  return y + dy;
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
    } else if (p.kind === 'paint_mist') {
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.48;
      ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#38bdf8';
      const radius = (4 + t * 16) * cam.zoom;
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

    const isStalled = m.commissioningStalled;
    const hasSpontaneous = Boolean(m.spontaneousFault);

    const label = isInstalling
      ? `${m.code} · ${Math.ceil(m.installRemainingMin)}m`
      : isDowntime
        ? `${m.code} · ${Math.ceil(m.downtimeRemainingMin)}m`
        : isStopped
          ? `${m.code} · !`
          : isStalled
            ? `${m.code} · ?`
            : hasSpontaneous
              ? `${m.code} · ~`
              : m.code;

    const statusDotColor = isStopped
      ? '#ef4444'
      : isInstalling
        ? '#38bdf8'
        : isDowntime || isStarvedOrBlocked || isStalled || hasSpontaneous
          ? '#eba030'
          : '#42ba84';

    drawLabelPlate(
      ctx,
      cam,
      p.x,
      p.y,
      label,
      statusDotColor,
      isSelected
        ? '#f8fafc'
        : isHovered
          ? '#cbd5e1'
          : isStopped
            ? '#ef4444'
            : isDowntime || isStalled || hasSpontaneous
              ? '#eba030'
              : s.accent,
      isSelected,
      isStopped ? '#fca5a5' : isDowntime || isStalled ? '#fbbf24' : '#e6edf5'
    );
  }

  // Rótulos das máquinas instaladas nos galpões modulares
  const selectedAuxId =
    uiState.selectedEntity?.kind === 'aux_machine'
      ? uiState.selectedEntity.auxMachineId
      : null;
  const opHalls = new Set(getOperationalHalls(engine.management.facilities).map((h) => h.id));
  for (const aux of engine.management.installedAuxMachines) {
    if (!opHalls.has(aux.hallId)) continue;
    const rect = getMachineWorldRect(
      aux.wingIndex,
      aux.gridX,
      aux.gridY,
      aux.footprintW,
      aux.footprintH
    );
    const p = worldToScreen(
      cam,
      rect.x + rect.w * 0.5,
      rect.y + rect.d * 0.5,
      aux.type === 'aux_compact_line' ? 2.28 : 2.12
    );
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
  const fontSize = Math.max(9.5, Math.round(11.5 * cam.zoom));
  ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(label).width;
  const dotR = Math.max(2.5, 3.2 * cam.zoom);
  const padX = Math.max(5, 7 * cam.zoom);
  const gap = Math.max(4, 5 * cam.zoom);
  const boxW = textW + padX * 2 + dotR * 2 + gap;
  const boxH = Math.max(16, 21 * cam.zoom);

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
  ctx.fillText(label, dotX + dotR + gap, py + 0.5);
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

function drawFloorOperationalClues(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  realTimeSec: number
): void {
  const stationOffset: Record<MachineId, { x: number; y: number }> = {
    press: { x: 2.1, y: 4.15 },
    assembly: { x: 6.1, y: 4.15 },
    packaging: { x: 7.0, y: 8.55 },
  };

  for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
    const m = engine.machines[mId];
    const spot = stationOffset[mId];
    const hasOpenTicket = engine.management.maintenanceTickets.some(
      (t) => t.machineId === mId && t.stage !== 'released' && t.stage !== 'aborted_false_alarm'
    );
    const awaitingParts = engine.management.maintenanceTickets.some(
      (t) => t.machineId === mId && (t.stage === 'awaiting_parts' || t.stage === 'awaiting_qualification')
    );

    // Cone de segurança e caixa de ferramentas física junto à estação quando em reparo ou desgaste elevado
    if (hasOpenTicket || m.status === 'MAINTENANCE' || m.wear >= 60 || m.spontaneousFault) {
      drawShadowEllipse(ctx, cam, spot.x, spot.y, 0.24, 0.14, 0.28);
      drawIsoBox(ctx, cam, spot.x - 0.12, spot.y - 0.08, 0, 0.24, 0.16, 0.12, {
        top: awaitingParts ? '#f59e0b' : '#dc2626',
        right: '#991b1b',
        left: '#7f1d1d',
      });
      if (awaitingParts || m.spontaneousFault) {
        const pulse = 0.55 + Math.sin(realTimeSec * 4.5) * 0.4;
        const conePt = worldToScreen(cam, spot.x + 0.18, spot.y + 0.08, 0.28);
        ctx.save();
        ctx.fillStyle = `rgba(245, 158, 11, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(conePt.x, conePt.y, 3.2 * cam.zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Marcador físico de amostra/QA quando inspetor está atuando na linha
    const activeQAOnLine = engine.management.employees.some(
      (emp) =>
        emp.active &&
        emp.role === 'quality' &&
        emp.shift === engine.management.activeShift &&
        emp.qaState?.targetArea === mId &&
        (emp.qaState.phase === 'walking' ||
          emp.qaState.phase === 'inspecting' ||
          emp.qaState.phase === 'collecting_sample')
    );
    if (activeQAOnLine) {
      const qx = spot.x + 1.15;
      const qy = spot.y + 0.22;
      const pulse = 0.5 + Math.sin(realTimeSec * 3.4) * 0.25;
      const pt = worldToScreen(cam, qx, qy, 0.02);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, 12 * cam.zoom, 6.5 * cam.zoom, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawShiftAtmosphereOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  engine: SimulationEngine
): void {
  const shiftPhase = getShiftRoutinePhase(
    engine.clock.elapsedMin,
    engine.management.activeShift,
    engine.management.shiftCount
  );
  let tint: string | null = null;
  if (engine.management.activeShift >= 2) {
    tint = 'rgba(15, 23, 42, 0.075)';
  } else if (shiftPhase.id === 'shift_start') {
    tint = 'rgba(147, 197, 253, 0.032)';
  } else if (shiftPhase.id === 'shift_handover' || shiftPhase.id === 'closing') {
    tint = 'rgba(245, 158, 11, 0.042)';
  }
  if (!tint) return;
  ctx.save();
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

