'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Edit3,
  History,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  HOTEL_ROOMS,
  HOTEL_ROOM_MAP,
  type HotelCardEnriched,
  type HotelReviewHistoryItem,
  type HotelRoomId,
  getLocationLabel,
} from '@/types/hotel';
import type { FlashcardRecord } from '@/types/flashcardTree';
import type { HotelFloorModel, HotelSubdeckModel } from './HotelMaquette';
import { HotelRoomSceneSvg } from './HotelScenesSvg';

interface HotelSalaPanelProps {
  floor: HotelFloorModel;
  subdeck: HotelSubdeckModel;
  roomId: HotelRoomId;
  cards: HotelCardEnriched[];
  roomHistory: HotelReviewHistoryItem[];
  onBackToRoom: () => void;
  onSelectOtherRoom: (roomId: HotelRoomId) => void;
  onStartReview: (cardsToReview: HotelCardEnriched[]) => void;
  onAddCard: (initialRoom: HotelRoomId) => void;
  onEditCard: (card: FlashcardRecord, currentRoom: HotelRoomId) => void;
  onDeleteCard: (card: FlashcardRecord) => void;
  onQuickMoveCard: (card: FlashcardRecord, targetRoom: HotelRoomId) => void;
}

export default function HotelSalaPanel({
  floor,
  subdeck,
  roomId,
  cards,
  roomHistory,
  onBackToRoom,
  onSelectOtherRoom,
  onStartReview,
  onAddCard,
  onEditCard,
  onDeleteCard,
  onQuickMoveCard,
}: HotelSalaPanelProps) {
  const [search, setSearch] = useState('');
  const room = HOTEL_ROOM_MAP[roomId];

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.card.front.toLowerCase().includes(q) ||
        c.card.back.toLowerCase().includes(q)
    );
  }, [cards, search]);

  const sharePct =
    subdeck.counts.total > 0
      ? Math.round((cards.length / subdeck.counts.total) * 100)
      : 0;

  return (
    <div className="w-full max-w-[1040px] mx-auto space-y-3.5">
      {/* Cabeçalho compacto */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToRoom}
            className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition-colors"
            aria-label="Voltar para os 5 ambientes do quarto"
          >
            <ArrowLeft size={15} />
          </button>

          <div className="min-w-0">
            <div className="text-[11px] text-slate-400 truncate">
              {floor.deck.name} · Quarto {subdeck.roomNumber}: {subdeck.deck.name}
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-base sm:text-lg font-medium text-slate-100 truncate">
                {room.name}
              </h2>
              <span className={`text-[10.5px] font-medium px-2 py-0.5 rounded-md border ${room.badgeClass}`}>
                {room.categoryLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onAddCard(roomId)}
            className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-slate-200 text-xs inline-flex items-center gap-1 transition-colors"
          >
            <Plus size={13} />
            <span>Novo Card</span>
          </button>
          <button
            type="button"
            onClick={() => onStartReview(cards)}
            disabled={cards.length === 0}
            className="h-8 px-3 rounded-lg bg-[#d9b26f] hover:bg-[#e3c287] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#15181e] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <Play size={12} className="fill-current" />
            <span>Revisar ({cards.length})</span>
          </button>
        </div>
      </div>

      {/* Troca rápida entre as 5 salas */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {HOTEL_ROOMS.map((r) => {
          const active = r.id === roomId;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelectOtherRoom(r.id)}
              className={`h-7 px-2.5 rounded-lg text-[11.5px] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? `${r.surfaceClass} border ${r.borderClass} text-slate-100 font-medium`
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.05] border border-transparent'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${r.barClass}`} aria-hidden="true" />
              <span>{r.name}</span>
              <span className="font-mono text-[10.5px] opacity-70 tabular-nums">
                {subdeck.counts[r.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Faixa temática compacta */}
      <div
        className={`rounded-xl border px-3.5 py-3 flex flex-col sm:flex-row sm:items-center gap-3.5 ${room.surfaceClass} ${room.borderClass}`}
      >
        <div className="w-full sm:w-40 shrink-0 rounded-lg overflow-hidden">
          <HotelRoomSceneSvg roomId={roomId} className="w-full h-auto block" />
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <div className={`text-xs font-medium ${room.textClass}`}>{room.meaning}</div>
            <p className="text-xs text-slate-400 mt-0.5">{room.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tabular-nums">
            <span className="text-slate-400">
              Cards: <strong className="text-slate-100">{cards.length}</strong>
            </span>
            <span className="text-slate-400">
              Fatia: <strong className={room.textClass}>{sharePct}%</strong>
            </span>
            <span className="text-slate-400">
              Revisões: <strong className="text-slate-200">{roomHistory.length}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Lista de cards + Histórico compacto */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-slate-300">
              Flashcards ({filteredCards.length})
            </h3>
            {cards.length > 0 && (
              <div className="relative w-full sm:w-56">
                <Search
                  size={12}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar card..."
                  className="w-full h-7 rounded-lg bg-[#161a21] border border-white/[0.07] pl-7 pr-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-200/35"
                />
              </div>
            )}
          </div>

          {filteredCards.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#191d25]/60 px-5 py-9 text-center space-y-2.5">
              <p className="text-xs text-slate-300">
                {cards.length === 0
                  ? `Nenhum flashcard em ${room.name} ainda.`
                  : 'Nenhum card encontrado.'}
              </p>
              {cards.length === 0 && (
                <button
                  type="button"
                  onClick={() => onAddCard(roomId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-slate-200 transition-colors"
                >
                  <Plus size={12} />
                  <span>Adicionar card</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredCards.map((item) => (
                <article
                  key={item.card.id}
                  className="rounded-xl bg-[#191d25] border border-white/[0.06] hover:border-white/[0.11] p-3 space-y-2.5 transition-colors"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-0.5">
                      <div className="text-[10px] text-slate-500">Frente</div>
                      <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {item.card.front}
                      </p>
                    </div>
                    <div className="space-y-0.5 sm:border-l sm:border-white/[0.05] sm:pl-2.5">
                      <div className="text-[10px] text-slate-500">Verso</div>
                      <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-wrap">
                        {item.card.back}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/[0.05] flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <div className="text-slate-500 tabular-nums flex items-center gap-2">
                      <span>{item.totalReviews} rev.</span>
                      {item.totalReviews > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#9ec3a6]">{item.correctCount}✓</span>
                          <span className="text-rose-200/80">{item.errorCount}✗</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="sr-only" htmlFor={`move-${item.card.id}`}>
                        Mover card de sala
                      </label>
                      <div className="relative inline-flex items-center">
                        <ArrowRightLeft size={10} className="absolute left-2 text-slate-500 pointer-events-none" />
                        <select
                          id={`move-${item.card.id}`}
                          value={roomId}
                          onChange={(e) =>
                            onQuickMoveCard(item.card, e.target.value as HotelRoomId)
                          }
                          className="h-6 rounded-md bg-[#14181f] border border-white/[0.07] pl-5 pr-1.5 text-[10.5px] text-slate-300 focus:outline-none focus:border-amber-200/35"
                        >
                          {HOTEL_ROOMS.map((target) => (
                            <option key={target.id} value={target.id}>
                              {target.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() => onEditCard(item.card, roomId)}
                        className="h-6 px-2 rounded-md text-slate-300 hover:text-white hover:bg-white/[0.07] inline-flex items-center gap-1 transition-colors"
                      >
                        <Edit3 size={10} />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteCard(item.card)}
                        className="h-6 w-6 rounded-md text-slate-500 hover:text-rose-200 hover:bg-rose-300/10 flex items-center justify-center transition-colors"
                        aria-label="Excluir flashcard"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Histórico discreto */}
        <aside className="xl:col-span-4 rounded-xl bg-[#191d25] border border-white/[0.06] p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
            <History size={13} className="text-amber-200/80" />
            <span>Histórico da Sala</span>
          </div>

          {roomHistory.length === 0 ? (
            <p className="text-[11.5px] text-slate-500 py-3">
              Nenhuma movimentação registrada ainda.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[360px] overflow-y-auto custom-scrollbar pr-0.5">
              {roomHistory.slice(0, 15).map((h) => (
                <div
                  key={h.id}
                  className="rounded-lg bg-[#14181f] px-2.5 py-2 space-y-0.5"
                >
                  <div className="text-[11.5px] text-slate-200 line-clamp-1">
                    {h.frontPreview}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 tabular-nums">
                    <span>
                      {getLocationLabel(h.fromRoom).split(' ')[0]} →{' '}
                      <span className={HOTEL_ROOM_MAP[h.toRoom].textClass}>
                        {HOTEL_ROOM_MAP[h.toRoom].name}
                      </span>
                    </span>
                    <span>
                      {new Date(h.reviewedAt).toLocaleDateString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
