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

  // Cannot buy aux machine before expansion + production_hall
  assert.equal(engine.buyAuxMachine('aux_cnc_cell'), null);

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
  assert.equal(engine.buyAuxMachine('aux_cnc_cell'), null);

  // Build Ala 2 hall and wait until complete
  assert.equal(engine.buildFacility('production_hall'), true);
  // While still under construction, still cannot install
  assert.equal(engine.buyAuxMachine('aux_cnc_cell'), null);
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

  // Hall 1 is completely full -> next install must fail
  assert.equal(engine.buyAuxMachine('aux_cnc_cell'), null);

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

  // Keep both running long enough to accumulate operator defects under fatigue
  baseline.management.workerFatigue = 40;
  comforted.management.workerFatigue = 40;
  advanceGameMinutes(baseline, 180);
  advanceGameMinutes(comforted, 180);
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



