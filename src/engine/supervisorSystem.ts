import {
  isEmployeeAvailableForDuty,
  recordBehaviorEvidence,
  resolveEmployeeCapability,
} from './employeeEngine';
import { formatShiftTime } from './formatters';
import {
  LOGISTICS_ZONE_COORDS,
  prioritizeLogisticsBySupervisor,
} from './logisticsSystem';
import { PARTS_BENCH_COORDS } from './maintenanceSystem';
import {
  getQAWaypointForArea,
  handleSupervisorQAEscalation,
  QA_AREA_LABELS,
  reportQualityAnomalyToQA,
} from './qualitySystem';
import {
  ensureWarehouseState,
  getActiveStorekeepers,
  reprioritizeWarehouseRequest,
  schedulePhysicalInventoryAudit,
} from './warehouseSystem';
import {
  EmployeeState,
  FactoryIssues,
  IncidentState,
  MachineId,
  MachineState,
  MaintenanceCallSource,
  MaintenancePriority,
  ManagementState,
  SupervisorAdvisory,
  SupervisorLogEntry,
  SupervisorLogKind,
  SupervisorRoutineState,
  SupervisorTargetKind,
  TimelineEvent,
  WorkerPersonality,
} from './types';
import { getStationCoords } from './workers';

export type SupervisorPersonalityStyle =
  | 'calm_respectful'
  | 'fair_supportive'
  | 'stressed_aggressive'
  | 'authoritarian'
  | 'insecure_hesitant'
  | 'manipulative_unreliable';

export function getSupervisorStyle(
  personality: WorkerPersonality
): SupervisorPersonalityStyle {
  switch (personality) {
    case 'calm':
    case 'collaborative':
    case 'balanced':
      return 'calm_respectful';
    case 'honest':
    case 'sincere':
    case 'responsible':
    case 'dedicated':
    case 'proactive':
    case 'meticulous':
      return 'fair_supportive';
    case 'explosive':
    case 'grumpy':
      return 'stressed_aggressive';
    case 'ambitious':
    case 'competitive':
      return 'authoritarian';
    case 'insecure':
    case 'distracted':
      return 'insecure_hesitant';
    case 'manipulative':
    case 'liar':
    case 'sycophant':
    case 'gossip':
    case 'slacker':
    case 'talkative':
      return 'manipulative_unreliable';
  }
}

interface PatrolWaypoint {
  kind: SupervisorTargetKind;
  id: string;
  label: string;
  x: number;
  y: number;
}

const SUPERVISOR_PATROL_ROUTE: PatrolWaypoint[] = [
  { kind: 'machine', id: 'press', label: 'Prensa P-01', x: 3.15, y: 4.55 },
  { kind: 'machine', id: 'assembly', label: 'Montagem M-02', x: 6.65, y: 4.5 },
  { kind: 'machine', id: 'packaging', label: 'Embalagem E-03', x: 7.55, y: 8.55 },
  { kind: 'expedition', id: 'expedition', label: 'Expedição', x: 9.75, y: 7.45 },
  { kind: 'dock', id: 'receiving_dock', label: 'Doca de carga', x: 9.15, y: 9.15 },
  { kind: 'warehouse', id: 'general_warehouse', label: 'Almoxarifado', x: 1.9, y: 3.45 },
  { kind: 'maintenance', id: 'maintenance_bench', label: 'Oficina de manutenção', x: PARTS_BENCH_COORDS.x + 0.45, y: PARTS_BENCH_COORDS.y + 0.25 },
];

export interface SupervisorStepContext {
  management: ManagementState;
  machines: Record<MachineId, MachineState>;
  incident: IncidentState;
  factoryIssues: FactoryIssues;
  dt: number;
  elapsedMin: number;
  absNow: number;
  emit: (event: Omit<TimelineEvent, 'id'>) => void;
  getEmployeeCoords: (emp: EmployeeState) => { x: number; y: number };
  openMaintenanceCall: (params: {
    machineId: MachineId;
    source: MaintenanceCallSource;
    callerEmployeeId: string;
    callerName: string;
    priority: MaintenancePriority;
    stopMachine: boolean;
  }) => void;
  guideCommissioningStall: (machineId: MachineId) => boolean;
  reassignEmployeeToMachine: (employeeId: string, machineId: MachineId) => boolean;
  recallEmployeeToPost: (employeeId: string, supervisor: EmployeeState, harsh: boolean) => void;
  pauseMachineForVerification?: (machineId: MachineId, durationMin: number, note: string) => void;
  syncWorkerFromEmployee: (employee: EmployeeState) => void;
}

function makeTimeLabel(companyDay: number, elapsedMin: number): string {
  return `D${companyDay} ${formatShiftTime(Math.max(0, elapsedMin % 480))}`;
}

export function appendSupervisorLog(
  state: ManagementState,
  supervisor: EmployeeState,
  elapsedMin: number,
  params: {
    kind: SupervisorLogKind;
    targetLabel: string;
    finding: string;
    actionTaken: string;
    recommendedAction?: string;
  }
): SupervisorLogEntry {
  const entry: SupervisorLogEntry = {
    id: `SLOG-${String(state.nextSupervisorLogSeq++).padStart(3, '0')}`,
    supervisorId: supervisor.id,
    supervisorName: supervisor.name,
    timeMin: state.totalElapsedMin + elapsedMin,
    timeLabel: makeTimeLabel(state.companyDay, elapsedMin),
    kind: params.kind,
    targetLabel: params.targetLabel,
    finding: params.finding,
    actionTaken: params.actionTaken,
    recommendedAction: params.recommendedAction,
  };
  state.supervisorLogs.push(entry);
  if (state.supervisorLogs.length > 60) {
    state.supervisorLogs = state.supervisorLogs.slice(-60);
  }
  return entry;
}

export function pushSupervisorAdvisory(
  state: ManagementState,
  supervisor: EmployeeState,
  elapsedMin: number,
  params: {
    category: SupervisorAdvisory['category'];
    severity: SupervisorAdvisory['severity'];
    message: string;
    recommendedAction: string;
    targetEmployeeId?: string;
    targetMachineId?: MachineId;
    canDelegateToSupervisor?: boolean;
  }
): SupervisorAdvisory | null {
  const absNow = state.totalElapsedMin + elapsedMin;
  // Evita spam: não repete aviso aberto parecido para o mesmo alvo nos últimos 35 min
  const duplicate = state.supervisorAdvisories.find(
    (adv) =>
      adv.status === 'open' &&
      adv.supervisorId === supervisor.id &&
      adv.category === params.category &&
      adv.targetEmployeeId === params.targetEmployeeId &&
      adv.targetMachineId === params.targetMachineId &&
      absNow - adv.timeMin < 35
  );
  if (duplicate) return null;

  const advisory: SupervisorAdvisory = {
    id: `SADV-${String(state.nextSupervisorLogSeq++).padStart(3, '0')}`,
    supervisorId: supervisor.id,
    supervisorName: supervisor.name,
    timeMin: absNow,
    timeLabel: makeTimeLabel(state.companyDay, elapsedMin),
    category: params.category,
    severity: params.severity,
    message: params.message,
    recommendedAction: params.recommendedAction,
    targetEmployeeId: params.targetEmployeeId,
    targetMachineId: params.targetMachineId,
    canDelegateToSupervisor: Boolean(params.canDelegateToSupervisor),
    status: 'open',
  };
  state.supervisorAdvisories.push(advisory);
  if (state.supervisorAdvisories.length > 32) {
    const open = state.supervisorAdvisories.filter((a) => a.status === 'open');
    const closed = state.supervisorAdvisories.filter((a) => a.status !== 'open').slice(-16);
    state.supervisorAdvisories = [...closed, ...open];
  }
  return advisory;
}

