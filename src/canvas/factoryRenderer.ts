import { SimulationEngine } from '../engine/simulation';
import { MachineId, WorkerId, WorkerState } from '../engine/types';
import { IsoCamera, worldToScreen } from './isoMath';
import {
  drawIsoBox,
  drawIsoCylinder,
  drawIsoFloorRect,
  drawIsoText,
  drawShadowEllipse,
  fillPolygon,
} from './lowPolyPrimitives';

export interface PickTarget {
  kind: 'machine' | 'worker';
  machineId: MachineId;
  workerId?: WorkerId;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface RenderContextState {
  selectedMachineId: MachineId | null;
  hoveredMachineId: MachineId | null;
  observingMachineId: MachineId | null;
  isTitleScreen: boolean;
  realTimeSec: number;
}

let cachedBgWidth = 0;
let cachedBgHeight = 0;
let cachedBgGradient: CanvasGradient | null = null;

export function renderFactoryDiorama(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): PickTarget[] {
  // Fundo arquitetônico industrial com vinheta suave (gradiente em cache)
  if (!cachedBgGradient || cachedBgWidth !== width || cachedBgHeight !== height) {
    const bg = ctx.createRadialGradient(
      width * 0.52,
      height * 0.44,
      30,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.82
    );
    bg.addColorStop(0, '#1e2733');
    bg.addColorStop(0.6, '#141a24');
    bg.addColorStop(1, '#0c1017');
    cachedBgGradient = bg;
    cachedBgWidth = width;
    cachedBgHeight = height;
  }
  ctx.fillStyle = cachedBgGradient;
  ctx.fillRect(0, 0, width, height);

  // Laje de concreto extrudada + sombra projetada
  drawDioramaBaseSlab(ctx, cam);

  // Paredes cutaway industriais e claraboias com feixes de luz natural
  drawCutawayWallsAndSunbeams(ctx, cam);

  // Marcações de piso por setor
  drawSectorFloorMarkings(ctx, cam, uiState);

  // Painter's sort por profundidade (wx + wy crescente)
  const drawables: Array<{ depth: number; draw: () => void }> = [];
  const pickTargets: PickTarget[] = [];

  drawables.push({
    depth: 3.9,
    draw: () => drawRawStockPallet(ctx, cam),
  });

  drawables.push({
    depth: 5.6,
    draw: () => {
      const box = drawPressMachine(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'machine', machineId: 'press', bounds: box });
    },
  });

  drawables.push({
    depth: 8.05,
    draw: () => drawConveyorBelt1(ctx, cam, engine),
  });

  drawables.push({
    depth: 10.2,
    draw: () => drawScrapBin(ctx, cam, engine.scrappedAtAssembly),
  });

  drawables.push({
    depth: 10.6,
    draw: () => {
      const box = drawAssemblyMachine(ctx, cam, engine, uiState);
      pickTargets.push({ kind: 'machine', machineId: 'assembly', bounds: box });
    },
  });

  drawables.push({
    depth: 13.0,
    draw: () => drawConveyorBelt2(ctx, cam, engine),
  });

  drawables.push({
    depth: 15.25,
    draw: () => {
      const box = drawPackagingMachine(ctx, cam, engine, uiState);
      pickTargets.push({
        kind: 'machine',
        machineId: 'packaging',
        bounds: box,
      });
    },
  });

  drawables.push({
    depth: 17.55,
    draw: () => drawDispatchPallet(ctx, cam, engine),
  });

  (['marcos', 'clara', 'tiago'] as WorkerId[]).forEach((wid) => {
    const w = engine.workers[wid];
    drawables.push({
      depth: w.x + w.y,
      draw: () => {
        const box = drawWorker(ctx, cam, w, engine, uiState);
        pickTargets.push({
          kind: 'worker',
          machineId: w.machineId,
          workerId: wid,
          bounds: box,
        });
      },
    });
  });

  drawables.sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < drawables.length; i++) {
    drawables[i].draw();
  }

  // Pulsos ambientais (fumaça de óleo, faíscas discretas, arcos de impacto)
  drawVisualPulses(ctx, cam, engine);

  // Rótulos limpos das estações (ocultos na tela inicial para manter composição pura)
  if (!uiState.isTitleScreen) {
    drawMachineLabels(ctx, cam, engine, uiState);
  }

  // Retícula discreta quando o jogador está usando "Observar de perto"
  if (uiState.observingMachineId && !uiState.isTitleScreen) {
    drawObservationReticle(ctx, cam, uiState.observingMachineId, uiState.realTimeSec);
  }

  return pickTargets;
}

