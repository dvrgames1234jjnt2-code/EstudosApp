import {
  DOMINIO_OPTIONS,
  FLASHCARD_MEMORY_CONFIG,
  type FlashcardAppearanceRecord,
  type FlashcardAppearanceTipo,
  type FlashcardDominio,
  type FlashcardEstadoMemoria,
  type FlashcardMemoryState,
  type FlashcardMemorySummary,
  type FlashcardReviewEventRecord,
  type FlashcardSessionCardRecord,
  type FlashcardSessionConfigSnapshot,
  type FlashcardSessionRecord,
  type FlashcardSessionType,
  type FlashcardVisualGroup,
  type LiveSessionState,
  type NaturalTimeBand,
  type SessionFinalSummary,
} from '../types/flashcardMemory';

export function createInitialMemoryState(cardId: string, nowIso = new Date().toISOString()): FlashcardMemoryState {
  return {
    card_id: cardId,
    dominio_atual: null,
    estado_memoria: 'SEM_AVALIACAO',
    estado_grave: false,
    grave_desde: null,
    grave_motivo: null,
    grave_recuperacoes: 0,
    grave_resolvido_em: null,
    ultima_revisao_valida: null,
    total_revisoes_validas: 0,
    total_erros: 0,
    total_brancos: 0,
    total_esforco: 0,
    total_tranquilo: 0,
    total_dominado: 0,
    ativo: true,
    updated_at: nowIso,
  };
}

export function deriveEstadoMemoria(dominio: FlashcardDominio | null): FlashcardEstadoMemoria {
  if (!dominio) return 'SEM_AVALIACAO';
  if (dominio === 'ERREI' || dominio === 'BRANCO') return 'CRITICO';
  if (dominio === 'ESFORCO') return 'FRACO';
  if (dominio === 'TRANQUILO') return 'ESTAVEL';
  return 'DOMINADO';
}

export function computeNaturalTimeBand(
  ultimaRevisaoValida: string | null,
  nowMs = Date.now()
): { hours: number | null; band: NaturalTimeBand; label: string } {
  if (!ultimaRevisaoValida) {
    return { hours: null, band: 'SEM_HISTORICO', label: 'Sem avaliação' };
  }
  const parsed = Date.parse(ultimaRevisaoValida);
  if (!Number.isFinite(parsed)) {
    return { hours: null, band: 'SEM_HISTORICO', label: 'Sem avaliação' };
  }
  const hours = Math.max(0, (nowMs - parsed) / 3_600_000);
  const cfg = FLASHCARD_MEMORY_CONFIG.naturalTimeHours;

  if (hours < cfg.hojeMax) {
    const h = Math.floor(hours);
    return {
      hours,
      band: 'HOJE',
      label: h <= 0 ? 'Hoje (agora)' : `Hoje (${h}h)`,
    };
  }
  if (hours <= cfg.recenteMax) {
    const days = Math.max(1, Math.floor(hours / 24));
    return {
      hours,
      band: 'RECENTE',
      label: `Recente (${days}d)`,
    };
  }
  if (hours <= cfg.medioMax) {
    const days = Math.floor(hours / 24);
    return {
      hours,
      band: 'MEDIO',
      label: `Médio prazo (${days}d)`,
    };
  }
  if (hours <= cfg.longoMax) {
    const days = Math.floor(hours / 24);
    return {
      hours,
      band: 'LONGO',
      label: `Longo prazo (${days}d)`,
    };
  }
  const days = Math.floor(hours / 24);
  return {
    hours,
    band: 'ANTIGO',
    label: `Antigo (${days}d)`,
  };
}

export function interpretDomainAndTime(
  estado: FlashcardEstadoMemoria,
  band: NaturalTimeBand,
  estadoGrave: boolean
): string {
  if (estado === 'SEM_AVALIACAO' || band === 'SEM_HISTORICO') {
    return 'Card ainda sem avaliação oficial.';
  }
  if (estadoGrave) {
    return 'Possível dificuldade persistente — requer reforço cuidadoso.';
  }
  const isRecent = band === 'HOJE' || band === 'RECENTE';
  const isMedium = band === 'MEDIO';

  switch (estado) {
    case 'CRITICO':
      if (isRecent) return 'Possível dificuldade atual de aprendizagem ou compreensão.';
      if (isMedium) return 'Prioridade alta — fragilidade recente sem consolidação.';
      return 'Possível esquecimento ou dificuldade persistente.';
    case 'FRACO':
      if (isRecent) return 'Conhecimento disponível, porém pouco fluido (em consolidação).';
      if (isMedium) return 'Atenção — recuperação com esforço.';
      return 'Conhecimento frágil e em risco de esquecimento.';
    case 'ESTAVEL':
      if (isRecent) return 'Recuperação segura.';
      if (isMedium) return 'Manutenção estável.';
      return 'Evidência de retenção estável apesar do tempo.';
    case 'DOMINADO':
      if (isRecent) return 'Consolidado recentemente.';
      if (isMedium) return 'Manutenção leve.';
      return 'Forte evidência de consolidação (observar sem prioridade alta).';
  }
}