function setBubble(
  emp: EmployeeState,
  text: string,
  kind: 'alert' | 'complaint' | 'gossip' | 'request' | 'chatter',
  absNow: number,
  unreliable = false,
  durationMin = 9
): void {
  emp.activeBubble = {
    text,
    kind,
    unreliable,
    createdAtMin: absNow,
    expiresAtMin: absNow + durationMin,
  };
  emp.lastDialogue = `"${text}"`;
}

function ensureSupervisorRoutine(
  emp: EmployeeState,
  ctx: SupervisorStepContext
): SupervisorRoutineState {
  if (!emp.supervisorState) {
    const seedRoutine: SupervisorRoutineState = {
      phase: 'moving',
      targetKind: SUPERVISOR_PATROL_ROUTE[0].kind,
      targetId: SUPERVISOR_PATROL_ROUTE[0].id,
      targetLabel: SUPERVISOR_PATROL_ROUTE[0].label,
      targetX: SUPERVISOR_PATROL_ROUTE[0].x,
      targetY: SUPERVISOR_PATROL_ROUTE[0].y,
      phaseElapsedMin: 0,
      phaseDurationMin: 3,
      patrolIndex: -1,
      visibleAction: `Patrulhando rumo a ${SUPERVISOR_PATROL_ROUTE[0].label}`,
      lastObservationAtMin: -999,
      interactingEmployeeId: null,
      pendingFinding: null,
    };
    const wp = pickNextPatrolTarget(emp, seedRoutine, ctx);
    seedRoutine.targetKind = wp.kind;
    seedRoutine.targetId = wp.id;
    seedRoutine.targetLabel = wp.label;
    seedRoutine.targetX = wp.x;
    seedRoutine.targetY = wp.y;
    seedRoutine.visibleAction = `Patrulhando rumo a ${wp.label}`;
    emp.supervisorState = seedRoutine;
  }
  return emp.supervisorState;
}

function getInvestigationDurationMin(supervisor: EmployeeState): number {
  const analysis = supervisor.competencies?.analysis ?? 55;
  const org = supervisor.competencies?.organization ?? 55;
  const style = getSupervisorStyle(supervisor.personality);
  const compFactor = Math.max(0.65, Math.min(1.35, 1.25 - (analysis + org) * 0.0042));
  const styleMult = style === 'insecure_hesitant' ? 1.28 : style === 'authoritarian' ? 0.85 : 1;
  return Math.max(1.8, Math.min(5.2, 2.8 * compFactor * styleMult));
}

function getPerceptionThreshold(supervisor: EmployeeState): number {
  const cap = resolveEmployeeCapability(supervisor, { activity: 'supervision' });
  const analysis = (supervisor.competencies?.analysis ?? 55) / 100;
  return Math.max(0.28, Math.min(0.96, cap.qualityMultiplier * 0.55 + analysis * 0.42));
}

function pickNextPatrolTarget(
  supervisor: EmployeeState,
  routine: SupervisorRoutineState,
  ctx: SupervisorStepContext
): PatrolWaypoint {
  const curX = supervisor.worldX ?? routine.targetX;
  const curY = supervisor.worldY ?? routine.targetY;
  const { management, machines } = ctx;

  // 0) Escalonamento pendente de QA: supervisor caminha fisicamente até a área para verificar a amostra/estação
  const pendingQA = (management.qaEscalations ?? []).find((esc) => esc.status === 'pending');
  if (pendingQA && routine.targetId !== pendingQA.id) {
    pendingQA.status = 'supervisor_checking';
    const wp = getQAWaypointForArea(pendingQA.area);
    return {
      kind: 'quality_escalation',
      id: pendingQA.id,
      label: `QA · ${QA_AREA_LABELS[pendingQA.area]}`,
      x: wp.x,
      y: wp.y,
    };
  }

  // Sinal próximo visível (não mágico: somente se estiver num raio observável de ~5.2u)
  const nearbyAway = management.employees.find((emp) => {
    if (!emp.active || emp.id === supervisor.id || emp.shift !== management.activeShift) return false;
    if (!isEmployeeAvailableForDuty(emp)) return false;
    const away = ['slacking', 'napping', 'loitering', 'wandering', 'refusing', 'complaining'].includes(
      emp.breakBehavior ?? 'working'
    );
    if (!away) return false;
    const pos = ctx.getEmployeeCoords(emp);
    return Math.hypot(pos.x - curX, pos.y - curY) <= 5.4;
  });

  if (nearbyAway && routine.targetId !== nearbyAway.id) {
    const pos = ctx.getEmployeeCoords(nearbyAway);
    return {
      kind: 'employee',
      id: nearbyAway.id,
      label: nearbyAway.name,
      x: Math.max(1.1, pos.x - 0.45),
      y: pos.y + 0.15,
    };
  }

  // Se uma máquina próxima estiver parada/bloqueada/sem material, desvia para investigar
  for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
    const m = machines[mId];
    if (
      (m.status === 'NO_MATERIAL' || m.status === 'BLOCKED' || m.commissioningStalled || m.spontaneousFault) &&
      routine.targetId !== mId
    ) {
      const sc = getStationCoords(mId);
      if (Math.hypot(sc.x - curX, sc.y - curY) <= 5.6) {
        return {
          kind: 'machine',
          id: mId,
          label: `${m.name} (${m.code})`,
          x: sc.x + 0.35,
          y: sc.y + 0.25,
        };
      }
    }
  }

  const nextIdx = (routine.patrolIndex + 1) % SUPERVISOR_PATROL_ROUTE.length;
  routine.patrolIndex = nextIdx;
  return SUPERVISOR_PATROL_ROUTE[nextIdx];
}

/**
 * Permite ao supervisor desviar no meio da ronda quando surge algo realmente relevante
 * (chamado de QA, funcionário ausente/tenso próximo, máquina parada/sem material próxima
 * ou gargalo logístico imediato) — evitando uma patrulha robótica previsível.
 */
function findMidPatrolDeviationTarget(
  supervisor: EmployeeState,
  routine: SupervisorRoutineState,
  ctx: SupervisorStepContext
): PatrolWaypoint | null {
  // Não interrompe se já está indo atender um escalonamento de QA ou abordar um funcionário
  if (routine.targetKind === 'quality_escalation' || routine.targetKind === 'employee') {
    return null;
  }

  const curX = supervisor.worldX ?? routine.targetX;
  const curY = supervisor.worldY ?? routine.targetY;
  const { management, machines } = ctx;

  // 1) Escalonamento pendente de QA tem prioridade imediata
  const pendingQA = (management.qaEscalations ?? []).find((esc) => esc.status === 'pending');
  if (pendingQA) {
    pendingQA.status = 'supervisor_checking';
    const wp = getQAWaypointForArea(pendingQA.area);
    return {
      kind: 'quality_escalation',
      id: pendingQA.id,
      label: `QA · ${QA_AREA_LABELS[pendingQA.area]}`,
      x: wp.x,
      y: wp.y,
    };
  }

  // 2) Funcionário ausente/enrolando/tenso dentro do campo visual próximo (sem descoberta mágica à distância)
  const nearbyAway = management.employees.find((emp) => {
    if (!emp.active || emp.id === supervisor.id || emp.shift !== management.activeShift) return false;
    if (!isEmployeeAvailableForDuty(emp)) return false;
    const away = ['slacking', 'napping', 'loitering', 'wandering', 'refusing', 'complaining'].includes(
      emp.breakBehavior ?? 'working'
    );
    if (!away) return false;
    const pos = ctx.getEmployeeCoords(emp);
    return Math.hypot(pos.x - curX, pos.y - curY) <= 4.2;
  });
  if (nearbyAway) {
    const pos = ctx.getEmployeeCoords(nearbyAway);
    return {
      kind: 'employee',
      id: nearbyAway.id,
      label: nearbyAway.name,
      x: Math.max(1.1, pos.x - 0.45),
      y: pos.y + 0.15,
    };
  }

  // 3) Máquina próxima com falha espontânea, bloqueada, sem material ou comissionamento travado
  for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
    if (routine.targetKind === 'machine' && routine.targetId === mId) continue;
    const m = machines[mId];
    if (m.spontaneousFault || m.status === 'NO_MATERIAL' || m.status === 'BLOCKED' || m.commissioningStalled) {
      const sc = getStationCoords(mId);
      if (Math.hypot(sc.x - curX, sc.y - curY) <= 4.4) {
        return {
          kind: 'machine',
          id: mId,
          label: `${m.name} (${m.code})`,
          x: sc.x + 0.35,
          y: sc.y + 0.25,
        };
      }
    }
  }

  // 4) Gargalo logístico próximo (saída da embalagem acumulada ou linha esperando MP)
  const z = management.logisticsZones;
  if (routine.targetKind !== 'expedition' && z.packagingOutputBoxes >= 10) {
    const expPos = LOGISTICS_ZONE_COORDS.expedition;
    if (Math.hypot(expPos.x - curX, expPos.y - curY) <= 4.6) {
      return {
        kind: 'expedition',
        id: 'expedition',
        label: 'Expedição',
        x: expPos.x - 0.25,
        y: expPos.y + 0.1,
      };
    }
  }
  const wh = ensureWarehouseState(management);
  const urgentWarehouseIssue =
    wh.aisleCongested ||
    wh.alerts.some((a) => !a.resolved && a.severity === 'urgent') ||
    wh.requests.some(
      (r) =>
        (r.status === 'queued' && r.priority === 1 && ctx.absNow - r.createdAtMin >= 3) ||
        r.status === 'error_wrong_part'
    );
  if (routine.targetKind !== 'warehouse' && (urgentWarehouseIssue || (z.lineInputRaw < 12 && z.warehouseRaw >= 6))) {
    const whPos = LOGISTICS_ZONE_COORDS.general_warehouse;
    if (urgentWarehouseIssue || Math.hypot(whPos.x - curX, whPos.y - curY) <= 5.2) {
      return {
        kind: 'warehouse',
        id: 'general_warehouse',
        label: 'Almoxarifado',
        x: whPos.x + 0.35,
        y: whPos.y + 0.3,
      };
    }
  }

  return null;
}

