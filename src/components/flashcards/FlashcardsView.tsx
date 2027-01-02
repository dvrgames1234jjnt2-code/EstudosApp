'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Eye,
  EyeOff,
  FolderOpen,
  FolderPlus,
  Loader2,
  PanelLeftOpen,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  X,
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
import type { ImportedFlashcardDraft } from '@/lib/flashcardNotionImport';
import { HotelRoomSceneSvg } from '@/components/hotel/HotelScenesSvg';
import DeckTreeSidebar from './DeckTreeSidebar';
import DeckStudySession, { StudyGameMode, StudyQueueItem } from './DeckStudySession';
import DeckFolderCardsTree, {
  ROOM_SLOTS,
  type CardMemoryFilterKey,
  type FolderCardCounts,
} from './DeckFolderCardsTree';
import FlashcardPasteModal from './FlashcardPasteModal';
import HoldToDeleteButton from './HoldToDeleteButton';
import {
  apiFetchMemoryBundle,
  MemoryDashboardBundle,
} from '@/services/flashcardMemoryClient';
import {
  buildMemorySummary,
  createInitialMemoryState,
  selectCardsForSession,
} from '@/lib/flashcardMemoryEngine';
import { getMemorySummaryRoomId } from '@/types/hotel';
import {
  FlashcardDominio,
  FlashcardSessionType,
  SESSION_TYPE_OPTIONS,
} from '@/types/flashcardMemory';
import {
  CardFormModal,
  CardQuickPreviewModal,
  DeleteDeckModal,
  ImportExportModal,
  RecursivePickerModal,
} from './FlashcardTreeModals';

