import { FactoryIssues, MachineId, MachineState } from './types';

export function createInitialMachines(): Record<MachineId, MachineState> {
  return {
    press: {
      id: 'press',
      code: 'P-01',
      name: 'Prensa Hidráulica P-01',
      sectorName: 'Prensagem',
      workerId: 'marcos',
      status: 'RUNNING',
      cycleDurationMin: 3.5,
      cycleProgress: 0.15,
      downtimeRemainingMin: 0,
      pendingIntervention: null,
      conservation: 86,
      wear: 14,
      temperature: 44,
      vibration: 1.7,
      efficiency: 100,
      productionQuality: 100,
      maintenanceHistory: [
        {
          timestampLabel: 'Há 14 dias',
          note: 'Troca de óleo hidráulico e limpeza do filtro de retorno.',
          kind: 'past',
        },
        {
          timestampLabel: 'Há 5 dias',
          note: 'Calço provisório na guia esquerda após folga leve na coluna B. Reavaliar alinhamento em 200h.',
          kind: 'past',
        },
        {
          timestampLabel: 'Hoje 07:45',
          note: 'Partida a frio pré-turno sem anomalias registradas.',
          kind: 'past',
        },
      ],
      totalProcessed: 0,
      defectsGenerated: 0,
      scrappedCount: 0,
      jammedAnimTimer: 0,
      lastCycleBurstAt: -10,
      starvedAccumulatorMin: 0,
      starvedLogEmitted: false,
      jamLogEmitted: false,
      modelId: 'press_std',
      modelTier: 1,
      installDurationMin: 0,
      installRemainingMin: 0,
      speedMultiplier: 1,
      qualityBonus: 0,
      wearMultiplier: 1,
      powerCostPerShift: 0,
    },
    assembly: {
      id: 'assembly',
      code: 'M-02',
      name: 'Estação de Montagem M-02',
      sectorName: 'Montagem',
      workerId: 'clara',
      status: 'STARVED',
      cycleDurationMin: 3.5,
      cycleProgress: 0,
      downtimeRemainingMin: 0,
      pendingIntervention: null,
      conservation: 91,
      wear: 11,
      temperature: 41,
      vibration: 1.4,
      efficiency: 100,
      productionQuality: 100,
      maintenanceHistory: [
        {
          timestampLabel: 'Há 9 dias',
          note: 'Lubrificação dos atuadores pneumáticos e pinça de encaixe.',
          kind: 'past',
        },
        {
          timestampLabel: 'Hoje 07:50',
          note: 'Calibração de torque e curso dentro do padrão.',
          kind: 'past',
        },
      ],
      totalProcessed: 0,
      defectsGenerated: 0,
      scrappedCount: 0,
      jammedAnimTimer: 0,
      lastCycleBurstAt: -10,
      starvedAccumulatorMin: 0,
      starvedLogEmitted: false,
      jamLogEmitted: false,
      modelId: 'assembly_std',
      modelTier: 1,
      installDurationMin: 0,
      installRemainingMin: 0,
      speedMultiplier: 1,
      qualityBonus: 0,
      wearMultiplier: 1,
      powerCostPerShift: 0,
    },
    packaging: {
      id: 'packaging',
      code: 'E-03',
      name: 'Empacotadora E-03',
      sectorName: 'Embalagem',
      workerId: 'tiago',
      status: 'STARVED',
      cycleDurationMin: 3.5,
      cycleProgress: 0,
      downtimeRemainingMin: 0,
      pendingIntervention: null,
      conservation: 93,
      wear: 9,
      temperature: 39,
      vibration: 1.2,
      efficiency: 100,
      productionQuality: 100,
      maintenanceHistory: [
        {
          timestampLabel: 'Há 18 dias',
          note: 'Substituição da lâmina de corte da fita e limpeza de roletes.',
          kind: 'past',
        },
        {
          timestampLabel: 'Hoje 07:55',
          note: 'Sensor óptico de entrada conferido e limpo.',
          kind: 'past',
        },
      ],
      totalProcessed: 0,
      defectsGenerated: 0,
      scrappedCount: 0,
      jammedAnimTimer: 0,
      lastCycleBurstAt: -10,
      starvedAccumulatorMin: 0,
      starvedLogEmitted: false,
      jamLogEmitted: false,
      modelId: 'packaging_std',
      modelTier: 1,
      installDurationMin: 0,
      installRemainingMin: 0,
      speedMultiplier: 1,
      qualityBonus: 0,
      wearMultiplier: 1,
      powerCostPerShift: 0,
    },
  };
}