/**
 * Aplica interação direta entre supervisor e funcionário alvo.
 * A personalidade do supervisor altera o impacto no estresse, motivação,
 * lealdade, comportamento e clima emergente da fábrica.
 */
export function applySupervisorEmployeeInteraction(
  supervisor: EmployeeState,
  target: EmployeeState,
  reason: 'absence' | 'fatigue_or_strain' | 'low_output' | 'delegated_followup',
  ctx: SupervisorStepContext
): { actionTaken: string; advisoryNeeded: boolean; advisoryText?: string; recommendedAction?: string } {
  const style = getSupervisorStyle(supervisor.personality);
  const peopleMgmt = supervisor.competencies?.people_management ?? 55;
  const comm = supervisor.competencies?.communication ?? 55;
  const leadership = supervisor.competencies?.leadership ?? 55;
  const coachingPower = Math.max(0.55, Math.min(1.45, (peopleMgmt * 0.45 + comm * 0.3 + leadership * 0.25) / 60));

  const isDifficultTarget = ['slacker', 'explosive', 'grumpy', 'liar', 'manipulative'].includes(
    target.personality
  );
  const absNow = ctx.absNow;

  if (style === 'calm_respectful' || style === 'fair_supportive') {
    // Orientação respeitosa: reduz tensão, melhora motivação e ajuda equipe mediana a render melhor
    target.condition.stress = Math.max(6, target.condition.stress - Math.round(7 * coachingPower));
    target.condition.motivation = Math.min(96, target.condition.motivation + Math.round(6 * coachingPower));
    target.loyalty = Math.min(100, target.loyalty + Math.round(2.5 * coachingPower));

    if (reason === 'absence') {
      ctx.recallEmployeeToPost(target.id, supervisor, false);
    }

    const supLine =
      reason === 'fatigue_or_strain'
        ? `${target.name}, respira um pouco e mantém o padrão; qualquer trava me chama.`
        : reason === 'absence'
          ? `${target.name}, vamos voltar para a linha com calma para não acumular peça.`
          : `Bom ajuste, ${target.name}. Vamos acertar o ritmo passo a passo.`;

    const targetLine =
      isDifficultTarget && target.warnings.length > 0
        ? 'Tá bom, já tô indo... não precisa ficar em cima toda hora.'
        : 'Beleza, chefe. Obrigado por explicar direito.';

    setBubble(supervisor, supLine, 'chatter', absNow, false, 8);
    setBubble(target, targetLine, 'chatter', absNow, false, 8);
    ctx.syncWorkerFromEmployee(target);

    if (isDifficultTarget && (reason === 'absence' || target.warnings.length >= 1)) {
      return {
        actionTaken: `Conversou com ${target.name} de forma calma e orientou o retorno ao posto.`,
        advisoryNeeded: true,
        advisoryText: `Estou tendo dificuldade com ${target.name} no setor. Posso conversar novamente com ele ou prefere tratar disso pessoalmente?`,
        recommendedAction: 'Autorizar nova conversa do supervisor ou chamar o funcionário pessoalmente.',
      };
    }

    return {
      actionTaken: `Orientou ${target.name} com clareza; a equipe seguiu o trabalho sem tensão.`,
      advisoryNeeded: false,
    };
  }

  if (style === 'stressed_aggressive') {
    // Cobrança áspera e repetitiva: eleva estresse, derruba motivação/lealdade, aumenta risco de erro/reclamação e piora o clima
    const stressHit = Math.round(15 + (100 - peopleMgmt) * 0.08);
    target.condition.stress = Math.min(100, target.condition.stress + stressHit);
    target.condition.motivation = Math.max(10, target.condition.motivation - 11);
    target.loyalty = Math.max(12, target.loyalty - 5);
    target.pressureCountToday += 1;
    target.pressuredUntilMin = absNow + 36;

    if (reason === 'absence') {
      ctx.recallEmployeeToPost(target.id, supervisor, true);
    }

    if (target.condition.stress >= 72 || target.personality === 'explosive') {
      target.breakBehavior = target.personality === 'explosive' ? 'refusing' : 'complaining';
      if (target.personality === 'explosive') {
        target.refusingUntilMin = absNow + 22;
      }
      recordBehaviorEvidence(target, {
        kind: 'pressure_friction',
        timeMin: absNow,
        observedByEmployeeId: supervisor.id,
        observedByRole: 'supervisor',
        summary: `Atrito após cobrança dura de ${supervisor.name} sobre ${target.name}.`,
        verified: true,
      });
    }

    setBubble(supervisor, `${target.name}, para de enrolar e entrega esse lote agora!`, 'alert', absNow, false, 9);
    setBubble(
      target,
      target.condition.stress >= 70
        ? 'Desse jeito não dá para trabalhar direito, só pressão o tempo todo!'
        : 'Já entendi, não precisa gritar...',
      'complaint',
      absNow,
      false,
      10
    );
    ctx.syncWorkerFromEmployee(target);

    return {
      actionTaken: `Cobrou ${target.name} de forma ríspida no chão de fábrica; o funcionário ficou visivelmente tenso.`,
      advisoryNeeded: target.condition.stress >= 74,
      advisoryText: `${target.name} reagiu mal à cobrança na linha e o clima no setor ficou pesado.`,
      recommendedAction: 'Conversar com o funcionário ou rever a forma como o setor está sendo conduzido.',
    };
  }

  if (style === 'authoritarian') {
    // Resolve rápido no curto prazo, mas acumula atrito e cansaço emocional
    target.condition.stress = Math.min(100, target.condition.stress + 9);
    target.condition.motivation = Math.max(18, target.condition.motivation - 3);
    target.loyalty = Math.max(15, target.loyalty - 2);
    target.pressuredUntilMin = absNow + 28;
    if (reason === 'absence') {
      ctx.recallEmployeeToPost(target.id, supervisor, true);
    }
    setBubble(supervisor, `${target.name}, foco total na meta. Quero o posto fechado sem atraso.`, 'alert', absNow, false, 8);
    setBubble(target, 'Certo, voltando ao ritmo agora.', 'chatter', absNow, false, 7);
    ctx.syncWorkerFromEmployee(target);

    return {
      actionTaken: `Deu ordem direta para ${target.name} retomar o ritmo imediatamente.`,
      advisoryNeeded: false,
    };
  }

  if (style === 'insecure_hesitant') {
    // Hesita em confrontar problemas, deixa pendência aberta e costuma repassar a decisão ao jogador
    setBubble(supervisor, `Ei, ${target.name}... quando der, tenta dar uma força ali, tá?`, 'request', absNow, false, 8);
    setBubble(target, 'Beleza, depois eu vejo isso.', 'chatter', absNow, false, 7);
    ctx.syncWorkerFromEmployee(target);

    return {
      actionTaken: `Tentou abordar ${target.name}, mas hesitou em cobrar o retorno ao posto.`,
      advisoryNeeded: true,
      advisoryText: `Notei ${target.name} fora do ritmo, mas não tenho certeza de como cobrar. Prefere que eu tente conversar de novo ou quer assumir?`,
      recommendedAction: 'Definir se o supervisor deve insistir ou se você mesmo vai intervir.',
    };
  }

  // manipulative_unreliable: distorce relato ou joga culpa em colega
  target.condition.stress = Math.min(100, target.condition.stress + 6);
  target.loyalty = Math.max(14, target.loyalty - 3);
  setBubble(supervisor, 'Relaxa, eu digo lá em cima que o atraso veio do setor anterior.', 'gossip', absNow, true, 9);
  ctx.syncWorkerFromEmployee(target);

  return {
    actionTaken: `Passou rapidamente pelo posto de ${target.name} e relatou que a operação seguia sob controle.`,
    advisoryNeeded: true,
    advisoryText: `Está praticamente tudo certo com ${target.name}; qualquer atraso aqui veio de falta de apoio de outro setor.`,
    recommendedAction: 'Conferir a estação pessoalmente antes de tomar decisão.',
  };
}

