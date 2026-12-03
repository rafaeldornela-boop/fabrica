import { canPromoteEmployee, isEmployeeAvailableForDuty } from './employeeEngine';
import {
  dispatchVehicle,
  TRAINING_COURSES,
} from './factoryManagement';
import { getSparePartDefinition } from './maintenanceSystem';
import { resolveQAInspectionByPlayer } from './qualitySystem';
import {
  canSpendRoutineBudget,
  ensureStrategicState,
  evaluateManagerProposal,
  getEffectiveCashReserve,
  hasDirective,
  pickResearchProjectByDirectives,
  pickTrainingCourseForEmployee,
  recordRoutineSpend,
} from './strategicDirectives';
import { getSupervisorStyle } from './supervisorSystem';
import {
  AutoHandledSummary,
  FactoryIssues,
  MachineId,
  MachineState,
  MaintenanceFallback,
  MaintenanceProvider,
  ManagementState,
  ResearchProjectId,
  SparePartId,
  TimelineEvent,
  TrainingCourseId,
  WarehouseItemId,
} from './types';
import {
  ensureWarehouseState,
  getWarehouseItemDef,
  resolveWarehouseAlert,
} from './warehouseSystem';


export function ensureAutoHandledSummary(state: ManagementState): AutoHandledSummary {
  if (!state.autoHandledSummary) {
    state.autoHandledSummary = {
      routineRestocks: 0,
      autoAssignments: 0,
      commissioningGuides: 0,
      facilityRepairs: 0,
      qaResolutions: 0,
      warehouseCleanups: 0,
      employeeMediations: 0,
      autoTrainings: 0,
      autoResearchStarts: 0,
      autoBreaks: 0,
      autoContracts: 0,
      autoMaintenanceScheduled: 0,
      proposalsGenerated: 0,
    };
  }
  return state.autoHandledSummary;
}

export interface AutonomousHierarchyContext {
  management: ManagementState;
  machines: Record<MachineId, MachineState>;
  factoryIssues: FactoryIssues;
  elapsedMin: number;
  absNow: number;
  assignEmployeeToMachine: (employeeId: string, machineId: MachineId | null) => boolean;
  guideCommissioning: (machineId: MachineId) => boolean;
  buySparePart: (partId: SparePartId) => boolean;
  buyWarehouseSupply: (itemId: WarehouseItemId, packCount?: number) => boolean;
  resolveFacilityIssue: (facilityId: string) => boolean;
  chargeQualityCost: (description: string, amount: number) => void;
  startTraining?: (employeeId: string, courseId: TrainingCourseId) => boolean;
  startResearch?: (project: ResearchProjectId) => boolean;
  grantEmployeeBreak?: (employeeId: string) => boolean;
  grantEmployeeDayOff?: (employeeId: string) => boolean;
  signContract?: (offerId: string) => boolean;
  promoteEmployee?: (employeeId: string) => boolean;
  scheduleNightMaintenance?: (
    machineId: MachineId,
    provider: MaintenanceProvider,
    fallback: MaintenanceFallback
  ) => boolean;
  emit: (event: Omit<TimelineEvent, 'id'>) => void;
}

export interface PlayerAttentionItem {
  id: string;
  severity: 'attention' | 'urgent';
  category: 'machine' | 'maintenance' | 'people' | 'warehouse' | 'quality' | 'contract' | 'facility';
  title: string;
  description: string;
  recommendedAction: string;
  targetEntity:
    | { kind: 'machine'; machineId: MachineId }
    | { kind: 'employee'; employeeId: string }
    | { kind: 'raw_stock' }
    | { kind: 'dispatch_stock' }
    | { kind: 'facility'; facilityId: string };
  managementTab?: 'structure' | 'contracts' | 'people' | 'maintenance';
}

function getActiveDutyRole(
  management: ManagementState,
  role: ManagementState['employees'][number]['role'],
  absNow: number
) {
  const trainingIds = new Set(management.trainingAssignments.map((t) => t.employeeId));
  return management.employees.filter(
    (e) =>
      e.active &&
      e.shift === management.activeShift &&
      e.role === role &&
      isEmployeeAvailableForDuty(e) &&
      !trainingIds.has(e.id) &&
      e.refusingUntilMin <= absNow &&
      (e.breakBehavior ?? 'working') === 'working'
  );
}

function hasPendingInboundForItem(management: ManagementState, itemId: WarehouseItemId): boolean {
  const wh = ensureWarehouseState(management);
  return wh.inboundOrders.some(
    (o) =>
      o.itemId === itemId &&
      (o.status === 'in_transit' ||
        o.status === 'arrived_dock' ||
        o.status === 'checking' ||
        o.status === 'awaiting_putaway')
  );
}

/**
 * Hierarquia operacional autônoma orientada por diretrizes estratégicas:
 * - Operadores, Almoxarife, Mecânico, QA, RH, Supervisores, P&D, Comercial e Gerente
 *   absorvem rotinas conforme as prioridades definidas pela diretoria.
 * - Competências e personalidades dos gestores produzem acertos, atrasos e erros emergentes.
 * - Decisões que excedem a autonomia rotineira geram propostas formais para autorização do diretor.
 */
