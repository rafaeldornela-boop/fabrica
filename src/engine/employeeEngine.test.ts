import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SimulationEngine } from './simulation';
import {
  ALL_COMPETENCY_IDS,
  PERSONALITY_PROFILES,
  TRAINING_COMPETENCY_TARGETS,
  advanceEmployeeWorkStatuses,
  applyPracticalExperienceGrowth,
  applyTrainingCompetencyGains,
  canPromoteEmployee,
  computeRoleCompetencyScore,
  createCompetenciesForRole,
  ensureEmployeeArchitecture,
  evaluateSituationInterpretation,
  evaluateTeamSupervision,
  evaluateWorkplaceSafetyRisk,
  inferBehaviorHypotheses,
  isEmployeeAvailableForDuty,
  pickWeightedPersonality,
  recordBehaviorEvidence,
  resolveEmployeeCapability,
  syncLegacySkillFields,
} from './employeeEngine';
import {
  TRAINING_COURSES,
  changeEmployeeRole,
  startTraining,
  updateManagement,
} from './factoryManagement';
import { computeMechanicProfile } from './maintenanceSystem';
import { createDefaultCondition, resolvePressureReaction } from './workers';
import { EmployeeState } from './types';

function makeTestEmployee(overrides: Partial<EmployeeState> = {}): EmployeeState {
  const role = overrides.role ?? 'operator';
  const competencies =
    overrides.competencies ??
    createCompetenciesForRole(role, 42, 60);
  const emp: EmployeeState = {
    id: overrides.id ?? 'EMP-TEST-1',
    name: overrides.name ?? 'Teste',
    hiredRole: overrides.hiredRole ?? role,
    role,
    assignedMachineId: overrides.assignedMachineId ?? null,
    shift: overrides.shift ?? 1,
    salaryPerShift: overrides.salaryPerShift ?? 165,
    hiredAtMin: 0,
    fgtsBalance: 0,
    shiftsWorked: 4,
    active: true,
    experienceYears: overrides.experienceYears ?? 3,
    knowledge: 60,
    skill: 60,
    competencies: { ...competencies },
    reliability: overrides.reliability ?? 70,
    initiative: overrides.initiative ?? 65,
    loyalty: overrides.loyalty ?? 70,
    promotionLevel: 0,
    overtimeUntilMin: -1,
    certifications: overrides.certifications ?? [],
    warnings: [],
    hrCaseOpen: false,
    personality: overrides.personality ?? 'balanced',
    condition: overrides.condition ?? createDefaultCondition(),
    workStatus: overrides.workStatus ?? 'working',
    medicalLeave: overrides.medicalLeave ?? null,
    behaviorEvidence: overrides.behaviorEvidence ?? [],
    roleExperienceMin: overrides.roleExperienceMin ?? { [role]: 1440 },
    pressuredUntilMin: -1,
    restBreakUntilMin: -1,
    refusingUntilMin: -1,
    pressureCountToday: 0,
    onDayOff: false,
    pendingRequest: null,
    lastDialogue: null,
    history: [],
    activeBubble: null,
    nextBubbleAtMin: 999,
    colleagueTargetId: null,
    breakBehavior: 'working',
    ...overrides,
  };
  syncLegacySkillFields(emp);
  return emp;
}

test('1. every initial and hired employee has complete 14-competency set and rare positive personalities', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 25000;
  assert.ok(engine.hireEmployee('operator', 1), 'should hire an operator');
  assert.ok(engine.hireEmployee('mechanic', 1), 'should hire a mechanic');

  for (const emp of engine.management.employees) {
    for (const compId of ALL_COMPETENCY_IDS) {
      const val = emp.competencies[compId];
      assert.equal(typeof val, 'number', `${emp.name} must have numeric ${compId}`);
      assert.ok(val >= 0 && val <= 100, `${emp.name}.${compId} must stay in 0..100`);
    }
    assert.equal(emp.workStatus, 'working');
    assert.equal(emp.medicalLeave, null);
    assert.ok(Array.isArray(emp.behaviorEvidence));
  }

  // Personalidades realmente boas devem ser relativamente raras (~15% a 35%)
  let rarePositiveCount = 0;
  const totalSamples = 200;
  for (let i = 1; i <= totalSamples; i++) {
    const p = pickWeightedPersonality(i * 17 + 3);
    if (PERSONALITY_PROFILES[p].tier === 'rare_positive') {
      rarePositiveCount += 1;
    }
  }
  const positiveShare = rarePositiveCount / totalSamples;
  assert.ok(
    positiveShare >= 0.12 && positiveShare <= 0.35,
    `rare positive personalities should be uncommon (got ${(positiveShare * 100).toFixed(1)}%)`
  );
});

