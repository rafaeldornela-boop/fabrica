import { SimulationEngine } from './simulation';
import {
  EmployeeState,
  MachineId,
  MachineState,
  MachineStatus,
  MaintenanceTicket,
} from './types';

export type LiveEventCategory =
  | 'production'
  | 'employees'
  | 'logistics'
  | 'qa'
  | 'maintenance'
  | 'supervision'
  | 'contracts';

export type FindingSeverity = 'CRÍTICO' | 'IMPORTANTE' | 'OBSERVAÇÃO';

export interface LiveShiftEvent {
  timeMin: number;
  category: LiveEventCategory;
  type: string;
  detail: string;
  entityId?: string;
}

export interface ValidationFinding {
  severity: FindingSeverity;
  kind: 'dead_factory' | 'deadlock' | 'orphan_state' | 'flow_break';
  code: string;
  timeMin: number;
  title: string;
  causalChain: string;
}

export interface PhysicalFlowSummary {
  supplierPurchasesOrdered: number;
  receivingCompleted: number;
  warehouseRawAvailableEnd: number;
  pressProduced: number;
  assemblyProcessed: number;
  assemblyScrapped: number;
  qaInspectionsCompleted: number;
  qaQuarantinedTotal: number;
  packagingGoodPacked: number;
  packagingDefectivePacked: number;
  dispatchShippedUnits: number;
  clientDeliveredUnits: number;
  brokenStages: string[];
}

export interface LiveShiftReport {
  simulatedMinutes: number;
  events: LiveShiftEvent[];
  findings: ValidationFinding[];
  productionSummary: {
    goodPacked: number;
    defectivePacked: number;
    scrappedAtAssembly: number;
    machineDowntimeMinutes: Record<MachineId, number>;
  };
  idleEmployeesMinutes: Record<string, number>;
  materialBlocksMinutes: number;
  qaSummary: {
    totalInspections: number;
    defectsFound: number;
    quarantined: number;
    rework: number;
  };
  maintenanceSummary: {
    ticketsOpened: number;
    ticketsCompleted: number;
    reworks: number;
  };
  supervisionSummary: {
    patrolsOrInterventions: number;
    escalations: number;
  };
  logisticsSummary: {
    tasksCreated: number;
    tasksCompleted: number;
    forkliftUsed: number;
    manualUsed: number;
  };
  contractsSummary: {
    activeAtEnd: number;
    completed: number;
    failed: number;
  };
  physicalFlow: PhysicalFlowSummary;
}

export class LiveShiftObserver {
  public events: LiveShiftEvent[] = [];
  public findings: ValidationFinding[] = [];
  private seenFindingKeys = new Set<string>();
  private seenTimelineIds = new Set<string>();

  private prevMachineStatus: Record<MachineId, MachineStatus> = {
    press: 'RUNNING',
    assembly: 'RUNNING',
    packaging: 'RUNNING',
  };
  private prevProcessed: Record<MachineId, number> = {
    press: 0,
    assembly: 0,
    packaging: 0,
  };
  private prevEmployeeBreak: Record<string, string> = {};
  private employeeBreakDuration: Record<string, number> = {};
  private employeeIdleDuration: Record<string, number> = {};
  private machineStallDuration: Record<MachineId, number> = {
    press: 0,
    assembly: 0,
    packaging: 0,
  };
  private machineDowntimeMinutes: Record<MachineId, number> = {
    press: 0,
    assembly: 0,
    packaging: 0,
  };
  private taskStallDuration: Record<string, number> = {};
  private prevTaskStage: Record<string, string> = {};
  private ticketStallDuration: Record<string, number> = {};
  private prevTicketStage: Record<string, string> = {};
  private seenTicketIds = new Set<string>();
  private seenInspectionIds = new Set<string>();
  private seenInboundIds = new Set<string>();
  private seenTaskIds = new Set<string>();
  private materialBlocksMinutes = 0;
  private receivingCompleted = 0;
  private forkliftUsed = 0;
  private manualUsed = 0;

