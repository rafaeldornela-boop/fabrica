import {
  isEmployeeAvailableForDuty,
  PERSONALITY_PROFILES,
  resolveEmployeeCapability,
} from './employeeEngine';
import { formatShiftTime } from './formatters';
import {
  PARTS_BENCH_COORDS,
  SPARE_PARTS_CATALOG,
  createInitialSpareParts,
} from './maintenanceSystem';
import {
  EmployeeState,
  ManagementState,
  SparePartId,
  StorekeeperRoutineState,
  TimelineEvent,
  WarehouseAlert,
  WarehouseDiscrepancyKind,
  WarehouseHistoryEntry,
  WarehouseHistoryType,
  WarehouseInboundOrder,
  WarehouseItemCategory,
  WarehouseItemId,
  WarehouseItemState,
  WarehouseRequest,
  WarehouseRequestKind,
  WarehouseRequestPriority,
  WarehouseState,
  WarehouseZoneSlot,
} from './types';

export const WAREHOUSE_ZONE_COORDS: Record<WarehouseZoneSlot, { x: number; y: number }> = {
  receiving_bay: { x: 1.38, y: 4.55 },
  rack_parts: { x: 1.38, y: 1.05 },
  rack_supplies: { x: 1.36, y: 1.88 },
  pallet_raw: { x: 1.44, y: 2.85 },
  picking_counter: { x: 1.38, y: 3.78 },
  outbound_staging: { x: 1.42, y: 4.28 },
  parts_bench: { x: PARTS_BENCH_COORDS.x, y: PARTS_BENCH_COORDS.y },
};

export const WAREHOUSE_ZONE_LABELS: Record<WarehouseZoneSlot, string> = {
  receiving_bay: 'Área de recebimento',
  rack_parts: 'Prateleira de peças técnicas',
  rack_supplies: 'Prateleira de embalagens e insumos',
  pallet_raw: 'Pallets de matéria-prima',
  picking_counter: 'Balcão de separação',
  outbound_staging: 'Área de saída e expedição interna',
  parts_bench: 'Bancada de peças da oficina',
};

export interface WarehouseItemCatalogDef {
  id: WarehouseItemId;
  name: string;
  shortName: string;
  category: WarehouseItemCategory;
  unitLabel: string;
  packQty: number;
  unitCost: number;
  criticalThreshold: number;
  preferredZone: WarehouseZoneSlot;
  perishable: boolean;
}

const SPARE_PART_CRITICAL: Record<SparePartId, number> = {
  belt: 1,
  bearing: 1,
  sensor: 1,
  fuse: 2,
  gear: 1,
  hose: 1,
  lubricant: 1,
  servo_kit: 1,
  cnc_pneumatic_kit: 1,
  seal_pro_kit: 1,
};

export const WAREHOUSE_CATALOG: Record<WarehouseItemId, WarehouseItemCatalogDef> = {
  ...(Object.fromEntries(
    SPARE_PARTS_CATALOG.map((def) => [
      def.id,
      {
        id: def.id,
        name: def.name,
        shortName: def.shortName,
        category: 'spare_part' as const,
        unitLabel: 'un.',
        packQty: def.packQty,
        unitCost: def.unitCost,
        criticalThreshold: SPARE_PART_CRITICAL[def.id] ?? 1,
        preferredZone: 'rack_parts' as const,
        perishable: def.id === 'lubricant' || def.id === 'seal_pro_kit',
      },
    ])
  ) as Record<SparePartId, WarehouseItemCatalogDef>),
  raw_material: {
    id: 'raw_material',
    name: 'Matéria-prima (chapas e insumos)',
    shortName: 'Matéria-prima',
    category: 'raw_material',
    unitLabel: 'un.',
    packQty: 40,
    unitCost: 22,
    criticalThreshold: 22,
    preferredZone: 'pallet_raw',
    perishable: false,
  },
  packaging_box: {
    id: 'packaging_box',
    name: 'Caixas de papelão p/ embalagem',
    shortName: 'Caixas p/ emb.',
    category: 'packaging',
    unitLabel: 'cx.',
    packQty: 60,
    unitCost: 3.2,
    criticalThreshold: 24,
    preferredZone: 'rack_supplies',
    perishable: false,
  },
  tape_roll: {
    id: 'tape_roll',
    name: 'Rolos de fita de selagem',
    shortName: 'Fita de selagem',
    category: 'consumable',
    unitLabel: 'rolo(s)',
    packQty: 4,
    unitCost: 28,
    criticalThreshold: 1,
    preferredZone: 'rack_supplies',
    perishable: false,
  },
};

export const WAREHOUSE_ITEM_IDS = Object.keys(WAREHOUSE_CATALOG) as WarehouseItemId[];

export function isSparePartItem(id: WarehouseItemId): id is SparePartId {
  return WAREHOUSE_CATALOG[id]?.category === 'spare_part';
}

export function getWarehouseItemDef(id: WarehouseItemId): WarehouseItemCatalogDef {
  return WAREHOUSE_CATALOG[id] ?? WAREHOUSE_CATALOG.belt;
}

export function getWarehouseCapacityMultiplier(state: ManagementState): number {
  const hasExpanded = state.facilities.some(
    (f) =>
      f.type === 'warehouse' &&
      f.constructionRemainingMin <= 0 &&
      f.repairRemainingMin <= 0 &&
      !f.issue
  );
  return hasExpanded ? 1.65 : 1 + Math.min(0.4, state.expansionLevel * 0.15);
}

function makeDateLabel(state: ManagementState, elapsedMin: number): string {
  return `D${state.companyDay} ${formatShiftTime(Math.max(0, elapsedMin % 480))}`;
}

