import React from 'react';
import { ShiftReport } from '../engine/types';
import { AuditorShiftReport } from './AuditorShiftReport';
import { PackageIcon, TruckIcon, WalletIcon } from './Icons';

interface ShiftReportModalProps {
  report: ShiftReport;
  isAuditorMode?: boolean;
  onRestart: () => void;
  onNewCompany: () => void;
}

export const ShiftReportModal: React.FC<ShiftReportModalProps> = ({
  report,
  isAuditorMode = false,
  onRestart,
  onNewCompany,
}) => {
  if (isAuditorMode) {
    return (
      <AuditorShiftReport
        report={report}
        onRestart={onRestart}
        onNewCompany={onNewCompany}
      />
    );
  }

  const deliveredUnits = report.orders.reduce((sum, o) => sum + o.deliveredUnits, 0);
  const cashBalance = Math.round(report.managementSummary.cashEnd);

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0a0e15]/84 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shift-report-title"
      data-testid="shift-report-modal"
    >
      <div className="w-full max-w-md bg-[#131924] border border-[#94a3b8]/24 rounded-2xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)] space-y-6">
        <div className="text-center space-y-1">
          <h2
            id="shift-report-title"
            className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-wide text-[#f3f6fa]"
          >
            Fim do turno
          </h2>
          <p className="text-xs font-medium text-[#9aa8bb]">
            Turno {report.managementSummary.shiftCount}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-[#182130] border border-[#94a3b8]/16 p-3.5 flex flex-col items-center text-center gap-2">
            <PackageIcon className="w-7 h-7 text-[#4ab2d4]" />
            <div className="font-mono tabular-nums text-2xl font-bold text-[#f3f6fa]">
              {report.totalProduced}
            </div>
            <div className="text-xs font-semibold text-[#9aa8bb]">Produzido</div>
          </div>

          <div className="rounded-xl bg-[#182130] border border-[#94a3b8]/16 p-3.5 flex flex-col items-center text-center gap-2">
            <TruckIcon className="w-7 h-7 text-[#42ba84]" />
            <div className="font-mono tabular-nums text-2xl font-bold text-[#42ba84]">
              {deliveredUnits}
            </div>
            <div className="text-xs font-semibold text-[#9aa8bb]">Entregue</div>
          </div>

          <div className="rounded-xl bg-[#182130] border border-[#94a3b8]/16 p-3.5 flex flex-col items-center text-center gap-2">
            <WalletIcon className="w-7 h-7 text-[#eba030]" />
            <div className="font-mono tabular-nums text-lg font-bold text-[#eba030] truncate max-w-full">
              R$ {cashBalance.toLocaleString('pt-BR')}
            </div>
            <div className="text-xs font-semibold text-[#9aa8bb]">Saldo</div>
          </div>
        </div>

        <button
          type="button"
          data-start="true"
          data-testid="next-shift-btn"
          onClick={onRestart}
          className="w-full min-h-[48px] px-5 py-3 bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] font-bold text-sm rounded-xl transition-colors cursor-pointer"
        >
          Próximo turno
        </button>
      </div>
    </div>
  );
};
