import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface NotionRespostaRecord {
  id?: string | number | null;
  user_id: string;
  questao_id: string;
  resposta_usuario: string | null;
  correto: string;
  data: string;
  horario: string;
  status: string | null;
  classificacao?: string | null;
  created_at?: string;
}

interface NotionRespostasStore {
  byUser: Record<string, NotionRespostaRecord[]>;
}

const getLocalDataDir = () =>
  path.join(/*turbopackIgnore: true*/ process.cwd(), '.data');
const getLocalStoreFile = () =>
  path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'notion-respostas.json');
const getTmpStoreFile = () =>
  path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'simuladosbb-notion-respostas.json');

const globalForNotionRespostas = globalThis as typeof globalThis & {
  __notionRespostasStore?: NotionRespostasStore;
  __notionRespostasWriteChain?: Promise<void>;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeNotionQuestaoId(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .replace(/-/g, '')
    .toLowerCase();
}

function sanitizeUserId(raw?: string | null): string {
  const s = String(raw ?? '').trim();
  if (!s || s === 'local-guest') return 'guest';
  return s;
}

function getServerSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes('placeholder')) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: string }).message ?? '').toLowerCase();
  const code = String((err as { code?: string }).code ?? '');
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

async function readStoreFile(targetPath: string): Promise<NotionRespostasStore | null> {
  try {
    const raw = await fs.readFile(/*turbopackIgnore: true*/ targetPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<NotionRespostasStore>;
    if (parsed && typeof parsed.byUser === 'object' && parsed.byUser) {
      return { byUser: parsed.byUser };
    }
  } catch {
    // file missing or unreadable
  }
  return null;
}

async function readStore(): Promise<NotionRespostasStore> {
  if (globalForNotionRespostas.__notionRespostasStore) {
    return globalForNotionRespostas.__notionRespostasStore;
  }

  const fromLocal = process.env.VERCEL
    ? null
    : await readStoreFile(getLocalStoreFile());
  if (fromLocal) {
    globalForNotionRespostas.__notionRespostasStore = fromLocal;
    return fromLocal;
  }

  const fromTmp = await readStoreFile(getTmpStoreFile());
  if (fromTmp) {
    globalForNotionRespostas.__notionRespostasStore = fromTmp;
    return fromTmp;
  }

  const empty: NotionRespostasStore = { byUser: {} };
  globalForNotionRespostas.__notionRespostasStore = empty;
  return empty;
}

async function writeStore(store: NotionRespostasStore): Promise<void> {
  globalForNotionRespostas.__notionRespostasStore = store;
  const payload = JSON.stringify(store, null, 2);

  const prevChain = globalForNotionRespostas.__notionRespostasWriteChain ?? Promise.resolve();
  const nextChain = prevChain
    .catch(() => {})
    .then(async () => {
      if (!process.env.VERCEL) {
        try {
          await fs.mkdir(/*turbopackIgnore: true*/ getLocalDataDir(), { recursive: true });
          await fs.writeFile(/*turbopackIgnore: true*/ getLocalStoreFile(), payload, 'utf8');
          return;
        } catch {
          // fall back to tmpdir below
        }
      }
      try {
        await fs.writeFile(/*turbopackIgnore: true*/ getTmpStoreFile(), payload, 'utf8');
      } catch {
        // ignore fs errors on read-only environments
      }
    });

  globalForNotionRespostas.__notionRespostasWriteChain = nextChain;
  await nextChain;
}

function buildRowSignature(row: NotionRespostaRecord): string {
  const cleanQid = normalizeNotionQuestaoId(row.questao_id);
  const dateStr = String(row.data ?? '').trim().slice(0, 10);
  const timeStr = String(row.horario ?? '').trim().slice(0, 8);
  const statusStr = String(row.status ?? row.correto ?? '').trim().toLowerCase();
  return `${cleanQid}|${dateStr}|${timeStr}|${statusStr}`;
}

function sortRowsDesc(rows: NotionRespostaRecord[]): NotionRespostaRecord[] {
  return [...rows].sort((a, b) => {
    const keyA = `${a.data || ''}T${(a.horario || '00:00:00').slice(0, 8)}`;
    const keyB = `${b.data || ''}T${(b.horario || '00:00:00').slice(0, 8)}`;
    if (keyA !== keyB) return keyB.localeCompare(keyA);
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });
}

function mergeAndDedupeRows(
  primaryRows: NotionRespostaRecord[],
  secondaryRows: NotionRespostaRecord[]
): NotionRespostaRecord[] {
  const byId = new Map<string, NotionRespostaRecord>();
  const bySig = new Map<string, NotionRespostaRecord>();
  const out: NotionRespostaRecord[] = [];

  const addRow = (row: NotionRespostaRecord) => {
    if (!row.questao_id) return;
    const idKey = row.id !== undefined && row.id !== null && String(row.id).trim() !== ''
      ? String(row.id).trim()
      : null;
    const sigKey = buildRowSignature(row);

    const existing = (idKey ? byId.get(idKey) : undefined) ?? bySig.get(sigKey);
    if (existing) {
      // Enrich missing fields such as classificacao or id
      if (!existing.classificacao && row.classificacao) {
        existing.classificacao = row.classificacao;
      }
      if (!existing.id && row.id) {
        existing.id = row.id;
      }
      if (idKey && !byId.has(idKey)) byId.set(idKey, existing);
      return;
    }

    const copy: NotionRespostaRecord = { ...row };
    out.push(copy);
    if (idKey) byId.set(idKey, copy);
    bySig.set(sigKey, copy);
  };

  for (const r of primaryRows) addRow(r);
  for (const r of secondaryRows) addRow(r);

  return sortRowsDesc(out);
}

function sanitizeRow(raw: Partial<NotionRespostaRecord>, userId: string): NotionRespostaRecord | null {
  const qid = String(raw.questao_id ?? '').trim();
  if (!qid) return null;

  const now = new Date();
  const data = String(raw.data ?? '').trim().slice(0, 10) || getLocalDateKey();
  const horario = String(raw.horario ?? '').trim().slice(0, 8) || now.toTimeString().slice(0, 8);

  return {
    id: raw.id ?? undefined,
    user_id: userId,
    questao_id: qid,
    resposta_usuario: raw.resposta_usuario !== undefined ? (raw.resposta_usuario ? String(raw.resposta_usuario) : null) : null,
    correto: String(raw.correto ?? 'Não'),
    data,
    horario,
    status: raw.status !== undefined ? (raw.status ? String(raw.status) : null) : null,
    classificacao: raw.classificacao ? String(raw.classificacao) : null,
    created_at: raw.created_at ? String(raw.created_at) : now.toISOString(),
  };
}

async function fetchSupabaseRowsForUser(userId: string): Promise<NotionRespostaRecord[]> {
  const sb = getServerSupabase();
  if (!sb || !UUID_RE.test(userId)) return [];

  try {
    const { data, error } = await sb
      .from('notion_respostas')
      .select('id, user_id, questao_id, correto, status, resposta_usuario, data, horario, classificacao, created_at')
      .eq('user_id', userId)
      .order('data', { ascending: false })
      .order('horario', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingColumnError(error)) {
        const fallback = await sb
          .from('notion_respostas')
          .select('id, user_id, questao_id, correto, status, resposta_usuario, data, horario, created_at')
          .eq('user_id', userId)
          .order('data', { ascending: false })
          .order('horario', { ascending: false })
          .order('created_at', { ascending: false });

        if (!fallback.error && Array.isArray(fallback.data)) {
          return fallback.data.map((r) => ({
            ...(r as NotionRespostaRecord),
            classificacao: null,
          }));
        }
      }
      return [];
    }

    return Array.isArray(data) ? (data as NotionRespostaRecord[]) : [];
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = sanitizeUserId(searchParams.get('userId') ?? searchParams.get('user_id'));
  const questaoId = searchParams.get('questaoId') ?? searchParams.get('questao_id');

  const store = await readStore();
  const fileRows = Array.isArray(store.byUser[userId]) ? store.byUser[userId] : [];
  const sbRows = await fetchSupabaseRowsForUser(userId);

  let merged = mergeAndDedupeRows(sbRows, fileRows);

  if (questaoId) {
    const cleanTarget = normalizeNotionQuestaoId(questaoId);
    merged = merged.filter((r) => normalizeNotionQuestaoId(r.questao_id) === cleanTarget);
  }

  return NextResponse.json({
    ok: true,
    userId,
    rows: merged,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      userId?: string;
      mirrorOnly?: boolean;
      attempts?: Partial<NotionRespostaRecord>[];
    } & Partial<NotionRespostaRecord>;

    const userId = sanitizeUserId(body.userId ?? body.user_id);
    const mirrorOnly = Boolean(body.mirrorOnly);
    const rawItems = Array.isArray(body.attempts) ? body.attempts : [body];

    const sanitized: NotionRespostaRecord[] = [];
    for (const item of rawItems) {
      const row = sanitizeRow(item, userId);
      if (row) sanitized.push(row);
    }

    if (sanitized.length === 0) {
      return NextResponse.json({ ok: false, error: 'Nenhum registro válido informado.' }, { status: 400 });
    }

    const store = await readStore();
    const existingFileRows = Array.isArray(store.byUser[userId]) ? store.byUser[userId] : [];
    const existingSigs = new Set(existingFileRows.map(buildRowSignature));
    const toInsertRemote = sanitized.filter((r) => !existingSigs.has(buildRowSignature(r)));

    let savedTo: 'supabase' | 'supabase_partial' | 'server' = 'server';

    if (!mirrorOnly && UUID_RE.test(userId) && toInsertRemote.length > 0) {
      const sb = getServerSupabase();
      if (sb) {
        try {
          // Check existing rows in Supabase to avoid duplicates when flushing offline cache
          const existingSb = await fetchSupabaseRowsForUser(userId);
          const existingSbSigs = new Set(existingSb.map(buildRowSignature));
          const remoteRows = toInsertRemote.filter((r) => !existingSbSigs.has(buildRowSignature(r)));

          if (remoteRows.length > 0) {
            const payloadWithClass = remoteRows.map((r) => ({
              user_id: userId,
              questao_id: r.questao_id,
              resposta_usuario: r.resposta_usuario,
              correto: r.correto,
              data: r.data,
              horario: r.horario,
              status: r.status,
              classificacao: r.classificacao ?? null,
            }));

            const primary = await sb
              .from('notion_respostas')
              .insert(payloadWithClass)
              .select('id, questao_id, data, horario, status, classificacao');

            if (primary.error) {
              if (isMissingColumnError(primary.error)) {
                const legacyPayload = remoteRows.map((r) => ({
                  user_id: userId,
                  questao_id: r.questao_id,
                  resposta_usuario: r.resposta_usuario,
                  correto: r.correto,
                  data: r.data,
                  horario: r.horario,
                  status: r.status,
                }));
                const retry = await sb.from('notion_respostas').insert(legacyPayload);
                if (!retry.error) {
                  savedTo = 'supabase_partial';
                }
              }
            } else {
              savedTo = 'supabase';
              if (Array.isArray(primary.data)) {
                for (let i = 0; i < primary.data.length && i < remoteRows.length; i++) {
                  const insertedId = (primary.data[i] as { id?: string })?.id;
                  if (insertedId) remoteRows[i].id = insertedId;
                }
              }
            }
          } else {
            savedTo = 'supabase';
          }
        } catch {
          // fallback cleanly to server file store
        }
      }
    }

    const updatedUserRows = mergeAndDedupeRows(sanitized, existingFileRows);
    store.byUser[userId] = updatedUserRows;
    await writeStore(store);

    return NextResponse.json({
      ok: true,
      savedTo,
      userId,
      rows: updatedUserRows,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erro ao processar registro.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
