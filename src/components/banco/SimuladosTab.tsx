"use client";

import React, { useId, useMemo, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock3,
  Folder,
  FolderOpen,
  PlayCircle,
  Search,
  X,
  Lock,
  Printer,
  Sparkles,
  LayoutGrid,
  List,
} from "lucide-react";
import type { BancoQuestion } from "./QuestionsTable";
import { PrintSimuladoModal } from "./PrintSimuladoModal";
import { isQuestaoAnulada, sortQuestoesByOrdem } from "../../lib/questionService";
import {
  DEFAULT_SIMULADOS_CONFIG,
  shouldShowBookInLibrary,
  type SimuladosConfig,
} from "../../lib/simuladosConfig";

export interface SimuladoUserAnswer {
  isCorrect: boolean;
  lastAnswer: string;
  outcome?: "acerto" | "erro" | "nao_sei";
  errorCount: number;
  timestamp: number;
}

function getAnswerOutcome(ans?: SimuladoUserAnswer): "acerto" | "erro" | "nao_sei" | null {
  if (!ans) return null;
  if (ans.outcome === "nao_sei") return "nao_sei";
  const raw = String(ans.lastAnswer ?? "").toLowerCase();
  if (
    raw.includes("não sei") ||
    raw.includes("nao sei") ||
    raw.includes("não soube") ||
    raw.includes("nao soube")
  ) {
    return "nao_sei";
  }
  if (ans.outcome === "acerto" || ans.isCorrect) return "acerto";
  return "erro";
}

interface SimuladosTabProps {
  questions: BancoQuestion[];
  userAnswers: Record<string, SimuladoUserAnswer>;
  selectedSimuladoKey: string | null;
  onSelectSimuladoKey: (key: string | null) => void;
  onStartSimulado: (orderedQuestions: BancoQuestion[], startIndex: number) => void;
  onOpenDesempenho: (orderedQuestions: BancoQuestion[]) => void;
  config?: SimuladosConfig;
}

type StatusSimulado = "nao_iniciado" | "em_andamento" | "concluido";
type StatusFilter = "todos" | "nao_iniciados" | "em_andamento" | "concluidos";

interface SimuladoBook {
  key: string;
  banca: string;
  provaName: string;
  displayTitle: string;
  typeLabel?: string;
  durationMinutes?: number;
  instructions?: string;
  paletteIndex?: number | null;
  ano?: string;
  disciplinaPrincipal: string;
  questions: BancoQuestion[];
  answered: number;
  correct: number;
  errors: number;
  dontKnow: number;
  remaining: number;
  progress: number;
  accuracy: number;
  status: StatusSimulado;
}

interface BancaShelf {
  banca: string;
  books: SimuladoBook[];
  totalQuestoes: number;
  respondidas: number;
  acertos: number;
  concluidos: number;
}

interface CoverPalette {
  coverTop: string;
  coverMid: string;
  coverBottom: string;
  spineColor: string;
  rimHighlight: string;
  stickerStripe: string;
  stickerLabel: string;
  bancaText: string;
  accentBorder: string;
  softGlow: string;
}

const SIGNATURE_BLUE_PALETTE: CoverPalette = {
  coverTop: "#3b82f6",
  coverMid: "#2563eb",
  coverBottom: "#1e3a8a",
  spineColor: "#172554",
  rimHighlight: "#93c5fd",
  stickerStripe: "#2563eb",
  stickerLabel: "#1d4ed8",
  bancaText: "text-blue-400",
  accentBorder: "border-blue-400/35",
  softGlow: "bg-blue-500/12",
};

const COVER_PALETTES: CoverPalette[] = [
  SIGNATURE_BLUE_PALETTE,
  {
    coverTop: "#38bdf8",
    coverMid: "#0284c7",
    coverBottom: "#0c4a6e",
    spineColor: "#082f49",
    rimHighlight: "#7dd3fc",
    stickerStripe: "#0284c7",
    stickerLabel: "#0369a1",
    bancaText: "text-sky-400",
    accentBorder: "border-sky-400/35",
    softGlow: "bg-sky-500/12",
  },
  {
    coverTop: "#818cf8",
    coverMid: "#4f46e5",
    coverBottom: "#312e81",
    spineColor: "#1e1b4b",
    rimHighlight: "#a5b4fc",
    stickerStripe: "#4f46e5",
    stickerLabel: "#4338ca",
    bancaText: "text-indigo-400",
    accentBorder: "border-indigo-400/35",
    softGlow: "bg-indigo-500/12",
  },
  {
    coverTop: "#22d3ee",
    coverMid: "#0891b2",
    coverBottom: "#164e63",
    spineColor: "#083344",
    rimHighlight: "#67e8f9",
    stickerStripe: "#0891b2",
    stickerLabel: "#0e7490",
    bancaText: "text-cyan-400",
    accentBorder: "border-cyan-400/35",
    softGlow: "bg-cyan-500/12",
  },
  {
    coverTop: "#60a5fa",
    coverMid: "#3b82f6",
    coverBottom: "#3730a3",
    spineColor: "#1e1b4b",
    rimHighlight: "#bfdbfe",
    stickerStripe: "#3b82f6",
    stickerLabel: "#1d4ed8",
    bancaText: "text-blue-400",
    accentBorder: "border-blue-400/35",
    softGlow: "bg-blue-500/12",
  },
  {
    coverTop: "#64748b",
    coverMid: "#334155",
    coverBottom: "#0f172a",
    spineColor: "#020617",
    rimHighlight: "#94a3b8",
    stickerStripe: "#3b82f6",
    stickerLabel: "#334155",
    bancaText: "text-slate-300",
    accentBorder: "border-slate-400/35",
    softGlow: "bg-slate-400/10",
  },
];

function getPaletteForBanca(_banca: string, paletteIndex?: number | null): CoverPalette {
  if (
    typeof paletteIndex === "number" &&
    paletteIndex >= 0 &&
    paletteIndex < COVER_PALETTES.length
  ) {
    return COVER_PALETTES[paletteIndex];
  }
  return SIGNATURE_BLUE_PALETTE;
}

function getBancaName(q: BancoQuestion): string {
  const raw = String(q.Banca ?? q.banca ?? "").trim();
  return raw;
}

function getDisciplinaName(q: BancoQuestion): string {
  return String(q.Disciplina ?? q.disciplina ?? q.materia ?? "Geral").trim() || "Geral";
}

function getQuestionSnippet(q: BancoQuestion): string {
  const raw = String(q.perguntaProblema || q.title || q["Texto de apoio"] || "").trim();
  if (!raw) return "Questão sem enunciado";
  const cleaned = raw
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Questão sem enunciado";
}

