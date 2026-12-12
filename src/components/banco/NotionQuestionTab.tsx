"use client";

import { useState, useEffect, useCallback, useMemo, memo, createContext, useContext, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Plus, Trash2, ChevronDown, ChevronRight, ChevronLeft, Loader2,
  BookMarked, RefreshCw, X, Check, Play, Eye, EyeOff,
  Triangle, Flag, History, Maximize2, Minimize2, ZoomIn, ZoomOut, RotateCcw, Moon, Sun,
  Clock, HelpCircle, Filter, Flame, Calendar, Target, AlertTriangle,
  GripVertical, ArrowUp, ArrowDown, MoreHorizontal, Database, Printer, Tag,
  FolderPlus, FolderInput, Pencil, FilePlus2, Folder, Search, LogIn, CloudOff
} from "lucide-react";
import {
  supabase,
  isSupabaseConfigured,
  isSupabaseFetchError,
  isMissingSupabaseTableError,
  isMissingSupabaseColumnError,
} from "../../lib/supabase";
import { SyncBancoModal, type NotionIdChangeAlert } from "./SyncBancoModal";
import { PrintNotionModal, type PrintableNotionQuestion } from "./PrintNotionModal";
import {
  CreateCasoModal,
  QuestaoBuilderModal,
  MoveQuestaoModal,
  EditCadernoModal,
  RenameCasoModal,
  MoveCasoModal,
  type QuestaoInitialEdit,
} from "./NotionBuilderModals";
import { deleteCasoOrSubcaso, deleteQuestaoFromCaso, writeSupabaseCacheBlocks, type BuilderCategoryKey } from "../../lib/notionLocalBuilder";

const CATEGORIES = [
  { key: "bonus",     label: "Bônus",     emojis: ["🎉","🥳","🎊"],        icon: "🎉",  color: "#d97706", textColor: "#c69238", dot: false },
  { key: "faceis",    label: "Fáceis",    emojis: ["🟢","✅","💚","🍀"],   icon: null,  color: "#16a34a", textColor: "#479e78", dot: true  },
  { key: "atencao",   label: "Atenção",   emojis: ["🔵","💙","🌀","🫐"],   icon: null,  color: "#2563eb", textColor: "#4a88b5", dot: true  },
  { key: "lacuna",    label: "Lacuna",    emojis: ["⛳","⛳️","🌱","🌿","🪴"], icon: "⛳",  color: "#65a30d", textColor: "#6b9e44", dot: false },
  { key: "media",     label: "Média",     emojis: ["🟡","💛","⭐","🌟","🟠","🧡"],   icon: null,  color: "#ea580c", textColor: "#c69238", dot: true  },
  { key: "dificil",   label: "Difícil",   emojis: ["🔴","❤️","💔","🔥"],   icon: null,  color: "#dc2626", textColor: "#c45454", dot: true  },
  { key: "ultrahard", label: "Ultrahard", emojis: ["🟣","💜","👾","🫀"],   icon: null,  color: "#9333ea", textColor: "#8e66ab", dot: true  },
  { key: "dominada",  label: "Dominada",  emojis: ["🏆"],                   icon: "🏆", color: "#0f766e", textColor: "#48b5a1", dot: false },
  { key: "treinar",   label: "Treinar",   emojis: ["🧠"],                   icon: "🧠", color: "#0891b2", textColor: "#5fb8d0", dot: false },
  { key: "revisar",   label: "Revisar",   emojis: ["🔁"],                   icon: "🔁", color: "#d97706", textColor: "#d6a258", dot: false },
] as const;

type CategoryKey = typeof CATEGORIES[number]["key"];
type ResolutionOutcome = "acerto" | "erro" | "nao_sei";
type NotionStatusFiltro = "todas" | "erros" | "nao_sei" | "nao_feitas" | "feitas_hoje" | "mais_erros";

const NOTION_OWNER_EMAILS = new Set(["jonathhaslima@gmail.com", "jonilds18@gmail.com"]);

function normalizeCategoryKey(raw?: unknown): CategoryKey | null {
  if (typeof raw !== "string") return null;
  const val = raw.trim().toLowerCase();
  if (!val) return null;
  const found = CATEGORIES.find(
    (c) => c.key === val || c.label.toLowerCase() === val
  );
  if (found) return found.key;
  if (val === "fácil" || val === "facil") return "faceis";
  if (val === "média" || val === "media") return "media";
  if (val === "difícil" || val === "dificil") return "dificil";
  if (val === "atenção" || val === "atencao") return "atencao";
  if (val === "bônus" || val === "bonus") return "bonus";
  return null;
}

function getCategoryMetaByKey(key?: CategoryKey | null) {
  if (!key) return null;
  return CATEGORIES.find((c) => c.key === key) ?? null;
}

function resolveOutcomeFromRow(row: {
  correto?: string | null;
  status?: string | null;
  resposta_usuario?: string | null;
}): ResolutionOutcome {
  const status = String(row.status ?? "").trim().toLowerCase();
  const resp = String(row.resposta_usuario ?? "").trim().toLowerCase();
  const correto = String(row.correto ?? "").trim().toLowerCase();
  if (
    status === "não sei resolver" ||
    status === "nao sei resolver" ||
    status === "nao_sei" ||
    resp === "não sei resolver" ||
    resp === "nao sei resolver" ||
    correto === "não sei" ||
    correto === "nao sei"
  ) {
    return "nao_sei";
  }
  if (correto === "sim" || status === "acertei" || resp === "acerto") {
    return "acerto";
  }
  return "erro";
}

function getLocalNotionRespostas(userId: string): any[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`notion_respostas_local_${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendLocalNotionResposta(userId: string, entry: Record<string, any>) {
  if (typeof window === "undefined") return;
  try {
    const list = getLocalNotionRespostas(userId);
    list.unshift(entry);
    window.localStorage.setItem(`notion_respostas_local_${userId}`, JSON.stringify(list));
  } catch {}
}

function getLocalNotionClassifications(userId: string): Map<string, CategoryKey> {
  const next = new Map<string, CategoryKey>();
  if (typeof window === "undefined") return next;
  try {
    const raw = window.localStorage.getItem(`notion_classificacoes_local_${userId}`);
    if (!raw) return next;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [qid, val] of Object.entries(parsed || {})) {
      const cat = normalizeCategoryKey(val);
      if (cat) next.set(qid, cat);
    }
  } catch {}
  return next;
}

function setLocalNotionClassification(userId: string, questaoId: string, classification: CategoryKey | null) {
  if (typeof window === "undefined") return;
  try {
    const current = getLocalNotionClassifications(userId);
    if (classification) current.set(questaoId, classification);
    else current.delete(questaoId);
    window.localStorage.setItem(
      `notion_classificacoes_local_${userId}`,
      JSON.stringify(Object.fromEntries(current))
    );
  } catch {}
}

const KNOWN_CADERNO_CATALOG: Record<string, { nome: string; materia: string; ordem: number }> = {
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

const LOCAL_NOTION_BLOCKS_KEY = "notion_blocks_local_fallback_v1";
const LOCAL_CADERNO_OVERRIDES_KEY = "notion_caderno_overrides_v1";

type CadernoOverride = {
  nome: string;
  materia?: string;
  descricao?: string;
  updatedAt: number;
};

function readCadernoOverrides(): Record<string, CadernoOverride> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_CADERNO_OVERRIDES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeCadernoOverride(cleanBlockId: string, patch: Omit<CadernoOverride, "updatedAt">) {
  if (typeof window === "undefined" || !cleanBlockId) return;
  try {
    const current = readCadernoOverrides();
    current[cleanBlockId] = { ...patch, updatedAt: Date.now() };
    window.localStorage.setItem(LOCAL_CADERNO_OVERRIDES_KEY, JSON.stringify(current));
  } catch {}
}

function clearCadernoOverride(cleanBlockId: string) {
  if (typeof window === "undefined" || !cleanBlockId) return;
  try {
    const current = readCadernoOverrides();
    if (cleanBlockId in current) {
      delete current[cleanBlockId];
      window.localStorage.setItem(LOCAL_CADERNO_OVERRIDES_KEY, JSON.stringify(current));
    }
  } catch {}
}

function applyCadernoOverrides(
  list: NotionBlockRow[],
  remoteMeta?: Map<string, { nome?: string; materia?: string | null; descricao?: string | null }>
): NotionBlockRow[] {
  const localOverrides = readCadernoOverrides();
  if ((!remoteMeta || remoteMeta.size === 0) && Object.keys(localOverrides).length === 0) {
    return list;
  }
  return list.map((b) => {
    const clean = extractNotionBlockId(String(b.block_id || b.id || "")).replace(/-/g, "").toLowerCase();
    const rMeta = remoteMeta?.get(clean);
    const lMeta = localOverrides[clean];
    if (!rMeta && !lMeta) return b;
    return {
      ...b,
      nome: lMeta?.nome ?? rMeta?.nome ?? b.nome,
      materia: lMeta ? lMeta.materia : rMeta ? (rMeta.materia ?? undefined) : b.materia,
      descricao: lMeta ? lMeta.descricao : rMeta ? (rMeta.descricao ?? undefined) : b.descricao,
    };
  });
}

function readLocalBlocksFallback(): NotionBlockRow[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_NOTION_BLOCKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalBlocksFallback(list: NotionBlockRow[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_NOTION_BLOCKS_KEY, JSON.stringify(list));
  } catch {}
}

async function recoverNotionBlocksFromCache(): Promise<NotionBlockRow[]> {
  const localSaved = readLocalBlocksFallback();
  const byClean = new Map<string, NotionBlockRow>();

  for (const row of localSaved) {
    const clean = String(row.block_id || row.id || "").replace(/-/g, "").toLowerCase();
    if (clean) byClean.set(clean, row);
  }

  try {
    const { data } = await supabase
      .from("notion_cache_blocos")
      .select("block_id, data_json, updated_at")
      .like("block_id", "det_%");

    let fallbackOrder = 100;
    for (const entry of data ?? []) {
      const rawId = String((entry as any).block_id || "");
      const clean = rawId.replace(/^det_/, "").replace(/-/g, "").toLowerCase();
      if (!clean || byClean.has(clean)) continue;
      const meta = KNOWN_CADERNO_CATALOG[clean];
      const itens = Array.isArray((entry as any).data_json?.itens) ? (entry as any).data_json.itens : [];
      const firstCase = typeof itens[0]?.caseLabel === "string" ? itens[0].caseLabel.trim() : "";
      const firstTopic = typeof itens[0]?.topic === "string" ? itens[0].topic.trim() : "";
      const inferredName = meta?.nome || firstCase || firstTopic || `Caderno ${clean.slice(0, 6)}`;
      const uuidFormatted =
        clean.length === 32
          ? `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`
          : clean;
      byClean.set(clean, {
        id: clean,
        block_id: uuidFormatted,
        nome: inferredName,
        materia: meta?.materia || "Matemática",
        descricao: itens.length > 0 ? `${itens.length} questões sincronizadas` : undefined,
        ordem: meta?.ordem ?? fallbackOrder++,
        created_at: (entry as any).updated_at || new Date().toISOString(),
      });
    }
  } catch {
    // Fallback direto ao catálogo conhecido se cache remoto falhar
  }

  if (byClean.size === 0) {
    for (const [clean, meta] of Object.entries(KNOWN_CADERNO_CATALOG)) {
      const uuidFormatted = `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
      byClean.set(clean, {
        id: clean,
        block_id: uuidFormatted,
        nome: meta.nome,
        materia: meta.materia,
        ordem: meta.ordem,
        created_at: new Date().toISOString(),
      });
    }
  }

  return Array.from(byClean.values()).sort(
    (a, b) => (a.ordem ?? Number.MAX_SAFE_INTEGER) - (b.ordem ?? Number.MAX_SAFE_INTEGER)
  );
}

