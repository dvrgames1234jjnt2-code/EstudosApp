export type GamePhase =
  | 'TITLE'
  | 'PLAYING'
  | 'PAUSED'
  | 'VICTORY'
  | 'GAME_OVER';

export type MapId = 'meadow' | 'bridge' | 'canyon';
export type DifficultyId = 'normal' | 'hard';
export type OrientationMode = 'landscape' | 'portrait';

export type TowerType = 'archer' | 'cannon' | 'frost' | 'lightning';
export type TargetMode = 'first' | 'strong' | 'fast';

export type EnemyType = 'branco' | 'pegadinha' | 'decoreba' | 'esquecido' | 'boss';

export interface GridPoint {
  col: number;
  row: number;
}

export interface TowerSpec {
  type: TowerType;
  name: string;
  shortName: string;
  role: string;
  cost: number;
  color: string;
  accent: string;
  rangeTiles: number;
  fireRate: number; // shots per second
  damage: number;
  splashTiles: number;
  slowFactor: number; // 0 = no slow, 0.42 = 42% slower
  slowDuration: number;
  chainCount: number; // >1 for lightning
  projectileSpeed: number; // tiles per second
  upgradeCosts: [number, number]; // to lv2, to lv3
}

export const TOWER_SPECS: Record<TowerType, TowerSpec> = {
  archer: {
    type: 'archer',
    name: 'Arqueiro',
    shortName: 'Arq.',
    role: 'Rápido e longo alcance',
    cost: 50,
    color: '#c98e46',
    accent: '#f5d07a',
    rangeTiles: 3.1,
    fireRate: 1.55,
    damage: 18,
    splashTiles: 0,
    slowFactor: 0,
    slowDuration: 0,
    chainCount: 1,
    projectileSpeed: 9.5,
    upgradeCosts: [55, 90],
  },
  frost: {
    type: 'frost',
    name: 'Torre de Gelo',
    shortName: 'Gelo',
    role: 'Atrasa inimigos',
    cost: 70,
    color: '#4ea8de',
    accent: '#d6f5ff',
    rangeTiles: 2.65,
    fireRate: 0.92,
    damage: 12,
    splashTiles: 0.9,
    slowFactor: 0.44,
    slowDuration: 2.4,
    chainCount: 1,
    projectileSpeed: 7.4,
    upgradeCosts: [65, 105],
  },
  cannon: {
    type: 'cannon',
    name: 'Canhão',
    shortName: 'Canh.',
    role: 'Dano em área',
    cost: 85,
    color: '#737985',
    accent: '#ff9248',
    rangeTiles: 2.45,
    fireRate: 0.62,
    damage: 44,
    splashTiles: 1.25,
    slowFactor: 0,
    slowDuration: 0,
    chainCount: 1,
    projectileSpeed: 5.8,
    upgradeCosts: [75, 120],
  },
  lightning: {
    type: 'lightning',
    name: 'Obelisco Raio',
    shortName: 'Raio',
    role: 'Choque em cadeia',
    cost: 120,
    color: '#b07cff',
    accent: '#fff2a6',
    rangeTiles: 2.95,
    fireRate: 0.78,
    damage: 34,
    splashTiles: 0,
    slowFactor: 0,
    slowDuration: 0,
    chainCount: 3,
    projectileSpeed: 20,
    upgradeCosts: [95, 145],
  },
};

export const TOWER_ORDER: TowerType[] = ['archer', 'frost', 'cannon', 'lightning'];

export interface EnemySpec {
  type: EnemyType;
  label: string;
  hp: number;
  speed: number; // tiles per second
  reward: number;
  castleDamage: number;
  armor: number; // flat reduction (lightning ignores)
  radius: number; // fraction of tile
  accent: string;
}

