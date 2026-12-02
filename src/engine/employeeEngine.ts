import {
  BehaviorEvidenceEntry,
  BehaviorEvidenceKind,
  CompetencyId,
  EmployeeActivityType,
  EmployeeCompetencies,
  EmployeeRole,
  EmployeeState,
  EmployeeWorkStatus,
  IncidentCauseFactor,
  MachineId,
  ManagementState,
  MedicalLeaveRecord,
  OperatorCondition,
  SafetyRiskAssessment,
  SituationInterpretation,
  TrainingCourseId,
  UnderlyingSituationCause,
  WorkerPersonality,
  WorkplaceIncident,
} from './types';

/**
 * MOTOR CENTRAL DA ARQUITETURA DE FUNCIONÁRIOS
 *
 * Princípios:
 * - Competências completas (0..100), internas ao sistema (NUNCA exibir % ao jogador).
 * - Cargo define apenas quais competências têm maior peso no trabalho atual.
 * - Mudança de cargo ou promoção NUNCA apaga nem substitui competências existentes.
 * - Personalidade é eixo independente das competências e afeta comportamento,
 *   confiabilidade, iniciativa, resposta à pressão e relação com supervisão.
 * - Resolução central de capacidade reutilizada por produção, manutenção, supervisão,
 *   qualidade, RH, treinamento, segurança e demais áreas.
 */

export const ALL_COMPETENCY_IDS: readonly CompetencyId[] = [
  'operation',
  'maintenance',
  'leadership',
  'people_management',
  'organization',
  'communication',
  'analysis',
  'technical_knowledge',
  'quality',
  'safety',
  'negotiation',
  'creativity',
  'training',
  'commercial',
] as const;

export type CompetencyWeights = Partial<Record<CompetencyId, number>>;

export const ROLE_COMPETENCY_WEIGHTS: Record<EmployeeRole, CompetencyWeights> = {
  operator: {
    operation: 0.44,
    quality: 0.18,
    safety: 0.14,
    technical_knowledge: 0.12,
    organization: 0.12,
  },
  mechanic: {
    maintenance: 0.38,
    technical_knowledge: 0.26,
    analysis: 0.16,
    safety: 0.12,
    organization: 0.08,
  },
  supervisor: {
    leadership: 0.25,
    people_management: 0.22,
    organization: 0.16,
    communication: 0.15,
    analysis: 0.12,
    safety: 0.1,
  },
  manager: {
    leadership: 0.24,
    people_management: 0.2,
    organization: 0.18,
    analysis: 0.16,
    negotiation: 0.12,
    communication: 0.1,
  },
  cleaner: {
    organization: 0.38,
    safety: 0.34,
    operation: 0.16,
    quality: 0.12,
  },
  hr: {
    people_management: 0.32,
    communication: 0.24,
    organization: 0.18,
    analysis: 0.14,
    negotiation: 0.12,
  },
  sales: {
    commercial: 0.34,
    negotiation: 0.28,
    communication: 0.22,
    organization: 0.16,
  },
  researcher: {
    analysis: 0.32,
    technical_knowledge: 0.28,
    creativity: 0.24,
    quality: 0.16,
  },
  quality: {
    quality: 0.28,
    analysis: 0.24,
    technical_knowledge: 0.18,
    organization: 0.12,
    communication: 0.1,
    leadership: 0.08,
  },
  marketer: {
    commercial: 0.3,
    creativity: 0.3,
    communication: 0.24,
    analysis: 0.16,
  },
  engineer: {
    technical_knowledge: 0.3,
    analysis: 0.24,
    creativity: 0.2,
    maintenance: 0.14,
    quality: 0.12,
  },
  trainer: {
    training: 0.34,
    communication: 0.24,
    people_management: 0.18,
    technical_knowledge: 0.14,
    leadership: 0.1,
  },
  storekeeper: {
    organization: 0.28,
    analysis: 0.22,
    technical_knowledge: 0.18,
    operation: 0.14,
    quality: 0.1,
    communication: 0.04,
    safety: 0.04,
  },
};

export const ACTIVITY_COMPETENCY_WEIGHTS: Record<EmployeeActivityType, CompetencyWeights> = {
  production: ROLE_COMPETENCY_WEIGHTS.operator,
  maintenance: ROLE_COMPETENCY_WEIGHTS.mechanic,
  supervision: ROLE_COMPETENCY_WEIGHTS.supervisor,
  hr: ROLE_COMPETENCY_WEIGHTS.hr,
  quality: ROLE_COMPETENCY_WEIGHTS.quality,
  training: ROLE_COMPETENCY_WEIGHTS.trainer,
  management: ROLE_COMPETENCY_WEIGHTS.manager,
  sales: ROLE_COMPETENCY_WEIGHTS.sales,
  research: ROLE_COMPETENCY_WEIGHTS.researcher,
  cleaning: ROLE_COMPETENCY_WEIGHTS.cleaner,
  safety_prevention: {
    safety: 0.36,
    analysis: 0.22,
    leadership: 0.16,
    technical_knowledge: 0.14,
    communication: 0.12,
  },
  commissioning: {
    operation: 0.32,
    technical_knowledge: 0.3,
    analysis: 0.16,
    quality: 0.12,
    safety: 0.1,
  },
  warehouse: ROLE_COMPETENCY_WEIGHTS.storekeeper,
};

export const ACTIVITY_TO_PRIMARY_ROLE: Record<EmployeeActivityType, EmployeeRole> = {
  production: 'operator',
  maintenance: 'mechanic',
  supervision: 'supervisor',
  hr: 'hr',
  quality: 'quality',
  training: 'trainer',
  management: 'manager',
  sales: 'sales',
  research: 'researcher',
  cleaning: 'cleaner',
  safety_prevention: 'supervisor',
  commissioning: 'operator',
  warehouse: 'storekeeper',
};

export const TRAINING_COMPETENCY_TARGETS: Record<
  TrainingCourseId,
  Partial<Record<CompetencyId, number>>
> = {
  machine_operation: {
    operation: 10,
    technical_knowledge: 5,
    safety: 4,
  },
  quality_basics: {
    quality: 10,
    analysis: 7,
    organization: 5,
  },
  maintenance_safety: {
    maintenance: 10,
    technical_knowledge: 7,
    safety: 8,
  },
  leadership: {
    leadership: 11,
    people_management: 9,
    communication: 7,
    organization: 6,
  },
  process_improvement: {
    analysis: 9,
    organization: 8,
    creativity: 6,
    quality: 5,
  },
  painting_finishing: {
    operation: 7,
    quality: 8,
    technical_knowledge: 6,
    safety: 4,
  },
  forklift_operation: {
    operation: 7,
    safety: 9,
    organization: 8,
    technical_knowledge: 4,
  },
  warehouse_logistics: {
    organization: 11,
    analysis: 8,
    technical_knowledge: 6,
    quality: 5,
    safety: 4,
  },
};

export interface PersonalityBehaviorProfile {
  tier: 'rare_positive' | 'mixed_neutral' | 'challenging';
  /** Relative spawn weight for hiring pool: rare_positive traits stay uncommon (~24% total). */
  spawnWeight: number;
  speedBias: number;
  qualityBias: number;
  errorBias: number;
  reliabilityBias: number;
  initiativeBias: number;
  proactivityBias: number;
  dishonestyRisk: number;
  slackingRisk: number;
  pressureTolerance: number; // stress threshold when pressured
  pressureSpeedGain: number; // multiplier when pressured and not overstressed
  supervisionResponse: number; // how well responds to good supervision (-0.15..+0.25)
  supervisionFriction: number; // extra friction when acting as supervisor or under bad boss
  safetyDiscipline: number; // 0..1 adherence to procedure/safety
}

