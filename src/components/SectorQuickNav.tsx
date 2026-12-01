import React from 'react';
import { getToolShortLabel } from '../engine/formatters';
import {
  ActiveInvestigation,
  MachineId,
  MachineState,
} from '../engine/types';
import { RecenterIcon } from './Icons';

interface SectorQuickNavProps {
  machines: Record<MachineId, MachineState>;
  selectedMachineId: MachineId | null;
  activeInvestigation: ActiveInvestigation | null;
  cameraMoved: boolean;
  onSelectMachine: (id: MachineId) => void;
  onRecenter: () => void;
}

const ORDERED_IDS: MachineId[] = ['press', 'assembly', 'packaging'];

const ACCENT_MAP: Record<MachineId, string> = {
  press: '#eba030',
  assembly: '#4ab2d4',
  packaging: '#42ba84',
};

export const SectorQuickNav: React.FC<SectorQuickNavProps> = ({
  machines,
  selectedMachineId,
  activeInvestigation,
  cameraMoved,
  onSelectMachine,
  onRecenter,
}) => {
  return (
    <div
      className={`fixed left-3 sm:left-4 z-20 pointer-events-none flex flex-col gap-2 ${
        selectedMachineId ? 'bottom-[46vh] md:bottom-4' : 'bottom-3 sm:bottom-4'
      }`}
    >
      {/* Faixa discreta se uma investigação está em curso com o painel fechado */}
      {activeInvestigation && !selectedMachineId && (
        <button
          type="button"
          onClick={() => onSelectMachine(activeInvestigation.machineId)}
          className="pointer-events-auto self-start flex items-center gap-2.5 bg-[#111722]/94 border border-[#eba030]/45 rounded-md px-3 py-2 text-xs text-[#e6edf5] cursor-pointer hover:bg-[#192230] transition-colors"
        >
          <span className="font-medium whitespace-nowrap">
            {getToolShortLabel(activeInvestigation.tool)} ·{' '}
            {machines[activeInvestigation.machineId].code}
          </span>
          <span className="font-mono tabular-nums text-[#eba030]">
            {Math.min(
              100,
              Math.round(
                (activeInvestigation.elapsedMin /
                  activeInvestigation.durationMin) *
                  100
              )
            )}
            %
          </span>
        </button>
      )}

      {/* Barra compacta de setores */}
      <div className="pointer-events-auto flex items-center gap-1.5 bg-[#111722]/94 border border-[#94a3b8]/18 rounded-md p-1 shadow-[0_6px_20px_rgba(0,0,0,0.35)]">
        {ORDERED_IDS.map((id) => {
          const m = machines[id];
          const selected = selectedMachineId === id;
          const isDown =
            m.status === 'MAINTENANCE' || m.status === 'ADJUSTING';
          const noMaterial = m.status === 'NO_MATERIAL';

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectMachine(id)}
              aria-pressed={selected}
              className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-sm flex items-center gap-2 text-xs sm:text-[13px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                selected
                  ? 'bg-[#222f42] text-[#f8fafc] ring-1 ring-[#f8fafc]/40'
                  : 'text-[#b5c2d3] hover:text-[#f3f6fa] hover:bg-[#192230]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: ACCENT_MAP[id] }}
                aria-hidden="true"
              />
              <span>{m.sectorName}</span>
              <span className={`hidden sm:inline font-mono text-[11px] ${noMaterial ? 'text-[#fbbf24]' : 'text-[#8d9cb0]'}`}>
                {noMaterial ? 'Sem fita' : isDown ? `${Math.ceil(m.downtimeRemainingMin)}m` : m.code}
              </span>
            </button>
          );
        })}

        {cameraMoved && (
          <button
            type="button"
            onClick={onRecenter}
            aria-label="Centralizar câmera na fábrica"
            title="Centralizar câmera"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-sm text-[#a8b6c7] hover:text-[#f8fafc] hover:bg-[#192230] transition-colors cursor-pointer shrink-0 border-l border-[#94a3b8]/16 ml-0.5 pl-1"
          >
            <RecenterIcon className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
