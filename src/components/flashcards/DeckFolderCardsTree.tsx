'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  ClipboardPaste,
  Folder,
  FolderOpen,
  FolderPlus,
  ImagePlus,
  Pencil,
  Play,
  Plus,
  X,
} from 'lucide-react';
import { DeckRecord, DeckTreeNode, FlashcardRecord } from '@/types/flashcardTree';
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
} from '@/lib/flashcardNotionImport';
import type { HotelRoomId } from '@/types/hotel';
import { HotelRoomSceneSvg } from '@/components/hotel/HotelScenesSvg';
import FlashcardInlineItem, { type FlashcardDropPos } from './FlashcardInlineItem';
import HoldToDeleteButton from './HoldToDeleteButton';

export type CardMemoryFilterKey =
  | 'all'
  | 'dominados'
  | 'faceis'
  | 'lentos'
  | 'erros'
  | 'graves'
  | 'sem_avaliacao';

export interface FolderCardCounts {
  total: number;
  dominados: number;
  faceis: number;
  lentos: number;
  erros: number;
  graves: number;
  sem_avaliacao: number;
}

export function computeSubtreeMemoryCounts(
  node: DeckTreeNode,
  allFlashcards: FlashcardRecord[],
  memorySummaries?: Record<string, FlashcardMemorySummary>
): FolderCardCounts {
  const subtreeIds = new Set<string>();
  const collect = (n: DeckTreeNode) => {
    subtreeIds.add(n.deck.id);
    for (const child of n.children) collect(child);
  };
  collect(node);

  const counts: FolderCardCounts = {
    total: 0,
    dominados: 0,
    faceis: 0,
    lentos: 0,
    erros: 0,
    graves: 0,
    sem_avaliacao: 0,
  };

  for (const card of allFlashcards) {
    if (!subtreeIds.has(card.deck_id)) continue;
    const sum =
      memorySummaries?.[card.id] ??
      buildMemorySummary(createInitialMemoryState(card.id));
    if (!sum.ativo) continue;
    counts.total += 1;
    if (sum.estado_memoria === 'DOMINADO') counts.dominados += 1;
    else if (sum.estado_memoria === 'ESTAVEL') counts.faceis += 1;
    else if (sum.estado_memoria === 'FRACO') counts.lentos += 1;
    else if (sum.estado_memoria === 'CRITICO') counts.erros += 1;
    else counts.sem_avaliacao += 1;
    if (sum.estado_grave) counts.graves += 1;
  }

  return counts;
}

export function matchesMemoryFilter(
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

export const ROOM_SLOTS: {
  key: Exclude<CardMemoryFilterKey, 'all' | 'sem_avaliacao'>;
  roomId: HotelRoomId;
  roomName: string;
  label: string;
  countField: keyof FolderCardCounts;
  badgeActive: string;
  borderActive: string;
  isGrave?: boolean;
}[] = [
  {
    key: 'dominados',
    roomId: 'piscina',
    roomName: 'Piscina',
    label: 'Dominados',
    countField: 'dominados',
    badgeActive: 'text-sky-50 border-sky-300/45 bg-[#0d1d24]/90',
    borderActive: 'border-sky-300/45 hover:border-sky-200/75',
  },
  {
    key: 'faceis',
    roomId: 'descanso',
    roomName: 'Descanso',
    label: 'Fáceis',
    countField: 'faceis',
    badgeActive: 'text-[#e3f1e6] border-[#8fb398]/50 bg-[#152019]/90',
    borderActive: 'border-[#8fb398]/45 hover:border-[#a7c8af]/75',
  },
  {
    key: 'lentos',
    roomId: 'academia',
    roomName: 'Academia',
    label: 'Lentos',
    countField: 'lentos',
    badgeActive: 'text-amber-50 border-amber-300/45 bg-[#241b11]/90',
    borderActive: 'border-amber-300/40 hover:border-amber-200/70',
  },
  {
    key: 'erros',
    roomId: 'estudos',
    roomName: 'Estudos',
    label: 'Erros',
    countField: 'erros',
    badgeActive: 'text-rose-50 border-rose-300/45 bg-[#261618]/90',
    borderActive: 'border-rose-300/40 hover:border-rose-200/70',
  },
  {
    key: 'graves',
    roomId: 'enfermaria',
    roomName: 'Enfermaria',
    label: 'Graves',
    countField: 'graves',
    badgeActive: 'text-rose-50 border-rose-400/55 bg-[#2f1216]/95',
    borderActive: 'border-rose-400/55 hover:border-rose-300/85',
    isGrave: true,
  },
];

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

interface InlineDeckSubcreatorProps {
  placeholder: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel: () => void;
}

function InlineDeckSubcreator({
  placeholder,
  onSubmit,
  onCancel,
}: InlineDeckSubcreatorProps) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, []);

  const commit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      onCancel();
      return;
    }
    setSaving(true);
    try {
      await onSubmit(trimmed);
      onCancel();
    } catch {
      setSaving(false);
    }
  };

  return (
    <div className="my-1 flex items-center gap-2 rounded-md border border-[#6E94BD]/40 bg-[#222222] px-2.5 py-1.5">
      <FolderPlus size={14} className="text-[#8EB0D3] shrink-0" />
      <input
        ref={inputRef}
        type="text"
        value={name}
        disabled={saving}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        placeholder={placeholder}
        className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[#f1f1ef] placeholder:text-[#6e6e6a] outline-none"
      />
      <button
        type="button"
        onClick={onCancel}
        className="text-[11px] text-[#8b8a86] hover:text-white px-1.5 py-0.5 rounded"
      >
        Cancelar
      </button>
      <button
        type="button"
        disabled={saving || !name.trim()}
        onClick={() => void commit()}
        className="text-[11px] font-medium bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-40 text-white px-2.5 py-1 rounded"
      >
        {saving ? 'Criando...' : 'Criar'}
      </button>
    </div>
  );
}

