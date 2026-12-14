import { NextRequest, NextResponse } from 'next/server';
import { requireAdminUser, requireAuthenticatedUser } from '@/lib/serverAuth';
import { extractValidNotionUuid } from '@/lib/securitySanitizers';

const serverNotionCache = new Map<string, { data: unknown; status: number; timestamp: number }>();
const serverInFlight = new Map<string, Promise<{ data: unknown; status: number }>>();
const CACHE_TTL_MS = 10 * 1000;

interface ValidatedNotionRoute {
  normalizedPath: string;
  requireAdmin: boolean;
}

function validateNotionProxyTarget(method: string, segments: string[]): ValidatedNotionRoute | null {
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > 3) {
    return null;
  }

  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('?') || seg.includes('#') || seg.includes('\\')) {
      return null;
    }
  }

  // GET /blocks/:id ou GET /blocks/:id/children
  if (method === 'GET' && segments[0] === 'blocks') {
    const id = extractValidNotionUuid(segments[1]);
    if (!id) return null;
    if (segments.length === 2) {
      return { normalizedPath: `blocks/${id}`, requireAdmin: false };
    }
    if (segments.length === 3 && segments[2] === 'children') {
      return { normalizedPath: `blocks/${id}/children`, requireAdmin: false };
    }
    return null;
  }

  // GET /pages/:id
  if (method === 'GET' && segments[0] === 'pages' && segments.length === 2) {
    const id = extractValidNotionUuid(segments[1]);
    if (!id) return null;
    return { normalizedPath: `pages/${id}`, requireAdmin: false };
  }

  // POST|PATCH /blocks/:id/children -> apenas administrador
  if ((method === 'POST' || method === 'PATCH') && segments[0] === 'blocks' && segments.length === 3 && segments[2] === 'children') {
    const id = extractValidNotionUuid(segments[1]);
    if (!id) return null;
    return { normalizedPath: `blocks/${id}/children`, requireAdmin: true };
  }

  // PATCH /pages/:id -> apenas administrador
  if (method === 'PATCH' && segments[0] === 'pages' && segments.length === 2) {
    const id = extractValidNotionUuid(segments[1]);
    if (!id) return null;
    return { normalizedPath: `pages/${id}`, requireAdmin: true };
  }

  // POST /databases/:id/query -> usuário autenticado
  if (method === 'POST' && segments[0] === 'databases' && segments.length === 3 && segments[2] === 'query') {
    const id = extractValidNotionUuid(segments[1]);
    if (!id) return null;
    return { normalizedPath: `databases/${id}/query`, requireAdmin: false };
  }

  // POST /search -> apenas administrador
  if (method === 'POST' && segments.length === 1 && segments[0] === 'search') {
    return { normalizedPath: 'search', requireAdmin: true };
  }

  return null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const segments = (await params).path;
  return proxyNotion(segments, request);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const segments = (await params).path;
  return proxyNotion(segments, request);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const segments = (await params).path;
  return proxyNotion(segments, request);
}

async function proxyNotion(segments: string[], request: NextRequest) {
  const target = validateNotionProxyTarget(request.method, segments);
  if (!target) {
    return NextResponse.json({ error: 'Rota ou identificador Notion não permitido.' }, { status: 400 });
  }

  const auth = target.requireAdmin
    ? await requireAdminUser(request)
    : await requireAuthenticatedUser(request);
  if (!auth.ok) return auth.response;

  const clientNotionToken = target.requireAdmin ? request.headers.get('x-notion-token')?.trim() : undefined;
  const token = clientNotionToken || process.env.NOTION_TOKEN;
  if (!token) {
    return NextResponse.json({ error: 'Integração Notion não configurada no servidor.' }, { status: 503 });
  }

  const forwardParams = new URLSearchParams();
  const pageSize = request.nextUrl.searchParams.get('page_size');
  const startCursor = request.nextUrl.searchParams.get('start_cursor');
  if (pageSize && /^\d{1,3}$/.test(pageSize)) {
    forwardParams.set('page_size', pageSize);
  }
  if (startCursor && /^[a-zA-Z0-9-]{8,64}$/.test(startCursor)) {
    forwardParams.set('start_cursor', startCursor);
  }

  const searchParams = forwardParams.toString();
  const url = `https://api.notion.com/v1/${target.normalizedPath}${searchParams ? `?${searchParams}` : ''}`;
  const isGet = request.method === 'GET';

  const isForce =
    request.nextUrl.searchParams.get('force') === 'true' ||
    request.nextUrl.searchParams.get('refresh') === 'true' ||
    request.headers.get('cache-control') === 'no-cache';

  const noCacheHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
  };

  if (isGet) {
    if (isForce) {
      serverNotionCache.delete(url);
    } else {
      const cached = serverNotionCache.get(url);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        return NextResponse.json(cached.data, {
          status: cached.status,
          headers: { 'X-Cache': 'HIT', ...noCacheHeaders },
        });
      }
    }

    if (serverInFlight.has(url)) {
      const result = await serverInFlight.get(url)!;
      return NextResponse.json(result.data, {
        status: result.status,
        headers: { 'X-Cache': 'DEDUPED', ...noCacheHeaders },
      });
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Notion-Version': '2022-06-28',
    'Content-Type': 'application/json',
  };

  const body = request.method !== 'GET' ? await request.text() : undefined;

  const fetchPromise = (async () => {
    let attempts = 0;
    const maxAttempts = 3;

    while (attempts < maxAttempts) {
      attempts++;
      try {
        const response = await fetch(url, {
          method: request.method,
          headers,
          body,
          cache: 'no-store',
        });

        if (response.status === 429 && attempts < maxAttempts) {
          const retryAfter = parseInt(response.headers.get('Retry-After') || '1', 10);
          const waitMs = Math.max(retryAfter * 1000, attempts * 400);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          continue;
        }

        const data = await response.json();
        if (isGet && response.status === 200) {
          serverNotionCache.set(url, { data, status: response.status, timestamp: Date.now() });
        }
        return { data, status: response.status };
      } catch {
        if (attempts >= maxAttempts) {
          return { data: { error: 'Falha ao consultar serviço externo.' }, status: 502 };
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    return { data: { error: 'Limite de tentativas excedido.' }, status: 502 };
  })();

  if (isGet) {
    serverInFlight.set(url, fetchPromise);
  }

  try {
    const result = await fetchPromise;
    return NextResponse.json(result.data, {
      status: result.status,
      headers: noCacheHeaders,
    });
  } finally {
    if (isGet) {
      serverInFlight.delete(url);
    }
  }
}
