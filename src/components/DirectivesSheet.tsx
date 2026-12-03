import React from 'react';
import {
  COMPANY_DIRECTIVES,
  MAX_ACTIVE_DIRECTIVES,
  ROUTINE_BUDGET_CONFIGS,
} from '../engine/strategicDirectives';
import {
  ActiveFinancing,
  CompanyDirectiveId,
  RoutineBudgetLevel,
} from '../engine/types';
import { CloseIcon, SlidersIcon } from './Icons';

interface DirectivesSheetProps {
  activeDirectives: CompanyDirectiveId[];
  routineBudgetLevel: RoutineBudgetLevel;
  activeFinancings: ActiveFinancing[];
  onToggleDirective: (id: CompanyDirectiveId) => void;
  onChangeBudgetLevel: (level: RoutineBudgetLevel) => void;
  onClose: () => void;
}

const BUDGET_LEVELS: RoutineBudgetLevel[] = ['conservative', 'balanced', 'ambitious'];

export const DirectivesSheet: React.FC<DirectivesSheetProps> = ({
  activeDirectives,
  routineBudgetLevel,
  activeFinancings,
  onToggleDirective,
  onChangeBudgetLevel,
  onClose,
}) => {
  return (
    <section
      role="region"
      aria-label="Diretrizes estratégicas da empresa"
      data-testid="directives-sheet"
      className="fixed z-30 bottom-0 left-0 right-0 md:left-auto md:right-4 md:bottom-4 md:w-[440px] max-h-[82vh] bg-[#121823]/97 border-t md:border border-[#eba030]/35 rounded-t-2xl md:rounded-xl shadow-[0_-10px_36px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden"
    >
      <div className="pt-2 pb-1 flex justify-center md:hidden shrink-0" aria-hidden="true">
        <div className="w-10 h-1 rounded-xs bg-[#94a3b8]/35" />
      </div>

      <header className="px-4 py-3 border-b border-[#94a3b8]/16 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersIcon className="w-4 h-4 text-[#eba030] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#f3f6fa] truncate">
              Diretrizes da Diretoria
            </h2>
            <p className="text-[11px] text-[#8d9cb0]">
              Escolha até {MAX_ACTIVE_DIRECTIVES} prioridades. Os gestores ajustam a operação.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar diretrizes"
          className="min-h-[38px] min-w-[38px] rounded-lg bg-[#1b2433] hover:bg-[#253247] text-[#cbd5e1] flex items-center justify-center cursor-pointer shrink-0"
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto industrial-scroll p-3.5 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {COMPANY_DIRECTIVES.map((dir) => {
            const selected = activeDirectives.includes(dir.id);
            return (
              <button
                key={dir.id}
                type="button"
                data-testid={`directive-${dir.id}`}
                aria-pressed={selected}
                onClick={() => onToggleDirective(dir.id)}
                className={`text-left rounded-lg p-2.5 border transition-colors cursor-pointer space-y-1 ${
                  selected
                    ? 'bg-[#251f13] border-[#eba030] text-[#fef3c7]'
                    : 'bg-[#161f2d] border-[#94a3b8]/16 text-[#dbe4ee] hover:border-[#94a3b8]/35 hover:bg-[#1b2636]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold leading-tight">{dir.label}</span>
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      selected ? 'bg-[#eba030]' : 'bg-[#2c3a4f]'
                    }`}
                  />
                </div>
                <p className="text-[10px] leading-snug text-[#9fb0c4]">{dir.description}</p>
              </button>
            );
          })}
        </div>

        <div className="rounded-lg bg-[#161f2d] border border-[#94a3b8]/16 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#e6edf5]">
              Autonomia de gastos rotineiros
            </span>
            <span className="text-[10px] text-[#8d9cb0]">Sem pedir autorização</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {BUDGET_LEVELS.map((level) => {
              const cfg = ROUTINE_BUDGET_CONFIGS[level];
              const active = routineBudgetLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  data-testid={`budget-level-${level}`}
                  aria-pressed={active}
                  onClick={() => onChangeBudgetLevel(level)}
                  className={`min-h-[38px] px-2 rounded-lg text-xs font-bold cursor-pointer border ${
                    active
                      ? 'bg-[#eba030] border-[#eba030] text-[#111722]'
                      : 'bg-[#111824] border-[#94a3b8]/20 text-[#cbd5e1] hover:bg-[#1b2535]'
                  }`}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#9fb0c4] leading-snug">
            {ROUTINE_BUDGET_CONFIGS[routineBudgetLevel].summary}
          </p>
        </div>

        {activeFinancings.length > 0 && (
          <div className="rounded-lg bg-[#192130] border border-[#4ab2d4]/30 px-3 py-2 space-y-1">
            <div className="text-[11px] font-bold text-[#7dd3fc]">Financiamentos ativos</div>
            {activeFinancings.map((loan) => (
              <div
                key={loan.id}
                className="flex items-center justify-between gap-2 text-[11px] text-[#dce5ef]"
              >
                <span>
                  {loan.id} · {loan.daysRemaining} parcela(s) restante(s)
                </span>
                <span className="font-mono text-[#e7b45e]">
                  R$ {loan.dailyInstallment.toLocaleString('pt-BR')}/dia
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
