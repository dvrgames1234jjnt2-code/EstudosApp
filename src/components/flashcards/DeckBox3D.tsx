'use client';

import React, { memo, useCallback, useRef } from 'react';
import { Layers } from 'lucide-react';

export interface DeckBox3DProps {
  deckName: string;
  description?: string;
  cardCount: number;
  masteredCount: number;
  unseenCount?: number;
  staleCount?: number;
  errorCardsCount?: number;
  subdeckCount?: number;
  previewFront?: string;
  isOwnGroup?: boolean;
  index?: number;
  v2Counts?: {
    critico: number;
    fraco: number;
    estavel: number;
    dominado: number;
    semAvaliacao: number;
    graves: number;
  };
  onOpen: () => void;
}

const BOX_VARIANTS = [
  {
    frontBg: 'linear-gradient(160deg, #252A33 0%, #1C2027 60%, #171A20 100%)',
    sideBg: '#13161C',
    bottomBg: '#101218',
    border: 'border-white/[0.1] group-hover:border-[#6E8EAE]/50',
    accentLine: 'bg-[#5E84AD]',
    glowColor: 'rgba(148, 163, 184, 0.06)',
    emblemCls: 'text-[#8EB0D3] border-white/[0.1] bg-[#282E3A]',
  },
  {
    frontBg: 'linear-gradient(160deg, #242931 0%, #1C2027 60%, #171A20 100%)',
    sideBg: '#13161C',
    bottomBg: '#101218',
    border: 'border-white/[0.1] group-hover:border-[#8E764E]/50',
    accentLine: 'bg-[#9E8458]',
    glowColor: 'rgba(191, 169, 136, 0.06)',
    emblemCls: 'text-[#C7B08D] border-white/[0.1] bg-[#2C2820]',
  },
  {
    frontBg: 'linear-gradient(160deg, #252931 0%, #1E2128 60%, #181A20 100%)',
    sideBg: '#14171C',
    bottomBg: '#101217',
    border: 'border-white/[0.1] group-hover:border-white/[0.22]',
    accentLine: 'bg-[#6F7989]',
    glowColor: 'rgba(148, 163, 184, 0.06)',
    emblemCls: 'text-[#C6CDD8] border-white/[0.1] bg-[#2B3039]',
  },
] as const;

