import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  CardReviewRecord,
  DeckRecord,
  FlashcardRecord,
  FlashcardTreeSnapshot,
  ReviewResponseEntry,
  ReviewStatus,
  TreeExportDeckNode,
  TreeExportPayload,
} from '@/types/flashcardTree';
import {
  collectSubtreeDeckIds,
  isDeckDescendantOrSelf,
  normalizeClassifications,
  sortDecks,
} from '@/lib/flashcardTreeEngine';
import {
  type FlashcardRichContent,
  normalizeRichContent,
  validateCardSideInput,
} from '@/types/flashcardContent';

interface LocalStoreData {
  decks: DeckRecord[];
  flashcards: FlashcardRecord[];
  reviews: CardReviewRecord[];
}

interface MinigamesMetaStore {
  classificationsByCardId: Record<string, string[]>;
  reviewsByCardId: Record<string, CardReviewRecord>;
}

const DATA_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), '.data');
const DATA_FILE = path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'flashcards-tree.json');
const TMP_DATA_FILE = path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'simuladosbb-flashcards-tree.json');
const META_CACHE_BLOCK_ID = 'flashcards_tree_meta_v1';

const globalForFlashcards = globalThis as typeof globalThis & {
  __flashcardTreeMemoryStore?: LocalStoreData;
  __flashcardMinigamesMeta?: MinigamesMetaStore;
};

let cachedHierarchicalReady: boolean | null = null;
let lastHierarchicalCheck = 0;
let cachedV3Ready: boolean | null = null;
let lastV3Check = 0;
let cachedMinigamesReady: boolean | null = null;
let lastMinigamesCheck = 0;

