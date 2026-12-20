'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  Search,
  Play,
  Plus,
  Pencil,
  Trash2,
  FolderInput,
  Eye,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { DeckTreeNode, FlashcardRecord } from '@/types/flashcardTree';
import { FlashcardMemorySummary } from '@/types/flashcardMemory';
import {
  buildMemorySummary,
  createInitialMemoryState,
} from '@/lib/flashcardMemoryEngine';
import type { CardMemoryFilterKey } from './DeckFolderCardsTree';

interface DeckCardsDrawerProps {
  deckNode: DeckTreeNode;
  branchCards: FlashcardRecord[];
  initialFilter: CardMemoryFilterKey;
  nodeMap: Map<string, DeckTreeNode>;
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  onClose: () => void;
  onCreateCard: (deckId: string) => void;
  onEditCard: (card: FlashcardRecord) => void;
  onPreviewCard: (card: FlashcardRecord, deckPath: string) => void;
  onMoveCard: (cardId: string) => void;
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

export default function DeckCardsDrawer({
  deckNode,
  branchCards,
  initialFilter,
  nodeMap,
  memorySummaries,
  onClose,
  onCreateCard,
  onEditCard,
  onPreviewCard,
  onMoveCard,
  onDeleteCard,
  onStudyCards,
}: DeckCardsDrawerProps) {
  const [activeFilter, setActiveFilter] =
    useState<CardMemoryFilterKey>(initialFilter);
  const [search, setSearch] = useState('');
  const [expandedBackIds, setExpandedBackIds] = useState<Set<string>>(
    () => new Set()
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const cardsWithSummary = useMemo(() => {
    return branchCards.map((card) => ({
      card,
      summary:
        memorySummaries?.[card.id] ??
        buildMemorySummary(createInitialMemoryState(card.id)),
      deckPath: nodeMap.get(card.deck_id)?.fullPath ?? deckNode.deck.name,
      deckName: nodeMap.get(card.deck_id)?.deck.name ?? deckNode.deck.name,
    }));
  }, [branchCards, deckNode.deck.name, memorySummaries, nodeMap]);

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

  const toggleBack = (cardId: string) => {
    setExpandedBackIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handleConfirmDelete = async (cardId: string) => {
    setDeletingId(cardId);
    try {
      await onDeleteCard(cardId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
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
        className="w-full max-w-2xl h-full bg-[#15171C] border-l border-white/[0.09] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="deck-cards-drawer-title"
              className="text-[15px] font-semibold text-[#EAECEF] truncate"
            >
              {deckNode.deck.name}
            </h2>
            <p className="text-[11.5px] text-[#8D96A5] mt-0.5 truncate tabular-nums">
              {deckNode.fullPath} · {filteredItems.length}{' '}
              {filteredItems.length === 1 ? 'carta' : 'cartas'}
              {activeFilter !== 'all' ? ` em ${activeFilterLabel}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar lista de cartas"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8D96A5] hover:text-[#EAECEF] hover:bg-white/[0.07] transition-colors shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
          >
            <X size={16} />
          </button>
        </div>

        {/* Barra de ações + busca */}
        <div className="px-5 py-3 border-b border-white/[0.07] space-y-3 bg-[#191B20]">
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
                aria-label="Buscar cartas nesta pasta"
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

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onCreateCard(deckNode.deck.id)}
                className="h-8 px-3 rounded-lg border border-white/[0.09] bg-[#20232A] hover:bg-[#272B34] text-xs font-medium text-[#D8DEE8] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
              >
                <Plus size={13} />
                <span>Novo card</span>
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

          {/* Filtros interativos de categoria */}
          <div
            className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5"
            role="tablist"
            aria-label="Filtrar cartas por categoria de memória"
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

        {/* Lista de cartas */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-white/[0.06]">
          {filteredItems.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <p className="text-sm text-[#CBD5E1]">
                Nenhuma carta encontrada neste filtro.
              </p>
              <div className="flex items-center justify-center gap-2">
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
                  onClick={() => onCreateCard(deckNode.deck.id)}
                  className="h-8 px-3 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] text-xs font-medium text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Plus size={12} />
                  <span>Adicionar card</span>
                </button>
              </div>
            </div>
          ) : (
            filteredItems.map(({ card, summary, deckPath, deckName }) => {
              const stateMeta = getStateMeta(summary);
              const isBackOpen = expandedBackIds.has(card.id);
              const isConfirming = confirmDeleteId === card.id;
              const isFromSubdeck = card.deck_id !== deckNode.deck.id;

              return (
                <div
                  key={card.id}
                  className="px-5 py-3.5 hover:bg-white/[0.02] transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[13px] font-medium text-[#EAECEF] leading-snug whitespace-pre-wrap break-words">
                        {card.front}
                      </p>

                      {/* Metadata limpa sem pills */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8791A0]">
                        <span className={`font-medium ${stateMeta.colorCls}`}>
                          {stateMeta.label}
                        </span>
                        {summary.estado_grave && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-[#CF969B] font-medium whitespace-nowrap">
                              <AlertTriangle size={10} aria-hidden="true" />
                              Grave
                            </span>
                          </>
                        )}
                        {isFromSubdeck && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[200px]" title={deckPath}>
                              {deckName}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Ações da carta */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleBack(card.id)}
                        title={isBackOpen ? 'Ocultar resposta' : 'Ver resposta'}
                        aria-label={isBackOpen ? 'Ocultar resposta' : 'Ver resposta'}
                        className="h-7 px-2 rounded-md border border-white/[0.08] bg-[#20232A] hover:bg-[#272B34] text-[11px] text-[#C6CDD8] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                      >
                        {isBackOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        <span className="hidden sm:inline">Verso</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewCard(card, deckPath)}
                        title="Pré-visualizar 3D"
                        aria-label="Pré-visualizar carta em 3D"
                        className="w-7 h-7 rounded-md hover:bg-white/[0.08] text-[#8D96A5] hover:text-[#EAECEF] flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                      >
                        <Eye size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditCard(card)}
                        title="Editar carta"
                        aria-label="Editar carta"
                        className="w-7 h-7 rounded-md hover:bg-white/[0.08] text-[#8D96A5] hover:text-[#EAECEF] flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveCard(card.id)}
                        title="Mover para outra pasta"
                        aria-label="Mover carta para outra pasta"
                        className="w-7 h-7 rounded-md hover:bg-white/[0.08] text-[#8D96A5] hover:text-[#EAECEF] flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                      >
                        <FolderInput size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId(isConfirming ? null : card.id)
                        }
                        title="Excluir carta"
                        aria-label="Excluir carta"
                        className="w-7 h-7 rounded-md hover:bg-[#9B5F66]/20 text-[#8D96A5] hover:text-[#D0959B] flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#A3666D]/80"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {isBackOpen && (
                    <div className="rounded-lg bg-[#1C1F26] border border-white/[0.06] px-3 py-2 text-xs text-[#C6CDD8] leading-relaxed whitespace-pre-wrap break-words">
                      {card.back}
                    </div>
                  )}

                  {isConfirming && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-[#2A1E20] border border-[#946066]/45 px-3 py-2 text-xs">
                      <span className="text-[#D8B4B8]">
                        Excluir esta carta permanentemente?
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 px-2.5 rounded-md bg-white/[0.06] hover:bg-white/[0.1] text-[#D8DEE8] transition-colors whitespace-nowrap"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === card.id}
                          onClick={() => void handleConfirmDelete(card.id)}
                          className="h-7 px-2.5 rounded-md bg-[#8F535A] hover:bg-[#A16068] disabled:opacity-50 text-white font-medium transition-colors whitespace-nowrap"
                        >
                          {deletingId === card.id ? 'Excluindo...' : 'Excluir'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
