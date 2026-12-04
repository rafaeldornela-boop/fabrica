import { getMachineWorldRect } from './factoryLayout';
import {
  PERSONALITY_PROFILES,
  resolveEmployeeCapability,
} from './employeeEngine';
import {
  AuxMachineType,
  CallerCredibilityRecord,
  EmployeeState,
  FalseAlarmReason,
  InstalledAuxMachine,
  MachineId,
  MachineModelId,
  MachineState,
  MaintenanceCallSource,
  MaintenanceFaultCategory,
  MaintenancePriority,
  MaintenanceServiceLog,
  MaintenanceTicket,
  SparePartId,
  SpecialToolId,
} from './types';

export interface SparePartDefinition {
  id: SparePartId;
  name: string;
  shortName: string;
  unitCost: number;
  packQty: number;
  description: string;
}

export interface SpecialToolDefinition {
  id: SpecialToolId;
  name: string;
  cost: number;
  description: string;
}

export const PARTS_BENCH_COORDS = { x: 9.45, y: 3.85 };

export const SPARE_PARTS_CATALOG: SparePartDefinition[] = [
  {
    id: 'belt',
    name: 'Correia industrial reforçada',
    shortName: 'Correia',
    unitCost: 85,
    packQty: 2,
    description: 'Transmissão de força para prensas, esteiras e cabines auxiliares.',
  },
  {
    id: 'bearing',
    name: 'Rolamento de esferas blindado',
    shortName: 'Rolamento',
    unitCost: 135,
    packQty: 2,
    description: 'Mancais, eixos de selagem e fusos de alta rotação.',
  },
  {
    id: 'sensor',
    name: 'Sensor óptico / fim de curso',
    shortName: 'Sensor',
    unitCost: 165,
    packQty: 2,
    description: 'Leitura de posicionamento, contagem e sincronismo de ciclo.',
  },
  {
    id: 'fuse',
    name: 'Kit fusíveis e relés industriais',
    shortName: 'Fusível/Relé',
    unitCost: 60,
    packQty: 4,
    description: 'Proteção elétrica de painéis e comandos de acionamento.',
  },
  {
    id: 'gear',
    name: 'Engrenagem temperada de redução',
    shortName: 'Engrenagem',
    unitCost: 220,
    packQty: 1,
    description: 'Conjunto redutor e acoplamento mecânico de torque.',
  },
  {
    id: 'hose',
    name: 'Mangueira e vedação pneumática',
    shortName: 'Mangueira',
    unitCost: 110,
    packQty: 2,
    description: 'Linha de ar comprimido, vedações e retorno de atuadores.',
  },
  {
    id: 'lubricant',
    name: 'Óleo hidráulico e graxa técnica',
    shortName: 'Lubrificante',
    unitCost: 75,
    packQty: 3,
    description: 'Lubrificação de guias, mancais e reservatório hidráulico.',
  },
  {
    id: 'servo_kit',
    name: 'Kit de calibragem Servo P-200 / Semi',
    shortName: 'Kit Servo',
    unitCost: 340,
    packQty: 1,
    description: 'Válvula proporcional e encoder específico para máquinas Nível 2.',
  },
  {
    id: 'cnc_pneumatic_kit',
    name: 'Módulo eletropneumático CNC/Robô',
    shortName: 'Kit CNC/Robô',
    unitCost: 520,
    packQty: 1,
    description: 'Conjunto dedicado para prensas CNC, células robóticas e cabines automáticas.',
  },
  {
    id: 'seal_pro_kit',
    name: 'Conjunto mordente High-Speed E-300',
    shortName: 'Kit Selagem Pro',
    unitCost: 390,
    packQty: 1,
    description: 'Resistência, rolamento e patim para empacotadoras avançadas.',
  },
];

