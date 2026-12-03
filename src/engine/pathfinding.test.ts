import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FACTORY_FLOOR_OBSTACLES,
  getNextCorridorWaypoint,
  stepCorridorWalker,
  stepSteeredForklift,
} from './pathfinding';

test('getNextCorridorWaypoint routes around machine obstacles instead of cutting straight across chassis', () => {
  // Da frente oeste (x=1.48, y=2.6) até o corredor leste (x=9.55, y=2.6) cruzaría P-01 e M-02 em linha reta
  const wp = getNextCorridorWaypoint({ x: 1.48, y: 2.6 }, { x: 9.55, y: 2.6 }, 0.12);
  const press = FACTORY_FLOOR_OBSTACLES.find((o) => o.id === 'press')!;
  const insidePress =
    wp.x > press.minX && wp.x < press.maxX && wp.y > press.minY && wp.y < press.maxY;
  assert.equal(insidePress, false);
  // O caminho pelo corredor sai para baixo até y >= 3.35 antes de atravessar
  assert.ok(wp.y >= 3.3);
});

test('stepCorridorWalker walks cleanly along corridors without NaN and arrives at target', () => {
  let state = {
    x: 1.48,
    y: 4.9,
    facingAngle: 0,
    walkCycle: 0,
  };
  let arrived = false;
  for (let i = 0; i < 160; i++) {
    const res = stepCorridorWalker({
      x: state.x,
      y: state.y,
      targetX: 9.55,
      targetY: 7.45,
      facingAngle: state.facingAngle,
      walkCycle: state.walkCycle,
      maxSpeed: 2.0,
      dt: 0.1,
    });
    assert.ok(Number.isFinite(res.x));
    assert.ok(Number.isFinite(res.y));
    assert.ok(Number.isFinite(res.facingAngle));
    state = {
      x: res.x,
      y: res.y,
      facingAngle: res.facingAngle,
      walkCycle: res.walkCycle,
    };
    if (res.arrived) {
      arrived = true;
      break;
    }
  }
  assert.equal(arrived, true);
  assert.ok(Math.hypot(state.x - 9.55, state.y - 7.45) < 0.25);
});

test('stepSteeredForklift steers, turns, spins wheels and arrives at destination', () => {
  let fk = {
    x: 3.55,
    y: 5.46,
    headingAngle: Math.PI,
    speed: 0,
    wheelPhase: 0,
  };
  let maxObservedSpeed = 0;
  let arrived = false;
  for (let i = 0; i < 140; i++) {
    const res = stepSteeredForklift({
      x: fk.x,
      y: fk.y,
      targetX: 9.55,
      targetY: 9.15,
      headingAngle: fk.headingAngle,
      speed: fk.speed,
      wheelPhase: fk.wheelPhase,
      maxSpeed: 2.2,
      dt: 0.1,
    });
    assert.ok(Number.isFinite(res.x));
    assert.ok(Number.isFinite(res.y));
    assert.ok(Number.isFinite(res.headingAngle));
    assert.ok(Number.isFinite(res.wheelPhase));
    maxObservedSpeed = Math.max(maxObservedSpeed, res.speed);
    fk = {
      x: res.x,
      y: res.y,
      headingAngle: res.headingAngle,
      speed: res.speed,
      wheelPhase: res.wheelPhase,
    };
    if (res.arrived) {
      arrived = true;
      break;
    }
  }
  assert.equal(arrived, true);
  assert.ok(maxObservedSpeed > 0.8);
  assert.ok(fk.wheelPhase > 0);
});
