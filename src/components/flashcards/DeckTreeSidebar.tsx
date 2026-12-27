'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Play,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  DeckRecord,
  DeckTreeNode,
  SearchResultItem,
} from '@/types/flashcardTree';
import { isDeckDescendantOrSelf } from '@/lib/flashcardTreeEngine';
import HoldToDeleteButton from './HoldToDeleteButton';

interface DeckTreeSidebarProps {
  roots: DeckTreeNode[];
  allDecks: DeckRecord[];
  selectedDeckId: string | null;
  expandedIds: Set<string>;
  searchQuery: string;
  searchResults: SearchResultItem[];
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (q: string) => void;
  onSelectDeck: (deckId: string | null) => void;
  onSelectSearchResult: (item: SearchResultItem) => void;
  onToggleExpand: (deckId: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onInlineCreateDeck: (name: string, parentId: string | null) => Promise<void>;
  onInlineRenameDeck: (deckId: string, name: string) => Promise<void>;
  onDuplicateDeck: (deck: DeckRecord) => void;
  onMoveDeckModal: (deck: DeckRecord) => void;
  onDeleteDeckModal: (deck: DeckRecord) => void;
  onStudyBranch: (deckId: string) => void;
  onExportBranch: (deckId: string | null) => void;
  onOpenImportExport: () => void;
  onDropDeck: (movingDeckId: string, targetParentId: string | null) => void;
  onDropCardsToDeck: (cardIds: string[], targetDeckId: string) => void;
  onReorderSibling: (deck: DeckRecord, direction: 'up' | 'down') => void;
  draggingDeckId: string | null;
  setDraggingDeckId: (id: string | null) => void;
  draggingCardIds: string[];
  editMode?: boolean;
  onCollapseSidebar?: () => void;
  onCloseMobileDrawer?: () => void;
}

interface InlineDeckInputRowProps {
  depth: number;
  placeholder: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel: () => void;
}

function InlineDeckInputRow({
  depth,
  placeholder,
  onSubmit,
  onCancel,
}: InlineDeckInputRowProps) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, []);

  const commit = async () => {
    const trimmed = value.trim();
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
    <div
      style={{ paddingLeft: `${8 + depth * 12}px` }}
      className="flex items-center gap-1.5 pr-2 py-1.5 rounded-md bg-white/[0.1]"
    >
      <span className="w-4 h-4 shrink-0" aria-hidden="true" />
      <FolderPlus size={13} className="text-[#9cc2ea] shrink-0" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        onBlur={() => {
          if (!value.trim()) onCancel();
          else void commit();
        }}
        placeholder={placeholder}
        className="flex-1 min-w-0 bg-transparent text-[13px] text-[#f3f6fa] placeholder:text-[#a8b4c4] outline-none"
      />
    </div>
  );
}

interface TreeNodeProps {
  node: DeckTreeNode;
  depth: number;
  allDecks: DeckRecord[];
  siblingsCount: number;
  siblingIndex: number;
  selectedDeckId: string | null;
  expandedIds: Set<string>;
  renamingDeckId: string | null;
  creatingParentId: string | null | undefined;
  onStartRename: (deckId: string | null) => void;
  onStartCreateSubdeck: (parentId: string | null | undefined) => void;
  onSelectDeck: (deckId: string | null) => void;
  onToggleExpand: (deckId: string) => void;
  onInlineCreateDeck: (name: string, parentId: string | null) => Promise<void>;
  onInlineRenameDeck: (deckId: string, name: string) => Promise<void>;
  onDuplicateDeck: (deck: DeckRecord) => void;
  onMoveDeckModal: (deck: DeckRecord) => void;
  onDeleteDeckModal: (deck: DeckRecord) => void;
  onStudyBranch: (deckId: string) => void;
  onExportBranch: (deckId: string | null) => void;
  onDropDeck: (movingDeckId: string, targetParentId: string | null) => void;
  onDropCardsToDeck: (cardIds: string[], targetDeckId: string) => void;
  onReorderSibling: (deck: DeckRecord, direction: 'up' | 'down') => void;
  draggingDeckId: string | null;
  setDraggingDeckId: (id: string | null) => void;
  draggingCardIds: string[];
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  editMode?: boolean;
  onCloseMobileDrawer?: () => void;
}

