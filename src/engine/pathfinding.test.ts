import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CORRIDOR_EDGES,
  CORRIDOR_NODES,
  FACTORY_FLOOR_OBSTACLES,
  getNextCorridorWaypoint,
  isDirectPathClear,
  isPointInsideObstacle,
  stepCorridorWalker,
  stepSteeredForklift,
} from './pathfinding';

test('every corridor graph edge is strictly clear of all machines and belts', () => {
  for (const [u, v] of CORRIDOR_EDGES) {
    assert.equal(
      isDirectPathClear(CORRIDOR_NODES[u], CORRIDOR_NODES[v], 0.08),
      true,
      `Edge [${u}, ${v}] intersects a physical machine/belt obstacle`
    );
  }
});

test('getNextCorridorWaypoint routes around machine obstacles instead of cutting straight across chassis', () => {
  const wp = getNextCorridorWaypoint({ x: 1.48, y: 2.6 }, { x: 9.45, y: 2.6 }, 0.08);
  assert.equal(isPointInsideObstacle(wp, 0.05), false);
  assert.equal(isDirectPathClear({ x: 1.48, y: 2.6 }, wp, 0.05), true);
});

test('stepCorridorWalker routes cleanly around machines and belt2 without ever clipping inside an obstacle', () => {
  const routes = [
    { from: { x: 2.8, y: 4.3 }, to: { x: 9.45, y: 3.85 } }, // Press -> Maint (past Belt1, Assembly, Belt2)
    { from: { x: 1.48, y: 3.15 }, to: { x: 10.22, y: 7.45 } }, // Warehouse -> Expedition (past Press, Belt2, Packaging)
    { from: { x: 7.0, y: 4.2 }, to: { x: 8.0, y: 8.6 } }, // Assembly -> Packaging (around Belt2 & Packaging)
    { from: { x: 2.8, y: 4.3 }, to: { x: 8.0, y: 8.6 } }, // Press -> Packaging
  ];

  for (const route of routes) {
    let state = {
      x: route.from.x,
      y: route.from.y,
      facingAngle: 0,
      walkCycle: 0,
    };
    let arrived = false;
    for (let i = 0; i < 320; i++) {
      const res = stepCorridorWalker({
        x: state.x,
        y: state.y,
        targetX: route.to.x,
        targetY: route.to.y,
        facingAngle: state.facingAngle,
        walkCycle: state.walkCycle,
        maxSpeed: 2.0,
        dt: 0.1,
      });
      assert.ok(Number.isFinite(res.x));
      assert.ok(Number.isFinite(res.y));
      assert.ok(Number.isFinite(res.facingAngle));
      assert.equal(
        isPointInsideObstacle({ x: res.x, y: res.y }, 0.03),
        false,
        `Walker clipped obstacle at (${res.x.toFixed(2)}, ${res.y.toFixed(2)}) on route (${route.from.x},${route.from.y})->(${route.to.x},${route.to.y})`
      );
      state = {
        x: res.x,
        y: res.y,
        facingAngle: res.facingAngle,
        walkCycle: state.walkCycle,
      };
      if (res.arrived) {
        arrived = true;
        break;
      }
    }
    assert.equal(arrived, true, `Failed to arrive on route (${route.from.x},${route.from.y})->(${route.to.x},${route.to.y})`);
    assert.ok(Math.hypot(state.x - route.to.x, state.y - route.to.y) < 0.25);
  }
});

test('stepSteeredForklift steers, avoids all obstacles including belt2, and arrives at destination', () => {
  const routes = [
    { from: { x: 3.55, y: 5.46 }, to: { x: 9.55, y: 9.15 } },
    { from: { x: 1.48, y: 3.15 }, to: { x: 10.22, y: 7.45 } },
  ];
  for (const route of routes) {
    let fk = {
      x: route.from.x,
      y: route.from.y,
      headingAngle: Math.PI,
      speed: 0,
      wheelPhase: 0,
    };
    let maxObservedSpeed = 0;
    let arrived = false;
    for (let i = 0; i < 260; i++) {
      const res = stepSteeredForklift({
        x: fk.x,
        y: fk.y,
        targetX: route.to.x,
        targetY: route.to.y,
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
      assert.equal(
        isPointInsideObstacle({ x: res.x, y: res.y }, 0.04),
        false,
        `Forklift clipped obstacle at (${res.x.toFixed(2)}, ${res.y.toFixed(2)})`
      );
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
  }
  assert.ok(FACTORY_FLOOR_OBSTACLES.some((o) => o.id === 'belt2'));
});
