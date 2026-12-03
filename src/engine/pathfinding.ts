/**
 * Navegação espacial por corredores e obstáculos físicos da fábrica.
 * Evita que empilhadeiras e funcionários atravessem máquinas, estantes ou paredes
 * e garante rotação suave e aceleração/desaceleração coerentes sem distorcer o tempo de turno.
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface RectObstacle {
  id: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Obstáculos físicos reais das máquinas/esteiras (mantendo o corredor central y=5.46 e postos livres). */
export const FACTORY_FLOOR_OBSTACLES: RectObstacle[] = [
  // Estantes de fundo do almoxarifado
  { id: 'racks', minX: 0.16, minY: 0.35, maxX: 1.1, maxY: 2.3 },
  // Prensa P-01 (operador fica na frente em y=4.3)
  { id: 'press', minX: 2.1, minY: 1.65, maxX: 3.95, maxY: 3.45 },
  // Esteira 1 (trecho elevado entre P-01 e M-02)
  { id: 'belt1', minX: 4.25, minY: 2.55, maxX: 5.5, maxY: 3.15 },
  // Montagem M-02 (operador fica em y=4.2)
  { id: 'assembly', minX: 5.95, minY: 1.65, maxX: 8.35, maxY: 3.55 },
  // Bancada de manutenção
  { id: 'maint_bench', minX: 10.1, minY: 0.55, maxX: 11.7, maxY: 1.95 },
  // Embalagem E-03 (operador fica em y=8.6)
  { id: 'packaging', minX: 6.65, minY: 6.25, maxX: 8.95, maxY: 8.15 },
];

/** Pontos de corredor (malha ortogonal coerente com a planta, toda aresta livre de obstáculos). */
const CORRIDOR_NODES: Point2D[] = [
  // Corredor horizontal central (y = 5.46)
  { x: 1.48, y: 5.46 }, // 0: Entrada do almoxarifado
  { x: 3.55, y: 5.46 }, // 1: Baia da empilhadeira / frente Prensa
  { x: 4.92, y: 5.46 }, // 2: Cruzamento central (entre P-01 e M-02)
  { x: 6.15, y: 5.46 }, // 3: Frente Montagem
  { x: 9.55, y: 5.46 }, // 4: Cruzamento leste (corredor Manutenção <-> Expedição)

  // Corredor oeste (Almoxarifado)
  { x: 1.48, y: 3.35 }, // 5: Almoxarifado geral / entrada P-01
  { x: 1.48, y: 4.45 }, // 6: Corredor oeste intermediário

  // Corredor central norte-sul (entre Prensa e Montagem)
  { x: 4.92, y: 3.95 }, // 7: Passagem central P-01 <-> M-02
  { x: 4.92, y: 1.25 }, // 8: Topo norte

  // Corredor leste norte-sul (x = 9.55)
  { x: 9.55, y: 3.85 }, // 9: Fundo leste Montagem / Manutenção
  { x: 9.55, y: 7.45 }, // 10: Acesso Expedição / Saída Embalagem
  { x: 9.55, y: 9.35 }, // 11: Doca / Caminhão

  // Corredor transversal centro-sul (x = 5.75) e contorno sul da Embalagem
  { x: 5.75, y: 5.46 }, // 12: Cruzamento passarela
  { x: 5.75, y: 7.45 }, // 13: Frente ala apoio / acesso sul
  { x: 5.75, y: 9.15 }, // 14: Calçada sul oeste
  { x: 9.55, y: 9.15 }, // 15: Calçada sul leste (contorna E-03 sem atravessá-la)
];

const CORRIDOR_EDGES: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 12],
  [12, 4],
  [0, 6],
  [6, 5],
  [2, 7],
  [7, 8],
  [4, 9],
  [4, 10],
  [10, 11],
  [12, 13],
  [13, 14],
  [14, 15],
  [15, 11],
  [15, 10],
];

function segmentIntersectsRect(a: Point2D, b: Point2D, r: RectObstacle, margin: number): boolean {
  const minX = r.minX - margin;
  const maxX = r.maxX + margin;
  const minY = r.minY - margin;
  const maxY = r.maxY + margin;

  const aInside = a.x >= minX && a.x <= maxX && a.y >= minY && a.y <= maxY;
  const bInside = b.x >= minX && b.x <= maxX && b.y >= minY && b.y <= maxY;
  if (aInside || bInside) return false;

  const steps = 10;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    if (px >= minX && px <= maxX && py >= minY && py <= maxY) {
      return true;
    }
  }
  return false;
}

