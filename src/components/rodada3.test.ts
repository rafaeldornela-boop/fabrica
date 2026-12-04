import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from '../engine/simulation';
import {
  formatTalkBubbleFromFinding,
  getActionBlockState,
  getExpansionActionState,
  getFloorMigrationState,
  getObserveVisualSignals,
  getPlayerUnlockState,
  getPortalVisualState,
} from './progressionFlags';

describe('Rodada 3 — Liberação progressiva, ampliação, motivos visuais e migração de salas', () => {
  it('nenhuma função bloqueada aparece no Turno 1 antes dos respectivos marcos', () => {
    const engine = new SimulationEngine();
    const initial = engine.getSnapshot();
    const gates = getPlayerUnlockState(initial, { isAuditorMode: false });

    assert.equal(gates.basicMaintenanceUnlocked, true);
    assert.equal(gates.proposalsUnlocked, false);
    assert.equal(gates.dockUnlocked, false);
    assert.equal(gates.directivesUnlocked, false);
    assert.equal(gates.rdAndProductSwitchUnlocked, false);
    assert.equal(gates.structurePlotsUnlocked, false);
    assert.equal(gates.advancedMachineActionsUnlocked, false);

    // 1. Primeiro problema resolvido pelos funcionários -> libera Diretoria + obras + ações avançadas de máquina
    engine.management.maintenanceLogs.push({
      id: 'LOG-1',
      ticketId: 'TK-1',
      targetCode: 'P-01',
      targetName: 'Prensa P-01',
      machineId: 'press',
      source: 'operator',
      callerName: 'Marcos',
      responsibleName: 'Mecânico',
      diagnosisLabel: 'Ajuste preventivo',
      diagnosisAccurate: true,
      isFalseAlarm: false,
      workaroundUsed: false,
      partsUsed: [],
      startedAtMin: 15,
      completedAtMin: 25,
      durationMin: 10,
      outcome: 'repaired',
      reworkTriggered: false,
    });
    const afterFix = getPlayerUnlockState(engine.getSnapshot(), { isAuditorMode: false });
    assert.equal(afterFix.basicMaintenanceUnlocked, true);
    assert.equal(afterFix.proposalsUnlocked, true);
    assert.equal(afterFix.structurePlotsUnlocked, true);
    assert.equal(afterFix.advancedMachineActionsUnlocked, true);
    assert.equal(afterFix.dockUnlocked, false);
    assert.equal(afterFix.directivesUnlocked, false);
    assert.equal(afterFix.rdAndProductSwitchUnlocked, false);

    // 2. Primeira entrega -> libera Doca e Contratos
    engine.orders[0].completedAtMin = 40;
    const afterDelivery = getPlayerUnlockState(engine.getSnapshot(), { isAuditorMode: false });
    assert.equal(afterDelivery.dockUnlocked, true);
    assert.equal(afterDelivery.directivesUnlocked, false);
    assert.equal(afterDelivery.rdAndProductSwitchUnlocked, false);

    // 3. Alguns dias depois -> libera Diretrizes (Enxuta / Padrão / Reforçada)
    engine.management.companyDay = 3;
    const afterDays = getPlayerUnlockState(engine.getSnapshot(), { isAuditorMode: false });
    assert.equal(afterDays.directivesUnlocked, true);
    assert.equal(afterDays.rdAndProductSwitchUnlocked, false);

    // 4. Primeira ampliação -> libera P&D e troca de produto
    engine.management.expansionLevel = 1;
    const afterExpand = getPlayerUnlockState(engine.getSnapshot(), { isAuditorMode: false });
    assert.equal(afterExpand.rdAndProductSwitchUnlocked, true);

    // Modo auditor sempre ignora gates
    const auditorGates = getPlayerUnlockState(initial, { isAuditorMode: true });
    assert.equal(auditorGates.proposalsUnlocked, true);
    assert.equal(auditorGates.dockUnlocked, true);
    assert.equal(auditorGates.directivesUnlocked, true);
    assert.equal(auditorGates.rdAndProductSwitchUnlocked, true);
  });

  it('ampliação da fábrica: caixa suficiente aprova e inicia obra; caixa insuficiente bloqueia com déficit', () => {
    const engine = new SimulationEngine();
    const initialCost = getExpansionActionState(engine.management, 'east').cost;

    // Caixa insuficiente no lote LESTE mostra motivo financeiro e falta exata
    engine.management.cash = initialCost - 500;
    const shortState = getExpansionActionState(engine.management, 'east');
    assert.equal(shortState.isWingExpansion, true);
    assert.equal(shortState.canApprove, false);
    assert.equal(shortState.blockReason, 'cash');
    assert.equal(shortState.missingCash, 500);

    // Lotes NORTE e OESTE são distintos (setores de apoio, não ampliação de ala)
    const northState = getExpansionActionState(engine.management, 'north');
    const westState = getExpansionActionState(engine.management, 'west');
    assert.equal(northState.isWingExpansion, false);
    assert.equal(northState.blockReason, 'locked');
    assert.equal(westState.isWingExpansion, false);
    assert.equal(westState.blockReason, 'locked');

    // Caixa suficiente aprova e inicia a obra da Ala 2
    engine.management.cash = initialCost + 1000;
    const readyState = getExpansionActionState(engine.management, 'east');
    assert.equal(readyState.canApprove, true);
    assert.equal(readyState.blockReason, null);
    assert.equal(readyState.missingCash, 0);

    const ok = engine.expandFactory();
    assert.equal(ok, true);
    assert.ok(engine.management.expansionRemainingMin > 0);
  });

  it('botões desabilitados identificam motivo visual (caixa em falta vs requisito bloqueado)', () => {
    assert.deepEqual(getActionBlockState({ cash: 200, cost: 500 }), {
      disabled: true,
      reason: 'cash',
      missingCash: 300,
    });
    assert.deepEqual(getActionBlockState({ cash: 1000, cost: 500, locked: true }), {
      disabled: true,
      reason: 'locked',
      missingCash: 0,
    });
    assert.deepEqual(getActionBlockState({ cash: 800, cost: 500 }), {
      disabled: false,
      reason: null,
      missingCash: 0,
    });
  });

  it('Observar gera sinais visuais na máquina e Conversar formata resposta limpa para balão', () => {
    const engine = new SimulationEngine();
    engine.machines.press.temperature = 64;
    engine.machines.press.vibration = 3.2;
    engine.findings.press = {
      observe: {
        machineId: 'press',
        tool: 'observe',
        title: 'Tremor e calor na Prensa',
        summary: 'Carcaça quente e vibração acentuada',
        details: ['Vibração elevada no cabeçote'],
        capturedAtMin: 12,
      },
    };

    const signals = getObserveVisualSignals(engine.getSnapshot(), 'press');
    assert.equal(signals.observed, true);
    assert.equal(signals.vibration, true);
    assert.equal(signals.heat, true);
    assert.equal(signals.smoke, true);
    assert.equal(signals.healthy, false);

    const longBubble = formatTalkBubbleFromFinding({
      machineId: 'assembly',
      tool: 'talk',
      title: 'Conversa com operadora',
      summary:
        '"Desde que aumentou o ritmo o bico pneumático está soprando forte perto da garra"',
      details: [],
      capturedAtMin: 18,
    });
    assert.equal(longBubble.startsWith('"'), false);
    assert.ok(longBubble.length <= 62);
  });

  it('salas migram ao expandir/construir e portas refletem estado aberto/fechado e problemas', () => {
    const engine = new SimulationEngine();
    const t1Migration = getFloorMigrationState(engine.management);
    assert.equal(t1Migration.warehouseMigrated, false);
    assert.equal(t1Migration.workshopMigrated, false);
    assert.equal(t1Migration.dispatchMigrated, false);

    engine.management.expansionLevel = 1;
    const grownMigration = getFloorMigrationState(engine.management);
    assert.equal(grownMigration.warehouseMigrated, true);
    assert.equal(grownMigration.workshopMigrated, true);
    assert.equal(grownMigration.dispatchMigrated, true);

    engine.management.trip.active = true;
    const dispatchPortal = getPortalVisualState(engine.getSnapshot(), 'dispatch');
    assert.equal(dispatchPortal.isOpen, true);
    assert.equal(dispatchPortal.hasActivity, true);
    assert.equal(dispatchPortal.activityKind, 'truck');

    engine.management.rawMaterial = 5;
    if (engine.management.warehouse) {
      engine.management.warehouse.items.raw_material.physical = 5;
    }
    const warehousePortal = getPortalVisualState(engine.getSnapshot(), 'warehouse');
    assert.equal(warehousePortal.hasProblem, true);
  });
});
