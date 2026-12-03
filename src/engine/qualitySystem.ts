import {
  isEmployeeAvailableForDuty,
  PERSONALITY_PROFILES,
  recordBehaviorEvidence,
  resolveEmployeeCapability,
} from './employeeEngine';
import { formatShiftTime } from './formatters';
import { LOGISTICS_ZONE_COORDS } from './logisticsSystem';
import { computeCommissioningPenalties } from './equipmentCatalog';
import {
  EmployeeState,
  FactoryIssues,
  IncidentState,
  MachineId,
  MachineState,
  MaintenanceCallSource,
  MaintenancePriority,
  ManagementState,
  ProductId,
  QAActionDecision,
  QAAreaId,
  QACauseHypothesis,
  QAInspectionOutcome,
  QAInspectionRecord,
  QAOperatorStatementQuality,
  QAPendingCall,
  QARoutineState,
  QASupervisorEscalation,
  QualityControlMetrics,
  TimelineEvent,
  WorkerPersonality,
} from './types';
import { getStationCoords } from './workers';

export type QAPersonalityStyle =
  | 'rigorous'
  | 'relaxed'
  | 'insecure'
  | 'authoritarian'
  | 'balanced';

export function getQAStyle(personality: WorkerPersonality): QAPersonalityStyle {
  switch (personality) {
    case 'meticulous':
    case 'responsible':
    case 'proactive':
    case 'dedicated':
      return 'rigorous';
    case 'slacker':
    case 'distracted':
    case 'talkative':
    case 'gossip':
      return 'relaxed';
    case 'insecure':
      return 'insecure';
    case 'explosive':
    case 'grumpy':
    case 'ambitious':
    case 'competitive':
      return 'authoritarian';
    case 'balanced':
    case 'calm':
    case 'collaborative':
    case 'honest':
    case 'sincere':
    case 'liar':
    case 'manipulative':
    case 'sycophant':
      return 'balanced';
  }
}

export const QA_BENCH_COORDS = { x: 9.48, y: 7.75 };

export interface QAWaypoint {
  area: QAAreaId;
  label: string;
  machineId?: MachineId;
  x: number;
  y: number;
}

export const QA_PATROL_ROUTE: QAWaypoint[] = [
  { area: 'packaging', label: 'Embalagem E-03', machineId: 'packaging', x: 7.75, y: 8.55 },
  { area: 'expedition', label: 'Expedição', x: LOGISTICS_ZONE_COORDS.expedition.x - 0.35, y: LOGISTICS_ZONE_COORDS.expedition.y + 0.15 },
  { area: 'assembly', label: 'Montagem M-02', machineId: 'assembly', x: 6.85, y: 4.55 },
  { area: 'press', label: 'Prensa P-01', machineId: 'press', x: 3.35, y: 4.42 },
  { area: 'general_warehouse', label: 'Almoxarifado MP', x: LOGISTICS_ZONE_COORDS.general_warehouse.x + 0.35, y: LOGISTICS_ZONE_COORDS.general_warehouse.y + 0.25 },
];

export const QA_AREA_LABELS: Record<QAAreaId, string> = {
  press: 'Prensa P-01',
  assembly: 'Montagem M-02',
  packaging: 'Embalagem E-03',
  expedition: 'Expedição',
  general_warehouse: 'Almoxarifado MP',
};

export const QA_CAUSE_LABELS: Record<QACauseHypothesis['kind'], string> = {
  operator: 'Operação / execução',
  machine: 'Equipamento / regulagem',
  raw_material: 'Matéria-prima',
  process: 'Processo produtivo',
  configuration: 'Configuração / setup',
  maintenance: 'Manutenção recente',
  logistics: 'Logística / manuseio',
  training: 'Treinamento / instrução',
};

export const QA_OUTCOME_LABELS: Record<QAInspectionOutcome, string> = {
  conforming: 'Lote conforme',
  evident_defect: 'Defeito evidente',
  subtle_defect: 'Defeito sutil',
  quality_variation: 'Variação de qualidade',
  recurring_issue: 'Problema recorrente',
  possible_machine_issue: 'Possível problema de máquina',
  possible_operational_issue: 'Possível problema operacional',
};

const PRODUCT_NAMES: Record<ProductId, string> = {
  basic_component: 'Componente Básico',
  reinforced_panel: 'Painel Reforçado',
  precision_assembly: 'Conjunto de Precisão',
  automotive_module: 'Módulo Automotivo',
  smart_enclosure: 'Gabinete Inteligente',
};

export function createInitialQAMetrics(): QualityControlMetrics {
  return {
    quarantinedBoxes: 0,
    reworkedBoxes: 0,
    scrappedByQA: 0,
    escapedDefectiveBoxes: 0,
    customerComplaints: 0,
    customerReturnsBoxes: 0,
    reworkCostTotal: 0,
    unnecessaryStopsCount: 0,
    customerSatisfaction: 78,
  };
}

function deterministicRoll(seed: number, salt: number): number {
  let x = (Math.floor(seed * 2654435761) ^ Math.floor(salt * 2246822519)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489909) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967295;
}

function makeDateLabel(companyDay: number, elapsedMin: number): string {
  return `Dia ${companyDay} · ${formatShiftTime(Math.max(0, elapsedMin % 480))}`;
}

function setQABubble(
  emp: EmployeeState,
  text: string,
  kind: 'alert' | 'complaint' | 'gossip' | 'request' | 'chatter',
  absNow: number,
  durationMin = 8
): void {
  emp.activeBubble = {
    text,
    kind,
    unreliable: false,
    createdAtMin: absNow,
    expiresAtMin: absNow + durationMin,
  };
  emp.lastDialogue = `"${text}"`;
}

export interface QAStepContext {
  management: ManagementState;
  machines: Record<MachineId, MachineState>;
  incident: IncidentState;
  factoryIssues: FactoryIssues;
  dt: number;
  elapsedMin: number;
  absNow: number;
  emit: (event: Omit<TimelineEvent, 'id'>) => void;
  getEmployeeCoords: (emp: EmployeeState) => { x: number; y: number };
  openMaintenanceCall: (params: {
    machineId: MachineId;
    source: MaintenanceCallSource;
    callerEmployeeId: string;
    callerName: string;
    priority: MaintenancePriority;
    stopMachine: boolean;
  }) => void;
  pauseMachineForVerification: (machineId: MachineId, durationMin: number, note: string) => void;
  chargeQualityCost: (description: string, amount: number) => void;
  syncWorkerFromEmployee: (employee: EmployeeState) => void;
}

export function hasCalibratedQualityLab(state: ManagementState): boolean {
  return state.facilities.some(
    (f) =>
      f.type === 'quality_lab' &&
      f.constructionRemainingMin <= 0 &&
      f.repairRemainingMin <= 0 &&
      !f.issue
  );
}

export function reportQualityAnomalyToQA(
  state: ManagementState,
  params: {
    area: QAAreaId;
    machineId?: MachineId;
    callerEmployeeId: string;
    callerName: string;
    message: string;
    urgent?: boolean;
    absNow: number;
  }
): QAPendingCall | null {
  // Evita chamadas duplicadas abertas para a mesma área
  const existing = state.qaPendingCalls.find(
    (c) => !c.handled && c.area === params.area && params.absNow - c.timeMin < 20
  );
  if (existing) return null;

  const call: QAPendingCall = {
    id: `QAC-${String(state.nextQASeq++).padStart(3, '0')}`,
    timeMin: params.absNow,
    area: params.area,
    machineId: params.machineId,
    callerEmployeeId: params.callerEmployeeId,
    callerName: params.callerName,
    message: params.message,
    urgent: Boolean(params.urgent),
    handled: false,
  };
  state.qaPendingCalls.push(call);
  if (state.qaPendingCalls.length > 24) {
    state.qaPendingCalls = state.qaPendingCalls.slice(-24);
  }
  return call;
}

/**
 * Agenda etapa ACOMPANHAR: após manutenção, ajuste ou orientação do supervisor,
 * o QA retorna fisicamente à área/máquina para coletar nova amostra e confirmar se a correção surtiu efeito.
 */
export function scheduleQAFollowUpAfterCorrection(
  state: ManagementState,
  params: {
    area: QAAreaId;
    machineId?: MachineId;
    sourceLabel: string;
    relatedRecordId?: string | null;
    absNow: number;
  }
): QAPendingCall | null {
  const existing = state.qaPendingCalls.find(
    (c) => !c.handled && c.isFollowUp && c.area === params.area
  );
  if (existing) return existing;

  let linkedRecordId = params.relatedRecordId ?? null;
  if (!linkedRecordId) {
    const recent = [...state.qaInspections]
      .reverse()
      .find(
        (r) =>
          r.area === params.area &&
          r.outcome !== 'conforming' &&
          r.status !== 'false_alarm_closed'
      );
    linkedRecordId = recent?.id ?? null;
  }

  const call: QAPendingCall = {
    id: `QAF-${String(state.nextQASeq++).padStart(3, '0')}`,
    timeMin: params.absNow,
    area: params.area,
    machineId: params.machineId,
    callerEmployeeId: 'qa_follow_up',
    callerName: params.sourceLabel,
    message: `Verificar lote após correção (${params.sourceLabel}) em ${QA_AREA_LABELS[params.area]}.`,
    urgent: true,
    handled: false,
    isFollowUp: true,
    followUpForRecordId: linkedRecordId,
  };
  state.qaPendingCalls.push(call);
  if (state.qaPendingCalls.length > 24) {
    state.qaPendingCalls = state.qaPendingCalls.slice(-24);
  }
  return call;
}

export interface QACompetencyProfile {
  attention: number;
  inspection: number;
  technical: number;
  analysis: number;
  communication: number;
  decisionMaking: number;
  experienceFactor: number;
  overallDetectionScore: number; // 0..1 interno
  misreadRisk: number; // 0..1 interno
  speedFactor: number;
}

/**
 * Resolve o desempenho real do QA usando EXCLUSIVAMENTE o sistema central de competências
 * e experiência — sem criar atributo paralelo de qualidade.
 */
