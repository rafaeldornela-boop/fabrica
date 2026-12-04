import {
  getExpansionCost,
  getExpansionDuration,
  MAX_EXPANSION_LEVEL,
} from '../engine/factoryLayout';
import {
  InvestigationFinding,
  MachineId,
  ManagementState,
  SimulationSnapshot,
} from '../engine/types';
import { FactoryEnvironmentId } from '../canvas/environments';

export interface PlayerUnlockState {
  basicMaintenanceUnlocked: boolean;
  proposalsUnlocked: boolean;
  dockUnlocked: boolean;
  directivesUnlocked: boolean;
  rdAndProductSwitchUnlocked: boolean;
  structurePlotsUnlocked: boolean;
  advancedMachineActionsUnlocked: boolean;
}

export interface UnlockNoticeItem {
  key: Exclude<keyof PlayerUnlockState, 'basicMaintenanceUnlocked'>;
  title: string;
  description: string;
}

export function getPlayerUnlockState(
  snapshot: SimulationSnapshot,
  options?: { isAuditorMode?: boolean }
): PlayerUnlockState {
  if (options?.isAuditorMode) {
    return {
      basicMaintenanceUnlocked: true,
      proposalsUnlocked: true,
      dockUnlocked: true,
      directivesUnlocked: true,
      rdAndProductSwitchUnlocked: true,
      structurePlotsUnlocked: true,
      advancedMachineActionsUnlocked: true,
    };
  }

  const m = snapshot.management;
  const auto = m.autoHandledSummary;
  const firstProblemResolved =
    m.maintenanceLogs.length > 0 ||
    m.maintenanceTickets.some((t) => t.stage === 'released') ||
    (auto?.facilityRepairs ?? 0) > 0 ||
    (auto?.commissioningGuides ?? 0) > 0 ||
    (auto?.qaResolutions ?? 0) > 0 ||
    (auto?.employeeMediations ?? 0) > 0 ||
    (auto?.warehouseCleanups ?? 0) > 0 ||
    Object.values(snapshot.machines).some((mach) =>
      mach.commissioningChecklist.some((item) => item.done && Boolean(item.completedBy))
    );

  const firstDeliveryDone =
    snapshot.orders.some((o) => o.completedAtMin !== null) ||
    m.contracts.some((c) => c.deliveredUnits > 0 || c.status === 'completed') ||
    m.trip.deliveredAtStops > 0 ||
    m.ledger.some((e) => e.category === 'revenue' && e.amount > 0);

  const severalDaysElapsed = m.companyDay >= 3 || m.shiftCount >= 3;
  const firstExpansionDone = m.expansionLevel >= 1;

  const midGameStarted =
    firstProblemResolved ||
    firstDeliveryDone ||
    m.companyDay >= 2 ||
    firstExpansionDone;

  return {
    basicMaintenanceUnlocked: true,
    proposalsUnlocked: firstProblemResolved,
    dockUnlocked: firstDeliveryDone,
    directivesUnlocked: severalDaysElapsed,
    rdAndProductSwitchUnlocked: firstExpansionDone,
    structurePlotsUnlocked: midGameStarted,
    advancedMachineActionsUnlocked: midGameStarted,
  };
}

export function detectNewlyUnlockedNotices(
  prev: PlayerUnlockState,
  next: PlayerUnlockState
): UnlockNoticeItem[] {
  const notices: UnlockNoticeItem[] = [];
  if (!prev.proposalsUnlocked && next.proposalsUnlocked) {
    notices.push({
      key: 'proposalsUnlocked',
      title: 'Diretoria liberada',
      description: 'Decisões estratégicas da equipe agora aparecem em cartões.',
    });
  }
  if (!prev.dockUnlocked && next.dockUnlocked) {
    notices.push({
      key: 'dockUnlocked',
      title: 'Doca e Contratos liberados',
      description: 'Toque na expedição para aceitar novos contratos e acompanhar entregas.',
    });
  }
  if (!prev.advancedMachineActionsUnlocked && next.advancedMachineActionsUnlocked) {
    notices.push({
      key: 'advancedMachineActionsUnlocked',
      title: 'Recursos técnicos liberados',
      description: 'Checklist de calibração, upgrades e obras externas disponíveis.',
    });
  }
  if (!prev.directivesUnlocked && next.directivesUnlocked) {
    notices.push({
      key: 'directivesUnlocked',
      title: 'Diretrizes da empresa liberadas',
      description: 'Defina prioridades da equipe no botão de controles.',
    });
  }
  if (!prev.rdAndProductSwitchUnlocked && next.rdAndProductSwitchUnlocked) {
    notices.push({
      key: 'rdAndProductSwitchUnlocked',
      title: 'P&D e Troca de Produto liberados',
      description: 'Pesquise novas linhas no laboratório ou troque o produto na máquina.',
    });
  }
  return notices;
}

export type ActionBlockReason = 'locked' | 'cash' | null;

export interface ActionBlockState {
  disabled: boolean;
  reason: ActionBlockReason;
  missingCash: number;
}

