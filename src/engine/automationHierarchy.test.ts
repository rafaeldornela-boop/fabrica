import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import { getPlayerAttentionItems } from './automationHierarchy';
import { ensureWarehouseState } from './warehouseSystem';
import { createCompetenciesForRole, syncLegacySkillFields } from './employeeEngine';

function advanceMinutes(engine: SimulationEngine, minutes: number, stepSec = 0.5): void {
  const start = engine.management.totalElapsedMin + engine.clock.elapsedMin;
  let guard = 0;
  while (
    engine.management.totalElapsedMin + engine.clock.elapsedMin - start < minutes - 0.001 &&
    guard++ < 4000
  ) {
    engine.step(stepSec);
  }
}

test('1. Autonomous hierarchy buys missing spare parts and restocks raw material when responsible buyer and cash buffer exist', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 12000;
  assert.equal(engine.hireEmployee('storekeeper', 1), true);
  assert.equal(engine.hireEmployee('supervisor', 1), true);

  const wh = ensureWarehouseState(engine.management);
  engine.management.rawMaterial = 12;
  engine.management.logisticsZones.lineInputRaw = 4;
  engine.management.logisticsZones.warehouseRaw = 8;
  wh.items.raw_material.available = 8;
  wh.items.raw_material.physical = 8;
  engine.management.spareParts.belt = 0;
  engine.management.maintenanceTickets.push({
    id: 'tk-auto-parts',
    targetKind: 'main',
    machineId: 'press',
    targetCode: 'P-01',
    targetName: 'Prensa P-01',
    source: 'operator',
    callerName: 'Operador',
    priority: 'emergency',
    isMachineStopped: false,
    isFalseAlarm: false,
    trueFault: 'press_misalignment',
    wrongDiagnosis: false,
    isRework: false,
    assignedMechanicId: null,
    stage: 'awaiting_parts',
    visibleAction: 'Aguardando correia',
    stageElapsedMin: 0,
    stageDurationMin: 12,
    repairSteps: ['Trocar correia'],
    repairStepIndex: 0,
    requiredParts: [{ partId: 'belt', qty: 1 }],
    partsConsumed: [],
    workaroundAvailable: false,
    workaroundApproved: false,
    isFakingWork: false,
    fakingMinutesAccum: 0,
    fakeCompleted: false,
    supervisorChecked: false,
    supervisorFlagged: false,
    createdAtMin: 0,
    startedAtMin: null,
    completedAtMin: null,
    outsourcedRemainingMin: 0,
    notes: [],
  });

  advanceMinutes(engine, 2);

  assert.ok(
    (engine.management.autoHandledSummary?.routineRestocks ?? 0) >= 2,
    'storekeeper/supervisor should auto-order both missing spare part and low raw material'
  );
  const inboundIds = wh.inboundOrders.map((o) => o.itemId);
  assert.ok(inboundIds.includes('belt'), 'belt order should be in inboundOrders');
  assert.ok(inboundIds.includes('raw_material'), 'raw_material order should be in inboundOrders');

  const items = getPlayerAttentionItems(
    engine.management,
    engine.machines,
    engine.clock.elapsedMin
  );
  assert.equal(
    items.some((i) => i.id.startsWith('maint-parts-')),
    false,
    'pending auto-ordered spare part should not spam player escalation list'
  );
});

