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
  Clock,
  Tag,
  Check,
  AlertTriangle,
  ArrowUpDown,
  Brain,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  FlashcardMemorySummary,
  FlashcardSessionType,
  SESSION_TYPE_OPTIONS,
} from '@/types/flashcardMemory';
import {
  buildMemorySummary,
  createInitialMemoryState,
} from '@/lib/flashcardMemoryEngine';
import {
  CardHistoryMetrics,
  DeckRecord,
  DeckTreeNode,
  EXTRA_CLASSIFICATION_PRESETS,
  FlashcardRecord,
} from '@/types/flashcardTree';
import {
  BuiltTreeResult,
  collectSubtreeDeckIds,
  getExtraClassificationMeta,
  normalizeClassifications,
} from '@/lib/flashcardTreeEngine';
import Flashcard3D, { Flashcard3DProps } from './Flashcard3D';
import { FlashcardRichRenderer } from './FlashcardRichRenderer';
import DeckBox3D from './DeckBox3D';
import { StudyGameMode } from './DeckStudySession';
import { playCardFlipSound } from '@/lib/flashcardAudio';

type UnseenFilter = 'all' | 'unseen' | 'stale_7d' | 'days_2_6' | 'recent';
type PerformanceFilter =
  | 'all'
  | 'critico'
  | 'with_errors'
  | 'atencao'
  | 'consolidado'
  | 'last_wrong';
