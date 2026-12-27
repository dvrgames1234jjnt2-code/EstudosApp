'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bold,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  FolderInput,
  GripVertical,
  Heading2,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DeckTreeNode, FlashcardRecord } from '@/types/flashcardTree';
import type { FlashcardMemorySummary } from '@/types/flashcardMemory';
import {
  extractRichContentImages,
  isSafeImageUrl,
  resolveCardSideContent,
  richContentToPlainText,
  type FlashcardContentBlock,
  type FlashcardRichContent,
} from '@/types/flashcardContent';
import {
  buildQuickSideContent,
  readImageFileAsSafeDataUrl,
} from '@/lib/flashcardNotionImport';
import { FlashcardRichRenderer } from './FlashcardRichRenderer';

export type FlashcardDropPos = 'before' | 'after';

type SlashKind =
  | 'image'
  | 'heading'
  | 'bullet_list'
  | 'numbered_list'
  | 'callout'
  | 'quote'
  | 'code'
  | 'divider';

const SLASH_OPTIONS: {
  id: SlashKind;
  label: string;
  description: string;
  keywords: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  {
    id: 'image',
    label: 'Imagem',
    description: 'Enviar arquivo, colar print (Ctrl+V) ou URL',
    keywords: 'imagem foto print img upload',
    Icon: ImagePlus,
  },
  {
    id: 'heading',
    label: 'Título',
    description: 'Destaca o cabeçalho do lado',
    keywords: 'titulo heading h2 destaque',
    Icon: Heading2,
  },
  {
    id: 'bullet_list',
    label: 'Lista com marcadores',
    description: 'Adiciona tópico em lista',
    keywords: 'lista bullet marcador topico',
    Icon: List,
  },
  {
    id: 'numbered_list',
    label: 'Lista numerada',
    description: 'Itens em sequência 1, 2, 3',
    keywords: 'lista numerada numero ordem',
    Icon: ListOrdered,
  },
  {
    id: 'callout',
    label: 'Destaque (Callout)',
    description: 'Caixa de atenção ou pegadinha',
    keywords: 'callout destaque nota macete alerta pegadinha',
    Icon: AlertTriangle,
  },
  {
    id: 'quote',
    label: 'Citação',
    description: 'Trecho de lei ou observação',
    keywords: 'citacao quote artigo lei',
    Icon: Quote,
  },
  {
    id: 'code',
    label: 'Código / Fórmula',
    description: 'Bloco monoespaçado',
    keywords: 'codigo formula mono code',
    Icon: Code2,
  },
  {
    id: 'divider',
    label: 'Divisor',
    description: 'Linha horizontal sutil',
    keywords: 'divisor linha separador hr',
    Icon: Minus,
  },
];

function getStateMeta(sum: FlashcardMemorySummary): {
  label: string;
  colorCls: string;
} {
  if (sum.estado_memoria === 'DOMINADO')
    return { label: 'Dominado', colorCls: 'text-[#8EB0D3]' };
  if (sum.estado_memoria === 'ESTAVEL')
    return { label: 'Fácil', colorCls: 'text-[#8BB8A1]' };
  if (sum.estado_memoria === 'FRACO')
    return { label: 'Lento', colorCls: 'text-[#C8AD7D]' };
  if (sum.estado_memoria === 'CRITICO')
    return { label: 'Erro', colorCls: 'text-[#C98E94]' };
  return { label: 'Sem avaliação', colorCls: 'text-[#8791A0]' };
}

function getEditableText(
  plain: string,
  content?: FlashcardRichContent | null
): string {
  const resolved = resolveCardSideContent(plain, content);
  const paragraphLines = resolved.blocks
    .filter((b): b is Extract<FlashcardContentBlock, { type: 'paragraph' }> => b.type === 'paragraph')
    .map((b) =>
      b.runs
        .map((r) => {
          let t = r.text;
          if (r.bold) t = `**${t}**`;
          if (r.italic) t = `*${t}*`;
          if (r.code) t = `\`${t}\``;
          if (r.strike) t = `~~${t}~~`;
          return t;
        })
        .join('')
    );

  if (paragraphLines.length > 0) {
    return paragraphLines.join('\n\n');
  }
  const hasOnlyNonPara = resolved.blocks.length > 0;
  if (hasOnlyNonPara) {
    const derived = richContentToPlainText(resolved);
    return derived === '[Imagem]' ? '' : derived;
  }
  return plain;
}

