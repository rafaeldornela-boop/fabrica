import {
  FacilityState,
  FacilityType,
  FactoryHall,
  InstalledAuxMachine,
} from './types';

export const STARTER_WIDTH = 12.0;
export const EXPANSION_WING_WIDTH = 9.5;
export const MAX_EXPANSION_LEVEL = 3;

export const HALL_GRID_COLS = 4;
export const HALL_GRID_ROWS = 2;
export const HALL_CELL_W = 2.0;
export const HALL_CELL_H = 1.9;

export interface HallBounds {
  wingIndex: number;
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  gridOriginX: number;
  gridOriginY: number;
  gridCols: number;
  gridRows: number;
  cellW: number;
  cellH: number;
}

export interface HallPlacement {
  hallId: string;
  wingIndex: number;
  gridX: number;
  gridY: number;
}

export interface WorldRect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface FacilityWorldPlacement {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  doorX: number;
  doorY: number;
  wallTop: string;
  wallRight: string;
  wallLeft: string;
  accent: string;
  sign: string;
  label: string;
}

export function getCampusWidth(expansionLevel: number): number {
  return STARTER_WIDTH + Math.max(0, expansionLevel) * EXPANSION_WING_WIDTH;
}

export function getExpansionCost(nextLevel: number): number {
  if (nextLevel <= 1) return 9200;
  if (nextLevel === 2) return 14800;
  return 14800 + (nextLevel - 2) * 6800;
}

export function getExpansionDuration(nextLevel: number): number {
  if (nextLevel <= 1) return 180;
  if (nextLevel === 2) return 260;
  return 260 + (nextLevel - 2) * 80;
}

export function getWingOriginX(wingIndex: number): number {
  if (wingIndex <= 0) return 0;
  return STARTER_WIDTH + (wingIndex - 1) * EXPANSION_WING_WIDTH;
}

/**
 * Baia Principal (HALL-0): área reservada dentro do galpão inicial para linhas paralelas.
 * Fica no bloco sudoeste da planta, cercado pelos corredores de circulação (x=1.48, x=5.15,
 * y=5.46 e y=9.05) para nunca bloquear o grafo de navegação.
 */
export const STARTER_BAY_ID = 'HALL-0';
export const STARTER_BAY_BOUNDS: HallBounds = {
  wingIndex: 0,
  x: 1.9,
  y: 5.82,
  w: 3.1,
  d: 2.9,
  h: 2.2,
  gridOriginX: 1.95,
  gridOriginY: 5.87,
  gridCols: 2,
  gridRows: 2,
  cellW: 1.5,
  cellH: 1.4,
};

export function getStarterBay(): FactoryHall {
  return {
    id: STARTER_BAY_ID,
    facilityId: 'starter_bay',
    wingIndex: 0,
    name: 'Baia Principal · Linhas Paralelas',
    shortName: 'Baia Principal',
    gridCols: STARTER_BAY_BOUNDS.gridCols,
    gridRows: STARTER_BAY_BOUNDS.gridRows,
    operational: true,
    constructionRemainingMin: 0,
  };
}

/** Baias produtivas: a baia principal (sempre operacional) + os galpões modulares das alas. */
export function getAllProductionBays(facilities: FacilityState[]): FactoryHall[] {
  return [getStarterBay(), ...getAllModularHalls(facilities)];
}

export function getOperationalBays(facilities: FacilityState[]): FactoryHall[] {
  return getAllProductionBays(facilities).filter((h) => h.operational);
}

export function getHallBounds(wingIndex: number): HallBounds {
  if (wingIndex === 0) return STARTER_BAY_BOUNDS;
  const wingX = getWingOriginX(Math.max(1, wingIndex));
  const x = wingX + 0.25;
  const y = 0.25;
  const w = 9.0;
  const d = 4.85;
  return {
    wingIndex: Math.max(1, wingIndex),
    x,
    y,
    w,
    d,
    h: 2.52,
    gridOriginX: x + 0.5,
    gridOriginY: y + 0.55,
    gridCols: HALL_GRID_COLS,
    gridRows: HALL_GRID_ROWS,
    cellW: HALL_CELL_W,
    cellH: HALL_CELL_H,
  };
}

