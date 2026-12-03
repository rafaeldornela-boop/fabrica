import { formatShiftTime } from './formatters';
import {
  EmployeeState,
  FactoryIssues,
  IncidentState,
  InvestigationFinding,
  InvestigationTool,
  MachineId,
  MachineState,
  OrderState,
  SpontaneousFaultKind,
  WorkerId,
  WorkerState,
} from './types';
import { buildLivingDialogue } from './workers';

export const INVESTIGATION_DURATIONS_MIN: Record<InvestigationTool, number> = {
  observe: 6,
  inspect: 8,
  history: 5,
  quality: 7,
  talk: 6,
};

export function getToolDescription(tool: InvestigationTool): string {
  switch (tool) {
    case 'observe':
      return 'Acompanhar movimento, ritmo e comportamento físico da máquina ao vivo.';
    case 'inspect':
      return 'Medir temperatura, vibração, desgaste, conservação e rendimento atual.';
    case 'history':
      return 'Ler cartões de manutenção anteriores e apontamentos do turno.';
    case 'quality':
      return 'Retirar amostra recente da saída para conferir acabamento e encaixe.';
    case 'talk':
      return 'Ouvir a percepção do operador sobre ruídos, fluxo e mudanças recentes.';
  }
}

export function getActiveCheckHint(
  machineId: MachineId,
  tool: InvestigationTool,
  progress: number
): string {
  const half = progress >= 0.45;
  if (tool === 'observe') {
    if (machineId === 'press') {
      return half
        ? 'Observando retorno do cabeçote e assentamento da chapa na matriz...'
        : 'Acompanhando alguns ciclos completos da prensa...';
    }
    if (machineId === 'assembly') {
      return half
        ? 'Verificando como as peças chegam da esteira e entram na pinça...'
        : 'Observando o encaixe das metades na estação...';
    }
    return half
      ? 'Conferindo cadência de alimentação da esteira e selagem das caixas...'
      : 'Observando entrada de conjuntos e saída para expedição...';
  }
  if (tool === 'inspect') {
    return half
      ? 'Estabilizando leitura de vibração na base e sensor térmico...'
      : 'Posicionando medidor de vibração e termômetro no bloco...';
  }
  if (tool === 'history') {
    return half
      ? 'Cruzando anotações do turno anterior com registros de hoje...'
      : 'Folheando fichas de manutenção do equipamento...';
  }
  if (tool === 'quality') {
    return half
      ? 'Medindo bordas, esquadro e folga de montagem na amostragem...'
      : 'Separando últimas peças da saída para conferência...';
  }
  return half
    ? 'Conversando sobre o que mudou desde o início do turno...'
    : 'Chamando o operador sem interromper a linha...';
}

export interface SnapshotContext {
  machines: Record<MachineId, MachineState>;
  incident: IncidentState;
  belt1Count: number;
  belt2Count: number;
  assemblyBufferCount: number;
  packagingBufferCount: number;
  defectivePacked: number;
  orders: OrderState[];
  elapsedMin: number;
  factoryIssues: FactoryIssues;
  workers?: Record<WorkerId, WorkerState>;
  employees?: EmployeeState[];
  activeShift?: 1 | 2 | 3;
}

