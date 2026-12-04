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

export type NeuralBucketKey = 'pending' | 'right' | 'wrong';

export interface DeckPulseState {
  id: number;
  bucket: NeuralBucketKey;
}

interface NeuralDeckPodProps {
  pendingItems: StudyQueueItem[];
  rightItems: StudyQueueItem[];
  wrongItems: StudyQueueItem[];
  totalCards: number;
  buckets?: NeuralBucketKey[];
  heading?: string;
  activeCardId?: string;
  pulseState: DeckPulseState | null;
  canFocusCard?: boolean;
  onFocusCard?: (cardId: string) => void;
  onReplayWrongCards?: () => void;
  portSide: 'left-of-center' | 'right-of-center';
  registerPortRef?: (bucket: NeuralBucketKey, el: HTMLSpanElement | null) => void;
}

interface DeckVisualTheme {
  key: NeuralBucketKey;
  title: string;
  subtitle: string;
  cardBackFill: string;
  cardBackStroke: string;
  starFill: string;
  sheetFill: string;
  sheetShade: string;
  countCls: string;
  badgeCls: string;
  rippleBorder: string;
  portDotCls: string;
  portRingCls: string;
  emptyStroke: string;
  icon: typeof Layers;
  emptyText: string;
}

const DECK_THEMES: Record<NeuralBucketKey, DeckVisualTheme> = {
  pending: {
    key: 'pending',
    title: 'Faltam',
    subtitle: 'Baralho da fila',
    cardBackFill: '#222632',
    cardBackStroke: 'rgba(226, 232, 240, 0.35)',
    starFill: 'rgba(241, 245, 249, 0.9)',
    sheetFill: '#e2e8f0',
    sheetShade: '#94a3b8',
    countCls: 'text-slate-200 bg-white/[0.07] border-white/[0.14]',
    badgeCls: 'bg-slate-200 text-slate-950',
    rippleBorder: 'border-slate-300/60',
    portDotCls: 'bg-slate-200 shadow-[0_0_10px_rgba(226,232,240,0.75)]',
    portRingCls: 'border-white/25 bg-white/[0.08]',
    emptyStroke: 'rgba(148, 163, 184, 0.3)',
    icon: Layers,
    emptyText: 'Baralho esgotado.',
  },
  right: {
    key: 'right',
    title: 'Acertaram',
    subtitle: 'Cartas vencidas',
    cardBackFill: '#222632',
    cardBackStroke: 'rgba(226, 232, 240, 0.35)',
    starFill: 'rgba(241, 245, 249, 0.9)',
    sheetFill: '#e2e8f0',
    sheetShade: '#94a3b8',
    countCls: 'text-slate-200 bg-white/[0.07] border-white/[0.14]',
    badgeCls: 'bg-slate-200 text-slate-950',
    rippleBorder: 'border-slate-300/60',
    portDotCls: 'bg-slate-200 shadow-[0_0_10px_rgba(226,232,240,0.75)]',
    portRingCls: 'border-white/25 bg-white/[0.08]',
    emptyStroke: 'rgba(148, 163, 184, 0.3)',
    icon: CheckCircle2,
    emptyText: 'Sem acertos ainda.',
  },
  wrong: {
    key: 'wrong',
    title: 'Erraram',
    subtitle: 'Reforço sináptico',
    cardBackFill: '#222632',
    cardBackStroke: 'rgba(226, 232, 240, 0.35)',
    starFill: 'rgba(241, 245, 249, 0.9)',
    sheetFill: '#e2e8f0',
    sheetShade: '#94a3b8',
    countCls: 'text-slate-200 bg-white/[0.07] border-white/[0.14]',
    badgeCls: 'bg-slate-200 text-slate-950',
    rippleBorder: 'border-slate-300/60',
    portDotCls: 'bg-slate-200 shadow-[0_0_10px_rgba(226,232,240,0.75)]',
    portRingCls: 'border-white/25 bg-white/[0.08]',
    emptyStroke: 'rgba(148, 163, 184, 0.3)',
    icon: XCircle,
    emptyText: 'Nenhum erro.',
  },
};

function buildLyingCardSlabPath(y: number): string {
  const tY = y - 40;
  return `M 28 ${tY + 4} Q 30 ${tY} 38 ${tY} L 202 ${tY} Q 210 ${tY} 212 ${
    tY + 4
  } L 228 ${y - 2} Q 229 ${y + 3} 220 ${y + 3} L 20 ${y + 3} Q 11 ${
    y + 3
  } 12 ${y - 2} Z`;
}

