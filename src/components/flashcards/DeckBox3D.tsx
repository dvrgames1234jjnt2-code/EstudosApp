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
    frontBg: 'linear-gradient(155deg, #1b2842 0%, #121a2d 55%, #0d1322 100%)',
    sideBg: '#0c1322',
    bottomBg: '#0a0f1c',
    border: 'border-blue-400/35 group-hover:border-blue-400/70',
    accentLine: 'from-blue-500 via-sky-400 to-blue-600',
    glowColor: 'rgba(96, 165, 250, 0.22)',
    emblemCls: 'text-blue-300 border-blue-400/30 bg-blue-500/15',
  },
  {
    frontBg: 'linear-gradient(155deg, #1a2438 0%, #121826 55%, #0e131e 100%)',
    sideBg: '#0b101b',
    bottomBg: '#090d16',
    border: 'border-sky-400/30 group-hover:border-sky-400/65',
    accentLine: 'from-sky-400 via-blue-500 to-indigo-500',
    glowColor: 'rgba(56, 189, 248, 0.2)',
    emblemCls: 'text-sky-300 border-sky-400/30 bg-sky-500/15',
  },
  {
    frontBg: 'linear-gradient(155deg, #1d2332 0%, #141822 55%, #0f121a 100%)',
    sideBg: '#0d1017',
    bottomBg: '#0a0c12',
    border: 'border-blue-300/25 group-hover:border-blue-400/60',
    accentLine: 'from-blue-600 via-blue-400 to-cyan-400',
    glowColor: 'rgba(59, 130, 246, 0.2)',
    emblemCls: 'text-blue-200 border-blue-300/25 bg-blue-400/12',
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
      const ry = ((px - 0.5) * 15 - 6).toFixed(2);
      const rx = ((0.5 - py) * 10 + 2).toFixed(2);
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
    el.style.setProperty('--box-ry', '-7deg');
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

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir baralho ${deckName}, ${cardCount} cartas`}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="group relative w-full pt-8 pb-3 px-2 cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60 rounded-2xl fc-deck-enter"
      style={{
        perspective: '1250px',
        WebkitPerspective: '1250px',
        animationDelay: `${Math.min(index * 45, 240)}ms`,
        touchAction: 'manipulation',
      }}
    >
      {/* Sombra de apoio da caixinha no plano */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-7 bottom-2 h-5 rounded-full bg-black/75 blur-md transition-all duration-300 group-hover:scale-x-105 group-hover:bg-blue-950/60"
      />

      {/* Conjunto 3D da Caixinha + Cartas Empilhadas */}
      <div
        ref={stageRef}
        className="relative mx-auto w-full max-w-[260px] h-[208px] transition-transform duration-300 ease-out group-hover:-translate-y-1.5"
        style={{
          transformStyle: 'preserve-3d',
          WebkitTransformStyle: 'preserve-3d',
          transform:
            'rotateX(var(--box-rx, 2deg)) rotateY(var(--box-ry, -7deg))',
        }}
      >
        {/* ── Parede traseira interna da caixinha (recuo onde ficam as cartas) ── */}
        <div
          aria-hidden="true"
          className="absolute inset-x-1 top-2 bottom-0 rounded-xl bg-[#0a0d14] border border-white/[0.08]"
          style={{
            transform: 'translateZ(-18px)',
            boxShadow: 'inset 0 10px 24px rgba(0, 0, 0, 0.8)',
          }}
        />

        {/* ── Aba superior aberta da caixinha (tuck flap atrás das cartas) ── */}
        <div
          aria-hidden="true"
          className="absolute inset-x-4 -top-2.5 h-6 rounded-t-xl border border-b-0 border-blue-400/20 bg-[#131b2c] transition-transform duration-300 origin-bottom group-hover:-translate-y-1"
          style={{
            transform: 'translateZ(-18px) rotateX(22deg)',
          }}
        />

        {/* ── LATERAL DIREITA 3D DA CAIXINHA (espessura real com bordas das cartas) ── */}
        <div
          aria-hidden="true"
          className="absolute top-2 bottom-0 right-1 w-[20px] rounded-r-md border border-l-0 border-white/[0.09] overflow-hidden"
          style={{
            backgroundColor: variant.sideBg,
            transformOrigin: 'right center',
            transform: 'rotateY(84deg) translateZ(1px)',
          }}
        >
          {/* Filetes claros imitando borda das cartas empilhadas dentro da caixa */}
          <div className="h-full w-full flex flex-col justify-between py-3 px-1 opacity-45">
            <div className="h-full w-full bg-[repeating-linear-gradient(90deg,rgba(226,232,240,0.38)_0px,rgba(226,232,240,0.38)_1px,transparent_1px,transparent_3px)]" />
          </div>
        </div>

        {/* ── BASE INFERIOR 3D DA CAIXINHA ── */}
        <div
          aria-hidden="true"
          className="absolute inset-x-1 bottom-0 h-[18px] rounded-b-lg border border-white/[0.07]"
          style={{
            backgroundColor: variant.bottomBg,
            transformOrigin: 'bottom center',
            transform: 'rotateX(-86deg) translateZ(1px)',
          }}
        />

        {/* ── CARTAS DO BARALHO EMPILHADAS DENTRO DA CAIXINHA (animam no hover!) ── */}
        {stackLayers >= 3 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-0 bottom-5 rounded-xl bg-[#272e3d] border border-white/[0.16] shadow-md transition-transform duration-500 ease-[cubic-bezier(0.22,1.24,0.36,1)] origin-bottom group-hover:-translate-y-5 group-hover:-translate-x-2.5 group-hover:-rotate-[9deg]"
            style={{
              transform: 'translateZ(-12px) translateY(-10px) rotate(-3.5deg)',
            }}
          >
            <div className="h-[2px] w-full bg-blue-400/50 rounded-t-xl" />
          </div>
        )}

        {stackLayers >= 2 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3.5 top-0 bottom-4 rounded-xl bg-[#2c3446] border border-white/[0.2] shadow-md transition-transform duration-500 ease-[cubic-bezier(0.22,1.24,0.36,1)] origin-bottom group-hover:-translate-y-6 group-hover:translate-x-2.5 group-hover:rotate-[8deg]"
            style={{
              transform: 'translateZ(-8px) translateY(-12px) rotate(3deg)',
            }}
          >
            <div className="h-[2px] w-full bg-sky-400/60 rounded-t-xl" />
          </div>
        )}

        {stackLayers >= 1 && (
          <div
            aria-hidden="true"
            className="fc-deck-peek-float pointer-events-none absolute inset-x-3 top-0 bottom-3 rounded-xl bg-[#212734] border border-blue-300/30 shadow-lg transition-transform duration-500 ease-[cubic-bezier(0.22,1.24,0.36,1)] group-hover:-translate-y-8"
            style={{
              transform: 'translateZ(-4px) translateY(-14px)',
            }}
          >
            <div className="h-[3px] w-full bg-gradient-to-r from-blue-500 via-sky-400 to-emerald-400 rounded-t-xl" />
            <div className="px-3 pt-2 flex items-center justify-between gap-2">
              <span className="text-[8.5px] uppercase tracking-[0.14em] text-blue-300/80 font-medium">
                Flashcards
              </span>
              <span className="text-[8.5px] font-mono text-slate-400 tabular-nums">
                {cardCount}x
              </span>
            </div>
            {previewFront && (
              <p className="px-3 pt-1 text-[10px] text-slate-300/70 font-light truncate">
                {previewFront}
              </p>
            )}
          </div>
        )}

        {/* ── FACE FRONTAL DA CAIXINHA (com recorte curvo em U no topo e NOME DO DECK na frente!) ── */}
        <div
          className={`absolute inset-x-1 top-5 bottom-0 rounded-xl border ${variant.border} flex flex-col justify-between overflow-hidden transition-colors duration-200`}
          style={{
            transform: 'translateZ(6px)',
            background: variant.frontBg,
            boxShadow:
              '0 22px 40px -16px rgba(0, 0, 0, 0.88), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
            WebkitMaskImage:
              'radial-gradient(circle 22px at 50% 0px, transparent 21px, black 22px)',
            maskImage:
              'radial-gradient(circle 22px at 50% 0px, transparent 21px, black 22px)',
          }}
        >
          {/* Brilho dinâmico seguindo o cursor */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-200 opacity-75 group-hover:opacity-100"
            style={{
              backgroundImage: `radial-gradient(210px circle at var(--box-gx, 50%) var(--box-gy, 28%), ${variant.glowColor}, transparent 70%)`,
            }}
          />

          {/* Filete metálico superior */}
          <div
            aria-hidden="true"
            className={`absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r ${variant.accentLine}`}
          />

          {/* Cabeçalho discreto da caixinha */}
          <div className="relative z-10 px-3.5 pt-3 flex items-center justify-between gap-2 text-[9.5px] uppercase tracking-[0.14em] text-slate-400">
            <span className="truncate text-blue-300/85 font-medium">
              {isOwnGroup ? 'Deck Direto' : 'Baralho'}
            </span>
            {subdeckCount > 0 && (
              <span className="text-slate-400 tabular-nums shrink-0">
                +{subdeckCount} sub
              </span>
            )}
          </div>

          {/* CENTRO DA CAIXINHA: Emblema + NOME DO DECK NA FRENTE */}
          <div className="relative z-10 px-4 flex-1 flex flex-col items-center justify-center text-center gap-2">
            <div
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-transform duration-300 group-hover:scale-110 ${variant.emblemCls}`}
            >
              <Layers size={15} />
            </div>

            <div className="space-y-1 max-w-full">
              <h4 className="text-sm sm:text-[15px] font-medium tracking-tight text-white leading-snug line-clamp-2 break-words">
                {deckName}
              </h4>
              {description && (
                <p className="text-[11px] text-slate-400 font-light line-clamp-1">
                  {description}
                </p>
              )}
            </div>
          </div>

          {/* Rótulo inferior da caixinha: Cartas + Indicadores v2.0 */}
          <div className="relative z-10 px-3.5 pb-3 pt-2 border-t border-white/[0.06] bg-black/25 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="text-slate-200 font-medium">
                {cardCount} {cardCount === 1 ? 'carta' : 'cartas'}
              </span>
              {v2Counts ? (
                <div className="flex items-center gap-1.5 text-[10px]">
                  {v2Counts.graves > 0 && (
                    <span className="text-rose-300 font-medium">{v2Counts.graves} grave</span>
                  )}
                  {v2Counts.critico > 0 && (
                    <span className="text-rose-300/90">{v2Counts.critico} crít</span>
                  )}
                  {v2Counts.fraco > 0 && (
                    <span className="text-amber-300/90">{v2Counts.fraco} frac</span>
                  )}
                  {v2Counts.estavel + v2Counts.dominado > 0 && (
                    <span className="text-emerald-300/90">
                      {v2Counts.estavel + v2Counts.dominado} ok
                    </span>
                  )}
                  {v2Counts.critico === 0 &&
                    v2Counts.fraco === 0 &&
                    v2Counts.estavel + v2Counts.dominado === 0 && (
                      <span className="text-slate-400">{v2Counts.semAvaliacao} s/ aval</span>
                    )}
                </div>
              ) : (
                <span
                  className={
                    isCompleted
                      ? 'text-emerald-300 font-medium'
                      : errorCardsCount > 0
                      ? 'text-rose-300/90'
                      : staleCount > 0 || unseenCount > 0
                      ? 'text-amber-300/90'
                      : 'text-blue-300/90'
                  }
                >
                  {isCompleted
                    ? '100% consolidado'
                    : errorCardsCount > 0
                    ? `${errorCardsCount} c/ erros`
                    : staleCount > 0
                    ? `${staleCount} +7d sem ver`
                    : unseenCount > 0
                    ? `${unseenCount} nunca vistos`
                    : `${masteryPct}% consolidado`}
                </span>
              )}
            </div>

            <div className="h-1 bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-500 ${
                  isCompleted
                    ? 'bg-emerald-400'
                    : 'bg-gradient-to-r from-blue-500 to-sky-400'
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
