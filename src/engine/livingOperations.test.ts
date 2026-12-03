import assert from 'node:assert/strict';
import test from 'node:test';
import { ENVIRONMENT_ORDER, ENVIRONMENT_PORTALS } from '../canvas/environments';
import { getPlayerAttentionItems } from './automationHierarchy';
import { getShiftRoutinePhase } from './clock';
import { getSparePartDefinition, getSpecialToolDefinition } from './maintenanceSystem';
import { SimulationEngine } from './simulation';
import { evaluateManagerProposal } from './strategicDirectives';
import { evolveConditionStep, generateSpontaneousBubble } from './workers';

test('1. getShiftRoutinePhase tracks start, production, staggered breaks, handover, and closing', () => {
  assert.equal(getShiftRoutinePhase(4, 1, 2).id, 'shift_start');
  assert.equal(getShiftRoutinePhase(60, 1, 2).id, 'production');
  assert.equal(getShiftRoutinePhase(215, 1, 2).id, 'break_rotation');
  assert.equal(getShiftRoutinePhase(470, 1, 2).id, 'shift_handover');
  assert.equal(getShiftRoutinePhase(470, 1, 1).id, 'closing');
});

test('2. getPlayerAttentionItems groups related line, QA, and HR occurrences instead of spamming', () => {
  const engine = new SimulationEngine();
  engine.management.supervisorAdvisories.push(
    {
      id: 'adv-m2-1',
      timeMin: 20,
      timeLabel: '08:20',
      supervisorId: 'SUP-1',
      supervisorName: 'Carlos',
      category: 'machine',
      severity: 'urgent',
      message: 'Falha voltou na Montagem M-02 após ajuste.',
      recommendedAction: 'Manutenção está verificando.',
      targetMachineId: 'assembly',
      canDelegateToSupervisor: false,
      status: 'open',
    },
    {
      id: 'adv-m2-2',
      timeMin: 25,
      timeLabel: '08:25',
      supervisorId: 'SUP-1',
      supervisorName: 'Carlos',
      category: 'quality',
      severity: 'urgent',
      message: 'Desvios recorrentes na M-02.',
      recommendedAction: 'Aguardar diagnóstico.',
      targetMachineId: 'assembly',
      canDelegateToSupervisor: false,
      status: 'open',
    }
  );
  engine.management.qaInspections.push(
    {
      id: 'qa-m2-a',
      dateLabel: 'Dia 1 · 09:00',
      timeMin: 60,
      productId: 'basic_component',
      productName: 'Componente Básico',
      lotCode: 'LOTE-M2',
      inspectorId: 'QA-1',
      inspectorName: 'Lúcia',
      area: 'assembly',
      areaLabel: 'Montagem M-02',
      sampleSize: 4,
      outcome: 'recurring_issue',
      problemSummary: 'Encaixe solto em sequência.',
      evidenceNotes: [],
      hypotheses: [],
      decision: 'requested_machine_check',
      actionTaken: 'Solicitou inspeção.',
      followUpOutcome: null,
      status: 'open',
      reworkCount: 0,
      scrapCount: 1,
      quarantinedCount: 1,
      trueDefectPresent: true,
      misinterpreted: false,
    },
    {
      id: 'qa-wh-1',
      dateLabel: 'Dia 1 · 09:10',
      timeMin: 70,
      productId: 'basic_component',
      productName: 'Componente Básico',
      lotCode: 'LOTE-WH1',
      inspectorId: 'QA-1',
      inspectorName: 'Lúcia',
      area: 'general_warehouse',
      areaLabel: 'Almoxarifado',
      sampleSize: 3,
      outcome: 'recurring_issue',
      problemSummary: 'Caixas amassadas.',
      evidenceNotes: [],
      hypotheses: [],
      decision: 'quarantined_rework',
      actionTaken: 'Retido lote.',
      followUpOutcome: null,
      status: 'open',
      reworkCount: 0,
      scrapCount: 0,
      quarantinedCount: 2,
      trueDefectPresent: true,
      misinterpreted: false,
    },
    {
      id: 'qa-pack-1',
      dateLabel: 'Dia 1 · 09:15',
      timeMin: 75,
      productId: 'basic_component',
      productName: 'Componente Básico',
      lotCode: 'LOTE-PK1',
      inspectorId: 'QA-1',
      inspectorName: 'Lúcia',
      area: 'packaging',
      areaLabel: 'Embalagem E-03',
      sampleSize: 3,
      outcome: 'recurring_issue',
      problemSummary: 'Selagem desigual.',
      evidenceNotes: [],
      hypotheses: [],
      decision: 'quarantined_rework',
      actionTaken: 'Retrabalho.',
      followUpOutcome: null,
      status: 'open',
      reworkCount: 0,
      scrapCount: 0,
      quarantinedCount: 1,
      trueDefectPresent: true,
      misinterpreted: false,
    }
  );
  // Duas pendências de RH em pessoas diferentes devem virar 1 item agrupado
  engine.management.employees[0].pendingRequest = 'raise';
  engine.management.employees[1].warnings = [10, 20];

  const items = getPlayerAttentionItems(engine.management, engine.machines, 80);
  const line2Group = items.find((i) => i.id === 'line-group-assembly');
  assert.ok(line2Group, 'should group recurring advisories + QA on Linha 2 into 1 item');
  assert.ok(line2Group.title.includes('Linha 2'));

  assert.ok(items.some((i) => i.id === 'qa-grouped'), 'multiple open QA issues outside grouped machine should collapse to qa-grouped');
  assert.ok(items.some((i) => i.id === 'hr-people-grouped'), 'multiple HR pending items should collapse to hr-people-grouped');
});

