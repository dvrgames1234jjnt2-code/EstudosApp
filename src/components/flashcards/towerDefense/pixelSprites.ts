import type { EnemyType, MapDefinition, TowerType } from './types';

export const TILE = 24;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

function drawMatrix(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  palette: Record<string, string>,
  ox = 0,
  oy = 0,
  scale = 1
) {
  for (let y = 0; y < rows.length; y += 1) {
    const row = rows[y];
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
      }
    }
  }
}

export interface SpriteBank {
  ground: Record<MapDefinition['theme'], HTMLCanvasElement[]>;
  path: Record<MapDefinition['theme'], HTMLCanvasElement[]>;
  water: HTMLCanvasElement[];
  bridgeH: HTMLCanvasElement;
  bridgeV: HTMLCanvasElement;
  pad: Record<MapDefinition['theme'], HTMLCanvasElement>;
  portal: HTMLCanvasElement[];
  castle: HTMLCanvasElement[];
  decor: Record<string, HTMLCanvasElement>;
  towers: Record<TowerType, Record<1 | 2 | 3, HTMLCanvasElement>>;
  towerIcons: Record<TowerType, string>;
  enemies: Record<EnemyType, HTMLCanvasElement[]>;
}

function buildGroundTiles(theme: MapDefinition['theme']): HTMLCanvasElement[] {
  const palettes = {
    meadow: { base: '#4c9442', alt: '#44863b', hi: '#61ad52', sh: '#376f30', speck: '#70bf5f' },
    river: { base: '#488d4f', alt: '#3f7f46', hi: '#5aa660', sh: '#326638', speck: '#72bf74' },
    desert: { base: '#d9b574', alt: '#cea867', hi: '#e8c98a', sh: '#b89050', speck: '#f2dba6' },
  };
  const pal = palettes[theme];
  const variants: HTMLCanvasElement[] = [];

  for (let v = 0; v < 4; v += 1) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 0, 0, TILE, TILE, pal.base);

    // Subtle checker-pixel grain
    for (let y = 0; y < TILE; y += 2) {
      for (let x = 0; x < TILE; x += 2) {
        const h = ((x * 37 + y * 17 + v * 53) & 15);
        if (h === 0) px(ctx, x, y, 2, 2, pal.alt);
        else if (h === 1) px(ctx, x, y, 1, 1, pal.sh);
        else if (h === 2) px(ctx, x, y, 1, 1, pal.hi);
      }
    }

    // Little grass tufts or sand ripples
    if (theme === 'desert') {
      px(ctx, 3 + v * 2, 6, 7, 1, pal.sh);
      px(ctx, 4 + v * 2, 7, 5, 1, pal.hi);
      px(ctx, 11 - v, 17, 6, 1, pal.sh);
      if (v % 2 === 0) px(ctx, 15, 10, 2, 1, pal.speck);
    } else {
      const tx = (v * 7 + 4) % 16;
      const ty = (v * 9 + 5) % 16;
      px(ctx, tx, ty + 2, 1, 2, pal.sh);
      px(ctx, tx + 1, ty + 1, 1, 3, pal.hi);
      px(ctx, tx + 2, ty + 2, 1, 2, pal.speck);
      px(ctx, (tx + 10) % 20, (ty + 11) % 20, 1, 2, pal.alt);
      if (v === 2) {
        px(ctx, 16, 6, 1, 1, '#fff3b0');
        px(ctx, 17, 6, 1, 1, '#f4a261');
      }
    }
    variants.push(c);
  }
  return variants;
}

