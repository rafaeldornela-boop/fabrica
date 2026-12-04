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

/** Obstáculos físicos reais das máquinas/esteiras (corredores oeste x=1.48, norte y=1.25, sul y=9.05 e leste x=9.45 livres). */
export const FACTORY_FLOOR_OBSTACLES: RectObstacle[] = [
  // Estantes de fundo do almoxarifado
  { id: 'racks', minX: 0.12, minY: 0.30, maxX: 1.15, maxY: 2.35 },
  // Prensa P-01 + painel elétrico frontal (operador fica em y=4.3)
  { id: 'press', minX: 1.96, minY: 1.96, maxX: 3.66, maxY: 3.90 },
  // Esteira 1 (trecho elevado entre P-01 e M-02)
  { id: 'belt1', minX: 3.60, minY: 2.38, maxX: 6.02, maxY: 3.22 },
  // Montagem M-02 + painel frontal (operador fica em y=4.2)
  { id: 'assembly', minX: 6.16, minY: 2.00, maxX: 8.26, maxY: 4.06 },
  // Caixa de refugo entre P-01 e M-02
  { id: 'scrap_bin', minX: 5.52, minY: 4.02, maxX: 6.38, maxY: 4.86 },
  // Esteira 2 (ligando saída da Montagem M-02 até entrada da Embalagem E-03)
  { id: 'belt2', minX: 7.58, minY: 3.55, maxX: 8.42, maxY: 6.42 },
  // Bancada de manutenção na parede nordeste
  { id: 'maint_bench', minX: 10.05, minY: 0.50, maxX: 11.75, maxY: 2.00 },
  // Baia Principal (linhas paralelas instaláveis, bloco sudoeste entre os corredores)
  { id: 'bay_main', minX: 1.95, minY: 5.85, maxX: 4.95, maxY: 8.67 },
  // Embalagem E-03 (operador fica em y=8.6)
  { id: 'packaging', minX: 6.72, minY: 6.38, maxX: 9.00, maxY: 8.22 },
];

/** Pontos de corredor livres de qualquer obstáculo físico da planta. */
export const CORRIDOR_NODES: Point2D[] = [
  // Corredor norte (y = 1.25, atrás de P-01 e M-02)
  { x: 1.48, y: 1.25 }, // 0: Canto noroeste
  { x: 4.92, y: 1.25 }, // 1: Norte central
  { x: 9.45, y: 1.25 }, // 2: Topo corredor leste (Manutenção)

  // Corredor oeste (x = 1.48, Almoxarifado)
  { x: 1.48, y: 3.35 }, // 3: Almoxarifado / entrada P-01
  { x: 1.48, y: 4.55 }, // 4: Corredor oeste intermediário
  { x: 1.48, y: 5.46 }, // 5: Cruzamento oeste-central

  // Trecho oeste-central (y = 5.46, encerra a oeste da Esteira 2)
  { x: 3.55, y: 5.46 }, // 6: Baia da empilhadeira / frente Prensa
  { x: 4.92, y: 5.46 }, // 7: Cruzamento central
  { x: 5.15, y: 5.46 }, // 8: Entroncamento conector centro-sul
  { x: 6.75, y: 5.46 }, // 9: Bolsão oeste da Esteira 2

  // Entradas dianteiras para P-01 e M-02
  { x: 4.92, y: 4.15 }, // 10: Frente Prensa / saída Esteira 1
  { x: 6.75, y: 4.45 }, // 11: Frente Montagem (entre refugo e Esteira 2)

  // Corredores oeste-sul e centro-sul (contornam E-03 pelo oeste e sul)
  { x: 1.48, y: 7.45 }, // 12: Oeste ala apoio
  { x: 1.48, y: 9.05 }, // 13: Sudoeste
  { x: 5.15, y: 7.45 }, // 14: Acesso ala apoio / oeste E-03
  { x: 5.15, y: 9.05 }, // 15: Sul oeste
  { x: 7.80, y: 9.05 }, // 16: Sul frente E-03

  // Corredor leste contínuo (x = 9.45, livre de E-02 e E-03)
  { x: 9.45, y: 3.85 }, // 17: Bancada de peças / Manutenção
  { x: 9.45, y: 5.46 }, // 18: Cruzamento leste (acesso às expansões leste)
  { x: 9.45, y: 7.45 }, // 19: Acesso Expedição / saída Embalagem
  { x: 9.45, y: 9.05 }, // 20: Sudeste
  { x: 9.55, y: 9.35 }, // 21: Doca / Caminhão

  // Prolongamento corredor principal para alas de expansão (Ala 1+)
  { x: 11.45, y: 5.46 }, // 22: Saída corredor leste para galpões expandidos
];