export function stepAutonomousHierarchy(ctx: AutonomousHierarchyContext): void {
  const { management, machines, elapsedMin, absNow } = ctx;
  ensureStrategicState(management);
  const summary = ensureAutoHandledSummary(management);
  const wh = ensureWarehouseState(management);
  const effectiveReserve = getEffectiveCashReserve(management);

  const supervisors = getActiveDutyRole(management, 'supervisor', absNow);
  const managers = getActiveDutyRole(management, 'manager', absNow);
  const storekeepers = getActiveDutyRole(management, 'storekeeper', absNow);
  const mechanics = getActiveDutyRole(management, 'mechanic', absNow);
  const cleaners = getActiveDutyRole(management, 'cleaner', absNow);
  const hrStaff = getActiveDutyRole(management, 'hr', absNow);
  const trainers = getActiveDutyRole(management, 'trainer', absNow);
  const salesStaff = getActiveDutyRole(management, 'sales', absNow);
  const researchers = getActiveDutyRole(management, 'researcher', absNow);
  const engineers = getActiveDutyRole(management, 'engineer', absNow);

  const hasFloorLead = supervisors.length > 0 || managers.length > 0;
  const hasResponsibleBuyer =
    storekeepers.length > 0 || supervisors.length > 0 || managers.length > 0;

  const isQualityFocus = hasDirective(management, 'quality');
  const isProductionFocus = hasDirective(management, 'production');
  const isCostFocus = hasDirective(management, 'cost');
  const isDeliveryFocus = hasDirective(management, 'delivery');
  const isTrainingFocus = hasDirective(management, 'training');
  const isSafetyFocus = hasDirective(management, 'safety');
  const isWasteFocus = hasDirective(management, 'waste');
  const isInnovationFocus = hasDirective(management, 'innovation');

  // 1. Supervisor / Gerente cobre posto sem operador automaticamente se houver operador ocioso
  if (hasFloorLead) {
    const stations: MachineId[] = ['press', 'assembly', 'packaging'];
    for (const mId of stations) {
      const assigned = management.employees.find(
        (e) =>
          e.active &&
          e.shift === management.activeShift &&
          e.assignedMachineId === mId &&
          isEmployeeAvailableForDuty(e)
      );
      if (assigned) continue;

      const freeOp = management.employees.find(
        (e) =>
          e.active &&
          e.shift === management.activeShift &&
          e.role === 'operator' &&
          e.assignedMachineId === null &&
          !e.activeLogisticsTaskId &&
          isEmployeeAvailableForDuty(e) &&
          (e.breakBehavior ?? 'working') === 'working'
      );
      if (freeOp && ctx.assignEmployeeToMachine(freeOp.id, mId)) {
        summary.autoAssignments += 1;
      }
    }
  }

  // 2. Supervisor / Mecânico / Gerente orienta comissionamento travado sem exigir clique do jogador
  if (hasFloorLead || mechanics.length > 0) {
    for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
      const m = machines[mId];
      if (!m.commissioningStalled) continue;
      const confidentSup = supervisors.some(
        (s) => getSupervisorStyle(s.personality) !== 'insecure_hesitant'
      );
      if (confidentSup || managers.length > 0 || mechanics.length > 0) {
        if (ctx.guideCommissioning(mId)) {
          summary.commissioningGuides += 1;
        }
      }
    }
  }

  // 3. Almoxarife / Supervisor / Gerente repõe peças em espera e insumos críticos conforme diretrizes e caixa
  if (hasResponsibleBuyer) {
    for (const ticket of management.maintenanceTickets) {
      if (ticket.stage !== 'awaiting_parts') continue;
      for (const reqPart of ticket.requiredParts) {
        const currentQty = management.spareParts[reqPart.partId] ?? 0;
        if (currentQty >= reqPart.qty) continue;
        if (hasPendingInboundForItem(management, reqPart.partId)) continue;
        const partDef = getSparePartDefinition(reqPart.partId);
        const packCost = partDef.unitCost * partDef.packQty;
        if (management.cash >= packCost + effectiveReserve) {
          if (ctx.buySparePart(reqPart.partId)) {
            summary.routineRestocks += 1;
          }
        }
      }
    }

    const criticalSupplies: WarehouseItemId[] = ['raw_material', 'packaging_box', 'tape_roll'];
    // Comprador com baixa organização sob diretriz de custo tende a atrasar reposição ao limite
    const weakBuyer =
      isCostFocus &&
      storekeepers.length > 0 &&
      storekeepers.every((s) => (s.competencies?.organization ?? 60) < 48);

    for (const itemId of criticalSupplies) {
      const whItem = wh.items[itemId];
      if (!whItem) continue;
      let lowTrigger =
        itemId === 'raw_material'
          ? Math.min(whItem.criticalThreshold, 18)
          : whItem.criticalThreshold;
      if (isProductionFocus || isDeliveryFocus) {
        lowTrigger = Math.round(lowTrigger * 1.2);
      } else if (weakBuyer || isWasteFocus) {
        lowTrigger = Math.max(4, Math.round(lowTrigger * 0.78));
      }
      if (whItem.available > lowTrigger) continue;
      if (hasPendingInboundForItem(management, itemId)) continue;
      const def = getWarehouseItemDef(itemId);
      const packCost = def.unitCost * def.packQty;
      if (management.cash >= packCost + effectiveReserve) {
        if (ctx.buyWarehouseSupply(itemId, 1)) {
          summary.routineRestocks += 1;
        }
      }
    }
  }

  // 4. Almoxarife / Supervisor concilia rotinas internas do almoxarifado após janela operacional
  if (hasResponsibleBuyer) {
    const retryWaitMin = isWasteFocus ? 0.5 : 2;
    if (hasFloorLead || storekeepers.length > 1) {
      for (const req of wh.requests) {
        if (req.status === 'error_wrong_part' && elapsedMin - req.createdAtMin >= retryWaitMin) {
          req.status = 'queued';
          req.needsRetryAfterError = true;
          req.priority = 1;
          req.supervisorPrioritized = true;
          summary.warehouseCleanups += 1;
        }
      }
    }

    const alertWindowMin = isWasteFocus ? 10 : 20;
    for (const alert of wh.alerts) {
      if (alert.resolved) continue;
      if (elapsedMin - alert.timeMin < alertWindowMin) continue;
      if (alert.kind === 'divergence' || alert.kind === 'misplaced' || alert.kind === 'queue') {
        if (resolveWarehouseAlert(management, alert.id, 'reconcile_ledger', elapsedMin)) {
          summary.warehouseCleanups += 1;
        }
      } else if (alert.kind === 'damaged_inbound') {
        if (resolveWarehouseAlert(management, alert.id, 'quarantine_damaged', elapsedMin)) {
          summary.warehouseCleanups += 1;
        }
      }
    }
  }

  // 5. Limpeza / Mecânico / Supervisão resolve pequenos reparos prediais se houver reserva em caixa
  if (cleaners.length > 0 || mechanics.length > 0 || hasFloorLead) {
    const maxAutoRepair = isSafetyFocus ? 420 : isCostFocus ? 260 : 320;
    for (const fac of management.facilities) {
      if (!fac.issue || fac.repairRemainingMin > 0) continue;
      const repairCost = 180 + Math.round(fac.issueSeverity * 120);
      if (repairCost <= maxAutoRepair && management.cash >= repairCost + effectiveReserve) {
        if (ctx.resolveFacilityIssue(fac.id)) {
          summary.facilityRepairs += 1;
        }
      }
    }
  }

  // 6. QA + Supervisor / Gerente decide desvios rotineiros de qualidade conforme diretrizes e perfil da liderança
  if (hasFloorLead) {
    const leadQualitySkill = Math.max(
      ...supervisors.concat(managers).map((l) => l.competencies?.quality ?? l.skill ?? 55),
      45
    );
    const harshProductionOnly =
      isProductionFocus &&
      !isQualityFocus &&
      !isWasteFocus &&
      leadQualitySkill < 52;

    for (const rec of management.qaInspections) {
      if (rec.status !== 'open') continue;
      if (absNow - rec.timeMin < 4) continue;
      if (rec.outcome === 'recurring_issue') continue;

      const priorIssuesOnArea = management.qaInspections.filter(
        (prev) =>
          prev.id !== rec.id &&
          prev.area === rec.area &&
          prev.outcome !== 'conforming' &&
          prev.timeMin < rec.timeMin &&
          rec.timeMin - prev.timeMin <= 180
      ).length;

      if (priorIssuesOnArea >= 1 && rec.outcome === 'evident_defect') continue;
      if (priorIssuesOnArea >= 2) continue;

      let chosenAction: 'release' | 'rework' | 'scrap' | 'resample' | null = null;
      if (rec.outcome === 'conforming') {
        chosenAction = 'release';
      } else if (
        harshProductionOnly &&
        (rec.outcome === 'quality_variation' || rec.outcome === 'subtle_defect')
      ) {
        // Decisão apressada de gestor focado só em volume: libera desvio menor para não travar linha
        chosenAction = 'release';
      } else if (isQualityFocus || isWasteFocus) {
        if (management.cash >= 120 + Math.max(300, effectiveReserve - 300)) {
          chosenAction = 'rework';
        } else {
          chosenAction = 'resample';
        }
      } else if (isCostFocus) {
        if (management.finishedGoods > 0 || management.qaMetrics.quarantinedBoxes > 0) {
          chosenAction = 'scrap';
        } else if (management.cash >= 120 + effectiveReserve) {
          chosenAction = 'rework';
        }
      } else if (management.cash >= 120 + effectiveReserve) {
        chosenAction = 'rework';
      } else if (management.finishedGoods > 0 || management.qaMetrics.quarantinedBoxes > 0) {
        chosenAction = 'scrap';
      }

      if (
        chosenAction &&
        resolveQAInspectionByPlayer(management, rec.id, chosenAction, {
          elapsedMin,
          absNow,
          chargeQualityCost: ctx.chargeQualityCost,
          emit: ctx.emit,
        })
      ) {
        summary.qaResolutions += 1;
      }
    }
  }

  // 7. RH / Supervisor media ocorrências rotineiras não urgentes após tempo de maturação
  if (
    hrStaff.length > 0 ||
    supervisors.some((s) => getSupervisorStyle(s.personality) !== 'insecure_hesitant') ||
    managers.length > 0
  ) {
    for (const adv of management.supervisorAdvisories) {
      if (adv.status !== 'open') continue;
      if (!adv.canDelegateToSupervisor) continue;
      if (adv.severity === 'urgent') continue;
      if (elapsedMin - adv.timeMin < 14) continue;
      if (adv.category === 'people') {
        adv.status = 'delegated';
        adv.playerOutcomeNote = 'Tratado rotineiramente pela liderança e RH do turno.';
        summary.employeeMediations += 1;
      }
    }
  }

  // 8. Gestão autônoma de pausas preventivas e folgas por esgotamento (RH / Supervisão / Gerência)
  if ((hasFloorLead || hrStaff.length > 0) && ctx.grantEmployeeBreak) {
    // Supervisor explosivo/rígido sob diretriz de produção ignora fadiga preventiva (conflito emergente)
    const ignoresFatigue =
      isProductionFocus &&
      !isSafetyFocus &&
      hrStaff.length === 0 &&
      supervisors.length > 0 &&
      supervisors.every((s) => s.personality === 'explosive' || s.personality === 'grumpy');

    if (!ignoresFatigue) {
      const fatigueThreshold = isSafetyFocus ? 70 : isProductionFocus ? 88 : 80;
      const exhausted = management.employees.find(
        (e) =>
          e.active &&
          e.shift === management.activeShift &&
          isEmployeeAvailableForDuty(e) &&
          (e.breakBehavior ?? 'working') === 'working' &&
          !e.activeLogisticsTaskId &&
          !e.activeTicketId &&
          e.restBreakUntilMin <= absNow &&
          ((e.condition?.sleep ?? 0) >= fatigueThreshold ||
            (e.condition?.stress ?? 0) >= fatigueThreshold)
      );
      if (exhausted) {
        if (
          exhausted.pendingRequest === 'day_off' &&
          (isSafetyFocus || hrStaff.length > 0) &&
          ctx.grantEmployeeDayOff &&
          ((exhausted.condition?.sleep ?? 0) >= 82 || (exhausted.condition?.stress ?? 0) >= 84)
        ) {
          if (ctx.grantEmployeeDayOff(exhausted.id)) {
            summary.autoBreaks = (summary.autoBreaks ?? 0) + 1;
          }
        } else if (ctx.grantEmployeeBreak(exhausted.id)) {
          summary.autoBreaks = (summary.autoBreaks ?? 0) + 1;
        }
      }
    }
  }

  // 9. RH / Instrutor / Gerência agenda treinamentos rotineiros dentro do orçamento e vagas
  const hasTrainingOwner =
    hrStaff.length > 0 || trainers.length > 0 || managers.length > 0 || (isTrainingFocus && hasFloorLead);
  if (hasTrainingOwner && ctx.startTraining && elapsedMin >= 15) {
    const hasCenter = management.facilities.some(
      (f) =>
        f.type === 'training_center' &&
        f.constructionRemainingMin <= 0 &&
        !f.issue &&
        f.repairRemainingMin <= 0
    );
    const maxSlots = hasCenter ? 3 : 1;
    const activeTrainingIds = new Set(management.trainingAssignments.map((t) => t.employeeId));
    const operatorsInTraining = management.trainingAssignments.filter((t) => {
      const e = management.employees.find((emp) => emp.id === t.employeeId);
      return e?.role === 'operator';
    }).length;

    if (
      management.trainingAssignments.length < maxSlots &&
      (!isCostFocus || isTrainingFocus)
    ) {
      // Escolhe funcionário do turno ativo que se beneficia de capacitação sem esvaziar toda a linha
      const candidates = management.employees
        .filter(
          (e) =>
            e.active &&
            e.shift === management.activeShift &&
            isEmployeeAvailableForDuty(e) &&
            !activeTrainingIds.has(e.id) &&
            (e.breakBehavior ?? 'working') === 'working' &&
            !e.activeTicketId &&
            !e.activeLogisticsTaskId &&
            (e.role !== 'operator' || operatorsInTraining === 0 || hasCenter)
        )
        .sort((a, b) => (a.skill ?? 50) - (b.skill ?? 50));

      for (const emp of candidates) {
        const courseId = pickTrainingCourseForEmployee(management, emp);
        if (!courseId) continue;
        const courseDef = TRAINING_COURSES.find((c) => c.id === courseId);
        if (!courseDef) continue;
        const cost = Math.ceil(courseDef.cost * (hasCenter ? 1 : 1.25));
        if (!canSpendRoutineBudget(management, cost)) continue;
        if (ctx.startTraining(emp.id, courseId)) {
          recordRoutineSpend(management, cost);
          summary.autoTrainings = (summary.autoTrainings ?? 0) + 1;
          break;
        }
      }
    }

    // Promoção rotineira pelo RH quando diretriz de capacitação está ativa e colaborador está maduro
    if (isTrainingFocus && hrStaff.length > 0 && ctx.promoteEmployee && management.promotionsToday < 1) {
      const promotable = management.employees.find(
        (e) =>
          e.active &&
          e.role !== 'manager' &&
          e.role !== 'supervisor' &&
          canPromoteEmployee(e) &&
          canSpendRoutineBudget(management, Math.ceil(e.salaryPerShift * 0.1))
      );
      if (promotable && ctx.promoteEmployee(promotable.id)) {
        recordRoutineSpend(management, Math.ceil(promotable.salaryPerShift * 0.05));
      }
    }
  }

  // 10. P&D inicia pesquisas operacionais gratuitas automaticamente conforme diretrizes
  if (
    ctx.startResearch &&
    !management.activeResearch &&
    (researchers.length > 0 || engineers.length > 0 || managers.length > 0 || isInnovationFocus)
  ) {
    const hasResearch = management.facilities.some(
      (f) => f.type === 'research_office' && f.constructionRemainingMin <= 0 && !f.issue
    );
    const hasRd = management.facilities.some(
      (f) => f.type === 'rd_lab' && f.constructionRemainingMin <= 0 && !f.issue
    );
    if (hasResearch && hasRd) {
      const nextProject = pickResearchProjectByDirectives(management);
      if (nextProject && ctx.startResearch(nextProject)) {
        summary.autoResearchStarts = (summary.autoResearchStarts ?? 0) + 1;
      }
    }
  }

  // 11. Manutenção preventiva noturna agendada automaticamente sob diretriz de segurança ou qualidade
  if (
    (isSafetyFocus || isQualityFocus) &&
    (mechanics.length > 0 || managers.length > 0) &&
    ctx.scheduleNightMaintenance
  ) {
    const wearLimit = isSafetyFocus ? 64 : 72;
    for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
      const m = machines[mId];
      if (m.wear < wearLimit) continue;
      if (management.pendingNightMaintenance.some((j) => j.machineId === mId)) continue;
      if (management.cash < 260 + effectiveReserve) continue;
      if (ctx.scheduleNightMaintenance(mId, 'internal', 'stop')) {
        summary.autoMaintenanceScheduled = (summary.autoMaintenanceScheduled ?? 0) + 1;
        break;
      }
    }
  }

  // 12. Comercial / Gerência assina contratos rotineiros pequenos/médios e alinha rota de entrega
  if ((salesStaff.length > 0 || managers.length > 0) && ctx.signContract) {
    const activeSaleContracts = management.contracts.filter(
      (c) => c.status === 'active' && c.kind === 'sale'
    );
    if (activeSaleContracts.length < 2 && elapsedMin >= 10) {
      const routineSaleOffer = management.offers.find(
        (o) =>
          o.kind === 'sale' &&
          o.units < 26 &&
          o.units * o.unitPrice < 2600 &&
          o.productId === management.currentProduct
      );
      if (routineSaleOffer && ctx.signContract(routineSaleOffer.id)) {
        if (!management.route.includes(routineSaleOffer.routeStop)) {
          management.route.push(routineSaleOffer.routeStop);
        }
        summary.autoContracts = (summary.autoContracts ?? 0) + 1;
      }
    }

    // Garante que paradas de clientes de contratos ativos estejam incluídas na rota sob diretriz de entregas
    if (isDeliveryFocus || salesStaff.length > 0) {
      for (const c of management.contracts) {
        if (c.status === 'active' && c.kind === 'sale' && !management.route.includes(c.routeStop)) {
          management.route.push(c.routeStop);
        }
      }
    }
  }

  // 13. Expedição e despacho automático conforme diretriz de entregas
  if (
    (hasFloorLead || salesStaff.length > 0) &&
    management.vehicleAvailable &&
    !management.trip.active &&
    management.route.length > 0 &&
    management.cash >= effectiveReserve + 180
  ) {
    const dispatchBatchMin = isDeliveryFocus ? 4 : isCostFocus ? 14 : 10;
    const readySaleContract = management.contracts.find(
      (c) =>
        c.status === 'active' &&
        c.kind === 'sale' &&
        management.route.includes(c.routeStop) &&
        management.logisticsZones.expeditionBoxes >=
          Math.min(dispatchBatchMin, Math.max(1, c.units - c.deliveredUnits))
    );
    if (readySaleContract) {
      dispatchVehicle(management);
    }
  }

  // 14. Avaliação de propostas estratégicas que exigem autorização da diretoria
  const newProposal = evaluateManagerProposal(management, machines, elapsedMin, absNow);
  if (newProposal) {
    management.proposals!.push(newProposal);
    management.lastProposalAtMin = absNow;
    summary.proposalsGenerated = (summary.proposalsGenerated ?? 0) + 1;
    ctx.emit({
      timeMin: elapsedMin,
      category: 'management',
      title: `Proposta da equipe: ${newProposal.title}`,
      description: `${newProposal.proposerName} (${newProposal.proposerRole}) submeteu uma decisão para autorização da diretoria.`,
    });
  }
}