function ClosedCadernoCover({
  book,
  palette,
}: {
  book: SimuladoBook;
  palette: CoverPalette;
}) {
  const reactId = useId();
  const safeId = reactId.replace(/[^a-zA-Z0-9_-]/g, "");
  const coverGradId = `caderno-cover-${safeId}`;
  const sheenGradId = `caderno-sheen-${safeId}`;
  const ringGradId = `caderno-ring-${safeId}`;
  const isConcluido = book.status === "concluido";
  const isEmAndamento = book.status === "em_andamento";
  const titleLines = useMemo(() => {
    const clean = book.displayTitle.replace(/\s*[•·\-–—]\s*/g, " • ").trim();
    const maxLen = 11;
    if (clean.length <= maxLen) return [clean];
    const words = clean.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const w of words) {
      const next = current ? `${current} ${w}` : w;
      if (next.length <= maxLen) {
        current = next;
      } else {
        if (current) lines.push(current);
        current = w.length > maxLen ? `${w.slice(0, maxLen - 1)}…` : w;
        if (lines.length === 1) break;
      }
    }
    if (lines.length < 2 && current) lines.push(current);
    const consumed = lines.join(" ").length;
    if (lines.length === 2 && clean.length > consumed + 2 && !lines[1].endsWith("…")) {
      lines[1] = `${lines[1].slice(0, Math.max(1, maxLen - 1)).trim()}…`;
    }
    return lines.slice(0, 2);
  }, [book.displayTitle]);
  const subLabel = [book.ano, `${book.questions.length}q`].filter(Boolean).join(" · ");

  return (
    <div className="relative w-full py-2 flex flex-col items-center justify-center">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute w-20 h-20 rounded-full ${palette.softGlow} blur-xl opacity-65 group-hover:opacity-100 transition-opacity duration-200`}
      />

      <div className="relative transition-transform duration-200 ease-out group-hover:-translate-y-1 group-hover:-rotate-[1.5deg]">
        <svg
          viewBox="0 0 112 132"
          className="w-[82px] sm:w-[90px] h-auto drop-shadow-[0_10px_18px_rgba(0,0,0,0.42)]"
          role="img"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={coverGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={palette.coverTop} />
              <stop offset="52%" stopColor={palette.coverMid} />
              <stop offset="100%" stopColor={palette.coverBottom} />
            </linearGradient>
            <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="45%" stopColor="#ffffff" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
            </linearGradient>
            <linearGradient id={ringGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="48%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
          </defs>

          {/* Contracapa / sombra lateral das páginas */}
          <rect
            x="22"
            y="10"
            width="80"
            height="112"
            rx="10"
            fill={palette.spineColor}
          />

          {/* Bloco de folhas creme aparecendo discretamente na borda direita e inferior */}
          <path
            d="M 90 14 H 97 A 4 4 0 0 1 101 18 V 114 A 4 4 0 0 1 97 118 H 28 V 112 H 94 V 14 Z"
            fill="#f4efe4"
          />
          <line x1="96" y1="18" x2="96" y2="114" stroke="#ddd5c4" strokeWidth="1" />
          <line x1="98.5" y1="19" x2="98.5" y2="113" stroke="#cfc5b2" strokeWidth="0.9" />

          {/* Capa frontal dura */}
          <rect
            x="16"
            y="8"
            width="79"
            height="111"
            rx="9"
            fill={`url(#${coverGradId})`}
            stroke={palette.rimHighlight}
            strokeOpacity="0.38"
            strokeWidth="1"
          />
          <rect
            x="16"
            y="8"
            width="79"
            height="111"
            rx="9"
            fill={`url(#${sheenGradId})`}
          />

          {/* Faixa vertical suave da lombada */}
          <rect
            x="16"
            y="8"
            width="12"
            height="111"
            rx="4"
            fill="#0f172a"
            fillOpacity="0.22"
          />
          <line
            x1="28.5"
            y1="10"
            x2="28.5"
            y2="117"
            stroke="#000000"
            strokeOpacity="0.2"
            strokeWidth="1"
          />
          <line
            x1="29.6"
            y1="10"
            x2="29.6"
            y2="117"
            stroke="#ffffff"
            strokeOpacity="0.16"
            strokeWidth="0.8"
          />

          {/* Fita marcadora (quando em andamento ou concluído) */}
          {(isConcluido || isEmAndamento) && (
            <path
              d="M 79 8 H 87 V 26 L 83 22.5 L 79 26 Z"
              fill={isConcluido ? "#34d399" : "#fbbf24"}
            />
          )}

          {/* Etiqueta creme central limpa */}
          <rect
            x="35"
            y="34"
            width="52"
            height="58"
            rx="6"
            fill="#fcfaf5"
            stroke="#e2e8f0"
            strokeWidth="0.8"
          />
          <path
            d="M 35 40 A 6 6 0 0 1 41 34 H 81 A 6 6 0 0 1 87 40 V 42 H 35 Z"
            fill={palette.stickerStripe}
          />

          <text
            x="61"
            y="54"
            textAnchor="middle"
            fontSize="6.5"
            fontWeight="700"
            fill={palette.stickerLabel}
            letterSpacing="0.5"
          >
            {book.banca.length > 11 ? `${book.banca.slice(0, 10)}…` : book.banca}
          </text>

          <line x1="43" y1="59" x2="79" y2="59" stroke="#e2e8f0" strokeWidth="0.9" />

          <text
            x="61"
            y={titleLines.length > 1 ? 69.5 : 73}
            textAnchor="middle"
            fontSize="7"
            fontWeight="700"
            fill="#1e293b"
          >
            {titleLines[0]}
          </text>
          {titleLines.length > 1 && (
            <text
              x="61"
              y="77.8"
              textAnchor="middle"
              fontSize="6.4"
              fontWeight="600"
              fill="#334155"
            >
              {titleLines[1]}
            </text>
          )}

          <text
            x="61"
            y="87.2"
            textAnchor="middle"
            fontSize="5.6"
            fontWeight="500"
            fill="#64748b"
          >
            {subLabel}
          </text>

          {/* Detalhe de elástico/linha discreta na base */}
          <line x1="40" y1="106" x2="82" y2="106" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1" strokeLinecap="round" />

          {/* Argolas metálicas alinhadas na lombada esquerda */}
          {[22, 38, 54, 70, 86, 102].map((y) => (
            <g key={y}>
              <circle cx="21" cy={y} r="3" fill="#0f172a" fillOpacity="0.55" />
              <rect
                x="7"
                y={y - 2.3}
                width="15"
                height="4.6"
                rx="2.3"
                fill={`url(#${ringGradId})`}
                stroke="#475569"
                strokeOpacity="0.45"
                strokeWidth="0.6"
              />
            </g>
          ))}
        </svg>
      </div>

      {/* Sombra ambiente suave */}
      <div
        aria-hidden="true"
        className="mt-0.5 w-16 h-1.5 rounded-full bg-black/35 blur-[3px] group-hover:w-14 group-hover:opacity-70 transition-all duration-200"
      />
    </div>
  );
}

function Ebook3DCard({
  book,
  palette,
  index,
  onClick,
}: {
  book: SimuladoBook;
  palette: CoverPalette;
  index: number;
  onClick: () => void;
}) {
  const isConcluido = book.status === "concluido";
  const isEmAndamento = book.status === "em_andamento";
  const editionCode = `#${String(index + 1).padStart(2, "0")}`;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-full text-left flex flex-col rounded-2xl bg-[#222222] hover:bg-[#272727] border border-white/[0.08] hover:border-blue-400/40 p-3 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
    >
      {/* ── Selo compacto de status no canto superior ── */}
      <div className="flex items-center justify-between gap-1.5 mb-1 min-h-[20px]">
        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
          {editionCode}
        </span>

        {isConcluido ? (
          <span className="inline-flex items-center gap-1 text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded-md text-[10px] font-medium tabular-nums">
            <Sparkles size={10} className="text-emerald-400" />
            <span>{book.answered > 0 ? `${book.accuracy}%` : "Pronto"}</span>
          </span>
        ) : isEmAndamento ? (
          <span className="inline-flex items-center gap-1 text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded-md text-[10px] font-medium tabular-nums">
            <Clock3 size={10} className="text-amber-400" />
            <span>{book.progress}%</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-blue-300 bg-blue-500/15 px-1.5 py-0.5 rounded-md text-[10px] font-normal">
            <span>Novo</span>
          </span>
        )}
      </div>

      {/* ── Capa vetorial limpa do caderno fechado ── */}
      <ClosedCadernoCover book={book} palette={palette} />

      {/* ── Informações organizadas, compactas e informativas ── */}
      <div className="w-full pt-2 border-t border-white/[0.07] flex flex-col gap-1.5 flex-1 justify-between">
        <div className="space-y-0.5">
          <h3 className="text-[12.5px] font-medium text-slate-100 leading-snug line-clamp-2 [text-wrap:balance] group-hover:text-blue-300 transition-colors">
            {book.displayTitle}
          </h3>
          <p className="text-[11px] text-slate-400 truncate font-light">
            {[book.banca, book.ano, book.typeLabel].filter(Boolean).join(" · ")}
          </p>
          <p className="text-[10.5px] text-slate-500 truncate font-light">
            {book.disciplinaPrincipal}
          </p>
        </div>

        <div className="space-y-1.5 pt-0.5">
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isConcluido
                  ? "bg-emerald-400"
                  : isEmAndamento
                  ? "bg-blue-500"
                  : "bg-slate-600"
              }`}
              style={{ width: `${book.progress}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-1.5 text-[11px] tabular-nums">
            <span className="text-slate-300 font-light inline-flex items-center gap-1 min-w-0 truncate">
              {isConcluido ? (
                <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
              ) : isEmAndamento ? (
                <Clock3 size={11} className="text-blue-400 shrink-0" />
              ) : (
                <BookOpen size={11} className="text-blue-400 shrink-0" />
              )}
              <span className="truncate">{book.questions.length} qs</span>
            </span>

            {book.answered > 0 ? (
              <span className="font-mono text-[10.5px] shrink-0 flex items-center gap-1.5">
                <span className="text-emerald-300">{book.correct}✓</span>
                <span className="text-rose-300">{book.errors}✗</span>
              </span>
            ) : (
              <span className="text-[10.5px] text-blue-400/90 font-normal shrink-0">
                {book.durationMinutes ? `${book.durationMinutes} min` : "Abrir"}
              </span>
            )}
          </div>
        </div>
      </div>
    </button>
  );
}

/**
 * Desenho vetorial detalhado de um Caderno Espiral Aberto sobre a mesa de prova,
 * refletindo dinamicamente os pontos de acerto, erro e questões restantes do simulado.
 */
