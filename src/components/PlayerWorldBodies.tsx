import React from 'react';
import {
  AUX_MACHINE_CATALOG,
  getAuxMachineDefinition,
} from '../engine/equipmentCatalog';
import {
  canPlaceMachineInHall,
  formatGridCoord,
  getOperationalHalls,
} from '../engine/factoryLayout';
import { formatShiftTime } from '../engine/formatters';
import {
  AuxMachineType,
  EquipmentTechId,
  MachineId,
  ProductResearchId,
  ResearchProjectId,
  SimulationSnapshot,
  SparePartId,
  SpecialToolId,
  WarehouseItemId,
} from '../engine/types';
import {
  BuildingIcon,
  CloseIcon,
  CogIcon,
  FileTextIcon,
  LayersIcon,
  PackageIcon,
  SlidersIcon,
  TruckIcon,
  WrenchIcon,
} from './Icons';
import {
  getContractOfferCards,
  getLabResearchCards,
  getMaintenanceBlockedDecision,
  MaintenanceBlockedDecision,
} from './playerCardFormatters';

export const money = (value: number) => `R$ ${Math.round(value).toLocaleString('pt-BR')}`;

export const SheetHeader: React.FC<{
  icon: React.ReactNode;
  title: string;
  statusText: string;
  statusColor: string;
  elapsedMin: number;
  onClose: () => void;
}> = ({ icon, title, statusText, statusColor, elapsedMin, onClose }) => (
  <div className="px-4 py-3 border-b border-[#94a3b8]/16 flex items-center justify-between gap-2">
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-10 h-10 rounded-lg bg-[#1a2434] border border-[#94a3b8]/20 flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#f3f6fa] leading-tight truncate">
          {title}
        </h2>
        <div className={`text-xs font-semibold truncate ${statusColor}`}>{statusText}</div>
      </div>
    </div>

    <div className="flex items-center gap-1.5 shrink-0">
      <span className="font-mono tabular-nums text-xs font-semibold text-[#eba030] px-1">
        {formatShiftTime(elapsedMin)}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar painel"
        className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg text-[#9aa8bb] hover:text-white hover:bg-[#1d2737] cursor-pointer"
      >
        <CloseIcon className="w-5 h-5" />
      </button>
    </div>
  </div>
);

export const BlockedMaintenanceCard: React.FC<{
  blocked: MaintenanceBlockedDecision;
  cash: number;
  onGuideCommissioning?: (machineId: MachineId) => void;
  onFollowUpCommissioning?: (machineId: MachineId) => void;
  onBuySpecialTool: (toolId: SpecialToolId) => void;
  onOutsourceTicket: (ticketId: string) => void;
  onBuySparePart: (partId: SparePartId) => void;
  onApproveWorkaround: (ticketId: string) => void;
  onClose: () => void;
}> = ({
  blocked,
  cash,
  onGuideCommissioning,
  onFollowUpCommissioning,
  onBuySpecialTool,
  onOutsourceTicket,
  onBuySparePart,
  onApproveWorkaround,
  onClose,
}) => (
  <div className="rounded-xl bg-[#271d14] border border-[#eba030]/45 p-3 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <WrenchIcon className="w-5 h-5 text-[#eba030] shrink-0" />
        <span className="text-xs font-bold text-[#fde68a] truncate">{blocked.headline}</span>
      </div>
      <span className="font-mono text-xs font-bold text-[#f3f6fa] shrink-0">
        {blocked.cost > 0 ? `${money(blocked.cost)} · ` : ''}
        {blocked.durationMin} min
      </span>
    </div>
    <div className="grid grid-cols-2 gap-2">
      {blocked.kind === 'commissioning_stalled' && (
        <>
          <button
            type="button"
            data-testid="guide-commissioning"
            onClick={() => onGuideCommissioning?.(blocked.machineId)}
            className="min-h-[42px] px-3 rounded-lg bg-[#42ba84] text-[#0c151c] text-xs font-bold cursor-pointer"
          >
            Orientar
          </button>
          <button
            type="button"
            data-testid="follow-up-commissioning"
            onClick={() => onFollowUpCommissioning?.(blocked.machineId)}
            className="min-h-[42px] px-3 rounded-lg bg-[#1e2a3b] text-[#fde68a] text-xs font-semibold cursor-pointer"
          >
            Cobrar
          </button>
        </>
      )}
      {blocked.kind === 'buy_tool' && (
        <>
          <button
            type="button"
            disabled={cash < blocked.cost}
            onClick={() => onBuySpecialTool(blocked.toolId)}
            className="min-h-[42px] px-3 rounded-lg bg-[#4ab2d4] disabled:opacity-35 text-[#0c151c] text-xs font-bold cursor-pointer"
          >
            Aprovar
          </button>
          <button
            type="button"
            data-testid="machine-outsource-btn"
            disabled={cash < blocked.outsourceCost}
            onClick={() => onOutsourceTicket(blocked.ticketId)}
            className="min-h-[42px] px-3 rounded-lg bg-[#1e2a3b] disabled:opacity-35 text-[#fde68a] text-xs font-semibold cursor-pointer"
          >
            Terceirizar
          </button>
        </>
      )}
      {blocked.kind === 'outsource_only' && (
        <>
          <button
            type="button"
            data-testid="machine-outsource-btn"
            disabled={cash < blocked.cost}
            onClick={() => onOutsourceTicket(blocked.ticketId)}
            className="min-h-[42px] px-3 rounded-lg bg-[#eba030] disabled:opacity-35 text-[#111722] text-xs font-bold cursor-pointer"
          >
            Aprovar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-3 rounded-lg bg-[#1e2a3b] text-[#cbd5e1] text-xs font-semibold cursor-pointer"
          >
            Adiar
          </button>
        </>
      )}
      {blocked.kind === 'buy_part' && (
        <>
          <button
            type="button"
            disabled={cash < blocked.cost}
            onClick={() => onBuySparePart(blocked.partId)}
            className="min-h-[42px] px-3 rounded-lg bg-[#eba030] disabled:opacity-35 text-[#111722] text-xs font-bold cursor-pointer"
          >
            Comprar
          </button>
          <button
            type="button"
            data-testid="machine-workaround-btn"
            disabled={!blocked.workaroundAvailable}
            onClick={() => onApproveWorkaround(blocked.ticketId)}
            className="min-h-[42px] px-3 rounded-lg bg-[#1e2a3b] disabled:opacity-35 text-[#fde68a] text-xs font-semibold cursor-pointer"
          >
            Provisório
          </button>
        </>
      )}
    </div>
  </div>
);

export const PlayerAuxMachineBody: React.FC<{
  auxMachineId: string;
  snapshot: SimulationSnapshot;
  onMaintainAuxMachine: (auxId: string) => void;
  onBuySparePart: (partId: SparePartId) => void;
  onBuySpecialTool: (toolId: SpecialToolId) => void;
  onApproveWorkaround: (ticketId: string) => void;
  onOutsourceTicket: (ticketId: string) => void;
  onClose: () => void;
}> = ({
  auxMachineId,
  snapshot,
  onMaintainAuxMachine,
  onBuySparePart,
  onBuySpecialTool,
  onApproveWorkaround,
  onOutsourceTicket,
  onClose,
}) => {
  const aux = snapshot.management.installedAuxMachines.find((m) => m.id === auxMachineId);
  if (!aux) return null;
  const def = getAuxMachineDefinition(aux.type);
  const blocked = getMaintenanceBlockedDecision(undefined, aux.id, snapshot);

  return (
    <>
      <SheetHeader
        icon={<CogIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title={`${aux.code} · ${def.shortName}`}
        statusText={
          aux.installRemainingMin > 0
            ? `Instalando · ${Math.ceil(aux.installRemainingMin)} min`
            : aux.status === 'RUNNING'
              ? 'Operando'
              : 'Atenção no setor'
        }
        statusColor={aux.status === 'RUNNING' ? 'text-[#42ba84]' : 'text-[#eba030]'}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />
      <div className="p-4 space-y-3">
        {blocked ? (
          <BlockedMaintenanceCard
            blocked={blocked}
            cash={snapshot.management.cash}
            onBuySpecialTool={onBuySpecialTool}
            onOutsourceTicket={onOutsourceTicket}
            onBuySparePart={onBuySparePart}
            onApproveWorkaround={onApproveWorkaround}
            onClose={onClose}
          />
        ) : (
          <button
            type="button"
            onClick={() => onMaintainAuxMachine(aux.id)}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <WrenchIcon className="w-5 h-5" />
            <span>
              Manutenção · {money(def.maintenanceCost)} · {def.maintenanceMinutes} min
            </span>
          </button>
        )}
      </div>
    </>
  );
};

export const PlayerRawStockBody: React.FC<{
  snapshot: SimulationSnapshot;
  onBuyWarehouseSupply: (itemId: WarehouseItemId, packCount?: number) => void;
  onClose: () => void;
}> = ({ snapshot, onBuyWarehouseSupply, onClose }) => {
  const wh = snapshot.management.warehouse;
  const raw = Math.round(wh?.items.raw_material.physical ?? snapshot.management.rawMaterial);
  const boxes = Math.round(wh?.items.packaging_box?.physical ?? 0);
  const tape = Math.round(wh?.items.tape_roll?.physical ?? snapshot.factoryIssues.spareTapeRolls);

  return (
    <>
      <SheetHeader
        icon={<LayersIcon className="w-5 h-5 text-[#2dd4bf]" />}
        title="Almoxarifado"
        statusText={raw <= 18 ? 'Estoque baixo' : 'Abastecido'}
        statusColor={raw <= 18 ? 'text-[#eba030]' : 'text-[#42ba84]'}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />
      <div className="p-4 space-y-3" data-testid="warehouse-sheet">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[#182231] border border-[#94a3b8]/16 p-3 text-center">
            <div className="text-xs text-[#9aa8bb]">Matéria</div>
            <div className="font-mono text-lg font-bold text-[#4ab2d4]">{raw}</div>
          </div>
          <div className="rounded-xl bg-[#182231] border border-[#94a3b8]/16 p-3 text-center">
            <div className="text-xs text-[#9aa8bb]">Caixas</div>
            <div className="font-mono text-lg font-bold text-[#70d4a6]">{boxes}</div>
          </div>
          <div className="rounded-xl bg-[#182231] border border-[#94a3b8]/16 p-3 text-center">
            <div className="text-xs text-[#9aa8bb]">Fita</div>
            <div className="font-mono text-lg font-bold text-[#fde68a]">{tape}</div>
          </div>
        </div>
        <button
          type="button"
          data-testid="warehouse-buy-raw_material"
          disabled={snapshot.management.cash < 560}
          onClick={() => onBuyWarehouseSupply('raw_material', 1)}
          className="w-full min-h-[48px] px-4 rounded-xl bg-[#eba030] hover:bg-[#f4ae42] disabled:opacity-35 text-[#111722] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
        >
          <PackageIcon className="w-5 h-5" />
          <span>Comprar lote de matéria · R$ 560 · 15 min</span>
        </button>
      </div>
    </>
  );
};

export const PlayerDockBody: React.FC<{
  snapshot: SimulationSnapshot;
  onSignContract?: (offerId: string) => void;
  onDeclineContract?: (offerId: string) => void;
  onClose: () => void;
}> = ({ snapshot, onSignContract, onDeclineContract, onClose }) => {
  const m = snapshot.management;
  const offers = getContractOfferCards(m);

  return (
    <>
      <SheetHeader
        icon={<TruckIcon className="w-5 h-5 text-[#42ba84]" />}
        title="Doca e Contratos"
        statusText={
          m.trip.active
            ? `Caminhão em rota · ${Math.max(1, Math.ceil(m.trip.remainingMin))} min`
            : `${m.finishedGoods} caixas prontas · Rota automática`
        }
        statusColor={m.trip.active ? 'text-[#eba030]' : 'text-[#42ba84]'}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-4 space-y-2.5" data-testid="dock-contracts-sheet">
        {offers.length === 0 ? (
          <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 p-3.5 flex items-center gap-3 text-xs text-[#cbd5e1]">
            <TruckIcon className="w-6 h-6 text-[#4ab2d4] shrink-0" />
            <span>Sem propostas novas no momento. Frota operando automaticamente.</span>
          </div>
        ) : (
          offers.map((offer) => (
            <div
              key={offer.id}
              data-testid={`contract-offer-${offer.id}`}
              className="rounded-xl bg-[#17202e] border border-[#94a3b8]/18 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileTextIcon className="w-5 h-5 text-[#eba030] shrink-0" />
                  <span className="text-xs font-bold text-[#f3f6fa] truncate">{offer.headline}</span>
                </div>
                <span className="font-mono text-xs font-bold text-[#42ba84] shrink-0">
                  {money(offer.revenue)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid={`accept-contract-${offer.id}`}
                  onClick={() => onSignContract?.(offer.id)}
                  className="min-h-[40px] px-3 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold cursor-pointer"
                >
                  Aceitar · {offer.deadlineLabel}
                </button>
                <button
                  type="button"
                  data-testid={`decline-contract-${offer.id}`}
                  onClick={() => onDeclineContract?.(offer.id)}
                  className="min-h-[40px] px-3 rounded-lg bg-[#1e2a3b] hover:bg-[#29384e] text-[#cbd5e1] text-xs font-semibold cursor-pointer"
                >
                  Recusar
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
};

export const PlayerFacilityBody: React.FC<{
  facilityId: string;
  snapshot: SimulationSnapshot;
  onResolveFacilityIssue: (facilityId: string) => void;
  onSignContract?: (offerId: string) => void;
  onDeclineContract?: (offerId: string) => void;
  onStartResearch?: (project: ResearchProjectId) => void;
  onStartProductResearch?: (project: ProductResearchId) => void;
  onStartEquipmentTechResearch?: (techId: EquipmentTechId) => void;
  onClose: () => void;
}> = ({
  facilityId,
  snapshot,
  onResolveFacilityIssue,
  onSignContract,
  onDeclineContract,
  onStartResearch,
  onStartProductResearch,
  onStartEquipmentTechResearch,
  onClose,
}) => {
  const facility = snapshot.management.facilities.find((f) => f.id === facilityId);
  if (!facility) return null;

  if (facility.type === 'loading_dock') {
    return (
      <PlayerDockBody
        snapshot={snapshot}
        onSignContract={onSignContract}
        onDeclineContract={onDeclineContract}
        onClose={onClose}
      />
    );
  }

  const isLab = facility.type === 'research_office' || facility.type === 'rd_lab';
  const labCards = isLab ? getLabResearchCards(snapshot.management) : [];
  const hasIssue = Boolean(facility.issue) && facility.repairRemainingMin <= 0;

  return (
    <>
      <SheetHeader
        icon={<BuildingIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title={facility.name}
        statusText={
          facility.constructionRemainingMin > 0
            ? `Em obra · ${Math.ceil(facility.constructionRemainingMin)} min`
            : hasIssue
              ? 'Requer manutenção'
              : 'Operacional'
        }
        statusColor={hasIssue ? 'text-[#f87171]' : 'text-[#42ba84]'}
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-4 space-y-2.5" data-testid="facility-sheet">
        {hasIssue && (
          <button
            type="button"
            disabled={snapshot.management.cash < 300}
            onClick={() => onResolveFacilityIssue(facility.id)}
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#eba030] disabled:opacity-35 text-[#111722] text-xs font-bold cursor-pointer"
          >
            Reparar setor · R$ 300 · 15 min
          </button>
        )}

        {isLab && labCards.length > 0 ? (
          <div className="space-y-2" data-testid="lab-research-cards">
            {labCards.map((card) => (
              <div
                key={card.id}
                className="rounded-xl bg-[#17202e] border border-[#94a3b8]/18 p-3 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <SlidersIcon className="w-5 h-5 text-[#4ab2d4] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#f3f6fa] truncate">{card.title}</div>
                    <div className="font-mono text-xs text-[#9aa8bb]">
                      {card.cost > 0 ? `${money(card.cost)} · ` : ''}
                      {card.durationMin} min
                    </div>
                  </div>
                </div>
                {card.active ? (
                  <span className="px-3 py-1.5 rounded-lg bg-[#163127] text-[#42ba84] text-xs font-bold shrink-0">
                    Ativa
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(card.lockedReason) || snapshot.management.cash < card.cost}
                    onClick={() => {
                      if (card.kind === 'product') {
                        onStartProductResearch?.(card.projectId as ProductResearchId);
                      } else if (card.kind === 'tech') {
                        onStartEquipmentTechResearch?.(card.projectId as EquipmentTechId);
                      } else {
                        onStartResearch?.(card.projectId as ResearchProjectId);
                      }
                    }}
                    className="min-h-[38px] px-3 rounded-lg bg-[#4ab2d4] hover:bg-[#66c2e0] disabled:opacity-35 text-[#0c151c] text-xs font-bold cursor-pointer shrink-0"
                  >
                    {card.lockedReason ?? 'Iniciar'}
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 px-3.5 py-3 text-xs text-[#cbd5e1]">
            Setor em funcionamento automático.
          </div>
        )}
      </div>
    </>
  );
};

export const PlayerHallSlotBody: React.FC<{
  hallId: string;
  wingIndex: number;
  gridX: number;
  gridY: number;
  snapshot: SimulationSnapshot;
  onBuyAuxMachine: (
    type: AuxMachineType,
    placement?: { hallId: string; gridX: number; gridY: number }
  ) => void;
  onClose: () => void;
}> = ({ hallId, wingIndex, gridX, gridY, snapshot, onBuyAuxMachine, onClose }) => {
  const m = snapshot.management;
  const hall = getOperationalHalls(m.facilities).find((h) => h.id === hallId);
  const options = AUX_MACHINE_CATALOG.slice(0, 3);

  return (
    <>
      <SheetHeader
        icon={<LayersIcon className="w-5 h-5 text-[#4ab2d4]" />}
        title={`Ala ${wingIndex + 1} · ${formatGridCoord(gridX, gridY)}`}
        statusText="Escolher equipamento"
        statusColor="text-[#42ba84]"
        elapsedMin={snapshot.elapsedMin}
        onClose={onClose}
      />

      <div className="p-4 space-y-2">
        {options.map((def) => {
          const fits = hall
            ? canPlaceMachineInHall(
                hall,
                m.installedAuxMachines,
                gridX,
                gridY,
                def.footprintW,
                def.footprintH
              )
            : false;
          const canBuy = fits && m.cash >= def.cost;
          return (
            <button
              key={def.type}
              type="button"
              data-testid={`slot-install-${def.type}`}
              disabled={!canBuy}
              onClick={() => onBuyAuxMachine(def.type, { hallId, gridX, gridY })}
              className="w-full min-h-[48px] px-3 rounded-xl bg-[#17202e] hover:bg-[#1f2b3d] disabled:opacity-40 border border-[#94a3b8]/18 flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CogIcon className="w-5 h-5 text-[#eba030] shrink-0" />
                <span className="text-xs font-bold text-[#f3f6fa] truncate">{def.shortName}</span>
              </div>
              <span className="font-mono text-xs font-bold text-[#eba030] shrink-0">
                {money(def.cost)} · {def.installMinutes} min
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
};