export const SPECIAL_TOOLS_CATALOG: SpecialToolDefinition[] = [
  {
    id: 'torque_wrench',
    name: 'Torquímetro digital calibrado',
    cost: 680,
    description: 'Aperto de precisão em guias, mancais e cabeçotes estruturais.',
  },
  {
    id: 'vibration_analyzer',
    name: 'Analisador de vibração portátil',
    cost: 960,
    description: 'Diagnóstico preciso de rolamentos, eixos e desbalanceamento.',
  },
  {
    id: 'cnc_diagnostic_scanner',
    name: 'Scanner de diagnóstico CNC / PLC',
    cost: 1450,
    description: 'Obrigatório para falhas eletrônicas e calibração de modelos Nível 2/3 e robôs.',
  },
  {
    id: 'thermal_camera',
    name: 'Câmera termográfica industrial',
    cost: 1180,
    description: 'Identifica pontos de atrito, aquecimento elétrico e falhas em cabines de pintura.',
  },
];

export function createInitialSpareParts(): Record<SparePartId, number> {
  return {
    belt: 2,
    bearing: 2,
    sensor: 1,
    fuse: 3,
    gear: 1,
    hose: 2,
    lubricant: 3,
    servo_kit: 0,
    cnc_pneumatic_kit: 0,
    seal_pro_kit: 0,
  };
}

export function getSparePartDefinition(partId: SparePartId): SparePartDefinition {
  return SPARE_PARTS_CATALOG.find((p) => p.id === partId) ?? SPARE_PARTS_CATALOG[0];
}

export function getSpecialToolDefinition(toolId: SpecialToolId): SpecialToolDefinition {
  return SPECIAL_TOOLS_CATALOG.find((t) => t.id === toolId) ?? SPECIAL_TOOLS_CATALOG[0];
}

export function getFaultDisplayName(fault: MaintenanceFaultCategory | undefined): string {
  switch (fault) {
    case 'press_misalignment':
      return 'Desalinhamento da guia e calço da prensa';
    case 'assembly_air_leak':
      return 'Vazamento na vedação pneumática da pinça';
    case 'packaging_bearing':
      return 'Desgaste do rolamento do eixo de selagem';
    case 'bearing_knock':
      return 'Folga / batida metálica em mancal';
    case 'pressure_surge':
      return 'Instabilidade de pressão hidráulica/pneumática';
    case 'sensor_drift':
      return 'Descalibração ou falha de sensor óptico';
    case 'belt_slip':
      return 'Patinação ou desgaste da correia de transmissão';
    case 'electrical_fuse':
      return 'Sobrecarga elétrica / relé queimado';
    case 'preventive_wear':
      return 'Desgaste geral / revisão preventiva programada';
    case 'false_alarm':
      return 'Alarme falso — equipamento sem defeito real';
    default:
      return 'Em análise técnica';
  }
}

export function getFalseAlarmReasonLabel(reason: FalseAlarmReason | undefined): string {
  switch (reason) {
    case 'normal_noise':
      return 'Ruído normal de ciclo interpretado como falha';
    case 'worker_exaggeration':
      return 'Exagero do operador no relato inicial';
    case 'sensor_glitch':
      return 'Disparo espúrio momentâneo de leitura';
    case 'transient_load':
      return 'Oscilação passageira de carga sem avaria';
    case 'worker_excuse':
      return 'Chamado aberto para interromper o ritmo do posto';
    default:
      return 'Nenhuma falha confirmada na inspeção';
  }
}

export function getCallSourceLabel(source: MaintenanceCallSource): string {
  switch (source) {
    case 'operator':
      return 'Operador';
    case 'supervisor':
      return 'Supervisor';
    case 'preventive':
      return 'Preventiva';
    case 'mechanic_round':
      return 'Ronda do mecânico';
    case 'player':
      return 'Gerência';
  }
}

export function getMaintenanceStageLabel(stage: MaintenanceTicket['stage']): string {
  switch (stage) {
    case 'queued':
      return 'Na fila de atendimento';
    case 'dispatching':
      return 'Em deslocamento até a máquina';
    case 'inspecting':
      return 'Inspecionando equipamento';
    case 'fetching_parts':
      return 'Buscando peças e ferramentas';
    case 'awaiting_parts':
      return 'Aguardando peça em falta';
    case 'awaiting_qualification':
      return 'Aguardando ferramenta/habilitação';
    case 'repairing':
      return 'Executando reparo técnico';
    case 'testing':
      return 'Testando máquina após intervenção';
    case 'released':
      return 'Equipamento liberado';
    case 'aborted_false_alarm':
      return 'Encerrado (alarme falso)';
    case 'outsourced_pending':
      return 'Atendimento terceirizado em curso';
  }
}

