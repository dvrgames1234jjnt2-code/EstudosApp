'use client';

import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Edit3,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  HOTEL_ROOMS,
  type HotelCardEnriched,
  type HotelRoomId,
} from '@/types/hotel';
import type { HotelFloorModel, HotelSubdeckModel } from './HotelMaquette';
import { HotelRoomSceneSvg, SubdeckThemeIcon } from './HotelScenesSvg';

interface HotelRoomInteriorProps {
  floor: HotelFloorModel;
  subdeck: HotelSubdeckModel;
  cards: HotelCardEnriched[];
  enableAnimations: boolean;
  onBack: () => void;
  onSelectSala: (roomId: HotelRoomId) => void;
  onStartReviewAll: () => void;
  onStartReviewCheckin: () => void;
  onAddCard: () => void;
  onEditSubdeck: () => void;
}

export default function HotelRoomInterior({
  floor,
  subdeck,
  cards,
  enableAnimations,
  onBack,
  onSelectSala,
  onStartReviewAll,
  onStartReviewCheckin,
  onAddCard,
  onEditSubdeck,
}: HotelRoomInteriorProps) {
  const checkinCards = cards.filter((c) => c.location === 'checkin');
  // Piscina → Descanso → Academia → Estudos → Enfermaria
  const displayRooms = [...HOTEL_ROOMS].reverse();

  return (
    <div className="w-full max-w-[1040px] mx-auto space-y-4">
      {/* Cabeçalho compacto */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white flex items-center justify-center shrink-0 transition-colors"
            aria-label="Voltar para a maquete do hotel"
          >
            <ArrowLeft size={15} />
          </button>

          <div className="min-w-0">
            <div className="text-[11px] text-slate-400 truncate">
              {floor.floorNumber}º Andar · {floor.deck.name} · Quarto {subdeck.roomNumber}
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <SubdeckThemeIcon
                name={subdeck.deck.name}
                size={15}
                className="text-amber-200/80 shrink-0"
              />
              <h2 className="text-base sm:text-lg font-medium text-slate-100 truncate">
                {subdeck.deck.name}
              </h2>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!subdeck.isVirtualGeneral && (
            <button
              type="button"
              onClick={onEditSubdeck}
              className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 text-xs inline-flex items-center gap-1 transition-colors"
            >
              <Edit3 size={12} />
              <span>Editar</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAddCard}
            className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-slate-200 text-xs inline-flex items-center gap-1 transition-colors"
          >
            <Plus size={13} />
            <span>Novo Card</span>
          </button>
          <button
            type="button"
            onClick={onStartReviewAll}
            disabled={cards.length === 0}
            className="h-8 px-3 rounded-lg bg-[#d9b26f] hover:bg-[#e3c287] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#15181e] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <Play size={12} className="fill-current" />
            <span>Revisar ({cards.length})</span>
          </button>
        </div>
      </div>

      {/* Faixa discreta de Check-in */}
      {checkinCards.length > 0 && (
        <div className="rounded-xl bg-[#1e222b] border border-amber-200/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Sparkles size={14} className="text-amber-200/80 shrink-0" />
            <span>
              <strong className="text-slate-100">{checkinCards.length}</strong>{' '}
              {checkinCards.length === 1
                ? 'card novo aguardando primeira revisão'
                : 'cards novos aguardando primeira revisão'}
            </span>
          </div>
          <button
            type="button"
            onClick={onStartReviewCheckin}
            className="h-7 px-3 rounded-lg bg-amber-200/15 hover:bg-amber-200/25 text-amber-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <Play size={11} className="fill-current" />
            <span>Check-in</span>
          </button>
        </div>
      )}

      {/* As 5 Salas lado a lado no desktop, compactas e suaves */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {displayRooms.map((room) => {
          const count = subdeck.counts[room.id];
          const sharePct =
            subdeck.counts.total > 0
              ? Math.round((count / subdeck.counts.total) * 100)
              : 0;

          return (
            <button
              key={room.id}
              type="button"
              onClick={() => onSelectSala(room.id)}
              className={`group text-left rounded-xl border p-2.5 flex flex-col gap-2.5 ${room.surfaceClass} ${room.borderClass} ${
                enableAnimations ? 'transition-all duration-150 hover:-translate-y-0.5' : ''
              } focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-200/60`}
            >
              <div className="relative rounded-lg overflow-hidden">
                <HotelRoomSceneSvg roomId={room.id} className="w-full h-auto block" />
                <span className="absolute top-1.5 right-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-mono text-slate-100 tabular-nums">
                  {count}
                </span>
              </div>

              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <h3 className="text-[13px] font-medium text-slate-100 leading-tight truncate">
                    {room.name}
                  </h3>
                </div>
                <div className={`text-[10.5px] font-medium ${room.textClass}`}>
                  {room.categoryLabel}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                  {room.description}
                </p>
              </div>

              <div className="space-y-1.5 pt-1.5 border-t border-white/[0.06]">
                <div className="h-1 w-full rounded-full bg-black/25 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${room.barClass} transition-all duration-300`}
                    style={{ width: `${sharePct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10.5px] tabular-nums">
                  <span className="text-slate-500">{sharePct}%</span>
                  <span className={`inline-flex items-center gap-0.5 ${room.textClass}`}>
                    <span>Abrir</span>
                    <ArrowRight size={10} />
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Trilha discreta */}
      <p className="text-center text-[11px] text-slate-500">
        Progressão: Graves → Erros → Lentos → Fáceis → Dominados
      </p>
    </div>
  );
}