export function classifyVisualGroup(
  estado: FlashcardEstadoMemoria,
  band: NaturalTimeBand
): FlashcardVisualGroup {
  if (estado === 'SEM_AVALIACAO') return 'sem_avaliacao';
  if (estado === 'DOMINADO') return 'dominados';
  const isAging = band === 'MEDIO' || band === 'LONGO' || band === 'ANTIGO';
  if (estado === 'CRITICO') {
    return isAging ? 'esquecendo' : 'esquecendo';
  }
  if (estado === 'FRACO') {
    return isAging ? 'esquecendo' : 'em_risco';
  }
  // ESTAVEL
  return isAging ? 'em_risco' : 'estaveis';
}

export function computePriorityLevel(
  estado: FlashcardEstadoMemoria,
  band: NaturalTimeBand,
  estadoGrave: boolean
): number {
  if (estadoGrave) return 1;
  const isOld = band === 'LONGO' || band === 'ANTIGO';
  const isMedium = band === 'MEDIO';

  if (estado === 'CRITICO') return isOld ? 2 : 3;
  if (estado === 'FRACO') {
    if (isOld) return 4;
    if (isMedium) return 5;
    return 6;
  }
  if (estado === 'ESTAVEL') return isOld ? 7 : 8;
  if (estado === 'DOMINADO') return isOld ? 9 : 10;
  return 11; // SEM_AVALIACAO
}

export function buildMemorySummary(
  state: FlashcardMemoryState,
  nowMs = Date.now()
): FlashcardMemorySummary {
  const { hours, band, label } = computeNaturalTimeBand(state.ultima_revisao_valida, nowMs);
  const estado = state.dominio_atual ? deriveEstadoMemoria(state.dominio_atual) : state.estado_memoria;
  const totalOfficial = state.total_revisoes_validas;
  // Taxa de recuperação oficial: (TRANQUILO + DOMINADO + ESFORCO) / total_revisoes_validas
  // Nota: exclui respostas que não representam recuperação (ERREI, BRANCO)
  const recovered = state.total_esforco + state.total_tranquilo + state.total_dominado;
  const officialRecoveryRatePct =
    totalOfficial > 0 ? Math.round((recovered / totalOfficial) * 100) : null;

  return {
    card_id: state.card_id,
    dominio_atual: state.dominio_atual,
    estado_memoria: estado,
    estado_grave: state.estado_grave,
    grave_desde: state.grave_desde,
    grave_motivo: state.grave_motivo,
    grave_recuperacoes: state.grave_recuperacoes,
    grave_resolvido_em: state.grave_resolvido_em,
    ultima_revisao_valida: state.ultima_revisao_valida,
    hours_since_last_review: hours,
    natural_band: band,
    natural_band_label: label,
    interpretation_label: interpretDomainAndTime(estado, band, state.estado_grave),
    visual_group: classifyVisualGroup(estado, band),
    priority_level: computePriorityLevel(estado, band, state.estado_grave),
    total_revisoes_validas: state.total_revisoes_validas,
    total_erros: state.total_erros,
    total_brancos: state.total_brancos,
    total_esforco: state.total_esforco,
    total_tranquilo: state.total_tranquilo,
    total_dominado: state.total_dominado,
    official_recovery_rate_pct: officialRecoveryRatePct,
    ativo: state.ativo,
  };
}

export function compareSummariesDeterministic(
  a: FlashcardMemorySummary,
  b: FlashcardMemorySummary
): number {
  if (a.priority_level !== b.priority_level) {
    return a.priority_level - b.priority_level;
  }
  const aHours = a.hours_since_last_review ?? -1;
  const bHours = b.hours_since_last_review ?? -1;
  if (aHours !== bHours) {
    return bHours - aHours; // Maior tempo desde última revisão válida primeiro
  }
  const aDate = a.ultima_revisao_valida ?? '';
  const bDate = b.ultima_revisao_valida ?? '';
  if (aDate !== bDate) {
    return aDate.localeCompare(bDate);
  }
  return a.card_id.localeCompare(b.card_id);
}

