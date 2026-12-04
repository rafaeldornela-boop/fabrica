import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import { SHIFT_DURATION_MIN } from './clock';
import {
  canPlaceMachineInHall,
  getAllModularHalls,
  getCampusWidth,
  getHallOccupancyStats,
  getOperationalHalls,
} from './factoryLayout';
import {
  MACHINE_MODEL_CATALOG,
  MACHINE_UPGRADE_CATALOG,
  OPERATIONAL_RESEARCH_PROJECTS,
} from './equipmentCatalog';
import { FACILITY_DEFINITIONS, TRAINING_COURSES } from './factoryManagement';
import {
  formatCallerCredibilityNote,
  SPARE_PARTS_CATALOG,
  SPECIAL_TOOLS_CATALOG,
} from './maintenanceSystem';
import { generateSpontaneousBubble } from './workers';
import { buildFindingSnapshot } from './investigationSystem';

function advanceGameMinutes(engine: SimulationEngine, targetMinutes: number): void {
  engine.setSpeed(1);
  // 1x = 1 game min per 1 real sec; step in 0.05s increments (safe clamped dt)
  const steps = Math.ceil(targetMinutes / 0.05);
  for (let i = 0; i < steps; i++) {
    engine.step(0.05);
  }
}

test('clock advances continuously with delta time, clamps huge dt, and finishes at 480 min', () => {
  const engine = new SimulationEngine();
  assert.equal(engine.clock.elapsedMin, 0);

  // Huge frame hiccup (2 seconds) must be clamped to 0.05s at 1x -> 0.05 game min
  engine.step(2.0);
  assert.ok(
    Math.abs(engine.clock.elapsedMin - 0.05) < 1e-6,
    `expected 0.05 min, got ${engine.clock.elapsedMin}`
  );

  // Speed 3x triples progression per real second
  engine.setSpeed(3);
  engine.step(0.05);
  assert.ok(Math.abs(engine.clock.elapsedMin - 0.2) < 1e-6);

  // Advance to end of shift
  for (let i = 0; i < 4000; i++) {
    engine.step(0.05);
  }
  assert.equal(engine.clock.elapsedMin, SHIFT_DURATION_MIN);
  assert.equal(engine.clock.isFinished, true);
});

test('investigating takes real simulation time while the factory continues operating', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 45); // 08:45 — misalignment just started
  const beforeProcessed = engine.machines.press.totalProcessed;
  const startTime = engine.clock.elapsedMin;

  engine.startInvestigation('press', 'history'); // takes 5 game min
  assert.ok(engine.activeInvestigation !== null);

  // Halfway through (2.5 min): finding is NOT ready yet, clock advanced
  advanceGameMinutes(engine, 2.5);
  assert.ok(engine.activeInvestigation !== null);
  assert.equal(engine.findings.press?.history, undefined);
  assert.ok(engine.clock.elapsedMin > startTime + 2.4);

  // Complete the remaining time (3 min)
  advanceGameMinutes(engine, 3.0);
  assert.equal(engine.activeInvestigation, null);
  const historyFinding = engine.getSnapshot().findings.press?.history;
  assert.ok(historyFinding !== undefined);
  assert.ok(
    historyFinding.details.some((d) => d.includes('Calço provisório')),
    'history should include the provisional shim clue'
  );
  // Press kept working during the investigation!
  assert.ok(engine.machines.press.totalProcessed > beforeProcessed);
});

test('ignoring the press misalignment causes progressive defects and missed order deadlines', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 480);

  const report = engine.getShiftReport();
  assert.equal(engine.clock.isFinished, true);
  assert.ok(engine.incident.misalignment > 80);
  assert.ok(report.scrappedAtAssembly > 5, 'assembly should scrap bent plates');
  assert.ok(report.defectiveBoxes > 5, 'defective boxes should slip to packaging');
  assert.equal(
    report.orders.every((o) => o.onTime),
    false,
    'ignoring the misalignment should miss order deadlines'
  );
  assert.ok(
    report.missedIssues.some((i) => i.id === 'root-press'),
    'report should flag missed root cause on P-01'
  );
});

test('early full maintenance on Press P-01 fixes root cause and meets both order deadlines', () => {
  const engine = new SimulationEngine();
  // Investigate around 09:40 (100 min) and schedule full maintenance at 10:00 (120 min)
  advanceGameMinutes(engine, 100);
  engine.startInvestigation('press', 'observe');
  advanceGameMinutes(engine, 7);
  engine.startInvestigation('press', 'inspect');
  advanceGameMinutes(engine, 9);

  engine.applyIntervention('press', 'maintenance');
  assert.equal(engine.machines.press.status, 'MAINTENANCE');

  // After 35 min downtime, press resumes fixed
  advanceGameMinutes(engine, 36);
  assert.equal(engine.machines.press.status, 'RUNNING');
  assert.equal(engine.incident.rootCauseFixed, true);
  assert.equal(engine.incident.misalignment, 0);

  // Finish the shift
  advanceGameMinutes(engine, 340);
  const report = engine.getShiftReport();
  assert.equal(report.orders[0].onTime, true, 'Order #104 should be on time');
  assert.equal(report.orders[1].onTime, true, 'Order #105 should be on time');
  assert.ok(
    report.identifiedIssues.some((i) => i.id === 'root-press' && i.status === 'identified')
  );
});

test('quick adjustment relieves misalignment temporarily (~80 min) before it degrades again', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 130); // misalignment ~34
  const beforeQuick = engine.incident.misalignment;
  assert.ok(beforeQuick > 30);

  engine.applyIntervention('press', 'quick_adjust');
  assert.equal(engine.machines.press.status, 'ADJUSTING');
  advanceGameMinutes(engine, 13);
  assert.equal(engine.machines.press.status, 'RUNNING');
  assert.ok(
    engine.incident.misalignment < beforeQuick * 0.4,
    'quick adjust should drop misalignment sharply'
  );
  assert.equal(engine.incident.rootCauseFixed, false);

  // 140 min later, misalignment has climbed back up after hold expires
  advanceGameMinutes(engine, 140);
  assert.ok(
    engine.incident.misalignment > 25,
    'misalignment should return after temporary adjustment wears off'
  );
});

test('misdiagnosing and stopping Montagem M-02 does not fix Press P-01', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 150);
  engine.applyIntervention('assembly', 'maintenance');
  assert.equal(engine.machines.assembly.status, 'MAINTENANCE');
  advanceGameMinutes(engine, 35);
  assert.equal(engine.incident.rootCauseFixed, false);
  assert.ok(engine.incident.misalignment > 45);
});

test('upgrading Press P-01 to Servo P-200 runs installation, deducts cash, and boosts speed', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 8);
  const initialCash = engine.management.cash;
  const upgraded = engine.upgradeMachineModel('press', 'press_servo');
  assert.equal(upgraded, true);
  assert.equal(engine.machines.press.modelId, 'press_servo');
  assert.equal(engine.machines.press.modelTier, 2);
  assert.ok(engine.machines.press.installRemainingMin > 0);
  assert.equal(engine.machines.press.status, 'ADJUSTING');
  assert.ok(engine.management.cash < initialCash);

  // Advance past 28 min installation
  advanceGameMinutes(engine, 32);
  assert.equal(engine.machines.press.installRemainingMin, 0);
  assert.equal(engine.machines.press.status, 'RUNNING');
  assert.ok(engine.machines.press.speedMultiplier > 1.25);

  const beforeProcessed = engine.machines.press.totalProcessed;
  advanceGameMinutes(engine, 40);
  assert.ok(
    engine.machines.press.totalProcessed > beforeProcessed + 10,
    'upgraded servo press should process pieces rapidly after installation'
  );
});