  public init(engine: SimulationEngine): void {
    for (const id of ['press', 'assembly', 'packaging'] as MachineId[]) {
      this.prevMachineStatus[id] = engine.machines[id].status;
      this.prevProcessed[id] = engine.machines[id].totalProcessed;
    }
    for (const emp of engine.management.employees) {
      this.prevEmployeeBreak[emp.id] = emp.breakBehavior ?? 'working';
      this.employeeBreakDuration[emp.id] = 0;
      this.employeeIdleDuration[emp.id] = 0;
    }
  }

  private addEvent(
    timeMin: number,
    category: LiveEventCategory,
    type: string,
    detail: string,
    entityId?: string
  ): void {
    this.events.push({ timeMin, category, type, detail, entityId });
  }

  private addFinding(finding: ValidationFinding): void {
    const key = `${finding.kind}:${finding.code}`;
    if (this.seenFindingKeys.has(key)) return;
    this.seenFindingKeys.add(key);
    this.findings.push(finding);
  }

  public sample(engine: SimulationEngine, stepMin: number): void {
    const now = Math.round(engine.clock.elapsedMin * 10) / 10;
    const snap = engine.getSnapshot();
    const mgmt = engine.management;

    // 1. Timeline events já emitidos pelo motor
    for (const ev of engine.timelineEvents) {
      if (this.seenTimelineIds.has(ev.id)) continue;
      this.seenTimelineIds.add(ev.id);
      const cat: LiveEventCategory =
        ev.category === 'logistics'
          ? 'logistics'
          : ev.category === 'contract'
            ? 'contracts'
            : ev.category === 'management'
              ? 'supervision'
              : 'production';
      this.addEvent(ev.timeMin, cat, ev.title, ev.description, ev.machineId);
    }

    // 2. Máquinas e Produção
    for (const id of ['press', 'assembly', 'packaging'] as MachineId[]) {
      const m: MachineState = engine.machines[id];
      const prev = this.prevMachineStatus[id];
      if (m.status !== prev) {
        if (m.status === 'RUNNING') {
          this.addEvent(now, 'production', 'máquina iniciou produção', `${m.code} voltou a operar`, id);
        } else {
          this.addEvent(
            now,
            'production',
            m.status === 'NO_MATERIAL' ? 'produção interrompida por falta de material' : 'máquina parou',
            `${m.code} mudou de ${prev} para ${m.status}`,
            id
          );
        }
        this.prevMachineStatus[id] = m.status;
      }

      if (m.totalProcessed > this.prevProcessed[id]) {
        this.addEvent(
          now,
          'production',
          'peça produzida',
          `${m.code} processou +${m.totalProcessed - this.prevProcessed[id]} (total ${m.totalProcessed})`,
          id
        );
        this.prevProcessed[id] = m.totalProcessed;
      }

      if (m.status !== 'RUNNING') {
        this.machineDowntimeMinutes[id] += stepMin;
        this.machineStallDuration[id] += stepMin;
        if (m.status === 'NO_MATERIAL') this.materialBlocksMinutes += stepMin;
      } else {
        this.machineStallDuration[id] = 0;
      }

      // Estado órfão: máquina em MAINTENANCE sem ticket ativo e sem downtimeRemainingMin
      if (m.status === 'MAINTENANCE') {
        const hasTicket = mgmt.maintenanceTickets.some(
          (t) =>
            t.machineId === id &&
            t.stage !== 'released' &&
            t.stage !== 'aborted_false_alarm'
        );
        if (!hasTicket && m.downtimeRemainingMin <= 0) {
          this.addFinding({
            severity: 'CRÍTICO',
            kind: 'orphan_state',
            code: `orphan-maint-${id}`,
            timeMin: now,
            title: `Máquina ${m.code} presa em MAINTENANCE sem chamado nem tempo restante`,
            causalChain: `${m.code}.status === 'MAINTENANCE', downtimeRemainingMin === 0 e nenhum MaintenanceTicket ativo`,
          });
        }
      }

      // Fábrica morta: máquina parada por falta de material quando há matéria-prima disponível no almoxarifado
      if (
        m.status === 'NO_MATERIAL' &&
        this.machineStallDuration[id] >= 25 &&
        (mgmt.warehouse.items.raw_material?.available ?? 0) >= 4
      ) {
        const hasTransfer = mgmt.logisticsTasks.some(
          (t) =>
            t.status !== 'completed' &&
            t.status !== 'cancelled' &&
            (t.material === 'raw_material' || t.destination === 'production_line')
        );
        if (!hasTransfer) {
          this.addFinding({
            severity: 'CRÍTICO',
            kind: 'deadlock',
            code: `deadlock-nomat-${id}`,
            timeMin: now,
            title: `DEADLOCK DETECTADO: ${m.code} sem material com estoque no almoxarifado`,
            causalChain: `${m.code} espera material → almoxarifado tem ${mgmt.warehouse.items.raw_material.available} un. disponíveis → nenhuma LogisticsTask ativa para abastecer a linha`,
          });
        }
      }
    }

    // 3. Funcionários & Pausas
    for (const emp of mgmt.employees) {
      if (!emp.active) continue;
      const curBreak = emp.breakBehavior ?? 'working';
      const prevBreak = this.prevEmployeeBreak[emp.id] ?? 'working';
      if (curBreak !== prevBreak) {
        if (curBreak !== 'working') {
          this.addEvent(now, 'employees', 'funcionário saiu para pausa', `${emp.name} (${curBreak})`, emp.id);
        } else {
          this.addEvent(now, 'employees', 'funcionário voltou', `${emp.name} retornou da pausa`, emp.id);
        }
        this.prevEmployeeBreak[emp.id] = curBreak;
      }

      if (curBreak !== 'working') {
        this.employeeBreakDuration[emp.id] = (this.employeeBreakDuration[emp.id] ?? 0) + stepMin;
        if (this.employeeBreakDuration[emp.id] >= 55 && emp.shift === mgmt.activeShift) {
          this.addFinding({
            severity: 'IMPORTANTE',
            kind: 'orphan_state',
            code: `orphan-break-${emp.id}`,
            timeMin: now,
            title: `${emp.name} em pausa prolongada sem retorno`,
            causalChain: `Funcionário em ${curBreak} há ${Math.round(this.employeeBreakDuration[emp.id])} min no turno ativo`,
          });
        }
      } else {
        this.employeeBreakDuration[emp.id] = 0;
      }

      // Estado órfão: storekeeper marcado com activeRequestId inexistente ou já concluído
      if (emp.role === 'storekeeper' && emp.storekeeperState?.activeRequestId) {
        const req = mgmt.warehouse.requests.find((r) => r.id === emp.storekeeperState?.activeRequestId);
        if (!req || req.status === 'delivered' || req.status === 'cancelled') {
          this.addFinding({
            severity: 'IMPORTANTE',
            kind: 'orphan_state',
            code: `orphan-sk-req-${emp.id}`,
            timeMin: now,
            title: `Almoxarife ${emp.name} preso em requisição já finalizada/inexistente`,
            causalChain: `storekeeperState.activeRequestId=${emp.storekeeperState.activeRequestId} sem requisição aberta correspondente`,
          });
        }
      }

      // Operador sem máquina e sem tarefa por tempo excessivo no turno ativo
      if (
        emp.shift === mgmt.activeShift &&
        emp.role === 'operator' &&
        !emp.linkedWorkerId &&
        !emp.assignedMachineId &&
        !mgmt.logisticsTasks.some((t) => t.assignedEmployeeId === emp.id && t.status !== 'completed' && t.status !== 'cancelled') &&
        curBreak === 'working'
      ) {
        this.employeeIdleDuration[emp.id] = (this.employeeIdleDuration[emp.id] ?? 0) + stepMin;
        if (this.employeeIdleDuration[emp.id] >= 40) {
          this.addFinding({
            severity: 'OBSERVAÇÃO',
            kind: 'dead_factory',
            code: `idle-op-${emp.id}`,
            timeMin: now,
            title: `Operador ${emp.name} sem posto ou tarefa há ${Math.round(this.employeeIdleDuration[emp.id])} min`,
            causalChain: `linkedWorkerId=null, assignedMachineId=null e logisticsTaskId=null`,
          });
        }
      } else {
        this.employeeIdleDuration[emp.id] = 0;
      }
    }

    // 4. Logística & Empilhadeira
    for (const inbound of mgmt.warehouse.inboundOrders) {
      if (!this.seenInboundIds.has(inbound.id)) {
        this.seenInboundIds.add(inbound.id);
        this.addEvent(now, 'logistics', 'material comprado', `${inbound.itemId} (×${inbound.orderedQty})`, inbound.id);
      }
      if (inbound.status === 'stored' && this.prevTaskStage[`inb-${inbound.id}`] !== 'stored') {
        this.receivingCompleted += 1;
        this.addEvent(now, 'logistics', 'material armazenado', `${inbound.itemId} armazenado no almoxarifado`, inbound.id);
      }
      this.prevTaskStage[`inb-${inbound.id}`] = inbound.status;
    }

    for (const task of mgmt.logisticsTasks) {
      if (!this.seenTaskIds.has(task.id)) {
        this.seenTaskIds.add(task.id);
        this.addEvent(now, 'logistics', 'transporte iniciado', `${task.material} (${task.mode})`, task.id);
        if (task.mode === 'forklift') this.forkliftUsed += 1;
        else this.manualUsed += 1;
      }
      const prevStage = this.prevTaskStage[task.id];
      if (prevStage !== task.status) {
        if (task.status === 'completed') {
          this.addEvent(now, 'logistics', 'transporte concluído', `${task.material} entregue em ${task.destination}`, task.id);
        }
        this.prevTaskStage[task.id] = task.status;
        this.taskStallDuration[task.id] = 0;
      } else if (task.status !== 'completed' && task.status !== 'cancelled') {
        this.taskStallDuration[task.id] = (this.taskStallDuration[task.id] ?? 0) + stepMin;
        if (this.taskStallDuration[task.id] >= 35) {
          this.addFinding({
            severity: 'IMPORTANTE',
            kind: 'dead_factory',
            code: `stalled-task-${task.id}`,
            timeMin: now,
            title: `Tarefa logística ${task.id} parada em ${task.status} há ${Math.round(this.taskStallDuration[task.id])} min`,
            causalChain: `LogisticsTask(${task.origin} -> ${task.destination}, ${task.material}) sem avanço de estado`,
          });
        }
      }

      // Órfão: tarefa em execução com funcionário inexistente/inativo
      if (
        (task.status === 'assigned' ||
          task.status === 'moving_to_origin' ||
          task.status === 'loading' ||
          task.status === 'transporting' ||
          task.status === 'unloading') &&
        task.assignedEmployeeId
      ) {
        const assignee = mgmt.employees.find((e) => e.id === task.assignedEmployeeId && e.active);
        if (!assignee) {
          this.addFinding({
            severity: 'CRÍTICO',
            kind: 'orphan_state',
            code: `orphan-task-emp-${task.id}`,
            timeMin: now,
            title: `Tarefa logística ${task.id} atribuída a funcionário inexistente/inativo`,
            causalChain: `assignedEmployeeId=${task.assignedEmployeeId} não está ativo`,
          });
        }
      }
    }

    // Órfão: empilhadeira ocupada sem tarefa ativa
    if (!mgmt.forklift.available || mgmt.forklift.activeTaskId) {
      const activeTask = mgmt.logisticsTasks.find(
        (t) =>
          t.id === mgmt.forklift.activeTaskId &&
          t.status !== 'completed' &&
          t.status !== 'cancelled'
      );
      if (!activeTask && mgmt.forklift.activeTaskId) {
        this.addFinding({
          severity: 'CRÍTICO',
          kind: 'deadlock',
          code: 'deadlock-forklift-orphan',
          timeMin: now,
          title: 'DEADLOCK DETECTADO: Empilhadeira ocupada sem tarefa ativa',
          causalChain: `forklift.available=${mgmt.forklift.available}, activeTaskId=${mgmt.forklift.activeTaskId ?? 'null'} → tarefas futuras ficam bloqueadas`,
        });
      }
    }

    // 5. Manutenção
    for (const tk of mgmt.maintenanceTickets) {
      if (!this.seenTicketIds.has(tk.id)) {
        this.seenTicketIds.add(tk.id);
        this.addEvent(now, 'maintenance', 'chamado aberto', `${tk.targetCode}: ${tk.trueFault}`, tk.id);
      }
      const prevStage = this.prevTicketStage[tk.id];
      if (prevStage !== tk.stage) {
        if (tk.stage === 'inspecting') this.addEvent(now, 'maintenance', 'mecânico iniciou investigação', tk.targetCode, tk.id);
        if (tk.stage === 'fetching_parts' || tk.stage === 'awaiting_parts') this.addEvent(now, 'maintenance', 'peça solicitada', tk.targetCode, tk.id);
        if (tk.stage === 'repairing') this.addEvent(now, 'maintenance', 'manutenção iniciada', tk.targetCode, tk.id);
        if (tk.stage === 'released') this.addEvent(now, 'maintenance', 'manutenção concluída', tk.targetCode, tk.id);
        this.prevTicketStage[tk.id] = tk.stage;
        this.ticketStallDuration[tk.id] = 0;
      } else if (tk.stage !== 'released' && tk.stage !== 'aborted_false_alarm') {
        this.ticketStallDuration[tk.id] = (this.ticketStallDuration[tk.id] ?? 0) + stepMin;
        // Deadlock: aguardando peça quando há peça em estoque no almoxarifado e almoxarife/mecânico existe
        if (tk.stage === 'awaiting_parts' && this.ticketStallDuration[tk.id] >= 30) {
          const allPartsInStock = tk.requiredParts.every(
            (p) => (mgmt.spareParts[p.partId] ?? 0) >= p.qty
          );
          if (allPartsInStock) {
            this.addFinding({
              severity: 'CRÍTICO',
              kind: 'deadlock',
              code: `deadlock-parts-${tk.id}`,
              timeMin: now,
              title: `DEADLOCK DETECTADO: Chamado ${tk.id} preso em awaiting_parts com peça em estoque`,
              causalChain: `MaintenanceTicket(${tk.targetCode}) aguarda peças que já constam disponíveis em spareParts`,
            });
          }
        }
      }

      if (tk.assignedMechanicId) {
        const mech = mgmt.employees.find((e) => e.id === tk.assignedMechanicId && e.active);
        if (!mech) {
          this.addFinding({
            severity: 'CRÍTICO',
            kind: 'orphan_state',
            code: `orphan-ticket-mech-${tk.id}`,
            timeMin: now,
            title: `Chamado ${tk.id} atribuído a mecânico inexistente/inativo`,
            causalChain: `assignedMechanicId=${tk.assignedMechanicId} não encontrado ativo`,
          });
        }
      }
    }

    // 6. QA
    for (const qa of mgmt.qaInspections) {
      if (!this.seenInspectionIds.has(qa.id)) {
        this.seenInspectionIds.add(qa.id);
        this.addEvent(now, 'qa', 'inspeção concluída', `${qa.areaLabel}: ${qa.outcome}`, qa.id);
        if (qa.quarantinedCount > 0) {
          this.addEvent(now, 'qa', 'lote colocado em quarentena', `${qa.lotCode} (${qa.quarantinedCount} un.)`, qa.id);
        }
      }
    }

    // 7. Estoque reservado inconsistente
    for (const [itemId, item] of Object.entries(mgmt.warehouse.items)) {
      if (item.reserved > item.physical + 0.001) {
        this.addFinding({
          severity: 'CRÍTICO',
          kind: 'orphan_state',
          code: `orphan-wh-res-${itemId}`,
          timeMin: now,
          title: `Reserva de estoque maior que físico em ${itemId}`,
          causalChain: `reserved=${item.reserved} > physical=${item.physical}`,
        });
      }
    }

    void snap;
  }

