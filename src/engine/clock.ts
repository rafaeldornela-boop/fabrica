import { SpeedMultiplier } from './types';

export const SHIFT_DURATION_MIN = 480; // 08:00 até 16:00 (turno de 8 horas)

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
