import React, { useEffect, useState } from 'react';
import {
  formatDurationMin,
  formatMachineStatus,
  formatShiftTime,
  getStatusTone,
  getToolLabel,
  getToolShortLabel,
} from '../engine/formatters';
import {
  getActiveCheckHint,
  getToolDescription,
  INVESTIGATION_DURATIONS_MIN,
} from '../engine/investigationSystem';
import {
  ActiveInvestigation,
  InterventionType,
  InvestigationFinding,
  InvestigationTool,
  MachineId,
  MachineState,
  FactoryIssues,
  WorkerState,
} from '../engine/types';
import {
  ChatWorkerIcon,
  ClipboardIcon,
  CloseIcon,
  EyeIcon,
  GaugeIcon,
  QualityCheckIcon,
  WrenchIcon,
} from './Icons';

interface InvestigationDrawerProps {
  machine: MachineState;
  worker: WorkerState;
  elapsedMin: number;
  activeInvestigation: ActiveInvestigation | null;
  findings: Partial<Record<InvestigationTool, InvestigationFinding>>;
  factoryIssues: FactoryIssues;
  initialToolFocus?: InvestigationTool | null;
  onStartInvestigation: (machineId: MachineId, tool: InvestigationTool) => void;
  onCancelInvestigation: () => void;
  onApplyIntervention: (machineId: MachineId, type: InterventionType) => void;
  onClose: () => void;
}

const TOOLS: InvestigationTool[] = [
  'observe',
  'inspect',
  'history',
  'quality',
  'talk',
];

function renderToolIcon(tool: InvestigationTool) {
  switch (tool) {
    case 'observe':
      return <EyeIcon className="w-4 h-4 shrink-0" />;
    case 'inspect':
      return <GaugeIcon className="w-4 h-4 shrink-0" />;
    case 'history':
      return <ClipboardIcon className="w-4 h-4 shrink-0" />;
    case 'quality':
      return <QualityCheckIcon className="w-4 h-4 shrink-0" />;
    case 'talk':
      return <ChatWorkerIcon className="w-4 h-4 shrink-0" />;
  }
}

