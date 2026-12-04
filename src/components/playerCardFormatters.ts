import {
  EQUIPMENT_TECH_PROJECTS,
  getAuxMachineDefinition,
  getEquipmentTechDefinition,
  getMachineModel,
  getProductResearchDefinition,
  OPERATIONAL_RESEARCH_PROJECTS,
  PRODUCT_RESEARCH_PROJECTS,
} from '../engine/equipmentCatalog';
import {
  getExpansionCost,
  getExpansionDuration,
  MAX_EXPANSION_LEVEL,
} from '../engine/factoryLayout';
import {
  FACILITY_DEFINITIONS,
  getFacilityDefinition,
  getProductDefinition,
  STAFF_ROLE_DEFINITIONS,
} from '../engine/factoryManagement';
import { formatShiftTime } from '../engine/formatters';
import {
  getSpecialToolDefinition,
  getSparePartDefinition,
} from '../engine/maintenanceSystem';
import {
  EquipmentTechId,
  FacilityType,
  MachineId,
  ManagementState,
  ManagerProposal,
  ManagerProposalKind,
  ProductResearchId,
  ResearchProjectId,
  SimulationSnapshot,
  SparePartId,
  SpecialToolId,
} from '../engine/types';

export function countWords(text: string): number {
  const cleaned = text
    .replace(/[·•—–|()[\]/]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function truncateToWords(text: string, maxWords: number): string {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length <= maxWords) return tokens.join(' ');
  return tokens.slice(0, maxWords).join(' ');
}

export interface CondensedProposalCard {
  headline: string;
  costLabel: string;
  durationLabel: string;
  kind: ManagerProposalKind;
  isFinancing: boolean;
}

export function formatMoneyShort(value: number): string {
  return `R$ ${Math.round(value).toLocaleString('pt-BR')}`;
}

export function condenseProposalCard(proposal: ManagerProposal): CondensedProposalCard {
  const a = proposal.action;
  let headline = proposal.title;
  let durationMin = 15;
  let isFinancing = false;

  switch (a.kind) {
    case 'machine_upgrade': {
      const model = getMachineModel(a.modelId);
      headline = `Trocar máquina por ${model.code}?`;
      durationMin = model.installMinutes;
      break;
    }
    case 'aux_machine': {
      const aux = getAuxMachineDefinition(a.auxType);
      headline = `Instalar ${aux.shortName} no galpão?`;
      durationMin = aux.installMinutes;
      break;
    }
    case 'build_facility': {
      const fac = getFacilityDefinition(a.facilityType);
      headline = `Construir ${fac?.name ?? 'nova sala'}?`;
      durationMin = fac?.buildMinutes ?? 60;
      break;
    }
    case 'expand_factory': {
      headline = `Expandir fábrica para Ala ${a.targetLevel + 1}?`;
      durationMin = getExpansionDuration(a.targetLevel);
      break;
    }
    case 'large_contract': {
      headline = truncateToWords(proposal.title, 7);
      if (!headline.endsWith('?')) headline = `${headline}?`;
      durationMin = 120;
      break;
    }
    case 'product_research': {
      const prod = getProductResearchDefinition(a.projectId);
      headline = `Pesquisar ${prod.shortName}?`;
      durationMin = Math.max(45, prod.pointsRequired * 2);
      break;
    }
    case 'tech_research': {
      const tech = getEquipmentTechDefinition(a.techId);
      headline = `Pesquisar ${tech.shortName}?`;
      durationMin = Math.max(60, tech.pointsRequired * 2);
      break;
    }
    case 'financing': {
      isFinancing = true;
      headline = `Crédito de ${formatMoneyShort(a.principal)} (${a.days}d)?`;
      durationMin = 5;
      break;
    }
    case 'replace_manager': {
      const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === a.role);
      headline = `Substituir ${roleDef?.name ?? 'gestor'} do setor?`;
      durationMin = 30;
      break;
    }
    case 'hire_key_role': {
      const roleDef = STAFF_ROLE_DEFINITIONS.find((r) => r.role === a.role);
      headline = `Contratar ${roleDef?.name ?? 'profissional'} (T${a.shift})?`;
      durationMin = 15;
      break;
    }
    case 'special_tool': {
      const tool = getSpecialToolDefinition(a.toolId);
      headline = `Comprar ${tool.name}?`;
      durationMin = 10;
      break;
    }
  }

  headline = truncateToWords(headline, 10);

  return {
    headline,
    costLabel: isFinancing
      ? `+${formatMoneyShort((a as { principal: number }).principal)}`
      : proposal.cost > 0
        ? formatMoneyShort(proposal.cost)
        : 'R$ 0',
    durationLabel: `${Math.max(1, Math.round(durationMin))} min`,
    kind: proposal.kind,
    isFinancing,
  };
}

