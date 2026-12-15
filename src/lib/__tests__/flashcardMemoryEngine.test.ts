import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  applyAppearanceResponse,
  buildMemorySummary,
  consolidateSessionClosure,
  createInitialMemoryState,
  createLiveSessionState,
  selectCardsForSession,
} from '../flashcardMemoryEngine';
import type { FlashcardMemoryState } from '../../types/flashcardMemory';

function makeUuid() {
  return crypto.randomUUID();
}

function makeDeckStates(count: number): Record<string, FlashcardMemoryState> {
  const states: Record<string, FlashcardMemoryState> = {};
  for (let i = 1; i <= count; i++) {
    const id = `card-${String(i).padStart(2, '0')}`;
    states[id] = createInitialMemoryState(id, '2026-12-01T10:00:00.000Z');
  }
  return states;
}

function nextPendingForCard(live: ReturnType<typeof createLiveSessionState>, cardId: string) {
  return live.appearances
    .filter((a) => a.status === 'PENDENTE' && a.card_id === cardId)
    .sort((a, b) => a.ordem_fila - b.ordem_fila)[0];
}

function firstPending(live: ReturnType<typeof createLiveSessionState>) {
  return live.appearances
    .filter((a) => a.status === 'PENDENTE')
    .sort((a, b) => a.ordem_fila - b.ordem_fila)[0];
}

test('Critérios 1 e 2: primeira resposta atualiza domínio/estado/estatísticas/ultima_revisao_valida; cópia não altera', () => {
  const cardStates = makeDeckStates(4);
  const summaries = Object.values(cardStates).map((s) => buildMemorySummary(s));
  let live = createLiveSessionState({
    sessionId: 's1',
    userId: 'u1',
    tipoSessao: 'esquecendo',
    selectedCards: summaries,
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    nowIso: '2026-12-10T10:00:00.000Z',
    makeUuid,
  });

  const ap1 = nextPendingForCard(live, 'card-01')!;
  const res1 = applyAppearanceResponse({
    live,
    cardStates,
    appearanceId: ap1.id,
    resposta: 'BRANCO',
    nowIso: '2026-12-10T10:01:00.000Z',
    makeUuid,
  });
  live = res1.live;
  const afterFirst = res1.cardStates['card-01'];
  assert.equal(afterFirst.dominio_atual, 'BRANCO');
  assert.equal(afterFirst.estado_memoria, 'CRITICO');
  assert.equal(afterFirst.total_revisoes_validas, 1);
  assert.equal(afterFirst.total_brancos, 1);
  assert.equal(afterFirst.ultima_revisao_valida, '2026-12-10T10:01:00.000Z');

  // Responder a cópia DUPLICADA com DOMINADO não pode alterar domínio oficial nem última revisão
  const dup = live.appearances.find((a) => a.card_id === 'card-01' && a.tipo === 'DUPLICADA')!;
  assert.ok(dup);
  const res2 = applyAppearanceResponse({
    live,
    cardStates: res1.cardStates,
    appearanceId: dup.id,
    resposta: 'DOMINADO',
    nowIso: '2026-12-10T10:05:00.000Z',
    makeUuid,
  });
  const afterCopy = res2.cardStates['card-01'];
  assert.equal(afterCopy.dominio_atual, 'BRANCO');
  assert.equal(afterCopy.estado_memoria, 'CRITICO');
  assert.equal(afterCopy.total_revisoes_validas, 1);
  assert.equal(afterCopy.total_dominado, 0);
  assert.equal(afterCopy.ultima_revisao_valida, '2026-12-10T10:01:00.000Z');
});

test('Critério 3: BRANCO gera reaparição mesmo quando o orçamento comum de ERREI acabou', () => {
  // N = 5 => orçamento comum ceil(5/5) = 1
  const cardStates = makeDeckStates(5);
  const summaries = Object.values(cardStates).map((s) => buildMemorySummary(s));
  let live = createLiveSessionState({
    sessionId: 's2',
    userId: 'u1',
    tipoSessao: 'esquecendo',
    selectedCards: summaries,
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });

  // card-01 consome o orçamento comum com ERREI
  let res = applyAppearanceResponse({
    live,
    cardStates,
    appearanceId: nextPendingForCard(live, 'card-01')!.id,
    resposta: 'ERREI',
    makeUuid,
  });
  live = res.live;
  assert.equal(live.appearances.filter((a) => a.tipo === 'REVISITA').length, 1);

  // card-02 responde BRANCO -> deve gerar DUPLICADA mesmo com orçamento comum esgotado
  res = applyAppearanceResponse({
    live,
    cardStates: res.cardStates,
    appearanceId: nextPendingForCard(live, 'card-02')!.id,
    resposta: 'BRANCO',
    makeUuid,
  });
  live = res.live;
  assert.equal(
    live.appearances.filter((a) => a.card_id === 'card-02' && a.tipo === 'DUPLICADA').length,
    1
  );
});

