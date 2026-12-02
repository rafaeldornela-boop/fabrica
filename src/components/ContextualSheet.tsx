import React, { useEffect, useState } from 'react';
import { SelectedEntity } from '../canvas/factoryRenderer';
import {
  AUX_MACHINE_CATALOG,
  getAuxMachineDefinition,
  getMachineModel,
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
  LOGISTICS_STOPS,
  STAFF_ROLE_DEFINITIONS,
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
  AuxMachineType,
  EmployeeBehavior,
  InterventionType,
  InvestigationTool,
  MachineId,
  SimulationSnapshot,
  WorkerBehavior,
  WorkerId,
} from '../engine/types';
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
  onCallWorkerBack: (workerId: WorkerId) => void;
  onCallEmployeeBack: (employeeId: string) => void;
  onDispatchVehicle: () => void;
  onResolveFacilityIssue: (facilityId: string) => void;
  onBuyAuxMachine: (
    type: AuxMachineType,
    placement?: { hallId: string; gridX: number; gridY: number }
  ) => void;
  onMaintainAuxMachine: (auxId: string) => void;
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
  tone: string;
} {
  switch (behavior) {
    case 'coffee_break':
      return { label: 'Pausa · Café', isBreak: true, tone: 'text-[#eba030]' };
    case 'chatting':
      return { label: 'Conversando', isBreak: true, tone: 'text-[#eba030]' };
    case 'bathroom':
      return { label: 'Ausente · WC', isBreak: true, tone: 'text-[#eba030]' };
    case 'repairing':
      return { label: 'Em reparo', isBreak: false, tone: 'text-[#eba030]' };
    case 'checking_belt':
      return { label: 'Conferindo esteira', isBreak: false, tone: 'text-[#4ab2d4]' };
    case 'inspecting_scrap':
      return { label: 'Vendo refugo', isBreak: false, tone: 'text-[#eba030]' };
    case 'looking_upstream':
      return { label: 'Aguardando peça', isBreak: false, tone: 'text-[#9aa8bb]' };
    case 'checking_clipboard':
      return { label: 'Anotando', isBreak: false, tone: 'text-[#4ab2d4]' };
    default:
      return { label: 'No posto', isBreak: false, tone: 'text-[#42ba84]' };
  }
}

