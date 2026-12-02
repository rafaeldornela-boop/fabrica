import {
  AuxMachineType,
  CommissioningAffects,
  CommissioningItemState,
  EquipmentTechId,
  MachineId,
  MachineModelId,
  MachineUpgradeCategory,
  MachineUpgradeId,
  ProductId,
  ProductResearchId,
  ResearchProjectId,
} from './types';

export interface MachineModelDefinition {
  id: MachineModelId;
  machineId: MachineId;
  tier: 1 | 2 | 3;
  code: string;
  name: string;
  shortName: string;
  description: string;
  cost: number;
  installMinutes: number;
  expansionRequired: number;
  requiresResearch?: EquipmentTechId;
  speedMultiplier: number; // >1 means faster cycles
  qualityBonus: number; // 0..0.5 defect rate reduction
  wearMultiplier: number; // <1 means slower wear
  powerCostPerShift: number;
  maintenanceCost: number;
  tapeCapacityBonus?: number;
}

export const MACHINE_MODEL_CATALOG: MachineModelDefinition[] = [
  // Prensagem (P-01)
  {
    id: 'press_std',
    machineId: 'press',
    tier: 1,
    code: 'P-01',
    name: 'Prensa Excêntrica P-01',
    shortName: 'P-01 Padrão',
    description: 'Prensa excêntrica de acionamento mecânico convencional e coluna simples.',
    cost: 0,
    installMinutes: 0,
    expansionRequired: 0,
    speedMultiplier: 1.0,
    qualityBonus: 0,
    wearMultiplier: 1.0,
    powerCostPerShift: 0,
    maintenanceCost: 0,
  },
  {
    id: 'press_servo',
    machineId: 'press',
    tier: 2,
    code: 'P-200',
    name: 'Prensa Servo-Hidráulica P-200',
    shortName: 'P-200 Servo',
    description: 'Prensa servo-hidráulica com acionamento por servomotor e painel digital de curso.',
    cost: 6400,
    installMinutes: 28,
    expansionRequired: 0,
    speedMultiplier: 1.32,
    qualityBonus: 0.28,
    wearMultiplier: 0.72,
    powerCostPerShift: 135,
    maintenanceCost: 240,
  },
  {
    id: 'press_cnc',
    machineId: 'press',
    tier: 3,
    code: 'P-400',
    name: 'Prensa CNC Alta Capacidade P-400',
    shortName: 'P-400 CNC',
    description: 'Prensa CNC de porte industrial com comando numérico integrado e mesa ampla.',
    cost: 11800,
    installMinutes: 42,
    expansionRequired: 1,
    requiresResearch: 'tech_robotic_finishing',
    speedMultiplier: 1.58,
    qualityBonus: 0.46,
    wearMultiplier: 0.55,
    powerCostPerShift: 250,
    maintenanceCost: 380,
  },

  // Montagem (M-02)
  {
    id: 'assembly_std',
    machineId: 'assembly',
    tier: 1,
    code: 'M-02',
    name: 'Bancada Pneumática M-02',
    shortName: 'M-02 Padrão',
    description: 'Estação pneumática semiautomática de bancada com pinça dupla.',
    cost: 0,
    installMinutes: 0,
    expansionRequired: 0,
    speedMultiplier: 1.0,
    qualityBonus: 0,
    wearMultiplier: 1.0,
    powerCostPerShift: 0,
    maintenanceCost: 0,
  },
  {
    id: 'assembly_semi',
    machineId: 'assembly',
    tier: 2,
    code: 'M-200',
    name: 'Estação Servo-Assistida M-200',
    shortName: 'M-200 Servo',
    description: 'Pórtico de montagem assistido por servomotor com controle eletrônico de torque.',
    cost: 5900,
    installMinutes: 26,
    expansionRequired: 0,
    speedMultiplier: 1.28,
    qualityBonus: 0.28,
    wearMultiplier: 0.74,
    powerCostPerShift: 120,
    maintenanceCost: 220,
  },
  {
    id: 'assembly_robot',
    machineId: 'assembly',
    tier: 3,
    code: 'M-400',
    name: 'Célula Robotizada M-400',
    shortName: 'M-400 Robô',
    description: 'Célula com braço robótico articulado multiposição e leitura óptica de encaixe.',
    cost: 11200,
    installMinutes: 40,
    expansionRequired: 1,
    requiresResearch: 'tech_robotic_finishing',
    speedMultiplier: 1.54,
    qualityBonus: 0.48,
    wearMultiplier: 0.56,
    powerCostPerShift: 240,
    maintenanceCost: 360,
  },

  // Embalagem (E-03)
  {
    id: 'packaging_std',
    machineId: 'packaging',
    tier: 1,
    code: 'E-03',
    name: 'Empacotadora E-03',
    shortName: 'E-03 Padrão',
    description: 'Seladora semiautomática de caixas com suporte padrão de fita adesiva.',
    cost: 0,
    installMinutes: 0,
    expansionRequired: 0,
    speedMultiplier: 1.0,
    qualityBonus: 0,
    wearMultiplier: 1.0,
    powerCostPerShift: 0,
    maintenanceCost: 0,
    tapeCapacityBonus: 0,
  },
  {
    id: 'packaging_auto',
    machineId: 'packaging',
    tier: 2,
    code: 'E-200',
    name: 'Empacotadora Automática E-200',
    shortName: 'E-200 Auto',
    description: 'Empacotadora automática com dobrador mecânico de abas e cabeçote motorizado.',
    cost: 5200,
    installMinutes: 24,
    expansionRequired: 0,
    speedMultiplier: 1.32,
    qualityBonus: 0.30,
    wearMultiplier: 0.68,
    powerCostPerShift: 105,
    maintenanceCost: 200,
    tapeCapacityBonus: 28,
  },
  {
    id: 'packaging_highspeed',
    machineId: 'packaging',
    tier: 3,
    code: 'E-400',
    name: 'Linha Contínua de Selagem E-400',
    shortName: 'E-400 Pro',
    description: 'Linha contínua de selagem com túnel inox, leitor de passagem e bobina dupla.',
    cost: 9800,
    installMinutes: 36,
    expansionRequired: 1,
    requiresResearch: 'tech_robotic_finishing',
    speedMultiplier: 1.6,
    qualityBonus: 0.48,
    wearMultiplier: 0.52,
    powerCostPerShift: 205,
    maintenanceCost: 340,
    tapeCapacityBonus: 55,
  },
];

