import type { FlashcardRichContent } from './flashcardContent';

export type ReviewStatus = 'new' | 'learning' | 'reviewing' | 'mastered';

export type BuiltinCardClassificationId =
  | 'alta_incidencia'
  | 'pegadinha'
  | 'decoreba'
  | 'formula'
  | 'lei_seca'
  | 'conceito_chave'
  | 'duvida'
  | 'favorito';

export interface ExtraClassificationPreset {
  id: BuiltinCardClassificationId;
  label: string;
  shortLabel: string;
  description: string;
  chipCls: string;
}

export const EXTRA_CLASSIFICATION_PRESETS: ExtraClassificationPreset[] = [
  {
    id: 'alta_incidencia',
    label: 'Cai Muito em Prova',
    shortLabel: 'Cai na Prova',
    description: 'Assunto recorrente ou de alta probabilidade de cobrança.',
    chipCls: 'border-amber-500/35 bg-amber-500/12 text-amber-200',
  },
  {
    id: 'pegadinha',
    label: 'Pegadinha de Banca',
    shortLabel: 'Pegadinha',
    description: 'Exceção, detalhe traiçoeiro ou troca frequente de termos.',
    chipCls: 'border-rose-500/35 bg-rose-500/12 text-rose-200',
  },
  {
    id: 'decoreba',
    label: 'Decoreba / Prazo / Valor',
    shortLabel: 'Decoreba',
    description: 'Prazos, percentuais, alíquotas ou listas literais.',
    chipCls: 'border-purple-500/35 bg-purple-500/12 text-purple-200',
  },
  {
    id: 'formula',
    label: 'Fórmula / Cálculo',
    shortLabel: 'Fórmula',
    description: 'Equação, taxa equivalente, juros ou raciocínio quantitativo.',
    chipCls: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-200',
  },
  {
    id: 'lei_seca',
    label: 'Lei / Norma / Regra',
    shortLabel: 'Norma/Lei',
    description: 'Artigo de lei, resolução CMN/BACEN ou normativo oficial.',
    chipCls: 'border-indigo-500/35 bg-indigo-500/12 text-indigo-200',
  },
  {
    id: 'conceito_chave',
    label: 'Conceito-Chave',
    shortLabel: 'Conceito',
    description: 'Base fundamental para entender todo o capítulo.',
    chipCls: 'border-sky-500/35 bg-sky-500/12 text-sky-200',
  },
  {
    id: 'duvida',
    label: 'Em Dúvida / Revisar',
    shortLabel: 'Dúvida',
    description: 'Ponto que precisa de releitura ou atenção extra.',
    chipCls: 'border-orange-500/35 bg-orange-500/12 text-orange-200',
  },
  {
    id: 'favorito',
    label: 'Favorito ★',
    shortLabel: 'Favorito',
    description: 'Cartão marcado como prioritário pelo estudante.',
    chipCls: 'border-yellow-500/35 bg-yellow-500/12 text-yellow-200',
  },
];

export type UnseenTimeBucket =
  | 'unseen'
  | 'recent'
  | 'days_2_6'
  | 'days_7_14'
  | 'days_15_30'
  | 'days_30_plus';

export type AutoPerformanceClass =
  | 'nunca_visto'
  | 'critico'
  | 'esquecido'
  | 'atencao'
  | 'consolidado'
  | 'recente';

export interface CardHistoryMetrics {
  lastSeenAt: string | null;
  hoursUnseen: number | null;
  daysUnseen: number | null;
  unseenBucket: UnseenTimeBucket;
  unseenLabel: string;
  viewsCount: number;
  correctCount: number;
  errorCount: number;
  accuracyPct: number | null;
  lastOutcome: 'right' | 'wrong' | null;
  autoClass: AutoPerformanceClass;
  autoClassLabel: string;
  autoClassCls: string;
  extraClassifications: string[];
}

export interface DeckRecord {
  id: string;
  name: string;
  parent_id: string | null;
  description: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface FlashcardRecord {
  id: string;
  deck_id: string;
  front: string;
  back: string;
  front_content?: FlashcardRichContent | null;
  back_content?: FlashcardRichContent | null;
  topic?: string | null;
  classifications?: string[];
  created_at: string;
  updated_at: string;
}

export interface ReviewResponseEntry {
  reviewed_at: string;
  review_status: ReviewStatus;
  confidence: number;
  outcome?: 'right' | 'wrong';
}

export interface CardReviewRecord {
  id: string;
  card_id: string;
  review_status: ReviewStatus;
  confidence: number;
  views_count?: number;
  correct_count?: number;
  error_count?: number;
  reviewed_at: string;
  response_history: ReviewResponseEntry[];
}

export interface DeckStats {
  ownCardsCount: number;
  descendantCardsCount: number;
  totalCardsCount: number;
  directSubdecksCount: number;
  totalSubdecksCount: number;
  masteredCount: number;
  learningCount: number;
  unseenCount: number;
  staleCount: number;
  errorCardsCount: number;
  totalCorrectSum: number;
  totalErrorSum: number;
  lastActivityAt: string | null;
}

export interface DeckTreeNode {
  deck: DeckRecord;
  depth: number;
  children: DeckTreeNode[];
  stats: DeckStats;
  breadcrumb: DeckRecord[];
  fullPath: string;
}

export interface SearchResultItem {
  type: 'deck' | 'card';
  id: string;
  deckId: string;
  title: string;
  subtitle?: string;
  fullPath: string;
  breadcrumb: DeckRecord[];
  matchedFields: string[];
}

export interface TreeExportDeckNode {
  name: string;
  description: string;
  position: number;
  cards: {
    front: string;
    back: string;
    front_content?: FlashcardRichContent | null;
    back_content?: FlashcardRichContent | null;
    topic?: string | null;
    classifications?: string[];
  }[];
  children: TreeExportDeckNode[];
}

export interface TreeExportPayload {
  version: 1;
  exported_at: string;
  decks: TreeExportDeckNode[];
}

export interface FlashcardTreeSnapshot {
  decks: DeckRecord[];
  flashcards: FlashcardRecord[];
  reviews: CardReviewRecord[];
  storageBackend: 'supabase' | 'local-file';
}
