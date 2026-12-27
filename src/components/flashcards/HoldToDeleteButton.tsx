'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';

interface HoldToDeleteButtonProps {
  /** Tempo em ms para carregar 100% (padrão: 900ms) */
  holdMs?: number;
  /** Chamado quando a barra termina de carregar — abre a confirmação final */
  onComplete: () => void;
  /** Rótulo de acessibilidade */
  ariaLabel?: string;
  /** Texto exibido no tooltip */
  title?: string;
  /** Variante compacta (ícone em linha de árvore) ou com texto */
  variant?: 'icon' | 'compact';
  label?: string;
  className?: string;
  stopPropagation?: boolean;
}

/**
 * Botão "segure para carregar": ao manter pressionado, preenche uma barra/anel
 * de progresso e, ao atingir 100%, chama `onComplete()` para pedir confirmação final.
 */
export default function HoldToDeleteButton({
  holdMs = 900,
  onComplete,
  ariaLabel = 'Segure para excluir',
  title = 'Segure para excluir',
  variant = 'icon',
  label = 'Excluir',
  className = '',
  stopPropagation = true,
}: HoldToDeleteButtonProps) {
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);
  const hintTimerRef = useRef<number | null>(null);

  const cancelTimers = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelTimers();
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
    };
  }, [cancelTimers]);

  const stopHold = useCallback(
    (showTapHint = false) => {
      cancelTimers();
      const wasCompleted = completedRef.current;
      const elapsed = Date.now() - startTimeRef.current;
      setIsHolding(false);
      setProgress(0);
      completedRef.current = false;

      if (showTapHint && !wasCompleted && elapsed > 0 && elapsed < holdMs - 80) {
        setShowHint(true);
        if (hintTimerRef.current !== null) {
          window.clearTimeout(hintTimerRef.current);
        }
        hintTimerRef.current = window.setTimeout(() => setShowHint(false), 1600);
      }
    },
    [cancelTimers, holdMs]
  );

  const startHold = useCallback(() => {
    cancelTimers();
    setShowHint(false);
    completedRef.current = false;
    startTimeRef.current = Date.now();
    setIsHolding(true);
    setProgress(0);

    const tick = () => {
      const elapsed = Date.now() - startTimeRef.current;
      const pct = Math.min(1, elapsed / holdMs);
      setProgress(pct);
      if (pct >= 1) {
        completedRef.current = true;
        cancelTimers();
        setIsHolding(false);
        setProgress(0);
        onComplete();
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [cancelTimers, holdMs, onComplete]);

  const radius = 8;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <span
      className="relative inline-flex items-center shrink-0"
      onClick={(e) => {
        if (stopPropagation) e.stopPropagation();
      }}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        title={isHolding ? 'Continue segurando...' : title}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          if (stopPropagation) e.stopPropagation();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          startHold();
        }}
        onPointerUp={(e) => {
          if (stopPropagation) e.stopPropagation();
          stopHold(true);
        }}
        onPointerCancel={() => stopHold(false)}
        onPointerLeave={() => {
          if (isHolding) stopHold(false);
        }}
        onKeyDown={(e) => {
          if (e.repeat) return;
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            if (stopPropagation) e.stopPropagation();
            startHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            if (stopPropagation) e.stopPropagation();
            stopHold(true);
          }
        }}
        onBlur={() => {
          if (isHolding) stopHold(false);
        }}
        className={`relative overflow-hidden select-none touch-none inline-flex items-center justify-center rounded transition-colors outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 ${
          variant === 'compact'
            ? `h-6 px-2 gap-1 text-[11px] border ${
                isHolding
                  ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                  : 'border-white/[0.08] bg-transparent text-[#9b9a97] hover:text-rose-200 hover:border-rose-400/40 hover:bg-rose-500/10'
              }`
            : `w-5 h-5 ${
                isHolding
                  ? 'text-rose-200 bg-rose-500/25'
                  : 'text-[#9b9a97] hover:text-rose-300 hover:bg-rose-500/15'
              }`
        } ${className}`}
      >
        {variant === 'compact' ? (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 bg-rose-500/40"
              style={{
                width: `${Math.round(progress * 100)}%`,
              }}
            />
            <Trash2 size={11} className="relative z-10 shrink-0" />
            <span className="relative z-10 whitespace-nowrap">
              {isHolding ? 'Segure...' : label}
            </span>
          </>
        ) : (
          <>
            {isHolding && (
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
              >
                <circle
                  cx="10"
                  cy="10"
                  r={radius}
                  fill="none"
                  stroke="rgba(244,63,94,0.28)"
                  strokeWidth="2"
                />
                <circle
                  cx="10"
                  cy="10"
                  r={radius}
                  fill="none"
                  stroke="rgb(251,113,133)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
            )}
            <Trash2 size={12} className="relative z-10 shrink-0" />
          </>
        )}
      </button>

      {showHint && (
        <span
          role="tooltip"
          className="pointer-events-none absolute right-0 bottom-full mb-1.5 z-[90] whitespace-nowrap rounded-md border border-white/[0.12] bg-[#252525] px-2 py-1 text-[10.5px] text-[#e8e8e6] shadow-xl"
        >
          Segure para excluir
        </span>
      )}
    </span>
  );
}