test('2 & 3. role change never erases competencies and reweights evaluation for the new role', () => {
  const engine = new SimulationEngine();
  const marcos = engine.management.employees.find((e) => e.id === 'EMP-001')!;
  const snapshotBefore = { ...marcos.competencies };
  const opScoreBefore = computeRoleCompetencyScore(marcos.competencies, 'operator');
  const supScoreBefore = computeRoleCompetencyScore(marcos.competencies, 'supervisor');

  assert.ok(opScoreBefore > supScoreBefore + 15, 'Marcos should be stronger in operator weights than supervisor');

  const changed = changeEmployeeRole(engine.management, marcos.id, 'supervisor', 10);
  assert.equal(changed, true);
  assert.equal(marcos.role, 'supervisor');
  assert.deepEqual(
    marcos.competencies,
    snapshotBefore,
    'changing role must NEVER erase or alter any existing competency'
  );
  assert.equal(
    marcos.skill,
    Math.round(supScoreBefore),
    'legacy skill projection should now reflect supervisor weights without changing underlying competencies'
  );
});

test('4. high operator experience does not automatically create high supervisor capability', () => {
  const veteranOperatorWeakLeader = makeTestEmployee({
    id: 'EMP-VET-1',
    name: 'Carlos',
    role: 'supervisor',
    experienceYears: 9,
    personality: 'balanced',
    roleExperienceMin: { operator: 9000, supervisor: 0 },
    competencies: createCompetenciesForRole('operator', 10, 88, {
      operation: 94,
      quality: 86,
      safety: 78,
      leadership: 24,
      people_management: 22,
      organization: 30,
      communication: 28,
      analysis: 36,
    }),
  });

  const naturalLeaderPromoted = makeTestEmployee({
    id: 'EMP-VET-2',
    name: 'Marina',
    role: 'supervisor',
    experienceYears: 3.5,
    personality: 'balanced',
    roleExperienceMin: { operator: 1800, supervisor: 0 },
    competencies: createCompetenciesForRole('operator', 11, 68, {
      operation: 68,
      quality: 66,
      safety: 76,
      leadership: 82,
      people_management: 80,
      organization: 78,
      communication: 79,
      analysis: 74,
    }),
  });

  const weakSupCap = resolveEmployeeCapability(veteranOperatorWeakLeader, {
    activity: 'supervision',
    taskDifficulty: 0.55,
  });
  const strongSupCap = resolveEmployeeCapability(naturalLeaderPromoted, {
    activity: 'supervision',
    taskDifficulty: 0.55,
  });

  assert.ok(
    strongSupCap.effectiveScore >= weakSupCap.effectiveScore + 28,
    `natural leader (${strongSupCap.effectiveScore}) must far outperform veteran operator without leadership (${weakSupCap.effectiveScore})`
  );
  assert.ok(
    weakSupCap.effectiveScore < 52,
    `operator without leadership should remain mediocre/poor as supervisor (got ${weakSupCap.effectiveScore})`
  );
  // Mesmo assim, sua competência de operação continua altíssima se atuar em produção!
  const vetInProd = resolveEmployeeCapability(veteranOperatorWeakLeader, {
    activity: 'production',
  });
  assert.ok(vetInProd.effectiveScore > 75, 'operation capability must remain intact');
});

