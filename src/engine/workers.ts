import { computeMachineUpgradeModifiers } from './equipmentCatalog';
import {
  PERSONALITY_PROFILES,
  SupervisorTeamEffect,
  computeConditionScore,
  isEmployeeAvailableForDuty,
  resolveEmployeeCapability,
} from './employeeEngine';
import { getShiftRoutinePhase } from './clock';
import { stepCorridorWalker } from './pathfinding';
import {
  EmployeeBubble,
  EmployeeRole,
  EmployeeState,
  FacilityState,
  FactoryIssues,
  IncidentState,
  MachineId,
  MachineState,
  MaintenanceTicket,
  ManagementState,
  OperatorCondition,
  WorkerBehavior,
  WorkerId,
  WorkerPersonality,
  WorkerState,
} from './types';

export const STATION_COORDS: Record<MachineId, { x: number; y: number }> = {
  press: { x: 2.8, y: 4.3 },
  assembly: { x: 7.0, y: 4.2 },
  packaging: { x: 8.0, y: 8.6 },
};

export function getStationCoords(machineId: MachineId): { x: number; y: number } {
  return STATION_COORDS[machineId] ?? STATION_COORDS.press;
}

export function createDefaultCondition(
  overrides: Partial<OperatorCondition> = {}
): OperatorCondition {
  return {
    hunger: 18,
    sleep: 16,
    bathroom: 14,
    stress: 18,
    discomfort: 20,
    motivation: 68,
    warningsCount: 0,
    environment: 62,
    ...overrides,
  };
}

export function getPersonalityLabel(personality: WorkerPersonality): string {
  switch (personality) {
    case 'calm':
      return 'Calmo';
    case 'grumpy':
      return 'Reclamão';
    case 'ambitious':
      return 'Ambicioso';
    case 'slacker':
      return 'Preguiçoso';
    case 'meticulous':
      return 'Detalhista';
    case 'talkative':
      return 'Conversador';
    case 'dedicated':
      return 'Dedicado';
    case 'distracted':
      return 'Distraído';
    case 'gossip':
      return 'Fofoqueiro';
    case 'sycophant':
      return 'Puxa-saco';
    case 'sincere':
      return 'Sincero';
    case 'liar':
      return 'Mentiroso';
    case 'explosive':
      return 'Explosivo';
    case 'insecure':
      return 'Inseguro';
    case 'competitive':
      return 'Competitivo';
    case 'responsible':
      return 'Responsável';
    case 'proactive':
      return 'Proativo';
    case 'balanced':
      return 'Equilibrado';
    case 'honest':
      return 'Honesto';
    case 'manipulative':
      return 'Manipulador';
    case 'collaborative':
      return 'Colaborativo';
  }
}

export function getPersonalityTraitHint(personality: WorkerPersonality): string {
  switch (personality) {
    case 'dedicated':
      return 'Segura o posto com firmeza e evita pausas sem necessidade.';
    case 'responsible':
      return 'Cumpre combinados, observa detalhes da linha e relata desvios reais.';
    case 'meticulous':
      return 'Acompanha ciclo a ciclo; nota vibração ou desalinhamento cedo.';
    case 'sincere':
      return 'Fala exatamente o que vê, mesmo quando a notícia não agrada.';
    case 'honest':
      return 'Assume erros com transparência e entrega relatos confiáveis sobre a produção.';
    case 'proactive':
      return 'Antecipa desvios, avisa riscos cedo e ajuda a destravar gargalos sem esperar ordem.';
    case 'collaborative':
      return 'Coopera bem com colegas e responde muito bem a orientações claras.';
    case 'balanced':
      return 'Mantém postura estável no cotidiano e acompanha o ritmo médio da equipe.';
    case 'ambitious':
      return 'Responde bem a metas e busca evolução, cursos e reconhecimento.';
    case 'competitive':
      return 'Acelera sob cobrança direta, mas se desgasta se for pressionado sem trégua.';
    case 'calm':
      return 'Mantém o passo estável no dia a dia; pressão excessiva tira sua precisão.';
    case 'talkative':
      return 'Observa o movimento do galpão e puxa conversa fácil pelos setores.';
    case 'grumpy':
      return 'Reclama de calor, ritmo e defeitos; cobranças seguidas geram atrito.';
    case 'distracted':
      return 'Desvia a atenção do painel com facilidade e comete erros quando cansado.';
    case 'slacker':
      return 'Procura brechas para encostar, cochilar ou esticar pausas fora do posto.';
    case 'gossip':
      return 'Circula entre colegas espalhando comentários nem sempre confiáveis.';
    case 'sycophant':
      return 'Agrada a chefia e costuma minimizar problemas reais do próprio setor.';
    case 'liar':
      return 'Inventa desculpas ou transfere culpa de defeitos para outras áreas.';
    case 'manipulative':
      return 'Distorce situações a seu favor e tenta transferir desgastes para colegas.';
    case 'explosive':
      return 'Perde a paciência rápido sob pressão e pode se recusar a operar.';
    case 'insecure':
      return 'Precisa de orientação clara; cobrança dura eleva erros e hesitação.';
  }
}

export function getSkillMasteryLabel(skill: number, experienceYears: number): string {
  if (skill >= 84 && experienceYears >= 4) return 'Referência técnica';
  if (skill >= 72) return 'Experiente';
  if (skill >= 56) return 'Consolidado';
  if (skill >= 40) return 'Em evolução';
  return 'Iniciante';
}

export function getEmployeeBehaviorLabel(
  behavior: string | undefined,
  onDayOff?: boolean
): string {
  if (onDayOff || behavior === 'day_off') return 'Em folga';
  switch (behavior) {
    case 'working':
      return 'Em atividade no setor';
    case 'checking_belt':
      return 'Conferindo esteira';
    case 'inspecting_scrap':
      return 'Inspecionando refugo';
    case 'looking_upstream':
      return 'Checando setor anterior';
    case 'repairing':
      return 'Em ajuste / manutenção';
    case 'checking_clipboard':
      return 'Conferindo apontamentos';
    case 'coffee_break':
      return 'Tomando café';
    case 'bathroom':
      return 'No banheiro';
    case 'chatting':
      return 'Conversando no galpão';
    case 'seeking_colleague':
      return 'Procurando colega para conversar';
    case 'wandering':
      return 'Circulando pela fábrica';
    case 'loitering':
      return 'Peruando fora do posto';
    case 'resting':
      return 'Em pausa autorizada';
    case 'napping':
      return 'Cochilando no descanso';
    case 'slacking':
      return 'Enrolando fora do posto';
    case 'refusing':
      return 'Recusando serviço após atrito';
    case 'complaining':
      return 'Reclamando do ritmo no posto';
    case 'training':
      return 'Em treinamento';
    case 'medical_leave':
      return 'Afastado (atestado médico)';
    default:
      return 'Em atividade';
  }
}

export function computeOperatorEffectiveness(
  condition: OperatorCondition,
  skill: number,
  experienceYears: number,
  certificationsCount: number,
  pressured: boolean,
  personality: WorkerPersonality = 'calm',
  roleCompatibility = 1
): {
  speedMultiplier: number;
  errorMultiplier: number;
  conditionScore: number;
  overstressed: boolean;
} {
  const mastery = Math.min(
    1,
    Math.max(
      0,
      (skill / 100) * 0.58 +
        Math.min(1, experienceYears / 8) * 0.27 +
        Math.min(1, certificationsCount / 3) * 0.15
    )
  );
  const resilience = 1 - mastery * 0.42;
  const conditionScore = computeConditionScore(condition, resilience);
  const profile = PERSONALITY_PROFILES[personality] ?? PERSONALITY_PROFILES.balanced;

  const masteryBonus =
    (0.94 + mastery * 0.24) * profile.speedBias * Math.max(0.72, roleCompatibility);
  const conditionFactor = 0.76 + (conditionScore / 100) * 0.3;

  const overstressed =
    pressured && (condition.stress >= profile.pressureTolerance || condition.sleep >= 76);

  let pressureFactor = 1.0;
  let pressureErrorFactor = 1.0;
  if (pressured) {
    if (overstressed) {
      pressureFactor = 0.82;
      pressureErrorFactor = 1.58;
    } else {
      pressureFactor = profile.pressureSpeedGain;
      pressureErrorFactor =
        personality === 'insecure' || personality === 'distracted'
          ? 1.38
          : profile.tier === 'rare_positive'
            ? 1.12
            : 1.2;
    }
  }

  const speedMultiplier = Math.max(
    0.52,
    Math.min(1.4, masteryBonus * conditionFactor * pressureFactor)
  );
  const compatError = roleCompatibility < 1 ? 1 + (1 - roleCompatibility) * 0.65 : 1;
  const errorMultiplier = Math.max(
    0.45,
    (1.28 - mastery * 0.52) *
      profile.errorBias *
      compatError *
      (1 + Math.max(0, 65 - conditionScore) * 0.015) *
      pressureErrorFactor
  );

  return {
    speedMultiplier,
    errorMultiplier,
    conditionScore,
    overstressed,
  };
}

