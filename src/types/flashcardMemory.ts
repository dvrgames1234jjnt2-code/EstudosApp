export type FlashcardDominio =
  | 'ERREI'
  | 'BRANCO'
  | 'ESFORCO'
  | 'TRANQUILO'
  | 'DOMINADO';

export type FlashcardEstadoMemoria =
  | 'SEM_AVALIACAO'
  | 'CRITICO'
  | 'FRACO'
  | 'ESTAVEL'
  | 'DOMINADO';

export type NaturalTimeBand =
  | 'SEM_HISTORICO'
  | 'HOJE'
  | 'RECENTE'
  | 'MEDIO'
  | 'LONGO'
  | 'ANTIGO';

export type FlashcardVisualGroup =
  | 'esquecendo'
  | 'em_risco'
  | 'estaveis'
  | 'dominados'
  | 'graves'
  | 'sem_avaliacao';

export type FlashcardSessionType =
  | 'esquecendo'
  | 'fracos'
  | 'manter'
  | 'antigos'
  | 'criticos_graves'
  | 'mistura';

export type FlashcardSessionStatus =
  | 'EM_ANDAMENTO'
  | 'CONCLUIDA'
  | 'ABANDONADA';

export type FlashcardAppearanceTipo =
  | 'ORIGINAL'
  | 'REVISITA'
  | 'DUPLICADA'
  | 'GRAVE_REFORCO';

export type FlashcardAppearanceStatus =
  | 'PENDENTE'
  | 'RESPONDIDA'
  | 'PULADA';

export interface FlashcardMemoryState {
  card_id: string;
  dominio_atual: FlashcardDominio | null;
  estado_memoria: FlashcardEstadoMemoria;
  estado_grave: boolean;
  grave_desde: string | null;
  grave_motivo: string | null;
  grave_recuperacoes: number;
  grave_resolvido_em: string | null;
  ultima_revisao_valida: string | null;
  total_revisoes_validas: number;
  total_erros: number;
  total_brancos: number;
  total_esforco: number;
  total_tranquilo: number;
  total_dominado: number;
  ativo: boolean;
  updated_at: string;
}

export interface FlashcardSessionConfigSnapshot {
  deckId: string | null;
  includeSubdecks: boolean;
  includeUnassessed: boolean;
  limit: number | null; // null = sem limite
  commonReappearanceBudget: number;
  erreiMinRemainingThreshold: number;
}

export interface FlashcardSessionRecord {
  id: string;
  user_id: string;
  tipo_sessao: FlashcardSessionType;
  status: FlashcardSessionStatus;
  quantidade_original: number;
  configuracao_snapshot: FlashcardSessionConfigSnapshot;
  started_at: string;
  finished_at: string | null;
  created_at: string;
}

export interface FlashcardSessionCardRecord {
  id: string;
  session_id: string;
  card_id: string;
  ordem_original: number;
  primeira_resposta_em: string | null;
  grave_detectado_na_sessao: boolean;
  grave_motivo_sessao: string | null;
  tentativas_na_sessao: number;
}

export interface FlashcardAppearanceRecord {
  id: string; // appearance_id
  session_id: string;
  session_card_id: string;
  card_id: string;
  tipo: FlashcardAppearanceTipo;
  ordem_fila: number;
  status: FlashcardAppearanceStatus;
  created_at: string;
  answered_at: string | null;
}

export interface FlashcardReviewEventRecord {
  id: string;
  session_id: string;
  card_id: string;
  appearance_id: string;
  resposta: FlashcardDominio | null;
  skipped?: boolean;
  is_official: boolean;
  is_duplicate: boolean;
  ordem_tentativa_card: number;
  grave_triggered: boolean;
  grave_reason: string | null;
  answered_at: string;
  metadata?: Record<string, unknown>;
}

export interface FlashcardMemorySummary {
  card_id: string;
  dominio_atual: FlashcardDominio | null;
  estado_memoria: FlashcardEstadoMemoria;
  estado_grave: boolean;
  grave_desde: string | null;
  grave_motivo: string | null;
  grave_recuperacoes: number;
  grave_resolvido_em: string | null;
  ultima_revisao_valida: string | null;
  hours_since_last_review: number | null;
  natural_band: NaturalTimeBand;
  natural_band_label: string;
  interpretation_label: string;
  visual_group: FlashcardVisualGroup;
  priority_level: number;
  total_revisoes_validas: number;
  total_erros: number;
  total_brancos: number;
  total_esforco: number;
  total_tranquilo: number;
  total_dominado: number;
  official_recovery_rate_pct: number | null;
  ativo: boolean;
}

export interface LiveSessionState {
  session: FlashcardSessionRecord;
  sessionCards: FlashcardSessionCardRecord[];
  appearances: FlashcardAppearanceRecord[];
  events: FlashcardReviewEventRecord[];
  lastFeedback: {
    appearanceId: string;
    cardId: string;
    resposta: FlashcardDominio | null;
    isOfficial: boolean;
    message: string;
    graveTriggered: boolean;
    graveReason: string | null;
    scheduledFollowup: FlashcardAppearanceTipo | null;
  } | null;
}

