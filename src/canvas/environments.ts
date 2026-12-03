import { FacilityType } from '../engine/types';

export type FactoryEnvironmentId = 'factory' | 'warehouse' | 'dispatch' | 'workshop' | 'support';

export interface EnvironmentMeta {
  id: FactoryEnvironmentId;
  label: string;
  shortLabel: string;
  subtitle: string;
  focusWx: number;
  focusWy: number;
  defaultZoom: number;
}

export const ENVIRONMENT_ORDER: FactoryEnvironmentId[] = [
  'factory',
  'warehouse',
  'dispatch',
  'workshop',
  'support',
];

export const ENVIRONMENT_META: Record<FactoryEnvironmentId, EnvironmentMeta> = {
  factory: {
    id: 'factory',
    label: 'Fábrica Principal',
    shortLabel: 'Fábrica',
    subtitle: 'Galpões produtivos, linha principal, manutenção e expansão',
    focusWx: 5.85,
    focusWy: 5.15,
    defaultZoom: 1.0,
  },
  warehouse: {
    id: 'warehouse',
    label: 'Almoxarifado Geral',
    shortLabel: 'Almoxarifado',
    subtitle: 'Estantes de estoque, recebimento de insumos e separação física',
    focusWx: 5.6,
    focusWy: 4.9,
    defaultZoom: 0.88,
  },
  dispatch: {
    id: 'dispatch',
    label: 'Expedição & Docas',
    shortLabel: 'Expedição',
    subtitle: 'Armazenagem de acabados, paletização, doca e carregamento do caminhão',
    focusWx: 6.1,
    focusWy: 5.4,
    defaultZoom: 0.84,
  },
  workshop: {
    id: 'workshop',
    label: 'Oficina de Manutenção',
    shortLabel: 'Oficina',
    subtitle: 'Bancadas técnicas, ferramentas especiais, peças de reposição e mecânicos',
    focusWx: 5.2,
    focusWy: 4.6,
    defaultZoom: 0.9,
  },
  support: {
    id: 'support',
    label: 'Administração & Setores',
    shortLabel: 'Setores',
    subtitle: 'Escritórios, RH, Qualidade, P&D, Treinamento, Vestiário e Refeitório',
    focusWx: 6.2,
    focusWy: 5.1,
    defaultZoom: 0.82,
  },
};

export interface EnvironmentPortalSpec {
  id: string;
  sourceEnv: FactoryEnvironmentId;
  targetEnv: FactoryEnvironmentId;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  orientation: 'west_wall' | 'east_wall' | 'south_arch' | 'north_wall';
  label: string;
  accent: string;
}

/**
 * Portas e acessos físicos reais entre os ambientes da empresa.
 * Clicar em uma porta no chão de fábrica desloca a visão para o ambiente conectado.
 */
