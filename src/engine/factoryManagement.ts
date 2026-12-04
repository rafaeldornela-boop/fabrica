import {
  AccountingCategory,
  AuxMachineType,
  CandidateState,
  EquipmentTechId,
  InstalledAuxMachine,
  InterviewTopic,
  TrainingCourseId,
  TrainingAssignment,
  ResearchProjectId,
  ProductId,
  ProductResearchId,
  MachineId,
  MachineOrientation,
  MaintenanceProvider,
  MaintenanceFallback,
  NightMaintenanceJob,
  AccountingEntry,
  ContractOffer,
  ContractState,
  FacilityState,
  EmployeeRole,
  EmployeeState,
  FacilityType,
  LogisticsStopId,
  ManagementState,
  SparePartId,
  SpecialToolId,
  TimelineEvent,
  WorkerPersonality,
} from './types';
import {
  createInitialSpareParts,
  getSparePartDefinition,
  getSpecialToolDefinition,
} from './maintenanceSystem';
import {
  applyDeliveryQualityImpact,
  createInitialQAMetrics,
} from './qualitySystem';
import { formatShiftTime } from './formatters';
import {
  getAuxMachineDefinition,
  getEquipmentTechDefinition,
  getProductResearchDefinition,
} from './equipmentCatalog';
import {
  createDefaultCondition,
  evolveConditionStep,
} from './workers';
import {
  TRAINING_COMPETENCY_TARGETS,
  advanceEmployeeWorkStatuses,
  applyPracticalExperienceGrowth,
  applyTrainingCompetencyGains,
  canPromoteEmployee,
  computeRoleCompetencyScore,
  createCompetenciesForRole,
  ensureEmployeeArchitecture,
  ensureManagementArchitecture,
  evaluateTeamSupervision,
  isEmployeeAvailableForDuty,
  pickWeightedPersonality,
  recordBehaviorEvidence,
  resolveEmployeeCapability,
  syncLegacySkillFields,
} from './employeeEngine';
import {
  abortLogisticsTaskAndReturnCargo,
  createInitialForkliftState,
  createInitialLogisticsZones,
  releaseEmployeeFromLogistics,
  syncLogisticsZonesWithTotals,
} from './logisticsSystem';
import {
  createInitialWarehouseState,
  ensureWarehouseState,
  getWarehouseItemDef,
  isSparePartItem,
  placeWarehousePurchaseOrder,
  registerTruckReceivingOrder,
  releaseStorekeeperFromTasks,
  syncWarehouseMirrors,
} from './warehouseSystem';
import { computeEmergentClimateDriftPerMin } from './supervisorSystem';
import {
  canPlaceMachineInHall,
  findFreePlacementInHalls,
  formatGridCoord,
  getExpansionCost,
  getExpansionDuration,
  getMachineWorldRect,
  getOperationalBays,
  MAX_EXPANSION_LEVEL,
} from './factoryLayout';

export interface FacilityDefinition {
  type: FacilityType;
  name: string;
  description: string;
  cost: number;
  buildMinutes: number;
  expansionRequired: number;
  productivityBonus: number;
}

export const FACILITY_DEFINITIONS: FacilityDefinition[] = [
  { type: 'locker_room', name: 'Vestiário', description: 'Vestiário com armários, bancos e área de troca para entrada e saída de turno.', cost: 1800, buildMinutes: 35, expansionRequired: 0, productivityBonus: 0.018 },
  { type: 'cafeteria', name: 'Refeitório e café', description: 'Refeitório equipado com mesas, balcão térmico, água filtrada e café.', cost: 3200, buildMinutes: 55, expansionRequired: 0, productivityBonus: 0.032 },
  { type: 'rest_area', name: 'Área de descanso', description: 'Espaço reservado com assentos, sombra e ventilação para intervalos da equipe.', cost: 2600, buildMinutes: 45, expansionRequired: 0, productivityBonus: 0.045 },
  { type: 'vending', name: 'Máquina de lanches', description: 'Máquina automática de café e lanches rápidos instalada no corredor.', cost: 950, buildMinutes: 18, expansionRequired: 0, productivityBonus: 0.012 },
  { type: 'admin_office', name: 'Área administrativa', description: 'Escritório destinado a compras, contratos, escalas e arquivos da planta.', cost: 4300, buildMinutes: 70, expansionRequired: 0, productivityBonus: 0.022 },
  { type: 'warehouse', name: 'Almoxarifado ampliado', description: 'Depósito fechado que amplia a capacidade física de estoque de insumos e caixas.', cost: 5200, buildMinutes: 75, expansionRequired: 1, productivityBonus: 0.012 },
  { type: 'loading_dock', name: 'Doca de carga', description: 'Plataforma coberta para embarque, descarga e manobra de caminhões.', cost: 6400, buildMinutes: 90, expansionRequired: 1, productivityBonus: 0.018 },
  { type: 'hr_office', name: 'Departamento de RH', description: 'Sala dedicada a entrevistas, registros de pessoal e atendimento interno.', cost: 5800, buildMinutes: 105, expansionRequired: 1, productivityBonus: 0.012 },
  { type: 'sales_office', name: 'Divisão de vendas', description: 'Escritório comercial para contato com compradores e acompanhamento de pedidos.', cost: 6200, buildMinutes: 110, expansionRequired: 1, productivityBonus: 0.018 },
  { type: 'research_office', name: 'Divisão de pesquisas', description: 'Sala técnica para estudos de novos produtos e levantamentos de processo.', cost: 7600, buildMinutes: 130, expansionRequired: 1, productivityBonus: 0.012 },
  { type: 'quality_lab', name: 'Controle de qualidade', description: 'Bancada de medição e amostragem para inspeção de lotes antes da expedição.', cost: 6900, buildMinutes: 120, expansionRequired: 1, productivityBonus: 0.022 },
  { type: 'marketing_office', name: 'Departamento de marketing', description: 'Setor focado em divulgação comercial, catálogo e presença de mercado.', cost: 6800, buildMinutes: 120, expansionRequired: 2, productivityBonus: 0.014 },
  { type: 'rd_lab', name: 'Pesquisa e desenvolvimento', description: 'Laboratório completo para protótipos, testes de pintura e engenharia industrial.', cost: 9400, buildMinutes: 160, expansionRequired: 2, productivityBonus: 0.026 },
  { type: 'training_center', name: 'Centro de treinamento', description: 'Sala de aula com bancadas didáticas para cursos internos e certificações.', cost: 6200, buildMinutes: 115, expansionRequired: 2, productivityBonus: 0.016 },
  { type: 'recreation_area', name: 'Área de lazer', description: 'Espaço de convivência com mesas e área aberta para pausas entre jornadas.', cost: 5100, buildMinutes: 95, expansionRequired: 2, productivityBonus: 0.028 },
  { type: 'spare_machine', name: 'Máquina reserva antiga', description: 'Equipamento antigo de apoio que assume parte do fluxo quando uma estação principal para.', cost: 7900, buildMinutes: 180, expansionRequired: 1, productivityBonus: 0.007 },
  { type: 'production_hall', name: 'Galpão produtivo modular', description: 'Nova ala produtiva com piso técnico, ponte rolante e 8 espaços (4×2) para máquinas.', cost: 7400, buildMinutes: 85, expansionRequired: 1, productivityBonus: 0.032 },
];


export interface ProductDefinition {
  id: ProductId;
  name: string;
  description: string;
  materialPerUnit: number;
  cycleMultiplier: number;
  defectMultiplier: number;
  unitPrice: number;
  unlockedByResearch?: ProductResearchId;
  recommendedTier: 1 | 2 | 3;
  accentColor: string;
}

export const PRODUCT_DEFINITIONS: ProductDefinition[] = [
  { id: 'basic_component', name: 'Componente básico', description: 'Produto padrão, ciclo rápido e consumo baixo de matéria-prima.', materialPerUnit: 1, cycleMultiplier: 1, defectMultiplier: 1, unitPrice: 82, recommendedTier: 1, accentColor: '#e2e8f0' },
  { id: 'reinforced_panel', name: 'Painel reforçado', description: 'Mais material e tempo de processo, com maior valor de venda.', materialPerUnit: 1.35, cycleMultiplier: 1.22, defectMultiplier: 1.08, unitPrice: 126, recommendedTier: 1, accentColor: '#d4a359' },
  { id: 'precision_assembly', name: 'Conjunto de precisão', description: 'Produto premium: ciclo lento, maior exigência de qualificação e qualidade.', materialPerUnit: 1.2, cycleMultiplier: 1.48, defectMultiplier: 1.34, unitPrice: 168, recommendedTier: 2, accentColor: '#7dd3fc' },
  { id: 'automotive_module', name: 'Módulo automotivo', description: 'Conjunto estrutural desenvolvido em P&D. Maior margem comercial e exigência técnica.', materialPerUnit: 1.55, cycleMultiplier: 1.42, defectMultiplier: 1.25, unitPrice: 238, unlockedByResearch: 'prod_automotive_module', recommendedTier: 2, accentColor: '#38bdf8' },
  { id: 'smart_enclosure', name: 'Gabinete industrial inteligente', description: 'Equipamento de alta complexidade desbloqueado em P&D para contratos industriais avançados.', materialPerUnit: 1.85, cycleMultiplier: 1.65, defectMultiplier: 1.38, unitPrice: 315, unlockedByResearch: 'prod_smart_enclosure', recommendedTier: 3, accentColor: '#a78bfa' },
];
export function getProductDefinition(id: ProductId) { return PRODUCT_DEFINITIONS.find((item) => item.id === id) ?? PRODUCT_DEFINITIONS[0]; }
export function estimateProductRatePerMin(state: ManagementState, productId: ProductId = state.currentProduct): number {
  const product = getProductDefinition(productId);
  const baseLineRate = (1 / (3.5 * product.cycleMultiplier)) * state.productivityMultiplier;
  const auxRate = (state.installedAuxMachines ?? [])
    .filter((m) => m.installRemainingMin <= 0 && m.downtimeRemainingMin <= 0)
    .reduce((sum, m) => sum + (1 / (m.cycleDurationMin * product.cycleMultiplier)) * Math.max(0.65, 1 - m.wear * 0.004), 0);
  return baseLineRate + auxRate;
}
export function estimateContractEtaMin(state: ManagementState, contract: ContractState): number {
  const remaining = Math.max(0, contract.units - contract.deliveredUnits);
  const stock = state.finishedGoodsByProduct[contract.productId] ?? 0;
  const toProduce = Math.max(0, remaining - stock);
  const rate = Math.max(0.025, estimateProductRatePerMin(state, contract.productId));
  const changeover = state.currentProduct === contract.productId || state.productionSetupRemainingMin > 0 ? 0 : 42;
  const production = state.productionSetupRemainingMin + changeover + toProduce / rate;
  // Uma previsão comercial inclui o percurso real configurado, não apenas o tempo de máquina.
  const hasCustomerStop = state.route.includes(contract.routeStop);
  if (!hasCustomerStop) return Number.POSITIVE_INFINITY;
  const logistics = estimateLogisticsRoute(state).durationMin;
  return Math.ceil(production + logistics);
}

export interface LogisticsStopDefinition {
  id: LogisticsStopId;
  name: string;
  role: 'supplier' | 'customer';
  travelMinutes: number;
  serviceMinutes: number;
  routeX: number;
  routeY: number;
}

export const LOGISTICS_STOPS: LogisticsStopDefinition[] = [
  { id: 'supplier_steel', name: 'Metalúrgica Vale', role: 'supplier', travelMinutes: 34, serviceMinutes: 9, routeX: 22, routeY: 5 },
  { id: 'supplier_supplies', name: 'Suprimentos União', role: 'supplier', travelMinutes: 26, serviceMinutes: 7, routeX: 10, routeY: 14 },
  { id: 'client_aurora', name: 'Montadora Aurora', role: 'customer', travelMinutes: 41, serviceMinutes: 12, routeX: 20, routeY: 19 },
  { id: 'client_rede', name: 'Rede Lar', role: 'customer', travelMinutes: 31, serviceMinutes: 10, routeX: 4, routeY: 20 },
];

export interface StaffRoleDefinition {
  role: EmployeeRole;
  name: string;
  description: string;
  salaryPerShift: number;
}

export const STAFF_ROLE_DEFINITIONS: StaffRoleDefinition[] = [
  { role: 'operator', name: 'Operador', description: 'Opera as estações da linha principal (três postos por turno: P-01, M-02 e E-03).', salaryPerShift: 165 },
  { role: 'mechanic', name: 'Mecânico', description: 'Atua nas intervenções técnicas, lubrificação e reparos mecânicos das máquinas.', salaryPerShift: 235 },
  { role: 'supervisor', name: 'Supervisor', description: 'Acompanha os postos do turno, observa ausências e sinaliza ocorrências no chão de fábrica.', salaryPerShift: 245 },
  { role: 'manager', name: 'Gerente', description: 'Cuida da rotina administrativa, escalas, contratos e acompanhamento documental.', salaryPerShift: 315 },
  { role: 'cleaner', name: 'Faxineiro', description: 'Realiza a limpeza e conservação dos corredores, banheiros, refeitório e vestiários.', salaryPerShift: 135 },
  { role: 'hr', name: 'Analista de RH', description: 'Conduz entrevistas, admissões, atendimentos internos e acompanhamento de cursos.', salaryPerShift: 225 },
  { role: 'sales', name: 'Vendedor', description: 'Prospeta compradores, negocia propostas e acompanha contratos comerciais.', salaryPerShift: 220 },
  { role: 'researcher', name: 'Pesquisador', description: 'Executa estudos técnicos de produtos, processos e novas tecnologias.', salaryPerShift: 255 },
  { role: 'quality', name: 'Inspetor de qualidade', description: 'Confere lotes na saída da linha para reter peças defeituosas antes da expedição.', salaryPerShift: 215 },
  { role: 'marketer', name: 'Analista de marketing', description: 'Atua na divulgação da marca, catálogo e relacionamento comercial da fábrica.', salaryPerShift: 230 },
  { role: 'engineer', name: 'Engenheiro de processos', description: 'Conduz projetos industriais no laboratório de P&D e padronização de estações.', salaryPerShift: 295 },
  { role: 'trainer', name: 'Instrutor', description: 'Ministra treinamentos práticos e acompanha certificações no centro de ensino.', salaryPerShift: 205 },
  { role: 'storekeeper', name: 'Almoxarife', description: 'Recebe cargas, confere entregas, organiza o almoxarifado físico e separa peças e materiais por prioridade.', salaryPerShift: 210 },
];

const recruitmentNames = ['Ana Paula', 'João Vitor', 'Paulo Henrique', 'Denise', 'Carlos', 'Letícia', 'André', 'Marta', 'Robson', 'Sueli', 'Bruno', 'Camila', 'Diego', 'Patrícia', 'Érica', 'Samuel', 'Júlia', 'Renato', 'Michele', 'Fábio', 'Tatiane', 'Vitor', 'Luana', 'Eduardo'];
const recruitableRoles = STAFF_ROLE_DEFINITIONS.map((item) => item.role);

export const TRAINING_COURSES: Array<{ id: TrainingCourseId; name: string; description: string; durationMin: number; cost: number; skillGain: number; knowledgeGain: number; certification: string }> = [
  { id: 'machine_operation', name: 'Operação de máquinas', description: 'Treinamento prático em setup, ciclo e rotina de estação industrial.', durationMin: 90, cost: 260, skillGain: 13, knowledgeGain: 8, certification: 'Operação industrial' },
  { id: 'quality_basics', name: 'Qualidade e inspeção', description: 'Estudo de gabaritos, amostragem e identificação de avarias.', durationMin: 75, cost: 230, skillGain: 8, knowledgeGain: 14, certification: 'Controle básico de qualidade' },
  { id: 'maintenance_safety', name: 'Manutenção e segurança', description: 'Práticas de bloqueio, inspeção mecânica e prevenção de acidentes.', durationMin: 120, cost: 390, skillGain: 13, knowledgeGain: 16, certification: 'Segurança e manutenção' },
  { id: 'leadership', name: 'Liderança de equipe', description: 'Comunicação operacional, passagem de turno e coordenação de setor.', durationMin: 105, cost: 330, skillGain: 8, knowledgeGain: 12, certification: 'Liderança operacional' },
  { id: 'process_improvement', name: 'Melhoria de processos', description: 'Análise de fluxo, apontamento de paradas e organização de posto.', durationMin: 150, cost: 520, skillGain: 12, knowledgeGain: 18, certification: 'Melhoria contínua' },
  { id: 'painting_finishing', name: 'Pintura e acabamento eletrostático', description: 'Habilitação técnica para cabines eletrostáticas e robôs de pintura.', durationMin: 95, cost: 340, skillGain: 10, knowledgeGain: 14, certification: 'Pintura industrial' },
  { id: 'forklift_operation', name: 'Operação de empilhadeira', description: 'Capacitação prática em movimentação de paletes, empilhadeira e segurança logística.', durationMin: 80, cost: 290, skillGain: 10, knowledgeGain: 10, certification: 'Operação de empilhadeira' },
  { id: 'warehouse_logistics', name: 'Almoxarifado e controle de estoque', description: 'Práticas de conferência física, endereçamento de prateleiras, inventário e separação por prioridade.', durationMin: 85, cost: 280, skillGain: 10, knowledgeGain: 14, certification: 'Almoxarifado e controle de estoque' },
];