export const PERSONALITY_PROFILES: Record<WorkerPersonality, PersonalityBehaviorProfile> = {
  // Personalidades realmente boas (mais raras no mercado)
  responsible: {
    tier: 'rare_positive',
    spawnWeight: 3,
    speedBias: 1.04,
    qualityBias: 1.07,
    errorBias: 0.86,
    reliabilityBias: 14,
    initiativeBias: 10,
    proactivityBias: 0.78,
    dishonestyRisk: 0.02,
    slackingRisk: 0.04,
    pressureTolerance: 78,
    pressureSpeedGain: 1.15,
    supervisionResponse: 0.14,
    supervisionFriction: 0.05,
    safetyDiscipline: 0.9,
  },
  honest: {
    tier: 'rare_positive',
    spawnWeight: 3,
    speedBias: 1.01,
    qualityBias: 1.06,
    errorBias: 0.88,
    reliabilityBias: 16,
    initiativeBias: 7,
    proactivityBias: 0.68,
    dishonestyRisk: 0.01,
    slackingRisk: 0.07,
    pressureTolerance: 74,
    pressureSpeedGain: 1.12,
    supervisionResponse: 0.16,
    supervisionFriction: 0.06,
    safetyDiscipline: 0.86,
  },
  proactive: {
    tier: 'rare_positive',
    spawnWeight: 3,
    speedBias: 1.06,
    qualityBias: 1.05,
    errorBias: 0.9,
    reliabilityBias: 10,
    initiativeBias: 18,
    proactivityBias: 0.92,
    dishonestyRisk: 0.04,
    slackingRisk: 0.05,
    pressureTolerance: 80,
    pressureSpeedGain: 1.18,
    supervisionResponse: 0.15,
    supervisionFriction: 0.08,
    safetyDiscipline: 0.84,
  },
  dedicated: {
    tier: 'rare_positive',
    spawnWeight: 3,
    speedBias: 1.06,
    qualityBias: 1.05,
    errorBias: 0.88,
    reliabilityBias: 13,
    initiativeBias: 11,
    proactivityBias: 0.76,
    dishonestyRisk: 0.03,
    slackingRisk: 0.03,
    pressureTolerance: 82,
    pressureSpeedGain: 1.22,
    supervisionResponse: 0.14,
    supervisionFriction: 0.05,
    safetyDiscipline: 0.86,
  },
  meticulous: {
    tier: 'rare_positive',
    spawnWeight: 3,
    speedBias: 0.99,
    qualityBias: 1.12,
    errorBias: 0.8,
    reliabilityBias: 12,
    initiativeBias: 8,
    proactivityBias: 0.72,
    dishonestyRisk: 0.03,
    slackingRisk: 0.06,
    pressureTolerance: 72,
    pressureSpeedGain: 1.1,
    supervisionResponse: 0.12,
    supervisionFriction: 0.1,
    safetyDiscipline: 0.92,
  },
  collaborative: {
    tier: 'rare_positive',
    spawnWeight: 3,
    speedBias: 1.02,
    qualityBias: 1.04,
    errorBias: 0.9,
    reliabilityBias: 10,
    initiativeBias: 9,
    proactivityBias: 0.74,
    dishonestyRisk: 0.04,
    slackingRisk: 0.08,
    pressureTolerance: 74,
    pressureSpeedGain: 1.13,
    supervisionResponse: 0.2,
    supervisionFriction: 0.04,
    safetyDiscipline: 0.82,
  },
  sincere: {
    tier: 'rare_positive',
    spawnWeight: 3,
    speedBias: 1.0,
    qualityBias: 1.06,
    errorBias: 0.84,
    reliabilityBias: 14,
    initiativeBias: 6,
    proactivityBias: 0.65,
    dishonestyRisk: 0.02,
    slackingRisk: 0.08,
    pressureTolerance: 73,
    pressureSpeedGain: 1.12,
    supervisionResponse: 0.14,
    supervisionFriction: 0.08,
    safetyDiscipline: 0.84,
  },

  // Equilibradas / intermediárias
  balanced: {
    tier: 'mixed_neutral',
    spawnWeight: 8,
    speedBias: 1.0,
    qualityBias: 1.0,
    errorBias: 0.98,
    reliabilityBias: 4,
    initiativeBias: 4,
    proactivityBias: 0.54,
    dishonestyRisk: 0.08,
    slackingRisk: 0.15,
    pressureTolerance: 74,
    pressureSpeedGain: 1.13,
    supervisionResponse: 0.15,
    supervisionFriction: 0.08,
    safetyDiscipline: 0.74,
  },
  calm: {
    tier: 'mixed_neutral',
    spawnWeight: 7,
    speedBias: 0.98,
    qualityBias: 1.03,
    errorBias: 0.94,
    reliabilityBias: 5,
    initiativeBias: 2,
    proactivityBias: 0.46,
    dishonestyRisk: 0.07,
    slackingRisk: 0.16,
    pressureTolerance: 62,
    pressureSpeedGain: 1.08,
    supervisionResponse: 0.12,
    supervisionFriction: 0.06,
    safetyDiscipline: 0.78,
  },
  ambitious: {
    tier: 'mixed_neutral',
    spawnWeight: 6,
    speedBias: 1.04,
    qualityBias: 1.0,
    errorBias: 0.98,
    reliabilityBias: 3,
    initiativeBias: 13,
    proactivityBias: 0.72,
    dishonestyRisk: 0.16,
    slackingRisk: 0.1,
    pressureTolerance: 82,
    pressureSpeedGain: 1.22,
    supervisionResponse: 0.16,
    supervisionFriction: 0.16,
    safetyDiscipline: 0.68,
  },
  competitive: {
    tier: 'mixed_neutral',
    spawnWeight: 6,
    speedBias: 1.06,
    qualityBias: 0.97,
    errorBias: 0.96,
    reliabilityBias: 2,
    initiativeBias: 11,
    proactivityBias: 0.66,
    dishonestyRisk: 0.14,
    slackingRisk: 0.1,
    pressureTolerance: 82,
    pressureSpeedGain: 1.22,
    supervisionResponse: 0.1,
    supervisionFriction: 0.18,
    safetyDiscipline: 0.62,
  },
  talkative: {
    tier: 'mixed_neutral',
    spawnWeight: 7,
    speedBias: 0.96,
    qualityBias: 0.97,
    errorBias: 1.06,
    reliabilityBias: -2,
    initiativeBias: 2,
    proactivityBias: 0.45,
    dishonestyRisk: 0.14,
    slackingRisk: 0.3,
    pressureTolerance: 72,
    pressureSpeedGain: 1.12,
    supervisionResponse: 0.14,
    supervisionFriction: 0.12,
    safetyDiscipline: 0.66,
  },
  insecure: {
    tier: 'mixed_neutral',
    spawnWeight: 6,
    speedBias: 0.93,
    qualityBias: 0.95,
    errorBias: 1.12,
    reliabilityBias: 1,
    initiativeBias: -8,
    proactivityBias: 0.28,
    dishonestyRisk: 0.1,
    slackingRisk: 0.14,
    pressureTolerance: 62,
    pressureSpeedGain: 0.95,
    supervisionResponse: 0.24, // melhora muito com boa supervisão!
    supervisionFriction: 0.22,
    safetyDiscipline: 0.72,
  },

  // Personalidades desafiadoras / problemáticas (mais comuns no mercado bruto)
  grumpy: {
    tier: 'challenging',
    spawnWeight: 7,
    speedBias: 0.95,
    qualityBias: 0.97,
    errorBias: 1.08,
    reliabilityBias: -3,
    initiativeBias: -4,
    proactivityBias: 0.34,
    dishonestyRisk: 0.16,
    slackingRisk: 0.26,
    pressureTolerance: 68,
    pressureSpeedGain: 1.06,
    supervisionResponse: 0.08,
    supervisionFriction: 0.28,
    safetyDiscipline: 0.64,
  },
  distracted: {
    tier: 'challenging',
    spawnWeight: 8,
    speedBias: 0.91,
    qualityBias: 0.88,
    errorBias: 1.24,
    reliabilityBias: -8,
    initiativeBias: -6,
    proactivityBias: 0.26,
    dishonestyRisk: 0.12,
    slackingRisk: 0.38,
    pressureTolerance: 68,
    pressureSpeedGain: 0.95,
    supervisionResponse: 0.2,
    supervisionFriction: 0.16,
    safetyDiscipline: 0.44,
  },
  slacker: {
    tier: 'challenging',
    spawnWeight: 8,
    speedBias: 0.87,
    qualityBias: 0.9,
    errorBias: 1.22,
    reliabilityBias: -14,
    initiativeBias: -12,
    proactivityBias: 0.16,
    dishonestyRisk: 0.34,
    slackingRisk: 0.78,
    pressureTolerance: 72,
    pressureSpeedGain: 1.08,
    supervisionResponse: 0.22,
    supervisionFriction: 0.24,
    safetyDiscipline: 0.46,
  },
  gossip: {
    tier: 'challenging',
    spawnWeight: 6,
    speedBias: 0.91,
    qualityBias: 0.91,
    errorBias: 1.2,
    reliabilityBias: -10,
    initiativeBias: -4,
    proactivityBias: 0.3,
    dishonestyRisk: 0.36,
    slackingRisk: 0.46,
    pressureTolerance: 72,
    pressureSpeedGain: 1.1,
    supervisionResponse: 0.14,
    supervisionFriction: 0.26,
    safetyDiscipline: 0.54,
  },
  sycophant: {
    tier: 'challenging',
    spawnWeight: 5,
    speedBias: 0.95,
    qualityBias: 0.92,
    errorBias: 1.14,
    reliabilityBias: -10,
    initiativeBias: 0,
    proactivityBias: 0.36,
    dishonestyRisk: 0.46,
    slackingRisk: 0.36,
    pressureTolerance: 76,
    pressureSpeedGain: 1.2,
    supervisionResponse: 0.18,
    supervisionFriction: 0.2,
    safetyDiscipline: 0.56,
  },
  liar: {
    tier: 'challenging',
    spawnWeight: 5,
    speedBias: 0.93,
    qualityBias: 0.88,
    errorBias: 1.2,
    reliabilityBias: -18,
    initiativeBias: -6,
    proactivityBias: 0.22,
    dishonestyRisk: 0.82,
    slackingRisk: 0.54,
    pressureTolerance: 74,
    pressureSpeedGain: 1.08,
    supervisionResponse: 0.1,
    supervisionFriction: 0.32,
    safetyDiscipline: 0.48,
  },
  explosive: {
    tier: 'challenging',
    spawnWeight: 5,
    speedBias: 1.0,
    qualityBias: 0.92,
    errorBias: 1.16,
    reliabilityBias: -8,
    initiativeBias: 2,
    proactivityBias: 0.44,
    dishonestyRisk: 0.18,
    slackingRisk: 0.22,
    pressureTolerance: 56,
    pressureSpeedGain: 1.05,
    supervisionResponse: 0.04,
    supervisionFriction: 0.42,
    safetyDiscipline: 0.52,
  },
  manipulative: {
    tier: 'challenging',
    spawnWeight: 4,
    speedBias: 0.96,
    qualityBias: 0.92,
    errorBias: 1.12,
    reliabilityBias: -16,
    initiativeBias: 5,
    proactivityBias: 0.42,
    dishonestyRisk: 0.74,
    slackingRisk: 0.44,
    pressureTolerance: 78,
    pressureSpeedGain: 1.14,
    supervisionResponse: 0.06,
    supervisionFriction: 0.36,
    safetyDiscipline: 0.54,
  },
};