export function evaluateQACompetencyProfile(
  qa: EmployeeState,
  calibratedLab: boolean
): QACompetencyProfile {
  const cap = resolveEmployeeCapability(qa, {
    activity: 'quality',
    taskDifficulty: 0.58,
  });
  const c = qa.competencies;
  const attention = (c.organization * 0.55 + c.quality * 0.45) / 100;
  const inspection = (c.quality * 0.65 + c.analysis * 0.35) / 100;
  const technical = c.technical_knowledge / 100;
  const analysis = c.analysis / 100;
  const communication = c.communication / 100;
  const decisionMaking = (c.leadership * 0.55 + c.analysis * 0.45) / 100;
  const experienceFactor = Math.min(1, 0.25 + qa.experienceYears * 0.1 + (qa.certifications.length * 0.08));

  const labBonus = calibratedLab ? 0.09 : 0;
  const conditionFactor = Math.max(0.65, Math.min(1.08, cap.conditionScore / 85));
  const rawDetection =
    (inspection * 0.32 +
      attention * 0.2 +
      analysis * 0.22 +
      technical * 0.14 +
      experienceFactor * 0.12 +
      labBonus) *
    conditionFactor;

  const overallDetectionScore = Math.max(0.24, Math.min(0.96, rawDetection));
  const profile = PERSONALITY_PROFILES[qa.personality] ?? PERSONALITY_PROFILES.balanced;
  const style = getQAStyle(qa.personality);
  const styleMisread =
    style === 'rigorous'
      ? 0.03 // pode errar por excesso de rigor
      : style === 'insecure'
        ? 0.06
        : style === 'relaxed'
          ? 0.04
          : profile.dishonestyRisk * 0.14;

  const misreadRisk = Math.max(
    0.04,
    Math.min(
      0.52,
      (1 - overallDetectionScore) * 0.42 +
        Math.max(0, 70 - cap.conditionScore) * 0.004 +
        styleMisread -
        (calibratedLab ? 0.04 : 0)
    )
  );

  return {
    attention,
    inspection,
    technical,
    analysis,
    communication,
    decisionMaking,
    experienceFactor,
    overallDetectionScore,
    misreadRisk,
    speedFactor: Math.max(0.7, Math.min(1.3, cap.speedMultiplier)),
  };
}

export interface OperatorTestimony {
  statement: string;
  quality: QAOperatorStatementQuality;
}

/**
 * Gera a resposta observável de um operador quando questionado pelo QA.
 * Dependendo da personalidade e competência do operador, o relato pode ser
 * verdadeiro, incompleto, exagerado ou equivocado.
 */
export function generateOperatorStatement(
  operator: EmployeeState | null,
  area: QAAreaId,
  hasRealIssue: boolean,
  recentMaintenance: boolean,
  seed: number
): OperatorTestimony {
  if (!operator) {
    return {
      statement: 'Posto sem operador no momento da coleta.',
      quality: 'incomplete',
    };
  }
  const p = operator.personality;
  const roll = deterministicRoll(seed, 419);

  if (p === 'liar' || p === 'manipulative' || p === 'sycophant') {
    if (hasRealIssue) {
      return {
        statement: `${operator.name} garantiu que o lote estava saindo perfeito e disse que qualquer marca veio do setor anterior.`,
        quality: 'mistaken',
      };
    }
    return {
      statement: `${operator.name} comentou que estava tudo sob controle, mas evitou detalhar os ajustes feitos no turno.`,
      quality: 'incomplete',
    };
  }

  if (p === 'explosive' || p === 'grumpy' || p === 'gossip') {
    if (!hasRealIssue && roll < 0.65) {
      return {
        statement: `${operator.name} afirmou que a máquina está totalmente desregulada e soltando quase tudo fora do padrão.`,
        quality: 'exaggerated',
      };
    }
    return {
      statement: `${operator.name} reclamou que o ritmo está puxado e a peça já chega ruim na estação.`,
      quality: 'exaggerated',
    };
  }

  if (p === 'distracted' || p === 'slacker' || operator.competencies.technical_knowledge < 46) {
    return {
      statement: hasRealIssue
        ? `${operator.name} disse que notou algo diferente nas últimas peças, mas não soube informar quando começou.`
        : `${operator.name} comentou que escutou um barulho estranho há pouco, mas não conferiu as peças.`,
      quality: roll < 0.5 ? 'incomplete' : 'mistaken',
    };
  }

  if (hasRealIssue) {
    if (recentMaintenance) {
      return {
        statement: `${operator.name} informou que o defeito começou logo depois da última manutenção.`,
        quality: 'accurate',
      };
    }
    if (area === 'press') {
      return {
        statement: `${operator.name} relatou marca repetida na borda das peças estampadas neste lote.`,
        quality: 'accurate',
      };
    }
    if (area === 'assembly') {
      return {
        statement: `${operator.name} informou que o encaixe perdeu firmeza e gerou retrabalho nas últimas unidades.`,
        quality: 'accurate',
      };
    }
    if (area === 'packaging') {
      return {
        statement: `${operator.name} avisou que a selagem das caixas apresentou variação de fechamento.`,
        quality: 'accurate',
      };
    }
    return {
      statement: `${operator.name} relatou variação visual nas últimas caixas recebidas no setor.`,
      quality: 'accurate',
    };
  }

  return {
    statement: `${operator.name} confirmou que o lote seguiu dentro do padrão habitual sem anomalias.`,
    quality: 'accurate',
  };
}

export interface AreaQualitySignals {
  area: QAAreaId;
  machineId?: MachineId;
  evidentDefect: boolean;
  subtleDefect: boolean;
  variation: boolean;
  defectCountEstimate: number;
  machineIssueSignal: boolean;
  operationalIssueSignal: boolean;
  rawMaterialSignal: boolean;
  maintenanceRecent: boolean;
  commissioningPending: boolean;
  logisticsCongestion: boolean;
  trainingGap: boolean;
  priorNonConformingOnArea: number;
}

export function gatherAreaQualitySignals(
  area: QAAreaId,
  management: ManagementState,
  machines: Record<MachineId, MachineState>,
  incident: IncidentState,
  factoryIssues: FactoryIssues,
  operator: EmployeeState | null
): AreaQualitySignals {
  const machineId: MachineId | undefined =
    area === 'press' || area === 'assembly' || area === 'packaging' ? area : undefined;
  const machine = machineId ? machines[machineId] : undefined;

  const comm = machine
    ? computeCommissioningPenalties(machine.commissioningChecklist)
    : { wearPendingRatio: 0, qualityPendingRatio: 0, pendingRequiredCount: 0 };

  const commissioningPending = comm.qualityPendingRatio > 0 || comm.pendingRequiredCount > 0;
  const recentMaint = Boolean(
    machineId &&
      management.maintenanceLogs.some(
        (l) => l.machineId === machineId && management.totalElapsedMin + management.currentTimeMin - l.completedAtMin < 140
      )
  );

  let evidentDefect = false;
  let subtleDefect = false;
  let variation = false;
  let machineIssueSignal = false;
  let operationalIssueSignal = false;
  let rawMaterialSignal = false;
  let logisticsCongestion = false;
  let defectCountEstimate = 0;

  if (machineId === 'press' && machine) {
    const misalign = incident.misalignment;
    if (machine.spontaneousFault || misalign >= 45 || machine.productionQuality < 82) {
      evidentDefect = true;
      machineIssueSignal = true;
      defectCountEstimate = Math.max(2, Math.min(6, Math.round((100 - machine.productionQuality) / 7)));
    } else if (misalign >= 22 || machine.wear >= 46 || commissioningPending || machine.productionQuality < 92) {
      subtleDefect = true;
      variation = true;
      machineIssueSignal = machine.wear >= 46 || misalign >= 22;
      defectCountEstimate = Math.max(1, Math.min(3, Math.round((95 - machine.productionQuality) / 5) + 1));
    }
  } else if (machineId === 'assembly' && machine) {
    const leak = factoryIssues.assemblyLeak;
    if (machine.spontaneousFault || leak >= 48 || machine.productionQuality < 82) {
      evidentDefect = true;
      machineIssueSignal = true;
      defectCountEstimate = Math.max(2, Math.min(6, Math.round((100 - machine.productionQuality) / 7)));
    } else if (leak >= 24 || machine.wear >= 46 || commissioningPending || machine.productionQuality < 92) {
      subtleDefect = true;
      variation = true;
      machineIssueSignal = leak >= 24 || machine.wear >= 46;
      defectCountEstimate = Math.max(1, Math.min(3, Math.round((95 - machine.productionQuality) / 5) + 1));
    }
  } else if (machineId === 'packaging' && machine) {
    const bearing = factoryIssues.packagingBearingWear;
    const sealDefects = factoryIssues.packagingSealDefects;
    if (machine.spontaneousFault || bearing >= 55 || sealDefects >= 2 || machine.productionQuality < 84) {
      evidentDefect = true;
      machineIssueSignal = bearing >= 55 || Boolean(machine.spontaneousFault);
      defectCountEstimate = Math.max(2, Math.min(5, sealDefects + 1));
    } else if (bearing >= 30 || machine.wear >= 45 || commissioningPending || machine.productionQuality < 93) {
      subtleDefect = true;
      variation = true;
      defectCountEstimate = Math.max(1, Math.min(3, Math.round((96 - machine.productionQuality) / 4) + 1));
    }
    if (management.logisticsZones.packagingOutputBoxes >= 10) {
      logisticsCongestion = true;
    }
  } else if (area === 'expedition') {
    const escaped = management.qaMetrics.escapedDefectiveBoxes;
    if (escaped >= 3) {
      evidentDefect = true;
      defectCountEstimate = Math.min(6, escaped);
    } else if (escaped >= 1) {
      subtleDefect = true;
      defectCountEstimate = escaped;
    }
    if (management.logisticsZones.expeditionBoxes >= 22) {
      logisticsCongestion = true;
    }
  } else if (area === 'general_warehouse') {
    const wh = management.warehouse;
    const damagedCount = wh
      ? Object.values(wh.items).reduce((sum, it) => sum + (it.damaged ?? 0) + (it.expired ?? 0), 0)
      : 0;
    const damagedOrder = wh?.inboundOrders.some(
      (o) => (o.damagedQty > 0 || o.trueDiscrepancyKind === 'damaged') && o.status !== 'rejected'
    );
    // Matéria-prima ou cargas recebidas com avaria, validade vencida ou estoque crítico
    if (
      damagedCount > 0 ||
      damagedOrder ||
      management.logisticsZones.receivingDockRaw >= 25 ||
      management.rawMaterial < 18
    ) {
      variation = true;
      evidentDefect = damagedCount >= 2 || Boolean(damagedOrder);
      subtleDefect = !evidentDefect && (management.rawMaterial < 14 || damagedCount === 1);
      rawMaterialSignal = true;
      defectCountEstimate = Math.max(subtleDefect ? 2 : 1, Math.min(5, damagedCount || 1));
    }
  }

  if (operator) {
    const tiredOrStrained =
      operator.condition.sleep >= 64 ||
      operator.condition.stress >= 66 ||
      operator.pressuredUntilMin > management.totalElapsedMin + management.currentTimeMin;
    const lowOpSkill = (operator.competencies?.operation ?? 55) < 52;
    if (tiredOrStrained || lowOpSkill || operator.warnings.length >= 2) {
      operationalIssueSignal = true;
      if (!evidentDefect && !subtleDefect && (tiredOrStrained && lowOpSkill)) {
        subtleDefect = true;
        variation = true;
        defectCountEstimate = Math.max(1, defectCountEstimate);
      }
    }
  }

  const trainingGap = Boolean(
    operator &&
      operator.certifications.length === 0 &&
      ((operator.competencies?.operation ?? 55) < 58 || management.currentProduct !== 'basic_component')
  );

  const priorNonConformingOnArea = management.qaInspections.filter(
    (r) =>
      r.area === area &&
      r.outcome !== 'conforming' &&
      r.status !== 'false_alarm_closed'
  ).length;

  return {
    area,
    machineId,
    evidentDefect,
    subtleDefect,
    variation,
    defectCountEstimate,
    machineIssueSignal,
    operationalIssueSignal,
    rawMaterialSignal,
    maintenanceRecent: recentMaint,
    commissioningPending,
    logisticsCongestion,
    trainingGap,
    priorNonConformingOnArea,
  };
}