const interviewTopics: Record<InterviewTopic, { label: string; reveal: (candidate: CandidateState) => string }> = {
  experience: { label: 'Experiência anterior', reveal: (c) => c.experienceYears >= 7 ? `Relata ${c.experienceYears.toFixed(1)} anos de experiência na área.` : c.experienceYears >= 3 ? `Relata ${c.experienceYears.toFixed(1)} anos de experiência, principalmente em rotinas operacionais.` : c.experienceYears >= 1 ? `Tem ${c.experienceYears.toFixed(1)} ano(s) de experiência e ainda está consolidando prática.` : 'Está no início da carreira e precisará de acompanhamento próximo.' },
  problem_solving: { label: 'Resolução de problemas', reveal: (c) => c.initiative >= 75 ? 'Apresentou exemplos de iniciativa e solução de problemas sem esperar ordens.' : c.initiative >= 45 ? 'Costuma seguir procedimentos e pede apoio quando encontra algo fora do padrão.' : 'Prefere instruções claras e tende a evitar decisões fora da rotina.' },
  teamwork: { label: 'Trabalho em equipe', reveal: (c) => c.reliability >= 75 ? 'Demonstra histórico consistente de cooperação e cumprimento de combinados.' : c.reliability >= 45 ? 'Trabalha bem em equipes estruturadas, mas precisa de alinhamento frequente.' : 'Há sinais de dificuldade para manter comunicação e compromissos sob pressão.' },
  pressure: { label: 'Reação sob pressão', reveal: (c) => c.knowledge >= 75 && c.loyalty >= 65 ? 'Demonstra domínio técnico e boa estabilidade em situações críticas.' : c.knowledge >= 45 ? 'Consegue lidar com rotinas conhecidas, mas pode cometer erros em situações novas.' : 'Pode perder rendimento em situações de pressão; treinamento será importante.' },
};

function createCandidate(state: ManagementState, index: number, elapsedMin: number): CandidateState {
  const seed = state.nextCandidateId * 37 + index * 19 + state.companyDay * 11;
  const score = (offset: number) => 28 + ((seed * (offset + 3) + offset * 29) % 71);
  const preferredRole = recruitableRoles[(seed + index) % recruitableRoles.length];
  const baseTarget = score(2);
  const competencies = createCompetenciesForRole(preferredRole, seed, baseTarget);
  const personality = pickWeightedPersonality(seed + index * 13);
  const roleSkill = Math.round(computeRoleCompetencyScore(competencies, preferredRole));
  const knowledge = Math.round(
    competencies.technical_knowledge * 0.45 +
      competencies.analysis * 0.25 +
      competencies.quality * 0.18 +
      competencies.organization * 0.12
  );
  return {
    id: `CAND-${String(state.nextCandidateId++).padStart(3, '0')}`,
    name: recruitmentNames[(seed + index) % recruitmentNames.length],
    experienceYears: Math.round((0.3 + ((seed * 13 + 17) % 115) / 10) * 10) / 10,
    knowledge,
    skill: roleSkill,
    reliability: score(3),
    initiative: score(4),
    loyalty: score(5),
    preferredRole,
    competencies,
    personality,
    interviewed: [],
    revealed: {},
    availableUntilMin: elapsedMin + 520,
  };
}

export function refreshCandidates(state: ManagementState, elapsedMin: number): void {
  state.candidates = state.candidates.filter((candidate) => candidate.availableUntilMin >= elapsedMin);
  while (state.candidates.length < 4) state.candidates.push(createCandidate(state, state.candidates.length, elapsedMin));
  state.lastCandidateRefreshMin = elapsedMin;
}

export function interviewCandidate(state: ManagementState, candidateId: string, topic: InterviewTopic, elapsedMin: number): string | null {
  const candidate = state.candidates.find((item) => item.id === candidateId);
  if (!candidate || candidate.interviewed.includes(topic)) return null;
  const answer = interviewTopics[topic].reveal(candidate);
  candidate.interviewed.push(topic);
  candidate.revealed[topic] = answer;
  // Entrevistas mostram a fala do candidato, sem revelar variáveis internas diretamente.
  if (candidate.reliability < 32 && topic !== 'teamwork') {
    candidate.revealed[topic] = `${answer} Disse ainda: "Na antiga firma eu tocava três setores sozinho, sem errar nenhuma peça."`;
  }
  return candidate.revealed[topic] ?? null;
}


export function postAccounting(
  state: ManagementState,
  category: AccountingCategory,
  description: string,
  amount: number,
  timeMin = -1
): AccountingEntry {
  state.cash += amount;
  const entry: AccountingEntry = {
    id: `FIN-${state.nextLedgerId++}`,
    timeMin: timeMin < 0 ? state.currentTimeMin : state.totalElapsedMin + timeMin,
    category,
    description,
    amount: Math.round(amount * 100) / 100,
    balanceAfter: Math.round(state.cash * 100) / 100,
  };
  state.ledger.push(entry);
  if (state.ledger.length > 160) state.ledger.splice(0, state.ledger.length - 160);
  if (amount > 0 && category === 'revenue') state.totalRevenue += amount;
  if (amount < 0 && category !== 'capital') state.totalExpenses += Math.abs(amount);
  if (category === 'severance' && amount < 0) state.totalSeverancePaid += Math.abs(amount);
  return entry;
}

export function getActiveShift(elapsedMin: number, shiftCount: 1 | 2 | 3): 1 | 2 | 3 {
  return Math.min(shiftCount, Math.floor(Math.max(0, elapsedMin) / 480) + 1) as 1 | 2 | 3;
}

export function estimateSeverance(employee: EmployeeState): number {
  // Abstração de gameplay: multa de 40% do FGTS acumulado + aviso de um turno.
  return Math.ceil(employee.fgtsBalance * 0.40 + employee.salaryPerShift);
}

export function recordEmployeeHistory(
  state: ManagementState,
  employee: EmployeeState,
  event: string,
  elapsedMin = 0
): void {
  if (!employee.history) employee.history = [];
  const label = `D${state.companyDay} ${formatShiftTime(Math.max(0, elapsedMin % 480))}`;
  employee.history.push({ timeLabel: label, event });
  if (employee.history.length > 24) {
    employee.history.splice(0, employee.history.length - 24);
  }
}

export function isRoleAvailableForSwitch(state: ManagementState, role: EmployeeRole): boolean {
  const departmentByRole: Partial<Record<EmployeeRole, FacilityType>> = {
    manager: 'admin_office',
    hr: 'hr_office',
    sales: 'sales_office',
    researcher: 'research_office',
    marketer: 'marketing_office',
    engineer: 'rd_lab',
    trainer: 'training_center',
  };
  const required = departmentByRole[role];
  if (!required) return true;
  return state.facilities.some(
    (facility) =>
      facility.type === required &&
      facility.constructionRemainingMin <= 0 &&
      facility.repairRemainingMin <= 0 &&
      !facility.issue
  );
}

export function syncDutyCounts(
  state: ManagementState,
  absoluteTimeMin = state.currentTimeMin
): void {
  ensureManagementArchitecture(state);
  const shift = state.activeShift;
  const trainingIds = new Set(state.trainingAssignments.map((item) => item.employeeId));
  const onDuty = state.employees.filter((employee) => {
    if (!isEmployeeAvailableForDuty(employee)) return false;
    const shiftEnd = employee.shift * 480;
    const absShiftEnd = state.totalElapsedMin + shiftEnd;
    const inShift = employee.shift === shift;
    const inOvertime =
      employee.overtimeUntilMin >= absoluteTimeMin &&
      absoluteTimeMin >= absShiftEnd &&
      absoluteTimeMin <= absShiftEnd + 120;
    return inShift || inOvertime;
  });
  const productiveDuty = onDuty.filter(
    (employee) =>
      !trainingIds.has(employee.id) &&
      employee.refusingUntilMin <= absoluteTimeMin &&
      (employee.breakBehavior ?? 'working') === 'working'
  );
  state.operatorsOnDuty = productiveDuty.filter(
    (employee) => employee.role === 'operator' || employee.assignedMachineId !== null
  ).length;
  state.mechanicsOnDuty = productiveDuty.filter((employee) => employee.role === 'mechanic').length;
  state.supervisorsOnDuty = productiveDuty.filter(
    (employee) => employee.role === 'supervisor'
  ).length;
  state.managersOnDuty = productiveDuty.filter((employee) => employee.role === 'manager').length;
  state.cleanersOnDuty = productiveDuty.filter((employee) => employee.role === 'cleaner').length;
  const activeOperators = productiveDuty.filter(
    (employee) => employee.role === 'operator' || employee.assignedMachineId !== null
  );
  state.averageSkill = activeOperators.length
    ? activeOperators.reduce(
        (sum, employee) => sum + computeRoleCompetencyScore(employee.competencies, 'operator'),
        0
      ) / activeOperators.length
    : 0;
  state.averageKnowledge = activeOperators.length
    ? activeOperators.reduce((sum, employee) => sum + employee.knowledge, 0) / activeOperators.length
    : 0;
}

export function assignEmployeeToMachine(
  state: ManagementState,
  employeeId: string,
  machineId: MachineId | null,
  elapsedMin: number
): { ok: boolean; displacedName?: string } {
  const employee = state.employees.find((item) => item.id === employeeId && item.active);
  if (!employee) return { ok: false };
  if (employee.assignedMachineId === machineId) return { ok: false };

  let displacedName: string | undefined;
  if (machineId !== null) {
    const previousHolder = state.employees.find(
      (item) =>
        item.active &&
        item.id !== employee.id &&
        item.shift === employee.shift &&
        item.assignedMachineId === machineId
    );
    if (previousHolder) {
      previousHolder.assignedMachineId = null;
      displacedName = previousHolder.name;
      recordEmployeeHistory(
        state,
        previousHolder,
        `Posto liberado (${machineId.toUpperCase()}) para ${employee.name}`,
        elapsedMin
      );
    }
  }

  const labels: Record<MachineId, string> = {
    press: 'Prensa P-01',
    assembly: 'Montagem M-02',
    packaging: 'Embalagem E-03',
  };
  employee.assignedMachineId = machineId;
  recordEmployeeHistory(
    state,
    employee,
    machineId ? `Designado para ${labels[machineId]}` : 'Ficou sem máquina designada',
    elapsedMin
  );
  syncDutyCounts(state, state.totalElapsedMin + elapsedMin);
  return { ok: true, displacedName };
}

export function changeEmployeeRole(
  state: ManagementState,
  employeeId: string,
  newRole: EmployeeRole,
  elapsedMin: number
): boolean {
  const employee = state.employees.find((item) => item.id === employeeId && item.active);
  if (!employee || employee.role === newRole) return false;
  if (!isRoleAvailableForSwitch(state, newRole)) return false;

  const def = STAFF_ROLE_DEFINITIONS.find((item) => item.role === newRole);
  if (!def) return false;

  ensureEmployeeArchitecture(employee);
  // Mudança de cargo NUNCA apaga ou substitui competências; apenas reavalia o peso para o novo cargo.
  employee.role = newRole;
  syncLegacySkillFields(employee);
  employee.salaryPerShift = Math.max(employee.salaryPerShift, def.salaryPerShift);
  if (newRole !== 'operator' && employee.assignedMachineId !== null) {
    employee.assignedMachineId = null;
  }
  if (newRole !== 'mechanic' && employee.activeTicketId) {
    const ticket = state.maintenanceTickets.find((t) => t.id === employee.activeTicketId);
    if (ticket && ticket.stage !== 'released' && ticket.stage !== 'aborted_false_alarm') {
      ticket.assignedMechanicId = null;
      ticket.stage = 'queued';
      ticket.visibleAction = 'Aguardando outro mecânico assumir chamado';
    }
    employee.activeTicketId = null;
    employee.mechanicActionLabel = null;
  }
  if (employee.activeLogisticsTaskId) {
    const logTask = state.logisticsTasks.find((t) => t.id === employee.activeLogisticsTaskId);
    if (logTask) {
      abortLogisticsTaskAndReturnCargo(state, logTask, employee);
    } else {
      releaseEmployeeFromLogistics(state, employee);
    }
  }
  if (newRole !== 'supervisor' && employee.supervisorState) {
    if (
      employee.supervisorState.targetKind === 'quality_escalation' &&
      employee.supervisorState.targetId
    ) {
      const esc = state.qaEscalations.find(
        (e) => e.id === employee.supervisorState?.targetId && e.status === 'supervisor_checking'
      );
      if (esc) esc.status = 'pending';
    }
    employee.supervisorState = undefined;
  }
  if (newRole !== 'quality' && employee.qaState) {
    employee.qaState = undefined;
  }
  if (newRole !== 'storekeeper' && employee.storekeeperState) {
    releaseStorekeeperFromTasks(state, employee);
  }
  recordEmployeeHistory(state, employee, `Função alterada para ${def.name}`, elapsedMin);
  syncDutyCounts(state, state.totalElapsedMin + elapsedMin);
  return true;
}

