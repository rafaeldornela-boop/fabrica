import React from 'react';

interface StartScreenProps {
  onStart: () => void;
  hasSavedGame?: boolean;
  onContinueSaved?: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  onStart,
  hasSavedGame = false,
  onContinueSaved,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Gradiente lateral claro e translúcido para leitura sem escurecer a cidade viva */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(100deg, rgba(248, 251, 250, 0.90) 0%, rgba(248, 251, 250, 0.72) 34%, rgba(248, 251, 250, 0.08) 66%, transparent 100%)',
        }}
      />

      {/* Espaçador superior */}
      <div className="h-8" />

      {/* Bloco principal à esquerda (terço esquerdo em espaço calmo; cartão translúcido no mobile) */}
      <div className="relative z-10 max-w-lg mx-4 sm:mx-0 px-5 sm:px-12 py-6 rounded-2xl sm:rounded-none bg-white/95 sm:bg-transparent border border-slate-200/80 sm:border-transparent shadow-[0_14px_34px_rgba(15,23,42,0.12)] sm:shadow-none pointer-events-auto">
        {/* Emblema SVG industrial sob medida + título */}
        <div className="mb-5">
          <svg
            viewBox="0 0 360 108"
            className="w-full max-w-[290px] sm:max-w-[350px] h-auto"
            role="img"
            aria-label="Fábrica — Turno e Atenção"
          >
            {/* Marca isométrica de engrenagem / galpão industrial */}
            <g transform="translate(2, 10)">
              <polygon
                points="28,4 54,18 28,32 2,18"
                fill="#f59e0b"
                stroke="#0f172a"
                strokeWidth="2"
              />
              <polygon
                points="2,18 28,32 28,62 2,48"
                fill="#d97706"
                stroke="#0f172a"
                strokeWidth="2"
              />
              <polygon
                points="54,18 28,32 28,62 54,48"
                fill="#0284c7"
                stroke="#0f172a"
                strokeWidth="2"
              />
              {/* Chaminé / pistão */}
              <polygon
                points="28,12 37,17 28,22 19,17"
                fill="#ffffff"
              />
              <rect x="26.5" y="17" width="3" height="22" fill="#0f172a" />
            </g>

            {/* Tipografia display do título */}
            <text
              x="72"
              y="56"
              fill="#0f172a"
              fontFamily="'Barlow Condensed', system-ui, sans-serif"
              fontWeight="700"
              fontSize="54"
              letterSpacing="2.5"
            >
              FÁBRICA
            </text>
            <line
              x1="72"
              y1="67"
              x2="262"
              y2="67"
              stroke="#d97706"
              strokeWidth="2.5"
            />
            <text
              x="72"
              y="90"
              fill="#475569"
              fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
              fontWeight="600"
              fontSize="15"
              letterSpacing="0.8"
            >
              Atenção e passagem do tempo
            </text>
          </svg>
        </div>

        <p className="text-[15px] sm:text-base leading-relaxed text-slate-700 font-medium max-w-md mb-7">
          Acompanhe o turno de 08:00 às 16:00. Enquanto você caminha pela planta,
          observa máquinas ou conversa com a equipe, toda a empresa segue trabalhando.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="min-h-[48px] px-7 py-3 bg-[#f59e0b] hover:bg-[#d97706] active:bg-[#b45309] text-white font-bold text-base rounded-xl transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_8px_22px_rgba(217,119,6,0.34)]"
          >
            Iniciar turno · 08:00
          </button>
          {hasSavedGame && onContinueSaved && (
            <button
              type="button"
              data-testid="continue-saved-btn"
              onClick={onContinueSaved}
              className="min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-800 border border-slate-300 font-semibold text-sm rounded-xl transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
            >
              Continuar fábrica salva
            </button>
          )}
        </div>
      </div>

      {/* Linha única e discreta de controles na margem inferior */}
      <div className="relative z-10 px-5 sm:px-12 pb-6">
        <span className="inline-block rounded-lg bg-white/95 border border-slate-900/12 px-3 py-1.5 text-xs sm:text-[13px] font-medium text-slate-600 shadow-sm">
          Toque na fábrica para interagir · Arraste ou use WASD/setas para explorar
        </span>
      </div>
    </div>
  );
};
