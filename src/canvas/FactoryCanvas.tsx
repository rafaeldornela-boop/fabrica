import React, { useEffect, useRef } from 'react';
import { getCampusWidth } from '../engine/factoryLayout';
import { SimulationEngine } from '../engine/simulation';
import { GamePhase, MachineId } from '../engine/types';
import { createResponsiveCamera } from './isoMath';
import { hitTestPickTargets } from './picking';
import { ENVIRONMENT_META, FactoryEnvironmentId } from './environments';
import {
  CanvasHighlightTarget,
  getEntityKey,
  PickTarget,
  renderFactoryDiorama,
  SelectedEntity,
} from './factoryRenderer';

interface FactoryCanvasProps {
  engine: SimulationEngine;
  phase: GamePhase;
  selectedEntity: SelectedEntity | null;
  observingMachineId: MachineId | null;
  recenterNonce: number;
  activeEnvironment?: FactoryEnvironmentId;
  uiTalkBubbles?: Partial<
    Record<MachineId, { text: string; createdAtMin: number; expiresAtMin: number }>
  >;
  showExpansionLots?: boolean;
  highlightedTarget?: CanvasHighlightTarget;
  onSelectEntity: (entity: SelectedEntity | null) => void;
  onCameraMoved?: (isOffset: boolean) => void;
}

const MACHINE_FOCUS: Record<MachineId, { wx: number; wy: number }> = {
  press: { wx: 2.9, wy: 2.9 },
  assembly: { wx: 7.1, wy: 2.9 },
  packaging: { wx: 7.9, wy: 7.3 },
};

const DEFAULT_FOCUS = { wx: 5.85, wy: 5.25 };

function targetToEntity(hit: PickTarget): SelectedEntity | null {
  switch (hit.kind) {
    case 'machine':
      return hit.machineId ? { kind: 'machine', machineId: hit.machineId } : null;
    case 'worker':
      return hit.workerId && hit.machineId
        ? { kind: 'worker', workerId: hit.workerId, machineId: hit.machineId }
        : null;
    case 'employee':
      return hit.employeeId ? { kind: 'employee', employeeId: hit.employeeId } : null;
    case 'facility':
      return hit.facilityId ? { kind: 'facility', facilityId: hit.facilityId } : null;
    case 'raw_stock':
      return { kind: 'raw_stock' };
    case 'dispatch_stock':
      return { kind: 'dispatch_stock' };
    case 'vehicle':
      return { kind: 'vehicle' };
    case 'aux_machine':
      return hit.auxMachineId
        ? { kind: 'aux_machine', auxMachineId: hit.auxMachineId }
        : null;
    case 'portal':
      return hit.portalId && hit.targetEnv
        ? { kind: 'portal', portalId: hit.portalId, targetEnv: hit.targetEnv }
        : null;
    case 'expansion_plot':
      return { kind: 'expansion_plot', direction: hit.direction };
    case 'hall_slot':
      return hit.hallId !== undefined &&
        hit.wingIndex !== undefined &&
        hit.gridX !== undefined &&
        hit.gridY !== undefined
        ? {
            kind: 'hall_slot',
            hallId: hit.hallId,
            wingIndex: hit.wingIndex,
            gridX: hit.gridX,
            gridY: hit.gridY,
          }
        : null;
    default:
      return null;
  }
}

const ROTATION_STEP_RAD = Math.PI / 4;
const CAMERA_BTN_CLASS =
  'min-h-[44px] min-w-[44px] rounded-xl bg-white/95 border border-slate-900/15 text-slate-700 hover:text-slate-950 hover:bg-white flex items-center justify-center font-mono text-lg font-bold shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer';

/** Menor giro até a orientação original (múltiplo inteiro de 2π). */
export function snapToNearestTurn(rot: number): number {
  return Math.round(rot / (Math.PI * 2)) * Math.PI * 2;
}