export function selectCardsForSession(
  summaries: FlashcardMemorySummary[],
  tipoSessao: FlashcardSessionType,
  options: {
    limit: number | null;
    includeUnassessed?: boolean;
  }
): FlashcardMemorySummary[] {
  const active = summaries.filter((s) => s.ativo);
  const includeUnassessed = options.includeUnassessed ?? true;

  let eligible: FlashcardMemorySummary[] = [];

  switch (tipoSessao) {
    case 'esquecendo': {
      eligible = active.filter(
        (s) =>
          s.estado_memoria === 'CRITICO' ||
          s.estado_memoria === 'FRACO' ||
          (includeUnassessed && s.estado_memoria === 'SEM_AVALIACAO')
      );
      eligible.sort((a, b) => {
        const aRank = a.estado_memoria === 'CRITICO' ? 0 : a.estado_memoria === 'FRACO' ? 1 : 2;
        const bRank = b.estado_memoria === 'CRITICO' ? 0 : b.estado_memoria === 'FRACO' ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
        return compareSummariesDeterministic(a, b);
      });
      break;
    }
    case 'fracos': {
      eligible = active.filter(
        (s) =>
          s.estado_memoria === 'FRACO' ||
          s.estado_memoria === 'CRITICO' ||
          (includeUnassessed && s.estado_memoria === 'SEM_AVALIACAO')
      );
      eligible.sort((a, b) => {
        const aRank = a.estado_memoria === 'FRACO' ? 0 : a.estado_memoria === 'CRITICO' ? 1 : 2;
        const bRank = b.estado_memoria === 'FRACO' ? 0 : b.estado_memoria === 'CRITICO' ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
        return compareSummariesDeterministic(a, b);
      });
      break;
    }
    case 'manter': {
      eligible = active.filter(
        (s) => s.estado_memoria === 'ESTAVEL' || s.estado_memoria === 'DOMINADO'
      );
      eligible.sort((a, b) => {
        const aHours = a.hours_since_last_review ?? 0;
        const bHours = b.hours_since_last_review ?? 0;
        if (aHours !== bHours) return bHours - aHours;
        return compareSummariesDeterministic(a, b);
      });
      break;
    }
    case 'antigos': {
      eligible = active.filter((s) => s.natural_band === 'ANTIGO');
      eligible.sort((a, b) => {
        const aHours = a.hours_since_last_review ?? 0;
        const bHours = b.hours_since_last_review ?? 0;
        if (aHours !== bHours) return bHours - aHours;
        return compareSummariesDeterministic(a, b);
      });
      break;
    }
    case 'criticos_graves': {
      eligible = active.filter((s) => s.estado_grave || s.estado_memoria === 'CRITICO');
      eligible.sort(compareSummariesDeterministic);
      break;
    }
    case 'mistura': {
      const graves = active.filter((s) => s.estado_grave).sort(compareSummariesDeterministic);
      const criticos = active
        .filter((s) => !s.estado_grave && s.estado_memoria === 'CRITICO')
        .sort(compareSummariesDeterministic);
      const fracos = active
        .filter((s) => !s.estado_grave && s.estado_memoria === 'FRACO')
        .sort(compareSummariesDeterministic);
      const estaveis = active
        .filter((s) => !s.estado_grave && s.estado_memoria === 'ESTAVEL')
        .sort(compareSummariesDeterministic);
      const dominados = active
        .filter((s) => !s.estado_grave && s.estado_memoria === 'DOMINADO')
        .sort(compareSummariesDeterministic);
      const semAval = includeUnassessed
        ? active
            .filter((s) => !s.estado_grave && s.estado_memoria === 'SEM_AVALIACAO')
            .sort(compareSummariesDeterministic)
        : [];

      const buckets = [graves, criticos, fracos, estaveis, dominados, semAval];
      const maxLen = Math.max(...buckets.map((bk) => bk.length), 0);
      const seen = new Set<string>();
      for (let i = 0; i < maxLen; i++) {
        for (const bk of buckets) {
          const item = bk[i];
          if (item && !seen.has(item.card_id)) {
            seen.add(item.card_id);
            eligible.push(item);
          }
        }
      }
      break;
    }
  }

  // Garante unicidade de card_id na fila original
  const deduped: FlashcardMemorySummary[] = [];
  const seenIds = new Set<string>();
  for (const item of eligible) {
    if (!seenIds.has(item.card_id)) {
      seenIds.add(item.card_id);
      deduped.push(item);
    }
  }

  if (options.limit && options.limit > 0) {
    return deduped.slice(0, options.limit);
  }
  return deduped;
}