export function clampCompetency(value: number): number {
  return Math.max(5, Math.min(99, Math.round(value * 10) / 10));
}

function deterministicHash(seed: number, salt: number): number {
  let x = (Math.floor(seed * 2654435761) ^ Math.floor(salt * 2246822519)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967295;
}

/**
 * Seleciona personalidade ponderada onde personalidades realmente boas são mais raras.
 */
export function pickWeightedPersonality(seed: number): WorkerPersonality {
  const entries = Object.entries(PERSONALITY_PROFILES) as Array<
    [WorkerPersonality, PersonalityBehaviorProfile]
  >;
  const totalWeight = entries.reduce((sum, [, p]) => sum + p.spawnWeight, 0);
  const roll = deterministicHash(seed + 17, 911) * totalWeight;
  let acc = 0;
  for (const [personality, profile] of entries) {
    acc += profile.spawnWeight;
    if (roll <= acc) return personality;
  }
  return 'balanced';
}

/**
 * Gera um conjunto completo de competências para um funcionário/candidato.
 * Todas as 14 competências são populadas com valores coerentes com a base do cargo
 * e variação individual orgânica (nunca zero).
 */
export function createCompetenciesForRole(
  role: EmployeeRole,
  seed: number,
  baseTarget?: number,
  overrides: Partial<EmployeeCompetencies> = {}
): EmployeeCompetencies {
  const weights = ROLE_COMPETENCY_WEIGHTS[role] ?? ROLE_COMPETENCY_WEIGHTS.operator;
  const anchor = baseTarget ?? 52 + deterministicHash(seed, 31) * 20;
  const result = {} as EmployeeCompetencies;

  for (let i = 0; i < ALL_COMPETENCY_IDS.length; i++) {
    const id = ALL_COMPETENCY_IDS[i];
    const weight = weights[id] ?? 0;
    const jitter = (deterministicHash(seed + i * 13, 107 + i * 29) - 0.5) * 26;
    const baseline =
      weight > 0
        ? anchor + (weight - 0.16) * 24 + jitter * 0.55
        : 24 + deterministicHash(seed + i * 7, 353 + i * 19) * 34 + (anchor - 55) * 0.2;
    result[id] = clampCompetency(baseline);
  }

  for (const [key, val] of Object.entries(overrides)) {
    if (typeof val === 'number') {
      result[key as CompetencyId] = clampCompetency(val);
    }
  }
  return result;
}

export function computeWeightedCompetencyScore(
  competencies: EmployeeCompetencies,
  weights: CompetencyWeights
): number {
  let weightedSum = 0;
  let weightTotal = 0;
  for (const [key, weight] of Object.entries(weights)) {
    if (!weight || weight <= 0) continue;
    const value = competencies[key as CompetencyId] ?? 35;
    weightedSum += value * weight;
    weightTotal += weight;
  }
  if (weightTotal <= 0) return 45;
  return Math.max(0, Math.min(100, weightedSum / weightTotal));
}

export function computeRoleCompetencyScore(
  competencies: EmployeeCompetencies,
  role: EmployeeRole
): number {
  return computeWeightedCompetencyScore(
    competencies,
    ROLE_COMPETENCY_WEIGHTS[role] ?? ROLE_COMPETENCY_WEIGHTS.operator
  );
}

/**
 * Mantém os campos legados `skill` e `knowledge` sincronizados como projeção
 * interna derivada de `competencies` e do cargo atual (compatibilidade retroativa).
 */
export function syncLegacySkillFields(emp: EmployeeState): void {
  if (!emp.competencies) return;
  emp.skill = Math.round(computeRoleCompetencyScore(emp.competencies, emp.role));
  emp.knowledge = Math.round(
    emp.competencies.technical_knowledge * 0.45 +
      emp.competencies.analysis * 0.25 +
      emp.competencies.quality * 0.18 +
      emp.competencies.organization * 0.12
  );
}

/**
 * Migra com segurança um objeto EmployeeState legado (sem `competencies`, `workStatus`,
 * `medicalLeave` ou `behaviorEvidence`) sem quebrar estado existente.
 */
export function ensureEmployeeArchitecture(emp: EmployeeState): EmployeeState {
  const seed =
    emp.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7) +
    Math.round(emp.experienceYears * 10);

  if (!emp.competencies) {
    const legacySkill = typeof emp.skill === 'number' ? emp.skill : 55;
    const legacyKnowledge = typeof emp.knowledge === 'number' ? emp.knowledge : 55;
    const base = createCompetenciesForRole(emp.role, seed, legacySkill);
    base.technical_knowledge = clampCompetency((base.technical_knowledge + legacyKnowledge) / 2);
    // Ajusta suavemente as competências do cargo atual para refletir o legado sem inflar outros cargos
    const roleWeights = ROLE_COMPETENCY_WEIGHTS[emp.role] ?? ROLE_COMPETENCY_WEIGHTS.operator;
    const currentScore = computeWeightedCompetencyScore(base, roleWeights);
    const diff = legacySkill - currentScore;
    for (const [k, w] of Object.entries(roleWeights)) {
      if (w && w > 0) {
        base[k as CompetencyId] = clampCompetency(base[k as CompetencyId] + diff);
      }
    }
    emp.competencies = base;
  } else {
    // Garante que qualquer nova competência futura exista no objeto
    for (let i = 0; i < ALL_COMPETENCY_IDS.length; i++) {
      const id = ALL_COMPETENCY_IDS[i];
      if (typeof emp.competencies[id] !== 'number' || Number.isNaN(emp.competencies[id])) {
        emp.competencies[id] = clampCompetency(34 + deterministicHash(seed + i, 521) * 26);
      }
    }
  }

  if (!emp.workStatus) {
    emp.workStatus = 'working';
  }
  if (emp.medicalLeave === undefined) {
    emp.medicalLeave = null;
  }
  if (!Array.isArray(emp.behaviorEvidence)) {
    emp.behaviorEvidence = [];
  }
  if (!emp.roleExperienceMin) {
    emp.roleExperienceMin = {
      [emp.role]: Math.round(Math.max(0, emp.experienceYears) * 240),
    };
  }
  if (!PERSONALITY_PROFILES[emp.personality]) {
    emp.personality = 'balanced';
  }
  return emp;
}

