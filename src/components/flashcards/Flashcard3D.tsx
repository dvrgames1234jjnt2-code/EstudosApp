'use client';

import React, { memo, useCallback, useRef } from 'react';

export interface Flashcard3DProps {
  /** Conteúdo da pergunta (face frontal) */
  front: React.ReactNode;
  /** Conteúdo da resposta (face traseira) */
  back: React.ReactNode;
  /** Estado de rotação: false = frente (pergunta), true = verso (resposta) */
  flipped: boolean;
  /** Callback acionado ao clicar ou tocar no cartão */
  onFlip?: (nextFlipped: boolean) => void;
  /** Rótulo discreto superior na frente (opcional) */
  frontLabel?: string;
  /** Rótulo discreto superior no verso (opcional) */
  backLabel?: string;
  /** Dica discreta inferior na frente (opcional) */
  hint?: string;
  /** Trecho de dica progressiva revelada na frente (opcional) */
  clueText?: string;
  /** Indicador de índice no canto superior direito (ex.: "01 / 12") */
  cardCounter?: string;
  /** Rótulo de status discreto (ex.: "Dominado") */
  statusLabel?: string;
  /** Tom semântico do status */
  statusTone?: 'neutral' | 'learning' | 'reviewing' | 'mastered';
  /** Profundidade visual de cartas empilhadas atrás (0, 1 ou 2) */
  stackDepth?: 0 | 1 | 2;
  /** Modo compacto para cartões retangulares na grade */
  compact?: boolean;
  /** Escala visual opcional (sm, md ou lg) */
  size?: 'sm' | 'md' | 'lg';
  /** Desativa interação temporariamente */
  disabled?: boolean;
  /** Classes adicionais para dimensionamento externo */
  className?: string;
  /** Descrição acessível personalizada */
  ariaLabel?: string;
}

const STATUS_DOT_MAP: Record<NonNullable<Flashcard3DProps['statusTone']>, string> = {
  neutral: 'text-slate-400',
  learning: 'text-amber-300',
  reviewing: 'text-blue-300',
  mastered: 'text-emerald-300',
};

