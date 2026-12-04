import React from 'react';
import {
  AlertTriangle,
  Anchor,
  BatteryLow,
  BookOpen,
  Brain,
  CheckCircle2,
  CloudRain,
  Coins,
  Compass,
  Cpu,
  Crosshair,
  Crown,
  Feather,
  Flame,
  Ghost,
  Mountain,
  Puzzle,
  RotateCcw,
  Scale,
  Shield,
  ShieldCheck,
  Smile,
  Sparkles,
  Sun,
  Swords,
  Target,
  Terminal,
  Trophy,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type {
  StudyDifficultyType,
  StudyMoodType,
  StudyPlanStatus,
  StudySessionActionType,
} from '@/types/studyPlanner';

export interface DisciplineCrest {
  Icon: LucideIcon;
  colorCls: string;
  bgCls: string;
  borderCls: string;
}

const CREST_PALETTE: DisciplineCrest[] = [
  {
    Icon: Scale,
    colorCls: 'text-sky-300',
    bgCls: 'bg-sky-500/15',
    borderCls: 'border-sky-500/35',
  },
  {
    Icon: Feather,
    colorCls: 'text-amber-300',
    bgCls: 'bg-amber-500/15',
    borderCls: 'border-amber-500/35',
  },
  {
    Icon: Cpu,
    colorCls: 'text-violet-300',
    bgCls: 'bg-violet-500/15',
    borderCls: 'border-violet-500/35',
  },
  {
    Icon: Coins,
    colorCls: 'text-emerald-300',
    bgCls: 'bg-emerald-500/15',
    borderCls: 'border-emerald-500/35',
  },
  {
    Icon: Terminal,
    colorCls: 'text-cyan-300',
    bgCls: 'bg-cyan-500/15',
    borderCls: 'border-cyan-500/35',
  },
  {
    Icon: BookOpen,
    colorCls: 'text-rose-300',
    bgCls: 'bg-rose-500/15',
    borderCls: 'border-rose-500/35',
  },
];

export function getDisciplineCrest(discipline: string): DisciplineCrest {
  const lower = (discipline || '').toLowerCase();
  if (lower.includes('direito') || lower.includes('constit') || lower.includes('adm') || lower.includes('penal')) {
    return CREST_PALETTE[0];
  }
  if (lower.includes('portug') || lower.includes('reda') || lower.includes('lingua')) {
    return CREST_PALETTE[1];
  }
  if (lower.includes('matem') || lower.includes('racioc') || lower.includes('estat')) {
    return CREST_PALETTE[2];
  }
  if (lower.includes('banc') || lower.includes('financ') || lower.includes('econ') || lower.includes('contab')) {
    return CREST_PALETTE[3];
  }
  if (lower.includes('inform') || lower.includes('ti') || lower.includes('dados') || lower.includes('sistema')) {
    return CREST_PALETTE[4];
  }
  let hash = 0;
  for (let i = 0; i < lower.length; i++) {
    hash = (hash * 31 + lower.charCodeAt(i)) >>> 0;
  }
  return CREST_PALETTE[hash % CREST_PALETTE.length];
}

export function DisciplineBadgeIcon({
  discipline,
  size = 14,
}: {
  discipline: string;
  size?: number;
}) {
  const crest = getDisciplineCrest(discipline);
  const IconComp = crest.Icon;
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg border ${crest.bgCls} ${crest.borderCls} ${crest.colorCls} shrink-0`}
      style={{ width: size + 12, height: size + 12 }}
    >
      <IconComp size={size} />
    </span>
  );
}

export const STATUS_GAME_ICON: Record<StudyPlanStatus, LucideIcon> = {
  estudar: Compass,
  estudado: CheckCircle2,
  revisar: RotateCcw,
  revisado: ShieldCheck,
  praticar: Swords,
  praticado: Trophy,
  retomada: Zap,
  retomado: Flame,
};

export const ACTION_GAME_META: Record<
  StudySessionActionType,
  { Icon: LucideIcon; label: string; colorCls: string }
> = {
  estudo: { Icon: BookOpen, label: 'Explorar Conteúdo', colorCls: 'text-sky-300' },
  revisao: { Icon: ShieldCheck, label: 'Reforçar Memória', colorCls: 'text-amber-300' },
  pratica: { Icon: Swords, label: 'Arena de Questões', colorCls: 'text-indigo-300' },
  retomada: { Icon: Zap, label: 'Combo Retomada', colorCls: 'text-orange-300' },
};

export const DIFFICULTY_GAME_META: Record<
  StudyDifficultyType,
  { Icon: LucideIcon; stars: number }
> = {
  muito_facil: { Icon: Feather, stars: 1 },
  facil: { Icon: Sparkles, stars: 2 },
  moderada: { Icon: Target, stars: 3 },
  dificil: { Icon: AlertTriangle, stars: 4 },
  muito_dificil: { Icon: Flame, stars: 5 },
  pegadinha: { Icon: Ghost, stars: 4 },
  lacuna: { Icon: Puzzle, stars: 4 },
  decoreba: { Icon: Brain, stars: 3 },
  densa: { Icon: Mountain, stars: 4 },
  dominada: { Icon: Crown, stars: 1 },
};

export const MOOD_GAME_META: Record<
  StudyMoodType,
  { Icon: LucideIcon; buffLabel: string }
> = {
  disciplinado: { Icon: Shield, buffLabel: 'Escudo Firme' },
  motivado: { Icon: Flame, buffLabel: 'Chama Alta' },
  focado: { Icon: Crosshair, buffLabel: 'Mira Laser' },
  feliz: { Icon: Sun, buffLabel: 'Energia Solar' },
  normal: { Icon: Smile, buffLabel: 'Ritmo Estável' },
  cansado: { Icon: BatteryLow, buffLabel: 'Bateria Baixa' },
  ansioso: { Icon: Wind, buffLabel: 'Respirar Fundo' },
  triste: { Icon: CloudRain, buffLabel: 'Passo Gentil' },
  desanimado: { Icon: Anchor, buffLabel: 'Recomeçar Leve' },
};

export function computeStudyGameProgress(
  totalActiveSeconds: number,
  totalSessions: number
) {
  const xpFromTime = Math.floor(totalActiveSeconds / 90); // 10 XP a cada 15 min
  const xpFromSessions = totalSessions * 15;
  const totalXp = xpFromTime + xpFromSessions;
  const level = Math.floor(totalXp / 120) + 1;
  const currentLevelXp = totalXp % 120;
  const nextLevelPct = Math.round((currentLevelXp / 120) * 100);

  const rankTitle =
    level >= 20
      ? 'Mestre Estrategista'
      : level >= 12
      ? 'Comandante do Foco'
      : level >= 7
      ? 'Guardião da Disciplina'
      : level >= 3
      ? 'Explorador Ágil'
      : 'Aprendiz em Ascensão';

  return {
    totalXp,
    level,
    currentLevelXp,
    xpPerLevel: 120,
    nextLevelPct,
    rankTitle,
  };
}
