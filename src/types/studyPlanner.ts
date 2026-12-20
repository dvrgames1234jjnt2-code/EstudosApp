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

export interface StudyActivityTopicAllocation {
  name: string;
  durationSeconds: number;
  blockType?: StudyBlockType;
  parentTopic?: string;
}

export interface ActiveTimerState {
  entryId: string | null; // null quando sessão avulsa ou iniciada pelo ciclo para vincular ao concluir
  activityId?: string | null; // ID da StudyActivityRecord vinculada
  disciplineId?: string | null;
  topicId?: string | null;
  planId?: string | null;
  blockType?: StudyBlockType;
  cycleItemId?: string | null;
  discipline?: string;
  subjectTitle?: string;
  topicItems?: string[]; // Pacote de assuntos ativos nesta sessão
  activeTopic?: string | null; // Assunto recebendo tempo no momento
  topicTrackedSeconds?: Record<string, number>; // Segundos acumulados por assunto antes do segmento atual
  activeTopicStartedAt?: string | null; // ISO de início/retomada do segmento atual do assunto ativo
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
  updatedAt?: string;
}

export interface CompletedPendingSession {
  session: StudyTimeSession;
  suggestedEntryId: string | null;
  activityId?: string | null;
  disciplineId?: string | null;
  topicId?: string | null;
  planId?: string | null;
  blockType?: StudyBlockType;
  cycleItemId?: string | null;
  discipline?: string;
  subjectTitle?: string;
  topicItems?: string[];
  topicAllocations?: StudyActivityTopicAllocation[];
  hasLiveTopicTracking?: boolean;
  loggedQuestionsDone?: number;
  loggedQuestionsCorrect?: number;
  alreadySyncedQuestionsDone?: number;
  alreadySyncedQuestionsCorrect?: number;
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
  emoji: string;
  textCls: string;
}

