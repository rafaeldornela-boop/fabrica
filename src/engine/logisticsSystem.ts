import { isEmployeeAvailableForDuty, resolveEmployeeCapability } from './employeeEngine';
import {
  shortestAngleDiff,
  stepCorridorWalker,
  stepSteeredForklift,
} from './pathfinding';
import {
  appendWarehouseHistory,
  syncWarehouseMirrors,
} from './warehouseSystem';
import {
  EmployeeState,
  ForkliftState,
  LogisticsMaterialKind,
  LogisticsTask,
  LogisticsTaskPriority,
  LogisticsTransportMode,
  LogisticsZoneId,
  LogisticsZonesState,
  ManagementState,
  ProductId,
  TimelineEvent,
} from './types';

export const LOGISTICS_ZONE_COORDS: Record<LogisticsZoneId, { x: number; y: number }> = {
  receiving_dock: { x: 9.55, y: 9.35 },
  general_warehouse: { x: 1.48, y: 3.15 },
  production_line: { x: 2.22, y: 3.75 },
  intermediate_buffer: { x: 5.5, y: 5.15 },
  production_output: { x: 8.85, y: 7.45 },
  expedition: { x: 10.22, y: 7.45 },
  truck: { x: 9.95, y: 9.58 },
};

export const LOGISTICS_ZONE_LABELS: Record<LogisticsZoneId, string> = {
  receiving_dock: 'Doca de recebimento',
  general_warehouse: 'Almoxarifado geral',
  production_line: 'Entrada da linha (P-01)',
  intermediate_buffer: 'Pulmão intermediário',
  production_output: 'Saída da embalagem (E-03)',
  expedition: 'Expedição',
  truck: 'Caminhão na doca',
};

export const FORKLIFT_PARK_COORDS = { x: 3.55, y: 5.46 };

export function createInitialLogisticsZones(initialRaw = 118): LogisticsZonesState {
  const stagedAtLine = Math.min(initialRaw, 48);
  const warehouseRaw = Math.max(0, initialRaw - stagedAtLine);
  return {
    receivingDockRaw: 0,
    warehouseRaw,
    lineInputRaw: stagedAtLine,
    intermediateOverflow: 0,
    packagingOutputBoxes: 0,
    expeditionBoxes: 0,
    truckCargoBoxes: 0,
    warehouseFinishedBoxes: 0,
  };
}

export function createInitialForkliftState(): ForkliftState {
  return {
    available: true,
    operatorEmployeeId: null,
    operatorName: null,
    activeTaskId: null,
    x: FORKLIFT_PARK_COORDS.x,
    y: FORKLIFT_PARK_COORDS.y,
    targetX: FORKLIFT_PARK_COORDS.x,
    targetY: FORKLIFT_PARK_COORDS.y,
    dirX: 1,
    dirY: 0,
    headingAngle: 0,
    speed: 0,
    wheelPhase: 0,
    forkZ: 0.1,
    carryingMaterial: null,
    carryingQuantity: 0,
    phase: 'idle',
    visualState: 'IDLE',
    parkX: FORKLIFT_PARK_COORDS.x,
    parkY: FORKLIFT_PARK_COORDS.y,
  };
}

export function getZoneLabel(zone: LogisticsZoneId): string {
  return LOGISTICS_ZONE_LABELS[zone];
}

export function getMaterialLabel(material: LogisticsMaterialKind): string {
  switch (material) {
    case 'raw_material':
      return 'matéria-prima';
    case 'finished_goods':
      return 'caixas acabadas';
    case 'intermediate_parts':
      return 'lote intermediário';
  }
}

export function canOperateForklift(employee: EmployeeState): boolean {
  if (!employee.active || !isEmployeeAvailableForDuty(employee)) return false;
  if (employee.certifications.includes('Operação de empilhadeira')) return true;
  const comp = employee.competencies;
  if (!comp) return employee.skill >= 68;
  return comp.operation >= 62 && comp.safety >= 58 && comp.organization >= 54;
}

export interface CarrierProfile {
  mode: LogisticsTransportMode;
  capacity: number;
  moveSpeed: number;
  loadDurationMin: number;
  unloadDurationMin: number;
}

export function computeCarrierProfile(
  employee: EmployeeState,
  mode: LogisticsTransportMode
): CarrierProfile {
  const cap = resolveEmployeeCapability(employee, { activity: 'production' });
  const orgFactor = ((employee.competencies?.organization ?? 55) - 50) * 0.004;
  const safetyFactor = ((employee.competencies?.safety ?? 55) - 50) * 0.003;
  const speedScale = Math.max(0.75, Math.min(1.35, cap.speedMultiplier + orgFactor));

  if (mode === 'forklift') {
    const certifiedBonus = employee.certifications.includes('Operação de empilhadeira') ? 4 : 0;
    return {
      mode: 'forklift',
      capacity: Math.round(18 + certifiedBonus + Math.max(0, safetyFactor * 16)),
      moveSpeed: 3.1 * speedScale,
      loadDurationMin: Math.max(0.65, 1.15 / speedScale),
      unloadDurationMin: Math.max(0.55, 0.95 / speedScale),
    };
  }

  return {
    mode: 'manual',
    capacity: Math.max(4, Math.min(6, Math.round(4 + speedScale * 1.4))),
    moveSpeed: 1.55 * speedScale,
    loadDurationMin: Math.max(0.9, 1.45 / speedScale),
    unloadDurationMin: Math.max(0.8, 1.25 / speedScale),
  };
}

function getInTransitRaw(state: ManagementState): number {
  let total = 0;
  for (const task of state.logisticsTasks) {
    if (
      task.material === 'raw_material' &&
      (task.status === 'transporting' || task.status === 'unloading')
    ) {
      total += task.loadedQuantity;
    }
  }
  return total;
}

function getInTransitFinished(state: ManagementState): number {
  let total = 0;
  for (const task of state.logisticsTasks) {
    if (
      task.material === 'finished_goods' &&
      (task.status === 'transporting' || task.status === 'unloading')
    ) {
      total += task.loadedQuantity;
    }
  }
  return total;
}