export function getMachineModel(modelId: MachineModelId): MachineModelDefinition {
  return (
    MACHINE_MODEL_CATALOG.find((m) => m.id === modelId) ?? MACHINE_MODEL_CATALOG[0]
  );
}

export function getModelsForMachine(machineId: MachineId): MachineModelDefinition[] {
  return MACHINE_MODEL_CATALOG.filter((m) => m.machineId === machineId);
}

export interface AuxMachineDefinition {
  type: AuxMachineType;
  codePrefix: string;
  name: string;
  shortName: string;
  description: string;
  cost: number;
  installMinutes: number;
  expansionRequired: number;
  requiresProductionHall: boolean;
  requiresResearch?: EquipmentTechId;
  requiresCertification?: string;
  footprintW: number;
  footprintH: number;
  footprintLabel: string;
  cycleDurationMin: number;
  qualityRate: number; // 0..1 base good unit probability
  wearPerCycle: number;
  powerCostPerShift: number;
  maintenanceCost: number;
  maintenanceMinutes: number;
  paintFinishValueBonus?: number;
}

export const AUX_MACHINE_CATALOG: AuxMachineDefinition[] = [
  {
    type: 'aux_cnc_cell',
    codePrefix: 'CNC',
    name: 'Célula CNC Modular',
    shortName: 'Célula CNC',
    description:
      'Equipamento compacto (1×1) para galpões produtivos. Consome matéria-prima e entrega peças prontas.',
    cost: 7600,
    installMinutes: 30,
    expansionRequired: 1,
    requiresProductionHall: true,
    footprintW: 1,
    footprintH: 1,
    footprintLabel: '1×1',
    cycleDurationMin: 4.8,
    qualityRate: 0.96,
    wearPerCycle: 0.11,
    powerCostPerShift: 195,
    maintenanceCost: 310,
    maintenanceMinutes: 20,
  },
  {
    type: 'aux_assembly_cell',
    codePrefix: 'MNT',
    name: 'Estação de Montagem Automática',
    shortName: 'Estação Auto',
    description:
      'Bancada dupla (2×1) com mini-esteira integrada para montagem em galpões modulares.',
    cost: 10400,
    installMinutes: 38,
    expansionRequired: 1,
    requiresProductionHall: true,
    footprintW: 2,
    footprintH: 1,
    footprintLabel: '2×1',
    cycleDurationMin: 3.6,
    qualityRate: 0.975,
    wearPerCycle: 0.095,
    powerCostPerShift: 260,
    maintenanceCost: 390,
    maintenanceMinutes: 22,
  },
  {
    type: 'aux_compact_line',
    codePrefix: 'ROB',
    name: 'Linha Modular Robotizada',
    shortName: 'Linha Robô',
    description:
      'Célula industrial de grande porte (2×2) com braço articulado dedicado no galpão.',
    cost: 13800,
    installMinutes: 46,
    expansionRequired: 1,
    requiresProductionHall: true,
    footprintW: 2,
    footprintH: 2,
    footprintLabel: '2×2',
    cycleDurationMin: 2.6,
    qualityRate: 0.988,
    wearPerCycle: 0.08,
    powerCostPerShift: 340,
    maintenanceCost: 480,
    maintenanceMinutes: 26,
  },
  {
    type: 'aux_paint_booth',
    codePrefix: 'PNT',
    name: 'Cabine de Pintura Eletrostática',
    shortName: 'Pintura Eletrost.',
    description:
      'Cabine pressurizada (2×1) desenvolvida em P&D. Aplica pintura técnica e agrega valor direto às peças.',
    cost: 9200,
    installMinutes: 34,
    expansionRequired: 1,
    requiresProductionHall: true,
    requiresResearch: 'tech_electrostatic_painting',
    footprintW: 2,
    footprintH: 1,
    footprintLabel: '2×1',
    cycleDurationMin: 4.1,
    qualityRate: 0.97,
    wearPerCycle: 0.075,
    powerCostPerShift: 230,
    maintenanceCost: 340,
    maintenanceMinutes: 22,
    paintFinishValueBonus: 18,
  },
  {
    type: 'aux_paint_auto',
    codePrefix: 'PTR',
    name: 'Cabine Robotizada de Pintura',
    shortName: 'Pintura Robô',
    description:
      'Sistema automatizado (2×2) com bicos pulverizadores e estufa rápida. Requer P&D avançado e equipe certificada em pintura.',
    cost: 15200,
    installMinutes: 48,
    expansionRequired: 1,
    requiresProductionHall: true,
    requiresResearch: 'tech_robotic_finishing',
    requiresCertification: 'Pintura industrial',
    footprintW: 2,
    footprintH: 2,
    footprintLabel: '2×2',
    cycleDurationMin: 2.9,
    qualityRate: 0.99,
    wearPerCycle: 0.07,
    powerCostPerShift: 360,
    maintenanceCost: 490,
    maintenanceMinutes: 28,
    paintFinishValueBonus: 32,
  },
];

