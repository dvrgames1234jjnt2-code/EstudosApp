'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  GripVertical,
  Image as ImageIcon,
  Maximize2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  getBlockTextColorClass,
  getNumberedIndex,
  isSafeBlockImageUrl,
  MAX_IMAGE_DATA_URL_LENGTH,
  type BlockEditorBlock,
  type BlockEditorBlockType,
  type BlockEditorPage,
} from '@/types/blocosEditor';
import BlockSlashMenu from './BlockSlashMenu';
import BlockHandleMenu from './BlockHandleMenu';
import InlineFormattedText, { hasInlineMarkdown } from './InlineFormattedText';
import {
  parseNotionDataTransfer,
  type ParsedBlockNode,
} from '@/lib/notionClipboardParser';

export type DropPosition = 'before' | 'after' | 'inside';

interface NotionBlockItemProps {
  block: BlockEditorBlock;
  siblings: BlockEditorBlock[];
  allBlocks: BlockEditorBlock[];
  pages: BlockEditorPage[];
  childrenMap: Map<string | null, BlockEditorBlock[]>;
  depth: number;
  focusedBlockId: string | null;
  searchQuery: string;
  draggedBlockId: string | null;
  dropTarget: { blockId: string; position: DropPosition } | null;
  onFocusHandled: () => void;
  onUpdateBlock: (blockId: string, patch: Partial<BlockEditorBlock>) => void;
  onToggleOpen: (blockId: string) => void;
  onCreateBlock: (options: {
    parentId: string | null;
    afterBlockId?: string | null;
    atStart?: boolean;
    type?: BlockEditorBlockType;
    content?: string;
    imageUrl?: string | null;
    openParent?: boolean;
  }) => void;
  onDeleteBlock: (blockId: string) => void;
  onIndentBlock: (blockId: string) => void;
  onOutdentBlock: (blockId: string) => void;
  onDuplicateBlock: (blockId: string) => void;
  onMoveBlockTo: (blockId: string, targetPageId: string, targetParentId: string | null) => void;
  onMoveFocusRelative: (blockId: string, direction: 'up' | 'down') => void;
  onAppendEmoji: (blockId: string, emoji: string) => void;
  onDragStartBlock: (blockId: string) => void;
  onDragOverBlock: (blockId: string, position: DropPosition) => void;
  onDropOnBlock: (blockId: string, position: DropPosition) => void;
  onDragEndBlock: () => void;
  onPreviewImage: (url: string, caption?: string | null) => void;
  onNotify: (msg: string) => void;
  onRequestFileUploadForBlock: (parentId: string | null, afterBlockId: string | null, replaceBlockId?: string) => void;
  onInsertParsedNodes: (
    nodes: ParsedBlockNode[],
    options: {
      parentId: string | null;
      afterBlockId?: string | null;
      replaceEmptyBlockId?: string;
      openParent?: boolean;
      imageCount: number;
      hasExpiringNotionImage: boolean;
    }
  ) => void;
}