export function hireEmployee(state: ManagementState, role: EmployeeRole, shift: 1 | 2 | 3, elapsedMin: number, candidateId?: string): EmployeeState | null {
  if (shift > state.shiftCount) return null;
  const definition = STAFF_ROLE_DEFINITIONS.find((item) => item.role === role);
  if (!definition) return null;
  const departmentByRole: Partial<Record<EmployeeRole, FacilityType>> = {
    manager: 'admin_office', hr: 'hr_office', sales: 'sales_office', researcher: 'research_office',
    marketer: 'marketing_office', engineer: 'rd_lab', trainer: 'training_center',
  };
  const requiredDepartment = departmentByRole[role];
  if (requiredDepartment && !state.facilities.some((facility) => facility.type === requiredDepartment && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0 && !facility.issue)) return null;
  const fee = Math.ceil(definition.salaryPerShift * 0.35);
  if (state.cash < fee) return null;
  const candidateIndex = candidateId ? state.candidates.findIndex((item) => item.id === candidateId) : -1;
  const candidate = candidateIndex >= 0 ? state.candidates[candidateIndex] : null;
  const id = `EMP-${String(state.nextEmployeeId++).padStart(3, '0')}`;
  const linkedWorkerId: EmployeeState['linkedWorkerId'] = undefined;
  const hireSeed = state.nextEmployeeId * 41 + Math.round(candidate?.reliability ?? 50) * 7 + state.companyDay * 13;
  const personality: WorkerPersonality = candidate?.personality ?? pickWeightedPersonality(hireSeed);
  const competencies = candidate?.competencies
    ? { ...candidate.competencies }
    : createCompetenciesForRole(
        candidate?.preferredRole ?? role,
        hireSeed,
        candidate?.skill ?? 48
      );

  let assignedMachineId: MachineId | null = null;
  if (role === 'operator') {
    const stations: MachineId[] = ['press', 'assembly', 'packaging'];
    assignedMachineId =
      stations.find(
        (mId) =>
          !state.employees.some(
            (e) => e.active && e.shift === shift && e.assignedMachineId === mId
          )
      ) ?? null;
  }

  const absNow = state.totalElapsedMin + elapsedMin;
  const experienceYears = candidate?.experienceYears ?? 0.5;
  const employee: EmployeeState = {
    id,
    name: candidate?.name ?? recruitmentNames[(state.nextEmployeeId - 2) % recruitmentNames.length],
    hiredRole: role,
    role,
    assignedMachineId,
    shift,
    salaryPerShift: definition.salaryPerShift,
    hiredAtMin: elapsedMin,
    fgtsBalance: 0,
    shiftsWorked: 0,
    active: true,
    linkedWorkerId,
    experienceYears,
    knowledge: candidate?.knowledge ?? 45,
    skill: candidate?.skill ?? 45,
    competencies,
    reliability: candidate?.reliability ?? 55,
    initiative: candidate?.initiative ?? 40,
    loyalty: candidate?.loyalty ?? 58,
    promotionLevel: 0,
    overtimeUntilMin: -1,
    certifications: [],
    warnings: [],
    hrCaseOpen: false,
    personality,
    condition: createDefaultCondition({
      hunger: 16,
      sleep: shift === 3 ? 28 : 16,
      stress: 16,
      motivation: candidate?.loyalty ?? 62,
    }),
    workStatus: 'working',
    medicalLeave: null,
    behaviorEvidence: [],
    roleExperienceMin: {
      [candidate?.preferredRole ?? role]: Math.round(experienceYears * 480),
    },
    pressuredUntilMin: -1,
    restBreakUntilMin: -1,
    refusingUntilMin: -1,
    pressureCountToday: 0,
    onDayOff: false,
    pendingRequest: null,
    lastDialogue: null,
    history: [
      {
        timeLabel: `D${state.companyDay} ${formatShiftTime(Math.max(0, elapsedMin % 480))}`,
        event: `Admitido como ${definition.name}${assignedMachineId ? ` (${assignedMachineId === 'press' ? 'P-01' : assignedMachineId === 'assembly' ? 'M-02' : 'E-03'})` : ''}`,
      },
    ],
    activeBubble: null,
    nextBubbleAtMin: absNow + 18 + ((state.nextEmployeeId * 7) % 18),
    colleagueTargetId: null,
    breakBehavior: 'working',
    breakStartedAtMin: 0,
    nextBreakAtMin: state.totalElapsedMin + Math.max(elapsedMin, (shift - 1) * 480) + 82 + ((id.charCodeAt(id.length - 1) * 17) % 43),
  };
  syncLegacySkillFields(employee);
  postAccounting(state, 'recruitment', `Custo de admissão: ${employee.name} (${definition.name})`, -fee, elapsedMin);
  state.employees.push(employee);
  state.hiresToday += 1;
  if (candidateIndex >= 0) state.candidates.splice(candidateIndex, 1);
  syncDutyCounts(state, absNow);
  return employee;
}

export function warnEmployee(state: ManagementState, employeeId: string, elapsedMin: number, reason = 'Orientação formal de desempenho'): number {
  const employee = state.employees.find((item) => item.id === employeeId && item.active);
  if (!employee) return 0;
  const now = state.totalElapsedMin + elapsedMin;
  employee.warnings = (employee.warnings ?? []).filter((time) => now - time <= 10080);
  employee.warnings.push(now);
  employee.hrCaseOpen = employee.warnings.length >= 2 || employee.loyalty < 42;
  recordEmployeeHistory(state, employee, `Advertência: ${reason}`, elapsedMin);
  return employee.warnings.length;
}

export function resolveEmployeeHR(state: ManagementState, employeeId: string, elapsedMin: number): boolean {
  const employee = state.employees.find((item) => item.id === employeeId && item.active && item.hrCaseOpen);
  const hasHr = state.facilities.some((facility) => facility.type === 'hr_office' && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0 && !facility.issue)
    && state.employees.some((item) => item.active && item.shift === state.activeShift && item.role === 'hr');
  if (!employee || !hasHr || state.cash < 120) return false;
  postAccounting(state, 'recruitment', `Atendimento de RH: ${employee.name}`, -120, elapsedMin);
  employee.hrCaseOpen = false;
  employee.loyalty = Math.min(100, employee.loyalty + 14);
  employee.reliability = Math.min(100, employee.reliability + 4);
  state.workerMorale = Math.min(100, state.workerMorale + 3);
  return true;
}

export function dismissEmployee(state: ManagementState, employeeId: string, elapsedMin: number, cause: 'without_cause' | 'just_cause' = 'without_cause'): { employee: EmployeeState; cost: number } | null {
  const employee = state.employees.find((item) => item.id === employeeId && item.active);
  if (!employee) return null;
  const now = state.totalElapsedMin + elapsedMin;
  employee.warnings = (employee.warnings ?? []).filter((time) => now - time <= 10080);
  if (cause === 'just_cause' && employee.warnings.length < 3) return null;
  const fgtsFine = cause === 'without_cause' ? Math.ceil(employee.fgtsBalance * 0.40) : 0;
  const noticePay = cause === 'without_cause' ? employee.salaryPerShift : 0;
  const cost = fgtsFine + noticePay;
  employee.active = false;
  if (employee.activeTicketId) {
    const ticket = state.maintenanceTickets.find((t) => t.id === employee.activeTicketId);
    if (ticket && ticket.stage !== 'released' && ticket.stage !== 'aborted_false_alarm') {
      ticket.assignedMechanicId = null;
      ticket.stage = 'queued';
      ticket.visibleAction = 'Chamado reaberto após desligamento';
    }
    employee.activeTicketId = null;
    employee.mechanicActionLabel = null;
  }
  if (employee.activeLogisticsTaskId) {
    const logTask = state.logisticsTasks.find((t) => t.id === employee.activeLogisticsTaskId);
    if (logTask) {
      abortLogisticsTaskAndReturnCargo(state, logTask, employee);
    } else {
      releaseEmployeeFromLogistics(state, employee);
    }
  }
  if (employee.supervisorState) {
    if (
      employee.supervisorState.targetKind === 'quality_escalation' &&
      employee.supervisorState.targetId
    ) {
      const esc = state.qaEscalations.find(
        (e) => e.id === employee.supervisorState?.targetId && e.status === 'supervisor_checking'
      );
      if (esc) esc.status = 'pending';
    }
    employee.supervisorState = undefined;
  }
  if (employee.qaState) {
    employee.qaState = undefined;
  }
  if (employee.storekeeperState) {
    releaseStorekeeperFromTasks(state, employee);
  }
  state.departuresToday += 1;
  if (fgtsFine > 0) postAccounting(state, 'severance', `Multa rescisória de FGTS (40%): ${employee.name}`, -fgtsFine, elapsedMin);
  if (noticePay > 0) postAccounting(state, 'severance', `Aviso prévio simulado: ${employee.name}`, -noticePay, elapsedMin);
  if (cause === 'just_cause') postAccounting(state, 'severance', `Desligamento por justa causa: ${employee.name}`, 0, elapsedMin);
  syncDutyCounts(state, now);
  return { employee: { ...employee }, cost };
}

export function setShiftCount(state: ManagementState, shiftCount: 1 | 2 | 3, elapsedMin: number): boolean {
  const activeShift = getActiveShift(elapsedMin, state.shiftCount);
  if (shiftCount < activeShift || shiftCount < 1 || shiftCount > 3) return false;
  if (state.employees.some((employee) => employee.active && employee.shift > shiftCount)) return false;
  state.shiftCount = shiftCount;
  return true;
}

const initialOffers: Omit<ContractOffer, 'id'>[] = [
  { kind: 'sale', partner: 'Montadora Aurora', title: 'Fornecimento contínuo (20 cx/dia · 30 dias)', routeStop: 'client_aurora', units: 20, productId: 'basic_component', unitPrice: 104, expiresAtMin: 300, deadlineMin: 460, leadTimeMin: 0, penaltyPerUnit: 16, description: 'Contrato recorrente: entregar 20 caixas por dia durante 30 dias.', isRecurring: true, frequencyShifts: 1, durationCycles: 30, recurringNote: '20 cx/dia · 30 dias' },
  { kind: 'purchase', partner: 'Metalúrgica Vale', title: 'Abastecimento contínuo (60 chapas/ciclo)', routeStop: 'supplier_steel', units: 60, unitPrice: 21, productId: 'basic_component', expiresAtMin: 300, deadlineMin: 440, leadTimeMin: 95, penaltyPerUnit: 0, description: 'Fornecimento contínuo de chapas a cada turno com retirada pela logística.', isRecurring: true, frequencyShifts: 1, durationCycles: 15, recurringNote: '60 un./dia · 15 dias' },
];

function makeInitialOffers(): ContractOffer[] {
  return initialOffers.slice(0, 1).map((offer, index) => ({ ...offer, id: `PROP-${index + 1}` }));
}

export function createInitialManagementState(): ManagementState {
  const state: ManagementState = {
    cash: 0,
    rawMaterial: 118,
    finishedGoods: 0,
    expansionLevel: 0,
    expansionRemainingMin: 0,
    expansionTargetLevel: 0,
    facilities: [],
    offers: makeInitialOffers(),
    contracts: [],
    route: [],
    trip: { active: false, stopIndex: 0, remainingMin: 0, phase: 'travel', currentStop: null, deliveredAtStops: 0, operatingCost: 0 },
    vehicleAvailable: true,
    workerFatigue: 16,
    workerMorale: 64,
    adminBacklog: 0,
    reputation: 60,
    productivityMultiplier: 1,
    nextFacilityId: 1,
    nextOfferId: 5,
    lastOfferRefreshMin: 0,
    rawMaterialLowEmitted: false,
    rawMaterialEmptyEmitted: false,
    shiftCount: 1,
    activeShift: 1,
    employees: [
      {
        id: 'EMP-001', name: 'Marcos', hiredRole: 'operator', role: 'operator', assignedMachineId: 'press', shift: 1, salaryPerShift: 165, hiredAtMin: -3840, fgtsBalance: 105.6, shiftsWorked: 8, active: true, linkedWorkerId: 'marcos', experienceYears: 5.2, knowledge: 74, skill: 78,
        competencies: createCompetenciesForRole('operator', 101, 78, {
          operation: 84,
          quality: 78,
          safety: 80,
          technical_knowledge: 74,
          organization: 70,
          maintenance: 54,
          leadership: 44,
          people_management: 42,
          communication: 52,
          analysis: 68,
          negotiation: 34,
          creativity: 46,
          training: 55,
          commercial: 28,
        }),
        reliability: 78, initiative: 58, loyalty: 70, promotionLevel: 0, overtimeUntilMin: -1, certifications: ['Operação industrial'], warnings: [], hrCaseOpen: false,
        personality: 'meticulous',
        condition: createDefaultCondition({ hunger: 16, sleep: 14, stress: 18, motivation: 72 }),
        workStatus: 'working', medicalLeave: null, behaviorEvidence: [], roleExperienceMin: { operator: 2496 },
        pressuredUntilMin: -1, restBreakUntilMin: -1, refusingUntilMin: -1, pressureCountToday: 0, onDayOff: false, pendingRequest: null, lastDialogue: null,
        history: [{ timeLabel: 'Admissão', event: 'Contratado como Operador · lotado na Prensa P-01' }],
        activeBubble: null, nextBubbleAtMin: 18, colleagueTargetId: null, breakBehavior: 'working',
      },
      {
        id: 'EMP-002', name: 'Clara', hiredRole: 'operator', role: 'operator', assignedMachineId: 'assembly', shift: 1, salaryPerShift: 165, hiredAtMin: -3840, fgtsBalance: 105.6, shiftsWorked: 8, active: true, linkedWorkerId: 'clara', experienceYears: 3.6, knowledge: 62, skill: 68,
        competencies: createCompetenciesForRole('operator', 202, 68, {
          operation: 70,
          quality: 68,
          safety: 64,
          technical_knowledge: 62,
          organization: 72,
          maintenance: 42,
          leadership: 66,
          people_management: 64,
          communication: 70,
          analysis: 64,
          negotiation: 54,
          creativity: 56,
          training: 58,
          commercial: 48,
        }),
        reliability: 84, initiative: 82, loyalty: 76, promotionLevel: 0, overtimeUntilMin: -1, certifications: [], warnings: [], hrCaseOpen: false,
        personality: 'ambitious',
        condition: createDefaultCondition({ hunger: 15, sleep: 15, stress: 16, motivation: 76 }),
        workStatus: 'working', medicalLeave: null, behaviorEvidence: [], roleExperienceMin: { operator: 1728 },
        pressuredUntilMin: -1, restBreakUntilMin: -1, refusingUntilMin: -1, pressureCountToday: 0, onDayOff: false, pendingRequest: null, lastDialogue: null,
        history: [{ timeLabel: 'Admissão', event: 'Contratada como Operadora · lotada na Montagem M-02' }],
        activeBubble: null, nextBubbleAtMin: 26, colleagueTargetId: null, breakBehavior: 'working',
      },
      {
        id: 'EMP-003', name: 'Tiago', hiredRole: 'operator', role: 'operator', assignedMachineId: 'packaging', shift: 1, salaryPerShift: 165, hiredAtMin: -3840, fgtsBalance: 105.6, shiftsWorked: 8, active: true, linkedWorkerId: 'tiago', experienceYears: 1.4, knowledge: 42, skill: 48,
        competencies: createCompetenciesForRole('operator', 303, 48, {
          operation: 49,
          quality: 46,
          safety: 48,
          technical_knowledge: 44,
          organization: 50,
          maintenance: 32,
          leadership: 38,
          people_management: 44,
          communication: 66,
          analysis: 42,
          negotiation: 54,
          creativity: 52,
          training: 36,
          commercial: 62,
        }),
        reliability: 68, initiative: 54, loyalty: 64, promotionLevel: 0, overtimeUntilMin: -1, certifications: [], warnings: [], hrCaseOpen: false,
        personality: 'talkative',
        condition: createDefaultCondition({ hunger: 20, sleep: 20, stress: 19, motivation: 64 }),
        workStatus: 'working', medicalLeave: null, behaviorEvidence: [], roleExperienceMin: { operator: 672 },
        pressuredUntilMin: -1, restBreakUntilMin: -1, refusingUntilMin: -1, pressureCountToday: 0, onDayOff: false, pendingRequest: null, lastDialogue: null,
        history: [{ timeLabel: 'Admissão', event: 'Contratado como Operador · lotado na Embalagem E-03' }],
        activeBubble: null, nextBubbleAtMin: 34, colleagueTargetId: null, breakBehavior: 'working',
      },
    ],
    ledger: [],
    nextEmployeeId: 4,
    nextLedgerId: 1,
    lastPayrollShift: 0,
    operatorsOnDuty: 3,
    mechanicsOnDuty: 0,
    supervisorsOnDuty: 0,
    managersOnDuty: 0,
    cleanersOnDuty: 0,
    staffingMultiplier: 1,
    totalPayroll: 0,
    totalFgts: 0,
    totalRevenue: 0,
    totalExpenses: 0,
    totalSeverancePaid: 0,
    currentTimeMin: 0,
    companyDay: 1,
    totalElapsedMin: 0,
    lastDayDurationMin: 480,
    candidates: [],
    nextCandidateId: 1,
    trainingAssignments: [],
    researchPoints: 0,
    activeResearch: null,
    researchProgress: 0,
    completedResearch: [],
    averageSkill: 65,
    averageKnowledge: 59,
    overtimeUntilMin: -1,
    overtimeCostToday: 0,
    bonusPaidToday: 0,
    trainingCostToday: 0,
    promotionsToday: 0,
    hiresToday: 0,
    departuresToday: 0,
    lastTurnoverCheckShift: 0,
    lastCandidateRefreshMin: 0,
    lastTaxDay: 0,
    qualityInspections: 0,
    defectsCaught: 0,
    currentProduct: 'basic_component',
    finishedGoodsByProduct: { basic_component: 0, reinforced_panel: 0, precision_assembly: 0, automotive_module: 0, smart_enclosure: 0 },
    productionSetupRemainingMin: 0,
    pendingNightMaintenance: [],
    maintenanceFallback: { press: 'stop', assembly: 'stop', packaging: 'stop' },
    supervisorAlertFlags: [],
    installedAuxMachines: [],
    nextAuxMachineId: 1,
    unlockedProducts: ['basic_component', 'reinforced_panel', 'precision_assembly'],
    activeProductResearch: null,
    productResearchProgress: 0,
    completedProductResearch: [],
    unlockedTech: [],
    activeTechResearch: null,
    techResearchProgress: 0,
    completedTechResearch: [],
    paintCoatedUnitsToday: 0,
    spareParts: createInitialSpareParts(),
    ownedSpecialTools: [],
    maintenanceTickets: [],
    maintenanceLogs: [],
    callerCredibility: {},
    nextTicketSeq: 1,
    safetyIncidents: [],
    situationInterpretations: [],
    logisticsZones: createInitialLogisticsZones(118),
    logisticsTasks: [],
    nextLogisticsTaskSeq: 1,
    forklift: createInitialForkliftState(),
    supervisorLogs: [],
    supervisorAdvisories: [],
    nextSupervisorLogSeq: 1,
    qaInspections: [],
    qaPendingCalls: [],
    qaEscalations: [],
    qaMetrics: createInitialQAMetrics(),
    nextQASeq: 1,
    warehouse: createInitialWarehouseState(70, createInitialSpareParts(), 3, 140),
    autoHandledSummary: {
      routineRestocks: 0,
      autoAssignments: 0,
      commissioningGuides: 0,
      facilityRepairs: 0,
      qaResolutions: 0,
      warehouseCleanups: 0,
      employeeMediations: 0,
      autoTrainings: 0,
      autoResearchStarts: 0,
      autoBreaks: 0,
      autoContracts: 0,
      autoMaintenanceScheduled: 0,
      proposalsGenerated: 0,
    },
    directives: ['production'],
    routineBudgetLevel: 'balanced',
    routineAutoSpentToday: 0,
    proposals: [],
    nextProposalSeq: 1,
    activeFinancings: [],
    lastProposalAtMin: -60,
    proposalCooldownByKey: {},
  };
  for (const emp of state.employees) {
    syncLegacySkillFields(emp);
  }
  postAccounting(state, 'capital', 'Capital inicial da empresa', 18000, 0);
  refreshCandidates(state, 0);
  return state;
}

