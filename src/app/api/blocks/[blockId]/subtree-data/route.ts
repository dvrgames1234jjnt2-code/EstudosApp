import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/serverAuth';
import { extractValidNotionUuid } from '@/lib/securitySanitizers';

/**
 * GET /api/blocks/[blockId]/subtree-data
 * Retorna todos os blocos filhos de um bloco Notion, em formato flat com path e content.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ blockId: string }> }
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { blockId } = await params;
  const cleanId = extractValidNotionUuid(blockId);
  if (!cleanId) {
    return NextResponse.json({ error: 'Identificador de bloco inválido.' }, { status: 400 });
  }

  const token = process.env.NOTION_TOKEN;
  if (!token) {
    return NextResponse.json({ error: 'Integração Notion não configurada no servidor.' }, { status: 503 });
  }

  try {
    const blocks = await fetchAllChildren(cleanId, token, [], 0);
    return NextResponse.json({ blocks });
  } catch {
    return NextResponse.json({ error: 'Não foi possível carregar os blocos solicitados.' }, { status: 500 });
  }
}

/** Extrai texto legível de um bloco Notion */
function extractText(block: any): string {
  const type = block.type;
  const data = block[type];
  if (!data) return '';

  const richText = data.rich_text || data.text || [];
  return richText.map((rt: any) => rt.plain_text || '').join('');
}

/** Busca recursivamente todos os filhos de um bloco */
async function fetchAllChildren(
  blockId: string,
  token: string,
  parentPath: string[],
  depth: number
): Promise<any[]> {
  if (depth > 6) return [];
  const validId = extractValidNotionUuid(blockId);
  if (!validId) return [];

  const results: any[] = [];
  let cursor: string | undefined;

  do {
    const url = new URL(`https://api.notion.com/v1/blocks/${validId}/children`);
    url.searchParams.set('page_size', '100');
    if (cursor) url.searchParams.set('start_cursor', cursor);

    const res = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
      },
      cache: 'no-store',
    });

    if (!res.ok) break;
    const data = await res.json();

    for (const block of data.results || []) {
      const content = extractText(block);
      const blockPath = [...parentPath, content || block.type];

      if (content.trim().length > 0) {
        results.push({
          id: block.id,
          content,
          type: block.type,
          path: blockPath,
        });
      }

      if (block.has_children && typeof block.id === 'string') {
        const children = await fetchAllChildren(block.id, token, blockPath, depth + 1);
        results.push(...children);
      }
    }

    cursor = data.next_cursor ?? undefined;
  } while (cursor);

  return results;
}