export function resolvePressureReaction(params: {
  name: string;
  personality: WorkerPersonality;
  condition: OperatorCondition;
  pressureCountToday: number;
  absNowMin: number;
}): {
  stressDelta: number;
  motivationDelta: number;
  loyaltyDelta: number;
  refusesWork: boolean;
  refuseUntilMin: number;
  requestAfter: 'day_off' | 'raise' | null;
  reactionLine: string;
  timelineNote: string;
} {
  const { name, personality, condition, pressureCountToday, absNowMin } = params;
  const count = pressureCountToday + 1;

  if (personality === 'explosive' && (condition.stress >= 54 || count >= 2)) {
    return {
      stressDelta: 26,
      motivationDelta: -22,
      loyaltyDelta: -10,
      refusesWork: true,
      refuseUntilMin: absNowMin + 18,
      requestAfter: 'day_off',
      reactionLine: '"Chega! Não vou tocar essa máquina sob grito! Se vira aí um pouco."',
      timelineNote: `${name} explodiu com a cobrança e recusou o serviço temporariamente.`,
    };
  }

  if ((personality === 'grumpy' || personality === 'slacker') && count >= 2 && condition.stress >= 68) {
    return {
      stressDelta: 22,
      motivationDelta: -16,
      loyaltyDelta: -8,
      refusesWork: true,
      refuseUntilMin: absNowMin + 14,
      requestAfter: 'day_off',
      reactionLine: '"Assim não dá pra trabalhar. Vou parar uns minutos antes que dê problema maior."',
      timelineNote: `${name} cruzou os braços após cobranças seguidas e deixou o posto parado.`,
    };
  }

  if (
    personality === 'ambitious' ||
    personality === 'competitive' ||
    personality === 'dedicated' ||
    personality === 'proactive' ||
    personality === 'sycophant'
  ) {
    const overheated = count >= 3 || condition.stress >= 78;
    return {
      stressDelta: overheated ? 20 : 12,
      motivationDelta: overheated ? -8 : -2,
      loyaltyDelta: overheated ? -5 : -1,
      refusesWork: false,
      refuseUntilMin: -1,
      requestAfter: overheated ? 'raise' : null,
      reactionLine:
        personality === 'sycophant'
          ? '"Pode deixar comigo, chefe! Vou dobrar o esforço aqui agora mesmo!"'
          : personality === 'competitive'
            ? '"Pode cobrar! Vou mostrar que esse setor entrega mais rápido que o resto."'
            : personality === 'proactive'
              ? '"Entendido, vou ajustar a cadência e já sinalizo se algum ponto travar."'
              : '"Entendido, vou puxar o ritmo no limite pra entregar a meta."',
      timelineNote: overheated
        ? `${name} acelerou, mas começou a acusar desgaste por cobranças repetidas.`
        : `${name} aceitou a cobrança e elevou o ritmo no curto prazo.`,
    };
  }

  if (personality === 'insecure' || personality === 'calm' || personality === 'distracted') {
    return {
      stressDelta: 24,
      motivationDelta: -12,
      loyaltyDelta: -6,
      refusesWork: false,
      refuseUntilMin: -1,
      requestAfter: condition.stress + 24 >= 68 ? 'day_off' : null,
      reactionLine:
        personality === 'insecure'
          ? '"Tô tentando fazer certo, chefe... quando aperta assim eu acabo me atrapalhando no painel."'
          : '"Vou tentar apertar o passo, mas o cansaço tá cobrando erro na saída."',
      timelineNote: `${name} sentiu a pressão e passou a operar mais tenso e sujeito a falhas.`,
    };
  }

  return {
    stressDelta: 18,
    motivationDelta: -7,
    loyaltyDelta: -4,
    refusesWork: false,
    refuseUntilMin: -1,
    requestAfter: condition.stress + 18 >= 68 ? ((Math.floor(absNowMin) + name.length) % 2 === 0 ? 'day_off' : 'raise') : null,
    reactionLine:
      personality === 'liar' || personality === 'manipulative'
        ? '"Tô correndo já, chefe — o atraso aí veio do lote anterior, não foi meu não."'
        : personality === 'honest' || personality === 'collaborative'
          ? '"Vou acelerar o que der com segurança, mas o desgaste do turno tá pesando."'
          : '"Certo, vou puxar mais forte aqui na linha."',
    timelineNote: `${name} foi pressionado por maior cadência e acelerou sob estresse crescente.`,
  };
}