export interface CashFlowSummary {
  inflow: number;
  outflow: number;
  balance: number;
  trend: 'up' | 'down' | 'flat';
}

export function formatCashFlowSummary(management: ManagementState): CashFlowSummary {
  const inflow = Math.round(management.totalRevenue);
  const outflow = Math.round(management.totalExpenses);
  const balance = Math.round(management.cash);
  const recentWindow = management.ledger.slice(-8);
  const recentDelta = recentWindow.reduce((sum, entry) => sum + entry.amount, 0);
  const net = recentWindow.length > 0 ? recentDelta : inflow - outflow;
  const trend: CashFlowSummary['trend'] = net > 25 ? 'up' : net < -25 ? 'down' : 'flat';
  return { inflow, outflow, balance, trend };
}

export interface LabResearchCard {
  id: string;
  kind: 'operational' | 'product' | 'tech';
  projectId: ResearchProjectId | ProductResearchId | EquipmentTechId;
  title: string;
  cost: number;
  durationMin: number;
  active: boolean;
  lockedReason?: string;
}

export function getLabResearchCards(management: ManagementState): LabResearchCard[] {
  const cards: LabResearchCard[] = [];
  const hasRdLab = management.facilities.some(
    (f) => f.type === 'rd_lab' && f.constructionRemainingMin <= 0
  );

  for (const proj of PRODUCT_RESEARCH_PROJECTS) {
    if (management.completedProductResearch.includes(proj.id)) continue;
    const isActive = management.activeProductResearch === proj.id;
    const needsLab = proj.requiresFacility === 'rd_lab' && !hasRdLab;
    cards.push({
      id: `prod:${proj.id}`,
      kind: 'product',
      projectId: proj.id,
      title: truncateToWords(proj.shortName, 4),
      cost: proj.cost,
      durationMin: Math.max(40, proj.pointsRequired * 2),
      active: isActive,
      lockedReason: needsLab ? 'Requer P&D' : undefined,
    });
  }

  for (const tech of EQUIPMENT_TECH_PROJECTS) {
    if (management.completedTechResearch.includes(tech.id)) continue;
    const isActive = management.activeTechResearch === tech.id;
    const needsLab = tech.requiresFacility === 'rd_lab' && !hasRdLab;
    const needsPrereq =
      tech.prerequisiteTech && !management.completedTechResearch.includes(tech.prerequisiteTech);
    cards.push({
      id: `tech:${tech.id}`,
      kind: 'tech',
      projectId: tech.id,
      title: truncateToWords(tech.shortName, 4),
      cost: tech.cost,
      durationMin: Math.max(45, tech.pointsRequired * 2),
      active: isActive,
      lockedReason: needsLab ? 'Requer P&D' : needsPrereq ? 'Requer anterior' : undefined,
    });
  }

  for (const op of OPERATIONAL_RESEARCH_PROJECTS) {
    if (management.completedResearch.includes(op.id)) continue;
    if (cards.length >= 3) break;
    cards.push({
      id: `op:${op.id}`,
      kind: 'operational',
      projectId: op.id,
      title: truncateToWords(op.name, 4),
      cost: 0,
      durationMin: 60,
      active: management.activeResearch === op.id,
    });
  }

  // Keep active item first, max 3 cards
  return cards
    .sort((a, b) => Number(b.active) - Number(a.active))
    .slice(0, 3);
}

export interface ContractOfferCard {
  id: string;
  headline: string;
  units: number;
  revenue: number;
  deadlineLabel: string;
}

export function getContractOfferCards(management: ManagementState): ContractOfferCard[] {
  return (management.offers ?? []).slice(0, 3).map((offer) => {
    const product = getProductDefinition(offer.productId);
    const totalRevenue = Math.round(offer.units * offer.unitPrice);
    const shortPartner = truncateToWords(offer.partner, 2);
    const shortProd = truncateToWords(product.name, 2);
    return {
      id: offer.id,
      headline: truncateToWords(`${shortPartner} · ${shortProd} (${offer.units} un.)`, 8),
      units: offer.units,
      revenue: totalRevenue,
      deadlineLabel: formatShiftTime(offer.deadlineMin % 480),
    };
  });
}

export interface FacilityBuildOptionCard {
  type: FacilityType;
  name: string;
  cost: number;
  buildMinutes: number;
  lockedReason?: string;
}

export interface ExpansionPreviewCardData {
  canExpand: boolean;
  isExpanding: boolean;
  remainingMin: number;
  nextLevel: number;
  wingLabel: string;
  cost: number;
  durationMin: number;
  facilities: FacilityBuildOptionCard[];
}