export function buildFindingSnapshot(
  ctx: SnapshotContext,
  machineId: MachineId,
  tool: InvestigationTool
): InvestigationFinding {
  const m = ctx.machines[machineId];
  let finding: InvestigationFinding;

  if (machineId === 'press') {
    finding = buildPressFinding(m, ctx.incident, ctx.elapsedMin, tool);
  } else if (machineId === 'assembly') {
    finding = buildAssemblyFinding(m, ctx.incident, ctx.assemblyBufferCount, ctx.elapsedMin, tool);
    const leak = ctx.factoryIssues.assemblyLeak;
    if (ctx.factoryIssues.assemblyLeakSignalEmitted) {
      if (tool === 'talk') {
        finding.summary = leak >= 34
          ? '"A pinça está demorando para voltar e às vezes perde força no fechamento. Eu consigo compensar, mas o ritmo caiu."'
          : '"Notei que o braço está voltando um pouco mais devagar. Pode ser só uma variação de pressão."';
      }
      if (tool === 'observe') {
        finding.title = leak >= 34 ? 'Observação direta — Retorno pneumático irregular' : 'Observação direta — Pequena hesitação no retorno';
        finding.summary = leak >= 34
          ? 'O braço da pinça hesita antes de retornar e o próximo ciclo demora a começar.'
          : 'O movimento segue normal na maior parte do tempo, mas o retorno do braço não é sempre uniforme.';
      }
      if (tool === 'inspect') {
        finding.summary = `Leitura do conjunto em ${Math.round(m.temperature)} °C e ${m.vibration.toFixed(1)} mm/s. O retorno pneumático está menos estável sob carga.`;
      }
      if (tool === 'quality' && leak >= 34) {
        finding.title = 'Amostragem de conjuntos — Variação no fechamento';
        finding.summary = 'Alguns conjuntos recentes apresentam encaixe irregular, mesmo quando as peças chegam alinhadas da esteira.';
        finding.details.push(`Falhas acumuladas na estação: ${m.defectsGenerated}. A amostra indica variação no processo de montagem, mas não confirma a origem.`);
      }
      finding.details.push('Clara está acompanhando o retorno do atuador entre os ciclos; ainda não há confirmação da origem da perda de força.');
    }
  } else {
    finding = buildPackagingFinding(m, ctx.incident, ctx.belt2Count + ctx.packagingBufferCount, ctx.defectivePacked, ctx.orders, ctx.elapsedMin, tool);
    const bearing = ctx.factoryIssues.packagingBearingWear;
    const tape = ctx.factoryIssues.tapeRemaining;
    if (ctx.factoryIssues.packagingBearingSignalEmitted) {
      if (tool === 'talk') {
        finding.summary = bearing >= 38
          ? '"O cabeçote começou a roncar mais forte e a máquina está vibrando no fim da selagem. Não sei se é o eixo ou alguma peça solta."'
          : '"Tem um ruído diferente no fim do ciclo. Some rápido, mas está aparecendo com mais frequência."';
      }
      if (tool === 'observe') {
        finding.title = bearing >= 38 ? 'Observação direta — Vibração no conjunto de selagem' : 'Observação direta — Ruído intermitente';
        finding.summary = bearing >= 38
          ? 'O cabeçote vibra discretamente ao pressionar a fita e demora um pouco mais para concluir o movimento.'
          : 'Um ronco curto aparece no final de alguns ciclos, embora a selagem continue acontecendo.';
      }
      if (tool === 'inspect') {
        finding.summary = `Conjunto a ${Math.round(m.temperature)} °C e ${m.vibration.toFixed(1)} mm/s. A vibração está acima do comportamento habitual da estação.`;
      }
      if (tool === 'quality' && ctx.factoryIssues.packagingSealDefects > 0) {
        finding.title = 'Conferência de caixas — Aderência irregular';
        finding.summary = 'Algumas caixas apresentam pontos em que a fita não aderiu por igual. O defeito aparece na selagem, não no conjunto recebido da montagem.';
        finding.details.push(`Caixas com falha de selagem registradas: ${ctx.factoryIssues.packagingSealDefects}.`);
      }
      finding.details.push('O som parece vir da região do eixo de selagem, mas a inspeção ainda não confirma qual componente está causando o ruído.');
    }
    if (ctx.factoryIssues.tapeLowEmitted || ctx.factoryIssues.tapeOutEmitted) {
      if (tape <= 0 && tool === 'observe') {
        finding.title = 'Observação direta — Aplicador sem fita';
        finding.summary = 'A bobina chegou ao fim. O aplicador está sem material e a empacotadora não consegue fechar novas caixas.';
      }
      if (tape <= 0 && tool === 'talk') {
        finding.summary = '"O rolo acabou. A máquina está pronta, mas não tem como selar as caixas até colocar outro."';
      }
      if (tool === 'talk') {
        finding.details.push(tape > 0
          ? `Tiago estima que o rolo atual aguente mais ${tape} caixas e já deixou um reserva próximo à máquina.`
          : 'Tiago informou que o rolo acabou e que a máquina só volta a selar depois da reposição.');
      } else if (tool === 'observe') {
        finding.details.push(tape > 0
          ? 'O rolo de fita está visivelmente menor; há uma caixa de reserva ao lado da empacotadora.'
          : 'O aplicador está sem fita e a caixa de material reserva está ao alcance do operador.');
      } else if (tool === 'history') {
        finding.details.push(`Material restante no momento do registro: ${tape} caixas estimadas.`);
      }
    }
  }
  const fault = m.spontaneousFault;
  if (fault) {
    const faultLabels: Record<SpontaneousFaultKind, string> = {
      bearing_knock: 'Batida no mancal',
      pressure_surge: 'Pico de pressão hidráulica',
      sensor_drift: 'Deriva do sensor óptico',
      belt_slip: 'Patinação da correia',
    };
    const faultLabel = faultLabels[fault.kind];
    const faultObserveNote: Record<SpontaneousFaultKind, string> = {
      bearing_knock: 'Batida metálica intermitente no mancal durante a volta do eixo.',
      pressure_surge: 'Manômetro oscila em picos bruscos e há pequeno sopro de alívio na válvula.',
      sensor_drift: 'Sensor óptico pisca fora de tempo e provoca leve hesitação antes do disparo.',
      belt_slip: 'Correia de transmissão patina por uma fração de segundo na arrancada do ciclo.',
    };
    if (tool === 'observe') {
      fault.discoveredByPlayer = true;
      finding.details.unshift(`Sinal percebido no equipamento: ${faultObserveNote[fault.kind]}`);
    } else if (tool === 'inspect') {
      fault.discoveredByPlayer = true;
      const sevLabel =
        fault.severity >= 0.7
          ? 'severidade alta'
          : fault.severity >= 0.4
            ? 'severidade moderada'
            : 'sinal inicial';
      finding.details.unshift(`Medição detectou anomalia ativa (${faultLabel}, ${sevLabel}).`);
    } else if (tool === 'quality') {
      fault.discoveredByPlayer = true;
      finding.details.push(`Instabilidade de "${faultLabel}" está gerando variação intermitente nas últimas peças.`);
    }
  }

  if (m.commissioningStalled && m.commissioningStallReason) {
    finding.details.unshift(`Comissionamento travado: ${m.commissioningStallReason}`);
  }

  if (tool === 'talk') {
    const assignedEmp = ctx.employees?.find(
      (e) =>
        e.active &&
        (ctx.activeShift === undefined || e.shift === ctx.activeShift) &&
        e.assignedMachineId === machineId
    );
    const worker = assignedEmp?.linkedWorkerId
      ? ctx.workers?.[assignedEmp.linkedWorkerId]
      : ctx.employees
        ? undefined
        : ctx.workers?.[m.workerId];

    if (assignedEmp) {
      const behavior = worker ? worker.behavior : (assignedEmp.breakBehavior ?? 'working');
      const liveQuote = buildLivingDialogue({
        name: assignedEmp.name,
        personality: assignedEmp.personality,
        condition: assignedEmp.condition,
        behavior,
        pressured: assignedEmp.pressuredUntilMin > ctx.elapsedMin,
        onDayOff: assignedEmp.onDayOff,
        pendingRequest: assignedEmp.pendingRequest,
        skill: assignedEmp.skill,
        role: assignedEmp.role,
        assignedMachineId: assignedEmp.assignedMachineId,
        machine: m,
        incident: ctx.incident,
        issues: ctx.factoryIssues,
        commissioningStalled: m.commissioningStalled,
        commissioningStallReason: m.commissioningStallReason,
      });
      finding.title = `Conversa com ${assignedEmp.name}`;
      if (fault || m.commissioningStalled || assignedEmp.onDayOff || assignedEmp.pressuredUntilMin > ctx.elapsedMin || assignedEmp.condition.sleep >= 55 || assignedEmp.condition.stress >= 55 || assignedEmp.linkedWorkerId !== m.workerId) {
        finding.summary = liveQuote;
      } else if (!finding.details.includes(liveQuote)) {
        finding.details.unshift(liveQuote);
      }
      if (worker && worker.rememberedObservations.length > 0) {
        const memory = worker.rememberedObservations.slice(-2);
        finding.details.push(`${assignedEmp.name} também comentou: ${memory.join(' ')}`);
      }
    } else if (ctx.employees) {
      finding.title = `Posto sem operador — ${m.code}`;
      finding.summary = 'Ninguém está designado para esta estação no turno atual.';
      finding.details = ['Sem operador fixo no posto, a cadência cai e eventuais desvios passam sem observação humana.'];
    } else if (worker) {
      const liveQuote = buildLivingDialogue({
        name: worker.name,
        personality: worker.personality,
        condition: worker.condition,
        behavior: worker.behavior,
        pressured: worker.pressuredUntilMin > ctx.elapsedMin,
        onDayOff: worker.onDayOff,
        pendingRequest: worker.pendingRequest,
        skill: worker.competence * 100,
        machine: m,
        incident: ctx.incident,
        issues: ctx.factoryIssues,
        commissioningStalled: m.commissioningStalled,
        commissioningStallReason: m.commissioningStallReason,
      });
      if (fault || m.commissioningStalled || worker.onDayOff || worker.pressuredUntilMin > ctx.elapsedMin || worker.condition.sleep >= 55 || worker.condition.stress >= 55) {
        finding.summary = liveQuote;
      } else if (!finding.details.includes(liveQuote)) {
        finding.details.unshift(liveQuote);
      }
    }
  }
  return finding;
}

