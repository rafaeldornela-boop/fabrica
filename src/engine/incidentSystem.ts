import { formatShiftTime } from './formatters';
import { IncidentState, MachineId, MachineState, TimelineEvent } from './types';

export function createInitialIncident(): IncidentState {
  return {
    misalignment: 0,
    stage: 0,
    rootCauseFixed: false,
    adjustHoldRemainingMin: 0,
    quickAdjustCount: 0,
    pressFirstDefectTimeMin: null,
    assemblyFirstDefectTimeMin: null,
    packagingStarvedTimeMin: null,
    telemetry0842Emitted: false,
    telemetry0924Emitted: false,
    telemetry1018Emitted: false,
    stage1EventEmitted: false,
    stage2EventEmitted: false,
    stage3EventEmitted: false,
    stage4EventEmitted: false,
  };
}

export function updateIncidentProgression(
  incident: IncidentState,
  machines: Record<MachineId, MachineState>,
  elapsedMin: number,
  gameDt: number,
  emitTimelineEvent: (event: Omit<TimelineEvent, 'id'>) => void
): void {
  const press = machines.press;

  // Ocorrência determinística inicia às 08:30 (30 min de turno)
  if (elapsedMin >= 30 && !incident.rootCauseFixed) {
    if (press.status !== 'MAINTENANCE' && press.status !== 'ADJUSTING') {
      let ratePerMin = 0.34;
      if (incident.adjustHoldRemainingMin > 0) {
        incident.adjustHoldRemainingMin = Math.max(
          0,
          incident.adjustHoldRemainingMin - gameDt
        );
        ratePerMin = 0.05;
      }
      incident.misalignment = Math.min(
        100,
        incident.misalignment + ratePerMin * gameDt
      );
    }
  }

  // Estágio qualitativo que governa sinais ambientais e percepção dos operadores
  if (incident.misalignment < 6) {
    incident.stage = 0;
  } else if (incident.misalignment < 22) {
    incident.stage = 1;
  } else if (incident.misalignment < 48) {
    incident.stage = 2;
  } else if (incident.misalignment < 72) {
    incident.stage = 3;
  } else {
    incident.stage = 4;
  }

  // Marcos determinísticos gravados silenciosamente para histórico e relatório final
  if (incident.stage >= 1 && !incident.stage1EventEmitted) {
    incident.stage1EventEmitted = true;
    emitTimelineEvent({
      timeMin: elapsedMin,
      category: 'factory_hidden',
      machineId: 'press',
      title: 'Início de desalinhamento na Prensa P-01',
      description:
        'O calço provisório da guia esquerda cedeu levemente, iniciando vibração discreta no fim do curso.',
    });
  }

  if (
    elapsedMin >= 42 &&
    !incident.telemetry0842Emitted &&
    !incident.rootCauseFixed
  ) {
    incident.telemetry0842Emitted = true;
    press.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: 'Registro automático: micro-pico de pressão no retorno do cilindro (dentro da tolerância).',
      kind: 'shift_auto',
    });
    emitTimelineEvent({
      timeMin: elapsedMin,
      category: 'clue',
      machineId: 'press',
      title: 'Pista no histórico da P-01',
      description:
        'Log automático registrou micro-pico de pressão na prensagem sem parar a linha.',
    });
  }

  if (incident.stage >= 2 && !incident.stage2EventEmitted) {
    incident.stage2EventEmitted = true;
    emitTimelineEvent({
      timeMin: elapsedMin,
      category: 'clue',
      machineId: 'press',
      title: 'Marcos intensificou inspeção visual na esteira',
      description:
        'Chapas começaram a apresentar rebarba leve à esquerda; operador passou a conferir peças com mais frequência.',
    });
  }

  if (
    elapsedMin >= 84 &&
    !incident.telemetry0924Emitted &&
    !incident.rootCauseFixed &&
    incident.misalignment >= 14
  ) {
    incident.telemetry0924Emitted = true;
    press.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: 'Sensor de curso registrou variação de tempo de ciclo (+0,4 s na descida).',
      kind: 'shift_auto',
    });
  }

  if (incident.stage >= 3 && !incident.stage3EventEmitted) {
    incident.stage3EventEmitted = true;
    emitTimelineEvent({
      timeMin: elapsedMin,
      category: 'factory_hidden',
      machineId: 'press',
      title: 'Desalinhamento moderado a severo na P-01',
      description:
        'Desgaste acelerado na guia direita; aquecimento hidráulico e alta taxa de chapas empenadas.',
    });
  }

  if (
    elapsedMin >= 138 &&
    !incident.telemetry1018Emitted &&
    !incident.rootCauseFixed &&
    incident.misalignment >= 28
  ) {
    incident.telemetry1018Emitted = true;
    press.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: 'Oscilação intermitente de pressão na descida; vibração acima da faixa basal.',
      kind: 'shift_auto',
    });
  }

  if (incident.stage >= 4 && !incident.stage4EventEmitted) {
    incident.stage4EventEmitted = true;
    emitTimelineEvent({
      timeMin: elapsedMin,
      category: 'factory_hidden',
      machineId: 'press',
      title: 'Operação crítica na Prensa P-01',
      description:
        'Batida fora de centro comprometeu o ritmo da fábrica e pressionou os prazos de expedição.',
    });
  }
}

export function getPressDefectProbability(misalignment: number): number {
  if (misalignment <= 8) return 0;
  return Math.min(0.7, Math.pow((misalignment - 8) / 92, 1.1) * 0.65);
}