export function getServerSupabase(accessToken?: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes('placeholder')) return null;

  const trimmedToken = accessToken?.trim();
  return createClient(url, key, {
    auth: { persistSession: false },
    ...(trimmedToken && !process.env.SUPABASE_SERVICE_ROLE_KEY
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${trimmedToken}`,
            },
          },
        }
      : {}),
  });
}

export async function isSupabaseV3Ready(accessToken?: string): Promise<boolean> {
  const now = Date.now();
  if (cachedV3Ready !== null && now - lastV3Check < 15000) {
    return cachedV3Ready;
  }

  const sb = getServerSupabase(accessToken);
  if (!sb) {
    cachedV3Ready = false;
    lastV3Check = now;
    return false;
  }

  try {
    const [fpRes, fcRes] = await Promise.all([
      sb.from('flashcard_progress').select('user_id, card_id').limit(1),
      sb.from('flashcards').select('id, front_content, back_content').limit(1),
    ]);
    const ok = !fpRes.error && !fcRes.error;
    cachedV3Ready = ok;
    lastV3Check = now;
    return ok;
  } catch {
    cachedV3Ready = false;
    lastV3Check = now;
    return false;
  }
}

async function isSupabaseHierarchicalReady(accessToken?: string): Promise<boolean> {
  const now = Date.now();
  if (cachedHierarchicalReady !== null && now - lastHierarchicalCheck < 15000) {
    return cachedHierarchicalReady;
  }

  const sb = getServerSupabase(accessToken);
  if (!sb) {
    cachedHierarchicalReady = false;
    lastHierarchicalCheck = now;
    return false;
  }

  try {
    const [dRes, fRes] = await Promise.all([
      sb.from('decks').select('id, name, parent_id, description, position').limit(1),
      sb.from('flashcards').select('id, deck_id, front, back').limit(1),
    ]);

    const ok = !dRes.error && !fRes.error;
    cachedHierarchicalReady = ok;
    lastHierarchicalCheck = now;
    return ok;
  } catch {
    cachedHierarchicalReady = false;
    lastHierarchicalCheck = now;
    return false;
  }
}

async function isSupabaseMinigamesReady(accessToken?: string): Promise<boolean> {
  const now = Date.now();
  if (cachedMinigamesReady !== null && now - lastMinigamesCheck < 15000) {
    return cachedMinigamesReady;
  }

  const sb = getServerSupabase(accessToken);
  if (!sb) {
    cachedMinigamesReady = false;
    lastMinigamesCheck = now;
    return false;
  }

  try {
    const [subRes, topRes, dmRes, cmRes] = await Promise.all([
      sb.from('subjects').select('id').limit(1),
      sb.from('topics').select('id').limit(1),
      sb.from('deck_minigames').select('id').limit(1),
      sb.from('cards_minigames').select('id').limit(1),
    ]);

    const ok = !subRes.error && !topRes.error && !dmRes.error && !cmRes.error;
    cachedMinigamesReady = ok;
    lastMinigamesCheck = now;
    return ok;
  } catch {
    cachedMinigamesReady = false;
    lastMinigamesCheck = now;
    return false;
  }
}

async function fetchAllRows<T = Record<string, unknown>>(
  sb: SupabaseClient,
  table: string,
  selectCols = '*',
  orders: { col: string; ascending?: boolean }[] = []
): Promise<{ data: T[]; error: string | null }> {
  const pageSize = 1000;
  let from = 0;
  const all: T[] = [];

  while (true) {
    let query = sb.from(table).select(selectCols).range(from, from + pageSize - 1);
    for (const o of orders) {
      query = query.order(o.col, { ascending: o.ascending ?? true });
    }
    const { data, error } = await query;
    if (error) {
      return { data: all, error: error.message };
    }
    const batch = (data ?? []) as T[];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
    if (from >= 20000) break;
  }

  return { data: all, error: null };
}

function stripCardHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function loadMinigamesMeta(sb: SupabaseClient): Promise<MinigamesMetaStore> {
  const empty: MinigamesMetaStore = {
    classificationsByCardId: {},
    reviewsByCardId: {},
  };

  try {
    const { data, error } = await sb
      .from('notion_cache_blocos')
      .select('blocos')
      .eq('block_id', META_CACHE_BLOCK_ID)
      .maybeSingle();

    if (!error && data?.blocos && typeof data.blocos === 'object' && !Array.isArray(data.blocos)) {
      const b = data.blocos as Partial<MinigamesMetaStore>;
      const loaded: MinigamesMetaStore = {
        classificationsByCardId:
          b.classificationsByCardId && typeof b.classificationsByCardId === 'object'
            ? b.classificationsByCardId
            : {},
        reviewsByCardId:
          b.reviewsByCardId && typeof b.reviewsByCardId === 'object' ? b.reviewsByCardId : {},
      };
      globalForFlashcards.__flashcardMinigamesMeta = loaded;
      return loaded;
    }
  } catch {
    // Segue para cache em memória
  }

  return globalForFlashcards.__flashcardMinigamesMeta ?? empty;
}

async function saveMinigamesMeta(sb: SupabaseClient, meta: MinigamesMetaStore): Promise<void> {
  globalForFlashcards.__flashcardMinigamesMeta = meta;
  try {
    await sb.from('notion_cache_blocos').upsert(
      {
        block_id: META_CACHE_BLOCK_ID,
        blocos: meta,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'block_id' }
    );
  } catch {
    // Mantém em memória se tabela auxiliar falhar
  }
}

function makeDmgId(dmId: number | string, groupTitle: string): string {
  return `dmg_${dmId}::${encodeURIComponent(groupTitle)}`;
}

function parseDmgId(deckId: string): { dmId: number; groupTitle: string } | null {
  if (!deckId.startsWith('dmg_')) return null;
  const rest = deckId.slice(4);
  const sep = rest.indexOf('::');
  if (sep < 0) return null;
  const dmId = Number(rest.slice(0, sep));
  if (!Number.isFinite(dmId)) return null;
  try {
    return { dmId, groupTitle: decodeURIComponent(rest.slice(sep + 2)) };
  } catch {
    return { dmId, groupTitle: rest.slice(sep + 2) };
  }
}

interface RawCollectionRow {
  id: number;
  title: string;
  description?: string | null;
  created_at?: string;
}

interface RawSubjectRow {
  id: number;
  collection_id?: number | null;
  title: string;
  created_at?: string;
}

interface RawTopicRow {
  id: number;
  subject_id?: number | null;
  title: string;
  position?: number | null;
  created_at?: string;
}

interface RawDeckMinigameRow {
  id: number;
  topic_id?: number | null;
  title: string;
  description?: string | null;
  position?: number | null;
  created_at?: string;
}

interface RawCardMinigameRow {
  id: number;
  deck_minigame_id: number;
  title?: string | null;
  front?: string | null;
  back?: string | null;
  explanation?: string | null;
  position?: number | null;
  created_at?: string;
}

interface RawCardProgressRow {
  id: number;
  card_id: number;
  last_review_option_id: number;
  next_review_at?: string | null;
  reviews_count?: number | null;
  created_at?: string;
}

interface RawLegacyDeckRow {
  id: string | number;
  title?: string | null;
  description?: string | null;
  created_at?: string;
}

interface RawLegacyCardRow {
  id: string | number;
  deck_id: string | number;
  title?: string | null;
  front?: string | null;
  back?: string | null;
  explanation?: string | null;
  created_at?: string;
}

async function loadMinigamesSnapshot(sb: SupabaseClient): Promise<FlashcardTreeSnapshot> {
  const [colRes, subRes, topRes, dmRes, cmRes, cpRes, legacyDeckRes, legacyCardRes, meta] =
    await Promise.all([
      fetchAllRows<RawCollectionRow>(sb, 'collections', '*', [{ col: 'id', ascending: true }]),
      fetchAllRows<RawSubjectRow>(sb, 'subjects', '*', [{ col: 'id', ascending: true }]),
      fetchAllRows<RawTopicRow>(sb, 'topics', '*', [
        { col: 'position', ascending: true },
        { col: 'id', ascending: true },
      ]),
      fetchAllRows<RawDeckMinigameRow>(sb, 'deck_minigames', '*', [
        { col: 'position', ascending: true },
        { col: 'id', ascending: true },
      ]),
      fetchAllRows<RawCardMinigameRow>(sb, 'cards_minigames', '*', [
        { col: 'position', ascending: true },
        { col: 'id', ascending: true },
      ]),
      fetchAllRows<RawCardProgressRow>(sb, 'card_progress', '*', [
        { col: 'created_at', ascending: false },
      ]),
      fetchAllRows<RawLegacyDeckRow>(sb, 'decks', '*'),
      fetchAllRows<RawLegacyCardRow>(sb, 'cards', '*'),
      loadMinigamesMeta(sb),
    ]);

  const nowIso = new Date().toISOString();
  const decks: DeckRecord[] = [];
  const flashcards: FlashcardRecord[] = [];
  const deckIdSet = new Set<string>();

  const collections = colRes.data;
  const subjects = subRes.data;
  const topics = topRes.data;
  const deckMinigames = dmRes.data;
  const cardsMinigames = cmRes.data;

  // Mapeia quais subjects têm topics/cards para ordená-los primeiro
  const topicsBySubject = new Set<number>();
  for (const t of topics) {
    if (t.subject_id != null) topicsBySubject.add(t.subject_id);
  }

  for (let i = 0; i < collections.length; i++) {
    const col = collections[i];
    const id = `col_${col.id}`;
    deckIdSet.add(id);
    decks.push({
      id,
      name: (col.title || 'Coleção').trim(),
      parent_id: null,
      description: (col.description || '').trim(),
      position: i,
      created_at: col.created_at || nowIso,
      updated_at: col.created_at || nowIso,
    });
  }

  const orderedSubjects = [...subjects].sort((a, b) => {
    const aHas = topicsBySubject.has(a.id) ? 0 : 1;
    const bHas = topicsBySubject.has(b.id) ? 0 : 1;
    if (aHas !== bHas) return aHas - bHas;
    return a.id - b.id;
  });

  orderedSubjects.forEach((sub, idx) => {
    const id = `sub_${sub.id}`;
    const parentCandidate = sub.collection_id ? `col_${sub.collection_id}` : null;
    const parent_id = parentCandidate && deckIdSet.has(parentCandidate) ? parentCandidate : null;
    deckIdSet.add(id);
    decks.push({
      id,
      name: (sub.title || 'Matéria').trim(),
      parent_id,
      description: '',
      position: idx,
      created_at: sub.created_at || nowIso,
      updated_at: sub.created_at || nowIso,
    });
  });

  topics.forEach((top, idx) => {
    const id = `top_${top.id}`;
    const parentCandidate = top.subject_id ? `sub_${top.subject_id}` : null;
    const parent_id = parentCandidate && deckIdSet.has(parentCandidate) ? parentCandidate : null;
    deckIdSet.add(id);
    decks.push({
      id,
      name: (top.title || 'Tópico').trim(),
      parent_id,
      description: '',
      position: typeof top.position === 'number' ? top.position : idx,
      created_at: top.created_at || nowIso,
      updated_at: top.created_at || nowIso,
    });
  });

  // Descobre grupos de título dentro de cada deck_minigame
  const titlesByDmId = new Map<number, string[]>();
  for (const c of cardsMinigames) {
    const t = (c.title || '').trim();
    if (!t) continue;
    const list = titlesByDmId.get(c.deck_minigame_id) ?? [];
    if (!list.includes(t)) list.push(t);
    titlesByDmId.set(c.deck_minigame_id, list);
  }

  const multiGroupDmIds = new Set<number>();

  deckMinigames.forEach((dm, idx) => {
    const id = `dm_${dm.id}`;
    const parentCandidate = dm.topic_id ? `top_${dm.topic_id}` : null;
    const parent_id = parentCandidate && deckIdSet.has(parentCandidate) ? parentCandidate : null;
    deckIdSet.add(id);
    decks.push({
      id,
      name: (dm.title || 'Deck').trim(),
      parent_id,
      description: (dm.description || '').trim(),
      position: typeof dm.position === 'number' ? dm.position : idx,
      created_at: dm.created_at || nowIso,
      updated_at: dm.created_at || nowIso,
    });

    const groupTitles = titlesByDmId.get(dm.id) ?? [];
    if (groupTitles.length > 1) {
      multiGroupDmIds.add(dm.id);
      groupTitles.forEach((gTitle, gIdx) => {
        const subDeckId = makeDmgId(dm.id, gTitle);
        deckIdSet.add(subDeckId);
        decks.push({
          id: subDeckId,
          name: gTitle,
          parent_id: id,
          description: '',
          position: gIdx,
          created_at: dm.created_at || nowIso,
          updated_at: dm.created_at || nowIso,
        });
      });
    }
  });

  // Se existirem cards/decks pessoais na tabela `decks`/`cards` (protegidos por RLS do usuário), inclui também
  if (!legacyDeckRes.error && legacyDeckRes.data.length > 0) {
    legacyDeckRes.data.forEach((ld, idx) => {
      const id = `ld_${ld.id}`;
      if (!deckIdSet.has(id)) {
        deckIdSet.add(id);
        decks.push({
          id,
          name: (ld.title || 'Deck').trim(),
          parent_id: null,
          description: (ld.description || '').trim(),
          position: collections.length + idx,
          created_at: ld.created_at || nowIso,
          updated_at: ld.created_at || nowIso,
        });
      }
    });
  }

  // Garante deck fallback se houver cards órfãos
  const ensureOrphanDeck = (): string => {
    const orphanId = 'dm_orphan';
    if (!deckIdSet.has(orphanId)) {
      deckIdSet.add(orphanId);
      decks.push({
        id: orphanId,
        name: 'Cards Importados',
        parent_id: collections[0] ? `col_${collections[0].id}` : null,
        description: '',
        position: 999,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }
    return orphanId;
  };

  for (const c of cardsMinigames) {
    const cardId = `cm_${c.id}`;
    const rawTitle = (c.title || '').trim();
    let targetDeckId = `dm_${c.deck_minigame_id}`;
    if (multiGroupDmIds.has(c.deck_minigame_id) && rawTitle) {
      targetDeckId = makeDmgId(c.deck_minigame_id, rawTitle);
    }
    if (!deckIdSet.has(targetDeckId)) {
      targetDeckId = ensureOrphanDeck();
    }

    const cleanFront = stripCardHtml(c.front) || stripCardHtml(c.title) || `Card #${c.id}`;
    const cleanBack = stripCardHtml(c.back) || '';
    const cleanExp = stripCardHtml(c.explanation);
    const fullBack =
      cleanExp && !cleanBack.toLowerCase().includes(cleanExp.toLowerCase())
        ? `${cleanBack}${cleanBack ? '\n\n💡 ' : ''}${cleanExp}`
        : cleanBack || cleanExp || 'Sem resposta';

    flashcards.push({
      id: cardId,
      deck_id: targetDeckId,
      front: cleanFront,
      back: fullBack,
      classifications: normalizeClassifications(meta.classificationsByCardId[cardId]),
      created_at: c.created_at || nowIso,
      updated_at: c.created_at || nowIso,
    });
  }

  if (!legacyCardRes.error && legacyCardRes.data.length > 0) {
    for (const lc of legacyCardRes.data) {
      const cardId = `lc_${lc.id}`;
      let targetDeckId = `ld_${lc.deck_id}`;
      if (!deckIdSet.has(targetDeckId)) {
        targetDeckId = ensureOrphanDeck();
      }
      const cleanFront = stripCardHtml(lc.front) || stripCardHtml(lc.title) || `Card #${lc.id}`;
      const cleanBack = stripCardHtml(lc.back) || '';
      const cleanExp = stripCardHtml(lc.explanation);
      const fullBack =
        cleanExp && !cleanBack.toLowerCase().includes(cleanExp.toLowerCase())
          ? `${cleanBack}${cleanBack ? '\n\n💡 ' : ''}${cleanExp}`
          : cleanBack || cleanExp || 'Sem resposta';

      flashcards.push({
        id: cardId,
        deck_id: targetDeckId,
        front: cleanFront,
        back: fullBack,
        classifications: normalizeClassifications(meta.classificationsByCardId[cardId]),
        created_at: lc.created_at || nowIso,
        updated_at: lc.created_at || nowIso,
      });
    }
  }

  // Constrói histórico de revisões combinando `card_progress` + `meta.reviewsByCardId`
  const reviewsByCardId = new Map<string, CardReviewRecord>();

  if (!cpRes.error) {
    for (const cp of cpRes.data) {
      const cardKey = `cm_${cp.card_id}`;
      if (reviewsByCardId.has(cardKey)) continue;
      const opt = Math.max(1, Math.min(4, Number(cp.last_review_option_id) || 1));
      const reviewStatus: ReviewStatus =
        opt >= 4 ? 'mastered' : opt >= 2 ? 'reviewing' : 'learning';
      const isWrong = opt <= 1;
      const views = Math.max(1, Number(cp.reviews_count) || 1);
      const reviewedAt = cp.created_at || nowIso;

      reviewsByCardId.set(cardKey, {
        id: `cp_${cp.id}`,
        card_id: cardKey,
        review_status: reviewStatus,
        confidence: opt,
        views_count: views,
        correct_count: isWrong ? 0 : views,
        error_count: isWrong ? 1 : 0,
        reviewed_at: reviewedAt,
        response_history: [
          {
            reviewed_at: reviewedAt,
            review_status: reviewStatus,
            confidence: opt,
            outcome: isWrong ? 'wrong' : 'right',
          },
        ],
      });
    }
  }

  for (const [cardKey, metaRev] of Object.entries(meta.reviewsByCardId)) {
    if (metaRev && typeof metaRev === 'object') {
      reviewsByCardId.set(cardKey, metaRev);
    }
  }

  return {
    decks: sortDecks(decks),
    flashcards,
    reviews: Array.from(reviewsByCardId.values()),
    storageBackend: 'supabase',
  };
}

async function resolveMinigamesTargetDeckId(
  sb: SupabaseClient,
  deckId: string
): Promise<{ dmId: number; title?: string }> {
  const dmg = parseDmgId(deckId);
  if (dmg) {
    return { dmId: dmg.dmId, title: dmg.groupTitle };
  }

  if (deckId.startsWith('dm_')) {
    const dmId = Number(deckId.slice(3));
    if (Number.isFinite(dmId)) {
      const { data: firstCard } = await sb
        .from('cards_minigames')
        .select('title')
        .eq('deck_minigame_id', dmId)
        .limit(1)
        .maybeSingle();
      return { dmId, title: firstCard?.title || undefined };
    }
  }

  if (deckId.startsWith('top_')) {
    const topId = Number(deckId.slice(4));
    const { data: existingDm } = await sb
      .from('deck_minigames')
      .select('id, title')
      .eq('topic_id', topId)
      .limit(1)
      .maybeSingle();
    if (existingDm?.id) return { dmId: existingDm.id, title: existingDm.title };

    const { data: top } = await sb.from('topics').select('title').eq('id', topId).maybeSingle();
    const { data: created, error } = await sb
      .from('deck_minigames')
      .insert({ topic_id: topId, title: top?.title || 'Deck Geral', position: 0 })
      .select('id, title')
      .single();
    if (error || !created) throw new StoreValidationError(error?.message || 'Erro ao criar deck.', 400);
    return { dmId: created.id, title: created.title };
  }

  if (deckId.startsWith('sub_')) {
    const subId = Number(deckId.slice(4));
    const { data: existingTop } = await sb
      .from('topics')
      .select('id, title')
      .eq('subject_id', subId)
      .limit(1)
      .maybeSingle();
    let topId = existingTop?.id as number | undefined;
    if (!topId) {
      const { data: sub } = await sb.from('subjects').select('title').eq('id', subId).maybeSingle();
      const { data: createdTop, error } = await sb
        .from('topics')
        .insert({ subject_id: subId, title: sub?.title || 'Geral', position: 0 })
        .select('id')
        .single();
      if (error || !createdTop) throw new StoreValidationError(error?.message || 'Erro ao criar tópico.', 400);
      topId = createdTop.id;
    }
    return resolveMinigamesTargetDeckId(sb, `top_${topId}`);
  }

  if (deckId.startsWith('col_')) {
    const colId = Number(deckId.slice(4));
    const { data: existingSub } = await sb
      .from('subjects')
      .select('id')
      .eq('collection_id', colId)
      .limit(1)
      .maybeSingle();
    let subId = existingSub?.id as number | undefined;
    if (!subId) {
      const { data: createdSub, error } = await sb
        .from('subjects')
        .insert({ collection_id: colId, title: 'Geral' })
        .select('id')
        .single();
      if (error || !createdSub) throw new StoreValidationError(error?.message || 'Erro ao criar matéria.', 400);
      subId = createdSub.id;
    }
    return resolveMinigamesTargetDeckId(sb, `sub_${subId}`);
  }

  throw new StoreValidationError('Deck de destino inválido ou não encontrado.', 404);
}

async function tryReadJsonFile(filePath: string): Promise<LocalStoreData | null> {
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    if (Array.isArray(parsed.decks) && Array.isArray(parsed.flashcards)) {
      return {
        decks: parsed.decks,
        flashcards: parsed.flashcards,
        reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
      };
    }
  } catch {
    // Arquivo não existe ou sem permissão — segue fallback
  }
  return null;
}