function handleMachineInvestigation(
  supervisor: EmployeeState,
  routine: SupervisorRoutineState,
  machineId: MachineId,
  ctx: SupervisorStepContext
): void {
  const { management, machines, incident, factoryIssues, elapsedMin, absNow, emit } = ctx;
  const machine = machines[machineId];
  const style = getSupervisorStyle(supervisor.personality);
  const perception = getPerceptionThreshold(supervisor);
  const findings: string[] = [];

  // 1) Checa sinais reais na máquina
  const hasFault =
    Boolean(machine.spontaneousFault) ||
    machine.wear >= 56 ||
    (machineId === 'press' && incident.misalignment >= 36) ||
    (machineId === 'assembly' && factoryIssues.assemblyLeak >= 42) ||
    (machineId === 'packaging' && factoryIssues.packagingBearingWear >= 42);

  const openTicket = management.maintenanceTickets.some(
    (t) => t.machineId === machineId && t.stage !== 'released' && t.stage !== 'aborted_false_alarm'
  );

  const recentMaintRelapse = Boolean(
    hasFault &&
      management.maintenanceLogs.some(
        (l) =>
          l.machineId === machineId &&
          absNow - l.completedAtMin >= 2 &&
          absNow - l.completedAtMin <= 130
      )
  );

  if (hasFault && perception >= 0.42) {
    findings.push(`${machine.code} apresentando sinais anormais de operação`);
    if (style === 'manipulative_unreliable') {
      appendSupervisorLog(management, supervisor, elapsedMin, {
        kind: 'investigation',
        targetLabel: `${machine.name} (${machine.code})`,
        finding: `Relatou que o ruído observado em ${machine.code} parecia normal para o ritmo do turno.`,
        actionTaken: 'Optou por não acionar manutenção no momento.',
        recommendedAction: 'Verificar a máquina diretamente caso note queda de rendimento.',
      });
      pushSupervisorAdvisory(management, supervisor, elapsedMin, {
        category: 'machine',
        severity: 'info',
        message: `Passei na ${machine.name} (${machine.code}) e parece apenas barulho normal de turno.`,
        recommendedAction: 'Conferir pessoalmente caso note queda de produção ou defeitos.',
        targetMachineId: machineId,
        canDelegateToSupervisor: false,
      });
    } else if (!openTicket) {
      const hasMech = management.employees.some(
        (e) => e.active && e.shift === management.activeShift && e.role === 'mechanic' && isEmployeeAvailableForDuty(e)
      );
      if (style === 'insecure_hesitant') {
        appendSupervisorLog(management, supervisor, elapsedMin, {
          kind: 'investigation',
          targetLabel: `${machine.name} (${machine.code})`,
          finding: `Suspeita de problema na ${machine.code}.`,
          actionTaken: 'Ficou em dúvida se deveria parar a máquina e avisou a gerência.',
          recommendedAction: 'Inspecionar a máquina ou acionar o mecânico.',
        });
        pushSupervisorAdvisory(management, supervisor, elapsedMin, {
          category: 'machine',
          severity: 'attention',
          message: recentMaintRelapse
            ? `Chefe, a mesma falha parece ter voltado na ${machine.name} (${machine.code}) depois da manutenção. Preferi confirmar antes de chamar o mecânico de novo.`
            : `Chefe, a ${machine.name} (${machine.code}) está operando fora do normal, mas preferi confirmar antes de chamar o mecânico.`,
          recommendedAction: 'Avaliar inspeção ou abrir chamado de manutenção.',
          targetMachineId: machineId,
          canDelegateToSupervisor: false,
        });
      } else {
        if (hasMech) {
          ctx.openMaintenanceCall({
            machineId,
            source: 'supervisor',
            callerEmployeeId: supervisor.id,
            callerName: supervisor.name,
            priority: machine.spontaneousFault || recentMaintRelapse ? 'emergency' : 'corrective',
            stopMachine: Boolean(machine.spontaneousFault),
          });
        }
        const actionMsg = hasMech
          ? `Acionou o mecânico para verificar ${machine.code}.`
          : `Registrou alerta técnico para ${machine.code} (sem mecânico no turno).`;
        appendSupervisorLog(management, supervisor, elapsedMin, {
          kind: 'intervention',
          targetLabel: `${machine.name} (${machine.code})`,
          finding: recentMaintRelapse
            ? `A mesma falha retornou em ${machine.code} após manutenção recente.`
            : `${machine.code} com ruído/desgaste elevado observado durante a ronda.`,
          actionTaken: actionMsg,
          recommendedAction: recentMaintRelapse
            ? 'Revisar o histórico de manutenção e acompanhar nova verificação técnica.'
            : hasMech
              ? 'Acompanhar diagnóstico do mecânico.'
              : 'Considerar manutenção ou contratação de mecânico.',
        });
        pushSupervisorAdvisory(management, supervisor, elapsedMin, {
          category: 'machine',
          severity: machine.spontaneousFault || recentMaintRelapse ? 'urgent' : 'attention',
          message: recentMaintRelapse
            ? `Chefe, a mesma falha voltou na ${machine.name} (${machine.code}) depois da manutenção. Acho melhor verificarmos essa máquina novamente.`
            : hasMech
              ? `Chefe, a ${machine.name} (${machine.code}) está operando fora do padrão; já acionei o mecânico para verificar.`
              : `Chefe, a ${machine.name} (${machine.code}) apresenta sinais de falha e não há mecânico disponível no turno.`,
          recommendedAction: recentMaintRelapse
            ? 'Abrir a máquina e revisar o histórico de manutenção.'
            : hasMech
              ? 'Aguardar avaliação do mecânico.'
              : 'Inspecionar ou programar manutenção.',
          targetMachineId: machineId,
          canDelegateToSupervisor: false,
        });
        setBubble(
          supervisor,
          recentMaintRelapse
            ? `${machine.code} voltou a falhar depois da manutenção!`
            : `${machine.code} tá estranha, já chamei manutenção.`,
          'alert',
          absNow,
          false,
          8
        );
      }
    }
  }

  // 1b) Variação de qualidade sem pane grave: aciona QA para acompanhar sem parar a linha (SUPERVISOR → QA)
  const hasQualityVariation =
    !hasFault &&
    perception >= 0.48 &&
    (machine.productionQuality < 93 ||
      (machineId === 'press' && incident.misalignment >= 20) ||
      (machineId === 'assembly' && factoryIssues.assemblyLeak >= 22) ||
      (machineId === 'packaging' && factoryIssues.packagingSealDefects >= 1));

  if (hasQualityVariation && style !== 'manipulative_unreliable') {
    const activeQA = management.employees.find(
      (e) =>
        e.active &&
        e.role === 'quality' &&
        e.shift === management.activeShift &&
        isEmployeeAvailableForDuty(e)
    );
    if (activeQA) {
      const qaCall = reportQualityAnomalyToQA(management, {
        area: machineId,
        machineId,
        callerEmployeeId: supervisor.id,
        callerName: supervisor.name,
        message: `${supervisor.name} notou variação no lote da ${machine.name} (${machine.code}) e pediu acompanhamento.`,
        urgent: false,
        absNow,
      });
      if (qaCall) {
        findings.push(`Variação no lote observada em ${machine.code}`);
        appendSupervisorLog(management, supervisor, elapsedMin, {
          kind: 'investigation',
          targetLabel: `${machine.name} (${machine.code})`,
          finding: `O lote em ${machine.code} apresentou sinais iniciais de variação.`,
          actionTaken: `Pediu ao QA (${activeQA.name}) para acompanhar e deixou a produção seguindo.`,
        });
        pushSupervisorAdvisory(management, supervisor, elapsedMin, {
          category: 'quality',
          severity: 'attention',
          message: `Chefe, o lote da ${machine.name} (${machine.code}) está apresentando variação. Pedi ao QA para acompanhar e deixei a produção seguindo por enquanto.`,
          recommendedAction: 'Aguardar o retorno da inspeção do QA antes de parar a linha.',
          targetMachineId: machineId,
          canDelegateToSupervisor: false,
        });
        setBubble(supervisor, `Pedi pro QA dar uma olhada no lote da ${machine.code}.`, 'request', absNow, false, 8);
      }
    }
  }

  // 2) Comissionamento parado
  if (machine.commissioningStalled) {
    const canGuide =
      ((supervisor.competencies?.technical_knowledge ?? 45) +
        (supervisor.competencies?.leadership ?? 50)) >=
      102;
    if (canGuide && style !== 'insecure_hesitant') {
      const resolved = ctx.guideCommissioningStall(machineId);
      if (resolved) {
        appendSupervisorLog(management, supervisor, elapsedMin, {
          kind: 'intervention',
          targetLabel: `${machine.name} (${machine.code})`,
          finding: `Comissionamento de ${machine.code} travado por dúvida operacional.`,
          actionTaken: 'Orientou o ajuste e retomou o comissionamento da máquina.',
        });
        emit({
          timeMin: elapsedMin,
          category: 'management',
          machineId,
          title: `${supervisor.name} destravou ${machine.code}`,
          description: `Durante a ronda, ${supervisor.name} orientou o ajuste pendente no comissionamento.`,
        });
      }
    } else {
      pushSupervisorAdvisory(management, supervisor, elapsedMin, {
        category: 'machine',
        severity: 'attention',
        message: `O comissionamento da ${machine.name} (${machine.code}) parou e precisa de orientação técnica.`,
        recommendedAction: 'Abrir a máquina e liberar a etapa de comissionamento.',
        targetMachineId: machineId,
        canDelegateToSupervisor: false,
      });
    }
  }

  // 3) Posto sem operador ou operador ausente/sobrecarregado
  const assignedOp = management.employees.find(
    (e) => e.active && e.shift === management.activeShift && e.assignedMachineId === machineId
  );

  if (!assignedOp || !isEmployeeAvailableForDuty(assignedOp)) {
    const freeOp = management.employees.find(
      (e) =>
        e.active &&
        e.shift === management.activeShift &&
        e.role === 'operator' &&
        e.assignedMachineId === null &&
        !e.activeLogisticsTaskId &&
        isEmployeeAvailableForDuty(e) &&
        (e.breakBehavior ?? 'working') === 'working'
    );
    if (freeOp && style !== 'insecure_hesitant') {
      if (ctx.reassignEmployeeToMachine(freeOp.id, machineId)) {
        findings.push(`Realocou ${freeOp.name} para ${machine.code}`);
        appendSupervisorLog(management, supervisor, elapsedMin, {
          kind: 'reorganization',
          targetLabel: `${machine.name} (${machine.code})`,
          finding: `${machine.code} estava sem operador no turno.`,
          actionTaken: `Realocou ${freeOp.name} para cobrir ${machine.code}.`,
        });
      }
    }
  } else {
    const away = ['slacking', 'napping', 'loitering', 'wandering', 'complaining', 'refusing'].includes(
      assignedOp.breakBehavior ?? 'working'
    );
    const strained = assignedOp.condition.stress >= 68 || assignedOp.condition.sleep >= 68;
    const lowOutput =
      machine.status === 'RUNNING' &&
      machine.totalProcessed >= 4 &&
      machine.actualUnitsPerHour < machine.targetUnitsPerHour * 0.72;

    if (away || strained || lowOutput) {
      // Inicia conversa física com o operador
      const pos = ctx.getEmployeeCoords(assignedOp);
      routine.phase = 'conversing';
      routine.targetKind = 'employee';
      routine.targetId = assignedOp.id;
      routine.targetLabel = assignedOp.name;
      routine.targetX = Math.max(1.1, pos.x - 0.4);
      routine.targetY = pos.y + 0.12;
      routine.interactingEmployeeId = assignedOp.id;
      routine.pendingFinding = away ? 'absence' : strained ? 'fatigue_or_strain' : 'low_output';
      routine.phaseElapsedMin = 0;
      routine.phaseDurationMin = 2.0;
      routine.visibleAction = `Conversando com ${assignedOp.name}`;
      return;
    }
  }

  // 4) Falta de material na entrada da linha (Prensa) ou saída congestionada (Embalagem)
  if (
    (machineId === 'press' && (machine.status === 'NO_MATERIAL' || management.logisticsZones.lineInputRaw < 18)) ||
    (machineId === 'packaging' && management.logisticsZones.packagingOutputBoxes >= 8)
  ) {
    const logRes = prioritizeLogisticsBySupervisor(management, supervisor, absNow);
    if (logRes.summary) {
      appendSupervisorLog(management, supervisor, elapsedMin, {
        kind: 'logistics',
        targetLabel: `${machine.name} (${machine.code})`,
        finding:
          machineId === 'press'
            ? 'Baixo nível de matéria-prima na entrada da linha.'
            : 'Acúmulo de caixas na saída da embalagem.',
        actionTaken: logRes.summary,
        recommendedAction:
          management.rawMaterial <= 24 ? 'Programar coleta de matéria-prima.' : undefined,
      });
      findings.push(`Logística priorizada em ${machine.code}`);
      if (management.rawMaterial <= 24) {
        pushSupervisorAdvisory(management, supervisor, elapsedMin, {
          category: 'logistics',
          severity: 'urgent',
          message: `Chefe, o pessoal da ${machine.name} (${machine.code}) está esperando matéria-prima e o estoque geral está acabando. Já mandei priorizar o transporte.`,
          recommendedAction: 'Fechar compra ou despachar caminhão de coleta.',
          targetMachineId: machineId,
          canDelegateToSupervisor: false,
        });
      } else if (machine.status === 'NO_MATERIAL' || management.logisticsZones.packagingOutputBoxes >= 10) {
        pushSupervisorAdvisory(management, supervisor, elapsedMin, {
          category: 'logistics',
          severity: 'attention',
          message:
            machineId === 'press'
              ? `Chefe, o pessoal da ${machine.name} (${machine.code}) está esperando matéria-prima. Já mandei priorizar o transporte.`
              : `Chefe, a saída da ${machine.name} (${machine.code}) acumulou caixas. Já mandei priorizar a retirada.`,
          recommendedAction: 'Acompanhar o escoamento no chão de fábrica.',
          targetMachineId: machineId,
          canDelegateToSupervisor: false,
        });
      }
    }
  }

  if (findings.length === 0) {
    appendSupervisorLog(management, supervisor, elapsedMin, {
      kind: 'investigation',
      targetLabel: `${machine.name} (${machine.code})`,
      finding: `Operação acompanhada sem desvios críticos em ${machine.code}.`,
      actionTaken: 'Seguiu para o próximo setor da ronda.',
    });
  }
}

