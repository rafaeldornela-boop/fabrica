import { InterventionType, InvestigationTool, MachineStatus } from './types';

export const SHIFT_START_HOUR = 8;

export function formatShiftTime(elapsedMin: number): string {
  const totalMinutes = SHIFT_START_HOUR * 60 + Math.max(0, Math.floor(elapsedMin + 0.0001));
  const day = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  const clock = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  return day > 0 ? `D+${day} ${clock}` : clock;
}

export function formatDurationMin(minutes: number): string {
  const rounded = Math.max(1, Math.round(minutes));
  return `${rounded} min`;
}

export function formatMachineStatus(status: MachineStatus): string {
  switch (status) {
    case 'RUNNING':
      return 'Em operação';
    case 'STARVED':
      return 'Aguardando peça';
    case 'NO_MATERIAL':
      return 'Sem material';
    case 'BLOCKED':
      return 'Saída cheia';
    case 'ADJUSTING':
      return 'Em ajuste rápido';
    case 'MAINTENANCE':
      return 'Em manutenção';
  }
}

export function getStatusTone(status: MachineStatus): 'ok' | 'warn' | 'down' {
  switch (status) {
    case 'RUNNING':
      return 'ok';
    case 'STARVED':
    case 'NO_MATERIAL':
    case 'BLOCKED':
    case 'ADJUSTING':
      return 'warn';
    case 'MAINTENANCE':
      return 'down';
  }
}

export function getToolLabel(tool: InvestigationTool): string {
  switch (tool) {
    case 'observe':
      return 'Observar de perto';
    case 'inspect':
      return 'Inspecionar condições';
    case 'history':
      return 'Consultar histórico';
    case 'quality':
      return 'Verificar qualidade';
    case 'talk':
      return 'Conversar com operador';
  }
}

export function getToolShortLabel(tool: InvestigationTool): string {
  switch (tool) {
    case 'observe':
      return 'Observar';
    case 'inspect':
      return 'Inspecionar';
    case 'history':
      return 'Histórico';
    case 'quality':
      return 'Qualidade';
    case 'talk':
      return 'Operador';
  }
}

export function getInterventionLabel(type: InterventionType): string {
  switch (type) {
    case 'maintenance':
      return 'Parar para manutenção';
    case 'quick_adjust':
      return 'Fazer ajuste rápido';
    case 'replace_tape':
      return 'Trocar rolo de fita';
    case 'continue':
      return 'Continuar produzindo';
  }
}