test('5. targeted training and practical shift experience develop only target competencies', () => {
  const emp = makeTestEmployee({
    role: 'operator',
    competencies: createCompetenciesForRole('operator', 77, 50, {
      operation: 52,
      maintenance: 35,
      leadership: 30,
      people_management: 28,
      communication: 34,
      organization: 40,
      commercial: 25,
      creativity: 32,
    }),
  });

  const beforeLead = { ...emp.competencies };
  const appliedLead = applyTrainingCompetencyGains(emp, 'leadership', 1.0);

  for (const target of Object.keys(TRAINING_COMPETENCY_TARGETS.leadership)) {
    const id = target as keyof typeof emp.competencies;
    assert.ok(emp.competencies[id] > beforeLead[id], `leadership course must grow ${id}`);
    assert.ok((appliedLead[id] ?? 0) > 0);
  }
  // Competências fora do curso NÃO devem ser infladas
  assert.equal(emp.competencies.maintenance, beforeLead.maintenance);
  assert.equal(emp.competencies.commercial, beforeLead.commercial);
  assert.equal(emp.competencies.operation, beforeLead.operation);

  // Curso de manutenção e segurança cresce apenas manutenção, técnico e segurança
  const beforeMaint = { ...emp.competencies };
  applyTrainingCompetencyGains(emp, 'maintenance_safety', 1.0);
  assert.ok(emp.competencies.maintenance > beforeMaint.maintenance);
  assert.ok(emp.competencies.technical_knowledge > beforeMaint.technical_knowledge);
  assert.ok(emp.competencies.safety > beforeMaint.safety);
  assert.equal(emp.competencies.leadership, beforeMaint.leadership);
  assert.equal(emp.competencies.commercial, beforeMaint.commercial);

  // Experiência prática no cargo de operador cresce devagar apenas competências ligadas a operador
  const beforeShift = { ...emp.competencies };
  applyPracticalExperienceGrowth(emp, 1.0);
  assert.ok(emp.competencies.operation > beforeShift.operation);
  assert.ok(
    emp.competencies.operation - beforeShift.operation < 2.5,
    'practical growth per shift must stay gradual and realistic'
  );
  assert.equal(emp.competencies.commercial, beforeShift.commercial);
  assert.equal(emp.competencies.leadership, beforeShift.leadership);

  // Fluxo completo via startTraining + updateManagement
  const engine = new SimulationEngine();
  engine.management.cash = 10000;
  const tiago = engine.management.employees.find((e) => e.id === 'EMP-003')!;
  const tiagoLeadBefore = tiago.competencies.leadership;
  const tiagoMaintBefore = tiago.competencies.maintenance;
  const trn = startTraining(engine.management, tiago.id, 'leadership', 10);
  assert.ok(trn !== null);
  for (let i = 0; i < 160; i++) {
    updateManagement(engine.management, 1, 10 + i, () => {});
  }
  assert.ok(tiago.competencies.leadership > tiagoLeadBefore);
  assert.equal(tiago.competencies.maintenance, tiagoMaintBefore);
});

