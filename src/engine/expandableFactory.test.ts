import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import {
  STARTER_BAY_BOUNDS,
  STARTER_BAY_ID,
  getFreedStarterRects,
  getMachineWorldRect,
  getOperationalBays,
  getProvisionalZones,
  rectsOverlap,
} from './factoryLayout';
import { FACTORY_FLOOR_OBSTACLES } from './pathfinding';

function advance(engine: SimulationEngine, minutes: number): void {
  engine.setSpeed(1);
  const steps = Math.ceil(minutes / 0.05);
  for (let i = 0; i < steps; i++) engine.step(0.05);
}

function rectOf(u: { wingIndex: number; gridX: number; gridY: number; footprintW: number; footprintH: number }) {
  return getMachineWorldRect(u.wingIndex, u.gridX, u.gridY, u.footprintW, u.footprintH);
}

test('baia principal está operacional desde o início e uma 4ª máquina pode ser comprada e instalada', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 80000;
  engine.management.rawMaterial = 400;

  assert.equal(Object.keys(engine.machines).length, 3);
  assert.ok(getOperationalBays(engine.management.facilities).some((b) => b.id === STARTER_BAY_ID));

  const cashBefore = engine.management.cash;
  const unit = engine.buyAuxMachine('aux_cnc_cell');
  assert.ok(unit, 'quarta máquina deve ser instalável sem expansão prévia');
  assert.equal(unit!.hallId, STARTER_BAY_ID);
  assert.equal(unit!.status, 'INSTALLING');
  assert.ok(engine.management.cash < cashBefore);

  advance(engine, 45);
  assert.equal(unit!.status, 'RUNNING');
  advance(engine, 40);
  assert.ok(unit!.totalProcessed > 0, 'a nova máquina produz');
  // As três máquinas originais seguem existindo e operando
  assert.equal(Object.keys(engine.machines).length, 3);
});

test('várias máquinas do mesmo tipo: sem sobreposição, produção simultânea e manutenção individual', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 200000;
  engine.management.rawMaterial = 2000;
  engine.management.logisticsZones.warehouseRaw = 2000;

  const units = [];
  for (let i = 0; i < 4; i++) {
    const u = engine.buyAuxMachine('aux_cnc_cell');
    assert.ok(u, `CNC #${i + 1} deve caber na baia 2x2`);
    units.push(u!);
  }
  // Baia cheia: 5ª unidade recusada
  assert.equal(engine.buyAuxMachine('aux_cnc_cell'), null);
  assert.equal(engine.buyAuxMachine('aux_cnc_cell', { hallId: STARTER_BAY_ID, gridX: 0, gridY: 0 }), null);

  // Ids e posições únicos
  assert.equal(new Set(units.map((u) => u.id)).size, 4);
  assert.equal(new Set(units.map((u) => `${u.gridX}:${u.gridY}`)).size, 4);

  // Nenhuma sobreposição física entre máquinas, nem com obstáculos fixos, e dentro da baia
  const rects = units.map(rectOf);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    assert.ok(r.x >= STARTER_BAY_BOUNDS.x && r.x + r.w <= STARTER_BAY_BOUNDS.x + STARTER_BAY_BOUNDS.w);
    assert.ok(r.y >= STARTER_BAY_BOUNDS.y && r.y + r.d <= STARTER_BAY_BOUNDS.y + STARTER_BAY_BOUNDS.d);
    for (let j = i + 1; j < rects.length; j++) assert.equal(rectsOverlap(r, rects[j]), false);
    for (const o of FACTORY_FLOOR_OBSTACLES) {
      if (o.id === 'bay_main') continue;
      assert.equal(
        rectsOverlap(r, { x: o.minX, y: o.minY, w: o.maxX - o.minX, d: o.maxY - o.minY }),
        false,
        `sobrepõe ${o.id}`
      );
    }
  }

  advance(engine, 50);
  advance(engine, 60);
  for (const u of units) {
    assert.equal(u.status === 'RUNNING' || u.status === 'NO_MATERIAL', true);
    assert.ok(u.totalProcessed > 0, `${u.code} produziu`);
  }

  // Manutenção independente por instância
  assert.equal(engine.maintainAuxMachine(units[1].id), true);
  assert.equal(units[1].status, 'MAINTENANCE');
  assert.notEqual(units[0].status, 'MAINTENANCE');
});

test('2x2 ocupa a baia inteira e impede novas instalações; sem pisar em corredores', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 200000;
  const big = engine.buyAuxMachine('aux_compact_line');
  assert.ok(big);
  assert.equal(big!.hallId, STARTER_BAY_ID);
  assert.equal(engine.buyAuxMachine('aux_cnc_cell'), null);
});