export function detectSessionGravityTrigger(
  attemptsInOrder: FlashcardDominio[]
): { triggered: boolean; reason: string | null } {
  if (attemptsInOrder.length < 2) {
    return { triggered: false, reason: null };
  }

  let brancoCount = 0;
  for (let i = 0; i < attemptsInOrder.length; i++) {
    const cur = attemptsInOrder[i];
    if (cur === 'BRANCO') {
      brancoCount += 1;
      if (brancoCount >= 2) {
        return {
          triggered: true,
          reason: 'BRANCO em duas aparições na mesma sessão',
        };
      }
    }
    if (i > 0) {
      const prev = attemptsInOrder[i - 1];
      if (prev === 'ERREI' && cur === 'BRANCO') {
        return {
          triggered: true,
          reason: 'ERREI seguido de BRANCO na mesma sessão',
        };
      }
      if (prev === 'ERREI' && cur === 'ERREI') {
        return {
          triggered: true,
          reason: 'ERREI em duas aparições consecutivas na mesma sessão',
        };
      }
    }
  }

  return { triggered: false, reason: null };
}

/**
 * Reordena aparições pendentes evitando duas aparições consecutivas do mesmo card_id
 * sempre que houver outro card disponível na fila restante.
 */
export function reorderPendingAppearancesNonConsecutive(
  appearances: FlashcardAppearanceRecord[],
  lastAnsweredCardId: string | null
): FlashcardAppearanceRecord[] {
  const doneOrSkipped = appearances
    .filter((a) => a.status !== 'PENDENTE')
    .sort((a, b) => a.ordem_fila - b.ordem_fila);
  const pending = appearances
    .filter((a) => a.status === 'PENDENTE')
    .sort((a, b) => a.ordem_fila - b.ordem_fila);

  if (pending.length <= 1) {
    return [...doneOrSkipped, ...pending].map((a, idx) => ({ ...a, ordem_fila: idx }));
  }

  const reordered: FlashcardAppearanceRecord[] = [];
  const pool = [...pending];
  let prevCardId = lastAnsweredCardId;

  while (pool.length > 0) {
    let pickIdx = pool.findIndex((item) => item.card_id !== prevCardId);
    if (pickIdx < 0) pickIdx = 0;
    const [picked] = pool.splice(pickIdx, 1);
    reordered.push(picked);
    prevCardId = picked.card_id;
  }

  return [...doneOrSkipped, ...reordered].map((a, idx) => ({ ...a, ordem_fila: idx }));
}

export function createLiveSessionState(params: {
  sessionId: string;
  userId: string;
  tipoSessao: FlashcardSessionType;
  selectedCards: FlashcardMemorySummary[];
  config: Omit<
    FlashcardSessionConfigSnapshot,
    'commonReappearanceBudget' | 'erreiMinRemainingThreshold'
  >;
  nowIso?: string;
  makeUuid: () => string;
}): LiveSessionState {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const n = params.selectedCards.length;
  const commonReappearanceBudget = Math.ceil(
    n / FLASHCARD_MEMORY_CONFIG.erreiBudgetDivisor
  );
  const erreiMinRemainingThreshold = Math.ceil(
    n / FLASHCARD_MEMORY_CONFIG.erreiRemainingThresholdDivisor
  );

  const session: FlashcardSessionRecord = {
    id: params.sessionId,
    user_id: params.userId,
    tipo_sessao: params.tipoSessao,
    status: n === 0 ? 'CONCLUIDA' : 'EM_ANDAMENTO',
    quantidade_original: n,
    configuracao_snapshot: {
      ...params.config,
      commonReappearanceBudget,
      erreiMinRemainingThreshold,
    },
    started_at: nowIso,
    finished_at: n === 0 ? nowIso : null,
    created_at: nowIso,
  };

  const sessionCards: FlashcardSessionCardRecord[] = [];
  const appearances: FlashcardAppearanceRecord[] = [];

  params.selectedCards.forEach((card, idx) => {
    const scId = params.makeUuid();
    sessionCards.push({
      id: scId,
      session_id: session.id,
      card_id: card.card_id,
      ordem_original: idx,
      primeira_resposta_em: null,
      grave_detectado_na_sessao: false,
      grave_motivo_sessao: null,
      tentativas_na_sessao: 0,
    });
    appearances.push({
      id: params.makeUuid(),
      session_id: session.id,
      session_card_id: scId,
      card_id: card.card_id,
      tipo: 'ORIGINAL',
      ordem_fila: idx,
      status: 'PENDENTE',
      created_at: nowIso,
      answered_at: null,
    });
  });

  return {
    session,
    sessionCards,
    appearances,
    events: [],
    lastFeedback: null,
  };
}