function wrapTextareaSelection(
  el: HTMLTextAreaElement | null,
  currentValue: string,
  marker: string,
  onChange: (next: string) => void
) {
  if (!el) return;
  const start = el.selectionStart ?? currentValue.length;
  const end = el.selectionEnd ?? currentValue.length;
  const selected = currentValue.slice(start, end) || 'texto';
  const next = `${currentValue.slice(0, start)}${marker}${selected}${marker}${currentValue.slice(end)}`;
  onChange(next);
  window.requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + marker.length, start + marker.length + selected.length);
  });
}

function InlineSlashPopup({
  query,
  onPick,
  onClose,
}: {
  query: string;
  onPick: (kind: SlashKind) => void;
  onClose: () => void;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SLASH_OPTIONS;
    return SLASH_OPTIONS.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.keywords.includes(q) ||
        opt.description.toLowerCase().includes(q)
    );
  }, [query]);

  const safeIdx = items.length > 0 ? Math.min(activeIdx, items.length - 1) : 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (items.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIdx((prev) => (prev + 1) % items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIdx((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = items[safeIdx];
        if (chosen) onPick(chosen.id);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [items, onClose, onPick, safeIdx]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label="Inserir bloco no flashcard"
      className="absolute left-0 top-full mt-1 z-50 w-64 max-h-72 overflow-y-auto custom-scrollbar rounded-lg border border-white/[0.12] bg-[#22252D] shadow-2xl p-1 text-[#E8E8E6]"
    >
      <div className="px-2 py-1 text-[10.5px] font-medium text-[#8D96A5] flex items-center justify-between">
        <span>Inserir no card</span>
        {query && <span className="text-[#6F7887]">/{query}</span>}
      </div>
      {items.length === 0 ? (
        <div className="px-2.5 py-2 text-xs text-[#8D96A5]">Nenhum comando encontrado.</div>
      ) : (
        items.map((opt, idx) => {
          const Icon = opt.Icon;
          const active = idx === safeIdx;
          return (
            <button
              key={opt.id}
              type="button"
              role="option"
              aria-selected={active}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                onPick(opt.id);
              }}
              className={`w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                active ? 'bg-white/10 text-white' : 'hover:bg-white/[0.06]'
              }`}
            >
              <span className="w-7 h-7 rounded border border-white/[0.09] bg-[#16181E] flex items-center justify-center shrink-0">
                <Icon size={13} className="text-[#CBD5E1]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium truncate">{opt.label}</span>
                <span className="block text-[10.5px] text-[#8D96A5] truncate">
                  {opt.description}
                </span>
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}

interface FlashcardInlineItemProps {
  card: FlashcardRecord;
  summary: FlashcardMemorySummary;
  deckName: string;
  deckPath: string;
  isFromSubdeck: boolean;
  allDeckNodes: DeckTreeNode[];
  isBackOpen: boolean;
  editMode?: boolean;
  autoEditSide?: 'front' | 'back' | null;
  isDragging: boolean;
  dropPos: FlashcardDropPos | null;
  onAutoEditHandled: () => void;
  onToggleBack: () => void;
  onSavePatch: (
    cardId: string,
    patch: Partial<{
      front: string;
      back: string;
      front_content: FlashcardRichContent | null;
      back_content: FlashcardRichContent | null;
    }>
  ) => Promise<void>;
  onInsertCardAfter: () => void;
  onDuplicate: () => void;
  onMoveToDeck: (targetDeckId: string) => void;
  onOpenAdvancedEditor: () => void;
  onPreview3D: () => void;
  onDelete: () => Promise<void>;
  onDragStart: () => void;
  onDragOver: (pos: FlashcardDropPos) => void;
  onDrop: (pos: FlashcardDropPos) => void;
  onDragEnd: () => void;
  onNotify: (msg: string) => void;
}

export default function FlashcardInlineItem({
  card,
  summary,
  deckName,
  deckPath,
  isFromSubdeck,
  allDeckNodes,
  isBackOpen,
  editMode = true,
  autoEditSide = null,
  isDragging,
  dropPos,
  onAutoEditHandled,
  onToggleBack,
  onSavePatch,
  onInsertCardAfter,
  onDuplicate,
  onMoveToDeck,
  onOpenAdvancedEditor,
  onPreview3D,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onNotify,
}: FlashcardInlineItemProps) {
  const [editingSide, setEditingSide] = useState<'front' | 'back' | null>(null);
  const [draftText, setDraftText] = useState('');
  const [slashState, setSlashState] = useState<{ open: boolean; query: string }>({
    open: false,
    query: '',
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<'main' | 'move'>('main');
  const [moveSearch, setMoveSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [imageUrlPromptSide, setImageUrlPromptSide] = useState<'front' | 'back' | null>(null);
  const [imageUrlDraft, setImageUrlDraft] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetSideRef = useRef<'front' | 'back'>('front');
  const skipBlurSaveRef = useRef(false);

  const stateMeta = getStateMeta(summary);
  const frontContent = useMemo(
    () => resolveCardSideContent(card.front, card.front_content),
    [card.front, card.front_content]
  );
  const backContent = useMemo(
    () => resolveCardSideContent(card.back, card.back_content),
    [card.back, card.back_content]
  );
  const frontImages = useMemo(() => extractRichContentImages(frontContent), [frontContent]);
  const backImages = useMemo(() => extractRichContentImages(backContent), [backContent]);
  const totalImages = frontImages.length + backImages.length;

  const filteredMoveDecks = useMemo(() => {
    const q = moveSearch.trim().toLowerCase();
    return allDeckNodes.filter(
      (n) =>
        n.deck.id !== card.deck_id &&
        (!q ||
          n.deck.name.toLowerCase().includes(q) ||
          n.fullPath.toLowerCase().includes(q))
    );
  }, [allDeckNodes, card.deck_id, moveSearch]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.max(28, el.scrollHeight)}px`;
  }, [draftText, editingSide]);

  // Focus side when requested by parent (e.g. Enter on front -> focus back)
  useEffect(() => {
    if (!autoEditSide) return;
    const t = window.setTimeout(() => {
      setDraftText(
        autoEditSide === 'front'
          ? getEditableText(card.front, card.front_content)
          : getEditableText(card.back, card.back_content)
      );
      setEditingSide(autoEditSide);
      setSlashState({ open: false, query: '' });
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
      });
      onAutoEditHandled();
    }, 0);
    return () => window.clearTimeout(t);
  }, [autoEditSide, card.back, card.back_content, card.front, card.front_content, onAutoEditHandled]);

  // Close handle menu on outside click / Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setMenuView('main');
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuOpen(false);
        setMenuView('main');
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, [menuOpen]);

  const startEditing = (side: 'front' | 'back') => {
    setDraftText(
      side === 'front'
        ? getEditableText(card.front, card.front_content)
        : getEditableText(card.back, card.back_content)
    );
    setEditingSide(side);
    setSlashState({ open: false, query: '' });
    if (side === 'back' && !isBackOpen) {
      onToggleBack();
    }
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
  };

  const commitEdit = async (side: 'front' | 'back', rawValue: string) => {
    const existingBlocks = side === 'front' ? frontContent.blocks : backContent.blocks;
    const originalPlain =
      side === 'front'
        ? getEditableText(card.front, card.front_content)
        : getEditableText(card.back, card.back_content);

    if (rawValue.trim() === originalPlain.trim()) {
      return;
    }

    const built = buildQuickSideContent(rawValue, existingBlocks);
    if (!built.text) {
      onNotify(`${side === 'front' ? 'Frente' : 'Verso'} não pode ficar vazio.`);
      return;
    }

    if (side === 'front') {
      await onSavePatch(card.id, {
        front: built.text,
        front_content: built.content,
      });
    } else {
      await onSavePatch(card.id, {
        back: built.text,
        back_content: built.content,
      });
    }
  };

  const attachImageToSide = async (side: 'front' | 'back', url: string, alt = '') => {
    if (!isSafeImageUrl(url)) {
      onNotify('URL de imagem inválida (use https://, /... ou PNG/JPG/WebP/GIF).');
      return;
    }
    const base = side === 'front' ? frontContent : backContent;
    const nextBlocks: FlashcardContentBlock[] = [
      ...base.blocks,
      { type: 'image', url, ...(alt ? { alt } : {}), width: 'full' },
    ];
    const nextContent: FlashcardRichContent = { version: 1, blocks: nextBlocks };
    const textFallback =
      (side === 'front' ? card.front : card.back).trim() ||
      richContentToPlainText(nextContent) ||
      '[Imagem]';

    if (side === 'front') {
      await onSavePatch(card.id, {
        front: textFallback,
        front_content: nextContent,
      });
    } else {
      if (!isBackOpen) onToggleBack();
      await onSavePatch(card.id, {
        back: textFallback,
        back_content: nextContent,
      });
    }
    onNotify(`Imagem adicionada ${side === 'front' ? 'na Frente' : 'no Verso'}.`);
  };

  const removeImageFromSide = async (side: 'front' | 'back', imgUrl: string) => {
    const base = side === 'front' ? frontContent : backContent;
    const nextBlocks = base.blocks.filter(
      (b) => !(b.type === 'image' && b.url === imgUrl)
    );
    const nextContent: FlashcardRichContent = { version: 1, blocks: nextBlocks };
    const derived = richContentToPlainText(nextContent);
    const fallbackText =
      derived || (nextBlocks.some((b) => b.type === 'image') ? '[Imagem]' : '');
    if (!fallbackText) {
      onNotify('Adicione um texto antes de remover a única imagem deste lado.');
      return;
    }
    if (side === 'front') {
      await onSavePatch(card.id, {
        front: fallbackText,
        front_content: nextContent,
      });
    } else {
      await onSavePatch(card.id, {
        back: fallbackText,
        back_content: nextContent,
      });
    }
  };

  const handleUploadFile = async (file: File, side: 'front' | 'back') => {
    try {
      const dataUrl = await readImageFileAsSafeDataUrl(file);
      await attachImageToSide(side, dataUrl, file.name.replace(/\.[^.]+$/, ''));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Falha ao enviar imagem.');
    }
  };

  const handlePasteInTextarea = async (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    side: 'front' | 'back'
  ) => {
    const files = Array.from(e.clipboardData.files || []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length === 0) return;
    e.preventDefault();
    for (const file of files) {
      await handleUploadFile(file, side);
    }
  };

  const handleSlashPick = async (kind: SlashKind) => {
    const activeSide = editingSide;
    if (!activeSide) return;

    // Remove o comando "/..." do rascunho atual
    const cleaned = draftText.replace(/(?:^|\s)\/[^\s]*$/, '').trim();
    setSlashState({ open: false, query: '' });

    if (kind === 'image') {
      setDraftText(cleaned);
      if (cleaned) await commitEdit(activeSide, cleaned);
      skipBlurSaveRef.current = true;
      setEditingSide(null);
      setImageUrlPromptSide(activeSide);
      setImageUrlDraft('');
      return;
    }

    const base = activeSide === 'front' ? frontContent : backContent;
    const textBuilt = buildQuickSideContent(cleaned, base.blocks);
    let inserted: FlashcardContentBlock;

    switch (kind) {
      case 'heading':
        inserted = { type: 'heading', level: 2, runs: [{ text: cleaned || 'Título' }] };
        break;
      case 'bullet_list':
        inserted = {
          type: 'bullet_list',
          items: [[{ text: 'Item 1' }], [{ text: 'Item 2' }]],
        };
        break;
      case 'numbered_list':
        inserted = {
          type: 'numbered_list',
          items: [[{ text: 'Primeiro ponto' }], [{ text: 'Segundo ponto' }]],
        };
        break;
      case 'callout':
        inserted = {
          type: 'callout',
          tone: 'warning',
          title: 'Atenção',
          runs: [{ text: cleaned || 'Detalhe importante' }],
        };
        break;
      case 'quote':
        inserted = { type: 'quote', runs: [{ text: cleaned || 'Citação' }] };
        break;
      case 'code':
        inserted = { type: 'code', text: cleaned || 'fórmula ou código' };
        break;
      case 'divider':
        inserted = { type: 'divider' };
        break;
    }

    const nextBlocks =
      kind === 'heading' || kind === 'callout' || kind === 'quote' || kind === 'code'
        ? [...base.blocks.filter((b) => b.type !== 'paragraph'), inserted]
        : [...textBuilt.content.blocks, inserted];

    const nextContent: FlashcardRichContent = { version: 1, blocks: nextBlocks };
    const nextPlain =
      richContentToPlainText(nextContent) ||
      (activeSide === 'front' ? card.front : card.back);

    skipBlurSaveRef.current = true;
    setEditingSide(null);
    if (activeSide === 'front') {
      await onSavePatch(card.id, { front: nextPlain, front_content: nextContent });
    } else {
      await onSavePatch(card.id, { back: nextPlain, back_content: nextContent });
    }
    onNotify('Bloco adicionado. Use o menu ⋮⋮ → Editor avançado para ajustar detalhes.');
  };

  const handleTextareaChange = (value: string) => {
    setDraftText(value);
    const match = value.match(/(?:^|\s)\/([^\s]*)$/);
    if (match) {
      setSlashState({ open: true, query: match[1] });
    } else if (slashState.open) {
      setSlashState({ open: false, query: '' });
    }
  };

  const handleTextareaKeyDown = async (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    side: 'front' | 'back'
  ) => {
    if (slashState.open && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) {
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      skipBlurSaveRef.current = true;
      setEditingSide(null);
      setSlashState({ open: false, query: '' });
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      skipBlurSaveRef.current = true;
      await commitEdit(side, draftText);
      setEditingSide(null);
      if (side === 'back') {
        onInsertCardAfter();
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && side === 'front') {
      e.preventDefault();
      skipBlurSaveRef.current = true;
      await commitEdit('front', draftText);
      startEditing('back');
    }
  };

  const handleTextareaBlur = () => {
    if (skipBlurSaveRef.current) {
      skipBlurSaveRef.current = false;
      return;
    }
    if (!editingSide) return;
    const side = editingSide;
    const val = draftText;
    // Atraso curto para permitir cliques na barra inline ou no menu "/"
    window.setTimeout(() => {
      if (slashState.open) return;
      setEditingSide((cur) => (cur === side ? null : cur));
      void commitEdit(side, val);
    }, 120);
  };

  const renderInlineEditor = (side: 'front' | 'back') => (
    <div className="relative space-y-1.5">
      <textarea
        ref={textareaRef}
        value={draftText}
        onChange={(e) => handleTextareaChange(e.target.value)}
        onKeyDown={(e) => void handleTextareaKeyDown(e, side)}
        onBlur={handleTextareaBlur}
        onPaste={(e) => void handlePasteInTextarea(e, side)}
        placeholder={
          side === 'front'
            ? 'Pergunta / Frente do flashcard... (digite / para blocos ou Ctrl+V para imagem)'
            : 'Resposta / Verso do flashcard... (digite / para blocos ou Ctrl+V para imagem)'
        }
        className={`w-full rounded-md bg-[#111318] border border-[#6E94BD]/55 px-2.5 py-1.5 focus:outline-none resize-none leading-relaxed ${
          side === 'front'
            ? 'text-[13.5px] font-medium text-[#F1F5F9]'
            : 'text-[13px] text-[#DCE2EC]'
        }`}
      />

      {slashState.open && (
        <InlineSlashPopup
          query={slashState.query}
          onPick={(kind) => void handleSlashPick(kind)}
          onClose={() => setSlashState({ open: false, query: '' })}
        />
      )}

      {/* Barra compacta de formatação inline (igual à autonomia do Editor de Blocos) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#7D8696]">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Negrito (**texto**)"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapTextareaSelection(textareaRef.current, draftText, '**', setDraftText);
            }}
            className="w-6 h-6 rounded hover:bg-white/[0.08] text-[#AEB6C4] hover:text-white flex items-center justify-center"
          >
            <Bold size={11} />
          </button>
          <button
            type="button"
            title="Itálico (*texto*)"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapTextareaSelection(textareaRef.current, draftText, '*', setDraftText);
            }}
            className="w-6 h-6 rounded hover:bg-white/[0.08] text-[#AEB6C4] hover:text-white flex items-center justify-center"
          >
            <Italic size={11} />
          </button>
          <button
            type="button"
            title="Código (`texto`)"
            onMouseDown={(e) => {
              e.preventDefault();
              wrapTextareaSelection(textareaRef.current, draftText, '`', setDraftText);
            }}
            className="w-6 h-6 rounded hover:bg-white/[0.08] text-[#AEB6C4] hover:text-white flex items-center justify-center"
          >
            <Code2 size={11} />
          </button>
          <button
            type="button"
            title="Adicionar imagem"
            onMouseDown={(e) => {
              e.preventDefault();
              uploadTargetSideRef.current = side;
              fileInputRef.current?.click();
            }}
            className="h-6 px-1.5 rounded hover:bg-white/[0.08] text-[#AEB6C4] hover:text-white inline-flex items-center gap-1"
          >
            <ImagePlus size={11} />
            <span className="hidden sm:inline">Imagem</span>
          </button>
        </div>

        <span className="hidden sm:inline">
          {side === 'front'
            ? 'Enter → Verso · / bloco · Ctrl+V print · Esc'
            : 'Ctrl+Enter → Novo card · / bloco · Esc'}
        </span>
      </div>
    </div>
  );

  const renderImageStrip = (side: 'front' | 'back', imgs: ReturnType<typeof extractRichContentImages>) => {
    if (imgs.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {imgs.map((img, i) => (
          <div
            key={`${side}-img-${i}`}
            className="group/thumb relative rounded-md overflow-hidden border border-white/[0.1] bg-black/30"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.url}
              alt={img.alt || 'Imagem'}
              referrerPolicy="no-referrer"
              className="h-10 w-auto max-w-[120px] object-cover block"
            />
            <button
              type="button"
              onClick={() => void removeImageFromSide(side, img.url)}
              title="Remover imagem"
              aria-label="Remover imagem"
              className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white/85 hover:bg-rose-600 flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity"
            >
              <X size={9} />
            </button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      draggable={editMode && editingSide === null && !menuOpen}
      onDragStart={(e) => {
        if (!editMode || editingSide !== null) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', card.id);
        onDragStart();
      }}
      onDragOver={(e) => {
        if (!editMode) return;
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        const pos: FlashcardDropPos = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
        onDragOver(pos);
      }}
      onDrop={(e) => {
        if (!editMode) return;
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        const pos: FlashcardDropPos = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
        onDrop(pos);
      }}
      onDragEnd={onDragEnd}
      className={`group/card relative rounded-md transition-colors hover:bg-white/[0.04] ${
        editMode ? 'px-2 py-1.5' : 'px-1.5 py-1'
      } ${isDragging ? 'opacity-40' : ''} ${
        dropPos === 'before' ? 'border-t-2 border-t-[#6E94BD]' : ''
      } ${dropPos === 'after' ? 'border-b-2 border-b-[#6E94BD]' : ''}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleUploadFile(f, uploadTargetSideRef.current);
        }}
      />

      <div className="flex items-start gap-1">
        {/* Margem Notion: + e ⋮⋮ (somente no modo Editar) */}
        {editMode && (
          <div className="flex items-center gap-0.5 pt-0.5 shrink-0 opacity-60 sm:opacity-0 sm:group-hover/card:opacity-100 focus-within:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={onInsertCardAfter}
            title="Adicionar novo flashcard abaixo"
            aria-label="Adicionar novo flashcard abaixo"
            className="w-6 h-6 rounded hover:bg-white/[0.09] text-[#8D96A5] hover:text-white flex items-center justify-center transition-colors"
          >
            <Plus size={13} />
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => {
                setMenuOpen((v) => !v);
                setMenuView('main');
                setMoveSearch('');
              }}
              title="Arrastar para reordenar ou clicar para ações"
              aria-label="Menu do flashcard"
              className="w-6 h-6 rounded hover:bg-white/[0.09] text-[#8D96A5] hover:text-white flex items-center justify-center cursor-grab active:cursor-grabbing transition-colors"
            >
              <GripVertical size={13} />
            </button>

            {menuOpen && (
              <div className="absolute left-0 top-full mt-1 z-50 w-64 rounded-lg border border-white/[0.12] bg-[#22252D] shadow-2xl p-1.5 text-xs text-[#E8E8E6]">
                {menuView === 'main' ? (
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onToggleBack();
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
                    >
                      <ChevronRight
                        size={13}
                        className={`text-[#8D96A5] transition-transform ${
                          isBackOpen ? 'rotate-90' : ''
                        }`}
                      />
                      <span>{isBackOpen ? 'Ocultar verso' : 'Abrir verso'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        uploadTargetSideRef.current = 'front';
                        fileInputRef.current?.click();
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
                    >
                      <ImagePlus size={13} className="text-[#8D96A5]" />
                      <span>Adicionar imagem na Frente</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        uploadTargetSideRef.current = 'back';
                        fileInputRef.current?.click();
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
                    >
                      <ImagePlus size={13} className="text-[#8D96A5]" />
                      <span>Adicionar imagem no Verso</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMenuView('move')}
                      className="w-full flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
                    >
                      <span className="flex items-center gap-2">
                        <FolderInput size={13} className="text-[#8D96A5]" />
                        <span>Mover para baralho...</span>
                      </span>
                      <ChevronRight size={13} className="text-[#6F7887]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onDuplicate();
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
                    >
                      <Copy size={13} className="text-[#8D96A5]" />
                      <span>Duplicar flashcard</span>
                    </button>

                    <div className="my-1 border-t border-white/[0.08]" />

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenAdvancedEditor();
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
                    >
                      <SlidersHorizontal size={13} className="text-[#8D96A5]" />
                      <span>Editor avançado / JSON</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onPreview3D();
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
                    >
                      <Eye size={13} className="text-[#8D96A5]" />
                      <span>Pré-visualizar em 3D</span>
                    </button>

                    <div className="my-1 border-t border-white/[0.08]" />

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmDelete(true);
                      }}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-rose-300 hover:bg-rose-500/15 text-left"
                    >
                      <Trash2 size={13} />
                      <span>Excluir flashcard</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setMenuView('main')}
                      className="w-full px-2 py-1 text-[11px] text-[#8D96A5] hover:text-white text-left"
                    >
                      ← Mover para baralho
                    </button>
                    <input
                      type="text"
                      autoFocus
                      value={moveSearch}
                      onChange={(e) => setMoveSearch(e.target.value)}
                      placeholder="Buscar baralho..."
                      className="w-full rounded-md bg-[#14161B] border border-white/[0.1] px-2 py-1.5 text-xs text-white placeholder:text-[#6B7485] focus:outline-none focus:border-[#6E94BD]/70"
                    />
                    <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-0.5">
                      {filteredMoveDecks.length === 0 ? (
                        <p className="px-2 py-2 text-[11px] text-[#8D96A5]">
                          Nenhum outro baralho encontrado.
                        </p>
                      ) : (
                        filteredMoveDecks.map((target) => (
                          <button
                            key={target.deck.id}
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              setMenuView('main');
                              onMoveToDeck(target.deck.id);
                            }}
                            className="w-full rounded-md px-2 py-1.5 text-left hover:bg-white/10 transition-colors"
                          >
                            <div className="text-xs text-[#EAECEF] truncate">
                              {target.deck.name}
                            </div>
                            <div className="text-[10px] text-[#7D8696] truncate">
                              {target.fullPath}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        )}

        {/* Toggle do verso (▸) */}
        <button
          type="button"
          onClick={onToggleBack}
          aria-expanded={isBackOpen}
          title={isBackOpen ? 'Ocultar verso' : 'Abrir verso'}
          aria-label={isBackOpen ? 'Ocultar verso' : 'Abrir verso'}
          className="mt-[2px] w-4 h-4 rounded hover:bg-white/[0.08] text-[#8D96A5] hover:text-white flex items-center justify-center shrink-0 transition-colors"
        >
          <ChevronRight
            size={13}
            className={`transition-transform duration-150 ${isBackOpen ? 'rotate-90 text-[#CBD5E1]' : ''}`}
          />
        </button>

        {/* Símbolo compacto de flashcard à frente do cartão */}
        <button
          type="button"
          onClick={onToggleBack}
          title={`Flashcard · ${stateMeta.label}`}
          aria-label="Abrir ou fechar verso do flashcard"
          className={`mt-[2px] mr-0.5 w-4 h-4 flex items-center justify-center shrink-0 ${stateMeta.colorCls} opacity-85 hover:opacity-100 transition-opacity`}
        >
          <svg
            viewBox="0 0 16 16"
            className="w-3.5 h-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="4.5" y="1.75" width="9.5" height="9" rx="1.6" opacity="0.45" />
            <rect
              x="2"
              y="4.25"
              width="9.5"
              height="9"
              rx="1.6"
              fill="currentColor"
              fillOpacity="0.14"
            />
            <line x1="4.25" y1="7.5" x2="9.25" y2="7.5" />
            <line x1="4.25" y1="10" x2="7.5" y2="10" opacity="0.7" />
          </svg>
        </button>

        {/* Corpo principal: Frente compacta em linha + metadados discretos à direita */}
        <div className="min-w-0 flex-1 space-y-1">
          {/* Frente + metadados na mesma linha */}
          {editMode && editingSide === 'front' ? (
            renderInlineEditor('front')
          ) : (
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div
                role="button"
                tabIndex={0}
                onClick={() => (editMode ? startEditing('front') : onToggleBack())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (editMode) startEditing('front');
                    else onToggleBack();
                  }
                }}
                title={
                  editMode
                    ? 'Clique para editar a Frente inline'
                    : isBackOpen
                    ? 'Clique para ocultar o verso'
                    : 'Clique para ver o verso'
                }
                className={`min-w-0 flex-1 rounded px-1 -mx-1 py-[1px] transition-colors text-[13px] font-medium text-[#E8E8E6] leading-snug ${
                  editMode ? 'cursor-text hover:bg-white/[0.04]' : 'cursor-pointer'
                }`}
              >
                <FlashcardRichRenderer
                  text={card.front}
                  content={card.front_content}
                  compact
                />
              </div>

              {/* Metadados compactos alinhados à direita (zero segunda linha) */}
              <div className="flex items-center gap-1.5 text-[10.5px] text-[#7c7b77] tabular-nums whitespace-nowrap shrink-0 pt-[2px]">
                {summary.estado_grave && (
                  <span
                    className="inline-flex items-center gap-0.5 text-[#CF969B] font-medium"
                    title="Estado grave"
                  >
                    <AlertTriangle size={10} aria-hidden="true" />
                    <span className="hidden sm:inline">Grave</span>
                  </span>
                )}
                {isFromSubdeck && (
                  <span className="hidden md:inline truncate max-w-[140px]" title={deckPath}>
                    {deckName}
                  </span>
                )}
                {totalImages > 0 && (
                  <span className="hidden sm:inline">
                    {totalImages} img
                  </span>
                )}
                {summary.estado_memoria !== 'SEM_AVALIACAO' && (
                  <span className={`font-medium ${stateMeta.colorCls}`}>
                    {stateMeta.label}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Prompt inline para adicionar imagem (disparado pelo comando /imagem) */}
          {imageUrlPromptSide && (
            <div className="rounded-lg border border-white/[0.1] bg-[#14161B] p-2.5 flex flex-wrap items-center gap-2">
              <input
                type="text"
                autoFocus
                value={imageUrlDraft}
                onChange={(e) => setImageUrlDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && imageUrlDraft.trim()) {
                    e.preventDefault();
                    const s = imageUrlPromptSide;
                    setImageUrlPromptSide(null);
                    void attachImageToSide(s, imageUrlDraft.trim());
                  } else if (e.key === 'Escape') {
                    setImageUrlPromptSide(null);
                  }
                }}
                placeholder={`URL da imagem para ${
                  imageUrlPromptSide === 'front' ? 'a Frente' : 'o Verso'
                } (https://...)`}
                className="flex-1 min-w-[180px] rounded bg-[#101216] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white placeholder:text-[#6B7485] focus:outline-none focus:border-[#6E94BD]/70"
              />
              <button
                type="button"
                onClick={() => {
                  uploadTargetSideRef.current = imageUrlPromptSide;
                  setImageUrlPromptSide(null);
                  fileInputRef.current?.click();
                }}
                className="h-7 px-2.5 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[11px] text-[#E8E8E6] inline-flex items-center gap-1"
              >
                <Upload size={11} />
                Enviar
              </button>
              <button
                type="button"
                disabled={!imageUrlDraft.trim()}
                onClick={() => {
                  const s = imageUrlPromptSide;
                  setImageUrlPromptSide(null);
                  void attachImageToSide(s, imageUrlDraft.trim());
                }}
                className="h-7 px-2.5 rounded bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-40 text-[11px] text-white"
              >
                Inserir
              </button>
              <button
                type="button"
                onClick={() => setImageUrlPromptSide(null)}
                aria-label="Cancelar imagem"
                className="w-7 h-7 rounded hover:bg-white/[0.08] text-[#8D96A5] flex items-center justify-center"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* Verso (toggle aberto) */}
          {isBackOpen && (
            <div className="mt-1 pl-2.5 border-l border-white/[0.1] space-y-1">
              {editMode && (
                <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#7D8696]">
                  <span>Verso</span>
                  {editingSide === null && (
                    <div className="flex items-center gap-2 opacity-80">
                      <button
                        type="button"
                        onClick={() => startEditing('back')}
                        className="hover:text-[#EAECEF] transition-colors"
                      >
                        Editar inline
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          uploadTargetSideRef.current = 'back';
                          fileInputRef.current?.click();
                        }}
                        className="hover:text-[#EAECEF] transition-colors"
                      >
                        + Imagem
                      </button>
                    </div>
                  )}
                </div>
              )}

              {editMode && editingSide === 'back' ? (
                renderInlineEditor('back')
              ) : (
                <div
                  role={editMode ? 'button' : undefined}
                  tabIndex={editMode ? 0 : undefined}
                  onClick={() => {
                    if (editMode) startEditing('back');
                  }}
                  onKeyDown={(e) => {
                    if (editMode && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      startEditing('back');
                    }
                  }}
                  title={editMode ? 'Clique para editar o Verso inline' : undefined}
                  className={`rounded px-1 py-0.5 -mx-1 transition-colors text-[12.5px] text-[#C6CDD8] leading-relaxed ${
                    editMode ? 'hover:bg-white/[0.04] cursor-text' : ''
                  }`}
                >
                  <FlashcardRichRenderer
                    text={card.back}
                    content={card.back_content}
                    compact
                  />
                </div>
              )}

              {editMode && renderImageStrip('front', frontImages)}
              {editMode && renderImageStrip('back', backImages)}
            </div>
          )}

          {/* Confirmação inline de exclusão */}
          {confirmDelete && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#2A1E20] border border-[#946066]/45 px-3 py-2 text-xs">
              <span className="text-[#D8B4B8]">
                Excluir este flashcard permanentemente?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-7 px-2.5 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-[#D8DEE8] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={async () => {
                    setDeleting(true);
                    try {
                      await onDelete();
                      setConfirmDelete(false);
                    } finally {
                      setDeleting(false);
                    }
                  }}
                  className="h-7 px-2.5 rounded-md bg-[#8F535A] hover:bg-[#A16068] disabled:opacity-50 text-white font-medium transition-colors"
                >
                  {deleting ? 'Excluindo...' : 'Excluir'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