export function ensureManagementArchitecture(state: ManagementState): void {
  for (const emp of state.employees) {
    ensureEmployeeArchitecture(emp);
  }
  if (!Array.isArray(state.safetyIncidents)) {
    state.safetyIncidents = [];
  }
  if (!Array.isArray(state.situationInterpretations)) {
    state.situationInterpretations = [];
  }
}

export function isEmployeeAvailableForDuty(emp: EmployeeState): boolean {
  if (!emp.active || emp.onDayOff) return false;
  const status: EmployeeWorkStatus = emp.workStatus ?? 'working';
  return status !== 'medical_leave' && status !== 'incident';
}

export function canPromoteEmployee(emp: EmployeeState): boolean {
  ensureEmployeeArchitecture(emp);
  const roleScore = computeRoleCompetencyScore(emp.competencies, emp.role);
  return (
    emp.active &&
    emp.promotionLevel < 3 &&
    roleScore >= 62 + emp.promotionLevel * 8 &&
    emp.experienceYears >= 1 + emp.promotionLevel
  );
}

/**
 * Desenvolvimento direcionado via curso/treinamento:
 * aumenta apenas as competências-alvo do curso, com retornos decrescentes.
 */
export function applyTrainingCompetencyGains(
  emp: EmployeeState,
  courseId: TrainingCourseId,
  effectivenessMultiplier = 1
): Partial<Record<CompetencyId, number>> {
  ensureEmployeeArchitecture(emp);
  const targets = TRAINING_COMPETENCY_TARGETS[courseId];
  const applied: Partial<Record<CompetencyId, number>> = {};
  if (!targets) return applied;

  const mult = Math.max(0.55, Math.min(1.5, effectivenessMultiplier));
  for (const [compKey, rawGain] of Object.entries(targets)) {
    if (!rawGain || rawGain <= 0) continue;
    const id = compKey as CompetencyId;
    const current = emp.competencies[id];
    // Retornos decrescentes: quem está em 30 evolui mais rápido do que quem já está em 88
    const diminishing = Math.max(0.28, 1 - current / 130);
    const delta = Math.round(rawGain * mult * diminishing * 10) / 10;
    emp.competencies[id] = clampCompetency(current + delta);
    applied[id] = delta;
  }

  syncLegacySkillFields(emp);
  return applied;
}

/**
 * Evolução lenta e orgânica pela experiência prática no cargo atual (fim de turno).
 * Desenvolve apenas as competências ligadas ao cargo exercido, com retornos decrescentes.
 */
export function applyPracticalExperienceGrowth(
  emp: EmployeeState,
  shiftRatio = 1,
  qualityBonus = 1
): Partial<Record<CompetencyId, number>> {
  ensureEmployeeArchitecture(emp);
  if (!isEmployeeAvailableForDuty(emp)) return {};

  const weights = ROLE_COMPETENCY_WEIGHTS[emp.role] ?? ROLE_COMPETENCY_WEIGHTS.operator;
  const profile = PERSONALITY_PROFILES[emp.personality] ?? PERSONALITY_PROFILES.balanced;
  const personalityLearning =
    profile.tier === 'rare_positive' ? 1.15 : profile.slackingRisk > 0.5 ? 0.72 : 1.0;

  const applied: Partial<Record<CompetencyId, number>> = {};
  for (const [compKey, weight] of Object.entries(weights)) {
    if (!weight || weight <= 0) continue;
    const id = compKey as CompetencyId;
    const current = emp.competencies[id];
    const diminishing = Math.max(0.18, 1 - current / 115);
    // Crescimento contido (~0.15 a 0.95 por turno completo)
    const gain =
      Math.round(
        (0.55 + weight * 1.9) * shiftRatio * qualityBonus * personalityLearning * diminishing * 100
      ) / 100;
    if (gain > 0) {
      emp.competencies[id] = clampCompetency(current + gain);
      applied[id] = gain;
    }
  }

  if (!emp.roleExperienceMin) emp.roleExperienceMin = {};
  emp.roleExperienceMin[emp.role] = (emp.roleExperienceMin[emp.role] ?? 0) + Math.round(480 * shiftRatio);

  syncLegacySkillFields(emp);
  return applied;
}

export function computeConditionScore(
  condition: OperatorCondition,
  resilience = 0.75
): number {
  const strain =
    condition.hunger * 0.18 +
    condition.sleep * 0.24 +
    condition.bathroom * 0.14 +
    condition.stress * 0.24 +
    condition.discomfort * 0.2;
  const effectiveStrain = strain * resilience;
  return Math.max(
    8,
    Math.min(
      100,
      100 -
        effectiveStrain * 0.85 +
        (condition.motivation - 55) * 0.25 +
        (condition.environment - 55) * 0.12 -
        condition.warningsCount * 2.5
    )
  );
}

export interface CapabilityContext {
  activity: EmployeeActivityType;
  roleOverride?: EmployeeRole;
  /** 0 = tarefa simples de rotina, 0.5 = padrão industrial, 1.0 = tarefa crítica/complexa */
  taskDifficulty?: number;
  supervised?: boolean;
  /** 0..1 efetividade do supervisor no turno */
  supervisorQuality?: number;
  pressured?: boolean;
  /** 0..100 conservação/saúde da máquina quando aplicável */
  machineCondition?: number;
  /** 0..100 conforto/ambiente do setor */
  environmentScore?: number;
}

export interface ResolvedEmployeeCapability {
  available: boolean;
  activity: EmployeeActivityType;
  relevantCompetency: number;
  experienceBonus: number;
  conditionScore: number;
  personalityFactor: number;
  contextFactor: number;
  effectiveScore: number; // 0..100
  speedMultiplier: number;
  qualityMultiplier: number;
  errorMultiplier: number;
  functionalInTask: boolean;
  overstressed: boolean;
}

/**
 * MOTOR CENTRAL DE CAPACIDADE
 * resultado = competência relevante + experiência + personalidade + condição atual + contexto
 */