export function buildLivingDialogue(params: {
  name: string;
  personality: WorkerPersonality;
  condition: OperatorCondition;
  behavior: WorkerBehavior;
  pressured: boolean;
  onDayOff: boolean;
  pendingRequest: 'day_off' | 'raise' | null;
  skill: number;
  role?: EmployeeRole;
  assignedMachineId?: MachineId | null;
  machine?: MachineState;
  incident?: IncidentState;
  issues?: FactoryIssues;
  commissioningStalled?: boolean;
  commissioningStallReason?: string | null;
  activeTicket?: MaintenanceTicket | null;
}): string {
  const {
    personality,
    condition,
    behavior,
    pressured,
    onDayOff,
    pendingRequest,
    machine,
    incident,
    issues,
    commissioningStalled,
    commissioningStallReason,
    assignedMachineId,
    role,
    activeTicket,
  } = params;

  if (onDayOff) {
    return '"Tô descansando em casa hoje, chefe. Amanhã volto inteiro pra linha!"';
  }

  if (behavior === 'refusing') {
    return '"Dei um basta por uns minutos. Desse jeito, na base da pressão, eu não rendo nem com segurança."';
  }

  if (behavior === 'training') {
    return '"Tô focado no curso hoje, chefe. Assim que concluir, volto pro piso mais afiado."';
  }

  if (commissioningStalled && commissioningStallReason) {
    if (personality === 'slacker' || personality === 'liar') {
      return '"Rapaz, parei aqui nesse ajuste porque a peça veio fora do padrão do manual... me orienta aí que eu fecho."';
    }
    return `"Chefe, travei no comissionamento: ${commissioningStallReason} Preciso de uma orientação rápida."`;
  }

  if (pendingRequest === 'day_off') {
    return '"Não tô aguentando esse ritmo sem descanso, chefe. Preciso de uma folga hoje ou vou acabar errando peça."';
  }
  if (pendingRequest === 'raise') {
    return '"Tô puxando a linha no limite faz tempo. Se é pra segurar essa responsa, queria conversar sobre um reajuste."';
  }

  if (machine?.spontaneousFault) {
    const kind = machine.spontaneousFault.kind;
    if (personality === 'sycophant') {
      return '"Tá tudo sob controle aqui, chefe! Só um ruído passageiro, nada que atrapalhe sua meta."';
    }
    if (personality === 'liar') {
      return '"Aqui tá zerado, chefe! Se der variação lá na frente deve ser matéria-prima ruim mesmo."';
    }
    if (personality === 'meticulous' || personality === 'responsible' || personality === 'sincere') {
      return kind === 'bearing_knock'
        ? '"Escutei uma batida metálica ritmada no eixo agora há pouco — não parece folga normal de operação."'
        : kind === 'pressure_surge'
          ? '"A pressão subiu do nada no retorno e deu um tranco seco. Melhor olhar antes de abrir defeito."'
          : kind === 'sensor_drift'
            ? '"O sensor tá lendo atrasado de vez em quando; tem peça saindo fora do tempo."'
            : '"A correia deu uma patinada no arranque. Senti o cheiro de borracha quente."';
    }
    if (personality === 'explosive' || personality === 'grumpy') {
      return '"Essa máquina tá batendo feio demais! Se quebrar tudo aqui, depois não diga que não avisei."';
    }
    if (personality === 'slacker') {
      return '"Deu um barulhinho estranho aí na máquina, mas logo passa... toda máquina velha faz isso, né?"';
    }
    return '"Tem um comportamento estranho nessa estação — vale conferir eixo, sensor e correia."';
  }

  if (machine?.id === 'press' && incident && incident.misalignment >= 14) {
    if (personality === 'liar' || personality === 'slacker') {
      return '"Tem umas chapinhas saindo tortas, mas isso já veio assim do estoque de chapa..."';
    }
    if (personality === 'sycophant') {
      return '"A prensa tá uma beleza, chefe! Só uma marca leve aqui e ali, coisa mínima."';
    }
    if (personality === 'meticulous' || personality === 'sincere' || personality === 'responsible') {
      return '"A guia esquerda começou a trepidar no fim do curso antes mesmo das chapas marcarem."';
    }
  }

  if (machine?.id === 'assembly' && (issues?.assemblyLeak ?? 0) >= 14) {
    return personality === 'ambitious' || personality === 'competitive'
      ? '"A pinça pneumática está hesitando no retorno. Se resolvermos isso rápido, recupero o ritmo do lote."'
      : '"O braço tá voltando devagar, perdi a cadência duas vezes já."';
  }

  if (machine?.id === 'packaging' && (issues?.tapeRemaining ?? 46) <= 14) {
    return `"A fita tá quase no osso (${issues?.tapeRemaining ?? 0} caixas), mas deixei reserva separada."`;
  }

  if (pressured && condition.stress >= 58) {
    if (personality === 'grumpy' || personality === 'explosive') {
      return '"Mais pressão ainda, chefe? Assim a mão cansa e o refugo sobe!"';
    }
    if (personality === 'insecure') {
      return '"Tô tentando ir mais rápido como pediu, mas tô com medo de deixar defeito passar..."';
    }
    if (personality === 'calm') {
      return '"Tô tentando acelerar como pediu, mas sem respirar um pouco fica pesado."';
    }
    return '"Tô correndo pra bater a meta, mas a pressão tá batendo forte aqui."';
  }

  if (behavior === 'napping' || condition.sleep >= 68) {
    return personality === 'talkative' || personality === 'gossip'
      ? '"Se eu puder tomar um café agora, eu volto voando, chefe!"'
      : '"Tô cansado hoje, chefe... o olho tá até pesando na frente do painel."';
  }

  if (condition.hunger >= 66) {
    return '"Barriga já tá roncando forte aqui. Uma passada rápida no café salvava meu turno."';
  }

  if (condition.bathroom >= 70 || behavior === 'bathroom') {
    return '"Segurando desde cedo... só vou ali no banheiro rapidinho e já volto."';
  }

  if (behavior === 'slacking' || behavior === 'loitering' || behavior === 'wandering') {
    return personality === 'slacker' || personality === 'liar'
      ? '"Calma aí, chefe, só tava conferindo um negócio no outro corredor... tá tudo sob controle!"'
      : '"Dei uma volta rápida pra esticar as pernas e ver o movimento do galpão."';
  }

  if (behavior === 'seeking_colleague' || behavior === 'chatting') {
    return personality === 'gossip'
      ? '"Só fui trocar uma palavrinha ali... o pessoal do outro setor tá comentando um monte de coisa hoje."'
      : '"Só alinhando um detalhe rápido com o colega e já volto pro meu posto."';
  }

  if (condition.discomfort >= 64) {
    return '"Esse calor e a postura no posto tão acabando com a minha lombar hoje."';
  }

  if (role === 'mechanic' && behavior === 'working') {
    if (activeTicket) {
      if (activeTicket.isFakingWork) {
        return personality === 'sycophant'
          ? `"Já tô nos últimos ajustes da ${activeTicket.targetCode}, chefe! Logo mais libero zero bala!"`
          : `"Essas máquinas dão mais trabalho do que parece... já tô quase finalizando na ${activeTicket.targetCode}."`;
      }
      if (activeTicket.stage === 'awaiting_parts') {
        return `"Tô travado na ${activeTicket.targetCode} por falta de peça no estoque, chefe. Preciso de reposição ou aval pra medida provisória."`;
      }
      if (activeTicket.stage === 'awaiting_qualification') {
        return `"Não consigo concluir a ${activeTicket.targetCode} sem ferramenta específica ou habilitação técnica pro modelo."`;
      }
      if (activeTicket.stage === 'dispatching') {
        return `"Tô indo agora mesmo até a ${activeTicket.targetCode} atender o chamado."`;
      }
      if (activeTicket.stage === 'inspecting') {
        return `"Tô abrindo as proteções da ${activeTicket.targetCode} pra confirmar se há avaria real."`;
      }
      if (activeTicket.stage === 'fetching_parts') {
        return `"Fui na bancada separar peça e ferramenta pra fechar o serviço da ${activeTicket.targetCode}."`;
      }
      if (activeTicket.stage === 'repairing') {
        return `"Na ${activeTicket.targetCode}: ${activeTicket.visibleAction.toLowerCase()}."`;
      }
      if (activeTicket.stage === 'testing') {
        return `"Serviço montado na ${activeTicket.targetCode}. Tô rodando teste em carga antes de liberar."`;
      }
    }
    return personality === 'meticulous' || personality === 'dedicated' || personality === 'responsible'
      ? '"Bancada organizada e ferramentas conferidas. Fazendo ronda preventiva entre os setores."'
      : '"Tô por aqui na oficina aguardando chamado ou dando uma olhada no corredor."';
  }

  if (role === 'storekeeper' && behavior === 'working') {
    if (personality === 'liar' || personality === 'slacker') {
      return '"Tá tudo conferido e batendo certinho aqui no almoxarifado, chefe... pode ficar tranquilo."';
    }
    if (personality === 'meticulous' || personality === 'responsible' || personality === 'honest') {
      return '"Conferindo nota a nota no recebimento e mantendo cada código na sua prateleira."';
    }
    return '"Estou acompanhando as prateleiras, os pedidos da manutenção e o fluxo de embalagens."';
  }

  if (assignedMachineId === null && params.role === 'operator') {
    return '"Tô sem máquina fixa no momento, aguardando você me designar pra alguma estação."';
  }

  switch (personality) {
    case 'meticulous':
      return '"Tô conferindo as folgas ciclo a ciclo. Até aqui, tudo dentro do esperado."';
    case 'dedicated':
      return '"Focado no trabalho aqui, chefe. Não saio da linha enquanto o lote precisar."';
    case 'responsible':
      return '"Tô acompanhando cada detalhe do posto e anotando qualquer desvio real."';
    case 'sincere':
      return '"Sendo bem franco: o ritmo hoje tá exigindo atenção dobrada pra não escapar falha."';
    case 'ambitious':
      return '"Tô firme no ritmo! Se aparecer chance de curso ou promoção, pode contar comigo."';
    case 'competitive':
      return '"Quero fechar esse turno no topo da produção. Pode comparar os números depois!"';
    case 'talkative':
      return '"Hoje o galpão tá movimentado! Mas tô de olho aqui no posto, pode deixar."';
    case 'gossip':
      return '"Vi gente encostada ali perto do café agora pouco... mas aqui tô firme, viu?"';
    case 'sycophant':
      return '"Gestão impecável hoje, chefe! Tudo rodando que é uma maravilha por aqui!"';
    case 'liar':
      return '"Nenhuma falha minha aqui hoje, tudo rodando liso desde o início do turno."';
    case 'distracted':
      return '"Opa, chefe! Tava pensando num negócio aqui... mas a linha tá seguindo."';
    case 'insecure':
      return '"Tô seguindo o passo certinho; se notar algo fora do normal pode me avisar?"';
    case 'explosive':
      return '"Tô segurando o rojão aqui, só não me aperte sem necessidade que eu entrego."';
    case 'grumpy':
      return '"Tô tocando o serviço. Se não inventarem moda no meio do turno, a gente entrega."';
    case 'slacker':
      return '"Tranquilo demais hoje, chefe. Nem precisa se preocupar com esse lado aqui."';
    default:
      return '"Tudo certo por aqui, seguindo o passo normal da linha."';
  }
}

