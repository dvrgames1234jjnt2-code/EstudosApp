'use client';

import React, { useEffect, useState } from 'react';

export interface SynapseTransferEvent {
  id: number;
  kind: 'draw' | 'right' | 'wrong';
  label?: string;
}

interface Point {
  x: number;
  y: number;
}

interface SynapseGeometry {
  width: number;
  height: number;
  leftDeck: Point;
  centerLeft: Point;
  centerRight: Point;
  rightWin: Point;
  rightErr: Point;
  drawPath: string;
  drawDendriteA: string;
  drawDendriteB: string;
  rightPath: string;
  rightDendrite: string;
  wrongPath: string;
  wrongDendrite: string;
}

interface NeuralSynapseOverlayProps {
  arenaRef: React.RefObject<HTMLDivElement | null>;
  leftPortEl: HTMLSpanElement | null;
  centerLeftPortEl: HTMLSpanElement | null;
  centerRightPortEl: HTMLSpanElement | null;
  rightWinPortEl: HTMLSpanElement | null;
  rightErrPortEl: HTMLSpanElement | null;
  synapseEvent: SynapseTransferEvent | null;
}

function buildCurve(a: Point, b: Point, curveOffset = 0): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const horizontalBias = Math.abs(dx) >= Math.abs(dy);

  if (horizontalBias) {
    const cx1 = a.x + dx * 0.45;
    const cy1 = a.y + curveOffset;
    const cx2 = b.x - dx * 0.45;
    const cy2 = b.y - curveOffset * 0.6;
    return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(
      1
    )}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }

  const cx1 = a.x + curveOffset;
  const cy1 = a.y + dy * 0.45;
  const cx2 = b.x - curveOffset * 0.6;
  const cy2 = b.y - dy * 0.45;
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(
    1
  )}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

