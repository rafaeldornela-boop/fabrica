import React, { useState } from 'react';
import { formatShiftTime } from '../engine/formatters';
import { estimateContractEtaMin, estimateLogisticsRoute, estimateSeverance, FACILITY_DEFINITIONS, LOGISTICS_STOPS, PRODUCT_DEFINITIONS, STAFF_ROLE_DEFINITIONS, TRAINING_COURSES } from '../engine/factoryManagement';
import { EmployeeRole, FacilityType, InterviewTopic, LogisticsStopId, ManagementState, MaintenanceFallback, MaintenanceProvider, MachineId, MachineState, ProductId, ResearchProjectId, TrainingCourseId } from '../engine/types';

interface ManagementPanelProps {
  management: ManagementState;
  machines: Record<MachineId, MachineState>;
  elapsedMin: number;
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
  onScheduleNightMaintenance: (machineId: MachineId, provider: MaintenanceProvider, fallback: MaintenanceFallback) => void;
  onInterviewCandidate: (candidateId: string, topic: InterviewTopic) => void;
  onStartTraining: (employeeId: string, courseId: TrainingCourseId) => void;
  onPromoteEmployee: (employeeId: string) => void;
  onPayBonus: () => void;
  onAuthorizeOvertime: () => void;
  onStartResearch: (project: ResearchProjectId) => void;
}

const money = (value: number) => `R$ ${Math.round(value).toLocaleString('pt-BR')}`;

const tabStyle = (active: boolean) => `px-3 py-2 rounded-sm text-xs font-semibold transition-colors ${active ? 'bg-[#eba030] text-[#111722]' : 'text-[#aebbc9] hover:bg-[#202b3a]'}`;