export function generateSpontaneousBubble(params: {
  employee: EmployeeState;
  allEmployees: EmployeeState[];
  machines: Record<MachineId, MachineState>;
  incident: IncidentState;
  issues: FactoryIssues;
  absNowMin: number;
  management?: ManagementState;
  elapsedMin?: number;
}): EmployeeBubble | null {
  const { employee, allEmployees, machines, incident, issues, absNowMin, management, elapsedMin } = params;
  if (!employee.active || employee.onDayOff) return null;
  const behavior = employee.breakBehavior ?? 'working';
  if (behavior === 'day_off' || behavior === 'training') return null;

  const machine = employee.assignedMachineId ? machines[employee.assignedMachineId] : undefined;
  const peers = allEmployees.filter((e) => e.active && e.id !== employee.id && e.shift === employee.shift);
  const seed =
    Math.floor(absNowMin * 3) +
    employee.id.charCodeAt(employee.id.length - 1) * 13 +
    employee.name.charCodeAt(0) * 7;
  const slackingPeer = peers.find((p) =>
    ['slacking', 'napping', 'loitering', 'coffee_break'].includes(p.breakBehavior ?? 'working')
  );
  const peer = slackingPeer ?? peers[seed % Math.max(1, peers.length)];

  const make = (
    text: string,
    kind: EmployeeBubble['kind'],
    unreliable = false,
    extra: Partial<EmployeeBubble> = {}
  ): EmployeeBubble => ({
    text,
    kind,
    unreliable,
    createdAtMin: absNowMin,
    expiresAtMin: absNowMin + 11,
    ...extra,
  });

  if (behavior === 'refusing') {
    return make('Não opero sob pressão!', 'complaint', false);
  }

  if (employee.pendingRequest === 'day_off') {
    return make('Preciso de folga hoje...', 'request', false);
  }
  if (employee.pendingRequest === 'raise') {
    return make('Esse ritmo pede reajuste.', 'request', false);
  }

  if (employee.role === 'mechanic' && employee.mechanicActionLabel && behavior === 'working') {
    if (employee.personality === 'liar' || employee.personality === 'slacker') {
      return make('Quase terminando aqui...', 'chatter', true);
    }
    if (employee.mechanicActionLabel.includes('Aguardando peça')) {
      return make('Faltando peça na oficina!', 'alert', false);
    }
    if (employee.mechanicActionLabel.includes('Testando')) {
      return make('Testando antes de liberar.', 'chatter', false);
    }
  }

  // Observação real da máquina atribuída (com distorções ou exageros por personalidade)
  if (machine?.spontaneousFault) {
    if (employee.personality === 'liar') {
      return make('Aqui tá liso, foi a esteira!', 'alert', true, { targetMachineId: machine.id });
    }
    if (employee.personality === 'sycophant') {
      return make('Tudo 100%, chefe!', 'chatter', true, { targetMachineId: machine.id });
    }
    if (employee.personality === 'explosive' || employee.personality === 'grumpy') {
      return make(`${machine.code} vai explodir assim!`, 'complaint', true, { targetMachineId: machine.id });
    }
    return make(`${machine.code} tá falhando!`, 'alert', false, { targetMachineId: machine.id });
  }

  if (machine?.id === 'press' && incident.misalignment >= 22) {
    if (employee.personality === 'liar') {
      return make('Chapa já veio torta!', 'alert', true, { targetMachineId: 'press' });
    }
    if (employee.personality === 'explosive' || employee.personality === 'insecure') {
      return make('A P-01 vai entortar o lote todo!', 'alert', true, { targetMachineId: 'press' });
    }
    if (employee.personality === 'meticulous' || employee.personality === 'sincere' || employee.personality === 'responsible') {
      return make('Guia da P-01 trepidando.', 'alert', false, { targetMachineId: 'press' });
    }
  }

  if (machine?.id === 'assembly' && issues.assemblyLeak >= 22) {
    return employee.personality === 'explosive'
      ? make('M-02 tá parando toda hora!', 'alert', true, { targetMachineId: 'assembly' })
      : make('Pinça M-02 perdendo força.', 'alert', false, { targetMachineId: 'assembly' });
  }
  if (machine?.id === 'packaging' && issues.tapeRemaining <= 12) {
    return make('Fita da E-03 acabando!', 'alert', false, { targetMachineId: 'packaging' });
  }

  // Necessidades físicas e queixas reais sem barra na UI
  if (employee.condition.sleep >= 68) {
    return make('Olho pesando... preciso de café.', 'complaint', false);
  }
  if (employee.condition.stress >= 72) {
    return employee.personality === 'explosive' || employee.personality === 'grumpy'
      ? make('Desse jeito ninguém aguenta o turno!', 'complaint', true)
      : make('Pressão alta demais hoje!', 'complaint', false);
  }
  if (employee.condition.discomfort >= 66) {
    return employee.personality === 'grumpy' || employee.personality === 'talkative'
      ? make('Tá fazendo uns 50 graus aqui dentro!', 'complaint', true)
      : make('Calor demais nesse posto...', 'complaint', false);
  }

  // Rumores e informações espontâneas ligadas ao momento real da empresa (sem virar tarefa obrigatória)
  const rumorTurn = Math.floor(absNowMin) + employee.id.charCodeAt(employee.id.length - 1);
  if (management && rumorTurn % 3 === 1) {
    const rumors: string[] = [];
    const activeSaleContracts = management.contracts.filter(
      (c) => c.status === 'active' && c.kind === 'sale'
    );
    const pendingSaleUnits = activeSaleContracts.reduce(
      (sum, c) => sum + Math.max(0, c.units - c.deliveredUnits),
      0
    );
    const directives = management.directives ?? [];
    const shiftPhase = getShiftRoutinePhase(
      elapsedMin ?? management.currentTimeMin ?? absNowMin,
      management.activeShift,
      management.shiftCount
    );

    if (
      management.logisticsZones.expeditionBoxes >= 14 ||
      (management.trip.active && management.trip.phase === 'return') ||
      activeSaleContracts.some((c) => c.deadlineMin - absNowMin <= 70 && c.deliveredUnits < c.units)
    ) {
      rumors.push('O pessoal da expedição tá reclamando dos atrasos dos caminhões.');
    }
    if (
      management.expansionLevel >= 1 ||
      management.installedAuxMachines.length >= 1 ||
      management.warehouse?.aisleCongested ||
      management.logisticsTasks.length >= 2
    ) {
      rumors.push('Com a fábrica maior, a logística do corredor ficou bem mais apertada.');
    }
    if (
      directives.includes('production') &&
      (machines.press.wear >= 40 ||
        machines.assembly.wear >= 40 ||
        management.maintenanceTickets.length > 0 ||
        management.qaMetrics.escapedDefectiveBoxes > 0)
    ) {
      rumors.push('Esse ritmo forte tá fazendo manutenção e QA correrem dobrado.');
    }
    if (
      directives.includes('cost') &&
      (management.workerFatigue >= 30 || employee.condition.stress >= 48)
    ) {
      rumors.push('Segurando custos desse jeito, o turno começa a sentir sobrecarga.');
    }
    if (pendingSaleUnits >= 45 || activeSaleContracts.length >= 2) {
      rumors.push('Contrato grande entrou na fila — vai exigir mais capacidade da linha.');
    }
    if (shiftPhase.id === 'shift_start') {
      rumors.push('Chegando pro turno e conferindo a linha antes de embalar.');
    } else if (shiftPhase.id === 'break_rotation') {
      rumors.push('Hora boa pra revezar um café rápido sem parar a produção.');
    } else if (shiftPhase.id === 'shift_handover') {
      rumors.push('Já organizando a passagem de bastão pro próximo turno.');
    } else if (shiftPhase.id === 'closing') {
      rumors.push('Últimos lotes antes de encerrar o expediente de hoje.');
    }
    if (rumors.length > 0) {
      const idx = (seed + employee.name.charCodeAt(0)) % rumors.length;
      return make(rumors[idx], 'chatter', false);
    }
  }

  const randomEveryday = [
    'Esqueci o feijão da marmita no ônibus...',
    'Quem mexeu no meu café? Tava pelando!',
    'O chefe tá olhando, finge que tá correndo!',
    'Essa empilhadeira passou raspando meu tênis!',
    'Se a P-01 espirrar eu corro direto pro pátio.',
    'Sexta tem pastel bom na barraquinha da esquina!',
    'Meu joelho esquerdo já previu chuva às 14h.',
    'Acho que esse relógio tá andando pra trás.',
    'Café da garrafa azul hoje tá parecendo diesel.',
    'Botina nova apertando o dedinho desde cedo...',
    'Sonhei que eu tava apertando parafuso de madrugada.',
    'Boato que hoje tem bolo de cenoura no refeitório!',
    'Cadê minha chave 13? Tava na mão agora há pouco!',
    'Essa música do rádio grudou que não sai mais...',
    'Se eu sumir, tô só conferindo o estoque ali atrás.',
    'Alguém roubou o controle do ventilador de novo!',
    'Perdi minha caneta azul pela terceira vez hoje.',
    'Dormi vendo replay do jogo no sofá ontem.',
    'Será que ainda sobrou café sem açúcar?',
    'A fila do vestiário hoje parecia pedágio.',
    'Quase abracei uma caixa achando que era colega.',
    'Se cair um parafuso aqui vira peça de museu.',
    'Minha coluna acabou de mandar um e-mail pro RH.',
    'Pedi marmita média e veio tamanho empilhadeira.',
    'Tô trabalhando no ritmo do pagode de sexta!',
    'O ônibus veio tão devagar que deu pra ler um manual.',
    'Juro que ouvi essa máquina suspirar agora.',
    'Se der 16h e chover, eu viro gerente do guarda-chuva.',
  ];

  // Humor e vida cotidiana aparecem organicamente nos balões dos funcionários
  const humorSlot = Math.floor(absNowMin * 1.7 + 0.01) + employee.id.charCodeAt(employee.id.length - 1) * 13 + employee.name.charCodeAt(0) * 7;
  if (humorSlot % 4 === 0) {
    return make(randomEveryday[humorSlot % randomEveryday.length], 'chatter', false);
  }

  // Exageros mesmo em condições leves
  if (
    (employee.personality === 'explosive' || employee.personality === 'grumpy' || employee.personality === 'talkative') &&
    humorSlot % 3 === 1
  ) {
    const exaggerations = [
      'A fila da esteira já tá dando três voltas!',
      'Esse barulho vai derrubar o telhado!',
      'Trabalhei por cinco pessoas hoje!',
      'Ficou uma eternidade esperando peça!',
    ];
    return make(exaggerations[humorSlot % exaggerations.length], 'complaint', true);
  }

  // Comportamento por todas as 16 personalidades
  if (employee.personality === 'gossip' && peer) {
    if (slackingPeer) {
      return make(`${slackingPeer.name} sumiu do setor...`, 'gossip', false, { aboutEmployeeId: slackingPeer.id });
    }
    const gossips = [
      `Ouvi que ${peer.name} quer pedir aumento.`,
      `${peer.name} anda distraído hoje...`,
      `Falaram que ${peer.name} quase dormiu ali.`,
    ];
    return make(gossips[humorSlot % gossips.length], 'gossip', true, { aboutEmployeeId: peer.id });
  }

  if (employee.personality === 'liar') {
    const lies = [
      'Produção aqui tá voando!',
      'Não fui eu que atrasei não.',
      'A máquina parada ali não é minha.',
      'Já conferi tudo faz meia hora.',
    ];
    return make(lies[humorSlot % lies.length], 'chatter', true);
  }

  if (employee.personality === 'sycophant') {
    return make(
      humorSlot % 2 === 0 ? 'Turno exemplar hoje, chefe!' : 'Sua gestão tá nota dez!',
      'chatter',
      true
    );
  }

  if (employee.personality === 'talkative' && peer) {
    return make(
      humorSlot % 2 === 0
        ? `Ei ${peer.name}, viu o movimento?`
        : `Depois te conto aquela de ontem, ${peer.name}!`,
      'chatter',
      false,
      { aboutEmployeeId: peer.id }
    );
  }

  if (employee.personality === 'competitive') {
    return make(
      humorSlot % 2 === 0 ? 'Quero liderar a produção hoje!' : 'Ninguém me passa nesse turno!',
      'chatter',
      false
    );
  }

  if (employee.personality === 'ambitious') {
    return make('Tô me preparando pra crescer aqui.', 'chatter', false);
  }

  if (employee.personality === 'distracted') {
    return make(
      humorSlot % 2 === 0 ? 'Opa... perdi a conta desse ciclo.' : 'Ué, onde eu deixei a chave?',
      'chatter',
      false
    );
  }

  if (employee.personality === 'slacker') {
    return make(
      humorSlot % 2 === 0 ? 'Dando aquela esticada básica...' : 'Já já o relógio anda mais rápido.',
      'chatter',
      false
    );
  }

  if (employee.personality === 'grumpy') {
    return make('Barulho demais nesse galpão...', 'complaint', false);
  }

  if (employee.personality === 'explosive') {
    return make('Se travar mais uma vez eu paro!', 'complaint', false);
  }

  if (employee.personality === 'insecure') {
    return make(
      humorSlot % 2 === 0 ? 'Será que essa peça tá boa?' : 'Acho que escutei um estalo...',
      'chatter',
      false
    );
  }

  if (employee.personality === 'meticulous') {
    return make(
      machine ? `Conferindo folga da ${machine.code}.` : 'Padrão e medida em dia.',
      'chatter',
      false
    );
  }

  if (employee.personality === 'calm') {
    return make(
      humorSlot % 2 === 0
        ? randomEveryday[(humorSlot + 7) % randomEveryday.length]
        : 'Cada coisa no seu tempo aqui.',
      'chatter',
      false
    );
  }

  if (employee.personality === 'sincere' || employee.personality === 'responsible' || employee.personality === 'dedicated') {
    if (employee.role === 'cleaner') return make('Corredor limpo evita tropeço.', 'chatter', false);
    if (employee.role === 'mechanic') return make('Rolamento e guia conferidos.', 'chatter', false);
    if (employee.role === 'quality') return make('Lote recente dentro do padrão.', 'chatter', false);
    if (employee.role === 'supervisor') return make('Acompanhando o ritmo dos postos.', 'chatter', false);
    if (employee.role === 'storekeeper') {
      return make(
        employee.storekeeperState?.visibleAction
          ? employee.storekeeperState.visibleAction.slice(0, 42)
          : 'Prateleiras e pedidos em dia.',
        'chatter',
        false
      );
    }
    return make(randomEveryday[(humorSlot + 3) % randomEveryday.length], 'chatter', false);
  }

  return make(randomEveryday[(humorSlot + 5) % randomEveryday.length], 'chatter', false);
}

