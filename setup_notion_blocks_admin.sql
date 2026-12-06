-- ======================================================
-- SCRIPT COMPLETO DE TABELAS: ADMIN, NOTION E DÚVIDAS
-- Execute este script no SQL Editor do seu projeto no Supabase
-- ======================================================

-- 1. Tabela de Administradores (define quem é ADM no Banco e no Notion Question)
CREATE TABLE IF NOT EXISTS public.notion_blocks_admins (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.notion_blocks_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir leitura de notion_blocks_admins" ON public.notion_blocks_admins;
CREATE POLICY "Permitir leitura de notion_blocks_admins"
    ON public.notion_blocks_admins FOR SELECT USING (true);

DROP POLICY IF EXISTS "Permitir gerenciamento de notion_blocks_admins" ON public.notion_blocks_admins;
CREATE POLICY "Permitir gerenciamento de notion_blocks_admins"
    ON public.notion_blocks_admins FOR ALL USING (true) WITH CHECK (true);

-- Cadastra os e-mails principais como administradores:
INSERT INTO public.notion_blocks_admins (email)
VALUES
    ('jonathhaslima@gmail.com'),
    ('jonilds18@gmail.com')
ON CONFLICT (email) DO NOTHING;


-- 2. Tabela de Blocos / Cadernos do Notion Question cadastrados pelo ADM
CREATE TABLE IF NOT EXISTS public.notion_blocks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    block_id TEXT NOT NULL,
    nome TEXT NOT NULL,
    descricao TEXT,
    materia TEXT,
    ordem INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.notion_blocks
    ADD COLUMN IF NOT EXISTS ordem INTEGER;

ALTER TABLE public.notion_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir leitura de notion_blocks" ON public.notion_blocks;
CREATE POLICY "Permitir leitura de notion_blocks"
    ON public.notion_blocks FOR SELECT USING (true);

DROP POLICY IF EXISTS "Permitir insercao e remocao de notion_blocks" ON public.notion_blocks;
CREATE POLICY "Permitir insercao e remocao de notion_blocks"
    ON public.notion_blocks FOR ALL USING (true) WITH CHECK (true);


-- 3. Tabela de Dúvidas do Notion Question
CREATE TABLE IF NOT EXISTS public.notion_duvidas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    questao_id TEXT NOT NULL,
    user_id UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.notion_duvidas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir acesso completo em notion_duvidas" ON public.notion_duvidas;
CREATE POLICY "Permitir acesso completo em notion_duvidas"
    ON public.notion_duvidas FOR ALL USING (true) WITH CHECK (true);


-- 4. Tabela de Respostas do Notion Question
CREATE TABLE IF NOT EXISTS public.notion_respostas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL,
    questao_id TEXT NOT NULL,
    resposta_usuario TEXT,
    correto TEXT NOT NULL DEFAULT 'Sim',
    data TEXT,
    horario TEXT,
    status TEXT,
    classificacao TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.notion_respostas
    ADD COLUMN IF NOT EXISTS resposta_usuario TEXT,
    ADD COLUMN IF NOT EXISTS correto TEXT,
    ADD COLUMN IF NOT EXISTS data TEXT,
    ADD COLUMN IF NOT EXISTS horario TEXT,
    ADD COLUMN IF NOT EXISTS status TEXT,
    ADD COLUMN IF NOT EXISTS classificacao TEXT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

CREATE INDEX IF NOT EXISTS notion_respostas_user_questao_idx
    ON public.notion_respostas (user_id, questao_id, created_at DESC);

ALTER TABLE public.notion_respostas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir acesso completo em notion_respostas" ON public.notion_respostas;
CREATE POLICY "Permitir acesso completo em notion_respostas"
    ON public.notion_respostas FOR ALL USING (true) WITH CHECK (true);


-- 5. Tabela de Dúvidas do Banco de Questões e Cadernos
CREATE TABLE IF NOT EXISTS public.duvidas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL,
    questao_id TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (user_id, questao_id)
);

ALTER TABLE public.duvidas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir acesso completo em duvidas" ON public.duvidas;
CREATE POLICY "Permitir acesso completo em duvidas"
    ON public.duvidas FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);


-- 6. Tabela de Histórico de Respostas do Banco de Questões e Cadernos
CREATE TABLE IF NOT EXISTS public.historico_respostas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    questao_id TEXT NOT NULL,
    resposta_usuario TEXT NOT NULL,
    correto TEXT NOT NULL,
    data TEXT NOT NULL,
    horario TEXT NOT NULL,
    status TEXT NOT NULL,
    classificacao TEXT,
    "User" UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.historico_respostas
    ADD COLUMN IF NOT EXISTS classificacao TEXT;

CREATE INDEX IF NOT EXISTS historico_respostas_user_questao_idx
    ON public.historico_respostas ("User", questao_id, created_at DESC);

ALTER TABLE public.historico_respostas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir acesso completo em historico_respostas" ON public.historico_respostas;
CREATE POLICY "Permitir acesso completo em historico_respostas"
    ON public.historico_respostas FOR ALL USING (auth.uid() = "User") WITH CHECK (auth.uid() = "User");


-- 7. Tabela de Sessões de Estudo / Cronômetro
CREATE TABLE IF NOT EXISTS public.notion_estudo_sessoes (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL,
    materia TEXT NOT NULL,
    topico TEXT,
    modo TEXT NOT NULL DEFAULT 'livre',
    duracao_minutos INTEGER NOT NULL DEFAULT 0,
    tempo_pausa_minutos INTEGER NOT NULL DEFAULT 0,
    eficiencia_pct INTEGER NOT NULL DEFAULT 100,
    data DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.notion_estudo_sessoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir acesso completo em notion_estudo_sessoes" ON public.notion_estudo_sessoes;
CREATE POLICY "Permitir acesso completo em notion_estudo_sessoes"
    ON public.notion_estudo_sessoes FOR ALL USING (true) WITH CHECK (true);
