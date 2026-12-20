"use client";

import React, { useMemo, useState } from "react";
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
  Ban,
  Printer,
  Sparkles,
  LayoutGrid,
  List,
} from "lucide-react";
import type { BancoQuestion } from "./QuestionsTable";
import { PrintSimuladoModal } from "./PrintSimuladoModal";
import { getQuestaoBloqueioMeta, getQuestaoStatusBloqueio, isQuestaoBloqueada, sortQuestoesByOrdem } from "../../lib/questionService";
import {
  DEFAULT_SIMULADOS_CONFIG,
  shouldShowBookInLibrary,
  type SimuladosConfig,
} from "../../lib/simuladosConfig";

export interface SimuladoUserAnswer {
  isCorrect: boolean;
  lastAnswer: string;
  errorCount: number;
  timestamp: number;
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
  coverBg: string;
  spineBg: string;
  stickerStripe: string;
  bancaText: string;
  accentBorder: string;
  softGlow: string;
}

const SIGNATURE_BLUE_PALETTE: CoverPalette = {
  coverBg: "from-blue-500 via-blue-600 to-blue-700",
  spineBg: "bg-blue-700",
  stickerStripe: "bg-blue-500",
  bancaText: "text-blue-400",
  accentBorder: "border-blue-400/35",
  softGlow: "bg-blue-500/15",
};

