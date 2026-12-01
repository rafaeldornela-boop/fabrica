import { ShiftClock, SHIFT_DURATION_MIN } from './clock';
import {
  formatShiftTime,
  getInterventionLabel,
  getToolLabel,
} from './formatters';
import {
  createInitialIncident,
  getPressDefectProbability,
  updateIncidentProgression,
} from './incidentSystem';
import {
  buildFindingSnapshot,
  INVESTIGATION_DURATIONS_MIN,
} from './investigationSystem';
import {
  createInitialMachines,
  updateMachineInternalMetrics,
} from './machines';
import {
  ActiveInvestigation,
  BeltItem,
  DiagnosticAssessmentItem,
  IncidentState,
  InterventionRecord,
  InterventionType,
  InvestigationFinding,
  InvestigationTool,
  MachineId,
  MachineState,
  OrderState,
  ShiftReport,
  SimulationSnapshot,
  SpeedMultiplier,
  TimelineEvent,
  VisualPulse,
  WorkerId,
  WorkerState,
} from './types';
import { createInitialWorkers, updateWorkers } from './workers';

const MAX_PULSES = 48;

export interface SimulationCallbacks {
  onFindingComplete?: (finding: InvestigationFinding) => void;
  onShiftFinished?: () => void;
}

export class SimulationEngine {
  public clock = new ShiftClock();
  public machines: Record<MachineId, MachineState> = createInitialMachines();
  public workers: Record<WorkerId, WorkerState> = createInitialWorkers();
  public incident: IncidentState = createInitialIncident();

  public belt1: BeltItem[] = [];
  public belt2: BeltItem[] = [];
  public assemblyInputBuffer: BeltItem[] = [];
  public packagingInputBuffer: BeltItem[] = [];

  public orders: OrderState[] = this.createInitialOrders();
  public goodPacked = 0;
  public defectivePacked = 0;
  public scrappedAtAssembly = 0;

  public belt1Offset = 0;
  public belt2Offset = 0;

  public activeInvestigation: ActiveInvestigation | null = null;
  public findings: Partial<
    Record<MachineId, Partial<Record<InvestigationTool, InvestigationFinding>>>
  > = {};

  public timelineEvents: TimelineEvent[] = [];
  public interventions: InterventionRecord[] = [];

  // Pool pré-alocado de partículas (zero alocação no loop de render)
  public pulsePool: VisualPulse[] = Array.from({ length: MAX_PULSES }, () => ({
    active: false,
    kind: 'press_stroke',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ageSec: 0,
    maxAgeSec: 1,
    intense: false,
  }));
  private pulseCursor = 0;

  public callbacks: SimulationCallbacks = {};

  private nextItemId = 1;
  private nextEventId = 1;
  private defectAccumulator = 0;
  private scrapAccumulator = 0;
  private assemblyCurrentItem: BeltItem | null = null;
  private assemblyClearingScrap = false;
  private packagingCurrentItem: BeltItem | null = null;
  private oilPuffCooldown = 0;
  private finishNotified = false;

  // Rastreamento para avaliação no relatório final
  private pressToolsAfterSymptom = new Set<InvestigationTool>();
  private assemblyToolsAfterDefect = new Set<InvestigationTool>();
  private packagingToolsAfterImpact = new Set<InvestigationTool>();
  private lastInterventionTimeByMachine: Partial<Record<MachineId, number>> = {};

  private createInitialOrders(): OrderState[] {
    return [
      {
        id: 'O-104',
        name: 'Pedido #104',
        targetUnits: 54,
        cumulativeThreshold: 54,
        deadlineMin: 270, // 12:30
        completedAtMin: null,
      },
      {
        id: 'O-105',
        name: 'Pedido #105',
        targetUnits: 48,
        cumulativeThreshold: 102,
        deadlineMin: 465, // 15:45
        completedAtMin: null,
      },
    ];
  }

  public reset(): void {
    this.clock.reset();
    this.machines = createInitialMachines();
    this.workers = createInitialWorkers();
    this.incident = createInitialIncident();
    this.belt1 = [];
    this.belt2 = [];
    this.assemblyInputBuffer = [];
    this.packagingInputBuffer = [];
    this.orders = this.createInitialOrders();
    this.goodPacked = 0;
    this.defectivePacked = 0;
    this.scrappedAtAssembly = 0;
    this.belt1Offset = 0;
    this.belt2Offset = 0;
    this.activeInvestigation = null;
    this.findings = {};
    this.timelineEvents = [];
    this.interventions = [];
    for (let i = 0; i < this.pulsePool.length; i++) {
      this.pulsePool[i].active = false;
    }
    this.pulseCursor = 0;
    this.nextItemId = 1;
    this.nextEventId = 1;
    this.defectAccumulator = 0;
    this.scrapAccumulator = 0;
    this.assemblyCurrentItem = null;
    this.assemblyClearingScrap = false;
    this.packagingCurrentItem = null;
    this.oilPuffCooldown = 0;
    this.finishNotified = false;
    this.pressToolsAfterSymptom.clear();
    this.assemblyToolsAfterDefect.clear();
    this.packagingToolsAfterImpact.clear();
    this.lastInterventionTimeByMachine = {};
  }

