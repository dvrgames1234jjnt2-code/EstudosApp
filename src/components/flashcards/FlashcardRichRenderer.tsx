'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ImageOff,
  Info,
  Lightbulb,
} from 'lucide-react';
import {
  type FlashcardCalloutTone,
  type FlashcardContentBlock,
  type FlashcardRichContent,
  type FlashcardTextColor,
  type FlashcardTextRun,
  isSafeImageUrl,
  resolveCardSideContent,
} from '@/types/flashcardContent';

const TEXT_COLOR_CLS: Record<FlashcardTextColor, string> = {
  default: 'text-inherit',
  muted: 'text-slate-400',
  amber: 'text-amber-200',
  emerald: 'text-emerald-200',
  sky: 'text-sky-200',
  rose: 'text-rose-200',
  violet: 'text-violet-200',
};

const CALLOUT_STYLE: Record<
  FlashcardCalloutTone,
  { wrap: string; title: string; Icon: typeof Info }
> = {
  info: {
    wrap: 'border-sky-500/30 bg-sky-500/10 text-sky-100',
    title: 'text-sky-200',
    Icon: Info,
  },
  tip: {
    wrap: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100',
    title: 'text-emerald-200',
    Icon: Lightbulb,
  },
  warning: {
    wrap: 'border-amber-500/30 bg-amber-500/10 text-amber-100',
    title: 'text-amber-200',
    Icon: AlertTriangle,
  },
  danger: {
    wrap: 'border-rose-500/30 bg-rose-500/10 text-rose-100',
    title: 'text-rose-200',
    Icon: AlertCircle,
  },
};

function renderRuns(runs: FlashcardTextRun[], keyPrefix: string) {
  return runs.map((run, idx) => {
    let node: React.ReactNode = run.text;

    if (run.code) {
      node = (
        <code className="px-1.5 py-0.5 rounded bg-white/[0.08] border border-white/[0.09] font-mono text-[0.88em] text-amber-100">
          {node}
        </code>
      );
    }
    if (run.bold) {
      node = <strong className="font-semibold text-white">{node}</strong>;
    }
    if (run.italic) {
      node = <em className="italic">{node}</em>;
    }
    if (run.underline) {
      node = <span className="underline underline-offset-2">{node}</span>;
    }
    if (run.strike) {
      node = <s className="line-through opacity-75">{node}</s>;
    }
    if (run.highlight) {
      node = (
        <mark className="px-1 rounded bg-amber-400/25 text-amber-50">
          {node}
        </mark>
      );
    }

    const colorCls = run.color ? TEXT_COLOR_CLS[run.color] : 'text-inherit';
    return (
      <span key={`${keyPrefix}-r${idx}`} className={colorCls}>
        {node}
      </span>
    );
  });
}

