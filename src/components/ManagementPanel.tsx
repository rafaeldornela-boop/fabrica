import React, { useEffect, useState } from 'react';
import { formatShiftTime } from '../engine/formatters';
import {
  AUX_MACHINE_CATALOG,
  EQUIPMENT_TECH_PROJECTS,
  getAuxMachineDefinition,
  getMachineModel,
  getModelsForMachine,
  OPERATIONAL_RESEARCH_PROJECTS,
  PRODUCT_RESEARCH_PROJECTS,
} from '../engine/equipmentCatalog';
import {
  findFreePlacementInHalls,
  getAllModularHalls,
  getExpansionCost,
  getHallOccupancyStats,
  getOperationalHalls,
  MAX_EXPANSION_LEVEL,
} from '../engine/factoryLayout';
import {
  estimateContractEtaMin,
  estimateLogisticsRoute,
  estimateSeverance,
  FACILITY_DEFINITIONS,
  LOGISTICS_STOPS,
  PRODUCT_DEFINITIONS,
  STAFF_ROLE_DEFINITIONS,
  TRAINING_COURSES,
} from '../engine/factoryManagement';
import { canPromoteEmployee } from '../engine/employeeEngine';
import { getMaterialLabel, getZoneLabel } from '../engine/logisticsSystem';
import {
  formatCallerCredibilityNote,
  getCallSourceLabel,
  getFaultDisplayName,
  getMaintenanceStageLabel,
  getSparePartDefinition,
  getSpecialToolDefinition,
  sortTicketsByPriority,
  SPARE_PARTS_CATALOG,
  SPECIAL_TOOLS_CATALOG,
} from '../engine/maintenanceSystem';
import {
  AuxMachineType,
  EmployeeRole,
  EquipmentTechId,
  FacilityType,
  InterviewTopic,
  LogisticsStopId,
  MachineId,
  MachineModelId,
  MachineState,
  MaintenanceFallback,
  MaintenancePriority,
  MaintenanceProvider,
  ManagementState,
  ProductId,
  ProductResearchId,
  ResearchProjectId,
  SparePartId,
  SpecialToolId,
  TrainingCourseId,
  WarehouseItemId,
} from '../engine/types';
import {
  getEmployeeBehaviorLabel,
} from '../engine/workers';
import { ManagementTabId } from './ContextualSheet';
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  CogIcon,
  FactoryIcon,
  FileTextIcon,
  GradCapIcon,
  LayersIcon,
  PackageIcon,
  TruckIcon,
  UsersIcon,
  WalletIcon,
  WrenchIcon,
} from './Icons';

interface ManagementPanelProps {
  management: ManagementState;
  machines: Record<MachineId, MachineState>;
  elapsedMin: number;
  initialTab?: ManagementTabId;
  onClose: () => void;
  onExpand: () => void;
  onBuild: (type: FacilityType) => void;
  onResolveFacilityIssue: (facilityId: string) => void;
  onSignContract: (offerId: string) => void;
  onDeclineContract: (offerId: string) => void;
  onToggleStop: (stopId: LogisticsStopId) => void;
  onMoveStop: (index: number, direction: -1 | 1) => void;
  onDispatch: () => void;
  onSetShiftCount: (count: 1 | 2 | 3) => void;
  onHireEmployee: (role: EmployeeRole, shift: 1 | 2 | 3, candidateId: string) => void;
  onDismissEmployee: (employeeId: string, cause: 'without_cause' | 'just_cause') => void;
  onWarnEmployee: (employeeId: string) => void;
  onResolveEmployeeHR: (employeeId: string) => void;
  onChangeProduct: (productId: ProductId) => void;
  onRequestContractExtension: (contractId: string) => void;
  onScheduleNightMaintenance: (
    machineId: MachineId,
    provider: MaintenanceProvider,
    fallback: MaintenanceFallback
  ) => void;
  onInterviewCandidate: (candidateId: string, topic: InterviewTopic) => void;
  onStartTraining: (employeeId: string, courseId: TrainingCourseId) => void;
  onPromoteEmployee: (employeeId: string) => void;
  onPayBonus: () => void;
  onAuthorizeOvertime: () => void;
  onStartResearch: (project: ResearchProjectId) => void;
  onStartProductResearch: (project: ProductResearchId) => void;
  onStartEquipmentTechResearch: (techId: EquipmentTechId) => void;
  onGrantEmployeeRaise: (employeeId: string) => void;
  onInspectEmployee: (employeeId: string) => void;
  onUpgradeMachine: (machineId: MachineId, modelId: MachineModelId) => void;
  onBuyAuxMachine: (
    type: AuxMachineType,
    placement?: { hallId: string; gridX: number; gridY: number }
  ) => void;
  onMaintainAuxMachine: (auxId: string) => void;
  onBuySparePart: (partId: SparePartId) => void;
  onBuyWarehouseSupply: (itemId: WarehouseItemId, packCount?: number) => void;
  onRequestWarehouseInventoryAudit: () => void;
  onOpenWarehouse: () => void;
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
}

const money = (value: number) => `R$ ${Math.round(value).toLocaleString('pt-BR')}`;

