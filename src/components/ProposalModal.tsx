import React, { useState } from 'react';
import { ManagerProposal } from '../engine/types';
import { AlertTriangleIcon, CloseIcon } from './Icons';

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

export const ProposalModal: React.FC<ProposalModalProps> = ({
  proposal,
  currentCash,
  pendingCount,
  onDecide,
  onInspectTarget,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);

  const isFinancing = proposal.action.kind === 'financing';
  const insufficientCash = !isFinancing && proposal.cost > 0 && currentCash < proposal.cost;

  const handleAction = (decision: 'approve' | 'reject' | 'postpone') => {
    const res = onDecide(proposal.id, decision);
    if (!res.ok) {
      setFeedback(res.message);
    } else {
      setFeedback(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Autorização da diretoria: ${proposal.title}`}
      data-testid="proposal-modal"
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-[#080c12]/65 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[520px] max-h-[88vh] rounded-2xl bg-[#121925] border border-[#eba030]/45 shadow-[0_20px_56px_rgba(0,0,0,0.68)] flex flex-col overflow-hidden">
        <header className="px-4 py-3 border-b border-[#94a3b8]/16 bg-[#172131] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#eba030]">
              <span>Autorização da Diretoria</span>
              {pendingCount > 1 && (
                <span className="px-1.5 py-0.5 rounded bg-[#2a2113] text-[#fde68a] font-mono">
                  1 de {pendingCount}
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-[#f3f6fa] leading-snug">{proposal.title}</h2>
            <p className="text-[11px] text-[#9fb0c4]">
              Proposto por <span className="text-[#e6edf5] font-semibold">{proposal.proposerName}</span> ·{' '}
              {proposal.proposerRole}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleAction('postpone')}
            aria-label="Adiar decisão"
            title="Adiar para depois"
            className="min-h-[36px] min-w-[36px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer shrink-0"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto industrial-scroll p-4 space-y-2.5 text-xs">
          <div className="rounded-lg bg-[#16202e] border border-[#94a3b8]/16 p-2.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#7dd3fc]">
              O que está sendo proposto
            </div>
            <p className="text-[#eef3f8] leading-relaxed">{proposal.what}</p>
          </div>

          <div className="rounded-lg bg-[#16202e] border border-[#94a3b8]/16 p-2.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#fde68a]">
              Por que a empresa precisa
            </div>
            <p className="text-[#dbe4ee] leading-relaxed">{proposal.why}</p>
          </div>

          <div className="rounded-lg bg-[#192230] border border-[#eba030]/30 p-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#eba030]">
                Custo e impacto financeiro
              </span>
              <span className="font-mono text-[11px] text-[#cbd5e1]">
                Caixa atual: R$ {Math.round(currentCash).toLocaleString('pt-BR')}
              </span>
            </div>
            <p className="text-[#f3f6fa] leading-relaxed">{proposal.financialImpact}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-lg bg-[#13251f] border border-[#42ba84]/30 p-2.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#70d4a6]">
                Benefícios esperados
              </div>
              <p className="text-[#d6f5e5] leading-snug text-[11px]">{proposal.benefits}</p>
            </div>
            <div className="rounded-lg bg-[#271b19] border border-[#ea7d4a]/35 p-2.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#fca5a5]">
                Riscos e consequências
              </div>
              <p className="text-[#f8d7d0] leading-snug text-[11px]">{proposal.risks}</p>
            </div>
          </div>

          <div className="rounded-lg bg-[#151c28] border border-[#94a3b8]/16 p-2.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
              Se for recusada
            </div>
            <p className="text-[#cbd5e1] leading-snug text-[11px]">{proposal.ifRefused}</p>
          </div>

          {(insufficientCash || feedback) && (
            <div className="rounded-lg bg-[#2d1719] border border-[#ef4444]/45 px-3 py-2 flex items-center gap-2 text-[11px] text-[#fecaca]">
              <AlertTriangleIcon className="w-4 h-4 text-[#f87171] shrink-0" />
              <span>
                {feedback ??
                  'Caixa insuficiente no momento. Você pode adiar para reavaliar após novas entradas.'}
              </span>
            </div>
          )}
        </div>

        <footer className="px-4 py-3 border-t border-[#94a3b8]/16 bg-[#101620] flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="proposal-approve-btn"
            disabled={insufficientCash}
            onClick={() => handleAction('approve')}
            className="flex-1 min-h-[44px] px-4 rounded-lg bg-[#42ba84] hover:bg-[#52cc94] disabled:opacity-40 text-[#0b151c] text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            Aprovar
          </button>
          <button
            type="button"
            data-testid="proposal-postpone-btn"
            onClick={() => handleAction('postpone')}
            className="min-h-[44px] px-3.5 rounded-lg bg-[#1e2a3b] hover:bg-[#29384e] border border-[#94a3b8]/25 text-[#e2e8f0] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Adiar · 1h
          </button>
          <button
            type="button"
            data-testid="proposal-reject-btn"
            onClick={() => handleAction('reject')}
            className="min-h-[44px] px-3.5 rounded-lg bg-[#351f22] hover:bg-[#49292d] border border-[#ef4444]/40 text-[#fca5a5] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Recusar
          </button>
          {proposal.targetEntity && onInspectTarget && (
            <button
              type="button"
              onClick={() => {
                handleAction('postpone');
                onInspectTarget(proposal.targetEntity!);
              }}
              className="w-full sm:w-auto min-h-[38px] px-3 rounded-lg bg-transparent hover:bg-[#1a2433] text-[#7dd3fc] text-[11px] font-semibold cursor-pointer"
            >
              Ver na fábrica
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};
