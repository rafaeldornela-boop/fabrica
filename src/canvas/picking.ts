export interface PickBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PickTargetLike {
  kind:
    | 'machine'
    | 'aux_machine'
    | 'hall_slot'
    | 'worker'
    | 'employee'
    | 'facility'
    | 'raw_stock'
    | 'dispatch_stock'
    | 'vehicle'
    | 'portal'
    | 'expansion_plot';
  bounds: PickBounds;
}

export interface HitTestOptions {
  isTouchViewport?: boolean;
}

const KIND_PRIORITY_PENALTY: Record<PickTargetLike['kind'], number> = {
  worker: 0,
  employee: 0,
  machine: 10,
  aux_machine: 12,
  vehicle: 14,
  portal: 15,
  raw_stock: 16,
  dispatch_stock: 16,
  expansion_plot: 22,
  facility: 24,
  hall_slot: 46,
};

function getExpandedBounds(
  target: PickTargetLike,
  isTouchViewport: boolean
): PickBounds {
  const { minX, minY, maxX, maxY } = target.bounds;
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  let minW = w;
  let minH = h;
  let extraPad = 0;

  if (target.kind === 'worker' || target.kind === 'employee') {
    minW = isTouchViewport ? 64 : 50;
    minH = isTouchViewport ? 74 : 58;
    extraPad = isTouchViewport ? 11 : 6;
  } else if (target.kind === 'machine' || target.kind === 'aux_machine') {
    minW = isTouchViewport ? 92 : 76;
    minH = isTouchViewport ? 92 : 76;
    extraPad = isTouchViewport ? 10 : 6;
  } else if (
    target.kind === 'vehicle' ||
    target.kind === 'raw_stock' ||
    target.kind === 'dispatch_stock' ||
    target.kind === 'portal'
  ) {
    minW = isTouchViewport ? 76 : 60;
    minH = isTouchViewport ? 76 : 60;
    extraPad = isTouchViewport ? 8 : 4;
  } else if (target.kind === 'facility' || target.kind === 'expansion_plot') {
    minW = isTouchViewport ? 64 : 52;
    minH = isTouchViewport ? 60 : 48;
    extraPad = isTouchViewport ? 6 : 2;
  }

  const finalW = Math.max(w + extraPad * 2, minW);
  const finalH = Math.max(h + extraPad * 2, minH);

  return {
    minX: cx - finalW * 0.5,
    maxX: cx + finalW * 0.5,
    minY: cy - finalH * 0.5,
    maxY: cy + finalH * 0.5,
  };
}

/**
 * Seleciona o alvo mais coerente sob o ponteiro/toque:
 * - Expande áreas mínimas para dedos em telas estreitas (especialmente funcionários e máquinas)
 * - Prioriza objetos em primeiro plano (pessoas > máquinas > zonas > galpão)
 * - Desempata pela proximidade normalizada ao centro visual do alvo
 */
export function hitTestPickTargets<T extends PickTargetLike>(
  targets: readonly T[],
  localX: number,
  localY: number,
  options: HitTestOptions = {}
): T | null {
  const isTouchViewport = Boolean(options.isTouchViewport);
  let best: T | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < targets.length; i += 1) {
    const t = targets[i];
    const expanded = getExpandedBounds(t, isTouchViewport);
    if (
      localX < expanded.minX ||
      localX > expanded.maxX ||
      localY < expanded.minY ||
      localY > expanded.maxY
    ) {
      continue;
    }

    const cx = (t.bounds.minX + t.bounds.maxX) * 0.5;
    const cy = (t.bounds.minY + t.bounds.maxY) * 0.5;
    const baseW = Math.max(18, t.bounds.maxX - t.bounds.minX);
    const baseH = Math.max(18, t.bounds.maxY - t.bounds.minY);
    const normDist = Math.hypot(
      (localX - cx) / (baseW * 0.5),
      (localY - cy) / (baseH * 0.5)
    );
    const pixelDist = Math.hypot(localX - cx, localY - cy);
    const priorityPenalty = KIND_PRIORITY_PENALTY[t.kind] ?? 20;

    // Bônus se o toque caiu dentro do retângulo visual exato (não apenas na margem de tolerância)
    const insideRaw =
      localX >= t.bounds.minX &&
      localX <= t.bounds.maxX &&
      localY >= t.bounds.minY &&
      localY <= t.bounds.maxY;
    const rawBonus = insideRaw ? -18 : 0;

    const score = priorityPenalty + rawBonus + normDist * 22 + pixelDist * 0.55;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }

  return best;
}
