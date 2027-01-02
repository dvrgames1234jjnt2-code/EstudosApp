'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FastForward,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
  ArrowUpCircle,
  Crosshair,
} from 'lucide-react';
import type { ReviewStatus } from '@/types/flashcardTree';
import type { FlashcardDominio } from '@/types/flashcardMemory';
import type { FlashcardContentBlock, FlashcardRichContent } from '@/types/flashcardContent';
import type { StudyQueueItem } from '../DeckStudySession';
import { FlashcardRichRenderer } from '../FlashcardRichRenderer';
import {
  playBuildSound,
  playCardAnswerSound,
  playCastleHitSound,
  playEndSound,
  playEnemyKillSound,
  playSellSound,
  playShootSound,
  playSpellSound,
  playUpgradeSound,
  playWaveStartSound,
} from './audio';
import {
  buildPathTiles,
  buildWaveDefinition,
  getPathTileOrder,
  MAP_ORDER,
  MAPS,
} from './maps';
import { getSpriteBank, TILE, type SpriteBank } from './pixelSprites';
import {
  DifficultyId,
  ENEMY_SPECS,
  EnemyEntity,
  EnemyType,
  FloatingText,
  GamePhase,
  getTowerStats,
  LightningArc,
  MapId,
  OrientationMode,
  Particle,
  ProjectileEntity,
  SpawnEvent,
  TargetMode,
  TOWER_ORDER,
  TOWER_SPECS,
  TowerEntity,
  TowerType,
} from './types';

export interface FlashcardTowerDefenseProps {
  title: string;
  items: StudyQueueItem[];
  onRecordReview: (
    cardId: string,
    reviewStatus: ReviewStatus,
    confidence: number,
    dominio?: FlashcardDominio
  ) => Promise<void>;
  onExit: () => void;
}

const TOTAL_WAVES = 10;
const BEST_SCORE_KEY = 'flashcards_td_best_v1';
const MUTE_KEY = 'flashcards_td_muted_v1';

const TARGET_MODE_LABEL: Record<TargetMode, string> = {
  first: '1º',
  strong: 'Forte',
  fast: 'Rápido',
};

const TARGET_MODE_ORDER: TargetMode[] = ['first', 'strong', 'fast'];

function extractBlockText(block: FlashcardContentBlock): string {
  if ('runs' in block && Array.isArray(block.runs)) {
    return block.runs.map((r) => r.text).join('');
  }
  if (block.type === 'bullet_list' || block.type === 'numbered_list') {
    return block.items.map((runs) => runs.map((r) => r.text).join('')).join(' ');
  }
  if (block.type === 'code') {
    return block.text;
  }
  if (block.type === 'image') {
    return block.caption || block.alt || '';
  }
  return '';
}