async function tryWriteJsonFile(filePath: string, data: LocalStoreData): Promise<boolean> {
  try {
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(/*turbopackIgnore: true*/ filePath), { recursive: true });
    const tmpFile = `${filePath}.tmp`;
    await fs.writeFile(/*turbopackIgnore: true*/ tmpFile, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ filePath);
    return true;
  } catch {
    return false;
  }
}

async function readLocalStore(): Promise<LocalStoreData> {
  if (globalForFlashcards.__flashcardTreeMemoryStore) {
    return globalForFlashcards.__flashcardTreeMemoryStore;
  }

  const fromPrimary = await tryReadJsonFile(DATA_FILE);
  if (fromPrimary) {
    globalForFlashcards.__flashcardTreeMemoryStore = fromPrimary;
    return fromPrimary;
  }

  const fromTmp = await tryReadJsonFile(TMP_DATA_FILE);
  if (fromTmp) {
    globalForFlashcards.__flashcardTreeMemoryStore = fromTmp;
    return fromTmp;
  }

  const empty: LocalStoreData = {
    decks: [],
    flashcards: [],
    reviews: [],
  };
  globalForFlashcards.__flashcardTreeMemoryStore = empty;
  return empty;
}

async function writeLocalStore(data: LocalStoreData): Promise<void> {
  globalForFlashcards.__flashcardTreeMemoryStore = data;
  const wrotePrimary = await tryWriteJsonFile(DATA_FILE, data);
  if (!wrotePrimary) {
    await tryWriteJsonFile(TMP_DATA_FILE, data);
  }
}

export class StoreValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// READ SNAPSHOT
// ──────────────────────────────────────────────────────────────────────────────

