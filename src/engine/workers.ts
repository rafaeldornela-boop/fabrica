import { computeMachineUpgradeModifiers } from './equipmentCatalog';
import {
  FactoryIssues,
  IncidentState,
  MachineId,
  MachineState,
  WorkerBehavior,
  WorkerId,
  WorkerState,
} from './types';

export function createInitialWorkers(): Record<WorkerId, WorkerState> {
  return {
    marcos: {
      id: 'marcos',
      name: 'Marcos',
      role: 'Operador de Prensagem',
      machineId: 'press',
      x: 2.8,
      y: 4.3,
      targetX: 2.8,
      targetY: 4.3,
      facingAngle: -Math.PI / 2,
      walkCycle: 0,
      behavior: 'working',
      behaviorTimerMin: 4,
      concernLevel: 0,
      competence: 0.84, initiative: 0.62, reliability: 0.78, communication: 0.65, rememberedObservations: [],
    },
    clara: {
      id: 'clara',
      name: 'Clara',
      role: 'Operadora de Montagem',
      machineId: 'assembly',
      x: 7.0,
      y: 4.2,
      targetX: 7.0,
      targetY: 4.2,
      facingAngle: -Math.PI / 2,
      walkCycle: 0,
      behavior: 'working',
      behaviorTimerMin: 4,
      concernLevel: 0,
      competence: 0.78, initiative: 0.82, reliability: 0.9, communication: 0.86, rememberedObservations: [],
    },
    tiago: {
      id: 'tiago',
      name: 'Tiago',
      role: 'Operador de Embalagem',
      machineId: 'packaging',
      x: 8.0,
      y: 8.6,
      targetX: 8.0,
      targetY: 8.6,
      facingAngle: -Math.PI / 2,
      walkCycle: 0,
      behavior: 'working',
      behaviorTimerMin: 4,
      concernLevel: 0,
      competence: 0.72, initiative: 0.55, reliability: 0.68, communication: 0.74, rememberedObservations: [],
    },
  };
}

