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
  getOperationalBays,
  getOperationalHalls,
  getStarterBay,
  STARTER_BAY_ID,
  getWingOriginX,
  isSlotOccupied,
  MAX_EXPANSION_LEVEL,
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
import { IsoCamera, viewDepth, worldToScreen } from './isoMath';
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
  renderWorkshopEnvironment,
  SecondaryRenderHelpers,
} from './secondaryEnvironments';
import {
  getFloorMigrationState,
  getObserveVisualSignals,
  getPortalVisualState,
  PortalVisualState,
} from '../components/progressionFlags';

export type ExpansionPlotDirection = 'east' | 'north' | 'west';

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
  | { kind: 'portal'; portalId: string; targetEnv: FactoryEnvironmentId }
  | { kind: 'expansion_plot'; direction?: ExpansionPlotDirection };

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
  direction?: ExpansionPlotDirection;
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
    | 'direction'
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
    case 'expansion_plot':
      return `expansion_plot:${entity.direction ?? 'east'}`;
    default:
      return entity.kind;
  }
}

export type CanvasHighlightTarget =
  | 'press'
  | 'assembly'
  | 'packaging'
  | 'all_machines'
  | 'employees'
  | 'dock'
  | 'hud_budget_order'
  | null;

export interface RenderContextState {
  selectedEntity: SelectedEntity | null;
  hoveredEntityKey: string | null;
  observingMachineId: MachineId | null;
  activeEnvironment?: FactoryEnvironmentId;
  isTitleScreen: boolean;
  realTimeSec: number;
  uiTalkBubbles?: Partial<
    Record<MachineId, { text: string; createdAtMin: number; expiresAtMin: number }>
  >;
  showExpansionLots?: boolean;
  highlightedTarget?: CanvasHighlightTarget;
}

interface PendingSpeechBubble {
  wx: number;
  wy: number;
  wz: number;
  bubble: EmployeeBubble;
}