export function getAuxMachineDefinition(type: AuxMachineType): AuxMachineDefinition {
  return AUX_MACHINE_CATALOG.find((a) => a.type === type) ?? AUX_MACHINE_CATALOG[0];
}

export interface EquipmentTechDefinition {
  id: EquipmentTechId;
  name: string;
  shortName: string;
  description: string;
  cost: number;
  pointsRequired: number;
  requiresFacility: 'research_office' | 'rd_lab';
  prerequisiteTech?: EquipmentTechId;
  unlocksSummary: string;
}

export const EQUIPMENT_TECH_PROJECTS: EquipmentTechDefinition[] = [
  {
    id: 'tech_electrostatic_painting',
    name: 'Pintura Eletrostática Industrial',
    shortName: 'Pintura Eletrost.',
    description:
      'Desenvolve processo de pintura a pó e cura térmica para acabamento de peças nos galpões modulares.',
    cost: 3200,
    pointsRequired: 48,
    requiresFacility: 'research_office',
    unlocksSummary: 'Libera Cabine de Pintura Eletrostática (+R$ 18/peça)',
  },
  {
    id: 'tech_robotic_finishing',
    name: 'Automação de Pintura e Linha Pro',
    shortName: 'Automação & Pintura',
    description:
      'Integra braços de pulverização e controle CNC de 3ª geração para toda a linha industrial.',
    cost: 5400,
    pointsRequired: 72,
    requiresFacility: 'rd_lab',
    prerequisiteTech: 'tech_electrostatic_painting',
    unlocksSummary: 'Libera Pintura Robotizada (2×2) e máquinas Nv.3 (P-400/M-400/E-400)',
  },
];

