-- ==============================================================================
-- FLASHCARDS v2.0 — SCHEMA LIMPO & ESPELHO DE MEMÓRIA
-- Remove tabelas legadas (cards_minigames, deck_minigames, collections,
-- card_progress, card_reviews, cards) e cria a arquitetura limpa da v2.0.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ──────────────────────────────────────────────────────────────────────────────
-- 1. LIMPEZA DAS TABELAS LEGADAS DE FLASHCARDS E DECKS ANTIGOS
-- ──────────────────────────────────────────────────────────────────────────────
DROP TABLE IF EXISTS public.flashcard_review_events CASCADE;
DROP TABLE IF EXISTS public.flashcard_appearances CASCADE;
DROP TABLE IF EXISTS public.flashcard_session_cards CASCADE;
DROP TABLE IF EXISTS public.flashcard_sessions CASCADE;
DROP TABLE IF EXISTS public.flashcard_memory_states CASCADE;
DROP TABLE IF EXISTS public.flashcards CASCADE;
DROP TABLE IF EXISTS public.cards_minigames CASCADE;
DROP TABLE IF EXISTS public.deck_minigames CASCADE;
DROP TABLE IF EXISTS public.collections CASCADE;
DROP TABLE IF EXISTS public.card_progress CASCADE;
DROP TABLE IF EXISTS public.card_reviews CASCADE;
DROP TABLE IF EXISTS public.cards CASCADE;
DROP TABLE IF EXISTS public.decks CASCADE;

-- ──────────────────────────────────────────────────────────────────────────────
-- 2. ENUMS CONTROLADOS (v2.0)
-- ──────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_dominio_enum') THEN
    CREATE TYPE public.flashcard_dominio_enum AS ENUM (
      'ERREI',
      'BRANCO',
      'ESFORCO',
      'TRANQUILO',
      'DOMINADO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_estado_memoria_enum') THEN
    CREATE TYPE public.flashcard_estado_memoria_enum AS ENUM (
      'SEM_AVALIACAO',
      'CRITICO',
      'FRACO',
      'ESTAVEL',
      'DOMINADO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_session_status_enum') THEN
    CREATE TYPE public.flashcard_session_status_enum AS ENUM (
      'EM_ANDAMENTO',
      'CONCLUIDA',
      'ABANDONADA'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_appearance_tipo_enum') THEN
    CREATE TYPE public.flashcard_appearance_tipo_enum AS ENUM (
      'ORIGINAL',
      'REVISITA',
      'DUPLICADA',
      'GRAVE_REFORCO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_appearance_status_enum') THEN
    CREATE TYPE public.flashcard_appearance_status_enum AS ENUM (
      'PENDENTE',
      'RESPONDIDA',
      'PULADA'
    );
  END IF;
END $$;

-- ──────────────────────────────────────────────────────────────────────────────
-- 3. TABELA public.decks (Hierarquia recursiva limpa)
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.decks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  parent_id   UUID NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  description TEXT NOT NULL DEFAULT '',
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT decks_no_self_parent CHECK (parent_id IS DISTINCT FROM id)
);

ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS user_id UUID NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_decks_parent_position
  ON public.decks (parent_id, position, created_at);

