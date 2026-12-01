import { formatShiftTime } from './formatters';
import { FactoryIssues, MachineId, MachineState, TimelineEvent } from './types';

export function createInitialFactoryIssues(): FactoryIssues {
  return {
    assemblyLeak: 0,
    assemblyLeakHoldMin: 0,
    assemblyLeakFixed: false,
    assemblyLeakSignalEmitted: false,
    assemblyLeakImpactEmitted: false,
    assemblyLeakSevereEmitted: false,
    assemblyLeakSignalTimeMin: null,
    packagingBearingWear: 0,
    packagingBearingHoldMin: 0,
    packagingBearingFixed: false,
    packagingBearingSignalEmitted: false,
    packagingBearingImpactEmitted: false,
    packagingBearingSevereEmitted: false,
    packagingBearingSignalTimeMin: null,
    tapeCapacity: 46,
    tapeRemaining: 46,
    spareTapeRolls: 2,
    tapeLowEmitted: false,
    tapeLowTimeMin: null,
    tapeOutEmitted: false,
    tapeOutTimeMin: null,
    packagingSealDefects: 0,
    packagingSealDefectEmitted: false,
  };
}

export function updateFactoryIssues(
  issues: FactoryIssues,
  machines: Record<MachineId, MachineState>,
  elapsedMin: number,
  dt: number,
  emit: (event: Omit<TimelineEvent, 'id'>) => void,
  mechanicsOnDuty = 0
): void {
  const assembly = machines.assembly;
  const packaging = machines.packaging;
  const mechanicalProtection = Math.max(0.48, 1 - mechanicsOnDuty * 0.16);

  // Falhas mecânicas acumulam apenas durante trabalho real, não enquanto a máquina está parada.
  if (assembly.status === 'RUNNING' && assembly.totalProcessed >= 10 && !issues.assemblyLeakFixed) {
    if (issues.assemblyLeakHoldMin > 0) {
      issues.assemblyLeakHoldMin = Math.max(0, issues.assemblyLeakHoldMin - dt);
    }
    const relief = issues.assemblyLeakHoldMin > 0 ? 0.28 : 1;
    issues.assemblyLeak = Math.min(100, issues.assemblyLeak + dt * 0.16 * relief * mechanicalProtection);
  }

  if (packaging.status === 'RUNNING' && packaging.totalProcessed >= 9 && !issues.packagingBearingFixed) {
    if (issues.packagingBearingHoldMin > 0) {
      issues.packagingBearingHoldMin = Math.max(0, issues.packagingBearingHoldMin - dt);
    }
    const relief = issues.packagingBearingHoldMin > 0 ? 0.3 : 1;
    issues.packagingBearingWear = Math.min(100, issues.packagingBearingWear + dt * 0.17 * relief * mechanicalProtection);
  }

  if (issues.assemblyLeak >= 12 && !issues.assemblyLeakSignalEmitted) {
    issues.assemblyLeakSignalEmitted = true;
    issues.assemblyLeakSignalTimeMin = elapsedMin;
    assembly.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: 'Operador relatou retorno pneumático mais lento e pequena queda de pressão no conjunto da pinça.',
      kind: 'shift_auto',
    });
    emit({
      timeMin: elapsedMin, category: 'clue', machineId: 'assembly',
      title: 'Retorno irregular na Montagem M-02',
      description: 'Clara precisou aguardar um instante a mais para o braço pneumático retornar ao ponto inicial.',
    });
  }

  if (issues.assemblyLeak >= 34 && !issues.assemblyLeakImpactEmitted) {
    issues.assemblyLeakImpactEmitted = true;
    assembly.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: 'Ciclo pneumático perdeu força sob carga; pinça apresentou duas hesitações durante o lote.',
      kind: 'shift_auto',
    });
    emit({
      timeMin: elapsedMin, category: 'factory_hidden', machineId: 'assembly',
      title: 'Perda de cadência na M-02',
      description: 'A pressão de trabalho já não mantém o mesmo ritmo entre ciclos. O acúmulo na entrada começa a oscilar.',
    });
  }

  if (issues.assemblyLeak >= 66 && !issues.assemblyLeakSevereEmitted) {
    issues.assemblyLeakSevereEmitted = true;
    emit({
      timeMin: elapsedMin, category: 'clue', machineId: 'assembly',
      title: 'Clara interrompeu a sequência para conferir a pinça',
      description: 'O braço pneumático perdeu força no fechamento. A operadora passou a conferir encaixes antes de liberar as peças.',
    });
  }

  if (issues.packagingBearingWear >= 14 && !issues.packagingBearingSignalEmitted) {
    issues.packagingBearingSignalEmitted = true;
    issues.packagingBearingSignalTimeMin = elapsedMin;
    packaging.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: 'Ruído grave intermitente no eixo do conjunto de selagem; sem bloqueio de produção.',
      kind: 'shift_auto',
    });
    emit({
      timeMin: elapsedMin, category: 'clue', machineId: 'packaging',
      title: 'Ruído diferente na Empacotadora E-03',
      description: 'Tiago percebeu um ronco curto no cabeçote de selagem, principalmente no fim do ciclo.',
    });
  }

  if (issues.packagingBearingWear >= 38 && !issues.packagingBearingImpactEmitted) {
    issues.packagingBearingImpactEmitted = true;
    packaging.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: 'Vibração do conjunto de selagem aumentou e a temperatura do alojamento subiu gradualmente.',
      kind: 'shift_auto',
    });
    emit({
      timeMin: elapsedMin, category: 'factory_hidden', machineId: 'packaging',
      title: 'Vibração crescente no cabeçote de selagem',
      description: 'O rolamento do eixo está perdendo suavidade. A selagem continua, mas cada ciclo demora um pouco mais.',
    });
  }

  if (issues.packagingBearingWear >= 68 && !issues.packagingBearingSevereEmitted) {
    issues.packagingBearingSevereEmitted = true;
    emit({
      timeMin: elapsedMin, category: 'clue', machineId: 'packaging',
      title: 'A Empacotadora E-03 começou a trepidar',
      description: 'O conjunto oscila visivelmente durante a selagem. Tiago está acompanhando o cabeçote entre as caixas.',
    });
  }

  if (issues.tapeRemaining <= 14 && issues.tapeRemaining > 0 && !issues.tapeLowEmitted) {
    issues.tapeLowEmitted = true;
    issues.tapeLowTimeMin = elapsedMin;
    packaging.maintenanceHistory.push({
      timestampLabel: `Hoje ${formatShiftTime(elapsedMin)}`,
      note: `Rolo de fita próximo do fim. Restam aproximadamente ${issues.tapeRemaining} caixas de material.`,
      kind: 'shift_auto',
    });
    emit({
      timeMin: elapsedMin, category: 'clue', machineId: 'packaging',
      title: 'Rolo de fita está no fim',
      description: 'Tiago separou um rolo reserva e deixou a caixa de material ao lado da empacotadora.',
    });
  }
}
