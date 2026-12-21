-- ==============================================================================
-- FLASHCARDS v3.0 — ARQUITETURA EM 3 CAMADAS + CONTEÚDO RICO EM JSON (ZERO PERDA)
-- Estratégia EXPAND-AND-CONTRACT:
--   • Camada 1: public.flashcards          (identidade, conteúdo texto + JSONB)
--   • Camada 2: public.flashcard_progress  (estado atual da memória por usuário)
--   • Camada 3: flashcard_sessions / session_cards / appearances / review_events
--
-- SEGURANÇA:
--   • NÃO executa DROP TABLE nem DROP COLUMN (preserva 100% dos dados legados).
--   • Faz backfill automático e idempotente de flashcard_progress e JSONB.
--   • Inclui RPC transacional fn_record_flashcard_answer e auditoria de migração.
--   • A etapa de limpeza final (CONTRACT) está comentada no rodapé deste arquivo.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ──────────────────────────────────────────────────────────────────────────────
-- 1. ENUMS CONTROLADOS (idempotentes)
-- ──────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_dominio_enum') THEN
    CREATE TYPE public.flashcard_dominio_enum AS ENUM (
      'ERREI', 'BRANCO', 'ESFORCO', 'TRANQUILO', 'DOMINADO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_estado_memoria_enum') THEN
    CREATE TYPE public.flashcard_estado_memoria_enum AS ENUM (
      'SEM_AVALIACAO', 'CRITICO', 'FRACO', 'ESTAVEL', 'DOMINADO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_session_status_enum') THEN
    CREATE TYPE public.flashcard_session_status_enum AS ENUM (
      'EM_ANDAMENTO', 'CONCLUIDA', 'ABANDONADA'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_appearance_tipo_enum') THEN
    CREATE TYPE public.flashcard_appearance_tipo_enum AS ENUM (
      'ORIGINAL', 'REVISITA', 'DUPLICADA', 'GRAVE_REFORCO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'flashcard_appearance_status_enum') THEN
    CREATE TYPE public.flashcard_appearance_status_enum AS ENUM (
      'PENDENTE', 'RESPONDIDA', 'PULADA'
    );
  END IF;
END $$;

-- ──────────────────────────────────────────────────────────────────────────────
-- 2. FUNÇÕES AUXILIARES & TRIGGERS RESTAURADOS (v1 -> v3)
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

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

CREATE OR REPLACE FUNCTION public.fn_prevent_deck_cycle()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_has_cycle BOOLEAN;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'Um deck não pode ser movido para dentro de si mesmo (id=%).', NEW.id;
  END IF;

  WITH RECURSIVE ancestors AS (
    SELECT id, parent_id
    FROM public.decks
    WHERE id = NEW.parent_id

    UNION ALL

    SELECT d.id, d.parent_id
    FROM public.decks d
    JOIN ancestors a ON d.id = a.parent_id
    WHERE a.parent_id IS NOT NULL
  )
  SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = NEW.id) INTO v_has_cycle;

  IF v_has_cycle THEN
    RAISE EXCEPTION 'Ciclo hierárquico detectado ao mover o deck (id=%).', NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

-- ──────────────────────────────────────────────────────────────────────────────
-- 3. TABELA public.decks (com triggers restaurados)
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
CREATE INDEX IF NOT EXISTS idx_decks_user_id
  ON public.decks (user_id);

DROP TRIGGER IF EXISTS trg_prevent_deck_cycle ON public.decks;
CREATE TRIGGER trg_prevent_deck_cycle
  BEFORE INSERT OR UPDATE OF parent_id ON public.decks
  FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_deck_cycle();

DROP TRIGGER IF EXISTS trg_decks_updated_at ON public.decks;
CREATE TRIGGER trg_decks_updated_at
  BEFORE UPDATE ON public.decks
  FOR EACH ROW EXECUTE FUNCTION public.fn_touch_updated_at();

CREATE OR REPLACE VIEW public.v_decks_with_path AS
WITH RECURSIVE deck_tree AS (
  SELECT
    id, user_id, name, parent_id, description, position, created_at, updated_at,
    0 AS depth,
    ARRAY[id] AS id_path,
    name AS full_path
  FROM public.decks
  WHERE parent_id IS NULL

  UNION ALL

  SELECT
    d.id, d.user_id, d.name, d.parent_id, d.description, d.position, d.created_at, d.updated_at,
    dt.depth + 1,
    dt.id_path || d.id,
    dt.full_path || ' / ' || d.name
  FROM public.decks d
  JOIN deck_tree dt ON d.parent_id = dt.id
)
SELECT * FROM deck_tree;

CREATE OR REPLACE FUNCTION public.get_deck_descendants(p_deck_id UUID)
RETURNS TABLE(id UUID, depth INTEGER)
LANGUAGE sql
STABLE
AS $$
  WITH RECURSIVE sub AS (
    SELECT d.id, 0 AS depth FROM public.decks d WHERE d.id = p_deck_id
    UNION ALL
    SELECT c.id, s.depth + 1 FROM public.decks c JOIN sub s ON c.parent_id = s.id
  )
  SELECT sub.id, sub.depth FROM sub;
$$;

-- ──────────────────────────────────────────────────────────────────────────────
-- 4. CAMADA 1 — public.flashcards (identidade, organização + frente/verso JSONB)
--    Mantém colunas legadas de estado nesta etapa (EXPAND) para zero perda.
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.flashcards (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  deck_id         UUID NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  front           TEXT NOT NULL,
  back            TEXT NOT NULL,
  front_content   JSONB NULL,
  back_content    JSONB NULL,
  topic           TEXT NULL,
  classifications JSONB NOT NULL DEFAULT '[]'::jsonb,
  ativo           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.flashcards
  ADD COLUMN IF NOT EXISTS front_content   JSONB NULL,
  ADD COLUMN IF NOT EXISTS back_content    JSONB NULL,
  ADD COLUMN IF NOT EXISTS topic           TEXT NULL,
  ADD COLUMN IF NOT EXISTS classifications JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ativo           BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'flashcards_front_content_shape_chk'
      AND conrelid = 'public.flashcards'::regclass
  ) THEN
    ALTER TABLE public.flashcards
      ADD CONSTRAINT flashcards_front_content_shape_chk
      CHECK (
        front_content IS NULL OR (
          jsonb_typeof(front_content) = 'object'
          AND jsonb_typeof(front_content -> 'blocks') = 'array'
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'flashcards_back_content_shape_chk'
      AND conrelid = 'public.flashcards'::regclass
  ) THEN
    ALTER TABLE public.flashcards
      ADD CONSTRAINT flashcards_back_content_shape_chk
      CHECK (
        back_content IS NULL OR (
          jsonb_typeof(back_content) = 'object'
          AND jsonb_typeof(back_content -> 'blocks') = 'array'
        )
      ) NOT VALID;
  END IF;
END $$;

-- Backfill automático de front_content / back_content a partir de front / back texto
UPDATE public.flashcards
SET front_content = jsonb_build_object(
  'version', 1,
  'blocks', jsonb_build_array(
    jsonb_build_object(
      'type', 'paragraph',
      'runs', jsonb_build_array(jsonb_build_object('text', btrim(front)))
    )
  )
)
WHERE front_content IS NULL AND btrim(COALESCE(front, '')) <> '';

UPDATE public.flashcards
SET back_content = jsonb_build_object(
  'version', 1,
  'blocks', jsonb_build_array(
    jsonb_build_object(
      'type', 'paragraph',
      'runs', jsonb_build_array(jsonb_build_object('text', btrim(back)))
    )
  )
)
WHERE back_content IS NULL AND btrim(COALESCE(back, '')) <> '';

ALTER TABLE public.flashcards VALIDATE CONSTRAINT flashcards_front_content_shape_chk;
ALTER TABLE public.flashcards VALIDATE CONSTRAINT flashcards_back_content_shape_chk;

DROP TRIGGER IF EXISTS trg_flashcards_updated_at ON public.flashcards;
CREATE TRIGGER trg_flashcards_updated_at
  BEFORE UPDATE ON public.flashcards
  FOR EACH ROW EXECUTE FUNCTION public.fn_touch_updated_at();

CREATE INDEX IF NOT EXISTS idx_flashcards_deck_id ON public.flashcards (deck_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_user_id ON public.flashcards (user_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_ativo ON public.flashcards (deck_id) WHERE ativo = TRUE;

-- ──────────────────────────────────────────────────────────────────────────────
-- 5. CAMADA 2 — public.flashcard_progress (estado atual da memória por usuário)
-- ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.flashcard_progress (
  user_id                UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id                UUID NOT NULL REFERENCES public.flashcards(id) ON DELETE CASCADE,
  dominio_atual          public.flashcard_dominio_enum NULL,
  estado_memoria         public.flashcard_estado_memoria_enum NOT NULL DEFAULT 'SEM_AVALIACAO',
  estado_grave           BOOLEAN NOT NULL DEFAULT FALSE,
  grave_desde            TIMESTAMPTZ NULL,
  grave_motivo           TEXT NULL,
  grave_recuperacoes     INTEGER NOT NULL DEFAULT 0 CHECK (grave_recuperacoes >= 0),
  grave_resolvido_em     TIMESTAMPTZ NULL,
  ultima_revisao_valida  TIMESTAMPTZ NULL,
  total_revisoes_validas INTEGER NOT NULL DEFAULT 0 CHECK (total_revisoes_validas >= 0),
  total_erros            INTEGER NOT NULL DEFAULT 0 CHECK (total_erros >= 0),
  total_brancos          INTEGER NOT NULL DEFAULT 0 CHECK (total_brancos >= 0),
  total_esforco          INTEGER NOT NULL DEFAULT 0 CHECK (total_esforco >= 0),
  total_tranquilo        INTEGER NOT NULL DEFAULT 0 CHECK (total_tranquilo >= 0),
  total_dominado         INTEGER NOT NULL DEFAULT 0 CHECK (total_dominado >= 0),
  pausado                BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, card_id),
  CONSTRAINT fp_counters_match_total CHECK (
    total_revisoes_validas =
      total_erros + total_brancos + total_esforco + total_tranquilo + total_dominado
  ),
  CONSTRAINT fp_dominio_estado_consistent CHECK (
    (dominio_atual IS NULL AND estado_memoria = 'SEM_AVALIACAO')
    OR (dominio_atual IS NOT NULL AND estado_memoria <> 'SEM_AVALIACAO')
  )
);

DROP TRIGGER IF EXISTS trg_flashcard_progress_updated_at ON public.flashcard_progress;
CREATE TRIGGER trg_flashcard_progress_updated_at
  BEFORE UPDATE ON public.flashcard_progress
  FOR EACH ROW EXECUTE FUNCTION public.fn_touch_updated_at();

CREATE INDEX IF NOT EXISTS idx_fp_user_estado_ultima
  ON public.flashcard_progress (user_id, estado_memoria, ultima_revisao_valida);
CREATE INDEX IF NOT EXISTS idx_fp_user_grave
  ON public.flashcard_progress (user_id) WHERE estado_grave = TRUE;
CREATE INDEX IF NOT EXISTS idx_fp_card_id
  ON public.flashcard_progress (card_id);

-- Backfill idempotente a partir das colunas legadas de public.flashcards (se existirem)
DO $$
DECLARE
  v_has_legacy BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'flashcards'
      AND column_name = 'total_revisoes_validas'
  ) INTO v_has_legacy;

  IF v_has_legacy THEN
    INSERT INTO public.flashcard_progress (
      user_id,
      card_id,
      dominio_atual,
      estado_memoria,
      estado_grave,
      grave_desde,
      grave_motivo,
      grave_recuperacoes,
      grave_resolvido_em,
      ultima_revisao_valida,
      total_revisoes_validas,
      total_erros,
      total_brancos,
      total_esforco,
      total_tranquilo,
      total_dominado,
      pausado,
      updated_at
    )
    SELECT
      f.user_id,
      f.id,
      f.dominio_atual,
      CASE
        WHEN f.dominio_atual IS NULL THEN 'SEM_AVALIACAO'::public.flashcard_estado_memoria_enum
        ELSE public.fn_derivar_estado_memoria(f.dominio_atual)
      END,
      COALESCE(f.estado_grave, FALSE),
      f.grave_desde,
      f.grave_motivo,
      GREATEST(0, COALESCE(f.grave_recuperacoes, 0)),
      f.grave_resolvido_em,
      f.ultima_revisao_valida,
      GREATEST(0, COALESCE(f.total_erros, 0))
        + GREATEST(0, COALESCE(f.total_brancos, 0))
        + GREATEST(0, COALESCE(f.total_esforco, 0))
        + GREATEST(0, COALESCE(f.total_tranquilo, 0))
        + GREATEST(0, COALESCE(f.total_dominado, 0)),
      GREATEST(0, COALESCE(f.total_erros, 0)),
      GREATEST(0, COALESCE(f.total_brancos, 0)),
      GREATEST(0, COALESCE(f.total_esforco, 0)),
      GREATEST(0, COALESCE(f.total_tranquilo, 0)),
      GREATEST(0, COALESCE(f.total_dominado, 0)),
      NOT COALESCE(f.ativo, TRUE),
      COALESCE(f.updated_at, now())
    FROM public.flashcards f
    WHERE f.user_id IS NOT NULL
    ON CONFLICT (user_id, card_id) DO NOTHING;
  END IF;
END $$;

-- ──────────────────────────────────────────────────────────────────────────────
-- 6. CAMADA 3 — SESSÕES, FILA E HISTÓRICO IMUTÁVEL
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

CREATE TABLE IF NOT EXISTS public.flashcard_session_cards (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id                UUID NOT NULL REFERENCES public.flashcard_sessions(id) ON DELETE CASCADE,
  user_id                   UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id                   UUID NOT NULL REFERENCES public.flashcards(id) ON DELETE CASCADE,
  ordem_original            INTEGER NOT NULL DEFAULT 0,
  primeira_resposta_em      TIMESTAMPTZ NULL,
  grave_detectado_na_sessao BOOLEAN NOT NULL DEFAULT FALSE,
  grave_motivo_sessao       TEXT NULL,
  tentativas_na_sessao      INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT uq_flashcard_session_card UNIQUE (session_id, card_id)
);

CREATE TABLE IF NOT EXISTS public.flashcard_appearances (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID NOT NULL REFERENCES public.flashcard_sessions(id) ON DELETE CASCADE,
  session_card_id UUID NOT NULL REFERENCES public.flashcard_session_cards(id) ON DELETE CASCADE,
  user_id         UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id         UUID NOT NULL REFERENCES public.flashcards(id) ON DELETE CASCADE,
  tipo            public.flashcard_appearance_tipo_enum NOT NULL DEFAULT 'ORIGINAL',
  ordem_fila      INTEGER NOT NULL DEFAULT 0,
  status          public.flashcard_appearance_status_enum NOT NULL DEFAULT 'PENDENTE',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  answered_at     TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS public.flashcard_review_events (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id           UUID NOT NULL REFERENCES public.flashcard_sessions(id) ON DELETE CASCADE,
  user_id              UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id              UUID NOT NULL REFERENCES public.flashcards(id) ON DELETE CASCADE,
  appearance_id        UUID NOT NULL REFERENCES public.flashcard_appearances(id) ON DELETE CASCADE,
  resposta             public.flashcard_dominio_enum NULL,
  skipped              BOOLEAN NOT NULL DEFAULT FALSE,
  is_official          BOOLEAN NOT NULL DEFAULT FALSE,
  is_duplicate         BOOLEAN NOT NULL DEFAULT FALSE,
  ordem_tentativa_card INTEGER NOT NULL DEFAULT 1 CHECK (ordem_tentativa_card >= 1),
  grave_triggered      BOOLEAN NOT NULL DEFAULT FALSE,
  grave_reason         TEXT NULL,
  answered_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT uq_flashcard_review_event_appearance UNIQUE (appearance_id)
);

-- Expansão segura para bases v2 já existentes
ALTER TABLE public.flashcard_session_cards
  ADD COLUMN IF NOT EXISTS user_id UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.flashcard_appearances
  ADD COLUMN IF NOT EXISTS user_id UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.flashcard_review_events
  ADD COLUMN IF NOT EXISTS user_id UUID NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS skipped BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.flashcard_review_events
  ALTER COLUMN resposta DROP NOT NULL;

-- Backfill de user_id nas tabelas filhas a partir de flashcard_sessions
UPDATE public.flashcard_session_cards sc
SET user_id = s.user_id
FROM public.flashcard_sessions s
WHERE sc.session_id = s.id AND sc.user_id IS NULL;

UPDATE public.flashcard_appearances a
SET user_id = s.user_id
FROM public.flashcard_sessions s
WHERE a.session_id = s.id AND a.user_id IS NULL;

UPDATE public.flashcard_review_events e
SET user_id = s.user_id
FROM public.flashcard_sessions s
WHERE e.session_id = s.id AND e.user_id IS NULL;

-- Constraints de integridade e FKs compostas
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_fs_id_user'
      AND conrelid = 'public.flashcard_sessions'::regclass
  ) THEN
    ALTER TABLE public.flashcard_sessions
      ADD CONSTRAINT uq_fs_id_user UNIQUE (id, user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_fsc_id_session_card_user'
      AND conrelid = 'public.flashcard_session_cards'::regclass
  ) THEN
    ALTER TABLE public.flashcard_session_cards
      ADD CONSTRAINT uq_fsc_id_session_card_user UNIQUE (id, session_id, card_id, user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_fa_id_session_card_user'
      AND conrelid = 'public.flashcard_appearances'::regclass
  ) THEN
    ALTER TABLE public.flashcard_appearances
      ADD CONSTRAINT uq_fa_id_session_card_user UNIQUE (id, session_id, card_id, user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fre_skipped_resposta_chk'
      AND conrelid = 'public.flashcard_review_events'::regclass
  ) THEN
    ALTER TABLE public.flashcard_review_events
      ADD CONSTRAINT fre_skipped_resposta_chk CHECK (
        (skipped = TRUE AND resposta IS NULL AND is_official = FALSE)
        OR (skipped = FALSE AND resposta IS NOT NULL)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_fsc_session_user'
      AND conrelid = 'public.flashcard_session_cards'::regclass
  ) THEN
    ALTER TABLE public.flashcard_session_cards
      ADD CONSTRAINT fk_fsc_session_user
      FOREIGN KEY (session_id, user_id)
      REFERENCES public.flashcard_sessions (id, user_id)
      ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_fa_session_card_coherent'
      AND conrelid = 'public.flashcard_appearances'::regclass
  ) THEN
    ALTER TABLE public.flashcard_appearances
      ADD CONSTRAINT fk_fa_session_card_coherent
      FOREIGN KEY (session_card_id, session_id, card_id, user_id)
      REFERENCES public.flashcard_session_cards (id, session_id, card_id, user_id)
      ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_fre_appearance_coherent'
      AND conrelid = 'public.flashcard_review_events'::regclass
  ) THEN
    ALTER TABLE public.flashcard_review_events
      ADD CONSTRAINT fk_fre_appearance_coherent
      FOREIGN KEY (appearance_id, session_id, card_id, user_id)
      REFERENCES public.flashcard_appearances (id, session_id, card_id, user_id)
      ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_flashcard_sessions_user_status
  ON public.flashcard_sessions (user_id, status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_flashcard_session_cards_session
  ON public.flashcard_session_cards (session_id, ordem_original);
CREATE INDEX IF NOT EXISTS idx_flashcard_appearances_session_queue
  ON public.flashcard_appearances (session_id, status, ordem_fila);
CREATE UNIQUE INDEX IF NOT EXISTS uq_flashcard_official_event_per_session_card
  ON public.flashcard_review_events (session_id, card_id)
  WHERE is_official = TRUE;
CREATE INDEX IF NOT EXISTS idx_flashcard_review_events_session_card
  ON public.flashcard_review_events (session_id, card_id, ordem_tentativa_card);
CREATE INDEX IF NOT EXISTS idx_flashcard_review_events_user_card_time
  ON public.flashcard_review_events (user_id, card_id, answered_at DESC);

-- Trigger de imutabilidade: impede UPDATE/DELETE acidental em eventos históricos
CREATE OR REPLACE FUNCTION public.fn_block_flashcard_review_event_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.allow_event_purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'flashcard_review_events é imutável (operação % bloqueada).', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_flashcard_review_events ON public.flashcard_review_events;
CREATE TRIGGER trg_immutable_flashcard_review_events
  BEFORE UPDATE OR DELETE ON public.flashcard_review_events
  FOR EACH ROW EXECUTE FUNCTION public.fn_block_flashcard_review_event_mutation();

-- ──────────────────────────────────────────────────────────────────────────────
-- 7. ROW LEVEL SECURITY (RLS) REFORÇADA
-- ──────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_session_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_appearances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_review_events ENABLE ROW LEVEL SECURITY;

-- Decks: leitura de próprios ou compartilhados; escrita apenas do dono
DROP POLICY IF EXISTS "decks_owner_or_shared_all" ON public.decks;
DROP POLICY IF EXISTS "decks_read_own_or_shared" ON public.decks;
DROP POLICY IF EXISTS "decks_write_own" ON public.decks;
CREATE POLICY "decks_read_own_or_shared"
  ON public.decks FOR SELECT
  USING (user_id IS NULL OR auth.uid() = user_id);
CREATE POLICY "decks_write_own"
  ON public.decks FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Flashcards: leitura de próprios ou compartilhados; escrita apenas do dono
DROP POLICY IF EXISTS "flashcards_owner_or_shared_read" ON public.flashcards;
DROP POLICY IF EXISTS "flashcards_owner_write" ON public.flashcards;
DROP POLICY IF EXISTS "flashcards_read_own_or_shared" ON public.flashcards;
DROP POLICY IF EXISTS "flashcards_write_own" ON public.flashcards;
CREATE POLICY "flashcards_read_own_or_shared"
  ON public.flashcards FOR SELECT
  USING (user_id IS NULL OR auth.uid() = user_id);
CREATE POLICY "flashcards_write_own"
  ON public.flashcards FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Flashcard Progress: cada estudante acessa apenas o próprio estado de memória
DROP POLICY IF EXISTS "flashcard_progress_owner_select" ON public.flashcard_progress;
DROP POLICY IF EXISTS "flashcard_progress_owner_write" ON public.flashcard_progress;
CREATE POLICY "flashcard_progress_owner_select"
  ON public.flashcard_progress FOR SELECT
  USING (auth.uid() = user_id);
CREATE POLICY "flashcard_progress_owner_write"
  ON public.flashcard_progress FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Sessões, cards de sessão e aparições: policy direta por user_id
DROP POLICY IF EXISTS "flashcard_sessions_owner_all" ON public.flashcard_sessions;
CREATE POLICY "flashcard_sessions_owner_all"
  ON public.flashcard_sessions FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcard_session_cards_owner_all" ON public.flashcard_session_cards;
CREATE POLICY "flashcard_session_cards_owner_all"
  ON public.flashcard_session_cards FOR ALL
  USING (
    auth.uid() = user_id
    OR (user_id IS NULL AND EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    ))
  )
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "flashcard_appearances_owner_all" ON public.flashcard_appearances;
CREATE POLICY "flashcard_appearances_owner_all"
  ON public.flashcard_appearances FOR ALL
  USING (
    auth.uid() = user_id
    OR (user_id IS NULL AND EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    ))
  )
  WITH CHECK (auth.uid() = user_id);

