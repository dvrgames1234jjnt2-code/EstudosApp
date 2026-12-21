export type FlashcardTextColor =
  | 'default'
  | 'muted'
  | 'amber'
  | 'emerald'
  | 'sky'
  | 'rose'
  | 'violet';

export interface FlashcardTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  highlight?: boolean;
  color?: FlashcardTextColor;
}

export interface FlashcardParagraphBlock {
  type: 'paragraph';
  runs: FlashcardTextRun[];
}

export interface FlashcardHeadingBlock {
  type: 'heading';
  level: 1 | 2 | 3;
  runs: FlashcardTextRun[];
}

export interface FlashcardBulletListBlock {
  type: 'bullet_list';
  items: FlashcardTextRun[][];
}

export interface FlashcardNumberedListBlock {
  type: 'numbered_list';
  items: FlashcardTextRun[][];
}

export interface FlashcardQuoteBlock {
  type: 'quote';
  runs: FlashcardTextRun[];
}

export interface FlashcardCodeBlock {
  type: 'code';
  language?: string;
  text: string;
}

export type FlashcardCalloutTone = 'info' | 'warning' | 'tip' | 'danger';

export interface FlashcardCalloutBlock {
  type: 'callout';
  tone?: FlashcardCalloutTone;
  title?: string;
  runs: FlashcardTextRun[];
}

export interface FlashcardDividerBlock {
  type: 'divider';
}

export interface FlashcardImageBlock {
  type: 'image';
  url: string;
  alt?: string;
  caption?: string;
  width?: 'sm' | 'md' | 'full';
}

export type FlashcardContentBlock =
  | FlashcardParagraphBlock
  | FlashcardHeadingBlock
  | FlashcardBulletListBlock
  | FlashcardNumberedListBlock
  | FlashcardQuoteBlock
  | FlashcardCodeBlock
  | FlashcardCalloutBlock
  | FlashcardDividerBlock
  | FlashcardImageBlock;

export interface FlashcardRichContent {
  version: 1;
  blocks: FlashcardContentBlock[];
}

const MAX_INLINE_IMAGE_DATA_LENGTH = 2_500_000;
const ALLOWED_COLORS = new Set<FlashcardTextColor>([
  'default',
  'muted',
  'amber',
  'emerald',
  'sky',
  'rose',
  'violet',
]);
const ALLOWED_CALLOUT_TONES = new Set<FlashcardCalloutTone>([
  'info',
  'warning',
  'tip',
  'danger',
]);
const ALLOWED_IMAGE_WIDTHS = new Set<'sm' | 'md' | 'full'>(['sm', 'md', 'full']);

/**
 * Valida URL de imagem para evitar esquemas inseguros (javascript:, vbscript:, SVG inline, HTML).
 * Permite https://, http://, caminhos relativos locais (/...) e data URI raster (png/jpeg/webp/gif).
 */
export function isSafeImageUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const url = rawUrl.trim();
  if (!url) return false;

  if (url.startsWith('/') && !url.startsWith('//')) {
    return !/[\u0000-\u001F\u007F]/.test(url);
  }

  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(url)) {
    return url.length <= MAX_INLINE_IMAGE_DATA_LENGTH;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeRun(raw: unknown): FlashcardTextRun | null {
  if (typeof raw === 'string') {
    return { text: raw };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.text !== 'string') return null;

  const run: FlashcardTextRun = { text: obj.text };
  if (obj.bold) run.bold = true;
  if (obj.italic) run.italic = true;
  if (obj.underline) run.underline = true;
  if (obj.strike) run.strike = true;
  if (obj.code) run.code = true;
  if (obj.highlight) run.highlight = true;
  if (typeof obj.color === 'string' && ALLOWED_COLORS.has(obj.color as FlashcardTextColor)) {
    run.color = obj.color as FlashcardTextColor;
  }
  return run;
}

function normalizeRuns(raw: unknown): FlashcardTextRun[] {
  if (typeof raw === 'string') {
    return raw ? [{ text: raw }] : [];
  }
  if (!Array.isArray(raw)) return [];
  const runs: FlashcardTextRun[] = [];
  for (const item of raw) {
    const r = normalizeRun(item);
    if (r) runs.push(r);
  }
  return runs;
}

function normalizeListItems(raw: unknown): FlashcardTextRun[][] {
  if (!Array.isArray(raw)) return [];
  const items: FlashcardTextRun[][] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed) items.push([{ text: trimmed }]);
    } else if (Array.isArray(item)) {
      const runs = normalizeRuns(item);
      if (runs.some((r) => r.text.length > 0)) items.push(runs);
    } else if (item && typeof item === 'object') {
      const r = normalizeRun(item);
      if (r && r.text.length > 0) items.push([r]);
    }
  }
  return items;
}