export const FactoryCanvas: React.FC<FactoryCanvasProps> = ({
  engine,
  phase,
  selectedEntity,
  observingMachineId,
  recenterNonce,
  activeEnvironment = 'factory',
  uiTalkBubbles,
  showExpansionLots = true,
  highlightedTarget = null,
  onSelectEntity,
  onCameraMoved,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refs mantêm o loop de renderização completamente isolado de re-renders React
  const propsRef = useRef({
    phase,
    selectedEntity,
    observingMachineId,
    activeEnvironment,
    uiTalkBubbles,
    showExpansionLots,
    highlightedTarget,
    onSelectEntity,
    onCameraMoved,
  });
  propsRef.current = {
    phase,
    selectedEntity,
    observingMachineId,
    activeEnvironment,
    uiTalkBubbles,
    showExpansionLots,
    highlightedTarget,
    onSelectEntity,
    onCameraMoved,
  };

  const cameraRef = useRef({
    panX: 0,
    panY: 0,
    zoom: 1,
    rot: 0,
    rotTarget: 0,
    focusWx: DEFAULT_FOCUS.wx,
    focusWy: DEFAULT_FOCUS.wy,
    hoveredEntityKey: null as string | null,
    pickTargets: [] as PickTarget[],
    sizeW: 1280,
    sizeH: 720,
    transitionAlpha: 0,
  });

  const notifyCameraState = () => {
    const c = cameraRef.current;
    propsRef.current.onCameraMoved?.(
      c.panX !== 0 ||
        c.panY !== 0 ||
        Math.abs(c.zoom - 1) > 0.02 ||
        Math.abs(c.rotTarget) > 0.001
    );
  };

  /** Gira o mundo em passos discretos (animado em direção a `rotTarget`). */
  const rotateBy = (deltaRad: number) => {
    if (propsRef.current.activeEnvironment !== 'factory') return;
    cameraRef.current.rotTarget += deltaRad;
    notifyCameraState();
  };

  const resetRotation = () => {
    cameraRef.current.rotTarget = snapToNearestTurn(cameraRef.current.rot);
    notifyCameraState();
  };

  useEffect(() => {
    const cam = cameraRef.current;
    cam.panX = 0;
    cam.panY = 0;
    cam.zoom = 1;
    cam.rot = 0;
    cam.rotTarget = 0;
    const meta = ENVIRONMENT_META[activeEnvironment];
    cam.focusWx = meta.focusWx - 0.85;
    cam.focusWy = meta.focusWy + 0.55;
    cam.transitionAlpha = 0.28;
    propsRef.current.onCameraMoved?.(false);
  }, [activeEnvironment]);

  useEffect(() => {
    if (recenterNonce === 0) return;
    cameraRef.current.panX = 0;
    cameraRef.current.panY = 0;
    cameraRef.current.zoom = 1;
    // Recentralizar também restaura a orientação original pelo menor giro
    cameraRef.current.rotTarget = snapToNearestTurn(cameraRef.current.rot);
    propsRef.current.onCameraMoved?.(false);
  }, [recenterNonce]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(260, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cameraRef.current.sizeW = w;
      cameraRef.current.sizeH = h;
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    // Exposição invisível apenas para verificação automatizada de hit-targets
    const win = window as unknown as {
      __fabricaGetPickTargets?: () => PickTarget[];
    };
    win.__fabricaGetPickTargets = () => cameraRef.current.pickTargets;

    // Controle de toque/arraste/pinça sem bloquear cliques limpos
    const activePointers = new Map<number, { x: number; y: number }>();
    let pointerDownPos: { x: number; y: number } | null = null;
    let isDragging = false;
    let lastPinchDist: number | null = null;
    let lastPinchAngle: number | null = null;

    const hitTest = (localX: number, localY: number): PickTarget | null =>
      hitTestPickTargets(cameraRef.current.pickTargets, localX, localY, {
        isTouchViewport: cameraRef.current.sizeW < 768,
      });

    const getLocalPos = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const clampPan = (nx: number, ny: number) => {
      const extraSpan = engine.management.expansionLevel * 760;
      cameraRef.current.panX = Math.max(-2400 - extraSpan, Math.min(1900 + extraSpan * 0.65, nx));
      cameraRef.current.panY = Math.max(
        -1450 - extraSpan * 0.55,
        Math.min(1350 + extraSpan * 0.55, ny)
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.phase !== 'playing') return;
      canvas.setPointerCapture(e.pointerId);
      const pos = getLocalPos(e.clientX, e.clientY);
      activePointers.set(e.pointerId, pos);
      if (activePointers.size === 1) {
        pointerDownPos = pos;
        isDragging = false;
        lastPinchDist = null;
      } else if (activePointers.size === 2) {
        isDragging = true;
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        lastPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const pos = getLocalPos(e.clientX, e.clientY);
      if (activePointers.has(e.pointerId)) {
        const prev = activePointers.get(e.pointerId)!;
        activePointers.set(e.pointerId, pos);

        if (activePointers.size === 1 && pointerDownPos) {
          const movedFromDown = Math.hypot(
            pos.x - pointerDownPos.x,
            pos.y - pointerDownPos.y
          );
          if (movedFromDown > 7) {
            isDragging = true;
          }
          if (isDragging) {
            clampPan(
              cameraRef.current.panX + (pos.x - prev.x),
              cameraRef.current.panY + (pos.y - prev.y)
            );
            propsRef.current.onCameraMoved?.(true);
          }
        } else if (activePointers.size === 2) {
          const pts = Array.from(activePointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (lastPinchDist && dist > 10) {
            const factor = dist / lastPinchDist;
            cameraRef.current.zoom = Math.max(
              0.45,
              Math.min(2.35, cameraRef.current.zoom * factor)
            );
            propsRef.current.onCameraMoved?.(true);
          }
          // Giro de dois dedos: rotação 360° do mundo (somente na vista da fábrica)
          const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
          if (
            lastPinchAngle !== null &&
            dist > 40 &&
            propsRef.current.activeEnvironment === 'factory'
          ) {
            let delta = angle - lastPinchAngle;
            while (delta > Math.PI) delta -= Math.PI * 2;
            while (delta < -Math.PI) delta += Math.PI * 2;
            cameraRef.current.rot += delta;
            cameraRef.current.rotTarget = cameraRef.current.rot;
            propsRef.current.onCameraMoved?.(true);
          }
          lastPinchAngle = angle;
          lastPinchDist = dist;
        }
        return;
      }

      // Hover desktop
      if (propsRef.current.phase === 'playing') {
        const hit = hitTest(pos.x, pos.y);
        cameraRef.current.hoveredEntityKey = getEntityKey(hit);
        canvas.style.cursor = hit ? 'pointer' : 'grab';
      } else {
        cameraRef.current.hoveredEntityKey = null;
        canvas.style.cursor = 'default';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      const pos = getLocalPos(e.clientX, e.clientY);
      const wasSingleTap = activePointers.size === 1 && !isDragging;
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        lastPinchDist = null;
        lastPinchAngle = null;
      }
      if (activePointers.size === 0) {
        pointerDownPos = null;
        isDragging = false;
      }

      if (wasSingleTap && propsRef.current.phase === 'playing') {
        const hit = hitTest(pos.x, pos.y);
        propsRef.current.onSelectEntity(hit ? targetToEntity(hit) : null);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (propsRef.current.phase !== 'playing') return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      cameraRef.current.zoom = Math.max(
        0.45,
        Math.min(2.35, cameraRef.current.zoom * factor)
      );
      propsRef.current.onCameraMoved?.(true);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (propsRef.current.phase !== 'playing') return;
      const activeEl = document.activeElement;
      if (activeEl && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName)) {
        return;
      }
      const step = 80;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dx = step;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dx = -step;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dy = step;
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dy = -step;
      if (dx !== 0 || dy !== 0) {
        clampPan(cameraRef.current.panX + dx, cameraRef.current.panY + dy);
        propsRef.current.onCameraMoved?.(true);
      }
      if (e.key === 'q' || e.key === 'Q') rotateBy(-ROTATION_STEP_RAD);
      else if (e.key === 'e' || e.key === 'E') rotateBy(ROTATION_STEP_RAD);
    };

    const clearPointers = () => {
      activePointers.clear();
      pointerDownPos = null;
      isDragging = false;
      lastPinchDist = null;
      lastPinchAngle = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', clearPointers);

    // Loop de renderização desacoplado de React com cadência estável (~30fps)
    let rafId = 0;
    let paceTimerId = 0;
    let disposed = false;
    let lastTimestamp = performance.now();

    const scheduleNext = () => {
      if (disposed) return;
      paceTimerId = window.setTimeout(() => {
        if (!disposed) rafId = requestAnimationFrame(frame);
      }, 28);
    };

    const frame = (now: number) => {
      if (disposed) return;
      const frameGapMs = Math.max(0, now - lastTimestamp);
      const rawDt = frameGapMs / 1000;
      lastTimestamp = now;
      const clampedDt = Math.min(0.05, rawDt);
      const realTimeSec = now / 1000;

      const {
        phase: curPhase,
        selectedEntity: curSelected,
        observingMachineId: obsId,
        activeEnvironment: rawEnv,
        uiTalkBubbles: curTalkBubbles,
        showExpansionLots: curShowExpansionLots,
        highlightedTarget: curHighlightedTarget,
      } = propsRef.current;
      const curEnv: FactoryEnvironmentId =
        curPhase === 'title' ? 'factory' : rawEnv;

      if (curPhase === 'title') {
        engine.stepAmbientPreview(clampedDt);
      } else if (curPhase === 'playing') {
        engine.step(clampedDt);
      }

      const camState = cameraRef.current;
      const isDesktop = camState.sizeW >= 900;

      // Reserva discreta para o bottom sheet não tampar o objeto selecionado
      const rightReserve =
        curPhase === 'playing' && curSelected && isDesktop ? 360 : 0;
      const bottomReserve =
        curPhase === 'playing' && curSelected && !isDesktop
          ? Math.round(camState.sizeH * 0.34)
          : 0;

      const expLevel = engine.management.expansionLevel;
      const campusWidth = getCampusWidth(expLevel);
      let targetWx = expLevel === 0 ? DEFAULT_FOCUS.wx : campusWidth * 0.36;
      let targetWy = expLevel === 0 ? DEFAULT_FOCUS.wy : 5.25;
      let effectiveZoom = camState.zoom;

      if (curPhase === 'title') {
        targetWx = 4.6 + Math.sin(realTimeSec * 0.25) * 0.32;
        targetWy = 5.4 + Math.cos(realTimeSec * 0.2) * 0.22;
        effectiveZoom = 1.04;
      } else if (curEnv !== 'factory') {
        const envMeta = ENVIRONMENT_META[curEnv];
        targetWx = envMeta.focusWx;
        targetWy = envMeta.focusWy;
        if (camState.panX === 0 && camState.panY === 0 && camState.zoom === 1) {
          const isNarrow = camState.sizeW < 540;
          effectiveZoom = envMeta.defaultZoom * (isNarrow ? 0.88 : 1.04);
        }
      } else if (obsId) {
        targetWx = MACHINE_FOCUS[obsId].wx;
        targetWy = MACHINE_FOCUS[obsId].wy;
        effectiveZoom = Math.max(camState.zoom, 1.25);
      } else if (camState.panX === 0 && camState.panY === 0 && camState.zoom === 1) {
        const isNarrow = camState.sizeW < 540;
        // Mantém os componentes maiores e táteis sem cortar estações nas bordas
        effectiveZoom = isNarrow ? 0.96 : 1.04;
      }

      // Rotação suavizada; ao chegar na orientação original zera exatamente (caminho sem rotação)
      const rotDiff = camState.rotTarget - camState.rot;
      if (Math.abs(rotDiff) > 0.0008) {
        camState.rot += rotDiff * (1 - Math.exp(-clampedDt * 9));
      } else {
        camState.rot = camState.rotTarget;
      }
      if (camState.rot === camState.rotTarget && Math.abs(camState.rot) >= Math.PI * 2 - 1e-6) {
        const turns = Math.round(camState.rot / (Math.PI * 2));
        camState.rot -= turns * Math.PI * 2;
        camState.rotTarget = camState.rot;
      }
      const effectiveRot = curPhase === 'title' || curEnv !== 'factory' ? 0 : camState.rot;

      const lerpAlpha = 1 - Math.exp(-clampedDt * 5.2);
      camState.focusWx += (targetWx - camState.focusWx) * lerpAlpha;
      camState.focusWy += (targetWy - camState.focusWy) * lerpAlpha;

      const cam = createResponsiveCamera(
        camState.sizeW,
        camState.sizeH,
        curPhase === 'title' ? 0 : camState.panX,
        curPhase === 'title' ? 0 : camState.panY,
        effectiveZoom,
        camState.focusWx,
        camState.focusWy,
        rightReserve,
        bottomReserve,
        effectiveRot
      );

      camState.pickTargets = renderFactoryDiorama(
        ctx,
        camState.sizeW,
        camState.sizeH,
        cam,
        engine,
        {
          selectedEntity: curSelected,
          hoveredEntityKey: camState.hoveredEntityKey,
          observingMachineId: obsId,
          isTitleScreen: curPhase === 'title',
          realTimeSec,
          activeEnvironment: curEnv,
          uiTalkBubbles: curTalkBubbles,
          showExpansionLots: curShowExpansionLots,
          highlightedTarget: curHighlightedTarget,
        }
      );

      if (camState.transitionAlpha > 0.005) {
        ctx.save();
        ctx.fillStyle = `rgba(232, 241, 244, ${camState.transitionAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, camState.sizeW, camState.sizeH);
        ctx.restore();
        camState.transitionAlpha = Math.max(
          0,
          camState.transitionAlpha - clampedDt * 2.4
        );
      }

      scheduleNext();
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(paceTimerId);
      ro.disconnect();
      delete win.__fabricaGetPickTargets;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', clearPointers);
    };
  }, [engine]);

  const adjustZoom = (factor: number) => {
    cameraRef.current.zoom = Math.max(
      0.45,
      Math.min(2.35, cameraRef.current.zoom * factor)
    );
    propsRef.current.onCameraMoved?.(
      cameraRef.current.panX !== 0 ||
        cameraRef.current.panY !== 0 ||
        Math.abs(cameraRef.current.zoom - 1) > 0.02 ||
        Math.abs(cameraRef.current.rotTarget) > 0.001
    );
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-full h-full overflow-hidden select-none"
      data-testid="factory-viewport"
    >
      <canvas
        ref={canvasRef}
        data-testid="factory-canvas"
        className="block w-full h-full touch-none"
        aria-label="Diorama isométrico da fábrica em funcionamento"
      />
      {phase === 'playing' && (
        <div
          className={`fixed left-2.5 sm:left-4 bottom-[72px] sm:bottom-[76px] z-20 flex flex-col gap-1.5 ${
            selectedEntity ? 'hidden md:flex' : 'flex'
          }`}
          aria-label="Controles de aproximação da câmera"
        >
          <button
            type="button"
            data-testid="zoom-in-btn"
            onClick={() => adjustZoom(1.2)}
            aria-label="Aproximar câmera"
            title="Aproximar câmera"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/95 border border-slate-900/15 text-slate-700 hover:text-slate-950 hover:bg-white flex items-center justify-center font-mono text-lg font-bold shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer"
          >
            +
          </button>
          <button
            type="button"
            data-testid="zoom-out-btn"
            onClick={() => adjustZoom(0.82)}
            aria-label="Afastar câmera"
            title="Afastar câmera"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/95 border border-slate-900/15 text-slate-700 hover:text-slate-950 hover:bg-white flex items-center justify-center font-mono text-lg font-bold shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer"
          >
            −
          </button>
          {activeEnvironment === 'factory' && (
            <>
              <button
                type="button"
                data-testid="rotate-left-btn"
                onClick={() => rotateBy(-ROTATION_STEP_RAD)}
                aria-label="Girar vista para a esquerda"
                title="Girar vista (45°)"
                className={CAMERA_BTN_CLASS}
              >
                ⟲
              </button>
              <button
                type="button"
                data-testid="rotate-right-btn"
                onClick={() => rotateBy(ROTATION_STEP_RAD)}
                aria-label="Girar vista para a direita"
                title="Girar vista (45°)"
                className={CAMERA_BTN_CLASS}
              >
                ⟳
              </button>
              <button
                type="button"
                data-testid="rotate-reset-btn"
                onClick={resetRotation}
                aria-label="Restaurar orientação original"
                title="Restaurar orientação original"
                className={CAMERA_BTN_CLASS}
              >
                N
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
