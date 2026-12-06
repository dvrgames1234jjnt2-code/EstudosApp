'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Filter,
  History,
  Link2,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Square,
  Timer,
  Trash2,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  formatClockHms,
  formatDateBrShort,
  formatDurationSeconds,
  getDisciplineColorMeta,
  getMoodMeta,
  getStudyBlockMeta,
  OBJECTIVE_SUGGESTIONS,
  STUDY_BLOCK_OPTIONS,
  STUDY_FOCUS_OPTIONS,
  STUDY_MOOD_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyDiscipline,
  type StudyFocusLevel,
  type StudyMoodType,
  type StudyPlan,
} from '@/types/studyPlanner';
import penguinRevisaoImg from '@/assets/images/penguin_block_revisao_1796570794210.jpg';
import penguinEstudoImg from '@/assets/images/penguin_block_estudo_1796570794845.jpg';
import penguinQuestoesImg from '@/assets/images/penguin_block_questoes_1796570795926.jpg';
import penguinRetomadaImg from '@/assets/images/penguin_block_retomada_1796570796340.jpg';
import StudyActivityFormModal from './StudyActivityFormModal';
import { MOOD_GAME_META } from './studyPlannerGameUi';

const BLOCK_CARD_VISUALS: Record<
  StudyBlockType,
  {
    imageSrc: string;
    imageAlt: string;
    idleSurface: string;
    activeSurface: string;
    fadeToCls: string;
    activeBorder: string;
    idleBorder: string;
    arrowActiveCls: string;
    pillActiveCls: string;
  }
> = {
  revisao: {
    imageSrc: penguinRevisaoImg.src,
    imageAlt: 'Pinguim segurando livro azul com ícones de revisão',
    idleSurface: 'bg-gradient-to-r from-[#141722] via-[#171a24] to-[#1a1d28]',
    activeSurface: 'bg-gradient-to-r from-[#131d36] via-[#172342] to-[#1b2d56]',
    fadeToCls: 'from-[#171a24]/0 via-[#171a24]/55 to-[#1a1d28]',
    activeBorder:
      'border-sky-400/90 ring-1 ring-sky-400/50 shadow-[0_0_26px_rgba(56,189,248,0.28)]',
    idleBorder: 'border-white/[0.08] hover:border-white/[0.18]',
    arrowActiveCls: 'bg-sky-500/25 border-sky-400/60 text-white',
    pillActiveCls: 'border-sky-400/35 bg-sky-500/15 text-sky-100',
  },
  estudo: {
    imageSrc: penguinEstudoImg.src,
    imageAlt: 'Pinguim estudando no notebook com lâmpada de ideia',
    idleSurface: 'bg-gradient-to-r from-[#10182b] via-[#131d34] to-[#17223d]',
    activeSurface: 'bg-gradient-to-r from-[#0e1c3f] via-[#13295d] to-[#173983]',
    fadeToCls: 'from-[#131d34]/0 via-[#131d34]/50 to-[#17223d]',
    activeBorder:
      'border-blue-500 ring-1 ring-blue-400/70 shadow-[0_0_28px_rgba(37,99,235,0.42)]',
    idleBorder: 'border-white/[0.08] hover:border-blue-400/40',
    arrowActiveCls: 'bg-white/20 border-white/35 text-white',
    pillActiveCls: 'border-blue-300/35 bg-blue-400/20 text-blue-50',
  },
  questoes: {
    imageSrc: penguinQuestoesImg.src,
    imageAlt: 'Pinguim escrevendo em caderno com lista de questões',
    idleSurface: 'bg-gradient-to-r from-[#161522] via-[#181726] to-[#1b1a28]',
    activeSurface: 'bg-gradient-to-r from-[#1c1633] via-[#221b40] to-[#29204d]',
    fadeToCls: 'from-[#181726]/0 via-[#181726]/55 to-[#1b1a28]',
    activeBorder:
      'border-violet-400/90 ring-1 ring-violet-400/55 shadow-[0_0_26px_rgba(139,92,246,0.3)]',
    idleBorder: 'border-white/[0.08] hover:border-white/[0.18]',
    arrowActiveCls: 'bg-violet-500/25 border-violet-400/60 text-white',
    pillActiveCls: 'border-violet-400/35 bg-violet-500/15 text-violet-100',
  },
  retomada: {
    imageSrc: penguinRetomadaImg.src,
    imageAlt: 'Pinguim lendo livro laranja com relógio de retomada',
    idleSurface: 'bg-gradient-to-r from-[#221812] via-[#1b181b] to-[#171923]',
    activeSurface: 'bg-gradient-to-r from-[#342012] via-[#261c19] to-[#1d1c24]',
    fadeToCls: 'from-[#1b181b]/0 via-[#1b181b]/55 to-[#171923]',
    activeBorder:
      'border-amber-500/90 ring-1 ring-amber-400/55 shadow-[0_0_26px_rgba(245,158,11,0.28)]',
    idleBorder: 'border-amber-500/20 hover:border-amber-400/40',
    arrowActiveCls: 'bg-amber-500/25 border-amber-400/60 text-white',
    pillActiveCls: 'border-amber-400/35 bg-amber-500/15 text-amber-100',
  },
};

