import { SimulationEngine } from '../engine/simulation';
import {
  EmployeeState,
  FacilityState,
  ProductId,
  WarehouseItemId,
} from '../engine/types';
import {
  ENVIRONMENT_PORTALS,
  EnvironmentPortalSpec,
  FactoryEnvironmentId,
  SUPPORT_ROOM_SPECS,
  SupportRoomSpec,
} from './environments';
import { IsoCamera, worldToScreen } from './isoMath';
import {
  drawIsoBox,
  drawIsoCylinder,
  drawIsoFloorRect,
  drawIsoText,
  drawOrientedIsoBox,
  drawShadowEllipse,
  fillPolygon,
} from './lowPolyPrimitives';

export interface SecondaryPickTarget {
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
  employeeId?: string;
  facilityId?: string;
  targetEnv?: FactoryEnvironmentId;
  portalId?: string;
  direction?: 'east' | 'north' | 'west';
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface SecondaryRenderHelpers {
  drawEmployee: (
    ctx: CanvasRenderingContext2D,
    cam: IsoCamera,
    employee: EmployeeState,
    x: number,
    y: number,
    absNow: number,
    engine: SimulationEngine
  ) => { minX: number; minY: number; maxX: number; maxY: number };
  drawPortal: (
    ctx: CanvasRenderingContext2D,
    cam: IsoCamera,
    portal: EnvironmentPortalSpec,
    hoveredKey: string | null,
    realTimeSec: number
  ) => { minX: number; minY: number; maxX: number; maxY: number };
  drawBadge: (
    ctx: CanvasRenderingContext2D,
    cam: IsoCamera,
    wx: number,
    wy: number,
    wz: number,
    text: string,
    bgColor: string,
    textColor: string
  ) => void;
  computeBounds: (
    cam: IsoCamera,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    zMax: number
  ) => { minX: number; minY: number; maxX: number; maxY: number };
  getProductPalette: (
    productId: ProductId,
    defective: boolean
  ) => { top: string; right: string; left: string; boxTop: string };
}

function drawRoomShell(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  w: number,
  d: number,
  floorTop: string,
  wallHeight = 2.45
): void {
  const s0 = worldToScreen(cam, 0.2, 0.2, -0.58);
  const s1 = worldToScreen(cam, w + 0.3, 0.2, -0.58);
  const s2 = worldToScreen(cam, w + 0.3, d + 0.3, -0.58);
  const s3 = worldToScreen(cam, 0.2, d + 0.3, -0.58);
  fillPolygon(ctx, [s0, s1, s2, s3], 'rgba(15, 23, 42, 0.16)');

  // Laje e piso claro iluminado
  drawIsoBox(ctx, cam, 0, 0, -0.45, w, d, 0.45, {
    top: floorTop,
    right: '#9aa8b8',
    left: '#7d8c9e',
    stroke: 'rgba(15,23,42,0.07)',
  });

  // Juntas de piso
  ctx.strokeStyle = 'rgba(30,41,59,0.08)';
  ctx.lineWidth = 1;
  for (let gx = 1.2; gx < w; gx += 1.4) {
    const a = worldToScreen(cam, gx, 0, 0.004);
    const b = worldToScreen(cam, gx, d, 0.004);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let gy = 1.2; gy < d; gy += 1.4) {
    const a = worldToScreen(cam, 0, gy, 0.004);
    const b = worldToScreen(cam, w, gy, 0.004);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Paredes traseiras cutaway (oeste + norte) claras e luminosas
  drawIsoBox(ctx, cam, -0.22, 0, 0, 0.22, d, wallHeight, {
    top: '#e5ebf2',
    right: '#c6d1de',
    left: '#a7b6c7',
  });
  drawIsoBox(ctx, cam, 0, -0.22, 0, w, 0.22, wallHeight, {
    top: '#e5ebf2',
    right: '#b9c6d4',
    left: '#ced8e4',
  });
  // Janelas clerestório no alto
  for (let wx = 1.4; wx < w - 2.2; wx += 3.2) {
    drawIsoBox(ctx, cam, wx, -0.04, wallHeight - 0.95, 2.2, 0.06, 0.56, {
      top: '#bae6fd',
      right: '#7dd3fc',
      left: '#93c5fd',
    });
  }
}

function drawStorageRack(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  w: number,
  d: number,
  fillCount: number,
  boxColor: { top: string; right: string; left: string }
): void {
  const steel = { top: '#64748b', right: '#475569', left: '#334155' };
  const postW = 0.07;
  const height = 1.78;
  [
    [wx, wy],
    [wx + w - postW, wy],
    [wx, wy + d - postW],
    [wx + w - postW, wy + d - postW],
  ].forEach(([px, py]) => {
    drawIsoBox(ctx, cam, px, py, 0, postW, postW, height, steel);
  });

  const levels = [0.22, 0.72, 1.24, 1.68];
  let placed = 0;
  for (let l = 0; l < levels.length; l++) {
    const z = levels[l];
    drawIsoBox(ctx, cam, wx, wy, z, w, d, 0.05, {
      top: '#94a3b8',
      right: '#64748b',
      left: '#475569',
    });
    if (l === levels.length - 1) continue;
    for (let slot = 0; slot < 3; slot++) {
      const boxW = Math.max(0.24, (w - 0.34) / 3);
      const sx = wx + 0.1 + slot * (boxW + 0.07);
      if (placed >= fillCount) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        drawIsoFloorRect(
          ctx,
          cam,
          sx,
          wy + 0.1,
          boxW,
          d - 0.2,
          z + 0.055,
          'rgba(148, 163, 184, 0.08)',
          'rgba(226, 232, 240, 0.4)',
          1.1
        );
        ctx.restore();
        continue;
      }
      placed += 1;
      drawIsoBox(ctx, cam, sx, wy + 0.1, z + 0.05, boxW, d - 0.2, 0.34, boxColor);
    }
  }
}

/* ============================================================================
 * 1. AMBIENTE DEDICADO: ALMOXARIFADO GERAL
 * ========================================================================== */
export function renderWarehouseEnvironment(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: {
    selectedEntityKey: string | null;
    hoveredEntityKey: string | null;
    realTimeSec: number;
    isTitleScreen: boolean;
  },
  helpers: SecondaryRenderHelpers
): SecondaryPickTarget[] {
  const pickTargets: SecondaryPickTarget[] = [];
  const wh = engine.management.warehouse;
  const hasExpandedWh = engine.management.facilities.some(
    (f) => f.type === 'warehouse' && f.constructionRemainingMin <= 0
  );
  const w = hasExpandedWh ? 12.2 : 11.1;
  const d = 9.7;

  drawRoomShell(ctx, cam, w, d, '#d0d8e1', 2.55);

  // Corredores logísticos internos com faixas amarelas
  drawIsoFloorRect(
    ctx,
    cam,
    0.55,
    4.3,
    w - 0.9,
    1.1,
    0.008,
    'rgba(71, 85, 105, 0.14)',
    'rgba(217, 119, 6, 0.6)',
    1.3
  );
  drawIsoFloorRect(
    ctx,
    cam,
    3.65,
    0.6,
    1.05,
    d - 1.1,
    0.008,
    'rgba(71, 85, 105, 0.12)',
    'rgba(217, 119, 6, 0.45)',
    1.1
  );

  // Subzonas demarcadas no piso
  drawIsoFloorRect(ctx, cam, 0.55, 6.1, 2.85, 2.95, 0.01, 'rgba(245, 158, 11, 0.12)', 'rgba(217, 119, 6, 0.55)', 1.2);
  drawIsoText(ctx, cam, 1.98, 8.8, 'RECEBIMENTO', 'rgba(180, 83, 9, 0.92)', 8);

  drawIsoFloorRect(ctx, cam, 7.2, 6.1, 3.2, 2.95, 0.01, 'rgba(14, 165, 233, 0.1)', 'rgba(2, 132, 199, 0.5)', 1.2);
  drawIsoText(ctx, cam, 8.8, 8.8, 'SEPARAÇÃO', 'rgba(3, 105, 161, 0.92)', 8);

  drawIsoFloorRect(ctx, cam, 5.1, 0.6, 5.4, 3.35, 0.01, 'rgba(100, 116, 139, 0.09)', 'rgba(100, 116, 139, 0.42)', 1.1);
  drawIsoText(ctx, cam, 7.8, 3.82, 'ESTOQUE EM ESTANTES', 'rgba(51, 65, 85, 0.85)', 7.6);

  const drawables: Array<{ depth: number; draw: () => void }> = [];

  // Estantes proporcionais ao estoque físico real
  const items = wh ? Object.values(wh.items) : [];
  const rawQty = wh ? wh.items.raw_material.physical : engine.management.rawMaterial;
  const partsQty = items
    .filter((i) => i.category === 'spare_part')
    .reduce((sum, i) => sum + i.physical, 0);
  const packQty = items
    .filter((i) => i.category === 'packaging' || i.category === 'consumable')
    .reduce((sum, i) => sum + i.physical, 0);

  const racks: Array<{
    x: number;
    y: number;
    w: number;
    d: number;
    slots: number;
    color: { top: string; right: string; left: string };
  }> = [
    {
      x: 5.2,
      y: 0.75,
      w: 2.35,
      d: 1.05,
      slots: partsQty <= 0 ? 0 : Math.max(1, Math.min(9, Math.ceil(partsQty / 4))),
      color: { top: '#60a5fa', right: '#3b82f6', left: '#1d4ed8' },
    },
    {
      x: 7.9,
      y: 0.75,
      w: 2.35,
      d: 1.05,
      slots: packQty <= 0 ? 0 : Math.max(1, Math.min(9, Math.ceil(packQty / 28))),
      color: { top: '#d6aa63', right: '#b0803f', left: '#855c27' },
    },
    {
      x: 5.2,
      y: 2.35,
      w: 2.35,
      d: 1.05,
      slots: rawQty <= 0 ? 0 : Math.max(1, Math.min(9, Math.ceil(rawQty / 22))),
      color: { top: '#a4b2c4', right: '#6d7f94', left: '#4c5b6e' },
    },
    {
      x: 7.9,
      y: 2.35,
      w: 2.35,
      d: 1.05,
      slots: rawQty + packQty <= 0 ? 0 : hasExpandedWh ? Math.max(2, Math.min(9, Math.ceil((rawQty + packQty) / 36))) : 3,
      color: { top: '#e2bc7d', right: '#b88c48', left: '#8f692e' },
    },
  ];

  racks.forEach((rk) => {
    drawables.push({
      depth: rk.x + rk.y + rk.d,
      draw: () => {
        drawShadowEllipse(ctx, cam, rk.x + rk.w * 0.5, rk.y + rk.d * 0.5, rk.w, rk.d, 0.24);
        drawStorageRack(ctx, cam, rk.x, rk.y, rk.w, rk.d, rk.slots, rk.color);
      },
    });
  });

  // Pallets de chapas metálicas no setor noroeste (matéria-prima pesada)
  const rawPalletStacks = rawQty <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil(rawQty / 45)));
  drawables.push({
    depth: 3.4,
    draw: () => {
      for (let pIdx = 0; pIdx < rawPalletStacks; pIdx++) {
        const px = 0.75 + (pIdx % 2) * 1.35;
        const py = 0.85 + Math.floor(pIdx / 2) * 1.45;
        drawShadowEllipse(ctx, cam, px + 0.52, py + 0.52, 1.15, 1.15, 0.25);
        drawIsoBox(ctx, cam, px, py, 0, 1.05, 1.05, 0.14, {
          top: '#a57948',
          right: '#7f5930',
          left: '#614222',
        });
        const remRaw = Math.max(0, rawQty - pIdx * 35);
        const layers = remRaw <= 0 ? 0 : Math.max(1, Math.min(6, Math.ceil(remRaw / 14)));
        for (let l = 0; l < layers; l++) {
          drawIsoBox(ctx, cam, px + 0.08, py + 0.08, 0.14 + l * 0.08, 0.88, 0.88, 0.068, {
            top: '#a4b2c4',
            right: '#6d7f94',
            left: '#4c5b6e',
          });
        }
      }
      const box = helpers.computeBounds(cam, 0.5, 0.6, 3.3, 3.8, 1.2);
      pickTargets.push({ kind: 'raw_stock', bounds: box });
    },
  });

  // Zona de Recebimento & Conferência (pallets aguardando conferência)
  drawables.push({
    depth: 9.2,
    draw: () => {
      const inboundWaiting = wh
        ? wh.inboundOrders.filter(
            (o) =>
              o.status === 'arrived_dock' ||
              o.status === 'checking' ||
              o.status === 'discrepancy_hold' ||
              o.status === 'awaiting_putaway'
          )
        : [];
      // Balança / bancada de conferência
      drawIsoBox(ctx, cam, 0.8, 6.35, 0, 1.2, 0.7, 0.62, {
        top: '#94a3b8',
        right: '#64748b',
        left: '#475569',
      });
      drawIsoBox(ctx, cam, 0.95, 6.48, 0.62, 0.36, 0.26, 0.08, {
        top: '#38bdf8',
        right: '#0284c7',
        left: '#0f172a',
      });

      const showCrates = Math.max(inboundWaiting.length, engine.management.logisticsZones.receivingDockRaw > 0 ? 1 : 0);
      for (let c = 0; c < Math.min(4, showCrates); c++) {
        const cx = 0.85 + (c % 2) * 0.92;
        const cy = 7.45 + Math.floor(c / 2) * 0.68;
        const damaged = inboundWaiting[c]?.damagedQty ? inboundWaiting[c].damagedQty > 0 : false;
        drawIsoBox(ctx, cam, cx, cy, 0, 0.78, 0.55, 0.1, {
          top: '#a57948',
          right: '#7f5930',
          left: '#614222',
        });
        drawIsoBox(ctx, cam, cx + 0.08, cy + 0.06, 0.1, 0.62, 0.42, 0.44, {
          top: damaged ? '#fca5a5' : '#eab347',
          right: damaged ? '#dc2626' : '#c08420',
          left: damaged ? '#991b1b' : '#8a5f17',
        });
      }
      const box = helpers.computeBounds(cam, 0.55, 6.1, 3.4, 9.0, 1.0);
      pickTargets.push({ kind: 'raw_stock', bounds: box });
    },
  });

  // Balcão de Separação + Paleteira manual
  drawables.push({
    depth: 14.8,
    draw: () => {
      drawShadowEllipse(ctx, cam, 8.7, 7.1, 2.2, 1.2, 0.24);
      drawIsoBox(ctx, cam, 7.6, 6.5, 0, 2.2, 0.85, 0.78, {
        top: '#94a3b8',
        right: '#64748b',
        left: '#475569',
      });
      drawIsoBox(ctx, cam, 7.8, 6.72, 0.78, 0.42, 0.3, 0.22, {
        top: '#1e293b',
        right: '#0f172a',
        left: '#090d14',
      });
      drawIsoBox(ctx, cam, 7.82, 6.74, 0.82, 0.38, 0.04, 0.18, {
        top: '#38bdf8',
        right: '#0284c7',
        left: '#0369a1',
      });

      const activeReqs = wh
        ? wh.requests.filter(
            (r) =>
              r.status === 'queued' ||
              r.status === 'searching' ||
              r.status === 'separating' ||
              r.status === 'ready_for_pickup'
          ).length
        : 0;
      for (let i = 0; i < Math.min(4, activeReqs); i++) {
        drawIsoBox(ctx, cam, 7.75 + i * 0.46, 7.65, 0, 0.38, 0.38, 0.34, {
          top: '#e2b26e',
          right: '#bd8a45',
          left: '#8f652c',
        });
      }
      // Paleteira manual laranja estacionada
      drawIsoBox(ctx, cam, 6.45, 7.35, 0.06, 0.78, 0.38, 0.08, {
        top: '#f59e0b',
        right: '#d97706',
        left: '#92400e',
      });
      drawIsoBox(ctx, cam, 6.45, 7.46, 0.14, 0.14, 0.16, 0.72, {
        top: '#334155',
        right: '#1e293b',
        left: '#0f172a',
      });

      const box = helpers.computeBounds(cam, 7.2, 6.1, 10.4, 9.0, 1.2);
      pickTargets.push({ kind: 'raw_stock', bounds: box });
    },
  });

  // Almoxarifes e Inspetores operando fisicamente dentro do almoxarifado
  const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;
  const whStaff = engine.management.employees.filter(
    (e) =>
      e.active &&
      !e.onDayOff &&
      e.shift === engine.management.activeShift &&
      (e.role === 'storekeeper' ||
        (e.role === 'quality' && e.qaState?.targetArea === 'general_warehouse'))
  );
  whStaff.forEach((emp, idx) => {
    let sx = 4.2 + idx * 1.4;
    let sy = 4.85 + Math.sin(uiState.realTimeSec * 0.9 + idx) * 1.2;
    if (emp.role === 'storekeeper' && emp.storekeeperState) {
      const ph = emp.storekeeperState.phase;
      if (ph === 'walking_to_dock' || ph === 'checking_inbound') {
        sx = 2.0 + Math.sin(uiState.realTimeSec * 0.8) * 0.35;
        sy = 6.95;
      } else if (ph === 'searching_shelf' || rawQty <= 18) {
        sx = 6.6 + Math.sin(uiState.realTimeSec * 1.45 + idx) * 2.1;
        sy = 1.9 + (Math.cos(uiState.realTimeSec * 0.8 + idx) > 0 ? 0.1 : 1.45);
      } else if (ph === 'putting_away' || ph === 'inventory_count') {
        sx = 6.2 + Math.sin(uiState.realTimeSec * 0.7 + idx) * 1.3;
        sy = 2.05;
      } else {
        sx = 8.4 + Math.cos(uiState.realTimeSec * 0.8) * 0.5;
        sy = 7.45;
      }
    }
    drawables.push({
      depth: sx + sy + 0.5,
      draw: () => {
        const bounds = helpers.drawEmployee(ctx, cam, emp, sx, sy, absNow, engine);
        pickTargets.push({ kind: 'employee', employeeId: emp.id, bounds });
      },
    });
  });

  // Portas de navegação de volta para a Fábrica e para a Expedição
  const whPortals = ENVIRONMENT_PORTALS.filter((p) => p.sourceEnv === 'warehouse');
  whPortals.forEach((portal) => {
    drawables.push({
      depth: portal.x + portal.y + portal.d + 2,
      draw: () => {
        const bounds = helpers.drawPortal(
          ctx,
          cam,
          portal,
          uiState.hoveredEntityKey,
          uiState.realTimeSec
        );
        pickTargets.push({
          kind: 'portal',
          portalId: portal.id,
          targetEnv: portal.targetEnv,
          bounds,
        });
      },
    });
  });

  drawables.sort((a, b) => a.depth - b.depth);
  drawables.forEach((d) => d.draw());

  if (!uiState.isTitleScreen) {
    helpers.drawBadge(
      ctx,
      cam,
      1.75,
      1.9,
      1.75,
      `MP: ${Math.round(rawQty)} un.`,
      rawQty <= 12 ? '#ef4444' : '#243346',
      '#f8fafc'
    );
  }

  return pickTargets;
}