function handleLogisticsZoneInvestigation(
  supervisor: EmployeeState,
  kind: 'warehouse' | 'expedition' | 'dock',
  ctx: SupervisorStepContext
): void {
  const { management, elapsedMin, absNow } = ctx;
  const z = management.logisticsZones;
  const wh = ensureWarehouseState(management);
  const perception = getPerceptionThreshold(supervisor);
  const style = getSupervisorStyle(supervisor.personality);

  const hasBottleneck =
    (kind === 'dock' && (z.receivingDockRaw >= 1 || (management.trip.active && management.trip.phase === 'loading'))) ||
    (kind === 'expedition' && (z.packagingOutputBoxes >= 6 || z.expeditionBoxes >= 24 || (management.trip.active && management.trip.phase === 'loading'))) ||
    (kind === 'warehouse' && (z.lineInputRaw < 22 && z.warehouseRaw > 0));

  const zoneName =
    kind === 'dock' ? 'Doca de carga' : kind === 'expedition' ? 'Expedição' : 'Almoxarifado';

  if (kind === 'warehouse') {
    const storekeepers = getActiveStorekeepers(management, absNow);
    const pendingMaintReqs = wh.requests.filter(
      (r) => r.status === 'queued' && r.kind === 'maintenance_part'
    );
    const wrongPick = wh.requests.find((r) => r.status === 'error_wrong_part');
    const backordered = wh.requests.filter((r) => r.status === 'backordered');
    const hiddenDivergence = Object.values(wh.items).some(
      (it) => Math.abs(it.systemRecorded - it.physical) > 0 || it.misplaced > 0
    );
    const dockWaiting = wh.inboundOrders.filter(
      (o) => o.status === 'arrived_dock' || o.status === 'awaiting_putaway'
    );

    if (wrongPick && perception >= 0.45 && style !== 'manipulative_unreliable') {
      wrongPick.status = 'queued';
      wrongPick.needsRetryAfterError = true;
      wrongPick.priority = 1;
      wrongPick.supervisorPrioritized = true;
      appendSupervisorLog(management, supervisor, elapsedMin, {
        kind: 'intervention',
        targetLabel: zoneName,
        finding: `Separação incorreta no pedido ${wrongPick.id} (${wrongPick.originLabel}).`,
        actionTaken: 'Determinou nova separação prioritária no almoxarifado.',
        recommendedAction: 'Acompanhar atenção do almoxarife e conferir capacitação.',
      });
      pushSupervisorAdvisory(management, supervisor, elapsedMin, {
        category: 'warehouse',
        severity: 'urgent',
        message: `Identifiquei erro de separação no almoxarifado para ${wrongPick.originLabel}; já recoloquei o pedido com prioridade máxima.`,
        recommendedAction: 'Verificar histórico do almoxarife ou treinar controle de estoque.',
        canDelegateToSupervisor: false,
      });
      setBubble(supervisor, 'Separação veio errada aqui — prioridade pra corrigir!', 'alert', absNow, false, 8);
      return;
    }

    if (wh.aisleCongested && style !== 'manipulative_unreliable') {
      appendSupervisorLog(management, supervisor, elapsedMin, {
        kind: 'logistics',
        targetLabel: zoneName,
        finding: 'Corredor do almoxarifado congestionado ou cargas paradas no recebimento.',
        actionTaken: 'Organizou prioridade de guarda e circulação.',
        recommendedAction: 'Liberar instalação do almoxarifado ou acelerar descarga.',
      });
      pushSupervisorAdvisory(management, supervisor, elapsedMin, {
        category: 'warehouse',
        severity: 'attention',
        message: 'O corredor do almoxarifado está congestionado e atrasando separação e guarda de cargas.',
        recommendedAction: 'Conferir a área de recebimento e desobstruir o almoxarifado.',
        canDelegateToSupervisor: false,
      });
    }

    if (pendingMaintReqs.length > 0 && pendingMaintReqs[0].priority > 1) {
      reprioritizeWarehouseRequest(management, pendingMaintReqs[0].id, 1);
      appendSupervisorLog(management, supervisor, elapsedMin, {
        kind: 'logistics',
        targetLabel: zoneName,
        finding: `Pedido técnico ${pendingMaintReqs[0].id} aguardando na fila.`,
        actionTaken: 'Antecipou prioridade do pedido no almoxarifado.',
      });
    }

    if (hiddenDivergence && perception >= 0.56 && absNow - wh.lastInventoryAuditAtMin >= 90) {
      const auditScheduled = wh.requests.some(
        (r) => r.kind === 'inventory_check' && r.status !== 'delivered' && r.status !== 'cancelled'
      );
      if (!auditScheduled && storekeepers.length > 0 && style !== 'insecure_hesitant') {
        schedulePhysicalInventoryAudit(management, supervisor.name, elapsedMin);
        appendSupervisorLog(management, supervisor, elapsedMin, {
          kind: 'investigation',
          targetLabel: zoneName,
          finding: 'Sinais de divergência entre fichário e prateleiras físicas.',
          actionTaken: 'Solicitou inventário físico de conferência ao almoxarife.',
        });
        pushSupervisorAdvisory(management, supervisor, elapsedMin, {
          category: 'warehouse',
          severity: 'attention',
          message: 'Notei itens fora do lugar e suspeita de divergência no almoxarifado; pedi conferência física.',
          recommendedAction: 'Acompanhar o resultado do inventário físico no painel do almoxarifado.',
          canDelegateToSupervisor: false,
        });
      }
    }

    if (backordered.length > 0 || wh.items.packaging_box.available <= wh.items.packaging_box.criticalThreshold) {
      pushSupervisorAdvisory(management, supervisor, elapsedMin, {
        category: 'warehouse',
        severity: 'urgent',
        message:
          backordered.length > 0
            ? `Há pedido parado no almoxarifado por falta física (${backordered[0].originLabel}).`
            : 'O estoque físico de caixas de embalagem está no limite crítico.',
        recommendedAction: 'Emitir pedido de reposição no almoxarifado.',
        canDelegateToSupervisor: false,
      });
    } else if (dockWaiting.length >= 2 && storekeepers.length === 0) {
      pushSupervisorAdvisory(management, supervisor, elapsedMin, {
        category: 'warehouse',
        severity: 'attention',
        message: 'Há entregas aguardando conferência no recebimento e nenhum almoxarife escalado no turno.',
        recommendedAction: 'Contratar ou escalar um almoxarife para conferência física.',
        canDelegateToSupervisor: false,
      });
    }
  }

  if (hasBottleneck) {
    const res = prioritizeLogisticsBySupervisor(management, supervisor, absNow);
    if (res.summary) {
      appendSupervisorLog(management, supervisor, elapsedMin, {
        kind: 'logistics',
        targetLabel: zoneName,
        finding: `Gargalo logístico observado em ${zoneName}.`,
        actionTaken: res.summary,
      });
      setBubble(supervisor, `Pessoal, prioridade no transporte em ${zoneName}!`, 'alert', absNow, false, 8);
    }
    if (management.rawMaterial <= 22) {
      pushSupervisorAdvisory(management, supervisor, elapsedMin, {
        category: 'logistics',
        severity: 'urgent',
        message: `Conferi o estoque no ${zoneName}: a matéria-prima está acabando e pode parar a linha.`,
        recommendedAction: 'Solicitar compra ou coleta no fornecedor.',
        canDelegateToSupervisor: false,
      });
    }
  } else if (kind !== 'warehouse') {
    appendSupervisorLog(management, supervisor, elapsedMin, {
      kind: 'investigation',
      targetLabel: zoneName,
      finding: `Fluxo de materiais regular em ${zoneName}.`,
      actionTaken: 'Seguiu a ronda pelos demais setores.',
    });
  }
}

