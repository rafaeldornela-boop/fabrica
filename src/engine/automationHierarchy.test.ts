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
    machineId: 'press',
    targetCode: 'P-01',
    targetName: 'Prensa P-01',
    faultKind: 'belt_slip',
    source: 'operator',
    callerName: 'Operador',
    callerCredibility: 0.9,
    priority: 'urgent',
    stage: 'awaiting_parts',
    createdAtMin: 0,
    assignedMechanicId: null,
    assignedMechanicName: null,
    travelRemainingMin: 0,
    diagnosisRemainingMin: 0,
    repairRemainingMin: 0,
    estimatedTotalMin: 12,
    requiredParts: [{ partId: 'belt', qty: 1 }],
    requiredSkillMin: 30,
    requiredTool: null,
    isFalseAlarm: false,
    workaroundApplied: false,
    outsourced: false,
    needsSupervisorVerification: false,
    visibleSymptom: 'Deslizamento de correia',
    visibleAction: 'Aguardando correia',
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
    machineId: 'assembly',
    targetCode: 'M-02',
    targetName: 'Montagem M-02',
    faultKind: 'bearing_knock',
    source: 'operator',
    callerName: 'Operador',
    callerCredibility: 0.9,
    priority: 'urgent',
    stage: 'awaiting_parts',
    createdAtMin: 0,
    assignedMechanicId: null,
    assignedMechanicName: null,
    travelRemainingMin: 0,
    diagnosisRemainingMin: 0,
    repairRemainingMin: 0,
    estimatedTotalMin: 15,
    requiredParts: [{ partId: 'bearing', qty: 1 }],
    requiredSkillMin: 35,
    requiredTool: null,
    isFalseAlarm: false,
    workaroundApplied: false,
    outsourced: false,
    needsSupervisorVerification: false,
    visibleSymptom: 'Ruído no rolamento',
    visibleAction: 'Aguardando rolamento',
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
    timeMin: 5,
    inspectorId: 'qa-1',
    inspectorName: 'Lúcia QA',
    area: 'packaging',
    areaLabel: 'Embalagem E-03',
    sampleSize: 4,
    outcome: 'recurring_issue',
    probableCause: 'machine',
    actualCause: 'machine',
    confidence: 0.78,
    falseAlarm: false,
    correctInterpretation: true,
    problemSummary: 'Defeito recorrente nas caixas finais.',
    evidence: ['Rebarba lateral'],
    recommendedAction: 'Solicitar verificação na embalagem.',
    status: 'open',
  });
  const op = engine.management.employees.find((e) => e.role === 'operator');
  if (op) {
    op.pendingRequest = 'raise';
    op.warnings = ['Atrito 1', 'Atrito 2'];
  }

  const items = getPlayerAttentionItems(engine.management, engine.machines, 12);
  assert.ok(items.length >= 3);

  const forbiddenPattern = /%|multiplicador|confiabilidade|desconforto|\b(lazy|dedicated|stubborn|neurotic)\b/i;
  for (const item of items) {
    const joined = `${item.title} | ${item.description} | ${item.recommendedAction}`;
    assert.equal(
      forbiddenPattern.test(joined),
      false,
      `attention item leaked hidden formula/trait info: ${joined}`
    );
  }
});