/**
 * Mantém as zonas físicas sincronizadas com os totais quando alterados externamente
 * (ex.: bônus ou testes que ajustam rawMaterial / finishedGoods diretamente),
 * sem teletransportar cargas que já estão em zonas específicas.
 */
export function syncLogisticsZonesWithTotals(state: ManagementState): void {
  const z = state.logisticsZones;
  const inTransitRaw = getInTransitRaw(state);
  const zonedRaw = z.receivingDockRaw + z.warehouseRaw + z.lineInputRaw + inTransitRaw;
  const rawDiff = state.rawMaterial - zonedRaw;

  if (rawDiff > 0.05) {
    // Se a linha estiver zerada e houve recarga externa direta, abastece uma parcela inicial e o resto vai ao almoxarifado.
    if (z.lineInputRaw <= 0.1 && z.warehouseRaw <= 0.1 && z.receivingDockRaw <= 0.1) {
      const toLine = Math.min(rawDiff, 36);
      z.lineInputRaw += toLine;
      z.warehouseRaw += rawDiff - toLine;
    } else {
      z.warehouseRaw += rawDiff;
    }
  } else if (rawDiff < -0.05) {
    let toRemove = -rawDiff;
    const fromLine = Math.min(z.lineInputRaw, toRemove);
    z.lineInputRaw -= fromLine;
    toRemove -= fromLine;
    const fromWh = Math.min(z.warehouseRaw, toRemove);
    z.warehouseRaw -= fromWh;
    toRemove -= fromWh;
    const fromDock = Math.min(z.receivingDockRaw, toRemove);
    z.receivingDockRaw -= fromDock;
  }

  const inTransitFin = getInTransitFinished(state);
  const zonedFin =
    z.packagingOutputBoxes +
    z.expeditionBoxes +
    z.warehouseFinishedBoxes +
    z.truckCargoBoxes +
    inTransitFin;
  const finDiff = state.finishedGoods - zonedFin;

  if (finDiff > 0.05) {
    z.expeditionBoxes += finDiff;
  } else if (finDiff < -0.05) {
    let toRemove = -finDiff;
    const fromTruck = Math.min(z.truckCargoBoxes, toRemove);
    z.truckCargoBoxes -= fromTruck;
    toRemove -= fromTruck;
    const fromExp = Math.min(z.expeditionBoxes, toRemove);
    z.expeditionBoxes -= fromExp;
    toRemove -= fromExp;
    const fromWh = Math.min(z.warehouseFinishedBoxes, toRemove);
    z.warehouseFinishedBoxes -= fromWh;
    toRemove -= fromWh;
    const fromOut = Math.min(z.packagingOutputBoxes, toRemove);
    z.packagingOutputBoxes -= fromOut;
  }
}

export function getAvailableInZone(
  zones: LogisticsZonesState,
  zone: LogisticsZoneId,
  material: LogisticsMaterialKind
): number {
  if (material === 'raw_material') {
    if (zone === 'receiving_dock') return zones.receivingDockRaw;
    if (zone === 'general_warehouse') return zones.warehouseRaw;
    if (zone === 'production_line') return zones.lineInputRaw;
    return 0;
  }
  if (material === 'intermediate_parts') {
    if (zone === 'intermediate_buffer') return zones.intermediateOverflow;
    if (zone === 'production_output') return zones.packagingOutputBoxes;
    return 0;
  }
  // finished_goods
  if (zone === 'production_output') return zones.packagingOutputBoxes;
  if (zone === 'expedition') return zones.expeditionBoxes;
  if (zone === 'general_warehouse') return zones.warehouseFinishedBoxes;
  if (zone === 'truck') return zones.truckCargoBoxes;
  return 0;
}

function adjustZoneStock(
  zones: LogisticsZonesState,
  zone: LogisticsZoneId,
  material: LogisticsMaterialKind,
  delta: number
): void {
  if (material === 'raw_material') {
    if (zone === 'receiving_dock') zones.receivingDockRaw = Math.max(0, zones.receivingDockRaw + delta);
    else if (zone === 'general_warehouse') zones.warehouseRaw = Math.max(0, zones.warehouseRaw + delta);
    else if (zone === 'production_line') zones.lineInputRaw = Math.max(0, zones.lineInputRaw + delta);
    return;
  }
  if (material === 'intermediate_parts') {
    if (zone === 'intermediate_buffer') zones.intermediateOverflow = Math.max(0, zones.intermediateOverflow + delta);
    else if (zone === 'general_warehouse') zones.warehouseFinishedBoxes = Math.max(0, zones.warehouseFinishedBoxes + delta);
    else if (zone === 'production_output') zones.packagingOutputBoxes = Math.max(0, zones.packagingOutputBoxes + delta);
    return;
  }
  // finished_goods
  if (zone === 'production_output') zones.packagingOutputBoxes = Math.max(0, zones.packagingOutputBoxes + delta);
  else if (zone === 'expedition') zones.expeditionBoxes = Math.max(0, zones.expeditionBoxes + delta);
  else if (zone === 'general_warehouse') zones.warehouseFinishedBoxes = Math.max(0, zones.warehouseFinishedBoxes + delta);
  else if (zone === 'truck') zones.truckCargoBoxes = Math.max(0, zones.truckCargoBoxes + delta);
}

export function createLogisticsTask(
  state: ManagementState,
  params: {
    origin: LogisticsZoneId;
    destination: LogisticsZoneId;
    material: LogisticsMaterialKind;
    quantity: number;
    priority: LogisticsTaskPriority;
    absNow: number;
    productId?: ProductId;
    prioritizedBySupervisor?: boolean;
    supervisorNote?: string;
  }
): LogisticsTask {
  const task: LogisticsTask = {
    id: `LOG-${String(state.nextLogisticsTaskSeq++).padStart(3, '0')}`,
    origin: params.origin,
    destination: params.destination,
    material: params.material,
    productId: params.productId ?? state.currentProduct,
    quantity: Math.max(1, Math.round(params.quantity)),
    loadedQuantity: 0,
    priority: params.priority,
    status: 'queued',
    mode: 'forklift',
    assignedEmployeeId: null,
    createdAtMin: params.absNow,
    startedAtMin: null,
    completedAtMin: null,
    stageElapsedMin: 0,
    stageDurationMin: 1,
    prioritizedBySupervisor: params.prioritizedBySupervisor,
    supervisorNote: params.supervisorNote,
  };
  state.logisticsTasks.push(task);
  if (state.logisticsTasks.length > 48) {
    const active = state.logisticsTasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled');
    const done = state.logisticsTasks.filter((t) => t.status === 'completed' || t.status === 'cancelled').slice(-18);
    state.logisticsTasks = [...done, ...active];
  }
  return task;
}

