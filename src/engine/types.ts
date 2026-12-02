export type MachineId = 'press' | 'assembly' | 'packaging';
export type WorkerId = 'marcos' | 'clara' | 'tiago';

export type MachineStatus =
  | 'RUNNING'
  | 'STARVED'
  | 'NO_MATERIAL'
  | 'BLOCKED'
  | 'ADJUSTING'
  | 'MAINTENANCE';

export type InvestigationTool =
  | 'observe'
  | 'inspect'
  | 'history'
  | 'quality'
  | 'talk';

export type InterventionType = 'maintenance' | 'quick_adjust' | 'replace_tape' | 'continue';

export type SpeedMultiplier = 1 | 3;

export type GamePhase = 'title' | 'playing' | 'gameover';

export type FacilityType = 'locker_room' | 'cafeteria' | 'rest_area' | 'vending' | 'admin_office' | 'warehouse' | 'loading_dock' | 'hr_office' | 'sales_office' | 'research_office' | 'quality_lab' | 'marketing_office' | 'rd_lab' | 'training_center' | 'recreation_area' | 'spare_machine' | 'production_hall';
export type ContractKind = 'purchase' | 'sale';
export type ContractStatus = 'offered' | 'active' | 'completed' | 'expired' | 'failed';
export type EmployeeRole = 'operator' | 'mechanic' | 'supervisor' | 'manager' | 'cleaner' | 'hr' | 'sales' | 'researcher' | 'quality' | 'marketer' | 'engineer' | 'trainer';
export type AccountingCategory = 'capital' | 'revenue' | 'payroll' | 'fgts' | 'severance' | 'investment' | 'purchase' | 'logistics' | 'maintenance' | 'penalty' | 'utilities' | 'recruitment' | 'overtime' | 'bonus' | 'training' | 'promotion' | 'marketing' | 'tax';
export type LogisticsStopId = 'supplier_steel' | 'supplier_supplies' | 'client_aurora' | 'client_rede';
export type ProductId = 'basic_component' | 'reinforced_panel' | 'precision_assembly' | 'automotive_module' | 'smart_enclosure';
export type MaintenanceProvider = 'internal' | 'outsourced';
export type MaintenanceFallback = 'stop' | 'manual' | 'backup';
export interface NightMaintenanceJob { machineId: MachineId; provider: MaintenanceProvider; fallback: MaintenanceFallback; durationMin: number; cost: number; scheduledAtMin: number; }

export type InterviewTopic = 'experience' | 'problem_solving' | 'teamwork' | 'pressure';
export type TrainingCourseId = 'machine_operation' | 'quality_basics' | 'maintenance_safety' | 'leadership' | 'process_improvement' | 'painting_finishing';
export type ResearchProjectId = 'cycle_optimization' | 'defect_prevention' | 'preventive_maintenance' | 'material_efficiency';
export type ProductResearchId = 'prod_automotive_module' | 'prod_smart_enclosure';
export type EquipmentTechId = 'tech_electrostatic_painting' | 'tech_robotic_finishing';
export type MachineModelId =
  | 'press_std'
  | 'press_servo'
  | 'press_cnc'
  | 'assembly_std'
  | 'assembly_semi'
  | 'assembly_robot'
  | 'packaging_std'
  | 'packaging_auto'
  | 'packaging_highspeed';
export type AuxMachineType = 'aux_cnc_cell' | 'aux_assembly_cell' | 'aux_compact_line' | 'aux_paint_booth' | 'aux_paint_auto';

export interface FactoryHall {
  id: string;
  facilityId: string;
  wingIndex: number;
  name: string;
  shortName: string;
  gridCols: number;
  gridRows: number;
  operational: boolean;
  constructionRemainingMin: number;
  assignedProductId?: ProductId;
}

