import {
  AutoPerformanceClass,
  CardHistoryMetrics,
  CardReviewRecord,
  DeckRecord,
  DeckStats,
  DeckTreeNode,
  EXTRA_CLASSIFICATION_PRESETS,
  ExtraClassificationPreset,
  FlashcardRecord,
  SearchResultItem,
  TreeExportDeckNode,
  TreeExportPayload,
  UnseenTimeBucket,
} from '@/types/flashcardTree';

export interface BuiltTreeResult {
  roots: DeckTreeNode[];
  nodeMap: Map<string, DeckTreeNode>;
  deckMap: Map<string, DeckRecord>;
  reviewByCardId: Map<string, CardReviewRecord>;
  metricsByCardId: Map<string, CardHistoryMetrics>;
  globalStats: {
    totalDecks: number;
    totalCards: number;
    masteredCards: number;
    unseenCards: number;
    staleCards: number;
    errorCards: number;
    totalCorrectSum: number;
    totalErrorSum: number;
    lastActivityAt: string | null;
  };
}

const PRESET_MAP = new Map<string, ExtraClassificationPreset>(
  EXTRA_CLASSIFICATION_PRESETS.map((p) => [p.id, p])
);

export function getExtraClassificationMeta(id: string): {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  chipCls: string;
} {
  const preset = PRESET_MAP.get(id);
  if (preset) return preset;
  const cleanLabel = id.trim();
  return {
    id: cleanLabel,
    label: cleanLabel,
    shortLabel: cleanLabel,
    description: 'Classificação personalizada',
    chipCls: 'border-white/[0.16] bg-white/[0.06] text-slate-200',
  };
}

