'use client';

import { supabase } from '@/lib/supabase';
import {
  FlashcardDominio,
  FlashcardMemorySummary,
  FlashcardSessionType,
  LiveSessionState,
  SessionFinalSummary,
} from '@/types/flashcardMemory';

async function getAuthHeaders(): Promise<HeadersInit> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    return headers;
  } catch {
    return { 'Content-Type': 'application/json' };
  }
}

export interface MemoryDashboardBundle {
  summaries: Record<string, FlashcardMemorySummary>;
  activeSession: LiveSessionState | null;
  recentSummaries: SessionFinalSummary[];
}

export async function apiFetchMemoryBundle(): Promise<MemoryDashboardBundle> {
  const res = await fetch('/api/flashcards-v2', {
    method: 'GET',
    headers: await getAuthHeaders(),
    cache: 'no-store',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Erro ao carregar Espelho de Memória.');
  return data as MemoryDashboardBundle;
}

export async function apiStartMemorySession(params: {
  tipoSessao: FlashcardSessionType;
  deckId?: string | null;
  includeSubdecks?: boolean;
  includeUnassessed?: boolean;
  limit?: number | null;
}): Promise<{ live: LiveSessionState; finalSummary: SessionFinalSummary | null }> {
  const res = await fetch('/api/flashcards-v2', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ action: 'startSession', ...params }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Erro ao iniciar sessão.');
  return data;
}

export async function apiRespondMemoryAppearance(params: {
  sessionId: string;
  appearanceId: string;
  resposta: FlashcardDominio | null;
  skip?: boolean;
}): Promise<{
  live: LiveSessionState;
  idempotentHit: boolean;
  finalSummary: SessionFinalSummary | null;
}> {
  const res = await fetch('/api/flashcards-v2', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ action: 'respondAppearance', ...params }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Erro ao registrar resposta.');
  return data;
}

export async function apiAbandonMemorySession(sessionId: string): Promise<{
  live: LiveSessionState;
  finalSummary: SessionFinalSummary;
}> {
  const res = await fetch('/api/flashcards-v2', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ action: 'abandonSession', sessionId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Erro ao encerrar sessão.');
  return data;
}

export async function apiSetCardActive(
  cardId: string,
  ativo: boolean
): Promise<FlashcardMemorySummary> {
  const res = await fetch('/api/flashcards-v2', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ action: 'setCardActive', cardId, ativo }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'Erro ao atualizar card.');
  return data.summary as FlashcardMemorySummary;
}
