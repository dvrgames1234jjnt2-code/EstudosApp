import { NextRequest, NextResponse } from 'next/server';
import {
  createCard,
  createDeck,
  deleteCards,
  deleteDeck,
  duplicateDeckSubtree,
  getTreeSnapshot,
  importTreeStructure,
  moveCards,
  moveDeck,
  recordCardReview,
  reorderDecks,
  StoreValidationError,
  syncLocalSnapshot,
  updateCard,
  updateCardClassifications,
  updateDeck,
} from '@/lib/flashcardTreeStore';
import { exportSubtreeToJson } from '@/lib/flashcardTreeEngine';

function extractAccessToken(req: NextRequest): string | undefined {
  const auth = req.headers.get('authorization');
  if (!auth) return undefined;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token || undefined;
}

export async function GET(req: NextRequest) {
  try {
    const accessToken = extractAccessToken(req);
    const snapshot = await getTreeSnapshot(accessToken);
    const exportDeckId = req.nextUrl.searchParams.get('exportDeckId');
    const exportAll = req.nextUrl.searchParams.get('export') === '1';

    if (exportAll || exportDeckId) {
      const payload = exportSubtreeToJson(
        snapshot.decks,
        snapshot.flashcards,
        exportDeckId || null
      );
      return NextResponse.json(payload);
    }

    return NextResponse.json(snapshot);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao carregar árvore de flashcards';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const accessToken = extractAccessToken(req);
    const body = await req.json();
    const { action } = body as { action: string };

    switch (action) {
      case 'createDeck': {
        const res = await createDeck(body, accessToken);
        return NextResponse.json(res);
      }
      case 'updateDeck': {
        const snapshot = await updateDeck(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'moveDeck': {
        const snapshot = await moveDeck(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'reorderDecks': {
        const snapshot = await reorderDecks(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'duplicateDeck': {
        const res = await duplicateDeckSubtree(body, accessToken);
        return NextResponse.json(res);
      }
      case 'deleteDeck': {
        const snapshot = await deleteDeck(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'createCard': {
        const res = await createCard(body, accessToken);
        return NextResponse.json(res);
      }
      case 'updateCard': {
        const snapshot = await updateCard(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'updateCardClassifications': {
        const snapshot = await updateCardClassifications(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'moveCards': {
        const snapshot = await moveCards(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'deleteCards': {
        const snapshot = await deleteCards(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'recordReview': {
        const snapshot = await recordCardReview(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'importTree': {
        const snapshot = await importTreeStructure(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      case 'syncSnapshot': {
        const snapshot = await syncLocalSnapshot(body, accessToken);
        return NextResponse.json({ snapshot });
      }
      default:
        return NextResponse.json({ error: `Ação desconhecida: ${action}` }, { status: 400 });
    }
  } catch (err) {
    if (err instanceof StoreValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Erro interno no servidor';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