interface InlineCardCreatorState {
  deckId: string;
  afterCardId: string | null;
  front: string;
  back: string;
  frontImages: FlashcardContentBlock[];
  backImages: FlashcardContentBlock[];
}

function InlineCardCreatorBox({
  creator,
  creating,
  frontRef,
  backRef,
  onChange,
  onUploadFiles,
  onCommit,
  onCancel,
}: {
  creator: InlineCardCreatorState;
  creating: boolean;
  frontRef: React.RefObject<HTMLTextAreaElement | null>;
  backRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: React.Dispatch<React.SetStateAction<InlineCardCreatorState | null>>;
  onUploadFiles: (files: File[], side: 'front' | 'back') => Promise<void>;
  onCommit: (keepOpenForNext: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const [uploadSide, setUploadSide] = useState<'front' | 'back'>('front');
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="my-2 rounded-lg border border-[#6E94BD]/45 bg-[#222222] p-3 space-y-2">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length > 0) void onUploadFiles(files, uploadSide);
        }}
      />

      <div className="flex items-center justify-between gap-2 text-[11px] text-[#8b8a86]">
        <span className="font-medium text-[#e8e8e6]">Novo flashcard</span>
        <span className="hidden sm:inline">Enter → Verso · Ctrl+Enter → Salvar e +1 · Esc</span>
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
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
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
          className="w-full rounded-md bg-[#191919] border border-white/[0.08] px-2.5 py-2 text-[13.5px] font-medium text-[#f1f1ef] placeholder:text-[#666560] focus:outline-none focus:border-[#6E94BD]/70 resize-y"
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

      <div className="space-y-1.5 pl-3 border-l border-white/[0.1]">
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
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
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
          className="w-full rounded-md bg-[#191919] border border-white/[0.08] px-2.5 py-2 text-[13px] text-[#dcdbd6] placeholder:text-[#666560] focus:outline-none focus:border-[#6E94BD]/70 resize-y"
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

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setUploadSide('front');
              fileRef.current?.click();
            }}
            className="h-6 px-2 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#cfcec9] inline-flex items-center gap-1"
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
            className="h-6 px-2 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#cfcec9] inline-flex items-center gap-1"
          >
            <ImagePlus size={11} />
            <span>Img Verso</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-6 px-2 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#b4b4b0]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={() => void onCommit(true)}
            className="h-6 px-2 rounded border border-white/[0.1] bg-[#2a2e36] hover:bg-[#343943] disabled:opacity-50 text-[11px] text-[#f1f1ef]"
          >
            Salvar e +1
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={() => void onCommit(false)}
            className="h-6 px-2.5 rounded bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-50 text-[11px] font-medium text-white"
          >
            {creating ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeckFolderCardsTreeProps {
  rootNodes: DeckTreeNode[];
  allDeckNodes: DeckTreeNode[];
  allFlashcards: FlashcardRecord[];
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  expandedDeckIds: Set<string>;
  openCardBackIds: Set<string>;
  activeRoomFilter: CardMemoryFilterKey;
  searchQuery: string;
  hideEmpty?: boolean;
  editMode?: boolean;
  onToggleDeckExpand: (deckId: string) => void;
  onExpandDeck: (deckId: string) => void;
  onToggleCardBack: (cardId: string) => void;
  onSelectRoomFilter: (filter: CardMemoryFilterKey) => void;
  onInlineCreateDeck: (name: string, parentId: string | null) => Promise<void>;
  onInlineRenameDeck: (deckId: string, name: string) => Promise<void>;
  onRequestDeleteDeck: (deck: DeckRecord) => void;
  onInlineCreateCard: (values: {
    deck_id: string;
    front: string;
    back: string;
    front_content?: FlashcardRichContent | null;
    back_content?: FlashcardRichContent | null;
  }) => Promise<string>;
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
  onEditCardAdvanced: (card: FlashcardRecord) => void;
  onPreviewCard: (card: FlashcardRecord, deckPath: string) => void;
  onDeleteCard: (cardId: string) => Promise<void>;
  onPlayBranch: (deckId: string) => void;
  onOpenPasteModal: (deckId: string) => void;
  onNotify: (msg: string) => void;
}

export default function DeckFolderCardsTree({
  rootNodes,
  allDeckNodes,
  allFlashcards,
  memorySummaries,
  expandedDeckIds,
  openCardBackIds,
  activeRoomFilter,
  searchQuery,
  hideEmpty = false,
  editMode = false,
  onToggleDeckExpand,
  onExpandDeck,
  onToggleCardBack,
  onSelectRoomFilter,
  onInlineCreateDeck,
  onInlineRenameDeck,
  onRequestDeleteDeck,
  onInlineCreateCard,
  onInlineUpdateCard,
  onInlineDuplicateCard,
  onInlineMoveCard,
  onEditCardAdvanced,
  onPreviewCard,
  onDeleteCard,
  onPlayBranch,
  onOpenPasteModal,
  onNotify,
}: DeckFolderCardsTreeProps) {
  const [renamingDeckId, setRenamingDeckId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [creatingSubdeckParentId, setCreatingSubdeckParentId] = useState<string | null>(null);
  const [cardCreator, setCardCreator] = useState<InlineCardCreatorState | null>(null);
  const [creatingCard, setCreatingCard] = useState(false);
  const [autoEditCard, setAutoEditCard] = useState<{
    id: string;
    side: 'front' | 'back';
  } | null>(null);
  const [dragState, setDragState] = useState<{
    deckId: string;
    cardId: string;
    overCardId: string | null;
    pos: FlashcardDropPos | null;
  } | null>(null);
  const [orderVersion, setOrderVersion] = useState(0);

  const renameInputRef = useRef<HTMLInputElement>(null);
  const creatorFrontRef = useRef<HTMLTextAreaElement>(null);
  const creatorBackRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!renamingDeckId) return;
    const t = window.setTimeout(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }, 15);
    return () => window.clearTimeout(t);
  }, [renamingDeckId]);

  const countsByDeckId = useMemo(() => {
    const map = new Map<string, FolderCardCounts>();
    const visit = (node: DeckTreeNode) => {
      map.set(
        node.deck.id,
        computeSubtreeMemoryCounts(node, allFlashcards, memorySummaries)
      );
      for (const child of node.children) visit(child);
    };
    for (const root of rootNodes) visit(root);
    return map;
  }, [allFlashcards, memorySummaries, rootNodes]);

  const cardsByDeckId = useMemo(() => {
    const map = new Map<string, FlashcardRecord[]>();
    for (const card of allFlashcards) {
      const list = map.get(card.deck_id) ?? [];
      list.push(card);
      map.set(card.deck_id, list);
    }
    return map;
  }, [allFlashcards]);

  const getOrderedCardsForDeck = (deckId: string): FlashcardRecord[] => {
    void orderVersion;
    const raw = cardsByDeckId.get(deckId) ?? [];
    const savedOrder = readCardOrder(deckId);
    const indexById = new Map<string, number>();
    savedOrder.forEach((id, i) => indexById.set(id, i));

    const q = searchQuery.trim().toLowerCase();

    return [...raw]
      .sort((a, b) => {
        const ia = indexById.has(a.id) ? indexById.get(a.id)! : Number.MAX_SAFE_INTEGER;
        const ib = indexById.has(b.id) ? indexById.get(b.id)! : Number.MAX_SAFE_INTEGER;
        if (ia !== ib) return ia - ib;
        return a.created_at.localeCompare(b.created_at);
      })
      .filter((card) => {
        const sum =
          memorySummaries?.[card.id] ??
          buildMemorySummary(createInitialMemoryState(card.id));
        if (!matchesMemoryFilter(sum, activeRoomFilter)) return false;
        if (!q) return true;
        return (
          card.front.toLowerCase().includes(q) ||
          card.back.toLowerCase().includes(q)
        );
      });
  };

  const commitRenameDeck = async (deck: DeckRecord) => {
    const trimmed = renameDraft.trim();
    setRenamingDeckId(null);
    if (!trimmed || trimmed === deck.name) return;
    await onInlineRenameDeck(deck.id, trimmed);
  };

  const openInlineCardCreator = (deckId: string, afterCardId: string | null) => {
    onExpandDeck(deckId);
    setCardCreator({
      deckId,
      afterCardId,
      front: '',
      back: '',
      frontImages: [],
      backImages: [],
    });
    window.setTimeout(() => creatorFrontRef.current?.focus(), 30);
  };

  const handleUploadCreatorFiles = async (files: File[], side: 'front' | 'back') => {
    const added: FlashcardContentBlock[] = [];
    for (const file of files) {
      try {
        const url = await readImageFileAsSafeDataUrl(file);
        added.push({ type: 'image', url, alt: file.name || 'Imagem' });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Imagem inválida.');
      }
    }
    if (added.length === 0) return;
    setCardCreator((prev) =>
      prev
        ? {
            ...prev,
            frontImages: side === 'front' ? [...prev.frontImages, ...added] : prev.frontImages,
            backImages: side === 'back' ? [...prev.backImages, ...added] : prev.backImages,
          }
        : prev
    );
  };

  const handleCommitInlineCard = async (keepOpenForNext: boolean) => {
    if (!cardCreator || creatingCard) return;
    const frontBuilt = buildQuickSideContent(cardCreator.front, cardCreator.frontImages);
    const backBuilt = buildQuickSideContent(cardCreator.back, cardCreator.backImages);
    const frontPlain =
      frontBuilt.text.trim() ||
      (cardCreator.frontImages.length > 0 ? richContentToPlainText(frontBuilt.content) : '');
    const backPlain =
      backBuilt.text.trim() ||
      (cardCreator.backImages.length > 0 ? richContentToPlainText(backBuilt.content) : '');

    if (!frontPlain) {
      onNotify('Escreva a frente ou cole uma imagem antes de salvar.');
      creatorFrontRef.current?.focus();
      return;
    }

    setCreatingCard(true);
    try {
      const createdId = await onInlineCreateCard({
        deck_id: cardCreator.deckId,
        front: frontPlain,
        back: backPlain || frontPlain,
        front_content: frontBuilt.content.blocks.length > 0 ? frontBuilt.content : null,
        back_content: backBuilt.content.blocks.length > 0 ? backBuilt.content : null,
      });

      const currentIds = (cardsByDeckId.get(cardCreator.deckId) ?? []).map((c) => c.id);
      const savedOrder = readCardOrder(cardCreator.deckId);
      const merged = [
        ...savedOrder.filter((id) => currentIds.includes(id)),
        ...currentIds.filter((id) => !savedOrder.includes(id)),
      ].filter((id) => id !== createdId);

      if (cardCreator.afterCardId) {
        const idx = merged.indexOf(cardCreator.afterCardId);
        if (idx >= 0) merged.splice(idx + 1, 0, createdId);
        else merged.push(createdId);
      } else {
        merged.push(createdId);
      }
      writeCardOrder(cardCreator.deckId, merged);
      setOrderVersion((v) => v + 1);

      if (keepOpenForNext) {
        setCardCreator({
          deckId: cardCreator.deckId,
          afterCardId: createdId,
          front: '',
          back: '',
          frontImages: [],
          backImages: [],
        });
        window.setTimeout(() => creatorFrontRef.current?.focus(), 25);
      } else {
        setCardCreator(null);
      }
      onNotify('Flashcard criado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar flashcard.');
    } finally {
      setCreatingCard(false);
    }
  };

  const handleCardDrop = (
    deckId: string,
    targetCardId: string,
    pos: FlashcardDropPos
  ) => {
    if (!dragState || dragState.deckId !== deckId || dragState.cardId === targetCardId) {
      setDragState(null);
      return;
    }
    const ordered = getOrderedCardsForDeck(deckId).map((c) => c.id);
    const fullIds = (cardsByDeckId.get(deckId) ?? []).map((c) => c.id);
    const saved = readCardOrder(deckId);
    const merged = [
      ...saved.filter((id) => fullIds.includes(id)),
      ...fullIds.filter((id) => !saved.includes(id)),
    ];
    const srcIdx = merged.indexOf(dragState.cardId);
    if (srcIdx < 0) {
      setDragState(null);
      return;
    }
    merged.splice(srcIdx, 1);
    const dstIdx = merged.indexOf(targetCardId);
    if (dstIdx >= 0) {
      merged.splice(pos === 'before' ? dstIdx : dstIdx + 1, 0, dragState.cardId);
    } else if (ordered.length > 0) {
      merged.push(dragState.cardId);
    }
    writeCardOrder(deckId, merged);
    setOrderVersion((v) => v + 1);
    setDragState(null);
  };

  const renderDeckNode = (node: DeckTreeNode, depth: number) => {
    const counts = countsByDeckId.get(node.deck.id) ?? {
      total: 0,
      dominados: 0,
      faceis: 0,
      lentos: 0,
      erros: 0,
      graves: 0,
      sem_avaliacao: 0,
    };
    if (hideEmpty && counts.total === 0) return null;

    const q = searchQuery.trim().toLowerCase();
    const isExpanded = expandedDeckIds.has(node.deck.id) || Boolean(q);
    const isRenaming = renamingDeckId === node.deck.id;
    const ownCards = getOrderedCardsForDeck(node.deck.id);
    const rawOwnCount = (cardsByDeckId.get(node.deck.id) ?? []).length;

    const hasMatchingSelfOrDescendant = (() => {
      if (!q) return true;
      if (node.deck.name.toLowerCase().includes(q)) return true;
      if (ownCards.length > 0) return true;
      const checkDesc = (n: DeckTreeNode): boolean => {
        if (n.deck.name.toLowerCase().includes(q)) return true;
        const dc = (cardsByDeckId.get(n.deck.id) ?? []).some(
          (c) =>
            c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q)
        );
        if (dc) return true;
        return n.children.some(checkDesc);
      };
      return node.children.some(checkDesc);
    })();

    if (!hasMatchingSelfOrDescendant) return null;

    const creatorAtStartOrEnd =
      cardCreator &&
      cardCreator.deckId === node.deck.id &&
      (cardCreator.afterCardId === null ||
        !ownCards.some((c) => c.id === cardCreator.afterCardId));

    return (
      <div key={node.deck.id} className="relative">
        {/* Linha estilo Toggle do Editor de Blocos + 5 Quartos do Hotel */}
        <div
          className={`group/deck flex flex-wrap md:flex-nowrap items-center justify-between gap-2 rounded-md py-1 px-1 transition-colors ${
            depth === 0 ? 'hover:bg-white/[0.035]' : 'hover:bg-white/[0.03]'
          }`}
        >
          {/* Lado esquerdo: + rápido (só Editar), chevron, ícone de pasta, nome */}
          <div className="flex items-center gap-1 min-w-0 flex-1">
            {editMode && (
              <button
                type="button"
                title="Adicionar flashcard neste deck"
                aria-label={`Adicionar flashcard em ${node.deck.name}`}
                onClick={() => openInlineCardCreator(node.deck.id, null)}
                className="w-5 h-5 rounded flex items-center justify-center text-[#7c7b77] hover:text-[#e8e8e6] hover:bg-white/10 opacity-0 group-hover/deck:opacity-100 focus-visible:opacity-100 transition shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              aria-label={isExpanded ? `Recolher ${node.deck.name}` : `Expandir ${node.deck.name}`}
              onClick={() => onToggleDeckExpand(node.deck.id)}
              className="w-5 h-5 rounded flex items-center justify-center text-[#d4d4d1] hover:bg-white/10 shrink-0 transition"
            >
              <ChevronRight
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  isExpanded ? 'rotate-90' : ''
                }`}
                fill="currentColor"
              />
            </button>

            <button
              type="button"
              onClick={() => onToggleDeckExpand(node.deck.id)}
              className="shrink-0 mr-0.5 text-[#d8be90]/85 hover:text-[#e5cc9f] transition-colors"
              aria-label={`Abrir pasta ${node.deck.name}`}
            >
              {isExpanded ? (
                <FolderOpen
                  size={depth === 0 ? 15 : 14}
                  className={depth === 0 ? 'text-[#d8be90]' : 'text-[#9b9a97]'}
                />
              ) : (
                <Folder
                  size={depth === 0 ? 15 : 14}
                  className={depth === 0 ? 'text-[#d8be90]' : 'text-[#9b9a97]'}
                />
              )}
            </button>

            {editMode && isRenaming ? (
              <input
                ref={renameInputRef}
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitRenameDeck(node.deck);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setRenamingDeckId(null);
                  }
                }}
                onBlur={() => void commitRenameDeck(node.deck)}
                className="flex-1 min-w-[120px] rounded bg-[#141414] border border-white/[0.18] px-2 py-0.5 text-[14px] font-medium text-[#f1f1ef] outline-none"
              />
            ) : (
              <div className="flex items-baseline gap-2 min-w-0 flex-1">
                <span
                  onClick={() => onToggleDeckExpand(node.deck.id)}
                  onDoubleClick={(e) => {
                    if (!editMode) return;
                    e.stopPropagation();
                    setRenameDraft(node.deck.name);
                    setRenamingDeckId(node.deck.id);
                  }}
                  title={
                    editMode
                      ? 'Clique para abrir/fechar · Duplo clique para renomear'
                      : 'Clique para abrir/fechar'
                  }
                  className={`truncate cursor-pointer ${
                    depth === 0
                      ? 'text-[14.5px] font-semibold text-[#f1f1ef]'
                      : 'text-[13.5px] font-medium text-[#dcdbd6]'
                  }`}
                >
                  {node.deck.name}
                </span>

                <span className="hidden sm:inline text-[10.5px] text-[#7c7b77] tabular-nums whitespace-nowrap shrink-0">
                  {counts.total} {counts.total === 1 ? 'card' : 'cards'}
                  {node.children.length > 0 && (
                    <>
                      {' · '}
                      {node.children.length}{' '}
                      {node.children.length === 1 ? 'subdeck' : 'subdecks'}
                    </>
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Lado direito: 5 Quartos do Hotel compactos + ações rápidas inline */}
          <div className="flex items-center gap-1.5 shrink-0 pl-5 md:pl-0">
            {/* Ações no hover */}
            <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover/deck:opacity-100 md:focus-within:opacity-100 transition-opacity shrink-0">
              {editMode && (
                <>
                  <button
                    type="button"
                    title="Criar subdeck"
                    aria-label={`Criar subdeck em ${node.deck.name}`}
                    onClick={() => {
                      onExpandDeck(node.deck.id);
                      setCreatingSubdeckParentId(node.deck.id);
                    }}
                    className="w-6 h-6 rounded flex items-center justify-center text-[#9b9a97] hover:text-white hover:bg-white/10"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    title="Renomear deck"
                    aria-label={`Renomear ${node.deck.name}`}
                    onClick={() => {
                      setRenameDraft(node.deck.name);
                      setRenamingDeckId(node.deck.id);
                    }}
                    className="w-6 h-6 rounded flex items-center justify-center text-[#9b9a97] hover:text-white hover:bg-white/10"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={counts.total === 0}
                title={`Jogar ${node.deck.name}`}
                aria-label={`Jogar ${node.deck.name}`}
                onClick={() => onPlayBranch(node.deck.id)}
                className="w-6 h-6 rounded flex items-center justify-center text-[#8EB0D3] hover:text-white hover:bg-[#3A6491]/40 disabled:opacity-30"
              >
                <Play className="w-3 h-3" fill="currentColor" />
              </button>

              {editMode && (
                <HoldToDeleteButton
                  ariaLabel={`Segure para excluir ${node.deck.name}`}
                  title="Segure para excluir (pede confirmação)"
                  onComplete={() => onRequestDeleteDeck(node.deck)}
                />
              )}
            </div>

            {/* 5 Mini-cenas dos Quartos do Hotel */}
            <div className="flex items-center gap-1 shrink-0">
              {ROOM_SLOTS.map((slot) => {
                const value = counts[slot.countField];
                const isRoomSelected = activeRoomFilter === slot.key;
                const isActive = value > 0;

                return (
                  <button
                    key={slot.key}
                    type="button"
                    onClick={() => {
                      onExpandDeck(node.deck.id);
                      onSelectRoomFilter(isRoomSelected ? 'all' : slot.key);
                    }}
                    title={`${slot.roomName} (${slot.label}): ${value} ${
                      value === 1 ? 'card' : 'cards'
                    }`}
                    aria-label={`${slot.roomName} (${slot.label}) em ${node.deck.name}: ${value}`}
                    aria-pressed={isRoomSelected}
                    className={`group/slot relative w-[46px] h-[25px] sm:w-[54px] sm:h-[29px] overflow-hidden rounded border bg-[#111318] transition-all duration-150 outline-none focus-visible:ring-1 focus-visible:ring-[#6E94BD]/80 ${
                      isRoomSelected
                        ? `${slot.borderActive} ring-1 ring-white/40`
                        : isActive
                        ? slot.borderActive
                        : slot.isGrave
                        ? 'border-white/[0.08] hover:border-rose-400/45'
                        : 'border-white/[0.07] hover:border-white/[0.22]'
                    }`}
                  >
                    <HotelRoomSceneSvg
                      roomId={slot.roomId}
                      className={`w-full h-full object-cover block transition-opacity duration-150 ${
                        isActive || isRoomSelected
                          ? 'opacity-100'
                          : 'opacity-30 grayscale-[45%] group-hover/slot:opacity-80 group-hover/slot:grayscale-0'
                      }`}
                    />
                    <span
                      className={`absolute top-[2px] right-[2px] rounded-[3px] border px-1 text-[9px] font-semibold tabular-nums leading-tight ${
                        isActive || isRoomSelected
                          ? slot.badgeActive
                          : 'text-[#9AA3B2] border-white/[0.1] bg-[#0F1216]/85'
                      }`}
                    >
                      {value}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Conteúdo expandido (indentado exatamente como um toggle no Editor de Blocos) */}
        {isExpanded && (
          <div className="pl-4 sm:pl-5 ml-[14px] border-l border-white/[0.06] hover:border-white/[0.11] transition-colors mt-0.5 space-y-0.5 pb-1">
            {/* Subdecks recursivos */}
            {node.children.map((child) => renderDeckNode(child, depth + 1))}

            {/* Criador inline de subdeck dentro desta pasta */}
            {editMode && creatingSubdeckParentId === node.deck.id && (
              <InlineDeckSubcreator
                placeholder="Nome do subdeck..."
                onSubmit={(name) => onInlineCreateDeck(name, node.deck.id)}
                onCancel={() => setCreatingSubdeckParentId(null)}
              />
            )}

            {/* Flashcards próprios deste deck — compactos no modo visualização, autonomia total no Editar */}
            {ownCards.length > 0 && (
              <div className={editMode ? 'space-y-0.5 pt-0.5' : 'space-y-0'}>
                {ownCards.map((card) => {
                  const sum =
                    memorySummaries?.[card.id] ??
                    buildMemorySummary(createInitialMemoryState(card.id));

                  const isAfterThis =
                    editMode &&
                    cardCreator &&
                    cardCreator.deckId === node.deck.id &&
                    cardCreator.afterCardId === card.id;

                  return (
                    <React.Fragment key={card.id}>
                      <div
                        className={
                          editMode
                            ? 'rounded-md bg-white/[0.015] border border-white/[0.045] hover:border-white/[0.09] transition-colors'
                            : ''
                        }
                      >
                        <FlashcardInlineItem
                          card={card}
                          summary={sum}
                          deckName={node.deck.name}
                          deckPath={node.fullPath}
                          isFromSubdeck={false}
                          allDeckNodes={allDeckNodes}
                          isBackOpen={openCardBackIds.has(card.id)}
                          editMode={editMode}
                          autoEditSide={
                            autoEditCard?.id === card.id ? autoEditCard.side : null
                          }
                          isDragging={dragState?.cardId === card.id}
                          dropPos={
                            dragState &&
                            dragState.deckId === node.deck.id &&
                            dragState.overCardId === card.id
                              ? dragState.pos
                              : null
                          }
                          onAutoEditHandled={() => setAutoEditCard(null)}
                          onToggleBack={() => onToggleCardBack(card.id)}
                          onSavePatch={onInlineUpdateCard}
                          onInsertCardAfter={() =>
                            openInlineCardCreator(node.deck.id, card.id)
                          }
                          onDuplicate={() => {
                            void onInlineDuplicateCard(card)
                              .then(() => onNotify('Flashcard duplicado.'))
                              .catch((err) =>
                                onNotify(
                                  err instanceof Error
                                    ? err.message
                                    : 'Erro ao duplicar flashcard.'
                                )
                              );
                          }}
                          onMoveToDeck={(targetDeckId) => {
                            void onInlineMoveCard(card.id, targetDeckId)
                              .then(() => onNotify('Flashcard movido.'))
                              .catch((err) =>
                                onNotify(
                                  err instanceof Error
                                    ? err.message
                                    : 'Erro ao mover flashcard.'
                                )
                              );
                          }}
                          onOpenAdvancedEditor={() => onEditCardAdvanced(card)}
                          onPreview3D={() => onPreviewCard(card, node.fullPath)}
                          onDelete={() => onDeleteCard(card.id)}
                          onDragStart={() =>
                            setDragState({
                              deckId: node.deck.id,
                              cardId: card.id,
                              overCardId: null,
                              pos: null,
                            })
                          }
                          onDragOver={(pos) =>
                            setDragState((prev) =>
                              prev && prev.deckId === node.deck.id
                                ? { ...prev, overCardId: card.id, pos }
                                : prev
                            )
                          }
                          onDrop={(pos) =>
                            handleCardDrop(node.deck.id, card.id, pos)
                          }
                          onDragEnd={() => setDragState(null)}
                          onNotify={onNotify}
                        />
                      </div>

                      {isAfterThis && cardCreator && (
                        <InlineCardCreatorBox
                          creator={cardCreator}
                          creating={creatingCard}
                          frontRef={creatorFrontRef}
                          backRef={creatorBackRef}
                          onChange={setCardCreator}
                          onUploadFiles={handleUploadCreatorFiles}
                          onCommit={handleCommitInlineCard}
                          onCancel={() => setCardCreator(null)}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}

            {/* Criador inline no final (ou início se vazio) */}
            {editMode && creatorAtStartOrEnd && cardCreator && (
              <InlineCardCreatorBox
                creator={cardCreator}
                creating={creatingCard}
                frontRef={creatorFrontRef}
                backRef={creatorBackRef}
                onChange={setCardCreator}
                onUploadFiles={handleUploadCreatorFiles}
                onCommit={handleCommitInlineCard}
                onCancel={() => setCardCreator(null)}
              />
            )}

            {/* Mensagem discreta quando há filtro de quarto ativo e 0 cards aqui */}
            {activeRoomFilter !== 'all' &&
              ownCards.length === 0 &&
              rawOwnCount > 0 && (
                <p className="py-1 pl-2 text-[11px] text-[#6e6e6a]">
                  Nenhum flashcard deste deck neste quarto.
                </p>
              )}

            {/* Rodapé sutil fiel ao NotionBlockItem (somente no modo Editar) */}
            {editMode && (
              <div className="flex flex-wrap items-center gap-2 py-1 pl-2 text-xs text-[#6e6e6a]">
                <button
                  type="button"
                  onClick={() => openInlineCardCreator(node.deck.id, null)}
                  className="hover:text-[#e8e8e6] transition whitespace-nowrap"
                >
                  + Adicionar flashcard
                </button>
                <span className="text-[#4c4c49]" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onOpenPasteModal(node.deck.id)}
                  className="hover:text-[#e8e8e6] transition inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ClipboardPaste size={11} />
                  <span>Colar do Notion</span>
                </button>
                <span className="text-[#4c4c49]" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setCreatingSubdeckParentId(node.deck.id)}
                  className="hover:text-[#e8e8e6] transition whitespace-nowrap"
                >
                  + Subdeck
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderedRoots = rootNodes
    .map((r) => renderDeckNode(r, 0))
    .filter(Boolean);

  if (renderedRoots.length === 0) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-sm text-[#9b9a97]">
          {searchQuery.trim()
            ? 'Nenhum baralho ou flashcard encontrado para essa busca.'
            : hideEmpty
            ? 'Todas as pastas visíveis estão vazias.'
            : 'Nenhum baralho criado ainda.'}
        </p>
      </div>
    );
  }

  return <div className="space-y-1">{renderedRoots}</div>;
}