export function updateMachineInternalMetrics(
  machines: Record<MachineId, MachineState>,
  misalignment: number,
  gameDt: number,
  assemblyDefectPressure: number,
  packagingStarvedRatio: number,
  issues?: FactoryIssues
): void {
  const press = machines.press;
  const assembly = machines.assembly;
  const packaging = machines.packaging;

  // Prensa P-01: reage diretamente ao desalinhamento interno
  if (press.status === 'MAINTENANCE') {
    press.temperature = Math.max(36, press.temperature - gameDt * 1.4);
    press.vibration = Math.max(0.2, press.vibration - gameDt * 1.8);
    press.efficiency = 0;
  } else if (press.status === 'ADJUSTING') {
    press.temperature = Math.max(40, press.temperature - gameDt * 0.7);
    press.vibration = Math.max(0.4, press.vibration - gameDt * 1.2);
    press.efficiency = 0;
  } else {
    const targetTemp = 44 + misalignment * 0.44;
    const targetVib = 1.7 + misalignment * 0.088;
    const targetEff =
      press.status === 'BLOCKED'
        ? 45
        : Math.max(52, 100 - misalignment * 0.42);
    const targetQuality =
      misalignment <= 8
        ? 100
        : Math.max(35, 100 - ((misalignment - 8) / 92) * 62);

    press.temperature +=
      (targetTemp - press.temperature) * Math.min(1, gameDt * 0.35);
    press.vibration +=
      (targetVib - press.vibration) * Math.min(1, gameDt * 0.45);
    press.efficiency +=
      (targetEff - press.efficiency) * Math.min(1, gameDt * 0.3);
    press.productionQuality +=
      (targetQuality - press.productionQuality) * Math.min(1, gameDt * 0.4);

    if (misalignment > 15) {
      press.wear = Math.min(
        82,
        press.wear + gameDt * (misalignment / 100) * 0.14 * press.wearMultiplier
      );
      press.conservation = Math.max(24, 100 - press.wear * 0.92);
    }
  }

  // Montagem M-02: saudável mecanicamente, perde eficiência com peças tortas
  if (assembly.status === 'MAINTENANCE' || assembly.status === 'ADJUSTING') {
    assembly.temperature = Math.max(35, assembly.temperature - gameDt * 1.0);
    assembly.vibration = Math.max(0.2, assembly.vibration - gameDt * 1.2);
    assembly.efficiency = 0;
  } else {
    const leak = issues?.assemblyLeak ?? 0;
    const targetTemp = 41 + assemblyDefectPressure * 5.5 + leak * 0.11;
    const targetVib = 1.4 + assemblyDefectPressure * 1.1 + leak * 0.045;
    const targetEff =
      assembly.status === 'STARVED'
        ? 62
        : Math.max(44, 100 - assemblyDefectPressure * 34 - leak * 0.30);
    const targetQuality = Math.max(68, 100 - assemblyDefectPressure * 24 - leak * 0.22);

    assembly.temperature +=
      (targetTemp - assembly.temperature) * Math.min(1, gameDt * 0.3);
    assembly.vibration +=
      (targetVib - assembly.vibration) * Math.min(1, gameDt * 0.4);
    assembly.efficiency +=
      (targetEff - assembly.efficiency) * Math.min(1, gameDt * 0.25);
    assembly.productionQuality +=
      (targetQuality - assembly.productionQuality) * Math.min(1, gameDt * 0.3);
  }

  // Embalagem E-03: saudável mecanicamente; sofre ociosidade quando falta fluxo
  if (packaging.status === 'MAINTENANCE' || packaging.status === 'ADJUSTING') {
    packaging.temperature = Math.max(35, packaging.temperature - gameDt * 1.0);
    packaging.vibration = Math.max(0.2, packaging.vibration - gameDt * 1.2);
    packaging.efficiency = 0;
  } else {
    const bearing = issues?.packagingBearingWear ?? 0;
    const targetEff =
      packaging.status === 'STARVED' || packaging.status === 'NO_MATERIAL'
        ? Math.max(35, 76 - packagingStarvedRatio * 24 - bearing * 0.32)
        : Math.max(42, 100 - packagingStarvedRatio * 28 - bearing * 0.42);
    const targetTemp = 39 + bearing * 0.24;
    const targetVibration = 1.2 + bearing * 0.052;
    packaging.temperature +=
      (targetTemp - packaging.temperature) * Math.min(1, gameDt * 0.3);
    packaging.vibration +=
      (targetVibration - packaging.vibration) * Math.min(1, gameDt * 0.4);
    packaging.efficiency +=
      (targetEff - packaging.efficiency) * Math.min(1, gameDt * 0.22);
    const targetPackQual = Math.max(82, 100 - assemblyDefectPressure * 16);
    packaging.productionQuality +=
      (targetPackQual - packaging.productionQuality) *
      Math.min(1, gameDt * 0.25);
  }

  // Decai temporizador de animação de tranco na montagem
  if (assembly.jammedAnimTimer > 0) {
    assembly.jammedAnimTimer = Math.max(0, assembly.jammedAnimTimer - gameDt);
  }
}