export function getEquipmentTechDefinition(id: EquipmentTechId): EquipmentTechDefinition {
  return EQUIPMENT_TECH_PROJECTS.find((p) => p.id === id) ?? EQUIPMENT_TECH_PROJECTS[0];
}

export interface ProductResearchDefinition {
  id: ProductResearchId;
  productId: ProductId;
  name: string;
  shortName: string;
  description: string;
  cost: number;
  pointsRequired: number;
  requiresFacility: 'research_office' | 'rd_lab';
  commercialHighlight: string;
}

export const PRODUCT_RESEARCH_PROJECTS: ProductResearchDefinition[] = [
  {
    id: 'prod_automotive_module',
    productId: 'automotive_module',
    name: 'Módulo Automotivo',
    shortName: 'Mód. Automotivo',
    description:
      'Desenvolve conjunto estrutural de alto valor para montadoras. Exige maior precisão e abre contratos premium.',
    cost: 2800,
    pointsRequired: 55,
    requiresFacility: 'research_office',
    commercialHighlight: 'R$ 238/un. · Abre pedidos da Montadora Aurora',
  },
  {
    id: 'prod_smart_enclosure',
    productId: 'smart_enclosure',
    name: 'Gabinete Industrial Inteligente',
    shortName: 'Gab. Inteligente',
    description:
      'Linha avançada com acabamento técnico e maior margem comercial para contratos industriais de grande porte.',
    cost: 4600,
    pointsRequired: 80,
    requiresFacility: 'rd_lab',
    commercialHighlight: 'R$ 315/un. · Abre contratos do Grupo Horizonte',
  },
];

export function getProductResearchDefinition(
  id: ProductResearchId
): ProductResearchDefinition {
  return (
    PRODUCT_RESEARCH_PROJECTS.find((p) => p.id === id) ?? PRODUCT_RESEARCH_PROJECTS[0]
  );
}

export interface OperationalResearchDefinition {
  id: ResearchProjectId;
  name: string;
  description: string;
  effectLabel: string;
}

export const OPERATIONAL_RESEARCH_PROJECTS: OperationalResearchDefinition[] = [
  {
    id: 'cycle_optimization',
    name: 'Otimização de ciclos',
    description: 'Levantamento de tempos, movimentos e sincronismo entre estações da linha.',
    effectLabel: 'Estudo de tempos',
  },
  {
    id: 'defect_prevention',
    name: 'Prevenção de defeitos',
    description: 'Revisão de gabaritos, tolerâncias e pontos de conferência de peças.',
    effectLabel: 'Padronização técnica',
  },
  {
    id: 'preventive_maintenance',
    name: 'Manutenção preventiva',
    description: 'Elaboração de plano periódico de lubrificação, reaperto e checagem.',
    effectLabel: 'Plano preventivo',
  },
  {
    id: 'material_efficiency',
    name: 'Eficiência de materiais',
    description: 'Reorganização do plano de corte e aproveitamento de chapas no setor.',
    effectLabel: 'Plano de corte',
  },
];

export interface CommissioningTemplateItem {
  id: string;
  name: string;
  required: boolean;
  weight: number;
  affects: CommissioningAffects;
  durationMin: number;
  initialDone?: boolean;
}

export const MACHINE_COMMISSIONING_TEMPLATES: Record<
  MachineModelId,
  CommissioningTemplateItem[]