function buildPressFinding(
  m: MachineState,
  incident: IncidentState,
  elapsedMin: number,
  tool: InvestigationTool
): InvestigationFinding {
  const mis = incident.misalignment;

  switch (tool) {
    case 'observe': {
      if (m.status === 'MAINTENANCE' || m.status === 'ADJUSTING') {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Observação direta — Prensa parada',
          summary:
            'Prensa imobilizada no momento. Guias laterais abertas para acesso ao cabeçote.',
          details: [
            `Tempo restante de intervenção: ${Math.ceil(m.downtimeRemainingMin)} min.`,
          ],
        };
      }
      if (mis < 6) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Observação direta — Curso regular',
          summary:
            'Descida firme e retorno limpo do pistão. Nenhuma oscilação lateral perceptível.',
          details: [
            'Assentamento da chapa estável na matriz.',
            'Nenhuma névoa ou trepidação anormal na estrutura.',
          ],
        };
      }
      if (mis < 24) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Observação direta — Tremor sutil no fim do curso',
          summary:
            'Pequeno tremor lateral no cabeçote exatamente ao tocar a chapa. Estalo seco ao soltar.',
          details: [
            'Quase imperceptível de longe, mais claro próximo à coluna esquerda.',
            'Marcos parou para virar e conferir chapas na saída da esteira.',
          ],
        };
      }
      if (mis < 52) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Observação direta — Oscilação visível e névoa de óleo',
          summary:
            'Cabeçote desloca levemente para a esquerda ao comprimir e solta leve névoa quente na guia.',
          details: [
            'Cadência de batidas perdeu uniformidade.',
            'Algumas chapas descem na esteira levemente enviesadas.',
          ],
        };
      }
      return {
        tool,
        machineId: 'press',
        capturedAtMin: elapsedMin,
        title: 'Observação direta — Batida fora de centro',
        summary:
          'Guia direita segura por uma fração de segundo antes de liberar; a base vibra a cada golpe.',
        details: [
          'Liberação frequente de vapor de óleo aquecido junto ao cilindro.',
          'Ritmo visivelmente comprometido a cada estampagem.',
        ],
      };
    }

    case 'inspect': {
      const vibLabel =
        m.vibration < 2.5
          ? 'Estável'
          : m.vibration < 4.5
            ? 'Levemente elevada'
            : m.vibration < 7
              ? 'Irregular'
              : 'Crítica';
      const tempLabel =
        m.temperature < 50
          ? 'Normal'
          : m.temperature < 64
            ? 'Aquecendo'
            : 'Alta';

      const consLabel =
        m.conservation >= 78 ? 'Boa' : m.conservation >= 55 ? 'Regular' : 'Crítica';
      const wearText =
        m.wear >= 70 ? 'Desgaste elevado' : m.wear >= 38 ? 'Desgaste moderado' : 'Desgaste baixo';
      const effText =
        m.efficiency >= 82 ? 'Ritmo pleno' : m.efficiency >= 58 ? 'Ritmo reduzido' : 'Cadência comprometida';

      return {
        tool,
        machineId: 'press',
        capturedAtMin: elapsedMin,
        title: 'Inspeção mecânica — Leituras da Prensa P-01',
        summary: `Vibração ${vibLabel.toLowerCase()} (${m.vibration.toFixed(1)} mm/s) e bloco térmico em ${Math.round(m.temperature)} °C.`,
        details: [
          `Estado mecânico: Conservação ${consLabel.toLowerCase()} · ${wearText}`,
          `Temperatura hidráulica: ${Math.round(m.temperature)} °C (${tempLabel})`,
          `Vibração da base: ${m.vibration.toFixed(1)} mm/s (${vibLabel})`,
          `Desempenho operacional: ${effText}`,
        ],
      };
    }

    case 'history': {
      const recent = m.maintenanceHistory
        .slice(-5)
        .map((r) => `${r.timestampLabel}: ${r.note}`);
      return {
        tool,
        machineId: 'press',
        capturedAtMin: elapsedMin,
        title: 'Registros e histórico — Prensa P-01',
        summary: `${m.maintenanceHistory.length} apontamentos registrados até ${formatShiftTime(elapsedMin)}.`,
        details: recent,
      };
    }

    case 'quality': {
      if (mis < 10) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Amostragem de chapas — Padrão limpo',
          summary:
            'Amostra de 8 chapas recém-prensadas: corte uniforme e dobra no esquadro (0/8 defeitos).',
          details: [
            'Lote dentro do padrão dimensional esperado.',
            'Sem rebarbas ou marcas irregulares nas abas.',
          ],
        };
      }
      if (mis < 32) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Amostragem de chapas — Leve assimetria',
          summary:
            'Das últimas 8 chapas conferidas, 1 a 2 mostram marca assimétrica apenas na borda esquerda.',
          details: [
            'Variação sutil percebida na amostragem do lote.',
            'Defeito sutil, passa fácil sem olhar contra a luz.',
          ],
        };
      }
      return {
        tool,
        machineId: 'press',
        capturedAtMin: elapsedMin,
        title: 'Amostragem de chapas — Empeno recorrente',
        summary:
          'Boa parte das chapas amostradas apresenta aba empenada ou esmagamento lateral à esquerda.',
        details: [
          'Lote apresentando desvios frequentes na conformação.',
          'Peças nesse estado dificultam o encaixe no setor seguinte.',
        ],
      };
    }

    case 'talk': {
      if (m.status === 'MAINTENANCE' || m.status === 'ADJUSTING') {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Conversa com Marcos',
          summary:
            '"Tô acompanhando a parada aqui. Assim que liberar eu testo as primeiras chapas."',
          details: ['Operador concentrado na intervenção da prensa.'],
        };
      }
      if (mis < 10) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Conversa com Marcos',
          summary:
            '"A prensa tá firme hoje, batida limpa. Se mantiver assim, entregamos o lote da manhã tranquilo."',
          details: ['Marcos não notou alterações relevantes até o momento.'],
        };
      }
      if (mis < 28) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Conversa com Marcos',
          summary:
            '"Escutei um estalinho seco na descida faz um tempo. Achei umas chapas marcadas, mas pensei que fosse sujeira na matriz."',
          details: [
            'Operador percebeu mudança no som, sem identificar a origem mecânica.',
          ],
        };
      }
      if (mis < 55) {
        return {
          tool,
          machineId: 'press',
          capturedAtMin: elapsedMin,
          title: 'Conversa com Marcos',
          summary:
            '"Tô puxando peça da esteira toda hora pra conferir. Tem chapa saindo mordida de um lado só — não sei se é chapa ruim ou se algo folgou."',
          details: [
            'Preocupação visível do operador; inspeciona a saída entre ciclos.',
          ],
        };
      }
      return {
        tool,
        machineId: 'press',
        capturedAtMin: elapsedMin,
        title: 'Conversa com Marcos',
        summary:
          '"Chefe, a prensa tá brigando com a peça. Esquenta rápido e toda hora sai chapa torta. Se continuar assim vai travar a linha inteira."',
        details: [
          'Operador recomenda parada ou ajuste antes de agravar o desgaste.',
        ],
      };
    }
  }
}

