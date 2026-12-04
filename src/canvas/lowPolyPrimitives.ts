import { IsoCamera, ScreenPoint, worldToScreen, worldVectorToScreen } from './isoMath';

export interface BoxColors {
  top: string;
  right: string; // face +X
  left: string; // face +Y
  stroke?: string;
}

export function fillPolygon(
  ctx: CanvasRenderingContext2D,
  pts: ScreenPoint[],
  fill: string,
  stroke?: string,
  lineWidth = 1
): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'miter';
    ctx.stroke();
  }
}

export function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  wz: number,
  dx: number,
  dy: number,
  dz: number,
  colors: BoxColors
): void {
  const stroke = colors.stroke;
  const rot = cam.rot ?? 0;

  if (rot === 0) {
    const p001 = worldToScreen(cam, wx, wy, wz + dz);
    const p101 = worldToScreen(cam, wx + dx, wy, wz + dz);
    const p111 = worldToScreen(cam, wx + dx, wy + dy, wz + dz);
    const p011 = worldToScreen(cam, wx, wy + dy, wz + dz);

    const p100 = worldToScreen(cam, wx + dx, wy, wz);
    const p110 = worldToScreen(cam, wx + dx, wy + dy, wz);
    const p010 = worldToScreen(cam, wx, wy + dy, wz);

    // Face esquerda (+Y, voltada para sudoeste)
    fillPolygon(ctx, [p011, p111, p110, p010], colors.left, stroke, 0.75);
    // Face direita (+X, voltada para sudeste)
    fillPolygon(ctx, [p101, p111, p110, p100], colors.right, stroke, 0.75);
    // Topo (+Z)
    fillPolygon(ctx, [p001, p101, p111, p011], colors.top, stroke, 0.75);
    return;
  }

  // Câmera rotacionada: desenha somente as faces laterais voltadas para o observador.
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const x1 = wx + dx;
  const y1 = wy + dy;
  const cxw = wx + dx * 0.5;
  const cyw = wy + dy * 0.5;
  const centerScreenX = worldToScreen(cam, cxw, cyw, wz).x;
  // [normalX, normalY, ax, ay, bx, by] (aresta da face no plano XY)
  const faces: Array<[number, number, number, number, number, number]> = [
    [1, 0, x1, wy, x1, y1],
    [-1, 0, wx, wy, wx, y1],
    [0, 1, wx, y1, x1, y1],
    [0, -1, wx, wy, x1, wy],
  ];
  for (const [nx, ny, ax, ay, bx, by] of faces) {
    if (nx * (c + s) + ny * (c - s) <= 0) continue;
    const bottomA = worldToScreen(cam, ax, ay, wz);
    const bottomB = worldToScreen(cam, bx, by, wz);
    const topA = worldToScreen(cam, ax, ay, wz + dz);
    const topB = worldToScreen(cam, bx, by, wz + dz);
    const faceCenterX = (bottomA.x + bottomB.x) * 0.5;
    fillPolygon(
      ctx,
      [topA, topB, bottomB, bottomA],
      faceCenterX >= centerScreenX ? colors.right : colors.left,
      stroke,
      0.75
    );
  }
  fillPolygon(
    ctx,
    [
      worldToScreen(cam, wx, wy, wz + dz),
      worldToScreen(cam, x1, wy, wz + dz),
      worldToScreen(cam, x1, y1, wz + dz),
      worldToScreen(cam, wx, y1, wz + dz),
    ],
    colors.top,
    stroke,
    0.75
  );
}

export function drawIsoFloorRect(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  dx: number,
  dy: number,
  wz: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.5
): void {
  const p0 = worldToScreen(cam, wx, wy, wz);
  const p1 = worldToScreen(cam, wx + dx, wy, wz);
  const p2 = worldToScreen(cam, wx + dx, wy + dy, wz);
  const p3 = worldToScreen(cam, wx, wy + dy, wz);
  fillPolygon(ctx, [p0, p1, p2, p3], fill, stroke, lineWidth);
}