export interface InstalledAuxMachine {
  id: string;
  type: AuxMachineType;
  code: string;
  name: string;
  bayIndex: number;
  hallId: string;
  wingIndex: number;
  gridX: number;
  gridY: number;
  footprintW: number;
  footprintH: number;
  status: 'INSTALLING' | 'RUNNING' | 'NO_MATERIAL' | 'BLOCKED' | 'MAINTENANCE';
  installDurationMin: number;
  installRemainingMin: number;
  cycleDurationMin: number;
  cycleProgress: number;
  wear: number;
  condition: number;
  downtimeRemainingMin: number;
  totalProcessed: number;
  defectsGenerated: number;
  powerCostPerShift: number;
  faultKind?: SpontaneousFaultKind | null;
  paintFinishValueBonus?: number;
}

export type CompetencyId =
  | 'operation'
  | 'maintenance'
  | 'leadership'
  | 'people_management'
  | 'organization'
  | 'communication'
  | 'analysis'
  | 'technical_knowledge'
  | 'quality'
  | 'safety'
  | 'negotiation'
  | 'creativity'
  | 'training'
  | 'commercial';

export type EmployeeCompetencies = Record<CompetencyId, number>;

export type EmployeeActivityType =
  | 'production'
  | 'maintenance'
  | 'supervision'
  | 'hr'
  | 'quality'
  | 'training'
  | 'management'
  | 'sales'
  | 'research'
  | 'cleaning'
  | 'safety_prevention'
  | 'commissioning';

export type EmployeeWorkStatus = 'working' | 'incident' | 'medical_leave' | 'returning';

export interface MedicalLeaveRecord {
  incidentId?: string;
  reason: string;
  startedAtMin: number;
  expectedReturnAtMin: number;
  returningUntilMin: number;
  certificatePresented: boolean;
  shiftsUnavailable: number;
}

export type BehaviorEvidenceKind =
  | 'absence_from_station'
  | 'extended_break'
  | 'inconsistent_story'
  | 'claimed_unperformed_task'
  | 'hid_error'
  | 'proactive_alert'
  | 'helped_colleague'
  | 'steady_unsupervised_work'
  | 'pressure_friction'
  | 'safety_prevention';

export interface BehaviorEvidenceEntry {
  id: string;
  kind: BehaviorEvidenceKind;
  timeMin: number;
  observedByEmployeeId?: string;
  observedByRole?: EmployeeRole;
  summary: string;
  machineId?: MachineId;
  verified?: boolean;
}

export type UnderlyingSituationCause =
  | 'fatigue'
  | 'illness'
  | 'personal_issue'
  | 'technical_difficulty'
  | 'faulty_machine'
  | 'low_motivation'
  | 'slacking'
  | 'dishonesty';

export interface SituationInterpretation {
  id: string;
  employeeId: string;
  observerId?: string;
  observerRole: EmployeeRole | 'player';
  timeMin: number;
  apparentSummary: string;
  apparentCause: UnderlyingSituationCause;
  trueCause: UnderlyingSituationCause;
  misinterpreted: boolean;
  possibleAlternativeCauses: UnderlyingSituationCause[];
}

export type IncidentCauseFactorKind =
  | 'machine_condition'
  | 'employee_behavior'
  | 'low_competency'
  | 'fatigue_condition'
  | 'supervision_gap'
  | 'procedure_skip'
  | 'environment';

export interface IncidentCauseFactor {
  kind: IncidentCauseFactorKind;
  weight: number;
  description: string;
}

export interface SafetyRiskAssessment {
  riskScore: number;
  riskLevel: 'low' | 'elevated' | 'high' | 'critical';
  factors: IncidentCauseFactor[];
  preventedBySupervisor: boolean;
  preventedByEmployee: boolean;
  preventingEmployeeId?: string;
  causalSummary: string;
}

