"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  LayoutGrid,
  Loader2,
  Moon,
  Pause,
  Play,
  Scissors,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import type { BancoQuestion } from "./QuestionsTable";
import { cleanMathLatex, type AnswerSaveResult } from "./QuestionResolver";
import { sanitizeRichHtml } from "../../lib/securitySanitizers";
import { getQuestionIds, isQuestaoAnulada } from "../../lib/questionService";

const LETTERS = ["A", "B", "C", "D", "E"] as const;
const THEME_STORAGE_KEY = "simulado_focus_paper_theme";
const SCORING_STORAGE_PREFIX = "simulado_focus_scoring_v1::";
const MANUAL_ACERTO = "__MANUAL_ACERTO__";
const MANUAL_ERRO = "__MANUAL_ERRO__";
const NAO_SEI = "__NAO_SEI__";

type PaperTheme = "light" | "dark";
type EvalStatus = "anulada" | "blank" | "correct" | "wrong" | "nao_sei";

interface SimuladoFocusViewProps {
  questions: BancoQuestion[];
  initialIndex?: number;
  title?: string;
  onAnswer: (
    id: string | number,
    answer: string,
    isCorrect: boolean,
    options?: { outcome?: "acerto" | "erro" | "nao_sei"; classificacao?: string | null }
  ) => Promise<AnswerSaveResult | void>;
  onExit: () => void;
  onOpenQuestionInStudy?: (questions: BancoQuestion[], index: number) => void;
}

interface SubjectScoringRule {
  points: number;
  weight: number;
  penalty: number;
}

interface SimuladoScoringConfig {
  rules: Record<string, SubjectScoringRule>;
  countAnnulled: boolean;
  goalPoints: number | null;
}

const DEFAULT_RULE: SubjectScoringRule = {
  points: 1,
  weight: 1,
  penalty: 0,
};

const DEFAULT_SCORING_CONFIG: SimuladoScoringConfig = {
  rules: {},
  countAnnulled: false,
  goalPoints: null,
};

interface SubjectStat {
  subject: string;
  total: number;
  validTotal: number;
  answered: number;
  correct: number;
  wrong: number;
  naoSei: number;
  blank: number;
  anulada: number;
  pointsEarned: number;
  pointsMax: number;
  unitPoints: number;
  timeSec: number;
  pctTime: number;
  accuracyPct: number;
  avgSecPerQuestion: number;
  firstIndex: number;
  firstUnansweredIndex: number;
}