function buildAssemblyFinding(
  m: MachineState,
  incident: IncidentState,
  bufferCount: number,
  elapsedMin: number,
  tool: InvestigationTool
): InvestigationFinding {
  const defectsArriving =
    incident.assemblyFirstDefectTimeMin !== null &&
    (!incident.rootCauseFixed || bufferCount > 0 || m.scrappedCount > 0);

  switch (tool) {
    case 'observe':
      if (!defectsArriving || incident.stage <= 1) {
        return {
          tool,
          machineId: 'assembly',
          capturedAtMin: elapsedMin,
          title: 'Observação direta — Encaixe fluido',
          summary:
            'Braços posicionadores trabalham sem trancos. Peças entram alinhadas e seguem para a esteira 2.',
          details: [`Buffer de entrada com ${bufferCount} peça(s) aguardando.`],
        };
      }
      return {
        tool,
        machineId: 'assembly',
        capturedAtMin: elapsedMin,
        title: 'Observação direta — Hesitação na pinça',
        summary:
          'A garra tenta fechar normalmente, mas algumas chapas entram enviesadas, exigindo segunda tentativa ou descarte.',
        details: [
          `Buffer de entrada acumulando (${bufferCount} peça(s) na bandeja).`,
          `Caixa de refugo já soma ${m.scrappedCount} peça(s) descartada(s).`,
        ],
      };

    case 'inspect': {
      const consAsm = m.conservation >= 78 ? 'boa' : m.conservation >= 55 ? 'regular' : 'comprometida';
      const wearAsm = m.wear >= 70 ? 'desgaste elevado' : m.wear >= 38 ? 'desgaste moderado' : 'desgaste baixo';
      const paceAsm = m.efficiency >= 82 ? 'Ritmo estável na estação' : m.efficiency >= 58 ? 'Ritmo oscila por gargalo ou folga' : 'Operação lenta';
      return {
        tool,
        machineId: 'assembly',
        capturedAtMin: elapsedMin,
        title: 'Inspeção mecânica — Estação M-02',
        summary: `Temperatura (${Math.round(m.temperature)} °C) e vibração (${m.vibration.toFixed(1)} mm/s) dentro do esperado para os atuadores.`,
        details: [
          `Estado mecânico: Conservação ${consAsm} · ${wearAsm}`,
          `Desempenho atual: ${paceAsm}`,
          'Nenhuma folga estrutural evidente nos guias pneumáticos.',
        ],
      };
    }

    case 'history':
      return {
        tool,
        machineId: 'assembly',
        capturedAtMin: elapsedMin,
        title: 'Registros e histórico — Montagem M-02',
        summary: `Apontamentos registrados até ${formatShiftTime(elapsedMin)}:`,
        details: m.maintenanceHistory
          .slice(-5)
          .map((r) => `${r.timestampLabel}: ${r.note}`),
      };

    case 'quality':
      if (!defectsArriving || incident.stage <= 1) {
        return {
          tool,
          machineId: 'assembly',
          capturedAtMin: elapsedMin,
          title: 'Amostragem de conjuntos — Sem folga',
          summary:
            'Conjuntos montados firmes e alinhados. Sem descartes relevantes na entrada.',
          details: ['Saída da montagem mantendo encaixe limpo.'],
        };
      }
      return {
        tool,
        machineId: 'assembly',
        capturedAtMin: elapsedMin,
        title: 'Amostragem de conjuntos — Encaixe forçado',
        summary:
          'Conjuntos recentes apresentam folga na aba lateral devido à geometria irregular da chapa recebida.',
        details: [
          `Peças refugadas na entrada até agora: ${m.scrappedCount}.`,
          'Parte dos defeitos sutis acaba passando montada para a etapa seguinte.',
        ],
      };

    case 'talk':
      if (!defectsArriving || incident.stage <= 1) {
        return {
          tool,
          machineId: 'assembly',
          capturedAtMin: elapsedMin,
          title: 'Conversa com Clara',
          summary:
            '"Aqui na montagem tá tudo tranquilo. As chapas tão chegando no esquadro e o encaixe vai direto."',
          details: ['Sem queixas sobre equipamento ou matéria-prima.'],
        };
      }
      return {
        tool,
        machineId: 'assembly',
        capturedAtMin: elapsedMin,
        title: 'Conversa com Clara',
        summary:
          '"Minha estação tá regulada, o problema é o que vem da esteira! Tem chapa chegando empenada — umas eu jogo no refugo, outras passam meio forçadas."',
        details: [
          'Clara aponta para peças acumuladas na entrada vindas do setor anterior.',
        ],
      };
  }
}

