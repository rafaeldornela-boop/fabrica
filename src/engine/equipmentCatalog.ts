import {
  AuxMachineType,
  MachineId,
  MachineModelId,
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
    description: 'Equipamento original de linha, simples e confiável sob carga moderada.',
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
    description: 'Estampagem controlada por servo-motor: mais ritmo, menos empenamento e desgaste reduzido.',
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
    description: 'Controle numérico de precisão com compensação automática de guia e alta cadência.',
    cost: 11800,
    installMinutes: 42,
    expansionRequired: 1,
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
    description: 'Estação pneumática original de encaixe semiautomático.',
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
    description: 'Pórtico de torque regulado que acelera encaixes e reduz refugo por folga.',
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
    description: 'Braço articulado industrial com sensores de torque para alta cadência e precisão.',
    cost: 11200,
    installMinutes: 40,
    expansionRequired: 1,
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
    description: 'Seladora semiautomática de linha com rolo de fita padrão.',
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
    description: 'Dobramento automático de abas, maior autonomia de fita e selagem uniforme.',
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
    description: 'Selagem contínua de alto fluxo com inspeção óptica e bobina industrial estendida.',
    cost: 9800,
    installMinutes: 36,
    expansionRequired: 1,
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
  footprintW: number;
  footprintH: number;
  footprintLabel: string;
  cycleDurationMin: number;
  qualityRate: number; // 0..1 base good unit probability
  wearPerCycle: number;
  powerCostPerShift: number;
  maintenanceCost: number;
  maintenanceMinutes: number;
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
    wearPerCycle: 0.42,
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
      'Bancada dupla (2×1) com mini-esteira integrada para ampliar ritmo e precisão nos galpões modulares.',
    cost: 10400,
    installMinutes: 38,
    expansionRequired: 1,
    requiresProductionHall: true,
    footprintW: 2,
    footprintH: 1,
    footprintLabel: '2×1',
    cycleDurationMin: 3.6,
    qualityRate: 0.975,
    wearPerCycle: 0.38,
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
      'Célula industrial de grande porte (2×2) com braço articulado e alta cadência para escalar a fábrica.',
    cost: 13800,
    installMinutes: 46,
    expansionRequired: 1,
    requiresProductionHall: true,
    footprintW: 2,
    footprintH: 2,
    footprintLabel: '2×2',
    cycleDurationMin: 2.6,
    qualityRate: 0.988,
    wearPerCycle: 0.32,
    powerCostPerShift: 340,
    maintenanceCost: 480,
    maintenanceMinutes: 26,
  },
];

export function getAuxMachineDefinition(type: AuxMachineType): AuxMachineDefinition {
  return AUX_MACHINE_CATALOG.find((a) => a.type === type) ?? AUX_MACHINE_CATALOG[0];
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
    description: 'Ajusta sincronismo e tempos mortos da linha.',
    effectLabel: '+3,5% produtividade',
  },
  {
    id: 'defect_prevention',
    name: 'Prevenção de defeitos',
    description: 'Padroniza tolerâncias e reduz perdas na estampagem.',
    effectLabel: '-defeitos / +inspeção',
  },
  {
    id: 'preventive_maintenance',
    name: 'Manutenção preventiva',
    description: 'Rotinas técnicas que desaceleram o desgaste mecânico.',
    effectLabel: '-desgaste geral',
  },
  {
    id: 'material_efficiency',
    name: 'Eficiência de materiais',
    description: 'Melhor aproveitamento das chapas e ganho operacional.',
    effectLabel: '+1,5% prod. / -consumo',
  },
];
