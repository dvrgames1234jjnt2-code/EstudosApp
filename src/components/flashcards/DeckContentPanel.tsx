'use client';

import React, { useMemo, useState, useCallback } from 'react';
import {
  ChevronRight,
  Folder,
  Plus,
  Play,
  Pencil,
  Trash2,
  FolderInput,
  Copy,
  Search,
  X,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Eye,
  CheckSquare,
  Square,
  Layers,
  LayoutGrid,
  List,
  HelpCircle,
  Grid2X2,
  Flame,
  RotateCcw,
  Box,
} from 'lucide-react';
import {
  CardReviewRecord,
  DeckRecord,
  DeckTreeNode,
  FlashcardRecord,
} from '@/types/flashcardTree';
import {
  BuiltTreeResult,
  collectSubtreeDeckIds,
} from '@/lib/flashcardTreeEngine';
import Flashcard3D, { Flashcard3DProps } from './Flashcard3D';
import DeckBox3D from './DeckBox3D';
import { StudyGameMode } from './DeckStudySession';
import { playCardFlipSound } from '@/lib/flashcardAudio';

type CardStatusFilter = 'all' | 'new' | 'pending' | 'mastered';
type CardViewMode = 'decks' | 'cards' | 'list';

interface DeckContentPanelProps {
  selectedNode: DeckTreeNode | null;
  tree: BuiltTreeResult;
  allDecks: DeckRecord[];
  allFlashcards: FlashcardRecord[];
  cardScopeMode: 'own' | 'consolidated';
  onChangeCardScopeMode: (mode: 'own' | 'consolidated') => void;
  contextualQuery: string;
  onContextualQueryChange: (q: string) => void;
  selectedCardIds: Set<string>;
  onToggleCardSelect: (cardId: string) => void;
  onSelectAllCards: (cardIds: string[]) => void;
  onClearCardSelection: () => void;
  onSelectDeck: (deckId: string | null) => void;
  onCreateDeck: (parentId: string | null) => void;
  onEditDeck: (deck: DeckRecord) => void;
  onDuplicateDeck: (deck: DeckRecord) => void;
  onMoveDeckModal: (deck: DeckRecord) => void;
  onDeleteDeckModal: (node: DeckTreeNode) => void;
  onReorderSibling: (deck: DeckRecord, direction: 'up' | 'down') => void;
  onCreateCard: (deckId: string) => void;
  onEditCard: (card: FlashcardRecord) => void;
  onPreviewCard: (card: FlashcardRecord, deckPath: string) => void;
  onMoveCardsModal: (cardIds: string[]) => void;
  onDeleteCards: (cardIds: string[]) => void;
  onStudyCards: (
    title: string,
    cards: FlashcardRecord[],
    initialMode?: StudyGameMode
  ) => void;
  setDraggingCardIds: (ids: string[]) => void;
}