export interface WorkplaceIncident {
  id: string;
  kind: 'near_miss' | 'minor_injury' | 'operational_accident' | 'medical_issue';
  employeeId: string;
  machineId?: MachineId;
  occurredAtMin: number;
  causalChain: IncidentCauseFactor[];
  prevented: boolean;
  preventedByEmployeeId?: string;
  resultedInLeave: boolean;
  resolved: boolean;
  summary: string;
}

export interface CandidateState {
  id: string;
  name: string;
  experienceYears: number;
  knowledge: number;
  skill: number;
  reliability: number;
  initiative: number;
  loyalty: number;
  preferredRole: EmployeeRole;
  competencies?: EmployeeCompetencies;
  personality?: WorkerPersonality;
  interviewed: InterviewTopic[];
  revealed: Partial<Record<InterviewTopic, string>>;
  availableUntilMin: number;
}

export interface TrainingAssignment {
  id: string;
  employeeId: string;
  courseId: TrainingCourseId;
  courseName: string;
  durationMin: number;
  remainingMin: number;
  cost: number;
  skillGain: number;
  knowledgeGain: number;
  competencyGains?: Partial<Record<CompetencyId, number>>;
  certification: string;
  startedAtMin: number;
}


export interface BeltItem {
  id: number;
  productId: ProductId;
  progress: number; // 0..1 along belt
  defective: boolean;
  skewAngle: number; // subtle visual misalignment when defective
}

export type CommissioningAffects = 'wear' | 'quality' | 'both';

export interface CommissioningItemState {
  id: string;
  name: string;
  done: boolean;
  required: boolean;
  weight: number;
  affects: CommissioningAffects;
  durationMin: number;
}

export type MachineUpgradeCategory = 'comfort' | 'performance';

export type MachineUpgradeId =
  | 'comfort_ac'
  | 'comfort_seat'
  | 'comfort_grip'
  | 'comfort_lumbar'
  | 'perf_guides'
  | 'perf_optical_sensor'
  | 'perf_auto_lube'
  | 'perf_damper'
  | 'perf_belt';

export interface MaintenanceRecord {
  timestampLabel: string;
  note: string;
  kind: 'past' | 'shift_auto' | 'intervention';
  dateLabel?: string;
  employee?: string;
  action?: string;
  result?: string;
}

export interface MachineState {
  id: MachineId;
  code: string;
  name: string;
  sectorName: string;
  workerId: WorkerId;
  assignedEmployeeId: string | null;
  status: MachineStatus;
  cycleDurationMin: number;
  cycleProgress: number;
  downtimeRemainingMin: number;
  pendingIntervention: 'maintenance' | 'quick_adjust' | 'replace_tape' | null;
  conservation: number; // 0..100
  wear: number; // 0..100
  temperature: number; // °C
  vibration: number; // mm/s
  efficiency: number; // 0..100
  productionQuality: number; // 0..100
  maintenanceHistory: MaintenanceRecord[];
  commissioningChecklist: CommissioningItemState[];
  activeCommissioningItemId: string | null;
  installedUpgrades: MachineUpgradeId[];
  lastMaintenanceAtMin: number | null;
  lastMaintenanceSummary: string | null;
  productionTimestamps: number[];
  actualUnitsPerHour: number;
  targetUnitsPerHour: number;
  totalProcessed: number;
  defectsGenerated: number;
  scrappedCount: number;
  jammedAnimTimer: number;
  lastCycleBurstAt: number;
  starvedAccumulatorMin: number;
  starvedLogEmitted: boolean;
  jamLogEmitted: boolean;
  modelId: MachineModelId;
  modelTier: 1 | 2 | 3;
  installDurationMin: number;
  installRemainingMin: number;
  speedMultiplier: number;
  qualityBonus: number;
  wearMultiplier: number;
  powerCostPerShift: number;
  spontaneousFault: SpontaneousFaultState | null;
  commissioningStalled: boolean;
  commissioningStallReason: string | null;
}

export type SpontaneousFaultKind = 'bearing_knock' | 'pressure_surge' | 'sensor_drift' | 'belt_slip';