> = {
  press_std: [
    {
      id: 'press_std_axis_lube',
      name: 'Lubrificação do Eixo Valente',
      required: true,
      weight: 3,
      affects: 'wear',
      durationMin: 6,
      initialDone: false,
    },
    {
      id: 'press_std_return_nut',
      name: 'Aperto da Porca de Retorno',
      required: true,
      weight: 2,
      affects: 'both',
      durationMin: 5,
      initialDone: false,
    },
    {
      id: 'press_std_guide_ze',
      name: 'Desempeno da Guia Zé Ruela',
      required: true,
      weight: 4,
      affects: 'quality',
      durationMin: 8,
      initialDone: true,
    },
    {
      id: 'press_std_gauge_baptism',
      name: 'Aferição do Manômetro Otimista',
      required: false,
      weight: 1,
      affects: 'wear',
      durationMin: 4,
      initialDone: true,
    },
  ],
  press_servo: [
    {
      id: 'press_servo_head_cal',
      name: 'Calibração do Cabeçote Nervoso',
      required: true,
      weight: 4,
      affects: 'quality',
      durationMin: 7,
    },
    {
      id: 'press_servo_stop_end',
      name: 'Regulagem do Batente Fim de Festa',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
    },
    {
      id: 'press_servo_axis_lube',
      name: 'Lubrificação do Eixo Valente',
      required: true,
      weight: 2,
      affects: 'wear',
      durationMin: 5,
    },
    {
      id: 'press_servo_guide_ze',
      name: 'Desempeno da Guia Zé Ruela',
      required: false,
      weight: 1,
      affects: 'quality',
      durationMin: 4,
    },
  ],
  press_cnc: [
    {
      id: 'press_cnc_head_cal',
      name: 'Calibração do Cabeçote Nervoso',
      required: true,
      weight: 4,
      affects: 'quality',
      durationMin: 8,
    },
    {
      id: 'press_cnc_stop_end',
      name: 'Regulagem do Batente Fim de Festa',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
    },
    {
      id: 'press_cnc_return_nut',
      name: 'Aperto da Porca de Retorno',
      required: true,
      weight: 3,
      affects: 'wear',
      durationMin: 5,
    },
    {
      id: 'press_cnc_zero_encoder',
      name: 'Zerar Encoder Que Jurava Estar Certo',
      required: false,
      weight: 2,
      affects: 'quality',
      durationMin: 4,
    },
  ],
  assembly_std: [
    {
      id: 'asm_std_belt_sync',
      name: 'Sincronismo da Correia que “Estava Boa”',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
      initialDone: false,
    },
    {
      id: 'asm_std_head_cal',
      name: 'Calibração do Cabeçote Nervoso',
      required: true,
      weight: 4,
      affects: 'quality',
      durationMin: 7,
      initialDone: false,
    },
    {
      id: 'asm_std_air_bleed',
      name: 'Sangria da Linha Pneumática Teimosa',
      required: true,
      weight: 2,
      affects: 'wear',
      durationMin: 5,
      initialDone: true,
    },
    {
      id: 'asm_std_clamp_friday',
      name: 'Reaperto da Pinça Que Folga na Sexta',
      required: false,
      weight: 1,
      affects: 'quality',
      durationMin: 4,
      initialDone: true,
    },
  ],
  assembly_semi: [
    {
      id: 'asm_semi_belt_sync',
      name: 'Sincronismo da Correia que “Estava Boa”',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
    },
    {
      id: 'asm_semi_head_cal',
      name: 'Calibração do Cabeçote Nervoso',
      required: true,
      weight: 4,
      affects: 'quality',
      durationMin: 7,
    },
    {
      id: 'asm_semi_return_nut',
      name: 'Aperto da Porca de Retorno',
      required: true,
      weight: 2,
      affects: 'wear',
      durationMin: 5,
    },
    {
      id: 'asm_semi_torque_check',
      name: 'Teste do Torquímetro Desconfiado',
      required: false,
      weight: 1,
      affects: 'quality',
      durationMin: 4,
    },
  ],
  assembly_robot: [
    {
      id: 'asm_robot_zero',
      name: 'Ensino de Ponto Zero do Braço Curioso',
      required: true,
      weight: 4,
      affects: 'quality',
      durationMin: 8,
    },
    {
      id: 'asm_robot_gantry',
      name: 'Desempeno da Guia Zé Ruela',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
    },
    {
      id: 'asm_robot_lube',
      name: 'Lubrificação do Eixo Valente',
      required: true,
      weight: 3,
      affects: 'wear',
      durationMin: 5,
    },
    {
      id: 'asm_robot_valve',
      name: 'Limpeza da Válvula Preguiçosa',
      required: false,
      weight: 2,
      affects: 'wear',
      durationMin: 4,
    },
  ],
  packaging_std: [
    {
      id: 'pack_std_roller_align',
      name: 'Alinhamento do Rolete Gambiarra',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
      initialDone: false,
    },
    {
      id: 'pack_std_stop_end',
      name: 'Regulagem do Batente Fim de Festa',
      required: true,
      weight: 2,
      affects: 'quality',
      durationMin: 5,
      initialDone: false,
    },
    {
      id: 'pack_std_blade_tension',
      name: 'Tensão da Lâmina Que Corta Quando Quer',
      required: true,
      weight: 3,
      affects: 'quality',
      durationMin: 6,
      initialDone: true,
    },
    {
      id: 'pack_std_bearing_lube',
      name: 'Lubrificação do Mancal Chorão',
      required: false,
      weight: 1,
      affects: 'wear',
      durationMin: 4,
      initialDone: true,
    },
  ],
  packaging_auto: [
    {
      id: 'pack_auto_roller_align',
      name: 'Alinhamento do Rolete Gambiarra',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
    },
    {
      id: 'pack_auto_belt_sync',
      name: 'Sincronismo da Correia que “Estava Boa”',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
    },
    {
      id: 'pack_auto_flap_folder',
      name: 'Ajuste do Dobrador de Abas Rebelde',
      required: true,
      weight: 4,
      affects: 'quality',
      durationMin: 7,
    },
    {
      id: 'pack_auto_photocell',
      name: 'Limpeza da Fotocélula Míope',
      required: false,
      weight: 1,
      affects: 'quality',
      durationMin: 4,
    },
  ],
  packaging_highspeed: [
    {
      id: 'pack_hs_roller_align',
      name: 'Alinhamento do Rolete Gambiarra',
      required: true,
      weight: 3,
      affects: 'both',
      durationMin: 6,
    },
    {
      id: 'pack_hs_stop_end',
      name: 'Regulagem do Batente Fim de Festa',
      required: true,
      weight: 3,
      affects: 'quality',
      durationMin: 6,
    },
    {
      id: 'pack_hs_axis_lube',
      name: 'Lubrificação do Eixo Valente',
      required: true,
      weight: 3,
      affects: 'wear',
      durationMin: 5,
    },
    {
      id: 'pack_hs_flap_folder',
      name: 'Ajuste do Dobrador de Abas Rebelde',
      required: false,
      weight: 2,
      affects: 'quality',
      durationMin: 5,
    },
  ],
};

