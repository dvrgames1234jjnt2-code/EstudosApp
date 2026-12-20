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
  hasLegacyMigrationChanges,
  type CreateStudyEntryInput,
  type LegacyMigrationSummary,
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
  legacyBackupSummary?: LegacyMigrationSummary | null;
  legacyBackupError?: string | null;
  migratedNotice?: LegacyMigrationSummary | null;
  onMigrateLegacyData?: () => Promise<void>;
  onDismissLegacyBackupError?: () => void;
  onDismissMigrationNotice?: () => void;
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
  legacyBackupSummary,
  legacyBackupError,
  migratedNotice,
  onMigrateLegacyData,
  onDismissLegacyBackupError,
  onDismissMigrationNotice,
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
  const [migratingLegacy, setMigratingLegacy] = useState(false);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const activeLoadError = loadError ?? localLoadError;

  const formatMigrationSummary = (summary: LegacyMigrationSummary): string => {
    const parts: string[] = [];
    if (summary.addedDisciplines > 0) {
      parts.push(
        `${summary.addedDisciplines} ${summary.addedDisciplines === 1 ? 'disciplina' : 'disciplinas'}`
      );
    }
    if (summary.addedTopics > 0) {
      parts.push(`${summary.addedTopics} ${summary.addedTopics === 1 ? 'tópico' : 'tópicos'}`);
    }
    if (summary.addedSubtopics > 0) {
      parts.push(
        `${summary.addedSubtopics} ${summary.addedSubtopics === 1 ? 'subtópico' : 'subtópicos'}`
      );
    }
    if (summary.addedPlans > 0) {
      parts.push(`${summary.addedPlans} ${summary.addedPlans === 1 ? 'plano' : 'planos'}`);
    }
    if (summary.addedActivities > 0) {
      parts.push(
        `${summary.addedActivities} ${summary.addedActivities === 1 ? 'atividade' : 'atividades'}`
      );
    }
    if (summary.addedQuestionSessions > 0) {
      parts.push(
        `${summary.addedQuestionSessions} ${
          summary.addedQuestionSessions === 1 ? 'sessão de questões' : 'sessões de questões'
        }`
      );
    }
    if (summary.addedQuestionLogs > 0) {
      parts.push(
        `${summary.addedQuestionLogs} ${
          summary.addedQuestionLogs === 1 ? 'questão registrada' : 'questões registradas'
        }`
      );
    }
    if (summary.addedEntries > 0) {
      parts.push(`${summary.addedEntries} ${summary.addedEntries === 1 ? 'registro' : 'registros'}`);
    }
    if ((summary.addedWeakPoints ?? 0) > 0) {
      const wp = summary.addedWeakPoints ?? 0;
      parts.push(`${wp} ${wp === 1 ? 'ponto fraco' : 'pontos fracos'}`);
    }
    if (summary.cycleConfigRestored) {
      parts.push('ciclo/agenda de estudos');
    }
    if (summary.activePlanRestored) {
      parts.push('plano ativo');
    }
    return parts.join(', ');
  };

  const handleRunLegacyMigration = async () => {
    if (!onMigrateLegacyData || migratingLegacy) return;
    setMigratingLegacy(true);
    setMigrationError(null);
    try {
      await onMigrateLegacyData();
    } catch (err) {
      setMigrationError(
        err instanceof Error
          ? err.message
          : 'Não foi possível transferir os dados antigos agora.'
      );
    } finally {
      setMigratingLegacy(false);
    }
  };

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
          {hasLegacyMigrationChanges(migratedNotice) && migratedNotice && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100 flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="font-medium text-emerald-300">
                  Dados antigos transferidos para as novas tabelas
                </p>
                <p className="text-emerald-100/90 break-words">
                  Recuperamos {formatMigrationSummary(migratedNotice)} sem apagar seu backup de
                  segurança.
                </p>
              </div>
              {onDismissMigrationNotice && (
                <button
                  type="button"
                  onClick={onDismissMigrationNotice}
                  className="text-emerald-300/70 hover:text-white shrink-0 text-xs px-1.5"
                  aria-label="Fechar aviso de transferência"
                >
                  ✕
                </button>
              )}
            </div>
          )}
          {hasLegacyMigrationChanges(legacyBackupSummary) &&
            legacyBackupSummary &&
            onMigrateLegacyData && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-medium text-amber-300">
                    Encontramos dados antigos ainda não transferidos
                  </p>
                  <p className="text-amber-100/90 break-words">
                    Disponíveis no backup: {formatMigrationSummary(legacyBackupSummary)}. A
                    transferência apenas adiciona o que falta, sem sobrescrever nada atual.
                  </p>
                  {migrationError && (
                    <p className="text-rose-300 pt-1 break-words">{migrationError}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleRunLegacyMigration}
                  disabled={migratingLegacy}
                  className="shrink-0 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-medium px-3 py-1.5 transition disabled:opacity-50"
                >
                  {migratingLegacy ? 'Transferindo...' : 'Transferir dados antigos'}
                </button>
              </div>
            )}
          {!hasLegacyMigrationChanges(legacyBackupSummary) && legacyBackupError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="font-medium text-amber-300">
                  Não foi possível verificar ou transferir o backup antigo automaticamente
                </p>
                <p className="text-amber-100/90 break-words">{legacyBackupError}</p>
                {migrationError && (
                  <p className="text-rose-300 pt-1 break-words">{migrationError}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onMigrateLegacyData && (
                  <button
                    type="button"
                    onClick={handleRunLegacyMigration}
                    disabled={migratingLegacy}
                    className="rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-medium px-3 py-1.5 transition disabled:opacity-50"
                  >
                    {migratingLegacy ? 'Tentando...' : 'Tentar novamente'}
                  </button>
                )}
                {onDismissLegacyBackupError && (
                  <button
                    type="button"
                    onClick={onDismissLegacyBackupError}
                    className="text-amber-300/70 hover:text-white shrink-0 text-xs px-1.5"
                    aria-label="Fechar aviso de backup"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          )}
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