const DeckTreeNodeItem = React.memo(function DeckTreeNodeItem({
  node,
  depth,
  allDecks,
  siblingsCount,
  siblingIndex,
  selectedDeckId,
  expandedIds,
  renamingDeckId,
  creatingParentId,
  onStartRename,
  onStartCreateSubdeck,
  onSelectDeck,
  onToggleExpand,
  onInlineCreateDeck,
  onInlineRenameDeck,
  onDuplicateDeck,
  onMoveDeckModal,
  onDeleteDeckModal,
  onStudyBranch,
  onExportBranch,
  onDropDeck,
  onDropCardsToDeck,
  onReorderSibling,
  draggingDeckId,
  setDraggingDeckId,
  draggingCardIds,
  openMenuId,
  setOpenMenuId,
  editMode = false,
  onCloseMobileDrawer,
}: TreeNodeProps) {
  const [dragState, setDragState] = useState<'none' | 'valid' | 'invalid'>('none');
  const [renameDraft, setRenameDraft] = useState(node.deck.name);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const isSelected = selectedDeckId === node.deck.id;
  const isExpanded = expandedIds.has(node.deck.id);
  const hasChildren = node.children.length > 0;
  const isMenuOpen = openMenuId === node.deck.id;
  const isRenaming = renamingDeckId === node.deck.id;
  const isCreatingChildHere = creatingParentId === node.deck.id;

  useEffect(() => {
    if (!isRenaming) return;
    const t = window.setTimeout(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }, 15);
    return () => window.clearTimeout(t);
  }, [isRenaming]);

  const canAcceptDrop = useMemo(() => {
    if (draggingCardIds.length > 0) return true;
    if (draggingDeckId) {
      return !isDeckDescendantOrSelf(allDecks, node.deck.id, draggingDeckId);
    }
    return true;
  }, [allDecks, draggingCardIds.length, draggingDeckId, node.deck.id]);

  const commitRename = async () => {
    const trimmed = renameDraft.trim();
    onStartRename(null);
    if (!trimmed || trimmed === node.deck.name) return;
    await onInlineRenameDeck(node.deck.id, trimmed);
  };

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isRenaming) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectDeck(node.deck.id);
      onCloseMobileDrawer?.();
    } else if (e.key === 'ArrowRight' && hasChildren && !isExpanded) {
      e.preventDefault();
      onToggleExpand(node.deck.id);
    } else if (e.key === 'ArrowLeft' && hasChildren && isExpanded) {
      e.preventDefault();
      onToggleExpand(node.deck.id);
    } else if (e.key === 'F2') {
      e.preventDefault();
      setRenameDraft(node.deck.name);
      onStartRename(node.deck.id);
    }
  };

  return (
    <div
      className="select-none"
      role="treeitem"
      aria-expanded={hasChildren ? isExpanded : undefined}
      aria-selected={isSelected}
    >
      <div
        role="button"
        tabIndex={0}
        draggable={editMode && !isRenaming}
        aria-current={isSelected ? 'true' : undefined}
        aria-label={`${node.deck.name}, ${node.stats.totalCardsCount} ${
          node.stats.totalCardsCount === 1 ? 'carta' : 'cartas'
        }`}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
        onKeyDown={handleRowKeyDown}
        onDragStart={(e) => {
          e.stopPropagation();
          setDraggingDeckId(node.deck.id);
          e.dataTransfer.setData('application/x-deck-id', node.deck.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggingDeckId(null);
          setDragState('none');
        }}
        onDragOver={(e) => {
          const types = e.dataTransfer.types;
          if (
            !types.includes('application/x-deck-id') &&
            !types.includes('application/x-card-ids')
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          if (!canAcceptDrop) {
            e.dataTransfer.dropEffect = 'none';
            setDragState('invalid');
          } else {
            e.dataTransfer.dropEffect = 'move';
            setDragState('valid');
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragState('none');
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragState('none');

          const rawCards = e.dataTransfer.getData('application/x-card-ids');
          if (rawCards) {
            try {
              const ids = JSON.parse(rawCards) as string[];
              if (Array.isArray(ids) && ids.length > 0) {
                onDropCardsToDeck(ids, node.deck.id);
              }
            } catch {
              // ignore malformed drag payload
            }
            return;
          }

          const movedDeckId = e.dataTransfer.getData('application/x-deck-id');
          if (movedDeckId && movedDeckId !== node.deck.id) {
            onDropDeck(movedDeckId, node.deck.id);
          }
        }}
        onClick={() => {
          if (isRenaming) return;
          onSelectDeck(node.deck.id);
          onCloseMobileDrawer?.();
        }}
        onDoubleClick={(e) => {
          if (!editMode) return;
          e.stopPropagation();
          setRenameDraft(node.deck.name);
          onStartRename(node.deck.id);
        }}
        className={`group relative flex items-center gap-1.5 pr-2 py-1.5 rounded-md cursor-pointer transition-colors outline-none focus-visible:ring-1 focus-visible:ring-[#8db4df]/80 ${
          dragState === 'valid'
            ? 'bg-sky-400/20 ring-1 ring-sky-300/70 text-white'
            : dragState === 'invalid'
            ? 'bg-rose-900/50 ring-1 ring-rose-300/60 text-rose-100'
            : isSelected
            ? 'bg-[#4a6a91]/55 text-white font-medium ring-1 ring-[#8db4df]/35'
            : 'text-[#d3dce8] hover:bg-white/[0.09] hover:text-white'
        }`}
      >
        {/* Botão de expandir (fiel ao Editor de Blocos) */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={isExpanded ? `Recolher ${node.deck.name}` : `Expandir ${node.deck.name}`}
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) onToggleExpand(node.deck.id);
          }}
          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 text-[#aeb9c8] hover:text-white hover:bg-white/15 transition-opacity ${
            hasChildren ? 'opacity-100' : 'opacity-0 group-hover:opacity-50'
          }`}
        >
          <ChevronRight
            className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
          />
        </button>

        {/* Ícone da pasta */}
        <span
          className={`shrink-0 transition-colors ${
            isSelected ? 'text-[#f5d89e]' : 'text-[#d8be90] group-hover:text-[#f5d89e]'
          }`}
        >
          {isExpanded && hasChildren ? (
            <FolderOpen size={14} strokeWidth={1.7} />
          ) : (
            <Folder size={14} strokeWidth={1.7} />
          )}
        </span>

        {/* Nome ou input inline de renomeação */}
        {isRenaming ? (
          <input
            ref={renameInputRef}
            type="text"
            value={renameDraft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                void commitRename();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onStartRename(null);
              }
            }}
            onBlur={() => void commitRename()}
            className="flex-1 min-w-0 bg-[#20252e] border border-[#8db4df]/55 rounded px-1.5 py-0.5 text-[13px] text-white outline-none"
          />
        ) : (
          <span
            className="text-[13px] whitespace-nowrap truncate flex-1 leading-snug"
            title={`${node.fullPath} (duplo clique para renomear)`}
          >
            {node.deck.name}
          </span>
        )}

        {/* Contagem discreta (oculta no hover somente no modo Editar) */}
        {!isRenaming && (
          <span
            className={`text-[11px] tabular-nums shrink-0 pl-1 ${
              isSelected ? 'text-[#d6e4f5]' : 'text-[#a8b4c4]'
            } ${editMode ? (isMenuOpen ? 'hidden' : 'group-hover:hidden') : ''}`}
          >
            {node.stats.totalCardsCount}
          </span>
        )}

        {/* Ações inline iguais ao Editor de Blocos (somente no modo Editar) */}
        {editMode && !isRenaming && (
          <div
            className={`items-center gap-0.5 shrink-0 ${
              isMenuOpen ? 'flex' : 'hidden group-hover:flex'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              title="Criar subdeck"
              aria-label={`Criar subdeck em ${node.deck.name}`}
              onClick={() => {
                if (!isExpanded && hasChildren) onToggleExpand(node.deck.id);
                onStartCreateSubdeck(node.deck.id);
              }}
              className="w-5 h-5 rounded flex items-center justify-center text-[#b7c2d0] hover:text-white hover:bg-white/15"
            >
              <Plus className="w-3 h-3" />
            </button>

            <button
              type="button"
              title="Renomear deck"
              aria-label={`Renomear ${node.deck.name}`}
              onClick={() => {
                setRenameDraft(node.deck.name);
                onStartRename(node.deck.id);
              }}
              className="w-5 h-5 rounded flex items-center justify-center text-[#b7c2d0] hover:text-white hover:bg-white/15"
            >
              <Pencil className="w-2.5 h-2.5" />
            </button>

            <HoldToDeleteButton
              ariaLabel={`Segure para excluir ${node.deck.name}`}
              title="Segure para excluir (pede confirmação)"
              onComplete={() => onDeleteDeckModal(node.deck)}
            />

            <div className="relative">
              <button
                type="button"
                aria-label={`Mais ações para ${node.deck.name}`}
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
                onClick={() => setOpenMenuId(isMenuOpen ? null : node.deck.id)}
                className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
                  isMenuOpen
                    ? 'bg-white/[0.18] text-white'
                    : 'text-[#b7c2d0] hover:text-white hover:bg-white/15'
                }`}
              >
                <MoreHorizontal size={12} />
              </button>

              {isMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-6 z-50 w-48 rounded-lg border border-white/[0.16] bg-[#323845] py-1 shadow-2xl text-xs text-[#e5eaf0]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={node.stats.totalCardsCount === 0}
                    onClick={() => {
                      setOpenMenuId(null);
                      onStudyBranch(node.deck.id);
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 text-[#f1f1ef] hover:bg-white/[0.08] disabled:opacity-35"
                  >
                    <Play size={12} className="text-[#8EB0D3] shrink-0" />
                    <span className="truncate">Estudar ({node.stats.totalCardsCount})</span>
                  </button>
                  <div className="my-1 border-t border-white/[0.07]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuId(null);
                      onDuplicateDeck(node.deck);
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-white/[0.08] hover:text-white"
                  >
                    <Copy size={12} className="text-[#9b9a97] shrink-0" />
                    <span>Duplicar</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuId(null);
                      onMoveDeckModal(node.deck);
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-white/[0.08] hover:text-white"
                  >
                    <FolderInput size={12} className="text-[#9b9a97] shrink-0" />
                    <span>Mover para...</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={siblingIndex === 0}
                    onClick={() => {
                      setOpenMenuId(null);
                      onReorderSibling(node.deck, 'up');
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-white/[0.08] hover:text-white disabled:opacity-35"
                  >
                    <ArrowUp size={12} className="text-[#9b9a97] shrink-0" />
                    <span>Mover acima</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={siblingIndex >= siblingsCount - 1}
                    onClick={() => {
                      setOpenMenuId(null);
                      onReorderSibling(node.deck, 'down');
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-white/[0.08] hover:text-white disabled:opacity-35"
                  >
                    <ArrowDown size={12} className="text-[#9b9a97] shrink-0" />
                    <span>Mover abaixo</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuId(null);
                      onExportBranch(node.deck.id);
                    }}
                    className="w-full px-2.5 py-1.5 text-left flex items-center gap-2 hover:bg-white/[0.08] hover:text-white"
                  >
                    <Download size={12} className="text-[#9b9a97] shrink-0" />
                    <span>Exportar JSON</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Criador inline de subdeck dentro deste deck */}
      {isCreatingChildHere && (
        <InlineDeckInputRow
          depth={depth + 1}
          placeholder="Nome do subdeck..."
          onSubmit={(name) => onInlineCreateDeck(name, node.deck.id)}
          onCancel={() => onStartCreateSubdeck(undefined)}
        />
      )}

      {/* Filhos recursivos */}
      {isExpanded && hasChildren && (
        <div role="group">
          {node.children.map((child, idx) => (
            <DeckTreeNodeItem
              key={child.deck.id}
              node={child}
              depth={depth + 1}
              allDecks={allDecks}
              siblingsCount={node.children.length}
              siblingIndex={idx}
              selectedDeckId={selectedDeckId}
              expandedIds={expandedIds}
              renamingDeckId={renamingDeckId}
              creatingParentId={creatingParentId}
              onStartRename={onStartRename}
              onStartCreateSubdeck={onStartCreateSubdeck}
              onSelectDeck={onSelectDeck}
              onToggleExpand={onToggleExpand}
              onInlineCreateDeck={onInlineCreateDeck}
              onInlineRenameDeck={onInlineRenameDeck}
              onDuplicateDeck={onDuplicateDeck}
              onMoveDeckModal={onMoveDeckModal}
              onDeleteDeckModal={onDeleteDeckModal}
              onStudyBranch={onStudyBranch}
              onExportBranch={onExportBranch}
              onDropDeck={onDropDeck}
              onDropCardsToDeck={onDropCardsToDeck}
              onReorderSibling={onReorderSibling}
              draggingDeckId={draggingDeckId}
              setDraggingDeckId={setDraggingDeckId}
              draggingCardIds={draggingCardIds}
              openMenuId={openMenuId}
              setOpenMenuId={setOpenMenuId}
              editMode={editMode}
              onCloseMobileDrawer={onCloseMobileDrawer}
            />
          ))}
        </div>
      )}
    </div>
  );
});

export default function DeckTreeSidebar({
  roots,
  allDecks,
  selectedDeckId,
  expandedIds,
  searchQuery,
  searchResults,
  searchInputRef,
  onSearchChange,
  onSelectDeck,
  onSelectSearchResult,
  onToggleExpand,
  onExpandAll,
  onCollapseAll,
  onInlineCreateDeck,
  onInlineRenameDeck,
  onDuplicateDeck,
  onMoveDeckModal,
  onDeleteDeckModal,
  onStudyBranch,
  onExportBranch,
  onOpenImportExport,
  onDropDeck,
  onDropCardsToDeck,
  onReorderSibling,
  draggingDeckId,
  setDraggingDeckId,
  draggingCardIds,
  editMode = false,
  onCollapseSidebar,
  onCloseMobileDrawer,
}: DeckTreeSidebarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingDeckId, setRenamingDeckId] = useState<string | null>(null);
  // undefined = não está criando; null = criando na raiz; string = criando dentro do parentId
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(
    undefined
  );
  const [rootDropActive, setRootDropActive] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const allExpanded =
    allDecks.length > 0 &&
    allDecks.every((d) => expandedIds.has(d.id) || !allDecks.some((c) => c.parent_id === d.id));

  return (
    <aside
      ref={sidebarRef}
      aria-label="Explorador de baralhos"
      className="w-[88vw] max-w-[360px] sm:w-[336px] lg:w-[348px] xl:w-[368px] shrink-0 h-full bg-[#2c3340] border-r border-white/[0.13] flex flex-col"
    >
      {/* Topo mais leve e espaçoso */}
      <div className="px-3.5 pt-3 pb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#eef2f6] tracking-tight truncate">
          Flashcards
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          {editMode && (
            <button
              type="button"
              title="Novo deck na raiz"
              aria-label="Novo deck na raiz"
              onClick={() => setCreatingParentId(null)}
              className="w-6 h-6 rounded hover:bg-white/12 flex items-center justify-center text-[#b7c2d0] hover:text-white transition"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            title={allExpanded ? 'Recolher tudo' : 'Expandir tudo'}
            aria-label={allExpanded ? 'Recolher todos os decks' : 'Expandir todos os decks'}
            onClick={allExpanded ? onCollapseAll : onExpandAll}
            className="w-6 h-6 rounded hover:bg-white/12 flex items-center justify-center text-[#b7c2d0] hover:text-white transition"
          >
            {allExpanded ? (
              <ChevronsDownUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronsUpDown className="w-3.5 h-3.5" />
            )}
          </button>
          {onCollapseSidebar && (
            <button
              type="button"
              title="Recolher barra lateral"
              aria-label="Recolher barra lateral"
              onClick={onCollapseSidebar}
              className="hidden lg:flex w-6 h-6 rounded hover:bg-white/12 items-center justify-center text-[#b7c2d0] hover:text-white transition"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          )}
          {onCloseMobileDrawer && (
            <button
              type="button"
              title="Fechar barra lateral"
              aria-label="Fechar barra lateral"
              onClick={onCloseMobileDrawer}
              className="lg:hidden w-6 h-6 rounded hover:bg-white/12 flex items-center justify-center text-[#b7c2d0] hover:text-white transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Busca compacta com contraste suave */}
      <div className="px-3 pb-2.5">
        <div className="flex items-center gap-1.5 rounded-md bg-white/[0.09] border border-white/[0.11] px-2.5 py-1.5 text-xs text-[#f1f4f8]">
          <Search className="w-3.5 h-3.5 text-[#a8b4c4] shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Buscar decks e flashcards"
            placeholder="Buscar deck ou carta..."
            className="w-full bg-transparent outline-none placeholder:text-[#a8b4c4]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpar busca"
              className="text-[#a8b4c4] hover:text-white shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Lista de baralhos / busca */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2.5 pb-3.5 space-y-0.5">
        {searchQuery.trim() ? (
          <div className="space-y-0.5 px-0.5">
            <div className="px-2 py-1 text-[11px] text-[#a8b4c4] flex items-center justify-between">
              <span>Resultados</span>
              <span className="tabular-nums">{searchResults.length}</span>
            </div>
            {searchResults.length === 0 ? (
              <p className="px-2.5 py-4 text-xs text-[#b7c2d0]">
                Nenhum deck ou carta encontrado.
              </p>
            ) : (
              searchResults.map((res) => (
                <button
                  key={`${res.type}-${res.id}`}
                  type="button"
                  onClick={() => {
                    onSelectSearchResult(res);
                    onCloseMobileDrawer?.();
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-white/[0.09] transition-colors space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] text-[#eef2f6] font-medium whitespace-nowrap truncate">
                      {res.title}
                    </span>
                    <span className="text-[10.5px] text-[#a8b4c4] shrink-0">
                      {res.type === 'deck' ? 'Deck' : 'Carta'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#b4bfce] truncate">
                    {res.fullPath}
                  </p>
                </button>
              ))
            )}
          </div>
        ) : (
          <>
            {/* Visão geral (Todos os baralhos) */}
            <button
              type="button"
              onClick={() => {
                onSelectDeck(null);
                onCloseMobileDrawer?.();
              }}
              aria-current={selectedDeckId === null ? 'true' : undefined}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] transition-colors mb-1.5 ${
                selectedDeckId === null
                  ? 'bg-[#4a6a91]/55 text-white font-medium ring-1 ring-[#8db4df]/35'
                  : 'text-[#d3dce8] hover:bg-white/[0.09] hover:text-white'
              }`}
            >
              <LayoutGrid
                size={14}
                className={selectedDeckId === null ? 'text-[#9cc2ea] shrink-0' : 'text-[#b7c2d0] shrink-0'}
              />
              <span className="whitespace-nowrap truncate">Todos os baralhos</span>
            </button>

            {/* Drop zone para mover deck para raiz */}
            {draggingDeckId && (
              <div
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/x-deck-id')) {
                    e.preventDefault();
                    setRootDropActive(true);
                  }
                }}
                onDragLeave={() => setRootDropActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setRootDropActive(false);
                  const movedId = e.dataTransfer.getData('application/x-deck-id');
                  if (movedId) onDropDeck(movedId, null);
                }}
                className={`mb-1 rounded-md border border-dashed px-2.5 py-1.5 text-center text-[11px] transition-colors ${
                  rootDropActive
                    ? 'border-sky-300/75 bg-sky-400/15 text-white'
                    : 'border-white/[0.18] text-[#b7c2d0]'
                }`}
              >
                Soltar para mover à raiz
              </div>
            )}

            {/* Criador inline na raiz */}
            {editMode && creatingParentId === null && (
              <InlineDeckInputRow
                depth={0}
                placeholder="Nome do deck..."
                onSubmit={(name) => onInlineCreateDeck(name, null)}
                onCancel={() => setCreatingParentId(undefined)}
              />
            )}

            {roots.length === 0 && creatingParentId !== null ? (
              <div className="px-2.5 py-4 space-y-2">
                <p className="text-xs text-[#b7c2d0]">Nenhum baralho ainda.</p>
                <button
                  type="button"
                  onClick={() => setCreatingParentId(null)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-white/14 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium text-white transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Criar primeiro deck
                </button>
              </div>
            ) : (
              <div className="space-y-0.5" role="tree" aria-label="Árvore de baralhos">
                {roots.map((root, idx) => (
                  <DeckTreeNodeItem
                    key={root.deck.id}
                    node={root}
                    depth={0}
                    allDecks={allDecks}
                    siblingsCount={roots.length}
                    siblingIndex={idx}
                    selectedDeckId={selectedDeckId}
                    expandedIds={expandedIds}
                    renamingDeckId={renamingDeckId}
                    creatingParentId={creatingParentId}
                    onStartRename={setRenamingDeckId}
                    onStartCreateSubdeck={setCreatingParentId}
                    onSelectDeck={onSelectDeck}
                    onToggleExpand={onToggleExpand}
                    onInlineCreateDeck={onInlineCreateDeck}
                    onInlineRenameDeck={onInlineRenameDeck}
                    onDuplicateDeck={onDuplicateDeck}
                    onMoveDeckModal={onMoveDeckModal}
                    onDeleteDeckModal={onDeleteDeckModal}
                    onStudyBranch={onStudyBranch}
                    onExportBranch={onExportBranch}
                    onDropDeck={onDropDeck}
                    onDropCardsToDeck={onDropCardsToDeck}
                    onReorderSibling={onReorderSibling}
                    draggingDeckId={draggingDeckId}
                    setDraggingDeckId={setDraggingDeckId}
                    draggingCardIds={draggingCardIds}
                    openMenuId={openMenuId}
                    setOpenMenuId={setOpenMenuId}
                    editMode={editMode}
                    onCloseMobileDrawer={onCloseMobileDrawer}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Rodapé suave (somente no modo Editar) */}
      {editMode && (
        <div className="border-t border-white/[0.12] p-2.5 space-y-1">
          <button
            type="button"
            onClick={() => setCreatingParentId(null)}
            className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[#d3dce8] hover:bg-white/[0.09] hover:text-white transition"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Novo deck
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onExportBranch(null)}
              className="flex-1 flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#b7c2d0] hover:bg-white/[0.09] hover:text-white transition"
            >
              <Download className="w-3 h-3" />
              Exportar
            </button>
            <button
              type="button"
              onClick={onOpenImportExport}
              className="flex-1 flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#b7c2d0] hover:bg-white/[0.09] hover:text-white transition"
            >
              <Upload className="w-3 h-3" />
              Importar
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
