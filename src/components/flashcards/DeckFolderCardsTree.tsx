'use client';

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  EyeOff,
  Eye,
  Play,
  Folder,
  FolderOpen,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
} from 'lucide-react';
import { DeckTreeNode, FlashcardRecord } from '@/types/flashcardTree';
import { FlashcardMemorySummary } from '@/types/flashcardMemory';
import {
  buildMemorySummary,
  createInitialMemoryState,
} from '@/lib/flashcardMemoryEngine';
import type { HotelRoomId } from '@/types/hotel';
import { HotelRoomSceneSvg } from '@/components/hotel/HotelScenesSvg';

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

const ROOM_COLUMNS: {
  key: Exclude<CardMemoryFilterKey, 'all' | 'sem_avaliacao'>;
  roomId: HotelRoomId;
  roomName: string;
  label: string;
  countField: keyof FolderCardCounts;
  headerAccent: string;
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
    headerAccent: 'text-sky-200/85',
    badgeActive: 'text-sky-50 border-sky-300/45 bg-[#0d1d24]/90',
    borderActive: 'border-sky-300/40 hover:border-sky-200/70',
  },
  {
    key: 'faceis',
    roomId: 'descanso',
    roomName: 'Descanso',
    label: 'Fáceis',
    countField: 'faceis',
    headerAccent: 'text-[#bdd6c3]',
    badgeActive: 'text-[#e3f1e6] border-[#8fb398]/50 bg-[#152019]/90',
    borderActive: 'border-[#8fb398]/40 hover:border-[#a7c8af]/70',
  },
  {
    key: 'lentos',
    roomId: 'academia',
    roomName: 'Academia',
    label: 'Lentos',
    countField: 'lentos',
    headerAccent: 'text-amber-200/90',
    badgeActive: 'text-amber-50 border-amber-300/45 bg-[#241b11]/90',
    borderActive: 'border-amber-300/35 hover:border-amber-200/65',
  },
  {
    key: 'erros',
    roomId: 'estudos',
    roomName: 'Estudos',
    label: 'Erros',
    countField: 'erros',
    headerAccent: 'text-rose-200/85',
    badgeActive: 'text-rose-50 border-rose-300/45 bg-[#261618]/90',
    borderActive: 'border-rose-300/35 hover:border-rose-200/65',
  },
  {
    key: 'graves',
    roomId: 'enfermaria',
    roomName: 'Enfermaria',
    label: 'Graves',
    countField: 'graves',
    headerAccent: 'text-rose-300/90',
    badgeActive: 'text-rose-50 border-rose-400/55 bg-[#2f1216]/95',
    borderActive: 'border-rose-400/50 hover:border-rose-300/80',
    isGrave: true,
  },
];

interface FlatTreeRow {
  node: DeckTreeNode;
  depth: number;
  hasVisibleChildren: boolean;
  isExpanded: boolean;
  isLastSibling: boolean;
  ancestorHasNext: boolean[];
}

interface DeckFolderCardsTreeProps {
  rootNodes: DeckTreeNode[];
  headingTitle: string;
  allFlashcards: FlashcardRecord[];
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  onOpenFilteredCards: (deckId: string, filter: CardMemoryFilterKey) => void;
  onPlayBranch: (deckId: string) => void;
  onCreateDeck: (parentId: string | null) => void;
}