function hasOpenTaskForRoute(
  state: ManagementState,
  origin: LogisticsZoneId,
  destination: LogisticsZoneId,
  material: LogisticsMaterialKind
): LogisticsTask | undefined {
  return state.logisticsTasks.find(
    (t) =>
      t.origin === origin &&
      t.destination === destination &&
      t.material === material &&
      t.status !== 'completed' &&
      t.status !== 'cancelled'
  );
}

export function generateDemandLogisticsTasks(
  state: ManagementState,
  absNow: number
): void {
  const z = state.logisticsZones;

  // 1. Caminhão em fase de carregamento físico: Expedição (ou saída/almoxarifado) -> Caminhão
  if (state.trip.active && state.trip.phase === 'loading') {
    const planned = state.trip.plannedLoadBoxes ?? 0;
    const loaded = state.trip.loadedBoxes ?? 0;
    const remainingToLoad = Math.max(0, Math.ceil(planned - loaded));

    if (remainingToLoad > 0) {
      // Primeiro puxa da expedição para o caminhão
      if (z.expeditionBoxes >= 1 && !hasOpenTaskForRoute(state, 'expedition', 'truck', 'finished_goods')) {
        createLogisticsTask(state, {
          origin: 'expedition',
          destination: 'truck',
          material: 'finished_goods',
          quantity: Math.min(remainingToLoad, Math.floor(z.expeditionBoxes), 24),
          priority: 'urgent',
          absNow,
        });
      }
      // Se ainda faltar carga e houver caixas na saída da embalagem, traz rápido para expedição
      if (
        z.expeditionBoxes < remainingToLoad &&
        z.packagingOutputBoxes >= 1 &&
        !hasOpenTaskForRoute(state, 'production_output', 'expedition', 'finished_goods')
      ) {
        createLogisticsTask(state, {
          origin: 'production_output',
          destination: 'expedition',
          material: 'finished_goods',
          quantity: Math.min(Math.floor(z.packagingOutputBoxes), 20),
          priority: 'urgent',
          absNow,
        });
      }
      // Se houver caixas estocadas no almoxarifado geral, traz para o caminhão
      if (
        z.expeditionBoxes < remainingToLoad &&
        z.warehouseFinishedBoxes >= 1 &&
        !hasOpenTaskForRoute(state, 'general_warehouse', 'truck', 'finished_goods')
      ) {
        createLogisticsTask(state, {
          origin: 'general_warehouse',
          destination: 'truck',
          material: 'finished_goods',
          quantity: Math.min(remainingToLoad, Math.floor(z.warehouseFinishedBoxes), 24),
          priority: 'urgent',
          absNow,
        });
      }
    }
  }

  // 2. Doca de recebimento -> Almoxarifado geral (matéria-prima recém-chegada)
  if (
    z.receivingDockRaw >= 1 &&
    !hasOpenTaskForRoute(state, 'receiving_dock', 'general_warehouse', 'raw_material')
  ) {
    createLogisticsTask(state, {
      origin: 'receiving_dock',
      destination: 'general_warehouse',
      material: 'raw_material',
      quantity: Math.min(Math.ceil(z.receivingDockRaw), 26),
      priority: z.lineInputRaw < 18 || z.receivingDockRaw >= 30 ? 'high' : 'normal',
      absNow,
    });
  }

  // 3. Almoxarifado geral -> Linha de produção (Prensa P-01)
  if (z.lineInputRaw < 18 && z.warehouseRaw >= 1) {
    const needed = Math.min(Math.ceil(44 - z.lineInputRaw), Math.ceil(z.warehouseRaw), 26);
    const desiredPriority: LogisticsTaskPriority = z.lineInputRaw <= 10 ? 'urgent' : 'high';
    const existingQueued = state.logisticsTasks.find(
      (t) =>
        t.status === 'queued' &&
        t.origin === 'general_warehouse' &&
        t.destination === 'production_line' &&
        t.material === 'raw_material'
    );
    if (existingQueued) {
      if (priorityRank(desiredPriority) > priorityRank(existingQueued.priority)) {
        existingQueued.priority = desiredPriority;
      }
      existingQueued.quantity = Math.max(existingQueued.quantity, needed);
    } else if (
      needed >= 1 &&
      !hasOpenTaskForRoute(state, 'general_warehouse', 'production_line', 'raw_material')
    ) {
      createLogisticsTask(state, {
        origin: 'general_warehouse',
        destination: 'production_line',
        material: 'raw_material',
        quantity: needed,
        priority: desiredPriority,
        absNow,
      });
    }
  }

  // 4. Saída da embalagem -> Expedição (expansão e produção paralela elevam cadência logística)
  const expansionScale = state.expansionLevel + state.installedAuxMachines.filter((m) => m.installRemainingMin <= 0).length;
  const outputThreshold = expansionScale >= 1 ? 3 : 4;
  if (z.packagingOutputBoxes >= outputThreshold) {
    const desiredQty = Math.min(Math.floor(z.packagingOutputBoxes), expansionScale >= 1 ? 24 : 20);
    const desiredPriority: LogisticsTaskPriority =
      z.packagingOutputBoxes >= 14 ? 'urgent' : z.packagingOutputBoxes >= 9 ? 'high' : 'normal';
    const existingQueued = state.logisticsTasks.find(
      (t) =>
        t.status === 'queued' &&
        t.origin === 'production_output' &&
        t.destination === 'expedition' &&
        t.material === 'finished_goods'
    );
    if (existingQueued) {
      if (priorityRank(desiredPriority) > priorityRank(existingQueued.priority)) {
        existingQueued.priority = desiredPriority;
      }
      existingQueued.quantity = Math.max(existingQueued.quantity, desiredQty);
    } else if (!hasOpenTaskForRoute(state, 'production_output', 'expedition', 'finished_goods')) {
      createLogisticsTask(state, {
        origin: 'production_output',
        destination: 'expedition',
        material: 'finished_goods',
        quantity: desiredQty,
        priority: desiredPriority,
        absNow,
      });
    }
  }
  if (state.warehouse && expansionScale >= 1 && (z.receivingDockRaw >= 18 || z.packagingOutputBoxes >= 14)) {
    state.warehouse.aisleCongested = true;
  }

  // 5. Pulmão intermediário cheio -> Almoxarifado geral
  if (
    z.intermediateOverflow >= 4 &&
    !hasOpenTaskForRoute(state, 'intermediate_buffer', 'general_warehouse', 'intermediate_parts')
  ) {
    createLogisticsTask(state, {
      origin: 'intermediate_buffer',
      destination: 'general_warehouse',
      material: 'intermediate_parts',
      quantity: Math.min(Math.floor(z.intermediateOverflow), 18),
      priority: z.intermediateOverflow >= 10 ? 'high' : 'normal',
      absNow,
    });
  }

  // 6. Expedição lotada sem caminhão carregando -> Almoxarifado geral
  if (
    z.expeditionBoxes >= 32 &&
    !(state.trip.active && state.trip.phase === 'loading') &&
    !hasOpenTaskForRoute(state, 'expedition', 'general_warehouse', 'finished_goods')
  ) {
    createLogisticsTask(state, {
      origin: 'expedition',
      destination: 'general_warehouse',
      material: 'finished_goods',
      quantity: Math.min(Math.floor(z.expeditionBoxes - 20), 20),
      priority: 'normal',
      absNow,
    });
  }
}