-- Eventos imutáveis: somente SELECT para o dono (INSERT via RPC transacional)
DROP POLICY IF EXISTS "flashcard_review_events_owner_select" ON public.flashcard_review_events;
CREATE POLICY "flashcard_review_events_owner_select"
  ON public.flashcard_review_events FOR SELECT
  USING (
    auth.uid() = user_id
    OR (user_id IS NULL AND EXISTS (
      SELECT 1 FROM public.flashcard_sessions s
      WHERE s.id = session_id AND s.user_id = auth.uid()
    ))
  );

-- ──────────────────────────────────────────────────────────────────────────────
-- 8. VIEW DE LEITURA CONSOLIDADA (Catálogo + Espelho de Memória)
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW public.v_flashcards_with_progress AS
SELECT
  f.id,
  f.user_id AS owner_user_id,
  f.deck_id,
  f.front,
  f.back,
  f.front_content,
  f.back_content,
  f.topic,
  f.classifications,
  f.ativo,
  f.created_at,
  f.updated_at AS card_updated_at,
  p.user_id AS progress_user_id,
  p.dominio_atual,
  COALESCE(p.estado_memoria, 'SEM_AVALIACAO'::public.flashcard_estado_memoria_enum) AS estado_memoria,
  COALESCE(p.estado_grave, FALSE) AS estado_grave,
  p.grave_desde,
  p.grave_motivo,
  COALESCE(p.grave_recuperacoes, 0) AS grave_recuperacoes,
  p.grave_resolvido_em,
  p.ultima_revisao_valida,
  COALESCE(p.total_revisoes_validas, 0) AS total_revisoes_validas,
  COALESCE(p.total_erros, 0) AS total_erros,
  COALESCE(p.total_brancos, 0) AS total_brancos,
  COALESCE(p.total_esforco, 0) AS total_esforco,
  COALESCE(p.total_tranquilo, 0) AS total_tranquilo,
  COALESCE(p.total_dominado, 0) AS total_dominado,
  COALESCE(p.pausado, FALSE) AS pausado,
  p.updated_at AS progress_updated_at