let cachedBgWidth = 0;
let cachedBgHeight = 0;
let cachedBgEnv: 'factory' | 'secondary' | null = null;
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
  const activeEnv = uiState.activeEnvironment ?? 'factory';
  const bgEnv: 'factory' | 'secondary' =
    activeEnv === 'factory' ? 'factory' : 'secondary';
  if (
    !cachedBgGradient ||
    cachedBgWidth !== width ||
    cachedBgHeight !== height ||
    cachedBgEnv !== bgEnv
  ) {
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.44,
      40,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.92
    );
    if (bgEnv === 'factory') {
      bg.addColorStop(0, '#d4e6cf');
      bg.addColorStop(0.55, '#bfd7b9');
      bg.addColorStop(1, '#a1c29f');
    } else {
      bg.addColorStop(0, '#e6eef4');
      bg.addColorStop(0.58, '#d2dfe9');
      bg.addColorStop(1, '#b9ccdc');
    }
    cachedBgGradient = bg;
    cachedBgWidth = width;
    cachedBgHeight = height;
    cachedBgEnv = bgEnv;
  }
  ctx.fillStyle = cachedBgGradient;
  ctx.fillRect(0, 0, width, height);

  const pendingBubbles: PendingSpeechBubble[] = [];

  if (
    activeEnv === 'warehouse' ||
    activeEnv === 'dispatch' ||
    activeEnv === 'workshop' ||
    activeEnv === 'support'
  ) {
    const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;
    const secondaryPortalSnapshot = {
      management: engine.management,
      machines: engine.machines,
      orders: engine.orders,
      elapsedMin: engine.clock.elapsedMin,
    };
    const secondaryHelpers: SecondaryRenderHelpers = {
      drawEmployee: (c, cm, emp, x, y, nowMin, eng) =>
        drawManagementEmployee(c, cm, emp, x, y, nowMin, uiState, eng, pendingBubbles),
      drawPortal: (c, cm, portal, hoveredKey, rTime) =>
        drawEnvironmentPortal(
          c,
          cm,
          portal,
          hoveredKey,
          rTime,
          getPortalVisualState(secondaryPortalSnapshot, portal.targetEnv)
        ),
      drawBadge: (c, cm, wx, wy, wz, text, bg, fg) =>
        drawCompactCanvasBadge(c, cm, wx, wy, wz, text, bg, fg),
      computeBounds: (cm, x0, y0, x1, y1, zMax) =>
        computeWorldBounds(cm, x0, y0, x1, y1, zMax),
      getProductPalette: (prodId, defective) => getProductPalette(prodId, defective),
    };
    const secState = {
      selectedEntityKey: getEntityKey(uiState.selectedEntity),
      hoveredEntityKey: uiState.hoveredEntityKey,
      realTimeSec: uiState.realTimeSec,
      isTitleScreen: uiState.isTitleScreen,
    };
    const secondaryTargets =
      activeEnv === 'warehouse'
        ? renderWarehouseEnvironment(ctx, cam, engine, secState, secondaryHelpers)
        : activeEnv === 'dispatch'
          ? renderDispatchEnvironment(ctx, cam, engine, secState, secondaryHelpers)
          : activeEnv === 'workshop'
            ? renderWorkshopEnvironment(ctx, cam, engine, secState, secondaryHelpers)
            : renderSupportEnvironment(ctx, cam, engine, secState, secondaryHelpers);
    if (!uiState.isTitleScreen) {
      for (const b of pendingBubbles) {
        drawSpeechBubble(ctx, cam, b.wx, b.wy, b.wz, b.bubble, absNow);
      }
    }
    return secondaryTargets as PickTarget[];
  }

  const expansionLevel = engine.management.expansionLevel;
  const totalWidth = getCampusWidth(expansionLevel);
  const allHalls = getAllModularHalls(engine.management.facilities);
  const operationalHalls = allHalls.filter((h) => h.operational);
  const floorMigration = getFloorMigrationState(engine.management);
  const portalSnapshotLike = {
    management: engine.management,
    machines: engine.machines,
    orders: engine.orders,
    elapsedMin: engine.clock.elapsedMin,
  };

  // Painter's sort por profundidade (wx + wy crescente)
  const drawables: Array<{ depth: number; pos?: [number, number]; draw: () => void }> = [];
  const pickTargets: PickTarget[] = [];

  // 0. Bairro urbano-industrial vivo ao redor da fábrica (avenidas, vizinhança, áreas verdes, cidade)
  drawSurroundingCityDistrict(ctx, cam, totalWidth, uiState.realTimeSec);

  // 1. Terrenos de expansão multi-direcionais (Leste, Norte e Oeste) visíveis ao redor da planta
  drawMultiDirectionalExpansionLots(ctx, cam, engine, uiState, totalWidth, pickTargets);

  // 1b. Laje industrial escalável, canteiro de obras e avenida frontal
  drawDioramaBaseSlab(ctx, cam, engine, allHalls, uiState.realTimeSec);

  // 2. Paredes cutaway industriais extensíveis + iluminação natural + infra industrial
  const runningCount = Object.values(engine.machines).filter((m) => m.status === 'RUNNING').length;
  const nearWallSegments = drawCutawayWallsAndSunbeams(
    ctx,
    cam,
    expansionLevel,
    totalWidth,
    uiState.realTimeSec,
    runningCount
  );
  for (const seg of nearWallSegments) drawables.push(seg);

  // 3. Marcações de setores, corredores, estoque MP, oficina de manutenção e expedição
  drawSectorFloorMarkings(ctx, cam, engine, uiState, totalWidth);

  // 4. Galpões modulares produtivos (piso técnico, paredes traseiras, grade interativa 4x2 e ponte rolante)
  for (const hall of [getStarterBay(), ...operationalHalls]) {
    drawModularHallFloorAndSlots(
      ctx,
      cam,
      hall,
      engine,
      uiState,
      pickTargets
    );
  }

  // Bancada fixa da Oficina de Manutenção permanece no chão só enquanto a Oficina não migrou
  if (!floorMigration.workshopMigrated) {
    drawables.push({
      depth: 11.1,
      pos: [10.9, 1.3],
      draw: () => drawMaintenanceWorkshopProps(ctx, cam, engine),
    });
  }

  if (!floorMigration.warehouseMigrated) {
    drawables.push({
      depth: 2.35,
      pos: [0.6, 1.3],
      draw: () => {
        drawWarehouseBackRacks(ctx, cam, engine);
      },
    });
  }

  drawables.push({
    depth: 5.05,
    pos: [1.5, 3.4],
    draw: () => {
      const box = drawRawStockPallet(ctx, cam, engine, uiState, floorMigration.warehouseMigrated);
      pickTargets.push({ kind: 'raw_stock', bounds: box });
    },
  });

  drawables.push({
    depth: 5.6,
    pos: [2.8, 2.9],
    draw: () => {
      const box = drawPressMachine(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'machine', machineId: 'press', bounds: box });
    },
  });

  drawables.push({
    depth: 8.05,
    pos: [4.8, 2.8],
    draw: () => drawConveyorBelt1(ctx, cam, engine, uiState),
  });

  drawables.push({
    depth: 10.2,
    pos: [5.95, 4.4],
    draw: () => drawScrapBin(ctx, cam, engine.scrappedAtAssembly),
  });

  drawables.push({
    depth: 10.6,
    pos: [7.2, 3.0],
    draw: () => {
      const box = drawAssemblyMachine(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'machine', machineId: 'assembly', bounds: box });
    },
  });

  drawables.push({
    depth: 13.0,
    pos: [8.0, 5.0],
    draw: () => drawConveyorBelt2(ctx, cam, engine, uiState),
  });

  drawables.push({
    depth: 15.25,
    pos: [7.85, 7.3],
    draw: () => {
      const box = drawPackagingMachine(ctx, cam, engine, uiState);
      pickTargets.push({
        kind: 'machine',
        machineId: 'packaging',
        bounds: box,
      });
    },
  });

  if (!floorMigration.dispatchMigrated) {
    drawables.push({
      depth: 17.55,
      pos: [10.45, 7.4],
      draw: () => {
        const box = drawDispatchPallet(ctx, cam, engine, uiState);
        pickTargets.push({ kind: 'dispatch_stock', bounds: box });
      },
    });
  }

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
    pos: [forkliftPos.x, forkliftPos.y],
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
    pos: [10.5, 10.8],
    draw: () => {
      const box = drawDeliveryVehicle(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'vehicle', bounds: box });
    },
  });

  // Portas e acessos físicos para Almoxarifado, Expedição e Setores Administrativos/Apoio
  if (!uiState.isTitleScreen) {
    ENVIRONMENT_PORTALS.filter((p) => p.sourceEnv === 'factory').forEach((portal) => {
      const portalState = getPortalVisualState(portalSnapshotLike, portal.targetEnv);
      drawables.push({
        depth:
          portal.orientation === 'south_arch'
            ? 95 + portal.x + portal.y
            : portal.x + portal.y + portal.d + 0.6,
        pos: [portal.x + portal.w * 0.5, portal.y + portal.d * 0.5],
        draw: () => {
          const box = drawEnvironmentPortal(
            ctx,
            cam,
            portal,
            uiState.hoveredEntityKey,
            uiState.realTimeSec,
            portalState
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
      pos: [placement.x + placement.w * 0.5, placement.y + placement.d * 0.5],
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
  const opHallIds = new Set([STARTER_BAY_ID, ...operationalHalls.map((h) => h.id)]);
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
      pos: [rect.x + rect.w * 0.5, rect.y + rect.d * 0.5],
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
          pos: [spot.x, spot.y],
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
      pos: [posX, posY],
      draw: () => {
        const bounds = drawManagementEmployee(
          ctx,
          cam,
          employee,
          posX,
          posY,
          absNow,
          uiState,
          engine,
          pendingBubbles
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
      pos: [w.x, w.y],
      draw: () => {
        const box = drawWorker(
          ctx,
          cam,
          displayWorker,
          assignedEmployee,
          absNow,
          engine,
          uiState,
          pendingBubbles
        );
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

  // Elementos urbanos frontais (faixa externa da avenida com carros circulando, estacionamento e bairro sul)
  drawables.push({
    depth: 225,
    pos: [totalWidth * 0.5, 14],
    draw: () => drawForegroundCityProps(ctx, cam, totalWidth, uiState.realTimeSec),
  });

  // Com a câmera rotacionada, a ordem de pintor é recalculada a partir da posição de mundo
  // de cada item (os valores legados de `depth` só valem para a orientação original).
  const camRotated = (cam.rot ?? 0) !== 0;
  if (camRotated) {
    for (const d of drawables) {
      if (d.pos) d.depth = viewDepth(cam, d.pos[0], d.pos[1]);
    }
  }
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
  }

  // Balões de fala engraçados em passe superior para nunca serem cortados por máquinas ou paredes
  if (!uiState.isTitleScreen) {
    if (uiState.uiTalkBubbles) {
      (['press', 'assembly', 'packaging'] as MachineId[]).forEach((mId) => {
        const uiBubble = uiState.uiTalkBubbles?.[mId];
        if (!uiBubble || absNow >= uiBubble.expiresAtMin) return;
        const hasStaffOnStation = engine.management.employees.some(
          (e) =>
            e.active &&
            !e.onDayOff &&
            e.shift === engine.management.activeShift &&
            e.assignedMachineId === mId
        );
        if (!hasStaffOnStation) {
          const spot = STATION_COORDS[mId];
          pendingBubbles.push({
            wx: spot.x,
            wy: spot.y,
            wz: 1.9,
            bubble: {
              text: uiBubble.text,
              kind: 'alert',
              unreliable: false,
              createdAtMin: uiBubble.createdAtMin,
              expiresAtMin: uiBubble.expiresAtMin,
            },
          });
        }
      });
    }
    for (let i = 0; i < pendingBubbles.length; i++) {
      const b = pendingBubbles[i];
      drawSpeechBubble(ctx, cam, b.wx, b.wy, b.wz, b.bubble, absNow);
    }
    drawShiftAtmosphereOverlay(ctx, width, height, engine);
  }

  // Retícula discreta de observação
  if (uiState.observingMachineId && !uiState.isTitleScreen) {
    drawObservationReticle(ctx, cam, uiState.observingMachineId, uiState.realTimeSec);
  }

  // Indicação visual discreta do objeto relacionado à etapa atual do tutorial
  if (uiState.highlightedTarget && !uiState.isTitleScreen) {
    drawTutorialTargetHighlights(ctx, cam, engine, uiState.highlightedTarget, uiState.realTimeSec);
  }

  return pickTargets;
}

function drawStylizedTree(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  scale = 1
): void {
  drawShadowEllipse(ctx, cam, wx, wy, 0.9 * scale, 0.9 * scale, 0.16);
  drawIsoCylinder(ctx, cam, wx, wy, 0, 0.13 * scale, 0.56 * scale, '#8b5e3c', '#6e472b');
  drawIsoBox(
    ctx,
    cam,
    wx - 0.34 * scale,
    wy - 0.34 * scale,
    0.48 * scale,
    0.68 * scale,
    0.68 * scale,
    0.58 * scale,
    { top: '#65b56c', right: '#4f9a56', left: '#3e8045' }
  );
  drawIsoBox(
    ctx,
    cam,
    wx - 0.22 * scale,
    wy - 0.22 * scale,
    0.96 * scale,
    0.44 * scale,
    0.44 * scale,
    0.4 * scale,
    { top: '#79c97f', right: '#5ead65', left: '#4a9151' }
  );
}

function drawStreetlight(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number
): void {
  drawIsoCylinder(ctx, cam, wx, wy, 0, 0.05, 1.55, '#94a3b8', '#64748b');
  drawIsoBox(ctx, cam, wx - 0.05, wy - 0.05, 1.54, 0.28, 0.1, 0.07, {
    top: '#fef08a',
    right: '#cbd5e1',
    left: '#94a3b8',
  });
}

function drawCityCar(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  cx: number,
  cy: number,
  headingAngle: number,
  palette: { top: string; right: string; left: string },
  isVan = false
): void {
  drawShadowEllipse(ctx, cam, cx, cy, isVan ? 1.55 : 1.32, 0.8, 0.2);
  const bodyH = isVan ? 0.58 : 0.34;
  drawOrientedIsoBox(ctx, cam, cx, cy, 0.08, isVan ? 1.48 : 1.24, 0.66, bodyH, headingAngle, palette);
  if (!isVan) {
    const cabinH = 0.26;
    const cos = Math.cos(headingAngle);
    const sin = Math.sin(headingAngle);
    drawOrientedIsoBox(
      ctx,
      cam,
      cx - cos * 0.08,
      cy - sin * 0.08,
      0.08 + bodyH,
      0.66,
      0.56,
      cabinH,
      headingAngle,
      { top: palette.top, right: '#bae6fd', left: '#93c5fd' }
    );
  } else {
    const cos = Math.cos(headingAngle);
    const sin = Math.sin(headingAngle);
    drawOrientedIsoBox(
      ctx,
      cam,
      cx + cos * 0.45,
      cy + sin * 0.45,
      0.28,
      0.38,
      0.56,
      0.34,
      headingAngle,
      { top: '#bae6fd', right: '#7dd3fc', left: '#60a5fa' }
    );
  }
}

function drawCityBuilding(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  w: number,
  d: number,
  h: number,
  wallPalette: { top: string; right: string; left: string },
  accentRoof = '#94a3b8'
): void {
  drawShadowEllipse(ctx, cam, wx + w * 0.5 + 0.3, wy + d * 0.5 + 0.3, w * 1.15, d * 1.15, 0.14);
  drawIsoBox(ctx, cam, wx, wy, 0, w, d, h, wallPalette);
  // Cornija / teto técnico
  drawIsoBox(ctx, cam, wx - 0.06, wy - 0.06, h, w + 0.12, d + 0.12, 0.12, {
    top: accentRoof,
    right: '#64748b',
    left: '#475569',
  });
  // Faixas horizontais de janelas
  const floors = Math.max(1, Math.floor(h / 1.1));
  for (let f = 0; f < floors; f++) {
    const fz = 0.48 + f * 0.95;
    if (fz + 0.38 >= h) break;
    drawIsoBox(ctx, cam, wx + 0.25, wy + d - 0.02, fz, Math.max(0.5, w - 0.5), 0.04, 0.36, {
      top: '#bae6fd',
      right: '#7dd3fc',
      left: '#60a5fa',
    });
    drawIsoBox(ctx, cam, wx + w - 0.02, wy + 0.25, fz, 0.04, Math.max(0.5, d - 0.5), 0.36, {
      top: '#bae6fd',
      right: '#7dd3fc',
      left: '#60a5fa',
    });
  }
  // Unidade HVAC no terraço
  drawIsoBox(ctx, cam, wx + w * 0.3, wy + d * 0.35, h + 0.12, 0.65, 0.52, 0.28, {
    top: '#cbd5e1',
    right: '#94a3b8',
    left: '#64748b',
  });
}

function drawSurroundingCityDistrict(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  totalWidth: number,
  realTimeSec: number
): void {
  const minX = -20;
  const maxX = totalWidth + 24;
  const spanX = maxX - minX;
  const minY = -15;
  const maxY = 23;
  const spanY = maxY - minY;

  // Gramado base ensolarado do distrito urbano-industrial
  drawIsoFloorRect(ctx, cam, minX, minY, spanX, spanY, -0.52, '#91c47f');

  // Quadras ajardinadas com contraste sutil
  drawIsoFloorRect(ctx, cam, -18, -14.2, spanX - 4, 5.2, -0.505, '#84b972');
  drawIsoFloorRect(ctx, cam, -8.5, -8.2, totalWidth + 19.2, 18.2, -0.505, '#a2cf91');

  // Calçadas claras contornando o lote principal e quarteirões vizinhos
  drawIsoFloorRect(ctx, cam, -8.4, 9.72, totalWidth + 19.0, 0.34, -0.46, '#dce3eb');
  drawIsoFloorRect(ctx, cam, -8.4, 13.38, totalWidth + 19.0, 0.42, -0.46, '#dce3eb');

  // Avenidas asfaltadas claras cercando o bairro
  const roadColors = { top: '#586475', right: '#424d5c', left: '#343e4c' };
  // Avenida frontal larga em pista dupla (y = 10.0 .. 13.4)
  drawIsoBox(ctx, cam, minX, 10.0, -0.48, spanX, 3.4, 0.41, roadColors);
  // Anel viário norte (y = -11.4 .. -8.6)
  drawIsoFloorRect(ctx, cam, minX, -11.4, spanX, 2.8, -0.48, '#586475');
  // Avenida transversal oeste (x = -11.6 .. -8.6)
  drawIsoFloorRect(ctx, cam, -11.6, minY, 3.0, spanY, -0.48, '#586475');
  // Avenida transversal leste (x = totalWidth + 10.6 .. totalWidth + 13.6)
  drawIsoFloorRect(ctx, cam, totalWidth + 10.6, minY, 3.0, spanY, -0.48, '#586475');

  // Faixas tracejadas amarelas e divisória central nas avenidas
  ctx.save();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.68)';
  ctx.lineWidth = Math.max(1.2, 1.6 * cam.zoom);
  ctx.setLineDash([10 * cam.zoom, 8 * cam.zoom]);
  [11.75, -10.0].forEach((ry) => {
    const a = worldToScreen(cam, minX + 1, ry, -0.06);
    const b = worldToScreen(cam, maxX - 1, ry, -0.06);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });
  [-10.1, totalWidth + 12.1].forEach((rx) => {
    const a = worldToScreen(cam, rx, minY + 1, -0.06);
    const b = worldToScreen(cam, rx, maxY - 1, -0.06);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });
  ctx.restore();

  // Faixa dupla divisória branca e faixa de pedestres na esquina oeste
  drawIsoFloorRect(ctx, cam, -7.8, 10.05, 0.72, 3.3, -0.058, 'rgba(248, 250, 252, 0.7)');
  drawIsoFloorRect(ctx, cam, -8.3, 10.05, 0.25, 3.3, -0.058, 'rgba(248, 250, 252, 0.55)');

  // Prédios da vizinhança e distrito comercial ao norte e oeste (atrás da fábrica)
  drawCityBuilding(ctx, cam, -17.5, -14.2, 4.6, 2.4, 3.4, {
    top: '#f8fafc',
    right: '#d8c3a5',
    left: '#b89f80',
  }, '#94a3b8');
  drawCityBuilding(ctx, cam, -17.5, -7.6, 4.8, 4.4, 2.8, {
    top: '#f1f5f9',
    right: '#c5d3e0',
    left: '#9db0c2',
  }, '#64748b');
  drawCityBuilding(ctx, cam, -17.2, -1.5, 4.5, 5.2, 2.2, {
    top: '#fef3c7',
    right: '#e0b679',
    left: '#b88f54',
  }, '#b45309');
  drawCityBuilding(ctx, cam, -16.8, 4.8, 4.2, 4.1, 3.1, {
    top: '#e0f2fe',
    right: '#8ab4d1',
    left: '#6893b2',
  }, '#0369a1');

  // Quadra norte (atrás da fábrica, além do anel viário)
  drawCityBuilding(ctx, cam, -6.5, -14.6, 5.2, 2.7, 3.6, {
    top: '#f8fafc',
    right: '#cfd9e3',
    left: '#a6b6c7',
  }, '#475569');
  drawCityBuilding(ctx, cam, 0.4, -14.8, 4.4, 2.8, 2.7, {
    top: '#ffe4e6',
    right: '#d48c70',
    left: '#ad684e',
  }, '#7f1d1d');
  drawCityBuilding(ctx, cam, 6.2, -14.5, 4.8, 2.6, 3.2, {
    top: '#ecfdf5',
    right: '#8fbba2',
    left: '#6b967d',
  }, '#065f46');
  drawCityBuilding(ctx, cam, 12.6, -14.6, 5.4, 2.8, 2.5, {
    top: '#e2e8f0',
    right: '#9db0c4',
    left: '#788ea3',
  }, '#334155');

  // Caixa d'água cilíndrica elevada no distrito norte-leste
  const wtX = totalWidth + 5.2;
  const wtY = -13.6;
  drawShadowEllipse(ctx, cam, wtX, wtY, 1.8, 1.8, 0.16);
  [
    [-0.45, -0.45],
    [0.45, -0.45],
    [-0.45, 0.45],
    [0.45, 0.45],
  ].forEach(([ox, oy]) => {
    drawIsoCylinder(ctx, cam, wtX + ox, wtY + oy, 0, 0.08, 2.2, '#94a3b8', '#64748b');
  });
  drawIsoCylinder(ctx, cam, wtX, wtY, 2.15, 0.92, 1.55, '#bae6fd', '#60a5fa');

  // Guarita de portaria ensolarada na entrada oeste da avenida
  drawIsoBox(ctx, cam, -0.65, 9.55, -0.04, 1.05, 0.72, 1.12, {
    top: '#f8fafc',
    right: '#cbd5e1',
    left: '#94a3b8',
  });
  drawIsoBox(ctx, cam, -0.75, 9.48, 1.08, 1.25, 0.88, 0.12, {
    top: '#f59e0b',
    right: '#d97706',
    left: '#b45309',
  });
  drawIsoBox(ctx, cam, -0.5, 10.22, 0.45, 0.7, 0.06, 0.42, {
    top: '#bae6fd',
    right: '#7dd3fc',
    left: '#60a5fa',
  });

  // Árvores e postes ao longo das avenidas norte e oeste
  [
    [-12.8, -12.6, 1.05],
    [-12.8, -4.5, 0.95],
    [-12.8, 3.2, 1.1],
    [-12.8, 8.6, 0.9],
    [-7.8, -7.8, 1.0],
    [-1.5, -7.9, 0.92],
    [4.5, -8.1, 1.04],
    [11.2, -8.0, 0.96],
    [totalWidth + 14.8, -6.5, 1.05],
    [totalWidth + 14.8, 1.8, 1.15],
    [totalWidth + 14.8, 8.2, 0.95],
  ].forEach(([tx, ty, sc]) => drawStylizedTree(ctx, cam, tx, ty, sc));

  // Carros circulando na avenida norte e transversal oeste (atrás da fábrica)
  const northCarX = (((realTimeSec * 2.1) % 38) - 18) * -1 + 2;
  drawCityCar(ctx, cam, northCarX, -10.5, Math.PI, {
    top: '#f87171',
    right: '#dc2626',
    left: '#991b1b',
  });
  const westCarY = ((realTimeSec * 1.85) % 32) - 13;
  drawCityCar(ctx, cam, -9.5, westCarY, Math.PI * 0.5, {
    top: '#60a5fa',
    right: '#2563eb',
    left: '#1d4ed8',
  });
}

function drawForegroundCityProps(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  totalWidth: number,
  realTimeSec: number
): void {
  // Estacionamento dos funcionários do outro lado da avenida (wy: 14.2 .. 18.2)
  drawIsoBox(ctx, cam, -5.8, 14.1, -0.44, 14.8, 4.1, 0.38, {
    top: '#64748b',
    right: '#475569',
    left: '#334155',
  });
  for (let i = 0; i < 8; i++) {
    const sx = -5.1 + i * 1.7;
    drawIsoFloorRect(ctx, cam, sx, 14.3, 0.09, 2.2, -0.05, 'rgba(248, 250, 252, 0.65)');
  }
  drawIsoText(ctx, cam, 1.6, 17.65, 'ESTACIONAMENTO', 'rgba(241, 245, 249, 0.72)', 7.6);

  const parkedPalettes = [
    { top: '#e2e8f0', right: '#cbd5e1', left: '#94a3b8' },
    { top: '#60a5fa', right: '#3b82f6', left: '#1d4ed8' },
    { top: '#fbbf24', right: '#d97706', left: '#b45309' },
    { top: '#34d399', right: '#059669', left: '#047857' },
    { top: '#f87171', right: '#dc2626', left: '#991b1b' },
    { top: '#a78bfa', right: '#7c3aed', left: '#5b21b6' },
  ];
  [0, 1, 3, 4, 6].forEach((slotIdx, idx) => {
    const px = -4.25 + slotIdx * 1.7;
    drawCityCar(ctx, cam, px, 15.35, -Math.PI * 0.5, parkedPalettes[idx % parkedPalettes.length]);
  });

  // Tráfego urbano animado passando na pista externa frontal (y = 12.55, sempre longe da doca y = 10.6)
  const loopSpan = totalWidth + 36;
  const trafficSpecs: Array<{
    offset: number;
    speed: number;
    palette: { top: string; right: string; left: string };
    van: boolean;
  }> = [
    { offset: 0, speed: 2.35, palette: { top: '#fbbf24', right: '#d97706', left: '#b45309' }, van: false },
    { offset: 14, speed: 2.35, palette: { top: '#f8fafc', right: '#cbd5e1', left: '#94a3b8' }, van: true },
    { offset: 29, speed: 2.35, palette: { top: '#34d399', right: '#059669', left: '#047857' }, van: false },
  ];
  trafficSpecs.forEach((car) => {
    const cx = ((realTimeSec * car.speed + car.offset) % loopSpan) - 16;
    drawCityCar(ctx, cam, cx, 12.55, 0, car.palette, car.van);
  });

  // Lojinhas / edifícios baixos e arborização na calçada sul
  drawCityBuilding(ctx, cam, 11.2, 14.3, 4.6, 3.2, 2.1, {
    top: '#fef3c7',
    right: '#eab36c',
    left: '#c28b46',
  }, '#b45309');
  drawCityBuilding(ctx, cam, totalWidth + 4.4, 14.3, 4.8, 3.4, 2.5, {
    top: '#e0f2fe',
    right: '#8ab4d1',
    left: '#648ea8',
  }, '#0284c7');

  [-6.8, -0.8, 6.2, 10.2, 16.5, totalWidth + 3.2, totalWidth + 10.1].forEach((sx) => {
    drawStreetlight(ctx, cam, sx, 13.55);
  });
  [
    [-7.2, 15.8, 1.05],
    [9.8, 15.2, 0.95],
    [16.8, 16.2, 1.1],
    [totalWidth + 14.5, 14.5, 1.05],
  ].forEach(([tx, ty, sc]) => drawStylizedTree(ctx, cam, tx, ty, sc));
}

function drawMultiDirectionalExpansionLots(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState,
  totalWidth: number,
  pickTargets: PickTarget[]
): void {
  if (uiState.isTitleScreen || uiState.showExpansionLots === false) return;
  const plots: Array<{
    direction: 'east' | 'north' | 'west';
    x: number;
    y: number;
    w: number;
    d: number;
    label: string;
    sublabel: string;
    accent: string;
    isWing: boolean;
  }> = [
    {
      direction: 'north',
      x: 0.45,
      y: -7.1,
      w: 11.0,
      d: 5.55,
      label: 'CONSTRUIR SETOR ↑',
      sublabel: 'SALAS DE APOIO',
      accent: '#0284c7',
      isWing: false,
    },
    {
      direction: 'west',
      x: -7.1,
      y: 0.6,
      w: 5.75,
      d: 8.6,
      label: '← CONSTRUIR SETOR',
      sublabel: 'APOIO / LOGÍSTICA',
      accent: '#059669',
      isWing: false,
    },
  ];

  if (
    engine.management.expansionLevel < MAX_EXPANSION_LEVEL &&
    engine.management.expansionRemainingMin <= 0
  ) {
    plots.push({
      direction: 'east',
      x: totalWidth + 0.65,
      y: 0.35,
      w: 8.4,
      d: 9.2,
      label: 'AMPLIAR ALA →',
      sublabel: `ALA ${engine.management.expansionLevel + 2} · FÁBRICA`,
      accent: '#d97706',
      isWing: true,
    });
  }

  for (const plot of plots) {
    const key = `expansion_plot:${plot.direction}`;
    const isHovered = uiState.hoveredEntityKey === key;

    // Platô terraplanado claro pronto para construção
    drawIsoBox(ctx, cam, plot.x, plot.y, -0.48, plot.w, plot.d, 0.44, {
      top: isHovered ? '#e5dec9' : '#dbd3be',
      right: '#b8ae97',
      left: '#9c927d',
      stroke: 'rgba(15, 23, 42, 0.08)',
    });
    drawIsoFloorRect(
      ctx,
      cam,
      plot.x + 0.22,
      plot.y + 0.22,
      plot.w - 0.44,
      plot.d - 0.44,
      -0.028,
      isHovered
        ? plot.isWing
          ? 'rgba(245, 158, 11, 0.18)'
          : 'rgba(2, 132, 199, 0.16)'
        : 'rgba(255, 255, 255, 0.18)',
      isHovered ? '#0f172a' : plot.accent,
      isHovered ? 2.2 : plot.isWing ? 1.85 : 1.35
    );

    if (plot.isWing) {
      // Marcação visual clara de ampliação industrial (setas de extensão + grade de galpão)
      for (let gx = 1.4; gx < plot.w - 1.2; gx += 2.2) {
        drawIsoFloorRect(
          ctx,
          cam,
          plot.x + gx,
          plot.y + 1.1,
          1.4,
          plot.d - 2.2,
          -0.024,
          'rgba(245, 158, 11, 0.07)',
          'rgba(217, 119, 6, 0.35)',
          1
        );
      }
      const arrowStart = worldToScreen(cam, plot.x + 1.1, plot.y + plot.d * 0.5, -0.02);
      const arrowEnd = worldToScreen(cam, plot.x + plot.w - 1.1, plot.y + plot.d * 0.5, -0.02);
      ctx.save();
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.45)';
      ctx.lineWidth = Math.max(2, 3 * cam.zoom);
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(arrowStart.x, arrowStart.y);
      ctx.lineTo(arrowEnd.x, arrowEnd.y);
      ctx.stroke();
      ctx.restore();
    } else {
      // Módulos tracejados indicando salas de setor
      drawIsoFloorRect(
        ctx,
        cam,
        plot.x + 0.75,
        plot.y + 0.75,
        plot.w - 1.5,
        plot.d - 1.5,
        -0.024,
        'rgba(15, 23, 42, 0.04)',
        'rgba(71, 85, 105, 0.3)',
        1
      );
    }

    // Balizadores nos 4 cantos do terreno
    [
      [plot.x + 0.28, plot.y + 0.28],
      [plot.x + plot.w - 0.28, plot.y + 0.28],
      [plot.x + 0.28, plot.y + plot.d - 0.28],
      [plot.x + plot.w - 0.28, plot.y + plot.d - 0.28],
    ].forEach(([bx, by]) => {
      drawIsoBox(ctx, cam, bx - 0.08, by - 0.08, -0.04, 0.16, 0.16, 0.32, {
        top: plot.isWing ? '#f59e0b' : '#38bdf8',
        right: plot.isWing ? '#d97706' : '#0284c7',
        left: plot.isWing ? '#b45309' : '#0369a1',
      });
    });

    drawIsoText(
      ctx,
      cam,
      plot.x + plot.w * 0.5,
      plot.y + plot.d * 0.46,
      plot.label,
      isHovered ? '#0f172a' : plot.accent,
      9.2
    );
    drawIsoText(
      ctx,
      cam,
      plot.x + plot.w * 0.5,
      plot.y + plot.d * 0.62,
      plot.sublabel,
      'rgba(51, 65, 85, 0.78)',
      6.8
    );

    // Placa física clicável do lote
    const signX = plot.x + plot.w * 0.5;
    const signY = plot.y + plot.d - 0.55;
    drawIsoCylinder(ctx, cam, signX, signY, -0.04, 0.05, 0.68, '#64748b', '#475569');
    const platePos = worldToScreen(cam, signX, signY, 0.92);
    drawLabelPlate(
      ctx,
      cam,
      platePos.x,
      platePos.y,
      plot.label,
      plot.accent,
      isHovered ? '#0f172a' : plot.accent,
      isHovered,
      '#0f172a'
    );

    pickTargets.push({
      kind: 'expansion_plot',
      direction: plot.direction,
      bounds: computeWorldBounds(
        cam,
        plot.x + 0.1,
        plot.y + 0.1,
        plot.x + plot.w - 0.1,
        plot.y + plot.d - 0.1,
        1.1
      ),
    });
  }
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

  // Sombra suave da laje principal sobre o pátio
  const s0 = worldToScreen(cam, 0.15, 0.15, -0.49);
  const s1 = worldToScreen(cam, totalWidth + 0.25, 0.15, -0.49);
  const s2 = worldToScreen(cam, totalWidth + 0.25, 10.15, -0.49);
  const s3 = worldToScreen(cam, 0.15, 10.15, -0.49);
  fillPolygon(ctx, [s0, s1, s2, s3], 'rgba(15, 23, 42, 0.14)');

  // Laje principal em concreto industrial claro e limpo (0..12, 0..10)
  drawIsoBox(ctx, cam, 0, 0, -0.48, 12, 10, 0.48, {
    top: '#cfd7e0',
    right: '#9aa8b8',
    left: '#7d8c9e',
    stroke: 'rgba(15, 23, 42, 0.08)',
  });

  // Grade sutil de juntas de dilatação do piso principal
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.085)';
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
      top: wing % 2 === 1 ? '#d5dde6' : '#cbd5e1',
      right: '#9aa8b8',
      left: '#7d8c9e',
      stroke: 'rgba(15,23,42,0.08)',
    });

    // Juntas de concreto do terreno expandido
    ctx.strokeStyle = 'rgba(30,41,59,0.07)';
    for (let gx = 1.5; gx < EXPANSION_WING_WIDTH; gx += 1.9) {
      const a = worldToScreen(cam, wx + gx, 0, 0.004);
      const b = worldToScreen(cam, wx + gx, 10, 0.004);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Se ainda não há galpão construído nesta ala, mostra terreno terraplanado aguardando galpão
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
        'rgba(100, 116, 139, 0.1)',
        'rgba(71, 85, 105, 0.42)',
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
          top: '#f59e0b',
          right: '#d97706',
          left: '#b45309',
        });
      });
      drawIsoText(
        ctx,
        cam,
        hb.x + hb.w * 0.5,
        hb.y + hb.d * 0.5 - 0.18,
        `TERRENO PRODUTIVO · ALA ${wing + 1}`,
        'rgba(30, 41, 59, 0.78)',
        8.5
      );
      drawIsoText(
        ctx,
        cam,
        hb.x + hb.w * 0.5,
        hb.y + hb.d * 0.5 + 0.35,
        'CONSTRUA UM GALPÃO NA ABA PLANTA',
        'rgba(180, 83, 9, 0.85)',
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
      'rgba(100, 116, 139, 0.12)',
      'rgba(71, 85, 105, 0.28)',
      1
    );
    drawIsoText(
      ctx,
      cam,
      wx + EXPANSION_WING_WIDTH * 0.5,
      7.85,
      `PÁTIO DE MANOBRA · ALA ${wing + 1}`,
      'rgba(51, 65, 85, 0.65)',
      6.6
    );
  }

  // Canteiro de obras arquitetônico animado enquanto uma expansão de terreno está em andamento
  if (engine.management.expansionRemainingMin > 0) {
    const ex = getWingOriginX(expansionLevel + 1);
    const ew = EXPANSION_WING_WIDTH - 0.3;
    drawIsoBox(ctx, cam, ex, 0.15, -0.48, ew, 9.7, 0.4, {
      top: '#d6ccb8',
      right: '#b0a58f',
      left: '#8f8470',
      stroke: 'rgba(217, 119, 6, 0.4)',
    });
    drawIsoFloorRect(
      ctx,
      cam,
      ex + 0.25,
      0.4,
      ew - 0.5,
      9.2,
      -0.06,
      'rgba(245, 158, 11, 0.12)',
      'rgba(217, 119, 6, 0.68)',
      1.5
    );
    // Pilares metálicos e mureta em elevação no perímetro da nova ala
    const wallRise = 0.72 + Math.sin(realTimeSec * 1.1) * 0.04;
    drawIsoBox(ctx, cam, ex + 0.35, 0.45, -0.06, ew - 0.85, 0.18, wallRise, {
      top: '#cbd5e1',
      right: '#94a3b8',
      left: '#64748b',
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
      top: '#c97852',
      right: '#9e5737',
      left: '#783e24',
    });
    drawIsoBox(ctx, cam, ex + 0.25, 9.35, -0.06, ew - 0.5, 0.12, 0.55, {
      top: '#f59e0b',
      right: '#d97706',
      left: '#b45309',
    });

    const craneAngle = Math.sin(realTimeSec * 0.9) * 0.7;
    const cx = ex + EXPANSION_WING_WIDTH * 0.46;
    drawIsoBox(ctx, cam, cx, 4.4, -0.08, 0.55, 0.55, 2.75, {
      top: '#f59e0b',
      right: '#d97706',
      left: '#b45309',
    });
    const jibEndX = cx + 0.25 + Math.cos(craneAngle) * 3.0;
    const jibEndY = 4.65 + Math.sin(craneAngle) * 2.5;
    const jibTop = worldToScreen(cam, cx + 0.25, 4.65, 2.66);
    const jibTip = worldToScreen(cam, jibEndX, jibEndY, 2.72);
    ctx.save();
    ctx.strokeStyle = '#d97706';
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
      '#f59e0b',
      '#111722'
    );
  }

  // Baia demarcada de embarque do caminhão sobre a avenida clara
  drawIsoFloorRect(
    ctx,
    cam,
    9.25,
    10.08,
    2.55,
    1.12,
    -0.055,
    'rgba(245, 158, 11, 0.16)',
    'rgba(245, 158, 11, 0.65)',
    1.4
  );
}

