'use client';

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  EyeOff,
  Eye,
  Play,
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

const MINI_CARD_SLOTS: {
  key: Exclude<CardMemoryFilterKey, 'all' | 'sem_avaliacao'>;
  label: string;
  countField: keyof FolderCardCounts;
  textActive: string;
  borderActive: string;
  topBar: string;
  surfaceActive: string;
  isGrave?: boolean;
}[] = [
  {
    key: 'dominados',
    label: 'Dominados',
    countField: 'dominados',
    textActive: 'text-[#9CB9D6]',
    borderActive: 'border-[#6E8EAE]/45 hover:border-[#8BA8C6]/70',
    topBar: 'bg-[#5E84AD]',
    surfaceActive: 'bg-[#1D232B]',
  },
  {
    key: 'faceis',
    label: 'Fáceis',
    countField: 'faceis',
    textActive: 'text-[#99BFA9]',
    borderActive: 'border-[#648C78]/45 hover:border-[#82AA95]/70',
    topBar: 'bg-[#5C8A73]',
    surfaceActive: 'bg-[#1C2420]',
  },
  {
    key: 'lentos',
    label: 'Lentos',
    countField: 'lentos',
    textActive: 'text-[#CEB487]',
    borderActive: 'border-[#967C53]/45 hover:border-[#B2976B]/70',
    topBar: 'bg-[#9E8254]',
    surfaceActive: 'bg-[#25211B]',
  },
  {
    key: 'erros',
    label: 'Erros',
    countField: 'erros',
    textActive: 'text-[#D0959B]',
    borderActive: 'border-[#946066]/45 hover:border-[#B0777D]/70',
    topBar: 'bg-[#9B5F66]',
    surfaceActive: 'bg-[#271E20]',
  },
  {
    key: 'graves',
    label: 'Graves',
    countField: 'graves',
    textActive: 'text-[#D8A0A5]',
    borderActive: 'border-[#A3666D]/60 hover:border-[#C08087]/80',
    topBar: 'bg-[#A65F67]',
    surfaceActive: 'bg-[#2B1E21]',
    isGrave: true,
  },
];

interface DeckFolderCardsTreeProps {
  rootNodes: DeckTreeNode[];
  headingTitle: string;
  allFlashcards: FlashcardRecord[];
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  onOpenFilteredCards: (deckId: string, filter: CardMemoryFilterKey) => void;
  onPlayBranch: (deckId: string) => void;
  onCreateDeck: (parentId: string | null) => void;
}

function AmberFolderShape({
  name,
  cardCount,
  isRoot,
  hasChildren,
  isExpanded,
  onToggleExpand,
  onOpenCards,
}: {
  name: string;
  cardCount: number;
  isRoot: boolean;
  hasChildren: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onOpenCards: () => void;
}) {
  const widthCls = isRoot ? 'min-w-[200px] max-w-[380px] w-auto' : 'min-w-[176px] max-w-[340px] w-auto';
  const bodyHeightCls = isRoot ? 'h-[70px]' : 'h-[60px]';
  const tabHeightCls = isRoot ? 'h-[14px] w-[60px]' : 'h-[13px] w-[52px]';

  return (
    <div className={`relative shrink-0 select-none ${widthCls}`}>
      {/* Aba superior clara em âmbar/areia suave */}
      <div
        aria-hidden="true"
        className={`${tabHeightCls} rounded-t-[6px] bg-[#9E855B] border border-b-0 border-[#C7AD82]/45 ml-px`}
      />

      {/* Corpo da pasta em âmbar suave mais claro com ótima leitura */}
      <button
        type="button"
        onClick={onOpenCards}
        aria-label={`Abrir cartas da pasta ${name} (${cardCount} ${cardCount === 1 ? 'carta' : 'cartas'})`}
        className={`group/folder relative w-full ${bodyHeightCls} rounded-b-[9px] rounded-tr-[9px] bg-[#4C4030] hover:bg-[#594B38] border border-[#B89D6E]/55 hover:border-[#CFB487]/75 shadow-[0_6px_16px_-10px_rgba(0,0,0,0.65)] flex flex-col justify-between px-3.5 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#191B20]`}
      >
        {/* Friso superior sutil em areia/ocre claro */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-[#C9AF82]/65 rounded-tr-[8px]"
        />

        <span
          className={`block font-medium text-[#FAF6EE] leading-none whitespace-nowrap truncate ${
            isRoot ? 'text-[13.5px]' : 'text-[12.5px]'
          }`}
          title={name}
        >
          {name}
        </span>

        <span className="text-[11px] font-normal text-[#E5D3B4] tabular-nums whitespace-nowrap">
          {cardCount} {cardCount === 1 ? 'carta' : 'cartas'}
        </span>
      </button>

      {/* Controle discreto de expandir/recolher subpastas */}
      {hasChildren && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand();
          }}
          aria-label={isExpanded ? `Recolher subpastas de ${name}` : `Expandir subpastas de ${name}`}
          aria-expanded={isExpanded}
          title={isExpanded ? 'Recolher subpastas' : 'Expandir subpastas'}
          className="absolute -bottom-2.5 left-3 z-10 h-5 w-6 rounded-[5px] bg-[#22252C] border border-[#B89D6E]/60 text-[#E5D3B4] hover:bg-[#2C3039] hover:text-[#FAF6EE] inline-flex items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
        >
          {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
      )}
    </div>
  );
}

