import React, { useEffect, useState } from 'react';
import { SelectedEntity } from '../canvas/factoryRenderer';
import {
  AUX_MACHINE_CATALOG,
  computeCommissioningPenalties,
  computeMachineUpgradeModifiers,
  getAuxMachineDefinition,
  getMachineModel,
  MACHINE_UPGRADE_CATALOG,
} from '../engine/equipmentCatalog';
import {
  canPlaceMachineInHall,
  formatGridCoord,
  getAllModularHalls,
  getHallOccupancyStats,
  getOperationalHalls,
} from '../engine/factoryLayout';
import {
  estimateLogisticsRoute,
  estimateSeverance,
  isRoleAvailableForSwitch,
  LOGISTICS_STOPS,
  STAFF_ROLE_DEFINITIONS,
  TRAINING_COURSES,
} from '../engine/factoryManagement';
import {
  formatDurationMin,
  formatMachineStatus,
  formatShiftTime,
  getStatusTone,
  getToolLabel,
} from '../engine/formatters';
import {
  getActiveCheckHint,
  getToolDescription,
  INVESTIGATION_DURATIONS_MIN,
} from '../engine/investigationSystem';
import {
  formatCallerCredibilityNote,
  getCallSourceLabel,
  getFaultDisplayName,
  getMaintenanceStageLabel,
  getSparePartDefinition,
  getSpecialToolDefinition,
  sortTicketsByPriority,
} from '../engine/maintenanceSystem';
import {
  QA_CAUSE_LABELS,
  QA_OUTCOME_LABELS,
} from '../engine/qualitySystem';
import {
  WAREHOUSE_CATALOG,
  WAREHOUSE_ZONE_LABELS,
} from '../engine/warehouseSystem';
import {
  AuxMachineType,
  EmployeeBehavior,
  EmployeeRole,
  InterventionType,
  InvestigationTool,
  MachineId,
  MachineUpgradeId,
  MaintenancePriority,
  SimulationSnapshot,
  SparePartId,
  SpecialToolId,
  TrainingCourseId,
  WarehouseHistoryType,
  WarehouseInboundStatus,
  WarehouseItemId,
  WarehouseRequestPriority,
  WarehouseRequestStatus,
  WorkerBehavior,
  WorkerId,
} from '../engine/types';
import {
  getEmployeeBehaviorLabel,
} from '../engine/workers';
import {
  AlertTriangleIcon,
  BellIcon,
  BuildingIcon,
  ChatWorkerIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClipboardIcon,
  CloseIcon,
  CogIcon,
  EyeIcon,
  GaugeIcon,
  LayersIcon,
  PackageIcon,
  PlayIcon,
  QualityCheckIcon,
  TruckIcon,
  UserHardhatIcon,
  WrenchIcon,
} from './Icons';

export type ManagementTabId =
  | 'structure'
  | 'people'
  | 'production'
  | 'maintenance'
  | 'development'
  | 'contracts'
  | 'logistics'
  | 'accounting';

interface ContextualSheetProps {
  entity: SelectedEntity;
  snapshot: SimulationSnapshot;
  initialToolFocus?: InvestigationTool | null;
  onStartInvestigation: (machineId: MachineId, tool: InvestigationTool) => void;
  onCancelInvestigation: () => void;
  onApplyIntervention: (machineId: MachineId, type: InterventionType) => void;
  onStartCommissioningItem: (machineId: MachineId, itemId: string) => void;
  onGuideCommissioning: (machineId: MachineId) => void;
  onFollowUpCommissioning: (machineId: MachineId) => void;
  onBuyMachineUpgrade: (machineId: MachineId, upgradeId: MachineUpgradeId) => void;
  onCallWorkerBack: (workerId: WorkerId) => void;
  onCallEmployeeBack: (employeeId: string) => void;
  onAskSupervisorCallWorkerBack: (workerId: WorkerId) => void;
  onAskSupervisorCallEmployeeBack: (employeeId: string) => void;
  onGrantWorkerBreak: (workerId: WorkerId) => void;
  onGrantEmployeeBreak: (employeeId: string) => void;
  onGrantWorkerDayOff: (workerId: WorkerId) => void;
  onGrantEmployeeDayOff: (employeeId: string) => void;
  onPressureWorker: (workerId: WorkerId) => void;
  onPressureEmployee: (employeeId: string) => void;
  onGrantEmployeeRaise: (employeeId: string) => void;
  onAssignEmployeeMachine: (employeeId: string, machineId: MachineId | null) => void;
  onChangeEmployeeRole: (employeeId: string, newRole: EmployeeRole) => void;
  onWarnEmployee: (employeeId: string) => void;
  onDismissEmployee: (employeeId: string, cause: 'without_cause' | 'just_cause') => void;
  onStartTraining: (employeeId: string, courseId: TrainingCourseId) => void;
  onTalkToWorker: (workerId: WorkerId) => void;
  onTalkToEmployee: (employeeId: string) => void;
  onDispatchVehicle: () => void;
  onResolveFacilityIssue: (facilityId: string) => void;
  onBuyAuxMachine: (
    type: AuxMachineType,
    placement?: { hallId: string; gridX: number; gridY: number }
  ) => void;
  onMaintainAuxMachine: (auxId: string) => void;
  onBuySparePart: (partId: SparePartId) => void;
  onBuyWarehouseSupply: (itemId: WarehouseItemId, packCount?: number) => void;
  onRequestWarehouseInventoryAudit: () => void;
  onResolveWarehouseAlert: (
    alertId: string,
    action: 'order_replacement' | 'reconcile_ledger' | 'quarantine_damaged' | 'acknowledge'
  ) => void;
  onReprioritizeWarehouseRequest: (
    requestId: string,
    priority: WarehouseRequestPriority
  ) => void;
  onBuySpecialTool: (toolId: SpecialToolId) => void;
  onCreateMaintenanceCall: (params: {
    machineId?: MachineId;
    auxMachineId?: string;
    priority?: MaintenancePriority;
    stopMachine?: boolean;
  }) => void;
  onAssignTicket: (ticketId: string, mechanicId: string | null) => void;
  onReprioritizeTicket: (ticketId: string, priority: MaintenancePriority) => void;
  onApproveWorkaround: (ticketId: string) => void;
  onOutsourceTicket: (ticketId: string) => void;
  onVerifyMechanicService: (mechanicOrTicketId: string) => {
    verified: boolean;
    caughtFaking: boolean;
    message: string;
  };
  onResolveSupervisorAdvisory: (
    advisoryId: string,
    decision: 'delegate' | 'handle_personally' | 'dismiss'
  ) => void;
  onResolveQAInspection: (
    recordId: string,
    action: 'rework' | 'scrap' | 'resample' | 'call_supervisor' | 'release'
  ) => void;
  onSelectEntity: (entity: SelectedEntity | null) => void;
  onOpenManagement: (tab: ManagementTabId) => void;
  onClose: () => void;
}

const TOOLS: Array<{ id: InvestigationTool; short: string }> = [
  { id: 'observe', short: 'Olhar' },
  { id: 'inspect', short: 'Medir' },
  { id: 'history', short: 'Hist.' },
  { id: 'quality', short: 'Peças' },
  { id: 'talk', short: 'Op.' },
];

const money = (value: number) => `R$ ${Math.round(value).toLocaleString('pt-BR')}`;

function renderToolIcon(tool: InvestigationTool, className = 'w-5 h-5 shrink-0') {
  switch (tool) {
    case 'observe':
      return <EyeIcon className={className} />;
    case 'inspect':
      return <GaugeIcon className={className} />;
    case 'history':
      return <ClipboardIcon className={className} />;
    case 'quality':
      return <QualityCheckIcon className={className} />;
    case 'talk':
      return <ChatWorkerIcon className={className} />;
  }
}

function formatWorkerBehavior(behavior: WorkerBehavior | EmployeeBehavior | undefined): {
  label: string;
  isBreak: boolean;
  canSupervisorCall: boolean;
  tone: string;
} {
  switch (behavior) {
    case 'coffee_break':
      return { label: 'Tomando café', isBreak: true, canSupervisorCall: true, tone: 'text-[#eba030]' };
    case 'chatting':
    case 'seeking_colleague':
      return { label: getEmployeeBehaviorLabel(behavior), isBreak: true, canSupervisorCall: true, tone: 'text-[#eba030]' };
    case 'bathroom':
      return { label: 'No banheiro', isBreak: true, canSupervisorCall: true, tone: 'text-[#eba030]' };
    case 'resting':
      return { label: 'Pausa autorizada', isBreak: true, canSupervisorCall: false, tone: 'text-[#4ab2d4]' };
    case 'napping':
      return { label: 'Cochilando', isBreak: true, canSupervisorCall: true, tone: 'text-[#c6a7ed]' };
    case 'slacking':
    case 'loitering':
    case 'wandering':
      return { label: getEmployeeBehaviorLabel(behavior), isBreak: true, canSupervisorCall: true, tone: 'text-[#c6a7ed]' };
    case 'refusing':
      return { label: 'Recusando serviço', isBreak: false, canSupervisorCall: false, tone: 'text-[#f87171]' };
    case 'training':
      return { label: 'Em treinamento', isBreak: false, canSupervisorCall: false, tone: 'text-[#42ba84]' };
    case 'complaining':
      return { label: 'Reclamando do ritmo', isBreak: false, canSupervisorCall: false, tone: 'text-[#f87171]' };
    case 'day_off':
      return { label: 'Em folga hoje', isBreak: false, canSupervisorCall: false, tone: 'text-[#8d9cb0]' };
    case 'repairing':
      return { label: 'Em reparo', isBreak: false, canSupervisorCall: false, tone: 'text-[#eba030]' };
    case 'checking_belt':
      return { label: 'Conferindo esteira', isBreak: false, canSupervisorCall: false, tone: 'text-[#4ab2d4]' };
    case 'inspecting_scrap':
      return { label: 'Vendo refugo', isBreak: false, canSupervisorCall: false, tone: 'text-[#eba030]' };
    case 'looking_upstream':
      return { label: 'Aguardando peça', isBreak: false, canSupervisorCall: false, tone: 'text-[#9aa8bb]' };
    case 'checking_clipboard':
      return { label: 'Anotando', isBreak: false, canSupervisorCall: false, tone: 'text-[#4ab2d4]' };
    default:
      return { label: 'Trabalhando', isBreak: false, canSupervisorCall: false, tone: 'text-[#42ba84]' };
  }
}