test('estado das novas máquinas sobrevive a serialização JSON (salvar/carregar) e continua simulando', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 200000;
  engine.management.rawMaterial = 1000;
  engine.management.logisticsZones.warehouseRaw = 1000;
  engine.buyAuxMachine('aux_cnc_cell');
  engine.buyAuxMachine('aux_cnc_cell');
  engine.buyAuxMachine('aux_assembly_cell');
  advance(engine, 80);

  const saved = JSON.stringify(engine.management);
  const loaded = JSON.parse(saved) as typeof engine.management;
  assert.equal(loaded.installedAuxMachines.length, 3);
  assert.equal(loaded.nextAuxMachineId, engine.management.nextAuxMachineId);

  const restored = new SimulationEngine();
  restored.management = loaded;
  const before = restored.management.installedAuxMachines.map((u) => u.totalProcessed);
  advance(restored, 40);
  restored.management.installedAuxMachines.forEach((u, i) => {
    assert.ok(u.totalProcessed >= before[i]);
    assert.equal(u.hallId, STARTER_BAY_ID);
  });
  // IDs continuam sem colisão após carregar
  const next = restored.buyAuxMachine('aux_cnc_cell');
  if (next) {
    assert.equal(
      restored.management.installedAuxMachines.filter((u) => u.id === next.id).length,
      1
    );
  }
});

test('zonas provisórias são liberadas ao construir setores definitivos; estoque de linha permanece', () => {
  const engine = new SimulationEngine();
  const early = getProvisionalZones(engine.management);
  assert.ok(early.filter((z) => !z.persistent).every((z) => z.active));
  assert.equal(getFreedStarterRects(engine.management).length, 0);

  engine.management.expansionLevel = 1; // setores definitivos migram para fora do galpão inicial
  const later = getProvisionalZones(engine.management);
  assert.ok(later.filter((z) => !z.persistent).every((z) => !z.active));
  const lineStock = later.find((z) => z.id === 'line_stock')!;
  assert.equal(lineStock.active, true);
  assert.equal(lineStock.persistent, true);
  assert.equal(getFreedStarterRects(engine.management).length, 3);
  // estoque de linha nunca é listado como espaço liberado
  for (const r of getFreedStarterRects(engine.management)) {
    assert.equal(rectsOverlap(r, lineStock.rect), false);
  }
});

test('instâncias unificadas expõem tipo, linha, posição, orientação, capacidade e estoques locais', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 120000;
  engine.management.rawMaterial = 500;
  const unit = engine.buyAuxMachine('aux_cnc_cell', {
    hallId: STARTER_BAY_ID,
    gridX: 0,
    gridY: 0,
    orientationDeg: 90,
  });
  assert.ok(unit);
  assert.equal(unit!.orientationDeg, 90);
  assert.equal(unit!.lineId, 'LINE-P1-1');
  assert.equal(unit!.capacity, 8);

  assert.equal(engine.rotateAuxMachine(unit!.id, 90), 180);
  assert.equal(unit!.orientationDeg, 180);

  const emp = engine.management.employees.find((e) => e.active);
  assert.ok(emp);
  assert.equal(engine.assignEmployeeToAuxMachine(unit!.id, emp!.id), true);

  advance(engine, 45);
  const all = engine.getAllMachineInstances();
  assert.equal(all.length, 4);
  const found = all.find((m) => m.id === unit!.id)!;
  assert.equal(found.machineType, 'aux_cnc_cell');
  assert.equal(found.assignedEmployeeId, emp!.id);
  assert.ok(found.position.x > 0 && found.position.y > 0);
  assert.ok(found.localInputStock >= 0);
});

test('serializeSaveData e restoreFromSaveData preservam máquinas novas e migram saves antigos', () => {
  const engine = new SimulationEngine();
  engine.management.cash = 150000;
  engine.management.rawMaterial = 800;
  const u1 = engine.buyAuxMachine('aux_cnc_cell')!;
  const u2 = engine.buyAuxMachine('aux_assembly_cell')!;
  advance(engine, 60);

  const save = engine.serializeSaveData();
  assert.equal(save.version, 1);
  assert.equal(save.management.installedAuxMachines.length, 2);

  // Simula save antigo sem os novos campos opcionais
  const legacySave = JSON.parse(JSON.stringify(save));
  delete legacySave.machines.press.lineId;
  delete legacySave.management.installedAuxMachines[0].capacity;
  delete legacySave.management.installedAuxMachines[0].localInputStock;

  const restored = new SimulationEngine();
  assert.equal(restored.restoreFromSaveData(legacySave), true);
  assert.equal(restored.management.installedAuxMachines.length, 2);
  assert.equal(restored.machines.press.lineId, 'LINE-1');
  assert.ok((restored.management.installedAuxMachines[0].capacity ?? 0) > 0);
  assert.equal(restored.management.installedAuxMachines[1].id, u2.id);
  assert.equal(restored.management.installedAuxMachines[0].id, u1.id);

  const before = restored.management.installedAuxMachines[0].totalProcessed;
  advance(restored, 35);
  assert.ok(restored.management.installedAuxMachines[0].totalProcessed > before);
});