function buildPathTiles(theme: MapDefinition['theme']): HTMLCanvasElement[] {
  const palettes = {
    meadow: { base: '#c7a265', alt: '#ba9355', hi: '#d9ba80', sh: '#8c6936', stone: '#a68757' },
    river: { base: '#c2a67a', alt: '#b39568', hi: '#d8be92', sh: '#7e6642', stone: '#9f8a69' },
    desert: { base: '#9e6b43', alt: '#8f5e39', hi: '#b58056', sh: '#5e3c23', stone: '#7a4f30' },
  };
  const pal = palettes[theme];
  const variants: HTMLCanvasElement[] = [];

  for (let v = 0; v < 3; v += 1) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 0, 0, TILE, TILE, pal.base);
    for (let i = 0; i < 18; i += 1) {
      const rx = (i * 11 + v * 7) % (TILE - 2);
      const ry = (i * 13 + v * 5) % (TILE - 2);
      px(ctx, rx, ry, i % 3 === 0 ? 2 : 1, 1, i % 2 === 0 ? pal.alt : pal.hi);
    }
    // Small cobblestones
    const sx = 4 + v * 3;
    const sy = 5 + v * 4;
    px(ctx, sx, sy, 4, 3, pal.sh);
    px(ctx, sx, sy, 3, 2, pal.stone);
    px(ctx, sx + 1, sy, 1, 1, pal.hi);

    const sx2 = (sx + 10) % 18;
    const sy2 = (sy + 11) % 18;
    px(ctx, sx2, sy2, 3, 2, pal.sh);
    px(ctx, sx2, sy2, 2, 1, pal.stone);
    variants.push(c);
  }
  return variants;
}

function buildWaterTiles(): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  for (let f = 0; f < 2; f += 1) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 0, 0, TILE, TILE, '#2b6cb0');
    px(ctx, 0, 0, TILE, 2, '#245c99');
    for (let y = 2; y < TILE; y += 5) {
      const shift = (f * 5 + y) % 10;
      px(ctx, shift, y, 6, 1, '#4ea8de');
      px(ctx, (shift + 11) % 19, y + 2, 4, 1, '#90e0ef');
      px(ctx, (shift + 3) % 19, y + 3, 5, 1, '#23558c');
    }
    frames.push(c);
  }
  return frames;
}

function buildBridge(horizontal: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE, TILE);
  // Base shadow
  px(ctx, 0, 0, TILE, TILE, '#204d7d');
  if (horizontal) {
    px(ctx, 0, 2, TILE, TILE - 4, '#5c3c24');
    px(ctx, 0, 4, TILE, TILE - 8, '#8d623e');
    for (let x = 0; x < TILE; x += 4) {
      px(ctx, x, 4, 1, TILE - 8, '#5c3c24');
      px(ctx, x + 1, 5, 2, 1, '#b58458');
    }
    // Railings
    px(ctx, 0, 1, TILE, 3, '#6e472b');
    px(ctx, 0, 2, TILE, 1, '#c29263');
    px(ctx, 0, TILE - 4, TILE, 3, '#4f331d');
    px(ctx, 0, TILE - 3, TILE, 1, '#9c6f44');
    // Posts
    px(ctx, 1, 0, 3, 4, '#3d2514');
    px(ctx, 10, 0, 3, 4, '#3d2514');
    px(ctx, 20, 0, 3, 4, '#3d2514');
    px(ctx, 1, TILE - 4, 3, 4, '#3d2514');
    px(ctx, 10, TILE - 4, 3, 4, '#3d2514');
    px(ctx, 20, TILE - 4, 3, 4, '#3d2514');
  } else {
    px(ctx, 2, 0, TILE - 4, TILE, '#5c3c24');
    px(ctx, 4, 0, TILE - 8, TILE, '#8d623e');
    for (let y = 0; y < TILE; y += 4) {
      px(ctx, 4, y, TILE - 8, 1, '#5c3c24');
      px(ctx, 5, y + 1, 2, 1, '#b58458');
    }
    px(ctx, 1, 0, 3, TILE, '#6e472b');
    px(ctx, 2, 0, 1, TILE, '#c29263');
    px(ctx, TILE - 4, 0, 3, TILE, '#4f331d');
    px(ctx, TILE - 3, 0, 1, TILE, '#9c6f44');
    px(ctx, 0, 1, 4, 3, '#3d2514');
    px(ctx, 0, 10, 4, 3, '#3d2514');
    px(ctx, 0, 20, 4, 3, '#3d2514');
    px(ctx, TILE - 4, 1, 4, 3, '#3d2514');
    px(ctx, TILE - 4, 10, 4, 3, '#3d2514');
    px(ctx, TILE - 4, 20, 4, 3, '#3d2514');
  }
  return c;
}

