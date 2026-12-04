import React from 'react';
import {
  ActiveFinancing,
  CompanyDirectiveId,
  RoutineBudgetLevel,
} from '../engine/types';
import {
  CloseIcon,
  CogIcon,
  PackageIcon,
  QualityCheckIcon,
  SlidersIcon,
  TruckIcon,
  UsersIcon,
  WalletIcon,
} from './Icons';

interface DirectivesSheetProps {
  activeDirectives: CompanyDirectiveId[];
  routineBudgetLevel: RoutineBudgetLevel;
  activeFinancings: ActiveFinancing[];
  onToggleDirective: (id: CompanyDirectiveId) => void;
  onChangeBudgetLevel: (level: RoutineBudgetLevel) => void;
  onClose: () => void;
}

const POLICY_PRESETS: Array<{
  level: RoutineBudgetLevel;
  label: string;
  icon: React.ReactNode;
}> = [
  {
    level: 'conservative',
    label: 'Enxuta',
    icon: <WalletIcon className="w-5 h-5" />,
  },
  {
    level: 'balanced',
    label: 'Padrão',
    icon: <SlidersIcon className="w-5 h-5" />,
  },
  {
    level: 'ambitious',
    label: 'Reforçada',
    icon: <UsersIcon className="w-5 h-5" />,
  },
];

const CORE_DIRECTIVES: Array<{
  id: CompanyDirectiveId;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'quality', label: 'Qualidade', icon: <QualityCheckIcon className="w-4 h-4" /> },
  { id: 'production', label: 'Produção', icon: <CogIcon className="w-4 h-4" /> },
  { id: 'delivery', label: 'Entregas', icon: <TruckIcon className="w-4 h-4" /> },
];

export const DirectivesSheet: React.FC<DirectivesSheetProps> = ({
  activeDirectives,
  routineBudgetLevel,
  onToggleDirective,
  onChangeBudgetLevel,
  onClose,
}) => {
  return (
    <section
      role="region"
      aria-label="Diretriz da empresa"
      data-testid="directives-sheet"
      className="fixed z-30 bottom-0 left-0 right-0 md:left-auto md:right-4 md:bottom-4 md:w-[390px] bg-white border-t md:border border-slate-200 rounded-t-2xl md:rounded-xl shadow-[0_-10px_36px_rgba(15,23,42,0.18)] p-4 space-y-3.5"
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersIcon className="w-5 h-5 text-amber-600 shrink-0" />
          <h2 className="text-sm font-bold text-slate-900 truncate">
            Diretriz da Diretoria
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar diretrizes"
          className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
        >
          <CloseIcon className="w-4 h-4" />
        </button>
      </header>

      {/* 3 opções de diretriz de operação e pessoas */}
      <div className="grid grid-cols-3 gap-2">
        {POLICY_PRESETS.map((preset) => {
          const active = routineBudgetLevel === preset.level;
          return (
            <button
              key={preset.level}
              type="button"
              data-testid={`budget-level-${preset.level}`}
              aria-pressed={active}
              onClick={() => onChangeBudgetLevel(preset.level)}
              className={`min-h-[62px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1.5 text-xs font-bold cursor-pointer ${
                active
                  ? 'bg-amber-500 border-amber-500 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              {preset.icon}
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3 prioridades operacionais */}
      <div className="grid grid-cols-3 gap-2">
        {CORE_DIRECTIVES.map((dir) => {
          const selected = activeDirectives.includes(dir.id);
          return (
            <button
              key={dir.id}
              type="button"
              data-testid={`directive-${dir.id}`}
              aria-pressed={selected}
              onClick={() => onToggleDirective(dir.id)}
              className={`min-h-[44px] px-2 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer ${
                selected
                  ? 'bg-amber-50 border-amber-500 text-amber-950'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {dir.icon}
              <span>{dir.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
