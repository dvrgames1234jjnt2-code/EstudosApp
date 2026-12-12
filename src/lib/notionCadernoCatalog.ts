export interface KnownCadernoMeta {
  nome: string;
  materia: string;
  ordem: number;
}

export interface CadernoBlockLike {
  id: string;
  block_id: string;
  nome: string;
  descricao?: string;
  materia?: string;
  created_at: string;
  ordem?: number;
}

export const KNOWN_CADERNO_CATALOG: Record<string, KnownCadernoMeta> = {
  "3e8dd6cc1a6680598dc5de1b2cd35d12": { nome: "Sistema Financeiro Nacional (SFN)", materia: "Conhecimentos Bancários", ordem: 1 },
  "3f2dd6cc1a66809eafdcdb0a041b9558": { nome: "Mercado de Capitais e Fundos", materia: "Conhecimentos Bancários", ordem: 2 },
  "265dd6cc1a6680ca8400f3cb866f40ba": { nome: "Juros Simples", materia: "Matemática Financeira", ordem: 3 },
  "26cdd6cc1a66808cb358f0daa7773157": { nome: "Juros Compostos", materia: "Matemática Financeira", ordem: 4 },
  "23cdd6cc1a6680a6a005dfb3b06026de": { nome: "Taxas Equivalentes e Nominais", materia: "Matemática Financeira", ordem: 5 },
  "22bdd6cc1a668016a84edb1f3c08b209": { nome: "Descontos", materia: "Matemática Financeira", ordem: 6 },
  "2fadd6cc1a6680aa9acedd0c91c09a3d": { nome: "Sistemas de Amortização (SAC/Price)", materia: "Matemática Financeira", ordem: 7 },
  "2eddd6cc1a6680ef9922c85f968ae91e": { nome: "Equivalência de Capitais", materia: "Matemática Financeira", ordem: 8 },
  "347dd6cc1a6680cda254f73ce5c34969": { nome: "Séries de Pagamentos / Rendas", materia: "Matemática Financeira", ordem: 9 },
  "2c5dd6cc1a6680f2ac31cf390b983515": { nome: "Taxa Real e Aparente", materia: "Matemática Financeira", ordem: 10 },
  "3d4dd6cc1a668001a961d26cc70d64e9": { nome: "Matemática Básica e Aritmética", materia: "Matemática", ordem: 11 },
  "3e5dd6cc1a66806f8e75d686dcbbb9c5": { nome: "Porcentagem", materia: "Matemática", ordem: 12 },
  "3d8dd6cc1a66808eb1ebccf48162167f": { nome: "Regra de 3 e Razão", materia: "Matemática", ordem: 13 },
  "3f8dd6cc1a668032898ac0a85c400db7": { nome: "Lógica Proposicional", materia: "Matemática", ordem: 14 },
  "3f6dd6cc1a6680e7b91ff57c045ea43b": { nome: "Exponencial e Logaritmos", materia: "Matemática", ordem: 15 },
  "3eedd6cc1a6680eabb10f96626a6892b": { nome: "Funções", materia: "Matemática", ordem: 16 },
  "3ecdd6cc1a6680b69a32c0554d7e3414": { nome: "Funções e Gráficos", materia: "Matemática", ordem: 17 },
  "3f8dd6cc1a6680ecba79cff8f6b4a714": { nome: "Análise Combinatória", materia: "Matemática", ordem: 18 },
  "3f8dd6cc1a66809e955cc7088af0083f": { nome: "Conjuntos", materia: "Matemática", ordem: 19 },
  "3f8dd6cc1a6680d1bfc4f813404e1826": { nome: "Matrizes e Determinantes", materia: "Matemática", ordem: 20 },
  "3f8dd6cc1a6680b99566e4a9363680a0": { nome: "Médias e Estatística", materia: "Matemática", ordem: 21 },
  "3c0dd6cc1a6680ac961fed9fe2fba723": { nome: "Geometria Plana", materia: "Matemática", ordem: 22 },
  "3ffdd6cc1a6680108ad2ea85089f3200": { nome: "Probabilidade", materia: "Matemática", ordem: 23 },
  "3e8dd6cc1a668038ba2ad526be7bb780": { nome: "Progressões e Sequências", materia: "Matemática", ordem: 24 },
  "3ebdd6cc1a668087ae18c8f703ce5919": { nome: "Equações e Sistemas", materia: "Matemática", ordem: 25 },
  "3e8dd6cc1a6680f39e10c1ed5f6b1dcd": { nome: "Caderno Complementar", materia: "Matemática", ordem: 26 },
};

