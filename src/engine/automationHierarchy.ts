import { isEmployeeAvailableForDuty } from './employeeEngine';
import { dispatchVehicle } from './factoryManagement';
import { getSparePartDefinition } from './maintenanceSystem';
import { resolveQAInspectionByPlayer } from './qualitySystem';
import { getSupervisorStyle } from './supervisorSystem';
import {
  AutoHandledSummary,
  FactoryIssues,
  MachineId,
  MachineState,
  ManagementState,
  SparePartId,
  TimelineEvent,
  WarehouseItemId,
} from './types';
import {
  ensureWarehouseState,
  getWarehouseItemDef,
  resolveWarehouseAlert,
} from './warehouseSystem';

const AUTO_CASH_RESERVE = 750;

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
 * Hierarquia operacional autônoma:
 * - Operadores, Almoxarife, Mecânico, QA, RH, Supervisores e Gerente absorvem rotinas normais
 *   sem inundar o jogador com avisos nem exigir microgerência constante.
 * - Falhas crônicas, falta de caixa, ausência de cargo-chave ou decisões estratégicas escalam ao jogador.
 */
export function stepAutonomousHierarchy(ctx: AutonomousHierarchyContext): void {
  const { management, machines, elapsedMin, absNow } = ctx;
  const summary = ensureAutoHandledSummary(management);
  const wh = ensureWarehouseState(management);

  const supervisors = getActiveDutyRole(management, 'supervisor', absNow);
  const managers = getActiveDutyRole(management, 'manager', absNow);
  const storekeepers = getActiveDutyRole(management, 'storekeeper', absNow);
  const mechanics = getActiveDutyRole(management, 'mechanic', absNow);
  const cleaners = getActiveDutyRole(management, 'cleaner', absNow);
  const hrStaff = getActiveDutyRole(management, 'hr', absNow);

  const hasFloorLead = supervisors.length > 0 || managers.length > 0;
  const hasResponsibleBuyer =
    storekeepers.length > 0 || supervisors.length > 0 || managers.length > 0;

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

  // 3. Almoxarife / Supervisor / Gerente repõe peças em espera e insumos críticos quando o caixa comporta
  if (hasResponsibleBuyer) {
    for (const ticket of management.maintenanceTickets) {
      if (ticket.stage !== 'awaiting_parts') continue;
      for (const reqPart of ticket.requiredParts) {
        const currentQty = management.spareParts[reqPart.partId] ?? 0;
        if (currentQty >= reqPart.qty) continue;
        if (hasPendingInboundForItem(management, reqPart.partId)) continue;
        const partDef = getSparePartDefinition(reqPart.partId);
        const packCost = partDef.unitCost * partDef.packQty;
        if (management.cash >= packCost + AUTO_CASH_RESERVE) {
          if (ctx.buySparePart(reqPart.partId)) {
            summary.routineRestocks += 1;
          }
        }
      }
    }

    const criticalSupplies: WarehouseItemId[] = ['raw_material', 'packaging_box', 'tape_roll'];
    for (const itemId of criticalSupplies) {
      const whItem = wh.items[itemId];
      if (!whItem) continue;
      const lowTrigger =
        itemId === 'raw_material'
          ? Math.min(whItem.criticalThreshold, 18)
          : whItem.criticalThreshold;
      if (whItem.available > lowTrigger) continue;
      if (hasPendingInboundForItem(management, itemId)) continue;
      const def = getWarehouseItemDef(itemId);
      const packCost = def.unitCost * def.packQty;
      if (management.cash >= packCost + AUTO_CASH_RESERVE) {
        if (ctx.buyWarehouseSupply(itemId, 1)) {
          summary.routineRestocks += 1;
        }
      }
    }
  }

  // 4. Almoxarife / Supervisor concilia rotinas internas do almoxarifado após janela operacional
  if (hasResponsibleBuyer) {
    // Reprocessa separações erradas automaticamente quando supervisão/gerência acompanha
    if (hasFloorLead || storekeepers.length > 1) {
      for (const req of wh.requests) {
        if (req.status === 'error_wrong_part' && elapsedMin - req.createdAtMin >= 2) {
          req.status = 'queued';
          req.needsRetryAfterError = true;
          req.priority = 1;
          req.supervisorPrioritized = true;
          summary.warehouseCleanups += 1;
        }
      }
    }

    // Concilia alertas rotineiros após >= 20 min para preservar checagem imediata sem acumular ruído
    for (const alert of wh.alerts) {
      if (alert.resolved) continue;
      if (elapsedMin - alert.timeMin < 20) continue;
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
    for (const fac of management.facilities) {
      if (!fac.issue || fac.repairRemainingMin > 0) continue;
      const repairCost = 180 + Math.round(fac.issueSeverity * 120);
      if (repairCost <= 320 && management.cash >= repairCost + AUTO_CASH_RESERVE) {
        if (ctx.resolveFacilityIssue(fac.id)) {
          summary.facilityRepairs += 1;
        }
      }
    }
  }

  // 6. QA + Supervisor / Gerente decide desvios rotineiros de qualidade após maturação mínima
  if (hasFloorLead) {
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

      // Recorrências ou defeitos evidentes repetidos ficam para decisão estratégica do jogador
      if (priorIssuesOnArea >= 1 && rec.outcome === 'evident_defect') continue;
      if (priorIssuesOnArea >= 2) continue;

      let chosenAction: 'release' | 'rework' | 'scrap' | null = null;
      if (rec.outcome === 'conforming') {
        chosenAction = 'release';
      } else if (management.cash >= 120 + AUTO_CASH_RESERVE) {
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

  // 7. RH / Supervisor media ocorrências rotineiras não urgentes após tempo de maturação (>= 14m)
  if (hrStaff.length > 0 || supervisors.some((s) => getSupervisorStyle(s.personality) !== 'insecure_hesitant') || managers.length > 0) {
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

  // 8. Expedição e despacho automático quando há liderança/comercial e carga pronta para contrato ativo
  const salesStaff = getActiveDutyRole(management, 'sales', absNow);
  if (
    (hasFloorLead || salesStaff.length > 0) &&
    management.vehicleAvailable &&
    !management.trip.active &&
    management.route.length > 0 &&
    management.cash >= AUTO_CASH_RESERVE + 180
  ) {
    const readySaleContract = management.contracts.find(
      (c) =>
        c.status === 'active' &&
        c.kind === 'sale' &&
        management.route.includes(c.routeStop) &&
        management.logisticsZones.expeditionBoxes >= Math.min(10, Math.max(1, c.units - c.deliveredUnits))
    );
    if (readySaleContract) {
      dispatchVehicle(management);
    }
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
      if (!pendingOrder && (!hasBuyer || management.cash < missingCost + AUTO_CASH_RESERVE)) {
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

  // 3. Reincidências ou alertas urgentes não resolvidos do Supervisor
  for (const adv of management.supervisorAdvisories ?? []) {
    if (adv.status !== 'open') continue;
    const isRelapse = /voltou|reincid/i.test(adv.message);
    if (adv.severity === 'urgent' || isRelapse) {
      // Evita duplicar alerta se a máquina já está listada por falta de peça/material acima
      if (adv.targetMachineId && items.some((i) => i.targetEntity.kind === 'machine' && i.targetEntity.machineId === adv.targetMachineId)) {
        continue;
      }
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
  }

  // 4. Ocorrências graves ou recorrentes de QA ainda abertas
  for (const rec of management.qaInspections ?? []) {
    if (rec.status !== 'open' && rec.status !== 'awaiting_supervisor') continue;
    const isCriticalQA =
      rec.outcome === 'recurring_issue' ||
      (rec.outcome === 'evident_defect' && (!hasFloorLead || absNow - rec.timeMin >= 8));
    if (isCriticalQA) {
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
  }

  // 5. Decisões estratégicas de RH (pedido de aumento, reincidência disciplinar ou posto sem reposição)
  for (const emp of management.employees) {
    if (!emp.active) continue;
    if (emp.pendingRequest === 'raise') {
      items.push({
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
      items.push({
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
      title: `${machines[first].code} sem operador`,
      description: 'Não há outro operador disponível no turno para assumir o posto.',
      recommendedAction: 'Contratar operador ou remanejar equipe.',
      targetEntity: { kind: 'machine', machineId: first },
      managementTab: 'people',
    });
  }

  // 7. Contrato próximo do prazo sem estoque suficiente
  for (const contract of management.contracts) {
    if (contract.status !== 'active' || contract.kind !== 'sale') continue;
    const remaining = contract.units - contract.deliveredUnits;
    const availableProduct =
      management.finishedGoodsByProduct[contract.productId] ?? management.finishedGoods;
    if (
      remaining > 0 &&
      contract.deadlineMin - absNow <= 45 &&
      availableProduct < remaining
    ) {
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
    }
  }

  // 8. Instalação parada que excede orçamento automático ou sem equipe para atender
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
  for (const fac of management.facilities) {
    if (!fac.issue || fac.repairRemainingMin > 0) continue;
    const cost = 180 + Math.round(fac.issueSeverity * 120);
    if (!hasFacilityMaintainers || cost > 320 || management.cash < cost + AUTO_CASH_RESERVE) {
      items.push({
        id: `fac-${fac.id}`,
        severity: 'attention',
        category: 'facility',
        title: `${fac.name} precisa de reparo`,
        description: fac.issue,
        recommendedAction: `Autorizar reparo (R$ ${cost}).`,
        targetEntity: { kind: 'facility', facilityId: fac.id },
        managementTab: 'structure',
      });
    }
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
