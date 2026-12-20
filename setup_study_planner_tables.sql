-- ============================================================================
-- MIGRAÇÃO DO PLANEJAMENTO DE ESTUDOS (FORA DE notion_cache_blocos)
-- Execute este script no SQL Editor do Supabase (100% idempotente).
-- Cria tabelas dedicadas com integridade referencial, índices e RLS por usuário,
-- e migra automaticamente todos os registros existentes em notion_cache_blocos
-- com prefixo "study_planner_u_".
-- ============================================================================

-- 1. DISCIPLINAS
CREATE TABLE IF NOT EXISTS public.study_disciplines (
  user_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  code text,
  color text NOT NULL DEFAULT 'sky',
  cover_style text NOT NULL DEFAULT 'classic',
  cover_image_url text,
  hide_cover_title boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  weak_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_study_disciplines_user
  ON public.study_disciplines (user_id);

-- 2. TÓPICOS (vinculados à disciplina)
CREATE TABLE IF NOT EXISTS public.study_topics (
  user_id text NOT NULL,
  id text NOT NULL,
  discipline_id text NOT NULL,
  name text NOT NULL,
  name_lower text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, discipline_id, name_lower),
  FOREIGN KEY (user_id, discipline_id)
    REFERENCES public.study_disciplines (user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_study_topics_user_disc
  ON public.study_topics (user_id, discipline_id);

-- 3. SUBTÓPICOS (vinculados ao tópico e à disciplina)
CREATE TABLE IF NOT EXISTS public.study_subtopics (
  user_id text NOT NULL,
  id text NOT NULL,
  discipline_id text NOT NULL,
  topic_id text NOT NULL,
  name text NOT NULL,
  name_lower text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id),
  UNIQUE (user_id, topic_id, name_lower),
  FOREIGN KEY (user_id, discipline_id)
    REFERENCES public.study_disciplines (user_id, id)
    ON DELETE CASCADE,
  FOREIGN KEY (user_id, topic_id)
    REFERENCES public.study_topics (user_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_study_subtopics_user_topic
  ON public.study_subtopics (user_id, topic_id);

-- 4. PLANOS DE ESTUDO (inclui trilha, ciclo e agenda)
CREATE TABLE IF NOT EXISTS public.study_plans (
  user_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  description text,
  cover_image_url text,
  organization_mode text NOT NULL DEFAULT 'cycle',
  is_active boolean NOT NULL DEFAULT false,
  discipline_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  cycle jsonb NOT NULL DEFAULT '{}'::jsonb,
  schedule jsonb NOT NULL DEFAULT '[]'::jsonb,
  trail jsonb NOT NULL DEFAULT '{"completedKeys":[],"completedDisciplineIds":[],"subtopicsByTopic":{}}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_study_plans_user
  ON public.study_plans (user_id);

-- 5. ATIVIDADES (programadas e realizadas)
CREATE TABLE IF NOT EXISTS public.study_activities (
  user_id text NOT NULL,
  id text NOT NULL,
  plan_id text,
  discipline_id text NOT NULL DEFAULT '',
  discipline_name text NOT NULL DEFAULT 'Geral',
  subject text NOT NULL DEFAULT 'Estudo livre',
  topics jsonb,
  block_type text NOT NULL DEFAULT 'estudo',
  duration_seconds integer NOT NULL DEFAULT 0,
  paused_seconds integer NOT NULL DEFAULT 0,
  mood text NOT NULL DEFAULT 'disciplinado',
  focus integer,
  objective text,
  planned_date text,
  actual_date text,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  weak_points jsonb,
  cycle_round integer,
  questions_done integer,
  questions_correct integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_study_activities_user_dates
  ON public.study_activities (user_id, actual_date, planned_date);
CREATE INDEX IF NOT EXISTS idx_study_activities_user_disc
  ON public.study_activities (user_id, discipline_id);

-- 6. REGISTROS UNITÁRIOS DO CONTADOR DE QUESTÕES
CREATE TABLE IF NOT EXISTS public.study_question_logs (
  user_id text NOT NULL,
  id text NOT NULL,
  discipline_id text NOT NULL DEFAULT '',
  discipline_name text NOT NULL DEFAULT 'Geral',
  topic text,
  is_correct boolean NOT NULL DEFAULT false,
  timer_session_id text,
  activity_id text,
  session_id text,
  date_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_study_qlogs_user_date
  ON public.study_question_logs (user_id, date_key);

-- 7. SESSÕES CONSOLIDADAS DO CONTADOR DE QUESTÕES
CREATE TABLE IF NOT EXISTS public.study_question_sessions (
  user_id text NOT NULL,
  id text NOT NULL,
  title text NOT NULL DEFAULT 'Sessão de questões',
  date_key text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz NOT NULL DEFAULT now(),
  duration_seconds integer NOT NULL DEFAULT 0,
  total_questions integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  wrong_count integer NOT NULL DEFAULT 0,
  discipline_breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text,
  activity_ids jsonb,
  timer_session_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_study_qsessions_user_date
  ON public.study_question_sessions (user_id, date_key);

-- 8. METADADOS DO PLANEJAMENTO (plano ativo + entradas/ciclo legados)
CREATE TABLE IF NOT EXISTS public.study_planner_meta (
  user_id text PRIMARY KEY,
  active_plan_id text,
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  cycle_config jsonb NOT NULL DEFAULT '{"items":[],"currentCycleIndex":0,"weeklySlots":[],"updatedAt":""}'::jsonb,
  active_timer jsonb,
  active_timer_updated_at timestamptz,
  pending_completion jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Garante colunas adicionadas posteriormente em instalações já existentes
ALTER TABLE public.study_planner_meta
  ADD COLUMN IF NOT EXISTS active_timer jsonb,
  ADD COLUMN IF NOT EXISTS active_timer_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS pending_completion jsonb;

ALTER TABLE public.study_disciplines
  ADD COLUMN IF NOT EXISTS weak_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS hide_cover_title boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;

-- ============================================================================
-- SEGURANÇA: ROW LEVEL SECURITY (isolamento estrito por usuário autenticado)
-- ============================================================================

ALTER TABLE public.study_disciplines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_disciplines_own" ON public.study_disciplines;
CREATE POLICY "study_disciplines_own" ON public.study_disciplines
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

ALTER TABLE public.study_topics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_topics_own" ON public.study_topics;
CREATE POLICY "study_topics_own" ON public.study_topics
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

ALTER TABLE public.study_subtopics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_subtopics_own" ON public.study_subtopics;
CREATE POLICY "study_subtopics_own" ON public.study_subtopics
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

ALTER TABLE public.study_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_plans_own" ON public.study_plans;
CREATE POLICY "study_plans_own" ON public.study_plans
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

ALTER TABLE public.study_activities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_activities_own" ON public.study_activities;
CREATE POLICY "study_activities_own" ON public.study_activities
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

ALTER TABLE public.study_question_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_question_logs_own" ON public.study_question_logs;
CREATE POLICY "study_question_logs_own" ON public.study_question_logs
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

ALTER TABLE public.study_question_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_question_sessions_own" ON public.study_question_sessions;
CREATE POLICY "study_question_sessions_own" ON public.study_question_sessions
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

ALTER TABLE public.study_planner_meta ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "study_planner_meta_own" ON public.study_planner_meta;
CREATE POLICY "study_planner_meta_own" ON public.study_planner_meta
  FOR ALL TO authenticated
  USING (auth.uid()::text = user_id)
  WITH CHECK (auth.uid()::text = user_id);

-- ============================================================================
-- MIGRAÇÃO AUTOMÁTICA DOS DADOS EXISTENTES EM notion_cache_blocos
-- (Idempotente e não destrutiva: pode ser executado várias vezes sem duplicar)
-- ============================================================================
CREATE OR REPLACE FUNCTION pg_temp.safe_timestamptz(p_text text, p_fallback timestamptz DEFAULT now())
RETURNS timestamptz
LANGUAGE plpgsql
AS $$
BEGIN
  IF p_text IS NULL OR btrim(p_text) = '' THEN
    RETURN p_fallback;
  END IF;
  RETURN p_text::timestamptz;
EXCEPTION WHEN others THEN
  RETURN p_fallback;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.safe_unwrap_json_object(p_raw text, p_max_depth integer DEFAULT 4)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_val jsonb;
  v_depth integer := 0;
BEGIN
  IF p_raw IS NULL OR btrim(p_raw) = '' THEN
    RETURN NULL;
  END IF;
  BEGIN
    v_val := p_raw::jsonb;
  EXCEPTION WHEN others THEN
    RETURN NULL;
  END;
  WHILE jsonb_typeof(v_val) = 'string' AND v_depth < p_max_depth LOOP
    BEGIN
      v_val := (v_val #>> '{}')::jsonb;
    EXCEPTION WHEN others THEN
      RETURN NULL;
    END;
    v_depth := v_depth + 1;
  END LOOP;
  IF jsonb_typeof(v_val) <> 'object' THEN
    RETURN NULL;
  END IF;
  RETURN v_val;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.safe_unwrap_jsonb_object(p_val jsonb, p_max_depth integer DEFAULT 4)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_cur jsonb := p_val;
  v_depth integer := 0;
BEGIN
  IF v_cur IS NULL THEN
    RETURN NULL;
  END IF;
  WHILE jsonb_typeof(v_cur) = 'string' AND v_depth < p_max_depth LOOP
    BEGIN
      v_cur := (v_cur #>> '{}')::jsonb;
    EXCEPTION WHEN others THEN
      RETURN NULL;
    END;
    v_depth := v_depth + 1;
  END LOOP;
  IF jsonb_typeof(v_cur) <> 'object' THEN
    RETURN NULL;
  END IF;
  RETURN v_cur;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.extract_item_name(p_item jsonb)
RETURNS text
LANGUAGE plpgsql
AS $$
BEGIN
  IF p_item IS NULL THEN
    RETURN '';
  END IF;
  IF jsonb_typeof(p_item) = 'string' THEN
    RETURN btrim(COALESCE(p_item #>> '{}', ''));
  END IF;
  IF jsonb_typeof(p_item) = 'object' THEN
    RETURN btrim(COALESCE(p_item ->> 'name', ''));
  END IF;
  RETURN '';
END;
$$;

DO $$
DECLARE
  r RECORD;
  v_user_id text;
  v_json jsonb;
  v_active_plan_id text;
  v_disc jsonb;
  v_disc_id text;
  v_topic_item jsonb;
  v_topic_text text;
  v_topic_lower text;
  v_topic_id text;
  v_topic_idx integer;
  v_parent_key text;
  v_sub_json jsonb;
  v_sub_item jsonb;
  v_sub_text text;
  v_sub_lower text;
  v_sub_id text;
  v_sub_idx integer;
  v_plan jsonb;
  v_act jsonb;
  v_qlog jsonb;
  v_qsess jsonb;
BEGIN
  IF to_regclass('public.notion_cache_blocos') IS NULL THEN
    RAISE NOTICE 'Tabela public.notion_cache_blocos não encontrada; migração ignorada.';
    RETURN;
  END IF;

  FOR r IN
    SELECT block_id, data_json, updated_at
    FROM public.notion_cache_blocos
    WHERE block_id LIKE 'study_planner_u_%'
    ORDER BY block_id
  LOOP
    v_user_id := substring(r.block_id FROM length('study_planner_u_') + 1);
    IF v_user_id IS NULL OR btrim(v_user_id) = '' THEN
      CONTINUE;
    END IF;

    IF pg_typeof(r.data_json)::text IN ('jsonb', 'json') THEN
      v_json := pg_temp.safe_unwrap_jsonb_object(r.data_json::jsonb);
    ELSE
      v_json := pg_temp.safe_unwrap_json_object(r.data_json::text);
    END IF;

    IF v_json IS NULL THEN
      RAISE NOTICE 'Ignorando block_id %: conteúdo não é um objeto JSON válido.', r.block_id;
      CONTINUE;
    END IF;

    v_active_plan_id := NULLIF(btrim(COALESCE(v_json ->> 'activePlanId', '')), '');

    -- Metadados (preenche apenas campos vazios sem sobrescrever dados atuais ou cronômetro)
    INSERT INTO public.study_planner_meta (user_id, active_plan_id, entries, cycle_config, updated_at)
    VALUES (
      v_user_id,
      v_active_plan_id,
      CASE WHEN jsonb_typeof(v_json -> 'entries') = 'array' THEN v_json -> 'entries' ELSE '[]'::jsonb END,
      CASE WHEN jsonb_typeof(v_json -> 'cycleConfig') = 'object' THEN v_json -> 'cycleConfig' ELSE '{"items":[],"currentCycleIndex":0,"weeklySlots":[],"updatedAt":""}'::jsonb END,
      COALESCE(r.updated_at, now())
    )
    ON CONFLICT (user_id) DO UPDATE SET
      active_plan_id = COALESCE(NULLIF(btrim(COALESCE(public.study_planner_meta.active_plan_id, '')), ''), EXCLUDED.active_plan_id),
      entries = CASE
        WHEN jsonb_typeof(public.study_planner_meta.entries) = 'array'
             AND jsonb_array_length(public.study_planner_meta.entries) > 0
          THEN public.study_planner_meta.entries
        ELSE EXCLUDED.entries
      END,
      cycle_config = CASE
        WHEN (jsonb_typeof(public.study_planner_meta.cycle_config -> 'items') = 'array'
              AND jsonb_array_length(public.study_planner_meta.cycle_config -> 'items') > 0)
             OR (jsonb_typeof(public.study_planner_meta.cycle_config -> 'weeklySlots') = 'array'
                 AND jsonb_array_length(public.study_planner_meta.cycle_config -> 'weeklySlots') > 0)
          THEN public.study_planner_meta.cycle_config
        ELSE EXCLUDED.cycle_config
      END,
      updated_at = GREATEST(public.study_planner_meta.updated_at, EXCLUDED.updated_at);

    -- Disciplinas, Tópicos e Subtópicos
    IF jsonb_typeof(v_json -> 'disciplines') = 'array' THEN
      FOR v_disc IN SELECT value FROM jsonb_array_elements(v_json -> 'disciplines')
      LOOP
        IF jsonb_typeof(v_disc) <> 'object' THEN
          CONTINUE;
        END IF;
        v_disc_id := NULLIF(btrim(COALESCE(v_disc ->> 'id', '')), '');
        IF v_disc_id IS NULL THEN
          CONTINUE;
        END IF;

        INSERT INTO public.study_disciplines (
          user_id, id, name, code, color, cover_style, cover_image_url,
          hide_cover_title, archived, weak_points, created_at, updated_at
        )
        VALUES (
          v_user_id,
          v_disc_id,
          COALESCE(NULLIF(btrim(v_disc ->> 'name'), ''), 'Disciplina sem nome'),
          NULLIF(btrim(COALESCE(v_disc ->> 'code', '')), ''),
          COALESCE(NULLIF(btrim(v_disc ->> 'color'), ''), 'sky'),
          COALESCE(NULLIF(btrim(v_disc ->> 'coverStyle'), ''), 'classic'),
          NULLIF(btrim(COALESCE(v_disc ->> 'coverImageUrl', '')), ''),
          CASE WHEN lower(COALESCE(v_disc ->> 'hideCoverTitle', '')) IN ('true', 't', '1') THEN true ELSE false END,
          CASE WHEN lower(COALESCE(v_disc ->> 'archived', '')) IN ('true', 't', '1') THEN true ELSE false END,
          CASE WHEN jsonb_typeof(v_disc -> 'weakPoints') = 'array' THEN v_disc -> 'weakPoints' ELSE '[]'::jsonb END,
          pg_temp.safe_timestamptz(v_disc ->> 'createdAt', now()),
          pg_temp.safe_timestamptz(v_disc ->> 'updatedAt', now())
        )
        ON CONFLICT (user_id, id) DO UPDATE SET
          weak_points = EXCLUDED.weak_points
        WHERE (
          jsonb_typeof(public.study_disciplines.weak_points) <> 'array'
          OR jsonb_array_length(public.study_disciplines.weak_points) = 0
        )
          AND jsonb_typeof(EXCLUDED.weak_points) = 'array'
          AND jsonb_array_length(EXCLUDED.weak_points) > 0;

        -- Tópicos (disciplina.subjects; aceita string ou { name })
        v_topic_idx := 0;
        IF jsonb_typeof(v_disc -> 'subjects') = 'array' THEN
          FOR v_topic_item IN SELECT value FROM jsonb_array_elements(v_disc -> 'subjects')
          LOOP
            v_topic_text := pg_temp.extract_item_name(v_topic_item);
            v_topic_lower := lower(v_topic_text);
            IF v_topic_text = '' THEN
              CONTINUE;
            END IF;
            v_topic_id := 'top_' || substr(encode(sha256(convert_to(v_user_id || '::' || v_disc_id || '::' || v_topic_lower, 'UTF8')), 'hex'), 1, 20);

            INSERT INTO public.study_topics (
              user_id, id, discipline_id, name, name_lower, sort_order
            )
            VALUES (
              v_user_id, v_topic_id, v_disc_id, v_topic_text, v_topic_lower, v_topic_idx
            )
            ON CONFLICT (user_id, discipline_id, name_lower) DO NOTHING;

            v_topic_idx := v_topic_idx + 1;
          END LOOP;
        END IF;

        -- Subtópicos (disciplina.subtopicsByTopic; aceita string ou { name })
        IF jsonb_typeof(v_disc -> 'subtopicsByTopic') = 'object' THEN
          FOR v_parent_key, v_sub_json IN SELECT key, value FROM jsonb_each(v_disc -> 'subtopicsByTopic')
          LOOP
            v_topic_lower := lower(btrim(COALESCE(v_parent_key, '')));
            IF v_topic_lower = '' OR jsonb_typeof(v_sub_json) <> 'array' THEN
              CONTINUE;
            END IF;

            -- Garante que o tópico pai existe mesmo se não estava listado em subjects
            SELECT id INTO v_topic_id
            FROM public.study_topics
            WHERE user_id = v_user_id AND discipline_id = v_disc_id AND name_lower = v_topic_lower
            LIMIT 1;

            IF v_topic_id IS NULL THEN
              v_topic_id := 'top_' || substr(encode(sha256(convert_to(v_user_id || '::' || v_disc_id || '::' || v_topic_lower, 'UTF8')), 'hex'), 1, 20);
              INSERT INTO public.study_topics (
                user_id, id, discipline_id, name, name_lower, sort_order
              )
              VALUES (
                v_user_id, v_topic_id, v_disc_id, btrim(v_parent_key), v_topic_lower, v_topic_idx
              )
              ON CONFLICT (user_id, discipline_id, name_lower) DO NOTHING;
              SELECT id INTO v_topic_id
              FROM public.study_topics
              WHERE user_id = v_user_id AND discipline_id = v_disc_id AND name_lower = v_topic_lower
              LIMIT 1;
              v_topic_idx := v_topic_idx + 1;
            END IF;

            v_sub_idx := 0;
            FOR v_sub_item IN SELECT value FROM jsonb_array_elements(v_sub_json)
            LOOP
              v_sub_text := pg_temp.extract_item_name(v_sub_item);
              v_sub_lower := lower(v_sub_text);
              IF v_sub_text = '' OR v_topic_id IS NULL THEN
                CONTINUE;
              END IF;
              v_sub_id := 'sub_' || substr(encode(sha256(convert_to(v_user_id || '::' || v_topic_id || '::' || v_sub_lower, 'UTF8')), 'hex'), 1, 20);
              INSERT INTO public.study_subtopics (
                user_id, id, discipline_id, topic_id, name, name_lower, sort_order
              )
              VALUES (
                v_user_id, v_sub_id, v_disc_id, v_topic_id, v_sub_text, v_sub_lower, v_sub_idx
              )
              ON CONFLICT (user_id, topic_id, name_lower) DO NOTHING;
              v_sub_idx := v_sub_idx + 1;
            END LOOP;
          END LOOP;
        END IF;
      END LOOP;
    END IF;

    -- Planos de estudo
    IF jsonb_typeof(v_json -> 'plans') = 'array' THEN
      FOR v_plan IN SELECT value FROM jsonb_array_elements(v_json -> 'plans')
      LOOP
        IF jsonb_typeof(v_plan) <> 'object' OR NULLIF(btrim(COALESCE(v_plan ->> 'id', '')), '') IS NULL THEN
          CONTINUE;
        END IF;
        INSERT INTO public.study_plans (
          user_id, id, name, description, cover_image_url, organization_mode,
          is_active, discipline_ids, cycle, schedule, trail, created_at, updated_at
        )
        VALUES (
          v_user_id,
          v_plan ->> 'id',
          COALESCE(NULLIF(btrim(v_plan ->> 'name'), ''), 'Plano de Estudos'),
          NULLIF(btrim(COALESCE(v_plan ->> 'description', '')), ''),
          NULLIF(btrim(COALESCE(v_plan ->> 'coverImageUrl', '')), ''),
          COALESCE(NULLIF(btrim(v_plan ->> 'organizationMode'), ''), 'cycle'),
          (v_plan ->> 'id') = v_active_plan_id,
          CASE WHEN jsonb_typeof(v_plan -> 'disciplineIds') = 'array' THEN v_plan -> 'disciplineIds' ELSE '[]'::jsonb END,
          CASE WHEN jsonb_typeof(v_plan -> 'cycle') = 'object' THEN v_plan -> 'cycle' ELSE '{}'::jsonb END,
          CASE WHEN jsonb_typeof(v_plan -> 'schedule') = 'array' THEN v_plan -> 'schedule' ELSE '[]'::jsonb END,
          CASE WHEN jsonb_typeof(v_plan -> 'trail') = 'object' THEN v_plan -> 'trail' ELSE '{"completedKeys":[],"completedDisciplineIds":[],"subtopicsByTopic":{}}'::jsonb END,
          pg_temp.safe_timestamptz(v_plan ->> 'createdAt', now()),
          pg_temp.safe_timestamptz(v_plan ->> 'updatedAt', now())
        )
        ON CONFLICT (user_id, id) DO NOTHING;
      END LOOP;
    END IF;

    -- Atividades
    IF jsonb_typeof(v_json -> 'activities') = 'array' THEN
      FOR v_act IN SELECT value FROM jsonb_array_elements(v_json -> 'activities')
      LOOP
        IF jsonb_typeof(v_act) <> 'object' OR NULLIF(btrim(COALESCE(v_act ->> 'id', '')), '') IS NULL THEN
          CONTINUE;
        END IF;
        INSERT INTO public.study_activities (
          user_id, id, plan_id, discipline_id, discipline_name, subject, topics,
          block_type, duration_seconds, paused_seconds, mood, focus, objective,
          planned_date, actual_date, started_at, ended_at, notes, weak_points,
          cycle_round, questions_done, questions_correct, created_at
        )
        VALUES (
          v_user_id,
          v_act ->> 'id',
          NULLIF(btrim(COALESCE(v_act ->> 'planId', '')), ''),
          COALESCE(v_act ->> 'disciplineId', ''),
          COALESCE(NULLIF(btrim(v_act ->> 'disciplineName'), ''), 'Geral'),
          COALESCE(NULLIF(btrim(v_act ->> 'subject'), ''), 'Estudo livre'),
          CASE WHEN jsonb_typeof(v_act -> 'topics') = 'array' THEN v_act -> 'topics' ELSE NULL END,
          COALESCE(NULLIF(btrim(v_act ->> 'blockType'), ''), 'estudo'),
          GREATEST(0, CASE WHEN (v_act ->> 'durationSeconds') ~ '^-?\d+(\.\d+)?$' THEN round((v_act ->> 'durationSeconds')::numeric)::integer ELSE 0 END),
          GREATEST(0, CASE WHEN (v_act ->> 'pausedSeconds') ~ '^-?\d+(\.\d+)?$' THEN round((v_act ->> 'pausedSeconds')::numeric)::integer ELSE 0 END),
          COALESCE(NULLIF(btrim(v_act ->> 'mood'), ''), 'disciplinado'),
          CASE WHEN (v_act ->> 'focus') ~ '^\d+(\.\d+)?$' THEN round((v_act ->> 'focus')::numeric)::integer ELSE NULL END,
          NULLIF(btrim(COALESCE(v_act ->> 'objective', '')), ''),
          NULLIF(btrim(COALESCE(v_act ->> 'plannedDate', '')), ''),
          NULLIF(btrim(COALESCE(v_act ->> 'actualDate', '')), ''),
          pg_temp.safe_timestamptz(v_act ->> 'startedAt', now()),
          pg_temp.safe_timestamptz(v_act ->> 'endedAt', now()),
          NULLIF(btrim(COALESCE(v_act ->> 'notes', '')), ''),
          CASE WHEN jsonb_typeof(v_act -> 'weakPoints') = 'array' THEN v_act -> 'weakPoints' ELSE NULL END,
          CASE WHEN (v_act ->> 'cycleRound') ~ '^\d+(\.\d+)?$' THEN round((v_act ->> 'cycleRound')::numeric)::integer ELSE NULL END,
          CASE WHEN (v_act ->> 'questionsDone') ~ '^\d+(\.\d+)?$' THEN round((v_act ->> 'questionsDone')::numeric)::integer ELSE NULL END,
          CASE WHEN (v_act ->> 'questionsCorrect') ~ '^\d+(\.\d+)?$' THEN round((v_act ->> 'questionsCorrect')::numeric)::integer ELSE NULL END,
          pg_temp.safe_timestamptz(v_act ->> 'createdAt', now())
        )
        ON CONFLICT (user_id, id) DO NOTHING;
      END LOOP;
    END IF;

    -- Logs unitários de questões
    IF jsonb_typeof(v_json -> 'questionLogs') = 'array' THEN
      FOR v_qlog IN SELECT value FROM jsonb_array_elements(v_json -> 'questionLogs')
      LOOP
        IF jsonb_typeof(v_qlog) <> 'object' OR NULLIF(btrim(COALESCE(v_qlog ->> 'id', '')), '') IS NULL THEN
          CONTINUE;
        END IF;
        INSERT INTO public.study_question_logs (
          user_id, id, discipline_id, discipline_name, topic, is_correct,
          timer_session_id, activity_id, session_id, date_key, created_at
        )
        VALUES (
          v_user_id,
          v_qlog ->> 'id',
          COALESCE(v_qlog ->> 'disciplineId', ''),
          COALESCE(NULLIF(btrim(v_qlog ->> 'disciplineName'), ''), 'Geral'),
          NULLIF(btrim(COALESCE(v_qlog ->> 'topic', '')), ''),
          CASE WHEN lower(COALESCE(v_qlog ->> 'isCorrect', '')) IN ('true', 't', '1') THEN true ELSE false END,
          NULLIF(btrim(COALESCE(v_qlog ->> 'timerSessionId', '')), ''),
          NULLIF(btrim(COALESCE(v_qlog ->> 'activityId', '')), ''),
          NULLIF(btrim(COALESCE(v_qlog ->> 'sessionId', '')), ''),
          COALESCE(NULLIF(btrim(v_qlog ->> 'dateKey'), ''), to_char(now(), 'YYYY-MM-DD')),
          pg_temp.safe_timestamptz(v_qlog ->> 'createdAt', now())
        )
        ON CONFLICT (user_id, id) DO NOTHING;
      END LOOP;
    END IF;

    -- Sessões consolidadas de questões
    IF jsonb_typeof(v_json -> 'questionSessions') = 'array' THEN
      FOR v_qsess IN SELECT value FROM jsonb_array_elements(v_json -> 'questionSessions')
      LOOP
        IF jsonb_typeof(v_qsess) <> 'object' OR NULLIF(btrim(COALESCE(v_qsess ->> 'id', '')), '') IS NULL THEN
          CONTINUE;
        END IF;
        INSERT INTO public.study_question_sessions (
          user_id, id, title, date_key, started_at, ended_at, duration_seconds,
          total_questions, correct_count, wrong_count, discipline_breakdown,
          notes, activity_ids, timer_session_id, created_at
        )
        VALUES (
          v_user_id,
          v_qsess ->> 'id',
          COALESCE(NULLIF(btrim(v_qsess ->> 'title'), ''), 'Sessão de questões'),
          COALESCE(NULLIF(btrim(v_qsess ->> 'dateKey'), ''), to_char(now(), 'YYYY-MM-DD')),
          pg_temp.safe_timestamptz(v_qsess ->> 'startedAt', now()),
          pg_temp.safe_timestamptz(v_qsess ->> 'endedAt', now()),
          GREATEST(0, CASE WHEN (v_qsess ->> 'durationSeconds') ~ '^-?\d+(\.\d+)?$' THEN round((v_qsess ->> 'durationSeconds')::numeric)::integer ELSE 0 END),
          GREATEST(0, CASE WHEN (v_qsess ->> 'totalQuestions') ~ '^-?\d+(\.\d+)?$' THEN round((v_qsess ->> 'totalQuestions')::numeric)::integer ELSE 0 END),
          GREATEST(0, CASE WHEN (v_qsess ->> 'correctCount') ~ '^-?\d+(\.\d+)?$' THEN round((v_qsess ->> 'correctCount')::numeric)::integer ELSE 0 END),
          GREATEST(0, CASE WHEN (v_qsess ->> 'wrongCount') ~ '^-?\d+(\.\d+)?$' THEN round((v_qsess ->> 'wrongCount')::numeric)::integer ELSE 0 END),
          CASE WHEN jsonb_typeof(v_qsess -> 'disciplineBreakdown') = 'array' THEN v_qsess -> 'disciplineBreakdown' ELSE '[]'::jsonb END,
          NULLIF(btrim(COALESCE(v_qsess ->> 'notes', '')), ''),
          CASE WHEN jsonb_typeof(v_qsess -> 'activityIds') = 'array' THEN v_qsess -> 'activityIds' ELSE NULL END,
          NULLIF(btrim(COALESCE(v_qsess ->> 'timerSessionId', '')), ''),
          pg_temp.safe_timestamptz(v_qsess ->> 'createdAt', now())
        )
        ON CONFLICT (user_id, id) DO NOTHING;
      END LOOP;
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

-- Após conferir que todos os seus dados estão corretos nas novas tabelas,
-- descomente e execute a linha abaixo para limpar os registros antigos do cache do Notion:
-- DELETE FROM public.notion_cache_blocos WHERE block_id LIKE 'study_planner_u_%';
