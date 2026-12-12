'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart2,
  CheckCircle2,
  Clock,
  Coffee,
  Compass,
  Maximize2,
  Minimize2,
  MoreVertical,
  Pause,
  Play,
  Shield,
  SkipForward,
  Square,
  Trash2,
  Trophy,
} from 'lucide-react';
import type { PomodoroPhase, StudyPauseInterval, TimerMode } from '@/types/studyPlanner';
import { formatClockHms } from '@/types/studyPlanner';

export type TimerVisualStyle = 'orbital' | 'cockpit' | 'zen';
export type TimerAccentTheme = 'sky' | 'emerald' | 'amber' | 'violet';

interface AccentThemeSpec {
  id: TimerAccentTheme;
  label: string;
  primary: string;
  secondary: string;
  glowRgba: string;
  textCls: string;
  barCls: string;
}

export const TIMER_ACCENT_THEMES: Record<TimerAccentTheme, AccentThemeSpec> = {
  sky: {
    id: 'sky',
    label: 'Azul',
    primary: '#38bdf8',
    secondary: '#2563eb',
    glowRgba: 'rgba(56, 189, 248, 0.14)',
    textCls: 'text-sky-300',
    barCls: 'bg-sky-400',
  },
  emerald: {
    id: 'emerald',
    label: 'Esmeralda',
    primary: '#34d399',
    secondary: '#059669',
    glowRgba: 'rgba(52, 211, 153, 0.14)',
    textCls: 'text-emerald-300',
    barCls: 'bg-emerald-400',
  },
  amber: {
    id: 'amber',
    label: 'Ouro',
    primary: '#fbbf24',
    secondary: '#d97706',
    glowRgba: 'rgba(251, 191, 36, 0.14)',
    textCls: 'text-amber-300',
    barCls: 'bg-amber-400',
  },
  violet: {
    id: 'violet',
    label: 'Violeta',
    primary: '#a78bfa',
    secondary: '#7c3aed',
    glowRgba: 'rgba(167, 139, 250, 0.14)',
    textCls: 'text-violet-300',
    barCls: 'bg-violet-400',
  },
};

const ACCENT_THEMES = TIMER_ACCENT_THEMES;

export interface StudyTimerVisualStageProps {
  isActive: boolean;
  isPaused: boolean;
  mode: TimerMode;
  pomodoroPhase: PomodoroPhase;
  pomodoroCyclesCompleted: number;
  pomodoroCyclesBeforeLongBreak?: number;
  displayTimeText: string;
  activeSeconds: number;
  pausedSeconds: number;
  pauseCount: number;
  pauses?: StudyPauseInterval[];
  progressRatio: number;
  title: string;
  subtitle: string;
  phaseBadge: string;
  sessionQuestionsDone?: number;
  sessionQuestionsCorrect?: number;
  isGoalReached?: boolean;
  hideHeader?: boolean;
  visualStyle?: TimerVisualStyle;
  onChangeVisualStyle?: (style: TimerVisualStyle) => void;
  accentTheme?: TimerAccentTheme;
  onChangeAccentTheme?: (theme: TimerAccentTheme) => void;
  fullscreenFocus?: boolean;
  onToggleFullscreen?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onAdvancePhase?: () => void;
  onComplete?: () => void;
  onCancel?: () => void;
}