function deterministicRoll(seed: number, salt: number): number {
  let x = (Math.floor(seed * 2654435761) ^ Math.floor(salt * 2246822519)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967295;
}

export function createInitialWarehouseState(
  initialRawInWarehouse = 70,
  initialSpareParts: Record<SparePartId, number> = createInitialSpareParts(),
  initialTapeRolls = 3,
  initialPackagingBoxes = 140
): WarehouseState {
  const items = {} as Record<WarehouseItemId, WarehouseItemState>;

  for (const id of WAREHOUSE_ITEM_IDS) {
    const def = WAREHOUSE_CATALOG[id];
    let qty = 0;
    if (isSparePartItem(id)) {
      qty = Math.max(0, initialSpareParts[id] ?? 0);
    } else if (id === 'raw_material') {
      qty = Math.max(0, Math.round(initialRawInWarehouse));
    } else if (id === 'packaging_box') {
      qty = Math.max(0, Math.round(initialPackagingBoxes));
    } else if (id === 'tape_roll') {
      qty = Math.max(0, Math.round(initialTapeRolls));
    }

    items[id] = {
      id,
      name: def.name,
      shortName: def.shortName,
      category: def.category,
      unitLabel: def.unitLabel,
      physical: qty,
      available: qty,
      reserved: 0,
      damaged: 0,
      inspecting: 0,
      inTransit: 0,
      expired: 0,
      misplaced: 0,
      systemRecorded: qty,
      criticalThreshold: def.criticalThreshold,
      preferredZone: def.preferredZone,
      actualZone: def.preferredZone,
      perishable: def.perishable,
      lastCheckedAtMin: 0,
    };
  }

  return {
    items,
    inboundOrders: [],
    requests: [],
    history: [],
    alerts: [],
    nextOrderSeq: 1,
    nextRequestSeq: 1,
    nextHistorySeq: 1,
    nextAlertSeq: 1,
    productionPackagingBuffer: 28,
    aisleCongested: false,
    lastInventoryAuditAtMin: 0,
  };
}

export function ensureWarehouseState(state: ManagementState): WarehouseState {
  if (!state.warehouse || !state.warehouse.items) {
    const warehouseRaw = state.logisticsZones?.warehouseRaw ?? Math.max(0, state.rawMaterial - 48);
    state.warehouse = createInitialWarehouseState(
      warehouseRaw,
      state.spareParts ?? createInitialSpareParts(),
      3,
      140
    );
  }
  return state.warehouse;
}

/**
 * Sincroniza espelhos entre `warehouse.items` e campos legados (`management.spareParts`, `logisticsZones`).
 * Detecta gravações diretas externas em `management.spareParts[partId]` (como testes unitários que zeram uma peça)
 * sem perder reservas/trânsito/danos do almoxarifado.
 */
export function syncWarehouseMirrors(state: ManagementState): void {
  const wh = ensureWarehouseState(state);

  for (const def of SPARE_PARTS_CATALOG) {
    const item = wh.items[def.id];
    const legacyQty = Math.max(0, Math.round(state.spareParts[def.id] ?? 0));
    if (legacyQty !== item.available) {
      const diff = legacyQty - item.available;
      item.available = legacyQty;
      item.physical = Math.max(
        item.reserved + item.damaged + item.expired,
        item.available + item.reserved + item.damaged + item.expired
      );
      if (diff !== 0) {
        item.systemRecorded = Math.max(0, item.systemRecorded + diff);
      }
    }
    state.spareParts[def.id] = item.available;
  }

  const rawItem = wh.items.raw_material;
  const zoneWarehouseRaw = Math.max(0, Math.round(state.logisticsZones?.warehouseRaw ?? 0));
  if (rawItem && zoneWarehouseRaw !== rawItem.available) {
    const diff = zoneWarehouseRaw - rawItem.available;
    rawItem.available = zoneWarehouseRaw;
    rawItem.physical = Math.max(
      rawItem.reserved + rawItem.damaged,
      rawItem.available + rawItem.reserved + rawItem.damaged
    );
    rawItem.systemRecorded = Math.max(0, rawItem.systemRecorded + diff);
  }

  // Recalcula contadores agregados de trânsito e conferência a partir das ordens vivas
  for (const id of WAREHOUSE_ITEM_IDS) {
    const it = wh.items[id];
    it.inTransit = 0;
    it.inspecting = 0;
  }
  for (const order of wh.inboundOrders) {
    const it = wh.items[order.itemId];
    if (!it) continue;
    if (order.status === 'in_transit') {
      it.inTransit += order.orderedQty;
    } else if (
      order.status === 'arrived_dock' ||
      order.status === 'checking' ||
      order.status === 'discrepancy_hold' ||
      order.status === 'awaiting_putaway'
    ) {
      it.inspecting += Math.max(0, order.shippedQty - order.damagedQty);
    }
  }
}

export function appendWarehouseHistory(
  state: ManagementState,
  elapsedMin: number,
  params: {
    type: WarehouseHistoryType;
    responsibleId?: string;
    responsibleName: string;
    itemId: WarehouseItemId;
    quantity: number;
    origin: string;
    destination: string;
    note: string;
  }
): WarehouseHistoryEntry {
  const wh = ensureWarehouseState(state);
  const def = getWarehouseItemDef(params.itemId);
  const entry: WarehouseHistoryEntry = {
    id: `WH-${String(wh.nextHistorySeq++).padStart(4, '0')}`,
    timeMin: state.totalElapsedMin + elapsedMin,
    dateLabel: makeDateLabel(state, elapsedMin),
    type: params.type,
    responsibleId: params.responsibleId,
    responsibleName: params.responsibleName,
    itemId: params.itemId,
    itemName: def.shortName,
    quantity: params.quantity,
    origin: params.origin,
    destination: params.destination,
    note: params.note,
  };
  wh.history.push(entry);
  if (wh.history.length > 120) {
    wh.history = wh.history.slice(-120);
  }
  return entry;
}

export function pushWarehouseAlert(
  state: ManagementState,
  elapsedMin: number,
  params: {
    severity: WarehouseAlert['severity'];
    kind: WarehouseAlert['kind'];
    itemId?: WarehouseItemId;
    orderId?: string;
    requestId?: string;
    reporterEmployeeId?: string;
    reporterName: string;
    message: string;
  }
): WarehouseAlert | null {
  const wh = ensureWarehouseState(state);
  const absNow = state.totalElapsedMin + elapsedMin;
  const dup = wh.alerts.find(
    (a) =>
      !a.resolved &&
      a.kind === params.kind &&
      a.itemId === params.itemId &&
      a.orderId === params.orderId &&
      a.requestId === params.requestId &&
      absNow - a.timeMin < 30
  );
  if (dup) return null;

  const alert: WarehouseAlert = {
    id: `WAL-${String(wh.nextAlertSeq++).padStart(3, '0')}`,
    timeMin: absNow,
    dateLabel: makeDateLabel(state, elapsedMin),
    severity: params.severity,
    kind: params.kind,
    itemId: params.itemId,
    orderId: params.orderId,
    requestId: params.requestId,
    reporterEmployeeId: params.reporterEmployeeId,
    reporterName: params.reporterName,
    message: params.message,
    resolved: false,
  };
  wh.alerts.push(alert);
  if (wh.alerts.length > 40) {
    const open = wh.alerts.filter((a) => !a.resolved);
    const closed = wh.alerts.filter((a) => a.resolved).slice(-14);
    wh.alerts = [...closed, ...open];
  }
  return alert;
}

export interface StorekeeperProfile {
  speedFactor: number;
  accuracyScore: number; // 0..1 interno
  checkRigor: number; // 0..1 interno
  searchSkill: number; // 0..1 interno
  errorChance: number; // 0..1 interno
  fakeCheckChance: number; // 0..1 interno
  misplaceChance: number; // 0..1 interno
  perceptionScore: number; // 0..1 interno
}

/**
 * Resolve desempenho do Almoxarife usando EXCLUSIVAMENTE employeeEngine (competências,
 * personalidade e condição física/mental), sem criar sistema paralelo.
 */
export function computeStorekeeperProfile(emp: EmployeeState): StorekeeperProfile {
  const cap = resolveEmployeeCapability(emp, {
    activity: 'warehouse',
    taskDifficulty: 0.52,
  });
  const c = emp.competencies;
  const org = c.organization / 100;
  const analysis = c.analysis / 100;
  const tech = c.technical_knowledge / 100;
  const quality = c.quality / 100;
  const safety = c.safety / 100;
  const expFactor = Math.min(1, 0.28 + emp.experienceYears * 0.09 + emp.certifications.length * 0.08);
  const profile = PERSONALITY_PROFILES[emp.personality] ?? PERSONALITY_PROFILES.balanced;

  const hasWhCert = emp.certifications.includes('Almoxarifado e controle de estoque');
  const certBoost = hasWhCert ? 0.08 : 0;

  const accuracyScore = Math.max(
    0.32,
    Math.min(
      0.97,
      (org * 0.34 + analysis * 0.24 + quality * 0.2 + tech * 0.14 + expFactor * 0.08 + certBoost) *
        Math.max(0.7, Math.min(1.06, cap.conditionScore / 82))
    )
  );
  const checkRigor = Math.max(
    0.28,
    Math.min(0.98, accuracyScore * 0.72 + safety * 0.18 + (profile.dishonestyRisk < 0.05 ? 0.1 : -0.14))
  );
  const searchSkill = Math.max(0.35, Math.min(0.98, org * 0.58 + tech * 0.24 + expFactor * 0.18 + certBoost));

  const fatigueStressPenalty = Math.max(0, 68 - cap.conditionScore) * 0.0038;
  const errorChance = Math.max(
    0.015,
    Math.min(0.42, (1 - accuracyScore) * 0.38 + fatigueStressPenalty + (emp.personality === 'distracted' ? 0.08 : 0))
  );
  const fakeCheckChance = Math.max(
    0,
    Math.min(
      0.48,
      profile.dishonestyRisk * 0.62 +
        (emp.personality === 'slacker' ? 0.18 : 0) +
        (emp.personality === 'liar' ? 0.22 : 0) -
        org * 0.08
    )
  );
  const misplaceChance = Math.max(
    0.01,
    Math.min(0.36, (1 - org) * 0.28 + fatigueStressPenalty * 0.8 + (emp.personality === 'distracted' ? 0.09 : 0))
  );

  return {
    speedFactor: Math.max(0.68, Math.min(1.36, cap.speedMultiplier * (0.9 + org * 0.18))),
    accuracyScore,
    checkRigor,
    searchSkill,
    errorChance,
    fakeCheckChance,
    misplaceChance,
    perceptionScore: Math.max(0.32, Math.min(0.96, accuracyScore * 0.55 + checkRigor * 0.45)),
  };
}

export function getActiveStorekeepers(state: ManagementState, absNow: number): EmployeeState[] {
  const trainingIds = new Set(state.trainingAssignments.map((t) => t.employeeId));
  return state.employees.filter(
    (emp) =>
      emp.active &&
      emp.role === 'storekeeper' &&
      emp.shift === state.activeShift &&
      isEmployeeAvailableForDuty(emp) &&
      !trainingIds.has(emp.id) &&
      emp.refusingUntilMin <= absNow &&
      (emp.breakBehavior ?? 'working') === 'working'
  );
}

export function hasStorekeeperOnDuty(state: ManagementState, absNow = state.currentTimeMin): boolean {
  return getActiveStorekeepers(state, absNow).length > 0;
}

/**
 * Registra um pedido de compra real no fluxo físico:
 * COMPRA -> EM TRÂNSITO (in_transit) -> RECEBIMENTO -> CONFERÊNCIA -> ARMAZENAMENTO -> DISPONÍVEL.
 * Nada entra magicamente no estoque no ato da compra.
 */
export function placeWarehousePurchaseOrder(
  state: ManagementState,
  itemId: WarehouseItemId,
  packCount = 1,
  elapsedMin = 0,
  options: {
    linkedTicketId?: string;
    originKind?: WarehouseInboundOrder['originKind'];
    sourceLabel?: string;
    transitMin?: number;
    simulateDiscrepancy?: WarehouseDiscrepancyKind;
    costAppliedExternally?: boolean;
  } = {}
): WarehouseInboundOrder | null {
  const wh = ensureWarehouseState(state);
  syncWarehouseMirrors(state);
  const def = getWarehouseItemDef(itemId);
  const packs = Math.max(1, Math.round(packCount));
  const orderedQty = def.packQty * packs;
  const totalCost = Math.round(def.unitCost * orderedQty * 100) / 100;

  if (!options.costAppliedExternally && state.cash < totalCost) return null;

  const seq = wh.nextOrderSeq++;
  const absNow = state.totalElapsedMin + elapsedMin;
  const transitMin =
    options.transitMin ??
    (isSparePartItem(itemId) ? 3.5 : itemId === 'tape_roll' ? 5.5 : 8.5);

  const roll = deterministicRoll(absNow + seq * 19, itemId.charCodeAt(0) * 17);
  let discrepancy: WarehouseDiscrepancyKind = options.simulateDiscrepancy ?? 'none';
  if (!options.simulateDiscrepancy && !options.linkedTicketId) {
    // Discrepâncias eventuais em compras normais de fornecedor (~8%)
    if (roll < 0.045) discrepancy = 'damaged';
    else if (roll < 0.08) discrepancy = 'shortage';
  }

  let shippedQty = orderedQty;
  let damagedQty = 0;
  let discrepancyNote: string | null = null;

  if (discrepancy === 'shortage' && orderedQty >= 2) {
    const missing = Math.max(1, Math.min(orderedQty - 1, Math.round(orderedQty * 0.2)));
    shippedQty = orderedQty - missing;
    discrepancyNote = `Nota previa ${orderedQty} ${def.unitLabel}, mas chegaram apenas ${shippedQty} ${def.unitLabel}.`;
  } else if (discrepancy === 'damaged' && orderedQty >= 1) {
    damagedQty = Math.max(1, Math.min(orderedQty, Math.ceil(orderedQty * 0.15)));
    discrepancyNote = `${damagedQty} ${def.unitLabel} com embalagem avariada ou sinal de umidade.`;
  }

  const order: WarehouseInboundOrder = {
    id: `REC-${String(seq).padStart(3, '0')}`,
    itemId,
    orderedQty,
    shippedQty,
    damagedQty,
    receivedGoodQty: Math.max(0, shippedQty - damagedQty),
    originKind:
      options.originKind ?? (isSparePartItem(itemId) ? 'spare_part_order' : 'supply_order'),
    sourceLabel:
      options.sourceLabel ??
      (isSparePartItem(itemId) ? 'Distribuidor Técnico Express' : 'Fornecedor Industrial'),
    status: 'in_transit',
    createdAtMin: absNow,
    transitRemainingMin: transitMin,
    checkRemainingMin: isSparePartItem(itemId) ? 1.2 : 2.6,
    putawayRemainingMin: isSparePartItem(itemId) ? 1.0 : 2.2,
    trueDiscrepancyKind: discrepancy,
    discrepancyNote,
    assignedStorekeeperId: null,
    linkedTicketId: options.linkedTicketId,
  };

  wh.inboundOrders.push(order);
  if (wh.inboundOrders.length > 48) {
    const open = wh.inboundOrders.filter(
      (o) => o.status !== 'stored' && o.status !== 'rejected'
    );
    const done = wh.inboundOrders
      .filter((o) => o.status === 'stored' || o.status === 'rejected')
      .slice(-18);
    wh.inboundOrders = [...done, ...open];
  }

  const item = wh.items[itemId];
  item.inTransit += orderedQty;

  appendWarehouseHistory(state, elapsedMin, {
    type: 'recebimento',
    responsibleName: 'Compras / Fornecedor',
    itemId,
    quantity: orderedQty,
    origin: order.sourceLabel,
    destination: 'Em trânsito para o Almoxarifado',
    note: `Pedido ${order.id} emitido (${orderedQty} ${def.unitLabel}) · aguardando entrega na doca.`,
  });

  return order;
}

/**
 * Registra uma chegada direta na doca (ex.: caminhão da própria frota retornando de fornecedor).
 */
export function registerTruckReceivingOrder(
  state: ManagementState,
  itemId: WarehouseItemId,
  orderedQty: number,
  shippedQty: number,
  sourceLabel: string,
  elapsedMin: number,
  damagedQty = 0
): WarehouseInboundOrder {
  const wh = ensureWarehouseState(state);
  const seq = wh.nextOrderSeq++;
  const absNow = state.totalElapsedMin + elapsedMin;
  const trueDiscrepancyKind: WarehouseDiscrepancyKind =
    damagedQty > 0 ? 'damaged' : shippedQty < orderedQty ? 'shortage' : 'none';
  const def = getWarehouseItemDef(itemId);

  const order: WarehouseInboundOrder = {
    id: `REC-${String(seq).padStart(3, '0')}`,
    itemId,
    orderedQty,
    shippedQty,
    damagedQty,
    receivedGoodQty: Math.max(0, shippedQty - damagedQty),
    originKind: 'truck_delivery',
    sourceLabel,
    status: 'arrived_dock',
    createdAtMin: absNow,
    transitRemainingMin: 0,
    checkRemainingMin: 2.2,
    putawayRemainingMin: 2.0,
    trueDiscrepancyKind,
    discrepancyNote:
      trueDiscrepancyKind === 'shortage'
        ? `Romaneio de ${orderedQty} ${def.unitLabel}, conferido ${shippedQty} na carga.`
        : trueDiscrepancyKind === 'damaged'
          ? `${damagedQty} ${def.unitLabel} com dano físico no transporte.`
          : null,
    assignedStorekeeperId: null,
  };

  wh.inboundOrders.push(order);
  wh.items[itemId].inspecting += Math.max(0, shippedQty - damagedQty);

  appendWarehouseHistory(state, elapsedMin, {
    type: 'recebimento',
    responsibleName: 'Frota / Doca',
    itemId,
    quantity: shippedQty,
    origin: sourceLabel,
    destination: 'Doca de recebimento',
    note: `Carga ${order.id} descarregada na doca (${shippedQty} ${def.unitLabel}); aguardando conferência.`,
  });

  return order;
}

function requestPriorityRank(req: WarehouseRequest): number {
  // Menor número = maior prioridade (1..5), desempate por supervisorPrioritized e FIFO
  const base = req.priority * 1000;
  const supBoost = req.supervisorPrioritized ? -400 : 0;
  return base + supBoost + Math.min(999, Math.max(0, req.createdAtMin));
}

export function createWarehouseRequest(
  state: ManagementState,
  params: {
    kind: WarehouseRequestKind;
    priority: WarehouseRequestPriority;
    itemId: WarehouseItemId;
    quantity: number;
    originLabel: string;
    requesterEmployeeId?: string;
    requesterName: string;
    ticketId?: string;
    machineId?: WarehouseRequest['machineId'];
    elapsedMin?: number;
  }
): WarehouseRequest {
  const wh = ensureWarehouseState(state);
  const absNow = state.totalElapsedMin + (params.elapsedMin ?? state.currentTimeMin);

  // Evita requisições duplicadas vivas para o mesmo chamado de manutenção ou ordem de inventário
  const existing = wh.requests.find(
    (r) =>
      r.status !== 'delivered' &&
      r.status !== 'cancelled' &&
      ((params.ticketId && r.ticketId === params.ticketId && r.itemId === params.itemId) ||
        (params.kind === 'inventory_check' && r.kind === 'inventory_check') ||
        (params.kind === 'production_material' &&
          r.kind === 'production_material' &&
          r.itemId === params.itemId &&
          r.originLabel === params.originLabel))
  );
  if (existing) {
    if (params.priority < existing.priority) {
      existing.priority = params.priority;
    }
    return existing;
  }

  const req: WarehouseRequest = {
    id: `REQ-${String(wh.nextRequestSeq++).padStart(3, '0')}`,
    kind: params.kind,
    priority: params.priority,
    itemId: params.itemId,
    quantity: Math.max(1, Math.round(params.quantity)),
    deliveredQuantity: 0,
    originLabel: params.originLabel,
    requesterEmployeeId: params.requesterEmployeeId,
    requesterName: params.requesterName,
    ticketId: params.ticketId,
    machineId: params.machineId,
    status: 'queued',
    assignedStorekeeperId: null,
    createdAtMin: absNow,
    stageElapsedMin: 0,
    stageDurationMin: 1.4,
    completedAtMin: null,
    errorNote: null,
  };

  wh.requests.push(req);
  if (wh.requests.length > 60) {
    const active = wh.requests.filter((r) => r.status !== 'delivered' && r.status !== 'cancelled');
    const done = wh.requests
      .filter((r) => r.status === 'delivered' || r.status === 'cancelled')
      .slice(-24);
    wh.requests = [...done, ...active];
  }
  return req;
}

export function schedulePhysicalInventoryAudit(
  state: ManagementState,
  requesterName = 'Gerência',
  elapsedMin = 0
): WarehouseRequest {
  return createWarehouseRequest(state, {
    kind: 'inventory_check',
    priority: 4,
    itemId: 'raw_material',
    quantity: 1,
    originLabel: 'Almoxarifado Físico',
    requesterName,
    elapsedMin,
  });
}

export function reprioritizeWarehouseRequest(
  state: ManagementState,
  requestId: string,
  priority: WarehouseRequestPriority = 1
): boolean {
  const wh = ensureWarehouseState(state);
  const req = wh.requests.find(
    (r) => r.id === requestId && r.status !== 'delivered' && r.status !== 'cancelled'
  );
  if (!req) return false;
  req.priority = priority;
  req.supervisorPrioritized = true;
  return true;
}

/**
 * Executa a conferência física completa do inventário (inventário físico vs fichário/sistema).
 * Descobre divergências ocultas, itens em local errado e itens vencidos, atualiza o fichário
 * e registra no histórico do almoxarifado.
 */
export function runPhysicalInventoryAudit(
  state: ManagementState,
  responsibleEmployee: EmployeeState | null,
  elapsedMin: number
): { divergencesFound: number; expiredFound: number; misplacedFixed: number } {
  const wh = ensureWarehouseState(state);
  syncWarehouseMirrors(state);
  const absNow = state.totalElapsedMin + elapsedMin;
  const respName = responsibleEmployee?.name ?? 'Auditoria física';
  let divergencesFound = 0;
  let expiredFound = 0;
  let misplacedFixed = 0;

  for (const id of WAREHOUSE_ITEM_IDS) {
    const item = wh.items[id];
    item.lastCheckedAtMin = absNow;

    if (item.systemRecorded !== item.physical) {
      divergencesFound += 1;
      const diff = item.physical - item.systemRecorded;
      appendWarehouseHistory(state, elapsedMin, {
        type: 'divergencia',
        responsibleId: responsibleEmployee?.id,
        responsibleName: respName,
        itemId: id,
        quantity: Math.abs(diff),
        origin: WAREHOUSE_ZONE_LABELS[item.actualZone],
        destination: 'Ajuste de inventário',
        note: `Divergência apurada em ${item.shortName}: fichário marcava ${item.systemRecorded} ${item.unitLabel}, contagem física encontrou ${item.physical} ${item.unitLabel}.`,
      });
      pushWarehouseAlert(state, elapsedMin, {
        severity: Math.abs(diff) >= 3 ? 'urgent' : 'attention',
        kind: 'divergence',
        itemId: id,
        reporterEmployeeId: responsibleEmployee?.id,
        reporterName: respName,
        message: `Divergência de inventário em ${item.shortName}: sistema indicava ${item.systemRecorded}, mas há ${item.physical} no físico.`,
      });
      item.systemRecorded = item.physical;
    }

    if (item.misplaced > 0 || item.actualZone !== item.preferredZone) {
      misplacedFixed += 1;
      item.misplaced = 0;
      item.actualZone = item.preferredZone;
    }

    if (item.expired > 0) {
      expiredFound += item.expired;
      pushWarehouseAlert(state, elapsedMin, {
        severity: 'attention',
        kind: 'expired',
        itemId: id,
        reporterEmployeeId: responsibleEmployee?.id,
        reporterName: respName,
        message: `${item.expired} ${item.unitLabel} de ${item.shortName} com validade vencida encontrada na contagem física.`,
      });
    }
  }

  wh.lastInventoryAuditAtMin = absNow;
  appendWarehouseHistory(state, elapsedMin, {
    type: 'inventario',
    responsibleId: responsibleEmployee?.id,
    responsibleName: respName,
    itemId: 'raw_material',
    quantity: divergencesFound,
    origin: 'Todas as prateleiras e pallets',
    destination: 'Registro do Almoxarifado',
    note:
      divergencesFound > 0 || misplacedFixed > 0 || expiredFound > 0
        ? `Inventário físico concluído: ${divergencesFound} divergência(s), ${misplacedFixed} realocação(ões) e ${expiredFound} vencido(s).`
        : 'Inventário físico concluído sem divergências entre fichário e prateleiras.',
  });

  syncWarehouseMirrors(state);
  return { divergencesFound, expiredFound, misplacedFixed };
}

/**
 * Reserva ou retira fisicamente material disponível para um pedido atendido.
 */
export function reserveOrWithdrawWarehouseItem(
  state: ManagementState,
  itemId: WarehouseItemId,
  quantity: number,
  mode: 'reserve' | 'direct_withdraw',
  responsibleName: string,
  destinationLabel: string,
  elapsedMin: number,
  responsibleId?: string
): number {
  const wh = ensureWarehouseState(state);
  syncWarehouseMirrors(state);
  const item = wh.items[itemId];
  if (!item || quantity <= 0) return 0;

  const qty = Math.min(quantity, item.available);
  if (qty <= 0) return 0;

  item.available -= qty;
  if (mode === 'reserve') {
    item.reserved += qty;
  } else {
    item.physical = Math.max(0, item.physical - qty);
    item.systemRecorded = Math.max(0, item.systemRecorded - qty);
  }

  if (isSparePartItem(itemId)) {
    state.spareParts[itemId] = item.available;
  } else if (itemId === 'raw_material') {
    state.logisticsZones.warehouseRaw = Math.max(0, state.logisticsZones.warehouseRaw - qty);
  }

  appendWarehouseHistory(state, elapsedMin, {
    type: 'retirada',
    responsibleId,
    responsibleName,
    itemId,
    quantity: qty,
    origin: WAREHOUSE_ZONE_LABELS[item.actualZone],
    destination: destinationLabel,
    note: `${mode === 'reserve' ? 'Separado/reservado' : 'Retirado'} ${qty} ${item.unitLabel} de ${item.shortName} para ${destinationLabel}.`,
  });

  return qty;
}

export function consumeReservedOrAvailable(
  state: ManagementState,
  itemId: WarehouseItemId,
  quantity: number,
  responsibleName: string,
  destinationLabel: string,
  elapsedMin: number,
  fromReserved = true,
  responsibleId?: string
): number {
  const wh = ensureWarehouseState(state);
  syncWarehouseMirrors(state);
  const item = wh.items[itemId];
  if (!item || quantity <= 0) return 0;

  let takenFromReserved = 0;
  let takenFromAvailable = 0;

  if (fromReserved && item.reserved > 0) {
    takenFromReserved = Math.min(quantity, item.reserved);
    item.reserved -= takenFromReserved;
    item.physical = Math.max(0, item.physical - takenFromReserved);
    item.systemRecorded = Math.max(0, item.systemRecorded - takenFromReserved);
  }

  const remaining = quantity - takenFromReserved;
  if (remaining > 0 && item.available > 0) {
    takenFromAvailable = Math.min(remaining, item.available);
    item.available -= takenFromAvailable;
    item.physical = Math.max(0, item.physical - takenFromAvailable);
    item.systemRecorded = Math.max(0, item.systemRecorded - takenFromAvailable);
    if (isSparePartItem(itemId)) {
      state.spareParts[itemId] = item.available;
    } else if (itemId === 'raw_material') {
      state.logisticsZones.warehouseRaw = Math.max(
        0,
        state.logisticsZones.warehouseRaw - takenFromAvailable
      );
    }
  }

  const totalConsumed = takenFromReserved + takenFromAvailable;
  if (totalConsumed > 0) {
    appendWarehouseHistory(state, elapsedMin, {
      type: 'consumo',
      responsibleId,
      responsibleName,
      itemId,
      quantity: totalConsumed,
      origin: fromReserved ? 'Área de separação / Reserva' : WAREHOUSE_ZONE_LABELS[item.actualZone],
      destination: destinationLabel,
      note: `Consumo aplicado em ${destinationLabel} (${totalConsumed} ${item.unitLabel} de ${item.shortName}).`,
    });
  }

  return totalConsumed;
}

export function returnWarehouseItems(
  state: ManagementState,
  itemId: WarehouseItemId,
  quantity: number,
  responsibleName: string,
  originLabel: string,
  elapsedMin: number,
  wasReserved = true,
  responsibleId?: string
): number {
  const wh = ensureWarehouseState(state);
  syncWarehouseMirrors(state);
  const item = wh.items[itemId];
  if (!item || quantity <= 0) return 0;

  const qty = Math.max(1, Math.round(quantity));
  if (wasReserved && item.reserved >= qty) {
    item.reserved -= qty;
    item.available += qty;
  } else {
    item.physical += qty;
    item.available += qty;
    item.systemRecorded += qty;
    if (itemId === 'raw_material') {
      state.rawMaterial += qty;
      state.logisticsZones.warehouseRaw += qty;
    }
  }

  if (isSparePartItem(itemId)) {
    state.spareParts[itemId] = item.available;
  }

  appendWarehouseHistory(state, elapsedMin, {
    type: 'devolucao',
    responsibleId,
    responsibleName,
    itemId,
    quantity: qty,
    origin: originLabel,
    destination: WAREHOUSE_ZONE_LABELS[item.preferredZone],
    note: `Devolução de ${qty} ${item.unitLabel} de ${item.shortName} vinda de ${originLabel} para ${WAREHOUSE_ZONE_LABELS[item.preferredZone]}.`,
  });

  return qty;
}

/**
 * Ações diretas do jogador para resolver alertas do almoxarifado.
 */
export function resolveWarehouseAlert(
  state: ManagementState,
  alertId: string,
  action: 'order_replacement' | 'reconcile_ledger' | 'quarantine_damaged' | 'acknowledge',
  elapsedMin: number
): boolean {
  const wh = ensureWarehouseState(state);
  const alert = wh.alerts.find((a) => a.id === alertId && !a.resolved);
  if (!alert) return false;

  if (action === 'order_replacement' && alert.itemId) {
    const def = getWarehouseItemDef(alert.itemId);
    const totalCost = Math.round(def.unitCost * def.packQty * 100) / 100;
    if (state.cash < totalCost) return false;
    state.cash -= totalCost;
    state.totalExpenses += totalCost;
    state.ledger.push({
      id: `FIN-${state.nextLedgerId++}`,
      timeMin: state.totalElapsedMin + elapsedMin,
      category: isSparePartItem(alert.itemId) ? 'maintenance' : 'purchase',
      description: `Reposição de almoxarifado: ${def.shortName} (×${def.packQty})`,
      amount: -totalCost,
      balanceAfter: Math.round(state.cash * 100) / 100,
    });
    placeWarehousePurchaseOrder(state, alert.itemId, 1, elapsedMin, {
      costAppliedExternally: true,
      sourceLabel: 'Reposição solicitada pela gerência',
    });
    alert.resolved = true;
    alert.resolutionNote = 'Pedido de reposição emitido.';
    return true;
  }

  if (action === 'reconcile_ledger') {
    runPhysicalInventoryAudit(state, null, elapsedMin);
    alert.resolved = true;
    alert.resolutionNote = 'Inventário físico conciliado.';
    return true;
  }

  if (action === 'quarantine_damaged' && alert.itemId) {
    const item = wh.items[alert.itemId];
    if (item && item.damaged > 0) {
      const discarded = item.damaged;
      item.physical = Math.max(0, item.physical - discarded);
      item.damaged = 0;
      item.systemRecorded = item.physical;
      appendWarehouseHistory(state, elapsedMin, {
        type: 'dano',
        responsibleName: 'Gerência / QA',
        itemId: alert.itemId,
        quantity: discarded,
        origin: 'Área de conferência',
        destination: 'Descarte / Quarentena',
        note: `Baixa de ${discarded} ${item.unitLabel} danificado(s) de ${item.shortName}.`,
      });
    }
    alert.resolved = true;
    alert.resolutionNote = 'Itens avariados baixados para quarentena.';
    return true;
  }

  alert.resolved = true;
  alert.resolutionNote = 'Registrado pela gerência.';
  return true;
}

function pickWrongReplacementItem(requested: WarehouseItemId, seed: number): WarehouseItemId {
  if (isSparePartItem(requested)) {
    const others = SPARE_PARTS_CATALOG.map((d) => d.id).filter((id) => id !== requested);
    return others[Math.abs(Math.floor(seed)) % others.length] ?? 'fuse';
  }
  return requested === 'packaging_box' ? 'tape_roll' : 'packaging_box';
}

function finalizeInboundCheckAndStage(
  state: ManagementState,
  order: WarehouseInboundOrder,
  checker: EmployeeState | null,
  elapsedMin: number,
  emit: (event: Omit<TimelineEvent, 'id'>) => void
): void {
  const wh = ensureWarehouseState(state);
  const def = getWarehouseItemDef(order.itemId);
  const checkerName = checker ? checker.name : 'Recebimento automatizado';
  const profile = checker ? computeStorekeeperProfile(checker) : null;
  const seed = state.totalElapsedMin + elapsedMin + order.orderedQty * 13;

  const fakeCheckRoll = deterministicRoll(seed, 71);
  const skippedRigorousCheck = Boolean(
    profile && fakeCheckRoll < profile.fakeCheckChance
  );
  order.checkedByName = checkerName;
  order.fakeChecked = skippedRigorousCheck;

  if (skippedRigorousCheck && order.trueDiscrepancyKind !== 'none') {
    // Almoxarife fingiu conferência: deixa erro/avaria entrar escondido no estoque físico/fichário!
    order.status = 'awaiting_putaway';
    order.putawayRemainingMin = isSparePartItem(order.itemId) ? 1.1 : 1.8;
    appendWarehouseHistory(state, elapsedMin, {
      type: 'conferencia',
      responsibleId: checker?.id,
      responsibleName: checkerName,
      itemId: order.itemId,
      quantity: order.orderedQty,
      origin: 'Área de recebimento',
      destination: 'Aguardando guarda',
      note: `Conferência rápida assinada sem abertura completa da carga ${order.id}.`,
    });
    return;
  }

  if (order.trueDiscrepancyKind === 'damaged' && order.damagedQty > 0) {
    order.status = 'awaiting_putaway';
    order.putawayRemainingMin = 1.6;
    const item = wh.items[order.itemId];
    item.damaged += order.damagedQty;
    item.physical += order.damagedQty;

    appendWarehouseHistory(state, elapsedMin, {
      type: 'dano',
      responsibleId: checker?.id,
      responsibleName: checkerName,
      itemId: order.itemId,
      quantity: order.damagedQty,
      origin: order.sourceLabel,
      destination: 'Quarentena de recebimento',
      note: `Conferência de ${order.id} detectou ${order.damagedQty} ${def.unitLabel} danificada(s) em ${def.shortName}.`,
    });
    pushWarehouseAlert(state, elapsedMin, {
      severity: 'urgent',
      kind: 'damaged_inbound',
      itemId: order.itemId,
      orderId: order.id,
      reporterEmployeeId: checker?.id,
      reporterName: checkerName,
      message: `Carga ${order.id} (${def.shortName}) chegou com ${order.damagedQty} ${def.unitLabel} danificada(s).`,
    });
    order.qaNotified = true;
    emit({
      timeMin: elapsedMin,
      category: 'management',
      title: `Avaria detectada no recebimento · ${def.shortName}`,
      description: `${checkerName} identificou ${order.damagedQty} ${def.unitLabel} avariada(s) no lote ${order.id}.`,
    });
    return;
  }

  if (order.trueDiscrepancyKind === 'shortage' && order.shippedQty < order.orderedQty) {
    const missing = order.orderedQty - order.shippedQty;
    appendWarehouseHistory(state, elapsedMin, {
      type: 'divergencia',
      responsibleId: checker?.id,
      responsibleName: checkerName,
      itemId: order.itemId,
      quantity: missing,
      origin: order.sourceLabel,
      destination: 'Área de recebimento',
      note: `Falta na entrega ${order.id}: pedido ${order.orderedQty} ${def.unitLabel}, recebido ${order.shippedQty} ${def.unitLabel}.`,
    });
    pushWarehouseAlert(state, elapsedMin, {
      severity: 'attention',
      kind: 'divergence',
      itemId: order.itemId,
      orderId: order.id,
      reporterEmployeeId: checker?.id,
      reporterName: checkerName,
      message: `Pedido ${order.id} (${def.shortName}) veio incompleto: ${order.shippedQty} de ${order.orderedQty} ${def.unitLabel}.`,
    });
  } else {
    appendWarehouseHistory(state, elapsedMin, {
      type: 'conferencia',
      responsibleId: checker?.id,
      responsibleName: checkerName,
      itemId: order.itemId,
      quantity: order.receivedGoodQty,
      origin: 'Área de recebimento',
      destination: 'Aguardando guarda',
      note: `Conferência de ${order.id} aprovada (${order.receivedGoodQty} ${def.unitLabel} íntegros).`,
    });
  }

  order.status = 'awaiting_putaway';
  order.putawayRemainingMin = isSparePartItem(order.itemId) ? 0.9 : 1.6;
}

function completeInboundPutaway(
  state: ManagementState,
  order: WarehouseInboundOrder,
  worker: EmployeeState | null,
  elapsedMin: number,
  emit: (event: Omit<TimelineEvent, 'id'>) => void
): void {
  const wh = ensureWarehouseState(state);
  const item = wh.items[order.itemId];
  const def = getWarehouseItemDef(order.itemId);
  const respName = worker ? worker.name : 'Guarda automatizada';
  const profile = worker ? computeStorekeeperProfile(worker) : null;
  const seed = state.totalElapsedMin + elapsedMin + order.orderedQty * 29;

  // Se o almoxarife fingiu a conferência, o sistema registra o valor cheio errado enquanto o físico tem menos!
  if (!(order.originKind === 'truck_delivery' && order.itemId === 'raw_material')) {
    if (order.fakeChecked) {
      const realGood = Math.max(0, order.receivedGoodQty);
      item.physical += realGood + order.damagedQty;
      item.available += realGood;
      item.damaged += order.damagedQty;
      item.systemRecorded += order.orderedQty;
      if (order.damagedQty > 0) {
        order.qaNotified = true;
      }
    } else {
      const goodQty = Math.max(0, order.receivedGoodQty);
      item.physical += goodQty;
      item.available += goodQty;
      item.systemRecorded += goodQty;
    }
  }

  // Chance de guardar em endereço errado (misplaced) se organização/atenção for baixa
  if (profile && deterministicRoll(seed, 109) < profile.misplaceChance) {
    item.misplaced += Math.max(1, Math.min(3, Math.ceil(order.receivedGoodQty * 0.25)));
    item.actualZone =
      def.preferredZone === 'rack_parts' ? 'rack_supplies' : 'outbound_staging';
  } else {
    item.actualZone = def.preferredZone;
  }

  // Atualiza espelhos específicos do domínio
  if (isSparePartItem(order.itemId)) {
    state.spareParts[order.itemId] = item.available;
  } else if (order.itemId === 'raw_material') {
    const added = order.receivedGoodQty;
    if (order.originKind !== 'truck_delivery') {
      state.rawMaterial += added;
      state.logisticsZones.warehouseRaw += added;
    } else {
      // Caminhão já depositou na doca; move apenas o saldo ainda pendente na doca (sem duplicar carga já levada pela empilhadeira)
      const movedFromDock = Math.min(state.logisticsZones.receivingDockRaw, added);
      state.logisticsZones.receivingDockRaw -= movedFromDock;
      state.logisticsZones.warehouseRaw += movedFromDock;
      syncWarehouseMirrors(state);
    }
    state.rawMaterialLowEmitted = false;
    state.rawMaterialEmptyEmitted = false;
  } else if (order.itemId === 'packaging_box') {
    wh.productionPackagingBuffer += Math.min(18, Math.floor(order.receivedGoodQty * 0.25));
  }

  order.status = 'stored';
  appendWarehouseHistory(state, elapsedMin, {
    type: 'armazenamento',
    responsibleId: worker?.id,
    responsibleName: respName,
    itemId: order.itemId,
    quantity: order.receivedGoodQty,
    origin: 'Área de recebimento',
    destination: WAREHOUSE_ZONE_LABELS[item.actualZone],
    note: `Armazenamento concluído para ${order.id} (${order.receivedGoodQty} ${def.unitLabel} em ${WAREHOUSE_ZONE_LABELS[item.actualZone]}).`,
  });

  emit({
    timeMin: elapsedMin,
    category: 'management',
    title: `Material armazenado · ${def.shortName}`,
    description: `${respName} armazenou ${order.receivedGoodQty} ${def.unitLabel} do lote ${order.id} no almoxarifado.`,
  });

  // Desbloqueia pedidos em espera (backordered) para o item recém-armazenado
  for (const req of wh.requests) {
    if (req.status === 'backordered' && req.itemId === order.itemId && item.available > 0) {
      req.status = 'queued';
      req.errorNote = null;
      req.stageElapsedMin = 0;
    }
  }
}

function ensureStorekeeperRoutine(emp: EmployeeState): StorekeeperRoutineState {
  if (!emp.storekeeperState) {
    const home = WAREHOUSE_ZONE_COORDS.picking_counter;
    emp.storekeeperState = {
      phase: 'idle_patrol',
      targetZone: 'picking_counter',
      targetX: home.x,
      targetY: home.y,
      visibleAction: 'Organizando prateleiras e conferindo fichário',
      activeOrderId: null,
      activeRequestId: null,
      phaseElapsedMin: 0,
      phaseDurationMin: 4,
      carryingItemId: null,
      carryingQty: 0,
      lastCheckAtMin: 0,
    };
  }
  return emp.storekeeperState;
}

function setStorekeeperTargetZone(
  emp: EmployeeState,
  routine: StorekeeperRoutineState,
  zone: WarehouseZoneSlot
): void {
  const coords = WAREHOUSE_ZONE_COORDS[zone];
  routine.targetZone = zone;
  routine.targetX = coords.x;
  routine.targetY = coords.y;
  emp.carryingWarehouseItemId = routine.carryingItemId;
  emp.carryingWarehouseQty = routine.carryingQty;
}

function clearStorekeeperTask(emp: EmployeeState, routine: StorekeeperRoutineState): void {
  routine.phase = 'idle_patrol';
  routine.activeOrderId = null;
  routine.activeRequestId = null;
  routine.carryingItemId = null;
  routine.carryingQty = 0;
  routine.searchExtended = false;
  emp.carryingWarehouseItemId = null;
  emp.carryingWarehouseQty = 0;
  setStorekeeperTargetZone(emp, routine, 'picking_counter');
  routine.visibleAction = 'Organizando estoque e acompanhando prateleiras';
}

export interface WarehouseStepContext {
  management: ManagementState;
  dt: number;
  elapsedMin: number;
  absNow: number;
  emit: (event: Omit<TimelineEvent, 'id'>) => void;
  onInboundDamagedDetected?: (order: WarehouseInboundOrder) => void;
  onSparePartsArrived?: (partId: SparePartId) => void;
}

/**
 * Avança o ciclo completo do Almoxarifado Físico e do Almoxarife:
 * 1) Trânsito de pedidos de compra -> chegada na doca
 * 2) Conferência e armazenamento (físico pelo almoxarife quando em turno; ou automatizado expresso quando sem almoxarife)
 * 3) Atendimento da fila de requisições por prioridade (1..5), busca física nas prateleiras, separação e entrega
 * 4) Validade / organização e detecção de faltas críticas
 */
export function stepWarehouseSystem(ctx: WarehouseStepContext): void {
  const { management, dt, elapsedMin, absNow, emit } = ctx;
  const wh = ensureWarehouseState(management);
  syncWarehouseMirrors(management);

  // Detecta obstrução ou superlotação de corredor
  const warehouseFacility = management.facilities.find((f) => f.type === 'warehouse');
  const openOrdersAtDock = wh.inboundOrders.filter(
    (o) => o.status === 'arrived_dock' || o.status === 'checking' || o.status === 'awaiting_putaway'
  ).length;
  wh.aisleCongested = Boolean(warehouseFacility?.issue) || openOrdersAtDock >= 3;

  // 1) Avança ordens em trânsito -> arrived_dock
  for (const order of wh.inboundOrders) {
    if (order.status !== 'in_transit') continue;
    order.transitRemainingMin = Math.max(0, order.transitRemainingMin - dt);
    if (order.transitRemainingMin <= 0) {
      order.status = 'arrived_dock';
      const def = getWarehouseItemDef(order.itemId);
      appendWarehouseHistory(management, elapsedMin, {
        type: 'recebimento',
        responsibleName: order.sourceLabel,
        itemId: order.itemId,
        quantity: order.shippedQty,
        origin: order.sourceLabel,
        destination: 'Área de recebimento',
        note: `Entrega ${order.id} (${def.shortName}) chegou à doca de recebimento.`,
      });
    }
  }

  // 2) Controle de validade / deterioração em itens perecíveis
  if (Math.floor((absNow - dt) / 180) !== Math.floor(absNow / 180) && absNow > 120) {
    for (const id of WAREHOUSE_ITEM_IDS) {
      const it = wh.items[id];
      if (!it.perishable || it.available <= 1) continue;
      if (absNow - it.lastCheckedAtMin > 360) {
        it.expired += 1;
        it.available = Math.max(0, it.available - 1);
        if (isSparePartItem(id)) {
          management.spareParts[id] = it.available;
        }
      }
    }
  }

  const storekeepers = getActiveStorekeepers(management, absNow);

  // 2b) Sem almoxarife no turno: recebimento expresso de peças/suprimentos continua funcionando
  // na bancada (mantendo compatibilidade total com cenários sem almoxarife contratado).
  if (storekeepers.length === 0) {
    for (const order of wh.inboundOrders) {
      if (order.status === 'arrived_dock') {
        order.status = 'checking';
      }
      if (order.status === 'checking') {
        order.checkRemainingMin = Math.max(0, order.checkRemainingMin - dt);
        if (order.checkRemainingMin <= 0) {
          finalizeInboundCheckAndStage(management, order, null, elapsedMin, emit);
          if (order.qaNotified && ctx.onInboundDamagedDetected) {
            ctx.onInboundDamagedDetected(order);
          }
        }
      } else if (order.status === 'awaiting_putaway') {
        order.putawayRemainingMin = Math.max(0, order.putawayRemainingMin - dt);
        if (order.putawayRemainingMin <= 0) {
          completeInboundPutaway(management, order, null, elapsedMin, emit);
          if (isSparePartItem(order.itemId)) {
            ctx.onSparePartsArrived?.(order.itemId);
          }
        }
      }
    }
    syncWarehouseMirrors(management);
    return;
  }

  // 3) Com Almoxarife ativo: ele executa fisicamente busca, separação, entrega, conferência e guarda
  for (const sk of storekeepers) {
    const routine = ensureStorekeeperRoutine(sk);
    const curX = sk.worldX ?? WAREHOUSE_ZONE_COORDS.picking_counter.x;
    const curY = sk.worldY ?? WAREHOUSE_ZONE_COORDS.picking_counter.y;
    if (sk.worldX === undefined) sk.worldX = curX;
    if (sk.worldY === undefined) sk.worldY = curY;

    const profile = computeStorekeeperProfile(sk);
    const congestionMult = wh.aisleCongested ? 0.72 : 1.0;

    // Preempção: pedido urgente (Prioridade 1 - máquina parada) interrompe atividade de baixa prioridade (P4/P5 ou ronda)
    const urgentPending = wh.requests
      .filter((r) => r.status === 'queued' && r.priority === 1)
      .sort((a, b) => requestPriorityRank(a) - requestPriorityRank(b))[0];

    if (
      urgentPending &&
      routine.phase !== 'searching_shelf' &&
      routine.phase !== 'separating' &&
      routine.phase !== 'delivering'
    ) {
      // Libera tarefa anterior sem perder progresso
      if (routine.activeOrderId) {
        const prevOrder = wh.inboundOrders.find((o) => o.id === routine.activeOrderId);
        if (prevOrder && prevOrder.assignedStorekeeperId === sk.id) {
          prevOrder.assignedStorekeeperId = null;
          if (prevOrder.status === 'checking') prevOrder.status = 'arrived_dock';
        }
      }
      if (routine.activeRequestId) {
        const prevReq = wh.requests.find((r) => r.id === routine.activeRequestId);
        if (prevReq && prevReq.assignedStorekeeperId === sk.id && prevReq.status !== 'delivered') {
          prevReq.assignedStorekeeperId = null;
          prevReq.status = 'queued';
        }
      }
      clearStorekeeperTask(sk, routine);
    }

    // Se está em ronda ociosa, escolhe próximo trabalho pela fila de prioridades
    if (routine.phase === 'idle_patrol') {
      // Prioriza 1 e 2 da fila de pedidos antes de conferências normais; conferência fica entre P2 e P3
      const sortedReqs = wh.requests
        .filter((r) => r.status === 'queued' && !r.assignedStorekeeperId)
        .sort((a, b) => requestPriorityRank(a) - requestPriorityRank(b));

      const highPriorityReq = sortedReqs.find((r) => r.priority <= 2);
      const pendingDockOrder = wh.inboundOrders.find(
        (o) =>
          (o.status === 'arrived_dock' || o.status === 'awaiting_putaway') &&
          !o.assignedStorekeeperId
      );
      const nextReq = highPriorityReq ?? sortedReqs[0];

      if (highPriorityReq) {
        assignRequestToStorekeeper(management, sk, routine, highPriorityReq, profile);
        continue;
      }

      if (pendingDockOrder) {
        pendingDockOrder.assignedStorekeeperId = sk.id;
        routine.activeOrderId = pendingDockOrder.id;
        routine.phaseElapsedMin = 0;
        const def = getWarehouseItemDef(pendingDockOrder.itemId);
        if (pendingDockOrder.status === 'arrived_dock') {
          routine.phase = 'walking_to_dock';
          routine.phaseDurationMin = 1.6 / profile.speedFactor;
          setStorekeeperTargetZone(sk, routine, 'receiving_bay');
          routine.visibleAction = `Indo conferir recebimento de ${def.shortName} (${pendingDockOrder.id})`;
        } else {
          routine.phase = 'putting_away';
          routine.phaseDurationMin =
            Math.max(1.0, pendingDockOrder.putawayRemainingMin / (profile.speedFactor * congestionMult));
          routine.carryingItemId = pendingDockOrder.itemId;
          routine.carryingQty = pendingDockOrder.receivedGoodQty;
          setStorekeeperTargetZone(sk, routine, def.preferredZone);
          routine.visibleAction = `Guardando ${def.shortName} em ${WAREHOUSE_ZONE_LABELS[def.preferredZone]}`;
        }
        continue;
      }

      if (nextReq) {
        assignRequestToStorekeeper(management, sk, routine, nextReq, profile);
        continue;
      }

      // Sem pedidos/ordens pendentes: organiza prateleiras ou corrige itens mal endereçados
      const misplacedItem = WAREHOUSE_ITEM_IDS.map((id) => wh.items[id]).find(
        (it) => it.misplaced > 0 || it.actualZone !== it.preferredZone
      );
      if (misplacedItem) {
        routine.phase = 'organizing';
        routine.phaseElapsedMin = 0;
        routine.phaseDurationMin = 3.2 / profile.speedFactor;
        setStorekeeperTargetZone(sk, routine, misplacedItem.preferredZone);
        routine.visibleAction = `Reorganizando ${misplacedItem.shortName} na prateleira correta`;
      } else {
        routine.phaseElapsedMin += dt;
        if (routine.phaseElapsedMin >= 4.5) {
          routine.phaseElapsedMin = 0;
          const patrolZones: WarehouseZoneSlot[] = [
            'rack_parts',
            'rack_supplies',
            'pallet_raw',
            'picking_counter',
          ];
          const nextZone =
            patrolZones[(patrolZones.indexOf(routine.targetZone) + 1) % patrolZones.length];
          setStorekeeperTargetZone(sk, routine, nextZone);
          routine.visibleAction = `Conferindo ${WAREHOUSE_ZONE_LABELS[nextZone].toLowerCase()}`;
        }
      }
      continue;
    }

    // Execução das fases ativas do Almoxarife
    const distToTarget = Math.hypot(routine.targetX - curX, routine.targetY - curY);

    if (routine.phase === 'walking_to_dock') {
      const order = wh.inboundOrders.find((o) => o.id === routine.activeOrderId);
      if (!order) {
        clearStorekeeperTask(sk, routine);
        continue;
      }
      if (distToTarget > 0.55) continue;
      order.status = 'checking';
      routine.phase = 'checking_inbound';
      routine.phaseElapsedMin = 0;
      routine.phaseDurationMin = Math.max(1.2, order.checkRemainingMin / profile.speedFactor);
      routine.visibleAction = `Conferindo nota e lote ${order.id}`;
      continue;
    }

    if (routine.phase === 'checking_inbound') {
      const order = wh.inboundOrders.find((o) => o.id === routine.activeOrderId);
      if (!order) {
        clearStorekeeperTask(sk, routine);
        continue;
      }
      routine.phaseElapsedMin += dt;
      if (routine.phaseElapsedMin < routine.phaseDurationMin) continue;

      finalizeInboundCheckAndStage(management, order, sk, elapsedMin, emit);
      if (order.qaNotified && ctx.onInboundDamagedDetected) {
        ctx.onInboundDamagedDetected(order);
      }

      if (order.status === 'awaiting_putaway') {
        const def = getWarehouseItemDef(order.itemId);
        routine.phase = 'putting_away';
        routine.phaseElapsedMin = 0;
        routine.phaseDurationMin = Math.max(
          0.9,
          order.putawayRemainingMin / (profile.speedFactor * congestionMult)
        );
        routine.carryingItemId = order.itemId;
        routine.carryingQty = order.receivedGoodQty;
        setStorekeeperTargetZone(sk, routine, def.preferredZone);
        routine.visibleAction = `Armazenando ${def.shortName} (${order.receivedGoodQty} ${def.unitLabel})`;
      } else {
        order.assignedStorekeeperId = null;
        clearStorekeeperTask(sk, routine);
      }
      continue;
    }

    if (routine.phase === 'putting_away') {
      const order = wh.inboundOrders.find((o) => o.id === routine.activeOrderId);
      if (!order) {
        clearStorekeeperTask(sk, routine);
        continue;
      }
      if (distToTarget > 0.6) continue;
      routine.phaseElapsedMin += dt;
      if (routine.phaseElapsedMin < routine.phaseDurationMin) continue;

      completeInboundPutaway(management, order, sk, elapsedMin, emit);
      order.assignedStorekeeperId = null;
      if (isSparePartItem(order.itemId)) {
        ctx.onSparePartsArrived?.(order.itemId);
      }
      clearStorekeeperTask(sk, routine);
      continue;
    }

    if (routine.phase === 'inventory_count') {
      const req = wh.requests.find((r) => r.id === routine.activeRequestId);
      if (!req) {
        clearStorekeeperTask(sk, routine);
        continue;
      }
      if (distToTarget > 0.7) continue;
      routine.phaseElapsedMin += dt;
      req.stageElapsedMin = routine.phaseElapsedMin;
      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        const res = runPhysicalInventoryAudit(management, sk, elapsedMin);
        req.status = 'delivered';
        req.deliveredQuantity = res.divergencesFound;
        req.completedAtMin = absNow;
        req.assignedStorekeeperId = null;
        clearStorekeeperTask(sk, routine);
        emit({
          timeMin: elapsedMin,
          category: 'management',
          title: `Inventário físico concluído por ${sk.name}`,
          description:
            res.divergencesFound > 0
              ? `Foram encontradas ${res.divergencesFound} divergência(s) entre fichário e prateleira.`
              : 'Todas as contagens físicas conferem com o fichário.',
        });
      }
      continue;
    }

    if (routine.phase === 'organizing') {
      if (distToTarget > 0.6) continue;
      routine.phaseElapsedMin += dt;
      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        for (const id of WAREHOUSE_ITEM_IDS) {
          const it = wh.items[id];
          if (it.actualZone === routine.targetZone || it.preferredZone === routine.targetZone) {
            it.misplaced = 0;
            it.actualZone = it.preferredZone;
          }
        }
        clearStorekeeperTask(sk, routine);
      }
      continue;
    }

    if (routine.phase === 'searching_shelf') {
      const req = wh.requests.find((r) => r.id === routine.activeRequestId);
      if (!req) {
        clearStorekeeperTask(sk, routine);
        continue;
      }
      if (distToTarget > 0.6) continue;

      routine.phaseElapsedMin += dt;
      req.stageElapsedMin = routine.phaseElapsedMin;
      if (routine.phaseElapsedMin < routine.phaseDurationMin) continue;

      const item = wh.items[req.itemId];
      // Checa disponibilidade real
      if (!item || item.available <= 0) {
        req.status = 'backordered';
        req.assignedStorekeeperId = null;
        req.errorNote = `Sem saldo físico disponível de ${item?.shortName ?? req.itemId}.`;
        pushWarehouseAlert(management, elapsedMin, {
          severity: req.priority <= 2 ? 'urgent' : 'attention',
          kind: 'shortage',
          itemId: req.itemId,
          requestId: req.id,
          reporterEmployeeId: sk.id,
          reporterName: sk.name,
          message: `Pedido ${req.id} (${req.originLabel}) aguardando reposição de ${item?.shortName ?? req.itemId}.`,
        });
        clearStorekeeperTask(sk, routine);
        continue;
      }

      // Chance de erro do almoxarife (entregar item errado se desatento/cansado/inexperiente)
      const errRoll = deterministicRoll(absNow + req.createdAtMin * 7, sk.id.charCodeAt(sk.id.length - 1) * 19);
      const canWrongPick =
        (isSparePartItem(req.itemId) || req.itemId === 'packaging_box' || req.itemId === 'tape_roll') &&
        !req.needsRetryAfterError &&
        req.kind === 'maintenance_part';

      if (canWrongPick && errRoll < profile.errorChance) {
        const wrongItemId = pickWrongReplacementItem(req.itemId, absNow + req.quantity);
        const wrongDef = getWarehouseItemDef(wrongItemId);
        req.deliveredItemId = wrongItemId;
        req.deliveredQuantity = req.quantity;
        req.status = 'separating';
        req.stageElapsedMin = 0;
        req.stageDurationMin = 1.0 / profile.speedFactor;
        req.errorNote = `${sk.name} separou ${wrongDef.shortName} no lugar de ${item.shortName}.`;

        routine.phase = 'separating';
        routine.phaseElapsedMin = 0;
        routine.phaseDurationMin = req.stageDurationMin;
        routine.carryingItemId = wrongItemId;
        routine.carryingQty = req.quantity;
        setStorekeeperTargetZone(sk, routine, 'picking_counter');
        routine.visibleAction = `Separando ${wrongDef.shortName} para ${req.originLabel}`;
        continue;
      }

      // Separação correta
      const takenQty = reserveOrWithdrawWarehouseItem(
        management,
        req.itemId,
        req.quantity,
        req.kind === 'maintenance_part' ? 'reserve' : 'direct_withdraw',
        sk.name,
        req.originLabel,
        elapsedMin,
        sk.id
      );

      if (takenQty <= 0) {
        req.status = 'backordered';
        req.assignedStorekeeperId = null;
        clearStorekeeperTask(sk, routine);
        continue;
      }

      req.deliveredItemId = req.itemId;
      req.deliveredQuantity = takenQty;
      req.status = 'separating';
      req.stageElapsedMin = 0;
      req.stageDurationMin = Math.max(0.7, 1.0 / profile.speedFactor);

      routine.phase = 'separating';
      routine.phaseElapsedMin = 0;
      routine.phaseDurationMin = req.stageDurationMin;
      routine.carryingItemId = req.itemId;
      routine.carryingQty = takenQty;
      setStorekeeperTargetZone(
        sk,
        routine,
        req.kind === 'production_material' ? 'outbound_staging' : 'picking_counter'
      );
      routine.visibleAction = `Separando ${item.shortName} no balcão`;
      continue;
    }

    if (routine.phase === 'separating') {
      const req = wh.requests.find((r) => r.id === routine.activeRequestId);
      if (!req) {
        clearStorekeeperTask(sk, routine);
        continue;
      }
      if (distToTarget > 0.6) continue;
      routine.phaseElapsedMin += dt;
      if (routine.phaseElapsedMin < routine.phaseDurationMin) continue;

      if (req.deliveredItemId && req.deliveredItemId !== req.itemId) {
        // Entregou peça errada -> gera erro detectável na entrega / bancada
        req.status = 'error_wrong_part';
        req.assignedStorekeeperId = null;
        appendWarehouseHistory(management, elapsedMin, {
          type: 'erro',
          responsibleId: sk.id,
          responsibleName: sk.name,
          itemId: req.deliveredItemId,
          quantity: req.deliveredQuantity,
          origin: WAREHOUSE_ZONE_LABELS[routine.targetZone],
          destination: req.originLabel,
          note: req.errorNote ?? `Separado item incorreto para ${req.originLabel}.`,
        });
        pushWarehouseAlert(management, elapsedMin, {
          severity: 'urgent',
          kind: 'storekeeper_error',
          itemId: req.itemId,
          requestId: req.id,
          reporterEmployeeId: sk.id,
          reporterName: sk.name,
          message: `Erro na separação de ${req.originLabel}: veio ${getWarehouseItemDef(req.deliveredItemId).shortName} em vez de ${getWarehouseItemDef(req.itemId).shortName}.`,
        });
        clearStorekeeperTask(sk, routine);
        continue;
      }

      if (req.kind === 'production_material') {
        if (req.itemId === 'packaging_box') {
          wh.productionPackagingBuffer += req.deliveredQuantity;
        } else if (req.itemId === 'raw_material') {
          // Material sai para área de saída / abastecimento da prensa
          management.logisticsZones.lineInputRaw += req.deliveredQuantity;
        }
        req.status = 'delivered';
        req.completedAtMin = absNow;
      } else {
        req.status = 'ready_for_pickup';
      }
      req.assignedStorekeeperId = null;
      clearStorekeeperTask(sk, routine);
    }
  }

  syncWarehouseMirrors(management);
}