export function createCommissioningChecklistForModel(
  modelId: MachineModelId
): CommissioningItemState[] {
  const templates =
    MACHINE_COMMISSIONING_TEMPLATES[modelId] ??
    MACHINE_COMMISSIONING_TEMPLATES.press_std;
  return templates.map((item) => ({
    id: item.id,
    name: item.name,
    done: Boolean(item.initialDone),
    required: item.required,
    weight: item.weight,
    affects: item.affects,
    durationMin: item.durationMin,
  }));
}

export interface CommissioningPenaltySummary {
  totalCount: number;
  doneCount: number;
  pendingCount: number;
  pendingRequiredCount: number;
  totalWeight: number;
  doneWeight: number;
  pendingWeight: number;
  progressPercent: number;
  wearPendingRatio: number;
  qualityPendingRatio: number;
  wearFactor: number;
  extraWearPerMin: number;
  qualityPenaltyRate: number;
  qualityDisplayDrop: number;
}

export function computeCommissioningPenalties(
  checklist: CommissioningItemState[]
): CommissioningPenaltySummary {
  if (!checklist || checklist.length === 0) {
    return {
      totalCount: 0,
      doneCount: 0,
      pendingCount: 0,
      pendingRequiredCount: 0,
      totalWeight: 0,
      doneWeight: 0,
      pendingWeight: 0,
      progressPercent: 100,
      wearPendingRatio: 0,
      qualityPendingRatio: 0,
      wearFactor: 1,
      extraWearPerMin: 0,
      qualityPenaltyRate: 0,
      qualityDisplayDrop: 0,
    };
  }

  let totalWeight = 0;
  let doneWeight = 0;
  let doneCount = 0;
  let pendingRequiredCount = 0;
  let wearTotal = 0;
  let wearPending = 0;
  let qualityTotal = 0;
  let qualityPending = 0;

  for (const item of checklist) {
    totalWeight += item.weight;
    if (item.done) {
      doneWeight += item.weight;
      doneCount += 1;
    } else if (item.required) {
      pendingRequiredCount += 1;
    }

    if (item.affects === 'wear' || item.affects === 'both') {
      wearTotal += item.weight;
      if (!item.done) wearPending += item.weight;
    }
    if (item.affects === 'quality' || item.affects === 'both') {
      qualityTotal += item.weight;
      if (!item.done) qualityPending += item.weight;
    }
  }

  const wearPendingRatio = wearTotal > 0 ? wearPending / wearTotal : 0;
  const qualityPendingRatio = qualityTotal > 0 ? qualityPending / qualityTotal : 0;
  const pendingWeight = totalWeight - doneWeight;

  return {
    totalCount: checklist.length,
    doneCount,
    pendingCount: checklist.length - doneCount,
    pendingRequiredCount,
    totalWeight,
    doneWeight,
    pendingWeight,
    progressPercent: Math.round((doneWeight / Math.max(1, totalWeight)) * 100),
    wearPendingRatio,
    qualityPendingRatio,
    wearFactor: 1 + wearPendingRatio * 0.6,
    extraWearPerMin: wearPendingRatio * 0.045,
    qualityPenaltyRate: qualityPendingRatio * 0.045,
    qualityDisplayDrop: qualityPendingRatio * 10,
  };
}