const moneyShort = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1).replace('.0', '')}k`;
  return `${sign}${Math.round(abs)}`;
};

export const ManagementPanel: React.FC<ManagementPanelProps> = ({
  management,
  machines,
  elapsedMin,
  initialTab = 'structure',
  onClose,
  onExpand,
  onBuild,
  onResolveFacilityIssue,
  onSignContract,
  onDeclineContract,
  onToggleStop,
  onMoveStop,
  onDispatch,
  onSetShiftCount,
  onHireEmployee,
  onDismissEmployee,
  onWarnEmployee,
  onResolveEmployeeHR,
  onChangeProduct,
  onRequestContractExtension,
  onScheduleNightMaintenance,
  onInterviewCandidate,
  onStartTraining,
  onPromoteEmployee,
  onPayBonus,
  onAuthorizeOvertime,
  onStartResearch,
  onStartProductResearch,
  onStartEquipmentTechResearch,
  onGrantEmployeeRaise,
  onInspectEmployee,
  onUpgradeMachine,
  onBuyAuxMachine,
  onMaintainAuxMachine,
  onBuySparePart,
  onBuyWarehouseSupply,
  onRequestWarehouseInventoryAudit,
  onOpenWarehouse,
  onBuySpecialTool,
  onCreateMaintenanceCall,
  onAssignTicket,
  onReprioritizeTicket,
  onApproveWorkaround,
  onOutsourceTicket,
  onVerifyMechanicService,
}) => {
  const [tab, setTab] = useState<ManagementTabId>(initialTab);
  const [hireRole, setHireRole] = useState<EmployeeRole>('operator');
  const [hireShift, setHireShift] = useState<1 | 2 | 3>(1);
  const [candidateId, setCandidateId] = useState('');
  const [trainingEmployeeId, setTrainingEmployeeId] = useState('EMP-001');
  const [trainingCourse, setTrainingCourse] =
    useState<TrainingCourseId>('machine_operation');
  const [researchProject, setResearchProject] =
    useState<ResearchProjectId>('cycle_optimization');
  const [maintenanceMachine, setMaintenanceMachine] = useState<MachineId>('press');
  const [maintenanceProvider, setMaintenanceProvider] =
    useState<MaintenanceProvider>('internal');
  const [maintenanceFallback, setMaintenanceFallback] =
    useState<MaintenanceFallback>('manual');
  const [callTarget, setCallTarget] = useState<string>('press');
  const [callPriority, setCallPriority] = useState<MaintenancePriority>('corrective');
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);
  const [logTargetFilter, setLogTargetFilter] = useState<string>('all');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const expansionCost = getExpansionCost(management.expansionLevel + 1);
  const allHalls = getAllModularHalls(management.facilities);
  const operationalHalls = getOperationalHalls(management.facilities);
  const hallStats = getHallOccupancyStats(
    operationalHalls,
    management.installedAuxMachines
  );
  const selectedCandidate =
    management.candidates.find(
      (candidate) => candidate.id === (candidateId || management.candidates[0]?.id)
    ) ?? management.candidates[0];
  const activeContracts = management.contracts.filter(
    (contract) => contract.status === 'active'
  );
  const routeEstimate = estimateLogisticsRoute(management);
  const absoluteNow = management.totalElapsedMin + elapsedMin;
  const minutesToShiftEnd = 480 - (elapsedMin % 480);
  const overtimeWindowOpen = minutesToShiftEnd > 0 && minutesToShiftEnd <= 120;
  const hasSpareMachine = management.facilities.some(
    (facility) =>
      facility.type === 'spare_machine' &&
      facility.constructionRemainingMin <= 0 &&
      facility.repairRemainingMin <= 0 &&
      !facility.issue
  );
  const nightWindow = Math.max(0, 3 - management.shiftCount) * 480;
  const requiredDepartmentByRole: Partial<Record<EmployeeRole, FacilityType>> = {
    manager: 'admin_office',
    hr: 'hr_office',
    sales: 'sales_office',
    researcher: 'research_office',
    marketer: 'marketing_office',
    engineer: 'rd_lab',
    trainer: 'training_center',
  };
  const requiredDepartment = requiredDepartmentByRole[hireRole];
  const departmentReady =
    !requiredDepartment ||
    management.facilities.some(
      (facility) =>
        facility.type === requiredDepartment &&
        facility.constructionRemainingMin <= 0 &&
        facility.repairRemainingMin <= 0 &&
        !facility.issue
    );

  const rawCapacity = management.facilities.some(
    (f) => f.type === 'warehouse' && f.constructionRemainingMin <= 0
  )
    ? 320
    : 210;
  const facilityIssuesCount = management.facilities.filter(
    (f) => Boolean(f.issue) && f.repairRemainingMin <= 0
  ).length;
  const contractsBadge = management.offers.length + activeContracts.length;

  const openMaintenanceTickets = sortTicketsByPriority(
    management.maintenanceTickets.filter(
      (t) =>
        t.stage !== 'released' &&
        t.stage !== 'aborted_false_alarm' &&
        !t.fakeCompleted
    )
  );
  const blockedMaintenanceCount = openMaintenanceTickets.filter(
    (t) =>
      t.stage === 'awaiting_parts' ||
      t.stage === 'awaiting_qualification' ||
      t.stage === 'outsourced_pending'
  ).length;
  const recentFakeCandidates = management.maintenanceTickets.filter(
    (t) => t.fakeCompleted && !t.supervisorChecked
  );

  const categories: Array<{
    id: ManagementTabId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeAlert?: boolean;
  }> = [
    {
      id: 'structure',
      label: 'Planta',
      icon: <FactoryIcon className="w-4 h-4" />,
      badge: facilityIssuesCount > 0 ? facilityIssuesCount : undefined,
      badgeAlert: facilityIssuesCount > 0,
    },
    {
      id: 'people',
      label: 'Equipe',
      icon: <UsersIcon className="w-4 h-4" />,
      badge: management.operatorsOnDuty < 3 ? 3 - management.operatorsOnDuty : undefined,
      badgeAlert: management.operatorsOnDuty < 3,
    },
    { id: 'production', label: 'Linha', icon: <CogIcon className="w-4 h-4" /> },
    {
      id: 'maintenance',
      label: 'Manut.',
      icon: <WrenchIcon className="w-4 h-4" />,
      badge: openMaintenanceTickets.length > 0 ? openMaintenanceTickets.length : undefined,
      badgeAlert: blockedMaintenanceCount > 0,
    },
    { id: 'development', label: 'P&D', icon: <GradCapIcon className="w-4 h-4" /> },
    {
      id: 'contracts',
      label: 'Contratos',
      icon: <FileTextIcon className="w-4 h-4" />,
      badge: contractsBadge > 0 ? contractsBadge : undefined,
    },
    {
      id: 'logistics',
      label: 'Frota',
      icon: <TruckIcon className="w-4 h-4" />,
      badge: management.trip.active ? 1 : undefined,
    },
    { id: 'accounting', label: 'Caixa', icon: <WalletIcon className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-[#05080d]/72 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gestão da fábrica"
      data-testid="management-panel"
    >
      <div className="w-full max-w-3xl h-[92vh] sm:h-auto sm:max-h-[88vh] overflow-hidden rounded-t-2xl sm:rounded-xl border-t sm:border border-[#94a3b8]/25 bg-[#111823] shadow-[0_-12px_48px_rgba(0,0,0,0.72)] flex flex-col">
        {/* Cabeçalho compacto + números-chave por ícone */}
        <header className="px-3.5 sm:px-5 pt-2.5 pb-2.5 border-b border-[#94a3b8]/14 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <h2 className="font-[family-name:var(--font-display)] text-lg sm:text-xl font-bold tracking-wide text-[#f3f6fa] leading-none">
                Gestão · Dia {management.companyDay}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums">
                <span className="text-[#f3f6fa] font-bold whitespace-nowrap">
                  R$ {moneyShort(management.cash)}
                </span>
                <span className="flex items-center gap-1 text-[#b7c5d5] whitespace-nowrap">
                  <LayersIcon className="w-3.5 h-3.5 text-[#8d9cb0]" />
                  {Math.round(management.rawMaterial)}/{rawCapacity}
                </span>
                <span className="flex items-center gap-1 text-[#70d4a6] whitespace-nowrap">
                  <PackageIcon className="w-3.5 h-3.5" />
                  {management.finishedGoods}
                </span>
                <span className="text-[#eba030] font-semibold whitespace-nowrap">
                  T{management.activeShift}/{management.shiftCount} · {management.operatorsOnDuty}/3 op.
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono tabular-nums text-xs font-semibold text-[#eba030]">
              {formatShiftTime(elapsedMin)}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-lg bg-[#1c2635] text-[#dbe4ee] hover:bg-[#27364a] flex items-center justify-center cursor-pointer"
              aria-label="Fechar gestão"
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Grade de 8 categorias por ícone (todas visíveis sem scroll horizontal) */}
        <nav
          className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 px-3 sm:px-5 py-2 border-b border-[#94a3b8]/12 bg-[#0e141d] shrink-0"
          aria-label="Áreas de gestão"
        >
          {categories.map((cat) => {
            const active = tab === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-label={cat.label}
                aria-pressed={active}
                onClick={() => setTab(cat.id)}
                className={`relative min-h-[46px] px-1 py-1.5 rounded-lg flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#eba030] text-[#111722] font-bold'
                    : 'bg-[#161f2d] text-[#aebbc9] hover:bg-[#202d40]'
                }`}
              >
                {cat.icon}
                <span className="text-[10px] leading-tight truncate max-w-full">
                  {cat.label}
                </span>
                {cat.badge !== undefined && (
                  <span
                    className={`absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-sm font-mono text-[9px] font-bold flex items-center justify-center ${
                      cat.badgeAlert
                        ? 'bg-[#ef4444] text-white'
                        : active
                          ? 'bg-[#111722] text-[#eba030]'
                          : 'bg-[#2a3b52] text-[#e6edf5]'
                    }`}
                  >
                    {cat.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Conteúdo da categoria selecionada */}
        <div className="flex-1 overflow-y-auto industrial-scroll px-3.5 sm:px-5 py-3.5 space-y-3.5">
          {tab === 'structure' && (
            <>
              <section className="grid grid-cols-4 gap-1.5">
                <Metric
                  label="Galpões"
                  value={`${operationalHalls.length}/${Math.max(1, allHalls.length)}`}
                  tone="text-[#4ab2d4]"
                />
                <Metric
                  label="Setores"
                  value={`${management.facilities.filter((f) => f.constructionRemainingMin <= 0).length}`}
                  tone="text-[#70d4a6]"
                />
                <Metric
                  label="Equipe"
                  value={`${management.employees.filter((e) => e.active).length}`}
                  tone="text-[#e7b45e]"
                />
                <Metric
                  label="Contratos"
                  value={`${management.contracts.filter((c) => c.status === 'active').length}`}
                  tone="text-[#d7e2ee]"
                />
              </section>

              <section className="rounded-lg border border-[#94a3b8]/16 bg-[#182231] p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#eef3f8]">
                      Terreno · Módulo {management.expansionLevel}/{MAX_EXPANSION_LEVEL}
                    </h3>
                    <div className="mt-1 h-1.5 w-36 rounded bg-[#0c121b] overflow-hidden">
                      <div
                        className="h-full bg-[#eba030]"
                        style={{
                          width: `${Math.min(
                            100,
                            ((management.expansionLevel +
                              (management.expansionRemainingMin > 0 ? 0.3 : 0)) /
                              MAX_EXPANSION_LEVEL) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                    {allHalls.length > 0 && (
                      <div className="mt-1 font-mono tabular-nums text-[11px] text-[#4ab2d4]">
                        {operationalHalls.length}/{allHalls.length} galpões ativos ·{' '}
                        {hallStats.freeTiles}/{hallStats.totalTiles} espaços livres
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="expand-factory-btn"
                    onClick={onExpand}
                    disabled={
                      management.expansionLevel >= MAX_EXPANSION_LEVEL ||
                      management.expansionRemainingMin > 0 ||
                      management.cash < expansionCost
                    }
                    className="shrink-0 min-h-[44px] px-3.5 rounded-lg bg-[#26374a] hover:bg-[#344b64] disabled:opacity-35 text-xs font-bold text-white cursor-pointer"
                  >
                    {management.expansionRemainingMin > 0
                      ? `Obra · ${Math.ceil(management.expansionRemainingMin)}m`
                      : management.expansionLevel >= MAX_EXPANSION_LEVEL
                        ? 'Máximo'
                        : `Expandir · ${money(expansionCost)}`}
                  </button>
                </div>
              </section>

              {management.facilities.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                    Instalações ({management.facilities.length})
                  </h3>
                  {management.facilities.map((facility) => (
                    <div
                      key={facility.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#e6edf5] truncate">
                          {facility.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#90a1b5]">
                          {facility.constructionRemainingMin > 0
                            ? `Obra · ${Math.ceil(facility.constructionRemainingMin)}m`
                            : facility.repairRemainingMin > 0
                              ? `Reparo · ${Math.ceil(facility.repairRemainingMin)}m`
                              : facility.issue ||
                                (facility.condition >= 80
                                  ? 'Em ordem'
                                  : facility.condition >= 55
                                    ? 'Uso normal'
                                    : 'Desgastada')}
                        </div>
                      </div>
                      {facility.issue && facility.repairRemainingMin <= 0 && (
                        <button
                          type="button"
                          onClick={() => onResolveFacilityIssue(facility.id)}
                          className="shrink-0 min-h-[44px] px-3 bg-[#eba030] hover:bg-[#f4ae42] text-xs font-bold text-[#111722] rounded-lg flex items-center gap-1.5 cursor-pointer"
                        >
                          <AlertTriangleIcon className="w-3.5 h-3.5" />
                          <span>R$ 300</span>
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              )}

              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0] mb-2">
                  Construir
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FACILITY_DEFINITIONS.map((facility) => {
                    const count = management.facilities.filter(
                      (item) => item.type === facility.type
                    ).length;
                    const isHall = facility.type === 'production_hall';
                    const repeatable =
                      isHall ||
                      facility.type === 'vending' ||
                      facility.type === 'warehouse' ||
                      facility.type === 'loading_dock';
                    const maxCount = isHall ? MAX_EXPANSION_LEVEL : repeatable ? 2 : 1;
                    const limitReached = count >= maxCount;
                    const reqMod = isHall
                      ? Math.min(MAX_EXPANSION_LEVEL, count + 1)
                      : count > 0 && repeatable
                        ? 2
                        : facility.expansionRequired;
                    const effectiveCost = isHall
                      ? facility.cost + count * 1200
                      : facility.cost;
                    const locked = management.expansionLevel < reqMod;
                    const disabled =
                      limitReached || locked || management.cash < effectiveCost;
                    const displayName =
                      isHall && count > 0
                        ? `Galpão produtivo (Ala ${count + 2})`
                        : facility.name;

                    return (
                      <article
                        key={facility.type}
                        className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-[13px] font-semibold text-[#e9eff6] truncate">
                              {displayName}
                            </h4>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#91a2b5] line-clamp-2">
                              {facility.description}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums text-[11px] text-[#8092a8]">
                            {locked
                              ? `Módulo ${reqMod}`
                              : `${facility.buildMinutes}m · ${money(effectiveCost)}`}
                          </span>
                          <button
                            type="button"
                            data-testid={`build-${facility.type}`}
                            disabled={disabled}
                            onClick={() => onBuild(facility.type)}
                            className="min-h-[44px] px-3.5 rounded-lg bg-[#26374a] hover:bg-[#344b64] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                          >
                            {limitReached
                              ? 'Pronto'
                              : locked
                                ? 'Bloq.'
                                : isHall && count > 0
                                  ? `+ Ala ${count + 2}`
                                  : count > 0
                                    ? '+ 2º'
                                    : 'Construir'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {tab === 'people' && (
            <>
              <section className="rounded-lg border border-[#94a3b8]/16 bg-[#182231] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#eef3f8]">
                    Turnos · {management.operatorsOnDuty}/3 op. ativos
                  </h3>
                  <span className="font-mono text-xs text-[#e7b45e]">
                    Turno {management.activeShift}/{management.shiftCount}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 3] as const).map((count) => (
                    <button
                      key={count}
                      type="button"
                      disabled={
                        count < management.activeShift ||
                        management.employees.some((e) => e.active && e.shift > count)
                      }
                      onClick={() => onSetShiftCount(count)}
                      className={`min-h-[44px] rounded-lg border text-xs font-bold disabled:opacity-25 cursor-pointer ${
                        management.shiftCount === count
                          ? 'border-[#eba030] bg-[#3b3021] text-[#f4c878]'
                          : 'border-[#94a3b8]/18 bg-[#151f2d] text-[#b5c3d2]'
                      }`}
                    >
                      {count}T · {count * 8}h
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onPayBonus}
                    disabled={
                      management.cash <
                      management.employees.filter(
                        (e) => e.active && e.shift === management.activeShift
                      ).length *
                        65
                    }
                    className="min-h-[44px] px-2 rounded-lg bg-[#3b3021] border border-[#eba030]/35 text-xs font-bold text-[#f1c576] disabled:opacity-30 cursor-pointer"
                  >
                    Bônus ·{' '}
                    {money(
                      management.employees.filter(
                        (e) => e.active && e.shift === management.activeShift
                      ).length * 65
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onAuthorizeOvertime}
                    disabled={
                      management.overtimeUntilMin > absoluteNow ||
                      management.cash < 1 ||
                      !overtimeWindowOpen
                    }
                    className="min-h-[44px] px-2 rounded-lg bg-[#302b42] border border-[#aa95d5]/35 text-xs font-bold text-[#cab8ef] disabled:opacity-30 cursor-pointer"
                  >
                    {management.overtimeUntilMin > absoluteNow
                      ? `Extra · ${Math.ceil(management.overtimeUntilMin - absoluteNow)}m`
                      : overtimeWindowOpen
                        ? '+2h extras'
                        : 'Extra (últ. 2h)'}
                  </button>
                </div>
              </section>

              <section className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2.5">
                <h3 className="text-sm font-semibold text-[#eef3f8]">Contratar</h3>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-2">
                  <select
                    value={hireRole}
                    onChange={(event) => setHireRole(event.target.value as EmployeeRole)}
                    className="min-h-[44px] min-w-0 rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                  >
                    {STAFF_ROLE_DEFINITIONS.map((role) => (
                      <option key={role.role} value={role.role}>
                        {role.name} · {money(role.salaryPerShift)}/T
                      </option>
                    ))}
                  </select>
                  <select
                    value={hireShift}
                    onChange={(event) =>
                      setHireShift(Number(event.target.value) as 1 | 2 | 3)
                    }
                    className="min-h-[44px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                  >
                    {([1, 2, 3] as const)
                      .slice(0, management.shiftCount)
                      .map((shift) => (
                        <option key={shift} value={shift}>
                          Turno {shift}
                        </option>
                      ))}
                  </select>
                </div>

                <select
                  value={selectedCandidate?.id ?? ''}
                  onChange={(event) => setCandidateId(event.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                >
                  {management.candidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.name} · {candidate.experienceYears.toFixed(1)}a
                    </option>
                  ))}
                </select>

                {selectedCandidate && (
                  <div className="rounded-lg bg-[#101722] p-2.5 space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(
                        ['experience', 'problem_solving', 'teamwork', 'pressure'] as InterviewTopic[]
                      ).map((topic) => (
                        <button
                          key={topic}
                          type="button"
                          onClick={() => onInterviewCandidate(selectedCandidate.id, topic)}
                          disabled={selectedCandidate.interviewed.includes(topic)}
                          className="min-h-[40px] px-2 rounded-md bg-[#26374a] text-[11px] font-semibold text-[#cfe0f0] disabled:opacity-35 cursor-pointer"
                        >
                          {topic === 'experience'
                            ? 'Exp. · 4m'
                            : topic === 'problem_solving'
                              ? 'Probl. · 4m'
                              : topic === 'teamwork'
                                ? 'Equipe · 4m'
                                : 'Pressão · 4m'}
                        </button>
                      ))}
                    </div>
                    {selectedCandidate.interviewed.map((topic) => (
                      <p key={topic} className="text-[11px] leading-snug text-[#9fb0c3]">
                        {selectedCandidate.revealed[topic]}
                      </p>
                    ))}
                  </div>
                )}

                {!departmentReady && (
                  <p className="text-xs text-[#e7b45e]">
                    Exige o departamento correspondente pronto na aba Planta.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() =>
                    selectedCandidate &&
                    onHireEmployee(hireRole, hireShift, selectedCandidate.id)
                  }
                  disabled={
                    !selectedCandidate ||
                    !departmentReady ||
                    management.cash <
                      Math.ceil(
                        (STAFF_ROLE_DEFINITIONS.find((role) => role.role === hireRole)
                          ?.salaryPerShift ?? 0) * 0.35
                      )
                  }
                  className="w-full min-h-[46px] rounded-lg bg-[#2d604d] hover:bg-[#37755d] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                >
                  {departmentReady
                    ? `Contratar ${selectedCandidate?.name ?? ''} · T${hireShift}`
                    : 'Departamento indisponível'}
                </button>
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                  Equipe ativa ({management.employees.filter((e) => e.active).length})
                </h3>
                {management.employees
                  .filter((employee) => employee.active)
                  .map((employee) => {
                    const role = STAFF_ROLE_DEFINITIONS.find(
                      (item) => item.role === employee.role
                    );
                    const severance = estimateSeverance(employee);
                    const recentWarnings = (employee.warnings ?? []).filter(
                      (time) => absoluteNow - time <= 10080
                    ).length;
                    const canResolveHr =
                      management.facilities.some(
                        (f) =>
                          f.type === 'hr_office' &&
                          f.constructionRemainingMin <= 0 &&
                          f.repairRemainingMin <= 0 &&
                          !f.issue
                      ) &&
                      management.employees.some(
                        (p) =>
                          p.active &&
                          p.shift === management.activeShift &&
                          p.role === 'hr'
                      );

                    const stationLabel =
                      employee.assignedMachineId === 'press'
                        ? 'P-01'
                        : employee.assignedMachineId === 'assembly'
                          ? 'M-02'
                          : employee.assignedMachineId === 'packaging'
                            ? 'E-03'
                            : 'Sem posto';

                    return (
                      <article
                        key={employee.id}
                        className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-[#e6edf5] truncate">
                                {employee.name}
                              </span>
                              {employee.role === 'operator' && (
                                <span className="px-1.5 py-0.5 rounded bg-[#1a2938] font-mono text-[10px] font-bold text-[#4ab2d4] shrink-0">
                                  {stationLabel}
                                </span>
                              )}
                              {employee.onDayOff && (
                                <span className="px-1.5 py-0.5 rounded bg-[#272015] text-[10px] font-semibold text-[#eba030] shrink-0">
                                  Folga
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#9aabbe]">
                              {role?.name} · T{employee.shift} · Nv.{employee.promotionLevel + 1}
                              {employee.hiredRole && employee.hiredRole !== employee.role
                                ? ` (contr. ${STAFF_ROLE_DEFINITIONS.find((r) => r.role === employee.hiredRole)?.name ?? employee.hiredRole})`
                                : ''}
                              {employee.certifications.length > 0
                                ? ` · ${employee.certifications.join(', ')}`
                                : ''}
                            </div>
                            <div className="text-[10px] text-[#8294a9]">
                              {getEmployeeBehaviorLabel(employee.breakBehavior, employee.onDayOff)}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-xs font-bold text-[#e7b45e]">
                              {money(employee.salaryPerShift)}
                            </div>
                            <div className="text-[10px] text-[#8294a9]">
                              {employee.experienceYears.toFixed(1)}a exp. · Adv {recentWarnings}/3
                            </div>
                          </div>
                        </div>

                        {employee.lastDialogue && (
                          <p className="rounded-md bg-[#101722] px-2.5 py-1.5 text-[11px] italic text-[#cfd9e5]">
                            {employee.lastDialogue}
                          </p>
                        )}

                        {employee.pendingRequest && (
                          <div className="flex items-center justify-between gap-2 rounded-md bg-[#272015] border border-[#eba030]/40 px-2.5 py-1.5">
                            <span className="text-[11px] font-semibold text-[#fde68a]">
                              {employee.pendingRequest === 'raise'
                                ? 'Solicitou reajuste salarial'
                                : 'Solicitou folga'}
                            </span>
                            {employee.pendingRequest === 'raise' && (
                              <button
                                type="button"
                                onClick={() => onGrantEmployeeRaise(employee.id)}
                                className="min-h-[34px] px-2.5 rounded-md bg-[#42ba84] text-[#0c151c] text-[11px] font-bold cursor-pointer"
                              >
                                Conceder reajuste
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            data-testid={`inspect-employee-${employee.id}`}
                            onClick={() => onInspectEmployee(employee.id)}
                            className="min-h-[40px] px-3 rounded-lg bg-[#223247] hover:bg-[#2c405a] text-[#e6edf5] text-xs font-bold cursor-pointer"
                          >
                            Abrir ficha
                          </button>
                          {canPromoteEmployee(employee) && (
                              <button
                                type="button"
                                onClick={() => onPromoteEmployee(employee.id)}
                                className="min-h-[40px] px-3 rounded-lg bg-[#31455a] text-xs font-semibold text-[#d7e7f5] cursor-pointer"
                              >
                                Promover
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => onWarnEmployee(employee.id)}
                            className="min-h-[40px] px-3 rounded-lg bg-[#4a3b27] text-xs font-semibold text-[#f1cb82] cursor-pointer"
                          >
                            Advertir
                          </button>
                          <button
                            type="button"
                            disabled={recentWarnings < 3}
                            onClick={() => onDismissEmployee(employee.id, 'just_cause')}
                            className="min-h-[40px] px-3 rounded-lg border border-[#a85f55]/45 text-xs font-semibold text-[#f09a8d] disabled:opacity-25 cursor-pointer"
                          >
                            Justa causa
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onDismissEmployee(employee.id, 'without_cause')
                            }
                            className="min-h-[40px] px-3 rounded-lg border border-[#a85f55]/45 text-xs font-semibold text-[#f09a8d] hover:bg-[#4a2828] cursor-pointer"
                          >
                            Demitir · {money(severance)}
                          </button>
                        </div>

                        {employee.hrCaseOpen && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#302b42] p-2">
                            <span className="text-xs text-[#d9c9f3]">Caso no RH</span>
                            <button
                              type="button"
                              disabled={!canResolveHr}
                              onClick={() => onResolveEmployeeHR(employee.id)}
                              className="min-h-[40px] rounded-lg bg-[#66508a] px-3 text-xs font-semibold text-white disabled:opacity-30 cursor-pointer"
                            >
                              Resolver · R$ 120
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
              </section>
            </>
          )}

          {tab === 'production' && (() => {
            const unlockedProducts = PRODUCT_DEFINITIONS.filter((p) =>
              management.unlockedProducts.includes(p.id)
            );
            const lockedProducts = PRODUCT_DEFINITIONS.filter(
              (p) => !management.unlockedProducts.includes(p.id)
            );
            const hasProductionHall = operationalHalls.length > 0;

            return (
              <>
                <section className="rounded-lg border border-[#94a3b8]/14 bg-[#182231] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#eef3f8]">Produto na linha</h3>
                    <span className="font-mono text-[11px] text-[#70d4a6]">
                      {unlockedProducts.length}/{PRODUCT_DEFINITIONS.length} liberados
                    </span>
                  </div>
                  <select
                    value={management.currentProduct}
                    onChange={(event) => onChangeProduct(event.target.value as ProductId)}
                    disabled={management.productionSetupRemainingMin > 0}
                    className="min-h-[44px] w-full rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                  >
                    {unlockedProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} · {money(product.unitPrice)}/un.
                      </option>
                    ))}
                  </select>
                  {PRODUCT_DEFINITIONS.filter((p) => p.id === management.currentProduct).map(
                    (product) => (
                      <div
                        key={product.id}
                        className="grid grid-cols-3 gap-1.5 font-mono tabular-nums"
                      >
                        <MiniTag label="MP/un." value={product.materialPerUnit.toFixed(2)} />
                        <MiniTag label="Ciclo base" value={`${(3.5 * product.cycleMultiplier).toFixed(1)}m`} />
                        <MiniTag label="Venda" value={money(product.unitPrice)} />
                      </div>
                    )
                  )}
                  {management.productionSetupRemainingMin > 0 && (
                    <div className="text-xs font-mono text-[#e7b45e]">
                      Setup em andamento · {Math.ceil(management.productionSetupRemainingMin)}m
                    </div>
                  )}
                  {lockedProducts.length > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-[#111926] border border-[#94a3b8]/14 px-2.5 py-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[#c6a7ed] truncate">
                          +{lockedProducts.length} produto(s) via P&D
                        </div>
                        <div className="text-[10px] text-[#8d9cb0] truncate">
                          {lockedProducts.map((p) => p.name).join(' · ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('development')}
                        className="shrink-0 min-h-[36px] px-2.5 rounded-md bg-[#3f3455] hover:bg-[#4e416a] text-[11px] font-bold text-[#e8defa] cursor-pointer"
                      >
                        Abrir P&D
                      </button>
                    </div>
                  )}
                </section>

                <section className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {unlockedProducts.map((product) => (
                    <Metric
                      key={product.id}
                      label={product.name}
                      value={`${management.finishedGoodsByProduct[product.id] ?? 0} un.`}
                      tone="text-[#70d4a6]"
                    />
                  ))}
                </section>

                {/* Resumo factual de Qualidade e Lotes (sem % nem painel mágico) */}
                <section
                  data-testid="management-qa-summary"
                  className="rounded-lg border border-[#34d399]/25 bg-[#13202a] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#70d4a6]">
                      Qualidade e lotes (registros observados)
                    </h3>
                    <span className="font-mono text-[10px] text-[#9aa8bb]">
                      {management.qaInspections?.length ?? 0} inspeção(ões)
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums">
                    <MiniTag label="Defeitos retidos" value={`${management.defectsCaught}`} />
                    <MiniTag
                      label="Quarentena"
                      value={`${management.qaMetrics?.quarantinedBoxes ?? 0} cx`}
                    />
                    <MiniTag
                      label="Retrabalho"
                      value={`${management.qaMetrics?.reworkedBoxes ?? 0} cx`}
                    />
                    <MiniTag
                      label="Descarte QA"
                      value={`${management.qaMetrics?.scrappedByQA ?? 0} cx`}
                    />
                    <MiniTag
                      label="Reclamações"
                      value={`${management.qaMetrics?.customerComplaints ?? 0}`}
                    />
                    <MiniTag
                      label="Devoluções"
                      value={`${management.qaMetrics?.customerReturnsBoxes ?? 0} cx`}
                    />
                  </div>
                </section>

                {/* Catálogo de Substituição / Melhoria da Linha Principal */}
                <section className="space-y-2" data-testid="equipment-upgrade-catalog">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                      Catálogo · Substituir Linha
                    </h3>
                    <span className="font-mono text-[10px] text-[#8d9cb0] whitespace-nowrap shrink-0">
                      P-01 · M-02 · E-03
                    </span>
                  </div>
                  <div className="space-y-2">
                    {(['press', 'assembly', 'packaging'] as const).map((machineId) => {
                      const machine = machines[machineId];
                      const currentModel = getMachineModel(machine.modelId);
                      const upgrades = getModelsForMachine(machineId).filter(
                        (m) => m.tier > currentModel.tier
                      );
                      const nextModel = upgrades[0];
                      const isBusy =
                        machine.installRemainingMin > 0 ||
                        machine.status === 'MAINTENANCE' ||
                        machine.status === 'ADJUSTING';

                      return (
                        <article
                          key={machineId}
                          className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#eef3f8] truncate">
                                {machine.name} ·{' '}
                                <span className="text-[#eba030]">{currentModel.shortName}</span>
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-[#8d9cb0]">
                                Nv.{machine.modelTier}/3 · {currentModel.code}
                                {machine.powerCostPerShift > 0
                                  ? ` · ${money(machine.powerCostPerShift)}/T`
                                  : ''}
                              </div>
                            </div>
                            {machine.installRemainingMin > 0 && (
                              <span className="font-mono text-xs font-bold text-[#eba030]">
                                Inst. {Math.ceil(machine.installRemainingMin)}m
                              </span>
                            )}
                          </div>

                          {nextModel ? (() => {
                            const techOk =
                              !nextModel.requiresResearch ||
                              management.completedTechResearch.includes(nextModel.requiresResearch);
                            return (
                            <div className="rounded-md bg-[#101722] border border-[#94a3b8]/14 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#e6edf5] truncate">
                                  {nextModel.name}
                                </div>
                                <p className="mt-0.5 text-[11px] leading-snug text-[#9fb0c3]">
                                  {nextModel.description}
                                </p>
                                <div className="mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono tabular-nums text-[10px] text-[#70d4a6]">
                                  <span>{money(nextModel.powerCostPerShift)}/T</span>
                                  <span>{nextModel.installMinutes}m</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                data-testid={`upgrade-${nextModel.id}`}
                                disabled={
                                  isBusy ||
                                  !techOk ||
                                  management.expansionLevel < nextModel.expansionRequired ||
                                  management.cash < nextModel.cost
                                }
                                onClick={() => onUpgradeMachine(machineId, nextModel.id)}
                                className="shrink-0 min-h-[44px] px-3.5 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-30 text-xs font-bold text-[#111722] cursor-pointer"
                              >
                                {!techOk
                                  ? 'Req. P&D'
                                  : management.expansionLevel < nextModel.expansionRequired
                                    ? `Módulo ${nextModel.expansionRequired}`
                                    : isBusy
                                      ? 'Em serviço'
                                      : `Comprar · ${money(nextModel.cost)}`}
                              </button>
                            </div>
                            );
                          })() : (
                            <div className="text-[11px] font-semibold text-[#70d4a6]">
                              Modelo máximo instalado nesta estação.
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>

                {/* Novas Máquinas Paralelas nos Galpões Produtivos */}
                <section className="space-y-2" data-testid="aux-machine-catalog">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                      Novas Máquinas · Galpões Produtivos
                    </h3>
                    <span className="font-mono tabular-nums text-[11px] text-[#4ab2d4]">
                      {hallStats.freeTiles}/{hallStats.totalTiles} espaços livres
                      {management.paintCoatedUnitsToday > 0
                        ? ` · ${management.paintCoatedUnitsToday} pintadas`
                        : ''}
                    </span>
                  </div>

                  {!hasProductionHall ? (
                    <div className="rounded-lg border border-[#eba030]/30 bg-[#1e1b14] p-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs text-[#f3d18d]">
                        Expanda o terreno e construa um Galpão Produtivo na aba Planta para
                        liberar espaços reais de instalação.
                      </span>
                      <button
                        type="button"
                        onClick={() => setTab('structure')}
                        className="shrink-0 min-h-[40px] px-3 rounded-lg bg-[#26374a] hover:bg-[#344b64] text-xs font-bold text-white cursor-pointer"
                      >
                        Planta
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#94a3b8]/14 bg-[#111926] px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] text-[#9fb0c3]">
                      <span>
                        {operationalHalls.length} galpão(ões) pronto(s) · toque em um espaço
                        no mapa ou instale abaixo.
                      </span>
                      <span className="font-mono text-[#70d4a6] shrink-0">
                        {management.installedAuxMachines.length} inst.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {AUX_MACHINE_CATALOG.map((def) => {
                      const ownedCount = management.installedAuxMachines.filter(
                        (m) => m.type === def.type
                      ).length;
                      const lockedByExp = management.expansionLevel < def.expansionRequired;
                      const techOk =
                        !def.requiresResearch ||
                        management.completedTechResearch.includes(def.requiresResearch);
                      const certOk =
                        !def.requiresCertification ||
                        management.employees.some(
                          (e) =>
                            e.active &&
                            !e.onDayOff &&
                            e.certifications.includes(def.requiresCertification!)
                        );
                      const canFit =
                        hasProductionHall &&
                        findFreePlacementInHalls(
                          operationalHalls,
                          management.installedAuxMachines,
                          def.footprintW,
                          def.footprintH
                        ) !== null;
                      const disabled =
                        lockedByExp ||
                        !techOk ||
                        !certOk ||
                        !hasProductionHall ||
                        !canFit ||
                        management.cash < def.cost;

                      return (
                        <article
                          key={def.type}
                          className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 flex flex-col justify-between gap-2.5"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="text-[13px] font-semibold text-[#e9eff6]">
                                {def.name}
                              </h4>
                              <span className="px-1.5 py-0.5 rounded bg-[#1d2b3e] font-mono text-[10px] font-bold text-[#4ab2d4] whitespace-nowrap shrink-0">
                                {def.footprintLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#91a2b5]">
                              {def.description}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-x-2.5 font-mono tabular-nums text-[10px] text-[#9fb0c3]">
                              <span className="text-[#70d4a6]">
                                {def.cycleDurationMin.toFixed(1)}m/un.
                              </span>
                              <span>{money(def.powerCostPerShift)}/T</span>
                              {def.paintFinishValueBonus ? (
                                <span className="text-[#f472b6]">
                                  +{money(def.paintFinishValueBonus)}/un.
                                </span>
                              ) : null}
                              {ownedCount > 0 && (
                                <span className="text-[#e7b45e]">{ownedCount} ativa(s)</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono tabular-nums text-[11px] text-[#8092a8]">
                              {lockedByExp
                                ? `Módulo ${def.expansionRequired}`
                                : !techOk
                                  ? 'Requer P&D'
                                  : !certOk
                                    ? `Curso: ${def.requiresCertification}`
                                    : `${def.installMinutes}m · ${money(def.cost)}`}
                            </span>
                            <button
                              type="button"
                              data-testid={`buy-${def.type}`}
                              disabled={disabled}
                              onClick={() => onBuyAuxMachine(def.type)}
                              className="min-h-[44px] px-3.5 rounded-lg bg-[#2d604d] hover:bg-[#37755d] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                            >
                              {lockedByExp || !techOk || !certOk
                                ? 'Bloq.'
                                : !hasProductionHall
                                  ? 'Sem galpão'
                                  : !canFit
                                    ? 'Sem espaço'
                                    : 'Instalar'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                    Previsão de vendas
                  </h3>
                  {activeContracts.filter((c) => c.kind === 'sale').length === 0 ? (
                    <p className="text-xs text-[#8192a6]">Nenhum contrato de venda ativo.</p>
                  ) : (
                    activeContracts
                      .filter((c) => c.kind === 'sale')
                      .map((contract) => {
                        const eta = estimateContractEtaMin(management, contract);
                        const remaining = Math.max(0, contract.deadlineMin - absoluteNow);
                        const hasRoute = management.route.includes(contract.routeStop);
                        return (
                          <div
                            key={contract.id}
                            className="border-b border-[#94a3b8]/10 pb-2 last:border-0 last:pb-0"
                          >
                            <div className="flex justify-between text-xs text-[#e7edf5] font-mono tabular-nums">
                              <strong className="font-sans">{contract.partner}</strong>
                              <span>
                                {contract.deliveredUnits}/{contract.units}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#94a6ba]">
                              {!hasRoute
                                ? 'Sem rota configurada'
                                : eta <= remaining
                                  ? `No prazo · ETA ${eta}m`
                                  : `Risco de atraso · +${Math.ceil(eta - remaining)}m`}
                            </div>
                          </div>
                        );
                      })
                  )}
                </section>
              </>
            );
          })()}

          {tab === 'maintenance' && (() => {
            const activeShiftMechanics = management.employees.filter(
              (emp) =>
                emp.active &&
                emp.shift === management.activeShift &&
                emp.role === 'mechanic'
            );
            const allMechanics = management.employees.filter(
              (emp) => emp.active && emp.role === 'mechanic'
            );
            const activeSupervisor = management.employees.find(
              (emp) =>
                emp.active &&
                emp.shift === management.activeShift &&
                emp.role === 'supervisor'
            );
            const filteredLogs = [...management.maintenanceLogs]
              .reverse()
              .filter((log) =>
                logTargetFilter === 'all' ? true : log.targetCode === logTargetFilter
              );
            const logTargets = Array.from(
              new Set(management.maintenanceLogs.map((l) => l.targetCode))
            );

            return (
              <>
                {/* 1. CENTRAL DE CHAMADOS E FILA DE PRIORIDADE */}
                <section
                  data-testid="maintenance-calls-queue"
                  className="rounded-lg border border-[#4ab2d4]/28 bg-[#16202f] p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#eef3f8]">
                        Central de Chamados
                      </h3>
                      <p className="text-[11px] text-[#94a6ba]">
                        Emergências têm prioridade e interrompem preventivas em andamento.
                      </p>
                    </div>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#0e1622] text-[#4ab2d4]">
                      {openMaintenanceTickets.length} abertos
                    </span>
                  </div>

                  {/* Abrir novo chamado manual */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      aria-label="Equipamento do chamado"
                      value={callTarget}
                      onChange={(e) => setCallTarget(e.target.value)}
                      className="min-h-[42px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-2.5 text-xs text-[#e6edf5]"
                    >
                      <option value="press">Prensa P-01</option>
                      <option value="assembly">Montagem M-02</option>
                      <option value="packaging">Embalagem E-03</option>
                      {management.installedAuxMachines.map((aux) => (
                        <option key={aux.id} value={aux.id}>
                          {aux.code} · {getAuxMachineDefinition(aux.type).shortName}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Prioridade do chamado"
                      value={callPriority}
                      onChange={(e) =>
                        setCallPriority(e.target.value as MaintenancePriority)
                      }
                      className="min-h-[42px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-2.5 text-xs text-[#e6edf5]"
                    >
                      <option value="emergency">Emergência (alta)</option>
                      <option value="corrective">Corretiva (normal)</option>
                      <option value="preventive">Preventiva (baixa)</option>
                    </select>
                    <button
                      type="button"
                      data-testid="create-maintenance-call-btn"
                      onClick={() => {
                        if (
                          callTarget === 'press' ||
                          callTarget === 'assembly' ||
                          callTarget === 'packaging'
                        ) {
                          onCreateMaintenanceCall({
                            machineId: callTarget,
                            priority: callPriority,
                            stopMachine: callPriority === 'emergency',
                          });
                        } else {
                          onCreateMaintenanceCall({
                            auxMachineId: callTarget,
                            priority: callPriority,
                            stopMachine: callPriority === 'emergency',
                          });
                        }
                      }}
                      className="min-h-[42px] px-3 rounded-lg bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold cursor-pointer"
                    >
                      Abrir chamado
                    </button>
                  </div>

                  {verifyFeedback && (
                    <div
                      data-testid="maintenance-verify-feedback"
                      className="rounded-md border border-[#eba030]/45 bg-[#241c12] px-3 py-2 text-xs text-[#fde68a]"
                    >
                      {verifyFeedback}
                    </div>
                  )}

                  {openMaintenanceTickets.length === 0 ? (
                    <div className="rounded-md bg-[#101722] px-3 py-2.5 text-xs text-[#8fa1b5]">
                      Nenhum chamado aberto na fila neste turno.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {openMaintenanceTickets.map((ticket) => {
                        const assignedEmp = ticket.assignedMechanicId
                          ? management.employees.find(
                              (e) => e.id === ticket.assignedMechanicId
                            )
                          : undefined;
                        const cKey =
                          ticket.callerEmployeeId ??
                          `${ticket.source}:${ticket.callerName}`;
                        const credRecord = management.callerCredibility[cKey];
                        const credNote = credRecord
                          ? formatCallerCredibilityNote(credRecord)
                          : null;

                        return (
                          <article
                            key={ticket.id}
                            data-testid={`queue-ticket-${ticket.id}`}
                            className="rounded-lg border border-[#94a3b8]/16 bg-[#101722] p-2.5 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1b2738] text-[#4ab2d4]">
                                    {ticket.id}
                                  </span>
                                  <strong className="text-xs text-[#f3f6fa]">
                                    {ticket.targetCode} · {ticket.targetName}
                                  </strong>
                                  <span className="text-[11px] text-[#9fb0c3]">
                                    ({getMaintenanceStageLabel(ticket.stage)})
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#cfd9e5]">
                                  {ticket.visibleAction}
                                </div>
                                <div className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-[#8fa1b5]">
                                  <span>
                                    Origem: {getCallSourceLabel(ticket.source)} ({ticket.callerName})
                                  </span>
                                  {credNote && <span>· {credNote}</span>}
                                  {ticket.diagnosedFault && ticket.diagnosedFault !== 'false_alarm' && (
                                    <span className="text-[#e7b45e]">
                                      · Diagnóstico: {getFaultDisplayName(ticket.diagnosedFault)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <select
                                aria-label={`Prioridade do chamado ${ticket.id}`}
                                value={ticket.priority}
                                onChange={(e) =>
                                  onReprioritizeTicket(
                                    ticket.id,
                                    e.target.value as MaintenancePriority
                                  )
                                }
                                className="shrink-0 min-h-[34px] rounded border border-[#94a3b8]/22 bg-[#16202f] px-2 text-[11px] font-semibold text-[#e6edf5]"
                              >
                                <option value="emergency">Emergência</option>
                                <option value="corrective">Corretiva</option>
                                <option value="preventive">Preventiva</option>
                              </select>
                            </div>

                            {ticket.requiredParts.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 text-[10px]">
                                {ticket.requiredParts.map((req) => {
                                  const def = getSparePartDefinition(req.partId);
                                  const qty = management.spareParts[req.partId] ?? 0;
                                  const lacks = qty < req.qty;
                                  return (
                                    <span
                                      key={req.partId}
                                      className={`px-1.5 py-0.5 rounded border font-mono ${
                                        lacks
                                          ? 'bg-[#381d1d] border-[#ef4444]/40 text-[#fca5a5]'
                                          : 'bg-[#16202f] border-[#94a3b8]/18 text-[#cbd5e1]'
                                      }`}
                                    >
                                      {def.shortName} ×{req.qty} (estq: {qty})
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              <select
                                aria-label={`Atribuir mecânico ao chamado ${ticket.id}`}
                                value={ticket.assignedMechanicId ?? ''}
                                onChange={(e) =>
                                  onAssignTicket(ticket.id, e.target.value || null)
                                }
                                className="min-h-[38px] rounded border border-[#94a3b8]/20 bg-[#16202f] px-2 text-[11px] text-[#e6edf5]"
                              >
                                <option value="">Fila automática</option>
                                {activeShiftMechanics.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name} ({m.mechanicActionLabel || 'Livre'})
                                  </option>
                                ))}
                              </select>

                              <div className="flex flex-wrap gap-1.5">
                                {ticket.stage === 'awaiting_parts' &&
                                  ticket.requiredParts
                                    .filter(
                                      (r) =>
                                        (management.spareParts[r.partId] ?? 0) < r.qty
                                    )
                                    .map((r) => {
                                      const def = getSparePartDefinition(r.partId);
                                      return (
                                        <button
                                          key={r.partId}
                                          type="button"
                                          disabled={management.cash < def.unitCost}
                                          onClick={() => onBuySparePart(r.partId)}
                                          className="min-h-[38px] px-2.5 rounded bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-35 text-[#111722] text-[11px] font-bold cursor-pointer"
                                        >
                                          +{def.shortName} ({money(def.unitCost)})
                                        </button>
                                      );
                                    })}

                                {ticket.stage === 'awaiting_parts' &&
                                  ticket.workaroundAvailable && (
                                    <button
                                      type="button"
                                      onClick={() => onApproveWorkaround(ticket.id)}
                                      className="min-h-[38px] px-2.5 rounded bg-[#233247] hover:bg-[#2d405b] text-[#fde68a] text-[11px] font-semibold cursor-pointer"
                                    >
                                      Medida provisória
                                    </button>
                                  )}

                                {ticket.stage === 'awaiting_qualification' &&
                                  ticket.requiredToolId &&
                                  !management.ownedSpecialTools.includes(
                                    ticket.requiredToolId
                                  ) && (() => {
                                    const tool = getSpecialToolDefinition(
                                      ticket.requiredToolId
                                    );
                                    return (
                                      <button
                                        type="button"
                                        disabled={management.cash < tool.cost}
                                        onClick={() => onBuySpecialTool(tool.id)}
                                        className="min-h-[38px] px-2.5 rounded bg-[#4ab2d4] hover:bg-[#66c2e0] disabled:opacity-35 text-[#0c151c] text-[11px] font-bold cursor-pointer"
                                      >
                                        {tool.name} ({money(tool.cost)})
                                      </button>
                                    );
                                  })()}

                                {ticket.stage !== 'outsourced_pending' && (
                                  <button
                                    type="button"
                                    disabled={management.cash < 560}
                                    onClick={() => onOutsourceTicket(ticket.id)}
                                    className="min-h-[38px] px-2.5 rounded border border-[#94a3b8]/22 bg-[#1a2433] hover:bg-[#253349] disabled:opacity-35 text-[#cbd5e1] text-[11px] font-semibold cursor-pointer"
                                  >
                                    Terceirizada
                                  </button>
                                )}

                                {assignedEmp && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const res = onVerifyMechanicService(ticket.id);
                                      setVerifyFeedback(res.message);
                                    }}
                                    className="min-h-[38px] px-2.5 rounded bg-[#253245] hover:bg-[#31425b] text-[#e6edf5] text-[11px] font-semibold cursor-pointer"
                                  >
                                    Conferir
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {recentFakeCandidates.length > 0 && (
                    <div className="rounded-md border border-[#eba030]/30 bg-[#1d1812] p-2.5 space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#fde68a]">
                        Serviços encerrados recentes aguardando conferência
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recentFakeCandidates.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              const res = onVerifyMechanicService(t.id);
                              setVerifyFeedback(res.message);
                            }}
                            className="min-h-[36px] px-2.5 rounded bg-[#3b3021] hover:bg-[#4e3f2b] text-[#fde68a] text-[11px] font-semibold cursor-pointer"
                          >
                            Conferir {t.id} ({t.targetCode})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* 2. EQUIPE TÉCNICA & FERRAMENTAS ESPECIAIS */}
                <section className="rounded-lg border border-[#94a3b8]/14 bg-[#182231] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#eef3f8]">
                      Equipe Técnica e Ferramentas
                    </h3>
                    <span className="font-mono text-[11px] text-[#70d4a6]">
                      {activeShiftMechanics.length} no turno ·{' '}
                      {activeSupervisor ? `Sup.: ${activeSupervisor.name}` : 'Sem supervisor'}
                    </span>
                  </div>

                  {allMechanics.length === 0 ? (
                    <div className="rounded-md bg-[#101722] p-2.5 text-xs text-[#9aa8bb]">
                      Nenhum mecânico contratado ainda. Contrate na aba Equipe para
                      atendimento de chamados internos.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {allMechanics.map((mech) => (
                        <div
                          key={mech.id}
                          className="rounded-md border border-[#94a3b8]/14 bg-[#101722] px-2.5 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#e6edf5] truncate">
                              {mech.name} · Turno {mech.shift}
                            </div>
                            <div className="text-[11px] text-[#94a6ba] truncate">
                              {mech.shift === management.activeShift
                                ? mech.mechanicActionLabel ||
                                  getEmployeeBehaviorLabel(mech.breakBehavior ?? 'working')
                                : 'Fora de turno'}{' '}
                              · {mech.maintenanceTasksCompleted ?? 0} reparos ·{' '}
                              {mech.certifications.length} cursos
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {mech.shift === management.activeShift && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = onVerifyMechanicService(mech.id);
                                  setVerifyFeedback(res.message);
                                }}
                                className="min-h-[36px] px-2.5 rounded bg-[#243244] hover:bg-[#31445d] text-[#fde68a] text-[11px] font-semibold cursor-pointer"
                              >
                                Auditar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onInspectEmployee(mech.id)}
                              className="min-h-[36px] px-2.5 rounded bg-[#1d2b3c] hover:bg-[#283b52] text-[#4ab2d4] text-[11px] font-semibold cursor-pointer"
                            >
                              Ficha
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-1 space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8d9cb0]">
                      Ferramentas Especiais
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {SPECIAL_TOOLS_CATALOG.map((tool) => {
                        const owned = management.ownedSpecialTools.includes(tool.id);
                        return (
                          <div
                            key={tool.id}
                            className="rounded-md border border-[#94a3b8]/14 bg-[#101722] p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#e6edf5] truncate">
                                {tool.name}
                              </div>
                              <div className="text-[11px] text-[#8fa1b5] line-clamp-2">
                                {tool.description}
                              </div>
                            </div>
                            {owned ? (
                              <span className="shrink-0 px-2 py-1 rounded bg-[#1a3a2f] text-[#70d4a6] text-[11px] font-bold">
                                Disponível
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={management.cash < tool.cost}
                                onClick={() => onBuySpecialTool(tool.id)}
                                className="shrink-0 min-h-[38px] px-2.5 rounded bg-[#4ab2d4] hover:bg-[#66c2e0] disabled:opacity-35 text-[#0c151c] text-[11px] font-bold cursor-pointer"
                              >
                                {money(tool.cost)}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* 3. ALMOXARIFADO DE PEÇAS DE REPOSIÇÃO */}
                <section
                  data-testid="spare-parts-warehouse"
                  className="rounded-lg border border-[#94a3b8]/14 bg-[#182231] p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#eef3f8]">
                        Almoxarifado de Peças
                      </h3>
                      <span className="text-[11px] text-[#94a6ba]">
                        Pedidos entram em trânsito e passam por recebimento e conferência
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={onRequestWarehouseInventoryAudit}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#1b2938] hover:bg-[#24364a] border border-[#94a3b8]/20 text-[11px] font-semibold text-[#cbd5e1] cursor-pointer"
                      >
                        Inventário físico
                      </button>
                      <button
                        type="button"
                        onClick={onOpenWarehouse}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#1d393d] hover:bg-[#274d52] border border-[#2dd4bf]/35 text-[11px] font-bold text-[#ccfbf1] cursor-pointer"
                      >
                        Abrir Almoxarifado
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SPARE_PARTS_CATALOG.map((part) => {
                      const whItem = management.warehouse?.items[part.id];
                      const stockQty = whItem?.available ?? (management.spareParts[part.id] ?? 0);
                      const inTransit = whItem?.inTransit ?? 0;
                      const inspecting = whItem?.inspecting ?? 0;
                      const reserved = whItem?.reserved ?? 0;
                      const lowStock = stockQty <= 1;
                      return (
                        <div
                          key={part.id}
                          data-testid={`spare-part-card-${part.id}`}
                          className="rounded-md border border-[#94a3b8]/14 bg-[#101722] p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#e6edf5] truncate">
                                {part.name}
                              </span>
                              <span
                                className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                                  lowStock
                                    ? 'bg-[#381d1d] text-[#fca5a5]'
                                    : 'bg-[#1a2938] text-[#70d4a6]'
                                }`}
                              >
                                {stockQty} disp.
                              </span>
                              {reserved > 0 && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#18293a] text-[#7dd3fc]">
                                  {reserved} res.
                                </span>
                              )}
                              {inTransit + inspecting > 0 && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#2d2415] text-[#fde68a]">
                                  {inTransit + inspecting} chegando
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#8fa1b5] truncate">
                              {part.description}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`buy-part-${part.id}`}
                            disabled={management.cash < part.unitCost * part.packQty}
                            onClick={() => onBuySparePart(part.id)}
                            className="shrink-0 min-h-[40px] px-2.5 rounded-lg bg-[#29394d] hover:bg-[#364b65] disabled:opacity-35 text-[#f3f6fa] text-[11px] font-bold cursor-pointer"
                          >
                            +{part.packQty} · {money(part.unitCost * part.packQty)}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* 4. MANUTENÇÃO NOTURNA */}
                <section className="rounded-lg border border-[#94a3b8]/14 bg-[#182231] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#eef3f8]">
                      Manutenção noturna
                    </h3>
                    <span className="font-mono tabular-nums text-xs text-[#eba030]">
                      Janela: {Math.floor(nightWindow / 60)}h
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={maintenanceMachine}
                      onChange={(e) => setMaintenanceMachine(e.target.value as MachineId)}
                      className="min-h-[44px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                    >
                      <option value="press">Prensa P-01</option>
                      <option value="assembly">Montagem M-02</option>
                      <option value="packaging">Embalagem E-03</option>
                    </select>
                    <select
                      value={maintenanceProvider}
                      onChange={(e) =>
                        setMaintenanceProvider(e.target.value as MaintenanceProvider)
                      }
                      className="min-h-[44px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                    >
                      <option value="internal">Equipe interna</option>
                      <option value="outsourced">Terceirizada</option>
                    </select>
                    <select
                      value={maintenanceFallback}
                      onChange={(e) =>
                        setMaintenanceFallback(e.target.value as MaintenanceFallback)
                      }
                      className="min-h-[44px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                    >
                      <option value="stop">Parar linha</option>
                      <option value="manual">Manual</option>
                      <option value="backup" disabled={!hasSpareMachine}>
                        Máquina reserva
                      </option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onScheduleNightMaintenance(
                        maintenanceMachine,
                        maintenanceProvider,
                        maintenanceFallback
                      )
                    }
                    disabled={
                      nightWindow <= 0 ||
                      management.pendingNightMaintenance.some(
                        (job) => job.machineId === maintenanceMachine
                      ) ||
                      (maintenanceFallback === 'backup' && !hasSpareMachine) ||
                      management.cash <
                        (maintenanceProvider === 'outsourced'
                          ? 980
                          : management.employees.some(
                                (emp) =>
                                  emp.active &&
                                  emp.shift === management.activeShift &&
                                  emp.role === 'mechanic'
                              )
                            ? 340
                            : 620)
                    }
                    className="w-full min-h-[46px] rounded-lg bg-[#3b4c62] hover:bg-[#495e79] text-xs font-bold text-white disabled:opacity-30 cursor-pointer"
                  >
                    {nightWindow <= 0
                      ? 'Sem janela noturna (3 turnos)'
                      : 'Agendar manutenção noturna'}
                  </button>
                  {management.pendingNightMaintenance.length > 0 && (
                    <div className="space-y-1">
                      {management.pendingNightMaintenance.map((job) => (
                        <div
                          key={job.machineId}
                          className="rounded-md bg-[#101722] px-2.5 py-1.5 text-xs font-mono text-[#aebed0]"
                        >
                          {job.machineId === 'press'
                            ? 'P-01'
                            : job.machineId === 'assembly'
                              ? 'M-02'
                              : 'E-03'}{' '}
                          · {job.provider === 'internal' ? 'Interna' : 'Terceir.'} ·{' '}
                          {job.fallback}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 5. ESTADO DOS EQUIPAMENTOS */}
                <section className="space-y-2">
                  {(['press', 'assembly', 'packaging'] as const).map((machineId) => {
                    const machine = machines[machineId];
                    const model = getMachineModel(machine.modelId);
                    return (
                      <div
                        key={machineId}
                        className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3"
                      >
                        <div className="flex justify-between text-xs text-[#e6edf5]">
                          <strong>
                            {machine.name} ·{' '}
                            <span className="text-[#9aa8bb] font-normal">{model.shortName}</span>
                          </strong>
                          <span className="font-mono tabular-nums text-[#e7b45e]">
                            {Math.round(machine.wear)}% desgaste
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 rounded bg-[#0c121b] overflow-hidden">
                          <div
                            className="h-full bg-[#e7b45e]"
                            style={{ width: `${Math.max(0, Math.min(100, machine.wear))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  {management.installedAuxMachines.map((aux) => {
                    const def = getAuxMachineDefinition(aux.type);
                    const wear = Math.max(0, Math.min(100, 100 - aux.condition));
                    const busy = aux.installRemainingMin > 0 || aux.downtimeRemainingMin > 0;
                    return (
                      <div
                        key={aux.id}
                        className="rounded-lg border border-[#4ab2d4]/22 bg-[#151f2d] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-[#e6edf5]">
                          <strong className="truncate">
                            {aux.code} · {def.shortName}
                          </strong>
                          <span className="font-mono tabular-nums text-[#4ab2d4]">
                            {aux.installRemainingMin > 0
                              ? `Inst. ${Math.ceil(aux.installRemainingMin)}m`
                              : aux.downtimeRemainingMin > 0
                                ? `Manut. ${Math.ceil(aux.downtimeRemainingMin)}m`
                                : `${Math.round(wear)}% desgaste`}
                          </span>
                        </div>
                        <div className="h-1.5 rounded bg-[#0c121b] overflow-hidden">
                          <div className="h-full bg-[#4ab2d4]" style={{ width: `${wear}%` }} />
                        </div>
                        <button
                          type="button"
                          disabled={busy || management.cash < def.maintenanceCost}
                          onClick={() => onMaintainAuxMachine(aux.id)}
                          className="w-full min-h-[42px] rounded-lg bg-[#26374a] hover:bg-[#344b64] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                        >
                          Manutenção · {money(def.maintenanceCost)} · {def.maintenanceMinutes}m
                        </button>
                      </div>
                    );
                  })}
                </section>

                {/* 6. HISTÓRICO GERAL DE MANUTENÇÃO */}
                <section
                  data-testid="maintenance-service-logs"
                  className="rounded-lg border border-[#94a3b8]/14 bg-[#182231] p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#eef3f8]">
                      Histórico Geral de Manutenção
                    </h3>
                    <select
                      aria-label="Filtrar histórico por equipamento"
                      value={logTargetFilter}
                      onChange={(e) => setLogTargetFilter(e.target.value)}
                      className="min-h-[34px] rounded border border-[#94a3b8]/20 bg-[#101722] px-2 text-xs text-[#e6edf5]"
                    >
                      <option value="all">Todos equipamentos ({management.maintenanceLogs.length})</option>
                      {logTargets.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                  </div>

                  {filteredLogs.length === 0 ? (
                    <div className="rounded-md bg-[#101722] px-3 py-2.5 text-xs text-[#8fa1b5]">
                      Nenhum serviço registrado no histórico ainda.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-64 overflow-y-auto industrial-scroll">
                      {filteredLogs.slice(0, 30).map((log) => (
                        <div
                          key={log.id}
                          className="rounded-md border border-[#94a3b8]/12 bg-[#101722] p-2.5 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono text-[10px] text-[#4ab2d4]">
                                {log.ticketId}
                              </span>
                              <strong className="text-[#eef3f8] truncate">
                                {log.targetCode} · {log.diagnosisLabel}
                              </strong>
                            </div>
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                log.outcome === 'repaired'
                                  ? 'bg-[#1a3a2f] text-[#70d4a6]'
                                  : log.outcome === 'false_alarm'
                                    ? 'bg-[#2a3342] text-[#cbd5e1]'
                                    : 'bg-[#3d2d18] text-[#fde68a]'
                              }`}
                            >
                              {log.outcome === 'repaired'
                                ? 'Resolvido'
                                : log.outcome === 'false_alarm'
                                  ? 'Alarme falso'
                                  : log.outcome === 'workaround'
                                    ? 'Provisória'
                                    : log.outcome === 'outsourced'
                                      ? 'Terceirizada'
                                      : log.outcome === 'fake_completed'
                                        ? 'Sem troca de peça'
                                        : 'Diagnóstico incorreto'}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#9fb0c3]">
                            Chamado: {log.callerName} ({getCallSourceLabel(log.source)}) ·
                            Execução: {log.responsibleName} · {Math.max(1, Math.round(log.durationMin))}m ·{' '}
                            {formatShiftTime(log.completedAtMin)}
                          </div>
                          {log.partsUsed.length > 0 && (
                            <div className="text-[10px] font-mono text-[#70d4a6]">
                              Peças:{' '}
                              {log.partsUsed
                                .map(
                                  (p) => `${getSparePartDefinition(p.partId).shortName} ×${p.qty}`
                                )
                                .join(', ')}
                            </div>
                          )}
                          {log.reworkTriggered && (
                            <div className="text-[10px] text-[#f09a8d]">
                              Retrabalho registrado na inspeção posterior.
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            );
          })()}

          {tab === 'development' && (() => {
            const hasResearchOffice = management.facilities.some(
              (f) =>
                f.type === 'research_office' &&
                f.constructionRemainingMin <= 0 &&
                f.repairRemainingMin <= 0 &&
                !f.issue
            );
            const hasRdLab = management.facilities.some(
              (f) =>
                f.type === 'rd_lab' &&
                f.constructionRemainingMin <= 0 &&
                f.repairRemainingMin <= 0 &&
                !f.issue
            );
            const selectedOpProject =
              OPERATIONAL_RESEARCH_PROJECTS.find((p) => p.id === researchProject) ??
              OPERATIONAL_RESEARCH_PROJECTS[0];

            return (
              <>
                <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Metric
                    label="Produtos"
                    value={`${management.unlockedProducts.length}/${PRODUCT_DEFINITIONS.length}`}
                    tone="text-[#70d4a6]"
                  />
                  <Metric
                    label="Projetos"
                    value={`${
                      management.completedProductResearch.length +
                      management.completedTechResearch.length +
                      management.completedResearch.length
                    } concl.`}
                    tone="text-[#c6a7ed]"
                  />
                  <Metric
                    label="Equipe"
                    value={`${management.employees.filter((e) => e.active).length} ativos`}
                    tone="text-[#4ab2d4]"
                  />
                  <Metric
                    label="Cursos"
                    value={`${management.trainingAssignments.length}`}
                    tone="text-[#e7b45e]"
                  />
                </section>

                {/* 1. PESQUISA DE PRODUTOS (P&D COMERCIAL) */}
                <section
                  className="rounded-lg border border-[#c6a7ed]/28 bg-[#182032] p-3 space-y-2.5"
                  data-testid="product-rd-section"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#f3f6fa]">
                        Pesquisa de Produtos (P&D)
                      </h3>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#c6a7ed]">
                        Novos mercados
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#9fb0c3]">
                      Desenvolve novos produtos para a fábrica produzir e abre contratos
                      comerciais de maior margem.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {PRODUCT_RESEARCH_PROJECTS.map((proj) => {
                      const completed = management.completedProductResearch.includes(proj.id);
                      const isActive = management.activeProductResearch === proj.id;
                      const facilityOk =
                        proj.requiresFacility === 'research_office'
                          ? hasResearchOffice
                          : hasRdLab;
                      const reqLabel =
                        proj.requiresFacility === 'research_office'
                          ? 'Divisão de Pesquisas'
                          : 'Laboratório de P&D';
                      const canStart =
                        !completed &&
                        !management.activeProductResearch &&
                        facilityOk &&
                        management.cash >= proj.cost;

                      return (
                        <article
                          key={proj.id}
                          className="rounded-lg border border-[#94a3b8]/16 bg-[#121927] p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="text-[13px] font-semibold text-[#eef3f8]">
                                {proj.name}
                              </h4>
                              <p className="mt-0.5 text-[11px] text-[#94a6ba]">
                                {proj.description}
                              </p>
                              <div className="mt-1 text-[11px] font-mono text-[#70d4a6]">
                                {proj.commercialHighlight}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                                completed
                                  ? 'bg-[#1a3a2f] text-[#70d4a6]'
                                  : isActive
                                    ? 'bg-[#362c4d] text-[#d8c5f3]'
                                    : 'bg-[#1d2737] text-[#9fb0c3]'
                              }`}
                            >
                              {completed
                                ? 'Liberado'
                                : isActive
                                  ? `${Math.round(management.productResearchProgress)}%`
                                  : money(proj.cost)}
                            </span>
                          </div>

                          {isActive && (
                            <div className="h-1.5 rounded bg-[#0c121b] overflow-hidden">
                              <div
                                className="h-full bg-[#c6a7ed]"
                                style={{
                                  width: `${Math.max(
                                    3,
                                    Math.min(100, management.productResearchProgress)
                                  )}%`,
                                }}
                              />
                            </div>
                          )}

                          {!completed && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono text-[#8d9cb0]">
                                {facilityOk ? `${reqLabel} pronto` : `Requer: ${reqLabel}`}
                              </span>
                              <button
                                type="button"
                                data-testid={`start-product-rd-${proj.id}`}
                                disabled={!canStart}
                                onClick={() => onStartProductResearch(proj.id)}
                                className="shrink-0 min-h-[42px] px-3.5 rounded-lg bg-[#5b4682] hover:bg-[#6d5599] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                              >
                                {isActive
                                  ? 'Pesquisando...'
                                  : !facilityOk
                                    ? 'Sem setor'
                                    : `Pesquisar · ${money(proj.cost)}`}
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>

                {/* 1B. TECNOLOGIA & EQUIPAMENTOS (P&D DE MÁQUINAS E PINTURA) */}
                <section
                  className="rounded-lg border border-[#38bdf8]/28 bg-[#152030] p-3 space-y-2.5"
                  data-testid="equipment-tech-rd-section"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#f3f6fa]">
                        Tecnologia de Máquinas & Pintura (P&D)
                      </h3>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#38bdf8]">
                        Novas linhas
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#9fb0c3]">
                      Pesquisa tecnologias de pintura industrial e células robotizadas para
                      desbloquear equipamentos avançados.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {EQUIPMENT_TECH_PROJECTS.map((proj) => {
                      const completed = management.completedTechResearch.includes(proj.id);
                      const isActive = management.activeTechResearch === proj.id;
                      const facilityOk =
                        proj.requiresFacility === 'research_office'
                          ? hasResearchOffice
                          : hasRdLab;
                      const reqLabel =
                        proj.requiresFacility === 'research_office'
                          ? 'Divisão de Pesquisas'
                          : 'Laboratório de P&D';
                      const canStart =
                        !completed &&
                        !management.activeTechResearch &&
                        facilityOk &&
                        management.cash >= proj.cost;

                      return (
                        <article
                          key={proj.id}
                          className="rounded-lg border border-[#94a3b8]/16 bg-[#101824] p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="text-[13px] font-semibold text-[#eef3f8]">
                                {proj.name}
                              </h4>
                              <p className="mt-0.5 text-[11px] text-[#94a6ba]">
                                {proj.description}
                              </p>
                              <div className="mt-1 text-[11px] font-mono text-[#f472b6]">
                                {proj.unlocksSummary}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                                completed
                                  ? 'bg-[#1a3a2f] text-[#70d4a6]'
                                  : isActive
                                    ? 'bg-[#1b364d] text-[#7dd3fc]'
                                    : 'bg-[#1d2737] text-[#9fb0c3]'
                              }`}
                            >
                              {completed
                                ? 'Liberado'
                                : isActive
                                  ? `${Math.round(management.techResearchProgress)}%`
                                  : money(proj.cost)}
                            </span>
                          </div>

                          {isActive && (
                            <div className="h-1.5 rounded bg-[#0c121b] overflow-hidden">
                              <div
                                className="h-full bg-[#38bdf8]"
                                style={{
                                  width: `${Math.max(
                                    3,
                                    Math.min(100, management.techResearchProgress)
                                  )}%`,
                                }}
                              />
                            </div>
                          )}

                          {!completed && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono text-[#8d9cb0]">
                                {facilityOk ? `${reqLabel} pronto` : `Requer: ${reqLabel}`}
                              </span>
                              <button
                                type="button"
                                data-testid={`start-tech-rd-${proj.id}`}
                                disabled={!canStart}
                                onClick={() => onStartEquipmentTechResearch(proj.id)}
                                className="shrink-0 min-h-[42px] px-3.5 rounded-lg bg-[#0284c7] hover:bg-[#0ea5e9] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                              >
                                {isActive
                                  ? 'Pesquisando...'
                                  : !facilityOk
                                    ? 'Sem setor'
                                    : `Pesquisar · ${money(proj.cost)}`}
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>

                {/* 2. MELHORIAS OPERACIONAIS INTERNAS */}
                <section
                  className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2.5"
                  data-testid="operational-rd-section"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#eef3f8]">
                        Melhorias Operacionais (Processos)
                      </h3>
                      <span className="font-mono text-[10px] text-[#4ab2d4]">
                        Eficiência interna
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#91a2b5]">
                      Aprimora a operação atual sem alterar o catálogo de produtos. Requer
                      Divisão de Pesquisas e Laboratório de P&D.
                    </p>
                  </div>

                  <select
                    value={researchProject}
                    onChange={(e) => setResearchProject(e.target.value as ResearchProjectId)}
                    className="min-h-[44px] w-full rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                  >
                    {OPERATIONAL_RESEARCH_PROJECTS.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.name} ({proj.effectLabel})
                        {management.completedResearch.includes(proj.id) ? ' · Concluído' : ''}
                      </option>
                    ))}
                  </select>

                  <div className="text-[11px] text-[#9fb0c3]">
                    {selectedOpProject.description}{' '}
                    <span className="font-mono text-[#70d4a6]">
                      ({selectedOpProject.effectLabel})
                    </span>
                  </div>

                  <div className="h-1.5 rounded bg-[#0c121b] overflow-hidden">
                    <div
                      className="h-full bg-[#4ab2d4]"
                      style={{ width: `${management.researchProgress}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartResearch(researchProject)}
                    disabled={
                      !hasResearchOffice ||
                      !hasRdLab ||
                      Boolean(management.activeResearch) ||
                      management.completedResearch.includes(researchProject)
                    }
                    className="w-full min-h-[46px] rounded-lg bg-[#26465c] hover:bg-[#315975] text-xs font-bold text-white disabled:opacity-30 cursor-pointer"
                  >
                    {management.activeResearch
                      ? 'Melhoria em andamento'
                      : management.completedResearch.includes(researchProject)
                        ? 'Melhoria concluída'
                        : !hasResearchOffice || !hasRdLab
                          ? 'Requer Pesquisas + Lab P&D'
                          : 'Iniciar melhoria operacional'}
                  </button>
                </section>

                {/* 3. TREINAMENTO DA EQUIPE */}
                <section className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2.5">
                  <h3 className="text-sm font-semibold text-[#eef3f8]">Treinamento</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={trainingEmployeeId}
                      onChange={(e) => setTrainingEmployeeId(e.target.value)}
                      className="min-h-[44px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                    >
                      {management.employees
                        .filter((emp) => emp.active)
                        .map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                          </option>
                        ))}
                    </select>
                    <select
                      value={trainingCourse}
                      onChange={(e) => setTrainingCourse(e.target.value as TrainingCourseId)}
                      className="min-h-[44px] rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                    >
                      {TRAINING_COURSES.map((course) => (
                        <option key={course.id} value={course.id}>
                          {course.name} · {course.durationMin}m
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartTraining(trainingEmployeeId, trainingCourse)}
                    disabled={
                      !trainingEmployeeId ||
                      management.trainingAssignments.some(
                        (item) => item.employeeId === trainingEmployeeId
                      )
                    }
                    className="w-full min-h-[46px] rounded-lg bg-[#2d604d] text-xs font-bold text-white disabled:opacity-30 cursor-pointer"
                  >
                    Matricular ·{' '}
                    {money(
                      TRAINING_COURSES.find((c) => c.id === trainingCourse)?.cost ?? 0
                    )}
                  </button>
                  {management.trainingAssignments.length > 0 && (
                    <div className="space-y-1.5">
                      {management.trainingAssignments.map((item) => (
                        <div key={item.id} className="rounded-md bg-[#101722] p-2">
                          <div className="flex justify-between text-xs text-[#dce5ef]">
                            <span>
                              {management.employees.find((e) => e.id === item.employeeId)?.name}
                            </span>
                            <span className="font-mono tabular-nums">
                              {Math.ceil(item.remainingMin)}m
                            </span>
                          </div>
                          <div className="mt-1 h-1 rounded bg-[#263445]">
                            <div
                              className="h-full bg-[#70d4a6]"
                              style={{
                                width: `${Math.max(
                                  0,
                                  (1 - item.remainingMin / item.durationMin) * 100
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            );
          })()}

          {tab === 'contracts' && (
            <>
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                  Propostas ({management.offers.length})
                </h3>
                {management.offers.length === 0 ? (
                  <p className="text-xs text-[#8192a6]">Sem propostas no momento.</p>
                ) : (
                  management.offers.map((offer) => {
                    const total = offer.units * offer.unitPrice;
                    const affordable = offer.kind === 'sale' || management.cash >= total;
                    return (
                      <article
                        key={offer.id}
                        className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-[10px] font-bold text-[#e7b45e]">
                              {offer.kind === 'purchase' ? 'COMPRA' : 'VENDA'}
                              {offer.isRecurring ? ' · RECORRENTE' : ''}
                            </span>
                            <h4 className="text-[13px] font-semibold text-[#e8eef5] truncate">
                              {offer.partner}
                            </h4>
                            <div className="text-[11px] text-[#93a4b8] truncate">
                              {offer.recurringNote ?? offer.title}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-xs font-bold text-[#e8eef5]">
                              {offer.units} un./ciclo
                            </div>
                            <div className="text-[11px] text-[#70d4a6]">
                              {money(total)}/ciclo
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums text-[11px] text-[#8394a8]">
                            Até {formatShiftTime(offer.expiresAtMin)}
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => onDeclineContract(offer.id)}
                              className="min-h-[44px] px-3 rounded-lg text-xs text-[#9caec1] hover:bg-[#253144] cursor-pointer"
                            >
                              Recusar
                            </button>
                            <button
                              type="button"
                              disabled={!affordable}
                              onClick={() => onSignContract(offer.id)}
                              className="min-h-[44px] px-4 rounded-lg bg-[#2d604d] hover:bg-[#37755d] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                            >
                              Firmar
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                  Contratos ({management.contracts.length})
                </h3>
                {management.contracts.length === 0 ? (
                  <p className="text-xs text-[#8192a6]">Nenhum contrato firmado.</p>
                ) : (
                  management.contracts.map((contract) => {
                    const eta =
                      contract.kind === 'sale' && contract.status === 'active'
                        ? estimateContractEtaMin(management, contract)
                        : 0;
                    const remaining = Math.max(0, contract.deadlineMin - absoluteNow);
                    const late = contract.kind === 'sale' && eta > remaining;
                    return (
                      <div
                        key={contract.id}
                        className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#e6edf5] truncate">
                            {contract.partner} · {contract.kind === 'purchase' ? 'Compra' : 'Venda'}
                          </span>
                          <span
                            className={`font-mono tabular-nums text-xs font-bold ${
                              contract.status === 'completed'
                                ? 'text-[#70d4a6]'
                                : contract.status === 'failed'
                                  ? 'text-[#f28a7e]'
                                  : 'text-[#e7b45e]'
                            }`}
                          >
                            {contract.status === 'completed'
                              ? 'OK'
                              : contract.status === 'failed'
                                ? 'Falhou'
                                : `${contract.deliveredUnits}/${contract.units}`}
                          </span>
                        </div>
                        <div className="flex justify-between font-mono tabular-nums text-[11px] text-[#8ea0b4]">
                          <span>Prazo {formatShiftTime(contract.deadlineMin)}</span>
                          {contract.status === 'active' && contract.kind === 'sale' && (
                            <span className={late ? 'text-[#f87171]' : 'text-[#70d4a6]'}>
                              ETA {Math.ceil(eta)}m
                            </span>
                          )}
                        </div>
                        {contract.status === 'active' && (
                          <>
                            <div className="h-1.5 bg-[#0b1119] rounded overflow-hidden">
                              <div
                                className="h-full bg-[#65c69a]"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (contract.deliveredUnits / contract.units) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                            {!contract.extensionUsed && (
                              <button
                                type="button"
                                onClick={() => onRequestContractExtension(contract.id)}
                                className="min-h-[42px] px-3 rounded-lg bg-[#3a304b] text-xs font-semibold text-[#d8c5f3] cursor-pointer"
                              >
                                Renegociar prazo (+150m)
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </section>
            </>
          )}

          {tab === 'logistics' && (
            <>
              <section className="rounded-lg border border-[#94a3b8]/14 bg-[#182231] p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <TruckIcon className="w-5 h-5 text-[#4ab2d4] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#eef3f8]">
                      {management.trip.active
                        ? management.trip.phase === 'loading'
                          ? `Carregando na doca (${management.trip.loadedBoxes ?? 0}/${management.trip.plannedLoadBoxes ?? 0} caixas)`
                          : 'Veículo em rota'
                        : 'Veículo no pátio'}
                    </div>
                    {management.trip.active && (
                      <div className="text-xs font-mono text-[#e7b45e]">
                        {management.trip.phase === 'loading'
                          ? 'Aguardando embarque físico'
                          : `${Math.max(1, Math.ceil(management.trip.remainingMin))}m restantes`}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-xs">
                  <div className="text-[#e6edf5] font-bold">{routeEstimate.durationMin}m</div>
                  <div className="text-[#e7b45e]">{money(routeEstimate.operatingCost)}</div>
                </div>
              </section>

              <section
                data-testid="physical-logistics-overview"
                className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#eef3f8]">Empilhadeira e estoque físico</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#4ab2d4]">
                      {management.forklift?.operatorName
                        ? `Conduzida por ${management.forklift.operatorName}`
                        : 'Disponível no corredor'}
                    </span>
                    <button
                      type="button"
                      onClick={onOpenWarehouse}
                      className="min-h-[30px] px-2.5 rounded bg-[#1d393d] hover:bg-[#274d52] border border-[#2dd4bf]/35 text-[10px] font-bold text-[#ccfbf1] cursor-pointer"
                    >
                      Ver Almoxarifado
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <div className="rounded bg-[#101722] px-2 py-1.5">
                    <div className="text-[#8d9cb0]">Doca MP</div>
                    <div className="font-mono font-bold text-[#e6edf5]">
                      {Math.round(management.logisticsZones?.receivingDockRaw ?? 0)}
                    </div>
                  </div>
                  <div className="rounded bg-[#101722] px-2 py-1.5">
                    <div className="text-[#8d9cb0]">Almoxarifado</div>
                    <div className="font-mono font-bold text-[#e6edf5]">
                      {Math.round(management.logisticsZones?.warehouseRaw ?? 0)}
                    </div>
                  </div>
                  <div className="rounded bg-[#101722] px-2 py-1.5">
                    <div className="text-[#8d9cb0]">Linha P-01</div>
                    <div className="font-mono font-bold text-[#e6edf5]">
                      {Math.round(management.logisticsZones?.lineInputRaw ?? 0)}
                    </div>
                  </div>
                  <div className="rounded bg-[#101722] px-2 py-1.5">
                    <div className="text-[#8d9cb0]">Saída E-03</div>
                    <div className="font-mono font-bold text-[#e6edf5]">
                      {Math.round(management.logisticsZones?.packagingOutputBoxes ?? 0)}
                    </div>
                  </div>
                  <div className="rounded bg-[#101722] px-2 py-1.5">
                    <div className="text-[#8d9cb0]">Expedição</div>
                    <div className="font-mono font-bold text-[#42ba84]">
                      {Math.round(management.logisticsZones?.expeditionBoxes ?? 0)}
                    </div>
                  </div>
                  <div className="rounded bg-[#101722] px-2 py-1.5">
                    <div className="text-[#8d9cb0]">Caminhão</div>
                    <div className="font-mono font-bold text-[#38bdf8]">
                      {Math.round(management.logisticsZones?.truckCargoBoxes ?? 0)}
                    </div>
                  </div>
                </div>
                {management.warehouse && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#101722] px-2.5 py-2 text-[10px]">
                    <div className="flex flex-wrap gap-x-3 text-[#cbd5e1] font-mono">
                      <span>
                        Caixas papelão: {Math.round(management.warehouse.items.packaging_box.physical)}
                      </span>
                      <span>
                        Fita: {Math.round(management.warehouse.items.tape_roll.physical)}
                      </span>
                      <span>
                        Remessas chegando:{' '}
                        {
                          management.warehouse.inboundOrders.filter(
                            (o) => o.status !== 'stored' && o.status !== 'rejected'
                          ).length
                        }
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={management.cash < 192}
                        onClick={() => onBuyWarehouseSupply('packaging_box', 1)}
                        className="min-h-[28px] px-2 rounded bg-[#29394d] hover:bg-[#364b65] disabled:opacity-35 text-[#f3f6fa] font-bold cursor-pointer"
                      >
                        +60 caixas
                      </button>
                      <button
                        type="button"
                        disabled={management.cash < 880}
                        onClick={() => onBuyWarehouseSupply('raw_material', 1)}
                        className="min-h-[28px] px-2 rounded bg-[#29394d] hover:bg-[#364b65] disabled:opacity-35 text-[#f3f6fa] font-bold cursor-pointer"
                      >
                        +40 MP
                      </button>
                    </div>
                  </div>
                )}
                {(() => {
                  const openTasks = (management.logisticsTasks ?? []).filter(
                    (t) => t.status !== 'completed' && t.status !== 'cancelled'
                  );
                  if (openTasks.length === 0) {
                    return (
                      <div className="text-[11px] text-[#8d9cb0]">
                        Nenhuma movimentação interna na fila no momento.
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-1">
                      {openTasks.slice(0, 4).map((task) => (
                        <div
                          key={task.id}
                          className="rounded bg-[#101722] px-2.5 py-1.5 text-[10px] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[#e6edf5] font-semibold truncate">
                              {getZoneLabel(task.origin)} → {getZoneLabel(task.destination)}
                            </div>
                            <div className="text-[#9aa8bb] truncate">
                              {task.quantity} un. de {getMaterialLabel(task.material)} ·{' '}
                              {task.assignedEmployeeName
                                ? `${task.assignedEmployeeName} (${task.mode === 'forklift' ? 'empilhadeira' : 'manual'})`
                                : 'Aguardando operador'}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[#e7b45e]">
                            {task.priority === 'urgent' ? 'Urgente' : task.priority === 'high' ? 'Alta' : 'Normal'}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </section>

              <section className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {LOGISTICS_STOPS.map((stop) => {
                  const selected = management.route.includes(stop.id);
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      disabled={management.trip.active}
                      onClick={() => onToggleStop(stop.id)}
                      className={`min-h-[54px] text-left rounded-lg border px-3 py-2.5 transition-colors disabled:opacity-50 cursor-pointer ${
                        selected
                          ? 'border-[#eba030]/65 bg-[#3b3021]'
                          : 'border-[#94a3b8]/16 bg-[#151f2d] hover:bg-[#202c3d]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#e7edf5]">{stop.name}</span>
                        <span className="font-mono text-[11px] text-[#a8b6c7]">
                          {stop.role === 'supplier' ? 'Coleta' : 'Entrega'} · {stop.travelMinutes}m
                        </span>
                      </div>
                    </button>
                  );
                })}
              </section>

              {management.route.length > 0 && (
                <section className="space-y-1.5">
                  {management.route.map((stopId, index) => (
                    <div
                      key={`${stopId}-${index}`}
                      className="flex items-center gap-2 rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] px-2.5 py-1.5"
                    >
                      <span className="w-6 h-6 grid place-items-center rounded-md bg-[#29384a] text-xs font-mono font-bold text-[#e7b45e]">
                        {index + 1}
                      </span>
                      <span className="flex-1 text-xs font-medium text-[#e3eaf2] truncate">
                        {LOGISTICS_STOPS.find((stop) => stop.id === stopId)?.name}
                      </span>
                      <button
                        type="button"
                        disabled={management.trip.active || index === 0}
                        onClick={() => onMoveStop(index, -1)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#aab8c8] hover:bg-[#263548] disabled:opacity-25 cursor-pointer"
                        aria-label="Mover parada para cima"
                      >
                        <ChevronUpIcon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          management.trip.active || index === management.route.length - 1
                        }
                        onClick={() => onMoveStop(index, 1)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#aab8c8] hover:bg-[#263548] disabled:opacity-25 cursor-pointer"
                        aria-label="Mover parada para baixo"
                      >
                        <ChevronDownIcon className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </section>
              )}

              <button
                type="button"
                onClick={onDispatch}
                disabled={
                  management.trip.active ||
                  management.route.length === 0 ||
                  management.cash < routeEstimate.operatingCost
                }
                className="w-full min-h-[48px] rounded-lg bg-[#42ba84] hover:bg-[#52cc94] disabled:opacity-30 text-xs font-bold text-[#0c151c] cursor-pointer"
              >
                {management.trip.active
                  ? 'Veículo em rota'
                  : management.cash < routeEstimate.operatingCost
                    ? 'Caixa insuficiente'
                    : `Despachar · ${routeEstimate.durationMin}m · ${money(routeEstimate.operatingCost)}`}
              </button>
            </>
          )}

          {tab === 'accounting' && (() => {
            const activeStaff = management.employees.filter((e) => e.active);
            const payrollPerShift = activeStaff.reduce((sum, e) => sum + e.salaryPerShift, 0);
            const activeSales = management.contracts.filter((c) => c.status === 'active' && c.kind === 'sale');
            const activePurchases = management.contracts.filter((c) => c.status === 'active' && c.kind === 'purchase');
            const revPerShift = activeSales.reduce((sum, c) => sum + (c.units * c.unitPrice) / Math.max(1, c.frequencyShifts ?? 1), 0);
            const rawPerShift = activePurchases.reduce((sum, c) => sum + (c.units * c.unitPrice) / Math.max(1, c.frequencyShifts ?? 1), 0);
            const maintSpent = management.ledger.filter((e) => e.category === 'maintenance').reduce((s, e) => s + Math.abs(e.amount), 0);
            const logSpent = management.ledger.filter((e) => e.category === 'logistics').reduce((s, e) => s + Math.abs(e.amount), 0);
            const otherSpent = management.ledger.filter((e) => !['capital', 'revenue', 'payroll', 'fgts', 'purchase', 'maintenance', 'logistics'].includes(e.category)).reduce((s, e) => s + Math.abs(e.amount), 0);
            const daysCount = Math.max(1, management.companyDay);
            const maintPerShift = Math.round(maintSpent / daysCount);
            const logPerShift = Math.round(logSpent / daysCount);
            const otherPerShift = Math.round(otherSpent / daysCount);
            const expPerShift = payrollPerShift + rawPerShift + maintPerShift + logPerShift + otherPerShift;
            const resPerShift = revPerShift - expPerShift;
            const monthFactor = 30;

            return (
              <>
                <section className="rounded-lg border border-[#94a3b8]/16 bg-[#151f2d] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">Orçamento · Por turno</h3>
                    <span className="font-mono text-xs font-bold text-[#f3f6fa]">Caixa: {money(management.cash)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Metric label="Receita prevista" value={money(Math.round(revPerShift))} tone="text-[#70d4a6]" />
                    <Metric label="Gasto previsto" value={money(Math.round(expPerShift))} tone="text-[#f0a08e]" />
                    <Metric label="Resultado previsto" value={money(Math.round(resPerShift))} tone={resPerShift >= 0 ? 'text-[#70d4a6]' : 'text-[#f09a8d]'} />
                  </div>
                </section>

                <section className="rounded-lg border border-[#94a3b8]/16 bg-[#151f2d] p-3 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">Projeção · Por mês (30 turnos)</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <Metric label="Receita prevista" value={money(Math.round(revPerShift * monthFactor))} tone="text-[#70d4a6]" />
                    <Metric label="Gasto previsto" value={money(Math.round(expPerShift * monthFactor))} tone="text-[#f0a08e]" />
                    <Metric label="Resultado previsto" value={money(Math.round(resPerShift * monthFactor))} tone={resPerShift >= 0 ? 'text-[#70d4a6]' : 'text-[#f09a8d]'} />
                  </div>
                </section>

                <section className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">Grandes categorias (por turno)</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <Metric label="Salários" value={money(Math.round(payrollPerShift))} tone="text-[#e7b45e]" />
                    <Metric label="Matéria-prima" value={money(Math.round(rawPerShift))} tone="text-[#d7e2ee]" />
                    <Metric label="Manutenção" value={money(maintPerShift)} tone="text-[#d7e2ee]" />
                    <Metric label="Logística" value={money(logPerShift)} tone="text-[#d7e2ee]" />
                    <Metric label="Outros" value={money(otherPerShift)} tone="text-[#9aa8bb]" />
                  </div>
                </section>

                <details className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                  <summary className="text-xs font-semibold text-[#cbd5e1] cursor-pointer">
                    Livro-caixa detalhado ({management.ledger.length})
                  </summary>
                  <div className="mt-2.5 space-y-1.5">
                    {management.ledger.length === 0 ? (
                      <p className="text-xs text-[#8192a6]">Nenhum lançamento.</p>
                    ) : (
                      [...management.ledger].reverse().slice(0, 25).map((entry) => (
                        <div key={entry.id} className="flex items-center justify-between gap-2 rounded-md border border-[#94a3b8]/10 bg-[#101722] px-2.5 py-1.5">
                          <div className="min-w-0">
                            <div className="text-[11px] text-[#e4ebf3] truncate">{entry.description}</div>
                            <div className="text-[10px] font-mono text-[#8294a9]">{formatShiftTime(entry.timeMin)}</div>
                          </div>
                          <span className={`text-[11px] font-mono tabular-nums font-bold whitespace-nowrap ${entry.amount >= 0 ? 'text-[#70d4a6]' : 'text-[#f0a08e]'}`}>
                            {entry.amount >= 0 ? '+' : '−'}{money(Math.abs(entry.amount))}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </details>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};

const Metric: React.FC<{ label: string; value: string; tone: string }> = ({
  label,
  value,
  tone,
}) => (
  <div className="rounded-lg bg-[#182231] border border-[#94a3b8]/12 px-2.5 py-2 min-w-0">
    <div className="text-[10px] text-[#8395aa] truncate">{label}</div>
    <div className={`mt-0.5 text-xs sm:text-sm font-mono font-bold tabular-nums truncate ${tone}`}>
      {value}
    </div>
  </div>
);

const MiniTag: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-md bg-[#101722] px-2 py-1.5 text-center">
    <div className="text-[10px] text-[#8395aa]">{label}</div>
    <div className="text-xs font-bold text-[#e6edf5]">{value}</div>
  </div>
);
