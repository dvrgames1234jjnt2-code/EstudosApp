export type BlockEditorBlockType =
  | 'toggle'
  | 'paragraph'
  | 'heading_1'
  | 'heading_2'
  | 'heading_3'
  | 'bullet'
  | 'numbered'
  | 'callout'
  | 'image'
  | 'divider'
  | 'code';

export interface BlockEditorPage {
  id: string;
  title: string;
  icon: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BlockEditorBlock {
  id: string;
  pageId: string;
  parentId: string | null;
  type: BlockEditorBlockType;
  content: string;
  imageUrl?: string | null;
  imageCaption?: string | null;
  imageWidthPct?: number | null;
  icon?: string | null;
  color?: string | null;
  isOpen: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BlockEditorSnapshot {
  pages: BlockEditorPage[];
  blocks: BlockEditorBlock[];
  missingTables?: boolean;
  setupHint?: string;
}

export const BLOCK_EDITOR_TYPES: readonly BlockEditorBlockType[] = [
  'toggle',
  'paragraph',
  'heading_1',
  'heading_2',
  'heading_3',
  'bullet',
  'numbered',
  'callout',
  'image',
  'divider',
  'code',
] as const;

export const MAX_BLOCK_CONTENT_LENGTH = 8000;
export const MAX_BLOCK_TITLE_LENGTH = 200;
export const MAX_IMAGE_DATA_URL_LENGTH = 2_800_000; // ~2 MB binary image in base64

export const STATUS_DOT_EMOJIS = [
  { emoji: '🟢', label: 'Verde (Fácil / Dominada)' },
  { emoji: '🟠', label: 'Laranja (Atenção)' },
  { emoji: '🔵', label: 'Azul (Revisar)' },
  { emoji: '🟡', label: 'Amarelo (Dúvida)' },
  { emoji: '🔴', label: 'Vermelho (Difícil)' },
  { emoji: '✅', label: 'Concluído' },
  { emoji: '📝', label: 'Questões' },
  { emoji: '⭐', label: 'Importante' },
] as const;

export const BLOCK_TEXT_COLORS = [
  { id: 'default', label: 'Padrão', className: 'text-[#e8e8e6]' },
  { id: 'gray', label: 'Cinza', className: 'text-[#9b9a97]' },
  { id: 'green', label: 'Verde', className: 'text-emerald-400' },
  { id: 'orange', label: 'Laranja', className: 'text-orange-400' },
  { id: 'blue', label: 'Azul', className: 'text-sky-400' },
  { id: 'yellow', label: 'Amarelo', className: 'text-amber-300' },
  { id: 'red', label: 'Vermelho', className: 'text-rose-400' },
  { id: 'purple', label: 'Roxo', className: 'text-purple-400' },
] as const;

export function getBlockTextColorClass(color?: string | null): string {
  if (!color) return 'text-[#e8e8e6]';
  const match = BLOCK_TEXT_COLORS.find((c) => c.id === color);
  return match ? match.className : 'text-[#e8e8e6]';
}

export function isValidBlockType(value: unknown): value is BlockEditorBlockType {
  return (
    typeof value === 'string' &&
    (BLOCK_EDITOR_TYPES as readonly string[]).includes(value)
  );
}

/**
 * Permite apenas URLs http(s) válidas ou data URIs de imagem raster segura (png/jpeg/webp/gif).
 * Bloqueia javascript:, data:text/html, data:image/svg+xml e outros esquemas perigosos.
 */
export function isSafeBlockImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:')) {
    if (trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) return false;
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeImageWidth(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 100;
  return Math.max(25, Math.min(100, Math.round(num)));
}

export function makeBlockEditorId(prefix: 'bpg' | 'blk'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function buildChildrenMap(
  blocks: BlockEditorBlock[]
): Map<string | null, BlockEditorBlock[]> {
  const map = new Map<string | null, BlockEditorBlock[]>();
  for (const blk of blocks) {
    const key = blk.parentId ?? null;
    const list = map.get(key) ?? [];
    list.push(blk);
    map.set(key, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }
  return map;
}

export function buildPageChildrenMap(
  pages: BlockEditorPage[]
): Map<string | null, BlockEditorPage[]> {
  const map = new Map<string | null, BlockEditorPage[]>();
  for (const pg of pages) {
    const key = pg.parentId ?? null;
    const list = map.get(key) ?? [];
    list.push(pg);
    map.set(key, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }
  return map;
}

export function isBlockDescendant(
  blocks: BlockEditorBlock[],
  possibleParentId: string | null,
  targetBlockId: string
): boolean {
  if (!possibleParentId) return false;
  if (possibleParentId === targetBlockId) return true;
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const visited = new Set<string>([targetBlockId]);
  let cursor: string | null = possibleParentId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

export function collectSubtreeIds(
  blocks: BlockEditorBlock[],
  rootId: string
): string[] {
  const childrenMap = buildChildrenMap(blocks);
  const result: string[] = [];
  const stack = [rootId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    result.push(current);
    const children = childrenMap.get(current) ?? [];
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i].id);
    }
  }
  return result;
}

export function flattenVisibleBlocks(
  blocks: BlockEditorBlock[],
  parentId: string | null = null,
  out: BlockEditorBlock[] = [],
  childrenMap?: Map<string | null, BlockEditorBlock[]>
): BlockEditorBlock[] {
  const map = childrenMap ?? buildChildrenMap(blocks);
  const siblings = map.get(parentId) ?? [];
  for (const blk of siblings) {
    out.push(blk);
    if (blk.type !== 'toggle' || blk.isOpen) {
      flattenVisibleBlocks(blocks, blk.id, out, map);
    }
  }
  return out;
}

/** Calcula o índice numérico de blocos do tipo 'numbered' entre irmãos consecutivos */
export function getNumberedIndex(
  siblings: BlockEditorBlock[],
  blockId: string
): number {
  let count = 0;
  for (const sib of siblings) {
    if (sib.type === 'numbered') {
      count += 1;
    } else {
      count = 0;
    }
    if (sib.id === blockId) return Math.max(1, count);
  }
  return 1;
}

/** Reordena irmãos e normaliza sortOrder em passos de 1 */
export function reindexSiblings(
  blocks: BlockEditorBlock[],
  pageId: string,
  parentId: string | null
): BlockEditorBlock[] {
  const siblings = blocks
    .filter((b) => b.pageId === pageId && (b.parentId ?? null) === (parentId ?? null))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  const orderMap = new Map<string, number>();
  siblings.forEach((sib, idx) => orderMap.set(sib.id, idx));
  return blocks.map((b) =>
    orderMap.has(b.id) ? { ...b, sortOrder: orderMap.get(b.id)! } : b
  );
}

/** Helper para alternar ou substituir emoji de status no final do texto do bloco */
export function toggleTrailingStatusEmoji(text: string, emoji: string): string {
  const statusRegex = /\s*(🟢|🟠|🔵|🟡|🔴|✅|⭐)\s*$/u;
  const trimmed = text.replace(/\s+$/g, '');
  const match = trimmed.match(statusRegex);
  if (match && match[1] === emoji) {
    return trimmed.replace(statusRegex, '').trimEnd();
  }
  const withoutOld = trimmed.replace(statusRegex, '').trimEnd();
  return withoutOld ? `${withoutOld} ${emoji}` : emoji;
}

/** Modelo inicial fiel ao print de exemplo (Porcentagem -> Questões -> Caso 1 -> 29 -> Resposta) */
export function buildSampleTemplateBlocks(pageId: string): BlockEditorBlock[] {
  const now = new Date().toISOString();
  const qRoot = makeBlockEditorId('blk');
  const caso1 = makeBlockEditorId('blk');
  const caso2 = makeBlockEditorId('blk');
  const caso3 = makeBlockEditorId('blk');
  const caso4 = makeBlockEditorId('blk');
  const caso5 = makeBlockEditorId('blk');
  const q29 = makeBlockEditorId('blk');

  const mk = (
    id: string,
    parentId: string | null,
    type: BlockEditorBlockType,
    content: string,
    sortOrder: number,
    isOpen = false
  ): BlockEditorBlock => ({
    id,
    pageId,
    parentId,
    type,
    content,
    isOpen,
    sortOrder,
    createdAt: now,
    updatedAt: now,
  });

  return [
    mk(qRoot, null, 'toggle', '📝 Questões', 0, true),
    mk(caso1, qRoot, 'toggle', 'Caso 1 → Comparação', 0, true),
    mk(makeBlockEditorId('blk'), caso1, 'toggle', '3 🟢', 0, false),
    mk(makeBlockEditorId('blk'), caso1, 'toggle', '18 🟠', 1, false),
    mk(makeBlockEditorId('blk'), caso1, 'toggle', '24 🟢', 2, false),
    mk(q29, caso1, 'toggle', '29 🟢', 3, true),
    mk(
      makeBlockEditorId('blk'),
      q29,
      'paragraph',
      'Cole aqui a imagem da questão (Ctrl+V) ou digite "/" para adicionar imagem, texto ou toggle.',
      0,
      false
    ),
    mk(makeBlockEditorId('blk'), q29, 'toggle', 'Resposta', 1, false),
    mk(makeBlockEditorId('blk'), caso1, 'toggle', '30 🟢', 4, false),
    mk(makeBlockEditorId('blk'), caso1, 'toggle', '32 🔵', 5, false),
    mk(makeBlockEditorId('blk'), caso1, 'toggle', '33 🔵', 6, false),
    mk(caso2, qRoot, 'toggle', 'Caso 2 → Situação', 1, false),
    mk(caso3, qRoot, 'toggle', 'Caso 3 → Aumento', 2, false),
    mk(caso4, qRoot, 'toggle', 'Caso 4 → Desconto', 3, false),
    mk(caso5, qRoot, 'toggle', 'Caso 5 → % de %', 4, false),
  ];
}