export function normalizeClassifications(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function formatUnseenDuration(msElapsed: number): string {
  const mins = Math.floor(msElapsed / 60000);
  if (mins < 2) return 'Visto agora';
  if (mins < 60) return `Visto há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Visto há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Sem ver há 1 dia';
  return `Sem ver há ${days} dias`;
}

export function getCardHistoryMetrics(
  card: FlashcardRecord,
  review: CardReviewRecord | undefined,
  nowMs = Date.now()
): CardHistoryMetrics {
  const extraClassifications = normalizeClassifications(card.classifications);

  if (!review) {
    return {
      lastSeenAt: null,
      hoursUnseen: null,
      daysUnseen: null,
      unseenBucket: 'unseen',
      unseenLabel: 'Nunca visto',
      viewsCount: 0,
      correctCount: 0,
      errorCount: 0,
      accuracyPct: null,
      lastOutcome: null,
      autoClass: 'nunca_visto',
      autoClassLabel: 'Nunca visto',
      autoClassCls: 'border-white/[0.12] bg-white/[0.05] text-slate-300',
      extraClassifications,
    };
  }

  const history = Array.isArray(review.response_history)
    ? review.response_history
    : [];

  let computedCorrect = 0;
  let computedError = 0;
  for (const entry of history) {
    const isWrong =
      entry.outcome === 'wrong' ||
      (!entry.outcome && (entry.confidence <= 1 || entry.review_status === 'learning'));
    if (isWrong) computedError += 1;
    else computedCorrect += 1;
  }

  const correctCount =
    typeof review.correct_count === 'number'
      ? Math.max(review.correct_count, computedCorrect)
      : computedCorrect > 0 || computedError > 0
      ? computedCorrect
      : review.review_status === 'mastered' || review.review_status === 'reviewing'
      ? 1
      : 0;

  const errorCount =
    typeof review.error_count === 'number'
      ? Math.max(review.error_count, computedError)
      : computedCorrect > 0 || computedError > 0
      ? computedError
      : review.review_status === 'learning'
      ? 1
      : 0;

  const viewsCount =
    typeof review.views_count === 'number'
      ? Math.max(review.views_count, correctCount + errorCount, 1)
      : Math.max(history.length, correctCount + errorCount, 1);

  const totalAttempts = correctCount + errorCount;
  const accuracyPct =
    totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : null;

  const lastEntry = history.length > 0 ? history[history.length - 1] : null;
  const lastOutcome: 'right' | 'wrong' | null = lastEntry
    ? lastEntry.outcome === 'wrong' ||
      (!lastEntry.outcome &&
        (lastEntry.confidence <= 1 || lastEntry.review_status === 'learning'))
      ? 'wrong'
      : 'right'
    : review.review_status === 'learning'
    ? 'wrong'
    : 'right';

  const lastSeenAt = review.reviewed_at || lastEntry?.reviewed_at || null;
  const parsedMs = lastSeenAt ? Date.parse(lastSeenAt) : NaN;
  const elapsedMs = Number.isNaN(parsedMs) ? 0 : Math.max(0, nowMs - parsedMs);
  const hoursUnseen = Math.floor(elapsedMs / 3600000);
  const daysUnseen = Math.floor(elapsedMs / 86400000);

  let unseenBucket: UnseenTimeBucket = 'recent';
  if (daysUnseen >= 30) unseenBucket = 'days_30_plus';
  else if (daysUnseen >= 15) unseenBucket = 'days_15_30';
  else if (daysUnseen >= 7) unseenBucket = 'days_7_14';
  else if (daysUnseen >= 2) unseenBucket = 'days_2_6';

  const unseenLabel = formatUnseenDuration(elapsedMs);

  // Classificação automática combinando erros, acertos e tempo sem ver
  let autoClass: AutoPerformanceClass = 'recente';
  let autoClassLabel = 'Recente';
  let autoClassCls = 'border-blue-500/30 bg-blue-500/10 text-blue-200';

  if (
    (errorCount >= 2 && errorCount >= correctCount) ||
    (lastOutcome === 'wrong' && errorCount >= 2)
  ) {
    autoClass = 'critico';
    autoClassLabel = 'Crítico (Muitos erros)';
    autoClassCls = 'border-rose-500/40 bg-rose-500/15 text-rose-200';
  } else if (daysUnseen >= 7) {
    autoClass = 'esquecido';
    autoClassLabel = `Sem ver (${daysUnseen}d)`;
    autoClassCls = 'border-amber-500/40 bg-amber-500/15 text-amber-200';
  } else if (errorCount > 0 || lastOutcome === 'wrong' || review.confidence <= 2) {
    autoClass = 'atencao';
    autoClassLabel = 'Em atenção';
    autoClassCls = 'border-orange-500/35 bg-orange-500/12 text-orange-200';
  } else if (
    (correctCount >= 2 || review.review_status === 'mastered') &&
    (accuracyPct === null || accuracyPct >= 75)
  ) {
    autoClass = 'consolidado';
    autoClassLabel = 'Consolidado';
    autoClassCls = 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200';
  }

  return {
    lastSeenAt,
    hoursUnseen,
    daysUnseen,
    unseenBucket,
    unseenLabel,
    viewsCount,
    correctCount,
    errorCount,
    accuracyPct,
    lastOutcome,
    autoClass,
    autoClassLabel,
    autoClassCls,
    extraClassifications,
  };
}

/**
 * Ordena decks irmãos por `position` ascendente, depois `created_at` e `name`.
 */
export function sortDecks(decks: DeckRecord[]): DeckRecord[] {
  return [...decks].sort((a, b) => {
    if (a.position !== b.position) return a.position - b.position;
    const tA = Date.parse(a.created_at) || 0;
    const tB = Date.parse(b.created_at) || 0;
    if (tA !== tB) return tA - tB;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

/**
 * Verifica se `candidateParentId` é o próprio `movingDeckId` ou qualquer descendente dele.
 */
export function isDeckDescendantOrSelf(
  decks: DeckRecord[],
  candidateParentId: string | null,
  movingDeckId: string
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === movingDeckId) return true;

  const byId = new Map<string, DeckRecord>();
  for (const d of decks) byId.set(d.id, d);

  const visited = new Set<string>();
  let cursor: string | null = candidateParentId;

  while (cursor) {
    if (cursor === movingDeckId) return true;
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = byId.get(cursor)?.parent_id ?? null;
  }

  return false;
}

/**
 * Coleta recursivamente todos os IDs da subárvore iniciada em `rootDeckId` (incluindo `rootDeckId`).
 */
export function collectSubtreeDeckIds(decks: DeckRecord[], rootDeckId: string): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const deck of decks) {
    if (deck.parent_id) {
      const list = childrenByParent.get(deck.parent_id) ?? [];
      list.push(deck.id);
      childrenByParent.set(deck.parent_id, list);
    }
  }

  const result: string[] = [];
  const visited = new Set<string>();
  const stack = [rootDeckId];

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    const children = childrenByParent.get(id) ?? [];
    for (const childId of children) {
      stack.push(childId);
    }
  }

  return result;
}

/**
 * Retorna o caminho hierárquico clicável (raiz -> deck atual).
 */
export function getBreadcrumb(decks: DeckRecord[], deckId: string | null): DeckRecord[] {
  if (!deckId) return [];
  const byId = new Map<string, DeckRecord>();
  for (const d of decks) byId.set(d.id, d);

  const trail: DeckRecord[] = [];
  const visited = new Set<string>();
  let cursor: string | null = deckId;

  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const current = byId.get(cursor);
    if (!current) break;
    trail.unshift(current);
    cursor = current.parent_id;
  }

  return trail;
}

function maxTimestamp(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

/**
 * Constrói a árvore recursiva completa com métricas de Vistos Passados, Acertos, Erros e Classificações.
 */
export function buildDeckTree(
  decks: DeckRecord[],
  flashcards: FlashcardRecord[],
  reviews: CardReviewRecord[],
  nowMs = Date.now()
): BuiltTreeResult {
  const sortedDecks = sortDecks(decks);
  const deckMap = new Map<string, DeckRecord>();
  for (const d of sortedDecks) deckMap.set(d.id, d);

  const reviewByCardId = new Map<string, CardReviewRecord>();
  for (const r of reviews) {
    const existing = reviewByCardId.get(r.card_id);
    if (!existing || Date.parse(r.reviewed_at) >= Date.parse(existing.reviewed_at)) {
      reviewByCardId.set(r.card_id, r);
    }
  }

  const metricsByCardId = new Map<string, CardHistoryMetrics>();
  const cardsByDeckId = new Map<string, FlashcardRecord[]>();
  for (const c of flashcards) {
    const list = cardsByDeckId.get(c.deck_id) ?? [];
    list.push(c);
    cardsByDeckId.set(c.deck_id, list);
    metricsByCardId.set(c.id, getCardHistoryMetrics(c, reviewByCardId.get(c.id), nowMs));
  }

  const childrenByParentId = new Map<string | null, DeckRecord[]>();
  for (const d of sortedDecks) {
    const parentKey = d.parent_id && deckMap.has(d.parent_id) ? d.parent_id : null;
    const list = childrenByParentId.get(parentKey) ?? [];
    list.push(d);
    childrenByParentId.set(parentKey, list);
  }

  const nodeMap = new Map<string, DeckTreeNode>();

  function buildNode(
    deck: DeckRecord,
    depth: number,
    ancestors: DeckRecord[],
    visited: Set<string>
  ): DeckTreeNode {
    const breadcrumb = [...ancestors, deck];
    const fullPath = breadcrumb.map((b) => b.name).join(' / ');
    const nextVisited = new Set(visited);
    nextVisited.add(deck.id);

    const rawChildren = (childrenByParentId.get(deck.id) ?? []).filter(
      (child) => !nextVisited.has(child.id)
    );
    const children = rawChildren.map((child) =>
      buildNode(child, depth + 1, breadcrumb, nextVisited)
    );

    const ownCards = cardsByDeckId.get(deck.id) ?? [];
    let ownMastered = 0;
    let ownLearning = 0;
    let ownUnseen = 0;
    let ownStale = 0;
    let ownErrorCards = 0;
    let ownCorrectSum = 0;
    let ownErrorSum = 0;
    let lastActivityAt: string | null = deck.updated_at || deck.created_at || null;

    for (const card of ownCards) {
      lastActivityAt = maxTimestamp(lastActivityAt, card.updated_at || card.created_at);
      const rev = reviewByCardId.get(card.id);
      const metrics = metricsByCardId.get(card.id);
      if (rev) {
        lastActivityAt = maxTimestamp(lastActivityAt, rev.reviewed_at);
      }
      if (metrics) {
        ownCorrectSum += metrics.correctCount;
        ownErrorSum += metrics.errorCount;
        if (metrics.unseenBucket === 'unseen') ownUnseen += 1;
        if (metrics.daysUnseen !== null && metrics.daysUnseen >= 7) ownStale += 1;
        if (metrics.errorCount > 0) ownErrorCards += 1;
        if (metrics.autoClass === 'consolidado') ownMastered += 1;
        else if (metrics.autoClass === 'critico' || metrics.autoClass === 'atencao') {
          ownLearning += 1;
        }
      }
    }

    let descendantCardsCount = 0;
    let totalSubdecksCount = children.length;
    let masteredCount = ownMastered;
    let learningCount = ownLearning;
    let unseenCount = ownUnseen;
    let staleCount = ownStale;
    let errorCardsCount = ownErrorCards;
    let totalCorrectSum = ownCorrectSum;
    let totalErrorSum = ownErrorSum;

    for (const child of children) {
      descendantCardsCount += child.stats.totalCardsCount;
      totalSubdecksCount += child.stats.totalSubdecksCount;
      masteredCount += child.stats.masteredCount;
      learningCount += child.stats.learningCount;
      unseenCount += child.stats.unseenCount;
      staleCount += child.stats.staleCount;
      errorCardsCount += child.stats.errorCardsCount;
      totalCorrectSum += child.stats.totalCorrectSum;
      totalErrorSum += child.stats.totalErrorSum;
      lastActivityAt = maxTimestamp(lastActivityAt, child.stats.lastActivityAt);
    }

    const stats: DeckStats = {
      ownCardsCount: ownCards.length,
      descendantCardsCount,
      totalCardsCount: ownCards.length + descendantCardsCount,
      directSubdecksCount: children.length,
      totalSubdecksCount,
      masteredCount,
      learningCount,
      unseenCount,
      staleCount,
      errorCardsCount,
      totalCorrectSum,
      totalErrorSum,
      lastActivityAt,
    };

    const node: DeckTreeNode = {
      deck,
      depth,
      children,
      stats,
      breadcrumb,
      fullPath,
    };

    nodeMap.set(deck.id, node);
    return node;
  }

  const rootDecks = childrenByParentId.get(null) ?? [];
  const roots = rootDecks.map((d) => buildNode(d, 0, [], new Set()));

  let globalMastered = 0;
  let globalUnseen = 0;
  let globalStale = 0;
  let globalErrorCards = 0;
  let globalCorrectSum = 0;
  let globalErrorSum = 0;
  let globalLast: string | null = null;
  for (const r of roots) {
    globalMastered += r.stats.masteredCount;
    globalUnseen += r.stats.unseenCount;
    globalStale += r.stats.staleCount;
    globalErrorCards += r.stats.errorCardsCount;
    globalCorrectSum += r.stats.totalCorrectSum;
    globalErrorSum += r.stats.totalErrorSum;
    globalLast = maxTimestamp(globalLast, r.stats.lastActivityAt);
  }

  return {
    roots,
    nodeMap,
    deckMap,
    reviewByCardId,
    metricsByCardId,
    globalStats: {
      totalDecks: sortedDecks.length,
      totalCards: flashcards.length,
      masteredCards: globalMastered,
      unseenCards: globalUnseen,
      staleCards: globalStale,
      errorCards: globalErrorCards,
      totalCorrectSum: globalCorrectSum,
      totalErrorSum: globalErrorSum,
      lastActivityAt: globalLast,
    },
  };
}

/**
 * Pesquisa global ou contextual (localiza decks, frente, verso e classificações extras).
 */
export function searchTree(
  query: string,
  decks: DeckRecord[],
  flashcards: FlashcardRecord[],
  nodeMap: Map<string, DeckTreeNode>,
  scopeDeckId?: string | null
): SearchResultItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const allowedDeckIds = scopeDeckId
    ? new Set(collectSubtreeDeckIds(decks, scopeDeckId))
    : null;

  const results: SearchResultItem[] = [];

  for (const deck of sortDecks(decks)) {
    if (allowedDeckIds && !allowedDeckIds.has(deck.id)) continue;
    const node = nodeMap.get(deck.id);
    if (!node) continue;

    const matchedFields: string[] = [];
    if (deck.name.toLowerCase().includes(q)) matchedFields.push('Nome do deck');
    if (deck.description.toLowerCase().includes(q)) matchedFields.push('Descrição');

    if (matchedFields.length > 0) {
      results.push({
        type: 'deck',
        id: deck.id,
        deckId: deck.id,
        title: deck.name,
        subtitle: deck.description || `${node.stats.totalCardsCount} cards no ramo`,
        fullPath: node.fullPath,
        breadcrumb: node.breadcrumb,
        matchedFields,
      });
    }
  }

  for (const card of flashcards) {
    if (allowedDeckIds && !allowedDeckIds.has(card.deck_id)) continue;
    const node = nodeMap.get(card.deck_id);
    if (!node) continue;

    const matchedFields: string[] = [];
    if (card.front.toLowerCase().includes(q)) matchedFields.push('Frente');
    if (card.back.toLowerCase().includes(q)) matchedFields.push('Verso');
    const tags = normalizeClassifications(card.classifications);
    if (
      tags.some((t) =>
        getExtraClassificationMeta(t).label.toLowerCase().includes(q)
      )
    ) {
      matchedFields.push('Classificação');
    }

    if (matchedFields.length > 0) {
      results.push({
        type: 'card',
        id: card.id,
        deckId: card.deck_id,
        title: card.front,
        subtitle: card.back,
        fullPath: node.fullPath,
        breadcrumb: node.breadcrumb,
        matchedFields,
      });
    }
  }

  return results;
}

/**
 * Serializa a árvore inteira ou uma subárvore para exportação JSON estruturada.
 */
export function exportSubtreeToJson(
  decks: DeckRecord[],
  flashcards: FlashcardRecord[],
  rootDeckId?: string | null
): TreeExportPayload {
  const tree = buildDeckTree(decks, flashcards, []);
  const cardsByDeck = new Map<string, FlashcardRecord[]>();
  for (const c of flashcards) {
    const arr = cardsByDeck.get(c.deck_id) ?? [];
    arr.push(c);
    cardsByDeck.set(c.deck_id, arr);
  }

  function serializeNode(node: DeckTreeNode): TreeExportDeckNode {
    const cards = (cardsByDeck.get(node.deck.id) ?? []).map((c) => ({
      front: c.front,
      back: c.back,
      ...(normalizeClassifications(c.classifications).length > 0
        ? { classifications: normalizeClassifications(c.classifications) }
        : {}),
    }));
    return {
      name: node.deck.name,
      description: node.deck.description,
      position: node.deck.position,
      cards,
      children: node.children.map(serializeNode),
    };
  }

  let targetNodes: DeckTreeNode[] = tree.roots;
  if (rootDeckId) {
    const found = tree.nodeMap.get(rootDeckId);
    targetNodes = found ? [found] : [];
  }

  return {
    version: 1,
    exported_at: new Date().toISOString(),
    decks: targetNodes.map(serializeNode),
  };
}
