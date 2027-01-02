import {
  FlashcardTreeSnapshot,
  ReviewStatus,
  TreeExportPayload,
} from '@/types/flashcardTree';
import type { FlashcardRichContent } from '@/types/flashcardContent';
import { supabase } from '@/lib/supabase';

const API_ENDPOINT = '/api/flashcards-tree';
const CACHE_KEY = 'flashcards-tree-snapshot-v2';
const LEGACY_CACHE_KEY = 'flashcards-tree-snapshot-v1';

async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      return { Authorization: `Bearer ${session.access_token}` };
    }
  } catch {
    // Ignore session lookup errors
  }
  return {};
}

async function sendPost(payload: Record<string, unknown>): Promise<Response> {
  const authHeaders = await getAuthHeaders();
  return fetch(API_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(payload),
  });
}

async function postAction<T extends { snapshot: FlashcardTreeSnapshot }>(
  payload: Record<string, unknown>
): Promise<T> {
  let res = await sendPost(payload);
  let data = await res.json();

  // Recupera estado se um container efêmero reiniciou vazio no modo local
  if (!res.ok && res.status === 404 && payload.action !== 'syncSnapshot') {
    const cached = readSnapshotFromCache();
    if (cached && cached.decks.length > 0) {
      const syncRes = await sendPost({
        action: 'syncSnapshot',
        snapshot: cached,
      });
      if (syncRes.ok) {
        res = await sendPost(payload);
        data = await res.json();
      }
    }
  }

  if (!res.ok) {
    throw new Error(data.error || 'Erro ao executar operação');
  }
  saveSnapshotToCache(data.snapshot);
  return data as T;
}

export function saveSnapshotToCache(snapshot: FlashcardTreeSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_CACHE_KEY);
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota errors
  }
}

export function readSnapshotFromCache(): FlashcardTreeSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    window.localStorage.removeItem(LEGACY_CACHE_KEY);
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as FlashcardTreeSnapshot;
  } catch {
    return null;
  }
}

export async function apiSyncLocalSnapshot(snapshot: FlashcardTreeSnapshot) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'syncSnapshot',
    snapshot: {
      decks: snapshot.decks,
      flashcards: snapshot.flashcards,
      reviews: snapshot.reviews,
    },
  });
}

export async function fetchTreeSnapshot(): Promise<FlashcardTreeSnapshot> {
  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(API_ENDPOINT, {
      cache: 'no-store',
      headers: authHeaders,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Erro ao carregar decks');
    }
    const serverSnapshot = data as FlashcardTreeSnapshot;

    if (
      serverSnapshot.storageBackend === 'local-file' &&
      serverSnapshot.decks.length === 0
    ) {
      const cached = readSnapshotFromCache();
      if (cached && cached.decks.length > 0) {
        try {
          const synced = await apiSyncLocalSnapshot(cached);
          return synced.snapshot;
        } catch {
          return cached;
        }
      }
    }

    saveSnapshotToCache(serverSnapshot);
    return serverSnapshot;
  } catch (err) {
    const cached = readSnapshotFromCache();
    if (cached) {
      return cached;
    }
    throw err;
  }
}

export async function exportTreeJson(rootDeckId?: string | null): Promise<TreeExportPayload> {
  const authHeaders = await getAuthHeaders();
  const qs = rootDeckId ? `?exportDeckId=${encodeURIComponent(rootDeckId)}` : '?export=1';
  const res = await fetch(`${API_ENDPOINT}${qs}`, {
    cache: 'no-store',
    headers: authHeaders,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao exportar estrutura');
  }
  return data as TreeExportPayload;
}

export function apiCreateDeck(input: {
  name: string;
  parent_id?: string | null;
  description?: string;
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot; createdId: string }>({
    action: 'createDeck',
    ...input,
  });
}

export function apiUpdateDeck(input: {
  id: string;
  name?: string;
  description?: string;
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'updateDeck',
    ...input,
  });
}

export function apiMoveDeck(input: {
  id: string;
  target_parent_id: string | null;
  target_position?: number;
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'moveDeck',
    ...input,
  });
}

export function apiReorderDecks(input: {
  parent_id: string | null;
  ordered_ids: string[];
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'reorderDecks',
    ...input,
  });
}

export function apiDuplicateDeck(input: {
  id: string;
  target_parent_id?: string | null;
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot; duplicatedRootId: string }>({
    action: 'duplicateDeck',
    ...input,
  });
}

export function apiDeleteDeck(input: {
  id: string;
  mode: 'cascade' | 'promote_children';
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'deleteDeck',
    ...input,
  });
}

export function apiCreateCard(input: {
  deck_id: string;
  front: string;
  back: string;
  front_content?: FlashcardRichContent | null;
  back_content?: FlashcardRichContent | null;
  topic?: string | null;
  classifications?: string[];
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot; createdId: string }>({
    action: 'createCard',
    ...input,
  });
}

export function apiUpdateCard(input: {
  id: string;
  front?: string;
  back?: string;
  front_content?: FlashcardRichContent | null;
  back_content?: FlashcardRichContent | null;
  topic?: string | null;
  deck_id?: string;
  classifications?: string[];
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'updateCard',
    ...input,
  });
}

export function apiUpdateCardClassifications(input: {
  card_id: string;
  classifications: string[];
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'updateCardClassifications',
    ...input,
  });
}

export function apiMoveCards(input: {
  card_ids: string[];
  target_deck_id: string;
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'moveCards',
    ...input,
  });
}

export function apiDeleteCards(input: { card_ids: string[] }) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'deleteCards',
    ...input,
  });
}

export function apiRecordReview(input: {
  card_id: string;
  review_status: ReviewStatus;
  confidence: number;
  dominio?: 'ERREI' | 'BRANCO' | 'ESFORCO' | 'TRANQUILO' | 'DOMINADO';
  clearGrave?: boolean;
}) {
  return postAction<{
    snapshot: FlashcardTreeSnapshot;
    memorySummary?: import('@/types/flashcardMemory').FlashcardMemorySummary | null;
  }>({
    action: 'recordReview',
    ...input,
  });
}

export function apiImportTree(input: {
  payload: TreeExportPayload;
  target_parent_id?: string | null;
}) {
  return postAction<{ snapshot: FlashcardTreeSnapshot }>({
    action: 'importTree',
    ...input,
  });
}