test('expanding factory, building Galpão Ala 2, and buying Aux CNC cell adds parallel production', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 60000;
  engine.management.rawMaterial = 200;

  // Sem galpão de ala, só existe a Baia Principal (HALL-0); um slot inexistente de ala é recusado
  assert.equal(
    engine.buyAuxMachine('aux_cnc_cell', { hallId: 'HALL-1', gridX: 0, gridY: 0 }),
    null
  );

  assert.equal(engine.expandFactory(), true);
  advanceGameMinutes(engine, 185);
  assert.equal(engine.management.expansionLevel, 1);

  assert.equal(engine.buildFacility('production_hall'), true);
  advanceGameMinutes(engine, 90);

  const unit = engine.buyAuxMachine('aux_cnc_cell');
  assert.ok(unit !== null, 'should purchase aux CNC cell once Galpão Ala 2 is ready');
  assert.equal(unit!.status, 'INSTALLING');
  assert.equal(engine.management.installedAuxMachines.length, 1);

  // Complete installation (34 min) and run production
  advanceGameMinutes(engine, 40);
  const installed = engine.management.installedAuxMachines[0];
  assert.equal(installed.installRemainingMin, 0);
  assert.equal(installed.status, 'RUNNING');

  const rawBefore = engine.management.rawMaterial;
  const goodsBefore = engine.management.finishedGoods;
  advanceGameMinutes(engine, 35);
  assert.ok(installed.totalProcessed >= 5, 'parallel CNC cell should produce units');
  assert.ok(engine.management.rawMaterial < rawBefore, 'parallel CNC cell should consume raw material');
  assert.ok(engine.management.finishedGoods > goodsBefore, 'parallel CNC cell should add to finished goods');

  // Maintenance works on aux machine
  assert.equal(engine.maintainAuxMachine(installed.id), true);
  assert.equal(installed.status, 'MAINTENANCE');
  advanceGameMinutes(engine, 25);
  assert.equal(installed.downtimeRemainingMin, 0);
});

test('Product R&D unlocks automotive_module separately from Operational R&D and opens a contract', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 60000;
  engine.management.expansionLevel = 1;

  // Locked product cannot be selected before R&D
  assert.equal(engine.management.unlockedProducts.includes('automotive_module'), false);
  assert.equal(engine.changeProductionProduct('automotive_module'), false);

  // Build research_office and start Product R&D
  assert.equal(engine.buildFacility('research_office'), true);
  advanceGameMinutes(engine, 135);

  assert.equal(engine.startProductResearch('prod_automotive_module'), true);
  assert.equal(engine.management.activeProductResearch, 'prod_automotive_module');
  // Operational R&D remains untouched and independent
  assert.equal(engine.management.activeResearch, null);

  // Advance until product research finishes (~55 / 0.28 = ~197 min)
  advanceGameMinutes(engine, 210);
  assert.equal(engine.management.activeProductResearch, null);
  assert.ok(engine.management.completedProductResearch.includes('prod_automotive_module'));
  assert.ok(engine.management.unlockedProducts.includes('automotive_module'));

  // Launch commercial offer for automotive_module should be created
  assert.ok(
    engine.management.offers.some((o) => o.productId === 'automotive_module' && o.kind === 'sale'),
    'completing Product R&D should generate a commercial offer for the new product'
  );

  // Player can now switch the line to manufacture automotive_module
  assert.equal(engine.changeProductionProduct('automotive_module'), true);
  assert.equal(engine.management.currentProduct, 'automotive_module');
});

test('modular halls enforce footprints (1x1, 2x1, 2x2), prevent overlaps/out-of-bounds, and require built halls', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 120000;

  // Even after expanding terrain to Module 1, cannot install without an operational hall
  assert.equal(engine.expandFactory(), true);
  advanceGameMinutes(engine, 185);
  assert.equal(engine.management.expansionLevel, 1);
  // Galpão de ala ainda não existe: instalação nele é recusada
  assert.equal(
    engine.buyAuxMachine('aux_cnc_cell', { hallId: 'HALL-1', gridX: 0, gridY: 0 }),
    null
  );

  // Build Ala 2 hall and wait until complete
  assert.equal(engine.buildFacility('production_hall'), true);
  // While still under construction, still cannot install
  assert.equal(
    engine.buyAuxMachine('aux_cnc_cell', { hallId: 'HALL-1', gridX: 0, gridY: 0 }),
    null
  );
  advanceGameMinutes(engine, 90);

  const halls = getOperationalHalls(engine.management.facilities);
  assert.equal(halls.length, 1);
  const hall1 = halls[0];
  assert.equal(hall1.gridCols, 4);
  assert.equal(hall1.gridRows, 2);

  // Place a 2x2 robotic line at (0, 0)
  const bigLine = engine.buyAuxMachine('aux_compact_line', {
    hallId: hall1.id,
    gridX: 0,
    gridY: 0,
  });
  assert.ok(bigLine !== null);
  assert.equal(bigLine!.footprintW, 2);
  assert.equal(bigLine!.footprintH, 2);
  assert.equal(bigLine!.hallId, hall1.id);
  assert.equal(bigLine!.gridX, 0);
  assert.equal(bigLine!.gridY, 0);

  // Overlapping tile (1, 1) must be rejected
  assert.equal(
    canPlaceMachineInHall(hall1, engine.management.installedAuxMachines, 1, 1, 1, 1),
    false
  );
  assert.equal(
    engine.buyAuxMachine('aux_cnc_cell', { hallId: hall1.id, gridX: 1, gridY: 1 }),
    null
  );

  // Out-of-bounds 2x1 at col 3 (needs cols 3 and 4) must be rejected
  assert.equal(
    engine.buyAuxMachine('aux_assembly_cell', { hallId: hall1.id, gridX: 3, gridY: 0 }),
    null
  );

  // Place a 2x1 assembly cell at (2, 0) and two 1x1 CNC cells at (2, 1) and (3, 1) -> fills all 8 tiles!
  const midCell = engine.buyAuxMachine('aux_assembly_cell', {
    hallId: hall1.id,
    gridX: 2,
    gridY: 0,
  });
  assert.ok(midCell !== null);
  assert.equal(midCell!.footprintW, 2);
  assert.equal(midCell!.footprintH, 1);

  const cncA = engine.buyAuxMachine('aux_cnc_cell', { hallId: hall1.id, gridX: 2, gridY: 1 });
  const cncB = engine.buyAuxMachine('aux_cnc_cell', { hallId: hall1.id, gridX: 3, gridY: 1 });
  assert.ok(cncA !== null && cncB !== null);

  const statsFull = getHallOccupancyStats(halls, engine.management.installedAuxMachines);
  assert.equal(statsFull.usedTiles, 8);
  assert.equal(statsFull.freeTiles, 0);

  // Hall 1 is completely full -> next install into it must fail
  assert.equal(
    engine.buyAuxMachine('aux_cnc_cell', { hallId: hall1.id, gridX: 0, gridY: 0 }),
    null
  );

  // Expand to Module 2 and roll to Day 2 so construction completes across shifts
  assert.equal(engine.expandFactory(), true);
  advanceGameMinutes(engine, 210);
  if (engine.clock.isFinished) {
    engine.startNextDay();
  }
  advanceGameMinutes(engine, 60);
  assert.equal(engine.management.expansionLevel, 2);
  assert.ok(getCampusWidth(2) > getCampusWidth(1));

  assert.equal(engine.buildFacility('production_hall'), true);
  advanceGameMinutes(engine, 90);
  assert.equal(getAllModularHalls(engine.management.facilities).length, 2);
  assert.equal(getOperationalHalls(engine.management.facilities).length, 2);

  // Auto-placement now places a new 2x2 robotic line inside Ala 3 (wingIndex 2)
  const wing2Line = engine.buyAuxMachine('aux_compact_line');
  assert.ok(wing2Line !== null);
  assert.equal(wing2Line!.wingIndex, 2);
  assert.equal(wing2Line!.hallId, 'HALL-2');

  // Expansion 3 takes 340 min and widens campus further
  assert.equal(engine.expandFactory(), true);
  advanceGameMinutes(engine, 330);
  if (engine.clock.isFinished) {
    engine.startNextDay();
  }
  advanceGameMinutes(engine, 60);
  assert.equal(engine.management.expansionLevel, 3);
  assert.ok(getCampusWidth(3) > getCampusWidth(2));
});

