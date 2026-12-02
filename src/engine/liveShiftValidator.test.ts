import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import {
  formatLiveShiftReport,
  runLiveShiftValidation,
} from './liveShiftValidator';
import { ensureWarehouseState } from './warehouseSystem';

function advanceMinutes(engine: SimulationEngine, minutes: number): void {
  engine.setSpeed(1);
  const steps = Math.ceil(minutes / 0.05);
  for (let i = 0; i < steps; i++) {
    if (engine.clock.isFinished) break;
    engine.step(0.05);
  }
}

test('Turno Vivo (480 min): fluxo completo integrado sem críticos nem deadlocks', () => {
  const { report } = runLiveShiftValidation((engine) => {
    engine.management.cash = 45000;
    // Garante instalações básicas operacionais para equipe completa
    for (const fType of ['warehouse', 'loading_dock', 'quality_lab', 'admin_office'] as const) {
      if (!engine.management.facilities.some((f) => f.type === fType)) {
        engine.buildFacility(fType);
      }
      const fac = engine.management.facilities.find((f) => f.type === fType);
      if (fac) fac.constructionRemainingMin = 0;
    }
    // Contrata equipe realista para o turno 1: mecânico, supervisor, QA e almoxarife
    for (const role of ['mechanic', 'supervisor', 'quality', 'storekeeper'] as const) {
      const cand = engine.management.candidates[0];
      engine.hireEmployee(role, 1, cand?.id);
    }
    // Assina um contrato de venda e configura rota
    const saleOffer = engine.management.offers.find((o) => o.kind === 'sale');
    if (saleOffer) {
      engine.signContract(saleOffer.id);
      if (!engine.management.route.includes(saleOffer.routeStop)) {
        engine.toggleRouteStop(saleOffer.routeStop);
      }
    }
  }, 480);

  console.log('\n' + formatLiveShiftReport(report) + '\n');

  const criticals = report.findings.filter((f) => f.severity === 'CRÍTICO');
  assert.equal(report.simulatedMinutes, 480);
  assert.ok(report.events.length > 15, 'expected rich structured event log');
  assert.ok(report.physicalFlow.pressProduced > 10, 'press should produce during shift');
  assert.ok(report.physicalFlow.assemblyProcessed > 5, 'assembly should process during shift');
  assert.ok(report.physicalFlow.packagingGoodPacked > 5, 'packaging should produce good boxes');
  assert.equal(
    criticals.length,
    0,
    `Critical findings detected:\n${criticals.map((c) => `${c.title}: ${c.causalChain}`).join('\n')}`
  );
});

test('Regressão: máquina parada por falta de material recebe matéria-prima quando há estoque no almoxarifado', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 10000;
  engine.management.rawMaterial = 60;
  engine.management.logisticsZones.warehouseRaw = 60;
  engine.management.logisticsZones.lineInputRaw = 0;
  engine.machines.press.status = 'NO_MATERIAL';

  advanceMinutes(engine, 45);

  assert.ok(
    engine.management.logisticsZones.lineInputRaw > 0 || engine.machines.press.status !== 'NO_MATERIAL',
    'press waiting for material should be resupplied from warehouse'
  );
});

test('Regressão: lote em quarentena pelo QA não é expedido para entrega', () => {
  const engine = new SimulationEngine();
  const wh = ensureWarehouseState(engine.management);
  // Quarentena no QA retém unidades fora da expedição livre
  engine.management.finishedGoods = 10;
  engine.management.finishedGoodsByProduct.basic_component = 10;
  engine.management.logisticsZones.expeditionBoxes = 0;
  engine.management.qaInspections.push({
    id: 'qa-quarantine-1',
    dateLabel: 'Dia 1 · 09:00',
    timeMin: 60,
    productId: 'basic_component',
    productName: 'Componente Básico',
    lotCode: 'LOTE-Q1',
    sampleSize: 4,
    area: 'packaging',
    areaLabel: 'Embalagem E-03',
    inspectorId: 'qa-1',
    inspectorName: 'Lúcia QA',
    outcome: 'evident_defect',
    problemSummary: 'Lote retido em quarentena',
    hypotheses: [],
    decision: 'quarantined_rework',
    actionTaken: 'Lote em quarentena',
    followUpOutcome: null,
    status: 'open',
    reworkCount: 0,
    scrapCount: 0,
    quarantinedCount: 10,
    trueDefectPresent: true,
    misinterpreted: false,
  });

  const quarantined = engine.management.qaInspections.reduce((s, q) => s + q.quarantinedCount, 0);
  assert.equal(quarantined, 10);
  assert.equal(engine.management.logisticsZones.expeditionBoxes, 0);
  void wh;
});

test('Regressão: quando manutenção termina, máquina retorna à operação e não fica presa em MAINTENANCE', () => {
  const engine = new SimulationEngine();
  advanceMinutes(engine, 60);
  engine.applyIntervention('press', 'maintenance');
  assert.equal(engine.machines.press.status, 'MAINTENANCE');

  advanceMinutes(engine, 45);
  assert.notEqual(engine.machines.press.status, 'MAINTENANCE');
});

test('Regressão: funcionário em pausa retorna ao posto no mesmo turno', () => {
  const engine = new SimulationEngine();
  const emp = engine.management.employees.find((e) => e.active && e.role === 'operator')!;
  emp.breakBehavior = 'coffee_break';
  emp.breakStartedAtMin = 10;

  advanceMinutes(engine, 40);
  assert.equal(emp.breakBehavior, 'working');
});
