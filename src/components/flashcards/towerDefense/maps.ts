import {
  DecorItem,
  DifficultyId,
  EnemyType,
  GridPoint,
  MapDefinition,
  MapId,
  WaveDefinition,
} from './types';

function expandPath(waypoints: GridPoint[]): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const dc = Math.sign(b.col - a.col);
    const dr = Math.sign(b.row - a.row);
    let c = a.col;
    let r = a.row;
    set.add(`${c},${r}`);
    while (c !== b.col || r !== b.row) {
      if (c !== b.col) c += dc;
      else if (r !== b.row) r += dr;
      set.add(`${c},${r}`);
    }
  }
  return set;
}

export function buildPathTiles(waypoints: GridPoint[]): Set<string> {
  return expandPath(waypoints);
}

export function getPathTileOrder(waypoints: GridPoint[]): GridPoint[] {
  const out: GridPoint[] = [];
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const dc = Math.sign(b.col - a.col);
    const dr = Math.sign(b.row - a.row);
    let c = a.col;
    let r = a.row;
    if (i === 0) out.push({ col: c, row: r });
    while (c !== b.col || r !== b.row) {
      if (c !== b.col) c += dc;
      else if (r !== b.row) r += dr;
      out.push({ col: c, row: r });
    }
  }
  return out;
}

function p(col: number, row: number): GridPoint {
  return { col, row };
}

function d(col: number, row: number, kind: DecorItem['kind']): DecorItem {
  return { col, row, kind };
}