function assignRequestToStorekeeper(
  state: ManagementState,
  sk: EmployeeState,
  routine: StorekeeperRoutineState,
  req: WarehouseRequest,
  profile: StorekeeperProfile
): void {
  const wh = ensureWarehouseState(state);
  req.assignedStorekeeperId = sk.id;
  routine.activeRequestId = req.id;
  routine.phaseElapsedMin = 0;

  if (req.kind === 'inventory_check') {
    req.status = 'searching';
    req.stageElapsedMin = 0;
    req.stageDurationMin = Math.max(3.2, 5.5 / profile.speedFactor);
    routine.phase = 'inventory_count';
    routine.phaseDurationMin = req.stageDurationMin;
    setStorekeeperTargetZone(sk, routine, 'rack_parts');
    routine.visibleAction = 'Contando prateleiras para inventário físico';
    return;
  }

  const item = wh.items[req.itemId];
  const zone = item ? item.actualZone : getWarehouseItemDef(req.itemId).preferredZone;
  const misplacedPenalty = item && item.misplaced > 0 ? 2.4 / profile.searchSkill : 0;

  req.status = 'searching';
  req.stageElapsedMin = 0;
  req.stageDurationMin = Math.max(0.8, 1.3 / profile.speedFactor + misplacedPenalty);

  routine.phase = 'searching_shelf';
  routine.phaseDurationMin = req.stageDurationMin;
  routine.searchExtended = misplacedPenalty > 0;
  setStorekeeperTargetZone(sk, routine, zone);
  routine.visibleAction =
    misplacedPenalty > 0
      ? `Procurando ${item?.shortName ?? req.itemId} fora do lugar`
      : `Buscando ${item?.shortName ?? req.itemId} (${req.originLabel})`;
}

export function releaseStorekeeperFromTasks(
  state: ManagementState,
  employee: EmployeeState
): void {
  const wh = ensureWarehouseState(state);
  const routine = employee.storekeeperState;
  if (routine?.activeOrderId) {
    const order = wh.inboundOrders.find((o) => o.id === routine.activeOrderId);
    if (order && order.assignedStorekeeperId === employee.id) {
      order.assignedStorekeeperId = null;
      if (order.status === 'checking') order.status = 'arrived_dock';
    }
  }
  if (routine?.activeRequestId) {
    const req = wh.requests.find((r) => r.id === routine.activeRequestId);
    if (req && req.assignedStorekeeperId === employee.id && req.status !== 'delivered') {
      req.assignedStorekeeperId = null;
      req.status = 'queued';
    }
  }
  employee.storekeeperState = undefined;
  employee.carryingWarehouseItemId = null;
  employee.carryingWarehouseQty = 0;
}