export function getActionBlockState(params: {
  cash: number;
  cost?: number;
  locked?: boolean;
}): ActionBlockState {
  const cost = Math.max(0, params.cost ?? 0);
  if (params.locked) {
    return {
      disabled: true,
      reason: 'locked',
      missingCash: Math.max(0, Math.ceil(cost - params.cash)),
    };
  }
  if (cost > 0 && params.cash < cost) {
    return {
      disabled: true,
      reason: 'cash',
      missingCash: Math.ceil(cost - params.cash),
    };
  }
  return {
    disabled: false,
    reason: null,
    missingCash: 0,
  };
}

export interface ExpansionActionState {
  direction: 'east' | 'north' | 'west';
  isWingExpansion: boolean;
  wingLabel: string;
  cost: number;
  durationMin: number;
  isExpanding: boolean;
  remainingMin: number;
  canApprove: boolean;
  blockReason: ActionBlockReason;
  missingCash: number;
}

export function getExpansionActionState(
  management: ManagementState,
  direction: 'east' | 'north' | 'west'
): ExpansionActionState {
  const nextLevel = management.expansionLevel + 1;
  const cost = getExpansionCost(nextLevel);
  const durationMin = getExpansionDuration(nextLevel);
  const isExpanding = management.expansionRemainingMin > 0;
  const atMax = management.expansionLevel >= MAX_EXPANSION_LEVEL;
  const isWingExpansion = direction === 'east';

  const block = getActionBlockState({
    cash: management.cash,
    cost,
    locked: !isWingExpansion || isExpanding || atMax,
  });

  return {
    direction,
    isWingExpansion,
    wingLabel: `Ala ${nextLevel + 1}`,
    cost,
    durationMin,
    isExpanding,
    remainingMin: Math.max(0, Math.ceil(management.expansionRemainingMin)),
    canApprove: isWingExpansion && !block.disabled,
    blockReason: block.reason,
    missingCash: block.missingCash,
  };
}

export interface ObserveVisualSignals {
  observed: boolean;
  vibration: boolean;
  heat: boolean;
  spark: boolean;
  smoke: boolean;
  noise: boolean;
  noMaterial: boolean;
  healthy: boolean;
}

export function getObserveVisualSignals(
  snapshot: Pick<SimulationSnapshot, 'machines' | 'findings' | 'factoryIssues'>,
  machineId: MachineId
): ObserveVisualSignals {
  const machine = snapshot.machines[machineId];
  const finding = snapshot.findings[machineId]?.observe;
  if (!finding || !machine) {
    return {
      observed: false,
      vibration: false,
      heat: false,
      spark: false,
      smoke: false,
      noise: false,
      noMaterial: false,
      healthy: false,
    };
  }

  const fault = machine.spontaneousFault;
  const noTape =
    machineId === 'packaging' && snapshot.factoryIssues.tapeRemaining <= 0;
  const noMaterial =
    machine.status === 'NO_MATERIAL' ||
    machine.status === 'STARVED' ||
    noTape;
  const bearingIssue =
    machineId === 'packaging' &&
    (snapshot.factoryIssues.packagingBearingWear >= 22 ||
      snapshot.factoryIssues.packagingBearingSignalEmitted);
  const airLeak =
    machineId === 'assembly' &&
    (snapshot.factoryIssues.assemblyLeak >= 16 ||
      snapshot.factoryIssues.assemblyLeakSignalEmitted);

  const vibration =
    machine.vibration >= 2.6 ||
    bearingIssue ||
    fault?.kind === 'bearing_knock' ||
    fault?.kind === 'belt_slip' ||
    /tremor|vibra|oscila|batida/i.test(`${finding.title} ${finding.summary}`);

  const heat =
    machine.temperature >= 56 ||
    fault?.kind === 'pressure_surge' ||
    /quente|vapor|aquec/i.test(`${finding.title} ${finding.summary}`);

  const spark =
    Boolean(fault && (fault.kind === 'sensor_drift' || fault.severity >= 0.3)) ||
    /sensor|falha|estalo|elétr/i.test(`${finding.title} ${finding.summary}`);

  const smoke =
    machine.temperature >= 58 ||
    airLeak ||
    Boolean(fault) ||
    /névoa|vapor|fumaç|retorno/i.test(`${finding.title} ${finding.summary}`);

  const noise =
    vibration ||
    bearingIssue ||
    Boolean(fault) ||
    /ruído|ronco|estalo|batida/i.test(`${finding.title} ${finding.summary}`);

  const healthy =
    !vibration && !heat && !spark && !smoke && !noise && !noMaterial;

  return {
    observed: true,
    vibration,
    heat,
    spark,
    smoke,
    noise,
    noMaterial,
    healthy,
  };
}

export function formatTalkBubbleFromFinding(
  finding: InvestigationFinding
): string {
  const candidate = (finding.summary || finding.details[0] || '').trim();
  const stripped = candidate.replace(/^[“"]|[”"]$/g, '').trim();
  if (!stripped) return 'Tudo certo por aqui.';
  return stripped.length > 62 ? `${stripped.slice(0, 61)}…` : stripped;
}