export const MAPS: Record<MapId, MapDefinition> = {
  meadow: {
    id: 'meadow',
    name: 'Campina Verde',
    subtitle: 'Trilha em S · Ideal para começar',
    theme: 'meadow',
    landscape: {
      cols: 14,
      rows: 9,
      waypoints: [p(0, 2), p(4, 2), p(4, 6), p(9, 6), p(9, 2), p(13, 2)],
      pads: [
        p(2, 1), p(2, 3), p(3, 4), p(5, 3), p(5, 5), p(6, 5), p(7, 5),
        p(8, 3), p(8, 4), p(10, 3), p(10, 5), p(11, 3), p(6, 7), p(8, 7),
        p(1, 3), p(5, 1),
      ],
      decor: [
        d(0, 0, 'pine'), d(1, 0, 'tree'), d(3, 0, 'bush'), d(6, 0, 'tree'),
        d(7, 0, 'pine'), d(11, 0, 'tree'), d(12, 0, 'pine'), d(13, 0, 'bush'),
        d(0, 5, 'tree'), d(0, 6, 'pine'), d(1, 7, 'tree'), d(2, 7, 'flower_y'),
        d(0, 8, 'pine'), d(1, 8, 'bush'), d(4, 8, 'rock'), d(10, 8, 'tree'),
        d(12, 7, 'pine'), d(13, 7, 'tree'), d(13, 8, 'pine'), d(11, 7, 'flower_r'),
        d(2, 5, 'flower_r'), d(6, 2, 'ruin'), d(7, 2, 'flower_y'), d(12, 4, 'bush'),
        d(1, 5, 'stump'), d(12, 5, 'rock'),
      ],
    },
    portrait: {
      cols: 9,
      rows: 11,
      waypoints: [p(1, 0), p(1, 3), p(7, 3), p(7, 6), p(1, 6), p(1, 9), p(7, 9)],
      pads: [
        p(2, 2), p(4, 2), p(6, 2), p(2, 4), p(4, 4), p(6, 4),
        p(6, 5), p(2, 5), p(4, 5), p(2, 7), p(4, 7), p(6, 7),
        p(2, 8), p(4, 8), p(6, 8),
      ],
      decor: [
        d(0, 0, 'pine'), d(3, 0, 'tree'), d(5, 0, 'flower_y'), d(7, 0, 'pine'), d(8, 0, 'tree'),
        d(8, 1, 'bush'), d(0, 4, 'tree'), d(0, 5, 'pine'), d(8, 7, 'tree'), d(8, 8, 'pine'),
        d(0, 10, 'pine'), d(2, 10, 'flower_r'), d(5, 10, 'bush'), d(8, 10, 'rock'),
        d(4, 1, 'ruin'), d(5, 1, 'flower_r'), d(0, 1, 'bush'), d(0, 8, 'stump'),
      ],
    },
  },
  bridge: {
    id: 'bridge',
    name: 'Ponte do Rio',
    subtitle: 'Duas pontes · Defenda a margem',
    theme: 'river',
    landscape: {
      cols: 14,
      rows: 9,
      waypoints: [p(0, 4), p(3, 4), p(3, 1), p(10, 1), p(10, 7), p(6, 7), p(6, 4), p(13, 4)],
      waterTiles: [
        p(5, 0), p(5, 1), p(5, 2), p(5, 3), p(5, 4), p(5, 5), p(5, 6), p(5, 7), p(5, 8),
        p(8, 0), p(8, 1), p(8, 2), p(8, 3), p(8, 4), p(8, 5), p(8, 6), p(8, 7), p(8, 8),
      ],
      pads: [
        p(2, 2), p(2, 3), p(2, 5), p(4, 2), p(4, 3), p(4, 5),
        p(6, 2), p(7, 2), p(7, 3), p(7, 5), p(7, 6), p(9, 2),
        p(9, 3), p(9, 5), p(9, 6), p(11, 3), p(11, 5),
      ],
      decor: [
        d(0, 0, 'pine'), d(1, 0, 'tree'), d(0, 1, 'bush'), d(0, 7, 'pine'), d(1, 8, 'tree'),
        d(2, 7, 'flower_y'), d(3, 7, 'rock'), d(4, 7, 'bush'), d(12, 0, 'pine'), d(13, 0, 'tree'),
        d(12, 1, 'flower_r'), d(12, 7, 'tree'), d(13, 7, 'pine'), d(13, 8, 'bush'),
        d(11, 1, 'rock'), d(1, 6, 'stump'), d(11, 7, 'flower_y'), d(6, 0, 'bush'),
      ],
    },
    portrait: {
      cols: 9,
      rows: 11,
      waypoints: [p(4, 0), p(4, 2), p(1, 2), p(1, 5), p(7, 5), p(7, 8), p(4, 8), p(4, 10)],
      waterTiles: [
        p(0, 3), p(1, 3), p(2, 3), p(3, 3), p(4, 3), p(5, 3), p(6, 3), p(7, 3), p(8, 3),
        p(0, 7), p(1, 7), p(2, 7), p(3, 7), p(4, 7), p(5, 7), p(6, 7), p(7, 7), p(8, 7),
      ],
      pads: [
        p(2, 1), p(3, 1), p(5, 1), p(6, 1),
        p(2, 4), p(4, 4), p(6, 4), p(2, 6), p(4, 6), p(6, 6),
        p(2, 8), p(3, 8), p(5, 8), p(6, 8), p(3, 9), p(5, 9),
      ],
      decor: [
        d(0, 0, 'pine'), d(1, 0, 'tree'), d(7, 0, 'tree'), d(8, 0, 'pine'),
        d(0, 1, 'bush'), d(8, 1, 'rock'), d(0, 5, 'flower_y'), d(8, 5, 'bush'),
        d(0, 9, 'pine'), d(1, 10, 'tree'), d(7, 10, 'tree'), d(8, 10, 'pine'),
        d(0, 6, 'flower_r'), d(8, 4, 'stump'),
      ],
    },
  },
  canyon: {
    id: 'canyon',
    name: 'Desfiladeiro',
    subtitle: 'Curvas fechadas · Dano em área brilha',
    theme: 'desert',
    landscape: {
      cols: 14,
      rows: 9,
      waypoints: [p(0, 1), p(11, 1), p(11, 4), p(2, 4), p(2, 7), p(13, 7)],
      pads: [
        p(1, 2), p(3, 2), p(5, 2), p(7, 2), p(9, 2), p(10, 2),
        p(3, 3), p(5, 3), p(7, 3), p(9, 3), p(10, 3),
        p(3, 5), p(5, 5), p(7, 5), p(9, 5), p(11, 5),
        p(4, 6), p(6, 6), p(8, 6), p(10, 6),
      ],
      decor: [
        d(13, 0, 'rock'), d(12, 0, 'cactus'), d(13, 2, 'palm'), d(13, 3, 'rock'),
        d(0, 3, 'cactus'), d(0, 4, 'rock'), d(0, 5, 'palm'), d(0, 7, 'cactus'),
        d(1, 8, 'rock'), d(4, 8, 'cactus'), d(7, 8, 'ruin'), d(10, 8, 'cactus'),
        d(12, 5, 'palm'), d(12, 2, 'rock'), d(4, 0, 'cactus'), d(8, 0, 'rock'),
        d(1, 6, 'cactus'), d(13, 5, 'rock'),
      ],
    },
    portrait: {
      cols: 9,
      rows: 11,
      waypoints: [p(0, 1), p(7, 1), p(7, 3), p(1, 3), p(1, 5), p(7, 5), p(7, 7), p(1, 7), p(1, 9), p(8, 9)],
      pads: [
        p(2, 2), p(4, 2), p(6, 2),
        p(2, 4), p(4, 4), p(6, 4),
        p(2, 6), p(4, 6), p(6, 6),
        p(2, 8), p(4, 8), p(6, 8),
        p(0, 2), p(8, 4), p(0, 6), p(8, 8),
      ],
      decor: [
        d(1, 0, 'cactus'), d(3, 0, 'rock'), d(5, 0, 'palm'), d(8, 0, 'cactus'),
        d(8, 2, 'rock'), d(0, 4, 'palm'), d(8, 6, 'cactus'), d(0, 8, 'rock'),
        d(3, 10, 'cactus'), d(5, 10, 'ruin'), d(7, 10, 'palm'),
      ],
    },
  },
};

