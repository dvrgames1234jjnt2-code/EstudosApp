'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  blockTypeToActionType,
  getActivityTopics,
  getNextAvailableDisciplineColor,
  type ActiveTimerState,
  type CompletedPendingSession,
  type StudyActivityRecord,
  type StudyCycleConfig,
  type StudyDiscipline,
  type StudyPlan,
  type StudyPlanEntry,
  type StudyPlanStatus,
  type StudyQuestionLogItem,
  type StudyQuestionSessionRecord,
  type StudyTimeSession,
} from '@/types/studyPlanner';
import {
  apiCreateActivityRecord,
  apiCreateDiscipline,
  apiCreateStudyPlan,
  apiDeleteActivityRecord,
  apiDeleteDiscipline,
  apiDeleteDisciplineTopic,
  apiDeleteStudyPlan,
  apiMoveDisciplineTopic,
  apiRenameDisciplineTopic,
  apiSetActiveStudyPlan,
  apiUpdateActivityRecord,
  apiUpdateDiscipline,
  apiUpdateStudyPlan,
  fetchStudyPlannerBundle,
  readActivePlanIdCache,
  readActivitiesCache,
  readDisciplinesCache,
  readPlansCache,
  type CreateStudyEntryInput,
} from '@/services/studyPlannerClient';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import { fetchAllSupabaseRows } from '@/lib/questionService';
import { isSupabaseConfigured, isSupabaseFetchError, supabasePublic } from '@/lib/supabase';
import StudyIntelligentTimer, {
  PendingCompletionDialog,
  type ActiveTimerLinkUpdate,
  type StartIntelligentTimerOptions,
} from './StudyIntelligentTimer';
import StudyExecutionAndHistoryView from './StudyExecutionAndHistoryView';
import StudyBenchWorkspace from './StudyBenchWorkspace';
import StudyPlanTrailView from './StudyPlanTrailView';

export type PlannerSubTab = 'bench' | 'trail' | 'execute' | 'timer';

interface StudyPlannerTabProps {
  userId?: string;
  activeSubTab?: PlannerSubTab;
  onSubTabChange?: (next: PlannerSubTab) => void;
  entries: StudyPlanEntry[];
  cycleConfig: StudyCycleConfig;
  loading: boolean;
  activeTimer: ActiveTimerState | null;
  pendingCompletion: CompletedPendingSession | null;
  onStartIntelligentTimer: (opts: StartIntelligentTimerOptions) => void;
  onLinkActiveTimer?: (link: ActiveTimerLinkUpdate) => void;
  onSwitchTimerTopic?: (topicName: string) => void;
  onAddTimerTopic?: (topicName: string, switchNow?: boolean) => void;
  onRemoveTimerTopic?: (topicName: string) => void;
  onPauseTimer: (reason?: string) => void;
  onResumeTimer: () => void;
  onAdvancePomodoroPhase: () => void;
  onResetCurrentPhase: () => void;
  onRequestCompleteTimer: () => void;
  onCancelTimer: () => void;
  onToggleTimerSound: () => void;
  onUpdateTimerSettings?: (patch: {
    pomodoroFocusMinutes?: number;
    pomodoroShortBreakMinutes?: number;
    pomodoroLongBreakMinutes?: number;
    pomodoroCyclesBeforeLongBreak?: number;
    autoStartBreaks?: boolean;
    targetMinutes?: number;
  }) => void;
  timerSyncError?: string | null;
  onClearTimerSyncError?: () => void;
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
  sharedBundle?: {
    disciplines: StudyDiscipline[];
    plans: StudyPlan[];
    activePlanId: string | null;
    activities: StudyActivityRecord[];
    questionLogs?: StudyQuestionLogItem[];
  };
  onSharedBundleChange?: (bundle: {
    disciplines?: StudyDiscipline[];
    plans?: StudyPlan[];
    activePlanId?: string | null;
    activities?: StudyActivityRecord[];
    questionLogs?: StudyQuestionLogItem[];
    questionSessions?: StudyQuestionSessionRecord[];
  }) => void;
  loadError?: string | null;
  onClearLoadError?: () => void;
}