export function isDirectPathClear(a: Point2D, b: Point2D, margin = 0.1): boolean {
  for (let i = 0; i < FACTORY_FLOOR_OBSTACLES.length; i++) {
    if (segmentIntersectsRect(a, b, FACTORY_FLOOR_OBSTACLES[i], margin)) {
      return false;
    }
  }
  return true;
}

/**
 * Calcula o próximo waypoint imediato para ir de `from` a `to` respeitando corredores
 * e evitando atravessar o corpo físico das máquinas.
 */
export function getNextCorridorWaypoint(
  from: Point2D,
  to: Point2D,
  margin = 0.1
): Point2D {
  const directDist = Math.hypot(to.x - from.x, to.y - from.y);
  if (directDist <= 0.9 || isDirectPathClear(from, to, margin)) {
    return to;
  }

  const n = CORRIDOR_NODES.length;
  let startIdx = 0;
  let endIdx = 0;
  let bestStartScore = Infinity;
  let bestEndScore = Infinity;

  for (let i = 0; i < n; i++) {
    const node = CORRIDOR_NODES[i];
    const dStart = Math.hypot(node.x - from.x, node.y - from.y);
    const clearStart = isDirectPathClear(from, node, margin * 0.5) ? 0 : 8;
    if (dStart + clearStart < bestStartScore) {
      bestStartScore = dStart + clearStart;
      startIdx = i;
    }
    const dEnd = Math.hypot(node.x - to.x, node.y - to.y);
    const clearEnd = isDirectPathClear(node, to, margin * 0.5) ? 0 : 8;
    if (dEnd + clearEnd < bestEndScore) {
      bestEndScore = dEnd + clearEnd;
      endIdx = i;
    }
  }

  if (startIdx === endIdx) {
    const node = CORRIDOR_NODES[startIdx];
    return Math.hypot(node.x - from.x, node.y - from.y) <= 0.25 ? to : node;
  }

  const adj: Array<Array<{ to: number; w: number }>> = Array.from({ length: n }, () => []);
  for (const [u, v] of CORRIDOR_EDGES) {
    const w = Math.hypot(
      CORRIDOR_NODES[u].x - CORRIDOR_NODES[v].x,
      CORRIDOR_NODES[u].y - CORRIDOR_NODES[v].y
    );
    adj[u].push({ to: v, w });
    adj[v].push({ to: u, w });
  }

  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const visited = new Array<boolean>(n).fill(false);
  dist[startIdx] = 0;

  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === endIdx) break;
    visited[u] = true;
    for (const edge of adj[u]) {
      const nd = dist[u] + edge.w;
      if (nd < dist[edge.to]) {
        dist[edge.to] = nd;
        prev[edge.to] = u;
      }
    }
  }

  const path: number[] = [];
  let cur = endIdx;
  while (cur !== -1) {
    path.push(cur);
    if (cur === startIdx) break;
    cur = prev[cur];
  }
  path.reverse();

  if (path.length === 0) return to;
  for (let p = path.length - 1; p >= 0; p--) {
    const wp = CORRIDOR_NODES[path[p]];
    if (Math.hypot(wp.x - from.x, wp.y - from.y) > 0.25 && isDirectPathClear(from, wp, margin * 0.5)) {
      return wp;
    }
  }
  const nextIdx = path.length > 1 ? path[1] : path[0];
  const nextWp = CORRIDOR_NODES[nextIdx];
  return Math.hypot(nextWp.x - from.x, nextWp.y - from.y) > 0.25 ? nextWp : to;
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function shortestAngleDiff(fromRad: number, toRad: number): number {
  return normalizeAngle(toRad - fromRad);
}

/**
 * Avança um pedestre pelo piso respeitando corredores, virando suavemente antes de seguir.
 */