export function updateWorkers(
  workers: Record<WorkerId, WorkerState>,
  machines: Record<MachineId, MachineState>,
  incident: IncidentState,
  belt2Count: number,
  packagingBufferCount: number,
  elapsedMin: number,
  gameDt: number,
  issues?: FactoryIssues,
  workerFatigue = 0,
  workerMorale = 60,
  supervisorsOnDuty = 0,
  supervisorInitiative = 0
): void {
  const phaseIndex = Math.floor(elapsedMin / 4.5);
  const remember = (worker: WorkerState, note: string) => {
    if (!worker.rememberedObservations.includes(note) && worker.rememberedObservations.length < 5) {
      worker.rememberedObservations.push(note);
    }
  };
  if (incident.misalignment >= Math.max(10, 24 - workers.marcos.competence * 10)) {
    remember(workers.marcos, workers.marcos.reliability > 0.72
      ? 'A guia esquerda vibra no retorno do cabeçote; o tremor começou antes das primeiras chapas tortas.'
      : 'Acho que a guia esquerda está vibrando um pouco no retorno do cabeçote.');
  }
  if ((issues?.assemblyLeak ?? 0) >= 12) {
    remember(workers.clara, 'O braço pneumático está demorando para voltar e às vezes perde força no fechamento.');
  }
  if ((issues?.packagingBearingWear ?? 0) >= 14) {
    remember(workers.tiago, 'Um ruído curto aparece no eixo de selagem, principalmente no fim do ciclo.');
  }
  if ((issues?.tapeRemaining ?? 46) <= 14) {
    remember(workers.tiago, 'O rolo de fita está no fim; deixei uma reserva perto da máquina.');
  }

  // Pausas espontâneas, escalonadas e moduladas pelo conforto da estação.
  const previousBreakSlot = Math.floor(Math.max(0, elapsedMin - gameDt) / 105);
  const currentBreakSlot = Math.floor(elapsedMin / 105);
  if (currentBreakSlot > previousBreakSlot && currentBreakSlot > 0) {
    const ids: WorkerId[] = ['marcos', 'clara', 'tiago'];
    const worker = workers[ids[(currentBreakSlot - 1) % ids.length]];
    const stationMods = computeMachineUpgradeModifiers(
      machines[worker.machineId].installedUpgrades
    );
    const effectiveFatigue = workerFatigue * (1 - stationMods.fatigueRelief);
    if (!['coffee_break', 'chatting', 'bathroom', 'repairing'].includes(worker.behavior) && effectiveFatigue > 18) {
      const kind = currentBreakSlot % 3 === 0 ? 'bathroom' : currentBreakSlot % 3 === 1 ? 'coffee_break' : 'chatting';
      worker.behavior = kind;
      worker.behaviorTimerMin = Math.max(
        3,
        Math.round((6 + (worker.reliability < 0.6 ? 4 : 0)) * (1 - stationMods.fatigueRelief * 0.45))
      );
      worker.lastBreakAtMin = elapsedMin;
      const destination =
        kind === 'coffee_break'
          ? { x: 4.1, y: 7.82 }
          : kind === 'chatting'
            ? { x: 5.55, y: 7.35 }
            : { x: 1.45, y: 7.82 };
      worker.targetX = destination.x;
      worker.targetY = destination.y;
    }
  }

  // Moral, fadiga e acessórios de conforto afetam atenção e disponibilidade no posto.
  const getStationAttentionFactor = (machine: MachineState): number => {
    const stationMods = computeMachineUpgradeModifiers(machine.installedUpgrades);
    const effectiveFatigue = workerFatigue * (1 - stationMods.fatigueRelief);
    return Math.max(
      0.72,
      1 -
        effectiveFatigue * 0.0015 +
        (workerMorale - 60) * 0.001 +
        supervisorsOnDuty * 0.035 +
        stationMods.fatigueRelief * 0.08
    );
  };

  // Marcos (Prensagem): conforme o desalinhamento evolui, passa a conferir a esteira com maior frequência
  updateSingleWorker(workers.marcos, machines.press, gameDt, getStationAttentionFactor(machines.press), supervisorInitiative, () => {
    const slot = phaseIndex % 4;
    if (incident.misalignment < 12) {
      workers.marcos.concernLevel = 0.05;
      return slot === 3
        ? { behavior: 'checking_belt', x: 4.35, y: 3.85, duration: 3.2 }
        : { behavior: 'working', x: 2.8, y: 4.3, duration: 5.5 };
    }
    if (incident.misalignment < 40) {
      workers.marcos.concernLevel = 0.48;
      return slot !== 0
        ? { behavior: 'checking_belt', x: 4.45, y: 3.8, duration: 4.8 }
        : { behavior: 'working', x: 2.8, y: 4.25, duration: 3.2 };
    }
    workers.marcos.concernLevel = 0.9;
    return slot !== 0
      ? { behavior: 'checking_belt', x: 4.55, y: 3.78, duration: 5.2 }
      : { behavior: 'working', x: 2.75, y: 4.18, duration: 2.4 };
  });

  // Clara (Montagem): quando peças empenadas chegam, confere a caçamba de refugo e olha a esteira 1
  updateSingleWorker(workers.clara, machines.assembly, gameDt, getStationAttentionFactor(machines.assembly), supervisorInitiative, () => {
    const hasDefectsArriving =
      incident.assemblyFirstDefectTimeMin !== null &&
      (!incident.rootCauseFixed || machines.assembly.scrappedCount > 0);
    const slot = (phaseIndex + 1) % 4;
    const airLeak = issues?.assemblyLeak ?? 0;
    if ((!hasDefectsArriving || incident.stage <= 1) && airLeak < 10) {
      workers.clara.concernLevel = 0.05;
      return slot === 3
        ? { behavior: 'checking_belt', x: 6.45, y: 3.85, duration: 3.0 }
        : { behavior: 'working', x: 7.0, y: 4.2, duration: 5.5 };
    }
    workers.clara.concernLevel = Math.max(airLeak >= 12 ? Math.min(0.88, 0.32 + airLeak / 150) : 0, incident.stage >= 3 ? 0.85 : hasDefectsArriving ? 0.52 : 0);
    if (airLeak >= 24 && slot === 1) {
      return { behavior: 'looking_upstream', x: 7.85, y: 3.0, duration: 3.8 };
    }
    if (slot === 0 || slot === 2) {
      return { behavior: 'inspecting_scrap', x: 6.2, y: 4.95, duration: 4.4 };
    }
    if (slot === 1) {
      return { behavior: 'looking_upstream', x: 6.35, y: 3.9, duration: 3.5 };
    }
    return { behavior: 'working', x: 7.05, y: 4.2, duration: 3.8 };
  });

  // Tiago (Embalagem): acompanha prazos na prancheta e olha a esteira 2 quando o fluxo enfraquece
  updateSingleWorker(workers.tiago, machines.packaging, gameDt, getStationAttentionFactor(machines.packaging), supervisorInitiative, () => {
    const starved =
      (machines.packaging.status === 'STARVED' || machines.packaging.status === 'NO_MATERIAL') &&
      belt2Count === 0 &&
      packagingBufferCount === 0;
    const slot = (phaseIndex + 2) % 4;
    const bearing = issues?.packagingBearingWear ?? 0;
    const tapeLow = (issues?.tapeRemaining ?? 46) <= 14;
    if (starved && (incident.stage >= 2 || tapeLow)) {
      workers.tiago.concernLevel = 0.68;
      return slot % 2 === 0
        ? { behavior: 'checking_clipboard', x: 10.0, y: 8.7, duration: 4.5 }
        : { behavior: 'looking_upstream', x: 6.75, y: 6.0, duration: 4.0 };
    }
    workers.tiago.concernLevel = Math.max(incident.stage >= 3 ? 0.35 : 0.08, bearing >= 14 ? Math.min(0.86, 0.28 + bearing / 160) : 0, tapeLow ? 0.58 : 0);
    if (tapeLow && slot === 1) return { behavior: 'checking_clipboard', x: 10.05, y: 8.7, duration: 4.0 };
    if (bearing >= 38 && slot === 2) return { behavior: 'checking_belt', x: 7.2, y: 7.0, duration: 3.5 };
    return slot === 3
      ? { behavior: 'checking_clipboard', x: 10.05, y: 8.7, duration: 4.0 }
      : { behavior: 'working', x: 8.0, y: 8.6, duration: 5.2 };
  });
}