test('6. personality remains independent of competencies and produces distinct behaviors', () => {
  const sharedCompetencies = createCompetenciesForRole('mechanic', 55, 72, {
    operation: 70,
    maintenance: 74,
    technical_knowledge: 72,
    quality: 70,
    safety: 70,
  });

  const proactiveEmp = makeTestEmployee({
    id: 'EMP-P1',
    name: 'Lucas',
    role: 'mechanic',
    personality: 'proactive',
    competencies: { ...sharedCompetencies },
    reliability: 75,
  });
  const slackerEmp = makeTestEmployee({
    id: 'EMP-P2',
    name: 'Beto',
    role: 'mechanic',
    personality: 'slacker',
    competencies: { ...sharedCompetencies },
    reliability: 75,
  });
  const explosiveEmp = makeTestEmployee({
    id: 'EMP-P3',
    name: 'Rui',
    role: 'operator',
    personality: 'explosive',
    competencies: { ...sharedCompetencies },
    condition: createDefaultCondition({ stress: 60 }),
  });

  const capProactive = resolveEmployeeCapability(proactiveEmp, { activity: 'maintenance' });
  const capSlacker = resolveEmployeeCapability(slackerEmp, { activity: 'maintenance' });
  assert.equal(capProactive.relevantCompetency, capSlacker.relevantCompetency);
  assert.ok(capProactive.speedMultiplier > capSlacker.speedMultiplier);
  assert.ok(capProactive.errorMultiplier < capSlacker.errorMultiplier);

  const mechProactive = computeMechanicProfile(proactiveEmp);
  const mechSlacker = computeMechanicProfile(slackerEmp);
  assert.equal(mechProactive.fakeWorkChance, 0);
  assert.ok(mechSlacker.fakeWorkChance > 0.4);

  const pressureExplosive = resolvePressureReaction({
    name: explosiveEmp.name,
    personality: explosiveEmp.personality,
    condition: explosiveEmp.condition,
    pressureCountToday: 1,
    absNowMin: 120,
  });
  const pressureProactive = resolvePressureReaction({
    name: proactiveEmp.name,
    personality: proactiveEmp.personality,
    condition: createDefaultCondition({ stress: 60 }),
    pressureCountToday: 1,
    absNowMin: 120,
  });
  assert.equal(pressureExplosive.refusesWork, true);
  assert.equal(pressureProactive.refusesWork, false);
});

test('7. competent supervisor improves mediocre team while poor supervisor hurts even a strong team', () => {
  const mediocreOp = makeTestEmployee({
    id: 'EMP-MED',
    role: 'operator',
    personality: 'insecure',
    competencies: createCompetenciesForRole('operator', 15, 48, {
      operation: 48,
      quality: 46,
      safety: 48,
      technical_knowledge: 45,
      organization: 46,
    }),
  });
  const strongOp = makeTestEmployee({
    id: 'EMP-STR',
    role: 'operator',
    personality: 'responsible',
    competencies: createCompetenciesForRole('operator', 16, 86, {
      operation: 88,
      quality: 84,
      safety: 86,
      technical_knowledge: 82,
      organization: 84,
    }),
  });

  const greatSupervisor = makeTestEmployee({
    id: 'EMP-SUP-GOOD',
    role: 'supervisor',
    personality: 'responsible',
    experienceYears: 6,
    roleExperienceMin: { supervisor: 4000 },
    competencies: createCompetenciesForRole('supervisor', 17, 86, {
      leadership: 88,
      people_management: 86,
      organization: 84,
      communication: 85,
      analysis: 82,
      safety: 84,
    }),
  });

  const badSupervisor = makeTestEmployee({
    id: 'EMP-SUP-BAD',
    role: 'supervisor',
    personality: 'explosive',
    experienceYears: 1,
    roleExperienceMin: { supervisor: 0 },
    competencies: createCompetenciesForRole('supervisor', 18, 25, {
      leadership: 20,
      people_management: 18,
      organization: 24,
      communication: 22,
      analysis: 26,
      safety: 22,
    }),
  });

  const goodEffect = evaluateTeamSupervision([mediocreOp, greatSupervisor], 1, 100);
  const badEffect = evaluateTeamSupervision([strongOp, badSupervisor], 1, 100);
  const noneEffect = evaluateTeamSupervision([strongOp], 1, 100);

  assert.ok(goodEffect.teamProductivityFactor > 1.05, 'great supervisor lifts team productivity');
  assert.ok(goodEffect.coachingBoostForMediocre > 0.05, 'great supervisor coaches mediocre workers');
  assert.ok(goodEffect.moraleDriftPerMin > 0, 'great supervisor supports morale');
  assert.ok(
    goodEffect.unproductiveDetectionMin < badEffect.unproductiveDetectionMin,
    'great supervisor catches absences faster than poor supervisor'
  );

  assert.ok(badEffect.teamProductivityFactor < 1.0, 'poor supervisor drags down team productivity');
  assert.ok(badEffect.moraleDriftPerMin < 0, 'poor supervisor harms morale');

  const mediocreWithoutSup = resolveEmployeeCapability(mediocreOp, {
    activity: 'production',
    supervised: false,
  });
  const mediocreWithGoodSup = resolveEmployeeCapability(mediocreOp, {
    activity: 'production',
    supervised: true,
    supervisorQuality: goodEffect.effectiveQuality,
  });
  assert.ok(
    mediocreWithGoodSup.effectiveScore > mediocreWithoutSup.effectiveScore,
    'mediocre operator performs better with competent supervisor'
  );

  const strongWithoutSup = resolveEmployeeCapability(strongOp, {
    activity: 'production',
    supervised: false,
  });
  const strongWithBadSup = resolveEmployeeCapability(strongOp, {
    activity: 'production',
    supervised: true,
    supervisorQuality: badEffect.effectiveQuality,
  });
  assert.ok(
    strongWithBadSup.effectiveScore < strongWithoutSup.effectiveScore,
    'poor supervisor degrades even a strong operator'
  );
  assert.equal(noneEffect.teamProductivityFactor, 1.0);
});

