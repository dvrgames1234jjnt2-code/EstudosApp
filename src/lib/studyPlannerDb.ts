import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_STUDY_CYCLE_CONFIG,
  normalizeTopicNames,
  type ActiveTimerState,
  type CompletedPendingSession,
  type StudyActivityRecord,
  type StudyActivityTopicAllocation,
  type StudyBlockType,
  type StudyBookCoverStyle,
  type StudyCycleConfig,
  type StudyCycleRepeatMode,
  type StudyDiscipline,
  type StudyFocusLevel,
  type StudyMoodType,
  type StudyPlan,
  type StudyPlanCycleState,
  type StudyPlanEntry,
  type StudyPlanOrganizationMode,
  type StudyPlanScheduleItem,
  type StudyPlanTrailState,
  type StudyQuestionLogItem,
  type StudyQuestionSessionDisciplineSummary,
  type StudyQuestionSessionRecord,
} from '@/types/studyPlanner';

export interface DedicatedPlannerBundle {
  entries: StudyPlanEntry[];
  cycleConfig: StudyCycleConfig;
  disciplines: StudyDiscipline[];
  plans: StudyPlan[];
  activePlanId: string | null;
  activities: StudyActivityRecord[];
  questionLogs: StudyQuestionLogItem[];
  questionSessions: StudyQuestionSessionRecord[];
  activeTimer?: ActiveTimerState | null;
  activeTimerUpdatedAt?: string | null;
  pendingCompletion?: CompletedPendingSession | null;
  timerColumnsMissing?: boolean;
  timerSyncError?: string;
}

export const TIMER_COLUMNS_MISSING_MESSAGE =
  'Para sincronizar o cronômetro entre dispositivos na sua conta, execute setup_study_planner_timer_sync.sql no SQL Editor do Supabase.';

export interface TopicRenameHint {
  disciplineId: string;
  oldName: string;
  newName: string;
  parentTopicName?: string;
}

export interface SaveBundleOptions {
  /** Exclui apenas os IDs explicitamente informados (evita apagar registros por snapshot desatualizado). */
  deleteIds?: {
    disciplines?: string[];
    plans?: string[];
    activities?: string[];
    questionLogs?: string[];
    questionSessions?: string[];
  };
  /** Remove tópicos/subtópicos órfãos somente dentro das disciplinas explicitamente editadas. */
  pruneTopicsForDisciplineIds?: string[];
}

type PostgrestErrorLike = {
  code?: string;
  message?: string;
  details?: string;
} | null;

const TABLE_CACHE_RETRY_MS = 5_000;
const globalForDb = globalThis as typeof globalThis & {
  __studyPlannerDedicatedTablesState?: {
    available: boolean;
    checkedAt: number;
  };
};

function isMissingTableError(error: PostgrestErrorLike): boolean {
  if (!error) return false;
  const code = String(error.code ?? '');
  if (code === '42P01' || code === 'PGRST205') return true;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function isMissingColumnError(error: PostgrestErrorLike): boolean {
  if (!error) return false;
  const code = String(error.code ?? '');
  if (code === '42703' || code === 'PGRST204') return true;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return (
    (msg.includes('column') && msg.includes('does not exist')) ||
    msg.includes('could not find the') && msg.includes('column')
  );
}

function makeShortId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function safeIsoTimestamp(value: string | null | undefined, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return fallback;
  return new Date(parsed).toISOString();
}

function formatPostgrestError(step: string, err: PostgrestErrorLike): string {
  const code = String(err?.code ?? '').trim();
  const rawMsg = String(err?.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 180);
  const codeTag = code ? ` [${code}]` : '';
  let hint = '';
  if (code === '42501') {
    hint = ' — verifique as permissões/RLS no Supabase (execute setup_study_planner_tables.sql).';
  } else if (code === '42P01' || code === 'PGRST205') {
    hint = ' — tabela ausente no Supabase (execute setup_study_planner_tables.sql).';
  } else if (code === '42703' || code === 'PGRST204') {
    hint = ' — coluna ausente no Supabase (atualize o schema com setup_study_planner_tables.sql).';
  } else if (code === '23505') {
    hint = ' — já existe um registro com o mesmo nome/identificador.';
  } else if (code === '23503') {
    hint = ' — vínculo inválido entre disciplina, tópico ou subtópico.';
  } else if (code === '22P02' || code === '22007') {
    hint = ' — formato de dado ou data inválido.';
  }
  return `Falha em ${step}${codeTag}${rawMsg ? `: ${rawMsg}` : ''}${hint}`;
}

async function fetchAllUserRows<T>(
  sb: SupabaseClient,
  table: string,
  selectCols: string,
  userId: string
): Promise<{ data: T[]; error: PostgrestErrorLike }> {
  const pageSize = 1000;
  const out: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await sb
      .from(table)
      .select(selectCols)
      .eq('user_id', userId)
      .range(from, from + pageSize - 1);
    if (error) {
      return { data: [], error };
    }
    const batch = Array.isArray(data) ? (data as T[]) : [];
    out.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return { data: out, error: null };
}

async function upsertInChunks(
  sb: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  onConflict: string
): Promise<PostgrestErrorLike> {
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await sb.from(table).upsert(chunk, { onConflict });
    if (error) return error;
  }
  return null;
}

async function deleteIdsInChunks(
  sb: SupabaseClient,
  table: string,
  userId: string,
  ids: string[]
): Promise<PostgrestErrorLike> {
  const chunkSize = 200;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const { error } = await sb.from(table).delete().eq('user_id', userId).in('id', chunk);
    if (error) return error;
  }
  return null;
}

