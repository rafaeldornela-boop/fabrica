import { ShiftClock, SHIFT_DURATION_MIN } from './clock';
import {
  formatShiftTime,
  getInterventionLabel,
  getToolLabel,
} from './formatters';
import {
  createInitialIncident,
  getPressDefectProbability,
  updateIncidentProgression,
} from './incidentSystem';
import {
  buildFindingSnapshot,
  INVESTIGATION_DURATIONS_MIN,
} from './investigationSystem';
import {
  createInitialMachines,
  updateMachineInternalMetrics,
} from './machines';
import { createInitialFactoryIssues, updateFactoryIssues } from './factoryIssues';
import {
  createInitialManagementState,
  declineContract as declineManagementContract,
  dispatchVehicle as dispatchManagementVehicle,
  expandFactory as expandManagementFactory,
  moveRouteStop as moveManagementRouteStop,
  resolveFacilityIssue as resolveManagementFacilityIssue,
  signContract as signManagementContract,
  startFacilityConstruction,
  toggleRouteStop as toggleManagementRouteStop,
  updateManagement,
  getManagementSnapshot,
  hireEmployee as hireManagementEmployee,
  dismissEmployee as dismissManagementEmployee,
  setShiftCount as setManagementShiftCount,
  interviewCandidate as interviewManagementCandidate,
  startTraining as startManagementTraining,
  promoteEmployee as promoteManagementEmployee,
  payTeamBonus as payManagementBonus,
  authorizeOvertime as authorizeManagementOvertime,
  startResearch as startManagementResearch,
  advanceToNextCompanyDay,
  assignEmployeeToMachine as assignManagementEmployeeMachine,
  changeEmployeeRole as changeManagementEmployeeRole,
  changeProductionProduct as changeManagementProduct,
  requestContractExtension as requestManagementContractExtension,
  scheduleNightMaintenance as scheduleManagementNightMaintenance,
  warnEmployee as warnManagementEmployee,
  resolveEmployeeHR as resolveManagementEmployeeHR,
  recordEmployeeHistory,
  getProductDefinition,
  postAccounting,
  buyAuxMachine as buyManagementAuxMachine,
  startAuxMachineMaintenance as startManagementAuxMaintenance,
  startProductResearch as startManagementProductResearch,
  startEquipmentTechResearch as startManagementEquipmentTechResearch,
} from './factoryManagement';
import {
  computeActualUnitsPerHour,
  computeCommissioningPenalties,
  computeMachineUpgradeModifiers,
  createCommissioningChecklistForModel,
  getAuxMachineDefinition,
  getEquipmentTechDefinition,
  getMachineModel,
  getMachineUpgradeDefinition,
  getProductResearchDefinition,
} from './equipmentCatalog';
import { formatGridCoord } from './factoryLayout';
import {
  ActiveInvestigation,
  AuxMachineType,
  BeltItem,
  DiagnosticAssessmentItem,
  EmployeeState,
  EquipmentTechId,
  FactoryIssues,
  EmployeeRole,
  InstalledAuxMachine,
  InterviewTopic,
  TrainingCourseId,
  ResearchProjectId,
  ProductId,
  ProductResearchId,
  MaintenanceProvider,
  MaintenanceFallback,
  FacilityType,
  LogisticsStopId,
  ManagementState,
  IncidentState,
  InterventionRecord,
  InterventionType,
  InvestigationFinding,
  InvestigationTool,
  MachineId,
  MachineModelId,
  MachineState,
  MachineUpgradeId,
  OrderState,
  ShiftReport,
  SimulationSnapshot,
  SpeedMultiplier,
  SpontaneousFaultKind,
  TimelineEvent,
  VisualPulse,
  WorkerId,
  WorkerState,
} from './types';
import {
  buildLivingDialogue,
  computeOperatorEffectiveness,
  createInitialWorkers,
  generateSpontaneousBubble,
  getStationCoords,
  resolvePressureReaction,
  updateWorkers,
} from './workers';

const MAX_PULSES = 48;

export interface SimulationCallbacks {
  onFindingComplete?: (finding: InvestigationFinding) => void;
  onShiftFinished?: () => void;
  onSpontaneousFault?: (machineId: MachineId, kind: SpontaneousFaultKind) => void;
  onAuxPaintCycle?: () => void;
}

export class SimulationEngine {
  public clock = new ShiftClock();
  public machines: Record<MachineId, MachineState> = createInitialMachines();
  public workers: Record<WorkerId, WorkerState> = createInitialWorkers();
  public incident: IncidentState = createInitialIncident();
  public factoryIssues: FactoryIssues = createInitialFactoryIssues();
  public management: ManagementState = createInitialManagementState();

  public belt1: BeltItem[] = [];
  public belt2: BeltItem[] = [];
  public assemblyInputBuffer: BeltItem[] = [];
  public packagingInputBuffer: BeltItem[] = [];

  public orders: OrderState[] = this.createInitialOrders();
  public goodPacked = 0;
  public defectivePacked = 0;
  public scrappedAtAssembly = 0;

  public belt1Offset = 0;
  public belt2Offset = 0;

  public activeInvestigation: ActiveInvestigation | null = null;
  public findings: Partial<
    Record<MachineId, Partial<Record<InvestigationTool, InvestigationFinding>>>
  > = {};

  public timelineEvents: TimelineEvent[] = [];
  public interventions: InterventionRecord[] = [];

  // Pool pré-alocado de partículas (zero alocação no loop de render)
  public pulsePool: VisualPulse[] = Array.from({ length: MAX_PULSES }, () => ({
    active: false,
    kind: 'press_stroke',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ageSec: 0,
    maxAgeSec: 1,
    intense: false,
  }));
  private pulseCursor = 0;

  public callbacks: SimulationCallbacks = {};

  private nextItemId = 1;
  private nextEventId = 1;
  private defectAccumulator = 0;
  private scrapAccumulator = 0;
  private assemblyLeakDefectAccumulator = 0;
  private bearingDefectAccumulator = 0;
  private totalInvestigationTimeMin = 0;
  private assemblyLeakInvestigated = false;
  private packagingBearingInvestigated = false;
  private tapeInvestigated = false;
  private assemblyCurrentItem: BeltItem | null = null;
  private assemblyClearingScrap = false;
  private packagingCurrentItem: BeltItem | null = null;
  private oilPuffCooldown = 0;
  private finishNotified = false;
  private lastOrderShift = 1;

  // Rastreamento para avaliação no relatório final
  private pressToolsAfterSymptom = new Set<InvestigationTool>();
  private assemblyToolsAfterDefect = new Set<InvestigationTool>();
  private packagingToolsAfterImpact = new Set<InvestigationTool>();
  private lastInterventionTimeByMachine: Partial<Record<MachineId, number>> = {};
  private tapeChangeRemainingMin = 0;
  private commissioningGuidedIds = new Set<string>();
  private faultVisualCooldown = 0;
  private faultCheckAccumMin = 0;
  private lastSpontaneousFaultAtMin = -999;

  private createInitialOrders(): OrderState[] {
    return [
      {
        id: 'O-104',
        name: 'Pedido #104',
        targetUnits: 40,
        cumulativeThreshold: 40,
        deadlineMin: 270, // 12:30
        completedAtMin: null,
      },
      {
        id: 'O-105',
        name: 'Pedido #105',
        targetUnits: 28,
        cumulativeThreshold: 68,
        deadlineMin: 465, // 15:45
        completedAtMin: null,
      },
    ];
  }