function buildPad(theme: MapDefinition['theme']): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(TILE, TILE);
  const frame = theme === 'desert' ? '#9e7540' : '#315e2a';
  const inner = theme === 'desert' ? '#e7c98e' : '#6cb359';
  const edge = theme === 'desert' ? '#f5e2ba' : '#8fd179';

  // Inner raised stone/grass build foundation
  px(ctx, 2, 2, 20, 20, frame);
  px(ctx, 3, 3, 18, 18, inner);
  px(ctx, 3, 3, 18, 1, edge);
  px(ctx, 3, 3, 1, 18, edge);

  // Subtle corner stone brackets (pixel crisp affordance)
  const corners = [
    [2, 2], [18, 2], [2, 18], [18, 18],
  ];
  for (const [cx, cy] of corners) {
    px(ctx, cx, cy, 4, 4, '#2d3748');
    px(ctx, cx + 1, cy + 1, 2, 2, '#cbd5e1');
  }

  // Tiny center hammer/plus mark
  px(ctx, 11, 9, 2, 6, theme === 'desert' ? '#c09356' : '#539444');
  px(ctx, 9, 11, 6, 2, theme === 'desert' ? '#c09356' : '#539444');
  return c;
}

function buildPortal(): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  for (let f = 0; f < 2; f += 1) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    // Stone rune arch
    px(ctx, 2, 3, 20, 19, '#1f1b24');
    px(ctx, 3, 4, 18, 18, '#3f384a');
    px(ctx, 4, 2, 16, 4, '#544a63');
    px(ctx, 5, 2, 14, 1, '#796b8c');
    // Arch interior swirling void
    px(ctx, 6, 7, 12, 15, '#170f26');
    px(ctx, 7, 8, 10, 13, '#3c1659');
    if (f === 0) {
      px(ctx, 8, 10, 8, 8, '#7b2cbf');
      px(ctx, 10, 11, 4, 5, '#e0aaff');
      px(ctx, 11, 13, 2, 2, '#ffffff');
      px(ctx, 4, 9, 1, 2, '#ff6b6b');
      px(ctx, 19, 14, 1, 2, '#c77dff');
    } else {
      px(ctx, 9, 9, 6, 9, '#9d4edd');
      px(ctx, 10, 12, 4, 4, '#f3d5ff');
      px(ctx, 11, 12, 2, 2, '#ffd166');
      px(ctx, 4, 13, 1, 2, '#c77dff');
      px(ctx, 19, 9, 1, 2, '#ff6b6b');
    }
    // Rune ground glow
    px(ctx, 5, 21, 14, 2, f === 0 ? '#7b2cbf' : '#9d4edd');
    frames.push(c);
  }
  return frames;
}

function buildCastle(): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  for (let f = 0; f < 2; f += 1) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    // Ground shadow
    px(ctx, 1, 20, 22, 3, 'rgba(0,0,0,0.28)');
    // Main stone keep
    px(ctx, 2, 8, 20, 14, '#242936');
    px(ctx, 3, 9, 18, 12, '#adb5bd');
    px(ctx, 3, 9, 18, 2, '#dee2e6');
    px(ctx, 17, 9, 4, 12, '#868e96');
    // Side towers
    px(ctx, 1, 5, 6, 17, '#242936');
    px(ctx, 2, 6, 4, 15, '#ced4da');
    px(ctx, 17, 5, 6, 17, '#242936');
    px(ctx, 18, 6, 4, 15, '#868e96');
    // Battlements
    px(ctx, 1, 3, 2, 3, '#242936');
    px(ctx, 4, 3, 3, 3, '#242936');
    px(ctx, 2, 4, 1, 2, '#e9ecef');
    px(ctx, 5, 4, 1, 2, '#ced4da');
    px(ctx, 9, 6, 2, 3, '#242936');
    px(ctx, 13, 6, 2, 3, '#242936');
    px(ctx, 10, 7, 1, 2, '#e9ecef');
    px(ctx, 14, 7, 1, 2, '#e9ecef');
    px(ctx, 17, 3, 2, 3, '#242936');
    px(ctx, 20, 3, 3, 3, '#242936');
    px(ctx, 18, 4, 1, 2, '#ced4da');
    px(ctx, 21, 4, 1, 2, '#adb5bd');
    // Roofs
    px(ctx, 2, 2, 4, 2, '#c1121f');
    px(ctx, 3, 1, 2, 1, '#e63946');
    px(ctx, 18, 2, 4, 2, '#9b111e');
    px(ctx, 19, 1, 2, 1, '#c1121f');
    // Wooden arched gate
    px(ctx, 9, 14, 6, 8, '#2b1b12');
    px(ctx, 10, 13, 4, 9, '#6c4123');
    px(ctx, 11, 13, 1, 9, '#8c5630');
    px(ctx, 13, 17, 1, 1, '#ffd166');
    // Warm torch lights
    px(ctx, 7, 15, 1, 2, '#4a2e19');
    px(ctx, 7, 14, 1, 1, f === 0 ? '#ffd166' : '#ff8c42');
    px(ctx, 16, 15, 1, 2, '#4a2e19');
    px(ctx, 16, 14, 1, 1, f === 0 ? '#ff8c42' : '#ffd166');
    // Center flagpole + waving crimson banner
    px(ctx, 11, 0, 1, 8, '#242936');
    if (f === 0) {
      px(ctx, 12, 0, 6, 3, '#e63946');
      px(ctx, 13, 1, 2, 1, '#ffd166');
      px(ctx, 17, 2, 2, 1, '#c1121f');
    } else {
      px(ctx, 12, 1, 6, 3, '#e63946');
      px(ctx, 13, 2, 2, 1, '#ffd166');
      px(ctx, 17, 0, 2, 2, '#c1121f');
    }
    frames.push(c);
  }
  return frames;
}