export async function areDedicatedPlannerTablesAvailable(
  sb: SupabaseClient
): Promise<boolean> {
  const cached = globalForDb.__studyPlannerDedicatedTablesState;
  if (cached) {
    if (cached.available) return true;
    if (Date.now() - cached.checkedAt < TABLE_CACHE_RETRY_MS) return false;
  }

  const { error } = await sb.from('study_disciplines').select('id').limit(1);
  const available = !isMissingTableError(error);
  if (!error || isMissingTableError(error)) {
    globalForDb.__studyPlannerDedicatedTablesState = {
      available,
      checkedAt: Date.now(),
    };
  }
  return available;
}

interface RawDisciplineRow {
  id: string;
  name: string;
  code: string | null;
  color: string;
  cover_style: string;
  cover_image_url: string | null;
  hide_cover_title: boolean;
  archived: boolean;
  weak_points: string[] | null;
  created_at: string;
  updated_at: string;
}

interface RawTopicRow {
  id: string;
  discipline_id: string;
  name: string;
  name_lower: string;
  sort_order: number;
}

interface RawSubtopicRow {
  id: string;
  discipline_id: string;
  topic_id: string;
  name: string;
  name_lower: string;
  sort_order: number;
}

interface RawPlanRow {
  id: string;
  name: string;
  description: string | null;
  cover_image_url: string | null;
  organization_mode: string;
  is_active: boolean;
  discipline_ids: string[] | null;
  cycle: Partial<StudyPlanCycleState> | null;
  schedule: StudyPlanScheduleItem[] | null;
  trail: Partial<StudyPlanTrailState> | null;
  created_at: string;
  updated_at: string;
}

interface RawActivityRow {
  id: string;
  plan_id: string | null;
  discipline_id: string;
  discipline_name: string;
  subject: string;
  topics: StudyActivityTopicAllocation[] | null;
  block_type: string;
  duration_seconds: number;
  paused_seconds: number;
  mood: string;
  focus: number | null;
  objective: string | null;
  planned_date: string | null;
  actual_date: string | null;
  started_at: string;
  ended_at: string;
  notes: string | null;
  weak_points: string[] | null;
  cycle_round: number | null;
  questions_done: number | null;
  questions_correct: number | null;
  created_at: string;
}

interface RawQuestionLogRow {
  id: string;
  discipline_id: string;
  discipline_name: string;
  topic: string | null;
  is_correct: boolean;
  timer_session_id: string | null;
  activity_id: string | null;
  session_id: string | null;
  date_key: string;
  created_at: string;
}

interface RawQuestionSessionRow {
  id: string;
  title: string;
  date_key: string;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  total_questions: number;
  correct_count: number;
  wrong_count: number;
  discipline_breakdown: StudyQuestionSessionDisciplineSummary[] | null;
  notes: string | null;
  activity_ids: string[] | null;
  timer_session_id: string | null;
  created_at: string;
}

interface RawMetaRow {
  active_plan_id: string | null;
  entries: StudyPlanEntry[] | null;
  cycle_config: StudyCycleConfig | null;
  active_timer?: ActiveTimerState | null;
  active_timer_updated_at?: string | null;
  pending_completion?: CompletedPendingSession | null;
}

export async function loadUserBundleFromDedicatedTables(
  sb: SupabaseClient,
  userId: string
): Promise<
  | { status: 'missing_tables' }
  | { status: 'error'; error: string }
  | { status: 'empty' }
  | { status: 'ok'; bundle: DedicatedPlannerBundle }