function OpenCadernoIllustration({
  book,
  userAnswers,
}: {
  book: SimuladoBook;
  userAnswers: Record<string, SimuladoUserAnswer>;
}) {
  const sampleDots = useMemo(() => {
    const slice = book.questions.slice(0, 15);
    return slice.map((q) => {
      const outcome = getAnswerOutcome(userAnswers[String(q.id)]);
      if (isQuestaoAnulada(q)) return "#64748b";
      if (!outcome) return "#cbd5e1";
      if (outcome === "acerto") return "#34d399";
      if (outcome === "nao_sei") return "#fbbf24";
      return "#ef4444";
    });
  }, [book.questions, userAnswers]);

  return (
    <div className="relative select-none shrink-0 flex items-center justify-center">
      {/* Glow azul sutil por trás do desenho */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-2 rounded-full bg-blue-500/20 blur-2xl"
      />

      <svg
        viewBox="0 0 240 165"
        className="relative w-[195px] sm:w-[225px] h-auto drop-shadow-[0_14px_22px_rgba(0,0,0,0.45)]"
        role="img"
        aria-label={`Ilustração do caderno aberto ${book.displayTitle}`}
      >
        <defs>
          <linearGradient id="cadernoCoverBlue" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="55%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id="pageLeftGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fcfaf4" />
            <stop offset="88%" stopColor="#fffdf9" />
            <stop offset="100%" stopColor="#e8e1d3" />
          </linearGradient>
          <linearGradient id="pageRightGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#eae3d5" />
            <stop offset="12%" stopColor="#fffdf9" />
            <stop offset="100%" stopColor="#f8f4eb" />
          </linearGradient>
          <linearGradient id="penBodyBlue" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
        </defs>

        {/* Capa dura azul aberta ao fundo */}
        <rect
          x="14"
          y="16"
          width="202"
          height="134"
          rx="10"
          fill="url(#cadernoCoverBlue)"
          stroke="#93c5fd"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />

        {/* Espessura de páginas embaixo da capa */}
        <rect x="20" y="21" width="190" height="125" rx="6" fill="#e5dec9" />

        {/* Página Esquerda (Questões e Marcações) */}
        <path
          d="M 22 22 H 114 V 142 H 22 Q 19 142 19 139 V 25 Q 19 22 22 22 Z"
          fill="url(#pageLeftGrad)"
        />
        {/* Margem azul delicada da folha esquerda */}
        <line x1="33" y1="24" x2="33" y2="140" stroke="#93c5fd" strokeWidth="0.9" strokeOpacity="0.7" />
        {/* Cabeçalho da página esquerda */}
        <rect x="38" y="31" width="64" height="5.5" rx="2.5" fill="#2563eb" fillOpacity="0.85" />
        <rect x="38" y="40" width="40" height="3" rx="1.5" fill="#94a3b8" fillOpacity="0.55" />

        {/* Linhas pautadas e alternativa marcada na esquerda */}
        {[52, 62, 72, 82, 92, 102, 112, 122].map((y, idx) => (
          <g key={y}>
            <line
              x1="38"
              y1={y}
              x2={idx % 3 === 2 ? 90 : 104}
              y2={y}
              stroke="#cbd5e1"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            {idx === 1 && (
              <rect
                x="38"
                y={y - 3}
                width="42"
                height="5"
                rx="2"
                fill="#60a5fa"
                fillOpacity="0.28"
              />
            )}
          </g>
        ))}

        {/* Círculo de visto fofo na folha esquerda */}
        <circle cx="96" cy="126" r="7.5" fill="#dbeafe" stroke="#3b82f6" strokeWidth="1.2" />
        <path
          d="M 92.5 126 L 95 128.5 L 99.8 123.5"
          fill="none"
          stroke="#2563eb"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Página Direita (Cartão-Resposta / Gabarito Vivo) */}
        <path
          d="M 116 22 H 208 Q 211 22 211 25 V 139 Q 211 142 208 142 H 116 V 22 Z"
          fill="url(#pageRightGrad)"
        />
        {/* Título Gabarito */}
        <rect x="128" y="30" width="44" height="4.5" rx="2" fill="#334155" fillOpacity="0.8" />
        <rect x="176" y="30" width="22" height="4.5" rx="2" fill="#3b82f6" fillOpacity="0.75" />
        <line x1="128" y1="40" x2="198" y2="40" stroke="#e2e8f0" strokeWidth="1" />

        {/* Grade viva do mini-gabarito na página direita */}
        {Array.from({ length: 15 }).map((_, i) => {
          const row = Math.floor(i / 3);
          const col = i % 3;
          const cx = 136 + col * 24;
          const cy = 53 + row * 15;
          const dotColor = sampleDots[i] || "#e2e8f0";
          return (
            <g key={i}>
              <rect x={cx - 8} y={cy - 1.5} width="8" height="3" rx="1.5" fill="#94a3b8" fillOpacity="0.45" />
              <circle cx={cx + 5} cy={cy} r="3.6" fill={dotColor} />
            </g>
          );
        })}

        {/* Barra de progresso na base da folha direita */}
        <rect x="128" y="128" width="70" height="4.5" rx="2.25" fill="#e2e8f0" />
        <rect
          x="128"
          y="128"
          width={Math.max(8, Math.round((book.progress / 100) * 70))}
          height="4.5"
          rx="2.25"
          fill="#3b82f6"
        />

        {/* Espiral Central (Argolas Prateadas) */}
        {[29, 43, 57, 71, 85, 99, 113, 127].map((y) => (
          <g key={y}>
            <circle cx="111.5" cy={y + 2} r="2" fill="#94a3b8" />
            <circle cx="118.5" cy={y + 2} r="2" fill="#94a3b8" />
            <path
              d={`M 110.5 ${y + 2} C 110.5 ${y - 2.5}, 119.5 ${y - 2.5}, 119.5 ${y + 2}`}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </g>
        ))}

        {/* Fita Marcadora Azul saindo por baixo do caderno */}
        <path
          d="M 164 142 L 164 159 L 170 154 L 176 159 L 176 142 Z"
          fill="#60a5fa"
        />

        {/* Caneta Azul Estilosa apoiada na lateral direita */}
        <g transform="translate(216 28) rotate(12)">
          <rect x="0" y="10" width="9" height="82" rx="4.5" fill="url(#penBodyBlue)" />
          <rect x="2.2" y="18" width="1.6" height="58" rx="0.8" fill="#bfdbfe" fillOpacity="0.55" />
          <rect x="7" y="16" width="2.8" height="22" rx="1.4" fill="#cbd5e1" />
          <polygon points="1.5,92 7.5,92 4.5,103" fill="#e2e8f0" />
          <polygon points="3.5,99 5.5,99 4.5,103" fill="#1e293b" />
        </g>
      </svg>
    </div>
  );
}

/**
 * Medidor circular duplo em SVG para Conclusão (anel externo azul) e Aproveitamento (interno).
 */
function PerformanceRingGauge({
  progress,
  accuracy,
  answered,
}: {
  progress: number;
  accuracy: number;
  answered: number;
}) {
  const outerR = 44;
  const outerC = 2 * Math.PI * outerR;
  const outerOffset = outerC - (Math.min(100, Math.max(0, progress)) / 100) * outerC;

  const innerR = 34;
  const innerC = 2 * Math.PI * innerR;
  const innerOffset = innerC - (Math.min(100, Math.max(0, accuracy)) / 100) * innerC;

  const accColor =
    answered === 0
      ? "#475569"
      : accuracy >= 70
      ? "#34d399"
      : accuracy >= 50
      ? "#fbbf24"
      : "#fb7185";

  return (
    <div className="relative w-[108px] h-[108px] shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 108 108" className="w-full h-full -rotate-90">
        {/* Trilhos de fundo */}
        <circle
          cx="54"
          cy="54"
          r={outerR}
          fill="none"
          stroke="rgba(255,255,255,0.07)"
          strokeWidth="6.5"
        />
        <circle
          cx="54"
          cy="54"
          r={innerR}
          fill="none"
          stroke="rgba(255,255,255,0.05)"
          strokeWidth="5.5"
        />

        {/* Progresso (Azul assinatura) */}
        <circle
          cx="54"
          cy="54"
          r={outerR}
          fill="none"
          stroke="#3b82f6"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={outerC}
          strokeDashoffset={outerOffset}
          className="transition-all duration-500"
        />

        {/* Aproveitamento */}
        {answered > 0 && (
          <circle
            cx="54"
            cy="54"
            r={innerR}
            fill="none"
            stroke={accColor}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={innerC}
            strokeDashoffset={innerOffset}
            className="transition-all duration-500"
          />
        )}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-medium text-white tabular-nums leading-none">
          {answered > 0 ? `${accuracy}%` : `${progress}%`}
        </span>
        <span className="text-[9.5px] text-slate-400 mt-1 leading-none">
          {answered > 0 ? "acerto" : "progresso"}
        </span>
      </div>
    </div>
  );
}

