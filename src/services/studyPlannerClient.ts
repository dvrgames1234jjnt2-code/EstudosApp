import { formatLocalDateKey } from '@/lib/homeDashboardData';
import { getClientAuthHeaders } from '@/lib/clientAuth';
import {
  DEFAULT_STUDY_CYCLE_CONFIG,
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
  type StudyQuestionLogItem,
  type StudyQuestionSessionRecord,
  type StudyTimeSession,
} from '@/types/studyPlanner';

const CACHE_PREFIX = 'study_planner_entries_v1_';
const CYCLE_PREFIX = 'study_planner_cycle_v1_';
const TIMER_PREFIX = 'study_planner_active_timer_v1_';
const TIMER_UPDATED_AT_PREFIX = 'study_planner_active_timer_updated_at_v1_';
const PENDING_PREFIX = 'study_planner_pending_session_v1_';
const DISCIPLINES_PREFIX = 'study_planner_disciplines_v1_';
const PLANS_PREFIX = 'study_planner_plans_v1_';
const ACTIVE_PLAN_PREFIX = 'study_planner_active_plan_v1_';
const ACTIVITIES_PREFIX = 'study_planner_activities_v1_';
const QUESTION_LOGS_PREFIX = 'study_planner_qlogs_v1_';
const QUESTION_SESSIONS_PREFIX = 'study_planner_qsessions_v1_';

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

export function readTimerUpdatedAtCache(userId?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`${TIMER_UPDATED_AT_PREFIX}${safeUserKey(userId)}`) || null;
  } catch {
    return null;
  }
}

export function saveTimerUpdatedAtCache(
  userId: string | null | undefined,
  updatedAt: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${TIMER_UPDATED_AT_PREFIX}${safeUserKey(userId)}`;
    if (!updatedAt) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, updatedAt);
    }
  } catch {
    // ignore
  }
}

export interface LegacyMigrationSummary {
  addedDisciplines: number;
  addedTopics: number;
  addedSubtopics: number;
  addedPlans: number;
  addedActivities: number;
  addedQuestionLogs: number;
  addedQuestionSessions: number;
  addedEntries: number;
  addedWeakPoints?: number;
  cycleConfigRestored?: boolean;
  activePlanRestored?: boolean;
  hasChanges?: boolean;
  totalAdded: number;
}

export function hasLegacyMigrationChanges(
  summary: LegacyMigrationSummary | null | undefined
): boolean {
  if (!summary) return false;
  return Boolean(
    summary.hasChanges ||
      summary.totalAdded > 0 ||
      (summary.addedWeakPoints ?? 0) > 0 ||
      summary.cycleConfigRestored ||
      summary.activePlanRestored
  );
}

export interface StudyPlannerBundle {
  entries: StudyPlanEntry[];
  cycleConfig: StudyCycleConfig;
  disciplines?: StudyDiscipline[];
  plans?: StudyPlan[];
  activePlanId?: string | null;
  activities?: StudyActivityRecord[];
  questionLogs?: StudyQuestionLogItem[];
  questionSessions?: StudyQuestionSessionRecord[];
  activeTimer?: ActiveTimerState | null;
  activeTimerUpdatedAt?: string | null;
  pendingCompletion?: CompletedPendingSession | null;
  timerSyncError?: string;
  legacyBackupSummary?: LegacyMigrationSummary;
  migratedFromLegacy?: LegacyMigrationSummary;
  legacyBackupError?: string;
  discipline?: StudyDiscipline;
  plan?: StudyPlan;
  activity?: StudyActivityRecord;
  questionLog?: StudyQuestionLogItem;
  questionSession?: StudyQuestionSessionRecord;
  loadError?: string;
}

export interface TimerStateSyncResponse {
  activeTimer: ActiveTimerState | null;
  activeTimerUpdatedAt: string | null;
  pendingCompletion: CompletedPendingSession | null;
  timerColumnsMissing?: boolean;
  timerSyncError?: string;
  error?: string;
}

export function readDisciplinesCache(userId?: string | null): StudyDiscipline[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${DISCIPLINES_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyDiscipline[]) : [];
  } catch {
    return [];
  }
}

export function saveDisciplinesCache(
  userId: string | null | undefined,
  disciplines: StudyDiscipline[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${DISCIPLINES_PREFIX}${safeUserKey(userId)}`,
      JSON.stringify(disciplines)
    );
  } catch {
    // ignore
  }
}