function formatActivityDate(iso: string | null): string {
  if (!iso) return 'Sem atividade';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Sem atividade';
  return parsed.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatReviewInfo(review: CardReviewRecord | undefined): {
  label: string;
  tone: string;
  cardTone: NonNullable<Flashcard3DProps['statusTone']>;
  filterBucket: Exclude<CardStatusFilter, 'all'>;
} {
  if (!review) {
    return {
      label: 'Novo',
      tone: 'text-slate-400',
      cardTone: 'neutral',
      filterBucket: 'new',
    };
  }
  if (review.review_status === 'mastered') {
    return {
      label: 'Dominado',
      tone: 'text-emerald-400',
      cardTone: 'mastered',
      filterBucket: 'mastered',
    };
  }
  if (review.review_status === 'reviewing') {
    return {
      label: 'Em revisão',
      tone: 'text-blue-300',
      cardTone: 'reviewing',
      filterBucket: 'pending',
    };
  }
  return {
    label: 'Aprendendo',
    tone: 'text-amber-400',
    cardTone: 'learning',
    filterBucket: 'pending',
  };
}

export default function DeckContentPanel({
  selectedNode,
  tree,
  allDecks,
  allFlashcards,
  cardScopeMode,
  onChangeCardScopeMode,
  contextualQuery,
  onContextualQueryChange,
  selectedCardIds,
  onToggleCardSelect,
  onSelectAllCards,
  onClearCardSelection,
  onSelectDeck,
  onCreateDeck,
  onEditDeck,
  onDuplicateDeck,
  onMoveDeckModal,
  onDeleteDeckModal,
  onReorderSibling,
  onCreateCard,
  onEditCard,
  onPreviewCard,
  onMoveCardsModal,
  onDeleteCards,
  onStudyCards,
  setDraggingCardIds,
}: DeckContentPanelProps) {
  const [cardViewMode, setCardViewMode] = useState<CardViewMode>('decks');
  const [statusFilter, setStatusFilter] = useState<CardStatusFilter>('all');
  const [flippedCardIds, setFlippedCardIds] = useState<Set<string>>(() => new Set());

  const handleToggleFlipGridCard = useCallback((cardId: string, nextFlipped: boolean) => {
    playCardFlipSound(true);
    setFlippedCardIds((prev) => {
      const next = new Set(prev);
      if (nextFlipped) next.add(cardId);
      else next.delete(cardId);
      return next;
    });
  }, []);

  const branchDeckIds = useMemo(() => {
    if (!selectedNode) return new Set<string>();
    return new Set(collectSubtreeDeckIds(allDecks, selectedNode.deck.id));
  }, [allDecks, selectedNode]);

  const ownCards = useMemo(() => {
    if (!selectedNode) return [];
    return allFlashcards.filter((c) => c.deck_id === selectedNode.deck.id);
  }, [allFlashcards, selectedNode]);

  const branchCards = useMemo(() => {
    if (!selectedNode) return [];
    return allFlashcards.filter((c) => branchDeckIds.has(c.deck_id));
  }, [allFlashcards, branchDeckIds, selectedNode]);

  const scopedBaseCards = useMemo(() => {
    if (!selectedNode) return [];
    return cardScopeMode === 'own' ? ownCards : branchCards;
  }, [selectedNode, cardScopeMode, ownCards, branchCards]);

  const statusCounts = useMemo(() => {
    const counts = { all: scopedBaseCards.length, new: 0, pending: 0, mastered: 0 };
    for (const card of scopedBaseCards) {
      const info = formatReviewInfo(tree.reviewByCardId.get(card.id));
      counts[info.filterBucket] += 1;
    }
    return counts;
  }, [scopedBaseCards, tree.reviewByCardId]);

  const visibleCards = useMemo(() => {
    if (!selectedNode) return [];
    const byStatus =
      statusFilter === 'all'
        ? scopedBaseCards
        : scopedBaseCards.filter(
            (card) =>
              formatReviewInfo(tree.reviewByCardId.get(card.id)).filterBucket ===
              statusFilter
          );

    const q = contextualQuery.trim().toLowerCase();
    if (!q) return byStatus;

    return byStatus.filter((card) => {
      const originPath = tree.nodeMap.get(card.deck_id)?.fullPath ?? '';
      return (
        card.front.toLowerCase().includes(q) ||
        card.back.toLowerCase().includes(q) ||
        originPath.toLowerCase().includes(q)
      );
    });
  }, [
    selectedNode,
    statusFilter,
    scopedBaseCards,
    contextualQuery,
    tree.reviewByCardId,
    tree.nodeMap,
  ]);

  const matchingSubdecksInContext = useMemo(() => {
    if (!selectedNode) return [];
    const q = contextualQuery.trim().toLowerCase();
    if (!q) return [];
    return allDecks
      .filter((d) => d.id !== selectedNode.deck.id && branchDeckIds.has(d.id))
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q)
      )
      .map((d) => tree.nodeMap.get(d.id))
      .filter((n): n is DeckTreeNode => Boolean(n));
  }, [allDecks, branchDeckIds, contextualQuery, selectedNode, tree.nodeMap]);

  const visibleCardIds = useMemo(
    () => visibleCards.map((c) => c.id),
    [visibleCards]
  );

  const allVisibleSelected =
    visibleCardIds.length > 0 &&
    visibleCardIds.every((id) => selectedCardIds.has(id));

  const deckPacks = useMemo(() => {
    if (!selectedNode) return [];

    interface DeckPack {
      key: string;
      deck: DeckRecord;
      isOwnGroup: boolean;
      isSubdeckBranch: boolean;
      cards: FlashcardRecord[];
      masteredCount: number;
      subdeckCount: number;
    }

    const countMastered = (cards: FlashcardRecord[]) =>
      cards.reduce(
        (acc, c) =>
          tree.reviewByCardId.get(c.id)?.review_status === 'mastered'
            ? acc + 1
            : acc,
        0
      );

    const packs: DeckPack[] = [];
    const hasFilterText = contextualQuery.trim().length > 0;

    if (
      selectedNode.children.length > 0 &&
      cardScopeMode === 'consolidated' &&
      !hasFilterText
    ) {
      const ownFiltered = visibleCards.filter(
        (c) => c.deck_id === selectedNode.deck.id
      );
      if (ownFiltered.length > 0) {
        packs.push({
          key: `own-${selectedNode.deck.id}`,
          deck: selectedNode.deck,
          isOwnGroup: true,
          isSubdeckBranch: false,
          cards: ownFiltered,
          masteredCount: countMastered(ownFiltered),
          subdeckCount: 0,
        });
      }

      for (const child of selectedNode.children) {
        const subtreeIds = new Set(collectSubtreeDeckIds(allDecks, child.deck.id));
        const childCards = visibleCards.filter((c) => subtreeIds.has(c.deck_id));
        if (statusFilter === 'all' || childCards.length > 0) {
          packs.push({
            key: `branch-${child.deck.id}`,
            deck: child.deck,
            isOwnGroup: false,
            isSubdeckBranch: true,
            cards: childCards,
            masteredCount: countMastered(childCards),
            subdeckCount: child.stats.totalSubdecksCount,
          });
        }
      }
      return packs;
    }

    // Sem subdecks diretos, modo "Próprios" ou busca contextual ativa
    const cardsByDeck = new Map<string, FlashcardRecord[]>();
    for (const card of visibleCards) {
      const bucket = cardsByDeck.get(card.deck_id) ?? [];
      bucket.push(card);
      cardsByDeck.set(card.deck_id, bucket);
    }

    if (
      cardsByDeck.size === 0 &&
      statusFilter === 'all' &&
      !hasFilterText &&
      selectedNode.children.length === 0
    ) {
      packs.push({
        key: `empty-${selectedNode.deck.id}`,
        deck: selectedNode.deck,
        isOwnGroup: true,
        isSubdeckBranch: false,
        cards: [],
        masteredCount: 0,
        subdeckCount: 0,
      });
      return packs;
    }

    for (const [deckId, cards] of cardsByDeck.entries()) {
      const node = tree.nodeMap.get(deckId);
      if (!node) continue;
      packs.push({
        key: `deck-${deckId}`,
        deck: node.deck,
        isOwnGroup: deckId === selectedNode.deck.id,
        isSubdeckBranch: deckId !== selectedNode.deck.id,
        cards,
        masteredCount: countMastered(cards),
        subdeckCount: 0,
      });
    }

    return packs;
  }, [
    allDecks,
    cardScopeMode,
    contextualQuery,
    selectedNode,
    statusFilter,
    tree.nodeMap,
    tree.reviewByCardId,
    visibleCards,
  ]);

  /* ──────────────────────────────────────────────────────────
   * MODO VISÃO GERAL (nenhum deck selecionado)
   * ────────────────────────────────────────────────────────── */
  if (!selectedNode) {
    const globalMasteryPct =
      tree.globalStats.totalCards > 0
        ? Math.round(
            (tree.globalStats.masteredCards / tree.globalStats.totalCards) * 100
          )
        : 0;
    const unmasteredGlobalCards = allFlashcards.filter(
      (c) => tree.reviewByCardId.get(c.id)?.review_status !== 'mastered'
    );

    return (
      <section className="flex-1 min-w-0 bg-[#202020] border border-white/[0.06] rounded-xl p-4 sm:p-6 space-y-6">
        <div className="border-b border-white/[0.06] pb-5 space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-light tracking-tight text-white">
                Flashcards Hierárquicos
              </h2>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-light tabular-nums">
                <span>{tree.globalStats.totalDecks} decks</span>
                <span className="text-slate-600">·</span>
                <span>{tree.globalStats.totalCards} cards</span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-400/90">
                  {tree.globalStats.masteredCards} dominados ({globalMasteryPct}%)
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  Última atividade: {formatActivityDate(tree.globalStats.lastActivityAt)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onCreateDeck(null)}
                className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 flex items-center gap-1.5 transition-colors"
              >
                <Plus size={13} />
                <span>Novo deck raiz</span>
              </button>
              <button
                type="button"
                disabled={allFlashcards.length < 2}
                onClick={() =>
                  onStudyCards('Quiz · Todos os Decks', allFlashcards, 'quiz')
                }
                className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 disabled:opacity-35 flex items-center gap-1.5 transition-colors"
              >
                <HelpCircle size={13} className="text-blue-400" />
                <span>Quiz</span>
              </button>
              <button
                type="button"
                disabled={allFlashcards.length < 2}
                onClick={() =>
                  onStudyCards('Pares · Todos os Decks', allFlashcards, 'match')
                }
                className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 disabled:opacity-35 flex items-center gap-1.5 transition-colors"
              >
                <Grid2X2 size={13} className="text-emerald-400" />
                <span>Combinar Pares</span>
              </button>
              {unmasteredGlobalCards.length > 0 &&
                unmasteredGlobalCards.length < allFlashcards.length && (
                  <button
                    type="button"
                    onClick={() =>
                      onStudyCards(
                        'Pendentes · Todos os Decks',
                        unmasteredGlobalCards,
                        'classic'
                      )
                    }
                    className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] hover:bg-amber-500/[0.15] text-xs text-amber-200 flex items-center gap-1.5 transition-colors"
                  >
                    <Flame size={13} />
                    <span>Pendentes ({unmasteredGlobalCards.length})</span>
                  </button>
                )}
              <button
                type="button"
                disabled={allFlashcards.length === 0}
                onClick={() =>
                  onStudyCards('Todos os Decks', allFlashcards, 'classic')
                }
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-40 flex items-center gap-1.5 transition-colors"
              >
                <Play size={13} />
                <span>Jogar 3D ({allFlashcards.length})</span>
              </button>
            </div>
          </div>

          {tree.globalStats.totalCards > 0 && (
            <div className="space-y-1">
              <div className="h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 via-blue-400 to-emerald-400 rounded-full transition-[width] duration-500"
                  style={{ width: `${globalMasteryPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {tree.roots.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <Layers size={24} className="mx-auto text-slate-500 stroke-[1.4]" />
            <p className="text-sm text-slate-300 font-light">
              Crie um deck raiz na barra lateral ou pelo botão acima para começar.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-[11px] uppercase tracking-[0.12em] text-slate-500 px-1">
              Decks principais
            </div>
            <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-lg overflow-hidden bg-[#1c1c1c]">
              {tree.roots.map((root, idx) => (
                <div
                  key={root.deck.id}
                  onClick={() => onSelectDeck(root.deck.id)}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 hover:bg-white/[0.03] cursor-pointer transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <Folder size={14} className="text-blue-400/80 shrink-0 stroke-[1.6]" />
                      <span className="text-sm font-normal text-slate-100 truncate">
                        {root.deck.name}
                      </span>
                    </div>
                    {root.deck.description && (
                      <p className="text-xs text-slate-500 font-light truncate pl-6">
                        {root.deck.description}
                      </p>
                    )}
                  </div>

                  <div
                    className="flex items-center justify-between sm:justify-end gap-3 pl-6 sm:pl-0 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-xs text-slate-400 font-light tabular-nums">
                      {root.stats.totalSubdecksCount} subdecks ·{' '}
                      {root.stats.totalCardsCount} cards
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onReorderSibling(root.deck, 'up')}
                        title="Mover acima"
                        className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/[0.06] disabled:opacity-25"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={idx >= tree.roots.length - 1}
                        onClick={() => onReorderSibling(root.deck, 'down')}
                        title="Mover abaixo"
                        className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/[0.06] disabled:opacity-25"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={root.stats.totalCardsCount === 0}
                        onClick={() => {
                          const ids = new Set(
                            collectSubtreeDeckIds(allDecks, root.deck.id)
                          );
                          onStudyCards(
                            root.deck.name,
                            allFlashcards.filter((c) => ids.has(c.deck_id)),
                            'classic'
                          );
                        }}
                        title="Jogar este ramo"
                        className="px-2.5 py-1 rounded bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/30 text-xs text-blue-200 disabled:opacity-30 flex items-center gap-1"
                      >
                        <Play size={11} />
                        <span>Jogar</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  /* ──────────────────────────────────────────────────────────
   * MODO DECK SELECIONADO
   * ────────────────────────────────────────────────────────── */
  const { deck, stats, breadcrumb, children } = selectedNode;
  const unmasteredBranchCards = branchCards.filter(
    (c) => tree.reviewByCardId.get(c.id)?.review_status !== 'mastered'
  );
  const masteredBranchCount = branchCards.length - unmasteredBranchCards.length;
  const branchMasteryPct =
    branchCards.length > 0
      ? Math.round((masteredBranchCount / branchCards.length) * 100)
      : 0;

  return (
    <section className="flex-1 min-w-0 bg-[#202020] border border-white/[0.06] rounded-xl p-4 sm:p-6 space-y-6">
      {/* Breadcrumb clicável */}
      <nav
        aria-label="Caminho hierárquico"
        className="flex items-center flex-wrap gap-1 text-xs text-slate-400 font-light"
      >
        <button
          type="button"
          onClick={() => onSelectDeck(null)}
          className="hover:text-white transition-colors"
        >
          Início
        </button>
        {breadcrumb.map((item, idx) => {
          const isLast = idx === breadcrumb.length - 1;
          return (
            <React.Fragment key={item.id}>
              <ChevronRight size={12} className="text-slate-600 shrink-0" />
              <button
                type="button"
                onClick={() => onSelectDeck(item.id)}
                className={`truncate max-w-[200px] sm:max-w-[260px] transition-colors ${
                  isLast
                    ? 'text-slate-100 font-normal'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.name}
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      {/* Cabeçalho do Deck + Lançadores de Modos de Jogo */}
      <div className="border-b border-white/[0.06] pb-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-lg sm:text-xl font-light tracking-tight text-white truncate">
                {deck.name}
              </h2>
              <button
                type="button"
                onClick={() => onEditDeck(deck)}
                title="Renomear ou editar descrição"
                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-white/[0.06] shrink-0"
              >
                <Pencil size={13} />
              </button>
            </div>
            {deck.description && (
              <p className="text-xs sm:text-[13px] text-slate-400 font-light max-w-2xl">
                {deck.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-xs text-slate-400 font-light tabular-nums">
              <span>
                <strong className="font-normal text-slate-200">
                  {stats.ownCardsCount}
                </strong>{' '}
                cards próprios
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <strong className="font-normal text-slate-200">
                  {stats.descendantCardsCount}
                </strong>{' '}
                de subdecks
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <strong className="font-normal text-slate-200">
                  {stats.totalCardsCount}
                </strong>{' '}
                no ramo
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <strong className="font-normal text-slate-200">
                  {stats.directSubdecksCount}
                </strong>{' '}
                subdecks diretos ({stats.totalSubdecksCount} totais)
              </span>
              <span className="text-slate-600">·</span>
              <span>
                Última atividade: {formatActivityDate(stats.lastActivityAt)}
              </span>
            </div>
          </div>

          {/* Ações do Deck + Modos de Jogo */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCreateCard(deck.id)}
              className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <Plus size={13} />
              <span>Novo card</span>
            </button>

            <button
              type="button"
              onClick={() => onCreateDeck(deck.id)}
              className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <Plus size={13} />
              <span>Novo subdeck</span>
            </button>

            {stats.ownCardsCount > 0 && stats.descendantCardsCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStudyCards(`${deck.name} (Próprios)`, ownCards, 'classic')
                }
                className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 flex items-center gap-1.5 transition-colors"
              >
                <Play size={12} />
                <span>Só próprios ({ownCards.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={branchCards.length === 0 || allFlashcards.length < 2}
              onClick={() => onStudyCards(`${deck.name} · Quiz`, branchCards, 'quiz')}
              title="Jogar modo Quiz com alternativas"
              className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 disabled:opacity-35 flex items-center gap-1.5 transition-colors"
            >
              <HelpCircle size={13} className="text-blue-400" />
              <span>Quiz</span>
            </button>

            <button
              type="button"
              disabled={branchCards.length < 2}
              onClick={() => onStudyCards(`${deck.name} · Pares`, branchCards, 'match')}
              title="Jogar modo Combinar Pares"
              className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 disabled:opacity-35 flex items-center gap-1.5 transition-colors"
            >
              <Grid2X2 size={13} className="text-emerald-400" />
              <span>Pares</span>
            </button>

            {unmasteredBranchCards.length > 0 &&
              unmasteredBranchCards.length < branchCards.length && (
                <button
                  type="button"
                  onClick={() =>
                    onStudyCards(
                      `${deck.name} · Pendentes`,
                      unmasteredBranchCards,
                      'classic'
                    )
                  }
                  className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] hover:bg-amber-500/[0.15] text-xs text-amber-200 flex items-center gap-1.5 transition-colors"
                >
                  <Flame size={13} />
                  <span>Pendentes ({unmasteredBranchCards.length})</span>
                </button>
              )}

            <button
              type="button"
              disabled={branchCards.length === 0}
              onClick={() => onStudyCards(deck.name, branchCards, 'classic')}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-35 flex items-center gap-1.5 transition-colors"
            >
              <Play size={13} />
              <span>Jogar 3D ({branchCards.length})</span>
            </button>
          </div>
        </div>

        {/* Progresso de domínio do ramo */}
        {branchCards.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>
                Domínio do ramo:{' '}
                <strong className="text-emerald-300 font-medium">
                  {branchMasteryPct}%
                </strong>
              </span>
              <span>
                {masteredBranchCount} dominados · {unmasteredBranchCards.length} pendentes
              </span>
            </div>
            <div className="h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-600 via-blue-400 to-emerald-400 rounded-full transition-[width] duration-500"
                style={{ width: `${branchMasteryPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Ações secundárias discretas do deck */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          <button
            type="button"
            onClick={() => onDuplicateDeck(deck)}
            className="hover:text-slate-200 flex items-center gap-1 transition-colors"
          >
            <Copy size={11} />
            <span>Duplicar subárvore</span>
          </button>
          <button
            type="button"
            onClick={() => onMoveDeckModal(deck)}
            className="hover:text-slate-200 flex items-center gap-1 transition-colors"
          >
            <FolderInput size={11} />
            <span>Mover deck</span>
          </button>
          <button
            type="button"
            onClick={() => onDeleteDeckModal(selectedNode)}
            className="hover:text-rose-400 flex items-center gap-1 transition-colors"
          >
            <Trash2 size={11} />
            <span>Excluir deck</span>
          </button>
        </div>
      </div>

      {/* Subdecks diretos */}
      {children.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
              Subdecks ({children.length})
            </h3>
          </div>

          <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-lg overflow-hidden bg-[#1c1c1c]">
            {children.map((child, idx) => (
              <div
                key={child.deck.id}
                onClick={() => onSelectDeck(child.deck.id)}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <Folder size={13} className="text-blue-400/80 shrink-0 stroke-[1.6]" />
                  <span className="text-[13px] font-normal text-slate-200 truncate">
                    {child.deck.name}
                  </span>
                  {child.deck.description && (
                    <span className="hidden md:inline text-xs text-slate-500 font-light truncate">
                      — {child.deck.description}
                    </span>
                  )}
                </div>

                <div
                  className="flex items-center justify-between sm:justify-end gap-3 pl-5 sm:pl-0 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] text-slate-500 font-light tabular-nums">
                    {child.stats.ownCardsCount} próprios ·{' '}
                    {child.stats.totalCardsCount} no ramo
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onReorderSibling(child.deck, 'up')}
                      title="Mover acima"
                      className="w-6 h-6 rounded flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/[0.06] disabled:opacity-25"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={idx >= children.length - 1}
                      onClick={() => onReorderSibling(child.deck, 'down')}
                      title="Mover abaixo"
                      className="w-6 h-6 rounded flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/[0.06] disabled:opacity-25"
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={child.stats.totalCardsCount === 0}
                      onClick={() => {
                        const ids = new Set(
                          collectSubtreeDeckIds(allDecks, child.deck.id)
                        );
                        onStudyCards(
                          child.deck.name,
                          allFlashcards.filter((c) => ids.has(c.deck_id)),
                          'classic'
                        );
                      }}
                      title="Jogar subdeck"
                      className="w-6 h-6 rounded flex items-center justify-center text-blue-400 hover:text-blue-200 hover:bg-blue-500/15 disabled:opacity-25"
                    >
                      <Play size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Barra de controle dos Flashcards (Escopo + Status + Modo de Visão + Busca) */}
      <div className="space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Próprios vs Consolidado */}
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#141414] p-0.5">
              <button
                type="button"
                onClick={() => onChangeCardScopeMode('own')}
                className={`px-3 py-1.5 rounded-md text-xs transition-colors tabular-nums ${
                  cardScopeMode === 'own'
                    ? 'bg-white/[0.1] text-white font-normal'
                    : 'text-slate-400 hover:text-slate-200 font-light'
                }`}
              >
                Próprios ({ownCards.length})
              </button>
              <button
                type="button"
                onClick={() => onChangeCardScopeMode('consolidated')}
                className={`px-3 py-1.5 rounded-md text-xs transition-colors tabular-nums ${
                  cardScopeMode === 'consolidated'
                    ? 'bg-white/[0.1] text-white font-normal'
                    : 'text-slate-400 hover:text-slate-200 font-light'
                }`}
              >
                Consolidado ({branchCards.length})
              </button>
            </div>

            {/* Filtro por status de domínio */}
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#141414] p-0.5 overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'Todos', count: statusCounts.all },
                  { id: 'new', label: 'Novos', count: statusCounts.new },
                  { id: 'pending', label: 'Pendentes', count: statusCounts.pending },
                  { id: 'mastered', label: 'Dominados', count: statusCounts.mastered },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] transition-colors tabular-nums whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-slate-400 hover:text-slate-200 font-light'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Alternador de visualização: Baralhos 3D vs Cartões 3D vs Lista */}
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#141414] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setCardViewMode('decks')}
                title="Baralhos 3D em caixinhas animadas"
                className={`px-2.5 py-1.5 rounded-md text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                  cardViewMode === 'decks'
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200 font-light'
                }`}
              >
                <Box size={12} />
                <span>Baralhos 3D</span>
              </button>
              <button
                type="button"
                onClick={() => setCardViewMode('cards')}
                title="Grade de cartões 3D retangulares"
                className={`px-2.5 py-1.5 rounded-md text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                  cardViewMode === 'cards'
                    ? 'bg-white/[0.12] text-white font-normal'
                    : 'text-slate-400 hover:text-slate-200 font-light'
                }`}
              >
                <LayoutGrid size={12} />
                <span>Cartões 3D</span>
              </button>
              <button
                type="button"
                onClick={() => setCardViewMode('list')}
                title="Visualização em lista compacta"
                className={`px-2.5 py-1.5 rounded-md text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                  cardViewMode === 'list'
                    ? 'bg-white/[0.12] text-white font-normal'
                    : 'text-slate-400 hover:text-slate-200 font-light'
                }`}
              >
                <List size={12} />
                <span>Lista</span>
              </button>
            </div>

            {/* Pesquisa contextual no ramo */}
            <div className="relative flex-1 sm:w-64">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
              />
              <input
                type="text"
                value={contextualQuery}
                onChange={(e) => onContextualQueryChange(e.target.value)}
                placeholder="Filtrar cards neste ramo..."
                className="w-full bg-[#141414] border border-white/[0.08] rounded-lg py-1.5 pl-8 pr-7 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-white/20"
              />
              {contextualQuery && (
                <button
                  type="button"
                  onClick={() => onContextualQueryChange('')}
                  aria-label="Limpar busca contextual"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Subdecks correspondentes na busca contextual */}
        {matchingSubdecksInContext.length > 0 && (
          <div className="rounded-lg border border-white/[0.06] bg-[#1c1c1c] p-3 space-y-1.5">
            <p className="text-[11px] text-slate-500">
              Subdecks encontrados neste ramo ({matchingSubdecksInContext.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {matchingSubdecksInContext.map((m) => (
                <button
                  key={m.deck.id}
                  type="button"
                  onClick={() => onSelectDeck(m.deck.id)}
                  className="text-left px-2.5 py-1 rounded border border-white/[0.08] bg-[#242424] hover:bg-white/[0.06] text-xs text-slate-200 transition-colors"
                >
                  {m.fullPath}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Barra de seleção múltipla em lote */}
        {selectedCardIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-blue-500/30 bg-blue-950/20">
            <span className="text-xs text-slate-200 tabular-nums">
              {selectedCardIds.size}{' '}
              {selectedCardIds.size === 1 ? 'card selecionado' : 'cards selecionados'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const chosen = allFlashcards.filter((c) =>
                    selectedCardIds.has(c.id)
                  );
                  onStudyCards(`Seleção (${chosen.length})`, chosen, 'classic');
                }}
                className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1"
              >
                <Play size={11} />
                <span>Jogar 3D</span>
              </button>
              {selectedCardIds.size >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const chosen = allFlashcards.filter((c) =>
                      selectedCardIds.has(c.id)
                    );
                    onStudyCards(`Pares (${chosen.length})`, chosen, 'match');
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-white/[0.1] bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 flex items-center gap-1"
                >
                  <Grid2X2 size={11} />
                  <span>Pares</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onMoveCardsModal(Array.from(selectedCardIds))}
                className="px-2.5 py-1.5 rounded-md border border-white/[0.1] bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 flex items-center gap-1"
              >
                <FolderInput size={11} />
                <span>Mover em lote</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteCards(Array.from(selectedCardIds))}
                className="px-2.5 py-1.5 rounded-md border border-rose-500/30 bg-rose-950/30 hover:bg-rose-950/50 text-xs text-rose-300 flex items-center gap-1"
              >
                <Trash2 size={11} />
                <span>Excluir</span>
              </button>
              <button
                type="button"
                onClick={onClearCardSelection}
                className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200"
              >
                Limpar
              </button>
            </div>
          </div>
        )}

        {/* Grade de Baralhos 3D / Cartões 3D ou Lista */}
        {(cardViewMode === 'decks' ? deckPacks.length === 0 : visibleCards.length === 0) ? (
          <div className="rounded-lg border border-dashed border-white/[0.08] py-12 px-4 text-center space-y-2.5">
            <p className="text-xs sm:text-sm text-slate-400 font-light">
              {contextualQuery
                ? 'Nenhum flashcard corresponde ao filtro neste ramo.'
                : statusFilter !== 'all'
                ? 'Nenhum flashcard nesta categoria de revisão.'
                : cardScopeMode === 'own' && stats.descendantCardsCount > 0
                ? 'Este deck não possui cards diretos, mas possui cards nos subdecks.'
                : 'Nenhum flashcard neste deck ainda.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {statusFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-xs text-slate-200 transition-colors"
                >
                  Mostrar todos os status
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onCreateCard(deck.id)}
                  className="px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-xs text-slate-200 transition-colors"
                >
                  Criar flashcard aqui
                </button>
              )}
              {cardScopeMode === 'own' && stats.descendantCardsCount > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeCardScopeMode('consolidated')}
                  className="px-3 py-1.5 rounded-md border border-white/[0.08] hover:bg-white/[0.05] text-xs text-slate-300 transition-colors"
                >
                  Ver {stats.descendantCardsCount} cards herdados de subdecks
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="border border-white/[0.06] rounded-xl overflow-hidden bg-[#181a1f]">
            {/* Cabeçalho de seleção e dica de uso */}
            <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 bg-[#1c1c1c]">
              <div className="flex items-center gap-3">
                {cardViewMode === 'decks' ? (
                  <span className="text-slate-300 font-normal tabular-nums">
                    {deckPacks.length}{' '}
                    {deckPacks.length === 1 ? 'baralho disponível' : 'baralhos disponíveis'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (allVisibleSelected) {
                        onClearCardSelection();
                      } else {
                        onSelectAllCards(visibleCardIds);
                      }
                    }}
                    className="flex items-center gap-2 hover:text-slate-200 transition-colors"
                  >
                    {allVisibleSelected ? (
                      <CheckSquare size={13} className="text-blue-400" />
                    ) : (
                      <Square size={13} />
                    )}
                    <span>
                      {allVisibleSelected
                        ? 'Desmarcar visíveis'
                        : `Selecionar todos (${visibleCards.length})`}
                    </span>
                  </button>
                )}

                {cardViewMode === 'cards' && flippedCardIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setFlippedCardIds(new Set())}
                    className="flex items-center gap-1 text-blue-400 hover:text-blue-300 transition-colors"
                  >
                    <RotateCcw size={11} />
                    <span>Desvirar todos ({flippedCardIds.size})</span>
                  </button>
                )}
              </div>

              <span className="hidden sm:inline">
                {cardViewMode === 'decks'
                  ? 'Passe o mouse para folhear as cartas ou clique na caixinha para abrir o baralho'
                  : cardViewMode === 'cards'
                  ? 'Clique em qualquer cartão para girar em 3D ou arraste para outro deck'
                  : 'Arraste pelo ícone lateral para mover para outro deck'}
              </span>
            </div>

            {cardViewMode === 'decks' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 p-4 sm:p-5 bg-[radial-gradient(rgba(59,130,246,0.05)_1px,transparent_1px)] [background-size:20px_20px]">
                {deckPacks.map((pack, idx) => (
                  <div
                    key={pack.key}
                    className="rounded-2xl border border-white/[0.06] bg-[#14161b]/90 hover:border-blue-500/35 p-3 flex flex-col justify-between gap-2 transition-colors"
                  >
                    <DeckBox3D
                      deckName={pack.deck.name}
                      description={pack.deck.description}
                      cardCount={pack.cards.length}
                      masteredCount={pack.masteredCount}
                      subdeckCount={pack.subdeckCount}
                      previewFront={pack.cards[0]?.front}
                      isOwnGroup={pack.isOwnGroup}
                      index={idx}
                      onOpen={() => {
                        playCardFlipSound(true);
                        if (pack.isSubdeckBranch) {
                          onSelectDeck(pack.deck.id);
                        } else if (pack.cards.length > 0) {
                          setCardViewMode('cards');
                        } else {
                          onCreateCard(pack.deck.id);
                        }
                      }}
                    />

                    {/* Barra discreta de ações rápidas abaixo da caixinha */}
                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/[0.05]">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={pack.cards.length === 0}
                          onClick={() =>
                            onStudyCards(pack.deck.name, pack.cards, 'classic')
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium disabled:opacity-35 inline-flex items-center gap-1 transition-colors"
                        >
                          <Play size={11} />
                          <span>Jogar</span>
                        </button>
                        <button
                          type="button"
                          disabled={pack.cards.length < 2}
                          onClick={() =>
                            onStudyCards(
                              `${pack.deck.name} · Pares`,
                              pack.cards,
                              'match'
                            )
                          }
                          title="Combinar Pares deste baralho"
                          className="w-7 h-7 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-emerald-300 disabled:opacity-30 flex items-center justify-center transition-colors"
                        >
                          <Grid2X2 size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={
                            pack.cards.length === 0 || allFlashcards.length < 2
                          }
                          onClick={() =>
                            onStudyCards(
                              `${pack.deck.name} · Quiz`,
                              pack.cards,
                              'quiz'
                            )
                          }
                          title="Quiz deste baralho"
                          className="w-7 h-7 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-blue-300 disabled:opacity-30 flex items-center justify-center transition-colors"
                        >
                          <HelpCircle size={12} />
                        </button>
                      </div>

                      {pack.cards.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (pack.isSubdeckBranch) {
                              onSelectDeck(pack.deck.id);
                            }
                            setCardViewMode('cards');
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                        >
                          <LayoutGrid size={11} />
                          <span>Ver cartas</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onCreateCard(pack.deck.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-blue-300 inline-flex items-center gap-1 transition-colors"
                        >
                          <Plus size={11} />
                          <span>Novo card</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : cardViewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 sm:p-4">
                {visibleCards.map((card, idx) => {
                  const isOwn = card.deck_id === deck.id;
                  const originNode = tree.nodeMap.get(card.deck_id);
                  const originPath = originNode?.fullPath ?? deck.name;
                  const isChecked = selectedCardIds.has(card.id);
                  const reviewInfo = formatReviewInfo(
                    tree.reviewByCardId.get(card.id)
                  );
                  const isFlippedCard = flippedCardIds.has(card.id);

                  return (
                    <div
                      key={card.id}
                      draggable
                      onDragStart={(e) => {
                        const idsToDrag =
                          isChecked && selectedCardIds.size > 0
                            ? Array.from(selectedCardIds)
                            : [card.id];
                        setDraggingCardIds(idsToDrag);
                        e.dataTransfer.setData(
                          'application/x-card-ids',
                          JSON.stringify(idsToDrag)
                        );
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => setDraggingCardIds([])}
                      className={`group rounded-2xl border p-2.5 space-y-2.5 transition-colors ${
                        isChecked
                          ? 'bg-blue-950/20 border-blue-500/40'
                          : 'bg-[#14161b] border-white/[0.06] hover:border-white/[0.12]'
                      }`}
                    >
                      {/* Barra externa de controles (fora do Flashcard3D clicável) */}
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            title="Arrastar para outro deck na barra lateral"
                            className="text-slate-600 group-hover:text-slate-400 cursor-grab active:cursor-grabbing hidden sm:inline-flex"
                          >
                            <GripVertical size={13} />
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleCardSelect(card.id)}
                            aria-label="Selecionar card"
                            className="w-5 h-5 flex items-center justify-center text-slate-500 hover:text-slate-200 shrink-0"
                          >
                            {isChecked ? (
                              <CheckSquare size={14} className="text-blue-400" />
                            ) : (
                              <Square size={14} />
                            )}
                          </button>

                          {isOwn ? (
                            <span className="text-[11px] text-slate-400 truncate">
                              Próprio
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectDeck(card.deck_id)}
                              title={originPath}
                              className="text-[11px] text-blue-300/80 hover:text-blue-200 truncate text-left transition-colors"
                            >
                              {originNode?.deck.name ?? originPath}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewCard(card, originPath)}
                            title="Abrir cartão em tela ampliada"
                            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
                          >
                            <Eye size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditCard(card)}
                            title="Editar card"
                            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMoveCardsModal([card.id])}
                            title="Mover para outro deck"
                            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
                          >
                            <FolderInput size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCards([card.id])}
                            title="Excluir card"
                            className="w-6 h-6 rounded flex items-center justify-center text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {/* Cartão Retangular 3D interativo */}
                      <Flashcard3D
                        front={card.front}
                        back={card.back}
                        flipped={isFlippedCard}
                        onFlip={(next) => handleToggleFlipGridCard(card.id, next)}
                        frontLabel={
                          isOwn ? deck.name : originNode?.deck.name ?? deck.name
                        }
                        backLabel="Resposta"
                        statusLabel={reviewInfo.label}
                        statusTone={reviewInfo.cardTone}
                        cardCounter={`#${String(idx + 1).padStart(2, '0')}`}
                        hint="Clique para virar em 3D"
                        compact
                        className="aspect-[16/10] min-h-[195px]"
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {visibleCards.map((card) => {
                  const isOwn = card.deck_id === deck.id;
                  const originNode = tree.nodeMap.get(card.deck_id);
                  const originPath = originNode?.fullPath ?? deck.name;
                  const isChecked = selectedCardIds.has(card.id);
                  const reviewInfo = formatReviewInfo(
                    tree.reviewByCardId.get(card.id)
                  );

                  return (
                    <div
                      key={card.id}
                      draggable
                      onDragStart={(e) => {
                        const idsToDrag =
                          isChecked && selectedCardIds.size > 0
                            ? Array.from(selectedCardIds)
                            : [card.id];
                        setDraggingCardIds(idsToDrag);
                        e.dataTransfer.setData(
                          'application/x-card-ids',
                          JSON.stringify(idsToDrag)
                        );
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => setDraggingCardIds([])}
                      className={`group px-3.5 py-3 flex items-start gap-2.5 transition-colors ${
                        isChecked ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      <div className="flex items-center gap-1 pt-0.5 shrink-0">
                        <span
                          title="Arrastar para outro deck na barra lateral"
                          className="text-slate-600 group-hover:text-slate-400 cursor-grab active:cursor-grabbing hidden sm:inline-flex"
                        >
                          <GripVertical size={13} />
                        </span>
                        <button
                          type="button"
                          onClick={() => onToggleCardSelect(card.id)}
                          aria-label="Selecionar card"
                          className="w-5 h-5 flex items-center justify-center text-slate-500 hover:text-slate-200"
                        >
                          {isChecked ? (
                            <CheckSquare size={14} className="text-blue-400" />
                          ) : (
                            <Square size={14} />
                          )}
                        </button>
                      </div>

                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span
                            className={`px-1.5 py-0.5 rounded font-normal ${
                              isOwn
                                ? 'bg-white/[0.08] text-slate-200'
                                : 'bg-[#242424] text-slate-400 border border-white/[0.07]'
                            }`}
                          >
                            {isOwn ? 'Próprio' : 'Herdado de subdeck'}
                          </span>

                          {!isOwn && (
                            <button
                              type="button"
                              onClick={() => onSelectDeck(card.deck_id)}
                              className="text-slate-400 hover:text-slate-200 truncate max-w-full sm:max-w-md text-left transition-colors"
                              title={originPath}
                            >
                              {originPath}
                            </button>
                          )}

                          <span className={`ml-auto text-[11px] ${reviewInfo.tone}`}>
                            {reviewInfo.label}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-5">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-[10px] uppercase tracking-[0.12em] text-slate-500">
                              Frente
                            </div>
                            <p className="text-[13px] text-slate-100 font-light leading-relaxed break-words whitespace-pre-wrap">
                              {card.front}
                            </p>
                          </div>

                          <div className="min-w-0 space-y-0.5 md:border-l md:border-white/[0.06] md:pl-4">
                            <div className="text-[10px] uppercase tracking-[0.12em] text-slate-500">
                              Verso
                            </div>
                            <p className="text-[13px] text-slate-300 font-light leading-relaxed break-words whitespace-pre-wrap">
                              {card.back}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPreviewCard(card, originPath)}
                          title="Visualizar flashcard 3D"
                          className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditCard(card)}
                          title="Editar card"
                          className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveCardsModal([card.id])}
                          title="Mover para outro deck"
                          className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
                        >
                          <FolderInput size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCards([card.id])}
                          title="Excluir card"
                          className="w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