export interface SpontaneousFaultState {
  kind: SpontaneousFaultKind;
  severity: number; // 0..1
  occurredAtMin: number;
  discoveredByPlayer: boolean;
}

export type WorkerPersonality =
  | 'calm'
  | 'grumpy'
  | 'ambitious'
  | 'slacker'
  | 'meticulous'
  | 'talkative'
  | 'dedicated'
  | 'distracted'
  | 'gossip'
  | 'sycophant'
  | 'sincere'
  | 'liar'
  | 'explosive'
  | 'insecure'
  | 'competitive'
  | 'responsible'
  | 'proactive'
  | 'balanced'
  | 'honest'
  | 'manipulative'
  | 'collaborative';

export interface OperatorCondition {
  hunger: number;      // 0..100 (internal only, never bar-rendered)
  sleep: number;       // 0..100
  bathroom: number;    // 0..100
  stress: number;      // 0..100
  discomfort: number;  // 0..100
  motivation: number;  // 0..100
  warningsCount: number;
  environment: number; // 0..100
}

export type WorkerBehavior =
  | 'working'
  | 'checking_belt'
  | 'inspecting_scrap'
  | 'looking_upstream'
  | 'repairing'
  | 'checking_clipboard'
  | 'coffee_break'
  | 'chatting'
  | 'bathroom'
  | 'resting'
  | 'napping'
  | 'slacking'
  | 'wandering'
  | 'loitering'
  | 'seeking_colleague'
  | 'refusing'
  | 'complaining'
  | 'training'
  | 'day_off'
  | 'medical_leave';

export interface EmployeeBubble {
  text: string;
  kind: 'alert' | 'complaint' | 'gossip' | 'request' | 'chatter';
  unreliable: boolean;
  targetMachineId?: MachineId;
  aboutEmployeeId?: string;
  createdAtMin: number;
  expiresAtMin: number;
}

export interface EmployeeHistoryEntry {
  timeLabel: string;
  event: string;
}

export interface WorkerState {
  id: WorkerId;
  name: string;
  role: string;
  machineId: MachineId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facingAngle: number;
  walkCycle: number;
  behavior: WorkerBehavior;
  behaviorTimerMin: number;
  concernLevel: number; // 0..1
  competence: number;
  initiative: number;
  reliability: number;
  communication: number;
  personality: WorkerPersonality;
  condition: OperatorCondition;
  pressuredUntilMin: number;
  restBreakUntilMin: number;
  onDayOff: boolean;
  pendingRequest: 'day_off' | 'raise' | null;
  lastDialogue: string | null;
  rememberedObservations: string[];
  lastBreakAtMin?: number;
  activeBubble?: EmployeeBubble | null;
}

export interface IncidentState {
  misalignment: number; // 0..100
  stage: 0 | 1 | 2 | 3 | 4;
  rootCauseFixed: boolean;
  adjustHoldRemainingMin: number;
  quickAdjustCount: number;
  pressFirstDefectTimeMin: number | null;
  assemblyFirstDefectTimeMin: number | null;
  packagingStarvedTimeMin: number | null;
  telemetry0842Emitted: boolean;
  telemetry0924Emitted: boolean;
  telemetry1018Emitted: boolean;
  stage1EventEmitted: boolean;
  stage2EventEmitted: boolean;
  stage3EventEmitted: boolean;
  stage4EventEmitted: boolean;
}


