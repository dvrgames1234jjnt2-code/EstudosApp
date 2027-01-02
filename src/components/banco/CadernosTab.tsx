"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue, memo } from "react";
import { createContext, useContext } from "react";
import {
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Check,
  X,
  Flag,
  Play,
  RotateCcw,
  Search,
  BookOpen,
  Filter,
  CheckCircle2,
  AlertCircle,
  MoreVertical,
  HelpCircle,
  Eye,
  EyeOff,
  Flame,
  Clock,
  Sparkles,
  Maximize2,
  BookMarked,
  LayoutGrid,
  Plus,
  FolderPlus,
  GripVertical,
  Layers,
  Folder,
  FolderTree,
  ListTree,
  FileText,
  Pencil,
  Trash2,
  FolderInput,
  Printer,
  AlertTriangle,
  FileJson,
  Ban,
  MoreHorizontal,
} from "lucide-react";
import type { BancoQuestion } from "./QuestionsTable";
import QuestionResolver from "./QuestionResolver";
import { isSupabaseConfigured, supabase, supabasePublic } from "../../lib/supabase";
import { safeUpdateQuestoesByIds } from "../../lib/questoesMutation";
import {
  compareQuestoesByOrdem,
  fetchAllSupabaseRows,
  getQuestionIds,
  isQuestaoAnulada,
  matchesPlataforma,
  normalizeDifficultyLabel,
  sortQuestoesByOrdem,
  USER_DIFFICULTY_LEVELS,
  type PlataformaFiltro,
} from "../../lib/questionService";
import { UserDifficultyPicker } from "./DifficultyPicker";
import { ModalEditarQuestao } from "./ModalEditarQuestao";
import { ModalMoverQuestao } from "./ModalMoverQuestao";
import { ModalMoverSubcaso, type SubcasoToMove } from "./ModalMoverSubcaso";
import { ModalExcluirCaderno, type DeleteTargetNode } from "./ModalExcluirCaderno";
import { ModalRenomearPasta } from "./ModalRenomearPasta";
import { PrintSimuladoModal } from "./PrintSimuladoModal";
import { ImportJsonModal } from "./ImportJsonModal";

// ─────────────────────────────────────────────────────────────────────────────
// Tipos & Categorias (Idêntico ao NotionQuestionTab)
// ─────────────────────────────────────────────────────────────────────────────

export const CATEGORIES = [
  { key: "bonus",     label: "Bônus",     emojis: ["🎉","🥳","🎊"],        icon: "🎉",  color: "#d97706", textColor: "#c69238", dot: false },
  { key: "faceis",    label: "Fáceis",    emojis: ["🟢","✅","💚","🍀"],   icon: null,  color: "#16a34a", textColor: "#479e78", dot: true  },
  { key: "atencao",   label: "Atenção",   emojis: ["🔵","💙","🌀","🫐"],   icon: null,  color: "#2563eb", textColor: "#4a88b5", dot: true  },
  { key: "lacuna",    label: "Lacuna",    emojis: ["⛳","⛳️","🌱","🌿","🪴"], icon: "⛳",  color: "#65a30d", textColor: "#6b9e44", dot: false },
  { key: "media",     label: "Média",     emojis: ["🟡","💛","⭐","🌟","🟠","🧡"],   icon: null,  color: "#ea580c", textColor: "#c69238", dot: true  },
  { key: "dificil",   label: "Difícil",   emojis: ["🔴","❤️","💔","🔥"],   icon: null,  color: "#dc2626", textColor: "#c45454", dot: true  },
  { key: "ultrahard", label: "Ultrahard", emojis: ["🟣","💜","👾","🫀"],   icon: null,  color: "#9333ea", textColor: "#8e66ab", dot: true  },
] as const;

export type CategoryKey = typeof CATEGORIES[number]["key"];

interface QuestionClassificationContextValue {
  difficultyOverrides: Map<string, string>;
  onChangeDifficulty?: (question: BancoQuestion, difficulty: string | null) => Promise<void> | void;
}

const QuestionClassificationContext = createContext<QuestionClassificationContextValue>({ difficultyOverrides: new Map() });

const FACE_EMOJI: Record<CategoryKey, string> = {
  bonus: "🎉", faceis: "😊", atencao: "🔵", lacuna: "⛳", media: "😐", dificil: "😞", ultrahard: "🟣",
};

export interface QuestionAttemptRecord {
  id?: string | number | null;
  answer: string;
  outcome: "acerto" | "erro" | "nao_sei";
  data: string;
  horario: string;
  classificacao?: string | null;
}

export interface QuestionStats {
  lastAnswer: string;
  isCorrect: boolean;
  outcome?: "acerto" | "erro" | "nao_sei";
  totalAttempts: number;
  errorCount: number;
  correctCount: number;
  dontKnowCount?: number;
  timestamp: number;
  lastClassification?: string | null;
  attempts?: QuestionAttemptRecord[];
}

export interface OrgNodeDB {
  id: string;
  nome: string;
  tipo?: string | null;
  parent_id?: string | null;
  ordem?: number;
  created_at?: string;
  updated_at?: string;
}

interface CadernosTabProps {
  questions: BancoQuestion[];
  userAnswers: Record<string, QuestionStats>;
  duvidas: Set<string>;
  initialOrgNodes?: OrgNodeDB[];
  onOrgNodesChanged?: (nodes: OrgNodeDB[]) => void;
  onSelectQuestion: (q: BancoQuestion, queue: BancoQuestion[]) => void;
  onAnswer?: (
    questionId: any,
    answer: string,
    isCorrect: boolean,
    options?: { outcome?: "acerto" | "erro" | "nao_sei"; classificacao?: string | null }
  ) => Promise<any>;
  onClassifyAttempt?: (
    questionId: any,
    classificacao: string,
    target?: { rowId?: string | number | null; data?: string; horario?: string }
  ) => Promise<any>;
  onToggleDuvida?: (questaoId: any) => Promise<void>;
  user: any;
  onShowAuth: () => void;
  onRefreshQuestions?: () => void;
  onPatchQuestionsLocal?: (updates: { id: string | number; patch: Partial<BancoQuestion> }[]) => void;
  onRemoveQuestionsLocal?: (ids: (string | number)[]) => void;
  isAdmin?: boolean;
  userId?: string;
  userDifficulties?: Map<string, string>;
  onChangeUserDifficulty?: (question: BancoQuestion, difficulty: string | null) => Promise<void> | void;
}

// ─────────────────────────────────────────────────────────────────────────────
// Estrutura hierárquica em árvore
// ─────────────────────────────────────────────────────────────────────────────
interface HierarchyTreeNode {
  id: string;
  nome: string;
  parent_id: string | null;
  tipo?: string | null;
  ordem?: number;
  filhos: HierarchyTreeNode[];
  questoes: BancoQuestion[];
  totalDescendentesQuestoes: number;
}

export interface CasoGroup {
  id: string;
  nome: string;
  questoes: BancoQuestion[];
}

export interface CadernoItem {
  id: string;
  nome: string;
  materia: string;
  casos: CasoGroup[];
  questoes: BancoQuestion[];
}

export interface MateriaGroup {
  id: string;
  nome: string;
  icone: string;
  cadernos: CadernoItem[];
  totalQuestoes: number;
}

const MATERIA_ICON_MAP: Record<string, string> = {
  "conhecimentos bancários": "🏛️",
  "conhecimentos bancarios": "🏛️",
  "português": "📖",
  "portugues": "📖",
  "língua portuguesa": "📖",
  "matemática": "📐",
  "matematica": "📐",
  "matemática financeira": "💹",
  "raciocínio lógico": "🧠",
  "informática": "💻",
  "informatica": "💻",
  "atualidades": "🌐",
  "vendas e negociação": "🤝",
  "vendas e negociações": "🤝",
  "vendas": "🤝",
  "atendimento": "🎧",
  "direito": "⚖️",
  "geral": "📚",
};

function getMateriaIcon(materia: string): string {
  const norm = (materia || "").trim().toLowerCase();
  for (const [key, icon] of Object.entries(MATERIA_ICON_MAP)) {
    if (norm.includes(key)) return icon;
  }
  return "🏛️";
}

function resolveCategory(q: BancoQuestion): CategoryKey {
  const dif = (q.dificuldade || "").toLowerCase();
  if (dif.includes("fácil") || dif.includes("facil")) return "faceis";
  if (dif.includes("difícil") || dif.includes("dificil")) return "dificil";
  if (dif.includes("atenção") || dif.includes("atencao")) return "atencao";
  if (dif.includes("bônus") || dif.includes("bonus")) return "bonus";
  if (dif.includes("ultra")) return "ultrahard";
  return "media";
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers de Exibição de Plataforma / Colunas
// ─────────────────────────────────────────────────────────────────────────────
function PlatformIdsBadges({ questao, compact = false }: { questao: BancoQuestion; compact?: boolean }) {
  const { idq, idg, idtec } = getQuestionIds(questao);
  const hasAny = Boolean(idq || idg || idtec);

  if (!hasAny) {
    return (
      <span className="inline-flex items-center text-[10px] font-mono font-medium text-slate-400 bg-white/[0.04] px-1.5 py-0.5 rounded shrink-0">
        #{questao.id}
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1 min-w-0">
      {idq && (
        <span
          title={`Qconcursos: ${idq}`}
          className="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded shrink-0"
        >
          <span className="text-[8.5px] font-sans uppercase tracking-wider text-amber-400/80">QC</span>
          <span>{idq}</span>
        </span>
      )}
      {idg && (
        <span
          title={`Gran: ${idg}`}
          className="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-cyan-300 bg-cyan-500/10 px-1.5 py-0.5 rounded shrink-0"
        >
          <span className="text-[8.5px] font-sans uppercase tracking-wider text-cyan-400/80">Gran</span>
          <span>{compact && idg.length > 10 ? `${idg.slice(0, 10)}…` : idg}</span>
        </span>
      )}
      {idtec && (
        <span
          title={`TEC Concursos: ${idtec}`}
          className="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-violet-300 bg-violet-500/10 px-1.5 py-0.5 rounded shrink-0"
        >
          <span className="text-[8.5px] font-sans uppercase tracking-wider text-violet-400/80">TEC</span>
          <span>{compact && idtec.length > 10 ? `${idtec.slice(0, 10)}…` : idtec}</span>
        </span>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Helper de ramo em árvore com conector em L curvado e ponto de ancoragem fixo
// ─────────────────────────────────────────────────────────────────────────────
function CadernoTreeBranchItem({
  isFirst = false,
  isLast = false,
  elbowCenterPx = 18,
  children,
}: {
  isFirst?: boolean;
  isLast?: boolean;
  elbowCenterPx?: number;
  children: React.ReactNode;
}) {
  return (
    <div className="relative pl-3.5 sm:pl-6">
      <span
        aria-hidden="true"
        style={{
          top: isFirst ? "-6px" : "0px",
          height: isFirst ? `${elbowCenterPx + 6}px` : `${elbowCenterPx}px`,
        }}
        className="pointer-events-none absolute left-1.5 sm:left-2.5 w-2.5 sm:w-3.5 border-l border-b border-white/[0.14] rounded-bl-lg"
      />
      {!isLast && (
        <span
          aria-hidden="true"
          style={{ top: `${elbowCenterPx}px` }}
          className="pointer-events-none absolute left-1.5 sm:left-2.5 -bottom-1.5 w-px bg-white/[0.14]"
        />
      )}
      {children}
    </div>
  );
}

function QuickManualResultButtons({
  questao,
  isAcerto,
  isErro,
  isAnulada,
  savingId,
  onQuickManualAnswer,
}: {
  questao: BancoQuestion;
  isAcerto: boolean;
  isErro: boolean;
  isAnulada: boolean;
  savingId?: string | null;
  onQuickManualAnswer?: (q: BancoQuestion, isCorrect: boolean) => void;
}) {
  if (isAnulada || !onQuickManualAnswer) return null;
  const isBusy = savingId === String(questao.id);

  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-lg bg-white/[0.03] border border-white/[0.07] p-0.5 shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={isBusy}
        onClick={(e) => {
          e.stopPropagation();
          onQuickManualAnswer(questao, true);
        }}
        title="Registrar manualmente: Acertei (ex.: resolvida no QConcursos)"
        aria-label="Registrar manualmente como Acertei"
        className={`w-8 h-8 md:w-5 md:h-5 rounded flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
          isAcerto
            ? "bg-emerald-500/25 text-emerald-300 border border-emerald-500/40"
            : "text-slate-400 hover:text-emerald-300 hover:bg-emerald-500/15"
        }`}
      >
        <Check size={14} className="md:w-[11px] md:h-[11px] stroke-[2.2]" />
      </button>
      <button
        type="button"
        disabled={isBusy}
        onClick={(e) => {
          e.stopPropagation();
          onQuickManualAnswer(questao, false);
        }}
        title="Registrar manualmente: Errei (ex.: resolvida no QConcursos)"
        aria-label="Registrar manualmente como Errei"
        className={`w-8 h-8 md:w-5 md:h-5 rounded flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer ${
          isErro
            ? "bg-rose-500/25 text-rose-300 border border-rose-500/40"
            : "text-slate-400 hover:text-rose-300 hover:bg-rose-500/15"
        }`}
      >
        <X size={14} className="md:w-[11px] md:h-[11px] stroke-[2.2]" />
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: QuestaoRowItem — Colunas completas do Caderno de Erros
// Ordem | Plataforma / IDs | Prova / Ano | Banca | Dificuldade | Erros / Status | Ações
// ─────────────────────────────────────────────────────────────────────────────
const QuestaoRowItem = React.memo(function QuestaoRowItem({
  questao,
  numero,
  casoNome,
  stats,
  isDuvida,
  onOpenResolver,
  onOpenQuestion,
  queue,
  isAdmin,
  onEdit,
  onMove,
  onDelete,
  onQuickManualAnswer,
  savingManualId,
}: {
  questao: BancoQuestion;
  numero: number;
  casoNome: string;
  stats?: QuestionStats;
  isDuvida: boolean;
  onOpenResolver?: () => void;
  onOpenQuestion?: (q: BancoQuestion, queue: BancoQuestion[]) => void;
  queue?: BancoQuestion[];
  isAdmin?: boolean;
  onEdit?: (q: BancoQuestion) => void;
  onMove?: (q: BancoQuestion) => void;
  onDelete?: (q: BancoQuestion) => void;
  onChangeDifficulty?: (q: BancoQuestion, difficulty: string | null) => Promise<void> | void;
  onQuickManualAnswer?: (q: BancoQuestion, isCorrect: boolean) => void;
  savingManualId?: string | null;
}) {
  const { difficultyOverrides: personalClassifications, onChangeDifficulty: savePersonalClassification } = useContext(QuestionClassificationContext);
  const questionClassification =
    normalizeDifficultyLabel(stats?.lastClassification) ||
    personalClassifications.get(String(questao.id));
  const isAnulada = isQuestaoAnulada(questao);
  const isNaoSei =
    !isAnulada &&
    Boolean(
      stats &&
        (stats.outcome === "nao_sei" ||
          (!stats.isCorrect && String(stats.lastAnswer || "").toLowerCase().includes("não sei")))
    );
  const isErro = !isAnulada && !isNaoSei && stats?.isCorrect === false;
  const isAcerto = !isAnulada && !isNaoSei && stats?.isCorrect === true;
  const errorCount = stats?.errorCount || 0;
  const ordemVal = questao.Ordem ?? questao.ordem;
  const bancaVal = (questao.Banca || questao.banca || "").trim();
  const provaVal = (questao.prova || "").trim();
  const anoVal = questao.Ano !== undefined && questao.Ano !== null ? String(questao.Ano).trim() : "";

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(questao.id));
        e.dataTransfer.setData("questao_id", String(questao.id));
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => {
        if (onOpenQuestion && queue) onOpenQuestion(questao, queue);
        else onOpenResolver?.();
      }}
      className={`flex flex-col md:grid md:grid-cols-[54px_minmax(130px,1.2fr)_minmax(115px,1fr)_minmax(90px,0.85fr)_110px_118px_auto] md:items-center gap-2 md:gap-2.5 p-2.5 md:py-1.5 md:px-2.5 transition-colors duration-150 rounded-lg group cursor-pointer select-none ${
        isErro
          ? "bg-rose-500/[0.06] hover:bg-rose-500/[0.10]"
          : isNaoSei
          ? "bg-amber-500/[0.06] hover:bg-amber-500/[0.10]"
          : "bg-white/[0.025] hover:bg-white/[0.055]"
      }`}
    >
      {/* Coluna 1: Handle + Ordem */}
      <div className="flex items-center justify-between md:justify-start gap-1.5 min-w-0">
        <div className="flex items-center gap-1 min-w-0">
          <span className="hidden sm:inline-flex text-slate-600 group-hover:text-slate-400 cursor-grab shrink-0" title="Arraste para mover para outro caso ou pasta">
            <GripVertical size={12} />
          </span>
          <span
            title={ordemVal !== undefined && ordemVal !== null ? `Ordem ${ordemVal}` : `Posição ${numero}`}
            className="inline-flex items-center justify-center text-[10.5px] font-mono font-semibold text-slate-300 bg-white/[0.04] border border-white/[0.08] px-1.5 py-0.5 rounded tabular-nums shrink-0"
          >
            {ordemVal !== undefined && ordemVal !== null ? `#${ordemVal}` : `${numero}.`}
          </span>
        </div>

        {/* No mobile, Status + Registro manual ficam alinhados no topo direito do card */}
        <div className="flex md:hidden items-center gap-1.5 shrink-0">
          {isDuvida && <Flag size={11} className="fill-amber-400/90 text-amber-400/90 shrink-0" />}
          <QuickManualResultButtons
            questao={questao}
            isAcerto={isAcerto}
            isErro={isErro}
            isAnulada={isAnulada}
            savingId={savingManualId}
            onQuickManualAnswer={onQuickManualAnswer}
          />
          {isAnulada ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/35 shrink-0">
              <Ban size={10} className="text-amber-400 shrink-0" />
              Anulada
            </span>
          ) : isNaoSei ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/35 tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
              Não sei
            </span>
          ) : isErro ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold text-rose-300 bg-rose-950/60 border border-rose-500/35 tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
              {errorCount > 1 ? `Errou ${errorCount}×` : "Errou"}
            </span>
          ) : isAcerto ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-emerald-300 bg-emerald-950/50 border border-emerald-700/40">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              Acertou{errorCount > 0 ? ` (${errorCount}e)` : ""}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] text-slate-400 bg-white/[0.03] border border-white/[0.06]">
              Aberta
            </span>
          )}
        </div>
      </div>

      {/* Coluna 2: Plataforma & IDs (Idq / Idg / Idtec) */}
      <div className="flex items-center gap-1.5 min-w-0">
        <Play size={9} className="hidden md:inline-block fill-current text-slate-500 group-hover:text-indigo-400 shrink-0" />
        <PlatformIdsBadges questao={questao} compact />
      </div>

      {/* Coluna 3 (Desktop) / Metadado (Mobile): Prova / Ano */}
      <div className="flex flex-wrap md:flex-nowrap items-center gap-1.5 text-xs md:text-[10.5px] text-slate-300 min-w-0 md:truncate">
        <span className="break-words md:truncate font-medium text-slate-200/90" title={`${provaVal || "—"} ${anoVal}`}>
          {provaVal || <span className="text-slate-600">—</span>}
        </span>
        {anoVal && (
          <span className="text-[11px] md:text-[10px] text-slate-400 font-mono shrink-0 tabular-nums">
            · {anoVal}
          </span>
        )}
        {/* No mobile exibe Banca inline junto de Prova/Ano */}
        {bancaVal && (
          <span className="md:hidden text-[11px] text-indigo-300/90 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 rounded truncate max-w-[160px]">
            {bancaVal}
          </span>
        )}
      </div>

      {/* Coluna 4 (Desktop): Banca */}
      <div className="hidden md:flex items-center min-w-0">
        {bancaVal ? (
          <span
            title={bancaVal}
            className="text-[10px] font-semibold text-indigo-300/90 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.5 rounded truncate max-w-full"
          >
            {bancaVal}
          </span>
        ) : (
          <span className="text-[10px] text-slate-600">—</span>
        )}
      </div>

      {/* Coluna 5: Dificuldade / Classificação */}
      <div className="flex items-center justify-between md:justify-start gap-2 min-w-0" onClick={(e) => e.stopPropagation()}>
        <UserDifficultyPicker
          question={questao}
          userDifficulty={questionClassification}
          onChangeDifficulty={savePersonalClassification}
          variant="table"
          align="left"
        />

        {/* Mobile Admin Actions */}
        {isAdmin && (
          <div
            className="flex md:hidden items-center gap-1.5 shrink-0 select-none"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" onClick={() => onMove?.(questao)} title="Mover pasta" className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-indigo-400 bg-white/[0.04] rounded-md">
              <FolderInput size={14} />
            </button>
            <button type="button" onClick={() => onEdit?.(questao)} title="Editar questão" className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-amber-400 bg-white/[0.04] rounded-md">
              <Pencil size={14} />
            </button>
            <button type="button" onClick={() => onDelete?.(questao)} title="Excluir questão" className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-400 bg-white/[0.04] rounded-md">
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Coluna 6 (Desktop): Registro manual rápido + Status */}
      <div className="hidden md:flex items-center gap-1.5 justify-end tabular-nums">
        {isDuvida && (
          <Flag size={10} className="fill-amber-400/90 text-amber-400/90 shrink-0" />
        )}
        <QuickManualResultButtons
          questao={questao}
          isAcerto={isAcerto}
          isErro={isErro}
          isAnulada={isAnulada}
          savingId={savingManualId}
          onQuickManualAnswer={onQuickManualAnswer}
        />
        {isAnulada ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/35 shrink-0">
            <Ban size={10} className="text-amber-400 shrink-0" />
            Anulada
          </span>
        ) : isNaoSei ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/35 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            Não sei
          </span>
        ) : isErro ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-semibold text-rose-300 bg-rose-950/60 border border-rose-500/35 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
            {errorCount > 1 ? `Errou ${errorCount}×` : "Errou"}
          </span>
        ) : isAcerto ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-medium text-emerald-300/90 bg-emerald-950/40 border border-emerald-800/40 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            Acertou{errorCount > 0 ? ` (${errorCount}e)` : ""}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] text-slate-500 bg-white/[0.02] border border-white/[0.05] shrink-0">
            Aberta
          </span>
        )}
      </div>

      {/* Coluna 7 (Desktop): Ações Admin */}
      {isAdmin ? (
        <div
          className="hidden md:flex items-center justify-end gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity shrink-0 select-none"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onMove?.(questao)}
            title={`Mover de "${casoNome}" para outra pasta`}
            className="p-1 text-slate-500 hover:text-indigo-400 hover:bg-white/[0.08] rounded transition-colors"
          >
            <FolderInput size={12} />
          </button>
          <button
            type="button"
            onClick={() => onEdit?.(questao)}
            title="Editar questão"
            className="p-1 text-slate-500 hover:text-amber-400 hover:bg-white/[0.08] rounded transition-colors"
          >
            <Pencil size={12} />
          </button>
          <button
            type="button"
            onClick={() => onDelete?.(questao)}
            title="Excluir questão"
            className="p-1 text-slate-500 hover:text-rose-400 hover:bg-white/[0.08] rounded transition-colors"
          >
            <Trash2 size={12} />
          </button>
        </div>
      ) : (
        <div className="hidden md:flex items-center justify-end text-slate-600 group-hover:text-indigo-400">
          <ChevronRight size={12} />
        </div>
      )}
    </div>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Componente: Árvore Recursiva de Pastas (Exatamente o print do usuário!)
