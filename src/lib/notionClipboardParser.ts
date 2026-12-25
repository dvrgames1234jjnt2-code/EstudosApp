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
  skippedUnsupportedImages: number;
  source: 'notion-json' | 'html' | 'markdown' | 'plain' | 'none';
  detectedTypes: string[];
}

interface ParseStats {
  imageCount: number;
  hasExpiringNotionImage: boolean;
  skippedUnsupportedImages: number;
}

const MAX_NOTION_JSON_LENGTH = 5_000_000;

function isLikelyExpiringNotionImageUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('prod-files-secure.s3') ||
    lower.includes('s3.us-west-2.amazonaws.com/secure.notion-static.com') ||
    lower.includes('file.notion.so') ||
    lower.includes('x-amz-signature=')
  );
}

function registerImageUrl(
  rawUrl: string | null | undefined,
  caption: string | null | undefined,
  stats: ParseStats
): ParsedBlockNode | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return null;

  // Ignora esquemas internos não renderizáveis no navegador (ex: attachment:, blob:)
  if (!isSafeBlockImageUrl(trimmed)) {
    stats.skippedUnsupportedImages += 1;
    return null;
  }

  stats.imageCount += 1;
  if (isLikelyExpiringNotionImageUrl(trimmed)) {
    stats.hasExpiringNotionImage = true;
  }
  const cleanCaption = (caption ?? '').trim();
  return {
    type: 'image',
    content: '',
    imageUrl: trimmed,
    imageCaption:
      cleanCaption && cleanCaption.toLowerCase() !== 'image'
        ? cleanCaption.slice(0, 300)
        : null,
    children: [],
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 1. Parser NATIVO de JSON do Notion (text/_notion-blocks-v3-production / v2)
// ──────────────────────────────────────────────────────────────────────────────

type NotionRichTextSegment = [string] | [string, Array<[string, ...unknown[]]>];

function wrapInlineMarker(text: string, marker: string): string {
  const leading = text.match(/^\s*/)?.[0] ?? '';
  const trailing = text.match(/\s*$/)?.[0] ?? '';
  const core = text.slice(leading.length, text.length - trailing.length);
  if (!core) return text;
  return `${leading}${marker}${core}${marker}${trailing}`;
}

function convertNotionRichText(raw: unknown): string {
  if (!Array.isArray(raw)) return '';
  const out: string[] = [];

  for (const item of raw) {
    if (!Array.isArray(item) || typeof item[0] !== 'string') continue;
    let text = item[0];
    const annotations = Array.isArray((item as NotionRichTextSegment)[1])
      ? ((item as NotionRichTextSegment)[1] as Array<[string, ...unknown[]]>)
      : [];

    // Ignora menções especiais sem texto legível
    if (text === '‣' && annotations.length > 0) {
      const dateAnn = annotations.find((a) => Array.isArray(a) && a[0] === 'd');
      if (dateAnn && dateAnn[1] && typeof dateAnn[1] === 'object') {
        const startDate = (dateAnn[1] as { start_date?: string }).start_date;
        if (typeof startDate === 'string') {
          out.push(startDate);
          continue;
        }
      }
      continue;
    }

    let isBold = false;
    let isItalic = false;
    let isStrike = false;
    let isCode = false;
    let linkHref: string | null = null;

    for (const ann of annotations) {
      if (!Array.isArray(ann) || typeof ann[0] !== 'string') continue;
      if (ann[0] === 'b') isBold = true;
      else if (ann[0] === 'i') isItalic = true;
      else if (ann[0] === 's') isStrike = true;
      else if (ann[0] === 'c') isCode = true;
      else if (ann[0] === 'a' && typeof ann[1] === 'string' && /^https?:\/\//i.test(ann[1].trim())) {
        linkHref = ann[1].trim();
      }
    }

    if (isCode && !text.includes('`')) text = wrapInlineMarker(text, '`');
    if (isStrike) text = wrapInlineMarker(text, '~~');
    if (isItalic) text = wrapInlineMarker(text, '*');
    if (isBold) text = wrapInlineMarker(text, '**');
    if (linkHref) text = `[${text}](${linkHref})`;

    out.push(text);
  }

  return out.join('');
}

interface NotionBlockValue {
  id?: string;
  type?: string;
  properties?: {
    title?: unknown;
    caption?: unknown;
    source?: unknown;
    checked?: unknown;
    language?: unknown;
    [key: string]: unknown;
  };
  content?: unknown;
  format?: {
    display_source?: unknown;
    page_icon?: unknown;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

function unwrapNotionBlockValue(entry: unknown): NotionBlockValue | null {
  if (!entry || typeof entry !== 'object') return null;
  const obj = entry as Record<string, unknown>;
  // Notion v3 encapsula em { value: { role, value: { id, type, ... } } } ou { value: { id, type, ... } }
  if (obj.value && typeof obj.value === 'object') {
    const inner = obj.value as Record<string, unknown>;
    if (inner.value && typeof inner.value === 'object' && typeof (inner.value as Record<string, unknown>).type === 'string') {
      return inner.value as NotionBlockValue;
    }
    if (typeof inner.type === 'string') {
      return inner as NotionBlockValue;
    }
  }
  if (typeof obj.type === 'string') {
    return obj as NotionBlockValue;
  }
  return null;
}

function mapNotionTypeToEditorType(rawType: string): BlockEditorBlockType {
  switch (rawType) {
    case 'toggle':
    case 'sub_sub_header':
      return rawType === 'toggle' ? 'toggle' : 'heading_3';
    case 'header':
      return 'heading_1';
    case 'sub_header':
      return 'heading_2';
    case 'bulleted_list':
    case 'to_do':
      return 'bullet';
    case 'numbered_list':
      return 'numbered';
    case 'callout':
    case 'quote':
      return 'callout';
    case 'code':
      return 'code';
    case 'divider':
      return 'divider';
    case 'image':
      return 'image';
    case 'page':
      return 'toggle';
    default:
      return 'paragraph';
  }
}

function extractNotionImageUrl(value: NotionBlockValue): string | null {
  const displaySource = value.format?.display_source;
  if (typeof displaySource === 'string' && isSafeBlockImageUrl(displaySource)) {
    return displaySource.trim();
  }
  const propSource = value.properties?.source;
  if (Array.isArray(propSource) && Array.isArray(propSource[0]) && typeof propSource[0][0] === 'string') {
    const raw = propSource[0][0].trim();
    if (isSafeBlockImageUrl(raw)) return raw;
    return raw; // deixa registerImageUrl contabilizar se for attachment:
  }
  return null;
}

function buildNodeFromNotionId(
  id: string,
  blockMap: Map<string, NotionBlockValue>,
  visited: Set<string>,
  stats: ParseStats
): ParsedBlockNode | null {
  if (visited.has(id)) return null;
  const value = blockMap.get(id);
  if (!value || !value.type) return null;
  visited.add(id);

  // Ignora wrappers estruturais de coluna, parseando os filhos diretamente como lista sequencial
  const rawType = value.type;
  const childIds = Array.isArray(value.content)
    ? value.content.filter((cid): cid is string => typeof cid === 'string')
    : [];

  if (rawType === 'divider') {
    return { type: 'divider', content: '', children: [] };
  }

  if (rawType === 'image') {
    const caption = convertNotionRichText(value.properties?.caption);
    const url = extractNotionImageUrl(value);
    const imgNode = registerImageUrl(url, caption, stats);
    if (imgNode) return imgNode;
    // Cria bloco de imagem vazio para o usuário colar o print/enviar o arquivo facilmente
    return {
      type: 'image',
      content: '',
      imageUrl: null,
      imageCaption: caption || 'Imagem do Notion (cole o print ou envie o arquivo)',
      children: [],
    };
  }

  const children: ParsedBlockNode[] = [];
  for (const cid of childIds) {
    const childVal = blockMap.get(cid);
    if (childVal?.type === 'column_list' || childVal?.type === 'column') {
      const grandIds = Array.isArray(childVal.content)
        ? childVal.content.filter((g): g is string => typeof g === 'string')
        : [];
      for (const gid of grandIds) {
        const gNode = buildNodeFromNotionId(gid, blockMap, visited, stats);
        if (gNode) children.push(gNode);
      }
      continue;
    }
    const cNode = buildNodeFromNotionId(cid, blockMap, visited, stats);
    if (cNode) children.push(cNode);
  }

  let title = convertNotionRichText(value.properties?.title).trim();
  if (rawType === 'to_do') {
    const checkedRaw = value.properties?.checked;
    const isChecked =
      Array.isArray(checkedRaw) &&
      Array.isArray(checkedRaw[0]) &&
      checkedRaw[0][0] === 'Yes';
    title = `${isChecked ? '✅ ' : '☐ '}${title}`.trim();
  }
  if (rawType === 'page' && typeof value.format?.page_icon === 'string') {
    const icon = value.format.page_icon.trim();
    if (icon && icon.length <= 4) {
      title = `${icon} ${title}`.trim();
    }
  }
  if (rawType === 'callout' && typeof value.format?.page_icon === 'string') {
    const icon = value.format.page_icon.trim();
    if (icon && icon.length <= 4) {
      title = `${icon} ${title}`.trim();
    }
  }

  let editorType = mapNotionTypeToEditorType(rawType);
  // Se for heading toggleável (tem filhos no Notion), mantém como toggle para preservar a hierarquia
  if (
    children.length > 0 &&
    (editorType === 'heading_1' || editorType === 'heading_2' || editorType === 'heading_3' || editorType === 'paragraph')
  ) {
    editorType = 'toggle';
  }

  if (!title && children.length === 0) return null;

  return {
    type: editorType,
    content: title.slice(0, MAX_BLOCK_CONTENT_LENGTH),
    isOpen: editorType === 'toggle' ? children.length > 0 : undefined,
    children,
  };
}

function parseNotionJsonPayload(rawJson: string): ClipboardParseResult | null {
  if (!rawJson || rawJson.length > MAX_NOTION_JSON_LENGTH) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }

  const blockMap = new Map<string, NotionBlockValue>();
  const rootIds: string[] = [];

  const registerSubtree = (subtreeObj: unknown) => {
    if (!subtreeObj || typeof subtreeObj !== 'object') return;
    const rec = subtreeObj as Record<string, unknown>;
    if (rec.block && typeof rec.block === 'object') {
      for (const [k, v] of Object.entries(rec.block as Record<string, unknown>)) {
        const val = unwrapNotionBlockValue(v);
        if (val) {
          blockMap.set(val.id || k, val);
        }
      }
    }
  };

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rootObj = parsed as Record<string, unknown>;
    if (Array.isArray(rootObj.blocks)) {
      for (const item of rootObj.blocks) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as Record<string, unknown>;
        if (entry.blockSubtree) {
          registerSubtree(entry.blockSubtree);
        }
        if (typeof entry.blockId === 'string') {
          rootIds.push(entry.blockId);
        }
        if (entry.recordMap && typeof entry.recordMap === 'object') {
          registerSubtree(entry.recordMap);
        }
        const direct = unwrapNotionBlockValue(entry);
        if (direct?.id) {
          blockMap.set(direct.id, direct);
          if (!rootIds.includes(direct.id)) rootIds.push(direct.id);
        }
      }
    }
    if (rootObj.recordMap && typeof rootObj.recordMap === 'object') {
      registerSubtree(rootObj.recordMap);
    }
    if (Array.isArray(rootObj.blockIds)) {
      for (const id of rootObj.blockIds) {
        if (typeof id === 'string' && !rootIds.includes(id)) rootIds.push(id);
      }
    }
  } else if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const val = unwrapNotionBlockValue(item);
      if (val?.id) {
        blockMap.set(val.id, val);
        rootIds.push(val.id);
      }
    }
  }

  if (blockMap.size === 0) return null;

  // Se não vieram rootIds explícitos, descobre os nós que não são filhos de nenhum outro bloco do mapa
  let targets = rootIds.filter((id) => blockMap.has(id));
  if (targets.length === 0) {
    const referenced = new Set<string>();
    for (const val of blockMap.values()) {
      if (Array.isArray(val.content)) {
        for (const cid of val.content) {
          if (typeof cid === 'string') referenced.add(cid);
        }
      }
    }
    targets = Array.from(blockMap.keys()).filter((id) => !referenced.has(id));
  }

  const stats: ParseStats = {
    imageCount: 0,
    hasExpiringNotionImage: false,
    skippedUnsupportedImages: 0,
  };
  const visited = new Set<string>();
  const nodes: ParsedBlockNode[] = [];

  for (const id of targets) {
    const node = buildNodeFromNotionId(id, blockMap, visited, stats);
    if (node) nodes.push(node);
  }

  if (nodes.length === 0) return null;

  return {
    nodes,
    imageCount: stats.imageCount,
    hasExpiringNotionImage: stats.hasExpiringNotionImage,
    skippedUnsupportedImages: stats.skippedUnsupportedImages,
    source: 'notion-json',
    detectedTypes: [],
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 2. Parser de HTML (Exportação do Notion + Notion Web/Desktop + Docs/Web)
// ──────────────────────────────────────────────────────────────────────────────

function extractInlineMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') return '\n';
  if (tag === 'img' || tag === 'figure' || tag === 'script' || tag === 'style' || tag === 'svg') {
    return '';
  }

  if (
    tag === 'details' ||
    tag === 'ul' ||
    tag === 'ol' ||
    tag === 'blockquote' ||
    tag === 'pre'
  ) {
    return '';
  }

  // Evita engolir blocos filhos do Notion marcados com data-block-id
  if (tag === 'div' && el.hasAttribute('data-block-id')) {
    return '';
  }

  const inner = Array.from(el.childNodes).map(extractInlineMarkdown).join('');
  if (!inner) return '';

  if (tag === 'strong' || tag === 'b') return `**${inner}**`;
  if (tag === 'em' || tag === 'i') return `*${inner}*`;
  if (tag === 's' || tag === 'del' || tag === 'strike') return `~~${inner}~~`;
  if (tag === 'code') return inner.includes('`') ? inner : `\`${inner}\``;
  if (tag === 'a') {
    const href = (el.getAttribute('href') ?? '').trim();
    if (/^https?:\/\//i.test(href)) {
      return `[${inner}](${href})`;
    }
    return inner;
  }

  if (tag === 'span') {
    const styleAttr = (el.getAttribute('style') ?? '').toLowerCase();
    const fw = (el.style?.fontWeight ?? '').toLowerCase();
    const fs = (el.style?.fontStyle ?? '').toLowerCase();
    const td = (el.style?.textDecoration ?? '').toLowerCase();
    const ff = (el.style?.fontFamily ?? '').toLowerCase();

    let out = inner;
    if (
      ff.includes('mono') ||
      ff.includes('consolas') ||
      ff.includes('courier') ||
      styleAttr.includes('monospace')
    ) {
      if (!out.includes('`')) out = `\`${out}\``;
    }
    if (
      fw === 'bold' ||
      fw === '600' ||
      fw === '700' ||
      fw === '800' ||
      /font-weight\s*:\s*(bold|600|700|800)/i.test(styleAttr)
    ) {
      out = `**${out}**`;
    }
    if (fs === 'italic' || /font-style\s*:\s*italic/i.test(styleAttr)) {
      out = `*${out}*`;
    }
    if (td.includes('line-through') || /text-decoration[^;]*line-through/i.test(styleAttr)) {
      out = `~~${out}~~`;
    }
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
      const cEl = child as HTMLElement;
      const cTag = cEl.tagName.toLowerCase();
      if (
        cTag === 'details' ||
        cTag === 'ul' ||
        cTag === 'ol' ||
        cTag === 'figure' ||
        cTag === 'img' ||
        cTag === 'blockquote' ||
        cTag === 'pre' ||
        cTag === 'svg' ||
        cEl.hasAttribute('data-block-id')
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

function detectNotionBlockClass(el: Element): BlockEditorBlockType | null {
  const cls = (el.getAttribute('class') ?? '').toLowerCase();
  if (!cls.includes('notion-')) return null;

  if (cls.includes('notion-toggle-block')) return 'toggle';
  if (cls.includes('notion-header-block')) return 'heading_1';
  if (cls.includes('notion-sub_header-block')) return 'heading_2';
  if (cls.includes('notion-sub_sub_header-block')) return 'heading_3';
  if (cls.includes('notion-bulleted_list-block') || cls.includes('notion-to_do-block')) return 'bullet';
  if (cls.includes('notion-numbered_list-block')) return 'numbered';
  if (cls.includes('notion-callout-block') || cls.includes('notion-quote-block')) return 'callout';
  if (cls.includes('notion-code-block')) return 'code';
  if (cls.includes('notion-divider-block')) return 'divider';
  if (cls.includes('notion-image-block')) return 'image';
  if (cls.includes('notion-text-block')) return 'paragraph';
  return null;
}

function parseImageElement(
  img: HTMLImageElement,
  stats: ParseStats,
  caption?: string | null
): ParsedBlockNode | null {
  const rawSrc = (
    img.getAttribute('src') ||
    img.getAttribute('data-src') ||
    img.getAttribute('data-lazy-src') ||
    ''
  ).trim();
  const alt = caption ?? (img.getAttribute('alt') ?? '').trim();
  return registerImageUrl(rawSrc, alt, stats);
}

function parseNotionDivBlock(
  el: Element,
  notionType: BlockEditorBlockType,
  stats: ParseStats
): ParsedBlockNode[] {
  if (notionType === 'divider') {
    return [{ type: 'divider', content: '', children: [] }];
  }

  if (notionType === 'image') {
    const img = el.querySelector('img');
    const caption = el.querySelector('figcaption')?.textContent?.trim() ?? null;
    if (img) {
      const node = parseImageElement(img, stats, caption);
      if (node) return [node];
    }
    return [
      {
        type: 'image',
        content: '',
        imageUrl: null,
        imageCaption: caption || 'Imagem do Notion (cole o print ou envie o arquivo)',
        children: [],
      },
    ];
  }

  // Separa os blocos filhos com data-block-id (ou notion-*-block) do texto próprio deste bloco
  const nestedBlockEls = Array.from(el.querySelectorAll(':scope [data-block-id], :scope .notion-selectable')).filter(
    (candidate) => {
      if (candidate === el) return false;
      // Mantém apenas os filhos diretos deste bloco
      let parent = candidate.parentElement;
      while (parent && parent !== el) {
        if (parent.hasAttribute('data-block-id') || parent.classList.contains('notion-selectable')) {
          return false;
        }
        parent = parent.parentElement;
      }
      return true;
    }
  );

  const children: ParsedBlockNode[] = [];
  for (const childEl of nestedBlockEls) {
    children.push(...parseHtmlElement(childEl, stats));
  }

  // Extrai o texto próprio ignorando os sub-blocos
  const clone = el.cloneNode(true) as Element;
  for (const nested of Array.from(clone.querySelectorAll('[data-block-id], .notion-selectable'))) {
    nested.remove();
  }
  const ownText =
    notionType === 'code'
      ? (clone.textContent ?? '').replace(/\r\n/g, '\n').trimEnd()
      : Array.from(clone.childNodes)
          .map(extractInlineMarkdown)
          .join('')
          .replace(/\s+/g, ' ')
          .trim();

  if (!ownText && children.length === 0) return [];

  return [
    {
      type: notionType,
      content: ownText.slice(0, MAX_BLOCK_CONTENT_LENGTH),
      isOpen: notionType === 'toggle' ? children.length > 0 : undefined,
      children,
    },
  ];
}

function parseHtmlElement(el: Element, stats: ParseStats): ParsedBlockNode[] {
  const tag = el.tagName.toLowerCase();

  if (tag === 'script' || tag === 'style' || tag === 'meta' || tag === 'link' || tag === 'svg') {
    return [];
  }

  if (tag === 'hr') {
    return [{ type: 'divider', content: '', children: [] }];
  }

  if (tag === 'img') {
    const node = parseImageElement(el as HTMLImageElement, stats);
    return node ? [node] : [];
  }

  if (tag === 'figure') {
    const img = el.querySelector('img');
    if (img) {
      const caption = el.querySelector('figcaption')?.textContent?.trim() ?? null;
      const node = parseImageElement(img, stats, caption);
      if (node) return [node];
      return [
        {
          type: 'image',
          content: '',
          imageUrl: null,
          imageCaption: caption || 'Imagem do Notion (cole o print ou envie o arquivo)',
          children: [],
        },
      ];
    }
    return parseChildNodes(el, stats);
  }

  if (tag === 'details') {
    const summary = el.querySelector(':scope > summary');
    const title = summary
      ? Array.from(summary.childNodes)
          .map(extractInlineMarkdown)
          .join('')
          .replace(/\s+/g, ' ')
          .trim()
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
    const text = Array.from(el.childNodes)
      .map(extractInlineMarkdown)
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return [];
    return [{ type, content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: [] }];
  }

  if (tag === 'pre') {
    const codeText = (el.textContent ?? '').replace(/\r\n/g, '\n').trimEnd();
    if (!codeText) return [];
    return [{ type: 'code', content: codeText.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: [] }];
  }

  if (tag === 'blockquote') {
    const text = Array.from(el.childNodes)
      .map(extractInlineMarkdown)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const childNodes = Array.from(el.children).flatMap((c) =>
      c.tagName.toLowerCase() === 'p' ? [] : parseHtmlElement(c, stats)
    );
    if (!text && childNodes.length === 0) return [];
    return [{ type: 'callout', content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: childNodes }];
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

      const nestedDetails = child.querySelector(':scope > details');
      if (nestedDetails) {
        out.push(...parseHtmlElement(nestedDetails, stats));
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
          gTag === 'pre' ||
          gTag === 'div'
        ) {
          children.push(...parseHtmlElement(grand, stats));
        }
      }

      if (!text && children.length === 0) continue;

      const nodeType: BlockEditorBlockType = isToggleList
        ? 'toggle'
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
    const text = Array.from(el.childNodes)
      .map(extractInlineMarkdown)
      .join('')
      .replace(/\r?\n/g, ' ')
      .trim();
    const out: ParsedBlockNode[] = [];
    if (text) {
      out.push({ type: 'paragraph', content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: [] });
    }
    for (const img of imgs) {
      const node = parseImageElement(img, stats);
      if (node) out.push(node);
    }
    return out;
  }

  if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'body') {
    const notionType = detectNotionBlockClass(el);
    if (notionType) {
      return parseNotionDivBlock(el, notionType, stats);
    }
    const nested = parseChildNodes(el, stats);
    if (nested.length > 0) return nested;
    const text = getDirectInlineMarkdown(el);
    if (text) {
      return [{ type: 'paragraph', content: text.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: [] }];
    }
    return [];
  }

  return parseChildNodes(el, stats);
}

function parseChildNodes(parent: Element, stats: ParseStats): ParsedBlockNode[] {
  const out: ParsedBlockNode[] = [];
  let inlineBuffer = '';

  const flushBuffer = () => {
    const cleaned = inlineBuffer.replace(/\s+/g, ' ').trim();
    inlineBuffer = '';
    if (cleaned) {
      out.push({ type: 'paragraph', content: cleaned.slice(0, MAX_BLOCK_CONTENT_LENGTH), children: [] });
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
    if (isInline && !el.querySelector('img, details, ul, ol, figure, div, p, [data-block-id]')) {
      inlineBuffer += extractInlineMarkdown(el);
      continue;
    }
    flushBuffer();
    out.push(...parseHtmlElement(el, stats));
  }

  flushBuffer();
  return out;
}

// ──────────────────────────────────────────────────────────────────────────────
// 3. Parser de Texto / Markdown identado (fallback universal)
// ──────────────────────────────────────────────────────────────────────────────

export function parsePlainTextToBlocks(rawText: string): ClipboardParseResult {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const root: ParsedBlockNode[] = [];
  const stack: { indent: number; node: ParsedBlockNode }[] = [];
  const stats: ParseStats = {
    imageCount: 0,
    hasExpiringNotionImage: false,
    skippedUnsupportedImages: 0,
  };

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const expanded = rawLine.replace(/\t/g, '    ');
    const indent = expanded.length - expanded.trimStart().length;
    const trimmed = expanded.trim();

    let node: ParsedBlockNode | null = null;

    // Imagem em Markdown: ![legenda](url)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      const imgNode = registerImageUrl(imgMatch[2].trim(), imgMatch[1].trim(), stats);
      node = imgNode ?? {
        type: 'image',
        content: '',
        imageUrl: null,
        imageCaption: imgMatch[1].trim() || 'Imagem do Notion (cole o print ou envie o arquivo)',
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
    } else if (/^[-*•+]\s+\[([ xX])\]\s+/.test(trimmed)) {
      const checked = /^[-*•+]\s+\[[xX]\]\s+/.test(trimmed);
      node = {
        type: 'bullet',
        content: `${checked ? '✅ ' : '☐ '}${trimmed.replace(/^[-*•+]\s+\[[ xX]\]\s+/, '').trim()}`,
        children: [],
      };
    } else if (/^[-*•+]\s+/.test(trimmed)) {
      node = {
        type: 'bullet',
        content: trimmed.replace(/^[-*•+]\s+/, '').trim(),
        children: [],
      };
    } else if (/^\d+\.\s+/.test(trimmed)) {
      node = {
        type: 'numbered',
        content: trimmed.replace(/^\d+\.\s+/, '').trim(),
        children: [],
      };
    } else if (/^[▸▾▶▼]\s*/.test(trimmed)) {
      node = {
        type: 'toggle',
        content: trimmed.replace(/^[▸▾▶▼]\s*/, '').trim(),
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
    skippedUnsupportedImages: stats.skippedUnsupportedImages,
    source: root.length > 0 ? 'markdown' : 'none',
    detectedTypes: [],
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 4. Entrypoints públicos
// ──────────────────────────────────────────────────────────────────────────────

export function parseNotionClipboardData(
  htmlData: string,
  plainData: string,
  options?: { notionJson?: string; allowSinglePlainParagraph?: boolean; detectedTypes?: string[] }
): ClipboardParseResult {
  const detectedTypes = options?.detectedTypes ?? [];

  // Estratégia A: JSON nativo do Notion (fidelidade máxima)
  if (options?.notionJson) {
    const notionRes = parseNotionJsonPayload(options.notionJson);
    if (notionRes && notionRes.nodes.length > 0) {
      return { ...notionRes, detectedTypes };
    }
  }

  // Estratégia B: HTML rico (Notion Export, Notion Web/Desktop, Google Docs, Web)
  const hasHtml = Boolean(htmlData && htmlData.trim());
  const isRichHtml =
    hasHtml &&
    (/<(details|summary|ul|ol|li|h1|h2|h3|h4|figure|img|blockquote|pre|hr|strong|b|em|i|s|del|code|a)\b/i.test(
      htmlData
    ) ||
      /notion-|data-block-id|font-weight\s*:|font-style\s*:|text-decoration\s*:/i.test(htmlData) ||
      (htmlData.match(/<(p|div)\b/gi)?.length ?? 0) >= 2);

  if (isRichHtml && typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlData, 'text/html');
    const stats: ParseStats = {
      imageCount: 0,
      hasExpiringNotionImage: false,
      skippedUnsupportedImages: 0,
    };
    const nodes = parseChildNodes(doc.body, stats);

    const isSinglePlainText =
      nodes.length === 1 &&
      nodes[0].type === 'paragraph' &&
      nodes[0].children.length === 0 &&
      !/(\*\*|\*|~~|`|\[\S+\]\()/.test(nodes[0].content);

    if (nodes.length > 0 && (!isSinglePlainText || options?.allowSinglePlainParagraph)) {
      return {
        nodes,
        imageCount: stats.imageCount,
        hasExpiringNotionImage: stats.hasExpiringNotionImage,
        skippedUnsupportedImages: stats.skippedUnsupportedImages,
        source: 'html',
        detectedTypes,
      };
    }
  }

  // Estratégia C: Markdown / Texto identado multi-linha
  if (
    plainData &&
    (plainData.includes('\n') || /^(\s*[-*•+#>▸▾▶▼]|\s*\d+\.|!\[)/m.test(plainData))
  ) {
    const md = parsePlainTextToBlocks(plainData);
    if (
      md.nodes.length > 1 ||
      (md.nodes.length === 1 &&
        (md.nodes[0].type !== 'paragraph' ||
          md.nodes[0].children.length > 0 ||
          options?.allowSinglePlainParagraph))
    ) {
      return { ...md, detectedTypes };
    }
  }

  // Estratégia D: Um único parágrafo simples (usado no paste global e no modal)
  if (options?.allowSinglePlainParagraph && plainData && plainData.trim()) {
    return {
      nodes: [
        {
          type: 'paragraph',
          content: plainData.trim().slice(0, MAX_BLOCK_CONTENT_LENGTH),
          children: [],
        },
      ],
      imageCount: 0,
      hasExpiringNotionImage: false,
      skippedUnsupportedImages: 0,
      source: 'plain',
      detectedTypes,
    };
  }

  return {
    nodes: [],
    imageCount: 0,
    hasExpiringNotionImage: false,
    skippedUnsupportedImages: 0,
    source: 'none',
    detectedTypes,
  };
}

/** Lê todos os formatos disponíveis no DataTransfer de um evento de paste (incluindo JSON nativo do Notion). */
export function parseNotionDataTransfer(
  dt: DataTransfer,
  options?: { allowSinglePlainParagraph?: boolean }
): ClipboardParseResult {
  const detectedTypes = Array.from(dt.types ?? []);
  let notionJson = '';
  for (const t of detectedTypes) {
    if (/_notion-blocks/i.test(t) || /notion.*block/i.test(t)) {
      const candidate = dt.getData(t);
      if (candidate && candidate.trim().length > 2) {
        notionJson = candidate;
        break;
      }
    }
  }

  const htmlData = dt.getData('text/html') || '';
  const plainData = dt.getData('text/plain') || '';

  return parseNotionClipboardData(htmlData, plainData, {
    notionJson,
    allowSinglePlainParagraph: options?.allowSinglePlainParagraph,
    detectedTypes,
  });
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