export const ContextualSheet: React.FC<ContextualSheetProps> = ({
  entity,
  snapshot,
  initialToolFocus,
  onStartInvestigation,
  onCancelInvestigation,
  onApplyIntervention,
  onStartCommissioningItem,
  onGuideCommissioning,
  onFollowUpCommissioning,
  onBuyMachineUpgrade,
  onCallWorkerBack,
  onCallEmployeeBack,
  onAskSupervisorCallWorkerBack,
  onAskSupervisorCallEmployeeBack,
  onGrantWorkerBreak,
  onGrantEmployeeBreak,
  onGrantWorkerDayOff,
  onGrantEmployeeDayOff,
  onPressureWorker,
  onPressureEmployee,
  onGrantEmployeeRaise,
  onAssignEmployeeMachine,
  onChangeEmployeeRole,
  onWarnEmployee,
  onDismissEmployee,
  onStartTraining,
  onTalkToWorker,
  onTalkToEmployee,
  onDispatchVehicle,
  onResolveFacilityIssue,
  onBuyAuxMachine,
  onMaintainAuxMachine,
  onBuySparePart,
  onBuyWarehouseSupply,
  onRequestWarehouseInventoryAudit,
  onResolveWarehouseAlert,
  onReprioritizeWarehouseRequest,
  onBuySpecialTool,
  onCreateMaintenanceCall,
  onAssignTicket,
  onReprioritizeTicket,
  onApproveWorkaround,
  onOutsourceTicket,
  onVerifyMechanicService,
  onResolveSupervisorAdvisory,
  onResolveQAInspection,
  onSelectEntity,
  onOpenManagement,
  onClose,
}) => {
  const [machineMode, setMachineMode] = useState<'investigate' | 'maintenance' | 'evolution'>('investigate');
  const [selectedTool, setSelectedTool] = useState<InvestigationTool>(initialToolFocus ?? 'observe');
  const [expandedDetails, setExpandedDetails] = useState(false);

  const entityMachineId = entity.kind === 'machine' ? entity.machineId : null;

  useEffect(() => {
    setExpandedDetails(false);
    if (entity.kind === 'machine') {
      setMachineMode('investigate');
      if (entity.openTalk || initialToolFocus === 'talk') {
        setSelectedTool('talk');
      } else if (
        snapshot.activeInvestigation &&
        snapshot.activeInvestigation.machineId === entity.machineId
      ) {
        setSelectedTool(snapshot.activeInvestigation.tool);
      } else {
        setSelectedTool(initialToolFocus ?? 'observe');
      }
    }
  }, [entity.kind, entityMachineId, initialToolFocus]);

  useEffect(() => {
    if (
      entity.kind === 'machine' &&
      snapshot.activeInvestigation &&
      snapshot.activeInvestigation.machineId === entity.machineId
    ) {
      setSelectedTool(snapshot.activeInvestigation.tool);
    }
  }, [snapshot.activeInvestigation, entity]);

  const resolvedEmployeeId =
    entity.kind === 'employee'
      ? entity.employeeId
      : entity.kind === 'worker'
        ? (snapshot.management.employees.find(
            (e) =>
              e.active &&
              e.shift === snapshot.management.activeShift &&
              e.linkedWorkerId === entity.workerId
          )?.id ??
          snapshot.management.employees.find(
            (e) => e.active && e.linkedWorkerId === entity.workerId
          )?.id ??
          null)
        : null;

  return (
    <section
      role="region"
      aria-label="Painel contextual"
      data-testid="contextual-sheet"
      data-entity-kind={entity.kind}
      data-expanded={expandedDetails ? 'true' : 'false'}
      className={`fixed z-30 bottom-0 left-0 right-0 md:left-auto md:right-4 md:bottom-4 md:w-[432px] bg-[#121823]/97 border-t md:border border-[#94a3b8]/22 rounded-t-2xl md:rounded-xl shadow-[0_-10px_36px_rgba(0,0,0,0.52)] flex flex-col overflow-x-hidden ${
        expandedDetails ? 'max-h-[78vh] md:max-h-[85vh]' : 'max-h-[58vh] md:max-h-[82vh]'
      }`}
    >
      {/* Alça visual de bottom sheet */}
      <div className="pt-2 pb-1 flex justify-center md:hidden shrink-0" aria-hidden="true">
        <div className="w-10 h-1 rounded-xs bg-[#94a3b8]/35" />
      </div>

      {entity.kind === 'machine' && (
        <MachineSheetBody
          machineId={entity.machineId}
          snapshot={snapshot}
          mode={machineMode}
          selectedTool={selectedTool}
          expandedDetails={expandedDetails}
          onChangeMode={setMachineMode}
          onSelectTool={setSelectedTool}
          onToggleDetails={() => setExpandedDetails((v) => !v)}
          onStartInvestigation={onStartInvestigation}
          onCancelInvestigation={onCancelInvestigation}
          onApplyIntervention={onApplyIntervention}
          onStartCommissioningItem={onStartCommissioningItem}
          onGuideCommissioning={onGuideCommissioning}
          onFollowUpCommissioning={onFollowUpCommissioning}
          onBuyMachineUpgrade={onBuyMachineUpgrade}
          onBuySparePart={onBuySparePart}
          onBuySpecialTool={onBuySpecialTool}
          onCreateMaintenanceCall={onCreateMaintenanceCall}
          onApproveWorkaround={onApproveWorkaround}
          onOutsourceTicket={onOutsourceTicket}
          onVerifyMechanicService={onVerifyMechanicService}
          onInspectEmployee={(empId) => onSelectEntity({ kind: 'employee', employeeId: empId })}
          onOpenPeople={() => onOpenManagement('people')}
          onOpenEquipment={() => onOpenManagement('production')}
          onOpenMaintenancePanel={() => onOpenManagement('maintenance')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'aux_machine' && (
        <AuxMachineSheetBody
          auxMachineId={entity.auxMachineId}
          snapshot={snapshot}
          onMaintainAuxMachine={onMaintainAuxMachine}
          onBuySparePart={onBuySparePart}
          onBuySpecialTool={onBuySpecialTool}
          onApproveWorkaround={onApproveWorkaround}
          onOutsourceTicket={onOutsourceTicket}
          onOpenEquipment={() => onOpenManagement('production')}
          onOpenMaintenancePanel={() => onOpenManagement('maintenance')}
          onClose={onClose}
        />
      )}

      {(entity.kind === 'employee' || entity.kind === 'worker') && resolvedEmployeeId && (
        <EmployeeSheetBody
          employeeId={resolvedEmployeeId}
          snapshot={snapshot}
          expandedDetails={expandedDetails}
          onToggleDetails={() => setExpandedDetails((v) => !v)}
          onCallEmployeeBack={onCallEmployeeBack}
          onAskSupervisorCallEmployeeBack={onAskSupervisorCallEmployeeBack}
          onGrantEmployeeBreak={onGrantEmployeeBreak}
          onGrantEmployeeDayOff={onGrantEmployeeDayOff}
          onPressureEmployee={onPressureEmployee}
          onGrantEmployeeRaise={onGrantEmployeeRaise}
          onAssignEmployeeMachine={onAssignEmployeeMachine}
          onChangeEmployeeRole={onChangeEmployeeRole}
          onWarnEmployee={onWarnEmployee}
          onDismissEmployee={(empId, cause) => {
            onDismissEmployee(empId, cause);
            onClose();
          }}
          onStartTraining={onStartTraining}
          onTalkToEmployee={(empId) => {
            const emp = snapshot.management.employees.find((e) => e.id === empId);
            if (emp?.linkedWorkerId) onTalkToWorker(emp.linkedWorkerId);
            else onTalkToEmployee(empId);
          }}
          onAssignTicket={onAssignTicket}
          onReprioritizeTicket={onReprioritizeTicket}
          onVerifyMechanicService={onVerifyMechanicService}
          onResolveSupervisorAdvisory={onResolveSupervisorAdvisory}
          onResolveQAInspection={onResolveQAInspection}
          onInspectMachine={(mId) => onSelectEntity({ kind: 'machine', machineId: mId })}
          onOpenWarehouse={() => onSelectEntity({ kind: 'raw_stock' })}
          onOpenHR={() => onOpenManagement('people')}
          onOpenMaintenancePanel={() => onOpenManagement('maintenance')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'raw_stock' && (
        <RawStockSheetBody
          snapshot={snapshot}
          expandedDetails={expandedDetails}
          onToggleDetails={() => setExpandedDetails((v) => !v)}
          onBuySparePart={onBuySparePart}
          onBuyWarehouseSupply={onBuyWarehouseSupply}
          onRequestWarehouseInventoryAudit={onRequestWarehouseInventoryAudit}
          onResolveWarehouseAlert={onResolveWarehouseAlert}
          onReprioritizeWarehouseRequest={onReprioritizeWarehouseRequest}
          onInspectEmployee={(empId) => onSelectEntity({ kind: 'employee', employeeId: empId })}
          onOpenPeople={() => onOpenManagement('people')}
          onOpenContracts={() => onOpenManagement('contracts')}
          onOpenLogistics={() => onOpenManagement('logistics')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'dispatch_stock' && (
        <DispatchStockSheetBody
          snapshot={snapshot}
          onDispatchVehicle={onDispatchVehicle}
          onOpenLogistics={() => onOpenManagement('logistics')}
          onOpenContracts={() => onOpenManagement('contracts')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'vehicle' && (
        <VehicleSheetBody
          snapshot={snapshot}
          onDispatchVehicle={onDispatchVehicle}
          onOpenLogistics={() => onOpenManagement('logistics')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'facility' && (
        <FacilitySheetBody
          facilityId={entity.facilityId}
          snapshot={snapshot}
          onResolveFacilityIssue={onResolveFacilityIssue}
          onOpenWarehouse={() => onSelectEntity({ kind: 'raw_stock' })}
          onOpenStructure={() => onOpenManagement('structure')}
          onOpenProduction={() => onOpenManagement('production')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'hall_slot' && (
        <HallSlotSheetBody
          hallId={entity.hallId}
          wingIndex={entity.wingIndex}
          gridX={entity.gridX}
          gridY={entity.gridY}
          snapshot={snapshot}
          onBuyAuxMachine={onBuyAuxMachine}
          onOpenProduction={() => onOpenManagement('production')}
          onClose={onClose}
        />
      )}
    </section>
  );
};

/* ---------- Cabeçalho reutilizável do Bottom Sheet ---------- */
const SheetHeader: React.FC<{
  icon: React.ReactNode;
  title: string;
  statusText: string;
  statusColor: string;
  elapsedMin: number;
  onClose: () => void;
}> = ({ icon, title, statusText, statusColor, elapsedMin, onClose }) => (
  <div className="px-3.5 pb-2.5 pt-1 md:pt-3 border-b border-[#94a3b8]/14 flex items-center justify-between gap-2 shrink-0">
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-10 h-10 rounded-lg bg-[#1a2434] border border-[#94a3b8]/18 flex items-center justify-center text-[#e6edf5] shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-wide text-[#f3f6fa] leading-tight truncate">
          {title}
        </h2>
        <div className={`text-xs font-medium truncate ${statusColor}`}>
          {statusText}
        </div>
      </div>
    </div>

    <div className="flex items-center gap-1.5 shrink-0">
      <span
        className="font-mono tabular-nums text-xs font-semibold text-[#eba030] px-1.5"
        title="O turno continua avançando"
      >
        {formatShiftTime(elapsedMin)}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar painel"
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#9aa8bb] hover:text-[#f8fafc] hover:bg-[#1d2737] transition-colors cursor-pointer"
      >
        <CloseIcon className="w-5 h-5" />
      </button>
    </div>
  </div>
);

/* ---------- 1. MÁQUINA (OBSERVAR -> INVESTIGAR -> DECIDIR -> INTERVIR) ---------- */
const affectsLabelMap = {
  wear: 'Desgaste',
  quality: 'Qualidade',
  both: 'Desgaste + Qual.',
} as const;

const MachineSheetBody: React.FC<{
  machineId: MachineId;
  snapshot: SimulationSnapshot;
  mode: 'investigate' | 'maintenance' | 'evolution';
  selectedTool: InvestigationTool;
  expandedDetails: boolean;
  onChangeMode: (m: 'investigate' | 'maintenance' | 'evolution') => void;
  onSelectTool: (t: InvestigationTool) => void;
  onToggleDetails: () => void;
  onStartInvestigation: (machineId: MachineId, tool: InvestigationTool) => void;
  onCancelInvestigation: () => void;
  onApplyIntervention: (machineId: MachineId, type: InterventionType) => void;
  onStartCommissioningItem: (machineId: MachineId, itemId: string) => void;
  onGuideCommissioning: (machineId: MachineId) => void;
  onFollowUpCommissioning: (machineId: MachineId) => void;
  onBuyMachineUpgrade: (machineId: MachineId, upgradeId: MachineUpgradeId) => void;
  onBuySparePart: (partId: SparePartId) => void;
  onBuySpecialTool: (toolId: SpecialToolId) => void;
  onCreateMaintenanceCall: (params: {
    machineId?: MachineId;
    priority?: MaintenancePriority;
    stopMachine?: boolean;
  }) => void;
  onApproveWorkaround: (ticketId: string) => void;
  onOutsourceTicket: (ticketId: string) => void;
  onVerifyMechanicService: (mechanicOrTicketId: string) => {
    verified: boolean;
    caughtFaking: boolean;
    message: string;
  };
  onInspectEmployee: (employeeId: string) => void;
  onOpenPeople: () => void;
  onOpenEquipment: () => void;
  onOpenMaintenancePanel: () => void;
  onClose: () => void;
}> = ({
  machineId,
  snapshot,
  mode,
  selectedTool,
  expandedDetails,
  onChangeMode,
  onSelectTool,
  onToggleDetails,
  onStartInvestigation,
  onCancelInvestigation,
  onApplyIntervention,
  onStartCommissioningItem,
  onGuideCommissioning,
  onFollowUpCommissioning,
  onBuyMachineUpgrade,
  onBuySparePart,
  onBuySpecialTool,
  onCreateMaintenanceCall,
  onApproveWorkaround,
  onOutsourceTicket,
  onVerifyMechanicService,
  onInspectEmployee,
  onOpenPeople,
  onOpenEquipment,
  onOpenMaintenancePanel,
  onClose,
}) => {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  const activeTicket = snapshot.management.maintenanceTickets.find(
    (t) =>
      t.machineId === machineId &&
      t.stage !== 'released' &&
      t.stage !== 'aborted_false_alarm'
  );
  const activeMechanic = activeTicket?.assignedMechanicId
    ? snapshot.management.employees.find((e) => e.id === activeTicket.assignedMechanicId)
    : undefined;
  const machineServiceLogs = [...snapshot.management.maintenanceLogs]
    .filter((l) => l.machineId === machineId)
    .reverse();

  const machine = snapshot.machines[machineId];
  const modelDef = getMachineModel(machine.modelId);
  const isInstalling = machine.installRemainingMin > 0;
  const assignedOp = snapshot.management.employees.find(
    (emp) =>
      emp.active &&
      emp.shift === snapshot.management.activeShift &&
      emp.assignedMachineId === machineId
  );
  const linkedWorker = assignedOp?.linkedWorkerId
    ? snapshot.workers[assignedOp.linkedWorkerId]
    : undefined;
  const effectiveBehavior = assignedOp?.onDayOff
    ? 'day_off'
    : linkedWorker
      ? linkedWorker.behavior
      : assignedOp?.breakBehavior;
  const operatorName = assignedOp ? assignedOp.name.split(' ')[0] : 'Sem op.';
  const workerStatus = formatWorkerBehavior(effectiveBehavior);
  const commPenalties = computeCommissioningPenalties(machine.commissioningChecklist);
  const upgradeMods = computeMachineUpgradeModifiers(machine.installedUpgrades);

  const findings = snapshot.findings[machineId] ?? {};
  const activeInv = snapshot.activeInvestigation;
  const isThisMachineInv = activeInv !== null && activeInv.machineId === machineId;
  const isSelectedRunning = isThisMachineInv && activeInv.tool === selectedTool;
  const currentFinding = findings[selectedTool];

  const activeCommItem = machine.activeCommissioningItemId
    ? machine.commissioningChecklist.find((item) => item.id === machine.activeCommissioningItemId)
    : undefined;

  const isNoTape = machineId === 'packaging' && snapshot.factoryIssues.tapeRemaining <= 0;
  const statusTone = isInstalling
    ? 'warn'
    : isNoTape
      ? 'danger'
      : getStatusTone(machine.status);
  const statusColor =
    statusTone === 'ok'
      ? 'text-[#42ba84]'
      : statusTone === 'warn'
        ? 'text-[#eba030]'
        : 'text-[#f87171]';
  const statusText = isInstalling
    ? `Instalando ${modelDef.code} · ${Math.max(1, Math.ceil(machine.installRemainingMin))}m`
    : activeCommItem
      ? `Comissionando: ${activeCommItem.name} · ${Math.max(1, Math.ceil(machine.downtimeRemainingMin))}m`
      : isNoTape
        ? 'Sem fita'
        : machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING'
          ? `${formatMachineStatus(machine.status)} · ${Math.max(1, Math.ceil(machine.downtimeRemainingMin))}m`
          : `${modelDef.shortName} · ${formatMachineStatus(machine.status)}`;

  const isStoppedForWork =
    isInstalling || machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING';
  const maintenanceDuration = machineId === 'press' ? 35 : 30;
  const queueCount =
    machineId === 'assembly'
      ? snapshot.assemblyBufferCount
      : machineId === 'packaging'
        ? snapshot.packagingBufferCount
        : Math.round(snapshot.management.rawMaterial);

  const shiftOrders = snapshot.orders.filter(
    (order) =>
      Math.floor(order.deadlineMin / 480) === Math.floor(snapshot.elapsedMin / 480)
  );
  const currentShiftTargetUnits = shiftOrders.reduce((sum, o) => sum + o.targetUnits, 0) || 68;
  const qualityPct = Math.round(machine.productionQuality);
  const wearPct = Math.round(machine.wear);

  const comfortUpgrades = MACHINE_UPGRADE_CATALOG.filter((u) => u.category === 'comfort');
  const performanceUpgrades = MACHINE_UPGRADE_CATALOG.filter((u) => u.category === 'performance');
  const sortedChecklist = [...machine.commissioningChecklist].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.required !== b.required) return a.required ? -1 : 1;
    return b.weight - a.weight;
  });
  const historyNewestFirst = [...machine.maintenanceHistory].reverse();

  return (
    <>
      <SheetHeader
        icon={<CogIcon className="w-5 h-5 text-[#eba030]" />}
        title={`${machine.name} · Nv.${machine.modelTier}`}
        statusText={statusText}
        statusColor={statusColor}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      {/* RESUMO: Visível de imediato (3 dados essenciais + ação contextual + botão Detalhes) */}
      <div className="px-3.5 py-2 border-b border-[#94a3b8]/12 space-y-2 shrink-0">
        <div className="grid grid-cols-3 gap-1.5" data-testid="machine-summary-strip">
          <button
            type="button"
            data-testid="machine-operator-link"
            onClick={() => (assignedOp ? onInspectEmployee(assignedOp.id) : onOpenPeople())}
            className="rounded-lg bg-[#182231] hover:bg-[#202d40] border border-[#94a3b8]/14 px-2 py-1.5 min-w-0 text-left transition-colors cursor-pointer"
          >
            <div className="text-[10px] text-[#8d9cb0]">Operador</div>
            <div className="flex items-center gap-1 mt-0.5 min-w-0">
              <UserHardhatIcon
                className={`w-3.5 h-3.5 shrink-0 ${assignedOp ? 'text-[#4ab2d4]' : 'text-[#f87171]'}`}
              />
              <span className="text-xs font-semibold text-[#f3f6fa] truncate">
                {operatorName}
              </span>
            </div>
            <div className={`text-[10px] truncate ${assignedOp ? workerStatus.tone : 'text-[#eba030]'}`}>
              {!assignedOp ? 'Sem operador' : workerStatus.label}
            </div>
          </button>

          <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2 py-1.5 min-w-0">
            <div className="text-[10px] text-[#8d9cb0]">Produção</div>
            <div className="text-xs font-mono tabular-nums font-bold text-[#f3f6fa] mt-0.5 truncate">
              {machine.totalProcessed}/{currentShiftTargetUnits}
            </div>
            <div className="text-[10px] font-mono tabular-nums text-[#70d4a6] truncate">
              {machine.actualUnitsPerHour.toFixed(1)}/{machine.targetUnitsPerHour.toFixed(0)} un/h
            </div>
          </div>

          <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2 py-1.5 min-w-0">
            <div className="text-[10px] text-[#8d9cb0]">Linha · Qual.</div>
            <div
              className={`text-xs font-mono tabular-nums font-bold mt-0.5 truncate ${
                qualityPct >= 90
                  ? 'text-[#42ba84]'
                  : qualityPct >= 75
                    ? 'text-[#eba030]'
                    : 'text-[#f87171]'
              }`}
            >
              {machine.defectsGenerated === 0 ? 'Conforme' : `${machine.defectsGenerated} avarias`}
            </div>
            <div className="text-[10px] font-mono tabular-nums text-[#8d9cb0] truncate">
              {machineId === 'press'
                ? `MP ${queueCount}`
                : machineId === 'packaging'
                  ? `Fita ${snapshot.factoryIssues.tapeRemaining}`
                  : `Fila ${queueCount}`}
            </div>
          </div>
        </div>

        {/* Navegação de abas (somente no modo Detalhes) */}
        {expandedDetails && (
          <div
            className="grid grid-cols-3 gap-1 bg-[#192230] p-1 rounded-lg border border-[#94a3b8]/16"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              data-testid="machine-tab-investigate"
              aria-selected={mode === 'investigate'}
              onClick={() => onChangeMode('investigate')}
              className={`min-h-[40px] px-2 flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                mode === 'investigate'
                  ? 'bg-[#2a3b52] text-[#f8fafc]'
                  : 'text-[#9aa8bb] hover:text-[#e6edf5]'
              }`}
            >
              <EyeIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Ver</span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="machine-tab-maintenance"
              aria-selected={mode === 'maintenance'}
              onClick={() => onChangeMode('maintenance')}
              className={`relative min-h-[40px] px-2 flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                mode === 'maintenance'
                  ? 'bg-[#eba030] text-[#111722]'
                  : 'text-[#9aa8bb] hover:text-[#e6edf5]'
              }`}
            >
              <WrenchIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Manut.</span>
              {commPenalties.pendingRequiredCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-sm font-mono text-[10px] font-bold leading-none ${
                    mode === 'maintenance'
                      ? 'bg-[#111722] text-[#eba030]'
                      : 'bg-[#ef4444] text-white'
                  }`}
                >
                  {commPenalties.pendingRequiredCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              data-testid="machine-tab-evolution"
              aria-selected={mode === 'evolution'}
              onClick={() => onChangeMode('evolution')}
              className={`min-h-[40px] px-2 flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                mode === 'evolution'
                  ? 'bg-[#4ab2d4] text-[#0c151c]'
                  : 'text-[#9aa8bb] hover:text-[#e6edf5]'
              }`}
            >
              <CogIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Evolução</span>
            </button>
          </div>
        )}
      </div>

      {!expandedDetails ? (
        <div className="px-3.5 py-3 space-y-2.5 overflow-y-auto industrial-scroll" data-testid="machine-glance-summary">
          {/* Diagnóstico / situação imediata */}
          {isSelectedRunning && activeInv ? (
            <div className="rounded-lg bg-[#182130] border border-[#eba030]/40 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#fde68a]">{getToolLabel(activeInv.tool)}</span>
                <span className="font-mono font-bold text-[#eba030]">
                  {Math.max(0, Math.ceil(activeInv.durationMin - activeInv.elapsedMin))}m
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#0e141d] rounded-xs overflow-hidden">
                <div
                  className="h-full bg-[#eba030] origin-left"
                  style={{
                    transform: `scaleX(${Math.min(1, activeInv.elapsedMin / activeInv.durationMin)})`,
                  }}
                />
              </div>
            </div>
          ) : activeTicket ? (
            <div className="rounded-lg bg-[#152030] border border-[#4ab2d4]/35 p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#f3f6fa]">{activeTicket.id} · {getMaintenanceStageLabel(activeTicket.stage)}</span>
                <span className="text-[11px] text-[#4ab2d4] truncate">{activeMechanic?.name ?? 'Na fila'}</span>
              </div>
              <p className="text-[11px] text-[#cfd9e5]">{activeTicket.visibleAction}</p>
            </div>
          ) : machine.commissioningStalled ? (
            <div className="rounded-lg bg-[#272015] border border-[#eba030]/45 p-2.5 space-y-1">
              <div className="text-xs font-bold text-[#fde68a]">Comissionamento aguardando orientação</div>
              <p className="text-[11px] text-[#cfd9e5]">
                {machine.commissioningStallReason ?? 'O operador pausou o ajuste aguardando apoio técnico.'}
              </p>
            </div>
          ) : (findings.observe || findings.inspect || findings.quality) ? (
            (() => {
              const latest = findings.inspect ?? findings.quality ?? findings.observe!;
              return (
                <div className="rounded-lg bg-[#17202e] border border-[#94a3b8]/18 p-2.5 space-y-1">
                  <div className="text-xs font-semibold text-[#f3f6fa]">{latest.title}</div>
                  <p className="text-[11px] text-[#cfd9e5] line-clamp-2">{latest.summary}</p>
                </div>
              );
            })()
          ) : (
            <div className="rounded-lg bg-[#161e2b] border border-[#94a3b8]/14 px-3 py-2 text-xs text-[#b5c2d3]">
              {machine.spontaneousFault
                ? 'Sinais de funcionamento irregular percebidos na máquina.'
                : wearPct >= 55
                  ? 'Equipamento com desgaste visível pelo uso do turno.'
                  : 'Linha operando normalmente dentro da rotina do setor.'}
            </div>
          )}

          {/* 1-2 ações principais + botão Detalhes */}
          <div className="flex flex-wrap gap-2">
            {machine.commissioningStalled ? (
              <button
                type="button"
                data-testid="guide-commissioning"
                onClick={() => onGuideCommissioning(machineId)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Orientar ajuste · 3m
              </button>
            ) : activeTicket?.stage === 'awaiting_qualification' ? (
              <button
                type="button"
                onClick={() => {
                  onChangeMode('maintenance');
                  onToggleDetails();
                }}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Resolver bloqueio técnico
              </button>
            ) : !activeInv ? (
              <button
                type="button"
                onClick={() => {
                  onSelectTool('observe');
                  onStartInvestigation(machineId, 'observe');
                }}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <EyeIcon className="w-4 h-4 shrink-0" />
                <span>Observar · 6m</span>
              </button>
            ) : null}

            {!activeTicket && machine.spontaneousFault && !isStoppedForWork && (
              <button
                type="button"
                onClick={() =>
                  onCreateMaintenanceCall({
                    machineId,
                    priority: 'emergency',
                    stopMachine: true,
                  })
                }
                className="min-h-[44px] px-3 rounded-lg bg-[#3b2226] hover:bg-[#4e2a30] border border-[#f87171]/40 text-[#fca5a5] text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Chamar mecânico
              </button>
            )}

            <button
              type="button"
              data-testid="toggle-sheet-details"
              onClick={onToggleDetails}
              className="min-h-[44px] px-3.5 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Detalhes</span>
              <ChevronDownIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto industrial-scroll px-3.5 py-3 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#94a3b8]/10">
          <span className="text-[11px] font-semibold text-[#8d9cb0]">
            Modo detalhado · {machine.lastMaintenanceSummary ?? 'Operação contínua'}
          </span>
          <button
            type="button"
            data-testid="toggle-sheet-details"
            onClick={onToggleDetails}
            className="min-h-[34px] px-2.5 rounded-md bg-[#182231] hover:bg-[#202d40] text-[11px] font-semibold text-[#cbd5e1] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <ChevronUpIcon className="w-3.5 h-3.5" />
            <span>Resumo</span>
          </button>
        </div>
        {mode === 'investigate' && (
          <>
            {/* Barra de 5 ferramentas por ícone (1 linha tátil) */}
            <div className="grid grid-cols-5 gap-1.5">
              {TOOLS.map(({ id, short }) => {
                const isSelected = selectedTool === id;
                const isRunning = isThisMachineInv && activeInv.tool === id;
                const captured = findings[id];
                const dur = INVESTIGATION_DURATIONS_MIN[id];

                return (
                  <button
                    key={id}
                    type="button"
                    disabled={activeInv !== null && !isRunning}
                    onClick={() => {
                      onSelectTool(id);
                      if (!captured && !isRunning) {
                        onStartInvestigation(machineId, id);
                      }
                    }}
                    aria-label={`${getToolLabel(id)} (${dur} min)`}
                    className={`relative min-h-[58px] px-1 py-1.5 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer disabled:opacity-40 ${
                      isRunning
                        ? 'bg-[#2a2214] border-[#eba030] text-[#fde68a]'
                        : isSelected
                          ? 'bg-[#1f2c3f] border-[#94a3b8]/65 text-[#f3f6fa]'
                          : 'bg-[#161e2b] border-[#94a3b8]/16 text-[#b5c2d3] hover:bg-[#1c2636]'
                    }`}
                  >
                    {captured && !isRunning && (
                      <span
                        className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-xs bg-[#4ab2d4]"
                        aria-hidden="true"
                      />
                    )}
                    {renderToolIcon(id, 'w-4 h-4')}
                    <span className="text-[11px] font-semibold leading-tight">
                      {short}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-[#8d9cb0]">
                      {dur}m
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Resultado ou progresso da ferramenta ativa */}
            {isSelectedRunning && activeInv ? (
              <div
                className="rounded-lg bg-[#182130] border border-[#eba030]/40 p-2.5 space-y-2"
                data-testid="investigation-progress"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#fde68a]">
                    {getToolLabel(activeInv.tool)}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-[#eba030]">
                    {Math.max(0, Math.ceil(activeInv.durationMin - activeInv.elapsedMin))}m
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#0e141d] rounded-xs overflow-hidden">
                  <div
                    className="h-full bg-[#eba030] origin-left"
                    style={{
                      transform: `scaleX(${Math.min(
                        1,
                        activeInv.elapsedMin / activeInv.durationMin
                      )})`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] leading-snug text-[#cfd9e5] line-clamp-2 flex-1">
                    {getActiveCheckHint(
                      machineId,
                      activeInv.tool,
                      activeInv.elapsedMin / activeInv.durationMin
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={onCancelInvestigation}
                    className="shrink-0 min-h-[44px] px-3 text-xs font-semibold text-[#c6d1df] hover:text-white bg-[#1e2939] border border-[#94a3b8]/22 rounded-lg cursor-pointer"
                  >
                    Parar
                  </button>
                </div>
              </div>
            ) : currentFinding ? (
              <div
                className="rounded-lg bg-[#17202e] border border-[#94a3b8]/18 p-3 space-y-2"
                data-testid="investigation-finding"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono tabular-nums text-[#4ab2d4]">
                    {formatShiftTime(currentFinding.capturedAtMin)}
                    {snapshot.elapsedMin - currentFinding.capturedAtMin >= 25
                      ? ' · Antiga'
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onStartInvestigation(machineId, selectedTool)}
                    className="min-h-[34px] px-2.5 text-[11px] font-semibold bg-[#223044] hover:bg-[#2c3e58] text-[#e6edf5] rounded-md cursor-pointer"
                  >
                    Reavaliar · {INVESTIGATION_DURATIONS_MIN[selectedTool]}m
                  </button>
                </div>

                <p className="text-[13px] font-semibold text-[#f3f6fa] leading-snug">
                  {currentFinding.title}
                </p>
                <p className="text-xs leading-relaxed text-[#cfd9e5]">
                  {currentFinding.summary}
                </p>

                {currentFinding.details.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setNotesOpen((v) => !v)}
                      className="min-h-[36px] flex items-center gap-1 text-xs font-medium text-[#9aa8bb] hover:text-[#e6edf5] cursor-pointer"
                    >
                      {notesOpen ? (
                        <>
                          <ChevronUpIcon className="w-3.5 h-3.5" />
                          <span>Ocultar notas ({currentFinding.details.length})</span>
                        </>
                      ) : (
                        <>
                          <ChevronDownIcon className="w-3.5 h-3.5" />
                          <span>Ver notas ({currentFinding.details.length})</span>
                        </>
                      )}
                    </button>
                    {notesOpen && (
                      <ul className="space-y-1 text-xs leading-relaxed text-[#a8b6c7] pt-0.5">
                        {currentFinding.details.map((line, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span
                              className="mt-1.5 w-1 h-1 rounded-xs bg-[#8d9cb0] shrink-0"
                              aria-hidden="true"
                            />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="rounded-lg bg-[#161e2b] border border-[#94a3b8]/14 p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#f3f6fa]">
                    {getToolLabel(selectedTool)}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#9aa8bb] line-clamp-2">
                    {getToolDescription(selectedTool)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={activeInv !== null}
                  onClick={() => onStartInvestigation(machineId, selectedTool)}
                  className="shrink-0 min-h-[46px] px-4 bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-40 text-[#111722] text-xs font-bold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  Iniciar · {formatDurationMin(INVESTIGATION_DURATIONS_MIN[selectedTool])}
                </button>
              </div>
            )}
          </>
        )}

        {mode === 'maintenance' && (
          <div className="space-y-3" data-testid="maintenance-panel">
            {isStoppedForWork ? (
              <div className="space-y-2">
                <div className="p-3 rounded-lg bg-[#241e14] border border-[#eba030]/45 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <WrenchIcon className="w-5 h-5 text-[#eba030] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#fde68a] truncate">
                        {isInstalling
                          ? `Instalando ${modelDef.shortName}`
                          : activeCommItem
                            ? machine.commissioningStalled
                              ? `Travado: ${activeCommItem.name}`
                              : `Comissionando: ${activeCommItem.name}`
                            : formatMachineStatus(machine.status)}
                      </div>
                      <div className="text-[11px] text-[#c6d1df]">
                        {machine.commissioningStalled
                          ? 'Operador travou na calibração — precisa de orientação ou cobrança'
                          : 'Estação parada · restante da fábrica operando'}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-base font-bold text-[#eba030] shrink-0">
                    {Math.max(
                      1,
                      Math.ceil(
                        isInstalling
                          ? machine.installRemainingMin
                          : machine.downtimeRemainingMin
                      )
                    )}
                    m
                  </span>
                </div>

                {machine.commissioningStalled && (
                  <div
                    data-testid="commissioning-stall-card"
                    className="rounded-lg bg-[#271d14] border border-[#ef4444]/45 p-3 space-y-2"
                  >
                    <p className="text-xs leading-snug text-[#fde68a]">
                      {machine.commissioningStallReason ??
                        'O operador travou no ajuste e aguarda instrução.'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid="guide-commissioning"
                        onClick={() => onGuideCommissioning(machineId)}
                        className="min-h-[44px] px-3 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold cursor-pointer"
                      >
                        Orientar · 3m
                      </button>
                      <button
                        type="button"
                        data-testid="follow-up-commissioning"
                        onClick={() => onFollowUpCommissioning(machineId)}
                        className="min-h-[44px] px-3 rounded-lg bg-[#3b3021] hover:bg-[#4e3f2b] border border-[#eba030]/45 text-[#fde68a] text-xs font-bold cursor-pointer"
                      >
                        Cobrar andamento
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="action-full-maintenance"
                    onClick={() => onApplyIntervention(machineId, 'maintenance')}
                    className="min-h-[54px] p-2.5 rounded-lg bg-[#1a2434] hover:bg-[#233146] border border-[#eba030]/40 text-left flex flex-col justify-between cursor-pointer"
                  >
                    <div className="flex items-center justify-between w-full">
                      <WrenchIcon className="w-4 h-4 text-[#eba030]" />
                      <span className="font-mono tabular-nums text-xs font-bold text-[#eba030]">
                        {maintenanceDuration}m
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-[#f3f6fa] mt-1">
                      Manutenção completa
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="action-quick-adjust"
                    onClick={() => onApplyIntervention(machineId, 'quick_adjust')}
                    className="min-h-[54px] p-2.5 rounded-lg bg-[#1a2434] hover:bg-[#233146] border border-[#4ab2d4]/40 text-left flex flex-col justify-between cursor-pointer"
                  >
                    <div className="flex items-center justify-between w-full">
                      <GaugeIcon className="w-4 h-4 text-[#4ab2d4]" />
                      <span className="font-mono tabular-nums text-xs font-bold text-[#4ab2d4]">
                        12m
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-[#f3f6fa] mt-1">
                      Ajuste rápido
                    </span>
                  </button>
                </div>

                {!activeTicket && snapshot.management.mechanicsOnDuty > 0 && (
                  <button
                    type="button"
                    data-testid="machine-open-call-btn"
                    onClick={() =>
                      onCreateMaintenanceCall({
                        machineId,
                        priority: 'corrective',
                        stopMachine: false,
                      })
                    }
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#162738] hover:bg-[#1e344b] border border-[#4ab2d4]/35 flex items-center justify-between text-xs font-semibold text-[#bde8f5] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <WrenchIcon className="w-4 h-4 text-[#4ab2d4]" />
                      Chamar mecânico para inspecionar (sem parar linha)
                    </span>
                    <span className="font-mono text-[11px] text-[#4ab2d4]">Chamado</span>
                  </button>
                )}
              </div>
            )}

            {activeTicket && (
              <div
                data-testid="machine-active-ticket"
                className="rounded-lg bg-[#152030] border border-[#4ab2d4]/35 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0f1722] text-[#4ab2d4]">
                        {activeTicket.id}
                      </span>
                      <span className="text-xs font-bold text-[#f3f6fa] truncate">
                        {getMaintenanceStageLabel(activeTicket.stage)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#9aa8bb] mt-0.5">
                      {activeTicket.visibleAction}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      activeTicket.priority === 'emergency'
                        ? 'bg-[#ef4444]/20 text-[#fca5a5]'
                        : activeTicket.priority === 'corrective'
                          ? 'bg-[#eba030]/20 text-[#fde68a]'
                          : 'bg-[#4ab2d4]/20 text-[#bde8f5]'
                    }`}
                  >
                    {activeTicket.priority === 'emergency'
                      ? 'Emergência'
                      : activeTicket.priority === 'corrective'
                        ? 'Corretiva'
                        : 'Preventiva'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#aebed0]">
                  <span>
                    Origem: {getCallSourceLabel(activeTicket.source)} ({activeTicket.callerName})
                  </span>
                  {activeMechanic ? (
                    <button
                      type="button"
                      onClick={() => onInspectEmployee(activeMechanic.id)}
                      className="text-[#4ab2d4] underline cursor-pointer"
                    >
                      Mecânico: {activeMechanic.name}
                    </button>
                  ) : (
                    <span className="text-[#eba030]">Aguardando mecânico</span>
                  )}
                </div>

                {activeTicket.requiredParts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {activeTicket.requiredParts.map((req) => {
                      const def = getSparePartDefinition(req.partId);
                      const stockQty = snapshot.management.spareParts[req.partId] ?? 0;
                      const lacks = stockQty < req.qty;
                      return (
                        <span
                          key={req.partId}
                          className={`px-1.5 py-0.5 rounded border font-mono ${
                            lacks
                              ? 'bg-[#381d1d] border-[#ef4444]/40 text-[#fca5a5]'
                              : 'bg-[#121d2b] border-[#94a3b8]/20 text-[#cbd5e1]'
                          }`}
                        >
                          {def.shortName} ×{req.qty} (estq: {stockQty})
                        </span>
                      );
                    })}
                  </div>
                )}

                {activeTicket.stage === 'awaiting_parts' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeTicket.requiredParts
                      .filter((r) => (snapshot.management.spareParts[r.partId] ?? 0) < r.qty)
                      .map((r) => {
                        const def = getSparePartDefinition(r.partId);
                        return (
                          <button
                            key={r.partId}
                            type="button"
                            disabled={snapshot.management.cash < def.unitCost}
                            onClick={() => onBuySparePart(r.partId)}
                            className="min-h-[40px] px-2.5 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-35 text-[#111722] text-xs font-bold cursor-pointer"
                          >
                            Comprar {def.shortName} ({money(def.unitCost)})
                          </button>
                        );
                      })}
                    {activeTicket.workaroundAvailable && (
                      <button
                        type="button"
                        data-testid="machine-workaround-btn"
                        onClick={() => onApproveWorkaround(activeTicket.id)}
                        className="min-h-[40px] px-2.5 rounded-lg bg-[#233247] hover:bg-[#2d405b] text-[#fde68a] text-xs font-semibold cursor-pointer"
                      >
                        Medida provisória
                      </button>
                    )}
                  </div>
                )}

                {activeTicket.stage === 'awaiting_qualification' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeTicket.requiredToolId &&
                      !snapshot.management.ownedSpecialTools.includes(activeTicket.requiredToolId) && (() => {
                        const tool = getSpecialToolDefinition(activeTicket.requiredToolId);
                        return (
                          <button
                            type="button"
                            disabled={snapshot.management.cash < tool.cost}
                            onClick={() => onBuySpecialTool(tool.id)}
                            className="min-h-[40px] px-2.5 rounded-lg bg-[#4ab2d4] hover:bg-[#66c2e0] disabled:opacity-35 text-[#0c151c] text-xs font-bold cursor-pointer"
                          >
                            Comprar {tool.name} ({money(tool.cost)})
                          </button>
                        );
                      })()}
                    <button
                      type="button"
                      data-testid="machine-outsource-btn"
                      onClick={() => onOutsourceTicket(activeTicket.id)}
                      className="min-h-[40px] px-2.5 rounded-lg bg-[#3b2f1d] hover:bg-[#4e3e26] border border-[#eba030]/40 text-[#fde68a] text-xs font-bold cursor-pointer"
                    >
                      Acionar terceirizada
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeMechanic && (
                    <button
                      type="button"
                      data-testid="machine-verify-mechanic-btn"
                      onClick={() => {
                        const res = onVerifyMechanicService(activeMechanic.id);
                        setVerifyFeedback(res.message);
                      }}
                      className="min-h-[38px] px-2.5 rounded-lg bg-[#1d2d3d] hover:bg-[#273d52] border border-[#94a3b8]/20 text-xs font-semibold text-[#dbe4ee] cursor-pointer"
                    >
                      Conferir execução
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenMaintenancePanel}
                    className="min-h-[38px] px-2.5 rounded-lg bg-[#121924] hover:bg-[#1a2434] border border-[#94a3b8]/18 text-xs text-[#9aa8bb] cursor-pointer"
                  >
                    Central de manutenção
                  </button>
                </div>

                {verifyFeedback && (
                  <p className="rounded bg-[#111722] px-2.5 py-1.5 text-[11px] text-[#fde68a]">
                    {verifyFeedback}
                  </p>
                )}
              </div>
            )}

            {!isStoppedForWork &&
              machineId === 'packaging' &&
              snapshot.factoryIssues.tapeRemaining <= 14 &&
              snapshot.factoryIssues.spareTapeRolls > 0 && (
                <button
                  type="button"
                  onClick={() => onApplyIntervention(machineId, 'replace_tape')}
                  className="w-full min-h-[46px] px-3.5 rounded-lg bg-[#272215] hover:bg-[#332c1b] border border-[#eab308]/50 flex items-center justify-between text-xs font-semibold text-[#fde68a] cursor-pointer"
                >
                  <span>Trocar rolo de fita ({snapshot.factoryIssues.spareTapeRolls} res.)</span>
                  <span className="font-mono tabular-nums font-bold">7m</span>
                </button>
              )}

            {/* Checklist de Comissionamento por modelo */}
            <div className="rounded-lg bg-[#161e2b] border border-[#94a3b8]/16 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#f3f6fa]">
                    Comissionamento · {modelDef.shortName}
                  </div>
                  <div className="text-[11px] text-[#9aa8bb]">
                    {commPenalties.pendingCount === 0
                      ? 'Sem pendências — operação nominal'
                      : `${commPenalties.pendingRequiredCount} obrigatória(s) · afeta desgaste/qualidade`}
                  </div>
                </div>
                <span className="font-mono tabular-nums text-xs font-bold text-[#4ab2d4] shrink-0">
                  {commPenalties.progressPercent}%
                </span>
              </div>

              <div className="h-1.5 w-full bg-[#0e141d] rounded-xs overflow-hidden">
                <div
                  className={`h-full origin-left ${
                    commPenalties.progressPercent === 100
                      ? 'bg-[#42ba84]'
                      : 'bg-[#eba030]'
                  }`}
                  style={{
                    transform: `scaleX(${Math.max(0.03, commPenalties.progressPercent / 100)})`,
                  }}
                />
              </div>

              <div className="space-y-1.5">
                {sortedChecklist.map((item) => {
                  const isRunningThis = machine.activeCommissioningItemId === item.id;
                  return (
                    <div
                      key={item.id}
                      data-testid={`commissioning-item-${item.id}`}
                      className={`rounded-lg border p-2 flex items-center justify-between gap-2 ${
                        item.done
                          ? 'bg-[#141d29]/70 border-[#42ba84]/25'
                          : item.required
                            ? 'bg-[#1c2330] border-[#eba030]/35'
                            : 'bg-[#17202e] border-[#94a3b8]/16'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-semibold leading-tight truncate ${
                              item.done ? 'text-[#8d9cb0] line-through' : 'text-[#f3f6fa]'
                            }`}
                          >
                            {item.name}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-mono tabular-nums">
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              item.required && !item.done
                                ? 'bg-[#eba030]/20 text-[#fde68a]'
                                : 'bg-[#223044] text-[#9aa8bb]'
                            }`}
                          >
                            {item.required ? 'Prioritário' : 'Opcional'}
                          </span>
                          <span className="text-[#4ab2d4]">Peso {item.weight}</span>
                          <span className="text-[#9aa8bb]">{affectsLabelMap[item.affects]}</span>
                        </div>
                      </div>

                      {item.done ? (
                        <span className="shrink-0 min-h-[36px] px-2.5 rounded-md bg-[#163127] text-[#42ba84] text-[11px] font-bold flex items-center">
                          Feito
                        </span>
                      ) : (
                        <button
                          type="button"
                          data-testid={`commissioning-run-${item.id}`}
                          disabled={isStoppedForWork}
                          onClick={() => onStartCommissioningItem(machineId, item.id)}
                          className="shrink-0 min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-40 text-[#111722] text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          {isRunningThis ? 'Em curso' : `Fazer · ${item.durationMin}m`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Última manutenção e histórico estruturado */}
            <div className="rounded-lg bg-[#161e2b] border border-[#94a3b8]/16 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-[#8d9cb0]">
                    Última manutenção
                  </div>
                  <div className="text-xs font-semibold text-[#e6edf5] truncate">
                    {machine.lastMaintenanceSummary ?? 'Partida pré-turno'}
                    {machine.lastMaintenanceAtMin !== null
                      ? ` · ${formatShiftTime(machine.lastMaintenanceAtMin % 480)}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="toggle-maintenance-history"
                  onClick={() => setHistoryOpen((v) => !v)}
                  className="shrink-0 min-h-[36px] px-2.5 rounded-md bg-[#202c3d] hover:bg-[#2a394e] text-xs font-semibold text-[#cbd5e1] flex items-center gap-1 cursor-pointer"
                >
                  <span>
                    Histórico ({machine.maintenanceHistory.length + machineServiceLogs.length})
                  </span>
                  {historyOpen ? (
                    <ChevronUpIcon className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDownIcon className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {historyOpen && (
                <div
                  className="space-y-1.5 pt-1 max-h-48 overflow-y-auto industrial-scroll"
                  data-testid="maintenance-history-list"
                >
                  {machineServiceLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-md bg-[#111722] border border-[#4ab2d4]/20 p-2 text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#4ab2d4]">
                        <span>
                          {log.ticketId} · {log.durationMin}m
                        </span>
                        <span className="text-[#9aa8bb] truncate">{log.responsibleName}</span>
                      </div>
                      <div className="font-semibold text-[#f3f6fa]">{log.diagnosisLabel}</div>
                      <div className="text-[#9aa8bb]">
                        Chamado: {log.callerName} ·{' '}
                        {log.partsUsed.length > 0
                          ? `Peças: ${log.partsUsed.map((p) => `${p.qty}x ${getSparePartDefinition(p.partId).shortName}`).join(', ')}`
                          : 'Sem troca de peça'}
                      </div>
                    </div>
                  ))}
                  {historyNewestFirst.map((entry, idx) => (
                    <div
                      key={`${entry.timestampLabel}-${idx}`}
                      className="rounded-md bg-[#111722] border border-[#94a3b8]/12 p-2 text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#4ab2d4]">
                        <span>{entry.dateLabel ?? entry.timestampLabel}</span>
                        {entry.employee && (
                          <span className="text-[#9aa8bb] truncate">{entry.employee}</span>
                        )}
                      </div>
                      <div className="font-semibold text-[#f3f6fa]">
                        {entry.action ?? entry.note}
                      </div>
                      {entry.result && (
                        <div className="text-[#9aa8bb]">{entry.result}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {!isStoppedForWork && (
                <button
                  type="button"
                  onClick={() => onApplyIntervention(machineId, 'continue')}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#1a2434] hover:bg-[#223045] border border-[#94a3b8]/18 flex items-center justify-between text-xs font-semibold text-[#c6d1df] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <PlayIcon className="w-3.5 h-3.5 text-[#42ba84]" />
                    Manter em operação e monitorar
                  </span>
                  <span className="font-mono tabular-nums text-[#8d9cb0]">0m</span>
                </button>
              )}
            </div>
          </div>
        )}

        {mode === 'evolution' && (
          <div className="space-y-3" data-testid="evolution-panel">
            <div className="flex items-center justify-between rounded-lg bg-[#161e2b] border border-[#94a3b8]/16 px-3 py-2 text-xs">
              <span className="text-[#9aa8bb]">
                Caixa:{' '}
                <strong className="font-mono text-[#f3f6fa]">
                  {money(snapshot.management.cash)}
                </strong>
              </span>
              <span className="font-mono text-[#4ab2d4]">
                Conforto {upgradeMods.comfortCount}/4 · Perf. {upgradeMods.performanceCount}/5
              </span>
            </div>

            {/* Conforto (Posto) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#f3f6fa]">Conforto do Posto (Operador)</span>
                <span className="text-[11px] text-[#4ab2d4]">Acessórios da cabine</span>
              </div>
              {comfortUpgrades.map((upg) => {
                const installed = machine.installedUpgrades.includes(upg.id);
                const canAfford = snapshot.management.cash >= upg.cost;
                return (
                  <div
                    key={upg.id}
                    data-testid={`upgrade-card-${upg.id}`}
                    className={`rounded-lg border p-2.5 flex items-center justify-between gap-2.5 ${
                      installed
                        ? 'bg-[#142321] border-[#42ba84]/35'
                        : 'bg-[#17202e] border-[#94a3b8]/16'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#f3f6fa] leading-snug">
                        {upg.name}
                      </div>
                      <div className="text-[11px] text-[#70d4a6] mt-0.5">
                        {upg.effectSummary}
                      </div>
                    </div>
                    {installed ? (
                      <span
                        data-testid={`upgrade-installed-${upg.id}`}
                        className="shrink-0 min-h-[38px] px-3 rounded-lg bg-[#163127] text-[#42ba84] text-xs font-bold flex items-center"
                      >
                        Instalado
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid={`upgrade-buy-${upg.id}`}
                        disabled={!canAfford}
                        onClick={() => onBuyMachineUpgrade(machineId, upg.id)}
                        className="shrink-0 min-h-[44px] px-3 rounded-lg bg-[#4ab2d4] hover:bg-[#66c2e0] disabled:opacity-35 text-[#0c151c] text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        {money(upg.cost)}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Performance (Máquina) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#f3f6fa]">Componentes da Máquina</span>
                <span className="text-[11px] text-[#eba030]">Conjunto mecânico</span>
              </div>
              {performanceUpgrades.map((upg) => {
                const installed = machine.installedUpgrades.includes(upg.id);
                const canAfford = snapshot.management.cash >= upg.cost;
                return (
                  <div
                    key={upg.id}
                    data-testid={`upgrade-card-${upg.id}`}
                    className={`rounded-lg border p-2.5 flex items-center justify-between gap-2.5 ${
                      installed
                        ? 'bg-[#142321] border-[#42ba84]/35'
                        : 'bg-[#17202e] border-[#94a3b8]/16'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#f3f6fa] leading-snug">
                        {upg.name}
                      </div>
                      <div className="text-[11px] text-[#fde68a] mt-0.5">
                        {upg.effectSummary}
                      </div>
                    </div>
                    {installed ? (
                      <span
                        data-testid={`upgrade-installed-${upg.id}`}
                        className="shrink-0 min-h-[38px] px-3 rounded-lg bg-[#163127] text-[#42ba84] text-xs font-bold flex items-center"
                      >
                        Instalado
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid={`upgrade-buy-${upg.id}`}
                        disabled={!canAfford}
                        onClick={() => onBuyMachineUpgrade(machineId, upg.id)}
                        className="shrink-0 min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-35 text-[#111722] text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        {money(upg.cost)}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Acesso à troca de modelo (Tier 1 -> 2 -> 3) já existente */}
            <button
              type="button"
              onClick={onOpenEquipment}
              className="w-full min-h-[46px] px-3.5 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 flex items-center justify-between text-xs font-semibold text-[#e6edf5] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <CogIcon className="w-4 h-4 text-[#eba030]" />
                <span>Substituir modelo de máquina (Atual: {modelDef.shortName})</span>
              </span>
              <span className="font-mono text-[#4ab2d4]">Nv.{machine.modelTier}/3</span>
            </button>
          </div>
        )}
      </div>
      )}
    </>
  );
};

/* ---------- 1B. MÁQUINA AUXILIAR / PARALELA (ALA 2) ---------- */
const AuxMachineSheetBody: React.FC<{
  auxMachineId: string;
  snapshot: SimulationSnapshot;
  onMaintainAuxMachine: (auxId: string) => void;
  onBuySparePart: (partId: SparePartId) => void;
  onBuySpecialTool: (toolId: SpecialToolId) => void;
  onApproveWorkaround: (ticketId: string) => void;
  onOutsourceTicket: (ticketId: string) => void;
  onOpenEquipment: () => void;
  onOpenMaintenancePanel: () => void;
  onClose: () => void;
}> = ({
  auxMachineId,
  snapshot,
  onMaintainAuxMachine,
  onBuySparePart,
  onBuyWarehouseSupply,
  onRequestWarehouseInventoryAudit,
  onResolveWarehouseAlert,
  onReprioritizeWarehouseRequest,
  onBuySpecialTool,
  onApproveWorkaround,
  onOutsourceTicket,
  onOpenEquipment,
  onOpenMaintenancePanel,
  onClose,
}) => {
  const aux = snapshot.management.installedAuxMachines.find(
    (m) => m.id === auxMachineId
  );
  if (!aux) return null;
  const def = getAuxMachineDefinition(aux.type);
  const activeTicket = snapshot.management.maintenanceTickets.find(
    (t) =>
      t.auxMachineId === aux.id &&
      t.stage !== 'released' &&
      t.stage !== 'aborted_false_alarm'
  );
  const isInstalling = aux.installRemainingMin > 0;
  const isMaintaining = aux.downtimeRemainingMin > 0 || Boolean(activeTicket?.isMachineStopped);
  const statusText = isInstalling
    ? `Instalando · ${Math.max(1, Math.ceil(aux.installRemainingMin))}m`
    : activeTicket
      ? `${getMaintenanceStageLabel(activeTicket.stage)}`
      : isMaintaining
        ? `Manutenção · ${Math.max(1, Math.ceil(aux.downtimeRemainingMin))}m`
        : aux.status === 'NO_MATERIAL'
          ? 'Sem matéria-prima'
          : aux.status === 'BLOCKED'
            ? 'Sem operação na ala'
            : `Em operação · ${def.cycleDurationMin.toFixed(1)}m/un.`;
  const statusColor = isInstalling || isMaintaining
    ? 'text-[#eba030]'
    : aux.status === 'RUNNING'
      ? 'text-[#42ba84]'
      : 'text-[#f87171]';
  const canMaintain =
    !isInstalling &&
    !isMaintaining &&
    !activeTicket &&
    snapshot.management.cash >= def.maintenanceCost;

  const locationLabel = `Ala ${aux.wingIndex + 1} · ${formatGridCoord(aux.gridX, aux.gridY)} · ${aux.footprintW}×${aux.footprintH}`;

  return (
    <>
      <SheetHeader
        icon={<CogIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title={`${aux.code} · ${def.shortName}`}
        statusText={`${locationLabel} · ${statusText}`}
        statusColor={statusColor}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <MiniStat
            label="Condição"
            value={`${Math.round(aux.condition)}%`}
            tone={aux.condition < 55 ? 'text-[#eba030]' : 'text-[#42ba84]'}
          />
          <MiniStat
            label="Produzidas"
            value={`${aux.totalProcessed}`}
            tone="text-[#70d4a6]"
          />
          <MiniStat
            label="Energia/T"
            value={money(def.powerCostPerShift)}
            tone="text-[#c6d1df]"
          />
        </div>

        {activeTicket && (
          <div className="rounded-lg bg-[#152030] border border-[#4ab2d4]/35 p-2.5 space-y-2">
            <div className="text-xs font-bold text-[#f3f6fa]">
              {activeTicket.id} · {getMaintenanceStageLabel(activeTicket.stage)}
            </div>
            <div className="text-[11px] text-[#9aa8bb]">{activeTicket.visibleAction}</div>
            {activeTicket.stage === 'awaiting_parts' && (
              <div className="flex flex-wrap gap-1.5">
                {activeTicket.requiredParts
                  .filter((r) => (snapshot.management.spareParts[r.partId] ?? 0) < r.qty)
                  .map((r) => {
                    const p = getSparePartDefinition(r.partId);
                    return (
                      <button
                        key={r.partId}
                        type="button"
                        onClick={() => onBuySparePart(r.partId)}
                        className="min-h-[40px] px-2.5 rounded-lg bg-[#eba030] text-[#111722] text-xs font-bold cursor-pointer"
                      >
                        Comprar {p.shortName} ({money(p.unitCost)})
                      </button>
                    );
                  })}
                {activeTicket.workaroundAvailable && (
                  <button
                    type="button"
                    onClick={() => onApproveWorkaround(activeTicket.id)}
                    className="min-h-[40px] px-2.5 rounded-lg bg-[#233247] text-[#fde68a] text-xs font-semibold cursor-pointer"
                  >
                    Medida provisória
                  </button>
                )}
              </div>
            )}
            {activeTicket.stage === 'awaiting_qualification' && (
              <div className="flex flex-wrap gap-1.5">
                {activeTicket.requiredToolId &&
                  !snapshot.management.ownedSpecialTools.includes(activeTicket.requiredToolId) && (() => {
                    const tool = getSpecialToolDefinition(activeTicket.requiredToolId);
                    return (
                      <button
                        type="button"
                        onClick={() => onBuySpecialTool(tool.id)}
                        className="min-h-[40px] px-2.5 rounded-lg bg-[#4ab2d4] text-[#0c151c] text-xs font-bold cursor-pointer"
                      >
                        Comprar {tool.name} ({money(tool.cost)})
                      </button>
                    );
                  })()}
                <button
                  type="button"
                  onClick={() => onOutsourceTicket(activeTicket.id)}
                  className="min-h-[40px] px-2.5 rounded-lg bg-[#3b2f1d] text-[#fde68a] text-xs font-bold cursor-pointer"
                >
                  Acionar terceirizada
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!canMaintain}
            onClick={() => onMaintainAuxMachine(aux.id)}
            className="flex-1 min-h-[48px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-35 text-[#111722] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <WrenchIcon className="w-4 h-4" />
            <span>
              Manutenção · {money(def.maintenanceCost)} · {def.maintenanceMinutes}m
            </span>
          </button>
          <button
            type="button"
            onClick={activeTicket ? onOpenMaintenancePanel : onOpenEquipment}
            className="min-h-[48px] px-3.5 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
          >
            {activeTicket ? 'Central' : 'Catálogo'}
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- 2. TELA DEDICADA DO FUNCIONÁRIO (SEM BARRAS DE NECESSIDADE NEM % DE BÔNUS) ---------- */
const MACHINE_ASSIGN_OPTIONS: Array<{ id: MachineId; code: string; label: string }> = [
  { id: 'press', code: 'P-01', label: 'Prensa P-01' },
  { id: 'assembly', code: 'M-02', label: 'Montagem M-02' },
  { id: 'packaging', code: 'E-03', label: 'Embalagem E-03' },
];

const EmployeeSheetBody: React.FC<{
  employeeId: string;
  snapshot: SimulationSnapshot;
  expandedDetails: boolean;
  onToggleDetails: () => void;
  onCallEmployeeBack: (employeeId: string) => void;
  onAskSupervisorCallEmployeeBack: (employeeId: string) => void;
  onGrantEmployeeBreak: (employeeId: string) => void;
  onGrantEmployeeDayOff: (employeeId: string) => void;
  onPressureEmployee: (employeeId: string) => void;
  onGrantEmployeeRaise: (employeeId: string) => void;
  onAssignEmployeeMachine: (employeeId: string, machineId: MachineId | null) => void;
  onChangeEmployeeRole: (employeeId: string, newRole: EmployeeRole) => void;
  onWarnEmployee: (employeeId: string) => void;
  onDismissEmployee: (employeeId: string, cause: 'without_cause' | 'just_cause') => void;
  onStartTraining: (employeeId: string, courseId: TrainingCourseId) => void;
  onTalkToEmployee: (employeeId: string) => void;
  onAssignTicket: (ticketId: string, mechanicId: string | null) => void;
  onReprioritizeTicket: (ticketId: string, priority: MaintenancePriority) => void;
  onVerifyMechanicService: (mechanicOrTicketId: string) => {
    verified: boolean;
    caughtFaking: boolean;
    message: string;
  };
  onResolveSupervisorAdvisory: (
    advisoryId: string,
    decision: 'delegate' | 'handle_personally' | 'dismiss'
  ) => void;
  onResolveQAInspection: (
    recordId: string,
    action: 'rework' | 'scrap' | 'resample' | 'call_supervisor' | 'release'
  ) => void;
  onInspectMachine: (machineId: MachineId) => void;
  onOpenWarehouse: () => void;
  onOpenHR: () => void;
  onOpenMaintenancePanel: () => void;
  onClose: () => void;
}> = ({
  employeeId,
  snapshot,
  expandedDetails,
  onToggleDetails,
  onCallEmployeeBack,
  onAskSupervisorCallEmployeeBack,
  onGrantEmployeeBreak,
  onGrantEmployeeDayOff,
  onPressureEmployee,
  onGrantEmployeeRaise,
  onAssignEmployeeMachine,
  onChangeEmployeeRole,
  onWarnEmployee,
  onDismissEmployee,
  onStartTraining,
  onTalkToEmployee,
  onAssignTicket,
  onReprioritizeTicket,
  onVerifyMechanicService,
  onResolveSupervisorAdvisory,
  onResolveQAInspection,
  onInspectMachine,
  onOpenWarehouse,
  onOpenHR,
  onOpenMaintenancePanel,
  onClose,
}) => {
  const [selectedCourse, setSelectedCourse] = useState<TrainingCourseId>('machine_operation');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);

  const emp = snapshot.management.employees.find((e) => e.id === employeeId);
  if (!emp) return null;

  const absNow = snapshot.management.totalElapsedMin + snapshot.elapsedMin;
  const linkedWorker = emp.linkedWorkerId ? snapshot.workers[emp.linkedWorkerId] : undefined;
  const effectiveBehavior = emp.onDayOff
    ? 'day_off'
    : emp.refusingUntilMin > absNow
      ? 'refusing'
      : linkedWorker
        ? linkedWorker.behavior
        : (emp.breakBehavior ?? 'working');

  const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === emp.role);
  const hiredRoleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === (emp.hiredRole ?? emp.role));
  const state = formatWorkerBehavior(effectiveBehavior);
  const assignedMachine = emp.assignedMachineId ? snapshot.machines[emp.assignedMachineId] : null;
  const activeTraining = snapshot.management.trainingAssignments.find(
    (t) => t.employeeId === emp.id
  );
  const recentWarnings = (emp.warnings ?? []).filter((t) => absNow - t <= 10080).length;
  const severance = estimateSeverance(emp);

  const mechanicTicket =
    emp.role === 'mechanic' && emp.activeTicketId
      ? snapshot.management.maintenanceTickets.find((t) => t.id === emp.activeTicketId)
      : undefined;
  const openMaintenanceQueue =
    emp.role === 'mechanic'
      ? sortTicketsByPriority(
          snapshot.management.maintenanceTickets.filter(
            (t) =>
              t.stage !== 'released' &&
              t.stage !== 'aborted_false_alarm' &&
              t.id !== mechanicTicket?.id
          )
        )
      : [];
  const mechanicServiceLogs =
    emp.role === 'mechanic'
      ? [...snapshot.management.maintenanceLogs]
          .filter((l) => l.responsibleEmployeeId === emp.id)
          .reverse()
      : [];

  const dialogue =
    emp.lastDialogue ||
    linkedWorker?.lastDialogue ||
    '"Tô por aqui acompanhando o setor, chefe. Qualquer ajuste só avisar."';
  const liveBubble =
    emp.activeBubble && absNow < emp.activeBubble.expiresAtMin ? emp.activeBubble.text : null;

  const hasSupervisor =
    snapshot.management.supervisorsOnDuty > 0 ||
    snapshot.management.employees.some(
      (e) =>
        e.active &&
        e.shift === snapshot.management.activeShift &&
        e.role === 'supervisor' &&
        !e.onDayOff &&
        (e.breakBehavior ?? 'working') === 'working'
    );

  const historyList = [...(emp.history ?? [])].reverse();

  return (
    <>
      <SheetHeader
        icon={<UserHardhatIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title={emp.name}
        statusText={`${roleDef?.name ?? emp.role} · ${state.label}`}
        statusColor={state.tone}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto industrial-scroll p-3.5 space-y-3" data-testid="employee-screen">
        {/* MODO RESUMO: comportamento observado, fala e ações essenciais */}
        {!expandedDetails && (
          <div className="space-y-2.5" data-testid="employee-glance-summary">
            <div
              data-testid="employee-dialogue-box"
              className="rounded-lg bg-[#17202e] border border-[#94a3b8]/18 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-xs font-bold ${state.tone}`}>
                  {getEmployeeBehaviorLabel(effectiveBehavior, emp.onDayOff)}
                </span>
                <span className="font-mono text-[10px] text-[#8d9cb0]">
                  {assignedMachine
                    ? `Posto ${assignedMachine.code}`
                    : emp.role === 'supervisor' && emp.supervisorState
                      ? emp.supervisorState.targetLabel
                      : emp.role === 'quality' && emp.qaState
                        ? emp.qaState.targetLabel
                        : emp.role === 'storekeeper' && emp.storekeeperState
                          ? 'Almoxarifado'
                          : `T${emp.shift}`}
                  {recentWarnings > 0 ? ` · Adv ${recentWarnings}/3` : ''}
                </span>
              </div>

              {liveBubble && (
                <div className="rounded-md bg-[#221d14] border border-[#eba030]/40 px-2.5 py-1.5 text-[11px] text-[#fde68a]">
                  Comentou agora: “{liveBubble}”
                </div>
              )}

              <p className="rounded-md bg-[#111824] px-2.5 py-2 text-xs leading-relaxed text-[#eef3f8] italic">
                {dialogue}
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="talk-employee-btn"
                  onClick={() => onTalkToEmployee(emp.id)}
                  className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ChatWorkerIcon className="w-4 h-4 shrink-0" />
                  <span>Conversar · 2m</span>
                </button>

                {assignedMachine && (
                  <button
                    type="button"
                    data-testid="employee-open-machine-btn"
                    onClick={() => onInspectMachine(assignedMachine.id)}
                    className="min-h-[44px] px-3 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <CogIcon className="w-4 h-4 shrink-0" />
                    <span>{assignedMachine.code}</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="toggle-sheet-details"
                  onClick={onToggleDetails}
                  className="min-h-[44px] px-3.5 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Detalhes</span>
                  <ChevronDownIcon className="w-4 h-4" />
                </button>
              </div>
            </div>

            {emp.pendingRequest && (
              <div className="rounded-lg bg-[#272015] border border-[#eba030]/45 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#fde68a]">
                  {emp.pendingRequest === 'raise'
                    ? 'Pedindo reajuste salarial'
                    : 'Pedindo folga para descansar'}
                </span>
                {emp.pendingRequest === 'raise' && (
                  <button
                    type="button"
                    data-testid="grant-raise-btn"
                    onClick={() => onGrantEmployeeRaise(emp.id)}
                    className="min-h-[40px] px-3 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Conceder reajuste
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {expandedDetails && (
          <>
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#94a3b8]/10">
              <span className="text-[11px] font-semibold text-[#8d9cb0]">
                Ficha completa · {roleDef?.name ?? emp.role}
              </span>
              <button
                type="button"
                data-testid="toggle-sheet-details"
                onClick={onToggleDetails}
                className="min-h-[34px] px-2.5 rounded-md bg-[#182231] hover:bg-[#202d40] text-[11px] font-semibold text-[#cbd5e1] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ChevronUpIcon className="w-3.5 h-3.5" />
                <span>Resumo</span>
              </button>
            </div>

            {/* 1. IDENTIDADE, FUNÇÃO E HISTÓRICO OBSERVÁVEL (ZERO BARRAS, ZERO %, ZERO TRAÇOS OCULTOS) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-[#8d9cb0]">Contratado</div>
                <div className="text-xs font-semibold text-[#e6edf5] truncate mt-0.5">
                  {hiredRoleDef?.name ?? emp.role}
                </div>
              </div>
              <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-[#8d9cb0]">Função atual</div>
                <div className="text-xs font-semibold text-[#4ab2d4] truncate mt-0.5">
                  {roleDef?.name ?? emp.role} · Nv.{emp.promotionLevel + 1}
                </div>
              </div>
              <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-[#8d9cb0]">Experiência</div>
                <div className="text-xs font-semibold text-[#70d4a6] truncate mt-0.5">
                  {emp.experienceYears.toFixed(1)} anos
                </div>
                <div className="text-[10px] font-mono text-[#8d9cb0]">
                  {emp.certifications.length} curso(s)
                </div>
              </div>
              <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-1.5 min-w-0">
                <div className="text-[10px] text-[#8d9cb0]">Escala · Conduta</div>
                <div className="text-xs font-mono font-semibold text-[#f3f6fa] mt-0.5">
                  T{emp.shift} · Adv {recentWarnings}/3
                </div>
                <div className="text-[10px] text-[#e7b45e] truncate">
                  {emp.onDayOff ? 'De folga hoje' : money(emp.salaryPerShift) + '/T'}
                </div>
              </div>
            </div>

            {/* 2. COMPORTAMENTO OBSERVADO E CONVERSA */}
            <div
              data-testid="employee-dialogue-box"
              className="rounded-lg bg-[#17202e] border border-[#94a3b8]/18 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-xs font-bold ${state.tone}`}>
                  {getEmployeeBehaviorLabel(effectiveBehavior, emp.onDayOff)}
                </span>
                <span className="font-mono text-[10px] text-[#8d9cb0]">
                  {assignedMachine ? `Posto ${assignedMachine.code}` : 'Sem posto fixo'}
                </span>
              </div>

              {liveBubble && (
                <div className="rounded-md bg-[#221d14] border border-[#eba030]/40 px-2.5 py-1.5 text-[11px] text-[#fde68a]">
                  Comentou agora: “{liveBubble}”
                </div>
              )}

              <p className="rounded-md bg-[#111824] px-2.5 py-2 text-xs leading-relaxed text-[#eef3f8] italic">
                {dialogue}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="talk-employee-btn"
                  onClick={() => onTalkToEmployee(emp.id)}
                  className="min-h-[46px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ChatWorkerIcon className="w-4 h-4 shrink-0" />
                  <span>Conversar · 2m</span>
                </button>

                {assignedMachine ? (
                  <button
                    type="button"
                    data-testid="employee-open-machine-btn"
                    onClick={() => onInspectMachine(assignedMachine.id)}
                    className="min-h-[46px] px-3 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CogIcon className="w-4 h-4 shrink-0" />
                    <span>Ver {assignedMachine.code}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenHR}
                    className="min-h-[46px] px-3 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
                  >
                    Painel de equipe
                  </button>
                )}
              </div>
            </div>

            {emp.pendingRequest && (
              <div className="rounded-lg bg-[#272015] border border-[#eba030]/45 px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#fde68a]">
                  {emp.pendingRequest === 'raise'
                    ? 'Pedindo reajuste salarial'
                    : 'Pedindo folga para descansar'}
                </span>
                {emp.pendingRequest === 'raise' && (
                  <button
                    type="button"
                    data-testid="grant-raise-btn"
                    onClick={() => onGrantEmployeeRaise(emp.id)}
                    className="min-h-[40px] px-3 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold cursor-pointer"
                  >
                    Conceder reajuste
                  </button>
                )}
              </div>
            )}

            {/* 2B. OPERAÇÃO DEDICADA DO MECÂNICO (CHAMADO ATIVO, FILA, FERRAMENTAS E HISTÓRICO) */}
            {emp.role === 'mechanic' && (
              <div
                data-testid="mechanic-operations-panel"
                className="rounded-lg bg-[#152030] border border-[#4ab2d4]/30 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#f3f6fa] flex items-center gap-1.5">
                <WrenchIcon className="w-4 h-4 text-[#eba030]" />
                Atuação Técnica
              </span>
              <span className="font-mono text-[11px] text-[#4ab2d4]">
                {emp.maintenanceTasksCompleted ?? 0} serviço(s) concluído(s)
              </span>
            </div>

            <div className="rounded-md bg-[#101722] px-2.5 py-2 text-xs space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-[#8d9cb0]">
                Atividade observada
              </div>
              <div className="font-semibold text-[#eef3f8]">
                {emp.mechanicActionLabel ?? 'Na oficina / bancada de peças'}
              </div>
            </div>

            {mechanicTicket ? (
              <div
                data-testid="mechanic-active-ticket"
                className="rounded-md bg-[#111926] border border-[#eba030]/35 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#f3f6fa]">
                    {mechanicTicket.id} · {mechanicTicket.targetCode} ({mechanicTicket.targetName})
                  </div>
                  <select
                    value={mechanicTicket.priority}
                    onChange={(e) =>
                      onReprioritizeTicket(
                        mechanicTicket.id,
                        e.target.value as MaintenancePriority
                      )
                    }
                    className="min-h-[32px] rounded bg-[#0c131d] border border-[#94a3b8]/25 px-2 text-[11px] text-[#fde68a]"
                  >
                    <option value="emergency">Emergência</option>
                    <option value="corrective">Corretiva</option>
                    <option value="preventive">Preventiva</option>
                  </select>
                </div>
                <div className="text-[11px] text-[#4ab2d4]">
                  {getMaintenanceStageLabel(mechanicTicket.stage)} · {mechanicTicket.visibleAction}
                </div>
                <div className="text-[11px] text-[#9aa8bb]">
                  Origem: {getCallSourceLabel(mechanicTicket.source)} ({mechanicTicket.callerName})
                  {(() => {
                    const cKey =
                      mechanicTicket.callerEmployeeId ??
                      `${mechanicTicket.source}:${mechanicTicket.callerName}`;
                    const cred = formatCallerCredibilityNote(
                      snapshot.management.callerCredibility[cKey]
                    );
                    return cred ? ` · ${cred}` : '';
                  })()}
                </div>
                {mechanicTicket.partsConsumed.length > 0 && (
                  <div className="text-[10px] font-mono text-[#70d4a6]">
                    Peças aplicadas:{' '}
                    {mechanicTicket.partsConsumed
                      .map((p) => `${p.qty}x ${getSparePartDefinition(p.partId).shortName}`)
                      .join(', ')}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-[#8d9cb0]">
                Sem chamado atribuído no momento. Fazendo rondas e apoiando a oficina.
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="verify-mechanic-service-btn"
                onClick={() => {
                  const res = onVerifyMechanicService(emp.id);
                  setVerifyMsg(res.message);
                }}
                className="min-h-[42px] px-3 rounded-lg bg-[#233548] hover:bg-[#2c435b] border border-[#4ab2d4]/30 text-xs font-bold text-[#e6edf5] cursor-pointer"
              >
                Verificar serviço (Supervisor)
              </button>
              <button
                type="button"
                onClick={onOpenMaintenancePanel}
                className="min-h-[42px] px-3 rounded-lg bg-[#161f2d] hover:bg-[#1e2a3d] border border-[#94a3b8]/20 text-xs font-semibold text-[#cbd5e1] cursor-pointer"
              >
                Almoxarifado & Fila
              </button>
            </div>

            {verifyMsg && (
              <div
                data-testid="verify-mechanic-feedback"
                className="rounded-md bg-[#1d1912] border border-[#eba030]/40 px-2.5 py-1.5 text-[11px] text-[#fde68a]"
              >
                {verifyMsg}
              </div>
            )}

            {openMaintenanceQueue.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-[#94a3b8]/12">
                <div className="text-[11px] font-semibold text-[#9aa8bb]">
                  Fila aberta ({openMaintenanceQueue.length})
                </div>
                {openMaintenanceQueue.slice(0, 4).map((t) => (
                  <div
                    key={t.id}
                    className="rounded bg-[#101722] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[#4ab2d4]">{t.id}</span> ·{' '}
                      <span className="font-semibold text-[#e6edf5]">{t.targetCode}</span>{' '}
                      <span className="text-[#9aa8bb]">
                        ({t.priority === 'emergency' ? 'Emerg.' : t.priority === 'corrective' ? 'Corret.' : 'Prev.'})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAssignTicket(t.id, emp.id)}
                      className="shrink-0 min-h-[34px] px-2.5 rounded bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] font-bold cursor-pointer"
                    >
                      Atender
                    </button>
                  </div>
                ))}
              </div>
            )}

            {mechanicServiceLogs.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-[#94a3b8]/12">
                <div className="text-[11px] font-semibold text-[#9aa8bb]">
                  Serviços recentes ({mechanicServiceLogs.length})
                </div>
                <div className="max-h-36 overflow-y-auto industrial-scroll space-y-1">
                  {mechanicServiceLogs.slice(0, 6).map((log) => (
                    <div
                      key={log.id}
                      className="rounded bg-[#0f1621] px-2.5 py-1.5 text-[10px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-[#4ab2d4] font-mono">
                        <span>
                          {log.ticketId} · {log.targetCode}
                        </span>
                        <span>{log.durationMin}m</span>
                      </div>
                      <div className="text-[#e6edf5] font-semibold">{log.diagnosisLabel}</div>
                      <div className="text-[#9aa8bb]">
                        {log.outcome === 'false_alarm'
                          ? 'Alarme falso confirmado'
                          : log.outcome === 'fake_completed'
                            ? 'Liberado sem consumo de peça'
                            : log.outcome === 'workaround'
                              ? 'Medida provisória aplicada'
                              : log.outcome === 'wrong_diagnosis'
                                ? 'Falha persistiu após entrega'
                                : 'Reparo concluído'}
                        {log.reworkTriggered ? ' · Retrabalho aberto' : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2C. TRANSPORTE LOGÍSTICO ATIVO (EMPILHADEIRA OU CARGA MANUAL) */}
        {(emp.activeLogisticsTaskId || emp.logisticsActionLabel) && (
          <div
            data-testid="employee-logistics-panel"
            className="rounded-lg bg-[#162230] border border-[#eba030]/30 p-3 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#f3f6fa] flex items-center gap-1.5">
                <PackageIcon className="w-3.5 h-3.5 text-[#eba030]" />
                Movimentação interna
              </span>
              <span className="text-[11px] font-mono text-[#eba030]">
                {snapshot.management.forklift.operatorEmployeeId === emp.id
                  ? 'Empilhadeira'
                  : 'Transporte manual'}
              </span>
            </div>
            <p className="text-[11px] text-[#dbe4ee]">
              {emp.logisticsActionLabel ?? 'Em deslocamento de carga pela fábrica.'}
            </p>
            {(emp.carryingQuantity ?? 0) > 0 && (
              <div className="text-[10px] font-mono text-[#4ab2d4]">
                Carga atual: {emp.carryingQuantity} un.
              </div>
            )}
          </div>
        )}

        {/* 2D. ROTINA, AVISOS E HISTÓRICO DO SUPERVISOR (SEM TRAÇOS OCULTOS NEM %) */}
        {emp.role === 'supervisor' && (
          <div
            data-testid="supervisor-operations-panel"
            className="rounded-lg bg-[#152131] border border-[#4ab2d4]/30 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#f3f6fa] flex items-center gap-1.5">
                <ClipboardIcon className="w-3.5 h-3.5 text-[#4ab2d4]" />
                Supervisão no chão de fábrica
              </span>
              <span className="text-[11px] font-mono text-[#4ab2d4]">
                {emp.supervisorState?.phase === 'investigating'
                  ? 'Investigando'
                  : emp.supervisorState?.phase === 'conversing'
                    ? 'Conversando'
                    : 'Em ronda'}
              </span>
            </div>

            <div className="rounded-md bg-[#101722] border border-[#94a3b8]/16 px-2.5 py-2 space-y-1">
              <div className="text-[11px] font-semibold text-[#eef3f8]">
                {emp.supervisorState?.visibleAction ?? 'Patrulhando os setores do turno'}
              </div>
              {emp.supervisorState?.targetLabel && (
                <div className="text-[10px] text-[#9aa8bb]">
                  Setor acompanhado: <span className="text-[#dbe4ee]">{emp.supervisorState.targetLabel}</span>
                </div>
              )}
            </div>

            {(() => {
              const openAdvisories = (snapshot.management.supervisorAdvisories ?? []).filter(
                (adv) => adv.supervisorId === emp.id && adv.status === 'open'
              );
              const supLogs = [...(snapshot.management.supervisorLogs ?? [])]
                .filter((log) => log.supervisorId === emp.id)
                .reverse();
              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#e7b45e]">
                      Avisos e recomendações ({openAdvisories.length})
                    </div>
                    {openAdvisories.length === 0 ? (
                      <div className="text-[11px] text-[#8d9cb0]">
                        Nenhum aviso pendente deste supervisor no momento.
                      </div>
                    ) : (
                      openAdvisories.slice(0, 4).map((adv) => (
                        <div
                          key={adv.id}
                          data-testid={`supervisor-advisory-${adv.id}`}
                          className="rounded-md bg-[#1a2230] border border-[#eba030]/35 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span className="text-[#e7b45e]">{adv.timeLabel}</span>
                            <span className="text-[#9aa8bb]">
                              {adv.severity === 'urgent'
                                ? 'Urgente'
                                : adv.severity === 'attention'
                                  ? 'Atenção'
                                  : 'Registro'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#eef3f8] leading-snug">{adv.message}</p>
                          <p className="text-[10px] text-[#a7b6c8]">
                            Recomendação: {adv.recommendedAction}
                          </p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {adv.canDelegateToSupervisor && (
                              <button
                                type="button"
                                data-testid={`advisory-delegate-${adv.id}`}
                                onClick={() => onResolveSupervisorAdvisory(adv.id, 'delegate')}
                                className="min-h-[36px] px-2.5 rounded bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-[11px] font-bold cursor-pointer"
                              >
                                Autorizar supervisor
                              </button>
                            )}
                            {adv.canDelegateToSupervisor && (
                              <button
                                type="button"
                                data-testid={`advisory-personal-${adv.id}`}
                                onClick={() => onResolveSupervisorAdvisory(adv.id, 'handle_personally')}
                                className="min-h-[36px] px-2.5 rounded bg-[#27364c] hover:bg-[#324663] text-[#e6edf5] text-[11px] font-semibold cursor-pointer"
                              >
                                Tratar pessoalmente
                              </button>
                            )}
                            {adv.targetMachineId && (
                              <button
                                type="button"
                                onClick={() => onInspectMachine(adv.targetMachineId!)}
                                className="min-h-[36px] px-2.5 rounded bg-[#1d2b3e] hover:bg-[#283c56] text-[#7dd3fc] text-[11px] font-semibold cursor-pointer"
                              >
                                Ver máquina
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onResolveSupervisorAdvisory(adv.id, 'dismiss')}
                              className="min-h-[36px] px-2.5 rounded bg-[#121924] border border-[#94a3b8]/22 text-[#9aa8bb] hover:text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Ciente
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-1 pt-1 border-t border-[#94a3b8]/12">
                    <div className="text-[11px] font-semibold text-[#9aa8bb]">
                      Histórico de investigações e ações ({supLogs.length})
                    </div>
                    {supLogs.length === 0 ? (
                      <div className="text-[11px] text-[#8d9cb0]">
                        Aguardando conclusão da primeira ronda de investigação.
                      </div>
                    ) : (
                      <div
                        data-testid="supervisor-history-list"
                        className="max-h-40 overflow-y-auto industrial-scroll space-y-1"
                      >
                        {supLogs.slice(0, 12).map((log) => (
                          <div
                            key={log.id}
                            className="rounded bg-[#0f1621] px-2.5 py-1.5 text-[10px] space-y-0.5"
                          >
                            <div className="flex items-center justify-between text-[#4ab2d4] font-mono">
                              <span>{log.targetLabel}</span>
                              <span>{log.timeLabel}</span>
                            </div>
                            <div className="text-[#e6edf5] font-medium">{log.finding}</div>
                            <div className="text-[#9aa8bb]">{log.actionTaken}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* 2E. ROTINA FÍSICA, INSPEÇÕES, HIPÓTESES E HISTÓRICO DO QA (SEM % NEM VARIÁVEIS OCULTAS) */}
        {emp.role === 'quality' && (
          <div
            data-testid="qa-operations-panel"
            className="rounded-lg bg-[#122229] border border-[#34d399]/35 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#f3f6fa] flex items-center gap-1.5">
                <QualityCheckIcon className="w-3.5 h-3.5 text-[#34d399]" />
                Qualidade no chão de fábrica
              </span>
              <span
                data-testid="qa-live-phase"
                className="text-[11px] font-mono text-[#34d399]"
              >
                {emp.qaState?.stage === 'follow_up'
                  ? 'Acompanhando'
                  : emp.qaState?.phase === 'collecting_sample'
                    ? 'Coletando amostra'
                    : emp.qaState?.phase === 'inspecting'
                      ? 'Inspecionando'
                      : emp.qaState?.phase === 'conversing'
                        ? 'Conversando'
                        : emp.qaState?.phase === 'recording'
                          ? 'Registrando'
                          : emp.qaState?.phase === 'waiting'
                            ? 'Aguardando retorno'
                            : emp.qaState?.phase === 'returning'
                              ? 'Retornando'
                              : 'Andando'}
              </span>
            </div>

            <div className="rounded-md bg-[#0e1920] border border-[#94a3b8]/16 px-2.5 py-2 space-y-1">
              <div className="text-[11px] font-semibold text-[#eef3f8]">
                {emp.qaState?.visibleAction ?? 'Em ronda de amostragem pelas áreas produtivas'}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#9aa8bb]">
                {emp.qaState?.targetLabel && (
                  <span>
                    Área: <span className="text-[#dbe4ee]">{emp.qaState.targetLabel}</span>
                  </span>
                )}
                {emp.qaState?.sampleLotCode && (
                  <span className="font-mono text-[#70d4a6]">
                    {emp.qaState.sampleLotCode}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 font-mono tabular-nums text-[10px]">
              <div className="rounded bg-[#0e1721] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Retidos</div>
                <div className="text-[#70d4a6] font-bold">{snapshot.management.defectsCaught}</div>
              </div>
              <div className="rounded bg-[#0e1721] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Quarent.</div>
                <div className="text-[#eba030] font-bold">
                  {snapshot.management.qaMetrics?.quarantinedBoxes ?? 0}
                </div>
              </div>
              <div className="rounded bg-[#0e1721] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Retrab.</div>
                <div className="text-[#7dd3fc] font-bold">
                  {snapshot.management.qaMetrics?.reworkedBoxes ?? 0}
                </div>
              </div>
              <div className="rounded bg-[#0e1721] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Reclam.</div>
                <div className="text-[#f87171] font-bold">
                  {snapshot.management.qaMetrics?.customerComplaints ?? 0}
                </div>
              </div>
            </div>

            {(() => {
              const allInspections = [...(snapshot.management.qaInspections ?? [])].reverse();
              const openFindings = allInspections.filter(
                (rec) => rec.status === 'open' || rec.status === 'awaiting_supervisor'
              );
              const hasSupervisor = snapshot.management.employees.some(
                (e) =>
                  e.active &&
                  e.role === 'supervisor' &&
                  e.shift === snapshot.management.activeShift &&
                  !e.onDayOff
              );
              return (
                <>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#e7b45e]">
                      Ocorrências abertas ({openFindings.length})
                    </div>
                    {openFindings.length === 0 ? (
                      <div className="text-[11px] text-[#8d9cb0]">
                        Nenhuma ocorrência pendente de decisão no momento.
                      </div>
                    ) : (
                      openFindings.slice(0, 4).map((rec) => (
                        <div
                          key={rec.id}
                          data-testid={`qa-record-${rec.id}`}
                          className="rounded-md bg-[#16212c] border border-[#eba030]/35 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span className="text-[#70d4a6]">
                              {rec.lotCode} · {rec.areaLabel}
                            </span>
                            <span className="text-[#9aa8bb]">{rec.dateLabel}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#eef3f8]">
                              {QA_OUTCOME_LABELS[rec.outcome]}
                            </span>
                            <span className="text-[10px] text-[#9aa8bb]">{rec.productName}</span>
                          </div>
                          <p className="text-[11px] text-[#dbe4ee] leading-snug">
                            {rec.problemSummary}
                          </p>
                          {rec.evidenceNotes && rec.evidenceNotes.length > 0 && (
                            <ul className="space-y-0.5 pl-3 list-disc text-[10px] text-[#c7d4e2]">
                              {rec.evidenceNotes.map((ev, idx) => (
                                <li key={`${rec.id}-ev-${idx}`}>{ev}</li>
                              ))}
                            </ul>
                          )}
                          {rec.involvedEmployeeName && (
                            <div className="text-[10px] text-[#9aa8bb]">
                              Envolvido: <span className="text-[#e6edf5]">{rec.involvedEmployeeName}</span>
                              {rec.operatorStatement ? ` — "${rec.operatorStatement}"` : ''}
                            </div>
                          )}
                          {rec.hypotheses.length > 0 && (
                            <div className="rounded bg-[#0f1720] px-2 py-1.5 space-y-1">
                              <div className="text-[10px] font-semibold text-[#7dd3fc]">
                                Hipóteses de investigação
                              </div>
                              {rec.hypotheses.map((hyp, idx) => (
                                <div key={`${rec.id}-h-${idx}`} className="text-[10px] text-[#b9c6d6]">
                                  <span className="text-[#e6edf5] font-semibold">
                                    {QA_CAUSE_LABELS[hyp.kind]}:
                                  </span>{' '}
                                  {hyp.evidenceNote}
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <button
                              type="button"
                              data-testid={`qa-action-rework-${rec.id}`}
                              onClick={() => onResolveQAInspection(rec.id, 'rework')}
                              className="min-h-[34px] px-2.5 rounded bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-[11px] font-bold cursor-pointer"
                            >
                              Retrabalhar
                            </button>
                            <button
                              type="button"
                              data-testid={`qa-action-scrap-${rec.id}`}
                              onClick={() => onResolveQAInspection(rec.id, 'scrap')}
                              className="min-h-[34px] px-2.5 rounded bg-[#3b2025] hover:bg-[#4e2930] border border-[#f87171]/35 text-[#fca5a5] text-[11px] font-semibold cursor-pointer"
                            >
                              Descartar
                            </button>
                            <button
                              type="button"
                              data-testid={`qa-action-resample-${rec.id}`}
                              onClick={() => onResolveQAInspection(rec.id, 'resample')}
                              className="min-h-[34px] px-2.5 rounded bg-[#1d2b3e] hover:bg-[#283c56] text-[#7dd3fc] text-[11px] font-semibold cursor-pointer"
                            >
                              Nova amostra
                            </button>
                            {hasSupervisor && rec.status !== 'awaiting_supervisor' && (
                              <button
                                type="button"
                                data-testid={`qa-action-supervisor-${rec.id}`}
                                onClick={() => onResolveQAInspection(rec.id, 'call_supervisor')}
                                className="min-h-[34px] px-2.5 rounded bg-[#2a3346] hover:bg-[#38445c] text-[#f0c77f] text-[11px] font-semibold cursor-pointer"
                              >
                                Chamar supervisor
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid={`qa-action-release-${rec.id}`}
                              onClick={() => onResolveQAInspection(rec.id, 'release')}
                              className="min-h-[34px] px-2.5 rounded bg-[#121924] border border-[#94a3b8]/22 text-[#9aa8bb] hover:text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Liberar lote
                            </button>
                            {rec.machineId && (
                              <button
                                type="button"
                                onClick={() => onInspectMachine(rec.machineId!)}
                                className="min-h-[34px] px-2.5 rounded bg-[#162333] text-[#7dd3fc] text-[11px] font-semibold cursor-pointer"
                              >
                                Ver máquina
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-1 pt-1 border-t border-[#94a3b8]/12">
                    <div className="text-[11px] font-semibold text-[#9aa8bb]">
                      Histórico de inspeções ({allInspections.length})
                    </div>
                    {allInspections.length === 0 ? (
                      <div className="text-[11px] text-[#8d9cb0]">
                        Aguardando conclusão da primeira coleta e inspeção em campo.
                      </div>
                    ) : (
                      <div
                        data-testid="qa-history-list"
                        className="max-h-48 overflow-y-auto industrial-scroll space-y-1.5"
                      >
                        {allInspections.slice(0, 16).map((rec) => (
                          <div
                            key={`hist-${rec.id}`}
                            className="rounded bg-[#0e1721] px-2.5 py-1.5 text-[10px] space-y-0.5 border border-[#94a3b8]/10"
                          >
                            <div className="flex items-center justify-between gap-2 font-mono">
                              <span className="text-[#70d4a6]">
                                {rec.lotCode} · {rec.areaLabel}
                              </span>
                              <span className="text-[#8d9cb0]">{rec.dateLabel}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[#eef3f8] font-medium">
                              <span>{QA_OUTCOME_LABELS[rec.outcome]}</span>
                              <span className="text-[#9aa8bb] font-normal">{rec.productName}</span>
                            </div>
                            <div className="text-[#b9c6d6]">{rec.problemSummary}</div>
                            {rec.evidenceNotes && rec.evidenceNotes.length > 0 && (
                              <ul className="space-y-0.5 pl-3 list-disc text-[#a9b8ca]">
                                {rec.evidenceNotes.slice(0, 3).map((ev, idx) => (
                                  <li key={`hist-${rec.id}-ev-${idx}`}>{ev}</li>
                                ))}
                              </ul>
                            )}
                            {rec.involvedEmployeeName && (
                              <div className="text-[#8d9cb0]">
                                Envolvido: {rec.involvedEmployeeName} · Inspetor: {rec.inspectorName}
                              </div>
                            )}
                            <div className="text-[#9aa8bb]">Ação: {rec.actionTaken}</div>
                            {rec.followUpOutcome && (
                              <div className="text-[#7dd3fc]">Retorno: {rec.followUpOutcome}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* 2F. ROTINA FÍSICA DO ALMOXARIFE NO ALMOXARIFADO */}
        {emp.role === 'storekeeper' && (
          <div
            data-testid="storekeeper-operations-panel"
            className="rounded-lg bg-[#112426] border border-[#2dd4bf]/35 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#f3f6fa] flex items-center gap-1.5">
                <PackageIcon className="w-3.5 h-3.5 text-[#2dd4bf]" />
                Atuação no Almoxarifado
              </span>
              <span
                data-testid="storekeeper-live-phase"
                className="text-[11px] font-mono text-[#5eead4]"
              >
                {emp.storekeeperState?.phase === 'walking_to_dock'
                  ? 'Indo à doca'
                  : emp.storekeeperState?.phase === 'checking_inbound'
                    ? 'Conferindo volumes'
                    : emp.storekeeperState?.phase === 'putting_away'
                      ? 'Armazenando'
                      : emp.storekeeperState?.phase === 'searching_shelf' ||
                          emp.storekeeperState?.phase === 'separating'
                        ? 'Separando pedido'
                        : emp.storekeeperState?.phase === 'delivering'
                          ? 'No balcão / entrega'
                          : emp.storekeeperState?.phase === 'inventory_count'
                            ? 'Inventário físico'
                            : 'Organizando setor'}
              </span>
            </div>

            <div className="rounded-md bg-[#0c191c] border border-[#94a3b8]/16 px-2.5 py-2 space-y-1">
              <div className="text-[11px] font-semibold text-[#eef3f8]">
                {emp.storekeeperState?.visibleAction ??
                  'Organizando prateleiras e conferindo o balcão'}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#9aa8bb]">
                <span>
                  Setor atual:{' '}
                  <span className="text-[#dbe4ee]">
                    {WAREHOUSE_ZONE_LABELS[
                      emp.storekeeperState?.targetZone ?? 'picking_counter'
                    ]}
                  </span>
                </span>
                {emp.storekeeperState?.carryingItemId && (
                  <span className="font-mono text-[#5eead4]">
                    Levando {emp.storekeeperState.carryingQty} un. de{' '}
                    {WAREHOUSE_CATALOG[emp.storekeeperState.carryingItemId]?.shortName ??
                      emp.storekeeperState.carryingItemId}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums text-[10px]">
              <div className="rounded bg-[#0d171c] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Recebimentos</div>
                <div className="text-[#eba030] font-bold">
                  {(snapshot.management.warehouse?.inboundOrders ?? []).filter(
                    (o) => o.status !== 'stored' && o.status !== 'rejected'
                  ).length}
                </div>
              </div>
              <div className="rounded bg-[#0d171c] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Fila pedidos</div>
                <div className="text-[#7dd3fc] font-bold">
                  {(snapshot.management.warehouse?.requests ?? []).filter(
                    (r) => r.status !== 'delivered' && r.status !== 'cancelled'
                  ).length}
                </div>
              </div>
              <div className="rounded bg-[#0d171c] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Alertas</div>
                <div className="text-[#fca5a5] font-bold">
                  {(snapshot.management.warehouse?.alerts ?? []).filter((a) => !a.resolved).length}
                </div>
              </div>
            </div>

            <button
              type="button"
              data-testid="storekeeper-open-warehouse-btn"
              onClick={onOpenWarehouse}
              className="w-full min-h-[40px] rounded-lg bg-[#1d393d] hover:bg-[#274d52] border border-[#2dd4bf]/35 text-xs font-bold text-[#ccfbf1] cursor-pointer"
            >
              Abrir Almoxarifado Físico
            </button>
          </div>
        )}

        {/* 2F. ROTINA FÍSICA DO ALMOXARIFE NO ALMOXARIFADO */}
        {emp.role === 'storekeeper' && (
          <div
            data-testid="storekeeper-operations-panel"
            className="rounded-lg bg-[#112426] border border-[#2dd4bf]/35 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#f3f6fa] flex items-center gap-1.5">
                <PackageIcon className="w-3.5 h-3.5 text-[#2dd4bf]" />
                Atuação no Almoxarifado
              </span>
              <span
                data-testid="storekeeper-live-phase"
                className="text-[11px] font-mono text-[#5eead4]"
              >
                {emp.storekeeperState?.phase === 'walking_to_dock'
                  ? 'Indo à doca'
                  : emp.storekeeperState?.phase === 'checking_inbound'
                    ? 'Conferindo volumes'
                    : emp.storekeeperState?.phase === 'putting_away'
                      ? 'Armazenando'
                      : emp.storekeeperState?.phase === 'searching_shelf' ||
                          emp.storekeeperState?.phase === 'separating'
                        ? 'Separando pedido'
                        : emp.storekeeperState?.phase === 'delivering'
                          ? 'No balcão / entrega'
                          : emp.storekeeperState?.phase === 'inventory_count'
                            ? 'Inventário físico'
                            : 'Organizando setor'}
              </span>
            </div>

            <div className="rounded-md bg-[#0c191c] border border-[#94a3b8]/16 px-2.5 py-2 space-y-1">
              <div className="text-[11px] font-semibold text-[#eef3f8]">
                {emp.storekeeperState?.visibleAction ??
                  'Organizando prateleiras e conferindo o balcão'}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-[#9aa8bb]">
                <span>
                  Setor atual:{' '}
                  <span className="text-[#dbe4ee]">
                    {WAREHOUSE_ZONE_LABELS[
                      emp.storekeeperState?.targetZone ?? 'picking_counter'
                    ]}
                  </span>
                </span>
                {emp.storekeeperState?.carryingItemId && (
                  <span className="font-mono text-[#5eead4]">
                    Levando {emp.storekeeperState.carryingQty} un. de{' '}
                    {WAREHOUSE_CATALOG[emp.storekeeperState.carryingItemId]?.shortName ??
                      emp.storekeeperState.carryingItemId}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums text-[10px]">
              <div className="rounded bg-[#0d171c] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Recebimentos</div>
                <div className="text-[#eba030] font-bold">
                  {(snapshot.management.warehouse?.inboundOrders ?? []).filter(
                    (o) => o.status !== 'stored' && o.status !== 'rejected'
                  ).length}
                </div>
              </div>
              <div className="rounded bg-[#0d171c] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Fila pedidos</div>
                <div className="text-[#7dd3fc] font-bold">
                  {(snapshot.management.warehouse?.requests ?? []).filter(
                    (r) => r.status !== 'delivered' && r.status !== 'cancelled'
                  ).length}
                </div>
              </div>
              <div className="rounded bg-[#0d171c] px-2 py-1 border border-[#94a3b8]/12">
                <div className="text-[#8d9cb0]">Alertas</div>
                <div className="text-[#fca5a5] font-bold">
                  {(snapshot.management.warehouse?.alerts ?? []).filter((a) => !a.resolved).length}
                </div>
              </div>
            </div>

            <button
              type="button"
              data-testid="storekeeper-open-warehouse-btn"
              onClick={onOpenWarehouse}
              className="w-full min-h-[40px] rounded-lg bg-[#1d393d] hover:bg-[#274d52] border border-[#2dd4bf]/35 text-xs font-bold text-[#ccfbf1] cursor-pointer"
            >
              Abrir Almoxarifado Físico
            </button>
          </div>
        )}

        {/* 3. DESIGNAÇÃO DE MÁQUINA E MUDANÇA DE FUNÇÃO */}
        <div
          data-testid="employee-assignment-panel"
          className="rounded-lg bg-[#161f2d] border border-[#94a3b8]/16 p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#f3f6fa]">Posto e máquina</span>
            <span className="text-[11px] font-mono text-[#4ab2d4]">
              {assignedMachine ? assignedMachine.name : 'Sem máquina designada'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {MACHINE_ASSIGN_OPTIONS.map((opt) => {
              const selected = emp.assignedMachineId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`assign-machine-${opt.id}`}
                  onClick={() => onAssignEmployeeMachine(emp.id, opt.id)}
                  className={`min-h-[44px] px-2 rounded-lg border text-xs font-bold cursor-pointer ${
                    selected
                      ? 'bg-[#2a3f59] border-[#4ab2d4] text-[#f8fafc]'
                      : 'bg-[#121924] border-[#94a3b8]/18 text-[#b6c4d5] hover:bg-[#1c2738]'
                  }`}
                >
                  {opt.code}
                </button>
              );
            })}
            <button
              type="button"
              data-testid="assign-machine-none"
              onClick={() => onAssignEmployeeMachine(emp.id, null)}
              className={`min-h-[44px] px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                emp.assignedMachineId === null
                  ? 'bg-[#2f2b22] border-[#eba030] text-[#fde68a]'
                  : 'bg-[#121924] border-[#94a3b8]/18 text-[#9aa8bb] hover:bg-[#1c2738]'
              }`}
            >
              Sem posto
            </button>
          </div>

          {emp.role !== 'operator' && emp.assignedMachineId !== null && (
            <p className="text-[11px] text-[#e7b45e]">
              Atuando em posto operacional diferente da função de contratação.
            </p>
          )}

          <div className="pt-1 border-t border-[#94a3b8]/12 space-y-1.5">
            <label
              htmlFor={`role-select-${emp.id}`}
              className="block text-[11px] font-semibold text-[#9aa8bb]"
            >
              Alterar função na fábrica
            </label>
            <select
              id={`role-select-${emp.id}`}
              data-testid="employee-role-select"
              value={emp.role}
              onChange={(e) => onChangeEmployeeRole(emp.id, e.target.value as EmployeeRole)}
              className="min-h-[44px] w-full rounded-lg border border-[#94a3b8]/22 bg-[#101722] px-3 text-xs text-[#f3f6fa]"
            >
              {STAFF_ROLE_DEFINITIONS.map((def) => {
                const available = isRoleAvailableForSwitch(snapshot.management, def.role);
                return (
                  <option key={def.role} value={def.role} disabled={!available}>
                    {def.name}
                    {!available ? ' (requer setor)' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* 4. TREINAMENTOS E CERTIFICAÇÕES */}
        <div
          data-testid="employee-training-panel"
          className="rounded-lg bg-[#161f2d] border border-[#94a3b8]/16 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#f3f6fa]">Formação e cursos</span>
            <span className="text-[11px] text-[#70d4a6]">
              {emp.certifications.length} certificação(ões)
            </span>
          </div>

          {emp.certifications.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {emp.certifications.map((cert) => (
                <span
                  key={cert}
                  className="px-2 py-0.5 rounded-sm bg-[#163127] border border-[#42ba84]/30 text-[11px] text-[#70d4a6]"
                >
                  {cert}
                </span>
              ))}
            </div>
          )}

          {activeTraining ? (
            <div className="rounded-md bg-[#111824] p-2.5 space-y-1.5">
              <div className="flex justify-between text-xs text-[#e6edf5]">
                <span className="font-semibold">{activeTraining.courseName}</span>
                <span className="font-mono text-[#eba030]">
                  {Math.ceil(activeTraining.remainingMin)}m
                </span>
              </div>
              <div className="h-1.5 rounded-xs bg-[#263445] overflow-hidden">
                <div
                  className="h-full bg-[#42ba84]"
                  style={{
                    width: `${Math.max(
                      4,
                      Math.min(100, (1 - activeTraining.remainingMin / activeTraining.durationMin) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-1.5">
              <select
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value as TrainingCourseId)}
                className="min-h-[44px] min-w-0 w-full flex-1 rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-2.5 text-xs text-[#e6edf5]"
              >
                {TRAINING_COURSES.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name} · {course.durationMin}m
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="employee-train-btn"
                disabled={
                  emp.onDayOff ||
                  snapshot.management.cash <
                    (TRAINING_COURSES.find((c) => c.id === selectedCourse)?.cost ?? 0)
                }
                onClick={() => onStartTraining(emp.id, selectedCourse)}
                className="min-h-[44px] px-3 rounded-lg bg-[#2d604d] hover:bg-[#37755d] disabled:opacity-35 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
              >
                Matricular ·{' '}
                {money(TRAINING_COURSES.find((c) => c.id === selectedCourse)?.cost ?? 0)}
              </button>
            </div>
          )}
        </div>

        {/* 5. DECISÕES DE ROTINA E DISCIPLINA */}
        {!emp.onDayOff && (
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              data-testid="grant-break-btn"
              disabled={effectiveBehavior === 'resting'}
              onClick={() => onGrantEmployeeBreak(emp.id)}
              className="min-h-[44px] px-2 rounded-lg bg-[#162736] hover:bg-[#1e354a] disabled:opacity-35 border border-[#4ab2d4]/30 text-[#bde8f5] text-[11px] font-semibold cursor-pointer"
            >
              Permitir pausa
            </button>
            <button
              type="button"
              data-testid="grant-dayoff-btn"
              onClick={() => onGrantEmployeeDayOff(emp.id)}
              className="min-h-[44px] px-2 rounded-lg bg-[#1c2635] hover:bg-[#273549] border border-[#94a3b8]/20 text-[#dce5ef] text-[11px] font-semibold cursor-pointer"
            >
              Dar folga
            </button>
            <button
              type="button"
              data-testid="pressure-btn"
              onClick={() => onPressureEmployee(emp.id)}
              className="min-h-[44px] px-2 rounded-lg bg-[#35211b] hover:bg-[#492c23] border border-[#ef4444]/35 text-[#fca5a5] text-[11px] font-semibold cursor-pointer"
            >
              Pressionar
            </button>
          </div>
        )}

        {state.isBreak && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="call-back-btn"
              onClick={() => onCallEmployeeBack(emp.id)}
              className="min-h-[44px] px-3 rounded-lg bg-[#3b3021] hover:bg-[#4c3e2b] border border-[#eba030]/40 text-[#fde68a] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <BellIcon className="w-4 h-4 shrink-0" />
              <span>Chamar (com adv.)</span>
            </button>

            {state.canSupervisorCall && hasSupervisor && (
              <button
                type="button"
                data-testid="supervisor-call-btn"
                onClick={() => onAskSupervisorCallEmployeeBack(emp.id)}
                className="min-h-[44px] px-3 rounded-lg bg-[#1c322b] hover:bg-[#254239] border border-[#42ba84]/40 text-[#a7f3d0] text-xs font-bold cursor-pointer"
              >
                Supervisor chamar
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="employee-warn-btn"
            onClick={() => onWarnEmployee(emp.id)}
            className="min-h-[44px] px-2 rounded-lg bg-[#3e311f] hover:bg-[#4e3e27] text-[#f1cb82] text-[11px] font-semibold cursor-pointer"
          >
            Advertir ({recentWarnings}/3)
          </button>
          <button
            type="button"
            disabled={recentWarnings < 3}
            onClick={() => onDismissEmployee(emp.id, 'just_cause')}
            className="min-h-[44px] px-2 rounded-lg border border-[#a85f55]/45 text-[#f09a8d] text-[11px] font-semibold disabled:opacity-25 cursor-pointer"
          >
            Justa causa
          </button>
          <button
            type="button"
            onClick={() => onDismissEmployee(emp.id, 'without_cause')}
            className="min-h-[44px] px-2 rounded-lg border border-[#a85f55]/45 hover:bg-[#4a2828] text-[#f09a8d] text-[11px] font-semibold cursor-pointer"
          >
            Demitir · {money(severance)}
          </button>
        </div>

        {/* 6. HISTÓRICO INDIVIDUAL */}
        <div className="rounded-lg bg-[#161e2b] border border-[#94a3b8]/16 p-2.5 space-y-2">
          <button
            type="button"
            data-testid="toggle-employee-history"
            onClick={() => setHistoryOpen((v) => !v)}
            className="w-full min-h-[38px] flex items-center justify-between text-xs font-semibold text-[#cbd5e1] cursor-pointer"
          >
            <span>Histórico do funcionário ({historyList.length})</span>
            {historyOpen ? (
              <ChevronUpIcon className="w-4 h-4" />
            ) : (
              <ChevronDownIcon className="w-4 h-4" />
            )}
          </button>

          {historyOpen && (
            <div
              data-testid="employee-history-list"
              className="space-y-1.5 max-h-44 overflow-y-auto industrial-scroll pt-1"
            >
              {historyList.length === 0 ? (
                <p className="text-[11px] text-[#8d9cb0]">Sem registros recentes.</p>
              ) : (
                historyList.map((entry, i) => (
                  <div
                    key={`${entry.timeLabel}-${i}`}
                    className="rounded-md bg-[#111722] border border-[#94a3b8]/12 px-2.5 py-1.5 flex items-baseline justify-between gap-2 text-[11px]"
                  >
                    <span className="text-[#e6edf5]">{entry.event}</span>
                    <span className="font-mono text-[10px] text-[#4ab2d4] shrink-0">
                      {entry.timeLabel}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
          </>
        )}
      </div>
        </>
      )}
    </>
  );
};

/* ---------- 4. ALMOXARIFADO FÍSICO E CONTROLE DE MATERIAIS ---------- */
const WAREHOUSE_HISTORY_LABELS: Record<WarehouseHistoryType, string> = {
  recebimento: 'Recebimento',
  conferencia: 'Conferência',
  armazenamento: 'Guarda',
  retirada: 'Retirada',
  devolucao: 'Devolução',
  consumo: 'Consumo',
  divergencia: 'Divergência',
  dano: 'Avaria',
  inventario: 'Inventário',
  erro: 'Ocorrência',
};

const WAREHOUSE_REQUEST_STATUS_LABELS: Record<WarehouseRequestStatus, string> = {
  queued: 'Na fila',
  searching: 'Buscando na estante',
  separating: 'Separando',
  ready_for_pickup: 'Pronto no balcão',
  delivering: 'Em entrega',
  delivered: 'Entregue',
  backordered: 'Em falta',
  error_wrong_part: 'Peça incorreta',
  cancelled: 'Cancelado',
};

const WAREHOUSE_INBOUND_LABELS: Record<WarehouseInboundStatus, string> = {
  in_transit: 'Em trânsito',
  arrived_dock: 'Na doca de recebimento',
  checking: 'Em conferência física',
  discrepancy_hold: 'Divergência na doca',
  awaiting_putaway: 'Aguardando guarda',
  stored: 'Armazenado',
  rejected: 'Recusado',
};

const RawStockSheetBody: React.FC<{
  snapshot: SimulationSnapshot;
  expandedDetails: boolean;
  onToggleDetails: () => void;
  onBuySparePart: (partId: SparePartId) => void;
  onBuyWarehouseSupply: (itemId: WarehouseItemId, packCount?: number) => void;
  onRequestWarehouseInventoryAudit: () => void;
  onResolveWarehouseAlert: (
    alertId: string,
    action: 'order_replacement' | 'reconcile_ledger' | 'quarantine_damaged' | 'acknowledge'
  ) => void;
  onReprioritizeWarehouseRequest: (
    requestId: string,
    priority: WarehouseRequestPriority
  ) => void;
  onInspectEmployee: (employeeId: string) => void;
  onOpenPeople: () => void;
  onOpenContracts: () => void;
  onOpenLogistics: () => void;
  onClose: () => void;
}> = ({
  snapshot,
  expandedDetails,
  onToggleDetails,
  onBuySparePart,
  onBuyWarehouseSupply,
  onRequestWarehouseInventoryAudit,
  onResolveWarehouseAlert,
  onReprioritizeWarehouseRequest,
  onInspectEmployee,
  onOpenPeople,
  onOpenContracts,
  onOpenLogistics,
  onClose,
}) => {
  const [whTab, setWhTab] = useState<'overview' | 'stock' | 'queue' | 'history'>('overview');
  const m = snapshot.management;
  const wh = m.warehouse;
  const hasWarehouse = m.facilities.some(
    (f) => f.type === 'warehouse' && f.constructionRemainingMin <= 0
  );
  const rawCapacity = hasWarehouse ? 320 : 210;
  const itemsList = wh ? Object.values(wh.items) : [];
  const rawItem = wh?.items.raw_material;
  const rawPhysical = rawItem?.physical ?? m.rawMaterial;
  const boxItem = wh?.items.packaging_box;
  const tapeItem = wh?.items.tape_roll;

  const activeAlerts = (wh?.alerts ?? []).filter((a) => !a.resolved);
  const openRequests = (wh?.requests ?? [])
    .filter((r) => r.status !== 'delivered' && r.status !== 'cancelled')
    .sort((a, b) => a.priority - b.priority || a.createdAtMin - b.createdAtMin);
  const activeInbound = (wh?.inboundOrders ?? []).filter(
    (o) => o.status !== 'stored' && o.status !== 'rejected'
  );
  const historyList = [...(wh?.history ?? [])].reverse();

  const storekeepers = m.employees.filter(
    (e) => e.active && e.role === 'storekeeper' && e.shift === m.activeShift && !e.onDayOff
  );
  const criticalItems = itemsList.filter(
    (it) => it.available <= it.criticalThreshold || it.damaged > 0
  );

  const headerStatus =
    rawPhysical <= 0
      ? 'Matéria-prima zerada'
      : wh?.aisleCongested
        ? 'Corredor congestionado'
        : activeAlerts.length > 0
          ? `${activeAlerts.length} alerta(s) no setor`
          : openRequests.length > 0
            ? `${openRequests.length} pedido(s) em fila`
            : 'Fluxo regular';
  const headerTone =
    rawPhysical <= 0
      ? 'text-[#f87171]'
      : wh?.aisleCongested || activeAlerts.length > 0
        ? 'text-[#eba030]'
        : 'text-[#42ba84]';

  const handleBuyItem = (itemId: WarehouseItemId) => {
    const def = WAREHOUSE_CATALOG[itemId];
    if (def.category === 'spare_part') {
      onBuySparePart(itemId as SparePartId);
    } else {
      onBuyWarehouseSupply(itemId, 1);
    }
  };

  return (
    <>
      <SheetHeader
        icon={<LayersIcon className="w-5 h-5 text-[#2dd4bf]" />}
        title="Almoxarifado Físico"
        statusText={headerStatus}
        statusColor={headerTone}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      {!expandedDetails ? (
        <div
          data-testid="warehouse-sheet"
          className="px-3.5 py-3 space-y-2.5 overflow-y-auto industrial-scroll"
        >
          <div className="grid grid-cols-3 gap-1.5">
            <MiniStat
              label="Matéria-prima"
              value={`${Math.round(rawPhysical)}/${rawCapacity}`}
              tone={rawPhysical <= 35 ? 'text-[#eba030]' : 'text-[#4ab2d4]'}
            />
            <MiniStat
              label="Caixas"
              value={`${Math.round(boxItem?.physical ?? 0)} un.`}
              tone={(boxItem?.available ?? 0) <= (boxItem?.criticalThreshold ?? 24) ? 'text-[#eba030]' : 'text-[#70d4a6]'}
            />
            <MiniStat
              label="Em trânsito"
              value={`${activeInbound.length}`}
              tone="text-[#fde68a]"
            />
          </div>

          <div className="rounded-lg bg-[#15222b] border border-[#94a3b8]/16 px-3 py-2 text-xs text-[#cfd9e5]">
            {storekeepers.length > 0
              ? `Almoxarife ${storekeepers[0].name} acompanhando entradas e reposição.`
              : 'Sem almoxarife no turno: compras e conferências dependem de apoio direto.'}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setWhTab('stock');
                onToggleDetails();
              }}
              className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Estoque & Compras
            </button>
            <button
              type="button"
              data-testid="toggle-sheet-details"
              onClick={onToggleDetails}
              className="min-h-[44px] px-3.5 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Detalhes</span>
              <ChevronDownIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="px-3.5 pt-2 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-[#8d9cb0]">Controle do almoxarifado</span>
            <button
              type="button"
              data-testid="toggle-sheet-details"
              onClick={onToggleDetails}
              className="min-h-[32px] px-2.5 rounded-md bg-[#182231] hover:bg-[#202d40] text-[11px] font-semibold text-[#cbd5e1] flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <ChevronUpIcon className="w-3.5 h-3.5" />
              <span>Resumo</span>
            </button>
          </div>

          {/* Navegação interna do almoxarifado */}
          <div
            role="tablist"
            aria-label="Seções do almoxarifado"
            className="px-3.5 pt-2 pb-1.5 grid grid-cols-4 gap-1 border-b border-[#94a3b8]/12 shrink-0"
          >
            {(
              [
                { id: 'overview', label: 'Resumo' },
                { id: 'stock', label: 'Estoque' },
                { id: 'queue', label: `Fila (${openRequests.length + activeInbound.length})` },
                { id: 'history', label: 'Livro' },
              ] as const
            ).map((tabDef) => {
              const active = whTab === tabDef.id;
              return (
                <button
                  key={tabDef.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`warehouse-tab-${tabDef.id}`}
                  onClick={() => setWhTab(tabDef.id)}
                  className={`min-h-[36px] px-1.5 rounded-md text-[11px] font-bold cursor-pointer truncate ${
                    active
                      ? 'bg-[#1d393d] border border-[#2dd4bf]/45 text-[#ccfbf1]'
                      : 'bg-[#17202e] text-[#9aa8bb] hover:text-[#e6edf5]'
                  }`}
                >
                  {tabDef.label}
                </button>
              );
            })}
          </div>

          <div
            data-testid="warehouse-sheet"
            className="flex-1 overflow-y-auto industrial-scroll p-3.5 space-y-3"
          >
        {whTab === 'overview' && (
          <>
            {/* Equipe física do almoxarifado */}
            <div className="rounded-lg bg-[#15222b] border border-[#94a3b8]/18 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#eef3f8]">
                  Almoxarifes no turno ({storekeepers.length})
                </span>
                {storekeepers.length === 0 && (
                  <button
                    type="button"
                    onClick={onOpenPeople}
                    className="min-h-[30px] px-2.5 rounded bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-[11px] font-bold cursor-pointer"
                  >
                    Contratar
                  </button>
                )}
              </div>

              {storekeepers.length === 0 ? (
                <p className="text-[11px] text-[#9aa8bb]">
                  Sem almoxarife ativo neste turno. Mecânicos e operadores retiram itens diretamente
                  no balcão e a conferência fica mais lenta.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {storekeepers.map((sk) => (
                    <button
                      key={sk.id}
                      type="button"
                      data-testid={`warehouse-storekeeper-${sk.id}`}
                      onClick={() => onInspectEmployee(sk.id)}
                      className="w-full text-left rounded-md bg-[#101923] hover:bg-[#162432] border border-[#2dd4bf]/25 px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#f3f6fa] truncate">{sk.name}</div>
                        <div className="text-[11px] text-[#5eead4] truncate">
                          {sk.storekeeperState?.visibleAction ?? 'Atendendo balcão e prateleiras'}
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] font-mono text-[#9aa8bb]">
                        Ver ficha →
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Indicadores físicos observáveis */}
            <div className="grid grid-cols-3 gap-1.5">
              <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-2">
                <div className="text-[10px] text-[#8d9cb0]">Matéria-prima</div>
                <div
                  className={`mt-0.5 text-sm font-mono font-bold ${
                    rawPhysical <= 35 ? 'text-[#eba030]' : 'text-[#4ab2d4]'
                  }`}
                >
                  {Math.round(rawPhysical)}/{rawCapacity}
                </div>
                <div className="mt-1 h-1.5 w-full bg-[#101722] rounded-xs overflow-hidden">
                  <div
                    className={`h-full origin-left ${
                      rawPhysical <= 0
                        ? 'bg-[#f87171]'
                        : rawPhysical <= 35
                          ? 'bg-[#eba030]'
                          : 'bg-[#4ab2d4]'
                    }`}
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, rawPhysical / rawCapacity))})`,
                    }}
                  />
                </div>
              </div>

              <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-2">
                <div className="text-[10px] text-[#8d9cb0]">Caixas papelão</div>
                <div
                  className={`mt-0.5 text-sm font-mono font-bold ${
                    (boxItem?.available ?? 0) <= (boxItem?.criticalThreshold ?? 24)
                      ? 'text-[#eba030]'
                      : 'text-[#70d4a6]'
                  }`}
                >
                  {Math.round(boxItem?.physical ?? 0)} un.
                </div>
                <div className="text-[10px] text-[#9aa8bb] mt-0.5 truncate">
                  Fita: {Math.round(tapeItem?.physical ?? 0)} rolos
                </div>
              </div>

              <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-2">
                <div className="text-[10px] text-[#8d9cb0]">Em trânsito</div>
                <div className="mt-0.5 text-[13px] md:text-sm font-mono font-bold text-[#fde68a] whitespace-nowrap">
                  {activeInbound.length} {activeInbound.length === 1 ? 'carga' : 'cargas'}
                </div>
                <div className="text-[10px] text-[#9aa8bb] mt-0.5 truncate">
                  {criticalItems.length} item(ns) críticos
                </div>
              </div>
            </div>

            {/* Alertas observados no almoxarifado */}
            {activeAlerts.length > 0 && (
              <div className="space-y-1.5" data-testid="warehouse-alerts-list">
                <div className="text-[11px] font-bold text-[#f0c77f]">
                  Ocorrências abertas ({activeAlerts.length})
                </div>
                {activeAlerts.slice(0, 5).map((alert) => {
                  const alertTitle =
                    alert.kind === 'shortage'
                      ? 'Falta / nível crítico'
                      : alert.kind === 'damaged_inbound'
                        ? 'Carga com avaria'
                        : alert.kind === 'divergence'
                          ? 'Divergência física x ficha'
                          : alert.kind === 'misplaced'
                            ? 'Item fora do endereço'
                            : alert.kind === 'expired'
                              ? 'Validade vencida'
                              : alert.kind === 'storekeeper_error'
                                ? 'Falha de conferência / separação'
                                : 'Fila de atendimento';
                  return (
                    <div
                      key={alert.id}
                      data-testid={`warehouse-alert-${alert.id}`}
                      className="rounded-md bg-[#231b16] border border-[#eba030]/40 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-[#fde68a]">{alertTitle}</span>
                        <span className="font-mono text-[10px] text-[#9aa8bb]">{alert.dateLabel}</span>
                      </div>
                      <p className="text-[11px] text-[#e6edf5] leading-snug">{alert.message}</p>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {(alert.kind === 'shortage' || alert.kind === 'damaged_inbound') &&
                          alert.itemId && (
                            <button
                              type="button"
                              onClick={() => onResolveWarehouseAlert(alert.id, 'order_replacement')}
                              className="min-h-[32px] px-2.5 rounded bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-[11px] font-bold cursor-pointer"
                            >
                              Solicitar reposição
                            </button>
                          )}
                        {alert.kind === 'damaged_inbound' && (
                          <button
                            type="button"
                            onClick={() => onResolveWarehouseAlert(alert.id, 'quarantine_damaged')}
                            className="min-h-[32px] px-2.5 rounded bg-[#3b2025] hover:bg-[#4e2930] border border-[#f87171]/35 text-[#fca5a5] text-[11px] font-semibold cursor-pointer"
                          >
                            Segregar avarias
                          </button>
                        )}
                        {alert.kind === 'divergence' && (
                          <button
                            type="button"
                            onClick={() => onResolveWarehouseAlert(alert.id, 'reconcile_ledger')}
                            className="min-h-[32px] px-2.5 rounded bg-[#1d393d] hover:bg-[#274d52] text-[#ccfbf1] text-[11px] font-bold cursor-pointer"
                          >
                            Ajustar ficha física
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onResolveWarehouseAlert(alert.id, 'acknowledge')}
                          className="min-h-[32px] px-2.5 rounded bg-[#121924] border border-[#94a3b8]/22 text-[#9aa8bb] hover:text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Ciente
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Ações principais do gerente */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="warehouse-audit-btn"
                onClick={onRequestWarehouseInventoryAudit}
                className="min-h-[44px] px-3 rounded-lg bg-[#1d393d] hover:bg-[#274d52] border border-[#2dd4bf]/35 text-[#ccfbf1] text-xs font-bold cursor-pointer"
              >
                Solicitar inventário físico
              </button>
              <button
                type="button"
                onClick={() => setWhTab('stock')}
                className="min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold cursor-pointer"
              >
                Comprar insumos / peças
              </button>
              <button
                type="button"
                onClick={onOpenContracts}
                className="min-h-[42px] px-3 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
              >
                Contratos de compra
              </button>
              <button
                type="button"
                onClick={onOpenLogistics}
                className="min-h-[42px] px-3 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <TruckIcon className="w-4 h-4" />
                <span>Frota & Empilhadeira</span>
              </button>
            </div>
          </>
        )}

        {whTab === 'stock' && (
          <div className="space-y-3" data-testid="warehouse-stock-list">
            {(
              [
                {
                  title: 'Insumos de Produção & Embalagem',
                  filter: (it: (typeof itemsList)[number]) => it.category !== 'spare_part',
                },
                {
                  title: 'Peças Técnicas de Manutenção',
                  filter: (it: (typeof itemsList)[number]) => it.category === 'spare_part',
                },
              ] as const
            ).map((group) => {
              const groupItems = itemsList.filter(group.filter);
              return (
                <div key={group.title} className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#9aa8bb] uppercase tracking-wider">
                    {group.title}
                  </div>
                  {groupItems.map((item) => {
                    const def = WAREHOUSE_CATALOG[item.id];
                    const low = item.available <= item.criticalThreshold;
                    const hasDivergence = item.systemRecorded !== item.physical;
                    return (
                      <div
                        key={item.id}
                        data-testid={`warehouse-item-${item.id}`}
                        className="rounded-lg bg-[#151f2d] border border-[#94a3b8]/16 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-start justify-between gap-1.5">
                            <span className="text-xs font-bold text-[#f3f6fa] leading-tight">
                              {def.name}
                            </span>
                            <span
                              className={`shrink-0 whitespace-nowrap font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                low
                                  ? 'bg-[#381d1d] text-[#fca5a5]'
                                  : 'bg-[#172c2a] text-[#5eead4]'
                              }`}
                            >
                              Disp: {item.available} {def.unitLabel}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] font-mono text-[#9aa8bb]">
                            <span>Físico: {item.physical}</span>
                            {item.reserved > 0 && (
                              <span className="text-[#7dd3fc]">Reservado: {item.reserved}</span>
                            )}
                            {item.inTransit > 0 && (
                              <span className="text-[#fde68a]">Trânsito: {item.inTransit}</span>
                            )}
                            {item.inspecting > 0 && (
                              <span className="text-[#eba030]">Conferência: {item.inspecting}</span>
                            )}
                            {item.damaged > 0 && (
                              <span className="text-[#f87171]">Avariado: {item.damaged}</span>
                            )}
                            {item.expired > 0 && (
                              <span className="text-[#f87171]">Vencido: {item.expired}</span>
                            )}
                            {hasDivergence && (
                              <span className="text-[#cbd5e1]">
                                Ficha: {item.systemRecorded}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#8d9cb0]">
                            Local: {WAREHOUSE_ZONE_LABELS[item.actualZone]}
                            {item.misplaced ? ' (fora do endereço padrão)' : ''}
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`warehouse-buy-${item.id}`}
                          disabled={m.cash < def.unitCost * def.packQty}
                          onClick={() => handleBuyItem(item.id)}
                          className="shrink-0 min-h-[38px] px-2.5 rounded-lg bg-[#29394d] hover:bg-[#364b65] disabled:opacity-35 text-[#f3f6fa] text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          +{def.packQty} · {money(def.unitCost * def.packQty)}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {whTab === 'queue' && (
          <div className="space-y-3" data-testid="warehouse-queue-tab">
            {/* Recebimentos em andamento */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-[#fde68a]">
                Recebimento e conferência ({activeInbound.length})
              </div>
              {activeInbound.length === 0 ? (
                <div className="rounded-md bg-[#131b26] px-2.5 py-2 text-[11px] text-[#8d9cb0]">
                  Nenhuma entrega em trânsito ou aguardando conferência na doca.
                </div>
              ) : (
                activeInbound.map((ord) => {
                  const def = WAREHOUSE_CATALOG[ord.itemId];
                  const shortageQty = Math.max(0, ord.orderedQty - ord.shippedQty);
                  return (
                    <div
                      key={ord.id}
                      data-testid={`warehouse-inbound-${ord.id}`}
                      className="rounded-md bg-[#16202e] border border-[#eba030]/28 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#f3f6fa]">
                          {ord.id} · {def.shortName} (×{ord.orderedQty})
                        </span>
                        <span className="font-mono text-[10px] text-[#fde68a]">
                          {WAREHOUSE_INBOUND_LABELS[ord.status]}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 text-[10px] font-mono text-[#9aa8bb]">
                        {ord.status === 'in_transit' && (
                          <span>Previsão: {Math.max(1, Math.ceil(ord.transitRemainingMin))}m</span>
                        )}
                        {ord.status === 'checking' && (
                          <span>Conferindo: {Math.max(1, Math.ceil(ord.checkRemainingMin))}m</span>
                        )}
                        {ord.status === 'awaiting_putaway' && (
                          <span>Guarda: {Math.max(1, Math.ceil(ord.putawayRemainingMin))}m</span>
                        )}
                        {ord.receivedGoodQty > 0 && <span>Conformes: {ord.receivedGoodQty}</span>}
                        {ord.damagedQty > 0 && (
                          <span className="text-[#f87171]">Avarias: {ord.damagedQty}</span>
                        )}
                        {shortageQty > 0 && (
                          <span className="text-[#eba030]">Falta na carga: {shortageQty}</span>
                        )}
                      </div>
                      {ord.discrepancyNote && (
                        <div className="text-[10px] text-[#cbd5e1]">{ord.discrepancyNote}</div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Fila de pedidos internos com prioridades */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#7dd3fc]">
                  Fila de separação e atendimento ({openRequests.length})
                </span>
                <button
                  type="button"
                  onClick={onRequestWarehouseInventoryAudit}
                  className="min-h-[28px] px-2 rounded bg-[#1d393d] hover:bg-[#274d52] text-[#ccfbf1] text-[10px] font-bold cursor-pointer"
                >
                  + Inventário
                </button>
              </div>
              {openRequests.length === 0 ? (
                <div className="rounded-md bg-[#131b26] px-2.5 py-2 text-[11px] text-[#8d9cb0]">
                  Nenhum pedido pendente no balcão do almoxarifado.
                </div>
              ) : (
                openRequests.map((req) => {
                  const itemName = req.itemId
                    ? (WAREHOUSE_CATALOG[req.itemId]?.shortName ?? req.itemId)
                    : 'Todos os itens';
                  return (
                    <div
                      key={req.id}
                      data-testid={`warehouse-req-${req.id}`}
                      className="rounded-md bg-[#15202e] border border-[#94a3b8]/18 p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                              req.priority === 1
                                ? 'bg-[#3d1f21] text-[#fca5a5]'
                                : req.priority === 2
                                  ? 'bg-[#382b18] text-[#fde68a]'
                                  : 'bg-[#1c2b3c] text-[#7dd3fc]'
                            }`}
                          >
                            P{req.priority}
                          </span>
                          <span className="font-bold text-[#f3f6fa] truncate">
                            {req.kind === 'inventory_check'
                              ? 'Inventário físico'
                              : `${itemName} (×${req.quantity})`}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#9aa8bb] truncate">
                          {req.originLabel} · {req.requesterName} ·{' '}
                          <span className="text-[#5eead4]">
                            {WAREHOUSE_REQUEST_STATUS_LABELS[req.status]}
                          </span>
                        </div>
                      </div>

                      {req.priority > 1 && (
                        <button
                          type="button"
                          data-testid={`warehouse-prioritize-${req.id}`}
                          onClick={() => onReprioritizeWarehouseRequest(req.id, 1)}
                          className="shrink-0 min-h-[32px] px-2.5 rounded bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-[10px] font-bold cursor-pointer"
                        >
                          Priorizar P1
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {whTab === 'history' && (
          <div className="space-y-1.5" data-testid="warehouse-history-list">
            <div className="text-[11px] font-bold text-[#9aa8bb]">
              Movimentações registradas ({historyList.length})
            </div>
            {historyList.length === 0 ? (
              <div className="rounded-md bg-[#131b26] px-2.5 py-2 text-[11px] text-[#8d9cb0]">
                Ainda não houve movimentações registradas neste turno.
              </div>
            ) : (
              historyList.slice(0, 30).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-md bg-[#131b26] border border-[#94a3b8]/12 px-2.5 py-2 space-y-0.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="text-[#5eead4]">
                      {WAREHOUSE_HISTORY_LABELS[entry.type]}
                      {entry.itemId
                        ? ` · ${WAREHOUSE_CATALOG[entry.itemId]?.shortName ?? entry.itemId}`
                        : ''}
                      {entry.quantity > 0 ? ` (×${entry.quantity})` : ''}
                    </span>
                    <span className="text-[#8d9cb0]">{entry.dateLabel}</span>
                  </div>
                  <div className="text-[#e6edf5]">{entry.note}</div>
                  <div className="text-[10px] text-[#9aa8bb]">Responsável: {entry.responsibleName}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </>
  );
};

/* ---------- 5. EXPEDIÇÃO / ESTOQUE ACABADO ---------- */
const DispatchStockSheetBody: React.FC<{
  snapshot: SimulationSnapshot;
  onDispatchVehicle: () => void;
  onOpenLogistics: () => void;
  onOpenContracts: () => void;
  onClose: () => void;
}> = ({
  snapshot,
  onDispatchVehicle,
  onOpenLogistics,
  onOpenContracts,
  onClose,
}) => {
  const m = snapshot.management;
  const routeEst = estimateLogisticsRoute(m);
  const canDispatch =
    !m.trip.active && m.route.length > 0 && m.cash >= routeEst.operatingCost;
  const shiftOrders = snapshot.orders.filter(
    (order) =>
      Math.floor(order.deadlineMin / 480) === Math.floor(snapshot.elapsedMin / 480)
  );

  return (
    <>
      <SheetHeader
        icon={<PackageIcon className="w-5 h-5 text-[#42ba84]" />}
        title="Expedição"
        statusText={`${m.finishedGoods} caixas no palete`}
        statusColor="text-[#42ba84]"
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <MiniStat label="Prontas" value={`${m.finishedGoods}`} tone="text-[#42ba84]" />
          <MiniStat label="Boas (turno)" value={`${snapshot.goodPacked}`} />
          <MiniStat
            label="Avarias"
            value={`${snapshot.defectivePacked}`}
            tone={snapshot.defectivePacked > 0 ? 'text-[#eba030]' : 'text-[#9aa8bb]'}
          />
        </div>

        {/* Pedidos do turno compactos */}
        {shiftOrders.length > 0 && (
          <div className="space-y-1.5">
            {shiftOrders.map((order) => {
              const delivered = Math.max(
                0,
                Math.min(
                  order.targetUnits,
                  snapshot.goodPacked - (order.cumulativeThreshold - order.targetUnits)
                )
              );
              const pct = Math.min(100, (delivered / order.targetUnits) * 100);
              return (
                <div key={order.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-[#c6d1df]">{order.name}</span>
                    <span className="text-[#9aa8bb]">
                      {delivered}/{order.targetUnits} · {formatShiftTime(order.deadlineMin)}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#1d2737] rounded-xs overflow-hidden">
                    <div
                      className="h-full bg-[#4ab2d4] origin-left"
                      style={{ transform: `scaleX(${pct / 100})` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex gap-2">
          {canDispatch ? (
            <button
              type="button"
              onClick={onDispatchVehicle}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <TruckIcon className="w-4 h-4" />
              <span>Despachar · {routeEst.durationMin}m</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenLogistics}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <TruckIcon className="w-4 h-4" />
              <span>Configurar rota</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenContracts}
            className="min-h-[48px] px-4 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
          >
            Vendas
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- 6. VEÍCULO DE ENTREGA ---------- */
const VehicleSheetBody: React.FC<{
  snapshot: SimulationSnapshot;
  onDispatchVehicle: () => void;
  onOpenLogistics: () => void;
  onClose: () => void;
}> = ({ snapshot, onDispatchVehicle, onOpenLogistics, onClose }) => {
  const m = snapshot.management;
  const routeEst = estimateLogisticsRoute(m);
  const canDispatch =
    !m.trip.active && m.route.length > 0 && m.cash >= routeEst.operatingCost;
  const currentStopName = m.trip.currentStop
    ? LOGISTICS_STOPS.find((s) => s.id === m.trip.currentStop)?.name
    : null;

  return (
    <>
      <SheetHeader
        icon={<TruckIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title="Veículo de entrega"
        statusText={
          m.trip.active
            ? m.trip.phase === 'return'
              ? `Retornando · ${Math.max(1, Math.ceil(m.trip.remainingMin))}m`
              : `${currentStopName ?? 'Em rota'} · ${Math.max(1, Math.ceil(m.trip.remainingMin))}m`
            : 'No pátio'
        }
        statusColor={m.trip.active ? 'text-[#eba030]' : 'text-[#42ba84]'}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <MiniStat label="Paradas" value={`${m.route.length}`} />
          <MiniStat label="Tempo est." value={`${routeEst.durationMin}m`} />
          <MiniStat label="Custo" value={money(routeEst.operatingCost)} tone="text-[#eba030]" />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!canDispatch}
            onClick={onDispatchVehicle}
            className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] disabled:opacity-35 text-[#0c151c] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <PlayIcon className="w-4 h-4" />
            <span>{m.trip.active ? 'Em rota' : 'Despachar agora'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenLogistics}
            className="min-h-[48px] px-4 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
          >
            Rotas
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- 7. INSTALAÇÃO / PRÉDIO ---------- */
const FacilitySheetBody: React.FC<{
  facilityId: string;
  snapshot: SimulationSnapshot;
  onResolveFacilityIssue: (facilityId: string) => void;
  onOpenWarehouse: () => void;
  onOpenStructure: () => void;
  onOpenProduction: () => void;
  onClose: () => void;
}> = ({
  facilityId,
  snapshot,
  onResolveFacilityIssue,
  onOpenWarehouse,
  onOpenStructure,
  onOpenProduction,
  onClose,
}) => {
  const facility = snapshot.management.facilities.find((f) => f.id === facilityId);
  if (!facility) return null;

  const isBuilding = facility.constructionRemainingMin > 0;
  const isRepairing = facility.repairRemainingMin > 0;
  const hasIssue = Boolean(facility.issue) && !isRepairing;
  const isHall = facility.type === 'production_hall';
  const hallObj = isHall
    ? getAllModularHalls(snapshot.management.facilities).find(
        (h) => h.facilityId === facility.id
      )
    : undefined;
  const hallStats = hallObj
    ? getHallOccupancyStats([hallObj], snapshot.management.installedAuxMachines)
    : null;

  const statusText = isBuilding
    ? `Em obra · ${Math.ceil(facility.constructionRemainingMin)}m`
    : isRepairing
      ? `Em reparo · ${Math.ceil(facility.repairRemainingMin)}m`
      : hasIssue
        ? facility.issue ?? 'Atenção necessária'
        : hallStats
          ? `Operacional · ${hallStats.freeTiles}/${hallStats.totalTiles} espaços livres`
          : 'Operacional';

  return (
    <>
      <SheetHeader
        icon={
          hasIssue ? (
            <AlertTriangleIcon className="w-5 h-5 text-[#f87171]" />
          ) : (
            <BuildingIcon className="w-5 h-5 text-[#4ab2d4]" />
          )
        }
        title={facility.name}
        statusText={statusText}
        statusColor={
          hasIssue
            ? 'text-[#f87171]'
            : isBuilding || isRepairing
              ? 'text-[#eba030]'
              : 'text-[#42ba84]'
        }
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <MiniStat
            label="Condição"
            value={`${Math.round(facility.condition)}%`}
            tone={facility.condition < 65 ? 'text-[#eba030]' : 'text-[#42ba84]'}
          />
          <MiniStat
            label={hallStats ? 'Espaço ocupado' : 'Situação'}
            value={
              hallStats
                ? `${hallStats.usedTiles}/${hallStats.totalTiles}`
                : isBuilding
                  ? 'Obra'
                  : isRepairing
                    ? 'Reparo'
                    : hasIssue
                      ? 'Falha'
                      : 'OK'
            }
            tone={hasIssue ? 'text-[#f87171]' : 'text-[#e6edf5]'}
          />
        </div>

        <div className="flex gap-2">
          {hasIssue && (
            <button
              type="button"
              disabled={snapshot.management.cash < 300}
              onClick={() => onResolveFacilityIssue(facility.id)}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-35 text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <WrenchIcon className="w-4 h-4" />
              <span>Reparar · R$ 300</span>
            </button>
          )}
          {facility.type === 'warehouse' && !isBuilding && !hasIssue && (
            <button
              type="button"
              onClick={onOpenWarehouse}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#1d393d] hover:bg-[#274d52] border border-[#2dd4bf]/35 text-[#ccfbf1] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <LayersIcon className="w-4 h-4" />
              <span>Abrir Almoxarifado</span>
            </button>
          )}
          {isHall && !isBuilding && !hasIssue && (
            <button
              type="button"
              onClick={onOpenProduction}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <CogIcon className="w-4 h-4" />
              <span>Instalar máquinas</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenStructure}
            className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
          >
            Ver planta
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- 8. ESPAÇO PRODUTIVO LIVRE NO GALPÃO ---------- */
const HallSlotSheetBody: React.FC<{
  hallId: string;
  wingIndex: number;
  gridX: number;
  gridY: number;
  snapshot: SimulationSnapshot;
  onBuyAuxMachine: (
    type: AuxMachineType,
    placement?: { hallId: string; gridX: number; gridY: number }
  ) => void;
  onOpenProduction: () => void;
  onClose: () => void;
}> = ({
  hallId,
  wingIndex,
  gridX,
  gridY,
  snapshot,
  onBuyAuxMachine,
  onOpenProduction,
  onClose,
}) => {
  const m = snapshot.management;
  const hall = getOperationalHalls(m.facilities).find((h) => h.id === hallId);
  const coord = formatGridCoord(gridX, gridY);
  const stats = hall
    ? getHallOccupancyStats([hall], m.installedAuxMachines)
    : { hallCount: 0, operationalHallCount: 0, totalTiles: 8, usedTiles: 0, freeTiles: 8 };

  return (
    <>
      <SheetHeader
        icon={<LayersIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title={`Ala ${wingIndex + 1} · Espaço ${coord}`}
        statusText={
          hall
            ? `${stats.freeTiles}/${stats.totalTiles} espaços livres no galpão`
            : 'Galpão indisponível'
        }
        statusColor={hall ? 'text-[#42ba84]' : 'text-[#eba030]'}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto industrial-scroll p-3.5 space-y-2.5">
        {AUX_MACHINE_CATALOG.map((def) => {
          const fitsHere = hall
            ? canPlaceMachineInHall(
                hall,
                m.installedAuxMachines,
                gridX,
                gridY,
                def.footprintW,
                def.footprintH
              )
            : false;
          const techOk =
            !def.requiresResearch || m.completedTechResearch.includes(def.requiresResearch);
          const certOk =
            !def.requiresCertification ||
            m.employees.some(
              (e) =>
                e.active &&
                !e.onDayOff &&
                e.certifications.includes(def.requiresCertification!)
            );
          const hasCash = m.cash >= def.cost;
          const disabled = !hall || !fitsHere || !techOk || !certOk || !hasCash;

          return (
            <div
              key={def.type}
              className="rounded-lg border border-[#94a3b8]/16 bg-[#17202e] p-2.5 flex items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[#f3f6fa] truncate">
                    {def.shortName}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#1f2c3f] font-mono text-[10px] font-bold text-[#4ab2d4] shrink-0">
                    {def.footprintLabel}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-2 font-mono tabular-nums text-[10px] text-[#9fb0c3]">
                  <span className="text-[#70d4a6]">{def.cycleDurationMin.toFixed(1)}m/un.</span>
                  <span>{money(def.powerCostPerShift)}/T</span>
                  <span>{def.installMinutes}m</span>
                  {def.paintFinishValueBonus ? (
                    <span className="text-[#f472b6]">+{money(def.paintFinishValueBonus)}/un.</span>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                data-testid={`slot-install-${def.type}`}
                disabled={disabled}
                onClick={() =>
                  onBuyAuxMachine(def.type, {
                    hallId,
                    gridX,
                    gridY,
                  })
                }
                className="shrink-0 min-h-[44px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-35 text-[#111722] text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {!techOk
                  ? 'Req. P&D'
                  : !certOk
                    ? 'Req. Curso'
                    : !fitsHere
                      ? 'Não cabe'
                      : money(def.cost)}
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onOpenProduction}
          className="w-full min-h-[44px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
        >
          Abrir catálogo completo
        </button>
      </div>
    </>
  );
};

const MiniStat: React.FC<{ label: string; value: string; tone?: string }> = ({
  label,
  value,
  tone = 'text-[#f3f6fa]',
}) => (
  <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/14 px-2.5 py-2 min-w-0">
    <div className="text-[10px] text-[#8d9cb0] truncate">{label}</div>
    <div className={`mt-0.5 text-sm font-mono tabular-nums font-bold truncate ${tone}`}>
      {value}
    </div>
  </div>
);
