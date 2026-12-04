'use client';

import React, { memo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Flame,
  Layers,
  XCircle,
} from 'lucide-react';
import { StudyQueueItem } from './DeckStudySession';

export type LegoBucketKey = 'pending' | 'right' | 'wrong';

export interface LegoSnapPulse {
  id: number;
  bucket: LegoBucketKey;
}

interface LegoDeckDrawersProps {
  pendingItems: StudyQueueItem[];
  rightItems: StudyQueueItem[];
  wrongItems: StudyQueueItem[];
  totalCards: number;
  /** Quais gavetas LEGO exibir neste módulo lateral (ex.: ['pending'] à esquerda ou ['right','wrong'] à direita) */
  buckets?: LegoBucketKey[];
  heading?: string;
  activeCardId?: string;
  snapPulse: LegoSnapPulse | null;
  canFocusCard?: boolean;
  onFocusCard?: (cardId: string) => void;
  onReplayWrongCards?: () => void;
}

interface BrickTheme {
  key: LegoBucketKey;
  title: string;
  subtitle: string;
  studBg: string;
  studBorder: string;
  bodyBg: string;
  sideBg: string;
  bodyBorder: string;
  handleBg: string;
  cardTopBar: string;
  cardBorder: string;
  badgeCls: string;
  countCls: string;
  glowShadow: string;
  ringPulse: string;
  icon: typeof Layers;
  emptyText: string;
}

const BRICK_THEMES: Record<LegoBucketKey, BrickTheme> = {
  pending: {
    key: 'pending',
    title: 'Faltam',
    subtitle: 'Baralho da fila',
    studBg:
      'linear-gradient(90deg, #1d4ed8 0%, #60a5fa 32%, #2563eb 68%, #1e3a8a 100%)',
    studBorder: 'border-blue-300/45',
    bodyBg:
      'linear-gradient(160deg, #1d4ed8 0%, #1e40af 52%, #172554 100%)',
    sideBg: '#101d45',
    bodyBorder: 'border-blue-400/50',
    handleBg: 'linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%)',
    cardTopBar: 'bg-blue-400',
    cardBorder: 'border-blue-300/35',
    badgeCls: 'bg-blue-400 text-slate-950',
    countCls: 'text-blue-100 bg-black/30 border-blue-300/30',
    glowShadow: '0 10px 22px -10px rgba(37, 99, 235, 0.45)',
    ringPulse: 'ring-2 ring-blue-300/75',
    icon: Layers,
    emptyText: 'Fila zerada.',
  },
  right: {
    key: 'right',
    title: 'Acertaram',
    subtitle: 'Cartas vencidas',
    studBg:
      'linear-gradient(90deg, #047857 0%, #34d399 32%, #10b981 68%, #064e3b 100%)',
    studBorder: 'border-emerald-300/45',
    bodyBg:
      'linear-gradient(160deg, #059669 0%, #047857 52%, #064e3b 100%)',
    sideBg: '#043629',
    bodyBorder: 'border-emerald-400/50',
    handleBg: 'linear-gradient(180deg, #10b981 0%, #047857 100%)',
    cardTopBar: 'bg-emerald-400',
    cardBorder: 'border-emerald-300/35',
    badgeCls: 'bg-emerald-300 text-slate-950',
    countCls: 'text-emerald-100 bg-black/30 border-emerald-300/30',
    glowShadow: '0 10px 22px -10px rgba(16, 185, 129, 0.42)',
    ringPulse: 'ring-2 ring-emerald-300/80',
    icon: CheckCircle2,
    emptyText: 'Sem acertos ainda.',
  },
  wrong: {
    key: 'wrong',
    title: 'Erraram',
    subtitle: 'Para revisar',
    studBg:
      'linear-gradient(90deg, #be123c 0%, #fb7185 32%, #e11d48 68%, #881337 100%)',
    studBorder: 'border-rose-300/45',
    bodyBg:
      'linear-gradient(160deg, #e11d48 0%, #be123c 52%, #881337 100%)',
    sideBg: '#5e0b24',
    bodyBorder: 'border-rose-400/50',
    handleBg: 'linear-gradient(180deg, #fb7185 0%, #be123c 100%)',
    cardTopBar: 'bg-rose-400',
    cardBorder: 'border-rose-300/35',
    badgeCls: 'bg-rose-300 text-slate-950',
    countCls: 'text-rose-100 bg-black/30 border-rose-300/30',
    glowShadow: '0 10px 22px -10px rgba(244, 63, 94, 0.42)',
    ringPulse: 'ring-2 ring-rose-300/80',
    icon: XCircle,
    emptyText: 'Zero erros.',
  },
};

const STUD_INDICES = [0, 1, 2, 3];

