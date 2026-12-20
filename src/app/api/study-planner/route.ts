import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { verifyRequestSupabaseUser } from '@/lib/serverAuth';
import {
  loadTimerStateFromDedicatedMeta,
  loadUserBundleFromDedicatedTables,
  readLegacyPlannerBackup,
  saveTimerStateToDedicatedMeta,
  saveUserBundleToDedicatedTables,
  type DedicatedPlannerBundle,
  type LegacyMigrationSummary,
  type TopicRenameHint,
} from '@/lib/studyPlannerDb';
import {
  addDaysToDateKey,
  advancePlanCycleState,
  deduplicateActiveDisciplineColors,
  DEFAULT_STUDY_CYCLE_CONFIG,
  DISCIPLINE_COLOR_OPTIONS,
  findDisciplineUsingColor,
  getDifficultyMetaPlan,
  getDisciplineColorMeta,
  getNextAvailableDisciplineColor,
  getStatusMeta,
  makeTrailSubtopicKey,
  makeTrailTopicKey,
  normalizeTopicNames,
  STUDY_DIFFICULTY_OPTIONS,
  STUDY_MOOD_OPTIONS,
  STUDY_STATUS_OPTIONS,
  type ActiveTimerState,
  type CompletedPendingSession,
  type PomodoroPhase,
  type StudyActivityRecord,
  type StudyActivityTopicAllocation,
  type StudyBlockType,
  type StudyCycleConfig,
  type StudyCycleItem,
  type StudyCycleRepeatMode,
  type StudyDifficultyType,
  type StudyDiscipline,
  type StudyFocusLevel,
  type StudyMoodType,
  type StudyPlan,
  type StudyPlanCycleItem,
  type StudyPlanCycleState,
  type StudyPlanEntry,
  type StudyPlanOrganizationMode,
  type StudyPlanScheduleItem,
  type StudyPlanStatus,
  type StudyPlanTrailState,
  type StudyQuestionLogItem,
  type StudyQuestionSessionDisciplineSummary,
  type StudyQuestionSessionRecord,
  type StudySessionActionType,
  type StudyTimeSession,
  type TimerMode,
  type WeekdayId,
  type WeeklyScheduleSlot,
} from '@/types/studyPlanner';

interface StudyPlannerStoreData {
  byUser: Record<string, StudyPlanEntry[]>;
  cycleByUser: Record<string, StudyCycleConfig>;
  disciplinesByUser?: Record<string, StudyDiscipline[]>;
  plansByUser?: Record<string, StudyPlan[]>;
  activePlanIdByUser?: Record<string, string | null>;
  activitiesByUser?: Record<string, StudyActivityRecord[]>;
  questionLogsByUser?: Record<string, StudyQuestionLogItem[]>;
  questionSessionsByUser?: Record<string, StudyQuestionSessionRecord[]>;
  activeTimerByUser?: Record<string, ActiveTimerState | null>;
  activeTimerUpdatedAtByUser?: Record<string, string | null>;
  pendingCompletionByUser?: Record<string, CompletedPendingSession | null>;
}

const DATA_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), '.data');
const STORE_FILE = path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'study-planner.json');
const TMP_STORE_FILE = path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'simuladosbb-study-planner.json');

const globalForPlanner = globalThis as typeof globalThis & {
  __studyPlannerStore?: StudyPlannerStoreData;
  __studyPlannerWriteChain?: Promise<void>;
  __studyPlannerRemoteLoadedUsers?: Set<string>;
};

class StudyPlannerPersistenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StudyPlannerPersistenceError';
  }
}