export function getMaintenanceTargetCoords(
  ticket: Pick<MaintenanceTicket, 'targetKind' | 'machineId' | 'auxMachineId'>,
  auxMachines: InstalledAuxMachine[]
): { x: number; y: number } {
  if (ticket.targetKind === 'aux' && ticket.auxMachineId) {
    const unit = auxMachines.find((m) => m.id === ticket.auxMachineId);
    if (unit) {
      const coords = getMachineWorldRect(
        unit.wingIndex,
        unit.gridX,
        unit.gridY,
        unit.footprintW,
        unit.footprintH
      );
      // Baia principal: a linha de trás é atendida pelo corredor norte, as demais pelo sul
      if (unit.wingIndex === 0 && unit.gridY === 0 && unit.footprintH === 1) {
        return { x: coords.x + coords.w * 0.5, y: coords.y - 0.12 };
      }
      return { x: coords.x + coords.w * 0.5, y: coords.y + coords.d + 0.12 };
    }
  }
  switch (ticket.machineId) {
    case 'press':
      return { x: 3.55, y: 4.35 };
    case 'assembly':
      return { x: 8.62, y: 3.35 };
    case 'packaging':
      return { x: 8.85, y: 8.45 };
    default:
      return { x: 5.15, y: 5.46 };
  }
}

export interface MechanicInternalProfile {
  archetype:
    | 'competent'
    | 'slow_veteran'
    | 'insecure_rookie'
    | 'distracted'
    | 'lazy'
    | 'muddled'
    | 'dishonest'
    | 'problem_solver';
  speedFactor: number;
  misdiagnosisChance: number;
  fakeWorkChance: number;
  roundDetectionSkill: number;
}

/**
 * Classificação estritamente interna para o motor da simulação.
 * NUNCA expor arquétipo, honestidade ou % na interface do usuário.
 */