export async function getTreeSnapshot(
  accessToken?: string,
  userId?: string
): Promise<FlashcardTreeSnapshot> {
  const useHierarchical = await isSupabaseHierarchicalReady(accessToken);
  if (useHierarchical) {
    const sb = getServerSupabase(accessToken)!;
    const useV3 = await isSupabaseV3Ready(accessToken);

    const [dRes, fRes] = await Promise.all([
      fetchAllRows<DeckRecord>(sb, 'decks', '*', [
        { col: 'position', ascending: true },
        { col: 'created_at', ascending: true },
      ]),
      fetchAllRows<
        FlashcardRecord & {
          dominio_atual?: string | null;
          estado_memoria?: string | null;
          ultima_revisao_valida?: string | null;
          total_revisoes_validas?: number;
          total_erros?: number;
          total_brancos?: number;
          total_esforco?: number;
          total_tranquilo?: number;
          total_dominado?: number;
        }
      >(sb, 'flashcards', '*', [{ col: 'created_at', ascending: true }]),
    ]);

    if (!dRes.error && !fRes.error) {
      const normalizedFlashcards: FlashcardRecord[] = fRes.data.map((f) => ({
        id: f.id,
        deck_id: f.deck_id,
        front: f.front,
        back: f.back,
        front_content: normalizeRichContent(f.front_content, f.front),
        back_content: normalizeRichContent(f.back_content, f.back),
        topic: typeof f.topic === 'string' ? f.topic : null,
        classifications: normalizeClassifications(f.classifications),
        created_at: f.created_at,
        updated_at: f.updated_at,
      }));

      const buildReviewFromStats = (stats: {
        card_id: string;
        dominio_atual?: string | null;
        ultima_revisao_valida?: string | null;
        total_revisoes_validas?: number;
        total_erros?: number;
        total_brancos?: number;
        total_esforco?: number;
        total_tranquilo?: number;
        total_dominado?: number;
        updated_at: string;
      }): CardReviewRecord | null => {
        const total = Number(stats.total_revisoes_validas || 0);
        if (total <= 0 && !stats.ultima_revisao_valida) return null;
        const errors = Number(stats.total_erros || 0) + Number(stats.total_brancos || 0);
        const correct =
          Number(stats.total_esforco || 0) +
          Number(stats.total_tranquilo || 0) +
          Number(stats.total_dominado || 0);
        const dom = stats.dominio_atual;
        const reviewStatus: ReviewStatus =
          dom === 'DOMINADO'
            ? 'mastered'
            : dom === 'TRANQUILO' || dom === 'ESFORCO'
            ? 'reviewing'
            : dom === 'ERREI' || dom === 'BRANCO'
            ? 'learning'
            : 'new';
        const confidence =
          dom === 'DOMINADO' ? 4 : dom === 'TRANQUILO' ? 3 : dom === 'ESFORCO' ? 2 : 1;
        return {
          id: `v3_${stats.card_id}`,
          card_id: stats.card_id,
          review_status: reviewStatus,
          confidence,
          views_count: total,
          correct_count: correct,
          error_count: errors,
          reviewed_at: stats.ultima_revisao_valida || stats.updated_at,
          response_history: [],
        };
      };

      const reviews: CardReviewRecord[] = [];
      if (useV3) {
        let pQuery = sb.from('flashcard_progress').select('*');
        if (userId) pQuery = pQuery.eq('user_id', userId);
        const { data: progressRows, error: pErr } = await pQuery;
        if (!pErr && Array.isArray(progressRows)) {
          for (const p of progressRows) {
            const built = buildReviewFromStats({
              card_id: String(p.card_id),
              dominio_atual: p.dominio_atual as string | null,
              ultima_revisao_valida: p.ultima_revisao_valida as string | null,
              total_revisoes_validas: Number(p.total_revisoes_validas || 0),
              total_erros: Number(p.total_erros || 0),
              total_brancos: Number(p.total_brancos || 0),
              total_esforco: Number(p.total_esforco || 0),
              total_tranquilo: Number(p.total_tranquilo || 0),
              total_dominado: Number(p.total_dominado || 0),
              updated_at: String(p.updated_at || ''),
            });
            if (built) reviews.push(built);
          }
        }
      } else {
        for (const f of fRes.data) {
          const built = buildReviewFromStats({
            card_id: f.id,
            dominio_atual: f.dominio_atual,
            ultima_revisao_valida: f.ultima_revisao_valida,
            total_revisoes_validas: f.total_revisoes_validas,
            total_erros: f.total_erros,
            total_brancos: f.total_brancos,
            total_esforco: f.total_esforco,
            total_tranquilo: f.total_tranquilo,
            total_dominado: f.total_dominado,
            updated_at: f.updated_at,
          });
          if (built) reviews.push(built);
        }
      }

      return {
        decks: dRes.data,
        flashcards: normalizedFlashcards,
        reviews,
        storageBackend: 'supabase',
      };
    }
  }

  const useMinigames = await isSupabaseMinigamesReady(accessToken);
  if (useMinigames) {
    const sb = getServerSupabase(accessToken)!;
    return loadMinigamesSnapshot(sb);
  }

  const local = await readLocalStore();
  return {
    decks: sortDecks(local.decks),
    flashcards: local.flashcards,
    reviews: local.reviews,
    storageBackend: 'local-file',
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// DECK CRUD & HIERARCHY OPS
// ──────────────────────────────────────────────────────────────────────────────

export async function createDeck(
  input: {
    name: string;
    parent_id?: string | null;
    description?: string;
    position?: number;
  },
  accessToken?: string
): Promise<{ snapshot: FlashcardTreeSnapshot; createdId: string }> {
  const name = (input.name || '').trim();
  if (!name) throw new StoreValidationError('O nome do deck é obrigatório.');

  const parentId = input.parent_id || null;
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const description = (input.description || '').trim();

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (parentId) {
      const { data: parent } = await sb.from('decks').select('id').eq('id', parentId).maybeSingle();
      if (!parent) throw new StoreValidationError('Deck pai não encontrado.', 404);
    }

    let position = input.position;
    if (position === undefined) {
      const q = parentId
        ? sb.from('decks').select('position').eq('parent_id', parentId)
        : sb.from('decks').select('position').is('parent_id', null);
      const { data: siblings } = await q;
      position = (siblings ?? []).reduce((m, r) => Math.max(m, (r.position ?? -1) + 1), 0);
    }

    const { error } = await sb.from('decks').insert({
      id,
      name,
      parent_id: parentId,
      description,
      position,
      created_at: now,
      updated_at: now,
    });
    if (error) throw new StoreValidationError(error.message, 500);
    return { snapshot: await getTreeSnapshot(accessToken), createdId: id };
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (!parentId) {
      const { data, error } = await sb
        .from('collections')
        .insert({ title: name, description: description || null })
        .select('id')
        .single();
      if (error || !data) throw new StoreValidationError(error?.message || 'Erro ao criar coleção.', 400);
      return { snapshot: await getTreeSnapshot(accessToken), createdId: `col_${data.id}` };
    }
    if (parentId.startsWith('col_')) {
      const colId = Number(parentId.slice(4));
      const { data, error } = await sb
        .from('subjects')
        .insert({ collection_id: colId, title: name })
        .select('id')
        .single();
      if (error || !data) throw new StoreValidationError(error?.message || 'Erro ao criar matéria.', 400);
      return { snapshot: await getTreeSnapshot(accessToken), createdId: `sub_${data.id}` };
    }
    if (parentId.startsWith('sub_')) {
      const subId = Number(parentId.slice(4));
      const { data, error } = await sb
        .from('topics')
        .insert({ subject_id: subId, title: name, position: input.position ?? 0 })
        .select('id')
        .single();
      if (error || !data) throw new StoreValidationError(error?.message || 'Erro ao criar tópico.', 400);
      return { snapshot: await getTreeSnapshot(accessToken), createdId: `top_${data.id}` };
    }
    if (parentId.startsWith('top_')) {
      const topId = Number(parentId.slice(4));
      const { data, error } = await sb
        .from('deck_minigames')
        .insert({
          topic_id: topId,
          title: name,
          description: description || null,
          position: input.position ?? 0,
        })
        .select('id')
        .single();
      if (error || !data) throw new StoreValidationError(error?.message || 'Erro ao criar deck.', 400);
      return { snapshot: await getTreeSnapshot(accessToken), createdId: `dm_${data.id}` };
    }
    if (parentId.startsWith('dm_')) {
      const dmId = Number(parentId.slice(3));
      const { data: parentDm } = await sb
        .from('deck_minigames')
        .select('topic_id')
        .eq('id', dmId)
        .maybeSingle();
      const { data, error } = await sb
        .from('deck_minigames')
        .insert({
          topic_id: parentDm?.topic_id ?? null,
          title: name,
          description: description || null,
          position: input.position ?? 0,
        })
        .select('id')
        .single();
      if (error || !data) throw new StoreValidationError(error?.message || 'Erro ao criar subdeck.', 400);
      return { snapshot: await getTreeSnapshot(accessToken), createdId: `dm_${data.id}` };
    }
    throw new StoreValidationError('Não é possível criar um subdeck neste nível.');
  }

  const store = await readLocalStore();
  if (parentId && !store.decks.some((d) => d.id === parentId)) {
    throw new StoreValidationError('Deck pai não encontrado.', 404);
  }
  const siblings = store.decks.filter((d) => d.parent_id === parentId);
  const position =
    input.position ?? siblings.reduce((maxPos, d) => Math.max(maxPos, d.position + 1), 0);

  store.decks.push({
    id,
    name,
    parent_id: parentId,
    description,
    position,
    created_at: now,
    updated_at: now,
  });
  await writeLocalStore(store);
  return { snapshot: await getTreeSnapshot(accessToken), createdId: id };
}

export async function updateDeck(
  input: {
    id: string;
    name?: string;
    description?: string;
  },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  const now = new Date().toISOString();

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const patch: Partial<DeckRecord> = { updated_at: now };
    if (input.name !== undefined) {
      const trimmed = input.name.trim();
      if (!trimmed) throw new StoreValidationError('O nome do deck não pode ficar vazio.');
      patch.name = trimmed;
    }
    if (input.description !== undefined) {
      patch.description = input.description.trim();
    }
    const { error } = await sb.from('decks').update(patch).eq('id', input.id);
    if (error) throw new StoreValidationError(error.message, 500);
    return getTreeSnapshot(accessToken);
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const trimmedName = input.name !== undefined ? input.name.trim() : undefined;
    if (input.name !== undefined && !trimmedName) {
      throw new StoreValidationError('O nome do deck não pode ficar vazio.');
    }

    if (input.id.startsWith('col_')) {
      const colId = Number(input.id.slice(4));
      const { error } = await sb
        .from('collections')
        .update({
          ...(trimmedName !== undefined ? { title: trimmedName } : {}),
          ...(input.description !== undefined ? { description: input.description.trim() || null } : {}),
        })
        .eq('id', colId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    if (input.id.startsWith('sub_')) {
      const subId = Number(input.id.slice(4));
      if (trimmedName !== undefined) {
        const { error } = await sb.from('subjects').update({ title: trimmedName }).eq('id', subId);
        if (error) throw new StoreValidationError(error.message, 400);
      }
      return getTreeSnapshot(accessToken);
    }
    if (input.id.startsWith('top_')) {
      const topId = Number(input.id.slice(4));
      if (trimmedName !== undefined) {
        const { error } = await sb.from('topics').update({ title: trimmedName }).eq('id', topId);
        if (error) throw new StoreValidationError(error.message, 400);
      }
      return getTreeSnapshot(accessToken);
    }
    if (input.id.startsWith('dm_')) {
      const dmId = Number(input.id.slice(3));
      const { error } = await sb
        .from('deck_minigames')
        .update({
          ...(trimmedName !== undefined ? { title: trimmedName } : {}),
          ...(input.description !== undefined ? { description: input.description.trim() || null } : {}),
        })
        .eq('id', dmId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    const dmg = parseDmgId(input.id);
    if (dmg && trimmedName !== undefined) {
      const { error } = await sb
        .from('cards_minigames')
        .update({ title: trimmedName })
        .eq('deck_minigame_id', dmg.dmId)
        .eq('title', dmg.groupTitle);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    throw new StoreValidationError('Deck não encontrado.', 404);
  }

  const store = await readLocalStore();
  const deck = store.decks.find((d) => d.id === input.id);
  if (!deck) throw new StoreValidationError('Deck não encontrado.', 404);

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed) throw new StoreValidationError('O nome do deck não pode ficar vazio.');
    deck.name = trimmed;
  }
  if (input.description !== undefined) {
    deck.description = input.description.trim();
  }
  deck.updated_at = now;

  await writeLocalStore(store);
  return getTreeSnapshot(accessToken);
}

export async function moveDeck(
  input: {
    id: string;
    target_parent_id: string | null;
    target_position?: number;
  },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  const targetParentId = input.target_parent_id || null;
  const snapshot = await getTreeSnapshot(accessToken);

  const movingDeck = snapshot.decks.find((d) => d.id === input.id);
  if (!movingDeck) throw new StoreValidationError('Deck de origem não encontrado.', 404);

  if (targetParentId && !snapshot.decks.some((d) => d.id === targetParentId)) {
    throw new StoreValidationError('Deck de destino não encontrado.', 404);
  }

  if (isDeckDescendantOrSelf(snapshot.decks, targetParentId, input.id)) {
    throw new StoreValidationError(
      'Operação bloqueada: um deck não pode ser movido para dentro de si mesmo ou de seus próprios subdecks.'
    );
  }

  const now = new Date().toISOString();
  const targetSiblings = sortDecks(
    snapshot.decks.filter((d) => d.parent_id === targetParentId && d.id !== input.id)
  );
  const insertAt = Math.max(
    0,
    Math.min(input.target_position ?? targetSiblings.length, targetSiblings.length)
  );
  targetSiblings.splice(insertAt, 0, { ...movingDeck, parent_id: targetParentId });

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const { error: moveErr } = await sb
      .from('decks')
      .update({ parent_id: targetParentId, position: insertAt, updated_at: now })
      .eq('id', input.id);
    if (moveErr) throw new StoreValidationError(moveErr.message, 400);

    await Promise.all(
      targetSiblings.map((sib, idx) => sb.from('decks').update({ position: idx }).eq('id', sib.id))
    );
    return getTreeSnapshot(accessToken);
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (input.id.startsWith('dm_') && targetParentId?.startsWith('top_')) {
      const dmId = Number(input.id.slice(3));
      const topId = Number(targetParentId.slice(4));
      const { error } = await sb.from('deck_minigames').update({ topic_id: topId }).eq('id', dmId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    if (input.id.startsWith('top_') && targetParentId?.startsWith('sub_')) {
      const topId = Number(input.id.slice(4));
      const subId = Number(targetParentId.slice(4));
      const { error } = await sb.from('topics').update({ subject_id: subId }).eq('id', topId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    if (input.id.startsWith('sub_') && targetParentId?.startsWith('col_')) {
      const subId = Number(input.id.slice(4));
      const colId = Number(targetParentId.slice(4));
      const { error } = await sb.from('subjects').update({ collection_id: colId }).eq('id', subId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    throw new StoreValidationError(
      'Nesta estrutura, só é possível mover Matéria → Coleção, Tópico → Matéria ou Deck → Tópico.'
    );
  }

  const store = await readLocalStore();
  const targetInStore = store.decks.find((d) => d.id === input.id);
  if (targetInStore) {
    targetInStore.parent_id = targetParentId;
    targetInStore.updated_at = now;
  }
  targetSiblings.forEach((sib, idx) => {
    const found = store.decks.find((d) => d.id === sib.id);
    if (found) found.position = idx;
  });

  await writeLocalStore(store);
  return getTreeSnapshot(accessToken);
}

export async function reorderDecks(
  input: {
    parent_id: string | null;
    ordered_ids: string[];
  },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  const now = new Date().toISOString();

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    await Promise.all(
      input.ordered_ids.map((id, idx) =>
        sb.from('decks').update({ position: idx, updated_at: now }).eq('id', id)
      )
    );
    return getTreeSnapshot(accessToken);
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    await Promise.all(
      input.ordered_ids.map(async (id, idx) => {
        if (id.startsWith('top_')) {
          await sb.from('topics').update({ position: idx }).eq('id', Number(id.slice(4)));
        } else if (id.startsWith('dm_')) {
          await sb.from('deck_minigames').update({ position: idx }).eq('id', Number(id.slice(3)));
        }
      })
    );
    return getTreeSnapshot(accessToken);
  }

  const store = await readLocalStore();
  input.ordered_ids.forEach((id, idx) => {
    const found = store.decks.find(
      (d) => d.id === id && d.parent_id === (input.parent_id || null)
    );
    if (found) {
      found.position = idx;
      found.updated_at = now;
    }
  });
  await writeLocalStore(store);
  return getTreeSnapshot(accessToken);
}

export async function duplicateDeckSubtree(
  input: {
    id: string;
    target_parent_id?: string | null;
  },
  accessToken?: string
): Promise<{ snapshot: FlashcardTreeSnapshot; duplicatedRootId: string }> {
  const snapshot = await getTreeSnapshot(accessToken);
  const sourceDeck = snapshot.decks.find((d) => d.id === input.id);
  if (!sourceDeck) throw new StoreValidationError('Deck não encontrado para duplicação.', 404);

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (sourceDeck.id.startsWith('dm_') && sourceDeck.parent_id?.startsWith('top_')) {
      const origDmId = Number(sourceDeck.id.slice(3));
      const topId = Number(sourceDeck.parent_id.slice(4));
      const { data: createdDm, error } = await sb
        .from('deck_minigames')
        .insert({
          topic_id: topId,
          title: `${sourceDeck.name} (Cópia)`,
          description: sourceDeck.description || null,
          position: sourceDeck.position + 1,
        })
        .select('id')
        .single();
      if (error || !createdDm) {
        throw new StoreValidationError(error?.message || 'Erro ao duplicar deck.', 400);
      }

      const origCards = snapshot.flashcards.filter(
        (c) => c.deck_id === sourceDeck.id || c.deck_id.startsWith(`dmg_${origDmId}::`)
      );
      if (origCards.length > 0) {
        await sb.from('cards_minigames').insert(
          origCards.map((c, idx) => ({
            deck_minigame_id: createdDm.id,
            title: `${sourceDeck.name} (Cópia)`,
            front: c.front,
            back: c.back,
            position: idx + 1,
          }))
        );
      }
      return { snapshot: await getTreeSnapshot(accessToken), duplicatedRootId: `dm_${createdDm.id}` };
    }
    throw new StoreValidationError('A duplicação neste formato está disponível para decks finais.');
  }

  const destinationParentId =
    input.target_parent_id !== undefined ? input.target_parent_id : sourceDeck.parent_id;

  if (destinationParentId && isDeckDescendantOrSelf(snapshot.decks, destinationParentId, sourceDeck.id)) {
    throw new StoreValidationError(
      'Não é possível duplicar um deck diretamente dentro de um de seus próprios descendentes.'
    );
  }

  const now = new Date().toISOString();
  const newDecks: DeckRecord[] = [];
  const newCards: FlashcardRecord[] = [];

  const siblingsCount = snapshot.decks.filter((d) => d.parent_id === destinationParentId).length;

  function cloneBranch(
    original: DeckRecord,
    newParentId: string | null,
    pos: number,
    isRoot: boolean
  ): string {
    const newId = crypto.randomUUID();
    newDecks.push({
      id: newId,
      name: isRoot ? `${original.name} (Cópia)` : original.name,
      parent_id: newParentId,
      description: original.description,
      position: pos,
      created_at: now,
      updated_at: now,
    });

    const originalCards = snapshot.flashcards.filter((c) => c.deck_id === original.id);
    for (const card of originalCards) {
      newCards.push({
        id: crypto.randomUUID(),
        deck_id: newId,
        front: card.front,
        back: card.back,
        classifications: normalizeClassifications(card.classifications),
        created_at: now,
        updated_at: now,
      });
    }

    const children = sortDecks(snapshot.decks.filter((d) => d.parent_id === original.id));
    children.forEach((child, idx) => cloneBranch(child, newId, idx, false));
    return newId;
  }

  const duplicatedRootId = cloneBranch(sourceDeck, destinationParentId ?? null, siblingsCount, true);

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (newDecks.length > 0) {
      const { error: dErr } = await sb.from('decks').insert(newDecks);
      if (dErr) throw new StoreValidationError(dErr.message, 500);
    }
    if (newCards.length > 0) {
      const { error: cErr } = await sb.from('flashcards').insert(newCards);
      if (cErr) throw new StoreValidationError(cErr.message, 500);
    }
    return { snapshot: await getTreeSnapshot(accessToken), duplicatedRootId };
  }

  const store = await readLocalStore();
  store.decks.push(...newDecks);
  store.flashcards.push(...newCards);
  await writeLocalStore(store);
  return { snapshot: await getTreeSnapshot(accessToken), duplicatedRootId };
}

export async function deleteDeck(
  input: {
    id: string;
    mode: 'cascade' | 'promote_children';
  },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  const snapshot = await getTreeSnapshot(accessToken);
  const target = snapshot.decks.find((d) => d.id === input.id);
  if (!target) throw new StoreValidationError('Deck não encontrado.', 404);

  const now = new Date().toISOString();

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (target.id.startsWith('dm_')) {
      const dmId = Number(target.id.slice(3));
      await sb.from('cards_minigames').delete().eq('deck_minigame_id', dmId);
      const { error } = await sb.from('deck_minigames').delete().eq('id', dmId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    const dmg = parseDmgId(target.id);
    if (dmg) {
      const { error } = await sb
        .from('cards_minigames')
        .delete()
        .eq('deck_minigame_id', dmg.dmId)
        .eq('title', dmg.groupTitle);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    if (target.id.startsWith('top_')) {
      const topId = Number(target.id.slice(4));
      const { data: dms } = await sb.from('deck_minigames').select('id').eq('topic_id', topId);
      const dmIds = (dms ?? []).map((d) => d.id);
      if (dmIds.length > 0) {
        await sb.from('cards_minigames').delete().in('deck_minigame_id', dmIds);
        await sb.from('deck_minigames').delete().in('id', dmIds);
      }
      const { error } = await sb.from('topics').delete().eq('id', topId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    if (target.id.startsWith('sub_')) {
      const subId = Number(target.id.slice(4));
      const { data: tops } = await sb.from('topics').select('id').eq('subject_id', subId);
      for (const top of tops ?? []) {
        await deleteDeck({ id: `top_${top.id}`, mode: 'cascade' }, accessToken);
      }
      const { error } = await sb.from('subjects').delete().eq('id', subId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    if (target.id.startsWith('col_')) {
      const colId = Number(target.id.slice(4));
      const { data: subs } = await sb.from('subjects').select('id').eq('collection_id', colId);
      for (const sub of subs ?? []) {
        await deleteDeck({ id: `sub_${sub.id}`, mode: 'cascade' }, accessToken);
      }
      const { error } = await sb.from('collections').delete().eq('id', colId);
      if (error) throw new StoreValidationError(error.message, 400);
      return getTreeSnapshot(accessToken);
    }
    throw new StoreValidationError('Deck não encontrado para exclusão.', 404);
  }

  if (input.mode === 'promote_children') {
    const fallbackParent = target.parent_id;
    const directChildren = snapshot.decks.filter((d) => d.parent_id === target.id);
    const directCards = snapshot.flashcards.filter((c) => c.deck_id === target.id);

    if (fallbackParent === null && directCards.length > 0) {
      throw new StoreValidationError(
        'Um deck raiz com flashcards próprios não pode promover cards para fora de um deck. Exclua em cascata ou mova os cards antes.'
      );
    }

    if (await isSupabaseHierarchicalReady(accessToken)) {
      const sb = getServerSupabase(accessToken)!;
      if (directChildren.length > 0) {
        await sb
          .from('decks')
          .update({ parent_id: fallbackParent, updated_at: now })
          .eq('parent_id', target.id);
      }
      if (fallbackParent && directCards.length > 0) {
        await sb
          .from('flashcards')
          .update({ deck_id: fallbackParent, updated_at: now })
          .eq('deck_id', target.id);
      }
      const { error } = await sb.from('decks').delete().eq('id', target.id);
      if (error) throw new StoreValidationError(error.message, 500);
      return getTreeSnapshot(accessToken);
    }

    const store = await readLocalStore();
    for (const d of store.decks) {
      if (d.parent_id === target.id) {
        d.parent_id = fallbackParent;
        d.updated_at = now;
      }
    }
    if (fallbackParent) {
      for (const c of store.flashcards) {
        if (c.deck_id === target.id) {
          c.deck_id = fallbackParent;
          c.updated_at = now;
        }
      }
    }
    store.decks = store.decks.filter((d) => d.id !== target.id);
    await writeLocalStore(store);
    return getTreeSnapshot(accessToken);
  }

  const subtreeIds = new Set(collectSubtreeDeckIds(snapshot.decks, target.id));

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const { error } = await sb.from('decks').delete().eq('id', target.id);
    if (error) throw new StoreValidationError(error.message, 500);
    return getTreeSnapshot(accessToken);
  }

  const store = await readLocalStore();
  const removedCardIds = new Set(
    store.flashcards.filter((c) => subtreeIds.has(c.deck_id)).map((c) => c.id)
  );
  store.decks = store.decks.filter((d) => !subtreeIds.has(d.id));
  store.flashcards = store.flashcards.filter((c) => !subtreeIds.has(c.deck_id));
  store.reviews = store.reviews.filter((r) => !removedCardIds.has(r.card_id));
  await writeLocalStore(store);
  return getTreeSnapshot(accessToken);
}

// ──────────────────────────────────────────────────────────────────────────────
// FLASHCARDS CRUD & BATCH OPS
// ──────────────────────────────────────────────────────────────────────────────

export async function createCard(
  input: {
    deck_id: string;
    front?: string;
    back?: string;
    front_content?: FlashcardRichContent | null;
    back_content?: FlashcardRichContent | null;
    topic?: string | null;
    classifications?: string[];
  },
  accessToken?: string,
  userId?: string
): Promise<{ snapshot: FlashcardTreeSnapshot; createdId: string }> {
  let frontSide: { text: string; content: FlashcardRichContent };
  let backSide: { text: string; content: FlashcardRichContent };
  try {
    frontSide = validateCardSideInput({
      text: input.front,
      content: input.front_content,
      sideLabel: 'Frente',
    });
    backSide = validateCardSideInput({
      text: input.back,
      content: input.back_content,
      sideLabel: 'Verso',
    });
  } catch (err) {
    throw new StoreValidationError(
      err instanceof Error ? err.message : 'Frente e verso do flashcard são obrigatórios.'
    );
  }

  const front = frontSide.text;
  const back = backSide.text;
  const topic = typeof input.topic === 'string' && input.topic.trim() ? input.topic.trim() : null;
  const classifications = normalizeClassifications(input.classifications);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const baseRow: Record<string, unknown> = {
      id,
      ...(userId ? { user_id: userId } : {}),
      deck_id: input.deck_id,
      front,
      back,
      front_content: frontSide.content,
      back_content: backSide.content,
      topic,
      classifications,
      created_at: now,
      updated_at: now,
    };

    let { error } = await sb.from('flashcards').insert(baseRow);
    if (error && /(front_content|back_content|topic|classifications|user_id)/i.test(error.message)) {
      const retryRow: Record<string, unknown> = {
        id,
        deck_id: input.deck_id,
        front,
        back,
        created_at: now,
        updated_at: now,
      };
      if (!/classifications/i.test(error.message)) retryRow.classifications = classifications;
      if (userId && !/user_id/i.test(error.message)) retryRow.user_id = userId;
      const retry = await sb.from('flashcards').insert(retryRow);
      error = retry.error;
    }
    if (error) throw new StoreValidationError(error.message, 500);
    return { snapshot: await getTreeSnapshot(accessToken, userId), createdId: id };
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const { dmId, title } = await resolveMinigamesTargetDeckId(sb, input.deck_id);
    const { data, error } = await sb
      .from('cards_minigames')
      .insert({
        deck_minigame_id: dmId,
        title: title || 'Flashcards',
        front,
        back,
        position: 999,
      })
      .select('id')
      .single();
    if (error || !data) throw new StoreValidationError(error?.message || 'Erro ao criar card.', 400);

    const createdId = `cm_${data.id}`;
    if (classifications.length > 0) {
      const meta = await loadMinigamesMeta(sb);
      meta.classificationsByCardId[createdId] = classifications;
      await saveMinigamesMeta(sb, meta);
    }
    return { snapshot: await getTreeSnapshot(accessToken, userId), createdId };
  }

  const store = await readLocalStore();
  if (!store.decks.some((d) => d.id === input.deck_id)) {
    throw new StoreValidationError('Deck de destino não encontrado.', 404);
  }
  store.flashcards.push({
    id,
    deck_id: input.deck_id,
    front,
    back,
    front_content: frontSide.content,
    back_content: backSide.content,
    topic,
    classifications,
    created_at: now,
    updated_at: now,
  });
  await writeLocalStore(store);
  return { snapshot: await getTreeSnapshot(accessToken, userId), createdId: id };
}

export async function updateCard(
  input: {
    id: string;
    front?: string;
    back?: string;
    front_content?: FlashcardRichContent | null;
    back_content?: FlashcardRichContent | null;
    topic?: string | null;
    deck_id?: string;
    classifications?: string[];
  },
  accessToken?: string,
  userId?: string
): Promise<FlashcardTreeSnapshot> {
  const now = new Date().toISOString();

  let frontUpdate: { text: string; content: FlashcardRichContent } | null = null;
  let backUpdate: { text: string; content: FlashcardRichContent } | null = null;

  try {
    if (input.front !== undefined || input.front_content !== undefined) {
      frontUpdate = validateCardSideInput({
        text: input.front,
        content: input.front_content,
        sideLabel: 'Frente',
      });
    }
    if (input.back !== undefined || input.back_content !== undefined) {
      backUpdate = validateCardSideInput({
        text: input.back,
        content: input.back_content,
        sideLabel: 'Verso',
      });
    }
  } catch (err) {
    throw new StoreValidationError(
      err instanceof Error ? err.message : 'Conteúdo inválido no flashcard.'
    );
  }

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const patch: Record<string, unknown> = { updated_at: now };
    if (frontUpdate) {
      patch.front = frontUpdate.text;
      patch.front_content = frontUpdate.content;
    }
    if (backUpdate) {
      patch.back = backUpdate.text;
      patch.back_content = backUpdate.content;
    }
    if (input.topic !== undefined) {
      patch.topic = typeof input.topic === 'string' && input.topic.trim() ? input.topic.trim() : null;
    }
    if (input.deck_id !== undefined) patch.deck_id = input.deck_id;
    if (input.classifications !== undefined) {
      patch.classifications = normalizeClassifications(input.classifications);
    }

    let { error } = await sb.from('flashcards').update(patch).eq('id', input.id);
    if (error && /(front_content|back_content|topic|classifications)/i.test(error.message)) {
      const fallbackPatch = { ...patch };
      if (/front_content/i.test(error.message)) delete fallbackPatch.front_content;
      if (/back_content/i.test(error.message)) delete fallbackPatch.back_content;
      if (/topic/i.test(error.message)) delete fallbackPatch.topic;
      if (/classifications/i.test(error.message)) delete fallbackPatch.classifications;
      const retry = await sb.from('flashcards').update(fallbackPatch).eq('id', input.id);
      error = retry.error;
    }
    if (error) throw new StoreValidationError(error.message, 500);
    return getTreeSnapshot(accessToken, userId);
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (input.id.startsWith('cm_')) {
      const cmId = Number(input.id.slice(3));
      const patch: Record<string, unknown> = {};
      if (input.front !== undefined) {
        const f = input.front.trim();
        if (!f) throw new StoreValidationError('A frente do card não pode ficar vazia.');
        patch.front = f;
      }
      if (input.back !== undefined) {
        const b = input.back.trim();
        if (!b) throw new StoreValidationError('O verso do card não pode ficar vazio.');
        patch.back = b;
        patch.explanation = null;
      }
      if (input.deck_id !== undefined) {
        const target = await resolveMinigamesTargetDeckId(sb, input.deck_id);
        patch.deck_minigame_id = target.dmId;
        if (target.title) patch.title = target.title;
      }
      if (Object.keys(patch).length > 0) {
        const { error } = await sb.from('cards_minigames').update(patch).eq('id', cmId);
        if (error) throw new StoreValidationError(error.message, 400);
      }
      if (input.classifications !== undefined) {
        const meta = await loadMinigamesMeta(sb);
        meta.classificationsByCardId[input.id] = normalizeClassifications(input.classifications);
        await saveMinigamesMeta(sb, meta);
      }
      return getTreeSnapshot(accessToken);
    }
    if (input.id.startsWith('lc_')) {
      const lcId = input.id.slice(3);
      const patch: Record<string, unknown> = {};
      if (input.front !== undefined) patch.front = input.front.trim();
      if (input.back !== undefined) patch.back = input.back.trim();
      if (Object.keys(patch).length > 0) {
        const { error } = await sb.from('cards').update(patch).eq('id', lcId);
        if (error) throw new StoreValidationError(error.message, 400);
      }
      if (input.classifications !== undefined) {
        const meta = await loadMinigamesMeta(sb);
        meta.classificationsByCardId[input.id] = normalizeClassifications(input.classifications);
        await saveMinigamesMeta(sb, meta);
      }
      return getTreeSnapshot(accessToken);
    }
    throw new StoreValidationError('Flashcard não encontrado.', 404);
  }

  const store = await readLocalStore();
  const card = store.flashcards.find((c) => c.id === input.id);
  if (!card) throw new StoreValidationError('Flashcard não encontrado.', 404);

  if (frontUpdate) {
    card.front = frontUpdate.text;
    card.front_content = frontUpdate.content;
  }
  if (backUpdate) {
    card.back = backUpdate.text;
    card.back_content = backUpdate.content;
  }
  if (input.topic !== undefined) {
    card.topic = typeof input.topic === 'string' && input.topic.trim() ? input.topic.trim() : null;
  }
  if (input.deck_id !== undefined) {
    if (!store.decks.some((d) => d.id === input.deck_id)) {
      throw new StoreValidationError('Deck de destino não encontrado.', 404);
    }
    card.deck_id = input.deck_id;
  }
  if (input.classifications !== undefined) {
    card.classifications = normalizeClassifications(input.classifications);
  }
  card.updated_at = now;
  await writeLocalStore(store);
  return getTreeSnapshot(accessToken, userId);
}

export async function updateCardClassifications(
  input: {
    card_id: string;
    classifications: string[];
  },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  return updateCard(
    {
      id: input.card_id,
      classifications: normalizeClassifications(input.classifications),
    },
    accessToken
  );
}

export async function moveCards(
  input: {
    card_ids: string[];
    target_deck_id: string;
  },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  if (!input.card_ids.length) throw new StoreValidationError('Nenhum card selecionado.');
  const now = new Date().toISOString();
  const idSet = new Set(input.card_ids);

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const { error } = await sb
      .from('flashcards')
      .update({ deck_id: input.target_deck_id, updated_at: now })
      .in('id', input.card_ids);
    if (error) throw new StoreValidationError(error.message, 500);
    return getTreeSnapshot(accessToken);
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const target = await resolveMinigamesTargetDeckId(sb, input.target_deck_id);
    const cmIds = input.card_ids
      .filter((id) => id.startsWith('cm_'))
      .map((id) => Number(id.slice(3)))
      .filter((n) => Number.isFinite(n));
    if (cmIds.length > 0) {
      const { error } = await sb
        .from('cards_minigames')
        .update({
          deck_minigame_id: target.dmId,
          ...(target.title ? { title: target.title } : {}),
        })
        .in('id', cmIds);
      if (error) throw new StoreValidationError(error.message, 400);
    }
    return getTreeSnapshot(accessToken);
  }

  const store = await readLocalStore();
  if (!store.decks.some((d) => d.id === input.target_deck_id)) {
    throw new StoreValidationError('Deck de destino não encontrado.', 404);
  }
  for (const card of store.flashcards) {
    if (idSet.has(card.id)) {
      card.deck_id = input.target_deck_id;
      card.updated_at = now;
    }
  }
  await writeLocalStore(store);
  return getTreeSnapshot(accessToken);
}

export async function deleteCards(
  input: { card_ids: string[] },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  if (!input.card_ids.length) throw new StoreValidationError('Nenhum card selecionado.');
  const idSet = new Set(input.card_ids);

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const { error } = await sb.from('flashcards').delete().in('id', input.card_ids);
    if (error) throw new StoreValidationError(error.message, 500);
    return getTreeSnapshot(accessToken);
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const cmIds = input.card_ids
      .filter((id) => id.startsWith('cm_'))
      .map((id) => Number(id.slice(3)))
      .filter((n) => Number.isFinite(n));
    if (cmIds.length > 0) {
      const { error } = await sb.from('cards_minigames').delete().in('id', cmIds);
      if (error) throw new StoreValidationError(error.message, 400);
    }
    const lcIds = input.card_ids.filter((id) => id.startsWith('lc_')).map((id) => id.slice(3));
    if (lcIds.length > 0) {
      const { error } = await sb.from('cards').delete().in('id', lcIds);
      if (error) throw new StoreValidationError(error.message, 400);
    }
    return getTreeSnapshot(accessToken);
  }

  const store = await readLocalStore();
  store.flashcards = store.flashcards.filter((c) => !idSet.has(c.id));
  store.reviews = store.reviews.filter((r) => !idSet.has(r.card_id));
  await writeLocalStore(store);
  return getTreeSnapshot(accessToken);
}

// ──────────────────────────────────────────────────────────────────────────────
// REVIEWS (CARD_REVIEWS / CARD_PROGRESS + META)
// ──────────────────────────────────────────────────────────────────────────────

export async function recordCardReview(
  input: {
    card_id: string;
    review_status: ReviewStatus;
    confidence: number;
    dominio?: 'ERREI' | 'BRANCO' | 'ESFORCO' | 'TRANQUILO' | 'DOMINADO';
    clearGrave?: boolean;
  },
  accessToken?: string,
  userId?: string
): Promise<{
  snapshot: FlashcardTreeSnapshot;
  memorySummary: import('@/types/flashcardMemory').FlashcardMemorySummary | null;
}> {
  const now = new Date().toISOString();
  const confidence = Math.max(0, Math.min(4, Math.round(input.confidence)));
  const dom =
    input.dominio ??
    (confidence >= 4
      ? 'DOMINADO'
      : confidence === 3
      ? 'TRANQUILO'
      : confidence === 2
      ? 'ESFORCO'
      : 'ERREI');
  const estado =
    dom === 'DOMINADO'
      ? 'DOMINADO'
      : dom === 'TRANQUILO'
      ? 'ESTAVEL'
      : dom === 'ESFORCO'
      ? 'FRACO'
      : 'CRITICO';
  const isWrong =
    dom === 'ERREI' || dom === 'BRANCO' || confidence <= 1 || input.review_status === 'learning';
  const entry: ReviewResponseEntry = {
    reviewed_at: now,
    review_status: input.review_status,
    confidence,
    outcome: isWrong ? 'wrong' : 'right',
  };

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const { buildMemorySummary } = await import('@/lib/flashcardMemoryEngine');

    // v3: grava EXCLUSIVAMENTE em flashcard_progress (sem alterar flashcards.updated_at)
    if (userId && (await isSupabaseV3Ready(accessToken))) {
      const { data: prev } = await sb
        .from('flashcard_progress')
        .select(
          'estado_grave, grave_desde, grave_motivo, grave_resolvido_em, grave_recuperacoes, total_revisoes_validas, total_erros, total_brancos, total_esforco, total_tranquilo, total_dominado, pausado'
        )
        .eq('user_id', userId)
        .eq('card_id', input.card_id)
        .maybeSingle();

      const nextErros = Number(prev?.total_erros || 0) + (dom === 'ERREI' ? 1 : 0);
      const nextBrancos = Number(prev?.total_brancos || 0) + (dom === 'BRANCO' ? 1 : 0);
      const nextEsforco = Number(prev?.total_esforco || 0) + (dom === 'ESFORCO' ? 1 : 0);
      const nextTranquilo = Number(prev?.total_tranquilo || 0) + (dom === 'TRANQUILO' ? 1 : 0);
      const nextDominado = Number(prev?.total_dominado || 0) + (dom === 'DOMINADO' ? 1 : 0);
      const nextTotal = nextErros + nextBrancos + nextEsforco + nextTranquilo + nextDominado;
      const prevGrave = Boolean(prev?.estado_grave);
      const nextGrave = input.clearGrave ? false : prevGrave;
      const nextGraveDesde = input.clearGrave
        ? null
        : ((prev?.grave_desde ?? null) as string | null);
      const nextGraveMotivo = input.clearGrave
        ? null
        : ((prev?.grave_motivo ?? null) as string | null);
      const nextGraveResolvidoEm =
        input.clearGrave && prevGrave
          ? now
          : ((prev?.grave_resolvido_em ?? null) as string | null);
      const nextGraveRecuperacoes =
        dom === 'ERREI' || dom === 'BRANCO' || dom === 'ESFORCO'
          ? 0
          : Number(prev?.grave_recuperacoes || 0);
      const nextPausado = Boolean(prev?.pausado);

      await sb.from('flashcard_progress').upsert(
        {
          user_id: userId,
          card_id: input.card_id,
          dominio_atual: dom,
          estado_memoria: estado,
          estado_grave: nextGrave,
          grave_desde: nextGraveDesde,
          grave_motivo: nextGraveMotivo,
          grave_resolvido_em: nextGraveResolvidoEm,
          ultima_revisao_valida: now,
          total_revisoes_validas: nextTotal,
          total_erros: nextErros,
          total_brancos: nextBrancos,
          total_esforco: nextEsforco,
          total_tranquilo: nextTranquilo,
          total_dominado: nextDominado,
          grave_recuperacoes: nextGraveRecuperacoes,
          pausado: nextPausado,
          updated_at: now,
        },
        { onConflict: 'user_id,card_id' }
      );

      const memorySummary = buildMemorySummary({
        card_id: input.card_id,
        dominio_atual: dom,
        estado_memoria: estado,
        estado_grave: nextGrave,
        grave_desde: nextGraveDesde,
        grave_motivo: nextGraveMotivo,
        grave_recuperacoes: nextGraveRecuperacoes,
        grave_resolvido_em: nextGraveResolvidoEm,
        ultima_revisao_valida: now,
        total_revisoes_validas: nextTotal,
        total_erros: nextErros,
        total_brancos: nextBrancos,
        total_esforco: nextEsforco,
        total_tranquilo: nextTranquilo,
        total_dominado: nextDominado,
        ativo: !nextPausado,
        updated_at: now,
      });

      return {
        snapshot: await getTreeSnapshot(accessToken, userId),
        memorySummary,
      };
    }

    // Fallback v2 (enquanto migration v3 ainda não foi rodada no Supabase)
    const { data: cardRow } = await sb
      .from('flashcards')
      .select(
        'estado_grave, grave_desde, grave_motivo, grave_resolvido_em, grave_recuperacoes, total_revisoes_validas, total_erros, total_brancos, total_esforco, total_tranquilo, total_dominado, ativo'
      )
      .eq('id', input.card_id)
      .maybeSingle();

    let memorySummary: import('@/types/flashcardMemory').FlashcardMemorySummary | null = null;
    if (cardRow) {
      const nextErros = Number(cardRow.total_erros || 0) + (dom === 'ERREI' ? 1 : 0);
      const nextBrancos = Number(cardRow.total_brancos || 0) + (dom === 'BRANCO' ? 1 : 0);
      const nextEsforco = Number(cardRow.total_esforco || 0) + (dom === 'ESFORCO' ? 1 : 0);
      const nextTranquilo = Number(cardRow.total_tranquilo || 0) + (dom === 'TRANQUILO' ? 1 : 0);
      const nextDominado = Number(cardRow.total_dominado || 0) + (dom === 'DOMINADO' ? 1 : 0);
      const nextTotal = nextErros + nextBrancos + nextEsforco + nextTranquilo + nextDominado;
      const prevGrave = Boolean(cardRow.estado_grave);
      const nextGrave = input.clearGrave ? false : prevGrave;
      const nextGraveDesde = input.clearGrave
        ? null
        : ((cardRow.grave_desde ?? null) as string | null);
      const nextGraveMotivo = input.clearGrave
        ? null
        : ((cardRow.grave_motivo ?? null) as string | null);
      const nextGraveResolvidoEm =
        input.clearGrave && prevGrave
          ? now
          : ((cardRow.grave_resolvido_em ?? null) as string | null);
      const nextGraveRecuperacoes =
        dom === 'ERREI' || dom === 'BRANCO' || dom === 'ESFORCO'
          ? 0
          : Number(cardRow.grave_recuperacoes || 0);
      const nextAtivo = cardRow.ativo !== false;

      await sb
        .from('flashcards')
        .update({
          dominio_atual: dom,
          estado_memoria: estado,
          estado_grave: nextGrave,
          grave_desde: nextGraveDesde,
          grave_motivo: nextGraveMotivo,
          grave_resolvido_em: nextGraveResolvidoEm,
          grave_recuperacoes: nextGraveRecuperacoes,
          ultima_revisao_valida: now,
          total_revisoes_validas: nextTotal,
          total_erros: nextErros,
          total_brancos: nextBrancos,
          total_esforco: nextEsforco,
          total_tranquilo: nextTranquilo,
          total_dominado: nextDominado,
          updated_at: now,
        })
        .eq('id', input.card_id);

      memorySummary = buildMemorySummary({
        card_id: input.card_id,
        dominio_atual: dom,
        estado_memoria: estado,
        estado_grave: nextGrave,
        grave_desde: nextGraveDesde,
        grave_motivo: nextGraveMotivo,
        grave_recuperacoes: nextGraveRecuperacoes,
        grave_resolvido_em: nextGraveResolvidoEm,
        ultima_revisao_valida: now,
        total_revisoes_validas: nextTotal,
        total_erros: nextErros,
        total_brancos: nextBrancos,
        total_esforco: nextEsforco,
        total_tranquilo: nextTranquilo,
        total_dominado: nextDominado,
        ativo: nextAtivo,
        updated_at: now,
      });
    }
    return {
      snapshot: await getTreeSnapshot(accessToken, userId),
      memorySummary,
    };
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const meta = await loadMinigamesMeta(sb);
    const existing = meta.reviewsByCardId[input.card_id];

    if (existing) {
      const prevViews =
        typeof existing.views_count === 'number'
          ? existing.views_count
          : existing.response_history.length;
      const prevCorrect =
        typeof existing.correct_count === 'number'
          ? existing.correct_count
          : existing.response_history.filter((h) => h.outcome !== 'wrong' && h.confidence > 1)
              .length;
      const prevError =
        typeof existing.error_count === 'number'
          ? existing.error_count
          : existing.response_history.filter((h) => h.outcome === 'wrong' || h.confidence <= 1)
              .length;

      meta.reviewsByCardId[input.card_id] = {
        ...existing,
        review_status: input.review_status,
        confidence,
        views_count: prevViews + 1,
        correct_count: prevCorrect + (isWrong ? 0 : 1),
        error_count: prevError + (isWrong ? 1 : 0),
        reviewed_at: now,
        response_history: [...existing.response_history.slice(-199), entry],
      };
    } else {
      meta.reviewsByCardId[input.card_id] = {
        id: crypto.randomUUID(),
        card_id: input.card_id,
        review_status: input.review_status,
        confidence,
        views_count: 1,
        correct_count: isWrong ? 0 : 1,
        error_count: isWrong ? 1 : 0,
        reviewed_at: now,
        response_history: [entry],
      };
    }

    if (input.card_id.startsWith('cm_')) {
      const numericId = Number(input.card_id.slice(3));
      if (Number.isFinite(numericId)) {
        const optionId = Math.max(1, Math.min(4, confidence || 1));
        const nextReviewAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        try {
          const { data: existingCp } = await sb
            .from('card_progress')
            .select('id, reviews_count')
            .eq('card_id', numericId)
            .maybeSingle();
          if (existingCp?.id) {
            await sb
              .from('card_progress')
              .update({
                last_review_option_id: optionId,
                next_review_at: nextReviewAt,
                reviews_count: (Number(existingCp.reviews_count) || 0) + 1,
              })
              .eq('id', existingCp.id);
          } else {
            await sb.from('card_progress').insert({
              card_id: numericId,
              last_review_option_id: optionId,
              next_review_at: nextReviewAt,
              reviews_count: 1,
            });
          }
        } catch {
          // Silencioso — meta já foi salva
        }
      }
    }

    await saveMinigamesMeta(sb, meta);
    let memorySummary: import('@/types/flashcardMemory').FlashcardMemorySummary | null = null;
    if (userId) {
      const { syncLocalMemoryReview } = await import('@/lib/flashcardMemoryStore');
      memorySummary = await syncLocalMemoryReview({
        userId,
        cardId: input.card_id,
        dominio: dom,
        clearGrave: input.clearGrave,
        nowIso: now,
      });
    }
    return {
      snapshot: await getTreeSnapshot(accessToken),
      memorySummary,
    };
  }

  const store = await readLocalStore();
  const existing = store.reviews.find((r) => r.card_id === input.card_id);
  if (existing) {
    const prevViews =
      typeof existing.views_count === 'number'
        ? existing.views_count
        : existing.response_history.length;
    const prevCorrect =
      typeof existing.correct_count === 'number'
        ? existing.correct_count
        : existing.response_history.filter((h) => h.outcome !== 'wrong' && h.confidence > 1).length;
    const prevError =
      typeof existing.error_count === 'number'
        ? existing.error_count
        : existing.response_history.filter((h) => h.outcome === 'wrong' || h.confidence <= 1)
            .length;

    existing.review_status = input.review_status;
    existing.confidence = confidence;
    existing.views_count = prevViews + 1;
    existing.correct_count = prevCorrect + (isWrong ? 0 : 1);
    existing.error_count = prevError + (isWrong ? 1 : 0);
    existing.reviewed_at = now;
    existing.response_history = [...existing.response_history.slice(-199), entry];
  } else {
    store.reviews.push({
      id: crypto.randomUUID(),
      card_id: input.card_id,
      review_status: input.review_status,
      confidence,
      views_count: 1,
      correct_count: isWrong ? 0 : 1,
      error_count: isWrong ? 1 : 0,
      reviewed_at: now,
      response_history: [entry],
    });
  }
  await writeLocalStore(store);

  let memorySummary: import('@/types/flashcardMemory').FlashcardMemorySummary | null = null;
  if (userId) {
    const { syncLocalMemoryReview } = await import('@/lib/flashcardMemoryStore');
    memorySummary = await syncLocalMemoryReview({
      userId,
      cardId: input.card_id,
      dominio: dom,
      clearGrave: input.clearGrave,
      nowIso: now,
    });
  }
  return {
    snapshot: await getTreeSnapshot(accessToken, userId),
    memorySummary,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// IMPORT / EXPORT / SEED EXAMPLES
// ──────────────────────────────────────────────────────────────────────────────

export async function importTreeStructure(
  input: {
    payload: TreeExportPayload;
    target_parent_id?: string | null;
  },
  accessToken?: string,
  userId?: string
): Promise<FlashcardTreeSnapshot> {
  if (!input.payload || !Array.isArray(input.payload.decks)) {
    throw new StoreValidationError('Formato JSON inválido. Esperado campo "decks" em array.');
  }

  const snapshot = await getTreeSnapshot(accessToken, userId);
  const parentId = input.target_parent_id || null;
  if (parentId && !snapshot.decks.some((d) => d.id === parentId)) {
    throw new StoreValidationError('Deck de destino para importação não encontrado.', 404);
  }

  if (await isSupabaseMinigamesReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    const importNode = async (
      node: TreeExportDeckNode,
      curParentId: string | null,
      pos: number
    ) => {
      const created = await createDeck(
        {
          name: (node.name || '').trim() || 'Deck Importado',
          description: node.description || '',
          parent_id: curParentId,
          position: pos,
        },
        accessToken
      );

      if (Array.isArray(node.cards) && node.cards.length > 0) {
        const { dmId, title } = await resolveMinigamesTargetDeckId(sb, created.createdId);
        const rows = node.cards
          .map((c, idx) => ({
            deck_minigame_id: dmId,
            title: title || node.name || 'Flashcards',
            front: (c.front || '').trim(),
            back: (c.back || '').trim(),
            position: idx + 1,
          }))
          .filter((r) => r.front && r.back);
        if (rows.length > 0) {
          const { error } = await sb.from('cards_minigames').insert(rows);
          if (error) throw new StoreValidationError(error.message, 400);
        }
      }

      if (Array.isArray(node.children)) {
        for (let i = 0; i < node.children.length; i++) {
          await importNode(node.children[i], created.createdId, i);
        }
      }
    };

    for (let i = 0; i < input.payload.decks.length; i++) {
      await importNode(input.payload.decks[i], parentId, i);
    }
    return getTreeSnapshot(accessToken, userId);
  }

  const now = new Date().toISOString();
  const decksToInsert: DeckRecord[] = [];
  const cardsToInsert: FlashcardRecord[] = [];
  const startPos = snapshot.decks.filter((d) => d.parent_id === parentId).length;

  function walkImport(node: TreeExportDeckNode, curParentId: string | null, pos: number) {
    const deckId = crypto.randomUUID();
    const deckName = (node.name || '').trim() || 'Deck Importado';
    decksToInsert.push({
      id: deckId,
      name: deckName,
      parent_id: curParentId,
      description: (node.description || '').trim(),
      position: pos,
      created_at: now,
      updated_at: now,
    });

    if (Array.isArray(node.cards)) {
      for (const c of node.cards) {
        try {
          const frontSide = validateCardSideInput({
            text: c.front,
            content: c.front_content,
            sideLabel: 'Frente',
          });
          const backSide = validateCardSideInput({
            text: c.back,
            content: c.back_content,
            sideLabel: 'Verso',
          });
          cardsToInsert.push({
            id: crypto.randomUUID(),
            deck_id: deckId,
            front: frontSide.text,
            back: backSide.text,
            front_content: frontSide.content,
            back_content: backSide.content,
            topic: typeof c.topic === 'string' && c.topic.trim() ? c.topic.trim() : null,
            classifications: normalizeClassifications(c.classifications),
            created_at: now,
            updated_at: now,
          });
        } catch {
          // Ignora card vazio inválido no JSON importado
        }
      }
    }

    if (Array.isArray(node.children)) {
      node.children.forEach((child, idx) => walkImport(child, deckId, idx));
    }
  }

  input.payload.decks.forEach((rootNode, idx) => walkImport(rootNode, parentId, startPos + idx));

  if (await isSupabaseHierarchicalReady(accessToken)) {
    const sb = getServerSupabase(accessToken)!;
    if (decksToInsert.length > 0) {
      await sb.from('decks').insert(
        decksToInsert.map((d) => (userId ? { ...d, user_id: userId } : d))
      );
    }
    if (cardsToInsert.length > 0) {
      const payload = cardsToInsert.map((c) => (userId ? { ...c, user_id: userId } : c));
      const { error } = await sb.from('flashcards').insert(payload);
      if (error && /(front_content|back_content|topic|user_id)/i.test(error.message)) {
        const legacyPayload = cardsToInsert.map((c) => ({
          id: c.id,
          deck_id: c.deck_id,
          front: c.front,
          back: c.back,
          classifications: c.classifications ?? [],
          created_at: c.created_at,
          updated_at: c.updated_at,
        }));
        await sb.from('flashcards').insert(legacyPayload);
      }
    }
    return getTreeSnapshot(accessToken, userId);
  }

  const store = await readLocalStore();
  store.decks.push(...decksToInsert);
  store.flashcards.push(...cardsToInsert);
  await writeLocalStore(store);
  return getTreeSnapshot(accessToken, userId);
}

export async function syncLocalSnapshot(
  input: {
    snapshot?: Partial<FlashcardTreeSnapshot>;
  },
  accessToken?: string
): Promise<FlashcardTreeSnapshot> {
  if (
    (await isSupabaseHierarchicalReady(accessToken)) ||
    (await isSupabaseMinigamesReady(accessToken))
  ) {
    return getTreeSnapshot(accessToken);
  }

  const current = await readLocalStore();
  if (current.decks.length === 0 && input.snapshot && Array.isArray(input.snapshot.decks)) {
    const restored: LocalStoreData = {
      decks: input.snapshot.decks,
      flashcards: Array.isArray(input.snapshot.flashcards) ? input.snapshot.flashcards : [],
      reviews: Array.isArray(input.snapshot.reviews) ? input.snapshot.reviews : [],
    };
    await writeLocalStore(restored);
  }
  return getTreeSnapshot(accessToken);
}