export function getAllModularHalls(facilities: FacilityState[]): FactoryHall[] {
  const hallFacilities = facilities.filter((f) => f.type === 'production_hall');
  return hallFacilities.map((facility, idx) => {
    const wingIndex = idx + 1;
    const operational =
      facility.constructionRemainingMin <= 0 &&
      facility.repairRemainingMin <= 0 &&
      !facility.issue;
    return {
      id: `HALL-${wingIndex}`,
      facilityId: facility.id,
      wingIndex,
      name: `Galpão Produtivo · Ala ${wingIndex + 1}`,
      shortName: `Ala ${wingIndex + 1}`,
      gridCols: HALL_GRID_COLS,
      gridRows: HALL_GRID_ROWS,
      operational,
      constructionRemainingMin: facility.constructionRemainingMin,
    };
  });
}

export function getOperationalHalls(facilities: FacilityState[]): FactoryHall[] {
  return getAllModularHalls(facilities).filter((h) => h.operational);
}

export function formatGridCoord(gridX: number, gridY: number): string {
  const rowLetter = String.fromCharCode(65 + Math.max(0, gridY));
  return `${rowLetter}${gridX + 1}`;
}

export function canPlaceMachineInHall(
  hall: FactoryHall,
  installedMachines: InstalledAuxMachine[],
  gridX: number,
  gridY: number,
  footprintW: number,
  footprintH: number
): boolean {
  if (!hall.operational) return false;
  if (footprintW <= 0 || footprintH <= 0) return false;
  if (
    gridX < 0 ||
    gridY < 0 ||
    gridX + footprintW > hall.gridCols ||
    gridY + footprintH > hall.gridRows
  ) {
    return false;
  }

  for (const m of installedMachines) {
    if (m.hallId !== hall.id) continue;
    const overlapX = gridX < m.gridX + m.footprintW && gridX + footprintW > m.gridX;
    const overlapY = gridY < m.gridY + m.footprintH && gridY + footprintH > m.gridY;
    if (overlapX && overlapY) return false;
  }
  return true;
}

export function findFreePlacementInHalls(
  halls: FactoryHall[],
  installedMachines: InstalledAuxMachine[],
  footprintW: number,
  footprintH: number,
  preferredHallId?: string
): HallPlacement | null {
  const ordered = preferredHallId
    ? [
        ...halls.filter((h) => h.id === preferredHallId),
        ...halls.filter((h) => h.id !== preferredHallId),
      ]
    : halls;

  for (const hall of ordered) {
    if (!hall.operational) continue;
    for (let gy = 0; gy <= hall.gridRows - footprintH; gy++) {
      for (let gx = 0; gx <= hall.gridCols - footprintW; gx++) {
        if (
          canPlaceMachineInHall(
            hall,
            installedMachines,
            gx,
            gy,
            footprintW,
            footprintH
          )
        ) {
          return {
            hallId: hall.id,
            wingIndex: hall.wingIndex,
            gridX: gx,
            gridY: gy,
          };
        }
      }
    }
  }
  return null;
}

export function getHallSlotWorldRect(
  wingIndex: number,
  gridX: number,
  gridY: number
): WorldRect {
  const b = getHallBounds(wingIndex);
  return {
    x: b.gridOriginX + gridX * b.cellW,
    y: b.gridOriginY + gridY * b.cellH,
    w: b.cellW,
    d: b.cellH,
  };
}

export function getMachineWorldRect(
  wingIndex: number,
  gridX: number,
  gridY: number,
  footprintW: number,
  footprintH: number
): WorldRect {
  const b = getHallBounds(wingIndex);
  const pad = 0.14;
  return {
    x: b.gridOriginX + gridX * b.cellW + pad,
    y: b.gridOriginY + gridY * b.cellH + pad,
    w: footprintW * b.cellW - pad * 2,
    d: footprintH * b.cellH - pad * 2,
  };
}