/**
 * Monta hipóteses de causa raiz baseadas apenas em evidências observáveis
 * (NUNCA revela automaticamente a causa interna oculta).
 */
export function buildCauseHypotheses(
  signals: AreaQualitySignals,
  operator: EmployeeState | null,
  operatorStatement: string | null,
  qa: EmployeeState
): QACauseHypothesis[] {
  const hypotheses: QACauseHypothesis[] = [];
  const analysisLevel = qa.competencies.analysis;
  const techLevel = qa.competencies.technical_knowledge;

  if (signals.machineIssueSignal) {
    hypotheses.push({
      kind: 'machine',
      evidenceNote:
        signals.area === 'press'
          ? 'Há indícios de problema na regulagem da prensa.'
          : signals.area === 'assembly'
            ? 'Sinais de perda de firmeza no conjunto da estação de montagem.'
            : 'Sinais de variação mecânica no cabeçote da embalagem.',
    });
  }
  if (signals.commissioningPending) {
    hypotheses.push({
      kind: 'configuration',
      evidenceNote: 'Existem ajustes pendentes de comissionamento na estação.',
    });
  }
  if (signals.maintenanceRecent) {
    hypotheses.push({
      kind: 'maintenance',
      evidenceNote: 'O desvio apareceu em período próximo à última intervenção de manutenção.',
    });
  }
  if (signals.operationalIssueSignal && operator) {
    hypotheses.push({
      kind: 'operator',
      evidenceNote: `${operator.name} apresentou sinais de cansaço, pressão ou ritmo irregular no posto.`,
    });
  }
  if (signals.trainingGap && operator) {
    hypotheses.push({
      kind: 'training',
      evidenceNote: `${operator.name} ainda não tem treinamento formal registrado para este padrão de peça.`,
    });
  }
  if (signals.rawMaterialSignal || signals.area === 'general_warehouse') {
    hypotheses.push({
      kind: 'raw_material',
      evidenceNote: 'Variação observada nas chapas/insumos retirados do estoque recente.',
    });
  }
  if (signals.logisticsCongestion) {
    hypotheses.push({
      kind: 'logistics',
      evidenceNote: 'Acúmulo de caixas na saída/expedição aumentou o risco de avaria no manuseio.',
    });
  }
  if (signals.variation && (hypotheses.length === 0 || (analysisLevel >= 60 && techLevel >= 55))) {
    hypotheses.push({
      kind: 'process',
      evidenceNote: 'A variação aparece ao longo do ciclo sem um único fator isolado conclusivo.',
    });
  }

  // Se o relato do operador apontar para manutenção ou setor anterior, QA com análise média inclui essa pista
  if (operatorStatement && /manutenção/i.test(operatorStatement) && !hypotheses.some((h) => h.kind === 'maintenance')) {
    hypotheses.push({
      kind: 'maintenance',
      evidenceNote: 'O operador informou que o defeito começou depois da última manutenção.',
    });
  }
  if (operatorStatement && /setor anterior/i.test(operatorStatement) && !hypotheses.some((h) => h.kind === 'process')) {
    hypotheses.push({
      kind: 'process',
      evidenceNote: 'Relato do posto sugere que a irregularidade pode ter chegado da etapa anterior.',
    });
  }

  if (hypotheses.length === 0) {
    hypotheses.push({
      kind: 'process',
      evidenceNote: 'Evidências iniciais inconclusivas; recomenda-se acompanhar o próximo lote.',
    });
  }

  // QA com análise baixa levanta no máximo 1-2 hipóteses; QA experiente levanta até 3 pistas
  const maxHyp = analysisLevel >= 68 ? 3 : 2;
  return hypotheses.slice(0, maxHyp);
}

export interface InspectionEvaluationResult {
  outcome: QAInspectionOutcome;
  trueDefectPresent: boolean;
  misinterpreted: boolean;
  defectCount: number;
  problemSummary: string;
  evidenceNotes: string[];
  hypotheses: QACauseHypothesis[];
}

function formatPiecesFound(count: number, noun: 'peça' | 'caixa' = 'peça'): string {
  const plural = noun === 'caixa' ? 'caixas' : 'peças';
  return count === 1 ? `Encontrada 1 ${noun}` : `Encontradas ${count} ${plural}`;
}

function buildObservableEvidenceNotes(params: {
  signals: AreaQualitySignals;
  outcome: QAInspectionOutcome;
  defectCount: number;
  operator: EmployeeState | null;
  testimony: OperatorTestimony;
  falsePositive?: boolean;
}): string[] {
  const { signals, outcome, defectCount, operator, testimony, falsePositive } = params;
  const notes: string[] = [];

  if (outcome === 'conforming') {
    notes.push(`Amostra conferida em ${QA_AREA_LABELS[signals.area]} sem marcas ou desvios visíveis.`);
    return notes;
  }

  if (falsePositive) {
    notes.push(
      `${defectCount === 1 ? 'Separada 1 peça' : `Separadas ${defectCount} peças`} com aparente variação de acabamento em ${QA_AREA_LABELS[signals.area]}.`
    );
    if (signals.machineId) {
      notes.push(
        signals.area === 'press'
          ? 'Há indícios iniciais de variação na regulagem da prensa.'
          : signals.area === 'assembly'
            ? 'Há indícios iniciais de folga no encaixe da montagem.'
            : 'Há indícios iniciais de irregularidade na selagem da embalagem.'
      );
    }
    if (operator && testimony.quality === 'exaggerated') {
      notes.push(`O operador ${operator.name} relatou preocupação com o andamento do lote.`);
    }
    return notes;
  }

  if (signals.evidentDefect) {
    notes.push(
      signals.area === 'packaging'
        ? `${formatPiecesFound(defectCount, 'caixa')} com selagem ou fechamento irregular.`
        : `${formatPiecesFound(defectCount, 'peça')} com acabamento irregular.`
    );
  } else if (signals.subtleDefect) {
    notes.push(`${formatPiecesFound(defectCount, 'peça')} com microdesvio de acabamento na amostra.`);
  } else {
    notes.push(
      `Observada variação entre peças do mesmo lote (${defectCount} ${defectCount === 1 ? 'unidade fora' : 'unidades fora'} do padrão habitual).`
    );
  }

  if (signals.machineIssueSignal) {
    notes.push(
      signals.area === 'press'
        ? 'Há indícios de problema na regulagem da prensa.'
        : signals.area === 'assembly'
          ? 'Há indícios de folga mecânica ou desalinhamento na montagem.'
          : 'Há indícios de desajuste no cabeçote ou guia da embalagem.'
    );
  }

  if (signals.maintenanceRecent && operator) {
    notes.push('O operador informou que o defeito começou após a última manutenção.');
  } else if (signals.maintenanceRecent) {
    notes.push('O registro aponta ocorrência logo após a última intervenção de manutenção.');
  } else if (signals.commissioningPending) {
    notes.push('A estação ainda possui ajustes pendentes de comissionamento.');
  }

  if (signals.priorNonConformingOnArea >= 1) {
    notes.push(`Ocorrência repetida em ${QA_AREA_LABELS[signals.area]} no mesmo turno.`);
  }

  if (signals.rawMaterialSignal) {
    notes.push('Lote de matéria-prima apresentou variação visível na entrada.');
  }

  return notes.slice(0, 4);
}

/**
 * Núcleo de interpretação do QA: combina evidências reais da área, relato do operador,
 * competências centrais, experiência, personalidade e calibração do laboratório.
 */
export function evaluateSampleInspection(params: {
  qa: EmployeeState;
  signals: AreaQualitySignals;
  operator: EmployeeState | null;
  testimony: OperatorTestimony;
  calibratedLab: boolean;
  seed: number;
  forceRoll?: number;
}): InspectionEvaluationResult {
  const { qa, signals, operator, testimony, calibratedLab, seed } = params;
  const comp = evaluateQACompetencyProfile(qa, calibratedLab);
  const style = getQAStyle(qa.personality);
  const roll = params.forceRoll ?? deterministicRoll(seed, 887);

  const trueDefectPresent = signals.evidentDefect || signals.subtleDefect || signals.variation;

  // Influência do estilo + competências na detecção real
  const rigorousBonus = style === 'rigorous' ? 0.14 : 0;
  const relaxedPenalty = style === 'relaxed' ? -0.22 : 0;
  const operatorMisledPenalty =
    testimony.quality === 'mistaken' || testimony.quality === 'incomplete'
      ? Math.max(0.03, 0.14 - comp.analysis * 0.1)
      : 0;
  const operatorExaggeratedFalsePos =
    testimony.quality === 'exaggerated'
      ? Math.max(0.04, 0.18 - comp.analysis * 0.12)
      : 0;

  if (trueDefectPresent) {
    const baseDetect = signals.evidentDefect
      ? Math.min(0.98, comp.overallDetectionScore + 0.24 + rigorousBonus + relaxedPenalty)
      : signals.subtleDefect
        ? Math.min(0.95, comp.overallDetectionScore + 0.04 + rigorousBonus + relaxedPenalty - operatorMisledPenalty)
        : Math.min(0.9, comp.overallDetectionScore - 0.04 + rigorousBonus + relaxedPenalty - operatorMisledPenalty);

    const detected = roll < Math.max(0.15, baseDetect);
    if (!detected) {
      // Falso negativo: QA deixou passar defeito (comum em QA relaxado ou baixa atenção/análise)
      return {
        outcome: 'conforming',
        trueDefectPresent: true,
        misinterpreted: true,
        defectCount: 0,
        problemSummary: `Amostra de ${QA_AREA_LABELS[signals.area]} liberada sem apontamentos aparentes.`,
        evidenceNotes: buildObservableEvidenceNotes({
          signals,
          outcome: 'conforming',
          defectCount: 0,
          operator,
          testimony,
        }),
        hypotheses: [],
      };
    }

    // Detectou! Classifica o tipo de achado com base nas evidências
    const defectCount = Math.max(1, signals.defectCountEstimate);
    let outcome: QAInspectionOutcome;
    if (signals.priorNonConformingOnArea >= 1) {
      outcome = 'recurring_issue';
    } else if (signals.evidentDefect) {
      outcome = signals.machineIssueSignal ? 'possible_machine_issue' : 'evident_defect';
    } else if (signals.subtleDefect) {
      outcome = signals.operationalIssueSignal && !signals.machineIssueSignal
        ? 'possible_operational_issue'
        : 'subtle_defect';
    } else {
      outcome = 'quality_variation';
    }

    const hypotheses = buildCauseHypotheses(signals, operator, testimony.statement, qa);
    const piecesPhrase = formatPiecesFound(defectCount, 'peça');
    const problemSummary =
      outcome === 'recurring_issue'
        ? `Defeito recorrente em ${QA_AREA_LABELS[signals.area]}: ${piecesPhrase.toLowerCase()} fora do padrão novamente.`
        : outcome === 'possible_machine_issue'
          ? `${piecesPhrase} com acabamento irregular; há indícios de problema na regulagem em ${QA_AREA_LABELS[signals.area]}.`
          : outcome === 'possible_operational_issue'
            ? `${piecesPhrase} com variação de montagem em ${QA_AREA_LABELS[signals.area]}; possível desvio operacional.`
            : outcome === 'evident_defect'
              ? `${piecesPhrase} com defeito visível no lote de ${QA_AREA_LABELS[signals.area]}.`
              : outcome === 'subtle_defect'
                ? `${piecesPhrase} com microdesvio de acabamento em ${QA_AREA_LABELS[signals.area]}.`
                : `A produção deste lote em ${QA_AREA_LABELS[signals.area]} apresentou variação de qualidade acima do habitual.`;

    const evidenceNotes = buildObservableEvidenceNotes({
      signals,
      outcome,
      defectCount,
      operator,
      testimony,
    });

    return {
      outcome,
      trueDefectPresent: true,
      misinterpreted: false,
      defectCount,
      problemSummary,
      evidenceNotes,
      hypotheses,
    };
  }

  // Não há defeito real — verifica chance de falso positivo (interpretação equivocada)
  const falsePositiveChance = Math.min(
    0.45,
    comp.misreadRisk * (style === 'rigorous' ? 1.15 : style === 'insecure' ? 1.2 : 0.72) +
      operatorExaggeratedFalsePos
  );
  const falsePositive = roll < falsePositiveChance;

  if (falsePositive) {
    const fakeOutcome: QAInspectionOutcome =
      signals.machineId && deterministicRoll(seed, 521) < 0.58
        ? 'possible_machine_issue'
        : 'quality_variation';
    const hypotheses: QACauseHypothesis[] = [
      {
        kind: signals.machineId ? 'machine' : 'process',
        evidenceNote:
          testimony.quality === 'exaggerated'
            ? 'Relato de irregularidade no posto levou à suspeita de desvio no lote.'
            : `Suspeita de variação dimensional na amostra de ${QA_AREA_LABELS[signals.area]}.`,
      },
    ];
    return {
      outcome: fakeOutcome,
      trueDefectPresent: false,
      misinterpreted: true,
      defectCount: 2,
      problemSummary:
        fakeOutcome === 'possible_machine_issue'
          ? `Suspeita de irregularidade em ${QA_AREA_LABELS[signals.area]} com possível desajuste de máquina.`
          : `Suspeita de variação de acabamento no lote de ${QA_AREA_LABELS[signals.area]}.`,
      evidenceNotes: buildObservableEvidenceNotes({
        signals,
        outcome: fakeOutcome,
        defectCount: 2,
        operator,
        testimony,
        falsePositive: true,
      }),
      hypotheses,
    };
  }

  return {
    outcome: 'conforming',
    trueDefectPresent: false,
    misinterpreted: false,
    defectCount: 0,
    problemSummary: `Amostra de ${QA_AREA_LABELS[signals.area]} conferida dentro do padrão esperado.`,
    evidenceNotes: buildObservableEvidenceNotes({
      signals,
      outcome: 'conforming',
      defectCount: 0,
      operator,
      testimony,
    }),
    hypotheses: [],
  };
}