  public buildReport(engine: SimulationEngine): LiveShiftReport {
    const mgmt = engine.management;
    const pressOut = engine.machines.press.totalProcessed;
    const asmOut = engine.machines.assembly.totalProcessed;
    const goodPacked = engine.goodPacked;
    const defectivePacked = engine.defectivePacked;
    const scrapped = engine.scrappedAtAssembly;

    const brokenStages: string[] = [];
    if (pressOut === 0) brokenStages.push('PRODUÇÃO (Prensa não produziu nenhuma peça)');
    if (pressOut > 0 && asmOut === 0) brokenStages.push('MONTAGEM (Prensa produziu mas Montagem não processou)');
    if (asmOut > 0 && goodPacked + defectivePacked === 0) brokenStages.push('EMBALAGEM (Montagem processou mas Embalagem não concluiu caixas)');

    const deliveredUnits = mgmt.contracts
      .filter((c) => c.kind === 'sale')
      .reduce((sum, c) => sum + c.deliveredUnits, 0);

    return {
      simulatedMinutes: Math.round(engine.clock.elapsedMin * 10) / 10,
      events: this.events,
      findings: this.findings,
      productionSummary: {
        goodPacked,
        defectivePacked,
        scrappedAtAssembly: scrapped,
        machineDowntimeMinutes: { ...this.machineDowntimeMinutes },
      },
      idleEmployeesMinutes: { ...this.employeeIdleDuration },
      materialBlocksMinutes: this.materialBlocksMinutes,
      qaSummary: {
        totalInspections: mgmt.qaInspections.length,
        defectsFound: mgmt.qaInspections.filter((q) => q.outcome !== 'conforming').length,
        quarantined: mgmt.qaInspections.reduce((s, q) => s + q.quarantinedCount, 0),
        rework: mgmt.qaInspections.reduce((s, q) => s + q.reworkCount, 0),
      },
      maintenanceSummary: {
        ticketsOpened: mgmt.maintenanceTickets.length,
        ticketsCompleted: mgmt.maintenanceTickets.filter((t) => t.stage === 'released').length,
        reworks: mgmt.maintenanceTickets.filter((t) => t.isRework).length,
      },
      supervisionSummary: {
        patrolsOrInterventions: this.events.filter((e) => e.category === 'supervision').length,
        escalations: mgmt.supervisorAlertFlags.length,
      },
      logisticsSummary: {
        tasksCreated: mgmt.logisticsTasks.length,
        tasksCompleted: mgmt.logisticsTasks.filter((t) => t.status === 'completed').length,
        forkliftUsed: this.forkliftUsed,
        manualUsed: this.manualUsed,
      },
      contractsSummary: {
        activeAtEnd: mgmt.contracts.filter((c) => c.status === 'active').length,
        completed: mgmt.contracts.filter((c) => c.status === 'completed').length,
        failed: mgmt.contracts.filter((c) => c.status === 'failed').length,
      },
      physicalFlow: {
        supplierPurchasesOrdered: mgmt.warehouse.inboundOrders.length,
        receivingCompleted: this.receivingCompleted,
        warehouseRawAvailableEnd: mgmt.warehouse.items.raw_material?.available ?? 0,
        pressProduced: pressOut,
        assemblyProcessed: asmOut,
        assemblyScrapped: scrapped,
        qaInspectionsCompleted: mgmt.qaInspections.length,
        qaQuarantinedTotal: mgmt.qaInspections.reduce((s, q) => s + q.quarantinedCount, 0),
        packagingGoodPacked: goodPacked,
        packagingDefectivePacked: defectivePacked,
        dispatchShippedUnits: mgmt.logisticsTasks
          .filter((t) => t.status === 'completed' && t.destination === 'expedition')
          .reduce((s, t) => s + t.quantity, 0),
        clientDeliveredUnits: deliveredUnits,
        brokenStages,
      },
    };
  }
}

