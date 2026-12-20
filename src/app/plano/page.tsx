'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Compass, Loader2 } from 'lucide-react';
import {
  DEFAULT_STUDY_CYCLE_CONFIG,
  type ActiveTimerState,
  type CompletedPendingSession,
  type StudyActivityRecord,
  type StudyCycleConfig,
  type StudyDiscipline,
  type StudyPlan,
  type StudyPlanEntry,
  type StudyTimeSession,
} from '@/types/studyPlanner';
import {
  apiAdvanceCycleIndex,
  apiCreateActivityRecord,
  apiCreateDiscipline,
  apiCreateStudyEntry,
  apiCreateStudyPlan,
  apiDeleteActivityRecord,
  apiDeleteStudyPlan,
  apiLogStudySession,
  apiSetActiveStudyPlan,
  apiUpdateActivityRecord,
  apiUpdateDiscipline,
  apiUpdateStudyPlan,
  fetchStudyPlannerBundle,
  readActivePlanIdCache,
  readActiveTimerState,
  readActivitiesCache,
  readDisciplinesCache,
  readPendingCompletedSession,
  readPlansCache,
  saveActiveTimerState,
  savePendingCompletedSession,
  type CreateStudyEntryInput,
} from '@/services/studyPlannerClient';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import StudyPlansMasterApp from '@/components/planner/StudyPlansMasterApp';
import {
  PendingCompletionDialog,
  type StartIntelligentTimerOptions,
} from '@/components/banco/StudyIntelligentTimer';
import { computeLiveTimerMetrics } from '@/types/studyPlanner';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function StandalonePlanoPage() {
  const [userId, setUserId] = useState<string>('guest');
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<StudyPlanEntry[]>([]);
  const [, setCycleConfig] = useState<StudyCycleConfig>(DEFAULT_STUDY_CYCLE_CONFIG);
  const [disciplines, setDisciplines] = useState<StudyDiscipline[]>(() =>
    readDisciplinesCache('guest')
  );
  const [plans, setPlans] = useState<StudyPlan[]>(() => readPlansCache('guest'));
  const [activePlanId, setActivePlanId] = useState<string | null>(() =>
    readActivePlanIdCache('guest')
  );
  const [activities, setActivities] = useState<StudyActivityRecord[]>(() =>
    readActivitiesCache('guest')
  );
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState | null>(() =>
    readActiveTimerState('guest')
  );
  const [pendingCompletion, setPendingCompletion] = useState<CompletedPendingSession | null>(
    () => readPendingCompletedSession('guest')
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = useMemo(() => formatLocalDateKey(new Date(nowMs)), [nowMs]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      let uid = 'guest';
      if (isSupabaseConfigured) {
        try {
          const { data } = await supabase.auth.getUser();
          if (data?.user?.id) uid = data.user.id;
        } catch {
          // ignore auth lookup failures
        }
      }
      if (!active) return;
      setUserId(uid);
      setActiveTimer(readActiveTimerState(uid));
      setPendingCompletion(readPendingCompletedSession(uid));

      try {
        const bundle = await fetchStudyPlannerBundle(uid);
        if (!active) return;
        setEntries(bundle.entries);
        setCycleConfig(bundle.cycleConfig);
        if (Array.isArray(bundle.disciplines)) setDisciplines(bundle.disciplines);
        if (Array.isArray(bundle.plans)) setPlans(bundle.plans);
        if (bundle.activePlanId !== undefined) setActivePlanId(bundle.activePlanId ?? null);
        if (Array.isArray(bundle.activities)) setActivities(bundle.activities);
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const applyBundle = useCallback(
    (bundle: {
      entries?: StudyPlanEntry[];
      cycleConfig?: StudyCycleConfig;
      disciplines?: StudyDiscipline[];
      plans?: StudyPlan[];
      activePlanId?: string | null;
      activities?: StudyActivityRecord[];
    }) => {
      if (Array.isArray(bundle.entries)) setEntries(bundle.entries);
      if (bundle.cycleConfig) setCycleConfig(bundle.cycleConfig);
      if (Array.isArray(bundle.disciplines)) setDisciplines(bundle.disciplines);
      if (Array.isArray(bundle.plans)) setPlans(bundle.plans);
      if (bundle.activePlanId !== undefined) setActivePlanId(bundle.activePlanId ?? null);
      if (Array.isArray(bundle.activities)) setActivities(bundle.activities);
    },
    []
  );

  // Tick automático de fases Pomodoro
  useEffect(() => {
    if (!activeTimer || activeTimer.isPaused || activeTimer.mode !== 'pomodoro') return;
    const interval = window.setInterval(() => {
      const metrics = computeLiveTimerMetrics(activeTimer, Date.now());
      if (!metrics.isPhaseFinished) return;
      const nowIso = new Date().toISOString();
      const wasFocus = activeTimer.pomodoroPhase === 'focus';
      const nextCycles = wasFocus
        ? (activeTimer.pomodoroCyclesCompleted || 0) + 1
        : activeTimer.pomodoroCyclesCompleted || 0;
      const everyN = Math.max(1, activeTimer.pomodoroCyclesBeforeLongBreak || 4);
      const nextPhase = wasFocus
        ? nextCycles % everyN === 0
          ? 'long_break'
          : 'short_break'
        : 'focus';
      const shouldAuto = activeTimer.autoStartBreaks;
      const next: ActiveTimerState = {
        ...activeTimer,
        pomodoroPhase: nextPhase,
        pomodoroPhaseStartedAt: nowIso,
        pomodoroPhaseAccumulatedPauseSeconds: 0,
        pomodoroCyclesCompleted: nextCycles,
        isPaused: !shouldAuto,
        currentPauseStartedAt: shouldAuto ? null : nowIso,
        currentPauseReason: shouldAuto ? undefined : 'Mudança de fase Pomodoro',
        pauses: shouldAuto
          ? activeTimer.pauses
          : [
              ...activeTimer.pauses,
              { pausedAt: nowIso, resumedAt: null, reason: 'Fim da fase', kind: 'pomodoro_break' },
            ],
      };
      setActiveTimer(next);
      saveActiveTimerState(userId, next);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeTimer, userId]);

  const handleStartTimer = useCallback(
    (opts: StartIntelligentTimerOptions) => {
      const nowIso = new Date().toISOString();
      const timer: ActiveTimerState = {
        entryId: opts.entryId ?? null,
        activityId: opts.activityId ?? null,
        disciplineId: opts.disciplineId ?? null,
        planId: opts.planId ?? null,
        topicId: opts.topicId ?? null,
        blockType: opts.blockType,
        cycleItemId: opts.cycleItemId ?? null,
        discipline: opts.discipline,
        subjectTitle: opts.subjectTitle,
        sessionId: `sess_${Date.now().toString(36)}`,
        actionType: opts.actionType,
        mode: opts.mode,
        startedAt: nowIso,
        isPaused: false,
        currentPauseStartedAt: null,
        pauses: [],
        accumulatedPauseSeconds: 0,
        targetSeconds: Math.max(60, Math.round((opts.targetMinutes || 50) * 60)),
        pomodoroFocusMinutes: Math.max(5, Math.round(opts.pomodoroFocusMinutes || 25)),
        pomodoroShortBreakMinutes: Math.max(1, Math.round(opts.pomodoroShortBreakMinutes || 5)),
        pomodoroLongBreakMinutes: Math.max(5, Math.round(opts.pomodoroLongBreakMinutes || 15)),
        pomodoroCyclesBeforeLongBreak: Math.max(
          1,
          Math.round(opts.pomodoroCyclesBeforeLongBreak || 4)
        ),
        pomodoroPhase: 'focus',
        pomodoroPhaseStartedAt: nowIso,
        pomodoroPhaseAccumulatedPauseSeconds: 0,
        pomodoroCyclesCompleted: 0,
        soundEnabled: opts.soundEnabled,
        autoStartBreaks: opts.autoStartBreaks,
      };
      setActiveTimer(timer);
      saveActiveTimerState(userId, timer);
    },
    [userId]
  );

  const handlePauseTimer = useCallback(
    (reason?: string) => {
      setActiveTimer((prev) => {
        if (!prev || prev.isPaused) return prev;
        const nowIso = new Date().toISOString();
        const finalReason = (reason ?? '').trim() || 'Pausa manual';
        const next: ActiveTimerState = {
          ...prev,
          isPaused: true,
          currentPauseStartedAt: nowIso,
          currentPauseReason: finalReason,
          currentPauseKind: 'manual',
          pauses: [
            ...prev.pauses,
            { pausedAt: nowIso, resumedAt: null, reason: finalReason, kind: 'manual' },
          ],
        };
        saveActiveTimerState(userId, next);
        return next;
      });
    },
    [userId]
  );

  const handleResumeTimer = useCallback(() => {
    setActiveTimer((prev) => {
      if (!prev || !prev.isPaused) return prev;
      const nowIso = new Date().toISOString();
      const delta = prev.currentPauseStartedAt
        ? Math.max(0, Math.floor((Date.now() - Date.parse(prev.currentPauseStartedAt)) / 1000))
        : 0;
      const next: ActiveTimerState = {
        ...prev,
        isPaused: false,
        currentPauseStartedAt: null,
        currentPauseReason: undefined,
        currentPauseKind: undefined,
        accumulatedPauseSeconds: (prev.accumulatedPauseSeconds || 0) + delta,
        pomodoroPhaseAccumulatedPauseSeconds:
          (prev.pomodoroPhaseAccumulatedPauseSeconds || 0) + delta,
        pauses: prev.pauses.map((p, idx) =>
          idx === prev.pauses.length - 1 && !p.resumedAt ? { ...p, resumedAt: nowIso } : p
        ),
      };
      saveActiveTimerState(userId, next);
      return next;
    });
  }, [userId]);

  const handleRequestCompleteTimer = useCallback(() => {
    if (!activeTimer) return;
    const nowIso = new Date().toISOString();
    const now = Date.now();
    let extraPause = 0;
    const finalPauses = activeTimer.pauses.map((p, idx) => {
      if (idx === activeTimer.pauses.length - 1 && !p.resumedAt) {
        const ps = Date.parse(p.pausedAt);
        if (!Number.isNaN(ps)) extraPause = Math.max(0, Math.floor((now - ps) / 1000));
        return { ...p, resumedAt: nowIso };
      }
      return p;
    });
    const pausedSec = (activeTimer.accumulatedPauseSeconds || 0) + extraPause;
    const startMs = Date.parse(activeTimer.startedAt);
    const totalElapsed = Math.max(
      1,
      Math.floor((now - (Number.isNaN(startMs) ? now : startMs)) / 1000)
    );
    const activeSeconds = Math.max(1, totalElapsed - pausedSec);

    const pending: CompletedPendingSession = {
      session: {
        id: activeTimer.sessionId,
        actionType: activeTimer.actionType,
        startedAt: activeTimer.startedAt,
        endedAt: nowIso,
        activeSeconds,
        pausedSeconds: pausedSec,
        pauseCount: finalPauses.length,
        pauses: finalPauses,
        timerMode: activeTimer.mode,
        targetMinutes: Math.max(1, Math.round((activeTimer.targetSeconds || 0) / 60)),
        pomodoroFocusMinutes:
          activeTimer.mode === 'pomodoro' ? activeTimer.pomodoroFocusMinutes : undefined,
        pomodoroBreakMinutes:
          activeTimer.mode === 'pomodoro' ? activeTimer.pomodoroShortBreakMinutes : undefined,
        pomodoroCyclesCompleted:
          activeTimer.mode === 'pomodoro' ? activeTimer.pomodoroCyclesCompleted : undefined,
        discipline: activeTimer.discipline,
        subjectHint: activeTimer.subjectTitle,
      },
      suggestedEntryId: activeTimer.entryId ?? null,
      activityId: activeTimer.activityId ?? null,
      disciplineId: activeTimer.disciplineId ?? null,
      planId: activeTimer.planId ?? null,
      topicId: activeTimer.topicId ?? null,
      blockType: activeTimer.blockType,
      cycleItemId: activeTimer.cycleItemId ?? null,
      discipline: activeTimer.discipline,
      subjectTitle: activeTimer.subjectTitle,
    };

    setActiveTimer(null);
    saveActiveTimerState(userId, null);
    setPendingCompletion(pending);
    savePendingCompletedSession(userId, pending);
  }, [activeTimer, userId]);

  const handleCancelTimer = useCallback(() => {
    setActiveTimer(null);
    saveActiveTimerState(userId, null);
  }, [userId]);

  const handleSaveActivity = useCallback(
    async (
      activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>,
      options?: { markTopicCompleted?: boolean }
    ) => {
      const bundle = await apiCreateActivityRecord(userId, activity, options);
      applyBundle(bundle);
      return bundle.activity;
    },
    [applyBundle, userId]
  );

  const handleUpdateActivity = useCallback(
    async (activityId: string, patch: Partial<StudyActivityRecord>) => {
      const bundle = await apiUpdateActivityRecord(userId, activityId, patch);
      applyBundle(bundle);
    },
    [applyBundle, userId]
  );

  const handleLinkPendingToExistingEntry = useCallback(
    async (entryId: string, enrichedSession: StudyTimeSession, advanceCycle: boolean) => {
      const updated = await apiLogStudySession(userId, entryId, enrichedSession);
      setEntries(updated);
      if (advanceCycle) {
        setCycleConfig(await apiAdvanceCycleIndex(userId));
      }
      setPendingCompletion(null);
      savePendingCompletedSession(userId, null);
    },
    [userId]
  );

  const handleCreateEntryFromPendingSession = useCallback(
    async (input: CreateStudyEntryInput, advanceCycle: boolean) => {
      const updated = await apiCreateStudyEntry(userId, input);
      setEntries(updated);
      if (advanceCycle) {
        setCycleConfig(await apiAdvanceCycleIndex(userId));
      }
      setPendingCompletion(null);
      savePendingCompletedSession(userId, null);
    },
    [userId]
  );

  return (
    <div className="min-h-screen bg-[#0d0f14] text-[#edf0f5] flex flex-col">
      <header className="sticky top-0 z-40 h-13 border-b border-[#232733] bg-[#12141b]/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#202636] border border-[#2c3448] flex items-center justify-center shrink-0">
            <Compass size={14} className="text-[#7ca5de]" />
          </span>
          <div className="min-w-0">
            <h1 className="text-sm font-medium text-[#edf0f5] truncate">
              Plano de Estudos
            </h1>
            <p className="text-[11px] text-[#7c8596] truncate hidden sm:block">
              Planos, disciplinas, tópicos personalizados, metas semanais e atividades
            </p>
          </div>
        </div>

        <Link
          href="/banco"
          className="px-3 py-1.5 rounded-lg border border-[#282d3b] bg-[#161922] hover:bg-[#1e2330] text-xs text-[#b7c0d1] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <ArrowLeft size={12} />
          <BookOpen size={12} className="text-[#7ca5de]" />
          <span>Banco & Simulados</span>
        </Link>
      </header>

      <main className="flex-1 w-full max-w-[1460px] mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {loading && plans.length === 0 && activities.length === 0 ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3">
            <Loader2 size={22} className="animate-spin text-[#7ca5de]" />
            <span className="text-xs text-[#8d96a7]">
              Carregando planos de estudo...
            </span>
          </div>
        ) : (
          <StudyPlansMasterApp
            plans={plans}
            activePlanId={activePlanId}
            disciplines={disciplines}
            activities={activities}
            todayKey={todayKey}
            activeTimer={activeTimer}
            onSelectActivePlan={async (planId) => {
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
            onCreateDiscipline={async (input) => {
              const bundle = await apiCreateDiscipline(userId, input);
              applyBundle(bundle);
              return bundle.discipline;
            }}
            onUpdateDiscipline={async (id, patch) => {
              applyBundle(await apiUpdateDiscipline(userId, id, patch));
            }}
            onSaveActivity={handleSaveActivity}
            onDeleteActivity={async (activityId) => {
              applyBundle(await apiDeleteActivityRecord(userId, activityId));
            }}
            onStartTimer={handleStartTimer}
            onPauseTimer={handlePauseTimer}
            onResumeTimer={handleResumeTimer}
            onRequestCompleteTimer={handleRequestCompleteTimer}
            onCancelTimer={handleCancelTimer}
          />
        )}

        {pendingCompletion && (
          <PendingCompletionDialog
            key={pendingCompletion.session.id}
            pendingCompletion={pendingCompletion}
            entries={entries}
            activities={activities}
            disciplines={disciplines}
            plans={plans}
            activePlanId={activePlanId}
            todayKey={todayKey}
            onLinkPendingToExistingEntry={handleLinkPendingToExistingEntry}
            onCreateEntryFromPendingSession={handleCreateEntryFromPendingSession}
            onSaveActivity={handleSaveActivity}
            onUpdateActivity={handleUpdateActivity}
            onDismiss={() => {
              setPendingCompletion(null);
              savePendingCompletedSession(userId, null);
            }}
          />
        )}
      </main>
    </div>
  );
}
