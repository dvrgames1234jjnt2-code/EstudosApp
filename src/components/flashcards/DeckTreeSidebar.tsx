'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ChevronRight,
  Folder,
  FolderOpen,
  MoreHorizontal,
  Plus,
  Search,
  X,
  ChevronsDownUp,
  ChevronsUpDown,
  Upload,
  Copy,
  FolderInput,
  Pencil,
  Trash2,
  Play,
  ArrowUp,
  ArrowDown,
  Download,
  LayoutGrid,
} from 'lucide-react';
import {
  DeckRecord,
  DeckTreeNode,
  SearchResultItem,
} from '@/types/flashcardTree';
import { isDeckDescendantOrSelf } from '@/lib/flashcardTreeEngine';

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
  onCreateDeck: (parentId: string | null) => void;
  onEditDeck: (deck: DeckRecord) => void;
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
  onCloseMobileDrawer?: () => void;
}

interface TreeNodeProps {
  node: DeckTreeNode;
  allDecks: DeckRecord[];
  siblingsCount: number;
  siblingIndex: number;
  selectedDeckId: string | null;
  expandedIds: Set<string>;
  onSelectDeck: (deckId: string | null) => void;
  onToggleExpand: (deckId: string) => void;
  onCreateDeck: (parentId: string | null) => void;
  onEditDeck: (deck: DeckRecord) => void;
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
  onCloseMobileDrawer?: () => void;
}