interface WallSideSpec {
  id: 'N' | 'S' | 'W' | 'E';
  alongX: boolean;
  /** Origem (no eixo perpendicular) da caixa da parede */
  wallOff: number;
  /** Origem (no eixo perpendicular) de elementos aplicados na face interna */
  innerOff: number;
  length: number;
  midX: number;
  midY: number;
}

const WALL_FAR_H = 2.35;
const WALL_NEAR_H = 0.46;
const FACTORY_DEPTH_Y = 10;

function getWallSides(totalWidth: number): WallSideSpec[] {
  return [
    { id: 'N', alongX: true, wallOff: -0.22, innerOff: -0.04, length: totalWidth, midX: totalWidth * 0.5, midY: 0 },
    { id: 'S', alongX: true, wallOff: FACTORY_DEPTH_Y, innerOff: FACTORY_DEPTH_Y - 0.02, length: totalWidth, midX: totalWidth * 0.5, midY: FACTORY_DEPTH_Y },
    { id: 'W', alongX: false, wallOff: -0.22, innerOff: -0.04, length: FACTORY_DEPTH_Y, midX: 0, midY: FACTORY_DEPTH_Y * 0.5 },
    { id: 'E', alongX: false, wallOff: totalWidth, innerOff: totalWidth - 0.02, length: FACTORY_DEPTH_Y, midX: totalWidth, midY: FACTORY_DEPTH_Y * 0.5 },
  ];
}