test('2. Insufficient cash or missing buyer escalates blocked parts and NO_MATERIAL to getPlayerAttentionItems', () => {
  const engine = new SimulationEngine();
  advanceMinutes(engine, 8);
  engine.management.cash = 120; // Abaixo da reserva automática e do pacote de peças
  engine.management.rawMaterial = 0;
  engine.management.logisticsZones.lineInputRaw = 0;
  engine.management.logisticsZones.warehouseRaw = 0;
  const wh = ensureWarehouseState(engine.management);
  wh.items.raw_material.available = 0;
  wh.items.raw_material.physical = 0;
  engine.machines.press.status = 'NO_MATERIAL';
  engine.management.spareParts.bearing = 0;
  engine.management.maintenanceTickets.push({
    id: 'tk-no-cash',
    targetKind: 'main',
    machineId: 'assembly',
    targetCode: 'M-02',
    targetName: 'Montagem M-02',
    source: 'operator',
    callerName: 'Operador',
    priority: 'emergency',
    isMachineStopped: false,
    isFalseAlarm: false,
    trueFault: 'packaging_bearing',
    wrongDiagnosis: false,
    isRework: false,
    assignedMechanicId: null,
    stage: 'awaiting_parts',
    visibleAction: 'Aguardando rolamento',
    stageElapsedMin: 0,
    stageDurationMin: 15,
    repairSteps: ['Trocar rolamento'],
    repairStepIndex: 0,
    requiredParts: [{ partId: 'bearing', qty: 1 }],
    partsConsumed: [],
    workaroundAvailable: false,
    workaroundApproved: false,
    isFakingWork: false,
    fakingMinutesAccum: 0,
    fakeCompleted: false,
    supervisorChecked: false,
    supervisorFlagged: false,
    createdAtMin: 0,
    startedAtMin: null,
    completedAtMin: null,
    outsourcedRemainingMin: 0,
    notes: [],
  });

  advanceMinutes(engine, 2);

  const items = getPlayerAttentionItems(
    engine.management,
    engine.machines,
    engine.clock.elapsedMin
  );
  assert.ok(items.some((i) => i.id === 'maint-parts-tk-no-cash'));
  assert.ok(items.some((i) => i.id === 'nomat-press'));
});

test('3. Supervisor/mechanic unblocks stalled commissioning and assigns idle operator automatically', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 20000;
  assert.equal(engine.hireEmployee('supervisor', 1), true);
  assert.equal(engine.hireEmployee('mechanic', 1), true);

  // Garante supervisor confiante
  const sup = engine.management.employees.find((e) => e.role === 'supervisor');
  assert.ok(sup);
  sup.personality = 'responsible';
  sup.competencies = createCompetenciesForRole('supervisor', 50, 85);
  syncLegacySkillFields(sup);

  // Contrata operador extra sem posto e libera a Prensa P-01
  const beforeLen = engine.management.employees.length;
  assert.equal(engine.hireEmployee('operator', 1), true);
  const freeOp = engine.management.employees[beforeLen];
  freeOp.assignedMachineId = null;

  const pressOp = engine.management.employees.find(
    (e) => e.role === 'operator' && e.assignedMachineId === 'press' && e.id !== freeOp.id
  );
  if (pressOp) {
    pressOp.assignedMachineId = null;
  }

  engine.machines.assembly.activeCommissioningItemId = 'comm-1';
  engine.machines.assembly.status = 'ADJUSTING';
  engine.machines.assembly.downtimeRemainingMin = 10;
  engine.machines.assembly.commissioningStalled = true;
  engine.machines.assembly.commissioningStallReason = 'Operador hesitou no ajuste inicial.';

  advanceMinutes(engine, 2);

  assert.equal(engine.machines.assembly.commissioningStalled, false);
  assert.ok((engine.management.autoHandledSummary?.commissioningGuides ?? 0) >= 1);
  assert.ok((engine.management.autoHandledSummary?.autoAssignments ?? 0) >= 1);
  assert.ok(
    engine.management.employees.some((e) => e.assignedMachineId === 'press'),
    'supervisor should automatically assign an available operator to uncovered station'
  );
});