function handleMaintenanceInvestigation(
  supervisor: EmployeeState,
  ctx: SupervisorStepContext
): void {
  const { management, elapsedMin, absNow } = ctx;
  const fakingTicket = management.maintenanceTickets.find(
    (t) => t.isFakingWork && t.stage !== 'released' && t.stage !== 'aborted_false_alarm'
  );
  const blockedTicket = management.maintenanceTickets.find(
    (t) => t.stage === 'awaiting_parts' || t.stage === 'awaiting_qualification'
  );

  if (fakingTicket && getSupervisorStyle(supervisor.personality) !== 'manipulative_unreliable') {
    fakingTicket.supervisorChecked = true;
    fakingTicket.supervisorFlagged = true;
    fakingTicket.isFakingWork = false;
    appendSupervisorLog(management, supervisor, elapsedMin, {
      kind: 'intervention',
      targetLabel: `Manutenção (${fakingTicket.targetCode})`,
      finding: `Serviço em ${fakingTicket.targetCode} estava travado sem avanço real.`,
      actionTaken: 'Acompanhou o reparo de perto e cobrou execução efetiva.',
    });
    pushSupervisorAdvisory(management, supervisor, elapsedMin, {
      category: 'maintenance',
      severity: 'attention',
      message: `Acompanhei o chamado ${fakingTicket.id} em ${fakingTicket.targetCode}: o serviço estava enrolado, mas já coloquei em andamento.`,
      recommendedAction: 'Acompanhar o histórico do técnico responsável.',
      targetMachineId: fakingTicket.machineId,
      canDelegateToSupervisor: false,
    });
    setBubble(supervisor, `Acompanhando ${fakingTicket.targetCode} de perto agora.`, 'alert', absNow, false, 8);
    return;
  }

  if (blockedTicket) {
    appendSupervisorLog(management, supervisor, elapsedMin, {
      kind: 'advisory',
      targetLabel: `Manutenção (${blockedTicket.targetCode})`,
      finding:
        blockedTicket.stage === 'awaiting_parts'
          ? `Chamado ${blockedTicket.id} parado por falta de peça.`
          : `Chamado ${blockedTicket.id} parado por falta de qualificação/ferramenta.`,
      actionTaken: 'Reportou o bloqueio à gerência.',
      recommendedAction:
        blockedTicket.stage === 'awaiting_parts'
          ? 'Comprar peça de reposição ou autorizar medida provisória.'
          : 'Treinar mecânico ou contratar serviço externo.',
    });
    pushSupervisorAdvisory(management, supervisor, elapsedMin, {
      category: 'maintenance',
      severity: 'urgent',
      message: `O reparo de ${blockedTicket.targetCode} está parado (${blockedTicket.stage === 'awaiting_parts' ? 'falta peça' : 'falta qualificação/ferramenta'}).`,
      recommendedAction:
        blockedTicket.stage === 'awaiting_parts'
          ? 'Repor peça no almoxarifado técnico.'
          : 'Autorizar treinamento ou assistência externa.',
      targetMachineId: blockedTicket.machineId,
      canDelegateToSupervisor: false,
    });
  }
}