function RichImageFigure({
  url,
  alt,
  caption,
  width,
  compact,
}: {
  url: string;
  alt: string;
  caption?: string;
  width?: 'sm' | 'md' | 'full';
  compact: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const widthCls =
    width === 'sm'
      ? 'max-w-[200px]'
      : width === 'md'
      ? 'max-w-[340px]'
      : 'max-w-full';

  if (failed) {
    return (
      <figure className="mx-auto flex flex-col items-center gap-1 rounded-lg border border-dashed border-white/[0.14] bg-white/[0.025] px-4 py-3 text-center">
        <ImageOff size={16} className="text-slate-500" />
        <span className="text-[11px] text-slate-400">
          Imagem indisponível. Cole um print (Ctrl+V) ou envie novamente.
        </span>
      </figure>
    );
  }

  return (
    <figure className="mx-auto flex flex-col items-center gap-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${widthCls} ${
          compact ? 'max-h-[140px]' : 'max-h-[280px]'
        } w-auto rounded-lg border border-white/[0.1] object-contain bg-black/25`}
      />
      {caption && (
        <figcaption className="text-[11px] text-slate-400 text-center">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

function renderBlock(block: FlashcardContentBlock, idx: number, compact: boolean) {
  const key = `b-${idx}`;
  switch (block.type) {
    case 'paragraph':
      return (
        <p key={key} className="whitespace-pre-wrap break-words leading-relaxed">
          {renderRuns(block.runs, key)}
        </p>
      );
    case 'heading': {
      const cls =
        block.level === 1
          ? compact
            ? 'text-sm font-semibold text-white'
            : 'text-lg font-semibold text-white'
          : block.level === 2
          ? compact
            ? 'text-[13px] font-semibold text-slate-100'
            : 'text-base font-semibold text-slate-100'
          : compact
          ? 'text-xs font-medium text-slate-200 uppercase tracking-wide'
          : 'text-sm font-medium text-slate-200';
      return (
        <div key={key} className={`${cls} whitespace-pre-wrap break-words`}>
          {renderRuns(block.runs, key)}
        </div>
      );
    }
    case 'bullet_list':
      return (
        <ul key={key} className="list-disc pl-5 space-y-1 text-left">
          {block.items.map((item, i) => (
            <li key={`${key}-i${i}`} className="whitespace-pre-wrap break-words leading-relaxed">
              {renderRuns(item, `${key}-i${i}`)}
            </li>
          ))}
        </ul>
      );
    case 'numbered_list':
      return (
        <ol key={key} className="list-decimal pl-5 space-y-1 text-left">
          {block.items.map((item, i) => (
            <li key={`${key}-i${i}`} className="whitespace-pre-wrap break-words leading-relaxed">
              {renderRuns(item, `${key}-i${i}`)}
            </li>
          ))}
        </ol>
      );
    case 'quote':
      return (
        <blockquote
          key={key}
          className="border-l-2 border-amber-300/50 pl-3 py-0.5 text-left italic text-slate-300 whitespace-pre-wrap break-words"
        >
          {renderRuns(block.runs, key)}
        </blockquote>
      );
    case 'code':
      return (
        <pre
          key={key}
          className="rounded-lg bg-[#0d1016] border border-white/[0.08] p-3 text-left overflow-x-auto font-mono text-[12px] leading-relaxed text-sky-100"
        >
          {block.language && (
            <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5 select-none">
              {block.language}
            </div>
          )}
          <code>{block.text}</code>
        </pre>
      );
    case 'callout': {
      const style = CALLOUT_STYLE[block.tone ?? 'info'];
      const Icon = style.Icon;
      return (
        <div
          key={key}
          className={`rounded-lg border px-3 py-2.5 text-left flex items-start gap-2.5 ${style.wrap}`}
        >
          <Icon size={15} className="shrink-0 mt-0.5 opacity-90" />
          <div className="min-w-0 space-y-0.5 text-[0.92em]">
            {block.title && (
              <div className={`font-medium ${style.title}`}>{block.title}</div>
            )}
            <div className="whitespace-pre-wrap break-words leading-relaxed">
              {renderRuns(block.runs, key)}
            </div>
          </div>
        </div>
      );
    }
    case 'divider':
      return <hr key={key} className="border-white/[0.09] my-1" />;
    case 'image': {
      if (!isSafeImageUrl(block.url)) return null;
      return (
        <RichImageFigure
          key={key}
          url={block.url}
          alt={block.alt || block.caption || 'Imagem do flashcard'}
          caption={block.caption}
          width={block.width}
          compact={compact}
        />
      );
    }
  }
}

export interface FlashcardRichRendererProps {
  text?: string;
  content?: FlashcardRichContent | null;
  compact?: boolean;
  className?: string;
}

export function FlashcardRichRenderer({
  text = '',
  content,
  compact = false,
  className = '',
}: FlashcardRichRendererProps) {
  const resolved = resolveCardSideContent(text, content);
  if (resolved.blocks.length === 0) {
    return null;
  }

  return (
    <div className={`space-y-2.5 ${className}`}>
      {resolved.blocks.map((block, idx) => renderBlock(block, idx, compact))}
    </div>
  );
}