function priorityRank(priority: LogisticsTaskPriority): number {
  return priority === 'urgent' ? 3 : priority === 'high' ? 2 : 1;
}

function isEmployeeEligibleForLogistics(
  employee: EmployeeState,
  activeShift: 1 | 2 | 3,
  absNow: number,
  trainingIds: Set<string>
): boolean {
  if (!employee.active || employee.shift !== activeShift) return false;
  if (!isEmployeeAvailableForDuty(employee)) return false;
  if (trainingIds.has(employee.id)) return false;
  if (employee.refusingUntilMin > absNow) return false;
  if ((employee.breakBehavior ?? 'working') !== 'working') return false;
  if (employee.activeLogisticsTaskId) return false;
  if (employee.activeTicketId) return false;
  // Apenas operadores comuns (ou faxineiros sem máquina em tarefa manual leve) assumem transporte;
  // nunca cria cargo separado nem sequestra supervisor/mecânico/administrativo.
  return employee.role === 'operator';
}

export function pickLogisticsCarrier(
  state: ManagementState,
  task: LogisticsTask,
  absNow: number
): { employee: EmployeeState; mode: LogisticsTransportMode } | null {
  const trainingIds = new Set(state.trainingAssignments.map((item) => item.employeeId));
  const candidates = state.employees.filter((emp) =>
    isEmployeeEligibleForLogistics(emp, state.activeShift, absNow, trainingIds)
  );
  if (candidates.length === 0) return null;

  const forkliftFree = state.forklift.available && !state.forklift.activeTaskId;

  // 1) Preferir operadores sem máquina fixa (equipe de apoio/logística do próprio cargo Operador).
  // Só interrompe um operador fixo de máquina se a tarefa for urgente/alta ou priorizada pelo supervisor.
  const unassigned = candidates.filter((emp) => emp.assignedMachineId === null);
  const pool =
    unassigned.length > 0
      ? unassigned
      : task.priority === 'urgent' || task.priority === 'high' || task.prioritizedBySupervisor
        ? candidates
        : [];

  if (pool.length === 0) return null;

  const scored = pool
    .map((emp) => {
      const canForklift = forkliftFree && canOperateForklift(emp);
      const mode: LogisticsTransportMode = canForklift ? 'forklift' : 'manual';
      let score = 0;
      if (emp.assignedMachineId === null) score += 60;
      if (canForklift) score += 35;
      if (emp.certifications.includes('Operação de empilhadeira')) score += 18;
      score += (emp.competencies?.organization ?? 50) * 0.25;
      score += (emp.competencies?.operation ?? 50) * 0.2;
      if (emp.assignedMachineId === 'packaging' && (task.origin === 'production_output' || task.origin === 'expedition')) {
        score += 12;
      }
      if (emp.assignedMachineId === 'press' && task.destination === 'production_line') {
        score += 10;
      }
      return { emp, mode, score };
    })
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  return best ? { employee: best.emp, mode: best.mode } : null;
}

export function resetForkliftToIdle(state: ManagementState): void {
  state.forklift.available = true;
  state.forklift.operatorEmployeeId = null;
  state.forklift.operatorName = null;
  state.forklift.activeTaskId = null;
  state.forklift.carryingMaterial = null;
  state.forklift.carryingQuantity = 0;
  state.forklift.carryingProductId = undefined;
  state.forklift.phase = 'idle';
  state.forklift.visualState = 'IDLE';
  state.forklift.speed = 0;
  state.forklift.targetX = state.forklift.x;
  state.forklift.targetY = state.forklift.y;
  state.forklift.forkZ = 0.08;
}

export function releaseEmployeeFromLogistics(
  state: ManagementState,
  employee: EmployeeState
): void {
  if (
    state.forklift.operatorEmployeeId === employee.id ||
    (employee.activeLogisticsTaskId &&
      state.forklift.activeTaskId === employee.activeLogisticsTaskId)
  ) {
    // Operador estaciona e desce no ponto atual; empilhadeira nunca anda sozinha sem operador.
    resetForkliftToIdle(state);
  }
  employee.activeLogisticsTaskId = null;
  employee.logisticsActionLabel = null;
  employee.carryingMaterial = null;
  employee.carryingQuantity = 0;
  employee.logisticsTargetX = undefined;
  employee.logisticsTargetY = undefined;
}