test('8 & 9. low-competency employee remains functional on simple task and bad condition lowers capability', () => {
  const rookie = makeTestEmployee({
    role: 'operator',
    experienceYears: 0.4,
    personality: 'balanced',
    competencies: createCompetenciesForRole('operator', 21, 26, {
      operation: 24,
      quality: 26,
      safety: 28,
      technical_knowledge: 22,
      organization: 25,
    }),
    condition: createDefaultCondition({
      hunger: 15,
      sleep: 15,
      stress: 15,
      discomfort: 15,
      motivation: 70,
    }),
  });

  const simpleTask = resolveEmployeeCapability(rookie, {
    activity: 'production',
    taskDifficulty: 0.2,
  });
  const hardTask = resolveEmployeeCapability(rookie, {
    activity: 'production',
    taskDifficulty: 0.85,
  });

  assert.equal(simpleTask.functionalInTask, true, 'low-competency worker must stay functional on simple task');
  assert.ok(simpleTask.speedMultiplier >= 0.62, 'simple task must preserve usable baseline pace');
  assert.ok(simpleTask.effectiveScore > hardTask.effectiveScore, 'harder task must penalize low competency more');

  // Condição física/mental ruim reduz capacidade de forma controlada e previsível
  const healthy = makeTestEmployee({
    role: 'operator',
    condition: createDefaultCondition({
      hunger: 12,
      sleep: 14,
      bathroom: 10,
      stress: 14,
      discomfort: 14,
      motivation: 80,
    }),
  });
  const exhausted = makeTestEmployee({
    role: 'operator',
    competencies: { ...healthy.competencies },
    condition: createDefaultCondition({
      hunger: 85,
      sleep: 88,
      bathroom: 82,
      stress: 86,
      discomfort: 80,
      motivation: 28,
    }),
  });

  const healthyCap = resolveEmployeeCapability(healthy, { activity: 'production' });
  const exhaustedCap = resolveEmployeeCapability(exhausted, { activity: 'production' });
  assert.ok(exhaustedCap.conditionScore < healthyCap.conditionScore - 35);
  assert.ok(exhaustedCap.effectiveScore < healthyCap.effectiveScore - 10);
  assert.ok(exhaustedCap.speedMultiplier < healthyCap.speedMultiplier);
  assert.ok(exhaustedCap.errorMultiplier > healthyCap.errorMultiplier);
});