export interface MachineUpgradeDefinition {
  id: MachineUpgradeId;
  category: MachineUpgradeCategory;
  name: string;
  cost: number;
  effectSummary: string;
  fatigueRelief: number; // 0..1 reduces effective operator fatigue
  errorReduction: number; // 0..1 reduces operator-induced error
  speedBonus: number; // additive cycle speed multiplier
  wearReduction: number; // 0..1 reduces wear accumulation
  qualityBonus: number; // 0..1 reduces mechanical defect chance
}

export const MACHINE_UPGRADE_CATALOG: MachineUpgradeDefinition[] = [
  // CONFORTO (posto de trabalho)
  {
    id: 'comfort_ac',
    category: 'comfort',
    name: 'Ar-Condicionado de Pressurização Média',
    cost: 1150,
    effectSummary: 'Unidade de climatização acoplada à cabine de operação',
    fatigueRelief: 0.28,
    errorReduction: 0.18,
    speedBonus: 0,
    wearReduction: 0,
    qualityBonus: 0,
  },
  {
    id: 'comfort_seat',
    category: 'comfort',
    name: 'Estofado de Corino Premium',
    cost: 780,
    effectSummary: 'Banco estofado em corino com regulagem de altura',
    fatigueRelief: 0.18,
    errorReduction: 0.1,
    speedBonus: 0,
    wearReduction: 0,
    qualityBonus: 0,
  },
  {
    id: 'comfort_grip',
    category: 'comfort',
    name: 'Manopla Dupla Antisuor',
    cost: 640,
    effectSummary: 'Manoplas emborrachadas duplas no painel de comando',
    fatigueRelief: 0.1,
    errorReduction: 0.22,
    speedBonus: 0,
    wearReduction: 0,
    qualityBonus: 0,
  },
  {
    id: 'comfort_lumbar',
    category: 'comfort',
    name: 'Apoio Lombar Industrial',
    cost: 890,
    effectSummary: 'Encosto anatômico ajustável junto à bancada',
    fatigueRelief: 0.22,
    errorReduction: 0.14,
    speedBonus: 0,
    wearReduction: 0,
    qualityBonus: 0,
  },

  // PERFORMANCE (componentes do equipamento)
  {
    id: 'perf_guides',
    category: 'performance',
    name: 'Kit de Guias Retificadas',
    cost: 1650,
    effectSummary: 'Conjunto de guias de aço retificado para o cabeçote',
    fatigueRelief: 0,
    errorReduction: 0,
    speedBonus: 0.1,
    wearReduction: 0.14,
    qualityBonus: 0.12,
  },
  {
    id: 'perf_optical_sensor',
    category: 'performance',
    name: 'Sensor Óptico de Precisão Duvidosa',
    cost: 1200,
    effectSummary: 'Leitor óptico instalado na passagem de peças do posto',
    fatigueRelief: 0,
    errorReduction: 0,
    speedBonus: 0.04,
    wearReduction: 0.03,
    qualityBonus: 0.22,
  },
  {
    id: 'perf_auto_lube',
    category: 'performance',
    name: 'Lubrificação Automática “Nunca Mais Eu Volto Aqui”',
    cost: 1850,
    effectSummary: 'Reservatório pressurizado com distribuidor de óleo no eixo',
    fatigueRelief: 0,
    errorReduction: 0,
    speedBonus: 0.03,
    wearReduction: 0.34,
    qualityBonus: 0.05,
  },
  {
    id: 'perf_damper',
    category: 'performance',
    name: 'Amortecedor de Vibração Mk.II',
    cost: 1450,
    effectSummary: 'Coxins hidráulicos acoplados à base da estrutura',
    fatigueRelief: 0,
    errorReduction: 0,
    speedBonus: 0.06,
    wearReduction: 0.22,
    qualityBonus: 0.14,
  },
  {
    id: 'perf_belt',
    category: 'performance',
    name: 'Correia Reforçada de Procedência Questionável',
    cost: 980,
    effectSummary: 'Correia industrial reforçada montada na transmissão',
    fatigueRelief: 0,
    errorReduction: 0,
    speedBonus: 0.16,
    wearReduction: 0.08,
    qualityBonus: 0.04,
  },
];