function buildDecorSprites(): Record<string, HTMLCanvasElement> {
  const sprites: Record<string, HTMLCanvasElement> = {};

  // Oak tree
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 5, 19, 14, 3, 'rgba(0,0,0,0.22)');
    px(ctx, 10, 14, 4, 7, '#4a2f1d');
    px(ctx, 11, 14, 2, 6, '#7a4d2f');
    px(ctx, 4, 5, 16, 10, '#1e4620');
    px(ctx, 6, 3, 12, 11, '#2d6a30');
    px(ctx, 5, 6, 14, 7, '#3b8c3f');
    px(ctx, 7, 4, 8, 5, '#59b552');
    px(ctx, 8, 5, 4, 2, '#84d975');
    px(ctx, 15, 10, 2, 2, '#245226');
    sprites.tree = c;
  }

  // Pine tree
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 6, 19, 12, 3, 'rgba(0,0,0,0.22)');
    px(ctx, 10, 16, 4, 5, '#472c1b');
    px(ctx, 11, 16, 2, 4, '#6b4228');
    px(ctx, 4, 13, 16, 4, '#1a3c29');
    px(ctx, 6, 9, 12, 5, '#225236');
    px(ctx, 8, 5, 8, 5, '#2d6e47');
    px(ctx, 10, 2, 4, 4, '#3d8f5d');
    px(ctx, 11, 3, 2, 2, '#5cb87e');
    px(ctx, 7, 10, 5, 2, '#3d8f5d');
    px(ctx, 5, 14, 6, 1, '#2d6e47');
    sprites.pine = c;
  }

  // Bush
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 5, 16, 14, 3, 'rgba(0,0,0,0.18)');
    px(ctx, 5, 11, 14, 7, '#1f4d22');
    px(ctx, 7, 9, 10, 7, '#2f7533');
    px(ctx, 8, 10, 7, 4, '#4ca34c');
    px(ctx, 10, 12, 1, 1, '#e63946');
    px(ctx, 14, 13, 1, 1, '#e63946');
    px(ctx, 8, 14, 1, 1, '#ffd166');
    sprites.bush = c;
  }

  // Rock
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 5, 17, 14, 3, 'rgba(0,0,0,0.2)');
    px(ctx, 5, 11, 14, 7, '#343a40');
    px(ctx, 6, 9, 11, 8, '#6c757d');
    px(ctx, 7, 10, 7, 4, '#adb5bd');
    px(ctx, 8, 10, 3, 2, '#dee2e6');
    px(ctx, 14, 14, 3, 3, '#495057');
    sprites.rock = c;
  }

  // Flowers
  for (const [key, petal] of [['flower_y', '#ffd166'], ['flower_r', '#ff6b6b']] as const) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 8, 14, 1, 4, '#2d6a30');
    px(ctx, 7, 12, 3, 3, petal);
    px(ctx, 8, 13, 1, 1, '#fff3b0');
    px(ctx, 15, 11, 1, 4, '#2d6a30');
    px(ctx, 14, 9, 3, 3, petal);
    px(ctx, 15, 10, 1, 1, '#fff3b0');
    sprites[key] = c;
  }

  // Stump
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 6, 16, 12, 3, 'rgba(0,0,0,0.18)');
    px(ctx, 7, 12, 10, 6, '#4a2f1d');
    px(ctx, 8, 13, 8, 4, '#7a4d2f');
    px(ctx, 7, 11, 10, 3, '#c79a6b');
    px(ctx, 9, 12, 6, 1, '#8c6239');
    sprites.stump = c;
  }

  // Cactus
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 8, 18, 8, 3, 'rgba(0,0,0,0.18)');
    px(ctx, 10, 5, 4, 15, '#1d4d2c');
    px(ctx, 11, 6, 2, 13, '#3c8c4c');
    px(ctx, 11, 6, 1, 12, '#61b86d');
    px(ctx, 6, 10, 4, 3, '#2d6e3e');
    px(ctx, 6, 8, 3, 4, '#3c8c4c');
    px(ctx, 14, 12, 4, 3, '#2d6e3e');
    px(ctx, 15, 9, 3, 5, '#3c8c4c');
    sprites.cactus = c;
  }

  // Palm
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 6, 19, 12, 2, 'rgba(0,0,0,0.18)');
    px(ctx, 11, 10, 3, 10, '#6e472b');
    px(ctx, 12, 11, 1, 8, '#b58458');
    px(ctx, 4, 6, 16, 4, '#2f7a38');
    px(ctx, 6, 4, 12, 4, '#4ca34c');
    px(ctx, 3, 9, 5, 2, '#225929');
    px(ctx, 16, 9, 5, 2, '#225929');
    sprites.palm = c;
  }

  // Ancient ruin pillar
  {
    const [c, ctx] = makeCanvas(TILE, TILE);
    px(ctx, 5, 18, 14, 3, 'rgba(0,0,0,0.2)');
    px(ctx, 6, 15, 12, 4, '#495057');
    px(ctx, 7, 16, 10, 2, '#adb5bd');
    px(ctx, 8, 7, 5, 9, '#495057');
    px(ctx, 9, 8, 3, 7, '#ced4da');
    px(ctx, 14, 11, 4, 5, '#495057');
    px(ctx, 15, 12, 2, 3, '#adb5bd');
    px(ctx, 9, 11, 2, 2, '#4ea84f'); // moss
    sprites.ruin = c;
  }

  return sprites;
}