function getServerSupabase(authToken?: string | null, userId?: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || url.includes('placeholder')) return null;

  if (serviceKey) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }

  if (!anonKey) return null;

  // Sem service_role, o RLS exige auth.uid() válido via JWT do usuário autenticado.
  // Para visitante local ('guest') sem token, mantém persistência local sem erro de RLS.
  if (authToken) {
    return createClient(url, anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${authToken}` } },
    });
  }

  if (!userId || userId === 'guest') {
    return null;
  }

  return null;
}

interface UserStoreSnapshot {
  hadEntries: boolean;
  entries?: StudyPlanEntry[];
  hadCycle: boolean;
  cycle?: StudyCycleConfig;
  hadDisciplines: boolean;
  disciplines?: StudyDiscipline[];
  hadPlans: boolean;
  plans?: StudyPlan[];
  hadActivePlanId: boolean;
  activePlanId?: string | null;
  hadActivities: boolean;
  activities?: StudyActivityRecord[];
  hadQuestionLogs: boolean;
  questionLogs?: StudyQuestionLogItem[];
  hadQuestionSessions: boolean;
  questionSessions?: StudyQuestionSessionRecord[];
  hadActiveTimer: boolean;
  activeTimer?: ActiveTimerState | null;
  hadActiveTimerUpdatedAt: boolean;
  activeTimerUpdatedAt?: string | null;
  hadPendingCompletion: boolean;
  pendingCompletion?: CompletedPendingSession | null;
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotUserStore(store: StudyPlannerStoreData, userId: string): UserStoreSnapshot {
  return {
    hadEntries: Object.prototype.hasOwnProperty.call(store.byUser, userId),
    entries: store.byUser[userId] ? cloneValue(store.byUser[userId]) : undefined,
    hadCycle: Object.prototype.hasOwnProperty.call(store.cycleByUser, userId),
    cycle: store.cycleByUser[userId] ? cloneValue(store.cycleByUser[userId]) : undefined,
    hadDisciplines: Boolean(
      store.disciplinesByUser && Object.prototype.hasOwnProperty.call(store.disciplinesByUser, userId)
    ),
    disciplines: store.disciplinesByUser?.[userId]
      ? cloneValue(store.disciplinesByUser[userId])
      : undefined,
    hadPlans: Boolean(
      store.plansByUser && Object.prototype.hasOwnProperty.call(store.plansByUser, userId)
    ),
    plans: store.plansByUser?.[userId] ? cloneValue(store.plansByUser[userId]) : undefined,
    hadActivePlanId: Boolean(
      store.activePlanIdByUser &&
        Object.prototype.hasOwnProperty.call(store.activePlanIdByUser, userId)
    ),
    activePlanId: store.activePlanIdByUser?.[userId],
    hadActivities: Boolean(
      store.activitiesByUser && Object.prototype.hasOwnProperty.call(store.activitiesByUser, userId)
    ),
    activities: store.activitiesByUser?.[userId]
      ? cloneValue(store.activitiesByUser[userId])
      : undefined,
    hadQuestionLogs: Boolean(
      store.questionLogsByUser &&
        Object.prototype.hasOwnProperty.call(store.questionLogsByUser, userId)
    ),
    questionLogs: store.questionLogsByUser?.[userId]
      ? cloneValue(store.questionLogsByUser[userId])
      : undefined,
    hadQuestionSessions: Boolean(
      store.questionSessionsByUser &&
        Object.prototype.hasOwnProperty.call(store.questionSessionsByUser, userId)
    ),
    questionSessions: store.questionSessionsByUser?.[userId]
      ? cloneValue(store.questionSessionsByUser[userId])
      : undefined,
    hadActiveTimer: Boolean(
      store.activeTimerByUser &&
        Object.prototype.hasOwnProperty.call(store.activeTimerByUser, userId)
    ),
    activeTimer: store.activeTimerByUser?.[userId]
      ? cloneValue(store.activeTimerByUser[userId])
      : store.activeTimerByUser?.[userId] ?? null,
    hadActiveTimerUpdatedAt: Boolean(
      store.activeTimerUpdatedAtByUser &&
        Object.prototype.hasOwnProperty.call(store.activeTimerUpdatedAtByUser, userId)
    ),
    activeTimerUpdatedAt: store.activeTimerUpdatedAtByUser?.[userId] ?? null,
    hadPendingCompletion: Boolean(
      store.pendingCompletionByUser &&
        Object.prototype.hasOwnProperty.call(store.pendingCompletionByUser, userId)
    ),
    pendingCompletion: store.pendingCompletionByUser?.[userId]
      ? cloneValue(store.pendingCompletionByUser[userId])
      : store.pendingCompletionByUser?.[userId] ?? null,
  };
}

function restoreUserStore(
  store: StudyPlannerStoreData,
  userId: string,
  snap: UserStoreSnapshot
): void {
  if (snap.hadEntries && snap.entries !== undefined) store.byUser[userId] = snap.entries;
  else delete store.byUser[userId];

  if (snap.hadCycle && snap.cycle !== undefined) store.cycleByUser[userId] = snap.cycle;
  else delete store.cycleByUser[userId];

  if (store.disciplinesByUser) {
    if (snap.hadDisciplines && snap.disciplines !== undefined) {
      store.disciplinesByUser[userId] = snap.disciplines;
    } else {
      delete store.disciplinesByUser[userId];
    }
  }
  if (store.plansByUser) {
    if (snap.hadPlans && snap.plans !== undefined) store.plansByUser[userId] = snap.plans;
    else delete store.plansByUser[userId];
  }
  if (store.activePlanIdByUser) {
    if (snap.hadActivePlanId) store.activePlanIdByUser[userId] = snap.activePlanId ?? null;
    else delete store.activePlanIdByUser[userId];
  }
  if (store.activitiesByUser) {
    if (snap.hadActivities && snap.activities !== undefined) {
      store.activitiesByUser[userId] = snap.activities;
    } else {
      delete store.activitiesByUser[userId];
    }
  }
  if (store.questionLogsByUser) {
    if (snap.hadQuestionLogs && snap.questionLogs !== undefined) {
      store.questionLogsByUser[userId] = snap.questionLogs;
    } else {
      delete store.questionLogsByUser[userId];
    }
  }
  if (store.questionSessionsByUser) {
    if (snap.hadQuestionSessions && snap.questionSessions !== undefined) {
      store.questionSessionsByUser[userId] = snap.questionSessions;
    } else {
      delete store.questionSessionsByUser[userId];
    }
  }
  if (store.activeTimerByUser) {
    if (snap.hadActiveTimer) store.activeTimerByUser[userId] = snap.activeTimer ?? null;
    else delete store.activeTimerByUser[userId];
  }
  if (store.activeTimerUpdatedAtByUser) {
    if (snap.hadActiveTimerUpdatedAt) {
      store.activeTimerUpdatedAtByUser[userId] = snap.activeTimerUpdatedAt ?? null;
    } else {
      delete store.activeTimerUpdatedAtByUser[userId];
    }
  }
  if (store.pendingCompletionByUser) {
    if (snap.hadPendingCompletion) {
      store.pendingCompletionByUser[userId] = snap.pendingCompletion ?? null;
    } else {
      delete store.pendingCompletionByUser[userId];
    }
  }
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeUserId(raw?: string | null): string {
  const trimmed = String(raw ?? '').trim();
  return trimmed || 'guest';
}

function sanitizeDateKey(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function sanitizeStatus(raw?: unknown): StudyPlanStatus {
  const found = STUDY_STATUS_OPTIONS.find((o) => o.id === raw);
  return found ? found.id : 'estudar';
}

function sanitizeDifficulty(raw?: unknown): StudyDifficultyType {
  const found = STUDY_DIFFICULTY_OPTIONS.find((o) => o.id === raw);
  return found ? found.id : 'moderada';
}

function sanitizeMood(raw?: unknown): StudyMoodType {
  const found = STUDY_MOOD_OPTIONS.find((o) => o.id === raw);
  return found ? found.id : 'disciplinado';
}

function sanitizeActionType(raw: unknown, fallback: StudySessionActionType): StudySessionActionType {
  if (raw === 'estudo' || raw === 'revisao' || raw === 'pratica' || raw === 'retomada') {
    return raw;
  }
  return fallback;
}

function sanitizeTimerMode(raw: unknown): TimerMode | undefined {
  if (raw === 'stopwatch' || raw === 'pomodoro' || raw === 'countdown') return raw;
  return undefined;
}

function sanitizeIsoString(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

function sanitizePomodoroPhase(raw: unknown): PomodoroPhase {
  if (raw === 'short_break' || raw === 'long_break') return raw;
  return 'focus';
}

function sanitizeActiveTimerState(raw: unknown): ActiveTimerState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ActiveTimerState>;
  const sessionId = typeof obj.sessionId === 'string' ? obj.sessionId.trim().slice(0, 120) : '';
  const startedAt = sanitizeIsoString(obj.startedAt);
  if (!sessionId || !startedAt) return null;

  const pauses = Array.isArray(obj.pauses)
    ? obj.pauses
        .filter((p) => p && typeof p.pausedAt === 'string' && sanitizeIsoString(p.pausedAt))
        .slice(0, 200)
        .map((p) => ({
          pausedAt: sanitizeIsoString(p.pausedAt)!,
          resumedAt: sanitizeIsoString(p.resumedAt),
          reason: p.reason ? String(p.reason).slice(0, 120) : undefined,
          kind: p.kind === 'pomodoro_break' ? ('pomodoro_break' as const) : ('manual' as const),
        }))
    : [];

  const topicItems = Array.isArray(obj.topicItems)
    ? normalizeTopicNames(obj.topicItems.map((t) => String(t ?? '').slice(0, 140))).slice(0, 30)
    : undefined;

  const topicTrackedSeconds: Record<string, number> | undefined =
    obj.topicTrackedSeconds && typeof obj.topicTrackedSeconds === 'object'
      ? Object.entries(obj.topicTrackedSeconds).reduce<Record<string, number>>(
          (acc, [k, v]) => {
            const cleanKey = String(k ?? '').trim().slice(0, 140);
            if (cleanKey) acc[cleanKey] = Math.max(0, Math.round(Number(v) || 0));
            return acc;
          },
          {}
        )
      : undefined;

  const mode = sanitizeTimerMode(obj.mode) ?? 'stopwatch';

  return {
    entryId: typeof obj.entryId === 'string' && obj.entryId.trim() ? obj.entryId.trim() : null,
    activityId:
      typeof obj.activityId === 'string' && obj.activityId.trim() ? obj.activityId.trim() : null,
    disciplineId:
      typeof obj.disciplineId === 'string' && obj.disciplineId.trim()
        ? obj.disciplineId.trim()
        : null,
    planId: typeof obj.planId === 'string' && obj.planId.trim() ? obj.planId.trim() : null,
    blockType: obj.blockType ? sanitizeBlockType(obj.blockType) : undefined,
    cycleItemId:
      typeof obj.cycleItemId === 'string' && obj.cycleItemId.trim() ? obj.cycleItemId.trim() : null,
    discipline: obj.discipline ? String(obj.discipline).slice(0, 120) : undefined,
    subjectTitle: obj.subjectTitle ? String(obj.subjectTitle).slice(0, 280) : undefined,
    ...(topicItems && topicItems.length > 0 ? { topicItems } : {}),
    activeTopic:
      typeof obj.activeTopic === 'string' && obj.activeTopic.trim()
        ? obj.activeTopic.trim().slice(0, 140)
        : null,
    ...(topicTrackedSeconds && Object.keys(topicTrackedSeconds).length > 0
      ? { topicTrackedSeconds }
      : {}),
    activeTopicStartedAt: sanitizeIsoString(obj.activeTopicStartedAt),
    sessionId,
    actionType: sanitizeActionType(obj.actionType, 'estudo'),
    mode,
    startedAt,
    isPaused: Boolean(obj.isPaused),
    currentPauseStartedAt: sanitizeIsoString(obj.currentPauseStartedAt),
    ...(obj.currentPauseReason
      ? { currentPauseReason: String(obj.currentPauseReason).slice(0, 120) }
      : {}),
    ...(obj.currentPauseKind === 'manual' || obj.currentPauseKind === 'pomodoro_break'
      ? { currentPauseKind: obj.currentPauseKind }
      : {}),
    pauses,
    accumulatedPauseSeconds: Math.max(0, Math.round(Number(obj.accumulatedPauseSeconds) || 0)),
    targetSeconds: Math.max(60, Math.min(86400, Math.round(Number(obj.targetSeconds) || 3000))),
    pomodoroFocusMinutes: Math.max(
      1,
      Math.min(180, Math.round(Number(obj.pomodoroFocusMinutes) || 25))
    ),
    pomodoroShortBreakMinutes: Math.max(
      1,
      Math.min(60, Math.round(Number(obj.pomodoroShortBreakMinutes) || 5))
    ),
    pomodoroLongBreakMinutes: Math.max(
      1,
      Math.min(120, Math.round(Number(obj.pomodoroLongBreakMinutes) || 15))
    ),
    pomodoroCyclesBeforeLongBreak: Math.max(
      1,
      Math.min(12, Math.round(Number(obj.pomodoroCyclesBeforeLongBreak) || 4))
    ),
    pomodoroPhase: sanitizePomodoroPhase(obj.pomodoroPhase),
    pomodoroPhaseStartedAt: sanitizeIsoString(obj.pomodoroPhaseStartedAt) ?? startedAt,
    pomodoroPhaseAccumulatedPauseSeconds: Math.max(
      0,
      Math.round(Number(obj.pomodoroPhaseAccumulatedPauseSeconds) || 0)
    ),
    pomodoroCyclesCompleted: Math.max(0, Math.round(Number(obj.pomodoroCyclesCompleted) || 0)),
    soundEnabled: obj.soundEnabled !== false,
    autoStartBreaks: obj.autoStartBreaks !== false,
    updatedAt: sanitizeIsoString(obj.updatedAt) ?? new Date().toISOString(),
  };
}

function sanitizeCompletedPendingSession(raw: unknown): CompletedPendingSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<CompletedPendingSession>;
  if (!obj.session || typeof obj.session !== 'object') return null;
  const sanitizedSession = sanitizeSessions([obj.session])[0];
  if (!sanitizedSession) return null;

  const topicItems = Array.isArray(obj.topicItems)
    ? normalizeTopicNames(obj.topicItems.map((t) => String(t ?? '').slice(0, 140))).slice(0, 30)
    : undefined;
  const topicAllocations: StudyActivityTopicAllocation[] | undefined = Array.isArray(
    obj.topicAllocations
  )
    ? obj.topicAllocations
        .filter((a) => a && typeof a.name === 'string' && a.name.trim())
        .slice(0, 30)
        .map((a) => ({
          name: String(a.name).trim().slice(0, 140),
          durationSeconds: Math.max(0, Math.round(Number(a.durationSeconds) || 0)),
          ...(a.blockType ? { blockType: sanitizeBlockType(a.blockType) } : {}),
          ...(typeof a.parentTopic === 'string' && a.parentTopic.trim()
            ? { parentTopic: a.parentTopic.trim().slice(0, 140) }
            : {}),
        }))
    : undefined;

  return {
    session: sanitizedSession,
    suggestedEntryId:
      typeof obj.suggestedEntryId === 'string' && obj.suggestedEntryId.trim()
        ? obj.suggestedEntryId.trim()
        : null,
    activityId:
      typeof obj.activityId === 'string' && obj.activityId.trim() ? obj.activityId.trim() : null,
    disciplineId:
      typeof obj.disciplineId === 'string' && obj.disciplineId.trim()
        ? obj.disciplineId.trim()
        : null,
    planId: typeof obj.planId === 'string' && obj.planId.trim() ? obj.planId.trim() : null,
    blockType: obj.blockType ? sanitizeBlockType(obj.blockType) : undefined,
    cycleItemId:
      typeof obj.cycleItemId === 'string' && obj.cycleItemId.trim() ? obj.cycleItemId.trim() : null,
    discipline: obj.discipline ? String(obj.discipline).slice(0, 120) : undefined,
    subjectTitle: obj.subjectTitle ? String(obj.subjectTitle).slice(0, 280) : undefined,
    ...(topicItems && topicItems.length > 0 ? { topicItems } : {}),
    ...(topicAllocations && topicAllocations.length > 0 ? { topicAllocations } : {}),
    ...(obj.hasLiveTopicTracking !== undefined
      ? { hasLiveTopicTracking: Boolean(obj.hasLiveTopicTracking) }
      : {}),
    ...(obj.loggedQuestionsDone !== undefined
      ? { loggedQuestionsDone: Math.max(0, Math.round(Number(obj.loggedQuestionsDone) || 0)) }
      : {}),
    ...(obj.loggedQuestionsCorrect !== undefined
      ? { loggedQuestionsCorrect: Math.max(0, Math.round(Number(obj.loggedQuestionsCorrect) || 0)) }
      : {}),
    ...(obj.alreadySyncedQuestionsDone !== undefined
      ? {
          alreadySyncedQuestionsDone: Math.max(
            0,
            Math.round(Number(obj.alreadySyncedQuestionsDone) || 0)
          ),
        }
      : {}),
    ...(obj.alreadySyncedQuestionsCorrect !== undefined
      ? {
          alreadySyncedQuestionsCorrect: Math.max(
            0,
            Math.round(Number(obj.alreadySyncedQuestionsCorrect) || 0)
          ),
        }
      : {}),
  };
}

function toCompletedStatus(status: StudyPlanStatus): StudyPlanStatus {
  switch (status) {
    case 'estudar':
      return 'estudado';
    case 'revisar':
      return 'revisado';
    case 'praticar':
      return 'praticado';
    case 'retomada':
      return 'retomado';
    default:
      return status;
  }
}

function sanitizeSessions(raw: unknown): StudyTimeSession[] {
  if (!Array.isArray(raw)) return [];
  const out: StudyTimeSession[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<StudyTimeSession>;
    const startedAt =
      typeof obj.startedAt === 'string' && obj.startedAt ? obj.startedAt : new Date().toISOString();
    const endedAt = typeof obj.endedAt === 'string' && obj.endedAt ? obj.endedAt : null;
    const pauses = Array.isArray(obj.pauses)
      ? obj.pauses
          .filter((p) => p && typeof p.pausedAt === 'string')
          .map((p) => ({
            pausedAt: String(p.pausedAt),
            resumedAt: p.resumedAt ? String(p.resumedAt) : null,
            reason: p.reason ? String(p.reason).slice(0, 120) : undefined,
            kind: p.kind === 'pomodoro_break' ? ('pomodoro_break' as const) : ('manual' as const),
          }))
      : [];
    out.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : makeId('sess'),
      actionType: sanitizeActionType(obj.actionType, 'estudo'),
      startedAt,
      endedAt,
      activeSeconds: Math.max(0, Math.round(Number(obj.activeSeconds) || 0)),
      pausedSeconds: Math.max(0, Math.round(Number(obj.pausedSeconds) || 0)),
      pauseCount: Math.max(pauses.length, Math.round(Number(obj.pauseCount) || 0)),
      pauses,
      timerMode: sanitizeTimerMode(obj.timerMode),
      targetMinutes: obj.targetMinutes ? Math.max(0, Math.round(Number(obj.targetMinutes))) : undefined,
      pomodoroFocusMinutes: obj.pomodoroFocusMinutes
        ? Math.max(1, Math.round(Number(obj.pomodoroFocusMinutes)))
        : undefined,
      pomodoroBreakMinutes: obj.pomodoroBreakMinutes
        ? Math.max(1, Math.round(Number(obj.pomodoroBreakMinutes)))
        : undefined,
      pomodoroCyclesCompleted: obj.pomodoroCyclesCompleted
        ? Math.max(0, Math.round(Number(obj.pomodoroCyclesCompleted)))
        : undefined,
      questionsDone:
        obj.questionsDone !== undefined ? Math.max(0, Math.round(Number(obj.questionsDone) || 0)) : undefined,
      questionsCorrect:
        obj.questionsCorrect !== undefined
          ? Math.max(0, Math.round(Number(obj.questionsCorrect) || 0))
          : undefined,
      moodAfter: obj.moodAfter ? sanitizeMood(obj.moodAfter) : undefined,
      sessionNotes: obj.sessionNotes ? String(obj.sessionNotes).slice(0, 400) : undefined,
      discipline: obj.discipline ? String(obj.discipline).slice(0, 120) : undefined,
      subjectHint: obj.subjectHint ? String(obj.subjectHint).slice(0, 180) : undefined,
    });
  }
  return out;
}

function sanitizeEntry(raw: Partial<StudyPlanEntry>, userId: string): StudyPlanEntry {
  const nowIso = new Date().toISOString();
  const todayKey = getTodayDateKey();
  const status = sanitizeStatus(raw.status);
  const difficulty = sanitizeDifficulty(raw.difficulty);
  const mood = sanitizeMood(raw.mood);

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : makeId('plan'),
    userId,
    title: String(raw.title ?? '').trim() || 'Estudo sem título',
    discipline: String(raw.discipline ?? '').trim() || 'Geral',
    objective: String(raw.objective ?? '').trim(),
    status,
    difficulty,
    mood,
    scheduledDate: sanitizeDateKey(raw.scheduledDate) || todayKey,
    actualDate: sanitizeDateKey(raw.actualDate),
    nextReviewDate: sanitizeDateKey(raw.nextReviewDate),
    lastActionAt: typeof raw.lastActionAt === 'string' && raw.lastActionAt ? raw.lastActionAt : null,
    lastActionType: raw.lastActionType
      ? sanitizeActionType(raw.lastActionType, getStatusMeta(status).actionType)
      : null,
    sessions: sanitizeSessions(raw.sessions),
    notes: String(raw.notes ?? '').trim(),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso,
  };
}

function sanitizeCycleConfig(raw: Partial<StudyCycleConfig> | undefined): StudyCycleConfig {
  const items: StudyCycleItem[] = Array.isArray(raw?.items)
    ? raw!.items
        .filter((it) => it && typeof it.discipline === 'string' && it.discipline.trim())
        .map((it, idx) => ({
          id: typeof it.id === 'string' && it.id ? it.id : makeId('cyc'),
          discipline: String(it.discipline).trim(),
          targetMinutes: Math.max(10, Math.min(360, Math.round(Number(it.targetMinutes) || 50))),
          defaultActionType: sanitizeActionType(it.defaultActionType, 'estudo'),
          weeklyGoalMinutes: Math.max(15, Math.min(2400, Math.round(Number(it.weeklyGoalMinutes) || 120))),
          notes: String(it.notes ?? '').trim(),
          order: idx,
        }))
    : [];

  const weeklySlots: WeeklyScheduleSlot[] = Array.isArray(raw?.weeklySlots)
    ? raw!.weeklySlots
        .filter((sl) => sl && typeof sl.discipline === 'string' && sl.discipline.trim())
        .map((sl) => {
          const wd = Math.max(0, Math.min(6, Math.round(Number(sl.weekday) || 0))) as WeekdayId;
          return {
            id: typeof sl.id === 'string' && sl.id ? sl.id : makeId('slot'),
            weekday: wd,
            discipline: String(sl.discipline).trim(),
            topicHint: String(sl.topicHint ?? '').trim(),
            plannedMinutes: Math.max(10, Math.min(360, Math.round(Number(sl.plannedMinutes) || 50))),
            actionType: sanitizeActionType(sl.actionType, 'estudo'),
            timeSlot: String(sl.timeSlot ?? '').trim().slice(0, 12),
            cycleItemId: typeof sl.cycleItemId === 'string' ? sl.cycleItemId : null,
          };
        })
    : [];

  const maxIdx = Math.max(0, items.length - 1);
  const currentCycleIndex =
    items.length > 0 ? Math.max(0, Math.min(maxIdx, Math.round(Number(raw?.currentCycleIndex) || 0))) : 0;

  return {
    items,
    currentCycleIndex,
    weeklySlots,
    updatedAt: typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
  };
}

function sanitizeBlockType(raw: unknown): StudyBlockType {
  if (raw === 'revisao' || raw === 'estudo' || raw === 'questoes' || raw === 'retomada') {
    return raw;
  }
  return 'estudo';
}

function sanitizeFocusLevel(raw: unknown): StudyFocusLevel {
  const n = Math.round(Number(raw) || 3);
  if (n <= 1) return 1;
  if (n === 2) return 2;
  if (n === 4) return 4;
  if (n >= 5) return 5;
  return 3;
}

function sanitizeDiscipline(raw: Partial<StudyDiscipline>): StudyDiscipline {
  const nowIso = new Date().toISOString();
  const validColor = DISCIPLINE_COLOR_OPTIONS.some((c) => c.id === raw.color)
    ? String(raw.color)
    : 'sky';
  const coverStyle =
    raw.coverStyle === 'linen' || raw.coverStyle === 'leather' || raw.coverStyle === 'minimal'
      ? raw.coverStyle
      : 'classic';
  const subjects = Array.isArray(raw.subjects)
    ? normalizeTopicNames(raw.subjects.map((s) => String(s ?? '').slice(0, 140)))
    : [];
  const subtopicsByTopic: Record<string, string[]> = {};
  if (raw.subtopicsByTopic && typeof raw.subtopicsByTopic === 'object') {
    for (const [rawKey, rawList] of Object.entries(raw.subtopicsByTopic).slice(0, 120)) {
      const cleanKey = String(rawKey ?? '').trim().toLowerCase().slice(0, 140);
      if (!cleanKey || !Array.isArray(rawList)) continue;
      const cleanSubs = normalizeTopicNames(
        rawList.map((s) => String(s ?? '').slice(0, 140))
      ).slice(0, 80);
      if (cleanSubs.length > 0) {
        subtopicsByTopic[cleanKey] = cleanSubs;
      }
    }
  }
  const weakPoints = Array.isArray(raw.weakPoints)
    ? normalizeTopicNames(raw.weakPoints.map((w) => String(w ?? '').slice(0, 140))).slice(0, 80)
    : [];
  const coverImageUrl =
    typeof raw.coverImageUrl === 'string' && raw.coverImageUrl.trim()
      ? raw.coverImageUrl.trim().slice(0, 450000)
      : undefined;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('disc'),
    name: String(raw.name ?? '').trim().slice(0, 120) || 'Disciplina sem nome',
    code: raw.code ? String(raw.code).trim().slice(0, 12).toUpperCase() : undefined,
    color: validColor,
    coverStyle,
    coverImageUrl,
    hideCoverTitle: Boolean(raw.hideCoverTitle),
    archived: Boolean(raw.archived),
    subjects,
    ...(Object.keys(subtopicsByTopic).length > 0 ? { subtopicsByTopic } : {}),
    weakPoints,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso,
  };
}

function sanitizePlanCycleState(raw: Partial<StudyPlanCycleState> | undefined): StudyPlanCycleState {
  const itemsRaw = Array.isArray(raw?.items) ? raw.items : [];
  const items: StudyPlanCycleItem[] = itemsRaw
    .filter((i) => i && typeof i === 'object' && String(i.disciplineId ?? '').trim())
    .map((i, idx) => ({
      id: typeof i.id === 'string' && i.id ? i.id : makeId('pcyc'),
      disciplineId: String(i.disciplineId).trim(),
      order: Number.isFinite(Number(i.order)) ? Number(i.order) : idx,
      notes: i.notes ? String(i.notes).slice(0, 200) : undefined,
    }))
    .sort((a, b) => a.order - b.order)
    .map((i, idx) => ({ ...i, order: idx }));

  const maxIdx = Math.max(0, items.length - 1);
  const currentIndex =
    items.length > 0 ? Math.max(0, Math.min(maxIdx, Math.round(Number(raw?.currentIndex) || 0))) : 0;
  const repeatMode: StudyCycleRepeatMode =
    raw?.repeatMode === 'stop_at_end' ? 'stop_at_end' : 'auto_loop';

  return {
    items,
    currentIndex,
    currentRound: Math.max(1, Math.round(Number(raw?.currentRound) || 1)),
    repeatMode,
    isRoundCompleted: Boolean(raw?.isRoundCompleted) && repeatMode === 'stop_at_end',
  };
}

function sanitizePlanSchedule(raw: unknown): StudyPlanScheduleItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s) => s && typeof s === 'object' && String((s as StudyPlanScheduleItem).disciplineId ?? '').trim())
    .map((s) => {
      const item = s as Partial<StudyPlanScheduleItem>;
      return {
        id: typeof item.id === 'string' && item.id ? item.id : makeId('psch'),
        disciplineId: String(item.disciplineId).trim(),
        plannedDate: sanitizeDateKey(item.plannedDate) || getTodayDateKey(),
        timeSlot: item.timeSlot ? String(item.timeSlot).slice(0, 40) : undefined,
        subjectHint: item.subjectHint ? String(item.subjectHint).slice(0, 140) : undefined,
        notes: item.notes ? String(item.notes).slice(0, 200) : undefined,
      };
    })
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
}

function sanitizePlanTrail(raw: Partial<StudyPlanTrailState> | undefined): StudyPlanTrailState {
  const completedKeys = Array.isArray(raw?.completedKeys)
    ? Array.from(
        new Set(
          raw.completedKeys
            .map((k) => String(k ?? '').trim().slice(0, 320))
            .filter(Boolean)
        )
      ).slice(0, 2000)
    : [];

  const completedDisciplineIds = Array.isArray(raw?.completedDisciplineIds)
    ? Array.from(
        new Set(
          raw.completedDisciplineIds
            .map((id) => String(id ?? '').trim().slice(0, 120))
            .filter(Boolean)
        )
      ).slice(0, 200)
    : [];

  const subtopicsByTopic: Record<string, string[]> = {};
  if (raw?.subtopicsByTopic && typeof raw.subtopicsByTopic === 'object') {
    for (const [rawKey, rawList] of Object.entries(raw.subtopicsByTopic)) {
      const cleanKey = String(rawKey ?? '').trim().slice(0, 220);
      if (!cleanKey || !Array.isArray(rawList)) continue;
      const cleanList = normalizeTopicNames(
        rawList.map((s) => String(s ?? '').slice(0, 140))
      ).slice(0, 80);
      if (cleanList.length > 0) {
        subtopicsByTopic[cleanKey] = cleanList;
      }
    }
  }

  return {
    completedKeys,
    completedDisciplineIds,
    subtopicsByTopic,
  };
}

function sanitizeStudyPlan(raw: Partial<StudyPlan>): StudyPlan {
  const nowIso = new Date().toISOString();
  const organizationMode: StudyPlanOrganizationMode =
    raw.organizationMode === 'schedule' ? 'schedule' : 'cycle';
  const disciplineIds = Array.isArray(raw.disciplineIds)
    ? Array.from(new Set(raw.disciplineIds.map((id) => String(id).trim()).filter(Boolean)))
    : [];

  const coverImageUrl =
    typeof raw.coverImageUrl === 'string' && raw.coverImageUrl.trim()
      ? raw.coverImageUrl.trim().slice(0, 450000)
      : undefined;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('plan'),
    name: String(raw.name ?? '').trim().slice(0, 120) || 'Plano de Estudos',
    description: raw.description ? String(raw.description).trim().slice(0, 300) : undefined,
    coverImageUrl,
    organizationMode,
    disciplineIds,
    cycle: sanitizePlanCycleState(raw.cycle),
    schedule: sanitizePlanSchedule(raw.schedule),
    trail: sanitizePlanTrail(raw.trail),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso,
  };
}

function sanitizeActivityRecord(raw: Partial<StudyActivityRecord>): StudyActivityRecord {
  const nowIso = new Date().toISOString();
  const plannedDate = sanitizeDateKey(raw.plannedDate);
  const parsedActual = sanitizeDateKey(raw.actualDate);
  const actualDate = parsedActual || (plannedDate ? null : getTodayDateKey());

  let topics: StudyActivityTopicAllocation[] | undefined;
  if (Array.isArray(raw.topics) && raw.topics.length > 0) {
    const seen = new Map<string, StudyActivityTopicAllocation>();
    for (const item of raw.topics.slice(0, 25)) {
      const name = String(item?.name ?? '').trim().slice(0, 140);
      if (!name) continue;
      const key = name.toLowerCase();
      const dur = Math.max(0, Math.round(Number(item?.durationSeconds) || 0));
      const topicBlock = item?.blockType ? sanitizeBlockType(item.blockType) : undefined;
      const parentTopic =
        typeof item?.parentTopic === 'string' && item.parentTopic.trim()
          ? item.parentTopic.trim().slice(0, 140)
          : undefined;
      const existing = seen.get(key);
      if (existing) {
        existing.durationSeconds += dur;
        if (!existing.blockType && topicBlock) existing.blockType = topicBlock;
        if (!existing.parentTopic && parentTopic) existing.parentTopic = parentTopic;
      } else {
        seen.set(key, {
          name,
          durationSeconds: dur,
          ...(topicBlock ? { blockType: topicBlock } : {}),
          ...(parentTopic ? { parentTopic } : {}),
        });
      }
    }
    const cleanTopics = Array.from(seen.values());
    if (cleanTopics.length > 0) {
      topics = cleanTopics;
    }
  }

  const rawSubject = String(raw.subject ?? '').trim().slice(0, 280);
  const derivedSubject =
    rawSubject ||
    (topics && topics.length > 0
      ? topics
          .map((t) => t.name)
          .join(' · ')
          .slice(0, 280)
      : 'Estudo livre');

  const weakPoints = Array.isArray(raw.weakPoints)
    ? normalizeTopicNames(
        raw.weakPoints.map((w) => String(w ?? '').slice(0, 140))
      ).slice(0, 25)
    : [];

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('act'),
    planId: typeof raw.planId === 'string' && raw.planId ? raw.planId : null,
    disciplineId: String(raw.disciplineId ?? '').trim(),
    disciplineName: String(raw.disciplineName ?? '').trim().slice(0, 120) || 'Geral',
    subject: derivedSubject,
    ...(topics ? { topics } : {}),
    blockType: sanitizeBlockType(raw.blockType),
    durationSeconds: Math.max(0, Math.round(Number(raw.durationSeconds) || 0)),
    pausedSeconds: Math.max(0, Math.round(Number(raw.pausedSeconds) || 0)),
    mood: sanitizeMood(raw.mood),
    focus: raw.focus ? sanitizeFocusLevel(raw.focus) : undefined,
    objective: raw.objective ? String(raw.objective).trim().slice(0, 240) : undefined,
    plannedDate,
    actualDate,
    startedAt: typeof raw.startedAt === 'string' && raw.startedAt ? raw.startedAt : nowIso,
    endedAt: typeof raw.endedAt === 'string' && raw.endedAt ? raw.endedAt : nowIso,
    notes: raw.notes ? String(raw.notes).trim().slice(0, 500) : undefined,
    ...(weakPoints.length > 0 ? { weakPoints } : {}),
    cycleRound:
      raw.cycleRound !== undefined && raw.cycleRound !== null
        ? Math.max(1, Math.round(Number(raw.cycleRound) || 1))
        : null,
    questionsDone:
      raw.questionsDone !== undefined && raw.questionsDone !== null
        ? Math.max(0, Math.round(Number(raw.questionsDone) || 0))
        : undefined,
    questionsCorrect:
      raw.questionsCorrect !== undefined && raw.questionsCorrect !== null
        ? Math.max(0, Math.round(Number(raw.questionsCorrect) || 0))
        : undefined,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
  };
}

function sortActivities(list: StudyActivityRecord[]): StudyActivityRecord[] {
  return [...list].sort((a, b) => {
    const aKey = a.actualDate || a.plannedDate || '';
    const bKey = b.actualDate || b.plannedDate || '';
    if (aKey !== bKey) return bKey.localeCompare(aKey);
    return b.endedAt.localeCompare(a.endedAt);
  });
}

function sanitizeQuestionLogItem(raw: Partial<StudyQuestionLogItem>): StudyQuestionLogItem {
  const nowIso = new Date().toISOString();
  const topicRaw = typeof raw.topic === 'string' ? raw.topic.trim().slice(0, 140) : '';
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : makeId('qlog'),
    disciplineId: String(raw.disciplineId ?? '').trim(),
    disciplineName: String(raw.disciplineName ?? '').trim().slice(0, 120) || 'Geral',
    ...(topicRaw ? { topic: topicRaw } : {}),
    isCorrect: Boolean(raw.isCorrect),
    timerSessionId:
      typeof raw.timerSessionId === 'string' && raw.timerSessionId.trim()
        ? raw.timerSessionId.trim()
        : null,
    activityId:
      typeof raw.activityId === 'string' && raw.activityId.trim()
        ? raw.activityId.trim()
        : null,
    sessionId:
      typeof raw.sessionId === 'string' && raw.sessionId.trim()
        ? raw.sessionId.trim()
        : null,
    dateKey: sanitizeDateKey(raw.dateKey) || getTodayDateKey(),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
  };
}

function sortQuestionLogs(list: StudyQuestionLogItem[]): StudyQuestionLogItem[] {
  return [...list]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 2000);
}

function sanitizeQuestionSessionRecord(
  raw: Partial<StudyQuestionSessionRecord>
): StudyQuestionSessionRecord {
  const nowIso = new Date().toISOString();
  const breakdown: StudyQuestionSessionDisciplineSummary[] = Array.isArray(raw.disciplineBreakdown)
    ? raw.disciplineBreakdown
        .filter((item) => item && typeof item === 'object')
        .map((item) => {
          const correct = Math.max(0, Math.round(Number(item.correct) || 0));
          const wrong = Math.max(0, Math.round(Number(item.wrong) || 0));
          const total = Math.max(correct + wrong, Math.round(Number(item.total) || 0));
          return {
            disciplineId: String(item.disciplineId ?? '').trim(),
            disciplineName: String(item.disciplineName ?? '').trim().slice(0, 120) || 'Geral',
            total,
            correct,
            wrong,
            topics: Array.isArray(item.topics)
              ? normalizeTopicNames(item.topics.map((t) => String(t ?? '').slice(0, 120))).slice(0, 20)
              : [],
          };
        })
    : [];

  const totalQuestions = Math.max(
    0,
    Math.round(Number(raw.totalQuestions) || breakdown.reduce((acc, b) => acc + b.total, 0))
  );
  const correctCount = Math.max(
    0,
    Math.round(Number(raw.correctCount) || breakdown.reduce((acc, b) => acc + b.correct, 0))
  );
  const wrongCount = Math.max(0, totalQuestions - correctCount);

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : makeId('qsess'),
    title: String(raw.title ?? '').trim().slice(0, 160) || 'Sessão de questões',
    dateKey: sanitizeDateKey(raw.dateKey) || getTodayDateKey(),
    startedAt: typeof raw.startedAt === 'string' && raw.startedAt ? raw.startedAt : nowIso,
    endedAt: typeof raw.endedAt === 'string' && raw.endedAt ? raw.endedAt : nowIso,
    durationSeconds: Math.max(0, Math.round(Number(raw.durationSeconds) || 0)),
    totalQuestions,
    correctCount,
    wrongCount,
    disciplineBreakdown: breakdown,
    ...(typeof raw.notes === 'string' && raw.notes.trim()
      ? { notes: raw.notes.trim().slice(0, 400) }
      : {}),
    ...(Array.isArray(raw.activityIds) && raw.activityIds.length > 0
      ? { activityIds: raw.activityIds.map((id) => String(id)).filter(Boolean) }
      : {}),
    timerSessionId:
      typeof raw.timerSessionId === 'string' && raw.timerSessionId.trim()
        ? raw.timerSessionId.trim()
        : null,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
  };
}

function sortQuestionSessions(
  list: StudyQuestionSessionRecord[]
): StudyQuestionSessionRecord[] {
  return [...list]
    .sort((a, b) => {
      if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 500);
}

function buildUserBundle(store: StudyPlannerStoreData, userId: string) {
  return {
    entries: sortEntries(store.byUser[userId] ?? []),
    cycleConfig: store.cycleByUser[userId] ?? DEFAULT_STUDY_CYCLE_CONFIG,
    disciplines: [...(store.disciplinesByUser?.[userId] ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    ),
    plans: [...(store.plansByUser?.[userId] ?? [])].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    ),
    activePlanId: store.activePlanIdByUser?.[userId] ?? null,
    activities: sortActivities(store.activitiesByUser?.[userId] ?? []),
    questionLogs: sortQuestionLogs(store.questionLogsByUser?.[userId] ?? []),
    questionSessions: sortQuestionSessions(store.questionSessionsByUser?.[userId] ?? []),
    activeTimer: store.activeTimerByUser?.[userId] ?? null,
    activeTimerUpdatedAt: store.activeTimerUpdatedAtByUser?.[userId] ?? null,
    pendingCompletion: store.pendingCompletionByUser?.[userId] ?? null,
  };
}

function parseStoreObject(parsed: Partial<StudyPlannerStoreData>): StudyPlannerStoreData {
  const byUser: Record<string, StudyPlanEntry[]> = {};
  const cycleByUser: Record<string, StudyCycleConfig> = {};
  const disciplinesByUser: Record<string, StudyDiscipline[]> = {};
  const plansByUser: Record<string, StudyPlan[]> = {};
  const activePlanIdByUser: Record<string, string | null> = {};
  const activitiesByUser: Record<string, StudyActivityRecord[]> = {};
  const questionLogsByUser: Record<string, StudyQuestionLogItem[]> = {};
  const questionSessionsByUser: Record<string, StudyQuestionSessionRecord[]> = {};
  const activeTimerByUser: Record<string, ActiveTimerState | null> = {};
  const activeTimerUpdatedAtByUser: Record<string, string | null> = {};
  const pendingCompletionByUser: Record<string, CompletedPendingSession | null> = {};

  if (parsed && parsed.byUser && typeof parsed.byUser === 'object') {
    for (const [uid, list] of Object.entries(parsed.byUser)) {
      const cleanUid = sanitizeUserId(uid);
      if (Array.isArray(list)) {
        byUser[cleanUid] = list.map((item) => sanitizeEntry(item, cleanUid));
      }
    }
  }
  if (parsed && parsed.cycleByUser && typeof parsed.cycleByUser === 'object') {
    for (const [uid, cfg] of Object.entries(parsed.cycleByUser)) {
      const cleanUid = sanitizeUserId(uid);
      cycleByUser[cleanUid] = sanitizeCycleConfig(cfg);
    }
  }
  if (parsed && parsed.disciplinesByUser && typeof parsed.disciplinesByUser === 'object') {
    for (const [uid, list] of Object.entries(parsed.disciplinesByUser)) {
      const cleanUid = sanitizeUserId(uid);
      if (Array.isArray(list)) {
        const sanitized = list.map((d) => sanitizeDiscipline(d));
        disciplinesByUser[cleanUid] = deduplicateActiveDisciplineColors(sanitized).disciplines;
      }
    }
  }
  if (parsed && parsed.plansByUser && typeof parsed.plansByUser === 'object') {
    for (const [uid, list] of Object.entries(parsed.plansByUser)) {
      const cleanUid = sanitizeUserId(uid);
      if (Array.isArray(list)) {
        plansByUser[cleanUid] = list.map((p) => sanitizeStudyPlan(p));
      }
    }
  }
  if (parsed && parsed.activePlanIdByUser && typeof parsed.activePlanIdByUser === 'object') {
    for (const [uid, pid] of Object.entries(parsed.activePlanIdByUser)) {
      const cleanUid = sanitizeUserId(uid);
      activePlanIdByUser[cleanUid] = typeof pid === 'string' && pid ? pid : null;
    }
  }
  if (parsed && parsed.activitiesByUser && typeof parsed.activitiesByUser === 'object') {
    for (const [uid, list] of Object.entries(parsed.activitiesByUser)) {
      const cleanUid = sanitizeUserId(uid);
      if (Array.isArray(list)) {
        activitiesByUser[cleanUid] = list.map((a) => sanitizeActivityRecord(a));
      }
    }
  }
  if (parsed && parsed.questionLogsByUser && typeof parsed.questionLogsByUser === 'object') {
    for (const [uid, list] of Object.entries(parsed.questionLogsByUser)) {
      const cleanUid = sanitizeUserId(uid);
      if (Array.isArray(list)) {
        questionLogsByUser[cleanUid] = sortQuestionLogs(
          list.map((q) => sanitizeQuestionLogItem(q))
        );
      }
    }
  }
  if (parsed && parsed.questionSessionsByUser && typeof parsed.questionSessionsByUser === 'object') {
    for (const [uid, list] of Object.entries(parsed.questionSessionsByUser)) {
      const cleanUid = sanitizeUserId(uid);
      if (Array.isArray(list)) {
        questionSessionsByUser[cleanUid] = sortQuestionSessions(
          list.map((s) => sanitizeQuestionSessionRecord(s))
        );
      }
    }
  }

  if (parsed && parsed.activeTimerByUser && typeof parsed.activeTimerByUser === 'object') {
    for (const [uid, timer] of Object.entries(parsed.activeTimerByUser)) {
      const cleanUid = sanitizeUserId(uid);
      activeTimerByUser[cleanUid] = sanitizeActiveTimerState(timer);
    }
  }
  if (
    parsed &&
    parsed.activeTimerUpdatedAtByUser &&
    typeof parsed.activeTimerUpdatedAtByUser === 'object'
  ) {
    for (const [uid, ts] of Object.entries(parsed.activeTimerUpdatedAtByUser)) {
      const cleanUid = sanitizeUserId(uid);
      activeTimerUpdatedAtByUser[cleanUid] = sanitizeIsoString(ts);
    }
  }
  if (
    parsed &&
    parsed.pendingCompletionByUser &&
    typeof parsed.pendingCompletionByUser === 'object'
  ) {
    for (const [uid, pending] of Object.entries(parsed.pendingCompletionByUser)) {
      const cleanUid = sanitizeUserId(uid);
      pendingCompletionByUser[cleanUid] = sanitizeCompletedPendingSession(pending);
    }
  }

  return {
    byUser,
    cycleByUser,
    disciplinesByUser,
    plansByUser,
    activePlanIdByUser,
    activitiesByUser,
    questionLogsByUser,
    questionSessionsByUser,
    activeTimerByUser,
    activeTimerUpdatedAtByUser,
    pendingCompletionByUser,
  };
}

async function tryReadStoreFile(filePath: string): Promise<StudyPlannerStoreData | null> {
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StudyPlannerStoreData>;
    return parseStoreObject(parsed);
  } catch {
    return null;
  }
}

async function tryWriteStoreFile(filePath: string, payload: string): Promise<boolean> {
  try {
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(/*turbopackIgnore: true*/ filePath), { recursive: true });
    const tmpFile = `${filePath}.${process.pid}.tmp`;
    await fs.writeFile(/*turbopackIgnore: true*/ tmpFile, payload, 'utf8');
    await fs.rename(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ filePath);
    return true;
  } catch {
    return false;
  }
}

function userHasAnyDataInStore(store: StudyPlannerStoreData, userId: string): boolean {
  const entries = store.byUser[userId]?.length ?? 0;
  const cycle = store.cycleByUser[userId];
  const cycleCount = (cycle?.items.length ?? 0) + (cycle?.weeklySlots.length ?? 0);
  const disciplines = store.disciplinesByUser?.[userId]?.length ?? 0;
  const plans = store.plansByUser?.[userId]?.length ?? 0;
  const activities = store.activitiesByUser?.[userId]?.length ?? 0;
  const questionLogs = store.questionLogsByUser?.[userId]?.length ?? 0;
  const questionSessions = store.questionSessionsByUser?.[userId]?.length ?? 0;
  const hasTimer = Boolean(store.activeTimerByUser?.[userId]);
  const hasPending = Boolean(store.pendingCompletionByUser?.[userId]);
  return (
    entries +
      cycleCount +
      disciplines +
      plans +
      activities +
      questionLogs +
      questionSessions +
      (hasTimer ? 1 : 0) +
      (hasPending ? 1 : 0) >
    0
  );
}

function extractLegacyNameList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed) out.push(trimmed.slice(0, 140));
    } else if (item && typeof item === 'object' && 'name' in item) {
      const nameVal = (item as { name?: unknown }).name;
      if (typeof nameVal === 'string') {
        const trimmed = nameVal.trim();
        if (trimmed) out.push(trimmed.slice(0, 140));
      }
    }
  }
  return normalizeTopicNames(out);
}

function normalizeLegacyDisciplineRaw(raw: unknown): Partial<StudyDiscipline> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const subjects = extractLegacyNameList(obj.subjects);
  const weakPoints = extractLegacyNameList(obj.weakPoints);
  const subtopicsByTopic: Record<string, string[]> = {};
  if (obj.subtopicsByTopic && typeof obj.subtopicsByTopic === 'object' && !Array.isArray(obj.subtopicsByTopic)) {
    for (const [rawKey, rawList] of Object.entries(obj.subtopicsByTopic as Record<string, unknown>).slice(0, 120)) {
      const cleanKey = String(rawKey ?? '').trim().toLowerCase().slice(0, 140);
      if (!cleanKey) continue;
      const cleanSubs = extractLegacyNameList(rawList).slice(0, 80);
      if (cleanSubs.length > 0) {
        subtopicsByTopic[cleanKey] = cleanSubs;
      }
    }
  }
  return {
    ...(obj as Partial<StudyDiscipline>),
    subjects,
    weakPoints,
    subtopicsByTopic,
  };
}

function countBundleItems(bundle: DedicatedPlannerBundle): number {
  return (
    bundle.entries.length +
    bundle.cycleConfig.items.length +
    bundle.cycleConfig.weeklySlots.length +
    bundle.disciplines.length +
    bundle.plans.length +
    bundle.activities.length +
    bundle.questionLogs.length +
    bundle.questionSessions.length
  );
}

function mergeLegacyIntoBundle(
  current: DedicatedPlannerBundle,
  rawLegacy: Record<string, unknown>,
  userId: string
): {
  bundle: DedicatedPlannerBundle;
  summary: LegacyMigrationSummary;
  cycleConfigRestored: boolean;
} {
  let addedDisciplines = 0;
  let addedTopics = 0;
  let addedSubtopics = 0;
  let addedPlans = 0;
  let addedActivities = 0;
  let addedQuestionLogs = 0;
  let addedQuestionSessions = 0;
  let addedEntries = 0;
  let addedWeakPoints = 0;

  // Disciplinas + Tópicos + Subtópicos + Pontos Fracos (não destrutivo)
  const mergedDisciplines: StudyDiscipline[] = current.disciplines.map((d) => {
    const normalizedSubMap: Record<string, string[]> = {};
    if (d.subtopicsByTopic) {
      for (const [k, v] of Object.entries(d.subtopicsByTopic)) {
        const keyLower = k.trim().toLowerCase();
        if (!keyLower || !Array.isArray(v)) continue;
        const existingList = normalizedSubMap[keyLower] ?? [];
        const existingSet = new Set(existingList.map((s) => s.trim().toLowerCase()));
        for (const sub of v) {
          const clean = String(sub ?? '').trim();
          const sLower = clean.toLowerCase();
          if (!clean || existingSet.has(sLower)) continue;
          existingList.push(clean);
          existingSet.add(sLower);
        }
        if (existingList.length > 0) {
          normalizedSubMap[keyLower] = existingList;
        }
      }
    }
    return {
      ...d,
      subjects: [...(d.subjects ?? [])],
      subtopicsByTopic: Object.keys(normalizedSubMap).length > 0 ? normalizedSubMap : undefined,
      weakPoints: [...(d.weakPoints ?? [])],
    };
  });
  const discById = new Map<string, StudyDiscipline>();
  const activeDiscByName = new Map<string, StudyDiscipline>();
  for (const d of mergedDisciplines) {
    discById.set(d.id, d);
    if (!d.archived) {
      activeDiscByName.set(d.name.trim().toLowerCase(), d);
    }
  }

  const rawDiscs = Array.isArray(rawLegacy.disciplines) ? rawLegacy.disciplines : [];
  for (const rawDiscItem of rawDiscs) {
    const normalized = normalizeLegacyDisciplineRaw(rawDiscItem);
    if (!normalized) continue;
    const legacyDisc = sanitizeDiscipline(normalized);
    const existing =
      discById.get(legacyDisc.id) ??
      (!legacyDisc.archived
        ? activeDiscByName.get(legacyDisc.name.trim().toLowerCase())
        : undefined);

    if (!existing) {
      mergedDisciplines.push(legacyDisc);
      discById.set(legacyDisc.id, legacyDisc);
      if (!legacyDisc.archived) {
        activeDiscByName.set(legacyDisc.name.trim().toLowerCase(), legacyDisc);
      }
      addedDisciplines += 1;
      addedTopics += (legacyDisc.subjects ?? []).length;
      if (legacyDisc.subtopicsByTopic) {
        for (const list of Object.values(legacyDisc.subtopicsByTopic)) {
          addedSubtopics += list.length;
        }
      }
      addedWeakPoints += (legacyDisc.weakPoints ?? []).length;
      continue;
    }

    // Mescla tópicos ausentes (case-insensitive)
    const existingTopics = new Set(
      (existing.subjects ?? []).map((t) => t.trim().toLowerCase())
    );
    const nextSubjects = [...(existing.subjects ?? [])];
    for (const tName of legacyDisc.subjects ?? []) {
      const key = tName.trim().toLowerCase();
      if (!key || existingTopics.has(key)) continue;
      nextSubjects.push(tName);
      existingTopics.add(key);
      addedTopics += 1;
    }
    existing.subjects = nextSubjects;

    // Mescla subtópicos ausentes (chaves já normalizadas em minúsculo)
    const nextSubMap: Record<string, string[]> = { ...(existing.subtopicsByTopic ?? {}) };
    if (legacyDisc.subtopicsByTopic) {
      for (const [rawKey, legacySubs] of Object.entries(legacyDisc.subtopicsByTopic)) {
        const keyLower = rawKey.trim().toLowerCase();
        if (!keyLower || !Array.isArray(legacySubs) || legacySubs.length === 0) continue;
        const currentSubs = [...(nextSubMap[keyLower] ?? [])];
        const existingSubSet = new Set(currentSubs.map((s) => s.trim().toLowerCase()));
        let topicSubsAdded = 0;
        for (const subName of legacySubs) {
          const sLower = subName.trim().toLowerCase();
          if (!sLower || existingSubSet.has(sLower)) continue;
          currentSubs.push(subName);
          existingSubSet.add(sLower);
          topicSubsAdded += 1;
        }
        if (topicSubsAdded > 0) {
          nextSubMap[keyLower] = currentSubs;
          addedSubtopics += topicSubsAdded;
        }
      }
    }
    existing.subtopicsByTopic = Object.keys(nextSubMap).length > 0 ? nextSubMap : undefined;

    // Mescla pontos fracos ausentes
    const existingWeak = new Set((existing.weakPoints ?? []).map((w) => w.trim().toLowerCase()));
    const nextWeak = [...(existing.weakPoints ?? [])];
    for (const w of legacyDisc.weakPoints ?? []) {
      const wKey = w.trim().toLowerCase();
      if (!wKey || existingWeak.has(wKey)) continue;
      nextWeak.push(w);
      existingWeak.add(wKey);
      addedWeakPoints += 1;
    }
    existing.weakPoints = nextWeak;
  }

  // Planos
  const mergedPlans = [...current.plans];
  const planIds = new Set(mergedPlans.map((p) => p.id));
  const rawPlans = Array.isArray(rawLegacy.plans) ? rawLegacy.plans : [];
  for (const rawPlan of rawPlans) {
    if (!rawPlan || typeof rawPlan !== 'object' || Array.isArray(rawPlan)) continue;
    const plan = sanitizeStudyPlan(rawPlan as Partial<StudyPlan>);
    if (planIds.has(plan.id)) continue;
    mergedPlans.push(plan);
    planIds.add(plan.id);
    addedPlans += 1;
  }

  // Atividades
  const mergedActivities = [...current.activities];
  const actIds = new Set(mergedActivities.map((a) => a.id));
  const rawActs = Array.isArray(rawLegacy.activities) ? rawLegacy.activities : [];
  for (const rawAct of rawActs) {
    if (!rawAct || typeof rawAct !== 'object' || Array.isArray(rawAct)) continue;
    const act = sanitizeActivityRecord(rawAct as Partial<StudyActivityRecord>);
    if (actIds.has(act.id)) continue;
    mergedActivities.push(act);
    actIds.add(act.id);
    addedActivities += 1;
  }

  // Logs de questões
  const mergedQLogs = [...current.questionLogs];
  const qlogIds = new Set(mergedQLogs.map((q) => q.id));
  const rawQLogs = Array.isArray(rawLegacy.questionLogs) ? rawLegacy.questionLogs : [];
  for (const rawQ of rawQLogs) {
    if (!rawQ || typeof rawQ !== 'object' || Array.isArray(rawQ)) continue;
    const q = sanitizeQuestionLogItem(rawQ as Partial<StudyQuestionLogItem>);
    if (qlogIds.has(q.id)) continue;
    mergedQLogs.push(q);
    qlogIds.add(q.id);
    addedQuestionLogs += 1;
  }

  // Sessões consolidadas de questões
  const mergedQSessions = [...current.questionSessions];
  const qsessIds = new Set(mergedQSessions.map((s) => s.id));
  const rawQSessions = Array.isArray(rawLegacy.questionSessions) ? rawLegacy.questionSessions : [];
  for (const rawS of rawQSessions) {
    if (!rawS || typeof rawS !== 'object' || Array.isArray(rawS)) continue;
    const s = sanitizeQuestionSessionRecord(rawS as Partial<StudyQuestionSessionRecord>);
    if (qsessIds.has(s.id)) continue;
    mergedQSessions.push(s);
    qsessIds.add(s.id);
    addedQuestionSessions += 1;
  }

  // Entradas legadas do planner
  const mergedEntries = [...current.entries];
  const entryIds = new Set(mergedEntries.map((e) => e.id));
  const rawEntries = Array.isArray(rawLegacy.entries) ? rawLegacy.entries : [];
  for (const rawE of rawEntries) {
    if (!rawE || typeof rawE !== 'object' || Array.isArray(rawE)) continue;
    const e = sanitizeEntry(rawE as Partial<StudyPlanEntry>, userId);
    if (entryIds.has(e.id)) continue;
    mergedEntries.push(e);
    entryIds.add(e.id);
    addedEntries += 1;
  }

  // Active plan ID
  const legacyActivePlanId =
    typeof rawLegacy.activePlanId === 'string' && rawLegacy.activePlanId.trim()
      ? rawLegacy.activePlanId.trim()
      : null;
  const activePlanId =
    current.activePlanId ??
    (legacyActivePlanId && planIds.has(legacyActivePlanId) ? legacyActivePlanId : mergedPlans[0]?.id ?? null);
  const activePlanRestored = Boolean(!current.activePlanId && activePlanId);

  // Cycle config (adota somente se o atual estiver vazio)
  const currentHasCycle =
    current.cycleConfig.items.length > 0 || current.cycleConfig.weeklySlots.length > 0;
  let cycleConfig = current.cycleConfig;
  let cycleConfigRestored = false;
  if (!currentHasCycle && rawLegacy.cycleConfig && typeof rawLegacy.cycleConfig === 'object') {
    const legacyCycle = sanitizeCycleConfig(rawLegacy.cycleConfig as Partial<StudyCycleConfig>);
    if (legacyCycle.items.length > 0 || legacyCycle.weeklySlots.length > 0) {
      cycleConfig = legacyCycle;
      cycleConfigRestored = true;
    }
  }

  const dedupedDisciplines = deduplicateActiveDisciplineColors(mergedDisciplines).disciplines;
  const totalAdded =
    addedDisciplines +
    addedTopics +
    addedSubtopics +
    addedPlans +
    addedActivities +
    addedQuestionLogs +
    addedQuestionSessions +
    addedEntries;
  const hasChanges =
    totalAdded > 0 || addedWeakPoints > 0 || cycleConfigRestored || activePlanRestored;

  return {
    bundle: {
      entries: sortEntries(mergedEntries),
      cycleConfig,
      disciplines: dedupedDisciplines,
      plans: mergedPlans.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      activePlanId,
      activities: sortActivities(mergedActivities),
      questionLogs: sortQuestionLogs(mergedQLogs),
      questionSessions: sortQuestionSessions(mergedQSessions),
      activeTimer: current.activeTimer,
      activeTimerUpdatedAt: current.activeTimerUpdatedAt,
      pendingCompletion: current.pendingCompletion,
      timerColumnsMissing: current.timerColumnsMissing,
      timerSyncError: current.timerSyncError,
    },
    summary: {
      addedDisciplines,
      addedTopics,
      addedSubtopics,
      addedPlans,
      addedActivities,
      addedQuestionLogs,
      addedQuestionSessions,
      addedEntries,
      addedWeakPoints,
      cycleConfigRestored,
      activePlanRestored,
      hasChanges,
      totalAdded,
    },
    cycleConfigRestored,
  };
}

async function hydrateUserFromRemoteIfNeeded(
  store: StudyPlannerStoreData,
  userId: string,
  authToken?: string | null,
  forceRefresh = false
): Promise<{
  remoteError: boolean;
  remoteErrorMessage?: string;
  timerSyncError?: string;
  legacyBackupSummary?: LegacyMigrationSummary;
  migratedFromLegacy?: LegacyMigrationSummary;
  legacyBackupError?: string;
}> {
  if (!globalForPlanner.__studyPlannerRemoteLoadedUsers) {
    globalForPlanner.__studyPlannerRemoteLoadedUsers = new Set();
  }
  if (
    !forceRefresh &&
    (globalForPlanner.__studyPlannerRemoteLoadedUsers.has(userId) ||
      userHasAnyDataInStore(store, userId))
  ) {
    return { remoteError: false };
  }

  try {
    const sb = getServerSupabase(authToken, userId);
    if (!sb) {
      if (userId !== 'guest') {
        return {
          remoteError: true,
          remoteErrorMessage:
            'Conexão com o Supabase indisponível no servidor para carregar seus dados de estudo.',
        };
      }
      return { remoteError: false };
    }

    if (!store.disciplinesByUser) store.disciplinesByUser = {};
    if (!store.plansByUser) store.plansByUser = {};
    if (!store.activePlanIdByUser) store.activePlanIdByUser = {};
    if (!store.activitiesByUser) store.activitiesByUser = {};
    if (!store.questionLogsByUser) store.questionLogsByUser = {};
    if (!store.questionSessionsByUser) store.questionSessionsByUser = {};
    if (!store.activeTimerByUser) store.activeTimerByUser = {};
    if (!store.activeTimerUpdatedAtByUser) store.activeTimerUpdatedAtByUser = {};
    if (!store.pendingCompletionByUser) store.pendingCompletionByUser = {};

    const applyRemoteBundle = (remote: {
      entries?: Partial<StudyPlanEntry>[];
      cycleConfig?: Partial<StudyCycleConfig>;
      disciplines?: Partial<StudyDiscipline>[];
      plans?: Partial<StudyPlan>[];
      activePlanId?: string | null;
      activities?: Partial<StudyActivityRecord>[];
      questionLogs?: Partial<StudyQuestionLogItem>[];
      questionSessions?: Partial<StudyQuestionSessionRecord>[];
      activeTimer?: ActiveTimerState | null;
      activeTimerUpdatedAt?: string | null;
      pendingCompletion?: CompletedPendingSession | null;
      timerColumnsMissing?: boolean;
    }) => {
      if (Array.isArray(remote.entries)) {
        store.byUser[userId] = remote.entries.map((item) => sanitizeEntry(item, userId));
      }
      if (remote.cycleConfig) {
        store.cycleByUser[userId] = sanitizeCycleConfig(remote.cycleConfig);
      }
      if (Array.isArray(remote.disciplines)) {
        const sanitized = remote.disciplines.map((d) => sanitizeDiscipline(d));
        store.disciplinesByUser![userId] = deduplicateActiveDisciplineColors(sanitized).disciplines;
      }
      if (Array.isArray(remote.plans)) {
        store.plansByUser![userId] = remote.plans.map((p) => sanitizeStudyPlan(p));
      }
      if (remote.activePlanId !== undefined) {
        store.activePlanIdByUser![userId] =
          typeof remote.activePlanId === 'string' && remote.activePlanId ? remote.activePlanId : null;
      }
      if (Array.isArray(remote.activities)) {
        store.activitiesByUser![userId] = sortActivities(
          remote.activities.map((a) => sanitizeActivityRecord(a))
        );
      }
      if (Array.isArray(remote.questionLogs)) {
        store.questionLogsByUser![userId] = sortQuestionLogs(
          remote.questionLogs.map((q) => sanitizeQuestionLogItem(q))
        );
      }
      if (Array.isArray(remote.questionSessions)) {
        store.questionSessionsByUser![userId] = sortQuestionSessions(
          remote.questionSessions.map((s) => sanitizeQuestionSessionRecord(s))
        );
      }
      if (!remote.timerColumnsMissing) {
        if (remote.activeTimer !== undefined) {
          store.activeTimerByUser![userId] = sanitizeActiveTimerState(remote.activeTimer);
        }
        if (remote.activeTimerUpdatedAt !== undefined) {
          store.activeTimerUpdatedAtByUser![userId] = sanitizeIsoString(
            remote.activeTimerUpdatedAt
          );
        }
        if (remote.pendingCompletion !== undefined) {
          store.pendingCompletionByUser![userId] = sanitizeCompletedPendingSession(
            remote.pendingCompletion
          );
        }
      }
    };

    // Fonte única de verdade no Supabase: tabelas dedicadas study_*
    // (leitura somente-leitura de notion_cache_blocos ocorre APENAS no GET para transferência automática/detecção de backup antigo)
    const dedicatedRes = await loadUserBundleFromDedicatedTables(sb, userId);
    if (dedicatedRes.status === 'ok' || dedicatedRes.status === 'empty') {
      const currentBundle: DedicatedPlannerBundle =
        dedicatedRes.status === 'ok'
          ? dedicatedRes.bundle
          : {
              entries: [],
              cycleConfig: DEFAULT_STUDY_CYCLE_CONFIG,
              disciplines: [],
              plans: [],
              activePlanId: null,
              activities: [],
              questionLogs: [],
              questionSessions: [],
            };
      const timerSyncError =
        dedicatedRes.status === 'ok' ? dedicatedRes.bundle.timerSyncError : undefined;

      if (forceRefresh && userId !== 'guest') {
        const legacyRes = await readLegacyPlannerBackup(sb, userId);
        if (legacyRes.status === 'error') {
          if (dedicatedRes.status === 'ok') {
            applyRemoteBundle(dedicatedRes.bundle);
          }
          globalForPlanner.__studyPlannerRemoteLoadedUsers.add(userId);
          return {
            remoteError: false,
            legacyBackupError: `${legacyRes.error} Execute migrate_study_planner_data_now.sql no SQL Editor do Supabase para concluir a transferência.`,
            ...(timerSyncError ? { timerSyncError } : {}),
          };
        }
        if (legacyRes.status === 'ok') {
          const merged = mergeLegacyIntoBundle(currentBundle, legacyRes.raw, userId);
          const hasLegacyAdditions = Boolean(merged.summary.hasChanges);
          if (hasLegacyAdditions) {
            if (countBundleItems(currentBundle) === 0) {
              // Tabelas dedicadas vazias: transfere automaticamente uma única vez sem tocar no backup antigo
              const saveRes = await saveUserBundleToDedicatedTables(sb, userId, merged.bundle);
              if (saveRes.status === 'ok') {
                applyRemoteBundle(merged.bundle);
                globalForPlanner.__studyPlannerRemoteLoadedUsers.add(userId);
                return {
                  remoteError: false,
                  migratedFromLegacy: merged.summary,
                  ...(timerSyncError ? { timerSyncError } : {}),
                };
              }
              return {
                remoteError: true,
                remoteErrorMessage: `Encontramos seus dados antigos, mas não foi possível transferi-los automaticamente (${
                  saveRes.status === 'error' ? saveRes.error : 'tabelas ausentes'
                }). Execute migrate_study_planner_data_now.sql no SQL Editor do Supabase.`,
              };
            }
            // Tabelas já possuem dados: apenas sinaliza opção de mesclar sem sobrescrever nada
            applyRemoteBundle(currentBundle);
            globalForPlanner.__studyPlannerRemoteLoadedUsers.add(userId);
            return {
              remoteError: false,
              legacyBackupSummary: merged.summary,
              ...(timerSyncError ? { timerSyncError } : {}),
            };
          }
        }
      }

      if (dedicatedRes.status === 'ok') {
        applyRemoteBundle(dedicatedRes.bundle);
      }
      globalForPlanner.__studyPlannerRemoteLoadedUsers.add(userId);
      return {
        remoteError: false,
        ...(timerSyncError ? { timerSyncError } : {}),
      };
    }

    if (dedicatedRes.status === 'missing_tables') {
      return {
        remoteError: true,
        remoteErrorMessage:
          'As tabelas dedicadas do planejamento (study_disciplines, study_topics, study_subtopics, etc.) ainda não existem no Supabase. Execute setup_study_planner_tables.sql no SQL Editor.',
      };
    }

    return {
      remoteError: true,
      remoteErrorMessage:
        dedicatedRes.error || 'Não foi possível carregar suas tabelas de estudo no Supabase.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[study-planner] Erro inesperado ao hidratar dados remotos:', msg);
    return {
      remoteError: true,
      remoteErrorMessage: `Erro inesperado ao consultar as tabelas de estudo: ${msg}`,
    };
  }
}

async function readStoreWithStatus(
  userId?: string,
  authToken?: string | null,
  forceRefresh = false
): Promise<{
  store: StudyPlannerStoreData;
  remoteError: boolean;
  remoteErrorMessage?: string;
  timerSyncError?: string;
  legacyBackupSummary?: LegacyMigrationSummary;
  migratedFromLegacy?: LegacyMigrationSummary;
  legacyBackupError?: string;
}> {
  if (!globalForPlanner.__studyPlannerStore) {
    const fromPrimary = await tryReadStoreFile(STORE_FILE);
    if (fromPrimary) {
      globalForPlanner.__studyPlannerStore = fromPrimary;
    } else {
      const fromTmp = await tryReadStoreFile(TMP_STORE_FILE);
      globalForPlanner.__studyPlannerStore = fromTmp ?? {
        byUser: {},
        cycleByUser: {},
        disciplinesByUser: {},
        plansByUser: {},
        activePlanIdByUser: {},
        activitiesByUser: {},
        questionLogsByUser: {},
        questionSessionsByUser: {},
        activeTimerByUser: {},
        activeTimerUpdatedAtByUser: {},
        pendingCompletionByUser: {},
      };
    }
  }

  const store = globalForPlanner.__studyPlannerStore;
  let remoteError = false;
  let remoteErrorMessage: string | undefined;
  let timerSyncError: string | undefined;
  let legacyBackupSummary: LegacyMigrationSummary | undefined;
  let migratedFromLegacy: LegacyMigrationSummary | undefined;
  let legacyBackupError: string | undefined;
  if (userId) {
    const res = await hydrateUserFromRemoteIfNeeded(store, userId, authToken, forceRefresh);
    remoteError = res.remoteError;
    remoteErrorMessage = res.remoteErrorMessage;
    timerSyncError = res.timerSyncError;
    legacyBackupSummary = res.legacyBackupSummary;
    migratedFromLegacy = res.migratedFromLegacy;
    legacyBackupError = res.legacyBackupError;
  }
  return {
    store,
    remoteError,
    remoteErrorMessage,
    timerSyncError,
    legacyBackupSummary,
    migratedFromLegacy,
    legacyBackupError,
  };
}

async function persistStoreToDisk(store: StudyPlannerStoreData): Promise<boolean> {
  const serialized = JSON.stringify(store, null, 2);
  let wroteDisk = false;
  const runWrite = async () => {
    const wrotePrimary = await tryWriteStoreFile(STORE_FILE, serialized);
    if (wrotePrimary) {
      wroteDisk = true;
      return;
    }
    const wroteTmp = await tryWriteStoreFile(TMP_STORE_FILE, serialized);
    if (wroteTmp) {
      wroteDisk = true;
    }
  };
  const chain = (globalForPlanner.__studyPlannerWriteChain ?? Promise.resolve()).then(
    runWrite,
    runWrite
  );
  globalForPlanner.__studyPlannerWriteChain = chain;
  await chain;
  return wroteDisk;
}

async function writeStore(
  store: StudyPlannerStoreData,
  userId?: string,
  renameHint?: TopicRenameHint,
  authToken?: string | null
): Promise<void> {
  let wroteRemote = false;
  // 1. Para contas autenticadas, grava exclusivamente nas tabelas dedicadas study_* do Supabase
  //    (sem notion_cache_blocos) e lança erro com diagnóstico sanitizado se falhar.
  if (userId) {
    const sb = getServerSupabase(authToken, userId);
    if (sb) {
      const bundle = buildUserBundle(store, userId);
      const dedicatedSave = await saveUserBundleToDedicatedTables(sb, userId, bundle, renameHint);
      if (dedicatedSave.status === 'error') {
        console.error('[study-planner] Falha ao persistir nas tabelas dedicadas:', dedicatedSave.error);
        throw new StudyPlannerPersistenceError(
          `Não foi possível salvar no banco de dados. ${dedicatedSave.error}`
        );
      }
      if (dedicatedSave.status === 'missing_tables') {
        throw new StudyPlannerPersistenceError(
          'As tabelas dedicadas do planejamento (study_disciplines, study_topics, study_subtopics, etc.) ainda não existem no Supabase. Execute setup_study_planner_tables.sql no SQL Editor.'
        );
      }
      wroteRemote = true;
    } else if (userId !== 'guest') {
      throw new StudyPlannerPersistenceError(
        'Não foi possível conectar ao Supabase para salvar suas alterações. Faça login novamente e verifique a configuração do banco.'
      );
    }
  }

  // 2. Confirma em memória e espelha em disco local após o banco aceitar (ou em modo visitante local)
  const serialized = JSON.stringify(store, null, 2);
  let wroteDisk = false;

  const runWrite = async () => {
    const wrotePrimary = await tryWriteStoreFile(STORE_FILE, serialized);
    if (wrotePrimary) {
      wroteDisk = true;
      return;
    }
    const wroteTmp = await tryWriteStoreFile(TMP_STORE_FILE, serialized);
    if (wroteTmp) {
      wroteDisk = true;
    }
  };

  const chain = (globalForPlanner.__studyPlannerWriteChain ?? Promise.resolve()).then(
    runWrite,
    runWrite
  );
  globalForPlanner.__studyPlannerWriteChain = chain;
  await chain;

  if (!wroteRemote && !wroteDisk) {
    throw new StudyPlannerPersistenceError(
      'Não foi possível salvar as alterações localmente nem no Supabase. Verifique a conexão com o banco.'
    );
  }

  globalForPlanner.__studyPlannerStore = store;
}

function sortEntries(entries: StudyPlanEntry[]): StudyPlanEntry[] {
  return [...entries].sort((a, b) => {
    const dateA = a.scheduledDate || '9999-12-31';
    const dateB = b.scheduledDate || '9999-12-31';
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

async function resolveAuthorizedPlannerUserId(
  req: NextRequest,
  requestedUserId?: string | null
): Promise<
  { ok: true; userId: string; token: string | null } | { ok: false; response: NextResponse }
> {
  const cleanRequested = sanitizeUserId(requestedUserId);
  const { configured, token, user } = await verifyRequestSupabaseUser(req);

  // Se foi enviado um token explícito, ele deve ser válido
  if (token && configured && !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Sessão inválida ou expirada.' }, { status: 401 }),
    };
  }

  // Modo visitante local/preview: permitido apenas quando não há um userId real solicitado
  if (cleanRequested === 'guest' && !user) {
    return { ok: true, userId: 'guest', token: null };
  }

  if (!configured) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Autenticação indisponível no servidor para acessar contas de usuário.' },
        { status: 503 }
      ),
    };
  }

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Autenticação necessária para acessar dados deste usuário.' },
        { status: 401 }
      ),
    };
  }
  if (cleanRequested !== 'guest' && cleanRequested !== user.id) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Acesso negado aos dados de outro usuário.' },
        { status: 403 }
      ),
    };
  }
  return { ok: true, userId: user.id, token: token ?? null };
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await resolveAuthorizedPlannerUserId(
      req,
      req.nextUrl.searchParams.get('userId')
    );
    if (!authResult.ok) return authResult.response;
    const { userId, token: authToken } = authResult;

    const timerOnly = req.nextUrl.searchParams.get('timerOnly') === '1';
    if (timerOnly) {
      const sb = getServerSupabase(authToken, userId);
      if (sb) {
        const res = await loadTimerStateFromDedicatedMeta(sb, userId);
        if (res.status === 'ok') {
          const { store } = await readStoreWithStatus(undefined, undefined, false);
          if (!store.activeTimerByUser) store.activeTimerByUser = {};
          if (!store.activeTimerUpdatedAtByUser) store.activeTimerUpdatedAtByUser = {};
          if (!store.pendingCompletionByUser) store.pendingCompletionByUser = {};
          const activeTimer = sanitizeActiveTimerState(res.activeTimer);
          const activeTimerUpdatedAt = sanitizeIsoString(res.activeTimerUpdatedAt);
          const pendingCompletion = sanitizeCompletedPendingSession(res.pendingCompletion);
          store.activeTimerByUser[userId] = activeTimer;
          store.activeTimerUpdatedAtByUser[userId] = activeTimerUpdatedAt;
          store.pendingCompletionByUser[userId] = pendingCompletion;
          return NextResponse.json({
            activeTimer,
            activeTimerUpdatedAt,
            pendingCompletion,
          });
        }
        if (res.status === 'missing_columns') {
          return NextResponse.json(
            { error: res.error, timerColumnsMissing: true, timerSyncError: res.error },
            { status: 503 }
          );
        }
        if (res.status === 'missing_tables') {
          return NextResponse.json(
            {
              error:
                'As tabelas dedicadas do planejamento ainda não existem no Supabase. Execute setup_study_planner_tables.sql no SQL Editor.',
            },
            { status: 503 }
          );
        }
        return NextResponse.json({ error: res.error }, { status: 503 });
      }
      if (userId !== 'guest') {
        return NextResponse.json(
          { error: 'Conexão com o Supabase indisponível para sincronizar o cronômetro.' },
          { status: 503 }
        );
      }
      const { store } = await readStoreWithStatus(userId, authToken, false);
      return NextResponse.json({
        activeTimer: store.activeTimerByUser?.[userId] ?? null,
        activeTimerUpdatedAt: store.activeTimerUpdatedAtByUser?.[userId] ?? null,
        pendingCompletion: store.pendingCompletionByUser?.[userId] ?? null,
      });
    }

    const {
      store,
      remoteError,
      remoteErrorMessage,
      timerSyncError,
      legacyBackupSummary,
      migratedFromLegacy,
      legacyBackupError,
    } = await readStoreWithStatus(userId, authToken, userId !== 'guest');
    if (remoteError) {
      return NextResponse.json(
        {
          error:
            remoteErrorMessage ||
            'Não foi possível carregar seus dados do banco agora. Tente novamente.',
        },
        { status: 503 }
      );
    }

    const currentDiscs = store.disciplinesByUser?.[userId];
    if (Array.isArray(currentDiscs) && currentDiscs.length > 1) {
      const deduped = deduplicateActiveDisciplineColors(currentDiscs);
      if (deduped.changed) {
        const snap = snapshotUserStore(store, userId);
        if (!store.disciplinesByUser) store.disciplinesByUser = {};
        store.disciplinesByUser[userId] = deduped.disciplines;
        try {
          await writeStore(store, userId, undefined, authToken);
        } catch (err) {
          restoreUserStore(store, userId, snap);
          console.error(
            '[study-planner] Falha ao salvar deduplicação de cores no GET:',
            err instanceof Error ? err.message : String(err)
          );
        }
      }
    }
    return NextResponse.json({
      ...buildUserBundle(store, userId),
      ...(timerSyncError ? { timerSyncError } : {}),
      ...(legacyBackupSummary ? { legacyBackupSummary } : {}),
      ...(migratedFromLegacy ? { migratedFromLegacy } : {}),
      ...(legacyBackupError ? { legacyBackupError } : {}),
    });
  } catch {
    return NextResponse.json({ error: 'Erro ao carregar plano de estudos.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  let rollbackContext:
    | { store: StudyPlannerStoreData; userId: string; snapshot: UserStoreSnapshot }
    | null = null;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? '');
    const authResult = await resolveAuthorizedPlannerUserId(
      req,
      typeof body.userId === 'string' ? body.userId : undefined
    );
    if (!authResult.ok) return authResult.response;
    const { userId, token: authToken } = authResult;

    // Caminho rápido e isolado para sincronizar cronômetro entre dispositivos na conta (study_planner_meta)
    if (action === 'saveTimerState') {
      const hasActiveTimer = Object.prototype.hasOwnProperty.call(body, 'activeTimer');
      const hasPendingCompletion = Object.prototype.hasOwnProperty.call(
        body,
        'pendingCompletion'
      );
      if (!hasActiveTimer && !hasPendingCompletion) {
        return NextResponse.json(
          { error: 'Nenhum estado do cronômetro informado para salvar.' },
          { status: 400 }
        );
      }
      const nowIso = new Date().toISOString();
      const updatedAt = sanitizeIsoString(body.updatedAt) ?? nowIso;
      const sanitizedTimer = hasActiveTimer ? sanitizeActiveTimerState(body.activeTimer) : undefined;
      if (sanitizedTimer && hasActiveTimer) {
        sanitizedTimer.updatedAt = updatedAt;
      }
      const sanitizedPending = hasPendingCompletion
        ? sanitizeCompletedPendingSession(body.pendingCompletion)
        : undefined;

      const sb = getServerSupabase(authToken, userId);
      if (sb) {
        const res = await saveTimerStateToDedicatedMeta(sb, userId, {
          hasActiveTimer,
          activeTimer: sanitizedTimer ?? null,
          hasPendingCompletion,
          pendingCompletion: sanitizedPending ?? null,
          updatedAt,
        });
        if (res.status === 'missing_columns') {
          return NextResponse.json(
            { error: res.error, timerColumnsMissing: true },
            { status: 503 }
          );
        }
        if (res.status === 'missing_tables') {
          return NextResponse.json(
            {
              error:
                'As tabelas dedicadas do planejamento ainda não existem no Supabase. Execute setup_study_planner_tables.sql no SQL Editor.',
            },
            { status: 503 }
          );
        }
        if (res.status === 'error') {
          return NextResponse.json({ error: res.error }, { status: 503 });
        }

        const { store } = await readStoreWithStatus(undefined, undefined, false);
        if (!store.activeTimerByUser) store.activeTimerByUser = {};
        if (!store.activeTimerUpdatedAtByUser) store.activeTimerUpdatedAtByUser = {};
        if (!store.pendingCompletionByUser) store.pendingCompletionByUser = {};
        const finalTimer = sanitizeActiveTimerState(res.activeTimer);
        const finalUpdatedAt = sanitizeIsoString(res.activeTimerUpdatedAt);
        const finalPending = sanitizeCompletedPendingSession(res.pendingCompletion);
        store.activeTimerByUser[userId] = finalTimer;
        store.activeTimerUpdatedAtByUser[userId] = finalUpdatedAt;
        store.pendingCompletionByUser[userId] = finalPending;
        await persistStoreToDisk(store);

        return NextResponse.json({
          activeTimer: finalTimer,
          activeTimerUpdatedAt: finalUpdatedAt,
          pendingCompletion: finalPending,
        });
      }

      if (userId !== 'guest') {
        return NextResponse.json(
          { error: 'Não foi possível conectar ao Supabase para salvar o cronômetro na conta.' },
          { status: 503 }
        );
      }

      const { store } = await readStoreWithStatus(userId, authToken, false);
      if (!store.activeTimerByUser) store.activeTimerByUser = {};
      if (!store.activeTimerUpdatedAtByUser) store.activeTimerUpdatedAtByUser = {};
      if (!store.pendingCompletionByUser) store.pendingCompletionByUser = {};

      const existingUpdatedAt = store.activeTimerUpdatedAtByUser[userId] ?? null;
      const existingMs = existingUpdatedAt ? Date.parse(existingUpdatedAt) : NaN;
      const incomingMs = Date.parse(updatedAt);
      const keepExistingTimer =
        hasActiveTimer &&
        !Number.isNaN(existingMs) &&
        !Number.isNaN(incomingMs) &&
        existingMs > incomingMs;

      if (hasActiveTimer && !keepExistingTimer) {
        store.activeTimerByUser[userId] = sanitizedTimer ?? null;
        store.activeTimerUpdatedAtByUser[userId] = updatedAt;
      }
      if (hasPendingCompletion) {
        store.pendingCompletionByUser[userId] = sanitizedPending ?? null;
      }

      const wroteDisk = await persistStoreToDisk(store);
      if (!wroteDisk) {
        return NextResponse.json(
          { error: 'Não foi possível salvar o cronômetro localmente.' },
          { status: 500 }
        );
      }
      return NextResponse.json({
        activeTimer: store.activeTimerByUser[userId] ?? null,
        activeTimerUpdatedAt: store.activeTimerUpdatedAtByUser[userId] ?? null,
        pendingCompletion: store.pendingCompletionByUser[userId] ?? null,
      });
    }

    // Transferência explícita e não destrutiva dos dados legados (notion_cache_blocos -> study_*)
    if (action === 'migrateFromLegacyCache') {
      if (userId === 'guest') {
        return NextResponse.json(
          { error: 'A transferência de dados antigos está disponível apenas para contas autenticadas.' },
          { status: 400 }
        );
      }
      const sb = getServerSupabase(authToken, userId);
      if (!sb) {
        return NextResponse.json(
          { error: 'Conexão com o Supabase indisponível para transferir seus dados antigos.' },
          { status: 503 }
        );
      }

      const dedicatedRes = await loadUserBundleFromDedicatedTables(sb, userId);
      if (dedicatedRes.status === 'missing_tables') {
        return NextResponse.json(
          {
            error:
              'As tabelas dedicadas ainda não existem no Supabase. Execute migrate_study_planner_data_now.sql no SQL Editor.',
          },
          { status: 503 }
        );
      }
      if (dedicatedRes.status === 'error') {
        return NextResponse.json({ error: dedicatedRes.error }, { status: 503 });
      }

      const legacyRes = await readLegacyPlannerBackup(sb, userId);
      if (legacyRes.status === 'not_found') {
        return NextResponse.json(
          { error: 'Nenhum backup antigo encontrado para esta conta.' },
          { status: 404 }
        );
      }
      if (legacyRes.status === 'error') {
        return NextResponse.json({ error: legacyRes.error }, { status: 503 });
      }

      const currentBundle: DedicatedPlannerBundle =
        dedicatedRes.status === 'ok'
          ? dedicatedRes.bundle
          : {
              entries: [],
              cycleConfig: DEFAULT_STUDY_CYCLE_CONFIG,
              disciplines: [],
              plans: [],
              activePlanId: null,
              activities: [],
              questionLogs: [],
              questionSessions: [],
            };

      const merged = mergeLegacyIntoBundle(currentBundle, legacyRes.raw, userId);
      if (merged.summary.hasChanges) {
        const saveRes = await saveUserBundleToDedicatedTables(sb, userId, merged.bundle);
        if (saveRes.status === 'missing_tables') {
          return NextResponse.json(
            {
              error:
                'As tabelas dedicadas ainda não existem no Supabase. Execute migrate_study_planner_data_now.sql no SQL Editor.',
            },
            { status: 503 }
          );
        }
        if (saveRes.status === 'error') {
          return NextResponse.json(
            {
              error: `Falha ao transferir dados antigos: ${saveRes.error}. Você também pode executar migrate_study_planner_data_now.sql no SQL Editor do Supabase.`,
            },
            { status: 503 }
          );
        }
      }

      const { store } = await readStoreWithStatus(undefined, undefined, false);
      if (!store.disciplinesByUser) store.disciplinesByUser = {};
      if (!store.plansByUser) store.plansByUser = {};
      if (!store.activePlanIdByUser) store.activePlanIdByUser = {};
      if (!store.activitiesByUser) store.activitiesByUser = {};
      if (!store.questionLogsByUser) store.questionLogsByUser = {};
      if (!store.questionSessionsByUser) store.questionSessionsByUser = {};
      if (!store.activeTimerByUser) store.activeTimerByUser = {};
      if (!store.activeTimerUpdatedAtByUser) store.activeTimerUpdatedAtByUser = {};
      if (!store.pendingCompletionByUser) store.pendingCompletionByUser = {};

      store.byUser[userId] = merged.bundle.entries;
      store.cycleByUser[userId] = merged.bundle.cycleConfig;
      store.disciplinesByUser[userId] = merged.bundle.disciplines;
      store.plansByUser[userId] = merged.bundle.plans;
      store.activePlanIdByUser[userId] = merged.bundle.activePlanId;
      store.activitiesByUser[userId] = merged.bundle.activities;
      store.questionLogsByUser[userId] = merged.bundle.questionLogs;
      store.questionSessionsByUser[userId] = merged.bundle.questionSessions;
      if (!currentBundle.timerColumnsMissing) {
        store.activeTimerByUser[userId] = currentBundle.activeTimer ?? null;
        store.activeTimerUpdatedAtByUser[userId] = currentBundle.activeTimerUpdatedAt ?? null;
        store.pendingCompletionByUser[userId] = currentBundle.pendingCompletion ?? null;
      }

      if (!globalForPlanner.__studyPlannerRemoteLoadedUsers) {
        globalForPlanner.__studyPlannerRemoteLoadedUsers = new Set();
      }
      globalForPlanner.__studyPlannerRemoteLoadedUsers.add(userId);
      await persistStoreToDisk(store);

      return NextResponse.json({
        ...buildUserBundle(store, userId),
        migratedFromLegacy: merged.summary,
      });
    }

    const clientTodayKey =
      sanitizeDateKey(typeof body.todayKey === 'string' ? body.todayKey : undefined) ||
      getTodayDateKey();

    const { store } = await readStoreWithStatus(userId, authToken);
    rollbackContext = {
      store,
      userId,
      snapshot: snapshotUserStore(store, userId),
    };
    const current = [...(store.byUser[userId] ?? [])];
    const currentCycle = store.cycleByUser[userId] ?? DEFAULT_STUDY_CYCLE_CONFIG;
    const nowIso = new Date().toISOString();

    if (action === 'createEntry') {
      const payload = (body.entry ?? {}) as Partial<StudyPlanEntry> & {
        initialActiveSeconds?: number;
        initialPausedSeconds?: number;
        initialPauseCount?: number;
        initialSession?: Partial<StudyTimeSession>;
      };
      const status = sanitizeStatus(payload.status);
      const statusMeta = getStatusMeta(status);
      const difficulty = sanitizeDifficulty(payload.difficulty);
      const diffMeta = getDifficultyMetaPlan(difficulty);

      const scheduledDate = sanitizeDateKey(payload.scheduledDate) || clientTodayKey;
      let actualDate = sanitizeDateKey(payload.actualDate);
      let nextReviewDate = sanitizeDateKey(payload.nextReviewDate);
      let lastActionAt =
        typeof payload.lastActionAt === 'string' && payload.lastActionAt
          ? payload.lastActionAt
          : null;
      let lastActionType = payload.lastActionType ?? null;

      const sessions = sanitizeSessions(payload.sessions);
      if (payload.initialSession) {
        const sanitized = sanitizeSessions([payload.initialSession]);
        if (sanitized.length > 0) sessions.unshift(sanitized[0]);
      } else {
        const manualActive = Math.max(0, Math.round(Number(payload.initialActiveSeconds) || 0));
        const manualPaused = Math.max(0, Math.round(Number(payload.initialPausedSeconds) || 0));
        const manualPauses = Math.max(0, Math.round(Number(payload.initialPauseCount) || 0));

        if (manualActive > 0 && sessions.length === 0) {
          const endDate = new Date();
          const startDate = new Date(endDate.getTime() - (manualActive + manualPaused) * 1000);
          sessions.push({
            id: makeId('sess'),
            actionType: statusMeta.actionType,
            startedAt: startDate.toISOString(),
            endedAt: endDate.toISOString(),
            activeSeconds: manualActive,
            pausedSeconds: manualPaused,
            pauseCount: manualPauses,
            pauses: [],
          });
        }
      }

      if (statusMeta.isCompleted || sessions.length > 0) {
        if (!actualDate) actualDate = clientTodayKey;
        if (!lastActionAt) lastActionAt = sessions[0]?.endedAt || nowIso;
        if (!lastActionType) lastActionType = sessions[0]?.actionType || statusMeta.actionType;
        if (!nextReviewDate) {
          nextReviewDate = addDaysToDateKey(actualDate, diffMeta.suggestedNextDays);
        }
      }

      const entry = sanitizeEntry(
        {
          ...payload,
          id: makeId('plan'),
          status,
          difficulty,
          scheduledDate,
          actualDate,
          nextReviewDate,
          lastActionAt,
          lastActionType,
          sessions,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        userId
      );

      const nextList = sortEntries([entry, ...current]);
      store.byUser[userId] = nextList;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ entry, entries: nextList, cycleConfig: currentCycle });
    }

    if (action === 'updateEntry') {
      const entryId = String(body.entryId ?? '');
      const patch = (body.patch ?? {}) as Partial<StudyPlanEntry>;
      const idx = current.findIndex((e) => e.id === entryId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Registro não encontrado.' }, { status: 404 });
      }
      const prev = current[idx];
      const nextStatus = patch.status ? sanitizeStatus(patch.status) : prev.status;
      const nextStatusMeta = getStatusMeta(nextStatus);
      const nextDiff = patch.difficulty ? sanitizeDifficulty(patch.difficulty) : prev.difficulty;
      const nextDiffMeta = getDifficultyMetaPlan(nextDiff);

      let actualDate =
        patch.actualDate !== undefined ? sanitizeDateKey(patch.actualDate) : prev.actualDate;
      let nextReviewDate =
        patch.nextReviewDate !== undefined
          ? sanitizeDateKey(patch.nextReviewDate)
          : prev.nextReviewDate;
      let lastActionAt = prev.lastActionAt;
      let lastActionType = prev.lastActionType;

      if (nextStatusMeta.isCompleted && nextStatus !== prev.status) {
        if (!actualDate) actualDate = clientTodayKey;
        lastActionAt = nowIso;
        lastActionType = nextStatusMeta.actionType;
        if (!nextReviewDate || nextReviewDate <= clientTodayKey) {
          nextReviewDate = addDaysToDateKey(actualDate, nextDiffMeta.suggestedNextDays);
        }
      }

      const updated = sanitizeEntry(
        {
          ...prev,
          ...patch,
          id: prev.id,
          status: nextStatus,
          difficulty: nextDiff,
          actualDate,
          nextReviewDate,
          lastActionAt,
          lastActionType,
          updatedAt: nowIso,
        },
        userId
      );

      current[idx] = updated;
      const nextList = sortEntries(current);
      store.byUser[userId] = nextList;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ entry: updated, entries: nextList, cycleConfig: currentCycle });
    }

    if (action === 'changeStatus') {
      const entryId = String(body.entryId ?? '');
      const nextStatus = sanitizeStatus(body.status);
      const idx = current.findIndex((e) => e.id === entryId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Registro não encontrado.' }, { status: 404 });
      }
      const prev = current[idx];
      const statusMeta = getStatusMeta(nextStatus);
      const diffMeta = getDifficultyMetaPlan(prev.difficulty);

      let actualDate = prev.actualDate;
      let lastActionAt = prev.lastActionAt;
      let lastActionType = prev.lastActionType;
      let nextReviewDate = prev.nextReviewDate;

      if (statusMeta.isCompleted) {
        actualDate = clientTodayKey;
        lastActionAt = nowIso;
        lastActionType = statusMeta.actionType;
        if (!nextReviewDate || nextReviewDate <= clientTodayKey) {
          nextReviewDate = addDaysToDateKey(clientTodayKey, diffMeta.suggestedNextDays);
        }
      }

      const updated: StudyPlanEntry = {
        ...prev,
        status: nextStatus,
        actualDate,
        lastActionAt,
        lastActionType,
        nextReviewDate,
        updatedAt: nowIso,
      };
      current[idx] = updated;
      const nextList = sortEntries(current);
      store.byUser[userId] = nextList;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ entry: updated, entries: nextList, cycleConfig: currentCycle });
    }

    if (action === 'logSession') {
      const entryId = String(body.entryId ?? '');
      const rawSession = (body.session ?? {}) as Partial<StudyTimeSession>;
      const idx = current.findIndex((e) => e.id === entryId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Registro não encontrado.' }, { status: 404 });
      }
      const prev = current[idx];
      const fallbackAction = getStatusMeta(prev.status).actionType;
      const sanitizedSession = sanitizeSessions([
        {
          ...rawSession,
          actionType: rawSession.actionType ?? fallbackAction,
          endedAt: rawSession.endedAt ?? nowIso,
        },
      ])[0];

      const nextStatus = toCompletedStatus(prev.status);
      const diffMeta = getDifficultyMetaPlan(prev.difficulty);
      const actualDate = clientTodayKey;
      const nextReviewDate =
        !prev.nextReviewDate || prev.nextReviewDate <= clientTodayKey
          ? addDaysToDateKey(clientTodayKey, diffMeta.suggestedNextDays)
          : prev.nextReviewDate;

      const updated: StudyPlanEntry = {
        ...prev,
        status: nextStatus,
        mood: sanitizedSession.moodAfter ?? prev.mood,
        actualDate,
        lastActionAt: sanitizedSession.endedAt || nowIso,
        lastActionType: sanitizedSession.actionType,
        nextReviewDate,
        sessions: [sanitizedSession, ...prev.sessions],
        updatedAt: nowIso,
      };

      current[idx] = updated;
      const nextList = sortEntries(current);
      store.byUser[userId] = nextList;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ entry: updated, entries: nextList, cycleConfig: currentCycle });
    }

    if (action === 'deleteEntry') {
      const entryId = String(body.entryId ?? '');
      const nextList = sortEntries(current.filter((e) => e.id !== entryId));
      store.byUser[userId] = nextList;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ entries: nextList, cycleConfig: currentCycle });
    }

    if (action === 'saveCycleConfig') {
      const cfg = sanitizeCycleConfig(body.cycleConfig as Partial<StudyCycleConfig>);
      cfg.updatedAt = nowIso;
      store.cycleByUser[userId] = cfg;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ entries: current, cycleConfig: cfg });
    }

    if (action === 'advanceCycleIndex') {
      if (currentCycle.items.length > 0) {
        const nextIdx = (currentCycle.currentCycleIndex + 1) % currentCycle.items.length;
        const updatedCycle: StudyCycleConfig = {
          ...currentCycle,
          currentCycleIndex: nextIdx,
          updatedAt: nowIso,
        };
        store.cycleByUser[userId] = updatedCycle;
        await writeStore(store, userId, undefined, authToken);
        return NextResponse.json({ entries: current, cycleConfig: updatedCycle });
      }
      return NextResponse.json({ entries: current, cycleConfig: currentCycle });
    }

    if (action === 'syncEntries') {
      const incoming = Array.isArray(body.entries) ? body.entries : [];
      const sanitized = incoming.map((item) =>
        sanitizeEntry(item as Partial<StudyPlanEntry>, userId)
      );
      const mergedById = new Map<string, StudyPlanEntry>();
      for (const e of sanitized) mergedById.set(e.id, e);
      for (const e of current) {
        const existing = mergedById.get(e.id);
        if (!existing || e.updatedAt >= existing.updatedAt) {
          mergedById.set(e.id, e);
        }
      }
      const nextList = sortEntries(Array.from(mergedById.values()));
      store.byUser[userId] = nextList;

      let nextCycle = currentCycle;
      if (body.cycleConfig) {
        const incomingCycle = sanitizeCycleConfig(body.cycleConfig as Partial<StudyCycleConfig>);
        if (currentCycle.items.length === 0 && currentCycle.weeklySlots.length === 0) {
          nextCycle = incomingCycle;
          store.cycleByUser[userId] = nextCycle;
        }
      }

      if (!store.disciplinesByUser) store.disciplinesByUser = {};
      if (!store.plansByUser) store.plansByUser = {};
      if (!store.activePlanIdByUser) store.activePlanIdByUser = {};
      if (!store.activitiesByUser) store.activitiesByUser = {};
      if (!store.questionLogsByUser) store.questionLogsByUser = {};
      if (!store.questionSessionsByUser) store.questionSessionsByUser = {};

      if ((store.disciplinesByUser[userId] ?? []).length === 0 && Array.isArray(body.disciplines) && body.disciplines.length > 0) {
        const sanitizedDiscs = body.disciplines.map((d) =>
          sanitizeDiscipline(d as Partial<StudyDiscipline>)
        );
        store.disciplinesByUser[userId] =
          deduplicateActiveDisciplineColors(sanitizedDiscs).disciplines;
      }
      if ((store.plansByUser[userId] ?? []).length === 0 && Array.isArray(body.plans) && body.plans.length > 0) {
        store.plansByUser[userId] = body.plans.map((p) =>
          sanitizeStudyPlan(p as Partial<StudyPlan>)
        );
        if (!store.activePlanIdByUser[userId]) {
          store.activePlanIdByUser[userId] =
            typeof body.activePlanId === 'string' && body.activePlanId
              ? body.activePlanId
              : store.plansByUser[userId][0]?.id ?? null;
        }
      }
      if ((store.activitiesByUser[userId] ?? []).length === 0 && Array.isArray(body.activities) && body.activities.length > 0) {
        store.activitiesByUser[userId] = sortActivities(
          body.activities.map((a) => sanitizeActivityRecord(a as Partial<StudyActivityRecord>))
        );
      }
      if ((store.questionLogsByUser[userId] ?? []).length === 0 && Array.isArray(body.questionLogs) && body.questionLogs.length > 0) {
        store.questionLogsByUser[userId] = sortQuestionLogs(
          body.questionLogs.map((q) => sanitizeQuestionLogItem(q as Partial<StudyQuestionLogItem>))
        );
      }
      if ((store.questionSessionsByUser[userId] ?? []).length === 0 && Array.isArray(body.questionSessions) && body.questionSessions.length > 0) {
        store.questionSessionsByUser[userId] = sortQuestionSessions(
          body.questionSessions.map((s) =>
            sanitizeQuestionSessionRecord(s as Partial<StudyQuestionSessionRecord>)
          )
        );
      }

      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    // =========================================================================
    // AÇÕES DA ARQUITETURA SEPARADA: DISCIPLINAS, PLANOS E REGISTRO DE ATIVIDADE
    // =========================================================================
    if (!store.disciplinesByUser) store.disciplinesByUser = {};
    if (!store.plansByUser) store.plansByUser = {};
    if (!store.activePlanIdByUser) store.activePlanIdByUser = {};
    if (!store.activitiesByUser) store.activitiesByUser = {};
    if (!store.questionLogsByUser) store.questionLogsByUser = {};
    if (!store.questionSessionsByUser) store.questionSessionsByUser = {};

    const currentDisciplines = [...(store.disciplinesByUser[userId] ?? [])];
    const currentPlans = [...(store.plansByUser[userId] ?? [])];
    const currentActivities = [...(store.activitiesByUser[userId] ?? [])];
    const currentQuestionLogs = [...(store.questionLogsByUser[userId] ?? [])];
    const currentQuestionSessions = [...(store.questionSessionsByUser[userId] ?? [])];
    const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

    const attachDisciplineToPlan = (plansList: StudyPlan[], targetPlanId: string | null, discId: string): StudyPlan[] => {
      if (!targetPlanId) return plansList;
      return plansList.map((plan) => {
        if (plan.id !== targetPlanId) return plan;
        const nextIds = plan.disciplineIds.includes(discId)
          ? plan.disciplineIds
          : [...plan.disciplineIds, discId];
        const hasInCycle = plan.cycle.items.some((item) => item.disciplineId === discId);
        const nextCycleItems =
          plan.organizationMode === 'cycle' && !hasInCycle
            ? [
                ...plan.cycle.items,
                {
                  id: makeId('pcyc'),
                  disciplineId: discId,
                  order: plan.cycle.items.length,
                },
              ]
            : plan.cycle.items;
        return {
          ...plan,
          disciplineIds: nextIds,
          cycle: {
            ...plan.cycle,
            items: nextCycleItems,
            isRoundCompleted: false,
          },
          updatedAt: nowIso,
        };
      });
    };

    if (action === 'createDiscipline') {
      const payload = (body.discipline ?? {}) as Partial<StudyDiscipline> & { planId?: string | null };
      const cleanName = String(payload.name ?? '').trim().replace(/\s+/g, ' ');
      if (!cleanName) {
        return NextResponse.json({ error: 'Informe o nome da disciplina.' }, { status: 400 });
      }
      const targetPlanId =
        typeof body.planId === 'string' && body.planId.trim()
          ? body.planId.trim()
          : typeof payload.planId === 'string' && payload.planId.trim()
          ? payload.planId.trim()
          : null;

      const requestedValidColor =
        typeof payload.color === 'string' &&
        DISCIPLINE_COLOR_OPTIONS.some((c) => c.id === payload.color)
          ? payload.color
          : undefined;

      const duplicateIdx = currentDisciplines.findIndex(
        (d) => normalizeName(d.name) === normalizeName(cleanName)
      );
      if (duplicateIdx >= 0) {
        const existing = currentDisciplines[duplicateIdx];
        if (existing.archived) {
          let resolvedColor = requestedValidColor ?? existing.color;
          const colorConflict = findDisciplineUsingColor(
            resolvedColor,
            currentDisciplines,
            existing.id
          );
          if (colorConflict) {
            if (requestedValidColor) {
              const colorLabel = getDisciplineColorMeta(requestedValidColor).label;
              return NextResponse.json(
                {
                  error: `A cor "${colorLabel}" já está em uso por "${colorConflict.name}". Escolha outra cor.`,
                },
                { status: 400 }
              );
            }
            resolvedColor = getNextAvailableDisciplineColor(currentDisciplines, existing.id);
          }
          const mergedSubjects = Array.from(
            new Set([
              ...(existing.subjects ?? []),
              ...(Array.isArray(payload.subjects) ? payload.subjects : []),
            ])
          );
          const reactivated = sanitizeDiscipline({
            ...existing,
            name: cleanName,
            code: payload.code !== undefined ? payload.code : existing.code,
            color: resolvedColor,
            coverStyle: payload.coverStyle ?? existing.coverStyle,
            coverImageUrl: payload.coverImageUrl !== undefined ? payload.coverImageUrl : existing.coverImageUrl,
            hideCoverTitle: payload.hideCoverTitle !== undefined ? payload.hideCoverTitle : existing.hideCoverTitle,
            subjects: mergedSubjects,
            archived: false,
            updatedAt: nowIso,
          });
          currentDisciplines[duplicateIdx] = reactivated;
          store.disciplinesByUser[userId] = currentDisciplines;
          store.plansByUser[userId] = attachDisciplineToPlan(currentPlans, targetPlanId, reactivated.id);
          await writeStore(store, userId, undefined, authToken);
          return NextResponse.json({ discipline: reactivated, ...buildUserBundle(store, userId) });
        }
        return NextResponse.json(
          { error: `Já existe uma disciplina ativa chamada "${existing.name}".` },
          { status: 400 }
        );
      }

      if (requestedValidColor) {
        const hasFreeColor = DISCIPLINE_COLOR_OPTIONS.some(
          (c) => !findDisciplineUsingColor(c.id, currentDisciplines)
        );
        const colorConflict = hasFreeColor
          ? findDisciplineUsingColor(requestedValidColor, currentDisciplines)
          : undefined;
        if (colorConflict) {
          const colorLabel = getDisciplineColorMeta(requestedValidColor).label;
          return NextResponse.json(
            {
              error: `A cor "${colorLabel}" já está em uso por "${colorConflict.name}". Escolha outra cor.`,
            },
            { status: 400 }
          );
        }
      }

      const finalColor =
        requestedValidColor ?? getNextAvailableDisciplineColor(currentDisciplines);

      const discipline = sanitizeDiscipline({
        ...payload,
        color: finalColor,
        id: makeId('disc'),
        name: cleanName,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      store.disciplinesByUser[userId] = [...currentDisciplines, discipline];
      store.plansByUser[userId] = attachDisciplineToPlan(currentPlans, targetPlanId, discipline.id);
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ discipline, ...buildUserBundle(store, userId) });
    }

    if (action === 'updateDiscipline') {
      const disciplineId = String(body.disciplineId ?? '');
      const patch = (body.patch ?? {}) as Partial<StudyDiscipline>;
      const idx = currentDisciplines.findIndex((d) => d.id === disciplineId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Disciplina não encontrada.' }, { status: 404 });
      }
      const prev = currentDisciplines[idx];
      let nextName = prev.name;
      if (patch.name !== undefined) {
        const cleanPatchName = String(patch.name ?? '').trim().replace(/\s+/g, ' ');
        if (!cleanPatchName) {
          return NextResponse.json({ error: 'O nome da disciplina não pode ficar vazio.' }, { status: 400 });
        }
        const conflict = currentDisciplines.find(
          (d) => d.id !== disciplineId && normalizeName(d.name) === normalizeName(cleanPatchName)
        );
        if (conflict) {
          return NextResponse.json(
            {
              error: conflict.archived
                ? `Já existe uma disciplina arquivada chamada "${conflict.name}". Desarquive ou exclua antes.`
                : `Já existe outra disciplina chamada "${conflict.name}".`,
            },
            { status: 400 }
          );
        }
        nextName = cleanPatchName;
      }

      const willBeArchived =
        patch.archived !== undefined ? Boolean(patch.archived) : Boolean(prev.archived);
      let nextColor = prev.color;

      if (!willBeArchived) {
        if (patch.color !== undefined) {
          if (!DISCIPLINE_COLOR_OPTIONS.some((c) => c.id === patch.color)) {
            return NextResponse.json({ error: 'Cor inválida para a matéria.' }, { status: 400 });
          }
          const hasFreeColor = DISCIPLINE_COLOR_OPTIONS.some(
            (c) => !findDisciplineUsingColor(c.id, currentDisciplines, disciplineId)
          );
          const colorConflict = hasFreeColor
            ? findDisciplineUsingColor(patch.color, currentDisciplines, disciplineId)
            : undefined;
          if (colorConflict) {
            const colorLabel = getDisciplineColorMeta(patch.color).label;
            return NextResponse.json(
              {
                error: `A cor "${colorLabel}" já está em uso por "${colorConflict.name}". Escolha outra cor.`,
              },
              { status: 400 }
            );
          }
          nextColor = patch.color;
        } else if (prev.archived && patch.archived === false) {
          const colorConflict = findDisciplineUsingColor(
            prev.color,
            currentDisciplines,
            disciplineId
          );
          if (colorConflict) {
            nextColor = getNextAvailableDisciplineColor(currentDisciplines, disciplineId);
          }
        }
      } else if (
        patch.color !== undefined &&
        DISCIPLINE_COLOR_OPTIONS.some((c) => c.id === patch.color)
      ) {
        nextColor = patch.color;
      }

      const updated = sanitizeDiscipline({
        ...prev,
        ...patch,
        id: prev.id,
        name: nextName,
        color: nextColor,
        createdAt: prev.createdAt,
        updatedAt: nowIso,
      });
      currentDisciplines[idx] = updated;
      store.disciplinesByUser[userId] = currentDisciplines;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ discipline: updated, ...buildUserBundle(store, userId) });
    }

    if (action === 'renameDisciplineTopic') {
      const disciplineId = String(body.disciplineId ?? '').trim();
      const rawOldName = String(body.oldName ?? '').trim();
      const cleanNewName = String(body.newName ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 140);
      const rawParentTopicName =
        typeof body.parentTopicName === 'string' && body.parentTopicName.trim()
          ? body.parentTopicName.trim()
          : '';

      const idx = currentDisciplines.findIndex((d) => d.id === disciplineId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Disciplina não encontrada.' }, { status: 404 });
      }
      if (!rawOldName) {
        return NextResponse.json({ error: 'Tópico de origem inválido.' }, { status: 400 });
      }
      if (!cleanNewName) {
        return NextResponse.json({ error: 'Informe o novo nome do tópico.' }, { status: 400 });
      }

      const prev = currentDisciplines[idx];
      const oldLower = rawOldName.toLowerCase();
      const newLower = cleanNewName.toLowerCase();

      if (rawOldName === cleanNewName) {
        return NextResponse.json({ discipline: prev, ...buildUserBundle(store, userId) });
      }

      const replaceTokenInSubject = (rawSubject: string): string => {
        const trimmed = rawSubject.trim();
        if (!trimmed) return rawSubject;
        if (trimmed.toLowerCase() === oldLower) return cleanNewName;
        if (trimmed.includes(' · ')) {
          const parts = trimmed.split(' · ').map((part) =>
            part.trim().toLowerCase() === oldLower ? cleanNewName : part.trim()
          );
          return normalizeTopicNames(parts).join(' · ').slice(0, 280);
        }
        return rawSubject;
      };

      let nextSubjects = [...(prev.subjects ?? [])];
      const nextSubtopicsMap: Record<string, string[]> = {};
      for (const [k, list] of Object.entries(prev.subtopicsByTopic ?? {})) {
        nextSubtopicsMap[k.trim().toLowerCase()] = [...list];
      }

      if (rawParentTopicName) {
        const parentLower = rawParentTopicName.toLowerCase();
        if (newLower === parentLower) {
          return NextResponse.json(
            { error: 'O subtópico não pode ter o mesmo nome do tópico maior.' },
            { status: 400 }
          );
        }
        const currentSubs = nextSubtopicsMap[parentLower] ?? [];
        const replacedSubs = currentSubs.map((s) =>
          s.trim().toLowerCase() === oldLower ? cleanNewName : s
        );
        if (!replacedSubs.some((s) => s.trim().toLowerCase() === newLower)) {
          replacedSubs.push(cleanNewName);
        }
        nextSubtopicsMap[parentLower] = normalizeTopicNames(replacedSubs);
      } else {
        const replacedSubjects = nextSubjects.map((s) =>
          s.trim().toLowerCase() === oldLower ? cleanNewName : s
        );
        const hadSavedSubject = nextSubjects.some((s) => s.trim().toLowerCase() === oldLower);
        if (!hadSavedSubject) {
          replacedSubjects.push(cleanNewName);
        }
        nextSubjects = normalizeTopicNames(replacedSubjects);

        if (oldLower !== newLower && Array.isArray(nextSubtopicsMap[oldLower])) {
          const oldSubs = nextSubtopicsMap[oldLower];
          const existingTargetSubs = nextSubtopicsMap[newLower] ?? [];
          nextSubtopicsMap[newLower] = normalizeTopicNames([...existingTargetSubs, ...oldSubs]);
          delete nextSubtopicsMap[oldLower];
        }
      }

      const updatedDiscipline = sanitizeDiscipline({
        ...prev,
        subjects: nextSubjects,
        subtopicsByTopic: nextSubtopicsMap,
        updatedAt: nowIso,
      });
      currentDisciplines[idx] = updatedDiscipline;
      store.disciplinesByUser[userId] = currentDisciplines;

      // Atualiza planos (agenda + trilha: completedKeys e subtopicsByTopic)
      const oldTopicKey = makeTrailTopicKey(
        disciplineId,
        rawParentTopicName || rawOldName
      );
      const newTopicKey = makeTrailTopicKey(
        disciplineId,
        rawParentTopicName || cleanNewName
      );
      const oldSubKey = rawParentTopicName
        ? makeTrailSubtopicKey(disciplineId, rawParentTopicName, rawOldName)
        : '';
      const newSubKey = rawParentTopicName
        ? makeTrailSubtopicKey(disciplineId, rawParentTopicName, cleanNewName)
        : '';

      store.plansByUser[userId] = currentPlans.map((plan) => {
        let changed = false;
        const nextSchedule = plan.schedule.map((item) => {
          if (
            item.disciplineId === disciplineId &&
            item.subjectHint &&
            item.subjectHint.trim().toLowerCase() === oldLower
          ) {
            changed = true;
            return { ...item, subjectHint: cleanNewName };
          }
          return item;
        });

        let nextTrail = plan.trail;
        if (plan.trail) {
          const nextCompletedKeys: string[] = [];
          for (const key of plan.trail.completedKeys ?? []) {
            if (rawParentTopicName) {
              if (key === oldSubKey) {
                changed = true;
                nextCompletedKeys.push(newSubKey);
                continue;
              }
            } else if (oldTopicKey !== newTopicKey) {
              if (key === oldTopicKey) {
                changed = true;
                nextCompletedKeys.push(newTopicKey);
                continue;
              }
              if (key.startsWith(`${oldTopicKey}::`)) {
                changed = true;
                nextCompletedKeys.push(`${newTopicKey}${key.slice(oldTopicKey.length)}`);
                continue;
              }
            }
            nextCompletedKeys.push(key);
          }

          const nextTrailSubs: Record<string, string[]> = {};
          for (const [tKey, subs] of Object.entries(plan.trail.subtopicsByTopic ?? {})) {
            if (rawParentTopicName && tKey === oldTopicKey) {
              const updatedSubs = normalizeTopicNames(
                subs.map((s) => (s.trim().toLowerCase() === oldLower ? cleanNewName : s))
              );
              if (updatedSubs.length > 0) nextTrailSubs[tKey] = updatedSubs;
              changed = true;
            } else if (!rawParentTopicName && oldTopicKey !== newTopicKey && tKey === oldTopicKey) {
              const existing = nextTrailSubs[newTopicKey] ?? [];
              nextTrailSubs[newTopicKey] = normalizeTopicNames([...existing, ...subs]);
              changed = true;
            } else {
              nextTrailSubs[tKey] = [...subs];
            }
          }

          if (changed) {
            nextTrail = {
              completedKeys: Array.from(new Set(nextCompletedKeys)),
              completedDisciplineIds: [...(plan.trail.completedDisciplineIds ?? [])],
              subtopicsByTopic: nextTrailSubs,
            };
          }
        }

        if (!changed) return plan;
        return sanitizeStudyPlan({
          ...plan,
          schedule: nextSchedule,
          trail: nextTrail,
          updatedAt: nowIso,
        });
      });

      // Atualiza atividades históricas/programadas da disciplina
      store.activitiesByUser[userId] = sortActivities(
        currentActivities.map((act) => {
          if (act.disciplineId !== disciplineId) return act;
          let actChanged = false;
          let nextTopics = act.topics;
          if (Array.isArray(act.topics) && act.topics.length > 0) {
            const mapped = act.topics.map((t) => {
              let item = t;
              if (item.name.trim().toLowerCase() === oldLower) {
                item = { ...item, name: cleanNewName };
                actChanged = true;
              }
              if (!rawParentTopicName && item.parentTopic?.trim().toLowerCase() === oldLower) {
                item = { ...item, parentTopic: cleanNewName };
                actChanged = true;
              }
              return item;
            });
            if (actChanged) {
              nextTopics = mapped;
            }
          }
          const nextSubject = replaceTokenInSubject(act.subject);
          if (nextSubject !== act.subject) actChanged = true;
          if (!actChanged) return act;
          return sanitizeActivityRecord({
            ...act,
            subject: nextSubject,
            ...(nextTopics ? { topics: nextTopics } : {}),
          });
        })
      );

      // Atualiza questionLogs
      store.questionLogsByUser[userId] = sortQuestionLogs(
        currentQuestionLogs.map((log) => {
          if (
            log.disciplineId === disciplineId &&
            log.topic &&
            log.topic.trim().toLowerCase() === oldLower
          ) {
            return { ...log, topic: cleanNewName };
          }
          return log;
        })
      );

      // Atualiza questionSessions
      store.questionSessionsByUser[userId] = sortQuestionSessions(
        currentQuestionSessions.map((sess) => {
          let sessChanged = false;
          const nextBreakdown = sess.disciplineBreakdown.map((item) => {
            if (item.disciplineId !== disciplineId) return item;
            const nextTopics = normalizeTopicNames(
              item.topics.map((t) => {
                if (t.trim().toLowerCase() === oldLower) {
                  sessChanged = true;
                  return cleanNewName;
                }
                return t;
              })
            );
            return { ...item, topics: nextTopics };
          });
          return sessChanged ? { ...sess, disciplineBreakdown: nextBreakdown } : sess;
        })
      );

      await writeStore(
        store,
        userId,
        {
          disciplineId,
          oldName: rawOldName,
          newName: cleanNewName,
          ...(rawParentTopicName ? { parentTopicName: rawParentTopicName } : {}),
        },
        authToken
      );
      return NextResponse.json({
        discipline: updatedDiscipline,
        ...buildUserBundle(store, userId),
      });
    }

    if (action === 'deleteDisciplineTopic') {
      const disciplineId = String(body.disciplineId ?? '').trim();
      const rawName = String(body.name ?? '').trim();
      const rawParentTopicName =
        typeof body.parentTopicName === 'string' && body.parentTopicName.trim()
          ? body.parentTopicName.trim()
          : '';

      const idx = currentDisciplines.findIndex((d) => d.id === disciplineId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Disciplina não encontrada.' }, { status: 404 });
      }
      if (!rawName) {
        return NextResponse.json({ error: 'Informe o tópico para excluir.' }, { status: 400 });
      }

      const prev = currentDisciplines[idx];
      const targetLower = rawName.toLowerCase();
      const nextSubtopicsMap: Record<string, string[]> = {};
      for (const [k, list] of Object.entries(prev.subtopicsByTopic ?? {})) {
        nextSubtopicsMap[k.trim().toLowerCase()] = [...list];
      }

      let nextSubjects = [...(prev.subjects ?? [])];
      if (rawParentTopicName) {
        const parentLower = rawParentTopicName.toLowerCase();
        const filteredSubs = (nextSubtopicsMap[parentLower] ?? []).filter(
          (s) => s.trim().toLowerCase() !== targetLower
        );
        if (filteredSubs.length > 0) {
          nextSubtopicsMap[parentLower] = filteredSubs;
        } else {
          delete nextSubtopicsMap[parentLower];
        }
      } else {
        nextSubjects = nextSubjects.filter((s) => s.trim().toLowerCase() !== targetLower);
        delete nextSubtopicsMap[targetLower];
      }

      const updatedDiscipline = sanitizeDiscipline({
        ...prev,
        subjects: nextSubjects,
        subtopicsByTopic: nextSubtopicsMap,
        updatedAt: nowIso,
      });
      currentDisciplines[idx] = updatedDiscipline;
      store.disciplinesByUser[userId] = currentDisciplines;

      // Remove chaves órfãs na trilha dos planos (preservando o histórico de atividades)
      const topicKey = makeTrailTopicKey(disciplineId, rawParentTopicName || rawName);
      const subKey = rawParentTopicName
        ? makeTrailSubtopicKey(disciplineId, rawParentTopicName, rawName)
        : '';

      store.plansByUser[userId] = currentPlans.map((plan) => {
        if (!plan.trail) return plan;
        let changed = false;
        const nextCompletedKeys = (plan.trail.completedKeys ?? []).filter((key) => {
          const remove = rawParentTopicName
            ? key === subKey
            : key === topicKey || key.startsWith(`${topicKey}::`);
          if (remove) changed = true;
          return !remove;
        });

        const nextTrailSubs: Record<string, string[]> = {};
        for (const [tKey, subs] of Object.entries(plan.trail.subtopicsByTopic ?? {})) {
          if (rawParentTopicName && tKey === topicKey) {
            const filtered = subs.filter((s) => s.trim().toLowerCase() !== targetLower);
            if (filtered.length !== subs.length) changed = true;
            if (filtered.length > 0) nextTrailSubs[tKey] = filtered;
          } else if (!rawParentTopicName && tKey === topicKey) {
            changed = true;
          } else {
            nextTrailSubs[tKey] = [...subs];
          }
        }

        if (!changed) return plan;
        return sanitizeStudyPlan({
          ...plan,
          trail: {
            completedKeys: nextCompletedKeys,
            completedDisciplineIds: [...(plan.trail.completedDisciplineIds ?? [])],
            subtopicsByTopic: nextTrailSubs,
          },
          updatedAt: nowIso,
        });
      });

      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({
        discipline: updatedDiscipline,
        ...buildUserBundle(store, userId),
      });
    }

    if (action === 'moveDisciplineTopic') {
      const sourceDisciplineId = String(body.sourceDisciplineId ?? '').trim();
      const targetDisciplineId = String(body.targetDisciplineId ?? '').trim();
      const rawName = String(body.name ?? '').trim();
      const rawParentTopicName =
        typeof body.parentTopicName === 'string' && body.parentTopicName.trim()
          ? body.parentTopicName.trim()
          : '';

      if (!sourceDisciplineId || !targetDisciplineId || sourceDisciplineId === targetDisciplineId) {
        return NextResponse.json(
          { error: 'Selecione uma disciplina de destino diferente.' },
          { status: 400 }
        );
      }
      if (!rawName) {
        return NextResponse.json({ error: 'Informe o tópico para mover.' }, { status: 400 });
      }

      const srcIdx = currentDisciplines.findIndex((d) => d.id === sourceDisciplineId);
      const tgtIdx = currentDisciplines.findIndex((d) => d.id === targetDisciplineId);
      if (srcIdx < 0 || tgtIdx < 0) {
        return NextResponse.json({ error: 'Disciplina não encontrada.' }, { status: 404 });
      }

      const srcDisc = currentDisciplines[srcIdx];
      const tgtDisc = currentDisciplines[tgtIdx];
      const topicLower = rawName.toLowerCase();

      const srcSubMap: Record<string, string[]> = {};
      for (const [k, list] of Object.entries(srcDisc.subtopicsByTopic ?? {})) {
        srcSubMap[k.trim().toLowerCase()] = [...list];
      }
      const tgtSubMap: Record<string, string[]> = {};
      for (const [k, list] of Object.entries(tgtDisc.subtopicsByTopic ?? {})) {
        tgtSubMap[k.trim().toLowerCase()] = [...list];
      }

      let srcSubjects = [...(srcDisc.subjects ?? [])];
      const tgtSubjects = normalizeTopicNames([...(tgtDisc.subjects ?? []), rawName]);
      const movedSubtopics: string[] = [];

      if (rawParentTopicName) {
        const parentLower = rawParentTopicName.toLowerCase();
        const filteredSubs = (srcSubMap[parentLower] ?? []).filter(
          (s) => s.trim().toLowerCase() !== topicLower
        );
        if (filteredSubs.length > 0) srcSubMap[parentLower] = filteredSubs;
        else delete srcSubMap[parentLower];
      } else {
        srcSubjects = srcSubjects.filter((s) => s.trim().toLowerCase() !== topicLower);
        if (Array.isArray(srcSubMap[topicLower]) && srcSubMap[topicLower].length > 0) {
          movedSubtopics.push(...srcSubMap[topicLower]);
          tgtSubMap[topicLower] = normalizeTopicNames([
            ...(tgtSubMap[topicLower] ?? []),
            ...srcSubMap[topicLower],
          ]);
        }
        delete srcSubMap[topicLower];
      }

      const updatedSrc = sanitizeDiscipline({
        ...srcDisc,
        subjects: srcSubjects,
        subtopicsByTopic: srcSubMap,
        updatedAt: nowIso,
      });
      const updatedTgt = sanitizeDiscipline({
        ...tgtDisc,
        subjects: tgtSubjects,
        subtopicsByTopic: tgtSubMap,
        updatedAt: nowIso,
      });
      currentDisciplines[srcIdx] = updatedSrc;
      currentDisciplines[tgtIdx] = updatedTgt;
      store.disciplinesByUser[userId] = currentDisciplines;

      const movedNamesLower = new Set<string>([topicLower]);
      for (const sub of movedSubtopics) {
        const sLower = sub.trim().toLowerCase();
        if (sLower) movedNamesLower.add(sLower);
      }

      // Atualiza planos (agenda e trilha)
      const oldTopicKey = makeTrailTopicKey(
        sourceDisciplineId,
        rawParentTopicName || rawName
      );
      const oldSubKey = rawParentTopicName
        ? makeTrailSubtopicKey(sourceDisciplineId, rawParentTopicName, rawName)
        : '';
      const newTopicKey = makeTrailTopicKey(targetDisciplineId, rawName);

      store.plansByUser[userId] = currentPlans.map((plan) => {
        let changed = false;
        const nextSchedule = plan.schedule.map((item) => {
          if (
            item.disciplineId === sourceDisciplineId &&
            item.subjectHint &&
            movedNamesLower.has(item.subjectHint.trim().toLowerCase())
          ) {
            changed = true;
            return {
              ...item,
              disciplineId: targetDisciplineId,
              disciplineName: updatedTgt.name,
            };
          }
          return item;
        });

        let nextTrail = plan.trail;
        if (plan.trail) {
          const nextCompletedKeys: string[] = [];
          for (const key of plan.trail.completedKeys ?? []) {
            if (rawParentTopicName) {
              if (key === oldSubKey) {
                changed = true;
                nextCompletedKeys.push(newTopicKey);
                continue;
              }
            } else {
              if (key === oldTopicKey) {
                changed = true;
                nextCompletedKeys.push(newTopicKey);
                continue;
              }
              if (key.startsWith(`${oldTopicKey}::`)) {
                changed = true;
                nextCompletedKeys.push(`${newTopicKey}${key.slice(oldTopicKey.length)}`);
                continue;
              }
            }
            nextCompletedKeys.push(key);
          }

          const nextTrailSubs: Record<string, string[]> = {};
          for (const [tKey, subs] of Object.entries(plan.trail.subtopicsByTopic ?? {})) {
            if (rawParentTopicName && tKey === oldTopicKey) {
              const filtered = subs.filter((s) => s.trim().toLowerCase() !== topicLower);
              if (filtered.length !== subs.length) changed = true;
              if (filtered.length > 0) nextTrailSubs[tKey] = filtered;
            } else if (!rawParentTopicName && tKey === oldTopicKey) {
              nextTrailSubs[newTopicKey] = normalizeTopicNames([
                ...(nextTrailSubs[newTopicKey] ?? []),
                ...subs,
              ]);
              changed = true;
            } else {
              nextTrailSubs[tKey] = [...subs];
            }
          }

          if (changed) {
            nextTrail = {
              completedKeys: Array.from(new Set(nextCompletedKeys)),
              completedDisciplineIds: [...(plan.trail.completedDisciplineIds ?? [])],
              subtopicsByTopic: nextTrailSubs,
            };
          }
        }

        if (!changed) return plan;
        return sanitizeStudyPlan({
          ...plan,
          schedule: nextSchedule,
          trail: nextTrail,
          updatedAt: nowIso,
        });
      });

      // Atualiza atividades cuja totalidade dos tópicos pertence ao tópico movido
      store.activitiesByUser[userId] = sortActivities(
        currentActivities.map((act) => {
          if (act.disciplineId !== sourceDisciplineId) return act;
          const actTopics = Array.isArray(act.topics) ? act.topics : [];
          if (actTopics.length > 0) {
            const allMatch = actTopics.every((t) =>
              movedNamesLower.has(t.name.trim().toLowerCase())
            );
            if (!allMatch) return act;
          } else {
            const subj = (act.subject ?? '').trim();
            if (!subj) return act;
            const parts = subj.includes(' · ')
              ? subj.split(' · ').map((p) => p.trim().toLowerCase()).filter(Boolean)
              : [subj.toLowerCase()];
            if (parts.length === 0 || !parts.every((p) => movedNamesLower.has(p))) {
              return act;
            }
          }
          return sanitizeActivityRecord({
            ...act,
            disciplineId: targetDisciplineId,
            disciplineName: updatedTgt.name,
          });
        })
      );

      // Move questionLogs do tópico/subtópicos
      store.questionLogsByUser[userId] = sortQuestionLogs(
        currentQuestionLogs.map((log) => {
          if (
            log.disciplineId === sourceDisciplineId &&
            log.topic &&
            movedNamesLower.has(log.topic.trim().toLowerCase())
          ) {
            return {
              ...log,
              disciplineId: targetDisciplineId,
              disciplineName: updatedTgt.name,
            };
          }
          return log;
        })
      );

      // Atualiza rótulos de tópicos nas sessões consolidadas de questões
      store.questionSessionsByUser[userId] = sortQuestionSessions(
        currentQuestionSessions.map((sess) => {
          let sessChanged = false;
          const movedLabels: string[] = [];
          const nextBreakdown = sess.disciplineBreakdown.map((item) => {
            if (item.disciplineId !== sourceDisciplineId) return item;
            const kept: string[] = [];
            for (const t of item.topics) {
              if (movedNamesLower.has(t.trim().toLowerCase())) {
                movedLabels.push(t);
                sessChanged = true;
              } else {
                kept.push(t);
              }
            }
            return { ...item, topics: kept };
          });
          if (!sessChanged) return sess;
          const tgtEntryIdx = nextBreakdown.findIndex(
            (b) => b.disciplineId === targetDisciplineId
          );
          if (tgtEntryIdx >= 0) {
            nextBreakdown[tgtEntryIdx] = {
              ...nextBreakdown[tgtEntryIdx],
              topics: normalizeTopicNames([
                ...nextBreakdown[tgtEntryIdx].topics,
                ...movedLabels,
              ]),
            };
          }
          return { ...sess, disciplineBreakdown: nextBreakdown };
        })
      );

      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({
        discipline: updatedSrc,
        targetDiscipline: updatedTgt,
        ...buildUserBundle(store, userId),
      });
    }

    if (action === 'deleteDiscipline') {
      const disciplineId = String(body.disciplineId ?? '');
      store.disciplinesByUser[userId] = currentDisciplines.filter((d) => d.id !== disciplineId);
      // Remove referências da disciplina nos planos, preservando o histórico de atividades
      store.plansByUser[userId] = currentPlans.map((plan) => {
        const nextDisciplineIds = plan.disciplineIds.filter((id) => id !== disciplineId);
        const nextCycleItems = plan.cycle.items
          .filter((item) => item.disciplineId !== disciplineId)
          .map((item, idx) => ({ ...item, order: idx }));
        const nextIndex =
          nextCycleItems.length > 0
            ? Math.min(plan.cycle.currentIndex, nextCycleItems.length - 1)
            : 0;
        const nextSchedule = plan.schedule.filter((s) => s.disciplineId !== disciplineId);
        return {
          ...plan,
          disciplineIds: nextDisciplineIds,
          cycle: {
            ...plan.cycle,
            items: nextCycleItems,
            currentIndex: nextIndex,
          },
          schedule: nextSchedule,
          updatedAt: nowIso,
        };
      });
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    if (action === 'createStudyPlan') {
      const payload = (body.plan ?? {}) as Partial<StudyPlan>;
      const name = String(payload.name ?? '').trim().replace(/\s+/g, ' ');
      if (!name) {
        return NextResponse.json({ error: 'Informe o nome do plano de estudos.' }, { status: 400 });
      }
      const plan = sanitizeStudyPlan({
        ...payload,
        id: makeId('plan'),
        name,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      store.plansByUser[userId] = [plan, ...currentPlans];
      store.activePlanIdByUser[userId] = plan.id;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ plan, ...buildUserBundle(store, userId) });
    }

    if (action === 'updateStudyPlan') {
      const planId = String(body.planId ?? '');
      const patch = (body.patch ?? {}) as Partial<StudyPlan>;
      const idx = currentPlans.findIndex((p) => p.id === planId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Plano de estudos não encontrado.' }, { status: 404 });
      }
      const prev = currentPlans[idx];
      const updated = sanitizeStudyPlan({
        ...prev,
        ...patch,
        id: prev.id,
        createdAt: prev.createdAt,
        updatedAt: nowIso,
      });
      currentPlans[idx] = updated;
      store.plansByUser[userId] = currentPlans;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ plan: updated, ...buildUserBundle(store, userId) });
    }

    if (action === 'deleteStudyPlan') {
      const planId = String(body.planId ?? '');
      const remaining = currentPlans.filter((p) => p.id !== planId);
      store.plansByUser[userId] = remaining;
      if (store.activePlanIdByUser[userId] === planId) {
        store.activePlanIdByUser[userId] = remaining[0]?.id ?? null;
      }
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    if (action === 'setActiveStudyPlan') {
      const planId = body.planId ? String(body.planId) : null;
      const exists = planId ? currentPlans.some((p) => p.id === planId) : true;
      if (!exists) {
        return NextResponse.json({ error: 'Plano não encontrado.' }, { status: 404 });
      }
      store.activePlanIdByUser[userId] = planId;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    if (action === 'advancePlanCycle') {
      const planId = String(body.planId ?? '');
      const idx = currentPlans.findIndex((p) => p.id === planId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Plano não encontrado.' }, { status: 404 });
      }
      const prev = currentPlans[idx];
      const nextCycle = advancePlanCycleState(prev.cycle);
      const updated: StudyPlan = {
        ...prev,
        cycle: nextCycle,
        updatedAt: nowIso,
      };
      currentPlans[idx] = updated;
      store.plansByUser[userId] = currentPlans;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ plan: updated, ...buildUserBundle(store, userId) });
    }

    if (action === 'startNextPlanRound') {
      const planId = String(body.planId ?? '');
      const idx = currentPlans.findIndex((p) => p.id === planId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Plano não encontrado.' }, { status: 404 });
      }
      const prev = currentPlans[idx];
      const updated: StudyPlan = {
        ...prev,
        cycle: {
          ...prev.cycle,
          currentIndex: 0,
          currentRound: Math.max(1, prev.cycle.currentRound || 1) + 1,
          isRoundCompleted: false,
        },
        updatedAt: nowIso,
      };
      currentPlans[idx] = updated;
      store.plansByUser[userId] = currentPlans;
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ plan: updated, ...buildUserBundle(store, userId) });
    }

    const syncWeakPointsToDiscipline = (discId: string, activityWeakPoints?: string[]) => {
      if (!discId || !activityWeakPoints || activityWeakPoints.length === 0) return;
      const dIdx = currentDisciplines.findIndex((d) => d.id === discId);
      if (dIdx < 0) return;
      const prevDisc = currentDisciplines[dIdx];
      const merged = normalizeTopicNames([
        ...(prevDisc.weakPoints ?? []),
        ...activityWeakPoints,
      ]).slice(0, 80);
      if (merged.length !== (prevDisc.weakPoints ?? []).length) {
        currentDisciplines[dIdx] = {
          ...prevDisc,
          weakPoints: merged,
          updatedAt: nowIso,
        };
        if (!store.disciplinesByUser) {
          store.disciplinesByUser = {};
        }
        store.disciplinesByUser[userId] = currentDisciplines;
      }
    };

    if (action === 'createActivityRecord') {
      const payload = (body.activity ?? {}) as Partial<StudyActivityRecord>;
      const plannedDate = sanitizeDateKey(payload.plannedDate);
      const parsedActual = sanitizeDateKey(payload.actualDate);
      const activity = sanitizeActivityRecord({
        ...payload,
        id: makeId('act'),
        plannedDate,
        actualDate: parsedActual || (plannedDate ? null : clientTodayKey),
        createdAt: nowIso,
      });
      store.activitiesByUser[userId] = sortActivities([activity, ...currentActivities]);
      syncWeakPointsToDiscipline(activity.disciplineId, activity.weakPoints);
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ activity, ...buildUserBundle(store, userId) });
    }

    if (action === 'updateActivityRecord') {
      const activityId = String(body.activityId ?? '');
      const patch = (body.patch ?? {}) as Partial<StudyActivityRecord>;
      const idx = currentActivities.findIndex((a) => a.id === activityId);
      if (idx < 0) {
        return NextResponse.json({ error: 'Registro não encontrado.' }, { status: 404 });
      }
      const prev = currentActivities[idx];
      const updated = sanitizeActivityRecord({
        ...prev,
        ...patch,
        id: prev.id,
        createdAt: prev.createdAt,
      });
      currentActivities[idx] = updated;
      store.activitiesByUser[userId] = sortActivities(currentActivities);
      syncWeakPointsToDiscipline(updated.disciplineId, updated.weakPoints);
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ activity: updated, ...buildUserBundle(store, userId) });
    }

    if (action === 'deleteActivityRecord') {
      const activityId = String(body.activityId ?? '');
      store.activitiesByUser[userId] = sortActivities(
        currentActivities.filter((a) => a.id !== activityId)
      );
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    if (action === 'logQuestionAttempt') {
      const payload = (body.questionLog ?? {}) as Partial<StudyQuestionLogItem>;
      const questionLog = sanitizeQuestionLogItem({
        ...payload,
        id: typeof payload.id === 'string' && payload.id.trim() ? payload.id.trim() : makeId('qlog'),
        dateKey: sanitizeDateKey(payload.dateKey) || clientTodayKey,
        createdAt: nowIso,
      });
      store.questionLogsByUser[userId] = sortQuestionLogs([questionLog, ...currentQuestionLogs]);
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ questionLog, ...buildUserBundle(store, userId) });
    }

    if (action === 'deleteQuestionLogAttempt') {
      const logId = String(body.logId ?? '');
      store.questionLogsByUser[userId] = sortQuestionLogs(
        currentQuestionLogs.filter((q) => q.id !== logId)
      );
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    if (action === 'linkQuestionLogsToActivity') {
      const logIds = Array.isArray(body.logIds)
        ? new Set(body.logIds.map((id) => String(id)))
        : new Set<string>();
      const activityId = typeof body.activityId === 'string' && body.activityId.trim()
        ? body.activityId.trim()
        : null;
      if (logIds.size > 0 && activityId) {
        store.questionLogsByUser[userId] = sortQuestionLogs(
          currentQuestionLogs.map((q) =>
            logIds.has(q.id) ? { ...q, activityId } : q
          )
        );
        await writeStore(store, userId, undefined, authToken);
      }
      return NextResponse.json(buildUserBundle(store, userId));
    }

    if (action === 'clearActiveQuestionLogs') {
      const timerSessionId =
        typeof body.timerSessionId === 'string' && body.timerSessionId.trim()
          ? body.timerSessionId.trim()
          : null;
      if (timerSessionId) {
        store.questionLogsByUser[userId] = sortQuestionLogs(
          currentQuestionLogs.filter((q) => q.timerSessionId !== timerSessionId)
        );
      } else {
        const logIds = Array.isArray(body.logIds)
          ? new Set(body.logIds.map((id) => String(id)))
          : null;
        store.questionLogsByUser[userId] = sortQuestionLogs(
          currentQuestionLogs.filter((q) => {
            if (logIds && logIds.size > 0) return !logIds.has(q.id);
            return Boolean(q.timerSessionId || q.activityId || q.sessionId);
          })
        );
      }
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    if (action === 'saveQuestionSession') {
      const payload = (body.session ?? {}) as Partial<StudyQuestionSessionRecord>;
      const logIds = Array.isArray(body.logIds)
        ? body.logIds.map((id) => String(id)).filter(Boolean)
        : [];
      const logIdSet = new Set(logIds);
      const alsoCreateActivities = Boolean(body.alsoCreateActivities);
      const blockType = sanitizeBlockType(body.blockType ?? 'questoes');
      const targetPlanId =
        typeof body.planId === 'string' && body.planId.trim() ? body.planId.trim() : null;

      const sessionId =
        typeof payload.id === 'string' && payload.id.trim()
          ? payload.id.trim()
          : makeId('qsess');

      const rawSession = sanitizeQuestionSessionRecord({
        ...payload,
        id: sessionId,
        dateKey: sanitizeDateKey(payload.dateKey) || clientTodayKey,
        createdAt: nowIso,
      });

      const createdActivityIds: string[] = [];
      const activityByDiscId = new Map<string, string>();
      const nextActivities = [...currentActivities];

      if (alsoCreateActivities && rawSession.disciplineBreakdown.length > 0) {
        const totalQ = Math.max(1, rawSession.totalQuestions);
        for (const item of rawSession.disciplineBreakdown) {
          const shareSeconds = Math.max(
            60,
            Math.round(
              (Math.max(60, rawSession.durationSeconds) * Math.max(1, item.total)) / totalQ
            )
          );
          const topicList = item.topics.length > 0 ? item.topics : [];
          const act = sanitizeActivityRecord({
            id: makeId('act'),
            planId: targetPlanId,
            disciplineId: item.disciplineId,
            disciplineName: item.disciplineName,
            subject:
              topicList.length > 0
                ? topicList.join(' · ')
                : rawSession.title || 'Prática de questões',
            ...(topicList.length > 0
              ? {
                  topics: topicList.map((name) => ({
                    name,
                    durationSeconds: Math.max(1, Math.round(shareSeconds / topicList.length)),
                  })),
                }
              : {}),
            blockType,
            durationSeconds: shareSeconds,
            pausedSeconds: 0,
            mood: 'disciplinado',
            plannedDate: null,
            actualDate: rawSession.dateKey,
            startedAt: rawSession.startedAt,
            endedAt: rawSession.endedAt,
            notes: rawSession.notes,
            questionsDone: item.total,
            questionsCorrect: item.correct,
            createdAt: nowIso,
          });
          nextActivities.unshift(act);
          createdActivityIds.push(act.id);
          activityByDiscId.set(item.disciplineId || item.disciplineName.toLowerCase(), act.id);
        }
        store.activitiesByUser[userId] = sortActivities(nextActivities);
      }

      const finalSession: StudyQuestionSessionRecord = {
        ...rawSession,
        ...(createdActivityIds.length > 0
          ? { activityIds: createdActivityIds }
          : rawSession.activityIds
          ? { activityIds: rawSession.activityIds }
          : {}),
      };

      store.questionSessionsByUser[userId] = sortQuestionSessions([
        finalSession,
        ...currentQuestionSessions.filter((s) => s.id !== finalSession.id),
      ]);

      if (logIdSet.size > 0) {
        store.questionLogsByUser[userId] = sortQuestionLogs(
          currentQuestionLogs.map((q) => {
            if (!logIdSet.has(q.id)) return q;
            const linkedActId =
              activityByDiscId.get(q.disciplineId) ??
              activityByDiscId.get(q.disciplineName.toLowerCase()) ??
              q.activityId ??
              null;
            return {
              ...q,
              sessionId: finalSession.id,
              activityId: linkedActId,
            };
          })
        );
      }

      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json({ questionSession: finalSession, ...buildUserBundle(store, userId) });
    }

    if (action === 'deleteQuestionSession') {
      const sessionId = String(body.sessionId ?? '');
      const deleteLogs = Boolean(body.deleteLogs);
      store.questionSessionsByUser[userId] = sortQuestionSessions(
        currentQuestionSessions.filter((s) => s.id !== sessionId)
      );
      if (deleteLogs) {
        store.questionLogsByUser[userId] = sortQuestionLogs(
          currentQuestionLogs.filter((q) => q.sessionId !== sessionId)
        );
      } else {
        store.questionLogsByUser[userId] = sortQuestionLogs(
          currentQuestionLogs.map((q) =>
            q.sessionId === sessionId ? { ...q, sessionId: null } : q
          )
        );
      }
      await writeStore(store, userId, undefined, authToken);
      return NextResponse.json(buildUserBundle(store, userId));
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err) {
    if (rollbackContext) {
      restoreUserStore(rollbackContext.store, rollbackContext.userId, rollbackContext.snapshot);
    }
    if (err instanceof StudyPlannerPersistenceError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    console.error(
      '[study-planner] Erro no POST:',
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json(
      { error: 'Não foi possível salvar os dados agora. Tente novamente.' },
      { status: 400 }
    );
  }
}
