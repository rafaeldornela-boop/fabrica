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
  rotateAuxMachine as rotateManagementAuxMachine,
  assignEmployeeToAuxMachine as assignManagementEmployeeAux,
  startAuxMachineMaintenance as startManagementAuxMaintenance,
  startProductResearch as startManagementProductResearch,
  startEquipmentTechResearch as startManagementEquipmentTechResearch,
  buySparePart as buyManagementSparePart,
  buyWarehouseSupply as buyManagementWarehouseSupply,
  buySpecialTool as buyManagementSpecialTool,
  syncDutyCounts,
} from './factoryManagement';
import {
  clampCompetency,
  evaluateSituationInterpretation,
  evaluateTeamSupervision,
  evaluateWorkplaceSafetyRisk,
  isEmployeeAvailableForDuty,
  placeEmployeeOnMedicalLeave,
  recordBehaviorEvidence,
  resolveEmployeeCapability,
  syncLegacySkillFields,
  triggerEmployeeIncident,
} from './employeeEngine';
import {
  PARTS_BENCH_COORDS,
  computeMechanicProfile,
  consumePartsFromStock,
  detectAuxMachineRealFault,
  detectMachineRealFault,
  evaluateCallFalseAlarm,
  getCallSourceLabel,
  getFalseAlarmReasonLabel,
  getFaultDisplayName,
  getMaintenanceTargetCoords,
  getSparePartDefinition,
  getSpecialToolDefinition,
  hasRequiredParts,
  isMechanicCapableForTicket,
  pickWrongDiagnosisFault,
  priorityWeight,
  recordCallerCredibility,
  resolveFaultRequirements,
  sortTicketsByPriority,
} from './maintenanceSystem';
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
import { formatGridCoord, getMachineWorldRect } from './factoryLayout';
import {
  createLogisticsTask,
  stepPhysicalLogistics,
  syncLogisticsZonesWithTotals,
} from './logisticsSystem';
import {
  SupervisorStepContext,
  resolveSupervisorAdvisoryAction,
  stepSupervisors,
} from './supervisorSystem';
import {
  QA_BENCH_COORDS,
  QAStepContext,
  reportQualityAnomalyToQA,
  resolveQAInspectionByPlayer,
  scheduleQAFollowUpAfterCorrection,
  stepQualityInspectors,
} from './qualitySystem';
import {
  WAREHOUSE_ZONE_COORDS,
  consumeReservedOrAvailable,
  createWarehouseRequest,
  ensureWarehouseState,
  getWarehouseItemDef,
  hasStorekeeperOnDuty,
  isSparePartItem,
  reprioritizeWarehouseRequest,
  resolveWarehouseAlert,
  returnWarehouseItems,
  schedulePhysicalInventoryAudit,
  stepWarehouseSystem,
  syncWarehouseMirrors,
} from './warehouseSystem';
import { stepAutonomousHierarchy } from './automationHierarchy';
import {
  COMPANY_DIRECTIVES,
  ensureStrategicState,
  MAX_ACTIVE_DIRECTIVES,
  ROUTINE_BUDGET_CONFIGS,
} from './strategicDirectives';
import {
  ActiveInvestigation,
  AuxMachineType,
  BeltItem,
  CompanyDirectiveId,
  DiagnosticAssessmentItem,
  EmployeeState,
  EquipmentTechId,
  FactoryIssues,
  FactorySaveData,
  EmployeeRole,
  InstalledAuxMachine,
  InterviewTopic,
  TrainingCourseId,
  ResearchProjectId,
  ProductId,
  ProductResearchId,
  MaintenanceCallSource,
  MaintenanceFaultCategory,
  MaintenancePriority,
  MaintenanceProvider,
  MaintenanceFallback,
  MaintenanceServiceLog,
  MaintenanceTicket,
  FacilityType,
  LogisticsMaterialKind,
  LogisticsStopId,
  LogisticsTask,
  LogisticsTaskPriority,
  LogisticsZoneId,
  ManagementState,
  IncidentState,
  InterventionRecord,
  InterventionType,
  InvestigationFinding,
  InvestigationTool,
  MachineId,
  MachineOrientation,
  MachineModelId,
  MachineState,
  MachineUpgradeId,
  OrderState,
  QAAreaId,
  RoutineBudgetLevel,
  ShiftReport,
  SimulationSnapshot,
  SparePartId,
  SpecialToolId,
  SpeedMultiplier,
  SpontaneousFaultKind,
  TimelineEvent,
  VisualPulse,
  WarehouseItemId,
  WarehouseRequest,
  WarehouseRequestPriority,
  WorkerId,
  UnifiedMachineInstance,
  WorkerState,
} from './types';
import { stepCorridorWalker } from './pathfinding';
import {
  buildLivingDialogue,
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
  private lastAutoCallAtByTarget: Record<string, number> = {};
  private lastSupervisorAuditAtMin = -999;
  private lastAutomationCheckAtMin = -999;
  private mechanicRelapseQueue: Array<{
    targetKind: 'main' | 'aux';
    machineId?: MachineId;
    auxMachineId?: string;
    fault: MaintenanceFaultCategory;
    triggerAtMin: number;
    ticketId: string;
  }> = [];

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
    this.lastAutoCallAtByTarget = {};
    this.lastSupervisorAuditAtMin = -999;
    this.lastAutomationCheckAtMin = -999;
    this.mechanicRelapseQueue = [];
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
    const roleLabel =
      employee.role === 'operator' ? 'Operador'
      : employee.role === 'mechanic' ? 'Mecânico'
      : employee.role === 'supervisor' ? 'Supervisor'
      : employee.role === 'manager' ? 'Gerente'
      : employee.role === 'storekeeper' ? 'Almoxarife'
      : employee.role === 'quality' ? 'Inspetor de qualidade'
      : 'Colaborador';
    this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `Contratação: ${employee.name}`, description: `${roleLabel} contratado para o turno ${shift}. O salário será lançado no fechamento do turno.` });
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
      storekeeper: 'Almoxarife',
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
    if (!employee || !isEmployeeAvailableForDuty(employee)) return false;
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
    if (reaction.refusesWork || reaction.stressDelta >= 22) {
      recordBehaviorEvidence(employee, {
        kind: 'pressure_friction',
        timeMin: absNow,
        summary: reaction.timelineNote,
        verified: true,
      });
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

  public evaluateStationSafetyRisk(machineId: MachineId, procedureSkipped = false) {
    const absNow = this.getAbsoluteNowMin();
    const machine = this.machines[machineId];
    const emp = this.getAssignedEmployeeForMachine(machineId);
    if (!machine || !emp) return null;
    const supervision = evaluateTeamSupervision(
      this.management.employees,
      this.management.activeShift,
      absNow
    );
    const comm = computeCommissioningPenalties(machine.commissioningChecklist);
    return evaluateWorkplaceSafetyRisk({
      employee: emp,
      machineWear: machine.wear,
      machineFaultActive: Boolean(machine.spontaneousFault),
      commissioningIncomplete: comm.wearPendingRatio > 0 || comm.qualityPendingRatio > 0,
      procedureSkipped,
      supervision,
      environmentScore: emp.condition.environment,
    });
  }

  public registerEmployeeIncidentAndLeave(
    employeeId: string,
    params: {
      kind: 'near_miss' | 'minor_injury' | 'operational_accident' | 'medical_issue';
      machineId?: MachineId;
      summary: string;
      leaveDurationMin?: number;
      returningRampMin?: number;
      certificatePresented?: boolean;
      procedureSkipped?: boolean;
    }
  ) {
    const absNow = this.getAbsoluteNowMin();
    const emp = this.management.employees.find((e) => e.id === employeeId && e.active);
    if (!emp) return { incident: null, leave: null };
    const risk = params.machineId
      ? this.evaluateStationSafetyRisk(params.machineId, Boolean(params.procedureSkipped))
      : null;
    const incident = triggerEmployeeIncident(this.management, employeeId, {
      kind: params.kind,
      machineId: params.machineId,
      occurredAtMin: absNow,
      causalChain: risk?.factors ?? [
        {
          kind: 'fatigue_condition',
          weight: 0.5,
          description: params.summary,
        },
      ],
      summary: params.summary,
      prevented: Boolean(risk?.preventedBySupervisor || risk?.preventedByEmployee),
      preventedByEmployeeId: risk?.preventingEmployeeId,
    });
    let leave = null;
    if (incident && !incident.prevented && (params.leaveDurationMin ?? 0) > 0) {
      leave = placeEmployeeOnMedicalLeave(this.management, employeeId, {
        incidentId: incident.id,
        reason: params.summary,
        startedAtMin: absNow,
        leaveDurationMin: params.leaveDurationMin!,
        returningRampMin: params.returningRampMin ?? 120,
        certificatePresented: params.certificatePresented ?? true,
        timeLabel: `D${this.management.companyDay} ${formatShiftTime(this.clock.elapsedMin)}`,
      });
      syncDutyCounts(this.management, absNow);
      this.syncMachineAssignedEmployees();
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        machineId: params.machineId,
        title: `Afastamento médico · ${emp.name}`,
        description: `${emp.name} apresentou atestado (${params.summary}) e foi afastado temporariamente da escala.`,
      });
    }
    return { incident, leave };
  }

  public evaluateEmployeeSituationInterpretation(
    employeeId: string,
    trueCause: Parameters<typeof evaluateSituationInterpretation>[0]['trueCause'],
    observerId?: string,
    seed?: number
  ) {
    const absNow = this.getAbsoluteNowMin();
    const employee = this.management.employees.find((e) => e.id === employeeId && e.active);
    if (!employee) return null;
    const supervision = evaluateTeamSupervision(
      this.management.employees,
      this.management.activeShift,
      absNow
    );
    const observer = observerId
      ? this.management.employees.find((e) => e.id === observerId && e.active) ?? null
      : supervision.leadSupervisor;
    const interpretation = evaluateSituationInterpretation({
      employee,
      observer,
      trueCause,
      timeMin: absNow,
      seed,
    });
    this.management.situationInterpretations.push(interpretation);
    if (this.management.situationInterpretations.length > 40) {
      this.management.situationInterpretations = this.management.situationInterpretations.slice(-40);
    }
    return interpretation;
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
    const activeTicket = employee?.activeTicketId
      ? this.management.maintenanceTickets.find((t) => t.id === employee.activeTicketId) ?? null
      : null;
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
      activeTicket,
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
    const activeTicket = employee.activeTicketId
      ? this.management.maintenanceTickets.find((t) => t.id === employee.activeTicketId) ?? null
      : null;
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
      activeTicket,
    });
    employee.lastDialogue = quote;
    return quote;
  }

  /**
   * Consulta imediata ao colaborador sem custo de tempo nem barra de espera.
   * Atualiza o relato observável atual para exibição instantânea ao clicar.
   */
  public inspectWorkerInstant(workerId: WorkerId): string | null {
    const worker = this.workers[workerId];
    if (!worker) return null;
    const employee = this.management.employees.find(
      (item) => item.active && item.linkedWorkerId === workerId
    );
    const machineId = employee?.assignedMachineId ?? worker.machineId;
    const machine = machineId ? this.machines[machineId] : undefined;
    const activeTicket = employee?.activeTicketId
      ? this.management.maintenanceTickets.find((t) => t.id === employee.activeTicketId) ?? null
      : null;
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
      activeTicket,
    });
    worker.lastDialogue = quote;
    if (employee) employee.lastDialogue = quote;
    return quote;
  }

  public inspectEmployeeInstant(employeeId: string): string | null {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee) return null;
    if (employee.linkedWorkerId) return this.inspectWorkerInstant(employee.linkedWorkerId);
    const machine = employee.assignedMachineId ? this.machines[employee.assignedMachineId] : undefined;
    const activeTicket = employee.activeTicketId
      ? this.management.maintenanceTickets.find((t) => t.id === employee.activeTicketId) ?? null
      : null;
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
      activeTicket,
    });
    employee.lastDialogue = quote;
    return quote;
  }

  public declineEmployeeRaise(employeeId: string): boolean {
    const employee = this.management.employees.find((item) => item.id === employeeId && item.active);
    if (!employee || employee.pendingRequest !== 'raise') return false;
    employee.pendingRequest = null;
    employee.loyalty = Math.max(10, employee.loyalty - 6);
    employee.condition.motivation = Math.max(12, employee.condition.motivation - 8);
    employee.lastDialogue = '"Entendi, diretoria. Vou seguir trabalhando, mas espero revê-lo mais adiante."';
    recordEmployeeHistory(
      this.management,
      employee,
      'Pedido de reajuste salarial recusado pela diretoria',
      this.clock.elapsedMin
    );
    if (employee.linkedWorkerId) {
      const worker = this.workers[employee.linkedWorkerId];
      if (worker) {
        worker.pendingRequest = null;
        worker.condition = { ...employee.condition };
        worker.lastDialogue = employee.lastDialogue;
      }
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Reajuste mantido: ${employee.name}`,
      description: 'A diretoria optou por manter a faixa salarial atual neste momento.',
    });
    return true;
  }

  public setCompanyDirectives(directives: CompanyDirectiveId[]): void {
    ensureStrategicState(this.management);
    const unique: CompanyDirectiveId[] = [];
    for (const d of directives) {
      if (!unique.includes(d) && COMPANY_DIRECTIVES.some((item) => item.id === d)) {
        unique.push(d);
      }
      if (unique.length >= MAX_ACTIVE_DIRECTIVES) break;
    }
    this.management.directives = unique;
    const labels = unique
      .map((id) => COMPANY_DIRECTIVES.find((item) => item.id === id)?.shortLabel ?? id)
      .join(', ');
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: 'Diretrizes estratégicas atualizadas',
      description:
        unique.length > 0
          ? `Prioridades da empresa definidas para: ${labels}. Os gestores ajustarão rotinas e propostas.`
          : 'Nenhuma diretriz prioritária ativa; a operação segue em modo padrão.',
    });
  }

  public toggleCompanyDirective(directive: CompanyDirectiveId): CompanyDirectiveId[] {
    ensureStrategicState(this.management);
    const current = [...(this.management.directives ?? [])];
    const idx = current.indexOf(directive);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      if (current.length >= MAX_ACTIVE_DIRECTIVES) {
        current.shift();
      }
      current.push(directive);
    }
    this.setCompanyDirectives(current);
    return [...(this.management.directives ?? [])];
  }

  public setRoutineBudgetLevel(level: RoutineBudgetLevel): void {
    ensureStrategicState(this.management);
    this.management.routineBudgetLevel = level;
    const cfg = ROUTINE_BUDGET_CONFIGS[level];
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: `Autonomia orçamentária: ${cfg.label}`,
      description: cfg.summary,
    });
  }

  public resolveProposal(
    proposalId: string,
    decision: 'approve' | 'reject' | 'postpone'
  ): { ok: boolean; message: string } {
    ensureStrategicState(this.management);
    const proposal = (this.management.proposals ?? []).find((p) => p.id === proposalId);
    if (!proposal || (proposal.status !== 'pending' && proposal.status !== 'postponed')) {
      return { ok: false, message: 'Proposta não encontrada ou já decidida.' };
    }
    const absNow = this.getAbsoluteNowMin();

    if (decision === 'postpone') {
      proposal.status = 'postponed';
      proposal.postponedUntilMin = absNow + 60;
      return { ok: true, message: 'Decisão adiada para reavaliação em 1h.' };
    }

    if (decision === 'reject') {
      proposal.status = 'rejected';
      this.management.proposalCooldownByKey![proposal.key] = absNow + 210;
      if (proposal.action.kind === 'large_contract') {
        this.declineContract(proposal.action.offerId);
      }
      if (proposal.proposerEmployeeId) {
        const proposerEmp = this.management.employees.find(
          (e) => e.id === proposal.proposerEmployeeId && e.active
        );
        if (proposerEmp) {
          proposerEmp.condition.motivation = Math.max(15, proposerEmp.condition.motivation - 4);
          recordEmployeeHistory(
            this.management,
            proposerEmp,
            `Proposta recusada pela diretoria: ${proposal.title}`,
            this.clock.elapsedMin
          );
        }
      }
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Proposta recusada: ${proposal.title}`,
        description: proposal.ifRefused,
      });
      return { ok: true, message: 'Proposta recusada.' };
    }

    // decision === 'approve'
    const act = proposal.action;
    let executed = false;
    switch (act.kind) {
      case 'machine_upgrade':
        executed = this.upgradeMachineModel(act.machineId, act.modelId);
        break;
      case 'aux_machine':
        executed = Boolean(this.buyAuxMachine(act.auxType));
        break;
      case 'build_facility':
        executed = this.buildFacility(act.facilityType);
        break;
      case 'expand_factory':
        executed = this.expandFactory();
        break;
      case 'large_contract': {
        const offer = this.management.offers.find((o) => o.id === act.offerId);
        executed = this.signContract(act.offerId);
        if (executed && offer && !this.management.route.includes(offer.routeStop)) {
          this.management.route.push(offer.routeStop);
        }
        break;
      }
      case 'product_research':
        executed = this.startProductResearch(act.projectId);
        break;
      case 'tech_research':
        executed = this.startEquipmentTechResearch(act.techId);
        break;
      case 'special_tool':
        executed = this.buySpecialTool(act.toolId);
        break;
      case 'hire_key_role':
        executed = this.hireEmployee(act.role, act.shift);
        break;
      case 'replace_manager': {
        const target = this.management.employees.find((e) => e.id === act.employeeId && e.active);
        if (target) {
          const shift = target.shift;
          const dismissed = this.dismissEmployee(
            target.id,
            target.warnings.length >= 3 ? 'just_cause' : 'without_cause'
          );
          if (dismissed) {
            this.hireEmployee(act.role, shift);
            executed = true;
          }
        }
        break;
      }
      case 'financing': {
        const loanId = `FIN-D${this.management.companyDay}-${(this.management.activeFinancings?.length ?? 0) + 1}`;
        postAccounting(
          this.management,
          'capital',
          `Financiamento industrial aprovado (${loanId})`,
          act.principal,
          this.clock.elapsedMin
        );
        this.management.activeFinancings!.push({
          id: loanId,
          principal: act.principal,
          remainingAmount: act.totalRepayment,
          dailyInstallment: act.dailyInstallment,
          daysRemaining: act.days,
          startedDay: this.management.companyDay,
        });
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'management',
          title: `Financiamento liberado: R$ ${act.principal.toLocaleString('pt-BR')}`,
          description: `Crédito disponível em caixa. ${act.days} parcelas diárias de R$ ${act.dailyInstallment.toLocaleString('pt-BR')} serão debitadas nas viradas de dia.`,
        });
        executed = true;
        break;
      }
    }

    if (!executed) {
      return {
        ok: false,
        message: 'Não foi possível executar agora (verifique caixa ou pré-requisitos atuais).',
      };
    }

    proposal.status = 'approved';
    this.management.proposalCooldownByKey![proposal.key] = absNow + 240;
    if (proposal.proposerEmployeeId) {
      const proposerEmp = this.management.employees.find(
        (e) => e.id === proposal.proposerEmployeeId && e.active
      );
      if (proposerEmp) {
        proposerEmp.condition.motivation = Math.min(98, proposerEmp.condition.motivation + 6);
        recordEmployeeHistory(
          this.management,
          proposerEmp,
          `Proposta aprovada pela diretoria: ${proposal.title}`,
          this.clock.elapsedMin
        );
      }
    }
    return { ok: true, message: `Autorizado: ${proposal.title}` };
  }

  private pauseMachineForVerification(
    machineId: MachineId,
    durationMin: number,
    note: string
  ): void {
    const machine = this.machines[machineId];
    if (!machine) return;
    if (machine.status !== 'MAINTENANCE') {
      machine.status = 'ADJUSTING';
    }
    machine.downtimeRemainingMin = Math.max(machine.downtimeRemainingMin, durationMin);
    machine.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
      note,
      kind: 'shift_auto',
    });
    if (machine.maintenanceHistory.length > 24) {
      machine.maintenanceHistory = machine.maintenanceHistory.slice(-24);
    }
  }

  private notifyQAAfterMaintenanceRelease(
    machineId: MachineId | undefined,
    actorName: string,
    absNow: number
  ): void {
    if (!machineId) return;
    const hasQAOnDuty = this.management.employees.some(
      (e) =>
        e.active &&
        e.role === 'quality' &&
        e.shift === this.management.activeShift &&
        !e.onDayOff
    );
    if (!hasQAOnDuty) return;
    scheduleQAFollowUpAfterCorrection(this.management, {
      area: machineId,
      machineId,
      sourceLabel: `Manutenção (${actorName})`,
      absNow,
    });
  }

  private buildSupervisorContext(dt: number, absNow: number): SupervisorStepContext {
    return {
      management: this.management,
      machines: this.machines,
      incident: this.incident,
      factoryIssues: this.factoryIssues,
      dt,
      elapsedMin: this.clock.elapsedMin,
      absNow,
      emit: (ev) => this.emitTimelineEvent(ev),
      getEmployeeCoords: (emp) => {
        if (emp.linkedWorkerId && this.workers[emp.linkedWorkerId]) {
          const w = this.workers[emp.linkedWorkerId];
          return { x: w.x, y: w.y };
        }
        return { x: emp.worldX ?? 5.4, y: emp.worldY ?? 5.5 };
      },
      openMaintenanceCall: (params) => {
        this.createMaintenanceCall({
          machineId: params.machineId,
          source: params.source,
          callerEmployeeId: params.callerEmployeeId,
          callerName: params.callerName,
          priority: params.priority,
          stopMachine: params.stopMachine,
        });
      },
      pauseMachineForVerification: (machineId, durationMin, note) =>
        this.pauseMachineForVerification(machineId, durationMin, note),
      guideCommissioningStall: (machineId) => this.guideCommissioning(machineId),
      reassignEmployeeToMachine: (employeeId, machineId) =>
        this.assignEmployeeToMachine(employeeId, machineId),
      recallEmployeeToPost: (employeeId, supervisor, harsh) => {
        const target = this.management.employees.find((e) => e.id === employeeId && e.active);
        if (!target) return;
        target.breakBehavior = 'working';
        target.colleagueTargetId = null;
        if (target.linkedWorkerId && this.workers[target.linkedWorkerId]) {
          this.workers[target.linkedWorkerId].behavior = 'working';
        }
        if (harsh) {
          warnManagementEmployee(
            this.management,
            target.id,
            this.clock.elapsedMin,
            `Retorno ao posto cobrado por ${supervisor.name}`
          );
        }
        recordEmployeeHistory(
          this.management,
          target,
          harsh
            ? `Cobrado a retornar ao posto por ${supervisor.name}`
            : `Orientado a retornar ao posto por ${supervisor.name}`,
          this.clock.elapsedMin
        );
      },
      syncWorkerFromEmployee: (employee) => {
        if (employee.linkedWorkerId && this.workers[employee.linkedWorkerId]) {
          const w = this.workers[employee.linkedWorkerId];
          w.condition = { ...employee.condition };
          w.pressuredUntilMin = employee.pressuredUntilMin;
          w.lastDialogue = employee.lastDialogue;
          w.activeBubble = employee.activeBubble ? { ...employee.activeBubble } : null;
          if (employee.breakBehavior === 'complaining' || employee.breakBehavior === 'refusing') {
            w.behavior = employee.breakBehavior;
          }
        }
      },
    };
  }

  private buildQAContext(dt: number, absNow: number): QAStepContext {
    return {
      management: this.management,
      machines: this.machines,
      incident: this.incident,
      factoryIssues: this.factoryIssues,
      dt,
      elapsedMin: this.clock.elapsedMin,
      absNow,
      emit: (ev) => this.emitTimelineEvent(ev),
      getEmployeeCoords: (emp) => {
        if (emp.linkedWorkerId && this.workers[emp.linkedWorkerId]) {
          const w = this.workers[emp.linkedWorkerId];
          return { x: w.x, y: w.y };
        }
        return { x: emp.worldX ?? QA_BENCH_COORDS.x, y: emp.worldY ?? QA_BENCH_COORDS.y };
      },
      openMaintenanceCall: (params) => {
        this.createMaintenanceCall({
          machineId: params.machineId,
          source: params.source,
          callerEmployeeId: params.callerEmployeeId,
          callerName: params.callerName,
          priority: params.priority,
          stopMachine: params.stopMachine,
        });
      },
      pauseMachineForVerification: (machineId, durationMin, note) =>
        this.pauseMachineForVerification(machineId, durationMin, note),
      chargeQualityCost: (description, amount) => {
        if (amount > 0) {
          postAccounting(
            this.management,
            'penalty',
            description,
            -Math.abs(amount),
            this.clock.elapsedMin
          );
        }
      },
      syncWorkerFromEmployee: (employee) => {
        if (employee.linkedWorkerId && this.workers[employee.linkedWorkerId]) {
          const w = this.workers[employee.linkedWorkerId];
          w.condition = { ...employee.condition };
          w.pressuredUntilMin = employee.pressuredUntilMin;
          w.lastDialogue = employee.lastDialogue;
          w.activeBubble = employee.activeBubble ? { ...employee.activeBubble } : null;
          if (employee.breakBehavior === 'complaining' || employee.breakBehavior === 'refusing') {
            w.behavior = employee.breakBehavior;
          }
        }
      },
    };
  }

  public resolveSupervisorAdvisory(
    advisoryId: string,
    decision: 'delegate' | 'handle_personally' | 'dismiss'
  ): boolean {
    const absNow = this.getAbsoluteNowMin();
    return resolveSupervisorAdvisoryAction(
      advisoryId,
      decision,
      this.buildSupervisorContext(0, absNow)
    );
  }

  public resolveQAInspection(
    recordId: string,
    action: 'rework' | 'scrap' | 'resample' | 'call_supervisor' | 'release'
  ): boolean {
    const absNow = this.getAbsoluteNowMin();
    return resolveQAInspectionByPlayer(this.management, recordId, action, {
      elapsedMin: this.clock.elapsedMin,
      absNow,
      chargeQualityCost: (description, amount) => {
        if (amount > 0) {
          postAccounting(
            this.management,
            'penalty',
            description,
            -Math.abs(amount),
            this.clock.elapsedMin
          );
        }
      },
      emit: (ev) => this.emitTimelineEvent(ev),
    });
  }

  public reportQualityAnomaly(
    area: QAAreaId,
    callerEmployeeId: string,
    message: string,
    urgent = false
  ): boolean {
    const caller = this.management.employees.find((e) => e.id === callerEmployeeId && e.active);
    const machineId: MachineId | undefined =
      area === 'press' || area === 'assembly' || area === 'packaging' ? area : undefined;
    const call = reportQualityAnomalyToQA(this.management, {
      area,
      machineId,
      callerEmployeeId,
      callerName: caller?.name ?? 'Operador da linha',
      message,
      urgent,
      absNow: this.getAbsoluteNowMin(),
    });
    return Boolean(call);
  }

  public createManualLogisticsTask(params: {
    origin: LogisticsZoneId;
    destination: LogisticsZoneId;
    material: LogisticsMaterialKind;
    quantity: number;
    priority?: LogisticsTaskPriority;
  }): LogisticsTask {
    return createLogisticsTask(this.management, {
      origin: params.origin,
      destination: params.destination,
      material: params.material,
      quantity: params.quantity,
      priority: params.priority ?? 'high',
      absNow: this.getAbsoluteNowMin(),
    });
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
    this.lastAutoCallAtByTarget = {}; this.lastSupervisorAuditAtMin = -999; this.mechanicRelapseQueue = [];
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

    const completedBy = this.getStationEmployeeName(machineId);
    item.done = true;
    item.completedBy = completedBy;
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
      employee: completedBy,
      action: `Comissionamento: ${item.name}`,
      result: affectsLabel,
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

  private getActiveMechanicsInShift(): EmployeeState[] {
    const absNow = this.getAbsoluteNowMin();
    const shift = this.management.activeShift;
    return this.management.employees.filter(
      (e) =>
        isEmployeeAvailableForDuty(e) &&
        e.role === 'mechanic' &&
        e.shift === shift &&
        e.refusingUntilMin <= absNow &&
        e.breakBehavior !== 'training'
    );
  }

  private hasActiveMaintenanceStop(machineId: MachineId): boolean {
    return this.management.maintenanceTickets.some(
      (t) =>
        t.machineId === machineId &&
        t.stage !== 'released' &&
        t.stage !== 'aborted_false_alarm' &&
        (t.isMachineStopped ||
          t.stage === 'repairing' ||
          t.stage === 'testing' ||
          t.stage === 'outsourced_pending' ||
          t.stage === 'awaiting_parts' ||
          t.stage === 'awaiting_qualification')
    );
  }

  private hasActiveAuxMaintenanceStop(auxId: string): boolean {
    return this.management.maintenanceTickets.some(
      (t) =>
        t.auxMachineId === auxId &&
        t.stage !== 'released' &&
        t.stage !== 'aborted_false_alarm' &&
        (t.isMachineStopped ||
          t.stage === 'repairing' ||
          t.stage === 'testing' ||
          t.stage === 'outsourced_pending' ||
          t.stage === 'awaiting_parts' ||
          t.stage === 'awaiting_qualification')
    );
  }

  private setTargetMachineStatusForTicket(ticket: MaintenanceTicket, status: 'MAINTENANCE' | 'RUNNING'): void {
    if (ticket.machineId) {
      const m = this.machines[ticket.machineId];
      if (m.installRemainingMin <= 0 && (status === 'MAINTENANCE' || m.downtimeRemainingMin <= 0)) {
        m.status = status;
      }
    } else if (ticket.auxMachineId) {
      const aux = this.management.installedAuxMachines.find((a) => a.id === ticket.auxMachineId);
      if (aux && aux.installRemainingMin <= 0 && (status === 'MAINTENANCE' || aux.downtimeRemainingMin <= 0)) {
        aux.status = status;
      }
    }
  }

  private assignTicketNow(mech: EmployeeState, ticket: MaintenanceTicket): void {
    const absNow = this.getAbsoluteNowMin();
    ticket.assignedMechanicId = mech.id;
    mech.activeTicketId = ticket.id;
    ticket.startedAtMin = ticket.startedAtMin ?? absNow;

    const coords = getMaintenanceTargetCoords(ticket, this.management.installedAuxMachines);
    if (ticket.diagnosedFault && ticket.diagnosedFault !== 'false_alarm') {
      ticket.stage = 'fetching_parts';
      ticket.stageElapsedMin = 0;
      ticket.stageDurationMin = 1.6;
      mech.mechanicTargetX = PARTS_BENCH_COORDS.x;
      mech.mechanicTargetY = PARTS_BENCH_COORDS.y;
      mech.mechanicActionLabel = `Separando peças · ${ticket.targetCode}`;
      ticket.visibleAction = `${mech.name} retomou atendimento`;
    } else {
      ticket.stage = 'dispatching';
      ticket.stageElapsedMin = 0;
      ticket.stageDurationMin = 0;
      mech.mechanicTargetX = coords.x;
      mech.mechanicTargetY = coords.y;
      mech.mechanicActionLabel = `A caminho de ${ticket.targetCode}`;
      ticket.visibleAction = `${mech.name} em deslocamento até ${ticket.targetCode}`;
    }
  }

  private dispatchMechanics(): void {
    const absNow = this.getAbsoluteNowMin();
    const shift = this.management.activeShift;
    const queued = sortTicketsByPriority(
      this.management.maintenanceTickets.filter((t) => t.stage === 'queued' && !t.assignedMechanicId)
    );
    if (queued.length === 0) return;

    const workingMechanics = this.management.employees.filter(
      (e) =>
        e.active &&
        e.role === 'mechanic' &&
        e.shift === shift &&
        !e.onDayOff &&
        e.refusingUntilMin <= absNow &&
        (e.breakBehavior ?? 'working') === 'working'
    );
    if (workingMechanics.length === 0) return;

    const idleMechanics = workingMechanics.filter((m) => !m.activeTicketId);
    for (const ticket of queued) {
      const mech = idleMechanics.shift();
      if (!mech) break;
      this.assignTicketNow(mech, ticket);
    }

    // Emergência com máquina parada interrompe manutenção preventiva em andamento
    const remainingEmergencies = sortTicketsByPriority(
      this.management.maintenanceTickets.filter(
        (t) => t.stage === 'queued' && !t.assignedMechanicId && t.priority === 'emergency'
      )
    );
    for (const emergency of remainingEmergencies) {
      const preemptable = workingMechanics.find((m) => {
        if (!m.activeTicketId) return false;
        const active = this.management.maintenanceTickets.find((t) => t.id === m.activeTicketId);
        return (
          active &&
          active.priority === 'preventive' &&
          active.stage !== 'testing' &&
          active.stage !== 'released' &&
          active.stage !== 'outsourced_pending'
        );
      });
      if (!preemptable) break;
      const prevTicket = this.management.maintenanceTickets.find((t) => t.id === preemptable.activeTicketId);
      if (prevTicket) {
        prevTicket.assignedMechanicId = null;
        prevTicket.stage = 'queued';
        prevTicket.visibleAction = 'Preventiva interrompida por emergência';
        prevTicket.notes.push(`Preventiva pausada: ${preemptable.name} deslocado para emergência ${emergency.targetCode}.`);
      }
      this.assignTicketNow(preemptable, emergency);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        machineId: emergency.machineId,
        title: `Emergência priorizada · ${emergency.targetCode}`,
        description: `${preemptable.name} interrompeu manutenção preventiva para atender parada urgente em ${emergency.targetCode}.`,
      });
    }
  }

  private releaseMechanicFromTicket(mech: EmployeeState): void {
    mech.activeTicketId = null;
    mech.mechanicActionLabel = null;
    mech.mechanicTargetX = undefined;
    mech.mechanicTargetY = undefined;
  }

  private finalizeTicketLog(
    ticket: MaintenanceTicket,
    responsible: EmployeeState | null,
    responsibleName: string,
    outcome: MaintenanceServiceLog['outcome'],
    absNow: number,
    reworkTriggered = false
  ): void {
    const started = ticket.startedAtMin ?? ticket.createdAtMin;
    const durationMin = Math.max(1, Math.round(absNow - started));
    const log: MaintenanceServiceLog = {
      id: `MLOG-${this.management.maintenanceLogs.length + 1}`,
      ticketId: ticket.id,
      targetCode: ticket.targetCode,
      targetName: ticket.targetName,
      machineId: ticket.machineId,
      auxMachineId: ticket.auxMachineId,
      source: ticket.source,
      callerName: ticket.callerName,
      responsibleEmployeeId: responsible?.id,
      responsibleName,
      diagnosisLabel: getFaultDisplayName(ticket.diagnosedFault ?? ticket.trueFault),
      diagnosisAccurate: !ticket.wrongDiagnosis && outcome !== 'fake_completed',
      isFalseAlarm: ticket.isFalseAlarm,
      falseAlarmReason: ticket.falseAlarmReason,
      workaroundUsed: ticket.workaroundApproved,
      partsUsed: ticket.partsConsumed.map((p) => ({ ...p })),
      toolUsed: ticket.requiredToolId,
      startedAtMin: started,
      completedAtMin: absNow,
      durationMin,
      outcome,
      reworkTriggered,
      supervisorNote: ticket.supervisorFlagged ? 'Sinalizado durante conferência de supervisão.' : undefined,
    };
    this.management.maintenanceLogs.push(log);
  }

  private applyRealRepairOutcome(
    ticket: MaintenanceTicket,
    mech: EmployeeState | null,
    responsibleName: string,
    absNow: number,
    isTemporaryWorkaround: boolean
  ): void {
    const fault = ticket.trueFault;
    if (ticket.machineId) {
      const m = this.machines[ticket.machineId];
      if (isTemporaryWorkaround) {
        if (ticket.machineId === 'press') {
          this.incident.misalignment *= 0.28;
          this.incident.adjustHoldRemainingMin = 70;
        } else if (ticket.machineId === 'assembly') {
          this.factoryIssues.assemblyLeak *= 0.35;
          this.factoryIssues.assemblyLeakHoldMin = 65;
        } else if (ticket.machineId === 'packaging') {
          this.factoryIssues.packagingBearingWear *= 0.35;
          this.factoryIssues.packagingBearingHoldMin = 65;
        }
        if (m.spontaneousFault) m.spontaneousFault.severity = Math.max(0.18, m.spontaneousFault.severity * 0.45);
        m.wear = Math.max(12, m.wear - 8);
        m.conservation = Math.min(86, 100 - m.wear * 0.85);
      } else {
        if (fault === 'press_misalignment' || ticket.machineId === 'press') {
          this.incident.misalignment = 0;
          this.incident.rootCauseFixed = true;
          this.incident.stage = 0;
          this.incident.adjustHoldRemainingMin = 0;
        }
        if (fault === 'assembly_air_leak' || ticket.machineId === 'assembly') {
          this.factoryIssues.assemblyLeak = 0;
          this.factoryIssues.assemblyLeakFixed = true;
          this.factoryIssues.assemblyLeakHoldMin = 0;
        }
        if (fault === 'packaging_bearing' || ticket.machineId === 'packaging') {
          this.factoryIssues.packagingBearingWear = 0;
          this.factoryIssues.packagingBearingFixed = true;
          this.factoryIssues.packagingBearingHoldMin = 0;
        }
        m.spontaneousFault = null;
        m.wear = Math.max(6, m.wear - (fault === 'preventive_wear' ? 16 : 22));
        m.conservation = Math.min(98, 100 - m.wear * 0.85);
        m.temperature = 40;
        m.vibration = 1.3;
        m.productionQuality = 100;
      }

      m.downtimeRemainingMin = 0;
      m.pendingIntervention = null;
      m.status = 'RUNNING';
      m.lastMaintenanceAtMin = absNow;
      m.lastMaintenanceSummary = isTemporaryWorkaround ? 'Medida provisória' : getFaultDisplayName(fault);
      m.maintenanceHistory.push({
        timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
        dateLabel: this.getHistoryDateLabel(),
        employee: responsibleName,
        action: isTemporaryWorkaround ? 'Medida alternativa provisória' : `Manutenção: ${getFaultDisplayName(fault)}`,
        result: isTemporaryWorkaround ? 'Operação retomada temporariamente (requer peça correta)' : 'Falha corrigida e equipamento testado',
        note: `${responsibleName} concluiu atendimento ${ticket.id}${ticket.partsConsumed.length ? ` usando ${ticket.partsConsumed.map((p) => `${p.qty}x ${getSparePartDefinition(p.partId).shortName}`).join(', ')}` : ''}.`,
        kind: 'intervention',
      });
      this.markInterventionCompleted(ticket.machineId, 'maintenance');
      this.management.maintenanceFallback[ticket.machineId] = 'stop';
    } else if (ticket.auxMachineId) {
      const aux = this.management.installedAuxMachines.find((a) => a.id === ticket.auxMachineId);
      if (aux) {
        if (isTemporaryWorkaround) {
          aux.wear = Math.max(14, aux.wear - 10);
          aux.condition = Math.min(85, Math.round(100 - aux.wear * 0.85));
        } else {
          aux.faultKind = null;
          aux.wear = Math.max(6, aux.wear - 24);
          aux.condition = Math.min(97, Math.round(100 - aux.wear * 0.85));
        }
        aux.downtimeRemainingMin = 0;
        aux.status = 'RUNNING';
      }
    }

    if (mech) {
      mech.maintenanceTasksCompleted = (mech.maintenanceTasksCompleted ?? 0) + 1;
      mech.experienceYears = Math.round((mech.experienceYears + 0.03) * 100) / 100;
      recordEmployeeHistory(
        this.management,
        mech,
        `${isTemporaryWorkaround ? 'Reparo provisório' : 'Manutenção concluída'} em ${ticket.targetCode} (${ticket.id})`,
        this.clock.elapsedMin
      );
    }
  }

  private stepAutoMaintenanceCalls(absNow: number): void {
    const activeMechs = this.getActiveMechanicsInShift();
    if (activeMechs.length === 0) return;

    const supervision = evaluateTeamSupervision(
      this.management.employees,
      this.management.activeShift,
      absNow
    );
    const activeLeadSupervisor =
      supervision.hasSupervisor &&
      supervision.leadSupervisor &&
      (supervision.leadSupervisor.breakBehavior ?? 'working') === 'working' &&
      supervision.issuePerceptionScore >= 0.42
        ? supervision.leadSupervisor
        : null;

    const targets: Array<{
      key: string;
      machineId?: MachineId;
      aux?: InstalledAuxMachine;
      wear: number;
      realFault: MaintenanceFaultCategory | null;
      status: string;
      installRemaining: number;
    }> = [
      ...(['press', 'assembly', 'packaging'] as MachineId[]).map((id) => ({
        key: `main:${id}`,
        machineId: id,
        wear: this.machines[id].wear,
        realFault: detectMachineRealFault(
          this.machines[id],
          this.incident.misalignment,
          this.factoryIssues.assemblyLeak,
          this.factoryIssues.packagingBearingWear
        ),
        status: this.machines[id].status,
        installRemaining: this.machines[id].installRemainingMin,
      })),
      ...this.management.installedAuxMachines.map((aux) => ({
        key: `aux:${aux.id}`,
        aux,
        wear: aux.wear,
        realFault: detectAuxMachineRealFault(aux),
        status: aux.status,
        installRemaining: aux.installRemainingMin,
      })),
    ];

    for (const target of targets) {
      if (target.installRemaining > 0) continue;
      if (absNow - (this.lastAutoCallAtByTarget[target.key] ?? -999) < 115) continue;
      const alreadyOpen = this.management.maintenanceTickets.some(
        (t) =>
          (target.machineId ? t.machineId === target.machineId : t.auxMachineId === target.aux?.id) &&
          t.stage !== 'released' &&
          t.stage !== 'aborted_false_alarm'
      );
      if (alreadyOpen) continue;

      const op = target.machineId ? this.getAssignedEmployeeForMachine(target.machineId) : null;
      const opWorking =
        op &&
        isEmployeeAvailableForDuty(op) &&
        op.refusingUntilMin <= absNow &&
        (op.breakBehavior ?? 'working') === 'working';

      if (target.realFault && target.realFault !== 'preventive_wear') {
        const urgent =
          (target.machineId && Boolean(this.machines[target.machineId].spontaneousFault)) ||
          Boolean(target.aux?.faultKind);
        if (opWorking || activeLeadSupervisor) {
          this.createMaintenanceCall({
            machineId: target.machineId,
            auxMachineId: target.aux?.id,
            source: opWorking ? 'operator' : 'supervisor',
            callerEmployeeId: opWorking ? op!.id : activeLeadSupervisor!.id,
            callerName: opWorking ? op!.name : activeLeadSupervisor!.name,
            priority: urgent ? 'emergency' : 'corrective',
            stopMachine: urgent,
          });
          continue;
        }
      }

      if (target.wear >= 54 && this.management.completedResearch.includes('preventive_maintenance')) {
        this.createMaintenanceCall({
          machineId: target.machineId,
          auxMachineId: target.aux?.id,
          source: 'preventive',
          callerName: 'Plano Preventivo',
          priority: 'preventive',
          stopMachine: false,
        });
        continue;
      }

      // Ocasionalmente operador desatento/exagerado/malandro abre alarme falso
      if (
        this.clock.elapsedMin >= 35 &&
        !target.realFault &&
        opWorking &&
        op &&
        ['liar', 'slacker', 'explosive', 'grumpy', 'distracted'].includes(op.personality)
      ) {
        const roll = (Math.floor(absNow * 13) + op.name.charCodeAt(0) * 19 + target.key.length * 7) % 100;
        if (roll < 8) {
          this.createMaintenanceCall({
            machineId: target.machineId,
            auxMachineId: target.aux?.id,
            source: 'operator',
            callerEmployeeId: op.id,
            callerName: op.name,
            priority: 'corrective',
            stopMachine: false,
            forceFalseAlarm: true,
          });
        }
      }
    }

    // Ronda espontânea de mecânicos ociosos
    for (const mech of activeMechs) {
      if (mech.activeTicketId || (mech.breakBehavior ?? 'working') !== 'working') continue;
      if (absNow - (mech.lastRoundAtMin ?? -999) < 28) continue;
      mech.lastRoundAtMin = absNow;
      const profile = computeMechanicProfile(mech);
      const stationOrder: MachineId[] = ['press', 'assembly', 'packaging'];
      const pickIdx = Math.floor(absNow / 28 + mech.name.charCodeAt(0)) % stationOrder.length;
      const targetCoords = getMaintenanceTargetCoords(
        { targetKind: 'main', machineId: stationOrder[pickIdx] },
        this.management.installedAuxMachines
      );
      mech.mechanicTargetX = targetCoords.x;
      mech.mechanicTargetY = targetCoords.y;
      mech.mechanicActionLabel = `Em ronda preventiva (${this.machines[stationOrder[pickIdx]].code})`;

      for (const target of targets) {
        if (!target.realFault) continue;
        if (absNow - (this.lastAutoCallAtByTarget[target.key] ?? -999) < 90) continue;
        const alreadyOpen = this.management.maintenanceTickets.some(
          (t) =>
            (target.machineId ? t.machineId === target.machineId : t.auxMachineId === target.aux?.id) &&
            t.stage !== 'released' &&
            t.stage !== 'aborted_false_alarm'
        );
        if (alreadyOpen) continue;
        const detectRoll = ((Math.floor(absNow * 7) + mech.skill * 3 + target.key.length * 11) % 100) / 100;
        if (detectRoll < profile.roundDetectionSkill) {
          this.createMaintenanceCall({
            machineId: target.machineId,
            auxMachineId: target.aux?.id,
            source: 'mechanic_round',
            callerEmployeeId: mech.id,
            callerName: mech.name,
            priority: target.realFault === 'preventive_wear' ? 'preventive' : 'corrective',
            stopMachine: false,
          });
          break;
        }
      }
    }
  }

  private advanceActiveMechanicTicket(
    mech: EmployeeState,
    ticket: MaintenanceTicket,
    dt: number,
    absNow: number
  ): void {
    const away =
      mech.onDayOff ||
      mech.refusingUntilMin > absNow ||
      (mech.breakBehavior ?? 'working') !== 'working';
    if (away) {
      if (
        ticket.priority === 'emergency' ||
        mech.onDayOff ||
        mech.breakBehavior === 'training' ||
        mech.breakBehavior === 'napping' ||
        mech.breakBehavior === 'refusing'
      ) {
        ticket.assignedMechanicId = null;
        ticket.stage = 'queued';
        ticket.visibleAction = 'Mecânico ausente — aguardando outro técnico';
        this.releaseMechanicFromTicket(mech);
      } else {
        mech.mechanicActionLabel = 'Em pausa temporária';
      }
      return;
    }

    const profile = computeMechanicProfile(mech);
    const targetCoords = getMaintenanceTargetCoords(ticket, this.management.installedAuxMachines);
    const curX = mech.worldX ?? targetCoords.x;
    const curY = mech.worldY ?? targetCoords.y;

    if (ticket.stage === 'dispatching') {
      mech.mechanicTargetX = targetCoords.x;
      mech.mechanicTargetY = targetCoords.y;
      mech.mechanicActionLabel = `Deslocando até ${ticket.targetCode}`;
      ticket.visibleAction = `${mech.name} caminhando até ${ticket.targetCode}`;
      if (Math.hypot(targetCoords.x - curX, targetCoords.y - curY) <= 0.55) {
        if (ticket.diagnosedFault && ticket.diagnosedFault !== 'false_alarm') {
          ticket.stage = 'fetching_parts';
          ticket.stageElapsedMin = 0;
          ticket.stageDurationMin = 1.4;
        } else {
          ticket.stage = 'inspecting';
          ticket.stageElapsedMin = 0;
          ticket.stageDurationMin = Math.max(1.8, 3.2 / profile.speedFactor);
          ticket.visibleAction = 'Inspecionando equipamento no local';
          mech.mechanicActionLabel = `Inspecionando ${ticket.targetCode}`;
        }
      }
      return;
    }

    if (ticket.stage === 'inspecting') {
      mech.mechanicTargetX = targetCoords.x;
      mech.mechanicTargetY = targetCoords.y;
      mech.mechanicActionLabel = `Inspecionando ${ticket.targetCode}`;
      ticket.stageElapsedMin += dt;
      if (ticket.stageElapsedMin < ticket.stageDurationMin) return;

      const callerKey = ticket.callerEmployeeId ?? `${ticket.source}:${ticket.callerName}`;
      if (ticket.isFalseAlarm) {
        recordCallerCredibility(this.management.callerCredibility, callerKey, ticket.callerName, false, absNow);
        ticket.stage = 'aborted_false_alarm';
        ticket.diagnosedFault = 'false_alarm';
        ticket.completedAtMin = absNow;
        ticket.visibleAction = getFalseAlarmReasonLabel(ticket.falseAlarmReason);
        ticket.notes.push(`Inspeção não encontrou defeito real (${ticket.visibleAction}).`);
        this.setTargetMachineStatusForTicket(ticket, 'RUNNING');
        this.finalizeTicketLog(ticket, mech, mech.name, 'false_alarm', absNow, false);
        this.releaseMechanicFromTicket(mech);
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'management',
          machineId: ticket.machineId,
          title: `Alarme falso confirmado · ${ticket.targetCode}`,
          description: `${mech.name} inspecionou o chamado ${ticket.id} (${ticket.callerName}): ${ticket.visibleAction}.`,
        });
        return;
      }

      recordCallerCredibility(this.management.callerCredibility, callerKey, ticket.callerName, true, absNow);

      const fakeRoll = ((Math.floor(absNow * 11) + mech.name.charCodeAt(0) * 17 + Math.floor(ticket.createdAtMin)) % 100) / 100;
      if (!ticket.isRework && !ticket.supervisorFlagged && profile.fakeWorkChance > 0 && fakeRoll < profile.fakeWorkChance) {
        ticket.isFakingWork = true;
        ticket.wrongDiagnosis = false;
        ticket.diagnosedFault = ticket.trueFault;
      } else {
        ticket.isFakingWork = false;
        const diagRoll = ((Math.floor(absNow * 19) + mech.skill * 7 + ticket.notes.length * 13) % 100) / 100;
        if (!ticket.isRework && !ticket.supervisorFlagged && diagRoll < profile.misdiagnosisChance) {
          ticket.wrongDiagnosis = true;
          ticket.diagnosedFault = pickWrongDiagnosisFault(
            ticket.trueFault,
            Math.floor(absNow) + mech.name.charCodeAt(0)
          );
          const wrongReq = resolveFaultRequirements({
            fault: ticket.diagnosedFault,
            targetKind: ticket.targetKind,
            modelId: ticket.machineId ? this.machines[ticket.machineId].modelId : undefined,
            modelTier: ticket.machineId ? this.machines[ticket.machineId].modelTier : undefined,
          });
          ticket.requiredParts = wrongReq.parts;
          ticket.repairSteps = wrongReq.repairSteps;
        } else {
          ticket.wrongDiagnosis = false;
          ticket.diagnosedFault = ticket.trueFault;
        }
      }

      const storekeeperActive = hasStorekeeperOnDuty(this.management, absNow);
      const pickupPoint = storekeeperActive
        ? WAREHOUSE_ZONE_COORDS.picking_counter
        : PARTS_BENCH_COORDS;

      if (storekeeperActive && !ticket.workaroundApproved) {
        const reqPriority: WarehouseRequestPriority =
          ticket.isMachineStopped || ticket.priority === 'emergency' ? 1 : 3;
        for (const rp of ticket.requiredParts) {
          createWarehouseRequest(this.management, {
            kind: 'maintenance_part',
            priority: reqPriority,
            itemId: rp.partId,
            quantity: rp.qty,
            originLabel: ticket.targetCode,
            requesterEmployeeId: mech.id,
            requesterName: mech.name,
            ticketId: ticket.id,
            machineId: ticket.machineId,
            elapsedMin: this.clock.elapsedMin,
          });
        }
      }

      ticket.stage = 'fetching_parts';
      ticket.stageElapsedMin = 0;
      ticket.stageDurationMin = 1.5;
      mech.mechanicTargetX = pickupPoint.x;
      mech.mechanicTargetY = pickupPoint.y;
      mech.mechanicActionLabel = storekeeperActive
        ? `Indo ao almoxarifado · ${ticket.targetCode}`
        : `Indo à bancada · ${ticket.targetCode}`;
      ticket.visibleAction = storekeeperActive
        ? 'Solicitando peças ao almoxarife no balcão'
        : 'Indo ao almoxarifado separar peças e ferramentas';
      return;
    }

    if (ticket.stage === 'fetching_parts') {
      const storekeeperActive = hasStorekeeperOnDuty(this.management, absNow);
      const pickupPoint = storekeeperActive
        ? WAREHOUSE_ZONE_COORDS.picking_counter
        : PARTS_BENCH_COORDS;
      mech.mechanicTargetX = pickupPoint.x;
      mech.mechanicTargetY = pickupPoint.y;
      mech.mechanicActionLabel = storekeeperActive
        ? `No balcão do almoxarifado (${ticket.targetCode})`
        : `Separando peças (${ticket.targetCode})`;
      if (Math.hypot(pickupPoint.x - curX, pickupPoint.y - curY) > 0.65) {
        return;
      }

      const capability = isMechanicCapableForTicket(mech, ticket, this.management.ownedSpecialTools);
      if (!capability.ok && !ticket.workaroundApproved) {
        ticket.stage = 'awaiting_qualification';
        ticket.isMachineStopped = true;
        ticket.visibleAction = capability.reason ?? 'Requer ferramenta ou curso específico';
        mech.mechanicActionLabel = `Bloqueado: ${ticket.visibleAction}`;
        this.setTargetMachineStatusForTicket(ticket, 'MAINTENANCE');
        ticket.notes.push(`Atendimento bloqueado na bancada: ${ticket.visibleAction}.`);
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'management',
          machineId: ticket.machineId,
          title: `Atendimento bloqueado · ${ticket.targetCode}`,
          description: `${mech.name} não pôde prosseguir com ${ticket.id}: ${ticket.visibleAction}.`,
        });
        return;
      }

      if (storekeeperActive && !ticket.workaroundApproved && !ticket.isFakingWork) {
        const wh = ensureWarehouseState(this.management);
        let ticketReqs = wh.requests.filter(
          (r) => r.ticketId === ticket.id && r.status !== 'cancelled' && r.status !== 'delivered'
        );
        if (ticketReqs.length === 0 && ticket.requiredParts.length > 0) {
          const reqPriority: WarehouseRequestPriority =
            ticket.isMachineStopped || ticket.priority === 'emergency' ? 1 : 3;
          for (const rp of ticket.requiredParts) {
            createWarehouseRequest(this.management, {
              kind: 'maintenance_part',
              priority: reqPriority,
              itemId: rp.partId,
              quantity: rp.qty,
              originLabel: ticket.targetCode,
              requesterEmployeeId: mech.id,
              requesterName: mech.name,
              ticketId: ticket.id,
              machineId: ticket.machineId,
              elapsedMin: this.clock.elapsedMin,
            });
          }
          ticketReqs = wh.requests.filter(
            (r) => r.ticketId === ticket.id && r.status !== 'cancelled' && r.status !== 'delivered'
          );
        }

        // Trata erro do almoxarife (entregou peça errada)
        const wrongReq = ticketReqs.find((r) => r.status === 'error_wrong_part');
        if (wrongReq) {
          wrongReq.status = 'queued';
          wrongReq.priority = 1;
          wrongReq.needsRetryAfterError = true;
          wrongReq.stageElapsedMin = 0;
          ticket.notes.push(
            `No balcão, ${mech.name} recusou item incorreto e solicitou a peça certa com prioridade.`
          );
          ticket.visibleAction = 'Peça separada errada — aguardando troca no almoxarifado';
          mech.mechanicActionLabel = `Conferindo troca de peça (${ticket.targetCode})`;
          return;
        }

        const backorderedReq = ticketReqs.find((r) => r.status === 'backordered');
        if (backorderedReq) {
          ticket.stage = 'awaiting_parts';
          ticket.isMachineStopped = true;
          const itemDef = getWarehouseItemDef(backorderedReq.itemId);
          ticket.visibleAction = `Falta peça no almoxarifado: ${itemDef.shortName}`;
          mech.mechanicActionLabel = `Sem peça: ${itemDef.shortName}`;
          this.setTargetMachineStatusForTicket(ticket, 'MAINTENANCE');
          ticket.notes.push(`Almoxarifado sem saldo de ${itemDef.shortName} para ${ticket.id}.`);
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'management',
            machineId: ticket.machineId,
            title: `Falta de peça para ${ticket.targetCode}`,
            description: `Chamado ${ticket.id} aguardando compra/recebimento de ${itemDef.shortName}.`,
          });
          return;
        }

        const allReady = ticketReqs.every((r) => r.status === 'ready_for_pickup');
        if (!allReady) {
          ticket.visibleAction = 'Aguardando almoxarife separar peça';
          mech.mechanicActionLabel = `Aguardando separação (${ticket.targetCode})`;
          return;
        }

        // Consome peças reservadas no balcão
        for (const r of ticketReqs) {
          const consumedQty = consumeReservedOrAvailable(
            this.management,
            r.itemId,
            r.quantity,
            mech.name,
            ticket.targetCode,
            this.clock.elapsedMin,
            true,
            mech.id
          );
          if (consumedQty > 0 && isSparePartItem(r.itemId)) {
            ticket.partsConsumed.push({ partId: r.itemId, qty: consumedQty });
          }
          r.status = 'delivered';
          r.completedAtMin = absNow;
        }
      } else {
        ticket.stageElapsedMin += dt;
        if (ticket.stageElapsedMin < ticket.stageDurationMin) return;

        if (ticket.isFakingWork) {
          ticket.stage = 'repairing';
          ticket.stageElapsedMin = 0;
          ticket.stageDurationMin = 10;
          ticket.repairStepIndex = 0;
          mech.mechanicTargetX = targetCoords.x;
          mech.mechanicTargetY = targetCoords.y;
          mech.mechanicActionLabel = `Atendendo ${ticket.targetCode}`;
          ticket.visibleAction = 'Limpando proteção externa sem desmontar conjunto';
          return;
        }

        syncWarehouseMirrors(this.management);
        const stockCheck = hasRequiredParts(this.management.spareParts, ticket.requiredParts);
        if (!stockCheck.ok && !ticket.workaroundApproved) {
          ticket.stage = 'awaiting_parts';
          ticket.isMachineStopped = true;
          const missingNames = stockCheck.missing.map((id) => getSparePartDefinition(id).shortName).join(', ');
          ticket.visibleAction = `Falta peça em estoque: ${missingNames}`;
          mech.mechanicActionLabel = `Sem peça: ${missingNames}`;
          this.setTargetMachineStatusForTicket(ticket, 'MAINTENANCE');
          ticket.notes.push(`Falta ${missingNames} no almoxarifado para concluir ${ticket.id}.`);
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'management',
            machineId: ticket.machineId,
            title: `Falta de peça para ${ticket.targetCode}`,
            description: `Chamado ${ticket.id} parado aguardando compra de ${missingNames} (ou medida alternativa).`,
          });
          return;
        }

        if (!ticket.workaroundApproved) {
          for (const rp of ticket.requiredParts) {
            const consumedQty = consumeReservedOrAvailable(
              this.management,
              rp.partId,
              rp.qty,
              mech.name,
              ticket.targetCode,
              this.clock.elapsedMin,
              false,
              mech.id
            );
            if (consumedQty > 0) {
              ticket.partsConsumed.push({ partId: rp.partId, qty: consumedQty });
            }
          }
        }
      }

      if (ticket.isFakingWork) {
        ticket.stage = 'repairing';
        ticket.stageElapsedMin = 0;
        ticket.stageDurationMin = 10;
        ticket.repairStepIndex = 0;
        mech.mechanicTargetX = targetCoords.x;
        mech.mechanicTargetY = targetCoords.y;
        mech.mechanicActionLabel = `Atendendo ${ticket.targetCode}`;
        ticket.visibleAction = 'Limpando proteção externa sem desmontar conjunto';
        return;
      }

      const reqSpec = resolveFaultRequirements({
        fault: ticket.diagnosedFault ?? ticket.trueFault,
        targetKind: ticket.targetKind,
        modelId: ticket.machineId ? this.machines[ticket.machineId].modelId : undefined,
        modelTier: ticket.machineId ? this.machines[ticket.machineId].modelTier : undefined,
      });
      ticket.stage = 'repairing';
      ticket.stageElapsedMin = 0;
      ticket.stageDurationMin = Math.max(4, reqSpec.baseRepairDurationMin / profile.speedFactor);
      ticket.repairStepIndex = 0;
      mech.mechanicTargetX = targetCoords.x;
      mech.mechanicTargetY = targetCoords.y;
      ticket.visibleAction = ticket.repairSteps[0] ?? 'Executando reparo técnico';
      mech.mechanicActionLabel = `${ticket.targetCode}: ${ticket.visibleAction}`;
      return;
    }

    if (ticket.stage === 'awaiting_parts' || ticket.stage === 'awaiting_qualification') {
      const storekeeperActive = hasStorekeeperOnDuty(this.management, absNow);
      const pickupPoint = storekeeperActive
        ? WAREHOUSE_ZONE_COORDS.picking_counter
        : PARTS_BENCH_COORDS;
      mech.mechanicTargetX = pickupPoint.x;
      mech.mechanicTargetY = pickupPoint.y;
      syncWarehouseMirrors(this.management);
      if (ticket.stage === 'awaiting_parts' && hasRequiredParts(this.management.spareParts, ticket.requiredParts).ok) {
        const wh = ensureWarehouseState(this.management);
        for (const r of wh.requests) {
          if (r.ticketId === ticket.id && r.status === 'backordered') {
            r.status = 'queued';
            r.errorNote = null;
          }
        }
        ticket.stage = 'fetching_parts';
        ticket.stageElapsedMin = 0;
        ticket.stageDurationMin = 1.2;
        ticket.visibleAction = storekeeperActive
          ? 'Peça recebida — solicitando separação ao almoxarife'
          : 'Peça reposta — separando componente';
      } else if (
        ticket.stage === 'awaiting_qualification' &&
        isMechanicCapableForTicket(mech, ticket, this.management.ownedSpecialTools).ok
      ) {
        ticket.stage = 'fetching_parts';
        ticket.stageElapsedMin = 0;
        ticket.stageDurationMin = 1.2;
        ticket.visibleAction = 'Habilitação/ferramenta liberada — retomando';
      }
      return;
    }

    if (ticket.stage === 'repairing') {
      mech.mechanicTargetX = targetCoords.x;
      mech.mechanicTargetY = targetCoords.y;
      if (Math.hypot(targetCoords.x - curX, targetCoords.y - curY) > 0.65) {
        mech.mechanicActionLabel = `Retornando para ${ticket.targetCode}`;
        return;
      }
      this.setTargetMachineStatusForTicket(ticket, 'MAINTENANCE');

      if (ticket.isFakingWork) {
        ticket.fakingMinutesAccum += dt;
        if (ticket.fakingMinutesAccum < 3.5) {
          ticket.visibleAction = 'Limpando proteção externa sem desmontar conjunto';
        } else if (ticket.fakingMinutesAccum < 7.0) {
          ticket.visibleAction = 'Parado atrás do painel mexendo no celular';
        } else {
          ticket.visibleAction = 'Dando aperto superficial — "já está quase pronto"';
        }
        mech.mechanicActionLabel = ticket.visibleAction;
        if (ticket.fakingMinutesAccum >= 10.5) {
          ticket.fakeCompleted = true;
          ticket.stage = 'released';
          ticket.completedAtMin = absNow;
          ticket.visibleAction = 'Equipamento liberado sem troca de peças';
          ticket.notes.push(`${mech.name} deu baixa no chamado sem aplicar peças.`);
          this.setTargetMachineStatusForTicket(ticket, 'RUNNING');
          this.finalizeTicketLog(ticket, mech, mech.name, 'fake_completed', absNow, false);
          this.releaseMechanicFromTicket(mech);
          this.mechanicRelapseQueue.push({
            targetKind: ticket.targetKind,
            machineId: ticket.machineId,
            auxMachineId: ticket.auxMachineId,
            fault: ticket.trueFault,
            triggerAtMin: absNow + 9,
            ticketId: ticket.id,
          });
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'management',
            machineId: ticket.machineId,
            title: `${ticket.targetCode} liberada por ${mech.name}`,
            description: `Chamado ${ticket.id} encerrado rapidamente sem consumo de peças do estoque.`,
          });
          this.notifyQAAfterMaintenanceRelease(ticket.machineId, mech.name, absNow);
        }
        return;
      }

      ticket.stageElapsedMin += dt;
      const ratio = Math.min(1, ticket.stageElapsedMin / Math.max(1, ticket.stageDurationMin));
      const steps = ticket.repairSteps.length > 0 ? ticket.repairSteps : ['Executando reparo técnico'];
      const stepIdx = Math.min(steps.length - 1, Math.floor(ratio * steps.length));
      ticket.repairStepIndex = stepIdx;
      ticket.visibleAction = steps[stepIdx];
      mech.mechanicActionLabel = `${ticket.targetCode}: ${ticket.visibleAction}`;

      if (ticket.stageElapsedMin >= ticket.stageDurationMin) {
        ticket.stage = 'testing';
        ticket.stageElapsedMin = 0;
        ticket.stageDurationMin = 3.0;
        ticket.visibleAction = 'Testando equipamento em carga';
        mech.mechanicActionLabel = `Testando ${ticket.targetCode}`;
      }
      return;
    }

    if (ticket.stage === 'testing') {
      mech.mechanicTargetX = targetCoords.x;
      mech.mechanicTargetY = targetCoords.y;
      mech.mechanicActionLabel = `Testando ${ticket.targetCode}`;
      ticket.visibleAction = 'Testando equipamento em carga';
      ticket.stageElapsedMin += dt;
      if (ticket.stageElapsedMin < ticket.stageDurationMin) return;

      if (ticket.wrongDiagnosis && !ticket.workaroundApproved) {
        const catchChance = 0.55 + profile.roundDetectionSkill * 0.25;
        const roll = ((Math.floor(absNow * 23) + mech.skill) % 100) / 100;
        if (roll < catchChance) {
          ticket.wrongDiagnosis = false;
          ticket.isRework = true;
          ticket.diagnosedFault = ticket.trueFault;
          const trueReq = resolveFaultRequirements({
            fault: ticket.trueFault,
            targetKind: ticket.targetKind,
            modelId: ticket.machineId ? this.machines[ticket.machineId].modelId : undefined,
            modelTier: ticket.machineId ? this.machines[ticket.machineId].modelTier : undefined,
          });
          ticket.requiredParts = trueReq.parts;
          ticket.requiredToolId = trueReq.requiredToolId;
          ticket.requiredCertification = trueReq.requiredCertification;
          ticket.repairSteps = trueReq.repairSteps;
          ticket.stage = 'fetching_parts';
          ticket.stageElapsedMin = 0;
          ticket.stageDurationMin = 1.5;
          ticket.visibleAction = 'Defeito persistiu no teste — trocando peça correta';
          ticket.notes.push('Falha persistiu durante o teste em carga; diagnóstico corrigido para retrabalho.');
          mech.mechanicTargetX = PARTS_BENCH_COORDS.x;
          mech.mechanicTargetY = PARTS_BENCH_COORDS.y;
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'clue',
            machineId: ticket.machineId,
            title: `Teste reprovou · ${ticket.targetCode}`,
            description: `${mech.name} notou que a falha não cedeu após a troca inicial e voltou ao almoxarifado.`,
          });
          return;
        }

        // Erro passou despercebido no teste — libera e provoca recaída em seguida
        ticket.stage = 'released';
        ticket.completedAtMin = absNow;
        ticket.visibleAction = 'Liberado após teste inconclusivo';
        this.setTargetMachineStatusForTicket(ticket, 'RUNNING');
        this.finalizeTicketLog(ticket, mech, mech.name, 'wrong_diagnosis', absNow, true);
        this.releaseMechanicFromTicket(mech);
        this.mechanicRelapseQueue.push({
          targetKind: ticket.targetKind,
          machineId: ticket.machineId,
          auxMachineId: ticket.auxMachineId,
          fault: ticket.trueFault,
          triggerAtMin: absNow + 12,
          ticketId: ticket.id,
        });
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'clue',
          machineId: ticket.machineId,
          title: `${ticket.targetCode} liberada com ressalvas`,
          description: `${mech.name} trocou componente incorreto (${getFaultDisplayName(ticket.diagnosedFault)}); o defeito real pode retornar.`,
        });
        this.notifyQAAfterMaintenanceRelease(ticket.machineId, mech.name, absNow);
        return;
      }

      this.applyRealRepairOutcome(ticket, mech, mech.name, absNow, ticket.workaroundApproved);
      ticket.stage = 'released';
      ticket.completedAtMin = absNow;
      ticket.visibleAction = ticket.workaroundApproved
        ? 'Liberado provisoriamente (aguardando peça definitiva)'
        : 'Reparo validado e máquina liberada';
      this.finalizeTicketLog(
        ticket,
        mech,
        mech.name,
        ticket.workaroundApproved ? 'workaround' : 'repaired',
        absNow,
        ticket.isRework
      );
      this.notifyQAAfterMaintenanceRelease(ticket.machineId, mech.name, absNow);
      if (ticket.workaroundApproved) {
        this.mechanicRelapseQueue.push({
          targetKind: ticket.targetKind,
          machineId: ticket.machineId,
          auxMachineId: ticket.auxMachineId,
          fault: ticket.trueFault,
          triggerAtMin: absNow + 75,
          ticketId: ticket.id,
        });
      }
      this.releaseMechanicFromTicket(mech);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        machineId: ticket.machineId,
        title: `Manutenção concluída · ${ticket.targetCode}`,
        description: `${mech.name} concluiu ${ticket.id} (${getFaultDisplayName(ticket.trueFault)}).`,
      });
    }
  }

  private stepSupervisorMaintenanceAudit(absNow: number): void {
    if (absNow - this.lastSupervisorAuditAtMin < 4) return;
    this.lastSupervisorAuditAtMin = absNow;
    const supervision = evaluateTeamSupervision(
      this.management.employees,
      this.management.activeShift,
      absNow
    );
    if (
      !supervision.hasSupervisor ||
      !supervision.leadSupervisor ||
      (supervision.leadSupervisor.breakBehavior ?? 'working') !== 'working' ||
      supervision.issuePerceptionScore < 0.45
    ) {
      return;
    }

    const activeSupervisors = this.management.employees.filter(
      (e) =>
        e.active &&
        e.role === 'supervisor' &&
        e.shift === this.management.activeShift &&
        isEmployeeAvailableForDuty(e) &&
        (e.breakBehavior ?? 'working') === 'working'
    );
    const isSupervisorNear = (tx: number, ty: number, radius = 4.2): boolean =>
      activeSupervisors.some((sup) => {
        const sx = sup.worldX ?? 5.2;
        const sy = sup.worldY ?? 5.35;
        return Math.hypot(sx - tx, sy - ty) <= radius;
      });

    for (const ticket of this.management.maintenanceTickets) {
      if (
        ticket.isFakingWork &&
        ticket.fakingMinutesAccum >= supervision.maintenanceAuditThresholdMin &&
        !ticket.supervisorChecked &&
        ticket.assignedMechanicId
      ) {
        const coords = ticket.machineId ? getStationCoords(ticket.machineId) : PARTS_BENCH_COORDS;
        if (isSupervisorNear(coords.x, coords.y, 4.2)) {
          this.verifyMechanicService(ticket.assignedMechanicId);
          return;
        }
      }
    }

    const suspiciousLog = [...this.management.maintenanceLogs]
      .reverse()
      .find(
        (l) =>
          l.outcome === 'fake_completed' &&
          !l.reworkTriggered &&
          absNow - l.completedAtMin <= 28 &&
          absNow - l.completedAtMin >= 3
      );
    if (suspiciousLog) {
      const targetCoords = suspiciousLog.machineId
        ? getStationCoords(suspiciousLog.machineId)
        : PARTS_BENCH_COORDS;
      if (isSupervisorNear(targetCoords.x, targetCoords.y, 4.2)) {
        this.verifyMechanicService(suspiciousLog.responsibleEmployeeId ?? suspiciousLog.ticketId);
      }
    }
  }

  private stepMaintenanceSystem(dt: number): void {
    const absNow = this.getAbsoluteNowMin();

    // 1. Recaídas de reparo falso, errado ou provisório
    if (this.mechanicRelapseQueue.length > 0) {
      const remaining: typeof this.mechanicRelapseQueue = [];
      for (const entry of this.mechanicRelapseQueue) {
        if (absNow >= entry.triggerAtMin) {
          if (entry.machineId) {
            const m = this.machines[entry.machineId];
            if (entry.fault === 'press_misalignment') {
              this.incident.misalignment = Math.max(this.incident.misalignment, 36);
              this.incident.rootCauseFixed = false;
            } else if (entry.fault === 'assembly_air_leak') {
              this.factoryIssues.assemblyLeak = Math.max(this.factoryIssues.assemblyLeak, 44);
              this.factoryIssues.assemblyLeakFixed = false;
            } else if (entry.fault === 'packaging_bearing') {
              this.factoryIssues.packagingBearingWear = Math.max(this.factoryIssues.packagingBearingWear, 46);
              this.factoryIssues.packagingBearingFixed = false;
            } else {
              m.spontaneousFault = {
                kind:
                  entry.fault === 'bearing_knock' ||
                  entry.fault === 'pressure_surge' ||
                  entry.fault === 'sensor_drift' ||
                  entry.fault === 'belt_slip'
                    ? entry.fault
                    : 'bearing_knock',
                severity: 0.52,
                occurredAtMin: this.clock.elapsedMin,
                discoveredByPlayer: false,
              };
            }
            this.emitTimelineEvent({
              timeMin: this.clock.elapsedMin,
              category: 'clue',
              machineId: entry.machineId,
              title: `Falha retornou em ${m.code}`,
              description: `O sintoma voltou pouco tempo após o atendimento ${entry.ticketId}.`,
            });
          } else if (entry.auxMachineId) {
            const aux = this.management.installedAuxMachines.find((a) => a.id === entry.auxMachineId);
            if (aux) {
              aux.faultKind = 'bearing_knock';
            }
          }
        } else {
          remaining.push(entry);
        }
      }
      this.mechanicRelapseQueue = remaining;
    }

    // 2. Assistência terceirizada em andamento
    for (const ticket of this.management.maintenanceTickets) {
      if (ticket.stage === 'outsourced_pending') {
        this.setTargetMachineStatusForTicket(ticket, 'MAINTENANCE');
        ticket.outsourcedRemainingMin = Math.max(0, ticket.outsourcedRemainingMin - dt);
        if (ticket.outsourcedRemainingMin <= 0) {
          this.applyRealRepairOutcome(ticket, null, 'Equipe terceirizada', absNow, false);
          ticket.stage = 'released';
          ticket.completedAtMin = absNow;
          ticket.visibleAction = 'Serviço terceirizado concluído';
          this.finalizeTicketLog(ticket, null, 'Equipe terceirizada', 'outsourced', absNow, ticket.isRework);
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'management',
            machineId: ticket.machineId,
            title: `Terceirizada concluiu · ${ticket.targetCode}`,
            description: `Equipamento liberado pela assistência especializada (${ticket.id}).`,
          });
          this.notifyQAAfterMaintenanceRelease(ticket.machineId, 'Equipe terceirizada', absNow);
        }
      }
    }

    // 3. Chamados automáticos e rondas (apenas quando houver mecânico ativo)
    if (Math.floor((absNow - dt) / 4) !== Math.floor(absNow / 4)) {
      this.stepAutoMaintenanceCalls(absNow);
    }

    // 4. Fila de prioridades e despacho
    this.dispatchMechanics();

    // 5. Avanço dos atendimentos em curso
    for (const mech of this.management.employees) {
      if (!mech.active || mech.role !== 'mechanic' || mech.shift !== this.management.activeShift || !mech.activeTicketId) {
        continue;
      }
      const ticket = this.management.maintenanceTickets.find((t) => t.id === mech.activeTicketId);
      if (!ticket || ticket.stage === 'released' || ticket.stage === 'aborted_false_alarm') {
        this.releaseMechanicFromTicket(mech);
        continue;
      }
      this.advanceActiveMechanicTicket(mech, ticket, dt, absNow);
    }

    // 6. Auditoria automática por supervisor atento
    this.stepSupervisorMaintenanceAudit(absNow);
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
      if (assignedEmp.competencies) {
        assignedEmp.competencies.operation = clampCompetency(assignedEmp.competencies.operation + 4);
        assignedEmp.competencies.technical_knowledge = clampCompetency(
          assignedEmp.competencies.technical_knowledge + 4
        );
        assignedEmp.competencies.safety = clampCompetency(assignedEmp.competencies.safety + 2);
        syncLegacySkillFields(assignedEmp);
      } else {
        assignedEmp.skill = Math.min(100, assignedEmp.skill + 3);
        assignedEmp.knowledge = Math.min(100, assignedEmp.knowledge + 2);
      }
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
    preferredPlacement?: {
      hallId: string;
      gridX: number;
      gridY: number;
      orientationDeg?: MachineOrientation;
    }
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

  public rotateAuxMachine(auxId: string, deltaDeg: 90 | -90 = 90): MachineOrientation | null {
    return rotateManagementAuxMachine(this.management, auxId, deltaDeg);
  }

  public assignEmployeeToAuxMachine(auxId: string, employeeId: string | null): boolean {
    return assignManagementEmployeeAux(this.management, auxId, employeeId);
  }

  /** Retorna todas as instâncias físicas de máquinas (iniciais + dinâmicas) em modelo unificado. */
  public getAllMachineInstances(): UnifiedMachineInstance[] {
    const mainList: UnifiedMachineInstance[] = (Object.values(this.machines) as MachineState[]).map((m) => ({
      id: m.id,
      kind: 'main',
      machineType: m.machineType ?? m.id,
      code: m.code,
      name: m.name,
      lineId: m.lineId ?? 'LINE-1',
      position: m.position ?? { x: m.id === 'press' ? 2.8 : m.id === 'assembly' ? 7.2 : 7.85, y: m.id === 'packaging' ? 7.3 : 3.0 },
      orientationDeg: m.orientationDeg ?? (m.id === 'packaging' ? 90 : 0),
      capacity: m.capacity ?? 20,
      localInputStock: m.localInputStock ?? 0,
      localOutputStock: m.localOutputStock ?? 0,
      status: m.status,
      wear: m.wear,
      condition: m.conservation,
      totalProcessed: m.totalProcessed,
      defectsGenerated: m.defectsGenerated,
      assignedEmployeeId: m.assignedEmployeeId,
    }));

    const auxList: UnifiedMachineInstance[] = this.management.installedAuxMachines.map((aux) => {
      const rect = getMachineWorldRect(aux.wingIndex, aux.gridX, aux.gridY, aux.footprintW, aux.footprintH);
      return {
        id: aux.id,
        kind: 'aux',
        machineType: aux.machineType ?? aux.type,
        code: aux.code,
        name: aux.name,
        lineId: aux.lineId ?? `LINE-P${aux.wingIndex + 1}-${aux.gridY + 1}`,
        position: aux.position ?? { x: rect.x + rect.w * 0.5, y: rect.y + rect.d * 0.5 },
        orientationDeg: aux.orientationDeg ?? (aux.gridY === 0 ? 0 : 180),
        capacity: aux.capacity ?? aux.footprintW * aux.footprintH * 8,
        localInputStock: aux.localInputStock ?? 0,
        localOutputStock: aux.localOutputStock ?? 0,
        status: aux.status,
        wear: aux.wear,
        condition: aux.condition,
        totalProcessed: aux.totalProcessed,
        defectsGenerated: aux.defectsGenerated,
        assignedEmployeeId: aux.assignedEmployeeId ?? null,
      };
    });

    return [...mainList, ...auxList];
  }

  public maintainAuxMachine(auxId: string): boolean {
    const unit = this.management.installedAuxMachines.find((m) => m.id === auxId);
    if (!unit) return false;
    const hasMechanic = this.getActiveMechanicsInShift().length > 0;
    if (hasMechanic) {
      const ticket = this.createMaintenanceCall({
        auxMachineId: auxId,
        source: 'player',
        callerName: 'Gerência',
        priority: unit.faultKind ? 'corrective' : 'preventive',
        stopMachine: true,
      });
      return ticket !== null;
    }
    const ok = startManagementAuxMaintenance(this.management, auxId, this.clock.elapsedMin);
    if (ok) {
      this.management.maintenanceLogs.push({
        id: `MLOG-${this.management.maintenanceLogs.length + 1}`,
        ticketId: `EXT-AUX-${unit.code}`,
        targetCode: unit.code,
        targetName: unit.name,
        auxMachineId: unit.id,
        source: 'player',
        callerName: 'Gerência',
        responsibleName: 'Atendimento técnico externo',
        diagnosisLabel: unit.faultKind ? getFaultDisplayName(unit.faultKind) : 'Revisão preventiva programada',
        diagnosisAccurate: true,
        isFalseAlarm: false,
        workaroundUsed: false,
        partsUsed: [],
        startedAtMin: this.getAbsoluteNowMin(),
        completedAtMin: this.getAbsoluteNowMin() + unit.downtimeRemainingMin,
        durationMin: Math.round(unit.downtimeRemainingMin),
        outcome: 'outsourced',
        reworkTriggered: false,
      });
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'player_intervention',
        title: `Manutenção iniciada: ${unit.name}`,
        description: `Célula em revisão preventiva (${Math.ceil(unit.downtimeRemainingMin)} min).`,
      });
    }
    return ok;
  }

  public buySparePart(partId: SparePartId): boolean {
    const waitingTicket = this.management.maintenanceTickets.find(
      (t) =>
        t.stage === 'awaiting_parts' &&
        t.requiredParts.some((rp) => rp.partId === partId)
    );
    const ok = buyManagementSparePart(
      this.management,
      partId,
      this.clock.elapsedMin,
      waitingTicket?.id
    );
    if (ok) {
      const def = getSparePartDefinition(partId);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Pedido de peça enviado: ${def.shortName} (×${def.packQty})`,
        description: `Compra em trânsito para o almoxarifado; entrará em estoque após recebimento e conferência.`,
      });
    }
    return ok;
  }

  public buyWarehouseSupply(itemId: WarehouseItemId, packCount = 1): boolean {
    const ok = buyManagementWarehouseSupply(
      this.management,
      itemId,
      packCount,
      this.clock.elapsedMin
    );
    if (ok) {
      const def = getWarehouseItemDef(itemId);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Compra para almoxarifado: ${def.shortName} (×${def.packQty * Math.max(1, Math.round(packCount))})`,
        description: `Material em trânsito; passará por recebimento e conferência física antes da liberação.`,
      });
    }
    return ok;
  }

  public requestWarehouseInventoryAudit(): WarehouseRequest | null {
    const req = schedulePhysicalInventoryAudit(
      this.management,
      'Gerência',
      this.clock.elapsedMin
    );
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      title: 'Inventário físico solicitado',
      description: 'Pedido de conferência física adicionado à fila do almoxarifado.',
    });
    return req;
  }

  public resolveWarehouseAlert(
    alertId: string,
    action: 'order_replacement' | 'reconcile_ledger' | 'quarantine_damaged' | 'acknowledge'
  ): boolean {
    return resolveWarehouseAlert(
      this.management,
      alertId,
      action,
      this.clock.elapsedMin
    );
  }

  public reprioritizeWarehouseRequest(
    requestId: string,
    priority: WarehouseRequestPriority = 1
  ): boolean {
    return reprioritizeWarehouseRequest(this.management, requestId, priority);
  }

  public buySpecialTool(toolId: SpecialToolId): boolean {
    const ok = buyManagementSpecialTool(this.management, toolId, this.clock.elapsedMin);
    if (ok) {
      const def = getSpecialToolDefinition(toolId);
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        title: `Ferramenta adquirida: ${def.name}`,
        description: 'Disponível na bancada da oficina para diagnósticos e reparos avançados.',
      });
      for (const ticket of this.management.maintenanceTickets) {
        if (ticket.stage === 'awaiting_qualification' && ticket.assignedMechanicId) {
          const mech = this.management.employees.find((e) => e.id === ticket.assignedMechanicId);
          if (mech && isMechanicCapableForTicket(mech, ticket, this.management.ownedSpecialTools).ok) {
            ticket.stage = 'fetching_parts';
            ticket.stageElapsedMin = 0;
            ticket.stageDurationMin = 1.5;
            ticket.visibleAction = 'Ferramenta disponível — retomando preparação';
          }
        }
      }
    }
    return ok;
  }

  public createMaintenanceCall(params: {
    machineId?: MachineId;
    auxMachineId?: string;
    source?: MaintenanceCallSource;
    callerEmployeeId?: string;
    callerName?: string;
    priority?: MaintenancePriority;
    stopMachine?: boolean;
    forceFalseAlarm?: boolean;
    faultOverride?: MaintenanceFaultCategory;
    reworkOfTicketId?: string;
  }): MaintenanceTicket | null {
    if (this.clock.isFinished) return null;
    const source = params.source ?? 'player';
    const isAux = Boolean(params.auxMachineId);
    const aux = isAux
      ? this.management.installedAuxMachines.find((a) => a.id === params.auxMachineId)
      : undefined;
    const machine = !isAux && params.machineId ? this.machines[params.machineId] : undefined;
    if (!aux && !machine) return null;

    const targetKey = aux ? `aux:${aux.id}` : `main:${machine!.id}`;
    const existing = this.management.maintenanceTickets.find(
      (t) =>
        (aux ? t.auxMachineId === aux.id : t.machineId === machine!.id) &&
        t.stage !== 'released' &&
        t.stage !== 'aborted_false_alarm'
    );
    if (existing) {
      const reqPrio = params.priority ?? 'corrective';
      if (priorityWeight(reqPrio) > priorityWeight(existing.priority)) {
        existing.priority = reqPrio;
        if (params.stopMachine) {
          existing.isMachineStopped = true;
          if (machine) machine.status = 'MAINTENANCE';
          if (aux) aux.status = 'MAINTENANCE';
        }
        this.dispatchMechanics();
      }
      return existing;
    }

    const detectedFault =
      params.faultOverride ??
      (machine
        ? detectMachineRealFault(
            machine,
            this.incident.misalignment,
            this.factoryIssues.assemblyLeak,
            this.factoryIssues.packagingBearingWear
          )
        : detectAuxMachineRealFault(aux!));

    const callerEmp = params.callerEmployeeId
      ? this.management.employees.find((e) => e.id === params.callerEmployeeId)
      : machine
        ? this.getAssignedEmployeeForMachine(machine.id)
        : null;
    const callerName = params.callerName ?? callerEmp?.name ?? getCallSourceLabel(source);
    const alarmEval = evaluateCallFalseAlarm({
      source,
      callerEmployee: callerEmp,
      hasRealIssue: Boolean(detectedFault) && !params.forceFalseAlarm,
      seed: Math.floor(this.getAbsoluteNowMin() * 7) + this.management.nextTicketSeq * 13,
    });

    const trueFault: MaintenanceFaultCategory = alarmEval.isFalseAlarm
      ? 'false_alarm'
      : detectedFault ?? 'preventive_wear';
    const reqSpec = resolveFaultRequirements({
      fault: trueFault === 'false_alarm' ? 'preventive_wear' : trueFault,
      targetKind: aux ? 'aux' : 'main',
      modelId: machine?.modelId,
      modelTier: machine?.modelTier,
      auxType: aux?.type,
    });

    const priority: MaintenancePriority =
      params.priority ??
      (params.stopMachine || machine?.spontaneousFault || aux?.faultKind
        ? 'emergency'
        : trueFault === 'preventive_wear'
          ? 'preventive'
          : 'corrective');

    const absNow = this.getAbsoluteNowMin();
    const ticket: MaintenanceTicket = {
      id: `CHM-${String(this.management.nextTicketSeq++).padStart(3, '0')}`,
      targetKind: aux ? 'aux' : 'main',
      machineId: machine?.id,
      auxMachineId: aux?.id,
      targetCode: aux ? aux.code : machine!.code,
      targetName: aux ? aux.name : machine!.name,
      source,
      callerEmployeeId: callerEmp?.id,
      callerName,
      priority,
      isMachineStopped: Boolean(params.stopMachine || priority === 'emergency'),
      isFalseAlarm: alarmEval.isFalseAlarm,
      falseAlarmReason: alarmEval.reason,
      trueFault,
      wrongDiagnosis: false,
      isRework: Boolean(params.reworkOfTicketId),
      reworkOfTicketId: params.reworkOfTicketId,
      assignedMechanicId: null,
      stage: 'queued',
      visibleAction: 'Chamado aberto — aguardando mecânico',
      stageElapsedMin: 0,
      stageDurationMin: 0,
      repairSteps: reqSpec.repairSteps,
      repairStepIndex: 0,
      requiredParts: reqSpec.parts,
      partsConsumed: [],
      requiredToolId: reqSpec.requiredToolId,
      requiredCertification: reqSpec.requiredCertification,
      workaroundAvailable: reqSpec.workaroundAvailable,
      workaroundApproved: false,
      isFakingWork: false,
      fakingMinutesAccum: 0,
      fakeCompleted: false,
      supervisorChecked: false,
      supervisorFlagged: false,
      createdAtMin: absNow,
      startedAtMin: null,
      completedAtMin: null,
      outsourcedRemainingMin: 0,
      notes: [
        `Chamado aberto via ${getCallSourceLabel(source)} (${callerName}) às ${formatShiftTime(this.clock.elapsedMin)}.`,
      ],
    };

    if (ticket.isMachineStopped) {
      if (machine && machine.installRemainingMin <= 0) machine.status = 'MAINTENANCE';
      if (aux && aux.installRemainingMin <= 0) aux.status = 'MAINTENANCE';
    }

    this.management.maintenanceTickets.push(ticket);
    this.lastAutoCallAtByTarget[targetKey] = absNow;
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'management',
      machineId: machine?.id,
      title: `Chamado ${ticket.id} · ${ticket.targetCode} (${
        priority === 'emergency' ? 'Emergência' : priority === 'corrective' ? 'Corretivo' : 'Preventivo'
      })`,
      description: `Origem: ${getCallSourceLabel(source)} (${callerName}). Aguardando atendimento técnico.`,
    });

    this.dispatchMechanics();
    return ticket;
  }

  public assignTicketToMechanic(ticketId: string, mechanicId: string | null): boolean {
    const ticket = this.management.maintenanceTickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.stage === 'released' || ticket.stage === 'aborted_false_alarm' || ticket.stage === 'outsourced_pending') {
      return false;
    }

    // Libera mecânico anterior deste chamado
    if (ticket.assignedMechanicId && ticket.assignedMechanicId !== mechanicId) {
      const prev = this.management.employees.find((e) => e.id === ticket.assignedMechanicId);
      if (prev && prev.activeTicketId === ticket.id) {
        prev.activeTicketId = null;
        prev.mechanicActionLabel = null;
      }
    }

    if (mechanicId === null) {
      ticket.assignedMechanicId = null;
      ticket.stage = 'queued';
      ticket.visibleAction = 'Chamado recolocado na fila';
      return true;
    }

    const mech = this.management.employees.find(
      (e) => e.id === mechanicId && e.active && e.role === 'mechanic' && !e.onDayOff
    );
    if (!mech) return false;

    if (mech.activeTicketId && mech.activeTicketId !== ticket.id) {
      const prevTicket = this.management.maintenanceTickets.find((t) => t.id === mech.activeTicketId);
      if (prevTicket && prevTicket.stage !== 'released' && prevTicket.stage !== 'aborted_false_alarm') {
        prevTicket.assignedMechanicId = null;
        prevTicket.stage = 'queued';
        prevTicket.visibleAction = 'Reenfileirado após redirecionamento';
      }
    }

    this.assignTicketNow(mech, ticket);
    return true;
  }

  public reprioritizeTicket(ticketId: string, priority: MaintenancePriority): boolean {
    const ticket = this.management.maintenanceTickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.stage === 'released' || ticket.stage === 'aborted_false_alarm') return false;
    ticket.priority = priority;
    if (priority === 'emergency') {
      ticket.isMachineStopped = true;
      if (ticket.machineId) this.machines[ticket.machineId].status = 'MAINTENANCE';
      if (ticket.auxMachineId) {
        const aux = this.management.installedAuxMachines.find((a) => a.id === ticket.auxMachineId);
        if (aux) aux.status = 'MAINTENANCE';
      }
    }
    this.dispatchMechanics();
    return true;
  }

  private releaseReservedPartsForTicket(ticketId: string, reasonLabel: string): void {
    const wh = ensureWarehouseState(this.management);
    for (const req of wh.requests) {
      if (req.ticketId !== ticketId) continue;
      if ((req.status === 'ready_for_pickup' || req.status === 'separating') && wh.items[req.itemId]) {
        const qtyToReturn =
          req.deliveredQuantity > 0
            ? req.deliveredQuantity
            : Math.min(req.quantity, wh.items[req.itemId].reserved);
        if (qtyToReturn > 0) {
          returnWarehouseItems(
            this.management,
            req.itemId,
            qtyToReturn,
            'Sistema / Manutenção',
            reasonLabel,
            this.clock.elapsedMin,
            true
          );
        }
      }
      if (req.status !== 'delivered' && req.status !== 'cancelled') {
        req.status = 'cancelled';
        req.completedAtMin = this.getAbsoluteNowMin();
      }
    }
  }

  public approveTemporaryWorkaround(ticketId: string): boolean {
    const ticket = this.management.maintenanceTickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.stage !== 'awaiting_parts' || !ticket.workaroundAvailable) return false;
    this.releaseReservedPartsForTicket(ticket.id, ticket.targetCode);
    ticket.workaroundApproved = true;
    ticket.stage = 'repairing';
    ticket.stageElapsedMin = 0;
    ticket.stageDurationMin = 7;
    ticket.repairSteps = [
      'Aplicando medida alternativa provisória',
      'Reforçando fixação e regulagem temporária',
    ];
    ticket.repairStepIndex = 0;
    ticket.visibleAction = ticket.repairSteps[0];
    ticket.notes.push('Gerência autorizou solução provisória por falta de peça no estoque.');
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_intervention',
      machineId: ticket.machineId,
      title: `Medida alternativa autorizada · ${ticket.targetCode}`,
      description: 'O mecânico executará um reparo provisório até a reposição da peça correta.',
    });
    return true;
  }

  public dispatchOutsourcedMaintenance(ticketId: string): boolean {
    const ticket = this.management.maintenanceTickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.stage === 'released' || ticket.stage === 'aborted_false_alarm' || ticket.stage === 'outsourced_pending') {
      return false;
    }
    const isComplex = Boolean(ticket.requiredToolId || ticket.requiredCertification || ticket.targetKind === 'aux');
    const cost = isComplex ? 1150 : 650;
    if (this.management.cash < cost) return false;

    postAccounting(
      this.management,
      'maintenance',
      `Assistência técnica terceirizada · ${ticket.targetCode}`,
      -cost,
      this.clock.elapsedMin
    );

    if (ticket.assignedMechanicId) {
      const mech = this.management.employees.find((e) => e.id === ticket.assignedMechanicId);
      if (mech && mech.activeTicketId === ticket.id) {
        mech.activeTicketId = null;
        mech.mechanicActionLabel = null;
      }
      ticket.assignedMechanicId = null;
    }

    this.releaseReservedPartsForTicket(ticket.id, ticket.targetCode);
    ticket.stage = 'outsourced_pending';
    ticket.isMachineStopped = true;
    ticket.isFakingWork = false;
    ticket.wrongDiagnosis = false;
    ticket.outsourcedRemainingMin = 16;
    ticket.visibleAction = 'Equipe terceirizada atuando no equipamento';
    if (ticket.machineId) this.machines[ticket.machineId].status = 'MAINTENANCE';
    if (ticket.auxMachineId) {
      const aux = this.management.installedAuxMachines.find((a) => a.id === ticket.auxMachineId);
      if (aux) aux.status = 'MAINTENANCE';
    }
    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_intervention',
      machineId: ticket.machineId,
      title: `Terceirizada acionada · ${ticket.targetCode}`,
      description: `Custo de R$ ${cost.toLocaleString('pt-BR')}. Serviço especializado concluirá o reparo sem exigir ferramenta interna.`,
    });
    return true;
  }

  public verifyMechanicService(mechanicOrTicketId: string): {
    verified: boolean;
    caughtFaking: boolean;
    message: string;
  } {
    const absNow = this.getAbsoluteNowMin();
    const mechanic = this.management.employees.find(
      (e) => e.id === mechanicOrTicketId && e.active && e.role === 'mechanic'
    );
    const ticket = mechanic?.activeTicketId
      ? this.management.maintenanceTickets.find((t) => t.id === mechanic.activeTicketId)
      : this.management.maintenanceTickets.find(
          (t) =>
            t.id === mechanicOrTicketId ||
            (t.assignedMechanicId === mechanicOrTicketId && t.fakeCompleted && !t.supervisorChecked)
        );
    const recentFakeLog = !ticket && mechanic
      ? [...this.management.maintenanceLogs]
          .reverse()
          .find((l) => l.responsibleEmployeeId === mechanic.id && l.outcome === 'fake_completed' && absNow - l.completedAtMin <= 65)
      : undefined;
    const targetMech =
      mechanic ??
      (ticket?.assignedMechanicId
        ? this.management.employees.find((e) => e.id === ticket.assignedMechanicId)
        : undefined);

    if (!targetMech && !ticket) {
      return { verified: false, caughtFaking: false, message: 'Nenhum serviço ativo encontrado para verificação.' };
    }

    const supervisors = this.management.employees.filter(
      (e) =>
        e.active &&
        e.shift === this.management.activeShift &&
        e.role === 'supervisor' &&
        !e.onDayOff &&
        (e.breakBehavior ?? 'working') === 'working'
    );
    const inspectorName = supervisors[0]?.name ? `Supervisor ${supervisors[0].name}` : 'Gerência';
    if (!supervisors.length) {
      this.advanceByGameMinutes(2);
    }

    if (ticket && (ticket.isFakingWork || ticket.fakeCompleted)) {
      ticket.supervisorChecked = true;
      ticket.supervisorFlagged = true;
      ticket.isFakingWork = false;
      ticket.fakeCompleted = false;
      ticket.fakingMinutesAccum = 0;
      if (targetMech) {
        warnManagementEmployee(
          this.management,
          targetMech.id,
          this.clock.elapsedMin,
          `Simulação de serviço detectada na ${ticket.targetCode}`
        );
        targetMech.lastDialogue = '"Foi mal, chefe... vou abrir o conjunto direito e fazer a troca completa agora."';
        targetMech.activeBubble = {
          text: 'Vou refazer o reparo direito!',
          kind: 'alert',
          unreliable: false,
          createdAtMin: absNow,
          expiresAtMin: absNow + 10,
        };
      }
      if (ticket.stage === 'released') {
        const rework = this.createMaintenanceCall({
          machineId: ticket.machineId,
          auxMachineId: ticket.auxMachineId,
          source: 'supervisor',
          callerName: inspectorName,
          priority: 'emergency',
          stopMachine: true,
          faultOverride: ticket.trueFault,
          reworkOfTicketId: ticket.id,
        });
        if (rework) rework.supervisorFlagged = true;
      } else {
        ticket.stage = 'fetching_parts';
        ticket.stageElapsedMin = 0;
        ticket.stageDurationMin = 1.5;
        ticket.visibleAction = 'Retomando reparo real sob verificação';
        ticket.notes.push(`${inspectorName} flagrou demora sem troca de peça e cobrou execução real.`);
      }
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        machineId: ticket.machineId,
        title: `${inspectorName} flagrou enrolação · ${ticket.targetCode}`,
        description: `${targetMech?.name ?? 'Mecânico'} estava simulando serviço sem peça aplicada. Advertência registrada e reparo real exigido.`,
      });
      return {
        verified: true,
        caughtFaking: true,
        message: `${inspectorName} constatou que não houve troca real na ${ticket.targetCode} e determinou refazer o serviço.`,
      };
    }

    if (recentFakeLog && targetMech) {
      recentFakeLog.reworkTriggered = true;
      recentFakeLog.supervisorNote = `${inspectorName} auditou serviço concluído e encontrou defeito pendente.`;
      warnManagementEmployee(
        this.management,
        targetMech.id,
        this.clock.elapsedMin,
        `Liberação sem reparo efetivo em ${recentFakeLog.targetCode}`
      );
      this.createMaintenanceCall({
        machineId: recentFakeLog.machineId,
        auxMachineId: recentFakeLog.auxMachineId,
        source: 'supervisor',
        callerName: inspectorName,
        priority: 'emergency',
        stopMachine: true,
        reworkOfTicketId: recentFakeLog.ticketId,
      });
      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'management',
        machineId: recentFakeLog.machineId,
        title: `Auditoria reprovou entrega · ${recentFakeLog.targetCode}`,
        description: `${inspectorName} verificou o equipamento após liberação de ${targetMech.name} e reabriu o chamado.`,
      });
      return {
        verified: true,
        caughtFaking: true,
        message: `Auditoria apontou entrega sem correção real em ${recentFakeLog.targetCode}. Retrabalho aberto.`,
      };
    }

    if (ticket) {
      ticket.supervisorChecked = true;
      ticket.notes.push(`${inspectorName} conferiu o serviço em andamento (${ticket.visibleAction}).`);
    }
    return {
      verified: true,
      caughtFaking: false,
      message: ticket
        ? `${inspectorName} confirmou procedimento compatível em ${ticket.targetCode}: ${ticket.visibleAction}.`
        : `${inspectorName} acompanhou ${targetMech?.name ?? 'o mecânico'} na bancada sem irregularidades.`,
    };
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

    if (type === 'maintenance' && this.getActiveMechanicsInShift().length > 0) {
      machine.status = 'MAINTENANCE';
      machine.pendingIntervention = 'maintenance';
      machine.activeCommissioningItemId = null;
      this.lastInterventionTimeByMachine[machineId] = this.clock.elapsedMin;
      const ticket = this.createMaintenanceCall({
        machineId,
        source: 'player',
        callerName: 'Gerência',
        priority: 'emergency',
        stopMachine: true,
      });
      this.interventions.push({
        timeMin: this.clock.elapsedMin,
        machineId,
        machineLabel: machine.name,
        type,
        completedAtMin: null,
        outcomeNote: ticket
          ? `Chamado ${ticket.id} aberto para atendimento completo pelo mecânico.`
          : 'Intervenção de manutenção solicitada.',
      });
      return;
    }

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

    const directiveEffects = this.getDirectiveOperationalEffects();
    updateMachineInternalMetrics(
      this.machines,
      this.incident.misalignment,
      dt,
      defectPressure,
      packStarvedRatio,
      this.factoryIssues,
      this.getAbsoluteNowMin(),
      directiveEffects.wearMult
    );

    this.syncMachineAssignedEmployees();
    const absNow = this.getAbsoluteNowMin();
    const trainingIds = new Set(this.management.trainingAssignments.map((t) => t.employeeId));

    const behaviorBefore = Object.fromEntries((['marcos', 'clara', 'tiago'] as WorkerId[]).map((id) => [id, this.workers[id].behavior])) as Record<WorkerId, string>;
    const supervision = evaluateTeamSupervision(
      this.management.employees,
      this.management.activeShift,
      absNow
    );
    const supervisorInitiative = supervision.hasSupervisor
      ? Math.round(supervision.effectiveQuality * 100)
      : 0;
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
      this.management.overtimeUntilMin >= absNow, absNow, supervision,
      this.management.directives ?? []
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
      const improperAway = ['napping', 'slacking', 'loitering'];
      const wasImproper = improperAway.includes(behaviorBefore[workerId]);
      const isImproper = improperAway.includes(current);
      if (!wasImproper && isImproper) {
        const desc =
          current === 'napping'
            ? 'Foi cochilar na área de descanso.'
            : 'Deu uma escapada do posto.';
        this.emitTimelineEvent({ timeMin: this.clock.elapsedMin, category: 'management', title: `${this.workers[workerId].name} ausentou-se do posto`, description: desc });
      }
    }

    this.stepMaintenanceSystem(dt);
    stepWarehouseSystem({
      management: this.management,
      dt,
      elapsedMin: this.clock.elapsedMin,
      absNow,
      emit: (ev) => this.emitTimelineEvent(ev),
      onInboundDamagedDetected: (order) => {
        const hasQA = this.management.employees.some(
          (e) =>
            e.active &&
            e.role === 'quality' &&
            e.shift === this.management.activeShift &&
            !e.onDayOff
        );
        if (hasQA) {
          const def = getWarehouseItemDef(order.itemId);
          reportQualityAnomalyToQA(this.management, {
            area: 'general_warehouse',
            callerEmployeeId: 'warehouse_receiving',
            callerName: order.checkedByName ?? 'Almoxarifado',
            message: `Carga ${order.id} (${def.shortName}) com ${order.damagedQty} ${def.unitLabel} avariada(s) no recebimento.`,
            urgent: true,
            absNow,
          });
        }
      },
      onSparePartsArrived: (partId) => {
        let resumedAny = false;
        for (const ticket of this.management.maintenanceTickets) {
          if (
            ticket.stage === 'awaiting_parts' &&
            ticket.requiredParts.some((rp) => rp.partId === partId) &&
            hasRequiredParts(this.management.spareParts, ticket.requiredParts).ok
          ) {
            ticket.stage = 'fetching_parts';
            ticket.stageElapsedMin = 0;
            ticket.stageDurationMin = 1.5;
            ticket.visibleAction = hasStorekeeperOnDuty(this.management, absNow)
              ? 'Peça armazenada — aguardando separação no almoxarifado'
              : 'Peça recebida — separando na bancada';
            resumedAny = true;
          }
        }
        if (resumedAny) {
          this.dispatchMechanics();
        }
      },
    });
    stepPhysicalLogistics(
      this.management,
      dt,
      this.clock.elapsedMin,
      absNow,
      (ev) => this.emitTimelineEvent(ev),
      {
        marcos: { x: this.workers.marcos.x, y: this.workers.marcos.y },
        clara: { x: this.workers.clara.x, y: this.workers.clara.y },
        tiago: { x: this.workers.tiago.x, y: this.workers.tiago.y },
      }
    );
    // Sincroniza posição visual de operadores fixos quando estão realizando transporte físico
    for (const emp of this.management.employees) {
      if (emp.active && emp.linkedWorkerId && emp.activeLogisticsTaskId) {
        const w = this.workers[emp.linkedWorkerId];
        if (w && emp.worldX !== undefined && emp.worldY !== undefined) {
          w.x = emp.worldX;
          w.y = emp.worldY;
          w.targetX = emp.logisticsTargetX ?? emp.worldX;
          w.targetY = emp.logisticsTargetY ?? emp.worldY;
          if (emp.facingAngle !== undefined) w.facingAngle = emp.facingAngle;
          if (emp.walkCycle !== undefined) w.walkCycle = emp.walkCycle;
        }
      }
    }
    stepQualityInspectors(this.buildQAContext(dt, absNow));
    stepSupervisors(this.buildSupervisorContext(dt, absNow));
    if (absNow - this.lastAutomationCheckAtMin >= 1.5) {
      this.lastAutomationCheckAtMin = absNow;
      stepAutonomousHierarchy({
        management: this.management,
        machines: this.machines,
        factoryIssues: this.factoryIssues,
        elapsedMin: this.clock.elapsedMin,
        absNow,
        assignEmployeeToMachine: (empId, mId) => this.assignEmployeeToMachine(empId, mId),
        guideCommissioning: (mId) => this.guideCommissioningWithoutStep(mId),
        buySparePart: (partId) => this.buySparePart(partId),
        buyWarehouseSupply: (itemId, packs) => this.buyWarehouseSupply(itemId, packs),
        resolveFacilityIssue: (facId) => this.resolveFacilityIssue(facId),
        startTraining: (empId, courseId) => this.startTraining(empId, courseId),
        startResearch: (project) => this.startResearch(project),
        grantEmployeeBreak: (empId) => this.grantEmployeeBreak(empId),
        grantEmployeeDayOff: (empId) => this.grantEmployeeDayOff(empId),
        signContract: (offerId) => this.signContract(offerId),
        promoteEmployee: (empId) => this.promoteEmployee(empId),
        scheduleNightMaintenance: (mId, provider, fallback) =>
          this.scheduleNightMaintenance(mId, provider, fallback),
        chargeQualityCost: (description, amount) => {
          if (amount > 0) {
            postAccounting(
              this.management,
              'penalty',
              description,
              -Math.abs(amount),
              this.clock.elapsedMin
            );
          }
        },
        emit: (ev) => this.emitTimelineEvent(ev),
      });
    }
    this.updateNonLinkedEmployeePositions(dt, absNow);
    this.updateEmployeeBubbles(absNow);
    this.checkSupervisorAlerts();
  }

  private guideCommissioningWithoutStep(machineId: MachineId): boolean {
    const machine = this.machines[machineId];
    if (!machine || !machine.activeCommissioningItemId || !machine.commissioningStalled) return false;
    const itemId = machine.activeCommissioningItemId;
    machine.commissioningStalled = false;
    machine.commissioningStallReason = null;
    this.commissioningGuidedIds.add(`${machineId}:${itemId}`);
    machine.downtimeRemainingMin = Math.max(0.5, machine.downtimeRemainingMin * 0.78);
    const assignedEmp = this.getAssignedEmployeeForMachine(machineId);
    const worker = assignedEmp?.linkedWorkerId ? this.workers[assignedEmp.linkedWorkerId] : undefined;
    if (assignedEmp) {
      if (assignedEmp.competencies) {
        assignedEmp.competencies.operation = clampCompetency(assignedEmp.competencies.operation + 3);
        assignedEmp.competencies.technical_knowledge = clampCompetency(
          assignedEmp.competencies.technical_knowledge + 3
        );
        syncLegacySkillFields(assignedEmp);
      }
      assignedEmp.lastDialogue = '"O pessoal deu uma força no ajuste e a linha já destravou."';
    }
    if (worker) {
      worker.competence = Math.min(1, worker.competence + 0.02);
      worker.lastDialogue = '"O pessoal deu uma força no ajuste e a linha já destravou."';
    }
    return true;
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
      return phase === 0 ? { x: 4.8, y: 5.5 } : phase === 1 ? { x: 6.65, y: 5.75 } : { x: 3.6, y: 6.5 };
    }
    if (emp.breakBehavior === 'seeking_colleague' || emp.breakBehavior === 'chatting') {
      const target = this.management.employees.find((p) => p.id === emp.colleagueTargetId && p.active);
      if (target) {
        const tx = target.linkedWorkerId ? this.workers[target.linkedWorkerId].x : (target.worldX ?? 5.4);
        const ty = target.linkedWorkerId ? this.workers[target.linkedWorkerId].y : (target.worldY ?? 7.1);
        return { x: Math.max(1.48, tx - 0.5), y: ty + 0.12 };
      }
      return { x: 5.4, y: 7.25 };
    }
    if (emp.activeLogisticsTaskId && emp.logisticsTargetX !== undefined && emp.logisticsTargetY !== undefined) {
      return { x: emp.logisticsTargetX, y: emp.logisticsTargetY };
    }
    if (emp.assignedMachineId) {
      const base = getStationCoords(emp.assignedMachineId);
      if (emp.refusingUntilMin > this.getAbsoluteNowMin() || emp.breakBehavior === 'refusing') {
        return { x: base.x + 0.4, y: base.y + 0.55 };
      }
      return base;
    }
    switch (emp.role) {
      case 'mechanic': {
        if (emp.mechanicTargetX !== undefined && emp.mechanicTargetY !== undefined) {
          return { x: emp.mechanicTargetX, y: emp.mechanicTargetY };
        }
        return { x: PARTS_BENCH_COORDS.x + (index % 2) * 0.4, y: PARTS_BENCH_COORDS.y + (index % 2) * 0.22 };
      }
      case 'supervisor': {
        if (emp.supervisorState) {
          return { x: emp.supervisorState.targetX, y: emp.supervisorState.targetY };
        }
        return { x: 5.15 + (index % 2) * 0.4, y: 5.46 };
      }
      case 'cleaner': return { x: 4.35 + (index % 2) * 0.5, y: 6.45 };
      case 'quality': {
        if (emp.qaState) {
          return { x: emp.qaState.targetX, y: emp.qaState.targetY };
        }
        return { x: QA_BENCH_COORDS.x + (index % 2) * 0.35, y: QA_BENCH_COORDS.y };
      }
      case 'storekeeper': {
        if (emp.storekeeperState) {
          return { x: emp.storekeeperState.targetX, y: emp.storekeeperState.targetY };
        }
        return { x: WAREHOUSE_ZONE_COORDS.picking_counter.x, y: WAREHOUSE_ZONE_COORDS.picking_counter.y };
      }
      case 'manager':
      case 'hr':
      case 'sales':
      case 'marketer': return { x: 8.65 + (index % 3) * 0.3, y: 0.72 };
      case 'researcher':
      case 'engineer': return { x: 6.2 + (index % 2) * 0.35, y: 0.72 };
      case 'trainer': return { x: 1.85, y: 7.82 };
      default: return { x: 5.15 + (index % 3) * 0.45, y: 5.46 };
    }
  }

  private updateNonLinkedEmployeePositions(dt: number, absNow: number): void {
    const activeShift = this.management.activeShift;
    const staff = this.management.employees.filter(
      (e) => e.active && !e.linkedWorkerId && e.shift === activeShift
    );
    staff.forEach((emp, idx) => {
      if (
        this.management.forklift.operatorEmployeeId === emp.id &&
        this.management.forklift.phase !== 'boarding' &&
        this.management.forklift.phase !== 'idle'
      ) {
        emp.worldX = this.management.forklift.x;
        emp.worldY = this.management.forklift.y;
        return;
      }
      if (emp.activeLogisticsTaskId) {
        // Movimento já conduzido fisicamente por stepPhysicalLogistics
        emp.walkCycle = ((emp.walkCycle ?? 0) + dt * 4.2) % (Math.PI * 20);
        return;
      }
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
      const moveSpeed =
        emp.role === 'mechanic'
          ? 2.35
          : emp.role === 'supervisor'
            ? 1.95
            : emp.role === 'storekeeper'
              ? 1.85
              : emp.role === 'quality'
                ? 1.8
                : 1.58;
      if (dist > 0.04) {
        const walked = stepCorridorWalker({
          x: emp.worldX,
          y: emp.worldY,
          targetX: target.x,
          targetY: target.y,
          facingAngle: emp.facingAngle ?? -Math.PI / 2,
          walkCycle: emp.walkCycle ?? 0,
          maxSpeed: moveSpeed,
          dt,
        });
        emp.worldX = walked.x;
        emp.worldY = walked.y;
        emp.facingAngle = walked.facingAngle;
        emp.walkCycle = walked.walkCycle;
      } else {
        emp.worldX = target.x;
        emp.worldY = target.y;
        if ((emp.breakBehavior ?? 'working') === 'working' && emp.refusingUntilMin <= absNow) {
          emp.walkCycle = ((emp.walkCycle ?? 0) + dt * 1.4) % (Math.PI * 20);
        }
      }
    });
  }

  private getDirectiveOperationalEffects(): {
    speedMult: number;
    wearMult: number;
    defectMult: number;
  } {
    const directives = this.management.directives ?? [];
    const isProductionRush =
      directives.includes('production') &&
      !directives.includes('quality') &&
      !directives.includes('safety');
    const isQualityPace = directives.includes('quality');
    const isCostCut = directives.includes('cost');
    const pendingContractUnits = this.management.contracts
      .filter((c) => c.status === 'active' && c.kind === 'sale')
      .reduce((sum, c) => sum + Math.max(0, c.units - c.deliveredUnits), 0);
    const highContractLoad = pendingContractUnits >= 45;

    return {
      speedMult:
        (isProductionRush ? 1.07 : isQualityPace ? 0.96 : 1.0) *
        (highContractLoad && directives.includes('delivery') ? 1.04 : 1.0),
      wearMult:
        (isProductionRush ? 1.2 : isQualityPace ? 0.85 : 1.0) *
        (isCostCut ? 1.1 : 1.0) *
        (highContractLoad ? 1.08 : 1.0),
      defectMult:
        (isProductionRush ? 1.12 : isQualityPace ? 0.84 : 1.0) *
        (isCostCut ? 1.06 : 1.0),
    };
  }

  private updateEmployeeBubbles(absNow: number): void {
    const activeShift = this.management.activeShift;
    const shiftStaff = this.management.employees.filter((emp) => emp.active);
    let visibleBubblesCount = 0;

    shiftStaff.forEach((emp) => {
      if (emp.activeBubble && absNow >= emp.activeBubble.expiresAtMin) {
        emp.activeBubble = null;
        if (emp.linkedWorkerId && this.workers[emp.linkedWorkerId]) {
          this.workers[emp.linkedWorkerId].activeBubble = null;
        }
      } else if (emp.activeBubble && emp.shift === activeShift && !emp.onDayOff) {
        visibleBubblesCount += 1;
      }
    });

    shiftStaff.forEach((emp, idx) => {
      if (emp.shift !== activeShift || emp.onDayOff) return;
      if (emp.nextBubbleAtMin === undefined) {
        emp.nextBubbleAtMin = absNow + 1.5 + ((idx * 3.5 + emp.name.charCodeAt(0) * 2) % 7);
      }
      if (!emp.activeBubble && absNow >= emp.nextBubbleAtMin) {
        if (visibleBubblesCount < 3) {
          const bubble = generateSpontaneousBubble({
            employee: emp,
            allEmployees: this.management.employees,
            machines: this.machines,
            incident: this.incident,
            issues: this.factoryIssues,
            absNowMin: absNow,
            management: this.management,
            elapsedMin: this.clock.elapsedMin,
          });
          if (bubble) {
            emp.activeBubble = bubble;
            emp.lastDialogue = `"${bubble.text}"`;
            visibleBubblesCount += 1;
            if (emp.linkedWorkerId && this.workers[emp.linkedWorkerId]) {
              this.workers[emp.linkedWorkerId].activeBubble = { ...bubble };
              this.workers[emp.linkedWorkerId].lastDialogue = emp.lastDialogue;
            }
          }
        }
        const jitter = (emp.id.charCodeAt(emp.id.length - 1) * 5 + idx * 3 + Math.floor(absNow)) % 10;
        emp.nextBubbleAtMin = absNow + 9 + jitter;
      }
    });
  }

  private getStationOperatorFactor(machineId: MachineId): { speedMultiplier: number; errorMultiplier: number } {
    const absNow = this.getAbsoluteNowMin();
    const emp = this.getAssignedEmployeeForMachine(machineId);
    if (!emp || !isEmployeeAvailableForDuty(emp)) {
      return { speedMultiplier: 0.38, errorMultiplier: 1.46 };
    }
    // Operador deslocado para transporte físico (empilhadeira ou manual) está fisicamente ausente da máquina
    if (emp.activeLogisticsTaskId) {
      return { speedMultiplier: 0.38, errorMultiplier: 1.46 };
    }
    if (emp.refusingUntilMin > absNow || emp.breakBehavior === 'training') {
      return { speedMultiplier: 0.45, errorMultiplier: 1.35 };
    }
    const worker = emp.linkedWorkerId ? this.workers[emp.linkedWorkerId] : undefined;
    const behavior = worker ? worker.behavior : (emp.breakBehavior ?? 'working');
    if (
      ['coffee_break', 'chatting', 'bathroom', 'resting', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague', 'refusing', 'medical_leave'].includes(behavior)
    ) {
      return { speedMultiplier: 0.72, errorMultiplier: 1.25 };
    }
    const supervision = evaluateTeamSupervision(
      this.management.employees,
      this.management.activeShift,
      absNow
    );
    const machine = this.machines[machineId];
    const condSnapshot = worker ? worker.condition : emp.condition;
    const empWithCond = worker ? { ...emp, condition: condSnapshot } : emp;
    const cap = resolveEmployeeCapability(empWithCond, {
      activity: 'production',
      taskDifficulty: machine.modelTier >= 3 ? 0.72 : machine.modelTier === 2 ? 0.56 : 0.42,
      supervised: supervision.hasSupervisor,
      supervisorQuality: supervision.effectiveQuality,
      pressured: emp.pressuredUntilMin > absNow,
      machineCondition: machine.conservation,
    });
    // Supervisor competente eleva equipe mediana; supervisor ruim degrada mesmo bons operadores
    const coachingBoost = cap.relevantCompetency < 66 ? 1 + supervision.coachingBoostForMediocre : 1;
    return {
      speedMultiplier: Math.max(0.45, Math.min(1.42, cap.speedMultiplier * coachingBoost)),
      errorMultiplier: Math.max(0.42, cap.errorMultiplier / coachingBoost),
    };
  }

  private advanceCommissioningProgress(machine: MachineState, dt: number): boolean {
    if (!machine.activeCommissioningItemId) return false;
    if (machine.commissioningStalled) {
      machine.status = 'ADJUSTING';
      return true;
    }
    const item = machine.commissioningChecklist.find((c) => c.id === machine.activeCommissioningItemId);
    const emp = this.getAssignedEmployeeForMachine(machine.id);
    const commCap = emp
      ? resolveEmployeeCapability(emp, { activity: 'commissioning', taskDifficulty: 0.65 })
      : null;
    const effectiveCommScore = emp
      ? Math.min(commCap?.relevantCompetency ?? emp.skill, emp.skill)
      : 45;
    const opName = emp?.name ?? 'Operador';
    const key = `${machine.id}:${machine.activeCommissioningItemId}`;

    if (
      item &&
      !this.commissioningGuidedIds.has(key) &&
      effectiveCommScore < 58 &&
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

    const speedBoost = 1 + this.management.mechanicsOnDuty * 0.28 + (effectiveCommScore >= 65 ? 0.14 : 0);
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
      const directiveWear = this.getDirectiveOperationalEffects().wearMult;
      const perMinRate = Math.max(
        0.08,
        (0.22 + m.wear * 0.045 + comm.wearPendingRatio * 1.4) * directiveWear - this.management.mechanicsOnDuty * 0.35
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
    // Ocorrências de chão de fábrica (máquinas, pessoas e logística) são descobertas fisicamente
    // pela patrulha e investigação de stepSupervisors — nunca magicamente à distância.
    // Aqui mantemos apenas avisos de agenda comercial (prazos de contrato no quadro do turno).
    const absNow = this.getAbsoluteNowMin();
    const supervision = evaluateTeamSupervision(
      this.management.employees,
      this.management.activeShift,
      absNow
    );
    const supervisor = supervision.leadSupervisor;
    if (
      !supervision.hasSupervisor ||
      !supervisor ||
      ['coffee_break', 'chatting', 'bathroom', 'resting', 'napping', 'slacking'].includes(
        supervisor.breakBehavior ?? 'working'
      ) ||
      supervision.issuePerceptionScore < 0.52
    ) {
      return;
    }
    const now = this.clock.elapsedMin;
    const activeContracts = this.management.contracts.filter(
      (contract) => contract.status === 'active' && contract.kind === 'sale'
    );
    for (const contract of activeContracts) {
      const key = `contract-${contract.id}`;
      if (
        !this.management.supervisorAlertFlags.includes(key) &&
        contract.deadlineMin - (this.management.totalElapsedMin + now) <= 35 &&
        contract.units > contract.deliveredUnits
      ) {
        this.management.supervisorAlertFlags.push(key);
        this.emitTimelineEvent({
          timeMin: now,
          category: 'management',
          title: `Supervisor ${supervisor.name}: prazo comercial em risco`,
          description: `O contrato de ${contract.partner} está próximo do vencimento. Ainda faltam ${contract.units - contract.deliveredUnits} unidades.`,
        });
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
            this.management.maintenanceLogs.push({
              id: `MLOG-${this.management.maintenanceLogs.length + 1}`,
              ticketId: `INT-P01-${this.management.maintenanceLogs.length + 1}`,
              targetCode: press.code,
              targetName: press.name,
              machineId: 'press',
              source: 'player',
              callerName: 'Gerência',
              responsibleName: this.getStationEmployeeName('press'),
              diagnosisLabel: 'Desalinhamento da guia e calço da prensa',
              diagnosisAccurate: true,
              isFalseAlarm: false,
              workaroundUsed: false,
              partsUsed: [],
              startedAtMin: this.getAbsoluteNowMin() - 35,
              completedAtMin: this.getAbsoluteNowMin(),
              durationMin: 35,
              outcome: 'repaired',
              reworkTriggered: false,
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

    if (this.hasActiveMaintenanceStop('press')) {
      press.status = 'MAINTENANCE';
      return;
    }

    if (this.management.productionSetupRemainingMin > 0) { press.status = 'ADJUSTING'; return; }
    const product = getProductDefinition(this.management.currentProduct);
    const maintenanceFactor = press.downtimeRemainingMin > 0 ? (this.management.maintenanceFallback.press === 'backup' ? 0.66 : this.management.maintenanceFallback.press === 'manual' ? 0.34 : 0) : 1;
    if (press.downtimeRemainingMin > 0 && maintenanceFactor === 0) {
      press.status = press.activeCommissioningItemId || press.pendingIntervention === 'quick_adjust' ? 'ADJUSTING' : 'MAINTENANCE';
      return;
    }
    const totalDownstream = this.belt1.length + this.assemblyInputBuffer.length;
    syncLogisticsZonesWithTotals(this.management);
    if (this.management.rawMaterial <= 0) {
      press.status = 'NO_MATERIAL';
      return;
    }
    if (this.management.logisticsZones.lineInputRaw <= 0.05) {
      press.status = 'NO_MATERIAL';
      if (
        hasStorekeeperOnDuty(this.management, this.getAbsoluteNowMin()) &&
        this.management.logisticsZones.warehouseRaw >= 1
      ) {
        createWarehouseRequest(this.management, {
          kind: 'production_material',
          priority: 2,
          itemId: 'raw_material',
          quantity: Math.min(24, Math.floor(this.management.logisticsZones.warehouseRaw)),
          originLabel: 'Prensa P-01',
          requesterName: this.getStationEmployeeName('press'),
          machineId: 'press',
          elapsedMin: this.clock.elapsedMin,
        });
      }
      return;
    }
    if (
      this.management.logisticsZones.lineInputRaw < 14 &&
      this.management.logisticsZones.warehouseRaw >= 6 &&
      hasStorekeeperOnDuty(this.management, this.getAbsoluteNowMin()) &&
      !this.management.logisticsTasks.some(
        (t) =>
          t.origin === 'general_warehouse' &&
          t.destination === 'production_line' &&
          t.status !== 'completed' &&
          t.status !== 'cancelled'
      )
    ) {
      createWarehouseRequest(this.management, {
        kind: 'production_material',
        priority: 2,
        itemId: 'raw_material',
        quantity: Math.min(20, Math.floor(this.management.logisticsZones.warehouseRaw)),
        originLabel: 'Prensa P-01',
        requesterName: this.getStationEmployeeName('press'),
        machineId: 'press',
        elapsedMin: this.clock.elapsedMin,
      });
    }
    if (totalDownstream >= 12) {
      press.status = 'BLOCKED';
      return;
    }

    const pressUpg = computeMachineUpgradeModifiers(press.installedUpgrades);
    const pressComm = computeCommissioningPenalties(press.commissioningChecklist);
    const pressOp = this.getStationOperatorFactor('press');
    const pressFaultSlow = press.spontaneousFault ? 1 - press.spontaneousFault.severity * 0.22 : 1;
    const directiveEffects = this.getDirectiveOperationalEffects();
    press.status = press.downtimeRemainingMin > 0 ? 'MAINTENANCE' : 'RUNNING';
    const effFactor =
      Math.max(0.5, 1 - (this.incident.misalignment / 100) * 0.4) *
      this.management.productivityMultiplier *
      maintenanceFactor *
      press.speedMultiplier *
      pressOp.speedMultiplier *
      pressFaultSlow *
      directiveEffects.speedMult *
      (1 + pressUpg.speedBonus) /
      product.cycleMultiplier;
    press.cycleProgress += (dt / press.cycleDurationMin) * effFactor;

    if (press.cycleProgress >= 1) {
      press.cycleProgress -= 1;
      press.totalProcessed += 1;
      this.recordMachineProduction(press);
      const matEff = this.management.completedResearch.includes('material_efficiency') ? 0.92 : 1;
      const consumed = product.materialPerUnit * matEff;
      this.management.rawMaterial = Math.max(0, this.management.rawMaterial - consumed);
      this.management.logisticsZones.lineInputRaw = Math.max(
        0,
        this.management.logisticsZones.lineInputRaw - consumed
      );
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
          product.defectMultiplier *
          directiveEffects.defectMult -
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
            this.management.maintenanceLogs.push({
              id: `MLOG-${this.management.maintenanceLogs.length + 1}`,
              ticketId: `INT-M02-${this.management.maintenanceLogs.length + 1}`,
              targetCode: asm.code,
              targetName: asm.name,
              machineId: 'assembly',
              source: 'player',
              callerName: 'Gerência',
              responsibleName: this.getStationEmployeeName('assembly'),
              diagnosisLabel: 'Vazamento na vedação pneumática da pinça',
              diagnosisAccurate: true,
              isFalseAlarm: false,
              workaroundUsed: false,
              partsUsed: [],
              startedAtMin: this.getAbsoluteNowMin() - 30,
              completedAtMin: this.getAbsoluteNowMin(),
              durationMin: 30,
              outcome: 'repaired',
              reworkTriggered: false,
            });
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

    if (this.hasActiveMaintenanceStop('assembly')) {
      asm.status = 'MAINTENANCE';
      return;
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
    const directiveEffects = this.getDirectiveOperationalEffects();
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
      directiveEffects.speedMult *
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
            directiveEffects.defectMult *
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
            this.management.maintenanceLogs.push({
              id: `MLOG-${this.management.maintenanceLogs.length + 1}`,
              ticketId: `INT-E03-${this.management.maintenanceLogs.length + 1}`,
              targetCode: pack.code,
              targetName: pack.name,
              machineId: 'packaging',
              source: 'player',
              callerName: 'Gerência',
              responsibleName: 'Mecânico de Turno',
              diagnosisLabel: 'Desgaste do rolamento do eixo de selagem',
              diagnosisAccurate: true,
              isFalseAlarm: false,
              workaroundUsed: false,
              partsUsed: [],
              startedAtMin: this.getAbsoluteNowMin() - 30,
              completedAtMin: this.getAbsoluteNowMin(),
              durationMin: 30,
              outcome: 'repaired',
              reworkTriggered: false,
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

    if (this.hasActiveMaintenanceStop('packaging')) {
      pack.status = 'MAINTENANCE';
      return;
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
          consumeReservedOrAvailable(
            this.management,
            'tape_roll',
            1,
            packOpName,
            'Embalagem E-03',
            this.clock.elapsedMin,
            false
          );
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

    const wh = ensureWarehouseState(this.management);
    if (wh.productionPackagingBuffer <= 10 && wh.items.packaging_box.available > 0) {
      if (hasStorekeeperOnDuty(this.management, this.getAbsoluteNowMin())) {
        createWarehouseRequest(this.management, {
          kind: 'production_material',
          priority: wh.productionPackagingBuffer <= 3 ? 2 : 3,
          itemId: 'packaging_box',
          quantity: Math.min(20, wh.items.packaging_box.available),
          originLabel: 'Embalagem E-03',
          requesterName: this.getStationEmployeeName('packaging'),
          machineId: 'packaging',
          elapsedMin: this.clock.elapsedMin,
        });
      } else {
        const pull = Math.min(14, wh.items.packaging_box.available);
        wh.items.packaging_box.available -= pull;
        wh.items.packaging_box.physical = Math.max(0, wh.items.packaging_box.physical - pull);
        wh.items.packaging_box.systemRecorded = Math.max(0, wh.items.packaging_box.systemRecorded - pull);
        wh.productionPackagingBuffer += pull;
      }
    }
    if (wh.productionPackagingBuffer <= 0 && wh.items.packaging_box.available <= 0) {
      pack.status = 'NO_MATERIAL';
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
    const outputCongestionFactor =
      this.management.logisticsZones.packagingOutputBoxes >= 22 ? 0.74 : 1;
    const directiveEffects = this.getDirectiveOperationalEffects();
    const bearingFactor =
      Math.max(0.55, 1 - this.factoryIssues.packagingBearingWear * 0.0036) *
      this.management.productivityMultiplier *
      maintenanceFactor *
      pack.speedMultiplier *
      packOp.speedMultiplier *
      packFaultSlow *
      outputCongestionFactor *
      directiveEffects.speedMult *
      (1 + packUpg.speedBonus) /
      product.cycleMultiplier;
    pack.cycleProgress += (dt / pack.cycleDurationMin) * bearingFactor;

    if (pack.cycleProgress >= 1) {
      pack.cycleProgress -= 1;
      pack.totalProcessed += 1;
      this.recordMachineProduction(pack);
      this.factoryIssues.tapeRemaining = Math.max(0, this.factoryIssues.tapeRemaining - 1);
      const whBox = ensureWarehouseState(this.management);
      if (whBox.productionPackagingBuffer > 0) {
        whBox.productionPackagingBuffer -= 1;
      } else if (whBox.items.packaging_box.available > 0) {
        whBox.items.packaging_box.available -= 1;
        whBox.items.packaging_box.physical = Math.max(0, whBox.items.packaging_box.physical - 1);
        whBox.items.packaging_box.systemRecorded = Math.max(0, whBox.items.packaging_box.systemRecorded - 1);
      }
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
        directiveEffects.defectMult *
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
        this.defectivePacked += 1;
        pack.defectsGenerated += 1;
        this.management.qaMetrics.escapedDefectiveBoxes += 1;
        const hasQAOnDuty = this.management.employees.some(
          (employee) =>
            employee.active &&
            employee.shift === this.management.activeShift &&
            employee.role === 'quality' &&
            !employee.onDayOff
        );
        if (hasQAOnDuty && (badSeal || this.defectivePacked % 2 === 1)) {
          const packOp = this.management.employees.find(
            (e) =>
              e.active &&
              e.shift === this.management.activeShift &&
              e.assignedMachineId === 'packaging' &&
              !e.onDayOff
          );
          if (packOp) {
            reportQualityAnomalyToQA(this.management, {
              area: 'packaging',
              machineId: 'packaging',
              callerEmployeeId: packOp.id,
              callerName: packOp.name,
              message: badSeal
                ? 'Saindo caixa com fita irregular na Embalagem E-03; vale conferir o lote.'
                : 'Notei conjunto fora do encaixe na saída da Embalagem E-03.',
              urgent: badSeal,
              absNow: this.getAbsoluteNowMin(),
            });
          }
        }
      } else {
        this.goodPacked += 1;
        this.management.finishedGoods += 1;
        this.management.logisticsZones.packagingOutputBoxes += 1;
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

      if (this.hasActiveAuxMaintenanceStop(unit.id)) {
        unit.status = 'MAINTENANCE';
        continue;
      }

      if (this.management.productionSetupRemainingMin > 0) {
        unit.status = 'BLOCKED';
        continue;
      }

      const unitCap = unit.capacity ?? (unit.footprintW * unit.footprintH * 8);
      unit.capacity = unitCap;
      if (unit.localInputStock === undefined) unit.localInputStock = 0;
      if (unit.localOutputStock === undefined) unit.localOutputStock = 0;
      if (!unit.lineId) unit.lineId = `LINE-P${unit.wingIndex + 1}-${unit.gridY + 1}`;
      if (!unit.position) {
        const r = getMachineWorldRect(unit.wingIndex, unit.gridX, unit.gridY, unit.footprintW, unit.footprintH);
        unit.position = { x: Number((r.x + r.w * 0.5).toFixed(2)), y: Number((r.y + r.d * 0.5).toFixed(2)) };
      }

      const unitMatCost = product.materialPerUnit * matEff;
      // Abastece o estoque local da máquina a partir da matéria-prima global quando necessário
      if (unit.localInputStock < unitMatCost && this.management.rawMaterial >= unitMatCost) {
        const refill = Math.min(
          Math.max(unitMatCost, Math.min(4, unitCap - unit.localInputStock)),
          this.management.rawMaterial
        );
        if (refill >= unitMatCost) {
          this.management.rawMaterial = Math.max(0, this.management.rawMaterial - refill);
          const fromLine = Math.min(this.management.logisticsZones.lineInputRaw, refill);
          this.management.logisticsZones.lineInputRaw -= fromLine;
          const remAux = refill - fromLine;
          if (remAux > 0) {
            this.management.logisticsZones.warehouseRaw = Math.max(
              0,
              this.management.logisticsZones.warehouseRaw - remAux
            );
          }
          unit.localInputStock += refill;
        }
      }

      if (unit.localInputStock < unitMatCost) {
        unit.status = 'NO_MATERIAL';
        continue;
      }

      // Escoa estoque local de saída para o estoque final se houver espaço
      if (unit.localOutputStock > 0 && this.management.finishedGoods < finishedCapacity) {
        const moveOut = Math.min(unit.localOutputStock, finishedCapacity - this.management.finishedGoods);
        unit.localOutputStock -= moveOut;
        this.management.finishedGoods += moveOut;
        this.management.logisticsZones.packagingOutputBoxes += moveOut;
        this.management.finishedGoodsByProduct[product.id] =
          (this.management.finishedGoodsByProduct[product.id] ?? 0) + moveOut;
      }

      if (this.management.finishedGoods >= finishedCapacity && unit.localOutputStock >= unitCap) {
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
      const assignedOp = unit.assignedEmployeeId
        ? this.management.employees.find(
            (e) =>
              e.id === unit.assignedEmployeeId &&
              e.active &&
              !e.onDayOff &&
              e.shift === this.management.activeShift
          )
        : undefined;
      const opSpeedBonus = assignedOp ? 1 + (assignedOp.skill - 50) * 0.003 : 1;
      const opQualityFactor = assignedOp ? Math.max(0.7, 1 - (assignedOp.skill - 50) * 0.004) : 1;

      const directiveEffects = this.getDirectiveOperationalEffects();
      const faultPenalty = unit.faultKind ? 0.76 : 1.0;
      const wearSpeed = Math.max(0.55, 1 - unit.wear * 0.0048) * faultPenalty;
      const plantFactor = (0.72 + this.management.productivityMultiplier * 0.28) * directiveEffects.speedMult * opSpeedBonus;
      unit.cycleProgress += (dt / (unit.cycleDurationMin * product.cycleMultiplier)) * wearSpeed * plantFactor;

      if (unit.cycleProgress >= 1) {
        unit.cycleProgress -= 1;
        unit.localInputStock = Math.max(0, unit.localInputStock - unitMatCost);
        unit.totalProcessed += 1;
        unit.wear = Math.min(92, unit.wear + (def.wearPerCycle * prevMaint * directiveEffects.wearMult) / Math.max(1, 1 + this.management.mechanicsOnDuty * 0.15));
        unit.condition = Math.max(18, Math.round(100 - unit.wear * 0.88));

        const defectProb = Math.max(0.005, ((1 - def.qualityRate) * product.defectMultiplier + Math.max(0, unit.wear - 55) * 0.003 + (unit.faultKind ? 0.025 : 0)) * directiveEffects.defectMult * opQualityFactor);
        const roll = ((unit.totalProcessed * 41 + unit.bayIndex * 19) % 100) / 100;
        if (roll < defectProb) {
          unit.defectsGenerated += 1;
          this.defectivePacked += 1;
          this.management.qaMetrics.escapedDefectiveBoxes += 1;
        } else {
          this.goodPacked += 1;
          if (this.management.finishedGoods < finishedCapacity) {
            this.management.finishedGoods += 1;
            this.management.logisticsZones.packagingOutputBoxes += 1;
            this.management.finishedGoodsByProduct[product.id] =
              (this.management.finishedGoodsByProduct[product.id] ?? 0) + 1;
          } else {
            unit.localOutputStock = Math.min(unitCap, unit.localOutputStock + 1);
          }
          const bayX = unit.position?.x ?? (unit.bayIndex < 2 ? 13.7 + unit.bayIndex * 2.85 : 21.2 + (unit.bayIndex - 2) * 2.85);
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
        const unitPrice = getProductDefinition(this.management.currentProduct).unitPrice;
        const grossRevenue = Math.round(order.targetUnits * unitPrice);
        const saleRevenue = onTime ? grossRevenue : Math.round(grossRevenue * 0.9);
        order.saleRevenue = saleRevenue;
        postAccounting(
          this.management,
          'revenue',
          `Faturamento ${order.name} (${order.targetUnits} un.)`,
          saleRevenue,
          this.clock.elapsedMin
        );
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'order',
          title: `${order.name} concluído (${onTime ? 'No prazo' : 'Atrasado'})`,
          description: onTime
            ? `Meta de ${order.targetUnits} caixas aprovadas entregue às ${formatShiftTime(order.completedAtMin)} (+R$ ${saleRevenue.toLocaleString('pt-BR')}).`
            : `Entregue às ${formatShiftTime(order.completedAtMin)}, após o prazo de ${formatShiftTime(order.deadlineMin)} (+R$ ${saleRevenue.toLocaleString('pt-BR')}).`,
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

  private syncMainMachinesLocalStocks(): void {
    this.machines.press.localInputStock = Math.round(this.management.logisticsZones.lineInputRaw * 10) / 10;
    this.machines.press.localOutputStock = this.belt1.length;
    this.machines.assembly.localInputStock = this.assemblyInputBuffer.length;
    this.machines.assembly.localOutputStock = this.belt2.length;
    this.machines.packaging.localInputStock = this.packagingInputBuffer.length;
    this.machines.packaging.localOutputStock = this.management.logisticsZones.packagingOutputBoxes;
  }

  public serializeSaveData(): FactorySaveData {
    this.syncMainMachinesLocalStocks();
    return JSON.parse(JSON.stringify({
      version: 1,
      savedAtIso: new Date().toISOString(),
      clock: {
        elapsedMin: this.clock.elapsedMin,
        speed: this.clock.speed,
        durationMin: this.clock.durationMin,
      },
      machines: this.machines,
      workers: this.workers,
      incident: this.incident,
      factoryIssues: this.factoryIssues,
      management: this.management,
      orders: this.orders,
      goodPacked: this.goodPacked,
      defectivePacked: this.defectivePacked,
      scrappedAtAssembly: this.scrappedAtAssembly,
      belt1: this.belt1,
      belt2: this.belt2,
      assemblyInputBuffer: this.assemblyInputBuffer,
      packagingInputBuffer: this.packagingInputBuffer,
      findings: this.findings,
      timelineEvents: this.timelineEvents,
      interventions: this.interventions,
      nextItemId: this.nextItemId,
      nextEventId: this.nextEventId,
    })) as FactorySaveData;
  }

  public restoreFromSaveData(raw: unknown): boolean {
    if (!raw || typeof raw !== 'object') return false;
    const data = raw as Partial<FactorySaveData>;
    if (!data.machines || !data.management || !data.clock) return false;

    this.clock.elapsedMin = typeof data.clock.elapsedMin === 'number' ? data.clock.elapsedMin : 0;
    this.clock.speed = data.clock.speed ?? 1;
    if (typeof data.clock.durationMin === 'number') this.clock.durationMin = Math.max(480, data.clock.durationMin);

    this.machines = data.machines;
    // Compatibilidade retroativa com saves sem os campos estruturais novos
    const defaults = createInitialMachines();
    for (const id of ['press', 'assembly', 'packaging'] as MachineId[]) {
      const m = this.machines[id];
      const d = defaults[id];
      if (!m) {
        this.machines[id] = d;
        continue;
      }
      m.machineType = m.machineType ?? d.machineType;
      m.lineId = m.lineId ?? d.lineId;
      m.position = m.position ?? d.position;
      m.orientationDeg = m.orientationDeg ?? d.orientationDeg;
      m.capacity = m.capacity ?? d.capacity;
      m.localInputStock = m.localInputStock ?? 0;
      m.localOutputStock = m.localOutputStock ?? 0;
    }

    if (data.workers) this.workers = data.workers;
    if (data.incident) this.incident = data.incident;
    if (data.factoryIssues) this.factoryIssues = data.factoryIssues;
    this.management = data.management;
    if (!Array.isArray(this.management.installedAuxMachines)) {
      this.management.installedAuxMachines = [];
    }
    for (const aux of this.management.installedAuxMachines) {
      aux.machineType = aux.machineType ?? aux.type;
      aux.lineId = aux.lineId ?? `LINE-P${aux.wingIndex + 1}-${aux.gridY + 1}`;
      if (!aux.position) {
        const r = getMachineWorldRect(aux.wingIndex, aux.gridX, aux.gridY, aux.footprintW, aux.footprintH);
        aux.position = { x: Number((r.x + r.w * 0.5).toFixed(2)), y: Number((r.y + r.d * 0.5).toFixed(2)) };
      }
      aux.orientationDeg = aux.orientationDeg ?? (aux.gridY === 0 ? 0 : 180);
      aux.capacity = aux.capacity ?? aux.footprintW * aux.footprintH * 8;
      aux.localInputStock = aux.localInputStock ?? 0;
      aux.localOutputStock = aux.localOutputStock ?? 0;
      if (aux.assignedEmployeeId === undefined) aux.assignedEmployeeId = null;
    }

    if (Array.isArray(data.orders)) this.orders = data.orders;
    if (typeof data.goodPacked === 'number') this.goodPacked = data.goodPacked;
    if (typeof data.defectivePacked === 'number') this.defectivePacked = data.defectivePacked;
    if (typeof data.scrappedAtAssembly === 'number') this.scrappedAtAssembly = data.scrappedAtAssembly;
    if (Array.isArray(data.belt1)) this.belt1 = data.belt1;
    if (Array.isArray(data.belt2)) this.belt2 = data.belt2;
    if (Array.isArray(data.assemblyInputBuffer)) this.assemblyInputBuffer = data.assemblyInputBuffer;
    if (Array.isArray(data.packagingInputBuffer)) this.packagingInputBuffer = data.packagingInputBuffer;
    if (data.findings) this.findings = data.findings;
    if (Array.isArray(data.timelineEvents)) this.timelineEvents = data.timelineEvents;
    if (Array.isArray(data.interventions)) this.interventions = data.interventions;
    if (typeof data.nextItemId === 'number') this.nextItemId = data.nextItemId;
    if (typeof data.nextEventId === 'number') this.nextEventId = data.nextEventId;
    return true;
  }

  public getSnapshot(): SimulationSnapshot {
    this.syncMainMachinesLocalStocks();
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
