import React from 'react';
import { ExpansionPlotDirection } from '../canvas/factoryRenderer';
import { getProductDefinition } from '../engine/factoryManagement';
import { formatShiftTime } from '../engine/formatters';
import { FacilityType, ManagementState, OrderState } from '../engine/types';
import {
  BuildingIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  CoinIcon,
  LockIcon,
  PackageIcon,
  TruckIcon,
  WalletIcon,
  WingExpandIcon,
} from './Icons';
import {
  formatCashFlowSummary,
  formatMoneyShort,
  getExpansionPreviewCard,
} from './playerCardFormatters';
import {
  getActionBlockState,
  getExpansionActionState,
} from './progressionFlags';

export type WorldCardState =
  | { kind: 'accounting' }
  | { kind: 'order' }
  | { kind: 'structure'; direction: ExpansionPlotDirection };

interface WorldActionCardProps {
  card: WorldCardState;
  management: ManagementState;
  orders?: OrderState[];
  goodPacked?: number;
  dockUnlocked?: boolean;
  onExpand: () => void;
  onBuildFacility: (type: FacilityType) => void;
  onOpenDock?: () => void;
  onClose: () => void;
}

export const WorldActionCard: React.FC<WorldActionCardProps> = ({
  card,
  management,
  orders = [],
  goodPacked = 0,
  dockUnlocked = false,
  onExpand,
  onBuildFacility,
  onOpenDock,
  onClose,
}) => {
  const initialCapital =
    management.ledger.find((e) => e.category === 'capital')?.amount ?? 18000;
  const firstOrder = orders[0];
  const unitPrice = getProductDefinition(management.currentProduct).unitPrice;
  const firstOrderEstimatedSale = firstOrder
    ? Math.round(firstOrder.targetUnits * unitPrice)
    : 0;
  const firstSaleRevenue =
    firstOrder?.saleRevenue ??
    (management.totalRevenue > 0 ? Math.round(management.totalRevenue) : null);

  if (card.kind === 'accounting') {
    const summary = formatCashFlowSummary(management);
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Caixa da fábrica"
        data-testid="accounting-summary-card"
        className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 bg-[#080c12]/65"
      >
        <div className="w-full max-w-sm rounded-2xl bg-[#121925] border border-[#94a3b8]/28 shadow-[0_20px_56px_rgba(0,0,0,0.68)] p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#1a2434] flex items-center justify-center">
                <WalletIcon className="w-5 h-5 text-[#eba030]" />
              </div>
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#f3f6fa]">
                  Orçamento e Caixa
                </h2>
                <div className="text-xs font-semibold text-[#9aa8bb]">
                  Saldo inicial: {formatMoneyShort(initialCapital)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar caixa"
              className="min-h-[40px] min-w-[40px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#16231e] border border-[#42ba84]/30 p-3 flex flex-col items-center text-center gap-1">
              <ChevronUpIcon className="w-5 h-5 text-[#42ba84]" />
              <div className="text-xs font-semibold text-[#9aa8bb]">Entrou</div>
              <div className="font-mono tabular-nums text-sm font-bold text-[#42ba84]">
                {formatMoneyShort(summary.inflow)}
              </div>
            </div>

            <div className="rounded-xl bg-[#261a1d] border border-[#f87171]/30 p-3 flex flex-col items-center text-center gap-1">
              <ChevronDownIcon className="w-5 h-5 text-[#f87171]" />
              <div className="text-xs font-semibold text-[#9aa8bb]">Saiu</div>
              <div className="font-mono tabular-nums text-sm font-bold text-[#f87171]">
                {formatMoneyShort(summary.outflow)}
              </div>
            </div>

            <div className="rounded-xl bg-[#182130] border border-[#eba030]/35 p-3 flex flex-col items-center text-center gap-1">
              <WalletIcon className="w-5 h-5 text-[#eba030]" />
              <div className="text-xs font-semibold text-[#9aa8bb]">Saldo</div>
              <div className="font-mono tabular-nums text-sm font-bold text-[#eba030]">
                {formatMoneyShort(summary.balance)}
              </div>
            </div>
          </div>

          <div
            data-testid="first-sale-financial-outcome"
            className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
          >
            <span className="font-semibold text-[#cbd5e1]">
              {firstSaleRevenue !== null ? '1ª venda concluída' : '1ª venda prevista (#104)'}
            </span>
            <span
              className={`font-mono font-bold ${
                firstSaleRevenue !== null ? 'text-[#42ba84]' : 'text-[#fde68a]'
              }`}
            >
              +{formatMoneyShort(firstSaleRevenue ?? firstOrderEstimatedSale)}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (card.kind === 'order') {
    const activeOrder =
      orders.find((o) => o.completedAtMin === null) ?? orders[orders.length - 1] ?? firstOrder;
    const delivered = activeOrder
      ? Math.max(
          0,
          Math.min(
            activeOrder.targetUnits,
            goodPacked - (activeOrder.cumulativeThreshold - activeOrder.targetUnits)
          )
        )
      : goodPacked;
    const target = activeOrder?.targetUnits ?? 40;
    const remaining = Math.max(0, target - delivered);
    const deadlineText = activeOrder ? formatShiftTime(activeOrder.deadlineMin) : '12:30';
    const orderDone = activeOrder?.completedAtMin !== null && activeOrder !== undefined;
    const orderSaleValue =
      activeOrder?.saleRevenue ??
      Math.round(target * unitPrice);

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Meta comercial do pedido"
        data-testid="order-commercial-card"
        className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 bg-[#080c12]/65"
      >
        <div className="w-full max-w-sm rounded-2xl bg-[#121925] border border-[#42ba84]/40 shadow-[0_20px_56px_rgba(0,0,0,0.68)] p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#132922] flex items-center justify-center">
                <PackageIcon className="w-5 h-5 text-[#42ba84]" />
              </div>
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#f3f6fa]">
                  {activeOrder?.name ?? 'Pedido #104'}
                </h2>
                <div className="text-xs font-semibold text-[#9aa8bb]">
                  Prazo de entrega: {deadlineText}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar meta comercial"
              className="min-h-[40px] min-w-[40px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 p-2.5 text-center">
              <div className="text-xs font-semibold text-[#9aa8bb]">Meta</div>
              <div className="font-mono text-base font-bold text-[#f3f6fa]">{target} un.</div>
            </div>
            <div className="rounded-xl bg-[#16231e] border border-[#42ba84]/30 p-2.5 text-center">
              <div className="text-xs font-semibold text-[#9aa8bb]">Produzido</div>
              <div className="font-mono text-base font-bold text-[#42ba84]">{delivered}</div>
            </div>
            <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 p-2.5 text-center">
              <div className="text-xs font-semibold text-[#9aa8bb]">Faltam</div>
              <div className="font-mono text-base font-bold text-[#eba030]">{remaining}</div>
            </div>
          </div>

          <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/16 p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#9aa8bb]">Saldo inicial / atual</span>
              <span className="font-mono font-bold text-[#f3f6fa]">
                {formatMoneyShort(initialCapital)} → {formatMoneyShort(management.cash)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#9aa8bb]">
                {orderDone ? 'Resultado da venda' : 'Receita ao concluir'}
              </span>
              <span className="font-mono font-bold text-[#42ba84]">
                +{formatMoneyShort(orderSaleValue)}
              </span>
            </div>
          </div>

          {dockUnlocked && onOpenDock && (
            <button
              type="button"
              data-testid="order-open-dock-btn"
              onClick={() => {
                onClose();
                onOpenDock();
              }}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <TruckIcon className="w-4 h-4" />
              <span>Abrir Doca e Contratos</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const preview = getExpansionPreviewCard(management);
  const actionState = getExpansionActionState(management, card.direction);
  const isSupportPlot = !actionState.isWingExpansion;
  const cashShort = !isSupportPlot && actionState.blockReason === 'cash';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Obra no terreno"
      data-testid="structure-preview-card"
      data-plot-direction={card.direction}
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 bg-[#080c12]/65"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#121925] border border-[#eba030]/40 shadow-[0_20px_56px_rgba(0,0,0,0.68)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#1a2434] flex items-center justify-center">
              {isSupportPlot ? (
                <BuildingIcon className="w-5 h-5 text-[#4ab2d4]" />
              ) : (
                <WingExpandIcon className="w-5 h-5 text-[#eba030]" />
              )}
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#f3f6fa] leading-tight">
                {isSupportPlot ? 'Construir setor' : `Ampliar para ${preview.wingLabel}`}
              </h2>
              <div className="text-xs font-semibold text-[#9aa8bb]">
                {isSupportPlot ? 'Lote de apoio' : 'Lote Leste · Nova ala'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Adiar obra"
            className="min-h-[40px] min-w-[40px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Prévia visual da obra (distinção entre ampliação Leste e construção de setor) */}
        <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/18 p-3 flex items-center justify-between gap-4">
          {isSupportPlot ? (
            <svg
              viewBox="0 0 120 72"
              className="w-28 h-16 shrink-0"
              role="img"
              aria-label="Prévia de setor de apoio"
            >
              <polygon points="60,10 104,28 60,46 16,28" fill="#0284c7" stroke="#f8fafc" strokeWidth="1.5" />
              <polygon points="16,28 60,46 60,64 16,46" fill="#0369a1" stroke="#f8fafc" strokeWidth="1.2" />
              <polygon points="104,28 60,46 60,64 104,46" fill="#1e293b" stroke="#f8fafc" strokeWidth="1.2" />
              <rect x="50" y="21" width="20" height="12" rx="2" fill="#bae6fd" opacity="0.9" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 120 72"
              className="w-28 h-16 shrink-0"
              role="img"
              aria-label="Prévia da ampliação Leste"
            >
              <polygon points="44,12 80,26 44,40 8,26" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
              <polygon points="78,16 114,30 78,44 42,30" fill="#d97706" stroke="#f8fafc" strokeWidth="1.5" />
              <polygon points="42,30 78,44 78,62 42,48" fill="#b45309" stroke="#f8fafc" strokeWidth="1.2" />
              <polygon points="114,30 78,44 78,62 114,48" fill="#0284c7" stroke="#f8fafc" strokeWidth="1.2" />
              <path d="M50,24 L74,30 M68,25 L75,30 L68,34" stroke="#fef3c7" strokeWidth="2.2" fill="none" />
            </svg>
          )}
          <div className="flex-1 text-right space-y-1">
            {!isSupportPlot ? (
              <>
                <div
                  className={`font-mono text-base font-bold flex items-center justify-end gap-1.5 ${
                    cashShort ? 'text-[#f87171]' : 'text-[#eba030]'
                  }`}
                >
                  {cashShort ? <CoinIcon className="w-4 h-4 text-[#f87171]" /> : null}
                  <span>
                    {preview.isExpanding
                      ? `Em obra · ${preview.remainingMin} min`
                      : preview.canExpand
                        ? formatMoneyShort(preview.cost)
                        : 'Limite máximo'}
                  </span>
                </div>
                {preview.canExpand && (
                  <div className="font-mono text-xs font-semibold text-[#cbd5e1]">
                    {preview.durationMin} min
                  </div>
                )}
                {cashShort && (
                  <div
                    data-testid="expansion-cash-shortfall"
                    className="font-mono text-xs font-bold text-[#f87171]"
                  >
                    Faltam {formatMoneyShort(actionState.missingCash)}
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs font-semibold text-[#cbd5e1]">
                Escolha uma sala de apoio
              </div>
            )}
          </div>
        </div>

        {!isSupportPlot && preview.canExpand ? (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="approve-expansion-btn"
              disabled={!actionState.canApprove}
              onClick={() => {
                onExpand();
                onClose();
              }}
              className={`min-h-[46px] px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                actionState.canApprove
                  ? 'bg-[#42ba84] hover:bg-[#52cc94] text-[#0c151c] cursor-pointer'
                  : 'bg-[#211519] border border-[#ef4444]/45 text-[#f87171] cursor-not-allowed'
              }`}
            >
              {actionState.canApprove ? (
                <span>Aprovar</span>
              ) : (
                <>
                  <CoinIcon className="w-4 h-4 text-[#f87171]" />
                  <span className="font-mono">{formatMoneyShort(actionState.cost)}</span>
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="postpone-expansion-btn"
              onClick={onClose}
              className="min-h-[46px] px-4 rounded-xl bg-[#1e2a3b] hover:bg-[#29384e] text-[#e2e8f0] text-xs font-semibold cursor-pointer"
            >
              Adiar
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {preview.facilities.map((fac) => {
              const facBlock = getActionBlockState({
                cash: management.cash,
                cost: fac.cost,
                locked: Boolean(fac.lockedReason),
              });
              return (
                <button
                  key={fac.type}
                  type="button"
                  data-testid={`build-facility-${fac.type}`}
                  disabled={facBlock.disabled}
                  onClick={() => {
                    onBuildFacility(fac.type);
                    onClose();
                  }}
                  className={`w-full min-h-[46px] px-3.5 rounded-xl border flex items-center justify-between gap-2 ${
                    facBlock.reason === 'locked'
                      ? 'bg-[#141a24] border-[#94a3b8]/14 text-[#64748b] cursor-not-allowed'
                      : facBlock.reason === 'cash'
                        ? 'bg-[#211519] border-[#ef4444]/40 cursor-not-allowed'
                        : 'bg-[#182231] hover:bg-[#223044] border-[#94a3b8]/18 cursor-pointer'
                  }`}
                >
                  <span className="text-xs font-bold text-[#f3f6fa] truncate">
                    {fac.name}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold flex items-center gap-1.5 shrink-0 ${
                      facBlock.reason === 'locked'
                        ? 'text-[#9aa8bb]'
                        : facBlock.reason === 'cash'
                          ? 'text-[#f87171]'
                          : 'text-[#eba030]'
                    }`}
                  >
                    {facBlock.reason === 'locked' ? (
                      <>
                        <LockIcon className="w-3.5 h-3.5 text-[#9aa8bb]" />
                        <span>{fac.lockedReason}</span>
                      </>
                    ) : facBlock.reason === 'cash' ? (
                      <>
                        <CoinIcon className="w-3.5 h-3.5 text-[#f87171]" />
                        <span>{formatMoneyShort(fac.cost)}</span>
                      </>
                    ) : (
                      <span>
                        {formatMoneyShort(fac.cost)} · {fac.buildMinutes} min
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