> {
  const [discRes, topRes, subRes, planRes, actRes, qlogRes, qsessRes, initialMetaRes] =
    await Promise.all([
      fetchAllUserRows<RawDisciplineRow>(sb, 'study_disciplines', '*', userId),
      fetchAllUserRows<RawTopicRow>(sb, 'study_topics', '*', userId),
      fetchAllUserRows<RawSubtopicRow>(sb, 'study_subtopics', '*', userId),
      fetchAllUserRows<RawPlanRow>(sb, 'study_plans', '*', userId),
      fetchAllUserRows<RawActivityRow>(sb, 'study_activities', '*', userId),
      fetchAllUserRows<RawQuestionLogRow>(sb, 'study_question_logs', '*', userId),
      fetchAllUserRows<RawQuestionSessionRow>(sb, 'study_question_sessions', '*', userId),
      sb
        .from('study_planner_meta')
        .select(
          'active_plan_id, entries, cycle_config, active_timer, active_timer_updated_at, pending_completion'
        )
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

  let metaRes = initialMetaRes;
  let timerColumnsMissing = false;
  if (metaRes.error && isMissingColumnError(metaRes.error) && !isMissingTableError(metaRes.error)) {
    timerColumnsMissing = true;
    metaRes = (await sb
      .from('study_planner_meta')
      .select('active_plan_id, entries, cycle_config')
      .eq('user_id', userId)
      .maybeSingle()) as typeof initialMetaRes;
  }

  const errors = [
    discRes.error,
    topRes.error,
    subRes.error,
    planRes.error,
    actRes.error,
    qlogRes.error,
    qsessRes.error,
    metaRes.error,
  ];
  if (errors.some((e) => isMissingTableError(e))) {
    globalForDb.__studyPlannerDedicatedTablesState = {
      available: false,
      checkedAt: Date.now(),
    };
    return { status: 'missing_tables' };
  }
  if (errors.some((e) => Boolean(e))) {
    const firstErr = errors.find(Boolean);
    const formatted = formatPostgrestError('leitura das tabelas dedicadas', firstErr ?? null);
    console.error('[studyPlannerDb]', formatted);
    return { status: 'error', error: formatted };
  }

  globalForDb.__studyPlannerDedicatedTablesState = {
    available: true,
    checkedAt: Date.now(),
  };

  const meta = (metaRes.data as RawMetaRow | null) ?? null;
  const entries = Array.isArray(meta?.entries) ? meta.entries : [];
  const cycleConfig: StudyCycleConfig =
    meta?.cycle_config && typeof meta.cycle_config === 'object'
      ? {
          items: Array.isArray(meta.cycle_config.items) ? meta.cycle_config.items : [],
          currentCycleIndex: Number(meta.cycle_config.currentCycleIndex) || 0,
          weeklySlots: Array.isArray(meta.cycle_config.weeklySlots)
            ? meta.cycle_config.weeklySlots
            : [],
          updatedAt: meta.cycle_config.updatedAt || '',
        }
      : DEFAULT_STUDY_CYCLE_CONFIG;

  const hasAny =
    discRes.data.length > 0 ||
    planRes.data.length > 0 ||
    actRes.data.length > 0 ||
    qlogRes.data.length > 0 ||
    qsessRes.data.length > 0 ||
    entries.length > 0 ||
    cycleConfig.items.length > 0 ||
    cycleConfig.weeklySlots.length > 0 ||
    Boolean(meta);

  if (!hasAny) {
    return { status: 'empty' };
  }

  const topicsByDisc = new Map<string, RawTopicRow[]>();
  const topicById = new Map<string, RawTopicRow>();
  for (const t of topRes.data) {
    topicById.set(t.id, t);
    const list = topicsByDisc.get(t.discipline_id) ?? [];
    list.push(t);
    topicsByDisc.set(t.discipline_id, list);
  }
  for (const list of topicsByDisc.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR'));
  }

  const subsByTopicId = new Map<string, RawSubtopicRow[]>();
  for (const s of subRes.data) {
    const list = subsByTopicId.get(s.topic_id) ?? [];
    list.push(s);
    subsByTopicId.set(s.topic_id, list);
  }
  for (const list of subsByTopicId.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR'));
  }

  const disciplines: StudyDiscipline[] = discRes.data
    .map((d) => {
      const discTopics = topicsByDisc.get(d.id) ?? [];
      const subjects = discTopics.map((t) => t.name);
      const subtopicsByTopic: Record<string, string[]> = {};
      for (const t of discTopics) {
        const subs = subsByTopicId.get(t.id) ?? [];
        if (subs.length > 0) {
          subtopicsByTopic[t.name_lower] = subs.map((s) => s.name);
        }
      }
      return {
        id: d.id,
        name: d.name,
        ...(d.code ? { code: d.code } : {}),
        color: d.color || 'sky',
        coverStyle: (d.cover_style || 'classic') as StudyBookCoverStyle,
        ...(d.cover_image_url ? { coverImageUrl: d.cover_image_url } : {}),
        hideCoverTitle: Boolean(d.hide_cover_title),
        archived: Boolean(d.archived),
        subjects,
        ...(Object.keys(subtopicsByTopic).length > 0 ? { subtopicsByTopic } : {}),
        weakPoints: Array.isArray(d.weak_points) ? d.weak_points : [],
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const plans: StudyPlan[] = planRes.data
    .map((p) => ({
      id: p.id,
      name: p.name,
      ...(p.description ? { description: p.description } : {}),
      ...(p.cover_image_url ? { coverImageUrl: p.cover_image_url } : {}),
      organizationMode: (p.organization_mode === 'schedule'
        ? 'schedule'
        : 'cycle') as StudyPlanOrganizationMode,
      disciplineIds: Array.isArray(p.discipline_ids) ? p.discipline_ids : [],
      cycle: {
        items: Array.isArray(p.cycle?.items) ? p.cycle.items : [],
        currentIndex: Number(p.cycle?.currentIndex) || 0,
        currentRound: Math.max(1, Number(p.cycle?.currentRound) || 1),
        repeatMode: (p.cycle?.repeatMode === 'stop_at_end'
          ? 'stop_at_end'
          : 'auto_loop') as StudyCycleRepeatMode,
        isRoundCompleted: Boolean(p.cycle?.isRoundCompleted),
      },
      schedule: Array.isArray(p.schedule) ? p.schedule : [],
      trail: {
        completedKeys: Array.isArray(p.trail?.completedKeys) ? p.trail.completedKeys : [],
        completedDisciplineIds: Array.isArray(p.trail?.completedDisciplineIds)
          ? p.trail.completedDisciplineIds
          : [],
        subtopicsByTopic:
          p.trail?.subtopicsByTopic && typeof p.trail.subtopicsByTopic === 'object'
            ? p.trail.subtopicsByTopic
            : {},
      },
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const activePlanId =
    meta?.active_plan_id ??
    planRes.data.find((p) => p.is_active)?.id ??
    plans[0]?.id ??
    null;

  const activities: StudyActivityRecord[] = actRes.data.map((a) => ({
    id: a.id,
    planId: a.plan_id ?? null,
    disciplineId: a.discipline_id,
    disciplineName: a.discipline_name,
    subject: a.subject,
    ...(Array.isArray(a.topics) && a.topics.length > 0 ? { topics: a.topics } : {}),
    blockType: (a.block_type || 'estudo') as StudyBlockType,
    durationSeconds: Math.max(0, Number(a.duration_seconds) || 0),
    pausedSeconds: Math.max(0, Number(a.paused_seconds) || 0),
    mood: (a.mood || 'disciplinado') as StudyMoodType,
    ...(a.focus ? { focus: a.focus as StudyFocusLevel } : {}),
    ...(a.objective ? { objective: a.objective } : {}),
    plannedDate: a.planned_date ?? null,
    actualDate: a.actual_date ?? null,
    startedAt: a.started_at,
    endedAt: a.ended_at,
    ...(a.notes ? { notes: a.notes } : {}),
    ...(Array.isArray(a.weak_points) && a.weak_points.length > 0
      ? { weakPoints: a.weak_points }
      : {}),
    cycleRound: a.cycle_round ?? null,
    ...(a.questions_done !== null && a.questions_done !== undefined
      ? { questionsDone: a.questions_done }
      : {}),
    ...(a.questions_correct !== null && a.questions_correct !== undefined
      ? { questionsCorrect: a.questions_correct }
      : {}),
    createdAt: a.created_at,
  }));

  const questionLogs: StudyQuestionLogItem[] = qlogRes.data.map((q) => ({
    id: q.id,
    disciplineId: q.discipline_id,
    disciplineName: q.discipline_name,
    ...(q.topic ? { topic: q.topic } : {}),
    isCorrect: Boolean(q.is_correct),
    timerSessionId: q.timer_session_id ?? null,
    activityId: q.activity_id ?? null,
    sessionId: q.session_id ?? null,
    dateKey: q.date_key,
    createdAt: q.created_at,
  }));

  const questionSessions: StudyQuestionSessionRecord[] = qsessRes.data.map((s) => ({
    id: s.id,
    title: s.title,
    dateKey: s.date_key,
    startedAt: s.started_at,
    endedAt: s.ended_at,
    durationSeconds: Math.max(0, Number(s.duration_seconds) || 0),
    totalQuestions: Math.max(0, Number(s.total_questions) || 0),
    correctCount: Math.max(0, Number(s.correct_count) || 0),
    wrongCount: Math.max(0, Number(s.wrong_count) || 0),
    disciplineBreakdown: Array.isArray(s.discipline_breakdown) ? s.discipline_breakdown : [],
    ...(s.notes ? { notes: s.notes } : {}),
    ...(Array.isArray(s.activity_ids) && s.activity_ids.length > 0
      ? { activityIds: s.activity_ids }
      : {}),
    timerSessionId: s.timer_session_id ?? null,
    createdAt: s.created_at,
  }));

  return {
    status: 'ok',
    bundle: {
      entries,
      cycleConfig,
      disciplines,
      plans,
      activePlanId,
      activities,
      questionLogs,
      questionSessions,
      ...(timerColumnsMissing
        ? {
            timerColumnsMissing: true,
            timerSyncError: TIMER_COLUMNS_MISSING_MESSAGE,
          }
        : {
            activeTimer: meta?.active_timer ?? null,
            activeTimerUpdatedAt: meta?.active_timer_updated_at ?? null,
            pendingCompletion: meta?.pending_completion ?? null,
          }),
    },
  };
}

export async function saveUserBundleToDedicatedTables(
  sb: SupabaseClient,
  userId: string,
  bundle: DedicatedPlannerBundle,
  renameHint?: TopicRenameHint,
  options?: SaveBundleOptions
): Promise<{ status: 'missing_tables' | 'ok' } | { status: 'error'; error: string }> {
  const available = await areDedicatedPlannerTablesAvailable(sb);
  if (!available) return { status: 'missing_tables' };

  const nowIso = new Date().toISOString();

  // 1. Lê tópicos e subtópicos atuais para preservar IDs existentes (e podar somente quando solicitado)
  const [exTopRes, exSubRes] = await Promise.all([
    fetchAllUserRows<{ id: string; discipline_id: string; name_lower: string }>(
      sb,
      'study_topics',
      'id, discipline_id, name_lower',
      userId
    ),
    fetchAllUserRows<{ id: string; discipline_id: string; topic_id: string; name_lower: string }>(
      sb,
      'study_subtopics',
      'id, discipline_id, topic_id, name_lower',
      userId
    ),
  ]);

  const readErrors = [exTopRes.error, exSubRes.error];
  if (readErrors.some((e) => isMissingTableError(e))) {
    globalForDb.__studyPlannerDedicatedTablesState = {
      available: false,
      checkedAt: Date.now(),
    };
    return { status: 'missing_tables' };
  }
  if (readErrors.some((e) => Boolean(e))) {
    const firstErr = readErrors.find(Boolean);
    const formatted = formatPostgrestError('leitura de sincronização', firstErr ?? null);
    console.error('[studyPlannerDb]', formatted);
    return {
      status: 'error',
      error: formatted,
    };
  }

  // Mapa existente para preservar IDs de tópicos/subtópicos
  const topicIdByKey = new Map<string, string>();
  for (const t of exTopRes.data) {
    topicIdByKey.set(`${t.discipline_id}::${t.name_lower}`, t.id);
  }
  const subIdByKey = new Map<string, string>();
  for (const s of exSubRes.data) {
    subIdByKey.set(`${s.topic_id}::${s.name_lower}`, s.id);
  }

  // Se houver renomeação, reaproveita o mesmo ID de tópico/subtópico no banco
  if (renameHint) {
    const oldLower = renameHint.oldName.trim().toLowerCase();
    const newLower = renameHint.newName.trim().toLowerCase();
    if (!renameHint.parentTopicName) {
      const oldKey = `${renameHint.disciplineId}::${oldLower}`;
      const newKey = `${renameHint.disciplineId}::${newLower}`;
      const existingId = topicIdByKey.get(oldKey);
      if (existingId && !topicIdByKey.has(newKey)) {
        topicIdByKey.set(newKey, existingId);
        topicIdByKey.delete(oldKey);
      }
    } else {
      const parentLower = renameHint.parentTopicName.trim().toLowerCase();
      const parentTopicId = topicIdByKey.get(`${renameHint.disciplineId}::${parentLower}`);
      if (parentTopicId) {
        const oldSubKey = `${parentTopicId}::${oldLower}`;
        const newSubKey = `${parentTopicId}::${newLower}`;
        const existingSubId = subIdByKey.get(oldSubKey);
        if (existingSubId && !subIdByKey.has(newSubKey)) {
          subIdByKey.set(newSubKey, existingSubId);
          subIdByKey.delete(oldSubKey);
        }
      }
    }
  }

  // 2. Prepara linhas de disciplinas, tópicos e subtópicos
  const discRows = bundle.disciplines.map((d) => ({
    user_id: userId,
    id: d.id,
    name: d.name,
    code: d.code ?? null,
    color: d.color || 'sky',
    cover_style: d.coverStyle || 'classic',
    cover_image_url: d.coverImageUrl ?? null,
    hide_cover_title: Boolean(d.hideCoverTitle),
    archived: Boolean(d.archived),
    weak_points: Array.isArray(d.weakPoints) ? d.weakPoints : [],
    created_at: safeIsoTimestamp(d.createdAt, nowIso),
    updated_at: safeIsoTimestamp(d.updatedAt, nowIso),
  }));

  const topicRows: Record<string, unknown>[] = [];
  const subRows: Record<string, unknown>[] = [];
  const keepTopicIds = new Set<string>();
  const keepSubIds = new Set<string>();

  for (const disc of bundle.disciplines) {
    const orderedTopics = normalizeTopicNames(disc.subjects ?? []);
    const topicNameByLower = new Map<string, string>();
    for (const tName of orderedTopics) {
      topicNameByLower.set(tName.toLowerCase(), tName);
    }

    // Garante que todo tópico pai que possua subtópicos também exista em study_topics
    const subMap = disc.subtopicsByTopic ?? {};
    for (const rawParentKey of Object.keys(subMap)) {
      const pLower = rawParentKey.trim().toLowerCase();
      if (pLower && !topicNameByLower.has(pLower)) {
        topicNameByLower.set(pLower, rawParentKey.trim());
        orderedTopics.push(rawParentKey.trim());
      }
    }

    orderedTopics.forEach((topicName, tIdx) => {
      const tLower = topicName.trim().toLowerCase();
      const mapKey = `${disc.id}::${tLower}`;
      const topicId = topicIdByKey.get(mapKey) ?? makeShortId('top');
      topicIdByKey.set(mapKey, topicId);
      keepTopicIds.add(topicId);
      topicRows.push({
        user_id: userId,
        id: topicId,
        discipline_id: disc.id,
        name: topicName.trim(),
        name_lower: tLower,
        sort_order: tIdx,
        updated_at: nowIso,
      });

      // Subtópicos vinculados a este tópico
      const rawSubs =
        subMap[tLower] ??
        Object.entries(subMap).find(([k]) => k.trim().toLowerCase() === tLower)?.[1] ??
        [];
      const cleanSubs = normalizeTopicNames(Array.isArray(rawSubs) ? rawSubs : []);
      cleanSubs.forEach((subName, sIdx) => {
        const sLower = subName.trim().toLowerCase();
        const sMapKey = `${topicId}::${sLower}`;
        const subId = subIdByKey.get(sMapKey) ?? makeShortId('sub');
        subIdByKey.set(sMapKey, subId);
        keepSubIds.add(subId);
        subRows.push({
          user_id: userId,
          id: subId,
          discipline_id: disc.id,
          topic_id: topicId,
          name: subName.trim(),
          name_lower: sLower,
          sort_order: sIdx,
          updated_at: nowIso,
        });
      });
    });
  }

  const fail = (step: string, err: PostgrestErrorLike) => {
    const formatted = formatPostgrestError(step, err);
    console.error('[studyPlannerDb]', formatted);
    return {
      status: 'error' as const,
      error: formatted,
    };
  };

  const explicitDeleteDiscIds = Array.from(
    new Set((options?.deleteIds?.disciplines ?? []).filter(Boolean))
  );
  const explicitDeletePlanIds = Array.from(
    new Set((options?.deleteIds?.plans ?? []).filter(Boolean))
  );
  const explicitDeleteActIds = Array.from(
    new Set((options?.deleteIds?.activities ?? []).filter(Boolean))
  );
  const explicitDeleteQlogIds = Array.from(
    new Set((options?.deleteIds?.questionLogs ?? []).filter(Boolean))
  );
  const explicitDeleteQsessIds = Array.from(
    new Set((options?.deleteIds?.questionSessions ?? []).filter(Boolean))
  );
  const pruneDiscIdSet = new Set(
    (options?.pruneTopicsForDisciplineIds ?? []).filter(Boolean)
  );
  if (renameHint?.disciplineId) {
    pruneDiscIdSet.add(renameHint.disciplineId);
  }
  const deleteDiscIdSet = new Set(explicitDeleteDiscIds);

  // 3. Sincronização segura de FK e UNIQUE(name_lower) sem diff-delete global:
  //    a) Upsert disciplinas primeiro (garante FKs de destino para tópicos/subtópicos)
  const safeDiscRows = discRows.filter((d) => !deleteDiscIdSet.has(d.id));
  if (safeDiscRows.length > 0) {
    const err = await upsertInChunks(sb, 'study_disciplines', safeDiscRows, 'user_id,id');
    if (err) {
      return isMissingTableError(err) ? { status: 'missing_tables' } : fail('study_disciplines', err);
    }
  }

  //    b) Remove órfãos de subtópicos e tópicos SOMENTE dentro das disciplinas explicitamente podadas ou excluídas
  const pruneSubIds = exSubRes.data
    .filter(
      (s) =>
        deleteDiscIdSet.has(s.discipline_id) ||
        (pruneDiscIdSet.has(s.discipline_id) && !keepSubIds.has(s.id))
    )
    .map((s) => s.id);
  if (pruneSubIds.length > 0) {
    const err = await deleteIdsInChunks(sb, 'study_subtopics', userId, pruneSubIds);
    if (err) return fail('delete study_subtopics', err);
  }
  const pruneTopicIds = exTopRes.data
    .filter(
      (t) =>
        deleteDiscIdSet.has(t.discipline_id) ||
        (pruneDiscIdSet.has(t.discipline_id) && !keepTopicIds.has(t.id))
    )
    .map((t) => t.id);
  if (pruneTopicIds.length > 0) {
    const err = await deleteIdsInChunks(sb, 'study_topics', userId, pruneTopicIds);
    if (err) return fail('delete study_topics', err);
  }

  //    c) Upsert tópicos -> subtópicos (ignorando disciplinas em exclusão explícita)
  const safeTopicRows = topicRows.filter(
    (t) => !deleteDiscIdSet.has(String(t.discipline_id ?? ''))
  );
  if (safeTopicRows.length > 0) {
    const err = await upsertInChunks(sb, 'study_topics', safeTopicRows, 'user_id,id');
    if (err) {
      return isMissingTableError(err) ? { status: 'missing_tables' } : fail('study_topics', err);
    }
  }
  const safeSubRows = subRows.filter(
    (s) => !deleteDiscIdSet.has(String(s.discipline_id ?? ''))
  );
  if (safeSubRows.length > 0) {
    const err = await upsertInChunks(sb, 'study_subtopics', safeSubRows, 'user_id,id');
    if (err) {
      return isMissingTableError(err) ? { status: 'missing_tables' } : fail('study_subtopics', err);
    }
  }

  //    d) Remove disciplinas explicitamente excluídas por último
  if (explicitDeleteDiscIds.length > 0) {
    const err = await deleteIdsInChunks(sb, 'study_disciplines', userId, explicitDeleteDiscIds);
    if (err) return fail('delete study_disciplines', err);
  }

  // 4. Planos (upsert + apenas exclusões explícitas)
  const planRows = bundle.plans
    .filter((p) => !explicitDeletePlanIds.includes(p.id))
    .map((p) => ({
      user_id: userId,
      id: p.id,
      name: p.name,
      description: p.description ?? null,
      cover_image_url: p.coverImageUrl ?? null,
      organization_mode: p.organizationMode || 'cycle',
      is_active: p.id === bundle.activePlanId,
      discipline_ids: Array.isArray(p.disciplineIds) ? p.disciplineIds : [],
      cycle: p.cycle ?? {},
      schedule: Array.isArray(p.schedule) ? p.schedule : [],
      trail: p.trail ?? { completedKeys: [], completedDisciplineIds: [], subtopicsByTopic: {} },
      created_at: safeIsoTimestamp(p.createdAt, nowIso),
      updated_at: safeIsoTimestamp(p.updatedAt, nowIso),
    }));
  if (planRows.length > 0) {
    const err = await upsertInChunks(sb, 'study_plans', planRows, 'user_id,id');
    if (err) return fail('study_plans', err);
  }
  if (explicitDeletePlanIds.length > 0) {
    const err = await deleteIdsInChunks(sb, 'study_plans', userId, explicitDeletePlanIds);
    if (err) return fail('delete study_plans', err);
  }

  // 5. Atividades (upsert + apenas exclusões explícitas)
  const actRows = bundle.activities
    .filter((a) => !explicitDeleteActIds.includes(a.id))
    .map((a) => ({
      user_id: userId,
      id: a.id,
      plan_id: a.planId ?? null,
      discipline_id: a.disciplineId || '',
      discipline_name: a.disciplineName || 'Geral',
      subject: a.subject || 'Estudo livre',
      topics: Array.isArray(a.topics) && a.topics.length > 0 ? a.topics : null,
      block_type: a.blockType || 'estudo',
      duration_seconds: Math.max(0, Math.round(Number(a.durationSeconds) || 0)),
      paused_seconds: Math.max(0, Math.round(Number(a.pausedSeconds) || 0)),
      mood: a.mood || 'disciplinado',
      focus: a.focus ?? null,
      objective: a.objective ?? null,
      planned_date: a.plannedDate ?? null,
      actual_date: a.actualDate ?? null,
      started_at: safeIsoTimestamp(a.startedAt, nowIso),
      ended_at: safeIsoTimestamp(a.endedAt, nowIso),
      notes: a.notes ?? null,
      weak_points: Array.isArray(a.weakPoints) && a.weakPoints.length > 0 ? a.weakPoints : null,
      cycle_round: a.cycleRound ?? null,
      questions_done: a.questionsDone ?? null,
      questions_correct: a.questionsCorrect ?? null,
      created_at: safeIsoTimestamp(a.createdAt, nowIso),
    }));
  if (actRows.length > 0) {
    const err = await upsertInChunks(sb, 'study_activities', actRows, 'user_id,id');
    if (err) return fail('study_activities', err);
  }
  if (explicitDeleteActIds.length > 0) {
    const err = await deleteIdsInChunks(sb, 'study_activities', userId, explicitDeleteActIds);
    if (err) return fail('delete study_activities', err);
  }

  // 6. Logs unitários de questões (upsert + apenas exclusões explícitas)
  const qlogRows = bundle.questionLogs
    .filter((q) => !explicitDeleteQlogIds.includes(q.id))
    .map((q) => ({
      user_id: userId,
      id: q.id,
      discipline_id: q.disciplineId || '',
      discipline_name: q.disciplineName || 'Geral',
      topic: q.topic ?? null,
      is_correct: Boolean(q.isCorrect),
      timer_session_id: q.timerSessionId ?? null,
      activity_id: q.activityId ?? null,
      session_id: q.sessionId ?? null,
      date_key: q.dateKey,
      created_at: safeIsoTimestamp(q.createdAt, nowIso),
    }));
  if (qlogRows.length > 0) {
    const err = await upsertInChunks(sb, 'study_question_logs', qlogRows, 'user_id,id');
    if (err) return fail('study_question_logs', err);
  }
  if (explicitDeleteQlogIds.length > 0) {
    const err = await deleteIdsInChunks(sb, 'study_question_logs', userId, explicitDeleteQlogIds);
    if (err) return fail('delete study_question_logs', err);
  }

  // 7. Sessões consolidadas de questões (upsert + apenas exclusões explícitas)
  const qsessRows = bundle.questionSessions
    .filter((s) => !explicitDeleteQsessIds.includes(s.id))
    .map((s) => ({
      user_id: userId,
      id: s.id,
      title: s.title || 'Sessão de questões',
      date_key: s.dateKey,
      started_at: safeIsoTimestamp(s.startedAt, nowIso),
      ended_at: safeIsoTimestamp(s.endedAt, nowIso),
      duration_seconds: Math.max(0, Math.round(Number(s.durationSeconds) || 0)),
      total_questions: Math.max(0, Math.round(Number(s.totalQuestions) || 0)),
      correct_count: Math.max(0, Math.round(Number(s.correctCount) || 0)),
      wrong_count: Math.max(0, Math.round(Number(s.wrongCount) || 0)),
      discipline_breakdown: Array.isArray(s.disciplineBreakdown) ? s.disciplineBreakdown : [],
      notes: s.notes ?? null,
      activity_ids: Array.isArray(s.activityIds) && s.activityIds.length > 0 ? s.activityIds : null,
      timer_session_id: s.timerSessionId ?? null,
      created_at: safeIsoTimestamp(s.createdAt, nowIso),
    }));
  if (qsessRows.length > 0) {
    const err = await upsertInChunks(sb, 'study_question_sessions', qsessRows, 'user_id,id');
    if (err) return fail('study_question_sessions', err);
  }
  if (explicitDeleteQsessIds.length > 0) {
    const err = await deleteIdsInChunks(sb, 'study_question_sessions', userId, explicitDeleteQsessIds);
    if (err) return fail('delete study_question_sessions', err);
  }

  // 8. Metadados (plano ativo + entradas/ciclo legados)
  const { error: metaErr } = await sb.from('study_planner_meta').upsert(
    {
      user_id: userId,
      active_plan_id: bundle.activePlanId ?? null,
      entries: bundle.entries ?? [],
      cycle_config: bundle.cycleConfig ?? DEFAULT_STUDY_CYCLE_CONFIG,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );
  if (metaErr) return fail('study_planner_meta', metaErr);

  return { status: 'ok' };
}

export async function loadTimerStateFromDedicatedMeta(
  sb: SupabaseClient,
  userId: string
): Promise<
  | { status: 'missing_tables' }
  | { status: 'missing_columns'; error: string }
  | { status: 'error'; error: string }
  | {
      status: 'ok';
      activeTimer: ActiveTimerState | null;
      activeTimerUpdatedAt: string | null;
      pendingCompletion: CompletedPendingSession | null;
    }
> {
  const { data, error } = await sb
    .from('study_planner_meta')
    .select('active_timer, active_timer_updated_at, pending_completion')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isMissingColumnError(error) && !isMissingTableError(error)) {
      return { status: 'missing_columns', error: TIMER_COLUMNS_MISSING_MESSAGE };
    }
    if (isMissingTableError(error)) {
      return { status: 'missing_tables' };
    }
    return {
      status: 'error',
      error: formatPostgrestError('leitura do cronômetro na conta', error),
    };
  }

  const row = (data as Partial<RawMetaRow> | null) ?? null;
  return {
    status: 'ok',
    activeTimer: row?.active_timer ?? null,
    activeTimerUpdatedAt: row?.active_timer_updated_at ?? null,
    pendingCompletion: row?.pending_completion ?? null,
  };
}

export async function saveTimerStateToDedicatedMeta(
  sb: SupabaseClient,
  userId: string,
  payload: {
    hasActiveTimer: boolean;
    activeTimer?: ActiveTimerState | null;
    hasPendingCompletion: boolean;
    pendingCompletion?: CompletedPendingSession | null;
    updatedAt?: string;
  }
): Promise<
  | { status: 'missing_tables' }
  | { status: 'missing_columns'; error: string }
  | { status: 'error'; error: string }
  | {
      status: 'ok';
      activeTimer: ActiveTimerState | null;
      activeTimerUpdatedAt: string | null;
      pendingCompletion: CompletedPendingSession | null;
    }
> {
  const nowIso = new Date().toISOString();
  const incomingUpdatedAt = safeIsoTimestamp(payload.updatedAt, nowIso);

  const { data: existingData, error: readErr } = await sb
    .from('study_planner_meta')
    .select('user_id, active_timer, active_timer_updated_at, pending_completion')
    .eq('user_id', userId)
    .maybeSingle();

  if (readErr) {
    if (isMissingColumnError(readErr) && !isMissingTableError(readErr)) {
      return { status: 'missing_columns', error: TIMER_COLUMNS_MISSING_MESSAGE };
    }
    if (isMissingTableError(readErr)) {
      return { status: 'missing_tables' };
    }
    return {
      status: 'error',
      error: formatPostgrestError('leitura prévia do cronômetro na conta', readErr),
    };
  }

  const existing = (existingData as (Partial<RawMetaRow> & { user_id?: string }) | null) ?? null;

  // Se outro dispositivo já gravou uma atualização mais recente para o cronômetro ativo,
  // evita sobrescrevê-la com um estado atrasado.
  if (payload.hasActiveTimer && existing?.active_timer_updated_at) {
    const existingMs = Date.parse(existing.active_timer_updated_at);
    const incomingMs = Date.parse(incomingUpdatedAt);
    if (!Number.isNaN(existingMs) && !Number.isNaN(incomingMs) && existingMs > incomingMs) {
      let pendingToReturn = existing.pending_completion ?? null;
      if (payload.hasPendingCompletion) {
        const { error: pendingErr } = await sb
          .from('study_planner_meta')
          .update({
            pending_completion: payload.pendingCompletion ?? null,
            updated_at: nowIso,
          })
          .eq('user_id', userId);
        if (pendingErr) {
          return {
            status: 'error',
            error: formatPostgrestError('atualização da sessão pendente', pendingErr),
          };
        }
        pendingToReturn = payload.pendingCompletion ?? null;
      }
      return {
        status: 'ok',
        activeTimer: existing.active_timer ?? null,
        activeTimerUpdatedAt: existing.active_timer_updated_at ?? null,
        pendingCompletion: pendingToReturn,
      };
    }
  }

  const nextActiveTimer = payload.hasActiveTimer
    ? payload.activeTimer ?? null
    : existing?.active_timer ?? null;
  const nextActiveTimerUpdatedAt = payload.hasActiveTimer
    ? incomingUpdatedAt
    : existing?.active_timer_updated_at ?? null;
  const nextPendingCompletion = payload.hasPendingCompletion
    ? payload.pendingCompletion ?? null
    : existing?.pending_completion ?? null;

  if (existing?.user_id) {
    const updatePatch: Record<string, unknown> = { updated_at: nowIso };
    if (payload.hasActiveTimer) {
      updatePatch.active_timer = nextActiveTimer;
      updatePatch.active_timer_updated_at = nextActiveTimerUpdatedAt;
    }
    if (payload.hasPendingCompletion) {
      updatePatch.pending_completion = nextPendingCompletion;
    }
    const { error: updateErr } = await sb
      .from('study_planner_meta')
      .update(updatePatch)
      .eq('user_id', userId);
    if (updateErr) {
      if (isMissingColumnError(updateErr) && !isMissingTableError(updateErr)) {
        return { status: 'missing_columns', error: TIMER_COLUMNS_MISSING_MESSAGE };
      }
      if (isMissingTableError(updateErr)) {
        return { status: 'missing_tables' };
      }
      return {
        status: 'error',
        error: formatPostgrestError('salvamento do cronômetro na conta', updateErr),
      };
    }
  } else {
    const { error: insertErr } = await sb.from('study_planner_meta').insert({
      user_id: userId,
      active_plan_id: null,
      entries: [],
      cycle_config: DEFAULT_STUDY_CYCLE_CONFIG,
      active_timer: nextActiveTimer,
      active_timer_updated_at: nextActiveTimerUpdatedAt,
      pending_completion: nextPendingCompletion,
      updated_at: nowIso,
    });
    if (insertErr) {
      if (isMissingColumnError(insertErr) && !isMissingTableError(insertErr)) {
        return { status: 'missing_columns', error: TIMER_COLUMNS_MISSING_MESSAGE };
      }
      if (isMissingTableError(insertErr)) {
        return { status: 'missing_tables' };
      }
      return {
        status: 'error',
        error: formatPostgrestError('criação do registro do cronômetro na conta', insertErr),
      };
    }
  }

  return {
    status: 'ok',
    activeTimer: nextActiveTimer,
    activeTimerUpdatedAt: nextActiveTimerUpdatedAt,
    pendingCompletion: nextPendingCompletion,
  };
}

export async function deleteUserPlannerDataFromDedicatedTables(
  sb: SupabaseClient,
  userId: string
): Promise<void> {
  await Promise.allSettled([
    sb.from('study_subtopics').delete().eq('user_id', userId),
    sb.from('study_topics').delete().eq('user_id', userId),
    sb.from('study_disciplines').delete().eq('user_id', userId),
    sb.from('study_plans').delete().eq('user_id', userId),
    sb.from('study_activities').delete().eq('user_id', userId),
    sb.from('study_question_logs').delete().eq('user_id', userId),
    sb.from('study_question_sessions').delete().eq('user_id', userId),
    sb.from('study_planner_meta').delete().eq('user_id', userId),
  ]);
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

function unwrapJsonObject(value: unknown, maxDepth = 4): Record<string, unknown> | null {
  let current: unknown = value;
  for (let depth = 0; depth < maxDepth; depth++) {
    if (typeof current !== 'string') break;
    const trimmed = current.trim();
    if (!trimmed) return null;
    try {
      current = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!current || typeof current !== 'object' || Array.isArray(current)) {
    return null;
  }
  return current as Record<string, unknown>;
}

/**
 * Leitura ESTRITAMENTE SOMENTE-LEITURA do registro legado em notion_cache_blocos
 * (block_id = study_planner_u_<userId>) exclusivamente para transferir dados antigos
 * para as tabelas dedicadas study_*. Nunca grava ou exclui de notion_cache_blocos.
 */
export async function readLegacyPlannerBackup(
  sb: SupabaseClient,
  userId: string
): Promise<
  | { status: 'ok'; raw: Record<string, unknown>; updatedAt: string | null }
  | { status: 'not_found' }
  | { status: 'error'; error: string }
> {
  const cleanUserId = String(userId ?? '').trim();
  if (!cleanUserId || cleanUserId === 'guest') {
    return { status: 'not_found' };
  }
  const blockId = `study_planner_u_${cleanUserId}`;
  const { data, error } = await sb
    .from('notion_cache_blocos')
    .select('data_json, updated_at')
    .eq('block_id', blockId)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { status: 'not_found' };
    }
    const formatted = formatPostgrestError('verificação do backup legado', error);
    console.error('[studyPlannerDb]', formatted);
    return {
      status: 'error',
      error: formatted,
    };
  }

  if (!data) {
    return { status: 'not_found' };
  }

  const row = data as { data_json?: unknown; updated_at?: string | null };
  const unwrapped = unwrapJsonObject(row.data_json);
  if (!unwrapped) {
    return {
      status: 'error',
      error:
        'Encontramos um registro de backup antigo, mas seu formato JSON não pôde ser lido automaticamente. Execute migrate_study_planner_data_now.sql no SQL Editor do Supabase.',
    };
  }

  return {
    status: 'ok',
    raw: unwrapped,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  };
}