export function getFacilityDefinition(type: FacilityType): FacilityDefinition {
  return FACILITY_DEFINITIONS.find((item) => item.type === type)!;
}

export function startFacilityConstruction(state: ManagementState, type: FacilityType): boolean {
  const def = getFacilityDefinition(type);
  const count = state.facilities.filter((facility) => facility.type === type).length;

  if (type === 'production_hall') {
    if (count >= MAX_EXPANSION_LEVEL) return false;
    const requiredExpansion = count + 1;
    const cost = def.cost + count * 1200;
    if (state.expansionLevel < requiredExpansion || state.cash < cost) return false;
    const wingLabel = `Ala ${count + 2}`;
    const hallName = `Galpão produtivo (${wingLabel})`;
    postAccounting(state, 'investment', `Construção: ${hallName}`, -cost);
    const facility: FacilityState = {
      id: `FAC-${state.nextFacilityId++}`,
      type,
      name: hallName,
      level: 1,
      condition: 100,
      constructionRemainingMin: def.buildMinutes,
      repairRemainingMin: 0,
      issue: null,
      issueSeverity: 0,
    };
    state.facilities.push(facility);
    return true;
  }

  const repeatable = type === 'vending' || type === 'warehouse' || type === 'loading_dock';
  if (!repeatable && count > 0) return false;
  if (repeatable && count >= 2) return false;
  const requiredExpansion = count > 0 ? 2 : def.expansionRequired;
  if (state.expansionLevel < requiredExpansion || state.cash < def.cost) return false;
  postAccounting(state, 'investment', `Construção: ${def.name}`, -def.cost);
  const facility: FacilityState = {
    id: `FAC-${state.nextFacilityId++}`,
    type,
    name: count > 0 ? `${def.name} ${count + 1}` : def.name,
    level: 1,
    condition: 100,
    constructionRemainingMin: def.buildMinutes,
    repairRemainingMin: 0,
    issue: null,
    issueSeverity: 0,
  };
  state.facilities.push(facility);
  return true;
}

export function expandFactory(state: ManagementState): boolean {
  if (
    state.expansionLevel + (state.expansionRemainingMin > 0 ? 1 : 0) >= MAX_EXPANSION_LEVEL ||
    state.expansionRemainingMin > 0
  ) {
    return false;
  }
  const nextLevel = state.expansionLevel + 1;
  const cost = getExpansionCost(nextLevel);
  if (state.cash < cost) return false;
  postAccounting(state, 'investment', `Obra de expansão industrial · módulo ${nextLevel}`, -cost);
  state.expansionTargetLevel = nextLevel;
  state.expansionRemainingMin = getExpansionDuration(nextLevel);
  return true;
}

export function signContract(state: ManagementState, offerId: string, elapsedMin: number): ContractState | null {
  const index = state.offers.findIndex((offer) => offer.id === offerId);
  if (index < 0) return null;
  const offer = state.offers[index];
  const totalCost = offer.kind === 'purchase' ? offer.units * offer.unitPrice : 0;
  if (state.cash < totalCost) return null;
  if (totalCost > 0) postAccounting(state, 'purchase', `Contrato de compra firmado: ${offer.title}`, -totalCost, elapsedMin);
  const contract: ContractState = {
    ...offer,
    status: 'active',
    acceptedAtMin: state.totalElapsedMin + elapsedMin,
    deadlineMin: state.totalElapsedMin + elapsedMin + offer.deadlineMin,
    deliveredUnits: 0,
    paymentTotal: 0,
    extensionUsed: false,
  };
  state.contracts.push(contract);
  state.offers.splice(index, 1);
  if (offer.kind === 'purchase') state.adminBacklog += 8;
  else state.adminBacklog += 12;
  return contract;
}

export function declineContract(state: ManagementState, offerId: string): void {
  state.offers = state.offers.filter((offer) => offer.id !== offerId);
}

export function toggleRouteStop(state: ManagementState, stopId: LogisticsStopId): void {
  if (state.trip.active) return;
  const index = state.route.indexOf(stopId);
  if (index >= 0) state.route.splice(index, 1);
  else state.route.push(stopId);
}

export function moveRouteStop(state: ManagementState, index: number, direction: -1 | 1): void {
  if (state.trip.active) return;
  const next = index + direction;
  if (index < 0 || next < 0 || index >= state.route.length || next >= state.route.length) return;
  const current = state.route[index];
  state.route[index] = state.route[next];
  state.route[next] = current;
}

function hasOperationalDock(state: ManagementState): boolean {
  return state.facilities.some((facility) => facility.type === 'loading_dock'
    && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0 && !facility.issue);
}

function travelMinutesBetween(fromId: LogisticsStopId | null, toId: LogisticsStopId | null, state: ManagementState): number {
  const from = fromId ? LOGISTICS_STOPS.find((stop) => stop.id === fromId) : null;
  const to = toId ? LOGISTICS_STOPS.find((stop) => stop.id === toId) : null;
  const distance = Math.hypot((to?.routeX ?? 0) - (from?.routeX ?? 0), (to?.routeY ?? 0) - (from?.routeY ?? 0));
  const dockReduction = hasOperationalDock(state) ? 8 : 0;
  return Math.max(12, Math.round(distance * 1.5) - dockReduction);
}

export function estimateLogisticsRoute(state: ManagementState): { durationMin: number; operatingCost: number } {
  if (state.route.length === 0) return { durationMin: 0, operatingCost: 0 };
  let durationMin = 0;
  let previous: LogisticsStopId | null = null;
  for (const stopId of state.route) {
    durationMin += travelMinutesBetween(previous, stopId, state);
    durationMin += LOGISTICS_STOPS.find((stop) => stop.id === stopId)?.serviceMinutes ?? 0;
    previous = stopId;
  }
  durationMin += travelMinutesBetween(previous, null, state);
  const operatingCost = Math.round(durationMin * 1.65 + state.route.length * 45);
  return { durationMin: Math.round(durationMin), operatingCost };
}

export function dispatchVehicle(state: ManagementState): boolean {
  if (state.trip.active || state.route.length === 0) return false;
  const estimate = estimateLogisticsRoute(state);
  if (state.cash < estimate.operatingCost) return false;
  const first = LOGISTICS_STOPS.find((stop) => stop.id === state.route[0]);
  if (!first) return false;

  syncLogisticsZonesWithTotals(state);

  // Calcula quantas caixas acabadas precisam ser carregadas fisicamente para entregas nesta rota
  let plannedLoadBoxes = 0;
  for (const stopId of state.route) {
    const stop = LOGISTICS_STOPS.find((s) => s.id === stopId);
    if (!stop || stop.role !== 'customer') continue;
    for (const contract of state.contracts) {
      if (contract.status !== 'active' || contract.kind !== 'sale' || contract.routeStop !== stopId) continue;
      const remaining = Math.max(0, contract.units - contract.deliveredUnits);
      const stock = state.finishedGoodsByProduct[contract.productId] ?? 0;
      plannedLoadBoxes += Math.min(remaining, stock);
    }
  }
  const availableToLoad = Math.floor(
    state.logisticsZones.expeditionBoxes +
      state.logisticsZones.packagingOutputBoxes +
      state.logisticsZones.warehouseFinishedBoxes
  );
  plannedLoadBoxes = Math.min(plannedLoadBoxes, availableToLoad);

  const needsPhysicalLoading = plannedLoadBoxes > 0;
  state.trip = {
    active: true,
    stopIndex: 0,
    remainingMin: needsPhysicalLoading ? 18 : travelMinutesBetween(null, first.id, state),
    phase: needsPhysicalLoading ? 'loading' : 'travel',
    currentStop: null,
    deliveredAtStops: 0,
    operatingCost: estimate.operatingCost,
    plannedLoadBoxes,
    loadedBoxes: 0,
    loadedByProduct: {},
    collectedRawMaterial: 0,
  };
  postAccounting(state, 'logistics', 'Custo de despacho e operação do veículo', -estimate.operatingCost);
  state.vehicleAvailable = false;
  return true;
}

function emitManagementEvent(
  emit: (event: Omit<TimelineEvent, 'id'>) => void,
  timeMin: number,
  category: TimelineEvent['category'],
  title: string,
  description: string
): void {
  emit({ timeMin, category, title, description });
}

function processLogisticsStop(state: ManagementState, stopId: LogisticsStopId, elapsedMin: number, emit: (event: Omit<TimelineEvent, 'id'>) => void): void {
  const stop = LOGISTICS_STOPS.find((item) => item.id === stopId);
  if (!stop) return;
  let moved = 0;
  if (stop.role === 'supplier') {
    for (const contract of state.contracts) {
      if (contract.status !== 'active' || contract.kind !== 'purchase' || contract.routeStop !== stopId) continue;
      const quantity = contract.units - contract.deliveredUnits;
      if (quantity <= 0) continue;
      const warehouse = state.facilities.some((facility) => facility.type === 'warehouse' && facility.constructionRemainingMin <= 0);
      const capacity = warehouse ? 320 : 210;
      const received = Math.max(0, Math.min(quantity, capacity - state.rawMaterial));
      state.rawMaterial += received;
      // Deposita fisicamente na doca de recebimento e registra na conferência do almoxarifado
      state.logisticsZones.receivingDockRaw += received;
      if (received > 0) {
        registerTruckReceivingOrder(state, 'raw_material', quantity, received, stop.name, elapsedMin);
      }
      state.trip.collectedRawMaterial = (state.trip.collectedRawMaterial ?? 0) + received;
      if (received > 0) { state.rawMaterialLowEmitted = false; state.rawMaterialEmptyEmitted = false; }
      contract.deliveredUnits += received;
      moved += received;
      if (contract.deliveredUnits >= contract.units) {
        const cycles = (contract.completedCycles ?? 0) + 1;
        contract.completedCycles = cycles;
        if (contract.isRecurring && cycles < (contract.durationCycles ?? 1)) {
          contract.deliveredUnits = 0;
          contract.deadlineMin = Math.max(contract.deadlineMin, state.totalElapsedMin) + (contract.frequencyShifts ?? 1) * 480;
        } else {
          contract.status = 'completed';
        }
      }
    }
    emitManagementEvent(emit, elapsedMin, 'logistics', moved > 0 ? `Coleta recebida em ${stop.name}` : `Veículo passou por ${stop.name}`, moved > 0 ? `${moved} unidades de matéria-prima coletadas; aguardam transporte físico da doca ao almoxarifado.` : 'Não havia compra ativa para retirada neste fornecedor.');
  } else {
    for (const contract of state.contracts) {
      if (contract.status !== 'active' || contract.kind !== 'sale' || contract.routeStop !== stopId) continue;
      const remaining = contract.units - contract.deliveredUnits;
      const productStock = state.finishedGoodsByProduct[contract.productId] ?? 0;
      const shipped = Math.max(0, Math.min(remaining, productStock));
      if (shipped <= 0) continue;
      state.finishedGoods -= shipped;
      state.finishedGoodsByProduct[contract.productId] = Math.max(0, productStock - shipped);
      // Desconta da carga embarcada no caminhão (ou expedição como reserva)
      const fromTruck = Math.min(state.logisticsZones.truckCargoBoxes, shipped);
      state.logisticsZones.truckCargoBoxes -= fromTruck;
      const remAfterTruck = shipped - fromTruck;
      if (remAfterTruck > 0) {
        const fromExp = Math.min(state.logisticsZones.expeditionBoxes, remAfterTruck);
        state.logisticsZones.expeditionBoxes -= fromExp;
      }
      contract.deliveredUnits += shipped;
      const late = state.totalElapsedMin + elapsedMin > contract.deadlineMin;
      const gross = shipped * contract.unitPrice;
      const penalty = late ? shipped * contract.penaltyPerUnit : 0;
      const qaImpact = applyDeliveryQualityImpact(state, shipped, contract.unitPrice, contract.partner);
      const payment = Math.max(0, gross - penalty - qaImpact.claimDeduction);
      if (payment > 0) postAccounting(state, 'revenue', `Recebimento de contrato: ${contract.partner}`, payment, elapsedMin);
      if (qaImpact.claimDeduction > 0) {
        postAccounting(state, 'penalty', `Abatimento por defeito de qualidade: ${contract.partner}`, -qaImpact.claimDeduction, elapsedMin);
        emitManagementEvent(
          emit,
          elapsedMin,
          'logistics',
          `Reclamação de qualidade em ${contract.partner}`,
          qaImpact.note ?? `${qaImpact.defectiveDelivered} caixa(s) contestadas por defeito.`
        );
      }
      contract.paymentTotal += payment;
      moved += shipped;
      if (contract.deliveredUnits >= contract.units) {
        const cycles = (contract.completedCycles ?? 0) + 1;
        contract.completedCycles = cycles;
        if (contract.isRecurring && cycles < (contract.durationCycles ?? 1)) {
          contract.deliveredUnits = 0;
          contract.deadlineMin = Math.max(contract.deadlineMin, state.totalElapsedMin) + (contract.frequencyShifts ?? 1) * 480;
          if (qaImpact.defectiveDelivered === 0) state.reputation = Math.min(100, state.reputation + 1);
        } else {
          contract.status = 'completed';
          if (qaImpact.defectiveDelivered === 0) {
            state.reputation = Math.min(100, state.reputation + (late ? 1 : 4));
          }
        }
      }
    }
    emitManagementEvent(emit, elapsedMin, 'logistics', moved > 0 ? `Entrega realizada em ${stop.name}` : `Parada em ${stop.name} sem carga`, moved > 0 ? `${moved} caixas entregues. O pagamento foi creditado, descontadas eventuais penalidades.` : 'Não havia produto acabado disponível ou contrato ativo para este cliente.');
  }
  state.trip.deliveredAtStops += moved;
}