/**
 * Executa a transição completa de resposta (ou pulo) de uma aparição em transação lógica pura.
 * Garante idempotência por appearance_id e no máximo um evento oficial por (session_id, card_id).
 */
export function applyAppearanceResponse(params: {
  live: LiveSessionState;
  cardStates: Record<string, FlashcardMemoryState>;
  appearanceId: string;
  resposta: FlashcardDominio | null;
  skip?: boolean;
  nowIso?: string;
  makeUuid: () => string;
}): {
  live: LiveSessionState;
  cardStates: Record<string, FlashcardMemoryState>;
  idempotentHit: boolean;
} {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const nextCardStates = { ...params.cardStates };

  const targetAppearance = params.live.appearances.find((a) => a.id === params.appearanceId);
  if (!targetAppearance) {
    throw new Error('Aparição não encontrada nesta sessão.');
  }

  // Idempotência por appearance_id
  if (targetAppearance.status !== 'PENDENTE') {
    return { live: params.live, cardStates: nextCardStates, idempotentHit: true };
  }

  if (params.live.session.status !== 'EM_ANDAMENTO') {
    throw new Error('Sessão já foi finalizada.');
  }

  const sessionCard = params.live.sessionCards.find(
    (sc) => sc.id === targetAppearance.session_card_id
  );
  if (!sessionCard) {
    throw new Error('Card da sessão não encontrado.');
  }

  const isSkip = Boolean(params.skip || !params.resposta);
  const existingOfficial = params.live.events.some(
    (ev) => ev.card_id === targetAppearance.card_id && ev.is_official
  );

  // Pular card: registra como PULADA sem alterar domínio ou estatísticas
  if (isSkip) {
    const nextAppearances = params.live.appearances.map((a) =>
      a.id === targetAppearance.id
        ? { ...a, status: 'PULADA' as const, answered_at: nowIso }
        : a
    );
    const hasPending = nextAppearances.some((a) => a.status === 'PENDENTE');
    const nextSession: FlashcardSessionRecord = hasPending
      ? params.live.session
      : { ...params.live.session, status: 'CONCLUIDA', finished_at: nowIso };

    const nextLive: LiveSessionState = {
      ...params.live,
      session: nextSession,
      appearances: nextAppearances,
      lastFeedback: {
        appearanceId: targetAppearance.id,
        cardId: targetAppearance.card_id,
        resposta: null,
        isOfficial: false,
        message: 'Aparição pulada sem alterar domínio ou estatísticas.',
        graveTriggered: false,
        graveReason: null,
        scheduledFollowup: null,
      },
    };
    return { live: nextLive, cardStates: nextCardStates, idempotentHit: false };
  }

  const resposta = params.resposta as FlashcardDominio;
  const isOfficial = !existingOfficial;
  const isDuplicate = existingOfficial;
  const attemptOrder = sessionCard.tentativas_na_sessao + 1;

  // Atualiza estado oficial do card SOMENTE na primeira resposta válida
  const prevState =
    nextCardStates[targetAppearance.card_id] ??
    createInitialMemoryState(targetAppearance.card_id, nowIso);
  let nextState: FlashcardMemoryState = { ...prevState };

  if (isOfficial) {
    nextState = {
      ...nextState,
      dominio_atual: resposta,
      estado_memoria: deriveEstadoMemoria(resposta),
      ultima_revisao_valida: nowIso,
      total_revisoes_validas: nextState.total_revisoes_validas + 1,
      total_erros: nextState.total_erros + (resposta === 'ERREI' ? 1 : 0),
      total_brancos: nextState.total_brancos + (resposta === 'BRANCO' ? 1 : 0),
      total_esforco: nextState.total_esforco + (resposta === 'ESFORCO' ? 1 : 0),
      total_tranquilo: nextState.total_tranquilo + (resposta === 'TRANQUILO' ? 1 : 0),
      total_dominado: nextState.total_dominado + (resposta === 'DOMINADO' ? 1 : 0),
      updated_at: nowIso,
    };

    // Resposta oficial ERREI, BRANCO ou ESFORCO zera imediatamente o contador de recuperação
    if (resposta === 'ERREI' || resposta === 'BRANCO' || resposta === 'ESFORCO') {
      nextState.grave_recuperacoes = 0;
    }
  }

  // Avalia gatilhos de gravidade na sequência real de tentativas do card nesta sessão
  const cardAttemptsInSession = [
    ...params.live.events
      .filter((ev) => ev.card_id === targetAppearance.card_id && ev.resposta !== null)
      .sort((a, b) => a.ordem_tentativa_card - b.ordem_tentativa_card)
      .map((ev) => ev.resposta as FlashcardDominio),
    resposta,
  ];

  const gravityEval = detectSessionGravityTrigger(cardAttemptsInSession);
  const newlyTriggeredGravity =
    gravityEval.triggered && !sessionCard.grave_detectado_na_sessao;

  if (gravityEval.triggered) {
    // Nova detecção grave zera contador de recuperação
    nextState.grave_recuperacoes = 0;
  }

  const newEvent: FlashcardReviewEventRecord = {
    id: params.makeUuid(),
    session_id: params.live.session.id,
    card_id: targetAppearance.card_id,
    appearance_id: targetAppearance.id,
    resposta,
    is_official: isOfficial,
    is_duplicate: isDuplicate,
    ordem_tentativa_card: attemptOrder,
    grave_triggered: newlyTriggeredGravity,
    grave_reason: newlyTriggeredGravity ? gravityEval.reason : null,
    answered_at: nowIso,
  };

  let nextAppearances = params.live.appearances.map((a) =>
    a.id === targetAppearance.id
      ? { ...a, status: 'RESPONDIDA' as const, answered_at: nowIso }
      : a
  );

  let scheduledFollowup: FlashcardAppearanceTipo | null = null;
  const maxOrder = nextAppearances.reduce((m, a) => Math.max(m, a.ordem_fila), 0);

  // Planeja reaparições comuns SOMENTE na primeira resposta e SOMENTE se não for GRAVE_REFORCO
  if (isOfficial && targetAppearance.tipo === 'ORIGINAL') {
    if (resposta === 'BRANCO') {
      // Deu branco SEMPRE gera reaparição no final (exceção ao orçamento-base)
      nextAppearances.push({
        id: params.makeUuid(),
        session_id: params.live.session.id,
        session_card_id: sessionCard.id,
        card_id: targetAppearance.card_id,
        tipo: 'DUPLICADA',
        ordem_fila: maxOrder + 1,
        status: 'PENDENTE',
        created_at: nowIso,
        answered_at: null,
      });
      scheduledFollowup = 'DUPLICADA';
    } else if (resposta === 'ERREI') {
      const remainingUnseenOriginals = nextAppearances.filter(
        (a) => a.tipo === 'ORIGINAL' && a.status === 'PENDENTE'
      ).length;
      const usedErreiBudget = nextAppearances.filter(
        (a) => a.tipo === 'REVISITA'
      ).length;
      const cfg = params.live.session.configuracao_snapshot;
      if (
        remainingUnseenOriginals >= cfg.erreiMinRemainingThreshold &&
        usedErreiBudget < cfg.commonReappearanceBudget
      ) {
        nextAppearances.push({
          id: params.makeUuid(),
          session_id: params.live.session.id,
          session_card_id: sessionCard.id,
          card_id: targetAppearance.card_id,
          tipo: 'REVISITA',
          ordem_fila: maxOrder + 1,
          status: 'PENDENTE',
          created_at: nowIso,
          answered_at: null,
        });
        scheduledFollowup = 'REVISITA';
      }
    }
  }

  // Se gravidade foi detectada pela primeira vez nesta sessão para este card:
  // cria exatamente 2 GRAVE_REFORCO (um no meio da fila restante, outro no final), uma única vez.
  if (newlyTriggeredGravity) {
    const pendingNow = nextAppearances
      .filter((a) => a.status === 'PENDENTE')
      .sort((a, b) => a.ordem_fila - b.ordem_fila);
    const doneNow = nextAppearances.filter((a) => a.status !== 'PENDENTE');

    const midIndex = Math.floor(pendingNow.length / 2);
    const midReinforcement: FlashcardAppearanceRecord = {
      id: params.makeUuid(),
      session_id: params.live.session.id,
      session_card_id: sessionCard.id,
      card_id: targetAppearance.card_id,
      tipo: 'GRAVE_REFORCO',
      ordem_fila: 0,
      status: 'PENDENTE',
      created_at: nowIso,
      answered_at: null,
    };
    const endReinforcement: FlashcardAppearanceRecord = {
      id: params.makeUuid(),
      session_id: params.live.session.id,
      session_card_id: sessionCard.id,
      card_id: targetAppearance.card_id,
      tipo: 'GRAVE_REFORCO',
      ordem_fila: 0,
      status: 'PENDENTE',
      created_at: nowIso,
      answered_at: null,
    };

    const withGravePending = [
      ...pendingNow.slice(0, midIndex),
      midReinforcement,
      ...pendingNow.slice(midIndex),
      endReinforcement,
    ];
    nextAppearances = [
      ...doneNow,
      ...withGravePending.map((a, i) => ({
        ...a,
        ordem_fila: (doneNow.length > 0 ? Math.max(...doneNow.map((d) => d.ordem_fila)) + 1 : 0) + i,
      })),
    ];
    scheduledFollowup = 'GRAVE_REFORCO';
  }

  nextAppearances = reorderPendingAppearancesNonConsecutive(
    nextAppearances,
    targetAppearance.card_id
  );

  const nextSessionCards = params.live.sessionCards.map((sc) =>
    sc.id === sessionCard.id
      ? {
          ...sc,
          primeira_resposta_em: sc.primeira_resposta_em ?? (isOfficial ? nowIso : null),
          grave_detectado_na_sessao:
            sc.grave_detectado_na_sessao || gravityEval.triggered,
          grave_motivo_sessao:
            sc.grave_motivo_sessao ?? (gravityEval.triggered ? gravityEval.reason : null),
          tentativas_na_sessao: attemptOrder,
        }
      : sc
  );

  const hasPending = nextAppearances.some((a) => a.status === 'PENDENTE');
  let nextSession = params.live.session;
  const nextEvents = [...params.live.events, newEvent];

  nextCardStates[targetAppearance.card_id] = nextState;

  if (!hasPending) {
    // Sessão concluída normalmente: consolidar gravidade e recuperação
    const consolidated = consolidateSessionClosure({
      session: { ...nextSession, status: 'CONCLUIDA', finished_at: nowIso },
      sessionCards: nextSessionCards,
      events: nextEvents,
      cardStates: nextCardStates,
      nowIso,
    });
    nextSession = consolidated.session;
    Object.assign(nextCardStates, consolidated.cardStates);
  }

  const domMeta = DOMINIO_OPTIONS.find((d) => d.id === resposta);
  const feedbackMsg = isOfficial
    ? domMeta?.feedbackOfficial ?? ''
    : domMeta?.feedbackReinforcement ?? '';

  return {
    live: {
      session: nextSession,
      sessionCards: nextSessionCards,
      appearances: nextAppearances,
      events: nextEvents,
      lastFeedback: {
        appearanceId: targetAppearance.id,
        cardId: targetAppearance.card_id,
        resposta,
        isOfficial,
        message: feedbackMsg,
        graveTriggered: newlyTriggeredGravity,
        graveReason: newlyTriggeredGravity ? gravityEval.reason : null,
        scheduledFollowup,
      },
    },
    cardStates: nextCardStates,
    idempotentHit: false,
  };
}

