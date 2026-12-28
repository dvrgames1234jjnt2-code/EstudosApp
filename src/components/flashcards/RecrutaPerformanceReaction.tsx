'use client';

import React, { useEffect, useState } from 'react';
import type { FlashcardDominio } from '@/types/flashcardMemory';

export interface RecrutaLevelConfig {
  id: FlashcardDominio;
  label: string;
  imageSrc: string;
  animClass: string;
  durationMs: number;
  glowColor: string;
}

export const RECRUTA_LEVEL_CONFIG: Record<FlashcardDominio, RecrutaLevelConfig> = {
  ERREI: {
    id: 'ERREI',
    label: 'Recruta frustrado — Errei',
    imageSrc: '/assets/recruta/recruta-errei.png',
    animClass: 'recruta-anim-ERREI',
    durationMs: 820,
    glowColor: 'rgba(244, 63, 94, 0.28)',
  },
  BRANCO: {
    id: 'BRANCO',
    label: 'Recruta confuso — Deu branco',
    imageSrc: '/assets/recruta/recruta-deu-branco.png',
    animClass: 'recruta-anim-BRANCO',
    durationMs: 800,
    glowColor: 'rgba(239, 68, 68, 0.26)',
  },
  ESFORCO: {
    id: 'ESFORCO',
    label: 'Recruta concentrado — Com esforço',
    imageSrc: '/assets/recruta/recruta-com-esforco.png',
    animClass: 'recruta-anim-ESFORCO',
    durationMs: 860,
    glowColor: 'rgba(245, 158, 11, 0.28)',
  },
  TRANQUILO: {
    id: 'TRANQUILO',
    label: 'Recruta sereno — Tranquilo',
    imageSrc: '/assets/recruta/recruta-tranquilo.png',
    animClass: 'recruta-anim-TRANQUILO',
    durationMs: 660,
    glowColor: 'rgba(56, 189, 248, 0.28)',
  },
  DOMINADO: {
    id: 'DOMINADO',
    label: 'Recruta orgulhoso — Dominado',
    imageSrc: '/assets/recruta/recruta-dominado.png',
    animClass: 'recruta-anim-DOMINADO',
    durationMs: 780,
    glowColor: 'rgba(16, 185, 129, 0.3)',
  },
};

const EXIT_DURATION_MS = 160;

interface RecrutaPerformanceStageProps {
  selectedLevel: FlashcardDominio | null;
  triggerSeq: number;
  anchorLeftPx?: number | null;
  sizePx?: number;
  className?: string;
}

/**
 * Palco único do mascote Recruta:
 * - Garante que apenas um Recruta exista por vez (sem sobreposição).
 * - Faz saída suave do anterior antes de iniciar a entrada/reação do próximo.
 * - Mantém o Recruta visível após a animação enquanto a opção estiver selecionada.
 * - Respeita prefers-reduced-motion via CSS em globals.css.
 */
