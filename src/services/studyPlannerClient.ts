import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  DEFAULT_STUDY_CYCLE_CONFIG,
  type ActiveTimerState,
  type CompletedPendingSession,
  type StudyCycleConfig,
  type StudyDifficultyType,
  type StudyMoodType,
  type StudyPlanEntry,
  type StudyPlanStatus,
  type StudyTimeSession,
} from '@/types/studyPlanner';

const CACHE_PREFIX = 'study_planner_entries_v1_';
const CYCLE_PREFIX = 'study_planner_cycle_v1_';
const TIMER_PREFIX = 'study_planner_active_timer_v1_';
const PENDING_PREFIX = 'study_planner_pending_session_v1_';

function safeUserKey(userId?: string | null): string {
  const trimmed = String(userId ?? '').trim();
  return trimmed || 'guest';
}

export function readStudyPlannerCache(userId?: string | null): StudyPlanEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyPlanEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveStudyPlannerCache(
  userId: string | null | undefined,
  entries: StudyPlanEntry[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${CACHE_PREFIX}${safeUserKey(userId)}`,
      JSON.stringify(entries)
    );
  } catch {
    // ignore quota errors
  }
}

export function readStudyCycleCache(userId?: string | null): StudyCycleConfig {
  if (typeof window === 'undefined') return DEFAULT_STUDY_CYCLE_CONFIG;
  try {
    const raw = window.localStorage.getItem(`${CYCLE_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return DEFAULT_STUDY_CYCLE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<StudyCycleConfig>;
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      currentCycleIndex: Number(parsed.currentCycleIndex) || 0,
      weeklySlots: Array.isArray(parsed.weeklySlots) ? parsed.weeklySlots : [],
      updatedAt: parsed.updatedAt || '',
    };
  } catch {
    return DEFAULT_STUDY_CYCLE_CONFIG;
  }
}

export function saveStudyCycleCache(
  userId: string | null | undefined,
  cycleConfig: StudyCycleConfig
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${CYCLE_PREFIX}${safeUserKey(userId)}`,
      JSON.stringify(cycleConfig)
    );
  } catch {
    // ignore
  }
}

export function readActiveTimerState(userId?: string | null): ActiveTimerState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${TIMER_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveTimerState;
    return parsed && parsed.sessionId && parsed.startedAt ? parsed : null;
  } catch {
    return null;
  }
}

export function saveActiveTimerState(
  userId: string | null | undefined,
  timer: ActiveTimerState | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${TIMER_PREFIX}${safeUserKey(userId)}`;
    if (!timer) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(timer));
    }
  } catch {
    // ignore
  }
}

export function readPendingCompletedSession(
  userId?: string | null
): CompletedPendingSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PENDING_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CompletedPendingSession;
    return parsed && parsed.session ? parsed : null;
  } catch {
    return null;
  }
}

export function savePendingCompletedSession(
  userId: string | null | undefined,
  pending: CompletedPendingSession | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${PENDING_PREFIX}${safeUserKey(userId)}`;
    if (!pending) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(pending));
    }
  } catch {
    // ignore
  }
}

export interface StudyPlannerBundle {
  entries: StudyPlanEntry[];
  cycleConfig: StudyCycleConfig;
}

export async function fetchStudyPlannerBundle(
  userId?: string | null
): Promise<StudyPlannerBundle> {
  const uid = safeUserKey(userId);
  const localEntries = readStudyPlannerCache(uid);
  const localCycle = readStudyCycleCache(uid);
  try {
    const res = await fetch(`/api/study-planner?userId=${encodeURIComponent(uid)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return { entries: localEntries, cycleConfig: localCycle };
    const data = (await res.json()) as Partial<StudyPlannerBundle>;
    const serverEntries = Array.isArray(data.entries) ? data.entries : [];
    const serverCycle = data.cycleConfig ?? DEFAULT_STUDY_CYCLE_CONFIG;

    const serverEmpty =
      serverEntries.length === 0 &&
      serverCycle.items.length === 0 &&
      serverCycle.weeklySlots.length === 0;
    const localHasData =
      localEntries.length > 0 ||
      localCycle.items.length > 0 ||
      localCycle.weeklySlots.length > 0;

    if (serverEmpty && localHasData) {
      return await apiSyncStudyPlannerBundle(uid, localEntries, localCycle);
    }

    saveStudyPlannerCache(uid, serverEntries);
    saveStudyCycleCache(uid, serverCycle);
    return { entries: serverEntries, cycleConfig: serverCycle };
  } catch {
    return { entries: localEntries, cycleConfig: localCycle };
  }
}