function ClassificationValidationDropdown({
  value,
  onChange,
  compact = false,
}: {
  value: string;
  onChange: (val: string) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const selectedCat = CATEGORIES.find(c => c.key === value);
  const isCustom = value === "personalizadas";
  const isPadrao = value === "padrao";
  const isFiltered = value !== "todas";

  const renderSwatch = (cat: typeof CATEGORIES[number]) => {
    if (cat.icon) return <span className="text-xs leading-none shrink-0">{cat.icon}</span>;
    if (cat.dot) {
      return (
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/15"
          style={{ backgroundColor: cat.color }}
        />
      );
    }
    return null;
  };

  return (
    <div ref={containerRef} className="relative inline-block w-full sm:w-auto max-w-full">
      <div
        className={`flex items-center rounded-xl border transition-colors ${
          isFiltered
            ? "bg-indigo-500/12 border-indigo-400/30 text-slate-100"
            : "bg-[#141414] border-white/[0.08] hover:border-white/[0.16] text-slate-200"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={`flex items-center justify-between gap-2.5 text-left focus:outline-none w-full sm:w-auto ${
            compact ? "px-3 py-2 sm:py-1.5 min-w-0 sm:min-w-[190px]" : "px-3.5 py-2 min-w-0 sm:min-w-[235px]"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Tag size={12} className={isFiltered ? "text-amber-300 shrink-0" : "text-indigo-400/80 shrink-0"} />
            {!compact && (
              <span className="text-[11.5px] font-normal text-slate-400 shrink-0">
                Classificação:
              </span>
            )}
            <span className="flex items-center gap-1.5 text-[12px] font-normal truncate">
              {selectedCat ? (
                <>
                  {renderSwatch(selectedCat)}
                  <span style={{ color: selectedCat.textColor }} className="font-normal truncate">
                    {selectedCat.label}
                  </span>
                </>
              ) : isCustom ? (
                <>
                  <span className="text-xs leading-none">✨</span>
                  <span className="text-purple-300 font-normal truncate">Personalizadas</span>
                </>
              ) : isPadrao ? (
                <>
                  <span className="text-xs leading-none">📋</span>
                  <span className="text-slate-200 font-normal truncate">Padrão</span>
                </>
              ) : (
                <span className="text-slate-300 truncate">Todas as classificações</span>
              )}
            </span>
          </span>
          <ChevronDown size={13} className={`text-slate-400 shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
        </button>

        {isFiltered && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange("todas");
              setOpen(false);
            }}
            title="Limpar filtro de classificação"
            className="pr-2.5 pl-1 py-1.5 text-slate-400 hover:text-slate-100 transition-colors"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {open && (
        <div
          role="listbox"
          aria-label="Lista de validação de classificação"
          className="absolute left-0 top-full mt-2 z-50 w-full min-w-[250px] sm:w-68 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/[0.10] bg-[#202020] py-2 shadow-2xl shadow-black/60"
        >
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/[0.06] mb-1">
            <span className="text-[11px] font-normal text-slate-400">
              Filtrar classificação
            </span>
            {isFiltered && (
              <button
                type="button"
                onClick={() => {
                  onChange("todas");
                  setOpen(false);
                }}
                className="text-[11px] font-normal text-indigo-300 hover:text-indigo-200 transition-colors"
              >
                Limpar
              </button>
            )}
          </div>

          <div className="max-h-[320px] overflow-y-auto custom-scrollbar px-1.5 flex flex-col gap-0.5">
            <button
              type="button"
              role="option"
              aria-selected={value === "todas"}
              onClick={() => { onChange("todas"); setOpen(false); }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[12px] font-normal transition-colors ${
                value === "todas"
                  ? "bg-indigo-500/18 text-slate-100"
                  : "text-slate-300 hover:bg-white/[0.04]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full border border-slate-500/70 shrink-0" />
                <span>Todas as classificações</span>
              </span>
              {value === "todas" && <Check size={12} className="text-indigo-400 shrink-0" />}
            </button>

            <div className="px-3 pt-2.5 pb-1 text-[10.5px] font-normal text-slate-500">
              Níveis e marcadores
            </div>

            {CATEGORIES.map(cat => {
              const active = value === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(active ? "todas" : cat.key); setOpen(false); }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[12px] font-normal transition-colors ${
                    active
                      ? "bg-indigo-500/18 text-slate-100"
                      : "text-slate-200 hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {renderSwatch(cat)}
                    <span style={{ color: active ? "#f1f5f9" : cat.textColor }} className="truncate">
                      {cat.label}
                    </span>
                  </span>
                  {active && <Check size={12} className="text-indigo-400 shrink-0" />}
                </button>
              );
            })}

            <div className="px-3 pt-2.5 pb-1 text-[10.5px] font-normal text-slate-500 border-t border-white/[0.06] mt-1.5">
              Origem da classificação
            </div>

            <button
              type="button"
              role="option"
              aria-selected={isCustom}
              onClick={() => { onChange(isCustom ? "todas" : "personalizadas"); setOpen(false); }}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[12px] font-normal transition-colors ${
                isCustom
                  ? "bg-purple-500/18 text-slate-100"
                  : "text-purple-300/90 hover:bg-white/[0.04]"
              }`}
            >
              <span className="flex items-center gap-2">
                <span className="text-xs leading-none">✨</span>
                <span>Apenas Personalizadas</span>
              </span>
              {isCustom && <Check size={12} className="text-purple-300 shrink-0" />}
            </button>

            <button
              type="button"
              role="option"
              aria-selected={isPadrao}
              onClick={() => { onChange(isPadrao ? "todas" : "padrao"); setOpen(false); }}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[12px] font-normal transition-colors ${
                isPadrao
                  ? "bg-slate-600/25 text-slate-100"
                  : "text-slate-300 hover:bg-white/[0.04]"
              }`}
            >
              <span className="flex items-center gap-2">
                <span className="text-xs leading-none">📋</span>
                <span>Apenas Padrão</span>
              </span>
              {isPadrao && <Check size={12} className="text-slate-300 shrink-0" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface ClassificationContextValue {
  overrides: Map<string, CategoryKey>;
  updateClassification: (questionId: string, classification: CategoryKey | null) => Promise<void>;
  canEdit: boolean;
  classificacaoFiltro: string;
  setClassificacaoFiltro: (val: string) => void;
}

const ClassificationContext = createContext<ClassificationContextValue>({
  overrides: new Map(),
  updateClassification: async () => {},
  canEdit: false,
  classificacaoFiltro: "todas",
  setClassificacaoFiltro: () => {},
});

interface BuilderActionsContextValue {
  builderRefreshSeq: number;
  openCreateCaso: (rootBlockId: string, rootNome: string, existingCasos?: { id: string; nome: string }[]) => void;
  openCreateSubcaso: (rootBlockId: string, parentCasoId: string, parentCasoNome: string) => void;
  openEditCaderno: (block: NotionBlockRow) => void;
  openRenameCaso: (params: {
    rootBlockId: string;
    parentBlockId: string;
    casoId: string;
    currentNome: string;
    isSubcaso: boolean;
    parentPathPrefix?: string;
    existingSiblings?: { id: string; nome: string }[];
  }) => void;
  openMoveCaso: (params: {
    fromRootBlockId: string;
    fromParentBlockId: string;
    casoId: string;
    casoNome: string;
    isSubcaso: boolean;
    existingSiblings?: { id: string; nome: string }[];
  }) => void;
  openCreateQuestao: (rootBlockId?: string, defaultCasoId?: string) => void;
  openEditQuestao: (rootBlockId: string, casoId: string, casoNome: string, questao: Questao) => void;
  openMoveQuestao: (rootBlockId: string, casoId: string, questao: Questao) => void;
  deleteQuestao: (rootBlockId: string, casoId: string, questao: Questao) => Promise<void>;
  deleteCaso: (rootBlockId: string, parentBlockId: string, casoId: string, casoNome: string) => Promise<void>;
}

const BuilderActionsContext = createContext<BuilderActionsContextValue>({
  builderRefreshSeq: 0,
  openCreateCaso: () => {},
  openCreateSubcaso: () => {},
  openEditCaderno: () => {},
  openRenameCaso: () => {},
  openMoveCaso: () => {},
  openCreateQuestao: () => {},
  openEditQuestao: () => {},
  openMoveQuestao: () => {},
  deleteQuestao: async () => {},
  deleteCaso: async () => {},
});

const CATEGORY_ORDER: Record<CategoryKey, number> = {
  faceis: 1,
  media: 2,
  atencao: 3,
  lacuna: 4,
  dificil: 5,
  ultrahard: 6,
  dominada: 0,
  treinar: 7,
  revisar: 8,
  bonus: 9,
};

interface NotionBlockRow {
  id: string; block_id: string; nome: string; descricao?: string; materia?: string; created_at: string; ordem?: number;
}

interface RichText {
  plain_text: string;
  href?: string | null;
}

interface NotionAPIBlock {
  id: string; type: string; has_children: boolean;
  icon?: { type: "emoji" | "external" | "file"; emoji?: string };
  toggle?: { rich_text: RichText[] };
  paragraph?: { rich_text: RichText[] };
  image?: { type: "external" | "file"; external?: { url: string }; file?: { url: string } };
  parent?: { type: "block_id" | "page_id" | "database_id" | "workspace"; block_id?: string; page_id?: string };
  [key: string]: any;
}

interface Questao {
  id: string;
  numero: string;
  topic: string;
  categoryKey: CategoryKey;
  enunciadoTexto?: string;
  imageUrls: string[];
  resposta?: string;
  respostaImageUrls: string[];
  caseLabel?: string;
  lastEditedTime?: string;
  forceReload?: boolean;
  tagEmojis?: string[];
}

function sortQuestoesPorDificuldade(questions: Questao[], savedOrderIds: string[] = []): Questao[] {
  const savedOrder = new Map(savedOrderIds.map((id, index) => [id, index]));
  return [...questions].sort((a, b) => {
    const categoryDiff = (CATEGORY_ORDER[a.categoryKey] ?? 99) - (CATEGORY_ORDER[b.categoryKey] ?? 99);
    if (categoryDiff !== 0) return categoryDiff;

    const orderA = savedOrder.get(a.id);
    const orderB = savedOrder.get(b.id);
    if (orderA !== undefined && orderB !== undefined && orderA !== orderB) return orderA - orderB;

    const numberA = Number.parseInt(a.numero || "0", 10);
    const numberB = Number.parseInt(b.numero || "0", 10);
    return numberA - numberB;
  });
}

interface Caso {
  id: string;
  nome: string;
  questoes: Questao[];
}

// Estatísticas agregadas de todas as tentativas de uma questão (incluindo a última classificação registrada)
interface QuestaoStats {
  total: number;
  corretas: number;
  totalErros: number;
  totalNaoSei: number;
  ultimo: ResolutionOutcome;
  ultimaData?: string;
  ultimaClassificacao?: CategoryKey | null;
}

interface HistoricoTentativa {
  id?: string;
  data: string;
  horario: string;
  correto: string;
  status?: string | null;
  resposta_usuario?: string | null;
  classificacao?: CategoryKey | null;
}

function richText(rt: RichText[] = []) { return rt.map(r => r.plain_text).join(""); }
function formatDataBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}
function imgUrl(b: NotionAPIBlock) {
  const img = b.image;
  if (!img) return undefined;
  const rawUrl = img.type === "external" ? img.external?.url : img.file?.url;
  return rawUrl && rawUrl.trim() !== "" ? rawUrl.trim() : undefined;
}

const EMOJI_BASE = String.raw`[\u{1F000}-\u{1FAFF}\u{2300}-\u{27BF}\u{2B00}-\u{2BFF}\u{3030}\u{3297}\u{3299}]`;
const ALL_EMOJI_RE = new RegExp(`${EMOJI_BASE}(?:\\uFE0F|\\u20E3)?(?:\\u200D${EMOJI_BASE}(?:\\uFE0F|\\u20E3)?)*`, "gu");

function normalizeTagEmojiKey(emoji: string): string {
  return emoji.replace(/\uFE0F/g, "");
}

function parseQuestaoTitle(text: string): { emojis: string[]; numero: string; topic: string } {
  const t = text.trim();
  const emojis = [...t.matchAll(ALL_EMOJI_RE)].map(m => m[0]);
  const stripped = t.replace(ALL_EMOJI_RE, "").trim();
  const numM = stripped.match(/(\d+)/);
  const numero = numM ? numM[1] : "";
  const rawTopic = numM ? stripped.slice(stripped.indexOf(numM[1]) + numM[1].length).trim() : stripped;
  const topic = rawTopic.replace(/^[\s\-–—:·•]+|[\s\-–—:·•]+$/g, "").trim();
  return { emojis, numero, topic };
}

function extractQuestionTagEmojis(rawTitle: string, iconEmoji?: string, fallbackTopic?: string): string[] {
  const tags: string[] = [];
  const pushUnique = (e: string) => {
    const norm = normalizeTagEmojiKey(e);
    if (!norm) return;
    if (!tags.some(t => normalizeTagEmojiKey(t) === norm)) {
      tags.push(e);
    }
  };

  if (rawTitle) {
    const { emojis } = parseQuestaoTitle(rawTitle);
    const hasIconCat = Boolean(iconEmoji && detectCategory([iconEmoji]));
    let skippedCategoryEmoji = hasIconCat;
    for (const e of emojis) {
      if (!skippedCategoryEmoji && detectCategory([e])) {
        skippedCategoryEmoji = true;
        continue;
      }
      pushUnique(e);
    }
  } else if (fallbackTopic) {
    const topicEmojis = [...fallbackTopic.matchAll(ALL_EMOJI_RE)].map(m => m[0]);
    for (const e of topicEmojis) {
      pushUnique(e);
    }
  }
  return tags;
}

function detectCategory(emojis: string[]): CategoryKey | null {
  for (const emoji of emojis) {
    for (const cat of CATEGORIES) {
      if ((cat.emojis as readonly string[]).some(e => e === emoji || emoji.includes(e) || e.includes(emoji))) {
        return cat.key;
      }
    }
  }
  return null;
}

function getNotionImageFilterStyle(antiBrilho: 'suave' | 'noturno') {
  if (antiBrilho === 'noturno') {
    return {
      filter: 'invert(0.92) hue-rotate(180deg) brightness(0.95) contrast(1.15)',
    };
  }
  return {
    filter: 'brightness(0.85) contrast(1.08)',
  };
}

function useAntiBrilhoMode() {
  const [antiBrilho, setAntiBrilho] = useState<'suave' | 'noturno'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('notion_anti_brilho');
      if (saved === 'suave') return 'suave';
    }
    return 'noturno'; // Default NOTURNO (Dark tudo por padrão!)
  });

  useEffect(() => {
    const handleSync = () => {
      const saved = localStorage.getItem('notion_anti_brilho');
      setAntiBrilho(saved === 'suave' ? 'suave' : 'noturno');
    };
    window.addEventListener('notion_anti_brilho_changed', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('notion_anti_brilho_changed', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const toggleAntiBrilho = useCallback(() => {
    setAntiBrilho(prev => {
      const next = prev === 'suave' ? 'noturno' : 'suave';
      if (typeof window !== 'undefined') {
        localStorage.setItem('notion_anti_brilho', next);
        window.dispatchEvent(new Event('notion_anti_brilho_changed'));
      }
      return next;
    });
  }, []);

  return [antiBrilho, toggleAntiBrilho] as const;
}

// Cache de alta performance (SWR: 0ms local/Supabase + revalidação silenciosa no Notion quando configurado)
const childrenCache = new Map<string, { data: NotionAPIBlock[]; timestamp: number }>();
const childrenInFlight = new Map<string, Promise<NotionAPIBlock[]>>();

function getClientNotionToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem("notion_user_token")?.trim() || "";
  } catch {
    return "";
  }
}

function getNotionHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = getClientNotionToken();
  if (token) headers["x-notion-token"] = token;
  return headers;
}

function extractNotionBlockId(rawInput: string): string {
  const trimmed = rawInput.trim();
  const hashMatch = trimmed.match(/#([0-9a-fA-F]{32}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/);
  const candidate = hashMatch ? hashMatch[1] : trimmed;
  const uuidMatches = candidate.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g);
  if (uuidMatches && uuidMatches.length > 0) {
    return uuidMatches[uuidMatches.length - 1].toLowerCase();
  }
  const hexMatches = candidate.match(/[0-9a-fA-F]{32}/g);
  if (hexMatches && hexMatches.length > 0) {
    const raw = hexMatches[hexMatches.length - 1].toLowerCase();
    return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
  }
  return trimmed;
}

function canonicalNotionId(rawId?: string | null): string {
  const trimmed = String(rawId ?? "").trim().toLowerCase();
  if (!trimmed) return "";
  const clean = trimmed.replace(/-/g, "");
  if (/^[0-9a-f]{32}$/.test(clean)) {
    return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
  }
  return trimmed;
}

function getNotionIdVariants(rawId?: string | null): string[] {
  const raw = String(rawId ?? "").trim();
  if (!raw) return [];
  const canon = canonicalNotionId(raw);
  const clean = canon.replace(/-/g, "");
  return Array.from(new Set([raw, canon, clean].filter(Boolean)));
}

function getStatsFromMap(map: Map<string, QuestaoStats> | undefined, id?: string | null): QuestaoStats | undefined {
  if (!map || !id) return undefined;
  return map.get(canonicalNotionId(id)) ?? map.get(id);
}

let serverNotionConfigured: boolean | null = null;
let notionEnabledPromise: Promise<boolean> | null = null;
async function isNotionEnabled(): Promise<boolean> {
  if (getClientNotionToken()) return true;
  if (serverNotionConfigured === true) return true;
  if (!notionEnabledPromise) {
    notionEnabledPromise = fetch("/api/notion/builder", { headers: getNotionHeaders() })
      .then(async res => {
        if (!res.ok) return false;
        const data = await res.json();
        const configured = Boolean(data?.notionConfigured);
        serverNotionConfigured = configured;
        return configured;
      })
      .catch(() => false)
      .finally(() => {
        notionEnabledPromise = null;
      });
  }
  return notionEnabledPromise;
}

function isExpiredAwsUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.includes("amazonaws.com") || url.includes("prod-files-secure");
}

function hasExpiredAwsUrl(urls?: string[] | null): boolean {
  return Array.isArray(urls) && urls.some(u => isExpiredAwsUrl(u));
}

const preloadedImgUrls = new Set<string>();
function preloadImageUrls(urls?: (string | undefined | null)[]) {
  if (typeof window === "undefined" || !urls || urls.length === 0) return;
  for (const raw of urls) {
    const url = raw?.trim();
    if (!url || isExpiredAwsUrl(url) || preloadedImgUrls.has(url)) continue;
    preloadedImgUrls.add(url);
    const img = new window.Image();
    img.decoding = "async";
    img.src = url;
  }
}

const bancoIdsByRootCache = new Map<string, string[]>();
const bancoIdsByCasoCache = new Map<string, string[]>();
let bancoIdsLoadedPromise: Promise<void> | null = null;

async function ensureBancoIdsLoaded(): Promise<void> {
  if (!bancoIdsLoadedPromise) {
    bancoIdsLoadedPromise = (async () => {
      try {
        const allRows: Array<{ id: string; bloco_raiz_id: string | null; caso_id: string | null }> = [];
        let from = 0;
        const pageSize = 1000;
        while (true) {
          const { data, error } = await supabase
            .from("notion_questoes_banco")
            .select("id, bloco_raiz_id, caso_id")
            .range(from, from + pageSize - 1);
          if (error || !data || data.length === 0) break;
          allRows.push(...(data as Array<{ id: string; bloco_raiz_id: string | null; caso_id: string | null }>));
          if (data.length < pageSize) break;
          from += pageSize;
        }
        bancoIdsByRootCache.clear();
        bancoIdsByCasoCache.clear();
        for (const row of allRows) {
          if (row.bloco_raiz_id) {
            const rClean = row.bloco_raiz_id.replace(/-/g, "");
            const arr = bancoIdsByRootCache.get(rClean) ?? [];
            arr.push(row.id);
            bancoIdsByRootCache.set(rClean, arr);
          }
          if (row.caso_id) {
            const cClean = row.caso_id.replace(/-/g, "");
            const arr = bancoIdsByCasoCache.get(cClean) ?? [];
            arr.push(row.id);
            bancoIdsByCasoCache.set(cClean, arr);
          }
        }
      } catch {
        // Ignora erro silenciosamente e permite fallback no cache
      }
    })();
  }
  return bancoIdsLoadedPromise;
}

function getLocalNotionCache(key: string) {
  try {
    if (typeof window !== "undefined") {
      const raw = localStorage.getItem(`notion_c_${key}`) || sessionStorage.getItem(`notion_c_${key}`);
      if (raw) return JSON.parse(raw);
    }
  } catch (e) {}
  return null;
}

function setLocalNotionCache(key: string, data: any) {
  try {
    if (typeof window !== "undefined") {
      const payload = JSON.stringify({ data, timestamp: Date.now() });
      localStorage.setItem(`notion_c_${key}`, payload);
      sessionStorage.setItem(`notion_c_${key}`, payload);
    }
  } catch (e) {}
}

function clearLocalNotionCache(clearStructural = true) {
  try {
    if (typeof window !== "undefined") {
      const shouldDelete = (k: string | null) => {
        if (!k || !k.startsWith("notion_c_")) return false;
        if (clearStructural) return true;
        return (
          k.startsWith("notion_c_ids_") ||
          k.startsWith("notion_c_det_") ||
          k.startsWith("notion_c_qfull_")
        );
      };
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (shouldDelete(k)) localStorage.removeItem(k!);
      }
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (shouldDelete(k)) sessionStorage.removeItem(k!);
      }
    }
  } catch (e) {}
}

async function getSupabaseNotionCache(key: string) {
  try {
    const { data, error } = await supabase
      .from("notion_cache_blocos")
      .select("data_json, updated_at")
      .eq("block_id", key)
      .maybeSingle();

    if (!error && data && data.data_json) {
      const parsedData = typeof data.data_json === "string" ? JSON.parse(data.data_json) : data.data_json;
      const timestamp = data.updated_at ? new Date(data.updated_at).getTime() : Date.now();
      return { data: parsedData, timestamp };
    }
  } catch (e) {}
  return null;
}

async function setSupabaseNotionCache(key: string, data: any) {
  try {
    await supabase.from("notion_cache_blocos").upsert(
      {
        block_id: key,
        data_json: data,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "block_id" }
    );
  } catch (e) {}
}

export function clearNotionClientCache(clearLocalStructural = true) {
  childrenCache.clear();
  childrenInFlight.clear();
  fullQuestaoCache.clear();
  fullQuestaoInFlight.clear();
  questoesDoBlocoCache.clear();
  questoesDoBlocoInFlight.clear();
  questoesDetalhesCache.clear();
  questoesDetalhesInFlight.clear();
  bancoIdsLoadedPromise = null;
  bancoIdsByRootCache.clear();
  bancoIdsByCasoCache.clear();
  clearLocalNotionCache(clearLocalStructural);
}

function emitNotionIdChangeAlert(alert: NotionIdChangeAlert) {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem("notion_id_change_alerts");
    const list: NotionIdChangeAlert[] = raw ? JSON.parse(raw) : [];
    const map = new Map<string, NotionIdChangeAlert>();
    for (const item of list) map.set(item.id, item);
    map.set(alert.id, alert);
    localStorage.setItem("notion_id_change_alerts", JSON.stringify([...map.values()]));
    window.dispatchEvent(new Event("notion-id-alerts-updated"));
  } catch {
    // ignore storage error
  }
}

async function revalidateChildrenInBackground(clean: string, force = false): Promise<NotionAPIBlock[]> {
  if (!force && childrenInFlight.has(clean)) return childrenInFlight.get(clean)!;

  if (!(await isNotionEnabled())) {
    return [];
  }

  const req = (async () => {
    try {
      const data: NotionAPIBlock[] = [];
      let cursor: string | undefined;
      let page = 0;

      do {
        const cursorParam = cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : "";
        const forceParam = force ? `&force=true&t=${Date.now()}` : "";
        const url = `/api/notion/blocks/${clean}/children?page_size=100${cursorParam}${forceParam}`;
        const res = await fetch(url, {
          headers: getNotionHeaders({
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 404 || payload?.code === "object_not_found") {
            emitNotionIdChangeAlert({
              id: `missing:${clean}`,
              tipo: "bloco_removido",
              antigoId: clean,
              detectedAt: new Date().toISOString(),
              mensagem: `O bloco ${clean.slice(0, 8)} não foi encontrado no Notion (ID alterado ou bloco removido).`,
            });
          }
          throw new Error(payload?.message || payload?.error || `Notion ${res.status}`);
        }
        if (Array.isArray(payload?.results)) {
          data.push(...payload.results);
        }
        cursor = payload?.has_more && payload?.next_cursor ? String(payload.next_cursor) : undefined;
        page++;
      } while (cursor && page < 15);

      const now = Date.now();
      childrenCache.set(clean, { data, timestamp: now });
      setLocalNotionCache(clean, data);
      setSupabaseNotionCache(clean, data).catch(() => {});
      return data;
    } finally {
      childrenInFlight.delete(clean);
    }
  })();

  childrenInFlight.set(clean, req);
  return req;
}

async function unwrapNotionContainers(blocks: NotionAPIBlock[], force = false, allowNotion = true, depth = 0): Promise<NotionAPIBlock[]> {
  if (depth > 2) return blocks;
  const out: NotionAPIBlock[] = [];
  for (const b of blocks) {
    if (b.type === "column_list" || b.type === "column" || b.type === "synced_block") {
      if (b.has_children) {
        const inner = await fetchChildren(b.id, force, allowNotion).catch(() => [] as NotionAPIBlock[]);
        const unwrapped = await unwrapNotionContainers(inner, force, allowNotion, depth + 1);
        out.push(...unwrapped);
      }
    } else {
      out.push(b);
    }
  }
  return out;
}

async function fetchChildren(blockId: string, force = false, allowNotionFallback = true): Promise<NotionAPIBlock[]> {
  const clean = extractNotionBlockId(blockId).replace(/-/g, "");

  if (force) {
    childrenCache.delete(clean);
    childrenInFlight.delete(clean);
    try {
      localStorage.removeItem(`notion_c_${clean}`);
      sessionStorage.removeItem(`notion_c_${clean}`);
    } catch(e){}
    if (allowNotionFallback && await isNotionEnabled()) {
      return revalidateChildrenInBackground(clean, true);
    }
  }

  // 1. Cache de memória
  if (childrenCache.has(clean)) {
    return childrenCache.get(clean)!.data;
  }

  // 2. Cache localStorage/sessionStorage
  const local = getLocalNotionCache(clean);
  if (local && local.data && Array.isArray(local.data)) {
    childrenCache.set(clean, { data: local.data, timestamp: local.timestamp });
    return local.data;
  }

  // 3. Supabase primeiro (notion_cache_blocos) — sem chamar Notion se já existir no Supabase
  const sbCache = await getSupabaseNotionCache(clean);
  if (sbCache && sbCache.data && Array.isArray(sbCache.data)) {
    childrenCache.set(clean, { data: sbCache.data, timestamp: sbCache.timestamp });
    setLocalNotionCache(clean, sbCache.data);
    return sbCache.data;
  }

  // 4. Somente se não existir no Supabase, busca no Notion
  if (!allowNotionFallback) return [];
  return revalidateChildrenInBackground(clean);
}

interface FullQuestaoData {
  children: NotionAPIBlock[];
  imgs: string[];
  rImgs: string[];
  textEnunciado?: string;
  textResp?: string;
  foundToggleId: string | null;
}

const fullQuestaoCache = new Map<string, { data: FullQuestaoData; timestamp: number }>();
const fullQuestaoInFlight = new Map<string, Promise<FullQuestaoData>>();

async function buildQuestaoFullData(
  clean: string,
  force = false,
  allowNotionFallback = true
): Promise<FullQuestaoData> {
  const children = await fetchChildren(clean, force, allowNotionFallback);
  const imgs: string[] = [];
  const rImgs: string[] = [];
  const enunciadoTexts: string[] = [];
  let textResp: string | undefined;
  let foundToggleId: string | null = null;

  for (const child of children) {
    if (child.type === "image") {
      const url = imgUrl(child);
      if (url) imgs.push(url);
    } else if (child.type === "toggle") {
      const tText = richText(child.toggle?.rich_text ?? []).toLowerCase();
      if (tText.includes("resposta")) {
        foundToggleId = child.id;
      }
    } else {
      const t = richText(
        child.paragraph?.rich_text ??
        child.bulleted_list_item?.rich_text ??
        child.numbered_list_item?.rich_text ??
        child.callout?.rich_text ??
        child.quote?.rich_text ??
        child.heading_1?.rich_text ??
        child.heading_2?.rich_text ??
        child.heading_3?.rich_text ??
        []
      );
      if (t) enunciadoTexts.push(t);
    }
  }
  const textEnunciado = enunciadoTexts.join("\n") || undefined;

  const togglePromises = children
    .filter(child => {
      if (child.type !== "toggle" || !child.has_children) return false;
      const tText = richText(child.toggle?.rich_text ?? []).toLowerCase();
      return tText.includes("resposta");
    })
    .map(async child => {
      const rChildren = await fetchChildren(child.id, force, allowNotionFallback);
      const childImgs: string[] = [];
      const texts: string[] = [];
      for (const rc of rChildren) {
        if (rc.type === "image") {
          const url = imgUrl(rc);
          if (url) childImgs.push(url);
        } else {
          const icon = rc.callout?.icon?.type === "emoji" ? `${rc.callout.icon.emoji} ` : "";
          const t = richText(
            rc.paragraph?.rich_text ??
            rc.bulleted_list_item?.rich_text ??
            rc.numbered_list_item?.rich_text ??
            rc.callout?.rich_text ??
            rc.quote?.rich_text ??
            rc.heading_1?.rich_text ??
            rc.heading_2?.rich_text ??
            rc.heading_3?.rich_text ??
            []
          );
          if (t) texts.push(icon + t);
        }
      }
      return { imgs: childImgs, text: texts.join("\n") || undefined };
    });

  const toggleResults = await Promise.all(togglePromises);
  for (const res of toggleResults) {
    rImgs.push(...res.imgs);
    if (res.text && !textResp) textResp = res.text;
  }

  const result: FullQuestaoData = { children, imgs, rImgs, textEnunciado, textResp, foundToggleId };
  const now = Date.now();
  fullQuestaoCache.set(clean, { data: result, timestamp: now });
  if (hasFullQuestaoContent(result) && !isFullQuestaoExpired(result)) {
    setLocalNotionCache(`qfull_${clean}`, result);
    setSupabaseNotionCache(`qfull_${clean}`, result).catch(() => {});
  }
  return result;
}

async function revalidateQuestaoFullData(clean: string, force = false): Promise<FullQuestaoData> {
  if (!force && fullQuestaoInFlight.has(clean)) return fullQuestaoInFlight.get(clean)!;

  const promise = buildQuestaoFullData(clean, force, true)
    .finally(() => {
      fullQuestaoInFlight.delete(clean);
    });

  fullQuestaoInFlight.set(clean, promise);
  return promise;
}

async function getQuestaoFromBancoTable(id: string): Promise<FullQuestaoData | null> {
  try {
    const clean = id.replace(/-/g, "");
    const { data, error } = await supabase
      .from("notion_questoes_banco")
      .select("*")
      .or(`id.eq.${id},id.eq.${clean}`)
      .maybeSingle();

    if (!error && data) {
      const imgs = Array.isArray(data.imagens_urls) ? data.imagens_urls : [];
      const rImgs = Array.isArray(data.gabarito_imagens_urls) ? data.gabarito_imagens_urls : [];
      const textEnunciado = data.enunciado_texto || undefined;
      const textResp = data.gabarito_texto || undefined;
      return {
        children: [],
        imgs,
        rImgs,
        textEnunciado,
        textResp,
        foundToggleId: null,
      };
    }
  } catch (e) {}
  return null;
}

function isFullQuestaoExpired(data?: FullQuestaoData | null): boolean {
  if (!data) return false;
  return hasExpiredAwsUrl(data.imgs) || hasExpiredAwsUrl(data.rImgs);
}

function hasFullQuestaoContent(data?: FullQuestaoData | null): boolean {
  if (!data) return false;
  return data.imgs.length > 0 || data.rImgs.length > 0 || Boolean(data.textResp) || Boolean(data.textEnunciado);
}

async function fetchQuestaoFullData(blockId: string, force = false): Promise<FullQuestaoData> {
  const normalizedId = extractNotionBlockId(blockId);
  const clean = normalizedId.replace(/-/g, "");
  const now = Date.now();

  if (force) {
    fullQuestaoCache.delete(clean);
    fullQuestaoInFlight.delete(clean);
    try {
      localStorage.removeItem(`notion_c_qfull_${clean}`);
      sessionStorage.removeItem(`notion_c_qfull_${clean}`);
      localStorage.removeItem(`notion_c_${clean}`);
      sessionStorage.removeItem(`notion_c_${clean}`);
    } catch {}
    supabase.from("notion_cache_blocos").delete().in("block_id", [`qfull_${clean}`, clean]).then(() => {}, () => {});
  }

  // 1. Cache de memória da sessão (somente se não for force e sem URLs AWS expiradas)
  if (!force && fullQuestaoCache.has(clean)) {
    const cached = fullQuestaoCache.get(clean)!;
    if (!isFullQuestaoExpired(cached.data)) {
      return cached.data;
    }
  }

  if (!force && fullQuestaoInFlight.has(clean)) {
    return fullQuestaoInFlight.get(clean)!;
  }

  const loadPromise = (async (): Promise<FullQuestaoData> => {
    // 2. Notion primeiro com timeout de 3s; se demorar >3s ou falhar, cai para o Supabase
    if (await isNotionEnabled()) {
      const notionPromise = revalidateQuestaoFullData(clean, true).catch(() => null);
      const timeoutPromise = new Promise<null>(resolve => setTimeout(() => resolve(null), 3000));
      const notionRes = await Promise.race([notionPromise, timeoutPromise]);
      if (notionRes !== null && (notionRes.children.length > 0 || hasFullQuestaoContent(notionRes))) {
        return notionRes;
      }
    }

    // 3. Fallback Supabase: tabela estruturada notion_questoes_banco
    const bancoQuestao = await getQuestaoFromBancoTable(normalizedId);
    if (bancoQuestao && hasFullQuestaoContent(bancoQuestao) && !isFullQuestaoExpired(bancoQuestao)) {
      fullQuestaoCache.set(clean, { data: bancoQuestao, timestamp: now });
      setLocalNotionCache(`qfull_${clean}`, bancoQuestao);
      return bancoQuestao;
    }

    // 4. Fallback localStorage / Supabase notion_cache_blocos (qfull_<clean>)
    const local = getLocalNotionCache(`qfull_${clean}`);
    if (local && local.data && hasFullQuestaoContent(local.data) && !isFullQuestaoExpired(local.data)) {
      fullQuestaoCache.set(clean, { data: local.data, timestamp: local.timestamp });
      return local.data;
    }

    const sbCache = await getSupabaseNotionCache(`qfull_${clean}`);
    if (sbCache && sbCache.data && hasFullQuestaoContent(sbCache.data) && !isFullQuestaoExpired(sbCache.data)) {
      fullQuestaoCache.set(clean, { data: sbCache.data, timestamp: sbCache.timestamp });
      setLocalNotionCache(`qfull_${clean}`, sbCache.data);
      return sbCache.data;
    }

    // 5. Fallback Supabase cache bruto de blocos
    const rawFromSb = await buildQuestaoFullData(clean, false, false);
    if (hasFullQuestaoContent(rawFromSb) && !isFullQuestaoExpired(rawFromSb)) {
      return rawFromSb;
    }

    const fallback = bancoQuestao ?? sbCache?.data ?? local?.data ?? rawFromSb ?? {
      children: [],
      imgs: [],
      rImgs: [],
      textEnunciado: undefined,
      textResp: undefined,
      foundToggleId: null,
    };
    fullQuestaoCache.set(clean, { data: fallback, timestamp: now });
    return fallback;
  })().finally(() => {
    fullQuestaoInFlight.delete(clean);
  });

  fullQuestaoInFlight.set(clean, loadPromise);
  return loadPromise;
}


// Cache de informações resolvidas individualmente (usado pelo painel de desempenho,
// que recebe apenas IDs de questão vindos do Supabase, sem a árvore carregada)
interface QuestaoInfo { title: string; emoji?: string; blocoNome?: string }
const questaoInfoCache = new Map<string, QuestaoInfo>();

async function fetchNotionBlock(id: string): Promise<NotionAPIBlock> {
  const clean = extractNotionBlockId(id);
  const res = await fetch(`/api/notion/blocks/${clean}`, { headers: getNotionHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404 || data?.code === "object_not_found") {
      emitNotionIdChangeAlert({
        id: `missing:${clean.replace(/-/g, "")}`,
        tipo: "bloco_removido",
        antigoId: clean,
        detectedAt: new Date().toISOString(),
        mensagem: `O bloco ${clean.slice(0, 8)} não foi encontrado no Notion (ID alterado ou removido).`,
      });
    }
    throw new Error(data?.message || data?.error || `Notion ${res.status}`);
  }
  return data;
}

// Sobe a cadeia de "parent" do bloco até encontrar um bloco cadastrado em `notion_blocks`
// (o "caderno"), ou até esgotar o limite de saltos / chegar na página raiz.
async function resolveBlocoNome(
  startParent: NotionAPIBlock["parent"],
  blocksMap: Map<string, string>
): Promise<string | undefined> {
  let parent = startParent;
  const visited = new Set<string>();
  let hops = 0;

  while (parent?.type === "block_id" && parent.block_id && hops < 15) {
    const parentClean = parent.block_id.replace(/-/g, "");
    if (visited.has(parentClean)) break;
    visited.add(parentClean);

    if (blocksMap.has(parentClean)) return blocksMap.get(parentClean);

    try {
      const pData = await fetchNotionBlock(parentClean);
      parent = pData.parent;
    } catch {
      break;
    }
    hops++;
  }
  return undefined;
}

async function resolveQuestaoInfo(questaoId: string, blocksMap: Map<string, string>): Promise<QuestaoInfo> {
  const clean = questaoId.replace(/-/g, "");
  if (questaoInfoCache.has(clean)) return questaoInfoCache.get(clean)!;

  const data = await fetchNotionBlock(clean);

  const rawTitle =
    richText(data.toggle?.rich_text) ||
    richText(data.paragraph?.rich_text) ||
    "Questão sem título";
  const { emojis, numero, topic } = parseQuestaoTitle(rawTitle);
  const emoji = (data.icon?.type === "emoji" ? data.icon.emoji : undefined) ?? emojis[0];
  const title = numero ? `Questão ${numero}${topic ? ` — ${topic}` : ""}` : rawTitle;

  const blocoNome = await resolveBlocoNome(data.parent, blocksMap);

  const info: QuestaoInfo = { title, emoji, blocoNome };
  questaoInfoCache.set(clean, info);
  return info;
}

// Varredura recursiva de um caderno (bloco) inteiro para coletar todos os IDs de
// questões (toggles com emoji de categoria reconhecido), reutilizando o cache de
// fetchChildren. Usada para calcular o resumo (total/acertos/erros/dúvidas) sem
// precisar abrir o caderno na tela.
const questoesDoBlocoCache = new Map<string, string[]>();
const questoesDoBlocoInFlight = new Map<string, Promise<string[]>>();

function getChildBlockTitle(child: NotionAPIBlock): string {
  return (
    richText(child.toggle?.rich_text) ||
    richText(child.heading_1?.rich_text) ||
    richText(child.heading_2?.rich_text) ||
    richText(child.heading_3?.rich_text) ||
    richText(child.callout?.rich_text) ||
    richText(child.bulleted_list_item?.rich_text) ||
    richText(child.numbered_list_item?.rich_text) ||
    richText(child.paragraph?.rich_text) ||
    child.child_page?.title ||
    ""
  );
}

function isNavigableNotionContainer(child: NotionAPIBlock): boolean {
  if (child.type === "toggle" || child.type === "child_page") return true;
  return Boolean(
    child.has_children &&
      (child.type === "heading_1" ||
        child.type === "heading_2" ||
        child.type === "heading_3" ||
        child.type === "callout" ||
        child.type === "bulleted_list_item" ||
        child.type === "numbered_list_item")
  );
}

async function revalidateQuestaoIds(rootBlockId: string, force = false): Promise<string[]> {
  const clean = extractNotionBlockId(rootBlockId).replace(/-/g, "");
  const ids: string[] = [];

  async function walk(blockId: string) {
    const rawChildren = await fetchChildren(blockId, force, true);
    const children = await unwrapNotionContainers(rawChildren, force, true);
    const promises: Promise<void>[] = [];
    for (const child of children) {
      if (!isNavigableNotionContainer(child)) continue;
      const rawTitle = getChildBlockTitle(child);
      if (rawTitle.toLowerCase().includes("resposta")) continue;
      const { emojis: textEmojis } = parseQuestaoTitle(rawTitle);
      const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
      const categoryKey = detectCategory([...iconEmoji, ...textEmojis]);
      if (categoryKey) {
        ids.push(child.id);
      } else if (child.has_children) {
        promises.push(walk(child.id));
      }
    }
    if (promises.length > 0) await Promise.all(promises);
  }

  await walk(clean);
  questoesDoBlocoCache.set(clean, ids);
  setLocalNotionCache(`ids_${clean}`, ids);
  if (ids.length > 0) {
    setSupabaseNotionCache(`ids_${clean}`, ids).catch(() => {});
  }
  return ids;
}

async function getIdsFromBancoTable(targetId: string): Promise<string[] | null> {
  try {
    await ensureBancoIdsLoaded();
    const clean = extractNotionBlockId(targetId).replace(/-/g, "");
    const byRoot = bancoIdsByRootCache.get(clean);
    if (byRoot && byRoot.length > 0) return byRoot;
    const byCaso = bancoIdsByCasoCache.get(clean);
    if (byCaso && byCaso.length > 0) return byCaso;
  } catch (e) {}
  return null;
}

async function collectQuestaoIds(rootBlockId: string, force = false): Promise<string[]> {
  const clean = extractNotionBlockId(rootBlockId).replace(/-/g, "");

  if (force) {
    questoesDoBlocoCache.delete(clean);
    questoesDoBlocoInFlight.delete(clean);
    try {
      localStorage.removeItem(`notion_c_ids_${clean}`);
      sessionStorage.removeItem(`notion_c_ids_${clean}`);
    } catch(e){}
    if (await isNotionEnabled()) {
      return revalidateQuestaoIds(rootBlockId, true);
    }
  }

  if (questoesDoBlocoCache.has(clean)) {
    return questoesDoBlocoCache.get(clean)!;
  }

  const local = getLocalNotionCache(`ids_${clean}`);
  if (local && local.data && Array.isArray(local.data) && local.data.length > 0) {
    questoesDoBlocoCache.set(clean, local.data);
    return local.data;
  }

  if (!force && questoesDoBlocoInFlight.has(clean)) {
    return questoesDoBlocoInFlight.get(clean)!;
  }

  const loadPromise = (async (): Promise<string[]> => {
    // 1. Supabase primeiro: tabela estruturada notion_questoes_banco (1 query em lote)
    const bancoIds = await getIdsFromBancoTable(rootBlockId);
    if (bancoIds && bancoIds.length > 0) {
      questoesDoBlocoCache.set(clean, bancoIds);
      setLocalNotionCache(`ids_${clean}`, bancoIds);
      return bancoIds;
    }

    // 2. Supabase cache pré-calculado (notion_cache_blocos)
    const sbCache = await getSupabaseNotionCache(`ids_${clean}`);
    if (sbCache && sbCache.data && Array.isArray(sbCache.data)) {
      questoesDoBlocoCache.set(clean, sbCache.data);
      setLocalNotionCache(`ids_${clean}`, sbCache.data);
      return sbCache.data;
    }

    // 3. Somente se não houver no Supabase, varre árvore (e busca do Notion se faltar)
    return revalidateQuestaoIds(rootBlockId, false);
  })().finally(() => {
    questoesDoBlocoInFlight.delete(clean);
  });

  questoesDoBlocoInFlight.set(clean, loadPromise);
  return loadPromise;
}

// Igual à varredura acima, mas coleta os dados necessários para desenhar o
// "Gabarito e Navegação" por caso: número, tópico, categoria e o nome do
// toggle-pai imediato (o "caso"/"subcaso" que agrupa aquele conjunto de questões).
interface QuestaoResumo {
  id: string;
  numero: string;
  topic: string;
  categoryKey: CategoryKey;
  caseLabel: string;
}
interface QuestaoDetalhesResult {
  itens: QuestaoResumo[];
  caseIcons: Record<string, string>;
}
const questoesDetalhesCache = new Map<string, QuestaoDetalhesResult>();
const questoesDetalhesInFlight = new Map<string, Promise<QuestaoDetalhesResult>>();

async function getDetailsFromBancoTable(rootBlockId: string): Promise<QuestaoDetalhesResult | null> {
  try {
    const clean = extractNotionBlockId(rootBlockId).replace(/-/g, "");
    const { data, error } = await supabase
      .from("notion_questoes_banco")
      .select("id, numero, topico, categoria, caso_nome")
      .or(`bloco_raiz_id.eq.${rootBlockId},bloco_raiz_id.eq.${clean}`);

    if (!error && data && data.length > 0) {
      const itens: QuestaoResumo[] = data.map((d: any) => ({
        id: d.id,
        numero: d.numero || "",
        topic: d.topico || "",
        categoryKey: (d.categoria || "media") as CategoryKey,
        caseLabel: d.caso_nome || "Geral",
      }));
      const caseIcons: Record<string, string> = {};
      return { itens, caseIcons };
    }
  } catch (e) {}
  return null;
}

async function revalidateQuestaoDetails(rootBlockId: string, force = false): Promise<QuestaoDetalhesResult> {
  const clean = extractNotionBlockId(rootBlockId).replace(/-/g, "");
  const itens: QuestaoResumo[] = [];
  const caseIcons: Record<string, string> = {};

  async function walk(blockId: string, parentLabel: string) {
    const rawChildren = await fetchChildren(blockId, force, true);
    const children = await unwrapNotionContainers(rawChildren, force, true);
    const promises: Promise<void>[] = [];
    for (const child of children) {
      if (!isNavigableNotionContainer(child)) continue;
      const rawTitle = getChildBlockTitle(child);
      if (rawTitle.toLowerCase().includes("resposta")) continue;
      const { emojis: textEmojis, numero, topic } = parseQuestaoTitle(rawTitle);
      const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
      const categoryKey = detectCategory([...iconEmoji, ...textEmojis]);
      if (categoryKey) {
        itens.push({ id: child.id, numero, topic, categoryKey, caseLabel: parentLabel });
      } else {
        const label = rawTitle || "Sem nome";
        if (!(label in caseIcons) && child.icon?.type === "emoji" && child.icon.emoji) {
          caseIcons[label] = child.icon.emoji;
        }
        if (child.has_children) promises.push(walk(child.id, label));
      }
    }
    if (promises.length > 0) await Promise.all(promises);
  }

  await walk(clean, "Geral");
  const result: QuestaoDetalhesResult = { itens, caseIcons };
  questoesDetalhesCache.set(clean, result);
  setLocalNotionCache(`det_${clean}`, result);
  if (itens.length > 0) {
    setSupabaseNotionCache(`det_${clean}`, result).catch(() => {});
  }
  return result;
}

async function collectQuestaoDetails(rootBlockId: string, force = false): Promise<QuestaoDetalhesResult> {
  const clean = extractNotionBlockId(rootBlockId).replace(/-/g, "");

  if (force) {
    questoesDetalhesCache.delete(clean);
    questoesDetalhesInFlight.delete(clean);
    try {
      localStorage.removeItem(`notion_c_det_${clean}`);
      sessionStorage.removeItem(`notion_c_det_${clean}`);
    } catch(e){}
    if (await isNotionEnabled()) {
      return revalidateQuestaoDetails(rootBlockId, true);
    }
  }

  if (questoesDetalhesCache.has(clean)) {
    return questoesDetalhesCache.get(clean)!;
  }

  const local = getLocalNotionCache(`det_${clean}`);
  if (local && local.data && Array.isArray(local.data.itens) && local.data.itens.length > 0) {
    questoesDetalhesCache.set(clean, local.data);
    return local.data;
  }

  if (!force && questoesDetalhesInFlight.has(clean)) {
    return questoesDetalhesInFlight.get(clean)!;
  }

  const loadPromise = (async (): Promise<QuestaoDetalhesResult> => {
    // 1. Supabase primeiro: tabela estruturada notion_questoes_banco
    const bancoDetails = await getDetailsFromBancoTable(rootBlockId);
    if (bancoDetails && bancoDetails.itens.length > 0) {
      questoesDetalhesCache.set(clean, bancoDetails);
      setLocalNotionCache(`det_${clean}`, bancoDetails);
      return bancoDetails;
    }

    // 2. Supabase cache pré-calculado (notion_cache_blocos)
    const sbCache = await getSupabaseNotionCache(`det_${clean}`);
    if (sbCache && sbCache.data) {
      questoesDetalhesCache.set(clean, sbCache.data);
      setLocalNotionCache(`det_${clean}`, sbCache.data);
      return sbCache.data;
    }

    // 3. Somente se não houver no Supabase, varrer e buscar no Notion
    return revalidateQuestaoDetails(rootBlockId);
  })().finally(() => {
    questoesDetalhesInFlight.delete(clean);
  });

  questoesDetalhesInFlight.set(clean, loadPromise);
  return loadPromise;
}

function QuestaoTitleLabel({ questaoId, blocksMap }: { questaoId: string; blocksMap: Map<string, string> }) {
  const [info, setInfo] = useState<QuestaoInfo | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    resolveQuestaoInfo(questaoId, blocksMap)
      .then(res => { if (active) setInfo(res); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [questaoId, blocksMap]);

  return (
    <div className="flex items-center gap-2.5 py-2 px-2.5 text-[12px] rounded-xl hover:bg-white/[0.03] transition-colors">
      <span className="shrink-0">{info?.emoji ?? "📄"}</span>
      {failed ? (
        <span className="text-slate-500 italic truncate">Questão indisponível ({questaoId.slice(0, 8)}…)</span>
      ) : (
        <div className="flex flex-col min-w-0 gap-0.5">
          <span className="text-[13px] font-normal text-slate-300 truncate">{info?.title ?? "Carregando…"}</span>
          {info?.blocoNome && (
            <span className="text-[11px] text-indigo-300/75 font-normal truncate">
              {info.blocoNome}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

interface SaveResolutionResult {
  ok: boolean;
  savedTo: "supabase" | "supabase_partial" | "local" | "none";
  message?: string;
}

function emitNotionSyncWarning(warning: string | null) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("notion-sync-warning", { detail: warning }));
  } catch {}
}

async function saveNotionResolutionRecord({
  questaoId,
  outcome,
  classification,
  user,
  updateClassification,
}: {
  questaoId: string;
  outcome: ResolutionOutcome;
  classification: CategoryKey | null;
  user?: any;
  updateClassification?: (questionId: string, c: CategoryKey | null) => Promise<void>;
}): Promise<SaveResolutionResult> {
  let currentUser = user;
  if (!currentUser && isSupabaseConfigured) {
    try {
      const { data } = await supabase.auth.getUser();
      currentUser = data?.user;
    } catch {}
  }

  const effectiveUserId: string | null = currentUser?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
  if (!effectiveUserId) {
    return {
      ok: false,
      savedTo: "none",
      message: "Entre na sua conta para salvar suas respostas e classificações no Supabase.",
    };
  }

  const canonQuestaoId = canonicalNotionId(questaoId) || questaoId;
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const time = now.toTimeString().slice(0, 8);
  const respostaUsuario =
    outcome === "acerto" ? "Acerto" : outcome === "nao_sei" ? "Não sei resolver" : "Erro";
  const correto =
    outcome === "acerto" ? "Sim" : outcome === "nao_sei" ? "Não sei" : "Não";
  const status =
    outcome === "acerto" ? "Acertei" : outcome === "nao_sei" ? "Não sei resolver" : "Errei";

  const fullPayload = {
    questao_id: canonQuestaoId,
    resposta_usuario: respostaUsuario,
    correto,
    data: date,
    horario: time,
    status,
    classificacao: classification,
    user_id: effectiveUserId,
  };
  const localEntry = {
    ...fullPayload,
    created_at: now.toISOString(),
  };

  if (!isSupabaseConfigured || !currentUser?.id) {
    appendLocalNotionResposta(effectiveUserId, localEntry);
    if (classification) {
      setLocalNotionClassification(effectiveUserId, canonQuestaoId, classification);
      void updateClassification?.(canonQuestaoId, classification).catch(() => {});
    }
    return {
      ok: true,
      savedTo: "local",
      message: "Salvo apenas neste navegador (Supabase não configurado para sincronizar com o celular).",
    };
  }

  try {
    const { error } = await supabase.from("notion_respostas").insert(fullPayload);
    if (error) {
      if (isMissingSupabaseColumnError(error)) {
        const legacyPayload = {
          questao_id: canonQuestaoId,
          resposta_usuario: respostaUsuario,
          correto,
          data: date,
          horario: time,
          status,
          user_id: currentUser.id,
        };
        let retry = await supabase.from("notion_respostas").insert(legacyPayload);
        if (retry.error && isMissingSupabaseColumnError(retry.error)) {
          retry = await supabase.from("notion_respostas").insert({
            questao_id: canonQuestaoId,
            correto,
            data: date,
            horario: time,
            user_id: currentUser.id,
          });
        }
        if (retry.error) {
          if (isMissingSupabaseTableError(retry.error) || isSupabaseFetchError(retry.error)) {
            appendLocalNotionResposta(currentUser.id, localEntry);
            if (classification) {
              setLocalNotionClassification(currentUser.id, canonQuestaoId, classification);
              void updateClassification?.(canonQuestaoId, classification).catch(() => {});
            }
            const msg = "Salvo apenas neste navegador: tabela notion_respostas não encontrada ou sem conexão no Supabase.";
            emitNotionSyncWarning(msg);
            return {
              ok: true,
              savedTo: "local",
              message: msg,
            };
          }
          emitNotionSyncWarning(`Erro ao salvar no Supabase: ${retry.error.message}`);
          return {
            ok: false,
            savedTo: "none",
            message: retry.error.message || "Erro ao salvar tentativa no Supabase.",
          };
        }

        appendLocalNotionResposta(currentUser.id, localEntry);
        if (classification) {
          setLocalNotionClassification(currentUser.id, canonQuestaoId, classification);
          void updateClassification?.(canonQuestaoId, classification).catch(() => {});
        }
        const partialMsg =
          "Salvo no Supabase! Execute setup_notion_blocks_admin.sql para adicionar a coluna 'classificacao' em notion_respostas.";
        emitNotionSyncWarning(partialMsg);
        return {
          ok: true,
          savedTo: "supabase_partial",
          message: partialMsg,
        };
      }

      if (isMissingSupabaseTableError(error) || isSupabaseFetchError(error)) {
        appendLocalNotionResposta(currentUser.id, localEntry);
        if (classification) {
          setLocalNotionClassification(currentUser.id, canonQuestaoId, classification);
          void updateClassification?.(canonQuestaoId, classification).catch(() => {});
        }
        const msg = "Salvo apenas neste navegador: tabela notion_respostas não encontrada no Supabase (execute setup_notion_blocks_admin.sql).";
        emitNotionSyncWarning(msg);
        return {
          ok: true,
          savedTo: "local",
          message: msg,
        };
      }

      emitNotionSyncWarning(`Erro ao salvar no Supabase: ${error.message}`);
      return {
        ok: false,
        savedTo: "none",
        message: error.message || "Erro ao salvar resposta no Supabase.",
      };
    }

    emitNotionSyncWarning(null);
    if (classification) {
      setLocalNotionClassification(currentUser.id, canonQuestaoId, classification);
      void updateClassification?.(canonQuestaoId, classification).catch(() => {});
    }
    return {
      ok: true,
      savedTo: "supabase",
      message: "Registro salvo no Supabase!",
    };
  } catch (e: any) {
    if (isMissingSupabaseTableError(e) || isSupabaseFetchError(e)) {
      appendLocalNotionResposta(currentUser.id, localEntry);
      if (classification) {
        setLocalNotionClassification(currentUser.id, canonQuestaoId, classification);
        void updateClassification?.(canonQuestaoId, classification).catch(() => {});
      }
      const msg = "Salvo apenas neste navegador (sem conexão com o Supabase).";
      emitNotionSyncWarning(msg);
      return {
        ok: true,
        savedTo: "local",
        message: msg,
      };
    }
    return {
      ok: false,
      savedTo: "none",
      message: e?.message || "Erro inesperado ao salvar tentativa.",
    };
  }
}

function NotionAttemptRecorder({
  questaoId,
  user,
  currentCategory,
  isDuvida = false,
  recordingDuvida = false,
  onToggleDuvida,
  onSaved,
  compact = false,
}: {
  questaoId: string;
  user?: any;
  currentCategory?: CategoryKey | null;
  isDuvida?: boolean;
  recordingDuvida?: boolean;
  onToggleDuvida?: () => Promise<void> | void;
  onSaved?: () => void;
  compact?: boolean;
}) {
  const { overrides, updateClassification } = useContext(ClassificationContext);
  const canonId = canonicalNotionId(questaoId) || questaoId;
  const [selectedOutcome, setSelectedOutcome] = useState<ResolutionOutcome | null>(null);
  const [selectedClassification, setSelectedClassification] = useState<CategoryKey | null>(
    overrides.get(canonId) ?? overrides.get(questaoId) ?? currentCategory ?? null
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setSelectedOutcome(null);
    setSelectedClassification(overrides.get(canonId) ?? overrides.get(questaoId) ?? currentCategory ?? null);
    setFeedback(null);
  }, [canonId, questaoId, currentCategory, overrides]);

  const handleChooseOutcome = (outcome: ResolutionOutcome) => {
    setFeedback(null);
    setSelectedOutcome(outcome);
    if (!selectedClassification) {
      setSelectedClassification(overrides.get(canonId) ?? overrides.get(questaoId) ?? currentCategory ?? null);
    }
  };

  const handleConfirmSave = async () => {
    if (!selectedOutcome || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await saveNotionResolutionRecord({
        questaoId,
        outcome: selectedOutcome,
        classification: selectedClassification,
        user,
        updateClassification,
      });

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: res.message || "Não foi possível salvar o registro.",
        });
        return;
      }

      setFeedback({
        type: res.savedTo === "supabase" ? "success" : "warning",
        text: res.message || "Salvo!",
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("notion-question-answered", {
            detail: {
              questaoId: canonId,
              outcome: selectedOutcome,
              isCorrect: selectedOutcome === "acerto",
            },
          })
        );
      }
      setSelectedOutcome(null);
      onSaved?.();
      setTimeout(() => {
        setFeedback((prev) => (prev?.type === "success" ? null : prev));
      }, 3500);
    } finally {
      setSaving(false);
    }
  };

  const outcomeLabel =
    selectedOutcome === "acerto"
      ? "Acertei"
      : selectedOutcome === "nao_sei"
      ? "Não sei resolver"
      : selectedOutcome === "erro"
      ? "Errei"
      : "";
  const chosenCatMeta = getCategoryMetaByKey(selectedClassification);

  return (
    <div className="flex flex-col gap-2.5 w-full">
      <div className="flex items-center gap-2 flex-wrap">
        <span className={`${compact ? "text-[11.5px]" : "text-xs"} text-slate-400 font-normal mr-auto`}>
          Registrar resolução:
        </span>

        {onToggleDuvida && (
          <button
            type="button"
            onClick={() => void onToggleDuvida()}
            disabled={recordingDuvida || saving}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11.5px] font-normal transition-colors disabled:opacity-50 border ${
              isDuvida
                ? "bg-amber-500/15 text-amber-200 border-amber-400/30"
                : "bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.08] text-slate-300"
            }`}
          >
            <Flag size={11} className={isDuvida ? "fill-amber-400 text-amber-400" : "text-slate-400"} /> Em dúvida
          </button>
        )}

        <button
          type="button"
          onClick={() => handleChooseOutcome("acerto")}
          disabled={saving}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11.5px] font-normal transition-colors disabled:opacity-50 ${
            selectedOutcome === "acerto"
              ? "bg-emerald-500/25 border-emerald-400/60 text-emerald-100 ring-1 ring-emerald-400/30"
              : "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/25 text-emerald-200"
          }`}
        >
          <Check size={12} className="text-emerald-400" /> Acertei
        </button>

        <button
          type="button"
          onClick={() => handleChooseOutcome("erro")}
          disabled={saving}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11.5px] font-normal transition-colors disabled:opacity-50 ${
            selectedOutcome === "erro"
              ? "bg-rose-500/25 border-rose-400/60 text-rose-100 ring-1 ring-rose-400/30"
              : "bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/25 text-rose-200"
          }`}
        >
          <X size={12} className="text-rose-400" /> Errei
        </button>

        <button
          type="button"
          onClick={() => handleChooseOutcome("nao_sei")}
          disabled={saving}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11.5px] font-normal transition-colors disabled:opacity-50 ${
            selectedOutcome === "nao_sei"
              ? "bg-amber-500/25 border-amber-400/60 text-amber-100 ring-1 ring-amber-400/30"
              : "bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/25 text-amber-200"
          }`}
        >
          <HelpCircle size={12} className="text-amber-400" /> Não sei resolver
        </button>
      </div>

      {selectedOutcome && (
        <div className="rounded-xl border border-white/[0.10] bg-[#161616] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-[11.5px] text-slate-300">
              <Tag size={12} className="text-indigo-300 shrink-0" />
              <span>Classificação (opcional) — confirme em &ldquo;Salvar Registro&rdquo;:</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedClassification(null)}
              className={`text-[10.5px] px-2 py-0.5 rounded-md border transition-colors ${
                selectedClassification === null
                  ? "border-white/20 bg-white/10 text-slate-100"
                  : "border-white/[0.06] text-slate-400 hover:text-slate-200"
              }`}
            >
              Sem classificação
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => {
              const active = selectedClassification === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  disabled={saving}
                  onClick={() => setSelectedClassification(active ? null : cat.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border transition-all ${
                    active
                      ? "bg-white/[0.14] border-white/35 text-white font-medium shadow-sm"
                      : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:bg-white/[0.08]"
                  }`}
                  style={active ? { borderColor: `${cat.color}99`, backgroundColor: `${cat.color}26` } : undefined}
                >
                  {cat.icon ? (
                    <span className="text-[11px] leading-none">{cat.icon}</span>
                  ) : (
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                  )}
                  <span style={{ color: active ? "#f8fafc" : cat.textColor }}>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06] flex-wrap">
            <span className="text-[11px] text-slate-400">
              Registro:{" "}
              <strong className="text-slate-200 font-medium">{outcomeLabel}</strong>
              {chosenCatMeta && (
                <>
                  {" "}•{" "}
                  <span style={{ color: chosenCatMeta.textColor }}>
                    {chosenCatMeta.icon ? `${chosenCatMeta.icon} ` : ""}
                    {chosenCatMeta.label}
                  </span>
                </>
              )}
            </span>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={saving}
                onClick={() => setSelectedOutcome(null)}
                className="px-2.5 py-1 rounded-lg text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmSave()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11.5px] font-medium transition-colors disabled:opacity-50"
              >
                {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                <span>{saving ? "Salvando..." : "Salvar Registro"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[11.5px] ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
              : feedback.type === "warning"
              ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
              : "bg-rose-500/10 border-rose-500/30 text-rose-200"
          }`}
        >
          {feedback.type === "success" ? (
            <Check size={13} className="text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle size={13} className={feedback.type === "warning" ? "text-amber-400 shrink-0" : "text-rose-400 shrink-0"} />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
}

function ImagemLightbox({
  url,
  imageUrls,
  enunciadoText,
  loading = false,
  onClose,
  onNext,
  onPrev,
  hasNext = false,
  hasPrev = false,
  questaoNumero,
  questaoTopic,
  caseLabel,
  respostaText,
  respostaImageUrls,
  user,
  questaoId,
  initialCategoryKey,
  isDuvida = false,
  onToggleDuvida,
  onAnswered,
}: {
  url: string;
  imageUrls?: string[];
  enunciadoText?: string;
  loading?: boolean;
  onClose: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  hasNext?: boolean;
  hasPrev?: boolean;
  questaoNumero?: string;
  questaoTopic?: string;
  caseLabel?: string;
  respostaText?: string;
  respostaImageUrls?: string[];
  user?: any;
  questaoId?: string;
  initialCategoryKey?: CategoryKey;
  isDuvida?: boolean;
  onToggleDuvida?: (questaoId: string, marcar: boolean) => Promise<void>;
  onAnswered?: () => void;
}) {
  const [scale, setScale] = useState(1);
  const [isFullWidth, setIsFullWidth] = useState(false); // Default to Modo Ajustado!
  const [showResposta, setShowResposta] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const touchStateRef = useRef<{ x: number; y: number; startX: number; startY: number; panning: boolean }>({
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    panning: false,
  });

  const [recordingDuvida, setRecordingDuvida] = useState(false);
  const [localDuvida, setLocalDuvida] = useState(isDuvida);

  const [antiBrilho, toggleAntiBrilho] = useAntiBrilhoMode();

  useEffect(() => {
    setLocalDuvida(isDuvida);
  }, [isDuvida, questaoId]);

  // Fecha o painel de resposta ao navegar para outra questão
  useEffect(() => {
    setShowResposta(false);
    setScale(1);
    setPosition({ x: 0, y: 0 });
  }, [questaoId]);

  const handleToggleDuvidaLocal = async () => {
    if (!user || !questaoId || !onToggleDuvida) return;
    setRecordingDuvida(true);
    try {
      await onToggleDuvida(questaoId, !localDuvida);
      setLocalDuvida(prev => !prev);
    } finally {
      setRecordingDuvida(false);
    }
  };

  const handleZoomIn = () => setScale(prev => Math.min(prev + 0.25, 4));
  const handleZoomOut = () => setScale(prev => Math.max(prev - 0.25, 0.5));
  const handleReset = () => { setScale(1); setPosition({ x: 0, y: 0 }); setIsFullWidth(false); };

  const toggleFullWidth = () => {
    setIsFullWidth(prev => !prev);
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "+" || e.key === "=") handleZoomIn();
      if (e.key === "-") handleZoomOut();
      if (e.key === "0") handleReset();
      if (e.key.toLowerCase() === "f") toggleFullWidth();
      if (e.key.toLowerCase() === "r") setShowResposta(prev => !prev);
      if (e.key.toLowerCase() === "b") toggleAntiBrilho();
      if ((e.key === "ArrowRight" || e.key === "PageDown") && hasNext && onNext) {
        onNext();
      }
      if ((e.key === "ArrowLeft" || e.key === "PageUp") && hasPrev && onPrev) {
        onPrev();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, onNext, onPrev, hasNext, hasPrev, antiBrilho]);

  const getImageFilterStyle = () => {
    if (antiBrilho === 'noturno') {
      return {
        filter: 'invert(0.92) hue-rotate(180deg) brightness(0.95) contrast(1.15)',
      };
    }
    return {
      filter: 'brightness(0.83) contrast(1.1) saturate(0.9)',
    };
  };

  const getImageCardBgClass = () => {
    if (antiBrilho === 'noturno') {
      return 'bg-[#191919] border border-white/10';
    }
    return 'bg-[#202020]/95 border border-white/10';
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.deltaY < 0) {
      setScale(prev => Math.min(prev + 0.15, 4));
    } else {
      setScale(prev => Math.max(prev - 0.15, 0.5));
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale > 1 || isFullWidth) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      setPosition({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    }
  };

  const handleMouseUp = () => setIsDragging(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStateRef.current = {
      x: t.clientX,
      y: t.clientY,
      startX: t.clientX - position.x,
      startY: t.clientY - position.y,
      panning: scale > 1 || isFullWidth,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    if (touchStateRef.current.panning) {
      const t = e.touches[0];
      setPosition({
        x: t.clientX - touchStateRef.current.startX,
        y: t.clientY - touchStateRef.current.startY,
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStateRef.current.panning || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStateRef.current.x;
    const dy = t.clientY - touchStateRef.current.y;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && hasNext && onNext) onNext();
      else if (dx > 0 && hasPrev && onPrev) onPrev();
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-[#141414]/95 flex flex-col items-center justify-between select-none"
      onWheel={handleWheel}
      onMouseUp={handleMouseUp}
    >
      {/* Top Bar Controls */}
      <div className="w-full px-3 sm:px-5 py-2.5 flex items-center gap-2 sm:gap-3 bg-[#191919] border-b border-white/[0.07] z-30 overflow-hidden" style={{ minHeight: 48 }}>
        {/* Left Info — shrink aggressively */}
        <div className="flex items-center gap-2 text-slate-100 font-normal text-[12.5px] shrink min-w-0 overflow-hidden">
          <Maximize2 size={14} className="text-indigo-400/80 shrink-0 hidden sm:block" />
          <span className="truncate max-w-[90px] sm:max-w-xs tabular-nums">
            {questaoNumero ? `Q${questaoNumero}` : "Imagem"}
            {questaoTopic ? ` — ${questaoTopic}` : ""}
          </span>
          {caseLabel && (
            <span className="hidden md:inline-block text-[11.5px] text-slate-400 font-normal shrink-0 truncate max-w-[140px]">
              · {caseLabel}
            </span>
          )}
        </div>

        {/* Toolbar Center — scrollable horizontally, no wrap */}
        <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/[0.08] shrink-0 overflow-x-auto no-scrollbar max-w-[calc(100vw-170px)] sm:max-w-none">
          {hasPrev && onPrev && (
            <button
              onClick={onPrev}
              title="Questão Anterior (←)"
              className="px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-200 hover:text-white border border-indigo-400/25 transition-colors text-xs font-normal flex items-center gap-1 shrink-0"
            >
              <ChevronLeft size={14} />
            </button>
          )}

          <button
            onClick={handleZoomOut}
            title="Diminuir zoom (-)"
            className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors shrink-0"
          >
            <ZoomOut size={14} />
          </button>

          <span className="text-[11.5px] font-mono font-normal text-slate-300 px-1.5 min-w-[40px] text-center tabular-nums shrink-0">
            {Math.round(scale * 100)}%
          </span>

          <button
            onClick={handleZoomIn}
            title="Aumentar zoom (+)"
            className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors shrink-0"
          >
            <ZoomIn size={14} />
          </button>

          <div className="w-px h-4 bg-white/[0.12] my-auto mx-0.5 shrink-0" />

          {/* Modo Ajustado / 100% Tela Cheia */}
          <button
            onClick={toggleFullWidth}
            title="Alternar Modo de Visualização (Tecla F)"
            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-normal flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap ${
              !isFullWidth
                ? "bg-indigo-500/20 text-indigo-100 border border-indigo-400/30"
                : "hover:bg-white/10 text-slate-300 border border-transparent"
            }`}
          >
            {!isFullWidth ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            <span className="hidden sm:inline">{!isFullWidth ? "Ajustado" : "Tela Cheia"}</span>
          </button>

          {/* Anti-Brilho / Filtro Noturno */}
          <button
            onClick={toggleAntiBrilho}
            title="Alternar Filtro Anti-Brilho / Modo Noturno (Tecla B)"
            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-normal flex items-center gap-1.5 transition-colors border shrink-0 whitespace-nowrap ${
              antiBrilho === 'noturno'
                ? "bg-indigo-500/18 text-indigo-200 border-indigo-400/30"
                : "bg-amber-500/15 text-amber-200 border-amber-400/25"
            }`}
          >
            {antiBrilho === 'noturno' ? (
              <Moon size={12} className="text-indigo-300" />
            ) : (
              <Sun size={12} className="text-amber-300" />
            )}
            <span className="hidden sm:inline">{antiBrilho === 'noturno' ? "Noturno" : "Anti-Brilho"}</span>
          </button>

          <button
            onClick={handleReset}
            title="Resetar Zoom (0)"
            className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors shrink-0"
          >
            <RotateCcw size={12} />
          </button>

          {hasNext && onNext && (
            <button
              onClick={onNext}
              title="Próxima Questão (→)"
              className="px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-200 hover:text-white border border-indigo-400/25 transition-colors text-xs font-normal flex items-center gap-1 shrink-0"
            >
              <ChevronRight size={14} />
            </button>
          )}
        </div>

        {/* Action Right: Revelar Resposta & Close — always pinned right, never hidden */}
        <div className="flex items-center gap-2 ml-auto shrink-0">
          <button
            onClick={() => setShowResposta(v => !v)}
            title="Revelar ou Ocultar Resposta (Tecla R)"
            className={`px-3 py-1.5 rounded-xl text-[12px] font-normal flex items-center gap-1.5 transition-colors border shrink-0 whitespace-nowrap ${
              showResposta
                ? "bg-emerald-500/15 text-emerald-200 border-emerald-400/30"
                : "bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border-white/[0.10]"
            }`}
          >
            {showResposta ? <EyeOff size={14} className="text-emerald-400" /> : <Eye size={14} className="text-slate-400" />}
            <span className="hidden sm:inline">{showResposta ? "Ocultar Resposta" : "Revelar Resposta"}</span>
          </button>

          <button
            onClick={onClose}
            title="Fechar (Esc)"
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-white/[0.04] hover:bg-rose-500/20 text-slate-400 hover:text-rose-200 border border-white/[0.08] hover:border-rose-400/30 transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        </div>
      </div>


      {/* Main Image View & Side-by-Side Split Screen Answer Panel Area */}
      <div className="relative flex-1 w-full h-full overflow-hidden flex flex-col md:flex-row items-center justify-between min-h-0">
        {/* Left/Top Question Image Container */}
        <div
          className={`relative overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing p-2 sm:p-4 min-w-0 min-h-0 ${
            scale > 1 || isFullWidth ? "touch-none" : "touch-pan-y"
          } ${
            showResposta
              ? "w-full h-1/2 border-b md:border-b-0 md:h-full md:w-1/2 md:border-r border-white/10"
              : "w-full h-full flex-1"
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          {/* Floating Side Arrows for Next/Prev (Desktop/Tablet) */}
          {hasPrev && onPrev && (
            <button
              onClick={(e) => { e.stopPropagation(); onPrev(); }}
              title="Questão Anterior (←)"
              className="hidden sm:flex absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#242424]/95 hover:bg-[#2c2c2c] text-slate-200 hover:text-white items-center justify-center border border-white/10 transition-colors"
            >
              <ChevronLeft size={24} />
            </button>
          )}

          {hasNext && onNext && (
            <button
              onClick={(e) => { e.stopPropagation(); onNext(); }}
              title="Próxima Questão (→)"
              className="hidden sm:flex absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#242424]/95 hover:bg-[#2c2c2c] text-slate-200 hover:text-white items-center justify-center border border-white/10 transition-colors"
            >
              <ChevronRight size={24} />
            </button>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 p-8 rounded-2xl bg-[#202020]/95 border border-white/10">
              <Loader2 size={36} className="animate-spin text-indigo-400" />
              <span className="text-xs font-normal text-slate-300">Carregando questão...</span>
            </div>
          ) : (() => {
            const allImgs = (imageUrls && imageUrls.length > 0 ? imageUrls : url ? [url] : []).filter(u => u && u.trim() !== "");
            const hasText = Boolean(enunciadoText && enunciadoText.trim() !== "");
            if (!hasText && allImgs.length === 0) {
              return (
                <div className="text-slate-400 italic text-xs bg-[#202020]/90 px-4 py-3 rounded-xl border border-white/10">
                  Sem enunciado ou imagem registrada para esta questão
                </div>
              );
            }
            if (hasText && allImgs.length === 0) {
              return (
                <div className="max-w-2xl w-full max-h-[80vh] overflow-y-auto custom-scrollbar p-6 sm:p-8 rounded-2xl bg-[#202020] border border-white/10 select-text">
                  <p className="text-sm sm:text-base text-slate-100 whitespace-pre-wrap leading-relaxed">
                    {enunciadoText}
                  </p>
                </div>
              );
            }
            return (
              <div className={`w-full h-full flex flex-col items-center ${hasText || allImgs.length > 1 ? "overflow-y-auto custom-scrollbar gap-4 py-4 px-2" : "justify-center"}`}>
                {hasText && (
                  <div className="max-w-3xl w-full p-4 sm:p-5 rounded-2xl bg-[#202020] border border-white/10 shrink-0 select-text">
                    <p className="text-xs sm:text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">
                      {enunciadoText}
                    </p>
                  </div>
                )}
                {allImgs.map((imgSrc, idx) => (
                  <img
                    key={`${imgSrc}-${idx}`}
                    src={imgSrc.trim()}
                    alt={`Imagem da questão ${idx + 1}`}
                    draggable={false}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    style={
                      allImgs.length === 1 && !hasText
                        ? {
                            transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
                            ...getImageFilterStyle(),
                          }
                        : getImageFilterStyle()
                    }
                    className={`${getImageCardBgClass()} rounded-xl object-contain ${
                      allImgs.length > 1 || hasText
                        ? "max-w-[92%] max-h-[70vh]"
                        : showResposta
                        ? "max-w-[95%] max-h-[82vh]"
                        : isFullWidth
                        ? "w-full h-full max-w-none max-h-none"
                        : "max-w-[95vw] max-h-[85vh]"
                    }`}
                  />
                ))}
              </div>
            );
          })()}
        </div>

        {/* Right/Bottom Answer Screen Panel */}
        {showResposta && (
          <div className="w-full h-1/2 md:h-full md:w-1/2 flex-1 bg-[#1b1b1b] p-4 sm:p-7 z-40 text-slate-100 flex flex-col gap-4 overflow-y-auto custom-scrollbar shrink-0 min-w-0 border-t md:border-t-0 md:border-l border-white/[0.08]">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08] shrink-0 gap-2">
              <span className="text-sm sm:text-base font-normal text-emerald-300 flex items-center gap-2 truncate">
                <Eye size={15} className="text-emerald-400 shrink-0" />
                Resposta e Gabarito {questaoNumero ? `— Q${questaoNumero}` : ""}
              </span>
              <button
                onClick={() => setShowResposta(false)}
                className="text-slate-400 hover:text-white text-xs p-1.5 rounded-lg hover:bg-white/[0.07] transition-colors shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Respostas com Imagem */}
            {respostaImageUrls && respostaImageUrls.filter(u => u && u.trim() !== "").length > 0 && (
              <div className="flex flex-col gap-4">
                {respostaImageUrls.filter(u => u && u.trim() !== "").map((rUrl, i) => (
                  <img
                    key={i}
                    src={rUrl.trim()}
                    alt={`Resposta ${i + 1}`}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    style={getImageFilterStyle()}
                    className={`w-full rounded-xl border border-white/[0.08] object-contain max-h-[55vh] ${
                      antiBrilho === 'noturno' ? 'bg-[#191919]' : 'bg-[#202020]'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* Resposta em Texto / Explicação */}
            {respostaText ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.025] border border-white/[0.07]">
                <p className="text-sm sm:text-[15px] font-normal text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {respostaText}
                </p>
              </div>
            ) : (!respostaImageUrls || respostaImageUrls.length === 0) ? (
              <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/[0.05] text-center">
                <p className="text-xs text-slate-400 italic">Nenhuma resposta registrada no Notion.</p>
              </div>
            ) : null}

            {/* Registro de Tentativas do Usuário no Rodapé do Painel */}
            {questaoId && (
              <div className="mt-auto pt-4 border-t border-white/[0.08] shrink-0">
                <NotionAttemptRecorder
                  questaoId={questaoId}
                  user={user}
                  currentCategory={initialCategoryKey}
                  isDuvida={localDuvida}
                  recordingDuvida={recordingDuvida}
                  onToggleDuvida={onToggleDuvida ? handleToggleDuvidaLocal : undefined}
                  onSaved={onAnswered}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer hint */}
      <div className="hidden sm:flex w-full px-5 py-2.5 bg-[#191919] border-t border-white/[0.05] text-[11px] text-slate-500 font-normal z-20 items-center justify-center gap-5 text-center flex-wrap">
        <span><span className="text-indigo-300/90">Modo Ajustado</span> ativo por padrão</span>
        <span>· <kbd className="px-1.5 py-0.5 bg-white/[0.06] text-amber-300/90 rounded font-mono text-[10px]">B</kbd> Anti-Brilho</span>
        <span>· <kbd className="px-1.5 py-0.5 bg-white/[0.06] rounded font-mono text-[10px] text-slate-300">←</kbd> / <kbd className="px-1.5 py-0.5 bg-white/[0.06] rounded font-mono text-[10px] text-slate-300">→</kbd> Navegar</span>
        <span>· <kbd className="px-1.5 py-0.5 bg-white/[0.06] text-emerald-300/90 rounded font-mono text-[10px]">R</kbd> Revelar resposta</span>
      </div>
    </div>,
    document.body
  );
}

function ZoomedQuestaoWrapper({
  questao,
  user,
  isDuvida,
  duvidasIds,
  onToggleDuvida,
  onAnswered,
  onClose,
  onNext,
  onPrev,
  hasNext,
  hasPrev,
  initialUrl,
  initialRespostaText,
  initialRespostaImageUrls,
}: {
  questao: Questao;
  user?: any;
  isDuvida?: boolean;
  duvidasIds?: Set<string>;
  onToggleDuvida?: (questaoId: string, marcar: boolean) => Promise<void>;
  onAnswered?: () => void;
  onClose: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  hasNext?: boolean;
  hasPrev?: boolean;
  initialUrl?: string;
  initialRespostaText?: string;
  initialRespostaImageUrls?: string[];
}) {
  const getCachedZoomData = useCallback((q: Questao) => {
    const cached = fullQuestaoCache.get(q.id.replace(/-/g, ""))?.data;
    const validCached = cached && !isFullQuestaoExpired(cached) ? cached : undefined;
    const imgs = (q.imageUrls && q.imageUrls.length > 0)
      ? q.imageUrls
      : (validCached?.imgs && validCached.imgs.length > 0)
      ? validCached.imgs
      : initialUrl ? [initialUrl] : [];
    const textEnunc = q.enunciadoTexto || validCached?.textEnunciado;
    const rImgs = (q.respostaImageUrls && q.respostaImageUrls.length > 0)
      ? q.respostaImageUrls
      : (validCached?.rImgs && validCached.rImgs.length > 0)
      ? validCached.rImgs
      : initialRespostaImageUrls ?? [];
    const textResp = q.resposta || validCached?.textResp || initialRespostaText;
    return { imgs, textEnunc, rImgs, textResp, hasFullCache: Boolean(validCached && hasFullQuestaoContent(validCached)) };
  }, [initialUrl, initialRespostaImageUrls, initialRespostaText]);

  const initialSeed = getCachedZoomData(questao);
  const [imageUrls, setImageUrls] = useState<string[]>(initialSeed.imgs);
  const [enunciadoText, setEnunciadoText] = useState<string | undefined>(initialSeed.textEnunc);
  const [respostaImageUrls, setRespostaImageUrls] = useState<string[]>(initialSeed.rImgs);
  const [respostaText, setRespostaText] = useState<string | undefined>(initialSeed.textResp);
  const [loading, setLoading] = useState<boolean>(initialSeed.imgs.length === 0 && !initialSeed.textEnunc);

  useEffect(() => {
    let active = true;
    const seed = getCachedZoomData(questao);

    setImageUrls(seed.imgs);
    setEnunciadoText(seed.textEnunc);
    setRespostaImageUrls(seed.rImgs);
    setRespostaText(seed.textResp);
    preloadImageUrls(seed.imgs);
    preloadImageUrls(seed.rImgs);

    const alreadyHasCompleteData =
      seed.hasFullCache ||
      ((seed.imgs.length > 0 || Boolean(seed.textEnunc)) && (seed.rImgs.length > 0 || Boolean(seed.textResp)));

    if (alreadyHasCompleteData) {
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(seed.imgs.length === 0 && !seed.textEnunc);

    fetchQuestaoFullData(questao.id).then(result => {
      if (!active) return;
      if (result.imgs.length > 0) {
        setImageUrls(result.imgs);
        preloadImageUrls(result.imgs);
      }
      if (result.textEnunciado) setEnunciadoText(result.textEnunciado);
      if (result.rImgs.length > 0) {
        setRespostaImageUrls(result.rImgs);
        preloadImageUrls(result.rImgs);
      }
      if (result.textResp) setRespostaText(result.textResp);
      setLoading(false);
    }).catch(e => {
      console.error(e);
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [questao, getCachedZoomData]);


  const mainUrl = imageUrls[0] || initialUrl || "";

  return (
    <ImagemLightbox
      url={mainUrl}
      imageUrls={imageUrls}
      enunciadoText={enunciadoText}
      loading={loading}
      onClose={onClose}
      onNext={onNext}
      onPrev={onPrev}
      hasNext={hasNext}
      hasPrev={hasPrev}
      questaoNumero={questao.numero}
      questaoTopic={questao.topic}
      caseLabel={questao.caseLabel}
      respostaText={respostaText}
      respostaImageUrls={respostaImageUrls}
      user={user}
      questaoId={questao.id}
      initialCategoryKey={questao.categoryKey}
      isDuvida={isDuvida ?? (duvidasIds?.has(canonicalNotionId(questao.id)) || duvidasIds?.has(questao.id))}
      onToggleDuvida={onToggleDuvida}
      onAnswered={onAnswered}
    />
  );
}

function TreeBranchItem({ children }: {
  isFirst?: boolean;
  isLast?: boolean;
  elbowCenterPx?: number;
  children: ReactNode;
}) {
  return <div>{children}</div>;
}

const QuestaoRow = memo(function QuestaoRow({ 
  questao, 
  user,
  isDuvida,
  onToggleDuvida,
  onAnswered,
  stats,
  apenasComErros,
  statusFiltro = "todas",
  feitasHojeIds = [],
  startOpen = false,
  isAdmin = false,
  onMoveUp,
  onMoveDown,
  onDropQuestao,
  isFirst = false,
  isLast = false,
  onNextQuestion,
  onPrevQuestion,
  hasNextQuestion,
  hasPrevQuestion,
  rootBlockId,
  casoId,
  casoNome,
}: { 
  questao: Questao; 
  user: any;
  isDuvida: boolean;
  onToggleDuvida: (questaoId: string, marcar: boolean) => Promise<void>;
  onAnswered: () => void;
  stats?: QuestaoStats;
  apenasComErros?: boolean;
  statusFiltro?: NotionStatusFiltro;
  feitasHojeIds?: string[];
  startOpen?: boolean;
  isAdmin?: boolean;
  onMoveUp?: (id: string) => void;
  onMoveDown?: (id: string) => void;
  onDropQuestao?: (draggedId: string, targetId: string) => void;
  isFirst?: boolean;
  isLast?: boolean;
  onNextQuestion?: () => void;
  onPrevQuestion?: () => void;
  hasNextQuestion?: boolean;
  hasPrevQuestion?: boolean;
  rootBlockId?: string;
  casoId?: string;
  casoNome?: string;
}) {
  const { overrides, updateClassification, canEdit: canEditClassification, classificacaoFiltro } = useContext(ClassificationContext);
  const builder = useContext(BuilderActionsContext);
  const canonQuestaoId = canonicalNotionId(questao.id) || questao.id;
  const classification = overrides.get(canonQuestaoId) ?? overrides.get(questao.id) ?? null;
  const displayedCategory = stats?.ultimaClassificacao ?? classification ?? questao.categoryKey;
  const displayedCatMeta = getCategoryMetaByKey(displayedCategory) ?? getCategoryMetaByKey(questao.categoryKey);
  const [antiBrilho] = useAntiBrilhoMode();
  const [open, setOpen] = useState(startOpen);
  const [showResp, setShowResp] = useState(false);
  const [enunciadoTexto, setEnunciadoTexto] = useState<string | undefined>(questao.enunciadoTexto);
  const [imageUrls, setImageUrls] = useState<string[]>(questao.imageUrls ?? []);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [zoomTextOnly, setZoomTextOnly] = useState(false);
  const [respostaImageUrls, setRespostaImageUrls] = useState<string[]>(questao.respostaImageUrls ?? []);
  const [respostaText, setRespostaText] = useState<string | undefined>(questao.resposta);
  const [respostaToggleId, setRespostaToggleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);

  const [recordingDuvida, setRecordingDuvida] = useState(false);

  const [showHistorico, setShowHistorico] = useState(false);
  const [historico, setHistorico] = useState<HistoricoTentativa[] | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showRowMenu, setShowRowMenu] = useState(false);
  const [loadingHistorico, setLoadingHistorico] = useState(false);

  // Admin edit panel states
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminText, setAdminText] = useState('');
  const [adminImageUrl, setAdminImageUrl] = useState('');
  const [adminGabarito, setAdminGabarito] = useState('');
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminSaved, setAdminSaved] = useState(false);

  const fetchHistorico = useCallback(async () => {
    const effectiveUserId: string | null = user?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
    if (!effectiveUserId) return;
    setLoadingHistorico(true);
    const idVariants = getNotionIdVariants(questao.id);
    const targetCanon = canonicalNotionId(questao.id) || questao.id;
    const readLocalHistorico = (): HistoricoTentativa[] =>
      getLocalNotionRespostas(effectiveUserId)
        .filter((r: any) => canonicalNotionId(r.questao_id) === targetCanon || r.questao_id === questao.id)
        .map((r: any) => ({
          id: r.id,
          data: r.data,
          horario: r.horario,
          correto: r.correto,
          status: r.status ?? null,
          resposta_usuario: r.resposta_usuario ?? null,
          classificacao: normalizeCategoryKey(r.classificacao),
        }));

    if (!isSupabaseConfigured || !user?.id) {
      setHistorico(readLocalHistorico());
      setLoadingHistorico(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("notion_respostas")
        .select("id, data, horario, correto, status, resposta_usuario, classificacao, created_at")
        .in("questao_id", idVariants)
        .eq("user_id", user.id)
        .order("data", { ascending: false, nullsFirst: false })
        .order("horario", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false, nullsFirst: false });

      if (error) {
        if (isMissingSupabaseColumnError(error)) {
          let fallbackRes = await supabase
            .from("notion_respostas")
            .select("id, data, horario, correto, status, resposta_usuario")
            .in("questao_id", idVariants)
            .eq("user_id", user.id)
            .order("data", { ascending: false, nullsFirst: false })
            .order("horario", { ascending: false, nullsFirst: false });
          if (fallbackRes.error && isMissingSupabaseColumnError(fallbackRes.error)) {
            fallbackRes = await supabase
              .from("notion_respostas")
              .select("id, data, horario, correto")
              .in("questao_id", idVariants)
              .eq("user_id", user.id)
              .order("data", { ascending: false, nullsFirst: false })
              .order("horario", { ascending: false, nullsFirst: false }) as any;
          }
          if (fallbackRes.error) {
            if (isMissingSupabaseTableError(fallbackRes.error) || isSupabaseFetchError(fallbackRes.error)) {
              setHistorico(readLocalHistorico());
              return;
            }
            throw fallbackRes.error;
          }
          const localRows = readLocalHistorico();
          setHistorico(
            (fallbackRes.data ?? []).map((r: any) => {
              const matchedLocal = localRows.find(
                (lr) => lr.data === r.data && lr.horario?.slice(0, 5) === r.horario?.slice(0, 5)
              );
              return {
                id: r.id,
                data: r.data,
                horario: r.horario,
                correto: r.correto,
                status: r.status ?? null,
                resposta_usuario: r.resposta_usuario ?? null,
                classificacao: matchedLocal?.classificacao ?? null,
              };
            })
          );
          return;
        }
        if (isMissingSupabaseTableError(error) || isSupabaseFetchError(error)) {
          setHistorico(readLocalHistorico());
          return;
        }
        throw error;
      }

      setHistorico(
        (data ?? []).map((r: any) => ({
          id: r.id,
          data: r.data,
          horario: r.horario,
          correto: r.correto,
          status: r.status ?? null,
          resposta_usuario: r.resposta_usuario ?? null,
          classificacao: normalizeCategoryKey(r.classificacao),
        }))
      );
    } catch (e) {
      if (isMissingSupabaseTableError(e) || isSupabaseFetchError(e)) {
        setHistorico(readLocalHistorico());
        return;
      }
      console.error("Erro ao buscar histórico de respostas:", e);
    } finally {
      setLoadingHistorico(false);
    }
  }, [user?.id, questao.id]);

  const toggleHistorico = () => {
    setShowHistorico(v => {
      const next = !v;
      if (next) void fetchHistorico();
      return next;
    });
  };

  useEffect(() => {
    if (showHistorico) {
      void fetchHistorico();
    }
  }, [showHistorico, stats?.total, fetchHistorico]);

  const handleAdminSave = async () => {
    if (!adminGabarito && !adminText.trim() && !adminImageUrl.trim()) {
      alert("Preencha ao menos um campo (Gabarito, Texto ou Imagem) para salvar no Notion.");
      return;
    }

    setAdminSaving(true);
    setAdminSaved(false);

    try {
      const newBlocks: any[] = [];

      if (adminGabarito) {
        newBlocks.push({
          object: "block",
          type: "callout",
          callout: {
            rich_text: [
              {
                type: "text",
                text: { content: `Gabarito: ${adminGabarito}` },
                annotations: { bold: true }
              }
            ],
            icon: { type: "emoji", emoji: "✅" }
          }
        });
      }

      if (adminText.trim()) {
        newBlocks.push({
          object: "block",
          type: "paragraph",
          paragraph: {
            rich_text: [
              {
                type: "text",
                text: { content: adminText.trim() }
              }
            ]
          }
        });
      }

      if (adminImageUrl.trim()) {
        newBlocks.push({
          object: "block",
          type: "image",
          image: {
            type: "external",
            external: { url: adminImageUrl.trim() }
          }
        });
      }

      const questaoClean = questao.id.replace(/-/g, "");
      const targetToggleId = respostaToggleId ? respostaToggleId.replace(/-/g, "") : null;

      if (targetToggleId) {
        const res = await fetch(`/api/notion/blocks/${targetToggleId}/children`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ children: newBlocks })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || errData.message || `Notion HTTP ${res.status}`);
        }
        childrenCache.delete(targetToggleId);
      } else {
        const res = await fetch(`/api/notion/blocks/${questaoClean}/children`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            children: [
              {
                object: "block",
                type: "toggle",
                toggle: {
                  rich_text: [{ type: "text", text: { content: "Resposta 💡" } }],
                  children: newBlocks
                }
              }
            ]
          })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || errData.message || `Notion HTTP ${res.status}`);
        }
      }

      childrenCache.delete(questaoClean);

      setAdminSaved(true);
      setAdminText("");
      setAdminImageUrl("");
      setAdminGabarito("");

      setLoaded(false);
      setShowResp(true);

      setTimeout(() => setAdminSaved(false), 4000);
    } catch (e: any) {
      console.error("Erro ao salvar resposta no Notion:", e);
      alert("Erro ao salvar no Notion: " + (e.message || e));
    } finally {
      setAdminSaving(false);
    }
  };

  const handleToggleDuvidaLocal = async () => {
    if (!user && isSupabaseConfigured) return;
    setRecordingDuvida(true);
    try {
      await onToggleDuvida(questao.id, !isDuvida);
    } finally {
      setRecordingDuvida(false);
    }
  };

  const hasInlineData = (q: Questao) =>
    (q.imageUrls?.length ?? 0) > 0 ||
    Boolean(q.enunciadoTexto?.trim()) ||
    (q.respostaImageUrls?.length ?? 0) > 0 ||
    Boolean(q.resposta?.trim());

  const [loaded, setLoaded] = useState(() => hasInlineData(questao));
  const prevQuestaoIdRef = useRef(questao.id);

  useEffect(() => {
    const idChanged = prevQuestaoIdRef.current !== questao.id;
    prevQuestaoIdRef.current = questao.id;
    if (idChanged || hasInlineData(questao)) {
      setEnunciadoTexto(questao.enunciadoTexto);
      setImageUrls(questao.imageUrls ?? []);
      setRespostaText(questao.resposta);
      setRespostaImageUrls(questao.respostaImageUrls ?? []);
      setLoaded(hasInlineData(questao));
    }
  }, [questao]);

  useEffect(() => {
    if (!open || loaded || loadingRef.current) return;
    let active = true;
    loadingRef.current = true;
    setLoading(true);
    fetchQuestaoFullData(questao.id, Boolean(questao.forceReload)).then(result => {
      if (!active) return;
      setImageUrls(result.imgs);
      if (result.textEnunciado) setEnunciadoTexto(result.textEnunciado);
      setRespostaImageUrls(result.rImgs);
      setRespostaText(result.textResp);
      setRespostaToggleId(result.foundToggleId);
      preloadImageUrls(result.imgs);
      preloadImageUrls(result.rImgs);
      setLoaded(true);

      // Se carregou direto do Notion e temos o caminho raiz/caso, registra/atualiza no Supabase
      if (rootBlockId && result.children && result.children.length > 0) {
        const cleanRoot = extractNotionBlockId(rootBlockId).replace(/-/g, "");
        supabase.from("notion_questoes_banco").upsert({
          id: questao.id,
          bloco_raiz_id: rootBlockId,
          caso_id: casoId || null,
          caso_nome: casoNome || questao.caseLabel || "Geral",
          numero: questao.numero || "",
          topico: questao.tagEmojis && questao.tagEmojis.length > 0
            ? `${questao.topic ? `${questao.topic} ` : ""}${questao.tagEmojis.join(" ")}`.trim()
            : (questao.topic || ""),
          categoria: questao.categoryKey || "media",
          enunciado_texto: result.textEnunciado || null,
          imagens_urls: result.imgs,
          gabarito_texto: result.textResp || null,
          gabarito_imagens_urls: result.rImgs,
          notion_last_edited_time: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: "id" }).then(() => {
          bancoIdsLoadedPromise = null;
          questoesDoBlocoCache.delete(cleanRoot);
          questoesDetalhesCache.delete(cleanRoot);
        }, () => {});
      }
    }).catch(e => {
      console.error("Erro ao carregar detalhes da questão:", e);
    }).finally(() => {
      loadingRef.current = false;
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      loadingRef.current = false;
    };
  }, [open, questao.id, questao.forceReload, loaded, rootBlockId, casoId, casoNome, questao.numero, questao.topic, questao.categoryKey, questao.caseLabel]);

  const handlePrefetchQuestao = useCallback(() => {
    preloadImageUrls(questao.imageUrls);
    preloadImageUrls(questao.respostaImageUrls);
    if (!loaded) {
      fetchQuestaoFullData(questao.id).then(result => {
        preloadImageUrls(result.imgs);
        preloadImageUrls(result.rImgs);
      }).catch(() => {});
    }
  }, [questao.id, questao.imageUrls, questao.respostaImageUrls, loaded]);


  const isErro = stats?.ultimo === "erro";
  const isAcerto = stats?.ultimo === "acerto";
  const isNaoSei = stats?.ultimo === "nao_sei";
  const isRespondida = !!stats;
  const isFeitaHoje = feitasHojeIds.includes(canonQuestaoId) || feitasHojeIds.includes(questao.id);

  const effectiveStatus = statusFiltro !== "todas" ? statusFiltro : (apenasComErros ? "erros" : "todas");

  if (effectiveStatus === "erros" && !isErro) return null;
  if (effectiveStatus === "nao_sei" && !isNaoSei) return null;
  if (effectiveStatus === "mais_erros" && (stats?.totalErros ?? 0) === 0) return null;
  if (effectiveStatus === "nao_feitas" && isRespondida) return null;
  if (effectiveStatus === "feitas_hoje" && !isFeitaHoje) return null;

  if (classificacaoFiltro && classificacaoFiltro !== "todas") {
    const hasCustomOrAttemptClass =
      overrides.has(canonQuestaoId) || overrides.has(questao.id) || Boolean(stats?.ultimaClassificacao);
    if (classificacaoFiltro === "personalizadas" && !hasCustomOrAttemptClass) return null;
    if (classificacaoFiltro === "padrao" && hasCustomOrAttemptClass) return null;
    if (classificacaoFiltro !== "personalizadas" && classificacaoFiltro !== "padrao" && displayedCategory !== classificacaoFiltro) return null;
  }


  return (
    <div
      draggable={isAdmin}
      onDragStart={(e) => {
        if (!isAdmin) return;
        e.dataTransfer.setData("text/plain", questao.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (isAdmin) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setIsDraggingOver(true);
        }
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={(e) => {
        if (isAdmin) {
          e.preventDefault();
          setIsDraggingOver(false);
          const draggedId = e.dataTransfer.getData("text/plain");
          if (draggedId && draggedId !== questao.id && onDropQuestao) {
            onDropQuestao(draggedId, questao.id);
          }
        }
      }}
      className={`flex flex-col rounded-lg transition-colors ${
        isDraggingOver ? "ring-2 ring-indigo-500/40 bg-indigo-500/10" : ""
      }`}
    >
        <div
          onMouseEnter={handlePrefetchQuestao}
          onClick={() => { setOpen(v => !v); setShowResp(false); }}
          className={`flex flex-nowrap items-center justify-between gap-2 px-2.5 py-1 min-h-[32px] rounded-lg cursor-pointer transition-colors group min-w-0 ${
            isErro
              ? "bg-rose-500/[0.06] hover:bg-rose-500/[0.11] text-slate-200"
              : isNaoSei
              ? "bg-amber-500/[0.06] hover:bg-amber-500/[0.11] text-slate-200"
              : isAcerto
              ? "bg-emerald-500/[0.05] hover:bg-emerald-500/[0.09] text-slate-200"
              : open
              ? "bg-white/[0.06] text-white"
              : "bg-white/[0.025] hover:bg-white/[0.055] text-slate-300 hover:text-white"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {isAdmin && (
              <span
                onClick={(e) => e.stopPropagation()}
                className="cursor-grab active:cursor-grabbing text-neutral-600 hover:text-indigo-300 transition-colors shrink-0 select-none"
                title="Arrastar para reordenar questão"
              >
                <GripVertical size={11} />
              </span>
            )}

            <span
              title={questao.numero ? `Questão ${questao.numero}` : "Questão"}
              className={`w-9 shrink-0 text-[11.5px] font-medium tabular-nums ${
                isAcerto
                  ? "text-emerald-400"
                  : isErro
                  ? "text-rose-400"
                  : isNaoSei
                  ? "text-amber-300"
                  : "text-slate-400 group-hover:text-slate-200"
              }`}
            >
              {loading && imageUrls.filter(u => u && u.trim() !== "").length === 0 ? (
                <Loader2 size={11} className="animate-spin text-slate-400" />
              ) : questao.numero ? (
                `Q${questao.numero}`
              ) : (
                "—"
              )}
            </span>

            {questao.tagEmojis && questao.tagEmojis.length > 0 && (
              <span
                className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-500/[0.08] text-[10px] leading-none shrink-0"
                title="Questões com este mesmo emoji compartilham a mesma resolução e raciocínio"
              >
                {questao.tagEmojis.map((em, i) => (
                  <span key={`${em}-${i}`}>{em}</span>
                ))}
              </span>
            )}

            <span
              className={`text-[12px] font-normal truncate min-w-0 ${
                questao.topic ? "text-slate-200 group-hover:text-white" : "text-slate-400 italic"
              }`}
            >
              {questao.topic || `Questão ${questao.numero || "sem número"}`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            {displayedCatMeta && (
              <div
                className="relative inline-flex items-center shrink-0"
                onClick={(event) => event.stopPropagation()}
                title={
                  stats?.ultimaClassificacao
                    ? `Classificação do último registro: ${displayedCatMeta.label}`
                    : canEditClassification
                    ? `Classificação: ${displayedCatMeta.label} (clique para alterar)`
                    : `Classificação: ${displayedCatMeta.label}`
                }
              >
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border leading-4 whitespace-nowrap"
                  style={{
                    color: displayedCatMeta.textColor,
                    borderColor: `${displayedCatMeta.color}40`,
                    backgroundColor: `${displayedCatMeta.color}18`,
                  }}
                >
                  {displayedCatMeta.icon ? (
                    <span className="text-[10px] leading-none">{displayedCatMeta.icon}</span>
                  ) : (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: displayedCatMeta.color }}
                    />
                  )}
                  <span className="hidden sm:inline">{displayedCatMeta.label}</span>
                </span>
                {canEditClassification && (
                  <select
                    aria-label={`Classificação da questão ${questao.numero}`}
                    value={stats?.ultimaClassificacao ?? classification ?? ""}
                    onChange={(event) => {
                      const value = event.target.value as CategoryKey | "";
                      void updateClassification(questao.id, value || null);
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  >
                    <option value="" style={{ backgroundColor: "#191919" }}>Padrão</option>
                    {CATEGORIES.map(category => (
                      <option key={category.key} value={category.key} style={{ backgroundColor: "#191919" }}>
                        {category.icon ? `${category.icon} ` : ""}{category.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {isDuvida && (
              <Flag size={10} className="fill-amber-400/90 text-amber-400/90 shrink-0" />
            )}

            {stats && stats.totalErros > 0 && (
              <span
                className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0 rounded-full text-[9.5px] font-normal text-rose-300/90 bg-rose-500/[0.08] shrink-0 tabular-nums leading-4"
                title={`${stats.totalErros} erro(s) no histórico`}
              >
                <Flame size={9} className="text-rose-400/80 shrink-0" />
                {stats.totalErros}
              </span>
            )}

            {isAcerto ? (
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-300 bg-emerald-500/[0.12] px-2.5 py-0.5 rounded-full leading-4 shrink-0 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                Resolvida
              </span>
            ) : isErro ? (
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-rose-300 bg-rose-500/[0.12] px-2.5 py-0.5 rounded-full leading-4 shrink-0 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                Errada
              </span>
            ) : isNaoSei ? (
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-amber-300 bg-amber-500/[0.12] px-2.5 py-0.5 rounded-full leading-4 shrink-0 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                Não sei resolver
              </span>
            ) : (
              <span title="Pendente" className="inline-flex items-center gap-1.5 shrink-0">
                <span className="w-2 h-2 rounded-full border border-slate-500" />
                <span className="hidden group-hover:inline text-[10.5px] text-slate-400">Pendente</span>
              </span>
            )}

            <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowRowMenu(v => !v)}
                aria-label="Opções da questão"
                aria-expanded={showRowMenu}
                title="Opções da questão"
                className={`w-6 h-6 flex items-center justify-center rounded-md transition-all ${
                  showRowMenu
                    ? "bg-white/[0.10] text-white"
                    : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.07] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                }`}
              >
                <MoreHorizontal size={13} />
              </button>

              {showRowMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowRowMenu(false)}
                  />
                  <div className="absolute right-0 top-full mt-1.5 w-48 z-50 bg-[#222222] border border-white/[0.10] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowRowMenu(false);
                        setOpen(v => !v);
                        setShowResp(false);
                      }}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <Eye size={12} className="text-indigo-300 shrink-0" />
                      <span>{open ? "Recolher questão" : "Abrir questão"}</span>
                    </button>

                    {isAdmin && rootBlockId && casoId && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowRowMenu(false);
                            builder.openEditQuestao(rootBlockId, casoId, casoNome || questao.caseLabel || "Geral", {
                              ...questao,
                              enunciadoTexto,
                              imageUrls,
                              resposta: respostaText,
                              respostaImageUrls,
                            });
                          }}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                        >
                          <Pencil size={12} className="text-amber-300 shrink-0" />
                          <span>Editar questão</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowRowMenu(false);
                            builder.openMoveQuestao(rootBlockId, casoId, {
                              ...questao,
                              enunciadoTexto,
                              imageUrls,
                              resposta: respostaText,
                              respostaImageUrls,
                            });
                          }}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                        >
                          <FolderInput size={12} className="text-indigo-300 shrink-0" />
                          <span>Mover para caso...</span>
                        </button>
                      </>
                    )}

                    {isAdmin && (
                      <div className="flex items-center gap-1 pt-1 mt-0.5 border-t border-white/[0.06]">
                        <button
                          type="button"
                          disabled={isFirst}
                          onClick={() => { setShowRowMenu(false); onMoveUp?.(questao.id); }}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] text-slate-300 hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                        >
                          <ArrowUp size={11} /> Subir
                        </button>
                        <button
                          type="button"
                          disabled={isLast}
                          onClick={() => { setShowRowMenu(false); onMoveDown?.(questao.id); }}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] text-slate-300 hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                        >
                          <ArrowDown size={11} /> Descer
                        </button>
                      </div>
                    )}

                    {rootBlockId && casoId && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowRowMenu(false);
                          void builder.deleteQuestao(rootBlockId, casoId, questao);
                        }}
                        className="flex items-center gap-2 px-2.5 py-1.5 mt-0.5 rounded-lg text-[11.5px] text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
                      >
                        <Trash2 size={12} className="shrink-0" />
                        <span>Excluir</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

      {open && (
        <div className="ml-3 sm:ml-3.5 pl-2.5 sm:pl-3 border-l border-white/[0.08] my-1.5 py-1 flex flex-col gap-3">
          {loading && !enunciadoTexto?.trim() && imageUrls.filter(u => u && u.trim() !== "").length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
              <Loader2 size={13} className="animate-spin text-indigo-400" />
              Carregando detalhes...
            </div>
          ) : (
            <>
              {enunciadoTexto?.trim() && (
                <div className="max-w-2xl p-4 sm:p-5 rounded-xl bg-[#202020] border border-white/[0.07] flex flex-col gap-3">
                  <p className="text-[13.5px] sm:text-[14px] font-normal text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {enunciadoTexto}
                  </p>
                  {imageUrls.filter(u => u && u.trim() !== "").length === 0 && (
                    <button
                      type="button"
                      onClick={() => setZoomTextOnly(true)}
                      className="self-start px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 text-[11.5px] font-normal flex items-center gap-1.5 border border-white/[0.08] transition-colors"
                    >
                      <Maximize2 size={12} className="text-indigo-400" />
                      Tela Cheia
                    </button>
                  )}
                </div>
              )}

              {imageUrls.filter(u => u && u.trim() !== "").length > 0 ? (
                imageUrls.filter(u => u && u.trim() !== "").map((url, i) => (
                  <div key={i} className="relative group max-w-2xl">
                    <img
                      src={url.trim()}
                      alt={`Q${questao.numero} img${i + 1}`}
                      loading="eager"
                      decoding="async"
                      fetchPriority="high"
                      onClick={() => setZoomedImage(url.trim())}
                      style={getNotionImageFilterStyle(antiBrilho)}
                      className={`w-full rounded-xl border object-contain cursor-zoom-in ${
                        antiBrilho === 'noturno' ? 'bg-[#191919] border-white/[0.08]' : 'bg-[#202020] border-white/[0.12]'
                      }`}
                    />
                    <button
                      onClick={() => setZoomedImage(url.trim())}
                      className="absolute top-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 text-slate-100 text-[11px] font-normal flex items-center gap-1.5 border border-white/15 transition-colors"
                    >
                      <Maximize2 size={12} className="text-indigo-300" />
                      Expandir
                    </button>
                  </div>
                ))
              ) : !enunciadoTexto?.trim() ? (
                <p className="text-xs text-slate-500 italic">Sem enunciado ou imagem registrada.</p>
              ) : null}

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => setShowResp(v => !v)}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-[12px] font-normal transition-colors ${
                    showResp
                      ? "bg-emerald-500/12 border-emerald-400/25 text-emerald-200"
                      : "border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white hover:bg-white/[0.07]"
                  }`}
                >
                  {showResp ? <EyeOff size={13} /> : <Eye size={13} />}
                  {showResp ? "Ocultar Resposta" : "Ver Resposta"}
                </button>
                {(user || !isSupabaseConfigured) && (
                  <button
                    onClick={toggleHistorico}
                    className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200 hover:bg-white/[0.05] text-[12px] font-normal transition-colors"
                  >
                    <History size={12} />
                    {showHistorico ? "Ocultar Histórico" : "Histórico de Tentativas"}
                    {historico && historico.length > 0 && (
                      <span className="text-[11px] text-slate-400 tabular-nums">({historico.length})</span>
                    )}
                  </button>
                )}
              </div>

              {showHistorico && (
                <div className="border border-white/[0.07] rounded-2xl p-4 bg-[#202020] flex flex-col gap-2.5 max-w-2xl">
                  {loadingHistorico ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400 py-1">
                      <Loader2 size={12} className="animate-spin" /> Carregando histórico...
                    </div>
                  ) : !historico || historico.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">Nenhuma tentativa registrada ainda.</p>
                  ) : (
                    <>
                      <p className="text-[11.5px] text-slate-400 font-normal">
                        {historico.length} tentativa{historico.length > 1 ? "s" : ""} registrada{historico.length > 1 ? "s" : ""}
                      </p>
                      <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                        {historico.map((h, i) => {
                          const hOutcome = resolveOutcomeFromRow(h);
                          const hCatMeta = getCategoryMetaByKey(h.classificacao);
                          return (
                            <div
                              key={h.id ?? `${h.data}-${h.horario}-${i}`}
                              className="flex items-center justify-between gap-2 text-xs px-3.5 py-2 rounded-xl bg-white/[0.02] border border-white/[0.04] flex-wrap"
                            >
                              <span className="text-slate-400 tabular-nums">
                                {formatDataBR(h.data)} às {h.horario?.slice(0, 5)}
                              </span>
                              <div className="flex items-center gap-2 ml-auto">
                                {hCatMeta && (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] border"
                                    style={{
                                      color: hCatMeta.textColor,
                                      borderColor: `${hCatMeta.color}40`,
                                      backgroundColor: `${hCatMeta.color}18`,
                                    }}
                                  >
                                    {hCatMeta.icon ? (
                                      <span className="text-[10px] leading-none">{hCatMeta.icon}</span>
                                    ) : (
                                      <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ backgroundColor: hCatMeta.color }}
                                      />
                                    )}
                                    <span>{hCatMeta.label}</span>
                                  </span>
                                )}
                                <span
                                  className={`flex items-center gap-1 font-normal text-[11.5px] ${
                                    hOutcome === "acerto"
                                      ? "text-emerald-300"
                                      : hOutcome === "nao_sei"
                                      ? "text-amber-300"
                                      : "text-rose-300"
                                  }`}
                                >
                                  {hOutcome === "acerto" ? (
                                    <>
                                      <Check size={11} /> Acerto
                                    </>
                                  ) : hOutcome === "nao_sei" ? (
                                    <>
                                      <HelpCircle size={11} /> Não sei resolver
                                    </>
                                  ) : (
                                    <>
                                      <X size={11} /> Erro
                                    </>
                                  )}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {showResp && (
                <div className="border border-white/[0.08] rounded-2xl p-4 sm:p-5 bg-[#202020] flex flex-col gap-3.5 my-1 max-w-2xl">
                  <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.06] flex-wrap gap-2">
                    <span className="text-[13px] font-normal text-emerald-300 flex items-center gap-2">
                      <Eye size={14} className="text-emerald-400" />
                      Resposta e Gabarito
                    </span>
                    <span className="text-[11px] text-slate-400 font-normal tabular-nums">
                      Questão {questao.numero || "1"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-3.5">
                    {respostaImageUrls.filter(u => u && u.trim() !== "").map((url, i) => (
                      <div key={i} className="relative group max-w-2xl">
                        <img
                          src={url.trim()}
                          alt={`Resposta img${i + 1}`}
                          loading="eager"
                          decoding="async"
                          fetchPriority="high"
                          onClick={() => setZoomedImage(url.trim())}
                          style={getNotionImageFilterStyle(antiBrilho)}
                          className={`w-full rounded-xl border object-contain cursor-zoom-in ${
                            antiBrilho === 'noturno' ? 'bg-[#191919] border-white/[0.08]' : 'bg-[#202020] border-white/[0.12]'
                          }`}
                        />
                        <button
                          onClick={() => setZoomedImage(url)}
                          className="absolute top-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 text-slate-100 text-[11px] font-normal flex items-center gap-1.5 border border-white/15 transition-colors"
                        >
                          <Maximize2 size={12} className="text-emerald-300" />
                          Expandir
                        </button>
                      </div>
                    ))}
                    {respostaText ? (
                      <p className="text-[13.5px] sm:text-[14px] font-normal text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {respostaText}
                      </p>
                    ) : respostaImageUrls.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">Sem resposta escrita registrada no Notion.</p>
                    ) : null}
                  </div>

                  {(user || !isSupabaseConfigured) ? (
                    <div className="mt-1 pt-3 border-t border-white/[0.06]">
                      <NotionAttemptRecorder
                        questaoId={questao.id}
                        user={user}
                        currentCategory={displayedCategory}
                        isDuvida={isDuvida}
                        recordingDuvida={recordingDuvida}
                        onToggleDuvida={handleToggleDuvidaLocal}
                        onSaved={() => {
                          onAnswered();
                          if (historico !== null) void fetchHistorico();
                        }}
                        compact
                      />
                    </div>
                  ) : (
                    <div className="mt-1 pt-3 border-t border-white/[0.06] text-[11.5px] text-amber-200/80">
                      Entre na sua conta para registrar acertos, erros, &ldquo;Não sei resolver&rdquo; e classificações no Supabase.
                    </div>
                  )}

                    {/* Admin edit panel */}
                    {isAdmin && (
                      <div className="mt-2 pt-3 border-t border-amber-500/15">
                        <button
                          onClick={() => setShowAdminPanel(v => !v)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11.5px] font-normal transition-colors border ${
                            showAdminPanel
                              ? 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                              : 'bg-amber-500/[0.07] border-amber-500/20 text-amber-300/90 hover:bg-amber-500/15'
                          }`}
                        >
                          <Pencil size={11} /> Editar resposta (Admin)
                        </button>

                        {showAdminPanel && (
                          <div className="mt-2.5 flex flex-col gap-3 p-4 bg-amber-500/[0.03] border border-amber-500/20 rounded-xl">
                            <p className="text-[11.5px] font-normal text-amber-300">Painel Administrativo — Questão {questao.numero || questao.id.slice(0, 8)}</p>

                          <div className="flex flex-col gap-1.5">
                            <label className="text-[11px] font-normal text-slate-400">Gabarito (letra)</label>
                            <div className="flex items-center gap-1.5">
                              {['A','B','C','D','E'].map(l => (
                                <button
                                  key={l}
                                  onClick={() => setAdminGabarito(adminGabarito === l ? '' : l)}
                                  className={`w-8 h-8 rounded-lg text-[12px] font-normal border transition-colors ${
                                    adminGabarito === l
                                      ? 'bg-amber-500/25 border-amber-400/50 text-amber-100'
                                      : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:border-amber-500/30 hover:text-amber-200'
                                  }`}
                                >
                                  {l}
                                </button>
                              ))}
                              {adminGabarito && (
                                <span className="text-[11.5px] text-amber-300 font-normal ml-1">✓ {adminGabarito}</span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col gap-1.5">
                            <label className="text-[11px] font-normal text-slate-400">Texto / Comentário</label>
                            <textarea
                              value={adminText}
                              onChange={e => setAdminText(e.target.value)}
                              placeholder="Digite a explicação ou comentário da resposta..."
                              rows={3}
                              className="w-full px-3 py-2 bg-[#141414] border border-white/[0.08] rounded-xl text-[12px] text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500/40 resize-none"
                            />
                          </div>

                          <div className="flex flex-col gap-1.5">
                            <label className="text-[11px] font-normal text-slate-400">URL da Imagem (opcional)</label>
                            <input
                              type="url"
                              value={adminImageUrl}
                              onChange={e => setAdminImageUrl(e.target.value)}
                              placeholder="https://..."
                              className="w-full px-3 py-2 bg-[#141414] border border-white/[0.08] rounded-xl text-[12px] text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500/40 font-mono"
                            />
                            {adminImageUrl?.trim() ? (
                              <img src={adminImageUrl} alt="preview" className="mt-1 max-h-32 rounded-lg border border-white/10 object-contain bg-white/5" />
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2 justify-end">
                            {adminSaved && (
                              <span className="text-[11px] font-normal text-emerald-300">✓ Salvo</span>
                            )}
                            <button
                              onClick={handleAdminSave}
                              disabled={adminSaving}
                              className="flex items-center gap-1.5 px-4 py-1.5 bg-amber-600/80 hover:bg-amber-600 disabled:opacity-50 text-white rounded-xl text-[12px] font-normal transition-colors"
                            >
                              {adminSaving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Salvar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {(zoomedImage || zoomTextOnly) && (
        <ZoomedQuestaoWrapper
          questao={{ ...questao, categoryKey: displayedCategory, enunciadoTexto, imageUrls }}
          user={user}
          isDuvida={isDuvida}
          onToggleDuvida={onToggleDuvida}
          onAnswered={onAnswered}
          initialUrl={zoomedImage ?? undefined}
          initialRespostaText={respostaText}
          initialRespostaImageUrls={respostaImageUrls}
          onClose={() => { setZoomedImage(null); setZoomTextOnly(false); }}
          onNext={onNextQuestion}
          onPrev={onPrevQuestion}
          hasNext={hasNextQuestion}
          hasPrev={hasPrevQuestion}
        />
      )}
    </div>
  );
});

const CasoCard = memo(function CasoCard({ 
  caso, 
  depth = 0, 
  user,
  duvidasIds,
  onToggleDuvida,
  onAnswered,
  resultadosMap,
  apenasComErros,
  statusFiltro = "todas",
  feitasHojeIds = [],
  isAdmin = false,
  expandSignal,
  onMoveUp,
  onMoveDown,
  onDropCaso,
  isFirst = false,
  isLast = false,
  refreshKey,
  onPrintCaso,
  rootBlockId,
  parentBlockId,
  parentPathPrefix,
  siblingCasos,
}: { 
  caso: Caso; 
  depth?: number; 
  user: any;
  duvidasIds: Set<string>;
  onToggleDuvida: (questaoId: string, marcar: boolean) => Promise<void>;
  onAnswered: () => void;
  resultadosMap?: Map<string, QuestaoStats>;
  apenasComErros?: boolean;
  statusFiltro?: NotionStatusFiltro;
  feitasHojeIds?: string[];
  isAdmin?: boolean;
  expandSignal?: { mode: "expand" | "collapse"; seq: number } | null;
  onMoveUp?: (id: string) => void;
  onMoveDown?: (id: string) => void;
  onDropCaso?: (draggedId: string, targetId: string) => void;
  isFirst?: boolean;
  isLast?: boolean;
  refreshKey?: number;
  onPrintCaso?: (caso: Caso, questoes?: Questao[]) => void;
  rootBlockId?: string;
  parentBlockId?: string;
  parentPathPrefix?: string;
  siblingCasos?: { id: string; nome: string }[];
}) {
  const [openState, setOpenState] = useState<{ open: boolean; seq: number }>({ open: false, seq: 0 });
  const open = expandSignal && expandSignal.seq > openState.seq ? expandSignal.mode === "expand" : openState.open;
  const { overrides, classificacaoFiltro } = useContext(ClassificationContext);
  const { builderRefreshSeq, openCreateSubcaso, openRenameCaso, openMoveCaso, openCreateQuestao, deleteCaso } = useContext(BuilderActionsContext);
  const [questoes, setQuestoes] = useState<Questao[]>([]);
  const [subcasos, setSubcasos] = useState<Caso[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const prevCasoRefreshKeyRef = useRef(0);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showCasoMenu, setShowCasoMenu] = useState(false);
  const [zoomedQuestaoIndex, setZoomedQuestaoIndex] = useState<number | null>(null);
  const [collapsedEmojiGroups, setCollapsedEmojiGroups] = useState<Set<string>>(() => new Set());

  // Reseta estado carregado quando houver sincronização forçada
  useEffect(() => {
    if (refreshKey !== undefined && refreshKey > 0) {
      setLoaded(false);
      setQuestoes([]);
      setSubcasos([]);
    }
  }, [refreshKey]);

  // Recarrega suavemente quando houver criação/edição/movimentação local
  useEffect(() => {
    if (builderRefreshSeq > 0) {
      setLoaded(false);
    }
  }, [builderRefreshSeq]);

  // Pre-fetch das questões adjacentes e imagens para navegação instantânea
  useEffect(() => {
    if (zoomedQuestaoIndex === null) return;
    const neighbors = [zoomedQuestaoIndex - 1, zoomedQuestaoIndex, zoomedQuestaoIndex + 1, zoomedQuestaoIndex + 2];
    for (const ni of neighbors) {
      if (ni >= 0 && ni < questoes.length) {
        const q = questoes[ni];
        preloadImageUrls(q.imageUrls);
        preloadImageUrls(q.respostaImageUrls);
        fetchQuestaoFullData(q.id).then(res => {
          preloadImageUrls(res.imgs);
          preloadImageUrls(res.rImgs);
        }).catch(() => {});
      }
    }
  }, [zoomedQuestaoIndex, questoes]);

  const handleReorderSubcasos = (newSubcasos: Caso[]) => {
    setSubcasos(newSubcasos);
    try {
      const idOrder = newSubcasos.map(s => s.id);
      localStorage.setItem(`notion_subcasos_order_${caso.id}`, JSON.stringify(idOrder));
    } catch (e) {}
  };

  const handleMoveSubcaso = (subId: string, direction: "up" | "down") => {
    setSubcasos(prev => {
      const idx = prev.findIndex(s => s.id === subId);
      if (idx === -1) return prev;
      const newIdx = direction === "up" ? idx - 1 : idx + 1;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(newIdx, 0, moved);
      handleReorderSubcasos(copy);
      return copy;
    });
  };

  const handleDropSubcaso = (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    setSubcasos(prev => {
      const dragIdx = prev.findIndex(s => s.id === draggedId);
      const targetIdx = prev.findIndex(s => s.id === targetId);
      if (dragIdx === -1 || targetIdx === -1) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(dragIdx, 1);
      copy.splice(targetIdx, 0, moved);
      handleReorderSubcasos(copy);
      return copy;
    });
  };

  const handleReorderQuestoes = (newQuestoes: Questao[]) => {
    setQuestoes(newQuestoes);
    try {
      const idOrder = newQuestoes.map(q => q.id);
      localStorage.setItem(`notion_questoes_order_${caso.id}`, JSON.stringify(idOrder));
    } catch (e) {}
  };

  const handleMoveQuestao = (qId: string, direction: "up" | "down") => {
    setQuestoes(prev => {
      const idx = prev.findIndex(q => q.id === qId);
      if (idx === -1) return prev;
      const newIdx = direction === "up" ? idx - 1 : idx + 1;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(newIdx, 0, moved);
      handleReorderQuestoes(copy);
      return copy;
    });
  };

  const handleDropQuestao = (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    setQuestoes(prev => {
      const dragIdx = prev.findIndex(q => q.id === draggedId);
      const targetIdx = prev.findIndex(q => q.id === targetId);
      if (dragIdx === -1 || targetIdx === -1) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(dragIdx, 1);
      copy.splice(targetIdx, 0, moved);
      handleReorderQuestoes(copy);
      return copy;
    });
  };

  useEffect(() => {
    if (!open || loaded || loadingRef.current) return;
    let active = true;
    loadingRef.current = true;
    setLoading(true);
    (async () => {
      try {
        const cleanCasoId = caso.id.replace(/-/g, "");

        // Se o caso já recebeu questões diretas da raiz do bloco cadastrado, reconcilia IDs/datas com o Supabase
        if (caso.questoes && caso.questoes.length > 0) {
          const directIds = caso.questoes.map(q => q.id);
          const directCleanIds = new Set(directIds.map(id => id.replace(/-/g, "")));
          const dbRows = await supabase
            .from("notion_questoes_banco")
            .select("*")
            .or(`caso_id.eq.${caso.id},caso_id.eq.${cleanCasoId},id.in.(${directIds.join(",")})`)
            .then(r => r.data ?? [], () => [] as any[]);
          const dbById = new Map<string, any>((dbRows as any[]).map(r => [r.id.replace(/-/g, ""), r]));
          const toDeleteDirect: string[] = (dbRows as any[])
            .filter(r => r.notion_last_edited_time !== "local" && r.caso_id && r.caso_id.replace(/-/g, "") === cleanCasoId && !directCleanIds.has(r.id.replace(/-/g, "")))
            .map(r => r.id);

          const hydrated = caso.questoes.map(q => {
            const qClean = q.id.replace(/-/g, "");
            const dbRow = dbById.get(qClean);
            const notionTime = q.lastEditedTime ? new Date(q.lastEditedTime).getTime() : 0;
            const isLocalRow = dbRow?.notion_last_edited_time === "local";
            const dbTime = dbRow?.notion_last_edited_time && !isLocalRow
              ? new Date(dbRow.notion_last_edited_time).getTime()
              : (dbRow?.updated_at ? new Date(dbRow.updated_at).getTime() : 0);
            const hasExpired = dbRow
              ? hasExpiredAwsUrl(dbRow.imagens_urls) || hasExpiredAwsUrl(dbRow.gabarito_imagens_urls)
              : false;

            const extractedTags = extractQuestionTagEmojis("", undefined, q.topic || dbRow?.topico);
            const cleanedTopic = dbRow?.topico
              ? parseQuestaoTitle(dbRow.topico).topic
              : q.topic;
            if (dbRow && !isLocalRow && notionTime > dbTime) {
              toDeleteDirect.push(dbRow.id);
              fullQuestaoCache.delete(qClean);
              try {
                localStorage.removeItem(`notion_c_qfull_${qClean}`);
                sessionStorage.removeItem(`notion_c_qfull_${qClean}`);
              } catch {}
              return { ...q, tagEmojis: q.tagEmojis?.length ? q.tagEmojis : extractedTags, forceReload: true };
            }
            if (dbRow && !hasExpired) {
              return {
                ...q,
                topic: q.topic || cleanedTopic,
                tagEmojis: q.tagEmojis?.length ? q.tagEmojis : extractedTags,
                enunciadoTexto: dbRow.enunciado_texto || q.enunciadoTexto,
                imageUrls: Array.isArray(dbRow.imagens_urls) ? dbRow.imagens_urls : q.imageUrls,
                resposta: dbRow.gabarito_texto || q.resposta,
                respostaImageUrls: Array.isArray(dbRow.gabarito_imagens_urls) ? dbRow.gabarito_imagens_urls : q.respostaImageUrls,
              };
            }
            return { ...q, tagEmojis: q.tagEmojis?.length ? q.tagEmojis : extractedTags, forceReload: !dbRow || hasExpired };
          });

          if (toDeleteDirect.length > 0) {
            const uniqueDel = [...new Set(toDeleteDirect)];
            const cacheKeysToDel = uniqueDel.flatMap(id => {
              const c = id.replace(/-/g, "");
              return [`qfull_${c}`, c];
            });
            await Promise.allSettled([
              supabase.from("notion_questoes_banco").delete().in("id", uniqueDel),
              supabase.from("notion_cache_blocos").delete().in("block_id", cacheKeysToDel),
            ]);
            if (rootBlockId) {
              const cleanRoot = extractNotionBlockId(rootBlockId).replace(/-/g, "");
              bancoIdsLoadedPromise = null;
              questoesDoBlocoCache.delete(cleanRoot);
              questoesDetalhesCache.delete(cleanRoot);
            }
          }

          if (active) {
            setQuestoes(hydrated);
            setSubcasos([]);
            setLoaded(true);
          }
          return;
        }

        // Busca registros salvos no Supabase para este caso (para usar dados rápidos ou como fallback após 3s)
        const dbPromise = (async () => {
          let rows = await supabase
            .from("notion_questoes_banco")
            .select("*")
            .in("caso_id", [caso.id, cleanCasoId])
            .then(r => r.data ?? [], () => [] as any[]);
          if (rows.length === 0 && rootBlockId && caso.nome) {
            const cleanRoot = extractNotionBlockId(rootBlockId).replace(/-/g, "");
            const byName = await supabase
              .from("notion_questoes_banco")
              .select("*")
              .or(`bloco_raiz_id.eq.${rootBlockId},bloco_raiz_id.eq.${cleanRoot}`)
              .eq("caso_nome", caso.nome)
              .then(r => r.data ?? [], () => [] as any[]);
            if (byName.length > 0) rows = byName;
          }
          return rows as any[];
        })();

        const currentRefreshKey = refreshKey ?? 0;
        const forceCasoFetch = currentRefreshKey > prevCasoRefreshKeyRef.current;
        prevCasoRefreshKeyRef.current = currentRefreshKey;

        const notionEnabled = await isNotionEnabled();
        let notionChildren: NotionAPIBlock[] | null = null;

        if (notionEnabled) {
          const notionFetchPromise = fetchChildren(caso.id, forceCasoFetch, true)
            .then(res => unwrapNotionContainers(res, forceCasoFetch, true))
            .catch(() => null);
          const timeoutPromise = new Promise<null>(resolve => setTimeout(() => resolve(null), 3000));
          notionChildren = await Promise.race([notionFetchPromise, timeoutPromise]);
        }

        const dbRes = await dbPromise;
        const dbMap = new Map<string, any>(dbRes.map(r => [r.id.replace(/-/g, ""), r]));

        const tempQuestoes: Questao[] = [];
        const tempSubcasos: Caso[] = [];

        if (notionChildren !== null) {
          // Notion respondeu em <= 3s: mostrar SOMENTE o que está no Notion e reconciliar IDs no Supabase
          const foundCleanIds = new Set<string>();
          const outdatedIdsToDelete: string[] = [];

          for (const child of notionChildren) {
            if (!isNavigableNotionContainer(child)) continue;
            const rawTitle = getChildBlockTitle(child);
            const { emojis: textEmojis, numero, topic } = parseQuestaoTitle(rawTitle);
            const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
            const categoryKey = detectCategory([...iconEmoji, ...textEmojis]);

            if (categoryKey) {
              const cClean = child.id.replace(/-/g, "");
              foundCleanIds.add(cClean);
              const dbRow = dbMap.get(cClean);
              const tagEmojis = extractQuestionTagEmojis(rawTitle, child.icon?.type === "emoji" ? child.icon.emoji : undefined, dbRow?.topico);

              const notionTime = child.last_edited_time ? new Date(child.last_edited_time).getTime() : 0;
              const isLocalRow = dbRow?.notion_last_edited_time === "local";
              const dbTime = dbRow?.notion_last_edited_time && !isLocalRow
                ? new Date(dbRow.notion_last_edited_time).getTime()
                : (dbRow?.updated_at ? new Date(dbRow.updated_at).getTime() : 0);
              const hasExpired = dbRow
                ? hasExpiredAwsUrl(dbRow.imagens_urls) || hasExpiredAwsUrl(dbRow.gabarito_imagens_urls)
                : false;

              if (dbRow && !isLocalRow && notionTime > dbTime) {
                // Atualização mais recente no Notion: exclui do Supabase para refazer atualizado
                outdatedIdsToDelete.push(dbRow.id);
                fullQuestaoCache.delete(cClean);
                try {
                  localStorage.removeItem(`notion_c_qfull_${cClean}`);
                  sessionStorage.removeItem(`notion_c_qfull_${cClean}`);
                } catch {}
                tempQuestoes.push({
                  id: child.id,
                  numero,
                  topic,
                  categoryKey,
                  imageUrls: [],
                  respostaImageUrls: [],
                  lastEditedTime: child.last_edited_time,
                  forceReload: true,
                  tagEmojis,
                });
              } else if (dbRow && !hasExpired) {
                // ID igual e atualizado no Supabase: usa o registro do Supabase
                const dbTopicParsed = dbRow.topico ? parseQuestaoTitle(dbRow.topico).topic : "";
                const mq: Questao = {
                  id: dbRow.id,
                  numero: numero || dbRow.numero || "",
                  topic: topic || dbTopicParsed || "",
                  categoryKey,
                  enunciadoTexto: dbRow.enunciado_texto || undefined,
                  imageUrls: Array.isArray(dbRow.imagens_urls) ? dbRow.imagens_urls : [],
                  resposta: dbRow.gabarito_texto || undefined,
                  respostaImageUrls: Array.isArray(dbRow.gabarito_imagens_urls) ? dbRow.gabarito_imagens_urls : [],
                  caseLabel: caso.nome,
                  lastEditedTime: child.last_edited_time,
                  tagEmojis,
                };
                tempQuestoes.push(mq);
                const qFull: FullQuestaoData = {
                  children: [],
                  imgs: mq.imageUrls,
                  rImgs: mq.respostaImageUrls ?? [],
                  textEnunciado: mq.enunciadoTexto,
                  textResp: mq.resposta,
                  foundToggleId: null,
                };
                if (hasFullQuestaoContent(qFull)) {
                  fullQuestaoCache.set(cClean, { data: qFull, timestamp: Date.now() });
                }
              } else {
                // Ainda não tem no Supabase (ou imagem expirada): aparece do Notion
                tempQuestoes.push({
                  id: child.id,
                  numero,
                  topic,
                  categoryKey,
                  imageUrls: [],
                  respostaImageUrls: [],
                  lastEditedTime: child.last_edited_time,
                  forceReload: true,
                  tagEmojis,
                });
              }
            } else if (rawTitle || child.has_children) {
              tempSubcasos.push({ id: child.id, nome: rawTitle || "Sem nome", questoes: [] });
            }
          }

          // Se este toggle tinha apenas enunciado/imagens/"Resposta" e nenhuma subquestão ou subcaso real,
          // trata o próprio bloco como uma questão única
          const onlyRespostaSub = tempSubcasos.length > 0 && tempSubcasos.every(s => s.nome.toLowerCase().includes("resposta"));
          const hasDirectBody = notionChildren.some(c => c.type === "image" || (c.type === "paragraph" && richText(c.paragraph?.rich_text).trim().length > 0));
          if (tempQuestoes.length === 0 && (onlyRespostaSub || (tempSubcasos.length === 0 && hasDirectBody))) {
            if (onlyRespostaSub) tempSubcasos.length = 0;
            const parsedSelf = parseQuestaoTitle(caso.nome);
            const selfCat = detectCategory(parsedSelf.emojis) || "media";
            foundCleanIds.add(cleanCasoId);
            const selfDbRow = dbMap.get(cleanCasoId);
            const selfTags = extractQuestionTagEmojis(caso.nome, undefined, selfDbRow?.topico);
            const selfHasExpired = selfDbRow
              ? hasExpiredAwsUrl(selfDbRow.imagens_urls) || hasExpiredAwsUrl(selfDbRow.gabarito_imagens_urls)
              : false;
            if (selfDbRow && !selfHasExpired) {
              tempQuestoes.push({
                id: selfDbRow.id,
                numero: parsedSelf.numero || selfDbRow.numero || "",
                topic: parsedSelf.topic || (selfDbRow.topico ? parseQuestaoTitle(selfDbRow.topico).topic : "") || caso.nome,
                categoryKey: selfCat,
                enunciadoTexto: selfDbRow.enunciado_texto || undefined,
                imageUrls: Array.isArray(selfDbRow.imagens_urls) ? selfDbRow.imagens_urls : [],
                resposta: selfDbRow.gabarito_texto || undefined,
                respostaImageUrls: Array.isArray(selfDbRow.gabarito_imagens_urls) ? selfDbRow.gabarito_imagens_urls : [],
                caseLabel: caso.nome,
                tagEmojis: selfTags,
              });
            } else {
              tempQuestoes.push({
                id: caso.id,
                numero: parsedSelf.numero || "",
                topic: parsedSelf.topic || caso.nome,
                categoryKey: selfCat,
                imageUrls: [],
                respostaImageUrls: [],
                forceReload: true,
                tagEmojis: selfTags,
              });
            }
          }

          // Remove do Supabase qualquer questão cujo ID deixou de existir ou foi alterado no Notion
          const staleIds = dbRes
            .filter(r => r.notion_last_edited_time !== "local" && !foundCleanIds.has(r.id.replace(/-/g, "")))
            .map(r => r.id);
          const allToDelete = [...new Set([...staleIds, ...outdatedIdsToDelete])];
          if (allToDelete.length > 0) {
            const cacheKeysToDel = allToDelete.flatMap(id => {
              const c = id.replace(/-/g, "");
              return [`qfull_${c}`, c];
            });
            await Promise.allSettled([
              supabase.from("notion_questoes_banco").delete().in("id", allToDelete),
              supabase.from("notion_cache_blocos").delete().in("block_id", cacheKeysToDel),
            ]);
            if (rootBlockId) {
              const cleanRoot = extractNotionBlockId(rootBlockId).replace(/-/g, "");
              bancoIdsLoadedPromise = null;
              questoesDoBlocoCache.delete(cleanRoot);
              questoesDetalhesCache.delete(cleanRoot);
              try {
                localStorage.removeItem(`notion_c_ids_${cleanRoot}`);
                localStorage.removeItem(`notion_c_det_${cleanRoot}`);
              } catch {}
            }
          }
        } else {
          // Notion demorou > 3s ou indisponível: pega do Supabase
          const mappedDb: Questao[] = dbRes.map((b: any) => {
            const dbTopicParsed = b.topico ? parseQuestaoTitle(b.topico).topic : "";
            const tagEmojis = extractQuestionTagEmojis("", undefined, b.topico);
            return {
              id: b.id,
              numero: b.numero || "",
              topic: dbTopicParsed || "",
              categoryKey: (b.categoria || "media") as CategoryKey,
              enunciadoTexto: b.enunciado_texto || undefined,
              imageUrls: Array.isArray(b.imagens_urls) ? b.imagens_urls : [],
              resposta: b.gabarito_texto || undefined,
              respostaImageUrls: Array.isArray(b.gabarito_imagens_urls) ? b.gabarito_imagens_urls : [],
              caseLabel: b.caso_nome || caso.nome,
              tagEmojis,
            };
          });
          const seedTime = Date.now();
          for (const mq of mappedDb) {
            const qClean = mq.id.replace(/-/g, "");
            const qFull: FullQuestaoData = {
              children: [],
              imgs: mq.imageUrls,
              rImgs: mq.respostaImageUrls ?? [],
              textEnunciado: mq.enunciadoTexto,
              textResp: mq.resposta,
              foundToggleId: null,
            };
            if (hasFullQuestaoContent(qFull) && !isFullQuestaoExpired(qFull)) {
              fullQuestaoCache.set(qClean, { data: qFull, timestamp: seedTime });
            }
          }
          tempQuestoes.push(...mappedDb);

          const rawSbChildren = await fetchChildren(caso.id, false, false).catch(() => [] as NotionAPIBlock[]);
          const sbChildren = await unwrapNotionContainers(rawSbChildren, false, false).catch(() => rawSbChildren);
          const seenIds = new Set(mappedDb.map(q => q.id.replace(/-/g, "")));
          for (const child of sbChildren) {
            if (!isNavigableNotionContainer(child)) continue;
            const rawTitle = getChildBlockTitle(child);
            const { emojis: textEmojis, numero, topic } = parseQuestaoTitle(rawTitle);
            const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
            const categoryKey = detectCategory([...iconEmoji, ...textEmojis]);
            if (categoryKey) {
              const cClean = child.id.replace(/-/g, "");
              if (!seenIds.has(cClean)) {
                seenIds.add(cClean);
                const tagEmojis = extractQuestionTagEmojis(rawTitle, child.icon?.type === "emoji" ? child.icon.emoji : undefined);
                tempQuestoes.push({ id: child.id, numero, topic, categoryKey, imageUrls: [], respostaImageUrls: [], tagEmojis });
              }
            } else if (rawTitle || child.has_children) {
              tempSubcasos.push({ id: child.id, nome: rawTitle || "Sem nome", questoes: [] });
            }
          }
        }

        for (const mq of tempQuestoes.slice(0, 6)) {
          preloadImageUrls(mq.imageUrls);
        }

        if (active) {
          try {
            const savedSub = localStorage.getItem(`notion_subcasos_order_${caso.id}`);
            if (savedSub) {
              const orderIds: string[] = JSON.parse(savedSub);
              const map = new Map<string, number>();
              orderIds.forEach((id, i) => map.set(id, i));
              tempSubcasos.sort((a, b) => {
                const idxA = map.has(a.id) ? map.get(a.id)! : 999;
                const idxB = map.has(b.id) ? map.get(b.id)! : 999;
                return idxA - idxB;
              });
            }
          } catch (e) {}

          let savedQuestionOrder: string[] = [];
          try {
            const savedQ = localStorage.getItem(`notion_questoes_order_${caso.id}`);
            if (savedQ) savedQuestionOrder = JSON.parse(savedQ);
          } catch (e) {
            savedQuestionOrder = [];
          }

          setQuestoes(sortQuestoesPorDificuldade(tempQuestoes, savedQuestionOrder));
          setSubcasos(tempSubcasos);
          setLoaded(true);
        }
      } catch (e) {
        console.error("Erro ao carregar caso:", e);
      } finally {
        loadingRef.current = false;
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      loadingRef.current = false;
    };
  }, [open, caso.id, caso.nome, caso.questoes, loaded, rootBlockId]);

  const effectiveStatus = statusFiltro !== "todas" ? statusFiltro : (apenasComErros ? "erros" : "todas");

  const sortedQuestoes = useMemo(() => {
    const classified = questoes.map(question => {
      const canonId = canonicalNotionId(question.id);
      const qStats = getStatsFromMap(resultadosMap, question.id);
      const overrideCat = overrides.get(canonId) ?? overrides.get(question.id);
      return {
        ...question,
        categoryKey: qStats?.ultimaClassificacao ?? overrideCat ?? question.categoryKey,
      };
    });
    if (effectiveStatus !== "mais_erros" || !resultadosMap) return classified;
    return classified.sort((a, b) => {
      const aErros = getStatsFromMap(resultadosMap, a.id)?.totalErros ?? 0;
      const bErros = getStatsFromMap(resultadosMap, b.id)?.totalErros ?? 0;
      return bErros - aErros;
    });
  }, [questoes, effectiveStatus, resultadosMap, overrides]);

  const filteredQuestoes = useMemo(() => {
    if (classificacaoFiltro === "todas") return sortedQuestoes;
    return sortedQuestoes.filter(q => {
      const canonId = canonicalNotionId(q.id);
      const qStats = getStatsFromMap(resultadosMap, q.id);
      const overrideCat = overrides.get(canonId) ?? overrides.get(q.id);
      const hasCustomOrAttemptClass = overrides.has(canonId) || overrides.has(q.id) || Boolean(qStats?.ultimaClassificacao);
      const currentCat = qStats?.ultimaClassificacao ?? overrideCat ?? q.categoryKey;
      if (classificacaoFiltro === "personalizadas") return hasCustomOrAttemptClass;
      if (classificacaoFiltro === "padrao") return !hasCustomOrAttemptClass;
      return currentCat === classificacaoFiltro;
    });
  }, [sortedQuestoes, classificacaoFiltro, overrides, resultadosMap]);

  type QuestaoRenderEntry =
    | { type: "group"; key: string; emoji: string; items: { q: Questao; flatIdx: number }[] }
    | { type: "single"; q: Questao; flatIdx: number };

  const questaoRenderEntries = useMemo<QuestaoRenderEntry[]>(() => {
    const emojiCounts = new Map<string, { display: string; count: number }>();
    for (const q of filteredQuestoes) {
      const tags = q.tagEmojis && q.tagEmojis.length > 0
        ? q.tagEmojis
        : extractQuestionTagEmojis("", undefined, q.topic);
      const seenInQ = new Set<string>();
      for (const em of tags) {
        const key = normalizeTagEmojiKey(em);
        if (!key || seenInQ.has(key)) continue;
        seenInQ.add(key);
        const curr = emojiCounts.get(key);
        if (curr) curr.count++;
        else emojiCounts.set(key, { display: em, count: 1 });
      }
    }

    const sharedKeys = new Set<string>();
    for (const [k, info] of emojiCounts.entries()) {
      if (info.count >= 2) sharedKeys.add(k);
    }

    if (sharedKeys.size === 0) {
      return filteredQuestoes.map((q, flatIdx) => ({ type: "single", q, flatIdx }));
    }

    const groupBuckets = new Map<string, { emoji: string; items: { q: Questao; flatIdx: number }[] }>();
    const assignedGroupByFlatIdx = new Map<number, string>();

    filteredQuestoes.forEach((q, flatIdx) => {
      const tags = q.tagEmojis && q.tagEmojis.length > 0
        ? q.tagEmojis
        : extractQuestionTagEmojis("", undefined, q.topic);
      const matchedKey = tags.map(normalizeTagEmojiKey).find(k => sharedKeys.has(k));
      if (matchedKey) {
        assignedGroupByFlatIdx.set(flatIdx, matchedKey);
        const existing = groupBuckets.get(matchedKey);
        if (existing) {
          existing.items.push({ q, flatIdx });
        } else {
          groupBuckets.set(matchedKey, {
            emoji: emojiCounts.get(matchedKey)!.display,
            items: [{ q, flatIdx }],
          });
        }
      }
    });

    const entries: QuestaoRenderEntry[] = [];
    const emittedGroups = new Set<string>();
    filteredQuestoes.forEach((q, flatIdx) => {
      const gKey = assignedGroupByFlatIdx.get(flatIdx);
      if (gKey) {
        if (!emittedGroups.has(gKey)) {
          emittedGroups.add(gKey);
          const bucket = groupBuckets.get(gKey)!;
          const sortedItems = [...bucket.items].sort(
            (a, b) => parseInt(a.q.numero || "0", 10) - parseInt(b.q.numero || "0", 10)
          );
          entries.push({ type: "group", key: gKey, emoji: bucket.emoji, items: sortedItems });
        }
      } else {
        entries.push({ type: "single", q, flatIdx });
      }
    });

    return entries;
  }, [filteredQuestoes]);

  const toggleEmojiGroup = useCallback((groupKey: string) => {
    setCollapsedEmojiGroups(prev => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  }, []);

  const errosInCaso = loaded && resultadosMap
    ? (effectiveStatus === "mais_erros"
        ? questoes.filter(q => (getStatsFromMap(resultadosMap, q.id)?.totalErros ?? 0) > 0).length
        : questoes.filter(q => getStatsFromMap(resultadosMap, q.id)?.ultimo === "erro").length)
    : 0;

  if ((effectiveStatus === "erros" || effectiveStatus === "mais_erros") && loaded && errosInCaso === 0) {
    return null;
  }

  if (classificacaoFiltro !== "todas" && loaded && filteredQuestoes.length === 0 && subcasos.length === 0) {
    return null;
  }

  const hasErrosInCaso = (effectiveStatus === "erros" || effectiveStatus === "mais_erros") && errosInCaso > 0;
  const hasContent = filteredQuestoes.length > 0 || subcasos.length > 0;
  const hasSubcasos = subcasos.length > 0;
  const hasDirectQuestoes = filteredQuestoes.length > 0;
  const isSubcaso = depth > 0;

  return (
    <div
      draggable={isAdmin}
      onDragStart={(e) => {
        if (!isAdmin) return;
        e.dataTransfer.setData("text/plain", caso.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (isAdmin) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setIsDraggingOver(true);
        }
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={(e) => {
        if (isAdmin) {
          e.preventDefault();
          setIsDraggingOver(false);
          const draggedId = e.dataTransfer.getData("text/plain");
          if (draggedId && draggedId !== caso.id && onDropCaso) {
            onDropCaso(draggedId, caso.id);
          }
        }
      }}
      className={`flex flex-col select-none ${isDraggingOver ? "bg-indigo-600/15 rounded-lg" : ""}`}
    >
        <div
          onClick={() => setOpenState({ open: !open, seq: expandSignal?.seq ?? openState.seq })}
          className={`flex items-center justify-between gap-2.5 px-3 py-1.5 min-h-[38px] rounded-xl cursor-pointer transition-colors group ${
            isDraggingOver
              ? "bg-indigo-500/15 ring-1 ring-indigo-500/60 text-white"
              : hasErrosInCaso
              ? "bg-rose-500/[0.06] hover:bg-rose-500/[0.10] text-rose-100"
              : open
              ? "bg-white/[0.05] hover:bg-white/[0.07] text-slate-100"
              : "bg-white/[0.025] hover:bg-white/[0.05] text-slate-100"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {isAdmin && (
              <span
                onClick={(e) => e.stopPropagation()}
                className="cursor-grab active:cursor-grabbing p-0.5 text-neutral-500 hover:text-indigo-300 shrink-0 select-none"
                title="Arrastar para reordenar caso"
              >
                <GripVertical size={12} />
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenState({ open: !open, seq: expandSignal?.seq ?? openState.seq });
              }}
              className="w-4 h-4 flex items-center justify-center text-slate-400 hover:text-white shrink-0"
            >
              {loading ? (
                <Loader2 size={12} className="animate-spin text-indigo-400" />
              ) : (
                <ChevronDown size={14} className={`transition-transform duration-150 ${open ? "" : "-rotate-90"}`} />
              )}
            </button>

            <Folder size={15} className="text-amber-400 fill-amber-400/90 shrink-0" />

            <span className={`font-medium tracking-wide truncate ${isSubcaso ? "text-[12.5px]" : "text-[13px]"} ${hasErrosInCaso ? "text-rose-100" : "text-slate-100"}`}>
              {caso.nome}
            </span>

            {hasErrosInCaso && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-normal text-rose-300 bg-rose-500/15 border border-rose-500/25 shrink-0 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                {errosInCaso}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <BlocoStatsBadge
              blockId={caso.id}
              resultadosMap={resultadosMap}
              duvidasIds={duvidasIds}
            />

            <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setShowCasoMenu(v => !v)}
                aria-label={`Opções de "${caso.nome}"`}
                aria-expanded={showCasoMenu}
                title="Opções do caso"
                className={`w-6 h-6 flex items-center justify-center rounded-md transition-colors ${
                  showCasoMenu
                    ? "bg-white/[0.10] text-white"
                    : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.07]"
                }`}
              >
                <MoreHorizontal size={14} />
              </button>

              {showCasoMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowCasoMenu(false)}
                  />
                  <div className="absolute right-0 top-full mt-1.5 w-52 z-50 bg-[#222222] border border-white/[0.10] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCasoMenu(false);
                        onPrintCaso?.(caso, questoes);
                      }}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <Printer size={12} className="text-indigo-300 shrink-0" />
                      <span>Imprimir caso</span>
                    </button>

                    {isAdmin && rootBlockId && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowCasoMenu(false);
                            openRenameCaso({
                              rootBlockId,
                              parentBlockId: parentBlockId || rootBlockId,
                              casoId: caso.id,
                              currentNome: caso.nome,
                              isSubcaso,
                              parentPathPrefix,
                              existingSiblings: siblingCasos,
                            });
                          }}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                        >
                          <Pencil size={12} className="text-amber-300 shrink-0" />
                          <span>{isSubcaso ? "Renomear subcaso" : "Renomear caso"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowCasoMenu(false);
                            openMoveCaso({
                              fromRootBlockId: rootBlockId,
                              fromParentBlockId: parentBlockId || rootBlockId,
                              casoId: caso.id,
                              casoNome: caso.nome,
                              isSubcaso,
                              existingSiblings: siblingCasos,
                            });
                          }}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                        >
                          <FolderInput size={12} className="text-indigo-300 shrink-0" />
                          <span>{isSubcaso ? "Mover subcaso" : "Mover caso"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowCasoMenu(false);
                            openCreateSubcaso(rootBlockId, caso.id, caso.nome);
                          }}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                        >
                          <Plus size={12} className="text-indigo-300 shrink-0" />
                          <span>Adicionar subcaso</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowCasoMenu(false);
                            openCreateQuestao(rootBlockId, caso.id);
                          }}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                        >
                          <FilePlus2 size={12} className="text-emerald-300 shrink-0" />
                          <span>Nova questão</span>
                        </button>
                      </>
                    )}

                    {isAdmin && (
                      <div className="flex items-center gap-1 pt-1 mt-0.5 border-t border-white/[0.06]">
                        <button
                          type="button"
                          disabled={isFirst}
                          onClick={() => { setShowCasoMenu(false); onMoveUp?.(caso.id); }}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] text-slate-300 hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                        >
                          <ArrowUp size={11} /> Subir
                        </button>
                        <button
                          type="button"
                          disabled={isLast}
                          onClick={() => { setShowCasoMenu(false); onMoveDown?.(caso.id); }}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] text-slate-300 hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                        >
                          <ArrowDown size={11} /> Descer
                        </button>
                      </div>
                    )}

                    {isAdmin && rootBlockId && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowCasoMenu(false);
                          void deleteCaso(rootBlockId, parentBlockId || rootBlockId, caso.id, caso.nome);
                        }}
                        className="flex items-center gap-2 px-2.5 py-1.5 mt-0.5 rounded-lg text-[11.5px] text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
                      >
                        <Trash2 size={12} className="shrink-0" />
                        <span>{isSubcaso ? "Excluir subcaso" : "Excluir caso"}</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

      {open && (
        <div className="flex flex-col gap-1.5 pt-1.5 pb-0.5 ml-2 pl-3 border-l border-white/[0.08]">
          {loading && !loaded ? (
            <div className={`flex items-center gap-2 text-xs text-slate-400 py-2 pl-6`}>
              <Loader2 size={12} className="animate-spin text-indigo-400" />
              Carregando...
            </div>
          ) : !hasContent ? (
            <div className={`flex items-center gap-2.5 flex-wrap py-2 px-2 pl-6`}>
              <span className="text-xs text-slate-500 italic">
                {classificacaoFiltro !== "todas" ? "Nenhuma questão com esta classificação neste caso." : "Sem questões registradas."}
              </span>
              {isAdmin && rootBlockId && classificacaoFiltro === "todas" && (
                <>
                  <button
                    type="button"
                    onClick={() => openCreateSubcaso(rootBlockId, caso.id, caso.nome)}
                    className="text-[11px] font-normal text-indigo-300 hover:text-indigo-200 px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 transition-colors"
                  >
                    + Criar Subcaso
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateQuestao(rootBlockId, caso.id)}
                    className="text-[11px] font-normal text-emerald-300 hover:text-emerald-200 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 transition-colors"
                  >
                    + Criar Questão
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              {subcasos.map((sub, idx) => (
                  <TreeBranchItem
                    key={sub.id}
                    isFirst={idx === 0}
                    isLast={!hasDirectQuestoes && idx === subcasos.length - 1}
                    elbowCenterPx={19}
                  >
                  <CasoCard 
                    caso={sub} 
                    depth={depth + 1} 
                    user={user} 
                    duvidasIds={duvidasIds}
                    onToggleDuvida={onToggleDuvida}
                    onAnswered={onAnswered}
                    resultadosMap={resultadosMap}
                    apenasComErros={apenasComErros}
                    statusFiltro={statusFiltro}
                    feitasHojeIds={feitasHojeIds}
                    isAdmin={isAdmin}
                    expandSignal={expandSignal}
                    onMoveUp={(id) => handleMoveSubcaso(id, "up")}
                    onMoveDown={(id) => handleMoveSubcaso(id, "down")}
                    onDropCaso={handleDropSubcaso}
                    isFirst={idx === 0}
                    isLast={idx === subcasos.length - 1}
                    refreshKey={refreshKey}
                    onPrintCaso={onPrintCaso}
                    rootBlockId={rootBlockId}
                    parentBlockId={caso.id}
                    parentPathPrefix={parentPathPrefix ? `${parentPathPrefix} › ${caso.nome}` : caso.nome}
                    siblingCasos={subcasos.map(s => ({ id: s.id, nome: s.nome }))}
                  />
                </TreeBranchItem>
              ))}

              {hasDirectQuestoes && questaoRenderEntries.map((entry, entryIdx) => {
                const isFirstItem = !hasSubcasos && entryIdx === 0;
                const isLastItem = entryIdx === questaoRenderEntries.length - 1;

                if (entry.type === "group") {
                  const isGroupCollapsed = collapsedEmojiGroups.has(entry.key);
                  return (
                    <TreeBranchItem
                      key={`emoji-group-${entry.key}`}
                      isFirst={isFirstItem}
                      isLast={isLastItem}
                      elbowCenterPx={17}
                    >
                      <div className="rounded-r-lg border-l-2 border-amber-400/70 bg-amber-500/[0.03] px-2.5 py-1.5">
                        <button
                          type="button"
                          onClick={() => toggleEmojiGroup(entry.key)}
                          className="w-full flex items-center gap-1.5 text-left rounded-md hover:bg-white/[0.03] px-1 py-0.5 transition-colors"
                        >
                          <ChevronRight
                            size={11}
                            className={`text-amber-300/80 shrink-0 transition-transform duration-150 ${!isGroupCollapsed ? "rotate-90" : ""}`}
                          />
                          <span className="text-[11px] leading-none shrink-0">{entry.emoji}</span>
                          <span className="text-[11px] font-normal text-amber-200/90 truncate">
                            Mesma resolução e raciocínio
                          </span>
                          <span className="text-[10px] text-amber-200/70 px-1.5 py-0 rounded-full bg-amber-500/10 shrink-0 tabular-nums">
                            {entry.items.length} questões
                          </span>
                          <span className="text-[10px] text-slate-500 truncate ml-auto hidden sm:inline tabular-nums">
                            Q{entry.items.map(i => i.q.numero || "?").slice(0, 8).join(", ")}
                            {entry.items.length > 8 ? "…" : ""}
                          </span>
                        </button>

                        {!isGroupCollapsed && (
                          <div className="flex flex-col gap-1.5 pt-1.5 pb-0.5">
                            {entry.items.map(({ q, flatIdx }, subIdx) => (
                              <TreeBranchItem
                                key={q.id}
                                isFirst={subIdx === 0}
                                isLast={subIdx === entry.items.length - 1}
                                elbowCenterPx={17}
                              >
                                <QuestaoRow
                                  questao={q}
                                  user={user}
                                  isDuvida={duvidasIds.has(canonicalNotionId(q.id)) || duvidasIds.has(q.id)}
                                  onToggleDuvida={onToggleDuvida}
                                  onAnswered={onAnswered}
                                  stats={getStatsFromMap(resultadosMap, q.id)}
                                  apenasComErros={apenasComErros}
                                  statusFiltro={statusFiltro}
                                  feitasHojeIds={feitasHojeIds}
                                  isAdmin={isAdmin}
                                  onMoveUp={(id) => handleMoveQuestao(id, "up")}
                                  onMoveDown={(id) => handleMoveQuestao(id, "down")}
                                  onDropQuestao={handleDropQuestao}
                                  isFirst={flatIdx === 0}
                                  isLast={flatIdx === filteredQuestoes.length - 1}
                                  onNextQuestion={flatIdx < filteredQuestoes.length - 1 ? () => setZoomedQuestaoIndex(flatIdx + 1) : undefined}
                                  onPrevQuestion={flatIdx > 0 ? () => setZoomedQuestaoIndex(flatIdx - 1) : undefined}
                                  hasNextQuestion={flatIdx < filteredQuestoes.length - 1}
                                  hasPrevQuestion={flatIdx > 0}
                                  rootBlockId={rootBlockId}
                                  casoId={caso.id}
                                  casoNome={caso.nome}
                                />
                              </TreeBranchItem>
                            ))}
                          </div>
                        )}
                      </div>
                    </TreeBranchItem>
                  );
                }

                const { q, flatIdx } = entry;
                return (
                  <TreeBranchItem
                    key={q.id}
                    isFirst={isFirstItem}
                    isLast={isLastItem}
                    elbowCenterPx={16}
                  >
                    <QuestaoRow 
                      questao={q} 
                      user={user} 
                      isDuvida={duvidasIds.has(canonicalNotionId(q.id)) || duvidasIds.has(q.id)}
                      onToggleDuvida={onToggleDuvida}
                      onAnswered={onAnswered}
                      stats={getStatsFromMap(resultadosMap, q.id)}
                      apenasComErros={apenasComErros}
                      statusFiltro={statusFiltro}
                      feitasHojeIds={feitasHojeIds}
                      isAdmin={isAdmin}
                      onMoveUp={(id) => handleMoveQuestao(id, "up")}
                      onMoveDown={(id) => handleMoveQuestao(id, "down")}
                      onDropQuestao={handleDropQuestao}
                      isFirst={flatIdx === 0}
                      isLast={flatIdx === filteredQuestoes.length - 1}
                      onNextQuestion={flatIdx < filteredQuestoes.length - 1 ? () => setZoomedQuestaoIndex(flatIdx + 1) : undefined}
                      onPrevQuestion={flatIdx > 0 ? () => setZoomedQuestaoIndex(flatIdx - 1) : undefined}
                      hasNextQuestion={flatIdx < filteredQuestoes.length - 1}
                      hasPrevQuestion={flatIdx > 0}
                      rootBlockId={rootBlockId}
                      casoId={caso.id}
                      casoNome={caso.nome}
                    />
                  </TreeBranchItem>
                );
              })}
            </>
          )}
        </div>
      )}

      {zoomedQuestaoIndex !== null && questoes[zoomedQuestaoIndex] && (
        <ZoomedQuestaoWrapper
          questao={questoes[zoomedQuestaoIndex]}
          user={user}
          duvidasIds={duvidasIds}
          onToggleDuvida={onToggleDuvida}
          onAnswered={onAnswered}
          onClose={() => setZoomedQuestaoIndex(null)}
          onNext={zoomedQuestaoIndex < questoes.length - 1 ? () => setZoomedQuestaoIndex(zoomedQuestaoIndex + 1) : undefined}
          onPrev={zoomedQuestaoIndex > 0 ? () => setZoomedQuestaoIndex(zoomedQuestaoIndex - 1) : undefined}
          hasNext={zoomedQuestaoIndex < questoes.length - 1}
          hasPrev={zoomedQuestaoIndex > 0}
        />
      )}
    </div>
  );
});

function BlockViewer({ 
  block, 
  user,
  duvidasIds,
  onToggleDuvida,
  onAnswered,
  resultadosMap,
  apenasComErros,
  statusFiltro = "todas",
  feitasHojeIds = [],
  isAdmin = false,
  refreshKey,
  onPrintCaso,
  casoSearch: controlledCasoSearch,
  onCasoSearchChange,
  casoExpandSignal,
  onCasosLoaded,
}: { 
  block: NotionBlockRow; 
  user: any;
  duvidasIds: Set<string>;
  onToggleDuvida: (questaoId: string, marcar: boolean) => Promise<void>;
  onAnswered: () => void;
  resultadosMap?: Map<string, QuestaoStats>;
  apenasComErros?: boolean;
  statusFiltro?: NotionStatusFiltro;
  feitasHojeIds?: string[];
  isAdmin?: boolean;
  refreshKey?: number;
  onPrintCaso?: (caso: Caso, questoes?: Questao[]) => void;
  casoSearch?: string;
  onCasoSearchChange?: (value: string) => void;
  casoExpandSignal?: { mode: "expand" | "collapse"; seq: number } | null;
  onCasosLoaded?: (casos: Array<{ id: string; nome: string }>) => void;
}) {
  const { overrides, classificacaoFiltro } = useContext(ClassificationContext);
  const builder = useContext(BuilderActionsContext);
  const prevRefreshKeyRef = useRef(0);
  const [casos, setCasos] = useState<Caso[]>([]);
  const [allBlockItens, setAllBlockItens] = useState<QuestaoResumo[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [internalCasoSearch, setInternalCasoSearch] = useState("");
  const casoSearch = controlledCasoSearch !== undefined ? controlledCasoSearch : internalCasoSearch;
  const setCasoSearch = onCasoSearchChange ?? setInternalCasoSearch;
  const expandSignal = casoExpandSignal ?? null;

  useEffect(() => {
    onCasosLoaded?.(casos.map(c => ({ id: c.id, nome: c.nome })));
  }, [casos, onCasosLoaded]);

  const effectiveStatus = statusFiltro !== "todas" ? statusFiltro : (apenasComErros ? "erros" : "todas");

  const handleReorderCasos = (newCasos: Caso[]) => {
    setCasos(newCasos);
    try {
      const idOrder = newCasos.map(c => c.id);
      localStorage.setItem(`notion_casos_order_${block.block_id}`, JSON.stringify(idOrder));
    } catch (e) {}
  };

  const handleMoveCaso = (casoId: string, direction: "up" | "down") => {
    setCasos(prev => {
      const idx = prev.findIndex(c => c.id === casoId);
      if (idx === -1) return prev;
      const newIdx = direction === "up" ? idx - 1 : idx + 1;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(newIdx, 0, moved);
      handleReorderCasos(copy);
      return copy;
    });
  };

  const handleDropCaso = (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    setCasos(prev => {
      const dragIdx = prev.findIndex(c => c.id === draggedId);
      const targetIdx = prev.findIndex(c => c.id === targetId);
      if (dragIdx === -1 || targetIdx === -1) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(dragIdx, 1);
      copy.splice(targetIdx, 0, moved);
      handleReorderCasos(copy);
      return copy;
    });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true); setError("");
      try {
        const blockUuid = extractNotionBlockId(block.block_id);
        const clean = blockUuid.replace(/-/g, "");
        const currentRefreshKey = refreshKey ?? 0;
        const forceFetch = currentRefreshKey > prevRefreshKeyRef.current;
        prevRefreshKeyRef.current = currentRefreshKey;

        if (effectiveStatus !== "todas") {
          const details = await collectQuestaoDetails(blockUuid, forceFetch);
          if (!cancelled) {
            setAllBlockItens(details.itens);
            setLoading(false);
          }
          return;
        }
        if (!cancelled) {
          setAllBlockItens(null);
        }

        let built: Caso[] = [];

        try {
          let loadedFromNotion = false;
          let notionErrorMsg = "";

          const notionEnabled = await isNotionEnabled();
          if (notionEnabled) {
            const notionPromise = (async () => {
              const rawRoot = await fetchChildren(blockUuid, forceFetch, true);
              const notionRootChildren = await unwrapNotionContainers(rawRoot, forceFetch, true);
              const casosList: Caso[] = [];
              const directRootQuestions: Questao[] = [];

              for (const child of notionRootChildren) {
                const rawTitle = getChildBlockTitle(child);

                if (child.type === "toggle") {
                  const { emojis: textEmojis, numero, topic } = parseQuestaoTitle(rawTitle);
                  const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
                  const categoryKey = detectCategory([...iconEmoji, ...textEmojis]);
                  if (categoryKey) {
                    const tagEmojis = extractQuestionTagEmojis(rawTitle, child.icon?.type === "emoji" ? child.icon.emoji : undefined);
                    directRootQuestions.push({
                      id: child.id,
                      numero,
                      topic,
                      categoryKey,
                      imageUrls: [],
                      respostaImageUrls: [],
                      caseLabel: block.nome || "Geral",
                      lastEditedTime: child.last_edited_time,
                      tagEmojis,
                    });
                    continue;
                  }
                  casosList.push({ id: child.id, nome: rawTitle || "Sem nome", questoes: [] });
                } else if (isNavigableNotionContainer(child) && (rawTitle || child.has_children)) {
                  const { emojis: textEmojis, numero, topic } = parseQuestaoTitle(rawTitle);
                  const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
                  const categoryKey = detectCategory([...iconEmoji, ...textEmojis]);
                  if (categoryKey) {
                    const tagEmojis = extractQuestionTagEmojis(rawTitle, child.icon?.type === "emoji" ? child.icon.emoji : undefined);
                    directRootQuestions.push({
                      id: child.id,
                      numero,
                      topic,
                      categoryKey,
                      imageUrls: [],
                      respostaImageUrls: [],
                      caseLabel: block.nome || "Geral",
                      lastEditedTime: child.last_edited_time,
                      tagEmojis,
                    });
                  } else {
                    casosList.push({ id: child.id, nome: rawTitle || "Sem nome", questoes: [] });
                  }
                }
              }

              // Se o próprio bloco cadastrado é uma única Questão (ex: link copiado direto de um toggle de questão,
              // cujos filhos são parágrafos/imagens/toggle "Resposta"), encapsula o próprio bloco como questão única.
              const onlyRespostaCasos =
                casosList.length > 0 && casosList.every(c => c.nome.toLowerCase().includes("resposta"));
              const hasQuestionBody = notionRootChildren.some(
                c => c.type === "image" || (c.type === "paragraph" && richText(c.paragraph?.rich_text).trim().length > 0)
              );
              if (directRootQuestions.length === 0 && (onlyRespostaCasos || (casosList.length === 0 && hasQuestionBody))) {
                const selfBlock = await fetchNotionBlock(blockUuid).catch(() => null);
                const selfTitle = selfBlock ? getChildBlockTitle(selfBlock) : block.nome;
                const parsedSelf = parseQuestaoTitle(selfTitle || block.nome);
                const selfIconEmoji = selfBlock?.icon?.type === "emoji" && selfBlock.icon.emoji ? [selfBlock.icon.emoji] : [];
                const selfCategory = detectCategory([...selfIconEmoji, ...parsedSelf.emojis]);
                if (selfCategory || onlyRespostaCasos || hasQuestionBody) {
                  if (onlyRespostaCasos) casosList.length = 0;
                  const selfTags = extractQuestionTagEmojis(selfTitle || block.nome, selfIconEmoji[0]);
                  directRootQuestions.push({
                    id: blockUuid,
                    numero: parsedSelf.numero || "1",
                    topic: parsedSelf.topic || selfTitle || block.nome,
                    categoryKey: selfCategory || "media",
                    imageUrls: [],
                    respostaImageUrls: [],
                    caseLabel: block.nome || "Questão",
                    lastEditedTime: selfBlock?.last_edited_time,
                    forceReload: true,
                    tagEmojis: selfTags,
                  });
                }
              }

              if (directRootQuestions.length > 0) {
                casosList.unshift({
                  id: blockUuid,
                  nome: block.nome || "Questões",
                  questoes: directRootQuestions,
                });
              }

              // Reconcilia em background apenas questões diretas da raiz quando sincronizado forçadamente
              if (forceFetch) {
                const validDirectQCleanIds = new Set(directRootQuestions.map(q => q.id.replace(/-/g, "")));
                supabase
                  .from("notion_questoes_banco")
                  .select("id, caso_id, notion_last_edited_time")
                  .or(`bloco_raiz_id.eq.${block.block_id},bloco_raiz_id.eq.${blockUuid},bloco_raiz_id.eq.${clean}`)
                  .then(({ data: existingRows }) => {
                    if (!existingRows || existingRows.length === 0) return;
                    const staleIds = existingRows
                      .filter((r: any) => {
                        if (r.notion_last_edited_time === "local") return false;
                        const rClean = String(r.id).replace(/-/g, "");
                        const cClean = r.caso_id ? String(r.caso_id).replace(/-/g, "") : "";
                        if (cClean && cClean !== clean) return false;
                        return !validDirectQCleanIds.has(rClean);
                      })
                      .map((r: any) => r.id);
                    if (staleIds.length > 0) {
                      supabase.from("notion_questoes_banco").delete().in("id", staleIds).then(() => {
                        bancoIdsLoadedPromise = null;
                        questoesDoBlocoCache.delete(clean);
                        questoesDetalhesCache.delete(clean);
                        try {
                          localStorage.removeItem(`notion_c_ids_${clean}`);
                          localStorage.removeItem(`notion_c_det_${clean}`);
                        } catch {}
                      }, () => {});
                    }
                  }, () => {});
              }

              return casosList;
            })().catch((err: any) => {
              notionErrorMsg = err?.message || "Erro ao consultar o Notion.";
              return null;
            });

            const timeoutPromise = new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 3000)
            );

            const result = await Promise.race([notionPromise, timeoutPromise]);
            if (result !== null) {
              built = result;
              loadedFromNotion = true;
            }
          }

          if (!loadedFromNotion) {
            // Se Notion demorou > 3 segundos, falhou ou não está configurado -> pega do Supabase
            const [rawSbRootChildren, dbRows] = await Promise.all([
              fetchChildren(blockUuid, false, false).catch(() => [] as NotionAPIBlock[]),
              supabase
                .from("notion_questoes_banco")
                .select("id, caso_id, caso_nome, numero, topico, categoria")
                .or(`bloco_raiz_id.eq.${block.block_id},bloco_raiz_id.eq.${blockUuid},bloco_raiz_id.eq.${clean}`)
                .then(r => (r.data ?? []) as any[], () => [] as any[]),
            ]);
            const sbRootChildren = await unwrapNotionContainers(rawSbRootChildren, false, false).catch(() => rawSbRootChildren);

            if (sbRootChildren.length > 0) {
              const directRootQuestions: Questao[] = [];
              for (const child of sbRootChildren) {
                const rawTitle = getChildBlockTitle(child);

                if (isNavigableNotionContainer(child)) {
                  const { emojis: textEmojis, numero, topic } = parseQuestaoTitle(rawTitle);
                  const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
                  const categoryKey = detectCategory([...iconEmoji, ...textEmojis]);
                  if (categoryKey) {
                    const tagEmojis = extractQuestionTagEmojis(rawTitle, child.icon?.type === "emoji" ? child.icon.emoji : undefined);
                    directRootQuestions.push({
                      id: child.id,
                      numero,
                      topic,
                      categoryKey,
                      imageUrls: [],
                      respostaImageUrls: [],
                      caseLabel: block.nome || "Geral",
                      tagEmojis,
                    });
                    continue;
                  }
                  if (rawTitle || child.has_children) {
                    built.push({ id: child.id, nome: rawTitle || "Sem nome", questoes: [] });
                  }
                }
              }
              if (directRootQuestions.length > 0) {
                built.unshift({
                  id: blockUuid,
                  nome: block.nome || "Questões",
                  questoes: directRootQuestions,
                });
              }
            } else if (dbRows.length > 0) {
              const seenCasos = new Map<string, Caso>();
              for (const row of dbRows) {
                const cId = row.caso_id || blockUuid;
                const cNome = row.caso_nome || block.nome || "Geral";
                const key = cId.replace(/-/g, "") || cNome;
                if (!seenCasos.has(key)) {
                  seenCasos.set(key, { id: cId, nome: cNome, questoes: [] });
                }
                if (!row.caso_id || row.caso_id.replace(/-/g, "") === clean) {
                  const tagEmojis = extractQuestionTagEmojis("", undefined, row.topico);
                  const cleanTopic = row.topico ? parseQuestaoTitle(row.topico).topic : "";
                  seenCasos.get(key)!.questoes.push({
                    id: row.id,
                    numero: row.numero || "",
                    topic: cleanTopic || "",
                    categoryKey: (row.categoria || "media") as CategoryKey,
                    imageUrls: [],
                    respostaImageUrls: [],
                    caseLabel: cNome,
                    tagEmojis,
                  });
                }
              }
              built = Array.from(seenCasos.values());
            } else {
              const details = await collectQuestaoDetails(blockUuid, false).catch(() => null);
              if (details && details.itens.length > 0) {
                const seenCasos = new Map<string, Caso>();
                for (const item of details.itens) {
                  const cNome = item.caseLabel || block.nome || "Geral";
                  if (!seenCasos.has(cNome)) {
                    seenCasos.set(cNome, {
                      id: `${clean}_${seenCasos.size + 1}`,
                      nome: cNome,
                      questoes: [],
                    });
                  }
                  seenCasos.get(cNome)!.questoes.push({
                    id: item.id,
                    numero: item.numero || "",
                    topic: item.topic || "",
                    categoryKey: (item.categoryKey || "media") as CategoryKey,
                    imageUrls: [],
                    respostaImageUrls: [],
                    caseLabel: cNome,
                    tagEmojis: extractQuestionTagEmojis("", undefined, item.topic),
                  });
                }
                built = Array.from(seenCasos.values());
              } else if (notionErrorMsg) {
                if (!cancelled) setError(notionErrorMsg);
              }
            }
          }
        } catch (e: any) {
          if (!cancelled) setError(e.message);
        }

        // Ordenar casos com base na ordem salva
        try {
          const savedCasoOrder = localStorage.getItem(`notion_casos_order_${block.block_id}`);
          if (savedCasoOrder) {
            const orderIds: string[] = JSON.parse(savedCasoOrder);
            const map = new Map<string, number>();
            orderIds.forEach((id, i) => map.set(id, i));
            built.sort((a, b) => {
              const idxA = map.has(a.id) ? map.get(a.id)! : 999;
              const idxB = map.has(b.id) ? map.get(b.id)! : 999;
              return idxA - idxB;
            });
          }
        } catch (e) {}

        if (!cancelled) setCasos(built);
      } catch (e: any) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [block.block_id, effectiveStatus, refreshKey, builder.builderRefreshSeq]);

  const filteredItens = useMemo(() => {
    if (!allBlockItens) return null;
    if (effectiveStatus === "erros") {
      return allBlockItens.filter(i => getStatsFromMap(resultadosMap, i.id)?.ultimo === "erro");
    } else if (effectiveStatus === "nao_sei") {
      return allBlockItens.filter(i => getStatsFromMap(resultadosMap, i.id)?.ultimo === "nao_sei");
    } else if (effectiveStatus === "mais_erros") {
      return allBlockItens.filter(i => (getStatsFromMap(resultadosMap, i.id)?.totalErros ?? 0) > 0);
    } else if (effectiveStatus === "nao_feitas") {
      return allBlockItens.filter(i => !getStatsFromMap(resultadosMap, i.id));
    } else if (effectiveStatus === "feitas_hoje") {
      return allBlockItens.filter(i => {
        const canonId = canonicalNotionId(i.id);
        return feitasHojeIds.includes(canonId) || feitasHojeIds.includes(i.id);
      });
    }
    return allBlockItens;
  }, [allBlockItens, effectiveStatus, resultadosMap, feitasHojeIds]);

  const displayFilteredItens = useMemo(() => {
    if (!filteredItens) return null;
    const term = casoSearch.trim().toLowerCase();
    return filteredItens.filter(item => {
      if (classificacaoFiltro && classificacaoFiltro !== "todas") {
        const canonId = canonicalNotionId(item.id);
        const itemStats = getStatsFromMap(resultadosMap, item.id);
        const overrideCat = overrides.get(canonId) ?? overrides.get(item.id);
        const hasCustomOrAttemptClass = overrides.has(canonId) || overrides.has(item.id) || Boolean(itemStats?.ultimaClassificacao);
        const cat = itemStats?.ultimaClassificacao ?? overrideCat ?? item.categoryKey;
        if (classificacaoFiltro === "personalizadas" && !hasCustomOrAttemptClass) return false;
        else if (classificacaoFiltro === "padrao" && hasCustomOrAttemptClass) return false;
        else if (classificacaoFiltro !== "personalizadas" && classificacaoFiltro !== "padrao" && cat !== classificacaoFiltro) return false;
      }
      if (term) {
        const hay = `${item.caseLabel || ""} ${item.topic || ""} ${item.numero || ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [filteredItens, classificacaoFiltro, overrides, resultadosMap, casoSearch]);

  const displayCasos = useMemo(() => {
    const term = casoSearch.trim().toLowerCase();
    if (!term) return casos;
    return casos.filter(c => c.nome.toLowerCase().includes(term));
  }, [casos, casoSearch]);

  if (loading) return (
    <div className="flex flex-col items-center justify-center py-14 gap-3">
      <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
      <p className="text-[12px] font-normal text-slate-500">Carregando questões...</p>
    </div>
  );

  if (error) return (
    <div className="flex flex-col items-center py-12 gap-2 text-center">
      <p className="text-[12.5px] font-normal text-rose-400">{error}</p>
      <p className="text-[11.5px] font-normal text-slate-500">Verifique se a integração Notion tem acesso a este bloco.</p>
    </div>
  );

  if (effectiveStatus !== "todas") {
    if (!displayFilteredItens || displayFilteredItens.length === 0) {
      const msgMap: Record<string, string> = {
        erros: "Nenhuma questão errada neste caderno.",
        nao_sei: "Nenhuma questão marcada como 'Não sei resolver' neste caderno.",
        mais_erros: "Nenhuma questão errada neste caderno.",
        nao_feitas: "Todas as questões deste caderno já foram respondidas!",
        feitas_hoje: "Nenhuma questão respondida hoje neste caderno.",
      };
      return <p className="text-[12.5px] font-normal text-slate-500 text-center py-8">{msgMap[effectiveStatus] || "Nenhuma questão encontrada com os filtros selecionados."}</p>;
    }

    return (
      <div className="flex flex-col gap-1 my-0.5">
        {displayFilteredItens.map((item) => (
          <div key={item.id}>
            <QuestaoRow
              questao={{
                id: item.id,
                numero: item.numero,
                topic: item.topic,
                categoryKey: item.categoryKey,
                imageUrls: [],
                respostaImageUrls: [],
                caseLabel: item.caseLabel,
              }}
              user={user}
              isDuvida={duvidasIds.has(canonicalNotionId(item.id)) || duvidasIds.has(item.id)}
              onToggleDuvida={onToggleDuvida}
              onAnswered={onAnswered}
              stats={getStatsFromMap(resultadosMap, item.id)}
              statusFiltro={statusFiltro}
              feitasHojeIds={feitasHojeIds}
              isAdmin={isAdmin}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 my-0.5">
      {casoSearch.trim() !== "" && displayCasos.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-2 py-1 text-[11px] text-slate-400">
          <span className="truncate">
            Filtro ativo: <span className="text-slate-200">&ldquo;{casoSearch}&rdquo;</span>
          </span>
          <button
            type="button"
            onClick={() => setCasoSearch("")}
            className="text-indigo-300 hover:text-indigo-200 shrink-0 transition-colors"
          >
            Limpar
          </button>
        </div>
      )}

      {casos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 gap-2.5 text-center">
          <p className="text-[12px] font-normal text-slate-500">Nenhum caso criado neste caderno ainda.</p>
          {isAdmin && (
            <button
              type="button"
              onClick={() => builder.openCreateCaso(block.block_id, block.nome, [])}
              className="text-[11.5px] font-normal text-indigo-300 hover:text-indigo-200 px-3 py-1.5 rounded-lg bg-indigo-500/12 border border-indigo-400/25 transition-colors"
            >
              + Criar primeiro Caso
            </button>
          )}
        </div>
      ) : displayCasos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 gap-2 text-center">
          <p className="text-[12px] font-normal text-slate-400">Nenhum caso corresponde a &ldquo;{casoSearch}&rdquo;.</p>
          <button
            type="button"
            onClick={() => setCasoSearch("")}
            className="text-[11px] text-indigo-300 hover:text-indigo-200 px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-400/20 transition-colors"
          >
            Limpar busca
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5 pt-1 ml-2 pl-3 border-l border-white/[0.08]">
          {displayCasos.map((caso, idx) => {
            const casoCardEl = (
              <CasoCard 
                caso={caso} 
                user={user} 
                duvidasIds={duvidasIds}
                onToggleDuvida={onToggleDuvida}
                onAnswered={onAnswered}
                resultadosMap={resultadosMap}
                apenasComErros={apenasComErros}
                statusFiltro={statusFiltro}
                feitasHojeIds={feitasHojeIds}
                isAdmin={isAdmin}
                expandSignal={expandSignal}
                onMoveUp={(id) => handleMoveCaso(id, "up")}
                onMoveDown={(id) => handleMoveCaso(id, "down")}
                onDropCaso={handleDropCaso}
                isFirst={idx === 0}
                isLast={idx === displayCasos.length - 1}
                refreshKey={refreshKey}
                onPrintCaso={onPrintCaso}
                rootBlockId={block.block_id}
                parentBlockId={block.block_id}
                siblingCasos={casos.map(c => ({ id: c.id, nome: c.nome }))}
              />
            );
            return (
              <TreeBranchItem
                key={caso.id}
                isFirst={idx === 0}
                isLast={idx === displayCasos.length - 1}
                elbowCenterPx={19}
              >
                {casoCardEl}
              </TreeBranchItem>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BlocoStatsBadge({
  block,
  blockId,
  resultadosMap,
  duvidasIds,
  onStatsLoaded,
}: {
  block?: NotionBlockRow;
  blockId?: string;
  resultadosMap?: Map<string, QuestaoStats>;
  duvidasIds: Set<string>;
  onStatsLoaded?: (stats: { acertos: number; erros: number; naoSei: number; duvidas: number; total: number }) => void;
}) {
  const { builderRefreshSeq } = useContext(BuilderActionsContext);
  const targetId = block?.block_id || blockId || "";
  const [ids, setIds] = useState<string[] | null>(null);

  useEffect(() => {
    let active = true;
    if (!targetId) { setIds([]); return; }
    setIds(null);
    collectQuestaoIds(targetId)
      .then(res => { if (active) setIds(res); })
      .catch(() => { if (active) setIds([]); });
    return () => { active = false; };
  }, [targetId, builderRefreshSeq]);

  let acertos = 0, erros = 0, naoSei = 0, duvidas = 0;
  if (ids && resultadosMap) {
    for (const id of ids) {
      const status = getStatsFromMap(resultadosMap, id)?.ultimo;
      if (status === "acerto") acertos++;
      else if (status === "erro") erros++;
      else if (status === "nao_sei") naoSei++;
      if (duvidasIds.has(canonicalNotionId(id)) || duvidasIds.has(id)) duvidas++;
    }
  }

  useEffect(() => {
    if (ids && onStatsLoaded) {
      onStatsLoaded({ acertos, erros, naoSei, duvidas, total: ids.length });
    }
  }, [ids, acertos, erros, naoSei, duvidas, onStatsLoaded]);

  if (ids === null) {
    return <Loader2 size={11} className="animate-spin text-slate-600 shrink-0" />;
  }
  if (ids.length === 0) return null;

  const respondidas = acertos + erros + naoSei;
  const aproveitamento = respondidas > 0 ? Math.round((acertos / respondidas) * 100) : null;

  const aproveitamentoColor =
    aproveitamento === null
      ? "text-slate-500"
      : aproveitamento >= 70
      ? "text-emerald-400/90"
      : aproveitamento >= 50
      ? "text-amber-400/90"
      : "text-rose-400/90";


  return (
    <div className="flex items-center gap-2.5 text-[11.5px] font-normal shrink-0 select-none flex-nowrap whitespace-nowrap tabular-nums">
      {erros > 0 && (
        <span className="text-rose-400 flex items-center gap-0.5" title="Erros">
          <X size={10} />{erros}
        </span>
      )}
      {naoSei > 0 && (
        <span className="text-amber-300 flex items-center gap-0.5" title="Não sei resolver">
          <HelpCircle size={9.5} />{naoSei}
        </span>
      )}
      {acertos > 0 && (
        <span className="text-emerald-400 flex items-center gap-0.5" title="Acertos">
          <Check size={10} />{acertos}
        </span>
      )}
      {duvidas > 0 && (
        <span className="text-amber-400 flex items-center gap-0.5" title="Em dúvida">
          <Flag size={9.5} />{duvidas}
        </span>
      )}
      <span className="text-slate-300" title="Resolvidas / total">
        {respondidas}/{ids.length}
      </span>
    {aproveitamento !== null && (
      <span className={`font-medium ${aproveitamentoColor}`} title="Aproveitamento">
        {aproveitamento}%
      </span>
    )}
    <span className="hidden md:flex w-16 h-1.5 rounded-full bg-white/[0.08] overflow-hidden shrink-0">
      <span className="h-full bg-emerald-500" style={{ width: `${(acertos / ids.length) * 100}%` }} />
      <span className="h-full bg-amber-400" style={{ width: `${(naoSei / ids.length) * 100}%` }} />
      <span className="h-full bg-rose-500" style={{ width: `${(erros / ids.length) * 100}%` }} />
    </span>
  </div>
  );
}

function MateriaStatsBadge({
  blocks,
  resultadosMap,
  duvidasIds,
}: {
  blocks: NotionBlockRow[];
  resultadosMap?: Map<string, QuestaoStats>;
  duvidasIds: Set<string>;
}) {
  const { builderRefreshSeq } = useContext(BuilderActionsContext);
  const [ids, setIds] = useState<string[] | null>(null);

  useEffect(() => {
    let active = true;
    if (!blocks || blocks.length === 0) {
      setIds([]);
      return;
    }
    setIds(null);

    Promise.all(blocks.map(b => collectQuestaoIds(b.block_id)))
      .then(resArrays => {
        if (!active) return;
        const all = resArrays.flat();
        setIds(Array.from(new Set(all)));
      })
      .catch(() => {
        if (active) setIds([]);
      });

    return () => { active = false; };
  }, [blocks, builderRefreshSeq]);

  let acertos = 0, erros = 0, naoSei = 0, duvidas = 0;
  if (ids && resultadosMap) {
    for (const id of ids) {
      const status = getStatsFromMap(resultadosMap, id)?.ultimo;
      if (status === "acerto") acertos++;
      else if (status === "erro") erros++;
      else if (status === "nao_sei") naoSei++;
      if (duvidasIds.has(canonicalNotionId(id)) || duvidasIds.has(id)) duvidas++;
    }
  }

  if (ids === null) {
    return <Loader2 size={11} className="animate-spin text-slate-600 shrink-0" />;
  }
  if (ids.length === 0) return null;

  const respondidas = acertos + erros + naoSei;
  const aproveitamento = respondidas > 0 ? Math.round((acertos / respondidas) * 100) : null;

  const aproveitamentoColor =
    aproveitamento === null
      ? "text-slate-500"
      : aproveitamento >= 70
      ? "text-emerald-400/90"
      : aproveitamento >= 50
      ? "text-amber-400/90"
      : "text-rose-400/90";


  return (
    <div className="flex items-center gap-2.5 text-[11.5px] font-normal shrink-0 select-none flex-nowrap whitespace-nowrap tabular-nums">
      {erros > 0 && (
        <span className="text-rose-400 flex items-center gap-0.5" title="Erros">
          <X size={10} />{erros}
        </span>
      )}
      {naoSei > 0 && (
        <span className="text-amber-300 flex items-center gap-0.5" title="Não sei resolver">
          <HelpCircle size={9.5} />{naoSei}
        </span>
      )}
      {acertos > 0 && (
        <span className="text-emerald-400 flex items-center gap-0.5" title="Acertos">
          <Check size={10} />{acertos}
        </span>
      )}
      {duvidas > 0 && (
        <span className="text-amber-400 flex items-center gap-0.5" title="Em dúvida">
          <Flag size={9.5} />{duvidas}
        </span>
      )}
      <span className="text-slate-300" title="Resolvidas / total">
        {respondidas}/{ids.length}
      </span>
    {aproveitamento !== null && (
      <span className={`font-medium ${aproveitamentoColor}`} title="Aproveitamento">
        {aproveitamento}%
      </span>
    )}
    <span className="hidden md:flex w-16 h-1.5 rounded-full bg-white/[0.08] overflow-hidden shrink-0">
      <span className="h-full bg-emerald-500" style={{ width: `${(acertos / ids.length) * 100}%` }} />
      <span className="h-full bg-amber-400" style={{ width: `${(naoSei / ids.length) * 100}%` }} />
      <span className="h-full bg-rose-500" style={{ width: `${(erros / ids.length) * 100}%` }} />
    </span>
  </div>
  );
}

function TotalBancoStatsBadge({ blocks }: { blocks: NotionBlockRow[] }) {
  const { builderRefreshSeq } = useContext(BuilderActionsContext);
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!blocks || blocks.length === 0) {
      setTotal(0);
      return;
    }
    Promise.all(blocks.map(b => collectQuestaoIds(b.block_id)))
      .then(resArrays => {
        if (!active) return;
        const all = new Set(resArrays.flat());
        setTotal(all.size);
      })
      .catch(() => { if (active) setTotal(0); });
    return () => { active = false; };
  }, [blocks, builderRefreshSeq]);

  if (total === null) {
    return (
      <span className="text-slate-500 tabular-nums" title="Total de questões cadastradas no banco">
        ... questões
      </span>
    );
  }

  return (
    <span className="text-slate-400 tabular-nums" title="Total de questões cadastradas em todos os cadernos">
      {total} questões
    </span>
  );
}

const NotionTreeCadernoNode = memo(function NotionTreeCadernoNode({
  block,
  user,
  onDelete,
  duvidasIds,
  onToggleDuvida,
  onAnswered,
  resultadosMap,
  apenasComErros,
  statusFiltro = "todas",
  feitasHojeIds = [],
  isAdmin = false,
  onMoveUp,
  onMoveDown,
  onDropBlock,
  onUpdateOrdem,
  isFirst = false,
  isLast = false,
  onPrintCaderno,
  onPrintCaso,
  expandSignal,
  refreshKey,
}: {
  block: NotionBlockRow;
  user: any;
  onDelete: (id: string) => void;
  duvidasIds: Set<string>;
  onToggleDuvida: (questaoId: string, marcar: boolean) => Promise<void>;
  onAnswered: () => void;
  resultadosMap: Map<string, QuestaoStats>;
  apenasComErros?: boolean;
  statusFiltro?: NotionStatusFiltro;
  feitasHojeIds?: string[];
  isAdmin?: boolean;
  onMoveUp?: (id: string) => void;
  onMoveDown?: (id: string) => void;
  onDropBlock?: (draggedId: string, targetId: string) => void;
  onUpdateOrdem?: (id: string, newOrdem: number | null) => void;
  isFirst?: boolean;
  isLast?: boolean;
  onPrintCaderno?: (block: NotionBlockRow) => void;
  onPrintCaso?: (caso: Caso, questoes?: Questao[]) => void;
  expandSignal?: { mode: "expand" | "collapse"; seq: number } | null;
  refreshKey?: number;
}) {
  const builder = useContext(BuilderActionsContext);
  const [openState, setOpenState] = useState<{ open: boolean; seq: number }>({ open: false, seq: 0 });
  const isOpen = expandSignal && expandSignal.seq > openState.seq ? expandSignal.mode === "expand" : openState.open;
  const [showMenu, setShowMenu] = useState(false);
  const [blockStats, setBlockStats] = useState<{ acertos: number; erros: number; naoSei: number; duvidas: number; total: number } | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [editingOrdem, setEditingOrdem] = useState<string | number | null>(block.ordem ?? null);
  const [casoSearch, setCasoSearch] = useState("");
  const [localExpandSignal, setLocalExpandSignal] = useState<{ mode: "expand" | "collapse"; seq: number } | null>(null);
  const [cadernoCasosMeta, setCadernoCasosMeta] = useState<Array<{ id: string; nome: string }>>([]);

  useEffect(() => {
    setEditingOrdem(block.ordem ?? null);
  }, [block.ordem]);

  const handleSaveOrdem = () => {
    if (editingOrdem === null || editingOrdem === "" || isNaN(Number(editingOrdem))) {
      onUpdateOrdem?.(block.id, null);
    } else {
      const val = Number(editingOrdem);
      if (val !== block.ordem) {
        onUpdateOrdem?.(block.id, val);
      }
    }
  };

  const isFilteringErros = statusFiltro === "erros" || apenasComErros;
  if (isFilteringErros && blockStats !== null && blockStats.erros === 0) {
    return null;
  }
  if (statusFiltro === "nao_sei" && blockStats !== null && blockStats.naoSei === 0) {
    return null;
  }
  const showRedHighlight = isFilteringErros && blockStats !== null && blockStats.erros > 0;

  return (
    <div className={`relative flex flex-col select-none ${showMenu ? "z-50" : "z-0"}`}>
      <div
        draggable={isAdmin}
        onDragStart={(e) => {
          if (!isAdmin) return;
          e.stopPropagation();
          e.dataTransfer.setData("text/plain", block.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (isAdmin) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setIsDraggingOver(true);
          }
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={(e) => {
          if (isAdmin) {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingOver(false);
            const draggedId = e.dataTransfer.getData("text/plain");
            if (draggedId && draggedId !== block.id && onDropBlock) {
              onDropBlock(draggedId, block.id);
            }
          }
        }}
        onClick={() => setOpenState({ open: !isOpen, seq: expandSignal?.seq ?? openState.seq })}
        className={`flex items-center justify-between gap-2 px-2 py-2 sm:py-1.5 rounded-lg cursor-pointer transition-colors group ${
          isDraggingOver
            ? "bg-indigo-600/20 border border-indigo-500 text-white"
            : showRedHighlight
            ? "bg-rose-500/[0.04] hover:bg-rose-500/[0.08] text-rose-200"
            : "hover:bg-white/[0.04] text-slate-300 hover:text-white"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isAdmin && (
            <span
              onClick={(e) => e.stopPropagation()}
              className="cursor-grab active:cursor-grabbing p-0.5 text-slate-600 hover:text-indigo-300 transition-colors shrink-0 select-none"
              title="Arrastar para reordenar caderno"
            >
              <GripVertical size={12} />
            </span>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenState({ open: !isOpen, seq: expandSignal?.seq ?? openState.seq });
            }}
            className="w-4 h-4 flex items-center justify-center text-slate-500 hover:text-slate-300 shrink-0"
          >
            <ChevronDown size={13} className={isOpen ? "" : "-rotate-90"} />
          </button>

          <span className="text-amber-400 text-[14px] shrink-0">📁</span>

          <span className="text-[13px] sm:text-[12.5px] font-normal tracking-wide truncate text-slate-200 group-hover:text-white">
            {block.nome}
          </span>

          {block.descricao && !/questões sincronizadas/i.test(block.descricao) && (
            <span className="hidden lg:inline text-[11px] text-slate-400 font-normal truncate max-w-[200px]">
              · {block.descricao}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <BlocoStatsBadge
            block={block}
            resultadosMap={resultadosMap}
            duvidasIds={duvidasIds}
            onStatsLoaded={setBlockStats}
          />

          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowMenu(v => !v)}
              aria-label={`Opções do caderno "${block.nome}"`}
              aria-expanded={showMenu}
              title="Opções do Caderno"
              className={`w-6 h-6 flex items-center justify-center rounded-md transition-colors ${
                showMenu
                  ? "bg-white/[0.10] text-white"
                  : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.07]"
              }`}
            >
              <MoreHorizontal size={14} />
            </button>

            {showMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowMenu(false)}
                />
                <div
                  className="absolute right-0 top-full mt-1.5 w-64 max-w-[calc(100vw-2.5rem)] z-50 bg-[#222222] border border-white/[0.10] rounded-2xl p-2 shadow-2xl flex flex-col gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      onPrintCaderno?.(block);
                    }}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                  >
                    <Printer size={12.5} className="text-indigo-300 shrink-0" />
                    <span>Imprimir caderno</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenu(false);
                        builder.openCreateCaso(block.block_id, block.nome, cadernoCasosMeta);
                      }}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <FolderPlus size={12.5} className="text-indigo-300 shrink-0" />
                      <span>+ Caso</span>
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenu(false);
                        builder.openEditCaderno(block);
                      }}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <Pencil size={12.5} className="text-amber-300 shrink-0" />
                      <span>Editar / Mover caderno</span>
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenu(false);
                        builder.openCreateQuestao(block.block_id, cadernoCasosMeta[0]?.id);
                      }}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <FilePlus2 size={12.5} className="text-emerald-300 shrink-0" />
                      <span>+ Questão</span>
                    </button>
                  )}

                  <div className="flex flex-col gap-1.5 pt-2 mt-1 border-t border-white/[0.06]">
                    <div className="relative">
                      <Search size={11.5} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                      <input
                        type="text"
                        value={casoSearch}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setCasoSearch(nextVal);
                          if (nextVal.trim() !== "" && !isOpen) {
                            setOpenState({ open: true, seq: expandSignal?.seq ?? openState.seq });
                          }
                        }}
                        placeholder="Filtrar casos..."
                        className="w-full bg-[#141414] border border-white/[0.08] rounded-lg pl-7 pr-6 py-1.5 text-[11.5px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400/40 transition-colors"
                      />
                      {casoSearch && (
                        <button
                          type="button"
                          onClick={() => setCasoSearch("")}
                          aria-label="Limpar busca de casos"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                        >
                          <X size={11.5} />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (!isOpen) {
                            setOpenState({ open: true, seq: expandSignal?.seq ?? openState.seq });
                          }
                          setLocalExpandSignal(prev => ({ mode: "expand", seq: (prev?.seq ?? 0) + 1 }));
                          setShowMenu(false);
                        }}
                        className="flex-1 flex items-center justify-center py-1.5 bg-[#191919] hover:bg-white/[0.06] border border-white/[0.06] rounded-xl text-[11px] font-normal text-slate-200 transition-colors"
                      >
                        Expandir
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLocalExpandSignal(prev => ({ mode: "collapse", seq: (prev?.seq ?? 0) + 1 }));
                          setShowMenu(false);
                        }}
                        className="flex-1 flex items-center justify-center py-1.5 bg-[#191919] hover:bg-white/[0.06] border border-white/[0.06] rounded-xl text-[11px] font-normal text-slate-300 transition-colors"
                      >
                        Recolher
                      </button>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex flex-col gap-2 pt-2 mt-1 border-t border-white/[0.06]">
                      <div className="flex flex-col gap-1.5 bg-[#191919] p-2.5 rounded-xl border border-white/[0.06]">
                        <label className="text-[10.5px] font-normal text-slate-400">
                          Ordem no Banco (Supabase)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            value={editingOrdem ?? ""}
                            onChange={(e) => setEditingOrdem(e.target.value === "" ? "" : Number(e.target.value))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                handleSaveOrdem();
                                setShowMenu(false);
                              }
                            }}
                            placeholder="Ex: 1"
                            className="w-full text-center text-[12px] font-mono font-normal text-indigo-200 bg-black/40 border border-indigo-400/25 rounded-lg py-1 focus:outline-none focus:border-indigo-400/50 tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              handleSaveOrdem();
                              setShowMenu(false);
                            }}
                            className="px-2.5 py-1 bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-100 rounded-lg text-[11px] font-normal transition-colors shrink-0"
                          >
                            Salvar
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => { onMoveUp?.(block.id); }}
                          disabled={isFirst}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-[#191919] hover:bg-white/[0.06] border border-white/[0.06] rounded-xl text-[11px] font-normal text-slate-300 disabled:opacity-30 transition-colors"
                        >
                          <ArrowUp size={12} className="text-indigo-400" /> Subir
                        </button>
                        <button
                          type="button"
                          onClick={() => { onMoveDown?.(block.id); }}
                          disabled={isLast}
                          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-[#191919] hover:bg-white/[0.06] border border-white/[0.06] rounded-xl text-[11px] font-normal text-slate-300 disabled:opacity-30 transition-colors"
                        >
                          <ArrowDown size={12} className="text-indigo-400" /> Descer
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setShowMenu(false);
                          onDelete(block.id);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-300 rounded-xl text-[11px] font-normal transition-colors"
                      >
                        <Trash2 size={12} /> Excluir Caderno
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {isOpen && (
        <div className="flex flex-col gap-0.5 my-0.5 pl-1 sm:pl-2">
          <BlockViewer
            block={block}
            user={user}
            duvidasIds={duvidasIds}
            onToggleDuvida={onToggleDuvida}
            onAnswered={onAnswered}
            resultadosMap={resultadosMap}
            apenasComErros={apenasComErros}
            statusFiltro={statusFiltro}
            feitasHojeIds={feitasHojeIds}
            isAdmin={isAdmin}
            refreshKey={refreshKey}
            onPrintCaso={onPrintCaso}
            casoSearch={casoSearch}
            onCasoSearchChange={setCasoSearch}
            casoExpandSignal={localExpandSignal}
            onCasosLoaded={setCadernoCasosMeta}
          />
        </div>
      )}
    </div>
  );
});

const NotionTreeMateriaNode = memo(function NotionTreeMateriaNode({
  materiaName,
  blocks,
  user,
  onDelete,
  duvidasIds,
  onToggleDuvida,
  onAnswered,
  resultadosMap,
  statusFiltro = "todas",
  feitasHojeIds = [],
  isAdmin = false,
  onMoveUp,
  onMoveDown,
  onDropBlock,
  onUpdateOrdem,
  onPrintCaderno,
  onPrintCaso,
  expandSignal,
  refreshKey,
}: {
  materiaName: string;
  blocks: NotionBlockRow[];
  user: any;
  onDelete: (id: string) => void;
  duvidasIds: Set<string>;
  onToggleDuvida: (questaoId: string, marcar: boolean) => Promise<void>;
  onAnswered: () => void;
  resultadosMap: Map<string, QuestaoStats>;
  statusFiltro?: NotionStatusFiltro;
  feitasHojeIds?: string[];
  isAdmin?: boolean;
  onMoveUp?: (id: string) => void;
  onMoveDown?: (id: string) => void;
  onDropBlock?: (draggedId: string, targetId: string) => void;
  onUpdateOrdem?: (id: string, newOrdem: number | null) => void;
  onPrintCaderno?: (block: NotionBlockRow) => void;
  onPrintCaso?: (caso: Caso, questoes?: Questao[]) => void;
  expandSignal?: { mode: "expand" | "collapse"; seq: number } | null;
  refreshKey?: number;
}) {
  const [openState, setOpenState] = useState<{ open: boolean; seq: number }>({ open: false, seq: 0 });
  const isOpen = expandSignal && expandSignal.seq > openState.seq ? expandSignal.mode === "expand" : openState.open;

  return (
    <div className={`relative flex flex-col select-none focus-within:z-40 hover:z-20 ${isOpen ? "z-20" : "z-0"}`}>
      <div
        onClick={() => setOpenState({ open: !isOpen, seq: expandSignal?.seq ?? openState.seq })}
        className="flex items-center justify-between gap-2 px-2 py-2 sm:py-1.5 rounded-lg cursor-pointer transition-colors group hover:bg-white/[0.04] text-slate-300 hover:text-white"
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenState({ open: !isOpen, seq: expandSignal?.seq ?? openState.seq });
            }}
            className="w-4 h-4 flex items-center justify-center text-slate-500 hover:text-slate-300 shrink-0"
          >
            {blocks.length > 0 ? (
              <ChevronDown size={13} className={isOpen ? "" : "-rotate-90"} />
            ) : (
              <span className="w-1.5 h-1.5 rounded-full bg-slate-700 inline-block" />
            )}
          </button>

          <span className="text-amber-400 text-[15px] shrink-0">📁</span>

          <span className="text-[13.5px] sm:text-[13px] font-medium tracking-wide truncate text-slate-100">
            {materiaName}
          </span>

          <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
            ({blocks.length})
          </span>
        </div>

        <MateriaStatsBadge
          blocks={blocks}
          resultadosMap={resultadosMap}
          duvidasIds={duvidasIds}
        />
      </div>

      {isOpen && (
        <div className="flex flex-col gap-1 my-0.5 pt-1 ml-2 pl-3 border-l border-white/[0.08]">
          {blocks.map((block, index) => (
            <TreeBranchItem
              key={block.id}
              isFirst={index === 0}
              isLast={index === blocks.length - 1}
              elbowCenterPx={17}
            >
              <NotionTreeCadernoNode
                block={block}
                user={user}
                onDelete={onDelete}
                duvidasIds={duvidasIds}
                onToggleDuvida={onToggleDuvida}
                onAnswered={onAnswered}
                resultadosMap={resultadosMap}
                statusFiltro={statusFiltro}
                feitasHojeIds={feitasHojeIds}
                isAdmin={isAdmin}
                onMoveUp={onMoveUp}
                onMoveDown={onMoveDown}
                onDropBlock={onDropBlock}
                onUpdateOrdem={onUpdateOrdem}
                isFirst={index === 0}
                isLast={index === blocks.length - 1}
                onPrintCaderno={onPrintCaderno}
                onPrintCaso={onPrintCaso}
                expandSignal={expandSignal}
                refreshKey={refreshKey}
              />
            </TreeBranchItem>
          ))}
        </div>
      )}
    </div>
  );
});


export default function NotionQuestionTab({ user, onRequireAuth }: { user: any; onRequireAuth?: () => void }) {
  const effectiveUserId: string | null = user?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
  const [antiBrilho, toggleAntiBrilho] = useAntiBrilhoMode();
  const [blocks, setBlocks] = useState<NotionBlockRow[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(true);
  const [duvidasIds, setDuvidasIds] = useState<Set<string>>(new Set());
  const [classificationOverrides, setClassificationOverrides] = useState<Map<string, CategoryKey>>(new Map());
  const [resultadosMap, setResultadosMap] = useState<Map<string, QuestaoStats>>(new Map());
  const [feitasHojeIds, setFeitasHojeIds] = useState<string[]>([]);
  const [respostasHojeMap, setRespostasHojeMap] = useState<Map<string, { data: string; horario: string; correto: string }>>(new Map());
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [builderRefreshSeq, setBuilderRefreshSeq] = useState(0);
  
  const [statsRefreshTrigger, setStatsRefreshTrigger] = useState(0);
  const handleAnswered = useCallback(() => setStatsRefreshTrigger(v => v + 1), []);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const onSyncWarning = (ev: Event) => {
      const custom = ev as CustomEvent<string | null>;
      setSyncWarning(custom.detail ?? null);
    };
    window.addEventListener("notion-sync-warning", onSyncWarning);
    return () => window.removeEventListener("notion-sync-warning", onSyncWarning);
  }, []);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [idChangeAlerts, setIdChangeAlerts] = useState<NotionIdChangeAlert[]>([]);
  const [orphanIdAlerts, setOrphanIdAlerts] = useState<NotionIdChangeAlert[]>([]);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = localStorage.getItem("notion_dismissed_id_alerts");
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  });
  const [migratingAlertId, setMigratingAlertId] = useState<string | null>(null);

  // Carrega avisos salvos de alteração de ID no Notion (via sync ou fallback 404)
  useEffect(() => {
    const loadStoredAlerts = () => {
      try {
        const raw = localStorage.getItem("notion_id_change_alerts");
        setIdChangeAlerts(raw ? JSON.parse(raw) : []);
      } catch {
        setIdChangeAlerts([]);
      }
    };
    loadStoredAlerts();
    window.addEventListener("notion-id-alerts-updated", loadStoredAlerts);
    return () => window.removeEventListener("notion-id-alerts-updated", loadStoredAlerts);
  }, []);

  // Verifica automaticamente no Supabase se algum ID do histórico/dúvidas do usuário não existe mais no banco atual (sem disparar chamadas ao Notion)
  useEffect(() => {
    let active = true;
    if (blocks.length === 0) return;
    if (resultadosMap.size === 0 && duvidasIds.size === 0 && classificationOverrides.size === 0) {
      return;
    }

    (async () => {
      try {
        await ensureBancoIdsLoaded();
        if (!active) return;

        const allCleanKnown = new Set<string>();
        let indexedBlocksCount = 0;

        await Promise.all(
          blocks.map(async b => {
            const clean = b.block_id.replace(/-/g, "");
            const bancoIds = bancoIdsByRootCache.get(clean);
            if (bancoIds && bancoIds.length > 0) {
              indexedBlocksCount++;
              for (const qid of bancoIds) allCleanKnown.add(qid.replace(/-/g, "").toLowerCase());
              return;
            }
            const sbCache = await getSupabaseNotionCache(`ids_${clean}`);
            if (sbCache?.data && Array.isArray(sbCache.data)) {
              indexedBlocksCount++;
              for (const qid of sbCache.data) allCleanKnown.add(String(qid).replace(/-/g, "").toLowerCase());
            }
          })
        );

        if (!active) return;
        // Só valida se todos os cadernos estiverem indexados no Supabase (para evitar falso positivo)
        if (indexedBlocksCount < blocks.length || allCleanKnown.size === 0) {
          setOrphanIdAlerts([]);
          return;
        }

        const userIds = new Set<string>([
          ...resultadosMap.keys(),
          ...duvidasIds,
          ...classificationOverrides.keys(),
        ]);

        const orphans: string[] = [];
        for (const uid of userIds) {
          const cleanUid = uid.replace(/-/g, "").toLowerCase();
          if (!/^[a-f0-9]{32}$/.test(cleanUid)) continue;
          if (!allCleanKnown.has(cleanUid)) {
            orphans.push(uid);
          }
        }

        if (orphans.length > 0 && active) {
          setOrphanIdAlerts([
            {
              id: `orphan-summary:${orphans.length}:${orphans[0].slice(0, 8)}`,
              tipo: "historico_orfao",
              antigoId: orphans[0],
              detectedAt: new Date().toISOString(),
              mensagem: `${orphans.length} questão(ões) do seu histórico/dúvidas não correspondem mais a nenhum bloco atual (${orphans.slice(0, 3).map(o => o.slice(0, 8)).join(", ")}${orphans.length > 3 ? "…" : ""}). O ID do bloco no Notion pode ter sido alterado ou removido.`,
            },
          ]);
        } else if (active) {
          setOrphanIdAlerts([]);
        }
      } catch {
        // ignore check errors
      }
    })();

    return () => { active = false; };
  }, [blocks, resultadosMap, duvidasIds, classificationOverrides]);

  const visibleIdAlerts = useMemo(() => {
    const hasHistory = resultadosMap.size > 0 || duvidasIds.size > 0 || classificationOverrides.size > 0;
    const merged = hasHistory ? [...idChangeAlerts, ...orphanIdAlerts] : [...idChangeAlerts];
    const seen = new Set<string>();
    return merged.filter(a => {
      if (dismissedAlertIds.has(a.id) || seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
  }, [idChangeAlerts, orphanIdAlerts, dismissedAlertIds, resultadosMap.size, duvidasIds.size, classificationOverrides.size]);

  const handleDismissAlert = useCallback((alertId: string) => {
    setDismissedAlertIds(prev => {
      const next = new Set(prev);
      next.add(alertId);
      try {
        localStorage.setItem("notion_dismissed_id_alerts", JSON.stringify([...next]));
      } catch {}
      return next;
    });
  }, []);

  const handleDismissAllAlerts = useCallback(() => {
    setDismissedAlertIds(prev => {
      const next = new Set(prev);
      for (const a of visibleIdAlerts) next.add(a.id);
      try {
        localStorage.setItem("notion_dismissed_id_alerts", JSON.stringify([...next]));
        localStorage.removeItem("notion_id_change_alerts");
      } catch {}
      return next;
    });
    setIdChangeAlerts([]);
  }, [visibleIdAlerts]);

  const handleMigrateAlertHistory = useCallback(async (alertItem: NotionIdChangeAlert) => {
    if (!user?.id || !alertItem.novoId) return;
    setMigratingAlertId(alertItem.id);
    try {
      await Promise.all([
        supabase
          .from("notion_respostas")
          .update({ questao_id: alertItem.novoId })
          .eq("user_id", user.id)
          .eq("questao_id", alertItem.antigoId),
        supabase
          .from("notion_duvidas")
          .update({ questao_id: alertItem.novoId })
          .eq("user_id", user.id)
          .eq("questao_id", alertItem.antigoId),
        supabase
          .from("notion_classificacoes")
          .update({ questao_id: alertItem.novoId })
          .eq("user_id", user.id)
          .eq("questao_id", alertItem.antigoId),
      ]);
      handleDismissAlert(alertItem.id);
      setStatsRefreshTrigger(v => v + 1);
    } catch (e) {
      console.error("Erro ao migrar histórico para o novo ID:", e);
    } finally {
      setMigratingAlertId(null);
    }
  }, [user?.id, handleDismissAlert]);

  const [createCasoModal, setCreateCasoModal] = useState<{
    isOpen: boolean;
    rootBlockId: string;
    parentBlockId: string;
    parentNome: string;
    isSubcaso: boolean;
    existingCasos?: { id: string; nome: string }[];
  }>({ isOpen: false, rootBlockId: "", parentBlockId: "", parentNome: "", isSubcaso: false });

  const [questaoModal, setQuestaoModal] = useState<{
    isOpen: boolean;
    defaultRootBlockId?: string;
    defaultCasoId?: string;
    editingQuestao?: QuestaoInitialEdit | null;
  }>({ isOpen: false });

  const [moveModal, setMoveModal] = useState<{
    isOpen: boolean;
    rootBlockId: string;
    fromCasoId: string;
    questao: Questao | null;
  }>({ isOpen: false, rootBlockId: "", fromCasoId: "", questao: null });

  const [editCadernoModal, setEditCadernoModal] = useState<{
    isOpen: boolean;
    caderno: NotionBlockRow | null;
  }>({ isOpen: false, caderno: null });

  const [renameCasoModal, setRenameCasoModal] = useState<{
    isOpen: boolean;
    rootBlockId: string;
    parentBlockId: string;
    casoId: string;
    currentNome: string;
    isSubcaso: boolean;
    parentPathPrefix?: string;
    existingSiblings?: { id: string; nome: string }[];
  }>({ isOpen: false, rootBlockId: "", parentBlockId: "", casoId: "", currentNome: "", isSubcaso: false });

  const [moveCasoModal, setMoveCasoModal] = useState<{
    isOpen: boolean;
    fromRootBlockId: string;
    fromParentBlockId: string;
    casoId: string;
    casoNome: string;
    isSubcaso: boolean;
    existingSiblings?: { id: string; nome: string }[];
  }>({ isOpen: false, fromRootBlockId: "", fromParentBlockId: "", casoId: "", casoNome: "", isSubcaso: false });

  const [showForm, setShowForm] = useState(false);
  const [formId, setFormId] = useState(""); const [formNome, setFormNome] = useState(""); const [formDesc, setFormDesc] = useState(""); const [formMateria, setFormMateria] = useState("");
  const [isLocalNewBlock, setIsLocalNewBlock] = useState(false);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [materiaFiltro, setMateriaFiltro] = useState("Todas");
  const [cadernoFiltro, setCadernoFiltro] = useState("Todos");
  const cadernoAtivo = useMemo(
    () => (cadernoFiltro === "Todos" ? null : blocks.find(b => b.id === cadernoFiltro || b.block_id === cadernoFiltro) ?? null),
    [blocks, cadernoFiltro]
  );
  const [treeExpandSignal, setTreeExpandSignal] = useState<{ mode: "expand" | "collapse"; seq: number } | null>(null);
  const [statusFiltro, setStatusFiltro] = useState<NotionStatusFiltro>("todas");
  const [classificacaoFiltro, setClassificacaoFiltro] = useState<string>("todas");
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [showHeaderActionsMenu, setShowHeaderActionsMenu] = useState(false);
  const [saving, setSaving] = useState(false); const [saveErr, setSaveErr] = useState("");

  const fetchBlocks = useCallback(async () => {
    setLoadingBlocks(true);
    try {
      const remoteMetaMap = new Map<string, { nome?: string; materia?: string | null; descricao?: string | null }>();
      if (isSupabaseConfigured) {
        try {
          const { data: metaRows } = await supabase
            .from("notion_cache_blocos")
            .select("block_id, data_json")
            .like("block_id", "caderno_meta_%");
          for (const row of metaRows ?? []) {
            const clean = String((row as any).block_id || "").replace(/^caderno_meta_/, "").replace(/-/g, "").toLowerCase();
            const payload = typeof (row as any).data_json === "string"
              ? JSON.parse((row as any).data_json)
              : (row as any).data_json;
            if (clean && payload && typeof payload === "object") {
              remoteMetaMap.set(clean, payload);
            }
          }
        } catch {}
      }

      const { data, error } = await supabase
        .from("notion_blocks")
        .select("*")
        .order("ordem", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false });

      if (error) {
        if (isMissingSupabaseTableError(error)) {
          const recovered = applyCadernoOverrides(await recoverNotionBlocksFromCache(), remoteMetaMap);
          writeLocalBlocksFallback(recovered);
          setBlocks(recovered);
          return;
        }
        throw error;
      }

      if (data && data.length > 0) {
        const merged = applyCadernoOverrides(data, remoteMetaMap);
        writeLocalBlocksFallback(merged);
        setBlocks(merged);
      } else {
        const recovered = applyCadernoOverrides(await recoverNotionBlocksFromCache(), remoteMetaMap);
        setBlocks(recovered.length > 0 ? recovered : []);
      }
    } catch (e: any) {
      const recovered = applyCadernoOverrides(await recoverNotionBlocksFromCache().catch(() => []));
      if (recovered.length > 0) {
        setBlocks(recovered);
      } else {
        console.error(e?.message || e);
      }
    } finally {
      setLoadingBlocks(false);
    }
  }, []);

  const handleReorder = useCallback(async (newBlocks: NotionBlockRow[]) => {
    const updatedBlocks = newBlocks.map((b, index) => ({ ...b, ordem: index + 1 }));
    const reorderedIds = new Set(updatedBlocks.map(block => block.id));
    setBlocks(prev => {
      const merged = [...prev.filter(block => !reorderedIds.has(block.id)), ...updatedBlocks];
      writeLocalBlocksFallback(merged);
      return merged;
    });
    try {
      const updates = updatedBlocks.map((b) =>
        supabase.from("notion_blocks").update({ ordem: b.ordem }).eq("id", b.id)
      );
      const results = await Promise.allSettled(updates);
      const anySuccess = results.some(r => r.status === "fulfilled" && !r.value.error);
      if (anySuccess) await fetchBlocks();
    } catch {
      // fallback local já aplicado
    }
  }, [fetchBlocks]);

  const handleSingleOrdemChange = useCallback(async (blockId: string, newOrdem: number | null) => {
    setBlocks(prev => {
      const next = prev.map(b => b.id === blockId ? { ...b, ordem: newOrdem ?? undefined } : b);
      writeLocalBlocksFallback(next);
      return next;
    });
    try {
      const { error } = await supabase
        .from("notion_blocks")
        .update({ ordem: newOrdem })
        .eq("id", blockId);
      if (!error) await fetchBlocks();
    } catch {
      // fallback local já aplicado
    }
  }, [fetchBlocks]);

  const handleMoveBlock = useCallback((blockId: string, direction: "up" | "down") => {
    setBlocks(prev => {
      const target = prev.find(b => b.id === blockId);
      if (!target) return prev;
      const subject = target.materia?.trim() || "Sem Matéria";
      const newBlocks = prev.filter(b => (b.materia?.trim() || "Sem Matéria") === subject)
        .sort((a, b) => (a.ordem ?? Number.MAX_SAFE_INTEGER) - (b.ordem ?? Number.MAX_SAFE_INTEGER));
      const index = newBlocks.findIndex(b => b.id === blockId);
      if (index === -1) return prev;
      const newIndex = direction === "up" ? index - 1 : index + 1;
      if (newIndex < 0 || newIndex >= newBlocks.length) return prev;
      
      const [moved] = newBlocks.splice(index, 1);
      newBlocks.splice(newIndex, 0, moved);
      
      handleReorder(newBlocks);
      return newBlocks;
    });
  }, [handleReorder]);

  const handleDropBlock = useCallback((draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    setBlocks(prev => {
      const dragged = prev.find(b => b.id === draggedId);
      const target = prev.find(b => b.id === targetId);
      if (!dragged || !target || (dragged.materia?.trim() || "Sem Matéria") !== (target.materia?.trim() || "Sem Matéria")) return prev;
      const subject = target.materia?.trim() || "Sem Matéria";
      const newBlocks = prev.filter(b => (b.materia?.trim() || "Sem Matéria") === subject)
        .sort((a, b) => (a.ordem ?? Number.MAX_SAFE_INTEGER) - (b.ordem ?? Number.MAX_SAFE_INTEGER));
      const dragIndex = newBlocks.findIndex(b => b.id === draggedId);
      const targetIndex = newBlocks.findIndex(b => b.id === targetId);
      if (dragIndex === -1 || targetIndex === -1) return prev;

      const [moved] = newBlocks.splice(dragIndex, 1);
      newBlocks.splice(targetIndex, 0, moved);

      handleReorder(newBlocks);
      return newBlocks;
    });
  }, [handleReorder]);

  const fetchDuvidas = useCallback(async () => {
    if (!effectiveUserId) return;
    const loadLocal = () => {
      try {
        const raw = localStorage.getItem(`notion_duvidas_local_${effectiveUserId}`);
        const arr = raw ? JSON.parse(raw) : [];
        const normalized = Array.isArray(arr)
          ? arr.map((id: any) => canonicalNotionId(String(id)) || String(id)).filter(Boolean)
          : [];
        setDuvidasIds(new Set(normalized));
      } catch {}
    };
    if (!isSupabaseConfigured || !user?.id) {
      loadLocal();
      return;
    }
    try {
      const PAGE_SIZE = 1000;
      const allRows: any[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from("notion_duvidas")
          .select("questao_id")
          .eq("user_id", user.id)
          .range(from, from + PAGE_SIZE - 1);

        if (error) {
          if (isMissingSupabaseTableError(error) || isSupabaseFetchError(error)) {
            loadLocal();
            return;
          }
          throw error;
        }
        if (data && data.length > 0) allRows.push(...data);
        if (!data || data.length < PAGE_SIZE) break;
      }
      setDuvidasIds(
        new Set(allRows.map((item: any) => canonicalNotionId(item.questao_id) || item.questao_id).filter(Boolean))
      );
    } catch (e) {
      if (isMissingSupabaseTableError(e) || isSupabaseFetchError(e)) {
        loadLocal();
        return;
      }
      console.error("Erro ao buscar duvidas do Notion:", e);
    }
  }, [effectiveUserId, user?.id]);

  const fetchClassifications = useCallback(async () => {
    if (!effectiveUserId) {
      setClassificationOverrides(new Map());
      return;
    }
    const localMap = getLocalNotionClassifications(effectiveUserId);
    const normalizeMap = (src: Map<string, CategoryKey>) => {
      const out = new Map<string, CategoryKey>();
      for (const [k, v] of src.entries()) {
        out.set(canonicalNotionId(k) || k, v);
      }
      return out;
    };
    if (!isSupabaseConfigured || !user?.id) {
      setClassificationOverrides(normalizeMap(localMap));
      return;
    }
    try {
      const PAGE_SIZE = 1000;
      const allRows: any[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from("notion_classificacoes")
          .select("questao_id, classificacao")
          .eq("user_id", user.id)
          .range(from, from + PAGE_SIZE - 1);
        if (error) {
          if (isMissingSupabaseTableError(error) || isSupabaseFetchError(error)) {
            setClassificationOverrides(normalizeMap(localMap));
            return;
          }
          throw error;
        }
        if (data && data.length > 0) allRows.push(...data);
        if (!data || data.length < PAGE_SIZE) break;
      }
      const next = normalizeMap(localMap);
      for (const row of allRows) {
        const cat = normalizeCategoryKey(row.classificacao);
        const key = canonicalNotionId(row.questao_id) || row.questao_id;
        if (cat && key) next.set(key, cat);
      }
      setClassificationOverrides(next);
    } catch (error) {
      if (isMissingSupabaseTableError(error) || isSupabaseFetchError(error)) {
        setClassificationOverrides(normalizeMap(localMap));
        return;
      }
      console.error("Erro ao buscar classificações pessoais:", error);
    }
  }, [effectiveUserId, user?.id]);

  const fetchResultados = useCallback(async () => {
    if (!effectiveUserId) {
      setResultadosMap(new Map());
      setFeitasHojeIds([]);
      setRespostasHojeMap(new Map());
      return;
    }
    const localRows = getLocalNotionRespostas(effectiveUserId);
    try {
      let rowsData: any[] | null = null;
      if (!isSupabaseConfigured || !user?.id) {
        rowsData = localRows;
      } else {
        const PAGE_SIZE = 1000;
        const schemas = [
          {
            cols: "id, questao_id, correto, status, resposta_usuario, data, horario, classificacao, created_at",
            orderThird: "created_at",
          },
          {
            cols: "id, questao_id, correto, status, resposta_usuario, data, horario, created_at",
            orderThird: "created_at",
          },
          {
            cols: "id, questao_id, correto, status, resposta_usuario, data, horario",
            orderThird: "id",
          },
          {
            cols: "id, questao_id, correto, data, horario",
            orderThird: "id",
          },
        ] as const;

        let activeTier = 0;
        const fetchedAll: any[] = [];
        let fallbackToLocal = false;

        for (let from = 0; ; from += PAGE_SIZE) {
          let pageRes: { data: any[] | null; error: any } | null = null;

          while (activeTier < schemas.length) {
            const schema = schemas[activeTier];
            const res = await supabase
              .from("notion_respostas")
              .select(schema.cols)
              .eq("user_id", user.id)
              .order("data", { ascending: false, nullsFirst: false })
              .order("horario", { ascending: false, nullsFirst: false })
              .order(schema.orderThird, { ascending: false, nullsFirst: false })
              .range(from, from + PAGE_SIZE - 1);

            if (res.error && isMissingSupabaseColumnError(res.error) && activeTier < schemas.length - 1) {
              activeTier += 1;
              continue;
            }
            pageRes = res;
            break;
          }

          if (!pageRes || pageRes.error) {
            const err = pageRes?.error;
            if (isMissingSupabaseTableError(err) || isSupabaseFetchError(err)) {
              setSyncWarning(
                "Não foi possível carregar respostas da nuvem: tabela notion_respostas não encontrada ou sem conexão com o Supabase. Exibindo apenas registros salvos neste navegador."
              );
              rowsData = localRows;
              fallbackToLocal = true;
              break;
            }
            throw err;
          }

          if (pageRes.data && pageRes.data.length > 0) {
            fetchedAll.push(...pageRes.data);
          }
          if (!pageRes.data || pageRes.data.length < PAGE_SIZE) {
            break;
          }
        }

        if (!fallbackToLocal) {
          rowsData = fetchedAll;
          setSyncWarning(null);
        }
      }

      const now = new Date();
      const hojeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      const stats = new Map<string, QuestaoStats>();
      const hojeSet = new Set<string>();
      const hojeMap = new Map<string, { data: string; horario: string; correto: string }>();

      for (const row of rowsData ?? []) {
        const qKey = canonicalNotionId(row.questao_id) || row.questao_id;
        if (!qKey) continue;

        if (row.data === hojeStr) {
          hojeSet.add(qKey);
          if (!hojeMap.has(qKey)) {
            hojeMap.set(qKey, { data: row.data, horario: row.horario, correto: row.correto });
          }
        }

        const outcome = resolveOutcomeFromRow(row);
        const matchedLocal = localRows.find(
          (lr: any) =>
            (canonicalNotionId(lr.questao_id) || lr.questao_id) === qKey &&
            lr.data === row.data &&
            String(lr.horario ?? "").slice(0, 5) === String(row.horario ?? "").slice(0, 5) &&
            lr.classificacao
        );
        const rowClassification =
          normalizeCategoryKey(row.classificacao) ??
          normalizeCategoryKey(matchedLocal?.classificacao);

        const existing = stats.get(qKey);
        if (!existing) {
          stats.set(qKey, {
            total: 1,
            corretas: outcome === "acerto" ? 1 : 0,
            totalErros: outcome === "erro" ? 1 : 0,
            totalNaoSei: outcome === "nao_sei" ? 1 : 0,
            ultimo: outcome,
            ultimaData: row.data,
            ultimaClassificacao: rowClassification,
          });
        } else {
          existing.total += 1;
          if (outcome === "acerto") existing.corretas += 1;
          else if (outcome === "nao_sei") existing.totalNaoSei += 1;
          else existing.totalErros += 1;
        }
      }

      setResultadosMap(stats);
      setFeitasHojeIds(Array.from(hojeSet));
      setRespostasHojeMap(hojeMap);
    } catch (e: any) {
      if (isMissingSupabaseTableError(e) || isSupabaseFetchError(e)) {
        setSyncWarning(
          "Não foi possível conectar ao Supabase para carregar respostas do Notion. Exibindo registros locais deste navegador."
        );
        return;
      }
      setSyncWarning(`Erro ao carregar respostas do Supabase: ${e?.message || "falha desconhecida"}`);
      console.error("Erro ao buscar resultados do Notion:", e);
    }
  }, [effectiveUserId, user?.id]);

  const fetchIsAdmin = useCallback(async () => {
    if (!user?.email) { setIsAdmin(false); return; }
    const emailLower = user.email.toLowerCase();
    try {
      const { data, error } = await supabase
        .from("notion_blocks_admins")
        .select("email")
        .ilike("email", user.email)
        .maybeSingle();
      if (error) {
        if (isMissingSupabaseTableError(error)) {
          setIsAdmin(NOTION_OWNER_EMAILS.has(emailLower));
          return;
        }
        throw error;
      }
      setIsAdmin(Boolean(data) || NOTION_OWNER_EMAILS.has(emailLower));
    } catch {
      setIsAdmin(NOTION_OWNER_EMAILS.has(emailLower));
    }
  }, [user?.email]);

  const handleForceSyncNotion = useCallback(async () => {
    setLoadingBlocks(true);
    clearNotionClientCache();
    setRefreshKey(v => v + 1);
    try {
      await Promise.all([
        fetchBlocks(),
        fetchResultados(),
        fetchDuvidas(),
        fetchClassifications(),
      ]);
    } finally {
      setLoadingBlocks(false);
    }
  }, [fetchBlocks, fetchResultados, fetchDuvidas, fetchClassifications]);

  useEffect(() => {
    fetchBlocks();
  }, [fetchBlocks]);

  useEffect(() => {
    fetchIsAdmin();
  }, [fetchIsAdmin]);

  useEffect(() => {
    if (effectiveUserId) {
      fetchDuvidas();
      fetchResultados();
      fetchClassifications();
    } else {
      setDuvidasIds(new Set());
      setClassificationOverrides(new Map());
      setResultadosMap(new Map());
      setFeitasHojeIds([]);
      setRespostasHojeMap(new Map());
    }
  }, [effectiveUserId, fetchDuvidas, fetchResultados, fetchClassifications, statsRefreshTrigger]);

  const handleUpdateClassification = useCallback(async (questionId: string, classification: CategoryKey | null) => {
    if (!effectiveUserId) return;
    const canonId = canonicalNotionId(questionId) || questionId;
    const previous = classificationOverrides;
    setClassificationOverrides(current => {
      const next = new Map(current);
      if (classification) next.set(canonId, classification);
      else {
        next.delete(canonId);
        next.delete(questionId);
      }
      return next;
    });
    setLocalNotionClassification(effectiveUserId, canonId, classification);

    if (!isSupabaseConfigured || !user?.id) return;

    try {
      if (classification) {
        const { error } = await supabase.from("notion_classificacoes").upsert({
          questao_id: canonId,
          user_id: user.id,
          classificacao: classification,
        }, { onConflict: "user_id,questao_id" });
        if (error && !isMissingSupabaseTableError(error) && !isSupabaseFetchError(error)) throw error;
      } else {
        const { error } = await supabase.from("notion_classificacoes")
          .delete().in("questao_id", getNotionIdVariants(questionId)).eq("user_id", user.id);
        if (error && !isMissingSupabaseTableError(error) && !isSupabaseFetchError(error)) throw error;
      }
    } catch (error) {
      console.error("Erro ao salvar classificação da questão:", error);
      setClassificationOverrides(previous);
    }
  }, [effectiveUserId, user?.id, classificationOverrides]);

  const handleToggleDuvida = async (questaoId: string, marcar: boolean) => {
    if (!effectiveUserId) return;
    const canonId = canonicalNotionId(questaoId) || questaoId;
    setDuvidasIds(prev => {
      const next = new Set(prev);
      if (marcar) next.add(canonId);
      else {
        next.delete(canonId);
        next.delete(questaoId);
      }
      try {
        localStorage.setItem(`notion_duvidas_local_${effectiveUserId}`, JSON.stringify([...next]));
      } catch {}
      return next;
    });
    if (!isSupabaseConfigured || !user?.id) return;
    try {
      if (marcar) {
        const { error } = await supabase.from("notion_duvidas").insert({
          questao_id: canonId,
          user_id: user.id
        });
        if (error && !isMissingSupabaseTableError(error) && !isSupabaseFetchError(error)) throw error;
      } else {
        const { error } = await supabase
          .from("notion_duvidas")
          .delete()
          .in("questao_id", getNotionIdVariants(questaoId))
          .eq("user_id", user.id);
        if (error && !isMissingSupabaseTableError(error) && !isSupabaseFetchError(error)) throw error;
      }
    } catch (e) {
      console.error("Erro ao alterar estado de dúvida:", e);
    }
  };

  const handleSave = async () => {
    if (!isAdmin) { setSaveErr("Seu e-mail não tem permissão para cadastrar blocos."); return; }
    if (!formId.trim() || !formNome.trim()) { setSaveErr("Preencha o ID e o nome."); return; }
    setSaving(true); setSaveErr("");
    try {
      const notionId = extractNotionBlockId(formId);
      const cleanNew = notionId.replace(/-/g, "").toLowerCase();
      const newRow: NotionBlockRow = {
        id: cleanNew || `local_${Date.now()}`,
        block_id: notionId,
        nome: formNome.trim(),
        descricao: formDesc.trim() || undefined,
        materia: formMateria.trim() || undefined,
        ordem: blocks.length + 1,
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from("notion_blocks").insert({
        block_id: notionId,
        nome: formNome.trim(),
        descricao: formDesc.trim() || null,
        materia: formMateria.trim() || null,
      });
      if (error) {
        if (isMissingSupabaseTableError(error)) {
          const next = [...blocks, newRow];
          writeLocalBlocksFallback(next);
          setBlocks(next);
          if (isLocalNewBlock) {
            await writeSupabaseCacheBlocks(notionId, []).catch(() => {});
          }
          clearNotionClientCache();
          setFormId(""); setFormNome(""); setFormDesc(""); setFormMateria(""); setIsLocalNewBlock(false); setShowForm(false);
          return;
        }
        throw error;
      }
      if (isLocalNewBlock) {
        await writeSupabaseCacheBlocks(notionId, []).catch(() => {});
      }
      clearNotionClientCache();
      setFormId(""); setFormNome(""); setFormDesc(""); setFormMateria(""); setIsLocalNewBlock(false); setShowForm(false);
      await fetchBlocks();
    } catch (e: any) { setSaveErr(e.message); }
    finally { setSaving(false); }
  };

  const triggerBuilderRefresh = useCallback(() => {
    clearNotionClientCache(false);
    setBuilderRefreshSeq(v => v + 1);
    setStatsRefreshTrigger(v => v + 1);
  }, []);

  const handleSaveCadernoEdit = useCallback(async (data: {
    id: string;
    block_id: string;
    nome: string;
    materia?: string;
    descricao?: string;
  }) => {
    if (!isAdmin) return;
    const cleanTarget = extractNotionBlockId(data.block_id || data.id).replace(/-/g, "").toLowerCase();
    const canonicalTarget = canonicalNotionId(cleanTarget || data.block_id);
    const trimmedNome = data.nome.trim();
    const trimmedMateria = data.materia?.trim() || undefined;
    const trimmedDescricao = data.descricao?.trim() || undefined;

    writeCadernoOverride(cleanTarget, {
      nome: trimmedNome,
      materia: trimmedMateria,
      descricao: trimmedDescricao,
    });

    setBlocks(prev => {
      const next = prev.map(b =>
        b.id === data.id ||
        extractNotionBlockId(b.block_id || b.id).replace(/-/g, "").toLowerCase() === cleanTarget
          ? {
              ...b,
              nome: trimmedNome,
              materia: trimmedMateria,
              descricao: trimmedDescricao,
            }
          : b
      );
      writeLocalBlocksFallback(next);
      return next;
    });

    if (!isSupabaseConfigured) {
      clearNotionClientCache(false);
      return;
    }

    const dbPayload = {
      nome: trimmedNome,
      materia: trimmedMateria ?? null,
      descricao: trimmedDescricao ?? null,
    };

    let savedInNotionBlocks = false;
    let savedInMetaCache = false;

    try {
      const { data: allRows, error: listErr } = await supabase
        .from("notion_blocks")
        .select("id, block_id");

      if (!listErr && Array.isArray(allRows)) {
        const matched = allRows.find(
          (r: any) =>
            String(r.id) === String(data.id) ||
            extractNotionBlockId(String(r.block_id || "")).replace(/-/g, "").toLowerCase() === cleanTarget
        );

        if (matched) {
          const { data: updatedRows, error: updErr } = await supabase
            .from("notion_blocks")
            .update(dbPayload)
            .eq("id", matched.id)
            .select("id");
          if (!updErr && Array.isArray(updatedRows) && updatedRows.length > 0) {
            savedInNotionBlocks = true;
          }
        } else {
          const { data: insertedRows, error: insErr } = await supabase
            .from("notion_blocks")
            .insert({
              block_id: canonicalTarget || data.block_id,
              ...dbPayload,
            })
            .select("id");
          if (!insErr && Array.isArray(insertedRows) && insertedRows.length > 0) {
            savedInNotionBlocks = true;
          }
        }
      }
    } catch {}

    if (!savedInNotionBlocks) {
      try {
        const res = await fetch("/api/notion/builder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update_caderno",
            id: data.id,
            block_id: data.block_id,
            ...dbPayload,
          }),
        });
        const apiRes = await res.json().catch(() => ({}));
        if (apiRes?.saved) {
          if (apiRes.mode === "notion_blocks") savedInNotionBlocks = true;
          if (apiRes.mode === "cache_meta") savedInMetaCache = true;
        }
      } catch {}
    }

    if (savedInNotionBlocks) {
      clearCadernoOverride(cleanTarget);
      await supabase
        .from("notion_cache_blocos")
        .delete()
        .eq("block_id", `caderno_meta_${cleanTarget}`)
        .then(() => {}, () => {});
    } else if (!savedInMetaCache && cleanTarget) {
      try {
        const { error: metaErr } = await supabase.from("notion_cache_blocos").upsert(
          {
            block_id: `caderno_meta_${cleanTarget}`,
            data_json: dbPayload,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "block_id" }
        );
        if (!metaErr) savedInMetaCache = true;
      } catch {}
    }

    clearNotionClientCache(false);
    if (savedInNotionBlocks || savedInMetaCache) {
      await fetchBlocks();
    }
  }, [isAdmin, fetchBlocks]);

  const builderContextValue = useMemo<BuilderActionsContextValue>(() => ({
    builderRefreshSeq,
    openCreateCaso: (rootBlockId, rootNome, existingCasos) => {
      if (!isAdmin) return;
      setCreateCasoModal({
        isOpen: true,
        rootBlockId,
        parentBlockId: rootBlockId,
        parentNome: rootNome,
        isSubcaso: false,
        existingCasos,
      });
    },
    openCreateSubcaso: (rootBlockId, parentCasoId, parentCasoNome) => {
      if (!isAdmin) return;
      setCreateCasoModal({
        isOpen: true,
        rootBlockId,
        parentBlockId: parentCasoId,
        parentNome: parentCasoNome,
        isSubcaso: true,
      });
    },
    openEditCaderno: (block) => {
      if (!isAdmin) return;
      setEditCadernoModal({ isOpen: true, caderno: block });
    },
    openRenameCaso: (params) => {
      if (!isAdmin) return;
      setRenameCasoModal({ isOpen: true, ...params });
    },
    openMoveCaso: (params) => {
      if (!isAdmin) return;
      setMoveCasoModal({ isOpen: true, ...params });
    },
    openCreateQuestao: (rootBlockId, defaultCasoId) => {
      if (!isAdmin) return;
      setQuestaoModal({
        isOpen: true,
        defaultRootBlockId: rootBlockId || cadernoAtivo?.block_id || blocks[0]?.block_id,
        defaultCasoId,
        editingQuestao: null,
      });
    },
    openEditQuestao: (rootBlockId, casoId, casoNome, questao) => {
      if (!isAdmin) return;
      void (async () => {
        let enriched = questao;
        if (questao.imageUrls.length === 0 && !questao.enunciadoTexto && !questao.resposta) {
          try {
            const full = await fetchQuestaoFullData(questao.id);
            enriched = {
              ...questao,
              enunciadoTexto: full.textEnunciado ?? questao.enunciadoTexto,
              imageUrls: full.imgs.length > 0 ? full.imgs : questao.imageUrls,
              resposta: full.textResp ?? questao.resposta,
              respostaImageUrls: full.rImgs.length > 0 ? full.rImgs : questao.respostaImageUrls,
            };
          } catch {}
        }
        setQuestaoModal({
          isOpen: true,
          defaultRootBlockId: rootBlockId,
          defaultCasoId: casoId,
          editingQuestao: {
            id: enriched.id,
            rootBlockId,
            casoId,
            casoNome,
            numero: enriched.numero,
            topic: enriched.topic,
            categoryKey: enriched.categoryKey as BuilderCategoryKey,
            enunciadoTexto: enriched.enunciadoTexto,
            imageUrls: enriched.imageUrls,
            resposta: enriched.resposta,
            respostaImageUrls: enriched.respostaImageUrls,
          },
        });
      })();
    },
    openMoveQuestao: (rootBlockId, casoId, questao) => {
      if (!isAdmin) return;
      setMoveModal({
        isOpen: true,
        rootBlockId,
        fromCasoId: casoId,
        questao,
      });
    },
    deleteQuestao: async (rootBlockId, casoId, questao) => {
      if (!isAdmin) return;
      if (!confirm(`Excluir a questão ${questao.numero || ""} "${questao.topic || ""}"?`)) return;
      try {
        await deleteQuestaoFromCaso({
          rootBlockId,
          parentCasoId: casoId,
          questaoId: questao.id,
        });
        triggerBuilderRefresh();
      } catch (e: any) {
        setSaveErr(e?.message || "Erro ao excluir questão.");
      }
    },
    deleteCaso: async (rootBlockId, parentBlockId, casoId, casoNome) => {
      if (!isAdmin) return;
      if (!confirm(`Remover "${casoNome}"? As questões cadastradas dentro dele também serão removidas.`)) return;
      try {
        await deleteCasoOrSubcaso({
          rootBlockId,
          parentBlockId,
          casoId,
          deleteQuestionsInside: true,
        });
        triggerBuilderRefresh();
      } catch (e: any) {
        setSaveErr(e?.message || "Erro ao remover caso.");
      }
    },
  }), [builderRefreshSeq, blocks, isAdmin, cadernoAtivo?.block_id, triggerBuilderRefresh]);

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    if (!confirm("Remover?")) return;
    setBlocks(prev => {
      const next = prev.filter(b => b.id !== id);
      writeLocalBlocksFallback(next);
      return next;
    });
    const { error } = await supabase.from("notion_blocks").delete().eq("id", id);
    if (!error) await fetchBlocks();
  };

  const materiasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const b of blocks) {
      if (b.materia?.trim()) set.add(b.materia.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [blocks]);

  const blocksFiltrados = useMemo(() => {
    let result = blocks;
    const term = searchQuery.trim().toLowerCase();
    if (term) {
      result = result.filter(b =>
        `${b.nome || ""} ${b.materia || ""} ${b.descricao || ""}`.toLowerCase().includes(term)
      );
    }
    if (materiaFiltro !== "Todas") {
      if (materiaFiltro === "Sem matéria") {
        result = result.filter(b => !b.materia?.trim());
      } else {
        result = result.filter(b => b.materia?.trim() === materiaFiltro);
      }
    }
    if (cadernoFiltro !== "Todos") {
      result = result.filter(b => b.id === cadernoFiltro || b.block_id === cadernoFiltro);
    }
    return result;
  }, [blocks, searchQuery, materiaFiltro, cadernoFiltro]);

  const activeFilterCount =
    (materiaFiltro !== "Todas" ? 1 : 0) +
    (cadernoFiltro !== "Todos" ? 1 : 0) +
    (statusFiltro !== "todas" ? 1 : 0) +
    (classificacaoFiltro !== "todas" ? 1 : 0);

  const hasActiveFilters =
    searchQuery.trim() !== "" || activeFilterCount > 0;

  const blocksPorMateria = useMemo(() => {
    const map = new Map<string, NotionBlockRow[]>();
    for (const b of blocksFiltrados) {
      const mat = b.materia?.trim() || "Sem Matéria";
      if (!map.has(mat)) map.set(mat, []);
      map.get(mat)!.push(b);
    }
    for (const materiaBlocks of map.values()) {
      materiaBlocks.sort((a, b) => (a.ordem ?? Number.MAX_SAFE_INTEGER) - (b.ordem ?? Number.MAX_SAFE_INTEGER));
    }
    return map;
  }, [blocksFiltrados]);

  const { acertadas, erradas, naoSei } = useMemo(() => {
    const a: string[] = [], e: string[] = [], n: string[] = [];
    for (const [id, stats] of resultadosMap.entries()) {
      if (stats.ultimo === "acerto") a.push(id);
      else if (stats.ultimo === "nao_sei") n.push(id);
      else e.push(id);
    }
    return { acertadas: a, erradas: e, naoSei: n };
  }, [resultadosMap]);

  const duvidasArr = useMemo(() => [...duvidasIds], [duvidasIds]);
  const totalRespondidas = acertadas.length + erradas.length + naoSei.length;
  const taxaAcerto = totalRespondidas > 0 ? Math.round((acertadas.length / totalRespondidas) * 100) : 0;

  const [printModalState, setPrintModalState] = useState<{
    isOpen: boolean;
    title: string;
    subTitle?: string;
    questions: PrintableNotionQuestion[];
    isLoading: boolean;
    loadingProgress?: string;
  }>({
    isOpen: false,
    title: "",
    questions: [],
    isLoading: false,
  });

  const handlePrintCaderno = useCallback(async (block: NotionBlockRow) => {
    setPrintModalState({
      isOpen: true,
      title: block.nome,
      subTitle: block.materia ? `Caderno: ${block.nome} • Matéria: ${block.materia}` : `Caderno: ${block.nome}`,
      questions: [],
      isLoading: true,
      loadingProgress: "Buscando questões do caderno no banco...",
    });

    try {
      const cleanId = block.block_id.replace(/-/g, "");

      // 1. Tentar buscar direto do Supabase notion_questoes_banco
      const { data: dbQuestoes, error } = await supabase
        .from("notion_questoes_banco")
        .select("*")
        .or(`bloco_raiz_id.eq.${block.block_id},bloco_raiz_id.eq.${cleanId}`)
        .order("caso_nome", { ascending: true })
        .order("numero", { ascending: true });

      if (!error && dbQuestoes && dbQuestoes.length > 0) {
        let sortedQuestoes = [...dbQuestoes];
        try {
          const savedCasoOrder = localStorage.getItem(`notion_casos_order_${block.block_id}`);
          if (savedCasoOrder) {
            const orderIds: string[] = JSON.parse(savedCasoOrder);
            const map = new Map<string, number>();
            orderIds.forEach((id, i) => {
              map.set(id, i);
              map.set(id.replace(/-/g, ""), i);
            });
            sortedQuestoes.sort((a, b) => {
              const casoA = a.caso_id ? (map.get(a.caso_id) ?? 999) : 999;
              const casoB = b.caso_id ? (map.get(b.caso_id) ?? 999) : 999;
              if (casoA !== casoB) return casoA - casoB;
              return parseInt(a.numero || "0", 10) - parseInt(b.numero || "0", 10);
            });
          } else {
            sortedQuestoes.sort((a, b) => {
              const cComp = (a.caso_nome || "").localeCompare(b.caso_nome || "", "pt-BR");
              if (cComp !== 0) return cComp;
              return parseInt(a.numero || "0", 10) - parseInt(b.numero || "0", 10);
            });
          }
        } catch (e) {}

        const mapped: PrintableNotionQuestion[] = sortedQuestoes.map((b: any, idx: number) => ({
          id: b.id,
          numero: b.numero || String(idx + 1),
          topic: b.topico || "",
          caseLabel: b.caso_nome || block.nome,
          categoryKey: b.categoria,
          enunciadoTexto: b.enunciado_texto || undefined,
          imageUrls: Array.isArray(b.imagens_urls) ? b.imagens_urls : [],
          respostaText: b.gabarito_texto || undefined,
          respostaImageUrls: Array.isArray(b.gabarito_imagens_urls) ? b.gabarito_imagens_urls : [],
        }));

        setPrintModalState(prev => ({
          ...prev,
          questions: mapped,
          isLoading: false,
        }));
        return;
      }

      // 2. Se não estiver no banco, buscar via Notion API / cache local
      setPrintModalState(prev => ({ ...prev, loadingProgress: "Mapeando estrutura do Notion..." }));
      const details = await collectQuestaoDetails(block.block_id);

      const items = details.itens;
      const mapped: PrintableNotionQuestion[] = [];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        setPrintModalState(prev => ({
          ...prev,
          loadingProgress: `Carregando questão ${i + 1} de ${items.length}...`,
        }));
        const full = await fetchQuestaoFullData(item.id);
        mapped.push({
          id: item.id,
          numero: item.numero || String(i + 1),
          topic: item.topic || "",
          caseLabel: item.caseLabel || block.nome,
          categoryKey: item.categoryKey,
          enunciadoTexto: full.textEnunciado,
          imageUrls: full.imgs,
          respostaText: full.textResp,
          respostaImageUrls: full.rImgs,
        });
      }

      setPrintModalState(prev => ({
        ...prev,
        questions: mapped,
        isLoading: false,
      }));
    } catch (err: any) {
      console.error("Erro ao preparar impressão do caderno:", err);
      alert("Erro ao carregar questões para impressão: " + (err.message || "Erro desconhecido"));
      setPrintModalState(prev => ({ ...prev, isLoading: false }));
    }
  }, []);

  const handlePrintCaso = useCallback(async (caso: Caso, initialQuestoes?: Questao[]) => {
    setPrintModalState({
      isOpen: true,
      title: caso.nome,
      subTitle: `Caso: ${caso.nome}`,
      questions: [],
      isLoading: true,
      loadingProgress: "Buscando questões do caso...",
    });

    try {
      const cleanCasoId = caso.id.replace(/-/g, "");

      // 1. Tentar buscar direto do Supabase notion_questoes_banco
      const { data: dbQuestoes, error } = await supabase
        .from("notion_questoes_banco")
        .select("*")
        .in("caso_id", [caso.id, cleanCasoId])
        .order("numero", { ascending: true });

      if (!error && dbQuestoes && dbQuestoes.length > 0) {
        const mapped: PrintableNotionQuestion[] = dbQuestoes.map((b: any, idx: number) => ({
          id: b.id,
          numero: b.numero || String(idx + 1),
          topic: b.topico || "",
          caseLabel: b.caso_nome || caso.nome,
          categoryKey: b.categoria,
          enunciadoTexto: b.enunciado_texto || undefined,
          imageUrls: Array.isArray(b.imagens_urls) ? b.imagens_urls : [],
          respostaText: b.gabarito_texto || undefined,
          respostaImageUrls: Array.isArray(b.gabarito_imagens_urls) ? b.gabarito_imagens_urls : [],
        })).sort((a, b) => {
          const difficultyDiff = (CATEGORY_ORDER[a.categoryKey as CategoryKey] ?? 99) - (CATEGORY_ORDER[b.categoryKey as CategoryKey] ?? 99);
          return difficultyDiff || Number.parseInt(a.numero || "0", 10) - Number.parseInt(b.numero || "0", 10);
        });

        setPrintModalState(prev => ({
          ...prev,
          questions: mapped,
          isLoading: false,
        }));
        return;
      }

      // 2. Se temos initialQuestoes carregadas no CasoCard
      if (initialQuestoes && initialQuestoes.length > 0) {
        const mapped: PrintableNotionQuestion[] = [];
        for (let i = 0; i < initialQuestoes.length; i++) {
          const q = initialQuestoes[i];
          setPrintModalState(prev => ({
            ...prev,
            loadingProgress: `Carregando questão ${i + 1} de ${initialQuestoes.length}...`,
          }));

          let imgs = q.imageUrls;
          let rImgs = q.respostaImageUrls;
          let textResp = q.resposta;
          let textEnunc = q.enunciadoTexto;

          if (!imgs || imgs.length === 0) {
            const full = await fetchQuestaoFullData(q.id);
            imgs = full.imgs;
            rImgs = full.rImgs;
            textResp = full.textResp;
            textEnunc = full.textEnunciado ?? textEnunc;
          }

          mapped.push({
            id: q.id,
            numero: q.numero || String(i + 1),
            topic: q.topic || "",
            caseLabel: q.caseLabel || caso.nome,
            categoryKey: q.categoryKey,
            enunciadoTexto: textEnunc,
            imageUrls: imgs || [],
            respostaText: textResp,
            respostaImageUrls: rImgs || [],
          });
        }

        setPrintModalState(prev => ({
          ...prev,
          questions: mapped,
          isLoading: false,
        }));
        return;
      }

      // 3. Fallback: buscar via Notion API / árvore recursiva
      setPrintModalState(prev => ({ ...prev, loadingProgress: "Carregando questões do Notion..." }));
      const children = await fetchChildren(caso.id);
      const mapped: PrintableNotionQuestion[] = [];

      async function walk(chList: any[], label: string) {
        for (const child of chList) {
          if (child.type !== "toggle") continue;
          const rawTitle = richText(child.toggle?.rich_text ?? []);
          const { emojis: textEmojis, numero, topic } = parseQuestaoTitle(rawTitle);
          const iconEmoji = child.icon?.type === "emoji" && child.icon.emoji ? [child.icon.emoji] : [];
          const emojis = [...iconEmoji, ...textEmojis];
          const categoryKey = detectCategory(emojis);

          if (categoryKey) {
            const full = await fetchQuestaoFullData(child.id);
            mapped.push({
              id: child.id,
              numero: numero || String(mapped.length + 1),
              topic,
              caseLabel: label,
              categoryKey,
              enunciadoTexto: full.textEnunciado,
              imageUrls: full.imgs,
              respostaText: full.textResp,
              respostaImageUrls: full.rImgs,
            });
          } else if (child.has_children) {
            const subChildren = await fetchChildren(child.id);
            await walk(subChildren, rawTitle || label);
          }
        }
      }

      await walk(children, caso.nome);

      setPrintModalState(prev => ({
        ...prev,
        questions: mapped,
        isLoading: false,
      }));
    } catch (err: any) {
      console.error("Erro ao preparar impressão do caso:", err);
      alert("Erro ao carregar questões para impressão: " + (err.message || "Erro desconhecido"));
      setPrintModalState(prev => ({ ...prev, isLoading: false }));
    }
  }, []);

  return (
    <BuilderActionsContext.Provider value={builderContextValue}>
    <ClassificationContext.Provider value={{ overrides: classificationOverrides, updateClassification: handleUpdateClassification, canEdit: Boolean(effectiveUserId), classificacaoFiltro, setClassificacaoFiltro }}>
    <div className="flex flex-col gap-3.5 relative overflow-x-clip">

      {/* Header Principal do Workspace */}
      <header className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06] relative ${showHeaderActionsMenu ? "z-50" : "z-30"}`}>
        <div className="flex items-baseline gap-3 flex-wrap min-w-0">
          <h2 className="text-[15px] sm:text-base font-medium text-slate-100 tracking-tight leading-none whitespace-nowrap">
            Notion Question
          </h2>
          {effectiveUserId && (
            <div className="flex items-center gap-2 text-[11.5px] text-slate-500 tabular-nums flex-wrap">
              <TotalBancoStatsBadge blocks={blocks} />
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400/85">{acertadas.length} acertos</span>
              <span aria-hidden="true">·</span>
              <span className="text-rose-400/85">{erradas.length} erros</span>
              {naoSei.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300/85">{naoSei.length} não sei</span>
                </>
              )}
              {totalRespondidas > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      taxaAcerto >= 70
                        ? "text-emerald-400"
                        : taxaAcerto >= 50
                        ? "text-amber-400"
                        : "text-rose-400"
                    }
                  >
                    {taxaAcerto}%
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="relative flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setShowHeaderActionsMenu(v => !v)}
            aria-expanded={showHeaderActionsMenu}
            aria-haspopup="menu"
            className={`flex items-center gap-1.5 px-3 h-8 rounded-lg text-[12px] font-medium transition-colors whitespace-nowrap ${
              showHeaderActionsMenu
                ? "bg-white/[0.10] text-white"
                : "bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-slate-200"
            }`}
          >
            <MoreHorizontal size={14} />
            <span>Opções</span>
            <ChevronDown size={12} className={`transition-transform duration-150 ${showHeaderActionsMenu ? "rotate-180" : ""}`} />
          </button>

          {showHeaderActionsMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowHeaderActionsMenu(false)}
              />
              <div className="absolute right-0 top-full mt-1.5 w-56 z-50 bg-[#222222] border border-white/[0.10] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5">
                {isAdmin && blocks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderActionsMenu(false);
                      builderContextValue.openCreateQuestao(cadernoAtivo?.block_id ?? blocks[0]?.block_id);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12px] text-emerald-300 hover:bg-emerald-500/10 text-left transition-colors"
                  >
                    <FilePlus2 size={13.5} className="shrink-0" />
                    <span>Nova Questão</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    toggleAntiBrilho();
                    setShowHeaderActionsMenu(false);
                  }}
                  className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                >
                  {antiBrilho === 'noturno' ? (
                    <Moon size={13.5} className="text-purple-300 shrink-0" />
                  ) : (
                    <Sun size={13.5} className="text-amber-300 shrink-0" />
                  )}
                  <span>{antiBrilho === 'noturno' ? "Img Dark (Ativo)" : "Img Normal"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderActionsMenu(false);
                    handleForceSyncNotion();
                  }}
                  className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                >
                  <RefreshCw size={13.5} className={`text-indigo-300 shrink-0 ${loadingBlocks ? "animate-spin" : ""}`} />
                  <span>Sincronizar Notion</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderActionsMenu(false);
                      setShowSyncModal(true);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                  >
                    <Database size={13.5} className="text-slate-300 shrink-0" />
                    <span>Espelhar no Banco</span>
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderActionsMenu(false);
                      setShowForm(v => !v);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors border-t border-white/[0.06] mt-0.5 pt-2"
                  >
                    <Plus size={13.5} className="text-indigo-300 shrink-0" />
                    <span>{showForm ? "Fechar cadastro de bloco" : "Novo Bloco"}</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      {!isSupabaseConfigured && (
        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap rounded-xl border border-amber-400/25 bg-amber-950/20 px-3.5 py-2.5 text-[12px] text-amber-200">
          <div className="flex items-center gap-2 min-w-0">
            <CloudOff size={14} className="text-amber-400 shrink-0" />
            <span>
              Modo local ativo: o Supabase não está configurado neste ambiente, portanto respostas salvas no PC ficam apenas neste navegador e não sincronizam com o celular.
            </span>
          </div>
        </div>
      )}

      {isSupabaseConfigured && !user && (
        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap rounded-xl border border-indigo-400/25 bg-indigo-950/25 px-3.5 py-2.5 text-[12px] text-indigo-100">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="text-indigo-300 shrink-0" />
            <span>
              Entre com a sua conta para salvar e sincronizar suas respostas do Notion Question entre PC e celular.
            </span>
          </div>
          {onRequireAuth && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/35 text-indigo-100 text-[11.5px] font-medium transition-colors shrink-0"
            >
              <LogIn size={12} />
              <span>Entrar na conta</span>
            </button>
          )}
        </div>
      )}

      {isSupabaseConfigured && user && syncWarning && (
        <div className="relative z-10 flex items-center justify-between gap-3 flex-wrap rounded-xl border border-rose-400/25 bg-rose-950/25 px-3.5 py-2.5 text-[12px] text-rose-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
            <span>{syncWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleForceSyncNotion()}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-100 text-[11.5px] transition-colors shrink-0"
          >
            Tentar sincronizar
          </button>
        </div>
      )}

      {isAdmin && showSyncModal && (
        <SyncBancoModal
          blocos={blocks}
          onClose={() => {
            setShowSyncModal(false);
            handleForceSyncNotion();
          }}
        />
      )}

      {/* Aviso de alteração ou remoção de ID de bloco no Notion */}
      {isAdmin && visibleIdAlerts.length > 0 && (
        <div className="relative z-10 flex flex-col gap-3 rounded-xl border border-amber-400/25 bg-amber-950/20 p-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-amber-200 text-[12.5px] font-normal">
              <AlertTriangle size={15} className="text-amber-400 shrink-0" />
              <span>
                Aviso: Modificação de ID de bloco do Notion detectada ({visibleIdAlerts.length})
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSyncModal(true)}
                className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/25 text-amber-200 text-[11.5px] font-normal transition-colors"
              >
                Sincronizar Banco
              </button>
              <button
                type="button"
                onClick={handleDismissAllAlerts}
                className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-slate-100 text-[11.5px] font-normal transition-colors"
              >
                Dispensar todos
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-1">
            {visibleIdAlerts.map(alertItem => (
              <div
                key={alertItem.id}
                className="flex items-center justify-between gap-3 flex-wrap rounded-lg border border-amber-400/15 bg-[#202020] px-3.5 py-2 text-[12px]"
              >
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="font-normal text-amber-200 truncate">
                    {alertItem.cadernoNome ? `${alertItem.cadernoNome}` : "Bloco Notion"}
                    {alertItem.casoNome ? ` • ${alertItem.casoNome}` : ""}
                    {alertItem.numero ? ` • Questão ${alertItem.numero}` : ""}
                    {alertItem.topico ? ` — ${alertItem.topico}` : ""}
                  </span>
                  <span className="text-[11px] font-normal text-amber-100/75 break-words">
                    {alertItem.mensagem}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {alertItem.novoId && user?.id && (
                    <button
                      type="button"
                      disabled={migratingAlertId === alertItem.id}
                      onClick={() => handleMigrateAlertHistory(alertItem)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 text-emerald-200 text-[11px] font-normal transition-colors disabled:opacity-50"
                    >
                      {migratingAlertId === alertItem.id ? "Atualizando..." : "Atualizar meu histórico"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDismissAlert(alertItem.id)}
                    title="Dispensar este aviso"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <PrintNotionModal
        isOpen={printModalState.isOpen}
        onClose={() => setPrintModalState(prev => ({ ...prev, isOpen: false }))}
        title={printModalState.title}
        subTitle={printModalState.subTitle}
        questions={printModalState.questions}
        isLoading={printModalState.isLoading}
        loadingProgress={printModalState.loadingProgress}
      />

      {showForm && (
        <div className="border border-white/[0.08] rounded-xl bg-[#202020] p-4 sm:p-5 flex flex-col gap-4 relative z-10">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-medium text-slate-100">
              Cadastrar Bloco Notion
            </p>
            <button onClick={() => setShowForm(false)} className="text-slate-500 hover:text-slate-300 p-1 rounded-lg hover:bg-white/[0.05]"><X size={15} /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11.5px] font-normal text-slate-400">ID do Bloco *</label>
                <button
                  type="button"
                  onClick={() => {
                    const id = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                      ? crypto.randomUUID()
                      : `${Date.now().toString(16)}-4000-8000-000000000000`;
                    setFormId(id);
                    setIsLocalNewBlock(true);
                  }}
                  className="text-[11px] font-normal text-indigo-300 hover:text-indigo-200"
                >
                  Gerar ID local
                </button>
              </div>
              <input value={formId} onChange={e => { setFormId(e.target.value); setIsLocalNewBlock(false); }} placeholder="abc12345-... ou gere um ID local" className="px-3 py-2 bg-[#141414] border border-white/[0.08] rounded-lg text-[12.5px] font-normal text-slate-200 placeholder-slate-600 focus:outline-none focus:border-white/25 font-mono" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-normal text-slate-400">Nome *</label>
              <input value={formNome} onChange={e => setFormNome(e.target.value)} placeholder="Ex: Caderno Azul" className="px-3 py-2 bg-[#141414] border border-white/[0.08] rounded-lg text-[12.5px] font-normal text-slate-200 placeholder-slate-600 focus:outline-none focus:border-white/25" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-normal text-slate-400">Matéria</label>
              <input
                value={formMateria}
                onChange={e => setFormMateria(e.target.value)}
                placeholder="Ex: Matemática Financeira"
                list="materias-cadastradas"
                className="px-3 py-2 bg-[#141414] border border-white/[0.08] rounded-lg text-[12.5px] font-normal text-slate-200 placeholder-slate-600 focus:outline-none focus:border-white/25"
              />
              <datalist id="materias-cadastradas">
                {materiasDisponiveis.map(m => <option key={m} value={m} />)}
              </datalist>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-3">
              <label className="text-[11.5px] font-normal text-slate-400">Descrição (opcional)</label>
              <input value={formDesc} onChange={e => setFormDesc(e.target.value)} placeholder="Ex: BB 2024 — Edital completo" className="px-3 py-2 bg-[#141414] border border-white/[0.08] rounded-lg text-[12.5px] font-normal text-slate-200 placeholder-slate-600 focus:outline-none focus:border-white/25" />
            </div>
          </div>
          {saveErr && <p className="text-[12px] font-normal text-rose-400">{saveErr}</p>}
          <div className="flex items-center gap-2.5 justify-end pt-1">
            <button onClick={() => setShowForm(false)} className="px-3.5 py-1.5 rounded-lg text-[12px] font-normal text-slate-400 hover:text-slate-200 transition-colors">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="flex items-center gap-2 px-4 py-1.5 bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 disabled:opacity-50 text-indigo-100 rounded-lg text-[12px] font-normal transition-colors">
              {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Salvar
            </button>
          </div>
        </div>
      )}

      {!loadingBlocks && blocks.length > 0 && (
        <div className="flex flex-col gap-2 pb-2.5 border-b border-white/[0.06] relative z-20">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap sm:flex-nowrap">
              <div className="relative flex-1 min-w-[180px] sm:max-w-[260px]">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Buscar caderno ou matéria..."
                  className="w-full h-8 bg-white/[0.03] border border-white/[0.07] focus:border-white/20 rounded-lg pl-8 pr-7 text-[12px] text-slate-200 placeholder:text-slate-500 focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowFiltersPanel(v => !v)}
                aria-expanded={showFiltersPanel}
                className={`flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[12px] transition-colors whitespace-nowrap shrink-0 ${
                  showFiltersPanel || activeFilterCount > 0
                    ? "bg-indigo-500/15 text-indigo-200 border border-indigo-400/25"
                    : "bg-white/[0.03] border border-white/[0.07] text-slate-300 hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                <Filter size={12} />
                <span>Filtros</span>
                {activeFilterCount > 0 && (
                  <span className="text-[11px] font-medium text-indigo-300 tabular-nums">
                    ({activeFilterCount})
                  </span>
                )}
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setMateriaFiltro("Todas");
                    setCadernoFiltro("Todos");
                    setStatusFiltro("todas");
                    setClassificacaoFiltro("todas");
                  }}
                  className="flex items-center gap-1 px-2 h-8 rounded-lg text-[11.5px] text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <X size={12} />
                  <span>Limpar</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0 text-[11.5px]">
              <button
                type="button"
                onClick={() => setTreeExpandSignal(prev => ({ mode: "expand", seq: (prev?.seq ?? 0) + 1 }))}
                className="rounded-md px-2 py-1 text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] transition-colors whitespace-nowrap"
              >
                Expandir
              </button>
              <button
                type="button"
                onClick={() => setTreeExpandSignal(prev => ({ mode: "collapse", seq: (prev?.seq ?? 0) + 1 }))}
                className="rounded-md px-2 py-1 text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] transition-colors whitespace-nowrap"
              >
                Recolher
              </button>
            </div>
          </div>

          {showFiltersPanel && (
            <div className="flex flex-wrap items-center gap-2 pt-1.5">
              <div className="flex items-center gap-0.5 rounded-lg bg-white/[0.03] p-0.5 overflow-x-auto no-scrollbar">
                {[
                  { id: "todas", label: "Todas" },
                  { id: "erros", label: "Últs. Erros" },
                  { id: "mais_erros", label: "Mais Erros" },
                  { id: "nao_sei", label: "Não sei resolver" },
                  { id: "nao_feitas", label: "Não Feitas" },
                  { id: "feitas_hoje", label: "Feitas Hoje" },
                ].map(st => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFiltro(st.id as NotionStatusFiltro)}
                    className={`px-2.5 py-1 rounded-md text-[11.5px] transition-colors whitespace-nowrap shrink-0 ${
                      statusFiltro === st.id
                        ? "bg-white/[0.10] text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <select
                value={materiaFiltro}
                onChange={e => setMateriaFiltro(e.target.value)}
                aria-label="Filtrar por matéria"
                className="h-8 bg-[#141414] border border-white/[0.08] rounded-lg px-2.5 text-[11.5px] text-slate-200 focus:outline-none cursor-pointer max-w-[190px]"
              >
                {["Todas", ...materiasDisponiveis, "Sem matéria"].map(m => (
                  <option key={m} value={m} style={{ backgroundColor: "#191919", color: "#e2e8f0" }}>
                    {m === "Todas" ? "Todas as matérias" : m}
                  </option>
                ))}
              </select>

              <select
                value={cadernoFiltro}
                onChange={e => {
                  const val = e.target.value;
                  setCadernoFiltro(val);
                }}
                aria-label="Filtrar por caderno"
                className="h-8 bg-[#141414] border border-white/[0.08] rounded-lg px-2.5 text-[11.5px] text-slate-200 focus:outline-none cursor-pointer max-w-[200px]"
              >
                <option value="Todos" style={{ backgroundColor: "#191919", color: "#e2e8f0" }}>
                  Todos os cadernos ({blocks.length})
                </option>
                {blocks.map(b => (
                  <option key={b.id} value={b.id} style={{ backgroundColor: "#191919", color: "#e2e8f0" }}>
                    {b.nome} {b.materia ? `(${b.materia})` : ""}
                  </option>
                ))}
              </select>

              <ClassificationValidationDropdown
                value={classificacaoFiltro}
                onChange={setClassificacaoFiltro}
                compact
              />
            </div>
          )}
        </div>
      )}

      <>
          {loadingBlocks ? (
            <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 text-indigo-400 animate-spin" /></div>
          ) : blocks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-center bg-[#202020] border border-white/[0.07] rounded-xl relative z-10">
              <BookMarked size={32} className="text-slate-700" />
              <p className="text-[14px] font-normal text-slate-400">Nenhum bloco cadastrado</p>
              <p className="text-[12px] font-normal text-slate-500 max-w-xs">Clique em &ldquo;Novo Bloco&rdquo; para cadastrar o ID de um bloco do Notion.</p>
            </div>
          ) : blocksFiltrados.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center bg-[#202020] border border-white/[0.07] rounded-xl relative z-10">
              <p className="text-[14px] font-normal text-slate-400">Nenhum caderno encontrado</p>
              <button
                onClick={() => {
                  setSearchQuery("");
                  setMateriaFiltro("Todas");
                  setCadernoFiltro("Todos");
                  setStatusFiltro("todas");
                  setClassificacaoFiltro("todas");
                }}
                className="text-[12px] text-indigo-300 hover:text-indigo-200 font-normal px-3.5 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-400/20"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
              <div className="flex flex-col gap-1.5 relative z-10 min-w-0">
                <div className="flex flex-col gap-1.5">
                  {[...blocksPorMateria.entries()].map(([materiaName, mBlocks]) => (
                    <NotionTreeMateriaNode
                      key={materiaName}
                      materiaName={materiaName}
                      blocks={mBlocks}
                      user={user}
                      onDelete={handleDelete}
                      duvidasIds={duvidasIds}
                      onToggleDuvida={handleToggleDuvida}
                      onAnswered={handleAnswered}
                      resultadosMap={resultadosMap}
                      statusFiltro={statusFiltro}
                      feitasHojeIds={feitasHojeIds}
                      isAdmin={isAdmin}
                      onMoveUp={(id) => handleMoveBlock(id, "up")}
                      onMoveDown={(id) => handleMoveBlock(id, "down")}
                      onDropBlock={handleDropBlock}
                      onUpdateOrdem={handleSingleOrdemChange}
                      onPrintCaderno={handlePrintCaderno}
                      onPrintCaso={handlePrintCaso}
                      expandSignal={treeExpandSignal}
                      refreshKey={refreshKey}
                    />
                  ))}
                </div>
              </div>
          )}
      </>
    </div>

    <CreateCasoModal
      isOpen={createCasoModal.isOpen}
      onClose={() => setCreateCasoModal(prev => ({ ...prev, isOpen: false }))}
      rootBlockId={createCasoModal.rootBlockId}
      parentBlockId={createCasoModal.parentBlockId}
      parentNome={createCasoModal.parentNome}
      isSubcaso={createCasoModal.isSubcaso}
      existingCasos={createCasoModal.existingCasos}
      onCreated={() => {
        triggerBuilderRefresh();
      }}
    />

    <QuestaoBuilderModal
      isOpen={questaoModal.isOpen}
      onClose={() => setQuestaoModal(prev => ({ ...prev, isOpen: false }))}
      blocks={blocks}
      defaultRootBlockId={questaoModal.defaultRootBlockId}
      defaultCasoId={questaoModal.defaultCasoId}
      editingQuestao={questaoModal.editingQuestao}
      onSaved={() => {
        triggerBuilderRefresh();
      }}
    />

    <MoveQuestaoModal
      isOpen={moveModal.isOpen}
      onClose={() => setMoveModal(prev => ({ ...prev, isOpen: false }))}
      blocks={blocks}
      rootBlockId={moveModal.rootBlockId}
      fromCasoId={moveModal.fromCasoId}
      questao={moveModal.questao ? {
        id: moveModal.questao.id,
        numero: moveModal.questao.numero,
        topic: moveModal.questao.topic,
        categoryKey: moveModal.questao.categoryKey as BuilderCategoryKey,
        enunciadoTexto: moveModal.questao.enunciadoTexto,
        imageUrls: moveModal.questao.imageUrls,
        resposta: moveModal.questao.resposta,
        respostaImageUrls: moveModal.questao.respostaImageUrls,
      } : null}
      onMoved={() => {
        triggerBuilderRefresh();
      }}
    />

    {editCadernoModal.isOpen && editCadernoModal.caderno && (
      <EditCadernoModal
        key={editCadernoModal.caderno.id}
        isOpen={editCadernoModal.isOpen}
        onClose={() => setEditCadernoModal(prev => ({ ...prev, isOpen: false }))}
        caderno={editCadernoModal.caderno}
        materiasDisponiveis={materiasDisponiveis}
        onSave={handleSaveCadernoEdit}
      />
    )}

    {renameCasoModal.isOpen && (
      <RenameCasoModal
        key={`${renameCasoModal.casoId}-${renameCasoModal.currentNome}`}
        isOpen={renameCasoModal.isOpen}
        onClose={() => setRenameCasoModal(prev => ({ ...prev, isOpen: false }))}
        rootBlockId={renameCasoModal.rootBlockId}
        parentBlockId={renameCasoModal.parentBlockId}
        casoId={renameCasoModal.casoId}
        currentNome={renameCasoModal.currentNome}
        isSubcaso={renameCasoModal.isSubcaso}
        parentPathPrefix={renameCasoModal.parentPathPrefix}
        existingSiblings={renameCasoModal.existingSiblings}
        onRenamed={() => {
          triggerBuilderRefresh();
        }}
      />
    )}

    {moveCasoModal.isOpen && (
      <MoveCasoModal
        key={`${moveCasoModal.casoId}-${moveCasoModal.fromParentBlockId}`}
        isOpen={moveCasoModal.isOpen}
        onClose={() => setMoveCasoModal(prev => ({ ...prev, isOpen: false }))}
        blocks={blocks}
        fromRootBlockId={moveCasoModal.fromRootBlockId}
        fromParentBlockId={moveCasoModal.fromParentBlockId}
        casoId={moveCasoModal.casoId}
        casoNome={moveCasoModal.casoNome}
        isSubcaso={moveCasoModal.isSubcaso}
        existingSiblings={moveCasoModal.existingSiblings}
        onMoved={() => {
          triggerBuilderRefresh();
        }}
      />
    )}
    </ClassificationContext.Provider>
    </BuilderActionsContext.Provider>
  );
}
