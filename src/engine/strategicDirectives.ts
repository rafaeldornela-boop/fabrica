import {
  AUX_MACHINE_CATALOG,
  EQUIPMENT_TECH_PROJECTS,
  getModelsForMachine,
  PRODUCT_RESEARCH_PROJECTS,
} from './equipmentCatalog';
import {
  findFreePlacementInHalls,
  getExpansionCost,
  getExpansionDuration,
  getOperationalHalls,
} from './factoryLayout';
import {
  FACILITY_DEFINITIONS,
  getFacilityDefinition,
  getProductDefinition,
  isRoleAvailableForSwitch,
  STAFF_ROLE_DEFINITIONS,
  TRAINING_COURSES,
} from './factoryManagement';
import { getSpecialToolDefinition } from './maintenanceSystem';
import {
  CompanyDirectiveId,
  EmployeeRole,
  EmployeeState,
  FacilityType,
  MachineId,
  MachineState,
  ManagementState,
  ManagerProposal,
  ManagerProposalAction,
  ResearchProjectId,
  RoutineBudgetLevel,
  TrainingCourseId,
} from './types';

export interface CompanyDirectiveDefinition {
  id: CompanyDirectiveId;
  label: string;
  shortLabel: string;
  description: string;
}

export const MAX_ACTIVE_DIRECTIVES = 3;

export const COMPANY_DIRECTIVES: CompanyDirectiveDefinition[] = [
  {
    id: 'quality',
    label: 'Priorizar qualidade',
    shortLabel: 'Qualidade',
    description:
      'QA prefere retrabalho e reinspeção; manutenção e P&D focam estabilidade e prevenção de defeitos.',
  },
  {
    id: 'production',
    label: 'Aumentar produção',
    shortLabel: 'Produção',
    description:
      'Supervisão e gerência priorizam ritmo de linha, desbloqueio de gargalos e ampliação da capacidade.',
  },
  {
    id: 'cost',
    label: 'Reduzir custos',
    shortLabel: 'Custos',
    description:
      'Compras e gerência mantêm reserva de caixa rígida e cortam gastos rotineiros não essenciais.',
  },
  {
    id: 'delivery',
    label: 'Acelerar entregas',
    shortLabel: 'Entregas',
    description:
      'Logística despacha com lotes menores e prioriza rotas de clientes ativos para cumprir prazos.',
  },
  {
    id: 'training',
    label: 'Investir em capacitação',
    shortLabel: 'Capacitação',
    description:
      'RH agenda cursos rotineiros com prioridade e propõe estrutura de treinamento para a equipe.',
  },
  {
    id: 'safety',
    label: 'Priorizar segurança',
    shortLabel: 'Segurança',
    description:
      'Liderança concede pausas preventivas antes da exaustão e reforça manutenção preventiva e bem-estar.',
  },
  {
    id: 'waste',
    label: 'Reduzir desperdícios',
    shortLabel: 'Desperdício',
    description:
      'Almoxarifado e QA evitam sucata, conciliam estoque mais cedo e buscam aproveitamento de material.',
  },
  {
    id: 'innovation',
    label: 'Desenvolver novos produtos',
    shortLabel: 'Inovação',
    description:
      'P&D mantém pesquisas ativas e propõe novos produtos, tecnologias e laboratórios técnicos.',
  },
  {
    id: 'expansion',
    label: 'Expandir capacidade produtiva',
    shortLabel: 'Expansão',
    description:
      'Administração avalia ampliações de planta, novos galpões, máquinas extras e financiamento quando necessário.',
  },
];

export interface RoutineBudgetConfig {
  level: RoutineBudgetLevel;
  label: string;
  dailyLimit: number;
  cashReserveFloor: number;
  summary: string;
}

export const ROUTINE_BUDGET_CONFIGS: Record<RoutineBudgetLevel, RoutineBudgetConfig> = {
  conservative: {
    level: 'conservative',
    label: 'Conservador',
    dailyLimit: 950,
    cashReserveFloor: 1500,
    summary: 'Preserva caixa; aprova apenas reposições críticas e pequenos reparos.',
  },
  balanced: {
    level: 'balanced',
    label: 'Equilibrado',
    dailyLimit: 2200,
    cashReserveFloor: 750,
    summary: 'Permite reposições, cursos rotineiros, retrabalhos e manutenção preventiva.',
  },
  ambitious: {
    level: 'ambitious',
    label: 'Amplo',
    dailyLimit: 3800,
    cashReserveFloor: 450,
    summary: 'Dá autonomia ampla ao RH, manutenção e compras para acelerar melhorias.',
  },
};

export function ensureStrategicState(state: ManagementState): void {
  if (!Array.isArray(state.directives)) {
    state.directives = ['production'];
  }
  if (!state.routineBudgetLevel) {
    state.routineBudgetLevel = 'balanced';
  }
  if (typeof state.routineAutoSpentToday !== 'number') {
    state.routineAutoSpentToday = 0;
  }
  if (!Array.isArray(state.proposals)) {
    state.proposals = [];
  }
  if (typeof state.nextProposalSeq !== 'number') {
    state.nextProposalSeq = 1;
  }
  if (!Array.isArray(state.activeFinancings)) {
    state.activeFinancings = [];
  }
  if (typeof state.lastProposalAtMin !== 'number') {
    state.lastProposalAtMin = -60;
  }
  if (!state.proposalCooldownByKey) {
    state.proposalCooldownByKey = {};
  }
}