export function resolveEmployeeCapability(
  emp: EmployeeState,
  context: CapabilityContext
): ResolvedEmployeeCapability {
  ensureEmployeeArchitecture(emp);
  const available = isEmployeeAvailableForDuty(emp);
  const weights = context.roleOverride
    ? ROLE_COMPETENCY_WEIGHTS[context.roleOverride]
    : ACTIVITY_COMPETENCY_WEIGHTS[context.activity];

  const relevantCompetency = computeWeightedCompetencyScore(emp.competencies, weights);

  const targetRole = context.roleOverride ?? ACTIVITY_TO_PRIMARY_ROLE[context.activity];
  const roleExpMin = emp.roleExperienceMin?.[targetRole] ?? 0;
  const roleExpYears = roleExpMin / 1440;
  // Experiência geral de fábrica ajuda um pouco na adaptação (teto +5 pts),
  // mas NUNCA substitui competência ausente em outro cargo (ex.: operador promovido a supervisor).
  const generalAdaptation = Math.min(5, Math.max(0, emp.experienceYears) * 0.85);
  const roleSpecificExp = Math.min(10, roleExpYears * 3.2);
  const certBonus = Math.min(4, emp.certifications.length * 1.4);
  const experienceBonus = generalAdaptation + roleSpecificExp + certBonus;

  const masteryNorm = Math.max(0, Math.min(1, (relevantCompetency + experienceBonus * 0.6) / 100));
  const resilience = 1 - masteryNorm * 0.36;

  const effectiveCondition: OperatorCondition =
    typeof context.environmentScore === 'number'
      ? { ...emp.condition, environment: context.environmentScore }
      : emp.condition;
  const conditionScore = computeConditionScore(effectiveCondition, resilience);

  const profile = PERSONALITY_PROFILES[emp.personality] ?? PERSONALITY_PROFILES.balanced;

  // Impacto da supervisão: supervisor bom ajuda equipe mediana e reduz efeito de distração/preguiça;
  // supervisor ruim (supervisorQuality < 0.45) degrada até equipe boa.
  let supervisionDelta = 0;
  if (context.supervised) {
    const q = Math.max(0, Math.min(1, context.supervisorQuality ?? 0.55));
    if (q >= 0.5) {
      supervisionDelta = (q - 0.5) * (0.22 + profile.supervisionResponse * 0.65);
    } else {
      supervisionDelta = -(0.5 - q) * (0.28 + profile.supervisionFriction * 0.5);
    }
  } else if (profile.slackingRisk >= 0.45) {
    supervisionDelta = -0.07;
  }

  // Condição da máquina influencia o ritmo operacional e erro sem substituir competência
  const machineFactor =
    typeof context.machineCondition === 'number'
      ? 0.9 + Math.max(0, Math.min(100, context.machineCondition)) * 0.0014
      : 1;

  const returningPenalty = emp.workStatus === 'returning' ? 0.9 : 1;

  const overstressed = Boolean(
    context.pressured &&
      (emp.condition.stress >= profile.pressureTolerance || emp.condition.sleep >= 76)
  );

  let pressureSpeed = 1;
  let pressureError = 1;
  if (context.pressured) {
    if (overstressed) {
      pressureSpeed = 0.82;
      pressureError = 1.56;
    } else {
      pressureSpeed = profile.pressureSpeedGain;
      pressureError = profile.tier === 'rare_positive' ? 1.08 : 1.2;
    }
  }

  const difficulty = Math.max(0, Math.min(1, context.taskDifficulty ?? 0.45));
  // Em tarefas simples (difficulty <= 0.3), funcionário com competência baixa ainda é funcional.
  // Em tarefas complexas (difficulty >= 0.7), a competência relevante pesa muito mais.
  const difficultyFloor = Math.max(0, (0.35 - difficulty) * 32);
  const difficultyDemand = difficulty * 18;

  const conditionDelta = (conditionScore - 65) * 0.34;
  const personalityDelta = (profile.speedBias - 1) * 45 + (profile.qualityBias - 1) * 35;

  const rawScore =
    relevantCompetency * 0.74 +
    experienceBonus +
    conditionDelta +
    personalityDelta +
    supervisionDelta * 40 +
    difficultyFloor -
    difficultyDemand * Math.max(0, (68 - relevantCompetency) / 68);

  const effectiveScore = available
    ? Math.max(8, Math.min(99, Math.round(rawScore * returningPenalty * 10) / 10))
    : 0;

  const contextFactor = Math.max(
    0.65,
    Math.min(1.25, (1 + supervisionDelta) * machineFactor * returningPenalty)
  );
  const conditionMult = 0.76 + (conditionScore / 100) * 0.3;

  // Velocidade funcional: mesmo competência baixa em tarefa simples mantém >= 0.62
  const baseSpeed = 0.82 + (relevantCompetency / 100) * 0.32 + (experienceBonus / 100) * 0.2;
  const minSpeedForSimple = difficulty <= 0.3 ? 0.62 : 0.48;
  const speedMultiplier = available
    ? Math.max(
        minSpeedForSimple,
        Math.min(1.38, baseSpeed * profile.speedBias * conditionMult * contextFactor * pressureSpeed)
      )
    : 0;

  const qualityMultiplier = available
    ? Math.max(
        0.52,
        Math.min(
          1.35,
          (0.68 + (relevantCompetency / 100) * 0.42 + (experienceBonus / 100) * 0.14) *
            profile.qualityBias *
            (0.8 + (conditionScore / 100) * 0.24) *
            (1 + supervisionDelta * 0.45) *
            returningPenalty
        )
      )
    : 0;

  const errorMultiplier = available
    ? Math.max(
        0.42,
        Math.min(
          2.1,
          (1.32 - (relevantCompetency / 100) * 0.56 - (experienceBonus / 100) * 0.2) *
            profile.errorBias *
            (1 + Math.max(0, 65 - conditionScore) * 0.015) *
            pressureError *
            Math.max(0.82, 1 - supervisionDelta * 0.7) *
            (1 + difficulty * Math.max(0, (55 - relevantCompetency) / 90))
        )
      )
    : 2.0;

  const functionalInTask =
    available && (difficulty <= 0.3 ? effectiveScore >= 14 : effectiveScore >= 26 + difficulty * 22);

  return {
    available,
    activity: context.activity,
    relevantCompetency: Math.round(relevantCompetency * 10) / 10,
    experienceBonus: Math.round(experienceBonus * 10) / 10,
    conditionScore: Math.round(conditionScore * 10) / 10,
    personalityFactor: Math.round(((profile.speedBias + profile.qualityBias) / 2) * 100) / 100,
    contextFactor: Math.round(contextFactor * 100) / 100,
    effectiveScore,
    speedMultiplier: Math.round(speedMultiplier * 1000) / 1000,
    qualityMultiplier: Math.round(qualityMultiplier * 1000) / 1000,
    errorMultiplier: Math.round(errorMultiplier * 1000) / 1000,
    functionalInTask,
    overstressed,
  };
}

export interface SupervisorTeamEffect {
  hasSupervisor: boolean;
  leadSupervisor: EmployeeState | null;
  /** 0..1 qualidade efetiva da supervisão no turno atual */
  effectiveQuality: number;
  /** Multiplicador de organização/ritmo na equipe (< 1 quando supervisor é ruim, > 1 quando excelente) */
  teamProductivityFactor: number;
  /** Apoio extra que faz equipe mediana operar de forma funcional sob um bom supervisor */
  coachingBoostForMediocre: number;
  /** Minutos de pausa estendida antes do supervisor notar e intervir */
  unproductiveDetectionMin: number;
  /** Capacidade de perceber desvios, riscos e paradas cedo (0..1) */
  issuePerceptionScore: number;
  /** Capacidade de prevenir incidentes de segurança (0..1) */
  riskPreventionScore: number;
  /** Deriva de moral por minuto causada pelo estilo do supervisor */
  moraleDriftPerMin: number;
  /** Limiar de minutos para auditoria de manutenção suspeita */
  maintenanceAuditThresholdMin: number;
  /** Se o supervisor tem discernimento para escalar problemas recorrentes ao RH */
  canEscalateHR: boolean;
}

/**
 * MOTOR DE IMPACTO DO SUPERVISOR
 * Não é bônus fixo: depende das competências de supervisão, experiência,
 * personalidade e condição atual do(s) supervisor(es) em serviço.
 * - Supervisor excelente faz equipe mediana funcionar bem.
 * - Supervisor ruim (baixa liderança/gestão ou personalidade destrutiva) atrapalha até equipe boa.
 */