export function getHallOccupancyStats(
  halls: FactoryHall[],
  installedMachines: InstalledAuxMachine[]
): {
  hallCount: number;
  operationalHallCount: number;
  totalTiles: number;
  usedTiles: number;
  freeTiles: number;
} {
  const operationalHalls = halls.filter((h) => h.operational);
  const totalTiles = operationalHalls.reduce(
    (sum, h) => sum + h.gridCols * h.gridRows,
    0
  );
  const opIds = new Set(operationalHalls.map((h) => h.id));
  const usedTiles = installedMachines
    .filter((m) => opIds.has(m.hallId))
    .reduce((sum, m) => sum + m.footprintW * m.footprintH, 0);
  return {
    hallCount: halls.length,
    operationalHallCount: operationalHalls.length,
    totalTiles,
    usedTiles,
    freeTiles: Math.max(0, totalTiles - usedTiles),
  };
}

export function isSlotOccupied(
  hallId: string,
  installedMachines: InstalledAuxMachine[],
  gridX: number,
  gridY: number
): InstalledAuxMachine | null {
  for (const m of installedMachines) {
    if (m.hallId !== hallId) continue;
    if (
      gridX >= m.gridX &&
      gridX < m.gridX + m.footprintW &&
      gridY >= m.gridY &&
      gridY < m.gridY + m.footprintH
    ) {
      return m;
    }
  }
  return null;
}

