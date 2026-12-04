export interface IsoCamera {
  originX: number;
  originY: number;
  unitW: number;
  unitH: number;
  unitZ: number;
  zoom: number;
  /** Rotação do mundo (rad) em torno do pivô no plano do piso. 0 = orientação original. */
  rot?: number;
  pivotX?: number;
  pivotY?: number;
}

/** Rotaciona um ponto do piso (coordenadas de mundo) segundo a câmera. Identidade quando rot = 0. */
export function rotateWorldPoint(
  cam: IsoCamera,
  wx: number,
  wy: number
): { x: number; y: number } {
  const rot = cam.rot ?? 0;
  if (rot === 0) return { x: wx, y: wy };
  const px = cam.pivotX ?? 0;
  const py = cam.pivotY ?? 0;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const dx = wx - px;
  const dy = wy - py;
  return { x: px + dx * c - dy * s, y: py + dx * s + dy * c };
}

/** Profundidade de pintor (maior = mais perto da câmera) já considerando a rotação. */
export function viewDepth(cam: IsoCamera, wx: number, wy: number): number {
  const r = rotateWorldPoint(cam, wx, wy);
  return r.x + r.y;
}

/** Vetor de tela correspondente a um deslocamento de mundo (dx, dy), com rotação aplicada. */
export function worldVectorToScreen(
  cam: IsoCamera,
  dx: number,
  dy: number
): { x: number; y: number } {
  const rot = cam.rot ?? 0;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const rx = dx * c - dy * s;
  const ry = dx * s + dy * c;
  return { x: (rx - ry) * cam.unitW * 0.5, y: (rx + ry) * cam.unitH * 0.5 };
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export function createResponsiveCamera(
  canvasWidth: number,
  canvasHeight: number,
  panX: number,
  panY: number,
  zoomMultiplier: number,
  focusWx: number,
  focusWy: number,
  drawerRightReservePx: number,
  drawerBottomReservePx: number,
  rotationRad = 0
): IsoCamera {
  const usableW = Math.max(240, canvasWidth - drawerRightReservePx);
  const usableH = Math.max(220, canvasHeight - drawerBottomReservePx);

  const isPortrait = usableW < usableH;
  const baseScale = isPortrait
    ? Math.min(usableW / 460, usableH / 680)
    : Math.min(usableW / 860, usableH / 685);
  const minScale = isPortrait ? 0.76 : 0.78;
  const maxScale = isPortrait ? 1.32 : 1.28;
  const scale = Math.max(minScale, Math.min(maxScale, baseScale)) * zoomMultiplier;

  const unitW = 96 * scale;
  const unitH = 48 * scale;
  const unitZ = 52 * scale;

  const centerOffsetIsoX = (focusWx - focusWy) * (unitW * 0.5);
  const centerOffsetIsoY = (focusWx + focusWy) * (unitH * 0.5);

  const viewportCenterX = usableW * 0.5;
  const viewportCenterY = usableH * 0.5;

  // O ponto de foco é o pivô da rotação: permanece fixo no centro da vista ao girar.
  return {
    originX: viewportCenterX - centerOffsetIsoX + panX,
    originY: viewportCenterY - centerOffsetIsoY + panY,
    unitW,
    unitH,
    unitZ,
    zoom: scale,
    rot: rotationRad,
    pivotX: focusWx,
    pivotY: focusWy,
  };
}

export function worldToScreen(
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz = 0
): ScreenPoint {
  const r = rotateWorldPoint(cam, wx, wy);
  return {
    x: cam.originX + (r.x - r.y) * (cam.unitW * 0.5),
    y: cam.originY + (r.x + r.y) * (cam.unitH * 0.5) - wz * cam.unitZ,
  };
}

export function screenToWorldFloor(
  cam: IsoCamera,
  sx: number,
  sy: number
): { wx: number; wy: number } {
  const dx = (sx - cam.originX) / (cam.unitW * 0.5);
  const dy = (sy - cam.originY) / (cam.unitH * 0.5);
  const rx = (dx + dy) * 0.5;
  const ry = (dy - dx) * 0.5;
  const rot = cam.rot ?? 0;
  if (rot === 0) return { wx: rx, wy: ry };
  // Inversa da rotação em torno do pivô
  const px = cam.pivotX ?? 0;
  const py = cam.pivotY ?? 0;
  const c = Math.cos(-rot);
  const s = Math.sin(-rot);
  const ddx = rx - px;
  const ddy = ry - py;
  return { wx: px + ddx * c - ddy * s, wy: py + ddx * s + ddy * c };
}