export const MAP_ORDER: MapId[] = ['meadow', 'bridge', 'canyon'];

export function buildWaveDefinition(wave: number, difficulty: DifficultyId): WaveDefinition {
  const isBossWave = wave % 3 === 0;
  const events: { type: EnemyType; delay: number }[] = [];
  const scale = difficulty === 'hard' ? 1.25 : 1;

  const pushBurst = (type: EnemyType, count: number, gap: number) => {
    for (let i = 0; i < count; i += 1) {
      events.push({ type, delay: i === 0 ? 0.35 : gap });
    }
  };

  if (wave === 1) {
    pushBurst('branco', Math.round(6 * scale), 1.05);
  } else if (wave === 2) {
    pushBurst('branco', Math.round(6 * scale), 0.9);
    pushBurst('pegadinha', Math.round(3 * scale), 1.1);
  } else if (wave === 3) {
    pushBurst('branco', 5, 0.8);
    pushBurst('pegadinha', 4, 0.95);
    events.push({ type: 'boss', delay: 1.5 });
  } else {
    const baseCount = Math.round((5 + wave * 1.4) * scale);
    const slimeCount = Math.max(3, Math.round(baseCount * 0.35));
    const gobCount = Math.max(2, Math.round(baseCount * 0.3));
    const golemCount = Math.max(1, Math.floor((wave - 2) * 0.85 * scale));
    const ghostCount = wave >= 5 ? Math.max(2, Math.floor((wave - 3) * 0.95 * scale)) : 0;

    pushBurst('branco', slimeCount, Math.max(0.45, 0.82 - wave * 0.03));
    pushBurst('pegadinha', gobCount, Math.max(0.5, 0.85 - wave * 0.025));
    if (ghostCount > 0) {
      pushBurst('esquecido', ghostCount, Math.max(0.48, 0.78 - wave * 0.02));
    }
    pushBurst('decoreba', golemCount, Math.max(0.85, 1.35 - wave * 0.03));

    if (isBossWave) {
      const bosses = difficulty === 'hard' && wave >= 9 ? 2 : 1;
      for (let b = 0; b < bosses; b += 1) {
        events.push({ type: 'boss', delay: b === 0 ? 1.6 : 2.8 });
      }
    }
  }

  let label = 'Onda';
  if (isBossWave) label = 'Chefe: Rei da Prova';
  else if (wave === 1) label = 'Slimes em branco';
  else if (wave === 2) label = 'Invasão de pegadinhas';
  else if (wave === 4) label = 'Golems da decoreba';
  else if (wave === 5) label = 'Vultos esquecidos';
  else if (wave >= 7) label = 'Maratona final';

  return {
    wave,
    isBossWave,
    label,
    events,
  };
}
