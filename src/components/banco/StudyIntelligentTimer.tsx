'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart2,
  Bell,
  BellOff,
  Check,
  Clock,
  Compass,
  Layers,
  Link2,
  Maximize2,
  Minimize2,
  MoreVertical,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  SlidersHorizontal,
  Square,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import StudyTimerVisualStage, {
  TIMER_ACCENT_THEMES,
  type TimerAccentTheme,
  type TimerVisualStyle,
} from './StudyTimerVisualStage';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  actionTypeToBlockType,
  blockTypeToActionType,
  computeLiveTimerMetrics,
  computeLiveTopicSeconds,
  distributeSecondsAcrossTopics,
  formatClockHms,
  formatDateBrShort,
  formatDurationSeconds,
  formatTopicsPackageTitle,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  getStudyBlockMeta,
  normalizeTopicNames,
  OBJECTIVE_SUGGESTIONS,
  STUDY_BLOCK_OPTIONS,
  STUDY_FOCUS_OPTIONS,
  STUDY_MOOD_OPTIONS,
  type ActiveTimerState,
  type CompletedPendingSession,
  type PomodoroPhase,
  type StudyActivityRecord,
  type StudyActivityTopicAllocation,
  type StudyBlockType,
  type StudyCycleConfig,
  type StudyDiscipline,
  type StudyFocusLevel,
  type StudyMoodType,
  type StudyPlan,
  type StudyPlanEntry,
  type StudySessionActionType,
  type StudyTimeSession,
  type TimerMode,
} from '@/types/studyPlanner';
import type { CreateStudyEntryInput } from '@/services/studyPlannerClient';

export interface StartIntelligentTimerOptions {
  entryId?: string | null;
  cycleItemId?: string | null;
  activityId?: string | null;
  disciplineId?: string | null;
  topicId?: string | null;
  planId?: string | null;
  blockType?: StudyBlockType;
  discipline?: string;
  subjectTitle?: string;
  topicItems?: string[];
  actionType: StudySessionActionType;
  mode: TimerMode;
  targetMinutes: number;
  pomodoroFocusMinutes: number;
  pomodoroShortBreakMinutes: number;
  pomodoroLongBreakMinutes: number;
  pomodoroCyclesBeforeLongBreak: number;
  soundEnabled: boolean;
  autoStartBreaks: boolean;
}

export interface ActiveTimerLinkUpdate {
  activityId: string | null;
  disciplineId?: string | null;
  planId?: string | null;
  blockType?: StudyBlockType;
  discipline?: string;
  subjectTitle?: string;
  topicItems?: string[];
  actionType?: StudySessionActionType;
}

interface PendingCompletionDialogProps {
  pendingCompletion: CompletedPendingSession;
  entries: StudyPlanEntry[];
  activities?: StudyActivityRecord[];
  disciplines?: StudyDiscipline[];
  plans?: StudyPlan[];
  activePlanId?: string | null;
  todayKey: string;
  onLinkPendingToExistingEntry: (
    entryId: string,
    enrichedSession: StudyTimeSession,
    advanceCycle: boolean
  ) => Promise<void>;
  onCreateEntryFromPendingSession: (
    input: CreateStudyEntryInput,
    advanceCycle: boolean
  ) => Promise<void>;
  onSaveActivity?: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => Promise<StudyActivityRecord | void>;
  onUpdateActivity?: (
    activityId: string,
    patch: Partial<StudyActivityRecord>
  ) => Promise<void>;
  onDismiss: () => void;
}

interface StudyIntelligentTimerProps {
  entries: StudyPlanEntry[];
  cycleConfig: StudyCycleConfig;
  disciplines?: StudyDiscipline[];
  plans?: StudyPlan[];
  activePlanId?: string | null;
  activities?: StudyActivityRecord[];
  activeTimer: ActiveTimerState | null;
  pendingCompletion: CompletedPendingSession | null;
  sessionQuestionsDone?: number;
  sessionQuestionsCorrect?: number;
  onStartTimer: (opts: StartIntelligentTimerOptions) => void;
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
  onToggleSound: () => void;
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
  onSaveActivity?: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => Promise<StudyActivityRecord | void>;
  onUpdateActivity?: (
    activityId: string,
    patch: Partial<StudyActivityRecord>
  ) => Promise<void>;
  onDismissPendingCompletion: () => void;
}

const ACTION_LABELS: Record<StudySessionActionType, string> = {
  estudo: 'Estudo',
  revisao: 'Revisão',
  pratica: 'Prática',
  retomada: 'Retomada',
};

const PAUSE_REASONS = [
  'Água / Café',
  'Banheiro',
  'Descanso rápido',
  'Interrupção externa',
  'Anotação / Material',
];