test('Critérios 4, 5 e 19: ERREI respeita limiar ceil(N/3), reaparição não gera outra reaparição e fila não entra em loop', () => {
  // N = 3 => ceil(3/3) = 1 restante necessário
  const cardStates = makeDeckStates(3);
  const summaries = Object.values(cardStates).map((s) => buildMemorySummary(s));
  let live = createLiveSessionState({
    sessionId: 's3',
    userId: 'u1',
    tipoSessao: 'esquecendo',
    selectedCards: summaries,
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });

  // 1º card ERREI (restam 2 originais >= 1): gera REVISITA
  let res = applyAppearanceResponse({
    live,
    cardStates,
    appearanceId: nextPendingForCard(live, 'card-01')!.id,
    resposta: 'ERREI',
    makeUuid,
  });
  live = res.live;
  assert.equal(live.appearances.filter((a) => a.card_id === 'card-01' && a.tipo === 'REVISITA').length, 1);

  // 2º card TRANQUILO, 3º card ERREI (restam 0 originais < 1): NÃO gera REVISITA
  res = applyAppearanceResponse({
    live,
    cardStates: res.cardStates,
    appearanceId: nextPendingForCard(live, 'card-02')!.id,
    resposta: 'TRANQUILO',
    makeUuid,
  });
  live = res.live;
  res = applyAppearanceResponse({
    live,
    cardStates: res.cardStates,
    appearanceId: nextPendingForCard(live, 'card-03')!.id,
    resposta: 'ERREI',
    makeUuid,
  });
  live = res.live;
  assert.equal(live.appearances.filter((a) => a.card_id === 'card-03' && a.tipo === 'REVISITA').length, 0);

  // Reaparição de card-01 com ESFORCO não gera nova reaparição e encerra fila sem loop
  const revisita = live.appearances.find((a) => a.card_id === 'card-01' && a.tipo === 'REVISITA')!;
  res = applyAppearanceResponse({
    live,
    cardStates: res.cardStates,
    appearanceId: revisita.id,
    resposta: 'ESFORCO',
    makeUuid,
  });
  assert.equal(res.live.session.status, 'CONCLUIDA');
  assert.equal(res.live.appearances.filter((a) => a.status === 'PENDENTE').length, 0);
});

test('Critérios 6, 7, 8, 9 e 10: gatilhos de gravidade (2x BRANCO, ERREI->BRANCO, 2x ERREI), exatamente 2 GRAVE_REFORCO, persistência', () => {
  const scenarios: { first: 'ERREI' | 'BRANCO'; second: 'ERREI' | 'BRANCO' }[] = [
    { first: 'BRANCO', second: 'BRANCO' },
    { first: 'ERREI', second: 'BRANCO' },
    { first: 'ERREI', second: 'ERREI' },
  ];

  for (const sc of scenarios) {
    const cardStates = makeDeckStates(6);
    const summaries = Object.values(cardStates).map((s) => buildMemorySummary(s));
    let live = createLiveSessionState({
      sessionId: `sg-${sc.first}-${sc.second}`,
      userId: 'u1',
      tipoSessao: 'esquecendo',
      selectedCards: summaries,
      config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
      makeUuid,
    });

    // 1ª resposta de card-01
    let res = applyAppearanceResponse({
      live,
      cardStates,
      appearanceId: nextPendingForCard(live, 'card-01')!.id,
      resposta: sc.first,
      makeUuid,
    });
    live = res.live;
    const followup = live.appearances.find((a) => a.card_id === 'card-01' && a.status === 'PENDENTE')!;
    assert.ok(followup);

    // 2ª resposta de card-01 -> dispara gravidade e cria exatamente 2 GRAVE_REFORCO uma única vez
    res = applyAppearanceResponse({
      live,
      cardStates: res.cardStates,
      appearanceId: followup.id,
      resposta: sc.second,
      makeUuid,
    });
    live = res.live;

    const graveRefs = live.appearances.filter(
      (a) => a.card_id === 'card-01' && a.tipo === 'GRAVE_REFORCO'
    );
    assert.equal(graveRefs.length, 2);

    // Responder os 2 GRAVE_REFORCO com ERREI não cria novos reforços
    res = applyAppearanceResponse({
      live,
      cardStates: res.cardStates,
      appearanceId: graveRefs[0].id,
      resposta: 'ERREI',
      makeUuid,
    });
    res = applyAppearanceResponse({
      live: res.live,
      cardStates: res.cardStates,
      appearanceId: graveRefs[1].id,
      resposta: 'ERREI',
      makeUuid,
    });
    assert.equal(
      res.live.appearances.filter((a) => a.card_id === 'card-01' && a.tipo === 'GRAVE_REFORCO').length,
      2
    );

    // Abandonar após o gatilho persiste estado_grave=true sem inventar tentativas para não vistos
    const abandoned = consolidateSessionClosure({
      session: { ...res.live.session, status: 'ABANDONADA' },
      sessionCards: res.live.sessionCards,
      events: res.live.events,
      cardStates: res.cardStates,
    });
    assert.equal(abandoned.cardStates['card-01'].estado_grave, true);
    assert.equal(abandoned.cardStates['card-06'].total_revisoes_validas, 0);
  }
});

