import type {
  CardReviewRecord,
  DeckRecord,
  FlashcardRecord,
} from '@/types/flashcardTree';
import type {
  FlashcardDominio,
  FlashcardMemorySummary,
} from '@/types/flashcardMemory';

export type HotelRoomId =
  | 'enfermaria'
  | 'estudos'
  | 'academia'
  | 'descanso'
  | 'piscina';

export type HotelCardLocation = HotelRoomId | 'checkin';

export type HotelNavSection =
  | 'inicio'
  | 'decks'
  | 'revisoes'
  | 'estatisticas'
  | 'historico'
  | 'configuracoes';

export type HotelDataSource = 'supabase' | 'local';

export interface HotelRoomMeta {
  id: HotelRoomId;
  order: number;
  name: string;
  categoryLabel: string;
  shortLabel: string;
  dominio: FlashcardDominio;
  description: string;
  meaning: string;
  accentHex: string;
  surfaceClass: string;
  borderClass: string;
  textClass: string;
  badgeClass: string;
  barClass: string;
  isError: boolean;
}

/**
 * Ordem pedagógica de progressão:
 * GRAVES → ERROS → LENTOS → FÁCEIS → DOMINADOS
 */
export const HOTEL_ROOMS: HotelRoomMeta[] = [
  {
    id: 'enfermaria',
    order: 1,
    name: 'Enfermaria',
    categoryLabel: 'Graves',
    shortLabel: 'Graves',
    dominio: 'BRANCO',
    description: 'Prioridade máxima. Exigem atenção imediata.',
    meaning: 'Cards com desconhecimento ou dificuldades graves.',
    accentHex: '#c87272',
    surfaceClass: 'bg-[#211819]/90',
    borderClass: 'border-rose-300/[0.12] hover:border-rose-300/30',
    textClass: 'text-rose-200/90',
    badgeClass: 'bg-rose-400/10 text-rose-200/90 border-rose-300/15',
    barClass: 'bg-[#c86b6b]',
    isError: true,
  },
  {
    id: 'estudos',
    order: 2,
    name: 'Sala de Estudos',
    categoryLabel: 'Erros',
    shortLabel: 'Erros',
    dominio: 'ERREI',
    description: 'Reforce o conteúdo para corrigir falhas.',
    meaning: 'Cards que o estudante errou.',
    accentHex: '#d98a8a',
    surfaceClass: 'bg-[#20191a]/90',
    borderClass: 'border-rose-200/[0.1] hover:border-rose-200/25',
    textClass: 'text-rose-200/85',
    badgeClass: 'bg-rose-300/10 text-rose-200/85 border-rose-200/15',
    barClass: 'bg-[#d98a8a]',
    isError: true,
  },
  {
    id: 'academia',
    order: 3,
    name: 'Academia',
    categoryLabel: 'Lentos',
    shortLabel: 'Lentos',
    dominio: 'ESFORCO',
    description: 'Você sabe, mas pode ganhar mais agilidade.',
    meaning: 'Cards que o estudante consegue responder, mas demora para recuperar.',
    accentHex: '#d9b26f',
    surfaceClass: 'bg-[#201c17]/90',
    borderClass: 'border-amber-200/[0.1] hover:border-amber-200/25',
    textClass: 'text-amber-200/90',
    badgeClass: 'bg-amber-200/10 text-amber-200/90 border-amber-200/15',
    barClass: 'bg-[#d9b26f]',
    isError: false,
  },
  {
    id: 'descanso',
    order: 4,
    name: 'Quarto de Descanso',
    categoryLabel: 'Fáceis',
    shortLabel: 'Fáceis',
    dominio: 'TRANQUILO',
    description: 'Recuperados com facilidade. Revisões periódicas.',
    meaning: 'Cards que o estudante responde facilmente.',
    accentHex: '#8fb398',
    surfaceClass: 'bg-[#181f1b]/90',
    borderClass: 'border-[#8fb398]/[0.14] hover:border-[#a7c8af]/30',
    textClass: 'text-[#bdd6c3]',
    badgeClass: 'bg-[#8fb398]/12 text-[#cfe2d3] border-[#8fb398]/20',
    barClass: 'bg-[#8fb398]',
    isError: false,
  },
  {
    id: 'piscina',
    order: 5,
    name: 'Piscina',
    categoryLabel: 'Dominados',
    shortLabel: 'Dominados',
    dominio: 'DOMINADO',
    description: 'Conhecimento dominado. Mantenha a memória ativa.',
    meaning: 'Cards que o estudante já domina.',
    accentHex: '#6cb3c7',
    surfaceClass: 'bg-[#151f24]/90',
    borderClass: 'border-sky-200/[0.12] hover:border-sky-200/28',
    textClass: 'text-sky-200/90',
    badgeClass: 'bg-sky-300/10 text-sky-200/90 border-sky-200/15',
    barClass: 'bg-[#6eb6c8]',
    isError: false,
  },
];