function advanceTrip(state: ManagementState, dt: number, elapsedMin: number, emit: (event: Omit<TimelineEvent, 'id'>) => void): void {
  const trip = state.trip;
  if (!trip.active) return;

  if (trip.phase === 'loading') {
    const planned = trip.plannedLoadBoxes ?? 0;
    const loaded = trip.loadedBoxes ?? 0;
    const activeTruckTask = state.logisticsTasks.some(
      (t) =>
        t.destination === 'truck' &&
        t.status !== 'completed' &&
        t.status !== 'cancelled'
    );
    const loadableRemaining =
      state.logisticsZones.expeditionBoxes +
      state.logisticsZones.packagingOutputBoxes +
      state.logisticsZones.warehouseFinishedBoxes;

    trip.remainingMin = Math.max(0, trip.remainingMin - dt);
    const loadingComplete =
      loaded >= planned ||
      (loadableRemaining < 1 && !activeTruckTask) ||
      trip.remainingMin <= 0;

    if (loadingComplete) {
      const firstId = state.route[0] ?? null;
      trip.phase = 'travel';
      trip.remainingMin = travelMinutesBetween(null, firstId, state);
      emitManagementEvent(
        emit,
        elapsedMin,
        'logistics',
        'Caminhão carregado e liberado na doca',
        loaded > 0
          ? `${loaded} caixas foram embarcada(s) fisicamente antes da saída do veículo.`
          : 'O veículo iniciou a rota configurada.'
      );
    }
    return;
  }

  let remaining = dt;
  let safety = 0;
  while (remaining > 0.0001 && trip.active && safety++ < 8) {
    if (trip.remainingMin > remaining) {
      trip.remainingMin -= remaining;
      remaining = 0;
      break;
    }
    remaining -= trip.remainingMin;
    trip.remainingMin = 0;
    if (trip.phase === 'travel') {
      const stopId = state.route[trip.stopIndex];
      if (!stopId) {
        trip.phase = 'return';
        trip.currentStop = null;
        trip.remainingMin = travelMinutesBetween(state.route[trip.stopIndex - 1] ?? null, null, state);
        continue;
      }
      trip.currentStop = stopId;
      processLogisticsStop(state, stopId, elapsedMin - remaining, emit);
      const stop = LOGISTICS_STOPS.find((item) => item.id === stopId)!;
      trip.phase = 'service';
      trip.remainingMin = stop.serviceMinutes;
    } else if (trip.phase === 'service') {
      trip.stopIndex += 1;
      if (trip.stopIndex >= state.route.length) {
        trip.phase = 'return';
        trip.currentStop = null;
        trip.remainingMin = travelMinutesBetween(state.route[trip.stopIndex - 1] ?? null, null, state);
      } else {
        const previousId = state.route[trip.stopIndex - 1];
        const nextId = state.route[trip.stopIndex];
        trip.phase = 'travel';
        trip.remainingMin = travelMinutesBetween(previousId, nextId, state);
        trip.currentStop = null;
      }
    } else {
      trip.active = false;
      trip.remainingMin = 0;
      trip.currentStop = null;
      state.vehicleAvailable = true;
      emitManagementEvent(emit, elapsedMin - remaining, 'logistics', 'Veículo retornou à fábrica', `${trip.deliveredAtStops} unidades movimentadas. Combustível e operação custaram R$ ${trip.operatingCost.toLocaleString('pt-BR')}. O veículo está disponível novamente.`);
    }
  }
}

function employeeName(state: ManagementState, employeeId: string): string { return state.employees.find((employee) => employee.id === employeeId)?.name ?? 'Funcionário'; }