function FolderRowAndBranches({
  node,
  depth,
  countsByDeckId,
  collapsedIds,
  hideEmpty,
  onToggleCollapse,
  onOpenFilteredCards,
  onPlayBranch,
}: {
  node: DeckTreeNode;
  depth: number;
  countsByDeckId: Map<string, FolderCardCounts>;
  collapsedIds: Set<string>;
  hideEmpty: boolean;
  onToggleCollapse: (deckId: string) => void;
  onOpenFilteredCards: (deckId: string, filter: CardMemoryFilterKey) => void;
  onPlayBranch: (deckId: string) => void;
}) {
  const counts = countsByDeckId.get(node.deck.id) ?? {
    total: 0,
    dominados: 0,
    faceis: 0,
    lentos: 0,
    erros: 0,
    graves: 0,
    sem_avaliacao: 0,
  };

  const visibleChildren = useMemo(() => {
    if (!hideEmpty) return node.children;
    return node.children.filter(
      (child) => (countsByDeckId.get(child.deck.id)?.total ?? 0) > 0
    );
  }, [countsByDeckId, hideEmpty, node.children]);

  const hasChildren = visibleChildren.length > 0;
  const isExpanded = !collapsedIds.has(node.deck.id);
  const isRoot = depth === 0;

  return (
    <div className="relative">
      {/* Linha da pasta + 5 mini cartinhas alinhadas sobre a linha tracejada */}
      <div className="flex items-end gap-5 pb-1">
        <AmberFolderShape
          name={node.deck.name}
          cardCount={counts.total}
          isRoot={isRoot}
          hasChildren={hasChildren}
          isExpanded={isExpanded}
          onToggleExpand={() => onToggleCollapse(node.deck.id)}
          onOpenCards={() => onOpenFilteredCards(node.deck.id, 'all')}
        />

        <div className="flex flex-col justify-end min-w-0">
          <div className="flex items-end gap-1.5 pb-1.5 border-b border-dashed border-white/[0.12] pr-2">
            {MINI_CARD_SLOTS.map((slot) => {
              const value = counts[slot.countField];
              const isActive = value > 0;

              return (
                <div
                  key={slot.key}
                  className="w-[68px] flex flex-col items-center gap-1.5 shrink-0"
                >
                  <span
                    className={`text-[10.5px] leading-none whitespace-nowrap ${
                      slot.isGrave
                        ? 'font-medium text-[#C89499]'
                        : 'font-normal text-[#8D96A5]'
                    }`}
                  >
                    {slot.label}
                  </span>

                  <button
                    type="button"
                    onClick={() => onOpenFilteredCards(node.deck.id, slot.key)}
                    aria-label={`${slot.label} em ${node.deck.name}: ${value} ${value === 1 ? 'carta' : 'cartas'}`}
                    className={`group/slot relative flex flex-col items-center justify-center rounded-[6px] border transition-all duration-150 hover:-translate-y-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80 ${
                      slot.isGrave
                        ? 'w-[52px] h-[62px]'
                        : 'w-[48px] h-[58px]'
                    } ${
                      isActive
                        ? `${slot.surfaceActive} ${slot.borderActive}`
                        : slot.isGrave
                        ? 'bg-[#1D1B1F] border-white/[0.14] hover:border-[#A3666D]/55'
                        : 'bg-[#14161B] border-white/[0.08] hover:border-white/[0.2]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 inset-x-0 h-[2px] rounded-t-[5px] ${
                        isActive
                          ? slot.topBar
                          : slot.isGrave
                          ? 'bg-white/[0.14]'
                          : 'bg-white/[0.06]'
                      }`}
                    />
                    <span
                      className={`text-[14px] tabular-nums leading-none ${
                        slot.isGrave ? 'font-semibold' : 'font-medium'
                      } ${
                        isActive
                          ? slot.textActive
                          : slot.isGrave
                          ? 'text-[#BFC7D4]'
                          : 'text-[#667080]'
                      }`}
                    >
                      {value}
                    </span>
                  </button>
                </div>
              );
            })}

            {/* Ações discretas e alinhadas da pasta */}
            <div className="flex flex-col justify-end gap-1.5 pl-3 pb-0.5 shrink-0">
              <button
                type="button"
                disabled={counts.total === 0}
                onClick={() => onPlayBranch(node.deck.id)}
                title={`Estudar ${node.deck.name}`}
                aria-label={`Estudar ${node.deck.name}`}
                className="h-7 w-[74px] rounded-md border border-white/[0.1] bg-[#22262E] hover:bg-[#2C313B] hover:border-white/[0.18] disabled:opacity-30 text-[11px] font-medium text-[#EAECEF] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
              >
                <Play size={10} fill="currentColor" className="text-[#8EB0D3]" />
                <span>Jogar</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenFilteredCards(node.deck.id, 'all')}
                title={`Gerenciar cartas de ${node.deck.name}`}
                aria-label={`Gerenciar cartas de ${node.deck.name}`}
                className="h-7 w-[74px] rounded-md border border-white/[0.07] bg-transparent hover:bg-white/[0.05] text-[11px] font-normal text-[#9AA3B2] hover:text-[#EAECEF] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[#6E94BD]/80"
              >
                <FolderOpen size={11} />
                <span>Cartas</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Subpastas com hastes verticais e setas alinhadas ao centro do corpo */}
      {hasChildren && isExpanded && (
        <div className={`relative mt-5 ${isRoot ? 'pl-10' : 'pl-8'} space-y-5`}>
          {visibleChildren.map((child, idx) => {
            const childIsLast = idx === visibleChildren.length - 1;
            const trunkOffset = isRoot ? '-left-[24px]' : '-left-[20px]';
            const branchWidth = isRoot ? 'w-[22px]' : 'w-[18px]';

            return (
              <div key={child.deck.id} className="relative">
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute ${trunkOffset} -top-5 w-px bg-[#444C5B] ${
                    childIsLast ? 'h-[67px]' : 'bottom-[-20px]'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute ${trunkOffset} top-[46px] ${branchWidth} h-px bg-[#444C5B] flex items-center justify-end`}
                >
                  <svg
                    width="5"
                    height="8"
                    viewBox="0 0 5 8"
                    fill="none"
                    className="-mr-[1px] shrink-0 text-[#596274]"
                  >
                    <path
                      d="M1 1L4 4L1 7"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>

                <FolderRowAndBranches
                  node={child}
                  depth={depth + 1}
                  countsByDeckId={countsByDeckId}
                  collapsedIds={collapsedIds}
                  hideEmpty={hideEmpty}
                  onToggleCollapse={onToggleCollapse}
                  onOpenFilteredCards={onOpenFilteredCards}
                  onPlayBranch={onPlayBranch}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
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

  const visibleRoots = useMemo(() => {
    if (!hideEmpty) return rootNodes;
    return rootNodes.filter(
      (root) => (countsByDeckId.get(root.deck.id)?.total ?? 0) > 0
    );
  }, [countsByDeckId, hideEmpty, rootNodes]);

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
      {/* Topo limpo, linha única no desktop e hierarquia clara */}
      <div className="px-5 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="folder-tree-heading"
            className="text-[15px] font-semibold tracking-tight text-[#EAECEF] truncate"
          >
            {headingTitle}
          </h2>
          <p className="text-[11.5px] text-[#8D96A5] mt-0.5 truncate">
            Clique em uma cartinha para filtrar ou na pasta para gerenciar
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

      {/* Área da árvore de pastas */}
      <div className="p-5 sm:p-6 overflow-x-auto custom-scrollbar">
        {visibleRoots.length === 0 ? (
          <div className="py-14 text-center space-y-3">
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
          <div className="min-w-max space-y-9">
            {visibleRoots.map((rootNode) => (
              <FolderRowAndBranches
                key={rootNode.deck.id}
                node={rootNode}
                depth={0}
                countsByDeckId={countsByDeckId}
                collapsedIds={collapsedIds}
                hideEmpty={hideEmpty}
                onToggleCollapse={toggleCollapse}
                onOpenFilteredCards={onOpenFilteredCards}
                onPlayBranch={onPlayBranch}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
