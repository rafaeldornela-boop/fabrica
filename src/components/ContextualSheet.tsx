import React from 'react';
import { getMachineModel, MACHINE_UPGRADE_CATALOG } from '../engine/equipmentCatalog';
import { getProductDefinition, STAFF_ROLE_DEFINITIONS } from '../engine/factoryManagement';
import { formatMachineStatus, getStatusTone } from '../engine/formatters';
import {
  EquipmentTechId,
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
  ClipboardIcon,
  ClockIcon,
  CogIcon,
  EyeIcon,
  LayersIcon,
  PackageIcon,
  PlayIcon,
  UserHardhatIcon,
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

export type { ManagementTabId };

export interface ContextualSheetProps extends AuditorContextualSheetProps {
  isAuditorMode?: boolean;
  onChangeProduct?: (productId: ProductId) => void;
  onSignContract?: (offerId: string) => void;
  onDeclineContract?: (offerId: string) => void;
  onStartResearch?: (project: ResearchProjectId) => void;
  onStartProductResearch?: (project: ProductResearchId) => void;
  onStartEquipmentTechResearch?: (techId: EquipmentTechId) => void;
}

export const ContextualSheet: React.FC<ContextualSheetProps> = (props) => {
  if (props.isAuditorMode) {
    return <AuditorContextualSheet {...props} />;
  }

  const { entity, snapshot, onClose } = props;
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
      className="fixed z-30 bottom-0 left-0 right-0 md:left-auto md:right-4 md:bottom-4 md:w-[420px] bg-[#121823]/97 border-t md:border border-[#94a3b8]/22 rounded-t-2xl md:rounded-xl shadow-[0_-10px_36px_rgba(0,0,0,0.52)]"
    >
      {entity.kind === 'machine' && (
        <PlayerMachineBody
          machineId={entity.machineId}
          snapshot={snapshot}
          onStartInvestigation={props.onStartInvestigation}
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

      {(entity.kind === 'dispatch_stock' || entity.kind === 'vehicle') && (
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

/* ---------- 1. FUNCIONÁRIO (NOME, FUNÇÃO, ÍCONE DE ESTADO, 1 LINHA, ATÉ 3 ÍCONES) ---------- */
const PlayerEmployeeBody: React.FC<{
  employeeId: string;
  snapshot: SimulationSnapshot;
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

  const roleName = STAFF_ROLE_DEFINITIONS.find((r) => r.role === emp.role)?.name ?? emp.role;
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

      <div className="p-4 space-y-3" data-testid="employee-screen">
        <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 px-3.5 py-2.5 flex items-center gap-2.5">
          {statusMeta.icon}
          <span className={`text-sm font-semibold ${statusMeta.color} truncate`}>
            {statusMeta.label}
          </span>
        </div>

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
              disabled={emp.onDayOff}
              onClick={() => onGrantEmployeeDayOff(emp.id)}
              className="min-h-[58px] px-2 py-2 rounded-xl bg-[#182231] hover:bg-[#223044] disabled:opacity-35 border border-[#94a3b8]/20 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-[#f3f6fa] cursor-pointer"
            >
              <ClockIcon className="w-5 h-5 text-[#9aa8bb]" />
              <span>Folga</span>
            </button>

            <button
              type="button"
              data-testid="call-employee-back-btn"
              disabled={!isBreak || emp.onDayOff}
              onClick={() =>
                canSupervisorCall ? onAskSupervisorToCallBack(emp.id) : onCallEmployeeBack(emp.id)
              }
              className="min-h-[58px] px-2 py-2 rounded-xl bg-[#182231] hover:bg-[#223044] disabled:opacity-35 border border-[#eba030]/35 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-[#fde68a] cursor-pointer"
            >
              <PlayIcon className="w-5 h-5 text-[#eba030]" />
              <span>Chamar</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
};

/* ---------- 2. MÁQUINA (ESTADO, PROBLEMA, CHECKLIST ✓/○, 2 UPGRADES, 3 PRODUTOS, BLOQUEIO) ---------- */
const PlayerMachineBody: React.FC<{
  machineId: MachineId;
  snapshot: SimulationSnapshot;
  onStartInvestigation: (machineId: MachineId, tool: InvestigationTool) => void;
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
  onStartInvestigation,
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

  const blocked = getMaintenanceBlockedDecision(machineId, undefined, snapshot);
  const checklist = machine.commissioningChecklist.slice(0, 3);
  const nextComfort = MACHINE_UPGRADE_CATALOG.find(
    (u) => u.category === 'comfort' && !machine.installedUpgrades.includes(u.id)
  );
  const nextPerf = MACHINE_UPGRADE_CATALOG.find(
    (u) => u.category === 'performance' && !machine.installedUpgrades.includes(u.id)
  );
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

      <div className="p-4 space-y-3" data-testid="machine-glance-summary">
        <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {activeProblemIcon}
            <span className="text-xs font-semibold text-[#eef3f8] truncate">{activeProblemText}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label="Observar estação"
              onClick={() => onStartInvestigation(machineId, 'observe')}
              className="min-h-[36px] min-w-[36px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
            >
              <EyeIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Conversar com operador"
              onClick={() => onStartInvestigation(machineId, 'talk')}
              className="min-h-[36px] min-w-[36px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
            >
              <ChatWorkerIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {blocked && (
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

        <div className="space-y-1.5" data-testid="commissioning-checklist">
          {checklist.map((item) => (
            <div
              key={item.id}
              data-testid={`commissioning-item-${item.id}`}
              className="rounded-lg bg-[#161e2b] border border-[#94a3b8]/14 px-3 py-2 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className={`font-mono text-sm font-bold shrink-0 ${item.done ? 'text-[#42ba84]' : 'text-[#eba030]'}`}>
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
                  onClick={() => onStartCommissioningItem(machineId, item.id)}
                  className="min-h-[34px] px-2.5 rounded-md bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold cursor-pointer shrink-0"
                >
                  Fazer
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!nextComfort || snapshot.management.cash < nextComfort.cost}
            onClick={() => nextComfort && onBuyMachineUpgrade(machineId, nextComfort.id)}
            className="min-h-[50px] px-3 rounded-xl bg-[#182231] hover:bg-[#223044] disabled:opacity-40 border border-[#4ab2d4]/30 flex items-center gap-2 text-left cursor-pointer"
          >
            <UserHardhatIcon className="w-5 h-5 text-[#4ab2d4] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#f3f6fa]">Conforto</div>
              <div className="text-xs font-mono text-[#7dd3fc] truncate">
                {nextComfort ? money(nextComfort.cost) : 'Completo'}
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={!nextPerf || snapshot.management.cash < nextPerf.cost}
            onClick={() => nextPerf && onBuyMachineUpgrade(machineId, nextPerf.id)}
            className="min-h-[50px] px-3 rounded-xl bg-[#182231] hover:bg-[#223044] disabled:opacity-40 border border-[#eba030]/30 flex items-center gap-2 text-left cursor-pointer"
          >
            <CogIcon className="w-5 h-5 text-[#eba030] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#f3f6fa]">Performance</div>
              <div className="text-xs font-mono text-[#fde68a] truncate">
                {nextPerf ? money(nextPerf.cost) : 'Completo'}
              </div>
            </div>
          </button>
        </div>

        {onChangeProduct && products.length > 0 && (
          <div className="grid grid-cols-3 gap-2" data-testid="product-icon-switcher">
            {products.map((prodId) => {
              const def = getProductDefinition(prodId);
              const active = snapshot.management.currentProduct === prodId;
              const cycleMin = Math.max(1, Math.round(3.5 * def.cycleMultiplier));
              return (
                <button
                  key={prodId}
                  type="button"
                  aria-label={`Produzir ${def.name}`}
                  data-testid={`switch-product-${prodId}`}
                  onClick={() => onChangeProduct(prodId)}
                  className={`min-h-[56px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer ${
                    active
                      ? 'bg-[#1a332b] border-[#42ba84] text-[#f3f6fa]'
                      : 'bg-[#161e2b] border-[#94a3b8]/18 text-[#cbd5e1] hover:bg-[#1e293b]'
                  }`}
                >
                  <PackageIcon className={`w-5 h-5 ${active ? 'text-[#42ba84]' : 'text-[#9aa8bb]'}`} />
                  <span className="font-mono text-xs font-bold text-[#f3f6fa]">{money(def.unitPrice)}</span>
                  <span className="font-mono text-xs text-[#9aa8bb]">{cycleMin} min</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};