export function cleanCadernoId(rawInput?: string | null): string {
  const trimmed = String(rawInput ?? "").trim();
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

export function formatCanonicalCadernoUuid(rawId?: string | null): string {
  const clean = cleanCadernoId(rawId);
  if (/^[0-9a-f]{32}$/.test(clean)) {
    return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
  }
  return String(rawId ?? "").trim();
}

export interface DetCacheEntryLike {
  block_id?: string;
  data_json?: unknown;
  updated_at?: string;
}

export interface CadernoMetaOverrideLike {
  nome?: string;
  materia?: string | null;
  descricao?: string | null;
}

export interface CadernoDbRowLike {
  id?: string | null;
  block_id?: string | null;
  nome?: string | null;
  descricao?: string | null;
  materia?: string | null;
  ordem?: number | null;
  created_at?: string | null;
}

export function mergeCadernoSources(params: {
  dbRows?: CadernoDbRowLike[];
  localFallbackRows?: CadernoBlockLike[];
  detCacheEntries?: DetCacheEntryLike[];
  remoteMetaMap?: Map<string, CadernoMetaOverrideLike>;
  questionRootIds?: string[];
  deletedCleanIds?: Set<string>;
}): CadernoBlockLike[] {
  const {
    dbRows = [],
    localFallbackRows = [],
    detCacheEntries = [],
    remoteMetaMap,
    questionRootIds = [],
    deletedCleanIds = new Set<string>(),
  } = params;

  const byClean = new Map<string, CadernoBlockLike>();
  const nowIso = new Date().toISOString();
  const dbCleanIds = new Set<string>();

  for (const row of dbRows) {
    const clean = cleanCadernoId(row.block_id || row.id || "");
    if (clean) dbCleanIds.add(clean);
  }

  // 1. Catálogo padrão conhecido (sempre preservado, salvo exclusão explícita pelo usuário)
  for (const [clean, meta] of Object.entries(KNOWN_CADERNO_CATALOG)) {
    if (deletedCleanIds.has(clean) && !dbCleanIds.has(clean)) continue;
    byClean.set(clean, {
      id: clean,
      block_id: formatCanonicalCadernoUuid(clean),
      nome: meta.nome,
      materia: meta.materia,
      ordem: meta.ordem,
      created_at: nowIso,
    });
  }

  // 2. Cadernos descobertos a partir das questões já salvas no banco (cobre cadernos customizados)
  let fallbackOrder = 200;
  for (const rootId of questionRootIds) {
    const clean = cleanCadernoId(rootId);
    if (!clean) continue;
    if (deletedCleanIds.has(clean) && !dbCleanIds.has(clean)) continue;
    if (!byClean.has(clean)) {
      const known = KNOWN_CADERNO_CATALOG[clean];
      byClean.set(clean, {
        id: clean,
        block_id: formatCanonicalCadernoUuid(clean) || rootId,
        nome: known?.nome || `Caderno ${clean.slice(0, 6)}`,
        materia: known?.materia,
        ordem: known?.ordem ?? fallbackOrder++,
        created_at: nowIso,
      });
    }
  }

  // 3. Cadernos descobertos no cache remoto `det_*`
  for (const entry of detCacheEntries) {
    const rawId = String(entry.block_id || "");
    const clean = cleanCadernoId(rawId.replace(/^det_/, ""));
    if (!clean) continue;
    if (deletedCleanIds.has(clean) && !dbCleanIds.has(clean)) continue;
    const known = KNOWN_CADERNO_CATALOG[clean];
    const parsedData =
      typeof entry.data_json === "string"
        ? (() => {
            try {
              return JSON.parse(entry.data_json as string);
            } catch {
              return null;
            }
          })()
        : (entry.data_json as { itens?: Array<{ caseLabel?: string; topic?: string }> } | null);
    const itens = Array.isArray(parsedData?.itens) ? parsedData.itens : [];
    const firstCase = typeof itens[0]?.caseLabel === "string" ? itens[0].caseLabel.trim() : "";
    const firstTopic = typeof itens[0]?.topic === "string" ? itens[0].topic.trim() : "";
    const existing = byClean.get(clean);
    const inferredName = known?.nome || firstCase || firstTopic || existing?.nome || `Caderno ${clean.slice(0, 6)}`;
    const inferredDesc =
      existing?.descricao ?? (itens.length > 0 ? `${itens.length} questões sincronizadas` : undefined);

    byClean.set(clean, {
      id: existing?.id || clean,
      block_id: existing?.block_id || formatCanonicalCadernoUuid(clean),
      nome: existing?.nome || inferredName,
      materia: existing?.materia ?? known?.materia ?? "Matemática",
      descricao: inferredDesc,
      ordem: existing?.ordem ?? known?.ordem ?? fallbackOrder++,
      created_at: existing?.created_at || entry.updated_at || nowIso,
    });
  }

  // 4. Metadados remotos `caderno_meta_*` podem existir mesmo para cadernos ainda não inseridos em `notion_blocks`
  if (remoteMetaMap) {
    for (const [rawClean, meta] of remoteMetaMap.entries()) {
      const clean = cleanCadernoId(rawClean);
      if (!clean) continue;
      if (deletedCleanIds.has(clean) && !dbCleanIds.has(clean)) continue;
      const existing = byClean.get(clean);
      const known = KNOWN_CADERNO_CATALOG[clean];
      if (!existing && meta?.nome) {
        byClean.set(clean, {
          id: clean,
          block_id: formatCanonicalCadernoUuid(clean),
          nome: meta.nome,
          materia: meta.materia ?? known?.materia,
          descricao: meta.descricao ?? undefined,
          ordem: known?.ordem ?? fallbackOrder++,
          created_at: nowIso,
        });
      }
    }
  }

  // 5. Fallback local do navegador (preserva ordem/customizações locais quando ainda não sincronizadas)
  for (const row of localFallbackRows) {
    const clean = cleanCadernoId(row.block_id || row.id || "");
    if (!clean) continue;
    if (deletedCleanIds.has(clean) && !dbCleanIds.has(clean)) continue;
    const existing = byClean.get(clean);
    const known = KNOWN_CADERNO_CATALOG[clean];
    byClean.set(clean, {
      id: row.id || existing?.id || clean,
      block_id: row.block_id || existing?.block_id || formatCanonicalCadernoUuid(clean),
      nome: row.nome || existing?.nome || known?.nome || `Caderno ${clean.slice(0, 6)}`,
      materia: row.materia ?? existing?.materia ?? known?.materia,
      descricao: row.descricao ?? existing?.descricao,
      ordem: row.ordem ?? existing?.ordem ?? known?.ordem,
      created_at: row.created_at || existing?.created_at || nowIso,
    });
  }

  // 6. Linhas autoritativas da tabela `notion_blocks` (preserva todos os outros cadernos recuperados!)
  for (const row of dbRows) {
    const clean = cleanCadernoId(row.block_id || row.id || "");
    if (!clean) continue;
    const existing = byClean.get(clean);
    const known = KNOWN_CADERNO_CATALOG[clean];
    byClean.set(clean, {
      id: String(row.id || existing?.id || clean),
      block_id: String(row.block_id || existing?.block_id || formatCanonicalCadernoUuid(clean)),
      nome: String(row.nome || existing?.nome || known?.nome || `Caderno ${clean.slice(0, 6)}`),
      materia:
        row.materia !== undefined
          ? (row.materia ?? undefined)
          : (existing?.materia ?? known?.materia),
      descricao:
        row.descricao !== undefined
          ? (row.descricao ?? undefined)
          : existing?.descricao,
      ordem: row.ordem ?? existing?.ordem ?? known?.ordem,
      created_at: String(row.created_at || existing?.created_at || nowIso),
    });
  }

  return Array.from(byClean.values()).sort(
    (a, b) => (a.ordem ?? Number.MAX_SAFE_INTEGER) - (b.ordem ?? Number.MAX_SAFE_INTEGER)
  );
}