function formatIsoClock(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function phaseLabel(phase: PomodoroPhase): string {
  if (phase === 'focus') return 'Bloco de Foco';
  if (phase === 'short_break') return 'Pausa Curta';
  return 'Pausa Longa';
}

export function PendingCompletionDialog({
  pendingCompletion,
  activities = [],
  disciplines = [],
  todayKey,
  onSaveActivity,
  onUpdateActivity,
  onDismiss,
}: PendingCompletionDialogProps) {
  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const initialSuggested = useMemo(() => {
    if (
      pendingCompletion.activityId &&
      activities.some((a) => a.id === pendingCompletion.activityId)
    ) {
      return {
        mode: 'existing_activity' as const,
        activityId: pendingCompletion.activityId,
      };
    }

    return {
      mode:
        activities.length > 0 && activeDisciplines.length === 0
          ? ('existing_activity' as const)
          : ('create_activity' as const),
      activityId: activities[0]?.id ?? '',
    };
  }, [activities, activeDisciplines.length, pendingCompletion.activityId]);

  const act = pendingCompletion.session.actionType;

  const [linkMode, setLinkMode] = useState<'existing_activity' | 'create_activity'>(
    initialSuggested.mode
  );
  const [linkSearch, setLinkSearch] = useState('');
  const [chosenActivityId, setChosenActivityId] = useState<string>(
    initialSuggested.activityId
  );
  const [activityTimeStrategy, setActivityTimeStrategy] = useState<'replace' | 'add'>(
    () => {
      const matched = activities.find((a) => a.id === initialSuggested.activityId);
      return matched && matched.actualDate ? 'add' : 'replace';
    }
  );
  const [moodAfter, setMoodAfter] = useState<StudyMoodType>('disciplinado');
  const [focusAfter, setFocusAfter] = useState<StudyFocusLevel>(4);
  const [questionsDone, setQuestionsDone] = useState(() =>
    pendingCompletion.loggedQuestionsDone !== undefined &&
    pendingCompletion.loggedQuestionsDone > 0
      ? String(pendingCompletion.loggedQuestionsDone)
      : ''
  );
  const [questionsCorrect, setQuestionsCorrect] = useState(() =>
    pendingCompletion.loggedQuestionsDone !== undefined &&
    pendingCompletion.loggedQuestionsDone > 0
      ? String(pendingCompletion.loggedQuestionsCorrect ?? 0)
      : ''
  );
  const [sessionNotes, setSessionNotes] = useState('');
  const [savingFinish, setSavingFinish] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  const [actDiscId, setActDiscId] = useState<string>(() => {
    if (
      pendingCompletion.disciplineId &&
      activeDisciplines.some((d) => d.id === pendingCompletion.disciplineId)
    ) {
      return pendingCompletion.disciplineId;
    }
    const targetDisc = (pendingCompletion.discipline || '').trim().toLowerCase();
    const byName = activeDisciplines.find(
      (d) => d.name.toLowerCase() === targetDisc
    );
    return byName?.id ?? activeDisciplines[0]?.id ?? '';
  });
  const [actBlockType, setActBlockType] = useState<StudyBlockType>(
    () => pendingCompletion.blockType ?? actionTypeToBlockType(act)
  );

  const initialTopicItems = useMemo(() => {
    if (pendingCompletion.topicItems && pendingCompletion.topicItems.length > 0) {
      return normalizeTopicNames(pendingCompletion.topicItems);
    }
    const raw = (pendingCompletion.subjectTitle || '').trim();
    if (!raw) return [];
    const matchedAct = pendingCompletion.activityId
      ? activities.find((a) => a.id === pendingCompletion.activityId)
      : null;
    if (matchedAct) {
      return getActivityTopics(matchedAct).map((t) => t.name);
    }
    return [raw];
  }, [activities, pendingCompletion.activityId, pendingCompletion.subjectTitle, pendingCompletion.topicItems]);

  const [packageTopics, setPackageTopics] = useState<string[]>(initialTopicItems);
  const [topicInput, setTopicInput] = useState('');
  const [distributionMode, setDistributionMode] = useState<'live' | 'equal' | 'custom'>(() =>
    pendingCompletion.hasLiveTopicTracking ? 'live' : 'equal'
  );
  const [customWeights, setCustomWeights] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const allocs = pendingCompletion.topicAllocations ?? [];
    const total = Math.max(1, pendingCompletion.session.activeSeconds);
    for (const topicName of initialTopicItems) {
      const matched = allocs.find(
        (a) => a.name.toLowerCase() === topicName.toLowerCase()
      );
      if (matched && total > 0) {
        map[topicName] = String(Math.max(1, Math.round((matched.durationSeconds / total) * 100)));
      } else if (initialTopicItems.length > 0) {
        map[topicName] = String(Math.max(1, Math.round(100 / initialTopicItems.length)));
      }
    }
    return map;
  });
  const [newObjective, setNewObjective] = useState('');
  const [showExtraDetails, setShowExtraDetails] = useState(
    () => (pendingCompletion.loggedQuestionsDone ?? 0) > 0
  );
  const [selectedWeakPoints, setSelectedWeakPoints] = useState<string[]>([]);
  const [weakPointInput, setWeakPointInput] = useState('');

  const selectedActDiscipline = useMemo(
    () =>
      activeDisciplines.find((d) => d.id === actDiscId) ??
      disciplines.find((d) => d.id === actDiscId) ??
      activeDisciplines[0] ??
      null,
    [activeDisciplines, disciplines, actDiscId]
  );

  const actSubjectSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of selectedActDiscipline?.subjects ?? []) {
      const clean = s.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        out.push(clean);
      }
    }
    for (const item of activities) {
      if (selectedActDiscipline && item.disciplineId !== selectedActDiscipline.id) continue;
      for (const topicItem of getActivityTopics(item)) {
        const clean = topicItem.name.trim();
        if (
          clean &&
          clean !== 'Estudo geral' &&
          clean !== 'Estudo livre' &&
          !seen.has(clean.toLowerCase())
        ) {
          seen.add(clean.toLowerCase());
          out.push(clean);
        }
        if (out.length >= 12) break;
      }
      if (out.length >= 12) break;
    }
    return out;
  }, [selectedActDiscipline, activities]);

  const filteredActivitiesForLink = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    const targetDisc = (pendingCompletion.discipline || '').trim().toLowerCase();
    const targetDiscId = pendingCompletion.disciplineId || '';
    return [...activities]
      .filter((a) => {
        if (!q) return true;
        const topicsText = getActivityTopics(a)
          .map((t) => t.name)
          .join(' ');
        return `${a.subject} ${topicsText} ${a.disciplineName} ${a.objective ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        // 1. Prioriza atividade previamente vinculada
        const aExact = a.id === pendingCompletion.activityId ? 1 : 0;
        const bExact = b.id === pendingCompletion.activityId ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        // 2. Prioriza atividades ainda programadas (!actualDate)
        const aPlanned = a.actualDate ? 0 : 1;
        const bPlanned = b.actualDate ? 0 : 1;
        if (aPlanned !== bPlanned) return bPlanned - aPlanned;
        // 3. Prioriza mesma disciplina
        const aMatch =
          (targetDiscId && a.disciplineId === targetDiscId) ||
          (targetDisc && a.disciplineName.toLowerCase() === targetDisc)
            ? 1
            : 0;
        const bMatch =
          (targetDiscId && b.disciplineId === targetDiscId) ||
          (targetDisc && b.disciplineName.toLowerCase() === targetDisc)
            ? 1
            : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [
    activities,
    linkSearch,
    pendingCompletion.activityId,
    pendingCompletion.discipline,
    pendingCompletion.disciplineId,
  ]);

  const chosenActivity = useMemo(
    () => activities.find((a) => a.id === chosenActivityId) ?? null,
    [activities, chosenActivityId]
  );

  const effectiveTopicsForSave = useMemo(() => {
    const pendingInput = topicInput.trim();
    const base = pendingInput
      ? normalizeTopicNames([...packageTopics, pendingInput])
      : packageTopics;
    if (linkMode === 'existing_activity' && chosenActivity) {
      const existingNames = getActivityTopics(chosenActivity)
        .map((t) => t.name)
        .filter((n) => n !== 'Estudo geral' && n !== 'Estudo livre');
      return normalizeTopicNames([...existingNames, ...base]);
    }
    return base;
  }, [packageTopics, topicInput, linkMode, chosenActivity]);

  const computedSessionAllocations = useMemo<StudyActivityTopicAllocation[]>(() => {
    const totalSec = Math.max(1, pendingCompletion.session.activeSeconds);
    if (effectiveTopicsForSave.length === 0) return [];
    if (effectiveTopicsForSave.length === 1) {
      return [{ name: effectiveTopicsForSave[0], durationSeconds: totalSec }];
    }
    if (distributionMode === 'live' && (pendingCompletion.topicAllocations?.length ?? 0) > 0) {
      const liveWeights = effectiveTopicsForSave.map((name) => {
        const found = pendingCompletion.topicAllocations?.find(
          (a) => a.name.toLowerCase() === name.toLowerCase()
        );
        return found ? found.durationSeconds : 0;
      });
      if (liveWeights.some((w) => w > 0)) {
        return distributeSecondsAcrossTopics(effectiveTopicsForSave, totalSec, liveWeights);
      }
    }
    if (distributionMode === 'custom') {
      const weights = effectiveTopicsForSave.map((name) => {
        const raw = customWeights[name];
        if (raw === undefined || raw.trim() === '') return 1;
        return Math.max(0, Number(raw) || 0);
      });
      if (weights.some((w) => w > 0)) {
        return distributeSecondsAcrossTopics(effectiveTopicsForSave, totalSec, weights);
      }
    }
    return distributeSecondsAcrossTopics(effectiveTopicsForSave, totalSec);
  }, [
    effectiveTopicsForSave,
    distributionMode,
    pendingCompletion.session.activeSeconds,
    pendingCompletion.topicAllocations,
    customWeights,
  ]);

  const addTopicToDialog = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setPackageTopics((prev) => {
      const next = normalizeTopicNames([...prev, clean]);
      setCustomWeights((wPrev) => {
        if (wPrev[clean] !== undefined) return wPrev;
        const share = String(Math.max(1, Math.round(100 / Math.max(1, next.length))));
        return { ...wPrev, [clean]: share };
      });
      return next;
    });
    setTopicInput('');
  };

  const toggleTopicInDialog = (topicName: string) => {
    const key = topicName.trim().toLowerCase();
    setPackageTopics((prev) => {
      const exists = prev.some((t) => t.trim().toLowerCase() === key);
      if (exists) {
        return prev.filter((t) => t.trim().toLowerCase() !== key);
      }
      const next = normalizeTopicNames([...prev, topicName]);
      setCustomWeights((wPrev) => ({
        ...wPrev,
        [topicName]:
          wPrev[topicName] ??
          String(Math.max(1, Math.round(100 / Math.max(1, next.length)))),
      }));
      return next;
    });
  };

  const removeTopicInDialog = (topicName: string) => {
    const key = topicName.trim().toLowerCase();
    setPackageTopics((prev) => prev.filter((t) => t.trim().toLowerCase() !== key));
  };

  const weakPointTargetDiscipline = useMemo(() => {
    if (linkMode === 'existing_activity' && chosenActivity) {
      return (
        disciplines.find((d) => d.id === chosenActivity.disciplineId) ??
        selectedActDiscipline
      );
    }
    return selectedActDiscipline;
  }, [linkMode, chosenActivity, disciplines, selectedActDiscipline]);

  const dialogWeakPointSuggestions = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();

    for (const wp of weakPointTargetDiscipline?.weakPoints ?? []) {
      const clean = wp.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!counts.has(key)) {
        counts.set(key, { name: clean, count: 0 });
      }
    }

    for (const item of activities) {
      if (weakPointTargetDiscipline && item.disciplineId !== weakPointTargetDiscipline.id) {
        continue;
      }
      for (const wp of getActivityWeakPoints(item)) {
        const clean = wp.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        const existing = counts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(key, { name: clean, count: 1 });
        }
      }
    }

    return Array.from(counts.values())
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.name.localeCompare(b.name, 'pt-BR');
      })
      .slice(0, 14);
  }, [weakPointTargetDiscipline, activities]);

  const effectiveWeakPoints = useMemo(() => {
    const pending = weakPointInput.trim();
    return pending
      ? normalizeTopicNames([...selectedWeakPoints, pending])
      : selectedWeakPoints;
  }, [selectedWeakPoints, weakPointInput]);

  const addWeakPointToDialog = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setSelectedWeakPoints((prev) => normalizeTopicNames([...prev, clean]));
    setWeakPointInput('');
  };

  const toggleWeakPointInDialog = (wpName: string) => {
    const key = wpName.trim().toLowerCase();
    setSelectedWeakPoints((prev) => {
      const exists = prev.some((w) => w.trim().toLowerCase() === key);
      if (exists) {
        return prev.filter((w) => w.trim().toLowerCase() !== key);
      }
      return normalizeTopicNames([...prev, wpName]);
    });
  };

  const removeWeakPointInDialog = (wpName: string) => {
    const key = wpName.trim().toLowerCase();
    setSelectedWeakPoints((prev) => prev.filter((w) => w.trim().toLowerCase() !== key));
  };

  const validateQuestions = () => {
    const qDone = questionsDone.trim()
      ? Math.max(0, Math.round(Number(questionsDone) || 0))
      : undefined;
    const qRight = questionsCorrect.trim()
      ? Math.max(0, Math.round(Number(questionsCorrect) || 0))
      : undefined;
    if (qDone !== undefined && qRight !== undefined && qRight > qDone) {
      setFinishError('Os acertos não podem ser maiores que o total de questões.');
      return null;
    }
    return { qDone, qRight };
  };

  const handleConfirmLinkExistingActivity = async () => {
    if (!chosenActivity || !onUpdateActivity) {
      setFinishError('Selecione uma atividade para vincular.');
      return;
    }
    const q = validateQuestions();
    if (!q) return;

    setSavingFinish(true);
    setFinishError(null);
    try {
      const nextDuration =
        activityTimeStrategy === 'add'
          ? (chosenActivity.durationSeconds || 0) + pendingCompletion.session.activeSeconds
          : pendingCompletion.session.activeSeconds;
      const nextPaused =
        activityTimeStrategy === 'add'
          ? (chosenActivity.pausedSeconds || 0) + pendingCompletion.session.pausedSeconds
          : pendingCompletion.session.pausedSeconds;
      const alreadySyncedDone =
        chosenActivity.id === pendingCompletion.activityId
          ? pendingCompletion.alreadySyncedQuestionsDone ?? 0
          : 0;
      const alreadySyncedCorrect =
        chosenActivity.id === pendingCompletion.activityId
          ? pendingCompletion.alreadySyncedQuestionsCorrect ?? 0
          : 0;
      const baseQDone =
        chosenActivity.questionsDone !== undefined
          ? Math.max(0, chosenActivity.questionsDone - alreadySyncedDone)
          : 0;
      const baseQCorrect =
        chosenActivity.questionsCorrect !== undefined
          ? Math.max(0, chosenActivity.questionsCorrect - alreadySyncedCorrect)
          : 0;
      const nextQDone =
        q.qDone !== undefined
          ? activityTimeStrategy === 'add' && chosenActivity.questionsDone !== undefined
            ? baseQDone + q.qDone
            : q.qDone
          : chosenActivity.questionsDone;
      const nextQCorrect =
        q.qRight !== undefined
          ? activityTimeStrategy === 'add' && chosenActivity.questionsCorrect !== undefined
            ? baseQCorrect + q.qRight
            : q.qRight
          : chosenActivity.questionsCorrect;
      const combinedNotes = [chosenActivity.notes, sessionNotes.trim()]
        .filter(Boolean)
        .join(' · ');

      let finalTopics: StudyActivityTopicAllocation[] | undefined;
      if (computedSessionAllocations.length > 0) {
        if (activityTimeStrategy === 'add') {
          const mergedMap = new Map<string, StudyActivityTopicAllocation>();
          for (const prevTopic of getActivityTopics(chosenActivity)) {
            if (prevTopic.name === 'Estudo geral' || prevTopic.name === 'Estudo livre') continue;
            mergedMap.set(prevTopic.name.toLowerCase(), { ...prevTopic });
          }
          for (const sessTopic of computedSessionAllocations) {
            const k = sessTopic.name.toLowerCase();
            const existing = mergedMap.get(k);
            if (existing) {
              existing.durationSeconds += sessTopic.durationSeconds;
            } else {
              mergedMap.set(k, { ...sessTopic });
            }
          }
          const mergedList = Array.from(mergedMap.values());
          if (mergedList.length > 0) finalTopics = mergedList;
        } else {
          finalTopics = computedSessionAllocations;
        }
      }

      const nextSubject =
        finalTopics && finalTopics.length > 0
          ? formatTopicsPackageTitle(finalTopics.map((t) => t.name))
          : chosenActivity.subject;

      const mergedWeakPoints = normalizeTopicNames([
        ...getActivityWeakPoints(chosenActivity),
        ...effectiveWeakPoints,
      ]);

      await onUpdateActivity(chosenActivity.id, {
        subject: nextSubject,
        ...(finalTopics ? { topics: finalTopics } : {}),
        ...(mergedWeakPoints.length > 0 ? { weakPoints: mergedWeakPoints } : {}),
        durationSeconds: Math.max(1, nextDuration),
        pausedSeconds: Math.max(0, nextPaused),
        actualDate: chosenActivity.actualDate || todayKey,
        startedAt: chosenActivity.startedAt || pendingCompletion.session.startedAt || undefined,
        endedAt: pendingCompletion.session.endedAt ?? undefined,
        mood: moodAfter,
        focus: focusAfter,
        objective: newObjective.trim() || chosenActivity.objective || undefined,
        notes: combinedNotes || undefined,
        questionsDone: nextQDone,
        questionsCorrect: nextQCorrect,
      });
      onDismiss();
    } catch (err) {
      setFinishError(err instanceof Error ? err.message : 'Erro ao vincular atividade.');
    } finally {
      setSavingFinish(false);
    }
  };

  const handleConfirmCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveActivity || !selectedActDiscipline) {
      setFinishError('Cadastre ou selecione uma disciplina antes de salvar.');
      return;
    }
    const q = validateQuestions();
    if (!q) return;

    const fallbackSubject = `${getStudyBlockMeta(actBlockType).label} livre`;
    const finalSubject =
      effectiveTopicsForSave.length > 0
        ? formatTopicsPackageTitle(effectiveTopicsForSave, fallbackSubject)
        : fallbackSubject;

    setSavingFinish(true);
    setFinishError(null);
    try {
      await onSaveActivity({
        planId: null,
        disciplineId: selectedActDiscipline.id,
        disciplineName: selectedActDiscipline.name,
        subject: finalSubject,
        ...(computedSessionAllocations.length > 0
          ? { topics: computedSessionAllocations }
          : {}),
        ...(effectiveWeakPoints.length > 0
          ? { weakPoints: effectiveWeakPoints }
          : {}),
        blockType: actBlockType,
        durationSeconds: Math.max(1, pendingCompletion.session.activeSeconds),
        pausedSeconds: Math.max(0, pendingCompletion.session.pausedSeconds),
        mood: moodAfter,
        focus: focusAfter,
        objective: newObjective.trim() || undefined,
        plannedDate: null,
        actualDate: todayKey,
        startedAt: pendingCompletion.session.startedAt,
        endedAt: pendingCompletion.session.endedAt ?? new Date().toISOString(),
        notes: sessionNotes.trim() || undefined,
        cycleRound: null,
        questionsDone: q.qDone,
        questionsCorrect: q.qRight,
      });
      onDismiss();
    } catch (err) {
      setFinishError(err instanceof Error ? err.message : 'Erro ao criar atividade.');
    } finally {
      setSavingFinish(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#18191e] border border-white/[0.09] p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.07]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
              <Check size={14} />
              <span>Sessão Finalizada — Registrar e Vincular</span>
            </div>
            <h3 className="text-lg font-semibold text-white">
              Vincular ou Registrar Atividade
            </h3>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
          >
            <X size={16} />
          </button>
        </div>

        {/* Resumo automático capturado pelo temporizador */}
        <div
          className={`grid grid-cols-2 ${
            pendingCompletion.loggedQuestionsDone ? 'sm:grid-cols-5' : 'sm:grid-cols-4'
          } rounded-xl border border-white/[0.07] bg-[#131418] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]`}
        >
          <div className="px-3 py-2.5">
            <div className="text-[10.5px] text-slate-400">Tempo Líquido</div>
            <div className="text-sm font-semibold text-emerald-300 font-mono tabular-nums mt-0.5">
              {formatDurationSeconds(pendingCompletion.session.activeSeconds)}
            </div>
          </div>
          <div className="px-3 py-2.5">
            <div className="text-[10.5px] text-slate-400">Pausas</div>
            <div className="text-sm font-semibold text-amber-300 font-mono tabular-nums mt-0.5">
              {pendingCompletion.session.pauseCount} (
              {formatDurationSeconds(pendingCompletion.session.pausedSeconds)})
            </div>
          </div>
          <div className="px-3 py-2.5">
            <div className="text-[10.5px] text-slate-400">Horário</div>
            <div className="text-[11px] font-mono text-slate-200 tabular-nums mt-0.5">
              {formatIsoClock(pendingCompletion.session.startedAt).slice(0, 5)} →{' '}
              {formatIsoClock(pendingCompletion.session.endedAt).slice(0, 5)}
            </div>
          </div>
          <div className="px-3 py-2.5">
            <div className="text-[10.5px] text-slate-400">Modo</div>
            <div className="text-xs font-mono text-slate-200 mt-0.5">
              {pendingCompletion.session.timerMode === 'pomodoro'
                ? `Pomodoro (${pendingCompletion.session.pomodoroCyclesCompleted ?? 0})`
                : pendingCompletion.session.timerMode === 'countdown'
                ? 'Meta Fixa'
                : 'Livre'}
            </div>
          </div>
          {Boolean(pendingCompletion.loggedQuestionsDone) && (
            <div className="px-3 py-2.5">
              <div className="text-[10.5px] text-slate-400">Questões</div>
              <div className="text-sm font-semibold text-sky-300 font-mono tabular-nums mt-0.5">
                {pendingCompletion.loggedQuestionsDone} (
                {pendingCompletion.loggedQuestionsCorrect ?? 0}✓)
              </div>
            </div>
          )}
        </div>

        {/* 1. Humor ao concluir (vem antes de todos os campos no registro) */}
        <div className="rounded-xl border border-white/[0.08] bg-[#181a1f] p-3.5 space-y-2">
          <label className="block text-xs font-medium text-slate-200">
            1. Humor ao concluir *
          </label>
          <div className="flex flex-wrap gap-1.5">
            {STUDY_MOOD_OPTIONS.map((m) => {
              const active = moodAfter === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMoodAfter(m.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-500/20 text-white'
                      : 'border-white/[0.08] bg-[#12151c] text-slate-300 hover:border-white/[0.18]'
                  }`}
                >
                  <span className="text-sm leading-none" aria-hidden="true">
                    {m.emoji}
                  </span>
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Pontos Fracos / O que esqueceu (em tópicos salvos) */}
        <div className="rounded-xl border border-amber-500/20 bg-[#181a1f] p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-amber-200 inline-flex items-center gap-1.5">
              <AlertTriangle size={13} className="text-amber-400" />
              <span>Pontos Fracos / O que esqueceu (opcional — em tópicos)</span>
            </label>
            {effectiveWeakPoints.length > 0 && (
              <span className="text-[10.5px] font-mono text-amber-300 tabular-nums">
                {effectiveWeakPoints.length} marcado(s)
              </span>
            )}
          </div>

          {selectedWeakPoints.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedWeakPoints.map((wp) => (
                <span
                  key={wp}
                  className="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/12 text-[11px] text-amber-100"
                >
                  <span>{wp}</span>
                  <button
                    type="button"
                    onClick={() => removeWeakPointInDialog(wp)}
                    aria-label={`Remover ${wp}`}
                    className="p-0.5 rounded text-amber-300/75 hover:text-white"
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex gap-1.5">
            <input
              type="text"
              value={weakPointInput}
              onChange={(e) => setWeakPointInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && weakPointInput.trim()) {
                  e.preventDefault();
                  addWeakPointToDialog(weakPointInput);
                }
              }}
              placeholder={
                selectedWeakPoints.length > 0
                  ? 'Adicionar outro ponto fraco e apertar Enter...'
                  : 'Ex: Fórmula fatorada (fica salvo para contar recorrência)...'
              }
              className="flex-1 min-w-0 h-8 px-3 rounded-lg bg-[#12151c] border border-white/[0.09] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              disabled={!weakPointInput.trim()}
              onClick={() => addWeakPointToDialog(weakPointInput)}
              className="h-8 px-2.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-35 text-[11px] font-medium text-amber-200 inline-flex items-center gap-1 shrink-0"
            >
              <Plus size={11} />
              <span>Incluir</span>
            </button>
          </div>

          {dialogWeakPointSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] text-slate-500 mr-0.5">Já salvos:</span>
              {dialogWeakPointSuggestions.map((item) => {
                const selected = selectedWeakPoints.some(
                  (w) => w.trim().toLowerCase() === item.name.toLowerCase()
                );
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => toggleWeakPointInDialog(item.name)}
                    className={`px-2 py-0.5 rounded border text-[10.5px] inline-flex items-center gap-1 transition-colors ${
                      selected
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-100'
                        : 'border-white/[0.08] bg-[#12151c] text-slate-300 hover:border-amber-500/35 hover:text-white'
                    }`}
                  >
                    {selected && <Check size={9} className="text-amber-300" />}
                    <span>{item.name}</span>
                    {item.count > 0 && (
                      <span className="text-[9.5px] font-mono text-amber-300/80 tabular-nums">
                        {item.count}x
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Destino do vínculo: Nova Atividade (só tempo + disciplina) ou Atividade Existente */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#16181d] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setLinkMode('create_activity')}
            className={`h-8 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              linkMode === 'create_activity'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Plus size={12} />
            <span className="truncate">Nova Atividade</span>
          </button>
          <button
            type="button"
            onClick={() => setLinkMode('existing_activity')}
            className={`h-8 px-2 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              linkMode === 'existing_activity'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers size={12} />
            <span className="truncate">Vincular a Atividade ({activities.length})</span>
          </button>
        </div>

        {/* Detalhes opcionais (colapsáveis no modo Nova Atividade para salvar rápido só com tempo + disciplina) */}
        {(linkMode === 'existing_activity' || showExtraDetails) && (
          <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#181a1f] p-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Foco (1–5)
                </label>
                <div className="grid grid-cols-5 gap-1">
                  {STUDY_FOCUS_OPTIONS.map((f) => (
                    <button
                      key={f.level}
                      type="button"
                      onClick={() => setFocusAfter(f.level)}
                      title={f.label}
                      className={`h-9 rounded-lg border text-[11px] font-mono transition-colors ${
                        focusAfter === f.level
                          ? `${f.badgeCls} font-semibold`
                          : 'border-white/[0.08] bg-[#12151c] text-slate-400 hover:text-white'
                      }`}
                    >
                      {f.level}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Questões {pendingCompletion.loggedQuestionsDone ? '(contador)' : '(opc.)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={questionsDone}
                  onChange={(e) => setQuestionsDone(e.target.value)}
                  placeholder="0"
                  className="w-full h-9 px-2.5 rounded-lg bg-[#12151c] border border-white/[0.09] text-xs font-mono text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Acertos {pendingCompletion.loggedQuestionsDone ? '(contador)' : '(opc.)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={questionsCorrect}
                  onChange={(e) => setQuestionsCorrect(e.target.value)}
                  placeholder="0"
                  className="w-full h-9 px-2.5 rounded-lg bg-[#12151c] border border-white/[0.09] text-xs font-mono text-white"
                />
              </div>
            </div>

            <input
              type="text"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="Anotação rápida do que rendeu ou ficou pendente nesta sessão (opcional)..."
              className="w-full h-8 px-3 rounded-lg bg-[#12151c] border border-white/[0.09] text-xs text-white"
            />
          </div>
        )}

        {finishError && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {finishError}
          </div>
        )}

        {linkMode === 'existing_activity' ? (
          <div className="space-y-3">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="text"
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
                placeholder="Filtrar atividade por disciplina ou assunto..."
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-white"
              />
            </div>

            {filteredActivitiesForLink.length === 0 ? (
              <div className="p-4 rounded-lg border border-dashed border-white/[0.08] bg-[#181a1f] text-center space-y-2">
                <p className="text-xs text-slate-400">
                  Nenhuma atividade cadastrada para vincular.
                </p>
                {onSaveActivity && (
                  <button
                    type="button"
                    onClick={() => setLinkMode('create_activity')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                  >
                    Criar Nova Atividade Agora
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {filteredActivitiesForLink.map((item) => {
                    const selected = chosenActivityId === item.id;
                    const blockMeta = getStudyBlockMeta(item.blockType);
                    const isPlanned = !item.actualDate;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setChosenActivityId(item.id);
                          setActivityTimeStrategy(item.actualDate ? 'add' : 'replace');
                        }}
                        className={`w-full text-left p-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                          selected
                            ? 'border-sky-500/60 bg-sky-500/12'
                            : 'border-white/[0.07] bg-[#181a1f] hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-medium text-white truncate">
                              {item.subject}
                            </span>
                            {isPlanned ? (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[10px] text-amber-200">
                                Programada{' '}
                                {item.plannedDate ? formatDateBrShort(item.plannedDate) : ''}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-400/25 text-[10px] text-emerald-200">
                                Realizada {formatDateBrShort(item.actualDate)}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {item.disciplineName} · {blockMeta.label} ·{' '}
                            {item.durationSeconds > 0
                              ? formatDurationSeconds(item.durationSeconds)
                              : 'Não iniciado'}
                          </div>
                        </div>
                        {selected && <Check size={14} className="text-sky-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {chosenActivity && (
                  <div className="space-y-3">
                    <div className="p-2.5 rounded-lg border border-white/[0.07] bg-[#181a1f] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-300">Como atualizar o tempo:</span>
                      <div className="inline-flex rounded-md bg-[#12151c] border border-white/[0.08] p-0.5">
                        <button
                          type="button"
                          onClick={() => setActivityTimeStrategy('replace')}
                          className={`px-2.5 py-1 rounded transition-colors ${
                            activityTimeStrategy === 'replace'
                              ? 'bg-sky-600 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Concluir com{' '}
                          {formatDurationSeconds(pendingCompletion.session.activeSeconds)}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivityTimeStrategy('add')}
                          className={`px-2.5 py-1 rounded transition-colors ${
                            activityTimeStrategy === 'add'
                              ? 'bg-sky-600 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Somar ao tempo ({formatDurationSeconds(chosenActivity.durationSeconds)})
                        </button>
                      </div>
                    </div>

                    {computedSessionAllocations.length >= 2 && (
                      <div className="p-3 rounded-lg border border-sky-500/25 bg-[#161b26] space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-sky-200 inline-flex items-center gap-1.5">
                            <Layers size={12} />
                            <span>
                              Distribuir {formatDurationSeconds(pendingCompletion.session.activeSeconds)} entre os assuntos ({computedSessionAllocations.length})
                            </span>
                          </span>
                          <div className="inline-flex rounded-md bg-[#10141d] border border-white/[0.08] p-0.5 text-[10.5px]">
                            {(pendingCompletion.topicAllocations?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => setDistributionMode('live')}
                                className={`px-2 py-0.5 rounded transition-colors ${
                                  distributionMode === 'live'
                                    ? 'bg-sky-600 text-white'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Pelo cronômetro
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDistributionMode('equal')}
                              className={`px-2 py-0.5 rounded transition-colors ${
                                distributionMode === 'equal'
                                  ? 'bg-sky-600 text-white'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Igualitária
                            </button>
                            <button
                              type="button"
                              onClick={() => setDistributionMode('custom')}
                              className={`px-2 py-0.5 rounded transition-colors ${
                                distributionMode === 'custom'
                                  ? 'bg-sky-600 text-white'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              Personalizada
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {computedSessionAllocations.map((alloc) => {
                            const pct =
                              pendingCompletion.session.activeSeconds > 0
                                ? Math.round(
                                    (alloc.durationSeconds /
                                      pendingCompletion.session.activeSeconds) *
                                      100
                                  )
                                : 0;
                            return (
                              <div
                                key={alloc.name}
                                className="flex items-center justify-between gap-2 text-xs bg-[#10141d] border border-white/[0.07] rounded-md px-2.5 py-1.5"
                              >
                                <span className="text-slate-200 truncate">{alloc.name}</span>
                                <div className="flex items-center gap-2 shrink-0">
                                  {distributionMode === 'custom' && (
                                    <div className="inline-flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={0}
                                        max={1000}
                                        value={customWeights[alloc.name] ?? ''}
                                        onChange={(e) =>
                                          setCustomWeights((prev) => ({
                                            ...prev,
                                            [alloc.name]: e.target.value,
                                          }))
                                        }
                                        placeholder="1"
                                        className="w-14 h-6 px-1.5 rounded bg-[#181c26] border border-white/[0.1] text-[11px] font-mono text-white text-right tabular-nums"
                                      />
                                      <span className="text-[10px] text-slate-500">peso</span>
                                    </div>
                                  )}
                                  <span className="text-[11px] font-mono text-sky-300 tabular-nums">
                                    {formatDurationSeconds(alloc.durationSeconds)} · {pct}%
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="px-3.5 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={savingFinish || !chosenActivity || !onUpdateActivity}
                onClick={() => void handleConfirmLinkExistingActivity()}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <span>
                  {savingFinish
                    ? 'Salvando...'
                    : chosenActivity && !chosenActivity.actualDate
                    ? 'Concluir Atividade Selecionada'
                    : 'Atualizar Atividade Selecionada'}
                </span>
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmCreateActivity} className="space-y-3.5">
            {/* 1. Escolha da Disciplina (obrigatório) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[11px] font-medium text-slate-300">
                  Disciplina * (único campo necessário)
                </label>
                <span className="text-[11px] font-mono text-emerald-300">
                  Tempo: {formatDurationSeconds(pendingCompletion.session.activeSeconds)}
                </span>
              </div>

              {activeDisciplines.length > 0 ? (
                <>
                  {activeDisciplines.length <= 12 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeDisciplines.map((d) => {
                        const selected = selectedActDiscipline?.id === d.id;
                        const colorMeta = getDisciplineColorMeta(d.color);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setActDiscId(d.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                              selected
                                ? 'border-emerald-500/70 bg-emerald-500/18 text-white'
                                : 'border-white/[0.08] bg-[#16181d] text-slate-300 hover:border-white/[0.2]'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                            <span>{d.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <select
                    value={selectedActDiscipline?.id ?? ''}
                    onChange={(e) => setActDiscId(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                  >
                    {activeDisciplines.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <div className="h-9 px-3 rounded-lg bg-[#16181d] border border-amber-500/30 text-xs text-amber-300 flex items-center">
                  Cadastre uma disciplina na Bancada primeiro.
                </div>
              )}
            </div>

            {/* 2. Tipo de Bloco compacto */}
            <div className="space-y-1.5">
              <label className="block text-[11px] text-slate-400">Tipo de Bloco</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {STUDY_BLOCK_OPTIONS.map((b) => {
                  const selected = actBlockType === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setActBlockType(b.id)}
                      className={`h-8 px-2 rounded-lg border text-[11px] font-medium transition-colors ${
                        selected
                          ? `${b.badgeCls} font-semibold`
                          : 'border-white/[0.08] bg-[#16181d] text-slate-400 hover:text-white'
                      }`}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Assuntos / Tópicos (1 ou vários + distribuição) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-[11px] text-slate-300 font-medium">
                  Assuntos / Tópicos (opcional — pode incluir vários)
                </label>
                {packageTopics.length > 1 && (
                  <span className="text-[10.5px] font-mono text-sky-300 tabular-nums">
                    {packageTopics.length} no pacote
                  </span>
                )}
              </div>

              {packageTopics.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2 rounded-lg bg-[#12151c] border border-sky-500/25">
                  {packageTopics.map((tName, idx) => (
                    <span
                      key={tName}
                      className="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-md border border-sky-500/40 bg-sky-500/15 text-[11px] text-sky-100"
                    >
                      <span className="text-[10px] font-mono text-sky-300/80 tabular-nums">
                        {idx + 1}.
                      </span>
                      <span>{tName}</span>
                      <button
                        type="button"
                        onClick={() => removeTopicInDialog(tName)}
                        aria-label={`Remover ${tName}`}
                        className="p-0.5 rounded text-sky-300/70 hover:text-white"
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && topicInput.trim()) {
                      e.preventDefault();
                      addTopicToDialog(topicInput);
                    }
                  }}
                  placeholder={
                    packageTopics.length > 0
                      ? 'Adicionar outro assunto ao pacote e apertar Enter...'
                      : 'Pode deixar em branco ou digitar assunto (Enter p/ vários)'
                  }
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  disabled={!topicInput.trim()}
                  onClick={() => addTopicToDialog(topicInput)}
                  className="h-9 px-3 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 text-xs font-medium text-sky-200 inline-flex items-center gap-1 shrink-0"
                >
                  <Plus size={12} />
                  <span>Incluir</span>
                </button>
              </div>

              {actSubjectSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {actSubjectSuggestions.map((sug) => {
                    const selected = packageTopics.some(
                      (t) => t.trim().toLowerCase() === sug.toLowerCase()
                    );
                    return (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => toggleTopicInDialog(sug)}
                        className={`px-2 py-0.5 rounded border text-[10.5px] inline-flex items-center gap-1 ${
                          selected
                            ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                            : 'border-white/[0.08] bg-[#16181d] text-slate-400 hover:text-white'
                        }`}
                      >
                        {selected && <Check size={9} className="text-sky-300" />}
                        <span>{sug}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {computedSessionAllocations.length >= 2 && (
                <div className="p-3 rounded-lg border border-sky-500/25 bg-[#151a24] space-y-2.5 mt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-sky-200 inline-flex items-center gap-1.5">
                      <Layers size={12} />
                      <span>
                        Distribuição dos {formatDurationSeconds(pendingCompletion.session.activeSeconds)}
                      </span>
                    </span>
                    <div className="inline-flex rounded-md bg-[#0f131c] border border-white/[0.08] p-0.5 text-[10.5px]">
                      {(pendingCompletion.topicAllocations?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setDistributionMode('live')}
                          className={`px-2 py-0.5 rounded transition-colors ${
                            distributionMode === 'live'
                              ? 'bg-sky-600 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Pelo cronômetro
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDistributionMode('equal')}
                        className={`px-2 py-0.5 rounded transition-colors ${
                          distributionMode === 'equal'
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Igualitária
                      </button>
                      <button
                        type="button"
                        onClick={() => setDistributionMode('custom')}
                        className={`px-2 py-0.5 rounded transition-colors ${
                          distributionMode === 'custom'
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Personalizada
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {computedSessionAllocations.map((alloc) => {
                      const pct =
                        pendingCompletion.session.activeSeconds > 0
                          ? Math.round(
                              (alloc.durationSeconds /
                                pendingCompletion.session.activeSeconds) *
                                100
                            )
                          : 0;
                      return (
                        <div
                          key={alloc.name}
                          className="flex items-center justify-between gap-2 text-xs bg-[#0f131c] border border-white/[0.07] rounded-md px-2.5 py-1.5"
                        >
                          <span className="text-slate-200 truncate">{alloc.name}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            {distributionMode === 'custom' && (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={1000}
                                  value={customWeights[alloc.name] ?? ''}
                                  onChange={(e) =>
                                    setCustomWeights((prev) => ({
                                      ...prev,
                                      [alloc.name]: e.target.value,
                                    }))
                                  }
                                  placeholder="1"
                                  className="w-14 h-6 px-1.5 rounded bg-[#161b26] border border-white/[0.1] text-[11px] font-mono text-white text-right tabular-nums"
                                />
                                <span className="text-[10px] text-slate-500">peso</span>
                              </div>
                            )}
                            <span className="text-[11px] font-mono text-sky-300 tabular-nums">
                              {formatDurationSeconds(alloc.durationSeconds)} · {pct}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Botão para expandir detalhes extras opcionais */}
            <div className="flex items-center justify-between pt-0.5">
              <button
                type="button"
                onClick={() => setShowExtraDetails((v) => !v)}
                className="text-[11px] text-slate-400 hover:text-sky-300 transition-colors"
              >
                {showExtraDetails
                  ? 'Ocultar detalhes extras (foco, questões, objetivo)'
                  : '+ Adicionar foco, questões, objetivo ou anotações (opcional)'}
              </button>
            </div>

            {showExtraDetails && (
              <div className="space-y-2.5 rounded-lg border border-white/[0.07] bg-[#181a1f] p-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Objetivo (opcional)
                  </label>
                  <input
                    type="text"
                    value={newObjective}
                    onChange={(e) => setNewObjective(e.target.value)}
                    placeholder="Ex: Fixação / Revisão"
                    className="w-full h-8 px-3 rounded-lg bg-[#12151c] border border-white/[0.09] text-xs text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OBJECTIVE_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setNewObjective(s)}
                      className={`px-2 py-0.5 rounded border text-[10.5px] ${
                        newObjective === s
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/[0.07] bg-[#12151c] text-slate-400 hover:text-white'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="px-3.5 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300"
              >
                Descartar
              </button>
              <button
                type="submit"
                disabled={savingFinish || !selectedActDiscipline}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Check size={13} />
                <span>
                  {savingFinish
                    ? 'Salvando...'
                    : `Criar Atividade (${formatDurationSeconds(
                        pendingCompletion.session.activeSeconds
                      )})`}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function StudyIntelligentTimer({
  entries,
  disciplines = [],
  plans = [],
  activePlanId = null,
  activities = [],
  activeTimer,
  pendingCompletion,
  sessionQuestionsDone = 0,
  sessionQuestionsCorrect = 0,
  onStartTimer,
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
  onToggleSound,
  onUpdateTimerSettings,
  timerSyncError,
  onClearTimerSyncError,
  onLinkPendingToExistingEntry,
  onCreateEntryFromPendingSession,
  onSaveActivity,
  onUpdateActivity,
  onDismissPendingCompletion,
}: StudyIntelligentTimerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Sempre inicia no modo Livre (Contagem Livre)
  const [mode, setMode] = useState<TimerMode>('stopwatch');
  const [actionType, setActionType] = useState<StudySessionActionType>('estudo');
  const [targetMinutes, setTargetMinutes] = useState<number>(50);
  const [pomoFocus, setPomoFocus] = useState<number>(() => {
    if (typeof window === 'undefined') return 25;
    try {
      const parsed = JSON.parse(
        window.localStorage.getItem('study_planner_pomodoro_prefs_v1') || '{}'
      ) as { focus?: number };
      const v = Number(parsed.focus);
      return Number.isFinite(v) && v >= 1 && v <= 180 ? Math.round(v) : 25;
    } catch {
      return 25;
    }
  });
  const [pomoShortBreak, setPomoShortBreak] = useState<number>(() => {
    if (typeof window === 'undefined') return 5;
    try {
      const parsed = JSON.parse(
        window.localStorage.getItem('study_planner_pomodoro_prefs_v1') || '{}'
      ) as { shortBreak?: number };
      const v = Number(parsed.shortBreak);
      return Number.isFinite(v) && v >= 1 && v <= 60 ? Math.round(v) : 5;
    } catch {
      return 5;
    }
  });
  const [pomoLongBreak, setPomoLongBreak] = useState<number>(() => {
    if (typeof window === 'undefined') return 15;
    try {
      const parsed = JSON.parse(
        window.localStorage.getItem('study_planner_pomodoro_prefs_v1') || '{}'
      ) as { longBreak?: number };
      const v = Number(parsed.longBreak);
      return Number.isFinite(v) && v >= 1 && v <= 120 ? Math.round(v) : 15;
    } catch {
      return 15;
    }
  });
  const [pomoCyclesLong, setPomoCyclesLong] = useState<number>(() => {
    if (typeof window === 'undefined') return 4;
    try {
      const parsed = JSON.parse(
        window.localStorage.getItem('study_planner_pomodoro_prefs_v1') || '{}'
      ) as { cyclesBeforeLong?: number };
      const v = Number(parsed.cyclesBeforeLong);
      return Number.isFinite(v) && v >= 1 && v <= 12 ? Math.round(v) : 4;
    } catch {
      return 4;
    }
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [autoStartBreaks, setAutoStartBreaks] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const parsed = JSON.parse(
        window.localStorage.getItem('study_planner_pomodoro_prefs_v1') || '{}'
      ) as { autoStartBreaks?: boolean };
      return parsed.autoStartBreaks !== false;
    } catch {
      return true;
    }
  });
  const [pomoSettingsOpen, setPomoSettingsOpen] = useState<boolean>(false);

  const [sourceKind, setSourceKind] = useState<'activity' | 'free'>('free');
  const [selectedActivityId, setSelectedActivityId] = useState<string>(() => {
    const firstPlanned = activities.find((a) => !a.actualDate);
    return firstPlanned?.id ?? activities[0]?.id ?? '';
  });
  const [activitySearch, setActivitySearch] = useState('');
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerSearch, setLinkPickerSearch] = useState('');
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  const [freeDisciplineId, setFreeDisciplineId] = useState<string>('');
  const [freeDiscipline, setFreeDiscipline] = useState<string>('');
  const [freeSubjectTitle, setFreeSubjectTitle] = useState<string>('');
  const [liveTopicInput, setLiveTopicInput] = useState<string>('');
  const [topicSwitcherOpen, setTopicSwitcherOpen] = useState<boolean>(false);

  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [customPauseReason, setCustomPauseReason] = useState('');
  const [visualStyle, setVisualStyle] = useState<TimerVisualStyle>('orbital');
  const [accentTheme, setAccentTheme] = useState<TimerAccentTheme>('sky');
  const [fullscreenFocus, setFullscreenFocus] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        'study_planner_pomodoro_prefs_v1',
        JSON.stringify({
          focus: pomoFocus,
          shortBreak: pomoShortBreak,
          longBreak: pomoLongBreak,
          cyclesBeforeLong: pomoCyclesLong,
          autoStartBreaks,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [autoStartBreaks, pomoCyclesLong, pomoFocus, pomoLongBreak, pomoShortBreak]);

  useEffect(() => {
    const ms = activeTimer ? 1000 : 15000;
    const id = setInterval(() => setNowMs(Date.now()), ms);
    return () => clearInterval(id);
  }, [activeTimer]);

  const todayKey = useMemo(() => formatLocalDateKey(new Date(nowMs)), [nowMs]);

  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const sortedActivities = useMemo(() => {
    return [...activities].sort((a, b) => {
      const aPlanned = a.actualDate ? 0 : 1;
      const bPlanned = b.actualDate ? 0 : 1;
      if (aPlanned !== bPlanned) return bPlanned - aPlanned;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [activities]);

  const filteredSetupActivities = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    if (!q) return sortedActivities;
    return sortedActivities.filter((a) =>
      `${a.subject} ${a.disciplineName} ${a.objective ?? ''}`.toLowerCase().includes(q)
    );
  }, [sortedActivities, activitySearch]);

  const filteredActivePickerActivities = useMemo(() => {
    const q = linkPickerSearch.trim().toLowerCase();
    if (!q) return sortedActivities;
    return sortedActivities.filter((a) =>
      `${a.subject} ${a.disciplineName} ${a.objective ?? ''}`.toLowerCase().includes(q)
    );
  }, [sortedActivities, linkPickerSearch]);

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) ?? sortedActivities[0] ?? null,
    [activities, selectedActivityId, sortedActivities]
  );

  const selectedFreeDisc = useMemo(
    () => activeDisciplines.find((d) => d.id === freeDisciplineId) ?? null,
    [activeDisciplines, freeDisciplineId]
  );

  const live = useMemo(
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

  const liveTopicSeconds = useMemo(
    () => (activeTimer ? computeLiveTopicSeconds(activeTimer, nowMs) : {}),
    [activeTimer, nowMs]
  );

  const activeTimerTopics = useMemo(() => {
    if (!activeTimer) return [];
    const fromState = normalizeTopicNames([
      ...(activeTimer.topicItems ?? []),
      ...Object.keys(liveTopicSeconds),
    ]);
    if (fromState.length > 0) return fromState;
    if (activeLinkedActivity) {
      return getActivityTopics(activeLinkedActivity).map((t) => t.name);
    }
    return activeTimer.subjectTitle ? [activeTimer.subjectTitle] : [];
  }, [activeTimer, activeLinkedActivity, liveTopicSeconds]);

  const activeTimerDiscipline = useMemo(() => {
    const discId = activeLinkedActivity?.disciplineId ?? activeTimer?.disciplineId;
    if (!discId) return null;
    return activeDisciplines.find((d) => d.id === discId) ?? null;
  }, [activeDisciplines, activeLinkedActivity?.disciplineId, activeTimer?.disciplineId]);

  const effectiveFreeTopics = useMemo(() => {
    const typed = freeSubjectTitle.trim();
    return typed ? normalizeTopicNames([typed]) : [];
  }, [freeSubjectTitle]);

  const buildConfiguredStartTopics = () => {
    if (sourceKind === 'activity' && selectedActivity) {
      return getActivityTopics(selectedActivity).map((t) => t.name);
    }
    return effectiveFreeTopics;
  };

  const handleStartConfigured = () => {
    let activityId: string | null = null;
    let disciplineId: string | null = selectedFreeDisc?.id ?? null;
    let blockType: StudyBlockType = actionTypeToBlockType(actionType);
    let discipline = selectedFreeDisc?.name ?? freeDiscipline.trim();
    const topicItems = buildConfiguredStartTopics();
    let subjectTitle =
      topicItems.length > 0 ? formatTopicsPackageTitle(topicItems) : '';
    let resolvedAction = actionType;
    let resolvedTargetMinutes = targetMinutes;

    if (sourceKind === 'activity' && selectedActivity) {
      activityId = selectedActivity.id;
      disciplineId = selectedActivity.disciplineId;
      blockType = selectedActivity.blockType;
      discipline = selectedActivity.disciplineName;
      subjectTitle = selectedActivity.subject;
      resolvedAction = blockTypeToActionType(selectedActivity.blockType);
      if (
        mode === 'countdown' &&
        !selectedActivity.actualDate &&
        selectedActivity.durationSeconds >= 300
      ) {
        resolvedTargetMinutes = Math.round(selectedActivity.durationSeconds / 60);
      }
    }

    setMenuOpen(false);
    setLinkPickerOpen(false);
    setShowSummary(false);

    onStartTimer({
      entryId: null,
      cycleItemId: null,
      activityId,
      disciplineId,
      planId: null,
      blockType,
      discipline: discipline || undefined,
      subjectTitle: subjectTitle || undefined,
      topicItems: topicItems.length > 0 ? topicItems : undefined,
      actionType: resolvedAction,
      mode,
      targetMinutes: resolvedTargetMinutes,
      pomodoroFocusMinutes: pomoFocus,
      pomodoroShortBreakMinutes: pomoShortBreak,
      pomodoroLongBreakMinutes: pomoLongBreak,
      pomodoroCyclesBeforeLongBreak: pomoCyclesLong,
      soundEnabled,
      autoStartBreaks,
    });
  };

  const activeDisplayText =
    activeTimer && live
      ? activeTimer.mode === 'stopwatch'
        ? formatClockHms(live.activeSeconds)
        : activeTimer.mode === 'countdown' && live.isPhaseFinished
        ? `+${formatClockHms(live.phaseActiveSeconds - live.phaseLimitSeconds)}`
        : formatClockHms(live.remainingSeconds)
      : mode === 'pomodoro'
      ? formatClockHms(pomoFocus * 60)
      : mode === 'countdown'
      ? formatClockHms(targetMinutes * 60)
      : '00:00:00';

  const activePhaseBadge =
    activeTimer && live
      ? activeTimer.isPaused
        ? 'Pausado'
        : activeTimer.mode === 'pomodoro'
        ? phaseLabel(activeTimer.pomodoroPhase)
        : activeTimer.mode === 'countdown'
        ? live.isPhaseFinished
          ? 'Meta Batida'
          : 'Meta Fixa'
        : 'Contagem Livre'
      : mode === 'pomodoro'
      ? `Pomodoro ${pomoFocus}/${pomoShortBreak}`
      : mode === 'countdown'
      ? `Meta ${targetMinutes}m`
      : 'Contagem Livre';

  const activeProgress3D =
    activeTimer && live
      ? activeTimer.mode === 'stopwatch'
        ? (live.activeSeconds % 3600) / 3600
        : live.progressRatio
      : 0.72;

  const isRunning = Boolean(activeTimer && live);
  const segmentCount = 48;
  const clampedProgress = Math.max(0, Math.min(1, activeProgress3D || 0));
  const litSegments = Math.max(
    isRunning ? 1 : 0,
    Math.round(clampedProgress * segmentCount)
  );
  const cycleSlotsCount = Math.max(
    2,
    Math.min(6, activeTimer ? activeTimer.pomodoroCyclesBeforeLongBreak : pomoCyclesLong)
  );
  const completedCycles = activeTimer ? activeTimer.pomodoroCyclesCompleted : 0;
  const currentCycleIndex = completedCycles % cycleSlotsCount;

  const liveActiveSeconds = live?.activeSeconds ?? 0;
  const livePausedSeconds = live?.pausedSeconds ?? 0;
  const livePauseCount = live?.pauseCount ?? 0;
  const totalSessionSeconds = liveActiveSeconds + livePausedSeconds;
  const focusEfficiencyPct =
    totalSessionSeconds > 0
      ? Math.round((liveActiveSeconds / totalSessionSeconds) * 100)
      : 100;
  const questionAccuracyPct =
    sessionQuestionsDone > 0
      ? Math.round((sessionQuestionsCorrect / sessionQuestionsDone) * 100)
      : null;
  const isPhaseFinished = Boolean(live?.isPhaseFinished);
  const summaryVisible = showSummary || isPhaseFinished;

  const headerSubtitle = useMemo(() => {
    if (activeTimer && live) {
      const actionLabel = ACTION_LABELS[activeTimer.actionType];
      const modeLabel =
        activeTimer.mode === 'pomodoro'
          ? `Pomodoro ${activeTimer.pomodoroFocusMinutes}/${activeTimer.pomodoroShortBreakMinutes}`
          : activeTimer.mode === 'countdown'
          ? `Meta ${Math.max(1, Math.round((activeTimer.targetSeconds || 3000) / 60))}m`
          : 'Contagem Livre';
      const context =
        activeLinkedActivity?.disciplineName ||
        activeTimer.discipline ||
        activeLinkedActivity?.subject ||
        activeTimer.subjectTitle ||
        '';
      return context
        ? `${actionLabel} • ${modeLabel} • ${context}`
        : `${actionLabel} • ${modeLabel}`;
    }
    const baseMode =
      mode === 'pomodoro'
        ? `Pomodoro ${pomoFocus}/${pomoShortBreak}`
        : mode === 'countdown'
        ? `Meta ${targetMinutes}m`
        : 'Contagem Livre';
    return `${ACTION_LABELS[actionType]} • ${baseMode}`;
  }, [
    actionType,
    activeLinkedActivity?.disciplineName,
    activeLinkedActivity?.subject,
    activeTimer,
    live,
    mode,
    pomoFocus,
    pomoShortBreak,
    targetMinutes,
  ]);

  const dialModeLabel = useMemo(() => {
    if (activeTimer) {
      if (activeTimer.mode === 'pomodoro') {
        return phaseLabel(activeTimer.pomodoroPhase);
      }
      if (activeTimer.mode === 'countdown') return 'Meta Fixa';
      return 'Contagem Livre';
    }
    if (mode === 'pomodoro') return 'Pomodoro';
    if (mode === 'countdown') return 'Meta Fixa';
    return 'Contagem Livre';
  }, [activeTimer, mode]);

  const dialStatusLabel = useMemo(() => {
    if (!activeTimer || !live) return 'Pronto para começar';
    if (live.isPhaseFinished) return 'Tempo finalizado';
    if (activeTimer.isPaused) return 'Pausado';
    if (activeTimer.mode === 'pomodoro' && activeTimer.pomodoroPhase !== 'focus') {
      return 'Em descanso';
    }
    return 'Em foco';
  }, [activeTimer, live]);

  const timePresetValue = useMemo(() => {
    if (mode === 'stopwatch') return 'stopwatch:0';
    if (mode === 'countdown') return `countdown:${targetMinutes}`;
    return `pomodoro:${pomoFocus}:${pomoShortBreak}:${pomoLongBreak}`;
  }, [mode, pomoFocus, pomoLongBreak, pomoShortBreak, targetMinutes]);

  const knownTimePresetValues = useMemo(
    () =>
      new Set([
        'pomodoro:25:5:15',
        'pomodoro:50:10:20',
        'pomodoro:45:15:25',
        'countdown:25',
        'countdown:50',
        'countdown:60',
        'countdown:90',
        'stopwatch:0',
      ]),
    []
  );

  const handleTimePresetChange = (val: string) => {
    const parts = val.split(':');
    const kind = parts[0];
    if (kind === 'stopwatch') {
      setMode('stopwatch');
      setPomoSettingsOpen(false);
      return;
    }
    if (kind === 'countdown') {
      setMode('countdown');
      setPomoSettingsOpen(false);
      setTargetMinutes(Math.max(1, Math.min(480, Number(parts[1]) || 50)));
      return;
    }
    if (kind === 'pomodoro') {
      setMode('pomodoro');
      if (parts[1] !== 'custom') {
        setPomoFocus(Math.max(1, Math.min(180, Number(parts[1]) || 25)));
        setPomoShortBreak(Math.max(1, Math.min(60, Number(parts[2]) || 5)));
        setPomoLongBreak(Math.max(1, Math.min(120, Number(parts[3]) || 15)));
      }
      setPomoSettingsOpen(true);
    }
  };

  const isPomodoroContext = isRunning
    ? activeTimer?.mode === 'pomodoro'
    : mode === 'pomodoro';
  const effectivePomoFocus =
    isRunning && activeTimer ? activeTimer.pomodoroFocusMinutes : pomoFocus;
  const effectivePomoShortBreak =
    isRunning && activeTimer ? activeTimer.pomodoroShortBreakMinutes : pomoShortBreak;
  const effectivePomoLongBreak =
    isRunning && activeTimer ? activeTimer.pomodoroLongBreakMinutes : pomoLongBreak;
  const effectivePomoCyclesLong =
    isRunning && activeTimer ? activeTimer.pomodoroCyclesBeforeLongBreak : pomoCyclesLong;
  const effectiveAutoStartBreaks =
    isRunning && activeTimer ? activeTimer.autoStartBreaks : autoStartBreaks;

  const updatePomodoroSetting = (patch: {
    pomodoroFocusMinutes?: number;
    pomodoroShortBreakMinutes?: number;
    pomodoroLongBreakMinutes?: number;
    pomodoroCyclesBeforeLongBreak?: number;
    autoStartBreaks?: boolean;
  }) => {
    if (patch.pomodoroFocusMinutes !== undefined) {
      setPomoFocus(Math.max(1, Math.min(180, Math.round(patch.pomodoroFocusMinutes || 1))));
    }
    if (patch.pomodoroShortBreakMinutes !== undefined) {
      setPomoShortBreak(
        Math.max(1, Math.min(60, Math.round(patch.pomodoroShortBreakMinutes || 1)))
      );
    }
    if (patch.pomodoroLongBreakMinutes !== undefined) {
      setPomoLongBreak(
        Math.max(1, Math.min(120, Math.round(patch.pomodoroLongBreakMinutes || 1)))
      );
    }
    if (patch.pomodoroCyclesBeforeLongBreak !== undefined) {
      setPomoCyclesLong(
        Math.max(1, Math.min(12, Math.round(patch.pomodoroCyclesBeforeLongBreak || 1)))
      );
    }
    if (patch.autoStartBreaks !== undefined) {
      setAutoStartBreaks(Boolean(patch.autoStartBreaks));
    }
    if (isRunning && activeTimer?.mode === 'pomodoro' && onUpdateTimerSettings) {
      onUpdateTimerSettings(patch);
    }
  };

  const primaryStartLabel =
    mode === 'pomodoro'
      ? 'Iniciar Pomodoro'
      : mode === 'countdown'
      ? 'Iniciar Meta'
      : 'Iniciar Cronômetro';

  const stageTitle =
    activeTimer && live
      ? activeTimer.activeTopic && activeTimerTopics.length >= 2
        ? activeTimer.activeTopic
        : activeLinkedActivity?.subject ||
          activeTimer.subjectTitle ||
          activeTimer.discipline ||
          'Cronômetro'
      : 'Cronômetro';

  const stageSubtitle =
    activeTimer && live
      ? activeLinkedActivity?.disciplineName ||
        activeTimer.discipline ||
        ACTION_LABELS[activeTimer.actionType]
      : headerSubtitle;

  return (
    <div className="space-y-4">
      <section className="relative rounded-2xl bg-[#111216] border border-white/[0.07] px-4 py-4 sm:px-6 sm:py-5 flex flex-col justify-between min-h-[540px]">
        {/* 1. Cabeçalho Minimalista (Topo) */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-white/[0.08] bg-[#171920] text-blue-400 flex items-center justify-center shrink-0">
              <Clock size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-semibold text-white leading-tight truncate">
                Cronômetro
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">{headerSubtitle}</p>
            </div>
          </div>

          <div className="relative flex items-center gap-2 shrink-0">
            {/* Pílula compacta com as 4 bolinhas do ciclo e contador da fase (ex: 35/48) */}
            <button
              type="button"
              onClick={() => setShowSummary((v) => !v)}
              title="Ver resumo da sessão"
              className={`h-8 px-3 rounded-full border inline-flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 ${
                summaryVisible
                  ? 'border-blue-500/45 bg-blue-500/12 text-white'
                  : 'border-white/[0.09] bg-[#171920] hover:bg-white/[0.06] text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                {Array.from({ length: cycleSlotsCount }).map((_, idx) => {
                  const completed = isRunning && idx < currentCycleIndex;
                  const current = isRunning && idx === currentCycleIndex;
                  return (
                    <span
                      key={idx}
                      className={`w-1.5 h-1.5 rounded-full transition-colors ${
                        completed
                          ? 'bg-emerald-400'
                          : current
                          ? 'bg-blue-400'
                          : 'bg-slate-600'
                      }`}
                    />
                  );
                })}
              </span>
              <span className="font-mono text-[11px] font-medium tabular-nums text-slate-300">
                {litSegments}/{segmentCount}
              </span>
            </button>

            {isPomodoroContext && (
              <button
                type="button"
                onClick={() => setPomoSettingsOpen((v) => !v)}
                title="Configurar tempos do Pomodoro"
                className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  pomoSettingsOpen
                    ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                    : 'border-white/[0.08] bg-[#171920] hover:bg-white/[0.06] text-slate-300'
                }`}
              >
                <SlidersHorizontal size={13} />
                <span className="hidden sm:inline">Tempos</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setFullscreenFocus((v) => !v)}
              title={fullscreenFocus ? 'Restaurar' : 'Tela cheia'}
              className="w-8 h-8 rounded-lg border border-white/[0.08] bg-[#171920] hover:bg-white/[0.06] text-slate-300 flex items-center justify-center transition-colors"
            >
              {fullscreenFocus ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              title="Opções do Cronômetro"
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                menuOpen
                  ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                  : 'border-white/[0.08] bg-[#171920] hover:bg-white/[0.06] text-slate-300'
              }`}
            >
              <MoreVertical size={15} />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-10 z-30 w-72 rounded-xl border border-white/[0.1] bg-[#16181f] p-3.5 shadow-2xl space-y-3 text-xs">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-200">
                  <span>Opções do Cronômetro</span>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                </div>

                {/* Controles de áudio e ações contextuais */}
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (isRunning) onToggleSound();
                      else setSoundEnabled((v) => !v);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-white/[0.07] bg-[#12141a] hover:bg-white/[0.04] flex items-center justify-between text-slate-200"
                  >
                    <span className="inline-flex items-center gap-2">
                      {(isRunning ? activeTimer?.soundEnabled : soundEnabled) ? (
                        <Bell size={13} className="text-blue-400" />
                      ) : (
                        <BellOff size={13} className="text-slate-500" />
                      )}
                      <span>Alerta sonoro</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {(isRunning ? activeTimer?.soundEnabled : soundEnabled) ? 'Ativo' : 'Mudo'}
                    </span>
                  </button>

                  {isRunning && activeTimer ? (
                    <>
                      {onLinkActiveTimer && (
                        <button
                          type="button"
                          onClick={() => {
                            setLinkPickerOpen((v) => !v);
                            setMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.05] text-slate-200 flex items-center gap-2 text-left"
                        >
                          <Link2 size={13} className="text-blue-400" />
                          <span>
                            {activeLinkedActivity ? 'Trocar atividade vinculada' : 'Vincular atividade'}
                          </span>
                        </button>
                      )}

                      {(onSwitchTimerTopic || onAddTimerTopic) && (
                        <button
                          type="button"
                          onClick={() => {
                            setTopicSwitcherOpen((v) => !v);
                            setMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.05] text-slate-200 flex items-center gap-2 text-left"
                        >
                          <Layers size={13} className="text-blue-400" />
                          <span>Alternar / adicionar assunto</span>
                        </button>
                      )}

                      {!activeTimer.isPaused && (
                        <button
                          type="button"
                          onClick={() => {
                            setPauseMenuOpen((v) => !v);
                            setMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.05] text-amber-200 flex items-center gap-2 text-left"
                        >
                          <Pause size={13} />
                          <span>Pausar com motivo...</span>
                        </button>
                      )}

                      {activeTimer.mode === 'pomodoro' && (
                        <button
                          type="button"
                          onClick={() => {
                            onAdvancePomodoroPhase();
                            setMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.05] text-slate-200 flex items-center gap-2 text-left"
                        >
                          <SkipForward size={13} className="text-blue-400" />
                          <span>Avançar fase Pomodoro</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onResetCurrentPhase();
                          setMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.05] text-slate-200 flex items-center gap-2 text-left"
                      >
                        <RotateCcw size={13} className="text-slate-400" />
                        <span>Reiniciar fase atual</span>
                      </button>

                      <div className="pt-1 border-t border-white/[0.07]">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            if (liveActiveSeconds < 10) {
                              onCancelTimer();
                            } else {
                              setConfirmCancelOpen(true);
                            }
                          }}
                          className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-rose-300 flex items-center gap-2 text-left"
                        >
                          <Trash2 size={13} />
                          <span>Descartar sessão</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {activities.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setLinkPickerOpen((v) => !v);
                            setMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg border border-white/[0.07] bg-[#12141a] hover:bg-white/[0.04] flex items-center justify-between text-slate-200"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Link2 size={13} className="text-blue-400" />
                            <span>Vincular atividade planejada</span>
                          </span>
                          {sourceKind === 'activity' && selectedActivity && (
                            <span className="text-[10px] text-blue-300 font-mono">Ativo</span>
                          )}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Personalização do visor e tempos */}
                <div className="space-y-2 pt-2.5 border-t border-white/[0.07]">
                  <div className="text-[11px] font-medium text-slate-400">Visor</div>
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
                        onClick={() => setVisualStyle(id)}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 border transition-colors ${
                          visualStyle === id
                            ? 'border-blue-500/50 bg-blue-500/15 text-white'
                            : 'border-white/[0.07] bg-[#12141a] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Icon size={11} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {isPomodoroContext && (
                  <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
                    <div className="text-[11px] font-medium text-slate-400">
                      Tempos Pomodoro (min)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Foco</label>
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={effectivePomoFocus}
                          onChange={(e) =>
                            updatePomodoroSetting({
                              pomodoroFocusMinutes: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Pausa Curta
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={effectivePomoShortBreak}
                          onChange={(e) =>
                            updatePomodoroSetting({
                              pomodoroShortBreakMinutes: Math.max(
                                1,
                                Number(e.target.value) || 1
                              ),
                            })
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Pausa Longa
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={effectivePomoLongBreak}
                          onChange={(e) =>
                            updatePomodoroSetting({
                              pomodoroLongBreakMinutes: Math.max(
                                1,
                                Number(e.target.value) || 1
                              ),
                            })
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Blocos p/ Longa
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={effectivePomoCyclesLong}
                          onChange={(e) =>
                            updatePomodoroSetting({
                              pomodoroCyclesBeforeLongBreak: Math.max(
                                1,
                                Number(e.target.value) || 1
                              ),
                            })
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={effectiveAutoStartBreaks}
                        onChange={(e) =>
                          updatePomodoroSetting({ autoStartBreaks: e.target.checked })
                        }
                        className="rounded border-white/20 bg-[#101218]"
                      />
                      <span>Troca automática foco/descanso</span>
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {timerSyncError && (
          <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle size={14} className="text-amber-300 shrink-0 mt-0.5" />
              <p className="break-words">{timerSyncError}</p>
            </div>
            {onClearTimerSyncError && (
              <button
                type="button"
                onClick={onClearTimerSyncError}
                className="text-amber-200/80 hover:text-white shrink-0"
                aria-label="Fechar aviso"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}

        {/* Painel compacto de configuração do Pomodoro (ativo ou em preparação) */}
        {isPomodoroContext && pomoSettingsOpen && (
          <div className="mt-3 rounded-xl border border-white/[0.1] bg-[#16181f] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                <SlidersHorizontal size={13} className="text-blue-400" />
                <span>Tempos do Pomodoro (min)</span>
              </span>
              <button
                type="button"
                onClick={() => setPomoSettingsOpen(false)}
                className="text-slate-400 hover:text-white"
                aria-label="Fechar tempos Pomodoro"
              >
                <X size={13} />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">Foco</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={effectivePomoFocus}
                  onChange={(e) =>
                    updatePomodoroSetting({
                      pomodoroFocusMinutes: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-[#111319] border border-white/[0.09] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">Pausa curta</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={effectivePomoShortBreak}
                  onChange={(e) =>
                    updatePomodoroSetting({
                      pomodoroShortBreakMinutes: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-[#111319] border border-white/[0.09] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">Pausa longa</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={effectivePomoLongBreak}
                  onChange={(e) =>
                    updatePomodoroSetting({
                      pomodoroLongBreakMinutes: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-[#111319] border border-white/[0.09] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-blue-500/60"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">
                  Ciclos p/ longa
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={effectivePomoCyclesLong}
                  onChange={(e) =>
                    updatePomodoroSetting({
                      pomodoroCyclesBeforeLongBreak: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg bg-[#111319] border border-white/[0.09] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-blue-500/60"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={effectiveAutoStartBreaks}
                onChange={(e) =>
                  updatePomodoroSetting({ autoStartBreaks: e.target.checked })
                }
                className="rounded border-white/20 bg-[#101218]"
              />
              <span>Troca automática entre foco e descanso</span>
            </label>
          </div>
        )}

        {/* Popovers opcionais acionados pelo menu */}
        {linkPickerOpen && (
          <div className="mt-4 rounded-xl border border-white/[0.1] bg-[#16181f] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                <Link2 size={14} className="text-blue-400" />
                <span>
                  {isRunning ? 'Vincular sessão em andamento' : 'Vincular atividade planejada'}
                </span>
              </span>
              <div className="flex items-center gap-2">
                {((isRunning && activeLinkedActivity && onLinkActiveTimer) ||
                  (!isRunning && sourceKind === 'activity')) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isRunning && onLinkActiveTimer) {
                        onLinkActiveTimer({ activityId: null });
                      } else {
                        setSourceKind('free');
                      }
                      setLinkPickerOpen(false);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-rose-500/35 bg-rose-500/10 text-[11px] text-rose-200 inline-flex items-center gap-1"
                  >
                    <Unlink size={11} />
                    <span>Desvincular</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLinkPickerOpen(false)}
                  className="p-1 text-slate-400 hover:text-white"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="text"
                value={isRunning ? linkPickerSearch : activitySearch}
                onChange={(e) =>
                  isRunning
                    ? setLinkPickerSearch(e.target.value)
                    : setActivitySearch(e.target.value)
                }
                placeholder="Buscar por assunto ou disciplina..."
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#111319] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
              {(isRunning ? filteredActivePickerActivities : filteredSetupActivities).map(
                (item) => {
                  const selected = isRunning
                    ? activeTimer?.activityId === item.id
                    : sourceKind === 'activity' && selectedActivity?.id === item.id;
                  const blockMeta = getStudyBlockMeta(item.blockType);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (isRunning && onLinkActiveTimer) {
                          onLinkActiveTimer({
                            activityId: item.id,
                            disciplineId: item.disciplineId,
                            planId: item.planId ?? activePlanId ?? null,
                            blockType: item.blockType,
                            discipline: item.disciplineName,
                            subjectTitle: item.subject,
                            topicItems: getActivityTopics(item).map((t) => t.name),
                            actionType: blockTypeToActionType(item.blockType),
                          });
                        } else {
                          setSourceKind('activity');
                          setSelectedActivityId(item.id);
                          setActionType(blockTypeToActionType(item.blockType));
                          setFreeDisciplineId(item.disciplineId);
                          setFreeDiscipline(item.disciplineName);
                          setFreeSubjectTitle(item.subject);
                        }
                        setLinkPickerOpen(false);
                      }}
                      className={`text-left p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                        selected
                          ? 'border-blue-500/70 bg-blue-500/15'
                          : 'border-white/[0.07] bg-[#12141a] hover:border-white/[0.2]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">
                          {item.subject}
                        </div>
                        <div className="text-[10.5px] text-slate-400 truncate">
                          {item.disciplineName} · {blockMeta.label}
                        </div>
                      </div>
                      {selected && <Check size={13} className="text-blue-400 shrink-0" />}
                    </button>
                  );
                }
              )}
            </div>
          </div>
        )}

        {isRunning && activeTimer && pauseMenuOpen && !activeTimer.isPaused && (
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#16181f] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Motivo da pausa</span>
              <button
                type="button"
                onClick={() => setPauseMenuOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={13} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {PAUSE_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => {
                    onPauseTimer(reason);
                    setPauseMenuOpen(false);
                  }}
                  className="px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#1d2028] hover:bg-white/[0.07] text-[11px] text-slate-200"
                >
                  {reason}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={customPauseReason}
                onChange={(e) => setCustomPauseReason(e.target.value)}
                placeholder="Outro motivo..."
                className="flex-1 h-8 px-2.5 rounded bg-[#111319] border border-white/[0.08] text-xs text-white focus:outline-none focus:border-blue-500/60"
              />
              <button
                type="button"
                onClick={() => {
                  onPauseTimer(customPauseReason.trim() || 'Pausa manual');
                  setCustomPauseReason('');
                  setPauseMenuOpen(false);
                }}
                className="h-8 px-3 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium"
              >
                Pausar
              </button>
            </div>
          </div>
        )}

        {isRunning && activeTimer && confirmCancelOpen && (
          <div className="mt-4 p-3 rounded-xl border border-rose-500/40 bg-rose-950/25 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-rose-200">
              Descartar sessão e apagar {formatClockHms(liveActiveSeconds)} registrados?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(false)}
                className="px-3 py-1.5 rounded-md border border-white/[0.1] bg-[#181a1f] text-slate-200"
              >
                Continuar estudando
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCancelOpen(false);
                  onCancelTimer();
                }}
                className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-medium"
              >
                Sim, descartar
              </button>
            </div>
          </div>
        )}

        {isRunning &&
          activeTimer &&
          topicSwitcherOpen &&
          (onSwitchTimerTopic || onAddTimerTopic) && (
            <div className="mt-4 p-3.5 rounded-xl border border-white/[0.08] bg-[#16181f] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                  <Layers size={13} className="text-blue-400" />
                  <span>Assuntos nesta sessão</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTopicSwitcherOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X size={13} />
                </button>
              </div>

              {activeTimerTopics.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeTimerTopics.map((topicName) => {
                    const isCurrent =
                      activeTimer.activeTopic?.trim().toLowerCase() ===
                      topicName.trim().toLowerCase();
                    const secs = liveTopicSeconds[topicName] ?? 0;
                    return (
                      <div
                        key={topicName}
                        className={`inline-flex items-center rounded-lg border transition-colors ${
                          isCurrent
                            ? 'border-blue-500/60 bg-blue-500/15 text-white'
                            : 'border-white/[0.09] bg-[#1d212b] text-slate-300 hover:border-blue-500/40 hover:text-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSwitchTimerTopic?.(topicName)}
                          className="px-2.5 py-1.5 text-xs inline-flex items-center gap-2 text-left"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              isCurrent ? 'bg-blue-400' : 'bg-slate-600'
                            }`}
                          />
                          <span className="font-medium truncate max-w-[180px]">
                            {topicName}
                          </span>
                          <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                            {formatClockHms(secs)}
                          </span>
                        </button>
                        {onRemoveTimerTopic && activeTimerTopics.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onRemoveTimerTopic(topicName)}
                            aria-label={`Remover ${topicName}`}
                            className="pr-2 pl-0.5 py-1.5 text-slate-500 hover:text-rose-300"
                          >
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {onAddTimerTopic && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={liveTopicInput}
                    onChange={(e) => setLiveTopicInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && liveTopicInput.trim()) {
                        e.preventDefault();
                        onAddTimerTopic(liveTopicInput, true);
                        setLiveTopicInput('');
                      }
                    }}
                    placeholder="Novo assunto para contar..."
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#11141c] border border-white/[0.09] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={!liveTopicInput.trim()}
                    onClick={() => {
                      if (!liveTopicInput.trim()) return;
                      onAddTimerTopic(liveTopicInput, true);
                      setLiveTopicInput('');
                    }}
                    className="h-8 px-3 rounded-lg border border-white/[0.1] bg-[#1d212b] hover:bg-white/[0.08] disabled:opacity-35 text-xs font-medium text-slate-200 inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus size={12} />
                    <span>Incluir</span>
                  </button>
                </div>
              )}

              {activeTimerDiscipline &&
                (activeTimerDiscipline.subjects ?? []).some(
                  (s) =>
                    !activeTimerTopics.some(
                      (t) => t.toLowerCase() === s.trim().toLowerCase()
                    )
                ) && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {(activeTimerDiscipline.subjects ?? [])
                      .filter(
                        (s) =>
                          !activeTimerTopics.some(
                            (t) => t.toLowerCase() === s.trim().toLowerCase()
                          )
                      )
                      .slice(0, 6)
                      .map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => onAddTimerTopic?.(sug, true)}
                          className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#11141c] hover:border-blue-500/50 text-[10.5px] text-slate-300"
                        >
                          + {sug}
                        </button>
                      ))}
                  </div>
                )}
            </div>
          )}

        {/* 2. Palco Central de Ação (Meio) */}
        <div className="flex-1 flex flex-col items-center justify-center">
          <StudyTimerVisualStage
            isActive={isRunning}
            isPaused={Boolean(activeTimer?.isPaused)}
            mode={activeTimer?.mode ?? mode}
            pomodoroPhase={activeTimer?.pomodoroPhase ?? 'focus'}
            pomodoroCyclesCompleted={completedCycles}
            pomodoroCyclesBeforeLongBreak={cycleSlotsCount}
            displayTimeText={activeDisplayText}
            activeSeconds={liveActiveSeconds}
            pausedSeconds={livePausedSeconds}
            pauseCount={livePauseCount}
            pauses={activeTimer?.pauses}
            progressRatio={activeProgress3D}
            sessionQuestionsDone={sessionQuestionsDone}
            sessionQuestionsCorrect={sessionQuestionsCorrect}
            title={stageTitle}
            subtitle={stageSubtitle}
            phaseBadge={activePhaseBadge}
            modeLabel={dialModeLabel}
            statusLabel={dialStatusLabel}
            isGoalReached={Boolean(activeTimer?.mode === 'countdown' && isPhaseFinished)}
            hideHeader={true}
            visualStyle={visualStyle}
            onChangeVisualStyle={setVisualStyle}
            accentTheme={accentTheme}
            onChangeAccentTheme={setAccentTheme}
            fullscreenFocus={fullscreenFocus}
            onToggleFullscreen={() => setFullscreenFocus((v) => !v)}
            onPause={() => onPauseTimer('Pausa manual')}
            onResume={onResumeTimer}
            onAdvancePhase={onAdvancePomodoroPhase}
            onComplete={onRequestCompleteTimer}
            onCancel={onCancelTimer}
            actionSlot={
              isRunning && activeTimer ? (
                <div className="flex items-center justify-center gap-2.5">
                  {activeTimer.isPaused ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPauseMenuOpen(false);
                        setConfirmCancelOpen(false);
                        onResumeTimer();
                      }}
                      className="px-6 py-2.5 rounded-full border border-white/[0.14] bg-[#1b1e26] hover:bg-white/[0.08] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Play size={13} />
                      <span>Retomar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmCancelOpen(false);
                        onPauseTimer('Pausa manual');
                      }}
                      className="px-6 py-2.5 rounded-full border border-white/[0.12] bg-[#181a20] hover:bg-white/[0.07] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Pause size={13} />
                      <span>Pausar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmCancelOpen(false);
                      setFullscreenFocus(false);
                      onRequestCompleteTimer();
                    }}
                    className="px-6 py-2.5 rounded-full border border-white/[0.12] bg-[#181a20] hover:bg-white/[0.07] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Square size={12} />
                    <span>Encerrar</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleStartConfigured}
                  disabled={sourceKind === 'activity' && !selectedActivity}
                  className="px-7 py-3 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/25 transition-all"
                >
                  <Play size={15} fill="currentColor" />
                  <span>{primaryStartLabel}</span>
                </button>
              )
            }
          />
        </div>

        {/* 4. Modo Resumo (Exibido apenas ao finalizar o tempo ou ao clicar no indicador no topo) */}
        {summaryVisible && (
          <div className="mb-4 max-w-3xl w-full mx-auto rounded-xl border border-white/[0.08] bg-[#16181f] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-200">
                {isPhaseFinished ? 'Resumo da Sessão Concluída' : 'Resumo da Sessão'}
              </span>
              {!isPhaseFinished && (
                <button
                  type="button"
                  onClick={() => setShowSummary(false)}
                  className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1"
                >
                  <X size={12} />
                  <span>Ocultar</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
              <div className="p-3.5">
                <div className="text-[11px] text-slate-400">Foco Líquido</div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-semibold font-mono tabular-nums text-white">
                    {formatClockHms(liveActiveSeconds)}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-blue-400">
                    {focusEfficiencyPct}%
                  </span>
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[11px] text-slate-400">Pausas</div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-semibold font-mono tabular-nums text-white">
                    {livePauseCount}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {formatClockHms(livePausedSeconds)}
                  </span>
                </div>
              </div>

              <div className="p-3.5">
                <div className="text-[11px] text-slate-400">Questões na Sessão</div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-semibold font-mono tabular-nums text-white">
                    {sessionQuestionsDone}
                    <span className="text-xs text-slate-400 font-normal ml-1.5">
                      ({sessionQuestionsCorrect} acertos)
                    </span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-emerald-300">
                    {questionAccuracyPct !== null ? `${questionAccuracyPct}%` : '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. Barra de Configuração Flutuante (Rodapé — visível APENAS no Modo Preparação) */}
        {!isRunning && (
          <div className="w-full max-w-4xl mx-auto">
            <div className="rounded-2xl border border-white/[0.08] bg-[#16181f]/95 p-2 sm:px-3 sm:py-2.5 shadow-xl flex flex-wrap md:flex-nowrap items-center gap-2">
              {/* Tempo */}
              <div className="min-w-[145px] flex-1 md:flex-none md:w-44">
                <label className="sr-only" htmlFor="timer-time-select">
                  Tempo
                </label>
                <select
                  id="timer-time-select"
                  value={timePresetValue}
                  onChange={(e) => handleTimePresetChange(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#111319] border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-blue-500/60"
                >
                  <option value="stopwatch:0">Contagem Livre</option>
                  <option value="pomodoro:25:5:15">Pomodoro 25/5</option>
                  <option value="pomodoro:50:10:20">Pomodoro 50/10</option>
                  <option value="pomodoro:45:15:25">Pomodoro 45/15</option>
                  {mode === 'pomodoro' && !knownTimePresetValues.has(timePresetValue) && (
                    <option value={timePresetValue}>
                      Pomodoro {pomoFocus}/{pomoShortBreak}
                    </option>
                  )}
                  <option value="pomodoro:custom">Pomodoro personalizado...</option>
                  <option value="countdown:25">Meta 25m</option>
                  <option value="countdown:50">Meta 50m</option>
                  <option value="countdown:60">Meta 60m</option>
                  <option value="countdown:90">Meta 90m</option>
                  {mode === 'countdown' && !knownTimePresetValues.has(timePresetValue) && (
                    <option value={timePresetValue}>Meta {targetMinutes}m</option>
                  )}
                </select>
              </div>

              {/* Disciplina */}
              <div className="min-w-[150px] flex-1 md:w-48">
                <label className="sr-only" htmlFor="timer-discipline-select">
                  Disciplina
                </label>
                {activeDisciplines.length > 0 ? (
                  <select
                    id="timer-discipline-select"
                    value={freeDisciplineId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSourceKind('free');
                      setFreeDisciplineId(nextId);
                      const d = activeDisciplines.find((x) => x.id === nextId);
                      setFreeDiscipline(d?.name ?? '');
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#111319] border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-blue-500/60"
                  >
                    <option value="">Disciplina (opcional)</option>
                    {activeDisciplines.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="timer-discipline-select"
                    type="text"
                    value={freeDiscipline}
                    onChange={(e) => {
                      setSourceKind('free');
                      setFreeDiscipline(e.target.value);
                    }}
                    placeholder="Disciplina (opcional)"
                    className="w-full h-9 px-2.5 rounded-lg bg-[#111319] border border-white/[0.08] text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/60"
                  />
                )}
              </div>

              {/* Tipo de Estudo */}
              <div className="min-w-[130px] flex-1 md:flex-none md:w-36">
                <label className="sr-only" htmlFor="timer-action-select">
                  Tipo de Estudo
                </label>
                <select
                  id="timer-action-select"
                  value={actionType}
                  onChange={(e) =>
                    setActionType(e.target.value as StudySessionActionType)
                  }
                  className="w-full h-9 px-2.5 rounded-lg bg-[#111319] border border-white/[0.08] text-xs text-slate-200 focus:outline-none focus:border-blue-500/60"
                >
                  {(['estudo', 'revisao', 'pratica', 'retomada'] as const).map((act) => (
                    <option key={act} value={act}>
                      {ACTION_LABELS[act]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Campo de texto curto para Assunto */}
              <div className="min-w-[170px] flex-[1.4] flex items-center gap-1.5">
                <input
                  type="text"
                  value={
                    sourceKind === 'activity' && selectedActivity
                      ? selectedActivity.subject
                      : freeSubjectTitle
                  }
                  onChange={(e) => {
                    if (sourceKind === 'activity') setSourceKind('free');
                    setFreeSubjectTitle(e.target.value);
                  }}
                  placeholder="Assunto (opcional)..."
                  aria-label="Assunto"
                  className="w-full h-9 px-3 rounded-lg bg-[#111319] border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500/60"
                />
                {sourceKind === 'activity' && selectedActivity && (
                  <button
                    type="button"
                    onClick={() => {
                      setSourceKind('free');
                      setFreeSubjectTitle('');
                    }}
                    title="Desvincular atividade"
                    className="w-8 h-9 rounded-lg border border-white/[0.08] bg-[#111319] text-slate-400 hover:text-white flex items-center justify-center shrink-0"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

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
          onLinkPendingToExistingEntry={onLinkPendingToExistingEntry}
          onCreateEntryFromPendingSession={onCreateEntryFromPendingSession}
          onSaveActivity={onSaveActivity}
          onUpdateActivity={onUpdateActivity}
          onDismiss={onDismissPendingCompletion}
        />
      )}
    </div>
  );
}