function updateSingleWorker(
  worker: WorkerState,
  machine: MachineState,
  gameDt: number,
  attentionFactor: number,
  supervisorInitiative: number,
  chooseNext: () => {
    behavior: WorkerBehavior;
    x: number;
    y: number;
    duration: number;
  }
): void {
  const onBreak = ['coffee_break', 'chatting', 'bathroom'].includes(worker.behavior);
  if (onBreak) {
    // A pausa não termina sozinha: o jogador chama o funcionário ou um supervisor atento intervém.
    worker.behaviorTimerMin -= gameDt;
    if (worker.behaviorTimerMin <= 0 && supervisorInitiative >= 70) {
      worker.behavior = 'working';
      worker.behaviorTimerMin = 5;
      const stations: Record<WorkerId, { x: number; y: number }> = {
        marcos: { x: 2.8, y: 4.3 }, clara: { x: 7.0, y: 4.2 }, tiago: { x: 8.0, y: 8.6 },
      };
      worker.targetX = stations[worker.id].x;
      worker.targetY = stations[worker.id].y;
    }
  } else if (machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING') {
    worker.behavior = 'repairing';
    if (worker.machineId === 'press') {
      worker.targetX = 2.95;
      worker.targetY = 4.05;
    } else if (worker.machineId === 'assembly') {
      worker.targetX = 7.1;
      worker.targetY = 4.05;
    } else {
      worker.targetX = 7.9;
      worker.targetY = 8.4;
    }
  } else {
    worker.behaviorTimerMin -= gameDt * (0.78 + worker.initiative * 0.42) * attentionFactor;
    if (worker.behaviorTimerMin <= 0) {
      const next = chooseNext();
      worker.behavior = next.behavior;
      worker.targetX = next.x;
      worker.targetY = next.y;
      worker.behaviorTimerMin = next.duration;
    }
  }

  const dx = worker.targetX - worker.x;
  const dy = worker.targetY - worker.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 0.04) {
    const walkSpeed = 1.65; // unidades de mundo por minuto de jogo
    const step = Math.min(dist, walkSpeed * gameDt);
    worker.x += (dx / dist) * step;
    worker.y += (dy / dist) * step;
    worker.facingAngle = Math.atan2(dy, dx);
    // Sincroniza a passada à distância percorrida para evitar patinação
    worker.walkCycle += step * 3.8;
  } else {
    worker.x = worker.targetX;
    worker.y = worker.targetY;
    if (worker.behavior === 'repairing') {
      worker.walkCycle += gameDt * 4.5;
    }
  }
}
