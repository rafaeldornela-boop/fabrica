import assert from 'node:assert/strict';
import test from 'node:test';
import { getPlayerAttentionItems } from './automationHierarchy';
import { getShiftRoutinePhase } from './clock';
import { SimulationEngine } from './simulation';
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