export function updateManagement(
  state: ManagementState,
  elapsedMin: number,
  dt: number,
  emit: (event: Omit<TimelineEvent, 'id'>) => void,
  extraEquipmentPowerPerShift = 0
): void {
  const absoluteTimeMin = state.totalElapsedMin + elapsedMin;
  state.currentTimeMin = absoluteTimeMin;
  if (state.expansionRemainingMin > 0) {
    state.expansionRemainingMin = Math.max(0, state.expansionRemainingMin - dt);
    if (state.expansionRemainingMin === 0) {
      state.expansionLevel = state.expansionTargetLevel;
      emitManagementEvent(emit, elapsedMin, 'management', `Expansão do módulo ${state.expansionLevel} concluída`, 'O novo terreno foi liberado para construção de setores e instalações.');
    }
  }
  if (state.productionSetupRemainingMin > 0) state.productionSetupRemainingMin = Math.max(0, state.productionSetupRemainingMin - dt);
  const previousShift = state.activeShift;
  state.activeShift = getActiveShift(elapsedMin, state.shiftCount);
  if (state.activeShift !== previousShift) {
    emitManagementEvent(emit, elapsedMin, 'management', `Início do turno ${state.activeShift}`, `A nova equipe assumiu. A escala deste horário passa a comandar a produtividade e os custos de pessoal.`);
    for (const incoming of state.employees) {
      if (incoming.active && !incoming.linkedWorkerId && incoming.shift === state.activeShift) {
        incoming.worldX = 5.55;
        incoming.worldY = 8.62;
      }
    }
  }

  const completedShift = Math.min(state.shiftCount, Math.floor(elapsedMin / 480));
  while (state.lastPayrollShift < completedShift) {
    const payrollShift = state.lastPayrollShift + 1;
    const roster = state.employees.filter((employee) => employee.active && employee.shift === payrollShift);
    let payroll = 0;
    let fgts = 0;
    for (const employee of roster) {
      payroll += employee.salaryPerShift;
      employee.shiftsWorked += 1;
      const deposit = Math.ceil(employee.salaryPerShift * 0.08);
      employee.fgtsBalance += deposit;
      fgts += deposit;
    }
    if (payroll > 0) postAccounting(state, 'payroll', `Folha de pagamento · turno ${payrollShift} (${roster.length} funcionário(s))`, -payroll, elapsedMin);
    if (fgts > 0) { postAccounting(state, 'fgts', `Depósito de FGTS · turno ${payrollShift}`, -fgts, elapsedMin); state.totalFgts += fgts; }
    state.totalPayroll += payroll;
    const auxPower = state.installedAuxMachines
      .filter((m) => m.installRemainingMin <= 0)
      .reduce((sum, m) => sum + m.powerCostPerShift, 0);
    const utilities = 260 + state.facilities.length * 28 + extraEquipmentPowerPerShift + auxPower;
    postAccounting(state, 'utilities', `Energia, água e operação · turno ${payrollShift}`, -utilities, elapsedMin);
    if (payroll > 0) emitManagementEvent(emit, elapsedMin, 'management', `Folha do turno ${payrollShift} processada`, `Salários: R$ ${payroll.toLocaleString('pt-BR')}; FGTS: R$ ${fgts.toLocaleString('pt-BR')}.`);
    const operatorCount = roster.filter((employee) => employee.role === 'operator').length;
    if (operatorCount < 3) emitManagementEvent(emit, elapsedMin, 'factory_hidden', `Equipe incompleta no turno ${payrollShift}`, `A escala tem ${operatorCount} de 3 operadores necessários. A linha trabalhou com capacidade reduzida.`);
    state.lastPayrollShift = payrollShift;
  }

  ensureManagementArchitecture(state);
  advanceEmployeeWorkStatuses(state, absoluteTimeMin);

  // Evolução profissional direcionada pela prática do cargo, desgaste e rotatividade ao fechamento de cada turno.
  const completedForDevelopment = Math.floor(elapsedMin / 480);
  while (state.lastTurnoverCheckShift < completedForDevelopment) {
    state.lastTurnoverCheckShift += 1;
    const employeesThisShift = state.employees.filter(
      (employee) => isEmployeeAvailableForDuty(employee) && employee.shift === state.lastTurnoverCheckShift
    );
    for (const employee of employeesThisShift) {
      employee.experienceYears = Math.round((employee.experienceYears + 0.025) * 1000) / 1000;
      applyPracticalExperienceGrowth(employee, 1);
      const retention = state.workerMorale * 0.32 + employee.loyalty * 0.42 + (state.facilities.some((facility) => facility.type === 'hr_office' && facility.constructionRemainingMin <= 0 && !facility.issue) ? 13 : 0) + (state.facilities.some((facility) => facility.type === 'recreation_area' && facility.constructionRemainingMin <= 0 && !facility.issue) ? 8 : 0);
      const risk = Math.max(0, 58 - retention) / 100;
      const deterministic = ((employee.id.charCodeAt(employee.id.length - 1) * 17 + state.companyDay * 23 + state.lastTurnoverCheckShift * 11) % 100) / 100;
      if (risk > 0.12 && deterministic < risk * 0.48) {
        employee.active = false;
        state.departuresToday += 1;
        emitManagementEvent(emit, elapsedMin, 'management', `${employee.name} pediu desligamento`, 'A baixa satisfação e a falta de perspectiva pesaram na decisão. Será necessário repor a vaga.');
      }
    }
  }

  const directives = state.directives ?? [];
  const costFocus = directives.includes('cost');
  const productionFocus = directives.includes('production');

  for (const employee of state.employees) {
    if (!employee.active || employee.linkedWorkerId) continue;
    if (!employee.condition) {
      employee.condition = createDefaultCondition();
    }
    const shiftStart = (employee.shift - 1) * 480;
    const shiftEnd = employee.shift * 480;
    const inShift = (elapsedMin >= shiftStart && elapsedMin < shiftEnd) || employee.overtimeUntilMin >= absoluteTimeMin;
    if (employee.onDayOff || inShift) {
      evolveConditionStep(employee.condition, {
        dt,
        behavior: employee.onDayOff ? 'day_off' : (employee.breakBehavior ?? 'working'),
        pressured: employee.pressuredUntilMin > absoluteTimeMin,
        onDayOff: employee.onDayOff,
        facilities: state.facilities,
        cleanersOnDuty: state.cleanersOnDuty,
        comfortRelief: 0,
        workerMorale: state.workerMorale,
        shift: employee.shift,
        overtimeActive: employee.overtimeUntilMin >= absoluteTimeMin,
        machineFault: false,
        personality: employee.personality,
        costFocus,
        productionFocus,
      });
      employee.condition.warningsCount = employee.warnings.length;
      if (employee.pressuredUntilMin > absoluteTimeMin && employee.condition.stress >= 68 && !employee.pendingRequest) {
        const seed = (Math.floor(elapsedMin) + employee.id.charCodeAt(employee.id.length - 1)) % 2;
        employee.pendingRequest = seed === 0 ? 'day_off' : 'raise';
      }
    }
  }

  const onDuty = state.employees.filter((employee) => {
    if (!isEmployeeAvailableForDuty(employee)) return false;
    const shiftStart = (employee.shift - 1) * 480;
    const shiftEnd = employee.shift * 480;
    const absoluteShiftEnd = state.totalElapsedMin + shiftEnd;
    const inRegularShift = elapsedMin >= shiftStart && elapsedMin < shiftEnd;
    const inAuthorizedOvertime = employee.overtimeUntilMin >= absoluteTimeMin && absoluteTimeMin >= absoluteShiftEnd && absoluteTimeMin <= absoluteShiftEnd + 120;
    return inRegularShift || inAuthorizedOvertime;
  });
  const supervision = evaluateTeamSupervision(onDuty, state.activeShift, absoluteTimeMin);
  const trainingIds = new Set(state.trainingAssignments.map((assignment) => assignment.employeeId));

  // Funcionários sem avatar operacional próprio também executam rotinas, recusa e pausas visíveis.
  for (const employee of onDuty) {
    if (employee.activeBubble && absoluteTimeMin >= employee.activeBubble.expiresAtMin) {
      employee.activeBubble = null;
    }
    if (employee.refusingUntilMin > 0 && absoluteTimeMin >= employee.refusingUntilMin) {
      employee.refusingUntilMin = -1;
      if (employee.breakBehavior === 'refusing') employee.breakBehavior = 'working';
      recordEmployeeHistory(state, employee, 'Retomou trabalho após período de recusa', elapsedMin);
    }
    if (trainingIds.has(employee.id)) {
      employee.breakBehavior = 'training';
      continue;
    } else if (employee.breakBehavior === 'training') {
      employee.breakBehavior = 'working';
    }

    if (employee.linkedWorkerId) continue;
    if (employee.breakBehavior === undefined) employee.breakBehavior = 'working';
    if (employee.nextBreakAtMin === undefined) employee.nextBreakAtMin = absoluteTimeMin + 82 + ((employee.id.charCodeAt(employee.id.length - 1) * 17) % 43);
    if (employee.breakBehavior === 'refusing') continue;
    if (employee.breakBehavior === 'resting') {
      if (employee.restBreakUntilMin > 0 && absoluteTimeMin >= employee.restBreakUntilMin) {
        employee.breakBehavior = 'working';
        employee.restBreakUntilMin = -1;
        employee.nextBreakAtMin = absoluteTimeMin + 108;
      }
    } else if (employee.breakBehavior !== 'working') {
      const elapsedAway = absoluteTimeMin - (employee.breakStartedAtMin ?? absoluteTimeMin);
      const naturalReturn = elapsedAway >= 14;
      const caughtBySupervisor =
        supervision.hasSupervisor &&
        supervision.leadSupervisor?.id !== employee.id &&
        elapsedAway >= supervision.unproductiveDetectionMin;
      if (caughtBySupervisor || naturalReturn) {
        const awayKind = employee.breakBehavior;
        employee.breakBehavior = 'working';
        employee.colleagueTargetId = null;
        employee.nextBreakAtMin = absoluteTimeMin + 112;
        if (caughtBySupervisor) {
          recordBehaviorEvidence(employee, {
            kind: awayKind === 'slacking' || awayKind === 'napping' || awayKind === 'loitering' ? 'absence_from_station' : 'extended_break',
            timeMin: absoluteTimeMin,
            observedByEmployeeId: supervision.leadSupervisor?.id,
            observedByRole: 'supervisor',
            summary: `Supervisor encontrou ${employee.name} fora do posto (${Math.round(elapsedAway)} min).`,
            verified: true,
          });
          warnEmployee(state, employee.id, elapsedMin, 'Retorno ao posto solicitado pelo supervisor');
          emitManagementEvent(emit, elapsedMin, 'management', `${employee.name} retornou ao posto`, 'O supervisor percebeu a ausência e solicitou o retorno ao trabalho.');
        }
      }
    } else {
      const isSlackerish =
        employee.personality === 'slacker' ||
        employee.personality === 'distracted' ||
        employee.personality === 'gossip';
      const isDedicated =
        employee.personality === 'dedicated' ||
        employee.personality === 'responsible' ||
        employee.personality === 'proactive' ||
        employee.personality === 'honest';
      if (
        absoluteTimeMin >= employee.nextBreakAtMin &&
        (state.workerFatigue > (isDedicated ? 26 : 18) ||
          employee.condition.sleep > 58 ||
          employee.condition.bathroom > 64 ||
          (isSlackerish && state.workerFatigue > 12))
      ) {
        const seed = employee.id.charCodeAt(employee.id.length - 1) + Math.floor(absoluteTimeMin / 90);
        if (employee.condition.bathroom >= 62) {
          employee.breakBehavior = 'bathroom';
        } else if (employee.personality === 'slacker' && employee.condition.sleep >= 60) {
          employee.breakBehavior = 'napping';
        } else if (employee.personality === 'slacker' && employee.condition.motivation < 65) {
          employee.breakBehavior = 'slacking';
        } else if (employee.personality === 'gossip' && seed % 2 === 0) {
          employee.breakBehavior = 'seeking_colleague';
          const peers = onDuty.filter((p) => p.id !== employee.id);
          employee.colleagueTargetId = peers.length ? peers[seed % peers.length].id : null;
        } else if (employee.personality === 'distracted' && seed % 2 === 1) {
          employee.breakBehavior = 'wandering';
        } else if (seed % 5 === 0) {
          employee.breakBehavior = 'loitering';
        } else {
          employee.breakBehavior = seed % 3 === 0 ? 'bathroom' : seed % 3 === 1 ? 'coffee_break' : 'chatting';
        }
        employee.breakStartedAtMin = absoluteTimeMin;
        employee.nextBreakAtMin = absoluteTimeMin + 112 + (seed % 38);
        if (
          employee.breakBehavior === 'napping' ||
          employee.breakBehavior === 'slacking' ||
          employee.breakBehavior === 'loitering'
        ) {
          const reason =
            employee.breakBehavior === 'napping'
              ? 'parou para cochilar no descanso'
              : employee.breakBehavior === 'slacking'
                ? 'está enrolando fora do posto'
                : 'ficou peruando longe do posto';
          emitManagementEvent(emit, elapsedMin, 'management', `${employee.name} ${reason}`, 'O posto fica temporariamente sem cobertura até o retorno do funcionário ou a intervenção de um supervisor.');
        }
      }
    }
  }
  const productiveDuty = onDuty.filter(
    (employee) =>
      !trainingIds.has(employee.id) &&
      employee.refusingUntilMin <= absoluteTimeMin &&
      (employee.breakBehavior ?? 'working') === 'working'
  );
  state.operatorsOnDuty = productiveDuty.filter((employee) => employee.role === 'operator' || employee.assignedMachineId !== null).length;
  state.mechanicsOnDuty = productiveDuty.filter((employee) => employee.role === 'mechanic').length;
  state.supervisorsOnDuty = productiveDuty.filter((employee) => employee.role === 'supervisor').length;
  state.managersOnDuty = productiveDuty.filter((employee) => employee.role === 'manager').length;
  state.cleanersOnDuty = productiveDuty.filter((employee) => employee.role === 'cleaner').length;
  const activeOperators = productiveDuty.filter((employee) => employee.role === 'operator' || employee.assignedMachineId !== null);
  state.averageSkill = activeOperators.length
    ? activeOperators.reduce(
        (sum, employee) => sum + computeRoleCompetencyScore(employee.competencies, 'operator'),
        0
      ) / activeOperators.length
    : 0;
  state.averageKnowledge = activeOperators.length ? activeOperators.reduce((sum, employee) => sum + employee.knowledge, 0) / activeOperators.length : 0;
  const hrDutyList = productiveDuty.filter((employee) => employee.role === 'hr');
  const salesDutyList = productiveDuty.filter((employee) => employee.role === 'sales');
  const researcherDutyList = productiveDuty.filter((employee) => employee.role === 'researcher');
  const qualityDutyList = productiveDuty.filter((employee) => employee.role === 'quality');
  const marketerDutyList = productiveDuty.filter((employee) => employee.role === 'marketer');
  const engineerDutyList = productiveDuty.filter((employee) => employee.role === 'engineer');
  const trainerDutyList = productiveDuty.filter((employee) => employee.role === 'trainer');
  const hrOnDuty = hrDutyList.length;
  const salesOnDuty = salesDutyList.length;
  const researchersOnDuty = researcherDutyList.length;
  const qualityOnDuty = qualityDutyList.length;
  const marketersOnDuty = marketerDutyList.length;
  const engineersOnDuty = engineerDutyList.length;
  const trainersOnDuty = trainerDutyList.length;
  const operatorCoverage = Math.min(1, state.operatorsOnDuty / 3);
  state.staffingMultiplier = 0.32 + operatorCoverage * 0.68;

  for (const facility of state.facilities) {
    if (facility.constructionRemainingMin > 0) {
      facility.constructionRemainingMin = Math.max(0, facility.constructionRemainingMin - dt);
      if (facility.constructionRemainingMin === 0) {
        emitManagementEvent(emit, elapsedMin, 'management', `${facility.name} concluído`, 'A instalação entrou em operação e seus efeitos começam a valer.');
      }
    }
  }

  for (const facility of state.facilities) {
    if (facility.repairRemainingMin > 0) {
      facility.repairRemainingMin = Math.max(0, facility.repairRemainingMin - dt * (1 + state.mechanicsOnDuty * 0.28));
      if (facility.repairRemainingMin === 0) {
        facility.issue = null;
        facility.issueSeverity = -1;
        facility.condition = Math.min(100, facility.condition + 18);
        state.workerMorale = Math.min(100, state.workerMorale + 2);
        emitManagementEvent(emit, elapsedMin, 'management', `Reparo concluído: ${facility.name}`, 'A instalação voltou a operar e seus efeitos foram restabelecidos.');
      }
    }
  }

  const activeFacilities = state.facilities.filter((facility) => facility.constructionRemainingMin <= 0 && !facility.issue && facility.repairRemainingMin <= 0);
  const has = (type: FacilityType) => activeFacilities.some((facility) => facility.type === type);
  const recovery = (has('locker_room') ? 0.006 : 0)
    + (has('cafeteria') ? 0.014 : 0)
    + (has('rest_area') ? 0.023 : 0)
    + (has('vending') ? 0.004 : 0)
    + (has('recreation_area') ? 0.014 : 0);
  state.workerFatigue = Math.max(0, Math.min(100, state.workerFatigue + dt * (0.034 - recovery - state.cleanersOnDuty * 0.002)));
  const emergentClimateDrift = computeEmergentClimateDriftPerMin(state, absoluteTimeMin);
  const moraleChange =
    (has('cafeteria') ? 0.012 : 0) +
    (has('rest_area') ? 0.008 : 0) +
    (has('locker_room') ? 0.003 : 0) +
    (has('vending') ? 0.002 : 0) +
    (has('recreation_area') ? 0.016 : 0) +
    emergentClimateDrift +
    state.cleanersOnDuty * 0.002 -
    (state.workerFatigue > 60 ? 0.014 : 0.002);
  state.workerMorale = Math.max(15, Math.min(100, state.workerMorale + dt * moraleChange));

  const adminPresent = has('admin_office');
  const hrPresent = has('hr_office');
  const salesPresent = has('sales_office');
  const researchPresent = has('research_office');
  const qualityPresent = has('quality_lab');
  const marketingPresent = has('marketing_office');
  const rdPresent = has('rd_lab');
  const trainingPresent = has('training_center');
  const activeContracts = state.contracts.filter((contract) => contract.status === 'active').length;
  for (const employee of state.employees) { if (employee.active && !employee.hrCaseOpen && ((employee.warnings ?? []).filter((time) => absoluteTimeMin >= time && absoluteTimeMin - time <= 10080).length >= 2 || employee.loyalty < 36)) employee.hrCaseOpen = true; }
  state.adminBacklog = Math.max(0, Math.min(100, state.adminBacklog + dt * (activeContracts * 0.045 + (state.offers.length > 2 ? 0.012 : 0.004) - (adminPresent ? 0.06 : 0.001) - state.managersOnDuty * 0.045 - (hrPresent ? hrOnDuty * 0.012 : 0))));
  if (salesPresent && salesOnDuty > 0 && absoluteTimeMin - state.lastOfferRefreshMin >= 140 && state.offers.length < 1) {
    const offerId = `PROP-${state.nextOfferId++}`;
    const preferredProduct = state.unlockedProducts.includes(state.currentProduct)
      ? state.currentProduct
      : state.unlockedProducts[state.unlockedProducts.length - 1] ?? 'basic_component';
    const prodDef = getProductDefinition(preferredProduct);
    const premiumPrice = Math.round(prodDef.unitPrice * (1.12 + state.reputation * 0.0018));
    const batchUnits = 18 + salesOnDuty * 6;
    state.offers.push({
      id: offerId,
      kind: 'sale',
      partner: salesOnDuty > 1 ? 'Grupo Industrial Horizonte' : 'Montadora Aurora',
      title: `Contrato contínuo: ${prodDef.name} (${batchUnits} cx/dia)`,
      routeStop: preferredProduct === 'reinforced_panel' ? 'client_rede' : 'client_aurora',
      units: batchUnits,
      productId: preferredProduct,
      unitPrice: premiumPrice,
      expiresAtMin: absoluteTimeMin + 150,
      deadlineMin: absoluteTimeMin + 480,
      leadTimeMin: 0,
      penaltyPerUnit: Math.round(prodDef.unitPrice * 0.14),
      description: `Contrato recorrente de ${batchUnits} caixas/dia por 20 dias.`,
      isRecurring: true,
      frequencyShifts: 1,
      durationCycles: 20,
      recurringNote: `${batchUnits} cx/dia · 20 dias`,
    });
    state.lastOfferRefreshMin = absoluteTimeMin;
    emitManagementEvent(emit, elapsedMin, 'contract', 'Proposta comercial estratégica', `${prodDef.name} · ${batchUnits} cx/dia.`);
  }
  if (marketingPresent && marketersOnDuty > 0) state.reputation = Math.min(100, state.reputation + dt * 0.004 * marketersOnDuty);
  if (researchPresent && researchersOnDuty > 0) state.researchPoints += dt * (0.12 + researchersOnDuty * 0.16);
  if (rdPresent && engineersOnDuty > 0) state.researchPoints += dt * engineersOnDuty * 0.10;
  if (state.activeResearch && state.researchPoints >= 100) {
    const project = state.activeResearch;
    state.researchPoints -= 100;
    state.completedResearch.push(project);
    state.activeResearch = null;
    state.researchProgress = 100;
    const names: Record<ResearchProjectId, string> = { cycle_optimization: 'Otimização de ciclos', defect_prevention: 'Prevenção de defeitos', preventive_maintenance: 'Manutenção preventiva', material_efficiency: 'Eficiência de materiais' };
    emitManagementEvent(emit, elapsedMin, 'management', `Melhoria operacional concluída: ${names[project]}`, 'A melhoria de processo foi incorporada à operação com efeito permanente.');
  }
  if (state.activeResearch) state.researchProgress = Math.min(100, state.researchPoints);

  // Pesquisa de Produtos (P&D Comercial): desbloqueia novos produtos manufaturáveis e contratos maiores.
  if (state.activeProductResearch) {
    const def = getProductResearchDefinition(state.activeProductResearch);
    const baseLabRate = (researchPresent ? 0.28 : 0) + (rdPresent ? 0.32 : 0);
    const teamRate = researchersOnDuty * 0.24 + engineersOnDuty * 0.28;
    const rate = Math.max(0.18, baseLabRate + teamRate);
    state.productResearchProgress = Math.min(def.pointsRequired, state.productResearchProgress + dt * rate);
    if (state.productResearchProgress >= def.pointsRequired) {
      const completedId = state.activeProductResearch;
      state.activeProductResearch = null;
      state.completedProductResearch.push(completedId);
      if (!state.unlockedProducts.includes(def.productId)) {
        state.unlockedProducts.push(def.productId);
      }
      const prodDef = getProductDefinition(def.productId);
      state.reputation = Math.min(100, state.reputation + 5);
      // Gera imediatamente uma oportunidade comercial para o produto recém-desenvolvido.
      const launchOfferId = `PROP-${state.nextOfferId++}`;
      state.offers.unshift({
        id: launchOfferId,
        kind: 'sale',
        partner: def.productId === 'smart_enclosure' ? 'Grupo Industrial Horizonte' : 'Montadora Aurora',
        title: `Lote piloto: ${prodDef.name}`,
        routeStop: 'client_aurora',
        units: def.productId === 'smart_enclosure' ? 18 : 24,
        productId: def.productId,
        unitPrice: Math.round(prodDef.unitPrice * 1.15),
        expiresAtMin: absoluteTimeMin + 240,
        deadlineMin: 260,
        leadTimeMin: 0,
        penaltyPerUnit: Math.round(prodDef.unitPrice * 0.14),
        description: `Contrato especial aberto após a conclusão do P&D de ${prodDef.name}.`,
      });
      emitManagementEvent(
        emit,
        elapsedMin,
        'management',
        `Novo produto desenvolvido: ${prodDef.name}`,
        `O P&D liberou ${prodDef.name} para produção na linha e abriu uma proposta comercial dedicada.`
      );
    }
  }

  // Pesquisa de Tecnologia & Máquinas (P&D): desbloqueia cabines de pintura e máquinas Tier 3.
  if (state.activeTechResearch) {
    const def = getEquipmentTechDefinition(state.activeTechResearch);
    const baseLabRate = (researchPresent ? 0.28 : 0) + (rdPresent ? 0.34 : 0);
    const teamRate = researchersOnDuty * 0.26 + engineersOnDuty * 0.32;
    const rate = Math.max(0.20, baseLabRate + teamRate);
    state.techResearchProgress = Math.min(def.pointsRequired, state.techResearchProgress + dt * rate);
    if (state.techResearchProgress >= def.pointsRequired) {
      const completedId = state.activeTechResearch;
      state.activeTechResearch = null;
      if (!state.completedTechResearch.includes(completedId)) {
        state.completedTechResearch.push(completedId);
      }
      if (!state.unlockedTech.includes(completedId)) {
        state.unlockedTech.push(completedId);
      }
      state.reputation = Math.min(100, state.reputation + 4);
      emitManagementEvent(
        emit,
        elapsedMin,
        'management',
        `Tecnologia concluída: ${def.name}`,
        `O P&D liberou: ${def.unlocksSummary}.`
      );
    }
  }
  // Cursos seguem consumindo o tempo do turno; conclusão desenvolve competências-alvo específicas.
  const trainerSpeedBonus = trainerDutyList.reduce(
    (sum, emp) => sum + resolveEmployeeCapability(emp, { activity: 'training' }).speedMultiplier * 0.14,
    0
  );
  const hrTrainingBonus = hrDutyList.reduce(
    (sum, emp) => sum + resolveEmployeeCapability(emp, { activity: 'hr' }).speedMultiplier * 0.05,
    0
  );
  for (const assignment of [...state.trainingAssignments]) {
    assignment.remainingMin = Math.max(
      0,
      assignment.remainingMin - dt * (1 + (trainingPresent ? 0.2 : 0) + trainerSpeedBonus + hrTrainingBonus)
    );
    if (assignment.remainingMin <= 0) {
      const employee = state.employees.find((item) => item.id === assignment.employeeId && item.active);
      if (employee) {
        const gainMult = 1 + (trainingPresent ? 0.12 : 0) + (trainersOnDuty > 0 ? 0.1 : 0) + (hrOnDuty > 0 ? 0.06 : 0);
        applyTrainingCompetencyGains(employee, assignment.courseId, gainMult);
        if (!employee.certifications.includes(assignment.certification)) {
          employee.certifications.push(assignment.certification);
        }
        employee.loyalty = Math.min(100, employee.loyalty + 3);
        if (employee.breakBehavior === 'training') {
          employee.breakBehavior = 'working';
        }
        recordEmployeeHistory(state, employee, `Concluiu curso: ${assignment.courseName}`, elapsedMin);
      }
      state.trainingAssignments = state.trainingAssignments.filter((item) => item.id !== assignment.id);
      emitManagementEvent(emit, elapsedMin, 'management', `Curso concluído: ${assignment.courseName}`, `${employeeName(state, assignment.employeeId)} recebeu certificação e evoluiu nas competências do curso.`);
    }
  }

  let facilityBonus = 0;
  for (const facility of activeFacilities) {
    facilityBonus += getFacilityDefinition(facility.type).productivityBonus;
    if (state.cleanersOnDuty > 0) facility.condition = Math.min(100, facility.condition + dt * state.cleanersOnDuty * 0.0015);
  }
  facilityBonus += Math.min(0.035, state.mechanicsOnDuty * 0.012);
  if (hrPresent && hrOnDuty) facilityBonus += Math.min(0.025, hrOnDuty * 0.012);
  if (qualityPresent && qualityOnDuty) facilityBonus += Math.min(0.03, qualityOnDuty * 0.012);
  if (rdPresent && engineersOnDuty) facilityBonus += Math.min(0.035, engineersOnDuty * 0.016);
  if (state.completedResearch.includes('cycle_optimization')) facilityBonus += 0.035;
  if (state.completedResearch.includes('material_efficiency')) facilityBonus += 0.015;
  const fatiguePenalty = state.workerFatigue * 0.0011;
  const moraleBonus = (state.workerMorale - 55) * 0.0012;
  const adminPenalty = state.adminBacklog > 70 ? 0.035 : state.adminBacklog > 45 ? 0.015 : 0;
  const competenceFactor = 0.72 + Math.max(0, state.averageSkill) * 0.0028;
  const knowledgeFactor = 0.88 + Math.max(0, state.averageKnowledge) * 0.0014;
  const overtimePenalty = state.overtimeUntilMin >= absoluteTimeMin ? 0.025 : 0;
  state.productivityMultiplier = Math.max(
    0.25,
    Math.min(
      1.42,
      (1 + facilityBonus - fatiguePenalty + moraleBonus - adminPenalty - overtimePenalty) *
        state.staffingMultiplier *
        competenceFactor *
        knowledgeFactor *
        supervision.teamProductivityFactor
    )
  );

  // Problemas próprios das instalações: surgem uma vez por turno e têm solução operacional.
  for (const facility of state.facilities) {
    if (facility.constructionRemainingMin > 0 || facility.issue || facility.issueSeverity < 0) continue;
    let threshold = Number.POSITIVE_INFINITY;
    let issue = '';
    if (facility.type === 'cafeteria') { threshold = 172; issue = 'Entrega de alimentos atrasada'; }
    if (facility.type === 'vending') { threshold = 236; issue = 'Máquina de lanches travou'; }
    if (facility.type === 'rest_area') { threshold = 290; issue = 'Ar-condicionado perdeu rendimento'; }
    if (facility.type === 'locker_room') { threshold = 330; issue = 'Vazamento no vestiário'; }
    if (facility.type === 'warehouse') { threshold = 250; issue = 'Corredor do almoxarifado obstruído'; }
    if (facility.type === 'loading_dock') { threshold = 210; issue = 'Niveladora da doca está lenta'; }
    if (facility.type === 'admin_office' && state.adminBacklog >= 42) { threshold = 0; issue = 'Pilha de documentos aguardando conferência'; }
    if (facility.type === 'hr_office') { threshold = 355; issue = 'Cadastro de treinamento desatualizado'; }
    if (facility.type === 'sales_office') { threshold = 280; issue = 'Proposta comercial aguardando aprovação'; }
    if (facility.type === 'research_office') { threshold = 390; issue = 'Equipamento de medição precisa de calibração'; }
    if (facility.type === 'quality_lab') { threshold = 310; issue = 'Instrumento de inspeção fora de calibração'; }
    if (facility.type === 'marketing_office') { threshold = 420; issue = 'Campanha perdeu alcance'; }
    if (facility.type === 'rd_lab') { threshold = 450; issue = 'Bancada de testes indisponível'; }
    if (facility.type === 'training_center') { threshold = 430; issue = 'Material didático incompleto'; }
    if (facility.type === 'recreation_area') { threshold = 360; issue = 'Área de lazer precisa de manutenção'; }
    if (elapsedMin >= threshold) {
      facility.issue = issue;
      facility.issueSeverity = 1;
      facility.condition = Math.max(35, facility.condition - Math.max(5, 14 - state.cleanersOnDuty * 2));
      emitManagementEvent(emit, elapsedMin, 'factory_hidden', `Problema em ${facility.name.toLowerCase()}`, `${issue}. O efeito da instalação está reduzido até uma intervenção.`);
    }
  }

  if (state.rawMaterial <= 18 && state.rawMaterial > 0 && !state.rawMaterialLowEmitted) {
    state.rawMaterialLowEmitted = true;
    emitManagementEvent(emit, elapsedMin, 'clue', 'Estoque de chapas está baixo', 'O almoxarifado ainda tem material, mas a produção pode parar antes do fim do turno.');
  }
  if (state.rawMaterial <= 0 && !state.rawMaterialEmptyEmitted) {
    state.rawMaterialEmptyEmitted = true;
    emitManagementEvent(emit, elapsedMin, 'factory_hidden', 'Prensa parada por falta de matéria-prima', 'A linha perdeu alimentação. Uma compra assinada só chega quando o veículo passar pelo fornecedor.');
  }

  for (const offer of [...state.offers]) {
    if (absoluteTimeMin > offer.expiresAtMin) {
      state.offers = state.offers.filter((item) => item.id !== offer.id);
      emitManagementEvent(emit, elapsedMin, 'contract', `Proposta expirou: ${offer.partner}`, `A oportunidade "${offer.title}" saiu da mesa.`);
    }
  }

  for (const contract of state.contracts) {
    if (contract.status !== 'active' || absoluteTimeMin <= contract.deadlineMin) continue;
    if (contract.kind === 'sale') {
      const undelivered = contract.units - contract.deliveredUnits;
      if (undelivered > 0) {
        const penalty = undelivered * contract.penaltyPerUnit;
        postAccounting(state, 'penalty', `Multa por contrato não cumprido: ${contract.partner}`, -penalty, elapsedMin);
        state.reputation = Math.max(0, state.reputation - 8);
        contract.status = 'failed';
        emitManagementEvent(emit, elapsedMin, 'contract', `Contrato perdido: ${contract.partner}`, `${undelivered} caixas ficaram sem entrega. Penalidade de R$ ${penalty.toLocaleString('pt-BR')}.`);
      }
    } else {
      contract.status = 'failed';
      state.reputation = Math.max(0, state.reputation - 4);
      emitManagementEvent(emit, elapsedMin, 'contract', `Coleta atrasada: ${contract.partner}`, 'O lote comprado não foi retirado dentro do prazo combinado.');
    }
  }

  if (absoluteTimeMin - state.lastCandidateRefreshMin >= 150) refreshCandidates(state, absoluteTimeMin);

  // No máximo 1 proposta estratégica pendente por vez, espaçada em ~150 min para evitar ruído.
  if (absoluteTimeMin - state.lastOfferRefreshMin >= 150 && state.offers.length < 1) {
    const next = state.nextOfferId++;
    const offer: ContractOffer = next % 2 === 1
      ? { id: `PROP-${next}`, kind: 'sale', partner: 'AutoParts S.A.', title: 'Fornecimento recorrente (45 un. / 3 turnos)', routeStop: 'client_aurora', units: 45, productId: 'basic_component', unitPrice: 112, expiresAtMin: absoluteTimeMin + 150, deadlineMin: absoluteTimeMin + 1440, leadTimeMin: 0, penaltyPerUnit: 14, description: 'Contrato contínuo: 1 entrega de 45 caixas a cada 3 turnos durante 10 ciclos.', isRecurring: true, frequencyShifts: 3, durationCycles: 10, recurringNote: '45 cx / 3 turnos · 10 ciclos' }
      : { id: `PROP-${next}`, kind: 'purchase', partner: 'Metalúrgica Vale', title: 'Suprimento recorrente (60 chapas/ciclo)', routeStop: 'supplier_steel', units: 60, productId: 'basic_component', unitPrice: 21, expiresAtMin: absoluteTimeMin + 150, deadlineMin: absoluteTimeMin + 480, leadTimeMin: 0, penaltyPerUnit: 0, description: 'Abastecimento periódico de chapas com retirada pela logística.', isRecurring: true, frequencyShifts: 1, durationCycles: 15, recurringNote: '60 un./dia · 15 dias' };
    state.offers.push(offer);
    state.lastOfferRefreshMin = absoluteTimeMin;
    emitManagementEvent(emit, elapsedMin, 'contract', `Proposta estratégica: ${offer.partner}`, offer.title);
  }

  advanceTrip(state, dt, elapsedMin, emit);
}

