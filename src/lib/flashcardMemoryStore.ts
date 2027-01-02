import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type FlashcardAppearanceRecord,
  type FlashcardDominio,
  type FlashcardEstadoMemoria,
  type FlashcardMemoryState,
  type FlashcardMemorySummary,
  type FlashcardReviewEventRecord,
  type FlashcardSessionCardRecord,
  type FlashcardSessionConfigSnapshot,
  type FlashcardSessionRecord,
  type FlashcardSessionStatus,
  type FlashcardSessionType,
  type LiveSessionState,
} from '@/types/flashcardMemory';
import {
  applyAppearanceResponse,
  buildMemorySummary,
  buildSessionFinalSummary,
  consolidateSessionClosure,
  createInitialMemoryState,
  createLiveSessionState,
  selectCardsForSession,
} from '@/lib/flashcardMemoryEngine';
import {
  getServerSupabase,
  getTreeSnapshot,
  isSupabaseV3Ready,
} from '@/lib/flashcardTreeStore';
import { collectSubtreeDeckIds } from '@/lib/flashcardTreeEngine';

interface UserMemoryVault {
  cardStates: Record<string, FlashcardMemoryState>;
  sessions: Record<string, LiveSessionState>;
}

interface LocalMemoryV2Store {
  byUser: Record<string, UserMemoryVault>;
}

const DATA_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), '.data');
const DATA_FILE = path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'flashcards-v2.json');
const TMP_FILE = path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'simuladosbb-flashcards-v2.json');

const globalForV2 = globalThis as typeof globalThis & {
  __flashcardMemoryV2Store?: LocalMemoryV2Store;
  __flashcardMemoryV2Locks?: Map<string, Promise<unknown>>;
};

function makeUuid(): string {
  return crypto.randomUUID();
}

async function runSerialized<T>(lockKey: string, fn: () => Promise<T>): Promise<T> {
  if (!globalForV2.__flashcardMemoryV2Locks) {
    globalForV2.__flashcardMemoryV2Locks = new Map();
  }
  const locks = globalForV2.__flashcardMemoryV2Locks;
  const prev = locks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  locks.set(lockKey, prev.then(() => current));

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(lockKey) === current) {
      locks.delete(lockKey);
    }
  }
}