// 📁 Conhecimentos Bancários
//     📁 Mercado de Capitais
//         📁 Underwriting
//             📄 123456
// ─────────────────────────────────────────────────────────────────────────────
const TreeNodeItem = React.memo(function TreeNodeItem({
  node,
  depth = 0,
  ancestors,
  userAnswers,
  duvidas,
  onOpenQuestion,
  onDropQuestion,
  onDropNodeToParent,
  onAddSubfolder,
  onMoveNode,
  onRenameNode,
  onDeleteNode,
  onPrintNode,
  onEditQuestao,
  onMoveQuestao,
  onDeleteQuestao,
  isAdmin,
  onChangeDifficulty,
  getQuestionWithCurrentDifficulty,
  onQuickManualAnswer,
  savingManualId,
}: {
  node: HierarchyTreeNode;
  depth?: number;
  ancestors?: Set<string>;
  userAnswers: Record<string, QuestionStats>;
  duvidas: Set<string>;
  onOpenQuestion: (q: BancoQuestion, queue: BancoQuestion[]) => void;
  onDropQuestion: (questaoId: string, targetNodeId: string) => void;
  onDropNodeToParent?: (draggedNodeId: string, targetParentId: string) => void;
  onAddSubfolder: (parentId: string) => void;
  onMoveNode?: (node: HierarchyTreeNode) => void;
  onRenameNode?: (nodeId: string, currentNome: string) => void;
  onDeleteNode?: (node: HierarchyTreeNode) => void;
  onPrintNode?: (node: HierarchyTreeNode) => void;
  onEditQuestao?: (q: BancoQuestion) => void;
  onMoveQuestao?: (q: BancoQuestion) => void;
  onDeleteQuestao?: (q: BancoQuestion) => void;
  isAdmin?: boolean;
  onChangeDifficulty?: (q: BancoQuestion, difficulty: string | null) => Promise<void> | void;
  getQuestionWithCurrentDifficulty: (q: BancoQuestion) => BancoQuestion;
  onQuickManualAnswer?: (q: BancoQuestion, isCorrect: boolean) => void;
  savingManualId?: string | null;
}) {
  const { difficultyOverrides: personalClassifications, onChangeDifficulty: savePersonalClassification } = useContext(QuestionClassificationContext);
  const [isOpen, setIsOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showNodeMenu, setShowNodeMenu] = useState(false);
  const [openQuestionMenuId, setOpenQuestionMenuId] = useState<string | null>(null);
  const [visibleQuestionsLimit, setVisibleQuestionsLimit] = useState(60);

  const nextAncestors = useMemo(() => {
    const next = new Set(ancestors);
    next.add(node.id);
    return next;
  }, [ancestors, node.id]);

  if (ancestors?.has(node.id)) return null;

  const hasChildren = node.filhos.length > 0 || node.questoes.length > 0;

  return (
    <div className="flex flex-col select-none">
      {/* Linha da Pasta */}
      <div
        draggable={Boolean(isAdmin && depth > 0)}
        onDragStart={(e) => {
          if (!isAdmin || depth === 0) return;
          e.stopPropagation();
          e.dataTransfer.setData("application/x-estudos-org-node", node.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragOver(false);
          const movedNodeId = e.dataTransfer.getData("application/x-estudos-org-node");
          if (movedNodeId && movedNodeId !== node.id) {
            onDropNodeToParent?.(movedNodeId, node.id);
            return;
          }
          const qId = e.dataTransfer.getData("questao_id") || e.dataTransfer.getData("text/plain");
          if (qId) {
            onDropQuestion(qId, node.id);
          }
        }}
        className={`flex items-center justify-between gap-2 px-2.5 sm:px-3 py-1.5 min-h-[44px] sm:min-h-[38px] rounded-xl cursor-pointer transition-colors group ${
          isDragOver
            ? "bg-indigo-500/20 ring-1 ring-indigo-500 text-white"
            : isOpen
            ? "bg-white/[0.05] hover:bg-white/[0.07] text-white"
            : "bg-white/[0.025] hover:bg-white/[0.05] text-slate-200 hover:text-white"
        }`}
        onClick={() => setIsOpen(v => !v)}
      >
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(v => !v);
            }}
            aria-label={isOpen ? `Recolher ${node.nome}` : `Expandir ${node.nome}`}
            className="w-7 h-7 sm:w-4 sm:h-4 flex items-center justify-center text-slate-400 hover:text-white shrink-0 -ml-1 sm:ml-0"
          >
            {hasChildren ? (
              <ChevronDown
                size={15}
                className={`sm:w-[14px] sm:h-[14px] transition-transform duration-150 ${isOpen ? "" : "-rotate-90"}`}
              />
            ) : (
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-600 inline-block" />
            )}
          </button>

          <Folder size={15} className="text-amber-400 fill-amber-400/90 shrink-0" />

          <span className="text-[13px] font-medium tracking-wide truncate">
            {node.nome}
          </span>

          <span className="text-[11px] text-slate-400 font-normal tabular-nums shrink-0">
            {node.questoes.length + node.totalDescendentesQuestoes}q
          </span>
        </div>

        <div className="relative flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setShowNodeMenu(v => !v)}
            aria-label={`Opções de "${node.nome}"`}
            aria-expanded={showNodeMenu}
            title="Opções da pasta"
            className={`w-9 h-9 sm:w-6 sm:h-6 flex items-center justify-center rounded-md transition-colors ${
              showNodeMenu
                ? "bg-white/[0.10] text-white"
                : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.07]"
            }`}
          >
            <MoreHorizontal size={15} className="sm:w-[14px] sm:h-[14px]" />
          </button>

          {showNodeMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowNodeMenu(false)}
              />
              <div className="absolute right-0 top-full mt-1.5 w-56 max-w-[calc(100vw-24px)] z-50 bg-[#222222] border border-white/[0.10] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5">
                {node.questoes.length + node.totalDescendentesQuestoes > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNodeMenu(false);
                      onPrintNode?.(node);
                    }}
                    className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                  >
                    <Printer size={13} className="text-indigo-300 shrink-0" />
                    <span>Imprimir ({node.questoes.length + node.totalDescendentesQuestoes})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowNodeMenu(false);
                    onAddSubfolder(node.id);
                  }}
                  className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                >
                  <Plus size={13} className="text-indigo-300 shrink-0" />
                  <span>Nova subpasta</span>
                </button>

                {isAdmin && depth > 0 && onMoveNode && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNodeMenu(false);
                      onMoveNode(node);
                    }}
                    className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                  >
                    <FolderInput size={13} className="text-indigo-300 shrink-0" />
                    <span>Mover pasta</span>
                  </button>
                )}

                {isAdmin && onRenameNode && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNodeMenu(false);
                      onRenameNode(node.id, node.nome);
                    }}
                    className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                  >
                    <Pencil size={13} className="text-amber-300 shrink-0" />
                    <span>Renomear</span>
                  </button>
                )}

                {isAdmin && onDeleteNode && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNodeMenu(false);
                      onDeleteNode(node);
                    }}
                    className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 mt-0.5 border-t border-white/[0.06] pt-2 rounded-lg text-xs sm:text-[11.5px] text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
                  >
                    <Trash2 size={13} className="shrink-0" />
                    <span>Excluir</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Filhos e Questões — conectados por ramos curvos em L */}
      {isOpen && (
        <div className="flex flex-col gap-1.5 pt-1.5 pb-0.5">
          {/* Subpastas */}
          {node.filhos.map((filho, idx) => (
            <CadernoTreeBranchItem
              key={filho.id}
              isFirst={idx === 0}
              isLast={node.questoes.length === 0 && idx === node.filhos.length - 1}
              elbowCenterPx={19}
            >
              <TreeNodeItem
                node={filho}
                depth={depth + 1}
                ancestors={nextAncestors}
                userAnswers={userAnswers}
                duvidas={duvidas}
                onOpenQuestion={onOpenQuestion}
                onDropQuestion={onDropQuestion}
                onDropNodeToParent={onDropNodeToParent}
                onAddSubfolder={onAddSubfolder}
                onMoveNode={onMoveNode}
                onRenameNode={onRenameNode}
                onDeleteNode={onDeleteNode}
                onPrintNode={onPrintNode}
                onEditQuestao={onEditQuestao}
                onMoveQuestao={onMoveQuestao}
                onDeleteQuestao={onDeleteQuestao}
                isAdmin={isAdmin}
                onChangeDifficulty={onChangeDifficulty}
                getQuestionWithCurrentDifficulty={getQuestionWithCurrentDifficulty}
                onQuickManualAnswer={onQuickManualAnswer}
                savingManualId={savingManualId}
              />
            </CadernoTreeBranchItem>
          ))}

          {/* Questões diretamente vinculadas a este nó */}
          {node.questoes.length > 0 && (() => {
            const visibleQs = node.questoes.slice(0, visibleQuestionsLimit);
            const hasMore = node.questoes.length > visibleQuestionsLimit;
            return (
              <div className={`flex flex-col gap-1.5 ${node.filhos.length > 0 ? "pt-0.5" : ""}`}>
                {visibleQs.map((rawQ, qIdx) => {
                  const q = getQuestionWithCurrentDifficulty(rawQ);
                  const catKey = resolveCategory(q);
                  const catInfo = CATEGORIES.find(c => c.key === catKey);
                  const isAnulada = isQuestaoAnulada(q);
                  const st = userAnswers[String(q.id)];
                  const isAcerto = !isAnulada && st?.isCorrect === true;
                  const isErro = !isAnulada && st?.isCorrect === false;
                  const isDuvida = duvidas.has(String(q.id));
                  const ordemVal = q.Ordem ?? q.ordem;

                  return (
                    <CadernoTreeBranchItem
                      key={q.id}
                      isFirst={node.filhos.length === 0 && qIdx === 0}
                      isLast={!hasMore && qIdx === visibleQs.length - 1}
                      elbowCenterPx={16}
                    >
                      <div
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", String(q.id));
                          e.dataTransfer.setData("questao_id", String(q.id));
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onClick={() => onOpenQuestion(q, node.questoes)}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-2.5 py-2 sm:py-1 min-h-[44px] sm:min-h-[32px] rounded-lg cursor-pointer transition-colors group min-w-0 ${
                          isAnulada
                            ? "bg-amber-500/[0.05] hover:bg-amber-500/[0.09] text-slate-300"
                            : isErro
                            ? "bg-rose-500/[0.06] hover:bg-rose-500/[0.11] text-slate-200"
                            : isAcerto
                            ? "bg-emerald-500/[0.05] hover:bg-emerald-500/[0.09] text-slate-200"
                            : "bg-white/[0.025] hover:bg-white/[0.055] text-slate-300 hover:text-white"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span
                            title={
                              ordemVal !== undefined && ordemVal !== null && String(ordemVal).trim() !== ""
                                ? `Questão ${ordemVal}`
                                : "Questão"
                            }
                            className={`w-4 h-4 flex items-center justify-center shrink-0 ${
                              isAnulada
                                ? "text-amber-400"
                                : isAcerto
                                ? "text-emerald-400"
                                : isErro
                                ? "text-rose-400"
                                : "text-slate-400 group-hover:text-slate-200"
                            }`}
                          >
                            {isAnulada ? <Ban size={12} /> : <FileText size={12.5} />}
                          </span>

                          <div className="min-w-0 flex items-center gap-2 flex-wrap sm:flex-nowrap">
                            <PlatformIdsBadges questao={q} compact />

                            {(q.prova || q.Banca || q.banca) && (
                              <span className="text-[11px] text-slate-400 truncate max-w-[200px] md:max-w-[220px]">
                                {[q.prova, q.Ano, q.Banca || q.banca].filter(Boolean).join(" · ")}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 flex-wrap sm:flex-nowrap">
                          {isDuvida && (
                            <Flag size={10} className="fill-amber-400/90 text-amber-400/90 shrink-0" />
                          )}
                          <QuickManualResultButtons
                            questao={q}
                            isAcerto={isAcerto}
                            isErro={isErro}
                            isAnulada={isAnulada}
                            savingId={savingManualId}
                            onQuickManualAnswer={onQuickManualAnswer}
                          />
                          <UserDifficultyPicker
                            question={rawQ}
                            userDifficulty={personalClassifications.get(String(rawQ.id))}
                            onChangeDifficulty={savePersonalClassification || onChangeDifficulty}
                            variant="tree"
                            align="right"
                          />
                          {isAnulada ? (
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-amber-300 bg-amber-500/[0.12] px-2.5 py-0.5 rounded-full leading-4 shrink-0 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                              Anulada
                            </span>
                          ) : isAcerto ? (
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-300 bg-emerald-500/[0.12] px-2.5 py-0.5 rounded-full leading-4 shrink-0 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                              Resolvida
                            </span>
                          ) : isErro ? (
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-rose-300 bg-rose-500/[0.12] px-2.5 py-0.5 rounded-full leading-4 shrink-0 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                              Errada
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-amber-300 bg-amber-500/[0.12] px-2.5 py-0.5 rounded-full leading-4 shrink-0 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                              Pendente
                            </span>
                          )}

                          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() =>
                                setOpenQuestionMenuId(curr => (curr === String(q.id) ? null : String(q.id)))
                              }
                              aria-label="Opções da questão"
                              aria-expanded={openQuestionMenuId === String(q.id)}
                              title="Opções da questão"
                              className={`w-9 h-9 sm:w-6 sm:h-6 flex items-center justify-center rounded-md transition-colors ${
                                openQuestionMenuId === String(q.id)
                                  ? "bg-white/[0.10] text-white"
                                  : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.07]"
                              }`}
                            >
                              <MoreHorizontal size={15} className="sm:w-[13px] sm:h-[13px]" />
                            </button>

                            {openQuestionMenuId === String(q.id) && (
                              <>
                                <div
                                  className="fixed inset-0 z-40"
                                  onClick={() => setOpenQuestionMenuId(null)}
                                />
                                <div className="absolute right-0 top-full mt-1.5 w-52 max-w-[calc(100vw-24px)] z-50 bg-[#222222] border border-white/[0.10] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenQuestionMenuId(null);
                                      onOpenQuestion(q, node.questoes);
                                    }}
                                    className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                                  >
                                    <Play size={12} className="text-indigo-300 shrink-0" />
                                    <span>Abrir questão</span>
                                  </button>

                                  {!isAnulada && onQuickManualAnswer && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenQuestionMenuId(null);
                                          onQuickManualAnswer(q, true);
                                        }}
                                        className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-emerald-300 hover:bg-emerald-500/15 text-left transition-colors"
                                      >
                                        <Check size={12} className="shrink-0" />
                                        <span>Marcar: Acertei (manual)</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenQuestionMenuId(null);
                                          onQuickManualAnswer(q, false);
                                        }}
                                        className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
                                      >
                                        <X size={12} className="shrink-0" />
                                        <span>Marcar: Errei (manual)</span>
                                      </button>
                                    </>
                                  )}

                                  {isAdmin && onEditQuestao && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenQuestionMenuId(null);
                                        onEditQuestao(q);
                                      }}
                                      className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                                    >
                                      <Pencil size={12} className="text-amber-300 shrink-0" />
                                      <span>Editar questão</span>
                                    </button>
                                  )}

                                  {isAdmin && onMoveQuestao && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenQuestionMenuId(null);
                                        onMoveQuestao(q);
                                      }}
                                      className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                                    >
                                      <FolderInput size={12} className="text-indigo-300 shrink-0" />
                                      <span>Mover pasta</span>
                                    </button>
                                  )}

                                  {isAdmin && onDeleteQuestao && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenQuestionMenuId(null);
                                        onDeleteQuestao(q);
                                      }}
                                      className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 mt-0.5 border-t border-white/[0.06] pt-2 rounded-lg text-xs sm:text-[11.5px] text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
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
                    </CadernoTreeBranchItem>
                  );
                })}

                {hasMore && (
                  <CadernoTreeBranchItem isFirst={false} isLast elbowCenterPx={14}>
                    <div className="flex flex-wrap items-center gap-2 pt-1 pb-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVisibleQuestionsLimit(v => v + 80);
                        }}
                        className="px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-normal text-slate-300 transition-colors"
                      >
                        Mostrar mais (+{Math.min(80, node.questoes.length - visibleQuestionsLimit)} de {node.questoes.length - visibleQuestionsLimit})
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVisibleQuestionsLimit(node.questoes.length);
                        }}
                        className="px-2 py-1 rounded-md text-[11px] font-normal text-indigo-400 hover:text-indigo-300 transition-colors"
                      >
                        Exibir todas ({node.questoes.length})
                      </button>
                    </div>
                  </CadernoTreeBranchItem>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Componente: CasoAccordion (Caso / Subpasta que é Drop Target no modo Notion)