export function computeMechanicProfile(emp: EmployeeState): MechanicInternalProfile {
  const { personality, experienceYears, reliability, condition, certifications } = emp;
  const cap = resolveEmployeeCapability(emp, {
    activity: 'maintenance',
    taskDifficulty: 0.55,
  });
  const profile = PERSONALITY_PROFILES[personality] ?? PERSONALITY_PROFILES.balanced;
  const hasSafetyCert = certifications.includes('Segurança e manutenção');
  // Combina competência central de manutenção (e compatibilidade com legado) com certificação e experiência
  const maintScore = Math.min(
    99,
    Math.max(cap.relevantCompetency, emp.skill) +
      (hasSafetyCert ? 8 : 0) +
      Math.min(8, experienceYears * 1.4)
  );
  const techAnalysis =
    emp.competencies
      ? Math.max(
          emp.competencies.technical_knowledge * 0.6 + emp.competencies.analysis * 0.4,
          emp.knowledge
        )
      : emp.knowledge;
  const fatiguePenalty = Math.max(0, (condition.sleep + condition.stress - 95) / 140);

  if (
    personality === 'liar' ||
    personality === 'manipulative' ||
    (personality === 'sycophant' && reliability < 55)
  ) {
    return {
      archetype: 'dishonest',
      speedFactor: Math.max(0.8, Math.min(1.05, cap.speedMultiplier * 0.96)),
      misdiagnosisChance: Math.max(0.08, (64 - techAnalysis) / 175),
      fakeWorkChance: Math.min(0.88, 0.55 + profile.dishonestyRisk * 0.25 + (100 - reliability) / 280),
      roundDetectionSkill: 0.25,
    };
  }

  if (personality === 'slacker') {
    return {
      archetype: 'lazy',
      speedFactor: Math.max(0.65, Math.min(0.88, cap.speedMultiplier * 0.82)),
      misdiagnosisChance: Math.max(0.1, (68 - techAnalysis) / 155),
      fakeWorkChance: Math.min(0.82, 0.48 + (100 - condition.motivation) / 220),
      roundDetectionSkill: 0.28,
    };
  }

  if (personality === 'distracted' || personality === 'gossip') {
    return {
      archetype: 'distracted',
      speedFactor: Math.max(0.72, Math.min(0.96, cap.speedMultiplier * 0.9)),
      misdiagnosisChance: Math.min(
        0.45,
        Math.max(0.14, (74 - techAnalysis) / 130 + fatiguePenalty * 0.2)
      ),
      fakeWorkChance: 0.1,
      roundDetectionSkill: 0.42,
    };
  }

  if (personality === 'insecure' || (maintScore < 50 && experienceYears < 2.2)) {
    return {
      archetype: maintScore < 50 ? 'insecure_rookie' : 'muddled',
      speedFactor: Math.max(0.68, Math.min(0.95, cap.speedMultiplier * 0.88)),
      misdiagnosisChance: Math.min(
        0.55,
        Math.max(0.18, (76 - maintScore) / 115 + fatiguePenalty * 0.22)
      ),
      fakeWorkChance: 0, // Inseguro/iniciante NÃO finge por malícia; tenta de verdade e erra
      roundDetectionSkill: 0.48,
    };
  }

  if (personality === 'calm' && experienceYears >= 4.5) {
    return {
      archetype: 'slow_veteran',
      speedFactor: Math.max(0.76, Math.min(0.96, cap.speedMultiplier * 0.9)),
      misdiagnosisChance: Math.max(0.03, (54 - techAnalysis) / 260),
      fakeWorkChance: 0,
      roundDetectionSkill: Math.min(0.9, 0.7 + techAnalysis / 450),
    };
  }

  if (personality === 'ambitious' || personality === 'competitive' || personality === 'proactive') {
    return {
      archetype: 'problem_solver',
      speedFactor: Math.max(0.98, Math.min(1.3, cap.speedMultiplier * 1.1)),
      misdiagnosisChance: Math.max(0.04, (64 - techAnalysis) / 190 + fatiguePenalty * 0.15),
      fakeWorkChance: 0,
      roundDetectionSkill: Math.min(0.92, 0.65 + maintScore / 340),
    };
  }

  if (profile.tier === 'rare_positive') {
    return {
      archetype: 'competent',
      speedFactor: Math.max(0.9, Math.min(1.3, cap.speedMultiplier * 1.04)),
      misdiagnosisChance: Math.max(0.02, (58 - maintScore) / 240 + fatiguePenalty * 0.12),
      fakeWorkChance: 0,
      roundDetectionSkill: Math.min(0.95, 0.72 + maintScore / 400),
    };
  }

  return {
    archetype: maintScore >= 65 ? 'competent' : 'muddled',
    speedFactor: Math.max(0.74, Math.min(1.22, cap.speedMultiplier)),
    misdiagnosisChance: Math.max(0.06, (68 - maintScore) / 160 + fatiguePenalty * 0.18),
    fakeWorkChance: 0,
    roundDetectionSkill: Math.min(0.86, 0.45 + maintScore / 200),
  };
}

export interface FaultRequirementSpec {
  parts: Array<{ partId: SparePartId; qty: number }>;
  requiredToolId?: SpecialToolId;
  requiredCertification?: string;
  workaroundAvailable: boolean;
  repairSteps: string[];
  baseRepairDurationMin: number;
}