export function createInitialWorkers(): Record<WorkerId, WorkerState> {
  return {
    marcos: {
      id: 'marcos',
      name: 'Marcos',
      role: 'Operador de Prensagem',
      machineId: 'press',
      x: 2.8,
      y: 4.3,
      targetX: 2.8,
      targetY: 4.3,
      facingAngle: -Math.PI / 2,
      walkCycle: 0,
      behavior: 'working',
      behaviorTimerMin: 4,
      concernLevel: 0,
      competence: 0.84,
      initiative: 0.62,
      reliability: 0.78,
      communication: 0.65,
      personality: 'meticulous',
      condition: createDefaultCondition({ hunger: 16, sleep: 14, stress: 18, motivation: 72 }),
      pressuredUntilMin: -1,
      restBreakUntilMin: -1,
      onDayOff: false,
      pendingRequest: null,
      lastDialogue: null,
      rememberedObservations: [],
      activeBubble: null,
    },
    clara: {
      id: 'clara',
      name: 'Clara',
      role: 'Operadora de Montagem',
      machineId: 'assembly',
      x: 7.0,
      y: 4.2,
      targetX: 7.0,
      targetY: 4.2,
      facingAngle: -Math.PI / 2,
      walkCycle: 0,
      behavior: 'working',
      behaviorTimerMin: 4,
      concernLevel: 0,
      competence: 0.78,
      initiative: 0.82,
      reliability: 0.9,
      communication: 0.86,
      personality: 'ambitious',
      condition: createDefaultCondition({ hunger: 15, sleep: 15, stress: 16, motivation: 76 }),
      pressuredUntilMin: -1,
      restBreakUntilMin: -1,
      onDayOff: false,
      pendingRequest: null,
      lastDialogue: null,
      rememberedObservations: [],
      activeBubble: null,
    },
    tiago: {
      id: 'tiago',
      name: 'Tiago',
      role: 'Operador de Embalagem',
      machineId: 'packaging',
      x: 8.0,
      y: 8.6,
      targetX: 8.0,
      targetY: 8.6,
      facingAngle: -Math.PI / 2,
      walkCycle: 0,
      behavior: 'working',
      behaviorTimerMin: 4,
      concernLevel: 0,
      competence: 0.72,
      initiative: 0.55,
      reliability: 0.68,
      communication: 0.74,
      personality: 'talkative',
      condition: createDefaultCondition({ hunger: 20, sleep: 20, stress: 19, motivation: 64 }),
      pressuredUntilMin: -1,
      restBreakUntilMin: -1,
      onDayOff: false,
      pendingRequest: null,
      lastDialogue: null,
      rememberedObservations: [],
      activeBubble: null,
    },
  };
}

