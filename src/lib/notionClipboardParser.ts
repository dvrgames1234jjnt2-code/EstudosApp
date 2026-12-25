import {
  isSafeBlockImageUrl,
  makeBlockEditorId,
  MAX_BLOCK_CONTENT_LENGTH,
  type BlockEditorBlock,
  type BlockEditorBlockType,
} from '@/types/blocosEditor';

export interface ParsedBlockNode {
  type: BlockEditorBlockType;
  content: string;
  imageUrl?: string | null;
  imageCaption?: string | null;
  isOpen?: boolean;
  children: ParsedBlockNode[];
}

export interface ClipboardParseResult {
  nodes: ParsedBlockNode[];
  imageCount: number;
  hasExpiringNotionImage: boolean;
  source: 'html' | 'markdown' | 'none';
}

function isLikelyExpiringNotionImageUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('prod-files-secure.s3') ||
    lower.includes('s3.us-west-2.amazonaws.com/secure.notion-static.com') ||
    lower.includes('file.notion.so') ||
    lower.includes('x-amz-signature=')
  );
}

/** Converte nós inline de HTML (negrito, itálico, tachado, código, link) em Markdown seguro. */
function extractInlineMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') return '\n';
  if (tag === 'img' || tag === 'figure' || tag === 'script' || tag === 'style') return '';

  // Evita puxar texto de blocos filhos aninhados quando estivermos lendo o título do pai
  if (
    tag === 'details' ||
    tag === 'ul' ||
    tag === 'ol' ||
    tag === 'div' ||
    tag === 'blockquote' ||
    tag === 'pre'
  ) {
    return '';
  }

  const inner = Array.from(el.childNodes).map(extractInlineMarkdown).join('');
  if (!inner) return '';

  if (tag === 'strong' || tag === 'b') {
    return `**${inner}**`;
  }
  if (tag === 'em' || tag === 'i') {
    return `*${inner}*`;
  }
  if (tag === 's' || tag === 'del' || tag === 'strike') {
    return `~~${inner}~~`;
  }
  if (tag === 'code') {
    return inner.includes('`') ? inner : `\`${inner}\``;
  }
  if (tag === 'a') {
    const href = (el.getAttribute('href') ?? '').trim();
    if (/^https?:\/\//i.test(href)) {
      return `[${inner}](${href})`;
    }
    return inner;
  }
  if (tag === 'span') {
    const fw = el.style?.fontWeight ?? '';
    const fs = el.style?.fontStyle ?? '';
    const td = el.style?.textDecoration ?? '';
    let out = inner;
    if (fw === 'bold' || fw === '600' || fw === '700') out = `**${out}**`;
    if (fs === 'italic') out = `*${out}*`;
    if (td.includes('line-through')) out = `~~${out}~~`;
    return out;
  }

  return inner;
}

function getDirectInlineMarkdown(el: Element): string {
  const parts: string[] = [];
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      parts.push((child.textContent ?? '').replace(/\u00a0/g, ' '));
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const cTag = (child as HTMLElement).tagName.toLowerCase();
      if (
        cTag === 'details' ||
        cTag === 'ul' ||
        cTag === 'ol' ||
        cTag === 'figure' ||
        cTag === 'img' ||
        cTag === 'blockquote' ||
        cTag === 'pre'
      ) {
        continue;
      }
      if (cTag === 'p' && parts.length === 0) {
        parts.push(extractInlineMarkdown(child));
      } else if (cTag !== 'div' && cTag !== 'p') {
        parts.push(extractInlineMarkdown(child));
      }
    }
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function parseImageElement(
  img: HTMLImageElement,
  caption?: string | null
): { node: ParsedBlockNode | null; expiring: boolean } {
  const rawSrc = (img.getAttribute('src') ?? '').trim();
  if (!isSafeBlockImageUrl(rawSrc)) {
    return { node: null, expiring: false };
  }
  const expiring = isLikelyExpiringNotionImageUrl(rawSrc);
  const alt = caption ?? (img.getAttribute('alt') ?? '').trim();
  return {
    node: {
      type: 'image',
      content: '',
      imageUrl: rawSrc,
      imageCaption: alt && alt.toLowerCase() !== 'image' ? alt.slice(0, 300) : null,
      children: [],
    },
    expiring,
  };
}

