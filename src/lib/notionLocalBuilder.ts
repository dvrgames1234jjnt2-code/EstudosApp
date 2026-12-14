import { isSupabaseConfigured, supabase } from "./supabase";
import { getClientAuthHeaders } from "./clientAuth";

export type BuilderCategoryKey =
  | "bonus"
  | "faceis"
  | "atencao"
  | "lacuna"
  | "media"
  | "dificil"
  | "ultrahard"
  | "dominada"
  | "treinar"
  | "revisar";

export const CATEGORY_EMOJI_MAP: Record<BuilderCategoryKey, string> = {
  bonus: "🎉",
  faceis: "🟢",
  atencao: "🔵",
  lacuna: "⛳",
  media: "🟠",
  dificil: "🔴",
  ultrahard: "🟣",
  dominada: "🏆",
  treinar: "🧠",
  revisar: "🔁",
};

export interface CasoTreeNode {
  id: string;
  nome: string;
  parentId: string;
  depth: number;
  subcasos: CasoTreeNode[];
}

export interface SaveQuestaoInput {
  id?: string; // se fornecido, atualiza questão existente
  rootBlockId: string;
  targetCasoId: string;
  targetCasoNome: string;
  oldCasoId?: string;
  numero: string;
  topico: string;
  categoria: BuilderCategoryKey;
  enunciadoTexto: string;
  imagensUrls: string[];
  gabaritoTexto: string;
  gabaritoImagensUrls: string[];
}

const ALL_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1FFFF}\u{FE00}-\u{FEFF}][\uFE0F\u20E3]?/gu;

const CATEGORIES_EMOJIS: Record<string, string[]> = {
  bonus: ["🎉", "🥳", "🎊"],
  faceis: ["🟢", "✅", "💚", "🍀"],
  atencao: ["🔵", "💙", "🌀", "🫐"],
  lacuna: ["⛳", "⛳️", "🌱", "🌿", "🪴"],
  media: ["🟡", "💛", "⭐", "🌟", "🟠", "🧡"],
  dificil: ["🔴", "❤️", "💔", "🔥"],
  ultrahard: ["🟣", "💜", "👾", "🫀"],
  dominada: ["🏆"],
  treinar: ["🧠"],
  revisar: ["🔁"],
};

export function cleanBlockId(id: string): string {
  const trimmed = String(id || "").trim();
  if (!trimmed) return "";
  const hashMatch = trimmed.match(
    /#([0-9a-fA-F]{32}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/
  );
  const candidate = hashMatch ? hashMatch[1] : trimmed;
  const uuidMatches = candidate.match(
    /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g
  );
  if (uuidMatches && uuidMatches.length > 0) {
    return uuidMatches[uuidMatches.length - 1].replace(/-/g, "").toLowerCase();
  }
  const hexMatches = candidate.match(/[0-9a-fA-F]{32}/g);
  if (hexMatches && hexMatches.length > 0) {
    return hexMatches[hexMatches.length - 1].toLowerCase();
  }
  return trimmed.replace(/-/g, "").toLowerCase();
}

async function getNotionHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers = await getClientAuthHeaders(extra ?? {});
  if (typeof window !== "undefined") {
    try {
      const token = localStorage.getItem("notion_user_token")?.trim();
      if (token) headers["x-notion-token"] = token;
    } catch {}
  }
  return headers;
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function richTextPlain(rt: Array<{ plain_text?: string; text?: { content?: string } }> = []): string {
  return rt.map((r) => r.plain_text ?? r.text?.content ?? "").join("");
}

function getBlockTitle(block: any): string {
  if (!block) return "";
  return (
    richTextPlain(block.toggle?.rich_text) ||
    richTextPlain(block.heading_1?.rich_text) ||
    richTextPlain(block.heading_2?.rich_text) ||
    richTextPlain(block.heading_3?.rich_text) ||
    richTextPlain(block.callout?.rich_text) ||
    richTextPlain(block.bulleted_list_item?.rich_text) ||
    richTextPlain(block.numbered_list_item?.rich_text) ||
    richTextPlain(block.paragraph?.rich_text) ||
    block.child_page?.title ||
    ""
  );
}

function isNavigableContainerBlock(block: any): boolean {
  if (!block) return false;
  if (block.type === "toggle" || block.type === "child_page") return true;
  return Boolean(
    block.has_children &&
      (block.type === "heading_1" ||
        block.type === "heading_2" ||
        block.type === "heading_3" ||
        block.type === "callout" ||
        block.type === "bulleted_list_item" ||
        block.type === "numbered_list_item")
  );
}

function isWrapperContainer(block: any): boolean {
  return Boolean(
    block &&
      (block.type === "column_list" || block.type === "column" || block.type === "synced_block")
  );
}

