import React from 'react';

interface StartScreenProps {
  onStart: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({ onStart }) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Gradiente lateral esquerdo para contraste limpo do título sobre o diorama vivo */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(100deg, rgba(11, 15, 22, 0.94) 0%, rgba(11, 15, 22, 0.78) 38%, rgba(11, 15, 22, 0.12) 72%, rgba(11, 15, 22, 0.22) 100%)',
        }}
      />

      {/* Espaçador superior */}
      <div className="h-8" />

      {/* Bloco principal à esquerda (terço esquerdo em espaço calmo) */}
      <div className="relative z-10 max-w-lg px-6 sm:px-12 py-6 pointer-events-auto">
        {/* Emblema SVG industrial sob medida + título */}
        <div className="mb-5">
          <svg
            viewBox="0 0 360 108"
            className="w-72 sm:w-88 h-auto"
            role="img"
            aria-label="Fábrica — Turno e Atenção"
          >
            {/* Marca isométrica de engrenagem / galpão industrial */}
            <g transform="translate(2, 10)">
              <polygon
                points="28,4 54,18 28,32 2,18"
                fill="#eba030"
                stroke="#111722"
                strokeWidth="2"
              />
              <polygon
                points="2,18 28,32 28,62 2,48"
                fill="#b87318"
                stroke="#111722"
                strokeWidth="2"
              />
              <polygon
                points="54,18 28,32 28,62 54,48"
                fill="#4aa3b5"
                stroke="#111722"
                strokeWidth="2"
              />
              {/* Chaminé / pistão */}
              <polygon
                points="28,12 37,17 28,22 19,17"
                fill="#f8fafc"
              />
              <rect x="26.5" y="17" width="3" height="22" fill="#111722" />
            </g>

            {/* Tipografia display do título */}
            <text
              x="72"
              y="56"
              fill="#f3f6fa"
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
              stroke="#eba030"
              strokeWidth="2"
            />
            <text
              x="72"
              y="90"
              fill="#a8b6c7"
              fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
              fontWeight="500"
              fontSize="15"
              letterSpacing="0.8"
            >
              Atenção e passagem do tempo
            </text>
          </svg>
        </div>

        <p className="text-[15px] sm:text-base leading-relaxed text-[#c6d1df] max-w-md mb-7">
          Acompanhe o turno de 08:00 às 16:00. Enquanto você observa uma máquina,
          consulta registros ou conversa com um operador, o resto da linha segue
          trabalhando.
        </p>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="min-h-[48px] px-7 py-3 bg-[#eba030] hover:bg-[#f4ae42] active:bg-[#d88d20] text-[#111722] font-semibold text-base rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f8fafc] cursor-pointer whitespace-nowrap shrink-0 shadow-[0_6px_22px_rgba(235,160,48,0.28)]"
          >
            Iniciar turno · 08:00
          </button>
        </div>
      </div>

      {/* Linha única e discreta de controles na margem inferior */}
      <div className="relative z-10 px-6 sm:px-12 pb-6 text-xs sm:text-[13px] text-[#98a6b8]">
        Toque em máquinas ou operadores · Arraste para mover · Enter ou Espaço para iniciar · 1 / 3 Velocidade · M Áudio
      </div>
    </div>
  );
};