function parseHtmlElement(
  el: Element,
  stats: { imageCount: number; hasExpiringNotionImage: boolean }
): ParsedBlockNode[] {
  const tag = el.tagName.toLowerCase();

  if (tag === 'script' || tag === 'style' || tag === 'meta' || tag === 'link') {
    return [];
  }

  if (tag === 'hr') {
    return [{ type: 'divider', content: '', children: [] }];
  }

  if (tag === 'img') {
    const { node, expiring } = parseImageElement(el as HTMLImageElement);
    if (!node) return [];
    stats.imageCount += 1;
    if (expiring) stats.hasExpiringNotionImage = true;
    return [node];
  }

  if (tag === 'figure') {
    const img = el.querySelector('img');
    if (img) {
      const caption = el.querySelector('figcaption')?.textContent?.trim() ?? null;
      const { node, expiring } = parseImageElement(img, caption);
      if (node) {
        stats.imageCount += 1;
        if (expiring) stats.hasExpiringNotionImage = true;
        return [node];
      }
    }
    return parseChildNodes(el, stats);
  }

  if (tag === 'details') {
    const summary = el.querySelector(':scope > summary');
    const title = summary
      ? Array.from(summary.childNodes).map(extractInlineMarkdown).join('').replace(/\s+/g, ' ').trim()
      : '';
    const children: ParsedBlockNode[] = [];
    for (const child of Array.from(el.children)) {
      if (child === summary) continue;
      children.push(...parseHtmlElement(child, stats));
    }
    return [
      {
        type: 'toggle',
        content: title.slice(0, MAX_BLOCK_CONTENT_LENGTH),
        isOpen: el.hasAttribute('open') || children.length > 0,
        children,
      },
    ];
  }

  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
    const type: BlockEditorBlockType =
      tag === 'h1' ? 'heading_1' : tag === 'h2' ? 'heading_2' : 'heading_3';
    const text = Array.from(el.childNodes).map(extractInlineMarkdown).join('').replace(/\s+/g, ' ').trim();
    if (!text) return [];
    return [{ type, content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: [] }];
  }

  if (tag === 'pre') {
    const codeText = (el.textContent ?? '').replace(/\r\n/g, '\n').trimEnd();
    if (!codeText) return [];
    return [
      {
        type: 'code',
        content: codeText.slice(0, MAX_BLOCK_CONTENT_LENGTH),
        children: [],
      },
    ];
  }

  if (tag === 'blockquote') {
    const text = Array.from(el.childNodes)
      .map((c) => (c.nodeType === Node.ELEMENT_NODE && (c as Element).tagName.toLowerCase() === 'p' ? extractInlineMarkdown(c) : extractInlineMarkdown(c)))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const childNodes = Array.from(el.children).flatMap((c) =>
      c.tagName.toLowerCase() === 'p' ? [] : parseHtmlElement(c, stats)
    );
    if (!text && childNodes.length === 0) return [];
    return [
      {
        type: 'callout',
        content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH),
        children: childNodes,
      },
    ];
  }

  if (tag === 'ul' || tag === 'ol') {
    const isOrdered = tag === 'ol';
    const isToggleList = el.classList.contains('toggle');
    const out: ParsedBlockNode[] = [];

    for (const child of Array.from(el.children)) {
      if (child.tagName.toLowerCase() !== 'li') {
        out.push(...parseHtmlElement(child, stats));
        continue;
      }

      // Notion costuma embrulhar toggles como <ul class="toggle"><li><details>...</details></li></ul>
      const nestedDetails = child.querySelector(':scope > details');
      if (nestedDetails) {
        const parsed = parseHtmlElement(nestedDetails, stats);
        out.push(...parsed);
        continue;
      }

      const text = getDirectInlineMarkdown(child);
      const children: ParsedBlockNode[] = [];
      for (const grand of Array.from(child.children)) {
        const gTag = grand.tagName.toLowerCase();
        if (
          gTag === 'ul' ||
          gTag === 'ol' ||
          gTag === 'details' ||
          gTag === 'figure' ||
          gTag === 'img' ||
          gTag === 'blockquote' ||
          gTag === 'pre'
        ) {
          children.push(...parseHtmlElement(grand, stats));
        } else if (gTag === 'div') {
          const inner = parseHtmlElement(grand, stats);
          children.push(...inner);
        }
      }

      if (!text && children.length === 0) continue;

      const nodeType: BlockEditorBlockType =
        isToggleList || children.length > 0
          ? isToggleList
            ? 'toggle'
            : isOrdered
            ? 'numbered'
            : 'bullet'
          : isOrdered
          ? 'numbered'
          : 'bullet';

      out.push({
        type: nodeType,
        content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH),
        isOpen: isToggleList ? children.length > 0 : undefined,
        children,
      });
    }
    return out;
  }

  if (tag === 'p') {
    const imgs = Array.from(el.querySelectorAll('img'));
    const text = Array.from(el.childNodes).map(extractInlineMarkdown).join('').replace(/\r?\n/g, ' ').trim();
    const out: ParsedBlockNode[] = [];
    if (text) {
      out.push({
        type: 'paragraph',
        content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH),
        children: [],
      });
    }
    for (const img of imgs) {
      const { node, expiring } = parseImageElement(img);
      if (node) {
        stats.imageCount += 1;
        if (expiring) stats.hasExpiringNotionImage = true;
        out.push(node);
      }
    }
    return out;
  }

  if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'body') {
    // Notion às vezes coloca toggle como <div role="button"> + filhos, ou só agrupa blocos em <div>
    const nested = parseChildNodes(el, stats);
    if (nested.length > 0) return nested;
    const text = getDirectInlineMarkdown(el);
    if (text) {
      return [{ type: 'paragraph', content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: [] }];
    }
    return [];
  }

  // Fallback para outros elementos
  return parseChildNodes(el, stats);
}