const DeckTreeNodeItem = React.memo(function DeckTreeNodeItem({
  node,
  allDecks,
  siblingsCount,
  siblingIndex,
  selectedDeckId,
  expandedIds,
  onSelectDeck,
  onToggleExpand,
  onCreateDeck,
  onEditDeck,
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
  onCloseMobileDrawer,
}: TreeNodeProps) {
  const [dragState, setDragState] = useState<'none' | 'valid' | 'invalid'>('none');
  const isSelected = selectedDeckId === node.deck.id;
  const isExpanded = expandedIds.has(node.deck.id);
  const hasChildren = node.children.length > 0;
  const isMenuOpen = openMenuId === node.deck.id;

  const canAcceptDrop = useMemo(() => {
    if (draggingCardIds.length > 0) return true;
    if (draggingDeckId) {
      return !isDeckDescendantOrSelf(allDecks, node.deck.id, draggingDeckId);
    }
    return true;
  }, [allDecks, draggingCardIds.length, draggingDeckId, node.deck.id]);

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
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
    }
  };

  return (
    <div className="select-none" role="treeitem" aria-expanded={hasChildren ? isExpanded : undefined} aria-selected={isSelected}>
      <div
        role="button"
        tabIndex={0}
        draggable
        aria-current={isSelected ? 'true' : undefined}
        aria-label={`${node.deck.name}, ${node.stats.totalCardsCount} ${node.stats.totalCardsCount === 1 ? 'carta' : 'cartas'}`}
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
          if (!types.includes('application/x-deck-id') && !types.includes('application/x-card-ids')) {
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
          onSelectDeck(node.deck.id);
          onCloseMobileDrawer?.();
        }}
        className={`group relative flex items-center gap-1.5 min-h-[36px] sm:min-h-[34px] rounded-lg px-1.5 py-1 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
          dragState === 'valid'
            ? 'bg-blue-500/15 ring-1 ring-blue-400/60 text-white'
            : dragState === 'invalid'
            ? 'bg-rose-950/50 ring-1 ring-rose-400/50 text-rose-200'
            : isSelected
            ? 'bg-[#262A33] text-[#F1F5F9]'
            : 'text-[#B8C0CC] hover:bg-white/[0.05] hover:text-[#F1F5F9]'
        }`}
      >
        {/* Expansão */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={isExpanded ? `Recolher ${node.deck.name}` : `Expandir ${node.deck.name}`}
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) onToggleExpand(node.deck.id);
          }}
          className={`w-6 h-6 flex items-center justify-center rounded-md text-[#8E99A8] hover:text-[#F1F5F9] hover:bg-white/[0.06] shrink-0 transition-colors ${
            hasChildren ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <ChevronRight
            size={13}
            className={`transition-transform duration-150 ${isExpanded ? 'rotate-90 text-[#CBD5E1]' : ''}`}
          />
        </button>

        {/* Ícone */}
        <span
          className={`shrink-0 transition-colors ${
            isSelected ? 'text-[#BFA988]' : 'text-[#7D8696] group-hover:text-[#C6CDD8]'
          }`}
        >
          {isExpanded && hasChildren ? (
            <FolderOpen size={14} strokeWidth={1.7} />
          ) : (
            <Folder size={14} strokeWidth={1.7} />
          )}
        </span>

        {/* Nome */}
        <span
          className={`flex-1 min-w-0 truncate text-[13px] leading-snug ${
            isSelected ? 'font-medium text-[#F1F5F9]' : 'font-normal'
          }`}
          title={node.fullPath}
        >
          {node.deck.name}
        </span>

        {/* Contagem alinhada */}
        <span
          className={`text-[11px] tabular-nums shrink-0 pr-0.5 ${
            isSelected ? 'text-[#CBD5E1]' : 'text-[#8E99A8]'
          }`}
          title={`${node.stats.ownCardsCount} próprios · ${node.stats.totalCardsCount} no ramo`}
        >
          {node.stats.totalCardsCount}
        </span>

        {/* Menu contextual (divulgação progressiva) */}
        <div
          className="relative shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={`Mais ações para ${node.deck.name}`}
            aria-expanded={isMenuOpen}
            aria-haspopup="menu"
            onClick={() => setOpenMenuId(isMenuOpen ? null : node.deck.id)}
            className={`w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
              isMenuOpen
                ? 'bg-white/[0.12] text-white opacity-100'
                : 'text-[#8E99A8] hover:text-[#F1F5F9] hover:bg-white/[0.08] opacity-90 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100'
            }`}
          >
            <MoreHorizontal size={14} />
          </button>

          {isMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-8 z-50 w-52 rounded-xl border border-white/[0.1] bg-[#1F2229] py-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.85)] text-xs text-[#CBD5E1]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Grupo 1: Estudo */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  onStudyBranch(node.deck.id);
                }}
                disabled={node.stats.totalCardsCount === 0}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#F1F5F9] hover:bg-white/[0.07] disabled:opacity-35 transition-colors"
              >
                <Play size={13} className="text-[#8EB0D3] shrink-0" />
                <span className="truncate">Estudar ramo ({node.stats.totalCardsCount})</span>
              </button>

              <div className="my-1 border-t border-white/[0.07]" />

              {/* Grupo 2: Organização */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  onCreateDeck(node.deck.id);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
              >
                <Plus size={13} className="text-[#8E99A8] shrink-0" />
                <span>Novo subdeck</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  onEditDeck(node.deck);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
              >
                <Pencil size={13} className="text-[#8E99A8] shrink-0" />
                <span>Renomear ou editar</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  onDuplicateDeck(node.deck);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
              >
                <Copy size={13} className="text-[#8E99A8] shrink-0" />
                <span>Duplicar árvore</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  onMoveDeckModal(node.deck);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
              >
                <FolderInput size={13} className="text-[#8E99A8] shrink-0" />
                <span>Mover para...</span>
              </button>

              <div className="my-1 border-t border-white/[0.07]" />

              {/* Grupo 3: Ordem & Exportação */}
              <button
                type="button"
                role="menuitem"
                disabled={siblingIndex === 0}
                onClick={() => {
                  setOpenMenuId(null);
                  onReorderSibling(node.deck, 'up');
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white disabled:opacity-35 transition-colors"
              >
                <ArrowUp size={13} className="text-[#8E99A8] shrink-0" />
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
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white disabled:opacity-35 transition-colors"
              >
                <ArrowDown size={13} className="text-[#8E99A8] shrink-0" />
                <span>Mover abaixo</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  onExportBranch(node.deck.id);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
              >
                <Download size={13} className="text-[#8E99A8] shrink-0" />
                <span>Exportar JSON</span>
              </button>

              <div className="my-1 border-t border-white/[0.07]" />

              {/* Grupo 4: Ação destrutiva isolada com alto contraste semântico */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  onDeleteDeckModal(node.deck);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-[#C98E94] hover:bg-[#9B5F66]/18 hover:text-[#DFB4B9] transition-colors"
              >
                <Trash2 size={13} className="shrink-0" />
                <span>Excluir deck</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Filhos recursivos */}
      {isExpanded && hasChildren && (
        <div role="group" className="ml-4 pl-2 border-l border-white/[0.08] space-y-0.5 mt-0.5">
          {node.children.map((child, idx) => (
            <DeckTreeNodeItem
              key={child.deck.id}
              node={child}
              allDecks={allDecks}
              siblingsCount={node.children.length}
              siblingIndex={idx}
              selectedDeckId={selectedDeckId}
              expandedIds={expandedIds}
              onSelectDeck={onSelectDeck}
              onToggleExpand={onToggleExpand}
              onCreateDeck={onCreateDeck}
              onEditDeck={onEditDeck}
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
  onCreateDeck,
  onEditDeck,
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
  onCloseMobileDrawer,
}: DeckTreeSidebarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [rootDropActive, setRootDropActive] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
        setHeaderMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  return (
    <aside
      ref={sidebarRef}
      aria-label="Explorador de baralhos"
      className="flex flex-col h-full bg-[#191B20] border border-white/[0.08] rounded-xl overflow-hidden"
    >
      {/* Topo da Sidebar: Hierarquia clara + ações secundárias agrupadas */}
      <div className="px-3.5 pt-3.5 pb-3 border-b border-white/[0.07] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold tracking-tight text-[#F1F5F9] truncate">
              Baralhos
            </h2>
            <p className="text-[11px] text-[#8E99A8] tabular-nums">
              {allDecks.length} {allDecks.length === 1 ? 'pasta' : 'pastas'}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onCreateDeck(null)}
              title="Novo deck na raiz (N)"
              aria-label="Novo deck na raiz"
              className="h-8 w-8 sm:h-7 sm:w-7 flex items-center justify-center rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#E2E8F0] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
            >
              <Plus size={14} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setHeaderMenuOpen((v) => !v)}
                aria-label="Opções da árvore de baralhos"
                aria-expanded={headerMenuOpen}
                aria-haspopup="menu"
                title="Mais opções"
                className={`h-8 w-8 sm:h-7 sm:w-7 flex items-center justify-center rounded-lg border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                  headerMenuOpen
                    ? 'bg-white/[0.12] border-white/[0.16] text-white'
                    : 'bg-transparent border-transparent text-[#8E99A8] hover:text-[#F1F5F9] hover:bg-white/[0.06]'
                }`}
              >
                <MoreHorizontal size={15} />
              </button>

              {headerMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-9 z-50 w-48 rounded-xl border border-white/[0.1] bg-[#1F2229] py-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.85)] text-xs text-[#CBD5E1]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onExpandAll();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
                  >
                    <ChevronsUpDown size={13} className="text-[#8E99A8]" />
                    <span>Expandir tudo</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onCollapseAll();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
                  >
                    <ChevronsDownUp size={13} className="text-[#8E99A8]" />
                    <span>Recolher tudo</span>
                  </button>
                  <div className="my-1 border-t border-white/[0.07]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onOpenImportExport();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-white/[0.07] hover:text-white transition-colors"
                  >
                    <Upload size={13} className="text-[#8E99A8]" />
                    <span>Importar / Exportar</span>
                  </button>
                </div>
              )}
            </div>

            {onCloseMobileDrawer && (
              <button
                type="button"
                onClick={onCloseMobileDrawer}
                aria-label="Fechar barra lateral"
                className="lg:hidden h-8 w-8 flex items-center justify-center rounded-lg text-[#8E99A8] hover:text-white hover:bg-white/[0.08] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Busca Global com atalho de teclado / */}
        <div className="relative">
          <Search
            size={13}
            aria-hidden="true"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8E99A8] pointer-events-none"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Buscar decks e flashcards"
            placeholder="Buscar deck ou carta..."
            className="w-full h-9 sm:h-8 bg-[#121418] border border-white/[0.08] rounded-lg pl-8 pr-9 text-xs text-[#F1F5F9] placeholder:text-[#7E8999] focus:outline-none focus:border-blue-400/70 focus:ring-1 focus:ring-blue-400/40 transition-colors"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded flex items-center justify-center text-[#8E99A8] hover:text-white transition-colors"
            >
              <X size={12} />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="hidden sm:inline-flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-[#7E8999] border border-white/[0.09] rounded bg-white/[0.03] pointer-events-none"
            >
              /
            </kbd>
          )}
        </div>
      </div>

      {/* Item fixo de Visão Geral (orientação clara: sempre sabe onde voltar) */}
      {!searchQuery.trim() && (
        <div className="px-2 pt-2 pb-1">
          <button
            type="button"
            onClick={() => {
              onSelectDeck(null);
              onCloseMobileDrawer?.();
            }}
            aria-current={selectedDeckId === null ? 'true' : undefined}
            className={`w-full min-h-[34px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
              selectedDeckId === null
                ? 'bg-[#262A33] text-[#F1F5F9] font-medium'
                : 'text-[#B8C0CC] hover:bg-white/[0.05] hover:text-[#F1F5F9]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <LayoutGrid
                size={14}
                className={selectedDeckId === null ? 'text-[#8EB0D3] shrink-0' : 'text-[#7D8696] shrink-0'}
              />
              <span className="truncate">Todos os baralhos</span>
            </span>
          </button>
          <div className="mx-2 mt-2 border-t border-white/[0.06]" />
        </div>
      )}

      {/* Resultados da Busca Global OU Árvore Hierárquica */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 space-y-1">
        {searchQuery.trim() ? (
          <div className="space-y-1">
            <div className="px-2 py-1 text-[11px] text-[#8E99A8] flex items-center justify-between">
              <span>Resultados</span>
              <span className="tabular-nums">{searchResults.length}</span>
            </div>
            {searchResults.length === 0 ? (
              <div className="px-3 py-8 text-center space-y-2">
                <p className="text-xs text-[#9AA5B4]">
                  Nenhum deck ou carta encontrado.
                </p>
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="text-xs text-blue-400 hover:text-blue-300 underline-offset-2 hover:underline"
                >
                  Limpar busca
                </button>
              </div>
            ) : (
              searchResults.map((res) => (
                <button
                  key={`${res.type}-${res.id}`}
                  type="button"
                  onClick={() => {
                    onSelectSearchResult(res);
                    onCloseMobileDrawer?.();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/[0.06] transition-colors space-y-0.5 outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] text-[#F1F5F9] font-medium truncate">
                      {res.title}
                    </span>
                    <span className="text-[11px] text-[#8E99A8] shrink-0">
                      {res.type === 'deck' ? 'Deck' : 'Carta'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8E99A8] truncate">
                    {res.fullPath}
                  </p>
                  {res.subtitle && (
                    <p className="text-[11px] text-[#B8C0CC] truncate">
                      {res.subtitle}
                    </p>
                  )}
                </button>
              ))
            )}
          </div>
        ) : (
          <>
            {/* Área de drop para mover deck para a raiz */}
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
                className={`mb-1.5 rounded-lg border border-dashed px-2.5 py-2 text-center text-xs transition-colors ${
                  rootDropActive
                    ? 'border-blue-400/70 bg-blue-500/10 text-[#F1F5F9]'
                    : 'border-white/[0.14] text-[#9AA5B4]'
                }`}
              >
                Soltar aqui para mover para a raiz
              </div>
            )}

            {roots.length === 0 ? (
              <div className="px-3 py-10 text-center space-y-3">
                <p className="text-xs text-[#9AA5B4]">
                  Nenhum baralho criado ainda.
                </p>
                <button
                  type="button"
                  onClick={() => onCreateDeck(null)}
                  className="w-full h-9 px-3 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] text-xs font-medium text-white transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 whitespace-nowrap"
                >
                  Criar primeiro baralho
                </button>
              </div>
            ) : (
              <div className="space-y-0.5" role="tree" aria-label="Árvore de baralhos">
                {roots.map((root, idx) => (
                  <DeckTreeNodeItem
                    key={root.deck.id}
                    node={root}
                    allDecks={allDecks}
                    siblingsCount={roots.length}
                    siblingIndex={idx}
                    selectedDeckId={selectedDeckId}
                    expandedIds={expandedIds}
                    onSelectDeck={onSelectDeck}
                    onToggleExpand={onToggleExpand}
                    onCreateDeck={onCreateDeck}
                    onEditDeck={onEditDeck}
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
                    onCloseMobileDrawer={onCloseMobileDrawer}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Rodapé limpo e discreto */}
      <div className="px-3.5 py-2.5 border-t border-white/[0.07] flex items-center justify-between gap-2 text-[11px] text-[#7D8696]">
        <span className="truncate whitespace-nowrap">Setas navegam · / busca</span>
        <button
          type="button"
          onClick={() => onCreateDeck(null)}
          className="text-[#C6CDD8] hover:text-[#EAECEF] font-medium whitespace-nowrap shrink-0 transition-colors outline-none focus-visible:underline"
        >
          + Novo
        </button>
      </div>
    </aside>
  );
}
