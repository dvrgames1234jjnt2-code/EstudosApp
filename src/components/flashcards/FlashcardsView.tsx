'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  PanelLeft,
  X,
  Loader2,
  AlertCircle,
  RefreshCw,
  Brain,
  FolderTree,
  Play,
  Layers,
  Sparkles,
  Grid2X2,
  HelpCircle,
  Plus,
  LayoutGrid,
} from 'lucide-react';
import {
  DeckRecord,
  DeckTreeNode,
  FlashcardRecord,
  FlashcardTreeSnapshot,
  ReviewStatus,
  SearchResultItem,
  TreeExportPayload,
} from '@/types/flashcardTree';
import {
  buildDeckTree,
  collectSubtreeDeckIds,
  isDeckDescendantOrSelf,
  searchTree,
  sortDecks,
} from '@/lib/flashcardTreeEngine';
import {
  apiCreateCard,
  apiCreateDeck,
  apiDeleteCards,
  apiDeleteDeck,
  apiDuplicateDeck,
  apiImportTree,
  apiMoveCards,
  apiMoveDeck,
  apiRecordReview,
  apiReorderDecks,
  apiUpdateCard,
  apiUpdateCardClassifications,
  apiUpdateDeck,
  exportTreeJson,
  fetchTreeSnapshot,
  readSnapshotFromCache,
} from '@/services/flashcardTreeClient';
import DeckTreeSidebar from './DeckTreeSidebar';
import DeckContentPanel from './DeckContentPanel';
import DeckBox3D from './DeckBox3D';
import MemoryProgressPanel from './MemoryProgressPanel';
import DeckStudySession, { StudyGameMode, StudyQueueItem } from './DeckStudySession';
import {
  apiFetchMemoryBundle,
  MemoryDashboardBundle,
} from '@/services/flashcardMemoryClient';
import {
  buildMemorySummary,
  createInitialMemoryState,
  selectCardsForSession,
} from '@/lib/flashcardMemoryEngine';
import {
  FlashcardMemorySummary,
  FlashcardSessionType,
  SESSION_TYPE_OPTIONS,
} from '@/types/flashcardMemory';
import {
  CardFormModal,
  CardQuickPreviewModal,
  DeckFormModal,
  DeleteDeckModal,
  ImportExportModal,
  RecursivePickerModal,
} from './FlashcardTreeModals';

type ModalState =
  | { type: 'none' }
  | { type: 'create-deck'; parentId: string | null }
  | { type: 'edit-deck'; deck: DeckRecord }
  | { type: 'move-deck'; deck: DeckRecord }
  | { type: 'delete-deck'; node: DeckTreeNode }
  | { type: 'create-card'; deckId: string }
  | { type: 'edit-card'; card: FlashcardRecord }
  | { type: 'move-cards'; cardIds: string[] }
  | { type: 'preview-card'; card: FlashcardRecord; deckPath: string }
  | { type: 'import-export' };

function computeDefaultExpanded(decks: DeckRecord[]): Set<string> {
  const expanded = new Set<string>();
  const roots = decks.filter((d) => !d.parent_id);
  for (const r of roots) {
    expanded.add(r.id);
    for (const child of decks) {
      if (child.parent_id === r.id) {
        expanded.add(child.id);
      }
    }
  }
  return expanded;
}