export function getFacilityWorldPlacement(
  type: FacilityType,
  sameTypeIndex: number
): FacilityWorldPlacement {
  if (type === 'production_hall') {
    const wingIndex = sameTypeIndex + 1;
    const b = getHallBounds(wingIndex);
    return {
      x: b.x,
      y: b.y,
      w: b.w,
      d: b.d,
      h: b.h,
      doorX: b.x + b.w * 0.5,
      doorY: b.y + b.d + 0.25,
      wallTop: '#4d647d',
      wallRight: '#34475c',
      wallLeft: '#253445',
      accent: '#60a5fa',
      sign: `ALA ${wingIndex + 1}`,
      label: `GALPÃO ALA ${wingIndex + 1}`,
    };
  }

  const wing1X = getWingOriginX(1);
  const wing2X = getWingOriginX(2);

  switch (type) {
    case 'locker_room':
      return {
        x: 0.3,
        y: 5.96,
        w: 2.4,
        d: 1.78,
        h: 1.68,
        doorX: 1.45,
        doorY: 7.82,
        wallTop: '#566d84',
        wallRight: '#3c4e61',
        wallLeft: '#2a3847',
        accent: '#90c2db',
        sign: 'VESTIÁRIO',
        label: 'VESTIÁRIO',
      };
    case 'cafeteria':
      return {
        x: 2.9,
        y: 5.96,
        w: 2.5,
        d: 1.78,
        h: 1.78,
        doorX: 4.1,
        doorY: 7.82,
        wallTop: '#8f6c4a',
        wallRight: '#694e34',
        wallLeft: '#4e3925',
        accent: '#eab863',
        sign: 'REFEITÓRIO',
        label: 'REFEITÓRIO',
      };
    case 'rest_area':
      return {
        x: 0.3,
        y: 7.98,
        w: 2.4,
        d: 1.72,
        h: 1.56,
        doorX: 1.5,
        doorY: 7.88,
        wallTop: '#4a7569',
        wallRight: '#35574e',
        wallLeft: '#253f38',
        accent: '#82cba7',
        sign: 'DESCANSO',
        label: 'DESCANSO',
      };
    case 'admin_office':
      return {
        x: 2.9,
        y: 7.98,
        w: 2.5,
        d: 1.72,
        h: 2.15,
        doorX: 5.58,
        doorY: 8.84,
        wallTop: '#506785',
        wallRight: '#374961',
        wallLeft: '#263447',
        accent: '#8db9e6',
        sign: 'ADMIN',
        label: 'ADMINISTRAÇÃO',
      };
    case 'vending':
      return {
        x: 5.56,
        y: 6.18 + sameTypeIndex * 0.95,
        w: 0.46,
        d: 0.58,
        h: 1.08,
        doorX: 5.75,
        doorY: 6.82 + sameTypeIndex * 0.95,
        wallTop: '#4b617a',
        wallRight: '#314257',
        wallLeft: '#223042',
        accent: '#e8a44d',
        sign: '',
        label: 'LANCHES',
      };
    case 'spare_machine':
      return {
        x: 10.05,
        y: 1.65,
        w: 1.62,
        d: 2.05,
        h: 1.32,
        doorX: 10.8,
        doorY: 3.92,
        wallTop: '#646e78',
        wallRight: '#465059',
        wallLeft: '#323a42',
        accent: '#e2ae52',
        sign: 'RESERVA',
        label: 'MÁQ. RESERVA',
      };
    case 'hr_office':
      return {
        x: wing1X + 0.28,
        y: 5.96,
        w: 2.86,
        d: 1.8,
        h: 2.1,
        doorX: wing1X + 1.55,
        doorY: 7.86,
        wallTop: '#516987',
        wallRight: '#394c63',
        wallLeft: '#273649',
        accent: '#93c5fd',
        sign: 'RH',
        label: 'RECURSOS HUMANOS',
      };
    case 'sales_office':
      return {
        x: wing1X + 3.36,
        y: 5.96,
        w: 2.86,
        d: 1.8,
        h: 2.14,
        doorX: wing1X + 4.68,
        doorY: 7.86,
        wallTop: '#63577d',
        wallRight: '#493f5e',
        wallLeft: '#342c45',
        accent: '#c4b5fd',
        sign: 'VENDAS',
        label: 'VENDAS',
      };
    case 'research_office':
      return {
        x: wing1X + 6.44,
        y: 5.96,
        w: 2.78,
        d: 1.8,
        h: 2.02,
        doorX: wing1X + 7.72,
        doorY: 7.86,
        wallTop: '#4a6b7d',
        wallRight: '#334d5c',
        wallLeft: '#233845',
        accent: '#67e8f9',
        sign: 'PESQUISA',
        label: 'PESQUISAS',
      };
    case 'warehouse': {
      const baseX = sameTypeIndex === 0 ? wing1X + 0.28 : wing2X + 0.28;
      const w = sameTypeIndex === 0 ? 3.04 : 2.9;
      return {
        x: baseX,
        y: 8.02,
        w,
        d: 1.72,
        h: 2.24,
        doorX: baseX + w * 0.5,
        doorY: 9.84,
        wallTop: '#76634b',
        wallRight: '#574835',
        wallLeft: '#403425',
        accent: '#d6b078',
        sign: 'ESTOQUE',
        label: sameTypeIndex === 0 ? 'ALMOXARIFADO' : 'ALMOXARIFADO 2',
      };
    }
    case 'loading_dock': {
      const baseX = sameTypeIndex === 0 ? wing1X + 3.54 : wing2X + 3.4;
      const w = sameTypeIndex === 0 ? 2.76 : 2.66;
      return {
        x: baseX,
        y: 8.02,
        w,
        d: 1.72,
        h: 2.02,
        doorX: baseX + w * 0.5,
        doorY: 9.84,
        wallTop: '#5f6a78',
        wallRight: '#454f5b',
        wallLeft: '#313943',
        accent: '#eba030',
        sign: 'DOCA',
        label: sameTypeIndex === 0 ? 'DOCA DE CARGA' : 'DOCA DE CARGA 2',
      };
    }
    case 'quality_lab':
      return {
        x: wing1X + 6.52,
        y: 8.02,
        w: 2.7,
        d: 1.72,
        h: 1.9,
        doorX: wing1X + 7.8,
        doorY: 9.84,
        wallTop: '#457063',
        wallRight: '#315449',
        wallLeft: '#233d35',
        accent: '#6ee7b7',
        sign: 'QUALIDADE',
        label: 'QUALIDADE',
      };
    case 'rd_lab':
      return {
        x: wing2X + 0.28,
        y: 5.96,
        w: 3.44,
        d: 1.8,
        h: 2.36,
        doorX: wing2X + 1.85,
        doorY: 7.86,
        wallTop: '#4f6482',
        wallRight: '#374861',
        wallLeft: '#263447',
        accent: '#a78bfa',
        sign: 'CENTRO P&D',
        label: 'LABORATÓRIO P&D',
      };
    case 'training_center':
      return {
        x: wing2X + 3.94,
        y: 5.96,
        w: 2.82,
        d: 1.8,
        h: 2.08,
        doorX: wing2X + 5.25,
        doorY: 7.86,
        wallTop: '#7c6a4a',
        wallRight: '#5c4e36',
        wallLeft: '#433826',
        accent: '#f2cb79',
        sign: 'TREINO',
        label: 'TREINAMENTO',
      };
    case 'marketing_office':
      return {
        x: wing2X + 6.98,
        y: 5.96,
        w: 2.26,
        d: 1.8,
        h: 2.08,
        doorX: wing2X + 8.05,
        doorY: 7.86,
        wallTop: '#73577b',
        wallRight: '#553f5c',
        wallLeft: '#3d2c42',
        accent: '#f0abfc',
        sign: 'MARCA',
        label: 'MARKETING',
      };
    case 'recreation_area':
      return {
        x: wing2X + 6.28,
        y: 8.02,
        w: 2.96,
        d: 1.72,
        h: 1.45,
        doorX: wing2X + 7.7,
        doorY: 7.9,
        wallTop: '#487562',
        wallRight: '#345849',
        wallLeft: '#254035',
        accent: '#86efac',
        sign: 'LAZER',
        label: 'ÁREA DE LAZER',
      };
  }
}