const Flashcard3D = memo(function Flashcard3D({
  front,
  back,
  flipped,
  onFlip,
  frontLabel,
  backLabel,
  hint = 'Toque para virar',
  clueText,
  cardCounter,
  statusLabel,
  statusTone = 'neutral',
  stackDepth = 0,
  compact = false,
  size,
  disabled = false,
  className = '',
  ariaLabel,
}: Flashcard3DProps) {
  const resolvedSize = size ?? (compact ? 'sm' : 'lg');
  const tiltRef = useRef<HTMLDivElement>(null);

  const handleToggle = useCallback(() => {
    if (disabled) return;
    onFlip?.(!flipped);
  }, [disabled, flipped, onFlip]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onFlip?.(!flipped);
      }
    },
    [disabled, flipped, onFlip]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || e.pointerType !== 'mouse') return;
      if (
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }
      const el = tiltRef.current;
      if (!el) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const maxTilt = compact ? 5.5 : 4.5;
      const tiltY = ((px - 0.5) * 2 * maxTilt).toFixed(2);
      const tiltX = ((0.5 - py) * 2 * maxTilt).toFixed(2);
      el.style.setProperty('--tilt-x', `${tiltX}deg`);
      el.style.setProperty('--tilt-y', `${tiltY}deg`);
      el.style.setProperty('--glow-x', `${Math.round(px * 100)}%`);
      el.style.setProperty('--glow-y', `${Math.round(py * 100)}%`);
    },
    [compact, disabled]
  );

  const handlePointerLeave = useCallback(() => {
    const el = tiltRef.current;
    if (!el) return;
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
    el.style.setProperty('--glow-x', '50%');
    el.style.setProperty('--glow-y', '15%');
  }, []);

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-pressed={flipped}
      aria-disabled={disabled}
      aria-label={
        ariaLabel ||
        (flipped
          ? 'Flashcard mostrando resposta. Toque para voltar à pergunta.'
          : 'Flashcard mostrando pergunta. Toque para ver a resposta.')
      }
      onClick={handleToggle}
      onKeyDown={handleKeyDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`group relative w-full select-none outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60 rounded-2xl ${
        disabled ? 'cursor-default opacity-80' : 'cursor-pointer'
      } ${className}`}
      style={{
        perspective: '1500px',
        WebkitPerspective: '1500px',
        touchAction: 'manipulation',
      }}
    >
      {/* Cartas empilhadas no fundo (efeito baralho 3D retangular) */}
      {stackDepth >= 2 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-2xl bg-[#181b22] border border-white/[0.06] transition-transform duration-300 group-hover:translate-x-2.5 group-hover:translate-y-2.5"
          style={{
            transform: 'translate3d(10px, 11px, -28px) rotateZ(1.6deg)',
            boxShadow: '0 14px 30px -14px rgba(0, 0, 0, 0.7)',
          }}
        />
      )}
      {stackDepth >= 1 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-2xl bg-[#1b1f27] border border-white/[0.07] transition-transform duration-300 group-hover:translate-x-1.5 group-hover:translate-y-1.5"
          style={{
            transform: 'translate3d(5px, 5px, -14px) rotateZ(0.8deg)',
            boxShadow: '0 12px 24px -12px rgba(0, 0, 0, 0.65)',
          }}
        />
      )}

      {/* Wrapper de inclinação 3D magnética (segue o ponteiro sem re-render) */}
      <div
        ref={tiltRef}
        className="relative w-full h-full"
        style={{
          transformStyle: 'preserve-3d',
          WebkitTransformStyle: 'preserve-3d',
          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          transform:
            'rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg))',
        }}
      >
        {/* Container 3D rotativo principal (Giro 180° estilo carta de jogo) */}
        <div
          className={`flashcard-3d-inner relative w-full h-full ${
            resolvedSize === 'sm'
              ? 'min-h-[165px]'
              : resolvedSize === 'md'
              ? 'min-h-[195px] sm:min-h-[215px]'
              : 'min-h-[260px] sm:min-h-[320px]'
          }`}
          style={{
            transformStyle: 'preserve-3d',
            WebkitTransformStyle: 'preserve-3d',
            transition: 'transform 540ms cubic-bezier(0.22, 1.14, 0.36, 1)',
            transform: flipped
              ? 'rotateY(180deg) translateZ(4px)'
              : 'rotateY(0deg) translateZ(4px)',
            willChange: 'transform',
          }}
        >
          {/* ── FACE FRONTAL (PERGUNTA) ── */}
          <div
            aria-hidden={flipped}
            className={`absolute inset-0 rounded-2xl bg-[#20232a] border border-white/[0.1] group-hover:border-blue-400/40 flex flex-col justify-between overflow-hidden transition-colors duration-200 ${
              resolvedSize === 'sm'
                ? 'p-3.5'
                : resolvedSize === 'md'
                ? 'p-4 sm:p-5'
                : 'p-5 sm:p-8'
            } ${flipped ? 'pointer-events-none' : 'pointer-events-auto'}`}
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(0deg) translateZ(2px)',
              boxShadow:
                '0 24px 48px -20px rgba(0, 0, 0, 0.85), 0 6px 16px -6px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
              backgroundImage:
                'radial-gradient(240px circle at var(--glow-x, 50%) var(--glow-y, 15%), rgba(96, 165, 250, 0.11), transparent 70%)',
            }}
          >
            {/* Filete azul superior estilo carta tátil */}
            <div
              aria-hidden="true"
              className="absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r from-blue-600 via-blue-400 to-sky-400 opacity-85"
            />

            {/* Cabeçalho discreto da carta */}
            <div className="shrink-0 flex items-center justify-between gap-2 min-h-[18px] pt-0.5">
              <span className="text-[10.5px] font-medium tracking-[0.12em] uppercase text-blue-300/90 truncate">
                {frontLabel || 'Pergunta'}
              </span>

              <div className="flex items-center gap-2 shrink-0">
                {statusLabel && (
                  <span className={`text-[10.5px] font-medium ${STATUS_DOT_MAP[statusTone]}`}>
                    {statusLabel}
                  </span>
                )}
                {cardCounter && (
                  <span className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                    {cardCounter}
                  </span>
                )}
              </div>
            </div>

            {/* Pergunta centralizada com scroll seguro */}
            <div
              className={`flex-1 min-h-0 flex flex-col items-center justify-center overflow-y-auto custom-scrollbar ${
                resolvedSize === 'sm'
                  ? 'py-1.5 px-0.5'
                  : resolvedSize === 'md'
                  ? 'py-2 px-1'
                  : 'py-3 px-2'
              }`}
              onWheel={(e) => e.stopPropagation()}
            >
              {typeof front === 'string' ? (
                <p
                  className={`${
                    resolvedSize === 'sm'
                      ? 'text-xs sm:text-sm leading-relaxed'
                      : resolvedSize === 'md'
                      ? 'text-base sm:text-lg leading-relaxed'
                      : 'text-lg sm:text-2xl md:text-[25px] leading-relaxed'
                  } font-light tracking-[0.005em] text-slate-100 text-center max-w-xl break-words whitespace-pre-wrap`}
                >
                  {front}
                </p>
              ) : (
                <div className="w-full text-center text-slate-100">{front}</div>
              )}

              {clueText && (
                <div className="mt-3 max-w-md w-full rounded-xl bg-blue-500/[0.1] border border-blue-400/25 px-3 py-2 text-center">
                  <span className="block text-[9.5px] uppercase tracking-[0.14em] text-blue-300 mb-0.5">
                    Dica
                  </span>
                  <p className="text-xs text-blue-100/90 font-light break-words">
                    {clueText}
                  </p>
                </div>
              )}
            </div>

            {/* Dica discreta inferior */}
            <div className="shrink-0 min-h-[16px] flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
              <span className="truncate">{hint}</span>
              <span className="font-mono text-slate-600 group-hover:text-blue-400 transition-colors shrink-0">
                ↻ Virar
              </span>
            </div>
          </div>

          {/* ── FACE TRASEIRA (RESPOSTA) ── */}
          <div
            aria-hidden={!flipped}
            className={`absolute inset-0 rounded-2xl bg-[#18212d] border border-blue-400/30 group-hover:border-blue-400/50 flex flex-col justify-between overflow-hidden transition-colors duration-200 ${
              resolvedSize === 'sm'
                ? 'p-3.5'
                : resolvedSize === 'md'
                ? 'p-4 sm:p-5'
                : 'p-5 sm:p-8'
            } ${flipped ? 'pointer-events-auto' : 'pointer-events-none'}`}
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: 'rotateY(180deg) translateZ(2px)',
              boxShadow:
                '0 24px 48px -20px rgba(0, 0, 0, 0.88), 0 6px 16px -6px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(147, 197, 253, 0.14)',
              backgroundImage:
                'radial-gradient(240px circle at var(--glow-x, 50%) var(--glow-y, 15%), rgba(52, 211, 153, 0.11), transparent 70%)',
            }}
          >
            {/* Filete esmeralda/azul superior no verso */}
            <div
              aria-hidden="true"
              className="absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r from-emerald-400 via-blue-400 to-blue-600 opacity-90"
            />

            <div className="shrink-0 flex items-center justify-between gap-2 min-h-[18px] pt-0.5">
              <span className="text-[10.5px] font-medium tracking-[0.12em] uppercase text-emerald-300/90 truncate">
                {backLabel || 'Resposta'}
              </span>

              {cardCounter && (
                <span className="text-[10.5px] font-mono text-slate-400 tabular-nums shrink-0">
                  {cardCounter}
                </span>
              )}
            </div>

            {/* Resposta centralizada com scroll seguro */}
            <div
              className={`flex-1 min-h-0 flex items-center justify-center overflow-y-auto custom-scrollbar ${
                resolvedSize === 'sm'
                  ? 'py-1.5 px-0.5'
                  : resolvedSize === 'md'
                  ? 'py-2 px-1'
                  : 'py-3 px-2'
              }`}
              onWheel={(e) => e.stopPropagation()}
            >
              {typeof back === 'string' ? (
                <p
                  className={`${
                    resolvedSize === 'sm'
                      ? 'text-xs sm:text-sm leading-relaxed'
                      : resolvedSize === 'md'
                      ? 'text-base sm:text-lg leading-relaxed'
                      : 'text-lg sm:text-2xl md:text-[25px] leading-relaxed'
                  } font-light tracking-[0.005em] text-white text-center max-w-xl break-words whitespace-pre-wrap`}
                >
                  {back}
                </p>
              ) : (
                <div className="w-full text-center text-white">{back}</div>
              )}
            </div>

            <div className="shrink-0 min-h-[16px] flex items-center justify-between gap-2 text-[10.5px] text-slate-400/80">
              <span className="truncate">Toque para voltar à pergunta</span>
              <span className="font-mono text-emerald-400/80 shrink-0">↺ Frente</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export default Flashcard3D;