export function evaluateTeamSupervision(
  employees: EmployeeState[],
  activeShift: 1 | 2 | 3,
  absNowMin: number
): SupervisorTeamEffect {
  const activeSupervisors = employees.filter(
    (e) =>
      e.role === 'supervisor' &&
      e.shift === activeShift &&
      isEmployeeAvailableForDuty(e) &&
      e.restBreakUntilMin <= absNowMin &&
      e.refusingUntilMin <= absNowMin
  );

  if (activeSupervisors.length === 0) {
    return {
      hasSupervisor: false,
      leadSupervisor: null,
      effectiveQuality: 0,
      teamProductivityFactor: 1.0,
      coachingBoostForMediocre: 0,
      unproductiveDetectionMin: 16,
      issuePerceptionScore: 0.25,
      riskPreventionScore: 0.15,
      moraleDriftPerMin: 0,
      maintenanceAuditThresholdMin: 14,
      canEscalateHR: false,
    };
  }

  let bestSup = activeSupervisors[0];
  let bestCap = resolveEmployeeCapability(bestSup, {
    activity: 'supervision',
    taskDifficulty: 0.55,
  });

  for (let i = 1; i < activeSupervisors.length; i++) {
    const sup = activeSupervisors[i];
    const cap = resolveEmployeeCapability(sup, {
      activity: 'supervision',
      taskDifficulty: 0.55,
    });
    if (cap.effectiveScore > bestCap.effectiveScore) {
      bestSup = sup;
      bestCap = cap;
    }
  }

  const profile = PERSONALITY_PROFILES[bestSup.personality] ?? PERSONALITY_PROFILES.balanced;
  // Penaliza supervisores com personalidade tóxica/preguiçosa/desonesta mesmo se tiverem técnica
  const personalityPenalty =
    profile.supervisionFriction * 0.22 +
    profile.dishonestyRisk * 0.12 +
    profile.slackingRisk * 0.16;
  const personalityBoost = profile.tier === 'rare_positive' ? 0.08 : 0;

  // Segundo supervisor no turno ajuda um pouco na cobertura
  const coverageBonus = activeSupervisors.length > 1 ? 0.05 : 0;
  const effectiveQuality = Math.max(
    0.08,
    Math.min(0.98, bestCap.effectiveScore / 100 - personalityPenalty + personalityBoost + coverageBonus)
  );

  // Supervisor excelente (~0.80+) eleva equipe até ~1.12; supervisor ruim (~0.25) puxa equipe para ~0.88!
  const teamProductivityFactor = Math.max(
    0.84,
    Math.min(1.14, 0.84 + effectiveQuality * 0.31)
  );
  const coachingBoostForMediocre = Math.max(0, (effectiveQuality - 0.52) * 0.28);

  const peopleOrg =
    (bestSup.competencies.people_management * 0.45 +
      bestSup.competencies.organization * 0.35 +
      bestSup.competencies.analysis * 0.2) /
    100;
  const safetyAnalysis =
    (bestSup.competencies.safety * 0.5 +
      bestSup.competencies.analysis * 0.3 +
      bestSup.competencies.leadership * 0.2) /
    100;

  const unproductiveDetectionMin = Math.max(
    3,
    Math.round(14 - effectiveQuality * 8 - peopleOrg * 2.5)
  );
  const issuePerceptionScore = Math.max(
    0.15,
    Math.min(0.96, effectiveQuality * 0.65 + peopleOrg * 0.35)
  );
  const riskPreventionScore = Math.max(
    0.12,
    Math.min(0.95, effectiveQuality * 0.5 + safetyAnalysis * 0.5)
  );

  // Supervisor ruim e explosivo/manipulador desgasta moral; bom supervisor sustenta clima
  const moraleDriftPerMin =
    effectiveQuality >= 0.58
      ? (effectiveQuality - 0.55) * 0.045
      : -(0.58 - effectiveQuality) * (0.05 + profile.supervisionFriction * 0.08);

  const maintenanceAuditThresholdMin = Math.max(
    4,
    Math.round(11 - effectiveQuality * 5.5)
  );

  return {
    hasSupervisor: true,
    leadSupervisor: bestSup,
    effectiveQuality: Math.round(effectiveQuality * 1000) / 1000,
    teamProductivityFactor: Math.round(teamProductivityFactor * 1000) / 1000,
    coachingBoostForMediocre: Math.round(coachingBoostForMediocre * 1000) / 1000,
    unproductiveDetectionMin,
    issuePerceptionScore: Math.round(issuePerceptionScore * 1000) / 1000,
    riskPreventionScore: Math.round(riskPreventionScore * 1000) / 1000,
    moraleDriftPerMin: Math.round(moraleDriftPerMin * 10000) / 10000,
    maintenanceAuditThresholdMin,
    canEscalateHR:
      effectiveQuality >= 0.45 &&
      bestSup.competencies.people_management >= 46 &&
      bestSup.competencies.communication >= 44,
  };
}

// ---------------------------------------------------------------------------
// GANCHOS DE LEITURA DE COMPORTAMENTO (EVIDÊNCIAS OBSERVÁVEIS)
// ---------------------------------------------------------------------------

export function recordBehaviorEvidence(
  emp: EmployeeState,
  entry: Omit<BehaviorEvidenceEntry, 'id'>
): BehaviorEvidenceEntry {
  ensureEmployeeArchitecture(emp);
  const full: BehaviorEvidenceEntry = {
    ...entry,
    id: `EV-${emp.id}-${Math.round(entry.timeMin * 10)}-${emp.behaviorEvidence.length + 1}`,
  };
  emp.behaviorEvidence.push(full);
  if (emp.behaviorEvidence.length > 40) {
    emp.behaviorEvidence = emp.behaviorEvidence.slice(-40);
  }
  return full;
}

export interface BehaviorObservationHypothesis {
  theme: 'attendance_focus' | 'reliability_story' | 'initiative_teamwork' | 'pressure_sensitivity';
  tendency: 'positive' | 'concern' | 'mixed';
  evidenceCount: number;
  summary: string;
}

/**
 * Supervisor e RH inferem hipóteses apenas a partir de evidências observáveis
 * (NUNCA lendo diretamente `emp.personality` ou números internos escondidos).
 */
export function inferBehaviorHypotheses(
  emp: EmployeeState,
  observer?: EmployeeState | null
): BehaviorObservationHypothesis[] {
  ensureEmployeeArchitecture(emp);
  const observerAnalysis = observer
    ? (observer.competencies.analysis * 0.5 + observer.competencies.people_management * 0.5) / 100
    : 0.6;

  // Observadores com análise muito baixa percebem apenas sinais mais evidentes (>= 2 registros)
  const minSignals = observerAnalysis >= 0.55 ? 1 : 2;
  const counts: Partial<Record<BehaviorEvidenceKind, number>> = {};
  for (const ev of emp.behaviorEvidence) {
    counts[ev.kind] = (counts[ev.kind] ?? 0) + 1;
  }

  const hypotheses: BehaviorObservationHypothesis[] = [];

  const absences = (counts.absence_from_station ?? 0) + (counts.extended_break ?? 0);
  const steady = counts.steady_unsupervised_work ?? 0;
  if (absences >= minSignals) {
    hypotheses.push({
      theme: 'attendance_focus',
      tendency: steady > absences ? 'mixed' : 'concern',
      evidenceCount: absences,
      summary:
        absences >= 3
          ? 'Saídas frequentes do posto e pausas alongadas registradas no turno.'
          : 'Registrou pausa prolongada ou afastamento do posto.',
    });
  } else if (steady >= minSignals) {
    hypotheses.push({
      theme: 'attendance_focus',
      tendency: 'positive',
      evidenceCount: steady,
      summary: 'Manteve ritmo constante mesmo sem acompanhamento direto.',
    });
  }

  const storyRedFlags =
    (counts.inconsistent_story ?? 0) +
    (counts.claimed_unperformed_task ?? 0) +
    (counts.hid_error ?? 0);
  if (storyRedFlags >= minSignals) {
    hypotheses.push({
      theme: 'reliability_story',
      tendency: 'concern',
      evidenceCount: storyRedFlags,
      summary: 'Há divergências entre os relatos feitos e o que foi verificado na linha.',
    });
  }

  const proactives =
    (counts.proactive_alert ?? 0) +
    (counts.helped_colleague ?? 0) +
    (counts.safety_prevention ?? 0);
  if (proactives >= minSignals) {
    hypotheses.push({
      theme: 'initiative_teamwork',
      tendency: 'positive',
      evidenceCount: proactives,
      summary: 'Demonstrou iniciativa ao avisar problemas cedo ou apoiar colegas.',
    });
  }

  const friction = counts.pressure_friction ?? 0;
  if (friction >= minSignals) {
    hypotheses.push({
      theme: 'pressure_sensitivity',
      tendency: 'concern',
      evidenceCount: friction,
      summary: 'Mostrou desgaste ou atrito visível quando o ritmo foi cobrado.',
    });
  }

  return hypotheses;
}

