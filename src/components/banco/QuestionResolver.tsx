"use client";

import React, { useState, useEffect, useRef } from "react";
import confetti from "canvas-confetti";
import {
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  Scissors,
  ArrowLeft,
  Loader2,
  AlertCircle,
  BrainCircuit,
  MessageSquare,
  ChevronDown,
  RotateCcw,
  FileText,
  Printer,
  ExternalLink,
  Pencil,
  Columns2,
  X,
  Ban,
  Check,
  HelpCircle,
  Tag,
} from "lucide-react";
import { PrintSimuladoModal } from "./PrintSimuladoModal";
import type { BancoQuestion } from "./QuestionsTable";
import { UserDifficultyPicker } from "./DifficultyPicker";
import {
  getDifficultyMeta,
  getQuestionIds,
  isQuestaoAnulada,
  normalizeDifficultyLabel,
  USER_DIFFICULTY_LEVELS,
} from "../../lib/questionService";

export interface AnswerSaveResult {
  ok: boolean;
  savedTo?: "supabase" | "supabase_partial" | "local" | "none";
  message?: string;
  rowId?: string | number | null;
  data?: string;
  horario?: string;
}

export interface QuestionAttemptRecord {
  id?: string | number | null;
  answer: string;
  outcome: "acerto" | "erro" | "nao_sei";
  data: string;
  horario: string;
  classificacao?: string | null;
}

interface QuestionResolverProps {
  question: BancoQuestion;
  questionIndex: number;
  totalQuestions: number;
  stats?: QuestionStats;
  resolverQueue: BancoQuestion[];
  userAnswers: Record<string, QuestionStats>;
  isDuvida?: boolean;
  onSelectQuestion: (index: number) => void;
  onAnswer: (
    id: any,
    answer: string,
    isCorrect: boolean,
    options?: { outcome?: "acerto" | "erro" | "nao_sei"; classificacao?: string | null }
  ) => Promise<AnswerSaveResult | void>;
  onClassifyAttempt?: (
    questionId: any,
    classificacao: string,
    target?: { rowId?: string | number | null; data?: string; horario?: string }
  ) => Promise<AnswerSaveResult | void>;
  onToggleDuvida?: (id: any) => void;
  onNext: () => void;
  onPrev: () => void;
  onBackToBank: () => void;
  onCutQuestion?: (id: any) => void;
  isSaving: boolean;
  provasDisponiveis?: string[];
  onSelectProva?: (prova: string) => void;
  isAdmin?: boolean;
  onEditQuestion?: (q: BancoQuestion) => void;
  userDifficulty?: string | null;
  onChangeDifficulty?: (question: BancoQuestion, difficulty: string | null) => Promise<void> | void;
  isModal?: boolean;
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

const LETTERS = ["A", "B", "C", "D", "E"] as const;

const playSuccessSound = () => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.12, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.2);
    });
  } catch {
    // Ignore audio policy restrictions
  }
};

function cleanMathLatex(text: string): string {
  if (!text) return "";

  let str = text;

  str = str.replace(/\\n/g, "\n");
  str = str.replace(/\$\$([\s\S]*?)\$\$/g, "$1");
  str = str.replace(/\$([\s\S]*?)\$/g, "$1");

  str = str.replace(/\\frac\s*\{([\s\S]*?)\}\s*\{([\s\S]*?)\}/g, "($1 / $2)");
  str = str.replace(/\\sqrt\[(.*?)\]\s*\{([\s\S]*?)\}/g, "$1√($2)");
  str = str.replace(/\\sqrt\s*\{([\s\S]*?)\}/g, "√($1)");

  str = str.replace(/\\cdotp|\\cdot|\\times/g, "·");
  str = str.replace(/\\div/g, "÷");
  str = str.replace(/\\pm/g, "±");
  str = str.replace(/\\approx/g, "≈");
  str = str.replace(/\\neq/g, "≠");
  str = str.replace(/\\leq|\\le/g, "≤");
  str = str.replace(/\\geq|\\ge/g, "≥");
  str = str.replace(/\\infty/g, "∞");
  str = str.replace(/\\pi/g, "π");
  str = str.replace(/\\Delta/g, "Δ");
  str = str.replace(/\\theta/g, "θ");
  str = str.replace(/\\alpha/g, "α");
  str = str.replace(/\\beta/g, "β");
  str = str.replace(/\\rightarrow|\\Rightarrow/g, "→");
  str = str.replace(/\\leftarrow|\\Leftarrow/g, "←");
  str = str.replace(/\\in/g, "∈");
  str = str.replace(/\\notin/g, "∉");
  str = str.replace(/\\subset/g, "⊂");
  str = str.replace(/\\cap|\\inter/g, "∩");
  str = str.replace(/\\cup|\\union/g, "∪");
  str = str.replace(/\\sim/g, "~");
  str = str.replace(/\\overline\{([\s\S]*?)\}/g, "$1̄");

  str = str.replace(/\\begin\{(?:equation|align|math|center)\*?\}/g, "");
  str = str.replace(/\\end\{(?:equation|align|math|center)\*?\}/g, "");

  str = str.replace(/\^2\b/g, "²");
  str = str.replace(/\^3\b/g, "³");
  str = str.replace(/\^1\b/g, "¹");
  str = str.replace(/\^0\b/g, "⁰");
  str = str.replace(/\^n\b/g, "ⁿ");
  str = str.replace(/\^x\b/g, "ˣ");
  str = str.replace(/\^\+([0-9]+)/g, "⁺$1");
  str = str.replace(/\^-([0-9]+)/g, "⁻$1");
  str = str.replace(/\^\{([\s\S]*?)\}/g, "⁽$1⁾");

  const subs: Record<string, string> = {
    "0": "₀",
    "1": "₁",
    "2": "₂",
    "3": "₃",
    "4": "₄",
    "5": "₅",
    "6": "₆",
    "7": "₇",
    "8": "₈",
    "9": "₉",
    n: "ₙ",
    x: "ₓ",
  };
  str = str.replace(/_([0-9nx])/g, (_, match) => subs[match] || `_${match}`);
  str = str.replace(/_\{([\s\S]*?)\}/g, "₍$1₎");

  str = str.replace(/\\text\{([\s\S]*?)\}/g, "$1");
  str = str.replace(/\\mathrm\{([\s\S]*?)\}/g, "$1");
  str = str.replace(/\\mathbf\{([\s\S]*?)\}/g, "$1");

  return str;
}