type CardSortMode =
  | 'oldest_unseen'
  | 'most_errors'
  | 'least_correct'
  | 'lowest_accuracy'
  | 'newest_created';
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
  onUpdateCardClassifications: (cardId: string, classifications: string[]) => Promise<void>;
  onStudyCards: (
    title: string,
    cards: FlashcardRecord[],
    initialMode?: StudyGameMode
  ) => void;
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  onStartV2Session?: (
    tipoSessao: FlashcardSessionType,
    deckId: string | null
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

function getCardToneFromMetrics(
  metrics: CardHistoryMetrics | undefined
): NonNullable<Flashcard3DProps['statusTone']> {
  if (!metrics) return 'neutral';
  if (metrics.autoClass === 'consolidado') return 'mastered';
  if (
    metrics.autoClass === 'critico' ||
    metrics.autoClass === 'atencao' ||
    metrics.autoClass === 'esquecido'
  ) {
    return 'learning';
  }
  if (metrics.autoClass === 'recente') return 'reviewing';
  return 'neutral';
}

function sortCardsByMode(
  cards: FlashcardRecord[],
  mode: CardSortMode,
  metricsByCardId: Map<string, CardHistoryMetrics>
): FlashcardRecord[] {
  const copy = [...cards];
  const lastSeenMs = (cardId: string): number => {
    const iso = metricsByCardId.get(cardId)?.lastSeenAt;
    if (!iso) return -1; // Nunca visto vem antes na ordenação "Mais tempo sem ver"
    const parsed = Date.parse(iso);
    return Number.isNaN(parsed) ? -1 : parsed;
  };

  copy.sort((a, b) => {
    const mA = metricsByCardId.get(a.id);
    const mB = metricsByCardId.get(b.id);

    if (mode === 'oldest_unseen') {
      const tA = lastSeenMs(a.id);
      const tB = lastSeenMs(b.id);
      if (tA !== tB) return tA - tB;
      return Date.parse(a.created_at) - Date.parse(b.created_at);
    }

    if (mode === 'most_errors') {
      const eA = mA?.errorCount ?? 0;
      const eB = mB?.errorCount ?? 0;
      if (eA !== eB) return eB - eA;
      return lastSeenMs(a.id) - lastSeenMs(b.id);
    }

    if (mode === 'least_correct') {
      const cA = mA?.correctCount ?? 0;
      const cB = mB?.correctCount ?? 0;
      if (cA !== cB) return cA - cB;
      return (mB?.errorCount ?? 0) - (mA?.errorCount ?? 0);
    }

    if (mode === 'lowest_accuracy') {
      const accA = mA?.accuracyPct ?? -1;
      const accB = mB?.accuracyPct ?? -1;
      if (accA !== accB) return accA - accB;
      return (mB?.errorCount ?? 0) - (mA?.errorCount ?? 0);
    }

    // newest_created
    return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
  });

  return copy;
}

interface QuickTagMenuProps {
  card: FlashcardRecord;
  isOpen: boolean;
  onToggleOpen: () => void;
  onUpdateClassifications: (cardId: string, classifications: string[]) => Promise<void>;
}

function QuickTagMenu({
  card,
  isOpen,
  onToggleOpen,
  onUpdateClassifications,
}: QuickTagMenuProps) {
  const [customInput, setCustomInput] = useState('');
  const [saving, setSaving] = useState(false);
  const currentTags = normalizeClassifications(card.classifications);

  const toggleTag = async (tagId: string) => {
    if (saving) return;
    setSaving(true);
    const next = currentTags.includes(tagId)
      ? currentTags.filter((t) => t !== tagId)
      : [...currentTags, tagId];
    try {
      await onUpdateClassifications(card.id, next);
    } finally {
      setSaving(false);
    }
  };

  const addCustomTag = async () => {
    const clean = customInput.trim();
    if (!clean || saving) return;
    setSaving(true);
    const next = currentTags.includes(clean) ? currentTags : [...currentTags, clean];
    setCustomInput('');
    try {
      await onUpdateClassifications(card.id, next);
    } finally {
      setSaving(false);
    }
  };

  const customTags = currentTags.filter(
    (id) => !EXTRA_CLASSIFICATION_PRESETS.some((p) => p.id === id)
  );

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggleOpen}
        title="Gerenciar classificações extras"
        className={`h-6 px-2 rounded-md border text-[10.5px] inline-flex items-center gap-1 transition-colors ${
          isOpen
            ? 'border-blue-400/50 bg-blue-500/15 text-blue-200'
            : 'border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-slate-300'
        }`}
      >
        <Tag size={10} />
        <span>Classificar</span>
      </button>

      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 bottom-full mb-1.5 z-40 w-72 rounded-xl border border-white/[0.12] bg-[#16181f] shadow-2xl p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span className="font-medium">Classificações extras</span>
            <button
              type="button"
              onClick={onToggleOpen}
              className="text-slate-500 hover:text-white"
              aria-label="Fechar classificações"
            >
              <X size={13} />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {EXTRA_CLASSIFICATION_PRESETS.map((preset) => {
              const active = currentTags.includes(preset.id);
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={saving}
                  onClick={() => void toggleTag(preset.id)}
                  className={`px-2 py-1 rounded-md border text-[10.5px] inline-flex items-center gap-1 transition-all ${
                    active
                      ? preset.chipCls
                      : 'border-white/[0.08] bg-[#1e212a] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {active && <Check size={10} />}
                  <span>{preset.shortLabel}</span>
                </button>
              );
            })}
            {customTags.map((tag) => (
              <button
                key={tag}
                type="button"
                disabled={saving}
                onClick={() => void toggleTag(tag)}
                className="px-2 py-1 rounded-md border border-blue-400/40 bg-blue-500/15 text-blue-200 text-[10.5px] inline-flex items-center gap-1"
              >
                <Check size={10} />
                <span>{tag}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 pt-1 border-t border-white/[0.06]">
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void addCustomTag();
                }
              }}
              placeholder="Nova classificação..."
              className="flex-1 min-w-0 bg-[#101217] border border-white/[0.09] rounded-md px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-400/50"
            />
            <button
              type="button"
              disabled={!customInput.trim() || saving}
              onClick={() => void addCustomTag()}
              className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[10.5px] font-medium disabled:opacity-40"
            >
              Criar
            </button>
          </div>
        </div>
      )}
    </div>
  );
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
  onUpdateCardClassifications,
  onStudyCards,
  memorySummaries,
  onStartV2Session,
  setDraggingCardIds,
}: DeckContentPanelProps) {
  const [cardViewMode, setCardViewMode] = useState<CardViewMode>('decks');
  const [unseenFilter, setUnseenFilter] = useState<UnseenFilter>('all');
  const [performanceFilter, setPerformanceFilter] = useState<PerformanceFilter>('all');
  const [extraTagFilter, setExtraTagFilter] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<CardSortMode>('oldest_unseen');
  const [flippedCardIds, setFlippedCardIds] = useState<Set<string>>(() => new Set());
  const [openTagMenuCardId, setOpenTagMenuCardId] = useState<string | null>(null);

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

  // Contadores de Vistos Passados e Desempenho no escopo ativo
  const filterCounts = useMemo(() => {
    const unseen = {
      all: scopedBaseCards.length,
      unseen: 0,
      stale_7d: 0,
      days_2_6: 0,
      recent: 0,
    };
    const perf = {
      all: scopedBaseCards.length,
      critico: 0,
      with_errors: 0,
      atencao: 0,
      consolidado: 0,
      last_wrong: 0,
    };
    const extraCounts = new Map<string, number>();

    for (const card of scopedBaseCards) {
      const m = tree.metricsByCardId.get(card.id);
      if (!m) continue;

      if (m.unseenBucket === 'unseen') unseen.unseen += 1;
      else if (m.unseenBucket === 'recent') unseen.recent += 1;
      else if (m.unseenBucket === 'days_2_6') unseen.days_2_6 += 1;
      else unseen.stale_7d += 1;

      if (m.autoClass === 'critico') perf.critico += 1;
      if (m.errorCount > 0) perf.with_errors += 1;
      if (m.autoClass === 'atencao') perf.atencao += 1;
      if (m.autoClass === 'consolidado') perf.consolidado += 1;
      if (m.lastOutcome === 'wrong') perf.last_wrong += 1;

      for (const tag of m.extraClassifications) {
        extraCounts.set(tag, (extraCounts.get(tag) ?? 0) + 1);
      }
    }

    return { unseen, perf, extraCounts };
  }, [scopedBaseCards, tree.metricsByCardId]);

  const availableExtraTags = useMemo(() => {
    const presetIds = new Set<string>(EXTRA_CLASSIFICATION_PRESETS.map((p) => p.id));
    const list: { id: string; shortLabel: string; chipCls: string; count: number }[] = [];

    for (const preset of EXTRA_CLASSIFICATION_PRESETS) {
      list.push({
        id: preset.id,
        shortLabel: preset.shortLabel,
        chipCls: preset.chipCls,
        count: filterCounts.extraCounts.get(preset.id) ?? 0,
      });
    }

    for (const [tag, count] of filterCounts.extraCounts.entries()) {
      if (!presetIds.has(tag)) {
        const meta = getExtraClassificationMeta(tag);
        list.push({
          id: tag,
          shortLabel: meta.shortLabel,
          chipCls: meta.chipCls,
          count,
        });
      }
    }

    return list;
  }, [filterCounts.extraCounts]);

  const hasActiveFilters =
    unseenFilter !== 'all' ||
    performanceFilter !== 'all' ||
    extraTagFilter !== null ||
    contextualQuery.trim().length > 0;

  const visibleCards = useMemo(() => {
    if (!selectedNode) return [];

    const filtered = scopedBaseCards.filter((card) => {
      const m = tree.metricsByCardId.get(card.id);
      if (!m) return true;

      if (unseenFilter === 'unseen' && m.unseenBucket !== 'unseen') return false;
      if (unseenFilter === 'recent' && m.unseenBucket !== 'recent') return false;
      if (unseenFilter === 'days_2_6' && m.unseenBucket !== 'days_2_6') return false;
      if (
        unseenFilter === 'stale_7d' &&
        (m.daysUnseen === null || m.daysUnseen < 7)
      ) {
        return false;
      }

      if (performanceFilter === 'critico' && m.autoClass !== 'critico') return false;
      if (performanceFilter === 'with_errors' && m.errorCount === 0) return false;
      if (performanceFilter === 'atencao' && m.autoClass !== 'atencao') return false;
      if (performanceFilter === 'consolidado' && m.autoClass !== 'consolidado')
        return false;
      if (performanceFilter === 'last_wrong' && m.lastOutcome !== 'wrong') return false;

      if (extraTagFilter && !m.extraClassifications.includes(extraTagFilter)) {
        return false;
      }

      const q = contextualQuery.trim().toLowerCase();
      if (q) {
        const originPath = tree.nodeMap.get(card.deck_id)?.fullPath ?? '';
        const tagMatch = m.extraClassifications.some((t) =>
          getExtraClassificationMeta(t).label.toLowerCase().includes(q)
        );
        if (
          !card.front.toLowerCase().includes(q) &&
          !card.back.toLowerCase().includes(q) &&
          !originPath.toLowerCase().includes(q) &&
          !tagMatch
        ) {
          return false;
        }
      }

      return true;
    });

    return sortCardsByMode(filtered, sortMode, tree.metricsByCardId);
  }, [
    selectedNode,
    scopedBaseCards,
    tree.metricsByCardId,
    tree.nodeMap,
    unseenFilter,
    performanceFilter,
    extraTagFilter,
    contextualQuery,
    sortMode,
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
      unseenCount: number;
      staleCount: number;
      errorCardsCount: number;
      subdeckCount: number;
    }

    const summarizeCards = (cards: FlashcardRecord[]) => {
      let masteredCount = 0;
      let unseenCount = 0;
      let staleCount = 0;
      let errorCardsCount = 0;
      for (const c of cards) {
        const m = tree.metricsByCardId.get(c.id);
        if (!m) continue;
        if (m.autoClass === 'consolidado') masteredCount += 1;
        if (m.unseenBucket === 'unseen') unseenCount += 1;
        if (m.daysUnseen !== null && m.daysUnseen >= 7) staleCount += 1;
        if (m.errorCount > 0) errorCardsCount += 1;
      }
      return { masteredCount, unseenCount, staleCount, errorCardsCount };
    };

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
          ...summarizeCards(ownFiltered),
          subdeckCount: 0,
        });
      }

      for (const child of selectedNode.children) {
        const subtreeIds = new Set(collectSubtreeDeckIds(allDecks, child.deck.id));
        const childCards = visibleCards.filter((c) => subtreeIds.has(c.deck_id));
        if (!hasActiveFilters || childCards.length > 0) {
          packs.push({
            key: `branch-${child.deck.id}`,
            deck: child.deck,
            isOwnGroup: false,
            isSubdeckBranch: true,
            cards: childCards,
            ...summarizeCards(childCards),
            subdeckCount: child.stats.totalSubdecksCount,
          });
        }
      }
      return packs;
    }

    const cardsByDeck = new Map<string, FlashcardRecord[]>();
    for (const card of visibleCards) {
      const bucket = cardsByDeck.get(card.deck_id) ?? [];
      bucket.push(card);
      cardsByDeck.set(card.deck_id, bucket);
    }

    if (
      cardsByDeck.size === 0 &&
      !hasActiveFilters &&
      selectedNode.children.length === 0
    ) {
      packs.push({
        key: `empty-${selectedNode.deck.id}`,
        deck: selectedNode.deck,
        isOwnGroup: true,
        isSubdeckBranch: false,
        cards: [],
        masteredCount: 0,
        unseenCount: 0,
        staleCount: 0,
        errorCardsCount: 0,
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
        ...summarizeCards(cards),
        subdeckCount: 0,
      });
    }

    return packs;
  }, [
    allDecks,
    cardScopeMode,
    contextualQuery,
    hasActiveFilters,
    selectedNode,
    tree.metricsByCardId,
    tree.nodeMap,
    visibleCards,
  ]);

  const clearAllFilters = () => {
    setUnseenFilter('all');
    setPerformanceFilter('all');
    setExtraTagFilter(null);
    onContextualQueryChange('');
  };

  const renderV2MemoryStrip = (
    cardsScope: FlashcardRecord[],
    scopeDeckId: string | null
  ) => {
    if (cardsScope.length === 0) return null;
    const counts = {
      critico: 0,
      fraco: 0,
      estavel: 0,
      dominado: 0,
      sem_avaliacao: 0,
      graves: 0,
    };
    for (const c of cardsScope) {
      const sum =
        memorySummaries?.[c.id] ??
        buildMemorySummary(createInitialMemoryState(c.id));
      if (!sum.ativo) continue;
      if (sum.estado_memoria === 'CRITICO') counts.critico += 1;
      else if (sum.estado_memoria === 'FRACO') counts.fraco += 1;
      else if (sum.estado_memoria === 'ESTAVEL') counts.estavel += 1;
      else if (sum.estado_memoria === 'DOMINADO') counts.dominado += 1;
      else counts.sem_avaliacao += 1;

      if (sum.estado_grave) counts.graves += 1;
    }

    return (
      <div className="rounded-xl bg-[#181818] border border-white/[0.06] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-300 font-light">
            <Brain size={14} className="text-sky-400" />
            <span>Espelho de Memória (v2.0)</span>
            <span className="text-[11px] text-slate-500">
              · Sem agenda obrigatória
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
            <span className="px-2 py-0.5 rounded-md border border-rose-500/25 bg-rose-500/10 text-rose-300">
              Críticos: {counts.critico}
            </span>
            <span className="px-2 py-0.5 rounded-md border border-amber-500/25 bg-amber-500/10 text-amber-300">
              Fracos: {counts.fraco}
            </span>
            <span className="px-2 py-0.5 rounded-md border border-sky-500/25 bg-sky-500/10 text-sky-300">
              Estáveis: {counts.estavel}
            </span>
            <span className="px-2 py-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
              Dominados: {counts.dominado}
            </span>
            <span className="px-2 py-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] text-slate-400">
              Sem aval.: {counts.sem_avaliacao}
            </span>
            {counts.graves > 0 && (
              <span className="px-2 py-0.5 rounded-md border border-rose-400/45 bg-rose-500/20 text-rose-200 inline-flex items-center gap-1">
                <ShieldAlert size={11} />
                Graves: {counts.graves}
              </span>
            )}
          </div>
        </div>

        {onStartV2Session && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.05]">
            <span className="text-[10.5px] text-slate-500 inline-flex items-center gap-1 mr-1">
              <Sparkles size={11} className="text-amber-300" />
              Sessão dinâmica:
            </span>
            {SESSION_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onStartV2Session(opt.id, scopeDeckId)}
                title={opt.description}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-light transition-colors ${opt.accentCls}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  /* ──────────────────────────────────────────────────────────
   * MODO VISÃO GERAL (nenhum deck selecionado)
   * ────────────────────────────────────────────────────────── */
  if (!selectedNode) {
    const globalConsolidadoPct =
      tree.globalStats.totalCards > 0
        ? Math.round(
            (tree.globalStats.masteredCards / tree.globalStats.totalCards) * 100
          )
        : 0;
    const globalOldestQueue = sortCardsByMode(
      allFlashcards,
      'oldest_unseen',
      tree.metricsByCardId
    );
    const globalErrorCards = sortCardsByMode(
      allFlashcards.filter((c) => (tree.metricsByCardId.get(c.id)?.errorCount ?? 0) > 0),
      'most_errors',
      tree.metricsByCardId
    );

    return (
      <section className="flex-1 min-w-0 bg-[#202020] border border-white/[0.06] rounded-xl p-4 sm:p-6 space-y-6">
        <div className="border-b border-white/[0.06] pb-5 space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-light tracking-tight text-white">
                Flashcards · Vistos Passados
              </h2>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-light tabular-nums">
                <span>{tree.globalStats.totalDecks} decks</span>
                <span className="text-slate-600">·</span>
                <span>{tree.globalStats.totalCards} cards</span>
                <span className="text-slate-600">·</span>
                <span className="text-amber-300/90">
                  {tree.globalStats.unseenCards} nunca vistos
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-orange-300/90">
                  {tree.globalStats.staleCards} +7d sem ver
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-rose-300/90">
                  {tree.globalStats.errorCards} c/ erros
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-400/90">
                  ✓ {tree.globalStats.totalCorrectSum} acertos / ✕{' '}
                  {tree.globalStats.totalErrorSum} erros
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
                  onStudyCards('Quiz · Todos os Decks', globalOldestQueue, 'quiz')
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
                  onStudyCards('Pares · Todos os Decks', globalOldestQueue, 'match')
                }
                className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 disabled:opacity-35 flex items-center gap-1.5 transition-colors"
              >
                <Grid2X2 size={13} className="text-emerald-400" />
                <span>Pares</span>
              </button>
              {globalErrorCards.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onStudyCards(
                      'Mais Errados · Todos os Decks',
                      globalErrorCards,
                      'classic'
                    )
                  }
                  className="px-3 py-2 rounded-lg border border-rose-500/35 bg-rose-500/[0.1] hover:bg-rose-500/[0.18] text-xs text-rose-200 flex items-center gap-1.5 transition-colors"
                >
                  <AlertTriangle size={13} />
                  <span>Mais Errados ({globalErrorCards.length})</span>
                </button>
              )}
              <button
                type="button"
                disabled={globalOldestQueue.length === 0}
                onClick={() =>
                  onStudyCards(
                    'Vistos Passados · Mais Antigos',
                    globalOldestQueue,
                    'classic'
                  )
                }
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-40 flex items-center gap-1.5 transition-colors"
              >
                <Clock size={13} />
                <span>Jogar Mais Antigos ({globalOldestQueue.length})</span>
              </button>
            </div>
          </div>

          {tree.globalStats.totalCards > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>Consolidados ({globalConsolidadoPct}%)</span>
                <span>
                  {tree.globalStats.masteredCards} de {tree.globalStats.totalCards} cards
                </span>
              </div>
              <div className="h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 via-blue-400 to-emerald-400 rounded-full transition-[width] duration-500"
                  style={{ width: `${globalConsolidadoPct}%` }}
                />
              </div>
            </div>
          )}

        </div>

        {tree.roots.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <Layers size={24} className="mx-auto text-slate-500 stroke-[1.4]" />
            <p className="text-sm text-slate-300 font-light">
              Nenhum card fictício por aqui. Crie um deck raiz na barra lateral ou pelo botão acima para começar os seus próprios flashcards.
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
                      {root.stats.totalCardsCount} cards ·{' '}
                      {root.stats.unseenCount} nunca vistos ·{' '}
                      {root.stats.errorCardsCount} c/ erros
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
                          const sorted = sortCardsByMode(
                            allFlashcards.filter((c) => ids.has(c.deck_id)),
                            'oldest_unseen',
                            tree.metricsByCardId
                          );
                          onStudyCards(root.deck.name, sorted, 'classic');
                        }}
                        title="Jogar este ramo (mais antigos primeiro)"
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

  const branchOldestQueue = sortCardsByMode(
    branchCards,
    'oldest_unseen',
    tree.metricsByCardId
  );
  const branchErrorQueue = sortCardsByMode(
    branchCards.filter(
      (c) => (tree.metricsByCardId.get(c.id)?.errorCount ?? 0) > 0
    ),
    'most_errors',
    tree.metricsByCardId
  );
  const branchConsolidadoPct =
    branchCards.length > 0
      ? Math.round((stats.masteredCount / branchCards.length) * 100)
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

      {/* Cabeçalho do Deck + Lançadores de Vistos Passados */}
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
                  {stats.totalCardsCount}
                </strong>{' '}
                cards ({stats.ownCardsCount} próprios)
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-amber-300/90">
                {stats.unseenCount} nunca vistos
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-orange-300/90">
                {stats.staleCount} +7d sem ver
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-rose-300/90">
                {stats.errorCardsCount} c/ erros
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-emerald-400/90">
                ✓ {stats.totalCorrectSum} / ✕ {stats.totalErrorSum}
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

            <button
              type="button"
              disabled={branchCards.length === 0 || allFlashcards.length < 2}
              onClick={() =>
                onStudyCards(`${deck.name} · Quiz`, branchOldestQueue, 'quiz')
              }
              title="Jogar modo Quiz com alternativas"
              className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 disabled:opacity-35 flex items-center gap-1.5 transition-colors"
            >
              <HelpCircle size={13} className="text-blue-400" />
              <span>Quiz</span>
            </button>

            <button
              type="button"
              disabled={branchCards.length < 2}
              onClick={() =>
                onStudyCards(`${deck.name} · Pares`, branchOldestQueue, 'match')
              }
              title="Jogar modo Combinar Pares"
              className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#242424] hover:bg-white/[0.07] text-xs text-slate-200 disabled:opacity-35 flex items-center gap-1.5 transition-colors"
            >
              <Grid2X2 size={13} className="text-emerald-400" />
              <span>Pares</span>
            </button>

            {branchErrorQueue.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStudyCards(
                    `${deck.name} · Mais Errados`,
                    branchErrorQueue,
                    'classic'
                  )
                }
                className="px-3 py-2 rounded-lg border border-rose-500/35 bg-rose-500/[0.1] hover:bg-rose-500/[0.18] text-xs text-rose-200 flex items-center gap-1.5 transition-colors"
              >
                <Flame size={13} />
                <span>Treinar Erros ({branchErrorQueue.length})</span>
              </button>
            )}

            {hasActiveFilters && visibleCards.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStudyCards(`${deck.name} · Filtro`, visibleCards, 'classic')
                }
                className="px-3 py-2 rounded-lg border border-sky-500/35 bg-sky-500/[0.12] hover:bg-sky-500/[0.2] text-xs text-sky-200 flex items-center gap-1.5 transition-colors"
              >
                <Play size={12} />
                <span>Jogar Filtro ({visibleCards.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={branchOldestQueue.length === 0}
              onClick={() =>
                onStudyCards(
                  `${deck.name} · Vistos Passados`,
                  branchOldestQueue,
                  'classic'
                )
              }
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-35 flex items-center gap-1.5 transition-colors"
            >
              <Clock size={13} />
              <span>Mais Antigos ({branchOldestQueue.length})</span>
            </button>
          </div>
        </div>

        {/* Barra de Consolidação + Resumo Histórico */}
        {branchCards.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span>
                Consolidados no ramo:{' '}
                <strong className="text-emerald-300 font-medium">
                  {branchConsolidadoPct}%
                </strong>
              </span>
              <span>
                {stats.masteredCount} consolidados · {stats.unseenCount} nunca vistos ·{' '}
                {stats.errorCardsCount} com erros
              </span>
            </div>
            <div className="h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-600 via-blue-400 to-emerald-400 rounded-full transition-[width] duration-500"
                style={{ width: `${branchConsolidadoPct}%` }}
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
                    {child.stats.totalCardsCount} cards · {child.stats.unseenCount}{' '}
                    nunca vistos · {child.stats.errorCardsCount} c/ erros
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
                        const sorted = sortCardsByMode(
                          allFlashcards.filter((c) => ids.has(c.deck_id)),
                          'oldest_unseen',
                          tree.metricsByCardId
                        );
                        onStudyCards(child.deck.name, sorted, 'classic');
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

      {/* ── PAINEL DE CLASSIFICAÇÃO, VISTOS PASSADOS, ERROS/ACERTOS E CLASSIFICAÇÕES EXTRAS ── */}
      <div className="space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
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

            {/* Ordenação por Vistos Passados / Erros / Acertos */}
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#141414] px-2.5 py-1">
              <ArrowUpDown size={12} className="text-blue-400 shrink-0" />
              <select
                aria-label="Ordenar flashcards"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as CardSortMode)}
                className="bg-transparent text-[11px] text-slate-200 focus:outline-none cursor-pointer pr-1"
              >
                <option value="oldest_unseen" className="bg-[#181818]">
                  Ordenar: Mais tempo sem ver
                </option>
                <option value="most_errors" className="bg-[#181818]">
                  Ordenar: Mais erros primeiro
                </option>
                <option value="least_correct" className="bg-[#181818]">
                  Ordenar: Menos acertos primeiro
                </option>
                <option value="lowest_accuracy" className="bg-[#181818]">
                  Ordenar: Menor % de acerto
                </option>
                <option value="newest_created" className="bg-[#181818]">
                  Ordenar: Recém-criados
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alternador de visualização: Baralhos 3D vs Cartões 3D vs Lista */}
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#141414] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setCardViewMode('decks')}
                title="Baralhos em caixinhas animadas"
                className={`px-2.5 py-1.5 rounded-md text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                  cardViewMode === 'decks'
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200 font-light'
                }`}
              >
                <Box size={12} />
                <span>Baralhos</span>
              </button>
              <button
                type="button"
                onClick={() => setCardViewMode('cards')}
                title="Grade de cartões retangulares"
                className={`px-2.5 py-1.5 rounded-md text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                  cardViewMode === 'cards'
                    ? 'bg-white/[0.12] text-white font-normal'
                    : 'text-slate-400 hover:text-slate-200 font-light'
                }`}
              >
                <LayoutGrid size={12} />
                <span>Cartões</span>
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
            <div className="relative flex-1 sm:w-60">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
              />
              <input
                type="text"
                value={contextualQuery}
                onChange={(e) => onContextualQueryChange(e.target.value)}
                placeholder="Filtrar texto ou tag..."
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

        {/* Indicadores v2.0 limpos por estado de memória (substitui filtros antigos) */}
        <div className="rounded-xl border border-white/[0.06] bg-[#18191f] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
            {(() => {
              let critico = 0;
              let fraco = 0;
              let estavel = 0;
              let dominado = 0;
              let semAval = 0;
              let graves = 0;
              for (const c of scopedBaseCards) {
                const sum =
                  memorySummaries?.[c.id] ??
                  buildMemorySummary(createInitialMemoryState(c.id));
                if (!sum.ativo) continue;
                if (sum.estado_memoria === 'CRITICO') critico += 1;
                else if (sum.estado_memoria === 'FRACO') fraco += 1;
                else if (sum.estado_memoria === 'ESTAVEL') estavel += 1;
                else if (sum.estado_memoria === 'DOMINADO') dominado += 1;
                else semAval += 1;
                if (sum.estado_grave) graves += 1;
              }
              return (
                <>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      !hasActiveFilters
                        ? 'bg-blue-600 text-white font-medium'
                        : 'bg-[#121318] border border-white/[0.06] text-slate-400 hover:text-white'
                    }`}
                  >
                    Todos ({scopedBaseCards.length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPerformanceFilter(performanceFilter === 'critico' ? 'all' : 'critico')
                    }
                    className={`px-2.5 py-1 rounded-md border transition-colors ${
                      performanceFilter === 'critico'
                        ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                        : 'border-rose-500/25 bg-rose-500/10 text-rose-300'
                    }`}
                  >
                    Críticos: {critico}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPerformanceFilter(performanceFilter === 'atencao' ? 'all' : 'atencao')
                    }
                    className={`px-2.5 py-1 rounded-md border transition-colors ${
                      performanceFilter === 'atencao'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                        : 'border-amber-500/25 bg-amber-500/10 text-amber-300'
                    }`}
                  >
                    Fracos: {fraco}
                  </button>
                  <span className="px-2.5 py-1 rounded-md border border-sky-500/25 bg-sky-500/10 text-sky-300">
                    Estáveis: {estavel}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPerformanceFilter(
                        performanceFilter === 'consolidado' ? 'all' : 'consolidado'
                      )
                    }
                    className={`px-2.5 py-1 rounded-md border transition-colors ${
                      performanceFilter === 'consolidado'
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                        : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                    }`}
                  >
                    Dominados: {dominado}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setUnseenFilter(unseenFilter === 'unseen' ? 'all' : 'unseen')
                    }
                    className={`px-2.5 py-1 rounded-md border transition-colors ${
                      unseenFilter === 'unseen'
                        ? 'border-white/30 bg-white/[0.12] text-white'
                        : 'border-white/[0.08] bg-[#121318] text-slate-400'
                    }`}
                  >
                    Sem aval.: {semAval}
                  </button>
                  {graves > 0 && (
                    <span className="px-2.5 py-1 rounded-md border border-rose-400/45 bg-rose-500/20 text-rose-200 inline-flex items-center gap-1">
                      <ShieldAlert size={11} />
                      Graves: {graves}
                    </span>
                  )}
                </>
              );
            })()}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[11px] text-blue-300 hover:text-white underline-offset-2 hover:underline"
            >
              Limpar filtro
            </button>
          )}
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
                  const chosen = sortCardsByMode(
                    allFlashcards.filter((c) => selectedCardIds.has(c.id)),
                    sortMode,
                    tree.metricsByCardId
                  );
                  onStudyCards(`Seleção (${chosen.length})`, chosen, 'classic');
                }}
                className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1"
              >
                <Play size={11} />
                <span>Jogar</span>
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
              {hasActiveFilters
                ? 'Nenhum flashcard corresponde aos filtros de tempo sem ver, desempenho ou classificação.'
                : cardScopeMode === 'own' && stats.descendantCardsCount > 0
                ? 'Este deck não possui cards diretos, mas possui cards nos subdecks.'
                : 'Nenhum flashcard neste deck ainda.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-xs text-slate-200 transition-colors"
                >
                  Limpar todos os filtros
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
                  ? 'Passe o mouse para folhear ou clique na caixinha para abrir'
                  : cardViewMode === 'cards'
                  ? 'Clique no cartão para girar ou classifique abaixo'
                  : 'Arraste pelo ícone lateral para mover para outro deck'}
              </span>
            </div>

            {cardViewMode === 'decks' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 p-4 sm:p-5 bg-[radial-gradient(rgba(59,130,246,0.05)_1px,transparent_1px)] [background-size:20px_20px]">
                {deckPacks.map((pack, idx) => {
                  const packV2 = {
                    critico: 0,
                    fraco: 0,
                    estavel: 0,
                    dominado: 0,
                    semAvaliacao: 0,
                    graves: 0,
                  };
                  for (const c of pack.cards) {
                    const sum =
                      memorySummaries?.[c.id] ??
                      buildMemorySummary(createInitialMemoryState(c.id));
                    if (!sum.ativo) continue;
                    if (sum.estado_memoria === 'CRITICO') packV2.critico += 1;
                    else if (sum.estado_memoria === 'FRACO') packV2.fraco += 1;
                    else if (sum.estado_memoria === 'ESTAVEL') packV2.estavel += 1;
                    else if (sum.estado_memoria === 'DOMINADO') packV2.dominado += 1;
                    else packV2.semAvaliacao += 1;
                    if (sum.estado_grave) packV2.graves += 1;
                  }
                  return (
                  <div
                    key={pack.key}
                    className="rounded-2xl border border-white/[0.06] bg-[#14161b]/90 hover:border-blue-500/35 p-3 flex flex-col justify-between gap-2 transition-colors"
                  >
                    <DeckBox3D
                      deckName={pack.deck.name}
                      description={pack.deck.description}
                      cardCount={pack.cards.length}
                      masteredCount={packV2.dominado + packV2.estavel}
                      unseenCount={packV2.semAvaliacao}
                      staleCount={pack.staleCount}
                      errorCardsCount={packV2.critico}
                      subdeckCount={pack.subdeckCount}
                      previewFront={pack.cards[0]?.front}
                      isOwnGroup={pack.isOwnGroup}
                      index={idx}
                      v2Counts={packV2}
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
                  );
                })}
              </div>
            ) : cardViewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 sm:p-4">
                {visibleCards.map((card, idx) => {
                  const isOwn = card.deck_id === deck.id;
                  const originNode = tree.nodeMap.get(card.deck_id);
                  const originPath = originNode?.fullPath ?? deck.name;
                  const isChecked = selectedCardIds.has(card.id);
                  const metrics = tree.metricsByCardId.get(card.id);
                  const isFlippedCard = flippedCardIds.has(card.id);
                  const extraTags = metrics?.extraClassifications ?? [];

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
                        front={
                          <FlashcardRichRenderer
                            text={card.front}
                            content={card.front_content}
                            compact
                          />
                        }
                        back={
                          <FlashcardRichRenderer
                            text={card.back}
                            content={card.back_content}
                            compact
                          />
                        }
                        flipped={isFlippedCard}
                        onFlip={(next) => handleToggleFlipGridCard(card.id, next)}
                        frontLabel={
                          isOwn ? deck.name : originNode?.deck.name ?? deck.name
                        }
                        backLabel="Resposta"
                        statusLabel={metrics?.unseenLabel ?? 'Nunca visto'}
                        statusTone={getCardToneFromMetrics(metrics)}
                        cardCounter={`#${String(idx + 1).padStart(2, '0')}`}
                        hint="Clique para virar"
                        compact
                        className="aspect-[16/10] min-h-[195px]"
                      />

                      {/* Rodapé de Vistos Passados, Acertos/Erros e Classificações Extras */}
                      <div className="px-1 pt-0.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] tabular-nums">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {metrics && (
                              <span
                                className={`px-1.5 py-0.5 rounded border font-medium ${metrics.autoClassCls}`}
                              >
                                {metrics.autoClassLabel}
                              </span>
                            )}
                            <span className="text-emerald-300/90 font-medium">
                              ✓ {metrics?.correctCount ?? 0}
                            </span>
                            <span className="text-rose-300/90 font-medium">
                              ✕ {metrics?.errorCount ?? 0}
                            </span>
                            {metrics?.accuracyPct !== null && metrics?.accuracyPct !== undefined && (
                              <span className="text-slate-400">
                                ({metrics.accuracyPct}%)
                              </span>
                            )}
                          </div>

                          <QuickTagMenu
                            card={card}
                            isOpen={openTagMenuCardId === card.id}
                            onToggleOpen={() =>
                              setOpenTagMenuCardId((prev) =>
                                prev === card.id ? null : card.id
                              )
                            }
                            onUpdateClassifications={onUpdateCardClassifications}
                          />
                        </div>

                        {extraTags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {extraTags.map((tagId) => {
                              const meta = getExtraClassificationMeta(tagId);
                              return (
                                <button
                                  key={tagId}
                                  type="button"
                                  onClick={() =>
                                    setExtraTagFilter(
                                      extraTagFilter === tagId ? null : tagId
                                    )
                                  }
                                  title="Filtrar por esta classificação"
                                  className={`px-1.5 py-0.5 rounded border text-[10px] ${meta.chipCls}`}
                                >
                                  {meta.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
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
                  const metrics = tree.metricsByCardId.get(card.id);
                  const extraTags = metrics?.extraClassifications ?? [];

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

                          {metrics && (
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10.5px] font-medium ${metrics.autoClassCls}`}
                            >
                              {metrics.autoClassLabel}
                            </span>
                          )}

                          <span className="text-slate-400 tabular-nums">
                            {metrics?.unseenLabel ?? 'Nunca visto'}
                          </span>

                          <div className="ml-auto flex items-center gap-2 tabular-nums">
                            <span className="text-emerald-300/90 font-medium">
                              ✓ {metrics?.correctCount ?? 0}
                            </span>
                            <span className="text-rose-300/90 font-medium">
                              ✕ {metrics?.errorCount ?? 0}
                            </span>
                            <QuickTagMenu
                              card={card}
                              isOpen={openTagMenuCardId === card.id}
                              onToggleOpen={() =>
                                setOpenTagMenuCardId((prev) =>
                                  prev === card.id ? null : card.id
                                )
                              }
                              onUpdateClassifications={onUpdateCardClassifications}
                            />
                          </div>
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

                        {extraTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {extraTags.map((tagId) => {
                              const meta = getExtraClassificationMeta(tagId);
                              return (
                                <button
                                  key={tagId}
                                  type="button"
                                  onClick={() =>
                                    setExtraTagFilter(
                                      extraTagFilter === tagId ? null : tagId
                                    )
                                  }
                                  className={`px-1.5 py-0.5 rounded border text-[10px] ${meta.chipCls}`}
                                >
                                  {meta.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPreviewCard(card, originPath)}
                          title="Visualizar flashcard"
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