export function hasDirective(state: ManagementState, directive: CompanyDirectiveId): boolean {
  return (state.directives ?? []).includes(directive);
}

export function getEffectiveCashReserve(state: ManagementState): number {
  const cfg = ROUTINE_BUDGET_CONFIGS[state.routineBudgetLevel ?? 'balanced'];
  let reserve = cfg.cashReserveFloor;
  if (hasDirective(state, 'cost')) {
    reserve += 650;
  }
  return reserve;
}

export function getRoutineDailyLimit(state: ManagementState): number {
  const cfg = ROUTINE_BUDGET_CONFIGS[state.routineBudgetLevel ?? 'balanced'];
  let limit = cfg.dailyLimit;
  if (hasDirective(state, 'cost')) {
    limit = Math.round(limit * 0.62);
  }
  if (hasDirective(state, 'training')) {
    limit += 450;
  }
  return limit;
}

export function canSpendRoutineBudget(state: ManagementState, cost: number): boolean {
  ensureStrategicState(state);
  const reserve = getEffectiveCashReserve(state);
  if (state.cash < cost + reserve) return false;
  const spent = state.routineAutoSpentToday ?? 0;
  return spent + cost <= getRoutineDailyLimit(state);
}

export function recordRoutineSpend(state: ManagementState, cost: number): void {
  ensureStrategicState(state);
  state.routineAutoSpentToday = (state.routineAutoSpentToday ?? 0) + Math.max(0, cost);
}

export function pickResearchProjectByDirectives(state: ManagementState): ResearchProjectId | null {
  const preference: ResearchProjectId[] = [];
  if (hasDirective(state, 'quality')) preference.push('defect_prevention');
  if (hasDirective(state, 'waste') || hasDirective(state, 'cost')) {
    preference.push('material_efficiency');
  }
  if (hasDirective(state, 'safety')) preference.push('preventive_maintenance');
  if (hasDirective(state, 'production') || hasDirective(state, 'expansion')) {
    preference.push('cycle_optimization');
  }
  for (const fallback of [
    'cycle_optimization',
    'defect_prevention',
    'preventive_maintenance',
    'material_efficiency',
  ] as ResearchProjectId[]) {
    if (!preference.includes(fallback)) preference.push(fallback);
  }
  return preference.find((id) => !state.completedResearch.includes(id)) ?? null;
}

export function pickTrainingCourseForEmployee(
  state: ManagementState,
  employee: EmployeeState
): TrainingCourseId | null {
  const desired: TrainingCourseId[] = [];
  if (employee.role === 'storekeeper') {
    desired.push('warehouse_logistics', 'forklift_operation');
  } else if (employee.role === 'mechanic') {
    desired.push('maintenance_safety', 'process_improvement');
  } else if (employee.role === 'supervisor' || employee.role === 'manager') {
    desired.push('leadership', 'process_improvement');
  } else if (employee.role === 'quality') {
    desired.push('quality_basics', 'process_improvement');
  } else if (employee.role === 'operator') {
    if (hasDirective(state, 'quality') || hasDirective(state, 'waste')) {
      desired.push('quality_basics');
    }
    if (hasDirective(state, 'safety')) {
      desired.push('maintenance_safety');
    }
    if (hasDirective(state, 'delivery')) {
      desired.push('forklift_operation');
    }
    if (state.completedTechResearch.includes('tech_electrostatic_painting')) {
      desired.push('painting_finishing');
    }
    desired.push('machine_operation', 'quality_basics', 'process_improvement', 'forklift_operation');
  } else {
    desired.push('process_improvement', 'leadership');
  }

  for (const courseId of desired) {
    const def = TRAINING_COURSES.find((c) => c.id === courseId);
    if (!def) continue;
    if (employee.certifications.includes(def.certification)) continue;
    return courseId;
  }
  return null;
}

function formatBRL(value: number): string {
  return `R$ ${Math.round(value).toLocaleString('pt-BR')}`;
}

function pickProposer(
  state: ManagementState,
  preferredRoles: EmployeeRole[],
  fallbackTitle: string
): { name: string; role: string; employeeId?: string } {
  for (const role of preferredRoles) {
    const emp = state.employees.find(
      (e) => e.active && e.shift === state.activeShift && e.role === role && !e.onDayOff
    );
    if (emp) {
      const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === emp.role);
      return { name: emp.name, role: roleDef?.name ?? emp.role, employeeId: emp.id };
    }
  }
  return { name: fallbackTitle, role: 'Coordenação interna' };
}

function hasOperationalFacility(state: ManagementState, type: FacilityType): boolean {
  return state.facilities.some((f) => f.type === type);
}

