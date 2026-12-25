'use client';

import React from 'react';

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function hasInlineMarkdown(text: string): boolean {
  return /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/.test(
    text
  );
}

/**
 * Renderizador seguro de formatação inline (negrito, itálico, tachado, código, links http/https)
 * usando apenas JSX React — sem dangerouslySetInnerHTML.
 */
export default function InlineFormattedText({ text }: { text: string }) {
  const tokenRegex =
    /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  const parts = text.split(tokenRegex);

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;

        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={idx} className="font-semibold text-[#f5f5f3]">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
          return (
            <span key={idx} className="line-through opacity-70">
              {part.slice(2, -2)}
            </span>
          );
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return (
            <code
              key={idx}
              className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.88em] text-[#eb5757]"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return (
            <em key={idx} className="italic">
              {part.slice(1, -1)}
            </em>
          );
        }
        const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
        if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
          return (
            <a
              key={idx}
              href={linkMatch[2]}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="underline decoration-white/35 hover:decoration-sky-400 text-[#9fc5f8] transition"
            >
              {linkMatch[1]}
            </a>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
}