export function evolveConditionStep(
  cond: OperatorCondition,
  params: {
    dt: number;
    behavior: WorkerBehavior;
    pressured: boolean;
    onDayOff: boolean;
    facilities: FacilityState[];
    cleanersOnDuty: number;
    comfortRelief: number;
    workerMorale: number;
    shift: 1 | 2 | 3;
    overtimeActive: boolean;
    machineFault: boolean;
    personality: WorkerPersonality;
    costFocus?: boolean;
    productionFocus?: boolean;
  }
): void {
  const {
    dt,
    behavior,
    pressured,
    onDayOff,
    facilities,
    cleanersOnDuty,
    comfortRelief,
    workerMorale,
    shift,
    overtimeActive,
    machineFault,
    personality,
    costFocus = false,
    productionFocus = false,
  } = params;

  const active = (t: FacilityState['type']) =>
    facilities.some((f) => f.type === t && f.constructionRemainingMin <= 0 && f.repairRemainingMin <= 0 && !f.issue);

  const hasCafeteria = active('cafeteria');
  const hasRest = active('rest_area');
  const hasRec = active('recreation_area');
  const hasLocker = active('locker_room');
  const hasVending = active('vending');

  const envScore = Math.max(
    25,
    Math.min(
      100,
      54 +
        (hasCafeteria ? 10 : 0) +
        (hasRest ? 10 : 0) +
        (hasRec ? 10 : 0) +
        (hasLocker ? 6 : 0) +
        Math.min(12, cleanersOnDuty * 4) +
        comfortRelief * 16 -
        (facilities.some((f) => Boolean(f.issue)) ? 8 : 0)
    )
  );
  cond.environment += (envScore - cond.environment) * Math.min(1, dt * 0.15);

  if (onDayOff || behavior === 'day_off') {
    cond.hunger = Math.max(5, cond.hunger - dt * 0.45);
    cond.sleep = Math.max(5, cond.sleep - dt * 0.52);
    cond.bathroom = Math.max(5, cond.bathroom - dt * 0.5);
    cond.stress = Math.max(5, cond.stress - dt * 0.48);
    cond.discomfort = Math.max(5, cond.discomfort - dt * 0.45);
    cond.motivation = Math.min(96, cond.motivation + dt * 0.18);
    return;
  }

  const isResting = behavior === 'resting' || behavior === 'coffee_break';
  const isNapping = behavior === 'napping';
  const isWc = behavior === 'bathroom';
  const isChatOrSlack =
    behavior === 'chatting' ||
    behavior === 'slacking' ||
    behavior === 'wandering' ||
    behavior === 'loitering' ||
    behavior === 'seeking_colleague';

  const hungerGain = isResting ? (hasCafeteria ? -1.4 : hasVending ? -0.9 : -0.45) : 0.14;
  cond.hunger = Math.max(0, Math.min(100, cond.hunger + dt * hungerGain));

  const shiftSleepMult = shift === 3 ? 1.45 : shift === 2 ? 1.18 : 1.0;
  const paceLoadMult = (costFocus ? 1.1 : 1) * (productionFocus ? 1.07 : 1);
  const sleepGain = isNapping
    ? -0.9
    : isResting
      ? hasRest
        ? -0.85
        : -0.42
      : 0.11 * shiftSleepMult * paceLoadMult * (overtimeActive ? 1.55 : 1) * (1 - comfortRelief * 0.3);
  cond.sleep = Math.max(0, Math.min(100, cond.sleep + dt * sleepGain));

  const wcGain = isWc ? -2.8 : 0.13;
  cond.bathroom = Math.max(0, Math.min(100, cond.bathroom + dt * wcGain));

  const personalityStress =
    personality === 'grumpy' || personality === 'explosive' || personality === 'insecure'
      ? 1.28
      : personality === 'calm' || personality === 'dedicated' || personality === 'responsible'
        ? 0.72
        : 1.0;
  const stressRate = isResting
    ? -0.65 - (hasRec ? 0.25 : 0) - (hasRest ? 0.2 : 0)
    : isChatOrSlack
      ? -0.18
      : (0.045 +
          (pressured ? 0.34 : 0) +
          (costFocus ? 0.032 : 0) +
          (productionFocus ? 0.018 : 0) +
          (overtimeActive ? 0.12 : 0) +
          (machineFault ? 0.08 : 0) -
          (hasRec ? 0.03 : 0) -
          (hasRest ? 0.025 : 0)) *
        personalityStress;
  cond.stress = Math.max(0, Math.min(100, cond.stress + dt * stressRate));

  const discomfortRate = isResting
    ? -0.55
    : 0.085 * (costFocus ? 1.14 : 1) * (1 - comfortRelief * 0.75) - (hasLocker ? 0.015 : 0) - cleanersOnDuty * 0.008;
  cond.discomfort = Math.max(0, Math.min(100, cond.discomfort + dt * discomfortRate));

  const targetMotivation = Math.max(
    18,
    Math.min(
      98,
      workerMorale * 0.55 +
        cond.environment * 0.35 -
        cond.stress * 0.22 -
        (pressured ? 10 : 0) +
        (isResting ? 6 : 0)
    )
  );
  cond.motivation += (targetMotivation - cond.motivation) * Math.min(1, dt * 0.08);
}