test('commissioning pending items increase wear and degrade quality, and completion removes penalties while factory keeps running', () => {
  // 1 & 2 & 8: Pending commissioning increases wear & lowers quality; completing items removes penalty while other stations continue
  const pendingEngine = new SimulationEngine();
  const commissionedEngine = new SimulationEngine();
  advanceGameMinutes(pendingEngine, 8);
  advanceGameMinutes(commissionedEngine, 8);

  // Complete all pending commissioning items on Press P-01 in commissionedEngine via real simulation time
  const pendingItems = commissionedEngine.machines.press.commissioningChecklist.filter((i) => !i.done);
  assert.ok(pendingItems.length >= 2, 'starter press should have pending commissioning items');

  const firstItem = pendingItems[0];
  const assemblyBefore = commissionedEngine.machines.assembly.totalProcessed;
  assert.equal(commissionedEngine.startCommissioningItem('press', firstItem.id), true);
  assert.equal(commissionedEngine.machines.press.status, 'ADJUSTING');
  assert.equal(commissionedEngine.machines.press.activeCommissioningItemId, firstItem.id);

  // Advance halfway: press still commissioning, clock and rest of factory running
  const midClock = commissionedEngine.clock.elapsedMin;
  advanceGameMinutes(commissionedEngine, firstItem.durationMin * 0.5);
  assert.ok(commissionedEngine.clock.elapsedMin > midClock);
  assert.equal(commissionedEngine.machines.press.status, 'ADJUSTING');

  // Complete remaining time of first item and remaining pending items
  advanceGameMinutes(commissionedEngine, firstItem.durationMin + 1);
  assert.equal(commissionedEngine.machines.press.commissioningChecklist.find((i) => i.id === firstItem.id)?.done, true);
  assert.equal(commissionedEngine.machines.press.activeCommissioningItemId, null);

  for (const item of pendingItems.slice(1)) {
    assert.equal(commissionedEngine.startCommissioningItem('press', item.id), true);
    advanceGameMinutes(commissionedEngine, item.durationMin + 1);
    assert.equal(commissionedEngine.machines.press.commissioningChecklist.find((i) => i.id === item.id)?.done, true);
  }

  // Verify factory ran while commissioning was executing
  assert.ok(
    commissionedEngine.machines.assembly.totalProcessed >= assemblyBefore,
    'other machines continue operating during commissioning'
  );
  assert.ok(
    commissionedEngine.machines.press.lastMaintenanceAtMin !== null,
    'completing commissioning should update lastMaintenanceAtMin'
  );
  const lastEntry =
    commissionedEngine.machines.press.maintenanceHistory[
      commissionedEngine.machines.press.maintenanceHistory.length - 1
    ];
  assert.ok(lastEntry.dateLabel && lastEntry.employee && lastEntry.action && lastEntry.result);

  // Compare wear and quality after 90 min of operation (keep misalignment = 0 by resetting incident fix on both to isolate commissioning impact)
  pendingEngine.incident.rootCauseFixed = true;
  commissionedEngine.incident.rootCauseFixed = true;
  const wearStartPending = pendingEngine.machines.press.wear;
  const wearStartComm = commissionedEngine.machines.press.wear;

  advanceGameMinutes(pendingEngine, 90);
  advanceGameMinutes(commissionedEngine, 90);

  const wearGainPending = pendingEngine.machines.press.wear - wearStartPending;
  const wearGainComm = commissionedEngine.machines.press.wear - wearStartComm;
  assert.ok(
    wearGainPending > wearGainComm * 1.3,
    `expected pending commissioning wear gain (${wearGainPending.toFixed(2)}) > commissioned (${wearGainComm.toFixed(2)})`
  );
  assert.ok(
    pendingEngine.machines.press.productionQuality < commissionedEngine.machines.press.productionQuality,
    `expected pending quality (${pendingEngine.machines.press.productionQuality.toFixed(2)}) < commissioned (${commissionedEngine.machines.press.productionQuality.toFixed(2)})`
  );
});

test('comfort upgrades reduce operator fatigue breaks and operator-induced defect errors', () => {
  const baseline = new SimulationEngine();
  const comforted = new SimulationEngine();
  baseline.incident.rootCauseFixed = true;
  comforted.incident.rootCauseFixed = true;
  baseline.management.cash = 20000;
  comforted.management.cash = 20000;

  // Complete commissioning on both so only comfort differs
  for (const eng of [baseline, comforted]) {
    for (const item of eng.machines.press.commissioningChecklist) item.done = true;
  }

  // Buy comfort upgrades on comforted Press P-01
  assert.equal(comforted.buyMachineUpgrade('press', 'comfort_ac'), true);
  assert.equal(comforted.buyMachineUpgrade('press', 'comfort_grip'), true);

  // Set elevated fatigue (24 > 18) and advance past break slot 105m
  baseline.management.workerFatigue = 24;
  comforted.management.workerFatigue = 24;
  advanceGameMinutes(baseline, 106);
  advanceGameMinutes(comforted, 106);

  // Without comfort, Marcos (slot 1 at 105m) goes on break when fatigue > 18; with AC + Grip (-38% fatigue -> 14.88), he stays working
  assert.ok(
    ['coffee_break', 'chatting', 'bathroom'].includes(baseline.workers.marcos.behavior),
    `expected fatigued operator without comfort to take a break, got ${baseline.workers.marcos.behavior}`
  );
  assert.equal(
    ['coffee_break', 'chatting', 'bathroom'].includes(comforted.workers.marcos.behavior),
    false,
    'comfort upgrades should keep effective operator fatigue below break threshold'
  );

  // Keep both running long enough under elevated fatigue/discomfort to accumulate operator defects
  baseline.management.workerFatigue = 46;
  comforted.management.workerFatigue = 46;
  baseline.workers.marcos.condition.sleep = 64;
  comforted.workers.marcos.condition.sleep = 64;
  baseline.workers.marcos.condition.discomfort = 72;
  comforted.workers.marcos.condition.discomfort = 72;
  advanceGameMinutes(baseline, 290);
  advanceGameMinutes(comforted, 290);
  assert.ok(
    comforted.machines.press.defectsGenerated < baseline.machines.press.defectsGenerated,
    `comfort upgrades should reduce operator errors (comforted=${comforted.machines.press.defectsGenerated}, baseline=${baseline.machines.press.defectsGenerated})`
  );
});

