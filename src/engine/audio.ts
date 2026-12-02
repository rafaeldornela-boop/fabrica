import { SimulationSnapshot } from './types';

/** Síntese procedural leve: efeitos de interface e paisagem sonora da fábrica. */
class IndustrialAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private ambienceMaster: GainNode | null = null;
  private motorOsc: OscillatorNode | null = null;
  private conveyorOsc: OscillatorNode | null = null;
  private tensionOsc: OscillatorNode | null = null;
  private ambienceNoise: AudioBufferSourceNode | null = null;
  private motorGain: GainNode | null = null;
  private conveyorGain: GainNode | null = null;
  private tensionGain: GainNode | null = null;
  private noiseGain: GainNode | null = null;
  private ambienceRequested = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ambienceMaster && this.ctx) this.ambienceMaster.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.08);
    else if (!this.muted && this.ambienceRequested) this.startFactoryAmbience();
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    if (this.ambienceMaster && this.ctx) this.ambienceMaster.gain.setTargetAtTime(value ? 0 : 1, this.ctx.currentTime, 0.08);
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startFactoryAmbience(): void {
    this.ambienceRequested = true;
    const ctx = this.ensureContext();
    if (!ctx || this.motorOsc) return;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 1;
    master.connect(ctx.destination);
    this.ambienceMaster = master;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 420;
    lowpass.connect(master);

    this.motorOsc = ctx.createOscillator();
    this.motorOsc.type = 'sawtooth';
    this.motorOsc.frequency.value = 54;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0.014;
    this.motorOsc.connect(this.motorGain);
    this.motorGain.connect(lowpass);
    this.motorOsc.start();

    this.conveyorOsc = ctx.createOscillator();
    this.conveyorOsc.type = 'triangle';
    this.conveyorOsc.frequency.value = 78;
    this.conveyorGain = ctx.createGain();
    this.conveyorGain.gain.value = 0.008;
    this.conveyorOsc.connect(this.conveyorGain);
    this.conveyorGain.connect(lowpass);
    this.conveyorOsc.start();

    // Camada harmônica quase subliminar que sobe quando a operação fica tensa.
    this.tensionOsc = ctx.createOscillator();
    this.tensionOsc.type = 'sine';
    this.tensionOsc.frequency.value = 110;
    this.tensionGain = ctx.createGain();
    this.tensionGain.gain.value = 0.001;
    this.tensionOsc.connect(this.tensionGain);
    this.tensionGain.connect(master);
    this.tensionOsc.start();

    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = (Math.random() * 2 - 1) * 0.22;
    this.ambienceNoise = ctx.createBufferSource();
    this.ambienceNoise.buffer = buffer;
    this.ambienceNoise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 260;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.006;
    this.ambienceNoise.connect(noiseFilter);
    noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(master);
    this.ambienceNoise.start();
  }

  public updateFactoryAmbience(snapshot: SimulationSnapshot): void {
    const ctx = this.ctx;
    if (!ctx || !this.motorOsc || !this.conveyorOsc || !this.tensionOsc) return;
    const running = Object.values(snapshot.machines).filter((machine) => machine.status === 'RUNNING').length;
    const mechanicalStress = Math.min(1, (snapshot.machines.press.vibration / 8 + snapshot.machines.assembly.vibration / 5 + snapshot.machines.packaging.vibration / 5) / 3);
    const factoryTension = Math.min(1, snapshot.management.workerFatigue / 100 * 0.2 + snapshot.management.adminBacklog / 100 * 0.18 + (100 - snapshot.management.workerMorale) / 100 * 0.12 + snapshot.factoryIssues.assemblyLeak / 100 * 0.2 + snapshot.factoryIssues.packagingBearingWear / 100 * 0.3 + snapshot.machines.press.vibration / 10 * 0.08);
    const targetMotor = 0.008 + running * 0.0028;
    const targetConveyor = 0.003 + running * 0.0018;
    const targetTension = 0.001 + Math.max(mechanicalStress, factoryTension) * 0.013;
    this.motorGain?.gain.setTargetAtTime(targetMotor, ctx.currentTime, 0.35);
    this.conveyorGain?.gain.setTargetAtTime(targetConveyor, ctx.currentTime, 0.35);
    this.tensionGain?.gain.setTargetAtTime(targetTension, ctx.currentTime, 0.65);
    this.tensionOsc.frequency.setTargetAtTime(92 + Math.max(mechanicalStress, factoryTension) * 44, ctx.currentTime, 0.8);
  }

  public stopFactoryAmbience(): void {
    this.ambienceRequested = false;
    const nodes = [this.motorOsc, this.conveyorOsc, this.tensionOsc];
    nodes.forEach((node) => { try { node?.stop(); } catch { /* already stopped */ } });
    try { this.ambienceNoise?.stop(); } catch { /* already stopped */ }
    [this.motorOsc, this.conveyorOsc, this.tensionOsc, this.ambienceNoise, this.motorGain, this.conveyorGain, this.tensionGain, this.noiseGain, this.ambienceMaster].forEach((node) => {
      try { node?.disconnect(); } catch { /* already disconnected */ }
    });
    this.motorOsc = null;
    this.conveyorOsc = null;
    this.tensionOsc = null;
    this.ambienceNoise = null;
    this.motorGain = null;
    this.conveyorGain = null;
    this.tensionGain = null;
    this.noiseGain = null;
    this.ambienceMaster = null;
  }

  public playSelect(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.055);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playToolStart(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.08);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playFindingReady(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [520, 680].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.075;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.045, start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  public playIntervention(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.16);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playShiftBell(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 660].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.12;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.065, start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  public playMachineFaultCue(kind: 'bearing_knock' | 'pressure_surge' | 'sensor_drift' | 'belt_slip'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (kind === 'bearing_knock') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.12);
    } else if (kind === 'pressure_surge') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.16);
    } else if (kind === 'sensor_drift') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.setValueAtTime(520, now + 0.06);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(185, now + 0.14);
    }
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.17);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playPaintSprayCue(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.09);
    gain.gain.setValueAtTime(0.022, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playDialogueCue(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [380, 440].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.03, start);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.075);
    });
  }
}

export const industrialAudio = new IndustrialAudio();
