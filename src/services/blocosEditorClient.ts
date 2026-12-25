import { getClientAuthHeaders } from '@/lib/clientAuth';
import type {
  BlockEditorBlock,
  BlockEditorPage,
  BlockEditorSnapshot,
} from '@/types/blocosEditor';

const LOCAL_STORAGE_KEY = 'blocos_editor_admin_local_v1';

export function readLocalBlockEditorSnapshot(): BlockEditorSnapshot {
  if (typeof window === 'undefined') {
    return { pages: [], blocks: [] };
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return { pages: [], blocks: [] };
    const parsed = JSON.parse(raw) as Partial<BlockEditorSnapshot>;
    return {
      pages: Array.isArray(parsed.pages) ? parsed.pages : [],
      blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
    };
  } catch {
    return { pages: [], blocks: [] };
  }
}

export function writeLocalBlockEditorSnapshot(snapshot: {
  pages: BlockEditorPage[];
  blocks: BlockEditorBlock[];
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_STORAGE_KEY,
      JSON.stringify({ pages: snapshot.pages, blocks: snapshot.blocks })
    );
  } catch {
    // Quota excedida — silencia sem quebrar a sessão
  }
}

export async function apiFetchBlockEditorSnapshot(): Promise<BlockEditorSnapshot> {
  const headers = await getClientAuthHeaders();
  const res = await fetch('/api/blocos-editor', {
    method: 'GET',
    cache: 'no-store',
    headers,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      (errBody as { error?: string }).error || 'Erro ao carregar o Editor de Blocos.'
    );
  }
  return (await res.json()) as BlockEditorSnapshot;
}

export async function apiUpsertPage(page: BlockEditorPage): Promise<{ missingTables?: boolean }> {
  const headers = await getClientAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/blocos-editor', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'upsertPage', page }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    missingTables?: boolean;
  };
  if (res.status === 503 && data.missingTables) {
    return { missingTables: true };
  }
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao salvar página.');
  }
  return {};
}

export async function apiDeletePage(pageId: string): Promise<{ missingTables?: boolean }> {
  const headers = await getClientAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/blocos-editor', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'deletePage', pageId }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    missingTables?: boolean;
  };
  if (res.status === 503 && data.missingTables) {
    return { missingTables: true };
  }
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao excluir página.');
  }
  return {};
}

export async function apiUpsertBlocks(
  blocks: BlockEditorBlock[]
): Promise<{ missingTables?: boolean }> {
  if (blocks.length === 0) return {};
  const headers = await getClientAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/blocos-editor', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'upsertBlocks', blocks }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    missingTables?: boolean;
  };
  if (res.status === 503 && data.missingTables) {
    return { missingTables: true };
  }
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao salvar blocos.');
  }
  return {};
}

export async function apiDeleteBlocks(
  blockIds: string[]
): Promise<{ missingTables?: boolean }> {
  if (blockIds.length === 0) return {};
  const headers = await getClientAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/blocos-editor', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'deleteBlocks', blockIds }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    missingTables?: boolean;
  };
  if (res.status === 503 && data.missingTables) {
    return { missingTables: true };
  }
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao excluir blocos.');
  }
  return {};
}

export async function apiImportPagesAndBlocks(
  pages: BlockEditorPage[],
  blocks: BlockEditorBlock[]
): Promise<{ missingTables?: boolean; importedPages?: number; importedBlocks?: number }> {
  const headers = await getClientAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/blocos-editor', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'importPagesAndBlocks', pages, blocks }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    missingTables?: boolean;
    importedPages?: number;
    importedBlocks?: number;
  };
  if (res.status === 503 && data.missingTables) {
    return { missingTables: true };
  }
  if (!res.ok) {
    throw new Error(data.error || 'Erro ao importar blocos.');
  }
  return data;
}
