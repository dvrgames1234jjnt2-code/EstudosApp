'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { DeckTreeNode, FlashcardRecord } from '@/types/flashcardTree';
import { FlashcardMemorySummary } from '@/types/flashcardMemory';
import {
  buildMemorySummary,
  createInitialMemoryState,
} from '@/lib/flashcardMemoryEngine';
import {
  richContentToPlainText,
  type FlashcardContentBlock,
  type FlashcardRichContent,
} from '@/types/flashcardContent';
import {
  buildQuickSideContent,
  readImageFileAsSafeDataUrl,
  type ImportedFlashcardDraft,
} from '@/lib/flashcardNotionImport';
import type { CardMemoryFilterKey } from './DeckFolderCardsTree';
import FlashcardInlineItem, { type FlashcardDropPos } from './FlashcardInlineItem';
import FlashcardPasteModal from './FlashcardPasteModal';

interface InlineCreatePayload {
  deck_id: string;
  front: string;
  back: string;
  front_content?: FlashcardRichContent | null;
  back_content?: FlashcardRichContent | null;
  topic?: string | null;
  classifications?: string[];
}

interface DeckCardsDrawerProps {
  deckNode: DeckTreeNode;
  branchCards: FlashcardRecord[];
  initialFilter: CardMemoryFilterKey;
  nodeMap: Map<string, DeckTreeNode>;
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  onClose: () => void;
  onCreateCard: (deckId: string) => void;
  onInlineCreateCard: (values: InlineCreatePayload) => Promise<string>;
  onInlineUpdateCard: (
    id: string,
    patch: Partial<{
      front: string;
      back: string;
      front_content: FlashcardRichContent | null;
      back_content: FlashcardRichContent | null;
    }>
  ) => Promise<void>;
  onInlineDuplicateCard: (card: FlashcardRecord) => Promise<string>;
  onInlineMoveCard: (cardId: string, targetDeckId: string) => Promise<void>;
  onEditCard: (card: FlashcardRecord) => void;
  onPreviewCard: (card: FlashcardRecord, deckPath: string) => void;
  onDeleteCard: (cardId: string) => Promise<void>;
  onStudyCards: (title: string, cards: FlashcardRecord[]) => void;
}

const FILTER_OPTIONS: { key: CardMemoryFilterKey; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'dominados', label: 'Dominados' },
  { key: 'faceis', label: 'Fáceis' },
  { key: 'lentos', label: 'Lentos' },
  { key: 'erros', label: 'Erros' },
  { key: 'graves', label: 'Graves' },
  { key: 'sem_avaliacao', label: 'Sem avaliação' },
];

function matchesFilter(
  sum: FlashcardMemorySummary,
  filter: CardMemoryFilterKey
): boolean {
  if (filter === 'all') return true;
  if (filter === 'dominados') return sum.estado_memoria === 'DOMINADO';
  if (filter === 'faceis') return sum.estado_memoria === 'ESTAVEL';
  if (filter === 'lentos') return sum.estado_memoria === 'FRACO';
  if (filter === 'erros') return sum.estado_memoria === 'CRITICO';
  if (filter === 'graves') return Boolean(sum.estado_grave);
  if (filter === 'sem_avaliacao') return sum.estado_memoria === 'SEM_AVALIACAO';
  return true;
}