const COVER_PALETTES: CoverPalette[] = [
  SIGNATURE_BLUE_PALETTE,
  {
    coverBg: "from-sky-500 via-blue-500 to-blue-600",
    spineBg: "bg-blue-700",
    stickerStripe: "bg-sky-500",
    bancaText: "text-blue-400",
    accentBorder: "border-sky-400/35",
    softGlow: "bg-blue-500/15",
  },
  {
    coverBg: "from-indigo-500 via-blue-600 to-indigo-700",
    spineBg: "bg-indigo-800",
    stickerStripe: "bg-indigo-500",
    bancaText: "text-blue-400",
    accentBorder: "border-indigo-400/35",
    softGlow: "bg-blue-500/15",
  },
  {
    coverBg: "from-cyan-500 via-sky-600 to-blue-600",
    spineBg: "bg-sky-700",
    stickerStripe: "bg-cyan-500",
    bancaText: "text-blue-400",
    accentBorder: "border-cyan-400/35",
    softGlow: "bg-blue-500/15",
  },
  {
    coverBg: "from-blue-400 via-blue-500 to-indigo-600",
    spineBg: "bg-blue-700",
    stickerStripe: "bg-blue-400",
    bancaText: "text-blue-400",
    accentBorder: "border-blue-400/35",
    softGlow: "bg-blue-500/15",
  },
  {
    coverBg: "from-slate-500 via-blue-600 to-slate-700",
    spineBg: "bg-slate-700",
    stickerStripe: "bg-blue-500",
    bancaText: "text-blue-400",
    accentBorder: "border-blue-400/35",
    softGlow: "bg-blue-500/15",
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
      <div className="flex items-center justify-between gap-1.5 mb-1.5 min-h-[20px]">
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
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            <span>Novo</span>
          </span>
        )}
      </div>

      {/* ── Palco do Caderninho 3D Azul ── */}
      <div className="relative w-full py-2 flex flex-col items-center justify-center overflow-visible">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute w-20 h-20 rounded-full ${palette.softGlow} blur-xl opacity-70 group-hover:opacity-100 transition-opacity duration-300`}
        />

        {/* Lift hover separado do palco perspective 3D (Chromium-safe) */}
        <div className="transition-transform duration-300 ease-out group-hover:-translate-y-1">
          <div
            className="relative mx-auto w-[68px] sm:w-[74px] h-[86px] sm:h-[94px]"
            style={{ perspective: "750px" }}
          >
            {/* Caderninho 3D inclinado gentilmente (entreabre no hover) */}
            <div
              style={{ transformStyle: "preserve-3d" }}
              className="relative w-full h-full transition-transform duration-300 ease-out [transform:rotateX(5deg)_rotateY(-18deg)] group-hover:[transform:rotateX(2deg)_rotateY(-8deg)]"
            >
              {/* 1. Contracapa (z = -5px) */}
              <div
                aria-hidden="true"
                style={{ transform: "translateZ(-5px)" }}
                className={`absolute inset-0 rounded-r-[9px] rounded-l-[3px] bg-gradient-to-br ${palette.coverBg} border border-blue-300/30`}
              />

              {/* 2. Lombada / lateral esquerda (x = 0) */}
              <div
                aria-hidden="true"
                style={{ transform: "rotateY(-90deg)" }}
                className={`absolute top-[1px] bottom-[1px] -left-[5px] w-[10px] rounded-l-[2px] ${palette.spineBg} border-y border-blue-300/25`}
              />

              {/* 3. Bloco direito de folhas creme */}
              <div
                aria-hidden="true"
                style={{
                  transform: "translateZ(-1px) rotateY(90deg)",
                  backgroundImage:
                    "repeating-linear-gradient(to right, #fffcf5 0px, #fffcf5 1.5px, #e6dcc7 1.5px, #e6dcc7 3px)",
                }}
                className="absolute top-[4px] bottom-[4px] -right-[4px] w-[8px] rounded-[1px]"
              />

              {/* 4. Topo das folhas creme */}
              <div
                aria-hidden="true"
                style={{
                  transform: "translateZ(-1px) rotateX(90deg)",
                  backgroundImage:
                    "repeating-linear-gradient(to bottom, #fffcf5 0px, #fffcf5 1.5px, #e6dcc7 1.5px, #e6dcc7 3px)",
                }}
                className="absolute left-[3px] right-[3px] -top-[2px] h-[8px]"
              />

              {/* 5. Base das folhas creme */}
              <div
                aria-hidden="true"
                style={{
                  transform: "translateZ(-1px) rotateX(-90deg)",
                  backgroundImage:
                    "repeating-linear-gradient(to bottom, #f5efe2 0px, #f5efe2 1.5px, #dcd1b9 1.5px, #dcd1b9 3px)",
                }}
                className="absolute left-[3px] right-[3px] -bottom-[2px] h-[8px]"
              />

              {/* 6. Folha pautada interna (aparece quando a capa entreabre no hover) */}
              <div
                aria-hidden="true"
                style={{ transform: "translateZ(2px)" }}
                className="absolute inset-y-[3px] left-[3px] right-[2px] rounded-r-[7px] bg-[#fffdf8] border border-stone-200 p-1.5 flex flex-col justify-between overflow-hidden"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[5.5px] font-mono text-stone-500 border-b border-blue-200 pb-0.5">
                    <span>Q.01</span>
                    <span>{book.questions.length}Q</span>
                  </div>
                  <div className="h-[1.5px] w-full bg-blue-200/80 rounded-full" />
                  <div className="h-[1.5px] w-5/6 bg-blue-200/70 rounded-full" />
                  <div className="h-[1.5px] w-4/5 bg-blue-200/70 rounded-full" />
                  <div className="h-[1.5px] w-3/4 bg-blue-200/60 rounded-full" />
                </div>
                <div className="flex items-center justify-end gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500/80" />
                  <span className="text-[5px] font-mono text-stone-400">p. 01</span>
                </div>
              </div>

              {/* 7. Capa frontal articulada com etiqueta clara */}
              <div
                style={{
                  transformOrigin: "left center",
                  transformStyle: "preserve-3d",
                }}
                className="relative w-full h-full transition-transform duration-300 ease-out [transform:translateZ(4px)] group-hover:[transform:translateZ(4px)_rotateY(-22deg)]"
              >
                <div
                  className={`relative w-full h-full rounded-r-[9px] rounded-l-[3px] bg-gradient-to-br ${palette.coverBg} border border-blue-300/40 shadow-[2px_4px_10px_rgba(0,0,0,0.22)] p-1.5 pl-2.5 flex flex-col justify-between overflow-hidden`}
                >
                  {/* Reflexo sutil */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-white/25"
                  />

                  {/* Fita marcadora */}
                  {book.status !== "nao_iniciado" && (
                    <div
                      aria-hidden="true"
                      style={{
                        clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 76%, 0 100%)",
                      }}
                      className={`absolute top-0 right-1.5 w-2 h-3 shadow-sm ${
                        isConcluido ? "bg-emerald-300" : "bg-amber-300"
                      }`}
                    />
                  )}

                  {/* Etiqueta creme de caderno no centro */}
                  <div className="relative my-auto mx-0.5 rounded-[5px] bg-[#fffdf8] shadow-sm border border-blue-100 overflow-hidden">
                    <div className={`h-1 w-full ${palette.stickerStripe}`} />
                    <div className="px-1.5 py-1 text-center space-y-0.5">
                      <div className="text-[5.5px] font-semibold uppercase tracking-wider text-blue-600 truncate">
                        {book.banca}
                      </div>
                      <div className="text-[6.5px] font-semibold text-slate-800 leading-[1.15] line-clamp-2">
                        {book.displayTitle}
                      </div>
                      <div className="text-[5.5px] font-mono text-slate-400">
                        {book.ano || `${book.questions.length}q`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 8. Arames espirais prateados na lombada esquerda */}
              <div
                aria-hidden="true"
                style={{ transform: "translateZ(6px)" }}
                className="pointer-events-none absolute inset-y-2 -left-[4px] flex flex-col justify-between py-0.5"
              >
                {[0, 1, 2, 3, 4].map((ring) => (
                  <div
                    key={ring}
                    className="w-[9px] h-[4px] rounded-full bg-gradient-to-b from-white via-slate-200 to-slate-400 border border-slate-400/50 shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Sombra ambiente leve */}
        <div
          aria-hidden="true"
          className="mt-1.5 w-14 h-1.5 rounded-full bg-black/25 blur-[3px] group-hover:w-12 group-hover:opacity-60 transition-all duration-300"
        />
      </div>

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
      const ans = userAnswers[String(q.id)];
      if (isQuestaoBloqueada(q)) return "#fbbf24";
      if (!ans) return "#cbd5e1";
      return ans.isCorrect ? "#34d399" : "#fb7185";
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
  const [detailQFilter, setDetailQFilter] = useState<"todas" | "pendentes" | "erradas" | "acertos" | "bloqueadas">("todas");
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
        const discCounts = new Map<string, number>();
        const anoCounts = new Map<string, number>();

        for (const q of orderedQuestions) {
          const ans = userAnswers[String(q.id)];
          if (ans) {
            answered += 1;
            if (ans.isCorrect) correct += 1;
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
          (q) => !isQuestaoBloqueada(q) || Boolean(userAnswers[String(q.id)])
        ).length;
        const errors = answered - correct;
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
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [selectedBook, userAnswers]);

  if (selectedBook) {
    const palette = getPaletteForBanca(selectedBook.banca, selectedBook.paletteIndex);
    const nextUnansweredIdx = selectedBook.questions.findIndex(
      (q) => !isQuestaoBloqueada(q) && !userAnswers[String(q.id)]
    );
    const blockedCount = selectedBook.questions.filter((q) => isQuestaoBloqueada(q)).length;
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
        const ans = userAnswers[String(q.id)];
        const bloqueada = isQuestaoBloqueada(q);
        if (detailQFilter === "pendentes") return !ans && !bloqueada;
        if (detailQFilter === "erradas") return Boolean(ans && !ans.isCorrect);
        if (detailQFilter === "acertos") return Boolean(ans && ans.isCorrect);
        if (detailQFilter === "bloqueadas") return bloqueada;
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
                    { id: "erradas", label: `Erradas (${selectedBook.errors})` },
                    { id: "acertos", label: `Acertos (${selectedBook.correct})` },
                    ...(blockedCount > 0
                      ? [{ id: "bloqueadas", label: `Desat./Inat./Anul. (${blockedCount})` }]
                      : []),
                  ] as { id: "todas" | "pendentes" | "erradas" | "acertos" | "bloqueadas"; label: string }[]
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
            <>
              {/* ── Grade Tátil Limpa ── */}
              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-2">
                {filteredDetailQuestions.map(({ q, qi }) => {
                  const ans = userAnswers[String(q.id)];
                  const bloqueioStatus = getQuestaoStatusBloqueio(q);
                  const bloqueioMeta = bloqueioStatus ? getQuestaoBloqueioMeta(bloqueioStatus) : null;
                  const bloqueada = bloqueioStatus !== null;
                  const isNextUp = qi === nextUnansweredIdx && !bloqueada && !ans;
                  const ordemNum = q.Ordem ?? q.ordem;
                  const rawNum =
                    ordemNum !== undefined && ordemNum !== null && String(ordemNum).trim() !== ""
                      ? String(ordemNum).trim()
                      : String(qi + 1);
                  const paddedNum = /^\d+$/.test(rawNum) ? rawNum.padStart(2, "0") : rawNum;
                  const disc = getDisciplinaName(q);

                  const userLetter = ans?.lastAnswer
                    ? String(ans.lastAnswer).trim().charAt(0).toUpperCase()
                    : "";
                  const rawGab = q.respostaCorreta || q.Gabarito || "";
                  const gabLetter = rawGab ? String(rawGab).trim().charAt(0).toUpperCase() : "";

                  const tileCls = bloqueioStatus === "desatualizada"
                    ? "bg-amber-500/[0.08] border-amber-500/25 hover:bg-amber-500/[0.14] hover:border-amber-400/50"
                    : bloqueioStatus === "inativa"
                    ? "bg-white/[0.04] border-white/[0.12] hover:bg-white/[0.08]"
                    : bloqueioStatus === "anulada"
                    ? "bg-rose-500/[0.08] border-rose-500/25 hover:bg-rose-500/[0.14] hover:border-rose-400/50"
                    : ans
                    ? ans.isCorrect
                      ? "bg-emerald-500/[0.08] border-emerald-500/25 hover:bg-emerald-500/[0.14] hover:border-emerald-400/50"
                      : "bg-rose-500/[0.08] border-rose-500/25 hover:bg-rose-500/[0.14] hover:border-rose-400/50"
                    : isNextUp
                    ? "bg-blue-500/[0.14] border-blue-400/60 hover:bg-blue-500/[0.20] shadow-[0_0_0_1px_rgba(96,165,250,0.18)]"
                    : "bg-[#181818] border-white/[0.07] hover:bg-[#1e2430] hover:border-blue-400/45";

                  const numCls = bloqueioStatus === "desatualizada"
                    ? "text-amber-200"
                    : bloqueioStatus === "inativa"
                    ? "text-slate-300"
                    : bloqueioStatus === "anulada"
                    ? "text-rose-200"
                    : ans
                    ? ans.isCorrect
                      ? "text-emerald-200"
                      : "text-rose-200"
                    : isNextUp
                    ? "text-blue-200"
                    : "text-slate-200 group-hover:text-white";

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => onStartSimulado(selectedBook.questions, qi)}
                      onMouseEnter={() => setHoveredQuestionIdx(qi)}
                      onMouseLeave={() => setHoveredQuestionIdx((prev) => (prev === qi ? null : prev))}
                      onFocus={() => setHoveredQuestionIdx(qi)}
                      onBlur={() => setHoveredQuestionIdx((prev) => (prev === qi ? null : prev))}
                      title={`Questão ${rawNum} · ${disc}${
                        userLetter ? ` · Marcada: ${userLetter}` : ""
                      }${bloqueioMeta ? ` · ${bloqueioMeta.label}` : ""}`}
                      className={`group min-h-[58px] rounded-xl border px-2.5 py-2 flex flex-col justify-between text-left transition-all duration-150 ${tileCls}`}
                    >
                      <div className="w-full flex items-center justify-between gap-1">
                        <span className={`font-mono text-[13px] font-medium tabular-nums leading-none ${numCls}`}>
                          {paddedNum}
                        </span>

                        {bloqueada ? (
                          <Ban size={12} className={bloqueioStatus === "inativa" ? "text-slate-400 shrink-0" : bloqueioStatus === "anulada" ? "text-rose-400 shrink-0" : "text-amber-400 shrink-0"} />
                        ) : ans ? (
                          ans.isCorrect ? (
                            <Check size={13} className="text-emerald-400 shrink-0" />
                          ) : (
                            <X size={13} className="text-rose-400 shrink-0" />
                          )
                        ) : isNextUp ? (
                          <PlayCircle size={13} className="text-blue-400 shrink-0" />
                        ) : null}
                      </div>

                      <div className="w-full flex items-center justify-between gap-1 leading-none">
                        {bloqueioMeta ? (
                          <span className={`text-[10px] truncate ${bloqueioStatus === "inativa" ? "text-slate-300" : bloqueioStatus === "anulada" ? "text-rose-200/90" : "text-amber-200/90"}`}>
                            {bloqueioMeta.label}
                          </span>
                        ) : ans ? (
                          ans.isCorrect ? (
                            <span className="text-[10.5px] font-mono text-emerald-300/90 tabular-nums">
                              Resp. {userLetter || "✓"}
                            </span>
                          ) : (
                            <span className="text-[10.5px] font-mono tabular-nums inline-flex items-center gap-1">
                              <span className="text-rose-300">{userLetter || "✗"}</span>
                              {gabLetter && gabLetter !== userLetter && (
                                <>
                                  <span className="text-slate-500">→</span>
                                  <span className="text-emerald-300 font-medium">{gabLetter}</span>
                                </>
                              )}
                            </span>
                          )
                        ) : isNextUp ? (
                          <span className="text-[10px] font-medium text-blue-300">
                            Próxima
                          </span>
                        ) : selectedBookDisciplines.length > 1 ? (
                          <span className="text-[10px] text-slate-500 group-hover:text-slate-300 truncate transition-colors">
                            {disc}
                          </span>
                        ) : (
                          <span className="text-[10.5px] font-mono text-slate-600 group-hover:text-blue-400 transition-colors">
                            —
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Barra inferior viva: legenda discreta ou prévia instantânea da questão em foco */}
              {(() => {
                const hoveredQ =
                  hoveredQuestionIdx !== null ? selectedBook.questions[hoveredQuestionIdx] : undefined;
                if (hoveredQ && hoveredQuestionIdx !== null) {
                  const rawNum =
                    hoveredQ.Ordem ?? hoveredQ.ordem ?? String(hoveredQuestionIdx + 1);
                  const disc = getDisciplinaName(hoveredQ);
                  const snippet = getQuestionSnippet(hoveredQ);
                  return (
                    <div className="pt-3 border-t border-white/[0.06] flex items-center gap-2 text-xs text-slate-300 min-w-0">
                      <span className="font-mono text-blue-400 shrink-0 tabular-nums">
                        Q.{String(rawNum).padStart(2, "0")}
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
                }
                return (
                  <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <PlayCircle size={11} className="text-blue-400" />
                      <span>Próxima da fila</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Check size={11} className="text-emerald-400" />
                      <span>Acerto</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <X size={11} className="text-rose-400" />
                      <span>Erro (sua → gabarito)</span>
                    </span>
                    <span className="text-slate-500">
                      Passe o mouse sobre um número para ver a prévia da questão
                    </span>
                  </div>
                );
              })()}
            </>
          ) : (
            /* ── Lista Legível (Estilo Notion, sem truncamento apertado) ── */
            <div className="rounded-xl border border-white/[0.07] bg-[#181818] divide-y divide-white/[0.06] overflow-hidden">
              {filteredDetailQuestions.map(({ q, qi }) => {
                const ans = userAnswers[String(q.id)];
                const bloqueioStatus = getQuestaoStatusBloqueio(q);
                const bloqueioMeta = bloqueioStatus ? getQuestaoBloqueioMeta(bloqueioStatus) : null;
                const isNextUp = qi === nextUnansweredIdx && !bloqueioStatus && !ans;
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

                const badgeCls = bloqueioMeta
                  ? bloqueioMeta.badgeClass
                  : ans
                  ? ans.isCorrect
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                  : isNextUp
                  ? "bg-blue-600 text-white border-blue-400"
                  : "bg-[#222222] text-slate-300 border-white/[0.08] group-hover:border-blue-400/40 group-hover:text-white";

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
                      className={`w-8 h-8 rounded-lg border font-mono text-xs font-medium tabular-nums flex items-center justify-center shrink-0 transition-colors ${badgeCls}`}
                    >
                      {paddedNum}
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
                      {bloqueioMeta ? (
                        <span className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md ${bloqueioMeta.badgeClass}`}>
                          <Ban size={11} />
                          <span className="hidden sm:inline">{bloqueioMeta.label}</span>
                        </span>
                      ) : ans ? (
                        ans.isCorrect ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-300">
                            <span>Resp. {userLetter || "✓"}</span>
                            <Check size={13} className="text-emerald-400" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono">
                            <span className="text-rose-300">Marcou {userLetter || "✗"}</span>
                            {gabLetter && gabLetter !== userLetter && (
                              <span className="hidden sm:inline text-emerald-300">
                                · Gab. {gabLetter}
                              </span>
                            )}
                            <X size={13} className="text-rose-400" />
                          </span>
                        )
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
