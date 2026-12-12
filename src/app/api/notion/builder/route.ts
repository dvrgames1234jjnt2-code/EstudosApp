import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabaseServer';

const NOTION_VERSION = '2022-06-28';

function extractCleanId(rawInput: string): string {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  const hashMatch = trimmed.match(/#([0-9a-fA-F]{32}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/);
  const candidate = hashMatch ? hashMatch[1] : trimmed;
  const uuidMatches = candidate.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g);
  if (uuidMatches && uuidMatches.length > 0) {
    return uuidMatches[uuidMatches.length - 1].replace(/-/g, '').toLowerCase();
  }
  const hexMatches = candidate.match(/[0-9a-fA-F]{32}/g);
  if (hexMatches && hexMatches.length > 0) {
    return hexMatches[hexMatches.length - 1].toLowerCase();
  }
  return trimmed.replace(/-/g, '').toLowerCase();
}

function normalizeNotionId(id: string): string {
  const clean = extractCleanId(id);
  if (!/^[0-9a-f]{32}$/.test(clean)) return String(id || '').trim();
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

function isServerSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  return Boolean(url && key && !url.includes('placeholder') && key !== 'placeholder');
}

async function appendNotionChildren(parentBlockId: string, children: unknown[], token: string) {
  const clean = normalizeNotionId(parentBlockId);
  const res = await fetch(`https://api.notion.com/v1/blocks/${clean}/children`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ children }),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function GET(request: NextRequest) {
  const token = request.headers.get('x-notion-token') || process.env.NOTION_TOKEN;
  return NextResponse.json(
    { notionConfigured: Boolean(token) },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('x-notion-token') || process.env.NOTION_TOKEN;
  const body = await request.json().catch(() => ({}));
  const { action } = body as { action?: string };

  // Ações de persistência no Supabase (não dependem de NOTION_TOKEN)
  if (action === 'update_caderno') {
    const { id, block_id, nome, materia, descricao, ordem } = body as {
      id?: string;
      block_id?: string;
      nome?: string;
      materia?: string | null;
      descricao?: string | null;
      ordem?: number | null;
    };
    const trimmedNome = String(nome ?? '').trim();
    if (!trimmedNome || (!id && !block_id)) {
      return NextResponse.json({ saved: false, error: 'Parâmetros inválidos.' }, { status: 400 });
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ saved: false, mode: 'unconfigured' });
    }

    const cleanTarget = extractCleanId(block_id || id || '');
    const canonicalTarget = normalizeNotionId(cleanTarget || block_id || '');
    const sb = createSupabaseServiceClient();
    const payload = {
      nome: trimmedNome,
      materia: materia ? String(materia).trim() : null,
      descricao: descricao ? String(descricao).trim() : null,
    };

    try {
      const { data: existingRows, error: listErr } = await sb
        .from('notion_blocks')
        .select('id, block_id, ordem');

      if (!listErr && Array.isArray(existingRows)) {
        const matched = existingRows.find(
          (r: any) =>
            (id && String(r.id) === String(id)) ||
            (cleanTarget && extractCleanId(String(r.block_id || '')) === cleanTarget)
        );
        if (matched) {
          const updatePayload =
            matched.ordem == null && typeof ordem === 'number'
              ? { ...payload, ordem }
              : payload;
          const { data: updated, error: updErr } = await sb
            .from('notion_blocks')
            .update(updatePayload)
            .eq('id', matched.id)
            .select()
            .maybeSingle();
          if (!updErr && updated) {
            if (cleanTarget) {
              await sb.from('notion_cache_blocos').delete().eq('block_id', `caderno_meta_${cleanTarget}`).then(() => {}, () => {});
            }
            return NextResponse.json({ saved: true, mode: 'notion_blocks', row: updated });
          }
        } else {
          const { data: inserted, error: insErr } = await sb
            .from('notion_blocks')
            .insert({
              block_id: canonicalTarget || block_id || cleanTarget,
              ...payload,
              ...(typeof ordem === 'number' ? { ordem } : {}),
            })
            .select()
            .maybeSingle();
          if (!insErr && inserted) {
            if (cleanTarget) {
              await sb.from('notion_cache_blocos').delete().eq('block_id', `caderno_meta_${cleanTarget}`).then(() => {}, () => {});
            }
            return NextResponse.json({ saved: true, mode: 'notion_blocks', row: inserted });
          }
        }
      }

      if (cleanTarget) {
        const { error: metaErr } = await sb.from('notion_cache_blocos').upsert(
          {
            block_id: `caderno_meta_${cleanTarget}`,
            data_json: payload,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'block_id' }
        );
        if (!metaErr) {
          return NextResponse.json({ saved: true, mode: 'cache_meta' });
        }
      }

      return NextResponse.json({ saved: false, mode: 'error', error: listErr?.message || 'Falha ao atualizar notion_blocks.' });
    } catch (err: any) {
      return NextResponse.json({ saved: false, mode: 'error', error: err?.message || 'Erro interno.' });
    }
  }

  if (action === 'upsert_cache_blocks') {
    const { blockId, blocks } = body as { blockId?: string; blocks?: unknown[] };
    const clean = extractCleanId(blockId || '');
    if (!clean || !Array.isArray(blocks)) {
      return NextResponse.json({ saved: false, error: 'Parâmetros inválidos.' }, { status: 400 });
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ saved: false, mode: 'unconfigured' });
    }
    try {
      const sb = createSupabaseServiceClient();
      const { error } = await sb.from('notion_cache_blocos').upsert(
        {
          block_id: clean,
          data_json: blocks,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'block_id' }
      );
      if (error) {
        return NextResponse.json({ saved: false, error: error.message });
      }
      return NextResponse.json({ saved: true });
    } catch (err: any) {
      return NextResponse.json({ saved: false, error: err?.message || 'Erro interno.' });
    }
  }

  if (action === 'update_questoes_banco') {
    const { casoIds, patch } = body as { casoIds?: string[]; patch?: Record<string, unknown> };
    if (!Array.isArray(casoIds) || casoIds.length === 0 || !patch) {
      return NextResponse.json({ saved: false, error: 'Parâmetros inválidos.' }, { status: 400 });
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ saved: false, mode: 'unconfigured' });
    }
    try {
      const sb = createSupabaseServiceClient();
      const { error } = await sb
        .from('notion_questoes_banco')
        .update(patch)
        .in('caso_id', casoIds);
      if (error) {
        return NextResponse.json({ saved: false, error: error.message });
      }
      return NextResponse.json({ saved: true });
    } catch (err: any) {
      return NextResponse.json({ saved: false, error: err?.message || 'Erro interno.' });
    }
  }

  if (!token) {
    return NextResponse.json({
      syncedToNotion: false,
      reason: 'NOTION_TOKEN não configurado; salvo no Supabase.',
    });
  }

  try {
    if (action === 'create_caso') {
      const { parentBlockId, nome } = body as { parentBlockId?: string; nome?: string };
      if (!parentBlockId || !nome?.trim()) {
        return NextResponse.json({ syncedToNotion: false, reason: 'Parâmetros inválidos.' });
      }
      const result = await appendNotionChildren(
        parentBlockId,
        [
          {
            object: 'block',
            type: 'toggle',
            toggle: {
              rich_text: [{ type: 'text', text: { content: nome.trim() } }],
            },
          },
        ],
        token
      );
      if (!result.ok) {
        return NextResponse.json({
          syncedToNotion: false,
          reason: result.data?.message || `Notion HTTP ${result.status}`,
        });
      }
      const created = result.data?.results?.[0];
      return NextResponse.json({
        syncedToNotion: true,
        blockId: created?.id ?? null,
        block: created ?? null,
      });
    }

    if (action === 'create_questao') {
      const {
        parentBlockId,
        title,
        enunciadoTexto,
        imagensUrls,
        gabaritoTexto,
        gabaritoImagensUrls,
      } = body as {
        parentBlockId?: string;
        title?: string;
        enunciadoTexto?: string;
        imagensUrls?: string[];
        gabaritoTexto?: string;
        gabaritoImagensUrls?: string[];
      };

      if (!parentBlockId || !title?.trim()) {
        return NextResponse.json({ syncedToNotion: false, reason: 'Parâmetros inválidos.' });
      }

      const questaoChildren: unknown[] = [];

      if (enunciadoTexto?.trim()) {
        const chunks = enunciadoTexto.trim().match(/[\s\S]{1,1900}/g) ?? [];
        for (const chunk of chunks) {
          questaoChildren.push({
            object: 'block',
            type: 'paragraph',
            paragraph: {
              rich_text: [{ type: 'text', text: { content: chunk } }],
            },
          });
        }
      }

      for (const imgUrl of imagensUrls ?? []) {
        if (imgUrl?.startsWith('http')) {
          questaoChildren.push({
            object: 'block',
            type: 'image',
            image: { type: 'external', external: { url: imgUrl } },
          });
        }
      }

      const respostaChildren: unknown[] = [];
      if (gabaritoTexto?.trim()) {
        const chunks = gabaritoTexto.trim().match(/[\s\S]{1,1900}/g) ?? [];
        for (const chunk of chunks) {
          respostaChildren.push({
            object: 'block',
            type: 'paragraph',
            paragraph: {
              rich_text: [{ type: 'text', text: { content: chunk } }],
            },
          });
        }
      }
      for (const imgUrl of gabaritoImagensUrls ?? []) {
        if (imgUrl?.startsWith('http')) {
          respostaChildren.push({
            object: 'block',
            type: 'image',
            image: { type: 'external', external: { url: imgUrl } },
          });
        }
      }

      if (respostaChildren.length > 0) {
        questaoChildren.push({
          object: 'block',
          type: 'toggle',
          toggle: {
            rich_text: [{ type: 'text', text: { content: 'Resposta 💡' } }],
            children: respostaChildren,
          },
        });
      }

      const result = await appendNotionChildren(
        parentBlockId,
        [
          {
            object: 'block',
            type: 'toggle',
            toggle: {
              rich_text: [{ type: 'text', text: { content: title.trim() } }],
              ...(questaoChildren.length > 0 ? { children: questaoChildren } : {}),
            },
          },
        ],
        token
      );

      if (!result.ok) {
        return NextResponse.json({
          syncedToNotion: false,
          reason: result.data?.message || `Notion HTTP ${result.status}`,
        });
      }

      const created = result.data?.results?.[0];
      return NextResponse.json({
        syncedToNotion: true,
        blockId: created?.id ?? null,
        block: created ?? null,
      });
    }

    if (action === 'rename_block') {
      const { blockId, nome } = body as { blockId?: string; nome?: string };
      if (!blockId || !nome?.trim()) {
        return NextResponse.json({ syncedToNotion: false, reason: 'Parâmetros inválidos.' });
      }
      const clean = normalizeNotionId(blockId);
      const getRes = await fetch(`https://api.notion.com/v1/blocks/${clean}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': NOTION_VERSION,
        },
        cache: 'no-store',
      });
      const blockInfo = await getRes.json().catch(() => ({}));
      if (!getRes.ok) {
        return NextResponse.json({
          syncedToNotion: false,
          reason: blockInfo?.message || `Notion HTTP ${getRes.status}`,
        });
      }
      const blockType = typeof blockInfo?.type === 'string' ? blockInfo.type : 'toggle';
      const patchUrl =
        blockType === 'child_page'
          ? `https://api.notion.com/v1/pages/${clean}`
          : `https://api.notion.com/v1/blocks/${clean}`;
      const patchBody =
        blockType === 'child_page'
          ? {
              properties: {
                title: [{ type: 'text', text: { content: nome.trim() } }],
              },
            }
          : {
              [blockType]: {
                rich_text: [{ type: 'text', text: { content: nome.trim() } }],
              },
            };
      const patchRes = await fetch(patchUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': NOTION_VERSION,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(patchBody),
        cache: 'no-store',
      });
      const patchData = await patchRes.json().catch(() => ({}));
      if (!patchRes.ok) {
        return NextResponse.json({
          syncedToNotion: false,
          reason: patchData?.message || `Notion HTTP ${patchRes.status}`,
        });
      }
      return NextResponse.json({
        syncedToNotion: true,
        blockId: patchData?.id ?? clean,
      });
    }

    return NextResponse.json({ syncedToNotion: false, reason: 'Ação desconhecida.' });
  } catch (err: any) {
    return NextResponse.json({
      syncedToNotion: false,
      reason: err?.message || 'Erro ao comunicar com o Notion.',
    });
  }
}