/**
 * Consolida gravidade e recuperação ao concluir ou abandonar a sessão.
 * - Sessão ABANDONADA: persiste gravidade já detectada até o momento, mas NÃO conta para recuperação.
 * - Sessão CONCLUIDA: persiste gravidade detectada E contabiliza evidência de recuperação (2 sessões consecutivas TRANQUILO/DOMINADO sem novo gatilho).
 */
export function consolidateSessionClosure(params: {
  session: FlashcardSessionRecord;
  sessionCards: FlashcardSessionCardRecord[];
  events: FlashcardReviewEventRecord[];
  cardStates: Record<string, FlashcardMemoryState>;
  nowIso?: string;
}): {
  session: FlashcardSessionRecord;
  cardStates: Record<string, FlashcardMemoryState>;
} {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const isCompleted = params.session.status === 'CONCLUIDA';
  const nextStates = { ...params.cardStates };

  for (const sc of params.sessionCards) {
    const prev = nextStates[sc.card_id];
    if (!prev) continue;

    const officialEv = params.events.find(
      (ev) => ev.card_id === sc.card_id && ev.is_official
    );
    if (!officialEv) continue; // Não inventa tentativas para cards não vistos

    if (sc.grave_detectado_na_sessao) {
      nextStates[sc.card_id] = {
        ...prev,
        estado_grave: true,
        grave_desde: prev.grave_desde ?? nowIso,
        grave_motivo: sc.grave_motivo_sessao ?? prev.grave_motivo ?? 'Gatilho grave na sessão',
        grave_recuperacoes: 0,
        updated_at: nowIso,
      };
      continue;
    }

    if (isCompleted && prev.estado_grave) {
      if (officialEv.resposta === 'TRANQUILO' || officialEv.resposta === 'DOMINADO') {
        const nextRec = prev.grave_recuperacoes + 1;
        if (nextRec >= FLASHCARD_MEMORY_CONFIG.gravityRecoveryRequiredSessions) {
          nextStates[sc.card_id] = {
            ...prev,
            estado_grave: false,
            grave_recuperacoes: nextRec,
            grave_resolvido_em: nowIso,
            updated_at: nowIso,
          };
        } else {
          nextStates[sc.card_id] = {
            ...prev,
            grave_recuperacoes: nextRec,
            updated_at: nowIso,
          };
        }
      } else {
        nextStates[sc.card_id] = {
          ...prev,
          grave_recuperacoes: 0,
          updated_at: nowIso,
        };
      }
    }
  }

  return {
    session: {
      ...params.session,
      finished_at: params.session.finished_at ?? nowIso,
    },
    cardStates: nextStates,
  };
}