function parseChildNodes(
  parent: Element,
  stats: { imageCount: number; hasExpiringNotionImage: boolean }
): ParsedBlockNode[] {
  const out: ParsedBlockNode[] = [];
  let inlineBuffer = '';

  const flushBuffer = () => {
    const cleaned = inlineBuffer.replace(/\s+/g, ' ').trim();
    inlineBuffer = '';
    if (cleaned) {
      out.push({
        type: 'paragraph',
        content: cleaned.slice(0, MAX_BLOCK_CONTENT_LENGTH),
        children: [],
      });
    }
  };

  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      inlineBuffer += child.textContent ?? '';
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    const isInline = ['strong', 'b', 'em', 'i', 's', 'del', 'strike', 'code', 'a', 'span', 'br'].includes(tag);
    if (isInline && !el.querySelector('img, details, ul, ol, figure, div, p')) {
      inlineBuffer += extractInlineMarkdown(el);
      continue;
    }
    flushBuffer();
    out.push(...parseHtmlElement(el, stats));
  }

  flushBuffer();
  return out;
}

/** Parser de Markdown/texto identado (fallback quando o clipboard traz só text/plain). */
export function parsePlainTextToBlocks(rawText: string): ClipboardParseResult {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const root: ParsedBlockNode[] = [];
  const stack: { indent: number; node: ParsedBlockNode }[] = [];
  const stats = { imageCount: 0, hasExpiringNotionImage: false };

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const expanded = rawLine.replace(/\t/g, '    ');
    const indent = expanded.length - expanded.trimStart().length;
    const trimmed = expanded.trim();

    let node: ParsedBlockNode | null = null;

    // Imagem em Markdown: ![legenda](url)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && isSafeBlockImageUrl(imgMatch[2].trim())) {
      const url = imgMatch[2].trim();
      stats.imageCount += 1;
      if (isLikelyExpiringNotionImageUrl(url)) stats.hasExpiringNotionImage = true;
      node = {
        type: 'image',
        content: '',
        imageUrl: url,
        imageCaption: imgMatch[1].trim() || null,
        children: [],
      };
    } else if (/^---+$/.test(trimmed)) {
      node = { type: 'divider', content: '', children: [] };
    } else if (trimmed.startsWith('### ')) {
      node = { type: 'heading_3', content: trimmed.slice(4).trim(), children: [] };
    } else if (trimmed.startsWith('## ')) {
      node = { type: 'heading_2', content: trimmed.slice(3).trim(), children: [] };
    } else if (trimmed.startsWith('# ')) {
      node = { type: 'heading_1', content: trimmed.slice(2).trim(), children: [] };
    } else if (trimmed.startsWith('> ')) {
      node = { type: 'callout', content: trimmed.slice(2).trim(), children: [] };
    } else if (/^[-*•]\s+/.test(trimmed)) {
      node = {
        type: 'bullet',
        content: trimmed.replace(/^[-*•]\s+/, '').trim(),
        children: [],
      };
    } else if (/^\d+\.\s+/.test(trimmed)) {
      node = {
        type: 'numbered',
        content: trimmed.replace(/^\d+\.\s+/, '').trim(),
        children: [],
      };
    } else if (/^[▸▾▶▼]\s+/.test(trimmed)) {
      node = {
        type: 'toggle',
        content: trimmed.replace(/^[▸▾▶▼]\s+/, '').trim(),
        isOpen: true,
        children: [],
      };
    } else {
      node = {
        type: 'paragraph',
        content: trimmed.slice(0, MAX_BLOCK_CONTENT_LENGTH),
        children: [],
      };
    }

    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    if (stack.length === 0) {
      root.push(node);
    } else {
      const parent = stack[stack.length - 1].node;
      // No estilo Notion, qualquer item com filhos vira toggle (exceto listas explícitas)
      if (parent.type === 'paragraph') {
        parent.type = 'toggle';
        parent.isOpen = true;
      }
      parent.children.push(node);
    }
    stack.push({ indent, node });
  }

  return {
    nodes: root,
    imageCount: stats.imageCount,
    hasExpiringNotionImage: stats.hasExpiringNotionImage,
    source: root.length > 0 ? 'markdown' : 'none',
  };
}

