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
import { requireAdminUser } from '@/lib/serverAuth';

export async function GET(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) return auth.response;

  try {
    const snapshot = await getTreeSnapshot(auth.token, auth.user.id);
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
  } catch {
    return NextResponse.json({ error: 'Erro ao carregar árvore de flashcards.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const { action } = body as { action: string };

    switch (action) {
      case 'createDeck': {
        const res = await createDeck(body, auth.token);
        return NextResponse.json(res);
      }
      case 'updateDeck': {
        const snapshot = await updateDeck(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      case 'moveDeck': {
        const snapshot = await moveDeck(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      case 'reorderDecks': {
        const snapshot = await reorderDecks(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      case 'duplicateDeck': {
        const res = await duplicateDeckSubtree(body, auth.token);
        return NextResponse.json(res);
      }
      case 'deleteDeck': {
        const snapshot = await deleteDeck(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      case 'createCard': {
        const res = await createCard(body, auth.token, auth.user.id);
        return NextResponse.json(res);
      }
      case 'updateCard': {
        const snapshot = await updateCard(body, auth.token, auth.user.id);
        return NextResponse.json({ snapshot });
      }
      case 'updateCardClassifications': {
        const snapshot = await updateCardClassifications(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      case 'moveCards': {
        const snapshot = await moveCards(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      case 'deleteCards': {
        const snapshot = await deleteCards(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      case 'recordReview': {
        const snapshot = await recordCardReview(body, auth.token, auth.user.id);
        return NextResponse.json({ snapshot });
      }
      case 'importTree': {
        const snapshot = await importTreeStructure(body, auth.token, auth.user.id);
        return NextResponse.json({ snapshot });
      }
      case 'syncSnapshot': {
        const snapshot = await syncLocalSnapshot(body, auth.token);
        return NextResponse.json({ snapshot });
      }
      default:
        return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 });
    }
  } catch (err) {
    if (err instanceof StoreValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Erro interno no servidor.' }, { status: 500 });
  }
}