export default function DeckFolderCardsTree({
  rootNodes,
  headingTitle,
  allFlashcards,
  memorySummaries,
  onOpenFilteredCards,
  onPlayBranch,
  onCreateDeck,
}: DeckFolderCardsTreeProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [hideEmpty, setHideEmpty] = useState<boolean>(false);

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

  const allExpandableIds = useMemo(() => {
    const ids: string[] = [];
    const visit = (node: DeckTreeNode) => {
      if (node.children.length > 0) ids.push(node.deck.id);
      for (const child of node.children) visit(child);
    };
    for (const root of rootNodes) visit(root);
    return ids;
  }, [rootNodes]);

  const visibleRows = useMemo(() => {
    const rows: FlatTreeRow[] = [];

    const filterNodes = (nodes: DeckTreeNode[]) => {
      if (!hideEmpty) return nodes;
      return nodes.filter((n) => (countsByDeckId.get(n.deck.id)?.total ?? 0) > 0);
    };

    const walk = (
      nodes: DeckTreeNode[],
      depth: number,
      ancestorHasNext: boolean[]
    ) => {
      const visible = filterNodes(nodes);
      visible.forEach((node, idx) => {
        const isLastSibling = idx === visible.length - 1;
        const visibleChildren = filterNodes(node.children);
        const hasVisibleChildren = visibleChildren.length > 0;
        const isExpanded = !collapsedIds.has(node.deck.id);

        rows.push({
          node,
          depth,
          hasVisibleChildren,
          isExpanded,
          isLastSibling,
          ancestorHasNext,
        });

        if (hasVisibleChildren && isExpanded) {
          walk(node.children, depth + 1, [...ancestorHasNext, !isLastSibling]);
        }
      });
    };

    walk(rootNodes, 0, []);
    return rows;
  }, [collapsedIds, countsByDeckId, hideEmpty, rootNodes]);

  const toggleCollapse = (deckId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(deckId)) next.delete(deckId);
      else next.add(deckId);
      return next;
    });
  };

  const handleExpandAll = () => setCollapsedIds(new Set());
  const handleCollapseAll = () => setCollapsedIds(new Set(allExpandableIds));

  const anyCollapsed = allExpandableIds.some((id) => collapsedIds.has(id));

  return (
    <section
      aria-labelledby="folder-tree-heading"
      className="rounded-xl border border-white/[0.08] bg-[#191B20] overflow-hidden"
    >
      {/* Cabeçalho principal */}
      <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="folder-tree-heading"
            className="text-[15px] font-semibold tracking-tight text-[#EAECEF] truncate"
          >
            {headingTitle}
          </h2>
          <p className="text-[11.5px] text-[#8D96A5] mt-0.5 truncate">
            Clique em um quarto para filtrar ou na pasta para gerenciar
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {allExpandableIds.length > 0 && (
            <button
              type="button"
              onClick={anyCollapsed ? handleExpandAll : handleCollapseAll}
              className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-[#20232A] hover:bg-[#272B34] text-xs text-[#C6CDD8] hover:text-[#EAECEF] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
            >
              {anyCollapsed ? (
                <>
                  <ChevronsUpDown size={13} />
                  <span>Expandir</span>
                </>
              ) : (
                <>
                  <ChevronsDownUp size={13} />
                  <span>Recolher</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setHideEmpty((v) => !v)}
            aria-pressed={hideEmpty}
            className={`h-8 px-2.5 rounded-lg border text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 ${
              hideEmpty
                ? 'border-[#8E764E]/50 bg-[#29241D] text-[#D8C5A5]'
                : 'border-white/[0.08] bg-[#20232A] hover:bg-[#272B34] text-[#C6CDD8] hover:text-[#EAECEF]'
            }`}
          >
            {hideEmpty ? <Eye size={13} /> : <EyeOff size={13} />}
            <span>{hideEmpty ? 'Com cards' : 'Ocultar vazias'}</span>
          </button>
        </div>
      </div>

      {/* Lista padronizada em grade alinhada */}
      {visibleRows.length === 0 ? (
        <div className="py-14 px-5 text-center space-y-3">
          <p className="text-sm text-[#C6CDD8]">
            {hideEmpty
              ? 'Todas as pastas visíveis estão sem cartas.'
              : 'Nenhum baralho criado ainda.'}
          </p>
          {hideEmpty ? (
            <button
              type="button"
              onClick={() => setHideEmpty(false)}
              className="h-9 px-4 rounded-lg border border-white/[0.1] bg-[#20232A] hover:bg-[#272B34] text-xs font-medium text-[#EAECEF] transition-colors whitespace-nowrap"
            >
              Mostrar pastas vazias
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onCreateDeck(null)}
              className="h-9 px-4 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus size={13} />
              <span>Criar primeiro baralho</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto custom-scrollbar">
          <div className="min-w-[800px]">
            {/* Cabeçalho fixo das colunas — garante padronização vertical total */}
            <div className="flex items-center gap-4 px-5 py-2.5 bg-[#15171C] border-b border-white/[0.07] select-none">
              <div className="flex-1 min-w-[200px] text-[11px] font-medium text-[#8D96A5]">
                Baralho
              </div>

              <div className="w-[428px] shrink-0 grid grid-cols-5 gap-2">
                {ROOM_COLUMNS.map((col) => (
                  <div key={col.key} className="text-center leading-tight">
                    <div
                      className={`text-[10.5px] font-medium whitespace-nowrap truncate ${col.headerAccent}`}
                    >
                      {col.roomName}
                    </div>
                    <div className="text-[9.5px] text-[#7A8494] whitespace-nowrap truncate">
                      {col.label}
                    </div>
                  </div>
                ))}
              </div>

              <div className="w-[108px] shrink-0 text-right text-[11px] font-medium text-[#8D96A5]">
                Ações
              </div>
            </div>

            {/* Linhas padronizadas da hierarquia */}
            <div role="tree" aria-label={headingTitle}>
              {visibleRows.map((row, rowIndex) => {
                const { node, depth, hasVisibleChildren, isExpanded, isLastSibling, ancestorHasNext } = row;
                const isRoot = depth === 0;
                const counts = countsByDeckId.get(node.deck.id) ?? {
                  total: 0,
                  dominados: 0,
                  faceis: 0,
                  lentos: 0,
                  erros: 0,
                  graves: 0,
                  sem_avaliacao: 0,
                };
                const subCount = node.children.length;

                return (
                  <div
                    key={node.deck.id}
                    role="treeitem"
                    aria-expanded={hasVisibleChildren ? isExpanded : undefined}
                    aria-selected={false}
                    className={`group/row flex items-center gap-4 px-5 min-h-[62px] transition-colors ${
                      isRoot
                        ? `bg-[#1C1F26]/70 hover:bg-[#22262F] ${
                            rowIndex > 0 ? 'border-t border-white/[0.08]' : ''
                          }`
                        : 'bg-[#191B20] hover:bg-white/[0.03] border-t border-white/[0.045]'
                    }`}
                  >
                    {/* Coluna esquerda: pasta padronizada com indentação e guias verticais */}
                    <div className="flex-1 min-w-[200px] self-stretch flex items-center">
                      {/* Guias hierárquicas discretas para níveis aninhados */}
                      {depth > 0 && (
                        <div className="flex self-stretch shrink-0" aria-hidden="true">
                          {Array.from({ length: depth }).map((_, levelIdx) => {
                            const isCurrentConnector = levelIdx === depth - 1;
                            const drawLine = isCurrentConnector
                              ? true
                              : Boolean(ancestorHasNext[levelIdx]);

                            return (
                              <div
                                key={levelIdx}
                                className="relative w-5 self-stretch shrink-0"
                              >
                                {drawLine && (
                                  <span
                                    className={`absolute left-2.5 top-0 w-px bg-white/[0.11] ${
                                      isCurrentConnector && isLastSibling
                                        ? 'h-1/2'
                                        : 'bottom-0'
                                    }`}
                                  />
                                )}
                                {isCurrentConnector && (
                                  <span className="absolute left-2.5 top-1/2 w-2.5 h-px bg-white/[0.11]" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Toggle de expandir/recolher */}
                      <div className="w-6 shrink-0 flex items-center justify-center mr-1">
                        {hasVisibleChildren ? (
                          <button
                            type="button"
                            onClick={() => toggleCollapse(node.deck.id)}
                            aria-label={
                              isExpanded
                                ? `Recolher subpastas de ${node.deck.name}`
                                : `Expandir subpastas de ${node.deck.name}`
                            }
                            aria-expanded={isExpanded}
                            title={isExpanded ? 'Recolher subpastas' : 'Expandir subpastas'}
                            className="w-6 h-6 rounded-md text-[#8D96A5] hover:text-[#EAECEF] hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                          >
                            {isExpanded ? (
                              <ChevronDown size={13} />
                            ) : (
                              <ChevronRight size={13} />
                            )}
                          </button>
                        ) : null}
                      </div>

                      {/* Ícone uniforme + título + metadados sem pílulas */}
                      <button
                        type="button"
                        onClick={() => onOpenFilteredCards(node.deck.id, 'all')}
                        className="flex-1 min-w-0 py-2 flex items-center gap-2.5 text-left rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                      >
                        <span
                          aria-hidden="true"
                          className={`w-8 h-8 rounded-lg shrink-0 inline-flex items-center justify-center border transition-colors ${
                            isRoot
                              ? 'bg-[#2A241B] border-[#C9AF82]/25 text-[#D8BE90] group-hover/row:border-[#C9AF82]/45'
                              : 'bg-white/[0.035] border-white/[0.08] text-[#9AA5B4] group-hover/row:text-[#CBD5E1] group-hover/row:border-white/[0.15]'
                          }`}
                        >
                          {hasVisibleChildren && isExpanded ? (
                            <FolderOpen size={15} />
                          ) : (
                            <Folder size={15} />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div
                            title={node.deck.name}
                            className={`truncate leading-snug ${
                              isRoot
                                ? 'text-[13.5px] font-semibold text-[#F1F5F9]'
                                : 'text-[13px] font-medium text-[#D8DEE8] group-hover/row:text-[#F1F5F9]'
                            }`}
                          >
                            {node.deck.name}
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] text-[#848E9D] tabular-nums leading-tight mt-0.5 whitespace-nowrap">
                            <span>
                              {counts.total} {counts.total === 1 ? 'carta' : 'cartas'}
                            </span>
                            {subCount > 0 && (
                              <>
                                <span aria-hidden="true" className="text-[#565F6D]">
                                  ·
                                </span>
                                <span>
                                  {subCount} {subCount === 1 ? 'subpasta' : 'subpastas'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    </div>

                    {/* Coluna central: 5 quartos do Hotel alinhados rigorosamente em grade */}
                    <div className="w-[428px] shrink-0 grid grid-cols-5 gap-2 py-2">
                      {ROOM_COLUMNS.map((slot) => {
                        const value = counts[slot.countField];
                        const isActive = value > 0;

                        return (
                          <button
                            key={slot.key}
                            type="button"
                            onClick={() => onOpenFilteredCards(node.deck.id, slot.key)}
                            title={`${slot.roomName} (${slot.label}) em ${node.deck.name}: ${value} ${
                              value === 1 ? 'carta' : 'cartas'
                            }`}
                            aria-label={`${slot.roomName} (${slot.label}) em ${node.deck.name}: ${value} ${
                              value === 1 ? 'carta' : 'cartas'
                            }`}
                            className={`group/slot relative w-full aspect-[260/140] overflow-hidden rounded-md border bg-[#111318] transition-all duration-150 hover:-translate-y-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 ${
                              isActive
                                ? slot.borderActive
                                : slot.isGrave
                                ? 'border-white/[0.09] hover:border-rose-400/45'
                                : 'border-white/[0.07] hover:border-white/[0.22]'
                            }`}
                          >
                            <HotelRoomSceneSvg
                              roomId={slot.roomId}
                              className={`w-full h-full object-cover block transition-all duration-150 ${
                                isActive
                                  ? 'opacity-100'
                                  : 'opacity-30 grayscale-[45%] group-hover/slot:opacity-80 group-hover/slot:grayscale-0'
                              }`}
                            />
                            <span
                              className={`absolute top-1 right-1 rounded-[4px] border px-1 py-[1px] text-[10px] font-semibold tabular-nums leading-none backdrop-blur-[2px] ${
                                isActive
                                  ? slot.badgeActive
                                  : 'text-[#9AA3B2] border-white/[0.1] bg-[#0F1216]/80'
                              }`}
                            >
                              {value}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Coluna direita: ações compactas e alinhadas */}
                    <div className="w-[108px] shrink-0 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={counts.total === 0}
                        onClick={() => onPlayBranch(node.deck.id)}
                        title={`Estudar ${node.deck.name}`}
                        aria-label={`Estudar ${node.deck.name}`}
                        className="h-8 px-2.5 rounded-lg border border-white/[0.09] bg-[#22262E] hover:bg-[#2C313B] hover:border-white/[0.16] disabled:opacity-30 text-[11.5px] font-medium text-[#EAECEF] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                      >
                        <Play size={10} fill="currentColor" className="text-[#8EB0D3]" />
                        <span>Jogar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenFilteredCards(node.deck.id, 'all')}
                        title={`Gerenciar cartas de ${node.deck.name}`}
                        aria-label={`Gerenciar cartas de ${node.deck.name}`}
                        className="h-8 w-8 rounded-lg border border-white/[0.08] bg-transparent hover:bg-white/[0.06] text-[#8D96A5] hover:text-[#EAECEF] inline-flex items-center justify-center transition-colors shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
                      >
                        <FolderOpen size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
