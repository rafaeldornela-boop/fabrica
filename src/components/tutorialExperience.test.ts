import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from '../engine/simulation';
import { formatShiftTime } from '../engine/formatters';
import { InvestigationFinding, MachineId } from '../engine/types';
import {
  advanceTutorialStep,
  createInitialTutorialState,
  dismissTutorial,
  getActiveTutorialContent,
  recordTutorialSignal,
  syncTutorialWithSnapshot,
} from './tutorialState';
import {
  detectNewlyUnlockedNotices,
  getPlayerUnlockState,
} from './progressionFlags';

function advanceMinutes(engine: SimulationEngine, minutes: number) {
  engine.setSpeed(1);
  // engine.step() clamps dt to <= 0.05 real seconds per frame
  const steps = Math.ceil(minutes / 0.05);
  for (let i = 0; i < steps; i++) {
    engine.step(0.05);
  }
}

describe('Tutorial progressivo e primeira experiência jogável', () => {
  it('tutorial inicial progride pelas etapas, sincroniza com marcos e pode ser dispensado sem travar', () => {
    const engine = new SimulationEngine();
    let tutorial = createInitialTutorialState({ isAuditorMode: false });

    const step1 = getActiveTutorialContent(tutorial);
    assert.ok(step1);
    assert.equal(step1.id, 'budget_and_goal');
    assert.match(step1.guidance, /18\.000/);
    assert.match(step1.guidance, /40 un\./);
    assert.match(step1.guidance, /12:30/);

    tutorial = advanceTutorialStep(tutorial);
    assert.equal(tutorial.step, 'initial_install');

    // Enquanto instala, mantém etapa; ao concluir instalação inicial, avança automaticamente
    tutorial = syncTutorialWithSnapshot(tutorial, engine.getSnapshot());
    assert.equal(tutorial.step, 'initial_install');

    advanceMinutes(engine, 8);
    tutorial = syncTutorialWithSnapshot(tutorial, engine.getSnapshot());
    assert.equal(tutorial.step, 'production_line');

    // Avança para operadores -> inspecionar funcionário -> investigar -> manutenção -> 1ª venda -> sistemas futuros
    tutorial = advanceTutorialStep(tutorial);
    assert.equal(tutorial.step, 'employees_intro');
    tutorial = recordTutorialSignal(tutorial, 'inspectedEmployee');
    tutorial = syncTutorialWithSnapshot(tutorial, engine.getSnapshot());
    assert.equal(tutorial.step, 'investigate_action');

    tutorial = recordTutorialSignal(tutorial, 'completedInvestigation');
    tutorial = syncTutorialWithSnapshot(tutorial, engine.getSnapshot());
    assert.equal(tutorial.step, 'basic_maintenance');

    tutorial = recordTutorialSignal(tutorial, 'triggeredMaintenance');
    tutorial = syncTutorialWithSnapshot(tutorial, engine.getSnapshot());
    assert.equal(tutorial.step, 'first_sale_delivery');

    engine.orders[0].completedAtMin = 120;
    tutorial = syncTutorialWithSnapshot(tutorial, engine.getSnapshot());
    assert.equal(tutorial.step, 'admin_unlocks');

    // Dispensar a qualquer momento nunca bloqueia o fluxo
    const dismissed = dismissTutorial(createInitialTutorialState());
    assert.equal(dismissed.step, 'completed');
    assert.equal(getActiveTutorialContent(dismissed), null);
  });

  it('instalação inicial começa progressiva nas três máquinas e passa a produzir ao concluir', () => {
    const engine = new SimulationEngine();
    const initial = engine.getSnapshot();

    assert.equal(initial.machines.press.status, 'ADJUSTING');
    assert.ok(initial.machines.press.installRemainingMin > 0);
    assert.equal(initial.machines.assembly.status, 'ADJUSTING');
    assert.ok(initial.machines.assembly.installRemainingMin > 0);
    assert.equal(initial.machines.packaging.status, 'ADJUSTING');
    assert.ok(initial.machines.packaging.installRemainingMin > 0);

    // Após ~4 min, prensa (3 min) já terminou mas empacotadora (7 min) ainda instala
    advanceMinutes(engine, 4);
    const mid = engine.getSnapshot();
    assert.equal(mid.machines.press.installRemainingMin, 0);
    assert.ok(mid.machines.packaging.installRemainingMin > 0);

    // Após 12 min totais, todas instaladas e linha em operação/produção
    advanceMinutes(engine, 10);
    const ready = engine.getSnapshot();
    assert.equal(ready.machines.press.installRemainingMin, 0);
    assert.equal(ready.machines.assembly.installRemainingMin, 0);
    assert.equal(ready.machines.packaging.installRemainingMin, 0);
    assert.ok(ready.machines.press.totalProcessed > 0);
  });

  it('Observar e Conversar entregam InvestigationFinding completo em todas as máquinas com operador', () => {
    const engine = new SimulationEngine();
    advanceMinutes(engine, 9);

    const captured: InvestigationFinding[] = [];
    engine.callbacks = {
      onFindingComplete: (finding) => {
        if (finding) captured.push(finding);
      },
    };

    const machineIds: MachineId[] = ['press', 'assembly', 'packaging'];
    for (const machineId of machineIds) {
      const assignedEmp = engine.management.employees.find(
        (e) => e.active && e.shift === 1 && e.assignedMachineId === machineId
      );
      assert.ok(assignedEmp, `${machineId} deve possuir operador designado no Turno 1`);

      engine.startInvestigation(machineId, 'observe');
      assert.ok(engine.activeInvestigation);
      assert.equal(engine.activeInvestigation?.machineId, machineId);
      const remainingObserve =
        (engine.activeInvestigation?.durationMin ?? 0) -
        (engine.activeInvestigation?.elapsedMin ?? 0);
      assert.ok(remainingObserve > 0);
      advanceMinutes(engine, 7);

      const observeFinding = captured.find(
        (f) => f.machineId === machineId && f.tool === 'observe'
      );
      assert.ok(observeFinding, `Observar deve gerar finding em ${machineId}`);
      assert.ok(observeFinding.title.length > 0);
      assert.ok(observeFinding.summary.length > 0);
      assert.ok(observeFinding.details.length > 0);

      engine.startInvestigation(machineId, 'talk');
      assert.ok(engine.activeInvestigation);
      assert.equal(engine.activeInvestigation?.tool, 'talk');
      const remainingTalk =
        (engine.activeInvestigation?.durationMin ?? 0) -
        (engine.activeInvestigation?.elapsedMin ?? 0);
      assert.ok(remainingTalk > 0);
      advanceMinutes(engine, 7);

      const talkFinding = captured.find(
        (f) => f.machineId === machineId && f.tool === 'talk'
      );
      assert.ok(talkFinding, `Conversar deve gerar finding em ${machineId}`);
      assert.ok(talkFinding.title.length > 0);
      assert.ok(talkFinding.summary.length > 0);
      assert.ok(talkFinding.details.length > 0);
    }
  });

  it('manutenção básica funciona no Turno 1 enquanto recursos avançados seguem bloqueados', () => {
    const engine = new SimulationEngine();
    advanceMinutes(engine, 8);

    const snap = engine.getSnapshot();
    const unlocks = getPlayerUnlockState(snap, { isAuditorMode: false });

    assert.equal(unlocks.basicMaintenanceUnlocked, true);
    assert.equal(unlocks.advancedMachineActionsUnlocked, false);
    assert.equal(unlocks.proposalsUnlocked, false);
    assert.equal(unlocks.dockUnlocked, false);
    assert.equal(unlocks.directivesUnlocked, false);
    assert.equal(unlocks.rdAndProductSwitchUnlocked, false);
    assert.equal(unlocks.structurePlotsUnlocked, false);

    engine.applyIntervention('press', 'maintenance');
    const afterMaint = engine.getSnapshot();
    assert.equal(afterMaint.machines.press.status, 'MAINTENANCE');
    assert.ok(afterMaint.machines.press.downtimeRemainingMin >= 30);
  });

  it('exibe orçamento inicial de R$ 18.000, meta comercial 40 un. até 12:30 e receita real da 1ª venda', () => {
    const engine = new SimulationEngine();
    const initial = engine.getSnapshot();

    assert.equal(initial.management.cash, 18000);
    assert.equal(initial.orders[0].name, 'Pedido #104');
    assert.equal(initial.orders[0].targetUnits, 40);
    assert.equal(formatShiftTime(initial.orders[0].deadlineMin), '12:30');

    const cashBeforeSale = engine.management.cash;
    const prevUnlocks = getPlayerUnlockState(initial, { isAuditorMode: false });

    // Conclui produção suficiente para fechar o Pedido #104 no motor
    (engine as unknown as { goodPacked: number }).goodPacked = 40;
    advanceMinutes(engine, 1);

    const afterOrder = engine.getSnapshot();
    assert.ok(afterOrder.orders[0].completedAtMin !== null);
    assert.ok((afterOrder.orders[0].saleRevenue ?? 0) > 0);
    assert.ok(afterOrder.management.cash > cashBeforeSale);
    assert.ok(
      afterOrder.management.ledger.some(
        (entry) => entry.category === 'revenue' && entry.amount > 0
      )
    );

    const nextUnlocks = getPlayerUnlockState(afterOrder, { isAuditorMode: false });
    assert.equal(nextUnlocks.dockUnlocked, true);
    const notices = detectNewlyUnlockedNotices(prevUnlocks, nextUnlocks);
    assert.ok(notices.some((n) => n.key === 'dockUnlocked'));
  });
});
