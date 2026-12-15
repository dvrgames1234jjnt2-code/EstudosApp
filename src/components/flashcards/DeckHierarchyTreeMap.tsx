'use client';

import React from 'react';
import { FolderPlus, Layers, Play, ShieldAlert } from 'lucide-react';
import { DeckTreeNode, FlashcardRecord } from '@/types/flashcardTree';
import { FlashcardMemorySummary } from '@/types/flashcardMemory';
import { buildMemorySummary, createInitialMemoryState } from '@/lib/flashcardMemoryEngine';

interface DeckHierarchyTreeMapProps {
  roots: DeckTreeNode[];
  allFlashcards: FlashcardRecord[];
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  onOpenDeck: (deckId: string) => void;
  onPlayDeck: (deckId: string) => void;
  onCreateSubdeck: (parentId: string) => void;
}

function summarizeNodeV2(
  node: DeckTreeNode,
  allFlashcards: FlashcardRecord[],
  memorySummaries?: Record<string, FlashcardMemorySummary>
) {
  const counts = {
    total: 0,
    critico: 0,
    fraco: 0,
    estavel: 0,
    dominado: 0,
    semAval: 0,
    graves: 0,
  };
  const subtreeIds = new Set<string>([node.deck.id]);
  const walk = (n: DeckTreeNode) => {
    subtreeIds.add(n.deck.id);
    for (const c of n.children) walk(c);
  };
  walk(node);

  for (const card of allFlashcards) {
    if (!subtreeIds.has(card.deck_id)) continue;
    const sum =
      memorySummaries?.[card.id] ?? buildMemorySummary(createInitialMemoryState(card.id));
    if (!sum.ativo) continue;
    counts.total += 1;
    if (sum.estado_memoria === 'CRITICO') counts.critico += 1;
    else if (sum.estado_memoria === 'FRACO') counts.fraco += 1;
    else if (sum.estado_memoria === 'ESTAVEL') counts.estavel += 1;
    else if (sum.estado_memoria === 'DOMINADO') counts.dominado += 1;
    else counts.semAval += 1;
    if (sum.estado_grave) counts.graves += 1;
  }
  return counts;
}

