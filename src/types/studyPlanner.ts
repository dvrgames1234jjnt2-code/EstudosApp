export type StudyPlanStatus =
  | 'estudar'
  | 'estudado'
  | 'revisar'
  | 'revisado'
  | 'praticar'
  | 'praticado'
  | 'retomada'
  | 'retomado';

export type StudyDifficultyType =
  | 'muito_facil'
  | 'facil'
  | 'moderada'
  | 'dificil'
  | 'muito_dificil'
  | 'pegadinha'
  | 'lacuna'
  | 'decoreba'
  | 'densa'
  | 'dominada';

export type StudyMoodType =
  | 'disciplinado'
  | 'motivado'
  | 'focado'
  | 'feliz'
  | 'normal'
  | 'cansado'
  | 'ansioso'
  | 'triste'
  | 'desanimado';

export type StudySessionActionType = 'estudo' | 'revisao' | 'pratica' | 'retomada';

export type TimerMode = 'stopwatch' | 'pomodoro' | 'countdown';

export type PomodoroPhase = 'focus' | 'short_break' | 'long_break';

export type WeekdayId = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Segunda ... 6 = Domingo

export interface StudyPauseInterval {
  pausedAt: string; // ISO
  resumedAt: string | null; // ISO | null enquanto pausada
  reason?: string;
  kind?: 'manual' | 'pomodoro_break';
}

export interface StudyTimeSession {
  id: string;
  actionType: StudySessionActionType;
  startedAt: string; // ISO
  endedAt: string | null; // ISO | null se em andamento
  activeSeconds: number;
  pausedSeconds: number;
  pauseCount: number;
  pauses: StudyPauseInterval[];
  timerMode?: TimerMode;
  targetMinutes?: number;
  pomodoroFocusMinutes?: number;
  pomodoroBreakMinutes?: number;
  pomodoroCyclesCompleted?: number;
  questionsDone?: number;
  questionsCorrect?: number;
  moodAfter?: StudyMoodType;
  sessionNotes?: string;
  discipline?: string;
  subjectHint?: string;
}

export interface ActiveTimerState {
  entryId: string | null; // null quando sessão avulsa ou iniciada pelo ciclo para vincular ao concluir
  cycleItemId?: string | null;
  discipline?: string;
  subjectTitle?: string;
  sessionId: string;
  actionType: StudySessionActionType;
  mode: TimerMode;
  startedAt: string;
  isPaused: boolean;
  currentPauseStartedAt: string | null;
  currentPauseReason?: string;
  currentPauseKind?: 'manual' | 'pomodoro_break';
  pauses: StudyPauseInterval[];
  accumulatedPauseSeconds: number;
  targetSeconds: number;
  pomodoroFocusMinutes: number;
  pomodoroShortBreakMinutes: number;
  pomodoroLongBreakMinutes: number;
  pomodoroCyclesBeforeLongBreak: number;
  pomodoroPhase: PomodoroPhase;
  pomodoroPhaseStartedAt: string;
  pomodoroPhaseAccumulatedPauseSeconds: number;
  pomodoroCyclesCompleted: number;
  soundEnabled: boolean;
  autoStartBreaks: boolean;
}

export interface CompletedPendingSession {
  session: StudyTimeSession;
  suggestedEntryId: string | null;
  cycleItemId?: string | null;
  discipline?: string;
  subjectTitle?: string;
}

export interface StudyCycleItem {
  id: string;
  discipline: string;
  targetMinutes: number;
  defaultActionType: StudySessionActionType;
  weeklyGoalMinutes: number;
  notes: string;
  order: number;
}

export interface WeeklyScheduleSlot {
  id: string;
  weekday: WeekdayId;
  discipline: string;
  topicHint: string;
  plannedMinutes: number;
  actionType: StudySessionActionType;
  timeSlot: string;
  cycleItemId?: string | null;
}

export interface StudyCycleConfig {
  items: StudyCycleItem[];
  currentCycleIndex: number;
  weeklySlots: WeeklyScheduleSlot[];
  updatedAt: string;
}