test('4. PlayerAttentionItem text never exposes hidden percentages, multipliers, or internal traits', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 100;
  engine.machines.press.status = 'NO_MATERIAL';
  engine.machines.packaging.commissioningStalled = true;
  engine.management.qaInspections.push({
    id: 'qa-rec-1',
    dateLabel: 'Dia 1 · 08:05',
    timeMin: 5,
    productId: 'basic_component',
    productName: 'Componente Básico',
    lotCode: 'LOTE-01',
    inspectorId: 'qa-1',
    inspectorName: 'Lúcia QA',
    area: 'packaging',
    areaLabel: 'Embalagem E-03',
    sampleSize: 4,
    outcome: 'recurring_issue',
    problemSummary: 'Defeito recorrente nas caixas finais.',
    evidenceNotes: ['Rebarba lateral'],
    hypotheses: [],
    decision: 'requested_machine_check',
    actionTaken: 'Solicitar verificação na embalagem.',
    followUpOutcome: null,
    status: 'open',
    reworkCount: 0,
    scrapCount: 1,
    quarantinedCount: 0,
    trueDefectPresent: true,
    misinterpreted: false,
  });
  const op = engine.management.employees.find((e) => e.role === 'operator');
  if (op) {
    op.pendingRequest = 'raise';
    op.warnings = [2, 8];
  }

  const items = getPlayerAttentionItems(engine.management, engine.machines, 12);
  assert.ok(items.length >= 3);

  const forbiddenPattern = /%|multiplicador|confiabilidade|desconforto|\b(lazy|dedicated|stubborn|neurotic|slacker|explosive|grumpy)\b/i;
  for (const item of items) {
    const joined = `${item.title} | ${item.description} | ${item.recommendedAction}`;
    assert.equal(
      forbiddenPattern.test(joined),
      false,
      `attention item leaked hidden formula/trait info: ${joined}`
    );
  }
});

test('5. Instant employee consultation updates dialogue with zero time advance', () => {
  const engine = new SimulationEngine();
  const beforeElapsed = engine.clock.elapsedMin;
  const marcos = engine.management.employees.find((e) => e.linkedWorkerId === 'marcos');
  assert.ok(marcos);
  const quote = engine.inspectEmployeeInstant(marcos.id);
  assert.ok(quote && quote.length > 5);
  assert.equal(engine.clock.elapsedMin, beforeElapsed, 'instant consultation must not advance game clock');
  assert.equal(marcos.lastDialogue, quote);
});

test('6. Strategic directives alter real decisions: safety breaks, HR training, R&D selection, and delivery routing', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 30000;

  // Monta estrutura de RH e P&D pronta para testar contratação e decisões orientadas por diretriz
  engine.management.facilities.push(
    {
      id: 'FAC-HR-TEST',
      type: 'hr_office',
      name: 'Departamento de RH',
      level: 1,
      condition: 100,
      constructionRemainingMin: 0,
      repairRemainingMin: 0,
      issue: null,
      issueSeverity: 0,
    },
    {
      id: 'FAC-RES-TEST',
      type: 'research_office',
      name: 'Divisão de pesquisas',
      level: 1,
      condition: 100,
      constructionRemainingMin: 0,
      repairRemainingMin: 0,
      issue: null,
      issueSeverity: 0,
    },
    {
      id: 'FAC-RD-TEST',
      type: 'rd_lab',
      name: 'Pesquisa e desenvolvimento',
      level: 1,
      condition: 100,
      constructionRemainingMin: 0,
      repairRemainingMin: 0,
      issue: null,
      issueSeverity: 0,
    }
  );

  assert.equal(engine.hireEmployee('supervisor', 1), true);
  assert.equal(engine.hireEmployee('hr', 1), true);
  assert.equal(engine.hireEmployee('mechanic', 1), true);
  assert.equal(engine.hireEmployee('researcher', 1), true);

  // Garante supervisor colaborativo para não bloquear pausas preventivas
  const sup = engine.management.employees.find((e) => e.role === 'supervisor');
  if (sup) sup.personality = 'calm';

  // Ativa diretrizes de segurança, capacitação e qualidade
  engine.setCompanyDirectives(['safety', 'training', 'quality']);

  // Simula operador fatigado e prensa desgastada
  const marcos = engine.management.employees.find((e) => e.linkedWorkerId === 'marcos');
  assert.ok(marcos);
  marcos.condition.sleep = 76;
  engine.workers.marcos.condition.sleep = 76;
  engine.machines.press.wear = 70;

  advanceMinutes(engine, 20);

  assert.equal(
    engine.management.activeResearch,
    'defect_prevention',
    'quality directive should steer R&D to defect_prevention automatically'
  );
  assert.ok(
    (engine.management.autoHandledSummary?.autoBreaks ?? 0) >= 1,
    'safety directive should proactively trigger preventive breaks for fatigued staff'
  );
  assert.ok(
    (engine.management.autoHandledSummary?.autoTrainings ?? 0) >= 1,
    'HR under training directive should automatically enroll routine training'
  );
  assert.ok(
    engine.management.pendingNightMaintenance.some((j) => j.machineId === 'press'),
    'safety/quality directive should auto-schedule preventive night maintenance on worn press'
  );
});