test('performance upgrades boost speed/quality/durability, deduct cash, and prevent duplicate purchase', () => {
  const baseEngine = new SimulationEngine();
  const upgEngine = new SimulationEngine();
  baseEngine.incident.rootCauseFixed = true;
  upgEngine.incident.rootCauseFixed = true;

  const startCash = upgEngine.management.cash;
  const ledgerBefore = upgEngine.management.ledger.length;

  // 5 & 6: Buying deducts cash & creates ledger entry, cannot buy same upgrade twice
  assert.equal(upgEngine.buyMachineUpgrade('press', 'perf_belt'), true);
  assert.ok(upgEngine.management.cash < startCash, 'buying upgrade must deduct cash');
  assert.equal(upgEngine.management.ledger.length, ledgerBefore + 1);
  assert.equal(upgEngine.buyMachineUpgrade('press', 'perf_belt'), false, 'cannot buy same upgrade twice');

  assert.equal(upgEngine.buyMachineUpgrade('press', 'perf_auto_lube'), true);
  assert.equal(upgEngine.buyMachineUpgrade('press', 'perf_optical_sensor'), true);
  assert.equal(upgEngine.buyMachineUpgrade('press', 'perf_damper'), true);

  // Insufficient cash blocks purchase
  upgEngine.management.cash = 100;
  assert.equal(upgEngine.buyMachineUpgrade('press', 'perf_guides'), false);

  // 4: Compare production speed, wear, and quality over 120 minutes
  const baseWear0 = baseEngine.machines.press.wear;
  const upgWear0 = upgEngine.machines.press.wear;
  advanceGameMinutes(baseEngine, 120);
  advanceGameMinutes(upgEngine, 120);

  assert.ok(
    upgEngine.machines.press.totalProcessed > baseEngine.machines.press.totalProcessed,
    `performance upgrades should raise throughput (${upgEngine.machines.press.totalProcessed} vs ${baseEngine.machines.press.totalProcessed})`
  );
  assert.ok(
    upgEngine.machines.press.wear - upgWear0 < baseEngine.machines.press.wear - baseWear0,
    'performance lube/damper should reduce wear accumulation'
  );
  assert.ok(
    upgEngine.machines.press.productionQuality > baseEngine.machines.press.productionQuality,
    'performance optical sensor/damper should improve quality'
  );
});

test('actualUnitsPerHour reflects real production over rolling window including stops', () => {
  const engine = new SimulationEngine();
  assert.equal(engine.machines.press.actualUnitsPerHour, 0, 'starts at 0 un/h before producing');

  // Run 60 minutes normally -> ~17 un/h
  advanceGameMinutes(engine, 60);
  const steadyRate = engine.machines.press.actualUnitsPerHour;
  assert.ok(steadyRate >= 14 && steadyRate <= 20, `expected realistic ~17 un/h, got ${steadyRate}`);

  // Stop Press for 35m maintenance -> actualUnitsPerHour over rolling 60m window must drop clearly
  engine.applyIntervention('press', 'maintenance');
  advanceGameMinutes(engine, 36);
  const afterStopRate = engine.machines.press.actualUnitsPerHour;
  assert.ok(
    afterStopRate < steadyRate * 0.7,
    `expected real units/hour to drop after 35m downtime (steady=${steadyRate}, afterStop=${afterStopRate})`
  );
});

test('living employees react to dialogue (advancing time), breaks, pressure, raises, day off, and skill effectiveness', () => {
  const engine = new SimulationEngine();
  const startClock = engine.clock.elapsedMin;

  // Conversar gasta 2m de simulação real e atualiza lastDialogue pela personalidade
  const quote = engine.talkToWorker('marcos');
  assert.ok(quote && quote.length > 10);
  assert.ok(engine.clock.elapsedMin >= startClock + 1.9, 'talking to worker must advance real simulation time');
  assert.equal(engine.workers.marcos.lastDialogue, quote);

  // Permitir pausa coloca o operador em descanso remunerado por 10m sem advertência
  const warningsBefore = engine.management.employees.find((e) => e.linkedWorkerId === 'tiago')!.warnings.length;
  assert.equal(engine.grantWorkerBreak('tiago'), true);
  assert.equal(engine.workers.tiago.behavior, 'resting');
  advanceGameMinutes(engine, 12);
  assert.notEqual(engine.workers.tiago.behavior, 'resting');
  assert.equal(
    engine.management.employees.find((e) => e.linkedWorkerId === 'tiago')!.warnings.length,
    warningsBefore
  );

  // Pressionar gera estresse e pedido de aumento/folga; conceder aumento limpa pedido e reduz estresse
  const tiagoEmp = engine.management.employees.find((e) => e.linkedWorkerId === 'tiago')!;
  const salaryBefore = tiagoEmp.salaryPerShift;
  tiagoEmp.condition.stress = 58;
  engine.workers.tiago.condition.stress = 58;
  assert.equal(engine.pressureWorker('tiago'), true);
  assert.ok(engine.workers.tiago.condition.stress >= 68);
  assert.ok(tiagoEmp.pendingRequest === 'day_off' || tiagoEmp.pendingRequest === 'raise');
  assert.equal(engine.grantEmployeeRaise(tiagoEmp.id), true);
  assert.ok(tiagoEmp.salaryPerShift > salaryBefore);
  assert.equal(tiagoEmp.pendingRequest, null);

  // Dar folga tira operador do chão de fábrica e reduz operadores em serviço
  const opsBefore = engine.management.operatorsOnDuty;
  assert.equal(engine.grantWorkerDayOff('clara'), true);
  assert.equal(engine.workers.clara.onDayOff, true);
  assert.equal(engine.workers.clara.behavior, 'day_off');
  advanceGameMinutes(engine, 1);
  assert.ok(engine.management.operatorsOnDuty < opsBefore);
});

test('inexperienced operator stalls commissioning without mechanic and resumes when guided or pressured', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 8);
  const tiagoEmp = engine.management.employees.find((e) => e.linkedWorkerId === 'tiago')!;
  const item = engine.machines.packaging.commissioningChecklist.find((c) => !c.done)!;
  const skillBefore = tiagoEmp.skill;
  assert.ok(skillBefore < 58, 'Tiago starts inexperienced (< 58 skill)');
  assert.equal(engine.management.mechanicsOnDuty, 0);

  assert.equal(engine.startCommissioningItem('packaging', item.id), true);
  advanceGameMinutes(engine, item.durationMin * 0.55 + 0.5);
  assert.equal(engine.machines.packaging.commissioningStalled, true);
  assert.ok(engine.machines.packaging.commissioningStallReason);

  // Orientar gasta 3m, sobe habilidade e destrava a execução
  const t0 = engine.clock.elapsedMin;
  assert.equal(engine.guideCommissioning('packaging'), true);
  assert.ok(engine.clock.elapsedMin >= t0 + 2.9);
  assert.equal(engine.machines.packaging.commissioningStalled, false);
  assert.ok(tiagoEmp.skill > skillBefore);

  advanceGameMinutes(engine, item.durationMin);
  assert.equal(
    engine.machines.packaging.commissioningChecklist.find((c) => c.id === item.id)?.done,
    true
  );

  // Segundo item também pode travar e destravar via followUpCommissioning
  const secondItem = engine.machines.packaging.commissioningChecklist.find((c) => !c.done)!;
  tiagoEmp.skill = 50;
  engine.workers.tiago.competence = 0.5;
  assert.equal(engine.startCommissioningItem('packaging', secondItem.id), true);
  advanceGameMinutes(engine, secondItem.durationMin * 0.55 + 0.5);
  assert.equal(engine.machines.packaging.commissioningStalled, true);
  const stressBefore = engine.workers.tiago.condition.stress;
  assert.equal(engine.followUpCommissioning('packaging'), true);
  assert.equal(engine.machines.packaging.commissioningStalled, false);
  assert.ok(engine.workers.tiago.condition.stress > stressBefore);
});

