'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Pause, Play, Square } from 'lucide-react';
import {
  blockTypeToActionType,
  computeLiveTimerMetrics,
  formatClockHms,
  type ActiveTimerState,
  type CompletedPendingSession,
  type StudyActivityRecord,
  type StudyCycleConfig,
  type StudyDiscipline,
  type StudyPlan,
  type StudyPlanEntry,
  type StudyPlanStatus,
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
import { isSupabaseConfigured, isSupabaseFetchError, supabasePublic } from '@/lib/supabase';
import StudyIntelligentTimer, {
  PendingCompletionDialog,
  type ActiveTimerLinkUpdate,
  type StartIntelligentTimerOptions,
} from './StudyIntelligentTimer';
import StudyPlansAndDisciplinesView from './StudyPlansAndDisciplinesView';
import StudyExecutionAndHistoryView from './StudyExecutionAndHistoryView';
import StudyBenchWorkspace from './StudyBenchWorkspace';

export type PlannerSubTab = 'bench' | 'disciplines' | 'execute' | 'timer';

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
}: StudyPlannerTabProps) {
  const [internalSubTab, setInternalSubTab] = useState<PlannerSubTab>('bench');
  const subTab = activeSubTab ?? internalSubTab;
  const setSubTab = (next: PlannerSubTab) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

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

  const handleImportBankDisciplines = async (): Promise<number> => {
    let rows: { Materia?: unknown; Disciplina?: unknown }[] = [];

    if (isSupabaseConfigured) {
      const { data, error } = await supabasePublic.from('questoes').select('Materia');
      if (!error && Array.isArray(data) && data.length > 0) {
        rows = data as { Materia?: unknown }[];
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

    const palette = ['sky', 'emerald', 'amber', 'violet', 'rose', 'indigo', 'teal', 'orange'];
    let count = 0;
    for (let i = 0; i < uniqueNames.length; i++) {
      const name = uniqueNames[i];
      const existing = disciplines.find(
        (d) => !d.archived && d.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (existing) continue;
      const bundle = await apiCreateDiscipline(userId, {
        name,
        color: palette[i % palette.length],
        planId: null,
      });
      applyBundle(bundle);
      count += 1;
    }
    return count;
  };

  useEffect(() => {
    const intervalMs = activeTimer ? 1000 : 30000;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeTimer]);

  const todayKey = useMemo(() => formatLocalDateKey(new Date(nowMs)), [nowMs]);

  const liveTimerStats = useMemo(
    () => (activeTimer ? computeLiveTimerMetrics(activeTimer, nowMs) : null),
    [activeTimer, nowMs]
  );

  const activeLinkedActivity = useMemo(
    () =>
      activeTimer?.activityId
        ? activities.find((a) => a.id === activeTimer.activityId) ?? null
        : null,
    [activeTimer, activities]
  );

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
    const plannedMins = Math.round((act.durationSeconds || 0) / 60);
    const useCountdown = !act.actualDate && plannedMins >= 5;
    onStartIntelligentTimer({
      activityId: act.id,
      disciplineId: act.disciplineId,
      planId: act.planId ?? null,
      blockType: act.blockType,
      discipline: act.disciplineName,
      subjectTitle: act.subject,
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
    <div className="w-full max-w-none mx-auto pb-6">
      <div className="rounded-2xl bg-[#070b14] border border-white/[0.07] overflow-hidden shadow-2xl">
        <main className="w-full min-w-0 p-3 sm:p-5 space-y-4 bg-gradient-to-b from-[#0a1120] via-[#070b14] to-[#060911]">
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
                    {activeLinkedActivity?.subject ||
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

          {/* ── SUB-ABA: BANCADA 3D ── */}
          {subTab === 'bench' && (
            <StudyBenchWorkspace
              disciplines={disciplines}
              plans={plans}
              activePlanId={activePlanId}
              activities={activities}
              onCreateDiscipline={async (input) => {
                const bundle = await apiCreateDiscipline(userId, input);
                applyBundle(bundle);
                return bundle.discipline;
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
              onSaveActivity={handleSaveActivityAndReturn}
              onUpdateActivity={handleUpdateActivityById}
              onDeleteActivity={async (activityId) => {
                applyBundle(await apiDeleteActivityRecord(userId, activityId));
              }}
              activeTimerActivityId={activeTimer?.activityId ?? null}
              onStartTimerForActivity={handleStartTimerForActivity}
              onImportBankDisciplines={handleImportBankDisciplines}
              onOpenFullPlanner={() => setSubTab('execute')}
            />
          )}

          {/* ── SUB-ABA: DISCIPLINAS ── */}
          {subTab === 'disciplines' && (
            <StudyPlansAndDisciplinesView
              disciplines={disciplines}
              plans={plans}
              activePlanId={activePlanId}
              activities={activities}
              onCreateDiscipline={async (input) => {
                const bundle = await apiCreateDiscipline(userId, input);
                applyBundle(bundle);
                return bundle.discipline;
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
              activeTimerActivityId={activeTimer?.activityId ?? null}
              onStartTimerForActivity={handleStartTimerForActivity}
              onGoToPlans={() => setSubTab('disciplines')}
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
              onStartTimer={onStartIntelligentTimer}
              onLinkActiveTimer={onLinkActiveTimer}
              onPauseTimer={onPauseTimer}
              onResumeTimer={onResumeTimer}
              onAdvancePomodoroPhase={onAdvancePomodoroPhase}
              onResetCurrentPhase={onResetCurrentPhase}
              onRequestCompleteTimer={onRequestCompleteTimer}
              onCancelTimer={onCancelTimer}
              onToggleSound={onToggleTimerSound}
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