// ---------------------------------------------------------------------------
// GANCHOS DE ERRO DE INTERPRETAÇÃO (ATÉ BONS SUPERVISORES PODEM ERRAR)
// ---------------------------------------------------------------------------

export function evaluateSituationInterpretation(params: {
  employee: EmployeeState;
  observer?: EmployeeState | null;
  observerRole?: EmployeeRole | 'player';
  trueCause: UnderlyingSituationCause;
  timeMin: number;
  seed?: number;
}): SituationInterpretation {
  const { employee, observer, trueCause, timeMin } = params;
  ensureEmployeeArchitecture(employee);
  const observerRole = params.observerRole ?? observer?.role ?? 'supervisor';

  let observerSkill = 0.55;
  let observerEmpathy = 0.5;
  if (observer) {
    ensureEmployeeArchitecture(observer);
    observerSkill =
      (observer.competencies.analysis * 0.45 +
        observer.competencies.people_management * 0.35 +
        observer.competencies.communication * 0.2) /
      100;
    const obsProfile = PERSONALITY_PROFILES[observer.personality] ?? PERSONALITY_PROFILES.balanced;
    observerEmpathy = 1 - obsProfile.supervisionFriction;
  }

  // Até um supervisor excelente (~0.90) mantém uma margem realista de erro (~12%)
  // quando não investigou o contexto pessoal ou técnico a fundo.
  const misreadProbability = Math.max(
    0.12,
    Math.min(0.75, 0.58 - observerSkill * 0.38 - observerEmpathy * 0.12)
  );
  const roll = deterministicHash(
    (params.seed ?? Math.round(timeMin * 10)) + employee.id.charCodeAt(employee.id.length - 1),
    733
  );

  const canBeMisreadAsSlacking: UnderlyingSituationCause[] = [
    'fatigue',
    'illness',
    'personal_issue',
    'technical_difficulty',
    'faulty_machine',
  ];

  let apparentCause: UnderlyingSituationCause = trueCause;
  let misinterpreted = false;

  if (canBeMisreadAsSlacking.includes(trueCause) && roll < misreadProbability) {
    apparentCause = trueCause === 'faulty_machine' && roll > misreadProbability * 0.55
      ? 'technical_difficulty'
      : 'slacking';
    misinterpreted = true;
  } else if (trueCause === 'slacking' && roll < misreadProbability * 0.45) {
    apparentCause = 'fatigue';
    misinterpreted = true;
  }

  const alternativePool: UnderlyingSituationCause[] = Array.from(
    new Set<UnderlyingSituationCause>([
      trueCause,
      apparentCause,
      'fatigue',
      'technical_difficulty',
      'faulty_machine',
      'personal_issue',
    ])
  ).filter((c) => c !== apparentCause);

  const apparentLabels: Record<UnderlyingSituationCause, string> = {
    fatigue: 'parece esgotamento acumulado no turno',
    illness: 'parece mal-estar físico durante o serviço',
    personal_issue: 'parece distração por questão pessoal externa',
    technical_difficulty: 'parece dificuldade técnica para conduzir o processo',
    faulty_machine: 'parece irregularidade da própria máquina',
    low_motivation: 'parece queda de engajamento no setor',
    slacking: 'parece corpo mole ou enrolação fora do ritmo',
    dishonesty: 'parece relato inconsistente sobre a tarefa executada',
  };

  return {
    id: `INT-${employee.id}-${Math.round(timeMin * 10)}`,
    employeeId: employee.id,
    observerId: observer?.id,
    observerRole,
    timeMin,
    apparentSummary: `${employee.name}: ${apparentLabels[apparentCause]}.`,
    apparentCause,
    trueCause,
    misinterpreted,
    possibleAlternativeCauses: alternativePool.slice(0, 3),
  };
}

// ---------------------------------------------------------------------------
// ESTRUTURA DE SEGURANÇA E INCIDENTES CAUSAIS (NÃO ALEATÓRIO PURO)
// ---------------------------------------------------------------------------

export function evaluateWorkplaceSafetyRisk(params: {
  employee: EmployeeState;
  machineWear: number; // 0..100
  machineFaultActive?: boolean;
  commissioningIncomplete?: boolean;
  procedureSkipped?: boolean;
  supervision: SupervisorTeamEffect;
  environmentScore?: number;
}): SafetyRiskAssessment {
  const {
    employee,
    machineWear,
    machineFaultActive = false,
    commissioningIncomplete = false,
    procedureSkipped = false,
    supervision,
    environmentScore = employee.condition.environment,
  } = params;
  ensureEmployeeArchitecture(employee);

  const profile = PERSONALITY_PROFILES[employee.personality] ?? PERSONALITY_PROFILES.balanced;
  const factors: IncidentCauseFactor[] = [];
  let risk = 0;

  // 1. Condição da máquina
  if (machineWear >= 45 || machineFaultActive || commissioningIncomplete) {
    const machineRisk =
      Math.max(0, (machineWear - 40) * 0.45) +
      (machineFaultActive ? 18 : 0) +
      (commissioningIncomplete ? 14 : 0);
    risk += machineRisk;
    factors.push({
      kind: 'machine_condition',
      weight: Math.min(1, Math.round((machineRisk / 45) * 100) / 100),
      description: machineFaultActive
        ? 'Máquina operando com falha ativa ou vibração anormal.'
        : commissioningIncomplete
          ? 'Equipamento rodando com itens pendentes de comissionamento.'
          : 'Desgaste elevado acumulado no equipamento.',
    });
  }

  // 2. Competência de segurança / operação
  const safetyComp =
    employee.competencies.safety * 0.65 + employee.competencies.operation * 0.35;
  if (safetyComp < 60) {
    const compRisk = (60 - safetyComp) * 0.48;
    risk += compRisk;
    factors.push({
      kind: 'low_competency',
      weight: Math.min(1, Math.round((compRisk / 30) * 100) / 100),
      description: 'Domínio limitado de segurança operacional no equipamento.',
    });
  }

  // 3. Comportamento / disciplina
  if (profile.safetyDiscipline < 0.65) {
    const behRisk = (0.7 - profile.safetyDiscipline) * 34;
    risk += behRisk;
    factors.push({
      kind: 'employee_behavior',
      weight: Math.min(1, Math.round((behRisk / 25) * 100) / 100),
      description: 'Tendência a distrações ou atalhos na rotina do posto.',
    });
  }

  // 4. Procedimento pulado
  if (procedureSkipped) {
    risk += 16;
    factors.push({
      kind: 'procedure_skip',
      weight: 0.4,
      description: 'Etapa de verificação ou proteção ignorada durante o ciclo.',
    });
  }

  // 5. Fadiga / condição física e mental
  const fatigueStrain =
    employee.condition.sleep * 0.45 +
    employee.condition.stress * 0.35 +
    employee.condition.discomfort * 0.2;
  if (fatigueStrain >= 50) {
    const fatRisk = (fatigueStrain - 45) * 0.45;
    risk += fatRisk;
    factors.push({
      kind: 'fatigue_condition',
      weight: Math.min(1, Math.round((fatRisk / 30) * 100) / 100),
      description: 'Fadiga, estresse ou desconforto elevado reduzindo reflexos.',
    });
  }

  // 6. Ambiente
  if (environmentScore < 45) {
    const envRisk = (45 - environmentScore) * 0.32;
    risk += envRisk;
    factors.push({
      kind: 'environment',
      weight: Math.min(1, Math.round((envRisk / 20) * 100) / 100),
      description: 'Condições ambientais precárias no setor.',
    });
  }

  // 7. Lacuna de supervisão vs. prevenção ativa
  let preventedBySupervisor = false;
  let preventedByEmployee = false;
  let preventingEmployeeId: string | undefined;
  const preMitigationRisk = risk;

  if (!supervision.hasSupervisor || supervision.riskPreventionScore < 0.42) {
    const supGap = supervision.hasSupervisor ? (0.45 - supervision.riskPreventionScore) * 24 : 10;
    risk += supGap;
    factors.push({
      kind: 'supervision_gap',
      weight: Math.min(1, Math.round((supGap / 20) * 100) / 100),
      description: supervision.hasSupervisor
        ? 'Supervisão do turno não acompanhou o desvio de segurança.'
        : 'Setor operando sem supervisão preventiva no turno.',
    });
  } else {
    // Supervisor competente reduz risco real e pode interceptar antes do acidente
    if (supervision.riskPreventionScore >= 0.7 && preMitigationRisk >= 26 && preMitigationRisk <= 78) {
      preventedBySupervisor = true;
      preventingEmployeeId = supervision.leadSupervisor?.id;
    }
    risk *= 1 - supervision.riskPreventionScore * 0.42;
  }

  // Funcionário muito consciente em segurança também pode travar a operação a tempo
  if (
    !preventedBySupervisor &&
    employee.competencies.safety >= 74 &&
    profile.safetyDiscipline >= 0.8 &&
    fatigueStrain < 70 &&
    preMitigationRisk >= 24 &&
    preMitigationRisk <= 64
  ) {
    preventedByEmployee = true;
    preventingEmployeeId = employee.id;
  }

  const riskScore = Math.max(0, Math.min(100, Math.round(risk)));
  const riskLevel: SafetyRiskAssessment['riskLevel'] =
    riskScore >= 72
      ? 'critical'
      : riskScore >= 48
        ? 'high'
        : riskScore >= 25
          ? 'elevated'
          : 'low';

  const causalSummary =
    factors.length === 0
      ? 'Operação dentro dos parâmetros normais de segurança.'
      : factors.map((f) => f.description).join(' ');

  return {
    riskScore,
    riskLevel,
    factors,
    preventedBySupervisor,
    preventedByEmployee,
    preventingEmployeeId,
    causalSummary,
  };
}