function formatQuestionText(text: string): React.ReactElement {
  if (!text) return <></>;

  const cleaned = cleanMathLatex(text);
  const hasHtml = /<[a-z][\s\S]*>/i.test(cleaned);
  const hasRoman = /\b(I{1,3}V?|IV|V|VI{0,3}|IX|X)\.\s/.test(cleaned);

  if (hasRoman) {
    const parts = cleaned.split(/\b((?:X{0,3})(?:IX|IV|V?I{0,3}))\.\s/);
    const elements: React.ReactElement[] = [];

    if (parts[0].trim()) {
      elements.push(
        <span key="intro" className="block mb-3.5 leading-[1.68]">
          {parts[0].trim()}
        </span>
      );
    }

    for (let i = 1; i + 1 < parts.length; i += 2) {
      const numeral = parts[i];
      const content = parts[i + 1];
      if (!numeral || !content) continue;
      elements.push(
        <span
          key={`item-${i}`}
          className="flex gap-3 py-1.5 px-3 rounded-lg bg-white/[0.02] border border-white/[0.05] mb-2 leading-[1.65]"
        >
          <span className="shrink-0 text-blue-300/90 font-normal text-[14px] min-w-[1.5rem] tabular-nums">
            {numeral}.
          </span>
          <span className="text-[#C3C8D1] font-normal">{content.trimEnd()}</span>
        </span>
      );
    }

    return <>{elements}</>;
  }

  if (hasHtml) {
    return (
      <span
        dangerouslySetInnerHTML={{ __html: cleaned.replace(/\n/g, "<br/>") }}
      />
    );
  }

  return (
    <span className="whitespace-pre-line leading-[1.68]">
      {cleaned}
    </span>
  );
}

const playErrorSound = () => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.2);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  } catch {
    // Ignore audio policy restrictions
  }
};

