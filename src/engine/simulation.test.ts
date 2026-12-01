import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import { SHIFT_DURATION_MIN } from './clock';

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
