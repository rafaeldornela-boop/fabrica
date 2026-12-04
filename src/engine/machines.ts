import {
  computeActualUnitsPerHour,
  computeCommissioningPenalties,
  computeMachineUpgradeModifiers,
  createCommissioningChecklistForModel,
} from './equipmentCatalog';
import { FactoryIssues, MachineId, MachineState } from './types';

export function createInitialMachines(): Record<MachineId, MachineState> {
  return {
    press: {
      id: 'press',
      code: 'P-01',
      name: 'Prensa Hidráulica P-01',
      sectorName: 'Prensagem',
      workerId: 'marcos',
      assignedEmployeeId: 'EMP-001',
      status: 'ADJUSTING',
      cycleDurationMin: 3.5,
      cycleProgress: 0,
      downtimeRemainingMin: 0,
      pendingIntervention: null,
      conservation: 86,
      wear: 14,
      temperature: 44,
      vibration: 1.7,
      efficiency: 100,
      productionQuality: 96,
      commissioningChecklist: createCommissioningChecklistForModel('press_std'),
      activeCommissioningItemId: null,
      installedUpgrades: [],
      lastMaintenanceAtMin: null,
      lastMaintenanceSummary: 'Partida a frio pré-turno',
      productionTimestamps: [],
      actualUnitsPerHour: 0,
      targetUnitsPerHour: 17.1,
      maintenanceHistory: [
        {
          timestampLabel: 'Há 14 dias',
          dateLabel: 'Dia -14',
          employee: 'Equipe Técnica',
          action: 'Troca de óleo hidráulico',
          result: 'Pressão estabilizada e filtro limpo',
          note: 'Troca de óleo hidráulico e limpeza do filtro de retorno.',
          kind: 'past',
        },
        {
          timestampLabel: 'Há 5 dias',
          dateLabel: 'Dia -5',
          employee: 'Mecânico de Turno',
          action: 'Calço provisório na guia esquerda',
          result: 'Folga contida temporariamente; reavaliar em 200h',
          note: 'Calço provisório na guia esquerda após folga leve na coluna B. Reavaliar alinhamento em 200h.',
          kind: 'past',
        },
        {
          timestampLabel: 'Hoje 07:45',
          dateLabel: 'Dia 1 · 07:45',
          employee: 'Marcos',
          action: 'Partida pré-turno',
          result: 'Liberada para operação',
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
      installDurationMin: 3,
      installRemainingMin: 3,
      speedMultiplier: 1,
      qualityBonus: 0,
      wearMultiplier: 1,
      powerCostPerShift: 0,
      spontaneousFault: null,
      commissioningStalled: false,
      commissioningStallReason: null,
      machineType: 'press',
      lineId: 'LINE-1',
      position: { x: 2.8, y: 2.9 },
      orientationDeg: 0,
      capacity: 24,
      localInputStock: 0,
      localOutputStock: 0,
    },
    assembly: {
      id: 'assembly',
      code: 'M-02',
      name: 'Estação de Montagem M-02',
      sectorName: 'Montagem',
      workerId: 'clara',
      assignedEmployeeId: 'EMP-002',
      status: 'ADJUSTING',
      cycleDurationMin: 3.5,
      cycleProgress: 0,
      downtimeRemainingMin: 0,
      pendingIntervention: null,
      conservation: 91,
      wear: 11,
      temperature: 41,
      vibration: 1.4,
      efficiency: 100,
      productionQuality: 96,
      commissioningChecklist: createCommissioningChecklistForModel('assembly_std'),
      activeCommissioningItemId: null,
      installedUpgrades: [],
      lastMaintenanceAtMin: null,
      lastMaintenanceSummary: 'Calibração pré-turno',
      productionTimestamps: [],
      actualUnitsPerHour: 0,
      targetUnitsPerHour: 17.1,
      maintenanceHistory: [
        {
          timestampLabel: 'Há 9 dias',
          dateLabel: 'Dia -9',
          employee: 'Equipe Técnica',
          action: 'Lubrificação pneumática',
          result: 'Atuadores e pinça lubrificados',
          note: 'Lubrificação dos atuadores pneumáticos e pinça de encaixe.',
          kind: 'past',
        },
        {
          timestampLabel: 'Hoje 07:50',
          dateLabel: 'Dia 1 · 07:50',
          employee: 'Clara',
          action: 'Calibração de torque',
          result: 'Curso dentro do padrão',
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
      installDurationMin: 5,
      installRemainingMin: 5,
      speedMultiplier: 1,
      qualityBonus: 0,
      wearMultiplier: 1,
      powerCostPerShift: 0,
      spontaneousFault: null,
      commissioningStalled: false,
      commissioningStallReason: null,
      machineType: 'assembly',
      lineId: 'LINE-1',
      position: { x: 7.2, y: 3.0 },
      orientationDeg: 0,
      capacity: 18,
      localInputStock: 0,
      localOutputStock: 0,
    },
    packaging: {
      id: 'packaging',
      code: 'E-03',
      name: 'Empacotadora E-03',
      sectorName: 'Embalagem',
      workerId: 'tiago',
      assignedEmployeeId: 'EMP-003',
      status: 'ADJUSTING',
      cycleDurationMin: 3.5,
      cycleProgress: 0,
      downtimeRemainingMin: 0,
      pendingIntervention: null,
      conservation: 93,
      wear: 9,
      temperature: 39,
      vibration: 1.2,
      efficiency: 100,
      productionQuality: 96,
      commissioningChecklist: createCommissioningChecklistForModel('packaging_std'),
      activeCommissioningItemId: null,
      installedUpgrades: [],
      lastMaintenanceAtMin: null,
      lastMaintenanceSummary: 'Inspeção óptica pré-turno',
      productionTimestamps: [],
      actualUnitsPerHour: 0,
      targetUnitsPerHour: 17.1,
      maintenanceHistory: [
        {
          timestampLabel: 'Há 18 dias',
          dateLabel: 'Dia -18',
          employee: 'Equipe Técnica',
          action: 'Troca de lâmina e limpeza',
          result: 'Corte limpo e roletes livres',
          note: 'Substituição da lâmina de corte da fita e limpeza de roletes.',
          kind: 'past',
        },
        {
          timestampLabel: 'Hoje 07:55',
          dateLabel: 'Dia 1 · 07:55',
          employee: 'Tiago',
          action: 'Conferência de entrada',
          result: 'Sensor limpo e fita pronta',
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
      installDurationMin: 7,
      installRemainingMin: 7,
      speedMultiplier: 1,
      qualityBonus: 0,
      wearMultiplier: 1,
      powerCostPerShift: 0,
      spontaneousFault: null,
      commissioningStalled: false,
      commissioningStallReason: null,
      machineType: 'packaging',
      lineId: 'LINE-1',
      position: { x: 7.85, y: 7.3 },
      orientationDeg: 90,
      capacity: 20,
      localInputStock: 0,
      localOutputStock: 0,
    },
  };
}

export function updateMachineInternalMetrics(
  machines: Record<MachineId, MachineState>,
  misalignment: number,
  gameDt: number,
  assemblyDefectPressure: number,
  packagingStarvedRatio: number,
  issues?: FactoryIssues,
  absoluteNowMin = 0,
  paceWearMultiplier = 1
): void {
  const press = machines.press;
  const assembly = machines.assembly;
  const packaging = machines.packaging;

  const pressComm = computeCommissioningPenalties(press.commissioningChecklist);
  const pressUpg = computeMachineUpgradeModifiers(press.installedUpgrades);
  const asmComm = computeCommissioningPenalties(assembly.commissioningChecklist);
  const asmUpg = computeMachineUpgradeModifiers(assembly.installedUpgrades);
  const packComm = computeCommissioningPenalties(packaging.commissioningChecklist);
  const packUpg = computeMachineUpgradeModifiers(packaging.installedUpgrades);

  // Prensa P-01: desgaste normal bem mais lento; reage a desalinhamento, falha espontânea, comissionamento e upgrades
  if (press.status === 'MAINTENANCE') {
    press.temperature = Math.max(36, press.temperature - gameDt * 1.4);
    press.vibration = Math.max(0.2, press.vibration - gameDt * 1.8);
    press.efficiency = 0;
  } else if (press.status === 'ADJUSTING') {
    press.temperature = Math.max(40, press.temperature - gameDt * 0.7);
    press.vibration = Math.max(0.4, press.vibration - gameDt * 1.2);
    press.efficiency = 0;
  } else {
    const pressWearMult = press.wearMultiplier * pressUpg.wearFactor * pressComm.wearFactor * paceWearMultiplier;
    const faultSev = press.spontaneousFault?.severity ?? 0;
    const targetTemp =
      44 +
      misalignment * 0.44 +
      faultSev * 11 +
      pressComm.wearPendingRatio * 3.5 -
      (1 - pressUpg.wearFactor) * 3;
    const targetVib =
      1.7 +
      misalignment * 0.088 +
      faultSev * 2.1 +
      pressComm.wearPendingRatio * 0.45 -
      (1 - pressUpg.wearFactor) * 0.35;
    const targetEff =
      press.status === 'BLOCKED'
        ? 45
        : Math.max(52, 100 - misalignment * 0.42 - faultSev * 16 - pressComm.qualityPendingRatio * 4);
    const baseQuality =
      misalignment <= 8
        ? 100
        : Math.max(35, 100 - ((misalignment - 8) / 92) * 62);
    const targetQuality = Math.min(
      100,
      Math.max(35, baseQuality - faultSev * 14 - pressComm.qualityDisplayDrop + pressUpg.qualityBonus * 10)
    );

    press.temperature +=
      (targetTemp - press.temperature) * Math.min(1, gameDt * 0.35);
    press.vibration +=
      (targetVib - press.vibration) * Math.min(1, gameDt * 0.45);
    press.efficiency +=
      (targetEff - press.efficiency) * Math.min(1, gameDt * 0.3);
    press.productionQuality +=
      (targetQuality - press.productionQuality) * Math.min(1, gameDt * 0.4);

    if (press.status === 'RUNNING' || misalignment > 15) {
      const baseRunWear = press.status === 'RUNNING' ? 0.0012 : 0;
      const misalignWear = misalignment > 15 ? (misalignment / 100) * 0.14 : 0;
      const faultWear = faultSev * 0.022;
      press.wear = Math.min(
        88,
        press.wear + gameDt * (baseRunWear + misalignWear + faultWear + pressComm.extraWearPerMin) * pressWearMult
      );
      press.conservation = Math.max(20, 100 - press.wear * 0.92);
    }
  }

  // Montagem M-02: desgaste normal reduzido; afetada por chapas tortas, vazamento, falha espontânea, comissionamento e upgrades
  if (assembly.status === 'MAINTENANCE' || assembly.status === 'ADJUSTING') {
    assembly.temperature = Math.max(35, assembly.temperature - gameDt * 1.0);
    assembly.vibration = Math.max(0.2, assembly.vibration - gameDt * 1.2);
    assembly.efficiency = 0;
  } else {
    const leak = issues?.assemblyLeak ?? 0;
    const faultSev = assembly.spontaneousFault?.severity ?? 0;
    const asmWearMult = assembly.wearMultiplier * asmUpg.wearFactor * asmComm.wearFactor * paceWearMultiplier;
    const targetTemp =
      41 + assemblyDefectPressure * 5.5 + leak * 0.11 + faultSev * 9 + asmComm.wearPendingRatio * 2.5;
    const targetVib =
      1.4 + assemblyDefectPressure * 1.1 + leak * 0.045 + faultSev * 1.9 + asmComm.wearPendingRatio * 0.35;
    const targetEff =
      assembly.status === 'STARVED'
        ? 62
        : Math.max(44, 100 - assemblyDefectPressure * 34 - leak * 0.30 - faultSev * 15 - asmComm.qualityPendingRatio * 4);
    const targetQuality = Math.min(
      100,
      Math.max(
        40,
        100 - assemblyDefectPressure * 24 - leak * 0.22 - faultSev * 12 - asmComm.qualityDisplayDrop + asmUpg.qualityBonus * 10
      )
    );

    assembly.temperature +=
      (targetTemp - assembly.temperature) * Math.min(1, gameDt * 0.3);
    assembly.vibration +=
      (targetVib - assembly.vibration) * Math.min(1, gameDt * 0.4);
    assembly.efficiency +=
      (targetEff - assembly.efficiency) * Math.min(1, gameDt * 0.25);
    assembly.productionQuality +=
      (targetQuality - assembly.productionQuality) * Math.min(1, gameDt * 0.3);

    if (assembly.status === 'RUNNING') {
      const leakWear = leak > 15 ? (leak / 100) * 0.04 : 0;
      const faultWear = faultSev * 0.02;
      assembly.wear = Math.min(
        88,
        assembly.wear + gameDt * (0.0011 + leakWear + faultWear + asmComm.extraWearPerMin) * asmWearMult
      );
      assembly.conservation = Math.max(20, 100 - assembly.wear * 0.9);
    }
  }

  // Embalagem E-03: desgaste normal reduzido; afetada por rolamento, falha espontânea, ociosidade, comissionamento e upgrades
  if (packaging.status === 'MAINTENANCE' || packaging.status === 'ADJUSTING') {
    packaging.temperature = Math.max(35, packaging.temperature - gameDt * 1.0);
    packaging.vibration = Math.max(0.2, packaging.vibration - gameDt * 1.2);
    packaging.efficiency = 0;
  } else {
    const bearing = issues?.packagingBearingWear ?? 0;
    const faultSev = packaging.spontaneousFault?.severity ?? 0;
    const packWearMult = packaging.wearMultiplier * packUpg.wearFactor * packComm.wearFactor * paceWearMultiplier;
    const targetEff =
      packaging.status === 'STARVED' || packaging.status === 'NO_MATERIAL'
        ? Math.max(35, 76 - packagingStarvedRatio * 24 - bearing * 0.32 - faultSev * 12)
        : Math.max(42, 100 - packagingStarvedRatio * 28 - bearing * 0.42 - faultSev * 15 - packComm.qualityPendingRatio * 4);
    const targetTemp = 39 + bearing * 0.24 + faultSev * 9 + packComm.wearPendingRatio * 2.5;
    const targetVibration = 1.2 + bearing * 0.052 + faultSev * 1.8 + packComm.wearPendingRatio * 0.35;
    packaging.temperature +=
      (targetTemp - packaging.temperature) * Math.min(1, gameDt * 0.3);
    packaging.vibration +=
      (targetVibration - packaging.vibration) * Math.min(1, gameDt * 0.4);
    packaging.efficiency +=
      (targetEff - packaging.efficiency) * Math.min(1, gameDt * 0.22);
    const targetPackQual = Math.min(
      100,
      Math.max(
        45,
        100 - assemblyDefectPressure * 16 - faultSev * 12 - packComm.qualityDisplayDrop + packUpg.qualityBonus * 10
      )
    );
    packaging.productionQuality +=
      (targetPackQual - packaging.productionQuality) *
      Math.min(1, gameDt * 0.25);

    if (packaging.status === 'RUNNING') {
      const bearingWearRate = bearing > 15 ? (bearing / 100) * 0.04 : 0;
      const faultWear = faultSev * 0.02;
      packaging.wear = Math.min(
        88,
        packaging.wear + gameDt * (0.0011 + bearingWearRate + faultWear + packComm.extraWearPerMin) * packWearMult
      );
      packaging.conservation = Math.max(20, 100 - packaging.wear * 0.9);
    }
  }

  // Atualiza métricas reais de produção/hora e meta nominal para todas as máquinas
  for (const m of [press, assembly, packaging]) {
    m.actualUnitsPerHour = computeActualUnitsPerHour(
      m.productionTimestamps,
      absoluteNowMin
    );
    m.targetUnitsPerHour =
      Math.round((60 / m.cycleDurationMin) * m.speedMultiplier * 10) / 10;
  }

  // Decai temporizador de animação de tranco na montagem
  if (assembly.jammedAnimTimer > 0) {
    assembly.jammedAnimTimer = Math.max(0, assembly.jammedAnimTimer - gameDt);
  }
}