test('Critérios 11, 12 e 13: recuperação em 2 sessões distintas com TRANQUILO/DOMINADO; ESFORCO zera; abandonada não conta', () => {
  const cardStates = makeDeckStates(1);
  cardStates['card-01'] = {
    ...cardStates['card-01'],
    dominio_atual: 'ERREI',
    estado_memoria: 'CRITICO',
    estado_grave: true,
    grave_desde: '2026-12-01T10:00:00.000Z',
    grave_motivo: 'ERREI consecutivo',
    grave_recuperacoes: 0,
    ultima_revisao_valida: '2026-12-01T10:00:00.000Z',
  };

  // Sessão 1 ABANDONADA com TRANQUILO não conta para recuperação
  let liveAband = createLiveSessionState({
    sessionId: 'sr-aband',
    userId: 'u1',
    tipoSessao: 'criticos_graves',
    selectedCards: [buildMemorySummary(cardStates['card-01'])],
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });
  const apAband = firstPending(liveAband)!;
  const rAband = applyAppearanceResponse({
    live: liveAband,
    cardStates,
    appearanceId: apAband.id,
    resposta: 'TRANQUILO',
    makeUuid,
  });
  // Simula sessão abandonada manualmente antes de concluir
  const closedAband = consolidateSessionClosure({
    session: { ...rAband.live.session, status: 'ABANDONADA' },
    sessionCards: rAband.live.sessionCards,
    events: rAband.live.events,
    cardStates: { ...cardStates, 'card-01': { ...cardStates['card-01'], grave_recuperacoes: 0 } },
  });
  assert.equal(closedAband.cardStates['card-01'].grave_recuperacoes, 0);
  assert.equal(closedAband.cardStates['card-01'].estado_grave, true);

  // Sessão concluída 1 com TRANQUILO => grave_recuperacoes = 1
  const s1 = createLiveSessionState({
    sessionId: 'sr-1',
    userId: 'u1',
    tipoSessao: 'criticos_graves',
    selectedCards: [buildMemorySummary(cardStates['card-01'])],
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });
  const r1 = applyAppearanceResponse({
    live: s1,
    cardStates,
    appearanceId: firstPending(s1)!.id,
    resposta: 'TRANQUILO',
    makeUuid,
  });
  assert.equal(r1.cardStates['card-01'].grave_recuperacoes, 1);
  assert.equal(r1.cardStates['card-01'].estado_grave, true);

  // Sessão com ESFORCO zera grave_recuperacoes
  const sEsf = createLiveSessionState({
    sessionId: 'sr-esf',
    userId: 'u1',
    tipoSessao: 'criticos_graves',
    selectedCards: [buildMemorySummary(r1.cardStates['card-01'])],
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });
  const rEsf = applyAppearanceResponse({
    live: sEsf,
    cardStates: r1.cardStates,
    appearanceId: firstPending(sEsf)!.id,
    resposta: 'ESFORCO',
    makeUuid,
  });
  assert.equal(rEsf.cardStates['card-01'].grave_recuperacoes, 0);
  assert.equal(rEsf.cardStates['card-01'].estado_grave, true);

  // Duas sessões consecutivas com DOMINADO e TRANQUILO removem estado_grave
  const s2 = createLiveSessionState({
    sessionId: 'sr-2',
    userId: 'u1',
    tipoSessao: 'criticos_graves',
    selectedCards: [buildMemorySummary(rEsf.cardStates['card-01'])],
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });
  const r2 = applyAppearanceResponse({
    live: s2,
    cardStates: rEsf.cardStates,
    appearanceId: firstPending(s2)!.id,
    resposta: 'DOMINADO',
    makeUuid,
  });
  assert.equal(r2.cardStates['card-01'].grave_recuperacoes, 1);
  assert.equal(r2.cardStates['card-01'].estado_grave, true);

  const s3 = createLiveSessionState({
    sessionId: 'sr-3',
    userId: 'u1',
    tipoSessao: 'criticos_graves',
    selectedCards: [buildMemorySummary(r2.cardStates['card-01'])],
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });
  const r3 = applyAppearanceResponse({
    live: s3,
    cardStates: r2.cardStates,
    appearanceId: firstPending(s3)!.id,
    resposta: 'TRANQUILO',
    makeUuid,
  });
  assert.equal(r3.cardStates['card-01'].estado_grave, false);
  assert.ok(r3.cardStates['card-01'].grave_resolvido_em);
});