export interface FactoryIssues {
  assemblyLeak: number;
  assemblyLeakHoldMin: number;
  assemblyLeakFixed: boolean;
  assemblyLeakSignalEmitted: boolean;
  assemblyLeakImpactEmitted: boolean;
  assemblyLeakSevereEmitted: boolean;
  assemblyLeakSignalTimeMin: number | null;
  packagingBearingWear: number;
  packagingBearingHoldMin: number;
  packagingBearingFixed: boolean;
  packagingBearingSignalEmitted: boolean;
  packagingBearingImpactEmitted: boolean;
  packagingBearingSevereEmitted: boolean;
  packagingBearingSignalTimeMin: number | null;
  tapeCapacity: number;
  tapeRemaining: number;
  spareTapeRolls: number;
  tapeLowEmitted: boolean;
  tapeLowTimeMin: number | null;
  tapeOutEmitted: boolean;
  tapeOutTimeMin: number | null;
  packagingSealDefects: number;
  packagingSealDefectEmitted: boolean;
}

export interface ActiveInvestigation {
  machineId: MachineId;
  tool: InvestigationTool;
  elapsedMin: number;
  durationMin: number;
}

export interface InvestigationFinding {
  tool: InvestigationTool;
  machineId: MachineId;
  capturedAtMin: number;
  title: string;
  summary: string;
  details: string[];
}

export interface OrderState {
  id: string;
  name: string;
  targetUnits: number;
  cumulativeThreshold: number;
  deadlineMin: number;
  completedAtMin: number | null;
}

export interface TimelineEvent {
  id: string;
  timeMin: number;
  category:
    | 'factory_hidden'
    | 'clue'
    | 'player_investigation'
    | 'player_intervention'
    | 'order'
    | 'management'
    | 'contract'
    | 'logistics';
  title: string;
  description: string;
  machineId?: MachineId;
}

export interface InterventionRecord {
  timeMin: number;
  machineId: MachineId;
  machineLabel: string;
  type: InterventionType;
  completedAtMin: number | null;
  outcomeNote: string;
}

export interface DiagnosticAssessmentItem {
  id: string;
  title: string;
  status: 'identified' | 'missed' | 'partial';
  explanation: string;
}

export interface ShiftReport {
  totalProduced: number;
  goodBoxes: number;
  defectiveBoxes: number;
  scrappedAtAssembly: number;
  defectRatePercent: number;
  orders: Array<{
    id: string;
    name: string;
    targetUnits: number;
    deliveredUnits: number;
    deadlineMin: number;
    completedAtMin: number | null;
    onTime: boolean;
  }>;
  identifiedIssues: DiagnosticAssessmentItem[];
  missedIssues: DiagnosticAssessmentItem[];
  decisions: InterventionRecord[];
  timeline: TimelineEvent[];
  rootCauseSummary: string;
  availableCluesSummary: string[];
  investigationTimeMin: number;
  interventionTimeMin: number;
  managementSummary: {
    cashEnd: number;
    rawMaterial: number;
    finishedGoods: number;
    reputation: number;
    workerMorale: number;
    workerFatigue: number;
    completedContracts: number;
    failedContracts: number;
    facilities: string[];
    employees: number;
    shiftCount: number;
    totalPayroll: number;
    totalRevenue: number;
    totalExpenses: number;
    severancePaid: number;
    companyDay: number;
    averageSkill: number;
    averageKnowledge: number;
    overtimeCost: number;
    bonuses: number;
    trainingCost: number;
    promotions: number;
    hires: number;
    departures: number;
    defectsCaught: number;
    researchPoints: number;
  };
}

export interface VisualPulse {
  active: boolean;
  kind: 'press_stroke' | 'oil_puff' | 'scrap_toss' | 'box_done' | 'spark' | 'paint_mist';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ageSec: number;
  maxAgeSec: number;
  intense: boolean;
}

export interface FacilityState {
  id: string;
  type: FacilityType;
  name: string;
  level: number;
  condition: number;
  constructionRemainingMin: number;
  repairRemainingMin: number;
  issue: string | null;
  issueSeverity: number;
}

export interface ContractOffer {
  id: string;
  kind: ContractKind;
  partner: string;
  title: string;
  routeStop: LogisticsStopId;
  units: number;
  unitPrice: number;
  expiresAtMin: number;
  deadlineMin: number;
  leadTimeMin: number;
  penaltyPerUnit: number;
  description: string;
  productId: ProductId;
}

