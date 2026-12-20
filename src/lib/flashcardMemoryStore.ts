import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import {
  FlashcardDominio,
  FlashcardMemoryState,
  FlashcardMemorySummary,
  FlashcardSessionType,
  LiveSessionState,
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
import { getTreeSnapshot } from '@/lib/flashcardTreeStore';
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

export async function getMemoryDashboardBundle(params: {
  userId: string;
  accessToken?: string;
}) {
  const [tree, store] = await Promise.all([
    getTreeSnapshot(params.accessToken),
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
    const [tree, store] = await Promise.all([
      getTreeSnapshot(params.accessToken),
      readLocalStore(),
    ]);
    const vault = getUserVault(store, params.userId);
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

    const summaries = candidateCards.map((c) => {
      const st = vault.cardStates[c.id] ?? createInitialMemoryState(c.id, nowIso);
      return buildMemorySummary(st, nowMs);
    });

    const selected = selectCardsForSession(summaries, params.tipoSessao, {
      limit: params.limit ?? null,
      includeUnassessed: params.includeUnassessed ?? true,
    });

    // Verifica conflito de sessões simultâneas para o mesmo usuário e mesmos cards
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
  sessionId: string;
  appearanceId: string;
  resposta: FlashcardDominio | null;
  skip?: boolean;
}) {
  return runSerialized(`user:${params.userId}`, async () => {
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
  sessionId: string;
}) {
  return runSerialized(`user:${params.userId}`, async () => {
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
  cardId: string;
  ativo: boolean;
}) {
  return runSerialized(`user:${params.userId}`, async () => {
    const store = await readLocalStore();
    const vault = getUserVault(store, params.userId);
    const nowIso = new Date().toISOString();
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