function canOfferProposalKey(
  state: ManagementState,
  key: string,
  absNow: number
): boolean {
  const existing = (state.proposals ?? []).find(
    (p) => p.key === key && (p.status === 'pending' || p.status === 'postponed')
  );
  if (existing) return false;
  const cooldownUntil = state.proposalCooldownByKey?.[key] ?? -999;
  return absNow >= cooldownUntil;
}

function createProposalObject(
  state: ManagementState,
  absNow: number,
  params: {
    key: string;
    kind: ManagerProposal['kind'];
    title: string;
    proposer: { name: string; role: string; employeeId?: string };
    what: string;
    why: string;
    cost: number;
    financialImpact: string;
    benefits: string;
    risks: string;
    ifRefused: string;
    action: ManagerProposalAction;
    targetEntity?: ManagerProposal['targetEntity'];
  }
): ManagerProposal {
  const seq = state.nextProposalSeq ?? 1;
  state.nextProposalSeq = seq + 1;
  return {
    id: `PROP-${String(seq).padStart(3, '0')}`,
    key: params.key,
    kind: params.kind,
    title: params.title,
    proposerName: params.proposer.name,
    proposerRole: params.proposer.role,
    proposerEmployeeId: params.proposer.employeeId,
    createdAtMin: absNow,
    status: 'pending',
    what: params.what,
    why: params.why,
    cost: params.cost,
    financialImpact: params.financialImpact,
    benefits: params.benefits,
    risks: params.risks,
    ifRefused: params.ifRefused,
    action: params.action,
    targetEntity: params.targetEntity,
  };
}

/**
 * Reativa propostas adiadas cujo prazo expirou e remove propostas obsoletas
 * (por exemplo, ofertas já expiradas ou construções já feitas manualmente).
 */
export function refreshPendingProposals(
  state: ManagementState,
  machines: Record<MachineId, MachineState>,
  absNow: number
): void {
  ensureStrategicState(state);
  const proposals = state.proposals!;
  for (const prop of proposals) {
    if (prop.status === 'postponed' && (prop.postponedUntilMin ?? 0) <= absNow) {
      prop.status = 'pending';
      prop.postponedUntilMin = undefined;
    }
    if (prop.status !== 'pending' && prop.status !== 'postponed') continue;

    // Invalida propostas que não fazem mais sentido porque a situação já mudou
    const act = prop.action;
    let obsolete = false;
    if (act.kind === 'large_contract') {
      obsolete = !state.offers.some((o) => o.id === act.offerId);
    } else if (act.kind === 'build_facility') {
      obsolete =
        act.facilityType !== 'production_hall' && hasOperationalFacility(state, act.facilityType);
    } else if (act.kind === 'expand_factory') {
      obsolete = state.expansionRemainingMin > 0 || state.expansionLevel >= act.targetLevel;
    } else if (act.kind === 'machine_upgrade') {
      const m = machines[act.machineId];
      obsolete = !m || m.modelId === act.modelId || m.installRemainingMin > 0;
    } else if (act.kind === 'product_research') {
      obsolete =
        Boolean(state.activeProductResearch) ||
        state.completedProductResearch.includes(act.projectId);
    } else if (act.kind === 'tech_research') {
      obsolete =
        Boolean(state.activeTechResearch) || state.completedTechResearch.includes(act.techId);
    } else if (act.kind === 'replace_manager') {
      const emp = state.employees.find((e) => e.id === act.employeeId && e.active);
      obsolete = !emp;
    } else if (act.kind === 'financing') {
      obsolete = (state.activeFinancings?.length ?? 0) > 0 || state.cash >= 9500;
    }
    if (obsolete) {
      prop.status = 'rejected';
    }
  }
}

/**
 * Avalia o estado real da fábrica e gera, com ritmo moderado, no máximo uma nova proposta
 * estratégica quando um gestor/setor identifica uma decisão que excede a autonomia rotineira.
 */
