import {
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
  gameDt: number
): void {
  const phaseIndex = Math.floor(elapsedMin / 4.5);

  // Marcos (Prensagem): conforme o desalinhamento evolui, passa a conferir a esteira com maior frequência
  updateSingleWorker(workers.marcos, machines.press, gameDt, () => {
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
  updateSingleWorker(workers.clara, machines.assembly, gameDt, () => {
    const hasDefectsArriving =
      incident.assemblyFirstDefectTimeMin !== null &&
      (!incident.rootCauseFixed || machines.assembly.scrappedCount > 0);
    const slot = (phaseIndex + 1) % 4;
    if (!hasDefectsArriving || incident.stage <= 1) {
      workers.clara.concernLevel = 0.05;
      return slot === 3
        ? { behavior: 'checking_belt', x: 6.45, y: 3.85, duration: 3.0 }
        : { behavior: 'working', x: 7.0, y: 4.2, duration: 5.5 };
    }
    workers.clara.concernLevel = incident.stage >= 3 ? 0.85 : 0.52;
    if (slot === 0 || slot === 2) {
      return { behavior: 'inspecting_scrap', x: 6.2, y: 4.95, duration: 4.4 };
    }
    if (slot === 1) {
      return { behavior: 'looking_upstream', x: 6.35, y: 3.9, duration: 3.5 };
    }
    return { behavior: 'working', x: 7.05, y: 4.2, duration: 3.8 };
  });

  // Tiago (Embalagem): acompanha prazos na prancheta e olha a esteira 2 quando o fluxo enfraquece
  updateSingleWorker(workers.tiago, machines.packaging, gameDt, () => {
    const starved =
      machines.packaging.status === 'STARVED' &&
      belt2Count === 0 &&
      packagingBufferCount === 0;
    const slot = (phaseIndex + 2) % 4;
    if (starved && incident.stage >= 2) {
      workers.tiago.concernLevel = 0.68;
      return slot % 2 === 0
        ? { behavior: 'checking_clipboard', x: 10.0, y: 8.7, duration: 4.5 }
        : { behavior: 'looking_upstream', x: 6.75, y: 6.0, duration: 4.0 };
    }
    workers.tiago.concernLevel = incident.stage >= 3 ? 0.35 : 0.08;
    return slot === 3
      ? { behavior: 'checking_clipboard', x: 10.05, y: 8.7, duration: 4.0 }
      : { behavior: 'working', x: 8.0, y: 8.6, duration: 5.2 };
  });
}

function updateSingleWorker(
  worker: WorkerState,
  machine: MachineState,
  gameDt: number,
  chooseNext: () => {
    behavior: WorkerBehavior;
    x: number;
    y: number;
    duration: number;
  }
): void {
  if (machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING') {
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
    worker.behaviorTimerMin -= gameDt;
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