/**
 * Aplica o impacto social da conversa entre QA e operador (personalidade altera o atrito).
 */
export function applyQAOperatorInteraction(
  qa: EmployeeState,
  operator: EmployeeState,
  outcome: QAInspectionOutcome,
  absNow: number,
  syncWorkerFromEmployee: (emp: EmployeeState) => void
): { frictionNote: string | null } {
  const style = getQAStyle(qa.personality);
  const isIssue = outcome !== 'conforming';

  if (style === 'authoritarian' && isIssue) {
    operator.condition.stress = Math.min(100, operator.condition.stress + 12);
    operator.condition.motivation = Math.max(12, operator.condition.motivation - 7);
    operator.loyalty = Math.max(12, operator.loyalty - 3);
    recordBehaviorEvidence(operator, {
      kind: 'pressure_friction',
      timeMin: absNow,
      observedByEmployeeId: qa.id,
      observedByRole: 'quality',
      summary: `Atrito após abordagem dura de ${qa.name} durante inspeção de qualidade.`,
      verified: true,
    });
    setQABubble(qa, `${operator.name}, esse lote tá fora do padrão, presta atenção!`, 'alert', absNow, 8);
    setQABubble(operator, 'Já vem a qualidade botar culpa só em mim...', 'complaint', absNow, 9);
    syncWorkerFromEmployee(operator);
    return { frictionNote: `Houve atrito com ${operator.name} durante a conferência.` };
  }

  if (style === 'balanced') {
    if (isIssue) {
      operator.condition.stress = Math.max(8, operator.condition.stress - 3);
      setQABubble(qa, `${operator.name}, achei um desvio na amostra; vamos conferir juntos.`, 'request', absNow, 8);
      setQABubble(operator, 'Beleza, vamos olhar agora para não perder mais peça.', 'chatter', absNow, 8);
    } else {
      setQABubble(qa, `Tudo certo na amostra daqui, ${operator.name}.`, 'chatter', absNow, 7);
    }
    syncWorkerFromEmployee(operator);
    return { frictionNote: null };
  }

  if (style === 'rigorous') {
    if (isIssue) {
      operator.condition.stress = Math.min(100, operator.condition.stress + 4);
      setQABubble(qa, `${operator.name}, separei nova amostra — vou conferir medida por medida.`, 'alert', absNow, 8);
      setQABubble(operator, 'Certo, já separei as últimas peças aqui.', 'chatter', absNow, 8);
    } else {
      setQABubble(qa, 'Conferi no detalhe, por enquanto dentro da tolerância.', 'chatter', absNow, 7);
    }
    syncWorkerFromEmployee(operator);
    return { frictionNote: null };
  }

  if (style === 'insecure') {
    if (isIssue) {
      setQABubble(qa, `${operator.name}, parece estranho... vou confirmar com o supervisor antes.`, 'request', absNow, 8);
    } else {
      setQABubble(qa, 'Acho que tá certo, qualquer coisa me avisa.', 'chatter', absNow, 7);
    }
    syncWorkerFromEmployee(operator);
    return { frictionNote: null };
  }

  // relaxed
  if (isIssue) {
    setQABubble(qa, `${operator.name}, dá uma olhada nisso quando puder.`, 'chatter', absNow, 7);
  } else {
    setQABubble(qa, 'Passei o olho aqui, segue o turno.', 'chatter', absNow, 6);
  }
  syncWorkerFromEmployee(operator);
  return { frictionNote: null };
}

function createSupervisorEscalation(
  state: ManagementState,
  qa: EmployeeState,
  record: QAInspectionRecord,
  absNow: number
): QASupervisorEscalation {
  const esc: QASupervisorEscalation = {
    id: `QAE-${String(state.nextQASeq++).padStart(3, '0')}`,
    recordId: record.id,
    qaEmployeeId: qa.id,
    qaEmployeeName: qa.name,
    area: record.area,
    machineId: record.machineId,
    createdAtMin: absNow,
    status: 'pending',
    summary: record.problemSummary,
  };
  state.qaEscalations.push(esc);
  if (state.qaEscalations.length > 24) {
    state.qaEscalations = state.qaEscalations.slice(-24);
  }
  return esc;
}

function ensureQARoutine(emp: EmployeeState, management: ManagementState): QARoutineState {
  if (!emp.qaState) {
    const wp = QA_PATROL_ROUTE[0];
    emp.qaState = {
      phase: 'walking',
      stage: 'observe',
      targetArea: wp.area,
      targetLabel: wp.label,
      targetX: wp.x,
      targetY: wp.y,
      phaseElapsedMin: 0,
      phaseDurationMin: 2,
      patrolIndex: 0,
      visibleAction: `Indo inspecionar ${wp.label}`,
      sampleLotCode: null,
      sampleSize: 0,
      sampleProductId: management.currentProduct,
      interactingEmployeeId: null,
      pendingOperatorStatement: null,
      pendingOperatorStatementQuality: null,
      pendingOutcome: null,
      pendingHypotheses: [],
      waitingForEscalationId: null,
      waitingForFollowUpRecordId: null,
      activeCallId: null,
      inspectionsCompletedToday: 0,
    };
  }
  return emp.qaState;
}

function pickNextQAWaypoint(
  qa: EmployeeState,
  routine: QARoutineState,
  management: ManagementState
): {
  waypoint: QAWaypoint;
  callId: string | null;
  isFollowUp: boolean;
  followUpForRecordId: string | null;
} {
  // 1) Prioriza verificações de acompanhamento (ACOMPANHAR) pós-manutenção/correção e chamados urgentes
  const followUpCall = management.qaPendingCalls.find((c) => !c.handled && c.isFollowUp);
  if (followUpCall) {
    const found = QA_PATROL_ROUTE.find((w) => w.area === followUpCall.area) ?? QA_PATROL_ROUTE[0];
    return {
      waypoint: found,
      callId: followUpCall.id,
      isFollowUp: true,
      followUpForRecordId: followUpCall.followUpForRecordId ?? null,
    };
  }

  const pendingCall = management.qaPendingCalls.find((c) => !c.handled);
  if (pendingCall) {
    const found = QA_PATROL_ROUTE.find((w) => w.area === pendingCall.area) ?? QA_PATROL_ROUTE[0];
    return {
      waypoint: found,
      callId: pendingCall.id,
      isFollowUp: Boolean(pendingCall.isFollowUp),
      followUpForRecordId: pendingCall.followUpForRecordId ?? null,
    };
  }

  // 2) Ronda regular pelos setores produtivos
  const style = getQAStyle(qa.personality);
  const nextIdx = (routine.patrolIndex + 1) % QA_PATROL_ROUTE.length;
  routine.patrolIndex = nextIdx;
  if (style === 'rigorous' && routine.inspectionsCompletedToday > 0 && routine.inspectionsCompletedToday % 3 === 0) {
    return { waypoint: QA_PATROL_ROUTE[1], callId: null, isFollowUp: false, followUpForRecordId: null };
  }
  return { waypoint: QA_PATROL_ROUTE[nextIdx], callId: null, isFollowUp: false, followUpForRecordId: null };
}

function findOperatorForArea(
  area: QAAreaId,
  management: ManagementState
): EmployeeState | null {
  if (area === 'press' || area === 'assembly' || area === 'packaging') {
    return (
      management.employees.find(
        (e) => e.active && e.shift === management.activeShift && e.assignedMachineId === area
      ) ?? null
    );
  }
  // Para expedição/almoxarifado, verifica se há operador fazendo logística no momento
  return (
    management.employees.find(
      (e) => e.active && e.shift === management.activeShift && e.activeLogisticsTaskId
    ) ?? null
  );
}

/**
 * Executa a decisão do QA ao final de INTERPRETAR → DECIDIR → REGISTRAR,
 * produzindo consequências reais no estoque, retrabalho, descarte, custos e escalonamento ao supervisor.
 */