export function resolveFaultRequirements(params: {
  fault: MaintenanceFaultCategory;
  targetKind: 'main' | 'aux';
  modelId?: MachineModelId;
  modelTier?: 1 | 2 | 3;
  auxType?: AuxMachineType;
}): FaultRequirementSpec {
  const { fault, targetKind, modelTier = 1, auxType } = params;
  const isPaintAux = auxType === 'aux_paint_booth' || auxType === 'aux_paint_auto';
  const isAdvanced = modelTier >= 2 || auxType === 'aux_compact_line' || auxType === 'aux_paint_auto';

  let parts: Array<{ partId: SparePartId; qty: number }> = [{ partId: 'lubricant', qty: 1 }];
  let requiredToolId: SpecialToolId | undefined;
  let requiredCertification: string | undefined;
  let workaroundAvailable = true;
  let repairSteps: string[] = [
    'Abrindo proteções e isolando energia',
    'Desmontando conjunto mecânico',
    'Substituindo componente danificado',
    'Lubrificando e calibrando folgas',
  ];
  let baseRepairDurationMin = 11;

  switch (fault) {
    case 'press_misalignment':
      parts = [
        { partId: 'bearing', qty: 1 },
        { partId: 'lubricant', qty: 1 },
      ];
      if (modelTier === 2) parts.push({ partId: 'servo_kit', qty: 1 });
      if (modelTier === 3) {
        parts.push({ partId: 'cnc_pneumatic_kit', qty: 1 });
        requiredToolId = 'cnc_diagnostic_scanner';
        requiredCertification = 'Segurança e manutenção';
      }
      repairSteps = [
        'Abrindo carenagem e calços da guia esquerda',
        'Removendo calço provisório e limpando coluna B',
        'Instalando rolamento e lubrificando guias',
        'Alinhando curso do cabeçote e apertando fixações',
      ];
      baseRepairDurationMin = 15;
      break;

    case 'assembly_air_leak':
      parts = [{ partId: 'hose', qty: 1 }];
      if (modelTier >= 2) {
        parts.push({ partId: 'sensor', qty: 1 });
      }
      if (modelTier === 3) {
        requiredToolId = 'cnc_diagnostic_scanner';
      }
      repairSteps = [
        'Despressurizando linha pneumática da M-02',
        'Desmontando vedação e mangueira da pinça',
        'Substituindo vedações e ajustando regulador',
        'Apertando conexões e conferindo retorno',
      ];
      baseRepairDurationMin = 12;
      break;

    case 'packaging_bearing':
      parts = [
        { partId: 'bearing', qty: 1 },
        { partId: 'lubricant', qty: 1 },
      ];
      if (modelTier === 3) {
        parts.push({ partId: 'seal_pro_kit', qty: 1 });
        requiredToolId = 'vibration_analyzer';
      }
      repairSteps = [
        'Isolando cabeçote térmico de selagem',
        'Sacando rolamento desgastado do eixo',
        'Montando rolamento novo e engraxando mancal',
        'Regulando pressão do rolo de fita',
      ];
      baseRepairDurationMin = 13;
      break;

    case 'bearing_knock':
      parts = [
        { partId: 'bearing', qty: 1 },
        { partId: 'lubricant', qty: 1 },
      ];
      if (isAdvanced) requiredToolId = 'vibration_analyzer';
      repairSteps = [
        'Bloqueando transmissão principal',
        'Retirando tampa do mancal com folga',
        'Substituindo rolamento e aplicando graxa técnica',
        'Ajustando folga axial e fechando proteção',
      ];
      baseRepairDurationMin = 11;
      break;

    case 'pressure_surge':
      parts = [
        { partId: 'hose', qty: 1 },
        { partId: 'lubricant', qty: 1 },
      ];
      if (modelTier === 2) parts.push({ partId: 'servo_kit', qty: 1 });
      if (isPaintAux) {
        requiredToolId = 'thermal_camera';
        requiredCertification = 'Pintura industrial';
      }
      repairSteps = [
        'Aliviando pressão do circuito',
        'Inspecionando válvula de alívio e mangueiras',
        'Trocando mangueira e completando fluido',
        'Estabilizando curva de pressão nominal',
      ];
      baseRepairDurationMin = 12;
      break;

    case 'sensor_drift':
      parts = [{ partId: 'sensor', qty: 1 }];
      if (isAdvanced) {
        requiredToolId = 'cnc_diagnostic_scanner';
        requiredCertification = 'Segurança e manutenção';
      }
      workaroundAvailable = false;
      repairSteps = [
        'Abrindo caixa de passagem do sensor',
        'Removendo unidade óptica com leitura instável',
        'Instalando sensor novo e alinhando feixe',
        'Recalibrando ponto de disparo no controlador',
      ];
      baseRepairDurationMin = 10;
      break;

    case 'belt_slip':
      parts = [{ partId: 'belt', qty: 1 }];
      repairSteps = [
        'Retirando grade protetora da polia',
        'Afrouxando esticador e removendo correia gasta',
        'Instalando correia nova e tensionando',
        'Conferindo alinhamento das polias',
      ];
      baseRepairDurationMin = 9;
      break;

    case 'electrical_fuse':
      parts = [{ partId: 'fuse', qty: 1 }];
      workaroundAvailable = false;
      if (isAdvanced) requiredToolId = 'cnc_diagnostic_scanner';
      repairSteps = [
        'Desligando chave geral e aplicando bloqueio',
        'Medindo curto no painel de comando',
        'Substituindo fusível/relé queimado',
        'Fechando painel e rearmando proteção',
      ];
      baseRepairDurationMin = 8;
      break;

    case 'preventive_wear':
      parts = [{ partId: 'lubricant', qty: 1 }];
      if (targetKind === 'aux' && isPaintAux) {
        requiredToolId = 'thermal_camera';
      }
      repairSteps = [
        'Limpando guias e pontos de atrito',
        'Lubrificando mancais e correntes',
        'Reapertando parafusos e sensores',
      ];
      baseRepairDurationMin = 8;
      break;

    case 'false_alarm':
      parts = [];
      workaroundAvailable = false;
      repairSteps = [];
      baseRepairDurationMin = 0;
      break;
  }

  return {
    parts,
    requiredToolId,
    requiredCertification,
    workaroundAvailable,
    repairSteps,
    baseRepairDurationMin,
  };
}

