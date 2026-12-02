import React, { useEffect, useState } from 'react';
import { formatShiftTime } from '../engine/formatters';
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
import {
  EmployeeRole,
  FacilityType,
  InterviewTopic,
  LogisticsStopId,
  MachineId,
  MachineState,
  MaintenanceFallback,
  MaintenanceProvider,
  ManagementState,
  ProductId,
  ResearchProjectId,
  TrainingCourseId,
} from '../engine/types';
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

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const expansionCost = management.expansionLevel === 0 ? 9200 : 14800;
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
    quality: 'quality_lab',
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
    { id: 'maintenance', label: 'Manut.', icon: <WrenchIcon className="w-4 h-4" /> },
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
              <div className="mt-1 flex items-center gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-[#f3f6fa] font-bold">
                  R$ {moneyShort(management.cash)}
                </span>
                <span className="flex items-center gap-1 text-[#b7c5d5]">
                  <LayersIcon className="w-3.5 h-3.5 text-[#8d9cb0]" />
                  {Math.round(management.rawMaterial)}/{rawCapacity}
                </span>
                <span className="flex items-center gap-1 text-[#70d4a6]">
                  <PackageIcon className="w-3.5 h-3.5" />
                  {management.finishedGoods}
                </span>
                <span className="text-[#eba030] font-semibold">
                  {Math.round(management.productivityMultiplier * 100)}%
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
                    className={`absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full font-mono text-[9px] font-bold flex items-center justify-center ${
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
                <Metric label="Moral" value={`${Math.round(management.workerMorale)}%`} tone="text-[#70d4a6]" />
                <Metric label="Fadiga" value={`${Math.round(management.workerFatigue)}%`} tone="text-[#e7b45e]" />
                <Metric
                  label="Admin"
                  value={`${Math.round(management.adminBacklog)}%`}
                  tone={management.adminBacklog > 60 ? 'text-[#f59a7a]' : 'text-[#d7e2ee]'}
                />
                <Metric label="Reput." value={`${Math.round(management.reputation)}`} tone="text-[#d7e2ee]" />
              </section>

              <section className="rounded-lg border border-[#94a3b8]/16 bg-[#182231] p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#eef3f8]">
                      Terreno · Módulo {management.expansionLevel}/2
                    </h3>
                    <div className="mt-1 h-1.5 w-36 rounded bg-[#0c121b] overflow-hidden">
                      <div
                        className="h-full bg-[#eba030]"
                        style={{
                          width: `${Math.min(
                            100,
                            ((management.expansionLevel +
                              (management.expansionRemainingMin > 0 ? 0.3 : 0)) /
                              2) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onExpand}
                    disabled={
                      management.expansionLevel >= 2 ||
                      management.expansionRemainingMin > 0 ||
                      management.cash < expansionCost
                    }
                    className="shrink-0 min-h-[44px] px-3.5 rounded-lg bg-[#26374a] hover:bg-[#344b64] disabled:opacity-35 text-xs font-bold text-white cursor-pointer"
                  >
                    {management.expansionRemainingMin > 0
                      ? `Obra · ${Math.ceil(management.expansionRemainingMin)}m`
                      : management.expansionLevel >= 2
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
                              : facility.issue || `${Math.round(facility.condition)}%`}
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
                    const repeatable =
                      facility.type === 'vending' ||
                      facility.type === 'warehouse' ||
                      facility.type === 'loading_dock';
                    const limitReached = repeatable ? count >= 2 : count >= 1;
                    const reqMod =
                      count > 0 && repeatable ? 2 : facility.expansionRequired;
                    const locked = management.expansionLevel < reqMod;
                    const disabled =
                      limitReached || locked || management.cash < facility.cost;

                    return (
                      <article
                        key={facility.type}
                        className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-[13px] font-semibold text-[#e9eff6] truncate">
                              {facility.name}
                            </h4>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#91a2b5] line-clamp-2">
                              {facility.description}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-[11px] font-bold text-[#e7b45e] whitespace-nowrap">
                            +{Math.round(facility.productivityBonus * 100)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums text-[11px] text-[#8092a8]">
                            {locked
                              ? `Módulo ${reqMod}`
                              : `${facility.buildMinutes}m · ${money(facility.cost)}`}
                          </span>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onBuild(facility.type)}
                            className="min-h-[44px] px-3.5 rounded-lg bg-[#26374a] hover:bg-[#344b64] disabled:opacity-30 text-xs font-bold text-white cursor-pointer"
                          >
                            {limitReached
                              ? 'Pronto'
                              : locked
                                ? 'Bloq.'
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

                    return (
                      <article
                        key={employee.id}
                        className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#e6edf5] truncate">
                              {employee.name}
                            </div>
                            <div className="text-[11px] text-[#9aabbe]">
                              {role?.name} · T{employee.shift} · Nv.{employee.promotionLevel + 1}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <div className="text-xs font-bold text-[#e7b45e]">
                              {money(employee.salaryPerShift)}
                            </div>
                            <div className="text-[10px] text-[#8294a9]">
                              Hab {Math.round(employee.skill)}% · Adv {recentWarnings}/3
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {employee.promotionLevel < 3 &&
                            employee.skill >= 62 + employee.promotionLevel * 8 &&
                            employee.experienceYears >= 1 + employee.promotionLevel && (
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

          {tab === 'production' && (
            <>
              <section className="rounded-lg border border-[#94a3b8]/14 bg-[#182231] p-3 space-y-2.5">
                <h3 className="text-sm font-semibold text-[#eef3f8]">Produto na linha</h3>
                <select
                  value={management.currentProduct}
                  onChange={(event) => onChangeProduct(event.target.value as ProductId)}
                  disabled={management.productionSetupRemainingMin > 0}
                  className="min-h-[44px] w-full rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                >
                  {PRODUCT_DEFINITIONS.map((product) => (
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
                      <MiniTag label="Ciclo" value={`${product.cycleMultiplier.toFixed(2)}×`} />
                      <MiniTag label="Qualid." value={`${product.defectMultiplier.toFixed(2)}×`} />
                    </div>
                  )
                )}
                {management.productionSetupRemainingMin > 0 && (
                  <div className="text-xs font-mono text-[#e7b45e]">
                    Setup em andamento · {Math.ceil(management.productionSetupRemainingMin)}m
                  </div>
                )}
              </section>

              <section className="grid grid-cols-3 gap-2">
                {PRODUCT_DEFINITIONS.map((product) => (
                  <Metric
                    key={product.id}
                    label={product.name.split(' ')[0]}
                    value={`${management.finishedGoodsByProduct[product.id] ?? 0} un.`}
                    tone="text-[#70d4a6]"
                  />
                ))}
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
          )}

          {tab === 'maintenance' && (
            <>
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

              <section className="space-y-2">
                {(['press', 'assembly', 'packaging'] as const).map((machineId) => {
                  const machine = machines[machineId];
                  return (
                    <div
                      key={machineId}
                      className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3"
                    >
                      <div className="flex justify-between text-xs text-[#e6edf5]">
                        <strong>{machine.name}</strong>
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
              </section>
            </>
          )}

          {tab === 'development' && (
            <>
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Metric label="Habilidade" value={`${Math.round(management.averageSkill)}%`} tone="text-[#70d4a6]" />
                <Metric label="Conhec." value={`${Math.round(management.averageKnowledge)}%`} tone="text-[#d7e2ee]" />
                <Metric label="Pesquisa" value={`${Math.floor(management.researchPoints)}/100`} tone="text-[#c6a7ed]" />
                <Metric label="Cursos" value={`${management.trainingAssignments.length}`} tone="text-[#e7b45e]" />
              </section>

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

              <section className="rounded-lg border border-[#94a3b8]/14 bg-[#151f2d] p-3 space-y-2.5">
                <h3 className="text-sm font-semibold text-[#eef3f8]">P&D</h3>
                <select
                  value={researchProject}
                  onChange={(e) => setResearchProject(e.target.value as ResearchProjectId)}
                  className="min-h-[44px] w-full rounded-lg border border-[#94a3b8]/20 bg-[#101722] px-3 text-xs text-[#e6edf5]"
                >
                  <option value="cycle_optimization">Otimização de ciclos</option>
                  <option value="defect_prevention">Prevenção de defeitos</option>
                  <option value="preventive_maintenance">Manutenção preventiva</option>
                  <option value="material_efficiency">Eficiência de materiais</option>
                </select>
                <div className="h-1.5 rounded bg-[#0c121b] overflow-hidden">
                  <div
                    className="h-full bg-[#b79adf]"
                    style={{ width: `${management.researchProgress}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onStartResearch(researchProject)}
                  disabled={
                    !management.facilities.some(
                      (f) =>
                        f.type === 'research_office' &&
                        f.constructionRemainingMin <= 0 &&
                        !f.issue
                    ) ||
                    !management.facilities.some(
                      (f) =>
                        f.type === 'rd_lab' &&
                        f.constructionRemainingMin <= 0 &&
                        !f.issue
                    ) ||
                    Boolean(management.activeResearch) ||
                    management.completedResearch.includes(researchProject)
                  }
                  className="w-full min-h-[46px] rounded-lg bg-[#3f3455] text-xs font-bold text-white disabled:opacity-30 cursor-pointer"
                >
                  {management.activeResearch
                    ? 'Em andamento'
                    : management.completedResearch.includes(researchProject)
                      ? 'Concluído'
                      : 'Iniciar projeto'}
                </button>
              </section>
            </>
          )}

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
                            </span>
                            <h4 className="text-[13px] font-semibold text-[#e8eef5] truncate">
                              {offer.partner}
                            </h4>
                            <div className="text-[11px] text-[#93a4b8] truncate">
                              {offer.title}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-xs font-bold text-[#e8eef5]">
                              {offer.units} un.
                            </div>
                            <div className="text-[11px] text-[#70d4a6]">
                              {money(total)}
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
                                + Prazo (3,5%)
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
                      {management.trip.active ? 'Veículo em rota' : 'Veículo no pátio'}
                    </div>
                    {management.trip.active && (
                      <div className="text-xs font-mono text-[#e7b45e]">
                        {Math.max(1, Math.ceil(management.trip.remainingMin))}m restantes
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-xs">
                  <div className="text-[#e6edf5] font-bold">{routeEstimate.durationMin}m</div>
                  <div className="text-[#e7b45e]">{money(routeEstimate.operatingCost)}</div>
                </div>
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
                      <span className="w-6 h-6 grid place-items-center rounded-full bg-[#29384a] text-xs font-mono font-bold text-[#e7b45e]">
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

          {tab === 'accounting' && (
            <>
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Metric label="Caixa" value={money(management.cash)} tone="text-[#f3f6fa]" />
                <Metric label="Receitas" value={money(management.totalRevenue)} tone="text-[#70d4a6]" />
                <Metric label="Despesas" value={money(management.totalExpenses)} tone="text-[#f0a08e]" />
                <Metric
                  label="Resultado"
                  value={money(management.totalRevenue - management.totalExpenses)}
                  tone={
                    management.totalRevenue - management.totalExpenses >= 0
                      ? 'text-[#70d4a6]'
                      : 'text-[#f09a8d]'
                  }
                />
                <Metric label="Folha" value={money(management.totalPayroll)} tone="text-[#e7b45e]" />
                <Metric label="FGTS" value={money(management.totalFgts)} tone="text-[#d7e2ee]" />
                <Metric label="Extras" value={money(management.overtimeCostToday)} tone="text-[#c6a7ed]" />
                <Metric label="Treinam." value={money(management.trainingCostToday)} tone="text-[#70d4a6]" />
              </section>

              <section className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#8d9cb0]">
                  Livro-caixa
                </h3>
                {management.ledger.length === 0 ? (
                  <p className="text-xs text-[#8192a6]">Nenhum lançamento.</p>
                ) : (
                  [...management.ledger].reverse().map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#94a3b8]/12 bg-[#151f2d] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-[#e4ebf3] truncate">
                          {entry.description}
                        </div>
                        <div className="text-[10px] font-mono text-[#8294a9]">
                          {formatShiftTime(entry.timeMin)}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-mono tabular-nums font-bold whitespace-nowrap ${
                          entry.amount >= 0 ? 'text-[#70d4a6]' : 'text-[#f0a08e]'
                        }`}
                      >
                        {entry.amount >= 0 ? '+' : '−'}
                        {money(Math.abs(entry.amount))}
                      </span>
                    </div>
                  ))
                )}
              </section>
            </>
          )}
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