function finalizeQAInspectionAndAct(
  qa: EmployeeState,
  routine: QARoutineState,
  ctx: QAStepContext
): { waitForEscalationId: string | null } {
  const { management, elapsedMin, absNow, emit } = ctx;
  const style = getQAStyle(qa.personality);
  const area = routine.targetArea;
  const machineId: MachineId | undefined =
    area === 'press' || area === 'assembly' || area === 'packaging' ? area : undefined;
  const operator = routine.interactingEmployeeId
    ? management.employees.find((e) => e.id === routine.interactingEmployeeId && e.active) ?? null
    : findOperatorForArea(area, management);

  const outcome = routine.pendingOutcome ?? 'conforming';
  const trueDefectPresent = Boolean(routine.pendingTrueDefect);
  const misinterpreted = Boolean(routine.pendingMisinterpreted);
  const defectCount = routine.pendingDefectCount ?? 0;
  const hypotheses = routine.pendingHypotheses ?? [];
  const problemSummary =
    routine.pendingProblemSummary ?? `Amostra de ${QA_AREA_LABELS[area]} conferida.`;

  const activeSupervisor = management.employees.find(
    (e) =>
      e.active &&
      e.role === 'supervisor' &&
      e.shift === management.activeShift &&
      isEmployeeAvailableForDuty(e)
  );

  let decision: QAActionDecision = 'released';
  let actionTaken = 'Lote liberado para seguir o fluxo normal.';
  let status: QAInspectionRecord['status'] = 'resolved';
  let reworkCount = 0;
  let scrapCount = 0;
  let quarantinedCount = 0;
  let followUpOutcome: string | null = null;
  let waitForEscalationId: string | null = null;

  if (outcome === 'conforming') {
    decision = 'released';
    actionTaken = 'Amostra registrada como conforme; produção liberada.';
    // Falso negativo: defeito real passou sem retenção → pode escapar para expedição/cliente!
    if (trueDefectPresent && misinterpreted) {
      const escaped = Math.max(1, Math.min(3, defectCount || 1));
      management.qaMetrics.escapedDefectiveBoxes += escaped;
    }
  } else {
    // Defeito ou suspeita detectada!
    const hasCalLab = hasCalibratedQualityLab(management);
    const affectedQty = Math.max(1, Math.min(6, defectCount || 2));

    // Interação com operador já afeta estresse/clima conforme personalidade do QA
    const social = operator
      ? applyQAOperatorInteraction(qa, operator, outcome, absNow, ctx.syncWorkerFromEmployee)
      : { frictionNote: null };

    if (style === 'insecure') {
      // QA inseguro pede confirmação antes de tomar ação drástica
      decision = activeSupervisor ? 'called_supervisor' : 'requested_resample';
      status = activeSupervisor ? 'awaiting_supervisor' : 'open';
      quarantinedCount = Math.min(affectedQty, Math.max(0, Math.floor(management.logisticsZones.expeditionBoxes + management.logisticsZones.packagingOutputBoxes)));
      if (quarantinedCount > 0) {
        holdBoxesInQuarantine(management, quarantinedCount);
      }
      actionTaken = activeSupervisor
        ? `Reteve amostra para conferência e chamou ${activeSupervisor.name} para confirmar antes de parar o setor.`
        : 'Reteve amostra e pediu nova verificação antes de definir descarte ou retrabalho.';
    } else if (outcome === 'evident_defect' || outcome === 'recurring_issue' || outcome === 'possible_machine_issue') {
      if (activeSupervisor) {
        decision = 'called_supervisor';
        status = 'awaiting_supervisor';
        // Retém caixas do lote afetado em quarentena para evitar embarque ruim
        const holdQty = Math.min(affectedQty, Math.max(0, Math.floor(management.logisticsZones.expeditionBoxes + management.logisticsZones.packagingOutputBoxes)));
        if (holdQty > 0) {
          holdBoxesInQuarantine(management, holdQty);
          quarantinedCount = holdQty;
        }
        actionTaken = `Reteve ${quarantinedCount > 0 ? `${quarantinedCount} caixas` : 'a amostra'} e acionou o supervisor ${activeSupervisor.name} para verificação.${social.frictionNote ? ' ' + social.frictionNote : ''}`;
      } else if (machineId && outcome === 'possible_machine_issue') {
        decision = 'requested_machine_check';
        status = 'open';
        ctx.openMaintenanceCall({
          machineId,
          source: 'operator',
          callerEmployeeId: qa.id,
          callerName: qa.name,
          priority: 'corrective',
          stopMachine: false,
        });
        const scrapQty = Math.min(affectedQty, Math.max(0, Math.floor(management.logisticsZones.packagingOutputBoxes + management.logisticsZones.expeditionBoxes)));
        if (scrapQty > 0) {
          scrapBoxesFromStock(management, scrapQty);
          scrapCount = scrapQty;
        }
        actionTaken = `Solicitou inspeção da máquina ${QA_AREA_LABELS[area]}${scrapCount > 0 ? ` e descartou ${scrapCount} peças fora do padrão` : ''}.${social.frictionNote ? ' ' + social.frictionNote : ''}`;
      } else {
        // Sem supervisor disponível: retrabalho ou descarte direto com impacto real em custo/estoque
        const stockAvailable = Math.floor(
          management.logisticsZones.packagingOutputBoxes + management.logisticsZones.expeditionBoxes
        );
        const take = Math.min(affectedQty, stockAvailable);
        if (take > 0 && (hasCalLab || outcome !== 'evident_defect')) {
          decision = 'quarantined_rework';
          reworkCount = take;
          const unitCost = hasCalLab ? 14 : 22;
          const totalCost = reworkCount * unitCost;
          management.qaMetrics.reworkedBoxes += reworkCount;
          management.qaMetrics.reworkCostTotal += totalCost;
          ctx.chargeQualityCost(`Retrabalho de lote (${routine.sampleLotCode ?? 'amostra'})`, totalCost);
          actionTaken = `Direcionou ${reworkCount} unidades para retrabalho (custo de R$ ${totalCost}).${social.frictionNote ? ' ' + social.frictionNote : ''}`;
          followUpOutcome = `A produção deste lote apresentou ${reworkCount} unidade(s) em retrabalho antes da liberação.`;
        } else {
          decision = 'scrapped';
          scrapCount = Math.max(1, take);
          if (take > 0) scrapBoxesFromStock(management, take);
          else management.qaMetrics.scrappedByQA += scrapCount;
          actionTaken = `Descartou ${scrapCount} peça(s) fora da especificação para evitar envio ao cliente.${social.frictionNote ? ' ' + social.frictionNote : ''}`;
          followUpOutcome = `${scrapCount} unidade(s) descartada(s) na triagem de qualidade.`;
        }
        status = 'open';
      }
      management.defectsCaught += Math.max(1, defectCount);
      if (trueDefectPresent && management.qaMetrics.escapedDefectiveBoxes > 0) {
        management.qaMetrics.escapedDefectiveBoxes = Math.max(
          0,
          management.qaMetrics.escapedDefectiveBoxes - Math.max(1, defectCount)
        );
      }
    } else if (outcome === 'subtle_defect' || outcome === 'quality_variation' || outcome === 'possible_operational_issue') {
      if (style === 'rigorous' && activeSupervisor) {
        decision = 'called_supervisor';
        status = 'awaiting_supervisor';
        const holdQty = Math.min(2, Math.floor(management.logisticsZones.expeditionBoxes + management.logisticsZones.packagingOutputBoxes));
        if (holdQty > 0) {
          holdBoxesInQuarantine(management, holdQty);
          quarantinedCount = holdQty;
        }
        actionTaken = `Pediu acompanhamento de ${activeSupervisor.name} após notar desvio sutil no lote.${social.frictionNote ? ' ' + social.frictionNote : ''}`;
      } else {
        decision = operator ? 'coached_operator' : 'requested_resample';
        status = 'open';
        const reworkQty = Math.min(
          affectedQty,
          Math.floor(management.logisticsZones.packagingOutputBoxes + management.logisticsZones.expeditionBoxes)
        );
        if (reworkQty > 0) {
          reworkCount = reworkQty;
          const cost = reworkCount * (hasCalLab ? 12 : 18);
          management.qaMetrics.reworkedBoxes += reworkCount;
          management.qaMetrics.reworkCostTotal += cost;
          ctx.chargeQualityCost(`Ajuste/retrabalho preventivo (${routine.sampleLotCode ?? 'amostra'})`, cost);
        }
        actionTaken = operator
          ? `Conversou com ${operator.name} sobre o padrão do lote${reworkCount > 0 ? ` e retrabalhou ${reworkCount} unidade(s)` : ''}.${social.frictionNote ? ' ' + social.frictionNote : ''}`
          : `Separou nova amostra para acompanhar tendência em ${QA_AREA_LABELS[area]}.`;
      }
      management.defectsCaught += Math.max(1, defectCount);
    }
  }

  const productId = routine.sampleProductId ?? management.currentProduct;
  const followUpOriginId = routine.waitingForFollowUpRecordId ?? null;
  const evidenceNotes =
    routine.pendingEvidenceNotes && routine.pendingEvidenceNotes.length > 0
      ? [...routine.pendingEvidenceNotes]
      : [problemSummary];

  const record: QAInspectionRecord = {
    id: `QAI-${String(management.nextQASeq++).padStart(3, '0')}`,
    dateLabel: makeDateLabel(management.companyDay, elapsedMin),
    timeMin: absNow,
    productId,
    productName: PRODUCT_NAMES[productId] ?? productId,
    lotCode: routine.sampleLotCode ?? `LOTE-D${management.companyDay}-${String(management.nextQASeq).padStart(3, '0')}`,
    sampleSize: routine.sampleSize ?? 5,
    area,
    areaLabel: QA_AREA_LABELS[area],
    machineId,
    inspectorId: qa.id,
    inspectorName: qa.name,
    involvedEmployeeId: operator?.id ?? null,
    involvedEmployeeName: operator?.name ?? null,
    operatorStatement: routine.pendingOperatorStatement ?? null,
    outcome,
    problemSummary,
    evidenceNotes,
    hypotheses,
    decision,
    actionTaken,
    followUpOutcome,
    followUpForRecordId: followUpOriginId,
    status,
    reworkCount,
    scrapCount,
    quarantinedCount,
    trueDefectPresent,
    misinterpreted,
    escalatedToSupervisorId: null,
  };

  // Etapa ACOMPANHAR: se esta inspeção foi uma re-verificação pós-correção/manutenção,
  // atualiza o registro anterior informando se o lote estabilizou ou se o desvio persistiu.
  if (followUpOriginId) {
    const orig = management.qaInspections.find((r) => r.id === followUpOriginId);
    if (outcome === 'conforming') {
      record.actionTaken = 'Verificação de acompanhamento concluída: correção confirmada e lote estabilizado.';
      record.followUpOutcome = `Re-verificação do registro ${followUpOriginId} concluída sem novas irregularidades.`;
      if (orig) {
        orig.followUpOutcome = `QA re-verificou após correção (${record.lotCode}): lote estabilizado dentro do padrão.`;
        orig.status = 'resolved';
      }
      setQABubble(qa, `Nova amostra de ${record.areaLabel} estabilizou após a correção.`, 'chatter', absNow, 8);
    } else {
      record.actionTaken = `Acompanhamento pós-correção detectou persistência do desvio. ${record.actionTaken}`;
      record.followUpOutcome = `Desvio persistiu após correção vinculada a ${followUpOriginId}.`;
      if (orig) {
        orig.followUpOutcome = `QA re-verificou após correção (${record.lotCode}): desvio ainda persiste na estação.`;
      }
      setQABubble(qa, `Mesmo após a correção, o defeito voltou em ${record.areaLabel}.`, 'alert', absNow, 9);
    }
    routine.waitingForFollowUpRecordId = null;
  }

  management.qaInspections.push(record);
  if (management.qaInspections.length > 60) {
    management.qaInspections = management.qaInspections.slice(-60);
  }
  management.qualityInspections += 1;
  routine.inspectionsCompletedToday += 1;

  if (decision === 'called_supervisor' && activeSupervisor) {
    const esc = createSupervisorEscalation(management, qa, record, absNow);
    record.escalatedToSupervisorId = activeSupervisor.id;
    waitForEscalationId = esc.id;
  }

  if (routine.activeCallId) {
    const call = management.qaPendingCalls.find((c) => c.id === routine.activeCallId);
    if (call) call.handled = true;
    routine.activeCallId = null;
  }

  if (outcome !== 'conforming' || followUpOriginId) {
    emit({
      timeMin: elapsedMin,
      category: 'management',
      machineId,
      title: followUpOriginId
        ? `QA · Acompanhamento pós-correção (${record.areaLabel})`
        : `QA · ${QA_OUTCOME_LABELS[outcome]} (${record.areaLabel})`,
      description: `${record.problemSummary} ${record.actionTaken}`,
    });
  }

  return { waitForEscalationId };
}