export const ManagementPanel: React.FC<ManagementPanelProps> = ({
  management,
  machines,
  elapsedMin,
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
  const [tab, setTab] = useState<'structure' | 'people' | 'production' | 'maintenance' | 'development' | 'contracts' | 'logistics' | 'accounting'>('structure');
  const [hireRole, setHireRole] = useState<EmployeeRole>('operator');
  const [hireShift, setHireShift] = useState<1 | 2 | 3>(1);
  const [candidateId, setCandidateId] = useState('');
  const [trainingEmployeeId, setTrainingEmployeeId] = useState('EMP-001');
  const [trainingCourse, setTrainingCourse] = useState<TrainingCourseId>('machine_operation');
  const [researchProject, setResearchProject] = useState<ResearchProjectId>('cycle_optimization');
  const [maintenanceMachine, setMaintenanceMachine] = useState<MachineId>('press');
  const [maintenanceProvider, setMaintenanceProvider] = useState<MaintenanceProvider>('internal');
  const [maintenanceFallback, setMaintenanceFallback] = useState<MaintenanceFallback>('manual');
  const expansionCost = management.expansionLevel === 0 ? 9200 : 14800;
  const selectedCandidate = management.candidates.find((candidate) => candidate.id === (candidateId || management.candidates[0]?.id)) ?? management.candidates[0];
  const activeContracts = management.contracts.filter((contract) => contract.status === 'active');
  const routeEstimate = estimateLogisticsRoute(management);
  const absoluteNow = management.totalElapsedMin + elapsedMin;
  const minutesToShiftEnd = 480 - (elapsedMin % 480);
  const overtimeWindowOpen = minutesToShiftEnd > 0 && minutesToShiftEnd <= 120;
  const hasSpareMachine = management.facilities.some((facility) => facility.type === 'spare_machine' && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0 && !facility.issue);
  const nightWindow = Math.max(0, 3 - management.shiftCount) * 480;
  const requiredDepartmentByRole: Partial<Record<EmployeeRole, FacilityType>> = {
    manager: 'admin_office', hr: 'hr_office', sales: 'sales_office', researcher: 'research_office',
    quality: 'quality_lab', marketer: 'marketing_office', engineer: 'rd_lab', trainer: 'training_center',
  };
  const requiredDepartment = requiredDepartmentByRole[hireRole];
  const departmentReady = !requiredDepartment || management.facilities.some((facility) => facility.type === requiredDepartment && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0 && !facility.issue);

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-[#05080d]/65 p-2 sm:p-5" role="dialog" aria-modal="true" aria-label="Gestão da fábrica">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-md border border-[#94a3b8]/25 bg-[#111823] shadow-[0_24px_80px_rgba(0,0,0,.7)] flex flex-col">
        <header className="px-4 sm:px-5 py-3 border-b border-[#94a3b8]/16 flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="font-mono text-[10px] tracking-[.18em] text-[#eba030]">CENTRAL DE OPERAÇÕES</div>
            <h2 className="text-lg sm:text-xl font-bold text-[#f3f6fa]">Gestão da fábrica</h2>
            <p className="text-[11px] text-[#8fa0b4]">Dia {management.companyDay} · obras, equipe e contratos seguem enquanto a produção continua.</p>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-sm bg-[#202b3a] text-[#dbe4ee] hover:bg-[#2b394c]" aria-label="Fechar gestão">✕</button>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-4 sm:px-5 py-3 border-b border-[#94a3b8]/12 shrink-0">
          <Metric label="Caixa" value={money(management.cash)} tone="text-[#f3f6fa]" />
          <Metric label="Matéria-prima" value={`${management.rawMaterial} / ${management.facilities.some((f) => f.type === 'warehouse' && f.constructionRemainingMin <= 0) ? 320 : 210}`} tone="text-[#d7e2ee]" />
          <Metric label="Produto acabado" value={`${management.finishedGoods} cx.`} tone="text-[#70d4a6]" />
          <Metric label="Produtividade" value={`${Math.round(management.productivityMultiplier * 100)}%`} tone="text-[#eba030]" />
        </div>
        <div className="grid grid-cols-2 gap-2 px-4 sm:px-5 pb-3 border-b border-[#94a3b8]/12 shrink-0">
          <Metric label="Equipe ativa" value={`${management.employees.filter((employee) => employee.active).length} pessoas`} tone="text-[#d7e2ee]" />
          <Metric label="Escala atual" value={`${management.activeShift}/${management.shiftCount} turnos · ${management.operatorsOnDuty}/3 operadores`} tone={management.operatorsOnDuty < 3 ? 'text-[#f59a7a]' : 'text-[#70d4a6]'} />
        </div>

        <nav className="flex gap-1 px-4 sm:px-5 py-2 border-b border-[#94a3b8]/12 shrink-0 overflow-x-auto" aria-label="Áreas de gestão">
          <button aria-label="Estrutura" title="Estrutura" className={tabStyle(tab === 'structure')} onClick={() => setTab('structure')}>🏭 Estrutura</button>
          <button aria-label="Pessoas" title="Pessoas" className={tabStyle(tab === 'people')} onClick={() => setTab('people')}>👥 Pessoas</button>
          <button aria-label="Produção" title="Produção" className={tabStyle(tab === 'production')} onClick={() => setTab('production')}>⚙️ Linha</button>
          <button aria-label="Manutenção" title="Manutenção" className={tabStyle(tab === 'maintenance')} onClick={() => setTab('maintenance')}>🔧 Manutenção</button>
          <button aria-label="Desenvolvimento" title="Desenvolvimento" className={tabStyle(tab === 'development')} onClick={() => setTab('development')}>🎓 Desenvolvimento</button>
          <button aria-label="Contratos" title="Contratos" className={tabStyle(tab === 'contracts')} onClick={() => setTab('contracts')}>📄 Contratos {activeContracts.length > 0 && <span className="ml-1 opacity-70">{activeContracts.length}</span>}</button>
          <button aria-label="Logística" title="Logística" className={tabStyle(tab === 'logistics')} onClick={() => setTab('logistics')}>🚚 Logística</button>
          <button aria-label="Contabilidade" title="Contabilidade" className={tabStyle(tab === 'accounting')} onClick={() => setTab('accounting')}>💰 Caixa</button>
        </nav>

        <div className="overflow-y-auto industrial-scroll px-4 sm:px-5 py-4 space-y-4">
          {tab === 'structure' && (
            <>
              <section className="rounded-sm border border-[#94a3b8]/16 bg-[#182231] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#eef3f8]">Terreno industrial · módulo {management.expansionLevel}/2</h3>
                    <p className="mt-1 text-xs text-[#9caec1]">Amplie a planta para liberar departamentos e áreas operacionais. Cada módulo leva horas de obra e só libera espaço quando fica pronto.</p>
                  </div>
                  <button onClick={onExpand} disabled={management.expansionLevel >= 2 || management.expansionRemainingMin > 0 || management.cash < expansionCost} className="shrink-0 px-3 py-2 rounded-sm bg-[#26374a] hover:bg-[#344b64] disabled:opacity-35 text-xs font-semibold text-white">{management.expansionRemainingMin > 0 ? `Em obra · ${Math.ceil(management.expansionRemainingMin)} min` : management.expansionLevel >= 2 ? 'Área máxima' : `Expandir · ${money(expansionCost)}`}</button>
                </div>
                <div className="mt-3 h-1.5 rounded bg-[#0c121b] overflow-hidden"><div className="h-full bg-[#eba030]" style={{ width: `${Math.min(100, ((management.expansionLevel + (management.expansionRemainingMin > 0 ? 0.3 : 0)) / 2) * 100)}%` }} /></div>
              </section>

              <section>
                <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-semibold text-[#eef3f8]">Construir instalação</h3><span className="text-[10px] text-[#8394a8]">Cada tipo tem efeito próprio</span></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FACILITY_DEFINITIONS.map((facility) => {
                    const count = management.facilities.filter((item) => item.type === facility.type).length;
                    const repeatable = facility.type === 'vending' || facility.type === 'warehouse' || facility.type === 'loading_dock';
                    const limitReached = repeatable ? count >= 2 : count >= 1;
                    const locked = management.expansionLevel < (count > 0 && repeatable ? 2 : facility.expansionRequired);
                    const disabled = limitReached || locked || management.cash < facility.cost;
                    return (
                      <article key={facility.type} className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div><h4 className="text-[13px] font-semibold text-[#e9eff6]">{({locker_room:'🧥',cafeteria:'☕',rest_area:'🛋️',vending:'🥪',admin_office:'🗂️',warehouse:'📦',loading_dock:'🚚',hr_office:'👥',sales_office:'🤝',research_office:'🔬',quality_lab:'🧪',marketing_office:'📣',rd_lab:'⚗️',training_center:'🎓',recreation_area:'🎯',spare_machine:'⚙️'} as Record<string,string>)[facility.type]} {facility.name}</h4><p className="mt-1 text-[11px] leading-relaxed text-[#91a2b5]">{facility.description}</p></div>
                          <span className="text-[10px] font-mono text-[#e7b45e] whitespace-nowrap">+{Math.round(facility.productivityBonus * 100)}%</span>
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <div className="text-[10px] text-[#8092a8]">{locked ? `Exige módulo ${count > 0 && repeatable ? 2 : facility.expansionRequired}` : `${facility.buildMinutes} min de obra`} · {money(facility.cost)}</div>
                          <button disabled={disabled} onClick={() => onBuild(facility.type)} className="px-3 py-1.5 rounded-sm bg-[#26374a] hover:bg-[#344b64] disabled:opacity-30 text-[11px] font-semibold text-white">{limitReached ? 'Limite' : locked ? 'Bloqueado' : count > 0 ? 'Construir 2º' : 'Construir'}</button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              <section>
                <h3 className="text-sm font-semibold text-[#eef3f8] mb-2">Instalações existentes</h3>
                {management.facilities.length === 0 ? <p className="text-xs text-[#8192a6]">Nenhuma instalação adicional construída.</p> : <div className="space-y-2">
                  {management.facilities.map((facility) => (
                    <div key={facility.id} className="flex items-center justify-between gap-3 rounded-sm border border-[#94a3b8]/12 bg-[#151f2d] p-2.5">
                      <div className="min-w-0"><div className="text-xs font-semibold text-[#e6edf5]">{facility.name}</div><div className="text-[10px] text-[#90a1b5]">{facility.constructionRemainingMin > 0 ? `Em obras · ${Math.ceil(facility.constructionRemainingMin)} min restantes` : facility.repairRemainingMin > 0 ? `Em reparo · ${Math.ceil(facility.repairRemainingMin)} min restantes` : facility.issue || `Condição ${Math.round(facility.condition)}%`}</div></div>
                      {facility.issue && facility.repairRemainingMin <= 0 && <button onClick={() => onResolveFacilityIssue(facility.id)} className="shrink-0 px-2.5 py-1.5 bg-[#694326] hover:bg-[#80522d] text-[10px] text-white rounded-sm">Resolver · R$ 300</button>}
                    </div>
                  ))}
                </div>}
              </section>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                <h3 className="text-sm font-semibold text-[#eef3f8] mb-2">Departamentos em operação</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] text-[#aab9c9]">
                  {(['hr_office','sales_office','research_office','quality_lab','marketing_office','rd_lab','training_center','recreation_area'] as const).map((type) => <div key={type} className="rounded-sm bg-[#101722] p-2"><div className="text-[#e6edf5]">{({hr_office:'RH',sales_office:'Vendas',research_office:'Pesquisa',quality_lab:'Qualidade',marketing_office:'Marketing',rd_lab:'P&D',training_center:'Treinamento',recreation_area:'Lazer'} as const)[type]}</div><div className={management.facilities.some((facility) => facility.type === type && facility.constructionRemainingMin <= 0 && !facility.issue) ? 'text-[#70d4a6]' : 'text-[#8294a9]'}>{management.facilities.some((facility) => facility.type === type && facility.constructionRemainingMin <= 0 && !facility.issue) ? 'Operacional' : 'Não disponível'}</div></div>)}
                </div>
              </section>
              <section className="grid grid-cols-2 gap-2">
                <Metric label="Moral da equipe" value={`${Math.round(management.workerMorale)}%`} tone="text-[#70d4a6]" />
                <Metric label="Fadiga acumulada" value={`${Math.round(management.workerFatigue)}%`} tone="text-[#e7b45e]" />
                <Metric label="Fila administrativa" value={`${Math.round(management.adminBacklog)}%`} tone={management.adminBacklog > 60 ? 'text-[#f59a7a]' : 'text-[#d7e2ee]'} />
                <Metric label="Reputação" value={`${Math.round(management.reputation)}/100`} tone="text-[#d7e2ee]" />
              </section>
            </>
          )}


          {tab === 'production' && (
            <>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#182231] p-3">
                <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-[#eef3f8]">Configuração da linha</h3><p className="mt-1 text-[10px] text-[#92a4b8]">Trocar produto exige ferramentas, regulagem e tempo de preparação. O estoque dos lotes anteriores fica separado.</p></div><span className="text-xl">⚙️</span></div>
                <select value={management.currentProduct} onChange={(event) => onChangeProduct(event.target.value as ProductId)} disabled={management.productionSetupRemainingMin > 0} className="mt-3 w-full rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-3 py-2 text-xs text-[#e6edf5]">
                  {PRODUCT_DEFINITIONS.map((product) => <option key={product.id} value={product.id}>{product.name} · {money(product.unitPrice)}/un.</option>)}
                </select>
                {PRODUCT_DEFINITIONS.filter((product) => product.id === management.currentProduct).map((product) => <div key={product.id} className="mt-2 rounded bg-[#101722] p-2 text-[10px] text-[#93a6ba]"><div className="text-[#e8eef5]">{product.name}</div><div>{product.description}</div><div className="mt-1">Matéria-prima: {product.materialPerUnit.toFixed(2)} · ciclo: {product.cycleMultiplier.toFixed(2)}× · exigência de qualidade: {product.defectMultiplier.toFixed(2)}×</div></div>)}
                {management.productionSetupRemainingMin > 0 && <div className="mt-2 text-[11px] text-[#e7b45e]">🛠 Preparando a linha · {Math.ceil(management.productionSetupRemainingMin)} min restantes</div>}
              </section>
              <section>
                <h3 className="mb-2 text-sm font-semibold text-[#eef3f8]">Estoque por produto</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">{PRODUCT_DEFINITIONS.map((product) => <div key={product.id} className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3"><div className="text-[10px] text-[#93a4b8]">{product.name}</div><div className="mt-1 text-lg font-mono font-bold text-[#70d4a6]">{management.finishedGoodsByProduct[product.id] ?? 0} <span className="text-[10px] font-normal">un.</span></div></div>)}</div>
              </section>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3"><h3 className="mb-2 text-sm font-semibold text-[#eef3f8]">Previsão dos contratos de venda</h3>
                {activeContracts.filter((contract) => contract.kind === 'sale').length === 0 ? <p className="text-xs text-[#8192a6]">Nenhum pedido ativo. Assine um contrato comercial para acompanhar a previsão.</p> : activeContracts.filter((contract) => contract.kind === 'sale').map((contract) => { const eta = estimateContractEtaMin(management, contract); const remaining = Math.max(0, contract.deadlineMin - absoluteNow); const product = PRODUCT_DEFINITIONS.find((item) => item.id === contract.productId); const hasRoute = management.route.includes(contract.routeStop); return <div key={contract.id} className="border-b border-[#94a3b8]/10 py-2 last:border-0"><div className="flex justify-between gap-2 text-xs text-[#e7edf5]"><strong>{contract.partner}</strong><span>{contract.deliveredUnits}/{contract.units}</span></div><div className="mt-1 text-[10px] text-[#94a6ba]">{product?.name} · { !hasRoute ? 'sem rota de entrega configurada' : eta <= remaining ? 'previsão dentro do prazo' : `${Math.floor((eta - remaining) / 60)}h ${Math.ceil((eta - remaining) % 60)}min de atraso previsto`}</div><div className="mt-1 text-[10px] text-[#8799ad]">{hasRoute ? `Produção + logística: ${eta} min` : `Produção estimada: ${Math.ceil(eta)} min`} · prazo restante: {Math.ceil(remaining)} min</div></div>; })}
              </section>
            </>
          )}

          {tab === 'maintenance' && (
            <>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#182231] p-3"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-[#eef3f8]">Janela de manutenção noturna</h3><span className="text-xl">🌙</span></div><p className="mt-1 text-[10px] text-[#92a4b8]">Janela disponível entre jornadas: {Math.floor(nightWindow / 60)}h. Operar três turnos elimina a janela noturna; reparos prolongados reduzem a produção.</p>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select value={maintenanceMachine} onChange={(event) => setMaintenanceMachine(event.target.value as MachineId)} className="rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-2 py-2 text-xs text-[#e6edf5]"><option value="press">Prensa P-01</option><option value="assembly">Montagem M-02</option><option value="packaging">Embalagem E-03</option></select>
                  <select value={maintenanceProvider} onChange={(event) => setMaintenanceProvider(event.target.value as MaintenanceProvider)} className="rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-2 py-2 text-xs text-[#e6edf5]"><option value="internal">Equipe interna</option><option value="outsourced">Terceirizada</option></select>
                  <select value={maintenanceFallback} onChange={(event) => setMaintenanceFallback(event.target.value as MaintenanceFallback)} className="rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-2 py-2 text-xs text-[#e6edf5]"><option value="stop">Parar a linha</option><option value="manual">Operação manual</option><option value="backup" disabled={!hasSpareMachine}>Máquina reserva antiga</option></select>
                </div>
                <button onClick={() => onScheduleNightMaintenance(maintenanceMachine, maintenanceProvider, maintenanceFallback)} disabled={nightWindow <= 0 || management.pendingNightMaintenance.some((job) => job.machineId === maintenanceMachine) || (maintenanceFallback === 'backup' && !hasSpareMachine) || management.cash < (maintenanceProvider === 'outsourced' ? 980 : management.employees.some((employee) => employee.active && employee.shift === management.activeShift && employee.role === 'mechanic') ? 340 : 620)} className="mt-2 w-full rounded-sm bg-[#3b4c62] py-2.5 text-xs font-bold text-white disabled:opacity-30">{nightWindow <= 0 ? 'Sem janela noturna na escala de 3 turnos' : 'Agendar para a próxima noite'}</button>
                {management.pendingNightMaintenance.length > 0 && <div className="mt-2 space-y-1">{management.pendingNightMaintenance.map((job) => <div key={job.machineId} className="rounded bg-[#101722] p-2 text-[10px] text-[#aebed0]">{job.machineId === 'press' ? 'P-01' : job.machineId === 'assembly' ? 'M-02' : 'E-03'} · {job.provider === 'internal' ? 'Equipe interna' : 'Terceirizada'} · {job.fallback === 'manual' ? 'manual' : job.fallback === 'backup' ? 'máquina reserva' : 'linha parada'}</div>)}</div>}
              </section>
              <section><h3 className="mb-2 text-sm font-semibold text-[#eef3f8]">Condição dos equipamentos</h3><div className="space-y-2">{(['press','assembly','packaging'] as const).map((machineId) => { const machine = machines[machineId]; return <div key={machineId} className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3"><div className="flex justify-between gap-2 text-xs text-[#e6edf5]"><strong>{machine.name}</strong><span className="text-[#e7b45e]">{Math.round(machine.wear)}% desgaste</span></div><div className="mt-1 h-1 rounded bg-[#0c121b]"><div className="h-full bg-[#e7b45e]" style={{width:`${Math.max(0, Math.min(100, machine.wear))}%`}} /></div><div className="mt-1 text-[10px] text-[#8ea1b6]">{machine.status === 'MAINTENANCE' ? `Em manutenção · ${Math.ceil(machine.downtimeRemainingMin)} min` : machine.status === 'RUNNING' ? 'Em operação' : machine.status === 'ADJUSTING' ? 'Preparação ou ajuste' : 'Operação afetada'}</div></div>; })}</div></section>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3"><h3 className="mb-2 text-sm font-semibold text-[#eef3f8]">Cobertura alternativa durante reparos</h3><div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px] text-[#aebed0]"><div className="rounded bg-[#101722] p-2">🛑 Parada total<br/><span className="text-[#8497ac]">Sem produção no equipamento afetado</span></div><div className="rounded bg-[#101722] p-2">🧰 Trabalho manual<br/><span className="text-[#8497ac]">Ritmo menor e mais chance de erro</span></div><div className="rounded bg-[#101722] p-2">⚙️ Máquina antiga<br/><span className="text-[#8497ac]">Exige reserva construída; capacidade parcial</span></div></div></section>
            </>
          )}

          {tab === 'people' && (
            <>
              <section className="rounded-sm border border-[#94a3b8]/16 bg-[#182231] p-3">
                <div className="flex items-start justify-between gap-3">
                  <div><h3 className="text-sm font-semibold text-[#eef3f8]">Jornada da fábrica</h3><p className="mt-1 text-xs text-[#9caec1]">Cada turno tem oito horas. A escala é independente e a folha é lançada ao fechamento de cada turno.</p></div>
                  <span className="text-[10px] text-[#e7b45e]">Turno {management.activeShift}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {([1, 2, 3] as const).map((count) => <button key={count} disabled={count < management.activeShift || management.employees.some((employee) => employee.active && employee.shift > count)} onClick={() => onSetShiftCount(count)} className={`py-2 rounded-sm border text-xs font-semibold disabled:opacity-25 ${management.shiftCount === count ? 'border-[#eba030] bg-[#3b3021] text-[#f4c878]' : 'border-[#94a3b8]/18 bg-[#151f2d] text-[#b5c3d2] hover:bg-[#243246]'}`}>{count} turno{count > 1 ? 's' : ''}</button>)}
                </div>
                <div className="mt-3 text-[10px] leading-relaxed text-[#8799ad]">Operação de 8, 16 ou 24 horas. Para manter a produção plena, contrate três operadores para cada turno. Turnos sem cobertura reduzem a capacidade da linha.</div>
                <div className="grid grid-cols-2 gap-2 mt-3"><button onClick={onPayBonus} disabled={management.cash < management.employees.filter((employee) => employee.active && employee.shift === management.activeShift).length * 65} className="py-2 rounded-sm bg-[#3b3021] border border-[#eba030]/30 text-[11px] font-semibold text-[#f1c576] disabled:opacity-30">Bonificar equipe · {money(management.employees.filter((employee) => employee.active && employee.shift === management.activeShift).length * 65)}</button><button onClick={onAuthorizeOvertime} disabled={management.overtimeUntilMin > absoluteNow || management.cash < 1 || !overtimeWindowOpen} title={!overtimeWindowOpen ? 'Disponível nas duas horas finais do turno' : 'A equipe ficará por até duas horas após o fim normal do turno'} className="py-2 rounded-sm bg-[#302b42] border border-[#aa95d5]/30 text-[11px] font-semibold text-[#cab8ef] disabled:opacity-30">{management.overtimeUntilMin > absoluteNow ? `Hora extra ativa · ${Math.ceil(management.overtimeUntilMin - absoluteNow)} min` : overtimeWindowOpen ? 'Autorizar 2h extras' : 'Hora extra · últimas 2h'}</button></div>
              </section>

              <section>
                <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-semibold text-[#eef3f8]">Escala por turno</h3><span className="text-[10px] text-[#8394a8]">Equipe necessária: 3 operadores</span></div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {([1, 2, 3] as const).slice(0, management.shiftCount).map((shift) => {
                    const roster = management.employees.filter((employee) => employee.active && employee.shift === shift);
                    const operators = roster.filter((employee) => employee.role === 'operator').length;
                    return <div key={shift} className={`rounded-sm border p-3 ${management.activeShift === shift ? 'border-[#eba030]/50 bg-[#30291f]' : 'border-[#94a3b8]/14 bg-[#151f2d]'}`}>
                      <div className="flex justify-between items-center"><span className="text-xs font-semibold text-[#e8eef5]">Turno {shift}</span><span className="text-[10px] text-[#92a5ba]">{roster.length} pessoas</span></div>
                      <div className={`mt-2 text-sm font-mono font-bold ${operators >= 3 ? 'text-[#70d4a6]' : 'text-[#f59a7a]'}`}>{operators}/3 operadores</div>
                      <div className="mt-1 text-[10px] text-[#8799ad]">{roster.filter((employee) => employee.role === 'mechanic').length} mec. · {roster.filter((employee) => employee.role === 'supervisor').length} sup. · {roster.filter((employee) => employee.role === 'manager').length} ger. · {roster.filter((employee) => employee.role === 'cleaner').length} limp. · {roster.filter((employee) => !['operator','mechanic','supervisor','manager','cleaner'].includes(employee.role)).length} administrativos</div>
                    </div>;
                  })}
                </div>
              </section>

              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                <h3 className="text-sm font-semibold text-[#eef3f8] mb-2">Contratar funcionário</h3>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-2">
                  <select value={hireRole} onChange={(event) => setHireRole(event.target.value as EmployeeRole)} className="min-w-0 rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-3 py-2 text-xs text-[#e6edf5]">
                    {STAFF_ROLE_DEFINITIONS.map((role) => <option key={role.role} value={role.role}>{role.name} · {money(role.salaryPerShift)}/turno</option>)}
                  </select>
                  <select value={hireShift} onChange={(event) => setHireShift(Number(event.target.value) as 1 | 2 | 3)} className="rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-3 py-2 text-xs text-[#e6edf5]">
                    {([1, 2, 3] as const).slice(0, management.shiftCount).map((shift) => <option key={shift} value={shift}>Turno {shift}</option>)}
                  </select>
                </div>
                <select value={selectedCandidate?.id ?? ''} onChange={(event) => setCandidateId(event.target.value)} className="mt-2 w-full rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-3 py-2 text-xs text-[#e6edf5]">
                  {management.candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} · perfil {candidate.preferredRole === hireRole ? 'compatível' : 'diversificado'}</option>)}
                </select>
                {selectedCandidate && <div className="mt-2 rounded-sm bg-[#101722] p-2.5"><div className="text-[11px] font-semibold text-[#e6edf5]">{selectedCandidate.name} · {selectedCandidate.experienceYears.toFixed(1)} ano(s) declarados</div><div className="mt-1 flex flex-wrap gap-1">{(['experience','problem_solving','teamwork','pressure'] as InterviewTopic[]).map((topic) => <button key={topic} onClick={() => onInterviewCandidate(selectedCandidate.id, topic)} disabled={selectedCandidate.interviewed.includes(topic)} className="px-2 py-1 rounded-sm bg-[#26374a] text-[9px] text-[#b9c8d8] disabled:opacity-35">{topic === 'experience' ? 'Experiência' : topic === 'problem_solving' ? 'Problemas' : topic === 'teamwork' ? 'Equipe' : 'Pressão'}</button>)}</div>{selectedCandidate.interviewed.map((topic) => <p key={topic} className="mt-1 text-[10px] leading-relaxed text-[#9fb0c3]">{selectedCandidate.revealed[topic]}</p>)}</div>}
                <p className="mt-2 text-[10px] leading-relaxed text-[#8799ad]">{STAFF_ROLE_DEFINITIONS.find((role) => role.role === hireRole)?.description} Admissão: 35% do salário por turno. Cada pergunta da entrevista consome 4 minutos de operação.</p>
                {!departmentReady && <p className="mt-1 text-[10px] text-[#e7b45e]">Construa e coloque em operação o departamento correspondente antes de contratar esta função.</p>}
                <button onClick={() => selectedCandidate && onHireEmployee(hireRole, hireShift, selectedCandidate.id)} disabled={!selectedCandidate || !departmentReady || management.cash < Math.ceil((STAFF_ROLE_DEFINITIONS.find((role) => role.role === hireRole)?.salaryPerShift ?? 0) * 0.35)} className="mt-2 w-full py-2.5 rounded-sm bg-[#2d604d] hover:bg-[#37755d] disabled:opacity-30 text-xs font-bold text-white">{departmentReady ? `Contratar ${selectedCandidate?.name ?? 'candidato'} para o turno ${hireShift}` : 'Departamento não disponível'}</button>
              </section>

              <section>
                <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-semibold text-[#eef3f8]">Quadro de funcionários</h3><span className="text-[10px] text-[#8394a8]">Salário por turno</span></div>
                <div className="space-y-2">
                  {management.employees.filter((employee) => employee.active).map((employee) => {
                    const role = STAFF_ROLE_DEFINITIONS.find((item) => item.role === employee.role);
                    const severance = estimateSeverance(employee);
                    return <article key={employee.id} className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                      <div className="flex items-start justify-between gap-2"><div><div className="text-xs font-semibold text-[#e6edf5]">{employee.name}</div><div className="text-[10px] text-[#9aabbe]">{role?.name} · Turno {employee.shift}{employee.linkedWorkerId ? ' · Operador da linha' : ''}</div></div><div className="text-right"><div className="text-xs font-mono font-semibold text-[#e7b45e]">{money(employee.salaryPerShift)}</div><div className="text-[9px] text-[#8294a9]">{employee.shiftsWorked} turno(s) pagos</div></div></div>
                      <div className="mt-2 grid grid-cols-3 gap-1 text-[9px] text-[#8fa2b7]"><span>Exp. {employee.experienceYears.toFixed(1)}a</span><span>Conhec. {Math.round(employee.knowledge)}%</span><span>Habilidade {Math.round(employee.skill)}%</span></div>
                      {employee.certifications.length > 0 && <div className="mt-1 text-[9px] text-[#70d4a6]">{employee.certifications.join(' · ')}</div>}
                      {(() => {
                        const recentWarnings = (employee.warnings ?? []).filter((time) => absoluteNow - time <= 10080).length;
                        const canResolveHr = management.facilities.some((facility) => facility.type === 'hr_office' && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0 && !facility.issue) && management.employees.some((person) => person.active && person.shift === management.activeShift && person.role === 'hr');
                        return <>
                          <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[10px] text-[#8294a9]">FGTS: {money(employee.fgtsBalance)} · nível {employee.promotionLevel + 1} · ⚠️ {recentWarnings}/3</span><div className="flex flex-wrap justify-end gap-1">{employee.promotionLevel < 3 && employee.skill >= 62 + employee.promotionLevel * 8 && employee.experienceYears >= 1 + employee.promotionLevel && <button onClick={() => onPromoteEmployee(employee.id)} className="px-2.5 py-1.5 rounded-sm bg-[#31455a] text-[10px] font-semibold text-[#d7e7f5]">⬆ Promover</button>}<button onClick={() => onWarnEmployee(employee.id)} className="px-2.5 py-1.5 rounded-sm bg-[#4a3b27] text-[10px] font-semibold text-[#f1cb82]">⚠ Advertir</button><button disabled={recentWarnings < 3} onClick={() => onDismissEmployee(employee.id, 'just_cause')} title="Exige três advertências formais nos últimos sete dias" className="px-2.5 py-1.5 rounded-sm border border-[#a85f55]/40 text-[10px] font-semibold text-[#f09a8d] disabled:opacity-25">Justa causa</button><button onClick={() => onDismissEmployee(employee.id, 'without_cause')} title={`Demissão sem justa causa. Estimativa de rescisão: ${money(severance)}`} className="px-2.5 py-1.5 rounded-sm border border-[#a85f55]/40 text-[10px] font-semibold text-[#f09a8d] hover:bg-[#4a2828]">Sem justa causa · {money(severance)}</button></div></div>
                          {employee.hrCaseOpen && <div className="mt-2 flex items-center justify-between gap-2 rounded bg-[#302b42] p-2"><span className="text-[10px] text-[#d9c9f3]">Caso aberto no RH</span><button disabled={!canResolveHr} onClick={() => onResolveEmployeeHR(employee.id)} className="rounded bg-[#66508a] px-2 py-1 text-[10px] text-white disabled:opacity-30">Encaminhar ao RH · R$ 120</button></div>}
                        </>;
                      })()}
                    </article>;
                  })}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-[#7f91a6]">Rescisão de gameplay: multa de 40% do FGTS acumulado + um turno de aviso prévio. É uma simplificação para o jogo, não uma calculadora trabalhista.</p>
              </section>
            </>
          )}

          {tab === 'development' && (
            <>
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Metric label="Habilidade média" value={`${Math.round(management.averageSkill)}%`} tone="text-[#70d4a6]" />
                <Metric label="Conhecimento médio" value={`${Math.round(management.averageKnowledge)}%`} tone="text-[#d7e2ee]" />
                <Metric label="Pontos de pesquisa" value={`${Math.floor(management.researchPoints)}/100`} tone="text-[#c6a7ed]" />
                <Metric label="Cursos ativos" value={`${management.trainingAssignments.length}`} tone="text-[#e7b45e]" />
              </section>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                <h3 className="text-sm font-semibold text-[#eef3f8] mb-2">Treinamento e qualificação</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select value={trainingEmployeeId} onChange={(event) => setTrainingEmployeeId(event.target.value)} className="rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-3 py-2 text-xs text-[#e6edf5]">{management.employees.filter((employee) => employee.active).map((employee) => <option key={employee.id} value={employee.id}>{employee.name} · {STAFF_ROLE_DEFINITIONS.find((role) => role.role === employee.role)?.name}</option>)}</select>
                  <select value={trainingCourse} onChange={(event) => setTrainingCourse(event.target.value as TrainingCourseId)} className="rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-3 py-2 text-xs text-[#e6edf5]">{TRAINING_COURSES.map((course) => <option key={course.id} value={course.id}>{course.name} · {course.durationMin} min</option>)}</select>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-[#8799ad]">{TRAINING_COURSES.find((course) => course.id === trainingCourse)?.description} O funcionário fica fora da linha durante o curso. O centro de treinamento reduz o tempo e permite três cursos simultâneos.</p>
                <button onClick={() => onStartTraining(trainingEmployeeId, trainingCourse)} disabled={!trainingEmployeeId || management.trainingAssignments.some((item) => item.employeeId === trainingEmployeeId)} className="mt-2 w-full py-2.5 rounded-sm bg-[#2d604d] text-xs font-bold text-white disabled:opacity-30">Matricular · {money(TRAINING_COURSES.find((course) => course.id === trainingCourse)?.cost ?? 0)}</button>
                {management.trainingAssignments.length > 0 && <div className="mt-3 space-y-2">{management.trainingAssignments.map((item) => <div key={item.id} className="rounded-sm bg-[#101722] p-2"><div className="flex justify-between gap-2 text-[10px] text-[#dce5ef]"><span>{management.employees.find((employee) => employee.id === item.employeeId)?.name} · {item.courseName}</span><span>{Math.ceil(item.remainingMin)} min</span></div><div className="mt-1 h-1 rounded bg-[#263445]"><div className="h-full bg-[#70d4a6]" style={{ width: `${Math.max(0, (1 - item.remainingMin / item.durationMin) * 100)}%` }} /></div></div>)}</div>}
              </section>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                <h3 className="text-sm font-semibold text-[#eef3f8] mb-1">Pesquisa e desenvolvimento</h3>
                <p className="text-[10px] text-[#8799ad]">Exige Divisão de Pesquisas, laboratório de P&D e profissionais alocados. Projetos concluídos permanecem ativos nos próximos dias.</p>
                <select value={researchProject} onChange={(event) => setResearchProject(event.target.value as ResearchProjectId)} className="mt-2 w-full rounded-sm border border-[#94a3b8]/18 bg-[#101722] px-3 py-2 text-xs text-[#e6edf5]">
                  <option value="cycle_optimization">Otimização de ciclos · + produtividade</option><option value="defect_prevention">Prevenção de defeitos · + qualidade</option><option value="preventive_maintenance">Manutenção preventiva · - desgaste</option><option value="material_efficiency">Eficiência de materiais · + rendimento</option>
                </select>
                <div className="mt-2 h-1.5 rounded bg-[#0c121b] overflow-hidden"><div className="h-full bg-[#b79adf]" style={{ width: `${management.researchProgress}%` }} /></div>
                <button onClick={() => onStartResearch(researchProject)} disabled={!management.facilities.some((facility) => facility.type === 'research_office' && facility.constructionRemainingMin <= 0 && !facility.issue) || !management.facilities.some((facility) => facility.type === 'rd_lab' && facility.constructionRemainingMin <= 0 && !facility.issue) || !!management.activeResearch || management.completedResearch.includes(researchProject)} className="mt-2 w-full py-2.5 rounded-sm bg-[#3f3455] text-xs font-bold text-white disabled:opacity-30">{management.activeResearch ? 'Projeto em andamento' : management.completedResearch.includes(researchProject) ? 'Projeto concluído' : 'Iniciar projeto'}</button>
                {management.completedResearch.length > 0 && <div className="mt-2 text-[10px] text-[#70d4a6]">Concluídos: {management.completedResearch.map((project) => ({ cycle_optimization: 'Otimização de ciclos', defect_prevention: 'Prevenção de defeitos', preventive_maintenance: 'Manutenção preventiva', material_efficiency: 'Eficiência de materiais' }[project])).join(' · ')}</div>}
              </section>
            </>
          )}

          {tab === 'accounting' && (
            <>
              <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Metric label="Receitas acumuladas" value={money(management.totalRevenue)} tone="text-[#70d4a6]" />
                <Metric label="Despesas acumuladas" value={money(management.totalExpenses)} tone="text-[#f0a08e]" />
                <Metric label="Folha paga" value={money(management.totalPayroll)} tone="text-[#e7b45e]" />
                <Metric label="FGTS depositado" value={money(management.totalFgts)} tone="text-[#d7e2ee]" />
                <Metric label="Horas extras" value={money(management.overtimeCostToday)} tone="text-[#c6a7ed]" />
                <Metric label="Bônus pagos" value={money(management.bonusPaidToday)} tone="text-[#e7b45e]" />
                <Metric label="Treinamentos" value={money(management.trainingCostToday)} tone="text-[#70d4a6]" />
              </section>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                <div className="flex justify-between items-center"><h3 className="text-sm font-semibold text-[#eef3f8]">Resultado operacional</h3><span className={`text-sm font-mono font-bold ${management.totalRevenue - management.totalExpenses >= 0 ? 'text-[#70d4a6]' : 'text-[#f09a8d]'}`}>{money(management.totalRevenue - management.totalExpenses)}</span></div>
                <div className="mt-2 text-[10px] text-[#8da0b5]">Caixa atual: <strong className={management.cash >= 0 ? 'text-[#e6edf5]' : 'text-[#f09a8d]'}>{money(management.cash)}</strong> · Saídas incluem folha, FGTS, utilidades, compras, investimentos, logística e rescisões.</div>
              </section>
              <section>
                <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-semibold text-[#eef3f8]">Livro-caixa</h3><span className="text-[10px] text-[#8394a8]">Lançamentos mais recentes</span></div>
                {management.ledger.length === 0 ? <p className="text-xs text-[#8192a6]">Nenhum lançamento.</p> : <div className="space-y-1.5">
                  {[...management.ledger].reverse().map((entry) => <div key={entry.id} className="flex items-start gap-3 rounded-sm border border-[#94a3b8]/10 bg-[#151f2d] px-3 py-2"><div className="flex-1 min-w-0"><div className="text-[11px] text-[#e4ebf3]">{entry.description}</div><div className="mt-0.5 text-[9px] text-[#8294a9]">{formatShiftTime(entry.timeMin)} · {entry.category.toUpperCase()}</div></div><div className={`text-xs font-mono font-semibold whitespace-nowrap ${entry.amount >= 0 ? 'text-[#70d4a6]' : 'text-[#f0a08e]'}`}>{entry.amount >= 0 ? '+' : '−'}{money(Math.abs(entry.amount))}</div></div>)}
                </div>}
              </section>
            </>
          )}

          {tab === 'contracts' && (
            <>
              <section>
                <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-semibold text-[#eef3f8]">Propostas disponíveis</h3><span className="text-[10px] text-[#8394a8]">Expiram no prazo indicado</span></div>
                {management.offers.length === 0 ? <p className="text-xs text-[#8192a6]">Sem propostas abertas. Novas oportunidades chegam ao longo do turno.</p> : <div className="space-y-2">
                  {management.offers.map((offer) => {
                    const total = offer.units * offer.unitPrice;
                    const affordable = offer.kind === 'sale' || management.cash >= total;
                    return <article key={offer.id} className="rounded-sm border border-[#94a3b8]/14 bg-[#151f2d] p-3">
                      <div className="flex items-start justify-between gap-2"><div><div className="text-[10px] font-mono tracking-wide text-[#e7b45e]">{offer.kind === 'purchase' ? 'COMPRA DE INSUMOS' : 'VENDA DE PRODUTO'}</div><h4 className="mt-0.5 text-[13px] font-semibold text-[#e8eef5]">{offer.title}</h4><div className="text-[11px] text-[#93a4b8]">{offer.partner}</div></div><div className="text-right"><div className="text-xs font-semibold text-[#e8eef5]">{offer.units} un.</div><div className="text-[10px] text-[#93a4b8]">{money(offer.unitPrice)}/un.</div></div></div>
                      <p className="mt-2 text-[11px] leading-relaxed text-[#9aabbe]">{offer.description}</p><div className="mt-1 text-[10px] text-[#e7b45e]">{offer.kind === 'purchase' ? 'Insumo para a fábrica' : `Produto: ${PRODUCT_DEFINITIONS.find((item) => item.id === offer.productId)?.name ?? 'Produto'}`}</div>
                      <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[10px] text-[#8394a8]">{offer.kind === 'purchase' ? `Investimento ${money(total)}` : `Receita potencial ${money(total)}`} · expira às {formatShiftTime(offer.expiresAtMin)}</span><div className="flex gap-1.5"><button onClick={() => onDeclineContract(offer.id)} className="px-2.5 py-1.5 rounded-sm text-[10px] text-[#9caec1] hover:bg-[#253144]">Recusar</button><button disabled={!affordable} onClick={() => onSignContract(offer.id)} className="px-3 py-1.5 rounded-sm bg-[#2d604d] hover:bg-[#37755d] disabled:opacity-30 text-[10px] font-semibold text-white">Firmar</button></div></div>
                    </article>;
                  })}
                </div>}
              </section>
              <section>
                <h3 className="text-sm font-semibold text-[#eef3f8] mb-2">Contratos em andamento e histórico</h3>
                {management.contracts.length === 0 ? <p className="text-xs text-[#8192a6]">Nenhum contrato firmado ainda.</p> : <div className="space-y-2">
                  {management.contracts.map((contract) => { const eta = contract.kind === 'sale' && contract.status === 'active' ? estimateContractEtaMin(management, contract) : 0; const remaining = Math.max(0, contract.deadlineMin - absoluteNow); const late = contract.kind === 'sale' && eta > remaining; return <div key={contract.id} className="rounded-sm border border-[#94a3b8]/12 bg-[#151f2d] p-2.5">
                    <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#e6edf5]">{contract.partner} · {contract.kind === 'purchase' ? 'Compra' : 'Venda'}</span><span className={`text-[10px] font-semibold ${contract.status === 'completed' ? 'text-[#70d4a6]' : contract.status === 'failed' ? 'text-[#f28a7e]' : 'text-[#e7b45e]'}`}>{contract.status === 'completed' ? 'Concluído' : contract.status === 'failed' ? 'Perdido' : `${contract.deliveredUnits}/${contract.units}`}</span></div>
                    <div className="mt-1 flex justify-between text-[10px] text-[#8ea0b4]"><span>{contract.title} · {contract.kind === 'sale' ? PRODUCT_DEFINITIONS.find((item) => item.id === contract.productId)?.name : 'Matéria-prima'}</span><span>Prazo {formatShiftTime(contract.deadlineMin)}</span></div>
                    {contract.status === 'active' && <><div className="mt-1 text-[10px] text-[#9bacc0]">{contract.kind === 'sale' ? `Previsão: ${Math.ceil(eta)} min · ${late ? 'risco de atraso' : `folga de ${Math.ceil(remaining - eta)} min`}` : `Coleta pendente: ${contract.units - contract.deliveredUnits} un.`}</div><div className="mt-1.5 h-1 bg-[#0b1119] rounded overflow-hidden"><div className="h-full bg-[#65c69a]" style={{ width: `${Math.min(100, (contract.deliveredUnits / contract.units) * 100)}%` }} /></div>{!contract.extensionUsed && <button onClick={() => onRequestContractExtension(contract.id)} className="mt-2 rounded-sm bg-[#3a304b] px-2.5 py-1.5 text-[10px] font-semibold text-[#d8c5f3]">Pedir + prazo · taxa 3,5%</button>}</>}
                  </div>; })}
                </div>}
              </section>
            </>
          )}

          {tab === 'logistics' && (
            <>
              <section className="rounded-sm border border-[#94a3b8]/14 bg-[#182231] p-3">
                <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-[#eef3f8]">Veículo de entrega</h3><span className={`text-[10px] font-semibold ${management.trip.active ? 'text-[#e7b45e]' : 'text-[#70d4a6]'}`}>{management.trip.active ? 'Em operação' : 'Na fábrica'}</span></div>
                <p className="mt-1 text-xs text-[#9aabbe]">Monte a sequência de paradas. O veículo coleta compras nos fornecedores e entrega caixas aos clientes. A fábrica continua produzindo.</p>
                {management.trip.active && <div className="mt-2 text-[11px] text-[#e7b45e]">{management.trip.phase === 'return' ? 'Retornando à fábrica' : management.trip.currentStop ? `Atendendo: ${LOGISTICS_STOPS.find((s) => s.id === management.trip.currentStop)?.name}` : `A caminho da parada ${management.trip.stopIndex + 1}`} · {Math.ceil(management.trip.remainingMin)} min</div>}
              </section>
              <section>
                <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-semibold text-[#eef3f8]">Pontos de rota</h3><span className="text-[10px] text-[#8394a8]">Toque para adicionar ou remover</span></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LOGISTICS_STOPS.map((stop) => {
                    const selected = management.route.includes(stop.id);
                    return <button key={stop.id} disabled={management.trip.active} onClick={() => onToggleStop(stop.id)} className={`text-left rounded-sm border p-3 transition-colors disabled:opacity-50 ${selected ? 'border-[#eba030]/55 bg-[#3b3021]' : 'border-[#94a3b8]/14 bg-[#151f2d] hover:bg-[#202c3d]'}`}>
                      <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#e7edf5]">{stop.name}</span><span className="text-[10px] text-[#a8b6c7]">{stop.role === 'supplier' ? 'Coleta' : 'Entrega'}</span></div>
                      <div className="mt-1 text-[10px] text-[#8799ad]">{stop.travelMinutes} min de deslocamento estimado</div>
                    </button>;
                  })}
                </div>
              </section>
              <section>
                <h3 className="text-sm font-semibold text-[#eef3f8] mb-2">Sequência definida</h3>
                {management.route.length === 0 ? <p className="text-xs text-[#8192a6]">Nenhuma parada adicionada. Escolha fornecedores e clientes acima.</p> : <div className="space-y-1.5">
                  {management.route.map((stopId, index) => <div key={`${stopId}-${index}`} className="flex items-center gap-2 rounded-sm border border-[#94a3b8]/12 bg-[#151f2d] px-2.5 py-2">
                    <span className="w-5 h-5 grid place-items-center rounded-full bg-[#29384a] text-[10px] font-mono text-[#e7b45e]">{index + 1}</span><span className="flex-1 text-xs text-[#e3eaf2]">{LOGISTICS_STOPS.find((stop) => stop.id === stopId)?.name}</span>
                    <button disabled={management.trip.active || index === 0} onClick={() => onMoveStop(index, -1)} className="px-2 py-1 text-[#aab8c8] hover:bg-[#263548] disabled:opacity-25" aria-label="Mover parada para cima">↑</button>
                    <button disabled={management.trip.active || index === management.route.length - 1} onClick={() => onMoveStop(index, 1)} className="px-2 py-1 text-[#aab8c8] hover:bg-[#263548] disabled:opacity-25" aria-label="Mover parada para baixo">↓</button>
                  </div>)}
                </div>}
                <div className="mt-3 flex items-center justify-between text-[10px] text-[#94a6bb]"><span>Viagem estimada · {routeEstimate.durationMin} min</span><span>Operação · {money(routeEstimate.operatingCost)}</span></div>
                <button onClick={onDispatch} disabled={management.trip.active || management.route.length === 0 || management.cash < routeEstimate.operatingCost} className="mt-2 w-full py-2.5 rounded-sm bg-[#2d604d] hover:bg-[#37755d] disabled:opacity-30 text-xs font-bold text-white">{management.trip.active ? 'Veículo em rota' : management.cash < routeEstimate.operatingCost ? 'Caixa insuficiente para a viagem' : 'Despachar veículo'}</button>
                <p className="mt-2 text-[10px] text-[#8394a8]">A sequência muda o tempo e o custo. A doca operacional reduz os deslocamentos. Combinar fornecedor e cliente pode economizar uma viagem.</p>
              </section>
            </>
          )}
        </div>
        <footer className="px-4 sm:px-5 py-2 border-t border-[#94a3b8]/12 flex justify-between items-center text-[10px] text-[#8294a9] shrink-0">
          <span>Dia {management.companyDay} · Turno atual · {formatShiftTime(elapsedMin)}</span>
          <span>Gestão não pausa a produção</span>
        </footer>
      </div>
    </div>
  );
};

const Metric: React.FC<{ label: string; value: string; tone: string }> = ({ label, value, tone }) => (
  <div className="rounded-sm bg-[#182231] border border-[#94a3b8]/12 px-2.5 py-2 min-w-0">
    <div className="text-[9px] sm:text-[10px] text-[#8395aa] truncate">{label}</div>
    <div className={`mt-0.5 text-xs sm:text-sm font-mono font-bold tabular-nums truncate ${tone}`}>{value}</div>
  </div>
);