  private addOrdersForShift(shift: number): void {
    const previousThreshold = this.goodPacked;
    const firstTarget = 42 + (shift % 2) * 4;
    const secondTarget = 38 + ((shift + 1) % 2) * 5;
    const start = (shift - 1) * SHIFT_DURATION_MIN;
    this.orders.push(
      { id: `O-${104 + this.orders.length}`, name: `Pedido turno ${shift} · A`, targetUnits: firstTarget, cumulativeThreshold: previousThreshold + firstTarget, deadlineMin: start + 270, completedAtMin: null },
      { id: `O-${104 + this.orders.length + 1}`, name: `Pedido turno ${shift} · B`, targetUnits: secondTarget, cumulativeThreshold: previousThreshold + firstTarget + secondTarget, deadlineMin: start + 465, completedAtMin: null }
    );
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'order', title: `Novos pedidos para o turno ${shift}`, description: `A carteira comercial recebeu ${firstTarget + secondTarget} caixas em duas entregas com prazos próprios.` });
  }

  public reset(): void {
    this.clock.reset();
    this.tapeChangeRemainingMin = 0;
    this.machines = createInitialMachines();
    this.workers = createInitialWorkers();
    this.incident = createInitialIncident();
    this.factoryIssues = createInitialFactoryIssues();
    this.management = createInitialManagementState();
    this.clock.setDuration(SHIFT_DURATION_MIN * this.management.shiftCount);
    this.belt1 = [];
    this.belt2 = [];
    this.assemblyInputBuffer = [];
    this.packagingInputBuffer = [];
    this.orders = this.createInitialOrders();
    this.goodPacked = 0;
    this.defectivePacked = 0;
    this.scrappedAtAssembly = 0;
    this.belt1Offset = 0;
    this.belt2Offset = 0;
    this.activeInvestigation = null;
    this.findings = {};
    this.timelineEvents = [];
    this.interventions = [];
    for (let i = 0; i < this.pulsePool.length; i++) {
      this.pulsePool[i].active = false;
    }
    this.pulseCursor = 0;
    this.nextItemId = 1;
    this.nextEventId = 1;
    this.defectAccumulator = 0;
    this.scrapAccumulator = 0;
    this.assemblyLeakDefectAccumulator = 0;
    this.bearingDefectAccumulator = 0;
    this.totalInvestigationTimeMin = 0;
    this.assemblyLeakInvestigated = false;
    this.packagingBearingInvestigated = false;
    this.tapeInvestigated = false;
    this.assemblyCurrentItem = null;
    this.assemblyClearingScrap = false;
    this.packagingCurrentItem = null;
    this.oilPuffCooldown = 0;
    this.finishNotified = false;
    this.lastOrderShift = 1;
    this.pressToolsAfterSymptom.clear();
    this.assemblyToolsAfterDefect.clear();
    this.packagingToolsAfterImpact.clear();
    this.lastInterventionTimeByMachine = {};
    this.commissioningGuidedIds.clear();
    this.faultVisualCooldown = 0;
  }

  public setSpeed(speed: SpeedMultiplier): void {
    this.clock.setSpeed(speed);
  }

  public buildFacility(type: FacilityType): boolean {
    const built = startFacilityConstruction(this.management, type);
    if (built) {
      const definition = this.management.facilities[this.management.facilities.length - 1];
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Obras iniciadas: ${definition.name}`,
        description: `A construção foi contratada. Entrada em operação em aproximadamente ${Math.ceil(definition.constructionRemainingMin)} min.`,
      });
    }
    return built;
  }

  public expandFactory(): boolean {
    const previous = this.management.expansionLevel;
    const expanded = expandManagementFactory(this.management);
    if (expanded) {
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Obra de expansão · Módulo ${previous + 1}`,
        description: `Preparação do terreno da Ala ${previous + 2} iniciada (${Math.ceil(this.management.expansionRemainingMin)} min).`,
      });
    }
    return expanded;
  }

  public setShiftCount(count: 1 | 2 | 3): boolean {
    if (!setManagementShiftCount(this.management, count, this.clock.elapsedMin)) return false;
    const updated = this.clock.setDuration(SHIFT_DURATION_MIN * count);
    if (updated) {
      this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `Operação ajustada para ${count} turno(s)`, description: `A jornada total agora será de ${count * 8} horas. Cada turno exige sua própria escala de pessoal.` });
    }
    return updated;
  }

  public hireEmployee(role: EmployeeRole, shift: 1 | 2 | 3, candidateId?: string): boolean {
    const employee = hireManagementEmployee(this.management, role, shift, this.clock.elapsedMin, candidateId);
    if (!employee) return false;
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `Contratação: ${employee.name}`, description: `${employee.role === 'operator' ? 'Operador' : employee.role === 'mechanic' ? 'Mecânico' : employee.role === 'supervisor' ? 'Supervisor' : employee.role === 'manager' ? 'Gerente' : 'Faxineiro'} contratado para o turno ${shift}. O salário será lançado no fechamento do turno.` });
    return true;
  }

  public dismissEmployee(employeeId: string, cause: 'without_cause' | 'just_cause' = 'without_cause'): boolean {
    const result = dismissManagementEmployee(this.management, employeeId, this.clock.elapsedMin, cause);
    if (!result) return false;
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `Desligamento: ${result.employee.name}`, description: cause === 'without_cause' ? `Demissão sem justa causa. Custo rescisório lançado: R$ ${result.cost.toLocaleString('pt-BR')}, incluindo multa de FGTS e aviso prévio simulado.` : 'Demissão por justa causa autorizada após pelo menos três advertências registradas nos últimos sete dias.' });
    return true;
  }

  public warnEmployee(employeeId: string): number {
    const count = warnManagementEmployee(this.management, employeeId, this.clock.elapsedMin, 'Advertência formal de desempenho');
    if (count > 0) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: 'Advertência registrada', description: `${this.management.employees.find((employee) => employee.id === employeeId)?.name ?? 'Funcionário'} recebeu advertência. Registros expiram após sete dias.` });
    return count;
  }

  public resolveEmployeeHR(employeeId: string): boolean {
    const resolved = resolveManagementEmployeeHR(this.management, employeeId, this.clock.elapsedMin);
    if (resolved) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: 'Atendimento de RH concluído', description: `${this.management.employees.find((employee) => employee.id === employeeId)?.name ?? 'Funcionário'} foi ouvido pelo RH. Lealdade e cooperação melhoraram.` });
    return resolved;
  }

  public assignEmployeeToMachine(employeeId: string, machineId: MachineId | null): boolean {
    const emp = this.management.employees.find((e) => e.id === employeeId && e.active);
    if (!emp) return false;
    const prevMachineId = emp.assignedMachineId;
    const res = assignManagementEmployeeMachine(
      this.management,
      employeeId,
      machineId,
      this.clock.elapsedMin
    );
    if (!res.ok) return false;

    this.syncMachineAssignedEmployees();
    if (emp.linkedWorkerId) {
      const w = this.workers[emp.linkedWorkerId];
      if (w) {
        if (machineId) {
          w.machineId = machineId;
          const coords = getStationCoords(machineId);
          w.targetX = coords.x;
          w.targetY = coords.y;
        }
      }
    }
    const machineLabels: Record<MachineId, string> = {
      press: 'Prensa P-01',
      assembly: 'Montagem M-02',
      packaging: 'Embalagem E-03',
    };
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      machineId: machineId ?? prevMachineId ?? undefined,
      title: machineId ? `${emp.name} designado para ${machineLabels[machineId]}` : `${emp.name} liberado do posto`,
      description: machineId
        ? `${emp.name} assumiu a operação da ${machineLabels[machineId]}${res.displacedName ? ` (${res.displacedName} ficou sem posto)` : ''}.`
        : `${emp.name} está disponível sem máquina fixa no momento.`,
    });
    return true;
  }

  public changeEmployeeRole(employeeId: string, newRole: EmployeeRole): boolean {
    const emp = this.management.employees.find((e) => e.id === employeeId && e.active);
    if (!emp) return false;
    const ok = changeManagementEmployeeRole(this.management, employeeId, newRole, this.clock.elapsedMin);
    if (!ok) return false;
    this.syncMachineAssignedEmployees();
    const roleLabels: Record<EmployeeRole, string> = {
      operator: 'Operador',
      mechanic: 'Mecânico',
      supervisor: 'Supervisor',
      manager: 'Gerente',
      cleaner: 'Faxineiro',
      hr: 'Analista de RH',
      sales: 'Vendedor',
      researcher: 'Pesquisador',
      quality: 'Inspetor de qualidade',
      marketer: 'Analista de marketing',
      engineer: 'Engenheiro de processos',
      trainer: 'Instrutor',
    };
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Mudança de função: ${emp.name}`,
      description: `${emp.name} agora atua como ${roleLabels[newRole]}.`,
    });
    return true;
  }

  private syncMachineAssignedEmployees(): void {
    const shift = this.management.activeShift;
    for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
      const assigned =
        this.management.employees.find(
          (e) => e.active && e.shift === shift && e.assignedMachineId === mId
        ) ?? null;
      this.machines[mId].assignedEmployeeId = assigned?.id ?? null;
    }
  }

  private getAssignedEmployeeForMachine(machineId: MachineId): EmployeeState | null {
    const absNow = this.getAbsoluteNowMin();
    const shift = this.management.activeShift;
    return (
      this.management.employees.find((e) => {
        if (!e.active || e.assignedMachineId !== machineId) return false;
        const shiftEnd = e.shift * 480;
        const absShiftEnd = this.management.totalElapsedMin + shiftEnd;
        const inShift = e.shift === shift;
        const inOvertime = e.overtimeUntilMin >= absNow && absNow >= absShiftEnd && absNow <= absShiftEnd + 120;
        return inShift || inOvertime;
      }) ?? null
    );
  }

  public callWorkerBack(workerId: WorkerId): boolean {
    const worker = this.workers[workerId];
    const awayStates = ['coffee_break', 'chatting', 'bathroom', 'napping', 'slacking', 'resting', 'wandering', 'loitering', 'seeking_colleague'];
    if (!worker || !awayStates.includes(worker.behavior)) return false;
    const employee = this.management.employees.find((item) => item.active && item.linkedWorkerId === workerId);
    worker.behavior = 'working';
    worker.restBreakUntilMin = -1;
    worker.behaviorTimerMin = 5;
    const targetMachine = employee?.assignedMachineId ?? worker.machineId;
    const coords = getStationCoords(targetMachine);
    worker.targetX = coords.x;
    worker.targetY = coords.y;
    if (employee) {
      employee.breakBehavior = 'working';
      employee.restBreakUntilMin = -1;
      employee.colleagueTargetId = null;
      this.warnEmployee(employee.id);
    }
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `${worker.name} voltou ao posto`, description: employee ? 'Você chamou a atenção do colaborador e registrou uma advertência. A contagem disciplinar considera apenas os últimos sete dias.' : 'O funcionário interrompeu a pausa e voltou ao posto.' });
    return true;
  }

  public callEmployeeBack(employeeId: string): boolean {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee) return false;
    if (employee.linkedWorkerId) return this.callWorkerBack(employee.linkedWorkerId);
    const awayStates = ['coffee_break', 'chatting', 'bathroom', 'napping', 'slacking', 'resting', 'wandering', 'loitering', 'seeking_colleague'];
    if (!awayStates.includes(employee.breakBehavior ?? 'working')) return false;
    employee.breakBehavior = 'working';
    employee.restBreakUntilMin = -1;
    employee.colleagueTargetId = null;
    employee.nextBreakAtMin = this.management.totalElapsedMin + this.clock.elapsedMin + 112;
    this.warnEmployee(employee.id);
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `${employee.name} voltou ao posto`, description: 'Você chamou a atenção do funcionário e registrou uma advertência. A contagem disciplinar considera apenas os últimos sete dias.' });
    return true;
  }

  public grantWorkerBreak(workerId: WorkerId): boolean {
    const worker = this.workers[workerId];
    if (!worker || worker.onDayOff) return false;
    const absNow = this.getAbsoluteNowMin();
    const employee = this.management.employees.find((item) => item.active && item.linkedWorkerId === workerId);
    worker.behavior = 'resting';
    worker.restBreakUntilMin = absNow + 10;
    worker.behaviorTimerMin = 10;
    worker.targetX = 4.1;
    worker.targetY = 7.82;
    worker.condition.stress = Math.max(8, worker.condition.stress - 12);
    worker.condition.motivation = Math.min(98, worker.condition.motivation + 8);
    worker.lastDialogue = '"Valeu por liberar essa pausa, chefe! Já tomo um café e volto zerado."';
    if (employee) {
      employee.breakBehavior = 'resting';
      employee.restBreakUntilMin = worker.restBreakUntilMin;
      employee.condition = { ...worker.condition };
      employee.loyalty = Math.min(100, employee.loyalty + 3);
      employee.lastDialogue = worker.lastDialogue;
      recordEmployeeHistory(this.management, employee, 'Pausa autorizada sem advertência', this.clock.elapsedMin);
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Pausa autorizada: ${worker.name}`,
      description: `${worker.name} foi descansar por 10 min sem advertência para recuperar o ritmo.`,
    });
    return true;
  }

  public grantEmployeeBreak(employeeId: string): boolean {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee || employee.onDayOff) return false;
    if (employee.linkedWorkerId) return this.grantWorkerBreak(employee.linkedWorkerId);
    const absNow = this.getAbsoluteNowMin();
    employee.breakBehavior = 'resting';
    employee.restBreakUntilMin = absNow + 10;
    employee.breakStartedAtMin = absNow;
    employee.condition.stress = Math.max(8, employee.condition.stress - 12);
    employee.condition.motivation = Math.min(98, employee.condition.motivation + 8);
    employee.loyalty = Math.min(100, employee.loyalty + 3);
    employee.lastDialogue = '"Obrigado pela pausa, chefe. Já recupero o fôlego!"';
    recordEmployeeHistory(this.management, employee, 'Pausa autorizada sem advertência', this.clock.elapsedMin);
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Pausa autorizada: ${employee.name}`,
      description: `${employee.name} saiu em pausa autorizada sem penalidade.`,
    });
    return true;
  }

  public grantWorkerDayOff(workerId: WorkerId): boolean {
    const worker = this.workers[workerId];
    if (!worker || worker.onDayOff) return false;
    const employee = this.management.employees.find((item) => item.active && item.linkedWorkerId === workerId);
    worker.onDayOff = true;
    worker.behavior = 'day_off';
    worker.pendingRequest = null;
    worker.restBreakUntilMin = -1;
    worker.pressuredUntilMin = -1;
    worker.condition.sleep = Math.max(8, worker.condition.sleep - 30);
    worker.condition.stress = Math.max(8, worker.condition.stress - 28);
    worker.condition.motivation = Math.min(96, worker.condition.motivation + 14);
    worker.lastDialogue = '"Obrigado pela folga de hoje, chefe! Amanhã chego inteiro na linha."';
    if (employee) {
      employee.onDayOff = true;
      employee.breakBehavior = 'day_off';
      employee.pendingRequest = null;
      employee.restBreakUntilMin = -1;
      employee.pressuredUntilMin = -1;
      employee.refusingUntilMin = -1;
      employee.loyalty = Math.min(100, employee.loyalty + 7);
      employee.condition = { ...worker.condition };
      employee.lastDialogue = worker.lastDialogue;
      recordEmployeeHistory(this.management, employee, 'Folga concedida no turno', this.clock.elapsedMin);
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Folga concedida: ${worker.name}`,
      description: `${worker.name} foi dispensado do restante do turno para descanso completo.`,
    });
    return true;
  }

  public grantEmployeeDayOff(employeeId: string): boolean {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee || employee.onDayOff) return false;
    if (employee.linkedWorkerId) return this.grantWorkerDayOff(employee.linkedWorkerId);
    employee.onDayOff = true;
    employee.breakBehavior = 'day_off';
    employee.pendingRequest = null;
    employee.restBreakUntilMin = -1;
    employee.pressuredUntilMin = -1;
    employee.refusingUntilMin = -1;
    employee.loyalty = Math.min(100, employee.loyalty + 7);
    employee.condition.sleep = Math.max(8, employee.condition.sleep - 30);
    employee.condition.stress = Math.max(8, employee.condition.stress - 28);
    employee.condition.motivation = Math.min(96, employee.condition.motivation + 14);
    employee.lastDialogue = '"Muito obrigado pela folga, chefe. Amanhã compenso na linha!"';
    recordEmployeeHistory(this.management, employee, 'Folga concedida no turno', this.clock.elapsedMin);
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Folga concedida: ${employee.name}`,
      description: `${employee.name} foi liberado do turno para descanso completo.`,
    });
    return true;
  }

  public askSupervisorToCallWorkerBack(workerId: WorkerId): boolean {
    const worker = this.workers[workerId];
    const awayStates = ['coffee_break', 'chatting', 'bathroom', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague'];
    if (!worker || !awayStates.includes(worker.behavior)) return false;
    const hasSupervisor = this.management.supervisorsOnDuty > 0 || this.management.employees.some(
      (e) => e.active && e.shift === this.management.activeShift && e.role === 'supervisor' && !e.onDayOff && (e.breakBehavior ?? 'working') === 'working'
    );
    if (!hasSupervisor) return false;
    const employee = this.management.employees.find((item) => item.active && item.linkedWorkerId === workerId);
    const coords = getStationCoords(employee?.assignedMachineId ?? worker.machineId);
    worker.behavior = 'working';
    worker.behaviorTimerMin = 5;
    worker.targetX = coords.x;
    worker.targetY = coords.y;
    worker.lastDialogue = '"O supervisor acabou de me chamar, já tô assumindo o posto de volta."';
    if (employee) {
      employee.breakBehavior = 'working';
      employee.colleagueTargetId = null;
      employee.lastDialogue = worker.lastDialogue;
      recordEmployeeHistory(this.management, employee, 'Chamado de volta pelo supervisor', this.clock.elapsedMin);
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Supervisor chamou ${worker.name}`,
      description: 'O supervisor encaminhou o colaborador de volta ao posto sem advertência formal.',
    });
    return true;
  }

  public askSupervisorToCallEmployeeBack(employeeId: string): boolean {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee) return false;
    if (employee.linkedWorkerId) return this.askSupervisorToCallWorkerBack(employee.linkedWorkerId);
    const awayStates = ['coffee_break', 'chatting', 'bathroom', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague'];
    if (!awayStates.includes(employee.breakBehavior ?? 'working')) return false;
    const hasSupervisor = this.management.supervisorsOnDuty > 0 || this.management.employees.some(
      (e) => e.active && e.shift === this.management.activeShift && e.role === 'supervisor' && !e.onDayOff && (e.breakBehavior ?? 'working') === 'working'
    );
    if (!hasSupervisor) return false;
    employee.breakBehavior = 'working';
    employee.colleagueTargetId = null;
    employee.nextBreakAtMin = this.getAbsoluteNowMin() + 95;
    employee.lastDialogue = '"O supervisor pediu pra eu voltar ao setor, já retomei."';
    recordEmployeeHistory(this.management, employee, 'Chamado de volta pelo supervisor', this.clock.elapsedMin);
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Supervisor chamou ${employee.name}`,
      description: 'O supervisor encaminhou o colaborador de volta à função.',
    });
    return true;
  }

  public pressureWorker(workerId: WorkerId): boolean {
    const worker = this.workers[workerId];
    if (!worker || worker.onDayOff) return false;
    const absNow = this.getAbsoluteNowMin();
    const employee = this.management.employees.find((item) => item.active && item.linkedWorkerId === workerId);
    const awayStates = ['coffee_break', 'chatting', 'bathroom', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague'];
    if (awayStates.includes(worker.behavior)) {
      const coords = getStationCoords(employee?.assignedMachineId ?? worker.machineId);
      worker.behavior = 'working';
      worker.targetX = coords.x;
      worker.targetY = coords.y;
    }

    const reaction = resolvePressureReaction({
      name: worker.name,
      personality: worker.personality,
      condition: worker.condition,
      pressureCountToday: employee?.pressureCountToday ?? 0,
      absNowMin: absNow,
    });

    worker.condition.stress = Math.min(100, worker.condition.stress + reaction.stressDelta);
    worker.condition.motivation = Math.max(15, worker.condition.motivation + reaction.motivationDelta);
    if (reaction.requestAfter && !worker.pendingRequest) {
      worker.pendingRequest = reaction.requestAfter;
    }
    if (reaction.refusesWork) {
      worker.behavior = 'refusing';
      worker.pressuredUntilMin = -1;
    } else {
      worker.pressuredUntilMin = absNow + 75;
    }
    worker.lastDialogue = reaction.reactionLine;
    const bubble = {
      text: reaction.reactionLine.replace(/^"|"$/g, '').slice(0, 44),
      kind: 'complaint' as const,
      unreliable: false,
      createdAtMin: absNow,
      expiresAtMin: absNow + 10,
    };
    worker.activeBubble = bubble;

    if (employee) {
      employee.pressureCountToday = (employee.pressureCountToday ?? 0) + 1;
      employee.pressuredUntilMin = worker.pressuredUntilMin;
      employee.refusingUntilMin = reaction.refusesWork ? reaction.refuseUntilMin : -1;
      if (reaction.refusesWork) employee.breakBehavior = 'refusing';
      else if (awayStates.includes(employee.breakBehavior ?? 'working')) employee.breakBehavior = 'working';
      employee.pendingRequest = worker.pendingRequest;
      employee.loyalty = Math.max(15, employee.loyalty + reaction.loyaltyDelta);
      employee.condition = { ...worker.condition };
      employee.lastDialogue = worker.lastDialogue;
      employee.activeBubble = { ...bubble };
      recordEmployeeHistory(
        this.management,
        employee,
        reaction.refusesWork ? 'Recusou serviço após cobrança direta' : 'Recebeu cobrança de ritmo',
        this.clock.elapsedMin
      );
    }

    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: reaction.refusesWork ? `${worker.name} recusou o serviço` : `Cobrança de ritmo: ${worker.name}`,
      description: reaction.timelineNote,
    });
    return true;
  }

  public pressureEmployee(employeeId: string): boolean {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee || employee.onDayOff) return false;
    if (employee.linkedWorkerId) return this.pressureWorker(employee.linkedWorkerId);
    const absNow = this.getAbsoluteNowMin();

    const reaction = resolvePressureReaction({
      name: employee.name,
      personality: employee.personality,
      condition: employee.condition,
      pressureCountToday: employee.pressureCountToday ?? 0,
      absNowMin: absNow,
    });

    employee.pressureCountToday = (employee.pressureCountToday ?? 0) + 1;
    employee.condition.stress = Math.min(100, employee.condition.stress + reaction.stressDelta);
    employee.condition.motivation = Math.max(15, employee.condition.motivation + reaction.motivationDelta);
    employee.loyalty = Math.max(15, employee.loyalty + reaction.loyaltyDelta);
    if (reaction.requestAfter && !employee.pendingRequest) {
      employee.pendingRequest = reaction.requestAfter;
    }
    if (reaction.refusesWork) {
      employee.breakBehavior = 'refusing';
      employee.refusingUntilMin = reaction.refuseUntilMin;
      employee.pressuredUntilMin = -1;
    } else {
      employee.breakBehavior = 'working';
      employee.pressuredUntilMin = absNow + 75;
    }
    employee.lastDialogue = reaction.reactionLine;
    employee.activeBubble = {
      text: reaction.reactionLine.replace(/^"|"$/g, '').slice(0, 44),
      kind: 'complaint',
      unreliable: false,
      createdAtMin: absNow,
      expiresAtMin: absNow + 10,
    };
    recordEmployeeHistory(
      this.management,
      employee,
      reaction.refusesWork ? 'Recusou serviço após cobrança direta' : 'Recebeu cobrança de ritmo',
      this.clock.elapsedMin
    );
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: reaction.refusesWork ? `${employee.name} recusou o serviço` : `Cobrança de ritmo: ${employee.name}`,
      description: reaction.timelineNote,
    });
    return true;
  }

  public grantEmployeeRaise(employeeId: string): boolean {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee) return false;
    const raise = Math.max(12, Math.ceil(employee.salaryPerShift * 0.08));
    employee.salaryPerShift += raise;
    employee.pendingRequest = null;
    employee.refusingUntilMin = -1;
    if (employee.breakBehavior === 'refusing') employee.breakBehavior = 'working';
    employee.loyalty = Math.min(100, employee.loyalty + 10);
    employee.condition.stress = Math.max(10, employee.condition.stress - 16);
    employee.condition.motivation = Math.min(98, employee.condition.motivation + 15);
    employee.lastDialogue = '"Agora sim dá ânimo de segurar a bronca na linha, chefe!"';
    recordEmployeeHistory(this.management, employee, `Reajuste salarial concedido (+R$ ${raise}/turno)`, this.clock.elapsedMin);
    if (employee.linkedWorkerId) {
      const worker = this.workers[employee.linkedWorkerId];
      if (worker) {
        worker.pendingRequest = null;
        if (worker.behavior === 'refusing') worker.behavior = 'working';
        worker.condition = { ...employee.condition };
        worker.lastDialogue = employee.lastDialogue;
      }
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Reajuste concedido: ${employee.name}`,
      description: `Salário por turno ajustado em +R$ ${raise}. Moral e motivação subiram.`,
    });
    return true;
  }

  public talkToWorker(workerId: WorkerId): string | null {
    const worker = this.workers[workerId];
    if (!worker) return null;
    this.advanceByGameMinutes(2);
    const employee = this.management.employees.find((item) => item.active && item.linkedWorkerId === workerId);
    const machineId = employee?.assignedMachineId ?? worker.machineId;
    const machine = machineId ? this.machines[machineId] : undefined;
    const quote = buildLivingDialogue({
      name: worker.name,
      personality: worker.personality,
      condition: worker.condition,
      behavior: worker.behavior,
      pressured: worker.pressuredUntilMin > this.getAbsoluteNowMin(),
      onDayOff: worker.onDayOff,
      pendingRequest: worker.pendingRequest,
      skill: employee?.skill ?? worker.competence * 100,
      role: employee?.role,
      assignedMachineId: employee?.assignedMachineId ?? worker.machineId,
      machine,
      incident: this.incident,
      issues: this.factoryIssues,
      commissioningStalled: machine?.commissioningStalled,
      commissioningStallReason: machine?.commissioningStallReason,
    });
    worker.lastDialogue = quote;
    if (employee) employee.lastDialogue = quote;
    return quote;
  }

  public talkToEmployee(employeeId: string): string | null {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee) return null;
    if (employee.linkedWorkerId) return this.talkToWorker(employee.linkedWorkerId);
    this.advanceByGameMinutes(2);
    const machine = employee.assignedMachineId ? this.machines[employee.assignedMachineId] : undefined;
    const quote = buildLivingDialogue({
      name: employee.name,
      personality: employee.personality,
      condition: employee.condition,
      behavior: employee.onDayOff ? 'day_off' : (employee.breakBehavior ?? 'working'),
      pressured: employee.pressuredUntilMin > this.getAbsoluteNowMin(),
      onDayOff: employee.onDayOff,
      pendingRequest: employee.pendingRequest,
      skill: employee.skill,
      role: employee.role,
      assignedMachineId: employee.assignedMachineId,
      machine,
      incident: this.incident,
      issues: this.factoryIssues,
      commissioningStalled: machine?.commissioningStalled,
      commissioningStallReason: machine?.commissioningStallReason,
    });
    employee.lastDialogue = quote;
    return quote;
  }

  public changeProductionProduct(productId: ProductId): boolean {
    const changed = changeManagementProduct(this.management, productId, this.clock.elapsedMin);
    if (changed) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `Preparação da linha: ${getProductDefinition(productId).name}`, description: 'A produção ficará parada durante a troca de ferramentas e regulagem. Os estoques dos produtos anteriores permanecem separados.' });
    return changed;
  }

  public requestContractExtension(contractId: string): boolean {
    const contract = this.management.contracts.find((item) => item.id === contractId);
    const extended = requestManagementContractExtension(this.management, contractId, this.clock.elapsedMin);
    if (extended && contract) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'contract', title: `Prazo renegociado: ${contract.partner}`, description: 'O prazo foi ampliado em 150 minutos mediante custo de negociação e pequena concessão comercial.' });
    return extended;
  }

  public scheduleNightMaintenance(machineId: MachineId, provider: MaintenanceProvider, fallback: MaintenanceFallback): boolean {
    const scheduled = scheduleManagementNightMaintenance(this.management, machineId, provider, fallback, this.clock.elapsedMin);
    if (scheduled) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `Manutenção noturna agendada: ${this.machines[machineId].name}`, description: `${provider === 'internal' ? 'Equipe interna' : 'Empresa terceirizada'} realizará o serviço na próxima janela noturna. ${fallback === 'stop' ? 'A linha ficará parada caso o reparo ultrapasse a noite.' : fallback === 'manual' ? 'A operação manual poderá manter parte da produção durante eventual reparo prolongado.' : 'A máquina reserva antiga poderá assumir parte da produção durante eventual reparo prolongado.'}` });
    return scheduled;
  }

  public interviewCandidate(candidateId: string, topic: InterviewTopic): string | null {
    this.advanceByGameMinutes(4);
    const result = interviewManagementCandidate(this.management, candidateId, topic, this.clock.elapsedMin);
    if (result) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: 'Entrevista realizada', description: `O RH registrou uma resposta sobre ${topic === 'experience' ? 'experiência' : topic === 'problem_solving' ? 'resolução de problemas' : topic === 'teamwork' ? 'trabalho em equipe' : 'reação sob pressão'}.` });
    return result;
  }

  public startTraining(employeeId: string, courseId: TrainingCourseId): boolean {
    const assignment = startManagementTraining(this.management, employeeId, courseId, this.clock.elapsedMin);
    if (!assignment) return false;
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `Treinamento iniciado: ${assignment.courseName}`, description: `${this.management.employees.find((employee) => employee.id === employeeId)?.name ?? 'Funcionário'} ficará fora da linha durante o curso. O turno continua normalmente.` });
    return true;
  }

  public promoteEmployee(employeeId: string): boolean {
    const promoted = promoteManagementEmployee(this.management, employeeId, this.clock.elapsedMin);
    if (promoted) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: 'Promoção registrada', description: `${this.management.employees.find((employee) => employee.id === employeeId)?.name ?? 'Funcionário'} avançou de nível. A remuneração por turno foi reajustada.` });
    return promoted;
  }

  public payTeamBonus(): boolean {
    const paid = payManagementBonus(this.management, this.clock.elapsedMin);
    if (!paid) return false;
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: 'Bonificação paga', description: `R$ ${paid.toLocaleString('pt-BR')} distribuídos à equipe do turno. Moral e lealdade melhoraram.` });
    return true;
  }

  public authorizeOvertime(): boolean {
    const shiftEnd = this.management.activeShift * SHIFT_DURATION_MIN;
    const cost = authorizeManagementOvertime(this.management, this.clock.elapsedMin);
    if (!cost) return false;
    if (this.management.activeShift === this.management.shiftCount) {
      this.clock.setDuration(Math.max(this.clock.durationMin, shiftEnd + 120));
    }
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: 'Duas horas extras autorizadas', description: `A equipe permanece até duas horas após o encerramento normal do turno. Custo adicional de R$ ${cost.toLocaleString('pt-BR')}; a fadiga aumenta.` });
    return true;
  }

  public startResearch(project: ResearchProjectId): boolean {
    const started = startManagementResearch(this.management, project);
    if (started) this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: 'Projeto de pesquisa iniciado', description: 'A divisão de pesquisas e o laboratório de P&D começaram a trabalhar no projeto.' });
    return started;
  }

  public startNextDay(): void {
    const previousDuration = this.clock.durationMin;
    advanceToNextCompanyDay(this.management, previousDuration);
    this.clock.reset(SHIFT_DURATION_MIN * this.management.shiftCount);
    // A planta, o desgaste, a equipe e os problemas não voltam ao estado inicial a cada manhã.
    for (const machineId of ['press', 'assembly', 'packaging'] as MachineId[]) {
      const machine = this.machines[machineId];
      if (machine.downtimeRemainingMin > 0) {
        const availableNightMinutes = Math.max(0, 3 - this.management.shiftCount) * 480;
        machine.downtimeRemainingMin = Math.max(0, machine.downtimeRemainingMin - availableNightMinutes);
        if (machine.downtimeRemainingMin === 0 && machine.pendingIntervention === 'maintenance') this.completeNightRepair(machineId);
      }
    }
    // Janela sem operação: um turno deixa 16h, dois deixam 8h, três turnos não deixam janela noturna.
    let nightBudget = Math.max(0, 3 - this.management.shiftCount) * 480;
    const jobs = [...this.management.pendingNightMaintenance];
    this.management.pendingNightMaintenance = [];
    for (const job of jobs) {
      const machine = this.machines[job.machineId];
      if (machine.downtimeRemainingMin > 0 || machine.status === 'MAINTENANCE') {
        this.management.pendingNightMaintenance.push(job);
        continue;
      }
      const worked = Math.min(nightBudget, job.durationMin);
      nightBudget -= worked;
      const remaining = Math.max(0, job.durationMin - worked);
      machine.pendingIntervention = 'maintenance';
      machine.downtimeRemainingMin = remaining;
      this.management.maintenanceFallback[job.machineId] = job.fallback;
      if (remaining <= 0) this.completeNightRepair(job.machineId);
      else machine.status = 'MAINTENANCE';
    }
    if (this.incident.rootCauseFixed) this.incident = createInitialIncident();
    for (const worker of Object.values(this.workers)) {
      worker.onDayOff = false;
      worker.pressuredUntilMin = -1;
      worker.restBreakUntilMin = -1;
      worker.pendingRequest = null;
      worker.condition.hunger = 14;
      worker.condition.bathroom = 10;
      worker.condition.sleep = Math.max(8, worker.condition.sleep - 42);
      worker.condition.stress = Math.max(10, worker.condition.stress - 28);
      worker.condition.discomfort = Math.max(10, worker.condition.discomfort - 32);
      worker.condition.motivation = Math.min(92, worker.condition.motivation + 8);
      if (['coffee_break', 'chatting', 'bathroom', 'resting', 'napping', 'slacking', 'day_off'].includes(worker.behavior)) worker.behavior = 'working';
      worker.behaviorTimerMin = 4 + worker.initiative * 2;
    }
    this.belt1 = []; this.belt2 = []; this.assemblyInputBuffer = []; this.packagingInputBuffer = [];
    this.orders = this.createInitialOrders();
    this.goodPacked = 0; this.defectivePacked = 0; this.scrappedAtAssembly = 0;
    this.belt1Offset = 0; this.belt2Offset = 0;
    this.activeInvestigation = null; this.findings = {};
    this.timelineEvents = []; this.interventions = [];
    this.pulsePool.forEach((pulse) => { pulse.active = false; });
    this.pulseCursor = 0; this.nextItemId = 1; this.nextEventId = 1;
    this.defectAccumulator = 0; this.scrapAccumulator = 0; this.assemblyLeakDefectAccumulator = 0; this.bearingDefectAccumulator = 0;
    this.totalInvestigationTimeMin = 0; this.assemblyLeakInvestigated = false; this.packagingBearingInvestigated = false; this.tapeInvestigated = false;
    this.assemblyCurrentItem = null; this.assemblyClearingScrap = false; this.packagingCurrentItem = null; this.oilPuffCooldown = 0; this.finishNotified = false;
    this.lastOrderShift = 1; this.pressToolsAfterSymptom.clear(); this.assemblyToolsAfterDefect.clear(); this.packagingToolsAfterImpact.clear(); this.lastInterventionTimeByMachine = {};
    this.emitTimelineEvent({ timeMin: 0, category: 'management', title: `Início do dia ${this.management.companyDay}`, description: 'A empresa manteve seu caixa, instalações, equipe, pesquisa e compromissos. Um novo ciclo de produção começou.' });
  }

  private getAbsoluteNowMin(): number {
    return this.management.totalElapsedMin + this.clock.elapsedMin;
  }

  private getStationEmployeeName(machineId: MachineId): string {
    const activeOp = this.getAssignedEmployeeForMachine(machineId);
    return activeOp ? activeOp.name : 'Posto sem operador';
  }

  private getHistoryDateLabel(): string {
    return `Dia ${this.management.companyDay} · ${formatShiftTime(this.clock.elapsedMin)}`;
  }

  private recordMachineProduction(machine: MachineState): void {
    const now = this.getAbsoluteNowMin();
    machine.productionTimestamps.push(now);
    const cutoff = now - 65;
    if (machine.productionTimestamps.length > 0 && machine.productionTimestamps[0] < cutoff) {
      machine.productionTimestamps = machine.productionTimestamps.filter((ts) => ts >= cutoff);
    }
    machine.actualUnitsPerHour = computeActualUnitsPerHour(
      machine.productionTimestamps,
      now
    );
  }

  private completeCommissioningItem(machineId: MachineId): void {
    const machine = this.machines[machineId];
    const itemId = machine.activeCommissioningItemId;
    machine.activeCommissioningItemId = null;
    machine.commissioningStalled = false;
    machine.commissioningStallReason = null;
    machine.status = 'RUNNING';
    if (!itemId) return;
    const item = machine.commissioningChecklist.find((entry) => entry.id === itemId);
    if (!item) return;

    item.done = true;
    if (item.affects === 'wear' || item.affects === 'both') {
      machine.wear = Math.max(4, machine.wear - item.weight * 0.9);
      machine.conservation = Math.min(98, 100 - machine.wear * 0.88);
    }
    if (item.affects === 'quality' || item.affects === 'both') {
      machine.productionQuality = Math.min(100, machine.productionQuality + item.weight * 2.5);
    }

    const now = this.getAbsoluteNowMin();
    const affectsLabel =
      item.affects === 'wear'
        ? 'Desgaste normalizado'
        : item.affects === 'quality'
          ? 'Qualidade estabilizada'
          : 'Desgaste e qualidade ajustados';
    machine.lastMaintenanceAtMin = now;
    machine.lastMaintenanceSummary = item.name;
    machine.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
      dateLabel: this.getHistoryDateLabel(),
      employee: this.getStationEmployeeName(machineId),
      action: `Comissionamento: ${item.name}`,
      result: `${affectsLabel} (peso ${item.weight})`,
      note: `Comissionamento concluído: ${item.name}. ${affectsLabel}.`,
      kind: 'intervention',
    });
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_intervention',
      machineId,
      title: `Comissionamento concluído — ${machine.code}`,
      description: `${item.name} finalizado. Penalidade removida da máquina.`,
    });
  }

  private completeNightRepair(machineId: MachineId): void {
    const machine = this.machines[machineId];
    machine.downtimeRemainingMin = 0;
    machine.pendingIntervention = null;
    machine.activeCommissioningItemId = null;
    machine.commissioningStalled = false;
    machine.commissioningStallReason = null;
    machine.spontaneousFault = null;
    machine.status = 'RUNNING';
    machine.wear = Math.max(7, machine.wear - (machineId === 'press' ? 18 : 14));
    machine.conservation = Math.min(98, 100 - machine.wear * 0.82);
    machine.temperature = 40;
    machine.vibration = 1.3;
    machine.productionQuality = Math.min(100, machine.productionQuality + 14);
    machine.lastMaintenanceAtMin = this.getAbsoluteNowMin();
    machine.lastMaintenanceSummary = 'Manutenção noturna';
    machine.maintenanceHistory.push({
      timestampLabel: `Dia ${this.management.companyDay} · manutenção noturna`,
      dateLabel: `Dia ${this.management.companyDay} · Noturna`,
      employee: 'Equipe de Manutenção',
      action: 'Manutenção noturna programada',
      result: 'Desgaste e vibração reduzidos',
      note: 'Revisão concluída durante a janela sem produção. Desgaste e vibração reduzidos.',
      kind: 'intervention',
    });
    this.management.maintenanceFallback[machineId] = 'stop';
    if (machineId === 'press') { this.incident.misalignment = 0; this.incident.rootCauseFixed = true; this.incident.stage = 0; this.incident.adjustHoldRemainingMin = 0; }
    if (machineId === 'assembly') { this.factoryIssues.assemblyLeak = 0; this.factoryIssues.assemblyLeakFixed = true; this.factoryIssues.assemblyLeakHoldMin = 0; }
    if (machineId === 'packaging') { this.factoryIssues.packagingBearingWear = 0; this.factoryIssues.packagingBearingFixed = true; this.factoryIssues.packagingBearingHoldMin = 0; }
  }

  private advanceByGameMinutes(minutes: number): void {
    let remaining = minutes;
    while (remaining > 0.001 && !this.clock.isFinished) {
      const dt = Math.min(0.1, remaining, this.clock.durationMin - this.clock.elapsedMin);
      this.clock.elapsedMin += dt;
      this.stepSimulation(dt);
      remaining -= dt;
    }
    if (this.clock.isFinished && !this.finishNotified) {
      this.finishNotified = true;
      this.activeInvestigation = null;
      this.callbacks.onShiftFinished?.();
    }
  }

  public signContract(offerId: string): boolean {
    const contract = signManagementContract(this.management, offerId, this.clock.elapsedMin);
    if (!contract) return false;
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'contract',
      title: `Contrato firmado: ${contract.partner}`,
      description: contract.kind === 'purchase'
        ? `${contract.units} unidades contratadas. O pagamento foi reservado; inclua ${contract.partner} na rota para retirar o material.`
        : `${contract.units} caixas contratadas a R$ ${contract.unitPrice}/un. Inclua ${contract.partner} na rota para realizar a entrega.`,
    });
    return true;
  }

  public declineContract(offerId: string): void {
    declineManagementContract(this.management, offerId);
  }

  public toggleRouteStop(stopId: LogisticsStopId): void {
    toggleManagementRouteStop(this.management, stopId);
  }

  public moveRouteStop(index: number, direction: -1 | 1): void {
    moveManagementRouteStop(this.management, index, direction);
  }

  public dispatchVehicle(): boolean {
    const started = dispatchManagementVehicle(this.management);
    if (started) {
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'logistics',
        title: 'Veículo saiu da fábrica',
        description: `Rota iniciada com ${this.management.route.length} parada(s). Custo operacional: R$ ${this.management.trip.operatingCost.toLocaleString('pt-BR')}. A produção continua enquanto o veículo está na rua.`,
      });
    }
    return started;
  }

  public resolveFacilityIssue(facilityId: string): boolean {
    const facility = this.management.facilities.find((item) => item.id === facilityId);
    const resolved = resolveManagementFacilityIssue(this.management, facilityId);
    if (resolved && facility) {
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'player_intervention',
        title: `Problema resolvido: ${facility.name}`,
        description: 'A instalação voltou a operar normalmente. O custo da intervenção foi lançado no caixa.',
      });
    }
    return resolved;
  }

  public upgradeMachineModel(machineId: MachineId, modelId: MachineModelId): boolean {
    const machine = this.machines[machineId];
    const model = getMachineModel(modelId);
    if (model.machineId !== machineId) return false;
    if (machine.modelId === modelId || model.tier <= machine.modelTier) return false;
    if (machine.installRemainingMin > 0 || machine.downtimeRemainingMin > 0) return false;
    if (this.management.expansionLevel < model.expansionRequired) return false;
    if (model.requiresResearch && !this.management.completedTechResearch.includes(model.requiresResearch)) return false;
    if (this.management.cash < model.cost) return false;

    postAccounting(
      this.management,
      'investment',
      `Substituição de equipamento: ${model.name}`,
      -model.cost,
      this.clock.elapsedMin
    );

    machine.modelId = model.id;
    machine.modelTier = model.tier;
    machine.code = model.code;
    machine.name = model.name;
    machine.speedMultiplier = model.speedMultiplier;
    machine.qualityBonus = model.qualityBonus;
    machine.wearMultiplier = model.wearMultiplier;
    machine.powerCostPerShift = model.powerCostPerShift;
    machine.installDurationMin = model.installMinutes;
    machine.installRemainingMin = model.installMinutes;
    machine.commissioningChecklist = createCommissioningChecklistForModel(model.id);
    machine.activeCommissioningItemId = null;
    machine.commissioningStalled = false;
    machine.commissioningStallReason = null;
    machine.spontaneousFault = null;
    machine.targetUnitsPerHour =
      Math.round((60 / machine.cycleDurationMin) * model.speedMultiplier * 10) / 10;
    machine.status = 'ADJUSTING';
    machine.wear = 5;
    machine.conservation = 97;
    machine.temperature = 38;
    machine.vibration = 1.0;
    machine.productionQuality = 94;

    if (machineId === 'press') {
      this.incident.misalignment = 0;
      this.incident.rootCauseFixed = true;
      this.incident.adjustHoldRemainingMin = 0;
    } else if (machineId === 'assembly') {
      this.factoryIssues.assemblyLeak = 0;
      this.factoryIssues.assemblyLeakFixed = true;
    } else if (machineId === 'packaging') {
      this.factoryIssues.packagingBearingWear = 0;
      this.factoryIssues.packagingBearingFixed = true;
      const bonus = model.tapeCapacityBonus ?? 0;
      if (bonus > 0) {
        this.factoryIssues.tapeCapacity = 58 + bonus;
        this.factoryIssues.tapeRemaining = this.factoryIssues.tapeCapacity;
        this.factoryIssues.tapeOutEmitted = false;
      }
    }

    machine.lastMaintenanceAtMin = this.getAbsoluteNowMin();
    machine.lastMaintenanceSummary = `Instalação ${model.shortName}`;
    machine.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
      dateLabel: this.getHistoryDateLabel(),
      employee: 'Equipe Técnica',
      action: `Substituição para ${model.name}`,
      result: `Montagem em ${model.installMinutes} min · Novo checklist de comissionamento`,
      note: `Instalação iniciada: ${model.name} (${model.installMinutes} min).`,
      kind: 'intervention',
    });
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      machineId,
      title: `Novo equipamento: ${model.name}`,
      description: `Instalação em andamento (${model.installMinutes} min). Nova geração com maior cadência e precisão.`,
    });
    return true;
  }

  public startCommissioningItem(machineId: MachineId, itemId: string): boolean {
    if (this.clock.isFinished) return false;
    const machine = this.machines[machineId];
    if (!machine) return false;
    if (
      machine.installRemainingMin > 0 ||
      machine.downtimeRemainingMin > 0 ||
      machine.status === 'MAINTENANCE' ||
      machine.status === 'ADJUSTING'
    ) {
      return false;
    }
    const item = machine.commissioningChecklist.find((entry) => entry.id === itemId);
    if (!item || item.done) return false;

    machine.status = 'ADJUSTING';
    machine.downtimeRemainingMin = item.durationMin;
    machine.pendingIntervention = null;
    machine.activeCommissioningItemId = item.id;
    machine.commissioningStalled = false;
    machine.commissioningStallReason = null;
    this.lastInterventionTimeByMachine[machineId] = this.clock.elapsedMin;

    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_intervention',
      machineId,
      title: `Comissionamento — ${machine.code}`,
      description: `Executando "${item.name}" (${item.durationMin} min). O restante da fábrica continua operando.`,
    });
    return true;
  }

  public guideCommissioning(machineId: MachineId): boolean {
    const machine = this.machines[machineId];
    if (!machine || !machine.activeCommissioningItemId || !machine.commissioningStalled) return false;
    this.advanceByGameMinutes(3);
    const itemId = machine.activeCommissioningItemId;
    if (!itemId) return false;
    machine.commissioningStalled = false;
    machine.commissioningStallReason = null;
    this.commissioningGuidedIds.add(`${machineId}:${itemId}`);
    machine.downtimeRemainingMin = Math.max(0.5, machine.downtimeRemainingMin * 0.78);
    const assignedEmp = this.getAssignedEmployeeForMachine(machineId);
    const worker = assignedEmp?.linkedWorkerId ? this.workers[assignedEmp.linkedWorkerId] : undefined;
    if (assignedEmp) {
      assignedEmp.skill = Math.min(100, assignedEmp.skill + 3);
      assignedEmp.knowledge = Math.min(100, assignedEmp.knowledge + 2);
      assignedEmp.lastDialogue = '"Agora peguei o jeito, chefe! Tô fechando esse ajuste."';
    }
    if (worker) {
      worker.competence = Math.min(1, worker.competence + 0.03);
      worker.lastDialogue = '"Agora peguei o jeito, chefe! Tô fechando esse ajuste."';
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_intervention',
      machineId,
      title: `Orientação dada — ${machine.code}`,
      description: `Você orientou ${assignedEmp?.name ?? 'o operador'} no comissionamento. A execução foi retomada.`,
    });
    return true;
  }

  public followUpCommissioning(machineId: MachineId): boolean {
    const machine = this.machines[machineId];
    if (!machine || !machine.activeCommissioningItemId || !machine.commissioningStalled) return false;
    const itemId = machine.activeCommissioningItemId;
    machine.commissioningStalled = false;
    machine.commissioningStallReason = null;
    this.commissioningGuidedIds.add(`${machineId}:${itemId}`);
    const assignedEmp = this.getAssignedEmployeeForMachine(machineId);
    const worker = assignedEmp?.linkedWorkerId ? this.workers[assignedEmp.linkedWorkerId] : undefined;
    if (worker) {
      worker.condition.stress = Math.min(100, worker.condition.stress + 12);
      worker.lastDialogue = '"Certo, vou tentar destravar aqui do meu jeito mesmo..."';
    }
    if (assignedEmp) {
      assignedEmp.condition.stress = Math.min(100, assignedEmp.condition.stress + 12);
      assignedEmp.lastDialogue = '"Certo, vou tentar destravar aqui do meu jeito mesmo..."';
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      machineId,
      title: `Cobrança de comissionamento — ${machine.code}`,
      description: `${assignedEmp?.name ?? 'Operador'} retomou o checklist sob cobrança.`,
    });
    return true;
  }

  public buyMachineUpgrade(machineId: MachineId, upgradeId: MachineUpgradeId): boolean {
    if (this.clock.isFinished) return false;
    const machine = this.machines[machineId];
    if (!machine) return false;
    if (machine.installedUpgrades.includes(upgradeId)) return false;

    const def = getMachineUpgradeDefinition(upgradeId);
    if (!def || def.id !== upgradeId) return false;
    if (this.management.cash < def.cost) return false;

    postAccounting(
      this.management,
      'investment',
      `Acessório ${machine.code}: ${def.name}`,
      -def.cost,
      this.clock.elapsedMin
    );

    machine.installedUpgrades.push(upgradeId);
    machine.lastMaintenanceAtMin = this.getAbsoluteNowMin();
    machine.lastMaintenanceSummary = def.name;
    machine.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
      dateLabel: this.getHistoryDateLabel(),
      employee: this.getStationEmployeeName(machineId),
      action: `Acessório (${def.category === 'comfort' ? 'Conforto' : 'Performance'}): ${def.name}`,
      result: def.effectSummary,
      note: `Instalado acessório "${def.name}": ${def.effectSummary}.`,
      kind: 'intervention',
    });

    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      machineId,
      title: `Acessório instalado — ${machine.code}`,
      description: `${def.name} (${def.effectSummary}).`,
    });
    return true;
  }

  public buyAuxMachine(
    type: AuxMachineType,
    preferredPlacement?: { hallId: string; gridX: number; gridY: number }
  ): InstalledAuxMachine | null {
    const unit = buyManagementAuxMachine(
      this.management,
      type,
      this.clock.elapsedMin,
      preferredPlacement
    );
    if (unit) {
      const coord = formatGridCoord(unit.gridX, unit.gridY);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Nova máquina comprada: ${unit.name}`,
        description: `Montagem iniciada na Ala ${unit.wingIndex + 1} · posição ${coord} (${unit.installDurationMin} min). Entrará em produção ao concluir.`,
      });
    }
    return unit;
  }

  public maintainAuxMachine(auxId: string): boolean {
    const unit = this.management.installedAuxMachines.find((m) => m.id === auxId);
    const ok = startManagementAuxMaintenance(this.management, auxId, this.clock.elapsedMin);
    if (ok && unit) {
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'player_intervention',
        title: `Manutenção iniciada: ${unit.name}`,
        description: `Célula em revisão preventiva (${Math.ceil(unit.downtimeRemainingMin)} min).`,
      });
    }
    return ok;
  }

  public startProductResearch(projectId: ProductResearchId): boolean {
    const ok = startManagementProductResearch(this.management, projectId, this.clock.elapsedMin);
    if (ok) {
      const def = getProductResearchDefinition(projectId);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `P&D de produto iniciado: ${def.name}`,
        description: `A equipe de P&D começou o desenvolvimento de ${def.name}.`,
      });
    }
    return ok;
  }

  public startEquipmentTechResearch(techId: EquipmentTechId): boolean {
    const ok = startManagementEquipmentTechResearch(this.management, techId, this.clock.elapsedMin);
    if (ok) {
      const def = getEquipmentTechDefinition(techId);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Pesquisa tecnológica iniciada: ${def.name}`,
        description: `O P&D iniciou o estudo para liberar: ${def.unlocksSummary}.`,
      });
    }
    return ok;
  }

  public startInvestigation(
    machineId: MachineId,
    tool: InvestigationTool
  ): void {
    if (this.clock.isFinished || this.activeInvestigation) return;
    this.activeInvestigation = {
      machineId,
      tool,
      elapsedMin: 0,
      durationMin: INVESTIGATION_DURATIONS_MIN[tool],
    };
  }

  public cancelInvestigation(): void {
    const task = this.activeInvestigation;
    if (!task) return;
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_investigation',
      machineId: task.machineId,
      title: `Verificação interrompida — ${this.machines[task.machineId].code}`,
      description: `${getToolLabel(task.tool)} interrompida após ${Math.floor(task.elapsedMin)} min. O tempo gasto não foi recuperado e nenhuma conclusão foi registrada.`,
    });
    this.activeInvestigation = null;
  }

  public applyIntervention(machineId: MachineId, type: InterventionType): void {
    if (this.clock.isFinished) return;
    const machine = this.machines[machineId];
    const issues = this.factoryIssues;

    if (type === 'continue') {
      machine.maintenanceHistory.push({
        timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
        dateLabel: this.getHistoryDateLabel(),
        employee: this.getStationEmployeeName(machineId),
        action: 'Monitoramento contínuo',
        result: 'Produção mantida sem parada',
        note: 'Decisão registrada: manter produção em andamento e monitorar.',
        kind: 'intervention',
      });
      this.interventions.push({
        timeMin: this.clock.elapsedMin,
        machineId,
        machineLabel: machine.name,
        type,
        completedAtMin: this.clock.elapsedMin,
        outcomeNote: 'A produção foi mantida. Os sinais e riscos existentes continuaram evoluindo.',
      });
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'player_intervention',
        machineId,
        title: `${getInterventionLabel(type)} — ${machine.code}`,
        description: 'Operação mantida sem interrupção no fluxo.',
      });
      return;
    }

    if (
      machine.installRemainingMin > 0 ||
      machine.downtimeRemainingMin > 0 ||
      machine.status === 'MAINTENANCE' ||
      machine.status === 'ADJUSTING'
    ) {
      return;
    }
    if (type === 'replace_tape' && (machineId !== 'packaging' || issues.spareTapeRolls <= 0 || issues.tapeRemaining > 14)) return;
    if (type === 'replace_tape') this.tapeChangeRemainingMin = 0;

    const duration = type === 'maintenance'
      ? machineId === 'press' ? 35 : 30
      : type === 'quick_adjust' ? 12 : 7;
    machine.status = type === 'maintenance' ? 'MAINTENANCE' : 'ADJUSTING';
    machine.downtimeRemainingMin = duration;
    machine.pendingIntervention = type;
    machine.activeCommissioningItemId = null;
    machine.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
      dateLabel: this.getHistoryDateLabel(),
      employee: this.getStationEmployeeName(machineId),
      action:
        type === 'replace_tape'
          ? 'Troca do rolo de fita'
          : type === 'maintenance'
            ? 'Início de manutenção completa'
            : 'Início de ajuste rápido',
      result: `Previsão de ${duration} min`,
      note: type === 'replace_tape'
        ? 'Troca do rolo de fita iniciada.'
        : `Iniciada ${type === 'maintenance' ? 'manutenção completa' : 'intervenção rápida'} (${duration} min).`,
      kind: 'intervention',
    });

    const outcomeNote = type === 'replace_tape'
      ? 'Troca iniciada; o material só será reposto ao fim dos 7 min. A ação não corrige o estado mecânico do cabeçote.'
      : type === 'maintenance'
        ? machineId === 'press'
          ? 'Manutenção completa corrige o desalinhamento da guia da prensa.'
          : machineId === 'assembly'
            ? 'Manutenção completa recupera a vedação pneumática da pinça.'
            : 'Manutenção completa corrige o desgaste do rolamento do conjunto de selagem.'
        : machineId === 'press'
          ? 'Ajuste rápido reduziu a folga por cerca de 80 min, sem eliminar a causa.'
          : machineId === 'assembly'
            ? 'Ajuste rápido recupera temporariamente a pressão da pinça; a vedação continua comprometida.'
            : 'Ajuste rápido reduz temporariamente a vibração do eixo; o rolamento continua desgastado.';

    this.interventions.push({
      timeMin: this.clock.elapsedMin,
      machineId,
      machineLabel: machine.name,
      type,
      completedAtMin: null,
      outcomeNote,
    });
    this.lastInterventionTimeByMachine[machineId] = this.clock.elapsedMin;
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_intervention',
      machineId,
      title: `${getInterventionLabel(type)} — ${machine.code}`,
      description: type === 'replace_tape'
        ? 'A empacotadora parou por 7 min para troca do rolo.'
        : `Máquina parada por ${duration} min. O restante da fábrica continua operando.`,
    });
  }

  /**
   * Avança a animação ambiente na tela inicial (sem iniciar o turno nem o relógio).
   */
  public stepAmbientPreview(realDeltaSeconds: number): void {
    const safeDt = Math.min(0.05, Math.max(0, realDeltaSeconds));
    this.machines.press.cycleProgress =
      (this.machines.press.cycleProgress + safeDt * 0.28) % 1;
    this.machines.assembly.cycleProgress =
      (this.machines.assembly.cycleProgress + safeDt * 0.25) % 1;
    this.machines.packaging.cycleProgress =
      (this.machines.packaging.cycleProgress + safeDt * 0.22) % 1;
    this.belt1Offset = (this.belt1Offset + safeDt * 0.16) % 1;
    this.belt2Offset = (this.belt2Offset + safeDt * 0.16) % 1;
  }

  public step(realDeltaSeconds: number): void {
    const safeVisualDt = Math.min(0.05, Math.max(0, realDeltaSeconds));
    for (let i = 0; i < this.pulsePool.length; i++) {
      const p = this.pulsePool[i];
      if (!p.active) continue;
      p.ageSec += safeVisualDt;
      p.x += p.vx * safeVisualDt;
      p.y += p.vy * safeVisualDt;
      p.z += p.vz * safeVisualDt;
      if (p.ageSec >= p.maxAgeSec) {
        p.active = false;
      }
    }

    const gameDt = this.clock.advance(realDeltaSeconds);
    if (gameDt <= 0) {
      if (this.clock.isFinished && !this.finishNotified) {
        this.finishNotified = true;
        this.activeInvestigation = null;
        this.callbacks.onShiftFinished?.();
      }
      return;
    }

    const maxSubStep = 0.2;
    let remaining = gameDt;
    while (remaining > 0.00001) {
      const dt = Math.min(maxSubStep, remaining);
      this.stepSimulation(dt);
      remaining -= dt;
    }

    this.stepInvestigation(gameDt);

    if (this.clock.isFinished && !this.finishNotified) {
      this.finishNotified = true;
      this.activeInvestigation = null;
      this.callbacks.onShiftFinished?.();
    }
  }

  private stepSimulation(dt: number): void {
    const t = this.clock.elapsedMin;

    // 1. Evolução da ocorrência
    updateIncidentProgression(
      this.incident,
      this.machines,
      t,
      dt,
      (evt) => this.emitTimelineEvent(evt)
    );

    // Névoa discreta de óleo/calor na Prensa P-01 quando desalinhada
    this.oilPuffCooldown -= dt;
    if (
      this.incident.misalignment >= 22 &&
      this.machines.press.status === 'RUNNING' &&
      this.oilPuffCooldown <= 0
    ) {
      this.oilPuffCooldown = Math.max(
        0.9,
        3.2 - this.incident.misalignment * 0.022
      );
      this.spawnPulse(
        'oil_puff',
        2.75,
        2.75,
        1.75,
        0.04,
        -0.03,
        0.48,
        1.55,
        this.incident.misalignment >= 55
      );
    }

    // 2. Prensa Hidráulica P-01
    this.stepPress(dt);

    // 3. Esteira 1 (Prensagem -> Montagem)
    this.stepBelt1(dt);

    // 4. Estação de Montagem M-02
    this.stepAssembly(dt);

    // 5. Esteira 2 (Montagem -> Embalagem)
    this.stepBelt2(dt);

    // 6. Empacotadora E-03
    this.stepPackaging(dt);

    // 6b. Células e equipamentos paralelos instalados no Galpão Ala 2
    this.stepAuxMachines(dt);

    // Ocorrências próprias de cada setor evoluem de acordo com ciclos e carga reais.
    updateFactoryIssues(
      this.factoryIssues,
      this.machines,
      this.clock.elapsedMin,
      dt,
      (evt) => this.emitTimelineEvent(evt),
      this.management.mechanicsOnDuty
    );

    // 7. Pedidos e sistemas administrativos, financeiros e logísticos.
    this.checkOrders();
    const linePowerExtra =
      this.machines.press.powerCostPerShift +
      this.machines.assembly.powerCostPerShift +
      this.machines.packaging.powerCostPerShift;
    updateManagement(
      this.management,
      this.clock.elapsedMin,
      dt,
      (evt) => this.emitTimelineEvent(evt),
      linePowerExtra
    );
    while (this.lastOrderShift < this.management.activeShift) {
      this.lastOrderShift += 1;
      this.addOrdersForShift(this.lastOrderShift);
    }

    // 7b. Falhas espontâneas raras (sem popup direto — percebidas visual/sonoramente ou investigando)
    this.updateSpontaneousFaults(dt);

    // 8. Métricas internas e operadores
    const defectPressure = Math.min(
      1,
      getPressDefectProbability(this.incident.misalignment) * 1.4
    );
    const packStarvedRatio =
      this.machines.packaging.status === 'STARVED' || this.machines.packaging.status === 'NO_MATERIAL'
        ? 0.85
        : Math.min(0.8, defectPressure * 0.6);

    updateMachineInternalMetrics(
      this.machines,
      this.incident.misalignment,
      dt,
      defectPressure,
      packStarvedRatio,
      this.factoryIssues,
      this.getAbsoluteNowMin()
    );

    this.syncMachineAssignedEmployees();
    const absNow = this.getAbsoluteNowMin();
    const trainingIds = new Set(this.management.trainingAssignments.map((t) => t.employeeId));

    const behaviorBefore = Object.fromEntries((['marcos', 'clara', 'tiago'] as WorkerId[]).map((id) => [id, this.workers[id].behavior])) as Record<WorkerId, string>;
    const activeSupervisors = this.management.employees.filter((employee) => employee.active && employee.shift === this.management.activeShift && employee.role === 'supervisor' && !employee.onDayOff && !['coffee_break', 'chatting', 'bathroom', 'resting', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague', 'refusing', 'training'].includes(employee.breakBehavior ?? 'working'));
    const supervisorInitiative = activeSupervisors.length ? Math.max(...activeSupervisors.map((employee) => employee.initiative)) : 0;
    const linkedEmployees: Partial<Record<WorkerId, EmployeeState>> = {};
    for (const emp of this.management.employees) {
      if (emp.active && emp.shift === this.management.activeShift && emp.linkedWorkerId) {
        linkedEmployees[emp.linkedWorkerId] = emp;
      }
    }
    updateWorkers(
      this.workers, this.machines, this.incident, this.belt2.length, this.packagingInputBuffer.length,
      this.clock.elapsedMin, dt, this.factoryIssues, this.management.workerFatigue,
      this.management.workerMorale, this.management.supervisorsOnDuty, supervisorInitiative,
      this.management.facilities, this.management.cleanersOnDuty, linkedEmployees,
      this.management.overtimeUntilMin >= absNow, absNow
    );
    for (const workerId of ['marcos', 'clara', 'tiago'] as WorkerId[]) {
      const current = this.workers[workerId].behavior;
      const emp = linkedEmployees[workerId];
      if (emp && emp.refusingUntilMin <= absNow && !trainingIds.has(emp.id) && !emp.onDayOff) {
        if (['working', 'checking_belt', 'inspecting_scrap', 'looking_upstream', 'repairing', 'checking_clipboard', 'complaining'].includes(current)) {
          emp.breakBehavior = 'working';
        } else {
          emp.breakBehavior = current as EmployeeState['breakBehavior'];
        }
      }
      const awayList = ['coffee_break', 'chatting', 'bathroom', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague'];
      const wasBreak = awayList.includes(behaviorBefore[workerId]);
      const isBreak = awayList.includes(current);
      if (!wasBreak && isBreak) {
        const desc =
          current === 'coffee_break'
            ? 'Foi tomar café. A estação fica temporariamente sem acompanhamento.'
            : current === 'chatting' || current === 'seeking_colleague'
              ? 'Parou para conversar com um colega.'
              : current === 'napping'
                ? 'Foi cochilar na área de descanso.'
                : current === 'slacking' || current === 'loitering' || current === 'wandering'
                  ? 'Deu uma escapada do posto.'
                  : 'Foi ao banheiro.';
        this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `${this.workers[workerId].name} saiu do posto`, description: desc });
      }
      if (wasBreak && !isBreak && current !== 'resting' && current !== 'day_off' && current !== 'refusing') {
        this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `${this.workers[workerId].name} foi chamado pelo supervisor`, description: 'O supervisor percebeu a ausência e pediu o retorno ao posto.' });
        const employee = this.management.employees.find((item) => item.active && item.linkedWorkerId === workerId);
        if (employee) warnManagementEmployee(this.management, employee.id, this.clock.elapsedMin, 'Retorno ao posto solicitado pelo supervisor');
      }
    }

    this.updateNonLinkedEmployeePositions(dt, absNow);
    this.updateEmployeeBubbles(absNow);
    this.checkSupervisorAlerts();
  }

  private getEmployeeHomeTarget(emp: EmployeeState, index: number): { x: number; y: number } {
    if (emp.onDayOff || emp.breakBehavior === 'day_off') return { x: 1.1, y: 8.4 };
    if (emp.breakBehavior === 'training') return { x: 1.65, y: 7.95 };
    if (emp.breakBehavior === 'coffee_break' || emp.breakBehavior === 'resting') return { x: 4.05 + (index % 2) * 0.25, y: 7.82 };
    if (emp.breakBehavior === 'napping') return { x: 4.95, y: 8.1 };
    if (emp.breakBehavior === 'bathroom') return { x: 1.45, y: 7.82 };
    if (emp.breakBehavior === 'slacking' || emp.breakBehavior === 'loitering') return { x: 5.55, y: 7.35 };
    if (emp.breakBehavior === 'wandering') {
      const phase = (Math.floor(this.clock.elapsedMin / 3) + index) % 3;
      return phase === 0 ? { x: 4.8, y: 5.5 } : phase === 1 ? { x: 7.8, y: 6.2 } : { x: 3.6, y: 6.5 };
    }
    if (emp.breakBehavior === 'seeking_colleague' || emp.breakBehavior === 'chatting') {
      const target = this.management.employees.find((p) => p.id === emp.colleagueTargetId && p.active);
      if (target) {
        const tx = target.linkedWorkerId ? this.workers[target.linkedWorkerId].x : (target.worldX ?? 5.4);
        const ty = target.linkedWorkerId ? this.workers[target.linkedWorkerId].y : (target.worldY ?? 7.1);
        return { x: Math.max(1.2, tx - 0.5), y: ty + 0.12 };
      }
      return { x: 5.4, y: 7.25 };
    }
    if (emp.assignedMachineId) {
      const base = getStationCoords(emp.assignedMachineId);
      if (emp.refusingUntilMin > this.getAbsoluteNowMin() || emp.breakBehavior === 'refusing') {
        return { x: base.x + 0.4, y: base.y + 0.55 };
      }
      return base;
    }
    switch (emp.role) {
      case 'mechanic': return { x: 5.05 + (index % 2) * 0.35, y: 3.1 };
      case 'supervisor': return { x: 5.2 + (index % 2) * 0.4, y: 5.35 };
      case 'cleaner': return { x: 4.35 + (index % 2) * 0.5, y: 6.45 };
      case 'quality': return { x: 9.75, y: 7.65 };
      case 'manager':
      case 'hr':
      case 'sales':
      case 'marketer': return { x: 8.65 + (index % 3) * 0.3, y: 0.72 };
      case 'researcher':
      case 'engineer': return { x: 6.2 + (index % 2) * 0.35, y: 0.72 };
      case 'trainer': return { x: 1.85, y: 7.82 };
      default: return { x: 5.6 + (index % 3) * 0.45, y: 5.6 };
    }
  }

  private updateNonLinkedEmployeePositions(dt: number, absNow: number): void {
    const activeShift = this.management.activeShift;
    const staff = this.management.employees.filter(
      (e) => e.active && !e.linkedWorkerId && e.shift === activeShift
    );
    staff.forEach((emp, idx) => {
      const target = this.getEmployeeHomeTarget(emp, idx);
      if (emp.worldX === undefined || emp.worldY === undefined) {
        emp.worldX = target.x;
        emp.worldY = target.y;
        emp.walkCycle = 0;
        emp.facingAngle = -Math.PI / 2;
      }
      const dx = target.x - emp.worldX;
      const dy = target.y - emp.worldY;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.04) {
        const step = Math.min(dist, 1.55 * dt);
        emp.worldX += (dx / dist) * step;
        emp.worldY += (dy / dist) * step;
        emp.facingAngle = Math.atan2(dy, dx);
        emp.walkCycle = (emp.walkCycle ?? 0) + step * 3.8;
      } else {
        emp.worldX = target.x;
        emp.worldY = target.y;
        if ((emp.breakBehavior ?? 'working') === 'working' && emp.refusingUntilMin <= absNow) {
          emp.walkCycle = ((emp.walkCycle ?? 0) + dt * 1.4) % (Math.PI * 20);
        }
      }
    });
  }

  private updateEmployeeBubbles(absNow: number): void {
    const activeShift = this.management.activeShift;
    const shiftStaff = this.management.employees.filter((emp) => emp.active);
    shiftStaff.forEach((emp, idx) => {
      if (emp.activeBubble && absNow >= emp.activeBubble.expiresAtMin) {
        emp.activeBubble = null;
        if (emp.linkedWorkerId && this.workers[emp.linkedWorkerId]) {
          this.workers[emp.linkedWorkerId].activeBubble = null;
        }
      }
      if (emp.shift !== activeShift || emp.onDayOff) return;
      if (emp.nextBubbleAtMin === undefined) {
        emp.nextBubbleAtMin = absNow + 14 + ((idx * 11 + emp.name.charCodeAt(0) * 5) % 24);
      }
      if (!emp.activeBubble && absNow >= emp.nextBubbleAtMin) {
        const bubble = generateSpontaneousBubble({
          employee: emp,
          allEmployees: this.management.employees,
          machines: this.machines,
          incident: this.incident,
          issues: this.factoryIssues,
          absNowMin: absNow,
        });
        if (bubble) {
          emp.activeBubble = bubble;
          emp.lastDialogue = `"${bubble.text}"`;
          if (emp.linkedWorkerId && this.workers[emp.linkedWorkerId]) {
            this.workers[emp.linkedWorkerId].activeBubble = { ...bubble };
            this.workers[emp.linkedWorkerId].lastDialogue = emp.lastDialogue;
          }
        }
        const jitter = (emp.id.charCodeAt(emp.id.length - 1) * 13 + idx * 7 + Math.floor(absNow)) % 26;
        emp.nextBubbleAtMin = absNow + 28 + jitter;
      }
    });
  }

  private getStationOperatorFactor(machineId: MachineId): { speedMultiplier: number; errorMultiplier: number } {
    const absNow = this.getAbsoluteNowMin();
    const emp = this.getAssignedEmployeeForMachine(machineId);
    if (!emp) {
      return { speedMultiplier: 0.38, errorMultiplier: 1.46 };
    }
    if (emp.onDayOff || emp.refusingUntilMin > absNow || emp.breakBehavior === 'training') {
      return { speedMultiplier: 0.45, errorMultiplier: 1.35 };
    }
    const worker = emp.linkedWorkerId ? this.workers[emp.linkedWorkerId] : undefined;
    const behavior = worker ? worker.behavior : (emp.breakBehavior ?? 'working');
    if (
      ['coffee_break', 'chatting', 'bathroom', 'resting', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague', 'refusing'].includes(behavior)
    ) {
      return { speedMultiplier: 0.72, errorMultiplier: 1.25 };
    }
    const isOperatorTrained =
      emp.role === 'operator' || emp.certifications.includes('Operação industrial');
    const roleCompatibility = isOperatorTrained
      ? 1.0
      : Math.min(0.96, 0.78 + (emp.skill / 100) * 0.16);
    const eff = computeOperatorEffectiveness(
      worker ? worker.condition : emp.condition,
      emp.skill,
      emp.experienceYears,
      emp.certifications.length,
      emp.pressuredUntilMin > absNow,
      emp.personality,
      roleCompatibility
    );
    return { speedMultiplier: eff.speedMultiplier, errorMultiplier: eff.errorMultiplier };
  }

  private advanceCommissioningProgress(machine: MachineState, dt: number): boolean {
    if (!machine.activeCommissioningItemId) return false;
    if (machine.commissioningStalled) {
      machine.status = 'ADJUSTING';
      return true;
    }
    const item = machine.commissioningChecklist.find((c) => c.id === machine.activeCommissioningItemId);
    const emp = this.getAssignedEmployeeForMachine(machine.id);
    const skill = emp?.skill ?? 45;
    const opName = emp?.name ?? 'Operador';
    const key = `${machine.id}:${machine.activeCommissioningItemId}`;

    if (
      item &&
      !this.commissioningGuidedIds.has(key) &&
      skill < 58 &&
      this.management.mechanicsOnDuty === 0 &&
      machine.downtimeRemainingMin <= item.durationMin * 0.54
    ) {
      machine.commissioningStalled = true;
      machine.commissioningStallReason = `${opName} encontrou dificuldade técnica em "${item.name}" e aguarda orientação.`;
      machine.status = 'ADJUSTING';
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'clue',
        machineId: machine.id,
        title: `Comissionamento travou — ${machine.code}`,
        description: `${opName} parou no meio de "${item.name}" e precisa de orientação.`,
      });
      return true;
    }

    const speedBoost = 1 + this.management.mechanicsOnDuty * 0.28 + (skill >= 65 ? 0.14 : 0);
    machine.downtimeRemainingMin = Math.max(0, machine.downtimeRemainingMin - dt * speedBoost);
    if (machine.downtimeRemainingMin <= 0) {
      this.completeCommissioningItem(machine.id);
    }
    return true;
  }

  private updateSpontaneousFaults(dt: number): void {
    const now = this.clock.elapsedMin;
    const absNow = this.getAbsoluteNowMin();
    this.faultVisualCooldown = Math.max(0, this.faultVisualCooldown - dt);
    this.faultCheckAccumMin += dt;

    const faultCatalog: Array<{ kind: SpontaneousFaultKind; label: string; baseSeverity: number }> = [
      { kind: 'bearing_knock', label: 'Batida no mancal', baseSeverity: 0.44 },
      { kind: 'pressure_surge', label: 'Pico de pressão hidráulica', baseSeverity: 0.48 },
      { kind: 'sensor_drift', label: 'Deriva do sensor óptico', baseSeverity: 0.38 },
      { kind: 'belt_slip', label: 'Patinação da correia', baseSeverity: 0.42 },
    ];

    let hasActiveFault = false;
    for (let idx = 0; idx < 3; idx++) {
      const id = (['press', 'assembly', 'packaging'] as MachineId[])[idx];
      const m = this.machines[id];
      if (m.spontaneousFault) {
        hasActiveFault = true;
        m.spontaneousFault.severity = Math.min(0.85, m.spontaneousFault.severity + dt * 0.0009);
        if (m.status === 'RUNNING' && this.faultVisualCooldown <= 0) {
          this.faultVisualCooldown = 1.8;
          const pos = id === 'press' ? { x: 2.7, y: 2.8 } : id === 'assembly' ? { x: 6.9, y: 2.8 } : { x: 8.6, y: 7.4 };
          this.spawnPulse(
            m.spontaneousFault.kind === 'pressure_surge' ? 'oil_puff' : 'spark',
            pos.x,
            pos.y,
            1.15,
            0.06,
            -0.04,
            0.42,
            0.9,
            m.spontaneousFault.severity >= 0.55
          );
        }
      }
    }

    if (this.faultCheckAccumMin < 6) return;
    this.faultCheckAccumMin -= 6;
    if (now < 195 || hasActiveFault || absNow - this.lastSpontaneousFaultAtMin < 165) return;

    for (let idx = 0; idx < 3; idx++) {
      const id = (['press', 'assembly', 'packaging'] as MachineId[])[idx];
      const m = this.machines[id];
      if (m.spontaneousFault || m.status !== 'RUNNING' || m.installRemainingMin > 0 || m.downtimeRemainingMin > 0) continue;
      const comm = computeCommissioningPenalties(m.commissioningChecklist);
      const rollBase = Math.floor(absNow * 17 + m.totalProcessed * 23 + idx * 97) % 10000;
      const perMinRate = Math.max(
        0.08,
        0.22 + m.wear * 0.045 + comm.wearPendingRatio * 1.4 - this.management.mechanicsOnDuty * 0.35
      );
      const chanceThreshold = Math.round(perMinRate * 6);
      if (chanceThreshold > 0 && rollBase < chanceThreshold) {
        const template = faultCatalog[(idx + Math.floor(now / 17)) % faultCatalog.length];
        m.spontaneousFault = {
          kind: template.kind,
          severity: template.baseSeverity,
          occurredAtMin: now,
          discoveredByPlayer: false,
        };
        this.lastSpontaneousFaultAtMin = absNow;
        this.callbacks.onSpontaneousFault?.(id, template.kind);
        break;
      }
    }
  }

  private checkSupervisorAlerts(): void {
    const supervisors = this.management.employees.filter((employee) => employee.active && employee.shift === this.management.activeShift && employee.role === 'supervisor' && !employee.onDayOff && !['coffee_break', 'chatting', 'bathroom', 'resting', 'napping', 'slacking'].includes(employee.breakBehavior ?? 'working'));
    const supervisor = supervisors.sort((a, b) => (b.initiative + b.reliability) - (a.initiative + a.reliability))[0];
    if (!supervisor || supervisor.initiative < 62 || supervisor.reliability < 50) return;
    const now = this.clock.elapsedMin;
    const alerts: Array<[string, string, string]> = [
      ['raw', 'Estoque crítico', `O estoque caiu para ${Math.round(this.management.rawMaterial)} unidades. Recomendo priorizar uma coleta.`],
      ['press', 'Desgaste elevado na prensa', `A prensa está com ${Math.round(this.machines.press.wear)}% de desgaste.`],
      ['assembly', 'Montagem em condição crítica', 'A estação de montagem apresenta perda de rendimento e pode ampliar o refugo.'],
      ['pack', 'Embalagem em condição crítica', 'A empacotadora apresenta risco de parada ou defeito de selagem.'],
    ];
    const activeContracts = this.management.contracts.filter((contract) => contract.status === 'active' && contract.kind === 'sale');
    if (this.management.rawMaterial <= 14 && !this.management.supervisorAlertFlags.includes('raw')) { this.management.supervisorAlertFlags.push('raw'); this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: ${alerts[0][1]}`, description: alerts[0][2] }); }
    if (this.machines.press.wear >= 72 && !this.management.supervisorAlertFlags.includes('press')) { this.management.supervisorAlertFlags.push('press'); this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: ${alerts[1][1]}`, description: alerts[1][2] }); }
    if (this.factoryIssues.assemblyLeak >= 55 && !this.management.supervisorAlertFlags.includes('assembly')) { this.management.supervisorAlertFlags.push('assembly'); this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: ${alerts[2][1]}`, description: alerts[2][2] }); }
    if ((this.factoryIssues.packagingBearingWear >= 55 || this.factoryIssues.tapeRemaining <= 4) && !this.management.supervisorAlertFlags.includes('pack')) { this.management.supervisorAlertFlags.push('pack'); this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: ${alerts[3][1]}`, description: alerts[3][2] }); }
    for (const id of ['press', 'assembly', 'packaging'] as MachineId[]) {
      const m = this.machines[id];
      const stallFlag = `stall-${id}`;
      if (m.commissioningStalled && !this.management.supervisorAlertFlags.includes(stallFlag)) {
        this.management.supervisorAlertFlags.push(stallFlag);
        this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: comissionamento parado`, description: `${m.code} parou no comissionamento e aguarda sua orientação.` });
      }
      const faultFlag = `fault-${id}`;
      if (m.spontaneousFault && m.spontaneousFault.severity >= 0.5 && !this.management.supervisorAlertFlags.includes(faultFlag)) {
        this.management.supervisorAlertFlags.push(faultFlag);
        this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: ruído anômalo em ${m.code}`, description: `Notei comportamento irregular na ${m.name}. Vale investigar o equipamento.` });
      }
    }
    for (const wId of ['marcos', 'clara', 'tiago'] as WorkerId[]) {
      const w = this.workers[wId];
      const fatigueFlag = `worker-strain-${wId}`;
      if ((w.condition.sleep >= 68 || w.condition.stress >= 72 || w.behavior === 'napping' || w.behavior === 'slacking') && !this.management.supervisorAlertFlags.includes(fatigueFlag)) {
        this.management.supervisorAlertFlags.push(fatigueFlag);
        this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: atenção com ${w.name}`, description: `${w.name} dá sinais claros de esgotamento ou dispersão no setor.` });
      }
    }
    for (const contract of activeContracts) {
      const key = `contract-${contract.id}`;
      if (!this.management.supervisorAlertFlags.includes(key) && contract.deadlineMin - (this.management.totalElapsedMin + now) <= 35 && contract.units > contract.deliveredUnits) {
        this.management.supervisorAlertFlags.push(key);
        this.emitTimelineEvent({ timeMin: now, category: 'management', title: `Supervisor ${supervisor.name}: prazo comercial em risco`, description: `O contrato de ${contract.partner} está próximo do vencimento. Ainda faltam ${contract.units - contract.deliveredUnits} unidades.` });
      }
    }
  }

  private stepPress(dt: number): void {
    const press = this.machines.press;

    if (press.installRemainingMin > 0) {
      press.installRemainingMin = Math.max(0, press.installRemainingMin - dt * (1 + this.management.mechanicsOnDuty * 0.25));
      press.status = 'ADJUSTING';
      if (press.installRemainingMin <= 0) {
        press.status = 'RUNNING';
        press.maintenanceHistory.push({
          timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
          note: `${press.name} instalado, calibrado e liberado para produção.`,
          kind: 'intervention',
        });
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'management',
          machineId: 'press',
          title: `Instalação concluída: ${press.code}`,
          description: `${press.name} entrou em operação na linha.`,
        });
      }
      return;
    }

    if (press.downtimeRemainingMin > 0 || press.commissioningStalled) {
      if (press.activeCommissioningItemId) {
        this.advanceCommissioningProgress(press, dt);
      } else {
        press.downtimeRemainingMin = Math.max(0, press.downtimeRemainingMin - dt * (1 + this.management.mechanicsOnDuty * 0.28));
        if (press.downtimeRemainingMin <= 0) {
          const kind = press.pendingIntervention;
          press.pendingIntervention = null;
          press.status = 'RUNNING';

          if (kind === 'maintenance') {
            this.management.maintenanceFallback.press = 'stop';
            this.incident.misalignment = 0;
            this.incident.rootCauseFixed = true;
            this.incident.adjustHoldRemainingMin = 0;
            press.spontaneousFault = null;
            press.wear = Math.max(8, press.wear - 14);
            press.conservation = Math.min(96, 100 - press.wear * 0.85);
            press.temperature = 42;
            press.vibration = 1.6;
            press.productionQuality = 100;
            press.lastMaintenanceAtMin = this.getAbsoluteNowMin();
            press.lastMaintenanceSummary = 'Manutenção completa';
            press.maintenanceHistory.push({
              timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
              dateLabel: this.getHistoryDateLabel(),
              employee: this.getStationEmployeeName('press'),
              action: 'Manutenção completa',
              result: 'Guia alinhada e folga eliminada',
              note: 'Manutenção concluída: guia alinhada, folga da coluna B eliminada.',
              kind: 'intervention',
            });
            this.markInterventionCompleted('press', 'maintenance');
          } else if (kind === 'quick_adjust') {
            this.incident.quickAdjustCount += 1;
            this.incident.misalignment *= 0.25;
            this.incident.adjustHoldRemainingMin = 80;
            if (press.spontaneousFault) {
              press.spontaneousFault.severity *= 0.45;
              if (press.spontaneousFault.severity < 0.2) press.spontaneousFault = null;
            }
            press.wear = Math.min(82, press.wear + 6);
            press.conservation = Math.max(24, 100 - press.wear * 0.92);
            press.lastMaintenanceAtMin = this.getAbsoluteNowMin();
            press.lastMaintenanceSummary = 'Ajuste rápido';
            press.maintenanceHistory.push({
              timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
              dateLabel: this.getHistoryDateLabel(),
              employee: this.getStationEmployeeName('press'),
              action: 'Ajuste rápido de curso',
              result: 'Folga aliviada temporariamente',
              note: 'Ajuste rápido concluído: cabeçote estabilizado provisoriamente.',
              kind: 'intervention',
            });
            this.markInterventionCompleted('press', 'quick_adjust');
          }
        }
      }
      if ((press.downtimeRemainingMin > 0 || press.commissioningStalled) && this.management.maintenanceFallback.press === 'stop') {
        press.status = press.activeCommissioningItemId || press.pendingIntervention === 'quick_adjust' ? 'ADJUSTING' : 'MAINTENANCE';
        return;
      }
    }

    if (this.management.productionSetupRemainingMin > 0) { press.status = 'ADJUSTING'; return; }
    const product = getProductDefinition(this.management.currentProduct);
    const maintenanceFactor = press.downtimeRemainingMin > 0 ? (this.management.maintenanceFallback.press === 'backup' ? 0.66 : this.management.maintenanceFallback.press === 'manual' ? 0.34 : 0) : 1;
    if (press.downtimeRemainingMin > 0 && maintenanceFactor === 0) {
      press.status = press.activeCommissioningItemId || press.pendingIntervention === 'quick_adjust' ? 'ADJUSTING' : 'MAINTENANCE';
      return;
    }
    const totalDownstream = this.belt1.length + this.assemblyInputBuffer.length;
    if (this.management.rawMaterial <= 0) {
      press.status = 'NO_MATERIAL';
      return;
    }
    if (totalDownstream >= 12) {
      press.status = 'BLOCKED';
      return;
    }

    const pressUpg = computeMachineUpgradeModifiers(press.installedUpgrades);
    const pressComm = computeCommissioningPenalties(press.commissioningChecklist);
    const pressOp = this.getStationOperatorFactor('press');
    const pressFaultSlow = press.spontaneousFault ? 1 - press.spontaneousFault.severity * 0.22 : 1;
    press.status = press.downtimeRemainingMin > 0 ? 'MAINTENANCE' : 'RUNNING';
    const effFactor =
      Math.max(0.5, 1 - (this.incident.misalignment / 100) * 0.4) *
      this.management.productivityMultiplier *
      maintenanceFactor *
      press.speedMultiplier *
      pressOp.speedMultiplier *
      pressFaultSlow *
      (1 + pressUpg.speedBonus) /
      product.cycleMultiplier;
    press.cycleProgress += (dt / press.cycleDurationMin) * effFactor;

    if (press.cycleProgress >= 1) {
      press.cycleProgress -= 1;
      press.totalProcessed += 1;
      this.recordMachineProduction(press);
      const matEff = this.management.completedResearch.includes('material_efficiency') ? 0.92 : 1;
      this.management.rawMaterial = Math.max(0, this.management.rawMaterial - product.materialPerUnit * matEff);
      press.lastCycleBurstAt = this.clock.elapsedMin;

      const competencePenalty = Math.max(0, (58 - this.management.averageKnowledge) / 420);
      const fatigueError = Math.max(0, (this.management.workerFatigue - 12) / 1400);
      const operatorError = (0.015 + competencePenalty + fatigueError) * pressOp.errorMultiplier * Math.max(0.25, 1 - pressUpg.errorReduction);
      const researchReduction = this.management.completedResearch.includes('defect_prevention') ? 0.012 : 0;
      const fallbackDefect = maintenanceFactor > 0 && maintenanceFactor < 1 ? (maintenanceFactor < 0.5 ? 0.085 : 0.035) : 0;
      const faultDefect = press.spontaneousFault ? press.spontaneousFault.severity * 0.035 : 0;
      const qualityFactor = Math.max(0.3, 1 - Math.min(0.68, press.qualityBonus + pressUpg.qualityBonus));
      const defectRate = Math.max(
        0.002,
        ((getPressDefectProbability(this.incident.misalignment) + operatorError + pressComm.qualityPenaltyRate + fallbackDefect + faultDefect) *
          product.defectMultiplier -
          researchReduction) *
          qualityFactor
      );
      this.defectAccumulator += defectRate;
      let isDefective = false;
      if (this.defectAccumulator >= 1) {
        this.defectAccumulator -= 1;
        isDefective = true;
        press.defectsGenerated += 1;
        if (this.incident.pressFirstDefectTimeMin === null) {
          this.incident.pressFirstDefectTimeMin = this.clock.elapsedMin;
        }
      }

      this.belt1.push({
        id: this.nextItemId++,
        productId: this.management.currentProduct,
        progress: 0,
        defective: isDefective,
        skewAngle: isDefective
          ? (this.nextItemId % 2 === 0 ? 1 : -1) * 0.22
          : 0,
      });

      this.spawnPulse(
        'press_stroke',
        2.8,
        2.8,
        1.05,
        0,
        0,
        0.1,
        0.5,
        this.incident.misalignment >= 35
      );
      if (this.incident.misalignment >= 40) {
        this.spawnPulse('spark', 2.45, 2.55, 1.0, -0.35, 0.25, 0.45, 0.38, true);
      }
    }
  }

  private stepBelt1(dt: number): void {
    const beltTravelMin = 5.5;
    const minSpacing = 0.14;
    let movedAny = false;

    const remaining: BeltItem[] = [];
    this.belt1.sort((a, b) => b.progress - a.progress);

    for (let i = 0; i < this.belt1.length; i++) {
      const item = this.belt1[i];
      const nextProgress = item.progress + dt / beltTravelMin;
      const ahead =
        remaining.length > 0 ? remaining[remaining.length - 1] : null;
      const bufferHasSpace = this.assemblyInputBuffer.length < 8;
      const maxAllowed = ahead
        ? Math.max(0, ahead.progress - minSpacing)
        : bufferHasSpace
          ? 1
          : 0.98;

      if (nextProgress >= 1 && !ahead && bufferHasSpace) {
        this.assemblyInputBuffer.push({ ...item, progress: 1 });
        movedAny = true;
      } else {
        const clamped = Math.min(nextProgress, maxAllowed);
        if (clamped > item.progress + 0.0001) movedAny = true;
        item.progress = clamped;
        remaining.push(item);
      }
    }

    this.belt1 = remaining;
    if (movedAny || this.belt1.length === 0) {
      this.belt1Offset = (this.belt1Offset + dt / beltTravelMin) % 1;
    }
  }

  private stepAssembly(dt: number): void {
    const asm = this.machines.assembly;

    if (asm.installRemainingMin > 0) {
      asm.installRemainingMin = Math.max(0, asm.installRemainingMin - dt * (1 + this.management.mechanicsOnDuty * 0.25));
      asm.status = 'ADJUSTING';
      if (asm.installRemainingMin <= 0) {
        asm.status = 'RUNNING';
        asm.maintenanceHistory.push({
          timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
          note: `${asm.name} instalado e calibrado na estação de montagem.`,
          kind: 'intervention',
        });
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'management',
          machineId: 'assembly',
          title: `Instalação concluída: ${asm.code}`,
          description: `${asm.name} entrou em operação na linha.`,
        });
      }
      return;
    }

    let maintenanceFactor = 1;
    if (asm.downtimeRemainingMin > 0 || asm.commissioningStalled) {
      maintenanceFactor = this.management.maintenanceFallback.assembly === 'backup' ? 0.66 : this.management.maintenanceFallback.assembly === 'manual' ? 0.34 : 0;
      if (asm.activeCommissioningItemId) {
        this.advanceCommissioningProgress(asm, dt);
      } else {
        asm.downtimeRemainingMin = Math.max(0, asm.downtimeRemainingMin - dt * (1 + this.management.mechanicsOnDuty * 0.28));
        if (asm.downtimeRemainingMin <= 0) {
          const kind = asm.pendingIntervention;
          asm.pendingIntervention = null;
          asm.status = 'RUNNING';
          asm.wear = Math.max(7, asm.wear - 4);
          asm.conservation = Math.min(97, 100 - asm.wear * 0.85);
          asm.lastMaintenanceAtMin = this.getAbsoluteNowMin();
          asm.lastMaintenanceSummary =
            kind === 'maintenance' ? 'Revisão pneumática completa' : 'Ajuste rápido de pinça';
          asm.maintenanceHistory.push({
            timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
            dateLabel: this.getHistoryDateLabel(),
            employee: this.getStationEmployeeName('assembly'),
            action: kind === 'maintenance' ? 'Manutenção completa' : 'Ajuste rápido da pinça',
            result:
              kind === 'maintenance'
                ? 'Atuadores e vedação pneumática recuperados'
                : 'Pressão da pinça aliviada temporariamente',
            note:
              kind === 'maintenance'
                ? 'Revisão da Montagem M-02 concluída: atuadores e vedação pneumática recuperados.'
                : 'Ajuste rápido de pinça concluído na M-02.',
            kind: 'intervention',
          });
          if (kind === 'maintenance') {
            this.management.maintenanceFallback.assembly = 'stop';
            this.factoryIssues.assemblyLeak = 0;
            this.factoryIssues.assemblyLeakFixed = true;
            this.factoryIssues.assemblyLeakHoldMin = 0;
            asm.spontaneousFault = null;
            asm.temperature = 41;
            asm.vibration = 1.4;
          } else if (kind === 'quick_adjust') {
            this.factoryIssues.assemblyLeak *= 0.42;
            this.factoryIssues.assemblyLeakHoldMin = 70;
            if (asm.spontaneousFault) {
              asm.spontaneousFault.severity *= 0.45;
              if (asm.spontaneousFault.severity < 0.2) asm.spontaneousFault = null;
            }
          }
          if (kind) this.markInterventionCompleted('assembly', kind);
        }
      }
      if ((asm.downtimeRemainingMin > 0 || asm.commissioningStalled) && maintenanceFactor === 0) {
        asm.status = asm.activeCommissioningItemId || asm.pendingIntervention === 'quick_adjust' ? 'ADJUSTING' : 'MAINTENANCE';
        return;
      }
    }

    if (this.belt2.length + this.packagingInputBuffer.length >= 12) {
      asm.status = 'BLOCKED';
      return;
    }

    if (!this.assemblyCurrentItem && !this.assemblyClearingScrap) {
      if (this.assemblyInputBuffer.length === 0) {
        asm.status = 'STARVED';
        return;
      }

      const next = this.assemblyInputBuffer.shift()!;
      if (next.defective) {
        if (this.incident.assemblyFirstDefectTimeMin === null) {
          this.incident.assemblyFirstDefectTimeMin = this.clock.elapsedMin;
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'clue',
            machineId: 'assembly',
            title: 'Primeiras chapas empenadas chegaram à Montagem',
            description:
              'Estação M-02 começou a receber peças fora do esquadro vindas da Prensagem.',
          });
        }

        if (!asm.jamLogEmitted) {
          asm.jamLogEmitted = true;
          asm.maintenanceHistory.push({
            timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
            note: 'Paradas breves de segurança no encaixe por resistência mecânica da chapa.',
            kind: 'shift_auto',
          });
        }

        this.scrapAccumulator += 0.52;
        if (this.scrapAccumulator >= 1) {
          this.scrapAccumulator -= 1;
          this.scrappedAtAssembly += 1;
          asm.scrappedCount += 1;
          asm.jammedAnimTimer = 1.6;
          this.assemblyClearingScrap = true;
          asm.cycleProgress = 0.45;
          this.spawnPulse('scrap_toss', 6.3, 3.6, 0.9, -0.45, 0.75, 0.3, 0.7, true);
        } else {
          this.assemblyCurrentItem = next;
          asm.cycleProgress = 0.01;
          asm.jammedAnimTimer = 1.1;
          this.spawnPulse('spark', 7.1, 2.8, 1.0, 0.15, 0.2, 0.4, 0.35, true);
        }
      } else {
        this.assemblyCurrentItem = next;
        asm.cycleProgress = 0.01;
      }
    }

    const asmUpg = computeMachineUpgradeModifiers(asm.installedUpgrades);
    const asmComm = computeCommissioningPenalties(asm.commissioningChecklist);
    const asmOp = this.getStationOperatorFactor('assembly');
    const asmFaultSlow = asm.spontaneousFault ? 1 - asm.spontaneousFault.severity * 0.22 : 1;
    const product = getProductDefinition(this.assemblyCurrentItem?.productId ?? this.management.currentProduct);
    asm.status = asm.downtimeRemainingMin > 0 ? 'MAINTENANCE' : 'RUNNING';
    const airLeak = this.factoryIssues.assemblyLeak;
    const inputPenalty = this.assemblyCurrentItem?.defective ? 0.68 : 1.0;
    const speedFactor =
      inputPenalty *
      Math.max(0.58, 1 - airLeak * 0.0038) *
      this.management.productivityMultiplier *
      maintenanceFactor *
      asm.speedMultiplier *
      asmOp.speedMultiplier *
      asmFaultSlow *
      (1 + asmUpg.speedBonus) /
      product.cycleMultiplier;
    asm.cycleProgress += (dt / asm.cycleDurationMin) * speedFactor;

    if (asm.cycleProgress >= 1) {
      asm.cycleProgress = 0;
      if (this.assemblyClearingScrap) {
        this.assemblyClearingScrap = false;
        return;
      }
      if (this.assemblyCurrentItem) {
        asm.totalProcessed += 1;
        this.recordMachineProduction(asm);
        const competencePenalty = Math.max(0, (55 - this.management.averageSkill) / 650);
        const fatigueError = Math.max(0, (this.management.workerFatigue - 12) / 1400);
        const operatorError = (0.014 + competencePenalty + fatigueError) * asmOp.errorMultiplier * Math.max(0.25, 1 - asmUpg.errorReduction);
        const faultDefect = asm.spontaneousFault ? asm.spontaneousFault.severity * 0.035 : 0;
        const qualityFactor = Math.max(0.3, 1 - Math.min(0.68, asm.qualityBonus + asmUpg.qualityBonus));
        const leakDefectChance = Math.max(
          0,
          (Math.max(0, airLeak - 30) / 165 +
            operatorError +
            asmComm.qualityPenaltyRate +
            faultDefect +
            (maintenanceFactor < 1 ? (maintenanceFactor < 0.5 ? 0.08 : 0.03) : 0)) *
            qualityFactor
        );
        this.assemblyLeakDefectAccumulator += leakDefectChance;
        const airDefect = this.assemblyLeakDefectAccumulator >= 1;
        if (airDefect) this.assemblyLeakDefectAccumulator -= 1;
        const finalDefective = this.assemblyCurrentItem.defective || airDefect;
        if (finalDefective) asm.defectsGenerated += 1;
        this.belt2.push({
          id: this.assemblyCurrentItem.id,
          productId: this.assemblyCurrentItem.productId,
          progress: 0,
          defective: finalDefective,
          skewAngle: finalDefective ? (this.assemblyCurrentItem.skewAngle || 0.12) : 0,
        });
        this.assemblyCurrentItem = null;
      }
    }
  }

  private stepBelt2(dt: number): void {
    const beltTravelMin = 5.5;
    const minSpacing = 0.14;
    let movedAny = false;

    const remaining: BeltItem[] = [];
    this.belt2.sort((a, b) => b.progress - a.progress);

    for (let i = 0; i < this.belt2.length; i++) {
      const item = this.belt2[i];
      const nextProgress = item.progress + dt / beltTravelMin;
      const ahead =
        remaining.length > 0 ? remaining[remaining.length - 1] : null;
      const bufferHasSpace = this.packagingInputBuffer.length < 8;
      const maxAllowed = ahead
        ? Math.max(0, ahead.progress - minSpacing)
        : bufferHasSpace
          ? 1
          : 0.98;

      if (nextProgress >= 1 && !ahead && bufferHasSpace) {
        this.packagingInputBuffer.push({ ...item, progress: 1 });
        movedAny = true;
      } else {
        const clamped = Math.min(nextProgress, maxAllowed);
        if (clamped > item.progress + 0.0001) movedAny = true;
        item.progress = clamped;
        remaining.push(item);
      }
    }

    this.belt2 = remaining;
    if (movedAny || this.belt2.length === 0) {
      this.belt2Offset = (this.belt2Offset + dt / beltTravelMin) % 1;
    }
  }

  private stepPackaging(dt: number): void {
    const pack = this.machines.packaging;

    if (pack.installRemainingMin > 0) {
      pack.installRemainingMin = Math.max(0, pack.installRemainingMin - dt * (1 + this.management.mechanicsOnDuty * 0.25));
      pack.status = 'ADJUSTING';
      if (pack.installRemainingMin <= 0) {
        pack.status = 'RUNNING';
        pack.maintenanceHistory.push({
          timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
          note: `${pack.name} instalado e testado na expedição.`,
          kind: 'intervention',
        });
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'management',
          machineId: 'packaging',
          title: `Instalação concluída: ${pack.code}`,
          description: `${pack.name} entrou em operação na linha.`,
        });
      }
      return;
    }

    let maintenanceFactor = 1;
    if (pack.downtimeRemainingMin > 0 || pack.commissioningStalled) {
      maintenanceFactor = this.management.maintenanceFallback.packaging === 'backup' ? 0.66 : this.management.maintenanceFallback.packaging === 'manual' ? 0.34 : 0;
      if (pack.activeCommissioningItemId) {
        this.advanceCommissioningProgress(pack, dt);
      } else {
        pack.downtimeRemainingMin = Math.max(0, pack.downtimeRemainingMin - dt * (1 + this.management.mechanicsOnDuty * 0.28));
        if (pack.downtimeRemainingMin <= 0) {
          const kind = pack.pendingIntervention;
          pack.pendingIntervention = null;
          pack.status = 'RUNNING';
          pack.wear = Math.max(6, pack.wear - 3);
          pack.conservation = Math.min(98, 100 - pack.wear * 0.85);
          pack.lastMaintenanceAtMin = this.getAbsoluteNowMin();
          pack.lastMaintenanceSummary =
            kind === 'maintenance'
              ? 'Revisão de selagem completa'
              : kind === 'replace_tape'
                ? 'Troca de fita'
                : 'Ajuste rápido da seladora';
          pack.maintenanceHistory.push({
            timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
            dateLabel: this.getHistoryDateLabel(),
            employee: this.getStationEmployeeName('packaging'),
            action:
              kind === 'maintenance'
                ? 'Manutenção completa'
                : kind === 'replace_tape'
                  ? 'Troca de rolo de fita'
                  : 'Ajuste rápido de selagem',
            result:
              kind === 'maintenance'
                ? 'Rolamento e conjunto de selagem revisados'
                : kind === 'replace_tape'
                  ? 'Rolo substituído'
                  : 'Vibração do eixo reduzida temporariamente',
            note:
              kind === 'maintenance'
                ? 'Revisão da Empacotadora E-03 concluída.'
                : kind === 'replace_tape'
                  ? 'Troca de rolo de fita concluída.'
                  : 'Ajuste rápido de seladora concluído na E-03.',
            kind: 'intervention',
          });
          if (kind === 'maintenance') {
            this.management.maintenanceFallback.packaging = 'stop';
            this.factoryIssues.packagingBearingWear = 0;
            this.factoryIssues.packagingBearingFixed = true;
            this.factoryIssues.packagingBearingHoldMin = 0;
            pack.spontaneousFault = null;
            pack.temperature = 39;
            pack.vibration = 1.2;
            pack.maintenanceHistory.push({
              timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
              dateLabel: this.getHistoryDateLabel(),
              employee: 'Mecânico de Turno',
              action: 'Substituição de rolamento',
              result: 'Vibração e temperatura normalizadas',
              note: 'Rolamento do eixo de selagem substituído; vibração normalizada.',
              kind: 'intervention',
            });
          } else if (kind === 'quick_adjust') {
            this.factoryIssues.packagingBearingWear *= 0.42;
            this.factoryIssues.packagingBearingHoldMin = 70;
            if (pack.spontaneousFault) {
              pack.spontaneousFault.severity *= 0.45;
              if (pack.spontaneousFault.severity < 0.2) pack.spontaneousFault = null;
            }
          } else if (kind === 'replace_tape') {
            this.factoryIssues.spareTapeRolls = Math.max(0, this.factoryIssues.spareTapeRolls - 1);
            this.factoryIssues.tapeRemaining = this.factoryIssues.tapeCapacity;
            this.factoryIssues.tapeOutEmitted = false;
            pack.maintenanceHistory.push({
              timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
              dateLabel: this.getHistoryDateLabel(),
              employee: this.getStationEmployeeName('packaging'),
              action: 'Instalação de rolo reserva',
              result: `Reservas restantes: ${this.factoryIssues.spareTapeRolls}`,
              note: `Rolo novo instalado. Reservas restantes: ${this.factoryIssues.spareTapeRolls}.`,
              kind: 'intervention',
            });
          }
          if (kind) this.markInterventionCompleted('packaging', kind);
        }
      }
      if ((pack.downtimeRemainingMin > 0 || pack.commissioningStalled) && maintenanceFactor === 0) {
        pack.status = pack.activeCommissioningItemId || pack.pendingIntervention === 'quick_adjust' ? 'ADJUSTING' : 'MAINTENANCE';
        return;
      }
    }

    if (this.factoryIssues.tapeRemaining <= 0) {
      if (!this.factoryIssues.tapeOutEmitted) {
        this.factoryIssues.tapeOutEmitted = true;
        this.factoryIssues.tapeOutTimeMin = this.clock.elapsedMin;
        pack.maintenanceHistory.push({
          timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
          note: 'Rolo de fita esgotado. A empacotadora aguarda a troca do material.',
          kind: 'shift_auto',
        });
        const packOpName = this.getStationEmployeeName('packaging');
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'clue',
          machineId: 'packaging',
          title: 'A fita de selagem acabou',
          description: `A embalagem parou. ${packOpName === 'Posto sem operador' ? 'Um operador precisa' : `${packOpName} precisa`} trocar o rolo antes de retomar o fluxo.`,
        });
      }
      const packEmp = this.getAssignedEmployeeForMachine('packaging');
      const operatorAvailable = packEmp
        ? !packEmp.onDayOff &&
          packEmp.refusingUntilMin <= this.getAbsoluteNowMin() &&
          !['coffee_break', 'chatting', 'bathroom', 'repairing', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague', 'training', 'refusing'].includes(
            packEmp.linkedWorkerId ? this.workers[packEmp.linkedWorkerId].behavior : (packEmp.breakBehavior ?? 'working')
          )
        : false;
      const packOpName = packEmp?.name ?? 'Operador';
      if (this.factoryIssues.spareTapeRolls > 0 && operatorAvailable) {
        if (this.tapeChangeRemainingMin <= 0) {
          this.tapeChangeRemainingMin = 4;
          this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', machineId: 'packaging', title: `${packOpName} iniciou a troca do rolo`, description: 'A parada de reposição deve durar cerca de quatro minutos.' });
        }
        this.tapeChangeRemainingMin = Math.max(0, this.tapeChangeRemainingMin - dt);
        pack.status = 'NO_MATERIAL';
        if (this.tapeChangeRemainingMin <= 0) {
          this.factoryIssues.spareTapeRolls = Math.max(0, this.factoryIssues.spareTapeRolls - 1);
          this.factoryIssues.tapeRemaining = this.factoryIssues.tapeCapacity;
          this.factoryIssues.tapeOutEmitted = false;
          pack.maintenanceHistory.push({ timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`, note: `${packOpName} instalou um rolo de reserva. Restam ${this.factoryIssues.spareTapeRolls}.`, kind: 'shift_auto' });
          this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', machineId: 'packaging', title: 'Rolo de fita substituído', description: 'A empacotadora voltou a ter material para selagem.' });
        }
      } else {
        pack.status = 'NO_MATERIAL';
      }
      return;
    }

    const finishedCapacity = this.management.facilities.some((facility) => facility.type === 'warehouse' && facility.constructionRemainingMin <= 0)
      ? 180 : 120;
    if (this.management.finishedGoods >= finishedCapacity) {
      pack.status = 'BLOCKED';
      return;
    }

    if (!this.packagingCurrentItem) {
      if (this.packagingInputBuffer.length === 0) {
        pack.status = 'STARVED';
        if (this.clock.elapsedMin > 25) {
          pack.starvedAccumulatorMin += dt;
          if (pack.starvedAccumulatorMin >= 5 && !pack.starvedLogEmitted) {
            pack.starvedLogEmitted = true;
            if (this.incident.packagingStarvedTimeMin === null) {
              this.incident.packagingStarvedTimeMin = this.clock.elapsedMin;
            }
            pack.maintenanceHistory.push({
              timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
              note: 'Espera prolongada na esteira de alimentação por queda de fluxo anterior.',
              kind: 'shift_auto',
            });
            this.emitTimelineEvent({
              timeMin: this.clock.elapsedMin,
              category: 'clue',
              machineId: 'packaging',
              title: 'Gargalo percebido na Embalagem E-03',
              description:
                'Esteira de alimentação registrou períodos ociosos aguardando a Montagem.',
            });
          }
        }
        return;
      }
      this.packagingCurrentItem = this.packagingInputBuffer.shift()!;
      pack.cycleProgress = 0.01;
    }

    const packUpg = computeMachineUpgradeModifiers(pack.installedUpgrades);
    const packComm = computeCommissioningPenalties(pack.commissioningChecklist);
    const packOp = this.getStationOperatorFactor('packaging');
    const packFaultSlow = pack.spontaneousFault ? 1 - pack.spontaneousFault.severity * 0.22 : 1;
    pack.status = pack.downtimeRemainingMin > 0 ? 'MAINTENANCE' : 'RUNNING';
    pack.starvedAccumulatorMin = 0;
    const product = getProductDefinition(this.packagingCurrentItem?.productId ?? this.management.currentProduct);
    const bearingFactor =
      Math.max(0.55, 1 - this.factoryIssues.packagingBearingWear * 0.0036) *
      this.management.productivityMultiplier *
      maintenanceFactor *
      pack.speedMultiplier *
      packOp.speedMultiplier *
      packFaultSlow *
      (1 + packUpg.speedBonus) /
      product.cycleMultiplier;
    pack.cycleProgress += (dt / pack.cycleDurationMin) * bearingFactor;

    if (pack.cycleProgress >= 1) {
      pack.cycleProgress -= 1;
      pack.totalProcessed += 1;
      this.recordMachineProduction(pack);
      this.factoryIssues.tapeRemaining = Math.max(0, this.factoryIssues.tapeRemaining - 1);
      const fatigueError = Math.max(0, (this.management.workerFatigue - 12) / 1400);
      const operatorError = (0.012 + fatigueError) * packOp.errorMultiplier * Math.max(0.25, 1 - packUpg.errorReduction);
      const faultDefect = pack.spontaneousFault ? pack.spontaneousFault.severity * 0.035 : 0;
      const qualityFactor = Math.max(0.3, 1 - Math.min(0.68, pack.qualityBonus + packUpg.qualityBonus));
      const sealDefectChance =
        (Math.max(0, (this.factoryIssues.packagingBearingWear - 54) / 180) * product.defectMultiplier +
          operatorError +
          packComm.qualityPenaltyRate +
          faultDefect +
          (maintenanceFactor < 1 ? (maintenanceFactor < 0.5 ? 0.075 : 0.03) : 0)) *
        qualityFactor;
      this.bearingDefectAccumulator += sealDefectChance;
      const badSeal = this.bearingDefectAccumulator >= 1;
      if (badSeal) {
        this.bearingDefectAccumulator -= 1;
        this.factoryIssues.packagingSealDefects += 1;
        if (!this.factoryIssues.packagingSealDefectEmitted) {
          this.factoryIssues.packagingSealDefectEmitted = true;
          pack.maintenanceHistory.push({
            timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
            note: 'Amostra de caixa apresentou aderência irregular da fita no fim da selagem.',
            kind: 'shift_auto',
          });
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin, category: 'clue', machineId: 'packaging',
            title: 'Primeira caixa com selagem irregular',
            description: 'A fita foi aplicada, mas uma das bordas não aderiu por igual. O defeito apareceu no fim do ciclo.',
          });
        }
      }
      if (this.packagingCurrentItem.defective || badSeal) {
        const qualityInspectors = this.management.employees.filter((employee) => employee.active && employee.shift === this.management.activeShift && employee.role === 'quality').length;
        const hasQualityLab = this.management.facilities.some((facility) => facility.type === 'quality_lab' && facility.constructionRemainingMin <= 0 && !facility.issue && facility.repairRemainingMin <= 0);
        const catchChance = hasQualityLab ? Math.min(0.82, qualityInspectors * 0.24 + (this.management.completedResearch.includes('defect_prevention') ? 0.12 : 0)) : 0;
        const roll = ((this.packagingCurrentItem.id * 37 + Math.floor(this.clock.elapsedMin * 13)) % 100) / 100;
        if (qualityInspectors > 0 && roll < catchChance) {
          this.management.defectsCaught += 1;
          pack.scrappedCount += 1;
        } else {
          this.defectivePacked += 1;
          pack.defectsGenerated += 1;
        }
      } else {
        this.goodPacked += 1;
        this.management.finishedGoods += 1;
        this.management.finishedGoodsByProduct[this.packagingCurrentItem.productId] =
          (this.management.finishedGoodsByProduct[this.packagingCurrentItem.productId] ?? 0) + 1;
      }
      this.packagingCurrentItem = null;
      if (this.factoryIssues.tapeRemaining === 0 && !this.factoryIssues.tapeOutEmitted) {
        this.factoryIssues.tapeOutEmitted = true;
        this.factoryIssues.tapeOutTimeMin = this.clock.elapsedMin;
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin, category: 'clue', machineId: 'packaging',
          title: 'Última volta do rolo de fita',
          description: 'A caixa recém-finalizada consumiu o restante do rolo. Uma troca será necessária para continuar.',
        });
      }
      this.spawnPulse('box_done', 10.1, 7.3, 0.9, 0, 0, 0.35, 0.75, false);
    }
  }

  private stepAuxMachines(dt: number): void {
    const units = this.management.installedAuxMachines;
    if (!units || units.length === 0) return;

    const finishedCapacity = this.management.facilities.some(
      (facility) => facility.type === 'warehouse' && facility.constructionRemainingMin <= 0
    )
      ? 180
      : 120;
    const product = getProductDefinition(this.management.currentProduct);
    const matEff = this.management.completedResearch.includes('material_efficiency') ? 0.92 : 1;
    const prevMaint = this.management.completedResearch.includes('preventive_maintenance') ? 0.72 : 1;
    const mechFactor = 1 + this.management.mechanicsOnDuty * 0.28;

    for (const unit of units) {
      const def = getAuxMachineDefinition(unit.type);
      if (unit.installRemainingMin > 0) {
        unit.installRemainingMin = Math.max(0, unit.installRemainingMin - dt * (1 + this.management.mechanicsOnDuty * 0.25));
        unit.status = 'INSTALLING';
        if (unit.installRemainingMin <= 0) {
          unit.status = 'RUNNING';
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'management',
            title: `${unit.name} entrou em operação`,
            description: `A nova máquina na Ala ${unit.wingIndex + 1} iniciou produção paralela.`,
          });
        }
        continue;
      }

      if (unit.downtimeRemainingMin > 0) {
        unit.downtimeRemainingMin = Math.max(0, unit.downtimeRemainingMin - dt * mechFactor);
        unit.status = 'MAINTENANCE';
        if (unit.downtimeRemainingMin <= 0) {
          unit.wear = 6;
          unit.condition = 96;
          unit.faultKind = null;
          unit.status = 'RUNNING';
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'management',
            title: `Manutenção concluída: ${unit.code}`,
            description: `${unit.name} retomou a produção paralela.`,
          });
        }
        continue;
      }

      if (this.management.productionSetupRemainingMin > 0) {
        unit.status = 'BLOCKED';
        continue;
      }

      if (this.management.rawMaterial < product.materialPerUnit * matEff) {
        unit.status = 'NO_MATERIAL';
        continue;
      }

      if (this.management.finishedGoods >= finishedCapacity) {
        unit.status = 'BLOCKED';
        continue;
      }

      unit.status = 'RUNNING';
      const absNow = this.getAbsoluteNowMin();
      const crossedAuxFaultWindow = Math.floor((absNow - dt) / 6) !== Math.floor(absNow / 6);
      if (!unit.faultKind && unit.wear >= 52 && crossedAuxFaultWindow && absNow - this.lastSpontaneousFaultAtMin >= 165) {
        const rollFault = (Math.floor(absNow * 11) + unit.bayIndex * 29 + unit.totalProcessed * 7) % 1000;
        if (rollFault < 3) {
          unit.faultKind = unit.bayIndex % 2 === 0 ? 'bearing_knock' : 'belt_slip';
          this.lastSpontaneousFaultAtMin = absNow;
        }
      }
      const faultPenalty = unit.faultKind ? 0.76 : 1.0;
      const wearSpeed = Math.max(0.55, 1 - unit.wear * 0.0048) * faultPenalty;
      const plantFactor = 0.72 + this.management.productivityMultiplier * 0.28;
      unit.cycleProgress += (dt / (unit.cycleDurationMin * product.cycleMultiplier)) * wearSpeed * plantFactor;

      if (unit.cycleProgress >= 1) {
        unit.cycleProgress -= 1;
        this.management.rawMaterial = Math.max(0, this.management.rawMaterial - product.materialPerUnit * matEff);
        unit.totalProcessed += 1;
        unit.wear = Math.min(92, unit.wear + def.wearPerCycle * prevMaint / Math.max(1, 1 + this.management.mechanicsOnDuty * 0.15));
        unit.condition = Math.max(18, Math.round(100 - unit.wear * 0.88));

        const defectProb = Math.max(0.005, (1 - def.qualityRate) * product.defectMultiplier + Math.max(0, unit.wear - 55) * 0.003 + (unit.faultKind ? 0.025 : 0));
        const roll = ((unit.totalProcessed * 41 + unit.bayIndex * 19) % 100) / 100;
        if (roll < defectProb) {
          unit.defectsGenerated += 1;
          this.defectivePacked += 1;
        } else {
          this.goodPacked += 1;
          this.management.finishedGoods += 1;
          this.management.finishedGoodsByProduct[product.id] =
            (this.management.finishedGoodsByProduct[product.id] ?? 0) + 1;
          const bayX = unit.bayIndex < 2 ? 13.7 + unit.bayIndex * 2.85 : 21.2 + (unit.bayIndex - 2) * 2.85;
          if ((def.paintFinishValueBonus ?? 0) > 0) {
            this.management.paintCoatedUnitsToday += 1;
            this.callbacks.onAuxPaintCycle?.();
            this.spawnPulse('paint_mist', bayX, 3.2, 1.45, 0.05, -0.05, 0.25, 0.9, true);
            if (unit.totalProcessed % 5 === 0) {
              const bonus = (def.paintFinishValueBonus ?? 18) * 5;
              postAccounting(
                this.management,
                'revenue',
                `Acabamento de pintura (${unit.code} · lote 5 un.)`,
                bonus,
                this.clock.elapsedMin
              );
            }
          } else {
            this.spawnPulse('box_done', bayX, 3.3, 1.3, 0, 0, 0.35, 0.75, false);
          }
        }
      }
    }
  }

  private checkOrders(): void {
    for (const order of this.orders) {
      if (
        order.completedAtMin === null &&
        this.goodPacked >= order.cumulativeThreshold
      ) {
        order.completedAtMin = this.clock.elapsedMin;
        const onTime = order.completedAtMin <= order.deadlineMin;
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'order',
          title: `${order.name} concluído (${onTime ? 'No prazo' : 'Atrasado'})`,
          description: onTime
            ? `Meta de ${order.targetUnits} caixas aprovadas entregue às ${formatShiftTime(order.completedAtMin)}.`
            : `Entregue às ${formatShiftTime(order.completedAtMin)}, após o prazo de ${formatShiftTime(order.deadlineMin)}.`,
        });
      }
    }
  }

  private stepInvestigation(gameDt: number): void {
    const task = this.activeInvestigation;
    if (!task) return;

    task.elapsedMin += gameDt;
    this.totalInvestigationTimeMin += gameDt;
    if (task.elapsedMin < task.durationMin) {
      return;
    }

    const finding = buildFindingSnapshot(
      {
        machines: this.machines,
        incident: this.incident,
        belt1Count: this.belt1.length,
        belt2Count: this.belt2.length,
        assemblyBufferCount: this.assemblyInputBuffer.length,
        packagingBufferCount: this.packagingInputBuffer.length,
        defectivePacked: this.defectivePacked,
        orders: this.orders,
        elapsedMin: this.clock.elapsedMin,
        factoryIssues: this.factoryIssues,
        workers: this.workers,
        employees: this.management.employees,
        activeShift: this.management.activeShift,
      },
      task.machineId,
      task.tool
    );

    if (!this.findings[task.machineId]) {
      this.findings[task.machineId] = {};
    }
    this.findings[task.machineId]![task.tool] = finding;

    if (task.machineId === 'press' && this.incident.stage >= 1) {
      this.pressToolsAfterSymptom.add(task.tool);
    }
    if (
      task.machineId === 'assembly' &&
      this.incident.assemblyFirstDefectTimeMin !== null
    ) {
      this.assemblyToolsAfterDefect.add(task.tool);
    }
    if (
      task.machineId === 'packaging' &&
      (this.incident.packagingStarvedTimeMin !== null || this.defectivePacked > 0 || this.factoryIssues.packagingBearingSignalEmitted || this.factoryIssues.tapeLowEmitted)
    ) this.packagingToolsAfterImpact.add(task.tool);
    if (task.machineId === 'assembly' && this.factoryIssues.assemblyLeakSignalEmitted) {
      this.assemblyLeakInvestigated = true;
    }
    if (task.machineId === 'packaging' && this.factoryIssues.packagingBearingSignalEmitted) {
      this.packagingBearingInvestigated = true;
    }
    if (task.machineId === 'packaging' && (this.factoryIssues.tapeLowEmitted || this.factoryIssues.tapeOutEmitted)) {
      this.tapeInvestigated = true;
    }

    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_investigation',
      machineId: task.machineId,
      title: `${getToolLabel(task.tool)} — ${this.machines[task.machineId].code}`,
      description: finding.summary,
    });

    this.activeInvestigation = null;
    this.callbacks.onFindingComplete?.(finding);
  }

  private markInterventionCompleted(
    machineId: MachineId,
    type: 'maintenance' | 'quick_adjust' | 'replace_tape'
  ): void {
    for (let i = this.interventions.length - 1; i >= 0; i--) {
      const rec = this.interventions[i];
      if (
        rec.machineId === machineId &&
        rec.type === type &&
        rec.completedAtMin === null
      ) {
        rec.completedAtMin = this.clock.elapsedMin;
        if (type === 'replace_tape') {
          rec.outcomeNote = `Rolo novo instalado. Reservas restantes: ${this.factoryIssues.spareTapeRolls}. A condição mecânica da seladora permaneceu independente.`;
        }
        break;
      }
    }
  }

  private emitTimelineEvent(evt: Omit<TimelineEvent, 'id'>): void {
    this.timelineEvents.push({
      id: `evt-${this.nextEventId++}`,
      ...evt,
    });
  }

  private spawnPulse(
    kind: VisualPulse['kind'],
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAgeSec: number,
    intense: boolean
  ): void {
    const slot = this.pulsePool[this.pulseCursor];
    this.pulseCursor = (this.pulseCursor + 1) % MAX_PULSES;
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.ageSec = 0;
    slot.maxAgeSec = maxAgeSec;
    slot.intense = intense;
  }

  public getSnapshot(): SimulationSnapshot {
    return {
      elapsedMin: this.clock.elapsedMin,
      shiftDurationMin: this.clock.durationMin,
      speed: this.clock.speed,
      isFinished: this.clock.isFinished,
      machines: {
        press: {
          ...this.machines.press,
          spontaneousFault: this.machines.press.spontaneousFault ? { ...this.machines.press.spontaneousFault } : null,
          maintenanceHistory: this.machines.press.maintenanceHistory.map((h) => ({ ...h })),
          commissioningChecklist: this.machines.press.commissioningChecklist.map((c) => ({ ...c })),
          installedUpgrades: [...this.machines.press.installedUpgrades],
          productionTimestamps: [...this.machines.press.productionTimestamps],
        },
        assembly: {
          ...this.machines.assembly,
          spontaneousFault: this.machines.assembly.spontaneousFault ? { ...this.machines.assembly.spontaneousFault } : null,
          maintenanceHistory: this.machines.assembly.maintenanceHistory.map((h) => ({ ...h })),
          commissioningChecklist: this.machines.assembly.commissioningChecklist.map((c) => ({ ...c })),
          installedUpgrades: [...this.machines.assembly.installedUpgrades],
          productionTimestamps: [...this.machines.assembly.productionTimestamps],
        },
        packaging: {
          ...this.machines.packaging,
          spontaneousFault: this.machines.packaging.spontaneousFault ? { ...this.machines.packaging.spontaneousFault } : null,
          maintenanceHistory: this.machines.packaging.maintenanceHistory.map((h) => ({ ...h })),
          commissioningChecklist: this.machines.packaging.commissioningChecklist.map((c) => ({ ...c })),
          installedUpgrades: [...this.machines.packaging.installedUpgrades],
          productionTimestamps: [...this.machines.packaging.productionTimestamps],
        },
      },
      workers: {
        marcos: { ...this.workers.marcos, condition: { ...this.workers.marcos.condition }, rememberedObservations: [...this.workers.marcos.rememberedObservations], activeBubble: this.workers.marcos.activeBubble ? { ...this.workers.marcos.activeBubble } : null },
        clara: { ...this.workers.clara, condition: { ...this.workers.clara.condition }, rememberedObservations: [...this.workers.clara.rememberedObservations], activeBubble: this.workers.clara.activeBubble ? { ...this.workers.clara.activeBubble } : null },
        tiago: { ...this.workers.tiago, condition: { ...this.workers.tiago.condition }, rememberedObservations: [...this.workers.tiago.rememberedObservations], activeBubble: this.workers.tiago.activeBubble ? { ...this.workers.tiago.activeBubble } : null },
      },
      belt1Count: this.belt1.length,
      belt2Count: this.belt2.length,
      assemblyBufferCount: this.assemblyInputBuffer.length,
      packagingBufferCount: this.packagingInputBuffer.length,
      goodPacked: this.goodPacked,
      defectivePacked: this.defectivePacked,
      scrappedAtAssembly: this.scrappedAtAssembly,
      orders: this.orders.map((o) => ({ ...o })),
      activeInvestigation: this.activeInvestigation
        ? { ...this.activeInvestigation }
        : null,
      findings: { ...this.findings },
      lastInterventionTimeByMachine: { ...this.lastInterventionTimeByMachine },
      factoryIssues: { ...this.factoryIssues },
      management: getManagementSnapshot(this.management),
    };
  }

  public getShiftReport(): ShiftReport {
    const totalProduced = this.goodPacked + this.defectivePacked;
    const defectRatePercent =
      totalProduced > 0
        ? Math.round((this.defectivePacked / totalProduced) * 100)
        : 0;

    const orderReports = this.orders.map((order, index) => {
      const orderStart = order.cumulativeThreshold - order.targetUnits;
      const deliveredUnits = Math.max(
        0,
        Math.min(order.targetUnits, this.goodPacked - orderStart)
      );
      const onTime =
        order.completedAtMin !== null &&
        order.completedAtMin <= order.deadlineMin;
      return {
        id: order.id,
        name: order.name,
        targetUnits: order.targetUnits,
        deliveredUnits,
        deadlineMin: order.deadlineMin,
        completedAtMin: order.completedAtMin,
        onTime,
      };
    });

    const pressInterventions = this.interventions.filter(
      (i) => i.machineId === 'press' && i.type !== 'continue'
    );
    const wrongMachineInterventions = this.interventions.filter(
      (i) => i.machineId !== 'press' && i.type !== 'continue'
    );

    const identifiedIssues: DiagnosticAssessmentItem[] = [];
    const missedIssues: DiagnosticAssessmentItem[] = [];

    // 1. Causa raiz na Prensa P-01
    if (this.incident.rootCauseFixed) {
      identifiedIssues.push({
        id: 'root-press',
        title: 'Desalinhamento progressivo da Prensa P-01',
        status: 'identified',
        explanation:
          'Você investigou os sinais na prensagem e aplicou manutenção corretiva completa na origem do problema.',
      });
    } else if (
      pressInterventions.length > 0 ||
      this.pressToolsAfterSymptom.size >= 2
    ) {
      identifiedIssues.push({
        id: 'root-press',
        title: 'Anomalia na Prensa P-01 (tratamento parcial ou assumido)',
        status: 'partial',
        explanation:
          pressInterventions.length > 0
            ? 'Você identificou o problema na prensa e aplicou ajuste rápido, mas a folga voltou a evoluir sob carga no restante do turno.'
            : 'Você colheu pistas relevantes na Prensa P-01, mas optou por não parar para correção definitiva.',
      });
    } else {
      missedIssues.push({
        id: 'root-press',
        title: 'Desalinhamento progressivo da Prensa P-01',
        status: 'missed',
        explanation:
          wrongMachineInterventions.length > 0
            ? 'Intervenções foram feitas em setores posteriores, sem isolar o desalinhamento da guia na P-01.'
            : 'Os sinais crescentes na prensa (vibração, calor, postura do Marcos e borda marcada) passaram sem investigação suficiente.',
      });
    }

    // 2. Propagação para Montagem M-02
    if (this.incident.assemblyFirstDefectTimeMin !== null) {
      if (this.assemblyToolsAfterDefect.size >= 1) {
        identifiedIssues.push({
          id: 'prop-asm',
          title: 'Refugo e perda de ritmo na Montagem M-02',
          status: 'identified',
          explanation:
            'Você acompanhou o impacto das chapas tortas na estação da Clara e na caixa de refugo.',
        });
      } else {
        missedIssues.push({
          id: 'prop-asm',
          title: 'Refugo e perda de ritmo na Montagem M-02',
          status: 'missed',
          explanation: `${this.scrappedAtAssembly} peça(s) foram refugadas na Montagem por virem empenadas da prensa, sem verificação direta no setor.`,
        });
      }
    }

    // 3. Reflexo na Embalagem / Expedição
    if (
      this.incident.packagingStarvedTimeMin !== null ||
      this.defectivePacked > 0
    ) {
      if (this.packagingToolsAfterImpact.size >= 1) {
        identifiedIssues.push({
          id: 'prop-pack',
          title: 'Reflexo na Embalagem E-03 e risco de qualidade',
          status: 'identified',
          explanation:
            'Você verificou a alimentação irregular ou a qualidade final antes da expedição.',
        });
      } else {
        missedIssues.push({
          id: 'prop-pack',
          title: 'Reflexo na Embalagem E-03 e peças defeituosas expedidas',
          status: 'missed',
          explanation: `${this.defectivePacked} caixa(s) saíram com conjuntos forçados sem inspeção direta na embalagem.`,
        });
      }
    }

    // Problemas independentes que podem coexistir com o incidente da prensa.
    const addIssueResult = (id: string, title: string, happened: boolean, status: DiagnosticAssessmentItem['status'], explanation: string) => {
      if (!happened) return;
      const item: DiagnosticAssessmentItem = { id, title, status, explanation };
      (status === 'missed' ? missedIssues : identifiedIssues).push(item);
    };
    const assemblyQuickFix = this.interventions.some((item) => item.machineId === 'assembly' && item.type === 'quick_adjust');
    const bearingQuickFix = this.interventions.some((item) => item.machineId === 'packaging' && item.type === 'quick_adjust');
    const tapeReplacement = this.interventions.find((item) => item.machineId === 'packaging' && item.type === 'replace_tape');
    const tapeReplaced = Boolean(tapeReplacement?.completedAtMin !== null && tapeReplacement?.completedAtMin !== undefined);
    const tapeReplacementStarted = Boolean(tapeReplacement);

    addIssueResult(
      'air-leak', 'Perda de pressão pneumática na Montagem M-02',
      this.factoryIssues.assemblyLeakSignalEmitted,
      this.factoryIssues.assemblyLeakFixed ? 'identified' : assemblyQuickFix ? 'partial' : this.assemblyLeakInvestigated ? 'identified' : 'missed',
      this.factoryIssues.assemblyLeakFixed
        ? 'A vedação da pinça foi recuperada com manutenção completa.'
        : assemblyQuickFix
          ? 'O ajuste rápido recuperou parte da pressão, mas a vedação continuou perdendo força.'
          : this.assemblyLeakInvestigated
            ? 'Você percebeu a perda de pressão, mas a origem não foi eliminada definitivamente.'
            : 'O retorno pneumático perdeu força e reduziu o ritmo da montagem sem receber atenção.'
    );
    addIssueResult(
      'bearing', 'Desgaste do rolamento da Empacotadora E-03',
      this.factoryIssues.packagingBearingSignalEmitted,
      this.factoryIssues.packagingBearingFixed ? 'identified' : bearingQuickFix ? 'partial' : this.packagingBearingInvestigated ? 'identified' : 'missed',
      this.factoryIssues.packagingBearingFixed
        ? 'O rolamento foi substituído durante a manutenção completa.'
        : bearingQuickFix
          ? 'O ajuste rápido reduziu temporariamente a vibração, mas o desgaste permaneceu.'
          : this.packagingBearingInvestigated
            ? 'Você percebeu os sinais de ruído e vibração, mas a origem não foi eliminada.'
            : 'O conjunto de selagem perdeu suavidade e eficiência sem receber atenção.'
    );
    addIssueResult(
      'tape', 'Reposição do rolo de fita de selagem',
      this.factoryIssues.tapeLowEmitted || this.factoryIssues.tapeOutEmitted,
      tapeReplaced ? 'identified' : tapeReplacementStarted ? 'partial' : this.tapeInvestigated ? 'identified' : 'missed',
      tapeReplaced
        ? 'Um rolo reserva foi instalado. A reposição não corrigiu o desgaste mecânico da seladora.'
        : tapeReplacementStarted
          ? 'A troca foi iniciada, mas não terminou antes do fim do turno.'
          : this.tapeInvestigated
            ? 'Você percebeu a redução do material, mas não registrou a reposição do rolo.'
            : 'O consumo do rolo avançou até o limite sem investigação ou reposição.'
    );

    const decisions =
      this.interventions.length > 0
        ? [...this.interventions]
        : [
            {
              timeMin: 0,
              machineId: 'press' as MachineId,
              machineLabel: 'Toda a linha',
              type: 'continue' as InterventionType,
              completedAtMin: this.clock.durationMin,
              outcomeNote:
                'Nenhuma parada ou ajuste foi comandado durante as 8 horas; o desalinhamento evoluiu livremente até o fim do turno.',
            },
          ];

    const availableCluesSummary = [
      'Histórico P-01: calço provisório na guia esquerda e recomendação antiga de reavaliar o alinhamento.',
      ...(this.incident.stage >= 1 || this.incident.pressFirstDefectTimeMin !== null
        ? ['Durante o turno: tremor no cabeçote, variação de pressão e marcas assimétricas nas chapas da prensa.']
        : []),
      ...(this.factoryIssues.assemblyLeakSignalTimeMin !== null
        ? [`${formatShiftTime(this.factoryIssues.assemblyLeakSignalTimeMin)} · M-02: retorno pneumático mais lento e hesitação da pinça.`]
        : []),
      ...(this.factoryIssues.packagingBearingSignalTimeMin !== null
        ? [`${formatShiftTime(this.factoryIssues.packagingBearingSignalTimeMin)} · E-03: ruído intermitente no eixo de selagem, seguido de vibração e aquecimento.`]
        : []),
      ...(this.factoryIssues.packagingSealDefectEmitted
        ? ['E-03: amostras de caixas apresentaram pontos de fita com aderência irregular.']
        : []),
      ...(this.factoryIssues.tapeLowTimeMin !== null
        ? [`${formatShiftTime(this.factoryIssues.tapeLowTimeMin)} · E-03: rolo de fita próximo do fim; havia rolo reserva disponível.`]
        : []),
      ...(this.factoryIssues.tapeOutTimeMin !== null
        ? [`${formatShiftTime(this.factoryIssues.tapeOutTimeMin)} · E-03: rolo esgotado e produção interrompida até a reposição.`]
        : []),
    ];

    const causeNotes = [
      'Na Prensa P-01, o calço provisório da guia esquerda cedeu gradualmente, provocando vibração, calor e chapas fora do esquadro.',
      ...(this.factoryIssues.assemblyLeakSignalEmitted
        ? [this.factoryIssues.assemblyLeakImpactEmitted
            ? 'Na Montagem M-02, uma vedação pneumática perdeu pressão sob carga, reduzindo a cadência e provocando encaixes irregulares.'
            : 'Na Montagem M-02, uma vedação começou a perder pressão e o retorno do atuador ficou mais lento, ainda sem impacto relevante registrado na qualidade.']
        : []),
      ...(this.factoryIssues.packagingBearingSignalEmitted
        ? [this.factoryIssues.packagingSealDefectEmitted
            ? 'Na Empacotadora E-03, o desgaste do rolamento aumentou o ruído e a vibração, retardou a selagem e provocou falhas de aderência em algumas caixas.'
            : this.factoryIssues.packagingBearingImpactEmitted
              ? 'Na Empacotadora E-03, o desgaste do rolamento aumentou o ruído e a vibração e reduziu a cadência da selagem.'
              : 'Na Empacotadora E-03, surgiu um ruído intermitente no eixo, sinal inicial de desgaste ainda sem perda relevante de cadência.']
        : []),
      ...(this.factoryIssues.tapeLowEmitted || this.factoryIssues.tapeOutEmitted
        ? [tapeReplaced && this.factoryIssues.tapeOutEmitted
            ? 'Um rolo foi substituído, mas o material acabou novamente antes do fim do turno; a embalagem parou pela segunda vez.'
            : tapeReplaced
              ? 'O rolo de fita foi substituído por uma reserva; a ação consumiu tempo de produção, mas não corrigiu o desgaste mecânico.'
              : this.factoryIssues.tapeOutEmitted
                ? 'O rolo de fita esgotou e a embalagem ficou parada até que houvesse reposição.'
                : 'O rolo chegou ao limite de segurança e exigia atenção antes de interromper a expedição.']
        : []),
    ];

    const timeline = [...this.timelineEvents].sort(
      (a, b) => a.timeMin - b.timeMin
    );

    return {
      totalProduced,
      goodBoxes: this.goodPacked,
      defectiveBoxes: this.defectivePacked,
      scrappedAtAssembly: this.scrappedAtAssembly,
      defectRatePercent,
      orders: orderReports,
      identifiedIssues,
      missedIssues,
      decisions,
      timeline,
      rootCauseSummary: causeNotes.join(' '),
      availableCluesSummary,
      investigationTimeMin: Math.round(this.totalInvestigationTimeMin * 10) / 10,
      interventionTimeMin: Math.round(this.interventions.reduce((sum, item) => sum + (item.type === 'continue' ? 0 : Math.max(0, (item.completedAtMin ?? this.clock.durationMin) - item.timeMin)), 0) * 10) / 10,
      managementSummary: {
        cashEnd: Math.round(this.management.cash),
        rawMaterial: this.management.rawMaterial,
        finishedGoods: this.management.finishedGoods,
        reputation: Math.round(this.management.reputation),
        workerMorale: Math.round(this.management.workerMorale),
        workerFatigue: Math.round(this.management.workerFatigue),
        completedContracts: this.management.contracts.filter((contract) => contract.status === 'completed').length,
        failedContracts: this.management.contracts.filter((contract) => contract.status === 'failed').length,
        facilities: this.management.facilities.filter((facility) => facility.constructionRemainingMin <= 0).map((facility) => facility.name),
        employees: this.management.employees.filter((employee) => employee.active).length,
        shiftCount: this.management.shiftCount,
        totalPayroll: Math.round(this.management.totalPayroll),
        totalRevenue: Math.round(this.management.totalRevenue),
        totalExpenses: Math.round(this.management.totalExpenses),
        severancePaid: Math.round(this.management.totalSeverancePaid),
        companyDay: this.management.companyDay,
        averageSkill: Math.round(this.management.averageSkill),
        averageKnowledge: Math.round(this.management.averageKnowledge),
        overtimeCost: Math.round(this.management.overtimeCostToday),
        bonuses: Math.round(this.management.bonusPaidToday),
        trainingCost: Math.round(this.management.trainingCostToday),
        promotions: this.management.promotionsToday,
        hires: this.management.hiresToday,
        departures: this.management.departuresToday,
        defectsCaught: this.management.defectsCaught,
        researchPoints: Math.floor(this.management.researchPoints),
      },
    };
  }
}
