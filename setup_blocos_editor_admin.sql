-- ============================================================================
-- EDITOR DE BLOCOS (ADMIN APENAS) — TABELAS INDEPENDENTES DO NOTION QUESTION
-- Execute este script no SQL Editor do Supabase.
-- NÃO altera nem toca em nenhuma tabela existente do Notion Question.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.blocos_editor_pages (
  id text PRIMARY KEY,
  title text NOT NULL DEFAULT 'Nova página',
  icon text NOT NULL DEFAULT '📄',
  parent_id text REFERENCES public.blocos_editor_pages(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.blocos_editor_blocks (
  id text PRIMARY KEY,
  page_id text NOT NULL REFERENCES public.blocos_editor_pages(id) ON DELETE CASCADE,
  parent_id text REFERENCES public.blocos_editor_blocks(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'toggle' CHECK (
    type IN (
      'toggle',
      'paragraph',
      'heading_1',
      'heading_2',
      'heading_3',
      'bullet',
      'numbered',
      'callout',
      'image',
      'divider',
      'code'
    )
  ),
  content text NOT NULL DEFAULT '',
  image_url text,
  image_caption text,
  image_width_pct integer NOT NULL DEFAULT 100 CHECK (image_width_pct BETWEEN 25 AND 100),
  icon text,
  color text,
  is_open boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_blocos_editor_pages_parent_sort
  ON public.blocos_editor_pages(parent_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_blocos_editor_blocks_page_parent_sort
  ON public.blocos_editor_blocks(page_id, parent_id, sort_order);

-- Segurança (RLS): função auxiliar SECURITY DEFINER para verificar se o e-mail
-- autenticado consta em public.notion_blocks_admins mesmo se o RLS dessa tabela for restrito.
CREATE OR REPLACE FUNCTION public.is_blocos_editor_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.notion_blocks_admins a
    WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

REVOKE ALL ON FUNCTION public.is_blocos_editor_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_blocos_editor_admin() TO authenticated;

ALTER TABLE public.blocos_editor_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocos_editor_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS blocos_editor_pages_admin_all ON public.blocos_editor_pages;
CREATE POLICY blocos_editor_pages_admin_all
  ON public.blocos_editor_pages
  FOR ALL
  TO authenticated
  USING (public.is_blocos_editor_admin())
  WITH CHECK (public.is_blocos_editor_admin());

DROP POLICY IF EXISTS blocos_editor_blocks_admin_all ON public.blocos_editor_blocks;
CREATE POLICY blocos_editor_blocks_admin_all
  ON public.blocos_editor_blocks
  FOR ALL
  TO authenticated
  USING (public.is_blocos_editor_admin())
  WITH CHECK (public.is_blocos_editor_admin());