test('normal wear remains moderate and spontaneous faults are uncovered by investigation and cleared by full maintenance', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  for (const item of engine.machines.assembly.commissioningChecklist) item.done = true;

  const wearBefore = engine.machines.assembly.wear;
  advanceGameMinutes(engine, 140);
  const wearGain = engine.machines.assembly.wear - wearBefore;
  assert.ok(wearGain < 8, `expected moderate normal wear gain (<8 over 140m), got ${wearGain.toFixed(2)}`);

  // Injeta falha espontânea e verifica descoberta via investigação (Olhar e Medir)
  engine.machines.assembly.spontaneousFault = {
    kind: 'bearing_knock',
    severity: 0.55,
    occurredAtMin: engine.clock.elapsedMin,
    discoveredByPlayer: false,
  };
  engine.startInvestigation('assembly', 'observe');
  advanceGameMinutes(engine, 7);
  const obsFinding = engine.getSnapshot().findings.assembly?.observe;
  assert.ok(obsFinding?.details.some((d) => d.includes('Batida metálica')));
  assert.equal(engine.machines.assembly.spontaneousFault?.discoveredByPlayer, true);

  engine.startInvestigation('assembly', 'inspect');
  advanceGameMinutes(engine, 9);
  const insFinding = engine.getSnapshot().findings.assembly?.inspect;
  assert.ok(insFinding?.details.some((d) => d.includes('Batida no mancal')));

  // Manutenção completa elimina a falha espontânea
  engine.applyIntervention('assembly', 'maintenance');
  advanceGameMinutes(engine, 35);
  assert.equal(engine.machines.assembly.spontaneousFault, null);
});

test('equipment tech R&D unlocks paint booths, Pintura industrial cert gates automated booth, and unlocks Tier 3 line', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 140000;
  engine.management.rawMaterial = 300;
  engine.management.expansionLevel = 2;

  const advanceAcrossDays = (minutes: number) => {
    let left = minutes;
    while (left > 0) {
      if (engine.clock.isFinished) engine.startNextDay();
      const chunk = Math.min(left, 120);
      advanceGameMinutes(engine, chunk);
      left -= chunk;
    }
  };

  // Bloqueios iniciais antes de P&D
  assert.equal(engine.upgradeMachineModel('press', 'press_cnc'), false);
  assert.equal(engine.buildFacility('production_hall'), true);
  assert.equal(engine.buildFacility('research_office'), true);
  assert.equal(engine.buildFacility('rd_lab'), true);
  assert.equal(engine.buildFacility('training_center'), true);
  advanceAcrossDays(200);

  assert.equal(engine.buyAuxMachine('aux_paint_booth'), null);

  // Pesquisa 1: Pintura Eletrostática (desbloqueia cabine 2x1)
  assert.equal(engine.startEquipmentTechResearch('tech_electrostatic_painting'), true);
  advanceAcrossDays(220);
  assert.ok(engine.management.completedTechResearch.includes('tech_electrostatic_painting'));

  const booth = engine.buyAuxMachine('aux_paint_booth');
  assert.ok(booth !== null, 'aux_paint_booth should unlock after tech_electrostatic_painting');
  assert.equal(booth!.footprintW, 2);
  assert.equal(booth!.footprintH, 1);

  // Pesquisa 2: Automação de Pintura & Linha Pro (requer rd_lab)
  assert.equal(engine.startEquipmentTechResearch('tech_robotic_finishing'), true);
  advanceAcrossDays(440);
  assert.ok(engine.management.completedTechResearch.includes('tech_robotic_finishing'));

  // Linha Nv. 3 desbloqueada no nível 2 com tech_robotic_finishing
  assert.equal(engine.upgradeMachineModel('press', 'press_cnc'), true);
  assert.equal(engine.machines.press.modelTier, 3);

  // Cabine automatizada 2x2 exige certificação 'Pintura industrial'
  assert.equal(engine.buyAuxMachine('aux_paint_auto'), null, 'aux_paint_auto must require Pintura industrial cert');
  const marcosEmp = engine.management.employees.find((e) => e.linkedWorkerId === 'marcos')!;
  assert.equal(engine.startTraining(marcosEmp.id, 'painting_finishing'), true);
  advanceAcrossDays(130);
  assert.ok(marcosEmp.certifications.includes('Pintura industrial'));

  const autoBooth = engine.buyAuxMachine('aux_paint_auto');
  assert.ok(autoBooth !== null, 'aux_paint_auto should unlock once certified + tech completed');
  assert.equal(autoBooth!.footprintW, 2);
  assert.equal(autoBooth!.footprintH, 2);

  // Após concluir instalação, cabine de pintura processa e gera pintura no dia
  engine.management.rawMaterial = 300;
  engine.management.finishedGoods = 0;
  advanceAcrossDays(70);
  engine.startNextDay();
  engine.management.rawMaterial = 300;
  const paintBefore = engine.management.paintCoatedUnitsToday;
  advanceGameMinutes(engine, 45);
  assert.ok(engine.management.paintCoatedUnitsToday > paintBefore, 'paint booth should coat units during operation');
});

test('employees and machines are independent: reassigning operators updates machine custody, talk findings, and unstaffed throughput', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  for (const item of engine.machines.press.commissioningChecklist) item.done = true;

  const marcos = engine.management.employees.find((e) => e.id === 'EMP-001')!;
  const clara = engine.management.employees.find((e) => e.id === 'EMP-002')!;
  assert.equal(marcos.assignedMachineId, 'press');
  assert.equal(clara.assignedMachineId, 'assembly');
  assert.equal(engine.machines.press.assignedEmployeeId, marcos.id);

  // Move Marcos from press to assembly -> Clara becomes unassigned, press becomes unstaffed
  assert.equal(engine.assignEmployeeToMachine(marcos.id, 'assembly'), true);
  assert.equal(marcos.assignedMachineId, 'assembly');
  assert.equal(clara.assignedMachineId, null);
  assert.equal(engine.machines.assembly.assignedEmployeeId, marcos.id);
  assert.equal(engine.machines.press.assignedEmployeeId, null);
  assert.ok(marcos.history.some((h) => h.event.includes('Montagem M-02')));

  // Unstaffed press continues operating at reduced pace compared to staffed press
  const staffedEngine = new SimulationEngine();
  staffedEngine.incident.rootCauseFixed = true;
  for (const item of staffedEngine.machines.press.commissioningChecklist) item.done = true;

  advanceGameMinutes(engine, 70);
  advanceGameMinutes(staffedEngine, 70);
  assert.ok(engine.machines.press.totalProcessed > 5, 'unstaffed press should still operate');
  assert.ok(
    engine.machines.press.totalProcessed < staffedEngine.machines.press.totalProcessed,
    `unstaffed press (${engine.machines.press.totalProcessed}) should produce less than staffed (${staffedEngine.machines.press.totalProcessed})`
  );

  // Hiring an operator while press is vacant places them on press automatically, and they can also be reassigned freely
  engine.management.cash = 30000;
  const candidateId = engine.management.candidates[0].id;
  assert.equal(engine.hireEmployee('operator', 1, candidateId), true);
  const newOp = engine.management.employees.find((e) => e.active && e.id !== 'EMP-001' && e.id !== 'EMP-002' && e.id !== 'EMP-003' && e.role === 'operator')!;
  assert.equal(newOp.assignedMachineId, 'press');
  assert.equal(engine.assignEmployeeToMachine(newOp.id, 'packaging'), true);
  assert.equal(newOp.assignedMachineId, 'packaging');
  assert.equal(engine.assignEmployeeToMachine(newOp.id, 'press'), true);
  assert.equal(engine.machines.press.assignedEmployeeId, newOp.id);

  engine.startInvestigation('press', 'talk');
  advanceGameMinutes(engine, 7);
  const talkFinding = engine.getSnapshot().findings.press?.talk;
  assert.ok(talkFinding !== undefined);
  assert.ok(
    talkFinding.title.includes(newOp.name),
    `expected press talk finding title to reference ${newOp.name}, got: ${talkFinding.title}`
  );
});