export function normalizeContentBlock(raw: unknown): FlashcardContentBlock | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type ?? '');

  switch (type) {
    case 'paragraph': {
      const runs = normalizeRuns(obj.runs ?? obj.text);
      return runs.length > 0 ? { type: 'paragraph', runs } : null;
    }
    case 'heading': {
      const levelRaw = Number(obj.level);
      const level: 1 | 2 | 3 = levelRaw === 1 ? 1 : levelRaw === 3 ? 3 : 2;
      const runs = normalizeRuns(obj.runs ?? obj.text);
      return runs.length > 0 ? { type: 'heading', level, runs } : null;
    }
    case 'bullet_list': {
      const items = normalizeListItems(obj.items);
      return items.length > 0 ? { type: 'bullet_list', items } : null;
    }
    case 'numbered_list': {
      const items = normalizeListItems(obj.items);
      return items.length > 0 ? { type: 'numbered_list', items } : null;
    }
    case 'quote': {
      const runs = normalizeRuns(obj.runs ?? obj.text);
      return runs.length > 0 ? { type: 'quote', runs } : null;
    }
    case 'code': {
      const text = typeof obj.text === 'string' ? obj.text : '';
      if (!text.trim()) return null;
      const language =
        typeof obj.language === 'string' && obj.language.trim()
          ? obj.language.trim().slice(0, 32)
          : undefined;
      return language ? { type: 'code', language, text } : { type: 'code', text };
    }
    case 'callout': {
      const runs = normalizeRuns(obj.runs ?? obj.text);
      const title =
        typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim().slice(0, 120)
          : undefined;
      if (runs.length === 0 && !title) return null;
      const tone =
        typeof obj.tone === 'string' && ALLOWED_CALLOUT_TONES.has(obj.tone as FlashcardCalloutTone)
          ? (obj.tone as FlashcardCalloutTone)
          : 'info';
      return {
        type: 'callout',
        tone,
        ...(title ? { title } : {}),
        runs,
      };
    }
    case 'divider':
      return { type: 'divider' };
    case 'image': {
      if (!isSafeImageUrl(obj.url)) return null;
      const url = String(obj.url).trim();
      const alt =
        typeof obj.alt === 'string' && obj.alt.trim() ? obj.alt.trim().slice(0, 240) : undefined;
      const caption =
        typeof obj.caption === 'string' && obj.caption.trim()
          ? obj.caption.trim().slice(0, 280)
          : undefined;
      const width =
        typeof obj.width === 'string' && ALLOWED_IMAGE_WIDTHS.has(obj.width as 'sm' | 'md' | 'full')
          ? (obj.width as 'sm' | 'md' | 'full')
          : 'full';
      return {
        type: 'image',
        url,
        ...(alt ? { alt } : {}),
        ...(caption ? { caption } : {}),
        width,
      };
    }
    default:
      return null;
  }
}

export function plainTextToRichContent(text: string): FlashcardRichContent {
  const normalized = (text ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { version: 1, blocks: [] };
  }
  const paragraphs = normalized.split(/\n{2,}/);
  const blocks: FlashcardContentBlock[] = [];
  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;
    blocks.push({
      type: 'paragraph',
      runs: [{ text: clean }],
    });
  }
  return { version: 1, blocks };
}

export function normalizeRichContent(
  raw: unknown,
  fallbackText?: string
): FlashcardRichContent | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.blocks)) {
      const blocks: FlashcardContentBlock[] = [];
      for (const b of obj.blocks) {
        const normalized = normalizeContentBlock(b);
        if (normalized) blocks.push(normalized);
      }
      if (blocks.length > 0) {
        return { version: 1, blocks };
      }
    }
  }

  if (typeof fallbackText === 'string' && fallbackText.trim()) {
    return plainTextToRichContent(fallbackText);
  }
  return null;
}