export async function fetchStudyEntries(userId?: string | null): Promise<StudyPlanEntry[]> {
  const bundle = await fetchStudyPlannerBundle(userId);
  return bundle.entries;
}

async function postPlannerAction(
  userId: string | null | undefined,
  payload: Record<string, unknown>
): Promise<StudyPlannerBundle> {
  const uid = safeUserKey(userId);
  const todayKey = formatLocalDateKey(new Date());
  const res = await fetch('/api/study-planner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      userId: uid,
      todayKey,
      ...payload,
    }),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error((errBody as { error?: string }).error || 'Erro ao salvar estudo.');
  }
  const data = (await res.json()) as Partial<StudyPlannerBundle> & {
    entry?: StudyPlanEntry;
  };
  const entries = Array.isArray(data.entries) ? data.entries : readStudyPlannerCache(uid);
  const cycleConfig = data.cycleConfig ?? readStudyCycleCache(uid);
  saveStudyPlannerCache(uid, entries);
  saveStudyCycleCache(uid, cycleConfig);
  return { entries, cycleConfig };
}

export interface CreateStudyEntryInput {
  title: string;
  discipline: string;
  objective: string;
  status: StudyPlanStatus;
  difficulty: StudyDifficultyType;
  mood: StudyMoodType;
  scheduledDate: string;
  actualDate?: string | null;
  nextReviewDate?: string | null;
  notes?: string;
  initialActiveSeconds?: number;
  initialPausedSeconds?: number;
  initialPauseCount?: number;
  initialSession?: StudyTimeSession;
}

export async function apiCreateStudyEntry(
  userId: string | null | undefined,
  entry: CreateStudyEntryInput
): Promise<StudyPlanEntry[]> {
  const bundle = await postPlannerAction(userId, { action: 'createEntry', entry });
  return bundle.entries;
}

export async function apiUpdateStudyEntry(
  userId: string | null | undefined,
  entryId: string,
  patch: Partial<StudyPlanEntry>
): Promise<StudyPlanEntry[]> {
  const bundle = await postPlannerAction(userId, { action: 'updateEntry', entryId, patch });
  return bundle.entries;
}

export async function apiChangeStudyStatus(
  userId: string | null | undefined,
  entryId: string,
  status: StudyPlanStatus
): Promise<StudyPlanEntry[]> {
  const bundle = await postPlannerAction(userId, { action: 'changeStatus', entryId, status });
  return bundle.entries;
}

export async function apiLogStudySession(
  userId: string | null | undefined,
  entryId: string,
  session: StudyTimeSession
): Promise<StudyPlanEntry[]> {
  const bundle = await postPlannerAction(userId, { action: 'logSession', entryId, session });
  return bundle.entries;
}

export async function apiDeleteStudyEntry(
  userId: string | null | undefined,
  entryId: string
): Promise<StudyPlanEntry[]> {
  const bundle = await postPlannerAction(userId, { action: 'deleteEntry', entryId });
  return bundle.entries;
}

export async function apiSaveStudyCycleConfig(
  userId: string | null | undefined,
  cycleConfig: StudyCycleConfig
): Promise<StudyCycleConfig> {
  const bundle = await postPlannerAction(userId, {
    action: 'saveCycleConfig',
    cycleConfig,
  });
  return bundle.cycleConfig;
}

export async function apiAdvanceCycleIndex(
  userId: string | null | undefined
): Promise<StudyCycleConfig> {
  const bundle = await postPlannerAction(userId, { action: 'advanceCycleIndex' });
  return bundle.cycleConfig;
}

export async function apiSyncStudyPlannerBundle(
  userId: string | null | undefined,
  entries: StudyPlanEntry[],
  cycleConfig: StudyCycleConfig
): Promise<StudyPlannerBundle> {
  try {
    return await postPlannerAction(userId, {
      action: 'syncEntries',
      entries,
      cycleConfig,
    });
  } catch {
    return { entries, cycleConfig };
  }
}