type ModalState =
  | { type: 'none' }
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
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);

  const [overviewDeckFilter, setOverviewDeckFilter] = useState<string>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const cached = readSnapshotFromCache();
    return cached ? computeDefaultExpanded(cached.decks) : new Set();
  });
  const [openCardBackIds, setOpenCardBackIds] = useState<Set<string>>(() => new Set());
  const [activeRoomFilter, setActiveRoomFilter] = useState<CardMemoryFilterKey>('all');
  const [hideEmpty, setHideEmpty] = useState(false);

  const [globalSearch, setGlobalSearch] = useState('');
  const [centerSearch, setCenterSearch] = useState('');

  const [headingTitleDraft, setHeadingTitleDraft] = useState<string | null>(null);
  const [creatingRootInCenter, setCreatingRootInCenter] = useState(false);
  const [newRootCenterName, setNewRootCenterName] = useState('');
  const newRootCenterInputRef = useRef<HTMLInputElement>(null);

  const [pasteTargetDeckId, setPasteTargetDeckId] = useState<string | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);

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

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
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
      setOverviewDeckFilter((prev) => {
        if (prev === 'all') return 'all';
        return fresh.decks.some((d) => d.id === prev) ? prev : 'all';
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

  const refreshMemoryBundle = useCallback(() => {
    apiFetchMemoryBundle()
      .then((data) => setMemoryBundle(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshMemoryBundle();
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshMemoryBundle();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refreshMemoryBundle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileDrawerOpen(false);
        return;
      }
      if (modal.type !== 'none' || studySession || pasteModalOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        if (window.innerWidth < 1024) {
          setMobileDrawerOpen(true);
        } else if (!sidebarOpen) {
          setSidebarOpen(true);
        }
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal.type, pasteModalOpen, sidebarOpen, studySession]);

  useEffect(() => {
    if (!creatingRootInCenter) return;
    const t = window.setTimeout(() => newRootCenterInputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [creatingRootInCenter]);

  const decks = useMemo(() => snapshot?.decks ?? [], [snapshot]);
  const flashcards = useMemo(() => snapshot?.flashcards ?? [], [snapshot]);
  const reviews = useMemo(() => snapshot?.reviews ?? [], [snapshot]);

  const tree = useMemo(
    () => buildDeckTree(decks, flashcards, reviews),
    [decks, flashcards, reviews]
  );

  const selectedDeckId = overviewDeckFilter === 'all' ? null : overviewDeckFilter;
  const activeDeckNode = useMemo(
    () => (selectedDeckId ? tree.nodeMap.get(selectedDeckId) ?? null : null),
    [selectedDeckId, tree.nodeMap]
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

  const handleExpandDeck = useCallback((deckId: string) => {
    setExpandedIds((prev) => {
      if (prev.has(deckId)) return prev;
      const next = new Set(prev);
      next.add(deckId);
      return next;
    });
  }, []);

  const handleToggleCardBack = useCallback((cardId: string) => {
    setOpenCardBackIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    setExpandedIds(new Set(decks.map((d) => d.id)));
  }, [decks]);

  const handleCollapseAll = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  const handleOpenAllInCenter = useCallback(() => {
    setExpandedIds(new Set(decks.map((d) => d.id)));
    setOpenCardBackIds(new Set(flashcards.map((c) => c.id)));
  }, [decks, flashcards]);

  const handleCloseAllInCenter = useCallback(() => {
    setExpandedIds(new Set());
    setOpenCardBackIds(new Set());
  }, []);

  const handleSelectDeck = useCallback((deckId: string | null) => {
    setOverviewDeckFilter(deckId ?? 'all');
    setHeadingTitleDraft(null);
  }, []);

  const toggleEditMode = useCallback(() => {
    setEditMode((prev) => {
      if (prev) {
        setCreatingRootInCenter(false);
        setHeadingTitleDraft(null);
      }
      return !prev;
    });
  }, []);

  const handleSelectSearchResult = useCallback(
    (item: SearchResultItem) => {
      expandAncestorsOf(item.deckId, decks);
      setOverviewDeckFilter(item.deckId);
      setHeadingTitleDraft(null);
      if (item.type === 'card') {
        setOpenCardBackIds((prev) => {
          const next = new Set(prev);
          next.add(item.id);
          return next;
        });
      }
      setGlobalSearch('');
    },
    [decks, expandAncestorsOf]
  );

  /* ── Operações Inline de Decks ──────────────────────────── */
  const handleInlineCreateDeck = useCallback(
    async (name: string, parentId: string | null) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setErrorBanner(null);
      setSaveState('saving');
      try {
        const res = await apiCreateDeck({
          name: trimmed,
          description: '',
          parent_id: parentId,
        });
        setSnapshot(res.snapshot);
        expandAncestorsOf(res.createdId, res.snapshot.decks);
        if (parentId) {
          setExpandedIds((prev) => new Set(prev).add(parentId));
        }
        setSaveState('saved');
        showToast(parentId ? `Subdeck "${trimmed}" criado.` : `Deck "${trimmed}" criado.`);
      } catch (err) {
        setSaveState('error');
        const msg = err instanceof Error ? err.message : 'Falha ao criar deck.';
        setErrorBanner(msg);
        showToast(msg);
        throw err;
      }
    },
    [expandAncestorsOf, showToast]
  );

  const handleInlineRenameDeck = useCallback(
    async (deckId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const existing = decks.find((d) => d.id === deckId);
      if (!existing || existing.name === trimmed) return;
      setErrorBanner(null);
      setSaveState('saving');
      try {
        const res = await apiUpdateDeck({
          id: deckId,
          name: trimmed,
          description: existing.description ?? '',
        });
        setSnapshot(res.snapshot);
        setSaveState('saved');
        showToast('Nome atualizado.');
      } catch (err) {
        setSaveState('error');
        const msg = err instanceof Error ? err.message : 'Falha ao renomear deck.';
        setErrorBanner(msg);
        showToast(msg);
      }
    },
    [decks, showToast]
  );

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
    setSaveState('saving');
    try {
      const res = await apiMoveDeck({
        id: movingDeckId,
        target_parent_id: targetParentId,
      });
      setSnapshot(res.snapshot);
      if (targetParentId) {
        expandAncestorsOf(targetParentId, res.snapshot.decks);
      }
      setSaveState('saved');
      showToast('Deck movido.');
    } catch (err) {
      setSaveState('error');
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao mover deck.'
      );
    }
  };

  const handleDuplicateDeck = async (deck: DeckRecord) => {
    setErrorBanner(null);
    setSaveState('saving');
    try {
      const res = await apiDuplicateDeck({
        id: deck.id,
        target_parent_id: deck.parent_id,
      });
      setSnapshot(res.snapshot);
      expandAncestorsOf(res.duplicatedRootId, res.snapshot.decks);
      setOverviewDeckFilter(res.duplicatedRootId);
      setSaveState('saved');
      showToast('Deck duplicado.');
    } catch (err) {
      setSaveState('error');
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
    setSaveState('saving');
    try {
      const res = await apiReorderDecks({
        parent_id: deck.parent_id,
        ordered_ids: ordered.map((d) => d.id),
      });
      setSnapshot(res.snapshot);
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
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
    setSaveState('saving');
    const target = decks.find((d) => d.id === deckId);
    const res = await apiDeleteDeck({ id: deckId, mode });
    setSnapshot(res.snapshot);
    if (
      overviewDeckFilter !== 'all' &&
      !res.snapshot.decks.some((d) => d.id === overviewDeckFilter)
    ) {
      setOverviewDeckFilter(target?.parent_id ?? 'all');
    }
    setSaveState('saved');
    showToast('Deck excluído.');
  };

  const requestDeleteDeck = useCallback(
    (deck: DeckRecord) => {
      const node = tree.nodeMap.get(deck.id);
      if (node) {
        setModal({ type: 'delete-deck', node });
      }
    },
    [tree.nodeMap]
  );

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
    setSaveState('saving');
    try {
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
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      throw err;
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
    setSaveState('saving');
    try {
      const res = await apiMoveCards({
        card_ids: cardIds,
        target_deck_id: targetDeckId,
      });
      setSnapshot(res.snapshot);
      expandAncestorsOf(targetDeckId, res.snapshot.decks);
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao mover flashcards.'
      );
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    setErrorBanner(null);
    setSaveState('saving');
    try {
      const res = await apiDeleteCards({ card_ids: [cardId] });
      setSnapshot(res.snapshot);
      setSaveState('saved');
      showToast('Flashcard excluído.');
    } catch (err) {
      setSaveState('error');
      setErrorBanner(
        err instanceof Error ? err.message : 'Falha ao excluir flashcard.'
      );
    }
  };

  const handleInlineCreateCard = useCallback(
    async (values: {
      deck_id: string;
      front: string;
      back: string;
      front_content?: FlashcardRecord['front_content'];
      back_content?: FlashcardRecord['back_content'];
      topic?: string | null;
      classifications?: string[];
    }): Promise<string> => {
      setErrorBanner(null);
      setSaveState('saving');
      try {
        const res = await apiCreateCard(values);
        setSnapshot(res.snapshot);
        expandAncestorsOf(values.deck_id, res.snapshot.decks);
        setSaveState('saved');
        return res.createdId;
      } catch (err) {
        setSaveState('error');
        throw err;
      }
    },
    [expandAncestorsOf]
  );

  const handleInlineUpdateCard = useCallback(
    async (
      id: string,
      patch: Partial<{
        front: string;
        back: string;
        front_content: FlashcardRecord['front_content'];
        back_content: FlashcardRecord['back_content'];
      }>
    ) => {
      setErrorBanner(null);
      setSaveState('saving');
      try {
        const res = await apiUpdateCard({ id, ...patch });
        setSnapshot(res.snapshot);
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        throw err;
      }
    },
    []
  );

  const handleInlineDuplicateCard = useCallback(
    async (card: FlashcardRecord): Promise<string> => {
      setErrorBanner(null);
      setSaveState('saving');
      try {
        const res = await apiCreateCard({
          deck_id: card.deck_id,
          front: card.front,
          back: card.back,
          front_content: card.front_content ?? null,
          back_content: card.back_content ?? null,
          topic: card.topic ?? null,
          classifications: card.classifications ?? [],
        });
        setSnapshot(res.snapshot);
        setSaveState('saved');
        return res.createdId;
      } catch (err) {
        setSaveState('error');
        throw err;
      }
    },
    []
  );

  const handleInlineMoveCard = useCallback(
    async (cardId: string, targetDeckId: string) => {
      setErrorBanner(null);
      setSaveState('saving');
      try {
        const res = await apiMoveCards({
          card_ids: [cardId],
          target_deck_id: targetDeckId,
        });
        setSnapshot(res.snapshot);
        expandAncestorsOf(targetDeckId, res.snapshot.decks);
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        throw err;
      }
    },
    [expandAncestorsOf]
  );

  /* ── Colar do Notion (Bulk Import) ──────────────────────── */
  const openPasteModalFor = useCallback(
    (deckId: string | null) => {
      const resolvedId =
        deckId ?? selectedDeckId ?? tree.roots[0]?.deck.id ?? null;
      if (!resolvedId) {
        setEditMode(true);
        setCreatingRootInCenter(true);
        showToast('Crie um baralho primeiro para colar flashcards do Notion.');
        return;
      }
      setPasteTargetDeckId(resolvedId);
      setPasteModalOpen(true);
    },
    [selectedDeckId, showToast, tree.roots]
  );

  const handleImportNotionDrafts = async (drafts: ImportedFlashcardDraft[]) => {
    const targetId = pasteTargetDeckId ?? selectedDeckId ?? tree.roots[0]?.deck.id;
    if (!targetId || drafts.length === 0) return;

    setSaveState('saving');
    try {
      for (const draft of drafts) {
        const res = await apiCreateCard({
          deck_id: targetId,
          front: draft.front,
          back: draft.back,
          front_content: draft.front_content,
          back_content: draft.back_content,
        });
        setSnapshot(res.snapshot);
      }
      expandAncestorsOf(targetId, decks);
      setSaveState('saved');
      showToast(
        `${drafts.length} ${drafts.length === 1 ? 'flashcard importado' : 'flashcards importados'} do Notion.`
      );
    } catch (err) {
      setSaveState('error');
      throw err;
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

  const overviewScopedCards = useMemo(() => {
    if (overviewDeckFilter === 'all') return flashcards;
    const ids = new Set(collectSubtreeDeckIds(decks, overviewDeckFilter));
    return flashcards.filter((c) => ids.has(c.deck_id));
  }, [decks, flashcards, overviewDeckFilter]);

  const scopeRoomCounts = useMemo<FolderCardCounts>(() => {
    const counts: FolderCardCounts = {
      total: 0,
      dominados: 0,
      faceis: 0,
      lentos: 0,
      erros: 0,
      graves: 0,
      sem_avaliacao: 0,
    };
    for (const card of overviewScopedCards) {
      const sum =
        memoryBundle?.summaries?.[card.id] ??
        buildMemorySummary(createInitialMemoryState(card.id));
      if (!sum.ativo) continue;
      counts.total += 1;
      const room = getMemorySummaryRoomId(sum);
      if (room === 'piscina') counts.dominados += 1;
      else if (room === 'descanso') counts.faceis += 1;
      else if (room === 'academia') counts.lentos += 1;
      else if (room === 'estudos') counts.erros += 1;
      else if (room === 'enfermaria') counts.graves += 1;
      else counts.sem_avaliacao += 1;
    }
    return counts;
  }, [memoryBundle?.summaries, overviewScopedCards]);

  const handleRecordReview = useCallback(
    async (
      cardId: string,
      reviewStatus: ReviewStatus,
      confidence: number,
      dominio?: FlashcardDominio
    ) => {
      const resolvedDominio: FlashcardDominio =
        dominio ??
        (confidence >= 4
          ? 'DOMINADO'
          : confidence === 3
          ? 'TRANQUILO'
          : confidence === 2
          ? 'ESFORCO'
          : 'ERREI');
      const nowIso = new Date().toISOString();

      // Atualização imediata nos 5 quartos (antes mesmo da resposta do servidor)
      setMemoryBundle((prev) => {
        const baseSummaries = prev?.summaries ?? {};
        const prevSum =
          baseSummaries[cardId] ??
          buildMemorySummary(createInitialMemoryState(cardId, nowIso));
        const optimisticState = {
          card_id: cardId,
          dominio_atual: resolvedDominio,
          estado_memoria:
            resolvedDominio === 'DOMINADO'
              ? ('DOMINADO' as const)
              : resolvedDominio === 'TRANQUILO'
              ? ('ESTAVEL' as const)
              : resolvedDominio === 'ESFORCO'
              ? ('FRACO' as const)
              : ('CRITICO' as const),
          estado_grave: prevSum.estado_grave,
          grave_desde: prevSum.grave_desde,
          grave_motivo: prevSum.grave_motivo,
          grave_recuperacoes:
            resolvedDominio === 'ERREI' ||
            resolvedDominio === 'BRANCO' ||
            resolvedDominio === 'ESFORCO'
              ? 0
              : prevSum.grave_recuperacoes,
          grave_resolvido_em: prevSum.grave_resolvido_em,
          ultima_revisao_valida: nowIso,
          total_revisoes_validas: prevSum.total_revisoes_validas + 1,
          total_erros: prevSum.total_erros + (resolvedDominio === 'ERREI' ? 1 : 0),
          total_brancos: prevSum.total_brancos + (resolvedDominio === 'BRANCO' ? 1 : 0),
          total_esforco: prevSum.total_esforco + (resolvedDominio === 'ESFORCO' ? 1 : 0),
          total_tranquilo: prevSum.total_tranquilo + (resolvedDominio === 'TRANQUILO' ? 1 : 0),
          total_dominado: prevSum.total_dominado + (resolvedDominio === 'DOMINADO' ? 1 : 0),
          ativo: prevSum.ativo,
          updated_at: nowIso,
        };
        return {
          summaries: {
            ...baseSummaries,
            [cardId]: buildMemorySummary(optimisticState),
          },
          activeSession: prev?.activeSession ?? null,
          recentSummaries: prev?.recentSummaries ?? [],
        };
      });

      const res = await apiRecordReview({
        card_id: cardId,
        review_status: reviewStatus,
        confidence,
        dominio: resolvedDominio,
      });
      setSnapshot(res.snapshot);
      if (res.memorySummary) {
        const nextSummary = res.memorySummary;
        setMemoryBundle((prev) => ({
          summaries: {
            ...(prev?.summaries ?? {}),
            [cardId]: nextSummary,
          },
          activeSession: prev?.activeSession ?? null,
          recentSummaries: prev?.recentSummaries ?? [],
        }));
      }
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
      showToast('Backup JSON baixado.');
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

  const activeBreadcrumb = useMemo(
    () =>
      overviewDeckFilter !== 'all'
        ? getBreadcrumb(decks, overviewDeckFilter)
        : [],
    [decks, overviewDeckFilter]
  );

  const allDeckNodesList = useMemo(
    () => Array.from(tree.nodeMap.values()),
    [tree.nodeMap]
  );

  const centerRootNodes = useMemo(() => {
    if (overviewDeckFilter !== 'all' && activeDeckNode) {
      return [activeDeckNode];
    }
    return tree.roots;
  }, [activeDeckNode, overviewDeckFilter, tree.roots]);

  const commitNewRootInCenter = async () => {
    const trimmed = newRootCenterName.trim();
    if (!trimmed) {
      setCreatingRootInCenter(false);
      return;
    }
    await handleInlineCreateDeck(trimmed, null);
    setNewRootCenterName('');
    setCreatingRootInCenter(false);
  };

  if (isLoading && !snapshot) {
    return (
      <div className="flex items-center justify-center h-[70vh] bg-[#222731] rounded-xl border border-white/[0.1] text-[#b7c2d0] gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando Flashcards...</span>
      </div>
    );
  }

  return (
    <div className="flex w-full min-h-[calc(100vh-6rem)] rounded-xl overflow-hidden border border-white/[0.11] bg-[#222731] text-[#e9edf2] font-sans">
      {/* Sidebar Desktop fiel ao Editor de Blocos */}
      {sidebarOpen && (
        <div className="hidden lg:flex shrink-0">
          <DeckTreeSidebar
            editMode={editMode}
            roots={tree.roots}
            allDecks={decks}
            selectedDeckId={selectedDeckId}
            expandedIds={expandedIds}
            searchQuery={globalSearch}
            searchResults={globalSearchResults}
            searchInputRef={searchInputRef}
            onSearchChange={setGlobalSearch}
            onSelectDeck={handleSelectDeck}
            onSelectSearchResult={handleSelectSearchResult}
            onToggleExpand={handleToggleExpand}
            onExpandAll={handleExpandAll}
            onCollapseAll={handleCollapseAll}
            onInlineCreateDeck={handleInlineCreateDeck}
            onInlineRenameDeck={handleInlineRenameDeck}
            onDuplicateDeck={(deck) => void handleDuplicateDeck(deck)}
            onMoveDeckModal={(deck) => setModal({ type: 'move-deck', deck })}
            onDeleteDeckModal={requestDeleteDeck}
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
            onCollapseSidebar={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Drawer Mobile usando a mesma sidebar */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-[105] bg-black/75 lg:hidden flex"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div className="h-full flex" onClick={(e) => e.stopPropagation()}>
            <DeckTreeSidebar
              editMode={editMode}
              roots={tree.roots}
              allDecks={decks}
              selectedDeckId={selectedDeckId}
              expandedIds={expandedIds}
              searchQuery={globalSearch}
              searchResults={globalSearchResults}
              searchInputRef={searchInputRef}
              onSearchChange={setGlobalSearch}
              onSelectDeck={handleSelectDeck}
              onSelectSearchResult={handleSelectSearchResult}
              onToggleExpand={handleToggleExpand}
              onExpandAll={handleExpandAll}
              onCollapseAll={handleCollapseAll}
              onInlineCreateDeck={handleInlineCreateDeck}
              onInlineRenameDeck={handleInlineRenameDeck}
              onDuplicateDeck={(deck) => void handleDuplicateDeck(deck)}
              onMoveDeckModal={(deck) => setModal({ type: 'move-deck', deck })}
              onDeleteDeckModal={requestDeleteDeck}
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

      {/* Área principal estilo Editor de Blocos (#191919) */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Barra superior minimalista em tom mais leve */}
        <header className="h-11 shrink-0 border-b border-white/[0.1] px-3 flex items-center justify-between gap-2 bg-[#252b36]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              title="Abrir barra lateral"
              aria-label="Abrir barra lateral"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden w-7 h-7 rounded hover:bg-white/10 flex items-center justify-center text-[#9b9a97] hover:text-white transition shrink-0"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>

            {!sidebarOpen && (
              <button
                type="button"
                title="Abrir barra lateral"
                aria-label="Abrir barra lateral"
                onClick={() => setSidebarOpen(true)}
                className="hidden lg:flex w-7 h-7 rounded hover:bg-white/10 items-center justify-center text-[#9b9a97] hover:text-white transition shrink-0"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}

            <nav
              aria-label="Caminho do baralho"
              className="flex items-center gap-1 text-xs text-[#b4b4b0] min-w-0 truncate"
            >
              <button
                type="button"
                onClick={() => handleSelectDeck(null)}
                className={`truncate hover:text-white transition whitespace-nowrap ${
                  activeBreadcrumb.length === 0 ? 'text-[#e8e8e6] font-medium' : ''
                }`}
              >
                Todos os baralhos
              </button>
              {activeBreadcrumb.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  <span className="text-[#5c5c58]" aria-hidden="true">
                    /
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectDeck(crumb.id)}
                    className={`truncate hover:text-white transition max-w-[160px] ${
                      idx === activeBreadcrumb.length - 1
                        ? 'text-[#e8e8e6] font-medium'
                        : ''
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="hidden sm:flex items-center gap-1 rounded-md bg-white/[0.04] px-2 py-1 mr-1">
              <Search className="w-3 h-3 text-[#7c7b77] shrink-0" />
              <input
                type="text"
                value={centerSearch}
                onChange={(e) => setCenterSearch(e.target.value)}
                placeholder="Filtrar cards..."
                aria-label="Filtrar baralhos e flashcards"
                className="w-28 bg-transparent text-[11px] text-white outline-none placeholder:text-[#7c7b77]"
              />
              {centerSearch && (
                <button
                  type="button"
                  onClick={() => setCenterSearch('')}
                  aria-label="Limpar filtro"
                  className="text-[#7c7b77] hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {editMode && (
              <button
                type="button"
                title="Colar flashcards direto do Notion"
                onClick={() => openPasteModalFor(selectedDeckId)}
                className="px-2 py-1 rounded text-[11px] text-sky-200 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 transition inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-3 h-3" />
                <span className="hidden sm:inline">Colar do Notion</span>
              </button>
            )}

            <button
              type="button"
              title="Expandir todas as pastas e versos"
              onClick={handleOpenAllInCenter}
              className="px-2 py-1 rounded text-[11px] text-[#9b9a97] hover:text-white hover:bg-white/[0.07] transition hidden md:inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <ChevronDown className="w-3 h-3" />
              Abrir
            </button>

            <button
              type="button"
              title="Recolher todas as pastas e versos"
              onClick={handleCloseAllInCenter}
              className="px-2 py-1 rounded text-[11px] text-[#9b9a97] hover:text-white hover:bg-white/[0.07] transition hidden md:inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <ChevronRight className="w-3 h-3" />
              Fechar
            </button>

            <button
              type="button"
              onClick={toggleEditMode}
              aria-pressed={editMode}
              title={
                editMode
                  ? 'Concluir edição e voltar para visualização'
                  : 'Ativar modo de edição (renomear, criar, mover e excluir)'
              }
              className={`px-2 py-1 rounded text-[11px] font-medium transition inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                editMode
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30'
                  : 'text-[#cfcec9] hover:text-white hover:bg-white/[0.08] border border-white/[0.1]'
              }`}
            >
              {editMode ? <Check className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
              <span>{editMode ? 'Concluir' : 'Editar'}</span>
            </button>

            <button
              type="button"
              disabled={overviewScopedCards.length === 0}
              onClick={() =>
                startStudy(
                  overviewDeckFilter === 'all'
                    ? 'Bastião · Todos os Baralhos'
                    : tree.deckMap.get(overviewDeckFilter)?.name ?? 'Bastião',
                  overviewScopedCards,
                  'defense'
                )
              }
              title="Abrir Tower Defense pixel art com seus flashcards"
              className="ml-0.5 px-2 sm:px-2.5 py-1 rounded bg-[#2d3b4e] hover:bg-[#3a4d66] border border-[#d4a84f]/55 disabled:opacity-40 text-[11px] font-medium text-[#fde68a] inline-flex items-center gap-1 transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Shield size={11} />
              <span className="hidden sm:inline">Defesa</span>
            </button>

            <button
              type="button"
              disabled={overviewScopedCards.length === 0}
              onClick={() =>
                handleStartV2SessionIn3D(
                  'esquecendo',
                  overviewDeckFilter === 'all' ? null : overviewDeckFilter
                )
              }
              className="ml-0.5 px-2.5 py-1 rounded bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-40 text-[11px] font-medium text-white inline-flex items-center gap-1 transition whitespace-nowrap shrink-0"
            >
              <Play size={10} fill="currentColor" />
              <span className="tabular-nums">Jogar ({overviewScopedCards.length})</span>
            </button>

            {editMode && (
              <span
                className={`hidden sm:inline ml-1 px-1.5 py-0.5 text-[11px] whitespace-nowrap shrink-0 ${
                  saveState === 'saving'
                    ? 'text-sky-300'
                    : saveState === 'error'
                    ? 'text-rose-300'
                    : 'text-[#7c7b77]'
                }`}
              >
                {saveState === 'saving'
                  ? 'Salvando...'
                  : saveState === 'error'
                  ? 'Erro'
                  : 'Salvo'}
              </span>
            )}
          </div>
        </header>

        {/* Banner de erro inline (sem window.alert) */}
        {errorBanner && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-rose-950/35 border border-rose-500/30 text-xs text-rose-300">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle size={14} className="shrink-0" />
              <span className="truncate">{errorBanner}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadSnapshot()}
                className="hover:text-white flex items-center gap-1 whitespace-nowrap"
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

        {/* Canvas principal fiel ao Editor de Blocos */}
        <main className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-8 md:px-12 py-7 pb-28">
          {tree.roots.length === 0 && !creatingRootInCenter ? (
            <div className="max-w-xl mx-auto py-20 text-center space-y-4">
              <FolderOpen className="w-10 h-10 text-[#d8be90]/80 mx-auto" />
              <h2 className="text-xl font-semibold text-white">
                Seus Flashcards no estilo Notion
              </h2>
              <p className="text-sm text-[#9b9a97] max-w-md mx-auto">
                Crie baralhos, subdecks e flashcards expansíveis com imagens (
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-xs">Ctrl+V</kbd>
                ) e acompanhe cada carta pelos quartos do Hotel.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditMode(true);
                    setCreatingRootInCenter(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-white text-[#191919] hover:bg-[#e8e8e6] px-4 py-2 text-sm font-medium transition"
                >
                  <Sparkles className="w-4 h-4" />
                  Criar primeiro baralho
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-[960px] mx-auto space-y-5">
              {/* Cabeçalho estilo Notion (título grande editável + metadados sem pílulas + segurar p/ excluir) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <FolderOpen
                      className="w-7 h-7 text-[#d8be90] shrink-0"
                      strokeWidth={1.6}
                    />
                    {activeDeckNode && editMode ? (
                      <input
                        type="text"
                        value={headingTitleDraft ?? activeDeckNode.deck.name}
                        onFocus={() => setHeadingTitleDraft(activeDeckNode.deck.name)}
                        onChange={(e) => setHeadingTitleDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.currentTarget.blur();
                          } else if (e.key === 'Escape') {
                            setHeadingTitleDraft(null);
                            e.currentTarget.blur();
                          }
                        }}
                        onBlur={() => {
                          if (headingTitleDraft !== null) {
                            const next = headingTitleDraft.trim();
                            setHeadingTitleDraft(null);
                            if (next && next !== activeDeckNode.deck.name) {
                              void handleInlineRenameDeck(activeDeckNode.deck.id, next);
                            }
                          }
                        }}
                        placeholder="Sem título"
                        aria-label="Nome do baralho selecionado"
                        className="flex-1 min-w-0 bg-transparent text-2xl sm:text-3xl font-bold tracking-tight text-[#f1f1ef] placeholder:text-[#5c5c58] outline-none"
                      />
                    ) : (
                      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#f1f1ef] truncate">
                        {activeDeckNode ? activeDeckNode.deck.name : 'Todos os baralhos'}
                      </h1>
                    )}
                  </div>

                  {activeDeckNode && editMode && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <HoldToDeleteButton
                        variant="compact"
                        label="Excluir"
                        ariaLabel={`Segure para excluir ${activeDeckNode.deck.name}`}
                        title="Segure para excluir (pede confirmação no final)"
                        onComplete={() => requestDeleteDeck(activeDeckNode.deck)}
                      />
                    </div>
                  )}
                </div>

                {/* Metadados limpos sem pílulas */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8b8a86] tabular-nums">
                  <span>
                    {activeDeckNode
                      ? `${activeDeckNode.stats.totalSubdecksCount} ${
                          activeDeckNode.stats.totalSubdecksCount === 1
                            ? 'subdeck'
                            : 'subdecks'
                        }`
                      : `${tree.globalStats.totalDecks} ${
                          tree.globalStats.totalDecks === 1 ? 'deck' : 'decks'
                        }`}
                  </span>
                  <span aria-hidden="true" className="text-[#5c5c58]">
                    ·
                  </span>
                  <span>
                    {scopeRoomCounts.total}{' '}
                    {scopeRoomCounts.total === 1 ? 'card' : 'cards'}
                  </span>
                  {activeRoomFilter !== 'all' && (
                    <>
                      <span aria-hidden="true" className="text-[#5c5c58]">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveRoomFilter('all')}
                        className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
                      >
                        <span>Filtrando quarto</span>
                        <X size={11} />
                      </button>
                    </>
                  )}
                </div>

                {/* Faixa compacta dos 5 Quartos do Hotel para o escopo atual */}
                <div className="grid grid-cols-5 gap-2 pt-1 max-w-[540px]">
                  {ROOM_SLOTS.map((slot) => {
                    const value = scopeRoomCounts[slot.countField];
                    const selected = activeRoomFilter === slot.key;
                    const active = value > 0;

                    return (
                      <button
                        key={slot.key}
                        type="button"
                        onClick={() =>
                          setActiveRoomFilter(selected ? 'all' : slot.key)
                        }
                        aria-pressed={selected}
                        title={`${slot.roomName} (${slot.label}): ${value} ${
                          value === 1 ? 'card' : 'cards'
                        }`}
                        className={`group/room text-left space-y-1 outline-none focus-visible:ring-1 focus-visible:ring-[#6E94BD]/80 rounded-md`}
                      >
                        <div
                          className={`relative aspect-[260/140] w-full overflow-hidden rounded-md border bg-[#111318] transition-all duration-150 ${
                            selected
                              ? `${slot.borderActive} ring-1 ring-white/40`
                              : active
                              ? slot.borderActive
                              : 'border-white/[0.08] hover:border-white/[0.22]'
                          }`}
                        >
                          <HotelRoomSceneSvg
                            roomId={slot.roomId}
                            className={`w-full h-full object-cover block transition-opacity duration-150 ${
                              active || selected
                                ? 'opacity-100'
                                : 'opacity-35 grayscale-[40%] group-hover/room:opacity-80 group-hover/room:grayscale-0'
                            }`}
                          />
                          <span
                            className={`absolute top-1 right-1 rounded-[4px] border px-1 py-[1px] text-[10px] font-semibold tabular-nums leading-none ${
                              active || selected
                                ? slot.badgeActive
                                : 'text-[#9AA3B2] border-white/[0.1] bg-[#0F1216]/85'
                            }`}
                          >
                            {value}
                          </span>
                        </div>
                        <div className="px-0.5 leading-tight truncate">
                          <span
                            className={`text-[10.5px] font-medium block truncate ${
                              selected ? 'text-white' : 'text-[#cfcec9]'
                            }`}
                          >
                            {slot.roomName}
                          </span>
                          <span className="text-[9.5px] text-[#7c7b77] block truncate">
                            {slot.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-white/[0.06]" />

              {/* Árvore expansível de Pastas + Quartos + Flashcards inline */}
              <DeckFolderCardsTree
                editMode={editMode}
                rootNodes={centerRootNodes}
                allDeckNodes={allDeckNodesList}
                allFlashcards={flashcards}
                memorySummaries={memoryBundle?.summaries}
                expandedDeckIds={expandedIds}
                openCardBackIds={openCardBackIds}
                activeRoomFilter={activeRoomFilter}
                searchQuery={centerSearch}
                hideEmpty={hideEmpty}
                onToggleDeckExpand={handleToggleExpand}
                onExpandDeck={handleExpandDeck}
                onToggleCardBack={handleToggleCardBack}
                onSelectRoomFilter={setActiveRoomFilter}
                onInlineCreateDeck={handleInlineCreateDeck}
                onInlineRenameDeck={handleInlineRenameDeck}
                onRequestDeleteDeck={requestDeleteDeck}
                onInlineCreateCard={handleInlineCreateCard}
                onInlineUpdateCard={handleInlineUpdateCard}
                onInlineDuplicateCard={handleInlineDuplicateCard}
                onInlineMoveCard={handleInlineMoveCard}
                onEditCardAdvanced={(card) => setModal({ type: 'edit-card', card })}
                onPreviewCard={(card, deckPath) =>
                  setModal({ type: 'preview-card', card, deckPath })
                }
                onDeleteCard={handleDeleteCard}
                onPlayBranch={handleStudyBranch}
                onOpenPasteModal={(deckId) => openPasteModalFor(deckId)}
                onNotify={showToast}
              />

              {/* Criador inline de novo deck raiz no centro */}
              {editMode && creatingRootInCenter && (
                <div className="flex items-center gap-2 rounded-md border border-[#6E94BD]/45 bg-[#222222] px-3 py-2 max-w-md">
                  <FolderPlus size={15} className="text-[#8EB0D3] shrink-0" />
                  <input
                    ref={newRootCenterInputRef}
                    type="text"
                    value={newRootCenterName}
                    onChange={(e) => setNewRootCenterName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void commitNewRootInCenter();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setCreatingRootInCenter(false);
                        setNewRootCenterName('');
                      }
                    }}
                    placeholder="Nome do novo baralho..."
                    className="flex-1 min-w-0 bg-transparent text-sm text-[#f1f1ef] placeholder:text-[#6e6e6a] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingRootInCenter(false);
                      setNewRootCenterName('');
                    }}
                    className="text-xs text-[#9b9a97] hover:text-white px-2 py-1 rounded"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={!newRootCenterName.trim()}
                    onClick={() => void commitNewRootInCenter()}
                    className="text-xs font-medium bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-40 text-white px-3 py-1 rounded"
                  >
                    Criar
                  </button>
                </div>
              )}

              {/* Rodapé sutil fiel ao Editor de Blocos */}
              <div className="pt-4 flex flex-wrap items-center gap-2 text-xs text-[#7c7b77]">
                {editMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCreatingRootInCenter(true)}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:bg-white/[0.06] hover:text-[#e8e8e6] transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Novo deck
                    </button>
                    <button
                      type="button"
                      onClick={() => openPasteModalFor(selectedDeckId)}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:bg-white/[0.06] hover:text-[#e8e8e6] transition"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Colar do Notion
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setHideEmpty((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:bg-white/[0.06] hover:text-[#e8e8e6] transition"
                >
                  {hideEmpty ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {hideEmpty ? 'Mostrar vazias' : 'Ocultar vazias'}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modal de Colar do Notion para Flashcards */}
      <FlashcardPasteModal
        open={pasteModalOpen}
        deckName={
          (pasteTargetDeckId && tree.deckMap.get(pasteTargetDeckId)?.name) ||
          'Baralho'
        }
        onClose={() => setPasteModalOpen(false)}
        onImport={handleImportNotionDrafts}
      />

      {/* Modais avançados / confirmações */}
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
          initialMemorySummaries={memoryBundle?.summaries}
          initialMode={studySession.initialMode}
          onRecordReview={handleRecordReview}
          onUpdateCardClassifications={handleUpdateCardClassifications}
          onExit={() => {
            setStudySession(null);
            refreshMemoryBundle();
          }}
        />
      )}

      {/* Toast sutil fiel ao Editor de Blocos */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-[110] rounded-lg border border-white/15 bg-[#252525] px-3.5 py-2 text-xs text-[#f1f1ef] shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