test('changing employee role updates current role, preserves hiredRole, clears station, and records history', () => {
  const engine = new SimulationEngine();
  const tiago = engine.management.employees.find((e) => e.id === 'EMP-003')!;
  assert.equal(tiago.hiredRole, 'operator');
  assert.equal(tiago.role, 'operator');
  assert.equal(tiago.assignedMachineId, 'packaging');

  assert.equal(engine.changeEmployeeRole(tiago.id, 'mechanic'), true);
  assert.equal(tiago.role, 'mechanic');
  assert.equal(tiago.hiredRole, 'operator');
  assert.equal(tiago.assignedMachineId, null);
  assert.equal(engine.machines.packaging.assignedEmployeeId, null);
  assert.ok(tiago.history.some((h) => h.event.includes('Mecânico')));
  assert.ok(engine.management.mechanicsOnDuty >= 1);
});

test('personality drives pressure reactions (explosive refuses work, ambitious accelerates, liar deflects)', () => {
  const engine = new SimulationEngine();
  const marcos = engine.management.employees.find((e) => e.id === 'EMP-001')!;
  const clara = engine.management.employees.find((e) => e.id === 'EMP-002')!;
  const tiago = engine.management.employees.find((e) => e.id === 'EMP-003')!;

  // Explosive under stress refuses work temporarily
  marcos.personality = 'explosive';
  engine.workers.marcos.personality = 'explosive';
  marcos.condition.stress = 60;
  engine.workers.marcos.condition.stress = 60;
  assert.equal(engine.pressureEmployee(marcos.id), true);
  assert.equal(engine.workers.marcos.behavior, 'refusing');
  assert.ok(marcos.refusingUntilMin > engine.clock.elapsedMin);
  assert.ok(marcos.activeBubble && marcos.activeBubble.expiresAtMin > engine.clock.elapsedMin);

  // Ambitious accepts pressure and pushes pace without refusing
  clara.personality = 'ambitious';
  engine.workers.clara.personality = 'ambitious';
  assert.equal(engine.pressureEmployee(clara.id), true);
  assert.notEqual(engine.workers.clara.behavior, 'refusing');
  assert.ok(clara.pressuredUntilMin > engine.clock.elapsedMin);

  // Liar deflects blame in dialogue
  tiago.personality = 'liar';
  engine.workers.tiago.personality = 'liar';
  assert.equal(engine.pressureEmployee(tiago.id), true);
  assert.ok(tiago.lastDialogue?.includes('lote anterior'));
});

test('spontaneous employee bubbles expire automatically and no percentage leaks exist in upgrade/research catalogs', () => {
  const engine = new SimulationEngine();
  const emp = engine.management.employees[0];
  const bubble = generateSpontaneousBubble({
    employee: emp,
    allEmployees: engine.management.employees,
    machines: engine.machines,
    incident: engine.incident,
    issues: engine.factoryIssues,
    absNowMin: 40,
  });
  assert.ok(bubble !== null && bubble.text.length > 0);
  assert.ok(bubble.expiresAtMin > 40 && bubble.expiresAtMin <= 60);

  emp.activeBubble = bubble;
  emp.nextBubbleAtMin = 999;
  advanceGameMinutes(engine, 60);
  assert.equal(emp.activeBubble, null, 'expired bubble should clear automatically');

  for (const upg of MACHINE_UPGRADE_CATALOG) {
    assert.equal(upg.name.includes('%'), false, `upgrade ${upg.id} name must not expose %`);
    assert.equal(upg.effectSummary.includes('%'), false, `upgrade ${upg.id} effectSummary must not expose %`);
    assert.equal(/(aumenta|reduz|eleva|diminui)/i.test(upg.effectSummary), false, `upgrade ${upg.id} must not expose bonus proxy phrasing`);
  }
  for (const proj of OPERATIONAL_RESEARCH_PROJECTS) {
    assert.equal(proj.effectLabel.includes('%'), false, `research ${proj.id} must not expose %`);
    assert.equal(proj.description.includes('%'), false, `research ${proj.id} desc must not expose %`);
  }
  for (const model of MACHINE_MODEL_CATALOG) {
    assert.equal(model.description.includes('%'), false, `model ${model.id} desc must not expose %`);
  }
  for (const fac of FACILITY_DEFINITIONS) {
    assert.equal(fac.description.includes('%'), false, `facility ${fac.type} desc must not expose %`);
  }
  for (const course of TRAINING_COURSES) {
    assert.equal(course.description.includes('%'), false, `course ${course.id} desc must not expose %`);
  }
});

test('commissioned normal wear remains low over 240m and spontaneous faults stay rare across a full 480m shift', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  for (const id of ['press', 'assembly', 'packaging'] as const) {
    for (const item of engine.machines[id].commissioningChecklist) item.done = true;
  }

  let faultEvents = 0;
  engine.callbacks.onSpontaneousFault = () => {
    faultEvents += 1;
  };

  const pressWearStart = engine.machines.press.wear;
  const asmWearStart = engine.machines.assembly.wear;
  advanceGameMinutes(engine, 240);

  const pressGain = engine.machines.press.wear - pressWearStart;
  const asmGain = engine.machines.assembly.wear - asmWearStart;
  assert.ok(pressGain < 3.5, `expected low press wear over 240m (<3.5), got ${pressGain.toFixed(2)}`);
  assert.ok(asmGain < 3.5, `expected low assembly wear over 240m (<3.5), got ${asmGain.toFixed(2)}`);

  advanceGameMinutes(engine, 240);
  assert.ok(faultEvents <= 2, `expected spontaneous faults to remain rare (<=2 over 480m), got ${faultEvents}`);
});

test('spontaneous speech covers random everyday topics and exaggerations across personalities', () => {
  const engine = new SimulationEngine();
  const baseEmp = engine.management.employees[0];
  const texts = new Set<string>();
  let sawUnreliable = false;

  const personalities = ['explosive', 'grumpy', 'talkative', 'gossip', 'liar', 'sycophant', 'meticulous', 'calm'] as const;
  for (const personality of personalities) {
    baseEmp.personality = personality;
    for (let t = 10; t <= 120; t += 3) {
      const b = generateSpontaneousBubble({
        employee: baseEmp,
        allEmployees: engine.management.employees,
        machines: engine.machines,
        incident: engine.incident,
        issues: engine.factoryIssues,
        absNowMin: t,
      });
      if (b) {
        texts.add(b.text);
        if (b.unreliable) sawUnreliable = true;
      }
    }
  }

  assert.ok(texts.size >= 14, `expected rich variety of spontaneous speech (>=14 unique), got ${texts.size}`);
  assert.equal(sawUnreliable, true, 'expected some personalities to emit exaggerations, gossip, or lies');
});