function runsToText(runs: FlashcardTextRun[]): string {
  return runs.map((r) => r.text).join('');
}

export function richContentToPlainText(content?: FlashcardRichContent | null): string {
  if (!content || !Array.isArray(content.blocks) || content.blocks.length === 0) {
    return '';
  }
  const parts: string[] = [];
  for (const block of content.blocks) {
    switch (block.type) {
      case 'paragraph':
      case 'heading':
      case 'quote': {
        const txt = runsToText(block.runs).trim();
        if (txt) parts.push(txt);
        break;
      }
      case 'bullet_list': {
        const lines = block.items.map((it) => `• ${runsToText(it).trim()}`).filter((l) => l.length > 2);
        if (lines.length > 0) parts.push(lines.join('\n'));
        break;
      }
      case 'numbered_list': {
        const lines = block.items
          .map((it, idx) => `${idx + 1}. ${runsToText(it).trim()}`)
          .filter((l) => l.trim().length > 2);
        if (lines.length > 0) parts.push(lines.join('\n'));
        break;
      }
      case 'code': {
        const txt = block.text.trim();
        if (txt) parts.push(txt);
        break;
      }
      case 'callout': {
        const title = block.title?.trim();
        const body = runsToText(block.runs).trim();
        const combined = [title, body].filter(Boolean).join(': ');
        if (combined) parts.push(combined);
        break;
      }
      case 'image': {
        const label = block.caption?.trim() || block.alt?.trim();
        if (label) parts.push(`[Imagem: ${label}]`);
        break;
      }
      case 'divider':
        break;
    }
  }
  return parts.join('\n\n').trim();
}

export function resolveCardSideContent(
  text: string,
  content?: FlashcardRichContent | null
): FlashcardRichContent {
  const normalized = normalizeRichContent(content, text);
  return normalized ?? { version: 1, blocks: [] };
}

export function extractRichContentImages(
  content?: FlashcardRichContent | null
): FlashcardImageBlock[] {
  if (!content || !Array.isArray(content.blocks)) return [];
  return content.blocks.filter((b): b is FlashcardImageBlock => b.type === 'image');
}

export function hasRichContentFormattingOrMedia(
  content?: FlashcardRichContent | null
): boolean {
  if (!content || !Array.isArray(content.blocks) || content.blocks.length === 0) {
    return false;
  }
  return content.blocks.some((block) => {
    if (block.type !== 'paragraph') return true;
    return block.runs.some(
      (r) =>
        Boolean(
          r.bold ||
            r.italic ||
            r.underline ||
            r.strike ||
            r.code ||
            r.highlight ||
            (r.color && r.color !== 'default')
        )
    );
  });
}

export function validateCardSideInput(params: {
  text?: string;
  content?: unknown;
  sideLabel: 'Frente' | 'Verso';
}): { text: string; content: FlashcardRichContent } {
  const hasContentInput = params.content !== undefined && params.content !== null;
  const fallbackText = typeof params.text === 'string' ? params.text.trim() : '';

  if (hasContentInput) {
    const normalized = normalizeRichContent(params.content);
    if (!normalized || normalized.blocks.length === 0) {
      if (!fallbackText) {
        throw new Error(`${params.sideLabel} do flashcard não pode ficar vazia.`);
      }
      return {
        text: fallbackText,
        content: plainTextToRichContent(fallbackText),
      };
    }

    const derived = richContentToPlainText(normalized);
    const hasImages = extractRichContentImages(normalized).length > 0;
    const finalText = derived || fallbackText || (hasImages ? '[Imagem]' : '');
    if (!finalText) {
      throw new Error(`${params.sideLabel} do flashcard não pode ficar vazia.`);
    }
    return { text: finalText, content: normalized };
  }

  if (!fallbackText) {
    throw new Error(`${params.sideLabel} do flashcard não pode ficar vazia.`);
  }
  return {
    text: fallbackText,
    content: plainTextToRichContent(fallbackText),
  };
}