export interface FloorMigrationState {
  warehouseMigrated: boolean;
  workshopMigrated: boolean;
  dispatchMigrated: boolean;
}

export function getFloorMigrationState(
  management: Pick<ManagementState, 'expansionLevel' | 'facilities'>
): FloorMigrationState {
  const hasOperational = (type: string) =>
    management.facilities.some(
      (f) => f.type === type && f.constructionRemainingMin <= 0
    );
  const grown = management.expansionLevel >= 1;
  return {
    warehouseMigrated: grown || hasOperational('warehouse'),
    workshopMigrated: grown || hasOperational('spare_machine'),
    dispatchMigrated: grown || hasOperational('loading_dock'),
  };
}

export interface PortalVisualState {
  isOpen: boolean;
  hasActivity: boolean;
  hasProblem: boolean;
  activityKind: 'forklift' | 'truck' | 'wrench' | 'people' | null;
}

export function getPortalVisualState(
  snapshot: Pick<SimulationSnapshot, 'management' | 'machines' | 'orders' | 'elapsedMin'>,
  targetEnv: FactoryEnvironmentId
): PortalVisualState {
  const m = snapshot.management;
  const wh = m.warehouse;

  if (targetEnv === 'warehouse') {
    const forkliftBusy =
      m.forklift.phase !== 'idle' &&
      (m.forklift.carryingMaterial === 'raw_material' ||
        m.forklift.targetX < 2.2);
    const storekeeperWorking = m.employees.some(
      (e) =>
        e.active &&
        !e.onDayOff &&
        e.role === 'storekeeper' &&
        e.storekeeperState &&
        e.storekeeperState.phase !== 'idle_patrol'
    );
    const inboundArrived = Boolean(
      wh?.inboundOrders.some(
        (o) =>
          o.status === 'arrived_dock' ||
          o.status === 'checking' ||
          o.status === 'awaiting_putaway'
      )
    );
    const rawQty = wh ? wh.items.raw_material.physical : m.rawMaterial;
    const hasProblem =
      rawQty <= 18 ||
      Boolean(wh?.aisleCongested) ||
      Boolean(wh?.alerts.some((a) => !a.resolved));
    const hasActivity = forkliftBusy || storekeeperWorking || inboundArrived;
    return {
      isOpen: forkliftBusy || inboundArrived,
      hasActivity,
      hasProblem,
      activityKind: forkliftBusy || inboundArrived ? 'forklift' : null,
    };
  }

  if (targetEnv === 'workshop') {
    const activeTicket = m.maintenanceTickets.some(
      (t) =>
        t.stage === 'dispatching' ||
        t.stage === 'inspecting' ||
        t.stage === 'fetching_parts' ||
        t.stage === 'repairing' ||
        t.stage === 'testing'
    );
    const blockedTicket =
      m.maintenanceTickets.some(
        (t) =>
          t.stage === 'awaiting_parts' || t.stage === 'awaiting_qualification'
      ) || Object.values(snapshot.machines).some((mach) => mach.commissioningStalled);
    return {
      isOpen: activeTicket,
      hasActivity: activeTicket,
      hasProblem: blockedTicket,
      activityKind: activeTicket ? 'wrench' : null,
    };
  }

  if (targetEnv === 'dispatch') {
    const truckActive = m.trip.active;
    const forkliftToDock =
      m.forklift.phase !== 'idle' &&
      (m.forklift.carryingMaterial === 'finished_goods' ||
        m.forklift.targetX >= 9.5);
    const lateOrder = snapshot.orders.some(
      (o) => o.completedAtMin === null && snapshot.elapsedMin > o.deadlineMin
    );
    const backlogHigh = m.finishedGoods >= 28;
    return {
      isOpen: truckActive || forkliftToDock,
      hasActivity: truckActive || forkliftToDock || m.finishedGoods > 0,
      hasProblem: lateOrder || backlogHigh,
      activityKind: truckActive ? 'truck' : forkliftToDock ? 'forklift' : null,
    };
  }

  if (targetEnv === 'support') {
    const officeActive =
      Boolean(m.activeResearch) ||
      Boolean(m.activeProductResearch) ||
      Boolean(m.activeTechResearch) ||
      m.trainingAssignments.length > 0 ||
      m.employees.some(
        (e) =>
          e.active &&
          !e.onDayOff &&
          ['manager', 'hr', 'sales', 'researcher', 'quality', 'marketer', 'engineer', 'trainer'].includes(
            e.role
          )
      );
    const hasProblem =
      m.facilities.some((f) => Boolean(f.issue) && f.repairRemainingMin <= 0) ||
      m.employees.some((e) => e.active && (e.pendingRequest !== null || e.hrCaseOpen));
    return {
      isOpen: officeActive,
      hasActivity: officeActive,
      hasProblem,
      activityKind: officeActive ? 'people' : null,
    };
  }

  return {
    isOpen: false,
    hasActivity: false,
    hasProblem: false,
    activityKind: null,
  };
}