export const HOTEL_ROOM_MAP: Record<HotelRoomId, HotelRoomMeta> = {
  enfermaria: HOTEL_ROOMS[0],
  estudos: HOTEL_ROOMS[1],
  academia: HOTEL_ROOMS[2],
  descanso: HOTEL_ROOMS[3],
  piscina: HOTEL_ROOMS[4],
};

export interface HotelReviewHistoryItem {
  id: string;
  cardId: string;
  deckId: string;
  frontPreview: string;
  fromRoom: HotelCardLocation;
  toRoom: HotelRoomId;
  dominio: FlashcardDominio;
  isCorrect: boolean;
  elapsedSeconds: number;
  reviewedAt: string;
}

export interface HotelSettings {
  /** Progressão passo a passo (ex: de Graves só sobe para Erros) vs classificação direta */
  stepByStepProgression: boolean;
  /** Exibir cronômetro informativo durante a revisão (nunca move cards automaticamente) */
  showTimerInReview: boolean;
  /** Exibir animações suaves de portas e transições */
  enableAnimations: boolean;
}

export const DEFAULT_HOTEL_SETTINGS: HotelSettings = {
  stepByStepProgression: false,
  showTimerInReview: true,
  enableAnimations: true,
};

export interface HotelLocalStore {
  version: 1;
  decks: DeckRecord[];
  flashcards: FlashcardRecord[];
  reviews: CardReviewRecord[];
  /** Estado de sala salvo explicitamente por card (nunca muda por tempo decorrido) */
  cardRooms: Record<string, HotelRoomId>;
  history: HotelReviewHistoryItem[];
  settings: HotelSettings;
}

export interface HotelRoomCounts {
  enfermaria: number;
  estudos: number;
  academia: number;
  descanso: number;
  piscina: number;
  checkin: number;
  total: number;
}

export interface HotelCardEnriched {
  card: FlashcardRecord;
  deckId: string;
  floorId: string;
  subdeckId: string | null;
  location: HotelCardLocation;
  lastReviewedAt: string | null;
  totalReviews: number;
  correctCount: number;
  errorCount: number;
}

export function createEmptyRoomCounts(): HotelRoomCounts {
  return {
    enfermaria: 0,
    estudos: 0,
    academia: 0,
    descanso: 0,
    piscina: 0,
    checkin: 0,
    total: 0,
  };
}

export function dominioToHotelRoom(dominio: FlashcardDominio): HotelRoomId {
  switch (dominio) {
    case 'BRANCO':
      return 'enfermaria';
    case 'ERREI':
      return 'estudos';
    case 'ESFORCO':
      return 'academia';
    case 'TRANQUILO':
      return 'descanso';
    case 'DOMINADO':
      return 'piscina';
  }
}

export function hotelRoomToReviewStatus(room: HotelRoomId): {
  reviewStatus: 'new' | 'learning' | 'reviewing' | 'mastered';
  confidence: number;
} {
  switch (room) {
    case 'enfermaria':
      return { reviewStatus: 'learning', confidence: 1 };
    case 'estudos':
      return { reviewStatus: 'learning', confidence: 1 };
    case 'academia':
      return { reviewStatus: 'reviewing', confidence: 2 };
    case 'descanso':
      return { reviewStatus: 'reviewing', confidence: 3 };
    case 'piscina':
      return { reviewStatus: 'mastered', confidence: 4 };
  }
}