export function stepCorridorWalker(params: {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facingAngle: number;
  walkCycle: number;
  maxSpeed: number;
  dt: number;
}): {
  x: number;
  y: number;
  facingAngle: number;
  walkCycle: number;
  arrived: boolean;
} {
  const { x, y, targetX, targetY, maxSpeed, dt } = params;
  const maxStep = maxSpeed * dt;
  const finalDist = Math.hypot(targetX - x, targetY - y);
  if (finalDist <= Math.max(0.18, maxStep)) {
    return {
      x: targetX,
      y: targetY,
      facingAngle: params.facingAngle,
      walkCycle: params.walkCycle,
      arrived: true,
    };
  }

  const waypoint = getNextCorridorWaypoint({ x, y }, { x: targetX, y: targetY }, 0.1);
  const dx = waypoint.x - x;
  const dy = waypoint.y - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 0.04) {
    const reachedEnd = Math.hypot(targetX - waypoint.x, targetY - waypoint.y) <= 0.2;
    return {
      x: waypoint.x,
      y: waypoint.y,
      facingAngle: params.facingAngle,
      walkCycle: params.walkCycle,
      arrived: reachedEnd,
    };
  }

  const desiredAngle = Math.atan2(dy, dx);
  const angleErr = shortestAngleDiff(params.facingAngle, desiredAngle);
  const turnRate = 16 * dt;
  const nextAngle =
    Math.abs(angleErr) <= turnRate
      ? desiredAngle
      : normalizeAngle(params.facingAngle + Math.sign(angleErr) * turnRate);

  const alignmentFactor = Math.max(0.72, Math.cos(Math.min(Math.PI * 0.45, Math.abs(angleErr))));
  const step = Math.min(dist, maxStep * alignmentFactor);
  const nx = x + (dx / dist) * step;
  const ny = y + (dy / dist) * step;
  const newFinalDist = Math.hypot(targetX - nx, targetY - ny);

  return {
    x: nx,
    y: ny,
    facingAngle: nextAngle,
    walkCycle: (params.walkCycle + step * 3.8) % (Math.PI * 20),
    arrived: newFinalDist <= 0.18,
  };
}

/**
 * Avança a empilhadeira com aceleração, desaceleração, giro coerente e corredores.
 */
export function stepSteeredForklift(params: {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  headingAngle: number;
  speed: number;
  wheelPhase: number;
  maxSpeed: number;
  dt: number;
  avoidObstacles?: boolean;
}): {
  x: number;
  y: number;
  headingAngle: number;
  speed: number;
  wheelPhase: number;
  dx: number;
  dy: number;
  arrived: boolean;
} {
  const { x, y, targetX, targetY, maxSpeed, dt } = params;
  const maxStep = maxSpeed * dt;
  const finalDist = Math.hypot(targetX - x, targetY - y);
  if (finalDist <= Math.max(0.2, maxStep)) {
    return {
      x: targetX,
      y: targetY,
      headingAngle: params.headingAngle,
      speed: 0,
      wheelPhase: params.wheelPhase,
      dx: targetX - x,
      dy: targetY - y,
      arrived: true,
    };
  }

  const waypoint =
    params.avoidObstacles === false
      ? { x: targetX, y: targetY }
      : getNextCorridorWaypoint({ x, y }, { x: targetX, y: targetY }, 0.12);

  const dx = waypoint.x - x;
  const dy = waypoint.y - y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 0.04) {
    const reachedEnd = Math.hypot(targetX - waypoint.x, targetY - waypoint.y) <= 0.22;
    return {
      x: waypoint.x,
      y: waypoint.y,
      headingAngle: params.headingAngle,
      speed: params.speed,
      wheelPhase: params.wheelPhase,
      dx: 0,
      dy: 0,
      arrived: reachedEnd,
    };
  }

  const desiredAngle = Math.atan2(dy, dx);
  const angleErr = shortestAngleDiff(params.headingAngle, desiredAngle);
  const maxTurn = 12 * dt;
  const nextHeading =
    Math.abs(angleErr) <= maxTurn
      ? desiredAngle
      : normalizeAngle(params.headingAngle + Math.sign(angleErr) * maxTurn);

  const cornerBrake = Math.max(0.7, Math.cos(Math.min(Math.PI * 0.45, Math.abs(angleErr))));
  const approachBrake = finalDist < 0.75 ? Math.max(0.62, finalDist / 0.75) : 1;
  const targetSpeed = maxSpeed * cornerBrake * approachBrake;

  const accel = maxSpeed * 8.5;
  const baseSpeed = Math.max(maxSpeed * 0.55, params.speed);
  const nextSpeed =
    baseSpeed < targetSpeed
      ? Math.min(targetSpeed, baseSpeed + accel * dt)
      : Math.max(targetSpeed, baseSpeed - accel * dt);

  const step = Math.min(dist, Math.max(0.12 * dt, nextSpeed * dt));
  const nx = x + (dx / dist) * step;
  const ny = y + (dy / dist) * step;
  const newFinalDist = Math.hypot(targetX - nx, targetY - ny);

  return {
    x: nx,
    y: ny,
    headingAngle: nextHeading,
    speed: nextSpeed,
    wheelPhase: (params.wheelPhase + step * 5.2) % (Math.PI * 20),
    dx,
    dy,
    arrived: newFinalDist <= 0.2,
  };
}