export function readPlansCache(userId?: string | null): StudyPlan[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${PLANS_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyPlan[]) : [];
  } catch {
    return [];
  }
}

export function savePlansCache(
  userId: string | null | undefined,
  plans: StudyPlan[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${PLANS_PREFIX}${safeUserKey(userId)}`,
      JSON.stringify(plans)
    );
  } catch {
    // ignore
  }
}

export function readActivePlanIdCache(userId?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`${ACTIVE_PLAN_PREFIX}${safeUserKey(userId)}`) || null;
  } catch {
    return null;
  }
}

export function saveActivePlanIdCache(
  userId: string | null | undefined,
  activePlanId: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${ACTIVE_PLAN_PREFIX}${safeUserKey(userId)}`;
    if (!activePlanId) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, activePlanId);
    }
  } catch {
    // ignore
  }
}

export function readActivitiesCache(userId?: string | null): StudyActivityRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${ACTIVITIES_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyActivityRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveActivitiesCache(
  userId: string | null | undefined,
  activities: StudyActivityRecord[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${ACTIVITIES_PREFIX}${safeUserKey(userId)}`,
      JSON.stringify(activities)
    );
  } catch {
    // ignore
  }
}

export function readQuestionLogsCache(userId?: string | null): StudyQuestionLogItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${QUESTION_LOGS_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyQuestionLogItem[]) : [];
  } catch {
    return [];
  }
}

export function saveQuestionLogsCache(
  userId: string | null | undefined,
  questionLogs: StudyQuestionLogItem[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${QUESTION_LOGS_PREFIX}${safeUserKey(userId)}`,
      JSON.stringify(questionLogs.slice(0, 2000))
    );
  } catch {
    // ignore
  }
}

