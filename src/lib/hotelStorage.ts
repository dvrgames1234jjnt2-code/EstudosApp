import type {
  CardReviewRecord,
  DeckRecord,
  FlashcardRecord,
} from '@/types/flashcardTree';
import {
  DEFAULT_HOTEL_SETTINGS,
  type HotelLocalStore,
  type HotelReviewHistoryItem,
  type HotelRoomId,
  type HotelSettings,
  hotelRoomToReviewStatus,
  isDominioCorrect,
} from '@/types/hotel';
import type { FlashcardDominio } from '@/types/flashcardMemory';

const LOCAL_STORE_KEY = 'hotel-dos-flashcards-store-v1';
const SETTINGS_KEY = 'hotel-dos-flashcards-settings-v1';
const HISTORY_KEY = 'hotel-dos-flashcards-history-v1';
const CARD_ROOMS_KEY = 'hotel-dos-flashcards-rooms-v1';

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptyHotelStore(): HotelLocalStore {
  return {
    version: 1,
    decks: [],
    flashcards: [],
    reviews: [],
    cardRooms: {},
    history: [],
    settings: { ...DEFAULT_HOTEL_SETTINGS },
  };
}

export function loadHotelLocalStore(): HotelLocalStore {
  if (typeof window === 'undefined') return createEmptyHotelStore();
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
    if (!raw) return createEmptyHotelStore();
    const parsed = JSON.parse(raw) as Partial<HotelLocalStore>;
    return {
      version: 1,
      decks: Array.isArray(parsed.decks) ? parsed.decks : [],
      flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
      cardRooms:
        parsed.cardRooms && typeof parsed.cardRooms === 'object'
          ? parsed.cardRooms
          : {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
      settings: {
        ...DEFAULT_HOTEL_SETTINGS,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return createEmptyHotelStore();
  }
}

export function saveHotelLocalStore(store: HotelLocalStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

export function loadHotelSettings(): HotelSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_HOTEL_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_HOTEL_SETTINGS };
    return { ...DEFAULT_HOTEL_SETTINGS, ...(JSON.parse(raw) as Partial<HotelSettings>) };
  } catch {
    return { ...DEFAULT_HOTEL_SETTINGS };
  }
}

export function saveHotelSettings(settings: HotelSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function loadHotelHistory(): HotelReviewHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HotelReviewHistoryItem[]) : [];
  } catch {
    return [];
  }
}

export function saveHotelHistory(history: HotelReviewHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Mantém os últimos 500 registros reais para evitar estourar cota local
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 500)));
  } catch {
    // Ignore quota errors
  }
}

export function loadHotelCardRooms(): Record<string, HotelRoomId> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CARD_ROOMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveHotelCardRooms(map: Record<string, HotelRoomId>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CARD_ROOMS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export function localCreateDeck(
  store: HotelLocalStore,
  input: { name: string; parent_id?: string | null; description?: string }
): { store: HotelLocalStore; created: DeckRecord } {
  const now = new Date().toISOString();
  const parentId = input.parent_id ?? null;
  const siblings = store.decks.filter((d) => d.parent_id === parentId);
  const created: DeckRecord = {
    id: createId('deck'),
    name: input.name.trim(),
    parent_id: parentId,
    description: (input.description ?? '').trim(),
    position: siblings.length,
    created_at: now,
    updated_at: now,
  };
  return {
    created,
    store: {
      ...store,
      decks: [...store.decks, created],
    },
  };
}

export function localUpdateDeck(
  store: HotelLocalStore,
  input: { id: string; name?: string; description?: string }
): HotelLocalStore {
  const now = new Date().toISOString();
  return {
    ...store,
    decks: store.decks.map((d) =>
      d.id === input.id
        ? {
            ...d,
            name: input.name !== undefined ? input.name.trim() : d.name,
            description:
              input.description !== undefined ? input.description.trim() : d.description,
            updated_at: now,
          }
        : d
    ),
  };
}

export function collectDeckBranchIds(decks: DeckRecord[], rootId: string): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const d of decks) {
      if (d.parent_id && result.has(d.parent_id) && !result.has(d.id)) {
        result.add(d.id);
        changed = true;
      }
    }
  }
  return result;
}

export function localDeleteDeck(store: HotelLocalStore, deckId: string): HotelLocalStore {
  const branchIds = collectDeckBranchIds(store.decks, deckId);
  const deletedCardIds = new Set(
    store.flashcards.filter((c) => branchIds.has(c.deck_id)).map((c) => c.id)
  );
  const nextCardRooms: Record<string, HotelRoomId> = {};
  for (const [cid, room] of Object.entries(store.cardRooms)) {
    if (!deletedCardIds.has(cid)) nextCardRooms[cid] = room;
  }

  return {
    ...store,
    decks: store.decks.filter((d) => !branchIds.has(d.id)),
    flashcards: store.flashcards.filter((c) => !branchIds.has(c.deck_id)),
    reviews: store.reviews.filter((r) => !deletedCardIds.has(r.card_id)),
    cardRooms: nextCardRooms,
    history: store.history.filter((h) => !deletedCardIds.has(h.cardId)),
  };
}