export default function RecrutaPerformanceStage({
  selectedLevel,
  triggerSeq,
  anchorLeftPx = null,
  sizePx = 68,
  className = '',
}: RecrutaPerformanceStageProps) {
  const [displayed, setDisplayed] = useState<{
    level: FlashcardDominio;
    seq: number;
  } | null>(() => (selectedLevel ? { level: selectedLevel, seq: triggerSeq } : null));
  const [phase, setPhase] = useState<'enter' | 'idle' | 'exit'>('enter');

  // Transição coordenada: sai suavemente antes de entrar o novo
  useEffect(() => {
    if (!selectedLevel) {
      if (!displayed) return;
      const startExit = window.setTimeout(() => setPhase('exit'), 0);
      const clearTimer = window.setTimeout(() => {
        setDisplayed(null);
      }, EXIT_DURATION_MS);
      return () => {
        window.clearTimeout(startExit);
        window.clearTimeout(clearTimer);
      };
    }

    if (!displayed) {
      const mountTimer = window.setTimeout(() => {
        setDisplayed({ level: selectedLevel, seq: triggerSeq });
        setPhase('enter');
      }, 0);
      return () => window.clearTimeout(mountTimer);
    }

    if (displayed.level === selectedLevel && displayed.seq === triggerSeq) {
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      const swapNow = window.setTimeout(() => {
        setDisplayed({ level: selectedLevel, seq: triggerSeq });
        setPhase('idle');
      }, 0);
      return () => window.clearTimeout(swapNow);
    }

    const startExit = window.setTimeout(() => setPhase('exit'), 0);
    const swapTimer = window.setTimeout(() => {
      setDisplayed({ level: selectedLevel, seq: triggerSeq });
      setPhase('enter');
    }, EXIT_DURATION_MS);

    return () => {
      window.clearTimeout(startExit);
      window.clearTimeout(swapTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLevel, triggerSeq]);

  // Transita de 'enter' -> 'idle' ao concluir a reação principal
  useEffect(() => {
    if (!displayed || phase !== 'enter') return;
    const cfg = RECRUTA_LEVEL_CONFIG[displayed.level];
    const t = window.setTimeout(() => {
      setPhase('idle');
    }, cfg.durationMs + 40);
    return () => window.clearTimeout(t);
  }, [displayed, phase]);

  // Pré-carrega os 5 sprites leves para entrada instantânea sem flicker
  useEffect(() => {
    Object.values(RECRUTA_LEVEL_CONFIG).forEach((cfg) => {
      const img = new window.Image();
      img.src = cfg.imageSrc;
    });
  }, []);

  if (!displayed) return null;

  const cfg = RECRUTA_LEVEL_CONFIG[displayed.level];
  const isEntering = phase === 'enter';
  const isExiting = phase === 'exit';

  const stageStyle: React.CSSProperties =
    anchorLeftPx !== null
      ? {
          left: `${anchorLeftPx}px`,
          width: `${sizePx}px`,
          height: `${sizePx}px`,
          transform: 'translateX(-50%)',
        }
      : {
          width: `${sizePx}px`,
          height: `${sizePx}px`,
        };

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={cfg.label}
      style={stageStyle}
      className={`pointer-events-none select-none flex items-end justify-center transition-[left] duration-200 ease-out ${
        anchorLeftPx !== null ? 'absolute bottom-full mb-1 z-30' : 'relative'
      } ${className}`}
    >
      <div
        key={`${displayed.level}-${displayed.seq}`}
        className={`relative w-full h-full flex items-end justify-center ${
          isExiting ? 'recruta-exit' : isEntering ? cfg.animClass : 'recruta-idle'
        }`}
      >
        {/* Halo discreto de cor de apoio atrás do mascote */}
        <span
          aria-hidden="true"
          className="absolute inset-x-2 bottom-1 h-4 rounded-full blur-md"
          style={{ backgroundColor: cfg.glowColor }}
        />

        {/* Sprite oficial 2D cartoon Recruta (PNG transparente) */}
        <img
          src={cfg.imageSrc}
          alt={cfg.label}
          referrerPolicy="no-referrer"
          draggable={false}
          className="relative z-10 w-full h-full object-contain object-bottom drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]"
        />

        {/* Props secundários animados por nível */}
        {displayed.level === 'ERREI' && isEntering && (
          <svg
            viewBox="0 0 16 20"
            aria-hidden="true"
            className="recruta-prop-sweat-errei absolute right-1 top-3 w-2.5 h-3 z-20"
          >
            <path
              d="M8 1 C8 1 2 9 2 13 a6 6 0 0 0 12 0 C14 9 8 1 8 1Z"
              fill="#60a5fa"
              stroke="#1e3a8a"
              strokeWidth="1.2"
            />
          </svg>
        )}

        {displayed.level === 'BRANCO' && (
          <>
            <span
              aria-hidden="true"
              className="recruta-prop-question absolute -left-0.5 top-2 z-20 text-[13px] font-black leading-none text-sky-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
              style={{ animationDelay: '120ms' }}
            >
              ?
            </span>
            <span
              aria-hidden="true"
              className="recruta-prop-question absolute right-0 top-0.5 z-20 text-[11px] font-black leading-none text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
              style={{ animationDelay: '480ms' }}
            >
              ?
            </span>
          </>
        )}

        {displayed.level === 'ESFORCO' && isEntering && (
          <svg
            viewBox="0 0 16 20"
            aria-hidden="true"
            className="recruta-prop-sweat-esforco absolute right-0.5 top-2 w-3 h-3.5 z-20"
          >
            <path
              d="M8 1 C8 1 2 9 2 13 a6 6 0 0 0 12 0 C14 9 8 1 8 1Z"
              fill="#38bdf8"
              stroke="#0c4a6e"
              strokeWidth="1.2"
            />
          </svg>
        )}

        {displayed.level === 'TRANQUILO' && isEntering && (
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="recruta-prop-wink-shine absolute right-0.5 top-2 w-4 h-4 z-20 text-sky-300"
          >
            <path
              d="M12 2 L14.2 9.2 L21.5 11.5 L14.2 13.8 L12 21 L9.8 13.8 L2.5 11.5 L9.8 9.2 Z"
              fill="currentColor"
            />
          </svg>
        )}

        {displayed.level === 'DOMINADO' && (
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className={`absolute -right-1 top-1.5 w-5 h-5 z-20 drop-shadow-[0_0_6px_rgba(250,204,21,0.8)] ${
              isEntering ? 'recruta-prop-star-enter' : 'recruta-prop-star-idle'
            }`}
          >
            <path
              d="M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z"
              fill="#facc15"
              stroke="#a16207"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}

/**
 * Calcula a posição horizontal central (clampada) de um botão selecionado
 * em relação ao container pai dos 5 botões, evitando cortes laterais no mobile.
 */
export function computeClampedAnchorCenter(
  wrapperEl: HTMLElement | null,
  buttonEl: HTMLElement | null,
  stageSizePx: number
): number | null {
  if (!wrapperEl || !buttonEl) return null;
  const wrapRect = wrapperEl.getBoundingClientRect();
  const btnRect = buttonEl.getBoundingClientRect();
  if (wrapRect.width <= 0) return null;

  const rawCenter = btnRect.left - wrapRect.left + btnRect.width / 2;
  const half = stageSizePx / 2;
  return Math.max(half, Math.min(wrapRect.width - half, rawCenter));
}