const LegoDeckDrawers = memo(function LegoDeckDrawers({
  pendingItems,
  rightItems,
  wrongItems,
  totalCards,
  buckets = ['pending', 'right', 'wrong'],
  heading,
  activeCardId,
  snapPulse,
  canFocusCard = false,
  onFocusCard,
  onReplayWrongCards,
}: LegoDeckDrawersProps) {
  const [expandedBucket, setExpandedBucket] = useState<LegoBucketKey | null>(null);

  const itemsByBucket: Record<LegoBucketKey, StudyQueueItem[]> = {
    pending: pendingItems,
    right: rightItems,
    wrong: wrongItems,
  };

  return (
    <aside
      aria-label={heading || 'Gavetas LEGO dos baralhos'}
      className="w-full select-none space-y-1.5"
    >
      {heading && (
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] uppercase tracking-[0.13em] text-slate-400 font-medium">
            {heading}
          </span>
          <span className="text-[10px] text-slate-500 tabular-nums">
            {buckets.includes('pending')
              ? `${pendingItems.length}/${totalCards}`
              : `${rightItems.length + wrongItems.length}/${totalCards}`}
          </span>
        </div>
      )}

      <div className="relative space-y-1.5">
        {buckets.map((key) => {
          const items = itemsByBucket[key];
          const theme = BRICK_THEMES[key];
          const Icon = theme.icon;
          const isOpen = expandedBucket === key;
          const isPulsing = snapPulse?.bucket === key;
          const stackLayers = Math.min(4, items.length);
          const latestItem = key === 'pending' ? items[0] : items[items.length - 1];

          return (
            <div
              key={key}
              className={`relative pt-2 ${isPulsing ? 'fc-lego-snap' : ''}`}
            >
              {/* Pop-up "+1" ao encaixar carta na gaveta */}
              {isPulsing && snapPulse && (
                <div
                  key={`pop-${snapPulse.id}`}
                  aria-hidden="true"
                  className={`fc-lego-badge-pop pointer-events-none absolute -top-0.5 right-3 z-30 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold shadow-lg ${theme.badgeCls}`}
                >
                  +1
                </div>
              )}

              {/* 4 Pinos 3D LEGO compactos no topo do bloco */}
              <div
                aria-hidden="true"
                className="relative z-10 flex items-end justify-around px-3.5 -mb-[1px]"
              >
                {STUD_INDICES.map((s) => (
                  <div
                    key={s}
                    className={`h-[7px] w-7 rounded-t-[3px] border border-b-0 ${theme.studBorder}`}
                    style={{
                      background: theme.studBg,
                      boxShadow:
                        'inset 0 1.5px 1.5px rgba(255,255,255,0.42), 0 1.5px 2px rgba(0,0,0,0.45)',
                    }}
                  />
                ))}
              </div>

              {/* Corpo 3D Compacto do Bloco LEGO + Gaveta Interna */}
              <div
                className={`relative rounded-lg border ${theme.bodyBorder} overflow-hidden transition-all duration-200 ${
                  isPulsing ? theme.ringPulse : ''
                }`}
                style={{
                  background: theme.bodyBg,
                  boxShadow: `${theme.glowShadow}, inset 0 1px 0 rgba(255,255,255,0.26), inset 0 -3px 0 rgba(0,0,0,0.34)`,
                }}
              >
                {/* Borda lateral direita 3D chanfrada */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-2 border-l border-black/25"
                  style={{ backgroundColor: theme.sideBg }}
                />

                <div className="relative z-10 p-2 pr-3 space-y-1.5">
                  {/* Cabeçalho da peça LEGO */}
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpandedBucket((prev) => (prev === key ? null : key))
                      }
                      className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left rounded-md px-1 py-0.5 hover:bg-white/[0.1] transition-colors"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-5 h-5 rounded bg-black/30 border border-white/20 flex items-center justify-center text-white shrink-0">
                          <Icon size={11} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="text-[11.5px] font-semibold text-white tracking-tight truncate">
                              {theme.title}
                            </span>
                            <ChevronDown
                              size={11}
                              className={`text-white/75 shrink-0 transition-transform duration-200 ${
                                isOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                          <p className="text-[9.5px] text-white/70 font-light truncate leading-tight">
                            {theme.subtitle}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`px-1.5 py-0.5 rounded border font-mono text-[10.5px] font-semibold tabular-nums shrink-0 ${theme.countCls}`}
                      >
                        {items.length}
                      </span>
                    </button>

                    {key === 'wrong' && items.length > 0 && onReplayWrongCards && (
                      <button
                        type="button"
                        onClick={onReplayWrongCards}
                        title="Rejogar apenas as cartas erradas"
                        className="shrink-0 px-1.5 py-1 rounded-md bg-[#14171f] hover:bg-black text-rose-200 border border-white/25 text-[10px] font-medium flex items-center gap-1 shadow transition-colors"
                      >
                        <Flame size={10} className="text-rose-400" />
                        <span>Rejogar</span>
                      </button>
                    )}
                  </div>

                  {/* Gaveta LEGO compacta com mini baralho empilhado */}
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedBucket((prev) => (prev === key ? null : key))
                    }
                    className="w-full text-left block rounded-md bg-[#0b0e14]/90 border border-black/60 p-1.5 relative overflow-hidden transition-transform duration-200 hover:translate-x-0.5"
                    style={{
                      boxShadow:
                        'inset 0 4px 10px rgba(0,0,0,0.85), 0 1px 0 rgba(255,255,255,0.14)',
                    }}
                  >
                    {items.length === 0 ? (
                      <div className="h-[30px] flex items-center justify-center border border-dashed border-white/[0.1] rounded px-1.5">
                        <span className="text-[9.5px] text-slate-500 font-light truncate">
                          {theme.emptyText}
                        </span>
                      </div>
                    ) : (
                      <div className="relative h-[34px] flex items-center">
                        <div className="relative w-full h-[30px]">
                          {Array.from({ length: stackLayers }).map((_, idx) => {
                            const depth = stackLayers - 1 - idx;
                            const isTopCard = depth === 0;
                            return (
                              <div
                                key={idx}
                                className={`absolute inset-x-0 h-[24px] rounded border ${
                                  isTopCard
                                    ? `bg-[#1d222e] ${theme.cardBorder} shadow`
                                    : 'bg-[#141821] border-white/[0.1]'
                                } overflow-hidden transition-all duration-200`}
                                style={{
                                  top: `${depth * 2}px`,
                                  transform: `translateX(${depth * 1.5}px) scale(${
                                    1 - depth * 0.02
                                  })`,
                                  zIndex: 10 - depth,
                                }}
                              >
                                <div className={`h-[2px] w-full ${theme.cardTopBar}`} />
                                {isTopCard && latestItem && (
                                  <div className="px-2 py-0.5 flex items-center justify-between gap-1.5">
                                    <span className="text-[10px] text-slate-200 truncate font-normal">
                                      {latestItem.card.front}
                                    </span>
                                    <span className="text-[9px] font-mono text-slate-400 tabular-nums shrink-0">
                                      {items.length}x
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Puxador compacto da gaveta LEGO */}
                    <div className="mt-1 flex items-center justify-center">
                      <div
                        className="h-1.5 w-14 rounded-full border border-white/25 flex items-center justify-center gap-1"
                        style={{
                          background: theme.handleBg,
                          boxShadow: '0 1.5px 3px rgba(0,0,0,0.65)',
                        }}
                      >
                        <span className="w-3 h-[1.5px] rounded-full bg-white/50" />
                      </div>
                    </div>
                  </button>

                  {/* Lista interna ao abrir a gaveta */}
                  {isOpen && (
                    <div className="rounded-md bg-[#0d1017]/95 border border-black/50 p-1.5 space-y-1 max-h-28 overflow-y-auto custom-scrollbar">
                      {items.length === 0 ? (
                        <p className="text-[10px] text-slate-500 text-center py-1.5 font-light">
                          {theme.emptyText}
                        </p>
                      ) : (
                        items.map((item, idx) => {
                          const isCurrent = item.card.id === activeCardId;
                          return canFocusCard && onFocusCard ? (
                            <button
                              key={`${item.card.id}-${idx}`}
                              type="button"
                              onClick={() => onFocusCard(item.card.id)}
                              className={`w-full text-left px-1.5 py-1 rounded text-[10px] flex items-center justify-between gap-1.5 transition-colors ${
                                isCurrent
                                  ? 'bg-blue-500/20 border border-blue-400/40 text-white'
                                  : 'hover:bg-white/[0.06] text-slate-300'
                              }`}
                            >
                              <span className="truncate">{item.card.front}</span>
                              {isCurrent && (
                                <span className="text-[8.5px] text-blue-300 shrink-0 font-medium">
                                  Ativo
                                </span>
                              )}
                            </button>
                          ) : (
                            <div
                              key={`${item.card.id}-${idx}`}
                              className="px-1.5 py-1 rounded text-[10px] text-slate-300 bg-white/[0.03] flex items-center justify-between gap-1.5"
                            >
                              <span className="truncate">{item.card.front}</span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Mini placa base LEGO inferior */}
        <div
          aria-hidden="true"
          className="rounded-lg bg-[#111520] border border-white/[0.09] border-b-[3px] border-b-black/80 px-3 py-1.5 shadow-lg"
        >
          <div className="flex items-center justify-around">
            {STUD_INDICES.map((s) => (
              <span
                key={s}
                className="w-5 h-1 rounded-full bg-slate-700/80 border-t border-white/15"
              />
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
});

export default LegoDeckDrawers;
