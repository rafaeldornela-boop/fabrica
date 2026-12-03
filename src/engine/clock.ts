import { SpeedMultiplier } from './types';

export const SHIFT_DURATION_MIN = 480; // 08:00 até 16:00 (turno de 8 horas)

export type ShiftRoutinePhaseId =
  | 'shift_start'
  | 'production'
  | 'break_rotation'
  | 'shift_handover'
  | 'closing';

export interface ShiftRoutinePhase {
  id: ShiftRoutinePhaseId;
  label: string;
  minuteInShift: number;
}

export function getShiftRoutinePhase(
  elapsedMin: number,
  activeShift: 1 | 2 | 3,
  shiftCount: 1 | 2 | 3
): ShiftRoutinePhase {
  const minuteInShift = Math.max(0, elapsedMin - (activeShift - 1) * SHIFT_DURATION_MIN);
  if (minuteInShift < 12) {
    return { id: 'shift_start', label: 'Início do expediente', minuteInShift };
  }
  if (minuteInShift >= 190 && minuteInShift < 275) {
    return { id: 'break_rotation', label: 'Rodízio de pausas', minuteInShift };
  }
  if (minuteInShift >= 462) {
    return activeShift < shiftCount
      ? { id: 'shift_handover', label: 'Troca de turno', minuteInShift }
      : { id: 'closing', label: 'Encerramento', minuteInShift };
  }
  return { id: 'production', label: 'Produção em curso', minuteInShift };
}

/**
 * Relógio contínuo do turno.
 * Regra fundamental: o tempo nunca pausa durante a jogabilidade.
 * Velocidade normal (1x) = 1 minuto de jogo por segundo real.
 * Velocidade acelerada (3x) = 3 minutos de jogo por segundo real.
 */
export class ShiftClock {
  public elapsedMin = 0;
  public speed: SpeedMultiplier = 1;
  public durationMin = SHIFT_DURATION_MIN;

  public get isFinished(): boolean {
    return this.elapsedMin >= this.durationMin;
  }

  public reset(durationMin = SHIFT_DURATION_MIN): void {
    this.elapsedMin = 0;
    this.speed = 1;
    this.durationMin = durationMin;
  }

  public setDuration(durationMin: number): boolean {
    if (durationMin < this.elapsedMin) return false;
    this.durationMin = Math.max(SHIFT_DURATION_MIN, durationMin);
    return true;
  }

  public setSpeed(speed: SpeedMultiplier): void {
    this.speed = speed;
  }

  public advance(realDeltaSec: number): number {
    if (this.isFinished) {
      return 0;
    }
    // Clamp <= 0.05s impede saltos bruscos quando a aba perde foco ou oscila FPS
    const safeRealDt = Math.min(0.05, Math.max(0, realDeltaSec));
    const requestedGameDt = safeRealDt * this.speed;
    const remaining = this.durationMin - this.elapsedMin;
    const actualGameDt = Math.min(remaining, requestedGameDt);
    this.elapsedMin += actualGameDt;
    return actualGameDt;
  }
}
