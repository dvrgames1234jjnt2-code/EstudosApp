-- ==============================================================================
-- MARCAÇÃO DE DESENVOLVEDOR: QUESTÃO EM AJUSTE (APENAS ADITIVO / SEGURO)
-- Execute este script no SQL Editor do Supabase para habilitar a coluna "Ajuste".
-- ==============================================================================

-- 1. Adiciona colunas de marcação de ajuste na tabela public.questoes
ALTER TABLE public.questoes
    ADD COLUMN IF NOT EXISTS "Ajuste" boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "Ajuste_em" timestamp with time zone;

-- 2. Atualiza a view v_questoes_com_path para expor as novas colunas
DROP VIEW IF EXISTS public.v_questoes_com_path;

CREATE OR REPLACE VIEW public.v_questoes_com_path AS
WITH RECURSIVE hierarquia_path AS (
    SELECT
        id,
        nome,
        parent_id,
        0 AS nivel,
        nome AS path_completo
    FROM public.organizacao_nos
    WHERE parent_id IS NULL

    UNION ALL

    SELECT
        n.id,
        n.nome,
        n.parent_id,
        hp.nivel + 1,
        hp.path_completo || ' > ' || n.nome
    FROM public.organizacao_nos n
    JOIN hierarquia_path hp ON n.parent_id = hp.id
)
SELECT
    q.*,
    on2.nome AS organizacao_nome,
    hp.path_completo AS organizacao_path,
    hp.nivel AS organizacao_nivel
FROM public.questoes q
LEFT JOIN public.organizacao_nos on2 ON q.organizacao_id = on2.id
LEFT JOIN hierarquia_path hp ON on2.id = hp.id;

-- 3. Índice parcial para filtrar rapidamente questões marcadas como Ajuste
CREATE INDEX IF NOT EXISTS idx_questoes_ajuste
    ON public.questoes ("Ajuste")
    WHERE "Ajuste" = true;