function buildCardBackPanelPath(y: number): string {
  const tY = y - 40;
  const topY = tY + 4.5;
  const botY = y - 3.5;
  return `M 34 ${topY + 2.5} Q 35.5 ${topY} 42 ${topY} L 198 ${topY} Q 204.5 ${topY} 206 ${
    topY + 2.5
  } L 219 ${botY - 2} Q 219.5 ${botY} 213 ${botY} L 27 ${botY} Q 20.5 ${botY} 21 ${
    botY - 2
  } Z`;
}

function buildCardBackInnerFramePath(y: number): string {
  const tY = y - 40;
  const topY = tY + 7.5;
  const botY = y - 6.5;
  return `M 39 ${topY + 2} Q 40 ${topY} 45 ${topY} L 195 ${topY} Q 200 ${topY} 201 ${
    topY + 2
  } L 212 ${botY - 1.5} Q 212.5 ${botY} 207 ${botY} L 33 ${botY} Q 27.5 ${botY} 28 ${
    botY - 1.5
  } Z`;
}

const NeuralDeckPod = memo(function NeuralDeckPod({
  pendingItems,
  rightItems,
  wrongItems,
  totalCards,
  buckets = ['pending'],
  heading,
  activeCardId,
  pulseState,
  canFocusCard = false,
  onFocusCard,
  onReplayWrongCards,
  portSide,
  registerPortRef,
}: NeuralDeckPodProps) {
  const [expandedBucket, setExpandedBucket] = useState<NeuralBucketKey | null>(null);

  const itemsByBucket: Record<NeuralBucketKey, StudyQueueItem[]> = {
    pending: pendingItems,
    right: rightItems,
    wrong: wrongItems,
  };

  return (
    <aside
      aria-label={heading || 'Baralhos da rodada'}
      className="relative z-10 w-full select-none space-y-2"
    >
      {heading && (
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] uppercase tracking-[0.14em] text-slate-400 font-medium">
            {heading}
          </span>
          <span className="text-[10px] text-slate-500 tabular-nums">
            {buckets.includes('pending')
              ? `${pendingItems.length}/${totalCards}`
              : `${rightItems.length + wrongItems.length}/${totalCards}`}
          </span>
        </div>
      )}

      <div className="space-y-3">
        {buckets.map((key) => {
          const items = itemsByBucket[key];
          const theme = DECK_THEMES[key];
          const Icon = theme.icon;
          const isOpen = expandedBucket === key;
          const isPulsing = pulseState?.bucket === key;
          const sheetCount = Math.min(8, items.length);
          const step = 3.5;
          const baseY = 92;
          const topSheetY = baseY - Math.max(0, sheetCount - 1) * step;
          const centerStarY = (topSheetY - 40 + 4.5 + (topSheetY - 3.5)) / 2;

          return (
            <div key={key} className="relative space-y-1">
              {/* Pop-up +1 ao enviar ou receber carta */}
              {isPulsing && pulseState && (
                <div
                  key={`pop-${pulseState.id}`}
                  aria-hidden="true"
                  className={`fc-deck-badge-pop pointer-events-none absolute -top-2 right-3 z-30 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold shadow-lg ${theme.badgeCls}`}
                >
                  {key === 'pending' ? '→' : '+1'}
                </div>
              )}

              {/* Container do Baralho Deitado & Visto de Lado */}
              <div
                className={`group relative rounded-2xl border border-white/[0.06] bg-[#161922]/80 px-2 pt-2 pb-2 transition-colors hover:border-white/[0.14] ${
                  isPulsing ? 'fc-deck-absorb' : ''
                }`}
              >
                {/* Onda de energia neural quando o baralho recebe ou envia carta */}
                {isPulsing && pulseState && (
                  <div
                    key={`ripple-${pulseState.id}`}
                    aria-hidden="true"
                    className={`fc-synapse-ripple pointer-events-none absolute inset-0 rounded-2xl border-2 ${theme.rippleBorder}`}
                  />
                )}

                {/* Porta neural conectada ao baralho */}
                <span
                  ref={(el) => registerPortRef?.(key, el)}
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-[46%] -translate-y-1/2 z-30 w-4 h-4 rounded-full border flex items-center justify-center ${
                    theme.portRingCls
                  } ${
                    portSide === 'left-of-center' ? '-right-2' : '-left-2'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${theme.portDotCls}`} />
                </span>

                {/* Ilustração vetorial 3D do Baralho Deitado, Virado (verso pra cima) e Visto de Lado */}
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setExpandedBucket((prev) => (prev === key ? null : key))
                  }
                  className="w-full block cursor-pointer focus:outline-none"
                  title={`Ver cartas de ${theme.title}`}
                >
                  <svg
                    viewBox="0 0 240 106"
                    className="w-full h-auto overflow-visible transition-transform duration-300 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  >
                    {/* Sombra de apoio na mesa */}
                    <ellipse
                      cx="120"
                      cy="97"
                      rx="106"
                      ry="6.5"
                      fill="rgba(0, 0, 0, 0.55)"
                    />

                    {sheetCount === 0 ? (
                      /* Espaço vazio na mesa quando o baralho ainda está zerado */
                      <path
                        d={buildLyingCardSlabPath(88)}
                        fill="rgba(255, 255, 255, 0.025)"
                        stroke={theme.emptyStroke}
                        strokeWidth="1.5"
                        strokeDasharray="5 4"
                      />
                    ) : (
                      <>
                        {/* Camadas empilhadas vistas de lado (de baixo para cima) */}
                        {Array.from({ length: sheetCount }).map((_, idx) => {
                          const y = baseY - idx * step;
                          const isTop = idx === sheetCount - 1;
                          return (
                            <path
                              key={idx}
                              d={buildLyingCardSlabPath(y)}
                              fill={isTop ? theme.sheetFill : theme.sheetShade}
                              stroke="#11131a"
                              strokeWidth="1.65"
                              strokeLinejoin="round"
                            />
                          );
                        })}

                        {/* Verso colorido da carta de cima (virada para baixo e deitada) */}
                        <path
                          d={buildCardBackPanelPath(topSheetY)}
                          fill={theme.cardBackFill}
                        />

                        {/* Moldura interna delicada estilo baralho */}
                        <path
                          d={buildCardBackInnerFramePath(topSheetY)}
                          fill="none"
                          stroke={theme.cardBackStroke}
                          strokeWidth="1.15"
                          opacity="0.72"
                        />

                        {/* Estrela de 4 pontas + raios estelares em perspectiva plana */}
                        <g
                          transform={`translate(120, ${centerStarY.toFixed(
                            1
                          )}) scale(1, 0.56)`}
                          fill={theme.starFill}
                        >
                          {/* Estrela central */}
                          <path d="M 0 -16 C 3 -4 6 -2 19 0 C 6 2 3 4 0 16 C -3 4 -6 2 -19 0 C -6 -2 -3 -4 0 -16 Z" />
                          {/* Brilhos laterais esquerdos */}
                          <ellipse cx="-29" cy="-8" rx="5.5" ry="2.2" transform="rotate(-18 -29 -8)" />
                          <ellipse cx="-33" cy="0" rx="6.5" ry="2.2" />
                          <ellipse cx="-29" cy="8" rx="5.5" ry="2.2" transform="rotate(18 -29 8)" />
                          {/* Brilhos laterais direitos */}
                          <ellipse cx="29" cy="-8" rx="5.5" ry="2.2" transform="rotate(18 29 -8)" />
                          <ellipse cx="33" cy="0" rx="6.5" ry="2.2" />
                          <ellipse cx="29" cy="8" rx="5.5" ry="2.2" transform="rotate(-18 29 8)" />
                        </g>
                      </>
                    )}
                  </svg>
                </button>

                {/* Rodapé compacto do baralho: Título + Contador + Rejogar */}
                <div className="mt-1 flex items-center justify-between gap-1.5 px-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedBucket((prev) => (prev === key ? null : key))
                    }
                    className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left rounded-md px-1 py-0.5 hover:bg-white/[0.06] transition-colors"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Icon size={12} className="text-slate-300 shrink-0" />
                      <span className="text-[11.5px] font-medium text-white truncate">
                        {theme.title}
                      </span>
                      <ChevronDown
                        size={11}
                        className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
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
                      title="Rejogar apenas os erros"
                      className="shrink-0 px-2 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 border border-rose-400/40 text-[10px] font-medium flex items-center gap-1 transition-colors"
                    >
                      <Flame size={10} className="text-rose-300" />
                      <span>Rejogar</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Gaveta expansível opcional para inspecionar ou pular para uma carta */}
              {isOpen && (
                <div className="rounded-xl bg-[#141720]/95 border border-white/[0.08] p-2 space-y-1 max-h-28 overflow-y-auto custom-scrollbar shadow-xl">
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
                          className={`w-full text-left px-2 py-1 rounded-md text-[10.5px] flex items-center justify-between gap-1.5 transition-colors ${
                            isCurrent
                              ? 'bg-blue-500/20 border border-blue-400/40 text-white'
                              : 'hover:bg-white/[0.06] text-slate-300'
                          }`}
                        >
                          <span className="truncate">{item.card.front}</span>
                          {isCurrent && (
                            <span className="text-[8.5px] text-blue-300 shrink-0 font-medium">
                              Em jogo
                            </span>
                          )}
                        </button>
                      ) : (
                        <div
                          key={`${item.card.id}-${idx}`}
                          className="px-2 py-1 rounded-md text-[10.5px] text-slate-300 bg-white/[0.03] truncate"
                        >
                          {item.card.front}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
});

export default NeuralDeckPod;