function readInitialTheme(): PaperTheme {
  if (typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function formatPoints(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString("pt-BR", {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1,
    maximumFractionDigits: 2,
  });
}

function parseNonNegativeDecimal(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (cleaned === "") return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

interface DecimalInputProps {
  value: number | null;
  onChange: (next: number | null) => void;
  allowEmpty?: boolean;
  fallback?: number;
  placeholder?: string;
  ariaLabel: string;
  className: string;
}

function DecimalInput({
  value,
  onChange,
  allowEmpty = false,
  fallback = 0,
  placeholder,
  ariaLabel,
  className,
}: DecimalInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState("");
  const formatted = value === null ? "" : String(value).replace(".", ",");

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={focused ? draft : formatted}
      onFocus={() => {
        setDraft(formatted);
        setFocused(true);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (!/^[0-9]*[.,]?[0-9]*$/.test(raw)) return;
        setDraft(raw);
        if (raw.trim() === "") {
          if (allowEmpty) onChange(null);
          return;
        }
        const parsed = parseNonNegativeDecimal(raw);
        if (parsed !== null) onChange(parsed);
      }}
      onBlur={() => {
        setFocused(false);
        if (draft.trim() === "") {
          onChange(allowEmpty ? null : fallback);
          return;
        }
        const parsed = parseNonNegativeDecimal(draft);
        onChange(parsed !== null ? parsed : allowEmpty ? null : fallback);
      }}
      className={className}
    />
  );
}

function getStringField(q: BancoQuestion, key: string): unknown {
  return (q as unknown as Record<string, unknown>)[key];
}

function getSubject(q: BancoQuestion): string {
  return String(q.Disciplina || q.materia || "").trim() || "Geral";
}

function computeProvaTitle(questions: BancoQuestion[], title?: string): string {
  if (title?.trim()) return title.trim();
  const first = questions[0];
  if (!first) return "Simulado";
  const p = String(
    first.prova || getStringField(first, "PROVA") || getStringField(first, "Prova") || ""
  ).trim();
  const ano = String(first.Ano ?? getStringField(first, "ano") ?? "").trim();
  if (p && ano) return `${p} · ${ano}`;
  return p || "Simulado";
}

function readScoringConfig(storageKey: string): SimuladoScoringConfig {
  if (typeof window === "undefined") return DEFAULT_SCORING_CONFIG;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return DEFAULT_SCORING_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SimuladoScoringConfig>;
    const rules: Record<string, SubjectScoringRule> = {};
    if (parsed && typeof parsed.rules === "object" && parsed.rules !== null) {
      for (const [subj, rule] of Object.entries(parsed.rules)) {
        if (!rule || typeof rule !== "object") continue;
        const pts = Number(rule.points);
        const wt = Number(rule.weight);
        const pen = Number(rule.penalty);
        rules[subj] = {
          points: Number.isFinite(pts) && pts >= 0 ? pts : 1,
          weight: Number.isFinite(wt) && wt >= 0 ? wt : 1,
          penalty: Number.isFinite(pen) && pen >= 0 ? pen : 0,
        };
      }
    }
    const goal =
      parsed?.goalPoints !== null &&
      parsed?.goalPoints !== undefined &&
      Number.isFinite(Number(parsed.goalPoints)) &&
      Number(parsed.goalPoints) >= 0
        ? Number(parsed.goalPoints)
        : null;
    return {
      rules,
      countAnnulled: Boolean(parsed?.countAnnulled),
      goalPoints: goal,
    };
  } catch {
    return DEFAULT_SCORING_CONFIG;
  }
}

function getGabarito(q: BancoQuestion): string {
  return String(q.respostaCorreta || q.Gabarito || "").trim().toUpperCase();
}

function getTextoApoio(q: BancoQuestion): string {
  return String(
    q["Texto de apoio"] ||
      getStringField(q, "texto_apoio") ||
      getStringField(q, "textoApoio") ||
      ""
  ).trim();
}

function getComentario(q: BancoQuestion): string {
  return String(
    q.explicacao ||
      q.comentario ||
      q["Comentário"] ||
      getStringField(q, "Comentario") ||
      ""
  ).trim();
}

function getAlternativas(q: BancoQuestion): Record<string, string> {
  const map: Record<string, string> = {};
  for (const letter of LETTERS) {
    const val = q[`Alternativa ${letter}` as keyof BancoQuestion] as string | undefined;
    if (val && String(val).trim()) map[letter] = String(val);
  }
  return map;
}

function getQuestionUrl(q: BancoQuestion): string | null {
  const raw = String(q.link || "").trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  const cleanIdq = String(q.ID_Qconcursos || getQuestionIds(q).idq || "").trim();
  if (cleanIdq) {
    return `https://www.qconcursos.com/questoes-de-concursos/questoes?q=${encodeURIComponent(cleanIdq)}`;
  }
  return null;
}

function evaluateAnswer(q: BancoQuestion, chosen?: string | null): EvalStatus {
  if (isQuestaoAnulada(q)) return "anulada";
  if (!chosen) return "blank";
  if (chosen === MANUAL_ACERTO) return "correct";
  if (chosen === MANUAL_ERRO) return "wrong";
  if (chosen === NAO_SEI) return "nao_sei";
  const gab = getGabarito(q);
  return gab && chosen === gab ? "correct" : "wrong";
}

function formatAnswerBadge(chosen?: string | null): string {
  if (!chosen) return "";
  if (chosen === MANUAL_ACERTO) return "✓";
  if (chosen === MANUAL_ERRO) return "✗";
  if (chosen === NAO_SEI) return "?";
  return chosen;
}

function formatAnswerLabel(chosen?: string | null): string {
  if (!chosen) return "";
  if (chosen === MANUAL_ACERTO) return "Acertei (manual)";
  if (chosen === MANUAL_ERRO) return "Errei (manual)";
  if (chosen === NAO_SEI) return "Não sei fazer";
  return chosen;
}

/**
 * Formatação limpa estilo folha de ofício / prova impressa:
 * sem caixas, sem cores fortes, sem negrito.
 */
function formatPaperText(text: string, compact = false): React.ReactElement {
  if (!text) return <></>;

  let cleaned = cleanMathLatex(text).replace(/\r\n?/g, "\n").trim();
  cleaned = cleaned.replace(compact ? /\n{2,}/g : /\n{3,}/g, compact ? "\n" : "\n\n");

  const hasHtml = /<[a-z][\s\S]*>/i.test(cleaned);
  const hasRoman = !compact && !hasHtml && /\b(I{1,3}V?|IV|V|VI{0,3}|IX|X)\.\s/.test(cleaned);

  if (hasRoman) {
    const parts = cleaned.split(/\b((?:X{0,3})(?:IX|IV|V?I{0,3}))\.\s/);
    const elements: React.ReactElement[] = [];

    if (parts[0].trim()) {
      elements.push(
        <span key="intro" className="block mb-3 whitespace-pre-line">
          {parts[0].trim()}
        </span>
      );
    }

    const items: { numeral: string; content: string; key: string }[] = [];
    for (let i = 1; i + 1 < parts.length; i += 2) {
      const numeral = parts[i];
      const content = parts[i + 1];
      if (!numeral || !content) continue;
      items.push({ numeral, content: content.trim(), key: `item-${i}` });
    }

    items.forEach((item, idx) => {
      elements.push(
        <span
          key={item.key}
          className={`flex items-baseline gap-2 pl-4 ${idx < items.length - 1 ? "mb-1.5" : ""}`}
        >
          <span className="shrink-0 min-w-[1.6rem] tabular-nums">{item.numeral}.</span>
          <span className="min-w-0 whitespace-pre-line">{item.content}</span>
        </span>
      );
    });

    return <>{elements}</>;
  }

  if (hasHtml) {
    let html = cleaned
      .replace(/(<\/?(?:p|div|li|ul|ol|blockquote|br|tr|td|th|h[1-6])[^>]*>)\s*\n+/gi, "$1")
      .replace(/\n+\s*(<\/?(?:p|div|li|ul|ol|blockquote|br|tr|td|th|h[1-6])[^>]*>)/gi, "$1")
      .replace(/^(?:<br\s*\/?>|\s|<p[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>)+/gi, "")
      .replace(/(?:<br\s*\/?>|\s|<p[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>)+$/gi, "")
      .replace(/\n/g, "<br/>");
    if (compact) {
      html = html.replace(/(?:<br\s*\/?>\s*){2,}/gi, "<br/>");
    }
    return <span className="block" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }} />;
  }

  return <span className="block whitespace-pre-line">{cleaned}</span>;
}

const THEME_TOKENS = {
  light: {
    backdrop: "bg-[#e5e7eb]",
    bar: "bg-white border-[#d4d4d8]",
    sheet: "bg-white border-[#d4d4d8] shadow-[0_1px_2px_rgba(0,0,0,0.06)]",
    ink: "text-[#111827]",
    inkBody: "text-[#111827]",
    inkMuted: "text-[#52525b]",
    inkSoft: "text-[#3f3f46]",
    inkSep: "text-[#9ca3af]",
    ruleStrong: "border-[#111827]",
    ruleSoft: "border-[#e5e7eb]",
    ruleMid: "border-[#d4d4d8]",
    barTrack: "bg-[#e5e7eb]",
    barFill: "bg-[#111827]",
    btn: "border-[#d4d4d8] bg-white hover:bg-[#f4f4f5] text-[#374151]",
    btnActive: "border-[#111827] bg-[#f4f4f5] text-[#111827]",
    btnPrimary: "bg-[#111827] hover:bg-[#1f2937] text-white",
    btnGhost: "text-[#374151] hover:text-[#111827]",
    linkMuted: "text-[#52525b] hover:text-[#111827]",
    rowHover: "hover:bg-[#f4f4f5]",
    rowActive: "bg-[#f3f4f6]",
    altIdle: "text-[#111827] hover:bg-[#f9fafb]",
    altSelected: "bg-[#f3f4f6] text-[#111827]",
    altLetterSelected: "bg-[#111827] text-white",
    altStruck: "text-[#9ca3af] hover:bg-[#fafafa]",
    scissorIdle: "text-[#9ca3af] hover:text-[#111827]",
    scissorStruck: "text-[#52525b]",
    flagBtn: "border-[#92400e] bg-[#fffbeb] text-[#92400e]",
    flagNote: "text-[#92400e]",
    anuladaBox: "border-[#d4d4d8] bg-[#f9fafb] text-[#52525b]",
    focusOutline: "focus-visible:outline-[#111827]",
    activeOutline: "outline-[#111827]",
    gridBlank: "border-[#d4d4d8] bg-white text-[#52525b] hover:bg-[#f4f4f5]",
    gridAnswered: "border-[#111827] bg-[#111827] text-white",
    gridFlag: "border-[#92400e] bg-[#fffbeb] text-[#92400e]",
    resOkCell: "border-[#15803d] bg-[#f0fdf4] text-[#166534]",
    resErrCell: "border-[#b91c1c] bg-[#fef2f2] text-[#991b1b]",
    resAnulCell: "border-[#d97706] bg-[#fffbeb] text-[#92400e]",
    resOkRow: "bg-[#f0fdf4] text-[#14532d]",
    resErrRow: "bg-[#fef2f2] text-[#7f1d1d]",
    resOkText: "text-[#166534]",
    resErrText: "text-[#991b1b]",
    richCls:
      "question-rich-text font-normal text-[#111827] " +
      "[&_b]:font-normal [&_strong]:font-normal [&_h1]:font-normal [&_h2]:font-normal " +
      "[&_h3]:font-normal [&_h4]:font-normal [&_table]:border-collapse [&_table]:my-3 " +
      "[&_td]:border [&_td]:border-[#cbd5e1] [&_td]:px-2 [&_td]:py-1 " +
      "[&_th]:border [&_th]:border-[#cbd5e1] [&_th]:px-2 [&_th]:py-1 [&_th]:font-normal " +
      "[&_img]:mx-auto [&_img]:my-3 [&_img]:max-h-[340px] [&_img]:object-contain",
    overlay: "bg-black/35",
    drawerOverlay: "bg-black/30",
    modal: "bg-white border-[#d4d4d8]",
    drawer: "bg-white border-[#d4d4d8]",
    input: "border-[#d4d4d8] bg-white text-[#111827] focus:border-[#111827] focus:outline-none",
    spinner: "text-[#374151]",
  },
  dark: {
    backdrop: "bg-[#131417]",
    bar: "bg-[#181a1f] border-[#292c34]",
    sheet: "bg-[#1c1e23] border-[#2b2f38] shadow-[0_1px_2px_rgba(0,0,0,0.28)]",
    ink: "text-[#c4c9d2]",
    inkBody: "text-[#b2b8c2]",
    inkMuted: "text-[#7d8492]",
    inkSoft: "text-[#989fad]",
    inkSep: "text-[#4e5460]",
    ruleStrong: "border-[#4b515e]",
    ruleSoft: "border-[#2a2e36]",
    ruleMid: "border-[#2f333c]",
    barTrack: "bg-[#2a2e36]",
    barFill: "bg-[#8d95a3]",
    btn: "border-[#2f333c] bg-[#1c1e23] hover:bg-[#24272e] text-[#9ea5b2]",
    btnActive: "border-[#5d6473] bg-[#252830] text-[#c4c9d2]",
    btnPrimary: "bg-[#2e323c] hover:bg-[#383d48] text-[#cfd4dc] border border-[#454b58]",
    btnGhost: "text-[#989fad] hover:text-[#c4c9d2]",
    linkMuted: "text-[#7d8492] hover:text-[#b8bec8]",
    rowHover: "hover:bg-[#23262e]",
    rowActive: "bg-[#242830]",
    altIdle: "text-[#b2b8c2] hover:bg-[#22252c]",
    altSelected: "bg-[#252931] text-[#c8cdd6]",
    altLetterSelected: "bg-[#b2b8c2] text-[#17191d]",
    altStruck: "text-[#575d68] hover:bg-[#1f2228]",
    scissorIdle: "text-[#5c626e] hover:text-[#b2b8c2]",
    scissorStruck: "text-[#8e95a3]",
    flagBtn: "border-[#7a6337] bg-[#262016] text-[#c9b17e]",
    flagNote: "text-[#bfa775]",
    anuladaBox: "border-[#2f333c] bg-[#181a1f] text-[#8d94a2]",
    focusOutline: "focus-visible:outline-[#7f8796]",
    activeOutline: "outline-[#8d94a2]",
    gridBlank: "border-[#2f333c] bg-[#1c1e23] text-[#858c99] hover:bg-[#24272e]",
    gridAnswered: "border-[#6b7280] bg-[#30343e] text-[#d2d7df]",
    gridFlag: "border-[#7a6337] bg-[#262016] text-[#c9b17e]",
    resOkCell: "border-[#3f6b50] bg-[#1c2921] text-[#9ec7ad]",
    resErrCell: "border-[#7c454b] bg-[#2b1c1f] text-[#cfa0a5]",
    resAnulCell: "border-[#7a6337] bg-[#262016] text-[#c9b17e]",
    resOkRow: "bg-[#1c2921] text-[#a9cfb7]",
    resErrRow: "bg-[#2b1c1f] text-[#d3a7ac]",
    resOkText: "text-[#9ec7ad]",
    resErrText: "text-[#cfa0a5]",
    richCls:
      "question-rich-text font-normal text-[#b2b8c2] " +
      "[&_b]:font-normal [&_strong]:font-normal [&_h1]:font-normal [&_h2]:font-normal " +
      "[&_h3]:font-normal [&_h4]:font-normal [&_table]:border-collapse [&_table]:my-3 " +
      "[&_td]:border [&_td]:border-[#343842] [&_td]:px-2 [&_td]:py-1 " +
      "[&_th]:border [&_th]:border-[#343842] [&_th]:px-2 [&_th]:py-1 [&_th]:font-normal " +
      "[&_img]:mx-auto [&_img]:my-3 [&_img]:max-h-[340px] [&_img]:object-contain",
    overlay: "bg-black/60",
    drawerOverlay: "bg-black/50",
    modal: "bg-[#1c1e23] border-[#2f333c]",
    drawer: "bg-[#1c1e23] border-[#2b2f38]",
    input: "border-[#2f333c] bg-[#16181d] text-[#c4c9d2] focus:border-[#6b7280] focus:outline-none",
    spinner: "text-[#989fad]",
  },
} as const;

export default function SimuladoFocusView({
  questions,
  initialIndex = 0,
  title,
  onAnswer,
  onExit,
  onOpenQuestionInStudy,
}: SimuladoFocusViewProps) {
  const [paperTheme, setPaperTheme] = useState<PaperTheme>(readInitialTheme);
  const t = THEME_TOKENS[paperTheme];

  const toggleTheme = useCallback(() => {
    setPaperTheme((prev) => {
      const next: PaperTheme = prev === "light" ? "dark" : "light";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const safeInitial = Math.max(0, Math.min(initialIndex, Math.max(0, questions.length - 1)));
  const [currentIndex, setCurrentIndex] = useState(safeInitial);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [eliminated, setEliminated] = useState<Record<string, Record<string, boolean>>>({});
  const [hiddenApoioIds, setHiddenApoioIds] = useState<Record<string, boolean>>({});

  const provaTitle = useMemo(() => computeProvaTitle(questions, title), [questions, title]);
  const scoringStorageKey = useMemo(
    () => `${SCORING_STORAGE_PREFIX}${provaTitle.trim().toLowerCase()}`,
    [provaTitle]
  );

  // Painéis e confirmações (sem window.alert/confirm)
  const [showGrid, setShowGrid] = useState(false);
  const [showTimePanel, setShowTimePanel] = useState(false);
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showConfirmFinish, setShowConfirmFinish] = useState(false);
  const [showConfirmExit, setShowConfirmExit] = useState(false);

  // Configuração de pesos e pontos do simulado (salva por prova no navegador)
  const [scoringConfig, setScoringConfig] = useState<SimuladoScoringConfig>(() =>
    readScoringConfig(`${SCORING_STORAGE_PREFIX}${computeProvaTitle(questions, title).trim().toLowerCase()}`)
  );

  const updateScoringConfig = useCallback(
    (updater: (prev: SimuladoScoringConfig) => SimuladoScoringConfig) => {
      setScoringConfig((prev) => {
        const next = updater(prev);
        try {
          window.localStorage.setItem(scoringStorageKey, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    },
    [scoringStorageKey]
  );

  const updateSubjectRule = useCallback(
    (subject: string, patch: Partial<SubjectScoringRule>) => {
      updateScoringConfig((prev) => {
        const current = prev.rules[subject] ?? DEFAULT_RULE;
        return {
          ...prev,
          rules: {
            ...prev.rules,
            [subject]: { ...current, ...patch },
          },
        };
      });
    },
    [updateScoringConfig]
  );

  // Cronômetro por questão e por matéria (sem deriva: total = soma das matérias)
  const [questionTimeSec, setQuestionTimeSec] = useState<Record<string, number>>({});
  const [subjectTimeSec, setSubjectTimeSec] = useState<Record<string, number>>({});
  const [paused, setPaused] = useState(false);

  // Resultado após finalizar
  const [finished, setFinished] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [savedProgress, setSavedProgress] = useState({ done: 0, total: 0 });
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const [resultSubjectFilter, setResultSubjectFilter] = useState<string | null>(null);

  const currentQuestion = questions[currentIndex];
  const currentId = currentQuestion ? String(currentQuestion.id) : "";
  const currentSubject = currentQuestion ? getSubject(currentQuestion) : "Geral";
  const isApoioHidden = Boolean(currentId && hiddenApoioIds[currentId]);

  const activeTargetRef = useRef({ id: currentId, subject: currentSubject });
  useEffect(() => {
    activeTargetRef.current = { id: currentId, subject: currentSubject };
  }, [currentId, currentSubject]);

  // Incremento exato de 1s na questão atual e na matéria atual (pausa automática se aba ficar oculta)
  useEffect(() => {
    if (
      paused ||
      finished ||
      showConfigPanel ||
      showConfirmFinish ||
      showConfirmExit ||
      !currentId
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const { id, subject } = activeTargetRef.current;
      if (!id) return;
      setQuestionTimeSec((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
      setSubjectTimeSec((prev) => ({ ...prev, [subject]: (prev[subject] ?? 0) + 1 }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [paused, finished, showConfigPanel, showConfirmFinish, showConfirmExit, currentId]);

  const totalElapsedSec = useMemo(
    () => Object.values(subjectTimeSec).reduce((acc, s) => acc + s, 0),
    [subjectTimeSec]
  );

  const currentQuestionSec = currentId ? questionTimeSec[currentId] ?? 0 : 0;
  const currentSubjectSec = subjectTimeSec[currentSubject] ?? 0;

  const answeredCount = useMemo(
    () => questions.reduce((acc, q) => (answers[String(q.id)] ? acc + 1 : acc), 0),
    [answers, questions]
  );

  const flaggedCount = useMemo(
    () => questions.reduce((acc, q) => (flagged[String(q.id)] ? acc + 1 : acc), 0),
    [flagged, questions]
  );

  const blankCount = Math.max(0, questions.length - answeredCount);

  // Estatísticas consolidadas por matéria (tempo + desempenho)
  const subjectStats = useMemo<SubjectStat[]>(() => {
    const order: string[] = [];
    const map = new Map<
      string,
      {
        total: number;
        validTotal: number;
        answered: number;
        correct: number;
        wrong: number;
        naoSei: number;
        blank: number;
        anulada: number;
        firstIndex: number;
        firstUnansweredIndex: number;
      }
    >();

    questions.forEach((q, idx) => {
      const subj = getSubject(q);
      let entry = map.get(subj);
      if (!entry) {
        order.push(subj);
        entry = {
          total: 0,
          validTotal: 0,
          answered: 0,
          correct: 0,
          wrong: 0,
          naoSei: 0,
          blank: 0,
          anulada: 0,
          firstIndex: idx,
          firstUnansweredIndex: -1,
        };
        map.set(subj, entry);
      }

      entry.total += 1;
      const chosen = answers[String(q.id)];
      const st = evaluateAnswer(q, chosen);

      if (st === "anulada") {
        entry.anulada += 1;
      } else {
        entry.validTotal += 1;
        if (chosen) entry.answered += 1;
        else if (entry.firstUnansweredIndex === -1) entry.firstUnansweredIndex = idx;

        if (st === "correct") entry.correct += 1;
        else if (st === "nao_sei") entry.naoSei += 1;
        else if (st === "wrong") entry.wrong += 1;
        else entry.blank += 1;
      }
    });

    return order.map((subj) => {
      const e = map.get(subj)!;
      const rule = scoringConfig.rules[subj] ?? DEFAULT_RULE;
      const unitPoints = rule.points * rule.weight;
      const scoredCount = scoringConfig.countAnnulled ? e.total : e.validTotal;
      const earnedHits = e.correct + (scoringConfig.countAnnulled ? e.anulada : 0);
      const rawEarned = earnedHits * unitPoints - e.wrong * rule.penalty;
      const pointsEarned = Math.max(0, Math.round(rawEarned * 100) / 100);
      const pointsMax = Math.round(scoredCount * unitPoints * 100) / 100;

      const timeSec = subjectTimeSec[subj] ?? 0;
      const pctTime = totalElapsedSec > 0 ? Math.round((timeSec / totalElapsedSec) * 100) : 0;
      const accuracyPct = e.validTotal > 0 ? Math.round((e.correct / e.validTotal) * 100) : 0;
      const denom = e.answered > 0 ? e.answered : e.total;
      const avgSecPerQuestion = denom > 0 ? Math.round(timeSec / denom) : 0;

      return {
        subject: subj,
        total: e.total,
        validTotal: e.validTotal,
        answered: e.answered,
        correct: e.correct,
        wrong: e.wrong,
        naoSei: e.naoSei,
        blank: e.blank,
        anulada: e.anulada,
        pointsEarned,
        pointsMax,
        unitPoints,
        timeSec,
        pctTime,
        accuracyPct,
        avgSecPerQuestion,
        firstIndex: e.firstIndex,
        firstUnansweredIndex: e.firstUnansweredIndex >= 0 ? e.firstUnansweredIndex : e.firstIndex,
      };
    });
  }, [answers, questions, scoringConfig, subjectTimeSec, totalElapsedSec]);

  const currentAlternatives = useMemo(
    () => (currentQuestion ? getAlternativas(currentQuestion) : {}),
    [currentQuestion]
  );
  const availableLetters = useMemo(
    () => LETTERS.filter((l) => Boolean(currentAlternatives[l])),
    [currentAlternatives]
  );
  const currentSelected = currentId ? answers[currentId] ?? null : null;
  const currentUrl = useMemo(
    () => (currentQuestion ? getQuestionUrl(currentQuestion) : null),
    [currentQuestion]
  );
  const currentEliminated = useMemo(
    () => (currentId ? eliminated[currentId] ?? {} : {}),
    [currentId, eliminated]
  );
  const isAnulada = currentQuestion ? isQuestaoAnulada(currentQuestion) : false;
  const isFlagged = currentId ? Boolean(flagged[currentId]) : false;

  const textoApoio = currentQuestion ? getTextoApoio(currentQuestion) : "";
  const formattedApoio = useMemo(
    () => (textoApoio ? formatPaperText(textoApoio) : null),
    [textoApoio]
  );
  const formattedTitle = useMemo(
    () => (currentQuestion?.title?.trim() ? formatPaperText(currentQuestion.title) : null),
    [currentQuestion]
  );
  const formattedPergunta = useMemo(
    () =>
      currentQuestion?.perguntaProblema?.trim() &&
      currentQuestion.perguntaProblema.trim() !== currentQuestion.title?.trim()
        ? formatPaperText(currentQuestion.perguntaProblema)
        : null,
    [currentQuestion]
  );

  const metaParts = useMemo(() => {
    if (!currentQuestion) return [];
    const disc = getSubject(currentQuestion);
    const banca = String(currentQuestion.Banca || currentQuestion.banca || "").trim();
    const ano = String(currentQuestion.Ano ?? getStringField(currentQuestion, "ano") ?? "").trim();
    return [disc, banca, ano].filter(Boolean);
  }, [currentQuestion]);

  const selectOption = useCallback(
    (letter: string) => {
      if (!currentQuestion || isAnulada || finished || paused) return;
      if (currentEliminated[letter]) return;
      setAnswers((prev) => {
        const next = { ...prev };
        if (next[currentId] === letter) delete next[currentId];
        else next[currentId] = letter;
        return next;
      });
    },
    [currentEliminated, currentId, currentQuestion, finished, isAnulada, paused]
  );

  const selectSpecial = useCallback(
    (code: typeof MANUAL_ACERTO | typeof MANUAL_ERRO | typeof NAO_SEI) => {
      if (!currentQuestion || isAnulada || finished || paused) return;
      setAnswers((prev) => {
        const next = { ...prev };
        if (next[currentId] === code) delete next[currentId];
        else next[currentId] = code;
        return next;
      });
    },
    [currentId, currentQuestion, finished, isAnulada, paused]
  );

  const toggleEliminated = useCallback(
    (letter: string) => {
      if (!currentId || finished || isAnulada || paused) return;
      setEliminated((prev) => {
        const qMap = { ...(prev[currentId] ?? {}) };
        if (qMap[letter]) delete qMap[letter];
        else qMap[letter] = true;
        return { ...prev, [currentId]: qMap };
      });
      setAnswers((prev) => {
        if (prev[currentId] !== letter) return prev;
        const next = { ...prev };
        delete next[currentId];
        return next;
      });
    },
    [currentId, finished, isAnulada, paused]
  );

  const toggleFlag = useCallback(() => {
    if (!currentId || finished) return;
    setFlagged((prev) => {
      const next = { ...prev };
      if (next[currentId]) delete next[currentId];
      else next[currentId] = true;
      return next;
    });
  }, [currentId, finished]);

  const clearCurrentAnswer = useCallback(() => {
    if (!currentId || finished || paused) return;
    setAnswers((prev) => {
      if (!prev[currentId]) return prev;
      const next = { ...prev };
      delete next[currentId];
      return next;
    });
  }, [currentId, finished, paused]);

  const goPrev = useCallback(() => {
    setCurrentIndex((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
  }, [questions.length]);

  const resetAllTimers = useCallback(() => {
    setQuestionTimeSec({});
    setSubjectTimeSec({});
  }, []);

  const resetCurrentSubjectTimer = useCallback(() => {
    setSubjectTimeSec((prev) => ({ ...prev, [currentSubject]: 0 }));
    setQuestionTimeSec((prev) => {
      const next = { ...prev };
      for (const q of questions) {
        if (getSubject(q) === currentSubject) delete next[String(q.id)];
      }
      return next;
    });
  }, [currentSubject, questions]);

  // Atalhos de teclado
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") {
        if (showConfigPanel) setShowConfigPanel(false);
        else if (showConfirmFinish) setShowConfirmFinish(false);
        else if (showConfirmExit) setShowConfirmExit(false);
        else if (showTimePanel) setShowTimePanel(false);
        else if (showGrid) setShowGrid(false);
        else if (paused && !finished) setPaused(false);
        return;
      }
      if (finished) return;
      if (e.key.toLowerCase() === "p" && !showConfirmFinish && !showConfirmExit && !showConfigPanel) {
        e.preventDefault();
        setPaused((v) => !v);
        return;
      }
      if (
        showConfirmFinish ||
        showConfirmExit ||
        showConfigPanel ||
        showGrid ||
        showTimePanel ||
        paused
      ) {
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        toggleFlag();
      } else if (e.key.toLowerCase() === "g") {
        e.preventDefault();
        setShowGrid((v) => !v);
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        setShowTimePanel((v) => !v);
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        setShowConfigPanel((v) => !v);
      } else {
        const upper = e.key.toUpperCase();
        const idxByNum = ["1", "2", "3", "4", "5"].indexOf(e.key);
        const targetLetter = idxByNum >= 0 ? LETTERS[idxByNum] : upper;
        if (availableLetters.includes(targetLetter as (typeof LETTERS)[number])) {
          e.preventDefault();
          selectOption(targetLetter);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    availableLetters,
    finished,
    goNext,
    goPrev,
    paused,
    selectOption,
    showConfigPanel,
    showConfirmExit,
    showConfirmFinish,
    showGrid,
    showTimePanel,
    toggleFlag,
  ]);

  const handleRequestExit = () => {
    if (finished || answeredCount === 0) {
      onExit();
      return;
    }
    setShowConfirmExit(true);
  };

  const handleFinalize = async () => {
    setShowConfirmFinish(false);
    setShowTimePanel(false);
    setPaused(true);
    const toSave = questions.filter((q) => {
      const ans = answers[String(q.id)];
      return Boolean(ans) && !isQuestaoAnulada(q);
    });

    if (toSave.length > 0) {
      setSavingBatch(true);
      setSavedProgress({ done: 0, total: toSave.length });
      for (let i = 0; i < toSave.length; i += 1) {
        const q = toSave[i];
        const chosen = answers[String(q.id)];
        let payloadAnswer = chosen;
        let isOk = false;
        let outcome: "acerto" | "erro" | "nao_sei" = "erro";

        if (chosen === MANUAL_ACERTO) {
          payloadAnswer = "Manual (Acerto)";
          isOk = true;
          outcome = "acerto";
        } else if (chosen === MANUAL_ERRO) {
          payloadAnswer = "Manual (Erro)";
          isOk = false;
          outcome = "erro";
        } else if (chosen === NAO_SEI) {
          payloadAnswer = "Não sei resolver";
          isOk = false;
          outcome = "nao_sei";
        } else {
          const gab = getGabarito(q);
          isOk = Boolean(gab) && chosen === gab;
          outcome = isOk ? "acerto" : "erro";
        }

        try {
          await onAnswer(q.id, payloadAnswer, isOk, { outcome });
        } catch (err) {
          console.error("Erro ao salvar resposta do simulado:", err);
        }
        setSavedProgress({ done: i + 1, total: toSave.length });
      }
      setSavingBatch(false);
    }

    setFinished(true);
    setResultSubjectFilter(null);
    setReviewIndex(0);
  };

  const summary = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let naoSei = 0;
    let blank = 0;
    let anulada = 0;
    for (const q of questions) {
      const st = evaluateAnswer(q, answers[String(q.id)]);
      if (st === "anulada") anulada += 1;
      else if (st === "blank") blank += 1;
      else if (st === "correct") correct += 1;
      else if (st === "nao_sei") naoSei += 1;
      else wrong += 1;
    }
    const validTotal = Math.max(0, questions.length - anulada);
    const pct = validTotal > 0 ? Math.round((correct / validTotal) * 100) : 0;
    const avgSec = validTotal > 0 ? Math.round(totalElapsedSec / validTotal) : 0;
    const pointsEarned =
      Math.round(subjectStats.reduce((acc, s) => acc + s.pointsEarned, 0) * 100) / 100;
    const pointsMax =
      Math.round(subjectStats.reduce((acc, s) => acc + s.pointsMax, 0) * 100) / 100;
    const pointsPct = pointsMax > 0 ? Math.round((pointsEarned / pointsMax) * 100) : 0;
    return {
      correct,
      wrong,
      naoSei,
      blank,
      anulada,
      validTotal,
      pct,
      avgSec,
      pointsEarned,
      pointsMax,
      pointsPct,
    };
  }, [answers, questions, subjectStats, totalElapsedSec]);

  const hasCustomScoring = useMemo(
    () =>
      scoringConfig.countAnnulled ||
      scoringConfig.goalPoints !== null ||
      Object.values(scoringConfig.rules).some(
        (r) => r.points !== 1 || r.weight !== 1 || r.penalty !== 0
      ),
    [scoringConfig]
  );

  const configButton = (
    <button
      type="button"
      onClick={() => setShowConfigPanel(true)}
      title="Configurar pesos e pontos (tecla C)"
      aria-label="Configurar pesos e pontos do simulado"
      className={`h-9 w-8 sm:h-8 sm:w-8 border inline-flex items-center justify-center shrink-0 cursor-pointer ${
        showConfigPanel ? t.btnActive : t.btn
      }`}
    >
      <SlidersHorizontal size={13} />
    </button>
  );

  const themeToggleButton = (
    <button
      type="button"
      onClick={toggleTheme}
      title={paperTheme === "dark" ? "Folha clara" : "Folha escura"}
      aria-label={paperTheme === "dark" ? "Mudar para folha clara" : "Mudar para folha escura"}
      className={`h-9 w-9 sm:h-8 sm:w-8 border inline-flex items-center justify-center shrink-0 cursor-pointer ${t.btn}`}
    >
      {paperTheme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
    </button>
  );

  const configDrawer = showConfigPanel ? (
    <div
      className={`fixed inset-0 z-[105] ${t.drawerOverlay} flex justify-end`}
      onClick={() => setShowConfigPanel(false)}
    >
      <div
        className={`w-full max-w-lg h-[100dvh] border-l-0 sm:border-l flex flex-col p-4 sm:p-5 pt-[calc(1rem+env(safe-area-inset-top))] sm:pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 gap-4 ${t.drawer}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`flex items-start justify-between border-b ${t.ruleStrong} pb-2.5 gap-2`}>
          <div className="min-w-0">
            <h3 className={`text-sm font-normal ${t.ink}`}>Configuração do simulado</h3>
            <p className={`text-xs font-normal tabular-nums mt-0.5 ${t.inkMuted}`}>
              Nota máxima: {formatPoints(summary.pointsMax)} pts · salva automaticamente
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowConfigPanel(false)}
            aria-label="Fechar configuração"
            className={`min-w-[36px] min-h-[36px] -mr-1.5 -mt-1 inline-flex items-center justify-center shrink-0 cursor-pointer ${t.linkMuted}`}
          >
            <X size={16} />
          </button>
        </div>

        {/* Opções gerais */}
        <div className={`border-b ${t.ruleSoft} pb-3.5 space-y-2.5 text-xs font-normal`}>
          {/* Alternância de tema acessível no celular */}
          <div className="flex sm:hidden items-center justify-between gap-3">
            <span className={t.inkSoft}>Aparência da folha</span>
            <button
              type="button"
              onClick={toggleTheme}
              className={`h-9 px-3 border text-xs font-normal inline-flex items-center gap-1.5 cursor-pointer ${t.btn}`}
            >
              {paperTheme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
              <span>{paperTheme === "dark" ? "Folha clara" : "Folha escura"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={`inline-flex items-center gap-2 min-h-[36px] sm:min-h-0 cursor-pointer ${t.inkSoft}`}>
              <input
                type="checkbox"
                checked={scoringConfig.countAnnulled}
                onChange={(e) =>
                  updateScoringConfig((prev) => ({
                    ...prev,
                    countAnnulled: e.target.checked,
                  }))
                }
                className="w-4 h-4 sm:w-auto sm:h-auto accent-[#111827] dark:accent-[#b2b8c2]"
              />
              <span>Questões anuladas somam ponto</span>
            </label>

            <button
              type="button"
              onClick={() => updateScoringConfig(() => DEFAULT_SCORING_CONFIG)}
              className={`min-h-[36px] sm:min-h-0 text-[11.5px] font-normal underline underline-offset-2 cursor-pointer ${t.linkMuted}`}
            >
              Restaurar padrão
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className={t.inkSoft}>Meta / nota de corte (opcional)</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <DecimalInput
                value={scoringConfig.goalPoints}
                allowEmpty
                placeholder="Ex.: 70"
                ariaLabel="Meta ou nota de corte em pontos"
                onChange={(next) =>
                  updateScoringConfig((prev) => ({ ...prev, goalPoints: next }))
                }
                className={`h-10 sm:h-7 w-24 sm:w-20 border px-2 text-base sm:text-xs text-right tabular-nums ${t.input}`}
              />
              <span className={t.inkMuted}>pts</span>
            </div>
          </div>
        </div>

        {/* Lista/tabela de pesos e pontos por matéria */}
        <div className="flex-1 overflow-y-auto pr-0.5 sm:pr-1">
          {/* Versão mobile empilhada (sem esmagar o nome da matéria e sem zoom no iOS) */}
          <div className="sm:hidden">
            {subjectStats.map((s) => {
              const rule = scoringConfig.rules[s.subject] ?? DEFAULT_RULE;
              return (
                <div key={s.subject} className={`border-b ${t.ruleSoft} py-3 space-y-2.5`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={`text-[13px] font-normal truncate ${t.ink}`} title={s.subject}>
                      {s.subject}
                    </span>
                    <span className={`text-[11px] font-normal tabular-nums whitespace-nowrap shrink-0 ${t.inkMuted}`}>
                      {scoringConfig.countAnnulled ? s.total : s.validTotal} q · Máx. {formatPoints(s.pointsMax)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="space-y-1">
                      <span className={`block text-[11px] font-normal ${t.inkMuted}`}>Pts/q</span>
                      <DecimalInput
                        value={rule.points}
                        fallback={1}
                        ariaLabel={`Pontos por questão em ${s.subject}`}
                        onChange={(next) => {
                          if (next !== null) updateSubjectRule(s.subject, { points: next });
                        }}
                        className={`h-10 w-full border px-2 text-base text-right tabular-nums ${t.input}`}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className={`block text-[11px] font-normal ${t.inkMuted}`}>Peso</span>
                      <DecimalInput
                        value={rule.weight}
                        fallback={1}
                        ariaLabel={`Peso de ${s.subject}`}
                        onChange={(next) => {
                          if (next !== null) updateSubjectRule(s.subject, { weight: next });
                        }}
                        className={`h-10 w-full border px-2 text-base text-right tabular-nums ${t.input}`}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className={`block text-[11px] font-normal ${t.inkMuted}`}>Erro -</span>
                      <DecimalInput
                        value={rule.penalty}
                        fallback={0}
                        ariaLabel={`Desconto por erro em ${s.subject}`}
                        onChange={(next) => {
                          if (next !== null) updateSubjectRule(s.subject, { penalty: next });
                        }}
                        className={`h-10 w-full border px-2 text-base text-right tabular-nums ${t.input}`}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Versão desktop tabular */}
          <div className="hidden sm:block">
            <table className="w-full border-collapse text-xs font-normal tabular-nums">
              <thead>
                <tr className={`border-b ${t.ruleMid} ${t.inkMuted} text-left`}>
                  <th className="py-1.5 pr-2 font-normal">Matéria</th>
                  <th className="py-1.5 px-1 font-normal text-right whitespace-nowrap" title="Pontos por questão">
                    Pts/q
                  </th>
                  <th className="py-1.5 px-1 font-normal text-right whitespace-nowrap" title="Peso multiplicador">
                    Peso
                  </th>
                  <th className="py-1.5 px-1 font-normal text-right whitespace-nowrap" title="Desconto em pontos por erro">
                    Erro -
                  </th>
                  <th className="py-1.5 pl-2 font-normal text-right whitespace-nowrap">Máx.</th>
                </tr>
              </thead>
              <tbody>
                {subjectStats.map((s) => {
                  const rule = scoringConfig.rules[s.subject] ?? DEFAULT_RULE;
                  return (
                    <tr key={s.subject} className={`border-b ${t.ruleSoft}`}>
                      <td className="py-2 pr-2 max-w-[165px]">
                        <div className={`truncate ${t.ink}`} title={s.subject}>
                          {s.subject}
                        </div>
                        <div className={`text-[10.5px] ${t.inkMuted}`}>
                          {scoringConfig.countAnnulled ? s.total : s.validTotal} q
                          {rule.weight !== 1 || rule.points !== 1
                            ? ` · ${formatPoints(s.unitPoints)} pt/q`
                            : ""}
                        </div>
                      </td>
                      <td className="py-2 px-1 text-right">
                        <DecimalInput
                          value={rule.points}
                          fallback={1}
                          ariaLabel={`Pontos por questão em ${s.subject}`}
                          onChange={(next) => {
                            if (next !== null) updateSubjectRule(s.subject, { points: next });
                          }}
                          className={`h-7 w-14 border px-1.5 text-xs text-right tabular-nums ${t.input}`}
                        />
                      </td>
                      <td className="py-2 px-1 text-right">
                        <DecimalInput
                          value={rule.weight}
                          fallback={1}
                          ariaLabel={`Peso de ${s.subject}`}
                          onChange={(next) => {
                            if (next !== null) updateSubjectRule(s.subject, { weight: next });
                          }}
                          className={`h-7 w-14 border px-1.5 text-xs text-right tabular-nums ${t.input}`}
                        />
                      </td>
                      <td className="py-2 px-1 text-right">
                        <DecimalInput
                          value={rule.penalty}
                          fallback={0}
                          ariaLabel={`Desconto por erro em ${s.subject}`}
                          onChange={(next) => {
                            if (next !== null) updateSubjectRule(s.subject, { penalty: next });
                          }}
                          className={`h-7 w-14 border px-1.5 text-xs text-right tabular-nums ${t.input}`}
                        />
                      </td>
                      <td className={`py-2 pl-2 text-right whitespace-nowrap ${t.inkBody}`}>
                        {formatPoints(s.pointsMax)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className={`text-[11px] font-normal mt-3 leading-relaxed ${t.inkMuted}`}>
            Cálculo por matéria: (acertos × pts/q × peso) − (erros × desconto), mínimo zero.
          </p>
        </div>

        <div className={`border-t ${t.ruleMid} pt-3 flex items-center justify-between gap-3`}>
          <span className={`text-xs font-normal tabular-nums ${t.ink}`}>
            Total: {formatPoints(summary.pointsMax)} pts
          </span>
          <button
            type="button"
            onClick={() => setShowConfigPanel(false)}
            className={`h-10 sm:h-8 px-5 sm:px-4 text-xs font-normal cursor-pointer ${t.btnPrimary}`}
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (!currentQuestion) {
    return (
      <div className={`fixed inset-0 h-[100dvh] z-[90] ${t.backdrop} ${t.ink} flex flex-col items-center justify-center p-6 gap-4 font-sans`}>
        <p className={`text-sm font-normal ${t.inkMuted}`}>Nenhuma questão disponível neste simulado.</p>
        <button
          type="button"
          onClick={onExit}
          className={`h-10 sm:h-auto px-4 py-1.5 border text-xs font-normal cursor-pointer ${t.btn}`}
        >
          Voltar
        </button>
      </div>
    );
  }

  // ── TELA DE CORREÇÃO ──
  if (savingBatch) {
    return (
      <div className={`fixed inset-0 h-[100dvh] z-[90] ${t.backdrop} ${t.ink} flex flex-col items-center justify-center p-6 gap-3 font-sans`}>
        <Loader2 className={`w-5 h-5 animate-spin ${t.spinner}`} />
        <p className={`text-sm font-normal ${t.ink}`}>Corrigindo simulado...</p>
        <p className={`text-xs font-normal ${t.inkMuted} tabular-nums`}>
          {savedProgress.done} / {savedProgress.total}
        </p>
      </div>
    );
  }

  // ── RESULTADO / DESEMPENHO POR MATÉRIA / GABARITO ──
  if (finished) {
    const revQ = reviewIndex !== null ? questions[reviewIndex] : null;
    const revChosen = revQ ? answers[String(revQ.id)] ?? null : null;
    const revGab = revQ ? getGabarito(revQ) : "";
    const revStatus = revQ ? evaluateAnswer(revQ, revChosen) : "blank";
    const revUrl = revQ ? getQuestionUrl(revQ) : null;
    const revTime = revQ ? questionTimeSec[String(revQ.id)] ?? 0 : 0;
    const revAlts = revQ ? getAlternativas(revQ) : {};
    const revCom = revQ ? getComentario(revQ) : "";
    const revMeta = revQ
      ? [
          getSubject(revQ),
          String(revQ.Banca || revQ.banca || "").trim(),
          String(revQ.Ano ?? getStringField(revQ, "ano") ?? "").trim(),
        ].filter(Boolean)
      : [];

    return (
      <div className={`fixed inset-0 h-[100dvh] z-[90] ${t.backdrop} ${t.ink} flex flex-col overflow-hidden font-sans`}>
        <header className={`min-h-[48px] shrink-0 border-b ${t.bar} pt-[env(safe-area-inset-top)] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3`}>
          <button
            type="button"
            onClick={onExit}
            className={`min-h-[36px] inline-flex items-center gap-1.5 text-xs font-normal whitespace-nowrap shrink-0 cursor-pointer ${t.btnGhost}`}
          >
            <ArrowLeft size={14} />
            <span>Simulados</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 py-1.5 sm:py-0">
            <span className={`text-xs font-normal tabular-nums ${t.inkMuted}`}>
              {formatClock(totalElapsedSec)}
            </span>
            {configButton}
            {themeToggleButton}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-0 sm:px-6 sm:py-8 pb-[env(safe-area-inset-bottom)]">
          <div className={`max-w-[900px] min-h-full sm:min-h-0 mx-auto border-x-0 border-t-0 sm:border px-4 sm:px-12 py-6 sm:py-10 space-y-6 sm:space-y-7 ${t.sheet}`}>
            {/* Cabeçalho único da folha de resultado */}
            <div className={`border-b ${t.ruleStrong} pb-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between gap-2.5 sm:gap-3`}>
              <div className="space-y-0.5 min-w-0">
                <h1 className={`text-sm font-normal break-words ${t.ink}`}>{provaTitle}</h1>
                {scoringConfig.goalPoints !== null && (
                  <p
                    className={`text-xs font-normal tabular-nums ${
                      summary.pointsEarned >= scoringConfig.goalPoints
                        ? t.resOkText
                        : t.resErrText
                    }`}
                  >
                    Meta: {formatPoints(scoringConfig.goalPoints)} pts{" "}
                    {summary.pointsEarned >= scoringConfig.goalPoints
                      ? "(atingida)"
                      : `(faltam ${formatPoints(scoringConfig.goalPoints - summary.pointsEarned)} pts)`}
                  </p>
                )}
              </div>
              <div className={`grid grid-cols-2 gap-x-4 gap-y-1 sm:flex sm:flex-wrap sm:items-baseline sm:gap-4 text-xs font-normal tabular-nums ${t.inkSoft}`}>
                <span className={`col-span-2 sm:col-span-1 ${t.ink}`}>
                  Pontos: {formatPoints(summary.pointsEarned)}/{formatPoints(summary.pointsMax)} ({summary.pointsPct}%)
                </span>
                <span>Acertos: {summary.correct}/{summary.validTotal}</span>
                <span>Erros: {summary.wrong}</span>
                {summary.naoSei > 0 && <span>Não sei: {summary.naoSei}</span>}
                <span>Branco: {summary.blank}</span>
                <span>Tempo: {formatClock(totalElapsedSec)}</span>
              </div>
            </div>

            {/* Desempenho, pontos e tempo por matéria */}
            {subjectStats.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <h2 className={`text-xs font-normal ${t.inkMuted}`}>
                    Desempenho por matéria
                    {hasCustomScoring ? " (com pesos)" : ""}
                  </h2>
                  <div className="flex items-baseline gap-3">
                    {resultSubjectFilter && (
                      <button
                        type="button"
                        onClick={() => setResultSubjectFilter(null)}
                        className={`text-[11.5px] font-normal underline underline-offset-2 cursor-pointer ${t.linkMuted}`}
                      >
                        Mostrar todas
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowConfigPanel(true)}
                      className={`text-[11.5px] font-normal underline underline-offset-2 cursor-pointer ${t.linkMuted}`}
                    >
                      Configurar pontos
                    </button>
                  </div>
                </div>

                {/* Lista empilhada para celular (evita rolagem lateral) */}
                <div className={`sm:hidden border-t ${t.ruleMid} text-xs font-normal tabular-nums`}>
                  {subjectStats.map((s) => {
                    const isActive = resultSubjectFilter === s.subject;
                    return (
                      <button
                        key={s.subject}
                        type="button"
                        onClick={() => {
                          setResultSubjectFilter(isActive ? null : s.subject);
                          setReviewIndex(s.firstIndex);
                        }}
                        className={`w-full text-left border-b ${t.ruleSoft} py-3 px-1.5 space-y-1.5 cursor-pointer transition-colors ${
                          isActive ? t.rowActive : t.rowHover
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <span className={`truncate ${t.ink}`}>{s.subject}</span>
                          <span className={`shrink-0 ${t.inkBody}`}>
                            {s.correct}/{s.validTotal}{" "}
                            <span className={t.inkMuted}>({s.accuracyPct}%)</span>
                          </span>
                        </div>
                        <div className={`h-[2px] w-full ${t.barTrack}`}>
                          <div
                            className={`h-full ${t.barFill}`}
                            style={{ width: `${s.accuracyPct}%` }}
                          />
                        </div>
                        <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[11px] ${t.inkMuted}`}>
                          <span className={t.ink}>
                            Pts: {formatPoints(s.pointsEarned)}/{formatPoints(s.pointsMax)}
                          </span>
                          <span>
                            E:{s.wrong} · NS:{s.naoSei} · B:{s.blank}
                          </span>
                        </div>
                        <div className={`flex items-baseline justify-between gap-2 text-[11px] ${t.inkMuted}`}>
                          <span>Tempo: {formatClock(s.timeSec)} ({s.pctTime}%)</span>
                          <span>Média: {formatClock(s.avgSecPerQuestion)}/q</span>
                        </div>
                      </button>
                    );
                  })}
                  <div className={`py-2.5 px-1.5 space-y-1 border-b ${t.ruleMid} ${t.ink}`}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span>Total</span>
                      <span>
                        {summary.correct}/{summary.validTotal}{" "}
                        <span className={t.inkMuted}>({summary.pct}%)</span>
                      </span>
                    </div>
                    <div className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[11px] ${t.inkMuted}`}>
                      <span className={t.ink}>
                        Pts: {formatPoints(summary.pointsEarned)}/{formatPoints(summary.pointsMax)}
                      </span>
                      <span>
                        {formatClock(totalElapsedSec)} · {formatClock(summary.avgSec)}/q
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tabela para desktop */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full border-collapse text-xs font-normal tabular-nums">
                    <thead>
                      <tr className={`border-b ${t.ruleMid} ${t.inkMuted} text-left`}>
                        <th className="py-1.5 pr-3 font-normal">Matéria</th>
                        <th className="py-1.5 px-2 font-normal text-right whitespace-nowrap">Acertos</th>
                        <th className="py-1.5 px-1.5 font-normal text-right" title="Erros">E</th>
                        <th className="py-1.5 px-1.5 font-normal text-right" title="Não sei fazer">NS</th>
                        <th className="py-1.5 px-1.5 font-normal text-right" title="Em branco">B</th>
                        <th className="py-1.5 px-2 font-normal text-right whitespace-nowrap">Pontos</th>
                        <th className="py-1.5 px-2 font-normal text-right whitespace-nowrap">Tempo</th>
                        <th className="py-1.5 px-2 font-normal text-right whitespace-nowrap">% tempo</th>
                        <th className="py-1.5 pl-2 font-normal text-right whitespace-nowrap">Média/q</th>
                      </tr>
                    </thead>
                    <tbody>
                      {subjectStats.map((s) => {
                        const isActive = resultSubjectFilter === s.subject;
                        return (
                          <tr
                            key={s.subject}
                            onClick={() => {
                              setResultSubjectFilter(isActive ? null : s.subject);
                              setReviewIndex(s.firstIndex);
                            }}
                            className={`border-b ${t.ruleSoft} transition-colors cursor-pointer ${
                              isActive ? t.rowActive : t.rowHover
                            }`}
                          >
                            <td className="py-2 pr-3 max-w-[230px]">
                              <div className={`truncate ${t.ink}`}>{s.subject}</div>
                              <div className={`mt-1 h-[2px] w-full max-w-[140px] ${t.barTrack}`}>
                                <div
                                  className={`h-full ${t.barFill}`}
                                  style={{ width: `${s.accuracyPct}%` }}
                                />
                              </div>
                            </td>
                            <td className={`py-2 px-2 text-right whitespace-nowrap ${t.inkBody}`}>
                              {s.correct}/{s.validTotal}{" "}
                              <span className={t.inkMuted}>({s.accuracyPct}%)</span>
                            </td>
                            <td className={`py-2 px-1.5 text-right ${t.inkSoft}`}>{s.wrong}</td>
                            <td className={`py-2 px-1.5 text-right ${t.inkSoft}`}>{s.naoSei}</td>
                            <td className={`py-2 px-1.5 text-right ${t.inkSoft}`}>{s.blank}</td>
                            <td className={`py-2 px-2 text-right whitespace-nowrap ${t.ink}`}>
                              {formatPoints(s.pointsEarned)}
                              <span className={t.inkMuted}>/{formatPoints(s.pointsMax)}</span>
                            </td>
                            <td className={`py-2 px-2 text-right whitespace-nowrap ${t.inkBody}`}>
                              {formatClock(s.timeSec)}
                            </td>
                            <td className={`py-2 px-2 text-right ${t.inkMuted}`}>{s.pctTime}%</td>
                            <td className={`py-2 pl-2 text-right whitespace-nowrap ${t.inkMuted}`}>
                              {formatClock(s.avgSecPerQuestion)}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className={`border-t ${t.ruleMid} ${t.ink}`}>
                        <td className="py-2 pr-3">Total</td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {summary.correct}/{summary.validTotal}{" "}
                          <span className={t.inkMuted}>({summary.pct}%)</span>
                        </td>
                        <td className="py-2 px-1.5 text-right">{summary.wrong}</td>
                        <td className="py-2 px-1.5 text-right">{summary.naoSei}</td>
                        <td className="py-2 px-1.5 text-right">{summary.blank}</td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {formatPoints(summary.pointsEarned)}
                          <span className={t.inkMuted}>/{formatPoints(summary.pointsMax)}</span>
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {formatClock(totalElapsedSec)}
                        </td>
                        <td className={`py-2 px-2 text-right ${t.inkMuted}`}>
                          {totalElapsedSec > 0 ? "100%" : "0%"}
                        </td>
                        <td className={`py-2 pl-2 text-right whitespace-nowrap ${t.inkMuted}`}>
                          {formatClock(summary.avgSec)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Grade compacta de gabarito */}
            <div>
              <div className={`flex flex-wrap items-baseline justify-between gap-2 mb-2 text-xs font-normal ${t.inkMuted}`}>
                <span className="truncate">
                  Gabarito
                  {resultSubjectFilter ? ` · ${resultSubjectFilter}` : ""}
                </span>
                <span className="text-[11px] sm:text-xs">Toque em um número para revisar</span>
              </div>
              <div className="grid grid-cols-4 min-[390px]:grid-cols-5 sm:grid-cols-10 md:grid-cols-12 gap-1.5 sm:gap-1">
                {questions.map((q, idx) => {
                  const qSubj = getSubject(q);
                  const dimmed = Boolean(resultSubjectFilter && qSubj !== resultSubjectFilter);
                  const chosen = answers[String(q.id)];
                  const gab = getGabarito(q);
                  const st = evaluateAnswer(q, chosen);
                  const isCurrent = reviewIndex === idx;
                  let cellCls: string = t.gridBlank;
                  let mark = "–";
                  if (st === "anulada") {
                    cellCls = t.resAnulCell;
                    mark = "AN";
                  } else if (st === "correct") {
                    cellCls = t.resOkCell;
                    mark = chosen === MANUAL_ACERTO ? "✓" : gab;
                  } else if (st === "nao_sei") {
                    cellCls = t.resAnulCell;
                    mark = "?";
                  } else if (st === "wrong") {
                    cellCls = t.resErrCell;
                    mark = chosen === MANUAL_ERRO ? "✗" : `${chosen}/${gab || "?"}`;
                  }
                  return (
                    <button
                      key={String(q.id)}
                      type="button"
                      onClick={() => setReviewIndex(idx)}
                      className={`border min-h-[42px] sm:min-h-0 px-2 sm:px-1.5 py-2 sm:py-1 flex items-center justify-between gap-1 text-[11px] font-normal tabular-nums cursor-pointer transition-opacity ${cellCls} ${
                        isCurrent ? `outline-2 outline-offset-1 ${t.activeOutline}` : ""
                      } ${dimmed ? "opacity-25" : "opacity-100"}`}
                    >
                      <span className="text-[10px] opacity-75">{String(idx + 1).padStart(2, "0")}</span>
                      <span>{mark}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Revisão da questão selecionada */}
            {revQ && reviewIndex !== null && (
              <div className={`pt-5 border-t ${t.ruleMid} space-y-4`}>
                <div className={`flex flex-col sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between gap-2 text-xs font-normal ${t.inkMuted}`}>
                  <div className="tabular-nums break-words">
                    <span className={t.ink}>
                      {String(reviewIndex + 1).padStart(2, "0")}.
                    </span>
                    {revMeta.length > 0 && <span className="ml-1.5">{revMeta.join(" · ")}</span>}
                    <span className="ml-2">· {formatClock(revTime)}</span>
                    {revGab && <span className={`ml-2 ${t.resOkText}`}>· Gab: {revGab}</span>}
                    {revChosen && (
                      <span
                        className={`ml-2 ${
                          revStatus === "correct"
                            ? t.resOkText
                            : revStatus === "nao_sei"
                            ? t.flagNote
                            : t.resErrText
                        }`}
                      >
                        · Você: {formatAnswerLabel(revChosen)}
                      </span>
                    )}
                    {!revChosen && !isQuestaoAnulada(revQ) && (
                      <span className={`ml-2 ${t.inkMuted}`}>· Em branco</span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 sm:gap-3">
                    {revUrl && (
                      <a
                        href={revUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`min-h-[32px] sm:min-h-0 inline-flex items-center gap-1 text-xs font-normal underline underline-offset-2 whitespace-nowrap ${t.linkMuted}`}
                      >
                        <span>Link</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                    {onOpenQuestionInStudy && (
                      <button
                        type="button"
                        onClick={() => onOpenQuestionInStudy(questions, reviewIndex)}
                        className={`min-h-[32px] sm:min-h-0 text-xs font-normal underline underline-offset-2 cursor-pointer whitespace-nowrap ${t.btnGhost}`}
                      >
                        Modo estudo
                      </button>
                    )}
                  </div>
                </div>

                {revQ.title?.trim() && (
                  <div className={`${t.richCls} text-[14.5px] leading-[1.6] break-words [overflow-wrap:anywhere]`}>
                    {formatPaperText(revQ.title)}
                  </div>
                )}

                <div className="space-y-1">
                  {LETTERS.filter((l) => Boolean(revAlts[l])).map((letter) => {
                    const isRight = letter === revGab;
                    const isWrongPick = letter === revChosen && letter !== revGab;
                    let rowCls: string = t.inkBody;
                    let marker = "";
                    if (isRight) {
                      rowCls = t.resOkRow;
                      marker = "(gabarito)";
                    } else if (isWrongPick) {
                      rowCls = t.resErrRow;
                      marker = "(sua)";
                    }
                    return (
                      <div
                        key={letter}
                        className={`flex items-baseline gap-2 px-2 py-2 sm:py-1 text-[14px] font-normal leading-[1.55] ${rowCls}`}
                      >
                        <span className="shrink-0 w-5">{letter})</span>
                        <span className="flex-1 min-w-0 break-words [overflow-wrap:anywhere]">
                          {formatPaperText(revAlts[letter], true)}
                        </span>
                        {marker && (
                          <span className="text-[11px] shrink-0 opacity-80">{marker}</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {revCom && (
                  <div className={`pt-3 border-t ${t.ruleSoft} text-[13.5px] font-normal ${t.inkSoft} leading-[1.58] break-words [overflow-wrap:anywhere]`}>
                    <span className={t.ink}>Comentário: </span>
                    <span className="inline">{formatPaperText(revCom)}</span>
                  </div>
                )}
              </div>
            )}

            <div className={`pt-4 border-t ${t.ruleSoft} flex justify-end`}>
              <button
                type="button"
                onClick={onExit}
                className={`h-10 sm:h-8 w-full sm:w-auto px-4 text-xs font-normal cursor-pointer ${t.btnPrimary}`}
              >
                Voltar aos Simulados
              </button>
            </div>
          </div>
        </main>
        {configDrawer}
      </div>
    );
  }

  // ── MODO PROVA EM FOLHA DE OFÍCIO (SEM REDUNDÂNCIAS) ──
  return (
    <div className={`fixed inset-0 h-[100dvh] z-[90] ${t.backdrop} ${t.ink} flex flex-col overflow-hidden select-text font-sans`}>
      {/* Barra superior enxuta: cada informação aparece uma única vez */}
      <header className={`min-h-[48px] shrink-0 border-b ${t.bar} pt-[env(safe-area-inset-top)] px-2 sm:px-6 flex items-center justify-between gap-1.5 sm:gap-2`}>
        <div className="flex items-center gap-1 sm:gap-2.5 min-w-0 py-1.5 sm:py-0">
          <button
            type="button"
            onClick={handleRequestExit}
            className={`min-w-[32px] min-h-[36px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-normal px-1 sm:px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer ${t.btnGhost}`}
            aria-label="Sair do simulado"
          >
            <ArrowLeft size={14} />
            <span className="hidden sm:inline">Sair</span>
          </button>
          <span className={`hidden sm:inline ${t.inkSep}`} aria-hidden="true">|</span>
          <span className={`hidden sm:inline text-xs font-normal truncate max-w-[260px] ${t.ink}`}>
            {provaTitle}
          </span>
          <span className={`sm:hidden text-[11.5px] font-normal tabular-nums whitespace-nowrap ${t.ink}`}>
            {String(currentIndex + 1).padStart(2, "0")}/{questions.length}
          </span>
        </div>

        <div className={`hidden md:flex items-center gap-2 text-xs font-normal tabular-nums shrink-0 ${t.inkMuted}`}>
          <span className={t.ink}>
            {String(currentIndex + 1).padStart(2, "0")} / {questions.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>{answeredCount} resp.</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 py-1.5 sm:py-0">
          {/* Pausar / retomar + cronômetro total + painel de tempo por matéria */}
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setPaused((v) => !v)}
              title={paused ? "Retomar (tecla P)" : "Pausar (tecla P)"}
              aria-label={paused ? "Retomar cronômetro" : "Pausar cronômetro"}
              className={`h-9 w-8 sm:h-8 sm:w-8 border border-r-0 inline-flex items-center justify-center shrink-0 cursor-pointer ${
                paused ? t.flagBtn : t.btn
              }`}
            >
              {paused ? <Play size={11} /> : <Pause size={11} />}
            </button>
            <button
              type="button"
              onClick={() => setShowTimePanel((v) => !v)}
              title="Tempo por matéria (tecla T)"
              aria-expanded={showTimePanel}
              className={`h-9 sm:h-8 px-1.5 sm:px-2.5 border text-[11.5px] sm:text-xs font-normal tabular-nums inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                showTimePanel ? t.btnActive : t.btn
              }`}
            >
              <span>{formatClock(totalElapsedSec)}</span>
              <span className={`hidden lg:inline ${t.inkMuted}`}>
                · {formatClock(currentSubjectSec)}
              </span>
            </button>
          </div>

          {configButton}
          <span className="hidden sm:inline-flex">{themeToggleButton}</span>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Cartão-resposta (tecla G)"
            aria-label="Abrir cartão-resposta"
            aria-expanded={showGrid}
            className={`h-9 w-8 sm:h-8 sm:w-auto px-0 sm:px-2.5 border text-xs font-normal inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
              showGrid ? t.btnActive : t.btn
            }`}
          >
            <LayoutGrid size={13} />
            <span className="hidden sm:inline">Cartão</span>
            <span className="hidden sm:inline md:hidden tabular-nums">
              {currentIndex + 1}/{questions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowConfirmFinish(true)}
            className={`h-9 sm:h-8 px-2 sm:px-3 text-[11.5px] sm:text-xs font-normal whitespace-nowrap cursor-pointer ${t.btnPrimary}`}
          >
            Finalizar
          </button>
        </div>
      </header>

      {/* Folha de ofício A4 centralizada */}
      <main className="flex-1 min-h-0 overflow-y-auto p-0 sm:px-6 sm:py-7 relative">
        {paused ? (
          <div className={`w-full max-w-[820px] min-h-full sm:min-h-0 mx-auto border-x-0 border-t-0 sm:border px-4 sm:px-14 py-10 sm:py-12 flex flex-col items-center text-center gap-5 ${t.sheet}`}>
            <div className="space-y-1">
              <p className={`text-sm font-normal ${t.ink}`}>Simulado pausado</p>
              <p className={`text-xs font-normal tabular-nums ${t.inkMuted}`}>
                Tempo total: {formatClock(totalElapsedSec)} · {answeredCount}/{questions.length} respondidas
              </p>
            </div>

            {subjectStats.length > 0 && (
              <div className={`w-full max-w-md border-t border-b ${t.ruleSoft} py-3 space-y-2 sm:space-y-1.5 text-xs font-normal tabular-nums`}>
                {subjectStats.map((s) => (
                  <div key={s.subject} className="flex items-center justify-between gap-3">
                    <span className={`truncate text-left ${t.inkSoft}`}>{s.subject}</span>
                    <span className={`shrink-0 ${t.inkMuted}`}>
                      {s.answered}/{s.total} · {formatClock(s.timeSec)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setPaused(false)}
              className={`h-10 sm:h-9 px-5 inline-flex items-center gap-2 text-xs font-normal cursor-pointer ${t.btnPrimary}`}
            >
              <Play size={12} />
              <span>Retomar simulado</span>
            </button>
          </div>
        ) : (
          <article className={`w-full max-w-[820px] min-h-full sm:min-h-[calc(100%-0.5rem)] mx-auto border-x-0 border-t-0 sm:border px-4 sm:px-14 py-5 sm:py-11 flex flex-col ${t.sheet}`}>
            {/* Cabeçalho único da questão (sem repetir título da prova nem contador) */}
            <div className={`border-b ${t.ruleSoft} pb-2.5 mb-4 sm:mb-5 flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-2`}>
              <div className="flex flex-wrap items-baseline gap-1.5 min-w-0 text-[13px] font-normal">
                <span className={`${t.ink} tabular-nums`}>
                  {String(currentIndex + 1).padStart(2, "0")}.
                </span>
                {metaParts.length > 0 && (
                  <span className={`${t.inkMuted} text-[12px] break-words`}>{metaParts.join(" · ")}</span>
                )}
                {isFlagged && (
                  <span className={`text-[11.5px] ${t.flagNote}`}>· dúvida</span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-3 shrink-0 text-[11.5px] font-normal">
                <span
                  title="Tempo nesta questão"
                  className={`tabular-nums inline-flex items-center gap-1 ${t.inkMuted}`}
                >
                  <Clock size={11} />
                  {formatClock(currentQuestionSec)}
                </span>

                {currentUrl && (
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1 underline underline-offset-2 whitespace-nowrap ${t.linkMuted}`}
                  >
                    <span>Link</span>
                    <ExternalLink size={11} />
                  </a>
                )}

                {textoApoio && (
                  <button
                    type="button"
                    onClick={() =>
                      setHiddenApoioIds((prev) => ({
                        ...prev,
                        [currentId]: !prev[currentId],
                      }))
                    }
                    className={`underline underline-offset-2 whitespace-nowrap cursor-pointer ${t.linkMuted}`}
                  >
                    {isApoioHidden ? "Texto de apoio" : "Ocultar apoio"}
                  </button>
                )}
              </div>
            </div>

            {/* Texto de apoio inline */}
            {formattedApoio && !isApoioHidden && (
              <div className={`mb-4 pb-3 border-b ${t.ruleSoft} text-[13.5px] font-normal italic ${t.inkSoft} leading-[1.58] break-words [overflow-wrap:anywhere]`}>
                <span className={`not-italic ${t.ink}`}>Texto de apoio: </span>
                <span className="inline">{formattedApoio}</span>
              </div>
            )}

            {/* Enunciado padrão sem negrito */}
            <div className="space-y-3 mb-5">
              {formattedTitle && (
                <div
                  className={`${t.richCls} text-[14.5px] sm:text-[15px] leading-[1.62] break-words [overflow-wrap:anywhere]`}
                >
                  {formattedTitle}
                </div>
              )}
              {formattedPergunta && (
                <div
                  className={`${t.richCls} text-[14.5px] sm:text-[15px] leading-[1.62] break-words [overflow-wrap:anywhere]`}
                >
                  {formattedPergunta}
                </div>
              )}
            </div>

            {isAnulada && (
              <p className={`mb-4 py-1.5 px-2.5 border text-xs font-normal ${t.anuladaBox}`}>
                Questão anulada pela banca.
              </p>
            )}

            {/* Alternativas puras direto na folha, ou marcação manual sem repetir o link */}
            {availableLetters.length > 0 ? (
              <div className="space-y-1.5 sm:space-y-1" role="radiogroup" aria-label="Alternativas">
                {availableLetters.map((letter) => {
                  const isSelected = currentSelected === letter;
                  const isStruck = Boolean(currentEliminated[letter]);

                  return (
                    <button
                      key={letter}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={isAnulada}
                      onClick={() => selectOption(letter)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        toggleEliminated(letter);
                      }}
                      className={`group w-full flex items-start sm:items-baseline gap-2 px-2 py-2.5 sm:py-1.5 min-h-[44px] sm:min-h-0 text-left transition-colors outline-none focus-visible:outline-1 ${t.focusOutline} cursor-pointer disabled:cursor-not-allowed ${
                        isSelected
                          ? t.altSelected
                          : isStruck
                          ? t.altStruck
                          : t.altIdle
                      }`}
                    >
                      <span
                        className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[13.5px] font-normal shrink-0 mt-0.5 sm:mt-0 transition-colors ${
                          isSelected ? t.altLetterSelected : ""
                        }`}
                      >
                        {letter})
                      </span>

                      <span
                        className={`flex-1 min-w-0 text-[14px] sm:text-[14.5px] font-normal leading-[1.58] break-words [overflow-wrap:anywhere] ${
                          isStruck ? "line-through" : ""
                        }`}
                      >
                        {formatPaperText(currentAlternatives[letter], true)}
                      </span>

                      {!isAnulada && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleEliminated(letter);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleEliminated(letter);
                            }
                          }}
                          title={isStruck ? "Restaurar alternativa" : "Riscar alternativa"}
                          aria-label={isStruck ? `Restaurar ${letter}` : `Riscar ${letter}`}
                          className={`min-w-[36px] min-h-[36px] -my-1 -mr-1 sm:m-0 sm:min-w-0 sm:min-h-0 sm:p-1 flex items-center justify-center self-center sm:self-auto shrink-0 transition-opacity cursor-pointer ${
                            isStruck
                              ? `${t.scissorStruck} opacity-100`
                              : `${t.scissorIdle} opacity-60 sm:opacity-0 sm:group-hover:opacity-100`
                          }`}
                        >
                          <Scissors size={13} className="sm:w-3 sm:h-3" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={`pt-3 mt-1 border-t ${t.ruleSoft} space-y-3`}>
                <p className={`text-xs font-normal ${t.inkMuted}`}>
                  Sem alternativas cadastradas. Registre seu resultado:
                </p>

                {!isAnulada && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => selectSpecial(MANUAL_ACERTO)}
                      aria-pressed={currentSelected === MANUAL_ACERTO}
                      className={`h-11 sm:h-9 px-3 border text-xs font-normal cursor-pointer transition-colors ${
                        currentSelected === MANUAL_ACERTO ? t.resOkCell : t.btn
                      }`}
                    >
                      {currentSelected === MANUAL_ACERTO ? "✓ Acertei" : "Acertei"}
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSpecial(MANUAL_ERRO)}
                      aria-pressed={currentSelected === MANUAL_ERRO}
                      className={`h-11 sm:h-9 px-3 border text-xs font-normal cursor-pointer transition-colors ${
                        currentSelected === MANUAL_ERRO ? t.resErrCell : t.btn
                      }`}
                    >
                      {currentSelected === MANUAL_ERRO ? "✗ Errei" : "Errei"}
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSpecial(NAO_SEI)}
                      aria-pressed={currentSelected === NAO_SEI}
                      className={`h-11 sm:h-9 px-3 border text-xs font-normal cursor-pointer transition-colors ${
                        currentSelected === NAO_SEI ? t.flagBtn : t.btn
                      }`}
                    >
                      {currentSelected === NAO_SEI ? "? Não sei fazer" : "Não sei fazer"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Ação discreta de limpar resposta no celular (mantém o rodapé livre) */}
            {currentSelected && !isAnulada && !paused && (
              <div className="sm:hidden pt-3">
                <button
                  type="button"
                  onClick={clearCurrentAnswer}
                  className={`min-h-[36px] text-xs font-normal underline underline-offset-2 cursor-pointer ${t.linkMuted}`}
                >
                  Limpar resposta
                </button>
              </div>
            )}
          </article>
        )}
      </main>

      {/* Rodapé enxuto */}
      <footer className={`min-h-[54px] sm:h-13 shrink-0 border-t ${t.bar} px-3 sm:px-6 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:py-0`}>
        <div className="h-full max-w-[820px] mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleFlag}
              aria-pressed={isFlagged}
              className={`h-10 sm:h-8 px-2.5 border text-xs font-normal whitespace-nowrap cursor-pointer ${
                isFlagged ? t.flagBtn : t.btn
              }`}
            >
              {isFlagged ? "Dúvida ✓" : "Dúvida"}
            </button>

            {availableLetters.length > 0 && !isAnulada && (
              <button
                type="button"
                onClick={() => selectSpecial(NAO_SEI)}
                aria-pressed={currentSelected === NAO_SEI}
                className={`h-10 sm:h-8 px-2.5 border text-xs font-normal whitespace-nowrap cursor-pointer ${
                  currentSelected === NAO_SEI ? t.flagBtn : t.btn
                }`}
              >
                {currentSelected === NAO_SEI ? "? Não sei" : "Não sei"}
              </button>
            )}

            {currentSelected && !isAnulada && !paused && (
              <button
                type="button"
                onClick={clearCurrentAnswer}
                className={`hidden sm:inline-flex items-center h-8 px-2 text-xs font-normal underline underline-offset-2 whitespace-nowrap cursor-pointer ${t.linkMuted}`}
                title="Limpar resposta marcada"
              >
                Limpar
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={goPrev}
              disabled={currentIndex === 0}
              aria-label="Questão anterior"
              className={`h-10 w-10 sm:h-8 sm:w-auto px-0 sm:px-3 border text-xs font-normal disabled:opacity-35 disabled:pointer-events-none inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${t.btn}`}
            >
              <ChevronLeft size={15} className="sm:w-[13px] sm:h-[13px]" />
              <span className="hidden sm:inline">Anterior</span>
            </button>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={goNext}
                className={`h-10 sm:h-8 px-3.5 text-xs font-normal inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${t.btnPrimary}`}
              >
                <span>Próxima</span>
                <ChevronRight size={15} className="sm:w-[13px] sm:h-[13px]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowConfirmFinish(true)}
                className={`h-10 sm:h-8 px-3.5 text-xs font-normal whitespace-nowrap cursor-pointer ${t.btnPrimary}`}
              >
                Concluir
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Gaveta: Tempo por matéria */}
      {showTimePanel && (
        <div
          className={`fixed inset-0 z-[95] ${t.drawerOverlay} flex justify-end`}
          onClick={() => setShowTimePanel(false)}
        >
          <div
            className={`w-full max-w-sm h-[100dvh] border-l-0 sm:border-l flex flex-col p-4 sm:p-5 pt-[calc(1rem+env(safe-area-inset-top))] sm:pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 gap-4 ${t.drawer}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-start justify-between border-b ${t.ruleStrong} pb-2.5 gap-2`}>
              <div>
                <h3 className={`text-sm font-normal ${t.ink}`}>Tempo por matéria</h3>
                <p className={`text-xs font-normal tabular-nums mt-0.5 ${t.inkMuted}`}>
                  Total: {formatClock(totalElapsedSec)}
                  {paused ? " · pausado" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTimePanel(false)}
                aria-label="Fechar painel de tempo"
                className={`min-w-[36px] min-h-[36px] -mr-1.5 -mt-1 inline-flex items-center justify-center cursor-pointer ${t.linkMuted}`}
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPaused((v) => !v)}
                className={`h-9 sm:h-8 px-3 border text-xs font-normal inline-flex items-center gap-1.5 cursor-pointer ${
                  paused ? t.flagBtn : t.btn
                }`}
              >
                {paused ? <Play size={11} /> : <Pause size={11} />}
                <span>{paused ? "Retomar" : "Pausar"}</span>
              </button>
              <button
                type="button"
                onClick={resetCurrentSubjectTimer}
                className={`h-9 sm:h-8 px-2.5 border text-xs font-normal cursor-pointer ${t.btn}`}
              >
                Zerar matéria atual
              </button>
              <button
                type="button"
                onClick={resetAllTimers}
                className={`h-9 sm:h-8 px-2 text-xs font-normal underline underline-offset-2 ml-auto cursor-pointer ${t.linkMuted}`}
              >
                Zerar tudo
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 sm:pr-1">
              {subjectStats.map((s) => {
                const isCurrent = s.subject === currentSubject;
                return (
                  <button
                    key={s.subject}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(s.firstUnansweredIndex);
                      setShowTimePanel(false);
                    }}
                    className={`w-full text-left border px-3 py-3 sm:py-2.5 space-y-1.5 transition-colors cursor-pointer ${
                      isCurrent ? `${t.ruleMid} ${t.rowActive}` : `${t.ruleSoft} ${t.rowHover}`
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs font-normal">
                      <span className={`truncate ${t.ink}`}>
                        {s.subject}
                        {isCurrent ? " (atual)" : ""}
                      </span>
                      <span className={`tabular-nums shrink-0 ${t.inkBody}`}>
                        {formatClock(s.timeSec)}
                      </span>
                    </div>

                    <div className={`h-[2px] w-full ${t.barTrack}`}>
                      <div
                        className={`h-full ${t.barFill}`}
                        style={{ width: `${s.pctTime}%` }}
                      />
                    </div>

                    <div className={`flex items-baseline justify-between gap-2 text-[11px] font-normal tabular-nums ${t.inkMuted}`}>
                      <span>
                        {s.answered}/{s.total} respondidas
                      </span>
                      <span>
                        {s.pctTime}% · {formatClock(s.avgSecPerQuestion)}/q
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <p className={`text-[11px] font-normal ${t.inkMuted}`}>
              Toque em uma matéria para ir à próxima questão em branco. O tempo pausa automaticamente ao sair da aba.
            </p>
          </div>
        </div>
      )}

      {/* Cartão-resposta */}
      {showGrid && (
        <div
          className={`fixed inset-0 z-[95] ${t.drawerOverlay} flex justify-end`}
          onClick={() => setShowGrid(false)}
        >
          <div
            className={`w-full max-w-xs h-[100dvh] border-l-0 sm:border-l flex flex-col p-4 sm:p-5 pt-[calc(1rem+env(safe-area-inset-top))] sm:pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 gap-4 ${t.drawer}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-start justify-between border-b ${t.ruleStrong} pb-2.5 gap-2`}>
              <div>
                <h3 className={`text-sm font-normal ${t.ink}`}>Cartão-resposta</h3>
                <p className={`text-xs font-normal tabular-nums mt-0.5 ${t.inkMuted}`}>
                  {answeredCount} resp. · {blankCount} em branco
                  {flaggedCount > 0 ? ` · ${flaggedCount} dúvida` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGrid(false)}
                aria-label="Fechar cartão-resposta"
                className={`min-w-[36px] min-h-[36px] -mr-1.5 -mt-1 inline-flex items-center justify-center cursor-pointer ${t.linkMuted}`}
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-5 gap-1.5 content-start pr-0.5 sm:pr-1">
              {questions.map((q, idx) => {
                const qid = String(q.id);
                const chosen = answers[qid];
                const isQFlag = Boolean(flagged[qid]);
                const isCurrent = idx === currentIndex;
                let cls: string = t.gridBlank;
                if (isQFlag) cls = t.gridFlag;
                else if (chosen) cls = t.gridAnswered;
                return (
                  <button
                    key={qid}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setShowGrid(false);
                    }}
                    className={`h-11 sm:h-9 border text-xs font-normal tabular-nums flex flex-col items-center justify-center leading-none gap-0.5 cursor-pointer ${cls} ${
                      isCurrent ? `outline-2 outline-offset-1 ${t.activeOutline}` : ""
                    }`}
                  >
                    <span>{String(idx + 1).padStart(2, "0")}</span>
                    {chosen && (
                      <span className="text-[9px] opacity-85">{formatAnswerBadge(chosen)}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowGrid(false);
                setShowConfirmFinish(true);
              }}
              className={`h-11 sm:h-9 w-full text-xs font-normal cursor-pointer ${t.btnPrimary}`}
            >
              Finalizar simulado
            </button>
          </div>
        </div>
      )}

      {/* Confirmação de Finalizar */}
      {showConfirmFinish && (
        <div
          className={`fixed inset-0 z-[100] ${t.overlay} flex items-center justify-center p-4`}
          onClick={() => setShowConfirmFinish(false)}
        >
          <div
            className={`w-full max-w-sm border p-5 sm:p-6 space-y-5 ${t.modal}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className={`text-sm font-normal border-b ${t.ruleSoft} pb-2 ${t.ink}`}>
                Finalizar simulado?
              </h3>
              <p className={`text-xs font-normal leading-relaxed tabular-nums pt-1 ${t.inkMuted}`}>
                {answeredCount} {answeredCount === 1 ? "respondida" : "respondidas"} ·{" "}
                {blankCount} em branco
                {flaggedCount > 0 ? ` · ${flaggedCount} dúvida` : ""} ·{" "}
                {formatClock(totalElapsedSec)}. Ao finalizar, o desempenho por matéria e o
                gabarito serão exibidos.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmFinish(false)}
                className={`h-10 sm:h-8 px-3.5 sm:px-3 border text-xs font-normal cursor-pointer ${t.btn}`}
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={() => void handleFinalize()}
                className={`h-10 sm:h-8 px-4 sm:px-3.5 text-xs font-normal cursor-pointer ${t.btnPrimary}`}
              >
                Finalizar e corrigir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmação de Sair */}
      {showConfirmExit && (
        <div
          className={`fixed inset-0 z-[100] ${t.overlay} flex items-center justify-center p-4`}
          onClick={() => setShowConfirmExit(false)}
        >
          <div
            className={`w-full max-w-sm border p-5 sm:p-6 space-y-5 ${t.modal}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className={`text-sm font-normal border-b ${t.ruleSoft} pb-2 ${t.ink}`}>
                Sair sem finalizar?
              </h3>
              <p className={`text-xs font-normal leading-relaxed pt-1 ${t.inkMuted}`}>
                Você marcou {answeredCount} {answeredCount === 1 ? "questão" : "questões"} (
                {formatClock(totalElapsedSec)}). Saindo agora, esta tentativa não será corrigida.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmExit(false)}
                className={`h-10 sm:h-8 px-3.5 sm:px-3 border text-xs font-normal cursor-pointer ${t.btn}`}
              >
                Continuar
              </button>
              <button
                type="button"
                onClick={onExit}
                className={`h-10 sm:h-8 px-4 sm:px-3.5 text-xs font-normal cursor-pointer ${t.btnPrimary}`}
              >
                Sair
              </button>
            </div>
          </div>
        </div>
      )}

      {configDrawer}
    </div>
  );
}