export interface SessionFinalSummary {
  sessionId: string;
  tipoSessao: FlashcardSessionType;
  status: FlashcardSessionStatus;
  durationSeconds: number;
  // Desempenho oficial (primeira resposta válida de cada card)
  originalCardsTotal: number;
  officialAnsweredCount: number;
  officialCounts: Record<FlashcardDominio, number>;
  officialRecoveryRatePct: number | null;
  // Reforço na sessão (reaparições)
  reinforcementAppearancesTotal: number;
  reinforcementAnsweredCount: number;
  reinforcementCounts: Record<FlashcardDominio, number>;
  cardsNeedingReinforcementCount: number;
  cardsTriggeringGravityCount: number;
  cardsShowingRecoverySignalCount: number;
  skippedAppearancesCount: number;
  suggestedNextSession: FlashcardSessionType;
}

export interface DominioOptionMeta {
  id: FlashcardDominio;
  label: string;
  shortLabel: string;
  feedbackOfficial: string;
  feedbackReinforcement: string;
  shortcut: string;
  btnCls: string;
}

export const FLASHCARD_MEMORY_CONFIG = {
  // Faixas de tempo natural (em horas), centralizadas para ajuste sem alterar histórico
  naturalTimeHours: {
    hojeMax: 24,
    recenteMax: 72, // 3 dias
    medioMax: 168, // 7 dias
    longoMax: 720, // 30 dias
  },
  // Quantas sessões distintas e consecutivas (TRANQUILO/DOMINADO sem novo gatilho) removem estado_grave
  gravityRecoveryRequiredSessions: 2,
  // Orçamento-base de reaparições comuns por ERREI: ceil(N / erreiBudgetDivisor)
  erreiBudgetDivisor: 5,
  // Limiar mínimo de originais ainda não vistos para ERREI agendar revisita: ceil(N / erreiThresholdDivisor)
  erreiRemainingThresholdDivisor: 3,
} as const;

export const DOMINIO_OPTIONS: DominioOptionMeta[] = [
  {
    id: 'ERREI',
    label: 'Errei — tentei algo',
    shortLabel: 'Errei',
    feedbackOfficial: 'Vamos reforçar este conteúdo.',
    feedbackReinforcement: 'Reforço registrado — não altera seu domínio oficial.',
    shortcut: '1',
    btnCls: 'border-rose-500/40 bg-rose-500/12 hover:bg-rose-500/22 text-rose-200',
  },
  {
    id: 'BRANCO',
    label: 'Deu branco',
    shortLabel: 'Deu branco',
    feedbackOfficial: 'Este card voltará ao final para uma nova tentativa.',
    feedbackReinforcement: 'Reforço registrado — sem alteração no domínio oficial.',
    shortcut: '2',
    btnCls: 'border-red-500/45 bg-red-500/15 hover:bg-red-500/25 text-red-200',
  },
  {
    id: 'ESFORCO',
    label: 'Demorei, mas acertei',
    shortLabel: 'Com esforço',
    feedbackOfficial: 'Você recuperou, mas ainda exige esforço.',
    feedbackReinforcement: 'Acerto no reforço registrado — domínio oficial preservado.',
    shortcut: '3',
    btnCls: 'border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/22 text-amber-200',
  },
  {
    id: 'TRANQUILO',
    label: 'Acertei tranquilo',
    shortLabel: 'Tranquilo',
    feedbackOfficial: 'Recuperação estável.',
    feedbackReinforcement: 'Acertou no reforço — não conta como novo acerto oficial.',
    shortcut: '4',
    btnCls: 'border-sky-500/40 bg-sky-500/12 hover:bg-sky-500/22 text-sky-200',
  },
  {
    id: 'DOMINADO',
    label: 'Dominado — na ponta da língua',
    shortLabel: 'Dominado',
    feedbackOfficial: 'Conhecimento na ponta da língua.',
    feedbackReinforcement: 'Acertou no reforço — domínio oficial mantido sem distorção.',
    shortcut: '5',
    btnCls: 'border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-200',
  },
];

export const SESSION_TYPE_OPTIONS: {
  id: FlashcardSessionType;
  label: string;
  description: string;
  accentCls: string;
}[] = [
  {
    id: 'esquecendo',
    label: 'Revisar o que estou esquecendo',
    description: 'Críticos e fracos, priorizando os mais antigos.',
    accentCls: 'border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/18 text-amber-200',
  },
  {
    id: 'fracos',
    label: 'Reforçar o que está fraco',
    description: 'Fracos e críticos, com atenção aos recentes e antigos.',
    accentCls: 'border-orange-400/40 bg-orange-500/10 hover:bg-orange-500/18 text-orange-200',
  },
  {
    id: 'manter',
    label: 'Manter o que já sei',
    description: 'Estáveis e dominados, priorizando os mais antigos.',
    accentCls: 'border-sky-400/40 bg-sky-500/10 hover:bg-sky-500/18 text-sky-200',
  },
  {
    id: 'antigos',
    label: 'Ver coisas antigas',
    description: 'Cards há mais de 30 dias sem revisão, qualquer domínio.',
    accentCls: 'border-purple-400/40 bg-purple-500/10 hover:bg-purple-500/18 text-purple-200',
  },
  {
    id: 'criticos_graves',
    label: 'Ver críticos ou graves',
    description: 'Críticos e graves, com graves persistentes primeiro.',
    accentCls: 'border-rose-400/45 bg-rose-500/12 hover:bg-rose-500/20 text-rose-200',
  },
  {
    id: 'mistura',
    label: 'Mistura equilibrada',
    description: 'Amostra distribuída entre os estados, incluindo graves.',
    accentCls: 'border-emerald-400/40 bg-emerald-500/10 hover:bg-emerald-500/18 text-emerald-200',
  },
];