function drawTowerLevelStars(ctx: CanvasRenderingContext2D, level: 1 | 2 | 3) {
  if (level === 1) return;
  const count = level === 2 ? 1 : 2;
  const startX = level === 2 ? 11 : 9;
  for (let i = 0; i < count; i += 1) {
    px(ctx, startX + i * 4, 19, 3, 3, '#3b2400');
    px(ctx, startX + i * 4 + 1, 20, 1, 1, '#ffd166');
  }
}

function buildTowerSprites(): Record<TowerType, Record<1 | 2 | 3, HTMLCanvasElement>> {
  const out = {} as Record<TowerType, Record<1 | 2 | 3, HTMLCanvasElement>>;
  const levels: (1 | 2 | 3)[] = [1, 2, 3];

  // ARCHER TOWER
  out.archer = {} as Record<1 | 2 | 3, HTMLCanvasElement>;
  for (const lv of levels) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const roof = lv === 1 ? '#b8502c' : lv === 2 ? '#1d4ed8' : '#d97706';
    const roofHi = lv === 1 ? '#e07a5f' : lv === 2 ? '#60a5fa' : '#fcd34d';
    const wall = lv === 1 ? '#9c6f44' : lv === 2 ? '#cbd5e1' : '#e2e8f0';
    const wallSh = lv === 1 ? '#6e472b' : lv === 2 ? '#64748b' : '#94a3b8';

    px(ctx, 4, 19, 16, 4, 'rgba(0,0,0,0.28)');
    // Base tower structure
    px(ctx, 5, 10, 14, 11, '#1e1e24');
    px(ctx, 6, 11, 12, 9, wall);
    px(ctx, 14, 11, 4, 9, wallSh);
    // Battlements
    px(ctx, 4, 7, 16, 5, '#1e1e24');
    px(ctx, 5, 8, 14, 3, wall);
    // Roof peak
    px(ctx, 5, 4, 14, 4, '#1e1e24');
    px(ctx, 6, 5, 12, 2, roof);
    px(ctx, 7, 3, 10, 2, roof);
    px(ctx, 9, 1, 6, 2, roofHi);
    // Archer hood + bow silhouette
    px(ctx, 10, 12, 4, 3, '#1e293b');
    px(ctx, 11, 13, 2, 2, '#f4c095');
    px(ctx, 10, 11, 4, 1, lv === 3 ? '#fbbf24' : '#38a169');
    // Arrow slit
    px(ctx, 8, 16, 2, 3, '#1e1e24');
    px(ctx, 14, 16, 2, 3, '#1e1e24');
    drawTowerLevelStars(ctx, lv);
    out.archer[lv] = c;
  }

  // FROST TOWER
  out.frost = {} as Record<1 | 2 | 3, HTMLCanvasElement>;
  for (const lv of levels) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const crystal = lv === 1 ? '#4ea8de' : lv === 2 ? '#38bdf8' : '#7dd3fc';
    const crystalHi = lv === 1 ? '#caf0f8' : lv === 2 ? '#e0f2fe' : '#ffffff';
    const stone = lv === 1 ? '#64748b' : lv === 2 ? '#475569' : '#334155';

    px(ctx, 4, 19, 16, 4, 'rgba(0,0,0,0.28)');
    px(ctx, 4, 13, 16, 8, '#1e293b');
    px(ctx, 5, 14, 14, 6, stone);
    px(ctx, 5, 14, 14, 1, '#94a3b8');
    // Frost crystal spire
    px(ctx, 7, 6, 10, 9, '#0f2d47');
    px(ctx, 8, 5, 8, 9, crystal);
    px(ctx, 10, 2, 4, 4, crystal);
    px(ctx, 9, 6, 3, 6, crystalHi);
    px(ctx, 11, 3, 2, 3, '#ffffff');
    if (lv >= 2) {
      px(ctx, 4, 8, 3, 6, crystal);
      px(ctx, 5, 9, 1, 3, crystalHi);
      px(ctx, 17, 8, 3, 6, crystal);
      px(ctx, 18, 9, 1, 3, crystalHi);
    }
    if (lv === 3) {
      px(ctx, 10, 0, 4, 2, '#ffffff');
      px(ctx, 3, 11, 2, 2, '#e0f2fe');
      px(ctx, 19, 11, 2, 2, '#e0f2fe');
    }
    drawTowerLevelStars(ctx, lv);
    out.frost[lv] = c;
  }

  // CANNON TOWER
  out.cannon = {} as Record<1 | 2 | 3, HTMLCanvasElement>;
  for (const lv of levels) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const body = lv === 1 ? '#495057' : lv === 2 ? '#343a40' : '#212529';
    const trim = lv === 1 ? '#adb5bd' : lv === 2 ? '#ff9248' : '#ffd166';

    px(ctx, 3, 19, 18, 4, 'rgba(0,0,0,0.3)');
    // Reinforced stone bunker
    px(ctx, 4, 10, 16, 11, '#1a1d24');
    px(ctx, 5, 11, 14, 9, '#6c757d');
    px(ctx, 5, 11, 14, 2, '#adb5bd');
    px(ctx, 15, 11, 4, 9, '#495057');
    // Iron rivets
    px(ctx, 6, 12, 1, 1, trim);
    px(ctx, 17, 12, 1, 1, trim);
    px(ctx, 6, 18, 1, 1, trim);
    px(ctx, 17, 18, 1, 1, trim);
    // Heavy cannon mount
    px(ctx, 6, 5, 12, 9, '#111317');
    px(ctx, 7, 6, 10, 7, body);
    px(ctx, 8, 7, 8, 2, '#868e96');
    // Barrel mouth facing up-right
    px(ctx, 11, 3, 9, 6, '#111317');
    px(ctx, 12, 4, 7, 4, body);
    px(ctx, 17, 4, 2, 4, trim);
    px(ctx, 12, 5, 4, 1, '#adb5bd');
    // Ember stack
    px(ctx, 6, 14, 3, 3, '#ff6b35');
    px(ctx, 7, 15, 1, 1, '#ffd166');
    drawTowerLevelStars(ctx, lv);
    out.cannon[lv] = c;
  }

  // LIGHTNING OBELISK
  out.lightning = {} as Record<1 | 2 | 3, HTMLCanvasElement>;
  for (const lv of levels) {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const orb = lv === 1 ? '#a855f7' : lv === 2 ? '#c084fc' : '#fde047';
    const core = lv === 3 ? '#ffffff' : '#fef08a';

    px(ctx, 4, 19, 16, 4, 'rgba(0,0,0,0.28)');
    // Pedestal
    px(ctx, 5, 13, 14, 8, '#1e1b2e');
    px(ctx, 6, 14, 12, 6, '#3b3355');
    px(ctx, 6, 14, 12, 1, '#6d5d94');
    // Tall obelisk pillar
    px(ctx, 8, 6, 8, 9, '#1e1b2e');
    px(ctx, 9, 7, 6, 7, '#4c3f70');
    px(ctx, 10, 7, 2, 7, '#7c6aa8');
    // Floating orb
    px(ctx, 8, 1, 8, 6, '#1e1b2e');
    px(ctx, 9, 2, 6, 4, orb);
    px(ctx, 11, 3, 2, 2, core);
    // Lightning side prongs
    px(ctx, 5, 4, 2, 5, lv >= 2 ? '#fde047' : '#94a3b8');
    px(ctx, 17, 4, 2, 5, lv >= 2 ? '#fde047' : '#94a3b8');
    if (lv === 3) {
      px(ctx, 4, 2, 2, 2, '#fef08a');
      px(ctx, 18, 2, 2, 2, '#fef08a');
    }
    drawTowerLevelStars(ctx, lv);
    out.lightning[lv] = c;
  }

  return out;
}