export interface StudyPlanEntry {
  id: string;
  userId: string;
  title: string;
  discipline: string;
  objective: string;
  status: StudyPlanStatus;
  difficulty: StudyDifficultyType;
  mood: StudyMoodType;
  scheduledDate: string; // YYYY-MM-DD (Data programada)
  actualDate: string | null; // YYYY-MM-DD (Data de fato realizada/revisada)
  nextReviewDate: string | null; // YYYY-MM-DD (Próxima revisão)
  lastActionAt: string | null; // ISO da última revisão/estudo/prática/retomada concluída
  lastActionType: StudySessionActionType | null;
  sessions: StudyTimeSession[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StatusOptionMeta {
  id: StudyPlanStatus;
  label: string;
  isCompleted: boolean;
  actionType: StudySessionActionType;
  badgeCls: string;
}

export const STUDY_STATUS_OPTIONS: StatusOptionMeta[] = [
  {
    id: 'estudar',
    label: 'Estudar',
    isCompleted: false,
    actionType: 'estudo',
    badgeCls: 'border-sky-500/35 bg-sky-500/12 text-sky-200',
  },
  {
    id: 'estudado',
    label: 'Estudado',
    isCompleted: true,
    actionType: 'estudo',
    badgeCls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200',
  },
  {
    id: 'revisar',
    label: 'Revisar',
    isCompleted: false,
    actionType: 'revisao',
    badgeCls: 'border-amber-500/35 bg-amber-500/12 text-amber-200',
  },
  {
    id: 'revisado',
    label: 'Revisado',
    isCompleted: true,
    actionType: 'revisao',
    badgeCls: 'border-teal-500/35 bg-teal-500/12 text-teal-200',
  },
  {
    id: 'praticar',
    label: 'Praticar',
    isCompleted: false,
    actionType: 'pratica',
    badgeCls: 'border-indigo-500/35 bg-indigo-500/12 text-indigo-200',
  },
  {
    id: 'praticado',
    label: 'Praticado',
    isCompleted: true,
    actionType: 'pratica',
    badgeCls: 'border-green-500/35 bg-green-500/12 text-green-200',
  },
  {
    id: 'retomada',
    label: 'Retomada',
    isCompleted: false,
    actionType: 'retomada',
    badgeCls: 'border-orange-500/35 bg-orange-500/12 text-orange-200',
  },
  {
    id: 'retomado',
    label: 'Retomado',
    isCompleted: true,
    actionType: 'retomada',
    badgeCls: 'border-blue-500/35 bg-blue-500/12 text-blue-200',
  },
];

export interface DifficultyOptionMeta {
  id: StudyDifficultyType;
  label: string;
  suggestedNextDays: number;
  textCls: string;
}

export const STUDY_DIFFICULTY_OPTIONS: DifficultyOptionMeta[] = [
  { id: 'muito_facil', label: 'Muito Fácil', suggestedNextDays: 14, textCls: 'text-emerald-300' },
  { id: 'facil', label: 'Fácil', suggestedNextDays: 7, textCls: 'text-green-300' },
  { id: 'moderada', label: 'Moderada', suggestedNextDays: 4, textCls: 'text-sky-300' },
  { id: 'dificil', label: 'Difícil', suggestedNextDays: 2, textCls: 'text-amber-300' },
  { id: 'muito_dificil', label: 'Muito Difícil', suggestedNextDays: 1, textCls: 'text-rose-300' },
  { id: 'pegadinha', label: 'Cheia de Pegadinhas', suggestedNextDays: 2, textCls: 'text-orange-300' },
  { id: 'lacuna', label: 'Lacuna de Base', suggestedNextDays: 1, textCls: 'text-red-300' },
  { id: 'decoreba', label: 'Muita Decoreba', suggestedNextDays: 3, textCls: 'text-purple-300' },
  { id: 'densa', label: 'Cansativa / Densa', suggestedNextDays: 3, textCls: 'text-indigo-300' },
  { id: 'dominada', label: 'Dominada', suggestedNextDays: 21, textCls: 'text-teal-300' },
];

export interface MoodOptionMeta {
  id: StudyMoodType;
  label: string;
  textCls: string;
}

export const STUDY_MOOD_OPTIONS: MoodOptionMeta[] = [
  { id: 'disciplinado', label: 'Disciplinado', textCls: 'text-blue-300' },
  { id: 'motivado', label: 'Motivado', textCls: 'text-amber-300' },
  { id: 'focado', label: 'Focado', textCls: 'text-cyan-300' },
  { id: 'feliz', label: 'Feliz', textCls: 'text-emerald-300' },
  { id: 'normal', label: 'Normal', textCls: 'text-slate-300' },
  { id: 'cansado', label: 'Cansado', textCls: 'text-orange-300' },
  { id: 'ansioso', label: 'Ansioso', textCls: 'text-purple-300' },
  { id: 'triste', label: 'Triste', textCls: 'text-rose-300' },
  { id: 'desanimado', label: 'Desanimado', textCls: 'text-slate-400' },
];

export const WEEKDAY_SCHEDULE_OPTIONS: { id: WeekdayId; short: string; full: string }[] = [
  { id: 0, short: 'Seg', full: 'Segunda-feira' },
  { id: 1, short: 'Ter', full: 'Terça-feira' },
  { id: 2, short: 'Qua', full: 'Quarta-feira' },
  { id: 3, short: 'Qui', full: 'Quinta-feira' },
  { id: 4, short: 'Sex', full: 'Sexta-feira' },
  { id: 5, short: 'Sáb', full: 'Sábado' },
  { id: 6, short: 'Dom', full: 'Domingo' },
];

export const OBJECTIVE_SUGGESTIONS: string[] = [
  'Leitura ativa e resumo',
  'Bateria de questões comentadas',
  'Revisão de erros e pegadinhas',
  'Lei seca e grifos',
  'Revisão rápida de flashcards',
  'Simulado cronometrado do tema',
];

export const DEFAULT_STUDY_CYCLE_CONFIG: StudyCycleConfig = {
  items: [],
  currentCycleIndex: 0,
  weeklySlots: [],
  updatedAt: '',
};

export function getStatusMeta(status: StudyPlanStatus): StatusOptionMeta {
  return (
    STUDY_STATUS_OPTIONS.find((s) => s.id === status) ?? STUDY_STATUS_OPTIONS[0]
  );
}

export function getDifficultyMetaPlan(diff: StudyDifficultyType): DifficultyOptionMeta {
  return (
    STUDY_DIFFICULTY_OPTIONS.find((d) => d.id === diff) ?? STUDY_DIFFICULTY_OPTIONS[2]
  );
}

export function getMoodMeta(mood: StudyMoodType): MoodOptionMeta {
  return STUDY_MOOD_OPTIONS.find((m) => m.id === mood) ?? STUDY_MOOD_OPTIONS[4];
}

export function addDaysToDateKey(baseKey: string, days: number): string {
  const [y, m, d] = baseKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days, 12, 0, 0);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getNextDateKeyForWeekday(targetWeekday: WeekdayId, todayKey: string): string {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  const jsDay = dt.getDay();
  const currentMonIdx = jsDay === 0 ? 6 : jsDay - 1;
  const delta = (targetWeekday - currentMonIdx + 7) % 7;
  return addDaysToDateKey(todayKey, delta);
}

export function formatDateBrShort(dateKey: string | null | undefined): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '—';
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  if (m > 0) {
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  return `${s}s`;
}

export function formatClockHms(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatElapsedSinceAction(
  lastActionAt: string | null,
  actionType: StudySessionActionType | null,
  nowMs = Date.now()
): string {
  if (!lastActionAt) return 'Ainda não realizado';
  const ts = Date.parse(lastActionAt);
  if (Number.isNaN(ts)) return 'Ainda não realizado';
  const diffMs = Math.max(0, nowMs - ts);
  const mins = Math.floor(diffMs / 60000);

  const prefix =
    actionType === 'revisao'
      ? 'Revisado'
      : actionType === 'pratica'
      ? 'Praticado'
      : actionType === 'retomada'
      ? 'Retomado'
      : 'Estudado';

  if (mins < 2) return `${prefix} agora`;
  if (mins < 60) return `${prefix} há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${prefix} há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return `${prefix} há 1 dia`;
  return `${prefix} há ${days} dias`;
}

export function getNextReviewUrgency(
  nextReviewDate: string | null,
  todayKey: string
): {
  kind: 'overdue' | 'today' | 'soon' | 'future' | 'none';
  label: string;
  cls: string;
  diffDays: number | null;
} {
  if (!nextReviewDate || !/^\d{4}-\d{2}-\d{2}$/.test(nextReviewDate)) {
    return {
      kind: 'none',
      label: 'Sem data marcada',
      cls: 'text-slate-500',
      diffDays: null,
    };
  }
  const [y1, m1, d1] = todayKey.split('-').map(Number);
  const [y2, m2, d2] = nextReviewDate.split('-').map(Number);
  const t1 = new Date(y1, (m1 || 1) - 1, d1 || 1, 12, 0, 0).getTime();
  const t2 = new Date(y2, (m2 || 1) - 1, d2 || 1, 12, 0, 0).getTime();
  const diffDays = Math.round((t2 - t1) / 86400000);

  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return {
      kind: 'overdue',
      label: abs === 1 ? 'Atrasada 1 dia' : `Atrasada ${abs} dias`,
      cls: 'text-rose-300',
      diffDays,
    };
  }
  if (diffDays === 0) {
    return {
      kind: 'today',
      label: 'Revisão Hoje',
      cls: 'text-amber-300 font-medium',
      diffDays,
    };
  }
  if (diffDays === 1) {
    return {
      kind: 'soon',
      label: 'Amanhã',
      cls: 'text-blue-300',
      diffDays,
    };
  }
  if (diffDays <= 3) {
    return {
      kind: 'soon',
      label: `Em ${diffDays} dias`,
      cls: 'text-sky-300',
      diffDays,
    };
  }
  return {
    kind: 'future',
    label: `Em ${diffDays} dias`,
    cls: 'text-slate-400',
    diffDays,
  };
}

export function summarizeEntryTime(entry: StudyPlanEntry): {
  totalActiveSeconds: number;
  totalPausedSeconds: number;
  totalPauses: number;
  sessionCount: number;
} {
  let totalActiveSeconds = 0;
  let totalPausedSeconds = 0;
  let totalPauses = 0;
  const sessions = Array.isArray(entry.sessions) ? entry.sessions : [];
  for (const s of sessions) {
    totalActiveSeconds += s.activeSeconds || 0;
    totalPausedSeconds += s.pausedSeconds || 0;
    totalPauses += s.pauseCount || 0;
  }
  return {
    totalActiveSeconds,
    totalPausedSeconds,
    totalPauses,
    sessionCount: sessions.length,
  };
}

export function computeLiveTimerMetrics(timer: ActiveTimerState, nowMs: number) {
  const startMs = Date.parse(timer.startedAt);
  const totalElapsedMs = Math.max(0, nowMs - (Number.isNaN(startMs) ? nowMs : startMs));
  let currentPauseMs = 0;
  if (timer.isPaused && timer.currentPauseStartedAt) {
    const pStart = Date.parse(timer.currentPauseStartedAt);
    if (!Number.isNaN(pStart)) currentPauseMs = Math.max(0, nowMs - pStart);
  }
  const pausedSeconds =
    (timer.accumulatedPauseSeconds || 0) + Math.floor(currentPauseMs / 1000);
  const totalElapsedSeconds = Math.floor(totalElapsedMs / 1000);
  const activeSeconds = Math.max(0, totalElapsedSeconds - pausedSeconds);
  const pauseCount = timer.pauses.length;

  // Cálculo da fase atual (útil para Pomodoro / Contagem Regressiva)
  const phaseStartMs = Date.parse(timer.pomodoroPhaseStartedAt || timer.startedAt);
  const phaseTotalElapsedSec = Math.floor(
    Math.max(0, nowMs - (Number.isNaN(phaseStartMs) ? nowMs : phaseStartMs)) / 1000
  );
  const phasePauseSec =
    (timer.pomodoroPhaseAccumulatedPauseSeconds || 0) + Math.floor(currentPauseMs / 1000);
  const phaseActiveSeconds = Math.max(0, phaseTotalElapsedSec - phasePauseSec);

  const phaseLimitSeconds =
    timer.mode === 'pomodoro'
      ? timer.pomodoroPhase === 'focus'
        ? Math.max(60, (timer.pomodoroFocusMinutes || 25) * 60)
        : timer.pomodoroPhase === 'short_break'
        ? Math.max(60, (timer.pomodoroShortBreakMinutes || 5) * 60)
        : Math.max(60, (timer.pomodoroLongBreakMinutes || 15) * 60)
      : timer.mode === 'countdown'
      ? Math.max(60, timer.targetSeconds || 3600)
      : 0;

  const remainingSeconds =
    phaseLimitSeconds > 0 ? Math.max(0, phaseLimitSeconds - phaseActiveSeconds) : 0;
  const isPhaseFinished = phaseLimitSeconds > 0 && phaseActiveSeconds >= phaseLimitSeconds;
  const progressRatio =
    phaseLimitSeconds > 0 ? Math.min(1, phaseActiveSeconds / phaseLimitSeconds) : 0;

  return {
    activeSeconds,
    pausedSeconds,
    pauseCount,
    phaseActiveSeconds,
    phaseLimitSeconds,
    remainingSeconds,
    isPhaseFinished,
    progressRatio,
  };
}