test('10. causal safety risk chain, prevention, and medical leave lifecycle work end-to-end', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  const tiago = engine.management.employees.find((e) => e.id === 'EMP-003')!;

  // Cenário de alto risco causal: máquina desgastada + falha + fadiga + sem supervisor + procedimento pulado
  engine.machines.packaging.wear = 78;
  engine.machines.packaging.spontaneousFault = {
    kind: 'bearing_knock',
    severity: 0.7,
    occurredAtMin: 30,
    discoveredByPlayer: false,
  };
  tiago.condition.sleep = 82;
  tiago.condition.stress = 78;
  tiago.competencies.safety = 34;

  const highRisk = engine.evaluateStationSafetyRisk('packaging', true)!;
  assert.ok(highRisk.riskScore >= 60, `causal factors should yield high/critical risk (got ${highRisk.riskScore})`);
  assert.ok(highRisk.factors.some((f) => f.kind === 'machine_condition'));
  assert.ok(highRisk.factors.some((f) => f.kind === 'fatigue_condition'));
  assert.ok(highRisk.factors.some((f) => f.kind === 'supervision_gap'));

  // Aciona incidente e afastamento médico (working -> incident -> medical_leave)
  const { incident, leave } = engine.registerEmployeeIncidentAndLeave(tiago.id, {
    kind: 'minor_injury',
    machineId: 'packaging',
    summary: 'Entorse no punho durante ajuste apressado com máquina vibrando',
    leaveDurationMin: 480,
    returningRampMin: 120,
    certificatePresented: true,
    procedureSkipped: true,
  });

  assert.ok(incident !== null && incident.prevented === false);
  assert.ok(leave !== null && leave.certificatePresented === true);
  assert.equal(tiago.workStatus, 'medical_leave');
  assert.equal(tiago.assignedMachineId, null, 'medical leave must free assigned machine for reorganization');
  assert.equal(isEmployeeAvailableForDuty(tiago), false);
  assert.equal(engine.management.operatorsOnDuty, 2, 'duty count must drop when operator enters medical leave');

  // Capacidade enquanto afastado é indisponível
  const capOnLeave = resolveEmployeeCapability(tiago, { activity: 'production' });
  assert.equal(capOnLeave.available, false);
  assert.equal(capOnLeave.speedMultiplier, 0);

  // Avança tempo até retorno (medical_leave -> returning)
  const t1 = advanceEmployeeWorkStatuses(engine.management, leave.expectedReturnAtMin + 5);
  assert.equal(t1.length, 1);
  assert.equal(t1[0].to, 'returning');
  assert.equal(tiago.workStatus, 'returning');
  assert.equal(isEmployeeAvailableForDuty(tiago), true);

  // Avança tempo até fim da readaptação (returning -> working)
  const t2 = advanceEmployeeWorkStatuses(engine.management, leave.returningUntilMin + 5);
  assert.equal(t2.length, 1);
  assert.equal(t2[0].to, 'working');
  assert.equal(tiago.workStatus, 'working');
  assert.equal(tiago.medicalLeave, null);

  // Prevenção por supervisor competente em cenário de risco moderado/alto
  const goodSup = makeTestEmployee({
    id: 'EMP-SUP-PREV',
    role: 'supervisor',
    personality: 'responsible',
    experienceYears: 6,
    roleExperienceMin: { supervisor: 4000 },
    competencies: createCompetenciesForRole('supervisor', 99, 88, {
      leadership: 88,
      people_management: 86,
      organization: 86,
      communication: 84,
      analysis: 85,
      safety: 90,
    }),
  });
  const supEff = evaluateTeamSupervision([goodSup], 1, 100);
  const preventedAssessment = evaluateWorkplaceSafetyRisk({
    employee: makeTestEmployee({
      role: 'operator',
      competencies: createCompetenciesForRole('operator', 31, 55, { safety: 48 }),
      condition: createDefaultCondition({ sleep: 65, stress: 60 }),
    }),
    machineWear: 64,
    machineFaultActive: true,
    supervision: supEff,
  });
  assert.equal(
    preventedAssessment.preventedBySupervisor,
    true,
    'competent safety-focused supervisor should intercept preventable risk'
  );
});