interface ExecutionTimerSession {
  linkedActivityId?: string | null;
  disciplineId: string;
  planId: string | null;
  subject: string;
  blockType: StudyBlockType;
  plannedDate: string | null;
  cycleRound: number | null;
  startedAt: string;
  isPaused: boolean;
  pauseStartedAt: string | null;
  accumulatedPauseSeconds: number;
}

const EXEC_TIMER_STORAGE_KEY = 'study_execution_timer_v1';

interface StudyExecutionAndHistoryViewProps {
  disciplines: StudyDiscipline[];
  plans: StudyPlan[];
  activePlanId: string | null;
  activities: StudyActivityRecord[];
  preselectedExecution: {
    planId?: string | null;
    disciplineId?: string;
    subjectHint?: string;
    plannedDate?: string | null;
    cycleRound?: number | null;
  } | null;
  onClearPreselection: () => void;
  onSaveActivity: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => Promise<StudyActivityRecord | void>;
  onUpdateActivity?: (activityId: string, patch: Partial<StudyActivityRecord>) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onUpdateDiscipline?: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  activeTimerActivityId?: string | null;
  onStartTimerForActivity?: (activity: StudyActivityRecord) => void;
  onGoToPlans: () => void;
}

export default function StudyExecutionAndHistoryView({
  disciplines,
  activities,
  preselectedExecution,
  onClearPreselection,
  onSaveActivity,
  onUpdateActivity,
  onDeleteActivity,
  onUpdateDiscipline,
  activeTimerActivityId,
  onStartTimerForActivity,
  onGoToPlans,
}: StudyExecutionAndHistoryViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Passos 1-3: configuração da atividade antes de iniciar
  const [linkedActivityId, setLinkedActivityId] = useState<string>('');
  const [selectedDiscId, setSelectedDiscId] = useState<string>(
    () => preselectedExecution?.disciplineId || disciplines[0]?.id || ''
  );
  const [subject, setSubject] = useState<string>(() => preselectedExecution?.subjectHint || '');
  const [blockType, setBlockType] = useState<StudyBlockType>('estudo');
  const [plannedDate, setPlannedDate] = useState<string>(
    () => preselectedExecution?.plannedDate || ''
  );

  // Passo 4: cronômetro em andamento
  const [runningTimer, setRunningTimer] = useState<ExecutionTimerSession | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(EXEC_TIMER_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ExecutionTimerSession) : null;
    } catch {
      return null;
    }
  });

  // Passos 5-6: fechamento da atividade (humor, foco, datas, salvar)
  const [finishedDraft, setFinishedDraft] = useState<{
    linkedActivityId?: string | null;
    disciplineId: string;
    planId: string | null;
    subject: string;
    blockType: StudyBlockType;
    durationSeconds: number;
    pausedSeconds: number;
    startedAt: string;
    endedAt: string;
    plannedDate: string | null;
    cycleRound: number | null;
  } | null>(null);

  const [mood, setMood] = useState<StudyMoodType>('focado');
  const [focus, setFocus] = useState<StudyFocusLevel>(4);
  const [linkedTimeMode, setLinkedTimeMode] = useState<'replace' | 'add'>('replace');
  const [objectiveInput, setObjectiveInput] = useState('');
  const [actualDate, setActualDate] = useState(() => formatLocalDateKey(new Date()));
  const [questionsDoneInput, setQuestionsDoneInput] = useState('');
  const [questionsCorrectInput, setQuestionsCorrectInput] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Filtros do histórico e separação de programadas
  const [historySearch, setHistorySearch] = useState('');
  const [historyDiscFilter, setHistoryDiscFilter] = useState<string>('all');
  const [historyBlockFilter, setHistoryBlockFilter] = useState<StudyBlockType | 'all'>('all');
  const [historyScope, setHistoryScope] = useState<'all' | 'planned' | 'completed'>('all');

  // Modal melhorado de registro/edição no histórico
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [activityModalMode, setActivityModalMode] = useState<'completed' | 'planned'>('completed');
  const [editingActivity, setEditingActivity] = useState<StudyActivityRecord | null>(null);

  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  useEffect(() => {
    if (!runningTimer) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [runningTimer]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (runningTimer) {
        window.localStorage.setItem(EXEC_TIMER_STORAGE_KEY, JSON.stringify(runningTimer));
      } else {
        window.localStorage.removeItem(EXEC_TIMER_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [runningTimer]);

  useEffect(() => {
    if (!preselectedExecution) return;
    if (preselectedExecution.disciplineId) {
      setSelectedDiscId(preselectedExecution.disciplineId);
    }
    if (preselectedExecution.subjectHint !== undefined) {
      setSubject(preselectedExecution.subjectHint);
    }
    if (preselectedExecution.plannedDate !== undefined) {
      setPlannedDate(preselectedExecution.plannedDate || '');
    }
    onClearPreselection();
  }, [preselectedExecution, onClearPreselection]);

  useEffect(() => {
    if ((!selectedDiscId || !activeDisciplines.some((d) => d.id === selectedDiscId)) && activeDisciplines.length > 0) {
      setSelectedDiscId(activeDisciplines[0].id);
    }
  }, [activeDisciplines, selectedDiscId]);

  const disciplineById = useMemo(() => {
    const map = new Map<string, StudyDiscipline>();
    for (const d of disciplines) map.set(d.id, d);
    return map;
  }, [disciplines]);

  const sortedLinkableActivities = useMemo(() => {
    return [...activities].sort((a, b) => {
      const aPlanned = a.actualDate ? 0 : 1;
      const bPlanned = b.actualDate ? 0 : 1;
      if (aPlanned !== bPlanned) return bPlanned - aPlanned;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [activities]);

  const setupSubjectSuggestions = useMemo(() => {
    const disc = disciplineById.get(selectedDiscId);
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of disc?.subjects ?? []) {
      const clean = s.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        out.push(clean);
      }
    }
    for (const act of activities) {
      if (selectedDiscId && act.disciplineId !== selectedDiscId) continue;
      const clean = (act.subject || '').trim();
      if (
        clean &&
        clean !== 'Estudo geral' &&
        clean !== 'Estudo livre' &&
        !seen.has(clean.toLowerCase())
      ) {
        seen.add(clean.toLowerCase());
        out.push(clean);
      }
      if (out.length >= 10) break;
    }
    return out;
  }, [disciplineById, selectedDiscId, activities]);

  const liveMetrics = useMemo(() => {
    if (!runningTimer) return { activeSeconds: 0, pausedSeconds: 0 };
    const startMs = Date.parse(runningTimer.startedAt);
    const elapsedSec = Math.max(
      0,
      Math.floor((nowMs - (Number.isNaN(startMs) ? nowMs : startMs)) / 1000)
    );
    let currentPauseSec = 0;
    if (runningTimer.isPaused && runningTimer.pauseStartedAt) {
      const pMs = Date.parse(runningTimer.pauseStartedAt);
      if (!Number.isNaN(pMs)) {
        currentPauseSec = Math.max(0, Math.floor((nowMs - pMs) / 1000));
      }
    }
    const pausedSeconds = (runningTimer.accumulatedPauseSeconds || 0) + currentPauseSec;
    const activeSeconds = Math.max(0, elapsedSec - pausedSeconds);
    return { activeSeconds, pausedSeconds };
  }, [runningTimer, nowMs]);

  const handleSelectLinkedActivity = (actId: string) => {
    setLinkedActivityId(actId);
    if (!actId) return;
    const act = activities.find((a) => a.id === actId);
    if (!act) return;
    setSelectedDiscId(act.disciplineId);
    setSubject(act.subject || '');
    setBlockType(act.blockType || 'estudo');
    setPlannedDate(act.plannedDate || '');
  };

  const handleStartTimer = () => {
    if (!selectedDiscId) return;
    const nowIso = new Date().toISOString();
    setFinishedDraft(null);
    setNowMs(Date.now());
    setRunningTimer({
      linkedActivityId: linkedActivityId || null,
      disciplineId: selectedDiscId,
      planId: null,
      subject: subject.trim() || 'Estudo geral',
      blockType,
      plannedDate: plannedDate || null,
      cycleRound: null,
      startedAt: nowIso,
      isPaused: false,
      pauseStartedAt: null,
      accumulatedPauseSeconds: 0,
    });
  };

  const handleTogglePause = () => {
    if (!runningTimer) return;
    const nowIso = new Date().toISOString();
    if (!runningTimer.isPaused) {
      setRunningTimer({
        ...runningTimer,
        isPaused: true,
        pauseStartedAt: nowIso,
      });
    } else {
      const pMs = runningTimer.pauseStartedAt ? Date.parse(runningTimer.pauseStartedAt) : NaN;
      const extraPause = !Number.isNaN(pMs) ? Math.max(0, Math.floor((Date.now() - pMs) / 1000)) : 0;
      setRunningTimer({
        ...runningTimer,
        isPaused: false,
        pauseStartedAt: null,
        accumulatedPauseSeconds: (runningTimer.accumulatedPauseSeconds || 0) + extraPause,
      });
    }
  };

  const handleFinishTimer = () => {
    if (!runningTimer) return;
    const endedAt = new Date().toISOString();
    const { activeSeconds, pausedSeconds } = liveMetrics;
    const existingAct = runningTimer.linkedActivityId
      ? activities.find((a) => a.id === runningTimer.linkedActivityId) ?? null
      : null;
    setLinkedTimeMode(existingAct?.actualDate ? 'add' : 'replace');
    setObjectiveInput(existingAct?.objective || '');
    setFinishedDraft({
      linkedActivityId: runningTimer.linkedActivityId ?? null,
      disciplineId: runningTimer.disciplineId,
      planId: runningTimer.planId,
      subject: runningTimer.subject,
      blockType: runningTimer.blockType,
      durationSeconds: Math.max(1, activeSeconds),
      pausedSeconds,
      startedAt: runningTimer.startedAt,
      endedAt,
      plannedDate: runningTimer.plannedDate,
      cycleRound: runningTimer.cycleRound,
    });
    setActualDate(formatLocalDateKey(new Date()));
    setRunningTimer(null);
  };

  const handleSaveCompletedActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishedDraft) return;
    const disc = disciplineById.get(finishedDraft.disciplineId);
    const doneNum = questionsDoneInput.trim()
      ? Math.max(0, Math.round(Number(questionsDoneInput) || 0))
      : undefined;
    const rawCorrect = questionsCorrectInput.trim()
      ? Math.max(0, Math.round(Number(questionsCorrectInput) || 0))
      : undefined;
    if (rawCorrect !== undefined && doneNum !== undefined && rawCorrect > doneNum) {
      setSaveError('A quantidade de acertos não pode ser maior que as questões feitas.');
      return;
    }
    setSaveError(null);
    setSaving(true);
    try {
      const linkedAct = finishedDraft.linkedActivityId
        ? activities.find((a) => a.id === finishedDraft.linkedActivityId) ?? null
        : null;

      if (linkedAct && onUpdateActivity) {
        const nextDuration =
          linkedTimeMode === 'add'
            ? (linkedAct.durationSeconds || 0) + finishedDraft.durationSeconds
            : finishedDraft.durationSeconds;
        const nextPaused =
          linkedTimeMode === 'add'
            ? (linkedAct.pausedSeconds || 0) + finishedDraft.pausedSeconds
            : finishedDraft.pausedSeconds;
        const combinedNotes = [linkedAct.notes, notes.trim()]
          .filter(Boolean)
          .join(' · ');

        await onUpdateActivity(linkedAct.id, {
          disciplineId: finishedDraft.disciplineId,
          disciplineName: disc?.name ?? linkedAct.disciplineName,
          subject: finishedDraft.subject,
          blockType: finishedDraft.blockType,
          durationSeconds: Math.max(1, nextDuration),
          pausedSeconds: Math.max(0, nextPaused),
          mood,
          focus,
          objective: objectiveInput.trim() || linkedAct.objective || undefined,
          actualDate: linkedAct.actualDate || actualDate,
          startedAt: linkedAct.startedAt || finishedDraft.startedAt,
          endedAt: finishedDraft.endedAt,
          notes: combinedNotes || undefined,
          questionsDone:
            doneNum !== undefined
              ? linkedTimeMode === 'add' && linkedAct.questionsDone !== undefined
                ? linkedAct.questionsDone + doneNum
                : doneNum
              : linkedAct.questionsDone,
          questionsCorrect:
            rawCorrect !== undefined
              ? linkedTimeMode === 'add' && linkedAct.questionsCorrect !== undefined
                ? linkedAct.questionsCorrect + rawCorrect
                : rawCorrect
              : linkedAct.questionsCorrect,
        });
      } else {
        await onSaveActivity({
          planId: finishedDraft.planId,
          disciplineId: finishedDraft.disciplineId,
          disciplineName: disc?.name ?? 'Disciplina',
          subject: finishedDraft.subject,
          blockType: finishedDraft.blockType,
          durationSeconds: finishedDraft.durationSeconds,
          pausedSeconds: finishedDraft.pausedSeconds,
          mood,
          focus,
          objective: objectiveInput.trim() || undefined,
          plannedDate: finishedDraft.plannedDate,
          actualDate,
          startedAt: finishedDraft.startedAt,
          endedAt: finishedDraft.endedAt,
          notes: notes.trim() || undefined,
          cycleRound: finishedDraft.cycleRound,
          questionsDone: doneNum,
          questionsCorrect: rawCorrect,
        });
      }
      setFinishedDraft(null);
      setLinkedActivityId('');
      setSubject('');
      setObjectiveInput('');
      setQuestionsDoneInput('');
      setQuestionsCorrectInput('');
      setNotes('');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Erro ao salvar atividade.');
    } finally {
      setSaving(false);
    }
  };

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);

  const openEditRecord = (act: StudyActivityRecord) => {
    setEditingActivity(act);
    setActivityModalMode(act.actualDate ? 'completed' : 'planned');
    setActivityModalOpen(true);
  };

  const openNewRecord = (mode: 'completed' | 'planned') => {
    setEditingActivity(null);
    setActivityModalMode(mode);
    setActivityModalOpen(true);
  };

  const filteredActivities = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return activities.filter((act) => {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) return false;
      if (historyBlockFilter !== 'all' && act.blockType !== historyBlockFilter) return false;
      if (
        q &&
        !act.subject.toLowerCase().includes(q) &&
        !act.disciplineName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activities, historySearch, historyDiscFilter, historyBlockFilter]);

  const plannedActivities = useMemo(() => {
    return filteredActivities
      .filter((act) => !act.actualDate)
      .sort((a, b) => {
        const da = a.plannedDate || '9999-12-31';
        const db = b.plannedDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [filteredActivities]);

  const completedActivities = useMemo(() => {
    return filteredActivities
      .filter((act) => Boolean(act.actualDate))
      .sort((a, b) => {
        const da = a.actualDate || '';
        const db = b.actualDate || '';
        if (da !== db) return db.localeCompare(da);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [filteredActivities]);

  const historySummary = useMemo(() => {
    let totalSeconds = 0;
    const byBlock: Record<StudyBlockType, number> = {
      revisao: 0,
      estudo: 0,
      questoes: 0,
      retomada: 0,
    };
    for (const act of completedActivities) {
      totalSeconds += act.durationSeconds || 0;
      byBlock[act.blockType] = (byBlock[act.blockType] || 0) + 1;
    }
    return {
      totalSeconds,
      byBlock,
      completedCount: completedActivities.length,
      plannedCount: plannedActivities.length,
      count: filteredActivities.length,
    };
  }, [filteredActivities, completedActivities, plannedActivities]);

  return (
    <div className="space-y-6">
      {/* ── ÁREA DE EXECUÇÃO (PASSOS 1 A 6) ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Clock size={15} className="text-blue-400" />
              Execução dos Estudos
            </h3>
          </div>
        </div>

        {/* Estado 1: Preparar e iniciar cronômetro */}
        {!runningTimer && !finishedDraft && (
          <>
            {activeDisciplines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.12] p-6 text-center space-y-3">
                <p className="text-sm text-slate-300 font-medium">
                  Cadastre sua primeira disciplina antes de iniciar uma execução.
                </p>
                <button
                  type="button"
                  onClick={onGoToPlans}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                >
                  Cadastrar Disciplinas
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {sortedLinkableActivities.length > 0 && (
                  <div className="rounded-xl bg-[#16181d] border border-white/[0.08] p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <span className="text-[11px] font-medium text-sky-300 inline-flex items-center gap-1.5 shrink-0">
                      <Link2 size={13} />
                      Vincular a atividade existente (opcional):
                    </span>
                    <select
                      value={linkedActivityId}
                      onChange={(e) => handleSelectLinkedActivity(e.target.value)}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-[#11151d] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-sky-500"
                    >
                      <option value="">Nova execução avulsa (criar registro ao concluir)</option>
                      {sortedLinkableActivities.map((act) => (
                        <option key={act.id} value={act.id}>
                          {!act.actualDate ? '[Programada] ' : ''}
                          {act.disciplineName} — {act.subject} (
                          {getStudyBlockMeta(act.blockType).label})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-4">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      1. Disciplina
                    </label>
                    <select
                      value={selectedDiscId}
                      onChange={(e) => setSelectedDiscId(e.target.value)}
                      className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      {activeDisciplines.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-[11px] text-slate-400 mb-1">2. Assunto</label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Ex: Sistema Financeiro Nacional, Crase, Porcentagem..."
                      className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Data planejada (opcional)
                    </label>
                    <input
                      type="date"
                      value={plannedDate}
                      onChange={(e) => setPlannedDate(e.target.value)}
                      className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {setupSubjectSuggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">
                      Sugestões:
                    </span>
                    {setupSubjectSuggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => setSubject(sug)}
                        className={`px-2 py-0.5 rounded-md border text-[11px] transition-colors ${
                          subject.trim().toLowerCase() === sug.toLowerCase()
                            ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                            : 'border-white/[0.08] bg-[#16181d] text-slate-300 hover:border-white/[0.2]'
                        }`}
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}

                {/* Passo 3: Escolha livre do tipo de bloco */}
                <div>
                  <label className="block text-[11px] text-slate-400 mb-2.5">
                    3. Tipo de Bloco (escolha livremente, sem ordem obrigatória)
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {STUDY_BLOCK_OPTIONS.map((b) => {
                      const active = blockType === b.id;
                      const visual = BLOCK_CARD_VISUALS[b.id];
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setBlockType(b.id)}
                          aria-pressed={active}
                          className={`group relative overflow-hidden rounded-2xl border text-left transition-all duration-200 min-h-[148px] sm:min-h-[164px] flex items-stretch ${
                            active ? visual.activeSurface : visual.idleSurface
                          } ${active ? visual.activeBorder : visual.idleBorder}`}
                        >
                          {/* Ilustração 3D do pinguim à esquerda */}
                          <div className="relative w-[42%] sm:w-[44%] shrink-0 overflow-hidden bg-[#12141c]">
                            <img
                              src={visual.imageSrc}
                              alt={visual.imageAlt}
                              referrerPolicy="no-referrer"
                              className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                            <div
                              className={`pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-r ${visual.fadeToCls}`}
                            />
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-black/30 to-transparent" />
                          </div>

                          {/* Conteúdo textual e selo de tempo à direita */}
                          <div className="relative z-10 flex-1 min-w-0 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5">
                            <div className="flex justify-end">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium whitespace-nowrap backdrop-blur-sm ${
                                  active
                                    ? visual.pillActiveCls
                                    : 'border-white/[0.08] bg-white/[0.05] text-slate-300'
                                }`}
                              >
                                <Clock size={12} className="shrink-0 opacity-85" />
                                <span>{b.suggestedMinutesHint}</span>
                              </span>
                            </div>

                            <div className="space-y-1.5">
                              <div className="text-lg sm:text-xl font-bold tracking-tight text-white leading-tight">
                                {b.label}
                              </div>
                              <div className="flex items-end justify-between gap-2.5">
                                <p className="text-[11.5px] sm:text-xs text-slate-300/85 leading-snug line-clamp-2">
                                  {b.description}
                                </p>
                                <span
                                  className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                                    active
                                      ? visual.arrowActiveCls
                                      : 'border-white/[0.08] bg-white/[0.06] text-slate-300 group-hover:bg-white/[0.12] group-hover:text-white'
                                  }`}
                                >
                                  <ChevronRight size={15} />
                                </span>
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleStartTimer}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-2 shadow-lg shadow-blue-600/20"
                  >
                    <Play size={14} />
                    4. Iniciar Cronômetro
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Estado 2: Cronômetro ativo */}
        {runningTimer && (
          <div className="rounded-xl bg-[#16181d] border border-blue-500/40 p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-blue-300">
                  {disciplineById.get(runningTimer.disciplineId)?.name ?? 'Disciplina'}
                </span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full border ${
                    getStudyBlockMeta(runningTimer.blockType).badgeCls
                  }`}
                >
                  {getStudyBlockMeta(runningTimer.blockType).label}
                </span>
                {runningTimer.isPaused && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                    Pausado
                  </span>
                )}
              </div>
              <p className="text-sm font-medium text-white">{runningTimer.subject}</p>
              <p className="text-3xl font-mono font-bold text-white tracking-wider pt-1">
                {formatClockHms(liveMetrics.activeSeconds)}
              </p>
              {liveMetrics.pausedSeconds > 0 && (
                <p className="text-[11px] text-slate-400">
                  Tempo em pausa: {formatDurationSeconds(liveMetrics.pausedSeconds)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="px-4 py-2 rounded-lg border border-white/[0.1] bg-[#202020] hover:bg-white/[0.06] text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                {runningTimer.isPaused ? <Play size={14} /> : <Pause size={14} />}
                {runningTimer.isPaused ? 'Retomar' : 'Pausar'}
              </button>
              <button
                type="button"
                onClick={handleFinishTimer}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} />
                5. Finalizar Atividade
              </button>
              <button
                type="button"
                onClick={() => setRunningTimer(null)}
                className="px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-rose-400 inline-flex items-center gap-1"
              >
                <Square size={12} />
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Estado 3: Passo 6 — Registrar Humor, Foco e Salvar no Histórico */}
        {finishedDraft && (
          <form
            onSubmit={handleSaveCompletedActivity}
            className="rounded-xl bg-[#16181d] border border-emerald-500/40 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div>
                <h4 className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
                  <Sparkles size={14} />
                  6. Registrar Humor, Foco e Salvar
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {disciplineById.get(finishedDraft.disciplineId)?.name ?? 'Disciplina'} ·{' '}
                  {finishedDraft.subject} ·{' '}
                  <strong>{getStudyBlockMeta(finishedDraft.blockType).label}</strong>
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-slate-400 block">Minutagem efetiva</span>
                <span className="text-base font-mono font-bold text-white">
                  {formatDurationSeconds(finishedDraft.durationSeconds)}
                </span>
              </div>
            </div>

            {finishedDraft.linkedActivityId && (
              <div className="p-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-sky-200 inline-flex items-center gap-1.5">
                  <Link2 size={13} />
                  Vinculado a atividade existente — como atualizar o tempo:
                </span>
                <div className="inline-flex rounded-md bg-[#11151d] border border-white/[0.08] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLinkedTimeMode('replace')}
                    className={`px-2.5 py-1 rounded ${
                      linkedTimeMode === 'replace'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Substituir / Concluir
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkedTimeMode('add')}
                    className={`px-2.5 py-1 rounded ${
                      linkedTimeMode === 'add'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Somar ao existente
                  </button>
                </div>
              </div>
            )}

            {/* Humor vem antes de todos no registro */}
            <div className="space-y-2 rounded-lg bg-[#11151d] border border-white/[0.07] p-3">
              <label className="block text-[11px] font-medium text-slate-200">
                Humor *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {STUDY_MOOD_OPTIONS.map((m) => {
                  const active = mood === m.id;
                  const MIcon = MOOD_GAME_META[m.id].Icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMood(m.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'border-blue-500 bg-blue-500/20 text-white'
                          : 'border-white/[0.08] bg-[#202020] text-slate-300 hover:border-white/[0.18]'
                      }`}
                    >
                      <MIcon size={12} className={active ? 'text-white' : m.textCls} />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4">
                <label className="block text-[11px] text-slate-400 mb-1">Foco (1–5)</label>
                <div className="grid grid-cols-5 gap-1">
                  {STUDY_FOCUS_OPTIONS.map((f) => (
                    <button
                      key={f.level}
                      type="button"
                      onClick={() => setFocus(f.level)}
                      title={f.label}
                      className={`h-9 rounded-lg border text-xs font-mono transition-colors ${
                        focus === f.level
                          ? `${f.badgeCls} font-semibold`
                          : 'border-white/[0.09] bg-[#202020] text-slate-400 hover:text-white'
                      }`}
                    >
                      {f.level}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-5">
                <label className="block text-[11px] text-slate-400 mb-1">Objetivo</label>
                <input
                  type="text"
                  value={objectiveInput}
                  onChange={(e) => setObjectiveInput(e.target.value)}
                  placeholder="Ex: Dominar o tema e fazer 20 questões"
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Data realizada</label>
                <input
                  type="date"
                  value={actualDate}
                  onChange={(e) => setActualDate(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {OBJECTIVE_SUGGESTIONS.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => setObjectiveInput(sug)}
                  className={`px-2 py-0.5 rounded border text-[10.5px] ${
                    objectiveInput === sug
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/[0.08] bg-[#202020] text-slate-400 hover:text-white'
                  }`}
                >
                  {sug}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Questões feitas (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={questionsDoneInput}
                  onChange={(e) => setQuestionsDoneInput(e.target.value)}
                  placeholder="Ex: 25"
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Acertos (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={questionsCorrectInput}
                  onChange={(e) => setQuestionsCorrectInput(e.target.value)}
                  placeholder="Ex: 20"
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Observações (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Errei 2 questões sobre Copom, revisar amanhã"
                className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>

            {saveError && <p className="text-xs text-rose-400">{saveError}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFinishedDraft(null)}
                className="px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white inline-flex items-center gap-1"
              >
                <RotateCcw size={13} />
                Descartar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Save size={14} />
                {saving ? 'Salvando...' : 'Salvar no Histórico'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* ── ATIVIDADES PROGRAMADAS + HISTÓRICO DE REALIZADAS (SEPARADOS) ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <History size={15} className="text-amber-400" />
              Atividades Programadas &amp; Histórico
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Veja suas atividades programadas separadamente do histórico realizado.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {activeDisciplines.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => openNewRecord('planned')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-200 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <CalendarClock size={13} />
                  <span>Programar</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNewRecord('completed')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Plus size={13} />
                  <span>Registrar Realizada</span>
                </button>
              </>
            )}
            <span className="px-2.5 py-1 rounded-md bg-[#16181d] border border-white/[0.07] text-slate-300">
              {historySummary.completedCount} realizadas ·{' '}
              <strong className="text-white">
                {formatDurationSeconds(historySummary.totalSeconds)}
              </strong>
            </span>
          </div>
        </div>

        {/* Barra de visão separada + filtros */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="inline-flex rounded-xl bg-[#16181d] border border-white/[0.08] p-1 text-xs shrink-0 self-start">
            <button
              type="button"
              onClick={() => setHistoryScope('all')}
              className={`px-3 py-1 rounded-lg font-medium transition-colors ${
                historyScope === 'all'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Separadas ({historySummary.count})
            </button>
            <button
              type="button"
              onClick={() => setHistoryScope('planned')}
              className={`px-3 py-1 rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors ${
                historyScope === 'planned'
                  ? 'bg-amber-500/25 text-amber-200 border border-amber-400/35'
                  : 'text-slate-400 hover:text-amber-200'
              }`}
            >
              <CalendarClock size={12} />
              <span>Programadas ({historySummary.plannedCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setHistoryScope('completed')}
              className={`px-3 py-1 rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors ${
                historyScope === 'completed'
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/35'
                  : 'text-slate-400 hover:text-emerald-200'
              }`}
            >
              <CheckCircle2 size={12} />
              <span>Realizadas ({historySummary.completedCount})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar por assunto ou disciplina..."
                className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <Filter size={13} className="text-slate-500 shrink-0" />
              <select
                value={historyDiscFilter}
                onChange={(e) => setHistoryDiscFilter(e.target.value)}
                className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
              >
                <option value="all">Todas as disciplinas</option>
                {disciplines.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={historyBlockFilter}
              onChange={(e) => setHistoryBlockFilter(e.target.value as StudyBlockType | 'all')}
              className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
            >
              <option value="all">Todos os blocos</option>
              {STUDY_BLOCK_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ── BLOCO SEPARADO: ATIVIDADES PROGRAMADAS ── */}
        {(historyScope === 'all' || historyScope === 'planned') && (
          <div className="rounded-xl bg-[#161a24] border border-amber-500/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock size={15} className="text-amber-300" />
                <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-200">
                  Atividades Programadas ({plannedActivities.length})
                </h4>
              </div>
              {activeDisciplines.length > 0 && (
                <button
                  type="button"
                  onClick={() => openNewRecord('planned')}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-medium text-amber-200 inline-flex items-center gap-1"
                >
                  <Plus size={12} />
                  <span>Nova Programada</span>
                </button>
              )}
            </div>

            {plannedActivities.length === 0 ? (
              <div className="rounded-lg border border-dashed border-amber-400/20 px-4 py-4 text-center text-xs text-slate-400">
                Nenhuma atividade programada encontrada.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {plannedActivities.map((act) => {
                  const disc = disciplineById.get(act.disciplineId);
                  const colorMeta = getDisciplineColorMeta(disc?.color);
                  const blockMeta = getStudyBlockMeta(act.blockType);
                  const moodMeta = getMoodMeta(act.mood);
                  return (
                    <div
                      key={act.id}
                      className="rounded-xl bg-[#121620] border border-white/[0.07] hover:border-amber-400/35 p-3.5 flex flex-col justify-between gap-3 transition-colors"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                            <span className="text-xs font-semibold text-white truncate">
                              {disc?.name ?? act.disciplineName}
                            </span>
                          </div>
                          <span className="px-2 py-0.5 rounded-md border border-amber-400/35 bg-amber-500/10 text-[10px] text-amber-200 shrink-0 tabular-nums">
                            {act.plannedDate
                              ? `Prog. ${formatDateBrShort(act.plannedDate)}`
                              : 'Sem data'}
                          </span>
                        </div>

                        <div className="text-xs font-medium text-slate-200 truncate">
                          {act.subject}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] ${blockMeta.badgeCls}`}>
                            {blockMeta.label}
                          </span>
                          <span>
                            {act.durationSeconds > 0
                              ? `Meta: ${formatDurationSeconds(act.durationSeconds)}`
                              : 'Tempo livre'}
                          </span>
                          <span className={moodMeta.textCls}>· {moodMeta.label}</span>
                        </div>

                        {act.objective && (
                          <p className="text-[11px] text-slate-400 truncate">
                            Obj: {act.objective}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-white/[0.06]">
                        {onStartTimerForActivity && (
                          <button
                            type="button"
                            onClick={() => onStartTimerForActivity(act)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                              activeTimerActivityId === act.id
                                ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                                : 'border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200'
                            }`}
                          >
                            <Timer size={12} />
                            <span>Iniciar</span>
                          </button>
                        )}
                        {onUpdateActivity && (
                          <button
                            type="button"
                            onClick={() => onUpdateActivity(act.id, { actualDate: todayKey })}
                            className="px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-medium text-emerald-200 inline-flex items-center gap-1"
                          >
                            <Check size={12} />
                            <span>Concluir hoje</span>
                          </button>
                        )}
                        {onUpdateActivity && (
                          <button
                            type="button"
                            onClick={() => openEditRecord(act)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-sky-500/10"
                            title="Editar atividade programada"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteActivity(act.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                          title="Excluir atividade"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── BLOCO SEPARADO: HISTÓRICO DE ATIVIDADES REALIZADAS ── */}
        {(historyScope === 'all' || historyScope === 'completed') && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-400" />
                <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
                  Histórico de Realizadas ({completedActivities.length})
                </h4>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {STUDY_BLOCK_OPTIONS.map((b) => (
                  <span
                    key={b.id}
                    className={`px-2 py-0.5 rounded-md border text-[11px] ${b.badgeCls}`}
                  >
                    {b.label}: {historySummary.byBlock[b.id] || 0}
                  </span>
                ))}
              </div>
            </div>

            {completedActivities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center text-xs text-slate-400">
                Nenhuma atividade realizada encontrada. Inicie o cronômetro acima ou conclua uma atividade programada.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400">
                      <th className="py-2 pr-3 font-medium">Disciplina</th>
                      <th className="py-2 pr-3 font-medium">Assunto</th>
                      <th className="py-2 pr-3 font-medium">Bloco</th>
                      <th className="py-2 pr-3 font-medium">Tempo</th>
                      <th className="py-2 pr-3 font-medium">Humor</th>
                      <th className="py-2 pr-3 font-medium">Objetivo</th>
                      <th className="py-2 pr-3 font-medium">Planejada</th>
                      <th className="py-2 pr-3 font-medium">Realizada</th>
                      <th className="py-2 text-right font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {completedActivities.map((act) => {
                      const disc = disciplineById.get(act.disciplineId);
                      const colorMeta = getDisciplineColorMeta(disc?.color);
                      const blockMeta = getStudyBlockMeta(act.blockType);
                      const moodMeta = getMoodMeta(act.mood);
                      return (
                        <tr key={act.id} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                              <span className="font-medium text-white">
                                {disc?.name ?? act.disciplineName}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-200">
                            <div>{act.subject}</div>
                            {act.notes && (
                              <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                                {act.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className={`px-2 py-0.5 rounded-full border text-[11px] ${blockMeta.badgeCls}`}>
                              {blockMeta.label}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-white">
                            {act.durationSeconds > 0 ? (
                              formatDurationSeconds(act.durationSeconds)
                            ) : (
                              <span className="font-sans text-xs text-slate-500">Não iniciado</span>
                            )}
                          </td>
                          <td className={`py-2.5 pr-3 ${moodMeta.textCls}`}>{moodMeta.label}</td>
                          <td className="py-2.5 pr-3 text-slate-300 max-w-[200px] truncate">
                            {act.objective || '—'}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-400">
                            {formatDateBrShort(act.plannedDate)}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-200">
                            {formatDateBrShort(act.actualDate)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {onStartTimerForActivity && (
                                <button
                                  type="button"
                                  onClick={() => onStartTimerForActivity(act)}
                                  className={`p-1.5 rounded transition-colors ${
                                    activeTimerActivityId === act.id
                                      ? 'text-sky-300 bg-sky-500/20'
                                      : 'text-emerald-300 hover:bg-emerald-500/15'
                                  }`}
                                  title="Vincular e iniciar cronômetro"
                                >
                                  <Timer size={13} />
                                </button>
                              )}
                              {onUpdateActivity && (
                                <button
                                  type="button"
                                  onClick={() => openEditRecord(act)}
                                  className="p-1.5 rounded text-slate-400 hover:text-sky-300 hover:bg-sky-500/10"
                                  title="Editar registro"
                                >
                                  <Pencil size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onDeleteActivity(act.id)}
                                className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                                title="Excluir registro"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <StudyActivityFormModal
        open={activityModalOpen}
        disciplines={disciplines}
        activities={activities}
        initialDisciplineId={selectedDiscId || undefined}
        initialMode={activityModalMode}
        editingActivity={editingActivity}
        onClose={() => {
          setActivityModalOpen(false);
          setEditingActivity(null);
        }}
        onSaveActivity={onSaveActivity}
        onUpdateActivity={onUpdateActivity}
        onUpdateDiscipline={onUpdateDiscipline}
        onStartTimerAfterSave={
          onStartTimerForActivity
            ? (saved) => {
                if ('id' in saved) {
                  onStartTimerForActivity(saved);
                }
              }
            : undefined
        }
      />
    </div>
  );
}