function hireMechanicForTests(engine: SimulationEngine, shift: 1 | 2 | 3 = 1) {
  let candidate = engine.management.candidates.find((c) => c.preferredRole === 'mechanic');
  if (!candidate) {
    engine.management.candidates.push({
      id: `CAND-MECH-${engine.management.candidates.length + 1}`,
      name: 'Geraldo Mecânico',
      experienceYears: 6,
      knowledge: 74,
      skill: 76,
      reliability: 85,
      initiative: 70,
      loyalty: 75,
      preferredRole: 'mechanic',
      interviewed: [],
      revealed: {},
      availableUntilMin: 999,
    });
    candidate = engine.management.candidates[engine.management.candidates.length - 1];
  }
  const ok = engine.hireEmployee('mechanic', shift, candidate.id);
  assert.equal(ok, true, 'should hire mechanic');
  const mech = engine.management.employees.find((e) => e.role === 'mechanic' && e.active && e.shift === shift)!;
  return mech;
}

test('mechanic handles false alarms, consumes zero parts, and updates factual caller credibility', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  const mech = hireMechanicForTests(engine, 1);
  mech.personality = 'meticulous';
  mech.skill = 82;
  mech.reliability = 90;

  const totalPartsBefore = Object.values(engine.management.spareParts).reduce((a, b) => a + b, 0);
  const ticket = engine.createMaintenanceCall({
    machineId: 'press',
    source: 'operator',
    callerEmployeeId: 'EMP-001',
    callerName: 'Marcos Lima',
    priority: 'corrective',
    forceFalseAlarm: true,
  });
  assert.ok(ticket !== null);
  assert.equal(ticket.isFalseAlarm, true);

  advanceGameMinutes(engine, 12);

  assert.equal(ticket.stage, 'aborted_false_alarm');
  assert.equal(ticket.partsConsumed.length, 0);
  const totalPartsAfter = Object.values(engine.management.spareParts).reduce((a, b) => a + b, 0);
  assert.equal(totalPartsAfter, totalPartsBefore, 'false alarm should not consume spare parts');

  const cred = engine.management.callerCredibility['EMP-001'];
  assert.ok(cred !== undefined);
  assert.equal(cred.totalCalls, 1);
  assert.equal(cred.falseAlarms, 1);
  const note = formatCallerCredibilityNote(cred);
  assert.ok(note && note.includes('0/1') && note.includes('1 alarme(s) falso(s)') && !note.includes('%'));
  assert.ok(engine.management.maintenanceLogs.some((l) => l.ticketId === ticket.id && l.outcome === 'false_alarm'));
});

test('emergency call preempts active preventive call and mechanic consumes spare parts at bench', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 8);
  engine.incident.rootCauseFixed = true;
  const mech = hireMechanicForTests(engine, 1);
  mech.personality = 'meticulous';
  mech.skill = 88;
  mech.reliability = 95;
  engine.management.cash = 15000;

  const prevTicket = engine.createMaintenanceCall({
    machineId: 'press',
    source: 'preventive',
    priority: 'preventive',
    faultOverride: 'preventive_wear',
  })!;
  advanceGameMinutes(engine, 1.5);
  assert.equal(mech.activeTicketId, prevTicket.id);

  const emergTicket = engine.createMaintenanceCall({
    machineId: 'assembly',
    source: 'operator',
    priority: 'emergency',
    stopMachine: true,
    faultOverride: 'assembly_air_leak',
  })!;

  assert.equal(mech.activeTicketId, emergTicket.id, 'emergency must preempt active preventive ticket');
  assert.equal(prevTicket.stage, 'queued', 'preempted preventive ticket must return to queue');
  assert.equal(engine.machines.assembly.status, 'MAINTENANCE');

  const hosesBefore = engine.management.spareParts.hose;
  advanceGameMinutes(engine, 60);

  assert.equal(emergTicket.stage, 'released');
  assert.equal(prevTicket.stage, 'released');
  assert.equal(engine.machines.assembly.status, 'RUNNING');
  assert.ok(
    engine.management.spareParts.hose < hosesBefore,
    'repairing air leak must consume hose from spare parts warehouse'
  );
});

test('parts shortage blocks in awaiting_parts until restock or approved workaround', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  const mech = hireMechanicForTests(engine, 1);
  mech.personality = 'meticulous';
  mech.skill = 88;
  mech.reliability = 95;
  engine.management.cash = 10000;
  engine.management.spareParts.bearing = 0;

  const ticket = engine.createMaintenanceCall({
    machineId: 'packaging',
    source: 'supervisor',
    priority: 'corrective',
    faultOverride: 'bearing_knock',
  })!;

  advanceGameMinutes(engine, 18);
  assert.equal(ticket.stage, 'awaiting_parts');
  assert.equal(engine.machines.packaging.status, 'MAINTENANCE');

  // Restock via buySparePart resumes and completes repair
  assert.equal(engine.buySparePart('bearing'), true);
  advanceGameMinutes(engine, 30);
  assert.equal(ticket.stage, 'released');
  assert.equal(engine.machines.packaging.status, 'RUNNING');

  // Now test provisional workaround when lubricant is out of stock
  engine.management.spareParts.lubricant = 0;
  const workaroundTicket = engine.createMaintenanceCall({
    machineId: 'press',
    source: 'player',
    priority: 'corrective',
    faultOverride: 'preventive_wear',
  })!;
  advanceGameMinutes(engine, 18);
  assert.equal(workaroundTicket.stage, 'awaiting_parts');
  assert.equal(workaroundTicket.workaroundAvailable, true);
  assert.equal(engine.approveTemporaryWorkaround(workaroundTicket.id), true);

  advanceGameMinutes(engine, 25);
  assert.equal(workaroundTicket.stage, 'released');
  assert.ok(
    engine.management.maintenanceLogs.some(
      (l) => l.ticketId === workaroundTicket.id && l.outcome === 'workaround'
    )
  );
});

test('complex equipment blocks in awaiting_qualification until special tool or outsourced dispatch', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  const mech = hireMechanicForTests(engine, 1);
  mech.personality = 'meticulous';
  mech.skill = 85;
  mech.reliability = 92;
  mech.certifications = []; // lacks 'Segurança e manutenção' and tool
  engine.management.cash = 20000;
  engine.machines.press.modelId = 'press_cnc';
  engine.machines.press.modelTier = 3;

  const ticket = engine.createMaintenanceCall({
    machineId: 'press',
    source: 'operator',
    priority: 'corrective',
    faultOverride: 'sensor_drift',
  })!;

  advanceGameMinutes(engine, 18);
  assert.equal(ticket.stage, 'awaiting_qualification');

  // Dispatching outsourced team resolves complex blocked call cleanly
  assert.equal(engine.dispatchOutsourcedMaintenance(ticket.id), true);
  assert.equal(ticket.stage, 'outsourced_pending');
  advanceGameMinutes(engine, 22);
  assert.equal(ticket.stage, 'released');
  assert.ok(
    engine.management.maintenanceLogs.some(
      (l) => l.ticketId === ticket.id && l.outcome === 'outsourced'
    )
  );

  // Buying special tool + certification allows internal mechanic to complete Tier 3 call
  mech.certifications.push('Segurança e manutenção');
  const ticket2 = engine.createMaintenanceCall({
    machineId: 'press',
    source: 'player',
    priority: 'corrective',
    faultOverride: 'sensor_drift',
  })!;
  advanceGameMinutes(engine, 18);
  assert.equal(ticket2.stage, 'awaiting_qualification');
  assert.equal(engine.buySpecialTool('cnc_diagnostic_scanner'), true);
  advanceGameMinutes(engine, 30);
  assert.equal(ticket2.stage, 'released');
});