export function drawIsoCylinder(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  cx: number,
  cy: number,
  wz: number,
  radius: number,
  height: number,
  topColor: string,
  sideColor: string
): void {
  const bottom = worldToScreen(cam, cx, cy, wz);
  const top = worldToScreen(cam, cx, cy, wz + height);
  const rx = radius * cam.unitW * 0.55;
  const ry = radius * cam.unitH * 0.55;

  ctx.fillStyle = sideColor;
  ctx.beginPath();
  ctx.ellipse(bottom.x, bottom.y, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(top.x - rx, top.y);
  ctx.ellipse(top.x, top.y, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 14, 20, 0.25)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.ellipse(top.x, top.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

export function drawShadowEllipse(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  cx: number,
  cy: number,
  rxWorld: number,
  ryWorld: number,
  alpha = 0.22
): void {
  const p = worldToScreen(cam, cx, cy, 0.01);
  ctx.fillStyle = `rgba(5, 8, 12, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(
    p.x,
    p.y,
    rxWorld * cam.unitW * 0.5,
    ryWorld * cam.unitH * 0.5,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
}

export function drawIsoText(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  text: string,
  color: string,
  fontSizePx = 11
): void {
  const p = worldToScreen(cam, wx, wy, 0.02);
  ctx.save();
  ctx.translate(p.x, p.y);
  // Texto no piso: eixos de mundo projetados (com rotação), mantendo leitura de cima para baixo.
  const ax = worldVectorToScreen(cam, 1, 0);
  const ay = worldVectorToScreen(cam, 0, 1);
  const k = 2 / cam.unitW;
  const flip = ax.x < 0 ? -1 : 1;
  ctx.transform(ax.x * k * flip, ax.y * k * flip, ay.x * k * flip, ay.y * k * flip, 0, 0);
  ctx.fillStyle = color;
  ctx.font = `700 ${Math.max(8, Math.round(fontSizePx * cam.zoom))}px "Barlow Condensed", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/**
 * Desenha uma caixa isométrica rotacionada no plano XY ao redor do centro `(cx, cy)`
 * com comprimento `len` ao longo de `angleRad`, largura `width` e altura `dz`.
 */
export function drawOrientedIsoBox(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  cx: number,
  cy: number,
  wz: number,
  len: number,
  width: number,
  dz: number,
  angleRad: number,
  colors: BoxColors
): void {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const hl = len * 0.5;
  const hw = width * 0.5;

  const corners: Array<[number, number]> = [
    [cx - cos * hl + sin * hw, cy - sin * hl - cos * hw], // 0: back-left
    [cx + cos * hl + sin * hw, cy + sin * hl - cos * hw], // 1: front-left
    [cx + cos * hl - sin * hw, cy + sin * hl + cos * hw], // 2: front-right
    [cx - cos * hl - sin * hw, cy - sin * hl + cos * hw], // 3: back-right
  ];

  const bot = corners.map(([x, y]) => worldToScreen(cam, x, y, wz));
  const top = corners.map(([x, y]) => worldToScreen(cam, x, y, wz + dz));

  // Ordena as 4 faces laterais pela profundidade média em tela (y crescente = mais próximo da câmera)
  const sideFaces: Array<{ idxA: number; idxB: number; avgY: number; color: string }> = [
    { idxA: 0, idxB: 1, avgY: (bot[0].y + bot[1].y) * 0.5, color: colors.left },
    { idxA: 1, idxB: 2, avgY: (bot[1].y + bot[2].y) * 0.5, color: colors.right },
    { idxA: 2, idxB: 3, avgY: (bot[2].y + bot[3].y) * 0.5, color: colors.left },
    { idxA: 3, idxB: 0, avgY: (bot[3].y + bot[0].y) * 0.5, color: colors.right },
  ].sort((a, b) => a.avgY - b.avgY);

  const stroke = colors.stroke;
  // Desenha apenas as 2 faces mais voltadas para a câmera
  for (let i = 2; i < 4; i++) {
    const f = sideFaces[i];
    fillPolygon(
      ctx,
      [top[f.idxA], top[f.idxB], bot[f.idxB], bot[f.idxA]],
      f.color,
      stroke,
      0.7
    );
  }
  fillPolygon(ctx, [top[0], top[1], top[2], top[3]], colors.top, stroke, 0.7);
}