export interface ContractState extends ContractOffer {
  status: ContractStatus;
  acceptedAtMin: number;
  deliveredUnits: number;
  paymentTotal: number;
  extensionUsed: boolean;
}

export interface LogisticsTripState {
  active: boolean;
  stopIndex: number;
  remainingMin: number;
  phase: 'travel' | 'service' | 'return';
  currentStop: LogisticsStopId | null;
  deliveredAtStops: number;
  operatingCost: number;
}


export type SparePartId =
  | 'belt'
  | 'bearing'
  | 'sensor'
  | 'fuse'
  | 'gear'
  | 'hose'
  | 'lubricant'
  | 'servo_kit'
  | 'cnc_pneumatic_kit'
  | 'seal_pro_kit';

export type SpecialToolId =
  | 'torque_wrench'
  | 'vibration_analyzer'
  | 'cnc_diagnostic_scanner'
  | 'thermal_camera';

export type MaintenanceCallSource =
  | 'operator'
  | 'supervisor'
  | 'preventive'
  | 'mechanic_round'
  | 'player';

export type MaintenancePriority = 'emergency' | 'corrective' | 'preventive';

export type MaintenanceStage =
  | 'queued'
  | 'dispatching'
  | 'inspecting'
  | 'fetching_parts'
  | 'awaiting_parts'
  | 'awaiting_qualification'
  | 'repairing'
  | 'testing'
  | 'released'
  | 'aborted_false_alarm'
  | 'outsourced_pending';

export type MaintenanceFaultCategory =
  | 'press_misalignment'
  | 'assembly_air_leak'
  | 'packaging_bearing'
  | 'bearing_knock'
  | 'pressure_surge'
  | 'sensor_drift'
  | 'belt_slip'
  | 'electrical_fuse'
  | 'preventive_wear'
  | 'false_alarm';

export type FalseAlarmReason =
  | 'normal_noise'
  | 'worker_exaggeration'
  | 'sensor_glitch'
  | 'transient_load'
  | 'worker_excuse';

export interface MaintenanceTicket {
  id: string;
  targetKind: 'main' | 'aux';
  machineId?: MachineId;
  auxMachineId?: string;
  targetCode: string;
  targetName: string;
  source: MaintenanceCallSource;
  callerEmployeeId?: string;
  callerName: string;
  priority: MaintenancePriority;
  isMachineStopped: boolean;
  isFalseAlarm: boolean;
  falseAlarmReason?: FalseAlarmReason;
  trueFault: MaintenanceFaultCategory;
  diagnosedFault?: MaintenanceFaultCategory;
  wrongDiagnosis: boolean;
  isRework: boolean;
  reworkOfTicketId?: string;
  assignedMechanicId: string | null;
  stage: MaintenanceStage;
  visibleAction: string;
  stageElapsedMin: number;
  stageDurationMin: number;
  repairSteps: string[];
  repairStepIndex: number;
  requiredParts: Array<{ partId: SparePartId; qty: number }>;
  partsConsumed: Array<{ partId: SparePartId; qty: number }>;
  requiredToolId?: SpecialToolId;
  requiredCertification?: string;
  workaroundAvailable: boolean;
  workaroundApproved: boolean;
  isFakingWork: boolean;
  fakingMinutesAccum: number;
  fakeCompleted: boolean;
  supervisorChecked: boolean;
  supervisorFlagged: boolean;
  createdAtMin: number;
  startedAtMin: number | null;
  completedAtMin: number | null;
  outsourcedRemainingMin: number;
  notes: string[];
}

export interface CallerCredibilityRecord {
  callerKey: string;
  callerName: string;
  totalCalls: number;
  confirmedCalls: number;
  falseAlarms: number;
  lastCallAtMin: number;
  lastOutcome: 'confirmed' | 'false_alarm';
}

