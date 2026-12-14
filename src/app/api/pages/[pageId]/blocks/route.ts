import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/serverAuth';
import { extractValidNotionUuid } from '@/lib/securitySanitizers';

/**
 * GET /api/pages/[pageId]/blocks
 * Retorna os blocos de nível superior de uma página Notion.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ pageId: string }> }
) {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const { pageId } = await params;
  const cleanId = extractValidNotionUuid(pageId);
  if (!cleanId) {
    return NextResponse.json({ error: 'Identificador de página inválido.' }, { status: 400 });
  }

  const token = process.env.NOTION_TOKEN;
  if (!token) {
    return NextResponse.json({ error: 'Integração Notion não configurada no servidor.' }, { status: 503 });
  }

  try {
    const res = await fetch(`https://api.notion.com/v1/blocks/${cleanId}/children?page_size=100`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': '2022-06-28',
      },
      cache: 'no-store',
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Não foi possível consultar os blocos da página.' }, { status: 500 });
  }
}