export function pickWrongDiagnosisFault(
  trueFault: MaintenanceFaultCategory,
  seed: number
): MaintenanceFaultCategory {
  const candidates: MaintenanceFaultCategory[] = [
    'belt_slip',
    'sensor_drift',
    'electrical_fuse',
    'pressure_surge',
    'bearing_knock',
  ].filter((f) => f !== trueFault) as MaintenanceFaultCategory[];
  return candidates[Math.abs(seed) % candidates.length];
}

export function evaluateCallFalseAlarm(params: {
  source: MaintenanceCallSource;
  callerEmployee?: EmployeeState | null;
  hasRealIssue: boolean;
  seed: number;
}): { isFalseAlarm: boolean; reason?: FalseAlarmReason } {
  const { source, callerEmployee, hasRealIssue, seed } = params;
  if (hasRealIssue) {
    return { isFalseAlarm: false };
  }
  if (source === 'player') {
    // Chamado manual da gerência sem defeito presente pode revelar falso positivo se a máquina estiver sã
    return { isFalseAlarm: true, reason: 'normal_noise' };
  }
  const pers = callerEmployee?.personality;
  if (pers === 'liar' || pers === 'slacker') {
    return { isFalseAlarm: true, reason: 'worker_excuse' };
  }
  if (pers === 'explosive' || pers === 'grumpy') {
    return { isFalseAlarm: true, reason: 'worker_exaggeration' };
  }
  if (source === 'preventive') {
    return { isFalseAlarm: false };
  }
  const reasons: FalseAlarmReason[] = ['normal_noise', 'sensor_glitch', 'transient_load', 'worker_exaggeration'];
  return { isFalseAlarm: true, reason: reasons[Math.abs(seed) % reasons.length] };
}

export function recordCallerCredibility(
  map: Record<string, CallerCredibilityRecord>,
  callerKey: string,
  callerName: string,
  confirmed: boolean,
  absNowMin: number
): void {
  const existing = map[callerKey];
  if (existing) {
    existing.totalCalls += 1;
    if (confirmed) existing.confirmedCalls += 1;
    else existing.falseAlarms += 1;
    existing.lastCallAtMin = absNowMin;
    existing.lastOutcome = confirmed ? 'confirmed' : 'false_alarm';
    existing.callerName = callerName;
  } else {
    map[callerKey] = {
      callerKey,
      callerName,
      totalCalls: 1,
      confirmedCalls: confirmed ? 1 : 0,
      falseAlarms: confirmed ? 0 : 1,
      lastCallAtMin: absNowMin,
      lastOutcome: confirmed ? 'confirmed' : 'false_alarm',
    };
  }
}