function TreeBranchNode({
  node,
  allFlashcards,
  memorySummaries,
  onOpenDeck,
  onPlayDeck,
  onCreateSubdeck,
}: {
  node: DeckTreeNode;
  allFlashcards: FlashcardRecord[];
  memorySummaries?: Record<string, FlashcardMemorySummary>;
  onOpenDeck: (deckId: string) => void;
  onPlayDeck: (deckId: string) => void;
  onCreateSubdeck: (parentId: string) => void;
}) {
  const counts = summarizeNodeV2(node, allFlashcards, memorySummaries);
  const hasChildren = node.children.length > 0;

  return (
    <div className="flex flex-col items-center">
      {/* Nó do Deck (estilo do app: escuro, elegante, borda cartonizada sutil) */}
      <div className="group relative w-[210px] rounded-xl border border-white/[0.12] border-b-2 bg-[#141822] hover:border-sky-400/50 p-3 shadow-[0_6px_20px_-10px_rgba(0,0,0,0.8)] transition-all">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenDeck(node.deck.id)}
            className="text-left min-w-0 flex-1"
          >
            <div className="flex items-center gap-1.5">
              <Layers size={12} className="text-sky-400 shrink-0" />
              <span className="text-xs font-normal text-white truncate">
                {node.deck.name}
              </span>
            </div>
            <span className="block text-[10px] font-light text-slate-400 mt-0.5 tabular-nums">
              {counts.total} {counts.total === 1 ? 'card' : 'cards'}
              {node.children.length > 0 ? ` · ${node.children.length} sub` : ''}
            </span>
          </button>

          {counts.graves > 0 && (
            <span
              className="px-1.5 py-0.5 rounded border border-rose-400/45 bg-rose-500/20 text-[9.5px] text-rose-200 inline-flex items-center gap-0.5 shrink-0"
              title="Cards graves"
            >
              <ShieldAlert size={9} />
              {counts.graves}
            </span>
          )}
        </div>

        {/* Indicadores compactos v2.0 */}
        <div className="flex flex-wrap items-center gap-1 mt-2 text-[9.5px] tabular-nums">
          {counts.critico > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-300">
              {counts.critico} crít
            </span>
          )}
          {counts.fraco > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-300">
              {counts.fraco} frac
            </span>
          )}
          {counts.estavel > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-300">
              {counts.estavel} estáv
            </span>
          )}
          {counts.dominado > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300">
              {counts.dominado} dom
            </span>
          )}
          {counts.critico === 0 &&
            counts.fraco === 0 &&
            counts.estavel === 0 &&
            counts.dominado === 0 && (
              <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-400">
                {counts.semAval} sem aval.
              </span>
            )}
        </div>

        {/* Ações discretas */}
        <div className="flex items-center justify-between gap-1.5 mt-2.5 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            disabled={counts.total === 0}
            onClick={() => onPlayDeck(node.deck.id)}
            className="px-2 py-1 rounded-md bg-blue-600/85 hover:bg-blue-500 text-white text-[10px] font-light disabled:opacity-30 inline-flex items-center gap-1 transition-colors"
          >
            <Play size={10} />
            Jogar
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onCreateSubdeck(node.deck.id)}
              title="Criar subdeck"
              className="p-1 rounded-md border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.09] text-slate-300 hover:text-white transition-colors"
            >
              <FolderPlus size={11} />
            </button>
            <button
              type="button"
              onClick={() => onOpenDeck(node.deck.id)}
              className="px-2 py-1 rounded-md border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.09] text-[10px] font-light text-slate-300 hover:text-white transition-colors"
            >
              Abrir
            </button>
          </div>
        </div>
      </div>

      {/* Conectores hierárquicos para os subdecks filhos */}
      {hasChildren && (
        <div className="flex flex-col items-center">
          {/* Haste vertical saindo do pai */}
          <div className="w-px h-5 bg-white/[0.16]" />

          {/* Barra horizontal + ramos filhos */}
          <div className="flex items-start justify-center gap-5 relative">
            {node.children.map((child, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === node.children.length - 1;
              const isOnly = node.children.length === 1;
              return (
                <div key={child.deck.id} className="relative flex flex-col items-center pt-5">
                  {/* Linha horizontal conectando irmãos */}
                  {!isOnly && (
                    <div
                      aria-hidden="true"
                      className={`absolute top-0 h-px bg-white/[0.16] ${
                        isFirst
                          ? 'left-1/2 right-[-10px]'
                          : isLast
                          ? 'left-[-10px] right-1/2'
                          : 'left-[-10px] right-[-10px]'
                      }`}
                    />
                  )}
                  {/* Haste vertical descendo até o filho */}
                  <div
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-5 bg-white/[0.16]"
                  />

                  <TreeBranchNode
                    node={child}
                    allFlashcards={allFlashcards}
                    memorySummaries={memorySummaries}
                    onOpenDeck={onOpenDeck}
                    onPlayDeck={onPlayDeck}
                    onCreateSubdeck={onCreateSubdeck}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DeckHierarchyTreeMap({
  roots,
  allFlashcards,
  memorySummaries,
  onOpenDeck,
  onPlayDeck,
  onCreateSubdeck,
}: DeckHierarchyTreeMapProps) {
  if (roots.length === 0) {
    return (
      <div className="py-10 text-center text-xs font-light text-slate-400">
        Nenhum deck criado ainda.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto pb-4 pt-2 custom-scrollbar">
      <div className="min-w-max flex items-start justify-center gap-10 px-4">
        {roots.map((rootNode) => (
          <TreeBranchNode
            key={rootNode.deck.id}
            node={rootNode}
            allFlashcards={allFlashcards}
            memorySummaries={memorySummaries}
            onOpenDeck={onOpenDeck}
            onPlayDeck={onPlayDeck}
            onCreateSubdeck={onCreateSubdeck}
          />
        ))}
      </div>
    </div>
  );
}