test('Critérios 14 e 15: idempotência por appearance_id e no máximo uma resposta oficial por (session_id, card_id)', () => {
  const cardStates = makeDeckStates(2);
  const summaries = Object.values(cardStates).map((s) => buildMemorySummary(s));
  const live = createLiveSessionState({
    sessionId: 'sid-idem',
    userId: 'u1',
    tipoSessao: 'mistura',
    selectedCards: summaries,
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });
  const ap = firstPending(live)!;
  const r1 = applyAppearanceResponse({
    live,
    cardStates,
    appearanceId: ap.id,
    resposta: 'TRANQUILO',
    makeUuid,
  });
  const r2 = applyAppearanceResponse({
    live: r1.live,
    cardStates: r1.cardStates,
    appearanceId: ap.id,
    resposta: 'ERREI',
    makeUuid,
  });
  assert.equal(r2.idempotentHit, true);
  assert.equal(r2.live.events.filter((e) => e.is_official && e.card_id === ap.card_id).length, 1);
  assert.equal(r2.cardStates[ap.card_id].total_revisoes_validas, 1);
});

test('Critérios 17, 18 e 20: cards sem avaliação não são críticos/esquecidos; tempo é calculado; originais != aparições totais', () => {
  const unassessed = createInitialMemoryState('card-new');
  const sum = buildMemorySummary(unassessed);
  assert.equal(sum.estado_memoria, 'SEM_AVALIACAO');
  assert.equal(sum.visual_group, 'sem_avaliacao');
  assert.equal(sum.hours_since_last_review, null);

  // Tempo calculado dinamicamente (35 dias atrás => ANTIGO)
  const oldState: FlashcardMemoryState = {
    ...createInitialMemoryState('card-old'),
    dominio_atual: 'TRANQUILO',
    estado_memoria: 'ESTAVEL',
    ultima_revisao_valida: new Date(Date.now() - 35 * 24 * 3_600_000).toISOString(),
  };
  const oldSum = buildMemorySummary(oldState);
  assert.equal(oldSum.natural_band, 'ANTIGO');

  // Seleção de sessão antigos inclui card-old e exclui unassessed
  const selectedOld = selectCardsForSession([sum, oldSum], 'antigos', { limit: null });
  assert.deepEqual(
    selectedOld.map((s) => s.card_id),
    ['card-old']
  );

  // Quantidade de originais permanece distinta de aparições totais após reaparição
  const cardStates = makeDeckStates(2);
  const live = createLiveSessionState({
    sessionId: 's-counts',
    userId: 'u1',
    tipoSessao: 'esquecendo',
    selectedCards: Object.values(cardStates).map((s) => buildMemorySummary(s)),
    config: { deckId: null, includeSubdecks: true, includeUnassessed: true, limit: null },
    makeUuid,
  });
  const r = applyAppearanceResponse({
    live,
    cardStates,
    appearanceId: firstPending(live)!.id,
    resposta: 'BRANCO',
    makeUuid,
  });
  assert.equal(r.live.session.quantidade_original, 2);
  assert.equal(r.live.appearances.length, 3);
});
