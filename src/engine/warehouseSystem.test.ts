import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import {
  STAFF_ROLE_DEFINITIONS,
  TRAINING_COURSES,
} from './factoryManagement';
import { ROLE_COMPETENCY_WEIGHTS } from './employeeEngine';
import {
  computeStorekeeperProfile,
  consumeReservedOrAvailable,
  createWarehouseRequest,
  placeWarehousePurchaseOrder,
  registerTruckReceivingOrder,
  reprioritizeWarehouseRequest,
  reserveOrWithdrawWarehouseItem,
  resolveWarehouseAlert,
  returnWarehouseItems,
  runPhysicalInventoryAudit,
  schedulePhysicalInventoryAudit,
  syncWarehouseMirrors,
} from './warehouseSystem';
import { gatherAreaQualitySignals } from './qualitySystem';
import { EmployeeState } from './types';

function advanceGameMinutes(engine: SimulationEngine, minutes: number): void {
  const start = engine.clock.elapsedMin;
  let guard = 0;
  while (engine.clock.elapsedMin - start < minutes && guard < 25000) {
    engine.step(0.4);
    guard += 1;
  }
}

function hireRole(engine: SimulationEngine, role: EmployeeState['role']): EmployeeState {
  const before = engine.management.employees.length;
  const ok = engine.hireEmployee(role, 1);
  assert.equal(ok, true, `esperava conseguir contratar ${role} no turno 1`);
  const hired = engine.management.employees[before];
  assert.ok(hired, `funcionário ${role} não encontrado após contratação`);
  return hired;
}

function makeExpertStorekeeper(sk: EmployeeState): void {
  sk.personality = 'meticulous';
  sk.experienceYears = 7;
  sk.certifications = ['Almoxarifado e controle de estoque'];
  sk.competencies = {
    ...sk.competencies,
    organization: 92,
    analysis: 88,
    quality: 86,
    technical_knowledge: 84,
    communication: 82,
    safety: 85,
  };
}