export const CORRIDOR_EDGES: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [0, 3],
  [3, 4],
  [4, 5],
  [5, 12],
  [12, 13],
  [5, 6],
  [6, 7],
  [7, 8],
  [8, 9],
  [7, 10],
  [9, 11],
  [8, 14],
  [14, 15],
  [13, 15],
  [15, 16],
  [16, 20],
  [2, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [20, 21],
  [18, 22],
];

export function isPointInsideObstacle(
  p: Point2D,
  margin = 0.06,
  obstacles: readonly RectObstacle[] = FACTORY_FLOOR_OBSTACLES
): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    const r = obstacles[i];
    if (
      p.x >= r.minX - margin &&
      p.x <= r.maxX + margin &&
      p.y >= r.minY - margin &&
      p.y <= r.maxY + margin
    ) {
      return true;
    }
  }
  return false;
}

export function clampPointOutsideObstacles(
  p: Point2D,
  margin = 0.1,
  obstacles: readonly RectObstacle[] = FACTORY_FLOOR_OBSTACLES
): Point2D {
  let x = p.x;
  let y = p.y;
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (let i = 0; i < obstacles.length; i++) {
      const r = obstacles[i];
      const minX = r.minX - margin;
      const maxX = r.maxX + margin;
      const minY = r.minY - margin;
      const maxY = r.maxY + margin;
      if (x > minX && x < maxX && y > minY && y < maxY) {
        const dLeft = x - minX;
        const dRight = maxX - x;
        const dTop = y - minY;
        const dBottom = maxY - y;
        const minDist = Math.min(dLeft, dRight, dTop, dBottom);
        if (minDist === dLeft) x = minX;
        else if (minDist === dRight) x = maxX;
        else if (minDist === dTop) y = minY;
        else y = maxY;
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  return { x, y };
}

function segmentIntersectsRect(a: Point2D, b: Point2D, r: RectObstacle, margin: number): boolean {
  const minX = r.minX - margin;
  const maxX = r.maxX + margin;
  const minY = r.minY - margin;
  const maxY = r.maxY + margin;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };

  if (
    clip(-dx, a.x - minX) &&
    clip(dx, maxX - a.x) &&
    clip(-dy, a.y - minY) &&
    clip(dy, maxY - a.y)
  ) {
    return t0 <= t1;
  }
  return false;
}

export function isDirectPathClear(a: Point2D, b: Point2D, margin = 0.08): boolean {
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
  margin = 0.08
): Point2D {
  const safeFrom = clampPointOutsideObstacles(from, Math.max(0.06, margin * 0.75));
  const safeTo = clampPointOutsideObstacles(to, Math.max(0.08, margin));
  if (isDirectPathClear(safeFrom, safeTo, margin)) {
    return safeTo;
  }

  const n = CORRIDOR_NODES.length;
  let startIdx = 0;
  let endIdx = 0;
  let bestStartScore = Infinity;
  let bestEndScore = Infinity;

  for (let i = 0; i < n; i++) {
    const node = CORRIDOR_NODES[i];
    const dStart = Math.hypot(node.x - safeFrom.x, node.y - safeFrom.y);
    const clearStart = isDirectPathClear(safeFrom, node, margin * 0.6) ? 0 : 12;
    if (dStart + clearStart < bestStartScore) {
      bestStartScore = dStart + clearStart;
      startIdx = i;
    }
    const dEnd = Math.hypot(node.x - safeTo.x, node.y - safeTo.y);
    const clearEnd = isDirectPathClear(node, safeTo, margin * 0.6) ? 0 : 12;
    if (dEnd + clearEnd < bestEndScore) {
      bestEndScore = dEnd + clearEnd;
      endIdx = i;
    }
  }

  if (startIdx === endIdx) {
    const node = CORRIDOR_NODES[startIdx];
    return Math.hypot(node.x - safeFrom.x, node.y - safeFrom.y) <= 0.25 ? safeTo : node;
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

  if (path.length === 0) return safeTo;
  for (let p = path.length - 1; p >= 0; p--) {
    const wp = CORRIDOR_NODES[path[p]];
    if (
      Math.hypot(wp.x - safeFrom.x, wp.y - safeFrom.y) > 0.2 &&
      isDirectPathClear(safeFrom, wp, margin * 0.6)
    ) {
      return wp;
    }
  }
  const nextIdx = path.length > 1 ? path[1] : path[0];
  const nextWp = CORRIDOR_NODES[nextIdx];
  return Math.hypot(nextWp.x - safeFrom.x, nextWp.y - safeFrom.y) > 0.2 ? nextWp : safeTo;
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

function resolveCollisionFreeStep(
  prevX: number,
  prevY: number,
  nextX: number,
  nextY: number,
  margin = 0.05
): Point2D {
  if (
    !isPointInsideObstacle({ x: nextX, y: nextY }, margin) &&
    isDirectPathClear({ x: prevX, y: prevY }, { x: nextX, y: nextY }, margin * 0.6)
  ) {
    return { x: nextX, y: nextY };
  }
  if (
    !isPointInsideObstacle({ x: nextX, y: prevY }, margin) &&
    isDirectPathClear({ x: prevX, y: prevY }, { x: nextX, y: prevY }, margin * 0.6)
  ) {
    return { x: nextX, y: prevY };
  }
  if (
    !isPointInsideObstacle({ x: prevX, y: nextY }, margin) &&
    isDirectPathClear({ x: prevX, y: prevY }, { x: prevX, y: nextY }, margin * 0.6)
  ) {
    return { x: prevX, y: nextY };
  }
  return clampPointOutsideObstacles({ x: nextX, y: nextY }, margin + 0.03);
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
  const safeStart = clampPointOutsideObstacles({ x, y }, 0.06);
  const safeTarget = clampPointOutsideObstacles({ x: targetX, y: targetY }, 0.09);
  const maxStep = maxSpeed * dt;
  const finalDist = Math.hypot(safeTarget.x - safeStart.x, safeTarget.y - safeStart.y);
  if (finalDist <= Math.max(0.18, maxStep) && isDirectPathClear(safeStart, safeTarget, 0.05)) {
    return {
      x: safeTarget.x,
      y: safeTarget.y,
      facingAngle: params.facingAngle,
      walkCycle: params.walkCycle,
      arrived: true,
    };
  }

  const waypoint = getNextCorridorWaypoint(safeStart, safeTarget, 0.08);
  const dx = waypoint.x - safeStart.x;
  const dy = waypoint.y - safeStart.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 0.04) {
    const reachedEnd =
      Math.hypot(safeTarget.x - waypoint.x, safeTarget.y - waypoint.y) <= 0.22;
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
  const rawNx = safeStart.x + (dx / dist) * step;
  const rawNy = safeStart.y + (dy / dist) * step;
  const resolved = resolveCollisionFreeStep(safeStart.x, safeStart.y, rawNx, rawNy, 0.05);
  const newFinalDist = Math.hypot(safeTarget.x - resolved.x, safeTarget.y - resolved.y);

  return {
    x: resolved.x,
    y: resolved.y,
    facingAngle: nextAngle,
    walkCycle: (params.walkCycle + step * 3.8) % (Math.PI * 20),
    arrived: newFinalDist <= 0.18 && isDirectPathClear(resolved, safeTarget, 0.04),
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
  const avoid = params.avoidObstacles !== false;
  const safeStart = avoid ? clampPointOutsideObstacles({ x, y }, 0.08) : { x, y };
  const safeTarget = avoid
    ? clampPointOutsideObstacles({ x: targetX, y: targetY }, 0.1)
    : { x: targetX, y: targetY };
  const maxStep = maxSpeed * dt;
  const finalDist = Math.hypot(safeTarget.x - safeStart.x, safeTarget.y - safeStart.y);
  if (
    finalDist <= Math.max(0.2, maxStep) &&
    (!avoid || isDirectPathClear(safeStart, safeTarget, 0.05))
  ) {
    return {
      x: safeTarget.x,
      y: safeTarget.y,
      headingAngle: params.headingAngle,
      speed: 0,
      wheelPhase: params.wheelPhase,
      dx: safeTarget.x - safeStart.x,
      dy: safeTarget.y - safeStart.y,
      arrived: true,
    };
  }

  const waypoint = avoid
    ? getNextCorridorWaypoint(safeStart, safeTarget, 0.09)
    : safeTarget;

  const dx = waypoint.x - safeStart.x;
  const dy = waypoint.y - safeStart.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 0.04) {
    const reachedEnd =
      Math.hypot(safeTarget.x - waypoint.x, safeTarget.y - waypoint.y) <= 0.24;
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
  const rawNx = safeStart.x + (dx / dist) * step;
  const rawNy = safeStart.y + (dy / dist) * step;
  const resolved = avoid
    ? resolveCollisionFreeStep(safeStart.x, safeStart.y, rawNx, rawNy, 0.07)
    : { x: rawNx, y: rawNy };
  const newFinalDist = Math.hypot(safeTarget.x - resolved.x, safeTarget.y - resolved.y);

  return {
    x: resolved.x,
    y: resolved.y,
    headingAngle: nextHeading,
    speed: nextSpeed,
    wheelPhase: (params.wheelPhase + step * 5.2) % (Math.PI * 20),
    dx,
    dy,
    arrived: newFinalDist <= 0.2 && (!avoid || isDirectPathClear(resolved, safeTarget, 0.05)),
  };
}
