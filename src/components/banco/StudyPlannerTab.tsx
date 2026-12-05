'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Calendar,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Eye,
  History,
  Home,
  Landmark,
  Layers,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Repeat,
  Rocket,
  Search,
  Settings,
  Sparkles,
  Square,
  Target,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  addDaysToDateKey,
  computeLiveTimerMetrics,
  formatClockHms,
  formatDateBrShort,
  formatDurationSeconds,
  formatElapsedSinceAction,
  getDifficultyMetaPlan,
  getMoodMeta,
  getNextDateKeyForWeekday,
  getNextReviewUrgency,
  getStatusMeta,
  OBJECTIVE_SUGGESTIONS,
  STUDY_DIFFICULTY_OPTIONS,
  STUDY_MOOD_OPTIONS,
  STUDY_STATUS_OPTIONS,
  summarizeEntryTime,
  WEEKDAY_SCHEDULE_OPTIONS,
  type ActiveTimerState,
  type CompletedPendingSession,
  type StudyActivityRecord,
  type StudyCycleConfig,
  type StudyDifficultyType,
  type StudyDiscipline,
  type StudyMoodType,
  type StudyPlan,
  type StudyPlanEntry,
  type StudyPlanStatus,
  type StudySessionActionType,
  type StudyTimeSession,
} from '@/types/studyPlanner';
import {
  apiAdvancePlanCycle,
  apiCreateActivityRecord,
  apiCreateDiscipline,
  apiCreateStudyPlan,
  apiDeleteActivityRecord,
  apiDeleteDiscipline,
  apiDeleteStudyPlan,
  apiSetActiveStudyPlan,
  apiStartNextPlanRound,
  apiUpdateDiscipline,
  apiUpdateStudyPlan,
  fetchStudyPlannerBundle,
  readActivePlanIdCache,
  readActivitiesCache,
  readDisciplinesCache,
  readPlansCache,
  type CreateStudyEntryInput,
} from '@/services/studyPlannerClient';
import StudyIntelligentTimer, {
  PendingCompletionDialog,
  type StartIntelligentTimerOptions,
} from './StudyIntelligentTimer';
import StudyCycleScheduleView from './StudyCycleScheduleView';
import StudyPlansAndDisciplinesView from './StudyPlansAndDisciplinesView';
import StudyExecutionAndHistoryView from './StudyExecutionAndHistoryView';
import StudyBenchWorkspace from './StudyBenchWorkspace';
import {
  computeStudyGameProgress,
  DIFFICULTY_GAME_META,
  DisciplineBadgeIcon,
  MOOD_GAME_META,
  STATUS_GAME_ICON,
} from './studyPlannerGameUi';

interface StudyPlannerTabProps {
  userId?: string;
  entries: StudyPlanEntry[];
  cycleConfig: StudyCycleConfig;
  loading: boolean;
  activeTimer: ActiveTimerState | null;
  pendingCompletion: CompletedPendingSession | null;
  onStartIntelligentTimer: (opts: StartIntelligentTimerOptions) => void;
  onPauseTimer: (reason?: string) => void;
  onResumeTimer: () => void;
  onAdvancePomodoroPhase: () => void;
  onResetCurrentPhase: () => void;
  onRequestCompleteTimer: () => void;
  onCancelTimer: () => void;
  onToggleTimerSound: () => void;
  onLinkPendingToExistingEntry: (
    entryId: string,
    enrichedSession: StudyTimeSession,
    advanceCycle: boolean
  ) => Promise<void>;
  onCreateEntryFromPendingSession: (
    input: CreateStudyEntryInput,
    advanceCycle: boolean
  ) => Promise<void>;
  onDismissPendingCompletion: () => void;
  onCreateEntry: (input: CreateStudyEntryInput) => Promise<void>;
  onUpdateEntry: (entryId: string, patch: Partial<StudyPlanEntry>) => Promise<void>;
  onChangeStatus: (entryId: string, status: StudyPlanStatus) => Promise<void>;
  onLogManualSession: (entryId: string, session: StudyTimeSession) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
  onSaveCycleConfig: (next: StudyCycleConfig) => Promise<void>;
}

type PlannerSubTab = 'bench' | 'plans' | 'disciplines' | 'execute' | 'table' | 'timer' | 'cycle';
type UrgencyFilter = 'all' | 'overdue' | 'today' | 'soon' | 'pending' | 'completed';