describe('Almoxarife e Almoxarifado Físico Integrados', () => {
  it('reutiliza EmployeeState e competências centrais para storekeeper sem expor % ou traços', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');

    assert.equal(sk.role, 'storekeeper');
    assert.ok(sk.competencies);
    const weights = ROLE_COMPETENCY_WEIGHTS.storekeeper;
    assert.ok((weights.organization ?? 0) > 0);
    assert.ok((weights.analysis ?? 0) > 0);
    assert.ok((weights.quality ?? 0) > 0);
    assert.ok((weights.communication ?? 0) > 0);

    const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === 'storekeeper');
    assert.ok(roleDef);
    assert.ok(!roleDef.description.includes('%'));

    const course = TRAINING_COURSES.find((c) => c.id === 'warehouse_logistics');
    assert.ok(course);
    assert.ok(!course.description.includes('%'));

    // Verifica que nenhum texto público de curso ou cargo vaza % ou personalidade
    const forbidden = /(%|mentiros|desonest|preguiços|bônus|multiplicador)/i;
    for (const def of STAFF_ROLE_DEFINITIONS) {
      assert.equal(forbidden.test(def.description), false, `vazam termos internos em ${def.role}`);
    }
    for (const c of TRAINING_COURSES) {
      assert.equal(forbidden.test(c.description), false, `vazam termos internos em ${c.id}`);
    }
  });

  it('fluxo 1-3 e 8: compra entra em trânsito, chega na doca, passa por conferência e armazenamento', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);

    const beforeAvailable = engine.management.warehouse.items.bearing.available;
    const beforeCash = engine.management.cash;

    const ok = engine.buySparePart('bearing');
    assert.equal(ok, true);
    assert.ok(engine.management.cash < beforeCash);

    // Nada entra magicamente no estoque no ato da compra
    assert.equal(engine.management.warehouse.items.bearing.available, beforeAvailable);
    assert.ok(engine.management.warehouse.items.bearing.inTransit > 0);

    const order = engine.management.warehouse.inboundOrders.at(-1);
    assert.ok(order);
    assert.equal(order.status, 'in_transit');

    advanceGameMinutes(engine, 18);

    assert.equal(order.status, 'stored');
    assert.equal(engine.management.warehouse.items.bearing.inTransit, 0);
    assert.equal(
      engine.management.warehouse.items.bearing.available,
      beforeAvailable + order.receivedGoodQty
    );
    assert.ok(
      engine.management.warehouse.history.some((h) => h.type === 'conferencia' && h.itemId === 'bearing')
    );
    assert.ok(
      engine.management.warehouse.history.some((h) => h.type === 'armazenamento' && h.itemId === 'bearing')
    );
  });

  it('fluxo 2 e 18: conferência detecta avaria e QA inspeciona general_warehouse sinalizando lote avariado', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);

    const order = placeWarehousePurchaseOrder(engine.management, 'packaging_box', 1, 0, {
      transitMin: 0.2,
      simulateDiscrepancy: 'damaged',
    });
    assert.ok(order);
    assert.ok(order.damagedQty > 0);

    advanceGameMinutes(engine, 15);

    const item = engine.management.warehouse.items.packaging_box;
    assert.ok(item.damaged > 0, 'itens avariados devem ficar segregados em damaged');
    assert.ok(
      engine.management.warehouse.alerts.some((a) => a.kind === 'damaged_inbound' && !a.resolved)
    );

    const qaSignals = gatherAreaQualitySignals(
      'general_warehouse',
      engine.management,
      engine.machines,
      engine.incident,
      engine.factoryIssues,
      null
    );
    assert.equal(qaSignals.rawMaterialSignal, true, 'QA deve detectar avaria no almoxarifado');
    assert.equal(qaSignals.evidentDefect, true);
    assert.ok(qaSignals.defectCountEstimate >= 1);
  });

  it('fluxo 4, 5 e 6: retirada, consumo na máquina e devolução de sobra restauram saldo corretamente', () => {
    const engine = new SimulationEngine();
    const before = engine.management.warehouse.items.fuse.available;
    assert.ok(before >= 2);

    const reserved = reserveOrWithdrawWarehouseItem(
      engine.management,
      'fuse',
      2,
      'reserve',
      'Mecânico João',
      'OS-001',
      5
    );
    assert.equal(reserved, 2);
    assert.equal(engine.management.warehouse.items.fuse.reserved, 2);
    assert.equal(engine.management.warehouse.items.fuse.available, before - 2);

    const consumed = consumeReservedOrAvailable(
      engine.management,
      'fuse',
      2,
      'Mecânico João',
      'E-02',
      6,
      true
    );
    assert.equal(consumed, 2);
    assert.equal(engine.management.warehouse.items.fuse.reserved, 0);
    assert.equal(engine.management.warehouse.items.fuse.physical, before - 2);

    const returned = returnWarehouseItems(
      engine.management,
      'fuse',
      1,
      'Mecânico João',
      'E-02',
      8,
      false
    );
    assert.equal(returned, 1);
    assert.equal(engine.management.warehouse.items.fuse.physical, before - 1);
    assert.equal(engine.management.warehouse.items.fuse.available, before - 1);
    assert.ok(engine.management.warehouse.history.some((h) => h.type === 'devolucao'));
  });

  it('fluxo 7 e 17: falta de caixas de papelão para produção pausa embalagem e reposição retoma', () => {
    const engine = new SimulationEngine();
    advanceGameMinutes(engine, 8);
    const wh = engine.management.warehouse;
    wh.items.packaging_box.physical = 0;
    wh.items.packaging_box.available = 0;
    wh.items.packaging_box.systemRecorded = 0;
    wh.productionPackagingBuffer = 0;
    for (let i = 0; i < 4; i += 1) {
      engine.packagingInputBuffer.push({
        id: 900 + i,
        progress: 1,
        defective: false,
        skewAngle: 0,
        productId: engine.management.currentProduct,
      });
    }

    advanceGameMinutes(engine, 4);

    assert.equal(engine.machines.packaging.status, 'NO_MATERIAL');

    // Reposição rápida chega e libera retomada
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);
    placeWarehousePurchaseOrder(engine.management, 'packaging_box', 1, engine.clock.elapsedMin, {
      transitMin: 0.3,
      simulateDiscrepancy: 'none',
    });
    for (let i = 0; i < 4; i += 1) {
      engine.packagingInputBuffer.push({
        id: 920 + i,
        progress: 1,
        defective: false,
        skewAngle: 0,
        productId: engine.management.currentProduct,
      });
    }
    advanceGameMinutes(engine, 16);

    assert.ok(wh.items.packaging_box.available > 0);
    assert.equal(engine.machines.packaging.status, 'RUNNING');
  });

  it('fluxo 9: inventário físico identifica divergência oculta, item fora do local e vencido', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);

    const lub = engine.management.warehouse.items.lubricant;
    lub.physical = 3;
    lub.available = 3;
    lub.systemRecorded = 6; // fichário desatualizado
    lub.expired = 1;
    lub.misplaced = 1;
    lub.actualZone = 'outbound_staging';

    const result = runPhysicalInventoryAudit(engine.management, sk, 15);
    assert.ok(result.divergencesFound >= 1);
    assert.equal(result.expiredFound, 1);
    assert.equal(result.misplacedFixed, 1);
    assert.equal(lub.systemRecorded, lub.physical);
    assert.equal(lub.actualZone, lub.preferredZone);
    assert.ok(engine.management.warehouse.alerts.some((a) => a.kind === 'divergence'));

    // Alerta resolvido pela gerência
    const divAlert = engine.management.warehouse.alerts.find((a) => a.kind === 'divergence');
    assert.ok(divAlert);
    const resolved = resolveWarehouseAlert(engine.management, divAlert.id, 'reconcile_ledger', 16);
    assert.equal(resolved, true);
    assert.equal(divAlert.resolved, true);
  });

  it('fluxo 10 e 16: mecânico solicita peça ao almoxarife, recebe no balcão e conclui reparo', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);
    const mech = hireRole(engine, 'mechanic');
    mech.personality = 'meticulous';
    mech.competencies = {
      ...mech.competencies,
      maintenance: 90,
      technical_knowledge: 90,
      analysis: 88,
      safety: 88,
      organization: 85,
    };

    const ticket = engine.createMaintenanceCall({
      machineId: 'press',
      source: 'player',
      priority: 'emergency',
      stopMachine: true,
      faultOverride: 'belt_slip',
    });
    assert.ok(ticket);

    advanceGameMinutes(engine, 35);

    assert.equal(ticket.stage, 'released');
    assert.equal(engine.machines.press.status, 'RUNNING');
    assert.ok(
      engine.management.warehouse.requests.some(
        (r) => r.ticketId === ticket.id && r.status === 'delivered'
      )
    );
  });

  it('fluxo 12: fila com prioridades (1..5) atende P1 antes de pedidos P4/P5 e aceita repriorização', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);

    const lowReq = createWarehouseRequest(engine.management, {
      kind: 'production_material',
      priority: 4,
      itemId: 'packaging_box',
      quantity: 10,
      originLabel: 'Embalagem E-03',
      requesterName: 'Operador E-03',
      elapsedMin: 1,
    });
    const highReq = createWarehouseRequest(engine.management, {
      kind: 'maintenance_part',
      priority: 1,
      itemId: 'belt',
      quantity: 1,
      originLabel: 'Prensa P-01',
      requesterName: 'Mecânico Carlos',
      elapsedMin: 1,
    });

    assert.equal(highReq.priority, 1);
    assert.equal(lowReq.priority, 4);

    // Avança poucos minutos: o pedido P1 é atendido antes do P4
    advanceGameMinutes(engine, 6);
    assert.ok(
      highReq.status === 'ready_for_pickup' ||
        highReq.status === 'delivered' ||
        highReq.status === 'separating' ||
        highReq.status === 'searching'
    );

    // Jogador reprioriza o pedido P4 para P1
    if (lowReq.status === 'queued') {
      const reprioOk = reprioritizeWarehouseRequest(engine.management, lowReq.id, 1);
      assert.equal(reprioOk, true);
      assert.equal(lowReq.priority, 1);
      assert.equal(lowReq.supervisorPrioritized, true);
    }
  });

  it('fluxo 13: almoxarife descuidado/desonesto pode cometer erro de separação, conferência falsa ou guardar no local errado', () => {
    const engine = new SimulationEngine();
    const sloppy = hireRole(engine, 'storekeeper');
    sloppy.personality = 'liar';
    sloppy.experienceYears = 0.3;
    sloppy.competencies = {
      ...sloppy.competencies,
      organization: 22,
      analysis: 24,
      quality: 20,
      safety: 22,
      communication: 25,
    };

    const profile = computeStorekeeperProfile(sloppy);
    const engine2 = new SimulationEngine();
    const expert = hireRole(engine2, 'storekeeper');
    makeExpertStorekeeper(expert);
    const expertProfile = computeStorekeeperProfile(expert);

    assert.ok(profile.errorChance > expertProfile.errorChance);
    assert.ok(profile.fakeCheckChance > expertProfile.fakeCheckChance);
    assert.ok(profile.misplaceChance > expertProfile.misplaceChance);
    assert.ok(profile.speedFactor < expertProfile.speedFactor);

    // Força processamento contínuo com vários pedidos para validar registro de erro ou falso check
    for (let k = 0; k < 6; k += 1) {
      placeWarehousePurchaseOrder(engine.management, 'bearing', 1, k, {
        transitMin: 0.1,
        simulateDiscrepancy: 'damaged',
      });
      createWarehouseRequest(engine.management, {
        kind: 'maintenance_part',
        priority: 2,
        itemId: 'bearing',
        quantity: 1,
        originLabel: `P-01-${k}`,
        requesterName: 'Mecânico',
        elapsedMin: k,
      });
    }

    advanceGameMinutes(engine, 30);

    const anyAnomaly =
      engine.management.warehouse.inboundOrders.some((o) => o.fakeChecked) ||
      engine.management.warehouse.requests.some((r) => r.status === 'error_wrong_part') ||
      Object.values(engine.management.warehouse.items).some((it) => it.misplaced > 0);
    assert.equal(anyAnomaly, true, 'almoxarife sem rigor deve gerar ao menos um erro operacional observável');
  });

  it('fluxo 14 e 15: empilhadeira e supervisor integram-se com movimentação e auditoria do almoxarifado', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);
    const sup = hireRole(engine, 'supervisor');
    sup.personality = 'meticulous';
    sup.competencies = {
      ...sup.competencies,
      leadership: 88,
      people_management: 85,
      analysis: 88,
      organization: 88,
    };

    // Divergência oculta + pedido P3 na fila + remessa de caminhão na doca
    engine.management.warehouse.items.bearing.systemRecorded += 4;
    const req = createWarehouseRequest(engine.management, {
      kind: 'maintenance_part',
      priority: 3,
      itemId: 'bearing',
      quantity: 1,
      originLabel: 'Prensa P-01',
      requesterName: 'Mecânico',
      elapsedMin: 1,
    });
    registerTruckReceivingOrder(engine.management, 'raw_material', 20, 20, 'Frota própria', 1, 0);

    // Agenda auditoria e verifica que ela entra como pedido
    const auditReq = schedulePhysicalInventoryAudit(engine.management, sup.name, 2);
    assert.equal(auditReq.kind, 'inventory_check');

    // Simula tempo para empilhadeira e supervisor atuarem
    engine.management.logisticsZones.receivingDockRaw = 25;
    advanceGameMinutes(engine, 25);

    syncWarehouseMirrors(engine.management);
    assert.ok(req.priority <= 3);
    assert.ok(
      engine.management.warehouse.history.length >= 2,
      'almoxarifado deve registrar histórico de movimentação e inventário'
    );
  });

  it('fluxo 16: terceirização ou medida alternativa libera peças reservadas para o chamado', () => {
    const engine = new SimulationEngine();
    const sk = hireRole(engine, 'storekeeper');
    makeExpertStorekeeper(sk);

    const before = engine.management.warehouse.items.belt.available;
    const ticket = engine.createMaintenanceCall({
      machineId: 'press',
      source: 'player',
      priority: 'emergency',
      stopMachine: true,
      faultOverride: 'belt_slip',
    });
    assert.ok(ticket);

    // Reserva manualmente como se o almoxarife já tivesse separado a peça
    const reserved = reserveOrWithdrawWarehouseItem(
      engine.management,
      'belt',
      1,
      'reserve',
      sk.name,
      ticket.targetCode,
      1
    );
    assert.equal(reserved, 1);
    createWarehouseRequest(engine.management, {
      kind: 'maintenance_part',
      priority: 1,
      itemId: 'belt',
      quantity: 1,
      originLabel: ticket.targetCode,
      requesterName: 'Mecânico',
      ticketId: ticket.id,
      machineId: 'press',
      elapsedMin: 1,
    });
    const req = engine.management.warehouse.requests.find((r) => r.ticketId === ticket.id)!;
    req.status = 'ready_for_pickup';
    req.deliveredQuantity = 1;
    assert.equal(engine.management.warehouse.items.belt.available, before - 1);

    // Terceirização cancela a solicitação interna e devolve a peça reservada ao saldo disponível
    const outsourced = engine.dispatchOutsourcedMaintenance(ticket.id);
    assert.equal(outsourced, true);
    assert.equal(req.status, 'cancelled');
    assert.equal(engine.management.warehouse.items.belt.reserved, 0);
    assert.equal(engine.management.warehouse.items.belt.available, before);
  });
});
