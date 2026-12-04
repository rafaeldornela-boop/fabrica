import React from 'react';
import { getMachineModel } from '../engine/equipmentCatalog';
import { formatShiftTime } from '../engine/formatters';
import { InvestigationFinding, MachineId, SimulationSnapshot } from '../engine/types';
import {
  AlertTriangleIcon,
  ChatWorkerIcon,
  CheckIcon,
  CloseIcon,
  CogIcon,
  EyeIcon,
  LayersIcon,
  WrenchIcon,
} from './Icons';
import { getObserveVisualSignals } from './progressionFlags';

interface InvestigationResultModalProps {
  finding: InvestigationFinding;
  snapshot: SimulationSnapshot;
  canApplyBasicMaintenance?: boolean;
  onStartMaintenance?: (machineId: MachineId) => void;
  onClose: () => void;
}

export const InvestigationResultModal: React.FC<InvestigationResultModalProps> = ({
  finding,
  snapshot,
  canApplyBasicMaintenance = false,
  onStartMaintenance,
  onClose,
}) => {
  const machine = snapshot.machines[finding.machineId];
  const model = getMachineModel(machine.modelId);
  const isTalk = finding.tool === 'talk';
  const assignedEmp = snapshot.management.employees.find(
    (e) =>
      e.active &&
      e.shift === snapshot.management.activeShift &&
      e.assignedMachineId === finding.machineId
  );

  const observeSignals = !isTalk
    ? getObserveVisualSignals(snapshot, finding.machineId)
    : null;

  const signalChips: Array<{ label: string; tone: 'warn' | 'ok' }> = [];
  if (observeSignals?.observed) {
    if (observeSignals.vibration) signalChips.push({ label: 'Vibração elevada', tone: 'warn' });
    if (observeSignals.heat) signalChips.push({ label: 'Aquecimento', tone: 'warn' });
    if (observeSignals.spark) signalChips.push({ label: 'Oscilação elétrica', tone: 'warn' });
    if (observeSignals.smoke) signalChips.push({ label: 'Vapor ou névoa', tone: 'warn' });
    if (observeSignals.noise) signalChips.push({ label: 'Ruído anormal', tone: 'warn' });
    if (observeSignals.noMaterial) signalChips.push({ label: 'Falta material', tone: 'warn' });
    if (observeSignals.healthy) signalChips.push({ label: 'Sem anomalias visíveis', tone: 'ok' });
  }

  const maintenanceBusy =
    machine.installRemainingMin > 0 ||
    machine.downtimeRemainingMin > 0 ||
    machine.status === 'MAINTENANCE' ||
    machine.status === 'ADJUSTING';
  const maintenanceMinutes = finding.machineId === 'press' ? 35 : 30;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="investigation-result-title"
      data-testid="investigation-result-modal"
      data-tool={finding.tool}
      data-machine-id={finding.machineId}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 bg-[#080c12]/72"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#121925] border border-[#94a3b8]/28 shadow-[0_22px_60px_rgba(0,0,0,0.72)] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isTalk
                  ? 'bg-[#132922] border border-[#42ba84]/35'
                  : 'bg-[#162534] border border-[#4ab2d4]/35'
              }`}
            >
              {isTalk ? (
                <ChatWorkerIcon className="w-5 h-5 text-[#42ba84]" />
              ) : (
                <EyeIcon className="w-5 h-5 text-[#4ab2d4]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#9aa8bb]">
                <span className="inline-flex items-center gap-1 text-[#eba030]">
                  <CogIcon className="w-3.5 h-3.5" />
                  <span>
                    {machine.code} · {model.shortName}
                  </span>
                </span>
                <span className="font-mono">{formatShiftTime(finding.capturedAtMin)}</span>
              </div>
              <h2
                id="investigation-result-title"
                className="font-[family-name:var(--font-display)] text-lg font-bold text-[#f3f6fa] leading-snug mt-0.5"
              >
                {finding.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            data-testid="close-investigation-modal-btn"
            onClick={onClose}
            aria-label="Fechar resultado"
            className="min-h-[40px] min-w-[40px] rounded-lg bg-[#1d2838] hover:bg-[#27364c] text-[#cbd5e1] flex items-center justify-center cursor-pointer shrink-0"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Destaque específico: Conversa (nome do operador + fala) vs Observar (sinais + conclusão) */}
        {isTalk ? (
          <div
            data-testid="investigation-talk-quote"
            className="rounded-xl bg-[#16231e] border border-[#42ba84]/30 p-3.5 space-y-1.5"
          >
            <div className="text-xs font-bold text-[#70d4a6]">
              {assignedEmp ? `Operador: ${assignedEmp.name}` : 'Posto sem operador designado'}
            </div>
            <p className="text-sm font-medium text-[#f3f6fa] leading-relaxed">
              {finding.summary}
            </p>
          </div>
        ) : (
          <div
            data-testid="investigation-observe-summary"
            className="rounded-xl bg-[#162230] border border-[#4ab2d4]/30 p-3.5 space-y-2.5"
          >
            {signalChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5" data-testid="investigation-observe-signals">
                {signalChips.map((chip) => (
                  <span
                    key={chip.label}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${
                      chip.tone === 'warn'
                        ? 'bg-[#2a1f14] border border-[#eba030]/45 text-[#fde68a]'
                        : 'bg-[#132922] border border-[#42ba84]/40 text-[#70d4a6]'
                    }`}
                  >
                    {chip.tone === 'warn' ? (
                      <AlertTriangleIcon className="w-3.5 h-3.5 text-[#eba030]" />
                    ) : (
                      <CheckIcon className="w-3.5 h-3.5 text-[#42ba84]" />
                    )}
                    <span>{chip.label}</span>
                  </span>
                ))}
              </div>
            )}
            <div className="text-xs font-bold text-[#7dd3fc]">Conclusão da observação</div>
            <p className="text-sm font-medium text-[#f3f6fa] leading-relaxed">
              {finding.summary}
            </p>
          </div>
        )}

        {/* Todos os detalhes do InvestigationFinding */}
        {finding.details.length > 0 && (
          <div className="space-y-1.5" data-testid="investigation-details-list">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#9aa8bb]">
              <LayersIcon className="w-3.5 h-3.5 text-[#9aa8bb]" />
              <span>Detalhes identificados</span>
            </div>
            <ul className="space-y-1.5">
              {finding.details.map((detail, idx) => (
                <li
                  key={`${finding.machineId}-${finding.tool}-${idx}`}
                  className="rounded-lg bg-[#17202e] border border-[#94a3b8]/16 px-3 py-2 text-xs text-[#e2e8f0] leading-relaxed"
                >
                  {detail}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {canApplyBasicMaintenance && onStartMaintenance && !maintenanceBusy && (
            <button
              type="button"
              data-testid="investigation-start-maintenance-btn"
              onClick={() => {
                onStartMaintenance(finding.machineId);
                onClose();
              }}
              className="min-h-[44px] px-4 rounded-xl bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <WrenchIcon className="w-4 h-4" />
              <span>Manutenção · {maintenanceMinutes} min</span>
            </button>
          )}
          <button
            type="button"
            data-testid="investigation-ok-btn"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-xl bg-[#1e2a3b] hover:bg-[#2a394e] text-[#f3f6fa] text-xs font-bold cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