/**
 * Classificação única de quarto usada tanto pelo Hotel quanto pela árvore de Flashcards.
 * Cada card pertence a no máximo 1 quarto:
 * - Enfermaria (Graves): estado_grave ou dominio_atual === 'BRANCO'
 * - Estudos (Erros): dominio_atual === 'ERREI'
 * - Academia (Lentos): dominio_atual === 'ESFORCO'
 * - Descanso (Fáceis): dominio_atual === 'TRANQUILO'
 * - Piscina (Dominados): dominio_atual === 'DOMINADO'
 */
export function getMemorySummaryRoomId(
  sum?: FlashcardMemorySummary | null
): HotelRoomId | null {
  if (!sum) return null;
  if (sum.estado_grave || sum.dominio_atual === 'BRANCO') {
    return 'enfermaria';
  }
  if (sum.dominio_atual) {
    return dominioToHotelRoom(sum.dominio_atual);
  }
  if (sum.estado_memoria === 'DOMINADO') return 'piscina';
  if (sum.estado_memoria === 'ESTAVEL') return 'descanso';
  if (sum.estado_memoria === 'FRACO') return 'academia';
  if (sum.estado_memoria === 'CRITICO') return 'estudos';
  return null;
}

/**
 * Calcula a próxima sala após uma resposta.
 * Nunca altera a sala apenas por tempo decorrido.
 */
export function computeNextHotelRoom(
  current: HotelCardLocation,
  selectedDominio: FlashcardDominio,
  stepByStep: boolean
): HotelRoomId {
  const directTarget = dominioToHotelRoom(selectedDominio);
  if (!stepByStep || current === 'checkin') {
    return directTarget;
  }

  const order: HotelRoomId[] = [
    'enfermaria',
    'estudos',
    'academia',
    'descanso',
    'piscina',
  ];
  const curIdx = order.indexOf(current);
  const tgtIdx = order.indexOf(directTarget);

  // Se errou ou deu branco, desce imediatamente para reforço real
  if (tgtIdx < curIdx) return directTarget;
  // Se acertou e stepByStep estiver ativo, sobe no máximo 1 ambiente por vez
  if (tgtIdx > curIdx + 1) return order[curIdx + 1];
  return directTarget;
}

/**
 * Resolve a sala atual de um card com base em dados reais persistidos.
 * Nunca reclassifica automaticamente por tempo decorrido.
 */
export function resolveCardHotelLocation(
  cardId: string,
  explicitCardRooms: Record<string, HotelRoomId>,
  memorySummary?: FlashcardMemorySummary,
  review?: CardReviewRecord
): HotelCardLocation {
  // Prioridade 1: memória oficial Supabase (v2)
  if (memorySummary && (memorySummary.dominio_atual || memorySummary.estado_grave)) {
    if (memorySummary.estado_grave || memorySummary.dominio_atual === 'BRANCO') {
      return 'enfermaria';
    }
    if (memorySummary.dominio_atual) {
      return dominioToHotelRoom(memorySummary.dominio_atual);
    }
  }

  // Prioridade 2: sala registrada explicitamente no armazenamento do Hotel
  if (explicitCardRooms[cardId]) {
    return explicitCardRooms[cardId];
  }

  // Prioridade 3: histórico legado card_reviews
  if (review && review.response_history && review.response_history.length > 0) {
    const last = review.response_history[review.response_history.length - 1];
    if (last.confidence <= 1) return 'enfermaria';
    if (last.confidence === 2 || last.outcome === 'wrong') return 'estudos';
    if (last.confidence === 3) return 'academia';
    if (last.confidence === 4) return 'descanso';
    if (last.confidence >= 5 || last.review_status === 'mastered') return 'piscina';
  }

  if (review) {
    if (review.review_status === 'mastered') return 'piscina';
    if (review.confidence <= 1) return 'enfermaria';
    if (review.confidence === 2) return 'estudos';
    if (review.confidence === 3) return 'academia';
    if (review.confidence >= 4) return 'descanso';
  }

  return 'checkin';
}

export function getLocationLabel(loc: HotelCardLocation): string {
  if (loc === 'checkin') return 'Recepção (Novo)';
  const meta = HOTEL_ROOM_MAP[loc];
  return `${meta.name} (${meta.categoryLabel})`;
}

export function isDominioCorrect(dominio: FlashcardDominio): boolean {
  return dominio === 'ESFORCO' || dominio === 'TRANQUILO' || dominio === 'DOMINADO';
}