export const ContextualSheet: React.FC<ContextualSheetProps> = ({
  entity,
  snapshot,
  initialToolFocus,
  onStartInvestigation,
  onCancelInvestigation,
  onApplyIntervention,
  onCallWorkerBack,
  onCallEmployeeBack,
  onDispatchVehicle,
  onResolveFacilityIssue,
  onBuyAuxMachine,
  onMaintainAuxMachine,
  onSelectEntity,
  onOpenManagement,
  onClose,
}) => {
  const [machineMode, setMachineMode] = useState<'investigate' | 'intervene'>('investigate');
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

  return (
    <section
      role="region"
      aria-label="Painel contextual"
      data-testid="contextual-sheet"
      data-entity-kind={entity.kind}
      className="fixed z-30 bottom-0 left-0 right-0 md:left-auto md:right-4 md:bottom-4 md:w-[380px] bg-[#121823]/97 border-t md:border border-[#94a3b8]/22 rounded-t-2xl md:rounded-xl shadow-[0_-10px_36px_rgba(0,0,0,0.52)] flex flex-col max-h-[62vh] md:max-h-[78vh]"
    >
      {/* Alça visual de bottom sheet */}
      <div className="pt-2 pb-1 flex justify-center md:hidden shrink-0" aria-hidden="true">
        <div className="w-10 h-1 rounded-full bg-[#94a3b8]/35" />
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
          onOpenEquipment={() => onOpenManagement('production')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'aux_machine' && (
        <AuxMachineSheetBody
          auxMachineId={entity.auxMachineId}
          snapshot={snapshot}
          onMaintainAuxMachine={onMaintainAuxMachine}
          onOpenEquipment={() => onOpenManagement('production')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'worker' && (
        <WorkerSheetBody
          workerId={entity.workerId}
          machineId={entity.machineId}
          snapshot={snapshot}
          onCallWorkerBack={onCallWorkerBack}
          onTalk={() => {
            const existing = snapshot.findings[entity.machineId]?.talk;
            if (!existing) {
              onStartInvestigation(entity.machineId, 'talk');
            }
            onSelectEntity({
              kind: 'machine',
              machineId: entity.machineId,
              openTalk: true,
            });
          }}
          onInspectMachine={() =>
            onSelectEntity({ kind: 'machine', machineId: entity.machineId })
          }
          onClose={onClose}
        />
      )}

      {entity.kind === 'employee' && (
        <EmployeeSheetBody
          employeeId={entity.employeeId}
          snapshot={snapshot}
          onCallEmployeeBack={onCallEmployeeBack}
          onOpenHR={() => onOpenManagement('people')}
          onClose={onClose}
        />
      )}

      {entity.kind === 'raw_stock' && (
        <RawStockSheetBody
          snapshot={snapshot}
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

/* ---------- 1. MÁQUINA ---------- */
const MachineSheetBody: React.FC<{
  machineId: MachineId;
  snapshot: SimulationSnapshot;
  mode: 'investigate' | 'intervene';
  selectedTool: InvestigationTool;
  expandedDetails: boolean;
  onChangeMode: (m: 'investigate' | 'intervene') => void;
  onSelectTool: (t: InvestigationTool) => void;
  onToggleDetails: () => void;
  onStartInvestigation: (machineId: MachineId, tool: InvestigationTool) => void;
  onCancelInvestigation: () => void;
  onApplyIntervention: (machineId: MachineId, type: InterventionType) => void;
  onOpenEquipment: () => void;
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
  onOpenEquipment,
  onClose,
}) => {
  const machine = snapshot.machines[machineId];
  const modelDef = getMachineModel(machine.modelId);
  const isInstalling = machine.installRemainingMin > 0;
  const assignedOp = snapshot.management.employees.find(
    (emp) =>
      emp.active &&
      emp.shift === snapshot.management.activeShift &&
      emp.linkedWorkerId === machine.workerId
  );
  const operatorLabel = assignedOp ? assignedOp.name.split(' ')[0] : 'Sem op.';
  const findings = snapshot.findings[machineId] ?? {};
  const activeInv = snapshot.activeInvestigation;
  const isThisMachineInv = activeInv !== null && activeInv.machineId === machineId;
  const isSelectedRunning = isThisMachineInv && activeInv.tool === selectedTool;
  const currentFinding = findings[selectedTool];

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

      {/* Números essenciais observáveis (sem revelar atributos ocultos) */}
      <div className="px-3.5 py-2 border-b border-[#94a3b8]/12 flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1.5 text-[#c6d1df] min-w-0">
            <UserHardhatIcon
              className={`w-4 h-4 shrink-0 ${assignedOp ? 'text-[#4ab2d4]' : 'text-[#f87171]'}`}
            />
            <span className="truncate font-medium">{operatorLabel}</span>
          </div>

          <div className="flex items-center gap-1.5 text-[#c6d1df]">
            <LayersIcon className="w-4 h-4 shrink-0 text-[#9aa8bb]" />
            <span className="font-mono tabular-nums font-semibold">
              {machineId === 'press' ? `MP ${queueCount}` : `Fila ${queueCount}`}
            </span>
          </div>

          {machineId === 'packaging' && (
            <div
              className={`flex items-center gap-1 font-mono tabular-nums font-semibold ${
                snapshot.factoryIssues.tapeRemaining <= 14
                  ? 'text-[#eba030]'
                  : 'text-[#c6d1df]'
              }`}
            >
              <span>Fita {snapshot.factoryIssues.tapeRemaining}</span>
            </div>
          )}
        </div>

        {/* Alternador compacto Investigar / Intervir */}
        <div
          className="flex items-center gap-1 bg-[#192230] p-0.5 rounded-lg border border-[#94a3b8]/16 shrink-0"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'investigate'}
            onClick={() => onChangeMode('investigate')}
            className={`min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'investigate'
                ? 'bg-[#2a3b52] text-[#f8fafc]'
                : 'text-[#9aa8bb]'
            }`}
          >
            <EyeIcon className="w-3.5 h-3.5" />
            <span>Ver</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'intervene'}
            onClick={() => onChangeMode('intervene')}
            className={`min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'intervene'
                ? 'bg-[#eba030] text-[#111722]'
                : 'text-[#9aa8bb]'
            }`}
          >
            <WrenchIcon className="w-3.5 h-3.5" />
            <span>Agir</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto industrial-scroll px-3.5 py-3 space-y-3">
        {mode === 'investigate' ? (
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
                        className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#4ab2d4]"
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
                      onClick={onToggleDetails}
                      className="min-h-[36px] flex items-center gap-1 text-xs font-medium text-[#9aa8bb] hover:text-[#e6edf5] cursor-pointer"
                    >
                      {expandedDetails ? (
                        <>
                          <ChevronUpIcon className="w-3.5 h-3.5" />
                          <span>Ocultar notas ({currentFinding.details.length})</span>
                        </>
                      ) : (
                        <>
                          <ChevronDownIcon className="w-3.5 h-3.5" />
                          <span>Ver detalhes ({currentFinding.details.length})</span>
                        </>
                      )}
                    </button>
                    {expandedDetails && (
                      <ul className="space-y-1 text-xs leading-relaxed text-[#a8b6c7] pt-0.5">
                        {currentFinding.details.map((line, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span
                              className="mt-1.5 w-1 h-1 rounded-full bg-[#8d9cb0] shrink-0"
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
        ) : (
          /* Aba Intervir: botões grandes e escaneáveis */
          <div className="space-y-2" data-testid="intervention-panel">
            {isStoppedForWork ? (
              <div className="p-3.5 rounded-lg bg-[#241e14] border border-[#eba030]/45 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <WrenchIcon className="w-5 h-5 text-[#eba030] shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-[#fde68a]">
                      {isInstalling
                        ? `Instalando ${modelDef.shortName}`
                        : formatMachineStatus(machine.status)}
                    </div>
                    <div className="text-xs text-[#c6d1df]">
                      {isInstalling
                        ? 'Montagem e comissionamento em curso'
                        : 'Estação parada durante o serviço'}
                    </div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-lg font-bold text-[#eba030]">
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
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onApplyIntervention(machineId, 'maintenance')}
                    className="min-h-[58px] p-3 rounded-lg bg-[#1a2434] hover:bg-[#233146] border border-[#eba030]/40 text-left flex flex-col justify-between cursor-pointer"
                  >
                    <div className="flex items-center justify-between w-full">
                      <WrenchIcon className="w-4 h-4 text-[#eba030]" />
                      <span className="font-mono tabular-nums text-xs font-bold text-[#eba030]">
                        {maintenanceDuration}m
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-[#f3f6fa] mt-1">
                      Manutenção
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onApplyIntervention(machineId, 'quick_adjust')}
                    className="min-h-[58px] p-3 rounded-lg bg-[#1a2434] hover:bg-[#233146] border border-[#4ab2d4]/40 text-left flex flex-col justify-between cursor-pointer"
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

                {machineId === 'packaging' &&
                  snapshot.factoryIssues.tapeRemaining <= 14 &&
                  snapshot.factoryIssues.spareTapeRolls > 0 && (
                    <button
                      type="button"
                      onClick={() => onApplyIntervention(machineId, 'replace_tape')}
                      className="w-full min-h-[50px] px-3.5 rounded-lg bg-[#272215] hover:bg-[#332c1b] border border-[#eab308]/50 flex items-center justify-between text-xs font-semibold text-[#fde68a] cursor-pointer"
                    >
                      <span>Trocar rolo de fita ({snapshot.factoryIssues.spareTapeRolls} res.)</span>
                      <span className="font-mono tabular-nums font-bold">7m</span>
                    </button>
                  )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onApplyIntervention(machineId, 'continue')}
                    className="min-h-[48px] px-3 rounded-lg bg-[#161e2b] hover:bg-[#1e2838] border border-[#94a3b8]/18 flex items-center justify-between text-xs font-semibold text-[#c6d1df] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <PlayIcon className="w-3.5 h-3.5 text-[#42ba84]" />
                      Continuar
                    </span>
                    <span className="font-mono tabular-nums text-[#8d9cb0]">0m</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenEquipment}
                    className="min-h-[48px] px-3 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#e6edf5] cursor-pointer"
                  >
                    <CogIcon className="w-3.5 h-3.5 text-[#eba030]" />
                    <span>Modelos</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
};

/* ---------- 1B. MÁQUINA AUXILIAR / PARALELA (ALA 2) ---------- */
const AuxMachineSheetBody: React.FC<{
  auxMachineId: string;
  snapshot: SimulationSnapshot;
  onMaintainAuxMachine: (auxId: string) => void;
  onOpenEquipment: () => void;
  onClose: () => void;
}> = ({
  auxMachineId,
  snapshot,
  onMaintainAuxMachine,
  onOpenEquipment,
  onClose,
}) => {
  const aux = snapshot.management.installedAuxMachines.find(
    (m) => m.id === auxMachineId
  );
  if (!aux) return null;
  const def = getAuxMachineDefinition(aux.type);
  const isInstalling = aux.installRemainingMin > 0;
  const isMaintaining = aux.downtimeRemainingMin > 0;
  const statusText = isInstalling
    ? `Instalando · ${Math.max(1, Math.ceil(aux.installRemainingMin))}m`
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
            onClick={onOpenEquipment}
            className="min-h-[48px] px-3.5 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
          >
            Catálogo
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- 2. OPERADOR DA LINHA ---------- */
const WorkerSheetBody: React.FC<{
  workerId: WorkerId;
  machineId: MachineId;
  snapshot: SimulationSnapshot;
  onCallWorkerBack: (workerId: WorkerId) => void;
  onTalk: () => void;
  onInspectMachine: () => void;
  onClose: () => void;
}> = ({
  workerId,
  machineId,
  snapshot,
  onCallWorkerBack,
  onTalk,
  onInspectMachine,
  onClose,
}) => {
  const worker = snapshot.workers[workerId];
  const machine = snapshot.machines[machineId];
  const emp = snapshot.management.employees.find(
    (e) =>
      e.active &&
      e.shift === snapshot.management.activeShift &&
      e.linkedWorkerId === workerId
  );
  const state = formatWorkerBehavior(worker.behavior);

  return (
    <>
      <SheetHeader
        icon={<UserHardhatIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title={emp?.name ?? worker.name}
        statusText={`${machine.code} · ${state.label}`}
        statusColor={state.tone}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <MiniStat label="Posto" value={machine.code} />
          <MiniStat label="Turno" value={`${emp?.shift ?? snapshot.management.activeShift}`} />
          <MiniStat
            label="Habilidade"
            value={`${Math.round(emp?.skill ?? worker.competence * 100)}%`}
            tone="text-[#42ba84]"
          />
        </div>

        <div className="flex gap-2">
          {state.isBreak ? (
            <button
              type="button"
              onClick={() => onCallWorkerBack(workerId)}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <BellIcon className="w-4 h-4" />
              <span>Chamar ao posto</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onTalk}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ChatWorkerIcon className="w-4 h-4" />
              <span>Conversar · 6m</span>
            </button>
          )}

          <button
            type="button"
            onClick={onInspectMachine}
            className="min-h-[48px] px-4 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CogIcon className="w-4 h-4" />
            <span>{machine.code}</span>
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- 3. FUNCIONÁRIO (EQUIPE ADICIONAL) ---------- */
const EmployeeSheetBody: React.FC<{
  employeeId: string;
  snapshot: SimulationSnapshot;
  onCallEmployeeBack: (employeeId: string) => void;
  onOpenHR: () => void;
  onClose: () => void;
}> = ({ employeeId, snapshot, onCallEmployeeBack, onOpenHR, onClose }) => {
  const emp = snapshot.management.employees.find((e) => e.id === employeeId);
  if (!emp) return null;
  const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === emp.role);
  const state = formatWorkerBehavior(emp.breakBehavior);

  return (
    <>
      <SheetHeader
        icon={<UserHardhatIcon className="w-5 h-5 text-[#c6a7ed]" />}
        title={emp.name}
        statusText={`${roleDef?.name ?? emp.role} · ${state.label}`}
        statusColor={state.tone}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-3.5 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <MiniStat label="Turno" value={`${emp.shift}`} />
          <MiniStat label="Habilidade" value={`${Math.round(emp.skill)}%`} tone="text-[#42ba84]" />
          <MiniStat label="Conhec." value={`${Math.round(emp.knowledge)}%`} tone="text-[#4ab2d4]" />
        </div>

        <div className="flex gap-2">
          {state.isBreak && (
            <button
              type="button"
              onClick={() => onCallEmployeeBack(emp.id)}
              className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <BellIcon className="w-4 h-4" />
              <span>Chamar ao posto</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenHR}
            className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold cursor-pointer"
          >
            Gerir equipe
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- 4. ESTOQUE DE MATÉRIA-PRIMA ---------- */
const RawStockSheetBody: React.FC<{
  snapshot: SimulationSnapshot;
  onOpenContracts: () => void;
  onOpenLogistics: () => void;
  onClose: () => void;
}> = ({ snapshot, onOpenContracts, onOpenLogistics, onClose }) => {
  const m = snapshot.management;
  const hasWarehouse = m.facilities.some(
    (f) => f.type === 'warehouse' && f.constructionRemainingMin <= 0
  );
  const capacity = hasWarehouse ? 320 : 210;
  const pct = Math.min(100, (m.rawMaterial / capacity) * 100);
  const low = m.rawMaterial <= 35;
  const purchaseContracts = m.contracts.filter(
    (c) => c.kind === 'purchase' && c.status === 'active'
  ).length;

  return (
    <>
      <SheetHeader
        icon={<LayersIcon className="w-5 h-5 text-[#94a3b8]" />}
        title="Matéria-prima"
        statusText={m.rawMaterial <= 0 ? 'Estoque zerado' : low ? 'Nível baixo' : 'Disponível'}
        statusColor={
          m.rawMaterial <= 0
            ? 'text-[#f87171]'
            : low
              ? 'text-[#eba030]'
              : 'text-[#42ba84]'
        }
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-3.5 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-xl font-bold text-[#f3f6fa]">
              {Math.round(m.rawMaterial)}{' '}
              <span className="text-xs font-normal text-[#8d9cb0]">/ {capacity}</span>
            </span>
            <span className="text-xs text-[#9aa8bb]">
              {purchaseContracts} compra(s) ativa(s)
            </span>
          </div>
          <div className="h-2 w-full bg-[#1e2938] rounded-xs overflow-hidden">
            <div
              className={`h-full origin-left ${
                m.rawMaterial <= 0
                  ? 'bg-[#f87171]'
                  : low
                    ? 'bg-[#eba030]'
                    : 'bg-[#4ab2d4]'
              }`}
              style={{ transform: `scaleX(${pct / 100})` }}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onOpenContracts}
            className="flex-1 min-h-[48px] px-4 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold cursor-pointer"
          >
            Comprar insumos
          </button>
          <button
            type="button"
            onClick={onOpenLogistics}
            className="min-h-[48px] px-4 rounded-lg bg-[#1d2838] hover:bg-[#27364c] border border-[#94a3b8]/22 text-[#e6edf5] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <TruckIcon className="w-4 h-4" />
            <span>Frota</span>
          </button>
        </div>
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
  onOpenStructure: () => void;
  onOpenProduction: () => void;
  onClose: () => void;
}> = ({
  facilityId,
  snapshot,
  onResolveFacilityIssue,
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
          const hasCash = m.cash >= def.cost;
          const disabled = !hall || !fitsHere || !hasCash;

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
                  <span>{Math.round(def.qualityRate * 100)}% ok</span>
                  <span>{def.installMinutes}m</span>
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
                {!fitsHere ? 'Não cabe' : money(def.cost)}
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