function wallBox(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  side: WallSideSpec,
  along: number,
  off: number,
  z: number,
  len: number,
  thick: number,
  dz: number,
  colors: { top: string; right: string; left: string }
): void {
  if (side.alongX) drawIsoBox(ctx, cam, along, off, z, len, thick, dz, colors);
  else drawIsoBox(ctx, cam, off, along, z, thick, len, dz, colors);
}

/** Trecho de mureta baixa (lado próximo da câmera): mantém o interior totalmente visível. */
function drawNearWallSegment(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  side: WallSideSpec,
  from: number,
  to: number,
  striped: boolean
): void {
  wallBox(ctx, cam, side, from, side.wallOff, 0, to - from, 0.22, WALL_NEAR_H, {
    top: striped ? '#facc15' : '#e5ebf2',
    right: '#b9c6d4',
    left: '#ced8e4',
  });
  wallBox(ctx, cam, side, from, side.wallOff, 0, to - from, 0.22, 0.12, {
    top: '#64748b',
    right: '#475569',
    left: '#334155',
  });
}

/**
 * Envoltória arquitetônica em corte: os lados afastados da câmera sobem como paredes completas
 * (janelas, tubulação, exaustores) e os lados próximos viram mureta baixa, deixando todo o interior
 * visível em qualquer rotação. Retorna os trechos de mureta para entrarem na ordenação de profundidade.
 */
