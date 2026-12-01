import React from 'react';
import {
  formatShiftTime,
  getInterventionLabel,
} from '../engine/formatters';
import { ShiftReport, TimelineEvent } from '../engine/types';

interface ShiftReportModalProps {
  report: ShiftReport;
  onRestart: () => void;
  onNewCompany: () => void;
}

function getCategoryLabel(cat: TimelineEvent['category']): {
  label: string;
  color: string;
} {
  switch (cat) {
    case 'factory_hidden':
      return { label: 'Fábrica', color: 'text-[#f87171]' };
    case 'clue':
      return { label: 'Pista', color: 'text-[#eba030]' };
    case 'player_investigation':
      return { label: 'Investigação', color: 'text-[#4ab2d4]' };
    case 'player_intervention':
      return { label: 'Intervenção', color: 'text-[#f3f6fa]' };
    case 'order':
      return { label: 'Pedido', color: 'text-[#42ba84]' };
    case 'management':
      return { label: 'Gestão', color: 'text-[#c3a3ee]' };
    case 'contract':
      return { label: 'Contrato', color: 'text-[#70d4a6]' };
    case 'logistics':
      return { label: 'Logística', color: 'text-[#72b9dc]' };
  }
}

export const ShiftReportModal: React.FC<ShiftReportModalProps> = ({
  report,
  onRestart,
  onNewCompany,
}) => {
  const allOrdersOnTime = report.orders.every((o) => o.onTime);

  return (
    <div
      className="fixed inset-0 z-40 bg-[#0a0e15]/88 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shift-report-title"
      data-testid="shift-report-modal"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-[#131924] border border-[#94a3b8]/22 rounded-md flex flex-col shadow-[0_20px_60px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Cabeçalho do encerramento do turno */}
        <div className="px-5 sm:px-7 py-5 border-b border-[#94a3b8]/16 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div>
            <div className="font-mono tabular-nums text-xs text-[#eba030] tracking-wide">
              {formatShiftTime(report.managementSummary.shiftCount * 480)} · Encerramento de {report.managementSummary.shiftCount} turno(s)
            </div>
            <h2
              id="shift-report-title"
              className="mt-1 font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold tracking-wide text-[#f3f6fa]"
            >
              Relatório do turno
            </h2>
          </div>

          <div className="flex flex-wrap gap-2"><button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="min-h-[44px] px-5 py-2.5 bg-[#eba030] hover:bg-[#f4ae42] text-[#111722] font-semibold text-sm rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Começar próximo dia
          </button><button type="button" onClick={onNewCompany} className="min-h-[44px] px-4 py-2.5 bg-[#253448] hover:bg-[#334761] text-[#dce7f3] font-semibold text-xs rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0">Nova empresa</button></div>
        </div>

        {/* Conteúdo rolável */}
        <div className="flex-1 overflow-y-auto industrial-scroll px-5 sm:px-7 py-6 space-y-7">
          {/* Métricas principais */}
          <section aria-label="Resumo de produção">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-[#182130] border border-[#94a3b8]/14 rounded-sm p-3.5">
                <div className="text-xs text-[#9aa8bb]">Produção total</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#f3f6fa]">
                  {report.totalProduced}
                </div>
                <div className="mt-0.5 text-[11px] text-[#8d9cb0]">
                  caixas expedidas
                </div>
              </div>

              <div className="bg-[#182130] border border-[#94a3b8]/14 rounded-sm p-3.5">
                <div className="text-xs text-[#9aa8bb]">Caixas aprovadas</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#42ba84]">
                  {report.goodBoxes}
                </div>
                <div className="mt-0.5 text-[11px] text-[#8d9cb0]">
                  dentro do padrão
                </div>
              </div>

              <div className="bg-[#182130] border border-[#94a3b8]/14 rounded-sm p-3.5">
                <div className="text-xs text-[#9aa8bb]">Defeituosas</div>
                <div
                  className={`mt-1 font-mono tabular-nums text-2xl font-bold ${
                    report.defectiveBoxes > 0
                      ? 'text-[#f87171]'
                      : 'text-[#e6edf5]'
                  }`}
                >
                  {report.defectiveBoxes}
                </div>
                <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#8d9cb0]">
                  {report.defectRatePercent}% da expedição
                </div>
              </div>

              <div className="bg-[#182130] border border-[#94a3b8]/14 rounded-sm p-3.5">
                <div className="text-xs text-[#9aa8bb]">Refugo montagem</div>
                <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#eba030]">
                  {report.scrappedAtAssembly}
                </div>
                <div className="mt-0.5 text-[11px] text-[#8d9cb0]">
                  peças descartadas
                </div>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3" aria-label="Tempo dedicado à gestão">
            <div className="bg-[#182130] border border-[#94a3b8]/14 rounded-sm p-3.5">
              <div className="text-xs text-[#9aa8bb]">Tempo investigando</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#4ab2d4]">{report.investigationTimeMin.toFixed(1)} min</div>
            </div>
            <div className="bg-[#182130] border border-[#94a3b8]/14 rounded-sm p-3.5">
              <div className="text-xs text-[#9aa8bb]">Tempo em intervenções</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-[#eba030]">{report.interventionTimeMin.toFixed(1)} min</div>
            </div>
          </section>

          <section aria-label="Resumo gerencial" className="border border-[#94a3b8]/16 bg-[#182130] rounded-sm p-4">
            <h3 className="text-sm font-semibold text-[#eaf0f7]">Resultado da gestão</h3>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><div className="text-[10px] text-[#8fa0b4]">Caixa final</div><div className="mt-1 text-sm font-mono font-bold text-[#eaf0f7]">R$ {report.managementSummary.cashEnd.toLocaleString('pt-BR')}</div></div>
              <div><div className="text-[10px] text-[#8fa0b4]">Reputação</div><div className="mt-1 text-sm font-mono font-bold text-[#70d4a6]">{report.managementSummary.reputation}/100</div></div>
              <div><div className="text-[10px] text-[#8fa0b4]">Contratos concluídos</div><div className="mt-1 text-sm font-mono font-bold text-[#eaf0f7]">{report.managementSummary.completedContracts}</div></div>
              <div><div className="text-[10px] text-[#8fa0b4]">Contratos perdidos</div><div className="mt-1 text-sm font-mono font-bold text-[#f28a7e]">{report.managementSummary.failedContracts}</div></div>
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 border-t border-[#94a3b8]/12 pt-3 text-[10px] text-[#9aaabe]"><span>Dia {report.managementSummary.companyDay}</span><span>Habilidade média {report.managementSummary.averageSkill}%</span><span>Conhecimento médio {report.managementSummary.averageKnowledge}%</span><span>Pesquisa {report.managementSummary.researchPoints} pts</span><span>Horas extras: R$ {report.managementSummary.overtimeCost.toLocaleString('pt-BR')}</span><span>Bônus: R$ {report.managementSummary.bonuses.toLocaleString('pt-BR')}</span><span>Treinamentos: R$ {report.managementSummary.trainingCost.toLocaleString('pt-BR')}</span><span>Defeitos barrados: {report.managementSummary.defectsCaught}</span><span>Admissões: {report.managementSummary.hires}</span><span>Saídas: {report.managementSummary.departures}</span></div>
            <div className="mt-3 text-[11px] leading-relaxed text-[#9aaabe]">Estoque final: {report.managementSummary.rawMaterial} unidades de matéria-prima e {report.managementSummary.finishedGoods} caixas prontas. Moral: {report.managementSummary.workerMorale}% · fadiga: {report.managementSummary.workerFatigue}%.</div>
            {report.managementSummary.facilities.length > 0 && <div className="mt-2 text-[11px] text-[#c2d0de]">Instalações concluídas: {report.managementSummary.facilities.join(' · ')}.</div>}
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-[#94a3b8]/12 pt-3">
              <div><div className="text-[10px] text-[#8fa0b4]">Funcionários</div><div className="mt-1 text-sm font-mono font-bold text-[#eaf0f7]">{report.managementSummary.employees}</div></div>
              <div><div className="text-[10px] text-[#8fa0b4]">Folha</div><div className="mt-1 text-sm font-mono font-bold text-[#e7b45e]">R$ {report.managementSummary.totalPayroll.toLocaleString('pt-BR')}</div></div>
              <div><div className="text-[10px] text-[#8fa0b4]">Receitas</div><div className="mt-1 text-sm font-mono font-bold text-[#70d4a6]">R$ {report.managementSummary.totalRevenue.toLocaleString('pt-BR')}</div></div>
              <div><div className="text-[10px] text-[#8fa0b4]">Despesas</div><div className="mt-1 text-sm font-mono font-bold text-[#f28a7e]">R$ {report.managementSummary.totalExpenses.toLocaleString('pt-BR')}</div></div>
            </div>
            {report.managementSummary.severancePaid > 0 && <div className="mt-2 text-[11px] text-[#f0a08e]">Rescisões sem justa causa: R$ {report.managementSummary.severancePaid.toLocaleString('pt-BR')}.</div>}
          </section>

          {/* Pedidos e prazos */}
          <section aria-label="Pedidos atendidos e atrasados" className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-wide text-[#f3f6fa]">
                Pedidos do turno
              </h3>
              <span
                className={`text-xs font-medium ${
                  allOrdersOnTime ? 'text-[#42ba84]' : 'text-[#eba030]'
                }`}
              >
                {allOrdersOnTime
                  ? 'Todos os prazos cumpridos'
                  : 'Houve atraso ou entrega incompleta'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {report.orders.map((o) => (
                <div
                  key={o.id}
                  className="bg-[#182130] border border-[#94a3b8]/14 rounded-sm p-4 space-y-2"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-sm text-[#f3f6fa]">
                      {o.name}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        o.onTime ? 'text-[#42ba84]' : 'text-[#f87171]'
                      }`}
                    >
                      {o.onTime
                        ? `No prazo (${formatShiftTime(o.completedAtMin!)})`
                        : o.completedAtMin !== null
                          ? `Atrasado (${formatShiftTime(o.completedAtMin)})`
                          : 'Não concluído'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#9aa8bb] font-mono tabular-nums">
                    <span>
                      Entregues: {o.deliveredUnits} / {o.targetUnits} caixas boas
                    </span>
                    <span>Prazo: {formatShiftTime(o.deadlineMin)}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Causa real e pistas disponíveis */}
          <section
            aria-label="Causa real da ocorrência e pistas disponíveis"
            className="bg-[#182130] border border-[#eba030]/35 rounded-sm p-4 sm:p-5 space-y-3"
          >
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-wide text-[#fbbf24]">
              O que realmente aconteceu na fábrica
            </h3>
            <p className="text-sm leading-relaxed text-[#e6edf5]">
              {report.rootCauseSummary}
            </p>
            <div className="pt-2 border-t border-[#94a3b8]/14">
              <div className="text-xs font-semibold text-[#c6d1df] mb-2">
                Pistas disponíveis antes das consequências:
              </div>
              <ul className="space-y-1.5 text-[13px] leading-relaxed text-[#a8b6c7]">
                {report.availableCluesSummary.map((clue, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span
                      className="mt-1.5 w-1.5 h-1.5 rounded-xs bg-[#eba030] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{clue}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Diagnóstico: identificados vs despercebidos */}
          <section
            aria-label="Análise da sua atenção"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            <div className="space-y-2.5">
              <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-wide text-[#42ba84]">
                Problemas identificados
              </h3>
              {report.identifiedIssues.length === 0 ? (
                <p className="text-sm text-[#8d9cb0]">
                  Nenhum dos desvios principais foi investigado ou tratado a
                  tempo.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {report.identifiedIssues.map((item) => (
                    <div
                      key={item.id}
                      className="bg-[#16202c] border border-[#42ba84]/25 rounded-sm p-3.5 space-y-1"
                    >
                      <div className="text-sm font-semibold text-[#f3f6fa]">
                        {item.title}
                      </div>
                      <p className="text-xs leading-relaxed text-[#b5c2d3]">
                        {item.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-wide text-[#f87171]">
                O que passou despercebido
              </h3>
              {report.missedIssues.length === 0 ? (
                <p className="text-sm text-[#8d9cb0]">
                  Você acompanhou toda a cadeia de causa e efeito ao longo do
                  turno.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {report.missedIssues.map((item) => (
                    <div
                      key={item.id}
                      className="bg-[#23191d] border border-[#f87171]/25 rounded-sm p-3.5 space-y-1"
                    >
                      <div className="text-sm font-semibold text-[#f3f6fa]">
                        {item.title}
                      </div>
                      <p className="text-xs leading-relaxed text-[#cfd6df]">
                        {item.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Decisões tomadas e consequências */}
          <section aria-label="Decisões tomadas" className="space-y-2.5">
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-wide text-[#f3f6fa]">
              Decisões e consequências
            </h3>
            <div className="divide-y divide-[#94a3b8]/14 border border-[#94a3b8]/16 rounded-sm bg-[#161e2b]">
              {report.decisions.map((dec, idx) => (
                <div key={idx} className="p-3.5 space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#f3f6fa]">
                      {getInterventionLabel(dec.type)} · {dec.machineLabel}
                    </span>
                    <span className="font-mono tabular-nums text-xs text-[#9aa8bb]">
                      {formatShiftTime(dec.timeMin)}
                      {dec.completedAtMin !== null &&
                      dec.completedAtMin > dec.timeMin
                        ? ` – ${formatShiftTime(dec.completedAtMin)}`
                        : ''}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#b5c2d3]">
                    {dec.outcomeNote}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Linha do tempo cronológica */}
          <section aria-label="Linha do tempo do turno" className="space-y-2.5">
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-wide text-[#f3f6fa]">
              Linha do tempo dos acontecimentos
            </h3>
            <div className="border border-[#94a3b8]/16 rounded-sm bg-[#161e2b] divide-y divide-[#94a3b8]/12">
              {report.timeline.map((evt) => {
                const cat = getCategoryLabel(evt.category);
                return (
                  <div
                    key={evt.id}
                    className="px-3.5 py-2.5 flex items-start gap-3 text-xs"
                  >
                    <span className="font-mono tabular-nums text-[#9aa8bb] w-11 shrink-0 pt-0.5">
                      {formatShiftTime(evt.timeMin)}
                    </span>
                    <span
                      className={`font-semibold w-24 shrink-0 pt-0.5 ${cat.color}`}
                    >
                      {cat.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#e6edf5]">
                        {evt.title}
                      </div>
                      <div className="text-[#9aa8bb] leading-relaxed">
                        {evt.description}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