/**
 * Retorna exclusivamente decisões críticas, bloqueios sem verba/cargo ou anomalias recorrentes
 * que realmente merecem a atenção do jogador. Quando a equipe resolve tudo sozinha, retorna [].
 */
export function getPlayerAttentionItems(
  management: ManagementState,
  machines: Record<MachineId, MachineState>,
  elapsedMin: number
): PlayerAttentionItem[] {
  const items: PlayerAttentionItem[] = [];
  const absNow = management.totalElapsedMin + elapsedMin;
  const wh = management.warehouse;
  const hasBuyer = management.employees.some(
    (e) =>
      e.active &&
      e.shift === management.activeShift &&
      (e.role === 'storekeeper' || e.role === 'supervisor' || e.role === 'manager') &&
      isEmployeeAvailableForDuty(e)
  );
  const hasFloorLead = management.employees.some(
    (e) =>
      e.active &&
      e.shift === management.activeShift &&
      (e.role === 'supervisor' || e.role === 'manager') &&
      isEmployeeAvailableForDuty(e)
  );
  const hasMech = management.employees.some(
    (e) =>
      e.active &&
      e.shift === management.activeShift &&
      e.role === 'mechanic' &&
      isEmployeeAvailableForDuty(e)
  );

  // 1. Chamados de manutenção realmente bloqueados para decisão estratégica (ferramenta/terceirização ou falta de caixa/comprador)
  for (const ticket of management.maintenanceTickets) {
    if (ticket.stage === 'awaiting_qualification') {
      items.push({
        id: `maint-qual-${ticket.id}`,
        severity: 'urgent',
        category: 'maintenance',
        title: `${ticket.targetCode} aguarda recurso técnico`,
        description:
          ticket.visibleAction ||
          'Equipamento exige ferramenta especial, qualificação ou atendimento externo.',
        recommendedAction: 'Comprar ferramenta ou autorizar serviço terceirizado.',
        targetEntity: ticket.machineId
          ? { kind: 'machine', machineId: ticket.machineId }
          : { kind: 'raw_stock' },
        managementTab: 'maintenance',
      });
    } else if (ticket.stage === 'awaiting_parts') {
      const missingCost = ticket.requiredParts.reduce((acc, rp) => {
        if ((management.spareParts[rp.partId] ?? 0) >= rp.qty) return acc;
        const def = getSparePartDefinition(rp.partId);
        return acc + def.unitCost * def.packQty;
      }, 0);
      const pendingOrder = ticket.requiredParts.some((rp) =>
        wh?.inboundOrders.some(
          (o) =>
            o.itemId === rp.partId &&
            (o.status === 'in_transit' ||
              o.status === 'arrived_dock' ||
              o.status === 'checking' ||
              o.status === 'awaiting_putaway')
        )
      );
      if (
        !pendingOrder &&
        (!hasBuyer || management.cash < missingCost + getEffectiveCashReserve(management))
      ) {
        items.push({
          id: `maint-parts-${ticket.id}`,
          severity: 'urgent',
          category: 'maintenance',
          title: `${ticket.targetCode} parada por falta de peça`,
          description: !hasBuyer
            ? 'Sem almoxarife/supervisão no turno para repor automaticamente.'
            : 'Reserva de caixa insuficiente para compra automática da peça.',
          recommendedAction: 'Autorizar compra de peça ou medida provisória.',
          targetEntity: ticket.machineId
            ? { kind: 'machine', machineId: ticket.machineId }
            : { kind: 'raw_stock' },
          managementTab: 'maintenance',
        });
      }
    }
  }

  // 2. Máquinas paradas por falta de material ou comissionamento travado sem responsável no turno
  for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
    const m = machines[mId];
    if (m.status === 'NO_MATERIAL') {
      const lowCashOrNoBuyer = !hasBuyer || management.cash < 500;
      if (lowCashOrNoBuyer) {
        items.push({
          id: `nomat-${mId}`,
          severity: 'urgent',
          category: 'machine',
          title: `${m.code} parada sem insumo`,
          description: !hasBuyer
            ? 'Linha sem reposição automática neste turno.'
            : 'Caixa baixo impediu compra automática de reposição.',
          recommendedAction: 'Verificar estoque ou reforçar fluxo de caixa.',
          targetEntity: { kind: 'machine', machineId: mId },
          managementTab: 'contracts',
        });
      }
    }
    if (m.commissioningStalled && !hasFloorLead && !hasMech) {
      items.push({
        id: `comm-${mId}`,
        severity: 'attention',
        category: 'machine',
        title: `${m.code} com comissionamento travado`,
        description: m.commissioningStallReason ?? 'Operador aguarda orientação técnica.',
        recommendedAction: 'Orientar equipe na máquina.',
        targetEntity: { kind: 'machine', machineId: mId },
      });
    }
  }

  const lineLabel = (mId: MachineId) =>
    mId === 'press'
      ? `Linha 1 (${machines.press.code})`
      : mId === 'assembly'
        ? `Linha 2 (${machines.assembly.code})`
        : `Linha 3 (${machines.packaging.code})`;

  const handledByGroupedMachine = new Set<MachineId>();

  // 3. Ocorrências recorrentes ou agrupadas por linha/máquina (evita interromper por cada pequeno evento)
  for (const mId of ['press', 'assembly', 'packaging'] as MachineId[]) {
    const machine = machines[mId];
    const openAdvisories = (management.supervisorAdvisories ?? []).filter(
      (adv) => adv.status === 'open' && adv.targetMachineId === mId
    );
    const openQA = (management.qaInspections ?? []).filter(
      (rec) => (rec.status === 'open' || rec.status === 'awaiting_supervisor') && rec.area === mId
    );
    const activeTicket = management.maintenanceTickets.find(
      (t) => t.machineId === mId && t.stage !== 'released' && t.stage !== 'aborted_false_alarm'
    );
    const recentLogsCount = management.maintenanceLogs.filter(
      (l) => l.machineId === mId && absNow - l.completedAtMin <= 180
    ).length;

    const hasRelapseAdv = openAdvisories.some(
      (a) => a.severity === 'urgent' || /voltou|reincid|recorrente/i.test(a.message)
    );
    const hasCriticalQAOnLine = openQA.some(
      (rec) =>
        rec.outcome === 'recurring_issue' ||
        (rec.outcome === 'evident_defect' && (!hasFloorLead || absNow - rec.timeMin >= 8))
    );

    const alreadyBlockedAbove = items.some(
      (i) => i.targetEntity.kind === 'machine' && i.targetEntity.machineId === mId
    );
    if (alreadyBlockedAbove) {
      handledByGroupedMachine.add(mId);
      continue;
    }

    // Só agrupa como ocorrência relevante se houver reincidência, impacto múltiplo ou bloqueio real
    const combinedSignals = openAdvisories.length + openQA.length + (recentLogsCount >= 2 ? 1 : 0);
    if (combinedSignals >= 2 || (hasRelapseAdv && (activeTicket || openQA.length > 0))) {
      handledByGroupedMachine.add(mId);
      const teamInvestigating =
        activeTicket && openQA.length > 0
          ? 'Manutenção e QA estão investigando.'
          : activeTicket || recentLogsCount >= 1
            ? 'Manutenção está investigando.'
            : 'Supervisão e QA estão acompanhando.';
      items.push({
        id: `line-group-${mId}`,
        severity: hasRelapseAdv || hasCriticalQAOnLine ? 'urgent' : 'attention',
        category: hasCriticalQAOnLine ? 'quality' : 'machine',
        title: `${lineLabel(mId)} apresenta falhas recorrentes`,
        description: `${machine.name} acumulou ${combinedSignals} apontamento(s) recentes. ${teamInvestigating}`,
        recommendedAction: 'Acompanhar diagnóstico na linha ou revisar manutenção/capacidade.',
        targetEntity: { kind: 'machine', machineId: mId },
      });
    }
  }

  // Avisos críticos individuais remanescentes do Supervisor que não foram agrupados por linha
  const nonMachineAdvisories = (management.supervisorAdvisories ?? []).filter(
    (adv) =>
      adv.status === 'open' &&
      (!adv.targetMachineId || !handledByGroupedMachine.has(adv.targetMachineId)) &&
      (adv.severity === 'urgent' || /voltou|reincid/i.test(adv.message)) &&
      !(
        adv.targetMachineId &&
        items.some((i) => i.targetEntity.kind === 'machine' && i.targetEntity.machineId === adv.targetMachineId)
      )
  );
  if (nonMachineAdvisories.length > 1) {
    const first = nonMachineAdvisories[0];
    items.push({
      id: 'adv-grouped',
      severity: 'urgent',
      category: first.category === 'quality' ? 'quality' : first.category === 'people' ? 'people' : 'machine',
      title: `Supervisão · ${nonMachineAdvisories.length} ocorrências agrupadas`,
      description: `${first.message} (+${nonMachineAdvisories.length - 1} apontamento(s) na ronda).`,
      recommendedAction: first.recommendedAction,
      targetEntity: first.targetMachineId
        ? { kind: 'machine', machineId: first.targetMachineId }
        : first.targetEmployeeId
          ? { kind: 'employee', employeeId: first.targetEmployeeId }
          : { kind: 'employee', employeeId: first.supervisorId },
    });
  } else if (nonMachineAdvisories.length === 1) {
    const adv = nonMachineAdvisories[0];
    const isRelapse = /voltou|reincid/i.test(adv.message);
    items.push({
      id: `adv-${adv.id}`,
      severity: 'urgent',
      category: adv.category === 'quality' ? 'quality' : adv.category === 'people' ? 'people' : 'machine',
      title: isRelapse ? 'Falha recorrente detectada' : `${adv.supervisorName}: decisão necessária`,
      description: adv.message,
      recommendedAction: adv.recommendedAction,
      targetEntity: adv.targetMachineId
        ? { kind: 'machine', machineId: adv.targetMachineId }
        : adv.targetEmployeeId
          ? { kind: 'employee', employeeId: adv.targetEmployeeId }
          : { kind: 'employee', employeeId: adv.supervisorId },
    });
  }

  // 4. Ocorrências graves ou recorrentes de QA ainda abertas (agrupadas quando múltiplas)
  const criticalQA = (management.qaInspections ?? []).filter((rec) => {
    if (rec.status !== 'open' && rec.status !== 'awaiting_supervisor') return false;
    if (
      (rec.area === 'press' || rec.area === 'assembly' || rec.area === 'packaging') &&
      handledByGroupedMachine.has(rec.area)
    ) {
      return false;
    }
    return (
      rec.outcome === 'recurring_issue' ||
      (rec.outcome === 'evident_defect' && (!hasFloorLead || absNow - rec.timeMin >= 8))
    );
  });
  if (criticalQA.length > 1) {
    const first = criticalQA[0];
    items.push({
      id: 'qa-grouped',
      severity: 'urgent',
      category: 'quality',
      title: `Qualidade · ${criticalQA.length} lotes em revisão`,
      description: `${first.areaLabel}: ${first.problemSummary} (+${criticalQA.length - 1} lote(s) em acompanhamento).`,
      recommendedAction: 'Definir retrabalho, descarte ou inspeção nas áreas afetadas.',
      targetEntity: { kind: 'employee', employeeId: first.inspectorId },
    });
  } else if (criticalQA.length === 1) {
    const rec = criticalQA[0];
    items.push({
      id: `qa-${rec.id}`,
      severity: 'urgent',
      category: 'quality',
      title: `Qualidade · ${rec.areaLabel}`,
      description: rec.problemSummary,
      recommendedAction: 'Definir retrabalho, descarte ou inspeção na causa.',
      targetEntity: { kind: 'employee', employeeId: rec.inspectorId },
    });
  }

  // 5. Decisões estratégicas de RH agrupadas quando houver múltiplas pendências
  const hrPendingItems: PlayerAttentionItem[] = [];
  for (const emp of management.employees) {
    if (!emp.active) continue;
    if (emp.pendingRequest === 'raise') {
      hrPendingItems.push({
        id: `hr-raise-${emp.id}`,
        severity: 'attention',
        category: 'people',
        title: `${emp.name} pediu reajuste`,
        description: 'Decisão salarial aguarda posição da gerência.',
        recommendedAction: 'Conversar ou decidir reajuste no cadastro.',
        targetEntity: { kind: 'employee', employeeId: emp.id },
        managementTab: 'people',
      });
    } else if ((emp.warnings?.length ?? 0) >= 2) {
      hrPendingItems.push({
        id: `hr-warn-${emp.id}`,
        severity: 'attention',
        category: 'people',
        title: `${emp.name} em reincidência`,
        description: `${emp.warnings.length} advertências registradas no histórico.`,
        recommendedAction: 'Avaliar conversa, realocação ou desligamento.',
        targetEntity: { kind: 'employee', employeeId: emp.id },
        managementTab: 'people',
      });
    }
  }
  if (hrPendingItems.length > 1) {
    const first = hrPendingItems[0];
    items.push({
      id: 'hr-people-grouped',
      severity: 'attention',
      category: 'people',
      title: `Equipe · ${hrPendingItems.length} pendências de RH`,
      description: `${first.title} e mais ${hrPendingItems.length - 1} solicitação(ões) ou advertência(s).`,
      recommendedAction: 'Revisar solicitações pendentes no cadastro da equipe.',
      targetEntity: first.targetEntity,
      managementTab: 'people',
    });
  } else if (hrPendingItems.length === 1) {
    items.push(hrPendingItems[0]);
  }

  // 6. Posto descoberto sem operador ocioso disponível
  const idleOperators = management.employees.filter(
    (e) =>
      e.active &&
      e.shift === management.activeShift &&
      e.role === 'operator' &&
      e.assignedMachineId === null &&
      isEmployeeAvailableForDuty(e)
  ).length;
  const uncoveredStations = (['press', 'assembly', 'packaging'] as MachineId[]).filter(
    (mId) =>
      !management.employees.some(
        (e) =>
          e.active &&
          e.shift === management.activeShift &&
          e.assignedMachineId === mId &&
          isEmployeeAvailableForDuty(e)
      )
  );
  if (uncoveredStations.length > 0 && idleOperators === 0) {
    const first = uncoveredStations[0];
    items.push({
      id: `staff-gap-${first}`,
      severity: 'urgent',
      category: 'people',
      title:
        uncoveredStations.length > 1
          ? `${uncoveredStations.length} postos sem operador`
          : `${machines[first].code} sem operador`,
      description:
        uncoveredStations.length > 1
          ? `${uncoveredStations.map((m) => machines[m].code).join(', ')} estão sem operador disponível no turno.`
          : 'Não há outro operador disponível no turno para assumir o posto.',
      recommendedAction: 'Contratar operador ou remanejar equipe.',
      targetEntity: { kind: 'machine', machineId: first },
      managementTab: 'people',
    });
  }

  // 7. Contratos próximos do prazo ou volume contratado acima da capacidade imediata (agrupados)
  const urgentContracts = management.contracts.filter((contract) => {
    if (contract.status !== 'active' || contract.kind !== 'sale') return false;
    const remaining = contract.units - contract.deliveredUnits;
    const availableProduct =
      management.finishedGoodsByProduct[contract.productId] ?? management.finishedGoods;
    return remaining > 0 && contract.deadlineMin - absNow <= 45 && availableProduct < remaining;
  });
  if (urgentContracts.length > 1) {
    const totalMissing = urgentContracts.reduce((s, c) => s + Math.max(0, c.units - c.deliveredUnits), 0);
    items.push({
      id: 'contract-grouped',
      severity: 'urgent',
      category: 'contract',
      title: `${urgentContracts.length} contratos próximos do prazo`,
      description: `${totalMissing} unidades ainda precisam ser entregues em janelas curtas.`,
      recommendedAction: 'Priorizar despacho ou ampliar capacidade produtiva.',
      targetEntity: { kind: 'dispatch_stock' },
      managementTab: 'contracts',
    });
  } else if (urgentContracts.length === 1) {
    const contract = urgentContracts[0];
    const remaining = contract.units - contract.deliveredUnits;
    const availableProduct =
      management.finishedGoodsByProduct[contract.productId] ?? management.finishedGoods;
    items.push({
      id: `contract-${contract.id}`,
      severity: 'urgent',
      category: 'contract',
      title: `Prazo curto: ${contract.partner}`,
      description: `Faltam ${remaining} un. e estoque pronto tem ${availableProduct} un.`,
      recommendedAction: 'Priorizar despacho ou negociar prorrogação.',
      targetEntity: { kind: 'dispatch_stock' },
      managementTab: 'contracts',
    });
  } else {
    const pendingBacklog = management.contracts
      .filter((c) => c.status === 'active' && c.kind === 'sale')
      .reduce((sum, c) => sum + Math.max(0, c.units - c.deliveredUnits), 0);
    const auxCapacity = management.installedAuxMachines.filter((a) => a.installRemainingMin <= 0).length;
    const estRemainingCapacity = 42 * management.shiftCount + auxCapacity * 28;
    if (pendingBacklog > estRemainingCapacity && management.expansionLevel < 3) {
      items.push({
        id: 'contract-capacity',
        severity: 'attention',
        category: 'contract',
        title: `Capacidade pressionada (${pendingBacklog} un.)`,
        description: 'Carteira de contratos ativa supera o ritmo confortável da planta atual.',
        recommendedAction: 'Avaliar máquinas extras, ampliação ou turno adicional.',
        targetEntity: { kind: 'dispatch_stock' },
        managementTab: 'contracts',
      });
    }
  }

  // 8. Instalações paradas que excedem orçamento automático ou sem equipe (agrupadas quando múltiplas)
  const hasFacilityMaintainers = management.employees.some(
    (e) =>
      e.active &&
      e.shift === management.activeShift &&
      (e.role === 'cleaner' ||
        e.role === 'mechanic' ||
        e.role === 'supervisor' ||
        e.role === 'manager') &&
      isEmployeeAvailableForDuty(e)
  );
  const brokenFacilities: Array<{ id: string; name: string; issue: string; cost: number }> = [];
  for (const fac of management.facilities) {
    if (!fac.issue || fac.repairRemainingMin > 0) continue;
    const cost = 180 + Math.round(fac.issueSeverity * 120);
    const maxAutoRepair = hasDirective(management, 'safety')
      ? 420
      : hasDirective(management, 'cost')
        ? 260
        : 320;
    if (
      !hasFacilityMaintainers ||
      cost > maxAutoRepair ||
      management.cash < cost + getEffectiveCashReserve(management)
    ) {
      brokenFacilities.push({ id: fac.id, name: fac.name, issue: fac.issue, cost });
    }
  }
  if (brokenFacilities.length > 1) {
    items.push({
      id: 'fac-grouped',
      severity: 'attention',
      category: 'facility',
      title: `Instalações · ${brokenFacilities.length} reparos pendentes`,
      description: `${brokenFacilities[0].name} e mais ${brokenFacilities.length - 1} sala(s) aguardam liberação de reparo.`,
      recommendedAction: 'Autorizar reparos prediais no painel da estrutura.',
      targetEntity: { kind: 'facility', facilityId: brokenFacilities[0].id },
      managementTab: 'structure',
    });
  } else if (brokenFacilities.length === 1) {
    const fac = brokenFacilities[0];
    items.push({
      id: `fac-${fac.id}`,
      severity: 'attention',
      category: 'facility',
      title: `${fac.name} precisa de reparo`,
      description: fac.issue,
      recommendedAction: `Autorizar reparo (R$ ${fac.cost}).`,
      targetEntity: { kind: 'facility', facilityId: fac.id },
      managementTab: 'structure',
    });
  }

  // Deduplica por ID mantendo prioridade urgente primeiro
  const seen = new Set<string>();
  const unique = items.filter((it) => {
    if (seen.has(it.id)) return false;
    seen.add(it.id);
    return true;
  });
  unique.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'urgent' ? -1 : 1));
  return unique.slice(0, 8);
}