function drawCutawayWallsAndSunbeams(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  expansionLevel: number,
  totalWidth: number,
  realTimeSec: number,
  runningCount: number
): Array<{ depth: number; draw: () => void }> {
  const nearSegments: Array<{ depth: number; draw: () => void }> = [];
  const centerDepth = viewDepth(cam, totalWidth * 0.5, FACTORY_DEPTH_Y * 0.5);
  const sides = getWallSides(totalWidth);
  const farSides = new Set<string>();
  for (const side of sides) {
    if (viewDepth(cam, side.midX, side.midY) < centerDepth - 0.01) farSides.add(side.id);
  }

  const steel = { top: '#94a3b8', right: '#64748b', left: '#475569' };
  const glass = { top: '#bae6fd', right: '#7dd3fc', left: '#93c5fd' };

  for (const side of sides) {
    const far = farSides.has(side.id);
    if (!far) {
      // Mureta baixa em trechos curtos, com abertura logística na doca sul
      const step = 3;
      for (let from = 0; from < side.length - 0.001; from += step) {
        const to = Math.min(side.length, from + step);
        if (side.id === 'S' && from >= 9 && to <= 12) continue;
        const wx = side.alongX ? (from + to) * 0.5 : side.midX;
        const wy = side.alongX ? side.midY : (from + to) * 0.5;
        const striped = Math.round(from / step) % 2 === 0;
        nearSegments.push({
          depth: viewDepth(cam, wx, wy) + 0.4,
          draw: () => drawNearWallSegment(ctx, cam, side, from, to, striped),
        });
      }
      continue;
    }

    // Parede completa afastada da câmera
    wallBox(ctx, cam, side, 0, side.wallOff, 0, side.length, 0.22, WALL_FAR_H, {
      top: '#e5ebf2',
      right: '#c6d1de',
      left: '#a7b6c7',
    });
    wallBox(ctx, cam, side, 0, side.innerOff, 0, side.length, 0.05, 0.38, steel);
    // Tubulação industrial contínua
    wallBox(ctx, cam, side, 0.2, side.innerOff + (side.id === 'S' || side.id === 'E' ? -0.03 : 0.03), 0.96, Math.max(4, side.length - 0.4), 0.07, 0.08, steel);
    wallBox(ctx, cam, side, 0.2, side.innerOff + (side.id === 'S' || side.id === 'E' ? -0.03 : 0.03), 0.82, Math.max(4, side.length - 0.4), 0.06, 0.06, {
      top: '#38bdf8',
      right: '#0284c7',
      left: '#0369a1',
    });
    // Janelas clerestório
    const spacing = side.alongX ? 4.6 : 4.0;
    for (let at = 1.4; at + 2.2 < side.length; at += spacing) {
      wallBox(ctx, cam, side, at, side.innerOff, 1.32, 2.2, 0.06, 0.68, glass);
    }
    // Pilares estruturais
    const pillarStep = side.alongX ? 4.8 : 5;
    for (let at = 0; at < side.length - 0.2; at += pillarStep) {
      wallBox(ctx, cam, side, at, side.wallOff, 0, 0.26, 0.26, 2.48, steel);
    }
    // Exaustores giratórios (apenas nas paredes longas)
    if (side.alongX) {
      const fanSpeed = 2.4 + runningCount * 1.8;
      [0.75, 4.95, 9.2].forEach((fx, idx) => {
        if (fx + 0.6 > side.length) return;
        wallBox(ctx, cam, side, fx, side.innerOff, 1.44, 0.56, 0.08, 0.56, {
          top: '#64748b',
          right: '#475569',
          left: '#334155',
        });
        const center = side.id === 'N'
          ? worldToScreen(cam, fx + 0.28, 0.02, 1.72)
          : worldToScreen(cam, fx + 0.28, FACTORY_DEPTH_Y - 0.02, 1.72);
        const angle = realTimeSec * fanSpeed + idx * 1.1;
        const r = 7 * cam.zoom;
        ctx.save();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = Math.max(1.2, 1.8 * cam.zoom);
        for (let bl = 0; bl < 3; bl++) {
          const ang = angle + (bl * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.moveTo(center.x, center.y);
          ctx.lineTo(center.x + Math.cos(ang) * r, center.y + Math.sin(ang) * r * 0.72);
          ctx.stroke();
        }
        ctx.restore();
      });
    }
  }

  // Colunas de canto sempre visíveis (definem o volume do galpão aberto)
  [
    [-0.22, -0.22],
    [totalWidth - 0.04, -0.22],
    [-0.22, FACTORY_DEPTH_Y - 0.04],
    [totalWidth - 0.04, FACTORY_DEPTH_Y - 0.04],
  ].forEach(([cx, cy]) => {
    nearSegments.push({
      depth: viewDepth(cam, cx + 0.13, cy + 0.13) + 0.5,
      draw: () => drawIsoBox(ctx, cam, cx, cy, 0, 0.26, 0.26, 2.2, steel),
    });
  });

  // Extintores e luminárias junto às colunas principais
  [0.18, 5.28, 9.88].forEach((ex) => {
    if (!farSides.has('N')) return;
    drawIsoCylinder(ctx, cam, ex, 0.14, 0.42, 0.085, 0.34, '#ef4444', '#b91c1c');
    drawIsoBox(ctx, cam, ex - 0.04, 0.04, 0.94, 0.18, 0.04, 0.16, {
      top: '#facc15',
      right: '#eab308',
      left: '#ca8a04',
    });
  });

  // Feixes suaves de luz natural
  drawIsoFloorRect(ctx, cam, 0.1, 1.5, 2.4, 2.8, 0.006, 'rgba(254, 243, 199, 0.12)');
  drawIsoFloorRect(ctx, cam, 5.8, 0.4, 3.2, 2.2, 0.006, 'rgba(254, 243, 199, 0.11)');
  void expansionLevel;
  return nearSegments;
}

function drawSectorFloorMarkings(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState,
  totalWidth: number
): void {
  // Corredores livres de obstáculos alinhados ao grafo de circulação
  // Corredor central Oeste (entre Almoxarifado/Prensa/Embalagem e corredor Leste, sem cruzar belt2)
  drawIsoFloorRect(
    ctx,
    cam,
    0.15,
    5.15,
    6.9,
    0.64,
    0.006,
    'rgba(71, 85, 105, 0.16)',
    'rgba(217, 119, 6, 0.62)',
    1.2
  );
  // Corredor Norte (liga Almoxarifado, Prensa, Montagem e Manutenção acima das esteiras)
  drawIsoFloorRect(
    ctx,
    cam,
    1.75,
    1.0,
    8.1,
    0.48,
    0.006,
    'rgba(71, 85, 105, 0.12)',
    'rgba(100, 116, 139, 0.42)',
    1.0
  );
  // Corredor Sul (liga Embalagem, Expedição e corredor transversal da Ala 1)
  drawIsoFloorRect(
    ctx,
    cam,
    1.75,
    8.78,
    7.5,
    0.57,
    0.006,
    'rgba(71, 85, 105, 0.13)',
    'rgba(100, 116, 139, 0.45)',
    1.0
  );
  // Corredor Leste (liga corredor Norte, Manutenção, Montagem Leste, Embalagem Leste e Expedição)
  drawIsoFloorRect(
    ctx,
    cam,
    9.15,
    1.0,
    0.6,
    8.35,
    0.006,
    'rgba(71, 85, 105, 0.14)',
    'rgba(217, 119, 6, 0.5)',
    1.1
  );
  // Extensão do corredor principal para galpões de expansão leste
  if (totalWidth > 12.2) {
    drawIsoFloorRect(
      ctx,
      cam,
      9.75,
      5.15,
      totalWidth - 9.9,
      0.64,
      0.006,
      'rgba(71, 85, 105, 0.16)',
      'rgba(217, 119, 6, 0.58)',
      1.2
    );
  }
  // Faixas de travessia de pedestres no corredor principal
  for (let cx = 4.65; cx < totalWidth - 1.5; cx += 6.2) {
    if (cx > 6.75 && cx < 9.25) continue;
    for (let s = 0; s < 3; s++) {
      drawIsoFloorRect(
        ctx,
        cam,
        cx + 0.08,
        5.22 + s * 0.18,
        0.48,
        0.09,
        0.009,
        'rgba(255, 255, 255, 0.55)'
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
    'rgba(71, 85, 105, 0.14)',
    'rgba(100, 116, 139, 0.42)',
    1
  );

  const floorMigration = getFloorMigrationState(engine.management);

  // Área física do Almoxarifado (Noroeste) migra para sala dedicada ao crescer
  const rawSelected = uiState.selectedEntity?.kind === 'raw_stock';
  const rawHovered = uiState.hoveredEntityKey === 'raw_stock';
  const whCongested = Boolean(engine.management.warehouse?.aisleCongested);
  if (!floorMigration.warehouseMigrated) {
    drawIsoFloorRect(
      ctx,
      cam,
      0.16,
      0.32,
      1.58,
      4.72,
      0.008,
      rawSelected
        ? 'rgba(14, 165, 233, 0.16)'
        : whCongested
          ? 'rgba(245, 158, 11, 0.18)'
          : 'rgba(100, 116, 139, 0.11)',
      rawSelected
        ? '#0284c7'
        : rawHovered
          ? '#0f172a'
          : whCongested
            ? '#d97706'
            : 'rgba(71, 85, 105, 0.52)',
      rawSelected ? 2.2 : 1.25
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
      'rgba(14, 165, 233, 0.12)',
      'rgba(2, 132, 199, 0.45)',
      0.95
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
      'rgba(245, 158, 11, 0.14)',
      'rgba(217, 119, 6, 0.5)',
      0.95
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
      'rgba(71, 85, 105, 0.14)',
      'rgba(217, 119, 6, 0.42)',
      0.85
    );
    drawIsoText(
      ctx,
      cam,
      0.94,
      4.92,
      'ALMOXARIFADO',
      rawSelected ? '#0f172a' : '#334155',
      6.7
    );
  } else {
    // Chão livre com apenas ponto enxuto de alimentação da Prensa
    drawIsoFloorRect(
      ctx,
      cam,
      0.24,
      2.35,
      0.98,
      1.08,
      0.008,
      rawSelected ? 'rgba(14, 165, 233, 0.14)' : 'rgba(217, 119, 6, 0.08)',
      rawSelected ? '#0284c7' : rawHovered ? '#0f172a' : 'rgba(217, 119, 6, 0.48)',
      rawSelected ? 2 : 1.15
    );
  }

  // Área separada de Oficina de Manutenção (Nordeste da planta inicial) — migra para sala própria
  if (!floorMigration.workshopMigrated) {
    drawIsoFloorRect(
      ctx,
      cam,
      9.85,
      0.45,
      1.95,
      4.52,
      0.008,
      'rgba(245, 158, 11, 0.11)',
      'rgba(217, 119, 6, 0.62)',
      1.25
    );
    drawIsoText(
      ctx,
      cam,
      10.82,
      4.18,
      'MANUTENÇÃO',
      '#b45309',
      6.8
    );
  }

  // Setores produtivos da linha principal
  const sectors: Array<{
    id: MachineId;
    wx: number;
    wy: number;
    dx: number;
    dy: number;
    accent: string;
    labelColor: string;
    fill: string;
    label: string;
  }> = [
    {
      id: 'press',
      wx: 1.85,
      wy: 1.52,
      dx: 2.3,
      dy: 3.38,
      accent: 'rgba(217, 119, 6, 0.72)',
      labelColor: '#b45309',
      fill: 'rgba(245, 158, 11, 0.1)',
      label: '01 PRENSAGEM',
    },
    {
      id: 'assembly',
      wx: 5.5,
      wy: 1.52,
      dx: 3.6,
      dy: 3.38,
      accent: 'rgba(2, 132, 199, 0.68)',
      labelColor: '#0369a1',
      fill: 'rgba(14, 165, 233, 0.09)',
      label: '02 MONTAGEM',
    },
    {
      id: 'packaging',
      wx: 6.2,
      wy: 6.0,
      dx: 2.9,
      dy: 2.75,
      accent: 'rgba(5, 150, 105, 0.68)',
      labelColor: '#047857',
      fill: 'rgba(16, 185, 129, 0.09)',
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
      isSelected ? 'rgba(255, 255, 255, 0.35)' : s.fill,
      isSelected ? '#0f172a' : isHovered ? '#334155' : s.accent,
      isSelected ? 2.4 : isHovered ? 1.9 : 1.35
    );
    const labelWx = s.id === 'assembly' ? s.wx + s.dx - 0.85 : s.wx + s.dx * 0.5;
    const labelWy = s.wy + s.dy - 0.22;
    drawIsoText(
      ctx,
      cam,
      labelWx,
      labelWy,
      s.label,
      isSelected ? '#0f172a' : s.labelColor,
      8.5
    );
  }

  // Área separada de Expedição (Sudeste) — migra para sala de Expedição & Docas quando fábrica cresce
  if (!floorMigration.dispatchMigrated) {
    const dispatchSelected = uiState.selectedEntity?.kind === 'dispatch_stock';
    const dispatchHovered = uiState.hoveredEntityKey === 'dispatch_stock';
    drawIsoFloorRect(
      ctx,
      cam,
      9.78,
      6.0,
      2.02,
      3.58,
      0.009,
      dispatchSelected ? 'rgba(255, 255, 255, 0.32)' : 'rgba(217, 119, 6, 0.1)',
      dispatchSelected
        ? '#0f172a'
        : dispatchHovered
          ? '#334155'
          : 'rgba(180, 83, 9, 0.62)',
      dispatchSelected ? 2.2 : 1.35
    );
    drawIsoText(
      ctx,
      cam,
      10.78,
      9.32,
      'EXPEDIÇÃO',
      dispatchSelected ? '#0f172a' : '#b45309',
      8
    );
  } else {
    // Faixa livre de saída até o portão de expedição
    drawIsoFloorRect(
      ctx,
      cam,
      9.6,
      7.15,
      1.75,
      1.05,
      0.008,
      'rgba(217, 119, 6, 0.06)',
      'rgba(217, 119, 6, 0.35)',
      1.0
    );
  }
}

function drawMaintenanceWorkshopProps(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  // Bancada de ferramentas + armário técnico na parede norte da Oficina de Manutenção
  drawIsoBox(ctx, cam, 10.02, 0.55, 0, 1.55, 0.52, 0.58, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });
  // Caixa de ferramentas vermelha sobre a bancada
  drawIsoBox(ctx, cam, 10.16, 0.66, 0.58, 0.52, 0.3, 0.28, {
    top: '#ef4444',
    right: '#b91c1c',
    left: '#991b1b',
  });
  // Armário cinza de peças sobressalentes
  drawIsoBox(ctx, cam, 11.15, 0.58, 0, 0.52, 0.48, 1.12, {
    top: '#94a3b8',
    right: '#64748b',
    left: '#475569',
  });
  // Estante/bancada lateral de peças dentro da Oficina (fora do corredor Leste)
  drawIsoBox(ctx, cam, 9.95, 3.25, 0, 0.58, 0.44, 0.48, {
    top: '#7890a8',
    right: '#52687e',
    left: '#3b4e62',
  });
  const totalParts = Object.values(engine.management.spareParts).reduce((s, n) => s + n, 0);
  if (totalParts > 0) {
    drawIsoBox(ctx, cam, 10.02, 3.31, 0.48, 0.24, 0.22, 0.16, {
      top: '#f59e0b',
      right: '#d97706',
      left: '#b45309',
    });
    if (totalParts >= 6) {
      drawIsoBox(ctx, cam, 10.25, 3.32, 0.48, 0.22, 0.2, 0.14, {
        top: '#38bdf8',
        right: '#0284c7',
        left: '#0369a1',
      });
    }
  }
  // Balizadores de separação entre Montagem/corredor Leste e Oficina de Manutenção
  [1.2, 2.6, 4.1].forEach((by) => {
    drawIsoCylinder(ctx, cam, 9.88, by, 0, 0.06, 0.46, '#eba030', '#a16207');
  });
  // Tambores industriais de lubrificante/fluido na oficina
  drawIsoCylinder(ctx, cam, 11.42, 1.38, 0, 0.19, 0.52, '#3b82f6', '#1d4ed8');
  drawIsoCylinder(ctx, cam, 11.45, 1.82, 0, 0.19, 0.52, '#f59e0b', '#b45309');
  // Carrinho móvel de ferramentas
  drawIsoBox(ctx, cam, 10.35, 1.45, 0.08, 0.52, 0.34, 0.42, {
    top: '#ef4444',
    right: '#dc2626',
    left: '#b91c1c',
  });
  drawIsoBox(ctx, cam, 10.37, 1.47, 0.5, 0.48, 0.3, 0.04, {
    top: '#cbd5e1',
    right: '#94a3b8',
    left: '#64748b',
  });
  // Grelhas de drenagem no corredor industrial
  [4.8, 7.6].forEach((gx) => {
    drawIsoFloorRect(ctx, cam, gx, 4.92, 0.65, 0.2, 0.008, '#94a3b8', '#64748b', 1);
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
  const isStarterBay = hall.wingIndex === 0;

  // Fundação elevada + piso epóxi claro do galpão modular
  drawIsoBox(ctx, cam, b.x, b.y, 0, b.w, b.d, 0.07, {
    top: '#c2cfdc',
    right: '#93a5b7',
    left: '#74899e',
    stroke: 'rgba(15, 23, 42, 0.14)',
  });

  if (isStarterBay) {
    // Baia aberta dentro do galpão principal: piso técnico com faixas de segurança nas bordas
    const stripe = 'rgba(234, 179, 8, 0.85)';
    drawIsoFloorRect(ctx, cam, b.x + 0.04, b.y + 0.04, b.w - 0.08, 0.1, 0.075, stripe);
    drawIsoFloorRect(ctx, cam, b.x + 0.04, b.y + b.d - 0.14, b.w - 0.08, 0.1, 0.075, stripe);
    drawIsoFloorRect(ctx, cam, b.x + 0.04, b.y + 0.04, 0.1, b.d - 0.08, 0.075, stripe);
    drawIsoFloorRect(ctx, cam, b.x + b.w - 0.14, b.y + 0.04, 0.1, b.d - 0.08, 0.075, stripe);
    drawIsoText(
      ctx,
      cam,
      b.x + b.w * 0.5,
      b.y + b.d + 0.02,
      'BAIA PRINCIPAL · LINHAS PARALELAS',
      'rgba(51, 65, 85, 0.72)',
      6.4
    );
  }

  if (!isStarterBay) {
  // Faixa de circulação interna (corredor frontal)
  drawIsoFloorRect(
    ctx,
    cam,
    b.x + 0.1,
    b.y + b.d - 0.48,
    b.w - 0.2,
    0.36,
    0.078,
    'rgba(51, 65, 85, 0.11)',
    'rgba(217, 119, 6, 0.55)',
    1.1
  );

  // Parede lateral esquerda baixa (divisória clara entre alas com janela técnica)
  drawIsoBox(ctx, cam, b.x, b.y, 0.07, 0.14, b.d - 0.45, 1.55, {
    top: '#dde6ef',
    right: '#bcc9d8',
    left: '#9ab0c4',
  });
  // Parede traseira interna do galpão com acabamento claro
  drawIsoBox(ctx, cam, b.x, b.y, 0.07, b.w, 0.16, 2.36, {
    top: '#e5ebf2',
    right: '#c6d1de',
    left: '#a7b6c7',
  });
  // Janelas clerestório do galpão
  [0.85, 3.6, 6.35].forEach((ox) => {
    drawIsoBox(ctx, cam, b.x + ox, b.y + 0.14, 1.48, 1.85, 0.05, 0.62, {
      top: '#e0f2fe',
      right: '#bae6fd',
      left: '#7dd3fc',
    });
  });

  // Colunas estruturais traseiras de aço
  [0.04, b.w * 0.5 - 0.1, b.w - 0.24].forEach((ox) => {
    drawIsoBox(ctx, cam, b.x + ox, b.y + 0.04, 0.07, 0.22, 0.22, b.h - 0.07, {
      top: '#94a3b8',
      right: '#64748b',
      left: '#475569',
    });
  });

  }

  // Grade produtiva interativa (espaços reais para instalação de máquinas)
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
          ? 'rgba(14, 165, 233, 0.12)'
          : isSelected
            ? 'rgba(245, 158, 11, 0.26)'
            : isHovered
              ? 'rgba(56, 189, 248, 0.22)'
              : 'rgba(255, 255, 255, 0.24)',
        occupant
          ? 'rgba(2, 132, 199, 0.35)'
          : isSelected
            ? '#d97706'
            : isHovered
              ? '#0284c7'
              : 'rgba(71, 85, 105, 0.42)',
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
            ? '#b45309'
            : isHovered
              ? '#0369a1'
              : 'rgba(51, 65, 85, 0.58)',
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

  if (isStarterBay) return;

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
  realTimeSec: number,
  portalState?: PortalVisualState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isHovered = hoveredEntityKey === `portal:${portal.id}`;
  const isOpen = Boolean(portalState?.isOpen) || isHovered;
  const hasActivity = Boolean(portalState?.hasActivity);
  const hasProblem = Boolean(portalState?.hasProblem);
  const pulse = isHovered ? 0.14 : Math.sin(realTimeSec * 2.2) * 0.035;

  // Tapete / soleira industrial zebrada na entrada da porta
  drawIsoFloorRect(
    ctx,
    cam,
    portal.x - 0.16,
    portal.y - 0.14,
    portal.w + 0.32,
    portal.d + 0.28,
    0.015,
    isHovered
      ? 'rgba(56, 189, 248, 0.24)'
      : isOpen
        ? 'rgba(254, 243, 199, 0.28)'
        : 'rgba(51, 65, 85, 0.14)',
    isHovered ? '#0f172a' : hasProblem ? '#ef4444' : portal.accent,
    isHovered || hasProblem ? 2.2 : 1.4
  );

  // Acesso aberto ao setor (sem porta): faixa de piso sinalizada, balizadores laterais e totem.
  const signH = 1.12;
  const bollard = {
    top: hasProblem ? '#fecaca' : '#fde68a',
    right: hasProblem ? '#ef4444' : portal.accent,
    left: '#334155',
  };
  const alongX = portal.orientation === 'west_wall' || portal.orientation === 'east_wall';
  const bx0 = alongX ? portal.x + portal.w * 0.5 - 0.07 : portal.x + 0.05;
  const by0 = alongX ? portal.y + 0.05 : portal.y + portal.d * 0.5 - 0.07;
  const bx1 = alongX ? bx0 : portal.x + portal.w - 0.19;
  const by1 = alongX ? portal.y + portal.d - 0.19 : by0;
  drawIsoBox(ctx, cam, bx0, by0, 0.02, 0.14, 0.14, 0.42, bollard);
  drawIsoBox(ctx, cam, bx1, by1, 0.02, 0.14, 0.14, 0.42, bollard);
  // Totem de sinalização central com o setor
  drawIsoBox(
    ctx,
    cam,
    portal.x + portal.w * 0.5 - 0.05,
    portal.y + portal.d * 0.5 - 0.05,
    0.02,
    0.1,
    0.1,
    signH - 0.1,
    { top: '#e2e8f0', right: '#cbd5e1', left: '#94a3b8' }
  );
  drawIsoBox(
    ctx,
    cam,
    portal.x + portal.w * 0.5 - 0.1,
    portal.y + portal.d * 0.5 - 0.1,
    signH - 0.12,
    0.2,
    0.2,
    0.12,
    { top: hasProblem ? '#ef4444' : portal.accent, right: '#475569', left: '#334155' }
  );

  // Sinalizador luminoso físico de atividade / estado no lintel da porta
  const lampPt = worldToScreen(
    cam,
    portal.x + portal.w * 0.5,
    portal.y + portal.d * 0.5,
    signH + 0.26
  );
  const lampBlink = Math.sin(realTimeSec * 6.5) > 0;
  ctx.save();
  if (hasActivity || hasProblem || isOpen) {
    ctx.fillStyle = hasProblem
      ? 'rgba(239, 68, 68, 0.28)'
      : 'rgba(34, 197, 94, 0.24)';
    ctx.beginPath();
    ctx.arc(lampPt.x, lampPt.y, Math.max(6, 9 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = hasProblem
    ? lampBlink
      ? '#ef4444'
      : '#b91c1c'
    : hasActivity || isOpen
      ? '#22c55e'
      : '#94a3b8';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(lampPt.x, lampPt.y, Math.max(3.2, 4.4 * cam.zoom), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Letreiro acima do portal + emblema de problema se o setor precisa de atenção
  const platePos = worldToScreen(
    cam,
    portal.x + portal.w * 0.5,
    portal.y + portal.d * 0.5,
    signH + 0.5 + pulse
  );
  const activityGlyph =
    portalState?.activityKind === 'forklift'
      ? ' 🚜'
      : portalState?.activityKind === 'truck'
        ? ' 🚚'
        : portalState?.activityKind === 'wrench'
          ? ' 🔧'
          : '';
  drawLabelPlate(
    ctx,
    cam,
    platePos.x,
    platePos.y,
    `${portal.label}${activityGlyph}`,
    hasProblem ? '#dc2626' : portal.accent,
    isHovered ? '#0f172a' : hasProblem ? '#dc2626' : portal.accent,
    isHovered,
    '#0f172a'
  );

  if (hasProblem) {
    drawCompactCanvasBadge(
      ctx,
      cam,
      portal.x + portal.w * 0.5,
      portal.y + portal.d * 0.5,
      signH + 0.96 + pulse,
      '!',
      '#ef4444',
      '#ffffff'
    );
  }

  return computeWorldBounds(
    cam,
    portal.x - 0.2,
    portal.y - 0.2,
    portal.x + portal.w + 0.2,
    portal.y + portal.d + 0.2,
    signH + 0.55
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
    // Operadores extras circulam pelos galpões modulares ativos (ou corredor Oeste livre)
    if (operationalHalls.length > 0) {
      const hall = operationalHalls[index % operationalHalls.length];
      const hb = getHallBounds(hall.wingIndex);
      return {
        x: hb.x + hb.w * (0.28 + ((index * 0.29) % 0.5)) + walk * 0.8,
        y: hb.y + hb.d - 0.3,
      };
    }
    return {
      x: 4.55 + (index % 3) * 0.55 + walk * 0.35,
      y: 5.42 + (Math.floor(index / 3) % 2) * 0.14,
    };
  }

  if (role === 'mechanic') {
    // Mecânicos patrulham entre a Oficina de Manutenção e pontos seguros ao redor das máquinas
    const maintMachine = (['press', 'assembly', 'packaging'] as MachineId[]).find(
      (id) =>
        engine.machines[id].status === 'MAINTENANCE' ||
        engine.machines[id].installRemainingMin > 0
    );
    if (maintMachine === 'press') return { x: 3.6 + walk * 0.25, y: 4.55 };
    if (maintMachine === 'assembly') return { x: 8.62 + walk * 0.25, y: 3.35 };
    if (maintMachine === 'packaging') return { x: 8.85 + walk * 0.25, y: 8.45 };
    return {
      x: 10.65 + walk * 0.4,
      y: 4.35 + (index % 2) * 0.25,
    };
  }

  if (role === 'supervisor') {
    const stoppedMachine = (['press', 'assembly', 'packaging'] as MachineId[]).find((id) => {
      const st = engine.machines[id].status;
      return (
        st === 'MAINTENANCE' ||
        st === 'NO_MATERIAL' ||
        st === 'BLOCKED' ||
        st === 'STARVED' ||
        st === 'ADJUSTING' ||
        engine.machines[id].commissioningStalled
      );
    });
    if (stoppedMachine === 'press') return { x: 3.35 + walk * 0.25, y: 5.05 };
    if (stoppedMachine === 'assembly') return { x: 7.25 + walk * 0.25, y: 5.05 };
    if (stoppedMachine === 'packaging') return { x: 7.95 + walk * 0.25, y: 7.45 };
    const span = Math.min(4.8, getCampusWidth(engine.management.expansionLevel) * 0.32);
    return {
      x: 2.0 + (Math.sin(realTimeSec * 0.32 + index) * 0.5 + 0.5) * span,
      y: 5.42 + (index % 2) * 0.14,
    };
  }

  if (role === 'cleaner') {
    return {
      x: 2.8 + walk * 1.15,
      y: 8.92 + (index % 2) * 0.12,
    };
  }

  if (role === 'storekeeper') {
    return {
      x: 1.44,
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

interface CharBoxPalette {
  top: string;
  right: string;
  left: string;
}

const charPoseTracker = new Map<string, { x: number; y: number; angle: number; movingUntil: number }>();

function resolveTrackedMotion(
  key: string,
  x: number,
  y: number,
  timeSec: number,
  explicitTargetX?: number,
  explicitTargetY?: number
): { angle: number; isMoved: boolean } {
  let angle = Math.PI * 0.25;
  if (
    explicitTargetX !== undefined &&
    explicitTargetY !== undefined &&
    Math.hypot(explicitTargetX - x, explicitTargetY - y) > 0.08
  ) {
    angle = Math.atan2(explicitTargetY - y, explicitTargetX - x);
  }
  const prev = charPoseTracker.get(key);
  let isMoved = false;
  if (prev) {
    const dx = x - prev.x;
    const dy = y - prev.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.0012 && d < 3.0) {
      angle = Math.atan2(dy, dx);
      prev.angle = angle;
      prev.movingUntil = timeSec + 0.16;
      isMoved = true;
    } else if (timeSec < prev.movingUntil) {
      angle = prev.angle;
      isMoved = true;
    } else {
      angle =
        explicitTargetX !== undefined &&
        explicitTargetY !== undefined &&
        Math.hypot(explicitTargetX - x, explicitTargetY - y) > 0.08
          ? angle
          : prev.angle;
    }
    prev.x = x;
    prev.y = y;
  } else {
    charPoseTracker.set(key, { x, y, angle, movingUntil: 0 });
  }
  return { angle, isMoved };
}

interface ArticulatedCharOptions {
  x: number;
  y: number;
  scale?: number;
  facingAngle: number;
  walkPhase: number;
  isMoving: boolean;
  isNapping: boolean;
  isWorking: boolean;
  workPhase: number;
  napNod: number;
  breath: number;
  pants: CharBoxPalette;
  torso: CharBoxPalette;
  skin: CharBoxPalette;
  helmet?: CharBoxPalette | null;
  hairCap?: CharBoxPalette | null;
}

function drawArticulatedCharacter(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  opts: ArticulatedCharOptions
): { stepBob: number; fx: number; fy: number } {
  const s = opts.scale ?? 0.92;
  const cos = Math.cos(opts.facingAngle);
  const sin = Math.sin(opts.facingAngle);
  const rx = -sin;
  const ry = cos;

  const legSwing = opts.isMoving ? Math.sin(opts.walkPhase) * 0.09 * s : 0;
  const leftLift = opts.isMoving ? Math.max(0, Math.sin(opts.walkPhase)) * 0.055 * s : 0;
  const rightLift = opts.isMoving ? Math.max(0, -Math.sin(opts.walkPhase)) * 0.055 * s : 0;
  const stepBob = opts.isNapping
    ? 0
    : opts.isMoving
      ? Math.abs(Math.sin(opts.walkPhase)) * 0.052 * s
      : opts.breath * 0.014 * s;
  const armSwing = opts.isMoving
    ? Math.sin(opts.walkPhase + Math.PI) * 0.1 * s
    : opts.isWorking
      ? Math.sin(opts.workPhase) * 0.07 * s
      : opts.breath * 0.012 * s;
  const leanShift = opts.isNapping ? 0.05 : opts.isWorking ? Math.sin(opts.workPhase) * 0.02 : 0;

  // Sombra de contato
  drawShadowEllipse(ctx, cam, opts.x, opts.y, 0.46 * s, 0.44 * s, 0.2);

  // Pernas articuladas ordenadas da retaguarda para a frente no espaço isométrico
  const legW = 0.105 * s;
  const legH = 0.37 * s;
  const legs = [
    {
      cx: opts.x - rx * 0.068 * s + cos * legSwing,
      cy: opts.y - ry * 0.068 * s + sin * legSwing,
      lz: leftLift,
    },
    {
      cx: opts.x + rx * 0.068 * s - cos * legSwing,
      cy: opts.y + ry * 0.068 * s - sin * legSwing,
      lz: rightLift,
    },
  ].sort((a, b) => a.cx + a.cy - (b.cx + b.cy));

  for (const leg of legs) {
    drawIsoBox(
      ctx,
      cam,
      leg.cx - legW * 0.5,
      leg.cy - legW * 0.5,
      leg.lz,
      legW,
      legW,
      legH,
      opts.pants
    );
  }

  // Braços articulados em balanço oposto ao passo
  const armW = 0.088 * s;
  const armH = 0.29 * s;
  const arms = [
    {
      cx: opts.x - rx * 0.18 * s + cos * (-armSwing + leanShift * 0.5),
      cy: opts.y - ry * 0.18 * s + sin * (-armSwing + leanShift * 0.5),
      az: 0.4 * s + stepBob,
    },
    {
      cx: opts.x + rx * 0.18 * s + cos * (armSwing + leanShift * 0.5),
      cy: opts.y + ry * 0.18 * s + sin * (armSwing + leanShift * 0.5),
      az: 0.4 * s + stepBob,
    },
  ].sort((a, b) => a.cx + a.cy - (b.cx + b.cy));

  // Braço de trás primeiro
  drawIsoBox(
    ctx,
    cam,
    arms[0].cx - armW * 0.5,
    arms[0].cy - armW * 0.5,
    arms[0].az,
    armW,
    armW,
    armH,
    opts.torso
  );

  // Tronco / colete
  const torsoW = 0.31 * s;
  const torsoD = 0.26 * s;
  const torsoH = (opts.isNapping ? 0.33 : 0.41) * s;
  drawIsoBox(
    ctx,
    cam,
    opts.x - torsoW * 0.5 + cos * leanShift,
    opts.y - torsoD * 0.5 + sin * leanShift,
    0.37 * s + stepBob,
    torsoW,
    torsoD,
    torsoH,
    opts.torso
  );

  // Braço da frente com luva/mão visível
  drawIsoBox(
    ctx,
    cam,
    arms[1].cx - armW * 0.5,
    arms[1].cy - armW * 0.5,
    arms[1].az,
    armW,
    armW,
    armH,
    opts.torso
  );

  // Cabeça + visor direcional
  const headW = 0.24 * s;
  const headD = 0.22 * s;
  const headH = 0.23 * s;
  const headZ = (opts.isNapping ? 0.7 : 0.78) * s + stepBob + opts.napNod;
  const headX = opts.x - headW * 0.5 + cos * (leanShift + (opts.isNapping ? 0.04 : 0));
  const headY = opts.y - headD * 0.5 + sin * (leanShift + (opts.isNapping ? 0.04 : 0));
  drawIsoBox(ctx, cam, headX, headY, headZ, headW, headD, headH, opts.skin);

  if (opts.helmet) {
    const hatW = 0.3 * s;
    const hatD = 0.28 * s;
    drawIsoBox(
      ctx,
      cam,
      headX + (headW - hatW) * 0.5 + cos * 0.015 * s,
      headY + (headD - hatD) * 0.5 + sin * 0.015 * s,
      headZ + headH * 0.88,
      hatW,
      hatD,
      0.1 * s,
      opts.helmet
    );
    // Aba direcional do capacete indicando para onde olha
    drawIsoBox(
      ctx,
      cam,
      opts.x - 0.08 * s + cos * 0.12 * s,
      opts.y - 0.08 * s + sin * 0.12 * s,
      headZ + headH * 0.84,
      0.16 * s,
      0.16 * s,
      0.038 * s,
      opts.helmet
    );
  } else if (opts.hairCap) {
    drawIsoBox(
      ctx,
      cam,
      headX - 0.01 * s,
      headY - 0.01 * s,
      headZ + headH * 0.82,
      headW + 0.02 * s,
      headD + 0.02 * s,
      0.075 * s,
      opts.hairCap
    );
  }

  return { stepBob, fx: cos, fy: sin };
}

function drawManagementEmployee(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  employee: EmployeeState,
  x: number,
  y: number,
  absNow: number,
  uiState: RenderContextState,
  engine: SimulationEngine,
  bubbleQueue?: PendingSpeechBubble[]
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

  const supPhase = employee.role === 'supervisor' ? employee.supervisorState?.phase : undefined;
  const qaPhase = employee.role === 'quality' ? employee.qaState?.phase : undefined;
  const skPhase = employee.role === 'storekeeper' ? employee.storekeeperState?.phase : undefined;

  const explicitTargetX =
    employee.role === 'mechanic'
      ? employee.mechanicTargetX
      : employee.role === 'supervisor' &&
          (supPhase === 'moving' || supPhase === 'conversing' || supPhase === 'investigating')
        ? employee.supervisorState?.targetX
        : undefined;
  const explicitTargetY =
    employee.role === 'mechanic'
      ? employee.mechanicTargetY
      : employee.role === 'supervisor' &&
          (supPhase === 'moving' || supPhase === 'conversing' || supPhase === 'investigating')
        ? employee.supervisorState?.targetY
        : undefined;

  const tracked = resolveTrackedMotion(
    employee.id,
    x,
    y,
    timeSec,
    explicitTargetX,
    explicitTargetY
  );
  const isRoleWalking =
    isMechanicWalking ||
    supPhase === 'moving' ||
    qaPhase === 'walking' ||
    qaPhase === 'returning' ||
    skPhase === 'walking_to_dock' ||
    skPhase === 'delivering' ||
    skPhase === 'putting_away' ||
    tracked.isMoved;
  const walkCycle = (employee.walkCycle ?? timeSec * 5.2 + x * 2) * (isMechanicWalking ? 1.15 : 1);
  const isWorkingAnim = beh === 'working' && !isRefusing && !isNapping && !isSlacking && !isCoffee;
  const workPhase =
    activeTicket?.stage === 'repairing' && !activeTicket.isFakingWork
      ? timeSec * 6.8 + x
      : timeSec * 3.8 + x;
  const napNod = isNapping ? Math.sin(timeSec * 1.4) * 0.025 : 0;
  const breath = Math.sin(timeSec * 2.2 + x * 1.7 + y);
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
    drawSelectionRing(ctx, cam, x, y, 0.58);
  }

  const hasHelmet = [
    'mechanic',
    'quality',
    'researcher',
    'engineer',
    'operator',
    'storekeeper',
    'supervisor',
  ].includes(employee.role);

  const helmetPalette: CharBoxPalette | null = hasHelmet
    ? {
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
    : null;

  const { stepBob: bob } = drawArticulatedCharacter(ctx, cam, {
    x,
    y,
    scale: 1.06,
    facingAngle: tracked.angle,
    walkPhase: walkCycle,
    isMoving: isRoleWalking,
    isNapping,
    isWorking: isWorkingAnim,
    workPhase,
    napNod,
    breath,
    pants: appearance.pants,
    torso: { top: color.top, right: color.side, left: color.left },
    skin: appearance.skin,
    helmet: helmetPalette,
    hairCap: { top: '#475569', right: '#334155', left: '#1e293b' },
  });

  const armSweep = isWorkingAnim ? Math.sin(workPhase) * 0.045 : 0;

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
  const isTalkTarget =
    engine.activeInvestigation?.tool === 'talk' &&
    employee.assignedMachineId === engine.activeInvestigation.machineId;
  const supLabel =
    !breakLabel && employee.role === 'supervisor' && !uiState.isTitleScreen
      ? supPhase === 'conversing' || isTalkTarget
        ? '💬'
        : supPhase === 'investigating'
          ? '🔍'
          : supPhase === 'moving'
            ? '📋'
            : ''
      : !breakLabel && isTalkTarget && !uiState.isTitleScreen
        ? '💬'
        : '';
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
    const marker = worldToScreen(cam, x, y, 1.38 + bob);
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.5;
    ctx.fillStyle = 'rgba(255, 253, 247, 0.96)';
    ctx.strokeStyle =
      beh === 'complaining' || isRefusing
        ? '#dc2626'
        : isTraining || activeTicket?.stage === 'testing'
          ? '#059669'
          : isNapping || beh === 'slacking'
            ? '#7c3aed'
            : activeTicket?.stage === 'awaiting_parts' || activeTicket?.stage === 'awaiting_qualification'
              ? '#dc2626'
              : qaPhase === 'waiting' || skPhase === 'checking_inbound' || skPhase === 'inventory_count'
                ? '#d97706'
                : qaPhase === 'inspecting' ||
                    qaPhase === 'collecting_sample' ||
                    qaPhase === 'recording' ||
                    skPhase === 'putting_away'
                  ? '#059669'
                  : activeTicket ||
                      supPhase === 'investigating' ||
                      qaPhase === 'conversing' ||
                      skPhase === 'searching_shelf' ||
                      skPhase === 'separating' ||
                      skPhase === 'delivering'
                    ? '#0284c7'
                    : '#d97706';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, Math.max(9.5, 11.5 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.stroke();
    ctx.fillStyle =
      beh === 'complaining' || isRefusing
        ? '#b91c1c'
        : isTraining || activeTicket?.stage === 'testing' || qaPhase === 'inspecting' || qaPhase === 'recording'
          ? '#047857'
          : '#0f172a';
    ctx.font = `700 ${Math.max(9, Math.round(10.5 * cam.zoom))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(overheadLabel, marker.x, marker.y + 0.5);
    ctx.restore();
  }

  const uiTalk =
    employee.assignedMachineId
      ? uiState.uiTalkBubbles?.[employee.assignedMachineId]
      : undefined;
  const resolvedBubble: EmployeeBubble | undefined =
    employee.activeBubble && absNow < employee.activeBubble.expiresAtMin
      ? employee.activeBubble
      : uiTalk && absNow < uiTalk.expiresAtMin
        ? {
            text: uiTalk.text,
            kind: 'alert',
            unreliable: false,
            createdAtMin: uiTalk.createdAtMin,
            expiresAtMin: uiTalk.expiresAtMin,
          }
        : undefined;

  if (!uiState.isTitleScreen && resolvedBubble && absNow < resolvedBubble.expiresAtMin) {
    const bubbleZ = (overheadLabel ? 1.7 : 1.44) + bob;
    if (bubbleQueue) {
      bubbleQueue.push({ wx: x, wy: y, wz: bubbleZ, bubble: resolvedBubble });
    } else {
      drawSpeechBubble(ctx, cam, x, y, bubbleZ, resolvedBubble, absNow);
    }
  }

  return computeWorldBounds(cam, x - 0.44, y - 0.44, x + 0.44, y + 0.44, 1.48);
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
      const sx = wx + 0.07 + slot * ((w - 0.16) * 0.5);
      const sy = wy + 0.08;
      const boxW = Math.max(0.18, (w - 0.24) * 0.48);
      const boxD = Math.max(0.22, d - 0.16);
      if (placed >= fillCount) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        drawIsoFloorRect(
          ctx,
          cam,
          sx,
          sy,
          boxW,
          boxD,
          z + 0.045,
          'rgba(148, 163, 184, 0.08)',
          'rgba(226, 232, 240, 0.38)',
          1
        );
        ctx.restore();
        continue;
      }
      placed += 1;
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

  const partsSlots = totalParts <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil(totalParts / 5)));
  const suppliesSlots = totalSupplies <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil(totalSupplies / 40)));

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
  uiState: RenderContextState,
  compactMigrated = false
): { minX: number; minY: number; maxX: number; maxY: number } {
  const isSelected = uiState.selectedEntity?.kind === 'raw_stock';
  const isHovered = uiState.hoveredEntityKey === 'raw_stock';
  const wh = engine.management.warehouse;
  const raw = wh ? wh.items.raw_material.physical : engine.management.rawMaterial;
  const layers = raw <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil(raw / 35)));

  if (!compactMigrated && (isSelected || isHovered)) {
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
  if (raw <= 18) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    drawIsoFloorRect(
      ctx,
      cam,
      0.34,
      2.5,
      0.74,
      0.74,
      0.135 + layers * 0.075,
      'rgba(239, 68, 68, 0.08)',
      'rgba(248, 113, 113, 0.55)',
      1.2
    );
    ctx.restore();
  }

  // Barra visual de nível de matéria-prima (leitura sem texto)
  const rawBadgeColor =
    raw <= 10 ? '#ef4444' : raw <= 26 ? '#eba030' : '#42ba84';
  drawIsoBox(ctx, cam, 0.28, 3.24, 0.04, 0.86, 0.1, 0.08, {
    top: rawBadgeColor,
    right: raw <= 10 ? '#b91c1c' : '#334155',
    left: '#1e293b',
  });

  if (compactMigrated) {
    const openAlerts = wh ? wh.alerts.filter((a) => !a.resolved).length : 0;
    if (!uiState.isTitleScreen && (raw <= 35 || openAlerts > 0)) {
      drawCompactCanvasBadge(
        ctx,
        cam,
        0.72,
        2.86,
        0.92,
        raw <= 0 ? '0' : openAlerts > 0 ? '!' : `${Math.round(raw)}`,
        raw <= 0 || openAlerts > 0 ? '#ef4444' : '#eba030',
        raw <= 0 || openAlerts > 0 ? '#ffffff' : '#111722'
      );
    }
    return computeWorldBounds(cam, 0.24, 2.35, 1.22, 3.45, 1.1);
  }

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
  drawObservedMachineSignals(ctx, cam, engine, 'press', 2.8, 2.8, 2.65, uiState);

  // Instalação ou manutenção ativa (cones + luz de alerta giratória + faísca)
  if (press.installRemainingMin > 0) {
    drawInstallRigOverlay(
      ctx,
      cam,
      2.8,
      2.8,
      2.65,
      press.installRemainingMin,
      uiState.realTimeSec,
      press.installDurationMin
    );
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
  drawObservedMachineSignals(ctx, cam, engine, 'assembly', 7.2, 2.8, 2.15, uiState);

  if (asm.installRemainingMin > 0) {
    drawInstallRigOverlay(
      ctx,
      cam,
      7.2,
      2.8,
      2.05,
      asm.installRemainingMin,
      uiState.realTimeSec,
      asm.installDurationMin
    );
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
  drawObservedMachineSignals(ctx, cam, engine, 'packaging', 7.85, 7.35, 1.95, uiState);

  if (pack.installRemainingMin > 0) {
    drawInstallRigOverlay(
      ctx,
      cam,
      7.8,
      7.3,
      2.0,
      pack.installRemainingMin,
      uiState.realTimeSec,
      pack.installDurationMin
    );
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
  realTimeSec: number,
  totalDurationMin = 0
): void {
  const progress =
    totalDurationMin > 0
      ? Math.max(0.06, Math.min(1, 1 - remainingMin / totalDurationMin))
      : 0.45;
  // Pórtico provisório de montagem ao redor do equipamento em instalação/substituição
  drawIsoFloorRect(
    ctx,
    cam,
    wx - 1.05,
    wy - 0.95,
    2.1,
    1.9,
    0.02,
    'rgba(56, 189, 248, 0.14)',
    'rgba(235, 160, 48, 0.78)',
    1.7
  );
  [
    [wx - 0.96, wy - 0.88],
    [wx + 0.88, wy - 0.88],
    [wx - 0.96, wy + 0.82],
    [wx + 0.88, wy + 0.82],
  ].forEach(([px, py]) => {
    drawIsoBox(ctx, cam, px, py, 0, 0.08, 0.08, Math.min(2.2, wz - 0.15), {
      top: '#f0b94b',
      right: '#c48920',
      left: '#8c5e12',
    });
  });
  if (Math.sin(realTimeSec * 9 + wx) > 0.62) {
    const sparkPt = worldToScreen(cam, wx + 0.15, wy - 0.12, Math.max(0.9, wz - 0.7));
    ctx.save();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(sparkPt.x, sparkPt.y, Math.max(2.2, 3.6 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const pulse = Math.sin(realTimeSec * 5) * 0.04;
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
  const barPt = worldToScreen(cam, wx, wy, wz + pulse - 0.24);
  const barW = Math.max(36, 46 * cam.zoom);
  const barH = Math.max(4, 5 * cam.zoom);
  ctx.save();
  ctx.fillStyle = 'rgba(12, 21, 28, 0.88)';
  ctx.beginPath();
  ctx.roundRect(barPt.x - barW * 0.5, barPt.y - barH * 0.5, barW, barH, 3);
  ctx.fill();
  ctx.fillStyle = '#eba030';
  ctx.beginPath();
  ctx.roundRect(
    barPt.x - barW * 0.5 + 1,
    barPt.y - barH * 0.5 + 1,
    Math.max(3, (barW - 2) * progress),
    Math.max(2, barH - 2),
    2
  );
  ctx.fill();
  ctx.restore();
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

function drawObservedMachineSignals(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  machineId: MachineId,
  wx: number,
  wy: number,
  wz: number,
  uiState: RenderContextState
): void {
  if (uiState.isTitleScreen) return;
  const signals = getObserveVisualSignals(
    {
      machines: engine.machines,
      findings: engine.findings,
      factoryIssues: engine.factoryIssues,
    },
    machineId
  );
  if (!signals.observed) return;

  const t = uiState.realTimeSec;
  const pt = worldToScreen(cam, wx, wy, wz);

  // 1. Calor: halo térmico laranja + ondas ascendentes
  if (signals.heat) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      pt.x,
      pt.y + 8 * cam.zoom,
      2,
      pt.x,
      pt.y + 8 * cam.zoom,
      24 * cam.zoom
    );
    grad.addColorStop(0, 'rgba(249, 115, 22, 0.42)');
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y + 8 * cam.zoom, 24 * cam.zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(234, 88, 12, 0.85)';
    ctx.lineWidth = Math.max(1.2, 1.6 * cam.zoom);
    for (let i = -1; i <= 1; i += 2) {
      const waveY = ((t * 14 + (i + 1) * 4) % 14);
      ctx.beginPath();
      ctx.moveTo(pt.x + i * 9 * cam.zoom, pt.y - waveY * cam.zoom);
      ctx.quadraticCurveTo(
        pt.x + (i * 9 + 4) * cam.zoom,
        pt.y - (waveY + 5) * cam.zoom,
        pt.x + i * 9 * cam.zoom,
        pt.y - (waveY + 10) * cam.zoom
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Vibração: arcos laterais pulsantes
  if (signals.vibration) {
    const shift = Math.sin(t * 28) * 2.2 * cam.zoom;
    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(1.5, 2.0 * cam.zoom);
    for (const dir of [-1, 1]) {
      for (let arcIdx = 0; arcIdx < 2; arcIdx++) {
        const r = (12 + arcIdx * 6) * cam.zoom;
        const startA = dir < 0 ? Math.PI * 0.75 : -Math.PI * 0.25;
        const endA = dir < 0 ? Math.PI * 1.25 : Math.PI * 0.25;
        ctx.beginPath();
        ctx.arc(pt.x + shift, pt.y + 6 * cam.zoom, r, startA, endA);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. Faísca elétrica intermitente
  if (signals.spark && Math.sin(t * 19 + wx) > 0.05) {
    const sp = worldToScreen(cam, wx + 0.35, wy + 0.28, wz - 0.55);
    ctx.save();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(1.6, 2.1 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(sp.x - 4 * cam.zoom, sp.y - 6 * cam.zoom);
    ctx.lineTo(sp.x + 2 * cam.zoom, sp.y - 1 * cam.zoom);
    ctx.lineTo(sp.x - 2 * cam.zoom, sp.y + 1 * cam.zoom);
    ctx.lineTo(sp.x + 5 * cam.zoom, sp.y + 7 * cam.zoom);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Fumaça / névoa acentuada pela observação
  if (signals.smoke) {
    drawSteamPuff(ctx, cam, wx, wy, wz + 0.1, (t * 0.72) % 1, 26, 0.36, true);
    drawSteamPuff(ctx, cam, wx + 0.14, wy - 0.1, wz + 0.22, ((t * 0.72) + 0.48) % 1, 22, 0.28, true);
  }

  // 5. Ruído: arcos acústicos + ícone sonoro
  if (signals.noise) {
    const pulse = (t * 2.1) % 1;
    const acousticPt = worldToScreen(cam, wx - 0.25, wy - 0.2, wz + 0.28);
    ctx.save();
    ctx.globalAlpha = 1 - pulse * 0.55;
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = Math.max(1.3, 1.8 * cam.zoom);
    ctx.beginPath();
    ctx.arc(acousticPt.x, acousticPt.y, (6 + pulse * 10) * cam.zoom, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
    ctx.restore();
    drawCompactCanvasBadge(
      ctx,
      cam,
      wx - 0.36,
      wy - 0.25,
      wz + 0.42,
      '🔊',
      '#0284c7',
      '#ffffff'
    );
  }

  // 6. Sem defeitos aparentes: sinal verde breve pós-observação
  if (signals.healthy) {
    const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;
    const obsFinding = engine.findings[machineId]?.observe;
    if (obsFinding && absNow - obsFinding.capturedAtMin <= 14) {
      drawCompactCanvasBadge(
        ctx,
        cam,
        wx,
        wy,
        wz + 0.35,
        '✓',
        '#10b981',
        '#ffffff'
      );
    }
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

function wrapBubbleTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxLineWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [text];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxLineWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= 2) break;
    }
  }
  if (lines.length < 2 && current) {
    lines.push(current);
  }
  if (lines.length === 2 && words.join(' ').length > lines.join(' ').length + 2) {
    lines[1] = `${lines[1].slice(0, Math.max(4, lines[1].length - 1))}…`;
  }
  return lines;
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
  const capped = raw.length > 62 ? `${raw.slice(0, 61)}…` : raw;
  const alpha = remaining < 1.2 ? Math.max(0.18, remaining / 1.2) : 1;
  const floatY = (1 - alpha) * 4;

  const borderColor =
    bubble.kind === 'complaint'
      ? '#dc2626'
      : bubble.kind === 'alert' || bubble.kind === 'request'
        ? '#d97706'
        : '#0284c7';

  ctx.save();
  ctx.globalAlpha = alpha;
  const fontSize = Math.max(10.5, Math.round(11.5 * cam.zoom));
  ctx.font = `700 ${fontSize}px "Inter", sans-serif`;
  const padX = Math.max(8, 10 * cam.zoom);
  const padY = Math.max(6, 7 * cam.zoom);
  const maxInnerW = Math.min(200, Math.max(138, 175 * cam.zoom));
  const lines = wrapBubbleTextLines(ctx, capped, maxInnerW);
  const textW = Math.max(...lines.map((line) => ctx.measureText(line).width));
  const lineH = Math.round(fontSize * 1.28);
  const boxW = Math.min(232, Math.max(46, textW + padX * 2));
  const boxH = lines.length * lineH + padY * 1.8;
  const bx = pt.x - boxW * 0.5;
  const by = pt.y - boxH - 8 - floatY;

  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = 'rgba(255, 253, 247, 0.97)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 9);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  // Ponteiro cômico conectado ao balão
  ctx.fillStyle = 'rgba(255, 253, 247, 0.97)';
  ctx.beginPath();
  ctx.moveTo(pt.x - 5.5, by + boxH - 1.2);
  ctx.lineTo(pt.x + 5.5, by + boxH - 1.2);
  ctx.lineTo(pt.x, by + boxH + 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(pt.x - 5.2, by + boxH);
  ctx.lineTo(pt.x, by + boxH + 6.5);
  ctx.lineTo(pt.x + 5.2, by + boxH);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, idx) => {
    const ly = by + padY * 0.9 + lineH * (idx + 0.5);
    ctx.fillText(line, pt.x, ly, boxW - padX * 1.4);
  });
  ctx.restore();
}

function drawWorker(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  w: WorkerState,
  emp: EmployeeState,
  absNow: number,
  engine: SimulationEngine,
  uiState: RenderContextState,
  bubbleQueue?: PendingSpeechBubble[]
): { minX: number; minY: number; maxX: number; maxY: number } {
  const timeSec = uiState.realTimeSec;
  const isNapping = w.behavior === 'napping';
  const isSlacking = w.behavior === 'slacking' || w.behavior === 'loitering';
  const isComplaining = w.behavior === 'complaining';
  const isRefusing = w.behavior === 'refusing' || emp.refusingUntilMin > absNow;
  const isTraining = w.behavior === 'training';
  const isRepairing = w.behavior === 'repairing';
  const napNod = isNapping ? Math.sin(timeSec * 1.4) * 0.025 : 0;
  const breath = Math.sin(timeSec * 2.2 + w.x * 1.7 + w.y);

  const isSelected =
    (uiState.selectedEntity?.kind === 'employee' && uiState.selectedEntity.employeeId === emp.id) ||
    (uiState.selectedEntity?.kind === 'worker' && uiState.selectedEntity.workerId === w.id);
  if (isSelected) {
    drawSelectionRing(ctx, cam, w.x, w.y, 0.6);
  }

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

  const activeMachineId = emp.assignedMachineId ?? w.machineId;
  const activeMachine = engine.machines[activeMachineId];
  const machineStalled = Boolean(emp.assignedMachineId && activeMachine?.commissioningStalled);
  const isMachineStopped = Boolean(
    activeMachine &&
      (activeMachine.status === 'MAINTENANCE' ||
        activeMachine.status === 'NO_MATERIAL' ||
        activeMachine.status === 'BLOCKED' ||
        activeMachine.status === 'STARVED' ||
        activeMachine.status === 'ADJUSTING' ||
        machineStalled)
  );
  const machineSpot = STATION_COORDS[activeMachineId];
  const lookAtMachine = isMachineStopped && !isNapping && !isSlacking && w.behavior !== 'coffee_break' && w.behavior !== 'bathroom';

  const tracked = resolveTrackedMotion(
    `worker:${w.id}`,
    w.x,
    w.y,
    timeSec,
    lookAtMachine ? machineSpot.x : undefined,
    lookAtMachine ? machineSpot.y : undefined
  );
  const isWorkingAnim =
    (w.behavior === 'working' || isRepairing || w.behavior === 'checking_belt') &&
    !isRefusing &&
    !isNapping &&
    !isSlacking &&
    !isMachineStopped;
  const workPhase = isRepairing ? timeSec * 7.2 + w.x : timeSec * 4.2 + w.x;

  const { stepBob: bob } = drawArticulatedCharacter(ctx, cam, {
    x: w.x,
    y: w.y,
    scale: 1.16,
    facingAngle: tracked.angle,
    walkPhase: w.walkCycle || timeSec * 5.2 + w.x,
    isMoving: tracked.isMoved,
    isNapping,
    isWorking: isWorkingAnim,
    workPhase,
    napNod,
    breath,
    pants: appearance.pants,
    torso: vest,
    skin: appearance.skin,
    helmet: {
      top: emp.role === 'quality' ? '#e2e8f0' : '#f2c94c',
      right: emp.role === 'quality' ? '#94a3b8' : '#d9ab2e',
      left: emp.role === 'quality' ? '#64748b' : '#b58a1c',
    },
  });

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

  const isTalkInvestigation =
    engine.activeInvestigation?.tool === 'talk' &&
    engine.activeInvestigation.machineId === activeMachineId;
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
                  : isTalkInvestigation
                    ? '💬'
                    : isComplaining
                      ? '!'
                      : machineStalled
                        ? '?'
                        : isMachineStopped
                          ? '!'
                          : '';
  if (breakLabel) {
    const marker = worldToScreen(cam, w.x, w.y, 1.58 + bob);
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.5;
    ctx.fillStyle = 'rgba(255, 253, 247, 0.96)';
    ctx.strokeStyle =
      isComplaining || isRefusing
        ? '#dc2626'
        : isTraining
          ? '#059669'
          : isNapping || w.behavior === 'slacking'
            ? '#7c3aed'
            : '#d97706';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(marker.x, marker.y, Math.max(9.5, 11.5 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.stroke();
    ctx.fillStyle = isComplaining || isRefusing ? '#b91c1c' : isTraining ? '#047857' : '#0f172a';
    ctx.font = `700 ${Math.max(9, Math.round(10.5 * cam.zoom))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(breakLabel, marker.x, marker.y + 0.5);
    ctx.restore();
  }

  const rawActiveBubble = emp.activeBubble ?? w.activeBubble;
  const uiTalk = uiState.uiTalkBubbles?.[activeMachineId];
  const activeBubble: EmployeeBubble | undefined =
    rawActiveBubble && absNow < rawActiveBubble.expiresAtMin
      ? rawActiveBubble
      : uiTalk && absNow < uiTalk.expiresAtMin
        ? {
            text: uiTalk.text,
            kind: 'alert',
            unreliable: false,
            createdAtMin: uiTalk.createdAtMin,
            expiresAtMin: uiTalk.expiresAtMin,
          }
        : undefined;
  if (!uiState.isTitleScreen && activeBubble && absNow < activeBubble.expiresAtMin) {
    const bubbleZ = (breakLabel ? 1.92 : 1.62) + bob;
    if (bubbleQueue) {
      bubbleQueue.push({ wx: w.x, wy: w.y, wz: bubbleZ, bubble: activeBubble });
    } else {
      drawSpeechBubble(ctx, cam, w.x, w.y, bubbleZ, activeBubble, absNow);
    }
  }

  return computeWorldBounds(cam, w.x - 0.46, w.y - 0.46, w.x + 0.46, w.y + 0.46, 1.52);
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

function drawTutorialPulseRing(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  radiusWorld: number,
  realTimeSec: number
): void {
  const pt = worldToScreen(cam, wx, wy, 0.03);
  const pulse = 0.5 + 0.5 * Math.sin(realTimeSec * 4.2);
  const scale = 1 + pulse * 0.08;
  ctx.save();
  ctx.strokeStyle = `rgba(245, 158, 11, ${(0.55 + pulse * 0.38).toFixed(2)})`;
  ctx.lineWidth = 2.6;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.ellipse(
    pt.x,
    pt.y,
    radiusWorld * scale * cam.unitW * 0.62,
    radiusWorld * scale * cam.unitH * 0.62,
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();
  ctx.restore();
}

function drawTutorialTargetHighlights(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  target: CanvasHighlightTarget,
  realTimeSec: number
): void {
  if (!target || target === 'hud_budget_order') return;
  if (target === 'press') {
    drawTutorialPulseRing(ctx, cam, 2.8, 2.8, 1.45, realTimeSec);
  } else if (target === 'assembly') {
    drawTutorialPulseRing(ctx, cam, 7.2, 2.8, 1.35, realTimeSec);
  } else if (target === 'packaging') {
    drawTutorialPulseRing(ctx, cam, 7.8, 7.3, 1.4, realTimeSec);
  } else if (target === 'all_machines') {
    drawTutorialPulseRing(ctx, cam, 2.8, 2.8, 1.35, realTimeSec);
    drawTutorialPulseRing(ctx, cam, 7.2, 2.8, 1.25, realTimeSec);
    drawTutorialPulseRing(ctx, cam, 7.8, 7.3, 1.3, realTimeSec);
  } else if (target === 'employees') {
    Object.values(engine.workers).forEach((w) => {
      drawTutorialPulseRing(ctx, cam, w.x, w.y, 0.68, realTimeSec);
    });
  } else if (target === 'dock') {
    drawTutorialPulseRing(ctx, cam, 10.5, 7.4, 1.35, realTimeSec);
  }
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
    { id: 'press', wx: 2.81, wy: 2.93, wz: 3.3, accent: '#eba030' },
    { id: 'assembly', wx: 7.21, wy: 3.03, wz: 2.68, accent: '#4ab2d4' },
    { id: 'packaging', wx: 7.86, wy: 7.3, wz: 2.65, accent: '#42ba84' },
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
  const opHalls = new Set(getOperationalBays(engine.management.facilities).map((h) => h.id));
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
  const fontSize = Math.max(10, Math.round(11.5 * cam.zoom));
  ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(label).width;
  const dotR = Math.max(2.8, 3.4 * cam.zoom);
  const padX = Math.max(6, 7.5 * cam.zoom);
  const gap = Math.max(4, 5 * cam.zoom);
  const boxW = textW + padX * 2 + dotR * 2 + gap;
  const boxH = Math.max(18, 22 * cam.zoom);

  const isLightPlate = textColor === '#0f172a' || textColor === '#1e293b';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = isLightPlate
    ? isSelected
      ? '#ffffff'
      : 'rgba(255, 253, 247, 0.95)'
    : isSelected
      ? 'rgba(15, 23, 42, 0.94)'
      : 'rgba(30, 41, 59, 0.88)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = isSelected ? 2 : 1.3;
  ctx.beginPath();
  ctx.roundRect(px - boxW * 0.5, py - boxH * 0.5, boxW, boxH, 6);
  ctx.fill();
  ctx.shadowColor = 'transparent';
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
    tint = 'rgba(30, 58, 108, 0.055)';
  } else if (shiftPhase.id === 'shift_handover' || shiftPhase.id === 'closing') {
    tint = 'rgba(251, 191, 36, 0.032)';
  }
  if (!tint) return;
  ctx.save();
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

