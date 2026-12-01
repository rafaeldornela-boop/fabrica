export type MachineId = 'press' | 'assembly' | 'packaging';
export type WorkerId = 'marcos' | 'clara' | 'tiago';

export type MachineStatus =
  | 'RUNNING'
  | 'STARVED'
  | 'BLOCKED'
  | 'ADJUSTING'
  | 'MAINTENANCE';

export type InvestigationTool =
  | 'observe'
  | 'inspect'
  | 'history'
  | 'quality'
  | 'talk';

export type InterventionType = 'maintenance' | 'quick_adjust' | 'continue';

export type SpeedMultiplier = 1 | 3;

export type GamePhase = 'title' | 'playing' | 'gameover';

export interface BeltItem {
  id: number;
  progress: number; // 0..1 along belt
  defective: boolean;
  skewAngle: number; // subtle visual misalignment when defective
}

export interface MaintenanceRecord {
  timestampLabel: string;
  note: string;
  kind: 'past' | 'shift_auto' | 'intervention';
}

export interface MachineState {
  id: MachineId;
  code: string;
  name: string;
  sectorName: string;
  workerId: WorkerId;
  status: MachineStatus;
  cycleDurationMin: number;
  cycleProgress: number;
  downtimeRemainingMin: number;
  pendingIntervention: 'maintenance' | 'quick_adjust' | null;
  conservation: number; // 0..100
  wear: number; // 0..100
  temperature: number; // °C
  vibration: number; // mm/s
  efficiency: number; // 0..100
  productionQuality: number; // 0..100
  maintenanceHistory: MaintenanceRecord[];
  totalProcessed: number;
  defectsGenerated: number;
  scrappedCount: number;
  jammedAnimTimer: number;
  lastCycleBurstAt: number;
  starvedAccumulatorMin: number;
  starvedLogEmitted: boolean;
  jamLogEmitted: boolean;
}

export type WorkerBehavior =
  | 'working'
  | 'checking_belt'
  | 'inspecting_scrap'
  | 'looking_upstream'
  | 'repairing'
  | 'checking_clipboard';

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
    | 'order';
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
}

export interface VisualPulse {
  active: boolean;
  kind: 'press_stroke' | 'oil_puff' | 'scrap_toss' | 'box_done' | 'spark';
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
}
