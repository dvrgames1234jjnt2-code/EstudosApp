import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { requireAdminUser } from '@/lib/serverAuth';
import {
  isBlockDescendant,
  isSafeBlockImageUrl,
  isValidBlockType,
  MAX_BLOCK_CONTENT_LENGTH,
  MAX_BLOCK_TITLE_LENGTH,
  sanitizeImageWidth,
  type BlockEditorBlock,
  type BlockEditorPage,
} from '@/types/blocosEditor';

const SETUP_HINT =
  'Execute o arquivo setup_blocos_editor_admin.sql no SQL Editor do Supabase para salvar seus blocos na nuvem.';

const RLS_HINT =
  'Permissão bloqueada pelo RLS do Supabase. Confirme que seu e-mail de administrador está em public.notion_blocks_admins e execute novamente o setup_blocos_editor_admin.sql (ou configure SUPABASE_SERVICE_ROLE_KEY no servidor).';

const ID_PATTERN = /^[a-zA-Z0-9_-]{4,80}$/;

function getBlocosEditorSupabase(authToken: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder';
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${authToken}` } },
  });
}

function isMissingTableError(error: { code?: string; message?: string; details?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code ?? '');
  if (code === '42P01' || code === 'PGRST205') return true;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return (
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function isRlsError(error: { code?: string; message?: string; details?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code ?? '');
  if (code === '42501') return true;
  const msg = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return msg.includes('row-level security policy') || msg.includes('permission denied');
}

function formatDbErrorResponse(error: { code?: string; message?: string; details?: string }) {
  if (isMissingTableError(error)) {
    return NextResponse.json({ missingTables: true, setupHint: SETUP_HINT }, { status: 503 });
  }
  if (isRlsError(error)) {
    return NextResponse.json({ error: RLS_HINT, rlsError: true }, { status: 403 });
  }
  return NextResponse.json({ error: error.message || 'Erro no banco de dados.' }, { status: 500 });
}

function isValidId(raw: unknown): raw is string {
  return typeof raw === 'string' && ID_PATTERN.test(raw.trim());
}

function safeIso(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return fallback;
  return new Date(parsed).toISOString();
}

interface RawPageRow {
  id: string;
  title: string;
  icon: string;
  parent_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface RawBlockRow {
  id: string;
  page_id: string;
  parent_id: string | null;
  type: string;
  content: string;
  image_url: string | null;
  image_caption: string | null;
  image_width_pct: number | null;
  icon: string | null;
  color: string | null;
  is_open: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function mapPageRow(row: RawPageRow): BlockEditorPage {
  return {
    id: row.id,
    title: row.title || 'Nova página',
    icon: row.icon || '📄',
    parentId: row.parent_id ?? null,
    sortOrder: Number.isFinite(row.sort_order) ? row.sort_order : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapBlockRow(row: RawBlockRow): BlockEditorBlock {
  return {
    id: row.id,
    pageId: row.page_id,
    parentId: row.parent_id ?? null,
    type: isValidBlockType(row.type) ? row.type : 'paragraph',
    content: typeof row.content === 'string' ? row.content : '',
    imageUrl: isSafeBlockImageUrl(row.image_url) ? row.image_url : null,
    imageCaption: typeof row.image_caption === 'string' ? row.image_caption : null,
    imageWidthPct: sanitizeImageWidth(row.image_width_pct),
    icon: typeof row.icon === 'string' ? row.icon : null,
    color: typeof row.color === 'string' ? row.color : null,
    isOpen: Boolean(row.is_open),
    sortOrder: Number.isFinite(row.sort_order) ? row.sort_order : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchAllRows<T>(
  table: 'blocos_editor_pages' | 'blocos_editor_blocks',
  selectCols: string,
  authToken: string
): Promise<{ data: T[]; error: { code?: string; message?: string; details?: string } | null }> {
  const sb = getBlocosEditorSupabase(authToken);
  const pageSize = 1000;
  const out: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await sb
      .from(table)
      .select(selectCols)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) return { data: [], error };
    const batch = Array.isArray(data) ? (data as unknown as T[]) : [];
    out.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return { data: out, error: null };
}

function sanitizePageInput(raw: Record<string, unknown>, userId: string): Record<string, unknown> | null {
  if (!isValidId(raw.id)) return null;
  const now = new Date().toISOString();
  const parentId = raw.parentId ? (isValidId(raw.parentId) ? raw.parentId.trim() : null) : null;
  if (parentId === raw.id.trim()) return null;

  const title =
    typeof raw.title === 'string'
      ? raw.title.replace(/\r?\n/g, ' ').slice(0, MAX_BLOCK_TITLE_LENGTH)
      : 'Nova página';
  const icon =
    typeof raw.icon === 'string' && raw.icon.trim()
      ? raw.icon.trim().slice(0, 12)
      : '📄';
  const sortOrder = Number.isFinite(Number(raw.sortOrder))
    ? Math.max(0, Math.round(Number(raw.sortOrder)))
    : 0;

  return {
    id: raw.id.trim(),
    title,
    icon,
    parent_id: parentId,
    sort_order: sortOrder,
    created_by: userId,
    created_at: safeIso(raw.createdAt, now),
    updated_at: now,
  };
}

function sanitizeBlockInput(raw: Record<string, unknown>, userId: string): Record<string, unknown> | null {
  if (!isValidId(raw.id) || !isValidId(raw.pageId)) return null;
  const now = new Date().toISOString();
  const parentId = raw.parentId ? (isValidId(raw.parentId) ? raw.parentId.trim() : null) : null;
  if (parentId === raw.id.trim()) return null;

  const type = isValidBlockType(raw.type) ? raw.type : 'paragraph';
  const content =
    typeof raw.content === 'string'
      ? raw.content.slice(0, MAX_BLOCK_CONTENT_LENGTH)
      : '';
  let imageUrl: string | null = null;
  if (raw.imageUrl !== undefined && raw.imageUrl !== null && raw.imageUrl !== '') {
    if (!isSafeBlockImageUrl(raw.imageUrl)) {
      return null;
    }
    imageUrl = raw.imageUrl.trim();
  }
  const imageCaption =
    typeof raw.imageCaption === 'string' && raw.imageCaption.trim()
      ? raw.imageCaption.slice(0, 300)
      : null;
  const icon =
    typeof raw.icon === 'string' && raw.icon.trim()
      ? raw.icon.trim().slice(0, 12)
      : null;
  const color =
    typeof raw.color === 'string' && raw.color.trim()
      ? raw.color.trim().slice(0, 24)
      : null;
  const sortOrder = Number.isFinite(Number(raw.sortOrder))
    ? Math.max(0, Math.round(Number(raw.sortOrder)))
    : 0;

  return {
    id: raw.id.trim(),
    page_id: raw.pageId.trim(),
    parent_id: parentId,
    type,
    content,
    image_url: imageUrl,
    image_caption: imageCaption,
    image_width_pct: sanitizeImageWidth(raw.imageWidthPct),
    icon,
    color,
    is_open: Boolean(raw.isOpen),
    sort_order: sortOrder,
    created_by: userId,
    created_at: safeIso(raw.createdAt, now),
    updated_at: now,
  };
}

function hasPageCycle(
  existingPages: RawPageRow[],
  pageId: string,
  possibleParentId: string | null
): boolean {
  if (!possibleParentId) return false;
  if (possibleParentId === pageId) return true;
  const byId = new Map(existingPages.map((p) => [p.id, p]));
  const visited = new Set<string>([pageId]);
  let cursor: string | null = possibleParentId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = byId.get(cursor)?.parent_id ?? null;
  }
  return false;
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) return auth.response;

  try {
    const [pagesRes, blocksRes] = await Promise.all([
      fetchAllRows<RawPageRow>(
        'blocos_editor_pages',
        'id, title, icon, parent_id, sort_order, created_at, updated_at',
        auth.token
      ),
      fetchAllRows<RawBlockRow>(
        'blocos_editor_blocks',
        'id, page_id, parent_id, type, content, image_url, image_caption, image_width_pct, icon, color, is_open, sort_order, created_at, updated_at',
        auth.token
      ),
    ]);

    if (isMissingTableError(pagesRes.error) || isMissingTableError(blocksRes.error)) {
      return NextResponse.json({
        pages: [],
        blocks: [],
        missingTables: true,
        setupHint: SETUP_HINT,
      });
    }

    if (pagesRes.error || blocksRes.error) {
      return formatDbErrorResponse((pagesRes.error ?? blocksRes.error)!);
    }

    return NextResponse.json({
      pages: pagesRes.data.map(mapPageRow),
      blocks: blocksRes.data.map(mapBlockRow),
      missingTables: false,
    });
  } catch {
    return NextResponse.json(
      { error: 'Erro ao carregar o editor de blocos.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const sb = getBlocosEditorSupabase(auth.token);

    if (action === 'upsertPage') {
      const rawPage = body.page;
      if (!rawPage || typeof rawPage !== 'object' || Array.isArray(rawPage)) {
        return NextResponse.json({ error: 'Página inválida.' }, { status: 400 });
      }
      const row = sanitizePageInput(rawPage as Record<string, unknown>, auth.user.id);
      if (!row) {
        return NextResponse.json({ error: 'Dados da página inválidos.' }, { status: 400 });
      }

      if (row.parent_id) {
        const pagesRes = await fetchAllRows<RawPageRow>(
          'blocos_editor_pages',
          'id, parent_id, sort_order, created_at, title, icon, updated_at',
          auth.token
        );
        if (isMissingTableError(pagesRes.error)) {
          return NextResponse.json({ missingTables: true, setupHint: SETUP_HINT }, { status: 503 });
        }
        if (pagesRes.error) {
          return formatDbErrorResponse(pagesRes.error);
        }
        if (hasPageCycle(pagesRes.data, String(row.id), String(row.parent_id))) {
          return NextResponse.json(
            { error: 'Não é possível mover uma página para dentro de si mesma.' },
            { status: 400 }
          );
        }
      }

      const { error } = await sb
        .from('blocos_editor_pages')
        .upsert(row, { onConflict: 'id' });
      if (error) {
        return formatDbErrorResponse(error);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'deletePage') {
      const pageId = body.pageId;
      if (!isValidId(pageId)) {
        return NextResponse.json({ error: 'ID de página inválido.' }, { status: 400 });
      }
      const { error } = await sb
        .from('blocos_editor_pages')
        .delete()
        .eq('id', pageId.trim());
      if (error) {
        return formatDbErrorResponse(error);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'upsertBlocks') {
      const rawBlocks = Array.isArray(body.blocks) ? body.blocks : [];
      if (rawBlocks.length === 0) {
        return NextResponse.json({ ok: true });
      }
      if (rawBlocks.length > 500) {
        return NextResponse.json(
          { error: 'Envie no máximo 500 blocos por operação.' },
          { status: 400 }
        );
      }

      const rows: Record<string, unknown>[] = [];
      for (const item of rawBlocks) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const sanitized = sanitizeBlockInput(item as Record<string, unknown>, auth.user.id);
        if (!sanitized) {
          return NextResponse.json(
            { error: 'Um ou mais blocos possuem dados ou URL de imagem inválidos.' },
            { status: 400 }
          );
        }
        rows.push(sanitized);
      }

      if (rows.length === 0) {
        return NextResponse.json({ error: 'Nenhum bloco válido recebido.' }, { status: 400 });
      }

      // Verifica ciclos de parent_id entre os blocos enviados e os existentes na mesma página
      const hasParented = rows.some((r) => Boolean(r.parent_id));
      if (hasParented) {
        const pageIds = Array.from(new Set(rows.map((r) => String(r.page_id))));
        const { data: existingRows, error: exErr } = await sb
          .from('blocos_editor_blocks')
          .select('id, page_id, parent_id, type, content, image_url, image_caption, image_width_pct, icon, color, is_open, sort_order, created_at, updated_at')
          .in('page_id', pageIds);
        if (exErr) {
          return formatDbErrorResponse(exErr);
        }

        const mergedById = new Map<string, BlockEditorBlock>();
        for (const r of (existingRows ?? []) as RawBlockRow[]) {
          mergedById.set(r.id, mapBlockRow(r));
        }
        for (const r of rows) {
          const id = String(r.id);
          mergedById.set(id, {
            id,
            pageId: String(r.page_id),
            parentId: r.parent_id ? String(r.parent_id) : null,
            type: isValidBlockType(r.type) ? r.type : 'paragraph',
            content: String(r.content ?? ''),
            isOpen: Boolean(r.is_open),
            sortOrder: Number(r.sort_order ?? 0),
            createdAt: String(r.created_at),
            updatedAt: String(r.updated_at),
          });
        }
        const mergedList = Array.from(mergedById.values());
        for (const r of rows) {
          if (r.parent_id && isBlockDescendant(mergedList, String(r.parent_id), String(r.id))) {
            return NextResponse.json(
              { error: 'Não é possível mover um bloco para dentro de um de seus sub-blocos.' },
              { status: 400 }
            );
          }
        }
      }

      // Ordena para que pais sejam inseridos antes de filhos na mesma operação
      const pending = [...rows];
      const insertedIds = new Set<string>();
      const batchIdSet = new Set(rows.map((r) => String(r.id)));
      const ordered: Record<string, unknown>[] = [];
      let safety = 0;
      while (pending.length > 0 && safety < rows.length + 5) {
        safety += 1;
        const nextRound: Record<string, unknown>[] = [];
        for (const r of pending) {
          const pId = r.parent_id ? String(r.parent_id) : null;
          if (!pId || !batchIdSet.has(pId) || insertedIds.has(pId)) {
            ordered.push(r);
            insertedIds.add(String(r.id));
          } else {
            nextRound.push(r);
          }
        }
        if (nextRound.length === pending.length) {
          ordered.push(...nextRound);
          break;
        }
        pending.length = 0;
        pending.push(...nextRound);
      }

      const chunkSize = 150;
      for (let i = 0; i < ordered.length; i += chunkSize) {
        const chunk = ordered.slice(i, i + chunkSize);
        const { error } = await sb
          .from('blocos_editor_blocks')
          .upsert(chunk, { onConflict: 'id' });
        if (error) {
          return formatDbErrorResponse(error);
        }
      }

      return NextResponse.json({ ok: true });
    }

    if (action === 'deleteBlocks') {
      const rawIds = Array.isArray(body.blockIds) ? body.blockIds : [];
      const ids = rawIds.filter(isValidId).map((id) => id.trim());
      if (ids.length === 0) {
        return NextResponse.json({ ok: true });
      }
      if (ids.length > 500) {
        return NextResponse.json(
          { error: 'Limite de 500 blocos por exclusão.' },
          { status: 400 }
        );
      }
      const { error } = await sb
        .from('blocos_editor_blocks')
        .delete()
        .in('id', ids);
      if (error) {
        return formatDbErrorResponse(error);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'importPagesAndBlocks') {
      const rawPages = Array.isArray(body.pages) ? body.pages : [];
      const rawBlocks = Array.isArray(body.blocks) ? body.blocks : [];
      if (rawPages.length > 200 || rawBlocks.length > 2000) {
        return NextResponse.json(
          { error: 'Arquivo excede o limite de importação (200 páginas / 2000 blocos).' },
          { status: 400 }
        );
      }

      const pageRows: Record<string, unknown>[] = [];
      for (const p of rawPages) {
        if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
        const sanitized = sanitizePageInput(p as Record<string, unknown>, auth.user.id);
        if (sanitized) pageRows.push(sanitized);
      }

      const blockRows: Record<string, unknown>[] = [];
      for (const b of rawBlocks) {
        if (!b || typeof b !== 'object' || Array.isArray(b)) continue;
        const sanitized = sanitizeBlockInput(b as Record<string, unknown>, auth.user.id);
        if (sanitized) blockRows.push(sanitized);
      }

      if (pageRows.length > 0) {
        const { error } = await sb
          .from('blocos_editor_pages')
          .upsert(pageRows, { onConflict: 'id' });
        if (error) {
          return formatDbErrorResponse(error);
        }
      }

      // Insere blocos em ordem topológica (pais antes de filhos)
      const remaining = [...blockRows];
      const inserted = new Set<string>();
      const validIds = new Set(blockRows.map((r) => String(r.id)));
      const ordered: Record<string, unknown>[] = [];
      let passes = 0;
      while (remaining.length > 0 && passes < 50) {
        passes += 1;
        const deferred: Record<string, unknown>[] = [];
        for (const r of remaining) {
          const pId = r.parent_id ? String(r.parent_id) : null;
          if (!pId || !validIds.has(pId) || inserted.has(pId)) {
            ordered.push(r);
            inserted.add(String(r.id));
          } else {
            deferred.push(r);
          }
        }
        if (deferred.length === remaining.length) break;
        remaining.length = 0;
        remaining.push(...deferred);
      }

      const chunkSize = 150;
      for (let i = 0; i < ordered.length; i += chunkSize) {
        const { error } = await sb
          .from('blocos_editor_blocks')
          .upsert(ordered.slice(i, i + chunkSize), { onConflict: 'id' });
        if (error) {
          return formatDbErrorResponse(error);
        }
      }

      return NextResponse.json({
        ok: true,
        importedPages: pageRows.length,
        importedBlocks: ordered.length,
      });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch {
    return NextResponse.json(
      { error: 'Erro ao salvar alterações no editor de blocos.' },
      { status: 500 }
    );
  }
}