function holdBoxesInQuarantine(state: ManagementState, qty: number): void {
  let rem = Math.max(0, Math.floor(qty));
  if (rem <= 0) return;
  const fromOut = Math.min(rem, Math.floor(state.logisticsZones.packagingOutputBoxes));
  state.logisticsZones.packagingOutputBoxes -= fromOut;
  rem -= fromOut;
  const fromExp = Math.min(rem, Math.floor(state.logisticsZones.expeditionBoxes));
  state.logisticsZones.expeditionBoxes -= fromExp;
  rem -= fromExp;
  const actuallyHeld = Math.floor(qty) - rem;
  if (actuallyHeld > 0) {
    state.finishedGoods = Math.max(0, state.finishedGoods - actuallyHeld);
    state.finishedGoodsByProduct[state.currentProduct] = Math.max(
      0,
      (state.finishedGoodsByProduct[state.currentProduct] ?? 0) - actuallyHeld
    );
    state.qaMetrics.quarantinedBoxes += actuallyHeld;
  }
}

function scrapBoxesFromStock(state: ManagementState, qty: number): number {
  let rem = Math.max(0, Math.floor(qty));
  if (rem <= 0) return 0;
  const fromOut = Math.min(rem, Math.floor(state.logisticsZones.packagingOutputBoxes));
  state.logisticsZones.packagingOutputBoxes -= fromOut;
  rem -= fromOut;
  const fromExp = Math.min(rem, Math.floor(state.logisticsZones.expeditionBoxes));
  state.logisticsZones.expeditionBoxes -= fromExp;
  rem -= fromExp;
  const scrapped = Math.floor(qty) - rem;
  if (scrapped > 0) {
    state.finishedGoods = Math.max(0, state.finishedGoods - scrapped);
    state.finishedGoodsByProduct[state.currentProduct] = Math.max(
      0,
      (state.finishedGoodsByProduct[state.currentProduct] ?? 0) - scrapped
    );
    state.qaMetrics.scrappedByQA += scrapped;
  }
  return scrapped;
}

/**
 * Integração emergente com o Supervisor:
 * Chamada quando o Supervisor chega fisicamente ao local após escalonamento do QA.
 * - Se houver defeito real: confirma, aciona mecânico ou orienta operador, registra resultado.
 * - Se o QA interpretou errado (falso positivo): supervisor que confia sem checar fundo
 *   interrompe a produção desnecessariamente e descobre posteriormente que não havia defeito!
 */
export function handleSupervisorQAEscalation(
  supervisor: EmployeeState,
  escalation: QASupervisorEscalation,
  ctx: {
    management: ManagementState;
    machines: Record<MachineId, MachineState>;
    elapsedMin: number;
    absNow: number;
    emit: (event: Omit<TimelineEvent, 'id'>) => void;
    openMaintenanceCall: (params: {
      machineId: MachineId;
      source: MaintenanceCallSource;
      callerEmployeeId: string;
      callerName: string;
      priority: MaintenancePriority;
      stopMachine: boolean;
    }) => void;
    pauseMachineForVerification: (machineId: MachineId, durationMin: number, note: string) => void;
    syncWorkerFromEmployee: (emp: EmployeeState) => void;
  },
  forceTrustWithoutDeepCheck?: boolean
): {
  finding: string;
  actionTaken: string;
  advisoryMessage: string;
  recommendedAction: string;
  severity: 'info' | 'attention' | 'urgent';
  falseAlarmDiscovered: boolean;
  unnecessaryStop: boolean;
} {
  const { management, elapsedMin, absNow, emit } = ctx;
  const record = management.qaInspections.find((r) => r.id === escalation.recordId);
  const machineId = escalation.machineId ?? record?.machineId;
  const qa = management.employees.find((e) => e.id === escalation.qaEmployeeId && e.active);
  const operator = record?.involvedEmployeeId
    ? management.employees.find((e) => e.id === record.involvedEmployeeId && e.active)
    : undefined;

  // Caso 1: Defeito REAL confirmado
  if (!record || record.trueDefectPresent) {
    escalation.status = 'confirmed_action';
    const hasMech = management.employees.some(
      (e) => e.active && e.role === 'mechanic' && e.shift === management.activeShift && isEmployeeAvailableForDuty(e)
    );
    const machineHyp = record?.hypotheses.some(
      (h) => h.kind === 'machine' || h.kind === 'configuration' || h.kind === 'maintenance'
    );

    let actionTaken: string;
    if (machineId && machineHyp) {
      if (hasMech) {
        ctx.openMaintenanceCall({
          machineId,
          source: 'supervisor',
          callerEmployeeId: supervisor.id,
          callerName: supervisor.name,
          priority: 'corrective',
          stopMachine: false,
        });
        actionTaken = `Confirmou o desvio apontado por ${escalation.qaEmployeeName} e acionou o mecânico para ${QA_AREA_LABELS[escalation.area]}.`;
      } else {
        ctx.pauseMachineForVerification(machineId, 5, `Ajuste supervisionado após alerta de ${escalation.qaEmployeeName}.`);
        actionTaken = `Confirmou o desvio em ${QA_AREA_LABELS[escalation.area]} e aplicou parada curta de regulagem (sem mecânico no turno).`;
      }
    } else if (operator) {
      operator.condition.stress = Math.max(10, operator.condition.stress - 4);
      actionTaken = `Verificou o lote com ${escalation.qaEmployeeName} e orientou ${operator.name} na correção do procedimento.`;
      ctx.syncWorkerFromEmployee(operator);
    } else {
      actionTaken = `Confirmou a retenção do lote apontada por ${escalation.qaEmployeeName} para triagem.`;
    }

    if (record) {
      record.status = 'resolved';
      record.followUpOutcome = `Supervisor ${supervisor.name} confirmou a evidência: ${actionTaken}`;
    }
    escalation.resolutionNote = actionTaken;
    if (qa?.qaState?.waitingForEscalationId === escalation.id) {
      qa.qaState.waitingForEscalationId = null;
      qa.qaState.phase = 'returning';
      qa.qaState.visibleAction = 'Retornando à área após confirmação';
    }
    // Se não abriu chamado para mecânico (que agendará o acompanhamento ao finalizar o reparo),
    // agenda acompanhamento direto do QA após a orientação/ajuste do supervisor.
    if (!(machineId && machineHyp && hasMech)) {
      scheduleQAFollowUpAfterCorrection(management, {
        area: escalation.area,
        machineId,
        sourceLabel: `Ajuste/orientação de ${supervisor.name}`,
        relatedRecordId: record?.id ?? null,
        absNow,
      });
    }

    return {
      finding: `Verificou alerta de qualidade de ${escalation.qaEmployeeName} em ${QA_AREA_LABELS[escalation.area]}.`,
      actionTaken,
      advisoryMessage: `${escalation.qaEmployeeName} apontou irregularidade em ${QA_AREA_LABELS[escalation.area]}; confirmei as peças no local e encaminhei a correção.`,
      recommendedAction: 'Acompanhar os próximos lotes no histórico de qualidade.',
      severity: 'attention',
      falseAlarmDiscovered: false,
      unnecessaryStop: false,
    };
  }

  // Caso 2: FALSO POSITIVO (QA interpretou errado um lote conforme)
  const supAnalysis = (supervisor.competencies?.analysis ?? 55) + (supervisor.competencies?.technical_knowledge ?? 50);
  const trustsQA =
    forceTrustWithoutDeepCheck !== undefined
      ? forceTrustWithoutDeepCheck
      : supAnalysis < 138 ||
        supervisor.personality === 'insecure' ||
        supervisor.personality === 'sycophant' ||
        deterministicRoll(absNow + record.timeMin, 613) < 0.52;

  // Libera caixas que tinham sido retidas desnecessariamente em quarentena
  if (record.quarantinedCount > 0) {
    const releaseQty = Math.min(record.quarantinedCount, management.qaMetrics.quarantinedBoxes);
    if (releaseQty > 0) {
      management.qaMetrics.quarantinedBoxes -= releaseQty;
      management.finishedGoods += releaseQty;
      management.logisticsZones.expeditionBoxes += releaseQty;
      management.finishedGoodsByProduct[record.productId] =
        (management.finishedGoodsByProduct[record.productId] ?? 0) + releaseQty;
    }
  }

  if (trustsQA && machineId) {
    // Supervisor confiou no QA e parou a produção desnecessariamente antes de descobrir que estava conforme!
    const stopMin = 7;
    ctx.pauseMachineForVerification(
      machineId,
      stopMin,
      `Parada para conferência após alerta de ${escalation.qaEmployeeName}; peças estavam dentro do padrão.`
    );
    management.qaMetrics.unnecessaryStopsCount += 1;
    escalation.trustedWithoutCheck = true;
    escalation.stoppedMachineId = machineId;
    escalation.status = 'false_alarm_discovered';
    escalation.resolutionNote = `Produção interrompida por ${stopMin}m com base no alerta de ${escalation.qaEmployeeName}; conferência posterior mostrou lote conforme.`;

    record.status = 'false_alarm_closed';
    record.unnecessaryStopMin = stopMin;
    record.followUpOutcome = `Supervisor confiou no alerta e pausou ${QA_AREA_LABELS[escalation.area]} por ${stopMin}m; verificação posterior não confirmou defeito.`;

    if (qa?.qaState?.waitingForEscalationId === escalation.id) {
      qa.qaState.waitingForEscalationId = null;
      qa.qaState.phase = 'returning';
      qa.qaState.visibleAction = 'Retornando à área após revisão';
    }

    emit({
      timeMin: elapsedMin,
      category: 'management',
      machineId,
      title: `Parada desnecessária em ${QA_AREA_LABELS[escalation.area]}`,
      description: `${supervisor.name} interrompeu a linha após alerta de ${escalation.qaEmployeeName}, mas a verificação posterior mostrou que as peças estavam conformes.`,
    });

    return {
      finding: `Acatou alerta de qualidade de ${escalation.qaEmployeeName} em ${QA_AREA_LABELS[escalation.area]} e parou a linha para conferência.`,
      actionTaken: `Após ${stopMin}m de checagem, constatou-se que não havia defeito real; lote liberado.`,
      advisoryMessage: `Parei ${QA_AREA_LABELS[escalation.area]} a pedido de ${escalation.qaEmployeeName}, mas na revisão as peças estavam boas. Tivemos perda de tempo sem defeito real.`,
      recommendedAction: 'Acompanhar os critérios de inspeção no histórico do inspetor.',
      severity: 'attention',
      falseAlarmDiscovered: true,
      unnecessaryStop: true,
    };
  }

  // Supervisor experiente/analítico revisou a amostra no local e evitou parada desnecessária
  escalation.trustedWithoutCheck = false;
  escalation.status = 'false_alarm_discovered';
  escalation.resolutionNote = 'Amostra revisada no local sem interromper a produção; lote dentro do padrão.';
  record.status = 'false_alarm_closed';
  record.followUpOutcome = `${supervisor.name} conferiu a amostra no posto, não encontrou defeito e liberou o lote sem parar a linha.`;

  if (qa?.qaState?.waitingForEscalationId === escalation.id) {
    qa.qaState.waitingForEscalationId = null;
    qa.qaState.phase = 'returning';
    qa.qaState.visibleAction = 'Retornando à área';
  }

  return {
    finding: `Revisou alerta de ${escalation.qaEmployeeName} em ${QA_AREA_LABELS[escalation.area]}.`,
    actionTaken: 'Conferiu as peças no posto e liberou o lote sem interromper a produção.',
    advisoryMessage: `Revisei o apontamento de ${escalation.qaEmployeeName} em ${QA_AREA_LABELS[escalation.area]} e o lote estava dentro do padrão; mantive a linha rodando.`,
    recommendedAction: 'Nenhuma ação imediata necessária.',
    severity: 'info',
    falseAlarmDiscovered: true,
    unnecessaryStop: false,
  };
}