export const ENEMY_SPECS: Record<EnemyType, EnemySpec> = {
  branco: {
    type: 'branco',
    label: 'Slime Branco',
    hp: 46,
    speed: 1.32,
    reward: 9,
    castleDamage: 1,
    armor: 0,
    radius: 0.28,
    accent: '#90e0ef',
  },
  pegadinha: {
    type: 'pegadinha',
    label: 'Goblin Pegadinha',
    hp: 78,
    speed: 1.56,
    reward: 13,
    castleDamage: 1,
    armor: 1,
    radius: 0.3,
    accent: '#52b788',
  },
  decoreba: {
    type: 'decoreba',
    label: 'Golem Decoreba',
    hp: 195,
    speed: 0.78,
    reward: 20,
    castleDamage: 2,
    armor: 5,
    radius: 0.36,
    accent: '#94a3b8',
  },
  esquecido: {
    type: 'esquecido',
    label: 'Vulto Esquecido',
    hp: 105,
    speed: 1.92,
    reward: 16,
    castleDamage: 1,
    armor: 2,
    radius: 0.29,
    accent: '#c77dff',
  },
  boss: {
    type: 'boss',
    label: 'Rei da Prova',
    hp: 580,
    speed: 0.72,
    reward: 65,
    castleDamage: 4,
    armor: 6,
    radius: 0.44,
    accent: '#f94144',
  },
};

export interface TowerEntity {
  id: number;
  type: TowerType;
  col: number;
  row: number;
  level: 1 | 2 | 3;
  cooldown: number;
  angle: number;
  recoil: number; // 0..1
  targetMode: TargetMode;
  totalSpent: number;
  kills: number;
  flash: number;
}

export interface EnemyEntity {
  id: number;
  type: EnemyType;
  x: number; // tile float coordinates (center = col + 0.5)
  y: number;
  waypointIndex: number;
  progress: number; // total tiles traveled
  hp: number;
  maxHp: number;
  speed: number;
  reward: number;
  castleDamage: number;
  armor: number;
  slowTimer: number;
  slowFactor: number;
  hitFlash: number;
  wobblePhase: number;
  dead: boolean;
}

export interface ProjectileEntity {
  id: number;
  type: 'arrow' | 'cannon' | 'frost';
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetId: number;
  targetX: number;
  targetY: number;
  progress: number; // 0..1 for arc cannonball
  duration: number;
  damage: number;
  splashTiles: number;
  slowFactor: number;
  slowDuration: number;
  sourceTowerId: number;
  angle: number;
}

export interface LightningArc {
  points: { x: number; y: number }[];
  life: number;
  maxLife: number;
  color: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface SpawnEvent {
  type: EnemyType;
  delay: number;
}

export interface DecorItem {
  col: number;
  row: number;
  kind: 'tree' | 'pine' | 'bush' | 'rock' | 'flower_y' | 'flower_r' | 'stump' | 'cactus' | 'palm' | 'ruin';
}

export interface MapLayout {
  cols: number;
  rows: number;
  waypoints: GridPoint[]; // includes spawn (first) and castle (last)
  waterTiles?: GridPoint[];
  decor: DecorItem[];
  pads: GridPoint[];
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  theme: 'meadow' | 'river' | 'desert';
  landscape: MapLayout;
  portrait: MapLayout;
}

export function getTowerStats(type: TowerType, level: 1 | 2 | 3) {
  const base = TOWER_SPECS[type];
  const dmgMult = level === 1 ? 1 : level === 2 ? 1.58 : 2.38;
  const rateMult = level === 1 ? 1 : level === 2 ? 1.15 : 1.32;
  const rangeBonus = level === 1 ? 0 : level === 2 ? 0.35 : 0.7;
  const splashBonus = base.splashTiles > 0 ? (level - 1) * 0.25 : 0;
  const slowBonus = base.slowFactor > 0 ? (level - 1) * 0.08 : 0;
  const chainBonus = base.chainCount > 1 ? level - 1 : 0;

  return {
    damage: Math.round(base.damage * dmgMult),
    fireRate: Number((base.fireRate * rateMult).toFixed(2)),
    rangeTiles: Number((base.rangeTiles + rangeBonus).toFixed(2)),
    splashTiles: Number((base.splashTiles + splashBonus).toFixed(2)),
    slowFactor: Math.min(0.66, base.slowFactor + slowBonus),
    slowDuration: base.slowDuration + (level - 1) * 0.6,
    chainCount: base.chainCount + chainBonus,
    upgradeCost: level < 3 ? base.upgradeCosts[level - 1] : null,
  };
}

export interface WaveDefinition {
  wave: number;
  isBossWave: boolean;
  label: string;
  events: SpawnEvent[];
}
