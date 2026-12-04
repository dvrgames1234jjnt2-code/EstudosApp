import {
  CardReviewRecord,
  DeckRecord,
  DeckStats,
  DeckTreeNode,
  FlashcardRecord,
  SearchResultItem,
  TreeExportDeckNode,
  TreeExportPayload,
} from '@/types/flashcardTree';

export interface BuiltTreeResult {
  roots: DeckTreeNode[];
  nodeMap: Map<string, DeckTreeNode>;
  deckMap: Map<string, DeckRecord>;
  reviewByCardId: Map<string, CardReviewRecord>;
  globalStats: {
    totalDecks: number;
    totalCards: number;
    masteredCards: number;
    lastActivityAt: string | null;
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
 * Essencial para evitar ciclos na árvore (ex.: mover pai para dentro de filho/neto).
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
    if (visited.has(cursor)) return true; // ciclo pré-existente protegido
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
 * Constrói a árvore recursiva completa com estatísticas próprias e consolidadas de descendentes.
 */
export function buildDeckTree(
  decks: DeckRecord[],
  flashcards: FlashcardRecord[],
  reviews: CardReviewRecord[]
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

  const cardsByDeckId = new Map<string, FlashcardRecord[]>();
  for (const c of flashcards) {
    const list = cardsByDeckId.get(c.deck_id) ?? [];
    list.push(c);
    cardsByDeckId.set(c.deck_id, list);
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
    const fullPath = breadcrumb.map(b => b.name).join(' / ');
    const nextVisited = new Set(visited);
    nextVisited.add(deck.id);

    const rawChildren = (childrenByParentId.get(deck.id) ?? []).filter(
      child => !nextVisited.has(child.id)
    );
    const children = rawChildren.map(child =>
      buildNode(child, depth + 1, breadcrumb, nextVisited)
    );

    const ownCards = cardsByDeckId.get(deck.id) ?? [];
    let ownMastered = 0;
    let ownLearning = 0;
    let lastActivityAt: string | null = deck.updated_at || deck.created_at || null;

    for (const card of ownCards) {
      lastActivityAt = maxTimestamp(lastActivityAt, card.updated_at || card.created_at);
      const rev = reviewByCardId.get(card.id);
      if (rev) {
        lastActivityAt = maxTimestamp(lastActivityAt, rev.reviewed_at);
        if (rev.review_status === 'mastered') ownMastered += 1;
        else if (rev.review_status === 'learning' || rev.review_status === 'reviewing') {
          ownLearning += 1;
        }
      }
    }

    let descendantCardsCount = 0;
    let totalSubdecksCount = children.length;
    let masteredCount = ownMastered;
    let learningCount = ownLearning;

    for (const child of children) {
      descendantCardsCount += child.stats.totalCardsCount;
      totalSubdecksCount += child.stats.totalSubdecksCount;
      masteredCount += child.stats.masteredCount;
      learningCount += child.stats.learningCount;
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
  const roots = rootDecks.map(d => buildNode(d, 0, [], new Set()));

  let globalMastered = 0;
  let globalLast: string | null = null;
  for (const r of roots) {
    globalMastered += r.stats.masteredCount;
    globalLast = maxTimestamp(globalLast, r.stats.lastActivityAt);
  }

  return {
    roots,
    nodeMap,
    deckMap,
    reviewByCardId,
    globalStats: {
      totalDecks: sortedDecks.length,
      totalCards: flashcards.length,
      masteredCards: globalMastered,
      lastActivityAt: globalLast,
    },
  };
}

/**
 * Pesquisa global ou contextual (filtrada por subárvore quando `scopeDeckId` é informado).
 * Localiza decks, subdecks, conteúdo da frente e conteúdo do verso com caminho completo.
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
    const cards = (cardsByDeck.get(node.deck.id) ?? []).map(c => ({
      front: c.front,
      back: c.back,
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