/**
 * Ações diretas do gestor sobre um registro de inspeção de QA.
 */
export function resolveQAInspectionByPlayer(
  state: ManagementState,
  recordId: string,
  action: 'rework' | 'scrap' | 'resample' | 'call_supervisor' | 'release',
  ctx: {
    elapsedMin: number;
    absNow: number;
    chargeQualityCost: (description: string, amount: number) => void;
    emit: (event: Omit<TimelineEvent, 'id'>) => void;
  }
): boolean {
  const record = state.qaInspections.find((r) => r.id === recordId);
  if (!record || record.status === 'resolved' || record.status === 'false_alarm_closed') return false;

  const hasCalLab = hasCalibratedQualityLab(state);

  const closePendingEscalationsForRecord = (note: string) => {
    for (const esc of state.qaEscalations ?? []) {
      if (esc.recordId === record.id && (esc.status === 'pending' || esc.status === 'supervisor_checking')) {
        esc.status = 'confirmed_action';
        esc.resolutionNote = note;
        for (const emp of state.employees) {
          if (emp.qaState?.waitingForEscalationId === esc.id) {
            emp.qaState.waitingForEscalationId = null;
            emp.qaState.phase = 'returning';
            emp.qaState.visibleAction = 'Retornando à área de qualidade';
          }
        }
      }
    }
  };

  if (action === 'rework') {
    const qty = Math.max(1, record.quarantinedCount || 2);
    const fromQuarantine = Math.min(qty, state.qaMetrics.quarantinedBoxes);
    const cost = qty * (hasCalLab ? 14 : 22);
    if (fromQuarantine > 0) {
      state.qaMetrics.quarantinedBoxes -= fromQuarantine;
      state.finishedGoods += fromQuarantine;
      state.logisticsZones.expeditionBoxes += fromQuarantine;
      state.finishedGoodsByProduct[record.productId] =
        (state.finishedGoodsByProduct[record.productId] ?? 0) + fromQuarantine;
    }
    state.qaMetrics.reworkedBoxes += qty;
    state.qaMetrics.reworkCostTotal += cost;
    record.reworkCount += qty;
    record.status = 'resolved';
    record.followUpOutcome = `Gerência autorizou retrabalho de ${qty} unidade(s) (custo de R$ ${cost}); peças recuperadas para expedição.`;
    ctx.chargeQualityCost(`Retrabalho autorizado (${record.lotCode})`, cost);
    closePendingEscalationsForRecord('Retrabalho autorizado diretamente pela gerência.');
    return true;
  }

  if (action === 'scrap') {
    const qty = Math.max(1, record.quarantinedCount || 2);
    const fromQuarantine = Math.min(qty, state.qaMetrics.quarantinedBoxes);
    if (fromQuarantine > 0) {
      state.qaMetrics.quarantinedBoxes -= fromQuarantine;
      state.qaMetrics.scrappedByQA += fromQuarantine;
      const remainder = qty - fromQuarantine;
      if (remainder > 0) {
        const extraFromStock = scrapBoxesFromStock(state, remainder);
        if (extraFromStock < remainder) {
          state.qaMetrics.scrappedByQA += remainder - extraFromStock;
        }
      }
    } else {
      const fromStock = scrapBoxesFromStock(state, qty);
      if (fromStock < qty) {
        state.qaMetrics.scrappedByQA += qty - fromStock;
      }
    }
    record.scrapCount += qty;
    record.status = 'resolved';
    record.followUpOutcome = `Gerência determinou descarte de ${qty} unidade(s) do lote ${record.lotCode}.`;
    closePendingEscalationsForRecord('Descarte determinado diretamente pela gerência.');
    return true;
  }

  if (action === 'release') {
    const fromQuarantine = Math.min(record.quarantinedCount, state.qaMetrics.quarantinedBoxes);
    if (fromQuarantine > 0) {
      state.qaMetrics.quarantinedBoxes -= fromQuarantine;
      state.finishedGoods += fromQuarantine;
      state.logisticsZones.expeditionBoxes += fromQuarantine;
      state.finishedGoodsByProduct[record.productId] =
        (state.finishedGoodsByProduct[record.productId] ?? 0) + fromQuarantine;
      // Se havia defeito real e o gestor liberou mesmo assim, entra como defeito que escapou ao estoque!
      if (record.trueDefectPresent) {
        state.qaMetrics.escapedDefectiveBoxes += fromQuarantine;
      }
    }
    record.status = 'resolved';
    record.followUpOutcome = 'Gerência liberou o lote para expedição sem retrabalho adicional.';
    closePendingEscalationsForRecord('Lote liberado diretamente pela gerência.');
    return true;
  }

  if (action === 'resample') {
    const qa = state.employees.find((e) => e.id === record.inspectorId && e.active);
    reportQualityAnomalyToQA(state, {
      area: record.area,
      machineId: record.machineId,
      callerEmployeeId: 'player',
      callerName: 'Gerência',
      message: `Nova amostragem solicitada para ${record.lotCode} (${record.areaLabel}).`,
      urgent: true,
      absNow: ctx.absNow,
    });
    record.followUpOutcome = `Nova coleta de amostra solicitada${qa ? ` para ${qa.name}` : ''}.`;
    record.status = 'resolved';
    return true;
  }

  if (action === 'call_supervisor') {
    const sup = state.employees.find(
      (e) => e.active && e.role === 'supervisor' && e.shift === state.activeShift && isEmployeeAvailableForDuty(e)
    );
    const qa = state.employees.find((e) => e.id === record.inspectorId && e.active);
    if (!sup || !qa) return false;
    createSupervisorEscalation(state, qa, record, ctx.absNow);
    record.escalatedToSupervisorId = sup.id;
    record.status = 'awaiting_supervisor';
    record.followUpOutcome = `Encaminhado pela gerência para conferência de ${sup.name}.`;
    return true;
  }

  return false;
}

/**
 * Consequência real na entrega ao cliente quando caixas com defeito escapam sem retenção do QA:
 * reduz pagamento (desconto/devolução), reduz satisfação do cliente e derruba reputação da fábrica.
 */
export function applyDeliveryQualityImpact(
  state: ManagementState,
  shippedBoxes: number,
  unitPrice: number,
  partnerName: string
): {
  defectiveDelivered: number;
  claimDeduction: number;
  reputationDelta: number;
  note: string | null;
} {
  if (shippedBoxes <= 0) {
    return { defectiveDelivered: 0, claimDeduction: 0, reputationDelta: 0, note: null };
  }

  const escaped = Math.floor(state.qaMetrics.escapedDefectiveBoxes);
  if (escaped <= 0) {
    state.qaMetrics.customerSatisfaction = Math.min(100, state.qaMetrics.customerSatisfaction + 1);
    return { defectiveDelivered: 0, claimDeduction: 0, reputationDelta: 0, note: null };
  }

  const defectiveDelivered = Math.min(shippedBoxes, escaped);
  state.qaMetrics.escapedDefectiveBoxes = Math.max(0, state.qaMetrics.escapedDefectiveBoxes - defectiveDelivered);
  state.qaMetrics.customerComplaints += 1;
  state.qaMetrics.customerReturnsBoxes += defectiveDelivered;

  const claimDeduction = Math.round(defectiveDelivered * unitPrice * 0.65);
  const satDrop = Math.min(18, 3 + defectiveDelivered * 2.5);
  state.qaMetrics.customerSatisfaction = Math.max(10, state.qaMetrics.customerSatisfaction - satDrop);
  const reputationDelta = -Math.min(7, 1 + Math.ceil(defectiveDelivered / 2));
  state.reputation = Math.max(0, state.reputation + reputationDelta);

  return {
    defectiveDelivered,
    claimDeduction,
    reputationDelta,
    note: `${partnerName} contestou ${defectiveDelivered} caixa(s) com irregularidade de acabamento (abatimento de R$ ${claimDeduction}).`,
  };
}

/**
 * Avança fisicamente todos os inspetores de QA ativos no turno através do ciclo:
 * OBSERVAR (walking) → COLETAR AMOSTRA (collecting_sample) → INSPECIONAR (inspecting)
 * → INTERPRETAR (conversing) → DECIDIR & REGISTRAR (recording) → AGUARDAR/RETORNAR.
 */