export const ENVIRONMENT_PORTALS: EnvironmentPortalSpec[] = [
  // Fábrica -> Almoxarifado (porta dupla industrial na parede oeste)
  {
    id: 'portal-factory-warehouse',
    sourceEnv: 'factory',
    targetEnv: 'warehouse',
    x: 0.02,
    y: 2.35,
    w: 0.34,
    d: 1.55,
    h: 1.85,
    orientation: 'west_wall',
    label: 'ALMOXARIFADO →',
    accent: '#d97706',
  },
  // Fábrica -> Oficina de Manutenção (porta técnica na parede norte junto à bancada)
  {
    id: 'portal-factory-workshop',
    sourceEnv: 'factory',
    targetEnv: 'workshop',
    x: 9.65,
    y: 0.04,
    w: 1.65,
    d: 0.38,
    h: 1.82,
    orientation: 'north_wall',
    label: 'OFICINA →',
    accent: '#0284c7',
  },
  // Fábrica -> Expedição & Docas (portão seccional largo no corredor leste-sul)
  {
    id: 'portal-factory-dispatch',
    sourceEnv: 'factory',
    targetEnv: 'dispatch',
    x: 11.45,
    y: 6.65,
    w: 0.45,
    d: 2.1,
    h: 2.05,
    orientation: 'east_wall',
    label: 'EXPEDIÇÃO & DOCAS →',
    accent: '#d97706',
  },
  // Fábrica -> Setores Administrativos & Apoio (corredor envidraçado ao sul)
  {
    id: 'portal-factory-support',
    sourceEnv: 'factory',
    targetEnv: 'support',
    x: 1.85,
    y: 9.25,
    w: 2.8,
    d: 0.55,
    h: 1.72,
    orientation: 'south_arch',
    label: 'ESCRITÓRIOS & APOIO →',
    accent: '#2563eb',
  },
  // Oficina -> Fábrica
  {
    id: 'portal-workshop-factory',
    sourceEnv: 'workshop',
    targetEnv: 'factory',
    x: 4.1,
    y: 8.65,
    w: 2.1,
    d: 0.45,
    h: 1.75,
    orientation: 'south_arch',
    label: '← VOLTAR À FÁBRICA',
    accent: '#2563eb',
  },
  // Almoxarifado -> Fábrica
  {
    id: 'portal-warehouse-factory',
    sourceEnv: 'warehouse',
    targetEnv: 'factory',
    x: 10.65,
    y: 3.85,
    w: 0.4,
    d: 1.75,
    h: 1.95,
    orientation: 'east_wall',
    label: '← VOLTAR À FÁBRICA',
    accent: '#2563eb',
  },
  // Almoxarifado -> Expedição
  {
    id: 'portal-warehouse-dispatch',
    sourceEnv: 'warehouse',
    targetEnv: 'dispatch',
    x: 4.4,
    y: 9.15,
    w: 2.2,
    d: 0.48,
    h: 1.75,
    orientation: 'south_arch',
    label: 'DOCA DE CARGA →',
    accent: '#d97706',
  },
  // Expedição -> Fábrica
  {
    id: 'portal-dispatch-factory',
    sourceEnv: 'dispatch',
    targetEnv: 'factory',
    x: 0.02,
    y: 3.1,
    w: 0.36,
    d: 1.9,
    h: 2.0,
    orientation: 'west_wall',
    label: '← LINHA DE PRODUÇÃO',
    accent: '#16a34a',
  },
  // Expedição -> Almoxarifado
  {
    id: 'portal-dispatch-warehouse',
    sourceEnv: 'dispatch',
    targetEnv: 'warehouse',
    x: 0.02,
    y: 6.1,
    w: 0.36,
    d: 1.45,
    h: 1.85,
    orientation: 'west_wall',
    label: '← ALMOXARIFADO',
    accent: '#d97706',
  },
  // Setores -> Fábrica
  {
    id: 'portal-support-factory',
    sourceEnv: 'support',
    targetEnv: 'factory',
    x: 4.7,
    y: 0.04,
    w: 2.6,
    d: 0.36,
    h: 1.95,
    orientation: 'north_wall',
    label: '← ACESSO AO CHÃO DE FÁBRICA',
    accent: '#d97706',
  },
];

export type SupportRoomTheme =
  | 'locker'
  | 'cafeteria'
  | 'rest'
  | 'recreation'
  | 'admin'
  | 'hr'
  | 'sales'
  | 'marketing'
  | 'research'
  | 'rd'
  | 'quality'
  | 'training'
  | 'vending';

export interface SupportRoomSpec {
  type: FacilityType;
  theme: SupportRoomTheme;
  x: number;
  y: number;
  w: number;
  d: number;
  doorSide: 'south' | 'north' | 'corridor';
  floorColor: string;
  accent: string;
  title: string;
}

/**
 * Salas internas do prédio Administrativo, Técnico e de Apoio (`support`),
 * com proporções coerentes (laboratórios e refeitório amplos; escritórios proporcionais).
 */