function formatIsoClock(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatIsoShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

const ACTION_TYPE_LABELS: Record<StudySessionActionType, string> = {
  estudo: 'Estudo',
  revisao: 'Revisão',
  pratica: 'Prática',
  retomada: 'Retomada',
};

export default function StudyPlannerTab({
  userId = 'guest',
  entries,
  cycleConfig,
  loading,
  activeTimer,
  pendingCompletion,
  onStartIntelligentTimer,
  onPauseTimer,
  onResumeTimer,
  onAdvancePomodoroPhase,
  onResetCurrentPhase,
  onRequestCompleteTimer,
  onCancelTimer,
  onToggleTimerSound,
  onLinkPendingToExistingEntry,
  onCreateEntryFromPendingSession,
  onDismissPendingCompletion,
  onCreateEntry,
  onUpdateEntry,
  onChangeStatus,
  onLogManualSession,
  onDeleteEntry,
  onSaveCycleConfig,
}: StudyPlannerTabProps) {
  const [subTab, setSubTab] = useState<PlannerSubTab>('bench');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Estado da Arquitetura Separada: Disciplinas, Planos (Ciclo/Cronograma) e Histórico Independente
  const [disciplines, setDisciplines] = useState<StudyDiscipline[]>(() =>
    readDisciplinesCache(userId)
  );
  const [plans, setPlans] = useState<StudyPlan[]>(() => readPlansCache(userId));
  const [activePlanId, setActivePlanId] = useState<string | null>(() =>
    readActivePlanIdCache(userId)
  );
  const [activities, setActivities] = useState<StudyActivityRecord[]>(() =>
    readActivitiesCache(userId)
  );
  const [preselectedExecution, setPreselectedExecution] = useState<{
    planId?: string | null;
    disciplineId?: string;
    subjectHint?: string;
    plannedDate?: string | null;
    cycleRound?: number | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchStudyPlannerBundle(userId).then((bundle) => {
      if (!active) return;
      if (Array.isArray(bundle.disciplines)) setDisciplines(bundle.disciplines);
      if (Array.isArray(bundle.plans)) setPlans(bundle.plans);
      if (bundle.activePlanId !== undefined) setActivePlanId(bundle.activePlanId ?? null);
      if (Array.isArray(bundle.activities)) setActivities(bundle.activities);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const applyBundle = (bundle: {
    disciplines?: StudyDiscipline[];
    plans?: StudyPlan[];
    activePlanId?: string | null;
    activities?: StudyActivityRecord[];
  }) => {
    if (Array.isArray(bundle.disciplines)) setDisciplines(bundle.disciplines);
    if (Array.isArray(bundle.plans)) setPlans(bundle.plans);
    if (bundle.activePlanId !== undefined) setActivePlanId(bundle.activePlanId ?? null);
    if (Array.isArray(bundle.activities)) setActivities(bundle.activities);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StudyPlanStatus | 'all'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<StudyDifficultyType | 'all'>('all');
  const [moodFilter, setMoodFilter] = useState<StudyMoodType | 'all'>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('all');

  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [inspectedDiscipline, setInspectedDiscipline] = useState<string | null>(null);
  const [headerPrefsOpen, setHeaderPrefsOpen] = useState(false);
  const [showRadar, setShowRadar] = useState(true);
  const [showXpBar, setShowXpBar] = useState(true);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  // Modal Criar (Progressivo 3 Passos) / Editar
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<StudyPlanEntry | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formDiscipline, setFormDiscipline] = useState('');
  const [formObjective, setFormObjective] = useState('');
  const [formStatus, setFormStatus] = useState<StudyPlanStatus>('estudar');
  const [formDifficulty, setFormDifficulty] = useState<StudyDifficultyType>('moderada');
  const [formMood, setFormMood] = useState<StudyMoodType>('disciplinado');
  const [formScheduledDate, setFormScheduledDate] = useState(() => formatLocalDateKey(new Date()));
  const [formActualDate, setFormActualDate] = useState('');
  const [formNextReviewDate, setFormNextReviewDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formManualMinutes, setFormManualMinutes] = useState('');
  const [formManualPauseMinutes, setFormManualPauseMinutes] = useState('');
  const [formManualPauseCount, setFormManualPauseCount] = useState('');

  // Registro rápido de sessão manual na linha expandida
  const [manualSessionEntryId, setManualSessionEntryId] = useState<string | null>(null);
  const [manualActionType, setManualActionType] = useState<StudySessionActionType>('revisao');
  const [manualMins, setManualMins] = useState('30');
  const [manualPausedMins, setManualPausedMins] = useState('0');
  const [manualPausesQty, setManualPausesQty] = useState('0');
  const [savingManualSession, setSavingManualSession] = useState(false);

  useEffect(() => {
    const intervalMs = activeTimer ? 1000 : 30000;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeTimer]);

  const todayKey = useMemo(() => formatLocalDateKey(new Date(nowMs)), [nowMs]);

  const activeEntry = useMemo(
    () =>
      activeTimer?.entryId
        ? entries.find((e) => e.id === activeTimer.entryId) ?? null
        : null,
    [activeTimer, entries]
  );

  const liveTimerStats = useMemo(
    () => (activeTimer ? computeLiveTimerMetrics(activeTimer, nowMs) : null),
    [activeTimer, nowMs]
  );

  const knownDisciplines = useMemo(() => {
    const set = new Set<string>();
    for (const item of cycleConfig.items) set.add(item.discipline);
    for (const slot of cycleConfig.weeklySlots) set.add(slot.discipline);
    for (const entry of entries) if (entry.discipline) set.add(entry.discipline);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cycleConfig.items, cycleConfig.weeklySlots, entries]);

  // Informações do Ciclo & Cronograma para a matéria selecionada (na tabela OU no criador progressivo)
  const getDisciplineConnection = (disciplineName: string | null) => {
    if (!disciplineName || !disciplineName.trim()) return null;
    const key = disciplineName.trim().toLowerCase();
    const cycleIdx = cycleConfig.items.findIndex(
      (i) => i.discipline.trim().toLowerCase() === key
    );
    const cycleItem = cycleIdx >= 0 ? cycleConfig.items[cycleIdx] : null;
    const weeklySlots = cycleConfig.weeklySlots.filter(
      (s) => s.discipline.trim().toLowerCase() === key
    );
    const totalLoggedSeconds = entries
      .filter((e) => e.discipline.trim().toLowerCase() === key)
      .reduce((acc, e) => acc + summarizeEntryTime(e).totalActiveSeconds, 0);

    return {
      discipline: disciplineName.trim(),
      cycleIdx,
      cycleItem,
      weeklySlots,
      totalLoggedSeconds,
    };
  };

  const inspectedConnection = useMemo(
    () => getDisciplineConnection(inspectedDiscipline),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inspectedDiscipline, cycleConfig, entries]
  );

  const wizardDisciplineConnection = useMemo(
    () => getDisciplineConnection(formDiscipline),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [formDiscipline, cycleConfig, entries]
  );

  const overviewStats = useMemo(() => {
    let overdue = 0;
    let dueToday = 0;
    let dueSoon = 0;
    let totalActiveSeconds = 0;
    let totalSessions = 0;
    let totalPauses = 0;
    let todayStudiedSeconds = 0;

    for (const entry of entries) {
      const urg = getNextReviewUrgency(entry.nextReviewDate, todayKey);
      if (urg.kind === 'overdue') overdue += 1;
      else if (urg.kind === 'today') dueToday += 1;
      else if (urg.kind === 'soon') dueSoon += 1;

      const summary = summarizeEntryTime(entry);
      totalActiveSeconds += summary.totalActiveSeconds;
      totalSessions += summary.sessionCount;
      totalPauses += summary.totalPauses;

      for (const s of entry.sessions) {
        const sDay = (s.endedAt || s.startedAt).slice(0, 10);
        if (sDay === todayKey) {
          todayStudiedSeconds += s.activeSeconds || 0;
        }
      }
    }

    return {
      overdue,
      dueToday,
      dueSoon,
      totalActiveSeconds,
      totalSessions,
      totalPauses,
      todayStudiedSeconds,
    };
  }, [entries, todayKey]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (q) {
        const hay = `${entry.title} ${entry.discipline} ${entry.objective} ${entry.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (difficultyFilter !== 'all' && entry.difficulty !== difficultyFilter) return false;
      if (moodFilter !== 'all' && entry.mood !== moodFilter) return false;

      if (urgencyFilter !== 'all') {
        const urg = getNextReviewUrgency(entry.nextReviewDate, todayKey);
        const st = getStatusMeta(entry.status);
        if (urgencyFilter === 'overdue' && urg.kind !== 'overdue') return false;
        if (urgencyFilter === 'today' && urg.kind !== 'today') return false;
        if (urgencyFilter === 'soon' && urg.kind !== 'soon') return false;
        if (urgencyFilter === 'pending' && st.isCompleted) return false;
        if (urgencyFilter === 'completed' && !st.isCompleted) return false;
      }
      return true;
    });
  }, [
    entries,
    searchQuery,
    statusFilter,
    difficultyFilter,
    moodFilter,
    urgencyFilter,
    todayKey,
  ]);

  const openProgressiveCreate = (opts?: {
    presetMode?: 'programar' | 'registrar';
    discipline?: string;
    title?: string;
    actionType?: StudySessionActionType;
    scheduledDate?: string;
  }) => {
    const today = formatLocalDateKey(new Date());
    const isCompleted = opts?.presetMode === 'registrar';
    let initialStatus: StudyPlanStatus = isCompleted ? 'estudado' : 'estudar';
    if (opts?.actionType === 'revisao') {
      initialStatus = isCompleted ? 'revisado' : 'revisar';
    } else if (opts?.actionType === 'pratica') {
      initialStatus = isCompleted ? 'praticado' : 'praticar';
    } else if (opts?.actionType === 'retomada') {
      initialStatus = isCompleted ? 'retomado' : 'retomada';
    }

    setEditingEntry(null);
    setFormError(null);
    setFormDiscipline(opts?.discipline ?? '');
    setFormTitle(opts?.title ?? '');
    setFormObjective('');
    setFormStatus(initialStatus);
    setFormDifficulty('moderada');
    setFormMood('disciplinado');
    setFormScheduledDate(opts?.scheduledDate ?? today);
    setFormActualDate(isCompleted ? today : '');
    setFormNextReviewDate('');
    setFormNotes('');
    setFormManualMinutes('');
    setFormManualPauseMinutes('');
    setFormManualPauseCount('');
    // Se já veio com matéria pré-selecionada do ciclo/cronograma, começa no passo 2 se tiver disciplina!
    setWizardStep(opts?.discipline ? 2 : 1);
    setModalOpen(true);
  };

  const openEditModal = (entry: StudyPlanEntry) => {
    setEditingEntry(entry);
    setFormError(null);
    setFormTitle(entry.title);
    setFormDiscipline(entry.discipline);
    setFormObjective(entry.objective);
    setFormStatus(entry.status);
    setFormDifficulty(entry.difficulty);
    setFormMood(entry.mood);
    setFormScheduledDate(entry.scheduledDate || todayKey);
    setFormActualDate(entry.actualDate || '');
    setFormNextReviewDate(entry.nextReviewDate || '');
    setFormNotes(entry.notes || '');
    setFormManualMinutes('');
    setFormManualPauseMinutes('');
    setFormManualPauseCount('');
    setModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDiscipline.trim()) {
      setFormError('Informe primeiro a matéria / disciplina.');
      return;
    }
    if (!formTitle.trim()) {
      setFormError('Informe o assunto ou tópico que vai estudar.');
      return;
    }
    setFormSubmitting(true);
    setFormError(null);
    try {
      if (editingEntry) {
        await onUpdateEntry(editingEntry.id, {
          title: formTitle.trim(),
          discipline: formDiscipline.trim(),
          objective: formObjective.trim(),
          status: formStatus,
          difficulty: formDifficulty,
          mood: formMood,
          scheduledDate: formScheduledDate || todayKey,
          actualDate: formActualDate.trim() || null,
          nextReviewDate: formNextReviewDate.trim() || null,
          notes: formNotes.trim(),
        });
      } else {
        const mins = Math.max(0, Number(formManualMinutes) || 0);
        const pMins = Math.max(0, Number(formManualPauseMinutes) || 0);
        const pCount = Math.max(0, Math.round(Number(formManualPauseCount) || 0));
        await onCreateEntry({
          title: formTitle.trim(),
          discipline: formDiscipline.trim(),
          objective: formObjective.trim(),
          status: formStatus,
          difficulty: formDifficulty,
          mood: formMood,
          scheduledDate: formScheduledDate || todayKey,
          actualDate: formActualDate.trim() || null,
          nextReviewDate: formNextReviewDate.trim() || null,
          notes: formNotes.trim(),
          initialActiveSeconds: Math.round(mins * 60),
          initialPausedSeconds: Math.round(pMins * 60),
          initialPauseCount: pCount,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar registro.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSaveManualSession = async (entry: StudyPlanEntry) => {
    const mins = Math.max(1, Number(manualMins) || 0);
    const pMins = Math.max(0, Number(manualPausedMins) || 0);
    const pQty = Math.max(0, Math.round(Number(manualPausesQty) || 0));
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - (mins + pMins) * 60000);

    setSavingManualSession(true);
    try {
      await onLogManualSession(entry.id, {
        id: `sess_${Date.now().toString(36)}`,
        actionType: manualActionType,
        startedAt: startDate.toISOString(),
        endedAt: endDate.toISOString(),
        activeSeconds: Math.round(mins * 60),
        pausedSeconds: Math.round(pMins * 60),
        pauseCount: pQty,
        pauses: [],
      });
      setManualSessionEntryId(null);
    } finally {
      setSavingManualSession(false);
    }
  };

  const applyQuickNextReviewDays = (days: number) => {
    const base = formActualDate.trim() || formScheduledDate.trim() || todayKey;
    setFormNextReviewDate(addDaysToDateKey(base, days));
  };

  const currentCycleItem =
    cycleConfig.items[cycleConfig.currentCycleIndex] ?? cycleConfig.items[0] ?? null;

  const gameProgress = useMemo(
    () =>
      computeStudyGameProgress(
        overviewStats.totalActiveSeconds,
        overviewStats.totalSessions
      ),
    [overviewStats.totalActiveSeconds, overviewStats.totalSessions]
  );

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  const sidebarNavItems: {
    id: PlannerSubTab;
    label: string;
    icon: React.ReactNode;
    badge?: string | number | null;
  }[] = [
    { id: 'bench', label: 'Início', icon: <Home size={15} /> },
    { id: 'plans', label: 'Planos', icon: <Layers size={15} />, badge: plans.length || null },
    { id: 'disciplines' as PlannerSubTab, label: 'Disciplinas', icon: <BookOpen size={15} />, badge: disciplines.filter((d) => !d.archived).length || null },
    { id: 'execute', label: 'Histórico', icon: <History size={15} />, badge: activities.length || null },
    {
      id: 'timer',
      label: 'Cronômetro',
      icon: <Clock size={15} />,
      badge: activeTimer && liveTimerStats ? formatClockHms(liveTimerStats.activeSeconds) : null,
    },
    { id: 'cycle', label: 'Ciclo de Estudos', icon: <Repeat size={15} /> },
    { id: 'table', label: 'Configurações', icon: <Settings size={15} /> },
  ];

  return (
    <div className="w-full max-w-[1560px] mx-auto pb-8">
      <div className="rounded-2xl bg-[#080e1c] border border-white/[0.08] overflow-hidden flex flex-col lg:flex-row min-h-[780px] shadow-2xl">
        {/* ── SIDEBAR VERTICAL FIXA: NEXUS DE ESTUDOS ── */}
        <aside className="w-full lg:w-60 shrink-0 bg-[#0b1222] border-b lg:border-b-0 lg:border-r border-white/[0.07] p-4 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            {/* Logo Nexus de Estudos */}
            <div className="flex items-center gap-2.5 px-2 pt-1">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                <Landmark size={18} />
              </div>
              <div className="leading-tight">
                <span className="block text-sm font-bold tracking-wider text-amber-200">
                  NEXUS
                </span>
                <span className="block text-[10px] tracking-[0.2em] uppercase text-slate-400">
                  DE ESTUDOS
                </span>
              </div>
            </div>

            {/* Itens de navegação */}
            <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
              {sidebarNavItems.map((item) => {
                const active = subTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSubTab(item.id)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-lg shadow-blue-600/20'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge !== null && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                          active ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-slate-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Rodapé da sidebar: frase motivacional e indicador de nível */}
          <div className="hidden lg:flex flex-col gap-3 pt-4 border-t border-white/[0.06] relative overflow-hidden rounded-xl bg-gradient-to-b from-transparent via-[#131d33]/60 to-amber-950/25 p-3">
            <p className="text-[11px] italic text-slate-300 leading-relaxed text-center">
              &ldquo;Disciplina constrói liberdade.&rdquo;
            </p>

            <div className="rounded-xl bg-[#0f172a]/90 border border-amber-500/25 p-2.5 flex items-center justify-center gap-2 text-[11px] font-semibold text-amber-200">
              <Trophy size={13} className="text-amber-400" />
              <span>Você consegue!</span>
            </div>
          </div>
        </aside>

        {/* ── ÁREA PRINCIPAL ── */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 space-y-5 bg-[#080e1c]">
          {/* Cabeçalho Principal */}
          <header className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-white/[0.07]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/25 text-sky-400 flex items-center justify-center shrink-0">
                <Rocket size={18} />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
                  Olá, Estudante!
                </h2>
                <p className="text-xs text-slate-400">
                  Vamos continuar sua jornada rumo aos seus objetivos.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Seletor rápido do Plano Ativo */}
              <div className="inline-flex items-center gap-2 rounded-xl bg-[#0f172a] border border-white/[0.09] px-3 py-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <span className="text-[11px] text-slate-400 hidden sm:inline">Plano Ativo:</span>
                <select
                  value={activePlan?.id ?? ''}
                  onChange={async (e) => {
                    applyBundle(await apiSetActiveStudyPlan(userId, e.target.value || null));
                  }}
                  className="bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer"
                >
                  {plans.length === 0 ? (
                    <option value="" className="bg-[#0f172a]">
                      Geral ({disciplines.filter((d) => !d.archived).length} matérias)
                    </option>
                  ) : (
                    plans.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#0f172a]">
                        {p.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Notificações / Preferências */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setHeaderPrefsOpen((v) => !v)}
                  className="w-9 h-9 rounded-xl bg-[#0f172a] hover:bg-[#1e293b] border border-white/[0.09] text-slate-300 flex items-center justify-center transition-colors"
                  title="Notificações e preferências"
                >
                  <Bell size={15} />
                </button>
                {headerPrefsOpen && (
                  <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#0f172a] border border-white/[0.12] shadow-2xl p-3 z-40 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-400 pb-2 border-b border-white/[0.08]">
                      <span>Resumo rápido</span>
                      <strong className="text-white">{activities.length} sessões</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRadar((v) => !v);
                        setHeaderPrefsOpen(false);
                      }}
                      className="w-full px-2 py-1.5 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center justify-between text-left"
                    >
                      <span>Mostrar radar de revisões</span>
                      {showRadar && <Check size={13} className="text-emerald-400" />}
                    </button>
                  </div>
                )}
              </div>

              {/* Avatar do usuário */}
              <div
                className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 border border-white/20 text-xs font-bold text-white flex items-center justify-center shrink-0"
                title={userId === 'guest' ? 'Estudante' : userId}
              >
                {userId === 'guest' ? 'ES' : userId.slice(0, 2).toUpperCase()}
              </div>
            </div>
          </header>

      {/* ── BARRA COMPACTA DO TEMPORIZADOR QUANDO ATIVO EM OUTRA SUB-ABA ── */}
      {activeTimer && liveTimerStats && subTab !== 'timer' && (
        <section className="rounded-xl bg-[#202020] border border-blue-500/40 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
              <span className="text-blue-300 font-medium inline-flex items-center gap-1.5">
                <Clock size={13} />
                {activeTimer.isPaused
                  ? 'Temporizador Pausado'
                  : activeTimer.mode === 'pomodoro'
                  ? `Pomodoro (${
                      activeTimer.pomodoroPhase === 'focus' ? 'Foco' : 'Descanso'
                    })`
                  : activeTimer.mode === 'countdown'
                  ? 'Meta Regressiva'
                  : 'Temporizador Ativo'}
              </span>
              <span>·</span>
              <span className="font-mono">
                {activeEntry?.title ||
                  activeTimer.subjectTitle ||
                  activeTimer.discipline ||
                  'Sessão Livre'}
              </span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="text-xl font-semibold text-white font-mono tabular-nums">
                {activeTimer.mode === 'stopwatch'
                  ? formatClockHms(liveTimerStats.activeSeconds)
                  : formatClockHms(liveTimerStats.remainingSeconds)}
              </span>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                Líquido: {formatClockHms(liveTimerStats.activeSeconds)} ·{' '}
                {liveTimerStats.pauseCount} pausas (
                {formatClockHms(liveTimerStats.pausedSeconds)})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('timer')}
              className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#181a1f] hover:bg-white/[0.06] text-xs text-slate-200"
            >
              Abrir Temporizador
            </button>
            {activeTimer.isPaused ? (
              <button
                type="button"
                onClick={onResumeTimer}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1"
              >
                <Play size={12} />
                <span>Retomar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onPauseTimer('Pausa manual')}
                className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-200 text-xs font-medium inline-flex items-center gap-1"
              >
                <Pause size={12} />
                <span>Pausar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRequestCompleteTimer}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Square size={11} />
              <span>Concluir & Vincular</span>
            </button>
          </div>
        </section>
      )}

      {/* ── SUB-ABA: BANCADA 3D + EXECUÇÃO & HISTÓRICO ── */}
      {subTab === 'bench' && (
        <StudyBenchWorkspace
          disciplines={disciplines}
          plans={plans}
          activePlanId={activePlanId}
          activities={activities}
          onCreateDiscipline={async (input) => {
            applyBundle(await apiCreateDiscipline(userId, input));
          }}
          onUpdateDiscipline={async (id, patch) => {
            applyBundle(await apiUpdateDiscipline(userId, id, patch));
          }}
          onDeleteDiscipline={async (id) => {
            applyBundle(await apiDeleteDiscipline(userId, id));
          }}
          onCreatePlan={async (plan) => {
            applyBundle(await apiCreateStudyPlan(userId, plan));
          }}
          onUpdatePlan={async (planId, patch) => {
            applyBundle(await apiUpdateStudyPlan(userId, planId, patch));
          }}
          onSetActivePlan={async (planId) => {
            applyBundle(await apiSetActiveStudyPlan(userId, planId));
          }}
          onAdvancePlanCycle={async (planId) => {
            applyBundle(await apiAdvancePlanCycle(userId, planId));
          }}
          onStartNextPlanRound={async (planId) => {
            applyBundle(await apiStartNextPlanRound(userId, planId));
          }}
          onSaveActivity={async (activity) => {
            applyBundle(await apiCreateActivityRecord(userId, activity));
          }}
          onDeleteActivity={async (activityId) => {
            applyBundle(await apiDeleteActivityRecord(userId, activityId));
          }}
          onOpenFullPlanner={() => setSubTab('plans')}
        />
      )}

      {/* ── SUB-ABA: PLANOS & DISCIPLINAS (PLANEJAMENTO SEPARADO) ── */}
      {(subTab === 'plans' || subTab === 'disciplines') && (
        <StudyPlansAndDisciplinesView
          disciplines={disciplines}
          plans={plans}
          activePlanId={activePlanId}
          onCreateDiscipline={async (input) => {
            applyBundle(await apiCreateDiscipline(userId, input));
          }}
          onUpdateDiscipline={async (id, patch) => {
            applyBundle(await apiUpdateDiscipline(userId, id, patch));
          }}
          onDeleteDiscipline={async (id) => {
            applyBundle(await apiDeleteDiscipline(userId, id));
          }}
          onCreatePlan={async (plan) => {
            applyBundle(await apiCreateStudyPlan(userId, plan));
          }}
          onUpdatePlan={async (planId, patch) => {
            applyBundle(await apiUpdateStudyPlan(userId, planId, patch));
          }}
          onDeletePlan={async (planId) => {
            applyBundle(await apiDeleteStudyPlan(userId, planId));
          }}
          onSetActivePlan={async (planId) => {
            applyBundle(await apiSetActiveStudyPlan(userId, planId));
          }}
          onAdvancePlanCycle={async (planId) => {
            applyBundle(await apiAdvancePlanCycle(userId, planId));
          }}
          onStartNextPlanRound={async (planId) => {
            applyBundle(await apiStartNextPlanRound(userId, planId));
          }}
          onStartExecutionForDiscipline={(opts) => {
            setPreselectedExecution(opts);
            setSubTab('execute');
          }}
        />
      )}

      {/* ── SUB-ABA: EXECUÇÃO (CRONÔMETRO) & HISTÓRICO INDEPENDENTE ── */}
      {subTab === 'execute' && (
        <StudyExecutionAndHistoryView
          disciplines={disciplines}
          plans={plans}
          activePlanId={activePlanId}
          activities={activities}
          preselectedExecution={preselectedExecution}
          onClearPreselection={() => setPreselectedExecution(null)}
          onSaveActivity={async (activity) => {
            applyBundle(await apiCreateActivityRecord(userId, activity));
          }}
          onDeleteActivity={async (activityId) => {
            applyBundle(await apiDeleteActivityRecord(userId, activityId));
          }}
          onGoToPlans={() => setSubTab('plans')}
        />
      )}

      {/* ── SUB-ABA 2: TEMPORIZADOR INTELIGENTE ── */}
      {subTab === 'timer' && (
        <StudyIntelligentTimer
          entries={entries}
          cycleConfig={cycleConfig}
          activeTimer={activeTimer}
          pendingCompletion={pendingCompletion}
          onStartTimer={onStartIntelligentTimer}
          onPauseTimer={onPauseTimer}
          onResumeTimer={onResumeTimer}
          onAdvancePomodoroPhase={onAdvancePomodoroPhase}
          onResetCurrentPhase={onResetCurrentPhase}
          onRequestCompleteTimer={onRequestCompleteTimer}
          onCancelTimer={onCancelTimer}
          onToggleSound={onToggleTimerSound}
          onLinkPendingToExistingEntry={onLinkPendingToExistingEntry}
          onCreateEntryFromPendingSession={onCreateEntryFromPendingSession}
          onDismissPendingCompletion={onDismissPendingCompletion}
        />
      )}

      {/* ── SUB-ABA 3: CICLO DE ESTUDOS & CRONOGRAMA SEMANAL ── */}
      {subTab === 'cycle' && (
        <StudyCycleScheduleView
          cycleConfig={cycleConfig}
          entries={entries}
          highlightedDiscipline={inspectedDiscipline}
          activeTimerRunning={Boolean(activeTimer)}
          onSaveCycleConfig={onSaveCycleConfig}
          onStartTimerFromCycleOrSchedule={(opts) => {
            onStartIntelligentTimer(opts);
            setSubTab('timer');
          }}
          onCreatePlanFromScheduleOrCycle={(prefill) => {
            openProgressiveCreate({
              presetMode: 'programar',
              discipline: prefill.discipline,
              title: prefill.title,
              actionType: prefill.actionType,
              scheduledDate: prefill.scheduledDate,
            });
          }}
        />
      )}

      {/* ── SUB-ABA 1: PLANO & TABELA COMPLETA ── */}
      {subTab === 'table' && (
        <>
          {/* Radar Compacto com Objetos Associativos */}
          {showRadar && (
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <button
                type="button"
                onClick={() =>
                  setUrgencyFilter((prev) => (prev === 'overdue' ? 'all' : 'overdue'))
                }
                className={`text-left rounded-xl bg-[#202020] border p-4 transition-colors flex items-center justify-between gap-3 ${
                  urgencyFilter === 'overdue'
                    ? 'border-rose-500/50 bg-rose-500/[0.06]'
                    : 'border-white/[0.07] hover:border-white/[0.15]'
                }`}
              >
                <div>
                  <div className="text-xs text-slate-400">Atrasadas</div>
                  <div className="text-2xl font-semibold text-white font-mono tabular-nums mt-0.5">
                    {overviewStats.overdue}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg border border-rose-500/30 bg-rose-500/10 flex items-center justify-center shrink-0">
                  <AlertTriangle
                    size={16}
                    className={overviewStats.overdue > 0 ? 'text-rose-400' : 'text-slate-600'}
                  />
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  setUrgencyFilter((prev) => (prev === 'today' ? 'all' : 'today'))
                }
                className={`text-left rounded-xl bg-[#202020] border p-4 transition-colors flex items-center justify-between gap-3 ${
                  urgencyFilter === 'today'
                    ? 'border-amber-500/50 bg-amber-500/[0.06]'
                    : 'border-white/[0.07] hover:border-white/[0.15]'
                }`}
              >
                <div>
                  <div className="text-xs text-slate-400">Revisão Hoje</div>
                  <div className="text-2xl font-semibold text-amber-300 font-mono tabular-nums mt-0.5">
                    {overviewStats.dueToday}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg border border-amber-500/30 bg-amber-500/10 flex items-center justify-center shrink-0">
                  <Eye
                    size={16}
                    className={overviewStats.dueToday > 0 ? 'text-amber-300' : 'text-slate-600'}
                  />
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  setUrgencyFilter((prev) => (prev === 'soon' ? 'all' : 'soon'))
                }
                className={`text-left rounded-xl bg-[#202020] border p-4 transition-colors flex items-center justify-between gap-3 ${
                  urgencyFilter === 'soon'
                    ? 'border-blue-500/50 bg-blue-500/[0.06]'
                    : 'border-white/[0.07] hover:border-white/[0.15]'
                }`}
              >
                <div>
                  <div className="text-xs text-slate-400">Próximos 3d</div>
                  <div className="text-2xl font-semibold text-blue-300 font-mono tabular-nums mt-0.5">
                    {overviewStats.dueSoon}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg border border-blue-500/30 bg-blue-500/10 flex items-center justify-center shrink-0">
                  <CalendarClock size={16} className="text-blue-400" />
                </div>
              </button>

              <div className="rounded-xl bg-[#202020] border border-white/[0.07] p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">Sessões</div>
                  <div className="text-2xl font-semibold text-emerald-300 font-mono tabular-nums mt-0.5">
                    {overviewStats.totalSessions}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-center shrink-0">
                  <Clock size={16} className="text-emerald-400" />
                </div>
              </div>
            </section>
          )}

          {/* Painel Contextual ao Clicar na Matéria */}
          {inspectedConnection && (
            <section className="rounded-xl bg-[#202020] border border-blue-500/35 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <DisciplineBadgeIcon discipline={inspectedConnection.discipline} size={16} />
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {inspectedConnection.discipline}
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      {formatDurationSeconds(inspectedConnection.totalLoggedSeconds)}
                      {inspectedConnection.cycleItem &&
                        ` · Ciclo #${inspectedConnection.cycleIdx + 1} (${inspectedConnection.cycleItem.targetMinutes}m)`}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectedDiscipline(null)}
                  className="w-7 h-7 rounded-lg border border-white/[0.08] text-slate-400 hover:text-white flex items-center justify-center"
                >
                  <X size={13} />
                </button>
              </div>

              {inspectedConnection.weeklySlots.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <CalendarDays size={13} className="text-emerald-400" />
                  {inspectedConnection.weeklySlots.map((slot) => {
                    const wd = WEEKDAY_SCHEDULE_OPTIONS.find((w) => w.id === slot.weekday);
                    return (
                      <span
                        key={slot.id}
                        className="text-slate-200 font-mono text-[11px]"
                      >
                        {wd?.short} ({slot.plannedMinutes}m
                        {slot.timeSlot ? ` ${slot.timeSlot}` : ''})
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={Boolean(activeTimer)}
                  onClick={() => {
                    onStartIntelligentTimer({
                      cycleItemId: inspectedConnection.cycleItem?.id ?? null,
                      discipline: inspectedConnection.discipline,
                      subjectTitle: inspectedConnection.discipline,
                      actionType:
                        inspectedConnection.cycleItem?.defaultActionType ?? 'estudo',
                      mode: inspectedConnection.cycleItem ? 'countdown' : 'pomodoro',
                      targetMinutes:
                        inspectedConnection.cycleItem?.targetMinutes ?? 50,
                      pomodoroFocusMinutes: 25,
                      pomodoroShortBreakMinutes: 5,
                      pomodoroLongBreakMinutes: 15,
                      pomodoroCyclesBeforeLongBreak: 4,
                      soundEnabled: true,
                      autoStartBreaks: true,
                    });
                    setSubTab('timer');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-35 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Clock size={12} />
                  <span>Cronômetro</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    openProgressiveCreate({
                      presetMode: 'programar',
                      discipline: inspectedConnection.discipline,
                      actionType: 'revisao',
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#181a1f] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center gap-1.5"
                >
                  <Plus size={12} className="text-emerald-400" />
                  <span>Nova Revisão</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSubTab('cycle')}
                  className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#181a1f] hover:bg-white/[0.06] text-xs text-blue-300 inline-flex items-center gap-1.5"
                >
                  <Repeat size={12} />
                  <span>Ciclo</span>
                </button>
              </div>
            </section>
          )}

          {/* Barra de Filtros */}
          <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px]">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por assunto, disciplina, objetivo/finalidade..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/60"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StudyPlanStatus | 'all')}
                  aria-label="Filtrar por status"
                  className="h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-slate-200"
                >
                  <option value="all">Todos Status (8)</option>
                  {STUDY_STATUS_OPTIONS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <select
                  value={difficultyFilter}
                  onChange={(e) =>
                    setDifficultyFilter(e.target.value as StudyDifficultyType | 'all')
                  }
                  aria-label="Filtrar por dificuldade"
                  className="h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-slate-200"
                >
                  <option value="all">Dificuldades (10)</option>
                  {STUDY_DIFFICULTY_OPTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>

                <select
                  value={moodFilter}
                  onChange={(e) => setMoodFilter(e.target.value as StudyMoodType | 'all')}
                  aria-label="Filtrar por humor"
                  className="h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-slate-200"
                >
                  <option value="all">Humores (9)</option>
                  {STUDY_MOOD_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>

                <select
                  value={urgencyFilter}
                  onChange={(e) => setUrgencyFilter(e.target.value as UrgencyFilter)}
                  aria-label="Filtrar por prazo"
                  className="h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-slate-200"
                >
                  <option value="all">Qualquer prazo</option>
                  <option value="overdue">Revisão Atrasada</option>
                  <option value="today">Revisão Hoje</option>
                  <option value="soon">Próximos 3 dias</option>
                  <option value="pending">Pendentes</option>
                  <option value="completed">Concluídos</option>
                </select>
              </div>
            </div>
          </section>

          {/* Tabela Completa */}
          <section className="rounded-xl bg-[#202020] border border-white/[0.07] overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Carregando planejamento de estudos...
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <div className="w-11 h-11 mx-auto rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 flex items-center justify-center">
                  <BookOpen size={20} />
                </div>
                <p className="text-sm text-slate-300">
                  {entries.length === 0
                    ? 'Caderno vazio.'
                    : 'Nenhum registro encontrado.'}
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openProgressiveCreate({ presetMode: 'programar' })}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    <span>Nova Programação</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('timer')}
                    className="px-4 py-2 rounded-lg border border-white/[0.1] bg-[#181a1f] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <Clock size={14} className="text-blue-400" />
                    <span>Cronômetro</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1160px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.07] bg-[#191b20] text-[11px] font-medium text-slate-400">
                      <th className="py-3 px-4">Matéria · Conteúdo</th>
                      <th className="py-3 px-3 w-[132px]">Status</th>
                      <th className="py-3 px-3 w-[158px]">Dificuldade</th>
                      <th className="py-3 px-3 w-[132px]">Humor</th>
                      <th className="py-3 px-3 w-[196px]">Tempo · Sessões</th>
                      <th className="py-3 px-3 w-[150px]">Última Ação</th>
                      <th className="py-3 px-3 w-[228px]">Datas & Revisão</th>
                      <th className="py-3 px-3 w-[90px] text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredEntries.map((entry) => {
                      const statusMeta = getStatusMeta(entry.status);
                      const diffMeta = getDifficultyMetaPlan(entry.difficulty);
                      const moodMeta = getMoodMeta(entry.mood);
                      const StatusIcon = STATUS_GAME_ICON[entry.status];
                      const DiffGame = DIFFICULTY_GAME_META[entry.difficulty];
                      const DiffIcon = DiffGame.Icon;
                      const MoodGame = MOOD_GAME_META[entry.mood];
                      const MoodIcon = MoodGame.Icon;
                      const timeSummary = summarizeEntryTime(entry);
                      const urgency = getNextReviewUrgency(entry.nextReviewDate, todayKey);
                      const isRunningHere = activeTimer?.entryId === entry.id;
                      const isExpanded = expandedEntryId === entry.id;
                      const elapsedLabel = formatElapsedSinceAction(
                        entry.lastActionAt,
                        entry.lastActionType,
                        nowMs
                      );

                      return (
                        <React.Fragment key={entry.id}>
                          <tr className="hover:bg-white/[0.02] transition-colors align-top">
                            <td className="py-3.5 px-4">
                              <div className="flex items-start gap-2.5 max-w-[320px]">
                                <div className="pt-0.5">
                                  <DisciplineBadgeIcon discipline={entry.discipline} size={13} />
                                </div>
                                <div className="space-y-1 min-w-0">
                                  <div className="text-[13px] font-medium text-white leading-snug">
                                    {entry.title}
                                  </div>
                                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInspectedDiscipline((prev) =>
                                          prev === entry.discipline ? null : entry.discipline
                                        )
                                      }
                                      title="Clique para ver o Ciclo de Estudos e Cronograma desta matéria"
                                      className="text-blue-300 hover:text-blue-200 underline decoration-blue-400/40 underline-offset-2 font-medium text-left"
                                    >
                                      {entry.discipline}
                                    </button>
                                    {entry.objective && (
                                      <>
                                        <span className="text-slate-600">·</span>
                                        <span className="text-slate-300">{entry.objective}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="flex items-center gap-1.5">
                                <StatusIcon size={14} className="text-slate-300 shrink-0" />
                                <select
                                  value={entry.status}
                                  onChange={(e) =>
                                    void onChangeStatus(
                                      entry.id,
                                      e.target.value as StudyPlanStatus
                                    )
                                  }
                                  aria-label={`Status de ${entry.title}`}
                                  className={`w-full h-8 px-2 rounded-lg border text-xs font-medium bg-[#16181d] focus:outline-none ${statusMeta.badgeCls}`}
                                >
                                  {STUDY_STATUS_OPTIONS.map((st) => (
                                    <option
                                      key={st.id}
                                      value={st.id}
                                      className="bg-[#181a1f] text-slate-100"
                                    >
                                      {st.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="flex items-center gap-1.5">
                                <DiffIcon size={13} className={`${diffMeta.textCls} shrink-0`} />
                                <select
                                  value={entry.difficulty}
                                  onChange={(e) =>
                                    void onUpdateEntry(entry.id, {
                                      difficulty: e.target.value as StudyDifficultyType,
                                    })
                                  }
                                  aria-label={`Dificuldade de ${entry.title}`}
                                  className={`w-full h-8 px-2 rounded-lg border border-white/[0.08] bg-[#16181d] text-xs font-medium focus:outline-none ${diffMeta.textCls}`}
                                >
                                  {STUDY_DIFFICULTY_OPTIONS.map((d) => (
                                    <option
                                      key={d.id}
                                      value={d.id}
                                      className="bg-[#181a1f] text-slate-100"
                                    >
                                      {d.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="flex items-center gap-1.5">
                                <MoodIcon size={13} className={`${moodMeta.textCls} shrink-0`} />
                                <select
                                  value={entry.mood}
                                  onChange={(e) =>
                                    void onUpdateEntry(entry.id, {
                                      mood: e.target.value as StudyMoodType,
                                    })
                                  }
                                  aria-label={`Humor em ${entry.title}`}
                                  className={`w-full h-8 px-2 rounded-lg border border-white/[0.08] bg-[#16181d] text-xs font-medium focus:outline-none ${moodMeta.textCls}`}
                                >
                                  {STUDY_MOOD_OPTIONS.map((m) => (
                                    <option
                                      key={m.id}
                                      value={m.id}
                                      className="bg-[#181a1f] text-slate-100"
                                    >
                                      {m.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-white font-mono tabular-nums">
                                    {formatDurationSeconds(timeSummary.totalActiveSeconds)}
                                  </span>

                                  {isRunningHere ? (
                                    <button
                                      type="button"
                                      onClick={() => setSubTab('timer')}
                                      className="text-[11px] font-medium text-blue-300 font-mono tabular-nums underline"
                                    >
                                      {liveTimerStats
                                        ? formatClockHms(liveTimerStats.activeSeconds)
                                        : 'Ativo'}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={Boolean(activeTimer)}
                                      onClick={() => {
                                        onStartIntelligentTimer({
                                          entryId: entry.id,
                                          discipline: entry.discipline,
                                          subjectTitle: entry.title,
                                          actionType: statusMeta.actionType,
                                          mode: 'pomodoro',
                                          targetMinutes: 50,
                                          pomodoroFocusMinutes: 25,
                                          pomodoroShortBreakMinutes: 5,
                                          pomodoroLongBreakMinutes: 15,
                                          pomodoroCyclesBeforeLongBreak: 4,
                                          soundEnabled: true,
                                          autoStartBreaks: true,
                                        });
                                        setSubTab('timer');
                                      }}
                                      title="Iniciar no Temporizador Inteligente"
                                      className="px-2 py-1 rounded-md bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/35 text-blue-200 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-35 transition-colors whitespace-nowrap"
                                    >
                                      <Play size={10} />
                                      <span>Timer</span>
                                    </button>
                                  )}
                                </div>

                                <div className="text-[11px] text-slate-400 tabular-nums">
                                  {timeSummary.sessionCount}{' '}
                                  {timeSummary.sessionCount === 1 ? 'sessão' : 'sessões'}
                                  {timeSummary.totalPauses > 0 && (
                                    <>
                                      {' · '}
                                      <span className="text-amber-300/90">
                                        {timeSummary.totalPauses}{' '}
                                        {timeSummary.totalPauses === 1 ? 'pausa' : 'pausas'} (
                                        {formatDurationSeconds(timeSummary.totalPausedSeconds)})
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="text-xs text-slate-200 leading-snug">
                                {elapsedLabel}
                              </div>
                              {entry.lastActionAt && (
                                <div className="text-[10.5px] text-slate-500 font-mono tabular-nums mt-0.5">
                                  {formatIsoShortDate(entry.lastActionAt)} às{' '}
                                  {formatIsoClock(entry.lastActionAt).slice(0, 5)}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-3">
                              <div className="space-y-1 text-[11px] tabular-nums">
                                <div className="flex items-center justify-between gap-2 text-slate-400">
                                  <span>Programada:</span>
                                  <span className="font-mono text-slate-200">
                                    {formatDateBrShort(entry.scheduledDate)}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between gap-2 text-slate-400">
                                  <span>Realizada:</span>
                                  <span
                                    className={`font-mono ${
                                      entry.actualDate
                                        ? 'text-emerald-300 font-medium'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {entry.actualDate
                                      ? formatDateBrShort(entry.actualDate)
                                      : 'Pendente'}
                                  </span>
                                </div>

                                <div className="pt-1 border-t border-white/[0.06] flex items-center justify-between gap-2">
                                  <span className={urgency.cls}>{urgency.label}</span>
                                  <input
                                    type="date"
                                    value={entry.nextReviewDate || ''}
                                    onChange={(e) =>
                                      void onUpdateEntry(entry.id, {
                                        nextReviewDate: e.target.value || null,
                                      })
                                    }
                                    aria-label={`Próxima revisão de ${entry.title}`}
                                    className="bg-[#16181d] border border-white/[0.08] rounded px-1.5 py-0.5 text-[10.5px] font-mono text-slate-200 focus:outline-none focus:border-blue-500/60"
                                  />
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-3 text-right">
                              <div className="relative inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedEntryId((prev) =>
                                      prev === entry.id ? null : entry.id
                                    )
                                  }
                                  title="Ver sessões e pausas"
                                  className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                                    isExpanded
                                      ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                                      : 'border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06]'
                                  }`}
                                >
                                  {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    setOpenRowMenuId((prev) =>
                                      prev === entry.id ? null : entry.id
                                    );
                                  }}
                                  title="Mais opções"
                                  className="w-7 h-7 rounded-lg border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors"
                                >
                                  <MoreVertical size={13} />
                                </button>

                                {openRowMenuId === entry.id && (
                                  <div className="absolute right-0 top-8 z-30 w-44 rounded-lg border border-white/[0.12] bg-[#16181d] p-1.5 shadow-2xl space-y-0.5 text-xs text-left">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        openEditModal(entry);
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded hover:bg-white/[0.06] text-slate-200 flex items-center gap-2"
                                    >
                                      <Edit3 size={12} className="text-blue-300" />
                                      <span>Editar registro</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenRowMenuId(null);
                                        setExpandedEntryId(entry.id);
                                        setManualSessionEntryId(entry.id);
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded hover:bg-white/[0.06] text-slate-200 flex items-center gap-2"
                                    >
                                      <Plus size={12} className="text-emerald-400" />
                                      <span>Sessão manual</span>
                                    </button>

                                    {confirmDeleteId === entry.id ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void onDeleteEntry(entry.id);
                                          setConfirmDeleteId(null);
                                          setOpenRowMenuId(null);
                                        }}
                                        className="w-full px-2.5 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium flex items-center gap-2"
                                      >
                                        <Trash2 size={12} />
                                        <span>Confirmar exclusão</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(entry.id)}
                                        className="w-full px-2.5 py-1.5 rounded hover:bg-rose-500/15 text-rose-300 flex items-center gap-2"
                                      >
                                        <Trash2 size={12} />
                                        <span>Remover</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Gaveta expandida de sessões */}
                          {isExpanded && (
                            <tr className="bg-[#181a1f]">
                              <td colSpan={8} className="px-5 py-4 border-t border-white/[0.05]">
                                <div className="space-y-4">
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                                      <span className="font-medium text-white">
                                        Sessões Registradas ({entry.sessions.length})
                                      </span>
                                      <span className="text-slate-600">·</span>
                                      <span className="text-slate-400">Próxima revisão:</span>
                                      {[1, 3, 7, 15].map((days) => (
                                        <button
                                          key={days}
                                          type="button"
                                          onClick={() =>
                                            void onUpdateEntry(entry.id, {
                                              nextReviewDate: addDaysToDateKey(todayKey, days),
                                            })
                                          }
                                          className="px-2 py-0.5 rounded border border-white/[0.1] bg-[#202020] hover:bg-white/[0.08] text-[11px] font-mono text-slate-200"
                                        >
                                          +{days}d
                                        </button>
                                      ))}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                      {(['estudo', 'revisao', 'pratica', 'retomada'] as const).map(
                                        (act) => (
                                          <button
                                            key={act}
                                            type="button"
                                            disabled={Boolean(activeTimer)}
                                            onClick={() => {
                                              onStartIntelligentTimer({
                                                entryId: entry.id,
                                                discipline: entry.discipline,
                                                subjectTitle: entry.title,
                                                actionType: act,
                                                mode: 'pomodoro',
                                                targetMinutes: 50,
                                                pomodoroFocusMinutes: 25,
                                                pomodoroShortBreakMinutes: 5,
                                                pomodoroLongBreakMinutes: 15,
                                                pomodoroCyclesBeforeLongBreak: 4,
                                                soundEnabled: true,
                                                autoStartBreaks: true,
                                              });
                                              setSubTab('timer');
                                            }}
                                            className="px-2.5 py-1 rounded-md border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-[11px] text-blue-200 inline-flex items-center gap-1 disabled:opacity-35"
                                          >
                                            <Play size={10} />
                                            <span>Timer ({ACTION_TYPE_LABELS[act]})</span>
                                          </button>
                                        )
                                      )}

                                      <button
                                        type="button"
                                        onClick={() =>
                                          setManualSessionEntryId((prev) =>
                                            prev === entry.id ? null : entry.id
                                          )
                                        }
                                        className="px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#202020] hover:bg-white/[0.06] text-[11px] text-slate-200"
                                      >
                                        + Sessão Manual
                                      </button>
                                    </div>
                                  </div>

                                  {manualSessionEntryId === entry.id && (
                                    <div className="p-3 rounded-lg border border-white/[0.08] bg-[#202020] flex flex-wrap items-end gap-3">
                                      <div>
                                        <label className="block text-[10.5px] text-slate-400 mb-1">
                                          Tipo
                                        </label>
                                        <select
                                          value={manualActionType}
                                          onChange={(e) =>
                                            setManualActionType(
                                              e.target.value as StudySessionActionType
                                            )
                                          }
                                          className="h-8 px-2 rounded bg-[#16181d] border border-white/[0.08] text-xs text-slate-100"
                                        >
                                          <option value="estudo">Estudo</option>
                                          <option value="revisao">Revisão</option>
                                          <option value="pratica">Prática</option>
                                          <option value="retomada">Retomada</option>
                                        </select>
                                      </div>

                                      <div>
                                        <label className="block text-[10.5px] text-slate-400 mb-1">
                                          Minutos Líquidos
                                        </label>
                                        <input
                                          type="number"
                                          min={1}
                                          value={manualMins}
                                          onChange={(e) => setManualMins(e.target.value)}
                                          className="w-24 h-8 px-2 rounded bg-[#16181d] border border-white/[0.08] text-xs font-mono text-white"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-[10.5px] text-slate-400 mb-1">
                                          Min. em Pausa
                                        </label>
                                        <input
                                          type="number"
                                          min={0}
                                          value={manualPausedMins}
                                          onChange={(e) => setManualPausedMins(e.target.value)}
                                          className="w-24 h-8 px-2 rounded bg-[#16181d] border border-white/[0.08] text-xs font-mono text-white"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-[10.5px] text-slate-400 mb-1">
                                          Pausas
                                        </label>
                                        <input
                                          type="number"
                                          min={0}
                                          value={manualPausesQty}
                                          onChange={(e) => setManualPausesQty(e.target.value)}
                                          className="w-20 h-8 px-2 rounded bg-[#16181d] border border-white/[0.08] text-xs font-mono text-white"
                                        />
                                      </div>

                                      <button
                                        type="button"
                                        disabled={savingManualSession}
                                        onClick={() => void handleSaveManualSession(entry)}
                                        className="h-8 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
                                      >
                                        {savingManualSession ? 'Salvando...' : 'Adicionar Sessão'}
                                      </button>
                                    </div>
                                  )}

                                  {entry.sessions.length === 0 ? (
                                    <p className="text-xs text-slate-500">
                                      Nenhuma sessão cronometrada registrada ainda.
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                                      {entry.sessions.map((sess, sIdx) => (
                                        <div
                                          key={sess.id}
                                          className="rounded-lg border border-white/[0.07] bg-[#202020] p-3 space-y-1.5 text-xs"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="font-medium text-slate-100">
                                              Sessão #{entry.sessions.length - sIdx} ·{' '}
                                              {ACTION_TYPE_LABELS[sess.actionType]}
                                              {sess.timerMode === 'pomodoro'
                                                ? ` · Pomodoro (${sess.pomodoroCyclesCompleted ?? 0}c)`
                                                : ''}
                                            </span>
                                            <span className="font-mono text-emerald-300 font-semibold tabular-nums">
                                              {formatDurationSeconds(sess.activeSeconds)}
                                            </span>
                                          </div>

                                          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                            {formatIsoShortDate(sess.startedAt)} ·{' '}
                                            {formatIsoClock(sess.startedAt)} →{' '}
                                            {formatIsoClock(sess.endedAt)}
                                          </div>

                                          <div className="text-[11px] text-slate-400 tabular-nums">
                                            {sess.pauseCount}{' '}
                                            {sess.pauseCount === 1 ? 'pausa' : 'pausas'} ·{' '}
                                            {formatDurationSeconds(sess.pausedSeconds)} pausado
                                            {sess.questionsDone !== undefined
                                              ? ` · ${sess.questionsDone}q (${
                                                  sess.questionsCorrect ?? 0
                                                } acertos)`
                                              : ''}
                                          </div>

                                          {sess.sessionNotes && (
                                            <p className="text-[11px] text-slate-300 italic">
                                              &ldquo;{sess.sessionNotes}&rdquo;
                                            </p>
                                          )}

                                          {sess.pauses.length > 0 && (
                                            <div className="pt-1 border-t border-white/[0.05] space-y-0.5 text-[10.5px] font-mono text-slate-500">
                                              {sess.pauses.map((p, pIdx) => (
                                                <div key={`${sess.id}-p-${pIdx}`}>
                                                  Pausa {pIdx + 1}: {formatIsoClock(p.pausedAt)} →{' '}
                                                  {formatIsoClock(p.resumedAt)}
                                                  {p.reason ? ` (${p.reason})` : ''}
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* ── MODAL PROGRESSIVO (CRIAÇÃO EM 3 PASSOS) / EDIÇÃO DIRETA ── */}
      {modalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#202020] border border-white/[0.1] p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.07]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg border border-amber-500/35 bg-amber-500/12 text-amber-300 flex items-center justify-center shrink-0">
                  {editingEntry || wizardStep === 1 ? (
                    <BookOpen size={17} />
                  ) : wizardStep === 2 ? (
                    <Target size={17} />
                  ) : (
                    <Calendar size={17} />
                  )}
                </div>
                <div className="space-y-0.5">
                  {!editingEntry && (
                    <div className="flex items-center gap-1.5 text-[11px] text-blue-300 font-medium">
                      <Sparkles size={12} />
                      <span>Passo {wizardStep} de 3</span>
                    </div>
                  )}
                  <h3 className="text-base sm:text-lg font-semibold text-white">
                    {editingEntry
                      ? 'Editar Registro'
                      : wizardStep === 1
                      ? 'Matéria'
                      : wizardStep === 2
                      ? `${formDiscipline} · Assunto & Status`
                      : `${formDiscipline} · Dificuldade & Datas`}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar janela"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <X size={16} />
              </button>
            </div>

            {!editingEntry && (
              <div className="grid grid-cols-3 gap-2">
                {[
                  { step: 1 as const, label: '1. Matéria' },
                  { step: 2 as const, label: '2. Assunto & Status' },
                  { step: 3 as const, label: '3. Dificuldade & Datas' },
                ].map((s) => (
                  <button
                    key={s.step}
                    type="button"
                    disabled={s.step > 1 && !formDiscipline.trim()}
                    onClick={() => setWizardStep(s.step)}
                    className={`h-8 rounded-lg border text-xs font-medium transition-colors disabled:opacity-35 ${
                      wizardStep === s.step
                        ? 'border-blue-500/60 bg-blue-500/15 text-blue-200'
                        : wizardStep > s.step
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-white/[0.08] bg-[#16181d] text-slate-400'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmitForm} className="space-y-4">
              {formError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {formError}
                </div>
              )}

              {/* ── MODO PROGRESSIVO: PASSO 1 (SÓ A MATÉRIA PRIMEIRO!) ── */}
              {!editingEntry && wizardStep === 1 && (
                <div className="space-y-4">
                  {knownDisciplines.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {knownDisciplines.map((disc) => {
                        const selected =
                          formDiscipline.trim().toLowerCase() === disc.toLowerCase();
                        return (
                          <button
                            key={disc}
                            type="button"
                            onClick={() => {
                              setFormDiscipline(disc);
                              setFormError(null);
                            }}
                            className={`px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                              selected
                                ? 'border-blue-500/60 bg-blue-600/20 text-white'
                                : 'border-white/[0.08] bg-[#16181d] hover:bg-white/[0.05] text-slate-200'
                            }`}
                          >
                            <DisciplineBadgeIcon discipline={disc} size={12} />
                            <span>{disc}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Matéria / Disciplina *
                    </label>
                    <input
                      type="text"
                      autoFocus
                      value={formDiscipline}
                      onChange={(e) => {
                        setFormDiscipline(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="Ex: Direito Constitucional, Português..."
                      className="w-full h-10 px-3 rounded-lg bg-[#16181d] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-blue-500/60"
                    />
                  </div>

                  {/* Preview dinâmico do Ciclo de Estudos quando seleciona a matéria */}
                  {wizardDisciplineConnection && (
                    <div className="p-3.5 rounded-lg border border-white/[0.08] bg-[#181a1f] space-y-1.5 text-xs">
                      <div className="font-medium text-blue-300 flex items-center gap-1.5">
                        <Repeat size={13} />
                        <span>{wizardDisciplineConnection.discipline}</span>
                      </div>
                      <div className="text-slate-400">
                        {wizardDisciplineConnection.cycleItem ? (
                          <>
                            Bloco #{wizardDisciplineConnection.cycleIdx + 1} do Ciclo (
                            {wizardDisciplineConnection.cycleItem.targetMinutes}m padrão)
                          </>
                        ) : (
                          'Matéria ainda fora do Ciclo Contínuo.'
                        )}
                        {wizardDisciplineConnection.weeklySlots.length > 0 && (
                          <>
                            {' · Dias no cronograma: '}
                            {wizardDisciplineConnection.weeklySlots
                              .map(
                                (sl) =>
                                  WEEKDAY_SCHEDULE_OPTIONS.find((w) => w.id === sl.weekday)
                                    ?.short
                              )
                              .join(', ')}
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-4 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!formDiscipline.trim()) {
                          setFormError('Escolha ou digite uma matéria para continuar.');
                          return;
                        }
                        setFormError(null);
                        setWizardStep(2);
                      }}
                      className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <span>Continuar para o Assunto</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              )}

              {/* ── MODO PROGRESSIVO: PASSO 2 (ASSUNTO, STATUS & OBJETIVO) ── */}
              {!editingEntry && wizardStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Qual assunto ou tópico específico de {formDiscipline}? *
                    </label>
                    <input
                      type="text"
                      autoFocus
                      value={formTitle}
                      onChange={(e) => {
                        setFormTitle(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="Ex: Controle de Constitucionalidade, Crase, Atos..."
                      className="w-full h-10 px-3 rounded-lg bg-[#16181d] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-blue-500/60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs text-slate-300">
                      Status desta atividade
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {STUDY_STATUS_OPTIONS.map((st) => {
                        const active = formStatus === st.id;
                        const StIcon = STATUS_GAME_ICON[st.id];
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              setFormStatus(st.id);
                              if (st.isCompleted && !formActualDate) {
                                setFormActualDate(todayKey);
                              } else if (!st.isCompleted) {
                                setFormActualDate('');
                              }
                            }}
                            className={`py-2 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                              active
                                ? 'border-blue-500/60 bg-blue-600/20 text-white'
                                : 'border-white/[0.08] bg-[#16181d] text-slate-300 hover:bg-white/[0.05]'
                            }`}
                          >
                            <StIcon size={13} />
                            <span>{st.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs text-slate-300">
                      Objetivo / Finalidade (para quê vai estudar?)
                    </label>
                    <input
                      type="text"
                      value={formObjective}
                      onChange={(e) => setFormObjective(e.target.value)}
                      placeholder="Digite ou clique em uma sugestão abaixo..."
                      className="w-full h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {OBJECTIVE_SUGGESTIONS.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setFormObjective(sug)}
                          className="px-2.5 py-1 rounded-md border border-white/[0.08] bg-[#16181d] hover:bg-white/[0.06] text-[11px] text-slate-300"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setWizardStep(1)}
                      className="px-3.5 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300 inline-flex items-center gap-1.5"
                    >
                      <ArrowLeft size={13} />
                      <span>Trocar Matéria</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={formSubmitting}
                        className="px-3.5 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-xs font-medium"
                      >
                        {formSubmitting ? 'Salvando...' : 'Salvar Rápido Agora'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!formTitle.trim()) {
                            setFormError('Informe o assunto ou tópico para avançar.');
                            return;
                          }
                          setFormError(null);
                          setWizardStep(3);
                        }}
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <span>Dificuldade, Humor e Datas</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ── MODO PROGRESSIVO: PASSO 3 OU EDIÇÃO DIRETA ── */}
              {(editingEntry || wizardStep === 3) && (
                <div className="space-y-4">
                  {editingEntry && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Matéria / Disciplina *
                        </label>
                        <input
                          type="text"
                          required
                          list="edit-disciplines-list"
                          value={formDiscipline}
                          onChange={(e) => setFormDiscipline(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                        />
                        <datalist id="edit-disciplines-list">
                          {knownDisciplines.map((d) => (
                            <option key={d} value={d} />
                          ))}
                        </datalist>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Assunto / Conteúdo *
                        </label>
                        <input
                          type="text"
                          required
                          value={formTitle}
                          onChange={(e) => setFormTitle(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Status</label>
                        <select
                          value={formStatus}
                          onChange={(e) => {
                            const nextSt = e.target.value as StudyPlanStatus;
                            setFormStatus(nextSt);
                            if (getStatusMeta(nextSt).isCompleted && !formActualDate) {
                              setFormActualDate(todayKey);
                            }
                          }}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                        >
                          {STUDY_STATUS_OPTIONS.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Objetivo / Finalidade
                        </label>
                        <input
                          type="text"
                          value={formObjective}
                          onChange={(e) => setFormObjective(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* Dificuldades (10 tipos clicáveis) */}
                  <div className="space-y-1.5">
                    <label className="block text-xs text-slate-300">
                      Dificuldade do Conteúdo
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      {STUDY_DIFFICULTY_OPTIONS.map((d) => {
                        const active = formDifficulty === d.id;
                        const DGame = DIFFICULTY_GAME_META[d.id];
                        const DIcon = DGame.Icon;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setFormDifficulty(d.id)}
                            className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left transition-colors ${
                              active
                                ? 'border-blue-500/60 bg-blue-600/20 text-white'
                                : 'border-white/[0.08] bg-[#16181d] text-slate-300 hover:bg-white/[0.05]'
                            }`}
                          >
                            <div className={`flex items-center gap-1 ${active ? 'text-white' : d.textCls}`}>
                              <DIcon size={11} />
                              <span className="truncate">{d.label}</span>
                            </div>
                            <div className="text-[9.5px] text-slate-500 font-mono">
                              {'★'.repeat(DGame.stars)} · +{d.suggestedNextDays}d
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Humores (9 tipos clicáveis com buffs) */}
                  <div className="space-y-1.5">
                    <label className="block text-xs text-slate-300">
                      Humor / Estado Mental
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {STUDY_MOOD_OPTIONS.map((m) => {
                        const active = formMood === m.id;
                        const MGame = MOOD_GAME_META[m.id];
                        const MIcon = MGame.Icon;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setFormMood(m.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                              active
                                ? 'border-blue-500/60 bg-blue-600/20 text-white'
                                : 'border-white/[0.08] bg-[#16181d] text-slate-300 hover:bg-white/[0.05]'
                            }`}
                          >
                            <MIcon size={12} className={active ? 'text-white' : m.textCls} />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Datas (Programada, Realizada, Próxima Revisão) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Data Programada
                      </label>
                      <input
                        type="date"
                        value={formScheduledDate}
                        onChange={(e) => setFormScheduledDate(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
                      />
                      <div className="flex flex-wrap gap-1 mt-1">
                        <button
                          type="button"
                          onClick={() => setFormScheduledDate(todayKey)}
                          className="px-1.5 py-0.5 rounded bg-[#16181d] border border-white/[0.08] text-[10px] text-slate-300"
                        >
                          Hoje
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormScheduledDate(addDaysToDateKey(todayKey, 1))}
                          className="px-1.5 py-0.5 rounded bg-[#16181d] border border-white/[0.08] text-[10px] text-slate-300"
                        >
                          Amanhã
                        </button>
                        {wizardDisciplineConnection?.weeklySlots.map((sl) => {
                          const wd = WEEKDAY_SCHEDULE_OPTIONS.find(
                            (w) => w.id === sl.weekday
                          );
                          return (
                            <button
                              key={sl.id}
                              type="button"
                              onClick={() =>
                                setFormScheduledDate(
                                  getNextDateKeyForWeekday(sl.weekday, todayKey)
                                )
                              }
                              className="px-1.5 py-0.5 rounded bg-blue-600/15 border border-blue-500/30 text-[10px] text-blue-200"
                            >
                              {wd?.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Data Realizada (automática)
                      </label>
                      <input
                        type="date"
                        value={formActualDate}
                        onChange={(e) => setFormActualDate(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Próxima Revisão
                      </label>
                      <input
                        type="date"
                        value={formNextReviewDate}
                        onChange={(e) => setFormNextReviewDate(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
                      />
                      <div className="flex flex-wrap gap-1 mt-1">
                        {[1, 3, 7, 15, 30].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => applyQuickNextReviewDays(d)}
                            className="px-1.5 py-0.5 rounded bg-[#16181d] border border-white/[0.08] text-[10px] font-mono text-slate-300"
                          >
                            +{d}d
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {!editingEntry && getStatusMeta(formStatus).isCompleted && (
                    <div className="grid grid-cols-3 gap-2.5 pt-1 border-t border-white/[0.06]">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Tempo feito (min, opc.)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={formManualMinutes}
                          onChange={(e) => setFormManualMinutes(e.target.value)}
                          placeholder="0"
                          className="w-full h-8 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Pausado (min, opc.)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={formManualPauseMinutes}
                          onChange={(e) => setFormManualPauseMinutes(e.target.value)}
                          placeholder="0"
                          className="w-full h-8 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Qtd. Pausas
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={formManualPauseCount}
                          onChange={(e) => setFormManualPauseCount(e.target.value)}
                          placeholder="0"
                          className="w-full h-8 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Observações (opcional)
                    </label>
                    <textarea
                      rows={2}
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      placeholder="Anotações, artigos para reler, pontos de atenção..."
                      className="w-full px-3 py-2 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                    />
                  </div>

                  <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-2">
                    {!editingEntry ? (
                      <button
                        type="button"
                        onClick={() => setWizardStep(2)}
                        className="px-3.5 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300 inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft size={13} />
                        <span>Voltar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setModalOpen(false)}
                        className="px-4 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300"
                      >
                        Cancelar
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={formSubmitting}
                      className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium"
                    >
                      {formSubmitting
                        ? 'Salvando...'
                        : editingEntry
                        ? 'Salvar Alterações'
                        : 'Concluir Programação'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Diálogo global de conclusão & vínculo caso finalize o timer fora da sub-aba Temporizador */}
      {pendingCompletion && subTab !== 'timer' && (
        <PendingCompletionDialog
          key={pendingCompletion.session.id}
          pendingCompletion={pendingCompletion}
          entries={entries}
          todayKey={todayKey}
          onLinkPendingToExistingEntry={onLinkPendingToExistingEntry}
          onCreateEntryFromPendingSession={onCreateEntryFromPendingSession}
          onDismiss={onDismissPendingCompletion}
        />
      )}
        </main>
      </div>
    </div>
  );
}