export function stepQualityInspectors(ctx: QAStepContext): void {
  const { management, machines, incident, factoryIssues, dt, absNow } = ctx;
  const trainingIds = new Set(management.trainingAssignments.map((t) => t.employeeId));
  const calibratedLab = hasCalibratedQualityLab(management);

  const inspectors = management.employees.filter(
    (emp) =>
      emp.active &&
      emp.role === 'quality' &&
      emp.shift === management.activeShift &&
      isEmployeeAvailableForDuty(emp) &&
      !trainingIds.has(emp.id) &&
      emp.refusingUntilMin <= absNow &&
      (emp.breakBehavior ?? 'working') === 'working'
  );

  for (const qa of inspectors) {
    const routine = ensureQARoutine(qa, management);
    const curX = qa.worldX ?? routine.targetX;
    const curY = qa.worldY ?? routine.targetY;
    if (qa.worldX === undefined) qa.worldX = curX;
    if (qa.worldY === undefined) qa.worldY = curY;

    const style = getQAStyle(qa.personality);
    const comp = evaluateQACompetencyProfile(qa, calibratedLab);

    // 1) WALKING (OBSERVAR / ACOMPANHAR): caminhando até a estação/área alvo
    if (routine.phase === 'walking') {
      // Se estiver em ronda rotineira e surgir um acompanhamento pós-correção urgente, desvia imediatamente
      if (!routine.activeCallId && !routine.waitingForFollowUpRecordId) {
        const urgentFollowUp = management.qaPendingCalls.find((c) => !c.handled && c.isFollowUp);
        if (urgentFollowUp) {
          const wp = QA_PATROL_ROUTE.find((w) => w.area === urgentFollowUp.area) ?? QA_PATROL_ROUTE[0];
          routine.targetArea = wp.area;
          routine.targetLabel = wp.label;
          routine.targetX = wp.x;
          routine.targetY = wp.y;
          routine.activeCallId = urgentFollowUp.id;
          routine.waitingForFollowUpRecordId = urgentFollowUp.followUpForRecordId ?? null;
        }
      }
      const activeCall = routine.activeCallId
        ? management.qaPendingCalls.find((c) => c.id === routine.activeCallId)
        : undefined;
      const isFollowUp = Boolean(routine.waitingForFollowUpRecordId || activeCall?.isFollowUp);
      routine.stage = isFollowUp ? 'follow_up' : 'observe';
      const dist = Math.hypot(routine.targetX - curX, routine.targetY - curY);
      if (dist <= 0.65) {
        routine.phase = 'collecting_sample';
        routine.stage = isFollowUp ? 'follow_up' : 'collect_sample';
        routine.phaseElapsedMin = 0;
        routine.phaseDurationMin = Math.max(0.8, 1.4 / comp.speedFactor);
        routine.sampleLotCode = `LOTE-D${management.companyDay}-${String(management.nextQASeq).padStart(3, '0')}`;
        routine.sampleSize = style === 'rigorous' ? 8 : style === 'relaxed' ? 3 : 5;
        routine.sampleProductId = management.currentProduct;
        routine.visibleAction = isFollowUp
          ? `Coletando nova amostra de acompanhamento em ${routine.targetLabel}`
          : `Coletando amostra em ${routine.targetLabel}`;
      } else {
        routine.visibleAction = isFollowUp
          ? `Acompanhando correção em ${routine.targetLabel}`
          : `Andando até ${routine.targetLabel}`;
      }
      continue;
    }

    // 2) COLLECTING_SAMPLE (COLETAR AMOSTRA)
    if (routine.phase === 'collecting_sample') {
      routine.stage = 'collect_sample';
      routine.phaseElapsedMin += dt;
      routine.visibleAction = `Coletando amostra (${routine.sampleSize ?? 5} un.) em ${routine.targetLabel}`;
      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        routine.phase = 'inspecting';
        routine.stage = 'inspect';
        routine.phaseElapsedMin = 0;
        const baseInspect = style === 'rigorous' ? 2.6 : style === 'relaxed' ? 1.25 : 1.9;
        routine.phaseDurationMin = Math.max(0.9, baseInspect / comp.speedFactor);
        routine.visibleAction = `Inspecionando amostra de ${routine.targetLabel}`;
      }
      continue;
    }

    // 3) INSPECTING (INSPECIONAR)
    if (routine.phase === 'inspecting') {
      routine.stage = 'inspect';
      routine.phaseElapsedMin += dt;
      routine.visibleAction = `Inspecionando ${routine.sampleLotCode ?? 'amostra'} (${routine.targetLabel})`;
      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        const operator = findOperatorForArea(routine.targetArea, management);
        const signals = gatherAreaQualitySignals(
          routine.targetArea,
          management,
          machines,
          incident,
          factoryIssues,
          operator
        );
        const seed = Math.round(absNow * 10) + qa.id.charCodeAt(qa.id.length - 1) * 31 + routine.patrolIndex * 17;
        const testimony = generateOperatorStatement(
          operator,
          routine.targetArea,
          signals.evidentDefect || signals.subtleDefect || signals.variation,
          signals.maintenanceRecent,
          seed
        );
        const evalRes = evaluateSampleInspection({
          qa,
          signals,
          operator,
          testimony,
          calibratedLab,
          seed,
        });

        routine.interactingEmployeeId = operator?.id ?? null;
        routine.pendingOperatorStatement = operator ? testimony.statement : null;
        routine.pendingOperatorStatementQuality = testimony.quality;
        routine.pendingOutcome = evalRes.outcome;
        routine.pendingTrueDefect = evalRes.trueDefectPresent;
        routine.pendingMisinterpreted = evalRes.misinterpreted;
        routine.pendingDefectCount = evalRes.defectCount;
        routine.pendingProblemSummary = evalRes.problemSummary;
        routine.pendingEvidenceNotes = evalRes.evidenceNotes;
        routine.pendingHypotheses = evalRes.hypotheses;

        // Se há operador no posto (e houve apontamento ou QA rigoroso/equilibrado), entra em CONVERSING (INTERPRETAR)
        if (operator && (evalRes.outcome !== 'conforming' || style === 'rigorous')) {
          const pos = ctx.getEmployeeCoords(operator);
          routine.phase = 'conversing';
          routine.stage = 'interpret';
          routine.targetX = Math.max(1.1, pos.x - 0.38);
          routine.targetY = pos.y + 0.14;
          routine.phaseElapsedMin = 0;
          routine.phaseDurationMin = Math.max(0.9, 1.5 / comp.speedFactor);
          routine.visibleAction = `Conversando com ${operator.name}`;
        } else {
          routine.phase = 'recording';
          routine.stage = 'record';
          routine.phaseElapsedMin = 0;
          routine.phaseDurationMin = Math.max(0.7, 1.1 / comp.speedFactor);
          routine.visibleAction = `Registrando inspeção de ${routine.targetLabel}`;
        }
      }
      continue;
    }

    // 4) CONVERSING (INTERPRETAR com operador)
    if (routine.phase === 'conversing') {
      routine.stage = 'interpret';
      routine.phaseElapsedMin += dt;
      const op = routine.interactingEmployeeId
        ? management.employees.find((e) => e.id === routine.interactingEmployeeId && e.active)
        : null;
      if (op) {
        const pos = ctx.getEmployeeCoords(op);
        routine.targetX = Math.max(1.1, pos.x - 0.38);
        routine.targetY = pos.y + 0.14;
        routine.visibleAction = `Conversando com ${op.name}`;
      }
      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        routine.phase = 'recording';
        routine.stage = 'decide';
        routine.phaseElapsedMin = 0;
        routine.phaseDurationMin = Math.max(0.75, 1.15 / comp.speedFactor);
        routine.visibleAction = `Decidindo e registrando ${routine.sampleLotCode ?? 'amostra'}`;
      }
      continue;
    }

    // 5) RECORDING (DECIDIR → REGISTRAR)
    if (routine.phase === 'recording') {
      routine.stage = 'record';
      routine.phaseElapsedMin += dt;
      routine.visibleAction = `Registrando laudo de ${routine.targetLabel}`;
      if (routine.phaseElapsedMin >= routine.phaseDurationMin) {
        const { waitForEscalationId } = finalizeQAInspectionAndAct(qa, routine, ctx);
        routine.pendingOutcome = null;
        routine.pendingProblemSummary = null;
        routine.pendingEvidenceNotes = [];
        routine.pendingHypotheses = [];
        routine.pendingOperatorStatement = null;
        routine.interactingEmployeeId = null;

        if (waitForEscalationId) {
          routine.phase = 'waiting';
          routine.waitingForEscalationId = waitForEscalationId;
          routine.phaseElapsedMin = 0;
          routine.phaseDurationMin = 5.5;
          routine.visibleAction = 'Aguardando verificação do supervisor';
        } else {
          routine.phase = 'returning';
          routine.targetX = QA_BENCH_COORDS.x;
          routine.targetY = QA_BENCH_COORDS.y;
          routine.phaseElapsedMin = 0;
          routine.phaseDurationMin = 1.6;
          routine.visibleAction = 'Retornando à área de qualidade';
        }
      }
      continue;
    }

    // 6) WAITING (AGUARDANDO supervisor / retorno)
    if (routine.phase === 'waiting') {
      routine.phaseElapsedMin += dt;
      const esc = routine.waitingForEscalationId
        ? management.qaEscalations.find((e) => e.id === routine.waitingForEscalationId)
        : null;
      const stillPending = esc && (esc.status === 'pending' || esc.status === 'supervisor_checking');
      if (!stillPending || routine.phaseElapsedMin >= routine.phaseDurationMin) {
        routine.waitingForEscalationId = null;
        routine.phase = 'returning';
        routine.targetX = QA_BENCH_COORDS.x;
        routine.targetY = QA_BENCH_COORDS.y;
        routine.phaseElapsedMin = 0;
        routine.phaseDurationMin = 1.4;
        routine.visibleAction = 'Retornando à área de qualidade';
      }
      continue;
    }

    // 7) RETURNING (RETORNANDO À ÁREA)
    if (routine.phase === 'returning') {
      const dist = Math.hypot(QA_BENCH_COORDS.x - curX, QA_BENCH_COORDS.y - curY);
      if (dist <= 0.7) {
        routine.phaseElapsedMin += dt;
        const restPause = style === 'relaxed' ? 2.4 : style === 'rigorous' ? 0.65 : 1.2;
        if (routine.phaseElapsedMin >= restPause) {
          const next = pickNextQAWaypoint(qa, routine, management);
          routine.phase = 'walking';
          routine.stage = next.isFollowUp ? 'follow_up' : 'observe';
          routine.targetArea = next.waypoint.area;
          routine.targetLabel = next.waypoint.label;
          routine.targetX = next.waypoint.x;
          routine.targetY = next.waypoint.y;
          routine.activeCallId = next.callId;
          routine.waitingForFollowUpRecordId = next.isFollowUp ? next.followUpForRecordId : null;
          routine.phaseElapsedMin = 0;
          routine.visibleAction = next.isFollowUp
            ? `Acompanhando correção em ${next.waypoint.label}`
            : `Andando até ${next.waypoint.label}`;
        }
      } else {
        routine.visibleAction = 'Retornando à área de qualidade';
      }
    }
  }
}

export function getQAWaypointForArea(area: QAAreaId): { x: number; y: number } {
  const wp = QA_PATROL_ROUTE.find((w) => w.area === area);
  if (wp) return { x: wp.x, y: wp.y };
  if (area === 'press' || area === 'assembly' || area === 'packaging') return getStationCoords(area);
  return QA_BENCH_COORDS;
}