export const STUDY_MOOD_OPTIONS: MoodOptionMeta[] = [
  { id: 'disciplinado', label: 'Disciplinado', emoji: '💪', textCls: 'text-blue-300' },
  { id: 'motivado', label: 'Motivado', emoji: '🔥', textCls: 'text-amber-300' },
  { id: 'focado', label: 'Focado', emoji: '🎯', textCls: 'text-cyan-300' },
  { id: 'feliz', label: 'Feliz', emoji: '😄', textCls: 'text-emerald-300' },
  { id: 'normal', label: 'Normal', emoji: '😐', textCls: 'text-slate-300' },
  { id: 'cansado', label: 'Cansado', emoji: '😴', textCls: 'text-orange-300' },
  { id: 'ansioso', label: 'Ansioso', emoji: '😰', textCls: 'text-purple-300' },
  { id: 'triste', label: 'Triste', emoji: '😢', textCls: 'text-rose-300' },
  { id: 'desanimado', label: 'Desanimado', emoji: '😔', textCls: 'text-slate-400' },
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

// ============================================================================
// ARQUITETURA SEPARADA: DISCIPLINAS, PLANOS (CICLO / CRONOGRAMA) E EXECUÇÃO
// ============================================================================

export type StudyBlockType = 'revisao' | 'estudo' | 'questoes' | 'retomada';

export type StudyFocusLevel = 1 | 2 | 3 | 4 | 5;

export type StudyPlanOrganizationMode = 'cycle' | 'schedule';

export type StudyCycleRepeatMode = 'auto_loop' | 'stop_at_end';

export interface StudyBlockMeta {
  id: StudyBlockType;
  label: string;
  description: string;
  suggestedMinutesHint: string;
  badgeCls: string;
  isComplementary?: boolean;
}

export const STUDY_BLOCK_OPTIONS: StudyBlockMeta[] = [
  {
    id: 'revisao',
    label: 'Revisão',
    description: 'Revisão rápida de conteúdos já estudados.',
    suggestedMinutesHint: '5 a 20 min',
    badgeCls: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  },
  {
    id: 'estudo',
    label: 'Estudo',
    description: 'Aprendizado de conteúdos novos ou aprofundamento, podendo incluir fixação.',
    suggestedMinutesHint: '30 a 90 min',
    badgeCls: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
  },
  {
    id: 'questoes',
    label: 'Questões',
    description: 'Resolução de questões como atividade principal, com pequenas revisões complementares.',
    suggestedMinutesHint: '20 a 60 min',
    badgeCls: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200',
  },
  {
    id: 'retomada',
    label: 'Retomada',
    description: 'Recuperação de conteúdos antigos ou praticamente esquecidos.',
    suggestedMinutesHint: 'Complementar',
    badgeCls: 'border-orange-500/40 bg-orange-500/15 text-orange-200',
    isComplementary: true,
  },
];

export interface StudyFocusMeta {
  level: StudyFocusLevel;
  label: string;
  shortLabel: string;
  badgeCls: string;
}

export const STUDY_FOCUS_OPTIONS: StudyFocusMeta[] = [
  { level: 1, label: 'Muito Baixo', shortLabel: '1/5', badgeCls: 'border-rose-500/40 bg-rose-500/15 text-rose-200' },
  { level: 2, label: 'Baixo', shortLabel: '2/5', badgeCls: 'border-orange-500/40 bg-orange-500/15 text-orange-200' },
  { level: 3, label: 'Médio', shortLabel: '3/5', badgeCls: 'border-amber-500/40 bg-amber-500/15 text-amber-200' },
  { level: 4, label: 'Alto', shortLabel: '4/5', badgeCls: 'border-sky-500/40 bg-sky-500/15 text-sky-200' },
  { level: 5, label: 'Hiperfoco', shortLabel: '5/5', badgeCls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' },
];

export type StudyBookCoverStyle = 'classic' | 'linen' | 'leather' | 'minimal';

export const BOOK_COVER_STYLE_OPTIONS: { id: StudyBookCoverStyle; label: string }[] = [
  { id: 'classic', label: 'Clássica' },
  { id: 'linen', label: 'Linho' },
  { id: 'leather', label: 'Couro' },
  { id: 'minimal', label: 'Minimalista' },
];

export const DISCIPLINE_COLOR_OPTIONS: {
  id: string;
  label: string;
  dotCls: string;
  pillCls: string;
  hex: string;
  spineHex: string;
}[] = [
  { id: 'sky', label: 'Azul Celeste', dotCls: 'bg-sky-400', pillCls: 'border-sky-500/35 bg-sky-500/12 text-sky-200', hex: '#0284c7', spineHex: '#0369a1' },
  { id: 'emerald', label: 'Esmeralda', dotCls: 'bg-emerald-400', pillCls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200', hex: '#059669', spineHex: '#047857' },
  { id: 'amber', label: 'Âmbar', dotCls: 'bg-amber-400', pillCls: 'border-amber-500/35 bg-amber-500/12 text-amber-200', hex: '#d97706', spineHex: '#b45309' },
  { id: 'indigo', label: 'Índigo', dotCls: 'bg-indigo-400', pillCls: 'border-indigo-500/35 bg-indigo-500/12 text-indigo-200', hex: '#4f46e5', spineHex: '#4338ca' },
  { id: 'rose', label: 'Carmesim', dotCls: 'bg-rose-400', pillCls: 'border-rose-500/35 bg-rose-500/12 text-rose-200', hex: '#e11d48', spineHex: '#be123c' },
  { id: 'teal', label: 'Turquesa', dotCls: 'bg-teal-400', pillCls: 'border-teal-500/35 bg-teal-500/12 text-teal-200', hex: '#0d9488', spineHex: '#0f766e' },
  { id: 'purple', label: 'Roxo', dotCls: 'bg-purple-400', pillCls: 'border-purple-500/35 bg-purple-500/12 text-purple-200', hex: '#9333ea', spineHex: '#7e22ce' },
  { id: 'orange', label: 'Laranja', dotCls: 'bg-orange-400', pillCls: 'border-orange-500/35 bg-orange-500/12 text-orange-200', hex: '#ea580c', spineHex: '#c2410c' },
  { id: 'cyan', label: 'Ciano', dotCls: 'bg-cyan-400', pillCls: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-200', hex: '#0891b2', spineHex: '#0e7490' },
  { id: 'lime', label: 'Verde-lima', dotCls: 'bg-lime-400', pillCls: 'border-lime-500/35 bg-lime-500/12 text-lime-200', hex: '#65a30d', spineHex: '#4d7c0f' },
  { id: 'fuchsia', label: 'Magenta', dotCls: 'bg-fuchsia-400', pillCls: 'border-fuchsia-500/35 bg-fuchsia-500/12 text-fuchsia-200', hex: '#c026d3', spineHex: '#a21caf' },
  { id: 'pink', label: 'Rosa', dotCls: 'bg-pink-400', pillCls: 'border-pink-500/35 bg-pink-500/12 text-pink-200', hex: '#db2777', spineHex: '#be185d' },
  { id: 'blue', label: 'Azul Royal', dotCls: 'bg-blue-500', pillCls: 'border-blue-500/35 bg-blue-500/12 text-blue-200', hex: '#1d4ed8', spineHex: '#1e40af' },
  { id: 'yellow', label: 'Dourado', dotCls: 'bg-yellow-400', pillCls: 'border-yellow-500/35 bg-yellow-500/12 text-yellow-200', hex: '#ca8a04', spineHex: '#a16207' },
  { id: 'red', label: 'Vermelho', dotCls: 'bg-red-500', pillCls: 'border-red-500/35 bg-red-500/12 text-red-200', hex: '#dc2626', spineHex: '#b91c1c' },
  { id: 'green', label: 'Floresta', dotCls: 'bg-green-500', pillCls: 'border-green-500/35 bg-green-500/12 text-green-200', hex: '#16a34a', spineHex: '#15803d' },
  { id: 'stone', label: 'Café', dotCls: 'bg-stone-400', pillCls: 'border-stone-500/35 bg-stone-500/12 text-stone-200', hex: '#78716c', spineHex: '#57534e' },
  { id: 'slate', label: 'Grafite', dotCls: 'bg-slate-400', pillCls: 'border-slate-500/35 bg-slate-500/12 text-slate-200', hex: '#475569', spineHex: '#334155' },
];

export function getStudyBlockMeta(blockType: StudyBlockType): StudyBlockMeta {
  return STUDY_BLOCK_OPTIONS.find((b) => b.id === blockType) ?? STUDY_BLOCK_OPTIONS[1];
}

export function getStudyFocusMeta(level: StudyFocusLevel): StudyFocusMeta {
  return STUDY_FOCUS_OPTIONS.find((f) => f.level === level) ?? STUDY_FOCUS_OPTIONS[2];
}

export function getDisciplineColorMeta(colorId?: string | null) {
  return DISCIPLINE_COLOR_OPTIONS.find((c) => c.id === colorId) ?? DISCIPLINE_COLOR_OPTIONS[0];
}

export function findDisciplineUsingColor(
  colorId: string,
  disciplines: StudyDiscipline[],
  excludeDisciplineId?: string
): StudyDiscipline | undefined {
  return disciplines.find(
    (d) => !d.archived && d.id !== excludeDisciplineId && d.color === colorId
  );
}

export function getNextAvailableDisciplineColor(
  disciplines: StudyDiscipline[],
  excludeDisciplineId?: string
): string {
  const activeCount = disciplines.filter((d) => !d.archived && d.id !== excludeDisciplineId).length;
  const used = new Set(
    disciplines
      .filter((d) => !d.archived && d.id !== excludeDisciplineId)
      .map((d) => d.color)
  );
  const available = DISCIPLINE_COLOR_OPTIONS.find((c) => !used.has(c.id));
  if (available) return available.id;
  // Fallback distribuído se todas as 18 cores já estiverem em uso
  return DISCIPLINE_COLOR_OPTIONS[activeCount % DISCIPLINE_COLOR_OPTIONS.length].id;
}

export function deduplicateActiveDisciplineColors(disciplines: StudyDiscipline[]): {
  disciplines: StudyDiscipline[];
  changed: boolean;
} {
  const used = new Set<string>();
  let changed = false;
  const next = disciplines.map((d) => {
    if (d.archived) return d;
    if (!used.has(d.color)) {
      used.add(d.color);
      return d;
    }
    const available = DISCIPLINE_COLOR_OPTIONS.find((c) => !used.has(c.id));
    if (!available) {
      used.add(d.color);
      return d;
    }
    used.add(available.id);
    changed = true;
    return { ...d, color: available.id };
  });
  return { disciplines: next, changed };
}

/** Entidade independente de Disciplina, reutilizável em múltiplos planos de estudo. */
export interface StudyDiscipline {
  id: string;
  name: string;
  code?: string;
  color: string;
  coverStyle?: StudyBookCoverStyle;
  coverImageUrl?: string;
  hideCoverTitle?: boolean;
  archived?: boolean;
  subjects?: string[];
  subtopicsByTopic?: Record<string, string[]>;
  weakPoints?: string[];
  createdAt: string;
  updatedAt: string;
}

/** Item da sequência de um Ciclo de Estudos (não depende de dias da semana). */
export interface StudyPlanCycleItem {
  id: string;
  disciplineId: string;
  order: number;
  notes?: string;
}

/** Estado de execução da ordem do Ciclo dentro de um Plano. */
export interface StudyPlanCycleState {
  items: StudyPlanCycleItem[];
  currentIndex: number;
  currentRound: number;
  repeatMode: StudyCycleRepeatMode;
  isRoundCompleted: boolean;
}

/** Associação de Disciplina a uma data planejada no Cronograma de um Plano. */
export interface StudyPlanScheduleItem {
  id: string;
  disciplineId: string;
  plannedDate: string; // YYYY-MM-DD
  timeSlot?: string;
  subjectHint?: string;
  notes?: string;
}

/** Estado da trilha de progressão por plano (tópicos/subtópicos concluídos e subtópicos). */
export interface StudyPlanTrailState {
  completedKeys: string[];
  completedDisciplineIds: string[];
  subtopicsByTopic: Record<string, string[]>;
}

/** Contêiner principal de organização do planejamento. */
export interface StudyPlan {
  id: string;
  name: string;
  description?: string;
  goalLabel?: string;
  deadline?: string | null;
  weeklyGoalMinutes?: number;
  color?: string;
  numberingStyle?: TopicNumberingStyle;
  topics?: StudyTopic[];
  disciplineSettings?: Record<string, StudyPlanDisciplineSettings>;
  coverImageUrl?: string;
  organizationMode: StudyPlanOrganizationMode;
  disciplineIds: string[];
  cycle: StudyPlanCycleState;
  schedule: StudyPlanScheduleItem[];
  trail?: StudyPlanTrailState;
  createdAt: string;
  updatedAt: string;
}

export function makeTrailTopicKey(disciplineId: string, topicName: string): string {
  return `${disciplineId.trim()}::${topicName.trim().toLowerCase()}`;
}

export function makeTrailSubtopicKey(
  disciplineId: string,
  topicName: string,
  subtopicName: string
): string {
  return `${disciplineId.trim()}::${topicName.trim().toLowerCase()}::${subtopicName.trim().toLowerCase()}`;
}

/** Registro independente da execução real de uma atividade. */
export interface StudyActivityRecord {
  id: string;
  planId: string | null;
  disciplineId: string;
  disciplineName: string;
  topicId?: string | null;
  subject: string;
  topics?: StudyActivityTopicAllocation[];
  blockType: StudyBlockType;
  durationSeconds: number;
  pausedSeconds: number;
  mood: StudyMoodType;
  focus?: StudyFocusLevel;
  objective?: string;
  plannedDate: string | null; // YYYY-MM-DD (Data desejada / programada)
  actualDate: string | null; // YYYY-MM-DD (Data realizada — null enquanto apenas programada)
  startedAt: string; // ISO
  endedAt: string; // ISO
  notes?: string;
  weakPoints?: string[];
  cycleRound?: number | null;
  questionsDone?: number;
  questionsCorrect?: number;
  pagesDone?: number;
  createdAt: string;
}

/** Registro unitário do contador rápido de questões (por disciplina e tópico opcional). */
export interface StudyQuestionLogItem {
  id: string;
  disciplineId: string;
  disciplineName: string;
  topic?: string;
  isCorrect: boolean;
  timerSessionId?: string | null;
  activityId?: string | null;
  sessionId?: string | null;
  dateKey: string; // YYYY-MM-DD
  createdAt: string; // ISO
}

export interface StudyQuestionSessionDisciplineSummary {
  disciplineId: string;
  disciplineName: string;
  total: number;
  correct: number;
  wrong: number;
  topics: string[];
}

/** Sessão consolidada do contador de questões (para histórico, análise e vínculo em atividades). */
export interface StudyQuestionSessionRecord {
  id: string;
  title: string;
  dateKey: string; // YYYY-MM-DD
  startedAt: string; // ISO
  endedAt: string; // ISO
  durationSeconds: number;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  disciplineBreakdown: StudyQuestionSessionDisciplineSummary[];
  notes?: string;
  activityIds?: string[];
  timerSessionId?: string | null;
  createdAt: string; // ISO
}

export function normalizeTopicNames(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function formatTopicsPackageTitle(names: string[], fallback = 'Estudo geral'): string {
  const clean = normalizeTopicNames(names);
  if (clean.length === 0) return fallback;
  return clean.join(' · ').slice(0, 280);
}

export function getActivityWeakPoints(
  act: Pick<StudyActivityRecord, 'weakPoints'>
): string[] {
  if (!Array.isArray(act.weakPoints) || act.weakPoints.length === 0) return [];
  return normalizeTopicNames(act.weakPoints.map((w) => String(w ?? '')));
}

export function getActivityTopics(
  act: Pick<StudyActivityRecord, 'subject' | 'topics' | 'durationSeconds'>
): StudyActivityTopicAllocation[] {
  const validBlocks: ReadonlySet<string> = new Set([
    'revisao',
    'estudo',
    'questoes',
    'retomada',
  ]);
  if (Array.isArray(act.topics) && act.topics.length > 0) {
    const seen = new Set<string>();
    const clean: StudyActivityTopicAllocation[] = [];
    for (const item of act.topics) {
      const name = String(item?.name ?? '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const dur = Math.max(0, Math.round(Number(item?.durationSeconds) || 0));
      const rawBlock = typeof item?.blockType === 'string' ? item.blockType.trim() : '';
      const parsedBlock = validBlocks.has(rawBlock) ? (rawBlock as StudyBlockType) : undefined;
      if (seen.has(key)) {
        const existing = clean.find((c) => c.name.toLowerCase() === key);
        if (existing) {
          existing.durationSeconds += dur;
          if (!existing.blockType && parsedBlock) existing.blockType = parsedBlock;
        }
        continue;
      }
      seen.add(key);
      clean.push({
        name,
        durationSeconds: dur,
        ...(parsedBlock ? { blockType: parsedBlock } : {}),
        ...(typeof item?.parentTopic === 'string' && item.parentTopic.trim()
          ? { parentTopic: item.parentTopic.trim() }
          : {}),
      });
    }
    if (clean.length > 0) return clean;
  }
  const fallback = String(act.subject ?? '').trim();
  if (!fallback) return [];
  return [{ name: fallback, durationSeconds: Math.max(0, Math.round(act.durationSeconds || 0)) }];
}

export function getDisciplineSubtopics(
  disc: Pick<StudyDiscipline, 'subtopicsByTopic'> | null | undefined,
  topicName: string
): string[] {
  if (!disc?.subtopicsByTopic) return [];
  const cleanKey = topicName.trim().toLowerCase();
  if (!cleanKey) return [];
  if (Array.isArray(disc.subtopicsByTopic[cleanKey])) {
    return normalizeTopicNames(disc.subtopicsByTopic[cleanKey]);
  }
  for (const [k, list] of Object.entries(disc.subtopicsByTopic)) {
    if (k.trim().toLowerCase() === cleanKey && Array.isArray(list)) {
      return normalizeTopicNames(list);
    }
  }
  return [];
}

export function findParentTopicForSubtopic(
  disc: Pick<StudyDiscipline, 'subjects' | 'subtopicsByTopic'> | null | undefined,
  subtopicName: string
): string | null {
  if (!disc?.subtopicsByTopic) return null;
  const subKey = subtopicName.trim().toLowerCase();
  if (!subKey) return null;
  const parentNameByLower = new Map<string, string>();
  for (const s of disc.subjects ?? []) {
    const clean = s.trim();
    if (clean) parentNameByLower.set(clean.toLowerCase(), clean);
  }
  for (const [rawParentKey, subs] of Object.entries(disc.subtopicsByTopic)) {
    if (!Array.isArray(subs)) continue;
    if (subs.some((item) => item.trim().toLowerCase() === subKey)) {
      const pLower = rawParentKey.trim().toLowerCase();
      return parentNameByLower.get(pLower) ?? rawParentKey.trim();
    }
  }
  return null;
}

export function distributeSecondsAcrossTopics(
  topicNames: string[],
  totalSeconds: number,
  weights?: number[]
): StudyActivityTopicAllocation[] {
  const names = normalizeTopicNames(topicNames);
  if (names.length === 0) return [];
  const total = Math.max(0, Math.round(totalSeconds));
  if (total === 0) {
    return names.map((name) => ({ name, durationSeconds: 0 }));
  }
  const rawWeights = names.map((_, idx) => {
    const w = weights?.[idx];
    return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : 1;
  });
  const weightSum = rawWeights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) {
    return distributeSecondsAcrossTopics(names, total);
  }
  const exactShares = rawWeights.map((w) => (w / weightSum) * total);
  const floored = exactShares.map((s) => Math.floor(s));
  let remainder = total - floored.reduce((acc, s) => acc + s, 0);
  const remainders = exactShares
    .map((s, idx) => ({ idx, rem: s - floored[idx] }))
    .sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remainders.length && remainder > 0; i++) {
    floored[remainders[i].idx] += 1;
    remainder -= 1;
  }
  return names.map((name, idx) => ({
    name,
    durationSeconds: floored[idx],
  }));
}

export function computeLiveTopicSeconds(
  timer: ActiveTimerState,
  nowMs: number
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const name of timer.topicItems ?? []) {
    const clean = name.trim();
    if (clean) result[clean] = 0;
  }
  if (timer.topicTrackedSeconds) {
    for (const [key, val] of Object.entries(timer.topicTrackedSeconds)) {
      const clean = key.trim();
      if (clean) {
        result[clean] = Math.max(0, Math.round(Number(val) || 0));
      }
    }
  }
  if (!timer.isPaused && timer.activeTopic && timer.activeTopicStartedAt) {
    const activeName = timer.activeTopic.trim();
    const startMs = Date.parse(timer.activeTopicStartedAt);
    if (activeName && !Number.isNaN(startMs)) {
      const deltaSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
      result[activeName] = (result[activeName] ?? 0) + deltaSec;
    }
  }
  return result;
}

/** Avança o ponteiro do ciclo ao concluir a disciplina atual. */
export function advancePlanCycleState(cycle: StudyPlanCycleState): StudyPlanCycleState {
  const total = cycle.items.length;
  if (total === 0) return cycle;

  const safeIndex = Math.max(0, Math.min(cycle.currentIndex, total - 1));
  const isLast = safeIndex >= total - 1;

  if (!isLast) {
    return {
      ...cycle,
      currentIndex: safeIndex + 1,
      isRoundCompleted: false,
    };
  }

  if (cycle.repeatMode === 'stop_at_end') {
    return {
      ...cycle,
      currentIndex: safeIndex,
      isRoundCompleted: true,
    };
  }

  // auto_loop: volta automaticamente para a primeira disciplina e incrementa a volta
  return {
    ...cycle,
    currentIndex: 0,
    currentRound: Math.max(1, cycle.currentRound || 1) + 1,
    isRoundCompleted: false,
  };
}

export function blockTypeToActionType(blockType: StudyBlockType): StudySessionActionType {
  if (blockType === 'revisao') return 'revisao';
  if (blockType === 'questoes') return 'pratica';
  if (blockType === 'retomada') return 'retomada';
  return 'estudo';
}

export function actionTypeToBlockType(actionType: StudySessionActionType): StudyBlockType {
  if (actionType === 'revisao') return 'revisao';
  if (actionType === 'pratica') return 'questoes';
  if (actionType === 'retomada') return 'retomada';
  return 'estudo';
}

/* ── Compatibilidade do módulo /plano (StudyPlansMasterApp & workspace) ── */

export type TopicNumberingStyle = 'decimal' | 'roman' | 'alpha' | 'bullet' | 'none';

export type TopicIconId =
  | 'book'
  | 'target'
  | 'brain'
  | 'flame'
  | 'star'
  | 'sparkles'
  | 'zap'
  | 'scale'
  | 'code'
  | 'calculator'
  | 'compass'
  | 'layers'
  | 'flag'
  | 'trophy'
  | 'check'
  | 'puzzle';

export interface StudyTopic {
  id: string;
  disciplineId: string;
  title: string;
  order: number;
  color?: string;
  icon?: TopicIconId;
  method?: string;
  notes?: string;
  priorityTag?: string;
  targetMinutes?: number;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudyPlanDisciplineSettings {
  collapsed?: boolean;
  numberingStyle?: TopicNumberingStyle;
}

export const TOPIC_NUMBERING_OPTIONS: {
  id: TopicNumberingStyle;
  label: string;
  sample: string;
}[] = [
  { id: 'decimal', label: 'Numérica', sample: '1, 2, 3' },
  { id: 'roman', label: 'Romana', sample: 'I, II, III' },
  { id: 'alpha', label: 'Alfabética', sample: 'A, B, C' },
  { id: 'bullet', label: 'Marcador', sample: '•' },
  { id: 'none', label: 'Sem prefixo', sample: '—' },
];

export const STUDY_STRATEGY_PRESETS: string[] = [
  'Leitura + Resumo',
  'Videoaula + Anotações',
  'Questões + Correção',
  'Revisão Ativa',
  'Flashcards',
  'Lei Seca',
  'Simulado',
];

export const TOPIC_PRIORITY_PRESETS: {
  id: string;
  label: string;
  cls: string;
}[] = [
  {
    id: 'alta',
    label: 'Alta prioridade',
    cls: 'border-rose-400/35 bg-rose-500/12 text-rose-200',
  },
  {
    id: 'recorrente',
    label: 'Muito cobrado',
    cls: 'border-amber-400/35 bg-amber-500/12 text-amber-200',
  },
  {
    id: 'revisar',
    label: 'Revisar',
    cls: 'border-sky-400/35 bg-sky-500/12 text-sky-200',
  },
  {
    id: 'base',
    label: 'Base',
    cls: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200',
  },
];

export function getTopicPriorityStyle(priorityTag?: string): string {
  const clean = (priorityTag ?? '').trim().toLowerCase();
  const match = TOPIC_PRIORITY_PRESETS.find(
    (p) => p.label.toLowerCase() === clean || p.id.toLowerCase() === clean
  );
  return match?.cls ?? 'border-[#333846] bg-[#1b1e26] text-[#aeb6c6]';
}

function toRoman(num: number): string {
  const pairs: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, Math.floor(num));
  let out = '';
  for (const [val, sym] of pairs) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

export function formatTopicNumber(indexZeroBased: number, style: TopicNumberingStyle = 'decimal'): string {
  const n = Math.max(0, Math.floor(indexZeroBased)) + 1;
  switch (style) {
    case 'roman':
      return `${toRoman(n)}.`;
    case 'alpha': {
      const code = ((n - 1) % 26) + 65;
      return `${String.fromCharCode(code)}.`;
    }
    case 'bullet':
      return '•';
    case 'none':
      return '';
    case 'decimal':
    default:
      return `${n}.`;
  }
}

export function getStartOfWeekKey(dateKey: string): string {
  const parts = dateKey.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const day = d.getDay(); // 0 = Domingo, 1 = Segunda ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dayStr = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dayStr}`;
}

export interface TopicProgressSummary {
  totalSeconds: number;
  targetMinutes: number;
  questionsDone: number;
  pagesDone: number;
  progressPct: number;
}

export function computeTopicProgress(
  topic: StudyTopic,
  planId: string,
  activities: StudyActivityRecord[]
): TopicProgressSummary {
  let totalSeconds = 0;
  let questionsDone = 0;
  let pagesDone = 0;

  for (const act of activities) {
    if (act.planId && act.planId !== planId) continue;
    if (act.topicId !== topic.id) continue;
    totalSeconds += Math.max(0, act.durationSeconds || 0);
    questionsDone += Math.max(0, act.questionsDone || 0);
    pagesDone += Math.max(0, act.pagesDone || 0);
  }

  const targetMinutes = Math.max(1, topic.targetMinutes || 60);
  const timePct = Math.min(100, Math.round((totalSeconds / (targetMinutes * 60)) * 100));
  const progressPct = topic.completed ? 100 : timePct;

  return {
    totalSeconds,
    targetMinutes,
    questionsDone,
    pagesDone,
    progressPct,
  };
}

export interface DisciplineProgressSummary {
  topicsCount: number;
  completedTopicsCount: number;
  totalSeconds: number;
  progressPct: number;
}

export function computeDisciplineProgress(
  plan: StudyPlan,
  disciplineId: string,
  activities: StudyActivityRecord[]
): DisciplineProgressSummary {
  const topics = (plan.topics ?? []).filter((t) => t.disciplineId === disciplineId);
  const completedTopicsCount = topics.filter((t) => t.completed).length;

  let totalSeconds = 0;
  for (const act of activities) {
    if (act.planId && act.planId !== plan.id) continue;
    if (act.disciplineId !== disciplineId) continue;
    totalSeconds += Math.max(0, act.durationSeconds || 0);
  }

  const progressPct =
    topics.length > 0 ? Math.round((completedTopicsCount / topics.length) * 100) : 0;

  return {
    topicsCount: topics.length,
    completedTopicsCount,
    totalSeconds,
    progressPct,
  };
}

export interface PlanProgressSummary {
  disciplinesCount: number;
  topicsCount: number;
  completedTopicsCount: number;
  totalSeconds: number;
  weeklySeconds: number;
  weeklyGoalMinutes: number;
  weeklyPct: number;
  sessionsCount: number;
  questionsDone: number;
  pagesDone: number;
  progressPct: number;
  daysUntilDeadline: number | null;
}

export function computePlanProgress(
  plan: StudyPlan,
  activities: StudyActivityRecord[],
  todayKey: string
): PlanProgressSummary {
  const topics = plan.topics ?? [];
  const topicsCount = topics.length;
  const completedTopicsCount = topics.filter((t) => t.completed).length;
  const weekStart = getStartOfWeekKey(todayKey);

  let totalSeconds = 0;
  let weeklySeconds = 0;
  let sessionsCount = 0;
  let questionsDone = 0;
  let pagesDone = 0;

  for (const act of activities) {
    if (act.planId !== plan.id) continue;
    sessionsCount += 1;
    const secs = Math.max(0, act.durationSeconds || 0);
    totalSeconds += secs;
    questionsDone += Math.max(0, act.questionsDone || 0);
    pagesDone += Math.max(0, act.pagesDone || 0);
    const dateKey = (act.actualDate || act.plannedDate || '').slice(0, 10);
    if (dateKey && dateKey >= weekStart && dateKey <= todayKey) {
      weeklySeconds += secs;
    }
  }

  const weeklyGoalMinutes = plan.weeklyGoalMinutes ?? 600;
  const weeklyPct =
    weeklyGoalMinutes > 0
      ? Math.min(100, Math.round((weeklySeconds / (weeklyGoalMinutes * 60)) * 100))
      : 0;

  const progressPct =
    topicsCount > 0 ? Math.round((completedTopicsCount / topicsCount) * 100) : 0;

  let daysUntilDeadline: number | null = null;
  if (plan.deadline) {
    const tParts = todayKey.slice(0, 10).split('-').map(Number);
    const dParts = plan.deadline.slice(0, 10).split('-').map(Number);
    if (
      tParts.length === 3 &&
      dParts.length === 3 &&
      !tParts.some(Number.isNaN) &&
      !dParts.some(Number.isNaN)
    ) {
      const todayMs = Date.UTC(tParts[0], tParts[1] - 1, tParts[2]);
      const deadlineMs = Date.UTC(dParts[0], dParts[1] - 1, dParts[2]);
      daysUntilDeadline = Math.round((deadlineMs - todayMs) / 86400000);
    }
  }

  return {
    disciplinesCount: plan.disciplineIds.length,
    topicsCount,
    completedTopicsCount,
    totalSeconds,
    weeklySeconds,
    weeklyGoalMinutes,
    weeklyPct,
    sessionsCount,
    questionsDone,
    pagesDone,
    progressPct,
    daysUntilDeadline,
  };
}
