export interface IsoCamera {
  originX: number;
  originY: number;
  unitW: number;
  unitH: number;
  unitZ: number;
  zoom: number;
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
  drawerBottomReservePx: number
): IsoCamera {
  const usableW = Math.max(240, canvasWidth - drawerRightReservePx);
  const usableH = Math.max(220, canvasHeight - drawerBottomReservePx);

  const isPortrait = usableW < usableH;
  const baseScale = isPortrait
    ? Math.min(usableW / 468, usableH / 555)
    : Math.min(usableW / 622, usableH / 445);
  const minScale = isPortrait ? 0.77 : 0.68;
  const maxScale = isPortrait ? 1.75 : 1.58;
  const scale = Math.max(minScale, Math.min(maxScale, baseScale)) * zoomMultiplier;

  const unitW = 66 * scale;
  const unitH = 33 * scale;
  const unitZ = 35 * scale;

  const centerOffsetIsoX = (focusWx - focusWy) * (unitW * 0.5);
  const centerOffsetIsoY = (focusWx + focusWy) * (unitH * 0.5);

  const viewportCenterX = usableW * 0.5;
  const viewportCenterY = usableH * 0.5;

  return {
    originX: viewportCenterX - centerOffsetIsoX + panX,
    originY: viewportCenterY - centerOffsetIsoY + panY,
    unitW,
    unitH,
    unitZ,
    zoom: scale,
  };
}

export function worldToScreen(
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz = 0
): ScreenPoint {
  return {
    x: cam.originX + (wx - wy) * (cam.unitW * 0.5),
    y: cam.originY + (wx + wy) * (cam.unitH * 0.5) - wz * cam.unitZ,
  };
}

export function screenToWorldFloor(
  cam: IsoCamera,
  sx: number,
  sy: number
): { wx: number; wy: number } {
  const dx = (sx - cam.originX) / (cam.unitW * 0.5);
  const dy = (sy - cam.originY) / (cam.unitH * 0.5);
  return {
    wx: (dx + dy) * 0.5,
    wy: (dy - dx) * 0.5,
  };
}