test('11. behavior evidence inference, misinterpretation hook, and safe legacy migration', () => {
  // Evidências observáveis -> inferência sem ler personalidade oculta
  const emp = makeTestEmployee({
    personality: 'slacker',
    competencies: createCompetenciesForRole('operator', 5, 55),
  });
  // Sem evidências observáveis, não há conclusão apressada sobre a personalidade oculta
  assert.equal(inferBehaviorHypotheses(emp).length, 0);

  recordBehaviorEvidence(emp, {
    kind: 'extended_break',
    timeMin: 90,
    observedByRole: 'supervisor',
    summary: 'Ficou 12 minutos fora do posto.',
  });
  recordBehaviorEvidence(emp, {
    kind: 'inconsistent_story',
    timeMin: 140,
    observedByRole: 'supervisor',
    summary: 'Disse que conferiu a guia, mas o registro não foi feito.',
  });
  const hypotheses = inferBehaviorHypotheses(emp);
  assert.ok(hypotheses.some((h) => h.theme === 'attendance_focus' && h.tendency === 'concern'));
  assert.ok(hypotheses.some((h) => h.theme === 'reliability_story' && h.tendency === 'concern'));

  // Erro de interpretação: mesmo um bom supervisor pode interpretar fadiga como "corpo mole" em certos contextos
  const strongSup = makeTestEmployee({
    id: 'EMP-SUP-OBS',
    role: 'supervisor',
    personality: 'responsible',
    competencies: createCompetenciesForRole('supervisor', 8, 86, {
      analysis: 86,
      people_management: 84,
      communication: 82,
    }),
  });
  let sawMisinterpretation = false;
  let sawAccurateRead = false;
  for (let seed = 1; seed <= 80; seed++) {
    const interp = evaluateSituationInterpretation({
      employee: emp,
      observer: strongSup,
      trueCause: 'fatigue',
      timeMin: 120,
      seed,
    });
    assert.equal(interp.trueCause, 'fatigue');
    assert.ok(interp.possibleAlternativeCauses.length > 0);
    if (interp.misinterpreted && interp.apparentCause === 'slacking') {
      sawMisinterpretation = true;
    }
    if (!interp.misinterpreted && interp.apparentCause === 'fatigue') {
      sawAccurateRead = true;
    }
  }
  assert.equal(sawAccurateRead, true, 'good supervisor should usually read situation accurately');
  assert.equal(
    sawMisinterpretation,
    true,
    'even a good supervisor should occasionally misinterpret fatigue as slacking'
  );

  // Migração segura de objeto legado (sem competencies, workStatus, medicalLeave, behaviorEvidence)
  const legacyRaw = {
    id: 'EMP-LEG-1',
    name: 'Antônio',
    hiredRole: 'operator',
    role: 'operator',
    assignedMachineId: null,
    shift: 1,
    salaryPerShift: 165,
    hiredAtMin: 0,
    fgtsBalance: 0,
    shiftsWorked: 10,
    active: true,
    experienceYears: 4,
    knowledge: 68,
    skill: 74,
    reliability: 75,
    initiative: 60,
    loyalty: 70,
    promotionLevel: 0,
    overtimeUntilMin: -1,
    certifications: [],
    warnings: [],
    hrCaseOpen: false,
    personality: 'calm',
    condition: createDefaultCondition(),
    pressuredUntilMin: -1,
    restBreakUntilMin: -1,
    refusingUntilMin: -1,
    pressureCountToday: 0,
    onDayOff: false,
    pendingRequest: null,
    lastDialogue: null,
    history: [],
    activeBubble: null,
    nextBubbleAtMin: 100,
  } as unknown as EmployeeState;

  const migrated = ensureEmployeeArchitecture(legacyRaw);
  for (const id of ALL_COMPETENCY_IDS) {
    assert.equal(typeof migrated.competencies[id], 'number');
  }
  assert.equal(migrated.workStatus, 'working');
  assert.equal(migrated.medicalLeave, null);
  assert.ok(Array.isArray(migrated.behaviorEvidence));
  assert.equal(canPromoteEmployee(migrated), true);
});

test('12. no internal competency values or percentages leak into UI components or course descriptions', () => {
  for (const course of TRAINING_COURSES) {
    assert.ok(!course.description.includes('%'), `course ${course.id} description must not expose %`);
  }

  const uiFiles = [
    path.resolve('src/components/ContextualSheet.tsx'),
    path.resolve('src/components/ManagementPanel.tsx'),
  ];
  for (const filePath of uiFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.ok(
      !content.includes('.competencies.'),
      `${path.basename(filePath)} must NOT render internal competency numbers directly`
    );
  }
});