function getCardPlainText(fallback: string, rich?: FlashcardRichContent | null): string {
  const trimmed = (fallback || '').replace(/\s+/g, ' ').trim();
  if (trimmed) return trimmed;
  if (rich?.blocks?.length) {
    return rich.blocks.map(extractBlockText).join(' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function truncateText(text: string, max = 115): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).trimEnd()}…`;
}

function shuffle<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

interface SimState {
  phase: GamePhase;
  gold: number;
  hp: number;
  maxHp: number;
  wave: number;
  endless: boolean;
  waveActive: boolean;
  spawnQueue: SpawnEvent[];
  spawnTimer: number;
  enemies: EnemyEntity[];
  towers: TowerEntity[];
  projectiles: ProjectileEntity[];
  arcs: LightningArc[];
  particles: Particle[];
  texts: FloatingText[];
  nextId: number;
  score: number;
  kills: number;
  cardsAnswered: number;
  cardsCorrect: number;
  streak: number;
  maxStreak: number;
  spellCharge: number; // 0..3
  surgeTimer: number; // >0 = all towers shoot 35% faster
  shakeTime: number;
  shakeMag: number;
  flashAlpha: number;
  simTime: number;
  reducedMotion: boolean;
  speedMult: 1 | 2;
}

function createInitialSim(difficulty: DifficultyId): SimState {
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return {
    phase: 'TITLE',
    gold: difficulty === 'hard' ? 125 : 150,
    hp: difficulty === 'hard' ? 15 : 20,
    maxHp: difficulty === 'hard' ? 15 : 20,
    wave: 0,
    endless: false,
    waveActive: false,
    spawnQueue: [],
    spawnTimer: 0,
    enemies: [],
    towers: [],
    projectiles: [],
    arcs: [],
    particles: [],
    texts: [],
    nextId: 1,
    score: 0,
    kills: 0,
    cardsAnswered: 0,
    cardsCorrect: 0,
    streak: 0,
    maxStreak: 0,
    spellCharge: 0,
    surgeTimer: 0,
    shakeTime: 0,
    shakeMag: 0,
    flashAlpha: 0,
    simTime: 0,
    reducedMotion: Boolean(reducedMotion),
    speedMult: 1,
  };
}

interface HudSnapshot {
  phase: GamePhase;
  gold: number;
  hp: number;
  maxHp: number;
  wave: number;
  endless: boolean;
  waveActive: boolean;
  enemiesRemaining: number;
  score: number;
  kills: number;
  cardsAnswered: number;
  cardsCorrect: number;
  streak: number;
  maxStreak: number;
  spellCharge: number;
  surgeActive: boolean;
  speedMult: 1 | 2;
  selectedTowerInfo: {
    id: number;
    type: TowerType;
    level: 1 | 2 | 3;
    damage: number;
    rangeTiles: number;
    fireRate: number;
    upgradeCost: number | null;
    sellValue: number;
    targetMode: TargetMode;
    kills: number;
  } | null;
}

interface CardChallengeState {
  item: StudyQueueItem;
  mode: 'quiz' | 'flip';
  choices: { label: string; isCorrect: boolean }[];
  revealed: boolean;
  answered: null | 'correct' | 'wrong';
  pickedIndex: number | null;
  rewardGold: number;
  isWaveBonus: boolean;
}

function castGlobalSpell(
  s: SimState,
  cols: number,
  rows: number,
  soundEnabled: boolean
): boolean {
  if (s.phase !== 'PLAYING' || s.spellCharge < 3) return false;
  s.spellCharge = 0;
  s.surgeTimer = Math.max(s.surgeTimer, 5);
  s.flashAlpha = s.reducedMotion ? 0 : 0.48;
  s.shakeTime = s.reducedMotion ? 0 : 0.35;
  s.shakeMag = 4.5;
  playSpellSound(soundEnabled);

  const damage = 85 + s.wave * 24;
  for (const enemy of s.enemies) {
    if (enemy.dead) continue;
    enemy.hp -= damage;
    enemy.hitFlash = 0.2;
    enemy.slowTimer = Math.max(enemy.slowTimer, 2.2);
    enemy.slowFactor = Math.max(enemy.slowFactor, 0.5);
    s.arcs.push({
      points: [
        { x: enemy.x + (Math.random() - 0.5) * 1.2, y: Math.max(0, enemy.y - 3.5) },
        { x: enemy.x + (Math.random() - 0.5) * 0.6, y: enemy.y - 1.7 },
        { x: enemy.x, y: enemy.y },
      ],
      life: 0.34,
      maxLife: 0.34,
      color: '#fde047',
    });
    s.texts.push({
      x: enemy.x,
      y: enemy.y - 0.55,
      text: `-${damage}`,
      color: '#fef08a',
      life: 0.75,
      maxLife: 0.75,
    });
    for (let i = 0; i < 6; i += 1) {
      s.particles.push({
        x: enemy.x,
        y: enemy.y,
        vx: (Math.random() - 0.5) * 3.8,
        vy: -Math.random() * 2.5,
        size: Math.random() > 0.4 ? 2 : 1,
        color: i % 2 === 0 ? '#fde047' : '#ffffff',
        life: 0.4,
        maxLife: 0.4,
        gravity: 5,
      });
    }
    if (enemy.hp <= 0) {
      enemy.dead = true;
      s.gold += enemy.reward;
      s.kills += 1;
      s.score += enemy.reward * 10;
    }
  }
  s.texts.push({
    x: cols * 0.5,
    y: rows * 0.35,
    text: 'RAIO DO COMBO!',
    color: '#fde047',
    life: 1.0,
    maxLife: 1.0,
  });
  return true;
}

export default function FlashcardTowerDefense({
  title,
  items,
  onRecordReview,
  onExit,
}: FlashcardTowerDefenseProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const spritesRef = useRef<SpriteBank | null>(null);
  const simRef = useRef<SimState>(createInitialSim('normal'));
  const cardIdxRef = useRef(0);
  const shuffledItemsRef = useRef<StudyQueueItem[]>([]);
  const hoverTileRef = useRef<{ col: number; row: number } | null>(null);
  const selectedTowerIdRef = useRef<number | null>(null);
  const selectedBuildTypeRef = useRef<TowerType>('archer');
  const modalOpenRef = useRef(false);
  const mutedRef = useRef(false);

  const [mapId, setMapId] = useState<MapId>('meadow');
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [orientation, setOrientation] = useState<OrientationMode>('landscape');
  const [selectedBuildType, setSelectedBuildType] = useState<TowerType>('archer');
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [towerIcons] = useState<Record<TowerType, string> | null>(() => {
    if (typeof window === 'undefined') return null;
    return getSpriteBank().towerIcons;
  });
  const [bestScore, setBestScore] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const saved = Number(window.localStorage.getItem(BEST_SCORE_KEY) || '0');
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [challenge, setChallenge] = useState<CardChallengeState | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [canvasDisplaySize, setCanvasDisplaySize] = useState<{ w: number; h: number } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const autoCloseTimerRef = useRef<number | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    phase: 'TITLE',
    gold: 150,
    hp: 20,
    maxHp: 20,
    wave: 0,
    endless: false,
    waveActive: false,
    enemiesRemaining: 0,
    score: 0,
    kills: 0,
    cardsAnswered: 0,
    cardsCorrect: 0,
    streak: 0,
    maxStreak: 0,
    spellCharge: 0,
    surgeActive: false,
    speedMult: 1,
    selectedTowerInfo: null,
  });

  // Cache offscreen sprite bank ref once mounted on client
  useEffect(() => {
    spritesRef.current = getSpriteBank();
  }, []);

  // Determine orientation based on viewport (only when on title or resizing before towers placed)
  useEffect(() => {
    const detect = () => {
      if (simRef.current.phase !== 'TITLE') return;
      const isPortrait = window.innerWidth < 768 || window.innerHeight > window.innerWidth * 1.1;
      setOrientation(isPortrait ? 'portrait' : 'landscape');
    };
    detect();
    window.addEventListener('resize', detect);
    return () => window.removeEventListener('resize', detect);
  }, []);

  // Sync refs
  useEffect(() => {
    selectedBuildTypeRef.current = selectedBuildType;
  }, [selectedBuildType]);

  useEffect(() => {
    modalOpenRef.current = challenge !== null;
  }, [challenge]);

  useEffect(() => {
    mutedRef.current = muted;
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      // ignore
    }
  }, [muted]);

  const mapDef = MAPS[mapId];
  const layout = mapDef[orientation];

  // Fit pixel canvas crisply inside stage (scaling UP to fill phones and desktops alike)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const compute = () => {
      const rect = stage.getBoundingClientRect();
      const pad = window.innerWidth < 640 ? 8 : 20;
      const availW = Math.max(120, rect.width - pad);
      const availH = Math.max(120, rect.height - pad);
      const nativeW = layout.cols * TILE;
      const nativeH = layout.rows * TILE;
      const scale = Math.min(availW / nativeW, availH / nativeH);
      setCanvasDisplaySize({
        w: Math.max(nativeW, Math.floor(nativeW * scale)),
        h: Math.max(nativeH, Math.floor(nativeH * scale)),
      });
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(stage);
    window.addEventListener('resize', compute);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', compute);
    };
  }, [layout.cols, layout.rows]);

  const pathTiles = useMemo(() => buildPathTiles(layout.waypoints), [layout.waypoints]);
  const pathOrder = useMemo(() => getPathTileOrder(layout.waypoints), [layout.waypoints]);
  const padSet = useMemo(
    () => new Set(layout.pads.map((pt) => `${pt.col},${pt.row}`)),
    [layout.pads]
  );
  const waterSet = useMemo(
    () => new Set((layout.waterTiles ?? []).map((pt) => `${pt.col},${pt.row}`)),
    [layout.waterTiles]
  );

  // Store active layout data in refs for the 60fps loop
  const layoutRef = useRef({ mapDef, layout, pathTiles, pathOrder, padSet, waterSet });
  useEffect(() => {
    layoutRef.current = { mapDef, layout, pathTiles, pathOrder, padSet, waterSet };
  }, [mapDef, layout, pathTiles, pathOrder, padSet, waterSet]);

  const showBanner = useCallback((msg: string, ms = 1800) => {
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    setBannerText(msg);
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerText(null);
      bannerTimerRef.current = null;
    }, ms);
  }, []);

  const syncHud = useCallback(() => {
    const s = simRef.current;
    const selTower =
      selectedTowerIdRef.current !== null
        ? s.towers.find((t) => t.id === selectedTowerIdRef.current) ?? null
        : null;
    let selectedTowerInfo: HudSnapshot['selectedTowerInfo'] = null;
    if (selTower) {
      const st = getTowerStats(selTower.type, selTower.level);
      selectedTowerInfo = {
        id: selTower.id,
        type: selTower.type,
        level: selTower.level,
        damage: st.damage,
        rangeTiles: st.rangeTiles,
        fireRate: st.fireRate,
        upgradeCost: st.upgradeCost,
        sellValue: Math.round(selTower.totalSpent * 0.7),
        targetMode: selTower.targetMode,
        kills: selTower.kills,
      };
    }

    setHud({
      phase: s.phase,
      gold: s.gold,
      hp: s.hp,
      maxHp: s.maxHp,
      wave: s.wave,
      endless: s.endless,
      waveActive: s.waveActive,
      enemiesRemaining: s.enemies.length + s.spawnQueue.length,
      score: s.score,
      kills: s.kills,
      cardsAnswered: s.cardsAnswered,
      cardsCorrect: s.cardsCorrect,
      streak: s.streak,
      maxStreak: s.maxStreak,
      spellCharge: s.spellCharge,
      surgeActive: s.surgeTimer > 0,
      speedMult: s.speedMult,
      selectedTowerInfo,
    });
  }, []);

  const saveBestScore = useCallback((score: number) => {
    if (score <= 0) return;
    setBestScore((prev) => {
      const next = Math.max(prev, score);
      if (next > prev) {
        try {
          window.localStorage.setItem(BEST_SCORE_KEY, String(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, []);

  const drawNextCardItem = useCallback((): StudyQueueItem | null => {
    if (items.length === 0) return null;
    if (shuffledItemsRef.current.length === 0 || cardIdxRef.current >= shuffledItemsRef.current.length) {
      shuffledItemsRef.current = shuffle(items);
      cardIdxRef.current = 0;
    }
    const item = shuffledItemsRef.current[cardIdxRef.current];
    cardIdxRef.current += 1;
    return item;
  }, [items]);

  const buildChoicesForItem = useCallback(
    (item: StudyQueueItem): { label: string; isCorrect: boolean }[] => {
      const correctText = getCardPlainText(item.card.back, item.card.back_content);
      if (!correctText) return [];
      const seen = new Set<string>([correctText.toLowerCase()]);
      const distractors: string[] = [];

      for (const candidate of shuffle(items)) {
        if (candidate.card.id === item.card.id) continue;
        const txt = getCardPlainText(candidate.card.back, candidate.card.back_content);
        if (!txt) continue;
        const norm = txt.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        distractors.push(txt);
        if (distractors.length >= 3) break;
      }

      if (distractors.length < 1) return [];
      return shuffle([
        { label: truncateText(correctText), isCorrect: true },
        ...distractors.map((d) => ({ label: truncateText(d), isCorrect: false })),
      ]);
    },
    [items]
  );

  const openFlashcardChallenge = useCallback(
    (isWaveBonus = false) => {
      const s = simRef.current;
      if (s.phase !== 'PLAYING' && s.phase !== 'PAUSED') return;
      const item = drawNextCardItem();
      if (!item) {
        showBanner('Sem flashcards neste baralho.');
        return;
      }
      if (autoCloseTimerRef.current) {
        window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
      const choices = buildChoicesForItem(item);
      setChallenge({
        item,
        mode: choices.length >= 2 ? 'quiz' : 'flip',
        choices,
        revealed: false,
        answered: null,
        pickedIndex: null,
        rewardGold: 0,
        isWaveBonus,
      });
    },
    [buildChoicesForItem, drawNextCardItem, showBanner]
  );

  const startGame = useCallback(() => {
    const fresh = createInitialSim(difficulty);
    fresh.phase = 'PLAYING';
    simRef.current = fresh;
    selectedTowerIdRef.current = null;
    shuffledItemsRef.current = shuffle(items);
    cardIdxRef.current = 0;
    setChallenge(null);
    playWaveStartSound(false, !mutedRef.current);
    showBanner('Posicione suas torres e inicie a Onda 1', 2600);
    syncHud();
  }, [difficulty, items, showBanner, syncHud]);

  const startNextWave = useCallback(() => {
    const s = simRef.current;
    if (s.phase !== 'PLAYING' || s.waveActive) return;
    const nextWave = s.wave + 1;
    const def = buildWaveDefinition(nextWave, difficulty);
    s.wave = nextWave;
    s.waveActive = true;
    s.spawnQueue = def.events;
    s.spawnTimer = 0.25;
    playWaveStartSound(def.isBossWave, !mutedRef.current);
    showBanner(
      def.isBossWave ? `Onda ${nextWave} · ${def.label}!` : `Onda ${nextWave} · ${def.label}`,
      2000
    );
    syncHud();
  }, [difficulty, showBanner, syncHud]);

  const continueEndless = useCallback(() => {
    const s = simRef.current;
    s.endless = true;
    s.phase = 'PLAYING';
    s.hp = Math.min(s.maxHp, s.hp + 5);
    s.gold += 120;
    showBanner('Modo infinito ativado (+120g, +5 ❤)', 2400);
    syncHud();
  }, [showBanner, syncHud]);

  const triggerGlobalSpell = useCallback(() => {
    const { layout: lay } = layoutRef.current;
    if (castGlobalSpell(simRef.current, lay.cols, lay.rows, !mutedRef.current)) {
      syncHud();
    }
  }, [syncHud]);

  const applyFlashcardOutcome = useCallback(
    (
      item: StudyQueueItem,
      isCorrect: boolean,
      baseGold: number,
      reviewStatus: ReviewStatus,
      confidence: number,
      dominio?: FlashcardDominio
    ) => {
      const s = simRef.current;
      s.cardsAnswered += 1;

      if (isCorrect) {
        s.cardsCorrect += 1;
        s.streak += 1;
        if (s.streak > s.maxStreak) s.maxStreak = s.streak;
        const streakBonus = Math.min(s.streak - 1, 5) * 6;
        const earned = baseGold + streakBonus;
        s.gold += earned;
        s.score += 100 + streakBonus * 10;
        s.surgeTimer = Math.max(s.surgeTimer, 4.5);
        s.spellCharge = Math.min(3, s.spellCharge + 1);
        playCardAnswerSound(true, s.streak, !mutedRef.current);

        // Little celebratory sparkle particles over castle
        const castlePt = layoutRef.current.layout.waypoints[layoutRef.current.layout.waypoints.length - 1];
        for (let i = 0; i < 8; i += 1) {
          s.particles.push({
            x: castlePt.col + 0.5,
            y: castlePt.row + 0.4,
            vx: (Math.random() - 0.5) * 3,
            vy: -1.5 - Math.random() * 2,
            size: 2,
            color: i % 2 === 0 ? '#ffd166' : '#80ed99',
            life: 0.6,
            maxLife: 0.6,
            gravity: 4,
          });
        }
        s.texts.push({
          x: castlePt.col + 0.5,
          y: castlePt.row + 0.1,
          text: `+${earned}g`,
          color: '#ffd166',
          life: 0.95,
          maxLife: 0.95,
        });
        syncHud();
        void onRecordReview(item.card.id, reviewStatus, confidence, dominio).catch(() => {});
        return earned;
      }

      s.streak = 0;
      s.gold += 10;
      playCardAnswerSound(false, 0, !mutedRef.current);
      syncHud();
      void onRecordReview(item.card.id, reviewStatus, confidence, dominio).catch(() => {});
      return 10;
    },
    [onRecordReview, syncHud]
  );

  const handlePickQuizOption = useCallback(
    (idx: number) => {
      if (!challenge || challenge.answered) return;
      const choice = challenge.choices[idx];
      if (!choice) return;
      const earned = applyFlashcardOutcome(
        challenge.item,
        choice.isCorrect,
        40,
        choice.isCorrect ? 'reviewing' : 'learning',
        choice.isCorrect ? 3 : 1,
        choice.isCorrect ? 'TRANQUILO' : 'ERREI'
      );
      setChallenge((prev) =>
        prev
          ? {
              ...prev,
              answered: choice.isCorrect ? 'correct' : 'wrong',
              pickedIndex: idx,
              rewardGold: earned,
            }
          : null
      );
      if (choice.isCorrect) {
        if (autoCloseTimerRef.current) window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = window.setTimeout(() => {
          setChallenge(null);
          autoCloseTimerRef.current = null;
        }, 900);
      }
    },
    [applyFlashcardOutcome, challenge]
  );

  const handleFlipRate = useCallback(
    (grade: 'wrong' | 'good' | 'mastered') => {
      if (!challenge || challenge.answered) return;
      const isOk = grade !== 'wrong';
      const baseGold = grade === 'mastered' ? 55 : grade === 'good' ? 40 : 10;
      const status: ReviewStatus =
        grade === 'mastered' ? 'mastered' : grade === 'good' ? 'reviewing' : 'learning';
      const conf = grade === 'mastered' ? 4 : grade === 'good' ? 3 : 1;
      const dom: FlashcardDominio =
        grade === 'mastered' ? 'DOMINADO' : grade === 'good' ? 'TRANQUILO' : 'ERREI';
      const earned = applyFlashcardOutcome(challenge.item, isOk, baseGold, status, conf, dom);
      setChallenge((prev) =>
        prev
          ? {
              ...prev,
              answered: isOk ? 'correct' : 'wrong',
              rewardGold: earned,
            }
          : null
      );
      if (autoCloseTimerRef.current) window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = window.setTimeout(() => {
        setChallenge(null);
        autoCloseTimerRef.current = null;
      }, 650);
    },
    [applyFlashcardOutcome, challenge]
  );

  const placeOrSelectAtTile = useCallback(
    (col: number, row: number) => {
      const s = simRef.current;
      if (s.phase !== 'PLAYING') return;
      const { layout: lay, padSet: pads } = layoutRef.current;
      if (col < 0 || row < 0 || col >= lay.cols || row >= lay.rows) return;

      const existing = s.towers.find((t) => t.col === col && t.row === row);
      if (existing) {
        selectedTowerIdRef.current =
          selectedTowerIdRef.current === existing.id ? null : existing.id;
        syncHud();
        return;
      }

      if (!pads.has(`${col},${row}`)) {
        selectedTowerIdRef.current = null;
        syncHud();
        return;
      }

      const type = selectedBuildTypeRef.current;
      const spec = TOWER_SPECS[type];
      if (s.gold < spec.cost) {
        s.texts.push({
          x: col + 0.5,
          y: row + 0.35,
          text: `${spec.cost}g`,
          color: '#ff6b6b',
          life: 0.7,
          maxLife: 0.7,
        });
        showBanner('Ouro insuficiente! Responda um Card para ganhar.', 1700);
        return;
      }

      s.gold -= spec.cost;
      const tower: TowerEntity = {
        id: s.nextId++,
        type,
        col,
        row,
        level: 1,
        cooldown: 0.15,
        angle: 0,
        recoil: 0,
        targetMode: 'first',
        totalSpent: spec.cost,
        kills: 0,
        flash: 0.25,
      };
      s.towers.push(tower);
      selectedTowerIdRef.current = null;
      playBuildSound(!mutedRef.current);

      for (let i = 0; i < 8; i += 1) {
        s.particles.push({
          x: col + 0.5,
          y: row + 0.7,
          vx: (Math.random() - 0.5) * 2.2,
          vy: -Math.random() * 1.6,
          size: 2,
          color: i % 2 === 0 ? '#e9c46a' : '#d6ccc2',
          life: 0.36,
          maxLife: 0.36,
          gravity: 4,
        });
      }
      s.texts.push({
        x: col + 0.5,
        y: row + 0.25,
        text: `-${spec.cost}g`,
        color: '#ffe66d',
        life: 0.7,
        maxLife: 0.7,
      });
      syncHud();
    },
    [showBanner, syncHud]
  );

  const upgradeSelectedTower = useCallback(() => {
    const s = simRef.current;
    const id = selectedTowerIdRef.current;
    if (id === null) return;
    const tower = s.towers.find((t) => t.id === id);
    if (!tower || tower.level >= 3) return;
    const st = getTowerStats(tower.type, tower.level);
    if (st.upgradeCost === null || s.gold < st.upgradeCost) {
      showBanner('Ouro insuficiente para melhorar.', 1400);
      return;
    }
    s.gold -= st.upgradeCost;
    tower.totalSpent += st.upgradeCost;
    tower.level = (tower.level + 1) as 2 | 3;
    tower.flash = 0.35;
    playUpgradeSound(!mutedRef.current);
    for (let i = 0; i < 10; i += 1) {
      s.particles.push({
        x: tower.col + 0.5,
        y: tower.row + 0.45,
        vx: (Math.random() - 0.5) * 2.8,
        vy: -1.0 - Math.random() * 2.0,
        size: 2,
        color: i % 2 === 0 ? '#ffd166' : '#ffffff',
        life: 0.48,
        maxLife: 0.48,
        gravity: 3.5,
      });
    }
    s.texts.push({
      x: tower.col + 0.5,
      y: tower.row + 0.15,
      text: `NV.${tower.level}!`,
      color: '#ffd166',
      life: 0.85,
      maxLife: 0.85,
    });
    syncHud();
  }, [showBanner, syncHud]);

  const sellSelectedTower = useCallback(() => {
    const s = simRef.current;
    const id = selectedTowerIdRef.current;
    if (id === null) return;
    const idx = s.towers.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const tower = s.towers[idx];
    const refund = Math.round(tower.totalSpent * 0.7);
    s.gold += refund;
    s.towers.splice(idx, 1);
    selectedTowerIdRef.current = null;
    playSellSound(!mutedRef.current);
    s.texts.push({
      x: tower.col + 0.5,
      y: tower.row + 0.3,
      text: `+${refund}g`,
      color: '#80ed99',
      life: 0.75,
      maxLife: 0.75,
    });
    syncHud();
  }, [syncHud]);

  const cycleTargetMode = useCallback(() => {
    const s = simRef.current;
    const id = selectedTowerIdRef.current;
    if (id === null) return;
    const tower = s.towers.find((t) => t.id === id);
    if (!tower) return;
    const cur = TARGET_MODE_ORDER.indexOf(tower.targetMode);
    tower.targetMode = TARGET_MODE_ORDER[(cur + 1) % TARGET_MODE_ORDER.length];
    syncHud();
  }, [syncHud]);

  const togglePause = useCallback(() => {
    const s = simRef.current;
    if (s.phase === 'PLAYING') s.phase = 'PAUSED';
    else if (s.phase === 'PAUSED') s.phase = 'PLAYING';
    syncHud();
  }, [syncHud]);

  const toggleSpeed = useCallback(() => {
    const s = simRef.current;
    s.speedMult = s.speedMult === 1 ? 2 : 1;
    syncHud();
  }, [syncHud]);

  // Keyboard shortcuts for desktop players
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (challenge) {
        if (e.key === 'Escape') setChallenge(null);
        if (challenge.mode === 'quiz' && !challenge.answered) {
          const n = Number(e.key);
          if (n >= 1 && n <= challenge.choices.length) {
            handlePickQuizOption(n - 1);
          }
        }
        return;
      }
      if (simRef.current.phase !== 'PLAYING' && simRef.current.phase !== 'PAUSED') return;
      if (e.key === '1') setSelectedBuildType('archer');
      else if (e.key === '2') setSelectedBuildType('frost');
      else if (e.key === '3') setSelectedBuildType('cannon');
      else if (e.key === '4') setSelectedBuildType('lightning');
      else if (e.key.toLowerCase() === 'p') togglePause();
      else if (e.key.toLowerCase() === 'c') openFlashcardChallenge(false);
      else if (e.key.toLowerCase() === 'f') toggleSpeed();
      else if (e.key === ' ') {
        e.preventDefault();
        if (!simRef.current.waveActive) startNextWave();
        else openFlashcardChallenge(false);
      } else if (e.key.toLowerCase() === 'r' && simRef.current.spellCharge >= 3) {
        triggerGlobalSpell();
      } else if (e.key === 'Escape') {
        selectedTowerIdRef.current = null;
        syncHud();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    challenge,
    handlePickQuizOption,
    openFlashcardChallenge,
    startNextWave,
    syncHud,
    togglePause,
    toggleSpeed,
    triggerGlobalSpell,
  ]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      if (autoCloseTimerRef.current) window.clearTimeout(autoCloseTimerRef.current);
    };
  }, []);

  // Main 60fps simulation + crisp pixel-art rendering loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudTimer = 0;

    const spawnEnemy = (s: SimState, type: EnemyType) => {
      const { layout: lay } = layoutRef.current;
      const spec = ENEMY_SPECS[type];
      const waveHpScale = Math.pow(difficulty === 'hard' ? 1.2 : 1.15, Math.max(0, s.wave - 1));
      const maxHp = Math.round(spec.hp * waveHpScale);
      const start = lay.waypoints[0];
      s.enemies.push({
        id: s.nextId++,
        type,
        x: start.col + 0.5,
        y: start.row + 0.5,
        waypointIndex: 1,
        progress: 0,
        hp: maxHp,
        maxHp,
        speed: spec.speed * (difficulty === 'hard' ? 1.07 : 1),
        reward: spec.reward + Math.floor(s.wave / 3),
        castleDamage: spec.castleDamage,
        armor: spec.armor,
        slowTimer: 0,
        slowFactor: 0,
        hitFlash: 0,
        wobblePhase: Math.random() * Math.PI * 2,
        dead: false,
      });
    };

    const damageEnemy = (
      s: SimState,
      enemy: EnemyEntity,
      rawDmg: number,
      ignoreArmor: boolean,
      sourceTowerId: number
    ) => {
      if (enemy.dead) return;
      const dmg = Math.max(2, ignoreArmor ? rawDmg : rawDmg - enemy.armor);
      enemy.hp -= dmg;
      enemy.hitFlash = 0.085;
      if (enemy.hp <= 0) {
        enemy.dead = true;
        s.gold += enemy.reward;
        s.kills += 1;
        s.score += enemy.reward * 10;
        const srcTower = s.towers.find((t) => t.id === sourceTowerId);
        if (srcTower) srcTower.kills += 1;
        const isBoss = enemy.type === 'boss';
        if (isBoss) {
          s.hp = Math.min(s.maxHp, s.hp + 1);
          s.shakeTime = s.reducedMotion ? 0 : 0.35;
          s.shakeMag = 3.5;
        }
        playEnemyKillSound(isBoss, !mutedRef.current);
        s.texts.push({
          x: enemy.x,
          y: enemy.y - 0.3,
          text: isBoss ? `+${enemy.reward}g ❤` : `+${enemy.reward}g`,
          color: isBoss ? '#ffd166' : '#fef08a',
          life: isBoss ? 1.0 : 0.55,
          maxLife: isBoss ? 1.0 : 0.55,
        });
        const burst = isBoss ? 16 : 6;
        for (let i = 0; i < burst; i += 1) {
          s.particles.push({
            x: enemy.x,
            y: enemy.y,
            vx: (Math.random() - 0.5) * 3.2,
            vy: -0.6 - Math.random() * 2.0,
            size: isBoss ? 2 : 1,
            color: i % 2 === 0 ? ENEMY_SPECS[enemy.type].accent : '#ffd166',
            life: 0.38,
            maxLife: 0.38,
            gravity: 5,
          });
        }
      }
    };

    const tickSim = (dt: number) => {
      const s = simRef.current;
      const { layout: lay } = layoutRef.current;
      s.simTime += dt;

      if (s.shakeTime > 0) s.shakeTime = Math.max(0, s.shakeTime - dt);
      if (s.flashAlpha > 0) s.flashAlpha = Math.max(0, s.flashAlpha - dt * 1.4);

      if (s.phase !== 'PLAYING' || modalOpenRef.current) return;

      const simDt = dt * s.speedMult;
      if (s.surgeTimer > 0) s.surgeTimer = Math.max(0, s.surgeTimer - simDt);

      // Spawner
      if (s.waveActive && s.spawnQueue.length > 0) {
        s.spawnTimer -= simDt;
        if (s.spawnTimer <= 0) {
          const next = s.spawnQueue.shift()!;
          spawnEnemy(s, next.type);
          s.spawnTimer = s.spawnQueue.length > 0 ? s.spawnQueue[0].delay : 0;
        }
      }

      // Enemies move
      for (const e of s.enemies) {
        if (e.dead) continue;
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.slowTimer > 0) {
          e.slowTimer = Math.max(0, e.slowTimer - simDt);
          if (e.slowTimer === 0) e.slowFactor = 0;
        }
        e.wobblePhase += simDt * 6;
        const spd = e.speed * (1 - e.slowFactor);
        let moveLeft = spd * simDt;

        while (moveLeft > 0 && e.waypointIndex < lay.waypoints.length) {
          const targetPt = lay.waypoints[e.waypointIndex];
          const tx = targetPt.col + 0.5;
          const ty = targetPt.row + 0.5;
          const dx = tx - e.x;
          const dy = ty - e.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= moveLeft) {
            e.x = tx;
            e.y = ty;
            e.progress += dist;
            moveLeft -= dist;
            e.waypointIndex += 1;
          } else {
            e.x += (dx / dist) * moveLeft;
            e.y += (dy / dist) * moveLeft;
            e.progress += moveLeft;
            moveLeft = 0;
          }
        }

        // Reached castle
        if (e.waypointIndex >= lay.waypoints.length) {
          e.dead = true;
          s.hp = Math.max(0, s.hp - e.castleDamage);
          s.shakeTime = s.reducedMotion ? 0 : 0.25;
          s.shakeMag = 3.2;
          playCastleHitSound(!mutedRef.current);
          s.texts.push({
            x: e.x,
            y: e.y - 0.45,
            text: `-${e.castleDamage} ❤`,
            color: '#ff6b6b',
            life: 0.85,
            maxLife: 0.85,
          });
          if (s.hp <= 0) {
            s.phase = 'GAME_OVER';
            s.waveActive = false;
            saveBestScore(s.score);
            playEndSound(false, !mutedRef.current);
            syncHud();
            return;
          }
        }
      }

      // Remove dead enemies
      s.enemies = s.enemies.filter((e) => !e.dead);

      // Towers target & shoot
      const surgeMult = s.surgeTimer > 0 ? 1.38 : 1;
      for (const tower of s.towers) {
        if (tower.recoil > 0) tower.recoil = Math.max(0, tower.recoil - dt * 5);
        if (tower.flash > 0) tower.flash = Math.max(0, tower.flash - dt);
        if (tower.cooldown > 0) {
          tower.cooldown -= simDt * surgeMult;
          continue;
        }
        const st = getTowerStats(tower.type, tower.level);
        const tx = tower.col + 0.5;
        const ty = tower.row + 0.5;

        let best: EnemyEntity | null = null;
        for (const e of s.enemies) {
          if (e.dead) continue;
          const dist = Math.hypot(e.x - tx, e.y - ty);
          if (dist > st.rangeTiles) continue;
          if (!best) {
            best = e;
            continue;
          }
          if (tower.targetMode === 'first' && e.progress > best.progress) best = e;
          else if (tower.targetMode === 'strong' && e.hp > best.hp) best = e;
          else if (tower.targetMode === 'fast' && e.speed > best.speed) best = e;
        }

        if (!best) continue;
        tower.angle = Math.atan2(best.y - ty, best.x - tx);
        tower.cooldown = 1 / st.fireRate;
        tower.recoil = 1;
        playShootSound(tower.type, !mutedRef.current);

        if (tower.type === 'lightning') {
          // Instant chain lightning
          const hitSet = new Set<number>([best.id]);
          const chainPoints: { x: number; y: number }[] = [{ x: tx, y: ty - 0.35 }];
          let currentTarget: EnemyEntity | null = best;
          let curDmg = st.damage;
          for (let jump = 0; jump < st.chainCount && currentTarget; jump += 1) {
            chainPoints.push({ x: currentTarget.x, y: currentTarget.y - 0.1 });
            damageEnemy(s, currentTarget, Math.round(curDmg), true, tower.id);
            curDmg *= 0.78;
            // Find nearest unhit enemy
            let nextTarget: EnemyEntity | null = null;
            let bestDist = 2.4;
            for (const cand of s.enemies) {
              if (cand.dead || hitSet.has(cand.id)) continue;
              const d = Math.hypot(cand.x - currentTarget.x, cand.y - currentTarget.y);
              if (d < bestDist) {
                bestDist = d;
                nextTarget = cand;
              }
            }
            if (nextTarget) hitSet.add(nextTarget.id);
            currentTarget = nextTarget;
          }
          // Add slight zig-zag midpoints
          const jagged: { x: number; y: number }[] = [];
          for (let i = 0; i < chainPoints.length - 1; i += 1) {
            const a = chainPoints[i];
            const b = chainPoints[i + 1];
            jagged.push(a);
            jagged.push({
              x: (a.x + b.x) / 2 + (Math.random() - 0.5) * 0.28,
              y: (a.y + b.y) / 2 + (Math.random() - 0.5) * 0.28,
            });
          }
          jagged.push(chainPoints[chainPoints.length - 1]);
          s.arcs.push({
            points: jagged,
            life: 0.18,
            maxLife: 0.18,
            color: tower.level === 3 ? '#fef08a' : '#d8b4fe',
          });
        } else {
          const dist = Math.max(0.25, Math.hypot(best.x - tx, best.y - ty));
          const speed = TOWER_SPECS[tower.type].projectileSpeed;
          s.projectiles.push({
            id: s.nextId++,
            type: tower.type === 'archer' ? 'arrow' : tower.type === 'cannon' ? 'cannon' : 'frost',
            x: tx,
            y: ty - 0.25,
            startX: tx,
            startY: ty - 0.25,
            targetId: best.id,
            targetX: best.x,
            targetY: best.y,
            progress: 0,
            duration: Math.max(0.08, dist / speed),
            damage: st.damage,
            splashTiles: st.splashTiles,
            slowFactor: st.slowFactor,
            slowDuration: st.slowDuration,
            sourceTowerId: tower.id,
            angle: tower.angle,
          });
        }
      }

      // Update projectiles
      const keptProj: ProjectileEntity[] = [];
      for (const proj of s.projectiles) {
        const target = s.enemies.find((e) => e.id === proj.targetId && !e.dead);
        if (target) {
          proj.targetX = target.x;
          proj.targetY = target.y;
        }
        proj.progress += simDt / proj.duration;
        const t = Math.min(1, proj.progress);
        const arcHeight = proj.type === 'cannon' ? Math.sin(t * Math.PI) * 0.85 : 0;
        const nx = proj.startX + (proj.targetX - proj.startX) * t;
        const ny = proj.startY + (proj.targetY - proj.startY) * t - arcHeight;
        proj.angle = Math.atan2(ny - proj.y, nx - proj.x);
        proj.x = nx;
        proj.y = ny;

        if (proj.progress >= 1) {
          // Impact!
          if (proj.splashTiles > 0) {
            for (const e of s.enemies) {
              if (e.dead) continue;
              const d = Math.hypot(e.x - proj.targetX, e.y - proj.targetY);
              if (d <= proj.splashTiles) {
                const falloff = d < proj.splashTiles * 0.55 ? 1 : 0.72;
                damageEnemy(
                  s,
                  e,
                  Math.round(proj.damage * falloff),
                  false,
                  proj.sourceTowerId
                );
                if (proj.slowFactor > 0) {
                  e.slowTimer = Math.max(e.slowTimer, proj.slowDuration);
                  e.slowFactor = Math.max(e.slowFactor, proj.slowFactor);
                }
              }
            }
            if (proj.type === 'cannon') {
              s.shakeTime = s.reducedMotion ? 0 : 0.1;
              s.shakeMag = 1.6;
            }
            const pCount = proj.type === 'cannon' ? 11 : 7;
            for (let i = 0; i < pCount; i += 1) {
              s.particles.push({
                x: proj.targetX,
                y: proj.targetY,
                vx: (Math.random() - 0.5) * 3.1,
                vy: -0.6 - Math.random() * 2.0,
                size: proj.type === 'cannon' ? 2 : 1,
                color:
                  proj.type === 'cannon'
                    ? i % 3 === 0
                      ? '#ffd166'
                      : i % 2 === 0
                      ? '#ff6b35'
                      : '#495057'
                    : i % 2 === 0
                    ? '#e0f2fe'
                    : '#38bdf8',
                life: 0.36,
                maxLife: 0.36,
                gravity: proj.type === 'cannon' ? 4.5 : 2,
              });
            }
          } else if (target) {
            damageEnemy(s, target, proj.damage, false, proj.sourceTowerId);
            s.particles.push({
              x: proj.targetX,
              y: proj.targetY,
              vx: (Math.random() - 0.5) * 1.6,
              vy: -0.7,
              size: 1,
              color: '#fef08a',
              life: 0.2,
              maxLife: 0.2,
              gravity: 4,
            });
          }
        } else {
          keptProj.push(proj);
        }
      }
      s.projectiles = keptProj;

      // Cleanup dead after splash/lightning
      s.enemies = s.enemies.filter((e) => !e.dead);

      // Arcs, particles & texts
      for (const a of s.arcs) a.life -= dt;
      s.arcs = s.arcs.filter((a) => a.life > 0);

      for (const pt of s.particles) {
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += pt.gravity * dt;
      }
      s.particles = s.particles.filter((pt) => pt.life > 0);

      for (const tx of s.texts) {
        tx.life -= dt;
        tx.y -= dt * 0.85;
      }
      s.texts = s.texts.filter((tx) => tx.life > 0);

      // Wave cleared!
      if (s.waveActive && s.spawnQueue.length === 0 && s.enemies.length === 0) {
        s.waveActive = false;
        const clearBonus = 30 + s.wave * 8;
        s.gold += clearBonus;
        s.score += s.wave * 150;
        saveBestScore(s.score);

        if (!s.endless && s.wave >= TOTAL_WAVES) {
          s.phase = 'VICTORY';
          playEndSound(true, !mutedRef.current);
          syncHud();
          return;
        }

        playUpgradeSound(!mutedRef.current);
        showBanner(`Onda ${s.wave} concluída! +${clearBonus}g`, 2100);
        syncHud();

        // Offer a quick bonus flashcard between waves when deck has cards
        if (items.length > 0 && !modalOpenRef.current) {
          window.setTimeout(() => {
            if (simRef.current.phase === 'PLAYING' && !simRef.current.waveActive && !modalOpenRef.current) {
              openFlashcardChallenge(true);
            }
          }, 600);
        }
      }
    };

    const render = () => {
      const canvas = canvasRef.current;
      const bank = spritesRef.current;
      if (!canvas || !bank) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const s = simRef.current;
      const { mapDef: mDef, layout: lay, pathTiles: pSet, pathOrder: pOrder, padSet: pdSet, waterSet: wSet } =
        layoutRef.current;
      const w = lay.cols * TILE;
      const h = lay.rows * TILE;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.imageSmoothingEnabled = false;

      const shakeX =
        s.shakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * s.shakeMag) : 0;
      const shakeY =
        s.shakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * s.shakeMag) : 0;

      ctx.save();
      ctx.translate(shakeX, shakeY);

      const frame2 = Math.floor(s.simTime * 3) % 2;

      // 1. Base ground + water
      for (let r = 0; r < lay.rows; r += 1) {
        for (let c = 0; c < lay.cols; c += 1) {
          const key = `${c},${r}`;
          const tx = c * TILE;
          const ty = r * TILE;
          if (wSet.has(key)) {
            ctx.drawImage(bank.water[frame2], tx, ty);
          } else {
            const gIdx = (c * 13 + r * 7 + c * r) & 3;
            ctx.drawImage(bank.ground[mDef.theme][gIdx], tx, ty);
          }
        }
      }

      // 2. Road / Bridges with shaded border
      for (let r = 0; r < lay.rows; r += 1) {
        for (let c = 0; c < lay.cols; c += 1) {
          const key = `${c},${r}`;
          if (!pSet.has(key)) continue;
          const tx = c * TILE;
          const ty = r * TILE;

          if (wSet.has(key)) {
            const horiz = pSet.has(`${c - 1},${r}`) || pSet.has(`${c + 1},${r}`);
            ctx.drawImage(horiz ? bank.bridgeH : bank.bridgeV, tx, ty);
            continue;
          }

          const pIdx = (c * 5 + r * 11) % bank.path[mDef.theme].length;
          ctx.drawImage(bank.path[mDef.theme][pIdx], tx, ty);

          // Crisp dark border along non-path sides
          ctx.fillStyle = mDef.theme === 'desert' ? '#5e3c23' : '#6e5229';
          if (!pSet.has(`${c},${r - 1}`)) ctx.fillRect(tx, ty, TILE, 2);
          if (!pSet.has(`${c},${r + 1}`)) ctx.fillRect(tx, ty + TILE - 2, TILE, 2);
          if (!pSet.has(`${c - 1},${r}`)) ctx.fillRect(tx, ty, 2, TILE);
          if (!pSet.has(`${c + 1},${r}`)) ctx.fillRect(tx + TILE - 2, ty, 2, TILE);
        }
      }

      // Subtle animated path chevrons when waiting to start next wave
      if (s.phase === 'PLAYING' && !s.waveActive && pOrder.length > 2) {
        const pulse = Math.floor(s.simTime * 4) % 4;
        ctx.fillStyle = 'rgba(255, 240, 150, 0.52)';
        for (let i = 1; i < pOrder.length - 1; i += 1) {
          if (i % 4 !== pulse) continue;
          const pt = pOrder[i];
          const nx = pOrder[i + 1];
          const cx = pt.col * TILE + TILE / 2;
          const cy = pt.row * TILE + TILE / 2;
          const dc = nx.col - pt.col;
          const dr = nx.row - pt.row;
          if (dc > 0) {
            ctx.fillRect(cx - 2, cy - 3, 2, 2);
            ctx.fillRect(cx, cy - 1, 2, 2);
            ctx.fillRect(cx - 2, cy + 1, 2, 2);
          } else if (dc < 0) {
            ctx.fillRect(cx, cy - 3, 2, 2);
            ctx.fillRect(cx - 2, cy - 1, 2, 2);
            ctx.fillRect(cx, cy + 1, 2, 2);
          } else if (dr > 0) {
            ctx.fillRect(cx - 3, cy - 2, 2, 2);
            ctx.fillRect(cx - 1, cy, 2, 2);
            ctx.fillRect(cx + 1, cy - 2, 2, 2);
          } else {
            ctx.fillRect(cx - 3, cy, 2, 2);
            ctx.fillRect(cx - 1, cy - 2, 2, 2);
            ctx.fillRect(cx + 1, cy, 2, 2);
          }
        }
      }

      // 3. Build pads
      for (const pt of lay.pads) {
        ctx.drawImage(bank.pad[mDef.theme], pt.col * TILE, pt.row * TILE);
      }

      // 4. Scenery decor
      for (const item of lay.decor) {
        const spr = bank.decor[item.kind];
        if (spr) ctx.drawImage(spr, item.col * TILE, item.row * TILE);
      }

      // 5. Hover / selected preview ring
      const hover = hoverTileRef.current;
      if (hover && s.phase === 'PLAYING' && pdSet.has(`${hover.col},${hover.row}`)) {
        const hasTower = s.towers.some((t) => t.col === hover.col && t.row === hover.row);
        if (!hasTower) {
          const spec = TOWER_SPECS[selectedBuildTypeRef.current];
          const afford = s.gold >= spec.cost;
          ctx.save();
          ctx.strokeStyle = afford ? 'rgba(255, 230, 109, 0.7)' : 'rgba(255, 107, 107, 0.7)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(
            (hover.col + 0.5) * TILE,
            (hover.row + 0.5) * TILE,
            spec.rangeTiles * TILE,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = afford ? 0.75 : 0.4;
          ctx.drawImage(bank.towers[spec.type][1], hover.col * TILE, hover.row * TILE);
          ctx.restore();
        }
      }

      // Selected tower range circle
      if (selectedTowerIdRef.current !== null) {
        const sel = s.towers.find((t) => t.id === selectedTowerIdRef.current);
        if (sel) {
          const st = getTowerStats(sel.type, sel.level);
          ctx.save();
          ctx.fillStyle = 'rgba(255, 214, 102, 0.12)';
          ctx.strokeStyle = 'rgba(255, 214, 102, 0.85)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(
            (sel.col + 0.5) * TILE,
            (sel.row + 0.5) * TILE,
            st.rangeTiles * TILE,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.stroke();
          ctx.strokeRect(sel.col * TILE + 1, sel.row * TILE + 1, TILE - 2, TILE - 2);
          ctx.restore();
        }
      }

      // 6. Portal & Castle
      const spawnPt = lay.waypoints[0];
      const castlePt = lay.waypoints[lay.waypoints.length - 1];
      ctx.drawImage(bank.portal[frame2], spawnPt.col * TILE, spawnPt.row * TILE);
      ctx.drawImage(bank.castle[frame2], castlePt.col * TILE, castlePt.row * TILE);

      // Castle mini HP bar above keep
      if (s.phase !== 'TITLE') {
        const bx = castlePt.col * TILE + 2;
        const by = Math.max(1, castlePt.row * TILE - 4);
        const bw = TILE - 4;
        const ratio = Math.max(0, s.hp / s.maxHp);
        ctx.fillStyle = '#111827';
        ctx.fillRect(bx, by, bw, 4);
        ctx.fillStyle = ratio > 0.5 ? '#52b788' : ratio > 0.25 ? '#ffd166' : '#e63946';
        ctx.fillRect(bx + 1, by + 1, Math.round((bw - 2) * ratio), 2);
      }

      // 7. Depth-sorted Towers & Enemies
      type Drawable = { y: number; draw: () => void };
      const drawables: Drawable[] = [];

      for (const tower of s.towers) {
        drawables.push({
          y: tower.row + 0.5,
          draw: () => {
            const spr = bank.towers[tower.type][tower.level];
            const ox = Math.round(tower.col * TILE - Math.cos(tower.angle) * tower.recoil * 1.4);
            const oy = Math.round(tower.row * TILE - Math.sin(tower.angle) * tower.recoil * 1.4);
            ctx.drawImage(spr, ox, oy);
            if (s.surgeTimer > 0) {
              // Surge golden twinkle pixels
              const sparkle = Math.floor(s.simTime * 12 + tower.id) % 3 === 0;
              if (sparkle) {
                ctx.fillStyle = '#fef08a';
                ctx.fillRect(tower.col * TILE + 2, tower.row * TILE + 2, 2, 2);
                ctx.fillRect(tower.col * TILE + TILE - 4, tower.row * TILE + 5, 2, 2);
              }
            }
            if (tower.flash > 0) {
              ctx.fillStyle = `rgba(255,255,255,${Math.min(0.6, tower.flash * 1.8)})`;
              ctx.fillRect(tower.col * TILE + 4, tower.row * TILE + 4, TILE - 8, TILE - 8);
            }
          },
        });
      }

      for (const e of s.enemies) {
        drawables.push({
          y: e.y,
          draw: () => {
            const wf = Math.floor(e.wobblePhase) % 2;
            const spr = bank.enemies[e.type][wf];
            const ex = Math.round(e.x * TILE - TILE / 2);
            const ey = Math.round(e.y * TILE - TILE / 2 - 2);
            ctx.drawImage(spr, ex, ey);
            if (e.slowTimer > 0) {
              ctx.fillStyle = 'rgba(125, 211, 252, 0.35)';
              ctx.fillRect(ex + 5, ey + 6, 14, 12);
            }
            if (e.hitFlash > 0) {
              ctx.fillStyle = 'rgba(255,255,255,0.68)';
              ctx.fillRect(ex + 5, ey + 6, 14, 12);
            }
            // Crisp pixel HP bar
            const bw = e.type === 'boss' ? 18 : 12;
            const bx = Math.round(e.x * TILE - bw / 2);
            const by = ey + (e.type === 'boss' ? 1 : 3);
            const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(bx, by, bw, 3);
            ctx.fillStyle =
              e.type === 'boss' ? '#ff4d6d' : ratio > 0.5 ? '#52b788' : ratio > 0.25 ? '#ffd166' : '#ef4444';
            ctx.fillRect(bx + 1, by + 1, Math.max(1, Math.round((bw - 2) * ratio)), 1);
          },
        });
      }

      drawables.sort((a, b) => a.y - b.y);
      for (const d of drawables) d.draw();

      // 8. Projectiles
      for (const proj of s.projectiles) {
        const pxX = Math.round(proj.x * TILE);
        const pxY = Math.round(proj.y * TILE);
        if (proj.type === 'arrow') {
          ctx.save();
          ctx.translate(pxX, pxY);
          ctx.rotate(proj.angle);
          ctx.fillStyle = '#3b2400';
          ctx.fillRect(-4, -1, 8, 2);
          ctx.fillStyle = '#f5d07a';
          ctx.fillRect(-3, 0, 5, 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(2, -1, 2, 2);
          ctx.restore();
        } else if (proj.type === 'cannon') {
          ctx.fillStyle = '#111317';
          ctx.fillRect(pxX - 3, pxY - 3, 6, 6);
          ctx.fillStyle = '#495057';
          ctx.fillRect(pxX - 2, pxY - 2, 4, 4);
          ctx.fillStyle = '#ff9248';
          ctx.fillRect(pxX - 1, pxY - 2, 1, 1);
        } else {
          ctx.fillStyle = '#0369a1';
          ctx.fillRect(pxX - 2, pxY - 2, 5, 5);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillRect(pxX - 1, pxY - 1, 3, 3);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(pxX, pxY - 1, 1, 1);
        }
      }

      // 9. Lightning arcs
      for (const arc of s.arcs) {
        ctx.save();
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = arc.life > arc.maxLife * 0.5 ? 2 : 1;
        ctx.beginPath();
        arc.points.forEach((pt, i) => {
          const ax = pt.x * TILE;
          const ay = pt.y * TILE;
          if (i === 0) ctx.moveTo(ax, ay);
          else ctx.lineTo(ax, ay);
        });
        ctx.stroke();
        ctx.restore();
      }

      // 10. Particles
      for (const pt of s.particles) {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillRect(Math.round(pt.x * TILE), Math.round(pt.y * TILE), pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // 11. Floating pixel text
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'center';
      for (const tx of s.texts) {
        const fx = Math.round(tx.x * TILE);
        const fy = Math.round(tx.y * TILE);
        ctx.globalAlpha = Math.max(0, Math.min(1, tx.life / (tx.maxLife * 0.7)));
        ctx.fillStyle = '#0f172a';
        ctx.fillText(tx.text, fx + 1, fy + 1);
        ctx.fillStyle = tx.color;
        ctx.fillText(tx.text, fx, fy);
      }
      ctx.globalAlpha = 1;

      // Screen flash on spell
      if (s.flashAlpha > 0) {
        ctx.fillStyle = `rgba(255, 249, 196, ${s.flashAlpha})`;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();
    };

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      tickSim(dt);
      render();

      hudTimer += dt;
      if (hudTimer >= 0.14) {
        hudTimer = 0;
        if (simRef.current.phase === 'PLAYING') {
          syncHud();
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [difficulty, items.length, openFlashcardChallenge, saveBestScore, showBanner, syncHud]);

  const getTileFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const col = Math.floor(((clientX - rect.left) / rect.width) * layout.cols);
    const row = Math.floor(((clientY - rect.top) / rect.height) * layout.rows);
    return { col, row };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getTileFromPointer(e.clientX, e.clientY);
    if (!pt) return;
    placeOrSelectAtTile(pt.col, pt.row);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== 'mouse') return;
    hoverTileRef.current = getTileFromPointer(e.clientX, e.clientY);
  };

  const selTower = hud.selectedTowerInfo;
  const accuracyPct =
    hud.cardsAnswered > 0 ? Math.round((hud.cardsCorrect / hud.cardsAnswered) * 100) : 0;

  return (
    <div className="fixed inset-0 h-[100dvh] z-[120] bg-[#141923] text-[#f1f5f9] flex flex-col overflow-hidden select-none">
      {/* Top Pixel HUD Bar */}
      <header className="shrink-0 min-h-[48px] pt-[env(safe-area-inset-top)] px-2 sm:px-4 bg-[#1c2331] border-b-2 border-[#0e131c] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onExit}
            aria-label="Sair da defesa"
            className="min-w-[36px] min-h-[36px] sm:min-w-[34px] sm:min-h-[34px] bg-[#293347] hover:bg-[#36435e] border-2 border-[#0e131c] shadow-[inset_0_2px_0_rgba(255,255,255,0.1)] flex items-center justify-center text-slate-200 cursor-pointer shrink-0 active:translate-y-[1px]"
          >
            <X size={15} />
          </button>
          <span className="hidden md:inline font-mono text-xs tracking-wide text-[#e8c97a] truncate max-w-[180px]">
            {title}
          </span>
        </div>

        {/* Numeric counters (tabular, zero pill clutter) */}
        <div className="flex items-center gap-3 sm:gap-5 font-mono text-xs sm:text-sm tabular-nums shrink-0">
          <span className="inline-flex items-center gap-1 text-[#ff7b89]" title="Vida da fortaleza">
            <Heart size={13} fill="currentColor" />
            <span>{hud.hp}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#ffd166]" title="Ouro">
            <span className="inline-block w-2.5 h-2.5 bg-[#ffd166] border border-[#8f5f00] rotate-45" />
            <span>{hud.gold}</span>
          </span>
          <span className="text-[#cbd5e1]" title="Onda atual">
            Onda {hud.wave}/{hud.endless ? '∞' : TOTAL_WAVES}
          </span>
          {hud.streak >= 2 && (
            <span className="hidden sm:inline text-[#80ed99]" title="Sequência de acertos">
              {hud.streak}x
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleSpeed}
            aria-label={hud.speedMult === 2 ? 'Velocidade normal' : 'Dobrar velocidade'}
            className={`min-w-[36px] min-h-[36px] sm:min-w-[38px] sm:min-h-[34px] px-1.5 border-2 border-[#0e131c] font-mono text-[11px] inline-flex items-center justify-center gap-0.5 cursor-pointer active:translate-y-[1px] ${
              hud.speedMult === 2
                ? 'bg-[#d4a84f] text-[#171206]'
                : 'bg-[#293347] hover:bg-[#36435e] text-slate-200'
            }`}
          >
            <FastForward size={12} />
            <span>{hud.speedMult}x</span>
          </button>
          <button
            type="button"
            onClick={togglePause}
            disabled={hud.phase !== 'PLAYING' && hud.phase !== 'PAUSED'}
            aria-label={hud.phase === 'PAUSED' ? 'Retomar jogo' : 'Pausar jogo'}
            className="min-w-[36px] min-h-[36px] sm:min-w-[34px] sm:min-h-[34px] bg-[#293347] hover:bg-[#36435e] disabled:opacity-40 border-2 border-[#0e131c] flex items-center justify-center text-slate-200 cursor-pointer active:translate-y-[1px]"
          >
            {hud.phase === 'PAUSED' ? <Play size={14} /> : <Pause size={14} />}
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Ativar som' : 'Silenciar som'}
            className="min-w-[36px] min-h-[36px] sm:min-w-[34px] sm:min-h-[34px] bg-[#293347] hover:bg-[#36435e] border-2 border-[#0e131c] flex items-center justify-center text-slate-200 cursor-pointer active:translate-y-[1px]"
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      </header>

      {/* Main Pixel Battlefield Stage */}
      <main
        ref={stageRef}
        className="relative flex-1 min-h-0 flex items-center justify-center bg-[#121720] p-1 sm:p-3 overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerLeave={() => {
            hoverTileRef.current = null;
          }}
          style={{
            imageRendering: 'pixelated',
            width: canvasDisplaySize ? `${canvasDisplaySize.w}px` : '100%',
            height: canvasDisplaySize ? `${canvasDisplaySize.h}px` : 'auto',
            aspectRatio: `${layout.cols} / ${layout.rows}`,
          }}
          className="max-w-full max-h-full border-2 border-[#0a0d13] shadow-[0_8px_0_rgba(0,0,0,0.45)] cursor-crosshair touch-manipulation"
        />

        {/* Subtle transient wave / alert banner */}
        {bannerText && hud.phase === 'PLAYING' && !challenge && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 bg-[#1b2230]/95 border-2 border-[#d4a84f] px-3.5 py-1.5 font-mono text-[11px] sm:text-xs text-[#fde68a] tracking-wide whitespace-nowrap max-w-[92%] truncate shadow-[0_4px_0_rgba(0,0,0,0.5)]">
            {bannerText}
          </div>
        )}

        {/* Active surge indicator */}
        {hud.surgeActive && hud.phase === 'PLAYING' && !challenge && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 bg-[#1b2230]/90 border border-[#80ed99]/70 px-2.5 py-1 font-mono text-[11px] text-[#80ed99] inline-flex items-center gap-1 whitespace-nowrap">
            <Sparkles size={11} />
            <span>Torres aceleradas!</span>
          </div>
        )}

        {/* Selected Tower Upgrade/Sell Dock */}
        {selTower && hud.phase === 'PLAYING' && !challenge && (
          <div className="absolute bottom-2 left-2 right-2 sm:left-auto sm:right-3 sm:bottom-3 sm:w-[330px] bg-[#1c2331]/98 border-2 border-[#d4a84f] p-2.5 sm:p-3 shadow-[0_6px_0_rgba(0,0,0,0.55)] font-mono text-xs">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                {towerIcons && (
                  <img
                    src={towerIcons[selTower.type]}
                    alt={TOWER_SPECS[selTower.type].name}
                    style={{ imageRendering: 'pixelated' }}
                    className="w-8 h-8 shrink-0 bg-[#2a3448] border border-black/60 p-0.5"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-[#fde68a] truncate">
                    {TOWER_SPECS[selTower.type].name} · Nv.{selTower.level}
                  </div>
                  <div className="text-[11px] text-slate-300 tabular-nums">
                    Dano {selTower.damage} · Alc {selTower.rangeTiles} · {selTower.kills} abates
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  selectedTowerIdRef.current = null;
                  syncHud();
                }}
                aria-label="Fechar painel da torre"
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-2">
              <button
                type="button"
                disabled={selTower.upgradeCost === null || hud.gold < selTower.upgradeCost}
                onClick={upgradeSelectedTower}
                className="min-h-[42px] sm:min-h-[36px] px-2 bg-[#2e7d4f] hover:bg-[#38945e] disabled:bg-[#2a3242] disabled:text-slate-500 border-2 border-[#0e131c] text-white text-[11px] inline-flex flex-col items-center justify-center leading-tight cursor-pointer active:translate-y-[1px]"
              >
                <ArrowUpCircle size={13} />
                <span className="tabular-nums">
                  {selTower.upgradeCost !== null ? `${selTower.upgradeCost}g` : 'Máx.'}
                </span>
              </button>
              <button
                type="button"
                onClick={cycleTargetMode}
                className="min-h-[42px] sm:min-h-[36px] px-2 bg-[#293347] hover:bg-[#36435e] border-2 border-[#0e131c] text-slate-100 text-[11px] inline-flex flex-col items-center justify-center leading-tight cursor-pointer active:translate-y-[1px]"
              >
                <Crosshair size={13} />
                <span>{TARGET_MODE_LABEL[selTower.targetMode]}</span>
              </button>
              <button
                type="button"
                onClick={sellSelectedTower}
                className="min-h-[42px] sm:min-h-[36px] px-2 bg-[#6e2c33] hover:bg-[#873840] border-2 border-[#0e131c] text-rose-100 text-[11px] inline-flex flex-col items-center justify-center leading-tight cursor-pointer active:translate-y-[1px]"
              >
                <Trash2 size={13} />
                <span className="tabular-nums">+{selTower.sellValue}g</span>
              </button>
            </div>
          </div>
        )}

        {/* PAUSED overlay */}
        {hud.phase === 'PAUSED' && !challenge && (
          <div className="absolute inset-0 bg-black/55 flex items-center justify-center p-4">
            <div className="w-full max-w-xs bg-[#1c2331] border-2 border-[#d4a84f] p-5 text-center space-y-4 font-mono shadow-[0_8px_0_rgba(0,0,0,0.55)]">
              <h2 className="text-base text-[#fde68a] tracking-wide">Jogo pausado</h2>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={togglePause}
                  className="min-h-[44px] bg-[#d4a84f] hover:bg-[#e5be67] border-2 border-[#0e131c] text-[#171206] text-xs font-bold cursor-pointer active:translate-y-[1px]"
                >
                  Retomar defesa
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  className="min-h-[44px] bg-[#293347] hover:bg-[#36435e] border-2 border-[#0e131c] text-slate-100 text-xs cursor-pointer active:translate-y-[1px]"
                >
                  Reiniciar partida
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[44px] bg-[#202736] hover:bg-[#2c364a] border-2 border-[#0e131c] text-slate-300 text-xs cursor-pointer active:translate-y-[1px]"
                >
                  Sair para flashcards
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TITLE MENU overlay over live pixel canvas */}
        {hud.phase === 'TITLE' && (
          <div className="absolute inset-0 bg-[#0d121a]/72 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
            <div className="w-full max-w-lg bg-[#1b2230] border-2 border-[#d4a84f] p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-[0_10px_0_rgba(0,0,0,0.6)]">
              <div className="text-center space-y-1.5 border-b border-white/10 pb-3">
                <div className="inline-flex items-center justify-center gap-2 text-[#fde68a]">
                  <Shield size={20} />
                  <h1 className="font-mono text-lg sm:text-2xl font-bold tracking-tight">
                    Bastião dos Cartões
                  </h1>
                </div>
                <p className="text-xs sm:text-[13px] text-slate-300">
                  Defenda a fortaleza com torres pixel art e ganhe ouro acertando seus flashcards.
                </p>
                <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {items.length} {items.length === 1 ? 'card' : 'cards'} no baralho
                  {bestScore > 0 ? ` · Recorde: ${bestScore} pts` : ''}
                </p>
              </div>

              {/* Map selector */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[11px] text-slate-400">Mapa</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {MAP_ORDER.map((id) => {
                    const m = MAPS[id];
                    const active = mapId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setMapId(id)}
                        className={`min-h-[48px] px-3 py-2 text-left border-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#2f3b52] border-[#d4a84f] text-[#fde68a]'
                            : 'bg-[#232b3b] border-[#0e131c] text-slate-200 hover:bg-[#2a3448]'
                        }`}
                      >
                        <div className="font-mono text-xs font-bold leading-snug">{m.name}</div>
                        <div className="text-[10.5px] text-slate-400 leading-tight mt-0.5">
                          {m.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty selector */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[11px] text-slate-400">Dificuldade</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'normal', label: 'Normal', desc: '20 vidas · 150g' },
                      { id: 'hard', label: 'Difícil', desc: '15 vidas · 125g' },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficulty(d.id)}
                      className={`min-h-[44px] px-3 py-1.5 text-left border-2 cursor-pointer ${
                        difficulty === d.id
                          ? 'bg-[#2f3b52] border-[#d4a84f] text-[#fde68a]'
                          : 'bg-[#232b3b] border-[#0e131c] text-slate-200 hover:bg-[#2a3448]'
                      }`}
                    >
                      <div className="font-mono text-xs font-bold">{d.label}</div>
                      <div className="font-mono text-[10.5px] text-slate-400">{d.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick legend */}
              <div className="text-[11px] text-slate-400 leading-relaxed border-t border-white/10 pt-3">
                Toque nos terrenos com cantos claros para construir. Toque em uma torre para melhorar ou vender. Use <span className="text-[#fde68a]">Card +Ouro</span> para ganhar ouro, acelerar torres e carregar o Raio do Combo.
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={startGame}
                  className="flex-1 min-h-[48px] bg-[#d4a84f] hover:bg-[#e5be67] border-2 border-[#0e131c] text-[#171206] font-mono text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer active:translate-y-[1px] shadow-[0_3px_0_#0a0d13]"
                >
                  <Play size={16} fill="currentColor" />
                  <span>Iniciar Defesa</span>
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[44px] sm:min-h-[48px] px-4 bg-[#252e40] hover:bg-[#313c54] border-2 border-[#0e131c] text-slate-300 font-mono text-xs cursor-pointer"
                >
                  Voltar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VICTORY / GAME OVER overlay */}
        {(hud.phase === 'VICTORY' || hud.phase === 'GAME_OVER') && (
          <div className="absolute inset-0 bg-[#0d121a]/80 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#1b2230] border-2 border-[#d4a84f] p-5 space-y-4 text-center shadow-[0_10px_0_rgba(0,0,0,0.65)]">
              <div className="space-y-1">
                <Trophy
                  size={28}
                  className={`mx-auto ${hud.phase === 'VICTORY' ? 'text-[#ffd166]' : 'text-[#ff6b6b]'}`}
                />
                <h2 className="font-mono text-xl font-bold text-[#fde68a]">
                  {hud.phase === 'VICTORY' ? 'Fortaleza salva!' : 'Fortaleza caiu'}
                </h2>
                <p className="text-xs text-slate-400">
                  {hud.phase === 'VICTORY'
                    ? `Você venceu todas as ${TOTAL_WAVES} ondas!`
                    : `Chegou até a onda ${hud.wave}.`}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 border-y border-white/10 py-3 font-mono text-xs tabular-nums">
                <div className="text-left text-slate-400">Pontuação</div>
                <div className="text-right text-[#fde68a] font-bold">{hud.score}</div>
                <div className="text-left text-slate-400">Recorde</div>
                <div className="text-right text-slate-200">{bestScore}</div>
                <div className="text-left text-slate-400">Inimigos</div>
                <div className="text-right text-slate-200">{hud.kills}</div>
                <div className="text-left text-slate-400">Cards certos</div>
                <div className="text-right text-[#80ed99]">
                  {hud.cardsCorrect}/{hud.cardsAnswered} ({accuracyPct}%)
                </div>
                <div className="text-left text-slate-400">Melhor combo</div>
                <div className="text-right text-slate-200">{hud.maxStreak}x</div>
              </div>

              <div className="grid grid-cols-1 gap-2 font-mono">
                {hud.phase === 'VICTORY' && !hud.endless && (
                  <button
                    type="button"
                    onClick={continueEndless}
                    className="min-h-[44px] bg-[#2e7d4f] hover:bg-[#38945e] border-2 border-[#0e131c] text-white text-xs font-bold cursor-pointer"
                  >
                    Continuar no Modo Infinito
                  </button>
                )}
                <button
                  type="button"
                  onClick={startGame}
                  className="min-h-[44px] bg-[#d4a84f] hover:bg-[#e5be67] border-2 border-[#0e131c] text-[#171206] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={14} />
                  <span>Jogar Novamente</span>
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[44px] bg-[#252e40] hover:bg-[#313c54] border-2 border-[#0e131c] text-slate-200 text-xs cursor-pointer"
                >
                  Voltar aos Flashcards
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Flashcard Challenge Sheet (auto-pauses battle) */}
        {challenge && (
          <div className="absolute inset-0 z-30 bg-[#0a0f18]/80 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col bg-[#1b2230] border-t-2 sm:border-2 border-[#d4a84f] shadow-[0_-6px_0_rgba(0,0,0,0.5)] sm:shadow-[0_10px_0_rgba(0,0,0,0.65)] pb-[env(safe-area-inset-bottom)]">
              <div className="shrink-0 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-xs sm:text-sm font-bold text-[#fde68a] truncate">
                    {challenge.isWaveBonus ? 'Bônus de onda · Flashcard' : 'Desafio Flashcard'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                    Acerto: +{40 + Math.min(hud.streak, 5) * 6}g · Torres +38% por 4,5s
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {challenge.choices.length >= 2 && !challenge.answered && (
                    <button
                      type="button"
                      onClick={() =>
                        setChallenge((prev) =>
                          prev ? { ...prev, mode: prev.mode === 'quiz' ? 'flip' : 'quiz' } : null
                        )
                      }
                      className="min-h-[36px] px-2.5 bg-[#293347] hover:bg-[#36435e] border border-white/15 font-mono text-[11px] text-slate-200 cursor-pointer"
                    >
                      {challenge.mode === 'quiz' ? 'Virar' : 'Quiz'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setChallenge(null)}
                    aria-label="Fechar card"
                    className="min-w-[36px] min-h-[36px] bg-[#293347] hover:bg-[#36435e] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                <div className="text-[11px] font-mono text-slate-400 truncate">
                  {challenge.item.deckName}
                </div>

                {/* Front */}
                <div className="bg-[#141a24] border border-white/10 p-3.5 text-sm sm:text-[15px] text-slate-100 leading-relaxed">
                  <FlashcardRichRenderer
                    content={challenge.item.card.front_content}
                    text={challenge.item.card.front}
                  />
                </div>

                {/* Quiz mode */}
                {challenge.mode === 'quiz' && (
                  <div className="space-y-2">
                    {challenge.choices.map((ch, idx) => {
                      const isPicked = challenge.pickedIndex === idx;
                      let cls =
                        'bg-[#252f42] hover:bg-[#303d54] border-[#0e131c] text-slate-100';
                      if (challenge.answered) {
                        if (ch.isCorrect) {
                          cls = 'bg-[#1e5c3a] border-[#80ed99] text-white';
                        } else if (isPicked) {
                          cls = 'bg-[#6e242c] border-[#ff7b89] text-rose-100';
                        } else {
                          cls = 'bg-[#1f2636] border-[#0e131c] text-slate-500 opacity-70';
                        }
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={Boolean(challenge.answered)}
                          onClick={() => handlePickQuizOption(idx)}
                          className={`w-full min-h-[48px] px-3.5 py-2.5 text-left border-2 text-xs sm:text-sm leading-snug flex items-start gap-2.5 cursor-pointer transition-colors disabled:cursor-default ${cls}`}
                        >
                          <span className="font-mono text-[11px] opacity-75 pt-0.5 shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="flex-1 min-w-0 break-words">{ch.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Flip mode */}
                {challenge.mode === 'flip' && (
                  <div className="space-y-3">
                    {!challenge.revealed ? (
                      <button
                        type="button"
                        onClick={() =>
                          setChallenge((prev) => (prev ? { ...prev, revealed: true } : null))
                        }
                        className="w-full min-h-[48px] bg-[#364f78] hover:bg-[#415f91] border-2 border-[#0e131c] font-mono text-xs sm:text-sm text-white font-bold cursor-pointer"
                      >
                        Mostrar resposta
                      </button>
                    ) : (
                      <>
                        <div className="bg-[#18221e] border border-[#52b788]/40 p-3.5 text-sm sm:text-[15px] text-emerald-50 leading-relaxed">
                          <FlashcardRichRenderer
                            content={challenge.item.card.back_content}
                            text={challenge.item.card.back}
                          />
                        </div>
                        {!challenge.answered && (
                          <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                            <button
                              type="button"
                              onClick={() => handleFlipRate('wrong')}
                              className="min-h-[48px] bg-[#6e2c33] hover:bg-[#873840] border-2 border-[#0e131c] text-rose-100 cursor-pointer"
                            >
                              Errei
                              <span className="block text-[10px] opacity-80">+10g</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFlipRate('good')}
                              className="min-h-[48px] bg-[#2e7d4f] hover:bg-[#38945e] border-2 border-[#0e131c] text-white cursor-pointer"
                            >
                              Acertei
                              <span className="block text-[10px] opacity-80">+40g</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFlipRate('mastered')}
                              className="min-h-[48px] bg-[#d4a84f] hover:bg-[#e5be67] border-2 border-[#0e131c] text-[#171206] font-bold cursor-pointer"
                            >
                              Dominei
                              <span className="block text-[10px] opacity-80">+55g</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {challenge.answered && (
                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                    <span
                      className={`font-mono text-xs sm:text-sm font-bold ${
                        challenge.answered === 'correct' ? 'text-[#80ed99]' : 'text-[#ff7b89]'
                      }`}
                    >
                      {challenge.answered === 'correct'
                        ? `Boa! +${challenge.rewardGold}g e torres aceleradas!`
                        : `Quase! +${challenge.rewardGold}g de apoio.`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChallenge(null)}
                      className="min-h-[40px] px-4 bg-[#d4a84f] hover:bg-[#e5be67] border-2 border-[#0e131c] font-mono text-xs font-bold text-[#171206] cursor-pointer shrink-0"
                    >
                      Continuar
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Thumb-Friendly Tower Build & Action Dock */}
      <footer className="shrink-0 bg-[#1c2331] border-t-2 border-[#0e131c] px-2 sm:px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          {/* 4 Towers */}
          <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:gap-2 flex-1 min-w-0">
            {TOWER_ORDER.map((type, idx) => {
              const spec = TOWER_SPECS[type];
              const isSelected = selectedBuildType === type;
              const afford = hud.gold >= spec.cost;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setSelectedBuildType(type);
                    selectedTowerIdRef.current = null;
                    syncHud();
                  }}
                  title={`${spec.name}: ${spec.role} (${spec.cost}g) [tecla ${idx + 1}]`}
                  className={`min-h-[54px] sm:min-h-[52px] sm:w-[92px] px-1.5 sm:px-2 py-1 border-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 cursor-pointer transition-transform active:translate-y-[1px] ${
                    isSelected
                      ? 'bg-[#2f3c56] border-[#d4a84f]'
                      : 'bg-[#242d3e] border-[#0e131c] hover:bg-[#2c374d]'
                  } ${afford ? '' : 'opacity-55'}`}
                >
                  {towerIcons && (
                    <img
                      src={towerIcons[type]}
                      alt={spec.name}
                      style={{ imageRendering: 'pixelated' }}
                      className="w-7 h-7 sm:w-8 sm:h-8 shrink-0"
                    />
                  )}
                  <div className="flex flex-col items-center sm:items-start leading-tight font-mono min-w-0">
                    <span className="text-[10.5px] sm:text-[11px] text-slate-100 truncate">
                      {spec.shortName}
                    </span>
                    <span
                      className={`text-[10px] sm:text-[11px] tabular-nums ${
                        afford ? 'text-[#ffd166]' : 'text-[#ff7b89]'
                      }`}
                    >
                      {spec.cost}g
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Primary Actions: Flashcard + Wave / Global Spell */}
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={hud.phase !== 'PLAYING' || items.length === 0}
              onClick={() => openFlashcardChallenge(false)}
              className="min-h-[44px] sm:min-h-[52px] px-3 bg-[#28598a] hover:bg-[#316ba6] disabled:opacity-40 border-2 border-[#0e131c] text-white font-mono text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:translate-y-[1px] whitespace-nowrap"
            >
              <BookOpen size={14} />
              <span>Card +Ouro</span>
            </button>

            {hud.spellCharge >= 3 && hud.phase === 'PLAYING' ? (
              <button
                type="button"
                onClick={triggerGlobalSpell}
                className="min-h-[44px] sm:min-h-[52px] px-3.5 bg-[#d4a84f] hover:bg-[#e8c36c] border-2 border-[#0e131c] text-[#171206] font-mono text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:translate-y-[1px] whitespace-nowrap"
              >
                <Zap size={14} fill="currentColor" />
                <span>Raio!</span>
              </button>
            ) : !hud.waveActive && hud.phase === 'PLAYING' ? (
              <button
                type="button"
                onClick={startNextWave}
                className="min-h-[44px] sm:min-h-[52px] px-3.5 bg-[#d4a84f] hover:bg-[#e5be67] border-2 border-[#0e131c] text-[#171206] font-mono text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:translate-y-[1px] whitespace-nowrap"
              >
                <Play size={13} fill="currentColor" />
                <span>Onda {hud.wave + 1}</span>
              </button>
            ) : (
              <div
                aria-label="Progresso da onda e carga do raio"
                className="min-h-[44px] sm:min-h-[52px] px-3 bg-[#171d29] border-2 border-[#0e131c] font-mono text-[11px] text-slate-300 flex flex-col items-center justify-center leading-tight tabular-nums whitespace-nowrap"
              >
                <span>{hud.enemiesRemaining} vivos</span>
                <span className="text-[#fde68a] inline-flex items-center gap-1">
                  <Zap size={10} />
                  {hud.spellCharge}/3
                </span>
              </div>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
