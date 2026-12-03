import test from 'node:test';
import assert from 'node:assert/strict';
import { hitTestPickTargets, PickTargetLike } from './picking';

interface NamedTarget extends PickTargetLike {
  id: string;
}

test('touch picking expands narrow worker hitbox so slightly off-center mobile taps still hit', () => {
  const worker: NamedTarget = {
    id: 'w-op1',
    kind: 'worker',
    bounds: { minX: 192, minY: 180, maxX: 208, maxY: 220 }, // 16x40 visual box, center (200, 200)
  };

  // 26px à direita do centro está fora do retângulo visual (maxX=208), mas dentro do mínimo touch 62px (cx ± 31)
  const hitTouch = hitTestPickTargets([worker], 226, 202, { isTouchViewport: true });
  assert.equal(hitTouch?.id, 'w-op1');

  // Fora até da margem touch (40px à direita) retorna null
  const missTouch = hitTestPickTargets([worker], 242, 202, { isTouchViewport: true });
  assert.equal(missTouch, null);
});

test('priority order chooses worker/employee over overlapping machine and machine over hall_slot', () => {
  const hall: NamedTarget = {
    id: 'hall-1',
    kind: 'hall_slot',
    bounds: { minX: 80, minY: 80, maxX: 320, maxY: 320 },
  };
  const machine: NamedTarget = {
    id: 'm-press',
    kind: 'machine',
    bounds: { minX: 150, minY: 150, maxX: 250, maxY: 250 },
  };
  const employee: NamedTarget = {
    id: 'emp-sup',
    kind: 'employee',
    bounds: { minX: 190, minY: 175, maxX: 214, maxY: 225 },
  };

  const hitPerson = hitTestPickTargets([hall, machine, employee], 202, 200, {
    isTouchViewport: true,
  });
  assert.equal(hitPerson?.id, 'emp-sup');

  const hitMachine = hitTestPickTargets([hall, machine], 170, 170, {
    isTouchViewport: true,
  });
  assert.equal(hitMachine?.id, 'm-press');
});

test('near-center tie-breaking prefers closest target within same kind', () => {
  const leftWorker: NamedTarget = {
    id: 'w-left',
    kind: 'worker',
    bounds: { minX: 90, minY: 180, maxX: 110, maxY: 220 },
  };
  const rightWorker: NamedTarget = {
    id: 'w-right',
    kind: 'worker',
    bounds: { minX: 130, minY: 180, maxX: 150, maxY: 220 },
  };

  const pickedLeft = hitTestPickTargets([leftWorker, rightWorker], 108, 200, {
    isTouchViewport: true,
  });
  assert.equal(pickedLeft?.id, 'w-left');

  const pickedRight = hitTestPickTargets([leftWorker, rightWorker], 132, 200, {
    isTouchViewport: true,
  });
  assert.equal(pickedRight?.id, 'w-right');
});

test('touch viewport grants wider off-center margin for workers than desktop pointer', () => {
  const emp: NamedTarget = {
    id: 'emp-1',
    kind: 'employee',
    bounds: { minX: 192, minY: 180, maxX: 208, maxY: 220 }, // center (200, 200)
  };

  // At x=230 (30px right of center), touch hits via expanded 64px minW (cx ± 32) while desktop pointer misses
  assert.equal(hitTestPickTargets([emp], 230, 200, { isTouchViewport: true })?.id, 'emp-1');
  assert.equal(hitTestPickTargets([emp], 230, 200, { isTouchViewport: false }), null);
});