export function evaluateManagerProposal(
  state: ManagementState,
  machines: Record<MachineId, MachineState>,
  elapsedMin: number,
  absNow: number
): ManagerProposal | null {
  ensureStrategicState(state);
  refreshPendingProposals(state, machines, absNow);

  const openProposals = (state.proposals ?? []).filter(
    (p) => p.status === 'pending' || p.status === 'postponed'
  );
  if (openProposals.length >= 2) return null;

  // Dá tempo inicial para o jogador observar a operação antes da primeira proposta
  if (absNow < 14) return null;

  // Competência e estilo da liderança influenciam o tempo de percepção de gargalos
  const leads = state.employees.filter(
    (e) =>
      e.active &&
      e.shift === state.activeShift &&
      (e.role === 'manager' || e.role === 'supervisor' || e.role === 'hr') &&
      !e.onDayOff
  );
  const hasHesitantOnly =
    leads.length > 0 && leads.every((l) => l.personality === 'insecure' || l.personality === 'slacker');
  const minInterval = hasHesitantOnly ? 55 : leads.length > 0 ? 32 : 44;
  if (absNow - (state.lastProposalAtMin ?? -60) < minInterval) return null;

  const cash = state.cash;

  // 1. Substituição de gestor problemático (advertências acumuladas ou caso de RH)
  const troubledLead = state.employees.find(
    (e) =>
      e.active &&
      (e.role === 'supervisor' || e.role === 'manager') &&
      (e.warnings.length >= 2 || e.hrCaseOpen)
  );
  if (troubledLead) {
    const key = `replace_manager:${troubledLead.id}`;
    if (canOfferProposalKey(state, key, absNow)) {
      const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === troubledLead.role);
      const estCost = Math.round(troubledLead.salaryPerShift * 4.5);
      const proposer = pickProposer(state, ['hr', 'manager'], 'Recursos Humanos');
      return createProposalObject(state, absNow, {
        key,
        kind: 'replace_manager',
        title: `Substituir ${roleDef?.name ?? 'gestor'}: ${troubledLead.name}`,
        proposer,
        what: `Desligar ${troubledLead.name} e contratar um novo ${roleDef?.name?.toLowerCase() ?? 'gestor'} para o turno ${troubledLead.shift}.`,
        why: `${troubledLead.name} acumula ocorrências disciplinares e falhas de condução no turno, afetando o clima e o alinhamento do setor.`,
        cost: estCost,
        financialImpact: `Rescisão estimada e admissão na faixa de ${formatBRL(estCost)}, mantendo a folha do cargo equivalente.`,
        benefits: 'Restaura a condução do turno, melhora a resposta a ocorrências e reduz atritos na equipe.',
        risks: 'O substituto levará algum tempo para se adaptar à equipe e pode ter estilo diferente de liderança.',
        ifRefused: `${troubledLead.name} permanece no cargo e os desvios de gestão podem continuar gerando atrasos e atritos.`,
        action: { kind: 'replace_manager', employeeId: troubledLead.id, role: troubledLead.role },
        targetEntity: { kind: 'employee', employeeId: troubledLead.id },
      });
    }
  }

  // 1b. Ferramenta especial exigida por chamado técnico bloqueado
  const blockedToolTicket = state.maintenanceTickets.find(
    (t) =>
      t.stage === 'awaiting_qualification' &&
      t.requiredToolId &&
      !state.ownedSpecialTools.includes(t.requiredToolId)
  );
  if (blockedToolTicket?.requiredToolId) {
    const tool = getSpecialToolDefinition(blockedToolTicket.requiredToolId);
    const key = `special_tool:${tool.id}`;
    if (cash >= tool.cost + 600 && canOfferProposalKey(state, key, absNow)) {
      const proposer = pickProposer(state, ['mechanic', 'supervisor', 'manager'], 'Manutenção');
      return createProposalObject(state, absNow, {
        key,
        kind: 'special_tool',
        title: `Adquirir ${tool.name}`,
        proposer,
        what: `Comprar ${tool.name} para a oficina de manutenção (${formatBRL(tool.cost)}).`,
        why: `O chamado ${blockedToolTicket.id} (${blockedToolTicket.targetCode}) está parado aguardando essa ferramenta para diagnóstico e reparo interno.`,
        cost: tool.cost,
        financialImpact: `Investimento único de ${formatBRL(tool.cost)} (saldo previsto: ${formatBRL(cash - tool.cost)}).`,
        benefits: `${tool.description} Evita depender de terceirização em falhas futuras do mesmo porte.`,
        risks: 'Imobiliza parte do caixa imediato em equipamento da oficina.',
        ifRefused: 'O chamado segue bloqueado para atendimento interno até acionar terceirizada ou comprar a ferramenta depois.',
        action: { kind: 'special_tool', toolId: tool.id, ticketId: blockedToolTicket.id },
      });
    }
  }

  // 2. Contrato comercial de grande porte
  const largeOffer = state.offers
    .filter((o) => {
      if (o.kind !== 'sale') return false;
      const totalVal = o.units * o.unitPrice;
      return totalVal >= 2600 || o.units >= 26;
    })
    .sort((a, b) => b.units * b.unitPrice - a.units * a.unitPrice)[0];
  if (largeOffer) {
    const key = `large_contract:${largeOffer.id}`;
    if (canOfferProposalKey(state, key, absNow)) {
      const totalValue = largeOffer.units * largeOffer.unitPrice;
      const prodDef = getProductDefinition(largeOffer.productId);
      const proposer = pickProposer(state, ['sales', 'manager', 'supervisor'], 'Área Comercial');
      return createProposalObject(state, absNow, {
        key,
        kind: 'large_contract',
        title: `Contrato de grande porte: ${largeOffer.partner}`,
        proposer,
        what: `Assinar pedido de ${largeOffer.units} caixas de ${prodDef.name} para ${largeOffer.partner} (${formatBRL(largeOffer.unitPrice)}/un.).`,
        why: hasDirective(state, 'delivery') || hasDirective(state, 'production')
          ? 'A oportunidade está alinhada com a diretriz atual e garante escoamento relevante da linha.'
          : 'O cliente solicitou volume acima da alçada comercial de rotina, exigindo aval da diretoria.',
        cost: 0,
        financialImpact: `Receita prevista de ${formatBRL(totalValue)} nas entregas; exige estoque de insumos e atenção ao prazo.`,
        benefits: `Gera forte entrada de caixa (${formatBRL(totalValue)}) e fortalece a reputação industrial com ${largeOffer.partner}.`,
        risks: `Atrasos acarretam multa de ${formatBRL(largeOffer.penaltyPerUnit)} por unidade não entregue e sobrecarga na linha.`,
        ifRefused: 'A proposta comercial é encerrada e a equipe segue buscando pedidos menores compatíveis com o ritmo atual.',
        action: { kind: 'large_contract', offerId: largeOffer.id },
        targetEntity: { kind: 'dispatch_stock' },
      });
    }
  }

  // 3. Contratação de cargo-chave ausente (Supervisor, Mecânico, Almoxarife ou RH)
  const keyRolesToCheck: Array<{ role: EmployeeRole; why: string; benefits: string; ifRefused: string }> = [
    {
      role: 'supervisor',
      why: 'O turno está sem supervisor ativo; operadores ficam sem coordenação imediata e gargalos demoram a ser resolvidos.',
      benefits: 'Garante reposição rápida em postos descobertos, acompanhamento de pausas e condução de ocorrências no chão de fábrica.',
      ifRefused: 'A linha continua operando sem supervisão direta, com maior risco de atrasos e escalonamentos para a diretoria.',
    },
    {
      role: 'mechanic',
      why: 'Não há mecânico ativo no turno para atuar em desgastes, lubrificação e falhas súbitas das máquinas.',
      benefits: 'Acelera diagnósticos, previne paradas longas e reduz dependência de terceirização cara.',
      ifRefused: 'Qualquer falha mecânica continuará exigindo parada prolongada ou contratação externa de emergência.',
    },
    {
      role: 'storekeeper',
      why: 'O almoxarifado opera sem almoxarife dedicado, atrasando conferência de cargas e separação de peças.',
      benefits: 'Mantém reposições de matéria-prima e peças em dia e organiza o abastecimento físico da linha.',
      ifRefused: 'A reposição dependerá de improvisos da liderança, aumentando chance de paradas por falta de insumo.',
    },
    {
      role: 'hr',
      why: 'A empresa não possui analista de RH no turno para organizar treinamentos rotineiros e acompanhar a equipe.',
      benefits: 'Permite programar capacitações de forma contínua e mediar conflitos antes que virem afastamentos.',
      ifRefused: 'Capacitações e mediações ficam mais lentas e dependentes da disponibilidade dos supervisores.',
    },
  ];
  for (const item of keyRolesToCheck) {
    if (!isRoleAvailableForSwitch(state, item.role)) continue;
    const hasRole = state.employees.some(
      (e) => e.active && e.shift === state.activeShift && e.role === item.role
    );
    if (hasRole) continue;
    // Prioriza RH mais cedo se diretriz de capacitação estiver ativa
    if (item.role === 'hr' && !hasDirective(state, 'training') && state.employees.length < 5) {
      continue;
    }
    const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === item.role);
    if (!roleDef) continue;
    if (cash < roleDef.salaryPerShift * 12) continue;
    const key = `hire_key_role:${item.role}:s${state.activeShift}`;
    if (!canOfferProposalKey(state, key, absNow)) continue;

    const proposer = pickProposer(state, ['manager', 'supervisor', 'hr'], 'Administração');
    return createProposalObject(state, absNow, {
      key,
      kind: 'hire_key_role',
      title: `Contratar ${roleDef.name} (Turno ${state.activeShift})`,
      proposer,
      what: `Admitir 1 ${roleDef.name} para reforçar a operação do turno ${state.activeShift}.`,
      why: item.why,
      cost: roleDef.salaryPerShift,
      financialImpact: `Acréscimo recorrente de ${formatBRL(roleDef.salaryPerShift)} por turno na folha (mais encargos).`,
      benefits: item.benefits,
      risks: 'Eleva o custo fixo por turno; se a receita cair, o caixa sentirá o peso da folha.',
      ifRefused: item.ifRefused,
      action: { kind: 'hire_key_role', role: item.role, shift: state.activeShift },
    });
  }

  // 4. Substituição / upgrade de máquina principal (manutenção/qualidade/produção)
  const upgradeThresholdWear = hasDirective(state, 'quality') || hasDirective(state, 'safety') ? 45 : 62;
  const upgradeThresholdCons = hasDirective(state, 'quality') ? 68 : 54;
  for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
    const m = machines[mId];
    if (m.installRemainingMin > 0 || m.downtimeRemainingMin > 0) continue;
    const nextModel = getModelsForMachine(mId).find(
      (mod) =>
        mod.tier === m.modelTier + 1 &&
        state.expansionLevel >= mod.expansionRequired &&
        (!mod.requiresResearch || state.completedTechResearch.includes(mod.requiresResearch))
    );
    if (!nextModel) continue;

    const needsByCondition = m.wear >= upgradeThresholdWear || m.conservation <= upgradeThresholdCons;
    const wantsByStrategy =
      (hasDirective(state, 'production') || hasDirective(state, 'expansion')) &&
      cash >= nextModel.cost + 2400;
    if (!needsByCondition && !wantsByStrategy) continue;
    if (cash < nextModel.cost + (hasDirective(state, 'cost') ? 3200 : 1200)) continue;

    const key = `machine_upgrade:${mId}:${nextModel.id}`;
    if (!canOfferProposalKey(state, key, absNow)) continue;

    const proposer = pickProposer(state, ['mechanic', 'supervisor', 'manager'], 'Manutenção Industrial');
    return createProposalObject(state, absNow, {
      key,
      kind: 'machine_upgrade',
      title: `Substituir ${m.code} por ${nextModel.name}`,
      proposer,
      what: `Trocar a estação ${m.name} pelo modelo ${nextModel.name} (${nextModel.code}).`,
      why: needsByCondition
        ? `A equipe técnica observou desgaste elevado e perda de estabilidade em ${m.code}, exigindo intervenções cada vez mais frequentes.`
        : `A diretriz estratégica busca mais capacidade e estabilidade na estação ${m.code}, hoje um gargalo da linha.`,
      cost: nextModel.cost,
      financialImpact: `Investimento de ${formatBRL(nextModel.cost)} à vista (caixa restante estimado: ${formatBRL(cash - nextModel.cost)}).`,
      benefits: 'Aumenta a cadência produtiva, reduz falhas de desgaste e melhora o padrão de acabamento das peças.',
      risks: `A estação ficará parada durante ${nextModel.installMinutes} min para instalação e exigirá comissionamento da equipe.`,
      ifRefused: `${m.code} continua operando com o equipamento atual, sujeita a manutenção mais frequente e limite de ritmo.`,
      action: { kind: 'machine_upgrade', machineId: mId, modelId: nextModel.id },
      targetEntity: { kind: 'machine', machineId: mId },
    });
  }

  // 5. Pesquisa de produto ou tecnologia cara (quando há laboratório/escritório de P&D)
  if (!state.activeProductResearch && (hasDirective(state, 'innovation') || cash >= 14000)) {
    const nextProdProj = PRODUCT_RESEARCH_PROJECTS.find(
      (p) =>
        !state.completedProductResearch.includes(p.id) &&
        state.facilities.some(
          (f) => f.type === p.requiresFacility && f.constructionRemainingMin <= 0 && !f.issue
        ) &&
        cash >= p.cost + 1800
    );
    if (nextProdProj) {
      const key = `product_research:${nextProdProj.id}`;
      if (canOfferProposalKey(state, key, absNow)) {
        const proposer = pickProposer(state, ['researcher', 'engineer', 'manager'], 'Equipe de P&D');
        return createProposalObject(state, absNow, {
          key,
          kind: 'product_research',
          title: `Desenvolver produto: ${nextProdProj.name}`,
          proposer,
          what: `Aprovar projeto de P&D para lançar ${nextProdProj.name}.`,
          why: 'O setor de P&D tem estrutura pronta e identificou espaço comercial para um produto de margem superior.',
          cost: nextProdProj.cost,
          financialImpact: `Investimento de ${formatBRL(nextProdProj.cost)} agora para financiar protótipos e validação.`,
          benefits: `${nextProdProj.commercialHighlight}, ampliando o portfólio e o faturamento potencial.`,
          risks: 'Imobiliza caixa no curto prazo e o novo produto exigirá mais precisão de processo e matéria-prima.',
          ifRefused: 'A fábrica mantém o catálogo atual e o P&D segue apenas em estudos operacionais internos.',
          action: { kind: 'product_research', projectId: nextProdProj.id },
        });
      }
    }
  }

  if (!state.activeTechResearch && (hasDirective(state, 'innovation') || hasDirective(state, 'expansion'))) {
    const nextTechProj = EQUIPMENT_TECH_PROJECTS.find(
      (t) =>
        !state.completedTechResearch.includes(t.id) &&
        (!t.prerequisiteTech || state.completedTechResearch.includes(t.prerequisiteTech)) &&
        state.facilities.some(
          (f) => f.type === t.requiresFacility && f.constructionRemainingMin <= 0 && !f.issue
        ) &&
        cash >= t.cost + 2000
    );
    if (nextTechProj) {
      const key = `tech_research:${nextTechProj.id}`;
      if (canOfferProposalKey(state, key, absNow)) {
        const proposer = pickProposer(state, ['engineer', 'researcher', 'manager'], 'Engenharia e P&D');
        return createProposalObject(state, absNow, {
          key,
          kind: 'tech_research',
          title: `Tecnologia industrial: ${nextTechProj.name}`,
          proposer,
          what: `Autorizar pesquisa tecnológica em ${nextTechProj.name}.`,
          why: 'A engenharia avalia que dominar esta tecnologia desbloqueia uma nova geração de equipamentos na planta.',
          cost: nextTechProj.cost,
          financialImpact: `Investimento técnico de ${formatBRL(nextTechProj.cost)} com retorno apenas após conclusão e implantação.`,
          benefits: nextTechProj.unlocksSummary,
          risks: 'Alto desembolso inicial sem ganho imediato de caixa até a instalação dos novos equipamentos.',
          ifRefused: 'A linha permanece limitada à geração tecnológica atual.',
          action: { kind: 'tech_research', techId: nextTechProj.id },
        });
      }
    }
  }

  // 6. Construção de novo setor alinhado às diretrizes ou dores reais
  const facilityCandidates: Array<{ type: FacilityType; when: boolean; why: string }> = [
    {
      type: 'rest_area',
      when: hasDirective(state, 'safety') || state.workerFatigue >= 48,
      why: 'O desgaste físico da equipe está subindo e falta um espaço adequado para pausas e recuperação no turno.',
    },
    {
      type: 'cafeteria',
      when: hasDirective(state, 'safety') && hasOperationalFacility(state, 'rest_area'),
      why: 'Um refeitório estruturado reduz o cansaço acumulado e sustenta o ritmo dos turnos mais longos.',
    },
    {
      type: 'admin_office',
      when: state.adminBacklog >= 35 || hasDirective(state, 'expansion') || hasDirective(state, 'delivery'),
      why: 'O volume administrativo de contratos, compras e escalas já justifica uma sala administrativa dedicada.',
    },
    {
      type: 'quality_lab',
      when: hasDirective(state, 'quality') && state.expansionLevel >= 1,
      why: 'Com a diretriz de qualidade ativa, um laboratório de medição dá suporte técnico às inspeções de lote.',
    },
    {
      type: 'research_office',
      when: hasDirective(state, 'innovation') && state.expansionLevel >= 1,
      why: 'Para iniciar projetos estruturados de inovação e novos produtos é necessário construir a Divisão de Pesquisas.',
    },
    {
      type: 'training_center',
      when: hasDirective(state, 'training') && state.expansionLevel >= 2,
      why: 'Um centro de treinamento amplia a capacidade de cursos simultâneos e reduz o custo unitário das capacitações.',
    },
    {
      type: 'rd_lab',
      when:
        hasDirective(state, 'innovation') &&
        state.expansionLevel >= 2 &&
        hasOperationalFacility(state, 'research_office'),
      why: 'O laboratório de P&D habilita protótipos avançados, pesquisas operacionais contínuas e novas tecnologias.',
    },
    {
      type: 'production_hall',
      when:
        (hasDirective(state, 'expansion') || hasDirective(state, 'production')) &&
        state.expansionLevel >= 1 &&
        getOperationalHalls(state.facilities).length < state.expansionLevel,
      why: 'Já existe área expandida disponível para erguer um galpão produtivo modular e receber máquinas extras.',
    },
  ];
  for (const cand of facilityCandidates) {
    if (!cand.when) continue;
    if (cand.type !== 'production_hall' && hasOperationalFacility(state, cand.type)) continue;
    const def = getFacilityDefinition(cand.type);
    if (!def || state.expansionLevel < def.expansionRequired) continue;
    if (cash < def.cost + (hasDirective(state, 'cost') ? 3500 : 1800)) continue;
    const key = `build_facility:${cand.type}:l${state.expansionLevel}`;
    if (!canOfferProposalKey(state, key, absNow)) continue;

    const proposer = pickProposer(state, ['manager', 'hr', 'supervisor'], 'Administração');
    return createProposalObject(state, absNow, {
      key,
      kind: 'build_facility',
      title: `Construir ${def.name}`,
      proposer,
      what: `Autorizar obra de ${def.name} (${def.buildMinutes} min de construção).`,
      why: cand.why,
      cost: def.cost,
      financialImpact: `Custo de obra de ${formatBRL(def.cost)} (saldo previsto após início: ${formatBRL(cash - def.cost)}).`,
      benefits: def.description,
      risks: 'Reduz a folga de caixa imediata durante o período de obra até a entrega da estrutura.',
      ifRefused: 'A obra fica suspensa e a fábrica segue operando com a infraestrutura atual.',
      action: { kind: 'build_facility', facilityType: cand.type },
    });
  }

  // 7. Compra de máquina auxiliar se houver galpão operacional com espaço livre
  const opHalls = getOperationalHalls(state.facilities);
  if (
    opHalls.length > 0 &&
    (hasDirective(state, 'production') || hasDirective(state, 'expansion'))
  ) {
    const auxCandidate = AUX_MACHINE_CATALOG.find((def) => {
      if (state.expansionLevel < def.expansionRequired) return false;
      if (def.requiresResearch && !state.completedTechResearch.includes(def.requiresResearch)) {
        return false;
      }
      if (
        def.requiresCertification &&
        !state.employees.some(
          (e) => e.active && e.certifications.includes(def.requiresCertification!)
        )
      ) {
        return false;
      }
      if (cash < def.cost + 2200) return false;
      return Boolean(
        findFreePlacementInHalls(opHalls, state.installedAuxMachines, def.footprintW, def.footprintH)
      );
    });
    if (auxCandidate) {
      const key = `aux_machine:${auxCandidate.type}:${state.installedAuxMachines.length}`;
      if (canOfferProposalKey(state, key, absNow)) {
        const proposer = pickProposer(state, ['manager', 'engineer', 'supervisor'], 'Planejamento Industrial');
        return createProposalObject(state, absNow, {
          key,
          kind: 'aux_machine',
          title: `Instalar ${auxCandidate.name}`,
          proposer,
          what: `Comprar e montar 1 unidade de ${auxCandidate.name} no galpão produtivo.`,
          why: 'Há espaço técnico livre no galpão e demanda para expandir o volume produzido além da linha principal.',
          cost: auxCandidate.cost,
          financialImpact: `Investimento de ${formatBRL(auxCandidate.cost)} mais energia por turno (${formatBRL(auxCandidate.powerCostPerShift)}).`,
          benefits: auxCandidate.description,
          risks: `Consome matéria-prima adicional e demanda manutenção periódica após ${auxCandidate.installMinutes} min de montagem.`,
          ifRefused: 'O espaço no galpão permanece vago e a produção depende apenas das máquinas atuais.',
          action: { kind: 'aux_machine', auxType: auxCandidate.type },
        });
      }
    }
  }

  // 8. Ampliação da planta (nova ala)
  if (
    state.expansionRemainingMin <= 0 &&
    state.expansionLevel < 3 &&
    (hasDirective(state, 'expansion') ||
      (hasDirective(state, 'production') && state.companyDay >= 2))
  ) {
    const nextLevel = state.expansionLevel + 1;
    const expCost = getExpansionCost(nextLevel);
    const expDuration = getExpansionDuration(nextLevel);
    const key = `expand_factory:l${nextLevel}`;
    if (cash >= expCost + 1800 && canOfferProposalKey(state, key, absNow)) {
      const proposer = pickProposer(state, ['manager', 'supervisor'], 'Diretoria Operacional');
      return createProposalObject(state, absNow, {
        key,
        kind: 'expand_factory',
        title: `Ampliar planta — Ala ${nextLevel + 1}`,
        proposer,
        what: `Iniciar expansão física da fábrica para o nível ${nextLevel} (${expDuration} min de obra).`,
        why: 'A área atual limita a instalação de novos setores técnicos e galpões produtivos necessários para crescer.',
        cost: expCost,
        financialImpact: `Investimento estrutural de ${formatBRL(expCost)} (caixa estimado após obra: ${formatBRL(cash - expCost)}).`,
        benefits: 'Libera terreno para novos galpões produtivos, departamentos especializados e equipamentos de nova geração.',
        risks: 'Alto comprometimento de capital de giro; imprevistos de caixa durante a obra exigirão cautela.',
        ifRefused: 'A planta permanece no porte atual até nova avaliação estratégica.',
        action: { kind: 'expand_factory', targetLevel: nextLevel },
      });
    }

    // 9. Financiamento estratégico se diretriz de expansão está ativa mas falta caixa
    if (
      hasDirective(state, 'expansion') &&
      !hasDirective(state, 'cost') &&
      cash < expCost &&
      cash < 7500 &&
      (state.activeFinancings?.length ?? 0) === 0
    ) {
      const finKey = `financing:l${nextLevel}:d${state.companyDay}`;
      if (canOfferProposalKey(state, finKey, absNow)) {
        const principal = 10000;
        const days = 5;
        const totalRepayment = 11500;
        const dailyInstallment = Math.ceil(totalRepayment / days);
        const proposer = pickProposer(state, ['manager'], 'Gestão Financeira');
        return createProposalObject(state, absNow, {
          key: finKey,
          kind: 'financing',
          title: `Linha de financiamento industrial (${formatBRL(principal)})`,
          proposer,
          what: `Contratar crédito produtivo de ${formatBRL(principal)} em ${days} parcelas diárias de ${formatBRL(dailyInstallment)}.`,
          why: `A diretriz de expansão está ativa, mas o caixa atual (${formatBRL(cash)}) não cobre investimentos estruturais sem comprometer a operação.`,
          cost: totalRepayment - principal,
          financialImpact: `Entrada imediata de +${formatBRL(principal)} no caixa; pagamento total de ${formatBRL(totalRepayment)} (${formatBRL(dailyInstallment)}/dia).`,
          benefits: 'Viabiliza ampliação da planta, novos setores ou modernização de máquinas sem paralisar o capital de giro.',
          risks: `Compromete ${formatBRL(dailyInstallment)} por dia nas próximas ${days} viradas de dia, exigindo faturamento consistente.`,
          ifRefused: 'A empresa evita endividamento e aguarda acumular caixa próprio antes de expandir.',
          action: {
            kind: 'financing',
            principal,
            totalRepayment,
            dailyInstallment,
            days,
          },
        });
      }
    }
  }

  // Sem proposta relevante neste ciclo (elapsedMin mantido para extensões futuras)
  void elapsedMin;
  void FACILITY_DEFINITIONS;
  return null;
}
