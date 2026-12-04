import React from 'react';
import { ExpansionPlotDirection } from '../canvas/factoryRenderer';
import { FacilityType, ManagementState } from '../engine/types';
import { BuildingIcon, ChevronDownIcon, ChevronUpIcon, CloseIcon, WalletIcon } from './Icons';
import {
  formatCashFlowSummary,
  formatMoneyShort,
  getExpansionPreviewCard,
} from './playerCardFormatters';

export type WorldCardState =
  | { kind: 'accounting' }
  | { kind: 'structure'; direction: ExpansionPlotDirection };

interface WorldActionCardProps {
  card: WorldCardState;
  management: ManagementState;
  onExpand: () => void;
  onBuildFacility: (type: FacilityType) => void;
  onClose: () => void;
}

export const WorldActionCard: React.FC<WorldActionCardProps> = ({
  card,
  management,
  onExpand,
  onBuildFacility,
  onClose,
}) => {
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
        <div className="w-full max-w-sm rounded-2xl bg-[#121925] border border-[#94a3b8]/28 shadow-[0_20px_56px_rgba(0,0,0,0.68)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#1a2434] flex items-center justify-center">
                <WalletIcon className="w-5 h-5 text-[#eba030]" />
              </div>
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#f3f6fa]">
                Caixa
              </h2>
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
        </div>
      </div>
    );
  }

  const preview = getExpansionPreviewCard(management);
  const canAffordExpand = preview.canExpand && management.cash >= preview.cost;
  const isSupportPlot = card.direction !== 'east';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Obra no terreno"
      data-testid="structure-preview-card"
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 bg-[#080c12]/65"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#121925] border border-[#eba030]/40 shadow-[0_20px_56px_rgba(0,0,0,0.68)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#1a2434] flex items-center justify-center">
              <BuildingIcon className="w-5 h-5 text-[#eba030]" />
            </div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#f3f6fa]">
              {isSupportPlot ? 'Construir setor' : `Expandir para ${preview.wingLabel}`}
            </h2>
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

        {/* Prévia visual da obra (planta isométrica esquemática) */}
        <div className="rounded-xl bg-[#17202e] border border-[#94a3b8]/18 p-3 flex items-center justify-between gap-4">
          <svg
            viewBox="0 0 120 72"
            className="w-28 h-16 shrink-0"
            role="img"
            aria-label="Prévia da obra"
          >
            <polygon points="60,8 108,26 60,44 12,26" fill="#d97706" stroke="#f8fafc" strokeWidth="1.5" />
            <polygon points="12,26 60,44 60,64 12,46" fill="#b45309" stroke="#f8fafc" strokeWidth="1.2" />
            <polygon points="108,26 60,44 60,64 108,46" fill="#0284c7" stroke="#f8fafc" strokeWidth="1.2" />
            <polygon points="60,16 84,25 60,34 36,25" fill="#fde68a" opacity="0.85" />
          </svg>
          <div className="flex-1 text-right space-y-1">
            {!isSupportPlot ? (
              <>
                <div className="font-mono text-base font-bold text-[#eba030]">
                  {preview.isExpanding
                    ? `Em obra · ${preview.remainingMin} min`
                    : preview.canExpand
                      ? formatMoneyShort(preview.cost)
                      : 'Limite máximo'}
                </div>
                {preview.canExpand && (
                  <div className="font-mono text-xs font-semibold text-[#cbd5e1]">
                    {preview.durationMin} min
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs font-semibold text-[#cbd5e1]">
                Escolha uma obra disponível
              </div>
            )}
          </div>
        </div>

        {!isSupportPlot && preview.canExpand ? (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="approve-expansion-btn"
              disabled={!canAffordExpand}
              onClick={() => {
                onExpand();
                onClose();
              }}
              className="min-h-[46px] px-4 rounded-xl bg-[#42ba84] hover:bg-[#52cc94] disabled:opacity-35 text-[#0c151c] text-xs font-bold cursor-pointer"
            >
              Aprovar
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
            {preview.facilities.map((fac) => (
              <button
                key={fac.type}
                type="button"
                data-testid={`build-facility-${fac.type}`}
                disabled={Boolean(fac.lockedReason) || management.cash < fac.cost}
                onClick={() => {
                  onBuildFacility(fac.type);
                  onClose();
                }}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#182231] hover:bg-[#223044] disabled:opacity-40 border border-[#94a3b8]/18 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="text-xs font-bold text-[#f3f6fa] truncate">
                  {fac.name}
                </span>
                <span className="font-mono text-xs font-bold text-[#eba030] shrink-0">
                  {fac.lockedReason ?? `${formatMoneyShort(fac.cost)} · ${fac.buildMinutes} min`}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