export function getMachineUpgradeDefinition(
  id: MachineUpgradeId
): MachineUpgradeDefinition {
  return (
    MACHINE_UPGRADE_CATALOG.find((u) => u.id === id) ??
    MACHINE_UPGRADE_CATALOG[0]
  );
}

export interface MachineUpgradeModifiers {
  fatigueRelief: number;
  errorReduction: number;
  speedBonus: number;
  wearFactor: number;
  qualityBonus: number;
  comfortCount: number;
  performanceCount: number;
}

export function computeMachineUpgradeModifiers(
  installedUpgrades: MachineUpgradeId[]
): MachineUpgradeModifiers {
  let fatigueRelief = 0;
  let errorReduction = 0;
  let speedBonus = 0;
  let wearReduction = 0;
  let qualityBonus = 0;
  let comfortCount = 0;
  let performanceCount = 0;

  for (const id of installedUpgrades ?? []) {
    const def = getMachineUpgradeDefinition(id);
    if (!def) continue;
    fatigueRelief += def.fatigueRelief;
    errorReduction += def.errorReduction;
    speedBonus += def.speedBonus;
    wearReduction += def.wearReduction;
    qualityBonus += def.qualityBonus;
    if (def.category === 'comfort') comfortCount += 1;
    else performanceCount += 1;
  }

  return {
    fatigueRelief: Math.min(0.78, fatigueRelief),
    errorReduction: Math.min(0.75, errorReduction),
    speedBonus,
    wearFactor: Math.max(0.28, 1 - Math.min(0.72, wearReduction)),
    qualityBonus: Math.min(0.65, qualityBonus),
    comfortCount,
    performanceCount,
  };
}

export function computeActualUnitsPerHour(
  timestamps: number[],
  absoluteNowMin: number
): number {
  if (!timestamps || timestamps.length === 0 || absoluteNowMin <= 0.1) return 0;
  const windowStart = Math.max(0, absoluteNowMin - 60);
  const recentCount = timestamps.filter((t) => t >= windowStart && t <= absoluteNowMin + 0.001).length;
  if (recentCount === 0) return 0;
  const windowDurationMin = Math.min(60, Math.max(3.5, absoluteNowMin));
  return Math.round(((recentCount * 60) / windowDurationMin) * 10) / 10;
}
