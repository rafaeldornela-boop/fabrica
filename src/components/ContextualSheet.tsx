import React from 'react';
import { getMachineModel, MACHINE_UPGRADE_CATALOG } from '../engine/equipmentCatalog';
import { getProductDefinition, STAFF_ROLE_DEFINITIONS } from '../engine/factoryManagement';
import { formatMachineStatus, getStatusTone } from '../engine/formatters';
import { INVESTIGATION_DURATIONS_MIN } from '../engine/investigationSystem';
import {
  EquipmentTechId,
  InterventionType,
  InvestigationFinding,
  InvestigationTool,
  MachineId,
  MachineUpgradeId,
  ProductId,
  ProductResearchId,
  ResearchProjectId,
  SimulationSnapshot,
  SparePartId,
  SpecialToolId,
} from '../engine/types';
import {
  AuditorContextualSheet,
  AuditorContextualSheetProps,
  ManagementTabId,
} from './AuditorContextualSheet';
import {
  AlertTriangleIcon,
  ChatWorkerIcon,
  CheckIcon,
  ClipboardIcon,
  ClockIcon,
  CogIcon,
  CoinIcon,
  EyeIcon,
  LayersIcon,
  LockIcon,
  PlayIcon,
  ProductIcon,
  UserHardhatIcon,
  WrenchIcon,
} from './Icons';
import {
  getMaintenanceBlockedDecision,
  truncateToWords,
} from './playerCardFormatters';
import {
  BlockedMaintenanceCard,
  money,
  PlayerAuxMachineBody,
  PlayerDockBody,
  PlayerFacilityBody,
  PlayerHallSlotBody,
  PlayerRawStockBody,
  SheetHeader,
} from './PlayerWorldBodies';
import {
  getActionBlockState,
  getPlayerUnlockState,
  PlayerUnlockState,
} from './progressionFlags';

export type { ManagementTabId };

export interface ContextualSheetProps extends AuditorContextualSheetProps {
  isAuditorMode?: boolean;
  onChangeProduct?: (productId: ProductId) => void;
  onSignContract?: (offerId: string) => void;
  onDeclineContract?: (offerId: string) => void;
  onStartResearch?: (project: ResearchProjectId) => void;
  onStartProductResearch?: (project: ProductResearchId) => void;
  onStartEquipmentTechResearch?: (techId: EquipmentTechId) => void;
  onOpenFinding?: (finding: InvestigationFinding) => void;
}

export const ContextualSheet: React.FC<ContextualSheetProps> = (props) => {
  if (props.isAuditorMode) {
    return <AuditorContextualSheet {...props} />;
  }

  const { entity, snapshot, onClose } = props;
  const unlockState = getPlayerUnlockState(snapshot, { isAuditorMode: false });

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
      className="fixed z-30 bottom-0 left-0 right-0 md:left-auto md:right-4 md:bottom-4 md:w-[460px] bg-[#121823]/97 border-t md:border border-[#94a3b8]/22 rounded-t-2xl md:rounded-xl shadow-[0_-10px_36px_rgba(0,0,0,0.52)]"
    >
      {entity.kind === 'machine' && (
        <PlayerMachineBody
          machineId={entity.machineId}
          snapshot={snapshot}
          unlockState={unlockState}
          onStartInvestigation={props.onStartInvestigation}
          onApplyIntervention={props.onApplyIntervention}
          onOpenFinding={props.onOpenFinding}
          onStartCommissioningItem={props.onStartCommissioningItem}
          onGuideCommissioning={props.onGuideCommissioning}
          onFollowUpCommissioning={props.onFollowUpCommissioning}
          onBuyMachineUpgrade={props.onBuyMachineUpgrade}
          onChangeProduct={props.onChangeProduct}
          onBuySparePart={props.onBuySparePart}
          onBuySpecialTool={props.onBuySpecialTool}
          onApproveWorkaround={props.onApproveWorkaround}
          onOutsourceTicket={props.onOutsourceTicket}
          onClose={onClose}
        />
      )}

      {entity.kind === 'aux_machine' && (
        <PlayerAuxMachineBody
          auxMachineId={entity.auxMachineId}
          snapshot={snapshot}
          onMaintainAuxMachine={props.onMaintainAuxMachine}
          onBuySparePart={props.onBuySparePart}
          onBuySpecialTool={props.onBuySpecialTool}
          onApproveWorkaround={props.onApproveWorkaround}
          onOutsourceTicket={props.onOutsourceTicket}
          onClose={onClose}
        />
      )}

      {(entity.kind === 'employee' || entity.kind === 'worker') && resolvedEmployeeId && (
        <PlayerEmployeeBody
          employeeId={resolvedEmployeeId}
          snapshot={snapshot}
          onStartInvestigation={props.onStartInvestigation}
          onAssignEmployeeToMachine={props.onAssignEmployeeToMachine}
          onGrantEmployeeDayOff={props.onGrantEmployeeDayOff}
          onCallEmployeeBack={props.onCallEmployeeBack}
          onAskSupervisorToCallBack={props.onAskSupervisorToCallBack}
          onGrantEmployeeRaise={props.onGrantEmployeeRaise}
          onDeclineEmployeeRaise={props.onDeclineEmployeeRaise}
          onClose={onClose}
        />
      )}

      {entity.kind === 'raw_stock' && (
        <PlayerRawStockBody
          snapshot={snapshot}
          onBuyWarehouseSupply={props.onBuyWarehouseSupply}
          onClose={onClose}
        />
      )}

      {(entity.kind === 'dispatch_stock' || entity.kind === 'vehicle') && unlockState.dockUnlocked && (
        <PlayerDockBody
          snapshot={snapshot}
          onSignContract={props.onSignContract}
          onDeclineContract={props.onDeclineContract}
          onClose={onClose}
        />
      )}

      {entity.kind === 'facility' && (
        <PlayerFacilityBody
          facilityId={entity.facilityId}
          snapshot={snapshot}
          rdUnlocked={unlockState.rdAndProductSwitchUnlocked}
          dockUnlocked={unlockState.dockUnlocked}
          onResolveFacilityIssue={props.onResolveFacilityIssue}
          onSignContract={props.onSignContract}
          onDeclineContract={props.onDeclineContract}
          onStartResearch={props.onStartResearch}
          onStartProductResearch={props.onStartProductResearch}
          onStartEquipmentTechResearch={props.onStartEquipmentTechResearch}
          onClose={onClose}
        />
      )}

      {entity.kind === 'hall_slot' && (
        <PlayerHallSlotBody
          hallId={entity.hallId}
          wingIndex={entity.wingIndex}
          gridX={entity.gridX}
          gridY={entity.gridY}
          snapshot={snapshot}
          onBuyAuxMachine={props.onBuyAuxMachine}
          onClose={onClose}
        />
      )}
    </section>
  );
};