  public setSpeed(speed: SpeedMultiplier): void {
    this.clock.setSpeed(speed);
  }

  public startInvestigation(
    machineId: MachineId,
    tool: InvestigationTool
  ): void {
    if (this.clock.isFinished) return;
    if (
      this.activeInvestigation &&
      this.activeInvestigation.machineId === machineId &&
      this.activeInvestigation.tool === tool
    ) {
      return;
    }
    this.activeInvestigation = {
      machineId,
      tool,
      elapsedMin: 0,
      durationMin: INVESTIGATION_DURATIONS_MIN[tool],
    };
  }

  public cancelInvestigation(): void {
    this.activeInvestigation = null;
  }

  public applyIntervention(
    machineId: MachineId,
    type: InterventionType
  ): void {
    if (this.clock.isFinished) return;
    const machine = this.machines[machineId];

    // Impede sobrepor duas paradas simultâneas na mesma máquina
    if (
      (machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING') &&
      type !== 'continue'
    ) {
      return;
    }

    this.lastInterventionTimeByMachine[machineId] = this.clock.elapsedMin;

    if (type === 'maintenance') {
      const duration = machineId === 'press' ? 35 : 30;
      machine.status = 'MAINTENANCE';
      machine.downtimeRemainingMin = duration;
      machine.pendingIntervention = 'maintenance';
      machine.maintenanceHistory.push({
        timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
        note: `Iniciada parada programada para manutenção completa (${duration} min).`,
        kind: 'intervention',
      });

      this.interventions.push({
        timeMin: this.clock.elapsedMin,
        machineId,
        machineLabel: machine.name,
        type,
        completedAtMin: null,
        outcomeNote:
          machineId === 'press'
            ? 'Parada de 35 min interrompeu produção, mas corrigiu o desalinhamento da guia definitivamente.'
            : `Parada de ${duration} min em ${machine.code}, que não era a origem do defeito.`,
      });

      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'player_intervention',
        machineId,
        title: `${getInterventionLabel(type)} — ${machine.code}`,
        description: `Máquina parada por ${duration} min para desmontagem e alinhamento.`,
      });
    } else if (type === 'quick_adjust') {
      const duration = 12;
      machine.status = 'ADJUSTING';
      machine.downtimeRemainingMin = duration;
      machine.pendingIntervention = 'quick_adjust';
      machine.maintenanceHistory.push({
        timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
        note: `Iniciado ajuste rápido em marcha (${duration} min).`,
        kind: 'intervention',
      });

      this.interventions.push({
        timeMin: this.clock.elapsedMin,
        machineId,
        machineLabel: machine.name,
        type,
        completedAtMin: null,
        outcomeNote:
          machineId === 'press'
            ? 'Ajuste rápido reduziu a folga por ~80 min sem desmontar a guia, permitindo ganhar fôlego com desgaste residual.'
            : `Ajuste rápido de 12 min aplicado em ${machine.code} sem alterar a causa na prensa.`,
      });

      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'player_intervention',
        machineId,
        title: `${getInterventionLabel(type)} — ${machine.code}`,
        description: `Reaperto rápido de ${duration} min sem desmontagem completa.`,
      });
    } else {
      machine.maintenanceHistory.push({
        timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
        note: 'Decisão registrada: manter produção em andamento e monitorar.',
        kind: 'intervention',
      });

      this.interventions.push({
        timeMin: this.clock.elapsedMin,
        machineId,
        machineLabel: machine.name,
        type,
        completedAtMin: this.clock.elapsedMin,
        outcomeNote:
          machineId === 'press'
            ? 'Linha mantida em operação sem parada; ritmo imediato preservado sob risco crescente de refugo.'
            : `Mantida operação normal em ${machine.code}.`,
      });

      this.emitTimelineEvent({
        timeMin: this.clock.elapsedMin,
        category: 'player_intervention',
        machineId,
        title: `${getInterventionLabel(type)} — ${machine.code}`,
        description: 'Operação mantida sem interrupção no fluxo.',
      });
    }
  }

  /**
   * Avança a animação ambiente na tela inicial (sem iniciar o turno nem o relógio).
   */
  public stepAmbientPreview(realDeltaSeconds: number): void {
    const safeDt = Math.min(0.05, Math.max(0, realDeltaSeconds));
    this.machines.press.cycleProgress =
      (this.machines.press.cycleProgress + safeDt * 0.28) % 1;
    this.machines.assembly.cycleProgress =
      (this.machines.assembly.cycleProgress + safeDt * 0.25) % 1;
    this.machines.packaging.cycleProgress =
      (this.machines.packaging.cycleProgress + safeDt * 0.22) % 1;
    this.belt1Offset = (this.belt1Offset + safeDt * 0.16) % 1;
    this.belt2Offset = (this.belt2Offset + safeDt * 0.16) % 1;
  }

  public step(realDeltaSeconds: number): void {
    const safeVisualDt = Math.min(0.05, Math.max(0, realDeltaSeconds));
    for (let i = 0; i < this.pulsePool.length; i++) {
      const p = this.pulsePool[i];
      if (!p.active) continue;
      p.ageSec += safeVisualDt;
      p.x += p.vx * safeVisualDt;
      p.y += p.vy * safeVisualDt;
      p.z += p.vz * safeVisualDt;
      if (p.ageSec >= p.maxAgeSec) {
        p.active = false;
      }
    }

    const gameDt = this.clock.advance(realDeltaSeconds);
    if (gameDt <= 0) {
      if (this.clock.isFinished && !this.finishNotified) {
        this.finishNotified = true;
        this.activeInvestigation = null;
        this.callbacks.onShiftFinished?.();
      }
      return;
    }

    const maxSubStep = 0.2;
    let remaining = gameDt;
    while (remaining > 0.00001) {
      const dt = Math.min(maxSubStep, remaining);
      this.stepSimulation(dt);
      remaining -= dt;
    }

    this.stepInvestigation(gameDt);

    if (this.clock.isFinished && !this.finishNotified) {
      this.finishNotified = true;
      this.activeInvestigation = null;
      this.callbacks.onShiftFinished?.();
    }
  }

  private stepSimulation(dt: number): void {
    const t = this.clock.elapsedMin;

    // 1. Evolução da ocorrência
    updateIncidentProgression(
      this.incident,
      this.machines,
      t,
      dt,
      (evt) => this.emitTimelineEvent(evt)
    );

    // Névoa discreta de óleo/calor na Prensa P-01 quando desalinhada
    this.oilPuffCooldown -= dt;
    if (
      this.incident.misalignment >= 22 &&
      this.machines.press.status === 'RUNNING' &&
      this.oilPuffCooldown <= 0
    ) {
      this.oilPuffCooldown = Math.max(
        0.9,
        3.2 - this.incident.misalignment * 0.022
      );
      this.spawnPulse(
        'oil_puff',
        2.75,
        2.75,
        1.75,
        0.04,
        -0.03,
        0.48,
        1.55,
        this.incident.misalignment >= 55
      );
    }

    // 2. Prensa Hidráulica P-01
    this.stepPress(dt);

    // 3. Esteira 1 (Prensagem -> Montagem)
    this.stepBelt1(dt);

    // 4. Estação de Montagem M-02
    this.stepAssembly(dt);

    // 5. Esteira 2 (Montagem -> Embalagem)
    this.stepBelt2(dt);

    // 6. Empacotadora E-03
    this.stepPackaging(dt);

    // 7. Pedidos
    this.checkOrders();

    // 8. Métricas internas e operadores
    const defectPressure = Math.min(
      1,
      getPressDefectProbability(this.incident.misalignment) * 1.4
    );
    const packStarvedRatio =
      this.machines.packaging.status === 'STARVED'
        ? 0.85
        : Math.min(0.8, defectPressure * 0.6);

    updateMachineInternalMetrics(
      this.machines,
      this.incident.misalignment,
      dt,
      defectPressure,
      packStarvedRatio
    );

    updateWorkers(
      this.workers,
      this.machines,
      this.incident,
      this.belt2.length,
      this.packagingInputBuffer.length,
      this.clock.elapsedMin,
      dt
    );
  }

  private stepPress(dt: number): void {
    const press = this.machines.press;

    if (press.downtimeRemainingMin > 0) {
      press.downtimeRemainingMin = Math.max(0, press.downtimeRemainingMin - dt);
      if (press.downtimeRemainingMin <= 0) {
        const kind = press.pendingIntervention;
        press.pendingIntervention = null;
        press.status = 'RUNNING';

        if (kind === 'maintenance') {
          this.incident.misalignment = 0;
          this.incident.rootCauseFixed = true;
          this.incident.adjustHoldRemainingMin = 0;
          press.wear = Math.max(8, press.wear - 14);
          press.conservation = Math.min(96, 100 - press.wear * 0.85);
          press.temperature = 42;
          press.vibration = 1.6;
          press.productionQuality = 100;
          press.maintenanceHistory.push({
            timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
            note: 'Manutenção concluída: guia alinhada, folga da coluna B eliminada.',
            kind: 'intervention',
          });
          this.markInterventionCompleted('press', 'maintenance');
        } else if (kind === 'quick_adjust') {
          this.incident.quickAdjustCount += 1;
          this.incident.misalignment *= 0.25;
          this.incident.adjustHoldRemainingMin = 80;
          press.wear = Math.min(82, press.wear + 6);
          press.conservation = Math.max(24, 100 - press.wear * 0.92);
          press.maintenanceHistory.push({
            timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
            note: 'Ajuste rápido concluído: cabeçote estabilizado provisoriamente.',
            kind: 'intervention',
          });
          this.markInterventionCompleted('press', 'quick_adjust');
        }
      }
      return;
    }

    const totalDownstream = this.belt1.length + this.assemblyInputBuffer.length;
    if (totalDownstream >= 12) {
      press.status = 'BLOCKED';
      return;
    }

    press.status = 'RUNNING';
    const effFactor = Math.max(
      0.5,
      1 - (this.incident.misalignment / 100) * 0.4
    );
    press.cycleProgress += (dt / press.cycleDurationMin) * effFactor;

    if (press.cycleProgress >= 1) {
      press.cycleProgress -= 1;
      press.totalProcessed += 1;
      press.lastCycleBurstAt = this.clock.elapsedMin;

      const defectRate = getPressDefectProbability(this.incident.misalignment);
      this.defectAccumulator += defectRate;
      let isDefective = false;
      if (this.defectAccumulator >= 1) {
        this.defectAccumulator -= 1;
        isDefective = true;
        press.defectsGenerated += 1;
        if (this.incident.pressFirstDefectTimeMin === null) {
          this.incident.pressFirstDefectTimeMin = this.clock.elapsedMin;
        }
      }

      this.belt1.push({
        id: this.nextItemId++,
        progress: 0,
        defective: isDefective,
        skewAngle: isDefective
          ? (this.nextItemId % 2 === 0 ? 1 : -1) * 0.22
          : 0,
      });

      this.spawnPulse(
        'press_stroke',
        2.8,
        2.8,
        1.05,
        0,
        0,
        0.1,
        0.5,
        this.incident.misalignment >= 35
      );
      if (this.incident.misalignment >= 40) {
        this.spawnPulse('spark', 2.45, 2.55, 1.0, -0.35, 0.25, 0.45, 0.38, true);
      }
    }
  }

  private stepBelt1(dt: number): void {
    const beltTravelMin = 5.5;
    const minSpacing = 0.14;
    let movedAny = false;

    const remaining: BeltItem[] = [];
    this.belt1.sort((a, b) => b.progress - a.progress);

    for (let i = 0; i < this.belt1.length; i++) {
      const item = this.belt1[i];
      const nextProgress = item.progress + dt / beltTravelMin;
      const ahead =
        remaining.length > 0 ? remaining[remaining.length - 1] : null;
      const bufferHasSpace = this.assemblyInputBuffer.length < 8;
      const maxAllowed = ahead
        ? Math.max(0, ahead.progress - minSpacing)
        : bufferHasSpace
          ? 1
          : 0.98;

      if (nextProgress >= 1 && !ahead && bufferHasSpace) {
        this.assemblyInputBuffer.push({ ...item, progress: 1 });
        movedAny = true;
      } else {
        const clamped = Math.min(nextProgress, maxAllowed);
        if (clamped > item.progress + 0.0001) movedAny = true;
        item.progress = clamped;
        remaining.push(item);
      }
    }

    this.belt1 = remaining;
    if (movedAny || this.belt1.length === 0) {
      this.belt1Offset = (this.belt1Offset + dt / beltTravelMin) % 1;
    }
  }

  private stepAssembly(dt: number): void {
    const asm = this.machines.assembly;

    if (asm.downtimeRemainingMin > 0) {
      asm.downtimeRemainingMin = Math.max(0, asm.downtimeRemainingMin - dt);
      if (asm.downtimeRemainingMin <= 0) {
        const kind = asm.pendingIntervention;
        asm.pendingIntervention = null;
        asm.status = 'RUNNING';
        asm.wear = Math.max(7, asm.wear - 4);
        asm.conservation = Math.min(97, 100 - asm.wear * 0.85);
        asm.maintenanceHistory.push({
          timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
          note:
            kind === 'maintenance'
              ? 'Revisão da Montagem M-02 concluída: atuadores e pinça limpos.'
              : 'Ajuste rápido de pinça concluído na M-02.',
          kind: 'intervention',
        });
        if (kind) {
          this.markInterventionCompleted('assembly', kind);
        }
      }
      return;
    }

    if (this.belt2.length + this.packagingInputBuffer.length >= 12) {
      asm.status = 'BLOCKED';
      return;
    }

    if (!this.assemblyCurrentItem && !this.assemblyClearingScrap) {
      if (this.assemblyInputBuffer.length === 0) {
        asm.status = 'STARVED';
        return;
      }

      const next = this.assemblyInputBuffer.shift()!;
      if (next.defective) {
        if (this.incident.assemblyFirstDefectTimeMin === null) {
          this.incident.assemblyFirstDefectTimeMin = this.clock.elapsedMin;
          this.emitTimelineEvent({
            timeMin: this.clock.elapsedMin,
            category: 'clue',
            machineId: 'assembly',
            title: 'Primeiras chapas empenadas chegaram à Montagem',
            description:
              'Estação M-02 começou a receber peças fora do esquadro vindas da Prensagem.',
          });
        }

        if (!asm.jamLogEmitted) {
          asm.jamLogEmitted = true;
          asm.maintenanceHistory.push({
            timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
            note: 'Paradas breves de segurança no encaixe por resistência mecânica da chapa.',
            kind: 'shift_auto',
          });
        }

        this.scrapAccumulator += 0.52;
        if (this.scrapAccumulator >= 1) {
          this.scrapAccumulator -= 1;
          this.scrappedAtAssembly += 1;
          asm.scrappedCount += 1;
          asm.jammedAnimTimer = 1.6;
          this.assemblyClearingScrap = true;
          asm.cycleProgress = 0.45;
          this.spawnPulse('scrap_toss', 6.3, 3.6, 0.9, -0.45, 0.75, 0.3, 0.7, true);
        } else {
          this.assemblyCurrentItem = next;
          asm.cycleProgress = 0.01;
          asm.jammedAnimTimer = 1.1;
          this.spawnPulse('spark', 7.1, 2.8, 1.0, 0.15, 0.2, 0.4, 0.35, true);
        }
      } else {
        this.assemblyCurrentItem = next;
        asm.cycleProgress = 0.01;
      }
    }

    asm.status = 'RUNNING';
    const speedFactor = this.assemblyCurrentItem?.defective ? 0.68 : 1.0;
    asm.cycleProgress += (dt / asm.cycleDurationMin) * speedFactor;

    if (asm.cycleProgress >= 1) {
      asm.cycleProgress = 0;
      if (this.assemblyClearingScrap) {
        this.assemblyClearingScrap = false;
        return;
      }
      if (this.assemblyCurrentItem) {
        asm.totalProcessed += 1;
        if (this.assemblyCurrentItem.defective) {
          asm.defectsGenerated += 1;
        }
        this.belt2.push({
          id: this.nextItemId++,
          progress: 0,
          defective: this.assemblyCurrentItem.defective,
          skewAngle: this.assemblyCurrentItem.skewAngle,
        });
        this.assemblyCurrentItem = null;
      }
    }
  }

  private stepBelt2(dt: number): void {
    const beltTravelMin = 5.5;
    const minSpacing = 0.14;
    let movedAny = false;

    const remaining: BeltItem[] = [];
    this.belt2.sort((a, b) => b.progress - a.progress);

    for (let i = 0; i < this.belt2.length; i++) {
      const item = this.belt2[i];
      const nextProgress = item.progress + dt / beltTravelMin;
      const ahead =
        remaining.length > 0 ? remaining[remaining.length - 1] : null;
      const bufferHasSpace = this.packagingInputBuffer.length < 8;
      const maxAllowed = ahead
        ? Math.max(0, ahead.progress - minSpacing)
        : bufferHasSpace
          ? 1
          : 0.98;

      if (nextProgress >= 1 && !ahead && bufferHasSpace) {
        this.packagingInputBuffer.push({ ...item, progress: 1 });
        movedAny = true;
      } else {
        const clamped = Math.min(nextProgress, maxAllowed);
        if (clamped > item.progress + 0.0001) movedAny = true;
        item.progress = clamped;
        remaining.push(item);
      }
    }

    this.belt2 = remaining;
    if (movedAny || this.belt2.length === 0) {
      this.belt2Offset = (this.belt2Offset + dt / beltTravelMin) % 1;
    }
  }

  private stepPackaging(dt: number): void {
    const pack = this.machines.packaging;

    if (pack.downtimeRemainingMin > 0) {
      pack.downtimeRemainingMin = Math.max(0, pack.downtimeRemainingMin - dt);
      if (pack.downtimeRemainingMin <= 0) {
        const kind = pack.pendingIntervention;
        pack.pendingIntervention = null;
        pack.status = 'RUNNING';
        pack.wear = Math.max(6, pack.wear - 3);
        pack.conservation = Math.min(98, 100 - pack.wear * 0.85);
        pack.maintenanceHistory.push({
          timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
          note:
            kind === 'maintenance'
              ? 'Revisão da Empacotadora E-03 concluída.'
              : 'Ajuste rápido de seladora concluído na E-03.',
          kind: 'intervention',
        });
        if (kind) {
          this.markInterventionCompleted('packaging', kind);
        }
      }
      return;
    }

    if (!this.packagingCurrentItem) {
      if (this.packagingInputBuffer.length === 0) {
        pack.status = 'STARVED';
        if (this.clock.elapsedMin > 25) {
          pack.starvedAccumulatorMin += dt;
          if (pack.starvedAccumulatorMin >= 5 && !pack.starvedLogEmitted) {
            pack.starvedLogEmitted = true;
            if (this.incident.packagingStarvedTimeMin === null) {
              this.incident.packagingStarvedTimeMin = this.clock.elapsedMin;
            }
            pack.maintenanceHistory.push({
              timestampLabel: `Hoje ${formatShiftTime(this.clock.elapsedMin)}`,
              note: 'Espera prolongada na esteira de alimentação por queda de fluxo anterior.',
              kind: 'shift_auto',
            });
            this.emitTimelineEvent({
              timeMin: this.clock.elapsedMin,
              category: 'clue',
              machineId: 'packaging',
              title: 'Gargalo percebido na Embalagem E-03',
              description:
                'Esteira de alimentação registrou períodos ociosos aguardando a Montagem.',
            });
          }
        }
        return;
      }
      this.packagingCurrentItem = this.packagingInputBuffer.shift()!;
      pack.cycleProgress = 0.01;
    }

    pack.status = 'RUNNING';
    pack.starvedAccumulatorMin = 0;
    pack.cycleProgress += dt / pack.cycleDurationMin;

    if (pack.cycleProgress >= 1) {
      pack.cycleProgress = 0;
      pack.totalProcessed += 1;
      if (this.packagingCurrentItem.defective) {
        this.defectivePacked += 1;
        pack.defectsGenerated += 1;
      } else {
        this.goodPacked += 1;
      }
      this.packagingCurrentItem = null;
      this.spawnPulse('box_done', 10.1, 7.3, 0.9, 0, 0, 0.35, 0.75, false);
    }
  }

  private checkOrders(): void {
    for (const order of this.orders) {
      if (
        order.completedAtMin === null &&
        this.goodPacked >= order.cumulativeThreshold
      ) {
        order.completedAtMin = this.clock.elapsedMin;
        const onTime = order.completedAtMin <= order.deadlineMin;
        this.emitTimelineEvent({
          timeMin: this.clock.elapsedMin,
          category: 'order',
          title: `${order.name} concluído (${onTime ? 'No prazo' : 'Atrasado'})`,
          description: onTime
            ? `Meta de ${order.targetUnits} caixas aprovadas entregue às ${formatShiftTime(order.completedAtMin)}.`
            : `Entregue às ${formatShiftTime(order.completedAtMin)}, após o prazo de ${formatShiftTime(order.deadlineMin)}.`,
        });
      }
    }
  }

  private stepInvestigation(gameDt: number): void {
    const task = this.activeInvestigation;
    if (!task) return;

    task.elapsedMin += gameDt;
    if (task.elapsedMin < task.durationMin) {
      return;
    }

    const finding = buildFindingSnapshot(
      {
        machines: this.machines,
        incident: this.incident,
        belt1Count: this.belt1.length,
        belt2Count: this.belt2.length,
        assemblyBufferCount: this.assemblyInputBuffer.length,
        packagingBufferCount: this.packagingInputBuffer.length,
        defectivePacked: this.defectivePacked,
        orders: this.orders,
        elapsedMin: this.clock.elapsedMin,
      },
      task.machineId,
      task.tool
    );

    if (!this.findings[task.machineId]) {
      this.findings[task.machineId] = {};
    }
    this.findings[task.machineId]![task.tool] = finding;

    if (task.machineId === 'press' && this.incident.stage >= 1) {
      this.pressToolsAfterSymptom.add(task.tool);
    }
    if (
      task.machineId === 'assembly' &&
      this.incident.assemblyFirstDefectTimeMin !== null
    ) {
      this.assemblyToolsAfterDefect.add(task.tool);
    }
    if (
      task.machineId === 'packaging' &&
      (this.incident.packagingStarvedTimeMin !== null ||
        this.defectivePacked > 0)
    ) {
      this.packagingToolsAfterImpact.add(task.tool);
    }

    this.emitTimelineEvent({
      timeMin: this.clock.elapsedMin,
      category: 'player_investigation',
      machineId: task.machineId,
      title: `${getToolLabel(task.tool)} — ${this.machines[task.machineId].code}`,
      description: finding.summary,
    });

    this.activeInvestigation = null;
    this.callbacks.onFindingComplete?.(finding);
  }

  private markInterventionCompleted(
    machineId: MachineId,
    type: 'maintenance' | 'quick_adjust'
  ): void {
    for (let i = this.interventions.length - 1; i >= 0; i--) {
      const rec = this.interventions[i];
      if (
        rec.machineId === machineId &&
        rec.type === type &&
        rec.completedAtMin === null
      ) {
        rec.completedAtMin = this.clock.elapsedMin;
        break;
      }
    }
  }

  private emitTimelineEvent(evt: Omit<TimelineEvent, 'id'>): void {
    this.timelineEvents.push({
      id: `evt-${this.nextEventId++}`,
      ...evt,
    });
  }

  private spawnPulse(
    kind: VisualPulse['kind'],
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAgeSec: number,
    intense: boolean
  ): void {
    const slot = this.pulsePool[this.pulseCursor];
    this.pulseCursor = (this.pulseCursor + 1) % MAX_PULSES;
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.ageSec = 0;
    slot.maxAgeSec = maxAgeSec;
    slot.intense = intense;
  }

  public getSnapshot(): SimulationSnapshot {
    return {
      elapsedMin: this.clock.elapsedMin,
      shiftDurationMin: SHIFT_DURATION_MIN,
      speed: this.clock.speed,
      isFinished: this.clock.isFinished,
      machines: {
        press: {
          ...this.machines.press,
          maintenanceHistory: [...this.machines.press.maintenanceHistory],
        },
        assembly: {
          ...this.machines.assembly,
          maintenanceHistory: [...this.machines.assembly.maintenanceHistory],
        },
        packaging: {
          ...this.machines.packaging,
          maintenanceHistory: [...this.machines.packaging.maintenanceHistory],
        },
      },
      workers: {
        marcos: { ...this.workers.marcos },
        clara: { ...this.workers.clara },
        tiago: { ...this.workers.tiago },
      },
      belt1Count: this.belt1.length,
      belt2Count: this.belt2.length,
      assemblyBufferCount: this.assemblyInputBuffer.length,
      packagingBufferCount: this.packagingInputBuffer.length,
      goodPacked: this.goodPacked,
      defectivePacked: this.defectivePacked,
      scrappedAtAssembly: this.scrappedAtAssembly,
      orders: this.orders.map((o) => ({ ...o })),
      activeInvestigation: this.activeInvestigation
        ? { ...this.activeInvestigation }
        : null,
      findings: { ...this.findings },
      lastInterventionTimeByMachine: { ...this.lastInterventionTimeByMachine },
    };
  }

  public getShiftReport(): ShiftReport {
    const totalProduced = this.goodPacked + this.defectivePacked;
    const defectRatePercent =
      totalProduced > 0
        ? Math.round((this.defectivePacked / totalProduced) * 100)
        : 0;

    const orderReports = this.orders.map((order, index) => {
      const prevThreshold =
        index === 0 ? 0 : this.orders[index - 1].cumulativeThreshold;
      const deliveredUnits = Math.max(
        0,
        Math.min(order.targetUnits, this.goodPacked - prevThreshold)
      );
      const onTime =
        order.completedAtMin !== null &&
        order.completedAtMin <= order.deadlineMin;
      return {
        id: order.id,
        name: order.name,
        targetUnits: order.targetUnits,
        deliveredUnits,
        deadlineMin: order.deadlineMin,
        completedAtMin: order.completedAtMin,
        onTime,
      };
    });

    const pressInterventions = this.interventions.filter(
      (i) => i.machineId === 'press' && i.type !== 'continue'
    );
    const wrongMachineInterventions = this.interventions.filter(
      (i) => i.machineId !== 'press' && i.type !== 'continue'
    );

    const identifiedIssues: DiagnosticAssessmentItem[] = [];
    const missedIssues: DiagnosticAssessmentItem[] = [];

    // 1. Causa raiz na Prensa P-01
    if (this.incident.rootCauseFixed) {
      identifiedIssues.push({
        id: 'root-press',
        title: 'Desalinhamento progressivo da Prensa P-01',
        status: 'identified',
        explanation:
          'Você investigou os sinais na prensagem e aplicou manutenção corretiva completa na origem do problema.',
      });
    } else if (
      pressInterventions.length > 0 ||
      this.pressToolsAfterSymptom.size >= 2
    ) {
      identifiedIssues.push({
        id: 'root-press',
        title: 'Anomalia na Prensa P-01 (tratamento parcial ou assumido)',
        status: 'partial',
        explanation:
          pressInterventions.length > 0
            ? 'Você identificou o problema na prensa e aplicou ajuste rápido, mas a folga voltou a evoluir sob carga no restante do turno.'
            : 'Você colheu pistas relevantes na Prensa P-01, mas optou por não parar para correção definitiva.',
      });
    } else {
      missedIssues.push({
        id: 'root-press',
        title: 'Desalinhamento progressivo da Prensa P-01',
        status: 'missed',
        explanation:
          wrongMachineInterventions.length > 0
            ? 'Intervenções foram feitas em setores posteriores, sem isolar o desalinhamento da guia na P-01.'
            : 'Os sinais crescentes na prensa (vibração, calor, postura do Marcos e borda marcada) passaram sem investigação suficiente.',
      });
    }

    // 2. Propagação para Montagem M-02
    if (this.incident.assemblyFirstDefectTimeMin !== null) {
      if (this.assemblyToolsAfterDefect.size >= 1) {
        identifiedIssues.push({
          id: 'prop-asm',
          title: 'Refugo e perda de ritmo na Montagem M-02',
          status: 'identified',
          explanation:
            'Você acompanhou o impacto das chapas tortas na estação da Clara e na caixa de refugo.',
        });
      } else {
        missedIssues.push({
          id: 'prop-asm',
          title: 'Refugo e perda de ritmo na Montagem M-02',
          status: 'missed',
          explanation: `${this.scrappedAtAssembly} peça(s) foram refugadas na Montagem por virem empenadas da prensa, sem verificação direta no setor.`,
        });
      }
    }

    // 3. Reflexo na Embalagem / Expedição
    if (
      this.incident.packagingStarvedTimeMin !== null ||
      this.defectivePacked > 0
    ) {
      if (this.packagingToolsAfterImpact.size >= 1) {
        identifiedIssues.push({
          id: 'prop-pack',
          title: 'Reflexo na Embalagem E-03 e risco de qualidade',
          status: 'identified',
          explanation:
            'Você verificou a alimentação irregular ou a qualidade final antes da expedição.',
        });
      } else {
        missedIssues.push({
          id: 'prop-pack',
          title: 'Reflexo na Embalagem E-03 e peças defeituosas expedidas',
          status: 'missed',
          explanation: `${this.defectivePacked} caixa(s) saíram com conjuntos forçados sem inspeção direta na embalagem.`,
        });
      }
    }

    const decisions =
      this.interventions.length > 0
        ? [...this.interventions]
        : [
            {
              timeMin: 0,
              machineId: 'press' as MachineId,
              machineLabel: 'Toda a linha',
              type: 'continue' as InterventionType,
              completedAtMin: SHIFT_DURATION_MIN,
              outcomeNote:
                'Nenhuma parada ou ajuste foi comandado durante as 8 horas; o desalinhamento evoluiu livremente até o fim do turno.',
            },
          ];

    const availableCluesSummary = [
      'Há 5 dias (Histórico P-01): registro de calço provisório na guia esquerda com recomendação de reavaliar alinhamento.',
      '08:30 em diante (Visual / Observação): leve tremor lateral do cabeçote na descida e névoa de óleo quente nas colunas.',
      '08:42 e 09:24 (Histórico automático P-01): micro-picos de pressão e variação no tempo de ciclo.',
      '09:15+ (Marcos / Qualidade P-01): operador passou a conferir chapas na esteira; rebarba assimétrica na borda esquerda.',
      '10:00+ (Clara / Montagem M-02): acúmulo na caixa de refugo e relato de que as chapas já chegavam tortas da esteira 1.',
    ];

    const timeline = [...this.timelineEvents].sort(
      (a, b) => a.timeMin - b.timeMin
    );

    return {
      totalProduced,
      goodBoxes: this.goodPacked,
      defectiveBoxes: this.defectivePacked,
      scrappedAtAssembly: this.scrappedAtAssembly,
      defectRatePercent,
      orders: orderReports,
      identifiedIssues,
      missedIssues,
      decisions,
      timeline,
      rootCauseSummary:
        'Um calço provisório na guia esquerda da Prensa Hidráulica P-01 cedeu gradualmente a partir das 08:30. O desalinhamento provocou aquecimento e vibração crescentes, gerou chapas empenadas à esquerda, sobrecarregou a Montagem M-02 com retrabalho e reduziu a entrega na Embalagem E-03.',
      availableCluesSummary,
    };
  }
}