export interface MaintenanceServiceLog {
  id: string;
  ticketId: string;
  targetCode: string;
  targetName: string;
  machineId?: MachineId;
  auxMachineId?: string;
  source: MaintenanceCallSource;
  callerName: string;
  responsibleEmployeeId?: string;
  responsibleName: string;
  diagnosisLabel: string;
  diagnosisAccurate: boolean;
  isFalseAlarm: boolean;
  falseAlarmReason?: FalseAlarmReason;
  workaroundUsed: boolean;
  partsUsed: Array<{ partId: SparePartId; qty: number }>;
  toolUsed?: SpecialToolId;
  startedAtMin: number;
  completedAtMin: number;
  durationMin: number;
  outcome:
    | 'repaired'
    | 'false_alarm'
    | 'wrong_diagnosis'
    | 'workaround'
    | 'fake_completed'
    | 'outsourced';
  reworkTriggered: boolean;
  supervisorNote?: string;
}

export type EmployeeBehavior =
  | 'working'
  | 'coffee_break'
  | 'chatting'
  | 'bathroom'
  | 'resting'
  | 'napping'
  | 'slacking'
  | 'wandering'
  | 'loitering'
  | 'seeking_colleague'
  | 'refusing'
  | 'complaining'
  | 'training'
  | 'day_off'
  | 'medical_leave';

export interface EmployeeState {
  id: string;
  name: string;
  hiredRole: EmployeeRole;
  role: EmployeeRole;
  assignedMachineId: MachineId | null;
  shift: 1 | 2 | 3;
  salaryPerShift: number;
  hiredAtMin: number;
  fgtsBalance: number;
  shiftsWorked: number;
  active: boolean;
  linkedWorkerId?: WorkerId;
  experienceYears: number;
  /** Internal legacy shadow of weighted role competency; never expose raw % in UI. */
  knowledge: number;
  /** Internal legacy shadow of weighted role competency; never expose raw % in UI. */
  skill: number;
  competencies: EmployeeCompetencies;
  reliability: number;
  initiative: number;
  loyalty: number;
  promotionLevel: number;
  overtimeUntilMin: number;
  certifications: string[];
  warnings: number[];
  hrCaseOpen: boolean;
  personality: WorkerPersonality;
  condition: OperatorCondition;
  workStatus: EmployeeWorkStatus;
  medicalLeave: MedicalLeaveRecord | null;
  behaviorEvidence: BehaviorEvidenceEntry[];
  roleExperienceMin?: Partial<Record<EmployeeRole, number>>;
  pressuredUntilMin: number;
  restBreakUntilMin: number;
  refusingUntilMin: number;
  pressureCountToday: number;
  onDayOff: boolean;
  pendingRequest: 'day_off' | 'raise' | null;
  lastDialogue: string | null;
  history: EmployeeHistoryEntry[];
  activeBubble: EmployeeBubble | null;
  nextBubbleAtMin: number;
  colleagueTargetId?: string | null;
  breakBehavior?: EmployeeBehavior;
  breakStartedAtMin?: number;
  nextBreakAtMin?: number;
  worldX?: number;
  worldY?: number;
  walkCycle?: number;
  facingAngle?: number;
  mechanicActionLabel?: string | null;
  mechanicTargetX?: number;
  mechanicTargetY?: number;
  activeTicketId?: string | null;
  lastRoundAtMin?: number;
  maintenanceTasksCompleted?: number;
}

export interface AccountingEntry {
  id: string;
  timeMin: number;
  category: AccountingCategory;
  description: string;
  amount: number;
  balanceAfter: number;
}