function drawDioramaBaseSlab(ctx: CanvasRenderingContext2D, cam: IsoCamera): void {
  // Sombra suave abaixo da plataforma
  const s0 = worldToScreen(cam, 0.2, 0.2, -0.58);
  const s1 = worldToScreen(cam, 12.2, 0.2, -0.58);
  const s2 = worldToScreen(cam, 12.2, 10.2, -0.58);
  const s3 = worldToScreen(cam, 0.2, 10.2, -0.58);
  fillPolygon(ctx, [s0, s1, s2, s3], 'rgba(3, 6, 11, 0.52)');

  // Bloco de concreto da fábrica
  drawIsoBox(ctx, cam, 0, 0, -0.46, 12, 10, 0.46, {
    top: '#2c3543',
    right: '#1e2530',
    left: '#151b24',
    stroke: 'rgba(255, 255, 255, 0.05)',
  });

  // Faixa de segurança perimetral sutil na borda frontal
  drawIsoFloorRect(
    ctx,
    cam,
    0.15,
    9.72,
    11.7,
    0.16,
    0.005,
    'rgba(229, 154, 36, 0.24)'
  );

  // Grade de juntas de dilatação do piso
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  for (let gx = 1; gx < 12; gx++) {
    const a = worldToScreen(cam, gx, 0, 0.004);
    const b = worldToScreen(cam, gx, 10, 0.004);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let gy = 1; gy < 10; gy++) {
    const a = worldToScreen(cam, 0, gy, 0.004);
    const b = worldToScreen(cam, 12, gy, 0.004);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function drawCutawayWallsAndSunbeams(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera
): void {
  // Parede noroeste (wx = 0, wy = 0..10)
  drawIsoBox(ctx, cam, -0.2, 0, 0, 0.2, 10, 2.25, {
    top: '#445166',
    right: '#323d4f',
    left: '#242c39',
  });
  // Rodapé escuro
  drawIsoBox(ctx, cam, -0.02, 0, 0, 0.05, 10, 0.35, {
    top: '#2a3341',
    right: '#212935',
    left: '#1a212b',
  });
  // Janelas altas (parede noroeste)
  drawIsoBox(ctx, cam, -0.04, 1.6, 1.25, 0.06, 2.8, 0.65, {
    top: '#9bcce8',
    right: '#84bada',
    left: '#5c8ead',
  });
  drawIsoBox(ctx, cam, -0.04, 5.6, 1.25, 0.06, 2.8, 0.65, {
    top: '#9bcce8',
    right: '#84bada',
    left: '#5c8ead',
  });

  // Parede nordeste (wy = 0, wx = 0..12)
  drawIsoBox(ctx, cam, 0, -0.2, 0, 12, 0.2, 2.25, {
    top: '#445166',
    right: '#2b3544',
    left: '#273140',
  });
  drawIsoBox(ctx, cam, 0, -0.02, 0, 12, 0.05, 0.35, {
    top: '#2a3341',
    right: '#1e2530',
    left: '#1a212b',
  });
  // Janelas altas (parede nordeste)
  drawIsoBox(ctx, cam, 2.0, -0.04, 1.25, 3.0, 0.06, 0.65, {
    top: '#9bcce8',
    right: '#6ea4c4',
    left: '#84bada',
  });
  drawIsoBox(ctx, cam, 6.8, -0.04, 1.25, 3.0, 0.06, 0.65, {
    top: '#9bcce8',
    right: '#6ea4c4',
    left: '#84bada',
  });

  // Pilares metálicos verticais
  [0, 5.1, 11.74].forEach((px) => {
    drawIsoBox(ctx, cam, px, -0.2, 0, 0.26, 0.26, 2.4, {
      top: '#596980',
      right: '#3f4c60',
      left: '#2d3746',
    });
  });

  // Feixes suaves de luz da manhã projetados das janelas no piso
  drawIsoFloorRect(
    ctx,
    cam,
    0.1,
    1.7,
    2.4,
    2.6,
    0.006,
    'rgba(246, 211, 138, 0.045)'
  );
  drawIsoFloorRect(
    ctx,
    cam,
    5.8,
    0.4,
    3.2,
    2.2,
    0.006,
    'rgba(246, 211, 138, 0.04)'
  );
}

function drawSectorFloorMarkings(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  uiState: RenderContextState
): void {
  const sectors: Array<{
    id: MachineId;
    wx: number;
    wy: number;
    dx: number;
    dy: number;
    accent: string;
    fill: string;
    label: string;
  }> = [
    {
      id: 'press',
      wx: 0.7,
      wy: 1.2,
      dx: 3.3,
      dy: 3.7,
      accent: 'rgba(235, 160, 48, 0.62)',
      fill: 'rgba(235, 160, 48, 0.075)',
      label: '01 PRENSAGEM',
    },
    {
      id: 'assembly',
      wx: 5.5,
      wy: 1.2,
      dx: 4.3,
      dy: 3.8,
      accent: 'rgba(74, 178, 212, 0.58)',
      fill: 'rgba(74, 178, 212, 0.07)',
      label: '02 MONTAGEM',
    },
    {
      id: 'packaging',
      wx: 6.2,
      wy: 6.0,
      dx: 3.2,
      dy: 3.2,
      accent: 'rgba(66, 186, 132, 0.58)',
      fill: 'rgba(66, 186, 132, 0.07)',
      label: '03 EMBALAGEM',
    },
  ];

  for (const s of sectors) {
    const isSelected = uiState.selectedMachineId === s.id;
    const isHovered = uiState.hoveredMachineId === s.id;
    drawIsoFloorRect(
      ctx,
      cam,
      s.wx,
      s.wy,
      s.dx,
      s.dy,
      0.009,
      isSelected ? 'rgba(248, 250, 252, 0.11)' : s.fill,
      isSelected ? '#f8fafc' : isHovered ? '#cbd5e1' : s.accent,
      isSelected ? 2.4 : isHovered ? 1.9 : 1.3
    );
    const labelWx = s.id === 'assembly' ? s.wx + s.dx - 0.72 : s.wx + s.dx * 0.5;
    const labelWy = s.id === 'assembly' ? s.wy + s.dy - 0.32 : s.wy + s.dy - 0.26;
    drawIsoText(
      ctx,
      cam,
      labelWx,
      labelWy,
      s.label,
      isSelected ? '#f8fafc' : s.accent,
      10
    );
  }

  // Área de expedição
  drawIsoFloorRect(
    ctx,
    cam,
    9.45,
    6.15,
    2.1,
    2.85,
    0.009,
    'rgba(229, 177, 67, 0.055)',
    'rgba(229, 177, 67, 0.36)',
    1.2
  );
  drawIsoText(
    ctx,
    cam,
    10.5,
    8.75,
    'EXPEDIÇÃO',
    'rgba(229, 177, 67, 0.68)',
    9
  );
}

function drawRawStockPallet(ctx: CanvasRenderingContext2D, cam: IsoCamera): void {
  drawShadowEllipse(ctx, cam, 1.0, 2.8, 1.1, 1.3, 0.24);
  drawIsoBox(ctx, cam, 0.55, 2.2, 0, 0.9, 1.2, 0.14, {
    top: '#a57948',
    right: '#7f5930',
    left: '#614222',
  });
  for (let i = 0; i < 4; i++) {
    drawIsoBox(ctx, cam, 0.66, 2.35, 0.14 + i * 0.09, 0.68, 0.9, 0.075, {
      top: '#a4b2c4',
      right: '#6d7f94',
      left: '#4c5b6e',
    });
  }
}

function drawPressMachine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const press = engine.machines.press;
  const mis = engine.incident.misalignment;
  const active = press.status === 'RUNNING';

  // Tremor sutil proporcional ao desalinhamento (sem alerta artificial!)
  const vibAmp = active && mis > 8 ? Math.min(0.062, (mis - 8) * 0.00072) : 0;
  const jitterX = vibAmp > 0 ? Math.sin(uiState.realTimeSec * 46) * vibAmp : 0;
  const jitterY =
    vibAmp > 0 ? Math.cos(uiState.realTimeSec * 39) * vibAmp * 0.72 : 0;

  drawShadowEllipse(ctx, cam, 2.8, 2.8, 2.15, 2.15, 0.28);

  // Eco visual discreto de vibração no piso quando desalinhada
  if (active && mis >= 24) {
    const pulse = (uiState.realTimeSec * 2.1) % 1;
    const p = worldToScreen(cam, 2.8, 2.8, 0.02);
    ctx.strokeStyle = `rgba(245, 168, 42, ${(1 - pulse) * Math.min(0.38, mis / 145)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(
      p.x,
      p.y,
      (0.95 + pulse * 0.58) * cam.unitW * 0.5,
      (0.95 + pulse * 0.58) * cam.unitH * 0.5,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  // Base pesada da prensa
  drawIsoBox(ctx, cam, 2.0, 2.0, 0, 1.6, 1.6, 0.55, {
    top: '#4b5a6e',
    right: '#354254',
    left: '#202a38',
  });

  // Mesa de matriz
  drawIsoBox(ctx, cam, 2.25, 2.25, 0.55, 1.1, 1.1, 0.2, {
    top: '#9ba9bb',
    right: '#68798e',
    left: '#4a596c',
  });

  // 4 Colunas verticais
  const cols = [
    [2.08, 2.08],
    [3.38, 2.08],
    [2.08, 3.38],
    [3.38, 3.38],
  ];
  for (const [cx, cy] of cols) {
    drawIsoBox(ctx, cam, cx, cy, 0.55, 0.14, 0.14, 1.55, {
      top: '#d4dde8',
      right: '#97a7ba',
      left: '#67788d',
    });
  }

  // Cabeçote animado
  const strokeCurve =
    press.status === 'RUNNING'
      ? Math.pow(Math.sin(press.cycleProgress * Math.PI), 2)
      : press.status === 'MAINTENANCE'
        ? 0.05
        : 0.2;
  const ramZ = 1.38 - strokeCurve * 0.58;
  // Quando desalinhada, o cabeçote desloca discretamente para a esquerda (-X)
  const skewShift = active && mis > 10 ? -(mis / 100) * 0.075 * strokeCurve : 0;

  drawIsoBox(
    ctx,
    cam,
    2.22 + jitterX + skewShift,
    2.22 + jitterY,
    ramZ,
    1.16,
    1.16,
    0.34,
    {
      top: '#f0943e',
      right: '#d86d1f',
      left: '#a84f14',
    }
  );

  // Chapa sendo estampada sobre a matriz
  drawIsoBox(ctx, cam, 2.48, 2.48, 0.75, 0.64, 0.64, 0.06, {
    top: '#d2dce8',
    right: '#94a3b8',
    left: '#64748b',
  });

  // Coroa superior + cilindro hidráulico
  const heatWarmth = press.temperature > 62;
  drawIsoBox(
    ctx,
    cam,
    2.0 + jitterX * 0.5,
    2.0 + jitterY * 0.5,
    2.05,
    1.6,
    1.6,
    0.32,
    {
      top: heatWarmth ? '#6e727c' : '#4b657a',
      right: '#354b5e',
      left: '#273848',
    }
  );
  drawIsoCylinder(
    ctx,
    cam,
    2.8 + jitterX * 0.5,
    2.8 + jitterY * 0.5,
    2.37,
    0.42,
    0.42,
    heatWarmth ? '#e59a24' : '#6b7e94',
    heatWarmth ? '#b87616' : '#4a5b6f'
  );

  // Painel elétrico lateral
  drawIsoBox(ctx, cam, 2.02, 3.62, 0.15, 0.65, 0.25, 1.05, {
    top: '#4c5b6e',
    right: '#344152',
    left: '#202a38',
  });

  // Cone de manutenção quando parada
  if (press.status === 'MAINTENANCE' || press.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 3.85, 3.72);
  }

  return computeWorldBounds(cam, 1.8, 1.8, 3.9, 3.95, 2.95);
}

function drawConveyorBelt1(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  drawShadowEllipse(ctx, cam, 4.8, 2.8, 2.3, 0.9, 0.2);

  drawIsoBox(ctx, cam, 3.8, 2.55, 0, 0.14, 0.5, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });
  drawIsoBox(ctx, cam, 5.65, 2.55, 0, 0.14, 0.5, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });

  // Trilho da esteira
  drawIsoBox(ctx, cam, 3.65, 2.45, 0.55, 2.3, 0.7, 0.18, {
    top: '#1e2836',
    right: '#344254',
    left: '#121923',
  });

  // Taliscas animadas
  const count = 7;
  for (let i = 0; i < count; i++) {
    const t = (i / count + engine.belt1Offset) % 1;
    const x = 3.7 + t * 2.15;
    const a = worldToScreen(cam, x, 2.48, 0.735);
    const b = worldToScreen(cam, x, 3.12, 0.735);
    ctx.strokeStyle = 'rgba(155, 172, 192, 0.34)';
    ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Chapas estampadas em trânsito
  for (const item of engine.belt1) {
    const x = 3.72 + item.progress * 2.0;
    const yOffset = item.defective ? item.skewAngle * 0.3 : 0;
    drawIsoBox(ctx, cam, x, 2.66 + yOffset, 0.73, 0.28, 0.28, 0.06, {
      top: item.defective ? '#c2c5cb' : '#e2e8f0',
      right: item.defective ? '#a68067' : '#94a3b8',
      left: item.defective ? '#8c6954' : '#64748b',
    });
  }

  // Fila acumulada na bandeja de entrada da Montagem
  const buf = engine.assemblyInputBuffer;
  for (let i = 0; i < Math.min(6, buf.length); i++) {
    const item = buf[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawIsoBox(
      ctx,
      cam,
      5.85 + col * 0.14,
      2.52 + col * 0.28,
      0.74 + row * 0.065,
      0.22,
      0.22,
      0.055,
      {
        top: item.defective ? '#c2c5cb' : '#e2e8f0',
        right: item.defective ? '#a68067' : '#94a3b8',
        left: item.defective ? '#8c6954' : '#64748b',
      }
    );
  }
}

function drawScrapBin(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  scrappedCount: number
): void {
  drawShadowEllipse(ctx, cam, 5.95, 4.45, 0.85, 0.85, 0.22);
  drawIsoBox(ctx, cam, 5.6, 4.1, 0, 0.7, 0.7, 0.52, {
    top: '#44464f',
    right: '#595b66',
    left: '#2b2d34',
  });
  const layers = Math.min(5, Math.ceil(scrappedCount / 2));
  for (let i = 0; i < layers; i++) {
    drawIsoBox(
      ctx,
      cam,
      5.7 + (i % 2) * 0.12,
      4.2 + ((i + 1) % 2) * 0.1,
      0.24 + i * 0.065,
      0.34,
      0.32,
      0.055,
      {
        top: '#cbd5e1',
        right: '#a37e67',
        left: '#64748b',
      }
    );
  }
}

function drawAssemblyMachine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const asm = engine.machines.assembly;
  const jamShake =
    asm.jammedAnimTimer > 0 ? Math.sin(uiState.realTimeSec * 42) * 0.036 : 0;

  drawShadowEllipse(ctx, cam, 7.2, 2.8, 2.2, 1.9, 0.26);

  // Bancada principal
  drawIsoBox(ctx, cam, 6.2, 2.05, 0, 2.0, 1.5, 0.62, {
    top: '#495a6e',
    right: '#354456',
    left: '#232e3c',
  });

  // Tampo de encaixe
  drawIsoBox(ctx, cam, 6.38, 2.2, 0.62, 1.64, 1.2, 0.12, {
    top: '#8295ab',
    right: '#5d6f85',
    left: '#435366',
  });

  // Pórtico azul-petróleo da montadora
  drawIsoBox(ctx, cam, 6.45, 2.15, 0.74, 0.2, 0.2, 1.15, {
    top: '#4aa3b5',
    right: '#347d8c',
    left: '#255e6b',
  });
  drawIsoBox(ctx, cam, 7.75, 2.15, 0.74, 0.2, 0.2, 1.15, {
    top: '#4aa3b5',
    right: '#347d8c',
    left: '#255e6b',
  });
  drawIsoBox(ctx, cam, 6.42, 2.12, 1.85, 1.56, 0.28, 0.22, {
    top: '#5bb8cb',
    right: '#3d8d9e',
    left: '#2d6e7d',
  });

  // Braço/pinça deslizante
  const slideX =
    asm.status === 'RUNNING'
      ? 6.65 + Math.sin(asm.cycleProgress * Math.PI * 2) * 0.36 + jamShake
      : 7.05;
  const dipZ =
    asm.status === 'RUNNING'
      ? 1.38 - Math.pow(Math.sin(asm.cycleProgress * Math.PI), 2) * 0.36
      : 1.44;
  drawIsoBox(ctx, cam, slideX, 2.48, dipZ, 0.32, 0.34, 0.45, {
    top: '#f0b94b',
    right: '#cf932a',
    left: '#a16e1a',
  });

  // Peça em montagem sobre a bancada
  if (asm.status === 'RUNNING') {
    drawIsoBox(ctx, cam, 7.0 + jamShake, 2.62, 0.74, 0.36, 0.36, 0.12, {
      top: '#d7e2ee',
      right: '#5da6c2',
      left: '#437c94',
    });
  }

  // Armário de componentes ao lado
  drawIsoBox(ctx, cam, 7.65, 3.6, 0, 0.55, 0.45, 0.92, {
    top: '#5b6c80',
    right: '#3f4e60',
    left: '#2d3948',
  });

  if (asm.status === 'MAINTENANCE' || asm.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 8.38, 3.5);
  }

  return computeWorldBounds(cam, 6.0, 1.9, 8.45, 4.1, 2.35);
}

function drawConveyorBelt2(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  // Vai de y = 3.6 até y = 6.35 em x = 7.65..8.35
  drawShadowEllipse(ctx, cam, 8.0, 4.95, 0.9, 2.75, 0.2);

  drawIsoBox(ctx, cam, 7.75, 3.78, 0, 0.5, 0.14, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });
  drawIsoBox(ctx, cam, 7.75, 6.02, 0, 0.5, 0.14, 0.55, {
    top: '#4b5a6e',
    right: '#344152',
    left: '#202a38',
  });

  drawIsoBox(ctx, cam, 7.65, 3.6, 0.55, 0.7, 2.75, 0.18, {
    top: '#1e2836',
    right: '#344254',
    left: '#121923',
  });

  // Taliscas animadas
  const count = 8;
  for (let i = 0; i < count; i++) {
    const t = (i / count + engine.belt2Offset) % 1;
    const y = 3.68 + t * 2.55;
    const a = worldToScreen(cam, 7.68, y, 0.735);
    const b = worldToScreen(cam, 8.32, y, 0.735);
    ctx.strokeStyle = 'rgba(155, 172, 192, 0.34)';
    ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Conjuntos montados na esteira 2
  for (const item of engine.belt2) {
    const y = 3.72 + item.progress * 2.38;
    const xOffset = item.defective ? item.skewAngle * 0.25 : 0;
    drawIsoBox(ctx, cam, 7.82 + xOffset, y, 0.73, 0.32, 0.3, 0.14, {
      top: item.defective ? '#cbd0d6' : '#d6eef5',
      right: item.defective ? '#a68268' : '#4fa2bd',
      left: item.defective ? '#876750' : '#35788f',
    });
  }

  // Fila acumulada na entrada da Embalagem
  const buf = engine.packagingInputBuffer;
  for (let i = 0; i < Math.min(6, buf.length); i++) {
    const item = buf[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawIsoBox(
      ctx,
      cam,
      7.72 + col * 0.28,
      6.16,
      0.74 + row * 0.13,
      0.24,
      0.24,
      0.11,
      {
        top: item.defective ? '#cbd0d6' : '#d6eef5',
        right: item.defective ? '#a68268' : '#4fa2bd',
        left: item.defective ? '#876750' : '#35788f',
      }
    );
  }
}

function drawPackagingMachine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const pack = engine.machines.packaging;
  drawShadowEllipse(ctx, cam, 7.85, 7.4, 2.25, 1.9, 0.26);

  // Base da empacotadora
  drawIsoBox(ctx, cam, 6.8, 6.45, 0, 2.1, 1.7, 0.62, {
    top: '#47596b',
    right: '#344454',
    left: '#232f3d',
  });

  // Túnel selador verde-esmeralda industrial
  drawIsoBox(ctx, cam, 7.05, 6.65, 0.62, 1.45, 1.25, 0.92, {
    top: '#42a377',
    right: '#2f825d',
    left: '#226346',
  });

  // Cabeçote aplicador de fita animado
  const sealDip =
    pack.status === 'RUNNING'
      ? Math.pow(Math.sin(pack.cycleProgress * Math.PI), 2) * 0.14
      : 0;
  drawIsoBox(ctx, cam, 7.35, 6.9, 1.54 - sealDip, 0.78, 0.68, 0.24, {
    top: '#60c294',
    right: '#3a9168',
    left: '#296e4e',
  });

  // Rolo de fita no topo
  drawIsoCylinder(ctx, cam, 7.75, 7.25, 1.78 - sealDip, 0.2, 0.18, '#e5b357', '#b88835');

  // Rampa de saída para o palete
  drawIsoBox(ctx, cam, 8.9, 6.95, 0.42, 0.68, 0.68, 0.16, {
    top: '#637387',
    right: '#465466',
    left: '#323e4d',
  });

  // Caixa saindo da empacotadora no fim do ciclo
  if (pack.status === 'RUNNING' && pack.cycleProgress > 0.55) {
    const slide = (pack.cycleProgress - 0.55) / 0.45;
    drawIsoBox(ctx, cam, 8.75 + slide * 0.55, 7.08, 0.58, 0.38, 0.38, 0.3, {
      top: '#d9b179',
      right: '#bd9055',
      left: '#99713d',
    });
  }

  // Indicador discreto no corpo da empacotadora
  const blink = Math.sin(uiState.realTimeSec * 4) > 0;
  const lamp = worldToScreen(cam, 7.1, 7.9, 1.42);
  ctx.fillStyle =
    pack.status === 'RUNNING'
      ? '#34d399'
      : pack.status === 'MAINTENANCE'
        ? '#ef4444'
        : blink
          ? '#eab308'
          : '#854d0e';
  ctx.beginPath();
  ctx.arc(lamp.x, lamp.y, Math.max(2, 2.8 * cam.zoom), 0, Math.PI * 2);
  ctx.fill();

  if (pack.status === 'MAINTENANCE' || pack.status === 'ADJUSTING') {
    drawMaintenanceCone(ctx, cam, 8.95, 8.35);
  }

  return computeWorldBounds(cam, 6.65, 6.3, 9.45, 8.4, 2.2);
}

function drawDispatchPallet(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  drawShadowEllipse(ctx, cam, 10.45, 7.4, 1.5, 1.6, 0.25);

  // Palete de madeira
  drawIsoBox(ctx, cam, 9.75, 6.6, 0, 1.45, 1.6, 0.14, {
    top: '#a87c4b',
    right: '#845d32',
    left: '#654523',
  });

  // Pilha crescente de caixas expedidas (1 caixa visual a cada 4 unidades)
  const totalBoxes = engine.goodPacked + engine.defectivePacked;
  const visualBoxes = Math.min(27, Math.floor(totalBoxes / 4) + (totalBoxes > 0 ? 1 : 0));

  for (let i = 0; i < visualBoxes; i++) {
    const layer = Math.floor(i / 9);
    const inLayer = i % 9;
    const gx = inLayer % 3;
    const gy = Math.floor(inLayer / 3);
    drawIsoBox(
      ctx,
      cam,
      9.84 + gx * 0.43,
      6.7 + gy * 0.47,
      0.14 + layer * 0.34,
      0.38,
      0.41,
      0.32,
      {
        top: '#dfb982',
        right: '#c1955b',
        left: '#9a7340',
      }
    );
  }
}

function drawWorker(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  w: WorkerState,
  engine: SimulationEngine,
  uiState: RenderContextState
): { minX: number; minY: number; maxX: number; maxY: number } {
  const bob = Math.abs(Math.sin(w.walkCycle)) * 0.06;
  const isRepairing = w.behavior === 'repairing';
  const workTilt = isRepairing
    ? Math.sin(uiState.realTimeSec * 7) * 0.04
    : 0;

  drawShadowEllipse(ctx, cam, w.x, w.y, 0.45, 0.45, 0.26);

  const vestColors: Record<WorkerId, { top: string; right: string; left: string }> = {
    marcos: { top: '#eb9d38', right: '#c97d22', left: '#9e5e15' },
    clara: { top: '#4eb3c9', right: '#358da1', left: '#266c7d' },
    tiago: { top: '#4cb584', right: '#348f65', left: '#246c4b' },
  };
  const vest = vestColors[w.id];

  // Pernas
  drawIsoBox(ctx, cam, w.x - 0.13, w.y - 0.1, 0, 0.26, 0.2, 0.34 + bob * 0.4, {
    top: '#384659',
    right: '#293545',
    left: '#1e2734',
  });

  // Tronco / colete
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.16 + workTilt,
    w.y - 0.13,
    0.34 + bob,
    0.32,
    0.26,
    0.4,
    vest
  );

  // Cabeça
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.12 + workTilt,
    w.y - 0.11,
    0.74 + bob,
    0.24,
    0.22,
    0.22,
    {
      top: '#e7c19e',
      right: '#cf9f7a',
      left: '#b3835f',
    }
  );

  // Capacete de segurança
  drawIsoBox(
    ctx,
    cam,
    w.x - 0.14 + workTilt,
    w.y - 0.13,
    0.94 + bob,
    0.28,
    0.26,
    0.1,
    {
      top: '#f2c94c',
      right: '#d9ab2e',
      left: '#b58a1c',
    }
  );

  // Prop discreto conforme comportamento (prancheta, peça conferida ou ferramenta)
  if (w.behavior === 'checking_clipboard') {
    drawIsoBox(ctx, cam, w.x + 0.15, w.y + 0.05, 0.56 + bob, 0.16, 0.12, 0.05, {
      top: '#e2e8f0',
      right: '#94a3b8',
      left: '#64748b',
    });
  } else if (w.behavior === 'checking_belt' && w.id === 'marcos' && engine.incident.stage >= 1) {
    // Marcos segurando chapa para conferir contra a luz
    drawIsoBox(ctx, cam, w.x + 0.16, w.y - 0.08, 0.6 + bob, 0.18, 0.18, 0.04, {
      top: '#cbd5e1',
      right: '#a68067',
      left: '#64748b',
    });
  } else if (isRepairing) {
    drawIsoBox(ctx, cam, w.x + 0.14, w.y - 0.1, 0.54 + bob, 0.22, 0.06, 0.06, {
      top: '#cbd5e1',
      right: '#94a3b8',
      left: '#64748b',
    });
  }

  // Sinal sutil de observação/dúvida sobre o operador quando percebe algo (não entrega a causa!)
  if (
    !uiState.isTitleScreen &&
    w.concernLevel > 0.42 &&
    w.behavior !== 'repairing'
  ) {
    const bubble = worldToScreen(cam, w.x, w.y, 1.32 + bob);
    const pulse = 0.78 + Math.sin(uiState.realTimeSec * 3.2) * 0.22;
    ctx.save();
    ctx.globalAlpha = pulse * 0.85;
    ctx.fillStyle = 'rgba(20, 26, 36, 0.9)';
    ctx.strokeStyle = 'rgba(235, 160, 48, 0.7)';
    ctx.lineWidth = 1.2;
    const r = Math.max(7, 9 * cam.zoom);
    ctx.beginPath();
    ctx.arc(bubble.x, bubble.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f5c26b';
    ctx.font = `700 ${Math.max(9, Math.round(11 * cam.zoom))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('···', bubble.x, bubble.y);
    ctx.restore();
  }

  return computeWorldBounds(cam, w.x - 0.35, w.y - 0.35, w.x + 0.35, w.y + 0.35, 1.25);
}

function drawMaintenanceCone(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  wx: number,
  wy: number
): void {
  drawIsoBox(ctx, cam, wx - 0.14, wy - 0.14, 0, 0.28, 0.28, 0.06, {
    top: '#ea580c',
    right: '#c2410c',
    left: '#9a3412',
  });
  drawIsoCylinder(ctx, cam, wx, wy, 0.06, 0.11, 0.34, '#f8fafc', '#ea580c');
}

function drawVisualPulses(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine
): void {
  for (let i = 0; i < engine.pulsePool.length; i++) {
    const p = engine.pulsePool[i];
    if (!p.active) continue;
    const t = Math.min(1, p.ageSec / p.maxAgeSec);
    const pt = worldToScreen(cam, p.x, p.y, p.z);

    if (p.kind === 'oil_puff') {
      ctx.save();
      ctx.globalAlpha = (1 - t) * (p.intense ? 0.42 : 0.24);
      ctx.fillStyle = p.intense ? '#cbd5e1' : '#94a3b8';
      const radius = (5 + t * 14) * cam.zoom;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (p.kind === 'press_stroke') {
      ctx.save();
      ctx.globalAlpha = (1 - t) * (p.intense ? 0.52 : 0.24);
      ctx.strokeStyle = p.intense ? '#f59e0b' : '#cbd5e1';
      ctx.lineWidth = (p.intense ? 2 : 1.2) * cam.zoom;
      ctx.beginPath();
      ctx.ellipse(
        pt.x,
        pt.y,
        (10 + t * 24) * cam.zoom,
        (5 + t * 12) * cam.zoom,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    } else if (p.kind === 'spark') {
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(1.5, (3 - t * 2) * cam.zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (p.kind === 'scrap_toss') {
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#a37e67';
      ctx.lineWidth = 1;
      const sz = 5 * cam.zoom;
      ctx.fillRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz * 0.7);
      ctx.strokeRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz * 0.7);
      ctx.restore();
    } else if (p.kind === 'box_done') {
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.7;
      ctx.fillStyle = '#4ade80';
      ctx.font = `700 ${Math.max(10, Math.round(11 * cam.zoom))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('+1', pt.x, pt.y);
      ctx.restore();
    }
  }
}

function drawMachineLabels(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  engine: SimulationEngine,
  uiState: RenderContextState
): void {
  const specs: Array<{
    id: MachineId;
    wx: number;
    wy: number;
    wz: number;
    accent: string;
  }> = [
    { id: 'press', wx: 2.8, wy: 2.8, wz: 3.3, accent: '#eba030' },
    { id: 'assembly', wx: 7.2, wy: 2.8, wz: 2.68, accent: '#4ab2d4' },
    { id: 'packaging', wx: 7.8, wy: 7.3, wz: 2.65, accent: '#42ba84' },
  ];

  for (const s of specs) {
    const m = engine.machines[s.id];
    const p = worldToScreen(cam, s.wx, s.wy, s.wz);
    const isSelected = uiState.selectedMachineId === s.id;
    const isHovered = uiState.hoveredMachineId === s.id;
    const isDowntime = m.status === 'MAINTENANCE' || m.status === 'ADJUSTING';

    const label = isDowntime
      ? `${m.code} · ${Math.ceil(m.downtimeRemainingMin)}m`
      : m.code;

    ctx.save();
    ctx.font = `600 ${Math.max(10, Math.round(11 * cam.zoom))}px "JetBrains Mono", monospace`;
    const textW = ctx.measureText(label).width;
    const padX = 7 * cam.zoom;
    const boxW = textW + padX * 2;
    const boxH = 20 * cam.zoom;

    ctx.fillStyle = isSelected
      ? 'rgba(15, 23, 34, 0.96)'
      : 'rgba(15, 21, 30, 0.84)';
    ctx.strokeStyle = isSelected
      ? '#f8fafc'
      : isHovered
        ? '#cbd5e1'
        : isDowntime
          ? '#f59e0b'
          : s.accent;
    ctx.lineWidth = isSelected ? 1.8 : 1.1;

    ctx.beginPath();
    ctx.roundRect(p.x - boxW * 0.5, p.y - boxH * 0.5, boxW, boxH, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isDowntime ? '#fbbf24' : '#e6edf5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, p.x, p.y + 0.5);
    ctx.restore();
  }
}

function drawObservationReticle(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  machineId: MachineId,
  realTimeSec: number
): void {
  const centerMap: Record<MachineId, { wx: number; wy: number; wz: number }> = {
    press: { wx: 2.8, wy: 2.8, wz: 1.2 },
    assembly: { wx: 7.2, wy: 2.8, wz: 1.0 },
    packaging: { wx: 7.8, wy: 7.3, wz: 1.0 },
  };
  const c = centerMap[machineId];
  const p = worldToScreen(cam, c.wx, c.wy, c.wz);
  const r = (46 + Math.sin(realTimeSec * 3.4) * 3) * cam.zoom;

  ctx.save();
  ctx.strokeStyle = 'rgba(245, 194, 107, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function computeWorldBounds(
  cam: IsoCamera,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  zMax: number
): { minX: number; minY: number; maxX: number; maxY: number } {
  const corners = [
    worldToScreen(cam, x0, y0, 0),
    worldToScreen(cam, x1, y0, 0),
    worldToScreen(cam, x1, y1, 0),
    worldToScreen(cam, x0, y1, 0),
    worldToScreen(cam, x0, y0, zMax),
    worldToScreen(cam, x1, y0, zMax),
    worldToScreen(cam, x1, y1, zMax),
    worldToScreen(cam, x0, y1, zMax),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  // Padding generoso para toque confortável em celular
  const pad = 10;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}