export function localCreateCard(
  store: HotelLocalStore,
  input: {
    deck_id: string;
    front: string;
    back: string;
    initialRoom?: HotelRoomId | null;
  }
): { store: HotelLocalStore; created: FlashcardRecord } {
  const now = new Date().toISOString();
  const created: FlashcardRecord = {
    id: createId('card'),
    deck_id: input.deck_id,
    front: input.front.trim(),
    back: input.back.trim(),
    classifications: [],
    created_at: now,
    updated_at: now,
  };
  const nextCardRooms = { ...store.cardRooms };
  if (input.initialRoom) {
    nextCardRooms[created.id] = input.initialRoom;
  }
  return {
    created,
    store: {
      ...store,
      flashcards: [...store.flashcards, created],
      cardRooms: nextCardRooms,
    },
  };
}

export function localUpdateCard(
  store: HotelLocalStore,
  input: {
    id: string;
    front?: string;
    back?: string;
    deck_id?: string;
    room?: HotelRoomId | 'checkin' | null;
  }
): HotelLocalStore {
  const now = new Date().toISOString();
  const nextCardRooms = { ...store.cardRooms };
  if (input.room === 'checkin') {
    delete nextCardRooms[input.id];
  } else if (input.room) {
    nextCardRooms[input.id] = input.room;
  }
  return {
    ...store,
    flashcards: store.flashcards.map((c) =>
      c.id === input.id
        ? {
            ...c,
            front: input.front !== undefined ? input.front.trim() : c.front,
            back: input.back !== undefined ? input.back.trim() : c.back,
            deck_id: input.deck_id !== undefined ? input.deck_id : c.deck_id,
            updated_at: now,
          }
        : c
    ),
    cardRooms: nextCardRooms,
  };
}

export function localDeleteCard(store: HotelLocalStore, cardId: string): HotelLocalStore {
  const nextCardRooms = { ...store.cardRooms };
  delete nextCardRooms[cardId];
  return {
    ...store,
    flashcards: store.flashcards.filter((c) => c.id !== cardId),
    reviews: store.reviews.filter((r) => r.card_id !== cardId),
    cardRooms: nextCardRooms,
    history: store.history.filter((h) => h.cardId !== cardId),
  };
}

export function localRecordHotelReview(
  store: HotelLocalStore,
  input: {
    card: FlashcardRecord;
    fromRoom: HotelRoomId | 'checkin';
    toRoom: HotelRoomId;
    dominio: FlashcardDominio;
    elapsedSeconds: number;
  }
): { store: HotelLocalStore; historyEntry: HotelReviewHistoryItem } {
  const now = new Date().toISOString();
  const isCorrect = isDominioCorrect(input.dominio);
  const { reviewStatus, confidence } = hotelRoomToReviewStatus(input.toRoom);

  const existingReview = store.reviews.find((r) => r.card_id === input.card.id);
  const entry = {
    reviewed_at: now,
    review_status: reviewStatus,
    confidence,
    outcome: isCorrect ? ('right' as const) : ('wrong' as const),
  };

  let nextReviews: CardReviewRecord[];
  if (existingReview) {
    nextReviews = store.reviews.map((r) =>
      r.card_id === input.card.id
        ? {
            ...r,
            review_status: reviewStatus,
            confidence,
            views_count: (r.views_count ?? 0) + 1,
            correct_count: (r.correct_count ?? 0) + (isCorrect ? 1 : 0),
            error_count: (r.error_count ?? 0) + (isCorrect ? 0 : 1),
            reviewed_at: now,
            response_history: [...(r.response_history ?? []), entry],
          }
        : r
    );
  } else {
    nextReviews = [
      ...store.reviews,
      {
        id: createId('rev'),
        card_id: input.card.id,
        review_status: reviewStatus,
        confidence,
        views_count: 1,
        correct_count: isCorrect ? 1 : 0,
        error_count: isCorrect ? 0 : 1,
        reviewed_at: now,
        response_history: [entry],
      },
    ];
  }

  const historyEntry: HotelReviewHistoryItem = {
    id: createId('hist'),
    cardId: input.card.id,
    deckId: input.card.deck_id,
    frontPreview: input.card.front.slice(0, 120),
    fromRoom: input.fromRoom,
    toRoom: input.toRoom,
    dominio: input.dominio,
    isCorrect,
    elapsedSeconds: Math.max(0, Math.round(input.elapsedSeconds)),
    reviewedAt: now,
  };

  return {
    historyEntry,
    store: {
      ...store,
      reviews: nextReviews,
      cardRooms: {
        ...store.cardRooms,
        [input.card.id]: input.toRoom,
      },
      history: [historyEntry, ...store.history].slice(0, 500),
    },
  };
}
