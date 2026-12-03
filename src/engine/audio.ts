import { MachineId, SimulationSnapshot } from './types';

export type SoundId =
  | 'motor_loop'
  | 'ventilation_loop'
  | 'conveyor_loop'
  | 'telemetry_loop'
  | 'machine_start'
  | 'machine_stop'
  | 'press_impact'
  | 'metal_clang'
  | 'metal_light'
  | 'packaging_thud'
  | 'machine_fault'
  | 'alarm_error'
  | 'maintenance_done'
  | 'construction_hammer'
  | 'logistics_crate'
  | 'truck_thud'
  | 'door_industrial'
  | 'quality_reject'
  | 'footstep_concrete'
  | 'shift_bell'
  | 'ui_select'
  | 'ui_click'
  | 'ui_open'
  | 'ui_close'
  | 'ui_switch'
  | 'stinger_achievement'
  | 'stinger_tension';

const SOUND_PATHS: Record<SoundId, string> = {
  motor_loop: '/audio/ambience/motor_loop.ogg',
  ventilation_loop: '/audio/ambience/ventilation_loop.ogg',
  conveyor_loop: '/audio/ambience/conveyor_loop.ogg',
  telemetry_loop: '/audio/ambience/telemetry_loop.ogg',
  machine_start: '/audio/sfx/machine_start.ogg',
  machine_stop: '/audio/sfx/machine_stop.ogg',
  press_impact: '/audio/sfx/press_impact.ogg',
  metal_clang: '/audio/sfx/metal_clang.ogg',
  metal_light: '/audio/sfx/metal_light.ogg',
  packaging_thud: '/audio/sfx/packaging_thud.ogg',
  machine_fault: '/audio/sfx/machine_fault.ogg',
  alarm_error: '/audio/sfx/alarm_error.ogg',
  maintenance_done: '/audio/sfx/maintenance_done.ogg',
  construction_hammer: '/audio/sfx/construction_hammer.ogg',
  logistics_crate: '/audio/sfx/logistics_crate.ogg',
  truck_thud: '/audio/sfx/truck_thud.ogg',
  door_industrial: '/audio/sfx/door_industrial.ogg',
  quality_reject: '/audio/sfx/quality_reject.ogg',
  footstep_concrete: '/audio/sfx/footstep_concrete.ogg',
  shift_bell: '/audio/sfx/shift_bell.ogg',
  ui_select: '/audio/sfx/ui_select.ogg',
  ui_click: '/audio/sfx/ui_click.ogg',
  ui_open: '/audio/sfx/ui_open.ogg',
  ui_close: '/audio/sfx/ui_close.ogg',
  ui_switch: '/audio/sfx/ui_switch.ogg',
  stinger_achievement: '/audio/sfx/stinger_achievement.ogg',
  stinger_tension: '/audio/sfx/stinger_tension.ogg',
};

interface PreviousAudioSnapshot {
  machineStatuses: Record<MachineId, string>;
  auxStatuses: Record<string, string>;
  forkliftPhase: string;
  tripActive: boolean;
  tripPhase: string;
  scrappedTotal: number;
  goodPacked: number;
  constructingFacilityIds: Set<string>;
  operationalFacilityCount: number;
  completedContracts: number;
  activeFaultCount: number;
}

/**
 * Motor audiovisual reativo da Fábrica:
 * - Biblioteca CC0 (Kenney / open-game-sfx-index) carregada sob demanda via Web Audio API
 * - Ambiente industrial em camadas (ventilação, motor, esteira, telemetria, tensão)
 * - Eventos reais do jogo (máquinas, manutenção, empilhadeira, caminhão, QA, obras, contratos)
 * - Stingers musicais esparsos (sem transformar o jogo em trilha constante)
 */
class IndustrialAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterGain: GainNode | null = null;
  private ambienceMaster: GainNode | null = null;

  private buffers = new Map<SoundId, AudioBuffer>();
  private loadingBuffers = new Set<SoundId>();
  private preloadStarted = false;

  // Camadas de ambiente (loops CC0 + tensão sutil)
  private loopSources: Partial<Record<'motor' | 'ventilation' | 'conveyor' | 'telemetry', AudioBufferSourceNode>> = {};
  private loopGains: Partial<Record<'motor' | 'ventilation' | 'conveyor' | 'telemetry', GainNode>> = {};
  private tensionOsc: OscillatorNode | null = null;
  private tensionGain: GainNode | null = null;
  private ambienceRequested = false;

  // Controle de cooldown para evitar sobreposição excessiva
  private lastPlayedAt = new Map<string, number>();
  private prevState: PreviousAudioSnapshot | null = null;
  private lastCalmCueAt = 0;
  private lastTensionStingerAt = 0;
  private lastReverseBeepAt = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx) {
      const target = this.muted ? 0 : 1;
      this.masterGain?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
      this.ambienceMaster?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
    if (!this.muted && this.ambienceRequested) {
      this.startFactoryAmbience();
    }
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    if (this.ctx) {
      const target = value ? 0 : 1;
      this.masterGain?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
      this.ambienceMaster?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.preloadStarted) {
      this.preloadStarted = true;
      this.preloadCoreSounds();
    }
    if (this.muted) return null;
    return this.ctx;
  }

  private preloadCoreSounds(): void {
    const priority: SoundId[] = [
      'ventilation_loop',
      'motor_loop',
      'conveyor_loop',
      'telemetry_loop',
      'ui_select',
      'ui_click',
      'ui_open',
      'ui_close',
      'machine_start',
      'machine_stop',
      'press_impact',
      'metal_clang',
      'metal_light',
      'packaging_thud',
      'machine_fault',
      'alarm_error',
      'maintenance_done',
      'construction_hammer',
      'logistics_crate',
      'truck_thud',
      'door_industrial',
      'quality_reject',
      'footstep_concrete',
      'shift_bell',
      'stinger_achievement',
      'stinger_tension',
    ];
    for (const id of priority) {
      void this.loadSound(id);
    }
  }

  private async loadSound(id: SoundId): Promise<AudioBuffer | null> {
    if (this.buffers.has(id)) return this.buffers.get(id)!;
    if (this.loadingBuffers.has(id) || !this.ctx || typeof fetch === 'undefined') return null;
    this.loadingBuffers.add(id);
    try {
      const res = await fetch(SOUND_PATHS[id]);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      if (!this.ctx) return null;
      const decoded = await this.ctx.decodeAudioData(arr);
      this.buffers.set(id, decoded);
      if (this.ambienceRequested && (id === 'motor_loop' || id === 'ventilation_loop' || id === 'conveyor_loop' || id === 'telemetry_loop')) {
        this.attachAmbienceLayerIfReady(id);
      }
      return decoded;
    } catch {
      return null;
    } finally {
      this.loadingBuffers.delete(id);
    }
  }

  private canPlay(key: string, cooldownMs: number): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastPlayedAt.get(key) ?? 0;
    if (now - prev < cooldownMs) return false;
    this.lastPlayedAt.set(key, now);
    return true;
  }

  private playBuffer(
    id: SoundId,
    options?: { volume?: number; playbackRate?: number; lowpassHz?: number; cooldownKey?: string; cooldownMs?: number }
  ): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;
    if (options?.cooldownKey && !this.canPlay(options.cooldownKey, options.cooldownMs ?? 80)) {
      return false;
    }
    const buf = this.buffers.get(id);
    if (!buf) {
      void this.loadSound(id);
      return false;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = options?.playbackRate ?? 1;

    const gain = ctx.createGain();
    gain.gain.value = options?.volume ?? 0.25;

    if (options?.lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = options.lowpassHz;
      src.connect(filter);
      filter.connect(gain);
    } else {
      src.connect(gain);
    }
    gain.connect(this.masterGain);
    src.start();
    return true;
  }

  private attachAmbienceLayerIfReady(
    id: 'motor_loop' | 'ventilation_loop' | 'conveyor_loop' | 'telemetry_loop'
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambienceMaster) return;
    const key =
      id === 'motor_loop'
        ? 'motor'
        : id === 'ventilation_loop'
          ? 'ventilation'
          : id === 'conveyor_loop'
            ? 'conveyor'
            : 'telemetry';
    if (this.loopSources[key]) return;
    const buf = this.buffers.get(id);
    if (!buf) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value =
      key === 'ventilation' ? 320 : key === 'motor' ? 480 : key === 'conveyor' ? 640 : 880;

    const gain = ctx.createGain();
    gain.gain.value =
      key === 'ventilation' ? 0.045 : key === 'motor' ? 0.015 : key === 'conveyor' ? 0.008 : 0.002;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambienceMaster);
    src.start();

    this.loopSources[key] = src;
    this.loopGains[key] = gain;
  }

  public startFactoryAmbience(): void {
    this.ambienceRequested = true;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.ambienceMaster) {
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 1;
      master.connect(ctx.destination);
      this.ambienceMaster = master;
    }

    (['ventilation_loop', 'motor_loop', 'conveyor_loop', 'telemetry_loop'] as const).forEach((id) => {
      if (this.buffers.has(id)) {
        this.attachAmbienceLayerIfReady(id);
      } else {
        void this.loadSound(id);
      }
    });

    if (!this.tensionOsc) {
      this.tensionOsc = ctx.createOscillator();
      this.tensionOsc.type = 'sine';
      this.tensionOsc.frequency.value = 96;
      this.tensionGain = ctx.createGain();
      this.tensionGain.gain.value = 0.001;
      this.tensionOsc.connect(this.tensionGain);
      this.tensionGain.connect(this.ambienceMaster);
      this.tensionOsc.start();
    }
  }

  public updateFactoryAmbience(snapshot: SimulationSnapshot): void {
    this.syncEventsFromSnapshot(snapshot);

    const ctx = this.ctx;
    if (!ctx || !this.ambienceMaster) return;

    const runningMain = Object.values(snapshot.machines).filter((m) => m.status === 'RUNNING').length;
    const runningAux = snapshot.management.installedAuxMachines.filter((m) => m.status === 'RUNNING').length;
    const totalRunning = runningMain + runningAux;

    const hasLab = snapshot.management.facilities.some(
      (f) =>
        f.constructionRemainingMin <= 0 &&
        (f.type === 'quality_lab' || f.type === 'rd_lab' || f.type === 'research_office')
    );

    const mechanicalStress = Math.min(
      1,
      (snapshot.machines.press.vibration / 8 +
        snapshot.machines.assembly.vibration / 5 +
        snapshot.machines.packaging.vibration / 5) /
        3
    );
    const factoryTension = Math.min(
      1,
      (snapshot.management.workerFatigue / 100) * 0.22 +
        (snapshot.management.adminBacklog / 100) * 0.18 +
        ((100 - snapshot.management.workerMorale) / 100) * 0.12 +
        (snapshot.factoryIssues.assemblyLeak / 100) * 0.2 +
        (snapshot.factoryIssues.packagingBearingWear / 100) * 0.28
    );

    const now = ctx.currentTime;
    this.loopGains.ventilation?.gain.setTargetAtTime(0.038 + (totalRunning > 0 ? 0.015 : 0), now, 0.5);
    this.loopGains.motor?.gain.setTargetAtTime(0.008 + Math.min(0.06, totalRunning * 0.012), now, 0.4);
    this.loopGains.conveyor?.gain.setTargetAtTime(
      0.004 + (runningMain > 0 ? runningMain * 0.008 : 0),
      now,
      0.4
    );
    this.loopGains.telemetry?.gain.setTargetAtTime(hasLab ? 0.012 : 0.001, now, 0.6);

    if (this.loopSources.motor) {
      const targetRate = 0.88 + Math.min(0.28, totalRunning * 0.045);
      this.loopSources.motor.playbackRate.setTargetAtTime(targetRate, now, 0.6);
    }

    const stress = Math.max(mechanicalStress, factoryTension);
    this.tensionGain?.gain.setTargetAtTime(0.001 + stress * 0.014, now, 0.7);
    this.tensionOsc?.frequency.setTargetAtTime(92 + stress * 42, now, 0.8);

    // Música / cama harmônica esparsa (nunca constante)
    this.maybePlaySparseMusicalCue(snapshot, totalRunning, stress);
  }

  private syncEventsFromSnapshot(snapshot: SimulationSnapshot): void {
    const machineStatuses: Record<MachineId, string> = {
      press: snapshot.machines.press.status,
      assembly: snapshot.machines.assembly.status,
      packaging: snapshot.machines.packaging.status,
    };
    const auxStatuses: Record<string, string> = {};
    for (const aux of snapshot.management.installedAuxMachines) {
      auxStatuses[aux.id] = aux.status;
    }
    const constructingIds = new Set(
      snapshot.management.facilities
        .filter((f) => f.constructionRemainingMin > 0)
        .map((f) => f.id)
    );
    const operationalFacilityCount = snapshot.management.facilities.filter(
      (f) => f.constructionRemainingMin <= 0
    ).length;
    const completedContracts = snapshot.management.contracts.filter(
      (c) => c.status === 'completed'
    ).length;
    const activeFaultCount = Object.values(snapshot.machines).filter(
      (m) => Boolean(m.spontaneousFault)
    ).length;
    const scrappedTotal = snapshot.scrappedAtAssembly + snapshot.management.qaMetrics.scrappedByQA;

    if (!this.prevState) {
      this.prevState = {
        machineStatuses,
        auxStatuses,
        forkliftPhase: snapshot.management.forklift.phase,
        tripActive: snapshot.management.trip.active,
        tripPhase: snapshot.management.trip.phase,
        scrappedTotal,
        goodPacked: snapshot.goodPacked,
        constructingFacilityIds: constructingIds,
        operationalFacilityCount,
        completedContracts,
        activeFaultCount,
      };
      return;
    }

    const prev = this.prevState;

    // 1. Transições de máquinas principais (machine_started, machine_stopped, maintenance_started, maintenance_completed)
    (['press', 'assembly', 'packaging'] as MachineId[]).forEach((mId) => {
      const oldSt = prev.machineStatuses[mId];
      const newSt = machineStatuses[mId];
      if (oldSt !== newSt) {
        if (newSt === 'RUNNING' && oldSt !== 'RUNNING') {
          this.playMachineStarted(mId);
        } else if (newSt === 'MAINTENANCE' && oldSt !== 'MAINTENANCE') {
          this.playMaintenanceStarted();
        } else if (oldSt === 'MAINTENANCE' && newSt !== 'MAINTENANCE') {
          this.playMaintenanceCompleted();
        } else if (oldSt === 'RUNNING' && newSt !== 'RUNNING') {
          this.playMachineStopped();
        }
      }
    });

    // 2. Máquinas auxiliares
    for (const [id, newSt] of Object.entries(auxStatuses)) {
      const oldSt = prev.auxStatuses[id];
      if (oldSt && oldSt !== newSt) {
        if (newSt === 'RUNNING') this.playMachineStarted('assembly');
        else if (oldSt === 'MAINTENANCE' && newSt !== 'MAINTENANCE') this.playMaintenanceCompleted();
      }
    }

    // 3. Produção real (embalagem / prensa)
    if (snapshot.goodPacked > prev.goodPacked) {
      this.playPackagingCycle();
    }

    // 4. QA / Rejeição de qualidade
    if (scrappedTotal > prev.scrappedTotal) {
      this.playQualityRejected();
    }

    // 5. Empilhadeira (forklift_moving / forklift_reverse)
    const fkPhase = snapshot.management.forklift.phase;
    if (fkPhase !== prev.forkliftPhase) {
      if (fkPhase === 'to_origin' || fkPhase === 'to_destination') {
        this.playForkliftMoving();
      } else if (fkPhase === 'loading' || fkPhase === 'unloading') {
        this.playForkliftReverse();
      }
    } else if (fkPhase === 'unloading' || fkPhase === 'loading') {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - this.lastReverseBeepAt > 2600) {
        this.lastReverseBeepAt = nowMs;
        this.playForkliftReverse();
      }
    }

    // 6. Caminhão de entrega (truck_arrived)
    if (
      (snapshot.management.trip.active && !prev.tripActive) ||
      (prev.tripPhase === 'return' && snapshot.management.trip.phase !== 'return') ||
      (prev.tripPhase !== 'service' && snapshot.management.trip.phase === 'service')
    ) {
      this.playTruckArrived();
    }

    // 7. Construção iniciada / concluída
    for (const id of constructingIds) {
      if (!prev.constructingFacilityIds.has(id)) {
        this.playConstructionStarted();
        break;
      }
    }
    if (operationalFacilityCount > prev.operationalFacilityCount) {
      this.playConstructionCompleted();
    }

    // 8. Contratos concluídos
    if (completedContracts > prev.completedContracts) {
      this.playAchievementStinger();
    }

    // 9. Tensão elevada por múltiplas falhas
    if (activeFaultCount >= 2 && prev.activeFaultCount < 2) {
      this.playTensionStinger();
    }

    this.prevState = {
      machineStatuses,
      auxStatuses,
      forkliftPhase: fkPhase,
      tripActive: snapshot.management.trip.active,
      tripPhase: snapshot.management.trip.phase,
      scrappedTotal,
      goodPacked: snapshot.goodPacked,
      constructingFacilityIds: constructingIds,
      operationalFacilityCount,
      completedContracts,
      activeFaultCount,
    };
  }

  private maybePlaySparseMusicalCue(
    snapshot: SimulationSnapshot,
    totalRunning: number,
    stress: number
  ): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // Tensão alta: stinger raro (máx 1x a cada 75s)
    if (stress > 0.68 && nowMs - this.lastTensionStingerAt > 75000) {
      this.lastTensionStingerAt = nowMs;
      this.playTensionStinger();
      return;
    }

    // Fábrica tranquila ou produção intensa: acorde ambiente sutil a cada ~52s
    if (nowMs - this.lastCalmCueAt > 52000 && snapshot.speed > 0) {
      this.lastCalmCueAt = nowMs;
      if (totalRunning >= 4 && stress < 0.45) {
        this.playIntenseProductionPulse();
      } else if (stress < 0.4) {
        this.playCalmFactoryPad();
      }
    }
  }

  public stopFactoryAmbience(): void {
    this.ambienceRequested = false;
    Object.values(this.loopSources).forEach((node) => {
      try { node?.stop(); } catch { /* already stopped */ }
      try { node?.disconnect(); } catch { /* already disconnected */ }
    });
    Object.values(this.loopGains).forEach((g) => {
      try { g?.disconnect(); } catch { /* already disconnected */ }
    });
    try { this.tensionOsc?.stop(); } catch { /* already stopped */ }
    try { this.tensionOsc?.disconnect(); } catch { /* already disconnected */ }
    try { this.tensionGain?.disconnect(); } catch { /* already disconnected */ }
    try { this.ambienceMaster?.disconnect(); } catch { /* already disconnected */ }

    this.loopSources = {};
    this.loopGains = {};
    this.tensionOsc = null;
    this.tensionGain = null;
    this.ambienceMaster = null;
    this.prevState = null;
  }

  // --- Eventos específicos de fábrica e UI ---

  public playSelect(): void {
    if (this.playBuffer('ui_select', { volume: 0.22, cooldownKey: 'ui_select', cooldownMs: 45 })) return;
    this.synthTone(320, 480, 0.06, 'triangle', 0.045);
  }

  public playToolStart(): void {
    if (this.playBuffer('ui_click', { volume: 0.24, cooldownKey: 'ui_click', cooldownMs: 60 })) return;
    this.synthTone(420, 360, 0.08, 'sine', 0.04);
  }

  public playFindingReady(): void {
    if (this.playBuffer('maintenance_done', { volume: 0.2, playbackRate: 1.15, cooldownKey: 'finding', cooldownMs: 120 })) return;
    this.synthChime([520, 680], 0.14, 'sine', 0.04);
  }

  public playIntervention(): void {
    if (this.playBuffer('ui_switch', { volume: 0.25, cooldownKey: 'intervention', cooldownMs: 80 })) return;
    this.synthTone(160, 92, 0.16, 'sawtooth', 0.05);
  }

  public playShiftBell(): void {
    if (this.playBuffer('shift_bell', { volume: 0.34, cooldownKey: 'shift_bell', cooldownMs: 500 })) return;
    this.synthChime([440, 660], 0.42, 'triangle', 0.06);
  }

  public playMachineStarted(machineId: MachineId): void {
    const rate = machineId === 'press' ? 0.85 : machineId === 'assembly' ? 1.0 : 1.12;
    if (this.playBuffer('machine_start', { volume: 0.22, playbackRate: rate, cooldownKey: `start_${machineId}`, cooldownMs: 350 })) return;
    this.synthTone(120, 220, 0.14, 'triangle', 0.035);
  }

  public playMachineStopped(): void {
    if (this.playBuffer('machine_stop', { volume: 0.18, cooldownKey: 'machine_stop', cooldownMs: 350 })) return;
    this.synthTone(200, 90, 0.14, 'triangle', 0.03);
  }

  public playPressImpact(): void {
    this.playBuffer('press_impact', { volume: 0.16, playbackRate: 0.92, cooldownKey: 'press_impact', cooldownMs: 600 });
  }

  public playPackagingCycle(): void {
    this.playBuffer('packaging_thud', { volume: 0.14, playbackRate: 1.08, cooldownKey: 'packaging_thud', cooldownMs: 450 });
  }

  public playMachineFaultCue(kind: 'bearing_knock' | 'pressure_surge' | 'sensor_drift' | 'belt_slip'): void {
    if (kind === 'bearing_knock' || kind === 'pressure_surge') {
      if (this.playBuffer('machine_fault', { volume: 0.28, cooldownKey: 'fault', cooldownMs: 400 })) return;
    } else {
      if (this.playBuffer('alarm_error', { volume: 0.24, cooldownKey: 'fault', cooldownMs: 400 })) return;
    }
    this.synthTone(kind === 'sensor_drift' ? 760 : 180, 95, 0.16, 'square', 0.03);
  }

  public playMaintenanceStarted(): void {
    if (this.playBuffer('metal_light', { volume: 0.22, cooldownKey: 'maint_start', cooldownMs: 300 })) return;
    this.synthTone(280, 340, 0.1, 'triangle', 0.03);
  }

  public playMaintenanceCompleted(): void {
    if (this.playBuffer('maintenance_done', { volume: 0.26, cooldownKey: 'maint_done', cooldownMs: 300 })) return;
    this.synthChime([480, 640], 0.2, 'triangle', 0.045);
  }

  public playForkliftMoving(): void {
    this.playBuffer('logistics_crate', { volume: 0.15, playbackRate: 0.95, cooldownKey: 'fk_move', cooldownMs: 500 });
  }

  public playForkliftReverse(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.canPlay('fk_rev', 900)) return;
    const now = ctx.currentTime;
    [0, 0.22].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now + offset);
      gain.gain.setValueAtTime(0.018, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    });
  }

  public playTruckArrived(): void {
    if (this.playBuffer('truck_thud', { volume: 0.22, lowpassHz: 420, cooldownKey: 'truck', cooldownMs: 1200 })) return;
    this.synthTone(95, 58, 0.25, 'sawtooth', 0.035);
  }

  public playQualityRejected(): void {
    if (this.playBuffer('quality_reject', { volume: 0.2, cooldownKey: 'qa_reject', cooldownMs: 450 })) return;
    this.synthTone(240, 160, 0.14, 'triangle', 0.035);
  }

  public playConstructionStarted(): void {
    if (this.playBuffer('construction_hammer', { volume: 0.26, cooldownKey: 'build_start', cooldownMs: 600 })) return;
    this.synthTone(140, 90, 0.2, 'triangle', 0.04);
  }

  public playConstructionCompleted(): void {
    if (this.playBuffer('maintenance_done', { volume: 0.3, playbackRate: 0.92, cooldownKey: 'build_done', cooldownMs: 600 })) return;
    this.synthChime([392, 523, 659], 0.28, 'triangle', 0.045);
  }

  public playAchievementStinger(): void {
    if (this.playBuffer('stinger_achievement', { volume: 0.24, cooldownKey: 'stinger_ach', cooldownMs: 3000 })) return;
    this.synthChime([440, 554, 659], 0.35, 'triangle', 0.04);
  }

  public playTensionStinger(): void {
    if (this.playBuffer('stinger_tension', { volume: 0.2, lowpassHz: 1100, cooldownKey: 'stinger_ten', cooldownMs: 8000 })) return;
    this.synthTone(130, 98, 0.4, 'sawtooth', 0.025);
  }

  public playPaintSprayCue(): void {
    if (this.playBuffer('door_industrial', { volume: 0.12, playbackRate: 1.5, cooldownKey: 'paint', cooldownMs: 400 })) return;
    this.synthTone(620, 840, 0.09, 'sine', 0.02);
  }

  public playDialogueCue(): void {
    if (this.playBuffer('ui_open', { volume: 0.16, playbackRate: 1.15, cooldownKey: 'dialogue', cooldownMs: 120 })) return;
    this.synthChime([380, 440], 0.07, 'triangle', 0.03);
  }

  public playFootstep(): void {
    this.playBuffer('footstep_concrete', { volume: 0.08, cooldownKey: 'footstep', cooldownMs: 280 });
  }

  private playCalmFactoryPad(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    // Acorde ambiente industrial suave (Dó menor9 aberto, muito discreto)
    [130.81, 196.0, 293.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.0001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.014, now + 1.2 + i * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + 4.4);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + i * 0.08);
      osc.stop(now + 4.5);
    });
  }

  private playIntenseProductionPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    // Pulso rítmico discreto para alta cadência de produção
    [0, 0.28, 0.56].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 2 ? 164.81 : 110.0, now + offset);
      gain.gain.setValueAtTime(0.018, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.26);
    });
  }

  private synthTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration + 0.01);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private synthChime(
    freqs: number[],
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.08;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    });
  }
}

export const industrialAudio = new IndustrialAudio();
