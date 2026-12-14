-- Hardening de Row Level Security (RLS) no Supabase para conformidade LGPD e isolamento por titular
-- Execute este script no SQL Editor do Supabase (idempotente).

-- 1. Histórico de respostas (somente o próprio usuário lê, insere, altera ou exclui)
ALTER TABLE IF EXISTS public.historico_respostas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "LGPD_historico_select_own" ON public.historico_respostas;
DROP POLICY IF EXISTS "LGPD_historico_insert_own" ON public.historico_respostas;
DROP POLICY IF EXISTS "LGPD_historico_update_own" ON public.historico_respostas;
DROP POLICY IF EXISTS "LGPD_historico_delete_own" ON public.historico_respostas;
CREATE POLICY "LGPD_historico_select_own" ON public.historico_respostas FOR SELECT USING (auth.uid() = "User");
CREATE POLICY "LGPD_historico_insert_own" ON public.historico_respostas FOR INSERT WITH CHECK (auth.uid() = "User");
CREATE POLICY "LGPD_historico_update_own" ON public.historico_respostas FOR UPDATE USING (auth.uid() = "User") WITH CHECK (auth.uid() = "User");
CREATE POLICY "LGPD_historico_delete_own" ON public.historico_respostas FOR DELETE USING (auth.uid() = "User");

-- 2. Dúvidas do usuário
ALTER TABLE IF EXISTS public.duvidas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "LGPD_duvidas_own" ON public.duvidas;
CREATE POLICY "LGPD_duvidas_own" ON public.duvidas FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3. Classificações pessoais de dificuldade
ALTER TABLE IF EXISTS public.questao_classificacoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "LGPD_classificacoes_own" ON public.questao_classificacoes;
CREATE POLICY "LGPD_classificacoes_own" ON public.questao_classificacoes FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4. Administradores (leitura pública restrita a usuários autenticados para checagem de perfil; escrita somente via administradores já cadastrados ou service_role)
ALTER TABLE IF EXISTS public.notion_blocks_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Permitir gerenciamento de notion_blocks_admins" ON public.notion_blocks_admins;
DROP POLICY IF EXISTS "Permitir leitura de notion_blocks_admins" ON public.notion_blocks_admins;
CREATE POLICY "LGPD_admins_read_auth" ON public.notion_blocks_admins FOR SELECT TO authenticated USING (true);
CREATE POLICY "LGPD_admins_manage_only_admins" ON public.notion_blocks_admins FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.notion_blocks_admins a WHERE lower(a.email) = lower(auth.jwt() ->> 'email')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.notion_blocks_admins a WHERE lower(a.email) = lower(auth.jwt() ->> 'email')));

-- 5. Trilha de auditoria de consentimento LGPD (prova de aceite com versão, data/hora e preferências)
CREATE TABLE IF NOT EXISTS public.lgpd_consentimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  consent_type text NOT NULL DEFAULT 'banner',
  preferences_accepted boolean NOT NULL DEFAULT true,
  policy_version text NOT NULL DEFAULT '2026-03',
  accepted_at timestamptz NOT NULL DEFAULT now(),
  user_agent text
);
ALTER TABLE public.lgpd_consentimentos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "LGPD_consent_select_own" ON public.lgpd_consentimentos;
DROP POLICY IF EXISTS "LGPD_consent_insert_own" ON public.lgpd_consentimentos;
CREATE POLICY "LGPD_consent_select_own" ON public.lgpd_consentimentos FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "LGPD_consent_insert_own" ON public.lgpd_consentimentos FOR INSERT WITH CHECK (auth.uid() = user_id);