function buildDendrite(a: Point, b: Point, forkOffsetX: number, forkOffsetY: number): string {
  const mx = (a.x + b.x) * 0.52;
  const my = (a.y + b.y) * 0.5 + forkOffsetY * 0.35;
  const endX = mx + forkOffsetX;
  const endY = my + forkOffsetY;
  return `M ${mx.toFixed(1)} ${my.toFixed(1)} Q ${(mx + forkOffsetX * 0.4).toFixed(
    1
  )} ${(my + forkOffsetY * 0.85).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
}

function getRelativeCenter(el: HTMLElement | null, containerRect: DOMRect): Point | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return {
    x: r.left - containerRect.left + r.width / 2,
    y: r.top - containerRect.top + r.height / 2,
  };
}

export default function NeuralSynapseOverlay({
  arenaRef,
  leftPortEl,
  centerLeftPortEl,
  centerRightPortEl,
  rightWinPortEl,
  rightErrPortEl,
  synapseEvent,
}: NeuralSynapseOverlayProps) {
  const [geo, setGeo] = useState<SynapseGeometry | null>(null);

  useEffect(() => {
    const arena = arenaRef.current;
    if (!arena) return;

    const measure = () => {
      const rect = arena.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;

      const leftDeck = getRelativeCenter(leftPortEl, rect);
      const centerLeft = getRelativeCenter(centerLeftPortEl, rect);
      const centerRight = getRelativeCenter(centerRightPortEl, rect);
      const rightWin = getRelativeCenter(rightWinPortEl, rect);
      const rightErr = getRelativeCenter(rightErrPortEl, rect);

      if (!leftDeck || !centerLeft || !centerRight || !rightWin || !rightErr) {
        return;
      }

      setGeo({
        width: rect.width,
        height: rect.height,
        leftDeck,
        centerLeft,
        centerRight,
        rightWin,
        rightErr,
        drawPath: buildCurve(leftDeck, centerLeft, -16),
        drawDendriteA: buildDendrite(leftDeck, centerLeft, -14, -26),
        drawDendriteB: buildDendrite(leftDeck, centerLeft, 12, 24),
        rightPath: buildCurve(centerRight, rightWin, -18),
        rightDendrite: buildDendrite(centerRight, rightWin, 10, -24),
        wrongPath: buildCurve(centerRight, rightErr, 18),
        wrongDendrite: buildDendrite(centerRight, rightErr, 12, 26),
      });
    };

    const rafId = requestAnimationFrame(measure);
    const observer = new ResizeObserver(() => measure());
    observer.observe(arena);
    if (leftPortEl) observer.observe(leftPortEl);
    if (centerLeftPortEl) observer.observe(centerLeftPortEl);
    if (centerRightPortEl) observer.observe(centerRightPortEl);
    if (rightWinPortEl) observer.observe(rightWinPortEl);
    if (rightErrPortEl) observer.observe(rightErrPortEl);

    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [
    arenaRef,
    centerLeftPortEl,
    centerRightPortEl,
    leftPortEl,
    rightErrPortEl,
    rightWinPortEl,
  ]);

  if (!geo) return null;

  const activePath =
    synapseEvent?.kind === 'draw'
      ? geo.drawPath
      : synapseEvent?.kind === 'right'
      ? geo.rightPath
      : synapseEvent?.kind === 'wrong'
      ? geo.wrongPath
      : null;

  const activeStrokeColor =
    synapseEvent?.kind === 'draw'
      ? '#60a5fa'
      : synapseEvent?.kind === 'right'
      ? '#34d399'
      : '#fb7185';

  const cardColorCls =
    'border-[#e2e8f0] bg-[#222632] shadow-[0_0_18px_rgba(226,232,240,0.45)]';

  const cardInnerRingCls = 'border-slate-300/45';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] overflow-hidden"
    >
      {/* Rede Neural SVG: Axônios, Dendritos e Pulsos Sinápticos */}
      <svg
        width={geo.width}
        height={geo.height}
        viewBox={`0 0 ${geo.width} ${geo.height}`}
        className="w-full h-full"
      >
        {/* Brilho difuso ambiente dos 3 axônios principais */}
        <path
          d={geo.drawPath}
          fill="none"
          stroke="rgba(56, 189, 248, 0.22)"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <path
          d={geo.rightPath}
          fill="none"
          stroke="rgba(52, 211, 153, 0.2)"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <path
          d={geo.wrongPath}
          fill="none"
          stroke="rgba(251, 113, 133, 0.2)"
          strokeWidth={6}
          strokeLinecap="round"
        />

        {/* Filamentos dendríticos secundários */}
        <path
          d={geo.drawDendriteA}
          fill="none"
          stroke="rgba(96, 165, 250, 0.35)"
          strokeWidth={1.1}
          strokeLinecap="round"
        />
        <path
          d={geo.drawDendriteB}
          fill="none"
          stroke="rgba(96, 165, 250, 0.3)"
          strokeWidth={1}
          strokeLinecap="round"
        />
        <path
          d={geo.rightDendrite}
          fill="none"
          stroke="rgba(52, 211, 153, 0.35)"
          strokeWidth={1.1}
          strokeLinecap="round"
        />
        <path
          d={geo.wrongDendrite}
          fill="none"
          stroke="rgba(251, 113, 133, 0.35)"
          strokeWidth={1.1}
          strokeLinecap="round"
        />

        {/* Axônios principais finos e definidos */}
        <path
          d={geo.drawPath}
          fill="none"
          stroke="rgba(96, 165, 250, 0.65)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <path
          d={geo.rightPath}
          fill="none"
          stroke="rgba(52, 211, 153, 0.6)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <path
          d={geo.wrongPath}
          fill="none"
          stroke="rgba(251, 113, 133, 0.6)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />

        {/* Feixe elétrico sináptico quando ocorre disparo ativo */}
        {synapseEvent && activePath && (
          <path
            key={`bolt-${synapseEvent.id}`}
            d={activePath}
            fill="none"
            stroke={activeStrokeColor}
            strokeWidth={3.2}
            strokeLinecap="round"
            pathLength={100}
            className="fc-synapse-bolt"
          />
        )}

        {/* Nós terminais de sinapse nas extremidades */}
        {[
          { p: geo.leftDeck, fill: '#38bdf8' },
          { p: geo.centerLeft, fill: '#60a5fa' },
          { p: geo.centerRight, fill: '#93c5fd' },
          { p: geo.rightWin, fill: '#34d399' },
          { p: geo.rightErr, fill: '#fb7185' },
        ].map((node, idx) => (
          <g key={idx}>
            <circle
              cx={node.p.x}
              cy={node.p.y}
              r={6}
              fill={node.fill}
              opacity={0.18}
            />
            <circle
              cx={node.p.x}
              cy={node.p.y}
              r={2.5}
              fill={node.fill}
              opacity={0.9}
            />
          </g>
        ))}
      </svg>

      {/* Faíscas sinápticas contínuas deslizando suavemente pelos axônios */}
      <div
        className="fc-synapse-spark absolute top-0 left-0 w-2 h-2 -ml-1 -mt-1 rounded-full bg-sky-300 shadow-[0_0_10px_#38bdf8]"
        style={{ offsetPath: `path("${geo.drawPath}")` }}
      />
      <div
        className="fc-synapse-spark absolute top-0 left-0 w-2 h-2 -ml-1 -mt-1 rounded-full bg-emerald-300 shadow-[0_0_10px_#34d399]"
        style={{
          offsetPath: `path("${geo.rightPath}")`,
          animationDelay: '1.1s',
        }}
      />
      <div
        className="fc-synapse-spark absolute top-0 left-0 w-2 h-2 -ml-1 -mt-1 rounded-full bg-rose-300 shadow-[0_0_10px_#fb7185]"
        style={{
          offsetPath: `path("${geo.wrongPath}")`,
          animationDelay: '2.2s',
        }}
      />

      {/* Carta em miniatura viajando fisicamente pelo axônio com verso estrelado */}
      {synapseEvent && activePath && (
        <div
          key={`travel-card-${synapseEvent.id}`}
          className={`fc-synapse-card-travel absolute top-0 left-0 w-[56px] h-[36px] -ml-[28px] -mt-[18px] rounded-[6px] border-[2.5px] p-[2px] flex items-center justify-center ${cardColorCls}`}
          style={{
            offsetPath: `path("${activePath}")`,
            offsetRotate: 'auto',
          }}
        >
          <div
            className={`w-full h-full rounded-[3px] border flex items-center justify-center ${cardInnerRingCls}`}
          >
            <svg viewBox="-24 -16 48 32" className="w-7 h-4">
              <path
                d="M 0 -11 C 2 -3 4 -1.5 13 0 C 4 1.5 2 3 0 11 C -2 3 -4 1.5 -13 0 C -4 -1.5 -2 -3 0 -11 Z"
                fill="rgba(255,255,255,0.94)"
              />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