export function getExpansionPreviewCard(
  management: ManagementState
): ExpansionPreviewCardData {
  const nextLevel = management.expansionLevel + 1;
  const canExpand =
    management.expansionLevel < MAX_EXPANSION_LEVEL &&
    management.expansionRemainingMin <= 0;
  const isExpanding = management.expansionRemainingMin > 0;
  const ownedTypes = new Set(management.facilities.map((f) => f.type));

  const priorityTypes: FacilityType[] = [
    'production_hall',
    'warehouse',
    'rd_lab',
    'research_office',
    'loading_dock',
    'cafeteria',
    'rest_area',
    'quality_lab',
  ];

  const availableFacilities: FacilityBuildOptionCard[] = [];
  for (const type of priorityTypes) {
    if (availableFacilities.length >= 3) break;
    if (type !== 'production_hall' && ownedTypes.has(type)) continue;
    const def = FACILITY_DEFINITIONS.find((f) => f.type === type);
    if (!def) continue;
    const needsExpansion = management.expansionLevel < def.expansionRequired;
    availableFacilities.push({
      type: def.type,
      name: truncateToWords(def.name, 4),
      cost: def.cost,
      buildMinutes: def.buildMinutes,
      lockedReason: needsExpansion ? `Ala ${def.expansionRequired + 1}` : undefined,
    });
  }

  return {
    canExpand,
    isExpanding,
    remainingMin: Math.max(0, Math.ceil(management.expansionRemainingMin)),
    nextLevel,
    wingLabel: `Ala ${nextLevel + 1}`,
    cost: getExpansionCost(nextLevel),
    durationMin: getExpansionDuration(nextLevel),
    facilities: availableFacilities,
  };
}

export type MaintenanceBlockedDecision =
  | {
      kind: 'commissioning_stalled';
      machineId: MachineId;
      headline: string;
      cost: number;
      durationMin: number;
    }
  | {
      kind: 'buy_tool';
      ticketId: string;
      toolId: SpecialToolId;
      headline: string;
      cost: number;
      outsourceCost: number;
      durationMin: number;
    }
  | {
      kind: 'outsource_only';
      ticketId: string;
      headline: string;
      cost: number;
      durationMin: number;
    }
  | {
      kind: 'buy_part';
      ticketId: string;
      partId: SparePartId;
      headline: string;
      cost: number;
      workaroundAvailable: boolean;
      durationMin: number;
    };

export function getMaintenanceBlockedDecision(
  machineId: MachineId | undefined,
  auxMachineId: string | undefined,
  snapshot: SimulationSnapshot
): MaintenanceBlockedDecision | null {
  if (machineId) {
    const machine = snapshot.machines[machineId];
    if (machine?.commissioningStalled) {
      return {
        kind: 'commissioning_stalled',
        machineId,
        headline: 'Operador travou na calibração',
        cost: 0,
        durationMin: 3,
      };
    }
  }

  const activeTicket = snapshot.management.maintenanceTickets.find(
    (t) =>
      ((machineId && t.machineId === machineId) ||
        (auxMachineId && t.auxMachineId === auxMachineId)) &&
      t.stage !== 'released' &&
      t.stage !== 'aborted_false_alarm'
  );

  if (!activeTicket) return null;

  if (activeTicket.stage === 'awaiting_qualification') {
    const outsourceCost =
      activeTicket.requiredToolId ||
      activeTicket.requiredCertification ||
      activeTicket.targetKind === 'aux'
        ? 1150
        : 650;

    if (
      activeTicket.requiredToolId &&
      !snapshot.management.ownedSpecialTools.includes(activeTicket.requiredToolId)
    ) {
      const tool = getSpecialToolDefinition(activeTicket.requiredToolId);
      return {
        kind: 'buy_tool',
        ticketId: activeTicket.id,
        toolId: tool.id,
        headline: truncateToWords(`Comprar ${tool.name}?`, 6),
        cost: tool.cost,
        outsourceCost,
        durationMin: 15,
      };
    }

    return {
      kind: 'outsource_only',
      ticketId: activeTicket.id,
      headline: 'Terceirizar reparo bloqueado?',
      cost: outsourceCost,
      durationMin: 25,
    };
  }

  if (activeTicket.stage === 'awaiting_parts') {
    const missingPart = activeTicket.requiredParts.find(
      (r) => (snapshot.management.spareParts[r.partId] ?? 0) < r.qty
    );
    if (missingPart) {
      const def = getSparePartDefinition(missingPart.partId);
      return {
        kind: 'buy_part',
        ticketId: activeTicket.id,
        partId: missingPart.partId,
        headline: truncateToWords(`Comprar ${def.shortName} ×${def.packQty}?`, 6),
        cost: def.unitCost * def.packQty,
        workaroundAvailable: activeTicket.workaroundAvailable,
        durationMin: 10,
      };
    }
  }

  return null;
}