/**
 * Interrompe com segurança uma tarefa de logística em andamento:
 * devolve carga carregada à origem sem perda de estoque, libera a empilhadeira mesmo
 * se o funcionário já tiver sido desligado, e retorna a tarefa à fila.
 */
export function abortLogisticsTaskAndReturnCargo(
  state: ManagementState,
  task: LogisticsTask,
  employee?: EmployeeState | null
): void {
  if (task.loadedQuantity > 0) {
    adjustZoneStock(state.logisticsZones, task.origin, task.material, task.loadedQuantity);
    task.loadedQuantity = 0;
  }
  if (
    state.forklift.activeTaskId === task.id ||
    (employee && state.forklift.operatorEmployeeId === employee.id)
  ) {
    resetForkliftToIdle(state);
  }
  if (employee) {
    employee.activeLogisticsTaskId = null;
    employee.logisticsActionLabel = null;
    employee.carryingMaterial = null;
    employee.carryingQuantity = 0;
    employee.logisticsTargetX = undefined;
    employee.logisticsTargetY = undefined;
  }
  task.assignedEmployeeId = null;
  task.assignedEmployeeName = undefined;
  if (task.status !== 'completed' && task.status !== 'cancelled') {
    task.status = 'queued';
  }
  task.stageElapsedMin = 0;
}

export function assignLogisticsTaskToCarrier(
  state: ManagementState,
  task: LogisticsTask,
  carrier: { employee: EmployeeState; mode: LogisticsTransportMode },
  absNow: number,
  workerCoordsByLinkedId?: Partial<Record<string, { x: number; y: number }>>
): void {
  const { employee, mode } = carrier;
  const profile = computeCarrierProfile(employee, mode);
  const originCoords = LOGISTICS_ZONE_COORDS[task.origin];

  task.mode = mode;
  task.assignedEmployeeId = employee.id;
  task.assignedEmployeeName = employee.name;
  task.startedAtMin = absNow;
  task.stageElapsedMin = 0;
  task.stageDurationMin = profile.loadDurationMin;

  employee.activeLogisticsTaskId = task.id;

  if (mode === 'forklift') {
    const linked = employee.linkedWorkerId ? workerCoordsByLinkedId?.[employee.linkedWorkerId] : undefined;
    const empX = linked?.x ?? employee.worldX ?? state.forklift.x;
    const empY = linked?.y ?? employee.worldY ?? state.forklift.y;
    employee.worldX = empX;
    employee.worldY = empY;

    state.forklift.available = false;
    state.forklift.operatorEmployeeId = employee.id;
    state.forklift.operatorName = employee.name;
    state.forklift.activeTaskId = task.id;

    const distToForklift = Math.hypot(state.forklift.x - empX, state.forklift.y - empY);
    if (distToForklift <= 0.45) {
      // Já está junto à empilhadeira: embarca imediatamente sem teleporte
      task.status = 'moving_to_origin';
      state.forklift.phase = 'to_origin';
      state.forklift.targetX = originCoords.x;
      state.forklift.targetY = originCoords.y;
      employee.worldX = state.forklift.x;
      employee.worldY = state.forklift.y;
      employee.logisticsTargetX = originCoords.x;
      employee.logisticsTargetY = originCoords.y;
      employee.logisticsActionLabel = `Empilhadeira indo para ${getZoneLabel(task.origin)}`;
    } else {
      // Caminha fisicamente até a empilhadeira estacionada antes de assumir a direção
      task.status = 'assigned';
      state.forklift.phase = 'boarding';
      state.forklift.targetX = state.forklift.x;
      state.forklift.targetY = state.forklift.y;
      employee.logisticsTargetX = state.forklift.x;
      employee.logisticsTargetY = state.forklift.y;
      employee.logisticsActionLabel = 'Indo até a empilhadeira';
    }
  } else {
    task.status = 'moving_to_origin';
    employee.logisticsTargetX = originCoords.x;
    employee.logisticsTargetY = originCoords.y;
    employee.logisticsActionLabel = `Indo buscar ${getMaterialLabel(task.material)} em ${getZoneLabel(task.origin)}`;
  }
}

export function prioritizeLogisticsBySupervisor(
  state: ManagementState,
  supervisor: EmployeeState,
  absNow: number
): { prioritizedTask: LogisticsTask | null; summary: string | null } {
  generateDemandLogisticsTasks(state, absNow);

  const queued = state.logisticsTasks
    .filter((t) => t.status === 'queued')
    .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority) || a.createdAtMin - b.createdAtMin);

  const urgentCandidate = queued[0] ?? null;
  if (!urgentCandidate) {
    const activeBottleneck = state.logisticsTasks.find(
      (t) =>
        (t.status === 'assigned' ||
          t.status === 'moving_to_origin' ||
          t.status === 'loading' ||
          t.status === 'transporting' ||
          t.status === 'unloading') &&
        !t.prioritizedBySupervisor
    );
    if (activeBottleneck) {
      activeBottleneck.priority = 'urgent';
      activeBottleneck.prioritizedBySupervisor = true;
      activeBottleneck.supervisorNote = `Acompanhado e priorizado por ${supervisor.name}`;
      return {
        prioritizedTask: activeBottleneck,
        summary: `Acompanhou e deu prioridade ao transporte de ${getMaterialLabel(activeBottleneck.material)} (${getZoneLabel(activeBottleneck.origin)} → ${getZoneLabel(activeBottleneck.destination)}) com ${activeBottleneck.assignedEmployeeName ?? 'equipe'}.`,
      };
    }
    return { prioritizedTask: null, summary: null };
  }

  urgentCandidate.priority = 'urgent';
  urgentCandidate.prioritizedBySupervisor = true;
  urgentCandidate.supervisorNote = `Priorizado por ${supervisor.name}`;

  const carrier = pickLogisticsCarrier(state, urgentCandidate, absNow);
  if (carrier) {
    assignLogisticsTaskToCarrier(state, urgentCandidate, carrier, absNow);
    return {
      prioritizedTask: urgentCandidate,
      summary: `Direcionou ${carrier.employee.name} (${carrier.mode === 'forklift' ? 'empilhadeira' : 'transporte manual'}) para mover ${getMaterialLabel(urgentCandidate.material)} de ${getZoneLabel(urgentCandidate.origin)} até ${getZoneLabel(urgentCandidate.destination)}.`,
    };
  }

  return {
    prioritizedTask: urgentCandidate,
    summary: `Priorizou transporte de ${getZoneLabel(urgentCandidate.origin)} para ${getZoneLabel(urgentCandidate.destination)}, aguardando operador livre.`,
  };
}