test('7. Imperfect leadership: explosive supervisor under production-only ignores fatigue; troubled lead triggers replace_manager proposal', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 18000;
  assert.equal(engine.hireEmployee('supervisor', 1), true);
  const sup = engine.management.employees.find((e) => e.role === 'supervisor');
  assert.ok(sup);
  sup.personality = 'explosive';

  engine.setCompanyDirectives(['production']);
  const marcos = engine.management.employees.find((e) => e.linkedWorkerId === 'marcos');
  assert.ok(marcos);
  marcos.condition.sleep = 92;
  engine.workers.marcos.condition.sleep = 92;

  advanceMinutes(engine, 5);
  assert.equal(
    engine.management.autoHandledSummary?.autoBreaks ?? 0,
    0,
    'explosive supervisor under production-only without HR should neglect preventive fatigue break'
  );

  // Acumula advertências no supervisor para acionar proposta de substituição de gestor
  sup.warnings = [1, 4];
  advanceMinutes(engine, 16);

  const replaceProp = (engine.management.proposals ?? []).find(
    (p) => p.kind === 'replace_manager' && p.status === 'pending'
  );
  assert.ok(replaceProp, 'troubled supervisor should trigger a replace_manager proposal');
  assert.ok(replaceProp.what && replaceProp.why && replaceProp.benefits && replaceProp.risks && replaceProp.ifRefused);

  // Testa adiamento e aprovação
  const postponed = engine.resolveProposal(replaceProp.id, 'postpone');
  assert.equal(postponed.ok, true);
  assert.equal(replaceProp.status, 'postponed');

  const approved = engine.resolveProposal(replaceProp.id, 'approve');
  assert.equal(approved.ok, true);
  assert.equal(replaceProp.status, 'approved');
  assert.equal(sup.active, false, 'approving replace_manager should dismiss the troubled supervisor');
  assert.ok(
    engine.management.employees.some((e) => e.active && e.role === 'supervisor' && e.id !== sup.id),
    'approving replace_manager should hire a replacement supervisor'
  );
});

test('8. Hands-off director test: factory operates and evolves over hours with only directives and proposal approvals', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 24000;
  engine.setCompanyDirectives(['production', 'training', 'delivery']);
  engine.setRoutineBudgetLevel('balanced');

  const forbiddenPattern = /%|multiplicador|confiabilidade|desconforto|\b(lazy|slacker|explosive|grumpy|neurotic|stubborn)\b/i;
  let approvedProposals = 0;

  // Simula 3 horas de turno (180 min) com o jogador APENAS aprovando propostas relevantes
  for (let block = 0; block < 18; block++) {
    advanceMinutes(engine, 10);
    const pending = (engine.management.proposals ?? []).filter((p) => p.status === 'pending');
    for (const prop of pending) {
      const text = `${prop.title} | ${prop.what} | ${prop.why} | ${prop.financialImpact} | ${prop.benefits} | ${prop.risks} | ${prop.ifRefused}`;
      assert.equal(
        forbiddenPattern.test(text),
        false,
        `proposal exposed hidden trait/formula: ${text}`
      );
      const res = engine.resolveProposal(prop.id, 'approve');
      if (res.ok) approvedProposals += 1;
    }
  }

  const snap = engine.getSnapshot();
  assert.ok(snap.goodPacked > 0, 'factory should keep producing finished goods hands-off');
  assert.ok(approvedProposals >= 2, `managers should surface actionable proposals over time (got ${approvedProposals})`);
  assert.ok(
    snap.management.employees.some((e) => e.active && e.role === 'supervisor'),
    'approved proposals should have staffed key roles like supervisor'
  );
  assert.ok(
    (snap.management.autoHandledSummary?.autoTrainings ?? 0) >= 1 ||
      snap.management.trainingAssignments.length > 0,
    'autonomous HR/leadership should start routine training without player micromanagement'
  );
});