export default function QuestionResolver({
  question,
  questionIndex,
  totalQuestions,
  onAnswer,
  onClassifyAttempt,
  onNext,
  onPrev,
  onBackToBank,
  isSaving,
  stats,
  resolverQueue,
  isDuvida = false,
  onToggleDuvida,
  isAdmin,
  onEditQuestion,
  userDifficulty,
  onChangeDifficulty,
  isModal = false,
}: QuestionResolverProps) {
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState<boolean>(false);
  const [showComment, setShowComment] = useState<boolean>(false);
  const [showTextoApoio, setShowTextoApoio] = useState<boolean>(false);
  const [strikethroughs, setStrikethroughs] = useState<Record<string, boolean>>({});
  const [showHistory, setShowHistory] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [splitView, setSplitView] = useState(false);
  const [resolutionOutcome, setResolutionOutcome] = useState<"acerto" | "erro" | "nao_sei" | null>(null);
  const [attemptClassification, setAttemptClassification] = useState<string>("");
  const [lastSavedTarget, setLastSavedTarget] = useState<{
    rowId?: string | number | null;
    data?: string;
    horario?: string;
  } | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{
    text: string;
    tone: "success" | "warning" | "error";
  } | null>(null);
  const [savingClassification, setSavingClassification] = useState(false);
  const [swipeState, setSwipeState] = useState<{ letter: string; offsetX: number } | null>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const swipeMetaRef = useRef<{
    letter: string;
    pointerId: number;
    startX: number;
    startY: number;
    axis: "pending" | "horizontal" | "vertical";
  } | null>(null);
  const suppressClickLetterRef = useRef<string | null>(null);
  const swipeCleanupRef = useRef<(() => void) | null>(null);

  const SWIPE_THRESHOLD = 48;

  const targetQconcursosUrl =
    question.link ||
    (question.ID_Qconcursos
      ? `https://www.qconcursos.com/questoes-de-concursos/questoes?q=${question.ID_Qconcursos}`
      : null);

  useEffect(() => {
    setSelectedOption(null);
    setShowFeedback(false);
    setShowComment(false);
    setShowTextoApoio(false);
    setStrikethroughs({});
    setSwipeState(null);
    swipeMetaRef.current = null;
    suppressClickLetterRef.current = null;
    setResolutionOutcome(null);
    setAttemptClassification("");
    setLastSavedTarget(null);
    setSaveFeedback(null);
  }, [question.id]);

  useEffect(() => {
    return () => {
      swipeCleanupRef.current?.();
      swipeCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!showHistory) return;
    const handleOutside = (e: MouseEvent) => {
      if (historyRef.current && !historyRef.current.contains(e.target as Node)) {
        setShowHistory(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showHistory]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showHistory) {
        setShowHistory(false);
        return;
      }
      if (isModal && !showPrintModal) {
        onBackToBank();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isModal, showHistory, showPrintModal, onBackToBank]);

  const gabarito = question.respostaCorreta || question.Gabarito || "";
  const textoApoio =
    question["Texto de apoio"] ||
    (question as any).texto_apoio ||
    (question as any).textoApoio;
  const comentarioTexto =
    question.explicacao ||
    question.comentario ||
    question["Comentário"] ||
    (question as any).Comentario;

  const isAnulada = isQuestaoAnulada(question);
  const provaLabel = String(
    question.prova || (question as any).PROVA || (question as any).Prova || ""
  ).trim();
  const rawAno = question.Ano ?? (question as any).ano;
  const anoLabel =
    rawAno !== undefined && rawAno !== null && String(rawAno).trim() !== ""
      ? String(rawAno).trim()
      : "";
  const bancaLabel = String(question.Banca || question.banca || "").trim();
  const disciplinaLabel = String(question.Disciplina || question.materia || "Geral").trim();
  const rawTema = String(question.tema || "").trim();
  const temaLabel =
    rawTema && rawTema.toLowerCase() !== disciplinaLabel.toLowerCase() ? rawTema : "";
  const ordemValue = question.Ordem ?? question.ordem;
  const { idq, idg, idtec } = getQuestionIds(question);

  const alternativas: Record<string, string> = {};
  for (const letter of LETTERS) {
    const val = question[`Alternativa ${letter}` as keyof BancoQuestion] as string | undefined;
    if (val) alternativas[letter] = val;
  }
  const hasAlternativas = Object.keys(alternativas).length > 0;

  const handleSelect = (letter: string) => {
    if (isAnulada || showFeedback || strikethroughs[letter]) return;
    setSelectedOption(letter);
  };

  const applySaveResultBanner = (res: AnswerSaveResult | void) => {
    if (!res) return;
    if (res.rowId !== undefined || res.data || res.horario) {
      setLastSavedTarget({ rowId: res.rowId, data: res.data, horario: res.horario });
    }
    if (res.message) {
      setSaveFeedback({
        text: res.message,
        tone: !res.ok
          ? "error"
          : res.savedTo === "supabase"
          ? "success"
          : "warning",
      });
    }
  };

  const handleConfirm = async () => {
    if (isAnulada || !selectedOption) return;
    const isCorrect = selectedOption === gabarito;
    const outcome: "acerto" | "erro" = isCorrect ? "acerto" : "erro";
    setResolutionOutcome(outcome);
    setShowFeedback(true);
    setShowComment(true);

    const res = await onAnswer(question.id, selectedOption, isCorrect, {
      outcome,
      classificacao: attemptClassification || null,
    });
    applySaveResultBanner(res);

    if (isCorrect) {
      playSuccessSound();
      try {
        confetti({
          particleCount: 90,
          spread: 75,
          origin: { y: 0.6 },
          colors: ["#10B981", "#3B82F6", "#6366F1", "#F59E0B", "#EC4899"],
          disableForReducedMotion: true,
        });
      } catch {
        // Fallback safely if confetti is blocked
      }
    } else {
      playErrorSound();
    }
  };

  const handleDontKnow = async () => {
    if (isAnulada || isSaving) return;
    setSelectedOption(null);
    setResolutionOutcome("nao_sei");
    setShowFeedback(true);
    setShowComment(true);

    const res = await onAnswer(question.id, "Não sei resolver", false, {
      outcome: "nao_sei",
      classificacao: attemptClassification || null,
    });
    applySaveResultBanner(res);
  };

  const handleClassifyThisAttempt = async (levelLabel: string) => {
    if (savingClassification) return;
    setAttemptClassification(levelLabel);
    setSavingClassification(true);
    try {
      if (onClassifyAttempt) {
        const res = await onClassifyAttempt(
          question.id,
          levelLabel,
          lastSavedTarget ?? undefined
        );
        if (res && res.message) {
          setSaveFeedback({
            text: res.message,
            tone: !res.ok
              ? "error"
              : res.savedTo === "supabase"
              ? "success"
              : "warning",
          });
        } else {
          setSaveFeedback({
            text: `Classificação "${levelLabel}" aplicada a esta resolução.`,
            tone: "success",
          });
        }
      } else if (onChangeDifficulty) {
        await onChangeDifficulty(question, levelLabel);
        setSaveFeedback({
          text: `Classificação "${levelLabel}" salva nesta questão.`,
          tone: "success",
        });
      }
    } finally {
      setSavingClassification(false);
    }
  };

  const toggleStrikethrough = (letter: string) => {
    if (isAnulada || showFeedback) return;
    setStrikethroughs((prev) => {
      const nextValue = !prev[letter];
      if (nextValue) {
        setSelectedOption((curr) => (curr === letter ? null : curr));
      }
      return { ...prev, [letter]: nextValue };
    });
  };

  const handleOptionPointerDown = (
    letter: string,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (isAnulada || showFeedback) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-no-swipe="true"]')) return;

    swipeCleanupRef.current?.();

    swipeMetaRef.current = {
      letter,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      axis: "pending",
    };

    const handleMove = (ev: PointerEvent) => {
      const meta = swipeMetaRef.current;
      if (!meta || ev.pointerId !== meta.pointerId) return;

      const dx = ev.clientX - meta.startX;
      const dy = ev.clientY - meta.startY;

      if (meta.axis === "pending") {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          meta.axis = "vertical";
          return;
        }
        if (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) {
          meta.axis = "horizontal";
          suppressClickLetterRef.current = meta.letter;
        } else {
          return;
        }
      }

      if (meta.axis === "horizontal") {
        const clamped = Math.max(-88, Math.min(88, dx));
        setSwipeState({ letter: meta.letter, offsetX: clamped });
      }
    };

    const finish = (ev: PointerEvent, cancelled: boolean) => {
      const meta = swipeMetaRef.current;
      if (!meta || ev.pointerId !== meta.pointerId) return;

      const dx = ev.clientX - meta.startX;
      const wasHorizontal = meta.axis === "horizontal";
      const targetLetter = meta.letter;

      swipeMetaRef.current = null;
      setSwipeState(null);
      cleanup();

      if (!cancelled && wasHorizontal && Math.abs(dx) >= SWIPE_THRESHOLD) {
        toggleStrikethrough(targetLetter);
      }

      if (wasHorizontal) {
        window.setTimeout(() => {
          if (suppressClickLetterRef.current === targetLetter) {
            suppressClickLetterRef.current = null;
          }
        }, 60);
      }
    };

    const handleUp = (ev: PointerEvent) => finish(ev, false);
    const handleCancel = (ev: PointerEvent) => finish(ev, true);

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      swipeCleanupRef.current = null;
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    swipeCleanupRef.current = cleanup;
  };

  const handleNext = () => {
    setSelectedOption(null);
    setShowFeedback(false);
    setShowComment(false);
    setShowTextoApoio(false);
    setStrikethroughs({});
    setSwipeState(null);
    setResolutionOutcome(null);
    setAttemptClassification("");
    setLastSavedTarget(null);
    setSaveFeedback(null);
    onNext();
  };

  const handlePrev = () => {
    setSelectedOption(null);
    setShowFeedback(false);
    setShowComment(false);
    setShowTextoApoio(false);
    setStrikethroughs({});
    setSwipeState(null);
    setResolutionOutcome(null);
    setAttemptClassification("");
    setLastSavedTarget(null);
    setSaveFeedback(null);
    onPrev();
  };

  const isCorrect =
    showFeedback &&
    resolutionOutcome !== "nao_sei" &&
    selectedOption !== null &&
    selectedOption === gabarito;
  const isDontKnow = showFeedback && resolutionOutcome === "nao_sei";

  const progressPct =
    totalQuestions > 0 ? Math.min(100, Math.max(0, ((questionIndex + 1) / totalQuestions) * 100)) : 0;

  const platformIds = [
    idq ? `QC ${idq}` : null,
    idg ? `Gran ${idg}` : null,
    idtec ? `TEC ${idtec}` : null,
  ].filter(Boolean);

  return (
    <div
      className={
        isModal
          ? "flex flex-col w-full min-w-0 bg-[#191919] relative"
          : "flex flex-col w-full min-w-0 overflow-x-clip bg-[#202020] rounded-2xl border border-white/[0.08] shadow-xl overflow-hidden relative"
      }
    >
      {/* ── Barra de progresso nítida no topo ── */}
      <div className="w-full h-[3px] bg-white/[0.06] shrink-0">
        <div
          className="h-full bg-blue-500 transition-[width] duration-200 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* ── Header limpo e objetivo ── */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 sm:px-6 py-3 border-b border-white/[0.07] bg-[#1D1E20] shrink-0">
        {/* Esquerda: voltar/fechar + número + título da prova + trilha limpa */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToBank}
            aria-label={isModal ? "Fechar questão" : "Voltar"}
            title={isModal ? "Fechar" : "Voltar"}
            className="w-9 h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-slate-300 hover:text-white transition-colors flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isModal ? <X size={16} /> : <ArrowLeft size={16} />}
          </button>

          <div className="w-9 h-9 rounded-lg bg-blue-500/12 border border-blue-400/25 flex items-center justify-center text-[13px] font-normal text-blue-300 tabular-nums shrink-0">
            {questionIndex + 1}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[13.5px] font-normal text-[#C8CDD6] truncate">
                {provaLabel || "Simulado Padrão"}
                {anoLabel ? ` · ${anoLabel}` : ""}
              </h2>
              {isAnulada && (
                <span className="inline-flex items-center gap-1 text-[11px] font-normal text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                  <Ban size={10} />
                  Anulada
                </span>
              )}
            </div>
            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[12px] font-normal text-[#8E95A2] tabular-nums mt-0.5">
              <span>{disciplinaLabel}</span>
              {bancaLabel && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-[#AEB5C2]">{bancaLabel}</span>
                </>
              )}
              {ordemValue !== undefined && ordemValue !== null && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>Ordem #{ordemValue}</span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="font-mono text-[11px] text-[#787F8C]">ID {question.id}</span>
            </div>
          </div>
        </div>

        {/* Direita: utilitários + paginação */}
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            {targetQconcursosUrl && (
              <button
                type="button"
                onClick={() => setSplitView((v) => !v)}
                title="Abrir Qconcursos lado a lado"
                className={`min-h-[36px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-normal transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  splitView
                    ? "border-blue-400/40 bg-blue-500/15 text-blue-200"
                    : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-[#B0B7C3] hover:text-[#D5DAE3]"
                }`}
              >
                <Columns2 size={13} />
                <span className="hidden md:inline">Lado a lado</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              title="Imprimir / gerar PDF"
              className="min-h-[36px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-[#B0B7C3] hover:text-[#D5DAE3] text-xs font-normal transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer size={13} />
              <span className="hidden sm:inline">Imprimir</span>
            </button>

            {/* Histórico */}
            <div ref={historyRef} className="relative">
              <button
                type="button"
                onClick={() => setShowHistory(!showHistory)}
                className={`min-h-[36px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-normal transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  showHistory
                    ? "border-blue-400/40 bg-blue-500/15 text-blue-200"
                    : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-[#B0B7C3] hover:text-[#D5DAE3]"
                }`}
              >
                <span>Histórico</span>
                {stats && stats.totalAttempts > 0 && (
                  <span className="font-mono text-[11px] text-[#8E95A2] tabular-nums">
                    ({stats.totalAttempts})
                  </span>
                )}
                <ChevronDown size={12} className={`transition-transform ${showHistory ? "rotate-180" : ""}`} />
              </button>

              {showHistory && (
                <div className="absolute top-full right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] bg-[#232426] border border-white/[0.1] rounded-xl z-50 overflow-hidden shadow-2xl">
                  <div className="px-4 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-slate-200">
                      Histórico desta questão
                    </p>
                    {stats?.lastClassification && (
                      <span className="text-[11px] font-medium text-indigo-300">
                        {normalizeDifficultyLabel(stats.lastClassification) || stats.lastClassification}
                      </span>
                    )}
                  </div>
                  {stats ? (
                    <div className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-400">Tentativas</span>
                        <span className="text-xs font-semibold text-white tabular-nums">{stats.totalAttempts}×</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-400">Acertos</span>
                        <span className="text-xs font-semibold text-emerald-400 tabular-nums">{stats.correctCount}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-400">Erros</span>
                        <span className="text-xs font-semibold text-rose-400 tabular-nums">{stats.errorCount}</span>
                      </div>
                      {(stats.dontKnowCount ?? 0) > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-slate-400">Não sei resolver</span>
                          <span className="text-xs font-semibold text-amber-300 tabular-nums">{stats.dontKnowCount}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-slate-400">Último registro</span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                            stats.outcome === "nao_sei"
                              ? "bg-amber-500/15 text-amber-300"
                              : stats.isCorrect
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {stats.outcome === "nao_sei"
                            ? "Não sei resolver"
                            : `${stats.lastAnswer} – ${stats.isCorrect ? "Certo" : "Errado"}`}
                        </span>
                      </div>

                      {stats.attempts && stats.attempts.length > 0 && (
                        <div className="pt-2.5 mt-1 border-t border-white/[0.07] space-y-1.5 max-h-44 overflow-y-auto custom-scrollbar">
                          <p className="text-[11px] text-slate-400 font-medium">
                            Registros recentes
                          </p>
                          {stats.attempts.slice(0, 6).map((att, idx) => {
                            const attClass = normalizeDifficultyLabel(att.classificacao) || att.classificacao;
                            return (
                              <div
                                key={`${att.data}-${att.horario}-${idx}`}
                                className="flex items-center justify-between gap-2 text-[11px] bg-white/[0.03] border border-white/[0.06] rounded-lg px-2.5 py-1.5"
                              >
                                <div className="min-w-0">
                                  <span
                                    className={`font-medium ${
                                      att.outcome === "acerto"
                                        ? "text-emerald-300"
                                        : att.outcome === "nao_sei"
                                        ? "text-amber-300"
                                        : "text-rose-300"
                                    }`}
                                  >
                                    {att.outcome === "acerto"
                                      ? `✓ ${att.answer || "Acerto"}`
                                      : att.outcome === "nao_sei"
                                      ? "? Não sei"
                                      : `✕ ${att.answer || "Erro"}`}
                                  </span>
                                  {(att.data || att.horario) && (
                                    <span className="block text-[10px] text-slate-500 tabular-nums">
                                      {att.data} {att.horario?.slice(0, 5)}
                                    </span>
                                  )}
                                </div>
                                {attClass && (
                                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-200">
                                    {attClass}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 text-center">
                      <p className="text-xs text-slate-400">Nenhuma resposta registrada ainda.</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {isAdmin && onEditQuestion && (
              <button
                type="button"
                onClick={() => onEditQuestion(question)}
                className="w-9 h-9 sm:w-[34px] sm:h-[34px] rounded-lg border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-slate-400 hover:text-white transition-colors flex items-center justify-center shrink-0 cursor-pointer"
                title="Editar esta questão (Admin)"
                aria-label="Editar questão"
              >
                <Pencil size={13} />
              </button>
            )}
          </div>

          {/* Navegação Anterior / Contador / Próxima */}
          <div className="flex items-center gap-0.5 bg-[#242629] border border-white/[0.09] rounded-lg p-0.5 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              disabled={questionIndex === 0}
              aria-label="Questão anterior"
              className="w-8 h-8 rounded-md flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-xs font-normal text-[#C5CAD4] tabular-nums px-2.5 select-none whitespace-nowrap">
              {questionIndex + 1} <span className="text-[#787F8C]">/ {totalQuestions}</span>
            </span>
            <button
              type="button"
              onClick={handleNext}
              disabled={questionIndex >= totalQuestions - 1}
              aria-label="Próxima questão"
              className="w-8 h-8 rounded-md flex items-center justify-center text-[#B0B7C3] hover:text-[#E2E6EE] hover:bg-white/[0.06] disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* ── Área Principal (Split ou Foco Único) ── */}
      <div className="flex flex-col lg:flex-row gap-5 w-full min-w-0 px-4 sm:px-6 py-4 sm:py-5">
        {/* Coluna de Leitura da Questão */}
        <div
          className={`w-full min-w-0 ${
            splitView ? "lg:w-1/2" : isModal ? "w-full" : "max-w-[880px] mx-auto"
          }`}
        >
          {/* Linha de contexto editorial sem repetir disciplina */}
          {(temaLabel || platformIds.length > 0 || question.link || textoApoio || onChangeDifficulty || question.dificuldade) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-normal text-[#8E95A2] min-w-0">
                {temaLabel && <span className="text-[#B8BECA]">{temaLabel}</span>}
                {temaLabel && platformIds.length > 0 && (
                  <span aria-hidden="true" className="text-slate-600">·</span>
                )}
                {platformIds.length > 0 && (
                  <span className="font-mono text-[11.5px] text-[#7D8491]">
                    {platformIds.join(" · ")}
                  </span>
                )}
                {question.link && (
                  <>
                    {(temaLabel || platformIds.length > 0) && (
                      <span aria-hidden="true" className="text-slate-600">·</span>
                    )}
                    <a
                      href={question.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[12px] font-normal text-blue-300/90 hover:text-blue-300 transition-colors whitespace-nowrap"
                      title="Abrir página original da questão"
                    >
                      <span>Ver original</span>
                      <ExternalLink size={11} />
                    </a>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {textoApoio && (
                  <button
                    type="button"
                    onClick={() => setShowTextoApoio(!showTextoApoio)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[12px] font-normal transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      showTextoApoio
                        ? "bg-blue-500/15 border-blue-400/40 text-blue-200"
                        : "bg-white/[0.03] border-white/[0.08] text-[#B0B7C3] hover:text-[#D5DAE3] hover:bg-white/[0.06]"
                    }`}
                  >
                    <FileText size={12} />
                    <span>{showTextoApoio ? "Ocultar texto de apoio" : "Texto de apoio"}</span>
                  </button>
                )}

                {onChangeDifficulty ? (
                  <UserDifficultyPicker
                    question={question}
                    userDifficulty={userDifficulty}
                    onChangeDifficulty={onChangeDifficulty}
                    variant="resolver"
                    align="right"
                  />
                ) : question.dificuldade ? (
                  <span className="text-xs font-normal text-[#8E95A2]">{question.dificuldade}</span>
                ) : null}
              </div>
            </div>
          )}

          {/* Texto de Apoio colapsável */}
          {textoApoio && showTextoApoio && (
            <div className="mb-5 p-4 sm:p-5 rounded-xl bg-[#222326] border border-white/[0.08]">
              <div className="flex items-center gap-2 text-xs font-normal text-blue-300/90 mb-2">
                <FileText size={13} />
                <span>Texto de apoio</span>
              </div>
              <div className="question-rich-text text-[14px] text-[#BFC5D0] font-normal leading-[1.65] break-words [overflow-wrap:anywhere]">
                {formatQuestionText(textoApoio)}
              </div>
            </div>
          )}

          {/* ── Enunciado com destaque principal de leitura ── */}
          {question.title && question.title.trim() && (
            <div className="question-rich-text text-[15px] font-normal text-[#D4D9E2] leading-[1.72] mb-4 break-words [overflow-wrap:anywhere]">
              {formatQuestionText(question.title)}
            </div>
          )}

          {/* Pergunta-Problema */}
          {question.perguntaProblema &&
            question.perguntaProblema.trim() &&
            question.perguntaProblema.trim() !== question.title?.trim() && (
              <div className="question-rich-text text-[15px] font-normal text-[#DCE1EA] leading-[1.7] mb-5 break-words [overflow-wrap:anywhere]">
                {formatQuestionText(question.perguntaProblema)}
              </div>
            )}

          {/* Aviso de Questão Anulada */}
          {isAnulada && (
            <div className="flex items-start sm:items-center gap-2.5 px-4 py-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-200 mb-5 text-[13px] font-normal">
              <Ban size={16} className="text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Questão anulada pela banca. Ela permanece visível para consulta, mas não é possível respondê-la.
              </span>
            </div>
          )}

          {/* Banner de Feedback */}
          {showFeedback && !isAnulada && (selectedOption || isDontKnow) && (
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border mb-5 text-[13px] font-normal ${
                isDontKnow
                  ? "bg-amber-500/12 border-amber-400/35 text-amber-200"
                  : isCorrect
                  ? "bg-emerald-500/12 border-emerald-400/35 text-emerald-200"
                  : "bg-rose-500/12 border-rose-400/35 text-rose-200"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isDontKnow ? (
                  <HelpCircle size={17} className="shrink-0 text-amber-300" />
                ) : isCorrect ? (
                  <CheckCircle2 size={17} className="shrink-0 text-emerald-400" />
                ) : (
                  <XCircle size={17} className="shrink-0 text-rose-400" />
                )}
                <span>
                  {isDontKnow
                    ? `Marcado como "Não sei resolver".${
                        gabarito ? ` Gabarito: alternativa ${gabarito}.` : ""
                      }`
                    : isCorrect
                    ? "Resposta correta!"
                    : `Incorreto. O gabarito é a alternativa ${gabarito}.`}
                </span>
              </div>

              {questionIndex < totalQuestions - 1 && (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[#D8DDE6] text-xs font-normal transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Próxima questão</span>
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
          )}

          {/* ── Alternativas com superfícies e bordas suaves no estilo das árvores do caderno ── */}
          {hasAlternativas && (
            <div className="space-y-1.5 pt-1">
              {LETTERS.filter((l) => alternativas[l]).map((letter) => {
                const text = alternativas[letter];
                const isSelected = selectedOption === letter;
                const isCorrectAnswer = gabarito === letter;
                const isStruck = !!strikethroughs[letter];
                const activeOffset = swipeState?.letter === letter ? swipeState.offsetX : 0;
                const isSwiping = swipeState?.letter === letter && Math.abs(activeOffset) > 4;
                const swipeReady = Math.abs(activeOffset) >= SWIPE_THRESHOLD;

                let cardCls =
                  "bg-[#1F2022] border-transparent hover:bg-[#26272A] cursor-pointer";
                let badgeCls =
                  "bg-white/[0.03] border-white/[0.05] text-[#858C99] group-hover:bg-white/[0.06] group-hover:text-[#C4CAD4]";
                let textCls = "text-[#9FA7B5] group-hover:text-[#C8CDD6]";

                if (isAnulada) {
                  cardCls = "bg-amber-500/[0.04] border-transparent opacity-60 cursor-not-allowed";
                  badgeCls = "bg-amber-500/[0.06] border-transparent text-amber-300/75";
                  textCls = "text-[#858C99]";
                } else if (showFeedback) {
                  if (isCorrectAnswer) {
                    cardCls = "bg-emerald-500/[0.09] border-emerald-400/20 cursor-default";
                    badgeCls = "bg-emerald-500/80 border-transparent text-white";
                    textCls = "text-[#CFE2D7]";
                  } else if (isSelected && !isCorrectAnswer) {
                    cardCls = "bg-rose-500/[0.09] border-rose-400/20 cursor-default";
                    badgeCls = "bg-rose-500/80 border-transparent text-white";
                    textCls = "text-[#E4CDD1]";
                  } else {
                    cardCls = "bg-white/[0.015] border-transparent opacity-40 cursor-default";
                    badgeCls = "bg-white/[0.02] border-transparent text-slate-500";
                    textCls = "text-[#7F8693]";
                  }
                } else if (isSelected) {
                  cardCls =
                    "bg-[#1E2B3E] border-blue-400/25 cursor-pointer";
                  badgeCls = "bg-blue-500/85 border-transparent text-white";
                  textCls = "text-[#D5DBE5]";
                }

                return (
                  <div key={letter} className="relative overflow-hidden rounded-xl">
                    {isSwiping && (
                      <div
                        className={`absolute inset-0 rounded-xl flex items-center px-3.5 pointer-events-none transition-colors ${
                          activeOffset > 0 ? "justify-start" : "justify-end"
                        } ${
                          swipeReady
                            ? isStruck
                              ? "bg-blue-500/15 text-blue-300"
                              : "bg-rose-500/15 text-rose-300"
                            : "bg-white/[0.03] text-[#8E95A2]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-normal whitespace-nowrap">
                          {isStruck ? <RotateCcw size={13} /> : <Scissors size={13} />}
                          <span>
                            {isStruck
                              ? swipeReady
                                ? "Desfazer corte"
                                : "Arraste p/ restaurar"
                              : swipeReady
                              ? "Solte p/ cortar"
                              : "Arraste p/ cortar"}
                          </span>
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onPointerDown={(e) => handleOptionPointerDown(letter, e)}
                      onClick={() => {
                        if (suppressClickLetterRef.current === letter) {
                          suppressClickLetterRef.current = null;
                          return;
                        }
                        handleSelect(letter);
                      }}
                      disabled={showFeedback || isAnulada}
                      style={{
                        transform: activeOffset ? `translateX(${activeOffset}px)` : undefined,
                      }}
                      className={`relative z-10 w-full flex items-start gap-3 px-3 py-2.5 min-h-[42px] rounded-xl border text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50 group ${
                        !showFeedback && !isAnulada ? "touch-pan-y select-none" : ""
                      } ${
                        isSwiping ? "transition-none" : "transition-[transform,colors] duration-150"
                      } ${isStruck && !isSwiping ? "opacity-40" : ""} ${cardCls}`}
                    >
                      <div
                        className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 text-[11.5px] font-normal tabular-nums transition-colors mt-0.5 ${badgeCls}`}
                      >
                        {letter}
                      </div>

                      <span
                        className={`question-rich-text text-[13.5px] leading-[1.58] flex-1 font-normal pt-0.5 break-words [overflow-wrap:anywhere] transition-colors ${
                          isStruck ? "line-through text-slate-500" : textCls
                        }`}
                      >
                        {formatQuestionText(text)}
                      </span>

                      {showFeedback && isCorrectAnswer && !isAnulada && (
                        <CheckCircle2 size={17} className="text-emerald-400 mt-1 shrink-0" />
                      )}
                      {showFeedback && isSelected && !isCorrectAnswer && !isAnulada && (
                        <XCircle size={17} className="text-rose-400 mt-1 shrink-0" />
                      )}

                      {!showFeedback && !isAnulada && (
                        <span
                          role="button"
                          tabIndex={0}
                          data-no-swipe="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStrikethrough(letter);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleStrikethrough(letter);
                            }
                          }}
                          title={isStruck ? "Restaurar alternativa" : "Eliminar alternativa"}
                          className={`mt-0.5 p-1.5 rounded-lg transition-opacity cursor-pointer shrink-0 ${
                            isStruck
                              ? "text-rose-400 opacity-100 bg-rose-500/15"
                              : "text-[#7D8491] opacity-65 sm:opacity-0 sm:group-hover:opacity-100 hover:text-rose-300 hover:bg-rose-500/10"
                          }`}
                        >
                          <Scissors size={13} />
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Barra de Ações ── */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-5 mt-6 border-t border-white/[0.08]">
            <label
              onClick={() => onToggleDuvida?.(question.id)}
              className="flex items-center gap-2.5 cursor-pointer group select-none min-h-[40px] sm:min-h-0"
            >
              <div
                className={`w-4 h-4 rounded border transition-colors flex items-center justify-center ${
                  isDuvida
                    ? "border-amber-400/70 bg-amber-500/20"
                    : "border-white/[0.18] bg-white/[0.02] group-hover:border-white/[0.35]"
                }`}
              >
                {isDuvida && <Check size={11} className="text-amber-300" />}
              </div>
              <span
                className={`text-[13px] font-normal transition-colors ${
                  isDuvida ? "text-amber-300" : "text-[#8E95A2] group-hover:text-[#C5CAD4]"
                }`}
              >
                Fiquei em dúvida
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {isAnulada ? (
                <span className="min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs font-normal bg-amber-500/10 text-amber-300 border border-amber-500/30 flex items-center justify-center gap-1.5 flex-1 sm:flex-initial cursor-not-allowed whitespace-nowrap">
                  <Ban size={13} />
                  Questão Anulada
                </span>
              ) : (
                !showFeedback && (
                  <>
                    <button
                      type="button"
                      onClick={handleConfirm}
                      disabled={isSaving || !selectedOption}
                      className={`min-h-[42px] sm:min-h-[38px] px-5 py-2 rounded-lg text-[13px] font-normal transition-colors flex-1 sm:flex-initial justify-center flex items-center whitespace-nowrap ${
                        selectedOption
                          ? "bg-blue-600 hover:bg-blue-500 text-white shadow-sm cursor-pointer"
                          : "bg-white/[0.06] text-[#8E95A2] border border-white/[0.08] cursor-not-allowed"
                      }`}
                    >
                      {isSaving ? "Salvando..." : "Responder"}
                    </button>
                    <button
                      type="button"
                      onClick={handleDontKnow}
                      disabled={isSaving}
                      className="min-h-[42px] sm:min-h-[38px] px-3.5 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-[13px] font-normal transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      title="Registrar no histórico que ainda não sabe resolver e ver o gabarito"
                    >
                      <HelpCircle size={14} />
                      <span>Não sei resolver</span>
                    </button>
                  </>
                )
              )}

              <button
                type="button"
                onClick={() => setShowFeedback(!showFeedback)}
                className="min-h-[42px] sm:min-h-[38px] px-3.5 py-2 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-[#C5CAD4] text-[13px] font-normal transition-colors whitespace-nowrap cursor-pointer"
              >
                {showFeedback ? "Ocultar gabarito" : "Ver gabarito"}
              </button>

              <button
                type="button"
                onClick={() => setShowComment(!showComment)}
                className={`min-h-[42px] sm:min-h-[38px] px-3.5 py-2 rounded-lg border text-[13px] font-normal transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  showComment
                    ? "border-indigo-400/45 bg-indigo-500/15 text-indigo-200"
                    : "border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-[#C5CAD4]"
                }`}
              >
                <MessageSquare
                  size={14}
                  className={comentarioTexto ? "text-indigo-300" : "text-[#8E95A2]"}
                />
                <span>{showComment ? "Ocultar comentário" : "Ver comentário"}</span>
              </button>
            </div>
          </div>

          {/* ── Classificação desta resolução ── */}
          {showFeedback && !isAnulada && (
            <div className="mt-4 p-4 rounded-xl bg-[#212225] border border-white/[0.08] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tag size={13} className="text-blue-400 shrink-0" />
                  <span className="text-xs font-normal text-[#C8CDD6]">
                    Classificar esta resolução
                  </span>
                  <span className="text-[11px] text-[#8E95A2]">
                    · entra no registro e aparece na árvore
                  </span>
                </div>
                {savingClassification && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-blue-300">
                    <Loader2 size={11} className="animate-spin" /> Salvando...
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {USER_DIFFICULTY_LEVELS.map((lvl) => {
                  const effectiveCurrent =
                    normalizeDifficultyLabel(attemptClassification) ||
                    (resolutionOutcome ? normalizeDifficultyLabel(stats?.lastClassification) : null);
                  const isSelectedCls = effectiveCurrent === lvl.value;
                  const meta = getDifficultyMeta(lvl.value);
                  return (
                    <button
                      key={lvl.value}
                      type="button"
                      disabled={savingClassification}
                      onClick={() => void handleClassifyThisAttempt(lvl.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-normal border transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        isSelectedCls
                          ? "bg-white/[0.12] border-white/25 text-[#E2E6EE]"
                          : "bg-white/[0.03] border-white/[0.08] text-[#B8BECA] hover:bg-white/[0.08]"
                      }`}
                      style={
                        isSelectedCls && meta
                          ? { borderColor: meta.dotColor, color: meta.textColor }
                          : undefined
                      }
                    >
                      <span className="text-xs leading-none">{lvl.emoji}</span>
                      <span>{lvl.label}</span>
                    </button>
                  );
                })}
              </div>

              {saveFeedback && (
                <p
                  className={`text-xs leading-relaxed ${
                    saveFeedback.tone === "success"
                      ? "text-emerald-300"
                      : saveFeedback.tone === "warning"
                      ? "text-amber-300"
                      : "text-rose-300"
                  }`}
                >
                  {saveFeedback.text}
                </p>
              )}
            </div>
          )}

          {/* ── Comentário ── */}
          {showComment && (
            <div className="mt-4 p-4 sm:p-5 rounded-xl bg-[#212225] border border-white/[0.08]">
              <div className="flex items-center gap-2 text-xs font-normal text-indigo-300/90 mb-3">
                <BrainCircuit size={14} />
                <span>Comentário da questão</span>
              </div>
              {comentarioTexto ? (
                <div className="question-rich-text text-[14px] text-[#BFC5D0] font-normal leading-[1.68] break-words [overflow-wrap:anywhere]">
                  {formatQuestionText(comentarioTexto)}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs font-normal text-[#8E95A2]">
                  <AlertCircle size={14} className="text-amber-400 shrink-0" />
                  <span>Esta questão ainda não possui comentário cadastrado.</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Coluna Direita: Qconcursos Lado a Lado */}
        {splitView && targetQconcursosUrl && (
          <div className="w-full lg:w-1/2 flex flex-col h-[65vh] lg:h-[72vh] rounded-xl border border-white/[0.09] bg-[#202020] overflow-hidden shrink-0">
            <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#242528] border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-slate-200 truncate">
                  Qconcursos Integrado
                </span>
                {question.ID_Qconcursos && (
                  <span className="text-[11px] text-blue-300 font-mono tabular-nums shrink-0">
                    · {question.ID_Qconcursos}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    window.open(targetQconcursosUrl, "_blank", "width=780,height=900,left=800,top=50");
                  }}
                  title="Abrir em janela destacada lado a lado"
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] transition-colors whitespace-nowrap"
                >
                  <ExternalLink size={11} />
                  <span className="hidden sm:inline">Pop-up</span>
                </button>
                <a
                  href={targetQconcursosUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir em nova aba do navegador"
                  className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-blue-300 hover:text-blue-200 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/25 transition-colors whitespace-nowrap"
                >
                  <ExternalLink size={11} />
                  <span className="hidden sm:inline">Nova aba</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const frame = document.getElementById("qconcursos-iframe") as HTMLIFrameElement;
                    if (frame) frame.src = targetQconcursosUrl;
                  }}
                  title="Recarregar quadro"
                  className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <RotateCcw size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setSplitView(false)}
                  title="Fechar visualização lado a lado"
                  className="p-1.5 rounded text-slate-400 hover:text-rose-300 hover:bg-white/[0.06] transition-colors"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            <div className="px-3.5 py-1.5 bg-blue-950/30 border-b border-blue-500/15 text-[11px] text-slate-300">
              <span className="truncate block">
                Se a página bloquear o carregamento interno, use <strong>Pop-up</strong> ou <strong>Nova aba</strong> acima.
              </span>
            </div>

            <div className="flex-1 w-full bg-white relative">
              <iframe
                id="qconcursos-iframe"
                key={targetQconcursosUrl}
                src={targetQconcursosUrl}
                loading="lazy"
                className="w-full h-full border-0"
                title="Qconcursos"
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals"
              />
            </div>
          </div>
        )}
      </div>

      <PrintSimuladoModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        questions={resolverQueue.length > 0 ? resolverQueue : [question]}
        title={question.prova ? question.prova.toUpperCase() : "SIMULADO BANCO DE QUESTÕES"}
        subTitle={`Matéria: ${question.materia || "Geral"}`}
      />
    </div>
  );
}
