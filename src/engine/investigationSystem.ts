import { formatShiftTime } from './formatters';
import {
  IncidentState,
  InvestigationFinding,
  InvestigationTool,
  MachineId,
  MachineState,
  OrderState,
} from './types';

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
}

export function buildFindingSnapshot(
  ctx: SnapshotContext,
  machineId: MachineId,
  tool: InvestigationTool
): InvestigationFinding {
  const m = ctx.machines[machineId];
  const { incident, elapsedMin } = ctx;

  if (machineId === 'press') {
    return buildPressFinding(m, incident, elapsedMin, tool);
  }
  if (machineId === 'assembly') {
    return buildAssemblyFinding(
      m,
      incident,
      ctx.assemblyBufferCount,
      elapsedMin,
      tool
    );
  }
  return buildPackagingFinding(
    m,
    incident,
    ctx.belt2Count + ctx.packagingBufferCount,
    ctx.defectivePacked,
    ctx.orders,
    elapsedMin,
    tool
  );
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

      return {
        tool,
        machineId: 'press',
        capturedAtMin: elapsedMin,
        title: 'Inspeção mecânica — Leituras da Prensa P-01',
        summary: `Vibração ${vibLabel.toLowerCase()} (${m.vibration.toFixed(1)} mm/s) e bloco térmico em ${Math.round(m.temperature)} °C.`,
        details: [
          `Conservação: ${Math.round(m.conservation)}% · Desgaste acumulado: ${Math.round(m.wear)}%`,
          `Temperatura hidráulica: ${Math.round(m.temperature)} °C (${tempLabel})`,
          `Vibração da base: ${m.vibration.toFixed(1)} mm/s (${vibLabel})`,
          `Eficiência operacional atual: ${Math.round(m.efficiency)}%`,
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
            `Qualidade estimada do lote: ${Math.round(m.productionQuality)}%`,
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
            `Qualidade estimada na saída: ${Math.round(m.productionQuality)}%`,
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
          `Qualidade estimada na saída: ${Math.round(m.productionQuality)}%`,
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

    case 'inspect':
      return {
        tool,
        machineId: 'assembly',
        capturedAtMin: elapsedMin,
        title: 'Inspeção mecânica — Estação M-02',
        summary: `Temperatura (${Math.round(m.temperature)} °C) e vibração (${m.vibration.toFixed(1)} mm/s) dentro do esperado para os atuadores.`,
        details: [
          `Conservação: ${Math.round(m.conservation)}% · Desgaste: ${Math.round(m.wear)}%`,
          `Eficiência efetiva atual: ${Math.round(m.efficiency)}%`,
          'Nenhuma folga estrutural evidente nos guias pneumáticos.',
        ],
      };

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
          details: [`Qualidade da saída: ${Math.round(m.productionQuality)}%`],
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
          `Parte dos defeitos sutis acaba passando montada (${Math.round(m.productionQuality)}% qualidade).`,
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
  const starved = m.status === 'STARVED' && upstreamQueue === 0;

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

    case 'inspect':
      return {
        tool,
        machineId: 'packaging',
        capturedAtMin: elapsedMin,
        title: 'Inspeção mecânica — Empacotadora E-03',
        summary: `Conjunto mecânico frio e estável (${Math.round(m.temperature)} °C · ${m.vibration.toFixed(1)} mm/s).`,
        details: [
          `Conservação: ${Math.round(m.conservation)}% · Desgaste: ${Math.round(m.wear)}%`,
          `Eficiência do turno: ${Math.round(m.efficiency)}% (afetada por eventuais esperas de entrada)`,
        ],
      };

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
          details: [`Qualidade do lote embalado: ${Math.round(m.productionQuality)}%`],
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