export function priorityWeight(priority: MaintenancePriority): number {
  switch (priority) {
    case 'emergency':
      return 3;
    case 'corrective':
      return 2;
    case 'preventive':
      return 1;
  }
}

export function sortTicketsByPriority(tickets: MaintenanceTicket[]): MaintenanceTicket[] {
  return [...tickets].sort((a, b) => {
    const pDiff = priorityWeight(b.priority) - priorityWeight(a.priority);
    if (pDiff !== 0) return pDiff;
    if (a.isMachineStopped !== b.isMachineStopped) return a.isMachineStopped ? -1 : 1;
    if (a.isRework !== b.isRework) return a.isRework ? -1 : 1;
    return a.createdAtMin - b.createdAtMin;
  });
}

export function hasRequiredParts(
  stock: Record<SparePartId, number>,
  reqs: Array<{ partId: SparePartId; qty: number }>
): { ok: boolean; missing: SparePartId[] } {
  const missing: SparePartId[] = [];
  for (const r of reqs) {
    if ((stock[r.partId] ?? 0) < r.qty) {
      missing.push(r.partId);
    }
  }
  return { ok: missing.length === 0, missing };
}

export function consumePartsFromStock(
  stock: Record<SparePartId, number>,
  reqs: Array<{ partId: SparePartId; qty: number }>
): Array<{ partId: SparePartId; qty: number }> {
  const consumed: Array<{ partId: SparePartId; qty: number }> = [];
  for (const r of reqs) {
    const avail = stock[r.partId] ?? 0;
    const take = Math.min(avail, r.qty);
    if (take > 0) {
      stock[r.partId] = avail - take;
      consumed.push({ partId: r.partId, qty: take });
    }
  }
  return consumed;
}

export function isMechanicCapableForTicket(
  mechanic: EmployeeState,
  ticket: MaintenanceTicket,
  ownedTools: SpecialToolId[]
): { ok: boolean; reason?: string } {
  if (ticket.requiredToolId && !ownedTools.includes(ticket.requiredToolId)) {
    const tool = getSpecialToolDefinition(ticket.requiredToolId);
    return { ok: false, reason: `Requer ferramenta: ${tool.name}` };
  }
  if (ticket.requiredCertification && !mechanic.certifications.includes(ticket.requiredCertification)) {
    return { ok: false, reason: `Requer curso: ${ticket.requiredCertification}` };
  }
  return { ok: true };
}

export function detectMachineRealFault(
  machine: MachineState,
  incidentMisalignment: number,
  assemblyLeak: number,
  packagingBearingWear: number
): MaintenanceFaultCategory | null {
  if (machine.spontaneousFault) {
    return machine.spontaneousFault.kind;
  }
  if (machine.id === 'press' && incidentMisalignment >= 14) {
    return 'press_misalignment';
  }
  if (machine.id === 'assembly' && assemblyLeak >= 18) {
    return 'assembly_air_leak';
  }
  if (machine.id === 'packaging' && packagingBearingWear >= 20) {
    return 'packaging_bearing';
  }
  if (machine.wear >= 36) {
    return 'preventive_wear';
  }
  return null;
}

export function detectAuxMachineRealFault(aux: InstalledAuxMachine): MaintenanceFaultCategory | null {
  if (aux.faultKind) return aux.faultKind;
  if (aux.wear >= 35) return 'preventive_wear';
  return null;
}

export function formatCallerCredibilityNote(rec: CallerCredibilityRecord | undefined): string | null {
  if (!rec || rec.totalCalls === 0) return null;
  if (rec.falseAlarms === 0) {
    return `${rec.confirmedCalls}/${rec.totalCalls} chamado(s) com defeito confirmado`;
  }
  return `${rec.confirmedCalls}/${rec.totalCalls} confirmado(s) · ${rec.falseAlarms} alarme(s) falso(s)`;
}