function movePointToward(
  x: number,
  y: number,
  tx: number,
  ty: number,
  maxStep: number
): { x: number; y: number; dx: number; dy: number; arrived: boolean } {
  const dx = tx - x;
  const dy = ty - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= Math.max(0.18, maxStep)) {
    return { x: tx, y: ty, dx, dy, arrived: true };
  }
  return {
    x: x + (dx / dist) * maxStep,
    y: y + (dy / dist) * maxStep,
    dx,
    dy,
    arrived: false,
  };
}

export function stepPhysicalLogistics(
  state: ManagementState,
  dt: number,
  elapsedMin: number,
  absNow: number,
  emit: (event: Omit<TimelineEvent, 'id'>) => void,
  workerCoordsByLinkedId?: Partial<Record<string, { x: number; y: number }>>
): void {
  syncLogisticsZonesWithTotals(state);
  generateDemandLogisticsTasks(state, absNow);

  // 1) Despachar tarefas na fila por prioridade
  const queuedTasks = state.logisticsTasks
    .filter((t) => t.status === 'queued')
    .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority) || a.createdAtMin - b.createdAtMin);

  for (const task of queuedTasks) {
    const avail = getAvailableInZone(state.logisticsZones, task.origin, task.material);
    if (avail < 0.5) {
      task.status = 'cancelled';
      task.completedAtMin = absNow;
      continue;
    }
    if (task.priority === 'normal' && absNow - task.createdAtMin >= 18) {
      task.priority = 'high';
    }
    const carrier = pickLogisticsCarrier(state, task, absNow);
    if (!carrier) continue;
    assignLogisticsTaskToCarrier(state, task, carrier, absNow, workerCoordsByLinkedId);
  }

  // 2) Avançar tarefas em andamento
  const activeTasks = state.logisticsTasks.filter(
    (t) =>
      t.status === 'assigned' ||
      t.status === 'moving_to_origin' ||
      t.status === 'loading' ||
      t.status === 'transporting' ||
      t.status === 'unloading'
  );

  for (const task of activeTasks) {
    const emp = state.employees.find((e) => e.id === task.assignedEmployeeId && e.active);
    const unavailable =
      !emp ||
      !isEmployeeAvailableForDuty(emp) ||
      emp.shift !== state.activeShift ||
      emp.refusingUntilMin > absNow ||
      (emp.breakBehavior ?? 'working') !== 'working';

    if (unavailable) {
      // Devolve material à origem sem sumiço, libera empilhadeira mesmo se !emp e devolve tarefa à fila
      abortLogisticsTaskAndReturnCargo(state, task, emp);
      continue;
    }

    const profile = computeCarrierProfile(emp, task.mode);
    const originCoords = LOGISTICS_ZONE_COORDS[task.origin];
    const destCoords = LOGISTICS_ZONE_COORDS[task.destination];

    if (task.mode === 'manual') {
      emp.condition.sleep = Math.min(100, emp.condition.sleep + dt * 0.14);
      emp.condition.discomfort = Math.min(100, emp.condition.discomfort + dt * 0.12);
    }

    if (task.status === 'assigned') {
      // Operador caminha pelos corredores até a empilhadeira antes de embarcar
      const linked = emp.linkedWorkerId ? workerCoordsByLinkedId?.[emp.linkedWorkerId] : undefined;
      const curX = linked?.x ?? emp.worldX ?? state.forklift.x;
      const curY = linked?.y ?? emp.worldY ?? state.forklift.y;
      const walked = stepCorridorWalker({
        x: curX,
        y: curY,
        targetX: state.forklift.x,
        targetY: state.forklift.y,
        facingAngle: emp.facingAngle ?? 0,
        walkCycle: emp.walkCycle ?? 0,
        maxSpeed: 1.95,
        dt,
      });
      emp.worldX = walked.x;
      emp.worldY = walked.y;
      emp.facingAngle = walked.facingAngle;
      emp.walkCycle = walked.walkCycle;
      emp.logisticsTargetX = state.forklift.x;
      emp.logisticsTargetY = state.forklift.y;
      state.forklift.phase = 'boarding';
      state.forklift.visualState = 'IDLE';
      if (walked.arrived) {
        task.status = 'moving_to_origin';
        state.forklift.phase = 'to_origin';
        state.forklift.visualState = 'APPROACH';
        state.forklift.targetX = originCoords.x;
        state.forklift.targetY = originCoords.y;
        emp.worldX = state.forklift.x;
        emp.worldY = state.forklift.y;
        emp.logisticsTargetX = originCoords.x;
        emp.logisticsTargetY = originCoords.y;
        emp.logisticsActionLabel = `Empilhadeira indo para ${getZoneLabel(task.origin)}`;
      }
    } else if (task.status === 'moving_to_origin') {
      if (task.mode === 'forklift') {
        const steered = stepSteeredForklift({
          x: state.forklift.x,
          y: state.forklift.y,
          targetX: originCoords.x,
          targetY: originCoords.y,
          headingAngle: state.forklift.headingAngle ?? 0,
          speed: state.forklift.speed ?? 0,
          wheelPhase: state.forklift.wheelPhase ?? 0,
          maxSpeed: profile.moveSpeed,
          dt,
        });
        state.forklift.x = steered.x;
        state.forklift.y = steered.y;
        state.forklift.headingAngle = steered.headingAngle;
        state.forklift.speed = steered.speed;
        state.forklift.wheelPhase = steered.wheelPhase;
        state.forklift.dirX = Math.cos(steered.headingAngle) >= 0 ? 1 : -1;
        state.forklift.dirY = Math.sin(steered.headingAngle);
        state.forklift.forkZ = 0.09;
        state.forklift.phase = 'to_origin';
        const remOrigin = Math.hypot(originCoords.x - steered.x, originCoords.y - steered.y);
        state.forklift.visualState = remOrigin < 0.85 ? 'ALIGN' : 'APPROACH';
        emp.worldX = steered.x;
        emp.worldY = steered.y;
        emp.facingAngle = steered.headingAngle;
        if (steered.arrived) {
          task.status = 'loading';
          task.stageElapsedMin = 0;
          task.stageDurationMin = profile.loadDurationMin;
          state.forklift.phase = 'loading';
          state.forklift.visualState = 'LOAD';
          state.forklift.speed = 0;
          emp.logisticsActionLabel = `Carregando ${getMaterialLabel(task.material)} em ${getZoneLabel(task.origin)}`;
        }
      } else {
        const linked = emp.linkedWorkerId ? workerCoordsByLinkedId?.[emp.linkedWorkerId] : undefined;
        const curX = linked?.x ?? emp.worldX ?? originCoords.x;
        const curY = linked?.y ?? emp.worldY ?? originCoords.y;
        const walked = stepCorridorWalker({
          x: curX,
          y: curY,
          targetX: originCoords.x,
          targetY: originCoords.y,
          facingAngle: emp.facingAngle ?? 0,
          walkCycle: emp.walkCycle ?? 0,
          maxSpeed: profile.moveSpeed,
          dt,
        });
        emp.worldX = walked.x;
        emp.worldY = walked.y;
        emp.facingAngle = walked.facingAngle;
        emp.walkCycle = walked.walkCycle;
        emp.logisticsTargetX = originCoords.x;
        emp.logisticsTargetY = originCoords.y;
        if (walked.arrived) {
          task.status = 'loading';
          task.stageElapsedMin = 0;
          task.stageDurationMin = profile.loadDurationMin;
          emp.logisticsActionLabel = `Pegando ${getMaterialLabel(task.material)} em ${getZoneLabel(task.origin)}`;
        }
      }
    } else if (task.status === 'loading') {
      task.stageElapsedMin += dt;
      const ratio = Math.min(1, task.stageElapsedMin / Math.max(0.2, task.stageDurationMin));
      if (task.mode === 'forklift') {
        state.forklift.phase = 'loading';
        state.forklift.speed = 0;
        // Sub-fases reais: ALIGN -> LOAD (encaixe do garfo) -> LIFT (elevação da carga)
        if (ratio < 0.25) {
          state.forklift.visualState = 'ALIGN';
          state.forklift.forkZ = 0.08;
        } else if (ratio < 0.58) {
          state.forklift.visualState = 'LOAD';
          state.forklift.forkZ = 0.08 + ((ratio - 0.25) / 0.33) * 0.06;
        } else {
          state.forklift.visualState = 'LIFT';
          state.forklift.forkZ = 0.14 + ((ratio - 0.58) / 0.42) * 0.24;
        }
      }
      if (task.stageElapsedMin >= task.stageDurationMin) {
        const avail = getAvailableInZone(state.logisticsZones, task.origin, task.material);
        const take = Math.min(task.quantity, profile.capacity, Math.floor(avail + 0.0001));
        if (take <= 0) {
          task.status = 'cancelled';
          task.completedAtMin = absNow;
          releaseEmployeeFromLogistics(state, emp);
          continue;
        }
        // Retirada física real na origem
        adjustZoneStock(state.logisticsZones, task.origin, task.material, -take);
        task.loadedQuantity = take;
        task.status = 'transporting';
        task.stageElapsedMin = 0;
        emp.carryingMaterial = task.material;
        emp.carryingQuantity = take;
        emp.logisticsTargetX = destCoords.x;
        emp.logisticsTargetY = destCoords.y;
        emp.logisticsActionLabel =
          task.mode === 'forklift'
            ? `Empilhadeira levando ${take} un. para ${getZoneLabel(task.destination)}`
            : `Carregando ${take} un. até ${getZoneLabel(task.destination)}`;

        if (task.mode === 'forklift') {
          state.forklift.carryingMaterial = task.material;
          state.forklift.carryingQuantity = take;
          state.forklift.carryingProductId = task.productId;
          state.forklift.phase = 'to_destination';
          state.forklift.visualState = 'TRANSPORT';
          state.forklift.targetX = destCoords.x;
          state.forklift.targetY = destCoords.y;
          state.forklift.forkZ = 0.32;
        }
      }
    } else if (task.status === 'transporting') {
      if (task.mode === 'forklift') {
        const steered = stepSteeredForklift({
          x: state.forklift.x,
          y: state.forklift.y,
          targetX: destCoords.x,
          targetY: destCoords.y,
          headingAngle: state.forklift.headingAngle ?? 0,
          speed: state.forklift.speed ?? 0,
          wheelPhase: state.forklift.wheelPhase ?? 0,
          maxSpeed: profile.moveSpeed,
          dt,
        });
        state.forklift.x = steered.x;
        state.forklift.y = steered.y;
        state.forklift.headingAngle = steered.headingAngle;
        state.forklift.speed = steered.speed;
        state.forklift.wheelPhase = steered.wheelPhase;
        state.forklift.dirX = Math.cos(steered.headingAngle) >= 0 ? 1 : -1;
        state.forklift.dirY = Math.sin(steered.headingAngle);
        state.forklift.forkZ = 0.28;
        state.forklift.phase = 'to_destination';
        state.forklift.visualState = 'TRANSPORT';
        emp.worldX = steered.x;
        emp.worldY = steered.y;
        emp.facingAngle = steered.headingAngle;
        if (steered.arrived) {
          task.status = 'unloading';
          task.stageElapsedMin = 0;
          task.stageDurationMin = profile.unloadDurationMin;
          state.forklift.phase = 'unloading';
          state.forklift.visualState = 'LOWER';
          state.forklift.speed = 0;
          emp.logisticsActionLabel = `Descarregando em ${getZoneLabel(task.destination)}`;
        }
      } else {
        const linked = emp.linkedWorkerId ? workerCoordsByLinkedId?.[emp.linkedWorkerId] : undefined;
        const curX = linked?.x ?? emp.worldX ?? destCoords.x;
        const curY = linked?.y ?? emp.worldY ?? destCoords.y;
        const walked = stepCorridorWalker({
          x: curX,
          y: curY,
          targetX: destCoords.x,
          targetY: destCoords.y,
          facingAngle: emp.facingAngle ?? 0,
          walkCycle: emp.walkCycle ?? 0,
          maxSpeed: profile.moveSpeed,
          dt,
        });
        emp.worldX = walked.x;
        emp.worldY = walked.y;
        emp.facingAngle = walked.facingAngle;
        emp.walkCycle = walked.walkCycle;
        emp.logisticsTargetX = destCoords.x;
        emp.logisticsTargetY = destCoords.y;
        if (walked.arrived) {
          task.status = 'unloading';
          task.stageElapsedMin = 0;
          task.stageDurationMin = profile.unloadDurationMin;
          emp.logisticsActionLabel = `Descarregando em ${getZoneLabel(task.destination)}`;
        }
      }
    } else if (task.status === 'unloading') {
      task.stageElapsedMin += dt;
      const ratio = Math.min(1, task.stageElapsedMin / Math.max(0.2, task.stageDurationMin));
      if (task.mode === 'forklift') {
        state.forklift.phase = 'unloading';
        state.forklift.speed = 0;
        // Sub-fases reais: LOWER (baixa o garfo) -> UNLOAD (libera palete) -> RETURN (recuo)
        if (ratio < 0.45) {
          state.forklift.visualState = 'LOWER';
          state.forklift.forkZ = Math.max(0.08, 0.28 * (1 - ratio / 0.45));
        } else if (ratio < 0.8) {
          state.forklift.visualState = 'UNLOAD';
          state.forklift.forkZ = 0.08;
        } else {
          state.forklift.visualState = 'RETURN';
          state.forklift.forkZ = 0.08;
        }
      }
      if (task.stageElapsedMin >= task.stageDurationMin) {
        // Entrega física real no destino
        const delivered = task.loadedQuantity;
        adjustZoneStock(state.logisticsZones, task.destination, task.material, delivered);
        if (task.destination === 'truck' && state.trip.active && state.trip.phase === 'loading') {
          state.trip.loadedBoxes = (state.trip.loadedBoxes ?? 0) + delivered;
          const prod: ProductId = task.productId ?? state.currentProduct;
          state.trip.loadedByProduct = state.trip.loadedByProduct ?? {};
          state.trip.loadedByProduct[prod] = (state.trip.loadedByProduct[prod] ?? 0) + delivered;
        }
        task.status = 'completed';
        task.completedAtMin = absNow;
        emp.logisticsTransportCompleted = (emp.logisticsTransportCompleted ?? 0) + 1;
        releaseEmployeeFromLogistics(state, emp);

        if (task.destination === 'truck') {
          emit({
            timeMin: elapsedMin,
            category: 'logistics',
            title: `Carga embarcada no caminhão (${delivered} un.)`,
            description: `${emp.name} carregou ${delivered} caixas no caminhão ${task.mode === 'forklift' ? 'com a empilhadeira' : 'manualmente'}.`,
          });
        } else if (task.origin === 'receiving_dock' && task.destination === 'general_warehouse') {
          syncWarehouseMirrors(state);
          appendWarehouseHistory(state, elapsedMin, {
            type: 'armazenamento',
            responsibleId: emp.id,
            responsibleName: emp.name,
            itemId: 'raw_material',
            quantity: delivered,
            origin: 'Doca de recebimento',
            destination: 'Pallets de matéria-prima (Almoxarifado)',
            note: `${emp.name} (${task.mode === 'forklift' ? 'empilhadeira' : 'manual'}) armazenou ${delivered} un. no almoxarifado.`,
          });
          emit({
            timeMin: elapsedMin,
            category: 'logistics',
            title: `Descarga levada ao almoxarifado (${delivered} un.)`,
            description: `${emp.name} transportou matéria-prima da doca para o almoxarifado geral.`,
          });
        } else if (task.origin === 'general_warehouse' && task.destination === 'production_line') {
          syncWarehouseMirrors(state);
          appendWarehouseHistory(state, elapsedMin, {
            type: 'retirada',
            responsibleId: emp.id,
            responsibleName: emp.name,
            itemId: 'raw_material',
            quantity: delivered,
            origin: 'Almoxarifado geral',
            destination: 'Entrada da linha (P-01)',
            note: `${emp.name} (${task.mode === 'forklift' ? 'empilhadeira' : 'manual'}) abasteceu a linha com ${delivered} un.`,
          });
        }
      }
    }
  }

  // 3) Invariante de segurança: empilhadeira nunca fica travada sem tarefa ativa nem se move sem operador
  if (!state.forklift.available) {
    const activeForkliftTask = state.logisticsTasks.find(
      (t) =>
        t.id === state.forklift.activeTaskId &&
        (t.status === 'assigned' ||
          t.status === 'moving_to_origin' ||
          t.status === 'loading' ||
          t.status === 'transporting' ||
          t.status === 'unloading')
    );
    const activeDriver = state.forklift.operatorEmployeeId
      ? state.employees.find((e) => e.id === state.forklift.operatorEmployeeId && e.active)
      : null;
    if (!activeForkliftTask || !activeDriver) {
      resetForkliftToIdle(state);
    }
  } else if (state.forklift.phase !== 'idle') {
    state.forklift.phase = 'idle';
    state.forklift.visualState = 'IDLE';
    state.forklift.speed = 0;
    state.forklift.operatorEmployeeId = null;
    state.forklift.operatorName = null;
    state.forklift.carryingMaterial = null;
    state.forklift.carryingQuantity = 0;
  }
  void shortestAngleDiff;
}