export interface ManagementState {
  cash: number;
  rawMaterial: number;
  finishedGoods: number;
  expansionLevel: number;
  expansionRemainingMin: number;
  expansionTargetLevel: number;
  facilities: FacilityState[];
  offers: ContractOffer[];
  contracts: ContractState[];
  route: LogisticsStopId[];
  trip: LogisticsTripState;
  vehicleAvailable: boolean;
  workerFatigue: number;
  workerMorale: number;
  adminBacklog: number;
  reputation: number;
  productivityMultiplier: number;
  nextFacilityId: number;
  nextOfferId: number;
  lastOfferRefreshMin: number;
  rawMaterialLowEmitted: boolean;
  rawMaterialEmptyEmitted: boolean;
  shiftCount: 1 | 2 | 3;
  activeShift: 1 | 2 | 3;
  employees: EmployeeState[];
  ledger: AccountingEntry[];
  nextEmployeeId: number;
  nextLedgerId: number;
  lastPayrollShift: number;
  operatorsOnDuty: number;
  mechanicsOnDuty: number;
  supervisorsOnDuty: number;
  managersOnDuty: number;
  cleanersOnDuty: number;
  staffingMultiplier: number;
  totalPayroll: number;
  totalFgts: number;
  totalRevenue: number;
  totalExpenses: number;
  totalSeverancePaid: number;
  currentTimeMin: number;
  companyDay: number;
  totalElapsedMin: number;
  lastDayDurationMin: number;
  candidates: CandidateState[];
  nextCandidateId: number;
  trainingAssignments: TrainingAssignment[];
  researchPoints: number;
  activeResearch: ResearchProjectId | null;
  researchProgress: number;
  completedResearch: ResearchProjectId[];
  averageSkill: number;
  averageKnowledge: number;
  overtimeUntilMin: number;
  overtimeCostToday: number;
  bonusPaidToday: number;
  trainingCostToday: number;
  promotionsToday: number;
  hiresToday: number;
  departuresToday: number;
  lastTurnoverCheckShift: number;
  lastCandidateRefreshMin: number;
  lastTaxDay: number;
  qualityInspections: number;
  defectsCaught: number;
  currentProduct: ProductId;
  finishedGoodsByProduct: Record<ProductId, number>;
  productionSetupRemainingMin: number;
  pendingNightMaintenance: NightMaintenanceJob[];
  maintenanceFallback: Record<MachineId, MaintenanceFallback>;
  supervisorAlertFlags: string[];
  installedAuxMachines: InstalledAuxMachine[];
  nextAuxMachineId: number;
  unlockedProducts: ProductId[];
  activeProductResearch: ProductResearchId | null;
  productResearchProgress: number;
  completedProductResearch: ProductResearchId[];
  unlockedTech: EquipmentTechId[];
  activeTechResearch: EquipmentTechId | null;
  techResearchProgress: number;
  completedTechResearch: EquipmentTechId[];
  paintCoatedUnitsToday: number;
  spareParts: Record<SparePartId, number>;
  ownedSpecialTools: SpecialToolId[];
  maintenanceTickets: MaintenanceTicket[];
  maintenanceLogs: MaintenanceServiceLog[];
  callerCredibility: Record<string, CallerCredibilityRecord>;
  nextTicketSeq: number;
  safetyIncidents: WorkplaceIncident[];
  situationInterpretations: SituationInterpretation[];
}

export interface SimulationSnapshot {
  elapsedMin: number;
  shiftDurationMin: number;
  speed: SpeedMultiplier;
  isFinished: boolean;
  machines: Record<MachineId, MachineState>;
  workers: Record<WorkerId, WorkerState>;
  belt1Count: number;
  belt2Count: number;
  assemblyBufferCount: number;
  packagingBufferCount: number;
  goodPacked: number;
  defectivePacked: number;
  scrappedAtAssembly: number;
  orders: OrderState[];
  activeInvestigation: ActiveInvestigation | null;
  findings: Partial<
    Record<MachineId, Partial<Record<InvestigationTool, InvestigationFinding>>>
  >;
  lastInterventionTimeByMachine: Partial<Record<MachineId, number>>;
  factoryIssues: FactoryIssues;
  management: ManagementState;
}