function buildEnemySprites(): Record<EnemyType, HTMLCanvasElement[]> {
  const out = {} as Record<EnemyType, HTMLCanvasElement[]>;

  // 1. Slime Branco (bouncy cute-menacing white/cyan jelly)
  out.branco = [0, 1].map((f) => {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const pal: Record<string, string> = {
      o: '#1a202c',
      w: '#f8fafc',
      b: '#90e0ef',
      s: '#48cae4',
      e: '#0f172a',
    };
    const mat =
      f === 0
        ? [
            '................',
            '......oooo......',
            '....oowwwwoo....',
            '...owwwwwwbbo...',
            '..owwwoowwoobo..',
            '..owwwoowwosbo..',
            '..obwwwwwwssbo..',
            '..osbbssssssso..',
            '...oooooooooo...',
          ]
        : [
            '.....oooooo.....',
            '...oowwwwwwoo...',
            '..owwwwwwwwbbo..',
            '..owwwoowwoobo..',
            '.owwwwoowwosbbo.',
            '.obwwwwwwwwssbo.',
            '.osbbbsssssssso.',
            '..oooooooooooo..',
            '................',
          ];
    px(ctx, 6, 17, 12, 3, 'rgba(0,0,0,0.22)');
    drawMatrix(ctx, mat, pal, 4, f === 0 ? 8 : 9, 1);
    return c;
  });

  // 2. Goblin Pegadinha
  out.pegadinha = [0, 1].map((f) => {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const pal: Record<string, string> = {
      o: '#132018',
      g: '#52b788',
      d: '#2d6a4f',
      h: '#744c2e',
      e: '#ffe66d',
      b: '#403229',
    };
    const mat = [
      '.....oooooo.....',
      '....ohhhhhho....',
      '...ohhhhhhhho...',
      '..oggooooooggo..',
      '..ogoeoggogego..',
      '...oggggggggo...',
      '....oddddddo....',
      '...ohddddddho...',
      f === 0 ? '...obbo..obbo...' : '..obbo....obbo..',
      '...oooo..oooo...',
    ];
    px(ctx, 6, 18, 12, 3, 'rgba(0,0,0,0.24)');
    drawMatrix(ctx, mat, pal, 4, f === 0 ? 6 : 7, 1);
    return c;
  });

  // 3. Golem Decoreba (heavy armored slate giant)
  out.decoreba = [0, 1].map((f) => {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const pal: Record<string, string> = {
      o: '#111827',
      s: '#64748b',
      l: '#94a3b8',
      d: '#334155',
      e: '#ff9f1c',
    };
    const mat = [
      '....oooooooo....',
      '...oolllllloo...',
      '..ollllllllllo..',
      '.osssoessoesoso.',
      '.osssssssssssso.',
      'oosslddddddlssso',
      'odssllllllllssdo',
      'odssddddddddssdo',
      '.oodd.oooo.ddoo.',
      f === 0 ? '..ooo..oo..ooo..' : '...oo..oo..oo...',
      '................',
    ];
    px(ctx, 4, 19, 16, 3, 'rgba(0,0,0,0.3)');
    drawMatrix(ctx, mat, pal, 4, f === 0 ? 6 : 5, 1);
    return c;
  });

  // 4. Vulto Esquecido (floating violet ghost)
  out.esquecido = [0, 1].map((f) => {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const pal: Record<string, string> = {
      o: '#1e0f33',
      p: '#c77dff',
      d: '#7b2cbf',
      w: '#f3d5ff',
      e: '#ff6b6b',
    };
    const mat =
      f === 0
        ? [
            '.....oooooo.....',
            '...ooppppppoo...',
            '..opwwwwwwwwpo..',
            '..opweopppoewpo.',
            '..oppppppppppo..',
            '..odppppppppdo..',
            '..odddppppdddo..',
            '..od.od..do.do..',
            '...o..o..o..o...',
          ]
        : [
            '.....oooooo.....',
            '...ooppppppoo...',
            '..opwwwwwwwwpo..',
            '..opweopppoewpo.',
            '..oppppppppppo..',
            '..odppppppppdo..',
            '..odddppppdddo..',
            '...od..dd..do...',
            '....o..oo..o....',
          ];
    px(ctx, 7, 19, 10, 2, 'rgba(40,0,70,0.28)');
    drawMatrix(ctx, mat, pal, 4, f === 0 ? 5 : 4, 1);
    return c;
  });

  // 5. Boss: Rei da Prova (crowned crimson armored juggernaut)
  out.boss = [0, 1].map((f) => {
    const [c, ctx] = makeCanvas(TILE, TILE);
    const pal: Record<string, string> = {
      o: '#1a0a0f',
      k: '#ffd166',
      r: '#d62828',
      d: '#8a1414',
      m: '#495057',
      l: '#adb5bd',
      e: '#fff3b0',
    };
    const mat = [
      '..ok..okkkko..ko..',
      '..okkkokkkkokkko..',
      '...oookkkkkkooo...',
      '...ommlmmmmmlmo...',
      '..ommoeemmmeemmo..',
      '..ommmmmlmmmmmm...',
      '.oorrrrrrrrrrrroo.',
      'oodrrkrrrrrrkrrdoo',
      'oodrrkkkkkkkkrrdoo',
      '.ooddddddddddddoo.',
      f === 0 ? '..ommmmo..ommmmo..' : '...ommmo..ommmo...',
      '..oooooo..oooooo..',
    ];
    px(ctx, 3, 20, 18, 3, 'rgba(0,0,0,0.34)');
    drawMatrix(ctx, mat, pal, 3, f === 0 ? 5 : 4, 1);
    return c;
  });

  return out;
}

let cachedBank: SpriteBank | null = null;

export function getSpriteBank(): SpriteBank {
  if (cachedBank) return cachedBank;
  const towers = buildTowerSprites();
  const towerIcons: Record<TowerType, string> = {
    archer: towers.archer[1].toDataURL(),
    frost: towers.frost[1].toDataURL(),
    cannon: towers.cannon[1].toDataURL(),
    lightning: towers.lightning[1].toDataURL(),
  };

  cachedBank = {
    ground: {
      meadow: buildGroundTiles('meadow'),
      river: buildGroundTiles('river'),
      desert: buildGroundTiles('desert'),
    },
    path: {
      meadow: buildPathTiles('meadow'),
      river: buildPathTiles('river'),
      desert: buildPathTiles('desert'),
    },
    water: buildWaterTiles(),
    bridgeH: buildBridge(true),
    bridgeV: buildBridge(false),
    pad: {
      meadow: buildPad('meadow'),
      river: buildPad('river'),
      desert: buildPad('desert'),
    },
    portal: buildPortal(),
    castle: buildCastle(),
    decor: buildDecorSprites(),
    towers,
    towerIcons,
    enemies: buildEnemySprites(),
  };
  return cachedBank;
}