// ---------------------------------------------------------------------------
// Estruturas provisórias (oficina, almoxarifado e expedição no chão de fábrica)
// ---------------------------------------------------------------------------

export type ProvisionalZoneId =
  | 'warehouse_provisional'
  | 'workshop_provisional'
  | 'dispatch_provisional'
  | 'line_stock';

export interface ProvisionalZone {
  id: ProvisionalZoneId;
  label: string;
  rect: WorldRect;
  /** Facility definitiva que substitui a área provisória (null = nunca substituída) */
  replacedBy: FacilityType | null;
  /** true enquanto a estrutura provisória ocupa o espaço */
  active: boolean;
  /** Estoque de linha junto à primeira máquina: permanece mesmo após a construção do setor */
  persistent: boolean;
}

export interface ProvisionalMigration {
  warehouseMigrated: boolean;
  workshopMigrated: boolean;
  dispatchMigrated: boolean;
}

/** Fonte única de verdade da migração provisório → definitivo. */
export function getProvisionalMigration(management: {
  expansionLevel: number;
  facilities: FacilityState[];
}): ProvisionalMigration {
  const hasOperational = (type: FacilityType) =>
    management.facilities.some((f) => f.type === type && f.constructionRemainingMin <= 0);
  const grown = management.expansionLevel >= 1;
  return {
    warehouseMigrated: grown || hasOperational('warehouse'),
    workshopMigrated: grown || hasOperational('spare_machine'),
    dispatchMigrated: grown || hasOperational('loading_dock'),
  };
}

export function getProvisionalZones(management: {
  expansionLevel: number;
  facilities: FacilityState[];
}): ProvisionalZone[] {
  const m = getProvisionalMigration(management);
  return [
    {
      id: 'warehouse_provisional',
      label: 'Almoxarifado provisório',
      rect: { x: 0.12, y: 0.3, w: 1.03, d: 2.05 },
      replacedBy: 'warehouse',
      active: !m.warehouseMigrated,
      persistent: false,
    },
    {
      id: 'workshop_provisional',
      label: 'Oficina provisória',
      rect: { x: 10.05, y: 0.5, w: 1.7, d: 1.5 },
      replacedBy: 'spare_machine',
      active: !m.workshopMigrated,
      persistent: false,
    },
    {
      id: 'dispatch_provisional',
      label: 'Expedição provisória',
      rect: { x: 9.75, y: 6.6, w: 1.45, d: 1.6 },
      replacedBy: 'loading_dock',
      active: !m.dispatchMigrated,
      persistent: false,
    },
    {
      id: 'line_stock',
      label: 'Estoque de linha (Prensa)',
      rect: { x: 0.24, y: 2.35, w: 0.98, d: 1.1 },
      replacedBy: null,
      active: true,
      persistent: true,
    },
  ];
}

/** Retângulos do galpão inicial liberados após a construção dos setores definitivos. */
export function getFreedStarterRects(management: {
  expansionLevel: number;
  facilities: FacilityState[];
}): WorldRect[] {
  return getProvisionalZones(management)
    .filter((z) => !z.active && !z.persistent)
    .map((z) => z.rect);
}

export function rectsOverlap(a: WorldRect, b: WorldRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.d && a.y + a.d > b.y;
}