test('3. generateSpontaneousBubble reflects real operational rumors when truck delays or expansion load exist', () => {
  const engine = new SimulationEngine();
  engine.management.logisticsZones.expeditionBoxes = 18;
  engine.management.expansionLevel = 1;
  engine.management.directives = ['production'];
  engine.machines.press.wear = 55;

  const emp = engine.management.employees[0];
  emp.personality = 'calm';
  const texts = new Set<string>();
  for (let t = 15; t < 60; t += 1) {
    const b = generateSpontaneousBubble({
      employee: emp,
      allEmployees: engine.management.employees,
      machines: engine.machines,
      incident: engine.incident,
      issues: engine.factoryIssues,
      absNowMin: t,
      management: engine.management,
      elapsedMin: t,
    });
    if (b) texts.add(b.text);
  }
  const combined = [...texts].join(' | ');
  assert.ok(
    combined.includes('expedição') ||
      combined.includes('logística') ||
      combined.includes('manutenção') ||
      combined.includes('fábrica maior'),
    `expected organic operational rumors in speech bubbles, got: ${combined}`
  );
});

test('4. Cost directive increases workload stress compared to balanced operation', () => {
  const engineA = new SimulationEngine();
  const engineB = new SimulationEngine();
  const condA = { ...engineA.workers.marcos.condition };
  const condB = { ...engineB.workers.marcos.condition };

  for (let i = 0; i < 40; i++) {
    evolveConditionStep(condA, {
      dt: 1,
      behavior: 'working',
      pressured: false,
      onDayOff: false,
      facilities: engineA.management.facilities,
      cleanersOnDuty: 0,
      comfortRelief: 0,
      workerMorale: 60,
      shift: 1,
      overtimeActive: false,
      machineFault: false,
      personality: 'calm',
      costFocus: false,
    });
    evolveConditionStep(condB, {
      dt: 1,
      behavior: 'working',
      pressured: false,
      onDayOff: false,
      facilities: engineB.management.facilities,
      cleanersOnDuty: 0,
      comfortRelief: 0,
      workerMorale: 60,
      shift: 1,
      overtimeActive: false,
      machineFault: false,
      personality: 'calm',
      costFocus: true,
    });
  }

  assert.ok(condB.stress > condA.stress, 'cost focus should raise worker stress over time');
  assert.ok(condB.discomfort > condA.discomfort, 'cost focus should raise worker discomfort over time');
});