export const InvestigationDrawer: React.FC<InvestigationDrawerProps> = ({
  machine,
  worker,
  elapsedMin,
  activeInvestigation,
  findings,
  factoryIssues,
  initialToolFocus,
  onStartInvestigation,
  onCancelInvestigation,
  onApplyIntervention,
  onClose,
}) => {
  const [drawerTab, setDrawerTab] = useState<'investigate' | 'intervene'>(
    'investigate'
  );
  const [selectedTool, setSelectedTool] = useState<InvestigationTool>(
    initialToolFocus ?? 'observe'
  );

  // Sincroniza ferramenta quando o usuário toca em um operador específico no canvas
  useEffect(() => {
    if (initialToolFocus) {
      setDrawerTab('investigate');
      setSelectedTool(initialToolFocus);
    }
  }, [initialToolFocus, machine.id]);

  // Se iniciou uma investigação nesta máquina, mantém foco nela
  useEffect(() => {
    if (activeInvestigation && activeInvestigation.machineId === machine.id) {
      setSelectedTool(activeInvestigation.tool);
    }
  }, [activeInvestigation, machine.id]);

  const isThisMachineInvestigating =
    activeInvestigation !== null &&
    activeInvestigation.machineId === machine.id;
  const isSelectedToolRunning =
    isThisMachineInvestigating && activeInvestigation.tool === selectedTool;

  const currentFinding = findings[selectedTool];
  const statusTone = getStatusTone(machine.status);
  const isStoppedForWork =
    machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING';

  const maintenanceDuration = machine.id === 'press' ? 35 : 30;
  const maintenanceDescription =
    machine.id === 'press'
      ? 'Desmonta a guia, elimina a folga e recupera o alinhamento da prensa.'
      : machine.id === 'assembly'
        ? 'Revisa os atuadores e recupera a vedação do sistema pneumático.'
        : 'Abre o conjunto de selagem e substitui o rolamento desgastado.';
  const quickAdjustDescription =
    machine.id === 'press'
      ? 'Reduz a folga da guia por algum tempo, mas o desalinhamento pode voltar sob carga.'
      : machine.id === 'assembly'
        ? 'Recupera temporariamente a pressão da pinça; a vedação continua comprometida.'
        : 'Reduz temporariamente a vibração do eixo, sem eliminar o desgaste do rolamento.';

  return (
    <aside
      aria-label={`Painel de investigação — ${machine.name}`}
      data-testid="investigation-drawer"
      className="fixed z-30 bottom-0 left-0 right-0 h-[45vh] md:top-[76px] md:bottom-4 md:left-auto md:right-4 md:h-auto md:w-[368px] bg-[#121823]/96 border-t md:border border-[#94a3b8]/20 md:rounded-md flex flex-col shadow-[0_12px_36px_rgba(0,0,0,0.48)]"
    >
      {/* Cabeçalho compacto com relógio ao vivo lembrando que o tempo segue */}
      <div className="px-4 py-3 border-b border-[#94a3b8]/14 flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="font-[family-name:var(--font-display)] text-xl font-bold tracking-wide text-[#f3f6fa] leading-tight truncate">
            {machine.name}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9aa8bb]">
            <span>{machine.sectorName}</span>
            <span aria-hidden="true">·</span>
            <span>Operador: {worker.name}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                statusTone === 'ok'
                  ? 'text-[#42ba84]'
                  : statusTone === 'warn'
                    ? 'text-[#eba030]'
                    : 'text-[#f87171]'
              }
            >
              {machine.id === 'packaging' && factoryIssues.tapeRemaining <= 0
                ? 'Sem fita de selagem'
                : formatMachineStatus(machine.status)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className="font-mono tabular-nums text-xs text-[#eba030]"
            title="O turno continua avançando enquanto você investiga"
          >
            {formatShiftTime(elapsedMin)}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel da máquina"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-sm text-[#9aa8bb] hover:text-[#f8fafc] hover:bg-[#1d2737] transition-colors cursor-pointer"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      {machine.id === 'packaging' && (
        <div className="px-4 py-2 border-b border-[#94a3b8]/12 flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
          <span className="text-[#9aa8bb]">Fita de selagem</span>
          <span className={factoryIssues.tapeRemaining <= 14 ? 'text-[#fbbf24]' : 'text-[#c6d1df]'}>
            {factoryIssues.tapeRemaining} caixas · {factoryIssues.spareTapeRolls} reserva(s)
          </span>
        </div>
      )}

      {/* Abas funcionais: Investigar / Intervir */}
      <div
        className="px-4 py-2 border-b border-[#94a3b8]/14 flex items-center gap-1 shrink-0"
        role="tablist"
        aria-label="Modo de atuação na máquina"
      >
        <button
          type="button"
          role="tab"
          aria-selected={drawerTab === 'investigate'}
          onClick={() => setDrawerTab('investigate')}
          className={`flex-1 min-h-[38px] px-3 text-xs font-semibold rounded-sm transition-colors duration-150 cursor-pointer whitespace-nowrap ${
            drawerTab === 'investigate'
              ? 'bg-[#223045] text-[#f8fafc]'
              : 'text-[#9aa8bb] hover:text-[#e6edf5] hover:bg-[#192231]'
          }`}
        >
          Investigar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={drawerTab === 'intervene'}
          onClick={() => setDrawerTab('intervene')}
          className={`flex-1 min-h-[38px] px-3 text-xs font-semibold rounded-sm transition-colors duration-150 cursor-pointer whitespace-nowrap ${
            drawerTab === 'intervene'
              ? 'bg-[#223045] text-[#f8fafc]'
              : 'text-[#9aa8bb] hover:text-[#e6edf5] hover:bg-[#192231]'
          }`}
        >
          Intervir
        </button>
      </div>

      {/* Corpo com rolagem interna suave */}
      <div className="flex-1 overflow-y-auto industrial-scroll p-4 space-y-4">
        {drawerTab === 'investigate' ? (
          <>
            {/* Grade tátil das 5 ferramentas */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 gap-2">
              {TOOLS.map((tool) => {
                const isSelected = selectedTool === tool;
                const isRunning =
                  isThisMachineInvestigating &&
                  activeInvestigation.tool === tool;
                const captured = findings[tool];
                const duration = INVESTIGATION_DURATIONS_MIN[tool];

                return (
                  <button
                    key={tool}
                    type="button"
                    disabled={activeInvestigation !== null && !isRunning}
                    onClick={() => {
                      setSelectedTool(tool);
                      if (!captured && !isRunning) {
                        onStartInvestigation(machine.id, tool);
                      }
                    }}
                    className={`min-h-[54px] px-3 py-2 rounded-sm border text-left transition-colors duration-150 cursor-pointer flex flex-col justify-between ${
                      isRunning
                        ? 'bg-[#262116] border-[#eba030] text-[#fde68a]'
                        : isSelected
                          ? 'bg-[#1d2838] border-[#94a3b8]/55 text-[#f3f6fa]'
                          : 'bg-[#161e2b] border-[#94a3b8]/16 text-[#c6d1df] hover:bg-[#1b2535]'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      {renderToolIcon(tool)}
                      <span className="truncate">{getToolShortLabel(tool)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8d9cb0]">
                      <span>{formatDurationMin(duration)}</span>
                      {isRunning ? (
                        <span className="text-[#eba030]">Em curso</span>
                      ) : captured ? (
                        <span className="text-[#4ab2d4]">
                          {formatShiftTime(captured.capturedAtMin)}
                        </span>
                      ) : (
                        <span>Novo</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Área de execução ou resultado da ferramenta selecionada */}
            <div className="border-t border-[#94a3b8]/14 pt-3.5">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <h3 className="text-sm font-semibold text-[#f3f6fa]">
                  {getToolLabel(selectedTool)}
                </h3>
                <span className="font-mono tabular-nums text-[11px] text-[#8d9cb0]">
                  Tempo: {formatDurationMin(INVESTIGATION_DURATIONS_MIN[selectedTool])}
                </span>
              </div>

              {isSelectedToolRunning && activeInvestigation ? (
                <div className="space-y-3 py-1" data-testid="investigation-progress">
                  <p className="text-[13px] leading-relaxed text-[#d4deea]">
                    {getActiveCheckHint(
                      machine.id,
                      activeInvestigation.tool,
                      activeInvestigation.elapsedMin /
                        activeInvestigation.durationMin
                    )}
                  </p>
                  <div className="space-y-1.5">
                    <div className="h-2 w-full bg-[#1e2938] rounded-xs overflow-hidden">
                      <div
                        className="h-full bg-[#eba030] origin-left"
                        style={{
                          transform: `scaleX(${Math.min(
                            1,
                            activeInvestigation.elapsedMin /
                              activeInvestigation.durationMin
                          )})`,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#9aa8bb]">
                      <span>A fábrica continua operando</span>
                      <span>
                        {Math.max(
                          0,
                          Math.ceil(
                            activeInvestigation.durationMin -
                              activeInvestigation.elapsedMin
                          )
                        )}{' '}
                        min restantes
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCancelInvestigation}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#b5c2d3] hover:text-[#f8fafc] border border-[#94a3b8]/22 rounded-sm hover:bg-[#1a2433] transition-colors cursor-pointer"
                  >
                    Interromper verificação
                  </button>
                </div>
              ) : currentFinding ? (
                <div className="space-y-2.5" data-testid="investigation-finding">
                  <div className="text-xs font-mono tabular-nums text-[#4ab2d4]">
                    Verificado às {formatShiftTime(currentFinding.capturedAtMin)}
                    {elapsedMin - currentFinding.capturedAtMin >= 25
                      ? ' · Leitura antiga'
                      : ''}
                  </div>
                  <p className="text-sm font-medium text-[#f3f6fa] leading-snug">
                    {currentFinding.title}
                  </p>
                  <p className="text-[13px] leading-relaxed text-[#cfd9e5]">
                    {currentFinding.summary}
                  </p>
                  {currentFinding.details.length > 0 && (
                    <ul className="space-y-1.5 pt-1 text-[12.5px] leading-relaxed text-[#a8b6c7]">
                      {currentFinding.details.map((line, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span
                            className="mt-1.5 w-1 h-1 rounded-full bg-[#8d9cb0] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        onStartInvestigation(machine.id, selectedTool)
                      }
                      className="min-h-[40px] px-3.5 py-2 text-xs font-semibold bg-[#1c2738] hover:bg-[#25344a] text-[#e6edf5] border border-[#94a3b8]/24 rounded-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Reavaliar agora (
                      {formatDurationMin(
                        INVESTIGATION_DURATIONS_MIN[selectedTool]
                      )}
                      )
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 py-1">
                  <p className="text-[13px] leading-relaxed text-[#a8b6c7]">
                    {getToolDescription(selectedTool)}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onStartInvestigation(machine.id, selectedTool)
                    }
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] rounded-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Iniciar {getToolShortLabel(selectedTool).toLowerCase()} (
                    {formatDurationMin(
                      INVESTIGATION_DURATIONS_MIN[selectedTool]
                    )}
                    )
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Aba de Intervenção */
          <div className="space-y-3" data-testid="intervention-panel">
            {isStoppedForWork ? (
              <div className="p-3.5 bg-[#241e14] border border-[#eba030]/45 rounded-sm space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#fbbf24]">
                  <WrenchIcon className="w-4 h-4 shrink-0" />
                  <span>{machine.id === 'packaging' && factoryIssues.tapeRemaining <= 0 ? 'Sem fita de selagem' : formatMachineStatus(machine.status)}</span>
                </div>
                <p className="text-[13px] text-[#e6edf5] leading-relaxed">
                  Produção desta estação interrompida enquanto a equipe conclui
                  o serviço. Os pedidos continuam correndo.
                </p>
                <div className="font-mono tabular-nums text-xs text-[#eba030]">
                  Tempo restante estimado:{' '}
                  {Math.max(1, Math.ceil(machine.downtimeRemainingMin))} min
                </div>
              </div>
            ) : (
              <>
                <p className="text-[12.5px] leading-relaxed text-[#9aa8bb]">
                  Toda intervenção consome tempo real do turno e afeta o fluxo
                  da linha. Escolha com base no que você observou.
                </p>

                {/* Opção 1: Manutenção completa */}
                <button
                  type="button"
                  onClick={() => onApplyIntervention(machine.id, 'maintenance')}
                  className="w-full min-h-[68px] p-3.5 text-left bg-[#182130] hover:bg-[#202d40] border border-[#94a3b8]/22 hover:border-[#eba030]/65 rounded-sm transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#f3f6fa]">
                      Parar para manutenção completa
                    </span>
                    <span className="font-mono tabular-nums text-xs text-[#eba030] whitespace-nowrap">
                      Parada de {maintenanceDuration} min
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#a8b6c7]">
                    {maintenanceDescription} O restante da fábrica continua
                    operando enquanto esta estação fica parada.
                  </p>
                </button>

                {/* Opção 2: Ajuste rápido */}
                <button
                  type="button"
                  onClick={() =>
                    onApplyIntervention(machine.id, 'quick_adjust')
                  }
                  className="w-full min-h-[68px] p-3.5 text-left bg-[#182130] hover:bg-[#202d40] border border-[#94a3b8]/22 hover:border-[#4ab2d4]/65 rounded-sm transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#f3f6fa]">
                      Fazer ajuste rápido
                    </span>
                    <span className="font-mono tabular-nums text-xs text-[#4ab2d4] whitespace-nowrap">
                      Parada de 12 min
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#a8b6c7]">
                    {quickAdjustDescription}
                  </p>
                </button>

                {machine.id === 'packaging' && factoryIssues.tapeRemaining <= 14 && factoryIssues.spareTapeRolls > 0 && (
                  <button
                    type="button"
                    onClick={() => onApplyIntervention(machine.id, 'replace_tape')}
                    className="w-full min-h-[68px] p-3.5 text-left bg-[#202019] hover:bg-[#2c2a1c] border border-[#eab308]/35 hover:border-[#eab308]/65 rounded-sm transition-colors cursor-pointer space-y-1"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-[#f3f6fa]">Trocar rolo de fita</span>
                      <span className="font-mono tabular-nums text-xs text-[#fbbf24] whitespace-nowrap">7 min</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#c4b98f]">
                      Instala um rolo reserva. A máquina fica parada durante a troca; o estado mecânico do cabeçote não muda.
                    </p>
                  </button>
                )}

                {/* Opção 3: Continuar produzindo */}
                <button
                  type="button"
                  onClick={() => onApplyIntervention(machine.id, 'continue')}
                  className="w-full min-h-[60px] p-3.5 text-left bg-[#151c28] hover:bg-[#1c2535] border border-[#94a3b8]/16 rounded-sm transition-colors cursor-pointer space-y-1"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#d4deea]">
                      Continuar produzindo
                    </span>
                    <span className="font-mono tabular-nums text-xs text-[#8d9cb0] whitespace-nowrap">
                      Sem parada
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#8d9cb0]">
                    Mantém a estação em marcha, assumindo o risco de desgaste ou
                    peças fora de padrão.
                  </p>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