/* ---------- ANEL DE PROGRESSO DE INVESTIGAÇÃO ---------- */
const InvestigationProgressRing: React.FC<{ progress: number }> = ({ progress }) => {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0.05, Math.min(1, progress));
  const offset = circumference * (1 - clamped);
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r={radius}
        fill="none"
        stroke="rgba(148,163,184,0.28)"
        strokeWidth="2.6"
      />
      <circle
        cx="12"
        cy="12"
        r={radius}
        fill="none"
        stroke="#eba030"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
};

/* ---------- 1. FUNCIONÁRIO (NOME, FUNÇÃO, ESTADO, CONVERSA E POSTO) ---------- */
const PlayerEmployeeBody: React.FC<{
  employeeId: string;
  snapshot: SimulationSnapshot;
  onStartInvestigation: (machineId: MachineId, tool: InvestigationTool) => void;
  onAssignEmployeeToMachine: (employeeId: string, machineId: MachineId | null) => void;
  onGrantEmployeeDayOff: (employeeId: string) => void;
  onCallEmployeeBack: (employeeId: string) => void;
  onAskSupervisorToCallBack: (employeeId: string) => void;
  onGrantEmployeeRaise: (employeeId: string) => void;
  onDeclineEmployeeRaise: (employeeId: string) => void;
  onClose: () => void;
}> = ({
  employeeId,
  snapshot,
  onStartInvestigation,
  onAssignEmployeeToMachine,
  onGrantEmployeeDayOff,
  onCallEmployeeBack,
  onAskSupervisorToCallBack,
  onGrantEmployeeRaise,
  onDeclineEmployeeRaise,
  onClose,
}) => {
  const emp = snapshot.management.employees.find((e) => e.id === employeeId);
  if (!emp) return null;

  const absNow = snapshot.management.totalElapsedMin + snapshot.elapsedMin;
  const linkedWorker = emp.linkedWorkerId ? snapshot.workers[emp.linkedWorkerId] : undefined;
  const behavior = emp.onDayOff
    ? 'day_off'
    : emp.refusingUntilMin > absNow
      ? 'refusing'
      : linkedWorker
        ? linkedWorker.behavior
        : (emp.breakBehavior ?? 'working');

  const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === emp.role);
  const roleName = roleDef?.name ?? emp.role;
  const roleDescription = roleDef?.description ?? 'Atua na rotina operacional do turno.';
  const isBreak = [
    'coffee_break',
    'bathroom',
    'resting',
    'napping',
    'slacking',
    'loitering',
    'wandering',
    'chatting',
    'seeking_colleague',
  ].includes(behavior);
  const canSupervisorCall =
    behavior !== 'resting' &&
    snapshot.management.employees.some(
      (e) =>
        e.active &&
        e.shift === snapshot.management.activeShift &&
        e.role === 'supervisor' &&
        !e.onDayOff
    );

  const statusMeta = (() => {
    switch (behavior) {
      case 'day_off':
        return { label: 'Em folga hoje', color: 'text-[#9aa8bb]', icon: <ClockIcon className="w-5 h-5 text-[#9aa8bb]" /> };
      case 'refusing':
      case 'complaining':
        return { label: 'Recusando ou reclamando', color: 'text-[#f87171]', icon: <AlertTriangleIcon className="w-5 h-5 text-[#f87171]" /> };
      case 'napping':
      case 'slacking':
      case 'loitering':
      case 'wandering':
        return { label: 'Ausente do posto', color: 'text-[#eba030]', icon: <AlertTriangleIcon className="w-5 h-5 text-[#eba030]" /> };
      case 'coffee_break':
      case 'bathroom':
      case 'resting':
      case 'chatting':
      case 'seeking_colleague':
        return { label: 'Em pausa no turno', color: 'text-[#4ab2d4]', icon: <ClockIcon className="w-5 h-5 text-[#4ab2d4]" /> };
      case 'training':
        return { label: 'Em treinamento técnico', color: 'text-[#42ba84]', icon: <ClipboardIcon className="w-5 h-5 text-[#42ba84]" /> };
      default:
        return {
          label: emp.assignedMachineId
            ? `Operando ${snapshot.machines[emp.assignedMachineId].code}`
            : `Em atividade · ${roleName}`,
          color: 'text-[#42ba84]',
          icon: <UserHardhatIcon className="w-5 h-5 text-[#42ba84]" />,
        };
    }
  })();

  const stations: Array<MachineId | null> = ['press', 'assembly', 'packaging', null];
  const currentIdx = stations.indexOf(emp.assignedMachineId ?? null);
  const nextStation = stations[(currentIdx + 1) % stations.length];
  const currentStationLabel = emp.assignedMachineId ? snapshot.machines[emp.assignedMachineId].code : 'Livre';

  const dayOffDisabled = emp.onDayOff;
  const callDisabled = !isBreak || emp.onDayOff;

  return (
    <>
      <SheetHeader
        icon={statusMeta.icon}
        title={emp.name}
        statusText={roleName}
        statusColor="text-[#4ab2d4]"
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-4 space-y-2.5" data-testid="employee-screen">
        <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 px-3.5 py-2.5 space-y-1">
          <div className="flex items-center gap-2.5">
            {statusMeta.icon}
            <span className={`text-sm font-semibold ${statusMeta.color} truncate`}>
              {statusMeta.label}
            </span>
          </div>
          <p className="text-xs text-[#cbd5e1] leading-snug">{roleDescription}</p>
        </div>

        {emp.assignedMachineId && (() => {
          const stationId = emp.assignedMachineId;
          const activeInv = snapshot.activeInvestigation;
          const busyInv = activeInv !== null;
          const talkingHere = activeInv?.machineId === stationId && activeInv.tool === 'talk';
          const observingHere = activeInv?.machineId === stationId && activeInv.tool === 'observe';
          return (
            <div className="grid grid-cols-2 gap-2" data-testid="employee-investigation-actions">
              <button
                type="button"
                data-testid="employee-talk-btn"
                disabled={busyInv}
                onClick={() => onStartInvestigation(stationId, 'talk')}
                className={`min-h-[42px] px-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
                  talkingHere
                    ? 'bg-[#2a2112] border-[#eba030] text-[#fde68a] cursor-wait'
                    : busyInv
                      ? 'bg-[#141a24] border-[#94a3b8]/14 text-[#64748b] cursor-not-allowed'
                      : 'bg-[#182231] hover:bg-[#223044] border-[#42ba84]/35 text-[#f3f6fa] cursor-pointer'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  {talkingHere ? (
                    <InvestigationProgressRing
                      progress={activeInv!.elapsedMin / Math.max(1, activeInv!.durationMin)}
                    />
                  ) : busyInv ? (
                    <ClockIcon className="w-4 h-4 text-[#64748b] shrink-0" />
                  ) : (
                    <ChatWorkerIcon className="w-4 h-4 text-[#42ba84] shrink-0" />
                  )}
                  <span>Conversar</span>
                </span>
                <span className="font-mono text-xs shrink-0">
                  {INVESTIGATION_DURATIONS_MIN.talk} min
                </span>
              </button>

              <button
                type="button"
                data-testid="employee-observe-btn"
                disabled={busyInv}
                onClick={() => onStartInvestigation(stationId, 'observe')}
                className={`min-h-[42px] px-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
                  observingHere
                    ? 'bg-[#2a2112] border-[#eba030] text-[#fde68a] cursor-wait'
                    : busyInv
                      ? 'bg-[#141a24] border-[#94a3b8]/14 text-[#64748b] cursor-not-allowed'
                      : 'bg-[#182231] hover:bg-[#223044] border-[#4ab2d4]/35 text-[#f3f6fa] cursor-pointer'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  {observingHere ? (
                    <InvestigationProgressRing
                      progress={activeInv!.elapsedMin / Math.max(1, activeInv!.durationMin)}
                    />
                  ) : busyInv ? (
                    <ClockIcon className="w-4 h-4 text-[#64748b] shrink-0" />
                  ) : (
                    <EyeIcon className="w-4 h-4 text-[#4ab2d4] shrink-0" />
                  )}
                  <span>Observar posto</span>
                </span>
                <span className="font-mono text-xs shrink-0">
                  {INVESTIGATION_DURATIONS_MIN.observe} min
                </span>
              </button>
            </div>
          );
        })()}

        {emp.pendingRequest === 'raise' ? (
          <div className="rounded-xl bg-[#272015] border border-[#eba030]/45 p-3 space-y-2.5">
            <div className="text-xs font-bold text-[#fde68a]">Solicitou reajuste salarial</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="grant-raise-btn"
                onClick={() => onGrantEmployeeRaise(emp.id)}
                className="min-h-[44px] px-3 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold cursor-pointer"
              >
                Aprovar
              </button>
              <button
                type="button"
                data-testid="decline-raise-btn"
                onClick={() => onDeclineEmployeeRaise(emp.id)}
                className="min-h-[44px] px-3 rounded-lg bg-[#1e2a3b] hover:bg-[#2a394e] text-[#cbd5e1] text-xs font-semibold cursor-pointer"
              >
                Recusar
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2" data-testid="employee-work-controls">
            <button
              type="button"
              data-testid="cycle-machine-btn"
              onClick={() => onAssignEmployeeToMachine(emp.id, nextStation)}
              className="min-h-[58px] px-2 py-2 rounded-xl bg-[#182231] hover:bg-[#223044] border border-[#94a3b8]/20 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-[#f3f6fa] cursor-pointer"
            >
              <CogIcon className="w-5 h-5 text-[#4ab2d4]" />
              <span>Posto: {currentStationLabel}</span>
            </button>

            <button
              type="button"
              data-testid="grant-day-off-btn"
              disabled={dayOffDisabled}
              onClick={() => onGrantEmployeeDayOff(emp.id)}
              className="min-h-[58px] px-2 py-2 rounded-xl bg-[#182231] hover:bg-[#223044] disabled:bg-[#141a24] disabled:border-[#94a3b8]/14 disabled:text-[#64748b] disabled:cursor-not-allowed border border-[#94a3b8]/20 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-[#f3f6fa] cursor-pointer"
            >
              {dayOffDisabled ? (
                <LockIcon className="w-5 h-5 text-[#64748b]" />
              ) : (
                <ClockIcon className="w-5 h-5 text-[#9aa8bb]" />
              )}
              <span>Folga</span>
            </button>

            <button
              type="button"
              data-testid="call-employee-back-btn"
              disabled={callDisabled}
              onClick={() =>
                canSupervisorCall ? onAskSupervisorToCallBack(emp.id) : onCallEmployeeBack(emp.id)
              }
              className="min-h-[58px] px-2 py-2 rounded-xl bg-[#182231] hover:bg-[#223044] disabled:bg-[#141a24] disabled:border-[#94a3b8]/14 disabled:text-[#64748b] disabled:cursor-not-allowed border border-[#eba030]/35 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-[#fde68a] cursor-pointer"
            >
              {callDisabled ? (
                <LockIcon className="w-5 h-5 text-[#64748b]" />
              ) : (
                <PlayIcon className="w-5 h-5 text-[#eba030]" />
              )}
              <span>Chamar</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
};

/* ---------- 2. MÁQUINA (ESTADO, OBSERVAR/CONVERSAR, MANUTENÇÃO BÁSICA, AVANÇADOS) ---------- */
const PlayerMachineBody: React.FC<{
  machineId: MachineId;
  snapshot: SimulationSnapshot;
  unlockState: PlayerUnlockState;
  onStartInvestigation: (machineId: MachineId, tool: InvestigationTool) => void;
  onApplyIntervention: (machineId: MachineId, type: InterventionType) => void;
  onOpenFinding?: (finding: InvestigationFinding) => void;
  onStartCommissioningItem: (machineId: MachineId, itemId: string) => void;
  onGuideCommissioning: (machineId: MachineId) => void;
  onFollowUpCommissioning: (machineId: MachineId) => void;
  onBuyMachineUpgrade: (machineId: MachineId, upgradeId: MachineUpgradeId) => void;
  onChangeProduct?: (productId: ProductId) => void;
  onBuySparePart: (partId: SparePartId) => void;
  onBuySpecialTool: (toolId: SpecialToolId) => void;
  onApproveWorkaround: (ticketId: string) => void;
  onOutsourceTicket: (ticketId: string) => void;
  onClose: () => void;
}> = ({
  machineId,
  snapshot,
  unlockState,
  onStartInvestigation,
  onApplyIntervention,
  onOpenFinding,
  onStartCommissioningItem,
  onGuideCommissioning,
  onFollowUpCommissioning,
  onBuyMachineUpgrade,
  onChangeProduct,
  onBuySparePart,
  onBuySpecialTool,
  onApproveWorkaround,
  onOutsourceTicket,
  onClose,
}) => {
  const machine = snapshot.machines[machineId];
  const model = getMachineModel(machine.modelId);
  const tone = getStatusTone(machine.status);
  const statusColor =
    tone === 'ok' ? 'text-[#42ba84]' : tone === 'warn' ? 'text-[#eba030]' : 'text-[#f87171]';

  const activeInv = snapshot.activeInvestigation;
  const isAnyInvActive = activeInv !== null;
  const observeActive =
    activeInv?.machineId === machineId && activeInv?.tool === 'observe';
  const talkActive =
    activeInv?.machineId === machineId && activeInv?.tool === 'talk';
  const observeProgress = observeActive
    ? activeInv!.elapsedMin / Math.max(1, activeInv!.durationMin)
    : 0;
  const talkProgress = talkActive
    ? activeInv!.elapsedMin / Math.max(1, activeInv!.durationMin)
    : 0;
  const activeInvRemainingMin = activeInv
    ? Math.max(1, Math.ceil(activeInv.durationMin - activeInv.elapsedMin))
    : 0;

  const observeMin = INVESTIGATION_DURATIONS_MIN.observe;
  const talkMin = INVESTIGATION_DURATIONS_MIN.talk;
  const observeFinding = snapshot.findings[machineId]?.observe ?? null;
  const talkFinding = snapshot.findings[machineId]?.talk ?? null;
  const maintMinutes = machineId === 'press' ? 35 : 30;
  const isInstalling = machine.installRemainingMin > 0;
  const isMachineBusy =
    isInstalling ||
    machine.downtimeRemainingMin > 0 ||
    machine.status === 'MAINTENANCE' ||
    machine.status === 'ADJUSTING';
  const hasMechanic = snapshot.management.mechanicsOnDuty > 0;

  const blocked = getMaintenanceBlockedDecision(machineId, undefined, snapshot);
  const checklist = machine.commissioningChecklist.slice(0, 3);
  const nextComfort = MACHINE_UPGRADE_CATALOG.find(
    (u) => u.category === 'comfort' && !machine.installedUpgrades.includes(u.id)
  );
  const installedComfortCount = MACHINE_UPGRADE_CATALOG.filter(
    (u) => u.category === 'comfort' && machine.installedUpgrades.includes(u.id)
  ).length;
  const nextPerf = MACHINE_UPGRADE_CATALOG.find(
    (u) => u.category === 'performance' && !machine.installedUpgrades.includes(u.id)
  );
  const installedPerfCount = MACHINE_UPGRADE_CATALOG.filter(
    (u) => u.category === 'performance' && machine.installedUpgrades.includes(u.id)
  ).length;

  const comfortBlock = getActionBlockState({
    cash: snapshot.management.cash,
    cost: nextComfort?.cost ?? 0,
    locked: !nextComfort,
  });
  const perfBlock = getActionBlockState({
    cash: snapshot.management.cash,
    cost: nextPerf?.cost ?? 0,
    locked: !nextPerf,
  });

  const products = snapshot.management.unlockedProducts.slice(0, 3);

  const activeProblemIcon =
    machine.status === 'RUNNING' && !machine.spontaneousFault ? (
      <PlayIcon className="w-4 h-4 text-[#42ba84] shrink-0" />
    ) : machine.status === 'NO_MATERIAL' || machine.status === 'STARVED' ? (
      <LayersIcon className="w-4 h-4 text-[#eba030] shrink-0" />
    ) : (
      <AlertTriangleIcon className="w-4 h-4 text-[#f87171] shrink-0" />
    );

  const activeProblemText =
    machine.status === 'NO_MATERIAL'
      ? 'Sem matéria-prima na linha'
      : machine.status === 'STARVED'
        ? 'Aguardando peça anterior'
        : machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING'
          ? 'Em intervenção técnica'
          : machine.spontaneousFault
            ? 'Oscilação mecânica detectada'
            : 'Operação normal';

  return (
    <>
      <SheetHeader
        icon={<CogIcon className="w-5 h-5 text-[#eba030]" />}
        title={`${machine.code} · ${model.shortName}`}
        statusText={formatMachineStatus(machine.status)}
        statusColor={statusColor}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-4 space-y-2.5" data-testid="machine-glance-summary">
        <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 px-3 py-2 flex items-center gap-2">
          {activeProblemIcon}
          <span className="text-xs font-semibold text-[#eef3f8] truncate">
            {isInstalling
              ? `Instalação em andamento · ${Math.ceil(machine.installRemainingMin)} min restantes`
              : activeProblemText}
          </span>
        </div>

        {(observeActive || talkActive) && (
          <div
            data-testid="machine-investigation-running"
            className="rounded-xl bg-[#272012] border border-[#eba030]/45 px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-[#fde68a]"
          >
            <span>
              {talkActive
                ? 'Conversa iniciada com operador da estação'
                : 'Observação da máquina em andamento'}
            </span>
            <span className="font-mono shrink-0">{activeInvRemainingMin} min</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2" data-testid="machine-investigation-actions">
          <button
            type="button"
            data-testid="investigate-observe-btn"
            aria-label={`Observar estação (${observeMin} min)`}
            disabled={isAnyInvActive}
            onClick={() => onStartInvestigation(machineId, 'observe')}
            className={`min-h-[44px] px-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold transition-colors ${
              observeActive
                ? 'bg-[#2a2112] border-[#eba030] text-[#fde68a] cursor-wait'
                : isAnyInvActive
                  ? 'bg-[#141a24] border-[#94a3b8]/14 text-[#64748b] cursor-not-allowed'
                  : 'bg-[#1d2838] hover:bg-[#27364c] border-[#94a3b8]/22 text-[#f3f6fa] cursor-pointer'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {observeActive ? (
                <InvestigationProgressRing progress={observeProgress} />
              ) : isAnyInvActive ? (
                <ClockIcon className="w-4 h-4 text-[#64748b] shrink-0" />
              ) : (
                <EyeIcon className="w-4 h-4 text-[#4ab2d4] shrink-0" />
              )}
              <span className="truncate">Observar</span>
            </div>
            <span className="font-mono text-xs shrink-0">{observeMin} min</span>
          </button>

          <button
            type="button"
            data-testid="investigate-talk-btn"
            aria-label={`Conversar com operador (${talkMin} min)`}
            disabled={isAnyInvActive}
            onClick={() => onStartInvestigation(machineId, 'talk')}
            className={`min-h-[44px] px-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold transition-colors ${
              talkActive
                ? 'bg-[#2a2112] border-[#eba030] text-[#fde68a] cursor-wait'
                : isAnyInvActive
                  ? 'bg-[#141a24] border-[#94a3b8]/14 text-[#64748b] cursor-not-allowed'
                  : 'bg-[#1d2838] hover:bg-[#27364c] border-[#94a3b8]/22 text-[#f3f6fa] cursor-pointer'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {talkActive ? (
                <InvestigationProgressRing progress={talkProgress} />
              ) : isAnyInvActive ? (
                <ClockIcon className="w-4 h-4 text-[#64748b] shrink-0" />
              ) : (
                <ChatWorkerIcon className="w-4 h-4 text-[#42ba84] shrink-0" />
              )}
              <span className="truncate">Conversar</span>
            </div>
            <span className="font-mono text-xs shrink-0">{talkMin} min</span>
          </button>
        </div>

        {(observeFinding || talkFinding) && onOpenFinding && (
          <div className="grid grid-cols-2 gap-2" data-testid="machine-reopen-findings">
            {observeFinding && (
              <button
                type="button"
                data-testid="reopen-observe-finding-btn"
                onClick={() => onOpenFinding(observeFinding)}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#162331] hover:bg-[#1e3144] border border-[#4ab2d4]/30 text-[#7dd3fc] text-xs font-semibold truncate cursor-pointer"
              >
                Ver observação
              </button>
            )}
            {talkFinding && (
              <button
                type="button"
                data-testid="reopen-talk-finding-btn"
                onClick={() => onOpenFinding(talkFinding)}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#142720] hover:bg-[#1b362c] border border-[#42ba84]/30 text-[#70d4a6] text-xs font-semibold truncate cursor-pointer"
              >
                Ver conversa
              </button>
            )}
          </div>
        )}

        {unlockState.basicMaintenanceUnlocked && (
          <div
            data-testid="machine-basic-maintenance"
            className="rounded-xl bg-[#17202e] border border-[#eba030]/30 p-3 space-y-2"
          >
            <button
              type="button"
              data-testid="machine-basic-maintenance-btn"
              disabled={isMachineBusy}
              onClick={() => onApplyIntervention(machineId, 'maintenance')}
              className={`w-full min-h-[44px] px-3.5 rounded-lg text-xs font-bold flex items-center justify-between gap-2 ${
                isMachineBusy
                  ? 'bg-[#141a24] border border-[#94a3b8]/14 text-[#64748b] cursor-not-allowed'
                  : 'bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] cursor-pointer'
              }`}
            >
              <span className="flex items-center gap-2">
                {isMachineBusy ? (
                  <ClockIcon className="w-4 h-4 text-[#64748b] shrink-0" />
                ) : (
                  <WrenchIcon className="w-4 h-4 shrink-0" />
                )}
                <span>Manutenção básica</span>
              </span>
              <span className="font-mono shrink-0">~{maintMinutes} min</span>
            </button>
            <p className="text-xs text-[#cbd5e1] leading-snug">
              Parada estimada de {maintMinutes} min nesta estação; a linha pausa este posto enquanto o restante segue.{' '}
              {hasMechanic
                ? 'Mecânico em turno assume o atendimento.'
                : 'Sem mecânico em turno, o reparo ocorre na própria estação.'}
            </p>
          </div>
        )}

        {unlockState.advancedMachineActionsUnlocked && blocked && (
          <BlockedMaintenanceCard
            blocked={blocked}
            cash={snapshot.management.cash}
            onGuideCommissioning={onGuideCommissioning}
            onFollowUpCommissioning={onFollowUpCommissioning}
            onBuySpecialTool={onBuySpecialTool}
            onOutsourceTicket={onOutsourceTicket}
            onBuySparePart={onBuySparePart}
            onApproveWorkaround={onApproveWorkaround}
            onClose={onClose}
          />
        )}

        {unlockState.advancedMachineActionsUnlocked && (
          <div className="space-y-1.5" data-testid="commissioning-checklist">
            {checklist.map((item) => {
              const runningThis = machine.activeCommissioningItemId === item.id;
              return (
                <div
                  key={item.id}
                  data-testid={`commissioning-item-${item.id}`}
                  className="rounded-lg bg-[#161e2b] border border-[#94a3b8]/14 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`font-mono text-sm font-bold shrink-0 ${
                        item.done ? 'text-[#42ba84]' : 'text-[#eba030]'
                      }`}
                    >
                      {item.done ? '✓' : '○'}
                    </span>
                    <span className="text-xs font-semibold text-[#f3f6fa] truncate">
                      {truncateToWords(item.name, 6)}
                    </span>
                  </div>
                  {item.done ? (
                    <span className="text-xs font-medium text-[#70d4a6] shrink-0">
                      {item.completedBy ? `Feito por ${item.completedBy.split(' ')[0]}` : 'Feito'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid={`commissioning-run-${item.id}`}
                      disabled={runningThis}
                      onClick={() => onStartCommissioningItem(machineId, item.id)}
                      className="min-h-[34px] px-2.5 rounded-md bg-[#eba030] hover:bg-[#f4ae42] disabled:bg-[#232a36] disabled:text-[#9aa8bb] disabled:cursor-not-allowed text-[#111722] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {runningThis ? <ClockIcon className="w-3.5 h-3.5" /> : null}
                      <span>
                        {runningThis ? `${item.durationMin} min` : `Fazer · ${item.durationMin} min`}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {unlockState.advancedMachineActionsUnlocked && (
          <div className="grid grid-cols-2 gap-2" data-testid="machine-upgrades">
            <button
              type="button"
              data-testid="upgrade-comfort-btn"
              disabled={comfortBlock.disabled}
              onClick={() => nextComfort && onBuyMachineUpgrade(machineId, nextComfort.id)}
              className={`min-h-[58px] px-3 py-2 rounded-xl border flex flex-col justify-center gap-1 text-left transition-colors ${
                !nextComfort
                  ? 'bg-[#132922] border-[#42ba84]/45 cursor-default'
                  : comfortBlock.reason === 'cash'
                    ? 'bg-[#211519] border-[#ef4444]/40 cursor-not-allowed'
                    : 'bg-[#182231] hover:bg-[#223044] border-[#4ab2d4]/30 cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {!nextComfort ? (
                  <CheckIcon className="w-4 h-4 text-[#42ba84] shrink-0" />
                ) : comfortBlock.reason === 'cash' ? (
                  <CoinIcon className="w-4 h-4 text-[#f87171] shrink-0" />
                ) : (
                  <UserHardhatIcon className="w-4 h-4 text-[#4ab2d4] shrink-0" />
                )}
                <span className="text-xs font-bold text-[#f3f6fa] truncate">Conforto</span>
                {nextComfort && installedComfortCount > 0 && (
                  <span className="ml-auto text-xs font-semibold text-[#42ba84] shrink-0">
                    ✓{installedComfortCount}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1.5 text-xs">
                <span
                  className={
                    !nextComfort
                      ? 'text-[#42ba84] font-bold'
                      : comfortBlock.reason === 'cash'
                        ? 'text-[#f87171] font-semibold'
                        : 'text-[#7dd3fc] font-semibold'
                  }
                >
                  {!nextComfort ? 'Instalado' : 'Disponível'}
                </span>
                {nextComfort && (
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      comfortBlock.reason === 'cash' ? 'text-[#f87171]' : 'text-[#f3f6fa]'
                    }`}
                  >
                    {money(nextComfort.cost)}
                  </span>
                )}
              </div>
            </button>

            <button
              type="button"
              data-testid="upgrade-performance-btn"
              disabled={perfBlock.disabled}
              onClick={() => nextPerf && onBuyMachineUpgrade(machineId, nextPerf.id)}
              className={`min-h-[58px] px-3 py-2 rounded-xl border flex flex-col justify-center gap-1 text-left transition-colors ${
                !nextPerf
                  ? 'bg-[#132922] border-[#42ba84]/45 cursor-default'
                  : perfBlock.reason === 'cash'
                    ? 'bg-[#211519] border-[#ef4444]/40 cursor-not-allowed'
                    : 'bg-[#182231] hover:bg-[#223044] border-[#eba030]/30 cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {!nextPerf ? (
                  <CheckIcon className="w-4 h-4 text-[#42ba84] shrink-0" />
                ) : perfBlock.reason === 'cash' ? (
                  <CoinIcon className="w-4 h-4 text-[#f87171] shrink-0" />
                ) : (
                  <CogIcon className="w-4 h-4 text-[#eba030] shrink-0" />
                )}
                <span className="text-xs font-bold text-[#f3f6fa] truncate">Performance</span>
                {nextPerf && installedPerfCount > 0 && (
                  <span className="ml-auto text-xs font-semibold text-[#42ba84] shrink-0">
                    ✓{installedPerfCount}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1.5 text-xs">
                <span
                  className={
                    !nextPerf
                      ? 'text-[#42ba84] font-bold'
                      : perfBlock.reason === 'cash'
                        ? 'text-[#f87171] font-semibold'
                        : 'text-[#fde68a] font-semibold'
                  }
                >
                  {!nextPerf ? 'Instalado' : 'Disponível'}
                </span>
                {nextPerf && (
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      perfBlock.reason === 'cash' ? 'text-[#f87171]' : 'text-[#f3f6fa]'
                    }`}
                  >
                    {money(nextPerf.cost)}
                  </span>
                )}
              </div>
            </button>
          </div>
        )}

        {onChangeProduct && products.length > 0 && unlockState.rdAndProductSwitchUnlocked && (
          <div className="grid grid-cols-3 gap-2" data-testid="product-icon-switcher">
            {products.map((prodId) => {
              const def = getProductDefinition(prodId);
              const active = snapshot.management.currentProduct === prodId;
              const cycleMin = Math.max(1, Math.round(3.5 * def.cycleMultiplier));
              const switchBlock = getActionBlockState({
                cash: snapshot.management.cash,
                cost: active ? 0 : 260,
              });
              const cashShort = !active && switchBlock.reason === 'cash';
              return (
                <button
                  key={prodId}
                  type="button"
                  aria-label={`Produzir ${def.name}`}
                  aria-pressed={active}
                  disabled={cashShort}
                  data-testid={`switch-product-${prodId}`}
                  onClick={() => onChangeProduct(prodId)}
                  className={`min-h-[78px] px-1.5 py-2 rounded-xl border flex flex-col items-center justify-center gap-1 ${
                    active
                      ? 'bg-[#183329] border-[#42ba84] ring-1 ring-[#42ba84]/50 text-[#f3f6fa] cursor-pointer'
                      : cashShort
                        ? 'bg-[#211519] border-[#ef4444]/40 text-[#f87171] cursor-not-allowed'
                        : 'bg-[#161e2b] border-[#94a3b8]/18 text-[#cbd5e1] hover:bg-[#1e293b] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    {cashShort ? (
                      <CoinIcon className="w-5 h-5 text-[#f87171]" />
                    ) : (
                      <ProductIcon
                        productId={prodId}
                        className={`w-5 h-5 ${active ? 'text-[#42ba84]' : 'text-[#9aa8bb]'}`}
                      />
                    )}
                    {active && <CheckIcon className="w-3.5 h-3.5 text-[#42ba84]" />}
                  </div>
                  <span className="text-xs font-semibold text-[#eef3f8] text-center leading-tight">
                    {truncateToWords(def.name, 3)}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold leading-none ${
                      cashShort ? 'text-[#f87171]' : 'text-[#f3f6fa]'
                    }`}
                  >
                    {cashShort ? money(260) : money(def.unitPrice)}
                  </span>
                  <span className="font-mono text-xs text-[#9aa8bb] leading-none">
                    {cycleMin} min/un
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};