/** Decide se vale interceptar o paste como múltiplos blocos vindos do Notion/HTML/Markdown. */
export function parseNotionClipboardData(
  htmlData: string,
  plainData: string
): ClipboardParseResult {
  const hasHtml = Boolean(htmlData && htmlData.trim());
  const isRichHtml =
    hasHtml &&
    (/<(details|summary|ul|ol|li|h1|h2|h3|figure|img|blockquote|pre|hr)\b/i.test(htmlData) ||
      (htmlData.match(/<p\b/gi)?.length ?? 0) >= 2 ||
      /<(strong|b|em|i|s|del|code|a)\b/i.test(htmlData));

  if (isRichHtml && typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlData, 'text/html');
    const stats = { imageCount: 0, hasExpiringNotionImage: false };
    const nodes = parseChildNodes(doc.body, stats);

    // Se houver apenas 1 parágrafo simples sem imagem e sem filhos, deixa o textarea tratar se quiser
    const isSinglePlainText =
      nodes.length === 1 &&
      nodes[0].type === 'paragraph' &&
      nodes[0].children.length === 0 &&
      !/(\*\*|\*|~~|`|\[\S+\]\()/.test(nodes[0].content);

    if (nodes.length > 0 && !isSinglePlainText) {
      return {
        nodes,
        imageCount: stats.imageCount,
        hasExpiringNotionImage: stats.hasExpiringNotionImage,
        source: 'html',
      };
    }
  }

  // Fallback para texto multi-linha ou Markdown com indentação
  if (plainData && (plainData.includes('\n') || /^(\s*[-*•#>▸▾▶▼]|\s*\d+\.|!\[)/m.test(plainData))) {
    const md = parsePlainTextToBlocks(plainData);
    if (
      md.nodes.length > 1 ||
      (md.nodes.length === 1 &&
        (md.nodes[0].type !== 'paragraph' || md.nodes[0].children.length > 0))
    ) {
      return md;
    }
  }

  return {
    nodes: [],
    imageCount: 0,
    hasExpiringNotionImage: false,
    source: 'none',
  };
}

/** Achata a árvore parseada em BlockEditorBlock[] prontos para inserir no editor e salvar no banco. */
export function materializeParsedBlocks(
  nodes: ParsedBlockNode[],
  pageId: string,
  parentId: string | null,
  startOrder = 0
): BlockEditorBlock[] {
  const now = new Date().toISOString();
  const out: BlockEditorBlock[] = [];

  nodes.forEach((node, idx) => {
    const id = makeBlockEditorId('blk');
    const hasChildren = node.children.length > 0;
    const block: BlockEditorBlock = {
      id,
      pageId,
      parentId,
      type: node.type,
      content: node.content.slice(0, MAX_BLOCK_CONTENT_LENGTH),
      imageUrl: node.imageUrl && isSafeBlockImageUrl(node.imageUrl) ? node.imageUrl : null,
      imageCaption: node.imageCaption ?? null,
      imageWidthPct: 100,
      isOpen: node.isOpen ?? hasChildren,
      sortOrder: startOrder + idx,
      createdAt: now,
      updatedAt: now,
    };
    out.push(block);
    if (hasChildren) {
      out.push(...materializeParsedBlocks(node.children, pageId, id, 0));
    }
  });

  return out;
}
