'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart2,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  Clock,
  Coffee,
  Compass,
  Flame,
  Hourglass,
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
  Square,
  Timer,
  Trash2,
  Unlink,
  X,
  Zap,
} from 'lucide-react';
import StudyTimerVisualStage, {
  TIMER_ACCENT_THEMES,
  type TimerAccentTheme,
  type TimerVisualStyle,
} from './StudyTimerVisualStage';
import { ACTION_GAME_META } from './studyPlannerGameUi';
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

const POMODORO_PRESETS = [
  { id: '25_5', label: '25 / 5 · Clássico', focus: 25, short: 5, long: 15 },
  { id: '50_10', label: '50 / 10 · Profundo', focus: 50, short: 10, long: 20 },
  { id: '45_15', label: '45 / 15 · Bloco', focus: 45, short: 15, long: 25 },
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
  onLinkPendingToExistingEntry,
  onCreateEntryFromPendingSession,
  onSaveActivity,
  onUpdateActivity,
  onDismissPendingCompletion,
}: StudyIntelligentTimerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [mode, setMode] = useState<TimerMode>('pomodoro');
  const [actionType, setActionType] = useState<StudySessionActionType>('estudo');
  const [targetMinutes, setTargetMinutes] = useState<number>(50);
  const [pomoFocus, setPomoFocus] = useState<number>(25);
  const [pomoShortBreak, setPomoShortBreak] = useState<number>(5);
  const [pomoLongBreak, setPomoLongBreak] = useState<number>(15);
  const [pomoCyclesLong, setPomoCyclesLong] = useState<number>(4);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [autoStartBreaks, setAutoStartBreaks] = useState<boolean>(true);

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
  const [freeTopics, setFreeTopics] = useState<string[]>([]);
  const [liveTopicInput, setLiveTopicInput] = useState<string>('');

  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [customPauseReason, setCustomPauseReason] = useState('');
  const [view3D, setView3D] = useState(true);
  const [showSetup3D, setShowSetup3D] = useState(true);
  const [visualStyle, setVisualStyle] = useState<TimerVisualStyle>('orbital');
  const [accentTheme, setAccentTheme] = useState<TimerAccentTheme>('sky');
  const [fullscreenFocus, setFullscreenFocus] = useState(false);
  const [setupPrefsOpen, setSetupPrefsOpen] = useState(false);
  const [activeMenuOpen, setActiveMenuOpen] = useState(false);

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
    return typed ? normalizeTopicNames([...freeTopics, typed]) : freeTopics;
  }, [freeTopics, freeSubjectTitle]);

  const todayLoggedActivities = useMemo(
    () =>
      activities
        .filter((a) => a.actualDate === todayKey)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [activities, todayKey]
  );

  const todayTotalSeconds = useMemo(
    () => todayLoggedActivities.reduce((acc, a) => acc + (a.durationSeconds || 0), 0),
    [todayLoggedActivities]
  );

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

  const ringRadius = 92;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringDashOffset = live
    ? activeTimer?.mode === 'stopwatch'
      ? ringCirc * (1 - ((live.activeSeconds % 3600) / 3600))
      : ringCirc * (1 - live.progressRatio)
    : 0;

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

  return (
    <div className="space-y-5">
      {activeTimer && live ? (
        <section className="rounded-xl bg-[#18191e] border border-white/[0.07] p-4 sm:p-6 space-y-5">
          {/* Cabeçalho limpo do Cronômetro Ativo */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-sky-500/35 bg-[#131418] text-sky-300 flex items-center justify-center shrink-0">
                <Clock size={19} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-semibold text-white truncate">
                  {activeTimer.activeTopic && activeTimerTopics.length >= 2
                    ? `${activeTimer.activeTopic} · (${activeTimerTopics.length} assuntos)`
                    : activeLinkedActivity?.subject ||
                      activeTimer.subjectTitle ||
                      activeTimer.discipline ||
                      'Cronômetro'}
                </h3>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-mono tabular-nums">
                  <span className="text-sky-300 font-sans font-medium">
                    {ACTION_LABELS[activeTimer.actionType]}
                  </span>
                  {(activeLinkedActivity?.disciplineName || activeTimer.discipline) && (
                    <>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-200 font-sans">
                        {activeLinkedActivity?.disciplineName || activeTimer.discipline}
                      </span>
                    </>
                  )}
                  <span className="text-slate-600">·</span>
                  <span>Início {formatIsoClock(activeTimer.startedAt).slice(0, 5)}</span>
                  <span className="text-slate-600">·</span>
                  {activeLinkedActivity ? (
                    <span className="text-sky-300/90 font-sans inline-flex items-center gap-1">
                      <Link2 size={10} />
                      Atividade vinculada
                    </span>
                  ) : (
                    <span className="text-slate-500 font-sans">Sem vínculo</span>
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
              {onLinkActiveTimer && (
                <button
                  type="button"
                  onClick={() => setLinkPickerOpen((v) => !v)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                    linkPickerOpen || activeLinkedActivity
                      ? 'border-sky-500/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                      : 'border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-200'
                  }`}
                >
                  <Link2 size={13} />
                  <span>{activeLinkedActivity ? 'Trocar Vínculo' : 'Vincular Atividade'}</span>
                </button>
              )}

              {view3D && (
                <button
                  type="button"
                  onClick={() => setFullscreenFocus((v) => !v)}
                  title={fullscreenFocus ? 'Restaurar' : 'Tela cheia'}
                  className="w-8 h-8 rounded-lg border border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300 flex items-center justify-center transition-colors"
                >
                  {fullscreenFocus ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveMenuOpen((v) => !v)}
                title="Preferências e opções da sessão"
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                  activeMenuOpen
                    ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                    : 'border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300'
                }`}
              >
                <MoreVertical size={15} />
              </button>

              {activeMenuOpen && (
                <div className="absolute right-0 top-10 z-30 w-64 rounded-xl border border-white/[0.12] bg-[#16181d] p-3 shadow-2xl space-y-2.5 text-xs">
                  {view3D && (
                    <div className="space-y-2 pb-2 border-b border-white/[0.07]">
                      <div className="text-[11px] font-medium text-slate-400">Visor & Cor</div>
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
                                ? 'border-sky-500/50 bg-sky-500/20 text-white'
                                : 'border-white/[0.07] bg-[#12151c] text-slate-400 hover:text-white'
                            }`}
                          >
                            <Icon size={11} />
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(Object.keys(TIMER_ACCENT_THEMES) as TimerAccentTheme[]).map((tid) => {
                          const spec = TIMER_ACCENT_THEMES[tid];
                          return (
                            <button
                              key={tid}
                              type="button"
                              onClick={() => setAccentTheme(tid)}
                              className={`px-1.5 py-1 rounded border text-[10px] flex items-center justify-center gap-1 ${
                                accentTheme === tid
                                  ? 'border-white text-white bg-white/[0.08]'
                                  : 'border-white/[0.08] text-slate-400 hover:text-white'
                              }`}
                            >
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: spec.primary }}
                              />
                              <span>{spec.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setView3D((v) => !v);
                        setActiveMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center gap-2 text-left"
                    >
                      <Compass size={13} className="text-sky-400" />
                      <span>{view3D ? 'Usar Anel Simples' : 'Usar Visor Completo'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onToggleSound();
                        setActiveMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center gap-2 text-left"
                    >
                      {activeTimer.soundEnabled ? (
                        <>
                          <Bell size={13} className="text-blue-400" />
                          <span>Som ativo (Silenciar)</span>
                        </>
                      ) : (
                        <>
                          <BellOff size={13} className="text-slate-500" />
                          <span>Mudo (Ativar som)</span>
                        </>
                      )}
                    </button>

                    {activeTimer.mode === 'pomodoro' && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetCurrentPhase();
                          setActiveMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center gap-2 text-left"
                      >
                        <RotateCcw size={13} className="text-slate-400" />
                        <span>Reiniciar fase</span>
                      </button>
                    )}

                    {!activeTimer.isPaused && (
                      <button
                        type="button"
                        onClick={() => {
                          setPauseMenuOpen((v) => !v);
                          setActiveMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-amber-200 flex items-center gap-2 text-left"
                      >
                        <Pause size={13} />
                        <span>Pausar com motivo...</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-1 border-t border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMenuOpen(false);
                        onCancelTimer();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-rose-300 flex items-center gap-2 text-left"
                    >
                      <Trash2 size={13} />
                      <span>Descartar sessão</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {linkPickerOpen && onLinkActiveTimer && (
            <div className="rounded-xl border border-sky-500/35 bg-[#16181d] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-sky-200 flex items-center gap-1.5">
                  <Link2 size={14} />
                  <span>Vincular Cronômetro em Andamento a uma Atividade</span>
                </div>
                <div className="flex items-center gap-2">
                  {activeLinkedActivity && (
                    <button
                      type="button"
                      onClick={() => {
                        onLinkActiveTimer({ activityId: null });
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
                  value={linkPickerSearch}
                  onChange={(e) => setLinkPickerSearch(e.target.value)}
                  placeholder="Buscar por assunto ou disciplina..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#11151d] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              {filteredActivePickerActivities.length === 0 ? (
                <div className="text-xs text-slate-400 py-3 text-center">
                  Nenhuma atividade cadastrada. Você poderá criar uma nova ao concluir a sessão.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                  {filteredActivePickerActivities.map((item) => {
                    const selected = activeTimer.activityId === item.id;
                    const blockMeta = getStudyBlockMeta(item.blockType);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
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
                          setLinkPickerOpen(false);
                        }}
                        className={`text-left p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                          selected
                            ? 'border-sky-500 bg-sky-500/15'
                            : 'border-white/[0.07] bg-[#12161f] hover:border-white/[0.2]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-white truncate">
                              {item.subject}
                            </span>
                            {!item.actualDate && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[9px] text-amber-200 shrink-0">
                                Prog.
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-slate-400 truncate">
                            {item.disciplineName} · {blockMeta.label}
                          </div>
                        </div>
                        {selected && <Check size={13} className="text-sky-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {view3D ? (
            <StudyTimerVisualStage
              isActive={true}
              isPaused={activeTimer.isPaused}
              mode={activeTimer.mode}
              pomodoroPhase={activeTimer.pomodoroPhase}
              pomodoroCyclesCompleted={activeTimer.pomodoroCyclesCompleted}
              pomodoroCyclesBeforeLongBreak={activeTimer.pomodoroCyclesBeforeLongBreak}
              displayTimeText={activeDisplayText}
              activeSeconds={live.activeSeconds}
              pausedSeconds={live.pausedSeconds}
              pauseCount={live.pauseCount}
              pauses={activeTimer.pauses}
              progressRatio={activeProgress3D}
              sessionQuestionsDone={sessionQuestionsDone}
              sessionQuestionsCorrect={sessionQuestionsCorrect}
              title={
                activeTimer.activeTopic && activeTimerTopics.length >= 2
                  ? activeTimer.activeTopic
                  : activeLinkedActivity?.subject ||
                    activeTimer.subjectTitle ||
                    activeTimer.discipline ||
                    'Sessão de Estudo'
              }
              subtitle={
                activeTimer.activeTopic && activeTimerTopics.length >= 2
                  ? `${activeLinkedActivity?.disciplineName || activeTimer.discipline || ACTION_LABELS[activeTimer.actionType]} · Pacote (${activeTimerTopics.length})`
                  : activeLinkedActivity?.disciplineName ||
                    activeTimer.discipline ||
                    ACTION_LABELS[activeTimer.actionType]
              }
              phaseBadge={activePhaseBadge}
              isGoalReached={activeTimer.mode === 'countdown' && live.isPhaseFinished}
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
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-4">
              <div className="relative w-[220px] h-[220px] flex items-center justify-center">
                <svg
                  className="w-full h-full -rotate-90"
                  viewBox="0 0 210 210"
                  aria-hidden="true"
                >
                  <circle
                    cx="105"
                    cy="105"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="8"
                  />
                  <circle
                    cx="105"
                    cy="105"
                    r={ringRadius}
                    fill="none"
                    stroke={
                      activeTimer.isPaused
                        ? '#f59e0b'
                        : activeTimer.mode === 'pomodoro' &&
                          activeTimer.pomodoroPhase !== 'focus'
                        ? '#10b981'
                        : '#3b82f6'
                    }
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringDashOffset}
                    className="transition-all duration-500"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                  <span className="text-[11px] font-medium text-slate-400">
                    {activePhaseBadge}
                  </span>

                  <div className="text-3xl sm:text-4xl font-semibold text-white font-mono tabular-nums tracking-tight mt-1">
                    {activeDisplayText}
                  </div>

                  <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-1.5">
                    {formatClockHms(live.activeSeconds)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-4">
            {!view3D && (
              <div className="grid grid-cols-2 sm:grid-cols-5 rounded-xl border border-white/[0.07] bg-[#131418] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07]">
                <div className="px-3.5 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Líquido</div>
                  <div className="text-base font-semibold text-white font-mono tabular-nums mt-0.5">
                    {formatClockHms(live.activeSeconds)}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Pausado</div>
                  <div className="text-base font-semibold text-amber-300 font-mono tabular-nums mt-0.5">
                    {formatClockHms(live.pausedSeconds)}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Pausas</div>
                  <div className="text-base font-semibold text-white font-mono tabular-nums mt-0.5">
                    {live.pauseCount}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Questões</div>
                  <div className="text-base font-semibold text-emerald-300 font-mono tabular-nums mt-0.5">
                    {sessionQuestionsDone}
                    {sessionQuestionsDone > 0 && (
                      <span className="text-xs text-slate-400 font-normal ml-1">
                        ({sessionQuestionsCorrect})
                      </span>
                    )}
                  </div>
                </div>
                <div className="px-3.5 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Pomodoros</div>
                  <div className="text-base font-semibold text-sky-300 font-mono tabular-nums mt-0.5">
                    {activeTimer.pomodoroCyclesCompleted}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {/* Barra principal completa de controle do cronômetro */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl border border-white/[0.07] bg-[#131418]">
                <div className="flex flex-wrap items-center gap-2">
                  {activeTimer.isPaused ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPauseMenuOpen(false);
                        setConfirmCancelOpen(false);
                        onResumeTimer();
                      }}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
                    >
                      <Play size={13} />
                      <span>Retomar</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmCancelOpen(false);
                          onPauseTimer('Pausa manual');
                        }}
                        className="px-4 py-2 rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Pause size={13} />
                        <span>Pausar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConfirmCancelOpen(false);
                          onPauseTimer('Água / Café');
                        }}
                        className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#1e2128] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center gap-1.5"
                      >
                        <Coffee size={13} className="text-amber-300" />
                        <span>Café</span>
                      </button>
                    </>
                  )}

                  {activeTimer.mode === 'pomodoro' && (
                    <button
                      type="button"
                      onClick={onAdvancePomodoroPhase}
                      className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#1e2128] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <SkipForward size={13} className="text-blue-400" />
                      <span>
                        {activeTimer.pomodoroPhase === 'focus' ? 'Descanso' : 'Foco'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmCancelOpen(false);
                      onStartTimer({
                        entryId: activeTimer.entryId ?? null,
                        cycleItemId: activeTimer.cycleItemId ?? null,
                        activityId: activeTimer.activityId ?? null,
                        disciplineId: activeTimer.disciplineId ?? null,
                        planId: activeTimer.planId ?? null,
                        blockType: activeTimer.blockType,
                        discipline: activeTimer.discipline,
                        subjectTitle: activeTimer.subjectTitle,
                        topicItems: activeTimerTopics.length > 0 ? activeTimerTopics : undefined,
                        actionType: activeTimer.actionType,
                        mode: activeTimer.mode,
                        targetMinutes: Math.max(1, Math.round((activeTimer.targetSeconds || 3000) / 60)),
                        pomodoroFocusMinutes: activeTimer.pomodoroFocusMinutes,
                        pomodoroShortBreakMinutes: activeTimer.pomodoroShortBreakMinutes,
                        pomodoroLongBreakMinutes: activeTimer.pomodoroLongBreakMinutes,
                        pomodoroCyclesBeforeLongBreak: activeTimer.pomodoroCyclesBeforeLongBreak,
                        soundEnabled: activeTimer.soundEnabled,
                        autoStartBreaks: activeTimer.autoStartBreaks,
                      });
                    }}
                    title="Zerar o tempo desta sessão e recomeçar"
                    className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#1e2128] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw size={13} className="text-slate-300" />
                    <span>Reiniciar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (live.activeSeconds < 10) {
                        onCancelTimer();
                      } else {
                        setConfirmCancelOpen((v) => !v);
                      }
                    }}
                    className="px-3 py-2 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <X size={13} />
                    <span>Cancelar</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setConfirmCancelOpen(false);
                    onRequestCompleteTimer();
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Square size={12} />
                  <span>Concluir & Salvar ({formatClockHms(live.activeSeconds)})</span>
                </button>
              </div>

              {/* Seletor ao vivo do pacote de assuntos ("Passar cronômetro para...") */}
              {(onSwitchTimerTopic || onAddTimerTopic) && (
                <div className="p-3 rounded-xl border border-white/[0.08] bg-[#16181d] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                      <Layers size={13} className="text-sky-400" />
                      <span>
                        {activeTimerTopics.length >= 2
                          ? `Passar cronômetro entre assuntos (${activeTimerTopics.length})`
                          : 'Assunto(s) em contagem nesta sessão'}
                      </span>
                    </div>
                    {activeTimer.activeTopic && (
                      <span className="text-[11px] text-emerald-300 font-mono tabular-nums">
                        Contando: {activeTimer.activeTopic}
                      </span>
                    )}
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
                                ? 'border-emerald-500/60 bg-emerald-500/15 text-white'
                                : 'border-white/[0.09] bg-[#1d212b] text-slate-300 hover:border-sky-500/50 hover:text-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSwitchTimerTopic?.(topicName)}
                              title={
                                isCurrent
                                  ? 'Assunto recebendo o tempo agora'
                                  : `Passar cronômetro para ${topicName}`
                              }
                              className="px-2.5 py-1.5 text-xs inline-flex items-center gap-2 text-left"
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  isCurrent
                                    ? activeTimer.isPaused
                                      ? 'bg-amber-400'
                                      : 'bg-emerald-400'
                                    : 'bg-slate-600'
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
                    <div className="flex flex-wrap items-center gap-2">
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
                        placeholder="Adicionar outro assunto e passar o tempo para ele..."
                        className="flex-1 min-w-[200px] h-8 px-2.5 rounded-lg bg-[#11141c] border border-white/[0.09] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        disabled={!liveTopicInput.trim()}
                        onClick={() => {
                          if (!liveTopicInput.trim()) return;
                          onAddTimerTopic(liveTopicInput, true);
                          setLiveTopicInput('');
                        }}
                        className="h-8 px-3 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 text-xs font-medium text-sky-200 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        <Plus size={12} />
                        <span>Incluir & Passar Tempo</span>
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
                        <span className="text-[10px] text-slate-500 mr-1">
                          Outros da disciplina:
                        </span>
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
                              className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#11141c] hover:border-sky-500/50 text-[10.5px] text-slate-300"
                            >
                              + {sug}
                            </button>
                          ))}
                      </div>
                    )}
                </div>
              )}

              {/* Troca rápida de disciplina durante a contagem livre */}
              {onLinkActiveTimer && !activeLinkedActivity && activeDisciplines.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg border border-white/[0.07] bg-[#181a1f]">
                  <span className="text-[11px] text-slate-400 shrink-0">
                    Disciplina desta sessão:
                  </span>
                  <select
                    value={activeTimer.disciplineId ?? ''}
                    onChange={(e) => {
                      const chosen = activeDisciplines.find((d) => d.id === e.target.value);
                      onLinkActiveTimer({
                        activityId: null,
                        disciplineId: chosen?.id ?? null,
                        discipline: chosen?.name ?? undefined,
                      });
                    }}
                    className="h-7 px-2 rounded bg-[#12151c] border border-white/[0.09] text-xs text-white"
                  >
                    <option value="">Escolher ao concluir...</option>
                    {activeDisciplines.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {confirmCancelOpen && (
                <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-950/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-rose-200">
                    Cancelar sessão e descartar {formatClockHms(live.activeSeconds)} registrados?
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
                      Sim, cancelar
                    </button>
                  </div>
                </div>
              )}

              {pauseMenuOpen && !activeTimer.isPaused && (
                <div className="p-3 rounded-lg border border-white/[0.08] bg-[#181a1f] space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PAUSE_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => {
                          onPauseTimer(reason);
                          setPauseMenuOpen(false);
                        }}
                        className="px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#202020] hover:bg-white/[0.07] text-[11px] text-slate-200"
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
                      placeholder="Motivo..."
                      className="flex-1 h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.08] text-xs text-white focus:outline-none focus:border-blue-500/60"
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
            </div>

            {activeTimer.pauses.length > 0 && (
              <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-2">
                {activeTimer.pauses.map((p, idx) => (
                  <div
                    key={`live-p-${idx}`}
                    className="px-2.5 py-1 rounded-md border border-white/[0.07] bg-[#181a1f] text-[11px] font-mono text-slate-300 tabular-nums"
                  >
                    #{idx + 1} · {formatIsoClock(p.pausedAt).slice(0, 5)} →{' '}
                    {p.resumedAt ? formatIsoClock(p.resumedAt).slice(0, 5) : 'pausa'}
                    {p.reason ? (
                      <span className="font-sans text-slate-400 ml-1.5">
                        ({p.reason})
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-xl bg-[#18191e] border border-white/[0.07] p-5 sm:p-6 space-y-5">
          {/* Topo único do Card do Cronômetro */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-sky-500/35 bg-[#131418] text-sky-300 flex items-center justify-center shrink-0">
                <Clock size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-semibold text-white truncate">
                  {sourceKind === 'activity' && selectedActivity
                    ? selectedActivity.subject
                    : effectiveFreeTopics.length > 0
                    ? formatTopicsPackageTitle(effectiveFreeTopics)
                    : selectedFreeDisc?.name ||
                      freeDiscipline.trim() ||
                      'Cronômetro'}
                </h3>
                <div className="text-[11px] font-mono text-sky-300 tabular-nums">
                  {activePhaseBadge} ·{' '}
                  {sourceKind === 'activity' && selectedActivity
                    ? `${selectedActivity.disciplineName} · ${getStudyBlockMeta(selectedActivity.blockType).label}`
                    : ACTION_LABELS[actionType]}
                </div>
              </div>
            </div>

            <div className="relative flex items-center gap-1.5 shrink-0">
              {showSetup3D && (
                <button
                  type="button"
                  onClick={() => setFullscreenFocus((v) => !v)}
                  title={fullscreenFocus ? 'Restaurar' : 'Tela cheia'}
                  className="w-8 h-8 rounded-lg border border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300 flex items-center justify-center transition-colors"
                >
                  {fullscreenFocus ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSetupPrefsOpen((v) => !v)}
                title="Preferências do Cronômetro"
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                  setupPrefsOpen
                    ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                    : 'border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300'
                }`}
              >
                <MoreVertical size={15} />
              </button>

              {setupPrefsOpen && (
                <div className="absolute right-0 top-10 z-30 w-72 rounded-xl border border-white/[0.12] bg-[#16181d] p-4 shadow-2xl space-y-3.5 text-xs">
                  <div className="text-[11px] font-semibold text-slate-200">
                    Preferências do Cronômetro
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setShowSetup3D((v) => !v)}
                      className="w-full px-2.5 py-2 rounded-lg border border-white/[0.07] bg-[#12151c] hover:bg-white/[0.04] flex items-center justify-between text-slate-200"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Compass size={13} className="text-sky-400" />
                        <span>Painel visual</span>
                      </span>
                      <span className="text-[11px] font-mono text-sky-300">
                        {showSetup3D ? 'Ativo' : 'Oculto'}
                      </span>
                    </button>

                    {showSetup3D && (
                      <div className="p-2 rounded-lg border border-white/[0.07] bg-[#12151c] space-y-2">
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
                              className={`px-2 py-1.5 rounded text-[11px] font-medium inline-flex items-center justify-center gap-1 border ${
                                visualStyle === id
                                  ? 'border-sky-500/50 bg-sky-500/20 text-white'
                                  : 'border-white/[0.07] bg-[#0e1118] text-slate-400 hover:text-white'
                              }`}
                            >
                              <Icon size={11} />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {(Object.keys(TIMER_ACCENT_THEMES) as TimerAccentTheme[]).map((tid) => {
                            const spec = TIMER_ACCENT_THEMES[tid];
                            return (
                              <button
                                key={tid}
                                type="button"
                                onClick={() => setAccentTheme(tid)}
                                className={`px-1.5 py-1 rounded border text-[10px] flex items-center justify-center gap-1 ${
                                  accentTheme === tid
                                    ? 'border-white text-white bg-white/[0.08]'
                                    : 'border-white/[0.08] text-slate-400 hover:text-white'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-sm shrink-0"
                                  style={{ backgroundColor: spec.primary }}
                                />
                                <span>{spec.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setSoundEnabled((v) => !v)}
                      className="w-full px-2.5 py-2 rounded-lg border border-white/[0.07] bg-[#12151c] hover:bg-white/[0.04] flex items-center justify-between text-slate-200"
                    >
                      <span className="inline-flex items-center gap-2">
                        {soundEnabled ? (
                          <Bell size={13} className="text-blue-400" />
                        ) : (
                          <BellOff size={13} className="text-slate-500" />
                        )}
                        <span>Alerta sonoro</span>
                      </span>
                      <span className="text-[11px] font-mono text-blue-300">
                        {soundEnabled ? 'Ativo' : 'Mudo'}
                      </span>
                    </button>
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.07] space-y-2.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      Tempos Pomodoro (min)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Foco
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={180}
                          value={pomoFocus}
                          onChange={(e) =>
                            setPomoFocus(Math.max(5, Number(e.target.value) || 25))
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
                          value={pomoShortBreak}
                          onChange={(e) =>
                            setPomoShortBreak(Math.max(1, Number(e.target.value) || 5))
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
                          min={5}
                          max={60}
                          value={pomoLongBreak}
                          onChange={(e) =>
                            setPomoLongBreak(Math.max(5, Number(e.target.value) || 15))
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
                          min={2}
                          max={8}
                          value={pomoCyclesLong}
                          onChange={(e) =>
                            setPomoCyclesLong(Math.max(2, Number(e.target.value) || 4))
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={autoStartBreaks}
                        onChange={(e) => setAutoStartBreaks(e.target.checked)}
                        className="rounded border-white/20 bg-[#101218]"
                      />
                      <span>Troca automática foco/descanso</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          {showSetup3D && (
            <StudyTimerVisualStage
              isActive={false}
              isPaused={false}
              mode={mode}
              pomodoroPhase="focus"
              pomodoroCyclesCompleted={0}
              pomodoroCyclesBeforeLongBreak={pomoCyclesLong}
              displayTimeText={activeDisplayText}
              activeSeconds={0}
              pausedSeconds={0}
              pauseCount={0}
              progressRatio={activeProgress3D}
              title={
                sourceKind === 'activity' && selectedActivity
                  ? selectedActivity.subject
                  : effectiveFreeTopics.length > 0
                  ? formatTopicsPackageTitle(effectiveFreeTopics)
                  : selectedFreeDisc?.name ||
                    freeDiscipline.trim() ||
                    'Cronômetro'
              }
              subtitle={
                sourceKind === 'activity' && selectedActivity
                  ? selectedActivity.disciplineName
                  : selectedFreeDisc?.name ||
                    freeDiscipline.trim() ||
                    ACTION_LABELS[actionType]
              }
              phaseBadge={activePhaseBadge}
              hideHeader={true}
              visualStyle={visualStyle}
              onChangeVisualStyle={setVisualStyle}
              accentTheme={accentTheme}
              onChangeAccentTheme={setAccentTheme}
              fullscreenFocus={fullscreenFocus}
              onToggleFullscreen={() => setFullscreenFocus((v) => !v)}
            />
          )}

          {/* Barra de início imediato logo abaixo do visor */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl border border-white/[0.08] bg-[#131418]">
            <button
              type="button"
              onClick={handleStartConfigured}
              disabled={sourceKind === 'activity' && !selectedActivity}
              className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Play size={14} />
              <span>
                {mode === 'stopwatch'
                  ? 'Iniciar Cronômetro Agora'
                  : mode === 'pomodoro'
                  ? `Iniciar Pomodoro (${pomoFocus}/${pomoShortBreak})`
                  : `Iniciar Meta (${targetMinutes}m)`}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const act = sourceKind === 'activity' ? selectedActivity : null;
                  const topicItems = buildConfiguredStartTopics();
                  onStartTimer({
                    activityId: act?.id ?? null,
                    disciplineId: act?.disciplineId ?? selectedFreeDisc?.id ?? null,
                    blockType: act?.blockType ?? actionTypeToBlockType(actionType),
                    discipline: act?.disciplineName ?? (selectedFreeDisc?.name || undefined),
                    subjectTitle:
                      act?.subject ??
                      (topicItems.length > 0 ? formatTopicsPackageTitle(topicItems) : undefined),
                    topicItems: topicItems.length > 0 ? topicItems : undefined,
                    actionType: act ? blockTypeToActionType(act.blockType) : actionType,
                    mode: 'stopwatch',
                    targetMinutes: 50,
                    pomodoroFocusMinutes: 25,
                    pomodoroShortBreakMinutes: 5,
                    pomodoroLongBreakMinutes: 15,
                    pomodoroCyclesBeforeLongBreak: 4,
                    soundEnabled,
                    autoStartBreaks: true,
                  });
                }}
                className="px-3 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Timer size={13} />
                <span>Livre (00:00)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = sourceKind === 'activity' ? selectedActivity : null;
                  const topicItems = buildConfiguredStartTopics();
                  onStartTimer({
                    activityId: act?.id ?? null,
                    disciplineId: act?.disciplineId ?? selectedFreeDisc?.id ?? null,
                    blockType: act?.blockType ?? actionTypeToBlockType(actionType),
                    discipline: act?.disciplineName ?? (selectedFreeDisc?.name || undefined),
                    subjectTitle:
                      act?.subject ??
                      (topicItems.length > 0 ? formatTopicsPackageTitle(topicItems) : undefined),
                    topicItems: topicItems.length > 0 ? topicItems : undefined,
                    actionType: act ? blockTypeToActionType(act.blockType) : actionType,
                    mode: 'pomodoro',
                    targetMinutes: 25,
                    pomodoroFocusMinutes: 25,
                    pomodoroShortBreakMinutes: 5,
                    pomodoroLongBreakMinutes: 15,
                    pomodoroCyclesBeforeLongBreak: 4,
                    soundEnabled,
                    autoStartBreaks: true,
                  });
                }}
                className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#1b202b] hover:bg-white/[0.07] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Flame size={13} className="text-amber-300" />
                <span>25/5</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = sourceKind === 'activity' ? selectedActivity : null;
                  const topicItems = buildConfiguredStartTopics();
                  onStartTimer({
                    activityId: act?.id ?? null,
                    disciplineId: act?.disciplineId ?? selectedFreeDisc?.id ?? null,
                    blockType: act?.blockType ?? actionTypeToBlockType(actionType),
                    discipline: act?.disciplineName ?? (selectedFreeDisc?.name || undefined),
                    subjectTitle:
                      act?.subject ??
                      (topicItems.length > 0 ? formatTopicsPackageTitle(topicItems) : undefined),
                    topicItems: topicItems.length > 0 ? topicItems : undefined,
                    actionType: act ? blockTypeToActionType(act.blockType) : actionType,
                    mode: 'countdown',
                    targetMinutes: 50,
                    pomodoroFocusMinutes: 25,
                    pomodoroShortBreakMinutes: 5,
                    pomodoroLongBreakMinutes: 15,
                    pomodoroCyclesBeforeLongBreak: 4,
                    soundEnabled,
                    autoStartBreaks: true,
                  });
                }}
                className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#1b202b] hover:bg-white/[0.07] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Hourglass size={13} className="text-sky-300" />
                <span>50m</span>
              </button>
            </div>
          </div>

          {/* Configuração Estruturada em 3 Blocos Claros */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 space-y-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                1. Modo de Contagem
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pomodoro', label: 'Pomodoro', Icon: Flame, iconCls: 'text-amber-300' },
                    { id: 'countdown', label: 'Meta Fixa', Icon: Hourglass, iconCls: 'text-sky-300' },
                    { id: 'stopwatch', label: 'Contagem Livre', Icon: Timer, iconCls: 'text-emerald-300' },
                  ] as const
                ).map((m) => {
                  const ModeIcon = m.Icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className={`px-2.5 py-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        mode === m.id
                          ? 'border-blue-500/60 bg-blue-500/12 text-white'
                          : 'border-white/[0.08] bg-[#181a1f] text-slate-300 hover:bg-white/[0.05]'
                      }`}
                    >
                      <ModeIcon size={14} className={m.iconCls} />
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {mode === 'pomodoro' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] flex flex-wrap items-center gap-1.5">
                  {POMODORO_PRESETS.map((pr) => {
                    const active =
                      pomoFocus === pr.focus &&
                      pomoShortBreak === pr.short &&
                      pomoLongBreak === pr.long;
                    return (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => {
                          setPomoFocus(pr.focus);
                          setPomoShortBreak(pr.short);
                          setPomoLongBreak(pr.long);
                        }}
                        className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
                          active
                            ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                            : 'border-white/[0.08] bg-[#202020] text-slate-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        {pr.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {mode === 'countdown' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] flex flex-wrap items-center gap-1.5">
                  {[25, 45, 50, 60, 90, 120].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTargetMinutes(m)}
                      className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono border ${
                        targetMinutes === m
                          ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                          : 'border-white/[0.08] bg-[#202020] text-slate-300'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={5}
                    max={360}
                    value={targetMinutes}
                    onChange={(e) =>
                      setTargetMinutes(Math.max(5, Number(e.target.value) || 50))
                    }
                    aria-label="Minutos customizados"
                    className="w-16 h-7 px-2 rounded bg-[#14161a] border border-white/[0.09] text-xs font-mono text-white ml-auto"
                  />
                </div>
              )}
            </div>

            <div className="lg:col-span-6 space-y-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                2. O que está estudando? (opcional — pode escolher depois ao salvar)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSourceKind('free')}
                  className={`px-2 py-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    sourceKind === 'free'
                      ? 'border-emerald-500/60 bg-emerald-500/12 text-white'
                      : 'border-white/[0.08] bg-[#181a1f] text-slate-300'
                  }`}
                >
                  <Zap size={13} className="text-emerald-300" />
                  <span>Tempo Livre / Nova Atividade</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceKind('activity')}
                  className={`px-2 py-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    sourceKind === 'activity'
                      ? 'border-sky-500/70 bg-sky-500/15 text-white'
                      : 'border-white/[0.08] bg-[#181a1f] text-slate-300'
                  }`}
                >
                  <Layers size={13} className="text-sky-300" />
                  <span>Vincular a Atividade</span>
                </button>
              </div>

              {sourceKind === 'activity' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] space-y-2.5">
                  {activities.length === 0 ? (
                    <div className="text-xs text-slate-400">
                      Nenhuma atividade cadastrada ainda. Use &ldquo;Sessão Livre&rdquo; ou registre
                      uma atividade na Bancada.
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search
                          size={12}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
                        />
                        <input
                          type="text"
                          value={activitySearch}
                          onChange={(e) => setActivitySearch(e.target.value)}
                          placeholder="Buscar atividade programada ou realizada..."
                          className="w-full h-8 pl-7 pr-2.5 rounded-lg bg-[#14161a] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-sky-500/60"
                        />
                      </div>

                      <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                        {filteredSetupActivities.map((item) => {
                          const selected = selectedActivity?.id === item.id;
                          const disc = activeDisciplines.find(
                            (d) => d.id === item.disciplineId
                          );
                          const colorMeta = getDisciplineColorMeta(disc?.color);
                          const blockMeta = getStudyBlockMeta(item.blockType);
                          const isPlanned = !item.actualDate;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setSelectedActivityId(item.id);
                                setActionType(blockTypeToActionType(item.blockType));
                              }}
                              className={`w-full text-left p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2.5 ${
                                selected
                                  ? 'border-sky-500/70 bg-sky-500/15'
                                  : 'border-white/[0.07] bg-[#12151c] hover:border-white/[0.18]'
                              }`}
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`}
                                  />
                                  <span className="text-xs font-medium text-white truncate">
                                    {item.subject}
                                  </span>
                                  {isPlanned && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[9.5px] text-amber-200 inline-flex items-center gap-1 shrink-0">
                                      <CalendarClock size={9} />
                                      Programada
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10.5px] text-slate-400 truncate pl-3.5">
                                  {item.disciplineName} · {blockMeta.label} ·{' '}
                                  {item.durationSeconds > 0
                                    ? formatDurationSeconds(item.durationSeconds)
                                    : 'Não iniciado'}
                                </div>
                              </div>
                              {selected && (
                                <Check size={13} className="text-sky-400 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {sourceKind === 'free' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeDisciplines.length > 0 ? (
                      <select
                        value={freeDisciplineId}
                        onChange={(e) => {
                          setFreeDisciplineId(e.target.value);
                          const d = activeDisciplines.find(
                            (x) => x.id === e.target.value
                          );
                          setFreeDiscipline(d?.name ?? '');
                        }}
                        className="w-full h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                      >
                        <option value="">Selecionar disciplina (opcional)</option>
                        {activeDisciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={freeDiscipline}
                        onChange={(e) => setFreeDiscipline(e.target.value)}
                        placeholder="Matéria (opcional)"
                        className="w-full h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                      />
                    )}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={freeSubjectTitle}
                        onChange={(e) => setFreeSubjectTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && freeSubjectTitle.trim()) {
                            e.preventDefault();
                            setFreeTopics((prev) =>
                              normalizeTopicNames([...prev, freeSubjectTitle])
                            );
                            setFreeSubjectTitle('');
                          }
                        }}
                        placeholder={
                          freeTopics.length > 0
                            ? 'Outro assunto (Enter)...'
                            : 'Assunto(s) (Enter p/ vários)'
                        }
                        className="flex-1 min-w-0 h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={!freeSubjectTitle.trim()}
                        onClick={() => {
                          if (!freeSubjectTitle.trim()) return;
                          setFreeTopics((prev) =>
                            normalizeTopicNames([...prev, freeSubjectTitle])
                          );
                          setFreeSubjectTitle('');
                        }}
                        title="Incluir no pacote de assuntos"
                        className="h-8 px-2.5 rounded border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 text-xs text-sky-200 inline-flex items-center shrink-0"
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>
                  {freeTopics.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {freeTopics.map((topicName) => (
                        <span
                          key={topicName}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-500/40 bg-sky-500/15 text-[11px] text-sky-100"
                        >
                          <span>{topicName}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setFreeTopics((prev) =>
                                prev.filter(
                                  (t) => t.toLowerCase() !== topicName.toLowerCase()
                                )
                              )
                            }
                            className="text-sky-300 hover:text-white"
                          >
                            <X size={10} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {(selectedFreeDisc?.subjects ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {(selectedFreeDisc?.subjects ?? []).slice(0, 10).map((sug) => {
                        const selected = freeTopics.some(
                          (t) => t.toLowerCase() === sug.trim().toLowerCase()
                        );
                        return (
                          <button
                            key={sug}
                            type="button"
                            onClick={() =>
                              setFreeTopics((prev) => {
                                const exists = prev.some(
                                  (t) => t.toLowerCase() === sug.trim().toLowerCase()
                                );
                                return exists
                                  ? prev.filter(
                                      (t) => t.toLowerCase() !== sug.trim().toLowerCase()
                                    )
                                  : normalizeTopicNames([...prev, sug]);
                              })
                            }
                            className={`px-2 py-0.5 rounded border text-[10.5px] inline-flex items-center gap-1 ${
                              selected
                                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                                : 'border-white/[0.08] bg-[#12151c] hover:border-sky-500/40 text-slate-300'
                            }`}
                          >
                            {selected && <Check size={9} className="text-sky-300" />}
                            <span>{sug}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {(['estudo', 'revisao', 'pratica', 'retomada'] as const).map((act) => {
                  const ActIcon = ACTION_GAME_META[act].Icon;
                  return (
                    <button
                      key={act}
                      type="button"
                      onClick={() => setActionType(act)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 ${
                        actionType === act
                          ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                          : 'border-white/[0.08] bg-[#131418] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <ActIcon size={12} className={ACTION_GAME_META[act].colorCls} />
                      <span>{ACTION_LABELS[act]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Resumo de hoje direto na aba do cronômetro */}
          {todayLoggedActivities.length > 0 && (
            <div className="p-4 rounded-xl border border-white/[0.07] bg-[#181a1f] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Clock size={14} className="text-emerald-400" />
                  <span>Registrado hoje ({todayLoggedActivities.length})</span>
                </div>
                <span className="text-xs font-mono font-semibold text-emerald-300 tabular-nums">
                  Total hoje: {formatDurationSeconds(todayTotalSeconds)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {todayLoggedActivities.slice(0, 6).map((item) => {
                  const disc = activeDisciplines.find((d) => d.id === item.disciplineId);
                  const colorMeta = getDisciplineColorMeta(disc?.color);
                  const blockMeta = getStudyBlockMeta(item.blockType);
                  return (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg border border-white/[0.07] bg-[#13161d] flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                          <span className="text-xs font-medium text-white truncate">
                            {item.disciplineName}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate pl-3.5">
                          {item.subject} · {blockMeta.label} ·{' '}
                          <span className="text-emerald-300 font-mono">
                            {formatDurationSeconds(item.durationSeconds)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const topicItems = getActivityTopics(item).map((t) => t.name);
                          onStartTimer({
                            activityId: null,
                            disciplineId: item.disciplineId,
                            blockType: item.blockType,
                            discipline: item.disciplineName,
                            subjectTitle: item.subject,
                            topicItems: topicItems.length > 0 ? topicItems : undefined,
                            actionType: blockTypeToActionType(item.blockType),
                            mode,
                            targetMinutes,
                            pomodoroFocusMinutes: pomoFocus,
                            pomodoroShortBreakMinutes: pomoShortBreak,
                            pomodoroLongBreakMinutes: pomoLongBreak,
                            pomodoroCyclesBeforeLongBreak: pomoCyclesLong,
                            soundEnabled,
                            autoStartBreaks,
                          });
                        }}
                        title="Iniciar nova contagem nesta disciplina"
                        className="w-7 h-7 rounded-lg border border-white/[0.09] bg-[#1b202b] hover:bg-blue-600 hover:border-blue-500 text-slate-200 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                      >
                        <Play size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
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