function isQuestionBlock(block: any): boolean {
  if (!isNavigableContainerBlock(block)) return false;
  const rawTitle = getBlockTitle(block);
  const emojis = [...rawTitle.matchAll(new RegExp(ALL_EMOJI_RE.source, "gu"))].map((m) => m[0]);
  if (block.icon?.type === "emoji" && block.icon.emoji) {
    emojis.unshift(block.icon.emoji);
  }
  for (const emoji of emojis) {
    for (const catEmojis of Object.values(CATEGORIES_EMOJIS)) {
      if (catEmojis.some((e) => e === emoji || emoji.includes(e) || e.includes(emoji))) {
        return true;
      }
    }
  }
  return false;
}

function buildToggleBlock(id: string, parentId: string, title: string, iconEmoji?: string) {
  return {
    id,
    object: "block",
    type: "toggle",
    has_children: true,
    parent: { type: "block_id", block_id: parentId },
    ...(iconEmoji ? { icon: { type: "emoji", emoji: iconEmoji } } : {}),
    toggle: {
      color: "default",
      rich_text: [
        {
          type: "text",
          plain_text: title,
          text: { content: title, link: null },
        },
      ],
    },
  };
}

function readLocalCache(key: string): any[] | null {
  try {
    if (typeof window !== "undefined") {
      const raw =
        localStorage.getItem(`notion_c_${key}`) || sessionStorage.getItem(`notion_c_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.data)) return parsed.data;
      }
    }
  } catch {}
  return null;
}

function writeLocalCache(key: string, data: any) {
  try {
    if (typeof window !== "undefined") {
      const payload = JSON.stringify({ data, timestamp: Date.now() });
      localStorage.setItem(`notion_c_${key}`, payload);
      sessionStorage.setItem(`notion_c_${key}`, payload);
    }
  } catch {}
}

function removeLocalCache(key: string) {
  try {
    if (typeof window !== "undefined") {
      localStorage.removeItem(`notion_c_${key}`);
      sessionStorage.removeItem(`notion_c_${key}`);
    }
  } catch {}
}

export async function readSupabaseCacheBlocks(blockId: string): Promise<any[] | null> {
  const clean = cleanBlockId(blockId);
  if (!clean) return null;
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from("notion_cache_blocos")
        .select("data_json")
        .eq("block_id", clean)
        .maybeSingle();
      if (!error && data?.data_json) {
        const parsed = typeof data.data_json === "string" ? JSON.parse(data.data_json) : data.data_json;
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
  }
  return readLocalCache(clean);
}

export async function writeSupabaseCacheBlocks(blockId: string, blocks: any[]): Promise<void> {
  const clean = cleanBlockId(blockId);
  if (!clean) return;
  writeLocalCache(clean, blocks);

  if (!isSupabaseConfigured) return;

  const { error } = await supabase.from("notion_cache_blocos").upsert(
    {
      block_id: clean,
      data_json: blocks,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "block_id" }
  );

  if (error) {
    try {
      await fetch("/api/notion/builder", {
        method: "POST",
        headers: await getNotionHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "upsert_cache_blocks",
          blockId: clean,
          blocks,
        }),
      });
    } catch {}
  }
}

export async function invalidateDerivedCaches(rootBlockId: string, questaoId?: string): Promise<void> {
  const cleanRoot = cleanBlockId(rootBlockId);
  const keysToDelete = [`ids_${cleanRoot}`, `det_${cleanRoot}`];
  if (questaoId) {
    keysToDelete.push(`qfull_${cleanBlockId(questaoId)}`);
  }
  for (const k of keysToDelete) {
    removeLocalCache(k);
  }
  if (!isSupabaseConfigured) return;
  try {
    await supabase.from("notion_cache_blocos").delete().in("block_id", keysToDelete);
  } catch {}
}

/**
 * Garante que o cache do bloco raiz exista antes de acrescentar/editar/mover casos,
 * buscando do Notion quando necessário ou preservando casos já existentes em notion_questoes_banco.
 */
async function ensureRootCacheSeeded(
  rootBlockId: string,
  existingCasos?: { id: string; nome: string }[]
): Promise<any[]> {
  const existing = await readSupabaseCacheBlocks(rootBlockId);
  if (existing !== null) return existing;

  const fromNotion = await ensureSubtreeCacheSeeded(rootBlockId);
  if (fromNotion.length > 0) return fromNotion;

  const cleanRoot = cleanBlockId(rootBlockId);
  const seeded: any[] = [];
  const seen = new Set<string>();

  if (existingCasos && existingCasos.length > 0) {
    for (const c of existingCasos) {
      const cClean = cleanBlockId(c.id);
      if (!seen.has(cClean)) {
        seen.add(cClean);
        seeded.push(buildToggleBlock(c.id, rootBlockId, c.nome));
      }
    }
  } else if (isSupabaseConfigured) {
    const { data: rows } = await supabase
      .from("notion_questoes_banco")
      .select("caso_id, caso_nome")
      .or(`bloco_raiz_id.eq.${rootBlockId},bloco_raiz_id.eq.${cleanRoot}`);
    for (const row of rows ?? []) {
      const cid = (row as any).caso_id || (row as any).caso_nome || "geral";
      const cClean = cleanBlockId(cid);
      if (!seen.has(cClean)) {
        seen.add(cClean);
        seeded.push(buildToggleBlock(cid, rootBlockId, (row as any).caso_nome || "Geral"));
      }
    }
  }

  return seeded;
}

/**
 * Faz upload de uma imagem (arquivo ou print colado) para o bucket público `notion-imagens`.
 */
export async function uploadNotionImageFile(file: File | Blob, prefix = "img"): Promise<string> {
  const mime = file.type || "image/png";
  const ext = mime.includes("webp")
    ? "webp"
    : mime.includes("jpeg") || mime.includes("jpg")
    ? "jpg"
    : mime.includes("gif")
    ? "gif"
    : "png";

  const randomPart = Math.random().toString(36).slice(2, 8);
  const filePath = `manual_${prefix}_${Date.now()}_${randomPart}.${ext}`;

  const { error } = await supabase.storage
    .from("notion-imagens")
    .upload(filePath, file, { contentType: mime, upsert: true });

  if (error) {
    throw new Error(`Erro ao enviar imagem: ${error.message}`);
  }

  const { data } = supabase.storage.from("notion-imagens").getPublicUrl(filePath);
  return data.publicUrl;
}

/**
 * Cria um Caso (dentro de um Caderno) ou um Subcaso (dentro de um Caso).
 */
export async function createCasoOrSubcaso(params: {
  rootBlockId: string;
  parentBlockId: string;
  nome: string;
  isRootCaso?: boolean;
  existingCasos?: { id: string; nome: string }[];
}): Promise<{ id: string; nome: string; syncedToNotion: boolean }> {
  const nome = params.nome.trim();
  if (!nome) throw new Error("Informe o nome do caso.");

  let createdId: string | null = null;
  let syncedToNotion = false;

  try {
    const res = await fetch("/api/notion/builder", {
      method: "POST",
      headers: await getNotionHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        action: "create_caso",
        parentBlockId: params.parentBlockId,
        nome,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.syncedToNotion && data?.blockId) {
      createdId = data.blockId;
      syncedToNotion = true;
    }
  } catch {}

  const finalId = createdId || generateUuid();
  const newToggle = buildToggleBlock(finalId, params.parentBlockId, nome);

  const parentBlocks = params.isRootCaso
    ? await ensureRootCacheSeeded(params.rootBlockId, params.existingCasos)
    : await ensureSubtreeCacheSeeded(params.parentBlockId);

  const alreadyExists = parentBlocks.some(
    (b: any) => cleanBlockId(b.id) === cleanBlockId(finalId)
  );
  const updatedParentBlocks = alreadyExists ? parentBlocks : [...parentBlocks, newToggle];

  await writeSupabaseCacheBlocks(params.parentBlockId, updatedParentBlocks);
  await writeSupabaseCacheBlocks(finalId, []);
  await invalidateDerivedCaches(params.rootBlockId);

  return { id: finalId, nome, syncedToNotion };
}

/**
 * Localiza o cacheKey real onde `targetBlockId` está armazenado (inclusive dentro de `column_list` / `column` / `synced_block`).
 */
async function findContainerCacheEntry(
  startParentId: string,
  targetBlockId: string,
  isRootStart: boolean,
  existingSiblings?: { id: string; nome: string }[]
): Promise<{ containerId: string; blocks: any[] }> {
  const targetClean = cleanBlockId(targetBlockId);
  const visited = new Set<string>();

  async function search(parentId: string, depth: number): Promise<{ containerId: string; blocks: any[] } | null> {
    const pClean = cleanBlockId(parentId);
    if (!pClean || visited.has(pClean) || depth > 3) return null;
    visited.add(pClean);

    const blocks =
      depth === 0 && isRootStart
        ? await ensureRootCacheSeeded(parentId, existingSiblings)
        : await ensureSubtreeCacheSeeded(parentId);

    if (blocks.some((b: any) => cleanBlockId(b.id) === targetClean)) {
      return { containerId: parentId, blocks };
    }

    for (const b of blocks) {
      if (isWrapperContainer(b) && b.has_children) {
        const found = await search(b.id, depth + 1);
        if (found) return found;
      }
    }
    return null;
  }

  const found = await search(startParentId, 0);
  if (found) return found;

  let fallbackBlocks = isRootStart
    ? await ensureRootCacheSeeded(startParentId, existingSiblings)
    : await readSupabaseCacheBlocks(startParentId);

  if (fallbackBlocks === null) {
    fallbackBlocks = (existingSiblings ?? []).map((s) =>
      buildToggleBlock(s.id, startParentId, s.nome)
    );
  }
  return { containerId: startParentId, blocks: fallbackBlocks };
}

/**
 * Remove um Caso ou Subcaso do cache estrutural (e suas questões em notion_questoes_banco, se solicitado).
 */
export async function deleteCasoOrSubcaso(params: {
  rootBlockId: string;
  parentBlockId: string;
  casoId: string;
  deleteQuestionsInside?: boolean;
}): Promise<void> {
  const targetClean = cleanBlockId(params.casoId);
  const isRoot = cleanBlockId(params.parentBlockId) === cleanBlockId(params.rootBlockId);
  const { containerId, blocks } = await findContainerCacheEntry(
    params.parentBlockId,
    params.casoId,
    isRoot
  );
  const filtered = blocks.filter((b: any) => cleanBlockId(b.id) !== targetClean);
  await writeSupabaseCacheBlocks(containerId, filtered);

  if (params.deleteQuestionsInside && isSupabaseConfigured) {
    await supabase
      .from("notion_questoes_banco")
      .delete()
      .or(`caso_id.eq.${params.casoId},caso_id.eq.${targetClean}`);
  }

  await invalidateDerivedCaches(params.rootBlockId);
}

function setContainerBlockTitle(block: any, newName: string) {
  const blockType = typeof block?.type === "string" ? block.type : "toggle";
  if (blockType === "child_page") {
    return {
      ...block,
      child_page: {
        ...(block.child_page ?? {}),
        title: newName,
      },
    };
  }
  const rt = [
    {
      type: "text",
      plain_text: newName,
      text: { content: newName, link: null },
    },
  ];
  const existingPayload = block?.[blockType] && typeof block[blockType] === "object" ? block[blockType] : {};
  return {
    ...block,
    [blockType]: {
      ...existingPayload,
      rich_text: rt,
    },
  };
}

async function ensureSubtreeCacheSeeded(blockId: string): Promise<any[]> {
  const cached = await readSupabaseCacheBlocks(blockId);
  if (cached !== null) return cached;
  const clean = cleanBlockId(blockId);
  if (!clean) return [];
  try {
    const res = await fetch(`/api/notion/blocks/${clean}/children?page_size=100`, {
      headers: await getNotionHeaders(),
    });
    if (res.ok) {
      const payload = await res.json().catch(() => ({}));
      if (Array.isArray(payload?.results)) {
        await writeSupabaseCacheBlocks(blockId, payload.results);
        return payload.results;
      }
    }
  } catch {}
  return [];
}

async function unwrapCacheContainers(blocks: any[], depth = 0): Promise<any[]> {
  if (depth > 2) return blocks;
  const out: any[] = [];
  for (const b of blocks) {
    if (isWrapperContainer(b) && b.has_children) {
      const inner = await ensureSubtreeCacheSeeded(b.id);
      const unwrapped = await unwrapCacheContainers(inner, depth + 1);
      out.push(...unwrapped);
    } else {
      out.push(b);
    }
  }
  return out;
}

async function collectSubtreeWithPaths(
  startId: string,
  startName: string
): Promise<Array<{ id: string; relPath: string }>> {
  const result: Array<{ id: string; relPath: string }> = [{ id: startId, relPath: startName }];
  const visited = new Set<string>([cleanBlockId(startId)]);

  async function walk(parentId: string, prefixPath: string, depth: number) {
    if (depth > 5) return;
    const rawChildren = await ensureSubtreeCacheSeeded(parentId);
    const children = await unwrapCacheContainers(rawChildren);
    for (const b of children) {
      if (!isNavigableContainerBlock(b) || isQuestionBlock(b)) continue;
      const bClean = cleanBlockId(b.id);
      if (!bClean || visited.has(bClean)) continue;
      visited.add(bClean);
      const childName = getBlockTitle(b) || "Sem nome";
      const childPath = prefixPath ? `${prefixPath} › ${childName}` : childName;
      result.push({ id: b.id, relPath: childPath });
      await walk(b.id, childPath, depth + 1);
    }
  }

  await walk(startId, startName, 0);
  return result;
}

async function updateQuestoesBancoByCasoIds(
  casoIds: string[],
  patch: Record<string, any>
): Promise<void> {
  if (!isSupabaseConfigured || casoIds.length === 0) return;
  const { error } = await supabase
    .from("notion_questoes_banco")
    .update(patch)
    .in("caso_id", casoIds);

  if (error) {
    try {
      await fetch("/api/notion/builder", {
        method: "POST",
        headers: await getNotionHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "update_questoes_banco",
          casoIds,
          patch,
        }),
      });
    } catch {}
  }
}

/**
 * Renomeia um Caso ou Subcaso no Notion (quando configurado), no cache estrutural
 * e nas questões vinculadas em `notion_questoes_banco`.
 */
export async function renameCasoOrSubcaso(params: {
  rootBlockId: string;
  parentBlockId: string;
  casoId: string;
  novoNome: string;
  parentPathPrefix?: string;
  existingSiblings?: { id: string; nome: string }[];
}): Promise<{ nome: string; syncedToNotion: boolean }> {
  const novoNome = params.novoNome.trim();
  if (!novoNome) throw new Error("Informe o novo nome.");

  let syncedToNotion = false;
  try {
    const res = await fetch("/api/notion/builder", {
      method: "POST",
      headers: await getNotionHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        action: "rename_block",
        blockId: params.casoId,
        nome: novoNome,
      }),
    });
    const data = await res.json().catch(() => ({}));
    syncedToNotion = Boolean(data?.syncedToNotion);
  } catch {}

  const targetClean = cleanBlockId(params.casoId);
  const isRootCaso = cleanBlockId(params.parentBlockId) === cleanBlockId(params.rootBlockId);

  const { containerId, blocks: parentBlocks } = await findContainerCacheEntry(
    params.parentBlockId,
    params.casoId,
    isRootCaso,
    params.existingSiblings
  );

  const foundIdx = parentBlocks.findIndex((b: any) => cleanBlockId(b.id) === targetClean);
  const nextParentBlocks =
    foundIdx >= 0
      ? parentBlocks.map((b: any, i: number) => (i === foundIdx ? setContainerBlockTitle(b, novoNome) : b))
      : [...parentBlocks, buildToggleBlock(params.casoId, containerId, novoNome)];

  await writeSupabaseCacheBlocks(containerId, nextParentBlocks);

  const subtree = await collectSubtreeWithPaths(params.casoId, novoNome);
  const prefix = params.parentPathPrefix?.trim();
  const nowIso = new Date().toISOString();
  for (const node of subtree) {
    const nodeClean = cleanBlockId(node.id);
    const fullCasoNome = prefix ? `${prefix} › ${node.relPath}` : node.relPath;
    await updateQuestoesBancoByCasoIds([node.id, nodeClean], {
      caso_nome: fullCasoNome,
      updated_at: nowIso,
    });
  }

  await invalidateDerivedCaches(params.rootBlockId);

  return { nome: novoNome, syncedToNotion };
}

/**
 * Move um Caso ou Subcaso para a raiz de outro Caderno ou para dentro de outro Caso/Subcaso.
 */
export async function moveCasoOrSubcaso(params: {
  fromRootBlockId: string;
  fromParentBlockId: string;
  casoId: string;
  casoNome: string;
  toRootBlockId: string;
  toParentId: string;
  toParentPath?: string;
  fromExistingSiblings?: { id: string; nome: string }[];
  toExistingCasos?: { id: string; nome: string }[];
}): Promise<void> {
  const {
    fromRootBlockId,
    fromParentBlockId,
    casoId,
    casoNome,
    toRootBlockId,
    toParentId,
    toParentPath,
    fromExistingSiblings,
    toExistingCasos,
  } = params;

  const targetClean = cleanBlockId(casoId);
  const fromParentClean = cleanBlockId(fromParentBlockId);
  const toParentClean = cleanBlockId(toParentId);

  if (!toParentClean || fromParentClean === toParentClean) return;
  if (toParentClean === targetClean) {
    throw new Error("Não é possível mover um caso para dentro dele mesmo.");
  }

  // Garante que o cache dos filhos do caso movido exista e impede mover para um descendente
  const subtree = await collectSubtreeWithPaths(casoId, casoNome);
  if (subtree.some((n) => cleanBlockId(n.id) === toParentClean)) {
    throw new Error("Não é possível mover um caso para dentro de um subcaso que pertence a ele.");
  }

  const fromIsRoot = fromParentClean === cleanBlockId(fromRootBlockId);
  const { containerId: actualFromContainerId, blocks: fromBlocks } = await findContainerCacheEntry(
    fromParentBlockId,
    casoId,
    fromIsRoot,
    fromExistingSiblings
  );

  const movedBlock =
    fromBlocks.find((b: any) => cleanBlockId(b.id) === targetClean) ??
    buildToggleBlock(casoId, toParentId, casoNome);

  await writeSupabaseCacheBlocks(
    actualFromContainerId,
    fromBlocks.filter((b: any) => cleanBlockId(b.id) !== targetClean)
  );

  const toIsRoot = toParentClean === cleanBlockId(toRootBlockId);
  const toBlocks = toIsRoot
    ? await ensureRootCacheSeeded(toRootBlockId, toExistingCasos)
    : await ensureSubtreeCacheSeeded(toParentId);

  const updatedMovedBlock = {
    ...movedBlock,
    parent: { type: "block_id", block_id: toParentId },
  };

  if (!toBlocks.some((b: any) => cleanBlockId(b.id) === targetClean)) {
    await writeSupabaseCacheBlocks(toParentId, [...toBlocks, updatedMovedBlock]);
  }

  // Atualiza bloco_raiz_id e caso_nome de todas as questões dentro do caso e seus subcasos
  const prefix = toParentPath?.trim();
  const nowIso = new Date().toISOString();
  for (const node of subtree) {
    const nodeClean = cleanBlockId(node.id);
    const fullCasoNome = prefix ? `${prefix} › ${node.relPath}` : node.relPath;
    await updateQuestoesBancoByCasoIds([node.id, nodeClean], {
      bloco_raiz_id: toRootBlockId,
      caso_nome: fullCasoNome,
      updated_at: nowIso,
    });
  }

  try {
    if (typeof window !== "undefined") {
      for (const orderKey of [
        `notion_casos_order_${fromParentBlockId}`,
        `notion_subcasos_order_${fromParentBlockId}`,
        `notion_casos_order_${actualFromContainerId}`,
        `notion_subcasos_order_${actualFromContainerId}`,
      ]) {
        const raw = localStorage.getItem(orderKey);
        if (raw) {
          const parsed: string[] = JSON.parse(raw);
          localStorage.setItem(
            orderKey,
            JSON.stringify(parsed.filter((id) => cleanBlockId(id) !== targetClean))
          );
        }
      }
    }
  } catch {}

  await invalidateDerivedCaches(fromRootBlockId);
  if (cleanBlockId(toRootBlockId) !== cleanBlockId(fromRootBlockId)) {
    await invalidateDerivedCaches(toRootBlockId);
  }
}

/**
 * Cria ou atualiza uma Questão completa (título/número, tópico, categoria, texto escrito,
 * imagens da pergunta, gabarito escrito e imagens da resposta) dentro de um Caso ou Subcaso.
 */
export async function saveQuestaoToCaso(input: SaveQuestaoInput): Promise<{
  id: string;
  syncedToNotion: boolean;
}> {
  const isEditing = Boolean(input.id);
  const emoji = CATEGORY_EMOJI_MAP[input.categoria] || "🟢";
  const numeroClean = input.numero.trim();
  const topicoClean = input.topico.trim();
  const titleParts = [emoji, numeroClean, topicoClean].filter(Boolean);
  const toggleTitle = titleParts.join(" ");

  let finalId = input.id || "";
  let syncedToNotion = false;

  if (!isEditing) {
    try {
      const res = await fetch("/api/notion/builder", {
        method: "POST",
        headers: await getNotionHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action: "create_questao",
          parentBlockId: input.targetCasoId,
          title: toggleTitle,
          enunciadoTexto: input.enunciadoTexto,
          imagensUrls: input.imagensUrls,
          gabaritoTexto: input.gabaritoTexto,
          gabaritoImagensUrls: input.gabaritoImagensUrls,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.syncedToNotion && data?.blockId) {
        finalId = data.blockId;
        syncedToNotion = true;
      }
    } catch {}
  }

  if (!finalId) {
    finalId = generateUuid();
  }

  const nowIso = new Date().toISOString();

  // 1. Upsert completo na tabela estruturada notion_questoes_banco
  if (isSupabaseConfigured) {
    const { error } = await supabase.from("notion_questoes_banco").upsert(
      {
        id: finalId,
        bloco_raiz_id: input.rootBlockId,
        caso_id: input.targetCasoId,
        caso_nome: input.targetCasoNome,
        numero: numeroClean || "1",
        topico: topicoClean,
        categoria: input.categoria,
        enunciado_texto: input.enunciadoTexto.trim() || null,
        imagens_urls: input.imagensUrls.filter((u) => u && u.trim() !== ""),
        gabarito_texto: input.gabaritoTexto.trim() || null,
        gabarito_imagens_urls: input.gabaritoImagensUrls.filter((u) => u && u.trim() !== ""),
        notion_last_edited_time: syncedToNotion ? nowIso : "local",
        updated_at: nowIso,
      },
      { onConflict: "id" }
    );

    if (error) {
      throw new Error(`Erro ao salvar questão: ${error.message}`);
    }
  }

  // 2. Se moveu de outro caso durante edição, remove do cache do caso antigo
  const targetClean = cleanBlockId(input.targetCasoId);
  const oldClean = input.oldCasoId ? cleanBlockId(input.oldCasoId) : null;
  if (oldClean && oldClean !== targetClean) {
    const oldParentBlocks = await readSupabaseCacheBlocks(input.oldCasoId!);
    if (oldParentBlocks) {
      const cleaned = oldParentBlocks.filter((b: any) => cleanBlockId(b.id) !== cleanBlockId(finalId));
      await writeSupabaseCacheBlocks(input.oldCasoId!, cleaned);
    }
  }

  // 3. Atualiza/adiciona no cache do caso destino (para manter consistência caso cache exista)
  const targetParentBlocks = await ensureSubtreeCacheSeeded(input.targetCasoId);
  const qBlock = buildToggleBlock(finalId, input.targetCasoId, toggleTitle, emoji);
  const idx = targetParentBlocks.findIndex((b: any) => cleanBlockId(b.id) === cleanBlockId(finalId));
  const nextParentBlocks =
    idx >= 0
      ? targetParentBlocks.map((b: any, i: number) => (i === idx ? qBlock : b))
      : [...targetParentBlocks, qBlock];
  await writeSupabaseCacheBlocks(input.targetCasoId, nextParentBlocks);

  await invalidateDerivedCaches(input.rootBlockId, finalId);

  return { id: finalId, syncedToNotion };
}

/**
 * Move ("joga") uma questão existente para dentro de outro Caso ou Subcaso.
 */
export async function moveQuestaoToCaso(params: {
  fromRootBlockId?: string;
  rootBlockId: string;
  questao: {
    id: string;
    numero: string;
    topic: string;
    categoryKey: BuilderCategoryKey;
    enunciadoTexto?: string;
    imageUrls: string[];
    resposta?: string;
    respostaImageUrls: string[];
  };
  fromCasoId: string;
  toCasoId: string;
  toCasoNome: string;
}): Promise<void> {
  const { fromRootBlockId, rootBlockId, questao, fromCasoId, toCasoId, toCasoNome } = params;
  if (cleanBlockId(fromCasoId) === cleanBlockId(toCasoId)) return;

  const qClean = cleanBlockId(questao.id);

  let enunciadoTexto = questao.enunciadoTexto || "";
  let imagensUrls = questao.imageUrls || [];
  let gabaritoTexto = questao.resposta || "";
  let gabaritoImagensUrls = questao.respostaImageUrls || [];
  let existingEditTime = "local";
  let existingRow: any = null;

  if (isSupabaseConfigured) {
    const { data } = await supabase
      .from("notion_questoes_banco")
      .select("*")
      .or(`id.eq.${questao.id},id.eq.${qClean}`)
      .maybeSingle();
    existingRow = data;

    if (existingRow) {
      enunciadoTexto = existingRow.enunciado_texto || enunciadoTexto;
      imagensUrls = Array.isArray(existingRow.imagens_urls) && existingRow.imagens_urls.length > 0
        ? existingRow.imagens_urls
        : imagensUrls;
      gabaritoTexto = existingRow.gabarito_texto || gabaritoTexto;
      gabaritoImagensUrls = Array.isArray(existingRow.gabarito_imagens_urls) && existingRow.gabarito_imagens_urls.length > 0
        ? existingRow.gabarito_imagens_urls
        : gabaritoImagensUrls;
      if (existingRow.notion_last_edited_time) {
        existingEditTime = existingRow.notion_last_edited_time;
      }
    } else {
      const qfull = await supabase
        .from("notion_cache_blocos")
        .select("data_json")
        .eq("block_id", `qfull_${qClean}`)
        .maybeSingle();
      if (qfull.data?.data_json) {
        const parsed = typeof qfull.data.data_json === "string"
          ? JSON.parse(qfull.data.data_json)
          : qfull.data.data_json;
        if (Array.isArray(parsed?.imgs) && imagensUrls.length === 0) imagensUrls = parsed.imgs;
        if (Array.isArray(parsed?.rImgs) && gabaritoImagensUrls.length === 0) gabaritoImagensUrls = parsed.rImgs;
        if (parsed?.textResp && !gabaritoTexto) gabaritoTexto = parsed.textResp;
        if (parsed?.textEnunciado && !enunciadoTexto) enunciadoTexto = parsed.textEnunciado;
      }
    }

    const nowIso = new Date().toISOString();
    const { error } = await supabase.from("notion_questoes_banco").upsert(
      {
        id: existingRow?.id || questao.id,
        bloco_raiz_id: rootBlockId,
        caso_id: toCasoId,
        caso_nome: toCasoNome,
        numero: questao.numero || existingRow?.numero || "1",
        topico: questao.topic ?? existingRow?.topico ?? "",
        categoria: questao.categoryKey || existingRow?.categoria || "media",
        enunciado_texto: enunciadoTexto || null,
        imagens_urls: imagensUrls,
        gabarito_texto: gabaritoTexto || null,
        gabarito_imagens_urls: gabaritoImagensUrls,
        notion_last_edited_time: existingEditTime,
        updated_at: nowIso,
      },
      { onConflict: "id" }
    );

    if (error) {
      throw new Error(`Erro ao mover questão: ${error.message}`);
    }
  }

  // Atualiza cache do caso de origem e destino
  const fromBlocks = await ensureSubtreeCacheSeeded(fromCasoId);
  let movedBlock: any = null;
  if (fromBlocks.length > 0) {
    movedBlock = fromBlocks.find((b: any) => cleanBlockId(b.id) === qClean) ?? null;
    await writeSupabaseCacheBlocks(
      fromCasoId,
      fromBlocks.filter((b: any) => cleanBlockId(b.id) !== qClean)
    );
  }

  const toBlocks = await ensureSubtreeCacheSeeded(toCasoId);
  const emoji = CATEGORY_EMOJI_MAP[questao.categoryKey] || "🟢";
  const title = [emoji, questao.numero, questao.topic].filter(Boolean).join(" ");
  const blockToInsert = movedBlock
    ? { ...movedBlock, parent: { type: "block_id", block_id: toCasoId } }
    : buildToggleBlock(questao.id, toCasoId, title, emoji);

  if (!toBlocks.some((b: any) => cleanBlockId(b.id) === qClean)) {
    await writeSupabaseCacheBlocks(toCasoId, [...toBlocks, blockToInsert]);
  }

  await invalidateDerivedCaches(rootBlockId, questao.id);
  if (fromRootBlockId && cleanBlockId(fromRootBlockId) !== cleanBlockId(rootBlockId)) {
    await invalidateDerivedCaches(fromRootBlockId, questao.id);
  }
}

/**
 * Exclui uma questão do banco e do cache do caso pai.
 */
export async function deleteQuestaoFromCaso(params: {
  rootBlockId: string;
  parentCasoId: string;
  questaoId: string;
}): Promise<void> {
  const qClean = cleanBlockId(params.questaoId);
  if (isSupabaseConfigured) {
    await supabase
      .from("notion_questoes_banco")
      .delete()
      .or(`id.eq.${params.questaoId},id.eq.${qClean}`);
  }

  const parentBlocks = await readSupabaseCacheBlocks(params.parentCasoId);
  if (parentBlocks) {
    await writeSupabaseCacheBlocks(
      params.parentCasoId,
      parentBlocks.filter((b: any) => cleanBlockId(b.id) !== qClean)
    );
  } else {
    const rootBlocks = await readSupabaseCacheBlocks(params.rootBlockId);
    if (rootBlocks) {
      for (const casoBlock of rootBlocks) {
        const cBlocks = await readSupabaseCacheBlocks(casoBlock.id);
        if (cBlocks && cBlocks.some((b: any) => cleanBlockId(b.id) === qClean)) {
          await writeSupabaseCacheBlocks(
            casoBlock.id,
            cBlocks.filter((b: any) => cleanBlockId(b.id) !== qClean)
          );
        }
      }
    }
  }

  await invalidateDerivedCaches(params.rootBlockId, params.questaoId);
}

/**
 * Carrega a árvore de Casos e Subcasos de um Caderno para os seletores dos modais.
 */
export async function fetchCadernoCasoTree(rootBlockId: string): Promise<CasoTreeNode[]> {
  const cleanRoot = cleanBlockId(rootBlockId);
  const visited = new Set<string>();

  async function walk(parentId: string, depth: number): Promise<CasoTreeNode[]> {
    if (depth > 3) return [];
    let rawBlocks = await readSupabaseCacheBlocks(parentId);
    if (rawBlocks === null && depth === 0) {
      rawBlocks = await ensureSubtreeCacheSeeded(parentId);
    }
    if (!rawBlocks) return [];

    const blocks = await unwrapCacheContainers(rawBlocks);
    const nodes: CasoTreeNode[] = [];
    for (const b of blocks) {
      if (!isNavigableContainerBlock(b)) continue;
      if (isQuestionBlock(b)) continue;
      const bClean = cleanBlockId(b.id);
      if (!bClean || visited.has(bClean)) continue;
      visited.add(bClean);
      const nome = getBlockTitle(b) || "Sem nome";
      const subcasos = await walk(b.id, depth + 1);
      nodes.push({
        id: b.id,
        nome,
        parentId,
        depth,
        subcasos,
      });
    }
    return nodes;
  }

  const tree = await walk(rootBlockId, 0);

  if (!isSupabaseConfigured) return tree;

  // Mescla quaisquer casos que existam apenas em notion_questoes_banco e não estejam na árvore
  const knownIds = new Set<string>();
  const collectIds = (list: CasoTreeNode[]) => {
    for (const n of list) {
      knownIds.add(cleanBlockId(n.id));
      collectIds(n.subcasos);
    }
  };
  collectIds(tree);

  const { data: rows } = await supabase
    .from("notion_questoes_banco")
    .select("caso_id, caso_nome")
    .or(`bloco_raiz_id.eq.${rootBlockId},bloco_raiz_id.eq.${cleanRoot}`);

  for (const r of rows ?? []) {
    const cid = (r as any).caso_id;
    if (!cid) continue;
    const cClean = cleanBlockId(cid);
    if (!knownIds.has(cClean)) {
      knownIds.add(cClean);
      tree.push({
        id: cid,
        nome: (r as any).caso_nome || "Geral",
        parentId: rootBlockId,
        depth: 0,
        subcasos: [],
      });
    }
  }

  return tree;
}