// ─────────────────────────────────────────────────────────────────────────────
const CasoAccordion = React.memo(function CasoAccordion({
  caso,
  caderno,
  index,
  userAnswers,
  duvidas,
  onOpenQuestion,
  onDropQuestion,
  isAdmin,
  onEditQuestao,
  onMoveQuestao,
  onDeleteQuestao,
  onChangeDifficulty,
  getQuestionWithCurrentDifficulty,
  onRenameCaso,
  onAddSubfolder,
  onDeleteCaso,
  onPrintCaso,
  onOpenMoverCaso,
  onQuickManualAnswer,
  savingManualId,
}: {
  caso: CasoGroup;
  caderno?: CadernoItem;
  index: number;
  userAnswers: Record<string, QuestionStats>;
  duvidas: Set<string>;
  onOpenQuestion: (q: BancoQuestion, queue: BancoQuestion[]) => void;
  onDropQuestion: (questaoId: string, targetCasoId: string) => void;
  isAdmin?: boolean;
  onEditQuestao?: (q: BancoQuestion) => void;
  onMoveQuestao?: (q: BancoQuestion) => void;
  onDeleteQuestao?: (q: BancoQuestion) => void;
  onChangeDifficulty?: (q: BancoQuestion, difficulty: string | null) => Promise<void> | void;
  getQuestionWithCurrentDifficulty: (q: BancoQuestion) => BancoQuestion;
  onRenameCaso?: (casoId: string, currentNome: string) => void;
  onAddSubfolder?: (casoId: string) => void;
  onDeleteCaso?: (casoId: string, casoNome: string, questoes?: BancoQuestion[]) => void;
  onPrintCaso?: (caso: CasoGroup) => void;
  onOpenMoverCaso?: (caso: CasoGroup, caderno?: CadernoItem) => void;
  onQuickManualAnswer?: (q: BancoQuestion, isCorrect: boolean) => void;
  savingManualId?: string | null;
}) {
  const [isOpen, setIsOpen] = useState(index === 0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);

  const stats = useMemo(() => {
    let acertos = 0;
    let erros = 0;
    let duvidasCount = 0;

    caso.questoes.forEach((q) => {
      const st = userAnswers[String(q.id)];
      if (st) {
        if (st.isCorrect) acertos++;
        else erros++;
      }
      if (duvidas.has(String(q.id))) duvidasCount++;
    });

    const total = caso.questoes.length;
    const respondidas = acertos + erros;
    const pct = respondidas > 0 ? Math.round((acertos / respondidas) * 100) : null;

    return { total, acertos, erros, duvidasCount, respondidas, pct };
  }, [caso.questoes, userAnswers, duvidas]);

  const aproveitamentoClasses =
    stats.pct === null
      ? "border-white/[0.04] text-slate-500 bg-white/[0.015]"
      : stats.pct >= 70
      ? "border-emerald-500/20 text-emerald-400/90 bg-emerald-500/5"
      : stats.pct >= 50
      ? "border-amber-500/20 text-amber-400/90 bg-amber-500/5"
      : "border-rose-500/20 text-rose-400/90 bg-rose-500/5";

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const qId = e.dataTransfer.getData("questao_id") || e.dataTransfer.getData("text/plain");
        if (qId) {
          onDropQuestion(qId, caso.id);
        }
      }}
      className={`relative flex flex-col gap-1 rounded-lg transition-colors ${
        isDragOver ? "ring-1 ring-indigo-500/60 bg-indigo-500/10 p-0.5" : ""
      }`}
    >
      {/* Header do Caso - Compacto, sem negrito e elegante */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsOpen(v => !v)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsOpen(v => !v);
          }
        }}
        className={`relative z-10 w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5 px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[38px] rounded-xl transition-colors text-left cursor-pointer select-none group ${
          isDragOver
            ? "bg-indigo-500/15 ring-1 ring-indigo-500 text-white"
            : isOpen
            ? "bg-white/[0.05] hover:bg-white/[0.07]"
            : "bg-white/[0.025] hover:bg-white/[0.05]"
        }`}
      >
        <div className="flex items-center justify-between gap-2 min-w-0 flex-1 w-full sm:w-auto">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <ChevronDown
              size={14}
              className={`hidden sm:block text-slate-400 shrink-0 transition-transform duration-150 ${isOpen ? "" : "-rotate-90"}`}
            />
            <Folder size={15} className="text-amber-400 fill-amber-400/90 shrink-0" />
            <span className="text-[13px] font-medium text-slate-100 tracking-wide truncate group-hover:text-white transition-colors">
              <span className="text-slate-500 font-normal mr-1.5">{index + 1}.</span>
              {caso.nome || "Geral"}
            </span>
          </div>
          <ChevronDown
            size={13}
            className={`sm:hidden text-slate-500/80 shrink-0 ${isOpen ? "rotate-180" : ""}`}
          />
        </div>

        {/* Stats inline */}
        <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-1.5 sm:gap-2 text-[10px] shrink-0 tabular-nums font-light flex-wrap">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="text-slate-500 font-light">{stats.total} <span className="hidden sm:inline">quest.</span><span className="sm:hidden">q.</span></span>
            <span className="text-emerald-400/80 font-light flex items-center gap-0.5">
              <Check size={9} className="stroke-[1.5]" />
              {stats.acertos}
            </span>
            <span className="text-rose-400/80 font-light flex items-center gap-0.5">
              <X size={9} className="stroke-[1.5]" />
              {stats.erros}
            </span>
            {stats.duvidasCount > 0 && (
              <span className="text-amber-400/80 font-light flex items-center gap-0.5">
                <Flag size={8} />
                {stats.duvidasCount}
              </span>
            )}
            <span className={`px-1.5 py-0.2 rounded border text-[9px] font-light tabular-nums ${aproveitamentoClasses}`}>
              {stats.pct === null ? "—" : `${stats.pct}%`}
            </span>
          </div>

          <div className="relative flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowActionsMenu(v => !v)}
              aria-label={`Opções de "${caso.nome || "Geral"}"`}
              aria-expanded={showActionsMenu}
              title="Opções do caso"
              className={`w-9 h-9 sm:w-6 sm:h-6 flex items-center justify-center rounded-md transition-colors ${
                showActionsMenu
                  ? "bg-white/[0.10] text-white"
                  : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.07]"
              }`}
            >
              <MoreHorizontal size={15} className="sm:w-[14px] sm:h-[14px]" />
            </button>

            {showActionsMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowActionsMenu(false)}
                />
                <div className="absolute right-0 top-full mt-1.5 w-56 max-w-[calc(100vw-24px)] z-50 bg-[#222222] border border-white/[0.10] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5">
                  {stats.erros > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowActionsMenu(false);
                        const errQs = caso.questoes.filter(q => userAnswers[String(q.id)]?.isCorrect === false);
                        if (errQs.length > 0) onOpenQuestion(errQs[0], errQs);
                      }}
                      className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
                    >
                      <Play size={12.5} fill="currentColor" className="shrink-0" />
                      <span>Revisar erros ({stats.erros})</span>
                    </button>
                  )}

                  {caso.questoes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowActionsMenu(false);
                        onPrintCaso?.(caso);
                      }}
                      className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <Printer size={13} className="text-indigo-300 shrink-0" />
                      <span>Imprimir ({caso.questoes.length})</span>
                    </button>
                  )}

                  {isAdmin && (
                    <>
                      {onOpenMoverCaso && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowActionsMenu(false);
                            onOpenMoverCaso(caso, caderno);
                          }}
                          className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                        >
                          <FolderInput size={13} className="text-indigo-300 shrink-0" />
                          <span>Mover caso</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowActionsMenu(false);
                          onAddSubfolder?.(caso.id);
                        }}
                        className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                      >
                        <FolderPlus size={13} className="text-indigo-300 shrink-0" />
                        <span>Nova subpasta</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowActionsMenu(false);
                          onRenameCaso?.(caso.id, caso.nome);
                        }}
                        className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 rounded-lg text-xs sm:text-[11.5px] text-slate-200 hover:bg-white/[0.06] text-left transition-colors"
                      >
                        <Pencil size={13} className="text-amber-300 shrink-0" />
                        <span>Renomear</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowActionsMenu(false);
                          onDeleteCaso?.(caso.id, caso.nome, caso.questoes);
                        }}
                        className="flex items-center gap-2 px-3 sm:px-2.5 py-2.5 sm:py-1.5 mt-0.5 border-t border-white/[0.06] pt-2 rounded-lg text-xs sm:text-[11.5px] text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
                      >
                        <Trash2 size={13} className="shrink-0" />
                        <span>Excluir</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Conteúdo do Caso expandido */}
      {isOpen && (
        <div className="pt-1.5 pb-0.5 flex flex-col gap-1.5">
          {caso.questoes.length === 0 ? (
            <div className="py-2 px-3 ml-5 rounded-md text-center text-slate-500 text-[11px] font-light">
              Nenhuma questão neste caso. Arraste questões para cá.
            </div>
          ) : (() => {
            const visibleQs = caso.questoes.slice(0, visibleLimit);
            const hasMore = caso.questoes.length > visibleLimit;
            return (
              <div className="flex flex-col gap-1.5">
                {visibleQs.map((sourceQuestion, qIdx) => {
                  const q = getQuestionWithCurrentDifficulty(sourceQuestion);
                  return (
                    <CadernoTreeBranchItem
                      key={q.id}
                      isFirst={qIdx === 0}
                      isLast={!hasMore && qIdx === visibleQs.length - 1}
                      elbowCenterPx={18}
                    >
                      <QuestaoRowItem
                        questao={q}
                        numero={qIdx + 1}
                        casoNome={caso.nome}
                        stats={userAnswers[String(q.id)]}
                        isDuvida={duvidas.has(String(q.id))}
                        onOpenQuestion={onOpenQuestion}
                        queue={caso.questoes}
                        isAdmin={isAdmin}
                        onEdit={onEditQuestao}
                        onMove={onMoveQuestao}
                        onDelete={onDeleteQuestao}
                        onChangeDifficulty={onChangeDifficulty}
                        onQuickManualAnswer={onQuickManualAnswer}
                        savingManualId={savingManualId}
                      />
                    </CadernoTreeBranchItem>
                  );
                })}

                {hasMore && (
                  <CadernoTreeBranchItem isFirst={false} isLast elbowCenterPx={14}>
                    <div className="flex items-center justify-center gap-2 pt-1 pb-0.5">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit(v => v + 80)}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-normal text-slate-300 transition-colors"
                      >
                        Mostrar mais (+{Math.min(80, caso.questoes.length - visibleLimit)} de {caso.questoes.length - visibleLimit})
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibleLimit(caso.questoes.length)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-normal text-indigo-400 hover:text-indigo-300 transition-colors"
                      >
                        Exibir todas ({caso.questoes.length})
                      </button>
                    </div>
                  </CadernoTreeBranchItem>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Componente: CadernoDedicatedView (Tela focada no Caderno com filtro de Plataforma e Erros)
// ─────────────────────────────────────────────────────────────────────────────
const CadernoDedicatedView = memo(function CadernoDedicatedView({
  caderno,
  onBack,
  userAnswers,
  duvidas,
  onOpenQuestion,
  onTrainAll,
  onDropQuestion,
  onOpenNovaPastaModal,
  isAdmin,
  onEditQuestao,
  onMoveQuestao,
  onDeleteQuestao,
  onChangeDifficulty,
  getQuestionWithCurrentDifficulty,
  onRenameCaso,
  onDeleteCaso,
  onPrintCaderno,
  onPrintCaso,
  onDeleteCaderno,
  onOpenMoverCaso,
  plataformaFiltro,
  onChangePlataformaFiltro,
  onQuickManualAnswer,
  savingManualId,
}: {
  caderno: CadernoItem;
  onBack: () => void;
  userAnswers: Record<string, QuestionStats>;
  duvidas: Set<string>;
  onOpenQuestion: (q: BancoQuestion, queue: BancoQuestion[]) => void;
  onTrainAll: (queue: BancoQuestion[]) => void;
  onDropQuestion: (questaoId: string, targetCasoId: string) => void;
  onOpenNovaPastaModal: (parentCadernoId: string) => void;
  isAdmin?: boolean;
  onEditQuestao?: (q: BancoQuestion) => void;
  onMoveQuestao?: (q: BancoQuestion) => void;
  onDeleteQuestao?: (q: BancoQuestion) => void;
  onChangeDifficulty?: (q: BancoQuestion, difficulty: string | null) => Promise<void> | void;
  getQuestionWithCurrentDifficulty: (q: BancoQuestion) => BancoQuestion;
  onRenameCaso?: (casoId: string, currentNome: string) => void;
  onDeleteCaso?: (casoId: string, casoNome: string, questoes?: BancoQuestion[]) => void;
  onPrintCaderno?: (caderno: CadernoItem) => void;
  onPrintCaso?: (caso: CasoGroup) => void;
  onDeleteCaderno?: (caderno: CadernoItem) => void;
  onOpenMoverCaso?: (caso: CasoGroup, caderno?: CadernoItem) => void;
  plataformaFiltro: PlataformaFiltro;
  onChangePlataformaFiltro: (plat: PlataformaFiltro) => void;
  onQuickManualAnswer?: (q: BancoQuestion, isCorrect: boolean) => void;
  savingManualId?: string | null;
}) {
  const [filtroStatus, setFiltroStatus] = useState<"todas" | "erros" | "mais_erros" | "nao_feitas" | "duvidas">("todas");
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const questoesPorPlataforma = useMemo(() => {
    return caderno.questoes.filter((q) => matchesPlataforma(q, plataformaFiltro));
  }, [caderno.questoes, plataformaFiltro]);

  const platformCounts = useMemo(() => {
    let qc = 0;
    let gran = 0;
    let tec = 0;
    caderno.questoes.forEach((q) => {
      const { idq, idg, idtec } = getQuestionIds(q);
      if (idq) qc++;
      if (idg) gran++;
      if (idtec) tec++;
    });
    return { todas: caderno.questoes.length, qc, gran, tec };
  }, [caderno.questoes]);

  const stats = useMemo(() => {
    let acertos = 0;
    let erros = 0;
    let duvidasCount = 0;

    questoesPorPlataforma.forEach((q) => {
      const st = userAnswers[String(q.id)];
      if (st) {
        if (st.isCorrect) acertos++;
        else erros++;
      }
      if (duvidas.has(String(q.id))) duvidasCount++;
    });

    const total = questoesPorPlataforma.length;
    const respondidas = acertos + erros;
    const pct = respondidas > 0 ? Math.round((acertos / respondidas) * 100) : null;

    return { total, acertos, erros, duvidasCount, respondidas, pct };
  }, [questoesPorPlataforma, userAnswers, duvidas]);

  const casosFiltrados = useMemo(() => {
    const mapped = caderno.casos
      .map((c) => {
        let qs = c.questoes.filter((q) => matchesPlataforma(q, plataformaFiltro));
        if (filtroStatus === "erros") {
          qs = qs.filter((q) => userAnswers[String(q.id)] && !userAnswers[String(q.id)].isCorrect);
        } else if (filtroStatus === "mais_erros") {
          qs = qs
            .filter((q) => (userAnswers[String(q.id)]?.errorCount || 0) > 0)
            .sort((a, b) => (userAnswers[String(b.id)]?.errorCount || 0) - (userAnswers[String(a.id)]?.errorCount || 0));
        } else if (filtroStatus === "nao_feitas") {
          qs = qs.filter((q) => !userAnswers[String(q.id)]);
        } else if (filtroStatus === "duvidas") {
          qs = qs.filter((q) => duvidas.has(String(q.id)));
        }
        return { ...c, questoes: filtroStatus === "mais_erros" ? qs : sortQuestoesByOrdem(qs) };
      });

    const hasActiveFilter = filtroStatus !== "todas" || plataformaFiltro !== "todas";
    return hasActiveFilter ? mapped.filter((c) => c.questoes.length > 0) : mapped;
  }, [caderno.casos, filtroStatus, plataformaFiltro, userAnswers, duvidas]);

  const errorQueue = useMemo(() => {
    return sortQuestoesByOrdem(
      questoesPorPlataforma.filter((q) => userAnswers[String(q.id)]?.isCorrect === false)
    );
  }, [questoesPorPlataforma, userAnswers]);

  const allFilteredQueue = useMemo(() => {
    return casosFiltrados.flatMap((c) => c.questoes);
  }, [casosFiltrados]);

  return (
    <div className="flex flex-col gap-3">
      {/* Topo limpo da Visão Dedicada */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            onClick={onBack}
            title="Voltar aos Cadernos"
            aria-label="Voltar aos Cadernos"
            className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white transition-colors shrink-0"
          >
            <ChevronLeft size={18} className="sm:w-4 sm:h-4" />
          </button>

          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-baseline gap-2 flex-wrap">
              <h3 className="text-[15px] sm:text-base font-medium text-slate-100 truncate">{caderno.nome}</h3>
              <span className="text-[12px] text-slate-500 tabular-nums shrink-0">
                · {caderno.materia} · {stats.total} questões
                {stats.pct !== null ? ` · ${stats.pct}%` : ""}
              </span>
            </div>
          </div>
        </div>

        {/* Ações do caderno */}
        <div className="flex items-center gap-1.5 w-full sm:w-auto sm:ml-auto flex-wrap sm:flex-nowrap justify-between sm:justify-end">
          <button
            type="button"
            onClick={() => setShowFilters(v => !v)}
            aria-expanded={showFilters}
            className={`flex items-center justify-center gap-1.5 px-3 sm:px-2.5 h-10 sm:h-8 rounded-lg text-xs sm:text-[11.5px] transition-colors shrink-0 ${
              showFilters || filtroStatus !== "todas" || plataformaFiltro !== "todas"
                ? "bg-indigo-500/15 text-indigo-200"
                : "bg-white/[0.03] sm:bg-transparent text-slate-300 sm:text-slate-400 hover:text-slate-200 hover:bg-white/[0.05]"
            }`}
          >
            <Filter size={13} className="sm:w-3 sm:h-3" />
            <span>Filtros</span>
          </button>

          {errorQueue.length > 0 && (
            <button
              onClick={() => onOpenQuestion(errorQueue[0], errorQueue)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-2.5 h-10 sm:h-8 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 rounded-lg text-xs sm:text-[11.5px] font-medium transition-colors whitespace-nowrap"
            >
              <AlertTriangle size={13} className="sm:w-3 sm:h-3" /> Erros ({errorQueue.length})
            </button>
          )}

          <button
            onClick={() => onTrainAll(allFilteredQueue.length > 0 ? allFilteredQueue : questoesPorPlataforma)}
            disabled={allFilteredQueue.length === 0 && questoesPorPlataforma.length === 0}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 sm:px-3 h-10 sm:h-8 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-lg text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Play size={13} className="sm:w-3 sm:h-3" /> Resolver ({allFilteredQueue.length})
          </button>

          <div className="relative flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsActionsOpen(open => !open)}
              aria-label="Mais ações do caderno"
              aria-expanded={isActionsOpen}
              title="Mais ações"
              className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 bg-white/[0.03] sm:bg-transparent hover:bg-white/[0.06] hover:text-white transition-colors"
            >
              <MoreVertical size={16} className="sm:w-[15px] sm:h-[15px]" />
            </button>

            {isActionsOpen && (
              <div className="absolute right-0 top-full z-30 mt-1 flex w-60 sm:w-56 max-w-[calc(100vw-24px)] flex-col rounded-xl border border-white/[0.10] bg-[#202020] p-1 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setIsActionsOpen(false);
                    onOpenNovaPastaModal(caderno.id);
                  }}
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg px-3 sm:px-2.5 py-2.5 sm:py-2 text-left text-xs text-slate-300 hover:bg-white/[0.06] hover:text-white"
                >
                  <FolderPlus size={14} className="text-indigo-300" /> Nova Subpasta / Caso
                </button>
                {caderno.questoes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsActionsOpen(false);
                      onPrintCaderno?.(caderno);
                    }}
                    className="flex items-center gap-2 whitespace-nowrap rounded-lg px-3 sm:px-2.5 py-2.5 sm:py-2 text-left text-xs text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  >
                    <Printer size={14} className="text-indigo-400" /> Imprimir Caderno ({caderno.questoes.length})
                  </button>
                )}
                {isAdmin && onDeleteCaderno && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsActionsOpen(false);
                      onDeleteCaderno(caderno);
                    }}
                    className="flex items-center gap-2 whitespace-nowrap rounded-lg px-3 sm:px-2.5 py-2.5 sm:py-2 text-left text-xs text-rose-300 hover:bg-rose-500/10 hover:text-rose-200"
                  >
                    <Trash2 size={14} /> Excluir Caderno
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Barra de Filtro recolhível (visível ao clicar em Filtros ou com filtro ativo) */}
      {(showFilters || filtroStatus !== "todas" || plataformaFiltro !== "todas") && (
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
          <div className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded-lg overflow-x-auto no-scrollbar max-w-full">
            {[
              { id: "todas", label: "Todas" },
              { id: "erros", label: "Erros" },
              { id: "mais_erros", label: "Mais Erros" },
              { id: "nao_feitas", label: "Pendentes" },
              { id: "duvidas", label: "Dúvidas" },
            ].map((st) => (
              <button
                key={st.id}
                onClick={() => setFiltroStatus(st.id as any)}
                className={`px-3 sm:px-2.5 py-2 sm:py-1 rounded-md text-xs sm:text-[11.5px] transition-colors whitespace-nowrap shrink-0 ${
                  filtroStatus === st.id
                    ? "bg-white/[0.10] text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-white/[0.03] p-0.5 rounded-lg overflow-x-auto no-scrollbar max-w-full">
            {[
              { id: "todas" as PlataformaFiltro, label: `Todas (${platformCounts.todas})` },
              { id: "qconcursos" as PlataformaFiltro, label: `QC (${platformCounts.qc})` },
              { id: "gran" as PlataformaFiltro, label: `Gran (${platformCounts.gran})` },
              { id: "tec" as PlataformaFiltro, label: `TEC (${platformCounts.tec})` },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangePlataformaFiltro(p.id)}
                className={`px-3 sm:px-2.5 py-2 sm:py-1 rounded-md text-xs sm:text-[11.5px] transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  plataformaFiltro === p.id ? "bg-white/[0.10] text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Lista de Casos do Caderno */}
      <div className="flex flex-col gap-1.5">

        {casosFiltrados.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Nenhuma questão encontrada para os filtros selecionados neste caderno.
          </div>
        ) : (
          <div className="relative flex flex-col gap-1.5">
            {casosFiltrados.map((caso, idx) => (
              <CasoAccordion
                key={caso.id}
                caso={caso}
                caderno={caderno}
                index={idx}
                userAnswers={userAnswers}
                duvidas={duvidas}
                onOpenQuestion={onOpenQuestion}
                onDropQuestion={onDropQuestion}
                isAdmin={isAdmin}
                onEditQuestao={onEditQuestao}
                onMoveQuestao={onMoveQuestao}
                onDeleteQuestao={onDeleteQuestao}
                onChangeDifficulty={onChangeDifficulty}
                getQuestionWithCurrentDifficulty={getQuestionWithCurrentDifficulty}
                onRenameCaso={onRenameCaso}
                onAddSubfolder={onOpenNovaPastaModal}
                onDeleteCaso={onDeleteCaso}
                onPrintCaso={onPrintCaso}
                onOpenMoverCaso={onOpenMoverCaso}
                onQuickManualAnswer={onQuickManualAnswer}
                savingManualId={savingManualId}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Componente: ModalCriarPasta (Cria nós em organizacao_nos)
// ─────────────────────────────────────────────────────────────────────────────
function ModalCriarPasta({
  isOpen,
  onClose,
  parentNodes,
  defaultParentId,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  parentNodes: {
    id: string;
    nome: string;
    nivel: string;
    nodeNome: string;
    parentId: string | null;
    tipo: string;
  }[];
  defaultParentId?: string;
  onSuccess: () => void;
}) {
  const [nome, setNome] = useState("");
  const [parentId, setParentId] = useState<string>(defaultParentId || "");
  const [tipo, setTipo] = useState<"pasta" | "caderno" | "caso">("pasta");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      setParentId(defaultParentId || "");
      setErrorMsg("");
    }
  }, [isOpen, defaultParentId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;

    setIsSubmitting(true);
    setErrorMsg("");

    const isUuid = (val: string) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    const insertOrgNode = async (payload: {
      nome: string;
      parent_id: string | null;
      tipo: string;
      ordem: number;
    }): Promise<string> => {
      let res = await (supabasePublic.from("organizacao_nos") as any)
        .insert(payload)
        .select("*")
        .single();

      if (res.error && supabase) {
        res = await (supabase.from("organizacao_nos") as any)
          .insert(payload)
          .select("*")
          .single();
      }

      if (res.error || !res.data?.id) {
        throw new Error(res.error?.message || "Erro ao criar pasta no banco");
      }

      return String(res.data.id);
    };

    const findExistingRealNode = async (
      nodeNome: string,
      resolvedParentId: string | null
    ): Promise<string | null> => {
      let query = (supabasePublic.from("organizacao_nos") as any).select("id, nome, parent_id");
      query = resolvedParentId ? query.eq("parent_id", resolvedParentId) : query.is("parent_id", null);
      let res = await query;

      if (res.error && supabase) {
        let authQuery = (supabase.from("organizacao_nos") as any).select("id, nome, parent_id");
        authQuery = resolvedParentId
          ? authQuery.eq("parent_id", resolvedParentId)
          : authQuery.is("parent_id", null);
        res = await authQuery;
      }

      const match = (res.data || []).find(
        (row: any) =>
          String(row.nome || "").trim().toLowerCase() === nodeNome.trim().toLowerCase()
      );
      return match?.id ? String(match.id) : null;
    };

    const ensureRealParentId = async (targetId: string | null): Promise<string | null> => {
      if (!targetId) return null;
      if (isUuid(targetId)) return targetId;

      const meta = parentNodes.find((n) => n.id === targetId);
      if (!meta) {
        throw new Error("Pasta pai selecionada não encontrada para materialização.");
      }

      const grandParentUuid = await ensureRealParentId(meta.parentId);
      const existingId = await findExistingRealNode(meta.nodeNome, grandParentUuid);
      if (existingId) return existingId;

      return await insertOrgNode({
        nome: meta.nodeNome,
        parent_id: grandParentUuid,
        tipo: meta.tipo || "pasta",
        ordem: 0,
      });
    };

    try {
      const resolvedParentId = await ensureRealParentId(parentId || null);

      await insertOrgNode({
        nome: nome.trim(),
        parent_id: resolvedParentId,
        tipo: resolvedParentId ? tipo : "materia",
        ordem: 0,
      });

      setNome("");
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro desconhecido ao criar pasta.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-md bg-[#202020] border border-white/10 rounded-2xl shadow-lg p-4 sm:p-6 flex flex-col gap-4 my-auto">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <FolderPlus size={16} />
            </span>
            <h3 className="text-sm font-bold text-white">Criar Nova Pasta / Caderno</h3>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.10] text-slate-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X size={14} />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Nome da Pasta *
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Mercado de Capitais, Underwriting, etc."
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="bg-[#141414] border border-white/[0.10] rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pasta Pai (Hierarquia de Nós)
            </label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="bg-[#141414] border border-white/[0.10] rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors"
            >
              <option value="">(Raiz) Nova Matéria Principal</option>
              {parentNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.nivel} {n.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl border border-white/[0.10] text-slate-400 hover:text-white text-xs font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !nome.trim()}
              className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors"
            >
              {isSubmitting ? "Criando..." : "Criar Pasta"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente Principal: CadernosTab
// ─────────────────────────────────────────────────────────────────────────────
export default function CadernosTab({
  questions,
  userAnswers,
  duvidas,
  initialOrgNodes,
  onOrgNodesChanged,
  onSelectQuestion,
  onAnswer,
  onClassifyAttempt,
  onToggleDuvida,
  user,
  userId,
  userDifficulties,
  onChangeUserDifficulty,
  onShowAuth,
  onRefreshQuestions,
  onPatchQuestionsLocal,
  onRemoveQuestionsLocal,
  isAdmin = false,
}: CadernosTabProps) {
  const [selectedCadernoId, setSelectedCadernoId] = useState<string | null>(null);
  const [cadernoFiltro, setCadernoFiltro] = useState("Todos");
  const [materiaFiltro, setMateriaFiltro] = useState("Todas");
  const [plataformaFiltro, setPlataformaFiltro] = useState<PlataformaFiltro>("todas");
  const [bancaFiltro, setBancaFiltro] = useState<string>("Todas");
  const [dificuldadeFiltro, setDificuldadeFiltro] = useState<string>("Todas");
  const [statusFiltro, setStatusFiltro] = useState<"todas" | "erros" | "mais_erros" | "nao_sei" | "nao_feitas" | "duvidas">("todas");
  const [search, setSearch] = useState("");
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [showHeaderActionsMenu, setShowHeaderActionsMenu] = useState(false);
  const deferredSearch = useDeferredValue(search);
  const [expandedCasosView, setExpandedCasosView] = useState<Set<string>>(() => new Set());

  // Alternante de matérias: guarda quais estão ABERTAS (Set vazio = todas fechadas por padrão)
  const [materiasAbertas, setMateriasAbertas] = useState<Set<string>>(new Set());

  const toggleRecolherMateria = useCallback((materiaId: string) => {
    setMateriasAbertas(prev => {
      const next = new Set(prev);
      if (next.has(materiaId)) {
        next.delete(materiaId);
      } else {
        next.add(materiaId);
      }
      return next;
    });
  }, []);

  // Permissão de Administrador resiliente (prop + fallback direto em notion_blocks_admins)
  const [isAdminState, setIsAdminState] = useState<boolean>(!!isAdmin);

  useEffect(() => {
    setIsAdminState(!!isAdmin);
  }, [isAdmin]);

  useEffect(() => {
    if (isAdminState) return;
    if (!user?.email) return;
    (async () => {
      try {
        const { data } = await supabase
          .from("notion_blocks_admins")
          .select("email")
          .ilike("email", user.email)
          .maybeSingle();
        if (data) setIsAdminState(true);
      } catch (err) {
        // silencioso
      }
    })();
  }, [user?.email, isAdminState]);

  // Visualização padrão exclusiva: Árvore Hierárquica

  // Estado dos nós de organização carregados do Supabase
  const [dbNodes, setDbNodes] = useState<OrgNodeDB[]>(() => initialOrgNodes || []);
  const [questionToDelete, setQuestionToDelete] = useState<BancoQuestion | null>(null);
  const [deletingSingleQuestion, setDeletingSingleQuestion] = useState(false);
  const [difficultyOverrides, setDifficultyOverrides] = useState<Map<string, string>>(new Map());
  const [isNovaPastaModalOpen, setIsNovaPastaModalOpen] = useState(false);
  const [isImportJsonOpen, setIsImportJsonOpen] = useState(false);
  const [modalDefaultParentId, setModalDefaultParentId] = useState<string>("");

  // Override local de organizacao_id para drag and drop instantâneo
  const [orgOverrides, setOrgOverrides] = useState<Map<string, string>>(new Map());
  const [draggingCadernoId, setDraggingCadernoId] = useState<string | null>(null);
  const [dragOverCadernoId, setDragOverCadernoId] = useState<string | null>(null);

  // Administração Avançada (Exclusivo Admin)
  const [editingQuestao, setEditingQuestao] = useState<BancoQuestion | null>(null);
  const [movingQuestaoIds, setMovingQuestaoIds] = useState<(string | number)[]>([]);
  const [movingQuestaoLabel, setMovingQuestaoLabel] = useState<string>("");
  const [renamingNode, setRenamingNode] = useState<{ id: string; nome: string } | null>(null);
  const [subcasoToMove, setSubcasoToMove] = useState<SubcasoToMove | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTargetNode | null>(null);
  const unfilteredCadernosRef = useRef<CadernoItem[]>([]);
  const unfilteredMateriasRef = useRef<MateriaGroup[]>([]);
  const unfilteredTreeRootsRef = useRef<HierarchyTreeNode[]>([]);
  const [toastMsg, setToastMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [savingManualId, setSavingManualId] = useState<string | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleQuickManualAnswer = useCallback(
    async (q: BancoQuestion, isCorrect: boolean) => {
      if (!user && isSupabaseConfigured) {
        onShowAuth();
        return;
      }
      if (isQuestaoAnulada(q) || !onAnswer) return;
      const qKey = String(q.id);
      if (savingManualId === qKey) return;
      setSavingManualId(qKey);
      try {
        const res = await onAnswer(
          q.id,
          isCorrect ? "Manual (Acerto)" : "Manual (Erro)",
          isCorrect,
          { outcome: isCorrect ? "acerto" : "erro" }
        );
        if (!res || res.ok !== false) {
          showToast(
            isCorrect
              ? `Questão #${q.id} registrada manualmente como Acertei.`
              : `Questão #${q.id} registrada manualmente como Errei.`
          );
        }
      } catch {
        showToast("Não foi possível registrar o resultado manual.", "error");
      } finally {
        setSavingManualId(null);
      }
    },
    [user, onShowAuth, onAnswer, savingManualId]
  );

  // Estado do Modal de Resolução (exatamente igual à Questão Ativa)
  const [modalQuestion, setModalQuestion] = useState<BancoQuestion | null>(null);
  const [modalQueue, setModalQueue] = useState<BancoQuestion[]>([]);
  const [modalIndex, setModalIndex] = useState(0);
  const [isSavingAnswer, setIsSavingAnswer] = useState(false);

  // Estado do Modal de Impressão de Cadernos e Casos (Banco de Questões)
  const [printModalData, setPrintModalData] = useState<{
    isOpen: boolean;
    questions: BancoQuestion[];
    title: string;
    subTitle: string;
  }>({
    isOpen: false,
    questions: [],
    title: "",
    subTitle: "",
  });

  const handlePrintCaderno = useCallback((cad: CadernoItem) => {
    setPrintModalData({
      isOpen: true,
      questions: cad.questoes,
      title: `CADERNO: ${cad.nome.toUpperCase()}`,
      subTitle: `Matéria: ${cad.materia} • ${cad.casos.length} caso(s) • ${cad.questoes.length} questões`,
    });
  }, []);

  const handlePrintCaso = useCallback((caso: CasoGroup) => {
    setPrintModalData({
      isOpen: true,
      questions: caso.questoes,
      title: `CASO: ${caso.nome.toUpperCase()}`,
      subTitle: `Caderno / Tópico • ${caso.questoes.length} questões selecionadas`,
    });
  }, []);

  const handlePrintNode = useCallback((node: HierarchyTreeNode) => {
    const allNodeQuestions: BancoQuestion[] = [...node.questoes];
    const visited = new Set<string>([node.id]);
    function collect(n: HierarchyTreeNode) {
      for (const child of n.filhos) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        allNodeQuestions.push(...child.questoes);
        collect(child);
      }
    }
    collect(node);

    setPrintModalData({
      isOpen: true,
      questions: allNodeQuestions,
      title: `PASTA: ${node.nome.toUpperCase()}`,
      subTitle: `Estrutura de Pastas do Banco • ${allNodeQuestions.length} questões`,
    });
  }, []);

  // ── 1. Carregar nós da hierarquia (organizacao_nos, sem limite de 1000 linhas) ──
  const carregarNos = useCallback(async () => {
    try {
      let res = await fetchAllSupabaseRows<OrgNodeDB>((from, to) =>
        supabasePublic
          .from("organizacao_nos")
          .select("*")
          .order("ordem", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      );

      if (res.error && supabase) {
        res = await fetchAllSupabaseRows<OrgNodeDB>((from, to) =>
          supabase
            .from("organizacao_nos")
            .select("*")
            .order("ordem", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to)
        );
      }

      if (!res.error) {
        const loaded = res.data;
        setDbNodes(loaded);
        onOrgNodesChanged?.(loaded);
      }
    } catch (e) {
      console.warn("Aviso ao buscar organizacao_nos:", e);
    }
  }, [onOrgNodesChanged]);

  useEffect(() => {
    if (initialOrgNodes && initialOrgNodes.length > 0) {
      setDbNodes((prev) => {
        if (prev.length === initialOrgNodes.length && prev[0]?.id === initialOrgNodes[0]?.id && prev[prev.length - 1]?.id === initialOrgNodes[initialOrgNodes.length - 1]?.id) {
          return prev;
        }
        return initialOrgNodes;
      });
    }
  }, [initialOrgNodes]);

  useEffect(() => {
    if (!initialOrgNodes || initialOrgNodes.length === 0) {
      void carregarNos();
    }
  }, [carregarNos, initialOrgNodes]);

  // Handlers de Administração de Questões e Casos
  const handleEditQuestao = useCallback((q: BancoQuestion) => {
    if (!isAdminState) return;
    setEditingQuestao(q);
  }, [isAdminState]);

  const handleEditSuccess = useCallback((updated: BancoQuestion) => {
    showToast("Questão atualizada com sucesso!");
    setModalQueue((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setModalQuestion((prev) => (prev && prev.id === updated.id ? updated : prev));
    if (onPatchQuestionsLocal) {
      onPatchQuestionsLocal([{ id: updated.id, patch: updated }]);
    } else if (onRefreshQuestions) {
      onRefreshQuestions();
    }
  }, [onPatchQuestionsLocal, onRefreshQuestions]);

  const handleToggleAjusteFromResolver = useCallback(
    async (question: BancoQuestion, nextAjuste: boolean): Promise<string | null> => {
      if (!isAdminState) return "Apenas administradores podem marcar Ajuste.";
      const ts = nextAjuste ? new Date().toISOString() : null;
      const err = await safeUpdateQuestoesByIds([question.id], {
        Ajuste: nextAjuste,
        Ajuste_em: ts,
      });
      if (err) return err;

      const patch: Partial<BancoQuestion> = {
        ajuste: nextAjuste,
        Ajuste: nextAjuste,
        ajuste_em: ts,
      };
      setModalQueue((prev) =>
        prev.map((item) => (String(item.id) === String(question.id) ? { ...item, ...patch } : item))
      );
      setModalQuestion((prev) =>
        prev && String(prev.id) === String(question.id) ? { ...prev, ...patch } : prev
      );
      if (onPatchQuestionsLocal) {
        onPatchQuestionsLocal([{ id: question.id, patch }]);
      } else if (onRefreshQuestions) {
        onRefreshQuestions();
      }
      showToast(nextAjuste ? "Questão marcada como Ajuste." : "Marcação de Ajuste removida.");
      return null;
    },
    [isAdminState, onPatchQuestionsLocal, onRefreshQuestions]
  );

  const effectiveDifficultyOverrides = userDifficulties ?? difficultyOverrides;

  const handleChangeDifficulty = useCallback(async (question: BancoQuestion, difficulty: string | null) => {
    if (!userId) {
      onShowAuth();
      return;
    }
    const questionId = String(question.id);

    if (onChangeUserDifficulty) {
      try {
        await onChangeUserDifficulty(question, difficulty);
        const nextDifficulty = difficulty ?? question.dificuldade;
        const updatedQuestion = { ...question, dificuldade: nextDifficulty };
        setModalQueue(queue => queue.map(item => String(item.id) === questionId ? updatedQuestion : item));
        setModalQuestion(current => current && String(current.id) === questionId ? updatedQuestion : current);
        showToast(
          difficulty
            ? `Sua dificuldade foi definida como ${difficulty}.`
            : "Marcação pessoal removida (usando padrão)."
        );
      } catch (error: any) {
        showToast(error?.message || "Não foi possível alterar a dificuldade.", "error");
        throw error;
      }
      return;
    }

    const previous = difficultyOverrides.get(questionId);
    setDifficultyOverrides(current => {
      const next = new Map(current);
      if (difficulty) next.set(questionId, difficulty);
      else next.delete(questionId);
      return next;
    });
    try {
      if (!difficulty) {
        const result = await supabase
          .from("questao_classificacoes")
          .delete()
          .eq("user_id", userId)
          .eq("questao_id", questionId);
        if (result.error) throw result.error;
      } else {
        const result = await supabase.from("questao_classificacoes").upsert({
          user_id: userId,
          questao_id: questionId,
          classificacao: difficulty,
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id,questao_id" });
        if (result.error) throw result.error;
      }
      const nextDifficulty = difficulty ?? question.dificuldade;
      const updatedQuestion = { ...question, dificuldade: nextDifficulty };
      setModalQueue(queue => queue.map(item => String(item.id) === questionId ? updatedQuestion : item));
      setModalQuestion(current => current && String(current.id) === questionId ? updatedQuestion : current);
      showToast(
        difficulty
          ? `Sua dificuldade foi definida como ${difficulty}.`
          : "Marcação pessoal removida (usando padrão)."
      );
    } catch (error: any) {
      setDifficultyOverrides(current => {
        const next = new Map(current);
        if (previous) next.set(questionId, previous);
        else next.delete(questionId);
        return next;
      });
      showToast(error?.message || "Não foi possível alterar a dificuldade.", "error");
      throw error;
    }
  }, [userId, onShowAuth, onChangeUserDifficulty, difficultyOverrides]);

  useEffect(() => {
    if (userDifficulties) return;
    let active = true;
    if (!userId) {
      setDifficultyOverrides(new Map());
      return;
    }
    (async () => {
      const { data, error } = await supabase.from("questao_classificacoes")
        .select("questao_id, classificacao").eq("user_id", userId);
      if (!active) return;
      if (error) {
        console.error("Erro ao carregar classificações pessoais:", error);
        return;
      }
      setDifficultyOverrides(new Map((data ?? []).map(row => [String(row.questao_id), String(row.classificacao)])));
    })();
    return () => { active = false; };
  }, [userId, userDifficulties]);

  const getQuestionWithCurrentDifficulty = useCallback((question: BancoQuestion) => {
    const override = effectiveDifficultyOverrides.get(String(question.id));
    return override ? { ...question, dificuldade: override } : question;
  }, [effectiveDifficultyOverrides]);

  const handleOpenMoveModal = useCallback((q: BancoQuestion) => {
    if (!isAdminState) return;
    const label = (q as any).ID_Qconcursos || (q as any).Ordem ? `Q${(q as any).ID_Qconcursos || (q as any).Ordem}` : `Questão #${q.id}`;
    setMovingQuestaoIds([q.id]);
    setMovingQuestaoLabel(label);
  }, [isAdminState]);

  const handleMoveSuccess = useCallback((targetNodeId: string, targetNodeName: string) => {
    setOrgOverrides(prev => {
      const next = new Map(prev);
      movingQuestaoIds.forEach(id => next.set(String(id), targetNodeId));
      return next;
    });
    showToast(`Questão movida para "${targetNodeName}" com sucesso!`);
    if (onPatchQuestionsLocal) {
      onPatchQuestionsLocal(
        movingQuestaoIds.map((id) => ({ id, patch: { organizacao_id: targetNodeId } }))
      );
    } else if (onRefreshQuestions) {
      onRefreshQuestions();
    }
  }, [movingQuestaoIds, onPatchQuestionsLocal, onRefreshQuestions]);

  const handleOpenRenameCaso = useCallback((casoId: string, currentNome: string) => {
    if (!isAdminState) return;
    setRenamingNode({ id: casoId, nome: currentNome });
  }, [isAdminState]);

  const handleRenameSuccess = useCallback((nodeId: string, newNome: string) => {
    showToast(`Pasta renomeada para "${newNome}" com sucesso!`);
    setDbNodes((prev) =>
      prev.map((n) => (String(n.id) === String(nodeId) ? { ...n, nome: newNome } : n))
    );
    onOrgNodesChanged?.(
      dbNodes.map((n) => (String(n.id) === String(nodeId) ? { ...n, nome: newNome } : n))
    );
    void carregarNos();
  }, [carregarNos, dbNodes, onOrgNodesChanged]);

  // Exclusão definitiva de questões em lotes seguros, limpando FKs (duvidas e historico_respostas)
  const deleteQuestionsPermanently = useCallback(async (qIds: (string | number)[]) => {
    if (!qIds || qIds.length === 0) return;
    const CHUNK_SIZE = 30; // Chunks seguros para URL e PostgREST
    for (let i = 0; i < qIds.length; i += CHUNK_SIZE) {
      const chunk = qIds.slice(i, i + CHUNK_SIZE);

      // 1. Limpa registros órfãos na tabela pública `duvidas`
      try {
        await supabase.from("duvidas").delete().in("questao_id", chunk);
      } catch (err) {
        console.warn("Aviso ao limpar duvidas associadas:", err);
      }

      // 2. Limpa registros órfãos na tabela pública `historico_respostas`
      try {
        await supabase.from("historico_respostas").delete().in("questao_id", chunk);
      } catch (err) {
        console.warn("Aviso ao limpar historico_respostas associado:", err);
      }

      // 3. Exclui da tabela `questoes`
      let resQ = await supabase.from("questoes").delete().in("id", chunk);
      if (resQ.error) {
        resQ = await supabasePublic.from("questoes").delete().in("id", chunk);
      }
      if (resQ.error) {
        console.error("Erro ao excluir questoes do banco:", resQ.error);
        throw new Error(`Falha ao excluir questões do banco: ${resQ.error.message}`);
      }
    }
  }, []);

  const handleDeleteQuestao = useCallback((q: BancoQuestion) => {
    if (!isAdminState) {
      showToast("Apenas administradores autorizados podem excluir questões.", "error");
      return;
    }
    setQuestionToDelete(q);
  }, [isAdminState]);

  const confirmDeleteSingleQuestion = useCallback(async () => {
    if (!questionToDelete) return;
    setDeletingSingleQuestion(true);
    try {
      await deleteQuestionsPermanently([questionToDelete.id]);
      showToast("Questão excluída com sucesso!");
      const deletedId = questionToDelete.id;
      setQuestionToDelete(null);
      if (onRemoveQuestionsLocal) onRemoveQuestionsLocal([deletedId]);
      else if (onRefreshQuestions) onRefreshQuestions();
    } catch (e: any) {
      console.error("Erro ao excluir questão:", e);
      showToast(e.message || "Erro ao excluir questão.", "error");
    } finally {
      setDeletingSingleQuestion(false);
    }
  }, [questionToDelete, deleteQuestionsPermanently, onRemoveQuestionsLocal, onRefreshQuestions]);

  // Exclusão recursiva de nós em organizacao_nos (folhas primeiro para não violar parent_id_fkey)
  const deleteOrgNodeHierarchy = useCallback(async (rootNodeId: string, deleteLinkedQuestions = true) => {
    if (!rootNodeId || rootNodeId.startsWith("cad_virt_") || rootNodeId.startsWith("caso_virt_") || rootNodeId.startsWith("root_virt_")) {
      return;
    }

    // Busca nós atuais de organizacao_nos para garantir hierarquia fresca
    let allNodes: { id: string | number; parent_id?: string | number | null }[] = [];
    try {
      const res = await fetchAllSupabaseRows<{ id: string | number; parent_id?: string | number | null }>((from, to) =>
        supabase
          .from("organizacao_nos")
          .select("id, parent_id")
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (!res.error && res.data.length > 0) allNodes = res.data;
    } catch (_) {
      allNodes = dbNodes;
    }
    if (!allNodes || allNodes.length === 0) allNodes = dbNodes;

    // Mapa de pai -> filhos
    const childrenMap = new Map<string, string[]>();
    allNodes.forEach(n => {
      if (n.parent_id) {
        const pid = String(n.parent_id);
        if (!childrenMap.has(pid)) childrenMap.set(pid, []);
        childrenMap.get(pid)!.push(String(n.id));
      }
    });

    // Coleta pós-ordem (folhas primeiro, depois pais, até o rootNodeId)
    const orderedIds: string[] = [];
    const visited = new Set<string>();

    function traversePostOrder(currId: string) {
      if (visited.has(currId)) return;
      visited.add(currId);
      const kids = childrenMap.get(currId) || [];
      for (const kid of kids) {
        traversePostOrder(kid);
      }
      orderedIds.push(currId);
    }

    traversePostOrder(rootNodeId);

    // 1. Trata questões vinculadas a qualquer um desses nós em `questoes.organizacao_id`
    try {
      const { data: linkedQuestions } = await supabase
        .from("questoes")
        .select("id")
        .in("organizacao_id", orderedIds);
      if (linkedQuestions && linkedQuestions.length > 0) {
        if (deleteLinkedQuestions) {
          await deleteQuestionsPermanently(linkedQuestions.map(q => q.id));
        } else {
          let unlinkRes = await supabase
            .from("questoes")
            .update({ organizacao_id: null })
            .in("organizacao_id", orderedIds);
          if (unlinkRes.error) {
            unlinkRes = await supabasePublic
              .from("questoes")
              .update({ organizacao_id: null })
              .in("organizacao_id", orderedIds);
          }
          if (unlinkRes.error) {
            throw new Error(`Falha ao desvincular questões: ${unlinkRes.error.message}`);
          }
        }
      }
    } catch (err) {
      if (!deleteLinkedQuestions) throw err;
      console.warn("Aviso ao buscar questões associadas aos nós:", err);
    }

    // 2. Deleta os nós de organizacao_nos em ordem estrita de folhas primeiro
    for (const nodeId of orderedIds) {
      let res = await supabase.from("organizacao_nos").delete().eq("id", nodeId);
      if (res.error) {
        res = await supabasePublic.from("organizacao_nos").delete().eq("id", nodeId);
      }
      if (res.error) {
        console.error(`Erro ao excluir nó ${nodeId}:`, res.error);
        throw new Error(`Erro ao excluir nó: ${res.error.message} (code: ${res.error.code})`);
      }
    }
  }, [dbNodes, deleteQuestionsPermanently]);

  const handleDeleteCaso = useCallback((casoId: string, casoNome: string, questoes?: BancoQuestion[]) => {
    if (!isAdminState) {
      showToast("Apenas administradores autorizados podem excluir casos.", "error");
      return;
    }
    setDeleteTarget({
      kind: "subcaso",
      id: casoId,
      nome: casoNome,
      questoes: questoes || [],
    });
  }, [isAdminState]);

  const handleDeleteCaderno = useCallback((caderno: CadernoItem) => {
    if (!isAdminState) {
      showToast("Apenas administradores autorizados podem excluir cadernos.", "error");
      return;
    }
    const fullCaderno = unfilteredCadernosRef.current.find(c => c.id === caderno.id) || caderno;
    setDeleteTarget({
      kind: "caderno",
      id: fullCaderno.id,
      nome: fullCaderno.nome,
      materia: fullCaderno.materia,
      subcasosCount: fullCaderno.casos.length,
      questoes: fullCaderno.questoes,
    });
  }, [isAdminState]);

  const handleDeleteDisciplina = useCallback((mat: MateriaGroup) => {
    if (!isAdminState) {
      showToast("Apenas administradores autorizados podem excluir disciplinas.", "error");
      return;
    }
    const fullMat = unfilteredMateriasRef.current.find(m => m.id === mat.id) || mat;
    const rootNode = unfilteredTreeRootsRef.current.find(r => r.id === mat.id);
    const allQuestions: BancoQuestion[] = [];
    if (rootNode) {
      const visited = new Set<string>();
      const collect = (n: HierarchyTreeNode) => {
        if (visited.has(n.id)) return;
        visited.add(n.id);
        allQuestions.push(...n.questoes);
        for (const f of n.filhos) collect(f);
      };
      collect(rootNode);
    } else {
      fullMat.cadernos.forEach(c => allQuestions.push(...c.questoes));
    }

    setDeleteTarget({
      kind: "disciplina",
      id: fullMat.id,
      nome: fullMat.nome,
      cadernosCount: fullMat.cadernos.length,
      questoes: allQuestions,
    });
  }, [isAdminState]);

  const handleConfirmDeleteTarget = useCallback(async (target: DeleteTargetNode, deleteQuestions: boolean) => {
    if (!isAdminState) {
      throw new Error("Apenas administradores autorizados podem excluir.");
    }

    const qCount = target.questoes.length;
    const isVirtual =
      target.id.startsWith("cad_virt_") ||
      target.id.startsWith("caso_virt_") ||
      target.id.startsWith("root_virt_");

    if (deleteQuestions && qCount > 0) {
      await deleteQuestionsPermanently(target.questoes.map(q => q.id));
    }

    if (!isVirtual) {
      await deleteOrgNodeHierarchy(target.id, deleteQuestions);
    }

    if (selectedCadernoId === target.id || target.kind === "disciplina") {
      setSelectedCadernoId(null);
    }
    if (target.kind === "disciplina" && materiaFiltro === target.nome) {
      setMateriaFiltro("Todas");
    }

    const label =
      target.kind === "disciplina"
        ? "Disciplina"
        : target.kind === "caderno"
        ? "Caderno"
        : target.kind === "subcaso"
        ? "Subcaso"
        : "Pasta";

    showToast(
      deleteQuestions
        ? `${label} "${target.nome}" e questões removidos!`
        : `${label} "${target.nome}" excluído(a)!`
    );
    await carregarNos();
    if (deleteQuestions && qCount > 0 && onRemoveQuestionsLocal) {
      onRemoveQuestionsLocal(target.questoes.map(q => q.id));
    } else if (!deleteQuestions && qCount > 0 && onPatchQuestionsLocal) {
      onPatchQuestionsLocal(target.questoes.map(q => ({ id: q.id, patch: { organizacao_id: undefined } })));
    } else if (onRefreshQuestions) {
      onRefreshQuestions();
    }
  }, [isAdminState, selectedCadernoId, materiaFiltro, deleteQuestionsPermanently, deleteOrgNodeHierarchy, carregarNos, onRemoveQuestionsLocal, onPatchQuestionsLocal, onRefreshQuestions]);

  // Verifica se candidateId é descendente de ancestorId para impedir ciclos na árvore
  const isNodeDescendant = useCallback((ancestorId: string, candidateId: string): boolean => {
    if (ancestorId === candidateId) return true;
    const parentMap = new Map<string, string | null>();
    dbNodes.forEach(n => parentMap.set(String(n.id), n.parent_id ? String(n.parent_id) : null));
    let curr: string | null | undefined = candidateId;
    const visited = new Set<string>();
    while (curr && !visited.has(curr)) {
      if (curr === ancestorId) return true;
      visited.add(curr);
      curr = parentMap.get(curr);
    }
    return false;
  }, [dbNodes]);

  // ── Mover subcaso de um caderno para outro (com suporte a subcasos virtuais e fallback RLS) ──
  const handleConfirmMoveSubcaso = useCallback(async (
    subcaso: SubcasoToMove,
    targetCadernoId: string,
    targetCadernoNome: string
  ) => {
    if (!isAdminState) {
      throw new Error("Apenas administradores podem mover subcasos.");
    }

    const insertOrgNode = async (payload: { nome: string; parent_id: string | null; tipo: string; ordem: number }) => {
      let res = await (supabasePublic.from("organizacao_nos") as any)
        .insert(payload)
        .select("id")
        .single();
      if (res.error && supabase) {
        res = await (supabase.from("organizacao_nos") as any)
          .insert(payload)
          .select("id")
          .single();
      }
      if (res.error || !res.data?.id) {
        throw new Error(res.error?.message || "Não foi possível criar a pasta de destino.");
      }
      return String(res.data.id);
    };

    let realTargetCadernoId = targetCadernoId;
    if (targetCadernoId.startsWith("cad_virt_")) {
      // Materializa o caderno virtual (e sua matéria raiz virtual, se necessário) usando o nome exato da matéria
      const parentMat = unfilteredMateriasRef.current.find(m =>
        m.cadernos.some(c => c.id === targetCadernoId)
      );
      const targetMatName = parentMat?.nome || "Geral";
      const existingRoot = dbNodes.find(
        n => !n.parent_id && n.nome.trim().toLowerCase() === targetMatName.trim().toLowerCase()
      );
      const parentMatId = existingRoot
        ? String(existingRoot.id)
        : await insertOrgNode({ nome: targetMatName, parent_id: null, tipo: "materia", ordem: 0 });
      realTargetCadernoId = await insertOrgNode({
        nome: targetCadernoNome,
        parent_id: parentMatId,
        tipo: "caderno",
        ordem: 0,
      });
    }

    const isVirtualOrDirect =
      subcaso.id.startsWith("caso_virt_") || subcaso.id === subcaso.cadernoId;

    if (isVirtualOrDirect) {
      const newSubcasoId = await insertOrgNode({
        nome: subcaso.nome,
        parent_id: realTargetCadernoId,
        tipo: "caso",
        ordem: 0,
      });

      if (subcaso.questoes.length > 0) {
        const qIds = subcaso.questoes.map(q => Number(q.id) || q.id);
        let qRes = await supabase
          .from("questoes")
          .update({ organizacao_id: newSubcasoId })
          .in("id", qIds);
        if (qRes.error) {
          qRes = await supabasePublic
            .from("questoes")
            .update({ organizacao_id: newSubcasoId })
            .in("id", qIds);
        }
        if (qRes.error) throw new Error(qRes.error.message);
      }
    } else {
      if (isNodeDescendant(subcaso.id, realTargetCadernoId)) {
        throw new Error("Não é possível mover um subcaso para dentro de si mesmo ou de uma subpasta dele.");
      }

      let res = await supabase
        .from("organizacao_nos")
        .update({ parent_id: realTargetCadernoId })
        .eq("id", subcaso.id);
      if (res.error) {
        res = await supabasePublic
          .from("organizacao_nos")
          .update({ parent_id: realTargetCadernoId })
          .eq("id", subcaso.id);
      }
      if (res.error) throw new Error(res.error.message);
    }

    showToast(`Subcaso "${subcaso.nome}" movido para "${targetCadernoNome}"!`);
    await carregarNos();
    if (onRefreshQuestions) onRefreshQuestions();
  }, [isAdminState, dbNodes, isNodeDescendant, carregarNos, onRefreshQuestions]);

  // ── Drag & Drop de pastas/subcasos na visão em Árvore ──
  const handleDropNodeToParent = useCallback(async (draggedNodeId: string, targetParentId: string) => {
    if (!isAdminState) return;
    if (
      draggedNodeId.startsWith("cad_virt_") ||
      draggedNodeId.startsWith("caso_virt_") ||
      draggedNodeId.startsWith("root_virt_") ||
      targetParentId.startsWith("cad_virt_") ||
      targetParentId.startsWith("caso_virt_") ||
      targetParentId.startsWith("root_virt_")
    ) {
      showToast("Pastas automáticas devem ser movidas pelo botão Mover.", "error");
      return;
    }
    if (isNodeDescendant(draggedNodeId, targetParentId)) {
      showToast("Não é possível mover uma pasta para dentro dela mesma.", "error");
      return;
    }
    try {
      let res = await supabase
        .from("organizacao_nos")
        .update({ parent_id: targetParentId })
        .eq("id", draggedNodeId);
      if (res.error) {
        res = await supabasePublic
          .from("organizacao_nos")
          .update({ parent_id: targetParentId })
          .eq("id", draggedNodeId);
      }
      if (res.error) throw res.error;
      const movedName = dbNodes.find(n => String(n.id) === draggedNodeId)?.nome || "Pasta";
      const targetName = dbNodes.find(n => String(n.id) === targetParentId)?.nome || "Destino";
      showToast(`"${movedName}" movido para "${targetName}"!`);
      await carregarNos();
      if (onRefreshQuestions) onRefreshQuestions();
    } catch (e: any) {
      showToast(e?.message || "Erro ao mover pasta.", "error");
    }
  }, [isAdminState, dbNodes, isNodeDescendant, carregarNos, onRefreshQuestions]);

  const questionMatchesFilters = useCallback(
    (q: BancoQuestion) => {
      if (!matchesPlataforma(q, plataformaFiltro)) return false;

      if (bancaFiltro !== "Todas") {
        const qBanca = String((q as any).Banca || (q as any).banca || "").trim();
        if (qBanca !== bancaFiltro) return false;
      }

      if (statusFiltro === "erros") {
        const st = userAnswers[String(q.id)];
        if (!st || st.isCorrect || st.outcome === "nao_sei") return false;
      } else if (statusFiltro === "mais_erros") {
        const st = userAnswers[String(q.id)];
        if (!st || (st.errorCount || 0) <= 0) return false;
      } else if (statusFiltro === "nao_sei") {
        const st = userAnswers[String(q.id)];
        if (!st || st.outcome !== "nao_sei") return false;
      } else if (statusFiltro === "nao_feitas") {
        if (userAnswers[String(q.id)]) return false;
      } else if (statusFiltro === "duvidas") {
        if (!duvidas.has(String(q.id))) return false;
      }

      if (dificuldadeFiltro !== "Todas") {
        const st = userAnswers[String(q.id)];
        const personal = normalizeDifficultyLabel(st?.lastClassification) || effectiveDifficultyOverrides.get(String(q.id));
        if (dificuldadeFiltro === "personalizadas") {
          if (!personal) return false;
        } else {
          const effective = normalizeDifficultyLabel(personal || q.dificuldade);
          if (!effective || effective.toLowerCase() !== dificuldadeFiltro.toLowerCase()) {
            return false;
          }
        }
      }

      return true;
    },
    [plataformaFiltro, bancaFiltro, statusFiltro, dificuldadeFiltro, effectiveDifficultyOverrides, userAnswers, duvidas]
  );

const USER_DIFFICULTY_RANK: Record<string, number> = {
  'fácil': 1,
  'facil': 1,
  'média': 2,
  'media': 2,
  'difícil': 3,
  'dificil': 3,
  'ultrahard': 4,
  'atenção': 5,
  'atencao': 5,
  'lacuna': 6,
  'treinar': 7,
  'dominada': 8,
  'bônus': 9,
  'bonus': 9,
};

function getQuestionDifficultyRank(q: BancoQuestion, diffOverrides: Map<string, string>): number {
  const override = diffOverrides.get(String(q.id));
  const raw = override || q.dificuldade || '';
  const normalized = normalizeDifficultyLabel(raw) || raw;
  const lower = normalized.toLowerCase().trim();
  return USER_DIFFICULTY_RANK[lower] ?? 50;
}

function getCorrectnessPriority(qId: string, answersMap: Record<string, QuestionStats>): number {
  const st = answersMap[qId];
  if (!st) return 2; // Pendente
  if (st.isCorrect === false || (st.errorCount || 0) > 0) return 1; // Errou
  return 3; // Acertou
}

  // ── 2. Montar Estrutura Hierárquica em Árvore Completa (com proteção anti-ciclo e cache separado) ──
  const buildHierarchyFromQuestions = useCallback(
    (sourceQuestions: BancoQuestion[], sortByErrors: boolean, answersMap: Record<string, QuestionStats>) => {
      const sortList = (list: BancoQuestion[]) => {
        return [...list].sort((a, b) => {
          // 1. Dificuldade colocada pelo usuário
          const rankA = getQuestionDifficultyRank(a, effectiveDifficultyOverrides);
          const rankB = getQuestionDifficultyRank(b, effectiveDifficultyOverrides);
          if (rankA !== rankB) return rankA - rankB;

          // 2. Dentro das ordenações pelo que acertou ou errou (Errou -> Pendente -> Acertou)
          const prioA = getCorrectnessPriority(String(a.id), answersMap);
          const prioB = getCorrectnessPriority(String(b.id), answersMap);
          if (prioA !== prioB) return prioA - prioB;

          // 3. Ordem por número/ordem padrão
          return compareQuestoesByOrdem(a, b);
        });
      };

      const nodeMap = new Map<string, HierarchyTreeNode>();
      dbNodes.forEach(n => {
        const idStr = String(n.id);
        const parentStr = n.parent_id ? String(n.parent_id) : null;
        nodeMap.set(idStr, {
          id: idStr,
          nome: n.nome.trim(),
          parent_id: parentStr && parentStr !== idStr ? parentStr : null,
          tipo: n.tipo,
          ordem: n.ordem ?? 0,
          filhos: [],
          questoes: [],
          totalDescendentesQuestoes: 0,
        });
      });

      const roots: HierarchyTreeNode[] = [];
      const rootByLower = new Map<string, HierarchyTreeNode>();
      const attachedIds = new Set<string>();

      nodeMap.forEach(node => {
        if (node.parent_id && nodeMap.has(node.parent_id)) {
          nodeMap.get(node.parent_id)!.filhos.push(node);
        } else {
          roots.push(node);
          attachedIds.add(node.id);
          const key = node.nome.toLowerCase();
          if (!rootByLower.has(key)) rootByLower.set(key, node);
        }
      });

      // Quebra eventuais ciclos desconexos em organizacao_nos promovendo o primeiro nó do ciclo para raiz
      nodeMap.forEach(node => {
        if (attachedIds.has(node.id)) return;
        let curr: string | null = node.parent_id;
        const seen = new Set<string>([node.id]);
        let reachesRoot = false;
        while (curr && nodeMap.has(curr)) {
          if (attachedIds.has(curr)) {
            reachesRoot = true;
            break;
          }
          if (seen.has(curr)) break;
          seen.add(curr);
          curr = nodeMap.get(curr)!.parent_id;
        }
        if (!reachesRoot) {
          node.parent_id = null;
          roots.push(node);
          attachedIds.add(node.id);
        }
      });

      const sortChildren = (node: HierarchyTreeNode, visited = new Set<string>()) => {
        if (visited.has(node.id)) return;
        visited.add(node.id);
        node.filhos = node.filhos.filter(child => !visited.has(child.id));
        node.filhos.sort((a, b) => {
          const orderA = a.ordem && a.ordem > 0 ? a.ordem : Number.MAX_SAFE_INTEGER;
          const orderB = b.ordem && b.ordem > 0 ? b.ordem : Number.MAX_SAFE_INTEGER;
          return orderA - orderB || a.nome.localeCompare(b.nome, "pt-BR");
        });
        node.filhos.forEach(child => sortChildren(child, visited));
      };
      const sortVisited = new Set<string>();
      roots.forEach(r => sortChildren(r, sortVisited));

      const unlinkedQuestions: BancoQuestion[] = [];
      sourceQuestions.forEach(q => {
        const effectiveOrgId = orgOverrides.get(String(q.id)) || (q as any).organizacao_id;
        if (effectiveOrgId && nodeMap.has(String(effectiveOrgId))) {
          nodeMap.get(String(effectiveOrgId))!.questoes.push(q);
        } else {
          unlinkedQuestions.push(q);
        }
      });

      const cadByRootAndLower = new Map<string, Map<string, HierarchyTreeNode>>();
      const casoByCadAndLower = new Map<string, Map<string, HierarchyTreeNode>>();

      const getCadMap = (root: HierarchyTreeNode) => {
        let m = cadByRootAndLower.get(root.id);
        if (!m) {
          m = new Map();
          for (const f of root.filhos) {
            const k = f.nome.toLowerCase();
            if (!m.has(k)) m.set(k, f);
          }
          cadByRootAndLower.set(root.id, m);
        }
        return m;
      };

      const getCasoMap = (cad: HierarchyTreeNode) => {
        let m = casoByCadAndLower.get(cad.id);
        if (!m) {
          m = new Map();
          for (const f of cad.filhos) {
            const k = f.nome.toLowerCase();
            if (!m.has(k)) m.set(k, f);
          }
          casoByCadAndLower.set(cad.id, m);
        }
        return m;
      };

      unlinkedQuestions.forEach(q => {
        const matName = (q.materia || (q as any).Disciplina || "Conhecimentos Bancários").trim();
        const matLower = matName.toLowerCase();
        let root = rootByLower.get(matLower);
        if (!root) {
          root = {
            id: `root_virt_${matLower}`,
            nome: matName,
            parent_id: null,
            tipo: "materia",
            ordem: 0,
            filhos: [],
            questoes: [],
            totalDescendentesQuestoes: 0,
          };
          roots.push(root);
          nodeMap.set(root.id, root);
          rootByLower.set(matLower, root);
        }

        const cadName = ((q as any).topico || (q as any)["Tópico"] || q.tema || (q as any).PROVA || "Geral").trim();
        const cadLower = cadName.toLowerCase();
        const cadMap = getCadMap(root);
        let cad = cadMap.get(cadLower);
        if (!cad) {
          cad = {
            id: `cad_virt_${root.id}_${cadLower}`,
            nome: cadName,
            parent_id: root.id,
            tipo: "caderno",
            ordem: 0,
            filhos: [],
            questoes: [],
            totalDescendentesQuestoes: 0,
          };
          root.filhos.push(cad);
          nodeMap.set(cad.id, cad);
          cadMap.set(cadLower, cad);
        }

        const casoName = ((q as any).assunto || (q as any)["Assunto"] || (q as any)["Pergunta problema"] || "Geral").trim();
        const casoLower = casoName.toLowerCase();
        const casoMap = getCasoMap(cad);
        let caso = casoMap.get(casoLower);
        if (!caso) {
          caso = {
            id: `caso_virt_${cad.id}_${casoLower}`,
            nome: casoName,
            parent_id: cad.id,
            tipo: "caso",
            ordem: 0,
            filhos: [],
            questoes: [],
            totalDescendentesQuestoes: 0,
          };
          cad.filhos.push(caso);
          nodeMap.set(caso.id, caso);
          casoMap.set(casoLower, caso);
        }

        caso.questoes.push(q);
      });

      const countVisited = new Set<string>();
      const sortAndCount = (node: HierarchyTreeNode, filterEmpty: boolean): number => {
        if (countVisited.has(node.id)) return 0;
        countVisited.add(node.id);
        node.questoes = sortList(node.questoes);
        let total = node.questoes.length;
        if (filterEmpty) {
          node.filhos = node.filhos.filter(child => sortAndCount(child, true) > 0);
          total = node.questoes.length + node.filhos.reduce((acc, c) => acc + c.questoes.length + c.totalDescendentesQuestoes, 0);
        } else {
          for (const child of node.filhos) {
            total += sortAndCount(child, false);
          }
        }
        node.totalDescendentesQuestoes = total - node.questoes.length;
        return total;
      };

      const filterEmpty = sourceQuestions.length < questions.length;
      const finalRoots = filterEmpty
        ? roots.filter(r => sortAndCount(r, true) > 0)
        : (roots.forEach(r => sortAndCount(r, false)), roots);

      const materiasList: MateriaGroup[] = [];
      const cadernosList: CadernoItem[] = [];

      finalRoots.forEach(root => {
        const cadList: CadernoItem[] = [];

        root.filhos.forEach(cadNode => {
          const casosList: CasoGroup[] = [];
          const cadAllQuestions: BancoQuestion[] = [...cadNode.questoes];

          if (cadNode.filhos.length > 0) {
            cadNode.filhos.forEach(casoNode => {
              const casoAllQuestions: BancoQuestion[] = [...casoNode.questoes];
              const subVisited = new Set<string>([casoNode.id]);
              function collectSubQuestions(n: HierarchyTreeNode) {
                for (const sub of n.filhos) {
                  if (subVisited.has(sub.id)) continue;
                  subVisited.add(sub.id);
                  casoAllQuestions.push(...sub.questoes);
                  collectSubQuestions(sub);
                }
              }
              collectSubQuestions(casoNode);

              const sortedCasoQs = sortList(casoAllQuestions);
              casosList.push({
                id: casoNode.id,
                nome: casoNode.nome,
                questoes: sortedCasoQs,
              });
              cadAllQuestions.push(...sortedCasoQs);
            });
          } else {
            casosList.push({
              id: cadNode.id,
              nome: cadNode.nome,
              questoes: sortList(cadNode.questoes),
            });
          }

          casosList.sort((a, b) => {
            const nodeA = nodeMap.get(a.id);
            const nodeB = nodeMap.get(b.id);
            const orderA = nodeA?.ordem && nodeA.ordem > 0 ? nodeA.ordem : Number.MAX_SAFE_INTEGER;
            const orderB = nodeB?.ordem && nodeB.ordem > 0 ? nodeB.ordem : Number.MAX_SAFE_INTEGER;
            return orderA - orderB || a.nome.localeCompare(b.nome, "pt-BR");
          });

          const cadItem: CadernoItem = {
            id: cadNode.id,
            nome: cadNode.nome,
            materia: root.nome,
            casos: casosList,
            questoes: sortList(cadAllQuestions),
          };

          cadList.push(cadItem);
          cadernosList.push(cadItem);
        });

        cadList.sort((a, b) => {
          const nodeA = nodeMap.get(a.id);
          const nodeB = nodeMap.get(b.id);
          const orderA = nodeA?.ordem && nodeA.ordem > 0 ? nodeA.ordem : Number.MAX_SAFE_INTEGER;
          const orderB = nodeB?.ordem && nodeB.ordem > 0 ? nodeB.ordem : Number.MAX_SAFE_INTEGER;
          return orderA - orderB || a.nome.localeCompare(b.nome, "pt-BR");
        });

        materiasList.push({
          id: root.id,
          nome: root.nome,
          icone: getMateriaIcon(root.nome),
          cadernos: cadList,
          totalQuestoes: root.questoes.length + root.totalDescendentesQuestoes,
        });
      });

      materiasList.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      cadernosList.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

      return { finalRoots, materiasList, cadernosList };
    },
    [dbNodes, orgOverrides, questions.length]
  );

  // Árvore completa cacheada independentemente de respostas/filtros de usuário
  const rawTreeData = useMemo(() => {
    const rawTree = buildHierarchyFromQuestions(questions, false, userAnswers);
    const options: {
      id: string;
      nome: string;
      nivel: string;
      nodeNome: string;
      parentId: string | null;
      tipo: string;
    }[] = [];
    const pushNodeOptions = (node: HierarchyTreeNode, depth: number, pathPrefix: string) => {
      const displayPath = pathPrefix ? `${pathPrefix} → ${node.nome}` : node.nome;
      const nivel =
        depth === 0
          ? "🏛️ [Matéria Raiz]"
          : depth === 1
          ? "  📁 [Subpasta / Caderno]"
          : depth === 2
          ? "    📄 [Caso Folha]"
          : `${"  ".repeat(depth)}📂 [Subpasta]`;
      options.push({
        id: node.id,
        nome: displayPath,
        nivel,
        nodeNome: node.nome,
        parentId: node.parent_id,
        tipo: node.tipo || (depth === 0 ? "materia" : depth === 1 ? "caderno" : "caso"),
      });
      node.filhos.forEach((child) => pushNodeOptions(child, depth + 1, displayPath));
    };
    rawTree.finalRoots.forEach((rn) => pushNodeOptions(rn, 0, ""));
    return { rawTree, parentOptions: options };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbNodes, questions, orgOverrides]);

  const filteredTree = useMemo(() => {
    const hasActiveQuestionFilter =
      plataformaFiltro !== "todas" ||
      bancaFiltro !== "Todas" ||
      statusFiltro !== "todas" ||
      dificuldadeFiltro !== "Todas";
    if (!hasActiveQuestionFilter) {
      return rawTreeData.rawTree;
    }
    const matched = questions.filter(questionMatchesFilters);
    return buildHierarchyFromQuestions(matched, statusFiltro === "mais_erros", userAnswers);
  }, [rawTreeData.rawTree, plataformaFiltro, bancaFiltro, statusFiltro, dificuldadeFiltro, questions, questionMatchesFilters, buildHierarchyFromQuestions, userAnswers]);

  const treeRoots = filteredTree.finalRoots;
  const unfilteredTreeRoots = rawTreeData.rawTree.finalRoots;
  const materiasAgrupadas = filteredTree.materiasList;
  const unfilteredMaterias = rawTreeData.rawTree.materiasList;
  const todosCadernos = filteredTree.cadernosList;
  const unfilteredCadernos = rawTreeData.rawTree.cadernosList;
  const parentOptions = rawTreeData.parentOptions;

  useEffect(() => {
    unfilteredCadernosRef.current = unfilteredCadernos;
    unfilteredMateriasRef.current = unfilteredMaterias;
    unfilteredTreeRootsRef.current = unfilteredTreeRoots;
  }, [unfilteredCadernos, unfilteredMaterias, unfilteredTreeRoots]);

  const selectedCaderno = useMemo(() => {
    if (!selectedCadernoId) return null;
    return unfilteredCadernos.find(c => c.id === selectedCadernoId) || null;
  }, [selectedCadernoId, unfilteredCadernos]);

  // Lista de matérias, bancas e contagens por plataforma
  const materiasDisponiveis = useMemo(() => {
    return materiasAgrupadas.map(m => m.nome);
  }, [materiasAgrupadas]);

  const bancasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    questions.forEach(q => {
      const b = String((q as any).Banca || (q as any).banca || "").trim();
      if (b) set.add(b);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [questions]);

  const platformCounts = useMemo(() => {
    let qc = 0;
    let gran = 0;
    let tec = 0;
    questions.forEach(q => {
      const { idq, idg, idtec } = getQuestionIds(q);
      if (idq) qc++;
      if (idg) gran++;
      if (idtec) tec++;
    });
    return { todas: questions.length, qc, gran, tec };
  }, [questions]);

  const allErrorQueue = useMemo(() => {
    return sortQuestoesByOrdem(
      questions.filter(q => {
        const st = userAnswers[String(q.id)];
        if (!st || st.isCorrect) return false;
        if (!matchesPlataforma(q, plataformaFiltro)) return false;
        if (bancaFiltro !== "Todas") {
          const qb = String((q as any).Banca || (q as any).banca || "").trim();
          if (qb !== bancaFiltro) return false;
        }
        return true;
      })
    );
  }, [questions, userAnswers, plataformaFiltro, bancaFiltro]);

  // Estatísticas globais do usuário
  const { acertadasCount, erradasCount, duvidasCount, respondidasTotal, taxaAcertoGlobal } = useMemo(() => {
    let a = 0;
    let e = 0;
    for (const st of Object.values(userAnswers)) {
      if (st.isCorrect) a++;
      else e++;
    }
    const d = duvidas.size;
    const total = a + e;
    const taxa = total > 0 ? Math.round((a / total) * 100) : 0;
    return {
      acertadasCount: a,
      erradasCount: e,
      duvidasCount: d,
      respondidasTotal: total,
      taxaAcertoGlobal: taxa,
    };
  }, [userAnswers, duvidas]);

  // Pré-computa estatísticas de matérias e cadernos com useMemo para performance fluida 60FPS
  const { materiasStats, cadernosStats } = useMemo(() => {
    const mStats = new Map<string, { acertos: number; erros: number; duvidas: number; pct: number | null }>();
    const cStats = new Map<string, { acertos: number; erros: number; duvidas: number; pct: number | null }>();

    materiasAgrupadas.forEach((mat) => {
      let mAcertos = 0;
      let mErros = 0;
      let mDuvidas = 0;

      mat.cadernos.forEach((cad) => {
        let cAcertos = 0;
        let cErros = 0;
        let cDuvidas = 0;

        cad.questoes.forEach((q) => {
          const st = userAnswers[String(q.id)];
          if (st) {
            if (st.isCorrect) { cAcertos++; mAcertos++; }
            else { cErros++; mErros++; }
          }
          if (duvidas.has(String(q.id))) { cDuvidas++; mDuvidas++; }
        });

        const cResp = cAcertos + cErros;
        cStats.set(cad.id, {
          acertos: cAcertos,
          erros: cErros,
          duvidas: cDuvidas,
          pct: cResp > 0 ? Math.round((cAcertos / cResp) * 100) : null,
        });
      });

      const mResp = mAcertos + mErros;
      mStats.set(mat.id, {
        acertos: mAcertos,
        erros: mErros,
        duvidas: mDuvidas,
        pct: mResp > 0 ? Math.round((mAcertos / mResp) * 100) : null,
      });
    });

    return { materiasStats: mStats, cadernosStats: cStats };
  }, [materiasAgrupadas, userAnswers, duvidas]);

  // ── Drag & Drop: Mover questão para novo nó ──
  const handleDropQuestion = async (questaoId: string, targetNodeId: string) => {
    if (!questaoId || !targetNodeId) return;

    // Atualiza estado local imediatamente (otimista)
    setOrgOverrides(prev => {
      const next = new Map(prev);
      next.set(String(questaoId), targetNodeId);
      return next;
    });

    // Se o targetNodeId for um UUID real, persiste na coluna questoes.organizacao_id
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetNodeId)) {
      try {
        await supabasePublic
          .from("questoes")
          .update({ organizacao_id: targetNodeId })
          .eq("id", Number(questaoId) || questaoId);
      } catch (e) {
        console.warn("Aviso ao persistir organizacao_id no banco:", e);
      }
    }
  };

  const handleReorderCadernos = useCallback(async (materiaId: string, cadernoId: string, targetCadernoId: string) => {
    if (!isAdminState) return;
    const siblings = dbNodes
      .filter(node => node.parent_id === materiaId)
      .sort((a, b) => {
        const orderA = a.ordem && a.ordem > 0 ? a.ordem : Number.MAX_SAFE_INTEGER;
        const orderB = b.ordem && b.ordem > 0 ? b.ordem : Number.MAX_SAFE_INTEGER;
        return orderA - orderB || a.nome.localeCompare(b.nome, "pt-BR");
      });
    const index = siblings.findIndex(node => node.id === cadernoId);
    const targetIndex = siblings.findIndex(node => node.id === targetCadernoId);
    if (index < 0 || targetIndex < 0 || index === targetIndex) return;

    const [moved] = siblings.splice(index, 1);
    siblings.splice(targetIndex, 0, moved);
    const ordered = siblings.map((node, position) => ({ ...node, ordem: position + 1 }));
    const orderedIds = new Set(ordered.map(node => node.id));
    setDbNodes(current => [...current.filter(node => !orderedIds.has(node.id)), ...ordered]);

    const results = await Promise.all(ordered.map(node =>
      supabase.from("organizacao_nos").update({ ordem: node.ordem }).eq("id", node.id)
    ));
    const failed = results.find(result => result.error);
    if (failed?.error) {
      showToast("Não foi possível salvar a ordem dos cadernos.", "error");
      await carregarNos();
      return;
    }
    showToast("Ordem dos cadernos salva.");
  }, [dbNodes, isAdminState, carregarNos]);

  // Manipulador de abertura de questão em modal QuestionResolver
  const handleOpenQuestionInModal = useCallback((q: BancoQuestion, queue: BancoQuestion[]) => {
    if (!user) {
      onShowAuth();
      return;
    }
    const personalizedQueue = queue.map(getQuestionWithCurrentDifficulty);
    const idx = personalizedQueue.findIndex(item => String(item.id) === String(q.id));
    setModalQueue(personalizedQueue);
    setModalIndex(idx >= 0 ? idx : 0);
    setModalQuestion(personalizedQueue[idx >= 0 ? idx : 0]);
  }, [user, onShowAuth, getQuestionWithCurrentDifficulty]);

  const handleCloseModal = useCallback(() => {
    setModalQuestion(null);
    setModalQueue([]);
    setModalIndex(0);
  }, []);

  const handleModalSelectQuestion = useCallback(
    (idx: number) => {
      const target = modalQueue[idx];
      if (!target) return;
      setModalIndex(idx);
      setModalQuestion(target);
    },
    [modalQueue]
  );

  const handleModalAnswer = useCallback(
    async (
      id: any,
      answer: string,
      isCorrect: boolean,
      options?: { outcome?: "acerto" | "erro" | "nao_sei"; classificacao?: string | null }
    ) => {
      if (onAnswer) {
        setIsSavingAnswer(true);
        try {
          return await onAnswer(id, answer, isCorrect, options);
        } finally {
          setIsSavingAnswer(false);
        }
      }
    },
    [onAnswer]
  );

  const handleModalNext = useCallback(() => {
    setModalIndex((prevIdx) => {
      if (prevIdx < modalQueue.length - 1) {
        const nextIdx = prevIdx + 1;
        setModalQuestion(modalQueue[nextIdx]);
        return nextIdx;
      }
      return prevIdx;
    });
  }, [modalQueue]);

  const handleModalPrev = useCallback(() => {
    setModalIndex((prevIdx) => {
      if (prevIdx > 0) {
        const prev = prevIdx - 1;
        setModalQuestion(modalQueue[prev]);
        return prev;
      }
      return prevIdx;
    });
  }, [modalQueue]);

  const classificationContextValue = useMemo(
    () => ({ difficultyOverrides: effectiveDifficultyOverrides, onChangeDifficulty: handleChangeDifficulty }),
    [effectiveDifficultyOverrides, handleChangeDifficulty]
  );

  // Índice de busca pré-computado para evitar recalcular IDs/lowercase a cada tecla digitada
  const questionSearchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const q of questions) {
      const { idq, idg, idtec } = getQuestionIds(q);
      const banca = String((q as any).Banca || (q as any).banca || "").toLowerCase();
      const prova = String(q.prova || (q as any).PROVA || "").toLowerCase();
      map.set(
        String(q.id),
        `${idq} ${idg} ${idtec} ${banca} ${prova}`.toLowerCase()
      );
    }
    return map;
  }, [questions]);

  // Filtragem de matérias (busca também por IDs QC/Gran/TEC, Banca e Prova)
  const materiasFiltradas = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase();
    return materiasAgrupadas.filter(m => {
      if (materiaFiltro !== "Todas" && m.nome !== materiaFiltro) return false;
      if (term) {
        const matchMateria = m.nome.toLowerCase().includes(term);
        if (matchMateria) return true;
        const matchCaderno = m.cadernos.some(c => {
          if (c.nome.toLowerCase().includes(term)) return true;
          return c.questoes.some(q => questionSearchIndex.get(String(q.id))?.includes(term));
        });
        if (!matchCaderno) return false;
      }
      return true;
    });
  }, [materiasAgrupadas, materiaFiltro, deferredSearch, questionSearchIndex]);

  const handleOpenMoverCasoFromDedicated = useCallback((casoObj: CasoGroup, cad?: CadernoItem) => {
    if (!cad) return;
    setSubcasoToMove({
      id: casoObj.id,
      nome: casoObj.nome,
      cadernoId: cad.id,
      cadernoNome: cad.nome,
      questoes: casoObj.questoes,
    });
  }, []);

  const handleBackFromDedicated = useCallback(() => {
    setSelectedCadernoId(null);
    setCadernoFiltro("Todos");
  }, []);

  const handleOpenNovaPastaWithParent = useCallback((parentCadernoId: string) => {
    setModalDefaultParentId(parentCadernoId);
    setIsNovaPastaModalOpen(true);
  }, []);

  const handleTrainAllFromDedicated = useCallback(
    (queue: BancoQuestion[]) => {
      if (!user) {
        onShowAuth();
        return;
      }
      const targetQueue =
        queue && queue.length > 0 ? queue : selectedCaderno?.questoes || [];
      if (targetQueue.length > 0) {
        handleOpenQuestionInModal(targetQueue[0], targetQueue);
      }
    },
    [user, onShowAuth, selectedCaderno, handleOpenQuestionInModal]
  );

  const handleCloseNovaPasta = useCallback(() => {
    setIsNovaPastaModalOpen(false);
  }, []);

  const handleSuccessNovaPasta = useCallback(() => {
    carregarNos();
    if (onRefreshQuestions) onRefreshQuestions();
  }, [carregarNos, onRefreshQuestions]);

  const activeModalQuestion = modalQuestion ? modalQueue[modalIndex] || modalQuestion : null;
  const activeModalQuestionId = activeModalQuestion ? String(activeModalQuestion.id) : "";

  // ── Se estiver na visão dedicada de um Caderno Selecionado ──
  if (selectedCaderno) {
    return (
      <div className="flex w-full max-w-[1200px] mx-auto flex-col gap-3 sm:gap-4 bg-[#191919] rounded-xl sm:rounded-2xl border border-white/[0.06] p-2.5 sm:p-5 relative overflow-hidden">

          <QuestionClassificationContext.Provider value={classificationContextValue}>
          <CadernoDedicatedView
          caderno={selectedCaderno}
          onBack={handleBackFromDedicated}
          userAnswers={userAnswers}
          duvidas={duvidas}
          onOpenQuestion={handleOpenQuestionInModal}
          onTrainAll={handleTrainAllFromDedicated}
          onDropQuestion={handleDropQuestion}
          onOpenNovaPastaModal={handleOpenNovaPastaWithParent}
          isAdmin={isAdminState}
          onEditQuestao={handleEditQuestao}
          onMoveQuestao={handleOpenMoveModal}
          onDeleteQuestao={handleDeleteQuestao}
          onChangeDifficulty={handleChangeDifficulty}
          getQuestionWithCurrentDifficulty={getQuestionWithCurrentDifficulty}
          onRenameCaso={handleOpenRenameCaso}
          onDeleteCaso={handleDeleteCaso}
          onPrintCaderno={handlePrintCaderno}
          onPrintCaso={handlePrintCaso}
          onDeleteCaderno={handleDeleteCaderno}
          onOpenMoverCaso={handleOpenMoverCasoFromDedicated}
          plataformaFiltro={plataformaFiltro}
          onChangePlataformaFiltro={setPlataformaFiltro}
          onQuickManualAnswer={handleQuickManualAnswer}
          savingManualId={savingManualId}
        />
          </QuestionClassificationContext.Provider>

        {/* Modal de Criar Pasta */}
        <ModalCriarPasta
          isOpen={isNovaPastaModalOpen}
          onClose={handleCloseNovaPasta}
          parentNodes={parentOptions}
          defaultParentId={modalDefaultParentId}
          onSuccess={handleSuccessNovaPasta}
        />

        {/* Modal QuestionResolver */}
        {activeModalQuestion && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 overscroll-contain"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCloseModal();
            }}
          >
            <div className="relative w-full max-w-[960px] max-h-[94dvh] sm:max-h-[90vh] bg-[#191919] border border-white/[0.11] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
              <QuestionResolver
                isModal
                question={activeModalQuestion}
                questionIndex={modalIndex}
                totalQuestions={modalQueue.length}
                resolverQueue={modalQueue}
                userAnswers={userAnswers}
                onSelectQuestion={handleModalSelectQuestion}
                stats={userAnswers[activeModalQuestionId]}
                isDuvida={duvidas.has(activeModalQuestionId)}
                onToggleDuvida={onToggleDuvida}
                userDifficulty={effectiveDifficultyOverrides.get(activeModalQuestionId)}
                onChangeDifficulty={handleChangeDifficulty}
                onAnswer={handleModalAnswer}
                onClassifyAttempt={onClassifyAttempt}
                onNext={handleModalNext}
                onPrev={handleModalPrev}
                onBackToBank={handleCloseModal}
                isSaving={isSavingAnswer}
                isAdmin={isAdminState}
                onEditQuestion={handleEditQuestao}
                onToggleAjuste={handleToggleAjusteFromResolver}
              />
            </div>
          </div>
        )}

        {/* ── MODAIS DE ADMINISTRAÇÃO AVANÇADA NO CADERNO SELECIONADO ── */}
        {isAdminState && (
          <>
            <ModalEditarQuestao
              isOpen={!!editingQuestao}
              onClose={() => setEditingQuestao(null)}
              questao={editingQuestao}
              orgNodes={dbNodes}
              onSuccess={handleEditSuccess}
            />

            <ModalMoverQuestao
              isOpen={movingQuestaoIds.length > 0}
              onClose={() => {
                setMovingQuestaoIds([]);
                setMovingQuestaoLabel("");
              }}
              questaoIds={movingQuestaoIds}
              questaoLabel={movingQuestaoLabel}
              orgNodes={dbNodes}
              onSuccess={handleMoveSuccess}
            />

            <ModalRenomearPasta
              isOpen={!!renamingNode}
              onClose={() => setRenamingNode(null)}
              nodeId={renamingNode?.id || ""}
              currentNome={renamingNode?.nome || ""}
              onSuccess={handleRenameSuccess}
            />

            <ModalMoverSubcaso
              isOpen={!!subcasoToMove}
              onClose={() => setSubcasoToMove(null)}
              subcaso={subcasoToMove}
              materias={unfilteredMaterias}
              onConfirmMove={handleConfirmMoveSubcaso}
            />

            <ModalExcluirCaderno
              isOpen={!!deleteTarget}
              onClose={() => setDeleteTarget(null)}
              target={deleteTarget}
              onConfirmDelete={handleConfirmDeleteTarget}
            />
          </>
        )}

        {/* Modal de Impressão de Cadernos e Casos */}
        <PrintSimuladoModal
          isOpen={printModalData.isOpen}
          onClose={() => setPrintModalData(prev => ({ ...prev, isOpen: false }))}
          questions={printModalData.questions}
          title={printModalData.title}
          subTitle={printModalData.subTitle}
        />

        {/* Modal Confirmação Excluir Questão Individual */}
        {questionToDelete && (
          <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/80">
            <div className="w-full max-w-md bg-[#202020] border border-rose-500/30 rounded-2xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                  <AlertTriangle size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-normal text-white">
                    Excluir Questão #{questionToDelete.id}?
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-3">
                    {questionToDelete.title || questionToDelete.perguntaProblema || "Esta ação não pode ser desfeita."}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  disabled={deletingSingleQuestion}
                  onClick={() => setQuestionToDelete(null)}
                  className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg border border-white/[0.1] text-xs font-normal text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingSingleQuestion}
                  onClick={() => void confirmDeleteSingleQuestion()}
                  className="min-h-[40px] sm:min-h-0 px-4 py-2 sm:py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-normal text-white flex items-center gap-1.5"
                >
                  <Trash2 size={13} />
                  <span>{deletingSingleQuestion ? "Excluindo..." : "Excluir"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toastMsg && (
          <div
            className={`fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-[120] flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium ${
              toastMsg.type === "success"
                ? "bg-[#1a2420] border-emerald-500/40 text-emerald-300"
                : "bg-[#25181b] border-rose-500/40 text-rose-300"
            }`}
          >
            {toastMsg.type === "success" ? (
              <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle size={15} className="text-rose-400 shrink-0" />
            )}
            <span>{toastMsg.text}</span>
          </div>
        )}
      </div>
    );
  }

  const activeSecondaryFilterCount =
    (cadernoFiltro !== "Todos" ? 1 : 0) +
    (plataformaFiltro !== "todas" ? 1 : 0) +
    (materiaFiltro !== "Todas" ? 1 : 0) +
    (bancaFiltro !== "Todas" ? 1 : 0) +
    (dificuldadeFiltro !== "Todas" ? 1 : 0);

  const hasAnyActiveFilter =
    search.trim() !== "" || statusFiltro !== "todas" || activeSecondaryFilterCount > 0;

  return (
    <QuestionClassificationContext.Provider value={classificationContextValue}>
    <div className="flex w-full min-w-0 max-w-[1200px] mx-auto flex-col gap-3 bg-[#191919] relative overflow-x-clip">

      {/* ── Header Limpo: Cadernos ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06] relative z-10">
        <div className="flex items-baseline gap-3 flex-wrap min-w-0">
          <h2 className="text-[15px] sm:text-base font-medium text-slate-100 tracking-tight leading-none whitespace-nowrap">
            Caderno de Erros
          </h2>

          {user && (
            <div className="flex items-center gap-2 text-[11.5px] text-slate-500 tabular-nums flex-wrap">
              <span className="text-slate-400">{questions.length} questões</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400/85">{acertadasCount} acertos</span>
              <span aria-hidden="true">·</span>
              <span className="text-rose-400/85">{erradasCount} erros</span>
              {respondidasTotal > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      taxaAcertoGlobal >= 70
                        ? "text-emerald-400"
                        : taxaAcertoGlobal >= 50
                        ? "text-amber-400"
                        : "text-rose-400"
                    }
                  >
                    {taxaAcertoGlobal}%
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Ações consolidadas em botão Opções */}
        <div className="relative flex items-center shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowHeaderActionsMenu(v => !v)}
            aria-expanded={showHeaderActionsMenu}
            aria-haspopup="menu"
            className={`flex items-center gap-1.5 px-3.5 sm:px-3 h-10 sm:h-8 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              showHeaderActionsMenu
                ? "bg-white/[0.10] text-white"
                : "bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-slate-200"
            }`}
          >
            <MoreHorizontal size={15} className="sm:w-[14px] sm:h-[14px]" />
            <span>Opções</span>
            <ChevronDown size={13} className={`sm:w-3 sm:h-3 transition-transform duration-150 ${showHeaderActionsMenu ? "rotate-180" : ""}`} />
          </button>

          {showHeaderActionsMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowHeaderActionsMenu(false)}
              />
              <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 w-60 sm:w-56 max-w-[calc(100vw-24px)] z-50 bg-[#222222] border border-white/[0.10] rounded-xl p-1.5 shadow-2xl flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderActionsMenu(false);
                    setModalDefaultParentId("");
                    setIsNovaPastaModalOpen(true);
                  }}
                  className="flex items-center gap-2.5 px-3 sm:px-2.5 py-2.5 sm:py-2 rounded-lg text-xs text-indigo-200 hover:bg-indigo-500/15 text-left transition-colors"
                >
                  <FolderPlus size={14} className="text-indigo-300 shrink-0" />
                  <span>Nova Pasta</span>
                </button>

                {allErrorQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderActionsMenu(false);
                      handleOpenQuestionInModal(allErrorQueue[0], allErrorQueue);
                    }}
                    className="flex items-center gap-2.5 px-3 sm:px-2.5 py-2.5 sm:py-2 rounded-lg text-xs text-rose-300 hover:bg-rose-500/15 text-left transition-colors"
                  >
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>Revisar Erros ({allErrorQueue.length})</span>
                  </button>
                )}

                {isAdminState && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHeaderActionsMenu(false);
                      setIsImportJsonOpen(true);
                    }}
                    className="flex items-center gap-2.5 px-3 sm:px-2.5 py-2.5 sm:py-2 rounded-lg text-xs text-slate-200 hover:bg-white/[0.06] text-left transition-colors border-t border-white/[0.06] mt-0.5 pt-2"
                  >
                    <FileJson size={14} className="text-slate-300 shrink-0" />
                    <span>Importar JSON</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Barra de Busca & Filtros Compacta ── */}
      <div className="flex flex-col gap-2.5 sm:gap-2 pb-2.5 border-b border-white/[0.06] relative z-10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0 sm:max-w-[260px]">
              <Search className="absolute left-3 sm:left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar caderno, ID ou banca..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full h-10 sm:h-8 bg-white/[0.03] border border-white/[0.07] focus:border-white/20 rounded-lg pl-9 sm:pl-8 pr-8 sm:pr-7 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none transition-colors"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-1"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFiltersPanel(v => !v)}
              aria-expanded={showFiltersPanel}
              className={`flex items-center gap-1.5 px-3 sm:px-2.5 h-10 sm:h-8 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 ${
                showFiltersPanel || activeSecondaryFilterCount > 0
                  ? "bg-indigo-500/15 text-indigo-200 border border-indigo-400/25"
                  : "bg-white/[0.03] border border-white/[0.07] text-slate-300 hover:text-white hover:bg-white/[0.06]"
              }`}
            >
              <Filter size={13} className="sm:w-3 sm:h-3" />
              <span>Filtros</span>
              {activeSecondaryFilterCount > 0 && (
                <span className="text-[11px] font-medium text-indigo-300 tabular-nums">
                  ({activeSecondaryFilterCount})
                </span>
              )}
            </button>

            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setMateriaFiltro("Todas");
                  setCadernoFiltro("Todos");
                  setPlataformaFiltro("todas");
                  setBancaFiltro("Todas");
                  setDificuldadeFiltro("Todas");
                  setStatusFiltro("todas");
                }}
                aria-label="Limpar filtros"
                className="flex items-center gap-1 px-2.5 sm:px-2 h-10 sm:h-8 rounded-lg text-xs sm:text-[11.5px] text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <X size={13} className="sm:w-3 sm:h-3" />
                <span className="hidden sm:inline">Limpar</span>
              </button>
            )}
          </div>

          {/* Segmented Control de Status */}
          <div className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded-lg overflow-x-auto no-scrollbar shrink-0 max-w-full">
            {[
              { id: "todas", label: "Todas" },
              { id: "erros", label: "Erros" },
              { id: "mais_erros", label: "Mais Erros" },
              { id: "nao_sei", label: "Não Sei" },
              { id: "nao_feitas", label: "Não Feitas" },
              { id: "duvidas", label: "Dúvidas" },
            ].map((st) => (
              <button
                key={st.id}
                onClick={() => setStatusFiltro(st.id as any)}
                className={`px-3 sm:px-2.5 py-2 sm:py-1 rounded-md text-xs sm:text-[11.5px] transition-colors whitespace-nowrap shrink-0 ${
                  statusFiltro === st.id
                    ? "bg-white/[0.10] text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filtros Secundários (exibidos somente quando "Filtros" é expandido) */}
        {showFiltersPanel && (
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 pt-1.5">
            <select
              aria-label="Filtrar por caderno"
              value={cadernoFiltro}
              onChange={e => {
                const val = e.target.value;
                setCadernoFiltro(val);
                if (val !== "Todos") {
                  const found = unfilteredCadernos.find(c => c.nome === val);
                  if (found) setSelectedCadernoId(found.id);
                }
              }}
              className="w-full sm:w-auto sm:max-w-[200px] h-10 sm:h-8 bg-[#141414] border border-white/[0.08] rounded-lg px-3 sm:px-2.5 text-xs sm:text-[11.5px] text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="Todos" className="bg-[#191919] text-slate-200">
                Todos os cadernos ({unfilteredCadernos.length})
              </option>
              {unfilteredCadernos.map(c => (
                <option key={c.id} value={c.nome} className="bg-[#191919] text-slate-200">
                  {c.nome} ({c.materia})
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por plataforma"
              value={plataformaFiltro}
              onChange={e => setPlataformaFiltro(e.target.value as PlataformaFiltro)}
              className="w-full sm:w-auto h-10 sm:h-8 bg-[#141414] border border-white/[0.08] rounded-lg px-3 sm:px-2.5 text-xs sm:text-[11.5px] text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="todas" className="bg-[#191919] text-slate-200">
                Todas as plataformas ({platformCounts.todas})
              </option>
              <option value="qconcursos" className="bg-[#191919] text-slate-200">
                Qconcursos ({platformCounts.qc})
              </option>
              <option value="gran" className="bg-[#191919] text-slate-200">
                Gran ({platformCounts.gran})
              </option>
              <option value="tec" className="bg-[#191919] text-slate-200">
                TEC ({platformCounts.tec})
              </option>
            </select>

            <select
              id="cadernos-materia-filtro"
              aria-label="Filtrar por matéria"
              value={materiaFiltro}
              onChange={e => setMateriaFiltro(e.target.value)}
              className="w-full sm:w-auto sm:max-w-[190px] h-10 sm:h-8 bg-[#141414] border border-white/[0.08] rounded-lg px-3 sm:px-2.5 text-xs sm:text-[11.5px] text-slate-200 focus:outline-none cursor-pointer"
            >
              {["Todas", ...materiasDisponiveis].map(m => (
                <option key={m} value={m} className="bg-[#191919] text-slate-200">
                  {m === "Todas" ? "Todas as matérias" : m}
                </option>
              ))}
            </select>

            {bancasDisponiveis.length > 0 && (
              <select
                id="cadernos-banca-filtro"
                aria-label="Filtrar por banca"
                value={bancaFiltro}
                onChange={e => setBancaFiltro(e.target.value)}
                className="w-full sm:w-auto sm:max-w-[180px] h-10 sm:h-8 bg-[#141414] border border-white/[0.08] rounded-lg px-3 sm:px-2.5 text-xs sm:text-[11.5px] text-slate-200 focus:outline-none cursor-pointer"
              >
                {["Todas", ...bancasDisponiveis].map(b => (
                  <option key={b} value={b} className="bg-[#191919] text-slate-200">
                    {b === "Todas" ? "Todas as bancas" : b}
                  </option>
                ))}
              </select>
            )}

            <select
              id="cadernos-dificuldade-filtro"
              aria-label="Filtrar por dificuldade"
              value={dificuldadeFiltro}
              onChange={e => setDificuldadeFiltro(e.target.value)}
              className="w-full sm:w-auto sm:max-w-[180px] h-10 sm:h-8 bg-[#141414] border border-white/[0.08] rounded-lg px-3 sm:px-2.5 text-xs sm:text-[11.5px] text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="Todas" className="bg-[#191919] text-slate-200">Todas as dificuldades</option>
              <option value="personalizadas" className="bg-[#191919] text-slate-200">Minhas marcações</option>
              {USER_DIFFICULTY_LEVELS.map(lvl => (
                <option key={lvl.value} value={lvl.value} className="bg-[#191919] text-slate-200">
                  {lvl.emoji} {lvl.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* ── VISUALIZAÇÃO EXCLUSIVA EM ÁRVORE HIERÁRQUICA ── */}
      {treeRoots.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-center relative z-10">
          <BookOpen size={28} className="text-slate-700" />
          <p className="text-xs font-medium text-slate-400">
            Nenhum caderno ou questão encontrada
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setMateriaFiltro("Todas");
              setCadernoFiltro("Todos");
              setPlataformaFiltro("todas");
              setBancaFiltro("Todas");
              setDificuldadeFiltro("Todas");
              setStatusFiltro("todas");
            }}
            className="text-[11.5px] text-indigo-400 hover:text-indigo-300 font-medium"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-1 relative z-10 min-w-0">
          <div className="flex flex-col gap-1">
            {treeRoots.map(rootNode => (
              <TreeNodeItem
                key={rootNode.id}
                node={rootNode}
                depth={0}
                userAnswers={userAnswers}
                duvidas={duvidas}
                onOpenQuestion={handleOpenQuestionInModal}
                onDropQuestion={handleDropQuestion}
                onDropNodeToParent={handleDropNodeToParent}
                onAddSubfolder={handleOpenNovaPastaWithParent}
                onMoveNode={(targetNode) => {
                  const visited = new Set<string>([targetNode.id]);
                  const collectQuestions = (n: HierarchyTreeNode): BancoQuestion[] => {
                    const list = [...n.questoes];
                    for (const child of n.filhos) {
                      if (visited.has(child.id)) continue;
                      visited.add(child.id);
                      list.push(...collectQuestions(child));
                    }
                    return list;
                  };
                  const parentName =
                    dbNodes.find(n => String(n.id) === String(targetNode.parent_id))?.nome ||
                    "Pasta Pai";
                  setSubcasoToMove({
                    id: targetNode.id,
                    nome: targetNode.nome,
                    cadernoId: targetNode.parent_id || "",
                    cadernoNome: parentName,
                    questoes: collectQuestions(targetNode),
                  });
                }}
                onRenameNode={handleOpenRenameCaso}
                onDeleteNode={(targetNode) => {
                  const visited = new Set<string>([targetNode.id]);
                  const collectQuestions = (n: HierarchyTreeNode): BancoQuestion[] => {
                    const list = [...n.questoes];
                    for (const child of n.filhos) {
                      if (visited.has(child.id)) continue;
                      visited.add(child.id);
                      list.push(...collectQuestions(child));
                    }
                    return list;
                  };
                  setDeleteTarget({
                    kind: targetNode.parent_id ? "subcaso" : "disciplina",
                    id: targetNode.id,
                    nome: targetNode.nome,
                    cadernosCount: !targetNode.parent_id ? targetNode.filhos.length : undefined,
                    subcasosCount: targetNode.parent_id ? targetNode.filhos.length : undefined,
                    questoes: collectQuestions(targetNode),
                  });
                }}
                onPrintNode={handlePrintNode}
                onEditQuestao={handleEditQuestao}
                onMoveQuestao={handleOpenMoveModal}
                onDeleteQuestao={handleDeleteQuestao}
                isAdmin={isAdminState}
                onChangeDifficulty={handleChangeDifficulty}
                getQuestionWithCurrentDifficulty={getQuestionWithCurrentDifficulty}
                onQuickManualAnswer={handleQuickManualAnswer}
                savingManualId={savingManualId}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── MODAL DE CRIAR NOVA PASTA / CADERNO ── */}
      <ModalCriarPasta
        isOpen={isNovaPastaModalOpen}
        onClose={handleCloseNovaPasta}
        parentNodes={parentOptions}
        defaultParentId={modalDefaultParentId}
        onSuccess={handleSuccessNovaPasta}
      />

      {/* ── MODAL DE RESOLUÇÃO FOCADA (IGUAL ABA QUESTÃO ATIVA) ── */}
      {activeModalQuestion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 overscroll-contain"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal();
          }}
        >
          <div className="relative w-full max-w-[960px] max-h-[94dvh] sm:max-h-[90vh] bg-[#191919] border border-white/[0.11] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
            <QuestionResolver
              isModal
              question={activeModalQuestion}
              questionIndex={modalIndex}
              totalQuestions={modalQueue.length}
              resolverQueue={modalQueue}
              userAnswers={userAnswers}
              onSelectQuestion={handleModalSelectQuestion}
              stats={userAnswers[activeModalQuestionId]}
              isDuvida={duvidas.has(activeModalQuestionId)}
              onToggleDuvida={onToggleDuvida}
              userDifficulty={effectiveDifficultyOverrides.get(activeModalQuestionId)}
              onChangeDifficulty={handleChangeDifficulty}
              onAnswer={handleModalAnswer}
              onClassifyAttempt={onClassifyAttempt}
              onNext={handleModalNext}
              onPrev={handleModalPrev}
              onBackToBank={handleCloseModal}
              isSaving={isSavingAnswer}
              isAdmin={isAdminState}
              onEditQuestion={handleEditQuestao}
              onToggleAjuste={handleToggleAjusteFromResolver}
            />
          </div>
        </div>
      )}

      {/* ── MODAIS DE ADMINISTRAÇÃO AVANÇADA ── */}
      {isAdminState && (
        <>
          <ModalEditarQuestao
            isOpen={!!editingQuestao}
            onClose={() => setEditingQuestao(null)}
            questao={editingQuestao}
            orgNodes={dbNodes}
            onSuccess={handleEditSuccess}
          />

          <ModalMoverQuestao
            isOpen={movingQuestaoIds.length > 0}
            onClose={() => {
              setMovingQuestaoIds([]);
              setMovingQuestaoLabel("");
            }}
            questaoIds={movingQuestaoIds}
            questaoLabel={movingQuestaoLabel}
            orgNodes={dbNodes}
            onSuccess={handleMoveSuccess}
          />

          <ModalRenomearPasta
            isOpen={!!renamingNode}
            onClose={() => setRenamingNode(null)}
            nodeId={renamingNode?.id || ""}
            currentNome={renamingNode?.nome || ""}
            onSuccess={handleRenameSuccess}
          />

          <ModalMoverSubcaso
            isOpen={!!subcasoToMove}
            onClose={() => setSubcasoToMove(null)}
            subcaso={subcasoToMove}
            materias={unfilteredMaterias}
            onConfirmMove={handleConfirmMoveSubcaso}
          />

          <ModalExcluirCaderno
            isOpen={!!deleteTarget}
            onClose={() => setDeleteTarget(null)}
            target={deleteTarget}
            onConfirmDelete={handleConfirmDeleteTarget}
          />

          <ImportJsonModal
            isOpen={isImportJsonOpen}
            onClose={() => setIsImportJsonOpen(false)}
            onSuccess={() => {
              void carregarNos();
              onRefreshQuestions?.();
            }}
          />
        </>
      )}

      {/* Modal Confirmação Excluir Questão Individual */}
      {questionToDelete && (
        <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-md bg-[#202020] border border-rose-500/30 rounded-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-normal text-white">
                  Excluir Questão #{questionToDelete.id}?
                </h3>
                <p className="text-xs text-slate-400 mt-1 line-clamp-3">
                  {questionToDelete.title || questionToDelete.perguntaProblema || "Esta ação não pode ser desfeita."}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                disabled={deletingSingleQuestion}
                onClick={() => setQuestionToDelete(null)}
                className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg border border-white/[0.1] text-xs font-normal text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingSingleQuestion}
                onClick={() => void confirmDeleteSingleQuestion()}
                className="min-h-[40px] sm:min-h-0 px-4 py-2 sm:py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-normal text-white flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>{deletingSingleQuestion ? "Excluindo..." : "Excluir"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-[120] flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium ${
            toastMsg.type === "success"
              ? "bg-[#202020] border-emerald-500/40 text-emerald-300"
              : "bg-[#202020] border-rose-500/40 text-rose-300"
          }`}
        >
          {toastMsg.type === "success" ? (
            <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle size={15} className="text-rose-400 shrink-0" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}
    </div>
    </QuestionClassificationContext.Provider>
  );
}