-- ──────────────────────────────────────────────────────────────────────────────
-- 4. TABELA public.flashcards (Fonte única dos cards + estado v2.0)
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.flashcards (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  deck_id                UUID NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  front                  TEXT NOT NULL,
  back                   TEXT NOT NULL,
  classifications        JSONB NOT NULL DEFAULT '[]'::jsonb,
  dominio_atual          public.flashcard_dominio_enum NULL,
  estado_memoria         public.flashcard_estado_memoria_enum NOT NULL DEFAULT 'SEM_AVALIACAO',
  estado_grave           BOOLEAN NOT NULL DEFAULT FALSE,
  grave_desde            TIMESTAMPTZ NULL,
  grave_motivo           TEXT NULL,
  grave_recuperacoes     INTEGER NOT NULL DEFAULT 0,
  grave_resolvido_em     TIMESTAMPTZ NULL,
  ultima_revisao_valida  TIMESTAMPTZ NULL,
  total_revisoes_validas INTEGER NOT NULL DEFAULT 0,
  total_erros            INTEGER NOT NULL DEFAULT 0,
  total_brancos          INTEGER NOT NULL DEFAULT 0,
  total_esforco          INTEGER NOT NULL DEFAULT 0,
  total_tranquilo        INTEGER NOT NULL DEFAULT 0,
  total_dominado         INTEGER NOT NULL DEFAULT 0,
  ativo                  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flashcards_deck_id
  ON public.flashcards (deck_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_estado_memoria
  ON public.flashcards (estado_memoria);
CREATE INDEX IF NOT EXISTS idx_flashcards_ultima_revisao_valida
  ON public.flashcards (ultima_revisao_valida);
CREATE INDEX IF NOT EXISTS idx_flashcards_estado_grave
  ON public.flashcards (estado_grave) WHERE estado_grave = TRUE;

-- ──────────────────────────────────────────────────────────────────────────────
-- 5. TABELA public.flashcard_sessions
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.flashcard_sessions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo_sessao           TEXT NOT NULL,
  status                public.flashcard_session_status_enum NOT NULL DEFAULT 'EM_ANDAMENTO',
  quantidade_original   INTEGER NOT NULL DEFAULT 0,
  configuracao_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at           TIMESTAMPTZ NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flashcard_sessions_user_status
  ON public.flashcard_sessions (user_id, status, started_at DESC);

-- ──────────────────────────────────────────────────────────────────────────────
-- 6. TABELA public.flashcard_session_cards
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.flashcard_session_cards (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id                UUID NOT NULL REFERENCES public.flashcard_sessions(id) ON DELETE CASCADE,
  card_id                   UUID NOT NULL REFERENCES public.flashcards(id) ON DELETE CASCADE,
  ordem_original            INTEGER NOT NULL DEFAULT 0,
  primeira_resposta_em      TIMESTAMPTZ NULL,
  grave_detectado_na_sessao BOOLEAN NOT NULL DEFAULT FALSE,
  grave_motivo_sessao       TEXT NULL,
  tentativas_na_sessao      INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT uq_flashcard_session_card UNIQUE (session_id, card_id)
);

CREATE INDEX IF NOT EXISTS idx_flashcard_session_cards_session
  ON public.flashcard_session_cards (session_id, ordem_original);

-- ──────────────────────────────────────────────────────────────────────────────
-- 7. TABELA public.flashcard_appearances
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.flashcard_appearances (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID NOT NULL REFERENCES public.flashcard_sessions(id) ON DELETE CASCADE,
  session_card_id UUID NOT NULL REFERENCES public.flashcard_session_cards(id) ON DELETE CASCADE,
  card_id         UUID NOT NULL REFERENCES public.flashcards(id) ON DELETE CASCADE,
  tipo            public.flashcard_appearance_tipo_enum NOT NULL DEFAULT 'ORIGINAL',
  ordem_fila      INTEGER NOT NULL DEFAULT 0,
  status          public.flashcard_appearance_status_enum NOT NULL DEFAULT 'PENDENTE',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  answered_at     TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_flashcard_appearances_session_queue
  ON public.flashcard_appearances (session_id, status, ordem_fila);

-- ──────────────────────────────────────────────────────────────────────────────
-- 8. TABELA public.flashcard_review_events (Registro imutável)
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.flashcard_review_events (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id           UUID NOT NULL REFERENCES public.flashcard_sessions(id) ON DELETE CASCADE,
  card_id              UUID NOT NULL REFERENCES public.flashcards(id) ON DELETE CASCADE,
  appearance_id        UUID NOT NULL REFERENCES public.flashcard_appearances(id) ON DELETE CASCADE,
  resposta             public.flashcard_dominio_enum NOT NULL,
  is_official          BOOLEAN NOT NULL DEFAULT FALSE,
  is_duplicate         BOOLEAN NOT NULL DEFAULT FALSE,
  ordem_tentativa_card INTEGER NOT NULL DEFAULT 1,
  grave_triggered      BOOLEAN NOT NULL DEFAULT FALSE,
  grave_reason         TEXT NULL,
  answered_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT uq_flashcard_review_event_appearance UNIQUE (appearance_id)
);

-- Garante no máximo um evento oficial por (session_id, card_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_flashcard_official_event_per_session_card
  ON public.flashcard_review_events (session_id, card_id)
  WHERE is_official = TRUE;

CREATE INDEX IF NOT EXISTS idx_flashcard_review_events_session_card
  ON public.flashcard_review_events (session_id, card_id, ordem_tentativa_card);

-- ──────────────────────────────────────────────────────────────────────────────
-- 9. ROW LEVEL SECURITY (RLS)
-- ──────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_session_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_appearances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_review_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "decks_owner_or_shared_all" ON public.decks;
CREATE POLICY "decks_owner_or_shared_all"
  ON public.decks
  FOR ALL
  USING (user_id IS NULL OR auth.uid() = user_id)
  WITH CHECK (user_id IS NULL OR auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcards_owner_or_shared_read" ON public.flashcards;
CREATE POLICY "flashcards_owner_or_shared_read"
  ON public.flashcards
  FOR SELECT
  USING (user_id IS NULL OR auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcards_owner_write" ON public.flashcards;
CREATE POLICY "flashcards_owner_write"
  ON public.flashcards
  FOR ALL
  USING (user_id IS NULL OR auth.uid() = user_id)
  WITH CHECK (user_id IS NULL OR auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcard_sessions_owner_all" ON public.flashcard_sessions;
CREATE POLICY "flashcard_sessions_owner_all"
  ON public.flashcard_sessions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcard_session_cards_owner_all" ON public.flashcard_session_cards;
CREATE POLICY "flashcard_session_cards_owner_all"
  ON public.flashcard_session_cards
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "flashcard_appearances_owner_all" ON public.flashcard_appearances;
CREATE POLICY "flashcard_appearances_owner_all"
  ON public.flashcard_appearances
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "flashcard_review_events_owner_select" ON public.flashcard_review_events;
CREATE POLICY "flashcard_review_events_owner_select"
  ON public.flashcard_review_events
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    )
  );

-- ──────────────────────────────────────────────────────────────────────────────
-- 10. FUNÇÃO AUXILIAR DE ESTADO DE MEMÓRIA
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_derivar_estado_memoria(p_dominio public.flashcard_dominio_enum)
RETURNS public.flashcard_estado_memoria_enum
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_dominio
    WHEN 'ERREI' THEN 'CRITICO'::public.flashcard_estado_memoria_enum
    WHEN 'BRANCO' THEN 'CRITICO'::public.flashcard_estado_memoria_enum
    WHEN 'ESFORCO' THEN 'FRACO'::public.flashcard_estado_memoria_enum
    WHEN 'TRANQUILO' THEN 'ESTAVEL'::public.flashcard_estado_memoria_enum
    WHEN 'DOMINADO' THEN 'DOMINADO'::public.flashcard_estado_memoria_enum
  END;
$$;