function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Formato não suportado. Use PNG, JPG, WebP ou GIF.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result || result.length > MAX_IMAGE_DATA_URL_LENGTH) {
        reject(new Error('Imagem muito grande (máx. ~2 MB).'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
}

export default function NotionBlockItem({
  block,
  siblings,
  allBlocks,
  pages,
  childrenMap,
  depth,
  focusedBlockId,
  searchQuery,
  draggedBlockId,
  dropTarget,
  onFocusHandled,
  onUpdateBlock,
  onToggleOpen,
  onCreateBlock,
  onDeleteBlock,
  onIndentBlock,
  onOutdentBlock,
  onDuplicateBlock,
  onMoveBlockTo,
  onMoveFocusRelative,
  onAppendEmoji,
  onDragStartBlock,
  onDragOverBlock,
  onDropOnBlock,
  onDragEndBlock,
  onPreviewImage,
  onNotify,
  onRequestFileUploadForBlock,
  onInsertParsedNodes,
}: NotionBlockItemProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const autoOpenTimerRef = useRef<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isEditingText, setIsEditingText] = useState(false);
  const [slashState, setSlashState] = useState<{ open: boolean; query: string }>({
    open: false,
    query: '',
  });
  const [urlDraft, setUrlDraft] = useState('');
  const [editingUrl, setEditingUrl] = useState(false);
  const [isFileHover, setIsFileHover] = useState(false);
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);

  const children = childrenMap.get(block.id) ?? [];
  const hasChildren = children.length > 0;
  const isToggle = block.type === 'toggle';
  const siblingIdx = siblings.findIndex((s) => s.id === block.id);
  const canIndent = siblingIdx > 0;
  const canOutdent = Boolean(block.parentId);
  const isDraggingThis = draggedBlockId === block.id;
  const isDropBefore = dropTarget?.blockId === block.id && dropTarget.position === 'before';
  const isDropAfter = dropTarget?.blockId === block.id && dropTarget.position === 'after';
  const isDropInside = dropTarget?.blockId === block.id && dropTarget.position === 'inside';

  const qLower = searchQuery.trim().toLowerCase();
  const isMatch = Boolean(qLower && block.content.toLowerCase().includes(qLower));

  // Auto-resize textarea height whenever content or type changes
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.max(24, el.scrollHeight)}px`;
  }, [block.content, block.type]);

  // Focus block when requested
  useEffect(() => {
    if (focusedBlockId !== block.id) return;
    const focusTimer = window.setTimeout(() => {
      setIsEditingText(true);
      window.requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
      });
    }, 0);
    onFocusHandled();
    return () => window.clearTimeout(focusTimer);
  }, [block.id, focusedBlockId, onFocusHandled]);

  // Clear auto-open timer on unmount
  useEffect(() => {
    return () => {
      if (autoOpenTimerRef.current !== null) {
        window.clearTimeout(autoOpenTimerRef.current);
      }
    };
  }, []);

  const handleChangeText = (value: string) => {
    onUpdateBlock(block.id, { content: value });
    if (value.startsWith('/')) {
      setSlashState({ open: true, query: value.slice(1) });
    } else if (slashState.open) {
      const match = value.match(/(?:^|\s)\/([^\s]*)$/);
      if (match) {
        setSlashState({ open: true, query: match[1] });
      } else {
        setSlashState({ open: false, query: '' });
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashState.open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) {
        return; // BlockSlashMenu intercepts these in capture phase
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        onOutdentBlock(block.id);
      } else {
        onIndentBlock(block.id);
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isToggle && block.isOpen) {
        // Exatamente como no Notion: Enter em toggle aberto cria o primeiro filho dentro dele
        onCreateBlock({
          parentId: block.id,
          atStart: true,
          type: 'toggle',
          openParent: true,
        });
      } else {
        onCreateBlock({
          parentId: block.parentId ?? null,
          afterBlockId: block.id,
          type:
            block.type === 'bullet' || block.type === 'numbered' || block.type === 'toggle'
              ? block.type
              : 'paragraph',
        });
      }
      return;
    }

    if (e.key === 'Backspace' && block.content === '' && !hasChildren) {
      e.preventDefault();
      onDeleteBlock(block.id);
      return;
    }

    if (e.key === 'ArrowUp') {
      const el = e.currentTarget;
      if (el.selectionStart === 0 && el.selectionEnd === 0) {
        e.preventDefault();
        onMoveFocusRelative(block.id, 'up');
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      const el = e.currentTarget;
      if (el.selectionStart === el.value.length && el.selectionEnd === el.value.length) {
        e.preventDefault();
        onMoveFocusRelative(block.id, 'down');
      }
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLElement>) => {
    const dt = e.clipboardData;
    if (!dt) return;

    // 1. Imagens copiadas diretamente (print ou múltiplas imagens)
    const imageFiles = Array.from(dt.items ?? [])
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));

    if (imageFiles.length > 0) {
      e.preventDefault();
      try {
        const dataUrls = await Promise.all(imageFiles.map(readImageFileAsDataUrl));
        const imgNodes: ParsedBlockNode[] = dataUrls.map((url) => ({
          type: 'image',
          content: '',
          imageUrl: url,
          children: [],
        }));
        const shouldReplace = block.type === 'paragraph' && block.content.trim() === '';
        onInsertParsedNodes(imgNodes, {
          parentId: isToggle ? block.id : block.parentId ?? null,
          afterBlockId: isToggle ? null : block.id,
          replaceEmptyBlockId: shouldReplace && !isToggle ? block.id : undefined,
          openParent: isToggle,
          imageCount: dataUrls.length,
          hasExpiringNotionImage: false,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Erro ao colar imagem.');
      }
      return;
    }

    // 2. Blocos ricos do Notion (JSON nativo, HTML ou Markdown multi-linha)
    const parsed = parseNotionDataTransfer(dt);

    if (parsed.nodes.length > 0) {
      e.preventDefault();
      const shouldReplace = block.type === 'paragraph' && block.content.trim() === '';
      onInsertParsedNodes(parsed.nodes, {
        parentId: isToggle && block.isOpen ? block.id : block.parentId ?? null,
        afterBlockId: isToggle && block.isOpen ? null : block.id,
        replaceEmptyBlockId: shouldReplace ? block.id : undefined,
        openParent: isToggle && block.isOpen,
        imageCount: parsed.imageCount,
        hasExpiringNotionImage: parsed.hasExpiringNotionImage,
      });
    }
  };

  const handleSlashSelectType = (type: BlockEditorBlockType) => {
    setSlashState({ open: false, query: '' });
    const cleaned = block.content.startsWith('/')
      ? ''
      : block.content.replace(/(?:^|\s)\/[^\s]*$/, '').trimEnd();
    if (type === 'image') {
      onUpdateBlock(block.id, { type: 'image', content: cleaned, imageUrl: block.imageUrl ?? null });
      return;
    }
    if (type === 'divider') {
      onUpdateBlock(block.id, { type: 'divider', content: '' });
      onCreateBlock({
        parentId: block.parentId ?? null,
        afterBlockId: block.id,
        type: 'paragraph',
      });
      return;
    }
    onUpdateBlock(block.id, {
      type,
      content: cleaned,
      ...(type === 'toggle' ? { isOpen: true } : {}),
    });
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleSlashSelectEmoji = (emoji: string) => {
    setSlashState({ open: false, query: '' });
    const cleaned = block.content.startsWith('/')
      ? ''
      : block.content.replace(/(?:^|\s)\/[^\s]*$/, '').trimEnd();
    const nextContent = cleaned ? `${cleaned} ${emoji}` : emoji;
    onUpdateBlock(block.id, { content: nextContent });
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsFileHover(true);
      return;
    }
    if (!draggedBlockId || draggedBlockId === block.id) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = e.currentTarget.getBoundingClientRect();
    const yRatio = (e.clientY - rect.top) / Math.max(1, rect.height);
    let pos: DropPosition = 'after';
    if (isToggle && yRatio > 0.25 && yRatio < 0.78) {
      pos = 'inside';
    } else if (yRatio < 0.5) {
      pos = 'before';
    }

    onDragOverBlock(block.id, pos);

    // Auto-expandir toggle fechado ao segurar um bloco sobre ele
    if (pos === 'inside' && isToggle && !block.isOpen) {
      if (autoOpenTimerRef.current === null) {
        autoOpenTimerRef.current = window.setTimeout(() => {
          onToggleOpen(block.id);
          autoOpenTimerRef.current = null;
        }, 550);
      }
    } else if (autoOpenTimerRef.current !== null) {
      window.clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }
  };

  const handleDragLeave = () => {
    setIsFileHover(false);
    if (autoOpenTimerRef.current !== null) {
      window.clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setIsFileHover(false);
    if (autoOpenTimerRef.current !== null) {
      window.clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }

    // Arrastar arquivo de imagem direto do computador para o bloco
    const files = Array.from(e.dataTransfer.files ?? []);
    const imgFile = files.find((f) => f.type.startsWith('image/'));
    if (imgFile) {
      e.preventDefault();
      try {
        const dataUrl = await readImageFileAsDataUrl(imgFile);
        if (isToggle) {
          onCreateBlock({
            parentId: block.id,
            type: 'image',
            imageUrl: dataUrl,
            openParent: true,
          });
        } else {
          onCreateBlock({
            parentId: block.parentId ?? null,
            afterBlockId: block.id,
            type: 'image',
            imageUrl: dataUrl,
          });
        }
        onNotify('Imagem adicionada com sucesso.');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Erro ao ler imagem.');
      }
      return;
    }

    if (!draggedBlockId || draggedBlockId === block.id) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const yRatio = (e.clientY - rect.top) / Math.max(1, rect.height);
    let pos: DropPosition = 'after';
    if (isToggle && yRatio > 0.25 && yRatio < 0.78) {
      pos = 'inside';
    } else if (yRatio < 0.5) {
      pos = 'before';
    }
    onDropOnBlock(block.id, pos);
  };

  const handleApplyImageUrl = () => {
    const trimmed = urlDraft.trim();
    if (!isSafeBlockImageUrl(trimmed)) {
      onNotify('URL de imagem inválida. Use https:// ou envie um arquivo PNG/JPG/WebP/GIF.');
      return;
    }
    onUpdateBlock(block.id, { imageUrl: trimmed });
    setEditingUrl(false);
    setUrlDraft('');
  };

  const textColorClass = getBlockTextColorClass(block.color);

  const typographyClass =
    block.type === 'heading_1'
      ? 'text-[26px] font-bold leading-snug tracking-tight'
      : block.type === 'heading_2'
      ? 'text-[20px] font-semibold leading-snug tracking-tight'
      : block.type === 'heading_3'
      ? 'text-[16px] font-semibold leading-snug'
      : block.type === 'toggle'
      ? depth === 0
        ? 'text-[15px] font-semibold leading-[1.45]'
        : 'text-[14.5px] font-medium leading-[1.45]'
      : block.type === 'code'
      ? 'font-mono text-[13px] leading-relaxed'
      : 'text-[14.5px] leading-[1.55]';

  const placeholderText =
    block.type === 'toggle'
      ? 'Nome do bloco / questão (ex: 29 🟢 ou Caso 1 → Comparação)'
      : block.type === 'heading_1'
      ? 'Título 1'
      : block.type === 'heading_2'
      ? 'Título 2'
      : block.type === 'heading_3'
      ? 'Título 3'
      : block.type === 'callout'
      ? 'Destaque ou macete...'
      : block.type === 'code'
      ? 'Fórmula ou código...'
      : 'Digite "/" para comandos ou Ctrl+V para colar imagem';

  const validImageUrl = isSafeBlockImageUrl(block.imageUrl) ? block.imageUrl : null;
  const imgWidth = Math.max(25, Math.min(100, block.imageWidthPct ?? 100));

  return (
    <div className={`relative select-none ${isDraggingThis ? 'opacity-40' : ''}`}>
      {/* Linha principal do bloco */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`group/row relative flex items-start rounded-md py-[2px] pr-2 transition-colors ${
          isDropInside || isFileHover
            ? 'bg-sky-500/15 ring-1 ring-sky-400/50'
            : isMatch
            ? 'bg-amber-400/15'
            : 'hover:bg-white/[0.025]'
        }`}
      >
        {/* Indicadores de drop (antes/depois) */}
        {isDropBefore && (
          <div className="pointer-events-none absolute left-10 right-2 top-0 h-[2px] rounded-full bg-sky-400 z-20" />
        )}
        {isDropAfter && (
          <div className="pointer-events-none absolute left-10 right-2 bottom-0 h-[2px] rounded-full bg-sky-400 z-20" />
        )}

        {/* Gutter esquerdo exatamente como no Notion: + e ⋮⋮ */}
        <div
          className={`flex items-center gap-0.5 pr-1 pt-[3px] shrink-0 transition-opacity ${
            menuOpen ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100'
          }`}
        >
          <button
            type="button"
            title={isToggle ? 'Adicionar bloco dentro' : 'Adicionar bloco abaixo'}
            onClick={() => {
              if (isToggle) {
                onCreateBlock({
                  parentId: block.id,
                  type: 'toggle',
                  openParent: true,
                });
              } else {
                onCreateBlock({
                  parentId: block.parentId ?? null,
                  afterBlockId: block.id,
                  type: 'toggle',
                });
              }
            }}
            className="w-5 h-5 rounded flex items-center justify-center text-[#7c7b77] hover:text-[#e8e8e6] hover:bg-white/10 transition"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              draggable
              title="Arraste para mover ou clique para abrir opções"
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', block.id);
                onDragStartBlock(block.id);
              }}
              onDragEnd={onDragEndBlock}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="w-5 h-5 rounded flex items-center justify-center text-[#7c7b77] hover:text-[#e8e8e6] hover:bg-white/10 cursor-grab active:cursor-grabbing transition"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </button>

            {menuOpen && (
              <BlockHandleMenu
                block={block}
                allBlocks={allBlocks}
                pages={pages}
                canIndent={canIndent}
                canOutdent={canOutdent}
                onAddChild={(type) =>
                  onCreateBlock({ parentId: block.id, type, openParent: true })
                }
                onTurnInto={(type) =>
                  onUpdateBlock(block.id, {
                    type,
                    ...(type === 'toggle' ? { isOpen: true } : {}),
                  })
                }
                onToggleEmoji={(emoji) => onAppendEmoji(block.id, emoji)}
                onChangeColor={(color) => onUpdateBlock(block.id, { color })}
                onMoveTo={(targetPageId, targetParentId) =>
                  onMoveBlockTo(block.id, targetPageId, targetParentId)
                }
                onIndent={() => onIndentBlock(block.id)}
                onOutdent={() => onOutdentBlock(block.id)}
                onDuplicate={() => onDuplicateBlock(block.id)}
                onDelete={() => onDeleteBlock(block.id)}
                onClose={() => setMenuOpen(false)}
              />
            )}
          </div>
        </div>

        {/* Marcador visual de tipo (triângulo do toggle, bolinha, número) */}
        {isToggle && (
          <button
            type="button"
            aria-label={block.isOpen ? 'Recolher bloco' : 'Expandir bloco'}
            onClick={() => onToggleOpen(block.id)}
            className="mt-[3px] mr-1 w-5 h-5 rounded flex items-center justify-center text-[#d4d4d1] hover:bg-white/10 shrink-0 transition"
          >
            <ChevronRight
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                block.isOpen ? 'rotate-90' : ''
              }`}
              fill="currentColor"
            />
          </button>
        )}

        {block.type === 'bullet' && (
          <span className="mt-[10px] mr-2.5 ml-1.5 w-1.5 h-1.5 rounded-full bg-[#d4d4d1] shrink-0" />
        )}

        {block.type === 'numbered' && (
          <span className="mt-[2px] mr-2 ml-0.5 text-[14px] text-[#d4d4d1] tabular-nums shrink-0 min-w-[18px] text-right">
            {getNumberedIndex(siblings, block.id)}.
          </span>
        )}

        {/* Conteúdo editável do bloco */}
        <div className="relative flex-1 min-w-0 select-text">
          {block.type === 'divider' ? (
            <div className="py-3">
              <hr className="border-white/15" />
            </div>
          ) : block.type === 'image' ? (
            <div className="py-1.5 space-y-2">
              {validImageUrl && !editingUrl && failedImageUrl !== validImageUrl ? (
                <div
                  className="group/img relative inline-block max-w-full rounded-md overflow-hidden border border-white/10 bg-white"
                  style={{ width: `${imgWidth}%` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={validImageUrl}
                    alt={block.imageCaption || 'Imagem da questão'}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImageUrl(validImageUrl)}
                    onClick={() => onPreviewImage(validImageUrl, block.imageCaption)}
                    className="block w-full h-auto cursor-zoom-in"
                  />
                  {/* Barra sutil de ações ao passar o mouse na imagem */}
                  <div className="absolute top-2 right-2 flex items-center gap-1 rounded-md bg-black/75 backdrop-blur-sm border border-white/15 px-1.5 py-1 opacity-0 group-hover/img:opacity-100 transition-opacity">
                    {([50, 75, 100] as const).map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => onUpdateBlock(block.id, { imageWidthPct: pct })}
                        className={`px-1.5 py-0.5 text-[10px] rounded ${
                          imgWidth === pct
                            ? 'bg-white/25 text-white font-semibold'
                            : 'text-white/75 hover:bg-white/15'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                    <span className="w-px h-3.5 bg-white/20 mx-0.5" />
                    <button
                      type="button"
                      title="Expandir imagem"
                      onClick={() => onPreviewImage(validImageUrl, block.imageCaption)}
                      className="p-1 text-white/80 hover:text-white rounded hover:bg-white/15"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Trocar imagem"
                      onClick={() =>
                        onRequestFileUploadForBlock(block.parentId ?? null, null, block.id)
                      }
                      className="p-1 text-white/80 hover:text-white rounded hover:bg-white/15"
                    >
                      <Upload className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Excluir imagem"
                      onClick={() => onDeleteBlock(block.id)}
                      className="p-1 text-rose-300 hover:text-rose-200 rounded hover:bg-rose-500/20"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-white/15 bg-[#202020] p-3.5 space-y-2.5 max-w-xl">
                  <div className="flex items-center gap-2 text-xs text-[#b5b4b0]">
                    <ImageIcon className="w-4 h-4 text-[#9b9a97]" />
                    <span>
                      {failedImageUrl === validImageUrl && validImageUrl
                        ? 'O link desta imagem do Notion expirou ou foi bloqueado. Envie o arquivo ou cole o print (Ctrl+V).'
                        : 'Adicione uma imagem (PNG, JPG, WebP, GIF até ~2 MB)'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onRequestFileUploadForBlock(block.parentId ?? null, null, block.id)
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Enviar arquivo
                    </button>
                    <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                      <input
                        type="url"
                        value={urlDraft}
                        onChange={(e) => setUrlDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyImageUrl();
                          }
                        }}
                        placeholder="Ou cole uma URL https://..."
                        className="flex-1 rounded-md bg-[#191919] border border-white/10 px-2.5 py-1.5 text-xs text-white placeholder:text-[#7c7b77] outline-none focus:border-sky-400/60"
                      />
                      <button
                        type="button"
                        onClick={handleApplyImageUrl}
                        className="rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 px-2.5 py-1.5 text-xs text-sky-200 font-medium"
                      >
                        Inserir
                      </button>
                    </div>
                  </div>
                  {validImageUrl && editingUrl && (
                    <button
                      type="button"
                      onClick={() => setEditingUrl(false)}
                      className="text-[11px] text-[#9b9a97] hover:text-white"
                    >
                      Cancelar troca
                    </button>
                  )}
                </div>
              )}

              {validImageUrl && (
                <input
                  type="text"
                  value={block.imageCaption ?? ''}
                  onChange={(e) =>
                    onUpdateBlock(block.id, { imageCaption: e.target.value || null })
                  }
                  placeholder="Adicionar legenda..."
                  className="block w-full max-w-xl bg-transparent text-xs text-[#9b9a97] placeholder:text-[#5d5d5a] outline-none"
                />
              )}
            </div>
          ) : block.type === 'callout' ? (
            <div className="my-1 flex items-start gap-2.5 rounded-lg bg-[#252525] border border-white/[0.08] px-3.5 py-2.5">
              <span className="text-base leading-6 shrink-0">{block.icon || '💡'}</span>
              <textarea
                ref={inputRef}
                rows={1}
                value={block.content}
                onChange={(e) => handleChangeText(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={placeholderText}
                className={`w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-[#5c5c58] ${typographyClass} ${textColorClass}`}
              />
            </div>
          ) : block.type === 'code' ? (
            <div className="my-1 rounded-lg bg-[#222222] border border-white/[0.08] px-3.5 py-2.5">
              <textarea
                ref={inputRef}
                rows={1}
                value={block.content}
                onChange={(e) => handleChangeText(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={placeholderText}
                className={`w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-[#5c5c58] ${typographyClass} ${textColorClass}`}
              />
            </div>
          ) : (
            !isEditingText && hasInlineMarkdown(block.content) ? (
              <div
                role="textbox"
                tabIndex={0}
                onClick={() => {
                  setIsEditingText(true);
                  window.requestAnimationFrame(() => inputRef.current?.focus());
                }}
                onFocus={() => {
                  setIsEditingText(true);
                  window.requestAnimationFrame(() => inputRef.current?.focus());
                }}
                onPaste={handlePaste}
                className={`w-full py-[1px] cursor-text whitespace-pre-wrap break-words ${typographyClass} ${textColorClass}`}
              >
                <InlineFormattedText text={block.content} />
              </div>
            ) : (
              <textarea
                ref={inputRef}
                rows={1}
                value={block.content}
                onChange={(e) => handleChangeText(e.target.value)}
                onFocus={() => setIsEditingText(true)}
                onBlur={() => setIsEditingText(false)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={placeholderText}
                className={`w-full resize-none overflow-hidden bg-transparent py-[1px] outline-none placeholder:text-[#4f4f4c] ${typographyClass} ${textColorClass}`}
              />
            )
          )}

          {/* Menu Slash (/) */}
          {slashState.open && (
            <BlockSlashMenu
              query={slashState.query}
              onSelectType={handleSlashSelectType}
              onSelectEmoji={handleSlashSelectEmoji}
              onClose={() => setSlashState({ open: false, query: '' })}
            />
          )}
        </div>
      </div>

      {/* Filhos recursivos dentro do toggle (identação fiel ao Notion) */}
      {isToggle && block.isOpen && (
        <div className="pl-6 ml-[44px] border-l border-transparent hover:border-white/[0.06] transition-colors">
          {children.length > 0 ? (
            children.map((child) => (
              <NotionBlockItem
                key={child.id}
                block={child}
                siblings={children}
                allBlocks={allBlocks}
                pages={pages}
                childrenMap={childrenMap}
                depth={depth + 1}
                focusedBlockId={focusedBlockId}
                searchQuery={searchQuery}
                draggedBlockId={draggedBlockId}
                dropTarget={dropTarget}
                onFocusHandled={onFocusHandled}
                onUpdateBlock={onUpdateBlock}
                onToggleOpen={onToggleOpen}
                onCreateBlock={onCreateBlock}
                onDeleteBlock={onDeleteBlock}
                onIndentBlock={onIndentBlock}
                onOutdentBlock={onOutdentBlock}
                onDuplicateBlock={onDuplicateBlock}
                onMoveBlockTo={onMoveBlockTo}
                onMoveFocusRelative={onMoveFocusRelative}
                onAppendEmoji={onAppendEmoji}
                onDragStartBlock={onDragStartBlock}
                onDragOverBlock={onDragOverBlock}
                onDropOnBlock={onDropOnBlock}
                onDragEndBlock={onDragEndBlock}
                onPreviewImage={onPreviewImage}
                onNotify={onNotify}
                onRequestFileUploadForBlock={onRequestFileUploadForBlock}
                onInsertParsedNodes={onInsertParsedNodes}
              />
            ))
          ) : (
            <div className="flex items-center gap-2 py-1 pl-2 text-xs text-[#6e6e6a]">
              <button
                type="button"
                onClick={() =>
                  onCreateBlock({ parentId: block.id, type: 'paragraph', openParent: true })
                }
                className="hover:text-[#d4d4d1] transition"
              >
                + Adicionar texto
              </button>
              <span className="text-[#4c4c49]">·</span>
              <button
                type="button"
                onClick={() => onRequestFileUploadForBlock(block.id, null)}
                className="hover:text-[#d4d4d1] transition"
              >
                + Imagem
              </button>
              <span className="text-[#4c4c49]">·</span>
              <button
                type="button"
                onClick={() =>
                  onCreateBlock({ parentId: block.id, type: 'toggle', openParent: true })
                }
                className="hover:text-[#d4d4d1] transition"
              >
                + Sub-toggle
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