export function readQuestionSessionsCache(
  userId?: string | null
): StudyQuestionSessionRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${QUESTION_SESSIONS_PREFIX}${safeUserKey(userId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyQuestionSessionRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveQuestionSessionsCache(
  userId: string | null | undefined,
  questionSessions: StudyQuestionSessionRecord[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${QUESTION_SESSIONS_PREFIX}${safeUserKey(userId)}`,
      JSON.stringify(questionSessions.slice(0, 500))
    );
  } catch {
    // ignore
  }
}

function persistBundleCaches(uid: string, data: Partial<StudyPlannerBundle>) {
  if (Array.isArray(data.entries)) saveStudyPlannerCache(uid, data.entries);
  if (data.cycleConfig) saveStudyCycleCache(uid, data.cycleConfig);
  if (Array.isArray(data.disciplines)) saveDisciplinesCache(uid, data.disciplines);
  if (Array.isArray(data.plans)) savePlansCache(uid, data.plans);
  if (data.activePlanId !== undefined) saveActivePlanIdCache(uid, data.activePlanId ?? null);
  if (Array.isArray(data.activities)) saveActivitiesCache(uid, data.activities);
  if (Array.isArray(data.questionLogs)) saveQuestionLogsCache(uid, data.questionLogs);
  if (Array.isArray(data.questionSessions)) saveQuestionSessionsCache(uid, data.questionSessions);
}

export async function fetchStudyPlannerBundle(
  userId?: string | null
): Promise<StudyPlannerBundle> {
  const uid = safeUserKey(userId);
  const localEntries = readStudyPlannerCache(uid);
  const localCycle = readStudyCycleCache(uid);
  const localDisciplines = readDisciplinesCache(uid);
  const localPlans = readPlansCache(uid);
  const localActivePlanId = readActivePlanIdCache(uid);
  const localActivities = readActivitiesCache(uid);
  const localQuestionLogs = readQuestionLogsCache(uid);
  const localQuestionSessions = readQuestionSessionsCache(uid);
  try {
    const headers = await getClientAuthHeaders();
    const res = await fetch(`/api/study-planner?userId=${encodeURIComponent(uid)}`, {
      cache: 'no-store',
      headers,
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const loadError =
        (errBody as { error?: string }).error ||
        `Erro ${res.status} ao carregar dados do planejamento no Supabase.`;
      return {
        entries: localEntries,
        cycleConfig: localCycle,
        disciplines: localDisciplines,
        plans: localPlans,
        activePlanId: localActivePlanId,
        activities: localActivities,
        questionLogs: localQuestionLogs,
        questionSessions: localQuestionSessions,
        loadError,
      };
    }
    const data = (await res.json()) as Partial<StudyPlannerBundle>;
    const serverEntries = Array.isArray(data.entries) ? data.entries : [];
    const serverCycle = data.cycleConfig ?? DEFAULT_STUDY_CYCLE_CONFIG;
    const serverDisciplines = Array.isArray(data.disciplines) ? data.disciplines : [];
    const serverPlans = Array.isArray(data.plans) ? data.plans : [];
    const serverActivePlanId = data.activePlanId ?? null;
    const serverActivities = Array.isArray(data.activities) ? data.activities : [];
    const serverQuestionLogs = Array.isArray(data.questionLogs) ? data.questionLogs : [];
    const serverQuestionSessions = Array.isArray(data.questionSessions)
      ? data.questionSessions
      : [];

    const serverEmpty =
      serverEntries.length === 0 &&
      serverCycle.items.length === 0 &&
      serverCycle.weeklySlots.length === 0 &&
      serverDisciplines.length === 0 &&
      serverPlans.length === 0 &&
      serverActivities.length === 0 &&
      serverQuestionLogs.length === 0 &&
      serverQuestionSessions.length === 0;
    const localHasData =
      localEntries.length > 0 ||
      localCycle.items.length > 0 ||
      localCycle.weeklySlots.length > 0 ||
      localDisciplines.length > 0 ||
      localPlans.length > 0 ||
      localActivities.length > 0 ||
      localQuestionLogs.length > 0 ||
      localQuestionSessions.length > 0;

    const serverHasLegacySummary = hasLegacyMigrationChanges(data.legacyBackupSummary);
    const serverHasLegacyBlock =
      serverHasLegacySummary ||
      Boolean(data.legacyBackupError) ||
      Boolean(data.migratedFromLegacy);

    if (serverEmpty && localHasData && !serverHasLegacyBlock) {
      return await apiSyncStudyPlannerBundle(uid, localEntries, localCycle, {
        disciplines: localDisciplines,
        plans: localPlans,
        activePlanId: localActivePlanId,
        activities: localActivities,
        questionLogs: localQuestionLogs,
        questionSessions: localQuestionSessions,
      });
    }

    const serverTimerSyncError =
      typeof data.timerSyncError === 'string' && data.timerSyncError
        ? data.timerSyncError
        : undefined;
    const hasServerTimerFields =
      !serverTimerSyncError &&
      (data.activeTimer !== undefined ||
        data.activeTimerUpdatedAt !== undefined ||
        data.pendingCompletion !== undefined);
    const serverActiveTimer = hasServerTimerFields ? data.activeTimer ?? null : undefined;
    const serverActiveTimerUpdatedAt = hasServerTimerFields
      ? data.activeTimerUpdatedAt ?? null
      : undefined;
    const serverPendingCompletion = hasServerTimerFields
      ? data.pendingCompletion ?? null
      : undefined;

    if (hasServerTimerFields) {
      saveActiveTimerState(uid, serverActiveTimer ?? null);
      saveTimerUpdatedAtCache(uid, serverActiveTimerUpdatedAt ?? null);
      savePendingCompletedSession(uid, serverPendingCompletion ?? null);
    }

    const bundle: StudyPlannerBundle = {
      entries: serverEntries,
      cycleConfig: serverCycle,
      disciplines: serverDisciplines,
      plans: serverPlans,
      activePlanId: serverActivePlanId,
      activities: serverActivities,
      questionLogs: serverQuestionLogs,
      questionSessions: serverQuestionSessions,
      ...(hasServerTimerFields
        ? {
            activeTimer: serverActiveTimer ?? null,
            activeTimerUpdatedAt: serverActiveTimerUpdatedAt ?? null,
            pendingCompletion: serverPendingCompletion ?? null,
          }
        : {}),
      ...(serverTimerSyncError ? { timerSyncError: serverTimerSyncError } : {}),
      ...(data.legacyBackupSummary ? { legacyBackupSummary: data.legacyBackupSummary } : {}),
      ...(data.migratedFromLegacy ? { migratedFromLegacy: data.migratedFromLegacy } : {}),
      ...(data.legacyBackupError ? { legacyBackupError: data.legacyBackupError } : {}),
    };
    persistBundleCaches(uid, bundle);
    return bundle;
  } catch (err) {
    return {
      entries: localEntries,
      cycleConfig: localCycle,
      disciplines: localDisciplines,
      plans: localPlans,
      activePlanId: localActivePlanId,
      activities: localActivities,
      questionLogs: localQuestionLogs,
      questionSessions: localQuestionSessions,
      loadError:
        err instanceof Error
          ? `Falha de conexão ao carregar dados de estudo: ${err.message}`
          : 'Falha de conexão ao carregar dados de estudo.',
    };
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
  const headers = await getClientAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/study-planner', {
    method: 'POST',
    headers,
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
    discipline?: StudyDiscipline;
    plan?: StudyPlan;
    activity?: StudyActivityRecord;
    questionLog?: StudyQuestionLogItem;
    questionSession?: StudyQuestionSessionRecord;
  };
  const entries = Array.isArray(data.entries) ? data.entries : readStudyPlannerCache(uid);
  const cycleConfig = data.cycleConfig ?? readStudyCycleCache(uid);
  const disciplines = Array.isArray(data.disciplines)
    ? data.disciplines
    : readDisciplinesCache(uid);
  const plans = Array.isArray(data.plans) ? data.plans : readPlansCache(uid);
  const activePlanId =
    data.activePlanId !== undefined ? data.activePlanId : readActivePlanIdCache(uid);
  const activities = Array.isArray(data.activities)
    ? data.activities
    : readActivitiesCache(uid);
  const questionLogs = Array.isArray(data.questionLogs)
    ? data.questionLogs
    : readQuestionLogsCache(uid);
  const questionSessions = Array.isArray(data.questionSessions)
    ? data.questionSessions
    : readQuestionSessionsCache(uid);

  const bundle: StudyPlannerBundle = {
    entries,
    cycleConfig,
    disciplines,
    plans,
    activePlanId,
    activities,
    questionLogs,
    questionSessions,
    ...(data.legacyBackupSummary ? { legacyBackupSummary: data.legacyBackupSummary } : {}),
    ...(data.migratedFromLegacy ? { migratedFromLegacy: data.migratedFromLegacy } : {}),
    ...(data.legacyBackupError ? { legacyBackupError: data.legacyBackupError } : {}),
    discipline: data.discipline,
    plan: data.plan,
    activity: data.activity,
    questionLog: data.questionLog,
    questionSession: data.questionSession,
  };
  persistBundleCaches(uid, bundle);
  return bundle;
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
  cycleConfig: StudyCycleConfig,
  extra?: {
    disciplines?: StudyDiscipline[];
    plans?: StudyPlan[];
    activePlanId?: string | null;
    activities?: StudyActivityRecord[];
    questionLogs?: StudyQuestionLogItem[];
    questionSessions?: StudyQuestionSessionRecord[];
  }
): Promise<StudyPlannerBundle> {
  try {
    return await postPlannerAction(userId, {
      action: 'syncEntries',
      entries,
      cycleConfig,
      ...(extra ?? {}),
    });
  } catch (err) {
    return {
      entries,
      cycleConfig,
      disciplines: extra?.disciplines,
      plans: extra?.plans,
      activePlanId: extra?.activePlanId,
      activities: extra?.activities,
      questionLogs: extra?.questionLogs,
      questionSessions: extra?.questionSessions,
      loadError:
        err instanceof Error
          ? `Não foi possível sincronizar os dados locais com o Supabase: ${err.message}`
          : 'Não foi possível sincronizar os dados locais com o Supabase.',
    };
  }
}

// ============================================================================
// API DA ARQUITETURA SEPARADA: DISCIPLINAS, PLANOS, CICLO E HISTÓRICO
// ============================================================================

export async function apiCreateDiscipline(
  userId: string | null | undefined,
  discipline: {
    name: string;
    color?: string;
    code?: string;
    coverStyle?: StudyDiscipline['coverStyle'];
    coverImageUrl?: string;
    hideCoverTitle?: boolean;
    subjects?: string[];
    planId?: string | null;
  }
): Promise<StudyPlannerBundle> {
  const { planId, ...discPayload } = discipline;
  return postPlannerAction(userId, { action: 'createDiscipline', discipline: discPayload, planId });
}

export async function apiUpdateDiscipline(
  userId: string | null | undefined,
  disciplineId: string,
  patch: Partial<StudyDiscipline>
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'updateDiscipline', disciplineId, patch });
}

export async function apiRenameDisciplineTopic(
  userId: string | null | undefined,
  opts: {
    disciplineId: string;
    oldName: string;
    newName: string;
    parentTopicName?: string;
  }
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'renameDisciplineTopic',
    disciplineId: opts.disciplineId,
    oldName: opts.oldName,
    newName: opts.newName,
    ...(opts.parentTopicName ? { parentTopicName: opts.parentTopicName } : {}),
  });
}

export async function apiDeleteDisciplineTopic(
  userId: string | null | undefined,
  opts: {
    disciplineId: string;
    name: string;
    parentTopicName?: string;
  }
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'deleteDisciplineTopic',
    disciplineId: opts.disciplineId,
    name: opts.name,
    ...(opts.parentTopicName ? { parentTopicName: opts.parentTopicName } : {}),
  });
}

export async function apiMoveDisciplineTopic(
  userId: string | null | undefined,
  opts: {
    sourceDisciplineId: string;
    targetDisciplineId: string;
    name: string;
    parentTopicName?: string;
  }
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'moveDisciplineTopic',
    sourceDisciplineId: opts.sourceDisciplineId,
    targetDisciplineId: opts.targetDisciplineId,
    name: opts.name,
    ...(opts.parentTopicName ? { parentTopicName: opts.parentTopicName } : {}),
  });
}

export async function apiDeleteDiscipline(
  userId: string | null | undefined,
  disciplineId: string
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'deleteDiscipline', disciplineId });
}

export async function apiCreateStudyPlan(
  userId: string | null | undefined,
  plan: Partial<StudyPlan>
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'createStudyPlan', plan });
}

export async function apiUpdateStudyPlan(
  userId: string | null | undefined,
  planId: string,
  patch: Partial<StudyPlan>
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'updateStudyPlan', planId, patch });
}

export async function apiDeleteStudyPlan(
  userId: string | null | undefined,
  planId: string
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'deleteStudyPlan', planId });
}

export async function apiSetActiveStudyPlan(
  userId: string | null | undefined,
  planId: string | null
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'setActiveStudyPlan', planId });
}

export async function apiAdvancePlanCycle(
  userId: string | null | undefined,
  planId: string
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'advancePlanCycle', planId });
}

export async function apiStartNextPlanRound(
  userId: string | null | undefined,
  planId: string
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'startNextPlanRound', planId });
}

export async function apiCreateActivityRecord(
  userId: string | null | undefined,
  activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>,
  options?: { markTopicCompleted?: boolean }
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'createActivityRecord',
    activity,
    markTopicCompleted: Boolean(options?.markTopicCompleted),
  });
}

export async function apiUpdateActivityRecord(
  userId: string | null | undefined,
  activityId: string,
  patch: Partial<StudyActivityRecord>
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'updateActivityRecord', activityId, patch });
}

export async function apiDeleteActivityRecord(
  userId: string | null | undefined,
  activityId: string
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'deleteActivityRecord', activityId });
}

export async function apiLogQuestionAttempt(
  userId: string | null | undefined,
  questionLog: Omit<StudyQuestionLogItem, 'id' | 'createdAt'> & { id?: string }
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'logQuestionAttempt', questionLog });
}

export async function apiDeleteQuestionLogAttempt(
  userId: string | null | undefined,
  logId: string
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'deleteQuestionLogAttempt', logId });
}

export async function apiLinkQuestionLogsToActivity(
  userId: string | null | undefined,
  logIds: string[],
  activityId: string
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'linkQuestionLogsToActivity',
    logIds,
    activityId,
  });
}

export async function apiClearActiveQuestionLogs(
  userId: string | null | undefined,
  opts: { timerSessionId?: string | null; logIds?: string[] }
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'clearActiveQuestionLogs',
    timerSessionId: opts.timerSessionId ?? null,
    logIds: opts.logIds ?? [],
  });
}

export async function apiSaveQuestionSession(
  userId: string | null | undefined,
  opts: {
    session: Omit<StudyQuestionSessionRecord, 'id' | 'createdAt'> & { id?: string };
    logIds: string[];
    alsoCreateActivities?: boolean;
    blockType?: string;
    planId?: string | null;
  }
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'saveQuestionSession',
    session: opts.session,
    logIds: opts.logIds,
    alsoCreateActivities: Boolean(opts.alsoCreateActivities),
    blockType: opts.blockType ?? 'questoes',
    planId: opts.planId ?? null,
  });
}

export async function apiDeleteQuestionSession(
  userId: string | null | undefined,
  sessionId: string,
  deleteLogs = false
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, {
    action: 'deleteQuestionSession',
    sessionId,
    deleteLogs,
  });
}

export async function apiFetchTimerState(
  userId: string | null | undefined
): Promise<TimerStateSyncResponse> {
  const uid = safeUserKey(userId);
  const headers = await getClientAuthHeaders();
  const res = await fetch(
    `/api/study-planner?userId=${encodeURIComponent(uid)}&timerOnly=1`,
    { cache: 'no-store', headers }
  );
  const data = (await res.json().catch(() => ({}))) as Partial<TimerStateSyncResponse>;
  if (!res.ok) {
    throw new Error(
      data.timerSyncError ||
        data.error ||
        `Erro ${res.status} ao sincronizar cronômetro na conta.`
    );
  }
  const activeTimer = data.activeTimer ?? null;
  const activeTimerUpdatedAt = data.activeTimerUpdatedAt ?? null;
  const pendingCompletion = data.pendingCompletion ?? null;
  saveActiveTimerState(uid, activeTimer);
  saveTimerUpdatedAtCache(uid, activeTimerUpdatedAt);
  savePendingCompletedSession(uid, pendingCompletion);
  return {
    activeTimer,
    activeTimerUpdatedAt,
    pendingCompletion,
  };
}

export async function apiSaveTimerState(
  userId: string | null | undefined,
  payload: {
    activeTimer?: ActiveTimerState | null;
    pendingCompletion?: CompletedPendingSession | null;
    updatedAt?: string;
  }
): Promise<TimerStateSyncResponse> {
  const uid = safeUserKey(userId);
  const headers = await getClientAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/study-planner', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      userId: uid,
      action: 'saveTimerState',
      ...(Object.prototype.hasOwnProperty.call(payload, 'activeTimer')
        ? { activeTimer: payload.activeTimer ?? null }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(payload, 'pendingCompletion')
        ? { pendingCompletion: payload.pendingCompletion ?? null }
        : {}),
      ...(payload.updatedAt ? { updatedAt: payload.updatedAt } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<TimerStateSyncResponse>;
  if (!res.ok) {
    throw new Error(
      data.timerSyncError ||
        data.error ||
        `Erro ${res.status} ao salvar cronômetro na conta.`
    );
  }
  const activeTimer = data.activeTimer ?? null;
  const activeTimerUpdatedAt = data.activeTimerUpdatedAt ?? null;
  const pendingCompletion = data.pendingCompletion ?? null;
  saveActiveTimerState(uid, activeTimer);
  saveTimerUpdatedAtCache(uid, activeTimerUpdatedAt);
  savePendingCompletedSession(uid, pendingCompletion);
  return {
    activeTimer,
    activeTimerUpdatedAt,
    pendingCompletion,
  };
}

export async function apiMigrateLegacyStudyPlanner(
  userId?: string | null
): Promise<StudyPlannerBundle> {
  return postPlannerAction(userId, { action: 'migrateFromLegacyCache' });
}