export function changeProductionProduct(state: ManagementState, productId: ProductId, elapsedMin: number): boolean {
  if (state.productionSetupRemainingMin > 0 || state.currentProduct === productId) return false;
  if (!state.unlockedProducts.includes(productId)) return false;
  if (!PRODUCT_DEFINITIONS.some((item) => item.id === productId) || state.cash < 260) return false;
  postAccounting(state, 'investment', `Preparação da linha: ${getProductDefinition(productId).name}`, -260, elapsedMin);
  state.currentProduct = productId;
  state.productionSetupRemainingMin = 42;
  return true;
}

export function startProductResearch(
  state: ManagementState,
  projectId: ProductResearchId,
  elapsedMin: number
): boolean {
  const def = getProductResearchDefinition(projectId);
  if (!def) return false;
  if (state.activeProductResearch || state.completedProductResearch.includes(projectId)) return false;
  const facilityReady = state.facilities.some(
    (f) =>
      f.type === def.requiresFacility &&
      f.constructionRemainingMin <= 0 &&
      f.repairRemainingMin <= 0 &&
      !f.issue
  );
  if (!facilityReady || state.cash < def.cost) return false;
  postAccounting(state, 'investment', `P&D de produto: ${def.name}`, -def.cost, elapsedMin);
  state.activeProductResearch = projectId;
  state.productResearchProgress = 0;
  return true;
}

export function startEquipmentTechResearch(
  state: ManagementState,
  techId: EquipmentTechId,
  elapsedMin: number
): boolean {
  const def = getEquipmentTechDefinition(techId);
  if (!def) return false;
  if (state.activeTechResearch || state.completedTechResearch.includes(techId)) return false;
  if (def.prerequisiteTech && !state.completedTechResearch.includes(def.prerequisiteTech)) return false;
  const facilityReady = state.facilities.some(
    (f) =>
      f.type === def.requiresFacility &&
      f.constructionRemainingMin <= 0 &&
      f.repairRemainingMin <= 0 &&
      !f.issue
  );
  if (!facilityReady || state.cash < def.cost) return false;
  postAccounting(state, 'investment', `P&D tecnológico: ${def.name}`, -def.cost, elapsedMin);
  state.activeTechResearch = techId;
  state.techResearchProgress = 0;
  return true;
}

export function buyAuxMachine(
  state: ManagementState,
  type: AuxMachineType,
  elapsedMin: number,
  preferredPlacement?: { hallId: string; gridX: number; gridY: number; orientationDeg?: MachineOrientation }
): InstalledAuxMachine | null {
  const def = getAuxMachineDefinition(type);
  if (state.expansionLevel < def.expansionRequired) return null;
  if (def.requiresResearch && !state.completedTechResearch.includes(def.requiresResearch)) return null;
  if (
    def.requiresCertification &&
    !state.employees.some(
      (employee) => employee.active && employee.certifications.includes(def.requiresCertification!)
    )
  ) {
    return null;
  }

  const operationalHalls = getOperationalBays(state.facilities);
  if (operationalHalls.length === 0) return null;

  let placement: { hallId: string; wingIndex: number; gridX: number; gridY: number } | null = null;
  if (preferredPlacement) {
    const hall = operationalHalls.find((h) => h.id === preferredPlacement.hallId);
    if (
      !hall ||
      !canPlaceMachineInHall(
        hall,
        state.installedAuxMachines,
        preferredPlacement.gridX,
        preferredPlacement.gridY,
        def.footprintW,
        def.footprintH
      )
    ) {
      return null;
    }
    placement = {
      hallId: hall.id,
      wingIndex: hall.wingIndex,
      gridX: preferredPlacement.gridX,
      gridY: preferredPlacement.gridY,
    };
  } else {
    // Colocação automática: prefere galpões das alas e usa a Baia Principal quando não há espaço
    placement = findFreePlacementInHalls(
      [
        ...operationalHalls.filter((h) => h.wingIndex > 0),
        ...operationalHalls.filter((h) => h.wingIndex === 0),
      ],
      state.installedAuxMachines,
      def.footprintW,
      def.footprintH
    );
  }

  if (!placement) return null;
  if (state.cash < def.cost) return null;

  const seq = state.nextAuxMachineId++;
  const id = `AUX-${String(seq).padStart(2, '0')}`;
  const bayIndex = state.installedAuxMachines.length;
  const code = `A${placement.wingIndex + 1}-${def.codePrefix}-${seq}`;
  const coordLabel = formatGridCoord(placement.gridX, placement.gridY);
  postAccounting(
    state,
    'investment',
    `Compra de equipamento: ${def.name} (${code} · ${coordLabel})`,
    -def.cost,
    elapsedMin
  );

  const unit: InstalledAuxMachine = {
    id,
    type,
    code,
    name: `${def.name} ${code}`,
    bayIndex,
    hallId: placement.hallId,
    wingIndex: placement.wingIndex,
    gridX: placement.gridX,
    gridY: placement.gridY,
    footprintW: def.footprintW,
    footprintH: def.footprintH,
    status: 'INSTALLING',
    installDurationMin: def.installMinutes,
    installRemainingMin: def.installMinutes,
    cycleDurationMin: def.cycleDurationMin,
    cycleProgress: 0,
    wear: 4,
    condition: 98,
    downtimeRemainingMin: 0,
    totalProcessed: 0,
    defectsGenerated: 0,
    powerCostPerShift: def.powerCostPerShift,
    faultKind: null,
    paintFinishValueBonus: def.paintFinishValueBonus ?? 0,
    machineType: type,
    lineId: `LINE-P${placement.wingIndex + 1}-${placement.gridY + 1}`,
    position: (() => {
      const r = getMachineWorldRect(
        placement.wingIndex,
        placement.gridX,
        placement.gridY,
        def.footprintW,
        def.footprintH
      );
      return { x: Number((r.x + r.w * 0.5).toFixed(2)), y: Number((r.y + r.d * 0.5).toFixed(2)) };
    })(),
    orientationDeg: preferredPlacement?.orientationDeg ?? (placement.gridY === 0 ? 0 : 180),
    capacity: def.footprintW * def.footprintH * 8,
    localInputStock: 0,
    localOutputStock: 0,
    assignedEmployeeId: null,
  };
  state.installedAuxMachines.push(unit);
  return unit;
}

export function rotateAuxMachine(
  state: ManagementState,
  auxId: string,
  deltaDeg: 90 | -90 = 90
): MachineOrientation | null {
  const unit = state.installedAuxMachines.find((m) => m.id === auxId);
  if (!unit) return null;
  const current = unit.orientationDeg ?? 0;
  const next = (((current + deltaDeg) % 360) + 360) % 360 as MachineOrientation;
  unit.orientationDeg = next;
  return next;
}

export function assignEmployeeToAuxMachine(
  state: ManagementState,
  auxId: string,
  employeeId: string | null
): boolean {
  const unit = state.installedAuxMachines.find((m) => m.id === auxId);
  if (!unit) return false;
  if (employeeId !== null) {
    const emp = state.employees.find((e) => e.id === employeeId && e.active);
    if (!emp) return false;
  }
  unit.assignedEmployeeId = employeeId;
  return true;
}

export function startAuxMachineMaintenance(
  state: ManagementState,
  auxId: string,
  elapsedMin: number
): boolean {
  const unit = state.installedAuxMachines.find((m) => m.id === auxId);
  if (!unit || unit.installRemainingMin > 0 || unit.downtimeRemainingMin > 0) return false;
  const def = getAuxMachineDefinition(unit.type);
  if (state.cash < def.maintenanceCost) return false;
  postAccounting(state, 'maintenance', `Manutenção: ${unit.name}`, -def.maintenanceCost, elapsedMin);
  unit.downtimeRemainingMin = def.maintenanceMinutes;
  unit.status = 'MAINTENANCE';
  return true;
}

export function requestContractExtension(state: ManagementState, contractId: string, elapsedMin: number): boolean {
  const contract = state.contracts.find((item) => item.id === contractId && item.status === 'active');
  if (!contract || contract.extensionUsed) return false;
  const fee = Math.ceil(contract.units * contract.unitPrice * 0.035);
  if (state.cash < fee) return false;
  postAccounting(state, 'penalty', `Negociação de prazo: ${contract.partner}`, -fee, elapsedMin);
  contract.deadlineMin += 150;
  contract.extensionUsed = true;
  if (contract.kind === 'sale') contract.unitPrice = Math.max(1, Math.floor(contract.unitPrice * 0.97));
  state.reputation = Math.max(0, state.reputation - 1);
  return true;
}

export function scheduleNightMaintenance(state: ManagementState, machineId: MachineId, provider: MaintenanceProvider, fallback: MaintenanceFallback, elapsedMin: number): boolean {
  if (state.pendingNightMaintenance.some((job) => job.machineId === machineId)) return false;
  const mechanic = state.employees.some((employee) => employee.active && employee.shift === state.activeShift && employee.role === 'mechanic');
  const hasBackup = state.facilities.some((facility) => facility.type === 'spare_machine' && facility.constructionRemainingMin <= 0 && facility.repairRemainingMin <= 0 && !facility.issue);
  if (fallback === 'backup' && !hasBackup) return false;
  const durationMin = provider === 'outsourced' ? 210 : mechanic ? 360 : 560;
  const cost = provider === 'outsourced' ? 980 : mechanic ? 340 : 620;
  if (state.cash < cost) return false;
  postAccounting(state, 'maintenance', `${provider === 'outsourced' ? 'Empresa terceirizada' : 'Equipe interna'} · manutenção noturna da ${machineId}`, -cost, elapsedMin);
  state.pendingNightMaintenance.push({ machineId, provider, fallback, durationMin, cost, scheduledAtMin: state.totalElapsedMin + elapsedMin });
  state.maintenanceFallback[machineId] = fallback;
  return true;
}

export function resolveFacilityIssue(state: ManagementState, facilityId: string): boolean {
  const facility = state.facilities.find((item) => item.id === facilityId);
  if (!facility?.issue) return false;
  const cost = 180 + Math.round(facility.issueSeverity * 120);
  if (state.cash < cost) return false;
  if (facility.repairRemainingMin > 0) return false;
  postAccounting(state, 'maintenance', `Reparo da instalação: ${facility.name}`, -cost);
  facility.repairRemainingMin = 18;
  return true;
}