function readCardOrder(deckId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`fc_card_order_v1:${deckId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeCardOrder(deckId: string, ids: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`fc_card_order_v1:${deckId}`, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

interface InlineCreatorState {
  afterCardId: string | null;
  front: string;
  back: string;
  frontImages: FlashcardContentBlock[];
  backImages: FlashcardContentBlock[];
}

function InlineCreatorBox({
  creator,
  creating,
  frontRef,
  backRef,
  onChange,
  onUploadFiles,
  onCommit,
  onCancel,
}: {
  creator: InlineCreatorState;
  creating: boolean;
  frontRef: React.RefObject<HTMLTextAreaElement | null>;
  backRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: React.Dispatch<React.SetStateAction<InlineCreatorState | null>>;
  onUploadFiles: (files: File[], side: 'front' | 'back') => Promise<void>;
  onCommit: (keepOpenForNext: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const [uploadSide, setUploadSide] = useState<'front' | 'back'>('front');
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="mx-3 sm:mx-4 my-2.5 rounded-xl border border-[#6E94BD]/45 bg-[#1B1F27] p-3.5 space-y-2.5 shadow-lg shadow-black/30">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length > 0) {
            void onUploadFiles(files, uploadSide);
          }
        }}
      />

      <div className="flex items-center justify-between text-[11px] text-[#8D96A5]">
        <span className="font-medium text-[#D8DEE8]">Novo flashcard</span>
        <span>Enter → Verso · Ctrl+Enter → Salvar e criar outro · Esc</span>
      </div>

      <div className="space-y-1.5">
        <textarea
          ref={frontRef}
          rows={2}
          value={creator.front}
          onChange={(e) =>
            onChange((prev) => (prev ? { ...prev, front: e.target.value } : prev))
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void onCommit(true);
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              backRef.current?.focus();
            }
          }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files || []).filter((f) =>
              f.type.startsWith('image/')
            );
            if (files.length > 0) {
              e.preventDefault();
              void onUploadFiles(files, 'front');
            }
          }}
          placeholder="Frente (pergunta ou conceito) — cole print com Ctrl+V..."
          className="w-full rounded-lg bg-[#121418] border border-white/[0.09] px-3 py-2 text-[13.5px] font-medium text-[#F1F5F9] placeholder:text-[#6B7485] focus:outline-none focus:border-[#6E94BD]/70 resize-y"
        />

        {creator.frontImages.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {creator.frontImages.map((img, i) =>
              img.type === 'image' ? (
                <div key={i} className="relative rounded border border-white/[0.1] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.alt || 'Frente'}
                    referrerPolicy="no-referrer"
                    className="h-12 w-auto object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange((prev) =>
                        prev
                          ? {
                              ...prev,
                              frontImages: prev.frontImages.filter((_, idx) => idx !== i),
                            }
                          : prev
                      )
                    }
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center"
                  >
                    <X size={9} />
                  </button>
                </div>
              ) : null
            )}
          </div>
        )}
      </div>

      <div className="space-y-1.5 pl-3 border-l border-white/[0.12]">
        <textarea
          ref={backRef}
          rows={2}
          value={creator.back}
          onChange={(e) =>
            onChange((prev) => (prev ? { ...prev, back: e.target.value } : prev))
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void onCommit(true);
            }
          }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files || []).filter((f) =>
              f.type.startsWith('image/')
            );
            if (files.length > 0) {
              e.preventDefault();
              void onUploadFiles(files, 'back');
            }
          }}
          placeholder="Verso (resposta) — opcional colar print com Ctrl+V..."
          className="w-full rounded-lg bg-[#121418] border border-white/[0.09] px-3 py-2 text-[13px] text-[#DCE2EC] placeholder:text-[#6B7485] focus:outline-none focus:border-[#6E94BD]/70 resize-y"
        />

        {creator.backImages.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {creator.backImages.map((img, i) =>
              img.type === 'image' ? (
                <div key={i} className="relative rounded border border-white/[0.1] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.alt || 'Verso'}
                    referrerPolicy="no-referrer"
                    className="h-12 w-auto object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange((prev) =>
                        prev
                          ? {
                              ...prev,
                              backImages: prev.backImages.filter((_, idx) => idx !== i),
                            }
                          : prev
                      )
                    }
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center"
                  >
                    <X size={9} />
                  </button>
                </div>
              ) : null
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setUploadSide('front');
              fileRef.current?.click();
            }}
            className="h-7 px-2 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-[#C6CDD8] inline-flex items-center gap-1"
          >
            <ImagePlus size={11} />
            <span>Img Frente</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setUploadSide('back');
              fileRef.current?.click();
            }}
            className="h-7 px-2 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-[11px] text-[#C6CDD8] inline-flex items-center gap-1"
          >
            <ImagePlus size={11} />
            <span>Img Verso</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-7 px-2.5 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-[11.5px] text-[#C6CDD8]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={() => void onCommit(true)}
            className="h-7 px-2.5 rounded-md border border-white/[0.1] bg-[#262B35] hover:bg-[#2F3541] disabled:opacity-50 text-[11.5px] text-[#EAECEF]"
          >
            Salvar e +1
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={() => void onCommit(false)}
            className="h-7 px-3 rounded-md bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-50 text-[11.5px] font-medium text-white"
          >
            {creating ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DeckCardsDrawer({
  deckNode,
  branchCards,
  initialFilter,
  nodeMap,
  memorySummaries,
  onClose,
  onInlineCreateCard,
  onInlineUpdateCard,
  onInlineDuplicateCard,
  onInlineMoveCard,
  onEditCard,
  onPreviewCard,
  onDeleteCard,
  onStudyCards,
}: DeckCardsDrawerProps) {
  const [activeFilter, setActiveFilter] =
    useState<CardMemoryFilterKey>(initialFilter);
  const [search, setSearch] = useState('');
  const [expandedBackIds, setExpandedBackIds] = useState<Set<string>>(
    () => new Set()
  );
  const [panelWide, setPanelWide] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [toast, setToast] = useState<string | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [creator, setCreator] = useState<InlineCreatorState | null>(null);
  const [creating, setCreating] = useState(false);
  const [cardOrder, setCardOrder] = useState<string[]>(() =>
    readCardOrder(deckNode.deck.id)
  );
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    cardId: string;
    pos: FlashcardDropPos;
  } | null>(null);

  const creatorFrontRef = useRef<HTMLTextAreaElement>(null);
  const creatorBackRef = useRef<HTMLTextAreaElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2500);
  }, []);

  const markSaving = () => {
    setSaveState('saving');
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
  };

  const markSaved = () => {
    setSaveState('saved');
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => setSaveState('idle'), 2200);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pasteModalOpen) {
          setPasteModalOpen(false);
          return;
        }
        if (creator) {
          setCreator(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [creator, onClose, pasteModalOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const allDeckNodes = useMemo(() => {
    return Array.from(nodeMap.values()).sort((a, b) =>
      a.fullPath.localeCompare(b.fullPath, 'pt-BR')
    );
  }, [nodeMap]);

  const cardsWithSummary = useMemo(() => {
    const rankMap = new Map<string, number>();
    cardOrder.forEach((id, idx) => rankMap.set(id, idx));

    const sorted = [...branchCards].sort((a, b) => {
      const ra = rankMap.get(a.id);
      const rb = rankMap.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return a.created_at.localeCompare(b.created_at);
    });

    return sorted.map((card) => ({
      card,
      summary:
        memorySummaries?.[card.id] ??
        buildMemorySummary(createInitialMemoryState(card.id)),
      deckPath: nodeMap.get(card.deck_id)?.fullPath ?? deckNode.deck.name,
      deckName: nodeMap.get(card.deck_id)?.deck.name ?? deckNode.deck.name,
    }));
  }, [branchCards, cardOrder, deckNode.deck.name, memorySummaries, nodeMap]);

  const countsByFilter = useMemo(() => {
    const counts: Record<CardMemoryFilterKey, number> = {
      all: 0,
      dominados: 0,
      faceis: 0,
      lentos: 0,
      erros: 0,
      graves: 0,
      sem_avaliacao: 0,
    };
    for (const item of cardsWithSummary) {
      if (!item.summary.ativo) continue;
      counts.all += 1;
      if (item.summary.estado_memoria === 'DOMINADO') counts.dominados += 1;
      else if (item.summary.estado_memoria === 'ESTAVEL') counts.faceis += 1;
      else if (item.summary.estado_memoria === 'FRACO') counts.lentos += 1;
      else if (item.summary.estado_memoria === 'CRITICO') counts.erros += 1;
      else counts.sem_avaliacao += 1;
      if (item.summary.estado_grave) counts.graves += 1;
    }
    return counts;
  }, [cardsWithSummary]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cardsWithSummary.filter(({ card, summary, deckPath }) => {
      if (!summary.ativo) return false;
      if (!matchesFilter(summary, activeFilter)) return false;
      if (!q) return true;
      return (
        card.front.toLowerCase().includes(q) ||
        card.back.toLowerCase().includes(q) ||
        deckPath.toLowerCase().includes(q)
      );
    });
  }, [activeFilter, cardsWithSummary, search]);

  const allBacksExpanded =
    filteredItems.length > 0 &&
    filteredItems.every((i) => expandedBackIds.has(i.card.id));

  const toggleAllBacks = () => {
    if (allBacksExpanded) {
      setExpandedBackIds(new Set());
    } else {
      setExpandedBackIds(new Set(filteredItems.map((i) => i.card.id)));
    }
  };

  const toggleBack = (cardId: string) => {
    setExpandedBackIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const openInlineCreator = (afterCardId: string | null) => {
    setCreator({
      afterCardId,
      front: '',
      back: '',
      frontImages: [],
      backImages: [],
    });
    window.setTimeout(() => creatorFrontRef.current?.focus(), 20);
  };

  const insertCardIntoLocalOrder = (newId: string, afterCardId: string | null) => {
    setCardOrder((prev) => {
      const base =
        prev.length > 0
          ? prev.filter((id) => branchCards.some((c) => c.id === id))
          : branchCards.map((c) => c.id);
      const next = base.filter((id) => id !== newId);
      if (afterCardId) {
        const idx = next.indexOf(afterCardId);
        if (idx >= 0) {
          next.splice(idx + 1, 0, newId);
          writeCardOrder(deckNode.deck.id, next);
          return next;
        }
      }
      next.push(newId);
      writeCardOrder(deckNode.deck.id, next);
      return next;
    });
  };

  const handleCommitInlineCreator = async (keepOpenForNext: boolean) => {
    if (!creator || creating) return;
    const frontBuilt = buildQuickSideContent(creator.front, creator.frontImages);
    const backBuilt = buildQuickSideContent(creator.back, creator.backImages);

    if (!frontBuilt.text) {
      showToast('Digite a Frente (ou cole uma imagem) para criar o flashcard.');
      creatorFrontRef.current?.focus();
      return;
    }

    const finalBackText = backBuilt.text || '—';
    const finalBackContent =
      backBuilt.content.blocks.length > 0
        ? backBuilt.content
        : buildQuickSideContent(finalBackText).content;

    setCreating(true);
    markSaving();
    try {
      const createdId = await onInlineCreateCard({
        deck_id: deckNode.deck.id,
        front: frontBuilt.text,
        back: finalBackText,
        front_content: frontBuilt.content,
        back_content: finalBackContent,
      });
      insertCardIntoLocalOrder(createdId, creator.afterCardId);
      markSaved();
      showToast('Flashcard criado.');
      if (keepOpenForNext) {
        setCreator({
          afterCardId: createdId,
          front: '',
          back: '',
          frontImages: [],
          backImages: [],
        });
        window.setTimeout(() => creatorFrontRef.current?.focus(), 20);
      } else {
        setCreator(null);
      }
    } catch (err) {
      setSaveState('error');
      showToast(err instanceof Error ? err.message : 'Erro ao criar flashcard.');
    } finally {
      setCreating(false);
    }
  };

  const handleCreatorImageFiles = async (
    files: File[],
    side: 'front' | 'back'
  ) => {
    for (const file of files) {
      try {
        const url = await readImageFileAsSafeDataUrl(file);
        const block: FlashcardContentBlock = {
          type: 'image',
          url,
          alt: file.name.replace(/\.[^.]+$/, ''),
          width: 'full',
        };
        setCreator((prev) => {
          if (!prev) return prev;
          return side === 'front'
            ? { ...prev, frontImages: [...prev.frontImages, block] }
            : { ...prev, backImages: [...prev.backImages, block] };
        });
        showToast(`Imagem adicionada ${side === 'front' ? 'na Frente' : 'no Verso'}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Falha ao ler imagem.');
      }
    }
  };

  const handleSaveCardPatch = async (
    cardId: string,
    patch: Partial<{
      front: string;
      back: string;
      front_content: FlashcardRichContent | null;
      back_content: FlashcardRichContent | null;
    }>
  ) => {
    markSaving();
    try {
      await onInlineUpdateCard(cardId, patch);
      markSaved();
    } catch (err) {
      setSaveState('error');
      showToast(err instanceof Error ? err.message : 'Erro ao salvar flashcard.');
    }
  };

  const handleDuplicate = async (card: FlashcardRecord) => {
    markSaving();
    try {
      const createdId = await onInlineDuplicateCard(card);
      insertCardIntoLocalOrder(createdId, card.id);
      markSaved();
      showToast('Flashcard duplicado.');
    } catch (err) {
      setSaveState('error');
      showToast(err instanceof Error ? err.message : 'Erro ao duplicar flashcard.');
    }
  };

  const handleMoveToDeck = async (cardId: string, targetDeckId: string) => {
    markSaving();
    try {
      await onInlineMoveCard(cardId, targetDeckId);
      const targetName = nodeMap.get(targetDeckId)?.deck.name ?? 'outro baralho';
      markSaved();
      showToast(`Flashcard movido para ${targetName}.`);
    } catch (err) {
      setSaveState('error');
      showToast(err instanceof Error ? err.message : 'Erro ao mover flashcard.');
    }
  };

  const handleReorderDrop = (targetCardId: string, pos: FlashcardDropPos) => {
    if (!draggedCardId || draggedCardId === targetCardId) {
      setDraggedCardId(null);
      setDropTarget(null);
      return;
    }

    const currentIds = cardsWithSummary.map((item) => item.card.id);
    const filtered = currentIds.filter((id) => id !== draggedCardId);
    const targetIdx = filtered.indexOf(targetCardId);
    if (targetIdx < 0) {
      setDraggedCardId(null);
      setDropTarget(null);
      return;
    }

    const insertIdx = pos === 'before' ? targetIdx : targetIdx + 1;
    filtered.splice(insertIdx, 0, draggedCardId);
    setCardOrder(filtered);
    writeCardOrder(deckNode.deck.id, filtered);
    setDraggedCardId(null);
    setDropTarget(null);
    showToast('Ordem atualizada.');
  };

  const handleBulkImport = async (drafts: ImportedFlashcardDraft[]) => {
    markSaving();
    let count = 0;
    try {
      for (const d of drafts) {
        const createdId = await onInlineCreateCard({
          deck_id: deckNode.deck.id,
          front: d.front || richContentToPlainText(d.front_content) || 'Sem pergunta',
          back: d.back || richContentToPlainText(d.back_content) || '—',
          front_content: d.front_content,
          back_content: d.back_content,
        });
        insertCardIntoLocalOrder(createdId, null);
        count += 1;
      }
      markSaved();
      showToast(
        `${count} ${count === 1 ? 'flashcard importado' : 'flashcards importados'} do Notion.`
      );
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };



  const activeFilterLabel =
    FILTER_OPTIONS.find((o) => o.key === activeFilter)?.label ?? 'Todas';

  return (
    <div
      className="fixed inset-0 z-[115] bg-black/70 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="deck-cards-drawer-title"
    >
      <div
        className={`relative w-full h-full bg-[#15171C] border-l border-white/[0.09] shadow-2xl flex flex-col transition-all duration-200 ${
          panelWide ? 'max-w-[96vw]' : 'max-w-3xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="deck-cards-drawer-title"
              className="text-[15px] font-semibold text-[#EAECEF] truncate"
            >
              {deckNode.deck.name}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-[#8D96A5] mt-0.5 tabular-nums">
              <span className="truncate max-w-[280px]">{deckNode.fullPath}</span>
              <span aria-hidden="true">·</span>
              <span>
                {filteredItems.length}{' '}
                {filteredItems.length === 1 ? 'flashcard' : 'flashcards'}
                {activeFilter !== 'all' ? ` em ${activeFilterLabel}` : ''}
              </span>
              {saveState === 'saving' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#9CB9D6]">
                    <Loader2 size={10} className="animate-spin" />
                    Salvando...
                  </span>
                </>
              )}
              {saveState === 'saved' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#8BB8A1]">
                    <Check size={10} />
                    Salvo
                  </span>
                </>
              )}
              {saveState === 'error' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-rose-300">Erro ao salvar</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {filteredItems.length > 0 && (
              <button
                type="button"
                onClick={toggleAllBacks}
                title={allBacksExpanded ? 'Recolher todos os versos' : 'Expandir todos os versos'}
                className="h-8 px-2 rounded-lg text-xs text-[#8D96A5] hover:text-[#EAECEF] hover:bg-white/[0.07] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                {allBacksExpanded ? (
                  <ChevronsDownUp size={14} />
                ) : (
                  <ChevronsUpDown size={14} />
                )}
                <span className="hidden sm:inline">
                  {allBacksExpanded ? 'Recolher' : 'Expandir'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setPanelWide((v) => !v)}
              title={panelWide ? 'Reduzir painel' : 'Expandir painel'}
              aria-label={panelWide ? 'Reduzir painel' : 'Expandir painel'}
              className="hidden md:flex w-8 h-8 rounded-lg items-center justify-center text-[#8D96A5] hover:text-[#EAECEF] hover:bg-white/[0.07] transition-colors"
            >
              {panelWide ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar flashcards"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8D96A5] hover:text-[#EAECEF] hover:bg-white/[0.07] transition-colors shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Barra de ações estilo Editor de Blocos */}
        <div className="px-5 py-3 border-b border-white/[0.07] space-y-2.5 bg-[#191B20]">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search
                size={13}
                aria-hidden="true"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7D8696] pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar na frente ou verso..."
                aria-label="Buscar flashcards nesta pasta"
                className="w-full h-8 bg-[#121418] border border-white/[0.08] rounded-lg pl-8 pr-8 text-xs text-[#EAECEF] placeholder:text-[#727B8B] focus:outline-none focus:border-[#6E94BD]/65"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8791A0] hover:text-[#EAECEF]"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPasteModalOpen(true)}
                title="Colar toggles do Notion ou linhas Pergunta :: Resposta"
                className="h-8 px-2.5 rounded-lg border border-white/[0.09] bg-[#20232A] hover:bg-[#272B34] text-xs text-[#D8DEE8] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
              >
                <ClipboardPaste size={13} className="text-[#8EB0D3]" />
                <span className="hidden sm:inline">Colar do Notion</span>
              </button>

              <button
                type="button"
                onClick={() => openInlineCreator(null)}
                className="h-8 px-2.5 rounded-lg border border-white/[0.09] bg-[#20232A] hover:bg-[#272B34] text-xs font-medium text-[#D8DEE8] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
              >
                <Plus size={13} />
                <span>Novo</span>
              </button>

              <button
                type="button"
                disabled={filteredItems.length === 0}
                onClick={() => {
                  onStudyCards(
                    activeFilter === 'all'
                      ? deckNode.deck.name
                      : `${deckNode.deck.name} · ${activeFilterLabel}`,
                    filteredItems.map((i) => i.card)
                  );
                }}
                className="h-8 px-3.5 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
              >
                <Play size={11} fill="currentColor" />
                <span>Estudar ({filteredItems.length})</span>
              </button>
            </div>
          </div>

          {/* Filtros de quarto / memória */}
          <div
            className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5"
            role="tablist"
            aria-label="Filtrar flashcards por categoria de memória"
          >
            {FILTER_OPTIONS.map((opt) => {
              const isSelected = activeFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveFilter(opt.key)}
                  className={`h-7 px-2.5 rounded-md text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 ${
                    isSelected
                      ? 'bg-[#262B35] text-[#EAECEF] font-medium'
                      : 'text-[#8D96A5] hover:text-[#EAECEF] hover:bg-white/[0.05]'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="text-[11px] tabular-nums opacity-75">
                    {countsByFilter[opt.key]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Lista de flashcards estilo Notion (clique edita direto, ▸ abre verso, ⋮⋮ move/duplica/exclui) */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          {/* Criador inline no topo quando disparado pelo botão + Novo */}
          {creator && creator.afterCardId === null && (
            <InlineCreatorBox
              creator={creator}
              creating={creating}
              frontRef={creatorFrontRef}
              backRef={creatorBackRef}
              onChange={setCreator}
              onUploadFiles={handleCreatorImageFiles}
              onCommit={handleCommitInlineCreator}
              onCancel={() => setCreator(null)}
            />
          )}

          {filteredItems.length === 0 && !creator ? (
            <div className="py-16 px-6 text-center space-y-3">
              <p className="text-sm text-[#CBD5E1]">
                Nenhum flashcard encontrado neste filtro.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {activeFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter('all')}
                    className="h-8 px-3 rounded-lg border border-white/[0.1] bg-[#20232A] hover:bg-[#282C35] text-xs text-[#E2E8F0] transition-colors"
                  >
                    Ver todas ({countsByFilter.all})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPasteModalOpen(true)}
                  className="h-8 px-3 rounded-lg border border-white/[0.1] bg-[#20232A] hover:bg-[#282C35] text-xs text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors"
                >
                  <ClipboardPaste size={12} />
                  <span>Colar do Notion</span>
                </button>
                <button
                  type="button"
                  onClick={() => openInlineCreator(null)}
                  className="h-8 px-3 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] text-xs font-medium text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Plus size={12} />
                  <span>Novo flashcard</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.055]">
              {filteredItems.map(({ card, summary, deckPath, deckName }) => {
                const isBackOpen = expandedBackIds.has(card.id);
                const isFromSubdeck = card.deck_id !== deckNode.deck.id;

                return (
                  <React.Fragment key={card.id}>
                    <FlashcardInlineItem
                      card={card}
                      summary={summary}
                      deckName={deckName}
                      deckPath={deckPath}
                      isFromSubdeck={isFromSubdeck}
                      allDeckNodes={allDeckNodes}
                      isBackOpen={isBackOpen}
                      isDragging={draggedCardId === card.id}
                      dropPos={dropTarget?.cardId === card.id ? dropTarget.pos : null}
                      onAutoEditHandled={() => {}}
                      onToggleBack={() => toggleBack(card.id)}
                      onSavePatch={handleSaveCardPatch}
                      onInsertCardAfter={() => openInlineCreator(card.id)}
                      onDuplicate={() => void handleDuplicate(card)}
                      onMoveToDeck={(targetDeckId) => void handleMoveToDeck(card.id, targetDeckId)}
                      onOpenAdvancedEditor={() => onEditCard(card)}
                      onPreview3D={() => onPreviewCard(card, deckPath)}
                      onDelete={() => onDeleteCard(card.id)}
                      onDragStart={() => setDraggedCardId(card.id)}
                      onDragOver={(pos) => setDropTarget({ cardId: card.id, pos })}
                      onDrop={(pos) => handleReorderDrop(card.id, pos)}
                      onDragEnd={() => {
                        setDraggedCardId(null);
                        setDropTarget(null);
                      }}
                      onNotify={showToast}
                    />
                    {creator && creator.afterCardId === card.id && (
                      <InlineCreatorBox
                        creator={creator}
                        creating={creating}
                        frontRef={creatorFrontRef}
                        backRef={creatorBackRef}
                        onChange={setCreator}
                        onUploadFiles={handleCreatorImageFiles}
                        onCommit={handleCommitInlineCreator}
                        onCancel={() => setCreator(null)}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Rodapé rápido estilo Editor de Blocos */}
          {!creator && (
            <div className="px-4 py-4">
              <button
                type="button"
                onClick={() => openInlineCreator(filteredItems[filteredItems.length - 1]?.card.id ?? null)}
                className="w-full h-9 rounded-lg border border-dashed border-white/[0.1] hover:border-white/[0.22] hover:bg-white/[0.025] text-xs text-[#8D96A5] hover:text-[#EAECEF] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus size={13} />
                <span>Adicionar flashcard</span>
              </button>
            </div>
          )}
        </div>

        {/* Toast sutil */}
        {toast && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-lg border border-white/[0.12] bg-[#22262E] px-3.5 py-2 text-xs text-[#EAECEF] shadow-xl">
            {toast}
          </div>
        )}

        <FlashcardPasteModal
          open={pasteModalOpen}
          deckName={deckNode.deck.name}
          onClose={() => setPasteModalOpen(false)}
          onImport={handleBulkImport}
        />
      </div>
    </div>
  );
}