export function updateWorkers(
  workers: Record<WorkerId, WorkerState>,
  machines: Record<MachineId, MachineState>,
  incident: IncidentState,
  belt2Count: number,
  packagingBufferCount: number,
  elapsedMin: number,
  gameDt: number,
  issues?: FactoryIssues,
  workerFatigue = 0,
  workerMorale = 60,
  supervisorsOnDuty = 0,
  supervisorInitiative = 0,
  facilities: FacilityState[] = [],
  cleanersOnDuty = 0,
  linkedEmployees: Partial<Record<WorkerId, EmployeeState>> = {},
  overtimeActive = false,
  absoluteNowMin = elapsedMin,
  supervisorEffect?: SupervisorTeamEffect,
  directives: string[] = []
): void {
  const phaseIndex = Math.floor(elapsedMin / 4.5);
  const remember = (worker: WorkerState, note: string) => {
    if (!worker.rememberedObservations.includes(note) && worker.rememberedObservations.length < 5) {
      worker.rememberedObservations.push(note);
    }
  };
  if (incident.misalignment >= Math.max(10, 24 - workers.marcos.competence * 10)) {
    remember(
      workers.marcos,
      workers.marcos.reliability > 0.72
        ? 'A guia esquerda vibra no retorno do cabeçote; o tremor começou antes das primeiras chapas tortas.'
        : 'Acho que a guia esquerda está vibrando um pouco no retorno do cabeçote.'
    );
  }
  if ((issues?.assemblyLeak ?? 0) >= 12) {
    remember(workers.clara, 'O braço pneumático está demorando para voltar e às vezes perde força no fechamento.');
  }
  if ((issues?.packagingBearingWear ?? 0) >= 14) {
    remember(workers.tiago, 'Um ruído curto aparece no eixo de selagem, principalmente no fim do ciclo.');
  }
  if ((issues?.tapeRemaining ?? 46) <= 14) {
    remember(workers.tiago, 'O rolo de fita está no fim; deixei uma reserva perto da máquina.');
  }

  for (const id of ['marcos', 'clara', 'tiago'] as WorkerId[]) {
    const worker = workers[id];
    const emp = linkedEmployees[id];
    if (emp) {
      const cap = resolveEmployeeCapability(emp, {
        activity: 'production',
        supervised: supervisorEffect ? supervisorEffect.hasSupervisor : supervisorsOnDuty > 0,
        supervisorQuality: supervisorEffect?.effectiveQuality,
      });
      worker.competence = Math.max(0.25, Math.min(1, cap.relevantCompetency / 100));
      worker.condition.warningsCount = emp.warnings.length;
      worker.pressuredUntilMin = emp.pressuredUntilMin;
      worker.restBreakUntilMin = emp.restBreakUntilMin;
      worker.onDayOff = emp.onDayOff || !isEmployeeAvailableForDuty(emp);
      worker.pendingRequest = emp.pendingRequest;
      worker.personality = emp.personality;
      if (emp.assignedMachineId) {
        worker.machineId = emp.assignedMachineId;
      }
      worker.activeBubble = emp.activeBubble ?? null;
    }

    const machine = machines[worker.machineId];
    const stationMods = computeMachineUpgradeModifiers(machine.installedUpgrades);
    const pressured = worker.pressuredUntilMin > absoluteNowMin;

    evolveConditionStep(worker.condition, {
      dt: gameDt,
      behavior: worker.behavior,
      pressured,
      onDayOff: worker.onDayOff,
      facilities,
      cleanersOnDuty,
      comfortRelief: stationMods.fatigueRelief,
      workerMorale,
      shift: emp?.shift ?? 1,
      overtimeActive,
      machineFault: Boolean(machine.spontaneousFault),
      personality: worker.personality,
      costFocus: directives.includes('cost'),
      productionFocus: directives.includes('production'),
    });

    if (emp) {
      emp.condition = { ...worker.condition };
      if (pressured && worker.condition.stress >= 68 && !emp.pendingRequest) {
        const seed = (Math.floor(elapsedMin) + emp.id.charCodeAt(emp.id.length - 1)) % 2;
        emp.pendingRequest = seed === 0 ? 'day_off' : 'raise';
        worker.pendingRequest = emp.pendingRequest;
      }
    }
  }

  // Pausas em rodízio e necessidades naturais (sem esvaziar todas as estações ao mesmo tempo).
  const previousBreakSlot = Math.floor(Math.max(0, elapsedMin - gameDt) / 105);
  const currentBreakSlot = Math.floor(elapsedMin / 105);
  if (currentBreakSlot > previousBreakSlot && currentBreakSlot > 0) {
    const ids: WorkerId[] = ['marcos', 'clara', 'tiago'];
    const worker = workers[ids[(currentBreakSlot - 1) % ids.length]];
    const emp = linkedEmployees[worker.id];
    const machine = machines[worker.machineId];
    const stationMods = computeMachineUpgradeModifiers(machine.installedUpgrades);
    const effectiveFatigue = workerFatigue * (1 - stationMods.fatigueRelief);
    const cond = worker.condition;
    const isSlackerish =
      worker.personality === 'slacker' ||
      worker.personality === 'distracted' ||
      worker.personality === 'gossip';
    const isDedicated =
      worker.personality === 'dedicated' || worker.personality === 'responsible';

    const alreadyAnotherAway = Object.values(workers).some(
      (other) =>
        other.id !== worker.id &&
        ['coffee_break', 'bathroom', 'chatting', 'resting', 'napping', 'slacking'].includes(other.behavior)
    );
    const minuteInShift = elapsedMin % 480;
    const inMidShiftRotation = minuteInShift >= 190 && minuteInShift < 275;
    const needBreak =
      effectiveFatigue > (isDedicated ? 26 : 18) ||
      cond.sleep > 58 ||
      cond.bathroom > 65 ||
      cond.hunger > 62 ||
      (inMidShiftRotation && !alreadyAnotherAway && !directives.includes('cost')) ||
      (isSlackerish && effectiveFatigue > 12);

    if (
      !worker.onDayOff &&
      (!alreadyAnotherAway || cond.bathroom >= 72 || cond.sleep >= 72) &&
      !['coffee_break', 'chatting', 'bathroom', 'repairing', 'resting', 'napping', 'slacking', 'wandering', 'loitering', 'seeking_colleague', 'refusing', 'training', 'day_off'].includes(
        worker.behavior
      ) &&
      needBreak
    ) {
      let kind: WorkerBehavior;
      if (cond.bathroom >= 62) {
        kind = 'bathroom';
      } else if (cond.sleep >= 64 && worker.personality === 'slacker') {
        kind = 'napping';
      } else if (worker.personality === 'slacker' && cond.motivation < 65) {
        kind = 'slacking';
      } else if (worker.personality === 'gossip' && currentBreakSlot % 2 === 0) {
        kind = 'seeking_colleague';
      } else if (worker.personality === 'distracted' && currentBreakSlot % 2 === 1) {
        kind = 'wandering';
      } else {
        kind =
          currentBreakSlot % 3 === 0
            ? 'bathroom'
            : currentBreakSlot % 3 === 1
              ? 'coffee_break'
              : 'chatting';
      }
      worker.behavior = kind;
      worker.behaviorTimerMin = Math.max(
        3,
        Math.round((6 + (worker.reliability < 0.6 ? 4 : 0)) * (1 - stationMods.fatigueRelief * 0.45))
      );
      worker.lastBreakAtMin = elapsedMin;
      const peerTarget =
        worker.id === 'marcos' ? workers.clara : worker.id === 'clara' ? workers.tiago : workers.marcos;
      const destination =
        kind === 'coffee_break'
          ? { x: 4.1, y: 7.82 }
          : kind === 'napping'
            ? { x: 4.9, y: 8.1 }
            : kind === 'seeking_colleague'
              ? { x: Math.max(1.8, peerTarget.x - 0.55), y: peerTarget.y + 0.15 }
              : kind === 'wandering'
                ? { x: 5.15, y: 5.6 }
                : kind === 'chatting' || kind === 'slacking'
                  ? { x: 5.55, y: 7.35 }
                  : { x: 1.45, y: 7.82 };
      worker.targetX = destination.x;
      worker.targetY = destination.y;
      if (emp) {
        emp.breakBehavior = kind as EmployeeState['breakBehavior'];
        emp.breakStartedAtMin = absoluteNowMin;
      }
    }
  }

  const getStationAttentionFactor = (worker: WorkerState, machine: MachineState): number => {
    const stationMods = computeMachineUpgradeModifiers(machine.installedUpgrades);
    const effectiveFatigue = workerFatigue * (1 - stationMods.fatigueRelief);
    const emp = linkedEmployees[worker.id];
    const speedMultiplier = emp
      ? resolveEmployeeCapability(emp, {
          activity: 'production',
          pressured: worker.pressuredUntilMin > absoluteNowMin,
          supervised: supervisorEffect ? supervisorEffect.hasSupervisor : supervisorsOnDuty > 0,
          supervisorQuality: supervisorEffect?.effectiveQuality,
          machineCondition: machine.conservation,
        }).speedMultiplier
      : computeOperatorEffectiveness(
          worker.condition,
          worker.competence * 100,
          3,
          0,
          worker.pressuredUntilMin > absoluteNowMin,
          worker.personality
        ).speedMultiplier;
    const supFactor = supervisorEffect ? supervisorEffect.teamProductivityFactor : 1 + supervisorsOnDuty * 0.035;
    return Math.max(
      0.62,
      (1 -
        effectiveFatigue * 0.0014 +
        (workerMorale - 60) * 0.001 +
        stationMods.fatigueRelief * 0.08) *
        supFactor *
        speedMultiplier
    );
  };

  for (const id of ['marcos', 'clara', 'tiago'] as WorkerId[]) {
    const worker = workers[id];
    const emp = linkedEmployees[id];
    const machineId = emp?.assignedMachineId ?? worker.machineId;
    const machine = machines[machineId];

    // Se o funcionário mudou de cargo e está sem máquina atribuída
    if (emp && emp.assignedMachineId === null) {
      if (emp.onDayOff) {
        worker.onDayOff = true;
        worker.behavior = 'day_off';
        worker.targetX = 1.1;
        worker.targetY = 8.4;
      } else {
        const roleSpot =
          emp.role === 'mechanic'
            ? { x: 9.45, y: 3.85 }
            : emp.role === 'supervisor'
              ? { x: 5.15, y: 5.46 }
              : emp.role === 'quality'
                ? { x: 9.45, y: 7.45 }
                : emp.role === 'cleaner'
                  ? { x: 4.35, y: 6.45 }
                  : { x: 5.15, y: 7.1 };
        worker.behavior = (emp.breakBehavior as WorkerBehavior) ?? 'working';
        worker.targetX = roleSpot.x;
        worker.targetY = roleSpot.y;
      }
      moveWorkerTowardsTarget(worker, gameDt);
      continue;
    }

    if (emp && emp.refusingUntilMin > absoluteNowMin) {
      worker.behavior = 'refusing';
      const station = getStationCoords(machineId);
      worker.targetX = station.x + 0.35;
      worker.targetY = station.y + 0.55;
      moveWorkerTowardsTarget(worker, gameDt);
      continue;
    }

    if (emp && emp.breakBehavior === 'training') {
      worker.behavior = 'training';
      worker.targetX = 1.65;
      worker.targetY = 7.95;
      moveWorkerTowardsTarget(worker, gameDt);
      continue;
    }

    const station = getStationCoords(machineId);

    updateSingleWorker(
      worker,
      machine,
      station,
      gameDt,
      getStationAttentionFactor(worker, machine),
      supervisorInitiative,
      absoluteNowMin,
      () => {
        if (machineId === 'press') {
          const slot = phaseIndex % 4;
          const fault = Boolean(machines.press.spontaneousFault);
          if (worker.pressuredUntilMin > absoluteNowMin && worker.condition.stress > 70 && slot === 2) {
            worker.concernLevel = 0.72;
            return { behavior: 'complaining', x: station.x + 0.15, y: station.y + 0.2, duration: 3.0 };
          }
          if (incident.misalignment < 12 && !fault) {
            worker.concernLevel = 0.05;
            return slot === 3
              ? { behavior: 'checking_belt', x: 4.35, y: 4.05, duration: 3.2 }
              : { behavior: 'working', x: station.x, y: station.y, duration: 5.5 };
          }
          if (incident.misalignment < 40 && !fault) {
            worker.concernLevel = 0.48;
            return slot !== 0
              ? { behavior: 'checking_belt', x: 4.45, y: 4.05, duration: 4.8 }
              : { behavior: 'working', x: station.x, y: station.y - 0.05, duration: 3.2 };
          }
          worker.concernLevel = fault ? 0.78 : 0.9;
          return slot !== 0
            ? { behavior: 'checking_belt', x: 4.55, y: 4.05, duration: 5.2 }
            : { behavior: 'working', x: station.x - 0.05, y: station.y - 0.12, duration: 2.4 };
        }

        if (machineId === 'assembly') {
          const hasDefectsArriving =
            incident.assemblyFirstDefectTimeMin !== null &&
            (!incident.rootCauseFixed || machines.assembly.scrappedCount > 0);
          const slot = (phaseIndex + 1) % 4;
          const airLeak = issues?.assemblyLeak ?? 0;
          const fault = Boolean(machines.assembly.spontaneousFault);
          if (worker.pressuredUntilMin > absoluteNowMin && worker.condition.stress > 72 && slot === 2) {
            worker.concernLevel = 0.65;
            return { behavior: 'complaining', x: station.x + 0.05, y: station.y + 0.2, duration: 2.8 };
          }
          if ((!hasDefectsArriving || incident.stage <= 1) && airLeak < 10 && !fault) {
            worker.concernLevel = 0.05;
            return slot === 3
              ? { behavior: 'checking_belt', x: 6.75, y: 4.35, duration: 3.0 }
              : { behavior: 'working', x: station.x, y: station.y, duration: 5.5 };
          }
          worker.concernLevel = Math.max(
            fault ? 0.72 : 0,
            airLeak >= 12 ? Math.min(0.88, 0.32 + airLeak / 150) : 0,
            incident.stage >= 3 ? 0.85 : hasDefectsArriving ? 0.52 : 0
          );
          if ((airLeak >= 24 || fault) && slot === 1) {
            return { behavior: 'looking_upstream', x: 6.75, y: 4.35, duration: 3.8 };
          }
          if (slot === 0 || slot === 2) {
            return { behavior: 'inspecting_scrap', x: 6.65, y: 4.85, duration: 4.4 };
          }
          if (slot === 1) {
            return { behavior: 'looking_upstream', x: 6.75, y: 4.35, duration: 3.5 };
          }
          return { behavior: 'working', x: station.x + 0.05, y: station.y, duration: 3.8 };
        }

        // packaging
        const starved =
          (machines.packaging.status === 'STARVED' || machines.packaging.status === 'NO_MATERIAL') &&
          belt2Count === 0 &&
          packagingBufferCount === 0;
        const slot = (phaseIndex + 2) % 4;
        const bearing = issues?.packagingBearingWear ?? 0;
        const tapeLow = (issues?.tapeRemaining ?? 46) <= 14;
        const fault = Boolean(machines.packaging.spontaneousFault);
        if (worker.pressuredUntilMin > absoluteNowMin && worker.condition.stress > 70 && slot === 1) {
          worker.concernLevel = 0.68;
          return { behavior: 'complaining', x: station.x + 0.15, y: station.y + 0.25, duration: 3.0 };
        }
        if (starved && (incident.stage >= 2 || tapeLow)) {
          worker.concernLevel = 0.68;
          return slot % 2 === 0
            ? { behavior: 'checking_clipboard', x: 10.0, y: 8.7, duration: 4.5 }
            : { behavior: 'looking_upstream', x: 6.75, y: 5.95, duration: 4.0 };
        }
        worker.concernLevel = Math.max(
          fault ? 0.72 : 0,
          incident.stage >= 3 ? 0.35 : 0.08,
          bearing >= 14 ? Math.min(0.86, 0.28 + bearing / 160) : 0,
          tapeLow ? 0.58 : 0
        );
        if (tapeLow && slot === 1) return { behavior: 'checking_clipboard', x: 10.05, y: 8.7, duration: 4.0 };
        if ((bearing >= 38 || fault) && slot === 2) return { behavior: 'checking_belt', x: 6.35, y: 6.95, duration: 3.5 };
        return slot === 3
          ? { behavior: 'checking_clipboard', x: 10.05, y: 8.7, duration: 4.0 }
          : { behavior: 'working', x: station.x, y: station.y, duration: 5.2 };
      }
    );
  }
}

