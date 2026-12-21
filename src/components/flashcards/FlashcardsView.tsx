'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  PanelLeft,
  X,
  Loader2,
  AlertCircle,
  RefreshCw,
  Play,
  Grid2X2,
  HelpCircle,
  Plus,
  LayoutGrid,
  FolderPlus,
  Upload,
  ChevronRight,
  MoreHorizontal,
  GitFork,
  Layers,
  Building2,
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
  getBreadcrumb,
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
import DeckBox3D from './DeckBox3D';
import MemoryProgressPanel from './MemoryProgressPanel';
import DeckStudySession, { StudyGameMode, StudyQueueItem } from './DeckStudySession';
import DeckFolderCardsTree, { CardMemoryFilterKey } from './DeckFolderCardsTree';
import DeckCardsDrawer from './DeckCardsDrawer';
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

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'pastas' | 'decks3d'>(() => {
    if (typeof window === 'undefined') return 'pastas';
    const stored = window.localStorage.getItem('fc_view_mode');
    return stored === 'decks3d' ? 'decks3d' : 'pastas';
  });
  const [cardsDrawer, setCardsDrawer] = useState<{
    deckId: string;
    filter: CardMemoryFilterKey;
  } | null>(null);
  const [overviewDeckFilter, setOverviewDeckFilter] = useState<string>('all');
  const [selectedPlaySessionType, setSelectedPlaySessionType] =
    useState<FlashcardSessionType>('esquecendo');
  const [memoryBundle, setMemoryBundle] = useState<MemoryDashboardBundle | null>(null);
  const [draggingDeckId, setDraggingDeckId] = useState<string | null>(null);
  const [draggingCardIds] = useState<string[]>([]);
  const [modal, setModal] = useState<ModalState>({ type: 'none' });
  const [studySession, setStudySession] = useState<{
    title: string;
    items: StudyQueueItem[];
    initialMode: StudyGameMode;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  const handleChangeViewMode = useCallback((next: 'pastas' | 'decks3d') => {
    setViewMode(next);
    try {
      window.localStorage.setItem('fc_view_mode', next);
    } catch {
      // ignore storage errors
    }
  }, []);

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

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeaderMenuOpen(false);
        setMobileDrawerOpen(false);
        return;
      }
      if (modal.type !== 'none' || studySession) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        if (window.innerWidth < 1024) {
          setMobileDrawerOpen(true);
        }
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setModal({
          type: 'create-deck',
          parentId: overviewDeckFilter === 'all' ? null : overviewDeckFilter,
        });
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modal.type, overviewDeckFilter, studySession]);

  const decks = useMemo(() => snapshot?.decks ?? [], [snapshot]);
  const flashcards = useMemo(() => snapshot?.flashcards ?? [], [snapshot]);
  const reviews = useMemo(() => snapshot?.reviews ?? [], [snapshot]);

  const tree = useMemo(
    () => buildDeckTree(decks, flashcards, reviews),
    [decks, flashcards, reviews]
  );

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
  }, []);

  const handleSelectSearchResult = useCallback(
    (item: SearchResultItem) => {
      expandAncestorsOf(item.deckId, decks);
      setSelectedDeckId(item.deckId);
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
    front_content?: FlashcardRecord['front_content'];
    back_content?: FlashcardRecord['back_content'];
    topic?: string | null;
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
      expandAncestorsOf(targetDeckId, res.snapshot.decks);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao mover flashcards.'
      );
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    setErrorBanner(null);
    try {
      const res = await apiDeleteCards({ card_ids: [cardId] });
      setSnapshot(res.snapshot);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao excluir flashcard.'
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

  const focusDeckManager = useCallback(
    (deckId: string, filter: CardMemoryFilterKey = 'all') => {
      handleSelectDeck(deckId);
      setOverviewDeckFilter(deckId);
      expandAncestorsOf(deckId, decks);
      setCardsDrawer({ deckId, filter });
    },
    [decks, expandAncestorsOf, handleSelectDeck]
  );

  const activeBreadcrumb = useMemo(
    () =>
      overviewDeckFilter !== 'all'
        ? getBreadcrumb(decks, overviewDeckFilter)
        : [],
    [decks, overviewDeckFilter]
  );

  if (isLoading && !snapshot) {
    return (
      <div className="flex flex-col items-center justify-center py-28 gap-3 text-[#9AA5B4]">
        <Loader2 className="w-6 h-6 animate-spin text-[#CBD5E1]" />
        <p className="text-xs">Carregando baralhos...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-[#E2E8F0]">
      {/* Cabeçalho principal em linha única no desktop, hierarquia limpa e cores foscas */}
      <header className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-3 bg-[#191B20] border border-white/[0.08] rounded-xl px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Abrir lista de baralhos"
            className="lg:hidden h-8 px-2.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] flex items-center gap-1.5 text-xs text-[#D8DEE8] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 whitespace-nowrap shrink-0"
          >
            <PanelLeft size={14} />
            <span>Baralhos</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h1 className="text-[15px] font-semibold tracking-tight text-[#EAECEF] whitespace-nowrap shrink-0">
                Flashcards
              </h1>
              <span className="hidden sm:inline text-xs text-[#8791A0] tabular-nums whitespace-nowrap shrink-0">
                {tree.globalStats.totalDecks} {tree.globalStats.totalDecks === 1 ? 'deck' : 'decks'} · {tree.globalStats.totalCards} {tree.globalStats.totalCards === 1 ? 'carta' : 'cartas'}
              </span>
            </div>

            {activeBreadcrumb.length > 0 && (
              <nav aria-label="Caminho do baralho" className="flex items-center gap-1 mt-0.5 text-[11px] text-[#8D96A5] min-w-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setOverviewDeckFilter('all');
                    handleSelectDeck(null);
                  }}
                  className="hover:text-[#EAECEF] whitespace-nowrap shrink-0 transition-colors outline-none focus-visible:underline"
                >
                  Todos os baralhos
                </button>
                {activeBreadcrumb.map((crumb, i) => {
                  const isLast = i === activeBreadcrumb.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <ChevronRight size={11} aria-hidden="true" className="text-[#5F6978] shrink-0" />
                      {isLast ? (
                        <span className="text-[#D8DEE8] font-medium truncate max-w-[180px]" aria-current="page">
                          {crumb.name}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setOverviewDeckFilter(crumb.id);
                            handleSelectDeck(crumb.id);
                          }}
                          className="hover:text-[#EAECEF] truncate max-w-[140px] transition-colors outline-none focus-visible:underline"
                        >
                          {crumb.name}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </nav>
            )}
          </div>
        </div>

        {/* Controles agrupados: modo de visualização | gestão | ação principal */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Modo de visualização dos baralhos"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#121418] border border-white/[0.08] shrink-0"
          >
            <button
              type="button"
              onClick={() => handleChangeViewMode('pastas')}
              aria-pressed={viewMode === 'pastas'}
              className={`h-7 px-2.5 rounded-md text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 ${
                viewMode === 'pastas'
                  ? 'bg-[#262B35] text-[#EAECEF] font-medium'
                  : 'text-[#8791A0] hover:text-[#D8DEE8]'
              }`}
            >
              <GitFork size={12} />
              <span>Pastas</span>
            </button>
            <button
              type="button"
              onClick={() => handleChangeViewMode('decks3d')}
              aria-pressed={viewMode === 'decks3d'}
              className={`h-7 px-2.5 rounded-md text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 ${
                viewMode === 'decks3d'
                  ? 'bg-[#262B35] text-[#EAECEF] font-medium'
                  : 'text-[#8791A0] hover:text-[#D8DEE8]'
              }`}
            >
              <Layers size={12} />
              <span className="hidden sm:inline">Baralhos 3D</span>
              <span className="sm:hidden">3D</span>
            </button>
          </div>

          <Link
            href="/hotel"
            title="Abrir Hotel dos Flashcards"
            className="h-8 px-2.5 rounded-lg border border-amber-400/25 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
          >
            <Building2 size={13} className="text-amber-300" />
            <span>Hotel</span>
          </Link>

          <div aria-hidden="true" className="hidden sm:block h-5 w-px bg-white/[0.08] shrink-0" />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setModal({ type: 'create-deck', parentId: null })}
              title="Criar novo deck (N)"
              className="h-8 px-3 rounded-lg border border-white/[0.09] bg-[#20232A] hover:bg-[#272B34] text-xs font-medium text-[#D8DEE8] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
            >
              <FolderPlus size={13} className="text-[#8D96A5]" />
              <span>Novo deck</span>
            </button>

            <div className="relative shrink-0" ref={headerMenuRef}>
              <button
                type="button"
                onClick={() => setHeaderMenuOpen((v) => !v)}
                aria-label="Mais ações de flashcards"
                aria-expanded={headerMenuOpen}
                aria-haspopup="menu"
                title="Mais ações"
                className={`h-8 w-8 rounded-lg border flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 ${
                  headerMenuOpen
                    ? 'bg-[#272B34] border-white/[0.15] text-[#EAECEF]'
                    : 'bg-[#20232A] border-white/[0.09] text-[#8D96A5] hover:text-[#EAECEF] hover:bg-[#272B34]'
                }`}
              >
                <MoreHorizontal size={15} />
              </button>

              {headerMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-10 z-50 w-52 rounded-xl border border-white/[0.1] bg-[#1F2229] py-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.85)] text-xs text-[#C6CDD8]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setModal({ type: 'import-export' });
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-[#EAECEF] transition-colors whitespace-nowrap"
                  >
                    <Upload size={13} className="text-[#8791A0]" />
                    <span>Importar / Exportar</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div aria-hidden="true" className="hidden sm:block h-5 w-px bg-white/[0.08] shrink-0" />

          <button
            type="button"
            disabled={flashcards.length === 0}
            onClick={() =>
              handleStartV2SessionIn3D(
                selectedPlaySessionType,
                overviewDeckFilter === 'all' ? null : overviewDeckFilter
              )
            }
            className="h-8 px-3.5 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#191B20]"
          >
            <Play size={11} fill="currentColor" />
            <span>
              Jogar{' '}
              {overviewDeckFilter === 'all'
                ? `(${flashcards.length})`
                : `(${overviewScopedCards.length})`}
            </span>
          </button>
        </div>
      </header>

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

      {/* Drawer Mobile da árvore de decks */}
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
              selectedDeckId={overviewDeckFilter === 'all' ? selectedDeckId : overviewDeckFilter}
              expandedIds={expandedIds}
              searchQuery={globalSearch}
              searchResults={globalSearchResults}
              searchInputRef={searchInputRef}
              onSearchChange={setGlobalSearch}
              onSelectDeck={(deckId) => {
                setOverviewDeckFilter(deckId ?? 'all');
                handleSelectDeck(deckId);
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
              onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* ── VISÃO UNIFICADA: Explorador à esquerda · Decks + Progresso + Objetivo + Gerenciar cartas à direita ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LADO ESQUERDO (3 COLS): Explorador de Decks fixo */}
        <div className="hidden lg:block lg:col-span-3 sticky top-20 h-[calc(100dvh-7rem)] min-w-0">
          <DeckTreeSidebar
            roots={tree.roots}
            allDecks={decks}
            selectedDeckId={overviewDeckFilter === 'all' ? selectedDeckId : overviewDeckFilter}
            expandedIds={expandedIds}
            searchQuery={globalSearch}
            searchResults={globalSearchResults}
            searchInputRef={searchInputRef}
            onSearchChange={setGlobalSearch}
            onSelectDeck={(deckId) => {
              setOverviewDeckFilter(deckId ?? 'all');
              handleSelectDeck(deckId);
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

        {/* ÁREA PRINCIPAL (9 COLS): Pastas com 5 cartinhas OU Baralhos 3D + Seu Progresso */}
        <div className="lg:col-span-9 min-w-0 space-y-4">
          {viewMode === 'pastas' ? (
            <DeckFolderCardsTree
              rootNodes={
                overviewDeckFilter !== 'all' && tree.nodeMap.get(overviewDeckFilter)
                  ? [tree.nodeMap.get(overviewDeckFilter)!]
                  : tree.roots
              }
              headingTitle={
                overviewDeckFilter !== 'all'
                  ? tree.nodeMap.get(overviewDeckFilter)?.deck.name ?? 'Baralhos'
                  : 'Todos os baralhos'
              }
              allFlashcards={flashcards}
              memorySummaries={memoryBundle?.summaries}
              onOpenFilteredCards={(deckId, filter) => focusDeckManager(deckId, filter)}
              onPlayBranch={handleStudyBranch}
              onCreateDeck={(parentId) => setModal({ type: 'create-deck', parentId })}
            />
          ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            <section
              aria-labelledby="decks-grid-heading"
              className="xl:col-span-7 min-w-0 rounded-xl border border-white/[0.08] bg-[#191B20] overflow-hidden flex flex-col"
            >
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
                    <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2
                          id="decks-grid-heading"
                          className="text-[15px] font-semibold tracking-tight text-[#F1F5F9]"
                        >
                          {activeOverviewNode ? activeOverviewNode.deck.name : 'Seus baralhos'}
                        </h2>
                        <p className="text-xs text-[#9AA5B4] mt-0.5 tabular-nums">
                          {visibleOverviewDecks.length}{' '}
                          {visibleOverviewDecks.length === 1
                            ? 'baralho disponível'
                            : 'baralhos disponíveis'}
                        </p>
                      </div>

                      {overviewDeckFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => {
                            setOverviewDeckFilter('all');
                            handleSelectDeck(null);
                          }}
                          className="h-8 px-2.5 rounded-lg text-xs text-[#CBD5E1] hover:text-white hover:bg-white/[0.06] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 whitespace-nowrap"
                        >
                          Mostrar todos
                        </button>
                      )}
                    </div>

                    {visibleOverviewDecks.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center py-16 px-5 text-center space-y-3">
                        <p className="text-sm text-[#CBD5E1]">
                          Nenhum baralho criado ainda.
                        </p>
                        <p className="text-xs text-[#8E99A8] max-w-xs">
                          Organize seus cards em pastas para revisar com foco e acompanhar sua memória.
                        </p>
                        <button
                          type="button"
                          onClick={() => setModal({ type: 'create-deck', parentId: null })}
                          className="h-9 px-4 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                        >
                          <Plus size={13} />
                          <span>Criar primeiro baralho</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 flex-1 content-start">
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
                              className="rounded-xl border border-white/[0.07] bg-[#14161B] hover:border-white/[0.15] p-3.5 flex flex-col justify-between gap-3 transition-colors"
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
                                    setSelectedDeckId(deck.id);
                                    expandAncestorsOf(deck.id, decks);
                                  } else {
                                    focusDeckManager(deck.id);
                                  }
                                }}
                              />

                              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={packCards.length === 0}
                                    onClick={() => startStudy(deck.name, packCards, 'classic')}
                                    className="h-8 px-3 rounded-lg border border-white/[0.1] bg-[#22262E] hover:bg-[#2C313B] text-[#EAECEF] text-xs font-medium disabled:opacity-35 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                                  >
                                    <Play size={10} fill="currentColor" className="text-[#8EB0D3]" />
                                    <span>Jogar</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={packCards.length < 2}
                                    onClick={() =>
                                      startStudy(`${deck.name} · Pares`, packCards, 'match')
                                    }
                                    title="Combinar Pares"
                                    aria-label={`Jogar pares de ${deck.name}`}
                                    className="w-8 h-8 rounded-lg border border-white/[0.08] bg-[#20232A] hover:bg-[#272B34] text-[#9AA3B2] hover:text-[#EAECEF] disabled:opacity-30 flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                                  >
                                    <Grid2X2 size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={packCards.length === 0 || flashcards.length < 2}
                                    onClick={() =>
                                      startStudy(`${deck.name} · Quiz`, packCards, 'quiz')
                                    }
                                    title="Quiz"
                                    aria-label={`Jogar quiz de ${deck.name}`}
                                    className="w-8 h-8 rounded-lg border border-white/[0.08] bg-[#20232A] hover:bg-[#272B34] text-[#9AA3B2] hover:text-[#EAECEF] disabled:opacity-30 flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                                  >
                                    <HelpCircle size={13} />
                                  </button>
                                </div>

                                {packCards.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => focusDeckManager(deck.id)}
                                    className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-transparent hover:bg-white/[0.06] text-xs text-[#9AA3B2] hover:text-[#EAECEF] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                                  >
                                    <LayoutGrid size={12} />
                                    <span>Abrir</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setModal({ type: 'create-card', deckId: deck.id })
                                    }
                                    className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-transparent hover:bg-white/[0.06] text-xs text-[#8EB0D3] hover:text-[#B3CBE4] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                                  >
                                    <Plus size={12} />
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

            {/* Seu Progresso */}
            <div className="xl:col-span-5 min-w-0">
              <MemoryProgressPanel
                counts={overviewCounts}
                decks={sortDecks(decks)}
                nodeMap={tree.nodeMap}
                selectedDeckFilter={overviewDeckFilter}
                onChangeDeckFilter={(deckId) => {
                  setOverviewDeckFilter(deckId);
                  if (deckId === 'all') {
                    handleSelectDeck(null);
                  } else {
                    handleSelectDeck(deckId);
                    expandAncestorsOf(deckId, decks);
                  }
                }}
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
        </div>
      </div>

      {/* Slide-over para visualizar e gerenciar cartas de qualquer pasta / categoria */}
      {cardsDrawer && tree.nodeMap.get(cardsDrawer.deckId) && (() => {
        const drawerNode = tree.nodeMap.get(cardsDrawer.deckId)!;
        const branchIds = new Set(collectSubtreeDeckIds(decks, cardsDrawer.deckId));
        const branchCards = flashcards.filter((c) => branchIds.has(c.deck_id));
        return (
          <DeckCardsDrawer
            key={`${cardsDrawer.deckId}-${cardsDrawer.filter}`}
            deckNode={drawerNode}
            branchCards={branchCards}
            initialFilter={cardsDrawer.filter}
            nodeMap={tree.nodeMap}
            memorySummaries={memoryBundle?.summaries}
            onClose={() => setCardsDrawer(null)}
            onCreateCard={(deckId) => setModal({ type: 'create-card', deckId })}
            onEditCard={(card) => setModal({ type: 'edit-card', card })}
            onPreviewCard={(card, deckPath) =>
              setModal({ type: 'preview-card', card, deckPath })
            }
            onMoveCard={(cardId) =>
              setModal({ type: 'move-cards', cardIds: [cardId] })
            }
            onDeleteCard={handleDeleteCard}
            onStudyCards={(title, cards) => {
              setCardsDrawer(null);
              startStudy(title, cards, 'classic');
            }}
          />
        );
      })()}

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