FROM public.flashcards f
LEFT JOIN public.flashcard_progress p
  ON p.card_id = f.id
 AND (auth.uid() IS NULL OR p.user_id = auth.uid());

-- ──────────────────────────────────────────────────────────────────────────────
-- 9. RPC TRANSACIONAL ATÔMICA: fn_record_flashcard_answer
--    Insere evento imutável + atualiza aparição/session_card + atualiza progresso
--    (somente quando is_official = TRUE). Totalmente idempotente por appearance_id.
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_record_flashcard_answer(
  p_user_id       UUID,
  p_session_id    UUID,
  p_appearance_id UUID,
  p_resposta      public.flashcard_dominio_enum DEFAULT NULL,
  p_skipped       BOOLEAN DEFAULT FALSE,
  p_grave_trigger BOOLEAN DEFAULT FALSE,
  p_grave_reason  TEXT DEFAULT NULL,
  p_answered_at   TIMESTAMPTZ DEFAULT now(),
  p_metadata      JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_ap         public.flashcard_appearances%ROWTYPE;
  v_session    public.flashcard_sessions%ROWTYPE;
  v_sc         public.flashcard_session_cards%ROWTYPE;
  v_existing   public.flashcard_review_events%ROWTYPE;
  v_has_off    BOOLEAN;
  v_is_off     BOOLEAN;
  v_is_dup     BOOLEAN;
  v_attempt    INTEGER;
  v_estado     public.flashcard_estado_memoria_enum;
  v_event_id   UUID;
BEGIN
  -- Segurança: usuário autenticado só pode registrar a própria resposta
  IF v_caller_uid IS NOT NULL AND v_caller_uid <> p_user_id THEN
    RAISE EXCEPTION 'Operação não autorizada para este usuário.';
  END IF;

  SELECT * INTO v_session
  FROM public.flashcard_sessions
  WHERE id = p_session_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessão não encontrada.';
  END IF;

  SELECT * INTO v_ap
  FROM public.flashcard_appearances
  WHERE id = p_appearance_id AND session_id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aparição não encontrada nesta sessão.';
  END IF;

  -- Idempotência por appearance_id
  IF v_ap.status <> 'PENDENTE' THEN
    SELECT * INTO v_existing
    FROM public.flashcard_review_events
    WHERE appearance_id = p_appearance_id;

    RETURN jsonb_build_object(
      'idempotent_hit', TRUE,
      'event_id', v_existing.id,
      'is_official', COALESCE(v_existing.is_official, FALSE)
    );
  END IF;

  IF v_session.status <> 'EM_ANDAMENTO' THEN
    RAISE EXCEPTION 'Sessão já foi encerrada.';
  END IF;

  SELECT * INTO v_sc
  FROM public.flashcard_session_cards
  WHERE id = v_ap.session_card_id AND session_id = p_session_id
  FOR UPDATE;

  IF p_skipped THEN
    UPDATE public.flashcard_appearances
    SET status = 'PULADA', answered_at = p_answered_at
    WHERE id = p_appearance_id;

    RETURN jsonb_build_object(
      'idempotent_hit', FALSE,
      'skipped', TRUE,
      'is_official', FALSE
    );
  END IF;

  IF p_resposta IS NULL THEN
    RAISE EXCEPTION 'Resposta obrigatória quando a aparição não é pulada.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.flashcard_review_events
    WHERE session_id = p_session_id
      AND card_id = v_ap.card_id
      AND is_official = TRUE
  ) INTO v_has_off;

  v_is_off  := NOT v_has_off;
  v_is_dup  := v_has_off;
  v_attempt := COALESCE(v_sc.tentativas_na_sessao, 0) + 1;

  INSERT INTO public.flashcard_review_events (
    session_id,
    user_id,
    card_id,
    appearance_id,
    resposta,
    skipped,
    is_official,
    is_duplicate,
    ordem_tentativa_card,
    grave_triggered,
    grave_reason,
    answered_at,
    metadata
  ) VALUES (
    p_session_id,
    p_user_id,
    v_ap.card_id,
    p_appearance_id,
    p_resposta,
    FALSE,
    v_is_off,
    v_is_dup,
    v_attempt,
    COALESCE(p_grave_trigger, FALSE),
    p_grave_reason,
    p_answered_at,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_event_id;

  UPDATE public.flashcard_appearances
  SET status = 'RESPONDIDA', answered_at = p_answered_at
  WHERE id = p_appearance_id;

  UPDATE public.flashcard_session_cards
  SET tentativas_na_sessao = v_attempt,
      primeira_resposta_em = COALESCE(primeira_resposta_em, p_answered_at),
      grave_detectado_na_sessao = grave_detectado_na_sessao OR COALESCE(p_grave_trigger, FALSE),
      grave_motivo_sessao = COALESCE(p_grave_reason, grave_motivo_sessao)
  WHERE id = v_sc.id;

  -- Atualiza espelho da memória SOMENTE no evento oficial da sessão
  IF v_is_off THEN
    v_estado := public.fn_derivar_estado_memoria(p_resposta);

    INSERT INTO public.flashcard_progress (
      user_id,
      card_id,
      dominio_atual,
      estado_memoria,
      estado_grave,
      grave_desde,
      grave_motivo,
      grave_recuperacoes,
      ultima_revisao_valida,
      total_revisoes_validas,
      total_erros,
      total_brancos,
      total_esforco,
      total_tranquilo,
      total_dominado,
      updated_at
    ) VALUES (
      p_user_id,
      v_ap.card_id,
      p_resposta,
      v_estado,
      COALESCE(p_grave_trigger, FALSE),
      CASE WHEN p_grave_trigger THEN p_answered_at ELSE NULL END,
      CASE WHEN p_grave_trigger THEN p_grave_reason ELSE NULL END,
      0,
      p_answered_at,
      1,
      CASE WHEN p_resposta = 'ERREI' THEN 1 ELSE 0 END,
      CASE WHEN p_resposta = 'BRANCO' THEN 1 ELSE 0 END,
      CASE WHEN p_resposta = 'ESFORCO' THEN 1 ELSE 0 END,
      CASE WHEN p_resposta = 'TRANQUILO' THEN 1 ELSE 0 END,
      CASE WHEN p_resposta = 'DOMINADO' THEN 1 ELSE 0 END,
      p_answered_at
    )
    ON CONFLICT (user_id, card_id) DO UPDATE SET
      dominio_atual          = EXCLUDED.dominio_atual,
      estado_memoria         = EXCLUDED.estado_memoria,
      estado_grave           = flashcard_progress.estado_grave OR COALESCE(p_grave_trigger, FALSE),
      grave_desde            = CASE
                                 WHEN COALESCE(p_grave_trigger, FALSE) AND NOT flashcard_progress.estado_grave
                                   THEN p_answered_at
                                 ELSE flashcard_progress.grave_desde
                               END,
      grave_motivo           = CASE
                                 WHEN COALESCE(p_grave_trigger, FALSE) AND p_grave_reason IS NOT NULL
                                   THEN p_grave_reason
                                 ELSE flashcard_progress.grave_motivo
                               END,
      grave_recuperacoes     = CASE
                                 WHEN p_resposta IN ('ERREI', 'BRANCO', 'ESFORCO') THEN 0
                                 ELSE flashcard_progress.grave_recuperacoes
                               END,
      ultima_revisao_valida  = p_answered_at,
      total_revisoes_validas = flashcard_progress.total_revisoes_validas + 1,
      total_erros            = flashcard_progress.total_erros + CASE WHEN p_resposta = 'ERREI' THEN 1 ELSE 0 END,
      total_brancos          = flashcard_progress.total_brancos + CASE WHEN p_resposta = 'BRANCO' THEN 1 ELSE 0 END,
      total_esforco          = flashcard_progress.total_esforco + CASE WHEN p_resposta = 'ESFORCO' THEN 1 ELSE 0 END,
      total_tranquilo        = flashcard_progress.total_tranquilo + CASE WHEN p_resposta = 'TRANQUILO' THEN 1 ELSE 0 END,
      total_dominado         = flashcard_progress.total_dominado + CASE WHEN p_resposta = 'DOMINADO' THEN 1 ELSE 0 END,
      updated_at             = p_answered_at;
  END IF;

  RETURN jsonb_build_object(
    'idempotent_hit', FALSE,
    'event_id', v_event_id,
    'is_official', v_is_off,
    'is_duplicate', v_is_dup,
    'attempt_order', v_attempt
  );
END;
$$;

-- Reconciliação: reconstrói contadores de flashcard_progress a partir dos eventos imutáveis
CREATE OR REPLACE FUNCTION public.fn_recompute_flashcard_progress(
  p_user_id UUID,
  p_card_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_last       RECORD;
  v_counts     RECORD;
BEGIN
  IF v_caller_uid IS NOT NULL AND v_caller_uid <> p_user_id THEN
    RAISE EXCEPTION 'Operação não autorizada para este usuário.';
  END IF;

  SELECT resposta, answered_at INTO v_last
  FROM public.flashcard_review_events
  WHERE user_id = p_user_id
    AND card_id = p_card_id
    AND is_official = TRUE
    AND skipped = FALSE
  ORDER BY answered_at DESC
  LIMIT 1;

  SELECT
    COUNT(*)::INTEGER AS total,
    COUNT(*) FILTER (WHERE resposta = 'ERREI')::INTEGER AS erros,
    COUNT(*) FILTER (WHERE resposta = 'BRANCO')::INTEGER AS brancos,
    COUNT(*) FILTER (WHERE resposta = 'ESFORCO')::INTEGER AS esforco,
    COUNT(*) FILTER (WHERE resposta = 'TRANQUILO')::INTEGER AS tranquilo,
    COUNT(*) FILTER (WHERE resposta = 'DOMINADO')::INTEGER AS dominado
  INTO v_counts
  FROM public.flashcard_review_events
  WHERE user_id = p_user_id
    AND card_id = p_card_id
    AND is_official = TRUE
    AND skipped = FALSE;

  IF v_counts.total = 0 THEN
    DELETE FROM public.flashcard_progress
    WHERE user_id = p_user_id AND card_id = p_card_id;
    RETURN;
  END IF;

  INSERT INTO public.flashcard_progress (
    user_id, card_id, dominio_atual, estado_memoria, ultima_revisao_valida,
    total_revisoes_validas, total_erros, total_brancos, total_esforco,
    total_tranquilo, total_dominado, updated_at
  ) VALUES (
    p_user_id, p_card_id, v_last.resposta,
    public.fn_derivar_estado_memoria(v_last.resposta), v_last.answered_at,
    v_counts.total, v_counts.erros, v_counts.brancos, v_counts.esforco,
    v_counts.tranquilo, v_counts.dominado, now()
  )
  ON CONFLICT (user_id, card_id) DO UPDATE SET
    dominio_atual          = EXCLUDED.dominio_atual,
    estado_memoria         = EXCLUDED.estado_memoria,
    ultima_revisao_valida  = EXCLUDED.ultima_revisao_valida,
    total_revisoes_validas = EXCLUDED.total_revisoes_validas,
    total_erros            = EXCLUDED.total_erros,
    total_brancos          = EXCLUDED.total_brancos,
    total_esforco          = EXCLUDED.total_esforco,
    total_tranquilo        = EXCLUDED.total_tranquilo,
    total_dominado         = EXCLUDED.total_dominado,
    updated_at             = now();
END;
$$;

-- Auditoria read-only pós-migração (rode SELECT * FROM public.fn_audit_flashcards_v3_migration();)
CREATE OR REPLACE FUNCTION public.fn_audit_flashcards_v3_migration()
RETURNS TABLE(metric TEXT, legacy_value BIGINT, v3_value BIGINT, diff BIGINT)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT 'cards_com_user_id'::TEXT,
         (SELECT COUNT(*) FROM public.flashcards WHERE user_id IS NOT NULL),
         (SELECT COUNT(*) FROM public.flashcard_progress),
         (SELECT COUNT(*) FROM public.flashcard_progress)
           - (SELECT COUNT(*) FROM public.flashcards WHERE user_id IS NOT NULL)
  UNION ALL
  SELECT 'cards_sem_front_content_json'::TEXT,
         (SELECT COUNT(*) FROM public.flashcards WHERE front_content IS NULL),
         0::BIGINT,
         (SELECT COUNT(*) FROM public.flashcards WHERE front_content IS NULL)
  UNION ALL
  SELECT 'cards_sem_back_content_json'::TEXT,
         (SELECT COUNT(*) FROM public.flashcards WHERE back_content IS NULL),
         0::BIGINT,
         (SELECT COUNT(*) FROM public.flashcards WHERE back_content IS NULL);
END;
$$;

-- ==============================================================================
-- FASE CONTRACT (SOMENTE APÓS VALIDAR TODO O BACKEND E O APP EM PRODUÇÃO!)
-- Não execute agora. Guarde para a limpeza final:
--
-- ALTER TABLE public.flashcards
--   DROP COLUMN IF EXISTS dominio_atual,
--   DROP COLUMN IF EXISTS estado_memoria,
--   DROP COLUMN IF EXISTS estado_grave,
--   DROP COLUMN IF EXISTS grave_desde,
--   DROP COLUMN IF EXISTS grave_motivo,
--   DROP COLUMN IF EXISTS grave_recuperacoes,
--   DROP COLUMN IF EXISTS grave_resolvido_em,
--   DROP COLUMN IF EXISTS ultima_revisao_valida,
--   DROP COLUMN IF EXISTS total_revisoes_validas,
--   DROP COLUMN IF EXISTS total_erros,
--   DROP COLUMN IF EXISTS total_brancos,
--   DROP COLUMN IF EXISTS total_esforco,
--   DROP COLUMN IF EXISTS total_tranquilo,
--   DROP COLUMN IF EXISTS total_dominado;
-- ==============================================================================