function updateSingleWorker(
  worker: WorkerState,
  machine: MachineState,
  stationCoords: { x: number; y: number },
  gameDt: number,
  attentionFactor: number,
  supervisorInitiative: number,
  absoluteNowMin: number,
  chooseNext: () => {
    behavior: WorkerBehavior;
    x: number;
    y: number;
    duration: number;
  }
): void {
  if (worker.onDayOff) {
    worker.behavior = 'day_off';
    worker.targetX = 1.1;
    worker.targetY = 8.4;
    worker.x = worker.targetX;
    worker.y = worker.targetY;
    return;
  }

  if (worker.behavior === 'resting' && worker.restBreakUntilMin > 0) {
    if (absoluteNowMin >= worker.restBreakUntilMin) {
      worker.behavior = 'working';
      worker.restBreakUntilMin = -1;
      worker.behaviorTimerMin = 5;
      worker.targetX = stationCoords.x;
      worker.targetY = stationCoords.y;
    }
  } else {
    const onBreak = [
      'coffee_break',
      'chatting',
      'bathroom',
      'napping',
      'slacking',
      'wandering',
      'loitering',
      'seeking_colleague',
    ].includes(worker.behavior);
    if (onBreak) {
      worker.behaviorTimerMin -= gameDt;
      const lingers =
        worker.behavior === 'napping' ||
        worker.behavior === 'slacking' ||
        worker.behavior === 'loitering' ||
        ((worker.personality === 'slacker' || worker.personality === 'gossip') &&
          (worker.behavior === 'chatting' || worker.behavior === 'seeking_colleague'));
      const naturalReturnThreshold = lingers ? -38 : -5;
      if (
        (worker.behaviorTimerMin <= 0 && supervisorInitiative >= 68) ||
        worker.behaviorTimerMin <= naturalReturnThreshold
      ) {
        worker.behavior = 'working';
        worker.behaviorTimerMin = 5;
        worker.targetX = stationCoords.x;
        worker.targetY = stationCoords.y;
      }
    } else if (machine.status === 'MAINTENANCE' || machine.status === 'ADJUSTING') {
      worker.behavior = 'repairing';
      if (machine.id === 'press') {
        worker.targetX = 2.95;
        worker.targetY = 4.18;
      } else if (machine.id === 'assembly') {
        worker.targetX = 6.95;
        worker.targetY = 4.28;
      } else {
        worker.targetX = 7.9;
        worker.targetY = 8.50;
      }
    } else {
      worker.behaviorTimerMin -= gameDt * (0.78 + worker.initiative * 0.42) * attentionFactor;
      if (worker.behaviorTimerMin <= 0) {
        const next = chooseNext();
        worker.behavior = next.behavior;
        worker.targetX = next.x;
        worker.targetY = next.y;
        worker.behaviorTimerMin = next.duration;
      }
    }
  }

  moveWorkerTowardsTarget(worker, gameDt);
}

function moveWorkerTowardsTarget(worker: WorkerState, gameDt: number): void {
  const dx = worker.targetX - worker.x;
  const dy = worker.targetY - worker.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 0.04) {
    const walked = stepCorridorWalker({
      x: worker.x,
      y: worker.y,
      targetX: worker.targetX,
      targetY: worker.targetY,
      facingAngle: worker.facingAngle,
      walkCycle: worker.walkCycle,
      maxSpeed: 1.65,
      dt: gameDt,
    });
    worker.x = walked.x;
    worker.y = walked.y;
    worker.facingAngle = walked.facingAngle;
    worker.walkCycle = walked.walkCycle;
  } else {
    worker.x = worker.targetX;
    worker.y = worker.targetY;
    if (worker.behavior === 'repairing') {
      worker.walkCycle += gameDt * 4.5;
    }
  }
}