function buildPackagingFinding(
  m: MachineState,
  incident: IncidentState,
  upstreamQueue: number,
  defectivePacked: number,
  orders: OrderState[],
  elapsedMin: number,
  tool: InvestigationTool
): InvestigationFinding {
  const nextOrder =
    orders.find((o) => o.completedAtMin === null) ?? orders[orders.length - 1];
  const starved = (m.status === 'STARVED' || m.status === 'NO_MATERIAL') && upstreamQueue === 0;

  switch (tool) {
    case 'observe':
      if (!starved && incident.stage <= 2) {
        return {
          tool,
          machineId: 'packaging',
          capturedAtMin: elapsedMin,
          title: 'Observação direta — Selagem contínua',
          summary:
            'Abas fecham e recebem fita sem interrupções. Caixas seguem regularmente para o palete.',
          details: [`Entrada com ${upstreamQueue} conjunto(s) no fluxo.`],
        };
      }
      return {
        tool,
        machineId: 'packaging',
        capturedAtMin: elapsedMin,
        title: 'Observação direta — Alimentação irregular',
        summary:
          'A esteira passa intervalos vazia aguardando a Montagem, alternando com pequenos blocos de peças.',
        details: [
          `Status atual: ${starved ? 'Aguardando conjunto na entrada' : 'Processando em ritmo variável'}.`,
          'Seladora e aplicador de fita operando sem travamentos mecânicos.',
        ],
      };

    case 'inspect': {
      const consPack = m.conservation >= 78 ? 'boa' : m.conservation >= 55 ? 'regular' : 'comprometida';
      const wearPack = m.wear >= 70 ? 'desgaste elevado' : m.wear >= 38 ? 'desgaste moderado' : 'desgaste baixo';
      const pacePack = m.efficiency >= 82 ? 'Ritmo regular na selagem' : 'Ritmo afetado por esperas de entrada';
      return {
        tool,
        machineId: 'packaging',
        capturedAtMin: elapsedMin,
        title: 'Inspeção mecânica — Empacotadora E-03',
        summary: `Conjunto mecânico frio e estável (${Math.round(m.temperature)} °C · ${m.vibration.toFixed(1)} mm/s).`,
        details: [
          `Estado mecânico: Conservação ${consPack} · ${wearPack}`,
          `Desempenho do turno: ${pacePack}`,
        ],
      };
    }

    case 'history':
      return {
        tool,
        machineId: 'packaging',
        capturedAtMin: elapsedMin,
        title: 'Registros e histórico — Embalagem E-03',
        summary: `Apontamentos registrados até ${formatShiftTime(elapsedMin)}:`,
        details: m.maintenanceHistory
          .slice(-5)
          .map((r) => `${r.timestampLabel}: ${r.note}`),
      };

    case 'quality':
      if (defectivePacked === 0) {
        return {
          tool,
          machineId: 'packaging',
          capturedAtMin: elapsedMin,
          title: 'Conferência de caixas — Sem avarias detectadas',
          summary:
            'Caixas fechadas e etiquetadas corretamente. Nenhuma peça deformada identificada na amostragem.',
          details: ['Lote embalado segue dentro do padrão esperado.'],
        };
      }
      return {
        tool,
        machineId: 'packaging',
        capturedAtMin: elapsedMin,
        title: 'Conferência de caixas — Folgas em peças embaladas',
        summary: `Ao abrir caixas recentes, nota-se ${defectivePacked} unidade(s) no turno com conjunto montado sob esforço.`,
        details: [
          'A empacotadora fecha a caixa normalmente, mas o defeito já veio montado de trás.',
        ],
      };

    case 'talk':
      if (incident.stage <= 1 && defectivePacked === 0) {
        return {
          tool,
          machineId: 'packaging',
          capturedAtMin: elapsedMin,
          title: 'Conversa com Tiago',
          summary: `"Tô de olho no ${nextOrder.name}. Chegando peça no passo atual, sai tudo antes do prazo."`,
          details: [
            `Prazo do pedido em foco: ${formatShiftTime(nextOrder.deadlineMin)}.`,
          ],
        };
      }
      return {
        tool,
        machineId: 'packaging',
        capturedAtMin: elapsedMin,
        title: 'Conversa com Tiago',
        summary: `"A esteira deu umas esvaziadas feias e notei umas caixas com conjunto meio torto lá dentro. Se o ritmo não firmar, o ${nextOrder.name} vai apertar."`,
        details: [
          `Prazo atual do ${nextOrder.name}: ${formatShiftTime(nextOrder.deadlineMin)}.`,
        ],
      };
  }
}