async function readLocalStore(): Promise<LocalMemoryV2Store> {
  if (globalForV2.__flashcardMemoryV2Store) {
    return globalForV2.__flashcardMemoryV2Store;
  }
  const files = process.env.VERCEL ? [TMP_FILE] : [DATA_FILE, TMP_FILE];
  for (const file of files) {
    try {
      const raw = await fs.readFile(/*turbopackIgnore: true*/ file, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LocalMemoryV2Store>;
      const store: LocalMemoryV2Store = {
        byUser: parsed.byUser && typeof parsed.byUser === 'object' ? parsed.byUser : {},
      };
      globalForV2.__flashcardMemoryV2Store = store;
      return store;
    } catch {
      // tenta próximo
    }
  }
  const empty: LocalMemoryV2Store = { byUser: {} };
  globalForV2.__flashcardMemoryV2Store = empty;
  return empty;
}

async function writeLocalStore(store: LocalMemoryV2Store): Promise<void> {
  globalForV2.__flashcardMemoryV2Store = store;
  const payload = JSON.stringify(store, null, 2);
  if (!process.env.VERCEL) {
    try {
      await fs.mkdir(/*turbopackIgnore: true*/ DATA_DIR, { recursive: true });
      await fs.writeFile(/*turbopackIgnore: true*/ DATA_FILE, payload, 'utf8');
      return;
    } catch {
      // fallback abaixo
    }
  }
  await fs.writeFile(/*turbopackIgnore: true*/ TMP_FILE, payload, 'utf8');
}

function getUserVault(store: LocalMemoryV2Store, userId: string): UserMemoryVault {
  if (!store.byUser[userId]) {
    store.byUser[userId] = { cardStates: {}, sessions: {} };
  }
  return store.byUser[userId];
}

// ──────────────────────────────────────────────────────────────────────────────
// HELPERS SUPABASE v3 (Camada 2 flashcard_progress + Camada 3 sessões/eventos)
// ──────────────────────────────────────────────────────────────────────────────

export function mapProgressRowToMemoryState(row: Record<string, unknown>): FlashcardMemoryState {
  return {
    card_id: String(row.card_id),
    dominio_atual: (row.dominio_atual ?? null) as FlashcardDominio | null,
    estado_memoria: (row.estado_memoria ?? 'SEM_AVALIACAO') as FlashcardEstadoMemoria,
    estado_grave: Boolean(row.estado_grave),
    grave_desde: (row.grave_desde ?? null) as string | null,
    grave_motivo: (row.grave_motivo ?? null) as string | null,
    grave_recuperacoes: Number(row.grave_recuperacoes ?? 0),
    grave_resolvido_em: (row.grave_resolvido_em ?? null) as string | null,
    ultima_revisao_valida: (row.ultima_revisao_valida ?? null) as string | null,
    total_revisoes_validas: Number(row.total_revisoes_validas ?? 0),
    total_erros: Number(row.total_erros ?? 0),
    total_brancos: Number(row.total_brancos ?? 0),
    total_esforco: Number(row.total_esforco ?? 0),
    total_tranquilo: Number(row.total_tranquilo ?? 0),
    total_dominado: Number(row.total_dominado ?? 0),
    ativo: !Boolean(row.pausado),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
}

function memoryStateToProgressRow(userId: string, state: FlashcardMemoryState) {
  return {
    user_id: userId,
    card_id: state.card_id,
    dominio_atual: state.dominio_atual,
    estado_memoria: state.estado_memoria,
    estado_grave: state.estado_grave,
    grave_desde: state.grave_desde,
    grave_motivo: state.grave_motivo,
    grave_recuperacoes: Math.max(0, state.grave_recuperacoes),
    grave_resolvido_em: state.grave_resolvido_em,
    ultima_revisao_valida: state.ultima_revisao_valida,
    total_revisoes_validas: Math.max(0, state.total_revisoes_validas),
    total_erros: Math.max(0, state.total_erros),
    total_brancos: Math.max(0, state.total_brancos),
    total_esforco: Math.max(0, state.total_esforco),
    total_tranquilo: Math.max(0, state.total_tranquilo),
    total_dominado: Math.max(0, state.total_dominado),
    pausado: !state.ativo,
    updated_at: state.updated_at,
  };
}

async function loadSupabaseCardStates(
  sb: SupabaseClient,
  userId: string
): Promise<Record<string, FlashcardMemoryState>> {
  const { data, error } = await sb
    .from('flashcard_progress')
    .select('*')
    .eq('user_id', userId);
  if (error) {
    throw new Error(`Erro ao carregar progresso no Supabase: ${error.message}`);
  }
  const map: Record<string, FlashcardMemoryState> = {};
  for (const row of data ?? []) {
    const st = mapProgressRowToMemoryState(row as Record<string, unknown>);
    map[st.card_id] = st;
  }
  return map;
}

async function loadSupabaseLiveSession(
  sb: SupabaseClient,
  userId: string,
  sessionRow: Record<string, unknown>
): Promise<LiveSessionState> {
  const sessionId = String(sessionRow.id);
  const [scRes, apRes, evRes] = await Promise.all([
    sb
      .from('flashcard_session_cards')
      .select('*')
      .eq('session_id', sessionId)
      .order('ordem_original', { ascending: true }),
    sb
      .from('flashcard_appearances')
      .select('*')
      .eq('session_id', sessionId)
      .order('ordem_fila', { ascending: true }),
    sb
      .from('flashcard_review_events')
      .select('*')
      .eq('session_id', sessionId)
      .order('answered_at', { ascending: true }),
  ]);

  if (scRes.error) throw new Error(scRes.error.message);
  if (apRes.error) throw new Error(apRes.error.message);
  if (evRes.error) throw new Error(evRes.error.message);

  const session: FlashcardSessionRecord = {
    id: sessionId,
    user_id: userId,
    tipo_sessao: String(sessionRow.tipo_sessao) as FlashcardSessionType,
    status: String(sessionRow.status) as FlashcardSessionStatus,
    quantidade_original: Number(sessionRow.quantidade_original ?? 0),
    configuracao_snapshot: (sessionRow.configuracao_snapshot ?? {}) as FlashcardSessionConfigSnapshot,
    started_at: String(sessionRow.started_at),
    finished_at: (sessionRow.finished_at ?? null) as string | null,
    created_at: String(sessionRow.created_at),
  };

  const sessionCards: FlashcardSessionCardRecord[] = (scRes.data ?? []).map((r) => ({
    id: String(r.id),
    session_id: String(r.session_id),
    card_id: String(r.card_id),
    ordem_original: Number(r.ordem_original ?? 0),
    primeira_resposta_em: (r.primeira_resposta_em ?? null) as string | null,
    grave_detectado_na_sessao: Boolean(r.grave_detectado_na_sessao),
    grave_motivo_sessao: (r.grave_motivo_sessao ?? null) as string | null,
    tentativas_na_sessao: Number(r.tentativas_na_sessao ?? 0),
  }));

  const appearances: FlashcardAppearanceRecord[] = (apRes.data ?? []).map((r) => ({
    id: String(r.id),
    session_id: String(r.session_id),
    session_card_id: String(r.session_card_id),
    card_id: String(r.card_id),
    tipo: String(r.tipo) as FlashcardAppearanceRecord['tipo'],
    ordem_fila: Number(r.ordem_fila ?? 0),
    status: String(r.status) as FlashcardAppearanceRecord['status'],
    created_at: String(r.created_at),
    answered_at: (r.answered_at ?? null) as string | null,
  }));

  const events: FlashcardReviewEventRecord[] = (evRes.data ?? []).map((r) => ({
    id: String(r.id),
    session_id: String(r.session_id),
    card_id: String(r.card_id),
    appearance_id: String(r.appearance_id),
    resposta: (r.resposta ?? null) as FlashcardDominio | null,
    skipped: Boolean(r.skipped),
    is_official: Boolean(r.is_official),
    is_duplicate: Boolean(r.is_duplicate),
    ordem_tentativa_card: Number(r.ordem_tentativa_card ?? 1),
    grave_triggered: Boolean(r.grave_triggered),
    grave_reason: (r.grave_reason ?? null) as string | null,
    answered_at: String(r.answered_at),
    metadata: (r.metadata ?? {}) as Record<string, unknown>,
  }));

  return {
    session,
    sessionCards,
    appearances,
    events,
    lastFeedback: null,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// API PÚBLICA DO STORE (Supabase v3 com fallback automático local)
// ──────────────────────────────────────────────────────────────────────────────

export async function getMemoryDashboardBundle(params: {
  userId: string;
  accessToken?: string;
}) {
  const useV3 = await isSupabaseV3Ready(params.accessToken);
  if (useV3) {
    const sb = getServerSupabase(params.accessToken)!;
    const [tree, cardStates, activeRes, recentRes] = await Promise.all([
      getTreeSnapshot(params.accessToken, params.userId),
      loadSupabaseCardStates(sb, params.userId),
      sb
        .from('flashcard_sessions')
        .select('*')
        .eq('user_id', params.userId)
        .eq('status', 'EM_ANDAMENTO')
        .order('started_at', { ascending: false })
        .limit(1),
      sb
        .from('flashcard_sessions')
        .select('*')
        .eq('user_id', params.userId)
        .neq('status', 'EM_ANDAMENTO')
        .order('finished_at', { ascending: false })
        .limit(8),
    ]);

    const nowMs = Date.now();
    const summaries: Record<string, FlashcardMemorySummary> = {};
    for (const card of tree.flashcards) {
      const st = cardStates[card.id] ?? createInitialMemoryState(card.id);
      summaries[card.id] = buildMemorySummary(st, nowMs);
    }

    const activeRow = activeRes.data?.[0] as Record<string, unknown> | undefined;
    const activeSession = activeRow
      ? await loadSupabaseLiveSession(sb, params.userId, activeRow)
      : null;

    const recentLives = await Promise.all(
      (recentRes.data ?? []).map((row) =>
        loadSupabaseLiveSession(sb, params.userId, row as Record<string, unknown>)
      )
    );

    return {
      summaries,
      activeSession,
      recentSummaries: recentLives.map((l) => buildSessionFinalSummary(l)),
    };
  }

  const [tree, store] = await Promise.all([
    getTreeSnapshot(params.accessToken, params.userId),
    readLocalStore(),
  ]);
  const vault = getUserVault(store, params.userId);
  const nowMs = Date.now();

  const summaries: Record<string, FlashcardMemorySummary> = {};
  for (const card of tree.flashcards) {
    const st = vault.cardStates[card.id] ?? createInitialMemoryState(card.id);
    summaries[card.id] = buildMemorySummary(st, nowMs);
  }

  const activeSessions = Object.values(vault.sessions)
    .filter((s) => s.session.status === 'EM_ANDAMENTO')
    .sort((a, b) => b.session.started_at.localeCompare(a.session.started_at));

  const recentSummaries = Object.values(vault.sessions)
    .filter((s) => s.session.status !== 'EM_ANDAMENTO')
    .sort((a, b) =>
      (b.session.finished_at ?? b.session.started_at).localeCompare(
        a.session.finished_at ?? a.session.started_at
      )
    )
    .slice(0, 8)
    .map((s) => buildSessionFinalSummary(s));

  return {
    summaries,
    activeSession: activeSessions[0] ?? null,
    recentSummaries,
  };
}

export async function startMemorySession(params: {
  userId: string;
  accessToken?: string;
  tipoSessao: FlashcardSessionType;
  deckId?: string | null;
  includeSubdecks?: boolean;
  includeUnassessed?: boolean;
  limit?: number | null;
}) {
  return runSerialized(`user:${params.userId}`, async () => {
    const useV3 = await isSupabaseV3Ready(params.accessToken);
    const tree = await getTreeSnapshot(params.accessToken, params.userId);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    let allowedDeckIds: Set<string> | null = null;
    if (params.deckId) {
      if (params.includeSubdecks ?? true) {
        allowedDeckIds = new Set(collectSubtreeDeckIds(tree.decks, params.deckId));
      } else {
        allowedDeckIds = new Set([params.deckId]);
      }
    }

    const candidateCards = tree.flashcards.filter(
      (c) => !allowedDeckIds || allowedDeckIds.has(c.deck_id)
    );

    if (useV3) {
      const sb = getServerSupabase(params.accessToken)!;
      const cardStates = await loadSupabaseCardStates(sb, params.userId);

      const summaries = candidateCards.map((c) => {
        const st = cardStates[c.id] ?? createInitialMemoryState(c.id, nowIso);
        return buildMemorySummary(st, nowMs);
      });

      const selected = selectCardsForSession(summaries, params.tipoSessao, {
        limit: params.limit ?? null,
        includeUnassessed: params.includeUnassessed ?? true,
      });

      // Verifica conflito de sessões ativas no Supabase
      if (selected.length > 0) {
        const { data: activeRows } = await sb
          .from('flashcard_sessions')
          .select('id')
          .eq('user_id', params.userId)
          .eq('status', 'EM_ANDAMENTO');
        const activeIds = (activeRows ?? []).map((r) => String(r.id));
        if (activeIds.length > 0) {
          const { data: pendingAps } = await sb
            .from('flashcard_appearances')
            .select('card_id')
            .in('session_id', activeIds)
            .eq('status', 'PENDENTE');
          const pendingSet = new Set((pendingAps ?? []).map((a) => String(a.card_id)));
          if (selected.some((s) => pendingSet.has(s.card_id))) {
            throw new Error(
              'Já existe uma sessão em andamento contendo cards desta seleção. Retome ou encerre a sessão ativa antes de iniciar outra.'
            );
          }
        }
      }

      const live = createLiveSessionState({
        sessionId: makeUuid(),
        userId: params.userId,
        tipoSessao: params.tipoSessao,
        selectedCards: selected,
        config: {
          deckId: params.deckId ?? null,
          includeSubdecks: params.includeSubdecks ?? true,
          includeUnassessed: params.includeUnassessed ?? true,
          limit: params.limit ?? null,
        },
        nowIso,
        makeUuid,
      });

      if (selected.length > 0) {
        const { error: sErr } = await sb.from('flashcard_sessions').insert({
          id: live.session.id,
          user_id: params.userId,
          tipo_sessao: live.session.tipo_sessao,
          status: live.session.status,
          quantidade_original: live.session.quantidade_original,
          configuracao_snapshot: live.session.configuracao_snapshot,
          started_at: live.session.started_at,
          finished_at: live.session.finished_at,
          created_at: live.session.created_at,
        });
        if (sErr) throw new Error(sErr.message);

        const { error: scErr } = await sb.from('flashcard_session_cards').insert(
          live.sessionCards.map((sc) => ({
            ...sc,
            user_id: params.userId,
          }))
        );
        if (scErr) throw new Error(scErr.message);

        const { error: apErr } = await sb.from('flashcard_appearances').insert(
          live.appearances.map((ap) => ({
            ...ap,
            user_id: params.userId,
          }))
        );
        if (apErr) throw new Error(apErr.message);
      }

      return {
        live,
        finalSummary:
          live.session.status !== 'EM_ANDAMENTO' ? buildSessionFinalSummary(live) : null,
      };
    }

    const store = await readLocalStore();
    const vault = getUserVault(store, params.userId);
    const summaries = candidateCards.map((c) => {
      const st = vault.cardStates[c.id] ?? createInitialMemoryState(c.id, nowIso);
      return buildMemorySummary(st, nowMs);
    });

    const selected = selectCardsForSession(summaries, params.tipoSessao, {
      limit: params.limit ?? null,
      includeUnassessed: params.includeUnassessed ?? true,
    });

    const activeSessions = Object.values(vault.sessions).filter(
      (s) => s.session.status === 'EM_ANDAMENTO'
    );
    if (activeSessions.length > 0 && selected.length > 0) {
      const activePendingCardIds = new Set<string>();
      for (const active of activeSessions) {
        for (const ap of active.appearances) {
          if (ap.status === 'PENDENTE') activePendingCardIds.add(ap.card_id);
        }
      }
      const conflict = selected.some((s) => activePendingCardIds.has(s.card_id));
      if (conflict) {
        throw new Error(
          'Já existe uma sessão em andamento contendo cards desta seleção. Retome ou encerre a sessão ativa antes de iniciar outra.'
        );
      }
    }

    const live = createLiveSessionState({
      sessionId: makeUuid(),
      userId: params.userId,
      tipoSessao: params.tipoSessao,
      selectedCards: selected,
      config: {
        deckId: params.deckId ?? null,
        includeSubdecks: params.includeSubdecks ?? true,
        includeUnassessed: params.includeUnassessed ?? true,
        limit: params.limit ?? null,
      },
      nowIso,
      makeUuid,
    });

    if (selected.length > 0) {
      vault.sessions[live.session.id] = live;
      await writeLocalStore(store);
    }

    return {
      live,
      finalSummary:
        live.session.status !== 'EM_ANDAMENTO' ? buildSessionFinalSummary(live) : null,
    };
  });
}

export async function respondMemoryAppearance(params: {
  userId: string;
  accessToken?: string;
  sessionId: string;
  appearanceId: string;
  resposta: FlashcardDominio | null;
  skip?: boolean;
}) {
  return runSerialized(`user:${params.userId}`, async () => {
    const useV3 = await isSupabaseV3Ready(params.accessToken);

    if (useV3) {
      const sb = getServerSupabase(params.accessToken)!;
      const { data: sessionRow, error: sErr } = await sb
        .from('flashcard_sessions')
        .select('*')
        .eq('id', params.sessionId)
        .eq('user_id', params.userId)
        .maybeSingle();
      if (sErr || !sessionRow) throw new Error('Sessão não encontrada.');

      const [currentLive, cardStates] = await Promise.all([
        loadSupabaseLiveSession(sb, params.userId, sessionRow as Record<string, unknown>),
        loadSupabaseCardStates(sb, params.userId),
      ]);

      const result = applyAppearanceResponse({
        live: currentLive,
        cardStates,
        appearanceId: params.appearanceId,
        resposta: params.resposta,
        skip: params.skip,
        makeUuid,
      });

      if (!result.idempotentHit) {
        const prevEventIds = new Set(currentLive.events.map((e) => e.id));
        const newEvent = result.live.events.find((e) => !prevEventIds.has(e.id)) ?? null;
        const targetCardId =
          currentLive.appearances.find((a) => a.id === params.appearanceId)?.card_id ?? null;

        // Transação atômica via RPC fn_record_flashcard_answer (evento imutável + aparição + progresso)
        const { error: rpcErr } = await sb.rpc('fn_record_flashcard_answer', {
          p_user_id: params.userId,
          p_session_id: params.sessionId,
          p_appearance_id: params.appearanceId,
          p_resposta: params.skip ? null : params.resposta,
          p_skipped: Boolean(params.skip || !params.resposta),
          p_grave_trigger: Boolean(newEvent?.grave_triggered),
          p_grave_reason: newEvent?.grave_reason ?? null,
          p_answered_at: newEvent?.answered_at ?? new Date().toISOString(),
          p_metadata: newEvent?.metadata ?? {},
        });
        if (rpcErr) {
          throw new Error(`Falha ao gravar evento de revisão: ${rpcErr.message}`);
        }

        // Sincroniza estado grave / resoluções derivadas pelo engine puro
        if (targetCardId && result.cardStates[targetCardId]) {
          await sb
            .from('flashcard_progress')
            .upsert(memoryStateToProgressRow(params.userId, result.cardStates[targetCardId]), {
              onConflict: 'user_id,card_id',
            });
        }

        // Persiste novas reaparições inseridas na fila (REVISITA / DUPLICADA / GRAVE_REFORCO)
        const prevApIds = new Set(currentLive.appearances.map((a) => a.id));
        const newAppearances = result.live.appearances.filter((a) => !prevApIds.has(a.id));
        if (newAppearances.length > 0) {
          const { error: insApErr } = await sb.from('flashcard_appearances').insert(
            newAppearances.map((ap) => ({
              ...ap,
              user_id: params.userId,
            }))
          );
          if (insApErr) throw new Error(insApErr.message);
        }

        // Reordena fila pendente no banco se necessário
        const pendingUpdates = result.live.appearances.filter(
          (a) => a.status === 'PENDENTE' && a.id !== params.appearanceId
        );
        for (const ap of pendingUpdates) {
          const oldAp = currentLive.appearances.find((o) => o.id === ap.id);
          if (oldAp && oldAp.ordem_fila !== ap.ordem_fila) {
            await sb
              .from('flashcard_appearances')
              .update({ ordem_fila: ap.ordem_fila })
              .eq('id', ap.id);
          }
        }

        // Encerra sessão se não restar nenhuma aparição pendente
        if (result.live.session.status !== currentLive.session.status) {
          await sb
            .from('flashcard_sessions')
            .update({
              status: result.live.session.status,
              finished_at: result.live.session.finished_at,
            })
            .eq('id', params.sessionId)
            .eq('user_id', params.userId);
        }
      }

      return {
        live: result.live,
        idempotentHit: result.idempotentHit,
        finalSummary:
          result.live.session.status !== 'EM_ANDAMENTO'
            ? buildSessionFinalSummary(result.live)
            : null,
      };
    }

    const store = await readLocalStore();
    const vault = getUserVault(store, params.userId);
    const currentLive = vault.sessions[params.sessionId];
    if (!currentLive) {
      throw new Error('Sessão não encontrada.');
    }
    if (currentLive.session.user_id !== params.userId) {
      throw new Error('Sessão pertence a outro usuário.');
    }

    const result = applyAppearanceResponse({
      live: currentLive,
      cardStates: vault.cardStates,
      appearanceId: params.appearanceId,
      resposta: params.resposta,
      skip: params.skip,
      makeUuid,
    });

    if (!result.idempotentHit) {
      vault.sessions[params.sessionId] = result.live;
      vault.cardStates = result.cardStates;
      await writeLocalStore(store);
    }

    return {
      live: result.live,
      idempotentHit: result.idempotentHit,
      finalSummary:
        result.live.session.status !== 'EM_ANDAMENTO'
          ? buildSessionFinalSummary(result.live)
          : null,
    };
  });
}

export async function abandonMemorySession(params: {
  userId: string;
  accessToken?: string;
  sessionId: string;
}) {
  return runSerialized(`user:${params.userId}`, async () => {
    const useV3 = await isSupabaseV3Ready(params.accessToken);

    if (useV3) {
      const sb = getServerSupabase(params.accessToken)!;
      const { data: sessionRow, error: sErr } = await sb
        .from('flashcard_sessions')
        .select('*')
        .eq('id', params.sessionId)
        .eq('user_id', params.userId)
        .maybeSingle();
      if (sErr || !sessionRow) throw new Error('Sessão não encontrada.');

      const [currentLive, cardStates] = await Promise.all([
        loadSupabaseLiveSession(sb, params.userId, sessionRow as Record<string, unknown>),
        loadSupabaseCardStates(sb, params.userId),
      ]);

      if (currentLive.session.status !== 'EM_ANDAMENTO') {
        return {
          live: currentLive,
          finalSummary: buildSessionFinalSummary(currentLive),
        };
      }

      const nowIso = new Date().toISOString();
      const consolidated = consolidateSessionClosure({
        session: {
          ...currentLive.session,
          status: 'ABANDONADA',
          finished_at: nowIso,
        },
        sessionCards: currentLive.sessionCards,
        events: currentLive.events,
        cardStates,
        nowIso,
      });

      await sb
        .from('flashcard_sessions')
        .update({
          status: 'ABANDONADA',
          finished_at: nowIso,
        })
        .eq('id', params.sessionId)
        .eq('user_id', params.userId);

      const touchedCardIds = new Set(currentLive.sessionCards.map((sc) => sc.card_id));
      const rowsToSync = Array.from(touchedCardIds)
        .map((cid) => consolidated.cardStates[cid])
        .filter((st): st is FlashcardMemoryState => Boolean(st))
        .map((st) => memoryStateToProgressRow(params.userId, st));
      if (rowsToSync.length > 0) {
        await sb
          .from('flashcard_progress')
          .upsert(rowsToSync, { onConflict: 'user_id,card_id' });
      }

      const nextLive: LiveSessionState = {
        ...currentLive,
        session: consolidated.session,
      };
      return {
        live: nextLive,
        finalSummary: buildSessionFinalSummary(nextLive),
      };
    }

    const store = await readLocalStore();
    const vault = getUserVault(store, params.userId);
    const currentLive = vault.sessions[params.sessionId];
    if (!currentLive) {
      throw new Error('Sessão não encontrada.');
    }
    if (currentLive.session.user_id !== params.userId) {
      throw new Error('Sessão pertence a outro usuário.');
    }
    if (currentLive.session.status !== 'EM_ANDAMENTO') {
      return {
        live: currentLive,
        finalSummary: buildSessionFinalSummary(currentLive),
      };
    }

    const nowIso = new Date().toISOString();
    const consolidated = consolidateSessionClosure({
      session: {
        ...currentLive.session,
        status: 'ABANDONADA',
        finished_at: nowIso,
      },
      sessionCards: currentLive.sessionCards,
      events: currentLive.events,
      cardStates: vault.cardStates,
      nowIso,
    });

    const nextLive: LiveSessionState = {
      ...currentLive,
      session: consolidated.session,
    };
    vault.sessions[params.sessionId] = nextLive;
    vault.cardStates = consolidated.cardStates;
    await writeLocalStore(store);

    return {
      live: nextLive,
      finalSummary: buildSessionFinalSummary(nextLive),
    };
  });
}

export async function setCardActiveStatus(params: {
  userId: string;
  accessToken?: string;
  cardId: string;
  ativo: boolean;
}) {
  return runSerialized(`user:${params.userId}`, async () => {
    const useV3 = await isSupabaseV3Ready(params.accessToken);
    const nowIso = new Date().toISOString();

    if (useV3) {
      const sb = getServerSupabase(params.accessToken)!;
      const { data: existing } = await sb
        .from('flashcard_progress')
        .select('*')
        .eq('user_id', params.userId)
        .eq('card_id', params.cardId)
        .maybeSingle();

      const prev = existing
        ? mapProgressRowToMemoryState(existing as Record<string, unknown>)
        : createInitialMemoryState(params.cardId, nowIso);
      const updated: FlashcardMemoryState = {
        ...prev,
        ativo: params.ativo,
        updated_at: nowIso,
      };
      const { error } = await sb
        .from('flashcard_progress')
        .upsert(memoryStateToProgressRow(params.userId, updated), {
          onConflict: 'user_id,card_id',
        });
      if (error) throw new Error(error.message);
      return buildMemorySummary(updated);
    }

    const store = await readLocalStore();
    const vault = getUserVault(store, params.userId);
    const prev = vault.cardStates[params.cardId] ?? createInitialMemoryState(params.cardId, nowIso);
    const updated: FlashcardMemoryState = {
      ...prev,
      ativo: params.ativo,
      updated_at: nowIso,
    };
    vault.cardStates[params.cardId] = updated;
    await writeLocalStore(store);
    return buildMemorySummary(updated);
  });
}

export async function syncLocalMemoryReview(params: {
  userId: string;
  cardId: string;
  dominio: FlashcardDominio;
  clearGrave?: boolean;
  nowIso?: string;
}): Promise<FlashcardMemorySummary> {
  return runSerialized(`user:${params.userId}`, async () => {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const store = await readLocalStore();
    const vault = getUserVault(store, params.userId);
    const prev = vault.cardStates[params.cardId] ?? createInitialMemoryState(params.cardId, nowIso);
    const estadoMemoria: FlashcardEstadoMemoria =
      params.dominio === 'DOMINADO'
        ? 'DOMINADO'
        : params.dominio === 'TRANQUILO'
        ? 'ESTAVEL'
        : params.dominio === 'ESFORCO'
        ? 'FRACO'
        : 'CRITICO';

    const shouldResetRecovery =
      params.dominio === 'ERREI' || params.dominio === 'BRANCO' || params.dominio === 'ESFORCO';

    const updated: FlashcardMemoryState = {
      ...prev,
      dominio_atual: params.dominio,
      estado_memoria: estadoMemoria,
      estado_grave: params.clearGrave ? false : prev.estado_grave,
      grave_desde: params.clearGrave ? null : prev.grave_desde,
      grave_motivo: params.clearGrave ? null : prev.grave_motivo,
      grave_resolvido_em:
        params.clearGrave && prev.estado_grave ? nowIso : prev.grave_resolvido_em,
      grave_recuperacoes: shouldResetRecovery ? 0 : prev.grave_recuperacoes,
      ultima_revisao_valida: nowIso,
      total_revisoes_validas: prev.total_revisoes_validas + 1,
      total_erros: prev.total_erros + (params.dominio === 'ERREI' ? 1 : 0),
      total_brancos: prev.total_brancos + (params.dominio === 'BRANCO' ? 1 : 0),
      total_esforco: prev.total_esforco + (params.dominio === 'ESFORCO' ? 1 : 0),
      total_tranquilo: prev.total_tranquilo + (params.dominio === 'TRANQUILO' ? 1 : 0),
      total_dominado: prev.total_dominado + (params.dominio === 'DOMINADO' ? 1 : 0),
      updated_at: nowIso,
    };

    vault.cardStates[params.cardId] = updated;
    await writeLocalStore(store);
    return buildMemorySummary(updated);
  });
}