const DeckBox3D = memo(function DeckBox3D({
  deckName,
  description,
  cardCount,
  masteredCount,
  unseenCount = 0,
  staleCount = 0,
  errorCardsCount = 0,
  subdeckCount = 0,
  previewFront,
  isOwnGroup = false,
  index = 0,
  v2Counts,
  onOpen,
}: DeckBox3DProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const variant = BOX_VARIANTS[index % BOX_VARIANTS.length];
  const masteryPct =
    cardCount > 0 ? Math.round((masteredCount / cardCount) * 100) : 0;
  const isCompleted = cardCount > 0 && masteredCount === cardCount;

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'mouse') return;
      if (
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }
      const el = stageRef.current;
      if (!el) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const ry = ((px - 0.5) * 12 - 5).toFixed(2);
      const rx = ((0.5 - py) * 8 + 2).toFixed(2);
      el.style.setProperty('--box-rx', `${rx}deg`);
      el.style.setProperty('--box-ry', `${ry}deg`);
      el.style.setProperty('--box-gx', `${Math.round(px * 100)}%`);
      el.style.setProperty('--box-gy', `${Math.round(py * 100)}%`);
    },
    []
  );

  const handlePointerLeave = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty('--box-rx', '2deg');
    el.style.setProperty('--box-ry', '-5deg');
    el.style.setProperty('--box-gx', '50%');
    el.style.setProperty('--box-gy', '28%');
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onOpen();
      }
    },
    [onOpen]
  );

  const stackLayers = Math.min(3, Math.max(cardCount > 0 ? 1 : 0, Math.ceil(cardCount / 3)));

  // Progressive disclosure: show only the single most meaningful secondary status text
  const statusLabel = (() => {
    if (v2Counts) {
      if (v2Counts.graves > 0) return { text: `${v2Counts.graves} grave${v2Counts.graves > 1 ? 's' : ''}`, tone: 'text-[#C98E94]' };
      if (v2Counts.critico > 0) return { text: `${v2Counts.critico} crítica${v2Counts.critico > 1 ? 's' : ''}`, tone: 'text-[#C98E94]' };
      if (v2Counts.fraco > 0) return { text: `${v2Counts.fraco} fraca${v2Counts.fraco > 1 ? 's' : ''}`, tone: 'text-[#C8AD7D]' };
      if (v2Counts.estavel + v2Counts.dominado > 0) return { text: `${masteryPct}% consolidado`, tone: 'text-[#8BB8A1]' };
      return { text: `${v2Counts.semAvaliacao} sem avaliação`, tone: 'text-[#8D96A5]' };
    }
    if (isCompleted) return { text: '100% consolidado', tone: 'text-[#8BB8A1]' };
    if (errorCardsCount > 0) return { text: `${errorCardsCount} c/ erros`, tone: 'text-[#C98E94]' };
    if (staleCount > 0) return { text: `${staleCount} +7d sem ver`, tone: 'text-[#C8AD7D]' };
    if (unseenCount > 0) return { text: `${unseenCount} nunca vistas`, tone: 'text-[#8D96A5]' };
    return { text: `${masteryPct}% consolidado`, tone: 'text-[#8EB0D3]' };
  })();

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir baralho ${deckName}, ${cardCount} ${cardCount === 1 ? 'carta' : 'cartas'}, ${statusLabel.text}`}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="group relative w-full pt-7 pb-2 px-1 cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 rounded-xl fc-deck-enter"
      style={{
        perspective: '1250px',
        WebkitPerspective: '1250px',
        animationDelay: `${Math.min(index * 40, 200)}ms`,
        touchAction: 'manipulation',
      }}
    >
      {/* Sombra sutil de apoio */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-7 bottom-1.5 h-4 rounded-full bg-black/55 blur-md transition-transform duration-300 group-hover:scale-x-105"
      />

      {/* Conjunto 3D */}
      <div
        ref={stageRef}
        className="relative mx-auto w-full max-w-[260px] h-[196px] transition-transform duration-300 ease-out group-hover:-translate-y-1"
        style={{
          transformStyle: 'preserve-3d',
          WebkitTransformStyle: 'preserve-3d',
          transform: 'rotateX(var(--box-rx, 2deg)) rotateY(var(--box-ry, -5deg))',
        }}
      >
        {/* Parede traseira interna */}
        <div
          aria-hidden="true"
          className="absolute inset-x-1 top-2 bottom-0 rounded-xl bg-[#101217] border border-white/[0.06]"
          style={{
            transform: 'translateZ(-18px)',
            boxShadow: 'inset 0 8px 20px rgba(0, 0, 0, 0.7)',
          }}
        />

        {/* Aba superior */}
        <div
          aria-hidden="true"
          className="absolute inset-x-4 -top-2 h-5 rounded-t-lg border border-b-0 border-white/[0.09] bg-[#1C2029] transition-transform duration-300 origin-bottom group-hover:-translate-y-0.5"
          style={{
            transform: 'translateZ(-18px) rotateX(22deg)',
          }}
        />

        {/* Lateral direita 3D */}
        <div
          aria-hidden="true"
          className="absolute top-2 bottom-0 right-1 w-[18px] rounded-r-md border border-l-0 border-white/[0.08] overflow-hidden"
          style={{
            backgroundColor: variant.sideBg,
            transformOrigin: 'right center',
            transform: 'rotateY(84deg) translateZ(1px)',
          }}
        >
          <div className="h-full w-full flex flex-col justify-between py-3 px-1 opacity-40">
            <div className="h-full w-full bg-[repeating-linear-gradient(90deg,rgba(203,213,225,0.32)_0px,rgba(203,213,225,0.32)_1px,transparent_1px,transparent_3px)]" />
          </div>
        </div>

        {/* Base inferior 3D */}
        <div
          aria-hidden="true"
          className="absolute inset-x-1 bottom-0 h-[16px] rounded-b-lg border border-white/[0.06]"
          style={{
            backgroundColor: variant.bottomBg,
            transformOrigin: 'bottom center',
            transform: 'rotateX(-86deg) translateZ(1px)',
          }}
        />

        {/* Cartas empilhadas */}
        {stackLayers >= 3 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-0 bottom-5 rounded-xl bg-[#2A2F3A] border border-white/[0.12] transition-transform duration-400 ease-[cubic-bezier(0.22,1.2,0.36,1)] origin-bottom group-hover:-translate-y-4 group-hover:-translate-x-2 group-hover:-rotate-[7deg]"
            style={{
              transform: 'translateZ(-12px) translateY(-9px) rotate(-3deg)',
            }}
          />
        )}

        {stackLayers >= 2 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3.5 top-0 bottom-4 rounded-xl bg-[#2F3542] border border-white/[0.14] transition-transform duration-400 ease-[cubic-bezier(0.22,1.2,0.36,1)] origin-bottom group-hover:-translate-y-5 group-hover:translate-x-2 group-hover:rotate-[6deg]"
            style={{
              transform: 'translateZ(-8px) translateY(-11px) rotate(2.5deg)',
            }}
          />
        )}

        {stackLayers >= 1 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-0 bottom-3 rounded-xl bg-[#262B36] border border-white/[0.16] transition-transform duration-400 ease-[cubic-bezier(0.22,1.2,0.36,1)] group-hover:-translate-y-6"
            style={{
              transform: 'translateZ(-4px) translateY(-12px)',
            }}
          >
            <div className="h-[2px] w-full bg-white/[0.22] rounded-t-xl" />
            {previewFront && (
              <p className="px-3 pt-2 text-[10px] text-[#9AA5B4] truncate">
                {previewFront}
              </p>
            )}
          </div>
        )}

        {/* Face frontal fosca e legível */}
        <div
          className={`absolute inset-x-1 top-4 bottom-0 rounded-xl border ${variant.border} flex flex-col justify-between overflow-hidden transition-colors duration-200`}
          style={{
            transform: 'translateZ(6px)',
            background: variant.frontBg,
            boxShadow:
              '0 18px 34px -14px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
            WebkitMaskImage:
              'radial-gradient(circle 20px at 50% 0px, transparent 19px, black 20px)',
            maskImage:
              'radial-gradient(circle 20px at 50% 0px, transparent 19px, black 20px)',
          }}
        >
          {/* Reflexo sutil */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-200 opacity-60 group-hover:opacity-100"
            style={{
              backgroundImage: `radial-gradient(200px circle at var(--box-gx, 50%) var(--box-gy, 28%), ${variant.glowColor}, transparent 70%)`,
            }}
          />

          {/* Linha superior sólida e fosca */}
          <div
            aria-hidden="true"
            className={`absolute top-0 inset-x-0 h-[2px] ${variant.accentLine}`}
          />

          {/* Rótulo quieto sem gritarias */}
          <div className="relative z-10 px-3.5 pt-3 flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4]">
            <span className="truncate">
              {isOwnGroup ? 'Deck direto' : subdeckCount > 0 ? `Pasta · ${subdeckCount} sub` : 'Baralho'}
            </span>
          </div>

          {/* Título principal — hierarquia imediata */}
          <div className="relative z-10 px-4 flex-1 flex flex-col items-center justify-center text-center gap-2">
            <div
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${variant.emblemCls}`}
            >
              <Layers size={15} strokeWidth={1.7} />
            </div>

            <div className="space-y-0.5 max-w-full">
              <h3 className="text-[15px] font-semibold tracking-tight text-[#F1F5F9] leading-snug line-clamp-2 break-words">
                {deckName}
              </h3>
              {description && (
                <p className="text-[11px] text-[#9AA5B4] line-clamp-1">
                  {description}
                </p>
              )}
            </div>
          </div>

          {/* Base informativa: limpa e tabular */}
          <div className="relative z-10 px-3.5 pb-3 pt-2 border-t border-white/[0.07] bg-black/20 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
              <span className="text-[#E2E8F0] font-medium shrink-0">
                {cardCount} {cardCount === 1 ? 'carta' : 'cartas'}
              </span>
              <span className={`truncate ${statusLabel.tone}`}>
                {statusLabel.text}
              </span>
            </div>

            <div className="h-1 bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${
                  isCompleted ? 'bg-[#5C8A73]' : 'bg-[#5E84AD]'
                }`}
                style={{ width: `${masteryPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export default DeckBox3D;