test('5. Blocked awaiting_qualification ticket proposes special_tool purchase and approval resumes ticket', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 10000;
  engine.hireEmployee('mechanic', 1);
  const mech = engine.management.employees.find((e) => e.role === 'mechanic')!;
  const toolDef = getSpecialToolDefinition('vibration_analyzer');

  engine.management.maintenanceTickets.push({
    id: 'tk-tool-prop',
    targetKind: 'main',
    machineId: 'packaging',
    targetCode: 'E-03',
    targetName: 'Empacotadora E-03',
    source: 'operator',
    callerName: 'Tiago',
    priority: 'corrective',
    isMachineStopped: true,
    isFalseAlarm: false,
    trueFault: 'packaging_bearing',
    wrongDiagnosis: false,
    isRework: false,
    assignedMechanicId: mech.id,
    stage: 'awaiting_qualification',
    visibleAction: 'Requer Analisador de vibração portátil',
    stageElapsedMin: 0,
    stageDurationMin: 12,
    repairSteps: ['Trocar rolamento'],
    repairStepIndex: 0,
    requiredParts: [{ partId: 'bearing', qty: 1 }],
    partsConsumed: [],
    requiredToolId: 'vibration_analyzer',
    workaroundAvailable: false,
    workaroundApproved: false,
    isFakingWork: false,
    fakingMinutesAccum: 0,
    fakeCompleted: false,
    supervisorChecked: false,
    supervisorFlagged: false,
    createdAtMin: 10,
    startedAtMin: 11,
    completedAtMin: null,
    outsourcedRemainingMin: 0,
    notes: [],
  });

  const prop = evaluateManagerProposal(engine.management, engine.machines, 20, 20);
  assert.ok(prop && prop.kind === 'special_tool', 'should propose special_tool when ticket awaits tool');
  (engine.management.proposals ??= []).push(prop);
  const cashBefore = engine.management.cash;
  const res = engine.resolveProposal(prop.id, 'approve');
  assert.equal(res.ok, true);
  assert.equal(engine.management.ownedSpecialTools.includes('vibration_analyzer'), true);
  assert.equal(engine.management.cash, cashBefore - toolDef.cost);
  assert.equal(engine.management.maintenanceTickets[0].stage, 'fetching_parts');
});

test('6. Spare part purchase charges full pack cost and outsourcing reflects complexity cost', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 5000;
  const belt = getSparePartDefinition('belt');
  const cashBefore = engine.management.cash;
  assert.equal(engine.buySparePart('belt'), true);
  assert.equal(engine.management.cash, cashBefore - belt.unitCost * belt.packQty);

  engine.management.maintenanceTickets.push({
    id: 'tk-out-complex',
    targetKind: 'main',
    machineId: 'press',
    targetCode: 'P-01',
    targetName: 'Prensa P-01',
    source: 'operator',
    callerName: 'Marcos',
    priority: 'emergency',
    isMachineStopped: true,
    isFalseAlarm: false,
    trueFault: 'press_misalignment',
    wrongDiagnosis: false,
    isRework: false,
    assignedMechanicId: null,
    stage: 'awaiting_qualification',
    visibleAction: 'Requer scanner',
    stageElapsedMin: 0,
    stageDurationMin: 15,
    repairSteps: ['Alinhar'],
    repairStepIndex: 0,
    requiredParts: [],
    partsConsumed: [],
    requiredToolId: 'cnc_diagnostic_scanner',
    workaroundAvailable: false,
    workaroundApproved: false,
    isFakingWork: false,
    fakingMinutesAccum: 0,
    fakeCompleted: false,
    supervisorChecked: false,
    supervisorFlagged: false,
    createdAtMin: 5,
    startedAtMin: null,
    completedAtMin: null,
    outsourcedRemainingMin: 0,
    notes: [],
  });
  const beforeOut = engine.management.cash;
  assert.equal(engine.dispatchOutsourcedMaintenance('tk-out-complex'), true);
  assert.equal(engine.management.cash, beforeOut - 1150);
});

test('7. Physical workshop environment is registered with bidirectional portals', () => {
  assert.equal(ENVIRONMENT_ORDER.includes('workshop'), true);
  assert.equal(
    ENVIRONMENT_PORTALS.some((p) => p.sourceEnv === 'factory' && p.targetEnv === 'workshop'),
    true
  );
  assert.equal(
    ENVIRONMENT_PORTALS.some((p) => p.sourceEnv === 'workshop' && p.targetEnv === 'factory'),
    true
  );
});