/* ============================================================================
 * 2. AMBIENTE DEDICADO: EXPEDIÇÃO & DOCAS (ESCALA REAL DE CARGA E CAMINHÃO)
 * ========================================================================== */
function drawFullScaleSemiTruck(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number,
  loadedBoxes: number,
  doorsOpen: boolean,
  rolling: boolean,
  realTimeSec: number,
  productPalette: { top: string; right: string; left: string; boxTop: string }
): void {
  const bob = rolling ? Math.sin(realTimeSec * 20) * 0.015 : 0;
  // Sombra ampla de caminhão de grande porte (~4.5m x 1.6m)
  drawShadowEllipse(ctx, cam, wx + 2.25, wy + 0.78, 4.7, 1.85, 0.36);

  // 3 eixos de pneus robustos (traseiro duplo + dianteiro)
  [0.55, 1.35, 3.65].forEach((tx) => {
    drawIsoBox(ctx, cam, wx + tx, wy + 0.05, -0.04, 0.44, 1.46, 0.38, {
      top: '#242b35',
      right: '#171d24',
      left: '#0f1318',
    });
  });

  // Chassi metálico
  drawIsoBox(ctx, cam, wx + 0.1, wy + 0.22, 0.24 + bob, 4.15, 1.12, 0.14, {
    top: '#334155',
    right: '#1e293b',
    left: '#0f172a',
  });

  // Baú frigorífico / carga seca de grande porte (comprimento 2.95, largura 1.46, altura 1.58)
  drawIsoBox(ctx, cam, wx + 0.05, wy + 0.05, 0.36 + bob, 2.95, 1.46, 1.58, {
    top: '#e2e8f0',
    right: '#b8c4d4',
    left: '#8e9eb2',
  });
  // Faixa lateral corporativa
  drawIsoBox(ctx, cam, wx + 0.12, wy + 1.49, 0.88 + bob, 2.8, 0.04, 0.22, {
    top: '#eba030',
    right: '#c9821f',
    left: '#a36614',
  });

  // Interior visível na traseira quando carregando na doca
  if (doorsOpen) {
    drawIsoBox(ctx, cam, wx + 0.02, wy + 0.18, 0.42 + bob, 0.08, 1.2, 1.34, {
      top: '#111827',
      right: '#0f172a',
      left: '#090d14',
    });
    const stacks = Math.min(8, Math.ceil(loadedBoxes / 3));
    for (let i = 0; i < stacks; i++) {
      const col = i % 2;
      const tier = Math.floor(i / 2);
      drawIsoBox(
        ctx,
        cam,
        wx + 0.04,
        wy + 0.26 + col * 0.54,
        0.44 + tier * 0.3 + bob,
        0.38,
        0.48,
        0.26,
        {
          top: productPalette.boxTop,
          right: '#b0803f',
          left: '#855c27',
        }
      );
    }
    // Portas abertas articuladas nas laterais
    drawIsoBox(ctx, cam, wx - 0.32, wy + 0.02, 0.38 + bob, 0.36, 0.06, 1.46, {
      top: '#cbd5e1',
      right: '#94a3b8',
      left: '#64748b',
    });
    drawIsoBox(ctx, cam, wx - 0.32, wy + 1.48, 0.38 + bob, 0.36, 0.06, 1.46, {
      top: '#cbd5e1',
      right: '#94a3b8',
      left: '#64748b',
    });
  }

  // Cabine avançada de grande porte
  drawIsoBox(ctx, cam, wx + 3.08, wy + 0.09, 0.34 + bob, 1.18, 1.38, 1.32, {
    top: '#4b86a8',
    right: '#356887',
    left: '#244b63',
  });
  // Para-brisa panorâmico e vidros laterais
  drawIsoBox(ctx, cam, wx + 3.74, wy + 0.16, 0.94 + bob, 0.54, 1.24, 0.54, {
    top: '#bae6fd',
    right: '#7ab3d1',
    left: '#538aa8',
  });
  // Grade frontal e faróis
  drawIsoBox(ctx, cam, wx + 4.24, wy + 0.28, 0.44 + bob, 0.06, 1.0, 0.38, {
    top: '#334155',
    right: '#1e293b',
    left: '#0f172a',
  });
  if (rolling) {
    const hl = worldToScreen(cam, wx + 4.32, wy + 0.78, 0.54);
    ctx.save();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
    ctx.beginPath();
    ctx.arc(hl.x, hl.y, Math.max(4, 7 * cam.zoom), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function renderDispatchEnvironment(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: {
    selectedEntityKey: string | null;
    hoveredEntityKey: string | null;
    realTimeSec: number;
    isTitleScreen: boolean;
  },
  helpers: SecondaryRenderHelpers
): SecondaryPickTarget[] {
  const pickTargets: SecondaryPickTarget[] = [];
  const w = 13.4;
  const d = 10.2;

  // Pátio externo asfaltado claro + galpão de expedição à esquerda (x: 0..7.5)
  drawRoomShell(ctx, cam, 7.6, 9.4, '#d4dce4', 2.55);

  // Pátio de manobras e estrada de saída (x: 7.6..13.4)
  drawIsoBox(ctx, cam, 7.6, 0, -0.45, 5.8, d, 0.36, {
    top: '#586475',
    right: '#3f4959',
    left: '#313a47',
  });
  // Faixas amarelas da baia da doca
  drawIsoFloorRect(ctx, cam, 8.2, 3.6, 4.9, 2.2, -0.08, 'rgba(245, 158, 11, 0.14)', 'rgba(245, 158, 11, 0.72)', 1.6);
  drawIsoText(ctx, cam, 10.65, 6.25, 'SAÍDA LOGÍSTICA →', 'rgba(253, 224, 71, 0.92)', 8.2);

  // Fluxo visual: Embalagem -> Armazenagem -> Separação -> Doca -> Caminhão
  drawIsoFloorRect(ctx, cam, 0.7, 2.6, 1.9, 2.5, 0.01, 'rgba(16, 185, 129, 0.12)', 'rgba(5, 150, 105, 0.55)', 1.2);
  drawIsoText(ctx, cam, 1.65, 4.92, 'SAÍDA LINHA', 'rgba(6, 95, 70, 0.9)', 7);

  drawIsoFloorRect(ctx, cam, 2.9, 1.4, 2.4, 3.7, 0.01, 'rgba(100, 116, 139, 0.1)', 'rgba(100, 116, 139, 0.45)', 1.2);
  drawIsoText(ctx, cam, 4.1, 4.92, 'ACABADOS', 'rgba(51, 65, 85, 0.88)', 7.2);

  drawIsoFloorRect(ctx, cam, 5.5, 2.8, 1.9, 3.5, 0.01, 'rgba(245, 158, 11, 0.14)', 'rgba(217, 119, 6, 0.65)', 1.2);
  drawIsoText(ctx, cam, 6.45, 6.1, 'CARREGAMENTO', 'rgba(180, 83, 9, 0.95)', 7.2);

  // Setas pintadas no piso indicando o fluxo físico real
  [2.65, 5.25].forEach((ax) => {
    drawIsoText(ctx, cam, ax, 3.9, '→', '#d97706', 11);
  });

  const drawables: Array<{ depth: number; draw: () => void }> = [];
  const zones = engine.management.logisticsZones;
  const prod = helpers.getProductPalette(engine.management.currentProduct, false);

  // 1. Esteira de entrada de caixas prontas vinda da linha
  drawables.push({
    depth: 4.8,
    draw: () => {
      drawIsoBox(ctx, cam, 0.55, 3.25, 0.42, 1.85, 0.68, 0.16, {
        top: '#475569',
        right: '#334155',
        left: '#1e293b',
      });
      const outBoxes = Math.min(4, Math.max(0, Math.round(zones.packagingOutputBoxes)));
      for (let i = 0; i < outBoxes; i++) {
        drawIsoBox(ctx, cam, 0.72 + i * 0.42, 3.4, 0.58, 0.34, 0.36, 0.3, {
          top: prod.boxTop,
          right: '#c1955b',
          left: '#9a7340',
        });
      }
    },
  });

  // 2. Pallets de armazenagem de produtos acabados + staging da expedição
  drawables.push({
    depth: 9.2,
    draw: () => {
      const totalFinished = Math.max(engine.management.finishedGoods, zones.expeditionBoxes + zones.warehouseFinishedBoxes);
      const palletCount = Math.max(1, Math.min(3, Math.ceil(totalFinished / 16)));
      for (let pIdx = 0; pIdx < palletCount; pIdx++) {
        const px = 3.15 + (pIdx % 2) * 1.1;
        const py = 1.7 + Math.floor(pIdx / 2) * 1.45;
        drawShadowEllipse(ctx, cam, px + 0.45, py + 0.45, 1.0, 1.0, 0.24);
        drawIsoBox(ctx, cam, px, py, 0, 0.92, 0.92, 0.12, {
          top: '#a57948',
          right: '#7f5930',
          left: '#614222',
        });
        const boxesOnPallet = Math.max(1, Math.min(8, Math.ceil((totalFinished - pIdx * 12) / 3)));
        for (let b = 0; b < boxesOnPallet; b++) {
          const bx = b % 2;
          const by = Math.floor(b / 2) % 2;
          const bz = Math.floor(b / 4);
          drawIsoBox(ctx, cam, px + 0.08 + bx * 0.4, py + 0.08 + by * 0.4, 0.12 + bz * 0.32, 0.36, 0.36, 0.28, {
            top: prod.boxTop,
            right: '#c1955b',
            left: '#9a7340',
          });
        }
      }

      // Pallets prontos na área de carregamento da doca
      const expCount = Math.min(12, Math.max(0, Math.round(zones.expeditionBoxes)));
      if (expCount > 0) {
        drawIsoBox(ctx, cam, 5.75, 3.45, 0, 1.35, 1.45, 0.14, {
          top: '#a87c4b',
          right: '#845d32',
          left: '#654523',
        });
        for (let i = 0; i < Math.min(9, Math.ceil(expCount / 2)); i++) {
          const gx = i % 3;
          const gy = Math.floor(i / 3) % 2;
          const gz = Math.floor(i / 6);
          drawIsoBox(ctx, cam, 5.84 + gx * 0.4, 3.55 + gy * 0.52, 0.14 + gz * 0.34, 0.35, 0.42, 0.3, {
            top: '#eab347',
            right: '#c08420',
            left: '#8a5f17',
          });
        }
      }
      const box = helpers.computeBounds(cam, 2.9, 1.4, 7.3, 6.2, 1.4);
      pickTargets.push({ kind: 'dispatch_stock', bounds: box });
    },
  });

  // 3. Portão seccional + Niveladora de Doca (x: 7.4..8.2, y: 3.7..5.4)
  drawables.push({
    depth: 12.2,
    draw: () => {
      // Mureta e cobertura da doca
      drawIsoBox(ctx, cam, 7.45, 2.8, 0, 0.24, 0.9, 2.45, {
        top: '#526882',
        right: '#394b61',
        left: '#2b3a4c',
      });
      drawIsoBox(ctx, cam, 7.45, 5.5, 0, 0.24, 3.6, 2.45, {
        top: '#526882',
        right: '#394b61',
        left: '#2b3a4c',
      });
      // Niveladora amarela de carregamento
      drawIsoBox(ctx, cam, 7.35, 3.85, 0.04, 0.9, 1.45, 0.24, {
        top: '#eba030',
        right: '#b87616',
        left: '#85530d',
      });
      // Batentes de borracha preta na doca
      drawIsoBox(ctx, cam, 7.72, 3.76, 0.2, 0.14, 0.22, 0.65, {
        top: '#1e293b',
        right: '#0f172a',
        left: '#090d14',
      });
      drawIsoBox(ctx, cam, 7.72, 5.22, 0.2, 0.14, 0.22, 0.65, {
        top: '#1e293b',
        right: '#0f172a',
        left: '#090d14',
      });
    },
  });

  // 4. Descarga de matéria-prima na doca lateral (recebimento)
  if (zones.receivingDockRaw >= 1) {
    drawables.push({
      depth: 14.2,
      draw: () => {
        drawIsoBox(ctx, cam, 5.8, 6.85, 0, 1.1, 1.0, 0.12, {
          top: '#a57948',
          right: '#7f5930',
          left: '#614222',
        });
        const layers = Math.max(1, Math.min(4, Math.ceil(zones.receivingDockRaw / 24)));
        for (let i = 0; i < layers; i++) {
          drawIsoBox(ctx, cam, 5.9, 6.95, 0.12 + i * 0.08, 0.9, 0.8, 0.07, {
            top: '#a4b2c4',
            right: '#6d7f94',
            left: '#4c5b6e',
          });
        }
        const box = helpers.computeBounds(cam, 5.6, 6.6, 7.1, 8.1, 0.8);
        pickTargets.push({ kind: 'raw_stock', bounds: box });
      },
    });
  }

  // 5. Caminhão em Escala Real acoplado à Doca
  const trip = engine.management.trip;
  let truckX = 8.45;
  const truckY = 3.92;
  let showTruck = true;
  let rolling = false;
  if (trip.active) {
    if (trip.phase === 'loading') {
      showTruck = true;
      rolling = false;
    } else if (trip.phase === 'return' && trip.remainingMin <= 8) {
      const p = Math.max(0, Math.min(1, trip.remainingMin / 8));
      truckX = 8.45 + p * 5.2;
      rolling = true;
    } else if (trip.phase === 'travel' && trip.stopIndex === 0 && trip.remainingMin > 16) {
      const depart = Math.min(1, (uiState.realTimeSec % 6) / 6);
      truckX = 8.45 + depart * 5.2;
      rolling = true;
    } else {
      showTruck = false;
    }
  }
  if (showTruck) {
    drawables.push({
      depth: truckX + truckY + 2,
      draw: () => {
        drawFullScaleSemiTruck(
          ctx,
          cam,
          truckX,
          truckY,
          trip.active ? trip.loadedBoxes ?? 0 : engine.management.finishedGoods,
          !trip.active || trip.phase === 'loading',
          rolling,
          uiState.realTimeSec,
          prod
        );
        const box = helpers.computeBounds(cam, truckX, truckY, truckX + 4.4, truckY + 1.6, 2.0);
        pickTargets.push({ kind: 'vehicle', bounds: box });
      },
    });
  }

  // 6. Empilhadeira animada carregando na doca quando há tarefa de expedição/caminhão ativa
  const fk = engine.management.forklift;
  if (fk.phase !== 'idle' && fk.carryingMaterial === 'finished_goods') {
    const fkPhaseShift = (uiState.realTimeSec * 0.45) % 1;
    const fx = 5.95 + Math.sin(fkPhaseShift * Math.PI) * 1.8;
    const fy = 4.65;
    drawables.push({
      depth: fx + fy + 0.4,
      draw: () => {
        drawOrientedIsoBox(ctx, cam, fx, fy, 0.14, 0.72, 0.46, 0.34, 0, {
          top: '#f5b038',
          right: '#d48d1e',
          left: '#a36811',
        });
        drawOrientedIsoBox(ctx, cam, fx + 0.55, fy, 0.24, 0.36, 0.36, 0.28, 0, {
          top: prod.boxTop,
          right: '#c1955b',
          left: '#9a7340',
        });
      },
    });
  }

  // Funcionários atuando na expedição (supervisor coordenando ou operador carregando)
  const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;
  const dispatchStaff = engine.management.employees.filter(
    (e) =>
      e.active &&
      !e.onDayOff &&
      e.shift === engine.management.activeShift &&
      (e.activeLogisticsTaskId || e.role === 'supervisor' || e.role === 'quality')
  );
  dispatchStaff.slice(0, 3).forEach((emp, idx) => {
    const px = 4.9 + idx * 1.15 + Math.sin(uiState.realTimeSec * 0.9 + idx) * 0.4;
    const py = 5.45 + (idx % 2) * 0.8;
    drawables.push({
      depth: px + py + 0.5,
      draw: () => {
        const bounds = helpers.drawEmployee(ctx, cam, emp, px, py, absNow, engine);
        pickTargets.push({ kind: 'employee', employeeId: emp.id, bounds });
      },
    });
  });

  // Portais de retorno
  ENVIRONMENT_PORTALS.filter((p) => p.sourceEnv === 'dispatch').forEach((portal) => {
    drawables.push({
      depth: portal.x + portal.y + portal.d + 2,
      draw: () => {
        const bounds = helpers.drawPortal(
          ctx,
          cam,
          portal,
          uiState.hoveredEntityKey,
          uiState.realTimeSec
        );
        pickTargets.push({
          kind: 'portal',
          portalId: portal.id,
          targetEnv: portal.targetEnv,
          bounds,
        });
      },
    });
  });

  drawables.sort((a, b) => a.depth - b.depth);
  drawables.forEach((d) => d.draw());

  if (!uiState.isTitleScreen) {
    helpers.drawBadge(
      ctx,
      cam,
      6.4,
      4.2,
      1.6,
      trip.active
        ? trip.phase === 'loading'
          ? `CARREGANDO ${trip.loadedBoxes ?? 0}/${trip.plannedLoadBoxes ?? 0}`
          : `EM ROTA · ${Math.max(1, Math.ceil(trip.remainingMin))}m`
        : `${engine.management.finishedGoods} cx prontas`,
      trip.active ? '#38bdf8' : '#243346',
      trip.active ? '#0c151c' : '#e6edf5'
    );
  }

  return pickTargets;
}

/* ============================================================================
 * 3. AMBIENTE DEDICADO: ADMINISTRAÇÃO, P&D, QUALIDADE & APOIO (SALAS REAIS)
 * ========================================================================== */
function drawRoomFurniture(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  room: SupportRoomSpec
): void {
  const { x, y, w, d, theme, accent } = room;
  if (theme === 'admin' || theme === 'hr' || theme === 'sales' || theme === 'marketing') {
    // Mesas de escritório com monitores e cadeiras
    drawIsoBox(ctx, cam, x + 0.35, y + 0.55, 0, w - 0.75, 0.55, 0.44, {
      top: '#cbd5e1',
      right: '#64748b',
      left: '#475569',
    });
    drawIsoBox(ctx, cam, x + 0.55, y + 0.68, 0.44, 0.36, 0.08, 0.24, {
      top: '#38bdf8',
      right: '#0284c7',
      left: '#0f172a',
    });
    drawIsoBox(ctx, cam, x + 0.45, y + 1.55, 0, 1.15, 0.75, 0.4, {
      top: accent,
      right: '#475569',
      left: '#334155',
    });
  } else if (theme === 'research' || theme === 'rd' || theme === 'quality') {
    // Bancadas de laboratório / medição com equipamentos e iluminação técnica
    drawIsoBox(ctx, cam, x + 0.25, y + 0.45, 0, w - 0.5, 0.6, 0.54, {
      top: '#e2e8f0',
      right: '#94a3b8',
      left: '#64748b',
    });
    drawIsoBox(ctx, cam, x + 0.45, y + 0.55, 0.54, 0.45, 0.35, 0.32, {
      top: accent,
      right: '#0284c7',
      left: '#1e293b',
    });
  } else if (theme === 'locker') {
    // Fileira de armários de vestiário e banco central
    for (let i = 0; i < 3; i++) {
      drawIsoBox(ctx, cam, x + 0.3 + i * 0.56, y + 0.45, 0, 0.48, 0.46, 1.25, {
        top: '#718499',
        right: '#4d6073',
        left: '#364554',
      });
    }
    drawIsoBox(ctx, cam, x + 0.45, y + 1.65, 0, 1.35, 0.38, 0.28, {
      top: '#b88c56',
      right: '#8c6538',
      left: '#694a27',
    });
  } else if (theme === 'cafeteria') {
    // Balcão térmico + mesas redondas de refeitório
    drawIsoBox(ctx, cam, x + 0.3, y + 0.4, 0, w - 0.6, 0.55, 0.62, {
      top: '#eba030',
      right: '#b87616',
      left: '#85530d',
    });
    [0.85, 2.05].forEach((ox) => {
      drawIsoCylinder(ctx, cam, x + ox, y + 1.85, 0, 0.42, 0.44, '#e2d5bc', '#9c8a6b');
    });
  } else if (theme === 'training') {
    // Quadro branco e carteiras de treinamento
    drawIsoBox(ctx, cam, x + 0.35, y + 0.16, 0.55, w - 0.7, 0.08, 0.72, {
      top: '#f8fafc',
      right: '#cbd5e1',
      left: '#94a3b8',
    });
    drawIsoBox(ctx, cam, x + 0.4, y + 0.95, 0, 1.35, 0.45, 0.38, {
      top: '#94a3b8',
      right: '#64748b',
      left: '#475569',
    });
  } else {
    // Descanso / lazer: sofás e mesa de convivência
    drawIsoBox(ctx, cam, x + 0.35, y + 0.55, 0, 1.25, 0.52, 0.38, {
      top: accent,
      right: '#35574e',
      left: '#253f38',
    });
  }
}

export function renderSupportEnvironment(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: {
    selectedEntityKey: string | null;
    hoveredEntityKey: string | null;
    realTimeSec: number;
    isTitleScreen: boolean;
  },
  helpers: SecondaryRenderHelpers
): SecondaryPickTarget[] {
  const pickTargets: SecondaryPickTarget[] = [];
  const w = 13.8;
  const d = 9.9;

  drawRoomShell(ctx, cam, w, d, '#cdd7e0', 2.25);

  // Corredor central envidraçado ligando todos os setores
  drawIsoFloorRect(ctx, cam, 0.35, 4.35, w - 0.7, 1.22, 0.008, '#bcc8d4', 'rgba(71, 85, 105, 0.35)', 1.2);
  drawIsoText(ctx, cam, w * 0.5, 4.96, 'CORREDOR CENTRAL DE SETORES', 'rgba(30, 41, 59, 0.72)', 7.4);

  const facilities = engine.management.facilities;
  const byType = new Map<string, FacilityState>();
  for (const f of facilities) {
    if (!byType.has(f.type)) byType.set(f.type, f);
  }

  const drawables: Array<{ depth: number; draw: () => void }> = [];

  for (const room of SUPPORT_ROOM_SPECS) {
    const fac = byType.get(room.type);
    const isSelected = fac && uiState.selectedEntityKey === `facility:${fac.id}`;
    const isHovered = fac && uiState.hoveredEntityKey === `facility:${fac.id}`;
    const underConstruction = fac ? fac.constructionRemainingMin > 0 : false;
    const operational = fac ? fac.constructionRemainingMin <= 0 : false;

    drawIsoFloorRect(
      ctx,
      cam,
      room.x,
      room.y,
      room.w,
      room.d,
      0.012,
      operational
        ? isSelected
          ? 'rgba(255, 255, 255, 0.92)'
          : room.floorColor
        : underConstruction
          ? 'rgba(245, 158, 11, 0.16)'
          : 'rgba(148, 163, 184, 0.25)',
      isSelected
        ? '#0f172a'
        : isHovered
          ? '#334155'
          : operational
            ? `${room.accent}99`
            : underConstruction
              ? 'rgba(217, 119, 6, 0.75)'
              : 'rgba(100, 116, 139, 0.35)',
      isSelected ? 2.2 : 1.1
    );

    drawables.push({
      depth: room.x + room.y + room.d * 0.5,
      draw: () => {
        if (operational) {
          // Divisória traseira da sala com faixa de vidro
          drawIsoBox(ctx, cam, room.x, room.y, 0.01, room.w, 0.09, 1.35, {
            top: '#e2e8f0',
            right: '#cbd5e1',
            left: '#94a3b8',
          });
          drawIsoBox(ctx, cam, room.x, room.y, 0.01, 0.09, room.d, 1.35, {
            top: '#e2e8f0',
            right: '#cbd5e1',
            left: '#94a3b8',
          });
          drawRoomFurniture(ctx, cam, room);
          drawIsoText(ctx, cam, room.x + room.w * 0.5, room.y + room.d - 0.22, room.title, room.accent, 6.8);
        } else if (underConstruction && fac) {
          // Divisória sendo erguida em obra
          drawIsoBox(ctx, cam, room.x + 0.1, room.y + 0.1, 0.02, room.w - 0.2, 0.12, 0.85, {
            top: '#cbd5e1',
            right: '#94a3b8',
            left: '#64748b',
          });
          helpers.drawBadge(
            ctx,
            cam,
            room.x + room.w * 0.5,
            room.y + room.d * 0.5,
            0.9,
            `${room.title} · ${Math.ceil(fac.constructionRemainingMin)}m`,
            '#f59e0b',
            '#111722'
          );
        } else {
          drawIsoText(
            ctx,
            cam,
            room.x + room.w * 0.5,
            room.y + room.d * 0.5,
            `${room.title} (disponível)`,
            'rgba(71, 85, 105, 0.7)',
            6.3
          );
        }

        if (fac) {
          const box = helpers.computeBounds(
            cam,
            room.x,
            room.y,
            room.x + room.w,
            room.y + room.d,
            1.35
          );
          pickTargets.push({ kind: 'facility', facilityId: fac.id, bounds: box });
        }
      },
    });
  }

  // Equipe alocada nos departamentos (RH, Gerência, Vendas, P&D, Qualidade, Treino, Pausas)
  const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;
  const roleRoomMap: Record<string, string> = {
    manager: 'admin_office',
    hr: 'hr_office',
    sales: 'sales_office',
    marketer: 'marketing_office',
    researcher: 'research_office',
    engineer: 'rd_lab',
    quality: 'quality_lab',
    trainer: 'training_center',
  };
  engine.management.employees
    .filter((e) => e.active && !e.onDayOff && e.shift === engine.management.activeShift)
    .forEach((emp, idx) => {
      let targetRoomType: string | null = null;
      if (emp.breakBehavior === 'coffee_break' || emp.breakBehavior === 'resting') {
        targetRoomType = byType.has('cafeteria') ? 'cafeteria' : byType.has('rest_area') ? 'rest_area' : null;
      } else if (emp.breakBehavior === 'training') {
        targetRoomType = byType.has('training_center') ? 'training_center' : 'admin_office';
      } else {
        targetRoomType = roleRoomMap[emp.role] ?? null;
      }
      if (!targetRoomType) return;
      const room = SUPPORT_ROOM_SPECS.find((r) => r.type === targetRoomType);
      const fac = byType.get(targetRoomType);
      if (!room || !fac || fac.constructionRemainingMin > 0) return;

      const px = room.x + room.w * 0.5 + Math.sin(uiState.realTimeSec * 0.7 + idx * 1.4) * (room.w * 0.22);
      const py = room.y + room.d * 0.62 + (idx % 2) * 0.24;
      drawables.push({
        depth: px + py + 0.6,
        draw: () => {
          const bounds = helpers.drawEmployee(ctx, cam, emp, px, py, absNow, engine);
          pickTargets.push({ kind: 'employee', employeeId: emp.id, bounds });
        },
      });
    });

  // Portal de retorno ao chão de fábrica
  ENVIRONMENT_PORTALS.filter((p) => p.sourceEnv === 'support').forEach((portal) => {
    drawables.push({
      depth: portal.x + portal.y + portal.d + 2,
      draw: () => {
        const bounds = helpers.drawPortal(
          ctx,
          cam,
          portal,
          uiState.hoveredEntityKey,
          uiState.realTimeSec
        );
        pickTargets.push({
          kind: 'portal',
          portalId: portal.id,
          targetEnv: portal.targetEnv,
          bounds,
        });
      },
    });
  });

  drawables.sort((a, b) => a.depth - b.depth);
  drawables.forEach((d) => d.draw());

  return pickTargets;
}

/**
 * 4. OFICINA DE MANUTENÇÃO FÍSICA
 * Bancada técnica, ferramentas especiais visíveis, estante de peças de reposição e mecânicos.
 */
export function renderWorkshopEnvironment(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: {
    selectedEntityKey: string | null;
    hoveredEntityKey: string | null;
    realTimeSec: number;
    isTitleScreen: boolean;
  },
  helpers: SecondaryRenderHelpers
): SecondaryPickTarget[] {
  const pickTargets: SecondaryPickTarget[] = [];
  const w = 10.4;
  const d = 9.2;

  // Laje e paredes claras da oficina
  drawRoomShell(ctx, cam, w, d, '#d6dde5', 2.2);

  // Faixa de segurança da baia de reparo
  drawIsoFloorRect(ctx, cam, 2.0, 2.2, 6.2, 4.6, 0.008, 'rgba(14, 165, 233, 0.1)', 'rgba(2, 132, 199, 0.5)');
  drawIsoText(ctx, cam, 5.1, 4.5, 'OFICINA & BANCADA TÉCNICA', 'rgba(3, 105, 161, 0.88)', 10);

  const drawables: Array<{ depth: number; draw: () => void }> = [];

  // Bancada principal de diagnóstico e painel de Ferramentas Especiais
  drawables.push({
    depth: 4.5,
    draw: () => {
      drawShadowEllipse(ctx, cam, 3.6, 1.4, 2.2, 0.9, 0.2);
      drawIsoBox(ctx, cam, 1.8, 0.85, 0, 3.6, 1.05, 0.78, {
        top: '#94a3b8',
        right: '#64748b',
        left: '#475569',
      });
      // Morsa azul e módulo de teste elétrico
      drawIsoBox(ctx, cam, 2.1, 1.1, 0.78, 0.42, 0.32, 0.22, {
        top: '#38bdf8',
        right: '#0284c7',
        left: '#0369a1',
      });
      // Ferramentas especiais adquiridas visíveis sobre o painel/bancada
      const owned = engine.management.ownedSpecialTools;
      const toolSlots: Array<{ id: string; x: number; color: string }> = [
        { id: 'torque_wrench', x: 2.85, color: '#eba030' },
        { id: 'vibration_analyzer', x: 3.45, color: '#4ab2d4' },
        { id: 'cnc_diagnostic_scanner', x: 4.05, color: '#42ba84' },
        { id: 'thermal_camera', x: 4.65, color: '#f87171' },
      ];
      for (const slot of toolSlots) {
        const has = owned.includes(slot.id as never);
        drawIsoBox(ctx, cam, slot.x, 1.12, 0.78, 0.36, 0.28, has ? 0.22 : 0.04, {
          top: has ? slot.color : '#cbd5e1',
          right: has ? slot.color : '#94a3b8',
          left: '#64748b',
        });
      }
      drawIsoText(
        ctx,
        cam,
        3.6,
        2.15,
        `FERRAMENTAS (${owned.length}/4)`,
        '#0369a1',
        9
      );
    },
  });

  // Estante física de peças de reposição (proporcional ao saldo real em spareParts)
  drawables.push({
    depth: 9.2,
    draw: () => {
      drawShadowEllipse(ctx, cam, 7.6, 1.6, 2.0, 1.0, 0.2);
      drawIsoBox(ctx, cam, 6.4, 0.85, 0, 2.6, 0.95, 1.65, {
        top: '#64748b',
        right: '#475569',
        left: '#334155',
      });
      const totalParts = Object.values(engine.management.spareParts).reduce((s, q) => s + q, 0);
      const boxes = Math.min(8, Math.max(1, Math.ceil(totalParts / 3)));
      for (let i = 0; i < boxes; i++) {
        const bx = 6.55 + (i % 4) * 0.56;
        const bz = 0.28 + Math.floor(i / 4) * 0.62;
        drawIsoBox(ctx, cam, bx, 1.02, bz, 0.44, 0.48, 0.36, {
          top: '#eab347',
          right: '#c08420',
          left: '#8a5f17',
        });
      }
      const box = helpers.computeBounds(cam, 6.2, 0.7, 9.2, 2.0, 1.7);
      pickTargets.push({ kind: 'raw_stock', bounds: box });
      drawIsoText(ctx, cam, 7.7, 2.15, `PEÇAS (${totalParts})`, '#b45309', 9);
    },
  });

  // Mecânicos fisicamente presentes na oficina (quando livres ou na bancada)
  const absNow = engine.management.totalElapsedMin + engine.clock.elapsedMin;
  const mechanics = engine.management.employees.filter(
    (e) =>
      e.active &&
      !e.onDayOff &&
      e.shift === engine.management.activeShift &&
      e.role === 'mechanic'
  );
  mechanics.forEach((mech, idx) => {
    const mx = 3.2 + idx * 1.45 + Math.sin(uiState.realTimeSec * 0.7 + idx) * 0.25;
    const my = 3.65 + (idx % 2) * 0.55;
    drawables.push({
      depth: mx + my + 0.5,
      draw: () => {
        const bounds = helpers.drawEmployee(ctx, cam, mech, mx, my, absNow, engine);
        pickTargets.push({ kind: 'employee', employeeId: mech.id, bounds });
      },
    });
  });

  // Portal de retorno à fábrica
  ENVIRONMENT_PORTALS.filter((p) => p.sourceEnv === 'workshop').forEach((portal) => {
    drawables.push({
      depth: portal.x + portal.y + portal.d + 2,
      draw: () => {
        const bounds = helpers.drawPortal(
          ctx,
          cam,
          portal,
          uiState.hoveredEntityKey,
          uiState.realTimeSec
        );
        pickTargets.push({
          kind: 'portal',
          portalId: portal.id,
          targetEnv: portal.targetEnv,
          bounds,
        });
      },
    });
  });

  drawables.sort((a, b) => a.depth - b.depth);
  drawables.forEach((d) => d.draw());

  return pickTargets;
}