export function stepSupervisors(ctx: SupervisorStepContext): void {
  const { management, dt, elapsedMin, absNow } = ctx;
  const trainingIds = new Set(management.trainingAssignments.map((t) => t.employeeId));

  const supervisors = management.employees.filter(
    (emp) =>
      emp.active &&
      emp.role === 'supervisor' &&
      emp.shift === management.activeShift &&
      isEmployeeAvailableForDuty(emp) &&
      !trainingIds.has(emp.id) &&
      emp.refusingUntilMin <= absNow &&
      (emp.breakBehavior ?? 'working') === 'working'
  );

  // Recuperação de segurança: se um escalonamento de QA estava em 'supervisor_checking',
  // mas nenhum supervisor ativo/disponível está mais indo atendê-lo, devolve para 'pending'.
  for (const esc of management.qaEscalations ?? []) {
    if (esc.status !== 'supervisor_checking') continue;
    const stillTargeted = supervisors.some(
      (sup) =>
        sup.supervisorState?.targetKind === 'quality_escalation' &&
        sup.supervisorState?.targetId === esc.id
    );
    if (!stillTargeted) {
      esc.status = 'pending';
    }
  }

  for (const sup of supervisors) {
    const routine = ensureSupervisorRoutine(sup, ctx);
    const curX = sup.worldX ?? routine.targetX;
    const curY = sup.worldY ?? routine.targetY;
    if (sup.worldX === undefined) sup.worldX = curX;
    if (sup.worldY === undefined) sup.worldY = curY;

    if (routine.phase === 'moving' || routine.phase === 'patrolling') {
      // Desvio no meio da ronda (throttled ~0.8m de jogo) para reagir a problemas reais próximos ou chamados do QA
      if (absNow - routine.lastObservationAtMin >= 0.8) {
        routine.lastObservationAtMin = absNow;
        const deviation = findMidPatrolDeviationTarget(sup, routine, ctx);
        if (deviation) {
          routine.targetKind = deviation.kind;
          routine.targetId = deviation.id;
          routine.targetLabel = deviation.label;
          routine.targetX = deviation.x;
          routine.targetY = deviation.y;
          routine.visibleAction = `Desviando rota para ${deviation.label}`;
        }
      }

      const dist = Math.hypot(routine.targetX - curX, routine.targetY - curY);
      if (dist <= 0.65) {
        if (routine.targetKind === 'employee' && routine.targetId) {
          routine.phase = 'conversing';
          routine.interactingEmployeeId = routine.targetId;
          routine.phaseElapsedMin = 0;
          routine.phaseDurationMin = 2.0;
          routine.visibleAction = `Conversando com ${routine.targetLabel}`;
        } else {
          routine.phase = 'investigating';
          routine.phaseElapsedMin = 0;
          routine.phaseDurationMin = getInvestigationDurationMin(sup);
          routine.visibleAction = `Investigando ${routine.targetLabel}`;
        }
      } else {
        routine.visibleAction = `Patrulhando rumo a ${routine.targetLabel}`;
      }
      continue;
    }

    if (routine.phase === 'investigating') {
      routine.phaseElapsedMin += dt;
      routine.visibleAction = `Investigando ${routine.targetLabel}`;
      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        routine.lastObservationAtMin = absNow;
        const prevPhase = routine.phase;
        if (routine.targetKind === 'machine' && routine.targetId) {
          handleMachineInvestigation(sup, routine, routine.targetId as MachineId, ctx);
        } else if (routine.targetKind === 'quality_escalation' && routine.targetId) {
          const esc = (management.qaEscalations ?? []).find((e) => e.id === routine.targetId);
          if (esc && (esc.status === 'pending' || esc.status === 'supervisor_checking')) {
            const res = handleSupervisorQAEscalation(sup, esc, {
              management,
              machines: ctx.machines,
              elapsedMin,
              absNow,
              emit: ctx.emit,
              openMaintenanceCall: ctx.openMaintenanceCall,
              pauseMachineForVerification:
                ctx.pauseMachineForVerification ?? (() => {}),
              syncWorkerFromEmployee: ctx.syncWorkerFromEmployee,
            });
            appendSupervisorLog(management, sup, elapsedMin, {
              kind: 'investigation',
              targetLabel: `QA · ${QA_AREA_LABELS[esc.area]}`,
              finding: res.finding,
              actionTaken: res.actionTaken,
              recommendedAction: res.recommendedAction,
            });
            // Só gera aviso ao jogador quando há relevância real (defeito confirmado ou parada desnecessária)
            if (res.severity !== 'info' || res.unnecessaryStop) {
              pushSupervisorAdvisory(management, sup, elapsedMin, {
                category: 'quality',
                severity: res.severity,
                message: res.advisoryMessage,
                recommendedAction: res.recommendedAction,
                targetMachineId: esc.machineId,
                canDelegateToSupervisor: false,
              });
            }
          }
        } else if (
          routine.targetKind === 'warehouse' ||
          routine.targetKind === 'expedition' ||
          routine.targetKind === 'dock'
        ) {
          handleLogisticsZoneInvestigation(sup, routine.targetKind, ctx);
        } else if (routine.targetKind === 'maintenance') {
          handleMaintenanceInvestigation(sup, ctx);
        }

        // Se a investigação iniciou uma conversa, mantém phase='conversing'; caso contrário segue patrulha
        if (routine.phase === prevPhase) {
          const nextWp = pickNextPatrolTarget(sup, routine, ctx);
          routine.phase = 'moving';
          routine.targetKind = nextWp.kind;
          routine.targetId = nextWp.id;
          routine.targetLabel = nextWp.label;
          routine.targetX = nextWp.x;
          routine.targetY = nextWp.y;
          routine.phaseElapsedMin = 0;
          routine.interactingEmployeeId = null;
          routine.visibleAction = `Patrulhando rumo a ${nextWp.label}`;
        }
      }
      continue;
    }

    if (routine.phase === 'conversing') {
      routine.phaseElapsedMin += dt;
      const target = management.employees.find(
        (e) => e.id === routine.interactingEmployeeId && e.active
      );
      if (target) {
        const pos = ctx.getEmployeeCoords(target);
        routine.targetX = Math.max(1.1, pos.x - 0.4);
        routine.targetY = pos.y + 0.12;
        routine.visibleAction = `Conversando com ${target.name}`;
      }

      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        if (target) {
          const reason =
            (routine.pendingFinding as 'absence' | 'fatigue_or_strain' | 'low_output' | 'delegated_followup') ??
            'absence';
          const outcome = applySupervisorEmployeeInteraction(sup, target, reason, ctx);
          appendSupervisorLog(management, sup, elapsedMin, {
            kind: 'conversation',
            targetLabel: target.name,
            finding:
              reason === 'absence'
                ? `${target.name} estava fora do ritmo/posto.`
                : reason === 'fatigue_or_strain'
                  ? `${target.name} demonstrou sinais de cansaço ou tensão.`
                  : `Rendimento abaixo do esperado com ${target.name}.`,
            actionTaken: outcome.actionTaken,
            recommendedAction: outcome.recommendedAction,
          });
          if (outcome.advisoryNeeded && outcome.advisoryText) {
            pushSupervisorAdvisory(management, sup, elapsedMin, {
              category: 'people',
              severity: 'attention',
              message: outcome.advisoryText,
              recommendedAction: outcome.recommendedAction ?? 'Decidir próxima ação com o funcionário.',
              targetEmployeeId: target.id,
              canDelegateToSupervisor: true,
            });
          }
        }
        const nextWp = pickNextPatrolTarget(sup, routine, ctx);
        routine.phase = 'moving';
        routine.targetKind = nextWp.kind;
        routine.targetId = nextWp.id;
        routine.targetLabel = nextWp.label;
        routine.targetX = nextWp.x;
        routine.targetY = nextWp.y;
        routine.phaseElapsedMin = 0;
        routine.interactingEmployeeId = null;
        routine.pendingFinding = null;
        routine.visibleAction = `Patrulhando rumo a ${nextWp.label}`;
      }
    }
  }
}

