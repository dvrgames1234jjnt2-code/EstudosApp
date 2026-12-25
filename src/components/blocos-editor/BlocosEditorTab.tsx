'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  FilePlus2,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Redo2,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildChildrenMap,
  buildPageChildrenMap,
  buildSampleTemplateBlocks,
  collectSubtreeIds,
  flattenVisibleBlocks,
  isBlockDescendant,
  makeBlockEditorId,
  MAX_IMAGE_DATA_URL_LENGTH,
  reindexSiblings,
  toggleTrailingStatusEmoji,
  type BlockEditorBlock,
  type BlockEditorBlockType,
  type BlockEditorPage,
} from '@/types/blocosEditor';
import {
  apiDeleteBlocks,
  apiDeletePage,
  apiFetchBlockEditorSnapshot,
  apiImportPagesAndBlocks,
  apiUpsertBlocks,
  apiUpsertPage,
  readLocalBlockEditorSnapshot,
  writeLocalBlockEditorSnapshot,
} from '@/services/blocosEditorClient';
import NotionBlockItem, { type DropPosition } from './NotionBlockItem';
import NotionPasteModal from './NotionPasteModal';
import {
  materializeParsedBlocks,
  parseNotionDataTransfer,
  type ClipboardParseResult,
  type ParsedBlockNode,
} from '@/lib/notionClipboardParser';

const PAGE_EMOJIS = ['✅', '📝', '📚', '📐', '💡', '🎯', '🧠', '📄', '🗂️', '⚡', '🟢', '🔵', '🟠'];

const SETUP_SQL_SNIPPET = `-- Execute no SQL Editor do Supabase (arquivo setup_blocos_editor_admin.sql)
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
    type IN ('toggle','paragraph','heading_1','heading_2','heading_3','bullet','numbered','callout','image','divider','code')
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

CREATE INDEX IF NOT EXISTS idx_blocos_editor_pages_parent_sort ON public.blocos_editor_pages(parent_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_blocos_editor_blocks_page_parent_sort ON public.blocos_editor_blocks(page_id, parent_id, sort_order);

CREATE OR REPLACE FUNCTION public.is_blocos_editor_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notion_blocks_admins a
    WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
REVOKE ALL ON FUNCTION public.is_blocos_editor_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_blocos_editor_admin() TO authenticated;

ALTER TABLE public.blocos_editor_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocos_editor_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS blocos_editor_pages_admin_all ON public.blocos_editor_pages;
CREATE POLICY blocos_editor_pages_admin_all ON public.blocos_editor_pages FOR ALL TO authenticated
  USING (public.is_blocos_editor_admin())
  WITH CHECK (public.is_blocos_editor_admin());

DROP POLICY IF EXISTS blocos_editor_blocks_admin_all ON public.blocos_editor_blocks;
CREATE POLICY blocos_editor_blocks_admin_all ON public.blocos_editor_blocks FOR ALL TO authenticated
  USING (public.is_blocos_editor_admin())
  WITH CHECK (public.is_blocos_editor_admin());`;

function readFileAsSafeImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Use apenas imagens PNG, JPG, WebP ou GIF.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result || result.length > MAX_IMAGE_DATA_URL_LENGTH) {
        reject(new Error('A imagem ultrapassa o limite de ~2 MB.'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

interface HistorySnapshot {
  pages: BlockEditorPage[];
  blocks: BlockEditorBlock[];
}

export default function BlocosEditorTab() {
  const [pages, setPages] = useState<BlockEditorPage[]>([]);
  const [blocks, setBlocks] = useState<BlockEditorBlock[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [missingTables, setMissingTables] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'local' | 'error'>('saved');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [pageSearch, setPageSearch] = useState('');
  const [blockSearch, setBlockSearch] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ blockId: string; position: DropPosition } | null>(
    null
  );
  const [previewImage, setPreviewImage] = useState<{ url: string; caption?: string | null } | null>(
    null
  );
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);
  const [expandedPages, setExpandedPages] = useState<Set<string>>(() => new Set());

  const pagesRef = useRef<BlockEditorPage[]>([]);
  const blocksRef = useRef<BlockEditorBlock[]>([]);
  const pendingBlockSavesRef = useRef<Map<string, BlockEditorBlock>>(new Map());
  const blockSaveTimerRef = useRef<number | null>(null);
  const pendingPageSavesRef = useRef<Map<string, BlockEditorPage>>(new Map());
  const pageSaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadTargetRef = useRef<{
    parentId: string | null;
    afterBlockId: string | null;
    replaceBlockId?: string;
  } | null>(null);
  const missingTablesRef = useRef(false);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);
  useEffect(() => {
    missingTablesRef.current = missingTables;
  }, [missingTables]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Carregamento inicial
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const snapshot = await apiFetchBlockEditorSnapshot();
        if (cancelled) return;
        if (snapshot.missingTables) {
          const local = readLocalBlockEditorSnapshot();
          setMissingTables(true);
          setSaveState('local');
          setPages(local.pages);
          setBlocks(local.blocks);
          setActivePageId(local.pages[0]?.id ?? null);
        } else {
          setMissingTables(false);
          setSaveState('saved');
          setPages(snapshot.pages);
          setBlocks(snapshot.blocks);
          setActivePageId(snapshot.pages[0]?.id ?? null);
          writeLocalBlockEditorSnapshot({ pages: snapshot.pages, blocks: snapshot.blocks });
        }
      } catch (err) {
        if (cancelled) return;
        const local = readLocalBlockEditorSnapshot();
        setPages(local.pages);
        setBlocks(local.blocks);
        setActivePageId(local.pages[0]?.id ?? null);
        setSaveState('error');
        showToast(err instanceof Error ? err.message : 'Erro ao carregar blocos.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const pushHistory = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-39),
      { pages: pagesRef.current, blocks: blocksRef.current },
    ]);
    setRedoStack([]);
  }, []);

  const persistLocalMirror = useCallback((nextPages: BlockEditorPage[], nextBlocks: BlockEditorBlock[]) => {
    writeLocalBlockEditorSnapshot({ pages: nextPages, blocks: nextBlocks });
  }, []);

  const flushBlockSaves = useCallback(async () => {
    const batch = Array.from(pendingBlockSavesRef.current.values());
    pendingBlockSavesRef.current.clear();
    if (batch.length === 0) return;
    if (missingTablesRef.current) {
      setSaveState('local');
      return;
    }
    setSaveState('saving');
    try {
      const chunkSize = 200;
      for (let i = 0; i < batch.length; i += chunkSize) {
        const res = await apiUpsertBlocks(batch.slice(i, i + chunkSize));
        if (res.missingTables) {
          setMissingTables(true);
          setSaveState('local');
          return;
        }
      }
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      showToast(err instanceof Error ? err.message : 'Erro ao salvar bloco.');
    }
  }, [showToast]);

  const queueBlocksSave = useCallback(
    (changed: BlockEditorBlock[], immediate = false) => {
      for (const blk of changed) {
        pendingBlockSavesRef.current.set(blk.id, blk);
      }
      if (blockSaveTimerRef.current !== null) {
        window.clearTimeout(blockSaveTimerRef.current);
        blockSaveTimerRef.current = null;
      }
      if (immediate) {
        void flushBlockSaves();
      } else {
        if (!missingTablesRef.current) setSaveState('saving');
        blockSaveTimerRef.current = window.setTimeout(() => {
          blockSaveTimerRef.current = null;
          void flushBlockSaves();
        }, 350);
      }
    },
    [flushBlockSaves]
  );

  const flushPageSaves = useCallback(async () => {
    const batch = Array.from(pendingPageSavesRef.current.values());
    pendingPageSavesRef.current.clear();
    if (batch.length === 0) return;
    if (missingTablesRef.current) {
      setSaveState('local');
      return;
    }
    setSaveState('saving');
    try {
      for (const pg of batch) {
        const res = await apiUpsertPage(pg);
        if (res.missingTables) {
          setMissingTables(true);
          setSaveState('local');
          return;
        }
      }
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      showToast(err instanceof Error ? err.message : 'Erro ao salvar página.');
    }
  }, [showToast]);

  const queuePageSave = useCallback(
    (pg: BlockEditorPage, immediate = false) => {
      pendingPageSavesRef.current.set(pg.id, pg);
      if (pageSaveTimerRef.current !== null) {
        window.clearTimeout(pageSaveTimerRef.current);
        pageSaveTimerRef.current = null;
      }
      if (immediate) {
        void flushPageSaves();
      } else {
        if (!missingTablesRef.current) setSaveState('saving');
        pageSaveTimerRef.current = window.setTimeout(() => {
          pageSaveTimerRef.current = null;
          void flushPageSaves();
        }, 350);
      }
    },
    [flushPageSaves]
  );

  // Limpeza dos timers no unmount
  useEffect(() => {
    return () => {
      if (blockSaveTimerRef.current !== null) window.clearTimeout(blockSaveTimerRef.current);
      if (pageSaveTimerRef.current !== null) window.clearTimeout(pageSaveTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Operações de Undo / Redo
  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      const currentSnap = { pages: pagesRef.current, blocks: blocksRef.current };
      setRedoStack((r) => [...r.slice(-39), currentSnap]);

      const prevIds = new Set(previous.blocks.map((b) => b.id));
      const deletedIds = currentSnap.blocks
        .filter((b) => !prevIds.has(b.id))
        .map((b) => b.id);

      setPages(previous.pages);
      setBlocks(previous.blocks);
      persistLocalMirror(previous.pages, previous.blocks);
      if (!missingTablesRef.current) {
        if (deletedIds.length > 0) {
          void apiDeleteBlocks(deletedIds).catch(() => undefined);
        }
        queueBlocksSave(previous.blocks, true);
      }
      return prev.slice(0, -1);
    });
  }, [persistLocalMirror, queueBlocksSave]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const currentSnap = { pages: pagesRef.current, blocks: blocksRef.current };
      setUndoStack((u) => [...u.slice(-39), currentSnap]);

      const nextIds = new Set(next.blocks.map((b) => b.id));
      const deletedIds = currentSnap.blocks
        .filter((b) => !nextIds.has(b.id))
        .map((b) => b.id);

      setPages(next.pages);
      setBlocks(next.blocks);
      persistLocalMirror(next.pages, next.blocks);
      if (!missingTablesRef.current) {
        if (deletedIds.length > 0) {
          void apiDeleteBlocks(deletedIds).catch(() => undefined);
        }
        queueBlocksSave(next.blocks, true);
      }
      return prev.slice(0, -1);
    });
  }, [persistLocalMirror, queueBlocksSave]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        handleUndo();
      } else if (
        (e.key.toLowerCase() === 'z' && e.shiftKey) ||
        e.key.toLowerCase() === 'y'
      ) {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? null,
    [activePageId, pages]
  );

  const pageChildrenMap = useMemo(() => buildPageChildrenMap(pages), [pages]);

  const activePageBlocks = useMemo(
    () => (activePageId ? blocks.filter((b) => b.pageId === activePageId) : []),
    [activePageId, blocks]
  );

  const childrenMap = useMemo(() => buildChildrenMap(activePageBlocks), [activePageBlocks]);
  const rootBlocks = useMemo(() => childrenMap.get(null) ?? [], [childrenMap]);

  // Breadcrumb da página ativa
  const activeBreadcrumb = useMemo(() => {
    if (!activePage) return [];
    const byId = new Map(pages.map((p) => [p.id, p]));
    const chain: BlockEditorPage[] = [];
    const seen = new Set<string>();
    let cur: BlockEditorPage | undefined = activePage;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return chain;
  }, [activePage, pages]);

  // ── Ações de Página ────────────────────────────────────────────────────────
  const handleCreatePage = useCallback(
    (parentId: string | null = null, withTemplate = false) => {
      const now = new Date().toISOString();
      const siblings = pagesRef.current.filter((p) => (p.parentId ?? null) === parentId);
      const newPage: BlockEditorPage = {
        id: makeBlockEditorId('bpg'),
        title: withTemplate ? 'Porcentagem' : 'Nova página',
        icon: withTemplate ? '✅' : '📄',
        parentId,
        sortOrder: siblings.length,
        createdAt: now,
        updatedAt: now,
      };
      const nextPages = [...pagesRef.current, newPage];
      const starterBlocks = withTemplate ? buildSampleTemplateBlocks(newPage.id) : [];
      const nextBlocks = [...blocksRef.current, ...starterBlocks];

      setPages(nextPages);
      setBlocks(nextBlocks);
      setActivePageId(newPage.id);
      if (parentId) {
        setExpandedPages((prev) => new Set(prev).add(parentId));
      }
      persistLocalMirror(nextPages, nextBlocks);
      queuePageSave(newPage, true);
      if (starterBlocks.length > 0) {
        queueBlocksSave(starterBlocks, true);
      }
    },
    [persistLocalMirror, queueBlocksSave, queuePageSave]
  );

  const handleUpdatePage = useCallback(
    (pageId: string, patch: Partial<BlockEditorPage>, immediate = false) => {
      const now = new Date().toISOString();
      let updated: BlockEditorPage | null = null;
      const nextPages = pagesRef.current.map((p) => {
        if (p.id !== pageId) return p;
        updated = { ...p, ...patch, updatedAt: now };
        return updated;
      });
      if (!updated) return;
      setPages(nextPages);
      persistLocalMirror(nextPages, blocksRef.current);
      queuePageSave(updated, immediate);
    },
    [persistLocalMirror, queuePageSave]
  );

  const handleDeletePage = useCallback(
    async (pageId: string) => {
      const toRemove = new Set<string>([pageId]);
      let added = true;
      while (added) {
        added = false;
        for (const p of pagesRef.current) {
          if (p.parentId && toRemove.has(p.parentId) && !toRemove.has(p.id)) {
            toRemove.add(p.id);
            added = true;
          }
        }
      }
      const nextPages = pagesRef.current.filter((p) => !toRemove.has(p.id));
      const nextBlocks = blocksRef.current.filter((b) => !toRemove.has(b.pageId));
      setPages(nextPages);
      setBlocks(nextBlocks);
      if (activePageId && toRemove.has(activePageId)) {
        setActivePageId(nextPages[0]?.id ?? null);
      }
      persistLocalMirror(nextPages, nextBlocks);
      if (!missingTablesRef.current) {
        try {
          const res = await apiDeletePage(pageId);
          if (res.missingTables) setMissingTables(true);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Erro ao excluir página.');
        }
      }
      showToast('Página excluída.');
    },
    [activePageId, persistLocalMirror, showToast]
  );

  // ── Ações de Bloco ─────────────────────────────────────────────────────────
  const handleUpdateBlock = useCallback(
    (blockId: string, patch: Partial<BlockEditorBlock>) => {
      const now = new Date().toISOString();
      let updated: BlockEditorBlock | null = null;
      const nextBlocks = blocksRef.current.map((b) => {
        if (b.id !== blockId) return b;
        updated = { ...b, ...patch, updatedAt: now };
        return updated;
      });
      if (!updated) return;
      setBlocks(nextBlocks);
      persistLocalMirror(pagesRef.current, nextBlocks);
      const immediate =
        'type' in patch ||
        'isOpen' in patch ||
        'imageUrl' in patch ||
        'imageWidthPct' in patch ||
        'color' in patch;
      queueBlocksSave([updated], immediate);
    },
    [persistLocalMirror, queueBlocksSave]
  );

  const handleToggleOpen = useCallback(
    (blockId: string) => {
      const target = blocksRef.current.find((b) => b.id === blockId);
      if (!target) return;
      handleUpdateBlock(blockId, { isOpen: !target.isOpen });
    },
    [handleUpdateBlock]
  );

  const handleExpandAll = useCallback(
    (open: boolean) => {
      if (!activePageId) return;
      const now = new Date().toISOString();
      const changed: BlockEditorBlock[] = [];
      const nextBlocks = blocksRef.current.map((b) => {
        if (b.pageId === activePageId && b.type === 'toggle' && b.isOpen !== open) {
          const u = { ...b, isOpen: open, updatedAt: now };
          changed.push(u);
          return u;
        }
        return b;
      });
      if (changed.length === 0) return;
      setBlocks(nextBlocks);
      persistLocalMirror(pagesRef.current, nextBlocks);
      queueBlocksSave(changed, true);
    },
    [activePageId, persistLocalMirror, queueBlocksSave]
  );

  const handleCreateBlock = useCallback(
    (options: {
      parentId: string | null;
      afterBlockId?: string | null;
      atStart?: boolean;
      type?: BlockEditorBlockType;
      content?: string;
      imageUrl?: string | null;
      openParent?: boolean;
    }) => {
      if (!activePageId) return;
      pushHistory();
      const now = new Date().toISOString();
      const parentId = options.parentId ?? null;
      const siblings = blocksRef.current
        .filter((b) => b.pageId === activePageId && (b.parentId ?? null) === parentId)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));

      let insertAt = siblings.length;
      if (options.atStart) {
        insertAt = 0;
      } else if (options.afterBlockId) {
        const idx = siblings.findIndex((s) => s.id === options.afterBlockId);
        if (idx >= 0) insertAt = idx + 1;
      }

      const newBlock: BlockEditorBlock = {
        id: makeBlockEditorId('blk'),
        pageId: activePageId,
        parentId,
        type: options.type ?? 'toggle',
        content: options.content ?? '',
        imageUrl: options.imageUrl ?? null,
        imageWidthPct: 100,
        isOpen: options.type === 'toggle' ? false : true,
        sortOrder: insertAt,
        createdAt: now,
        updatedAt: now,
      };

      const nextSiblings = [...siblings];
      nextSiblings.splice(insertAt, 0, newBlock);
      const orderById = new Map<string, number>();
      nextSiblings.forEach((s, i) => orderById.set(s.id, i));

      const changed: BlockEditorBlock[] = [newBlock];
      const nextBlocks = [
        ...blocksRef.current.map((b) => {
          if (orderById.has(b.id) && b.sortOrder !== orderById.get(b.id)!) {
            const u = { ...b, sortOrder: orderById.get(b.id)!, updatedAt: now };
            changed.push(u);
            return u;
          }
          if (options.openParent && parentId && b.id === parentId && !b.isOpen) {
            const u = { ...b, isOpen: true, updatedAt: now };
            changed.push(u);
            return u;
          }
          return b;
        }),
        newBlock,
      ];

      setBlocks(nextBlocks);
      if (newBlock.type !== 'image' && newBlock.type !== 'divider') {
        setFocusedBlockId(newBlock.id);
      }
      persistLocalMirror(pagesRef.current, nextBlocks);
      queueBlocksSave(changed, true);
    },
    [activePageId, persistLocalMirror, pushHistory, queueBlocksSave]
  );

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      if (!activePageId) return;
      const visibleBefore = flattenVisibleBlocks(
        blocksRef.current.filter((b) => b.pageId === activePageId)
      );
      const visIdx = visibleBefore.findIndex((b) => b.id === blockId);
      const prevVisible = visIdx > 0 ? visibleBefore[visIdx - 1] : null;

      pushHistory();
      const target = blocksRef.current.find((b) => b.id === blockId);
      const removedIds = collectSubtreeIds(blocksRef.current, blockId);
      const removedSet = new Set(removedIds);

      let nextBlocks = blocksRef.current.filter((b) => !removedSet.has(b.id));
      if (target) {
        nextBlocks = reindexSiblings(nextBlocks, target.pageId, target.parentId ?? null);
      }

      setBlocks(nextBlocks);
      if (prevVisible && !removedSet.has(prevVisible.id)) {
        setFocusedBlockId(prevVisible.id);
      }
      persistLocalMirror(pagesRef.current, nextBlocks);

      if (!missingTablesRef.current) {
        void apiDeleteBlocks(removedIds).catch((err) => {
          showToast(err instanceof Error ? err.message : 'Erro ao excluir bloco.');
        });
      }
      if (removedIds.length > 1) {
        showToast(`Bloco e ${removedIds.length - 1} sub-blocos excluídos (Ctrl+Z desfaz).`);
      }
    },
    [activePageId, persistLocalMirror, pushHistory, showToast]
  );

  const handleIndentBlock = useCallback(
    (blockId: string) => {
      const target = blocksRef.current.find((b) => b.id === blockId);
      if (!target) return;
      const siblings = blocksRef.current
        .filter((b) => b.pageId === target.pageId && (b.parentId ?? null) === (target.parentId ?? null))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
      const idx = siblings.findIndex((s) => s.id === blockId);
      if (idx <= 0) return;

      const prevSib = siblings[idx - 1];
      pushHistory();
      const now = new Date().toISOString();
      const destChildrenCount = blocksRef.current.filter(
        (b) => b.pageId === target.pageId && b.parentId === prevSib.id
      ).length;

      let nextBlocks = blocksRef.current.map((b) => {
        if (b.id === prevSib.id) {
          return { ...b, type: 'toggle' as const, isOpen: true, updatedAt: now };
        }
        if (b.id === blockId) {
          return { ...b, parentId: prevSib.id, sortOrder: destChildrenCount, updatedAt: now };
        }
        return b;
      });
      nextBlocks = reindexSiblings(nextBlocks, target.pageId, target.parentId ?? null);
      nextBlocks = reindexSiblings(nextBlocks, target.pageId, prevSib.id);

      const changed = nextBlocks.filter(
        (b) =>
          b.id === prevSib.id ||
          b.id === blockId ||
          b.parentId === prevSib.id ||
          (b.parentId ?? null) === (target.parentId ?? null)
      );
      setBlocks(nextBlocks);
      setFocusedBlockId(blockId);
      persistLocalMirror(pagesRef.current, nextBlocks);
      queueBlocksSave(changed, true);
    },
    [persistLocalMirror, pushHistory, queueBlocksSave]
  );

  const handleOutdentBlock = useCallback(
    (blockId: string) => {
      const target = blocksRef.current.find((b) => b.id === blockId);
      if (!target || !target.parentId) return;
      const parentBlock = blocksRef.current.find((b) => b.id === target.parentId);
      if (!parentBlock) return;

      pushHistory();
      const now = new Date().toISOString();
      const newParentId = parentBlock.parentId ?? null;
      const newSiblings = blocksRef.current
        .filter((b) => b.pageId === target.pageId && (b.parentId ?? null) === newParentId)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
      const parentIdx = newSiblings.findIndex((s) => s.id === parentBlock.id);
      const insertAt = parentIdx >= 0 ? parentIdx + 1 : newSiblings.length;

      const updatedTarget: BlockEditorBlock = {
        ...target,
        parentId: newParentId,
        sortOrder: insertAt,
        updatedAt: now,
      };
      const reorderedNewSiblings = [...newSiblings];
      reorderedNewSiblings.splice(insertAt, 0, updatedTarget);
      const orderMap = new Map<string, number>();
      reorderedNewSiblings.forEach((s, i) => orderMap.set(s.id, i));

      let nextBlocks = blocksRef.current.map((b) => {
        if (b.id === blockId) return updatedTarget;
        if (orderMap.has(b.id)) {
          return { ...b, sortOrder: orderMap.get(b.id)!, updatedAt: now };
        }
        return b;
      });
      nextBlocks = reindexSiblings(nextBlocks, target.pageId, target.parentId);

      const changed = nextBlocks.filter(
        (b) =>
          b.id === blockId ||
          (b.parentId ?? null) === newParentId ||
          b.parentId === target.parentId
      );
      setBlocks(nextBlocks);
      setFocusedBlockId(blockId);
      persistLocalMirror(pagesRef.current, nextBlocks);
      queueBlocksSave(changed, true);
    },
    [persistLocalMirror, pushHistory, queueBlocksSave]
  );

  const handleDuplicateBlock = useCallback(
    (blockId: string) => {
      const target = blocksRef.current.find((b) => b.id === blockId);
      if (!target) return;
      pushHistory();
      const now = new Date().toISOString();
      const subtreeIds = collectSubtreeIds(blocksRef.current, blockId);
      const idMap = new Map<string, string>();
      for (const id of subtreeIds) {
        idMap.set(id, makeBlockEditorId('blk'));
      }

      const byId = new Map(blocksRef.current.map((b) => [b.id, b]));
      const clones: BlockEditorBlock[] = subtreeIds.map((oldId) => {
        const orig = byId.get(oldId)!;
        const isRoot = oldId === blockId;
        return {
          ...orig,
          id: idMap.get(oldId)!,
          parentId: isRoot ? orig.parentId : idMap.get(orig.parentId ?? '') ?? null,
          sortOrder: isRoot ? orig.sortOrder + 1 : orig.sortOrder,
          createdAt: now,
          updatedAt: now,
        };
      });

      let nextBlocks = [...blocksRef.current, ...clones];
      nextBlocks = reindexSiblings(nextBlocks, target.pageId, target.parentId ?? null);

      setBlocks(nextBlocks);
      persistLocalMirror(pagesRef.current, nextBlocks);
      queueBlocksSave(
        nextBlocks.filter(
          (b) =>
            clones.some((c) => c.id === b.id) ||
            (b.pageId === target.pageId && (b.parentId ?? null) === (target.parentId ?? null))
        ),
        true
      );
      showToast('Bloco duplicado.');
    },
    [persistLocalMirror, pushHistory, queueBlocksSave, showToast]
  );

  const handleMoveBlockTo = useCallback(
    (blockId: string, targetPageId: string, targetParentId: string | null) => {
      const source = blocksRef.current.find((b) => b.id === blockId);
      if (!source) return;
      if (isBlockDescendant(blocksRef.current, targetParentId, blockId)) {
        showToast('Não é possível mover um bloco para dentro dele mesmo.');
        return;
      }

      pushHistory();
      const now = new Date().toISOString();
      const subtreeIds = new Set(collectSubtreeIds(blocksRef.current, blockId));
      const destSiblingsCount = blocksRef.current.filter(
        (b) => b.pageId === targetPageId && (b.parentId ?? null) === (targetParentId ?? null)
      ).length;

      let nextBlocks = blocksRef.current.map((b) => {
        if (b.id === blockId) {
          return {
            ...b,
            pageId: targetPageId,
            parentId: targetParentId,
            sortOrder: destSiblingsCount,
            updatedAt: now,
          };
        }
        if (subtreeIds.has(b.id)) {
          return { ...b, pageId: targetPageId, updatedAt: now };
        }
        if (targetParentId && b.id === targetParentId && !b.isOpen) {
          return { ...b, isOpen: true, updatedAt: now };
        }
        return b;
      });
      nextBlocks = reindexSiblings(nextBlocks, source.pageId, source.parentId ?? null);
      nextBlocks = reindexSiblings(nextBlocks, targetPageId, targetParentId);

      const changed = nextBlocks.filter(
        (b) =>
          subtreeIds.has(b.id) ||
          b.id === targetParentId ||
          (b.pageId === targetPageId && (b.parentId ?? null) === (targetParentId ?? null)) ||
          (b.pageId === source.pageId && (b.parentId ?? null) === (source.parentId ?? null))
      );
      setBlocks(nextBlocks);
      persistLocalMirror(pagesRef.current, nextBlocks);
      queueBlocksSave(changed, true);
      showToast('Bloco movido.');
    },
    [persistLocalMirror, pushHistory, queueBlocksSave, showToast]
  );

  // Drag & Drop entre blocos (antes, depois ou dentro de um toggle)
  const handleDropOnBlock = useCallback(
    (targetBlockId: string, position: DropPosition) => {
      const sourceId = draggedBlockId;
      setDraggedBlockId(null);
      setDropTarget(null);
      if (!sourceId || sourceId === targetBlockId) return;

      const source = blocksRef.current.find((b) => b.id === sourceId);
      const target = blocksRef.current.find((b) => b.id === targetBlockId);
      if (!source || !target) return;

      const newParentId = position === 'inside' ? target.id : target.parentId ?? null;
      if (isBlockDescendant(blocksRef.current, newParentId, source.id)) {
        showToast('Não é possível soltar um bloco dentro de si mesmo.');
        return;
      }

      pushHistory();
      const now = new Date().toISOString();

      const destSiblings = blocksRef.current
        .filter(
          (b) =>
            b.pageId === target.pageId &&
            (b.parentId ?? null) === newParentId &&
            b.id !== source.id
        )
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));

      let insertIdx = destSiblings.length;
      if (position === 'before' || position === 'after') {
        const idx = destSiblings.findIndex((s) => s.id === target.id);
        if (idx >= 0) {
          insertIdx = position === 'before' ? idx : idx + 1;
        }
      }

      const movedSource: BlockEditorBlock = {
        ...source,
        pageId: target.pageId,
        parentId: newParentId,
        sortOrder: insertIdx,
        updatedAt: now,
      };
      const nextDestSiblings = [...destSiblings];
      nextDestSiblings.splice(insertIdx, 0, movedSource);
      const destOrderMap = new Map<string, number>();
      nextDestSiblings.forEach((s, i) => destOrderMap.set(s.id, i));

      let nextBlocks = blocksRef.current.map((b) => {
        if (b.id === source.id) return movedSource;
        if (destOrderMap.has(b.id)) {
          return { ...b, sortOrder: destOrderMap.get(b.id)!, updatedAt: now };
        }
        if (position === 'inside' && b.id === target.id && !b.isOpen) {
          return { ...b, isOpen: true, updatedAt: now };
        }
        return b;
      });
      nextBlocks = reindexSiblings(nextBlocks, source.pageId, source.parentId ?? null);

      const changed = nextBlocks.filter(
        (b) =>
          b.id === source.id ||
          b.id === target.id ||
          destOrderMap.has(b.id) ||
          (b.pageId === source.pageId && (b.parentId ?? null) === (source.parentId ?? null))
      );
      setBlocks(nextBlocks);
      persistLocalMirror(pagesRef.current, nextBlocks);
      queueBlocksSave(changed, true);
    },
    [draggedBlockId, persistLocalMirror, pushHistory, queueBlocksSave, showToast]
  );

  const handleMoveFocusRelative = useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      if (!activePageId) return;
      const visible = flattenVisibleBlocks(
        blocksRef.current.filter((b) => b.pageId === activePageId)
      );
      const idx = visible.findIndex((b) => b.id === blockId);
      if (idx < 0) return;
      const next = direction === 'up' ? visible[idx - 1] : visible[idx + 1];
      if (next) setFocusedBlockId(next.id);
    },
    [activePageId]
  );

  const handleAppendEmoji = useCallback(
    (blockId: string, emoji: string) => {
      const target = blocksRef.current.find((b) => b.id === blockId);
      if (!target) return;
      handleUpdateBlock(blockId, {
        content: toggleTrailingStatusEmoji(target.content, emoji),
      });
    },
    [handleUpdateBlock]
  );

  const handleInsertParsedNodes = useCallback(
    (
      nodes: ParsedBlockNode[],
      options: {
        parentId: string | null;
        afterBlockId?: string | null;
        replaceEmptyBlockId?: string;
        openParent?: boolean;
        imageCount: number;
        hasExpiringNotionImage: boolean;
      }
    ) => {
      if (!activePageId || nodes.length === 0) return;
      pushHistory();
      const now = new Date().toISOString();
      const targetParentId = options.parentId ?? null;

      let baseBlocks = [...blocksRef.current];
      let insertAfterId = options.afterBlockId ?? null;
      let removedIds: string[] = [];

      if (options.replaceEmptyBlockId) {
        const emptyTarget = baseBlocks.find((b) => b.id === options.replaceEmptyBlockId);
        if (emptyTarget) {
          const prevSibs = baseBlocks
            .filter(
              (b) =>
                b.pageId === activePageId &&
                (b.parentId ?? null) === targetParentId &&
                b.id !== emptyTarget.id
            )
            .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
          const allSibs = baseBlocks
            .filter(
              (b) =>
                b.pageId === activePageId && (b.parentId ?? null) === targetParentId
            )
            .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
          const emptyIdx = allSibs.findIndex((s) => s.id === emptyTarget.id);
          insertAfterId = emptyIdx > 0 ? allSibs[emptyIdx - 1].id : null;
          baseBlocks = baseBlocks.filter((b) => b.id !== emptyTarget.id);
          removedIds = [emptyTarget.id];
          if (insertAfterId === null && prevSibs.length > 0 && emptyIdx > 0) {
            insertAfterId = prevSibs[0].id;
          }
        }
      }

      const existingSiblings = baseBlocks
        .filter(
          (b) => b.pageId === activePageId && (b.parentId ?? null) === targetParentId
        )
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));

      let insertIdx = existingSiblings.length;
      if (options.replaceEmptyBlockId && insertAfterId === null) {
        insertIdx = 0;
      } else if (insertAfterId) {
        const idx = existingSiblings.findIndex((s) => s.id === insertAfterId);
        if (idx >= 0) insertIdx = idx + 1;
      }

      const newBlocks = materializeParsedBlocks(nodes, activePageId, targetParentId, insertIdx);
      const topInserted = newBlocks.filter((b) => (b.parentId ?? null) === targetParentId);

      const nextSiblings = [...existingSiblings];
      nextSiblings.splice(insertIdx, 0, ...topInserted);
      const orderMap = new Map<string, number>();
      nextSiblings.forEach((s, i) => orderMap.set(s.id, i));

      const changed: BlockEditorBlock[] = [...newBlocks];
      const topIds = new Set(topInserted.map((b) => b.id));

      const nextBlocks = [
        ...baseBlocks.map((b) => {
          if (orderMap.has(b.id) && b.sortOrder !== orderMap.get(b.id)!) {
            const u = { ...b, sortOrder: orderMap.get(b.id)!, updatedAt: now };
            changed.push(u);
            return u;
          }
          if (options.openParent && targetParentId && b.id === targetParentId && !b.isOpen) {
            const u = { ...b, isOpen: true, updatedAt: now };
            changed.push(u);
            return u;
          }
          return b;
        }),
        ...newBlocks.map((b) => (topIds.has(b.id) && orderMap.has(b.id) ? { ...b, sortOrder: orderMap.get(b.id)! } : b)),
      ];

      setBlocks(nextBlocks);
      persistLocalMirror(pagesRef.current, nextBlocks);
      if (removedIds.length > 0 && !missingTablesRef.current) {
        void apiDeleteBlocks(removedIds).catch(() => undefined);
      }
      queueBlocksSave(changed, true);

      if (options.hasExpiringNotionImage) {
        showToast(
          `${newBlocks.length} bloco(s) colado(s). Imagens privadas do Notion podem expirar — para fixar, cole o print direto.`
        );
      } else if (options.imageCount > 0) {
        showToast(
          `${newBlocks.length} bloco(s) colado(s) (${options.imageCount} imagem(ns)).`
        );
      } else {
        showToast(`${newBlocks.length} bloco(s) colado(s).`);
      }
    },
    [activePageId, persistLocalMirror, pushHistory, queueBlocksSave, showToast]
  );

  const handleInsertIntoPageOrCreate = useCallback(
    (result: ClipboardParseResult) => {
      if (result.nodes.length === 0) return;

      let targetPageId = activePageId;
      let nextPages = pagesRef.current;
      let createdPage: BlockEditorPage | null = null;

      if (!targetPageId) {
        const now = new Date().toISOString();
        const firstHeading =
          result.nodes[0].type !== 'image' && result.nodes[0].content.trim()
            ? result.nodes[0].content.replace(/[#*_~`]/g, '').trim().slice(0, 60)
            : 'Importado do Notion';
        createdPage = {
          id: makeBlockEditorId('bpg'),
          title: firstHeading || 'Importado do Notion',
          icon: '📝',
          parentId: null,
          sortOrder: pagesRef.current.length,
          createdAt: now,
          updatedAt: now,
        };
        targetPageId = createdPage.id;
        nextPages = [...pagesRef.current, createdPage];
        setPages(nextPages);
        setActivePageId(targetPageId);
        queuePageSave(createdPage, true);
      }

      if (createdPage) {
        const newBlocks = materializeParsedBlocks(result.nodes, targetPageId, null, 0);
        const nextBlocks = [...blocksRef.current, ...newBlocks];
        setBlocks(nextBlocks);
        persistLocalMirror(nextPages, nextBlocks);
        queueBlocksSave(newBlocks, true);
        if (result.hasExpiringNotionImage) {
          showToast(
            `Página criada com ${newBlocks.length} bloco(s). Imagens privadas do Notion podem expirar — para fixar, cole o print direto.`
          );
        } else {
          showToast(`Página criada com ${newBlocks.length} bloco(s).`);
        }
        return;
      }

      handleInsertParsedNodes(result.nodes, {
        parentId: null,
        imageCount: result.imageCount,
        hasExpiringNotionImage: result.hasExpiringNotionImage,
      });
    },
    [activePageId, handleInsertParsedNodes, persistLocalMirror, queueBlocksSave, queuePageSave, showToast]
  );

  // Permite Ctrl+V direto na área da página mesmo sem nenhum bloco focado (ou sem página criada)
  useEffect(() => {
    const onGlobalPaste = async (e: ClipboardEvent) => {
      if (pasteModalOpen) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || (document.activeElement as HTMLElement | null)?.isContentEditable) {
        return;
      }
      const dt = e.clipboardData;
      if (!dt) return;

      const imageFiles = Array.from(dt.items ?? [])
        .filter((item) => item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter((f): f is File => Boolean(f));

      if (imageFiles.length > 0) {
        e.preventDefault();
        try {
          const urls = await Promise.all(imageFiles.map(readFileAsSafeImageDataUrl));
          handleInsertIntoPageOrCreate({
            nodes: urls.map((url) => ({
              type: 'image',
              content: '',
              imageUrl: url,
              children: [],
            })),
            imageCount: urls.length,
            hasExpiringNotionImage: false,
            skippedUnsupportedImages: 0,
            source: 'html',
            detectedTypes: Array.from(dt.types ?? []),
          });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Erro ao colar imagem.');
        }
        return;
      }

      const parsed = parseNotionDataTransfer(dt, { allowSinglePlainParagraph: true });
      if (parsed.nodes.length > 0) {
        e.preventDefault();
        handleInsertIntoPageOrCreate(parsed);
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [handleInsertIntoPageOrCreate, pasteModalOpen, showToast]);

  const handleRequestFileUploadForBlock = useCallback(
    (parentId: string | null, afterBlockId: string | null, replaceBlockId?: string) => {
      pendingUploadTargetRef.current = { parentId, afterBlockId, replaceBlockId };
      fileInputRef.current?.click();
    },
    []
  );

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = pendingUploadTargetRef.current;
    pendingUploadTargetRef.current = null;
    if (!file || !target) return;
    try {
      const dataUrl = await readFileAsSafeImageDataUrl(file);
      if (target.replaceBlockId) {
        handleUpdateBlock(target.replaceBlockId, { type: 'image', imageUrl: dataUrl });
      } else {
        handleCreateBlock({
          parentId: target.parentId,
          afterBlockId: target.afterBlockId,
          type: 'image',
          imageUrl: dataUrl,
          openParent: true,
        });
      }
      showToast('Imagem adicionada.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao enviar imagem.');
    }
  };

  const handleInsertSampleTemplate = () => {
    if (!activePageId) {
      handleCreatePage(null, true);
      return;
    }
    pushHistory();
    const starter = buildSampleTemplateBlocks(activePageId);
    const nextBlocks = [...blocksRef.current, ...starter];
    setBlocks(nextBlocks);
    if (activePage && activePage.title === 'Nova página') {
      handleUpdatePage(activePage.id, { title: 'Porcentagem', icon: '✅' }, true);
    }
    persistLocalMirror(pagesRef.current, nextBlocks);
    queueBlocksSave(starter, true);
    showToast('Modelo de questões criado!');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ pages, blocks }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `editor-blocos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON baixado.');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        pages?: BlockEditorPage[];
        blocks?: BlockEditorBlock[];
      };
      const impPages = Array.isArray(parsed.pages) ? parsed.pages : [];
      const impBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
      if (impPages.length === 0 && impBlocks.length === 0) {
        showToast('Arquivo JSON vazio ou inválido.');
        return;
      }
      const nextPagesMap = new Map(pagesRef.current.map((p) => [p.id, p]));
      for (const p of impPages) nextPagesMap.set(p.id, p);
      const nextBlocksMap = new Map(blocksRef.current.map((b) => [b.id, b]));
      for (const b of impBlocks) nextBlocksMap.set(b.id, b);

      const nextPages = Array.from(nextPagesMap.values());
      const nextBlocks = Array.from(nextBlocksMap.values());
      setPages(nextPages);
      setBlocks(nextBlocks);
      if (!activePageId && nextPages[0]) setActivePageId(nextPages[0].id);
      persistLocalMirror(nextPages, nextBlocks);

      if (!missingTablesRef.current) {
        await apiImportPagesAndBlocks(impPages, impBlocks);
      }
      showToast(`Importado: ${impPages.length} páginas e ${impBlocks.length} blocos.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha ao importar JSON.');
    }
  };

  const handleCopySql = () => {
    void navigator.clipboard.writeText(SETUP_SQL_SNIPPET).then(() => {
      showToast('SQL copiado! Cole no SQL Editor do Supabase.');
    });
  };

  const renderPageTree = (parentId: string | null, depth: number) => {
    const q = pageSearch.trim().toLowerCase();
    const list = pageChildrenMap.get(parentId) ?? [];
    return list.map((pg) => {
      if (q && !pg.title.toLowerCase().includes(q)) {
        // Ainda renderiza filhos se houver
        const children = pageChildrenMap.get(pg.id) ?? [];
        const hasMatchingChild = children.some((c) => c.title.toLowerCase().includes(q));
        if (!hasMatchingChild) return null;
      }
      const children = pageChildrenMap.get(pg.id) ?? [];
      const isExpanded = expandedPages.has(pg.id);
      const isActive = pg.id === activePageId;

      return (
        <div key={pg.id}>
          <div
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            className={`group flex items-center gap-1 pr-1.5 py-1 rounded-md cursor-pointer transition-colors ${
              isActive
                ? 'bg-white/[0.09] text-[#f1f1ef] font-medium'
                : 'text-[#b4b4b0] hover:bg-white/[0.05] hover:text-[#e8e8e6]'
            }`}
            onClick={() => setActivePageId(pg.id)}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpandedPages((prev) => {
                  const next = new Set(prev);
                  if (next.has(pg.id)) next.delete(pg.id);
                  else next.add(pg.id);
                  return next;
                });
              }}
              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 hover:bg-white/10 ${
                children.length > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
              }`}
            >
              <ChevronRight
                className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
              />
            </button>
            <span className="text-sm leading-none shrink-0">{pg.icon || '📄'}</span>
            <span className="text-[13px] truncate flex-1">{pg.title || 'Nova página'}</span>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
              <button
                type="button"
                title="Criar subpágina"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCreatePage(pg.id, false);
                }}
                className="w-5 h-5 rounded flex items-center justify-center text-[#9b9a97] hover:text-white hover:bg-white/10"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Excluir página"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDeletePage(pg.id);
                }}
                className="w-5 h-5 rounded flex items-center justify-center text-[#9b9a97] hover:text-rose-300 hover:bg-rose-500/15"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
          {isExpanded && children.length > 0 && renderPageTree(pg.id, depth + 1)}
        </div>
      );
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[70vh] bg-[#191919] rounded-xl border border-white/[0.06] text-[#9b9a97] gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando Editor de Blocos...</span>
      </div>
    );
  }

  return (
    <div className="flex w-full min-h-[calc(100vh-6rem)] rounded-xl overflow-hidden border border-white/[0.07] bg-[#191919] text-[#e8e8e6] font-sans">
      {/* Inputs de arquivo ocultos */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={importInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={handleImportJson}
      />

      {/* Sidebar estilo Notion (#202020) */}
      {sidebarOpen && (
        <aside className="w-60 shrink-0 bg-[#202020] border-r border-white/[0.07] flex flex-col">
          <div className="px-3 pt-3 pb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#c9c8c4] tracking-tight truncate">
              Editor de Blocos
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="Nova página"
                onClick={() => handleCreatePage(null, false)}
                className="w-6 h-6 rounded hover:bg-white/10 flex items-center justify-center text-[#9b9a97] hover:text-white transition"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Recolher barra lateral"
                onClick={() => setSidebarOpen(false)}
                className="w-6 h-6 rounded hover:bg-white/10 flex items-center justify-center text-[#9b9a97] hover:text-white transition"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="px-2.5 pb-2">
            <div className="flex items-center gap-1.5 rounded-md bg-white/[0.05] px-2 py-1 text-xs text-[#e8e8e6]">
              <Search className="w-3.5 h-3.5 text-[#7c7b77] shrink-0" />
              <input
                type="text"
                value={pageSearch}
                onChange={(e) => setPageSearch(e.target.value)}
                placeholder="Buscar página..."
                className="w-full bg-transparent outline-none placeholder:text-[#7c7b77]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-1.5 pb-3 space-y-0.5">
            {pages.length === 0 ? (
              <div className="px-2.5 py-4 space-y-2">
                <p className="text-xs text-[#8b8a86]">Nenhuma página ainda.</p>
                <button
                  type="button"
                  onClick={() => handleCreatePage(null, true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs font-medium text-white transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Criar modelo de exemplo
                </button>
              </div>
            ) : (
              renderPageTree(null, 0)
            )}
          </div>

          <div className="border-t border-white/[0.07] p-2 space-y-1">
            <button
              type="button"
              onClick={() => handleCreatePage(null, false)}
              className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-[#b4b4b0] hover:bg-white/[0.06] hover:text-white transition"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Nova página
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex-1 flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#9b9a97] hover:bg-white/[0.06] hover:text-white transition"
              >
                <Download className="w-3 h-3" />
                Exportar
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#9b9a97] hover:bg-white/[0.06] hover:text-white transition"
              >
                <Upload className="w-3 h-3" />
                Importar
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Área principal estilo Notion (#191919) */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Barra superior minimalista */}
        <header className="h-11 shrink-0 border-b border-white/[0.06] px-3 flex items-center justify-between gap-2 bg-[#191919]">
          <div className="flex items-center gap-2 min-w-0">
            {!sidebarOpen && (
              <button
                type="button"
                title="Abrir barra lateral"
                onClick={() => setSidebarOpen(true)}
                className="w-7 h-7 rounded hover:bg-white/10 flex items-center justify-center text-[#9b9a97] hover:text-white transition shrink-0"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <div className="flex items-center gap-1 text-xs text-[#b4b4b0] min-w-0 truncate">
              {activeBreadcrumb.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  {idx > 0 && <span className="text-[#5c5c58]">/</span>}
                  <button
                    type="button"
                    onClick={() => setActivePageId(crumb.id)}
                    className={`truncate hover:text-white transition ${
                      idx === activeBreadcrumb.length - 1 ? 'text-[#e8e8e6] font-medium' : ''
                    }`}
                  >
                    {crumb.icon} {crumb.title || 'Nova página'}
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {activePage && (
              <>
                <div className="hidden sm:flex items-center gap-1 rounded-md bg-white/[0.04] px-2 py-1 mr-1">
                  <Search className="w-3 h-3 text-[#7c7b77]" />
                  <input
                    type="text"
                    value={blockSearch}
                    onChange={(e) => setBlockSearch(e.target.value)}
                    placeholder="Filtrar blocos..."
                    className="w-28 bg-transparent text-[11px] text-white outline-none placeholder:text-[#7c7b77]"
                  />
                  {blockSearch && (
                    <button
                      type="button"
                      onClick={() => setBlockSearch('')}
                      className="text-[#7c7b77] hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  title="Colar blocos direto do Notion com prévia"
                  onClick={() => setPasteModalOpen(true)}
                  className="px-2 py-1 rounded text-[11px] text-sky-200 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 transition inline-flex items-center gap-1 mr-1"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span className="hidden sm:inline">Colar do Notion</span>
                </button>

                <button
                  type="button"
                  title="Expandir todos os toggles"
                  onClick={() => handleExpandAll(true)}
                  className="px-2 py-1 rounded text-[11px] text-[#9b9a97] hover:text-white hover:bg-white/[0.07] transition hidden md:inline-flex items-center gap-1"
                >
                  <ChevronDown className="w-3 h-3" />
                  Abrir
                </button>
                <button
                  type="button"
                  title="Recolher todos os toggles"
                  onClick={() => handleExpandAll(false)}
                  className="px-2 py-1 rounded text-[11px] text-[#9b9a97] hover:text-white hover:bg-white/[0.07] transition hidden md:inline-flex items-center gap-1"
                >
                  <ChevronRight className="w-3 h-3" />
                  Fechar
                </button>
                <button
                  type="button"
                  title="Desfazer (Ctrl+Z)"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  className="w-7 h-7 rounded flex items-center justify-center text-[#9b9a97] hover:text-white hover:bg-white/[0.07] disabled:opacity-30 transition"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Refazer (Ctrl+Shift+Z)"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  className="w-7 h-7 rounded flex items-center justify-center text-[#9b9a97] hover:text-white hover:bg-white/[0.07] disabled:opacity-30 transition"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <span
              className={`ml-1 px-2 py-0.5 rounded text-[11px] ${
                saveState === 'saving'
                  ? 'text-sky-300'
                  : saveState === 'error'
                  ? 'text-rose-300'
                  : saveState === 'local'
                  ? 'text-amber-300'
                  : 'text-[#7c7b77]'
              }`}
            >
              {saveState === 'saving'
                ? 'Salvando...'
                : saveState === 'error'
                ? 'Erro ao salvar'
                : saveState === 'local'
                ? 'Salvo local'
                : 'Salvo'}
            </span>
          </div>
        </header>

        {/* Aviso discreto caso a tabela do Supabase ainda não tenha sido criada */}
        {missingTables && (
          <div className="mx-4 mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
            <p className="min-w-0">
              Seus blocos já funcionam e estão salvos neste navegador. Para sincronizar na nuvem,
              execute <span className="font-mono text-amber-200">setup_blocos_editor_admin.sql</span>{' '}
              no SQL Editor do Supabase.
            </p>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 px-2.5 py-1 text-amber-100 font-medium shrink-0 transition"
            >
              <Copy className="w-3 h-3" />
              Copiar SQL
            </button>
          </div>
        )}

        {/* Canvas de edição fiel ao Notion */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-10 md:px-14 py-8 pb-28">
          {!activePage ? (
            <div className="max-w-xl mx-auto py-20 text-center space-y-4">
              <p className="text-4xl">📝</p>
              <h2 className="text-xl font-semibold text-white">
                Seu Editor de Blocos (estilo Notion)
              </h2>
              <p className="text-sm text-[#9b9a97] max-w-md mx-auto">
                Crie páginas, toggles aninhados, arraste para mover entre blocos e cole prints de
                questões direto com <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-xs">Ctrl+V</kbd>.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => handleCreatePage(null, true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-white text-[#191919] hover:bg-[#e8e8e6] px-4 py-2 text-sm font-medium transition"
                >
                  <Sparkles className="w-4 h-4" />
                  Criar com modelo de questões
                </button>
                <button
                  type="button"
                  onClick={() => setPasteModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 px-4 py-2 text-sm font-medium transition"
                >
                  <ClipboardPaste className="w-4 h-4" />
                  Colar do Notion
                </button>
                <button
                  type="button"
                  onClick={() => handleCreatePage(null, false)}
                  className="inline-flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 text-white px-4 py-2 text-sm font-medium transition"
                >
                  <Plus className="w-4 h-4" />
                  Página em branco
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-[820px] mx-auto space-y-1">
              {/* Cabeçalho da página (ícone + título editável igual Notion) */}
              <div className="flex items-center gap-2.5 mb-5 pl-[44px] relative">
                <div className="relative">
                  <button
                    type="button"
                    title="Trocar ícone"
                    onClick={() => setShowEmojiPicker((prev) => !prev)}
                    className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center text-2xl transition"
                  >
                    {activePage.icon || '📄'}
                  </button>
                  {showEmojiPicker && (
                    <div className="absolute left-0 top-full mt-1 z-40 rounded-lg border border-white/10 bg-[#252525] p-2 shadow-2xl grid grid-cols-5 gap-1 w-48">
                      {PAGE_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            handleUpdatePage(activePage.id, { icon: em }, true);
                            setShowEmojiPicker(false);
                          }}
                          className="w-8 h-8 rounded hover:bg-white/10 flex items-center justify-center text-lg"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  type="text"
                  value={activePage.title}
                  onChange={(e) =>
                    handleUpdatePage(activePage.id, { title: e.target.value })
                  }
                  placeholder="Sem título"
                  className="flex-1 bg-transparent text-3xl font-bold tracking-tight text-[#f1f1ef] placeholder:text-[#5c5c58] outline-none"
                />
              </div>

              {/* Árvore de blocos */}
              <div className="space-y-0.5">
                {rootBlocks.map((blk) => (
                  <NotionBlockItem
                    key={blk.id}
                    block={blk}
                    siblings={rootBlocks}
                    allBlocks={blocks}
                    pages={pages}
                    childrenMap={childrenMap}
                    depth={0}
                    focusedBlockId={focusedBlockId}
                    searchQuery={blockSearch}
                    draggedBlockId={draggedBlockId}
                    dropTarget={dropTarget}
                    onFocusHandled={() => setFocusedBlockId(null)}
                    onUpdateBlock={handleUpdateBlock}
                    onToggleOpen={handleToggleOpen}
                    onCreateBlock={handleCreateBlock}
                    onDeleteBlock={handleDeleteBlock}
                    onIndentBlock={handleIndentBlock}
                    onOutdentBlock={handleOutdentBlock}
                    onDuplicateBlock={handleDuplicateBlock}
                    onMoveBlockTo={handleMoveBlockTo}
                    onMoveFocusRelative={handleMoveFocusRelative}
                    onAppendEmoji={handleAppendEmoji}
                    onDragStartBlock={setDraggedBlockId}
                    onDragOverBlock={(blockId, position) =>
                      setDropTarget({ blockId, position })
                    }
                    onDropOnBlock={handleDropOnBlock}
                    onDragEndBlock={() => {
                      setDraggedBlockId(null);
                      setDropTarget(null);
                    }}
                    onPreviewImage={(url, caption) => setPreviewImage({ url, caption })}
                    onNotify={showToast}
                    onRequestFileUploadForBlock={handleRequestFileUploadForBlock}
                    onInsertParsedNodes={handleInsertParsedNodes}
                  />
                ))}
              </div>

              {/* Rodapé sutil de criação rápida */}
              <div className="pt-6 pl-[44px] flex flex-wrap items-center gap-2 text-xs text-[#7c7b77]">
                <button
                  type="button"
                  onClick={() => handleCreateBlock({ parentId: null, type: 'toggle' })}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:bg-white/[0.06] hover:text-[#e8e8e6] transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Novo toggle
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestFileUploadForBlock(null, null)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:bg-white/[0.06] hover:text-[#e8e8e6] transition"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Adicionar imagem
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateBlock({ parentId: null, type: 'paragraph' })}
                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 hover:bg-white/[0.06] hover:text-[#e8e8e6] transition"
                >
                  Texto
                </button>
                {rootBlocks.length === 0 && (
                  <button
                    type="button"
                    onClick={handleInsertSampleTemplate}
                    className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2.5 py-1.5 text-[#d4d4d1] hover:bg-white/[0.1] hover:text-white transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Criar modelo de questões
                  </button>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Lightbox de imagem */}
      {previewImage && (
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6"
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
            aria-label="Fechar imagem"
          >
            <X className="w-5 h-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewImage.url}
            alt={previewImage.caption || 'Imagem ampliada'}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-lg shadow-2xl bg-white"
          />
          {previewImage.caption && (
            <p className="mt-3 text-sm text-white/80">{previewImage.caption}</p>
          )}
        </div>
      )}

      {/* Modal dedicado para colar blocos do Notion com prévia */}
      <NotionPasteModal
        open={pasteModalOpen}
        hasActivePage={Boolean(activePageId)}
        onClose={() => setPasteModalOpen(false)}
        onInsert={handleInsertIntoPageOrCreate}
      />

      {/* Toast sutil */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-[110] rounded-lg border border-white/15 bg-[#252525] px-3.5 py-2 text-xs text-[#f1f1ef] shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
