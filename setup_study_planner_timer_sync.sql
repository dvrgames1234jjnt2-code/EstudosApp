-- Migração idempotente para sincronizar o cronômetro entre dispositivos na conta do usuário
-- Utiliza exclusivamente public.study_planner_meta (sem notion_cache_blocos).

ALTER TABLE public.study_planner_meta
  ADD COLUMN IF NOT EXISTS active_timer jsonb,
  ADD COLUMN IF NOT EXISTS active_timer_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS pending_completion jsonb;

-- Atualiza o cache de schema do PostgREST no Supabase
NOTIFY pgrst, 'reload schema';