export default function FlashcardsView() {
  const [snapshot, setSnapshot] = useState<FlashcardTreeSnapshot | null>(() =>
    readSnapshotFromCache()
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    () => readSnapshotFromCache() === null
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(() => {
    const cached = readSnapshotFromCache();
    if (!cached || cached.decks.length === 0) return null;
    const roots = sortDecks(cached.decks.filter((d) => !d.parent_id));
    return roots[0]?.id ?? cached.decks[0]?.id ?? null;
  });

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const cached = readSnapshotFromCache();
    return cached ? computeDefaultExpanded(cached.decks) : new Set();
  });

  const [globalSearch, setGlobalSearch] = useState('');
  const [contextualSearch, setContextualSearch] = useState('');
  const [cardScopeMode, setCardScopeMode] = useState<'own' | 'consolidated'>(
    'consolidated'
  );
  const [rawSelectedCardIds, setRawSelectedCardIds] = useState<Set<string>>(
    () => new Set()
  );

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<'overview' | 'play' | 'manage'>('overview');
  const [overviewDeckFilter, setOverviewDeckFilter] = useState<string>('all');
  const [selectedPlaySessionType, setSelectedPlaySessionType] =
    useState<FlashcardSessionType>('esquecendo');
  const [memoryBundle, setMemoryBundle] = useState<MemoryDashboardBundle | null>(null);
  const [draggingDeckId, setDraggingDeckId] = useState<string | null>(null);
  const [draggingCardIds, setDraggingCardIds] = useState<string[]>([]);
  const [modal, setModal] = useState<ModalState>({ type: 'none' });
  const [studySession, setStudySession] = useState<{
    title: string;
    items: StudyQueueItem[];
    initialMode: StudyGameMode;
  } | null>(null);

  const loadSnapshot = useCallback(async () => {
    setErrorBanner(null);
    try {
      const fresh = await fetchTreeSnapshot();
      setSnapshot(fresh);
      setExpandedIds((prev) =>
        prev.size > 0 && fresh.decks.some((d) => prev.has(d.id))
          ? prev
          : computeDefaultExpanded(fresh.decks)
      );
      setSelectedDeckId((prev) => {
        if (prev && fresh.decks.some((d) => d.id === prev)) return prev;
        const roots = sortDecks(fresh.decks.filter((d) => !d.parent_id));
        return roots[0]?.id ?? null;
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao carregar os flashcards.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchTreeSnapshot()
      .then((fresh) => {
        if (!active) return;
        setSnapshot(fresh);
        setExpandedIds((prev) =>
          prev.size > 0 && fresh.decks.some((d) => prev.has(d.id))
            ? prev
            : computeDefaultExpanded(fresh.decks)
        );
        setSelectedDeckId((prev) => {
          if (prev && fresh.decks.some((d) => d.id === prev)) return prev;
          const roots = sortDecks(fresh.decks.filter((d) => !d.parent_id));
          return roots[0]?.id ?? null;
        });
      })
      .catch((err) => {
        if (!active) return;
        setErrorBanner(
          err instanceof Error ? err.message : 'Falha ao carregar os flashcards.'
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    apiFetchMemoryBundle()
      .then((data) => setMemoryBundle(data))
      .catch(() => {});
  }, []);

  const decks = useMemo(() => snapshot?.decks ?? [], [snapshot]);
  const flashcards = useMemo(() => snapshot?.flashcards ?? [], [snapshot]);
  const reviews = useMemo(() => snapshot?.reviews ?? [], [snapshot]);

  const tree = useMemo(
    () => buildDeckTree(decks, flashcards, reviews),
    [decks, flashcards, reviews]
  );

  const selectedNode = useMemo(
    () => (selectedDeckId ? tree.nodeMap.get(selectedDeckId) ?? null : null),
    [selectedDeckId, tree.nodeMap]
  );

  // Garante que apenas IDs existentes permaneçam selecionados
  const selectedCardIds = useMemo(() => {
    if (rawSelectedCardIds.size === 0) return rawSelectedCardIds;
    const existing = new Set(flashcards.map((c) => c.id));
    const filtered = new Set<string>();
    for (const id of rawSelectedCardIds) {
      if (existing.has(id)) filtered.add(id);
    }
    return filtered;
  }, [flashcards, rawSelectedCardIds]);

  const globalSearchResults = useMemo(() => {
    if (!globalSearch.trim()) return [];
    return searchTree(globalSearch, decks, flashcards, tree.nodeMap);
  }, [globalSearch, decks, flashcards, tree.nodeMap]);

  const expandAncestorsOf = useCallback(
    (deckId: string | null, sourceDecks: DeckRecord[]) => {
      if (!deckId) return;
      const byId = new Map(sourceDecks.map((d) => [d.id, d]));
      setExpandedIds((prev) => {
        const next = new Set(prev);
        let cur: string | null = deckId;
        const visited = new Set<string>();
        while (cur && !visited.has(cur)) {
          visited.add(cur);
          next.add(cur);
          cur = byId.get(cur)?.parent_id ?? null;
        }
        return next;
      });
    },
    []
  );

  const handleToggleExpand = useCallback((deckId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(deckId)) next.delete(deckId);
      else next.add(deckId);
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    setExpandedIds(new Set(decks.map((d) => d.id)));
  }, [decks]);

  const handleCollapseAll = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  const handleSelectDeck = useCallback((deckId: string | null) => {
    setSelectedDeckId(deckId);
    setRawSelectedCardIds(new Set());
    setContextualSearch('');
  }, []);

  const handleSelectSearchResult = useCallback(
    (item: SearchResultItem) => {
      expandAncestorsOf(item.deckId, decks);
      setSelectedDeckId(item.deckId);
      setRawSelectedCardIds(new Set());
      if (item.type === 'card') {
        setContextualSearch(item.title.slice(0, 48));
        setCardScopeMode('own');
      } else {
        setContextualSearch('');
      }
      setGlobalSearch('');
    },
    [decks, expandAncestorsOf]
  );

  /* ── Operações de Decks ─────────────────────────────────── */
  const handleCreateOrEditDeck = async (values: {
    name: string;
    description: string;
  }) => {
    setErrorBanner(null);
    if (modal.type === 'create-deck') {
      const res = await apiCreateDeck({
        name: values.name,
        description: values.description,
        parent_id: modal.parentId,
      });
      setSnapshot(res.snapshot);
      expandAncestorsOf(res.createdId, res.snapshot.decks);
      setSelectedDeckId(res.createdId);
    } else if (modal.type === 'edit-deck') {
      const res = await apiUpdateDeck({
        id: modal.deck.id,
        name: values.name,
        description: values.description,
      });
      setSnapshot(res.snapshot);
    }
  };

  const handleMoveDeck = async (
    movingDeckId: string,
    targetParentId: string | null
  ) => {
    if (movingDeckId === targetParentId) return;
    if (isDeckDescendantOrSelf(decks, targetParentId, movingDeckId)) {
      setErrorBanner(
        'Não é possível mover um deck para dentro dele mesmo ou de um subdeck.'
      );
      return;
    }
    setErrorBanner(null);
    try {
      const res = await apiMoveDeck({
        id: movingDeckId,
        target_parent_id: targetParentId,
      });
      setSnapshot(res.snapshot);
      if (targetParentId) {
        expandAncestorsOf(targetParentId, res.snapshot.decks);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao mover deck.'
      );
    }
  };

  const handleDuplicateDeck = async (deck: DeckRecord) => {
    setErrorBanner(null);
    try {
      const res = await apiDuplicateDeck({
        id: deck.id,
        target_parent_id: deck.parent_id,
      });
      setSnapshot(res.snapshot);
      expandAncestorsOf(res.duplicatedRootId, res.snapshot.decks);
      setSelectedDeckId(res.duplicatedRootId);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao duplicar deck.'
      );
    }
  };

  const handleReorderSibling = async (
    deck: DeckRecord,
    direction: 'up' | 'down'
  ) => {
    const siblings = sortDecks(
      decks.filter((d) => (d.parent_id ?? null) === (deck.parent_id ?? null))
    );
    const idx = siblings.findIndex((s) => s.id === deck.id);
    if (idx < 0) return;
    const swapWith = direction === 'up' ? idx - 1 : idx + 1;
    if (swapWith < 0 || swapWith >= siblings.length) return;

    const ordered = [...siblings];
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(swapWith, 0, moved);

    setErrorBanner(null);
    try {
      const res = await apiReorderDecks({
        parent_id: deck.parent_id,
        ordered_ids: ordered.map((d) => d.id),
      });
      setSnapshot(res.snapshot);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao reordenar decks.'
      );
    }
  };

  const handleDeleteDeck = async (
    deckId: string,
    mode: 'cascade' | 'promote_children'
  ) => {
    setErrorBanner(null);
    const target = decks.find((d) => d.id === deckId);
    const res = await apiDeleteDeck({ id: deckId, mode });
    setSnapshot(res.snapshot);
    if (
      selectedDeckId &&
      !res.snapshot.decks.some((d) => d.id === selectedDeckId)
    ) {
      setSelectedDeckId(target?.parent_id ?? null);
    }
  };

  /* ── Operações de Cards ─────────────────────────────────── */
  const handleCreateOrEditCard = async (values: {
    front: string;
    back: string;
    deck_id: string;
    classifications: string[];
  }) => {
    setErrorBanner(null);
    if (modal.type === 'create-card') {
      const res = await apiCreateCard(values);
      setSnapshot(res.snapshot);
      expandAncestorsOf(values.deck_id, res.snapshot.decks);
    } else if (modal.type === 'edit-card') {
      const res = await apiUpdateCard({
        id: modal.card.id,
        ...values,
      });
      setSnapshot(res.snapshot);
    }
  };

  const handleUpdateCardClassifications = useCallback(
    async (cardId: string, classifications: string[]) => {
      setErrorBanner(null);
      try {
        const res = await apiUpdateCardClassifications({
          card_id: cardId,
          classifications,
        });
        setSnapshot(res.snapshot);
      } catch (err) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Falha ao atualizar classificações do flashcard.'
        );
      }
    },
    []
  );

  const handleMoveCards = async (cardIds: string[], targetDeckId: string) => {
    if (cardIds.length === 0) return;
    setErrorBanner(null);
    try {
      const res = await apiMoveCards({
        card_ids: cardIds,
        target_deck_id: targetDeckId,
      });
      setSnapshot(res.snapshot);
      setRawSelectedCardIds(new Set());
      expandAncestorsOf(targetDeckId, res.snapshot.decks);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao mover flashcards.'
      );
    }
  };

  const handleDeleteCards = async (cardIds: string[]) => {
    if (cardIds.length === 0) return;
    setErrorBanner(null);
    try {
      const res = await apiDeleteCards({ card_ids: cardIds });
      setSnapshot(res.snapshot);
      setRawSelectedCardIds((prev) => {
        const next = new Set(prev);
        for (const id of cardIds) next.delete(id);
        return next;
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao excluir flashcards.'
      );
    }
  };

  /* ── Estudo 3D ──────────────────────────────────────────── */
  const startStudy = useCallback(
    (
      title: string,
      cardsToStudy: FlashcardRecord[],
      initialMode: StudyGameMode = 'classic'
    ) => {
      if (cardsToStudy.length === 0) return;
      const items: StudyQueueItem[] = cardsToStudy.map((card) => {
        const node = tree.nodeMap.get(card.deck_id);
        return {
          card,
          deckName: node?.deck.name ?? 'Flashcard',
          deckPath: node?.fullPath ?? 'Raiz',
          metrics: tree.metricsByCardId.get(card.id),
        };
      });
      setStudySession({ title, items, initialMode });
    },
    [tree.metricsByCardId, tree.nodeMap]
  );

  const handleStudyBranch = useCallback(
    (deckId: string) => {
      const node = tree.nodeMap.get(deckId);
      if (!node) return;
      const branchIds = new Set(collectSubtreeDeckIds(decks, deckId));
      const branchCards = flashcards.filter((c) => branchIds.has(c.deck_id));
      startStudy(node.deck.name, branchCards, 'classic');
    },
    [decks, flashcards, startStudy, tree.nodeMap]
  );

  const handleStartV2SessionIn3D = useCallback(
    (tipoSessao: FlashcardSessionType, scopeDeckId: string | null) => {
      const allowedIds = scopeDeckId
        ? new Set(collectSubtreeDeckIds(decks, scopeDeckId))
        : null;
      const scopedCards = flashcards.filter(
        (c) => !allowedIds || allowedIds.has(c.deck_id)
      );
      const summaries = scopedCards.map((c) => {
        const existing = memoryBundle?.summaries?.[c.id];
        return existing ?? buildMemorySummary(createInitialMemoryState(c.id));
      });
      const selected = selectCardsForSession(summaries, tipoSessao, {
        limit: null,
        includeUnassessed: true,
      });
      if (selected.length === 0) {
        setErrorBanner(
          'Nenhum card elegível para este tipo de sessão neste deck.'
        );
        return;
      }
      const cardMap = new Map(scopedCards.map((c) => [c.id, c]));
      const orderedCards = selected
        .map((s) => cardMap.get(s.card_id))
        .filter((c): c is FlashcardRecord => Boolean(c));
      const sessionMeta = SESSION_TYPE_OPTIONS.find((o) => o.id === tipoSessao);
      const scopeLabel = scopeDeckId
        ? tree.deckMap.get(scopeDeckId)?.name ?? 'Deck'
        : 'Todos os Decks';
      startStudy(
        `${sessionMeta?.label ?? 'Sessão'} · ${scopeLabel}`,
        orderedCards,
        'classic'
      );
    },
    [decks, flashcards, memoryBundle?.summaries, startStudy, tree.deckMap]
  );

  const summarizeDeckCards = useCallback(
    (cardsToCount: FlashcardRecord[]) => {
      const counts = {
        total: 0,
        critico: 0,
        fraco: 0,
        estavel: 0,
        dominado: 0,
        sem_avaliacao: 0,
        graves: 0,
      };
      for (const c of cardsToCount) {
        const sum: FlashcardMemorySummary =
          memoryBundle?.summaries?.[c.id] ??
          buildMemorySummary(createInitialMemoryState(c.id));
        if (!sum.ativo) continue;
        counts.total += 1;
        if (sum.estado_memoria === 'CRITICO') counts.critico += 1;
        else if (sum.estado_memoria === 'FRACO') counts.fraco += 1;
        else if (sum.estado_memoria === 'ESTAVEL') counts.estavel += 1;
        else if (sum.estado_memoria === 'DOMINADO') counts.dominado += 1;
        else counts.sem_avaliacao += 1;
        if (sum.estado_grave) counts.graves += 1;
      }
      return counts;
    },
    [memoryBundle?.summaries]
  );

  const overviewScopedCards = useMemo(() => {
    if (overviewDeckFilter === 'all') return flashcards;
    const ids = new Set(collectSubtreeDeckIds(decks, overviewDeckFilter));
    return flashcards.filter((c) => ids.has(c.deck_id));
  }, [decks, flashcards, overviewDeckFilter]);

  const overviewCounts = useMemo(
    () => summarizeDeckCards(overviewScopedCards),
    [overviewScopedCards, summarizeDeckCards]
  );

  const deckListRows = useMemo(() => {
    return sortDecks(decks).map((deck) => {
      const branchIds = new Set(collectSubtreeDeckIds(decks, deck.id));
      const branchCards = flashcards.filter((c) => branchIds.has(c.deck_id));
      const node = tree.nodeMap.get(deck.id);
      return {
        deck,
        fullPath: node?.fullPath ?? deck.name,
        depth: node?.depth ?? 0,
        counts: summarizeDeckCards(branchCards),
        previewFront: branchCards[0]?.front,
        subdeckCount: node?.children.length ?? 0,
      };
    });
  }, [decks, flashcards, summarizeDeckCards, tree.nodeMap]);

  const handleRecordReview = useCallback(
    async (
      cardId: string,
      reviewStatus: ReviewStatus,
      confidence: number
    ) => {
      const res = await apiRecordReview({
        card_id: cardId,
        review_status: reviewStatus,
        confidence,
      });
      setSnapshot(res.snapshot);
    },
    []
  );

  /* ── Import / Export ─────────────────────────────────────── */
  const handleExportJson = async (rootDeckId: string | null) => {
    setErrorBanner(null);
    try {
      const payload = await exportTreeJson(rootDeckId);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const slug = rootDeckId
        ? (tree.deckMap.get(rootDeckId)?.name ?? 'deck')
            .toLowerCase()
            .replace(/[^a-z0-9]+/gi, '-')
        : 'flashcards-arvore-completa';
      anchor.href = url;
      anchor.download = `${slug}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao exportar estrutura.'
      );
    }
  };

  const handleImportJson = async (
    payload: TreeExportPayload,
    targetParentId: string | null
  ) => {
    const res = await apiImportTree({
      payload,
      target_parent_id: targetParentId,
    });
    setSnapshot(res.snapshot);
    if (targetParentId) {
      expandAncestorsOf(targetParentId, res.snapshot.decks);
    } else {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        for (const r of computeDefaultExpanded(res.snapshot.decks)) {
          next.add(r);
        }
        return next;
      });
    }
  };

  if (isLoading && !snapshot) {
    return (
      <div className="flex flex-col items-center justify-center py-28 gap-3 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-slate-300" />
        <p className="text-xs font-light">Carregando árvore de decks...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-slate-200">
      {/* Navegação por sessão (Visão Geral · Jogar · Gerenciar) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#202020] border border-white/[0.06] rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {workspaceMode === 'manage' && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden flex items-center gap-1.5 text-xs text-slate-300 hover:text-white pr-2 border-r border-white/[0.08]"
            >
              <PanelLeft size={14} />
              <span>Árvore</span>
            </button>
          )}
          <div className="inline-flex items-center rounded-xl bg-[#16181f] border border-white/[0.1] border-b-2 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setWorkspaceMode('overview')}
              className={`px-3 py-1.5 rounded-lg font-light inline-flex items-center gap-1.5 transition-colors ${
                workspaceMode === 'overview'
                  ? 'bg-sky-600/85 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Brain size={13} />
              <span>Visão Geral</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('play')}
              className={`px-3 py-1.5 rounded-lg font-light inline-flex items-center gap-1.5 transition-colors ${
                workspaceMode === 'play'
                  ? 'bg-blue-600/90 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Play size={13} />
              <span>Jogar</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('manage')}
              className={`px-3 py-1.5 rounded-lg font-light inline-flex items-center gap-1.5 transition-colors ${
                workspaceMode === 'manage'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FolderTree size={13} />
              <span>Gerenciar</span>
            </button>
          </div>
        </div>

        <span className="text-[11px] font-light text-slate-400 tabular-nums">
          {tree.globalStats.totalDecks} decks · {tree.globalStats.totalCards} cards
        </span>
      </div>

      {/* Banner de erro inline (sem window.alert) */}
      {errorBanner && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-rose-950/35 border border-rose-500/30 text-xs text-rose-300">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={14} className="shrink-0" />
            <span className="truncate">{errorBanner}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="hover:text-white flex items-center gap-1"
            >
              <RefreshCw size={12} />
              <span>Atualizar</span>
            </button>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Fechar aviso"
              className="hover:text-white"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* ── SESSÃO 1: VISÃO GERAL (Explorador à esquerda · Fileiras de Decks no meio · Seu Progresso à direita) ── */}
      {workspaceMode === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LADO ESQUERDO (3 COLS): Explorador de Decks */}
          <div className="hidden lg:block lg:col-span-3 sticky top-20 h-[calc(100dvh-7rem)] min-w-0">
            <DeckTreeSidebar
              roots={tree.roots}
              allDecks={decks}
              selectedDeckId={overviewDeckFilter === 'all' ? null : overviewDeckFilter}
              expandedIds={expandedIds}
              searchQuery={globalSearch}
              searchResults={globalSearchResults}
              onSearchChange={setGlobalSearch}
              onSelectDeck={(deckId) => {
                setOverviewDeckFilter(deckId ?? 'all');
                if (deckId) setSelectedDeckId(deckId);
              }}
              onSelectSearchResult={(item) => {
                handleSelectSearchResult(item);
                setOverviewDeckFilter(item.deckId);
              }}
              onToggleExpand={handleToggleExpand}
              onExpandAll={handleExpandAll}
              onCollapseAll={handleCollapseAll}
              onCreateDeck={(parentId) => setModal({ type: 'create-deck', parentId })}
              onEditDeck={(deck) => setModal({ type: 'edit-deck', deck })}
              onDuplicateDeck={(deck) => void handleDuplicateDeck(deck)}
              onMoveDeckModal={(deck) => setModal({ type: 'move-deck', deck })}
              onDeleteDeckModal={(deck) => {
                const node = tree.nodeMap.get(deck.id);
                if (node) setModal({ type: 'delete-deck', node });
              }}
              onStudyBranch={handleStudyBranch}
              onExportBranch={(id) => void handleExportJson(id)}
              onOpenImportExport={() => setModal({ type: 'import-export' })}
              onDropDeck={(movingId, targetParentId) =>
                void handleMoveDeck(movingId, targetParentId)
              }
              onDropCardsToDeck={(ids, targetDeckId) =>
                void handleMoveCards(ids, targetDeckId)
              }
              onReorderSibling={(deck, dir) => void handleReorderSibling(deck, dir)}
              draggingDeckId={draggingDeckId}
              setDraggingDeckId={setDraggingDeckId}
              draggingCardIds={draggingCardIds}
            />
          </div>

          {/* MEIO (5 COLS): Decks sempre em fileiras */}
          <section className="lg:col-span-5 min-w-0 rounded-xl border border-white/[0.06] bg-[#181a1f] overflow-hidden">
            {(() => {
              const activeOverviewNode =
                overviewDeckFilter !== 'all'
                  ? tree.nodeMap.get(overviewDeckFilter) ?? null
                  : null;
              const visibleOverviewDecks = activeOverviewNode
                ? activeOverviewNode.children.length > 0
                  ? [activeOverviewNode.deck, ...activeOverviewNode.children.map((c) => c.deck)]
                  : [activeOverviewNode.deck]
                : sortDecks(decks.filter((d) => d.parent_id === null));

              return (
                <>
                  <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#1c1c1c] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-300 font-normal tabular-nums">
                      {visibleOverviewDecks.length}{' '}
                      {visibleOverviewDecks.length === 1
                        ? 'baralho disponível'
                        : 'baralhos disponíveis'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWorkspaceMode('play')}
                      className="text-[11px] font-light text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                    >
                      <Play size={11} />
                      <span>Sessão de jogar</span>
                    </button>
                  </div>

                  {visibleOverviewDecks.length === 0 ? (
                    <div className="py-14 px-4 text-center space-y-2.5">
                      <p className="text-xs font-light text-slate-400">
                        Nenhum deck criado ainda.
                      </p>
                      <button
                        type="button"
                        onClick={() => setModal({ type: 'create-deck', parentId: null })}
                        className="btn-carton px-3.5 py-1.5 bg-blue-600/85 hover:bg-blue-500 border-blue-400/50 text-xs font-light text-white inline-flex items-center gap-1.5"
                      >
                        <Plus size={12} />
                        Criar primeiro deck
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-[radial-gradient(rgba(59,130,246,0.05)_1px,transparent_1px)] [background-size:20px_20px]">
                      {visibleOverviewDecks.map((deck, idx) => {
                        const isDirectSelected =
                          activeOverviewNode &&
                          deck.id === activeOverviewNode.deck.id &&
                          activeOverviewNode.children.length > 0;
                        const branchIds = isDirectSelected
                          ? new Set([deck.id])
                          : new Set(collectSubtreeDeckIds(decks, deck.id));
                        const packCards = flashcards.filter((c) => branchIds.has(c.deck_id));
                        const packCounts = summarizeDeckCards(packCards);
                        const node = tree.nodeMap.get(deck.id);

                        return (
                          <div
                            key={`${deck.id}-${isDirectSelected ? 'own' : 'branch'}`}
                            className="rounded-2xl border border-white/[0.06] bg-[#14161b]/90 hover:border-blue-500/35 p-3 flex flex-col justify-between gap-2 transition-colors"
                          >
                            <DeckBox3D
                              deckName={deck.name}
                              description={deck.description}
                              cardCount={packCards.length}
                              masteredCount={packCounts.dominado + packCounts.estavel}
                              unseenCount={packCounts.sem_avaliacao}
                              errorCardsCount={packCounts.critico}
                              subdeckCount={isDirectSelected ? 0 : node?.children.length ?? 0}
                              previewFront={packCards[0]?.front}
                              isOwnGroup={Boolean(isDirectSelected)}
                              index={idx}
                              v2Counts={{
                                critico: packCounts.critico,
                                fraco: packCounts.fraco,
                                estavel: packCounts.estavel,
                                dominado: packCounts.dominado,
                                semAvaliacao: packCounts.sem_avaliacao,
                                graves: packCounts.graves,
                              }}
                              onOpen={() => {
                                if (!isDirectSelected && (node?.children.length ?? 0) > 0) {
                                  setOverviewDeckFilter(deck.id);
                                  expandAncestorsOf(deck.id, decks);
                                } else {
                                  setSelectedDeckId(deck.id);
                                  setWorkspaceMode('manage');
                                }
                              }}
                            />

                            <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/[0.05]">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={packCards.length === 0}
                                  onClick={() => startStudy(deck.name, packCards, 'classic')}
                                  className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium disabled:opacity-35 inline-flex items-center gap-1 transition-colors"
                                >
                                  <Play size={11} />
                                  <span>Jogar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={packCards.length < 2}
                                  onClick={() =>
                                    startStudy(`${deck.name} · Pares`, packCards, 'match')
                                  }
                                  title="Combinar Pares"
                                  className="w-7 h-7 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-emerald-300 disabled:opacity-30 flex items-center justify-center transition-colors"
                                >
                                  <Grid2X2 size={12} />
                                </button>
                                <button
                                  type="button"
                                  disabled={packCards.length === 0 || flashcards.length < 2}
                                  onClick={() =>
                                    startStudy(`${deck.name} · Quiz`, packCards, 'quiz')
                                  }
                                  title="Quiz"
                                  className="w-7 h-7 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-blue-300 disabled:opacity-30 flex items-center justify-center transition-colors"
                                >
                                  <HelpCircle size={12} />
                                </button>
                              </div>

                              {packCards.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedDeckId(deck.id);
                                    setWorkspaceMode('manage');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                                >
                                  <LayoutGrid size={11} />
                                  <span>Ver cartas</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setModal({ type: 'create-card', deckId: deck.id })}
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
                  )}
                </>
              );
            })()}
          </section>

          {/* LADO DIREITO (4 COLS): Seu Progresso */}
          <div className="lg:col-span-4 min-w-0">
            <MemoryProgressPanel
              counts={overviewCounts}
              decks={sortDecks(decks)}
              nodeMap={tree.nodeMap}
              selectedDeckFilter={overviewDeckFilter}
              onChangeDeckFilter={setOverviewDeckFilter}
              totalGlobalCards={tree.globalStats.totalCards}
              onStartSessionType={(tipo) => {
                setSelectedPlaySessionType(tipo);
                handleStartV2SessionIn3D(
                  tipo,
                  overviewDeckFilter === 'all' ? null : overviewDeckFilter
                );
              }}
            />
          </div>
        </div>
      )}

      {/* ── SESSÃO 2: JOGAR (Escolher objetivo e deck organizadinho) ── */}
      {workspaceMode === 'play' && (
        <div className="space-y-4">
          <section className="card-editorial p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-light tracking-tight text-white flex items-center gap-2">
                  <Sparkles size={15} className="text-amber-300" />
                  Escolha o objetivo e o deck para jogar
                </h2>
                <p className="text-[11px] font-light text-slate-400">
                  Selecione o foco da sessão e clique no deck desejado quando quiser iniciar.
                </p>
              </div>
              <button
                type="button"
                disabled={flashcards.length === 0}
                onClick={() => handleStartV2SessionIn3D(selectedPlaySessionType, null)}
                className="btn-carton px-4 py-2 bg-blue-600/90 hover:bg-blue-500 border-blue-400/50 text-xs font-light text-white disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                <Play size={13} />
                Jogar todos os decks ({flashcards.length})
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {SESSION_TYPE_OPTIONS.map((opt) => {
                const active = selectedPlaySessionType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedPlaySessionType(opt.id)}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-sky-400/70 bg-sky-500/15 text-white'
                        : 'border-white/[0.08] bg-[#141822] hover:bg-white/[0.04] text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-normal">{opt.label}</div>
                    <div className="text-[11px] font-light text-slate-400 mt-0.5">
                      {opt.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card-editorial p-5">
            {deckListRows.length === 0 ? (
              <p className="py-10 text-center text-xs font-light text-slate-400">
                Nenhum deck disponível para jogar ainda.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {deckListRows
                  .filter((r) => r.deck.parent_id === null)
                  .map(({ deck, counts, previewFront, subdeckCount }, idx) => (
                    <DeckBox3D
                      key={deck.id}
                      deckName={deck.name}
                      description={deck.description}
                      cardCount={counts.total}
                      masteredCount={counts.dominado + counts.estavel}
                      unseenCount={counts.sem_avaliacao}
                      errorCardsCount={counts.critico}
                      subdeckCount={subdeckCount}
                      previewFront={previewFront}
                      index={idx}
                      v2Counts={{
                        critico: counts.critico,
                        fraco: counts.fraco,
                        estavel: counts.estavel,
                        dominado: counts.dominado,
                        semAvaliacao: counts.sem_avaliacao,
                        graves: counts.graves,
                      }}
                      onOpen={() => handleStartV2SessionIn3D(selectedPlaySessionType, deck.id)}
                    />
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ── SESSÃO 3: GERENCIAR (Árvore completa & edição de cards) ── */}
      {workspaceMode === 'manage' && (
      <div className="flex flex-col lg:flex-row items-stretch lg:items-start gap-4">
        {/* Sidebar Desktop */}
        <div className="hidden lg:block w-72 xl:w-80 shrink-0 sticky top-20 h-[calc(100dvh-7rem)]">
          <DeckTreeSidebar
            roots={tree.roots}
            allDecks={decks}
            selectedDeckId={selectedDeckId}
            expandedIds={expandedIds}
            searchQuery={globalSearch}
            searchResults={globalSearchResults}
            onSearchChange={setGlobalSearch}
            onSelectDeck={handleSelectDeck}
            onSelectSearchResult={handleSelectSearchResult}
            onToggleExpand={handleToggleExpand}
            onExpandAll={handleExpandAll}
            onCollapseAll={handleCollapseAll}
            onCreateDeck={(parentId) => setModal({ type: 'create-deck', parentId })}
            onEditDeck={(deck) => setModal({ type: 'edit-deck', deck })}
            onDuplicateDeck={(deck) => void handleDuplicateDeck(deck)}
            onMoveDeckModal={(deck) => setModal({ type: 'move-deck', deck })}
            onDeleteDeckModal={(deck) => {
              const node = tree.nodeMap.get(deck.id);
              if (node) setModal({ type: 'delete-deck', node });
            }}
            onStudyBranch={handleStudyBranch}
            onExportBranch={(id) => void handleExportJson(id)}
            onOpenImportExport={() => setModal({ type: 'import-export' })}
            onDropDeck={(movingId, targetParentId) =>
              void handleMoveDeck(movingId, targetParentId)
            }
            onDropCardsToDeck={(ids, targetDeckId) =>
              void handleMoveCards(ids, targetDeckId)
            }
            onReorderSibling={(deck, dir) => void handleReorderSibling(deck, dir)}
            draggingDeckId={draggingDeckId}
            setDraggingDeckId={setDraggingDeckId}
            draggingCardIds={draggingCardIds}
          />
        </div>

        {/* Drawer Mobile */}
        {mobileDrawerOpen && (
          <div
            className="fixed inset-0 z-[105] bg-black/75 lg:hidden flex"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <div
              className="w-[86vw] max-w-xs h-full p-2 bg-[#191919]"
              onClick={(e) => e.stopPropagation()}
            >
              <DeckTreeSidebar
                roots={tree.roots}
                allDecks={decks}
                selectedDeckId={selectedDeckId}
                expandedIds={expandedIds}
                searchQuery={globalSearch}
                searchResults={globalSearchResults}
                onSearchChange={setGlobalSearch}
                onSelectDeck={handleSelectDeck}
                onSelectSearchResult={handleSelectSearchResult}
                onToggleExpand={handleToggleExpand}
                onExpandAll={handleExpandAll}
                onCollapseAll={handleCollapseAll}
                onCreateDeck={(parentId) =>
                  setModal({ type: 'create-deck', parentId })
                }
                onEditDeck={(deck) => setModal({ type: 'edit-deck', deck })}
                onDuplicateDeck={(deck) => void handleDuplicateDeck(deck)}
                onMoveDeckModal={(deck) => setModal({ type: 'move-deck', deck })}
                onDeleteDeckModal={(deck) => {
                  const node = tree.nodeMap.get(deck.id);
                  if (node) setModal({ type: 'delete-deck', node });
                }}
                onStudyBranch={handleStudyBranch}
                onExportBranch={(id) => void handleExportJson(id)}
                onOpenImportExport={() => setModal({ type: 'import-export' })}
                onDropDeck={(movingId, targetParentId) =>
                  void handleMoveDeck(movingId, targetParentId)
                }
                onDropCardsToDeck={(ids, targetDeckId) =>
                  void handleMoveCards(ids, targetDeckId)
                }
                onReorderSibling={(deck, dir) =>
                  void handleReorderSibling(deck, dir)
                }
                draggingDeckId={draggingDeckId}
                setDraggingDeckId={setDraggingDeckId}
                draggingCardIds={draggingCardIds}
                onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Conteúdo do Deck Selecionado */}
        <DeckContentPanel
          selectedNode={selectedNode}
          tree={tree}
          allDecks={decks}
          allFlashcards={flashcards}
          cardScopeMode={cardScopeMode}
          onChangeCardScopeMode={setCardScopeMode}
          contextualQuery={contextualSearch}
          onContextualQueryChange={setContextualSearch}
          selectedCardIds={selectedCardIds}
          onToggleCardSelect={(cardId) =>
            setRawSelectedCardIds((prev) => {
              const next = new Set(prev);
              if (next.has(cardId)) next.delete(cardId);
              else next.add(cardId);
              return next;
            })
          }
          onSelectAllCards={(ids) => setRawSelectedCardIds(new Set(ids))}
          onClearCardSelection={() => setRawSelectedCardIds(new Set())}
          onSelectDeck={handleSelectDeck}
          onCreateDeck={(parentId) => setModal({ type: 'create-deck', parentId })}
          onEditDeck={(deck) => setModal({ type: 'edit-deck', deck })}
          onDuplicateDeck={(deck) => void handleDuplicateDeck(deck)}
          onMoveDeckModal={(deck) => setModal({ type: 'move-deck', deck })}
          onDeleteDeckModal={(node) => setModal({ type: 'delete-deck', node })}
          onReorderSibling={(deck, dir) => void handleReorderSibling(deck, dir)}
          onCreateCard={(deckId) => setModal({ type: 'create-card', deckId })}
          onEditCard={(card) => setModal({ type: 'edit-card', card })}
          onPreviewCard={(card, deckPath) =>
            setModal({ type: 'preview-card', card, deckPath })
          }
          onMoveCardsModal={(cardIds) => setModal({ type: 'move-cards', cardIds })}
          onDeleteCards={(cardIds) => void handleDeleteCards(cardIds)}
          onUpdateCardClassifications={handleUpdateCardClassifications}
          onStudyCards={startStudy}
          memorySummaries={memoryBundle?.summaries}
          onStartV2Session={handleStartV2SessionIn3D}
          setDraggingCardIds={setDraggingCardIds}
        />
      </div>
      )}

      {/* Modais */}
      {modal.type === 'create-deck' && (
        <DeckFormModal
          key={`create-deck-${modal.parentId ?? 'root'}`}
          mode="create"
          parentId={modal.parentId}
          allDecks={decks}
          onSubmit={handleCreateOrEditDeck}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'edit-deck' && (
        <DeckFormModal
          key={`edit-deck-${modal.deck.id}`}
          mode="edit"
          initialDeck={modal.deck}
          parentId={modal.deck.parent_id}
          allDecks={decks}
          onSubmit={handleCreateOrEditDeck}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'create-card' && (
        <CardFormModal
          key={`create-card-${modal.deckId}`}
          mode="create"
          defaultDeckId={modal.deckId}
          allDecks={decks}
          nodeMap={tree.nodeMap}
          onSubmit={handleCreateOrEditCard}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'edit-card' && (
        <CardFormModal
          key={`edit-card-${modal.card.id}`}
          mode="edit"
          initialCard={modal.card}
          defaultDeckId={modal.card.deck_id}
          allDecks={decks}
          nodeMap={tree.nodeMap}
          onSubmit={handleCreateOrEditCard}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'move-deck' && (
        <RecursivePickerModal
          key={`move-deck-${modal.deck.id}`}
          mode="move-deck"
          title={`Mover "${modal.deck.name}"`}
          subtitle="Escolha o deck pai de destino (ou Raiz)"
          roots={tree.roots}
          allDecks={decks}
          movingDeckId={modal.deck.id}
          initialTargetId={modal.deck.parent_id}
          onConfirm={(targetParentId) =>
            handleMoveDeck(modal.deck.id, targetParentId)
          }
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'move-cards' && (
        <RecursivePickerModal
          key={`move-cards-${modal.cardIds.join(',')}`}
          mode="move-cards"
          title={`Mover ${modal.cardIds.length} ${
            modal.cardIds.length === 1 ? 'flashcard' : 'flashcards'
          }`}
          subtitle="Selecione o deck de destino na árvore"
          roots={tree.roots}
          allDecks={decks}
          initialTargetId={selectedDeckId}
          onConfirm={async (targetDeckId) => {
            if (targetDeckId) {
              await handleMoveCards(modal.cardIds, targetDeckId);
            }
          }}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'delete-deck' && (
        <DeleteDeckModal
          key={`delete-deck-${modal.node.deck.id}`}
          node={modal.node}
          onConfirm={(mode) => handleDeleteDeck(modal.node.deck.id, mode)}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'preview-card' && (
        <CardQuickPreviewModal
          key={`preview-${modal.card.id}`}
          card={modal.card}
          deckPath={modal.deckPath}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'import-export' && (
        <ImportExportModal
          key="import-export-modal"
          selectedDeckId={selectedDeckId}
          allDecks={decks}
          nodeMap={tree.nodeMap}
          storageBackend={snapshot?.storageBackend ?? 'local-file'}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {/* Sessão de Estudo 3D */}
      {studySession && studySession.items.length > 0 && (
        <DeckStudySession
          title={studySession.title}
          items={studySession.items}
          allDecks={decks}
          allFlashcards={flashcards}
          initialMode={studySession.initialMode}
          onRecordReview={handleRecordReview}
          onUpdateCardClassifications={handleUpdateCardClassifications}
          onExit={() => setStudySession(null)}
        />
      )}
    </div>
  );
}