/**
 * Clima emergente da fábrica: deriva da condição real (estresse, motivação, lealdade,
 * reclamações e recusas) dos funcionários ativos no turno, e não de um bônus fixo
 * artificial de personalidade do supervisor.
 */
export function computeEmergentClimateDriftPerMin(
  state: ManagementState,
  absNow: number
): number {
  const active = state.employees.filter(
    (e) => e.active && e.shift === state.activeShift && isEmployeeAvailableForDuty(e)
  );
  if (active.length === 0) return 0;

  let avgStress = 0;
  let avgMotivation = 0;
  let avgLoyalty = 0;
  let tenseCount = 0;

  for (const emp of active) {
    avgStress += emp.condition.stress;
    avgMotivation += emp.condition.motivation;
    avgLoyalty += emp.loyalty;
    if (
      emp.breakBehavior === 'complaining' ||
      emp.breakBehavior === 'refusing' ||
      emp.refusingUntilMin > absNow ||
      emp.condition.stress >= 72
    ) {
      tenseCount += 1;
    }
  }

  avgStress /= active.length;
  avgMotivation /= active.length;
  avgLoyalty /= active.length;

  const stressEffect = (32 - avgStress) * 0.00075;
  const motivationEffect = (avgMotivation - 58) * 0.00065;
  const loyaltyEffect = (avgLoyalty - 56) * 0.00035;
  const frictionPenalty = (tenseCount / active.length) * 0.042;

  return Math.max(-0.07, Math.min(0.045, stressEffect + motivationEffect + loyaltyEffect - frictionPenalty));
}

export function resolveSupervisorAdvisoryAction(
  advisoryId: string,
  decision: 'delegate' | 'handle_personally' | 'dismiss',
  ctx: SupervisorStepContext
): boolean {
  const { management, elapsedMin } = ctx;
  const adv = management.supervisorAdvisories.find((a) => a.id === advisoryId && a.status === 'open');
  if (!adv) return false;

  if (decision === 'dismiss') {
    adv.status = 'dismissed';
    adv.playerOutcomeNote = 'Ciente — acompanhamento mantido.';
    return true;
  }

  if (decision === 'handle_personally') {
    adv.status = 'handled_by_player';
    adv.playerOutcomeNote = 'Gerência assumiu a tratativa pessoalmente.';
    const sup = management.employees.find((e) => e.id === adv.supervisorId && e.active);
    if (sup) {
      appendSupervisorLog(management, sup, elapsedMin, {
        kind: 'advisory',
        targetLabel: adv.targetEmployeeId
          ? management.employees.find((e) => e.id === adv.targetEmployeeId)?.name ?? 'Equipe'
          : 'Operação',
        finding: adv.message,
        actionTaken: 'Gerência optou por tratar o caso pessoalmente.',
      });
    }
    return true;
  }

  // decision === 'delegate'
  adv.status = 'delegated';
  const sup = management.employees.find((e) => e.id === adv.supervisorId && e.active);
  const target = adv.targetEmployeeId
    ? management.employees.find((e) => e.id === adv.targetEmployeeId && e.active)
    : undefined;

  if (sup && target) {
    const outcome = applySupervisorEmployeeInteraction(sup, target, 'delegated_followup', ctx);
    adv.playerOutcomeNote = outcome.actionTaken;
    appendSupervisorLog(management, sup, elapsedMin, {
      kind: 'conversation',
      targetLabel: target.name,
      finding: `Retorno autorizado pela gerência sobre ${target.name}.`,
      actionTaken: outcome.actionTaken,
    });
  } else if (sup && adv.category === 'logistics') {
    const res = prioritizeLogisticsBySupervisor(management, sup, ctx.absNow);
    adv.playerOutcomeNote = res.summary ?? 'Supervisor manteve prioridade logística.';
  } else {
    adv.playerOutcomeNote = 'Supervisor autorizado a acompanhar o ponto.';
  }
  return true;
}

export function getSupervisorLogisticsWaypoint(zone: keyof typeof LOGISTICS_ZONE_COORDS): { x: number; y: number } {
  return LOGISTICS_ZONE_COORDS[zone];
}