export default function SimuladosTab({
  questions,
  userAnswers,
  selectedSimuladoKey,
  onSelectSimuladoKey,
  onStartSimulado,
  onOpenDesempenho,
  config,
}: SimuladosTabProps) {
  const activeConfig = config ?? DEFAULT_SIMULADOS_CONFIG;
  const [searchTerm, setSearchTerm] = useState("");
  const [bancaFilter, setBancaFilter] = useState("todas");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("todos");
  const [expandedBancas, setExpandedBancas] = useState<Record<string, boolean>>({});
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [detailDisciplina, setDetailDisciplina] = useState<string>("todas");
  const [detailQFilter, setDetailQFilter] = useState<
    "todas" | "pendentes" | "nao_sei" | "erradas" | "acertos"
  >("todas");
  const [detailViewMode, setDetailViewMode] = useState<"grade" | "lista">("grade");
  const [hoveredQuestionIdx, setHoveredQuestionIdx] = useState<number | null>(null);

  const hasActiveFilter =
    Boolean(searchTerm.trim()) || bancaFilter !== "todas" || statusFilter !== "todos";

  const toggleBanca = (banca: string) => {
    setExpandedBancas((prev) => {
      const current = prev[banca] !== undefined ? prev[banca] : activeConfig.defaultTreeExpanded;
      return {
        ...prev,
        [banca]: !current,
      };
    });
  };

  // 1. Agrupa questões por Banca + Nome da Prova e ordena cada prova pela coluna Ordem
  const { booksByKey, bancaShelves, allBancas, overview } = useMemo(() => {
    const byProva = new Map<string, BancoQuestion[]>();

    for (const q of questions) {
      const provaName = String(q.prova ?? "").trim() || "Sem Prova";
      const list = byProva.get(provaName);
      if (list) list.push(q);
      else byProva.set(provaName, [q]);
    }

    const booksMap = new Map<string, SimuladoBook>();

    for (const [provaName, provaQuestions] of byProva.entries()) {
      // Verifica quais bancas não vazias aparecem nessa prova
      const bancaCounts = new Map<string, number>();
      for (const q of provaQuestions) {
        const b = getBancaName(q);
        if (b) bancaCounts.set(b, (bancaCounts.get(b) || 0) + 1);
      }

      const distinctBancas = Array.from(bancaCounts.keys());

      // Se a prova só tem 1 banca (ou nenhuma), mantém todas as questões juntas naquela prova
      // Se tiver mais de 1 banca distinta no mesmo nome de prova, separa por banca
      const gruposPorBanca = new Map<string, BancoQuestion[]>();

      if (distinctBancas.length <= 1) {
        const bancaLabel = distinctBancas[0] || "Outras Bancas";
        gruposPorBanca.set(bancaLabel, provaQuestions);
      } else {
        const dominantBanca =
          Array.from(bancaCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
          "Outras Bancas";
        for (const q of provaQuestions) {
          const b = getBancaName(q) || dominantBanca;
          const arr = gruposPorBanca.get(b);
          if (arr) arr.push(q);
          else gruposPorBanca.set(b, [q]);
        }
      }

      for (const [banca, rawList] of gruposPorBanca.entries()) {
        // Ordena estritamente pela coluna Ordem (fallback id)
        const orderedQuestions = sortQuestoesByOrdem(rawList);
        const key = `${banca}:::${provaName}`;

        if (!shouldShowBookInLibrary(orderedQuestions.length, banca, key, activeConfig)) {
          continue;
        }

        const override = activeConfig.bookOverrides[key];
        const typeCfg = override?.typeId
          ? activeConfig.simuladoTypes.find((t) => t.id === override.typeId)
          : undefined;

        let answered = 0;
        let correct = 0;
        let dontKnow = 0;
        let errors = 0;
        const discCounts = new Map<string, number>();
        const anoCounts = new Map<string, number>();

        for (const q of orderedQuestions) {
          const outcome = getAnswerOutcome(userAnswers[String(q.id)]);
          if (outcome) {
            answered += 1;
            if (outcome === "acerto") correct += 1;
            else if (outcome === "nao_sei") dontKnow += 1;
            else errors += 1;
          }
          const d = getDisciplinaName(q);
          discCounts.set(d, (discCounts.get(d) || 0) + 1);

          const rawAno = String(q.Ano ?? "").trim();
          if (rawAno) {
            const yearMatch = rawAno.match(/\b(19|20)\d{2}\b/);
            const yearLabel = yearMatch ? yearMatch[0] : rawAno;
            anoCounts.set(yearLabel, (anoCounts.get(yearLabel) || 0) + 1);
          }
        }

        const total = orderedQuestions.length;
        const answerableTotal = orderedQuestions.filter(
          (q) => !isQuestaoAnulada(q) || Boolean(userAnswers[String(q.id)])
        ).length;
        const remaining = Math.max(0, answerableTotal - answered);
        const progress =
          answerableTotal > 0
            ? Math.min(100, Math.round((answered / answerableTotal) * 100))
            : total > 0
            ? 100
            : 0;
        const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
        const status: StatusSimulado =
          answered === 0
            ? "nao_iniciado"
            : answerableTotal > 0 && answered >= answerableTotal
            ? "concluido"
            : "em_andamento";

        const disciplinaPrincipal =
          discCounts.size > 1
            ? `${Array.from(discCounts.entries()).sort((a, b) => b[1] - a[1])[0][0]} (+${
                discCounts.size - 1
              })`
            : Array.from(discCounts.keys())[0] || "Geral";

        const ano =
          anoCounts.size > 0
            ? Array.from(anoCounts.entries()).sort((a, b) => b[1] - a[1])[0][0]
            : undefined;

        booksMap.set(key, {
          key,
          banca,
          provaName,
          displayTitle: override?.customTitle || provaName,
          typeLabel: typeCfg?.label,
          durationMinutes: override?.durationMinutes ?? typeCfg?.defaultDurationMinutes,
          instructions: override?.instructions,
          paletteIndex: override?.paletteIndex ?? null,
          ano,
          disciplinaPrincipal,
          questions: orderedQuestions,
          answered,
          correct,
          errors,
          dontKnow,
          remaining,
          progress,
          accuracy,
          status,
        });
      }
    }

    // Agrupa os livros nas estantes por Banca
    const shelfMap = new Map<string, SimuladoBook[]>();
    for (const book of booksMap.values()) {
      const arr = shelfMap.get(book.banca);
      if (arr) arr.push(book);
      else shelfMap.set(book.banca, [book]);
    }

    const shelves: BancaShelf[] = Array.from(shelfMap.entries())
      .map(([banca, books]) => {
        const sortedBooks = [...books].sort((a, b) => {
          if (activeConfig.sortBooks === "questions_desc") {
            if (b.questions.length !== a.questions.length) {
              return b.questions.length - a.questions.length;
            }
          } else if (activeConfig.sortBooks === "year_desc") {
            const ya = Number(a.ano) || 0;
            const yb = Number(b.ano) || 0;
            if (yb !== ya) return yb - ya;
          } else if (activeConfig.sortBooks === "progress_desc") {
            if (b.progress !== a.progress) return b.progress - a.progress;
          }
          return a.displayTitle.localeCompare(b.displayTitle, "pt-BR", { numeric: true });
        });
        return {
          banca,
          books: sortedBooks,
          totalQuestoes: sortedBooks.reduce((s, b) => s + b.questions.length, 0),
          respondidas: sortedBooks.reduce((s, b) => s + b.answered, 0),
          acertos: sortedBooks.reduce((s, b) => s + b.correct, 0),
          concluidos: sortedBooks.filter((b) => b.status === "concluido").length,
        };
      })
      .sort((a, b) => {
        if (a.banca === "Outras Bancas" && b.banca !== "Outras Bancas") return 1;
        if (b.banca === "Outras Bancas" && a.banca !== "Outras Bancas") return -1;
        if (activeConfig.sortBancas === "cadernos_desc" && b.books.length !== a.books.length) {
          return b.books.length - a.books.length;
        }
        if (activeConfig.sortBancas === "questions_desc" && b.totalQuestoes !== a.totalQuestoes) {
          return b.totalQuestoes - a.totalQuestoes;
        }
        return a.banca.localeCompare(b.banca, "pt-BR");
      });

    const totalProvas = booksMap.size;
    const totalQuestoes = shelves.reduce((s, sh) => s + sh.totalQuestoes, 0);
    const totalRespondidas = shelves.reduce((s, sh) => s + sh.respondidas, 0);
    const totalAcertos = shelves.reduce((s, sh) => s + sh.acertos, 0);
    const aproveitamento =
      totalRespondidas > 0 ? Math.round((totalAcertos / totalRespondidas) * 100) : 0;

    return {
      booksByKey: booksMap,
      bancaShelves: shelves,
      allBancas: shelves.map((s) => s.banca),
      overview: {
        totalProvas,
        totalBancas: shelves.length,
        totalQuestoes,
        totalRespondidas,
        aproveitamento,
      },
    };
  }, [questions, userAnswers, activeConfig]);

  // 2. Filtragem por busca, banca e status
  const filteredShelves = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    return bancaShelves
      .filter((shelf) => bancaFilter === "todas" || shelf.banca === bancaFilter)
      .map((shelf) => {
        const filteredBooks = shelf.books.filter((book) => {
          if (statusFilter === "concluidos" && book.status !== "concluido") return false;
          if (statusFilter === "em_andamento" && book.status !== "em_andamento") return false;
          if (statusFilter === "nao_iniciados" && book.status !== "nao_iniciado") return false;

          if (term) {
            const matchProva =
              book.provaName.toLowerCase().includes(term) ||
              book.displayTitle.toLowerCase().includes(term);
            const matchBanca = book.banca.toLowerCase().includes(term);
            const matchDisc = book.disciplinaPrincipal.toLowerCase().includes(term);
            const matchAno = book.ano ? book.ano.includes(term) : false;
            const matchType = book.typeLabel ? book.typeLabel.toLowerCase().includes(term) : false;
            if (!matchProva && !matchBanca && !matchDisc && !matchAno && !matchType) return false;
          }

          return true;
        });

        return {
          ...shelf,
          books: filteredBooks,
        };
      })
      .filter((shelf) => shelf.books.length > 0);
  }, [bancaShelves, bancaFilter, statusFilter, searchTerm]);

  // 3. Visão detalhada de um simulado (Caderno Aberto)
  const selectedBook = useMemo(() => {
    if (!selectedSimuladoKey) return null;
    if (booksByKey.has(selectedSimuladoKey)) return booksByKey.get(selectedSimuladoKey) || null;
    // Retrocompatibilidade caso selectedSimuladoKey tenha sido apenas provaName
    for (const book of booksByKey.values()) {
      if (book.provaName === selectedSimuladoKey) return book;
    }
    return null;
  }, [selectedSimuladoKey, booksByKey]);

  const selectedBookDisciplines = useMemo(() => {
    if (!selectedBook) return [];
    const map = new Map<
      string,
      { name: string; total: number; answered: number; correct: number; errors: number }
    >();
    // Preserva a ordem oficial de aparição das matérias na prova
    for (const q of selectedBook.questions) {
      const name = getDisciplinaName(q);
      const ans = userAnswers[String(q.id)];
      const cur = map.get(name) || { name, total: 0, answered: 0, correct: 0, errors: 0 };
      cur.total += 1;
      if (ans) {
        cur.answered += 1;
        if (ans.isCorrect) cur.correct += 1;
        else cur.errors += 1;
      }
      map.set(name, cur);
    }
    return Array.from(map.values());
  }, [selectedBook, userAnswers]);

  if (selectedBook) {
    const palette = getPaletteForBanca(selectedBook.banca, selectedBook.paletteIndex);
    const nextUnansweredIdx = selectedBook.questions.findIndex(
      (q) => !isQuestaoAnulada(q) && !userAnswers[String(q.id)]
    );
    const startIdx =
      selectedBook.status === "concluido" || nextUnansweredIdx < 0
        ? 0
        : nextUnansweredIdx;

    const activeDiscFilter = selectedBookDisciplines.some((d) => d.name === detailDisciplina)
      ? detailDisciplina
      : "todas";

    const filteredDetailQuestions = selectedBook.questions
      .map((q, qi) => ({ q, qi }))
      .filter(({ q }) => {
        if (activeDiscFilter !== "todas" && getDisciplinaName(q) !== activeDiscFilter) {
          return false;
        }
        const outcome = getAnswerOutcome(userAnswers[String(q.id)]);
        const anulada = isQuestaoAnulada(q);
        if (detailQFilter === "pendentes") return !outcome && !anulada;
        if (detailQFilter === "nao_sei") return outcome === "nao_sei";
        if (detailQFilter === "erradas") return outcome === "erro";
        if (detailQFilter === "acertos") return outcome === "acerto";
        return true;
      });

    return (
      <div className="w-full min-w-0 space-y-5 sm:space-y-6">
        {/* Barra Superior de Navegação e Ações */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setDetailDisciplina("todas");
                setDetailQFilter("todas");
                setHoveredQuestionIdx(null);
                onSelectSimuladoKey(null);
              }}
              className="w-9 h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-slate-300 hover:text-white transition-colors shrink-0"
              aria-label="Voltar para lista de simulados"
            >
              <ArrowLeft size={16} />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                <span className={`font-medium ${palette.bancaText}`}>{selectedBook.banca}</span>
                {selectedBook.typeLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-300">{selectedBook.typeLabel}</span>
                  </>
                )}
                {selectedBook.ano && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{selectedBook.ano}</span>
                  </>
                )}
                {selectedBook.durationMinutes && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{selectedBook.durationMinutes} min</span>
                  </>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-medium text-white tracking-tight truncate">
                {selectedBook.displayTitle}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="min-h-[40px] sm:min-h-0 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-200 text-xs font-normal flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              title="Imprimir este simulado em formato compacto"
            >
              <Printer size={14} className="text-blue-400" />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDesempenho(selectedBook.questions)}
              className="min-h-[40px] sm:min-h-0 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-200 text-xs font-normal flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <BarChart3 size={14} className="text-blue-400" />
              <span>Desempenho</span>
            </button>

            <button
              type="button"
              onClick={() => onStartSimulado(selectedBook.questions, startIdx)}
              className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-0 px-4 sm:px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shadow-[0_6px_18px_rgba(37,99,235,0.28)]"
            >
              {selectedBook.status === "nao_iniciado" && (
                <>
                  <PlayCircle size={14} />
                  <span>Iniciar Prova</span>
                </>
              )}
              {selectedBook.status === "em_andamento" && (
                <>
                  <Clock3 size={14} />
                  <span>Continuar ({selectedBook.remaining} restantes)</span>
                </>
              )}
              {selectedBook.status === "concluido" && (
                <>
                  <CheckCircle2 size={14} />
                  <span>Rever Respostas</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* ── Mesa de Estudo com Desenho do Caderno Aberto + Anel de Desempenho ── */}
        <div
          className="relative rounded-2xl bg-[#202020] border border-white/[0.08] p-4 sm:p-6 overflow-hidden"
          style={{
            backgroundImage:
              "radial-gradient(rgba(96, 165, 250, 0.08) 1px, transparent 1px)",
            backgroundSize: "18px 18px",
          }}
        >
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            {/* Esquerda: Desenho Ilustrado do Caderno Aberto + Resumo */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 min-w-0 flex-1">
              <OpenCadernoIllustration book={selectedBook} userAnswers={userAnswers} />

              <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                <div className="inline-flex items-center gap-1.5 text-[11px] text-blue-400 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                  <span>Caderno de Questões · {selectedBook.banca}</span>
                </div>

                <h3 className="text-lg sm:text-xl font-medium text-white leading-snug [text-wrap:balance]">
                  {selectedBook.displayTitle}
                </h3>

                <p className="text-xs text-slate-400 leading-relaxed max-w-xl">
                  {selectedBook.instructions ||
                    `Caderno com ${selectedBook.questions.length} questões organizadas na ordem oficial da prova${
                      selectedBook.disciplinaPrincipal ? ` (${selectedBook.disciplinaPrincipal})` : ""
                    }.`}
                </p>

                <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs text-slate-400 tabular-nums">
                  <span>
                    <strong className="text-slate-200 font-medium">{selectedBook.progress}%</strong>{" "}
                    concluído
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="text-slate-200 font-medium">{selectedBook.remaining}</strong>{" "}
                    pendentes
                  </span>
                  {selectedBook.durationMinutes && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Tempo sugerido:{" "}
                        <strong className="text-slate-200 font-medium">
                          {selectedBook.durationMinutes} min
                        </strong>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Direita: Anel Duplo SVG + 4 Cards de Estatísticas */}
            <div className="flex flex-col sm:flex-row items-center gap-4 bg-[#191919]/85 border border-white/[0.07] rounded-2xl p-3.5 sm:p-4 shrink-0">
              <PerformanceRingGauge
                progress={selectedBook.progress}
                accuracy={selectedBook.accuracy}
                answered={selectedBook.answered}
              />

              <div className="grid grid-cols-2 gap-2 w-full sm:w-[210px]">
                <div className="rounded-xl px-3 py-2 bg-[#222222] border border-white/[0.06]">
                  <div className="text-[10.5px] text-slate-400">Questões</div>
                  <div className="text-base font-medium text-white tabular-nums">
                    {selectedBook.questions.length}
                  </div>
                </div>
                <div className="rounded-xl px-3 py-2 bg-[#222222] border border-white/[0.06]">
                  <div className="text-[10.5px] text-slate-400">Respondidas</div>
                  <div className="text-base font-medium text-blue-400 tabular-nums">
                    {selectedBook.answered}
                  </div>
                </div>
                <div className="rounded-xl px-3 py-2 bg-[#222222] border border-white/[0.06]">
                  <div className="text-[10.5px] text-slate-400">Acertos</div>
                  <div className="text-base font-medium text-emerald-400 tabular-nums">
                    {selectedBook.correct}
                  </div>
                </div>
                <div className="rounded-xl px-3 py-2 bg-[#222222] border border-white/[0.06]">
                  <div className="text-[10.5px] text-slate-400">Erros</div>
                  <div className="text-base font-medium text-rose-400 tabular-nums">
                    {selectedBook.errors}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Mapa Rápido por Disciplina dentro do Caderno ── */}
        {selectedBookDisciplines.length > 1 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">Disciplinas deste caderno</span>
              {activeDiscFilter !== "todas" && (
                <button
                  type="button"
                  onClick={() => setDetailDisciplina("todas")}
                  className="text-blue-400 hover:text-blue-300 text-[11px] transition-colors"
                >
                  Mostrar todas
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {selectedBookDisciplines.map((d) => {
                const isSelected = activeDiscFilter === d.name;
                const dPct = d.total > 0 ? Math.round((d.answered / d.total) * 100) : 0;
                const dAcc = d.answered > 0 ? Math.round((d.correct / d.answered) * 100) : null;
                return (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() => setDetailDisciplina(isSelected ? "todas" : d.name)}
                    className={`text-left rounded-xl p-2.5 border transition-colors ${
                      isSelected
                        ? "bg-blue-500/15 border-blue-400/45"
                        : "bg-[#202020] hover:bg-[#252525] border-white/[0.07]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs text-slate-200 font-medium truncate">
                        {d.name}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400 shrink-0 tabular-nums">
                        {d.total}q
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-white/[0.07] overflow-hidden mb-1">
                      <div
                        className="h-full rounded-full bg-blue-500 transition-all duration-300"
                        style={{ width: `${dPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                      <span>{d.answered}/{d.total} resp.</span>
                      {dAcc !== null && (
                        <span className={dAcc >= 70 ? "text-emerald-400" : dAcc >= 50 ? "text-amber-400" : "text-rose-400"}>
                          {dAcc}% acerto
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Cartão de Questões (Grade Tátil + Lista Legível) ── */}
        <div className="bg-[#202020] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4">
          {/* Cabeçalho */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3.5 border-b border-white/[0.06]">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm sm:text-base font-medium text-white">
                  Cartão de Questões
                </h3>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {filteredDetailQuestions.length}/{selectedBook.questions.length}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Clique em qualquer questão para abrir exatamente na ordem oficial da prova.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Filtro rápido por status */}
              <div className="flex items-center bg-[#161616] border border-white/[0.07] rounded-lg p-0.5 gap-0.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: "todas", label: `Todas (${selectedBook.questions.length})` },
                    { id: "pendentes", label: `Pendentes (${selectedBook.remaining})` },
                    { id: "nao_sei", label: `Não soube (${selectedBook.dontKnow})` },
                    { id: "erradas", label: `Erradas (${selectedBook.errors})` },
                    { id: "acertos", label: `Acertos (${selectedBook.correct})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setDetailQFilter(opt.id);
                      setHoveredQuestionIdx(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                      detailQFilter === opt.id
                        ? "bg-blue-600 text-white font-medium"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Alternar entre Grade e Lista */}
              <div
                className="flex items-center bg-[#161616] border border-white/[0.07] rounded-lg p-0.5 gap-0.5 shrink-0"
                role="group"
                aria-label="Modo de visualização do cartão"
              >
                <button
                  type="button"
                  onClick={() => setDetailViewMode("grade")}
                  className={`px-2.5 py-1 rounded-md text-[11px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    detailViewMode === "grade"
                      ? "bg-white/[0.1] text-white font-medium"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <LayoutGrid size={12} />
                  <span>Grade</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailViewMode("lista")}
                  className={`px-2.5 py-1 rounded-md text-[11px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    detailViewMode === "lista"
                      ? "bg-white/[0.1] text-white font-medium"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <List size={12} />
                  <span>Lista</span>
                </button>
              </div>
            </div>
          </div>

          {filteredDetailQuestions.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Nenhuma questão corresponde aos filtros selecionados.
            </div>
          ) : detailViewMode === "grade" ? (
            (() => {
              // Divide as questões em colunas contíguas por matéria, preservando a ordem oficial da prova
              const columns: Array<{
                key: string;
                disciplina: string;
                items: Array<{ q: BancoQuestion; qi: number; rawNum: string; paddedNum: string }>;
                correct: number;
                errors: number;
                dontKnow: number;
                pending: number;
                annulled: number;
              }> = [];

              for (const entry of filteredDetailQuestions) {
                const disc = getDisciplinaName(entry.q);
                const ordemNum = entry.q.Ordem ?? entry.q.ordem;
                const rawNum =
                  ordemNum !== undefined && ordemNum !== null && String(ordemNum).trim() !== ""
                    ? String(ordemNum).trim()
                    : String(entry.qi + 1);
                const paddedNum = /^\d+$/.test(rawNum) ? rawNum.padStart(2, "0") : rawNum;
                const outcome = getAnswerOutcome(userAnswers[String(entry.q.id)]);
                const anulada = isQuestaoAnulada(entry.q);

                let lastCol = columns[columns.length - 1];
                if (!lastCol || lastCol.disciplina !== disc) {
                  lastCol = {
                    key: `${disc}-${entry.qi}`,
                    disciplina: disc,
                    items: [],
                    correct: 0,
                    errors: 0,
                    dontKnow: 0,
                    pending: 0,
                    annulled: 0,
                  };
                  columns.push(lastCol);
                }

                lastCol.items.push({ ...entry, rawNum, paddedNum });
                if (anulada) lastCol.annulled += 1;
                else if (!outcome) lastCol.pending += 1;
                else if (outcome === "acerto") lastCol.correct += 1;
                else if (outcome === "nao_sei") lastCol.dontKnow += 1;
                else lastCol.errors += 1;
              }

              const totalAnnulledInBook = selectedBook.questions.some((q) => isQuestaoAnulada(q));
              const hoveredQ =
                hoveredQuestionIdx !== null ? selectedBook.questions[hoveredQuestionIdx] : undefined;

              return (
                <>
                  {/* ── Cartão em Colunas por Matéria com Bolinhas por Status ── */}
                  <div className="flex flex-col md:flex-row md:flex-wrap items-stretch gap-3">
                    {columns.map((col) => {
                      const firstNum = col.items[0]?.paddedNum ?? "";
                      const lastNum = col.items[col.items.length - 1]?.paddedNum ?? "";
                      const rangeLabel =
                        col.items.length > 1 ? `${firstNum}–${lastNum}` : firstNum;
                      const isColFocused = activeDiscFilter === col.disciplina;
                      const totalInCol = col.items.length;
                      const correctPct = totalInCol > 0 ? (col.correct / totalInCol) * 100 : 0;
                      const errorsPct = totalInCol > 0 ? (col.errors / totalInCol) * 100 : 0;
                      const dontKnowPct = totalInCol > 0 ? (col.dontKnow / totalInCol) * 100 : 0;

                      // Proporção balanceada para que colunas curtas (10q) e longas (40q) fiquem harmônicas
                      const flexWeight =
                        columns.length === 1
                          ? 1
                          : Math.max(1.15, Math.min(3.6, totalInCol / 10));
                      const minBasisPx =
                        columns.length === 1
                          ? 260
                          : totalInCol >= 25
                          ? 280
                          : totalInCol >= 12
                          ? 210
                          : 175;

                      return (
                        <div
                          key={col.key}
                          style={{
                            flex: `${flexWeight} 1 ${minBasisPx}px`,
                          }}
                          className={`min-w-0 rounded-xl border p-3 sm:p-3.5 flex flex-col gap-3 transition-colors ${
                            isColFocused
                              ? "bg-blue-500/[0.06] border-blue-400/35"
                              : "bg-[#181818] border-white/[0.07]"
                          }`}
                        >
                          {/* Cabeçalho da Coluna da Matéria */}
                          <div className="space-y-2 pb-2.5 border-b border-white/[0.06]">
                            <button
                              type="button"
                              onClick={() =>
                                setDetailDisciplina(
                                  isColFocused ? "todas" : col.disciplina
                                )
                              }
                              title={`Filtrar apenas ${col.disciplina}`}
                              className="w-full text-left group/hdr flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-medium text-slate-100 group-hover/hdr:text-blue-300 transition-colors leading-snug truncate">
                                  {col.disciplina}
                                </div>
                                <div className="text-[10.5px] font-mono text-slate-400 tabular-nums mt-0.5 flex items-center gap-1.5">
                                  <span>{rangeLabel}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {totalInCol} {totalInCol === 1 ? "questão" : "questões"}
                                  </span>
                                </div>
                              </div>

                              <div className="shrink-0 flex items-center gap-1.5 text-[10.5px] font-mono tabular-nums pt-0.5">
                                {col.correct > 0 && (
                                  <span className="text-emerald-400" title={`${col.correct} acertos`}>
                                    {col.correct}✓
                                  </span>
                                )}
                                {col.errors > 0 && (
                                  <span className="text-red-400" title={`${col.errors} erros`}>
                                    {col.errors}✗
                                  </span>
                                )}
                                {col.dontKnow > 0 && (
                                  <span className="text-amber-300" title={`${col.dontKnow} não soube responder`}>
                                    {col.dontKnow}?
                                  </span>
                                )}
                                {col.pending > 0 && (
                                  <span className="text-slate-400" title={`${col.pending} pendentes`}>
                                    {col.pending}
                                  </span>
                                )}
                              </div>
                            </button>

                            {/* Barra fina proporcional Verde / Vermelho / Amarelo (sobre trilho cinza de pendentes) */}
                            <div
                              className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden flex"
                              aria-hidden="true"
                            >
                              {col.correct > 0 && (
                                <div
                                  className="h-full bg-emerald-500 transition-all duration-300"
                                  style={{ width: `${correctPct}%` }}
                                />
                              )}
                              {col.errors > 0 && (
                                <div
                                  className="h-full bg-red-500 transition-all duration-300"
                                  style={{ width: `${errorsPct}%` }}
                                />
                              )}
                              {col.dontKnow > 0 && (
                                <div
                                  className="h-full bg-amber-400 transition-all duration-300"
                                  style={{ width: `${dontKnowPct}%` }}
                                />
                              )}
                            </div>
                          </div>

                          {/* Grade de Bolinhas na Ordem Oficial */}
                          <div className="flex flex-wrap gap-2 content-start">
                            {col.items.map(({ q, qi, rawNum, paddedNum }) => {
                              const ans = userAnswers[String(q.id)];
                              const outcome = getAnswerOutcome(ans);
                              const anulada = isQuestaoAnulada(q);
                              const isNextUp = qi === nextUnansweredIdx && !anulada && !outcome;

                              const userLetter = ans?.lastAnswer
                                ? String(ans.lastAnswer).trim().charAt(0).toUpperCase()
                                : "";
                              const rawGab = q.respostaCorreta || q.Gabarito || "";
                              const gabLetter = rawGab
                                ? String(rawGab).trim().charAt(0).toUpperCase()
                                : "";

                              const bubbleCls = anulada
                                ? "bg-slate-800/75 border-dashed border-slate-500/80 text-slate-300 hover:bg-slate-700/80 hover:border-slate-400"
                                : outcome === "acerto"
                                ? "bg-emerald-500 border-emerald-300/70 text-emerald-950 hover:bg-emerald-400 shadow-[0_1px_4px_rgba(16,185,129,0.28)]"
                                : outcome === "erro"
                                ? "bg-red-500 border-red-300/70 text-white hover:bg-red-400 shadow-[0_1px_4px_rgba(239,68,68,0.28)]"
                                : outcome === "nao_sei"
                                ? "bg-amber-400 border-amber-200/80 text-amber-950 hover:bg-amber-300 shadow-[0_1px_4px_rgba(251,191,36,0.28)]"
                                : "bg-white/[0.03] border-dashed border-slate-500/75 text-slate-300 hover:bg-white/[0.08] hover:border-slate-300 hover:text-white";

                              const statusText = anulada
                                ? "Anulada"
                                : outcome === "acerto"
                                ? `Acerto${userLetter ? ` (${userLetter})` : ""}`
                                : outcome === "nao_sei"
                                ? "Não soube responder"
                                : outcome === "erro"
                                ? `Erro${userLetter ? ` (${userLetter}` : ""}${
                                    gabLetter && gabLetter !== userLetter
                                      ? ` → Gab. ${gabLetter}`
                                      : ""
                                  }${userLetter ? ")" : ""}`
                                : isNextUp
                                ? "Pendente · Próxima"
                                : "Pendente";

                              return (
                                <button
                                  key={q.id}
                                  type="button"
                                  onClick={() => onStartSimulado(selectedBook.questions, qi)}
                                  onMouseEnter={() => setHoveredQuestionIdx(qi)}
                                  onMouseLeave={() =>
                                    setHoveredQuestionIdx((prev) => (prev === qi ? null : prev))
                                  }
                                  onFocus={() => setHoveredQuestionIdx(qi)}
                                  onBlur={() =>
                                    setHoveredQuestionIdx((prev) => (prev === qi ? null : prev))
                                  }
                                  title={`Questão ${rawNum} · ${col.disciplina} · ${statusText}`}
                                  aria-label={`Questão ${rawNum}, ${col.disciplina}, ${statusText}`}
                                  className={`w-8 h-8 sm:w-[34px] sm:h-[34px] rounded-full border font-mono text-[11px] font-semibold tabular-nums flex items-center justify-center transition-all duration-150 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#181818] ${bubbleCls} ${
                                    isNextUp
                                      ? "ring-2 ring-blue-400 ring-offset-2 ring-offset-[#181818]"
                                      : ""
                                  }`}
                                >
                                  {anulada ? (
                                    <span
                                      className="relative inline-flex items-center justify-center"
                                      aria-hidden="true"
                                    >
                                      <Lock size={13} className="text-slate-300" />
                                      <X
                                        size={10}
                                        strokeWidth={3}
                                        className="absolute -bottom-1 -right-1.5 text-red-400 bg-[#181818] rounded-full p-[0.5px]"
                                      />
                                    </span>
                                  ) : (
                                    paddedNum
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Barra inferior viva: legenda discreta ou prévia instantânea da questão em foco */}
                  {hoveredQ && hoveredQuestionIdx !== null ? (
                    (() => {
                      const rawNum =
                        hoveredQ.Ordem ?? hoveredQ.ordem ?? String(hoveredQuestionIdx + 1);
                      const disc = getDisciplinaName(hoveredQ);
                      const snippet = getQuestionSnippet(hoveredQ);
                      const outcome = getAnswerOutcome(userAnswers[String(hoveredQ.id)]);
                      const anulada = isQuestaoAnulada(hoveredQ);
                      const statusLabel = anulada
                        ? "Anulada"
                        : outcome === "acerto"
                        ? "Acerto"
                        : outcome === "nao_sei"
                        ? "Não soube responder"
                        : outcome === "erro"
                        ? "Erro"
                        : "Pendente";
                      const statusCls = anulada
                        ? "text-slate-300"
                        : outcome === "acerto"
                        ? "text-emerald-400"
                        : outcome === "nao_sei"
                        ? "text-amber-300"
                        : outcome === "erro"
                        ? "text-red-400"
                        : "text-slate-400";

                      return (
                        <div className="pt-3 border-t border-white/[0.06] flex items-center gap-2 text-xs text-slate-300 min-w-0">
                          <span className="font-mono text-blue-400 shrink-0 tabular-nums">
                            Q.{String(rawNum).padStart(2, "0")}
                          </span>
                          <span className="text-slate-500 shrink-0" aria-hidden="true">
                            ·
                          </span>
                          <span className={`font-medium shrink-0 ${statusCls}`}>
                            {statusLabel}
                          </span>
                          <span className="text-slate-500 shrink-0" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-300 font-medium shrink-0 max-w-[180px] truncate">
                            {disc}
                          </span>
                          <span className="text-slate-500 shrink-0" aria-hidden="true">
                            —
                          </span>
                          <span className="text-slate-400 truncate">{snippet}</span>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full bg-emerald-500 border border-emerald-300/70 inline-block"
                        />
                        <span>Acerto</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full bg-red-500 border border-red-300/70 inline-block"
                        />
                        <span>Erro</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full bg-amber-400 border border-amber-200/80 inline-block"
                        />
                        <span>Não soube</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full bg-white/[0.03] border border-dashed border-slate-500/80 inline-block"
                        />
                        <span>Pendente</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full bg-white/[0.03] border border-dashed border-slate-500/80 ring-2 ring-blue-400 ring-offset-1 ring-offset-[#202020] inline-block"
                        />
                        <span>Próxima</span>
                      </span>
                      {totalAnnulledInBook && (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="w-4 h-4 rounded-full bg-slate-800/75 border border-dashed border-slate-500/80 inline-flex items-center justify-center relative"
                          >
                            <Lock size={9} className="text-slate-300" />
                            <X
                              size={7}
                              strokeWidth={3}
                              className="absolute -bottom-0.5 -right-0.5 text-red-400 bg-[#202020] rounded-full"
                            />
                          </span>
                          <span>Anulada</span>
                        </span>
                      )}
                      <span className="text-slate-500">
                        Passe o mouse sobre uma bolinha para ver a prévia
                      </span>
                    </div>
                  )}
                </>
              );
            })()
          ) : (
            /* ── Lista Legível (Estilo Notion, sem truncamento apertado) ── */
            <div className="rounded-xl border border-white/[0.07] bg-[#181818] divide-y divide-white/[0.06] overflow-hidden">
              {filteredDetailQuestions.map(({ q, qi }) => {
                const ans = userAnswers[String(q.id)];
                const outcome = getAnswerOutcome(ans);
                const anulada = isQuestaoAnulada(q);
                const isNextUp = qi === nextUnansweredIdx && !anulada && !outcome;
                const ordemNum = q.Ordem ?? q.ordem;
                const rawNum =
                  ordemNum !== undefined && ordemNum !== null && String(ordemNum).trim() !== ""
                    ? String(ordemNum).trim()
                    : String(qi + 1);
                const paddedNum = /^\d+$/.test(rawNum) ? rawNum.padStart(2, "0") : rawNum;
                const disc = getDisciplinaName(q);
                const snippet = getQuestionSnippet(q);
                const metaParts = [disc, q.tema, q.dificuldade].filter(Boolean);

                const userLetter = ans?.lastAnswer
                  ? String(ans.lastAnswer).trim().charAt(0).toUpperCase()
                  : "";
                const rawGab = q.respostaCorreta || q.Gabarito || "";
                const gabLetter = rawGab ? String(rawGab).trim().charAt(0).toUpperCase() : "";

                const badgeCls = anulada
                  ? "bg-slate-800/75 text-slate-300 border-dashed border-slate-500/80"
                  : outcome === "acerto"
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : outcome === "nao_sei"
                  ? "bg-amber-400/20 text-amber-300 border-amber-400/45"
                  : outcome === "erro"
                  ? "bg-red-500/15 text-red-300 border-red-500/30"
                  : isNextUp
                  ? "bg-blue-600/25 text-blue-200 border-dashed border-blue-400"
                  : "bg-white/[0.03] text-slate-300 border-dashed border-slate-500/70 group-hover:border-slate-300 group-hover:text-white";

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onStartSimulado(selectedBook.questions, qi)}
                    className={`group w-full text-left px-3.5 py-3 flex items-center gap-3.5 transition-colors ${
                      isNextUp ? "bg-blue-500/[0.07] hover:bg-blue-500/[0.12]" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-full border font-mono text-xs font-medium tabular-nums flex items-center justify-center shrink-0 transition-colors ${badgeCls}`}
                    >
                      {anulada ? (
                        <span className="relative inline-flex items-center justify-center" aria-hidden="true">
                          <Lock size={13} className="text-slate-300" />
                          <X
                            size={10}
                            strokeWidth={3}
                            className="absolute -bottom-1 -right-1.5 text-red-400 bg-[#181818] rounded-full p-[0.5px]"
                          />
                        </span>
                      ) : (
                        paddedNum
                      )}
                    </span>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs sm:text-[13px] text-slate-200 group-hover:text-white truncate transition-colors">
                        {snippet}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {metaParts.join(" · ")}
                      </p>
                    </div>

                    <div className="shrink-0 flex items-center gap-2.5 text-xs tabular-nums">
                      {anulada ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                          <span className="hidden sm:inline">Anulada</span>
                        </span>
                      ) : outcome === "acerto" ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-300">
                          <span>Resp. {userLetter || "✓"}</span>
                          <Check size={13} className="text-emerald-400" />
                        </span>
                      ) : outcome === "nao_sei" ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-300 font-medium">
                          <span>Não soube</span>
                        </span>
                      ) : outcome === "erro" ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono">
                          <span className="text-red-300">Marcou {userLetter || "✗"}</span>
                          {gabLetter && gabLetter !== userLetter && (
                            <span className="hidden sm:inline text-emerald-300">
                              · Gab. {gabLetter}
                            </span>
                          )}
                          <X size={13} className="text-red-400" />
                        </span>
                      ) : isNextUp ? (
                        <span className="text-[11px] font-medium text-blue-400">
                          Próxima
                        </span>
                      ) : null}

                      <ChevronRight
                        size={14}
                        className="text-slate-600 group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <PrintSimuladoModal
          isOpen={showPrintModal}
          onClose={() => setShowPrintModal(false)}
          questions={selectedBook.questions}
          title={selectedBook.displayTitle}
          subTitle={[selectedBook.banca, selectedBook.typeLabel, selectedBook.ano].filter(Boolean).join(" · ")}
        />
      </div>
    );
  }

  // 4. Estante Principal de eBooks 3D agrupados por Banca e Nome da Prova
  return (
    <div className="w-full min-w-0 space-y-5 sm:space-y-6">
      {/* Árvore de Bancas no estilo do Explorador de Decks (Flashcards 3D) */}
      <div className="bg-[#202020] border border-white/[0.07] rounded-xl overflow-hidden w-full min-w-0">
        {/* Barra superior da árvore + busca e filtros */}
        <div className="px-3 sm:px-3.5 pt-3.5 pb-3 border-b border-white/[0.06] space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 min-w-0 flex-1">
              <span className="text-sm sm:text-xs font-normal tracking-wide text-slate-200 truncate">
                Explorador de Simulados
              </span>
              <span className="text-xs sm:text-[11px] font-light text-slate-400 sm:text-slate-500 tabular-nums break-words">
                {overview.totalBancas} {overview.totalBancas === 1 ? "banca" : "bancas"} ·{" "}
                {overview.totalProvas} {overview.totalProvas === 1 ? "caderno" : "cadernos"} ·{" "}
                {overview.totalRespondidas}/{overview.totalQuestoes} resp.
                {overview.totalRespondidas > 0 ? ` · ${overview.aproveitamento}% acerto` : ""}
              </span>
            </div>

            {!hasActiveFilter && filteredShelves.length > 0 && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const allOpen: Record<string, boolean> = {};
                    for (const sh of filteredShelves) {
                      allOpen[sh.banca] = true;
                    }
                    setExpandedBancas(allOpen);
                  }}
                  title="Expandir toda a árvore"
                  aria-label="Expandir toda a árvore"
                  className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <ChevronsUpDown size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const allClosed: Record<string, boolean> = {};
                    for (const sh of filteredShelves) {
                      allClosed[sh.banca] = false;
                    }
                    setExpandedBancas(allClosed);
                  }}
                  title="Recolher árvore"
                  aria-label="Recolher árvore"
                  className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <ChevronsDownUp size={13} />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
            <div className="relative flex-1">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar prova, banca, ano ou disciplina..."
                className="w-full bg-[#141414] border border-white/[0.08] rounded-lg py-1.5 pl-8 pr-7 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-white/20 transition-colors"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                value={bancaFilter}
                onChange={(e) => setBancaFilter(e.target.value)}
                aria-label="Filtrar por banca"
                className="bg-[#141414] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-white/20 transition-colors"
              >
                <option value="todas">Todas as bancas</option>
                {allBancas.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <div className="flex items-center bg-[#141414] border border-white/[0.08] rounded-lg p-0.5 gap-0.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: "todos", label: "Todos" },
                    { id: "nao_iniciados", label: "Não iniciados" },
                    { id: "em_andamento", label: "Em andamento" },
                    { id: "concluidos", label: "Concluídos" },
                  ] as { id: StatusFilter; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-md text-[11.5px] transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === opt.id
                        ? "bg-white/[0.1] text-white font-normal"
                        : "text-slate-400 hover:text-slate-200 font-light"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Corpo da Árvore */}
        <div className="p-2 space-y-0.5">
          {filteredShelves.length === 0 ? (
            <div className="py-14 text-center space-y-1.5">
              <p className="text-xs text-slate-400 font-light">
                Nenhum simulado disponível encontrado com esses filtros.
              </p>
              <p className="text-[11px] text-slate-500 font-light">
                Tente ajustar a banca, o status ou o termo pesquisado.
              </p>
            </div>
          ) : (
            filteredShelves.map((shelf) => {
              const shelfQuestoes = shelf.books.reduce((s, b) => s + b.questions.length, 0);
              const shelfRespondidas = shelf.books.reduce((s, b) => s + b.answered, 0);
              const shelfAcertos = shelf.books.reduce((s, b) => s + b.correct, 0);
              const shelfAcc =
                shelfRespondidas > 0 ? Math.round((shelfAcertos / shelfRespondidas) * 100) : 0;
              const explicitToggle = expandedBancas[shelf.banca];
              const isExpanded =
                hasActiveFilter ||
                (explicitToggle !== undefined ? explicitToggle : activeConfig.defaultTreeExpanded);

              return (
                <section key={shelf.banca} className="select-none">
                  {/* Linha da Banca no mesmo visual do DeckTreeNodeItem */}
                  <button
                    type="button"
                    onClick={() => toggleBanca(shelf.banca)}
                    aria-expanded={isExpanded}
                    className={`w-full group relative flex items-center gap-1 rounded-md px-1.5 py-1.5 sm:py-1 text-left transition-colors cursor-pointer ${
                      isExpanded
                        ? "bg-white/[0.08] text-slate-100"
                        : "text-slate-300 hover:bg-white/[0.04] hover:text-slate-100"
                    }`}
                  >
                    <span className="w-5 h-5 flex items-center justify-center rounded text-slate-500 group-hover:text-slate-200 shrink-0 transition-colors">
                      <ChevronRight
                        size={13}
                        className={`transition-transform duration-150 ${
                          isExpanded ? "rotate-90 text-slate-300" : ""
                        }`}
                      />
                    </span>

                    <span className="text-slate-400 shrink-0">
                      {isExpanded ? (
                        <FolderOpen size={14} className="stroke-[1.6]" />
                      ) : (
                        <Folder size={14} className="stroke-[1.6]" />
                      )}
                    </span>

                    <span
                      className={`flex-1 min-w-0 truncate text-[12.5px] leading-snug pl-0.5 ${
                        isExpanded ? "font-normal text-white" : "font-light text-slate-300"
                      }`}
                    >
                      {shelf.banca}
                    </span>

                    <span className="hidden sm:inline text-[11px] font-light text-slate-500 tabular-nums shrink-0 pr-1.5">
                      {shelfQuestoes} qs · {shelfRespondidas} resp.
                      {shelfRespondidas > 0 ? ` · ${shelfAcc}%` : ""}
                    </span>

                    <span
                      className="text-[11px] font-light text-slate-500 tabular-nums shrink-0 px-1"
                      title={`${shelf.books.length} ${
                        shelf.books.length === 1 ? "caderno" : "cadernos"
                      }`}
                    >
                      {shelf.books.length}
                    </span>
                  </button>

                  {/* Vitrine da coleção de simulados em 3D */}
                  {isExpanded && (
                    <div className="ml-1.5 sm:ml-3 pl-2.5 sm:pl-3 border-l border-white/[0.07] mt-1 mb-3 pt-2.5 pb-1 pr-0.5 sm:pr-1">
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                        {shelf.books.map((book, idx) => (
                          <Ebook3DCard
                            key={book.key}
                            book={book}
                            palette={getPaletteForBanca(shelf.banca, book.paletteIndex)}
                            index={idx}
                            onClick={() => onSelectSimuladoKey(book.key)}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>

        {/* Rodapé discreto */}
        <div className="px-3.5 py-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-light">
          <span>
            Exibindo provas com {activeConfig.minQuestionsToShow}+ questões, ordenadas pela coluna Ordem
          </span>
          <span className="tabular-nums">
            {filteredShelves.reduce((acc, sh) => acc + sh.books.length, 0)} cadernos visíveis
          </span>
        </div>
      </div>
    </div>
  );
}
