'use client';

import React from 'react';
import {
  ArrowRight,
  Building2,
  DoorOpen,
  Edit3,
  Layers,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type { DeckRecord } from '@/types/flashcardTree';
import {
  HOTEL_ROOMS,
  type HotelRoomCounts,
} from '@/types/hotel';
import {
  HotelLobbySvg,
  HotelRoofSvg,
  SubdeckThemeIcon,
} from './HotelScenesSvg';

export interface HotelSubdeckModel {
  deck: DeckRecord;
  roomNumber: string;
  counts: HotelRoomCounts;
  masteryPct: number;
  isVirtualGeneral?: boolean;
}

export interface HotelFloorModel {
  floorNumber: number;
  deck: DeckRecord;
  subdecks: HotelSubdeckModel[];
  counts: HotelRoomCounts;
  masteryPct: number;
  accuracyPct: number | null;
}

interface HotelMaquetteProps {
  floors: HotelFloorModel[];
  totalCards: number;
  totalPending: number;
  accuracyPct: number | null;
  overallProgressPct: number;
  enableAnimations: boolean;
  onContinueStudying: () => void;
  onOpenSubdeck: (floor: HotelFloorModel, subdeck: HotelSubdeckModel) => void;
  onAddDeck: () => void;
  onEditDeck: (deck: DeckRecord) => void;
  onDeleteDeck: (deck: DeckRecord) => void;
  onAddSubdeck: (floorDeckId: string) => void;
  onEditSubdeck: (deck: DeckRecord) => void;
  onDeleteSubdeck: (deck: DeckRecord) => void;
}

function MiniRoomOccupancyBar({ counts }: { counts: HotelRoomCounts }) {
  if (counts.total === 0) {
    return (
      <div className="h-1 w-full rounded-full bg-white/[0.06]" aria-hidden="true" />
    );
  }

  return (
    <div
      className="h-1 w-full rounded-full bg-white/[0.07] overflow-hidden flex"
      title={`Graves: ${counts.enfermaria} · Erros: ${counts.estudos} · Lentos: ${counts.academia} · Fáceis: ${counts.descanso} · Dominados: ${counts.piscina} · Novos: ${counts.checkin}`}
    >
      {HOTEL_ROOMS.map((room) => {
        const val = counts[room.id];
        if (val === 0) return null;
        return (
          <div
            key={room.id}
            style={{ width: `${(val / counts.total) * 100}%` }}
            className={`h-full ${room.barClass}`}
          />
        );
      })}
    </div>
  );
}

export default function HotelMaquette({
  floors,
  totalCards,
  totalPending,
  accuracyPct,
  overallProgressPct,
  enableAnimations,
  onContinueStudying,
  onOpenSubdeck,
  onAddDeck,
  onEditDeck,
  onDeleteDeck,
  onAddSubdeck,
  onEditSubdeck,
  onDeleteSubdeck,
}: HotelMaquetteProps) {
  const orderedFloorsTopDown = [...floors].sort(
    (a, b) => b.floorNumber - a.floorNumber
  );

  return (
    <div className="w-full max-w-[1040px] mx-auto space-y-3.5">
      {/* Maquete suave e compacta */}
      <div className="rounded-2xl bg-[#191d25] border border-white/[0.06] overflow-hidden">
        {/* Telhado compacto */}
        <div className="bg-[#161a21] px-2 pt-2">
          <HotelRoofSvg floorCount={floors.length} />
        </div>

        {/* Andares empilhados */}
        <div className="px-3 sm:px-4 py-3 space-y-2.5">
          {floors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.12] bg-[#1d222b]/50 px-5 py-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-200/10 text-amber-200/90 flex items-center justify-center mx-auto">
                <Building2 size={20} />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h2 className="text-sm font-medium text-slate-100">
                  Seu hotel ainda não possui andares
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Crie o 1º andar (Deck) e adicione quartos (Subdecks) para organizar seus flashcards.
                </p>
              </div>
              <button
                type="button"
                onClick={onAddDeck}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#d9b26f] hover:bg-[#e3c287] text-[#15181e] text-xs font-medium transition-colors"
              >
                <Plus size={14} />
                <span>Criar 1º Andar</span>
              </button>
            </div>
          ) : (
            orderedFloorsTopDown.map((floor) => {
              const realSubdeckCount = floor.subdecks.filter((s) => !s.isVirtualGeneral).length;

              return (
                <section
                  key={floor.deck.id}
                  aria-label={`${floor.floorNumber}º andar: ${floor.deck.name}`}
                  className="rounded-xl bg-[#1e222c]/80 border border-white/[0.06] overflow-hidden"
                >
                  {/* Cabeçalho enxuto do andar */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 bg-[#232834]/65 border-b border-white/[0.05]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="shrink-0 w-7 h-7 rounded-lg bg-amber-200/10 text-amber-200 text-xs font-mono font-semibold flex items-center justify-center tabular-nums">
                        {String(floor.floorNumber).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h3 className="text-[13px] font-medium text-slate-100 truncate">
                          {floor.deck.name}
                        </h3>
                        <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                          {realSubdeckCount} {realSubdeckCount === 1 ? 'quarto' : 'quartos'} · {floor.counts.total} cards · {floor.masteryPct}% dom.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="hidden md:block w-16 mr-1">
                        <MiniRoomOccupancyBar counts={floor.counts} />
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddSubdeck(floor.deck.id)}
                        className="h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-slate-200 text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                        title={`Adicionar quarto em ${floor.deck.name}`}
                      >
                        <Plus size={11} />
                        <span>Quarto</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditDeck(floor.deck)}
                        aria-label={`Editar deck ${floor.deck.name}`}
                        title="Editar andar"
                        className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.07] flex items-center justify-center transition-colors"
                      >
                        <Edit3 size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDeck(floor.deck)}
                        aria-label={`Excluir deck ${floor.deck.name}`}
                        title="Excluir andar"
                        className="w-7 h-7 rounded-lg text-slate-500 hover:text-rose-200 hover:bg-rose-300/10 flex items-center justify-center transition-colors"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Corredor compacto dos quartos */}
                  <div className="p-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                      {floor.subdecks.map((sub) => {
                        const urgentCount = sub.counts.enfermaria + sub.counts.estudos;

                        return (
                          <div
                            key={sub.deck.id}
                            className={`group relative rounded-lg bg-[#181c24] border border-white/[0.05] hover:border-amber-200/25 p-2.5 flex flex-col gap-2 ${
                              enableAnimations ? 'transition-colors duration-150' : ''
                            }`}
                          >
                            {!sub.isVirtualGeneral && (
                              <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity z-10">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditSubdeck(sub.deck);
                                  }}
                                  aria-label={`Editar quarto ${sub.deck.name}`}
                                  className="w-5 h-5 rounded text-slate-400 hover:text-white hover:bg-white/[0.1] flex items-center justify-center"
                                >
                                  <Edit3 size={10} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteSubdeck(sub.deck);
                                  }}
                                  aria-label={`Excluir quarto ${sub.deck.name}`}
                                  className="w-5 h-5 rounded text-slate-500 hover:text-rose-200 hover:bg-rose-300/15 flex items-center justify-center"
                                >
                                  <Trash2 size={10} />
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => onOpenSubdeck(floor, sub)}
                              className="w-full text-left flex items-center gap-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-200/60 rounded"
                            >
                              {/* Porta compacta com abertura suave */}
                              <div className="relative w-9 h-12 shrink-0 rounded-t-full bg-[#11141b] border border-amber-200/20 p-[2px] overflow-hidden">
                                <div className="w-full h-full rounded-t-full bg-amber-200/15 flex items-center justify-center">
                                  <DoorOpen size={11} className="text-amber-100/75" />
                                </div>
                                <div
                                  className={`absolute inset-[2px] rounded-t-full bg-[#362c25] origin-left flex flex-col items-center justify-between py-1.5 ${
                                    enableAnimations
                                      ? 'transition-transform duration-300 ease-out group-hover:[transform:perspective(180px)_rotateY(-45deg)]'
                                      : ''
                                  }`}
                                >
                                  <span className="text-[7px] font-mono text-amber-100/80 leading-none">
                                    {sub.roomNumber}
                                  </span>
                                  <SubdeckThemeIcon
                                    name={sub.deck.name}
                                    size={10}
                                    className="text-amber-100/70"
                                  />
                                  <span className="w-1 h-1 rounded-full bg-amber-200/80 ml-auto mr-1" />
                                </div>
                              </div>

                              <div className="min-w-0 flex-1 pr-4 space-y-0.5">
                                <h4 className="text-[12.5px] font-medium text-slate-100 group-hover:text-amber-100 leading-snug truncate transition-colors">
                                  {sub.deck.name}
                                </h4>
                                <div className="text-[11px] text-slate-400 tabular-nums">
                                  {sub.counts.total} {sub.counts.total === 1 ? 'card' : 'cards'}
                                  {urgentCount > 0 && (
                                    <span className="text-rose-200/85"> · {urgentCount} aten.</span>
                                  )}
                                </div>
                              </div>
                            </button>

                            <div className="space-y-1">
                              <MiniRoomOccupancyBar counts={sub.counts} />
                              <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums">
                                <span>
                                  {sub.masteryPct}% dom.
                                  {sub.counts.checkin > 0 ? ` · ${sub.counts.checkin} novos` : ''}
                                </span>
                                <span className="inline-flex items-center gap-0.5 text-slate-400 group-hover:text-amber-200 transition-colors">
                                  <span>Entrar</span>
                                  <ArrowRight size={10} />
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Adicionar novo quarto */}
                      <button
                        type="button"
                        onClick={() => onAddSubdeck(floor.deck.id)}
                        className="min-h-[82px] rounded-lg border border-dashed border-white/[0.1] hover:border-amber-200/30 hover:bg-white/[0.02] px-3 py-2 flex items-center justify-center gap-1.5 text-slate-400 hover:text-amber-100 text-xs transition-colors"
                      >
                        <Plus size={14} />
                        <span>Novo Quarto</span>
                      </button>
                    </div>
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Térreo / Recepção compacta */}
        <div className="bg-[#1b1a19] border-t border-white/[0.06] px-3.5 sm:px-4 py-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden sm:block w-24 shrink-0 rounded-lg overflow-hidden border border-white/[0.06] opacity-90">
                <HotelLobbySvg className="w-full h-auto block" />
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 tabular-nums">
                <div>
                  <div className="text-[10px] text-slate-400">Progresso</div>
                  <div className="text-sm font-semibold text-sky-200/90">
                    {overallProgressPct}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Decks</div>
                  <div className="text-sm font-semibold text-amber-100">
                    {floors.length}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Cards</div>
                  <div className="text-sm font-semibold text-slate-100">
                    {totalCards}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Pendentes</div>
                  <div className="text-sm font-semibold text-rose-200/90">
                    {totalPending}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Acertos</div>
                  <div className="text-sm font-semibold text-[#b8d4be]">
                    {accuracyPct !== null ? `${accuracyPct}%` : '—'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onAddDeck}
                className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-slate-200 text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Layers size={13} className="text-amber-200/80" />
                <span>Novo Deck</span>
              </button>
              <button
                type="button"
                onClick={onContinueStudying}
                disabled={totalCards === 0}
                className="h-8 px-3.5 rounded-lg bg-[#d9b26f] hover:bg-[#e3c287] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#15181e] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Play size={12} className="fill-current" />
                <span>Continuar</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Legenda discreta */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 px-2">
        {HOTEL_ROOMS.map((room) => (
          <span key={room.id} className="inline-flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full inline-block ${room.barClass}`}
              aria-hidden="true"
            />
            <span className="text-slate-400">{room.name}</span>
            <span className="text-slate-500">({room.shortLabel})</span>
          </span>
        ))}
      </div>
    </div>
  );
}