test('verifyMechanicService catches mechanic faking repair and enforces real repair', () => {
  const engine = new SimulationEngine();
  engine.incident.rootCauseFixed = true;
  const mech = hireMechanicForTests(engine, 1);
  mech.personality = 'slacker';
  mech.skill = 55;
  mech.reliability = 20;
  engine.management.cash = 10000;

  const ticket = engine.createMaintenanceCall({
    machineId: 'assembly',
    source: 'player',
    priority: 'corrective',
    faultOverride: 'belt_slip',
  })!;

  // Move to repairing and force faking state for deterministic verification
  advanceGameMinutes(engine, 7);
  ticket.stage = 'repairing';
  ticket.isFakingWork = true;
  ticket.fakeCompleted = false;
  ticket.diagnosedFault = ticket.trueFault;

  const check = engine.verifyMechanicService(mech.id);
  assert.equal(check.verified, true);
  assert.equal(check.caughtFaking, true);
  assert.equal(ticket.isFakingWork, false);
  assert.ok(mech.warnings.length >= 1, 'caught mechanic should receive an HR warning');

  advanceGameMinutes(engine, 30);
  assert.equal(ticket.stage, 'released');
});

test('spare parts and special tool catalogs expose zero percentage or hidden stats', () => {
  for (const part of SPARE_PARTS_CATALOG) {
    assert.equal(part.name.includes('%'), false);
    assert.equal(part.description.includes('%'), false);
  }
  for (const tool of SPECIAL_TOOLS_CATALOG) {
    assert.equal(tool.name.includes('%'), false);
    assert.equal(tool.description.includes('%'), false);
  }
});

test('commissioning records completedBy and omits internal weight or percentages from history', () => {
  const engine = new SimulationEngine();
  advanceGameMinutes(engine, 8);
  const press = engine.machines.press;
  const pendingItem = press.commissioningChecklist.find((item) => !item.done)!;
  assert.ok(pendingItem, 'expected a pending commissioning item on P-01');

  const started = engine.startCommissioningItem('press', pendingItem.id);
  assert.equal(started, true);

  advanceGameMinutes(engine, pendingItem.durationMin + 2);

  assert.equal(pendingItem.done, true);
  assert.ok(pendingItem.completedBy && pendingItem.completedBy.length > 0, 'completedBy should be recorded');
  const lastHist = press.maintenanceHistory[press.maintenanceHistory.length - 1];
  assert.ok(lastHist);
  assert.equal(lastHist.result?.includes('peso'), false, 'result must not expose internal weight');
  assert.equal(lastHist.result?.includes('%'), false, 'result must not expose percentages');
});

test('investigation findings expose physical units (°C, mm/s) with zero percentages', () => {
  const engine = new SimulationEngine();
  engine.machines.press.spontaneousFault = {
    kind: 'bearing_knock',
    severity: 0.45,
    occurredAtMin: 5,
    discoveredByPlayer: false,
  };
  for (const machineId of ['press', 'assembly', 'packaging'] as const) {
    for (const tool of ['observe', 'inspect', 'history', 'quality', 'talk'] as const) {
      const finding = buildFindingSnapshot(
        {
          machines: engine.machines,
          incident: engine.incident,
          belt1Count: 2,
          belt2Count: 1,
          assemblyBufferCount: 1,
          packagingBufferCount: 1,
          defectivePacked: 0,
          orders: engine.orders,
          elapsedMin: 20,
          factoryIssues: engine.factoryIssues,
          workers: engine.workers,
          employees: engine.management.employees,
          activeShift: engine.management.activeShift,
        },
        machineId,
        tool
      );
      const fullText = [finding.title, finding.summary, ...finding.details].join(' ');
      assert.equal(fullText.includes('%'), false, `${machineId}/${tool} must not include %: ${fullText}`);
      if (tool === 'inspect') {
        assert.ok(fullText.includes('°C') && fullText.includes('mm/s'), 'inspect finding should report °C and mm/s');
      }
    }
  }
});

test('spontaneous speech bubbles do not duplicate visible machine alerts', () => {
  const engine = new SimulationEngine();
  const op = engine.management.employees.find((e) => e.assignedMachineId === 'press')!;
  engine.machines.press.spontaneousFault = {
    kind: 'bearing_knock',
    severity: 0.5,
    occurredAtMin: 5,
    discoveredByPlayer: false,
  };
  engine.incident.misalignment = 40;
  engine.factoryIssues.assemblyLeak = 40;
  engine.factoryIssues.tapeRemaining = 4;

  for (const p of ['meticulous', 'explosive', 'liar', 'sycophant', 'calm'] as const) {
    op.personality = p;
    const b = generateSpontaneousBubble({
      employee: op,
      allEmployees: engine.management.employees,
      machines: engine.machines,
      incident: engine.incident,
      issues: engine.factoryIssues,
      absNowMin: 31,
      management: engine.management,
      elapsedMin: 31,
    });
    if (b) {
      assert.notEqual(b.kind, 'alert', 'bubble should not emit redundant machine alert');
      assert.equal(b.text.includes('100%'), false);
    }
  }
});

test('employee sheet actions allow reassignment, role change, day off, and recall paths', () => {
  const engine = new SimulationEngine();
  const pressOp = engine.management.employees.find(
    (e) => e.active && e.shift === 1 && e.assignedMachineId === 'press'
  )!;
  const asmOp = engine.management.employees.find(
    (e) => e.active && e.shift === 1 && e.assignedMachineId === 'assembly'
  )!;

  assert.equal(engine.assignEmployeeToMachine(pressOp.id, 'assembly'), true);
  assert.equal(pressOp.assignedMachineId, 'assembly');
  assert.equal(asmOp.assignedMachineId, null);

  assert.equal(engine.changeEmployeeRole(asmOp.id, 'cleaner'), true);
  assert.equal(asmOp.role, 'cleaner');

  asmOp.breakBehavior = 'coffee_break';
  if (asmOp.linkedWorkerId) engine.workers[asmOp.linkedWorkerId].behavior = 'coffee_break';
  const warnBefore = asmOp.warnings.length;
  assert.equal(engine.callEmployeeBack(asmOp.id), true);
  assert.equal(asmOp.breakBehavior, 'working');
  assert.equal(asmOp.warnings.length, warnBefore + 1);

  const supCand = engine.management.candidates.find((c) => c.preferredRole === 'supervisor') ?? engine.management.candidates[0];
  assert.ok(supCand);
  engine.hireEmployee('supervisor', 1, supCand.id);
  asmOp.breakBehavior = 'slacking';
  if (asmOp.linkedWorkerId) engine.workers[asmOp.linkedWorkerId].behavior = 'slacking';
  const warnBeforeSup = asmOp.warnings.length;
  assert.equal(engine.askSupervisorToCallEmployeeBack(asmOp.id), true);
  assert.equal(asmOp.breakBehavior, 'working');
  assert.equal(asmOp.warnings.length, warnBeforeSup);

  assert.equal(engine.grantEmployeeDayOff(asmOp.id), true);
  assert.equal(asmOp.onDayOff, true);
});