export function runLiveShiftValidation(
  configureEngine?: (engine: SimulationEngine) => void,
  durationMin = 480
): { engine: SimulationEngine; report: LiveShiftReport } {
  const engine = new SimulationEngine();
  if (configureEngine) configureEngine(engine);

  const observer = new LiveShiftObserver();
  observer.init(engine);

  const stepSec = 0.05;
  const totalSteps = Math.ceil(durationMin / stepSec);
  let sampleAccum = 0;

  engine.setSpeed(1);
  for (let i = 0; i < totalSteps; i++) {
    if (engine.clock.isFinished) break;
    engine.step(stepSec);
    sampleAccum += stepSec;
    if (sampleAccum >= 1) {
      observer.sample(engine, sampleAccum);
      sampleAccum = 0;
    }
  }
  observer.sample(engine, sampleAccum);

  return { engine, report: observer.buildReport(engine) };
}

export function formatLiveShiftReport(report: LiveShiftReport): string {
  const crit = report.findings.filter((f) => f.severity === 'CRÍTICO');
  const imp = report.findings.filter((f) => f.severity === 'IMPORTANTE');
  const obs = report.findings.filter((f) => f.severity === 'OBSERVAÇÃO');

  const lines = [
    `=== RELATÓRIO TURNO VIVO (${report.simulatedMinutes} min) ===`,
    `Eventos registrados: ${report.events.length}`,
    `Produção: boas=${report.productionSummary.goodPacked} | defeituosas=${report.productionSummary.defectivePacked} | refugo=${report.productionSummary.scrappedAtAssembly}`,
    `Paradas (min): P-01=${Math.round(report.productionSummary.machineDowntimeMinutes.press)}, M-02=${Math.round(report.productionSummary.machineDowntimeMinutes.assembly)}, E-03=${Math.round(report.productionSummary.machineDowntimeMinutes.packaging)}`,
    `Logística: tarefas=${report.logisticsSummary.tasksCreated} (concluídas=${report.logisticsSummary.tasksCompleted}, empilhadeira=${report.logisticsSummary.forkliftUsed}, manual=${report.logisticsSummary.manualUsed})`,
    `QA: inspeções=${report.qaSummary.totalInspections}, defeitos=${report.qaSummary.defectsFound}, quarentena=${report.qaSummary.quarantined}`,
    `Manutenção: chamados=${report.maintenanceSummary.ticketsOpened}, concluídos=${report.maintenanceSummary.ticketsCompleted}, retrabalhos=${report.maintenanceSummary.reworks}`,
    `Contratos: ativos=${report.contractsSummary.activeAtEnd}, concluídos=${report.contractsSummary.completed}, perdidos=${report.contractsSummary.failed}`,
    `Fluxo físico: compras=${report.physicalFlow.supplierPurchasesOrdered} -> recebidas=${report.physicalFlow.receivingCompleted} -> P-01=${report.physicalFlow.pressProduced} -> M-02=${report.physicalFlow.assemblyProcessed} -> E-03=${report.physicalFlow.packagingGoodPacked} -> entregas=${report.physicalFlow.clientDeliveredUnits}`,
    `CRÍTICO (${crit.length}): ${crit.map((f) => `${f.title} [${f.causalChain}]`).join(' | ') || 'nenhum'}`,
    `IMPORTANTE (${imp.length}): ${imp.map((f) => `${f.title} [${f.causalChain}]`).join(' | ') || 'nenhum'}`,
    `OBSERVAÇÃO (${obs.length}): ${obs.map((f) => `${f.title} [${f.causalChain}]`).join(' | ') || 'nenhum'}`,
  ];
  return lines.join('\n');
}
