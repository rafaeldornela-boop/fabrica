import React from 'react';
import { formatShiftTime } from '../engine/formatters';
import { OrderState, SpeedMultiplier } from '../engine/types';
import { VolumeOffIcon, VolumeOnIcon } from './Icons';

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
}) => {
  const shiftPercent = Math.min(100, (elapsedMin / shiftDurationMin) * 100);

  return (
    <div className="fixed top-0 left-0 right-0 z-20 pointer-events-none px-3 pt-2.5 sm:px-4 sm:pt-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* Bloco esquerdo: Relógio contínuo do turno + velocidade + áudio */}
        <div className="pointer-events-auto flex items-center gap-3 bg-[#111722]/94 border border-[#94a3b8]/18 rounded-md px-3 py-2 shadow-[0_6px_20px_rgba(0,0,0,0.35)]">
          <div className="flex flex-col min-w-[92px]">
            <div className="flex items-baseline gap-1.5">
              <span
                data-testid="shift-clock"
                className="font-mono tabular-nums text-xl sm:text-2xl font-bold leading-none text-[#f3f6fa]"
              >
                {formatShiftTime(elapsedMin)}
              </span>
              <span className="font-mono tabular-nums text-[11px] text-[#8d9cb0]">
                / {formatShiftTime(shiftDurationMin)}
              </span>
            </div>
            <div className="mt-1 text-[9px] font-mono text-[#8d9cb0]">Turno {Math.min(shiftCount, Math.floor(elapsedMin / 480) + 1)} de {shiftCount}</div>
            <div className="mt-1.5 h-1 w-full bg-[#243042] rounded-xs overflow-hidden">
              <div
                className="h-full bg-[#eba030] origin-left"
                style={{ transform: `scaleX(${shiftPercent / 100})` }}
              />
            </div>
          </div>

          <div className="h-7 w-px bg-[#94a3b8]/18" aria-hidden="true" />

          {/* Seletor de velocidade (1x / 3x — nunca pausa!) */}
          <div
            className="flex items-center gap-1 bg-[#192230] p-0.5 rounded-sm border border-[#94a3b8]/15"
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
              className={`min-h-[34px] min-w-[38px] px-2.5 text-xs font-mono font-semibold rounded-xs transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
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
              className={`min-h-[34px] min-w-[38px] px-2.5 text-xs font-mono font-semibold rounded-xs transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                speed === 3
                  ? 'bg-[#eba030] text-[#111722]'
                  : 'text-[#a8b6c7] hover:text-[#f3f6fa]'
              }`}
            >
              3x
            </button>
          </div>

          {/* Mudo [M] */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              onToggleMute();
              e.currentTarget.blur();
            }}
            aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
            title={muted ? 'Ativar áudio (M)' : 'Silenciar áudio (M)'}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-sm text-[#a8b6c7] hover:text-[#f3f6fa] hover:bg-[#1c2636] transition-colors cursor-pointer shrink-0"
          >
            {muted ? (
              <VolumeOffIcon className="w-4 h-4" />
            ) : (
              <VolumeOnIcon className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Bloco direito: Pedidos com prazo (limpo, sem tabelas nem pílulas) */}
        <div
          className="pointer-events-auto flex items-center gap-3 sm:gap-4 bg-[#111722]/94 border border-[#94a3b8]/18 rounded-md px-3 py-2 shadow-[0_6px_20px_rgba(0,0,0,0.35)]"
          aria-label="Pedidos do turno"
        >
          {orders.map((order, idx) => {
            const orderStart = order.cumulativeThreshold - order.targetUnits;
            const delivered = Math.max(
              0,
              Math.min(order.targetUnits, goodPacked - orderStart)
            );
            const pct = Math.min(100, (delivered / order.targetUnits) * 100);
            const isDone = order.completedAtMin !== null;
            const isLate = !isDone && elapsedMin > order.deadlineMin;
            const isNear =
              !isDone &&
              !isLate &&
              order.deadlineMin - elapsedMin <= 45 &&
              pct < 90;

            return (
              <div
                key={order.id}
                className={`flex flex-col min-w-[106px] sm:min-w-[132px] ${
                  idx > 0 ? 'pl-3 sm:pl-4 border-l border-[#94a3b8]/16' : ''
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#e6edf5] whitespace-nowrap">
                    {order.name}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[11px] whitespace-nowrap ${
                      isDone
                        ? 'text-[#42ba84]'
                        : isLate
                          ? 'text-[#f87171]'
                          : isNear
                            ? 'text-[#eba030]'
                            : 'text-[#94a3b8]'
                    }`}
                  >
                    {isDone
                      ? 'Entregue'
                      : isLate
                        ? 'Atrasado'
                        : `Até ${formatShiftTime(order.deadlineMin)}`}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1 flex-1 bg-[#243042] rounded-xs overflow-hidden">
                    <div
                      className={`h-full transition-transform duration-150 origin-left ${
                        isDone
                          ? 'bg-[#42ba84]'
                          : isLate
                            ? 'bg-[#f87171]'
                            : 'bg-[#4ab2d4]'
                      }`}
                      style={{ transform: `scaleX(${pct / 100})` }}
                    />
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[#c6d1df] whitespace-nowrap">
                    {delivered}/{order.targetUnits}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
