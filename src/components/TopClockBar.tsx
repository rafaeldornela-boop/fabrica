import React from 'react';
import { getShiftRoutinePhase } from '../engine/clock';
import { formatShiftTime } from '../engine/formatters';
import { OrderState, SpeedMultiplier } from '../engine/types';
import { PackageIcon, VolumeOffIcon, VolumeOnIcon } from './Icons';

interface TopClockBarProps {
  elapsedMin: number;
  shiftDurationMin: number;
  speed: SpeedMultiplier;
  orders: OrderState[];
  goodPacked: number;
  muted: boolean;
  shiftCount: 1 | 2 | 3;
  onChangeSpeed: (speed: SpeedMultiplier) => void;
  onToggleMute: () => void;
  onTapOrderSummary: () => void;
}

export const TopClockBar: React.FC<TopClockBarProps> = ({
  elapsedMin,
  shiftDurationMin,
  speed,
  orders,
  goodPacked,
  muted,
  shiftCount,
  onChangeSpeed,
  onToggleMute,
  onTapOrderSummary,
}) => {
  const shiftPercent = Math.min(100, (elapsedMin / shiftDurationMin) * 100);
  const currentShift = Math.min(shiftCount, Math.floor(elapsedMin / 480) + 1) as 1 | 2 | 3;
  const routinePhase = getShiftRoutinePhase(elapsedMin, currentShift, shiftCount);

  // Resume apenas o próximo pedido ativo (ou último do turno) em formato numérico compacto
  const activeOrder =
    orders.find((o) => o.completedAtMin === null) ?? orders[orders.length - 1];
  const orderDelivered = activeOrder
    ? Math.max(
        0,
        Math.min(
          activeOrder.targetUnits,
          goodPacked - (activeOrder.cumulativeThreshold - activeOrder.targetUnits)
        )
      )
    : goodPacked;
  const orderTarget = activeOrder?.targetUnits ?? 0;
  const orderLate =
    Boolean(activeOrder) &&
    activeOrder.completedAtMin === null &&
    elapsedMin > activeOrder.deadlineMin;
  const orderNear =
    Boolean(activeOrder) &&
    !orderLate &&
    activeOrder.completedAtMin === null &&
    activeOrder.deadlineMin - elapsedMin <= 45;

  return (
    <header
      data-testid="top-hud"
      className="fixed top-0 left-0 right-0 z-20 pointer-events-none px-2.5 pt-2 sm:px-4 sm:pt-3"
    >
      <div className="flex items-center justify-between gap-2">
        {/* Esquerda: Relógio contínuo compacto + rotina do turno + 1x/3x */}
        <div className="pointer-events-auto flex items-center gap-2 bg-[#111722]/94 border border-[#94a3b8]/18 rounded-lg px-2.5 py-1 shadow-[0_4px_16px_rgba(0,0,0,0.36)]">
          <div className="flex flex-col min-w-[66px]">
            <div className="flex items-baseline gap-1.5">
              <span
                data-testid="shift-clock"
                className="font-mono tabular-nums text-[17px] sm:text-xl font-bold leading-none text-[#f3f6fa]"
              >
                {formatShiftTime(elapsedMin)}
              </span>
              <span className="hidden sm:inline text-[10px] font-medium text-[#94a3b8] whitespace-nowrap">
                {shiftCount > 1 ? `T${currentShift} · ` : ''}
                {routinePhase.label}
              </span>
              {shiftCount > 1 && (
                <span className="sm:hidden font-mono tabular-nums text-[10px] text-[#8d9cb0]">
                  T{currentShift}
                </span>
              )}
            </div>
            <div className="mt-1 h-[3px] w-full bg-[#243042] rounded-xs overflow-hidden">
              <div
                className="h-full bg-[#eba030] origin-left"
                style={{ transform: `scaleX(${shiftPercent / 100})` }}
              />
            </div>
          </div>

          <div className="h-6 w-px bg-[#94a3b8]/18" aria-hidden="true" />

          <div
            className="flex items-center gap-0.5 bg-[#192230] p-0.5 rounded-md border border-[#94a3b8]/15"
            role="group"
            aria-label="Velocidade do relógio"
          >
            <button
              type="button"
              onClick={(e) => {
                onChangeSpeed(1);
                e.currentTarget.blur();
              }}
              aria-pressed={speed === 1}
              className={`min-h-[38px] min-w-[38px] px-2 text-xs font-mono font-bold rounded-sm transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                speed === 1
                  ? 'bg-[#eba030] text-[#111722]'
                  : 'text-[#a8b6c7] hover:text-[#f3f6fa]'
              }`}
            >
              1x
            </button>
            <button
              type="button"
              onClick={(e) => {
                onChangeSpeed(3);
                e.currentTarget.blur();
              }}
              aria-pressed={speed === 3}
              className={`min-h-[38px] min-w-[38px] px-2 text-xs font-mono font-bold rounded-sm transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                speed === 3
                  ? 'bg-[#eba030] text-[#111722]'
                  : 'text-[#a8b6c7] hover:text-[#f3f6fa]'
              }`}
            >
              3x
            </button>
          </div>
        </div>

        {/* Direita: Indicador numérico compacto de pedido + áudio */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#111722]/94 border border-[#94a3b8]/18 rounded-lg px-2 py-1 shadow-[0_4px_16px_rgba(0,0,0,0.36)]">
          {activeOrder && (
            <button
              type="button"
              onClick={onTapOrderSummary}
              aria-label={`Pedidos do turno: ${orderDelivered} de ${orderTarget}`}
              className="min-h-[38px] px-2 flex items-center gap-1.5 rounded-md hover:bg-[#1c2636] transition-colors cursor-pointer"
            >
              <PackageIcon
                className={`w-4 h-4 shrink-0 ${
                  orderLate
                    ? 'text-[#f87171]'
                    : orderNear
                      ? 'text-[#eba030]'
                      : 'text-[#42ba84]'
                }`}
              />
              <span className="font-mono tabular-nums text-xs font-bold text-[#e6edf5] whitespace-nowrap">
                {orderDelivered}/{orderTarget}
              </span>
              <span
                className={`hidden sm:inline font-mono tabular-nums text-[11px] whitespace-nowrap ${
                  orderLate
                    ? 'text-[#f87171]'
                    : orderNear
                      ? 'text-[#eba030]'
                      : 'text-[#8d9cb0]'
                }`}
              >
                · {formatShiftTime(activeOrder.deadlineMin)}
              </span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              onToggleMute();
              e.currentTarget.blur();
            }}
            aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
            title={muted ? 'Ativar áudio (M)' : 'Silenciar áudio (M)'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#a8b6c7] hover:text-[#f3f6fa] hover:bg-[#1c2636] transition-colors cursor-pointer shrink-0"
          >
            {muted ? (
              <VolumeOffIcon className="w-4 h-4" />
            ) : (
              <VolumeOnIcon className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