// ---------------------------------------------------------------------------
// CICLO DE VIDA DE INCIDENTE, ATESTADO E RETORNO
// working -> incident -> medical_leave -> returning -> working
// ---------------------------------------------------------------------------

export function triggerEmployeeIncident(
  state: ManagementState,
  employeeId: string,
  params: {
    kind: WorkplaceIncident['kind'];
    machineId?: MachineId;
    occurredAtMin: number;
    causalChain: IncidentCauseFactor[];
    summary: string;
    prevented?: boolean;
    preventedByEmployeeId?: string;
  }
): WorkplaceIncident | null {
  ensureManagementArchitecture(state);
  const emp = state.employees.find((e) => e.id === employeeId && e.active);
  if (!emp) return null;

  const incident: WorkplaceIncident = {
    id: `INC-${state.safetyIncidents.length + 1}`,
    kind: params.kind,
    employeeId: emp.id,
    machineId: params.machineId,
    occurredAtMin: params.occurredAtMin,
    causalChain: params.causalChain.map((c) => ({ ...c })),
    prevented: Boolean(params.prevented),
    preventedByEmployeeId: params.preventedByEmployeeId,
    resultedInLeave: false,
    resolved: Boolean(params.prevented),
    summary: params.summary,
  };
  state.safetyIncidents.push(incident);
  if (state.safetyIncidents.length > 50) {
    state.safetyIncidents = state.safetyIncidents.slice(-50);
  }

  if (!incident.prevented) {
    emp.workStatus = 'incident';
  } else if (params.preventedByEmployeeId) {
    const preventer = state.employees.find((e) => e.id === params.preventedByEmployeeId);
    if (preventer) {
      recordBehaviorEvidence(preventer, {
        kind: 'safety_prevention',
        timeMin: params.occurredAtMin,
        summary: `Interrompeu condição de risco antes de acidente: ${params.summary}`,
        machineId: params.machineId,
        verified: true,
      });
    }
  }

  return incident;
}

export function placeEmployeeOnMedicalLeave(
  state: ManagementState,
  employeeId: string,
  params: {
    reason: string;
    startedAtMin: number;
    leaveDurationMin: number;
    returningRampMin?: number;
    incidentId?: string;
    certificatePresented?: boolean;
    timeLabel?: string;
  }
): MedicalLeaveRecord | null {
  ensureManagementArchitecture(state);
  const emp = state.employees.find((e) => e.id === employeeId && e.active);
  if (!emp) return null;

  const duration = Math.max(60, Math.round(params.leaveDurationMin));
  const ramp = Math.max(30, Math.round(params.returningRampMin ?? 120));
  const record: MedicalLeaveRecord = {
    incidentId: params.incidentId,
    reason: params.reason,
    startedAtMin: params.startedAtMin,
    expectedReturnAtMin: params.startedAtMin + duration,
    returningUntilMin: params.startedAtMin + duration + ramp,
    certificatePresented: params.certificatePresented ?? true,
    shiftsUnavailable: Math.max(1, Math.ceil(duration / 480)),
  };

  emp.workStatus = 'medical_leave';
  emp.medicalLeave = record;
  emp.breakBehavior = 'medical_leave';

  // Libera posto/máquina e chamado de manutenção ativo para permitir reorganização da escala
  emp.assignedMachineId = null;
  if (emp.activeTicketId) {
    const activeTicket = state.maintenanceTickets.find((t) => t.id === emp.activeTicketId);
    if (
      activeTicket &&
      activeTicket.stage !== 'released' &&
      activeTicket.stage !== 'aborted_false_alarm'
    ) {
      activeTicket.assignedMechanicId = null;
      activeTicket.stage = 'queued';
      activeTicket.stageElapsedMin = 0;
      activeTicket.visibleAction = 'Aguardando outro mecânico (afastamento médico)';
      activeTicket.notes.push(
        `Chamado devolvido à fila: ${emp.name} entrou em afastamento médico.`
      );
    }
    emp.activeTicketId = null;
    emp.mechanicActionLabel = null;
  }

  if (params.incidentId) {
    const inc = state.safetyIncidents.find((i) => i.id === params.incidentId);
    if (inc) {
      inc.resultedInLeave = true;
    }
  }

  emp.history.unshift({
    timeLabel: params.timeLabel ?? `D${state.companyDay}`,
    event: record.certificatePresented
      ? `Afastamento com atestado médico: ${record.reason}.`
      : `Afastamento médico registrado: ${record.reason}.`,
  });
  if (emp.history.length > 24) emp.history.length = 24;

  return record;
}

/**
 * Avança transições de afastamento:
 * medical_leave -> returning -> working
 */
export function advanceEmployeeWorkStatuses(
  state: ManagementState,
  absNowMin: number
): Array<{ employeeId: string; from: EmployeeWorkStatus; to: EmployeeWorkStatus }> {
  ensureManagementArchitecture(state);
  const transitions: Array<{
    employeeId: string;
    from: EmployeeWorkStatus;
    to: EmployeeWorkStatus;
  }> = [];

  for (const emp of state.employees) {
    if (!emp.active) continue;
    if (emp.workStatus === 'medical_leave' && emp.medicalLeave) {
      if (absNowMin >= emp.medicalLeave.expectedReturnAtMin) {
        const from = emp.workStatus;
        emp.workStatus = 'returning';
        emp.breakBehavior = 'working';
        // Recupera condição física após afastamento
        emp.condition.sleep = Math.min(emp.condition.sleep, 22);
        emp.condition.stress = Math.min(emp.condition.stress, 28);
        emp.condition.discomfort = Math.min(emp.condition.discomfort, 22);
        emp.history.unshift({
          timeLabel: `D${state.companyDay}`,
          event: 'Retornou de afastamento médico em período de readaptação.',
        });
        if (emp.history.length > 24) emp.history.length = 24;
        transitions.push({ employeeId: emp.id, from, to: 'returning' });
      }
    } else if (emp.workStatus === 'returning' && emp.medicalLeave) {
      if (absNowMin >= emp.medicalLeave.returningUntilMin) {
        const from = emp.workStatus;
        emp.workStatus = 'working';
        if (emp.medicalLeave.incidentId) {
          const inc = state.safetyIncidents.find((i) => i.id === emp.medicalLeave?.incidentId);
          if (inc) inc.resolved = true;
        }
        emp.medicalLeave = null;
        emp.history.unshift({
          timeLabel: `D${state.companyDay}`,
          event: 'Readaptação concluída; liberado para rotina normal.',
        });
        if (emp.history.length > 24) emp.history.length = 24;
        transitions.push({ employeeId: emp.id, from, to: 'working' });
      }
    }
  }

  return transitions;
}