export default function StudyPlannerTab({
  userId = 'guest',
  activeSubTab,
  onSubTabChange,
  entries,
  cycleConfig,
  activeTimer,
  pendingCompletion,
  onStartIntelligentTimer,
  onLinkActiveTimer,
  onSwitchTimerTopic,
  onAddTimerTopic,
  onRemoveTimerTopic,
  onPauseTimer,
  onResumeTimer,
  onAdvancePomodoroPhase,
  onResetCurrentPhase,
  onRequestCompleteTimer,
  onCancelTimer,
  onToggleTimerSound,
  onUpdateTimerSettings,
  timerSyncError,
  onClearTimerSyncError,
  onLinkPendingToExistingEntry,
  onCreateEntryFromPendingSession,
  onDismissPendingCompletion,
  sharedBundle,
  onSharedBundleChange,
  loadError,
  onClearLoadError,
}: StudyPlannerTabProps) {
  const [internalSubTab, setInternalSubTab] = useState<PlannerSubTab>('bench');
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = (next: PlannerSubTab) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [localDisciplines, setLocalDisciplines] = useState<StudyDiscipline[]>(() =>
    readDisciplinesCache(userId)
  );
  const [localPlans, setLocalPlans] = useState<StudyPlan[]>(() => readPlansCache(userId));
  const [localActivePlanId, setLocalActivePlanId] = useState<string | null>(() =>
    readActivePlanIdCache(userId)
  );
  const [localActivities, setLocalActivities] = useState<StudyActivityRecord[]>(() =>
    readActivitiesCache(userId)
  );

  const disciplines = sharedBundle?.disciplines ?? localDisciplines;
  const plans = sharedBundle?.plans ?? localPlans;
  const activePlanId =
    sharedBundle !== undefined ? sharedBundle.activePlanId : localActivePlanId;
  const activities = sharedBundle?.activities ?? localActivities;
  const questionLogs = sharedBundle?.questionLogs ?? [];

  const [preselectedExecution, setPreselectedExecution] = useState<{
    planId?: string | null;
    disciplineId?: string;
    subjectHint?: string;
    plannedDate?: string | null;
    cycleRound?: number | null;
  } | null>(null);

  const [localLoadError, setLocalLoadError] = useState<string | null>(null);
  const activeLoadError = loadError ?? localLoadError;

  useEffect(() => {
    if (sharedBundle) return;
    let active = true;
    fetchStudyPlannerBundle(userId).then((bundle) => {
      if (!active) return;
      if (Array.isArray(bundle.disciplines)) setLocalDisciplines(bundle.disciplines);
      if (Array.isArray(bundle.plans)) setLocalPlans(bundle.plans);
      if (bundle.activePlanId !== undefined) setLocalActivePlanId(bundle.activePlanId ?? null);
      if (Array.isArray(bundle.activities)) setLocalActivities(bundle.activities);
      setLocalLoadError(bundle.loadError ?? null);
    });
    return () => {
      active = false;
    };
  }, [userId, sharedBundle]);

  const applyBundle = (bundle: {
    disciplines?: StudyDiscipline[];
    plans?: StudyPlan[];
    activePlanId?: string | null;
    activities?: StudyActivityRecord[];
    questionLogs?: StudyQuestionLogItem[];
    questionSessions?: StudyQuestionSessionRecord[];
  }) => {
    setLocalLoadError(null);
    onClearLoadError?.();
    if (sharedBundle && onSharedBundleChange) {
      onSharedBundleChange(bundle);
      return;
    }
    if (Array.isArray(bundle.disciplines)) setLocalDisciplines(bundle.disciplines);
    if (Array.isArray(bundle.plans)) setLocalPlans(bundle.plans);
    if (bundle.activePlanId !== undefined) setLocalActivePlanId(bundle.activePlanId ?? null);
    if (Array.isArray(bundle.activities)) setLocalActivities(bundle.activities);
  };

  const handleImportBankDisciplines = async (): Promise<number> => {
    let rows: { Materia?: unknown; Disciplina?: unknown }[] = [];

    if (isSupabaseConfigured) {
      const { data, error } = await fetchAllSupabaseRows<{ Materia?: unknown; Disciplina?: unknown }>((from, to) =>
        supabasePublic
          .from('questoes')
          .select('Materia')
          .order('id', { ascending: true })
          .range(from, to)
      );
      if (!error && data.length > 0) {
        rows = data;
      } else if (error && !isSupabaseFetchError(error)) {
        throw new Error(error.message || 'Erro ao buscar matérias do banco.');
      }
    }

    if (rows.length === 0) {
      const res = await fetch('/api/questoes', { cache: 'no-store' });
      if (!res.ok) throw new Error('Erro ao buscar matérias locais.');
      const payload = (await res.json()) as { questions?: { Materia?: unknown; Disciplina?: unknown }[] };
      rows = Array.isArray(payload.questions) ? payload.questions : [];
    }

    const uniqueNames: string[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const raw =
        typeof row?.Materia === 'string'
          ? row.Materia.trim()
          : typeof row?.Disciplina === 'string'
          ? row.Disciplina.trim()
          : '';
      if (!raw || raw.length < 2) continue;
      const norm = raw.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        uniqueNames.push(raw);
      }
    }
    uniqueNames.sort((a, b) => a.localeCompare(b, 'pt-BR'));

    const workingDisciplines = [...disciplines];
    let count = 0;
    for (let i = 0; i < uniqueNames.length; i++) {
      const name = uniqueNames[i];
      const existing = workingDisciplines.find(
        (d) => !d.archived && d.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (existing) continue;
      const nextColor = getNextAvailableDisciplineColor(workingDisciplines);
      const bundle = await apiCreateDiscipline(userId, {
        name,
        color: nextColor,
        planId: null,
      });
      applyBundle(bundle);
      if (Array.isArray(bundle.disciplines)) {
        workingDisciplines.splice(0, workingDisciplines.length, ...bundle.disciplines);
      } else {
        workingDisciplines.push({
          id: `temp_${i}`,
          name,
          color: nextColor,
          createdAt: '',
          updatedAt: '',
        });
      }
      count += 1;
    }
    return count;
  };

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const todayKey = useMemo(() => formatLocalDateKey(new Date(nowMs)), [nowMs]);

  const activeSessionQuestionStats = useMemo(() => {
    const logs = sharedBundle?.questionLogs;
    if (!activeTimer || !logs) {
      return { total: 0, correct: 0 };
    }
    const matching = logs.filter(
      (q) => q.timerSessionId === activeTimer.sessionId
    );
    return {
      total: matching.length,
      correct: matching.filter((q) => q.isCorrect).length,
    };
  }, [activeTimer, sharedBundle]);

  const handleSaveActivityAndReturn = async (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => {
    const bundle = await apiCreateActivityRecord(userId, activity);
    applyBundle(bundle);
    return bundle.activity;
  };

  const handleUpdateActivityById = async (
    activityId: string,
    patch: Partial<StudyActivityRecord>
  ) => {
    applyBundle(await apiUpdateActivityRecord(userId, activityId, patch));
  };

  const handleStartTimerForActivity = (act: StudyActivityRecord) => {
    if (act.actualDate) return;
    const plannedMins = Math.round((act.durationSeconds || 0) / 60);
    const useCountdown = plannedMins >= 5;
    const topicItems = getActivityTopics(act).map((t) => t.name);
    onStartIntelligentTimer({
      activityId: act.id,
      disciplineId: act.disciplineId,
      planId: act.planId ?? null,
      blockType: act.blockType,
      discipline: act.disciplineName,
      subjectTitle: act.subject,
      topicItems,
      actionType: blockTypeToActionType(act.blockType),
      mode: useCountdown ? 'countdown' : 'stopwatch',
      targetMinutes: useCountdown ? plannedMins : 50,
      pomodoroFocusMinutes: 25,
      pomodoroShortBreakMinutes: 5,
      pomodoroLongBreakMinutes: 15,
      pomodoroCyclesBeforeLongBreak: 4,
      soundEnabled: true,
      autoStartBreaks: true,
    });
    setSubTab('timer');
  };

  return (
    <div className="w-full max-w-none mx-auto pb-6 font-sans">
      <div className="rounded-2xl border border-white/[0.06] overflow-hidden bg-[#191919]">
        <main className="w-full min-w-0 space-y-4 p-3 sm:p-5 lg:p-6 bg-[#191919]">
          {activeLoadError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="font-medium text-rose-300">
                  Erro ao conectar às tabelas de estudo no Supabase
                </p>
                <p className="text-rose-200/90 break-words">{activeLoadError}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalLoadError(null);
                  onClearLoadError?.();
                }}
                className="text-rose-300/70 hover:text-white shrink-0 text-xs px-1.5"
                aria-label="Fechar aviso de erro"
              >
                ✕
              </button>
            </div>
          )}
          {/* ── SUB-ABA: BANCADA UNIFICADA (3D + DISCIPLINAS) ── */}
          {subTab === 'bench' && (
            <StudyBenchWorkspace
              disciplines={disciplines}
              activities={activities}
              questionLogs={questionLogs}
              onCreateDiscipline={async (input) => {
                const bundle = await apiCreateDiscipline(userId, input);
                applyBundle(bundle);
                return bundle.discipline;
              }}
              onUpdateDiscipline={async (id, patch) => {
                applyBundle(await apiUpdateDiscipline(userId, id, patch));
              }}
              onRenameTopic={async (opts) => {
                applyBundle(await apiRenameDisciplineTopic(userId, opts));
              }}
              onDeleteTopic={async (opts) => {
                applyBundle(await apiDeleteDisciplineTopic(userId, opts));
              }}
              onMoveTopic={async (opts) => {
                applyBundle(await apiMoveDisciplineTopic(userId, opts));
              }}
              onDeleteDiscipline={async (id) => {
                applyBundle(await apiDeleteDiscipline(userId, id));
              }}
              onImportBankDisciplines={handleImportBankDisciplines}
              onOpenDisciplineActivities={(opts) => {
                setPreselectedExecution(opts);
                setSubTab('execute');
              }}
            />
          )}

          {/* ── SUB-ABA: TRILHA DO PLANO DE ESTUDOS ── */}
          {subTab === 'trail' && (
            <StudyPlanTrailView
              plans={plans}
              activePlanId={activePlanId}
              disciplines={disciplines}
              activities={activities}
              onSelectPlan={async (planId) => {
                applyBundle(await apiSetActiveStudyPlan(userId, planId));
              }}
              onCreatePlan={async (plan) => {
                const bundle = await apiCreateStudyPlan(userId, plan);
                applyBundle(bundle);
                return bundle.plan;
              }}
              onUpdatePlan={async (planId, patch) => {
                applyBundle(await apiUpdateStudyPlan(userId, planId, patch));
              }}
              onDeletePlan={async (planId) => {
                applyBundle(await apiDeleteStudyPlan(userId, planId));
              }}
              onUpdateDiscipline={async (id, patch) => {
                applyBundle(await apiUpdateDiscipline(userId, id, patch));
              }}
              onRenameTopic={async (opts) => {
                applyBundle(await apiRenameDisciplineTopic(userId, opts));
              }}
              onOpenActivities={(opts) => {
                setPreselectedExecution(opts);
                setSubTab('execute');
              }}
              onGoToBench={() => setSubTab('bench')}
            />
          )}

          {/* ── SUB-ABA: ATIVIDADES & HISTÓRICO ── */}
          {subTab === 'execute' && (
            <StudyExecutionAndHistoryView
              disciplines={disciplines}
              plans={plans}
              activePlanId={activePlanId}
              activities={activities}
              preselectedExecution={preselectedExecution}
              onClearPreselection={() => setPreselectedExecution(null)}
              onSaveActivity={handleSaveActivityAndReturn}
              onUpdateActivity={handleUpdateActivityById}
              onDeleteActivity={async (activityId) => {
                applyBundle(await apiDeleteActivityRecord(userId, activityId));
              }}
              onUpdateDiscipline={async (id, patch) => {
                applyBundle(await apiUpdateDiscipline(userId, id, patch));
              }}
              onCreateDiscipline={async (input) => {
                const bundle = await apiCreateDiscipline(userId, input);
                applyBundle(bundle);
                return bundle.discipline;
              }}
              activeTimerActivityId={activeTimer?.activityId ?? null}
              onStartTimerForActivity={handleStartTimerForActivity}
              onGoToPlans={() => setSubTab('bench')}
            />
          )}

          {/* ── SUB-ABA: CRONÔMETRO INTELIGENTE ── */}
          {subTab === 'timer' && (
            <StudyIntelligentTimer
              entries={entries}
              cycleConfig={cycleConfig}
              disciplines={disciplines}
              plans={plans}
              activePlanId={activePlanId}
              activities={activities}
              activeTimer={activeTimer}
              pendingCompletion={pendingCompletion}
              sessionQuestionsDone={activeSessionQuestionStats.total}
              sessionQuestionsCorrect={activeSessionQuestionStats.correct}
              onStartTimer={onStartIntelligentTimer}
              onLinkActiveTimer={onLinkActiveTimer}
              onSwitchTimerTopic={onSwitchTimerTopic}
              onAddTimerTopic={onAddTimerTopic}
              onRemoveTimerTopic={onRemoveTimerTopic}
              onPauseTimer={onPauseTimer}
              onResumeTimer={onResumeTimer}
              onAdvancePomodoroPhase={onAdvancePomodoroPhase}
              onResetCurrentPhase={onResetCurrentPhase}
              onRequestCompleteTimer={onRequestCompleteTimer}
              onCancelTimer={onCancelTimer}
              onToggleSound={onToggleTimerSound}
              onUpdateTimerSettings={onUpdateTimerSettings}
              timerSyncError={timerSyncError}
              onClearTimerSyncError={onClearTimerSyncError}
              onLinkPendingToExistingEntry={onLinkPendingToExistingEntry}
              onCreateEntryFromPendingSession={onCreateEntryFromPendingSession}
              onSaveActivity={handleSaveActivityAndReturn}
              onUpdateActivity={handleUpdateActivityById}
              onDismissPendingCompletion={onDismissPendingCompletion}
            />
          )}

          {/* Diálogo global de conclusão & vínculo caso finalize o timer fora da sub-aba Cronômetro */}
          {pendingCompletion && subTab !== 'timer' && (
            <PendingCompletionDialog
              key={pendingCompletion.session.id}
              pendingCompletion={pendingCompletion}
              entries={entries}
              activities={activities}
              disciplines={disciplines}
              plans={plans}
              activePlanId={activePlanId}
              todayKey={todayKey}
              onLinkPendingToExistingEntry={onLinkPendingToExistingEntry}
              onCreateEntryFromPendingSession={onCreateEntryFromPendingSession}
              onSaveActivity={handleSaveActivityAndReturn}
              onUpdateActivity={handleUpdateActivityById}
              onDismiss={onDismissPendingCompletion}
            />
          )}
        </main>
      </div>
    </div>
  );
}