export function startTraining(state: ManagementState, employeeId: string, courseId: TrainingCourseId, elapsedMin: number): TrainingAssignment | null {
  const employee = state.employees.find((item) => item.id === employeeId && item.active);
  const course = TRAINING_COURSES.find((item) => item.id === courseId);
  if (!employee || !course || state.trainingAssignments.some((item) => item.employeeId === employeeId)) return null;
  const hasCenter = state.facilities.some((facility) => facility.type === 'training_center' && facility.constructionRemainingMin <= 0 && !facility.issue && facility.repairRemainingMin <= 0);
  const activeSlots = hasCenter ? 3 : 1;
  if (state.trainingAssignments.length >= activeSlots) return null;
  const multiplier = hasCenter ? 0.82 : 1.25;
  const cost = Math.ceil(course.cost * (hasCenter ? 1 : 1.25));
  if (state.cash < cost) return null;
  postAccounting(state, 'training', `Curso: ${course.name} · ${employee.name}`, -cost, elapsedMin);
  const assignment: TrainingAssignment = {
    id: `TRN-${state.companyDay}-${state.trainingAssignments.length + 1}-${employee.id}`,
    employeeId,
    courseId,
    courseName: course.name,
    durationMin: Math.round(course.durationMin * multiplier),
    remainingMin: Math.round(course.durationMin * multiplier),
    cost,
    skillGain: course.skillGain,
    knowledgeGain: course.knowledgeGain,
    competencyGains: { ...TRAINING_COMPETENCY_TARGETS[courseId] },
    certification: course.certification,
    startedAtMin: elapsedMin,
  };
  state.trainingAssignments.push(assignment);
  state.trainingCostToday += cost;
  employee.breakBehavior = 'training';
  recordEmployeeHistory(state, employee, `Iniciou curso: ${course.name}`, elapsedMin);
  return assignment;
}

export function promoteEmployee(state: ManagementState, employeeId: string, elapsedMin: number): boolean {
  const employee = state.employees.find((item) => item.id === employeeId && item.active);
  if (!employee || !canPromoteEmployee(employee)) return false;
  const raise = Math.ceil(employee.salaryPerShift * 0.10);
  employee.salaryPerShift += raise;
  employee.promotionLevel += 1;
  employee.loyalty = Math.min(100, employee.loyalty + 8);
  state.promotionsToday += 1;
  postAccounting(state, 'promotion', `Promoção de ${employee.name} · nível ${employee.promotionLevel}`, -Math.ceil(raise * 0.5), elapsedMin);
  return true;
}

export function payTeamBonus(state: ManagementState, elapsedMin: number, amountPerEmployee = 65): number {
  const staff = state.employees.filter((employee) => employee.active && employee.shift === state.activeShift);
  if (!staff.length) return 0;
  const total = staff.length * amountPerEmployee;
  if (state.cash < total) return 0;
  postAccounting(state, 'bonus', `Bonificação do turno ${state.activeShift}`, -total, elapsedMin);
  staff.forEach((employee) => { employee.loyalty = Math.min(100, employee.loyalty + 7); });
  state.workerMorale = Math.min(100, state.workerMorale + 12);
  state.bonusPaidToday += total;
  return total;
}

export function authorizeOvertime(state: ManagementState, elapsedMin: number): number {
  const absoluteTimeMin = state.totalElapsedMin + elapsedMin;
  const shiftEnd = state.totalElapsedMin + state.activeShift * 480;
  const minutesToShiftEnd = shiftEnd - absoluteTimeMin;
  if (state.overtimeUntilMin > absoluteTimeMin || minutesToShiftEnd <= 0 || minutesToShiftEnd > 120) return 0;
  const staff = state.employees.filter((employee) => employee.active && employee.shift === state.activeShift);
  if (!staff.length) return 0;
  const total = staff.reduce((sum, employee) => sum + employee.salaryPerShift * 0.375, 0);
  if (state.cash < total) return 0;
  // As duas horas extras começam após o fim normal do turno, não no instante da autorização.
  state.overtimeUntilMin = shiftEnd + 120;
  staff.forEach((employee) => { employee.overtimeUntilMin = state.overtimeUntilMin; });
  postAccounting(state, 'overtime', `Hora extra · 2 horas · turno ${state.activeShift}`, -total, elapsedMin);
  state.overtimeCostToday += total;
  state.workerFatigue = Math.min(100, state.workerFatigue + 9);
  state.workerMorale = Math.max(0, state.workerMorale - 2);
  return total;
}

export function startResearch(state: ManagementState, project: ResearchProjectId): boolean {
  const hasResearch = state.facilities.some((facility) => facility.type === 'research_office' && facility.constructionRemainingMin <= 0 && !facility.issue);
  const hasRd = state.facilities.some((facility) => facility.type === 'rd_lab' && facility.constructionRemainingMin <= 0 && !facility.issue);
  if (!hasResearch || !hasRd || state.activeResearch || state.completedResearch.includes(project)) return false;
  state.activeResearch = project;
  state.researchProgress = 0;
  return true;
}

export function advanceToNextCompanyDay(state: ManagementState, previousDayDurationMin = state.lastDayDurationMin): void {
  state.totalElapsedMin += previousDayDurationMin;
  state.lastDayDurationMin = previousDayDurationMin;
  state.companyDay += 1;
  state.workerFatigue = Math.max(8, state.workerFatigue - (state.facilities.some((facility) => facility.type === 'rest_area' && facility.constructionRemainingMin <= 0 && !facility.issue) ? 48 : 34));
  state.workerMorale = Math.min(100, state.workerMorale + (state.facilities.some((facility) => facility.type === 'recreation_area' && facility.constructionRemainingMin <= 0 && !facility.issue) ? 7 : 3));
  state.currentTimeMin = state.totalElapsedMin;
  state.activeShift = 1;
  state.lastPayrollShift = 0;
  state.lastTurnoverCheckShift = 0;
  state.lastCandidateRefreshMin = state.totalElapsedMin;
  state.overtimeUntilMin = -1;
  state.overtimeCostToday = 0;
  state.bonusPaidToday = 0;
  state.trainingCostToday = 0;
  state.promotionsToday = 0;
  state.hiresToday = 0;
  state.departuresToday = 0;
  state.qualityInspections = 0;
  state.defectsCaught = 0;
  state.rawMaterialLowEmitted = false;
  state.rawMaterialEmptyEmitted = false;
  state.offers = [];
  state.lastOfferRefreshMin = state.totalElapsedMin;
  state.supervisorAlertFlags = [];
  state.paintCoatedUnitsToday = 0;
  state.routineAutoSpentToday = 0;
  if (state.activeFinancings && state.activeFinancings.length > 0) {
    const remainingFinancings = [];
    for (const loan of state.activeFinancings) {
      if (loan.daysRemaining <= 0 || loan.remainingAmount <= 0) continue;
      const installment = Math.min(loan.dailyInstallment, loan.remainingAmount);
      postAccounting(
        state,
        'investment',
        `Parcela de financiamento (${loan.id})`,
        -installment,
        0
      );
      loan.remainingAmount = Math.max(0, loan.remainingAmount - installment);
      loan.daysRemaining -= 1;
      if (loan.daysRemaining > 0 && loan.remainingAmount > 0) {
        remainingFinancings.push(loan);
      }
    }
    state.activeFinancings = remainingFinancings;
  }
  for (const emp of state.employees) {
    if (!emp.active) continue;
    emp.onDayOff = false;
    emp.pressuredUntilMin = -1;
    emp.restBreakUntilMin = -1;
    emp.refusingUntilMin = -1;
    emp.pressureCountToday = 0;
    emp.activeBubble = null;
    emp.nextBubbleAtMin = state.totalElapsedMin + 14 + ((emp.id.charCodeAt(emp.id.length - 1) * 7) % 24);
    emp.colleagueTargetId = null;
    emp.pendingRequest = null;
    if (
      emp.workStatus !== 'medical_leave' &&
      emp.breakBehavior &&
      emp.breakBehavior !== 'working' &&
      emp.breakBehavior !== 'training'
    ) {
      emp.breakBehavior = 'working';
    }
    if (emp.condition) {
      emp.condition.hunger = 14;
      emp.condition.bathroom = 10;
      emp.condition.sleep = Math.max(8, emp.condition.sleep - 42);
      emp.condition.stress = Math.max(10, emp.condition.stress - 28);
      emp.condition.discomfort = Math.max(10, emp.condition.discomfort - 32);
      emp.condition.motivation = Math.min(92, emp.condition.motivation + 8);
    }
  }
  advanceEmployeeWorkStatuses(state, state.totalElapsedMin);
  refreshCandidates(state, state.totalElapsedMin);
}

export function buySparePart(
  state: ManagementState,
  partId: SparePartId,
  elapsedMin: number,
  linkedTicketId?: string
): boolean {
  const def = getSparePartDefinition(partId);
  const totalCost = def.unitCost * def.packQty;
  if (state.cash < totalCost) return false;
  postAccounting(
    state,
    'maintenance',
    `Pedido de peça: ${def.shortName} (×${def.packQty})`,
    -totalCost,
    elapsedMin
  );
  placeWarehousePurchaseOrder(state, partId, 1, elapsedMin, {
    costAppliedExternally: true,
    linkedTicketId,
  });
  return true;
}

export function buyWarehouseSupply(
  state: ManagementState,
  itemId: Parameters<typeof getWarehouseItemDef>[0],
  packCount: number,
  elapsedMin: number
): boolean {
  const def = getWarehouseItemDef(itemId);
  const packs = Math.max(1, Math.round(packCount));
  const totalCost = Math.round(def.unitCost * def.packQty * packs * 100) / 100;
  if (state.cash < totalCost) return false;
  postAccounting(
    state,
    isSparePartItem(itemId) ? 'maintenance' : 'purchase',
    `Pedido ao almoxarifado: ${def.shortName} (×${def.packQty * packs})`,
    -totalCost,
    elapsedMin
  );
  placeWarehousePurchaseOrder(state, itemId, packs, elapsedMin, {
    costAppliedExternally: true,
  });
  return true;
}

export function buySpecialTool(
  state: ManagementState,
  toolId: SpecialToolId,
  elapsedMin: number
): boolean {
  if (state.ownedSpecialTools.includes(toolId)) return false;
  const def = getSpecialToolDefinition(toolId);
  if (state.cash < def.cost) return false;
  postAccounting(
    state,
    'investment',
    `Ferramenta técnica: ${def.name}`,
    -def.cost,
    elapsedMin
  );
  state.ownedSpecialTools.push(toolId);
  return true;
}

export function getManagementSnapshot(state: ManagementState): ManagementState {
  const credCopy: ManagementState['callerCredibility'] = {};
  for (const [k, v] of Object.entries(state.callerCredibility ?? {})) {
    credCopy[k] = { ...v };
  }
  return {
    ...state,
    facilities: state.facilities.map((item) => ({ ...item })),
    offers: state.offers.map((item) => ({ ...item })),
    contracts: state.contracts.map((item) => ({ ...item })),
    route: [...state.route],
    trip: {
      ...state.trip,
      loadedByProduct: state.trip.loadedByProduct ? { ...state.trip.loadedByProduct } : undefined,
    },
    employees: state.employees.map((item) => ({
      ...item,
      competencies: item.competencies ? { ...item.competencies } : createCompetenciesForRole(item.role, 1, item.skill),
      medicalLeave: item.medicalLeave ? { ...item.medicalLeave } : null,
      behaviorEvidence: (item.behaviorEvidence ?? []).map((ev) => ({ ...ev })),
      roleExperienceMin: item.roleExperienceMin ? { ...item.roleExperienceMin } : undefined,
      certifications: [...item.certifications],
      warnings: [...(item.warnings ?? [])],
      condition: { ...item.condition },
      history: [...(item.history ?? [])],
      activeBubble: item.activeBubble ? { ...item.activeBubble } : null,
      supervisorState: item.supervisorState ? { ...item.supervisorState } : null,
      qaState: item.qaState
        ? {
            ...item.qaState,
            pendingHypotheses: item.qaState.pendingHypotheses
              ? item.qaState.pendingHypotheses.map((h) => ({ ...h }))
              : undefined,
          }
        : null,
      storekeeperState: item.storekeeperState ? { ...item.storekeeperState } : null,
    })),
    candidates: state.candidates.map((item) => ({
      ...item,
      competencies: item.competencies ? { ...item.competencies } : undefined,
      interviewed: [...item.interviewed],
      revealed: { ...item.revealed },
    })),
    trainingAssignments: state.trainingAssignments.map((item) => ({
      ...item,
      competencyGains: item.competencyGains ? { ...item.competencyGains } : undefined,
    })),
    pendingNightMaintenance: state.pendingNightMaintenance.map((item) => ({ ...item })),
    maintenanceFallback: { ...state.maintenanceFallback },
    finishedGoodsByProduct: { ...state.finishedGoodsByProduct },
    supervisorAlertFlags: [...state.supervisorAlertFlags],
    completedResearch: [...state.completedResearch],
    installedAuxMachines: state.installedAuxMachines.map((item) => ({ ...item })),
    unlockedProducts: [...state.unlockedProducts],
    completedProductResearch: [...state.completedProductResearch],
    unlockedTech: [...state.unlockedTech],
    completedTechResearch: [...state.completedTechResearch],
    spareParts: { ...(state.spareParts ?? createInitialSpareParts()) },
    ownedSpecialTools: [...(state.ownedSpecialTools ?? [])],
    maintenanceTickets: (state.maintenanceTickets ?? []).map((t) => ({
      ...t,
      requiredParts: t.requiredParts.map((p) => ({ ...p })),
      partsConsumed: t.partsConsumed.map((p) => ({ ...p })),
      repairSteps: [...t.repairSteps],
      notes: [...t.notes],
    })),
    maintenanceLogs: (state.maintenanceLogs ?? []).map((log) => ({
      ...log,
      partsUsed: log.partsUsed.map((p) => ({ ...p })),
    })),
    callerCredibility: credCopy,
    safetyIncidents: (state.safetyIncidents ?? []).map((inc) => ({
      ...inc,
      causalChain: inc.causalChain.map((f) => ({ ...f })),
    })),
    situationInterpretations: (state.situationInterpretations ?? []).map((interp) => ({
      ...interp,
      possibleAlternativeCauses: [...interp.possibleAlternativeCauses],
    })),
    logisticsZones: { ...state.logisticsZones },
    logisticsTasks: (state.logisticsTasks ?? []).map((task) => ({ ...task })),
    forklift: { ...state.forklift },
    supervisorLogs: (state.supervisorLogs ?? []).map((log) => ({ ...log })),
    supervisorAdvisories: (state.supervisorAdvisories ?? []).map((adv) => ({ ...adv })),
    qaInspections: (state.qaInspections ?? []).map((r) => ({
      ...r,
      evidenceNotes: r.evidenceNotes ? [...r.evidenceNotes] : [],
      hypotheses: r.hypotheses.map((h) => ({ ...h })),
    })),
    qaPendingCalls: (state.qaPendingCalls ?? []).map((c) => ({ ...c })),
    qaEscalations: (state.qaEscalations ?? []).map((e) => ({ ...e })),
    qaMetrics: { ...(state.qaMetrics ?? createInitialQAMetrics()) },
    warehouse: (() => {
      const wh = ensureWarehouseState(state);
      syncWarehouseMirrors(state);
      return {
        ...wh,
        items: Object.fromEntries(
          Object.entries(wh.items).map(([k, v]) => [k, { ...v }])
        ) as ManagementState['warehouse']['items'],
        inboundOrders: wh.inboundOrders.map((o) => ({ ...o })),
        requests: wh.requests.map((r) => ({ ...r })),
        history: wh.history.map((h) => ({ ...h })),
        alerts: wh.alerts.map((a) => ({ ...a })),
      };
    })(),
    autoHandledSummary: state.autoHandledSummary
      ? { ...state.autoHandledSummary }
      : {
          routineRestocks: 0,
          autoAssignments: 0,
          commissioningGuides: 0,
          facilityRepairs: 0,
          qaResolutions: 0,
          warehouseCleanups: 0,
          employeeMediations: 0,
        },
    directives: [...(state.directives ?? ['production'])],
    routineBudgetLevel: state.routineBudgetLevel ?? 'balanced',
    routineAutoSpentToday: state.routineAutoSpentToday ?? 0,
    proposals: (state.proposals ?? []).map((p) => ({ ...p })),
    activeFinancings: (state.activeFinancings ?? []).map((f) => ({ ...f })),
    ledger: state.ledger.map((item) => ({ ...item })),
  };
}

