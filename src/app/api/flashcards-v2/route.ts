import { NextRequest, NextResponse } from 'next/server';
import { requireAdminUser } from '@/lib/serverAuth';
import {
  abandonMemorySession,
  getMemoryDashboardBundle,
  respondMemoryAppearance,
  setCardActiveStatus,
  startMemorySession,
} from '@/lib/flashcardMemoryStore';
import { FlashcardDominio, FlashcardSessionType } from '@/types/flashcardMemory';

export async function GET(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) return auth.response;

  try {
    const bundle = await getMemoryDashboardBundle({
      userId: auth.user.id,
      accessToken: auth.token,
    });
    return NextResponse.json(bundle);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao carregar Espelho de Memória.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const action = String(body?.action ?? '');

    if (action === 'startSession') {
      const res = await startMemorySession({
        userId: auth.user.id,
        accessToken: auth.token,
        tipoSessao: (body.tipoSessao ?? 'esquecendo') as FlashcardSessionType,
        deckId: body.deckId ? String(body.deckId) : null,
        includeSubdecks: body.includeSubdecks !== false,
        includeUnassessed: body.includeUnassessed !== false,
        limit:
          typeof body.limit === 'number' && body.limit > 0
            ? Math.round(body.limit)
            : null,
      });
      return NextResponse.json(res);
    }

    if (action === 'respondAppearance') {
      const res = await respondMemoryAppearance({
        userId: auth.user.id,
        accessToken: auth.token,
        sessionId: String(body.sessionId ?? ''),
        appearanceId: String(body.appearanceId ?? ''),
        resposta: (body.resposta ?? null) as FlashcardDominio | null,
        skip: Boolean(body.skip),
      });
      return NextResponse.json(res);
    }

    if (action === 'abandonSession') {
      const res = await abandonMemorySession({
        userId: auth.user.id,
        accessToken: auth.token,
        sessionId: String(body.sessionId ?? ''),
      });
      return NextResponse.json(res);
    }

    if (action === 'setCardActive') {
      const summary = await setCardActiveStatus({
        userId: auth.user.id,
        accessToken: auth.token,
        cardId: String(body.cardId ?? ''),
        ativo: Boolean(body.ativo),
      });
      return NextResponse.json({ summary });
    }

    return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro interno no servidor.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
