import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createResponsiveCamera,
  rotateWorldPoint,
  screenToWorldFloor,
  viewDepth,
  worldToScreen,
} from './isoMath';
import { hitTestPickTargets } from './picking';
import { snapToNearestTurn } from './FactoryCanvas';
import { SimulationEngine } from '../engine/simulation';
import { renderFactoryDiorama } from './factoryRenderer';

const cam = (rot: number, zoom = 1) =>
  createResponsiveCamera(1000, 700, 13, -7, zoom, 5.6, 5.2, 0, 0, rot);

test('rotação de 360° retorna à posição inicial e rot=0 é identidade', () => {
  const base = worldToScreen(cam(0), 3.3, 7.1, 0.5);
  const full = worldToScreen(cam(Math.PI * 2), 3.3, 7.1, 0.5);
  assert.ok(Math.abs(base.x - full.x) < 1e-6 && Math.abs(base.y - full.y) < 1e-6);
  // 8 passos de 45° = volta completa
  let rot = 0;
  for (let i = 0; i < 8; i++) rot += Math.PI / 4;
  const stepped = worldToScreen(cam(rot), 3.3, 7.1, 0.5);
  assert.ok(Math.abs(base.x - stepped.x) < 1e-6 && Math.abs(base.y - stepped.y) < 1e-6);
  assert.deepEqual(rotateWorldPoint(cam(0), 4, 9), { x: 4, y: 9 });
  assert.ok(Math.abs(snapToNearestTurn(Math.PI * 2 - 0.1) - Math.PI * 2) < 1e-9);
  assert.equal(snapToNearestTurn(0.3), 0);
});

test('screenToWorldFloor inverte worldToScreen em qualquer ângulo e zoom (seleção correta)', () => {
  for (let deg = 0; deg < 360; deg += 15) {
    for (const zoom of [0.6, 1, 2.2]) {
      const c = cam((deg * Math.PI) / 180, zoom);
      const p = worldToScreen(c, 8.4, 2.9, 0);
      const w = screenToWorldFloor(c, p.x, p.y);
      assert.ok(Math.abs(w.wx - 8.4) < 1e-6 && Math.abs(w.wy - 2.9) < 1e-6, `deg ${deg}`);
    }
  }
});

test('zoom é independente da rotação: o ponto de foco permanece fixo no centro', () => {
  for (const deg of [0, 45, 90, 180, 270]) {
    for (const zoom of [0.7, 1.5]) {
      const p = worldToScreen(cam((deg * Math.PI) / 180, zoom), 5.6, 5.2, 0);
      assert.ok(Math.abs(p.x - (500 + 13)) < 1e-6);
      assert.ok(Math.abs(p.y - (350 - 7)) < 1e-6);
    }
  }
  const a = cam(0, 1).unitW;
  assert.equal(cam(1.2, 1).unitW, a);
});

test('profundidade de pintor gira com a câmera', () => {
  // Com rot=0 itens a sudeste são desenhados depois; com 180° a ordem inverte
  assert.ok(viewDepth(cam(0), 9, 9) > viewDepth(cam(0), 2, 2));
  assert.ok(viewDepth(cam(Math.PI), 9, 9) < viewDepth(cam(Math.PI), 2, 2));
});

function makeCtxStub(): CanvasRenderingContext2D {
  const handler: ProxyHandler<object> = {
    get(target, prop) {
      if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop === 'measureText') return () => ({ width: 20 });
      return () => undefined;
    },
    set(target, prop, value) {
      (target as Record<string | symbol, unknown>)[prop] = value;
      return true;
    },
  };
  return new Proxy({}, handler) as unknown as CanvasRenderingContext2D;
}

test('renderer completo em 8 orientações: seleção das máquinas acompanha a rotação', () => {
  (globalThis as unknown as { Image?: unknown }).Image ??= class {
    onload: null | (() => void) = null;
    src = '';
  };
  const engine = new SimulationEngine();
  engine.management.cash = 200000;
  const unit = engine.buyAuxMachine('aux_cnc_cell')!;
  assert.ok(unit);
  const ctx = makeCtxStub();
  const ui = {
    selectedEntity: null,
    hoveredEntityKey: null,
    observingMachineId: null,
    isTitleScreen: false,
    realTimeSec: 3,
    activeEnvironment: 'factory' as const,
    showExpansionLots: true,
  };
  for (let k = 0; k < 8; k++) {
    const c = createResponsiveCamera(1000, 700, 0, 0, 1, 5.6, 5.2, 0, 0, (k * Math.PI) / 4);
    const targets = renderFactoryDiorama(ctx, 1000, 700, c, engine, ui as never);
    for (const id of ['press', 'assembly', 'packaging'] as const) {
      const t = targets.find((x) => x.kind === 'machine' && x.machineId === id);
      assert.ok(t, `${id} pickável em ${k * 45}°`);
      const cx = (t!.bounds.minX + t!.bounds.maxX) / 2;
      const cy = (t!.bounds.minY + t!.bounds.maxY) / 2;
      const hit = hitTestPickTargets(targets, cx, cy, {});
      assert.ok(hit && hit.kind === 'machine' && hit.machineId === id, `clique em ${id} a ${k * 45}°`);
    }
    const auxT = targets.find((x) => x.kind === 'aux_machine' && x.auxMachineId === unit.id);
    assert.ok(auxT, `máquina instalada pickável em ${k * 45}°`);
    // O alvo da máquina fica onde a projeção rotacionada diz que ela está
    const rect = { x: 2.09, y: 6.0 };
    const proj = worldToScreen(c, rect.x + 0.6, rect.y + 0.5, 0.3);
    assert.ok(
      proj.x >= auxT!.bounds.minX - 40 && proj.x <= auxT!.bounds.maxX + 40,
      `posição de tela coerente a ${k * 45}°`
    );
  }
});