export default function StudyTimerVisualStage({
  isActive,
  isPaused,
  mode,
  pomodoroPhase,
  pomodoroCyclesCompleted,
  pomodoroCyclesBeforeLongBreak = 4,
  displayTimeText,
  activeSeconds,
  pausedSeconds,
  pauseCount,
  progressRatio,
  title,
  phaseBadge,
  sessionQuestionsDone = 0,
  sessionQuestionsCorrect = 0,
  isGoalReached = false,
  hideHeader = false,
  visualStyle: controlledVisualStyle,
  onChangeVisualStyle,
  accentTheme: controlledAccentTheme,
  onChangeAccentTheme,
  fullscreenFocus: controlledFullscreenFocus,
  onToggleFullscreen,
  onPause,
  onResume,
  onAdvancePhase,
  onComplete,
  onCancel,
}: StudyTimerVisualStageProps) {
  const [internalVisualStyle, setInternalVisualStyle] = useState<TimerVisualStyle>('orbital');
  const [internalAccentTheme, setInternalAccentTheme] = useState<TimerAccentTheme>('sky');
  const [internalFullscreenFocus, setInternalFullscreenFocus] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);

  const visualStyle = controlledVisualStyle ?? internalVisualStyle;
  const accentTheme = controlledAccentTheme ?? internalAccentTheme;
  const fullscreenFocus = controlledFullscreenFocus ?? internalFullscreenFocus;

  const setVisualStyle = (next: TimerVisualStyle) => {
    if (onChangeVisualStyle) onChangeVisualStyle(next);
    else setInternalVisualStyle(next);
  };

  const setAccentTheme = (next: TimerAccentTheme) => {
    if (onChangeAccentTheme) onChangeAccentTheme(next);
    else setInternalAccentTheme(next);
  };

  const toggleFullscreen = () => {
    if (onToggleFullscreen) onToggleFullscreen();
    else setInternalFullscreenFocus((v) => !v);
  };

  const palette = useMemo(() => {
    if (isPaused) {
      return {
        primary: '#f59e0b',
        secondary: '#b45309',
        glowRgba: 'rgba(245, 158, 11, 0.14)',
        textCls: 'text-amber-300',
        barCls: 'bg-amber-400',
      };
    }
    if (isGoalReached) {
      return {
        primary: '#eab308',
        secondary: '#ca8a04',
        glowRgba: 'rgba(234, 179, 8, 0.16)',
        textCls: 'text-yellow-300',
        barCls: 'bg-yellow-400',
      };
    }
    if (mode === 'pomodoro' && pomodoroPhase !== 'focus') {
      return {
        primary: '#10b981',
        secondary: '#047857',
        glowRgba: 'rgba(16, 185, 129, 0.15)',
        textCls: 'text-emerald-300',
        barCls: 'bg-emerald-400',
      };
    }
    return ACCENT_THEMES[accentTheme];
  }, [accentTheme, isGoalReached, isPaused, mode, pomodoroPhase]);

  const clampedProgress = Math.max(0, Math.min(1, progressRatio || 0));
  const totalSessionSeconds = activeSeconds + pausedSeconds;
  const focusEfficiencyPct =
    totalSessionSeconds > 0
      ? Math.round((activeSeconds / totalSessionSeconds) * 100)
      : 100;
  const sessionXpEarned = Math.max(0, Math.floor(activeSeconds / 60));
  const questionAccuracyPct =
    sessionQuestionsDone > 0
      ? Math.round((sessionQuestionsCorrect / sessionQuestionsDone) * 100)
      : null;

  const StageIcon = isGoalReached
    ? Trophy
    : isPaused
    ? Shield
    : mode === 'pomodoro' && pomodoroPhase !== 'focus'
    ? Coffee
    : Clock;

  const outerR = 115;
  const outerCirc = 2 * Math.PI * outerR;
  const innerR = 92;
  const innerCirc = 2 * Math.PI * innerR;
  const secHandRad = (((activeSeconds % 60) / 60) * 360 - 90) * (Math.PI / 180);
  const tipX = 140 + Math.cos(secHandRad) * outerR;
  const tipY = 140 + Math.sin(secHandRad) * outerR;

  const progressEndRad = (clampedProgress * 360 - 90) * (Math.PI / 180);
  const progTipX = 140 + Math.cos(progressEndRad) * innerR;
  const progTipY = 140 + Math.sin(progressEndRad) * innerR;

  const segmentCount = 48;
  const litSegments = Math.max(
    isActive ? 1 : 0,
    Math.round(clampedProgress * segmentCount)
  );

  const totalCycleSlots = Math.max(2, Math.min(6, pomodoroCyclesBeforeLongBreak));
  const currentCycleIndex = pomodoroCyclesCompleted % totalCycleSlots;

  return (
    <div
      className={
        fullscreenFocus
          ? 'fixed inset-3 sm:inset-5 z-50 rounded-2xl border border-white/[0.1] bg-[#101116] shadow-2xl p-5 sm:p-8 flex flex-col justify-between overflow-y-auto'
          : 'relative rounded-xl border border-white/[0.07] bg-[#131418] p-4 sm:p-6 overflow-visible space-y-5'
      }
      style={{
        backgroundImage:
          visualStyle === 'orbital'
            ? `radial-gradient(circle at 28% 50%, ${palette.glowRgba}, transparent 54%)`
            : `radial-gradient(circle at 50% 24%, ${palette.glowRgba}, transparent 58%)`,
      }}
    >
      {/* Cabeçalho renderizado apenas em Tela Cheia ou quando hideHeader=false */}
      {(!hideHeader || fullscreenFocus) && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
              style={{
                borderColor: `${palette.primary}66`,
                backgroundColor: '#18191e',
                color: palette.primary,
              }}
            >
              <StageIcon size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-semibold text-white truncate">
                {title}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
                <span className={palette.textCls}>{phaseBadge}</span>
                {isActive && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-amber-300 font-semibold">+{sessionXpEarned} XP</span>
                  </>
                )}
                {sessionQuestionsDone > 0 && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-emerald-300">
                      {sessionQuestionsDone} quest. ({sessionQuestionsCorrect} acertos)
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleFullscreen}
              title={fullscreenFocus ? 'Restaurar' : 'Tela cheia'}
              className="w-8 h-8 rounded-lg border border-white/[0.08] bg-[#18191e] hover:bg-white/[0.07] text-slate-300 flex items-center justify-center transition-colors"
            >
              {fullscreenFocus ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>

            {!hideHeader && (
              <>
                <button
                  type="button"
                  onClick={() => setPrefsOpen((v) => !v)}
                  title="Preferências visuais"
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                    prefsOpen
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                      : 'border-white/[0.08] bg-[#18191e] hover:bg-white/[0.07] text-slate-300'
                  }`}
                >
                  <MoreVertical size={15} />
                </button>

                {prefsOpen && (
                  <div className="absolute right-0 top-10 z-30 w-64 rounded-xl border border-white/[0.1] bg-[#18191e] p-3.5 shadow-2xl space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-slate-400">Estilo do Visor</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'orbital', label: 'Orbital', Icon: Compass },
                            { id: 'cockpit', label: 'Painel', Icon: BarChart2 },
                            { id: 'zen', label: 'Zen', Icon: Activity },
                          ] as const
                        ).map(({ id, label, Icon }) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setVisualStyle(id);
                              setPrefsOpen(false);
                            }}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 border transition-colors ${
                              visualStyle === id
                                ? 'border-sky-500/50 bg-sky-500/15 text-white'
                                : 'border-white/[0.07] bg-[#131418] text-slate-400 hover:text-white'
                            }`}
                          >
                            <Icon size={12} />
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                      <div className="text-[11px] font-medium text-slate-400">Cor do Relógio</div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(Object.keys(ACCENT_THEMES) as TimerAccentTheme[]).map((tid) => {
                          const spec = ACCENT_THEMES[tid];
                          const selected = accentTheme === tid;
                          return (
                            <button
                              key={tid}
                              type="button"
                              onClick={() => {
                                setAccentTheme(tid);
                                setPrefsOpen(false);
                              }}
                              className={`px-2 py-1.5 rounded-lg border text-[10.5px] flex items-center justify-center gap-1 transition-colors ${
                                selected
                                  ? 'border-white/70 text-white bg-white/[0.08]'
                                  : 'border-white/[0.08] text-slate-400 hover:text-white'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: spec.primary }}
                              />
                              <span>{spec.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Stage Body */}
      {visualStyle === 'orbital' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center py-1">
          {/* Precision Chronograph Dial */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <div
              className={`relative flex items-center justify-center ${
                fullscreenFocus
                  ? 'w-[320px] h-[320px] sm:w-[360px] sm:h-[360px]'
                  : 'w-[264px] h-[264px] sm:w-[292px] sm:h-[292px]'
              }`}
            >
              <svg
                viewBox="0 0 280 280"
                className="w-full h-full overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="timerArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={palette.primary} />
                    <stop offset="100%" stopColor={palette.secondary} />
                  </linearGradient>
                  <filter id="timerGlow" x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="3.2" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Outer machined bezel ring */}
                <circle
                  cx="140"
                  cy="140"
                  r="134"
                  fill="none"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="1"
                />

                {/* 60 Chronograph minute/second graduations */}
                {Array.from({ length: 60 }).map((_, idx) => {
                  const angle = (idx / 60) * Math.PI * 2 - Math.PI / 2;
                  const isMajor = idx % 5 === 0;
                  const r1 = isMajor ? 121 : 125;
                  const r2 = 130;
                  const activeTick = idx <= activeSeconds % 60 && isActive;
                  return (
                    <line
                      key={idx}
                      x1={140 + Math.cos(angle) * r1}
                      y1={140 + Math.sin(angle) * r1}
                      x2={140 + Math.cos(angle) * r2}
                      y2={140 + Math.sin(angle) * r2}
                      stroke={
                        activeTick
                          ? palette.primary
                          : isMajor
                          ? 'rgba(226,232,240,0.42)'
                          : 'rgba(148,163,184,0.16)'
                      }
                      strokeWidth={isMajor ? 1.8 : 1}
                      strokeLinecap="round"
                    />
                  );
                })}

                {/* Outer second sweep track */}
                <circle
                  cx="140"
                  cy="140"
                  r={outerR}
                  fill="none"
                  stroke="rgba(255,255,255,0.045)"
                  strokeWidth="2.5"
                />
                <circle
                  cx="140"
                  cy="140"
                  r={outerR}
                  fill="none"
                  stroke={palette.primary}
                  strokeOpacity={0.38}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={outerCirc}
                  strokeDashoffset={
                    outerCirc * (1 - (isActive ? (activeSeconds % 60) / 60 || 0.02 : 0))
                  }
                  transform="rotate(-90 140 140)"
                  style={{ transition: 'stroke-dashoffset 0.35s linear' }}
                />

                {isActive && (
                  <g filter="url(#timerGlow)">
                    <circle
                      cx={tipX}
                      cy={tipY}
                      r="5"
                      fill={palette.primary}
                      fillOpacity="0.32"
                    />
                    <circle cx={tipX} cy={tipY} r="2.6" fill="#ffffff" />
                  </g>
                )}

                {/* Recessed chronograph face + primary progress arc */}
                <circle
                  cx="140"
                  cy="140"
                  r={innerR}
                  fill="rgba(16, 17, 22, 0.94)"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="9.5"
                />
                <circle
                  cx="140"
                  cy="140"
                  r={innerR}
                  fill="none"
                  stroke="url(#timerArcGrad)"
                  strokeWidth="9.5"
                  strokeLinecap="round"
                  strokeDasharray={innerCirc}
                  strokeDashoffset={innerCirc * (1 - clampedProgress)}
                  transform="rotate(-90 140 140)"
                  filter="url(#timerGlow)"
                  style={{ transition: 'stroke-dashoffset 0.55s ease-out' }}
                />

                <circle
                  cx={progTipX}
                  cy={progTipY}
                  r="4"
                  fill="#ffffff"
                  stroke={palette.primary}
                  strokeWidth="2"
                />

                {/* Crisp static inner dial hairline */}
                <circle
                  cx="140"
                  cy="140"
                  r="76"
                  fill="none"
                  stroke="rgba(255,255,255,0.05)"
                  strokeWidth="1"
                />
              </svg>

              {/* Dial Center Readout */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <span className={`text-[10.5px] font-medium tracking-wide ${palette.textCls} mb-1`}>
                  {phaseBadge}
                </span>
                <div className="text-3xl sm:text-[38px] leading-none font-bold text-white font-mono tabular-nums tracking-tight">
                  {displayTimeText}
                </div>
                <div className="mt-2 text-[11px] font-mono text-slate-400 tabular-nums">
                  {Math.round(clampedProgress * 100)}%
                  {isActive && sessionXpEarned > 0 ? ` · +${sessionXpEarned} XP` : ''}
                </div>
                {sessionQuestionsDone > 0 && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-mono text-emerald-300 tabular-nums">
                    <CheckCircle2 size={10.5} />
                    <span>
                      {sessionQuestionsDone} quest. · {sessionQuestionsCorrect} acertos
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Unified Hairline-Divided Telemetry Instrument Panel */}
          <div className="lg:col-span-6">
            <div className="rounded-xl border border-white/[0.07] bg-[#18191e]/95 divide-y divide-white/[0.07]">
              {/* Section 1: Foco & Tempo */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Foco Líquido</span>
                  <span className={`font-mono font-semibold tabular-nums ${palette.textCls}`}>
                    {focusEfficiencyPct}%
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden flex">
                  <div
                    className={`h-full transition-all duration-500 ${palette.barCls}`}
                    style={{ width: `${focusEfficiencyPct}%` }}
                  />
                  {pausedSeconds > 0 && (
                    <div
                      className="h-full bg-amber-500/70 transition-all duration-500"
                      style={{ width: `${Math.max(0, 100 - focusEfficiencyPct)}%` }}
                    />
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3 pt-1 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="text-slate-500 font-sans">Líquido</div>
                    <div className="text-white font-semibold mt-0.5 text-sm">
                      {formatClockHms(activeSeconds)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Pausado</div>
                    <div className="text-amber-300 font-semibold mt-0.5 text-sm">
                      {formatClockHms(pausedSeconds)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Pausas</div>
                    <div className="text-slate-200 font-semibold mt-0.5 text-sm">
                      {pauseCount}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Questões na Sessão (Caderno + Notion + Contador) */}
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Questões na Sessão</span>
                  <span className="text-[11px] text-slate-500">
                    Caderno · Notion · Contador
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-3 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="text-slate-500 font-sans">Respondidas</div>
                    <div className="text-white font-semibold mt-0.5 text-sm">
                      {sessionQuestionsDone}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Acertos</div>
                    <div className="text-emerald-300 font-semibold mt-0.5 text-sm">
                      {sessionQuestionsCorrect}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Aproveitamento</div>
                    <div className="text-sky-300 font-semibold mt-0.5 text-sm">
                      {questionAccuracyPct !== null ? `${questionAccuracyPct}%` : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Progresso Segmentado */}
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Progresso da Fase</span>
                  <span className="font-mono tabular-nums">
                    {litSegments}/{segmentCount}
                  </span>
                </div>
                <div className="grid grid-cols-12 sm:grid-cols-24 gap-1">
                  {Array.from({ length: segmentCount }).map((_, idx) => {
                    const activeBlock = idx < litSegments;
                    return (
                      <div
                        key={idx}
                        className={`h-2 rounded-[2px] transition-colors duration-300 ${
                          activeBlock ? palette.barCls : 'bg-white/[0.06]'
                        }`}
                        style={
                          activeBlock
                            ? { opacity: 0.45 + (idx / segmentCount) * 0.55 }
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              </div>

              {/* Section 4: Ciclos Pomodoro (when applicable) */}
              {mode === 'pomodoro' && (
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Ciclo Pomodoro</span>
                    <span className="font-mono tabular-nums">
                      {pomodoroCyclesCompleted} concluído(s)
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {Array.from({ length: totalCycleSlots }).map((_, idx) => {
                      const completed = idx < currentCycleIndex;
                      const current = idx === currentCycleIndex && isActive;
                      return (
                        <div
                          key={idx}
                          className={`px-2 py-1.5 rounded-lg border text-center transition-colors ${
                            completed
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                              : current
                              ? 'border-sky-500/45 bg-sky-500/12 text-white'
                              : 'border-white/[0.06] bg-[#131418] text-slate-500'
                          }`}
                        >
                          <div className="text-[10px] font-mono">#{idx + 1}</div>
                          <div className="text-[10.5px] font-medium">
                            {completed ? 'Feito' : current ? 'Atual' : 'Fila'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {visualStyle === 'cockpit' && (
        <div className="space-y-4 py-1">
          <div className="rounded-xl border border-white/[0.07] bg-[#18191e]/85 overflow-hidden">
            <div className="p-5 sm:p-7 text-center space-y-4">
              <div className={`text-[11px] font-medium tracking-wide ${palette.textCls}`}>
                {phaseBadge}
              </div>
              <div className="text-5xl sm:text-7xl font-bold font-mono tabular-nums tracking-tight text-white">
                {displayTimeText}
              </div>

              <div className="max-w-2xl mx-auto pt-1">
                <div className="grid grid-cols-12 sm:grid-cols-24 gap-1">
                  {Array.from({ length: segmentCount }).map((_, idx) => {
                    const activeBlock = idx < litSegments;
                    return (
                      <div
                        key={idx}
                        className={`h-2.5 rounded-[2px] transition-all duration-300 ${
                          activeBlock ? palette.barCls : 'bg-white/[0.06]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 border-t border-white/[0.07] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
              <div className="p-3.5">
                <div className="text-[10.5px] text-slate-400">Líquido</div>
                <div className="text-base font-mono font-semibold text-white tabular-nums mt-0.5">
                  {formatClockHms(activeSeconds)}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[10.5px] text-slate-400">Pausado</div>
                <div className="text-base font-mono font-semibold text-amber-300 tabular-nums mt-0.5">
                  {formatClockHms(pausedSeconds)}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[10.5px] text-slate-400">Foco</div>
                <div
                  className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${palette.textCls}`}
                >
                  {focusEfficiencyPct}%
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[10.5px] text-slate-400">Questões</div>
                <div className="text-base font-mono font-semibold text-emerald-300 tabular-nums mt-0.5">
                  {sessionQuestionsDone}
                  {sessionQuestionsDone > 0 && (
                    <span className="text-xs text-slate-400 font-normal ml-1">
                      ({sessionQuestionsCorrect})
                    </span>
                  )}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[10.5px] text-slate-400">Ciclos</div>
                <div className="text-base font-mono font-semibold text-slate-200 tabular-nums mt-0.5">
                  {pomodoroCyclesCompleted}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {visualStyle === 'zen' && (
        <div className="py-8 sm:py-10 flex flex-col items-center justify-center text-center space-y-5">
          <div className="text-6xl sm:text-8xl font-bold text-white font-mono tabular-nums tracking-tight">
            {displayTimeText}
          </div>

          <div className="w-full max-w-md space-y-2.5">
            <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${palette.barCls}`}
                style={{ width: `${Math.round(clampedProgress * 100)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 tabular-nums">
              <span>{formatClockHms(activeSeconds)}</span>
              {sessionQuestionsDone > 0 && (
                <span className="text-emerald-300">
                  {sessionQuestionsDone} quest. ({sessionQuestionsCorrect} acertos)
                </span>
              )}
              <span>Pausa: {formatClockHms(pausedSeconds)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Barra de ação em Tela Cheia */}
      {fullscreenFocus && isActive && (
        <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center justify-center gap-2.5">
          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Play size={13} />
              <span>Retomar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPause}
              className="px-4 py-2 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Pause size={13} />
              <span>Pausar</span>
            </button>
          )}

          {mode === 'pomodoro' && onAdvancePhase && (
            <button
              type="button"
              onClick={onAdvancePhase}
              className="px-3.5 py-2 rounded-lg border border-white/[0.09] bg-[#18191e] hover:bg-white/[0.07] text-xs text-slate-200 inline-flex items-center gap-1.5"
            >
              <SkipForward size={13} className="text-sky-400" />
              <span>Avançar Fase</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (onToggleFullscreen) {
                if (fullscreenFocus) onToggleFullscreen();
              } else {
                setInternalFullscreenFocus(false);
              }
              onComplete?.();
            }}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Square size={12} />
            <span>Concluir</span>
          </button>

          {onCancel && (
            <button
              type="button"
              onClick={() => {
                if (onToggleFullscreen) {
                  if (fullscreenFocus) onToggleFullscreen();
                } else {
                  setInternalFullscreenFocus(false);
                }
                onCancel();
              }}
              className="px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/20 text-rose-200 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Trash2 size={12} />
              <span>Cancelar</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