export function buildSessionFinalSummary(
  live: LiveSessionState
): SessionFinalSummary {
  const officialCounts: Record<FlashcardDominio, number> = {
    ERREI: 0,
    BRANCO: 0,
    ESFORCO: 0,
    TRANQUILO: 0,
    DOMINADO: 0,
  };
  const reinforcementCounts: Record<FlashcardDominio, number> = {
    ERREI: 0,
    BRANCO: 0,
    ESFORCO: 0,
    TRANQUILO: 0,
    DOMINADO: 0,
  };

  let officialAnsweredCount = 0;
  let reinforcementAnsweredCount = 0;
  const cardsWithReinforcement = new Set<string>();
  let cardsShowingRecoverySignalCount = 0;

  for (const ev of live.events) {
    if (!ev.resposta) continue;
    if (ev.is_official) {
      officialAnsweredCount += 1;
      officialCounts[ev.resposta] += 1;
      if (ev.resposta === 'TRANQUILO' || ev.resposta === 'DOMINADO') {
        cardsShowingRecoverySignalCount += 1;
      }
    } else {
      reinforcementAnsweredCount += 1;
      reinforcementCounts[ev.resposta] += 1;
      cardsWithReinforcement.add(ev.card_id);
    }
  }

  const recoveredOfficial =
    officialCounts.ESFORCO + officialCounts.TRANQUILO + officialCounts.DOMINADO;
  const officialRecoveryRatePct =
    officialAnsweredCount > 0
      ? Math.round((recoveredOfficial / officialAnsweredCount) * 100)
      : null;

  const reinforcementAppearancesTotal = live.appearances.filter(
    (a) => a.tipo !== 'ORIGINAL'
  ).length;
  const skippedAppearancesCount = live.appearances.filter(
    (a) => a.status === 'PULADA'
  ).length;
  const cardsTriggeringGravityCount = live.sessionCards.filter(
    (sc) => sc.grave_detectado_na_sessao
  ).length;

  const startMs = Date.parse(live.session.started_at);
  const endMs = live.session.finished_at ? Date.parse(live.session.finished_at) : Date.now();
  const durationSeconds =
    Number.isFinite(startMs) && Number.isFinite(endMs)
      ? Math.max(0, Math.round((endMs - startMs) / 1000))
      : 0;

  let suggestedNextSession: FlashcardSessionType = 'mistura';
  if (cardsTriggeringGravityCount > 0) {
    suggestedNextSession = 'criticos_graves';
  } else if (officialCounts.ERREI + officialCounts.BRANCO > 0) {
    suggestedNextSession = 'esquecendo';
  } else if (officialCounts.ESFORCO > 0) {
    suggestedNextSession = 'fracos';
  } else if (officialCounts.TRANQUILO + officialCounts.DOMINADO > 0) {
    suggestedNextSession = 'manter';
  }

  return {
    sessionId: live.session.id,
    tipoSessao: live.session.tipo_sessao,
    status: live.session.status,
    durationSeconds,
    originalCardsTotal: live.session.quantidade_original,
    officialAnsweredCount,
    officialCounts,
    officialRecoveryRatePct,
    reinforcementAppearancesTotal,
    reinforcementAnsweredCount,
    reinforcementCounts,
    cardsNeedingReinforcementCount: cardsWithReinforcement.size,
    cardsTriggeringGravityCount,
    cardsShowingRecoverySignalCount,
    skippedAppearancesCount,
    suggestedNextSession,
  };
}