export const SUPPORT_ROOM_SPECS: SupportRoomSpec[] = [
  // Ala Norte: Escritórios, P&D e Laboratórios (y: 0.6 .. 4.3, corredor central y: 4.4..5.5)
  {
    type: 'admin_office',
    theme: 'admin',
    x: 0.5,
    y: 0.65,
    w: 2.55,
    d: 3.55,
    doorSide: 'south',
    floorColor: '#dbe7f3',
    accent: '#2563eb',
    title: 'ADMINISTRAÇÃO',
  },
  {
    type: 'hr_office',
    theme: 'hr',
    x: 3.25,
    y: 0.65,
    w: 2.35,
    d: 3.55,
    doorSide: 'south',
    floorColor: '#e2e8f5',
    accent: '#3b82f6',
    title: 'RECURSOS HUMANOS',
  },
  {
    type: 'sales_office',
    theme: 'sales',
    x: 5.8,
    y: 0.65,
    w: 2.35,
    d: 3.55,
    doorSide: 'south',
    floorColor: '#ebe5f5',
    accent: '#7c3aed',
    title: 'COMERCIAL / VENDAS',
  },
  {
    type: 'marketing_office',
    theme: 'marketing',
    x: 8.35,
    y: 0.65,
    w: 2.15,
    d: 3.55,
    doorSide: 'south',
    floorColor: '#f3e5f0',
    accent: '#c026d3',
    title: 'MARKETING',
  },
  {
    type: 'research_office',
    theme: 'research',
    x: 10.7,
    y: 0.65,
    w: 2.6,
    d: 3.55,
    doorSide: 'south',
    floorColor: '#daf0f4',
    accent: '#0891b2',
    title: 'PESQUISAS',
  },

  // Ala Sul: Laboratório P&D, Qualidade, Treinamento, Refeitório, Vestiário e Lazer (y: 5.75 .. 9.45)
  {
    type: 'locker_room',
    theme: 'locker',
    x: 0.5,
    y: 5.75,
    w: 2.3,
    d: 3.55,
    doorSide: 'north',
    floorColor: '#dfe8ef',
    accent: '#0284c7',
    title: 'VESTIÁRIO',
  },
  {
    type: 'cafeteria',
    theme: 'cafeteria',
    x: 3.0,
    y: 5.75,
    w: 3.1,
    d: 3.55,
    doorSide: 'north',
    floorColor: '#f5ead7',
    accent: '#d97706',
    title: 'REFEITÓRIO',
  },
  {
    type: 'rest_area',
    theme: 'rest',
    x: 6.3,
    y: 5.75,
    w: 2.1,
    d: 1.72,
    doorSide: 'north',
    floorColor: '#dff1ea',
    accent: '#059669',
    title: 'DESCANSO',
  },
  {
    type: 'recreation_area',
    theme: 'recreation',
    x: 6.3,
    y: 7.62,
    w: 2.1,
    d: 1.68,
    doorSide: 'corridor',
    floorColor: '#ddf2e2',
    accent: '#16a34a',
    title: 'LAZER',
  },
  {
    type: 'quality_lab',
    theme: 'quality',
    x: 8.6,
    y: 5.75,
    w: 2.25,
    d: 3.55,
    doorSide: 'north',
    floorColor: '#dcf0ea',
    accent: '#0d9488',
    title: 'QUALIDADE',
  },
  {
    type: 'rd_lab',
    theme: 'rd',
    x: 11.05,
    y: 5.75,
    w: 2.25,
    d: 1.75,
    doorSide: 'north',
    floorColor: '#e5e3f5',
    accent: '#6d28d9',
    title: 'LAB P&D',
  },
  {
    type: 'training_center',
    theme: 'training',
    x: 11.05,
    y: 7.62,
    w: 2.25,
    d: 1.68,
    doorSide: 'corridor',
    floorColor: '#f5ecd8',
    accent: '#ca8a04',
    title: 'TREINAMENTO',
  },
];

export const SECONDARY_OUTSIDE_FACILITIES = new Set<FacilityType>([
  'locker_room',
  'cafeteria',
  'rest_area',
  'admin_office',
  'vending',
  'hr_office',
  'sales_office',
  'research_office',
  'warehouse',
  'loading_dock',
  'quality_lab',
  'rd_lab',
  'training_center',
  'marketing_office',
  'recreation_area',
]);
