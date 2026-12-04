import React, { useState } from 'react';
import { ManagerProposal } from '../engine/types';
import {
  BuildingIcon,
  CloseIcon,
  CogIcon,
  CoinIcon,
  FileTextIcon,
  SlidersIcon,
  UserHardhatIcon,
  WalletIcon,
  WrenchIcon,
} from './Icons';
import { condenseProposalCard, formatMoneyShort } from './playerCardFormatters';

interface ProposalModalProps {
  proposal: ManagerProposal;
  currentCash: number;
  pendingCount: number;
  onDecide: (
    proposalId: string,
    decision: 'approve' | 'reject' | 'postpone'
  ) => { ok: boolean; message: string };
  onInspectTarget?: (target: NonNullable<ManagerProposal['targetEntity']>) => void;
}

function renderProposalIcon(kind: ManagerProposal['kind']) {
  switch (kind) {
    case 'machine_upgrade':
    case 'aux_machine':
      return <CogIcon className="w-8 h-8 text-[#eba030]" />;
    case 'build_facility':
    case 'expand_factory':
      return <BuildingIcon className="w-8 h-8 text-[#4ab2d4]" />;
    case 'hire_key_role':
    case 'replace_manager':
      return <UserHardhatIcon className="w-8 h-8 text-[#70d4a6]" />;
    case 'special_tool':
      return <WrenchIcon className="w-8 h-8 text-[#eba030]" />;
    case 'financing':
      return <WalletIcon className="w-8 h-8 text-[#42ba84]" />;
    case 'product_research':
    case 'tech_research':
      return <SlidersIcon className="w-8 h-8 text-[#4ab2d4]" />;
    default:
      return <FileTextIcon className="w-8 h-8 text-[#eba030]" />;
  }
}

export const ProposalModal: React.FC<ProposalModalProps> = ({
  proposal,
  currentCash,
  pendingCount,
  onDecide,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const card = condenseProposalCard(proposal);
  const insufficientCash =
    !card.isFinancing && proposal.cost > 0 && currentCash < proposal.cost;
  const missingCash = Math.max(0, Math.ceil(proposal.cost - currentCash));

  const handleAction = (decision: 'approve' | 'postpone') => {
    const res = onDecide(proposal.id, decision);
    if (!res.ok) {
      setFeedback('Falta caixa.');
    } else {
      setFeedback(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Diretoria: ${card.headline}`}
      data-testid="proposal-modal"
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 bg-[#080c12]/70"
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#121925] border border-[#eba030]/45 shadow-[0_20px_56px_rgba(0,0,0,0.68)] p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#eba030]">
            Diretoria {pendingCount > 1 ? `· 1/${pendingCount}` : ''}
          </span>
          <button
            type="button"
            onClick={() => handleAction('postpone')}
            aria-label="Adiar decisão"
            className="min-h-[36px] min-w-[36px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-[#182231] border border-[#94a3b8]/20 flex items-center justify-center shrink-0">
            {renderProposalIcon(card.kind)}
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-bold text-[#f3f6fa] leading-snug">
              {card.headline}
            </h2>
            <div className="flex items-center gap-3 font-mono text-xs font-bold">
              <span
                className={
                  insufficientCash
                    ? 'text-[#f87171]'
                    : card.isFinancing
                      ? 'text-[#42ba84]'
                      : 'text-[#eba030]'
                }
              >
                {card.costLabel}
              </span>
              <span className="text-[#9fb0c4]">{card.durationLabel}</span>
            </div>
          </div>
        </div>

        {(insufficientCash || feedback) && (
          <div className="rounded-lg bg-[#2d1719] border border-[#ef4444]/45 px-3 py-2 flex items-center gap-2 text-xs font-mono font-bold text-[#f87171]">
            <CoinIcon className="w-4 h-4 text-[#f87171] shrink-0" />
            <span>
              {insufficientCash
                ? `Faltam ${formatMoneyShort(missingCash)}`
                : feedback}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="proposal-approve-btn"
            disabled={insufficientCash}
            onClick={() => handleAction('approve')}
            className={`min-h-[46px] px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              insufficientCash
                ? 'bg-[#211519] border border-[#ef4444]/45 text-[#f87171] cursor-not-allowed'
                : 'bg-[#42ba84] hover:bg-[#52cc94] text-[#0b151c] cursor-pointer'
            }`}
          >
            {insufficientCash ? (
              <>
                <CoinIcon className="w-4 h-4 text-[#f87171]" />
                <span className="font-mono">{card.costLabel}</span>
              </>
            ) : (
              <span>Aprovar</span>
            )}
          </button>
          <button
            type="button"
            data-testid="proposal-postpone-btn"
            onClick={() => handleAction('postpone')}
            className="min-h-[46px] px-4 rounded-xl bg-[#1e2a3b] hover:bg-[#29384e] border border-[#94a3b8]/25 text-[#e2e8f0] text-xs font-semibold cursor-pointer"
          >
            Adiar
          </button>
        </div>
      </div>
    </div>
  );
};
