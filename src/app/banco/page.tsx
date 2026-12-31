"use client";

import { Fragment, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  GraduationCap,
  Layers,
  Loader2,
  RefreshCw,
  Lock,
  User,
  Sparkles,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Flame,
  Printer,
  ClipboardList,
  BookMarked,
  CheckCheck,
  LampDesk,
  RotateCw,
  SlidersHorizontal,
  FolderTree,
  Menu,
  X,
  LogOut,
  KeyRound,
  Check,
  CalendarClock,
  ShieldCheck,
  Blocks,
} from "lucide-react";
import {
  isMissingSupabaseColumnError,
  isSupabaseConfigured,
  isSupabaseFetchError,
  supabase,
  supabasePublic,
} from "../../lib/supabase";
import { AuthModal, type AuthStep } from "../../components/AuthModal";
import type { BancoQuestion } from "../../components/banco/QuestionsTable";
import SimuladosTab from "../../components/banco/SimuladosTab";
import HomeDashboardTab from "../../components/banco/HomeDashboardTab";
import { formatLocalDateKey, type RawAnswerHistoryRow } from "../../lib/homeDashboardData";
import {
  computeLiveTimerMetrics,
  computeLiveTopicSeconds,
  DEFAULT_STUDY_CYCLE_CONFIG,
  distributeSecondsAcrossTopics,
  formatTopicsPackageTitle,
  normalizeTopicNames,
  type ActiveTimerState,
  type CompletedPendingSession,
  type PomodoroPhase,
  type StudyActivityRecord,
  type StudyActivityTopicAllocation,
  type StudyCycleConfig,
  type StudyDiscipline,
  type StudyPlan,
  type StudyPlanEntry,
  type StudyPlanStatus,
  type StudyQuestionLogItem,
  type StudyQuestionSessionDisciplineSummary,
  type StudyQuestionSessionRecord,
  type StudyTimeSession,
} from "../../types/studyPlanner";
import {
  apiAdvanceCycleIndex,
  apiChangeStudyStatus,
  apiClearActiveQuestionLogs,
  apiCreateStudyEntry,
  apiDeleteQuestionLogAttempt,
  apiDeleteQuestionSession,
  apiDeleteStudyEntry,
  apiFetchTimerState,
  apiLogQuestionAttempt,
  apiLogStudySession,
  apiSaveQuestionSession,
  apiSaveStudyCycleConfig,
  apiSaveTimerState,
  apiUpdateActivityRecord,
  apiUpdateStudyEntry,
  fetchStudyPlannerBundle,
  readActivePlanIdCache,
  readActiveTimerState,
  readActivitiesCache,
  readDisciplinesCache,
  readPendingCompletedSession,
  readPlansCache,
  readQuestionLogsCache,
  readQuestionSessionsCache,
  readStudyCycleCache,
  readStudyPlannerCache,
  readTimerUpdatedAtCache,
  saveActivitiesCache,
  saveActiveTimerState,
  savePendingCompletedSession,
  saveQuestionLogsCache,
  saveQuestionSessionsCache,
  saveStudyCycleCache,
  saveTimerUpdatedAtCache,
  type CreateStudyEntryInput,
} from "../../services/studyPlannerClient";
import FloatingQuestionCounter, {
  type CounterViewMode,
  type SaveCounterSessionInput,
} from "../../components/banco/FloatingQuestionCounter";
import { type StartIntelligentTimerOptions } from "../../components/banco/StudyIntelligentTimer";
import {
  DEFAULT_SIMULADOS_CONFIG,
  SIMULADOS_CONFIG_STORAGE_KEY,
  normalizeSimuladosConfig,
  type SimuladosConfig,
} from "../../lib/simuladosConfig";
import { fetchAllSupabaseRows, normalizarQuestao, sortQuestoesByOrdem, isQuestaoAnulada } from "../../lib/questionService";
import { safeUpdateQuestoesByIds } from "../../lib/questoesMutation";
import { PWAInstallButton } from "../../components/PWAInstallButton";
import { getClientAuthHeaders } from "../../lib/clientAuth";
import { openLgpdPrivacyPortal } from "../../components/LgpdPrivacyCenter";

const QuestionResolver = dynamic(() => import("../../components/banco/QuestionResolver"), { ssr: false });
const StudyPlannerTab = dynamic(() => import("../../components/banco/StudyPlannerTab"), { ssr: false });
const FixationDashboardView = dynamic(() => import("../../components/fixacao/FixationDashboardView"), { ssr: false });
const PrintSimuladoModal = dynamic(
  () => import("../../components/banco/PrintSimuladoModal").then((m) => m.PrintSimuladoModal),
  { ssr: false }
);
const NotionQuestionTab = dynamic(() => import("../../components/banco/NotionQuestionTab"), { ssr: false });
const CadernosTab = dynamic(() => import("../../components/banco/CadernosTab"), { ssr: false });
const ModalEditarQuestao = dynamic(
  () => import("../../components/banco/ModalEditarQuestao").then((m) => m.ModalEditarQuestao),
  { ssr: false }
);
const VerificadorIDsTab = dynamic(() => import("../../components/banco/VerificadorIDsTab"), { ssr: false });
const FlashcardsView = dynamic(() => import("../../components/flashcards/FlashcardsView"), { ssr: false });
const BlocosEditorTab = dynamic(() => import("../../components/blocos-editor/BlocosEditorTab"), { ssr: false });
const AdminManagerTab = dynamic(() => import("../../components/banco/AdminManagerTab"), { ssr: false });
const SimuladoFocusView = dynamic(() => import("../../components/banco/SimuladoFocusView"), { ssr: false });

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────

export interface QuestionAttemptRecord {
  id?: string | number | null;
  answer: string;
  outcome: "acerto" | "erro" | "nao_sei";
  data: string;
  horario: string;
  classificacao?: string | null;
}

/** O que sabemos sobre as respostas de um usuário para uma questão */
export interface QuestionStats {
  lastAnswer: string;          // última resposta escolhida (A-E ou Não sei resolver)
  isCorrect: boolean;          // se a última foi correta
  outcome?: "acerto" | "erro" | "nao_sei";
  totalAttempts: number;       // total de tentativas
  errorCount: number;          // quantas vezes errou
  correctCount: number;        // quantas vezes acertou
  dontKnowCount?: number;      // quantas vezes marcou Não sei resolver
  timestamp: number;           // epoch da última resposta
  lastClassification?: string | null;
  attempts?: QuestionAttemptRecord[];
}

/** Mapa questao_id → stats (derivado do histórico completo) */
type UserAnswers = Record<string, QuestionStats>;

type ActiveTab = "inicio" | "planejamento" | "resolver" | "simulados" | "fixacao" | "notion" | "blocos" | "flashcards" | "cadernos" | "verificador" | "admin";

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

function resolveAttemptOutcome(row: {
  correto?: string | null;
  status?: string | null;
  resposta_usuario?: string | null;
}): "acerto" | "erro" | "nao_sei" {
  const corr = String(row.correto ?? "").trim().toLowerCase();
  const status = String(row.status ?? "").trim().toLowerCase();
  const resp = String(row.resposta_usuario ?? "").trim().toLowerCase();
  if (
    corr === "não sei" ||
    corr === "nao sei" ||
    status.includes("não sei") ||
    status.includes("nao sei") ||
    resp.includes("não sei") ||
    resp.includes("nao sei")
  ) {
    return "nao_sei";
  }
  if (corr === "sim" || status === "acertei") {
    return "acerto";
  }
  return "erro";
}

function getRowTimestampMs(row: { data?: string | null; horario?: string | null; created_at?: string | null }): number {
  const dateStr = row.data && row.horario ? `${row.data}T${row.horario}` : row.data || row.created_at || "";
  if (dateStr) {
    const t = new Date(dateStr).getTime();
    if (Number.isFinite(t) && t > 0) return t;
  }
  if (row.created_at) {
    const t = new Date(row.created_at).getTime();
    if (Number.isFinite(t) && t > 0) return t;
  }
  return 0;
}

/** Agrupa as linhas brutas do historico_respostas em stats por questão */
function buildStatsMap(rows: RawAnswerHistoryRow[]): UserAnswers {
  const map: Record<string, RawAnswerHistoryRow[]> = {};

  for (const row of rows) {
    const key = String(row.questao_id);
    if (!map[key]) map[key] = [];
    map[key].push(row);
  }

  const result: UserAnswers = {};
  for (const [qid, qrows] of Object.entries(map)) {
    const sorted = [...qrows].sort((a, b) => getRowTimestampMs(a) - getRowTimestampMs(b));
    const last = sorted[sorted.length - 1];
    const parsedTime = getRowTimestampMs(last) || Date.now();

    let errorCount = 0;
    let correctCount = 0;
    let dontKnowCount = 0;
    const attempts: QuestionAttemptRecord[] = [];

    for (let i = sorted.length - 1; i >= 0; i--) {
      const r = sorted[i];
      const oc = resolveAttemptOutcome(r);
      if (oc === "acerto") correctCount++;
      else if (oc === "erro") errorCount++;
      else dontKnowCount++;

      attempts.push({
        id: r.id ?? null,
        answer: String(r.resposta_usuario ?? ""),
        outcome: oc,
        data: String(r.data ?? ""),
        horario: String(r.horario ?? ""),
        classificacao: r.classificacao ?? null,
      });
    }

    const lastOutcome = resolveAttemptOutcome(last);

    result[qid] = {
      lastAnswer: String(last.resposta_usuario ?? ""),
      isCorrect: lastOutcome === "acerto",
      outcome: lastOutcome,
      totalAttempts: qrows.length,
      errorCount,
      correctCount,
      dontKnowCount,
      timestamp: parsedTime,
      lastClassification: last.classificacao ?? null,
      attempts,
    };
  }
  return result;
}

const OWNER_ADMIN_EMAILS = new Set(["jonathhaslima@gmail.com", "jonilds18@gmail.com"]);

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { message?: unknown; code?: unknown };
  const msg = String(record.message ?? "").toLowerCase();
  const code = String(record.code ?? "").toUpperCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table")
  );
}

function isOwnerAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return OWNER_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

// ──────────────────────────────────────────────
// Page
// ──────────────────────────────────────────────
export default function BancoPage() {
  const router = useRouter();

  // Auth
  const [user, setUser]             = useState<any>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialStep, setAuthInitialStep] = useState<AuthStep>("signin");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [editingProfileName, setEditingProfileName] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [savingProfileName, setSavingProfileName] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [showGlobalPrintModal, setShowGlobalPrintModal] = useState(false);

  // Data
  const [questions, setQuestions]   = useState<BancoQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [userAnswers, setUserAnswers] = useState<UserAnswers>({});
  const [rawAnswerRows, setRawAnswerRows] = useState<RawAnswerHistoryRow[]>([]);
  const [duvidas, setDuvidas] = useState<Set<string>>(new Set());
  const [userDifficulties, setUserDifficulties] = useState<Map<string, string>>(new Map());

  // UI
  const [activeTab, setActiveTab]   = useState<ActiveTab>("planejamento");
  const [selectedQuestion, setSelectedQuestion] = useState<BancoQuestion | null>(null);
  const [resolverQueue, setResolverQueue] = useState<BancoQuestion[]>([]);
  const [resolverIndex, setResolverIndex] = useState(0);
  const [isSaving, setIsSaving]     = useState(false);
  const [selectedSimulado, setSelectedSimulado] = useState<string | null>(null);
  const [simuladoFocus, setSimuladoFocus] = useState<{
    questions: BancoQuestion[];
    initialIndex: number;
  } | null>(null);
  const [isAdmin, setIsAdmin]       = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<BancoQuestion | null>(null);
  const [orgNodes, setOrgNodes]     = useState<any[]>([]);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const sidebarOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sidebarCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [plannerSubTab, setPlannerSubTab] = useState<
    "bench" | "trail" | "execute" | "timer"
  >("bench");
  const [studyEntries, setStudyEntries] = useState<StudyPlanEntry[]>([]);
  const [cycleConfig, setCycleConfig] = useState<StudyCycleConfig>(DEFAULT_STUDY_CYCLE_CONFIG);
  const [loadingStudyEntries, setLoadingStudyEntries] = useState(false);
  const [plannerLoadError, setPlannerLoadError] = useState<string | null>(null);
  const [timerSyncError, setTimerSyncError] = useState<string | null>(null);
  const [plannerDisciplines, setPlannerDisciplines] = useState<StudyDiscipline[]>([]);
  const [plannerPlans, setPlannerPlans] = useState<StudyPlan[]>([]);
  const [plannerActivePlanId, setPlannerActivePlanId] = useState<string | null>(null);
  const [plannerActivities, setPlannerActivities] = useState<StudyActivityRecord[]>([]);
  const [questionLogs, setQuestionLogs] = useState<StudyQuestionLogItem[]>([]);
  const [questionSessions, setQuestionSessions] = useState<StudyQuestionSessionRecord[]>([]);
  const [counterViewMode, setCounterViewMode] = useState<CounterViewMode>("collapsed");
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState | null>(null);
  const [pendingCompletion, setPendingCompletion] = useState<CompletedPendingSession | null>(null);
  const countdownChimePlayedRef = useRef<string | null>(null);
  const plannerActivitiesRef = useRef<StudyActivityRecord[]>(plannerActivities);
  const questionLogsRef = useRef<StudyQuestionLogItem[]>(questionLogs);
  const activeTimerRef = useRef<ActiveTimerState | null>(activeTimer);
  const pendingCompletionRef = useRef<CompletedPendingSession | null>(pendingCompletion);
  const timerUpdatedAtRef = useRef<string | null>(null);
  const timerSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const inFlightTimerSavesRef = useRef<number>(0);
  const lastTimerPollRef = useRef<number>(0);
  const recordLiveTimerQuestionAnswerRef = useRef<
    ((input: { isCorrect: boolean; disciplineHint?: string; topicHint?: string }) => Promise<void>) | null
  >(null);
  useEffect(() => {
    plannerActivitiesRef.current = plannerActivities;
  }, [plannerActivities]);
  useEffect(() => {
    questionLogsRef.current = questionLogs;
  }, [questionLogs]);
  useEffect(() => {
    activeTimerRef.current = activeTimer;
  }, [activeTimer]);
  useEffect(() => {
    pendingCompletionRef.current = pendingCompletion;
  }, [pendingCompletion]);
  const [simuladosConfig, setSimuladosConfig] = useState<SimuladosConfig>(DEFAULT_SIMULADOS_CONFIG);
  const [answerNotice, setAnswerNotice] = useState<{ text: string; tone: "success" | "warning" | "error" } | null>(null);
  const answerNoticeTimerRef = useRef<number | null>(null);

  const showAnswerNotice = useCallback((text: string, tone: "success" | "warning" | "error" = "success") => {
    setAnswerNotice({ text, tone });
    if (answerNoticeTimerRef.current) {
      window.clearTimeout(answerNoticeTimerRef.current);
    }
    answerNoticeTimerRef.current = window.setTimeout(() => {
      setAnswerNotice(null);
    }, 4500);
  }, []);

  useEffect(() => {
    let cancelled = false;
    try {
      const raw = window.localStorage.getItem(SIMULADOS_CONFIG_STORAGE_KEY);
      if (raw) {
        const localCfg = normalizeSimuladosConfig(JSON.parse(raw));
        window.setTimeout(() => {
          if (!cancelled) setSimuladosConfig(localCfg);
        }, 0);
      }
    } catch {
      // ignore storage errors
    }

    fetch("/api/simulados-config")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const normalized = normalizeSimuladosConfig(data);
        setSimuladosConfig(normalized);
        try {
          window.localStorage.setItem(SIMULADOS_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore
        }
      })
      .catch(() => {
        // fallback to local/default
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveSimuladosConfig = useCallback(async (next: SimuladosConfig) => {
    const normalized = normalizeSimuladosConfig(next);
    setSimuladosConfig(normalized);
    try {
      window.localStorage.setItem(SIMULADOS_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore
    }
    try {
      const headers = await getClientAuthHeaders({ "Content-Type": "application/json" });
      await fetch("/api/simulados-config", {
        method: "PUT",
        headers,
        body: JSON.stringify(normalized),
      });
    } catch (err) {
      console.error("Erro ao salvar configurações de simulados:", err);
    }
  }, []);

  const fetchOrgNodes = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const { data, error } = await fetchAllSupabaseRows((from, to) =>
        supabase
          .from("organizacao_nos")
          .select("*")
          .order("ordem", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (!error && data.length > 0) {
        setOrgNodes(data);
      } else if (!error) {
        setOrgNodes([]);
      }
    } catch (err) {
      if (!isSupabaseFetchError(err)) {
        console.error("Erro ao carregar nós de organização:", err);
      }
    }
  }, []);

  useEffect(() => {
    fetchOrgNodes();
  }, [fetchOrgNodes]);

  useEffect(() => {
    if (!user?.email) { setIsAdmin(false); return; }
    (async () => {
      try {
        const { data, error } = await supabase.from("notion_blocks_admins")
          .select("email")
          .ilike("email", user.email)
          .maybeSingle();
        if (error) {
          setIsAdmin(isOwnerAdminEmail(user.email));
          return;
        }
        setIsAdmin(!!data || isOwnerAdminEmail(user.email));
      } catch {
        setIsAdmin(isOwnerAdminEmail(user.email));
      }
    })();
  }, [user?.email]);

  const plannerUserKey = user?.id || "guest";

  const playSoftTimerChime = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [587.33, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.16);
        gain.gain.setValueAtTime(0.001, now + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.16 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.36);
      });
      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 1000);
    } catch {
      // ignore blocked Web Audio errors
    }
  }, []);

  const queueTimerSyncToAccount = useCallback(
    (payload: {
      activeTimer?: ActiveTimerState | null;
      pendingCompletion?: CompletedPendingSession | null;
      updatedAt?: string;
    }) => {
      const targetUser = plannerUserKey;
      inFlightTimerSavesRef.current += 1;
      const run = async () => {
        try {
          const synced = await apiSaveTimerState(targetUser, payload);
          setTimerSyncError(null);
          const remoteMs = synced.activeTimerUpdatedAt
            ? Date.parse(synced.activeTimerUpdatedAt)
            : NaN;
          const localMs = timerUpdatedAtRef.current
            ? Date.parse(timerUpdatedAtRef.current)
            : NaN;
          if (
            inFlightTimerSavesRef.current <= 1 &&
            synced.activeTimerUpdatedAt &&
            !Number.isNaN(remoteMs) &&
            (Number.isNaN(localMs) || remoteMs > localMs)
          ) {
            timerUpdatedAtRef.current = synced.activeTimerUpdatedAt;
            activeTimerRef.current = synced.activeTimer;
            setActiveTimer(synced.activeTimer);
            pendingCompletionRef.current = synced.pendingCompletion;
            setPendingCompletion(synced.pendingCompletion);
          } else if (
            synced.activeTimerUpdatedAt &&
            !timerUpdatedAtRef.current
          ) {
            timerUpdatedAtRef.current = synced.activeTimerUpdatedAt;
          }
        } catch (err) {
          setTimerSyncError(
            err instanceof Error
              ? err.message
              : "Não foi possível sincronizar o cronômetro na sua conta."
          );
        } finally {
          inFlightTimerSavesRef.current = Math.max(0, inFlightTimerSavesRef.current - 1);
        }
      };
      const nextChain = timerSaveQueueRef.current.then(run, run);
      timerSaveQueueRef.current = nextChain;
    },
    [plannerUserKey]
  );

  const persistActiveTimer = useCallback(
    (nextTimer: ActiveTimerState | null) => {
      const nowIso = new Date().toISOString();
      const stamped = nextTimer ? { ...nextTimer, updatedAt: nowIso } : null;
      activeTimerRef.current = stamped;
      timerUpdatedAtRef.current = nowIso;
      setActiveTimer(stamped);
      saveActiveTimerState(plannerUserKey, stamped);
      saveTimerUpdatedAtCache(plannerUserKey, nowIso);
      queueTimerSyncToAccount({ activeTimer: stamped, updatedAt: nowIso });
    },
    [plannerUserKey, queueTimerSyncToAccount]
  );

  const persistPendingCompletion = useCallback(
    (nextPending: CompletedPendingSession | null) => {
      pendingCompletionRef.current = nextPending;
      setPendingCompletion(nextPending);
      savePendingCompletedSession(plannerUserKey, nextPending);
      queueTimerSyncToAccount({ pendingCompletion: nextPending });
    },
    [plannerUserKey, queueTimerSyncToAccount]
  );

  const persistTimerCompletion = useCallback(
    (nextPending: CompletedPendingSession) => {
      const nowIso = new Date().toISOString();
      activeTimerRef.current = null;
      timerUpdatedAtRef.current = nowIso;
      pendingCompletionRef.current = nextPending;
      setActiveTimer(null);
      saveActiveTimerState(plannerUserKey, null);
      saveTimerUpdatedAtCache(plannerUserKey, nowIso);
      setPendingCompletion(nextPending);
      savePendingCompletedSession(plannerUserKey, nextPending);
      queueTimerSyncToAccount({
        activeTimer: null,
        pendingCompletion: nextPending,
        updatedAt: nowIso,
      });
    },
    [plannerUserKey, queueTimerSyncToAccount]
  );

  useEffect(() => {
    let cancelled = false;
    fetchStudyPlannerBundle(plannerUserKey).then((bundle) => {
      if (cancelled) return;
      setStudyEntries(bundle.entries);
      setCycleConfig(bundle.cycleConfig);
      setPlannerLoadError(bundle.loadError ?? null);
      setTimerSyncError(bundle.timerSyncError ?? null);
      setPlannerDisciplines(
        Array.isArray(bundle.disciplines)
          ? bundle.disciplines
          : readDisciplinesCache(plannerUserKey)
      );
      setPlannerPlans(
        Array.isArray(bundle.plans) ? bundle.plans : readPlansCache(plannerUserKey)
      );
      setPlannerActivePlanId(
        bundle.activePlanId !== undefined
          ? bundle.activePlanId ?? null
          : readActivePlanIdCache(plannerUserKey)
      );
      setPlannerActivities(
        Array.isArray(bundle.activities)
          ? bundle.activities
          : readActivitiesCache(plannerUserKey)
      );
      setQuestionLogs(
        Array.isArray(bundle.questionLogs)
          ? bundle.questionLogs
          : readQuestionLogsCache(plannerUserKey)
      );
      setQuestionSessions(
        Array.isArray(bundle.questionSessions)
          ? bundle.questionSessions
          : readQuestionSessionsCache(plannerUserKey)
      );

      const hasServerTimer =
        !bundle.loadError &&
        !bundle.timerSyncError &&
        (bundle.activeTimer !== undefined ||
          bundle.activeTimerUpdatedAt !== undefined ||
          bundle.pendingCompletion !== undefined);

      const restoredTimer = hasServerTimer
        ? bundle.activeTimer ?? null
        : readActiveTimerState(plannerUserKey);
      const restoredUpdatedAt = hasServerTimer
        ? bundle.activeTimerUpdatedAt ?? null
        : readTimerUpdatedAtCache(plannerUserKey);
      const restoredPending = hasServerTimer
        ? bundle.pendingCompletion ?? null
        : readPendingCompletedSession(plannerUserKey);

      activeTimerRef.current = restoredTimer;
      timerUpdatedAtRef.current = restoredUpdatedAt;
      pendingCompletionRef.current = restoredPending;
      setActiveTimer(restoredTimer);
      if (restoredTimer && !restoredTimer.isPaused) {
        setCounterViewMode((prev) => (prev === "collapsed" ? "compact" : prev));
      }
      setPendingCompletion(restoredPending);
      setLoadingStudyEntries(false);
    });
    return () => {
      cancelled = true;
    };
  }, [plannerUserKey]);

  // Sincronização automática do cronômetro entre PC e celular ao voltar para a aba / foco
  useEffect(() => {
    if (plannerUserKey === "guest") return;
    let cancelled = false;
    const pollRemoteTimer = () => {
      if (cancelled) return;
      if (document.visibilityState !== "visible") return;
      if (inFlightTimerSavesRef.current > 0) return;
      const now = Date.now();
      if (now - lastTimerPollRef.current < 2500) return;
      lastTimerPollRef.current = now;

      void apiFetchTimerState(plannerUserKey)
        .then((remote) => {
          if (cancelled || inFlightTimerSavesRef.current > 0) return;
          setTimerSyncError(null);
          const remoteMs = remote.activeTimerUpdatedAt
            ? Date.parse(remote.activeTimerUpdatedAt)
            : NaN;
          const localMs = timerUpdatedAtRef.current
            ? Date.parse(timerUpdatedAtRef.current)
            : NaN;
          const remoteIsNewer =
            !Number.isNaN(remoteMs) && (Number.isNaN(localMs) || remoteMs > localMs);
          const localTimerId = activeTimerRef.current?.sessionId ?? null;
          const remoteTimerId = remote.activeTimer?.sessionId ?? null;
          const shouldApplyTimer =
            remoteIsNewer ||
            (Number.isNaN(localMs) && localTimerId !== remoteTimerId) ||
            (localTimerId !== null && remoteTimerId === null && remote.activeTimerUpdatedAt !== null);

          if (shouldApplyTimer) {
            activeTimerRef.current = remote.activeTimer;
            timerUpdatedAtRef.current = remote.activeTimerUpdatedAt;
            setActiveTimer(remote.activeTimer);
            if (remote.activeTimer && !remote.activeTimer.isPaused) {
              setCounterViewMode((prev) => (prev === "collapsed" ? "compact" : prev));
            }
          }

          const localPendingId = pendingCompletionRef.current?.session.id ?? null;
          const remotePendingId = remote.pendingCompletion?.session.id ?? null;
          if (localPendingId !== remotePendingId) {
            pendingCompletionRef.current = remote.pendingCompletion;
            setPendingCompletion(remote.pendingCompletion);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setTimerSyncError(
            err instanceof Error
              ? err.message
              : "Não foi possível atualizar o cronômetro da sua conta."
          );
        });
    };

    window.addEventListener("focus", pollRemoteTimer);
    window.addEventListener("online", pollRemoteTimer);
    document.addEventListener("visibilitychange", pollRemoteTimer);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", pollRemoteTimer);
      window.removeEventListener("online", pollRemoteTimer);
      document.removeEventListener("visibilitychange", pollRemoteTimer);
    };
  }, [plannerUserKey]);

  useEffect(() => {
    if (!activeTimer || activeTimer.isPaused) return;
    if (activeTimer.mode === "stopwatch") return;
    const intervalId = window.setInterval(() => {
      const metrics = computeLiveTimerMetrics(activeTimer, Date.now());
      if (activeTimer.mode === "pomodoro" && metrics.isPhaseFinished) {
        if (activeTimer.soundEnabled) playSoftTimerChime();
        const nowIso = new Date().toISOString();
        const wasFocus = activeTimer.pomodoroPhase === "focus";
        const nextCycles = wasFocus
          ? (activeTimer.pomodoroCyclesCompleted || 0) + 1
          : activeTimer.pomodoroCyclesCompleted || 0;
        let nextPhase: PomodoroPhase = "focus";
        if (wasFocus) {
          const everyN = Math.max(1, activeTimer.pomodoroCyclesBeforeLongBreak || 4);
          nextPhase = nextCycles % everyN === 0 ? "long_break" : "short_break";
        }
        const shouldAutoStart = activeTimer.autoStartBreaks;
        const flushedTopics = computeLiveTopicSeconds(activeTimer, Date.now());
        const nextTimer: ActiveTimerState = {
          ...activeTimer,
          topicTrackedSeconds: flushedTopics,
          activeTopicStartedAt:
            shouldAutoStart && activeTimer.activeTopic ? nowIso : null,
          pomodoroPhase: nextPhase,
          pomodoroPhaseStartedAt: nowIso,
          pomodoroPhaseAccumulatedPauseSeconds: 0,
          pomodoroCyclesCompleted: nextCycles,
          isPaused: !shouldAutoStart,
          currentPauseStartedAt: shouldAutoStart ? null : nowIso,
          currentPauseReason: shouldAutoStart
            ? undefined
            : wasFocus
            ? "Descanso Pomodoro pronto"
            : "Novo bloco de foco pronto",
          currentPauseKind: shouldAutoStart ? undefined : "pomodoro_break",
          pauses: shouldAutoStart
            ? activeTimer.pauses
            : [
                ...activeTimer.pauses,
                {
                  pausedAt: nowIso,
                  resumedAt: null,
                  reason: wasFocus ? "Pausa Pomodoro automática" : "Bloco de foco pronto",
                  kind: "pomodoro_break",
                },
              ],
        };
        persistActiveTimer(nextTimer);
      } else if (
        activeTimer.mode === "countdown" &&
        metrics.isPhaseFinished &&
        countdownChimePlayedRef.current !== activeTimer.sessionId
      ) {
        countdownChimePlayedRef.current = activeTimer.sessionId;
        if (activeTimer.soundEnabled) playSoftTimerChime();
      }
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [activeTimer, persistActiveTimer, playSoftTimerChime]);

  const handleStartIntelligentTimer = useCallback(
    (opts: StartIntelligentTimerOptions) => {
      const nowIso = new Date().toISOString();
      countdownChimePlayedRef.current = null;
      const normalizedTopics = normalizeTopicNames(
        opts.topicItems && opts.topicItems.length > 0
          ? opts.topicItems
          : opts.subjectTitle
          ? [opts.subjectTitle]
          : []
      );
      const topicTrackedSeconds: Record<string, number> = {};
      for (const topicName of normalizedTopics) {
        topicTrackedSeconds[topicName] = 0;
      }
      const timer: ActiveTimerState = {
        entryId: opts.entryId ?? null,
        activityId: opts.activityId ?? null,
        disciplineId: opts.disciplineId ?? null,
        planId: opts.planId ?? null,
        blockType: opts.blockType,
        cycleItemId: opts.cycleItemId ?? null,
        discipline: opts.discipline,
        subjectTitle:
          normalizedTopics.length > 0
            ? formatTopicsPackageTitle(normalizedTopics)
            : opts.subjectTitle,
        topicItems: normalizedTopics.length > 0 ? normalizedTopics : undefined,
        activeTopic: normalizedTopics[0] ?? null,
        topicTrackedSeconds:
          normalizedTopics.length > 0 ? topicTrackedSeconds : undefined,
        activeTopicStartedAt: normalizedTopics.length > 0 ? nowIso : null,
        sessionId: `sess_${Date.now().toString(36)}`,
        actionType: opts.actionType,
        mode: opts.mode,
        startedAt: nowIso,
        isPaused: false,
        currentPauseStartedAt: null,
        pauses: [],
        accumulatedPauseSeconds: 0,
        targetSeconds: Math.max(60, Math.round((opts.targetMinutes || 50) * 60)),
        pomodoroFocusMinutes: Math.max(1, Math.min(180, Math.round(opts.pomodoroFocusMinutes || 25))),
        pomodoroShortBreakMinutes: Math.max(
          1,
          Math.min(60, Math.round(opts.pomodoroShortBreakMinutes || 5))
        ),
        pomodoroLongBreakMinutes: Math.max(
          1,
          Math.min(120, Math.round(opts.pomodoroLongBreakMinutes || 15))
        ),
        pomodoroCyclesBeforeLongBreak: Math.max(
          1,
          Math.min(12, Math.round(opts.pomodoroCyclesBeforeLongBreak || 4))
        ),
        pomodoroPhase: "focus",
        pomodoroPhaseStartedAt: nowIso,
        pomodoroPhaseAccumulatedPauseSeconds: 0,
        pomodoroCyclesCompleted: 0,
        soundEnabled: opts.soundEnabled,
        autoStartBreaks: opts.autoStartBreaks,
        updatedAt: nowIso,
      };
      persistActiveTimer(timer);
      // Ativa sutilmente o contador rápido de questões vinculado à disciplina/tópico do cronômetro
      setCounterViewMode((prev) => (prev === "expanded" ? "expanded" : "compact"));
    },
    [persistActiveTimer]
  );

  const handleLinkActiveTimerToActivity = useCallback(
    (link: {
      activityId: string | null;
      disciplineId?: string | null;
      planId?: string | null;
      blockType?: ActiveTimerState["blockType"];
      discipline?: string;
      subjectTitle?: string;
      topicItems?: string[];
      actionType?: ActiveTimerState["actionType"];
    }) => {
      const currentTimer = activeTimerRef.current;
      if (link.activityId && currentTimer) {
        const unsyncedLogs = questionLogsRef.current.filter(
          (q) => q.timerSessionId === currentTimer.sessionId && !q.activityId
        );
        if (unsyncedLogs.length > 0) {
          const unsyncedIds = new Set(unsyncedLogs.map((q) => q.id));
          const unsyncedCorrect = unsyncedLogs.filter((q) => q.isCorrect).length;
          const nextLogs = questionLogsRef.current.map((q) =>
            unsyncedIds.has(q.id) ? { ...q, activityId: link.activityId } : q
          );
          questionLogsRef.current = nextLogs;
          setQuestionLogs(nextLogs);
          saveQuestionLogsCache(plannerUserKey, nextLogs);

          const targetAct = plannerActivitiesRef.current.find(
            (a) => a.id === link.activityId
          );
          if (targetAct) {
            const nextDone = Math.max(
              0,
              (targetAct.questionsDone ?? 0) + unsyncedLogs.length
            );
            const nextCorrect = Math.min(
              nextDone,
              Math.max(0, (targetAct.questionsCorrect ?? 0) + unsyncedCorrect)
            );
            const nextActivities = plannerActivitiesRef.current.map((a) =>
              a.id === link.activityId
                ? { ...a, questionsDone: nextDone, questionsCorrect: nextCorrect }
                : a
            );
            plannerActivitiesRef.current = nextActivities;
            setPlannerActivities(nextActivities);
            saveActivitiesCache(plannerUserKey, nextActivities);
            void apiUpdateActivityRecord(plannerUserKey, link.activityId, {
              questionsDone: nextDone,
              questionsCorrect: nextCorrect,
            })
              .then((bundle) => {
                if (Array.isArray(bundle.activities)) {
                  plannerActivitiesRef.current = bundle.activities;
                  setPlannerActivities(bundle.activities);
                }
              })
              .catch(() => {});
          }
        }
      }

      const prev = activeTimerRef.current;
      if (!prev) return;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const flushedTopics = computeLiveTopicSeconds(prev, nowMs);

      let nextTopicItems = prev.topicItems;
      let nextTopicTracked = flushedTopics;
      let nextActiveTopic = prev.activeTopic ?? null;

      if (link.topicItems !== undefined) {
        const incoming = normalizeTopicNames(link.topicItems);
        nextTopicItems = incoming.length > 0 ? incoming : undefined;
        const mergedMap: Record<string, number> = {};
        for (const item of incoming) {
          const existingKey = Object.keys(flushedTopics).find(
            (k) => k.toLowerCase() === item.toLowerCase()
          );
          mergedMap[item] = existingKey ? flushedTopics[existingKey] : 0;
        }
        nextTopicTracked = mergedMap;
        if (incoming.length > 0) {
          const keepActive = incoming.find(
            (t) => nextActiveTopic && t.toLowerCase() === nextActiveTopic.toLowerCase()
          );
          nextActiveTopic = keepActive ?? incoming[0];
        } else {
          nextActiveTopic = null;
        }
      } else if (link.subjectTitle && (!prev.topicItems || prev.topicItems.length === 0)) {
        const single = link.subjectTitle.trim();
        if (single) {
          nextTopicItems = [single];
          nextTopicTracked = { [single]: 0 };
          nextActiveTopic = single;
        }
      }

      const next: ActiveTimerState = {
        ...prev,
        entryId: link.activityId ? null : prev.entryId,
        activityId: link.activityId,
        disciplineId: link.disciplineId !== undefined ? link.disciplineId : prev.disciplineId,
        planId: link.planId !== undefined ? link.planId : prev.planId,
        blockType: link.blockType !== undefined ? link.blockType : prev.blockType,
        discipline: link.discipline !== undefined ? link.discipline : prev.discipline,
        subjectTitle:
          nextTopicItems && nextTopicItems.length > 0
            ? formatTopicsPackageTitle(nextTopicItems)
            : link.subjectTitle !== undefined
            ? link.subjectTitle
            : prev.subjectTitle,
        topicItems: nextTopicItems,
        activeTopic: nextActiveTopic,
        topicTrackedSeconds:
          nextTopicItems && nextTopicItems.length > 0 ? nextTopicTracked : prev.topicTrackedSeconds,
        activeTopicStartedAt: !prev.isPaused && nextActiveTopic ? nowIso : null,
        actionType: link.actionType !== undefined ? link.actionType : prev.actionType,
      };
      persistActiveTimer(next);
    },
    [persistActiveTimer, plannerUserKey]
  );

  const handleSwitchTimerTopic = useCallback(
    (topicName: string) => {
      const clean = topicName.trim();
      const prev = activeTimerRef.current;
      if (!clean || !prev) return;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const flushed = computeLiveTopicSeconds(prev, nowMs);
      const existingTopics = normalizeTopicNames([
        ...(prev.topicItems ?? []),
        ...Object.keys(flushed),
      ]);
      const matched = existingTopics.find(
        (t) => t.toLowerCase() === clean.toLowerCase()
      );
      const canonical = matched ?? clean;
      const nextTopicItems = matched ? existingTopics : [...existingTopics, canonical];
      if (flushed[canonical] === undefined) {
        flushed[canonical] = 0;
      }
      const next: ActiveTimerState = {
        ...prev,
        topicItems: nextTopicItems,
        activeTopic: canonical,
        topicTrackedSeconds: flushed,
        activeTopicStartedAt: prev.isPaused ? null : nowIso,
        subjectTitle: formatTopicsPackageTitle(nextTopicItems),
      };
      persistActiveTimer(next);
    },
    [persistActiveTimer]
  );

  const handleAddTimerTopic = useCallback(
    (topicName: string, switchNow = false) => {
      const clean = topicName.trim();
      const prev = activeTimerRef.current;
      if (!clean || !prev) return;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const flushed = computeLiveTopicSeconds(prev, nowMs);
      const existingTopics = normalizeTopicNames([
        ...(prev.topicItems ?? (prev.subjectTitle ? [prev.subjectTitle] : [])),
        ...Object.keys(flushed),
      ]);
      const matched = existingTopics.find(
        (t) => t.toLowerCase() === clean.toLowerCase()
      );
      const canonical = matched ?? clean;
      const nextTopicItems = matched ? existingTopics : [...existingTopics, canonical];
      if (flushed[canonical] === undefined) {
        flushed[canonical] = 0;
      }
      const shouldSwitch = switchNow || !prev.activeTopic;
      const nextActive = shouldSwitch ? canonical : prev.activeTopic;
      const next: ActiveTimerState = {
        ...prev,
        topicItems: nextTopicItems,
        activeTopic: nextActive,
        topicTrackedSeconds: flushed,
        activeTopicStartedAt: prev.isPaused ? null : nowIso,
        subjectTitle: formatTopicsPackageTitle(nextTopicItems),
      };
      persistActiveTimer(next);
    },
    [persistActiveTimer]
  );

  const handleRemoveTimerTopic = useCallback(
    (topicName: string) => {
      const targetKey = topicName.trim().toLowerCase();
      const prev = activeTimerRef.current;
      if (!targetKey || !prev) return;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const flushed = computeLiveTopicSeconds(prev, nowMs);
      const remainingTopics = (prev.topicItems ?? []).filter(
        (t) => t.trim().toLowerCase() !== targetKey
      );
      const nextTracked: Record<string, number> = {};
      for (const t of remainingTopics) {
        nextTracked[t] = flushed[t] ?? 0;
      }
      const wasActive = prev.activeTopic?.trim().toLowerCase() === targetKey;
      const nextActive = wasActive
        ? remainingTopics[0] ?? null
        : prev.activeTopic ?? null;
      const next: ActiveTimerState = {
        ...prev,
        topicItems: remainingTopics.length > 0 ? remainingTopics : undefined,
        activeTopic: nextActive,
        topicTrackedSeconds: remainingTopics.length > 0 ? nextTracked : undefined,
        activeTopicStartedAt: !prev.isPaused && nextActive ? nowIso : null,
        subjectTitle:
          remainingTopics.length > 0
            ? formatTopicsPackageTitle(remainingTopics)
            : undefined,
      };
      persistActiveTimer(next);
    },
    [persistActiveTimer]
  );

  const handlePauseStudyTimer = useCallback(
    (reason?: string) => {
      const prev = activeTimerRef.current;
      if (!prev || prev.isPaused) return;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const finalReason = (reason ?? "").trim() || "Pausa manual";
      const flushed = computeLiveTopicSeconds(prev, nowMs);
      const next: ActiveTimerState = {
        ...prev,
        isPaused: true,
        currentPauseStartedAt: nowIso,
        currentPauseReason: finalReason,
        currentPauseKind: "manual",
        topicTrackedSeconds:
          Object.keys(flushed).length > 0 ? flushed : prev.topicTrackedSeconds,
        activeTopicStartedAt: null,
        pauses: [
          ...prev.pauses,
          {
            pausedAt: nowIso,
            resumedAt: null,
            reason: finalReason,
            kind: "manual",
          },
        ],
      };
      persistActiveTimer(next);
    },
    [persistActiveTimer]
  );

  const handleResumeStudyTimer = useCallback(() => {
    const prev = activeTimerRef.current;
    if (!prev || !prev.isPaused) return;
    const nowIso = new Date().toISOString();
    const pauseDeltaSec = prev.currentPauseStartedAt
      ? Math.max(0, Math.floor((Date.now() - Date.parse(prev.currentPauseStartedAt)) / 1000))
      : 0;
    const updatedPauses = prev.pauses.map((p, idx) =>
      idx === prev.pauses.length - 1 && !p.resumedAt ? { ...p, resumedAt: nowIso } : p
    );
    const activeTopicName = prev.activeTopic || prev.topicItems?.[0] || null;
    const next: ActiveTimerState = {
      ...prev,
      isPaused: false,
      currentPauseStartedAt: null,
      currentPauseReason: undefined,
      currentPauseKind: undefined,
      activeTopic: activeTopicName,
      activeTopicStartedAt: activeTopicName ? nowIso : null,
      accumulatedPauseSeconds: (prev.accumulatedPauseSeconds || 0) + pauseDeltaSec,
      pomodoroPhaseAccumulatedPauseSeconds:
        (prev.pomodoroPhaseAccumulatedPauseSeconds || 0) + pauseDeltaSec,
      pauses: updatedPauses,
    };
    persistActiveTimer(next);
  }, [persistActiveTimer]);

  const handleAdvancePomodoroPhase = useCallback(() => {
    const prev = activeTimerRef.current;
    if (!prev) return;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const flushed = computeLiveTopicSeconds(prev, nowMs);
    const pauseDeltaSec =
      prev.isPaused && prev.currentPauseStartedAt
        ? Math.max(0, Math.floor((nowMs - Date.parse(prev.currentPauseStartedAt)) / 1000))
        : 0;
    const updatedPauses = prev.isPaused
      ? prev.pauses.map((p, idx) =>
          idx === prev.pauses.length - 1 && !p.resumedAt ? { ...p, resumedAt: nowIso } : p
        )
      : prev.pauses;
    const wasFocus = prev.pomodoroPhase === "focus";
    const nextCycles = wasFocus
      ? (prev.pomodoroCyclesCompleted || 0) + 1
      : prev.pomodoroCyclesCompleted || 0;
    let nextPhase: PomodoroPhase = "focus";
    if (wasFocus) {
      const everyN = Math.max(1, prev.pomodoroCyclesBeforeLongBreak || 4);
      nextPhase = nextCycles % everyN === 0 ? "long_break" : "short_break";
    }
    const next: ActiveTimerState = {
      ...prev,
      isPaused: false,
      currentPauseStartedAt: null,
      currentPauseReason: undefined,
      currentPauseKind: undefined,
      topicTrackedSeconds:
        Object.keys(flushed).length > 0 ? flushed : prev.topicTrackedSeconds,
      activeTopicStartedAt: prev.activeTopic ? nowIso : null,
      accumulatedPauseSeconds: (prev.accumulatedPauseSeconds || 0) + pauseDeltaSec,
      pauses: updatedPauses,
      pomodoroPhase: nextPhase,
      pomodoroPhaseStartedAt: nowIso,
      pomodoroPhaseAccumulatedPauseSeconds: 0,
      pomodoroCyclesCompleted: nextCycles,
    };
    persistActiveTimer(next);
  }, [persistActiveTimer]);

  const handleResetCurrentPhase = useCallback(() => {
    const prev = activeTimerRef.current;
    if (!prev) return;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const flushed = computeLiveTopicSeconds(prev, nowMs);
    const pauseDeltaSec =
      prev.isPaused && prev.currentPauseStartedAt
        ? Math.max(0, Math.floor((nowMs - Date.parse(prev.currentPauseStartedAt)) / 1000))
        : 0;
    const updatedPauses = prev.isPaused
      ? prev.pauses.map((p, idx) =>
          idx === prev.pauses.length - 1 && !p.resumedAt ? { ...p, resumedAt: nowIso } : p
        )
      : prev.pauses;
    const next: ActiveTimerState = {
      ...prev,
      isPaused: false,
      currentPauseStartedAt: null,
      currentPauseReason: undefined,
      currentPauseKind: undefined,
      topicTrackedSeconds:
        Object.keys(flushed).length > 0 ? flushed : prev.topicTrackedSeconds,
      activeTopicStartedAt: prev.activeTopic ? nowIso : null,
      accumulatedPauseSeconds: (prev.accumulatedPauseSeconds || 0) + pauseDeltaSec,
      pauses: updatedPauses,
      pomodoroPhaseStartedAt: nowIso,
      pomodoroPhaseAccumulatedPauseSeconds: 0,
    };
    persistActiveTimer(next);
  }, [persistActiveTimer]);

  const handleToggleTimerSound = useCallback(() => {
    const prev = activeTimerRef.current;
    if (!prev) return;
    persistActiveTimer({ ...prev, soundEnabled: !prev.soundEnabled });
  }, [persistActiveTimer]);

  const handleUpdateTimerSettings = useCallback(
    (patch: {
      pomodoroFocusMinutes?: number;
      pomodoroShortBreakMinutes?: number;
      pomodoroLongBreakMinutes?: number;
      pomodoroCyclesBeforeLongBreak?: number;
      autoStartBreaks?: boolean;
      targetMinutes?: number;
    }) => {
      const prev = activeTimerRef.current;
      if (!prev) return;
      const next: ActiveTimerState = {
        ...prev,
        ...(patch.pomodoroFocusMinutes !== undefined
          ? {
              pomodoroFocusMinutes: Math.max(
                1,
                Math.min(180, Math.round(patch.pomodoroFocusMinutes || 25))
              ),
            }
          : {}),
        ...(patch.pomodoroShortBreakMinutes !== undefined
          ? {
              pomodoroShortBreakMinutes: Math.max(
                1,
                Math.min(60, Math.round(patch.pomodoroShortBreakMinutes || 5))
              ),
            }
          : {}),
        ...(patch.pomodoroLongBreakMinutes !== undefined
          ? {
              pomodoroLongBreakMinutes: Math.max(
                1,
                Math.min(120, Math.round(patch.pomodoroLongBreakMinutes || 15))
              ),
            }
          : {}),
        ...(patch.pomodoroCyclesBeforeLongBreak !== undefined
          ? {
              pomodoroCyclesBeforeLongBreak: Math.max(
                1,
                Math.min(12, Math.round(patch.pomodoroCyclesBeforeLongBreak || 4))
              ),
            }
          : {}),
        ...(patch.autoStartBreaks !== undefined
          ? { autoStartBreaks: Boolean(patch.autoStartBreaks) }
          : {}),
        ...(patch.targetMinutes !== undefined
          ? {
              targetSeconds: Math.max(
                60,
                Math.min(86400, Math.round((patch.targetMinutes || 50) * 60))
              ),
            }
          : {}),
      };
      persistActiveTimer(next);
    },
    [persistActiveTimer]
  );

  const handleRequestCompleteTimer = useCallback(() => {
    if (!activeTimer) return;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    let extraPauseSec = 0;
    const finalPauses = activeTimer.pauses.map((p, idx) => {
      if (idx === activeTimer.pauses.length - 1 && !p.resumedAt) {
        const pStart = Date.parse(p.pausedAt);
        if (!Number.isNaN(pStart)) {
          extraPauseSec = Math.max(0, Math.floor((nowMs - pStart) / 1000));
        }
        return { ...p, resumedAt: nowIso };
      }
      return p;
    });

    const totalPausedSeconds =
      (activeTimer.accumulatedPauseSeconds || 0) + extraPauseSec;
    const startMs = Date.parse(activeTimer.startedAt);
    const totalElapsedSeconds = Math.max(
      1,
      Math.floor((nowMs - (Number.isNaN(startMs) ? nowMs : startMs)) / 1000)
    );
    const activeSeconds = Math.max(1, totalElapsedSeconds - totalPausedSeconds);

    const liveTopicMap = computeLiveTopicSeconds(activeTimer, nowMs);
    const topicItems = normalizeTopicNames([
      ...(activeTimer.topicItems ?? []),
      ...Object.keys(liveTopicMap),
    ]);
    const trackedSum = topicItems.reduce(
      (acc, name) => acc + Math.max(0, liveTopicMap[name] ?? 0),
      0
    );
    const topicsWithTime = topicItems.filter((name) => (liveTopicMap[name] ?? 0) > 0).length;
    const hasLiveTopicTracking = topicItems.length >= 2 && topicsWithTime >= 2;
    const topicAllocations: StudyActivityTopicAllocation[] | undefined =
      topicItems.length > 0
        ? trackedSum > 0
          ? distributeSecondsAcrossTopics(
              topicItems,
              activeSeconds,
              topicItems.map((name) => liveTopicMap[name] ?? 0)
            )
          : distributeSecondsAcrossTopics(topicItems, activeSeconds)
        : undefined;

    const sessionQuestionLogs = questionLogs.filter(
      (q) => q.timerSessionId === activeTimer.sessionId
    );
    const loggedDone = sessionQuestionLogs.length;
    const loggedCorrect = sessionQuestionLogs.filter((q) => q.isCorrect).length;
    const alreadySyncedLogs = activeTimer.activityId
      ? sessionQuestionLogs.filter((q) => q.activityId === activeTimer.activityId)
      : [];
    const alreadySyncedDone = alreadySyncedLogs.length;
    const alreadySyncedCorrect = alreadySyncedLogs.filter((q) => q.isCorrect).length;

    const completedSession: StudyTimeSession = {
      id: activeTimer.sessionId,
      actionType: activeTimer.actionType,
      startedAt: activeTimer.startedAt,
      endedAt: nowIso,
      activeSeconds,
      pausedSeconds: totalPausedSeconds,
      pauseCount: finalPauses.length,
      pauses: finalPauses,
      timerMode: activeTimer.mode,
      targetMinutes: Math.max(1, Math.round((activeTimer.targetSeconds || 0) / 60)),
      pomodoroFocusMinutes:
        activeTimer.mode === "pomodoro" ? activeTimer.pomodoroFocusMinutes : undefined,
      pomodoroBreakMinutes:
        activeTimer.mode === "pomodoro" ? activeTimer.pomodoroShortBreakMinutes : undefined,
      pomodoroCyclesCompleted:
        activeTimer.mode === "pomodoro" ? activeTimer.pomodoroCyclesCompleted : undefined,
      questionsDone: loggedDone > 0 ? loggedDone : undefined,
      questionsCorrect: loggedDone > 0 ? loggedCorrect : undefined,
      discipline: activeTimer.discipline,
      subjectHint:
        topicItems.length > 0
          ? formatTopicsPackageTitle(topicItems)
          : activeTimer.subjectTitle,
    };

    const pending: CompletedPendingSession = {
      session: completedSession,
      suggestedEntryId: activeTimer.entryId ?? null,
      activityId: activeTimer.activityId ?? null,
      disciplineId: activeTimer.disciplineId ?? null,
      planId: activeTimer.planId ?? null,
      blockType: activeTimer.blockType,
      cycleItemId: activeTimer.cycleItemId ?? null,
      discipline: activeTimer.discipline,
      subjectTitle:
        topicItems.length > 0
          ? formatTopicsPackageTitle(topicItems)
          : activeTimer.subjectTitle,
      topicItems: topicItems.length > 0 ? topicItems : undefined,
      topicAllocations,
      hasLiveTopicTracking,
      loggedQuestionsDone: loggedDone > 0 ? loggedDone : undefined,
      loggedQuestionsCorrect: loggedDone > 0 ? loggedCorrect : undefined,
      alreadySyncedQuestionsDone: alreadySyncedDone > 0 ? alreadySyncedDone : undefined,
      alreadySyncedQuestionsCorrect: alreadySyncedDone > 0 ? alreadySyncedCorrect : undefined,
    };

    persistTimerCompletion(pending);

    // Se houve questões marcadas no contador durante o cronômetro, grava também no histórico de sessões do contador
    if (loggedDone > 0) {
      const bdMap = new Map<string, StudyQuestionSessionDisciplineSummary>();
      for (const q of sessionQuestionLogs) {
        const key = q.disciplineId || q.disciplineName.toLowerCase();
        const prev = bdMap.get(key);
        if (prev) {
          prev.total += 1;
          if (q.isCorrect) prev.correct += 1;
          else prev.wrong += 1;
          if (q.topic) prev.topics = normalizeTopicNames([...prev.topics, q.topic]);
        } else {
          bdMap.set(key, {
            disciplineId: q.disciplineId,
            disciplineName: q.disciplineName,
            total: 1,
            correct: q.isCorrect ? 1 : 0,
            wrong: q.isCorrect ? 0 : 1,
            topics: q.topic ? [q.topic] : [],
          });
        }
      }
      const breakdown = Array.from(bdMap.values());
      const title =
        pending.subjectTitle?.trim() ||
        (pending.discipline ? `Questões · ${pending.discipline}` : "Sessão cronometrada");
      void apiSaveQuestionSession(plannerUserKey, {
        session: {
          title,
          dateKey: formatLocalDateKey(new Date()),
          startedAt: activeTimer.startedAt,
          endedAt: nowIso,
          durationSeconds: activeSeconds,
          totalQuestions: loggedDone,
          correctCount: loggedCorrect,
          wrongCount: loggedDone - loggedCorrect,
          disciplineBreakdown: breakdown,
          timerSessionId: activeTimer.sessionId,
        },
        logIds: sessionQuestionLogs.map((q) => q.id),
        alsoCreateActivities: false,
      })
        .then((bundle) => {
          if (Array.isArray(bundle.questionLogs)) setQuestionLogs(bundle.questionLogs);
          if (Array.isArray(bundle.questionSessions)) {
            setQuestionSessions(bundle.questionSessions);
          }
        })
        .catch(() => {});
    }
  }, [activeTimer, persistTimerCompletion, plannerUserKey, questionLogs]);

  const handleCancelStudyTimer = useCallback(() => {
    persistActiveTimer(null);
  }, [persistActiveTimer]);

  const handleSharedPlannerBundleChange = useCallback(
    (bundle: {
      disciplines?: StudyDiscipline[];
      plans?: StudyPlan[];
      activePlanId?: string | null;
      activities?: StudyActivityRecord[];
      questionLogs?: StudyQuestionLogItem[];
      questionSessions?: StudyQuestionSessionRecord[];
    }) => {
      if (Array.isArray(bundle.disciplines)) setPlannerDisciplines(bundle.disciplines);
      if (Array.isArray(bundle.plans)) setPlannerPlans(bundle.plans);
      if (bundle.activePlanId !== undefined) setPlannerActivePlanId(bundle.activePlanId ?? null);
      if (Array.isArray(bundle.activities)) setPlannerActivities(bundle.activities);
      if (Array.isArray(bundle.questionLogs)) setQuestionLogs(bundle.questionLogs);
      if (Array.isArray(bundle.questionSessions)) {
        setQuestionSessions(bundle.questionSessions);
      }
    },
    []
  );

  const todayDateKey = useMemo(() => formatLocalDateKey(new Date()), []);

  const adjustActivityQuestionCounts = useCallback(
    (activityId: string, deltaDone: number, deltaCorrect: number) => {
      if (!activityId || (deltaDone === 0 && deltaCorrect === 0)) return;
      const targetAct = plannerActivitiesRef.current.find((a) => a.id === activityId);
      if (!targetAct) return;
      const nextDone = Math.max(0, (targetAct.questionsDone ?? 0) + deltaDone);
      const nextCorrect = Math.min(
        nextDone,
        Math.max(0, (targetAct.questionsCorrect ?? 0) + deltaCorrect)
      );
      const nextActivities = plannerActivitiesRef.current.map((a) =>
        a.id === activityId
          ? {
              ...a,
              questionsDone: nextDone,
              questionsCorrect: nextCorrect,
            }
          : a
      );
      plannerActivitiesRef.current = nextActivities;
      setPlannerActivities(nextActivities);
      saveActivitiesCache(plannerUserKey, nextActivities);
      void apiUpdateActivityRecord(plannerUserKey, activityId, {
        questionsDone: nextDone,
        questionsCorrect: nextCorrect,
      })
        .then((bundle) => {
          if (Array.isArray(bundle.activities)) {
            plannerActivitiesRef.current = bundle.activities;
            setPlannerActivities(bundle.activities);
          }
        })
        .catch(() => {
          // mantém atualização local caso offline
        });
    },
    [plannerUserKey]
  );

  const handleLogCounterQuestion = useCallback(
    async (input: {
      disciplineId: string;
      disciplineName: string;
      topic?: string;
      isCorrect: boolean;
      timerSessionId?: string | null;
      activityId?: string | null;
    }) => {
      const localId = `qlog_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      const dateKey = formatLocalDateKey(new Date());
      const optimistic: StudyQuestionLogItem = {
        id: localId,
        disciplineId: input.disciplineId,
        disciplineName: input.disciplineName,
        ...(input.topic ? { topic: input.topic } : {}),
        isCorrect: input.isCorrect,
        timerSessionId: input.timerSessionId ?? null,
        activityId: input.activityId ?? null,
        sessionId: null,
        dateKey,
        createdAt: nowIso,
      };
      setQuestionLogs((prev) => {
        const next = [optimistic, ...prev];
        questionLogsRef.current = next;
        saveQuestionLogsCache(plannerUserKey, next);
        return next;
      });
      if (input.activityId) {
        adjustActivityQuestionCounts(input.activityId, 1, input.isCorrect ? 1 : 0);
      }
      try {
        const bundle = await apiLogQuestionAttempt(plannerUserKey, optimistic);
        if (Array.isArray(bundle.questionLogs)) {
          questionLogsRef.current = bundle.questionLogs;
          setQuestionLogs(bundle.questionLogs);
        }
      } catch {
        // mantém cache local caso offline
      }
    },
    [plannerUserKey, adjustActivityQuestionCounts]
  );

  const recordLiveTimerQuestionAnswer = useCallback(
    async (input: {
      isCorrect: boolean;
      disciplineHint?: string;
      topicHint?: string;
    }) => {
      const timer = activeTimerRef.current;
      if (!timer) return;

      const activeDiscs = plannerDisciplines.filter((d) => !d.archived);
      const matchedByTimerId = timer.disciplineId
        ? activeDiscs.find((d) => d.id === timer.disciplineId)
        : undefined;
      const matchedByTimerName =
        !matchedByTimerId && timer.discipline
          ? activeDiscs.find(
              (d) =>
                d.name.trim().toLowerCase() ===
                timer.discipline!.trim().toLowerCase()
            )
          : undefined;
      const matchedByHint =
        !matchedByTimerId && !matchedByTimerName && input.disciplineHint
          ? activeDiscs.find(
              (d) =>
                d.name.trim().toLowerCase() ===
                input.disciplineHint!.trim().toLowerCase()
            )
          : undefined;
      const resolvedDisc = matchedByTimerId ?? matchedByTimerName ?? matchedByHint ?? null;
      const disciplineId = resolvedDisc?.id ?? timer.disciplineId ?? "__general__";
      const disciplineName =
        resolvedDisc?.name ??
        timer.discipline?.trim() ??
        input.disciplineHint?.trim() ??
        "Geral";
      const topic =
        timer.activeTopic?.trim() ||
        timer.subjectTitle?.trim() ||
        input.topicHint?.trim() ||
        undefined;

      await handleLogCounterQuestion({
        disciplineId,
        disciplineName,
        topic,
        isCorrect: input.isCorrect,
        timerSessionId: timer.sessionId,
        activityId: timer.activityId ?? null,
      });
    },
    [plannerDisciplines, handleLogCounterQuestion]
  );

  useEffect(() => {
    recordLiveTimerQuestionAnswerRef.current = recordLiveTimerQuestionAnswer;
  }, [recordLiveTimerQuestionAnswer]);

  useEffect(() => {
    const onNotionAnswered = (ev: Event) => {
      const detail = (ev as CustomEvent<{ isCorrect?: boolean }>).detail;
      if (!activeTimerRef.current) return;
      void recordLiveTimerQuestionAnswerRef.current?.({
        isCorrect: Boolean(detail?.isCorrect),
      });
    };
    window.addEventListener("notion-question-answered", onNotionAnswered);
    return () => window.removeEventListener("notion-question-answered", onNotionAnswered);
  }, []);

  const handleDeleteCounterLog = useCallback(
    async (logId: string) => {
      const removed = questionLogsRef.current.find((q) => q.id === logId);
      setQuestionLogs((prev) => {
        const next = prev.filter((q) => q.id !== logId);
        questionLogsRef.current = next;
        saveQuestionLogsCache(plannerUserKey, next);
        return next;
      });
      if (removed?.activityId) {
        adjustActivityQuestionCounts(
          removed.activityId,
          -1,
          removed.isCorrect ? -1 : 0
        );
      }
      try {
        const bundle = await apiDeleteQuestionLogAttempt(plannerUserKey, logId);
        if (Array.isArray(bundle.questionLogs)) {
          questionLogsRef.current = bundle.questionLogs;
          setQuestionLogs(bundle.questionLogs);
        }
      } catch {
        // mantém remoção local
      }
    },
    [plannerUserKey, adjustActivityQuestionCounts]
  );

  const handleClearCounterLogs = useCallback(
    async (opts: { timerSessionId?: string | null; logIds?: string[] }) => {
      const idSet = new Set(opts.logIds ?? []);
      setQuestionLogs((prev) => {
        const next = prev.filter((q) => {
          if (opts.timerSessionId) return q.timerSessionId !== opts.timerSessionId;
          if (idSet.size > 0) return !idSet.has(q.id);
          return Boolean(q.timerSessionId || q.activityId || q.sessionId);
        });
        saveQuestionLogsCache(plannerUserKey, next);
        return next;
      });
      try {
        const bundle = await apiClearActiveQuestionLogs(plannerUserKey, opts);
        handleSharedPlannerBundleChange(bundle);
      } catch {
        // mantém limpeza local
      }
    },
    [plannerUserKey, handleSharedPlannerBundleChange]
  );

  const handleSaveCounterSession = useCallback(
    async (input: SaveCounterSessionInput) => {
      const localSessId = `qsess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      const logIdSet = new Set(input.logIds);
      const optimisticSess: StudyQuestionSessionRecord = {
        id: localSessId,
        title: input.title,
        dateKey: input.dateKey,
        startedAt: input.startedAt,
        endedAt: input.endedAt,
        durationSeconds: input.durationSeconds,
        totalQuestions: input.totalQuestions,
        correctCount: input.correctCount,
        wrongCount: input.wrongCount,
        disciplineBreakdown: input.disciplineBreakdown,
        notes: input.notes,
        timerSessionId: input.timerSessionId ?? null,
        createdAt: nowIso,
      };
      setQuestionSessions((prev) => {
        const next = [optimisticSess, ...prev];
        saveQuestionSessionsCache(plannerUserKey, next);
        return next;
      });
      setQuestionLogs((prev) => {
        const next = prev.map((q) =>
          logIdSet.has(q.id) ? { ...q, sessionId: localSessId } : q
        );
        saveQuestionLogsCache(plannerUserKey, next);
        return next;
      });

      const bundle = await apiSaveQuestionSession(plannerUserKey, {
        session: optimisticSess,
        logIds: input.logIds,
        alsoCreateActivities: input.alsoCreateActivities,
        blockType: input.blockType,
        planId: plannerActivePlanId,
      });
      handleSharedPlannerBundleChange(bundle);
    },
    [plannerUserKey, plannerActivePlanId, handleSharedPlannerBundleChange]
  );

  const handleDeleteCounterSession = useCallback(
    async (sessionId: string, deleteLogs = true) => {
      setQuestionSessions((prev) => {
        const next = prev.filter((s) => s.id !== sessionId);
        saveQuestionSessionsCache(plannerUserKey, next);
        return next;
      });
      if (deleteLogs) {
        setQuestionLogs((prev) => {
          const next = prev.filter((q) => q.sessionId !== sessionId);
          saveQuestionLogsCache(plannerUserKey, next);
          return next;
        });
      }
      try {
        const bundle = await apiDeleteQuestionSession(plannerUserKey, sessionId, deleteLogs);
        handleSharedPlannerBundleChange(bundle);
      } catch {
        // mantém remoção local
      }
    },
    [plannerUserKey, handleSharedPlannerBundleChange]
  );

  const handleLinkPendingToExistingEntry = useCallback(
    async (entryId: string, enrichedSession: StudyTimeSession, advanceCycle: boolean) => {
      const updatedList = await apiLogStudySession(
        plannerUserKey,
        entryId,
        enrichedSession
      );
      setStudyEntries(updatedList);
      if (advanceCycle) {
        const nextCycle = await apiAdvanceCycleIndex(plannerUserKey);
        setCycleConfig(nextCycle);
      }
      persistPendingCompletion(null);
    },
    [persistPendingCompletion, plannerUserKey]
  );

  const handleCreateEntryFromPendingSession = useCallback(
    async (input: CreateStudyEntryInput, advanceCycle: boolean) => {
      const updatedList = await apiCreateStudyEntry(plannerUserKey, input);
      setStudyEntries(updatedList);
      if (advanceCycle) {
        const nextCycle = await apiAdvanceCycleIndex(plannerUserKey);
        setCycleConfig(nextCycle);
      }
      persistPendingCompletion(null);
    },
    [persistPendingCompletion, plannerUserKey]
  );

  const handleDismissPendingCompletion = useCallback(() => {
    persistPendingCompletion(null);
  }, [persistPendingCompletion]);

  const handleSaveCycleConfig = useCallback(
    async (next: StudyCycleConfig) => {
      setCycleConfig(next);
      saveStudyCycleCache(plannerUserKey, next);
      const saved = await apiSaveStudyCycleConfig(plannerUserKey, next);
      setCycleConfig(saved);
    },
    [plannerUserKey]
  );

  const handleCreateStudyEntry = useCallback(
    async (input: CreateStudyEntryInput) => {
      const updated = await apiCreateStudyEntry(plannerUserKey, input);
      setStudyEntries(updated);
    },
    [plannerUserKey]
  );

  const handleUpdateStudyEntry = useCallback(
    async (entryId: string, patch: Partial<StudyPlanEntry>) => {
      const updated = await apiUpdateStudyEntry(plannerUserKey, entryId, patch);
      setStudyEntries(updated);
    },
    [plannerUserKey]
  );

  const handleChangeStudyStatus = useCallback(
    async (entryId: string, status: StudyPlanStatus) => {
      const updated = await apiChangeStudyStatus(plannerUserKey, entryId, status);
      setStudyEntries(updated);
    },
    [plannerUserKey]
  );

  const handleLogManualStudySession = useCallback(
    async (entryId: string, session: StudyTimeSession) => {
      const updated = await apiLogStudySession(plannerUserKey, entryId, session);
      setStudyEntries(updated);
    },
    [plannerUserKey]
  );

  const handleDeleteStudyEntry = useCallback(
    async (entryId: string) => {
      const updated = await apiDeleteStudyEntry(plannerUserKey, entryId);
      setStudyEntries(updated);
      if (activeTimer?.entryId === entryId) {
        persistActiveTimer(null);
      }
    },
    [activeTimer?.entryId, persistActiveTimer, plannerUserKey]
  );

  // ── Auth ──────────────────────────────────
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setUser(null);
      setLoadingUser(false);
      return;
    }

    const safetyTimer = window.setTimeout(() => {
      setLoadingUser(false);
    }, 2500);

    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        setUser(session?.user ?? null);
        setLoadingUser(false);
      })
      .catch(() => {
        setUser(null);
        setLoadingUser(false);
      })
      .finally(() => {
        window.clearTimeout(safetyTimer);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setLoadingUser(false);
      if (event === "PASSWORD_RECOVERY") {
        setAuthInitialStep("recovery");
        setShowAuthModal(true);
      }
    });
    return () => {
      window.clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
        setEditingProfileName(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAccountMenuOpen(false);
        setEditingProfileName(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [accountMenuOpen]);

  // ── Fetch questions ───────────────────────
  const fetchQuestions = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingQuestions(true);
      setQuestionsError(null);
    }
    try {
      let rawRows: any[] = [];
      if (isSupabaseConfigured) {
        const { data, error } = await fetchAllSupabaseRows((from, to) =>
          supabasePublic
            .from("questoes")
            .select("*")
            .order("id", { ascending: true })
            .range(from, to)
        );
        if (!error && data.length > 0) {
          rawRows = data;
        } else if (error && !isSupabaseFetchError(error)) {
          throw error;
        }
      }

      if (rawRows.length === 0) {
        const res = await fetch("/api/questoes", { cache: "no-store" });
        if (!res.ok) {
          throw new Error("Não foi possível carregar o banco de questões.");
        }
        const payload = (await res.json()) as { questions?: any[] };
        rawRows = Array.isArray(payload.questions) ? payload.questions : [];
      }

      const normalized: BancoQuestion[] = rawRows.map(normalizarQuestao);
      const byId = new Map(normalized.map((q) => [String(q.id), q]));
      setQuestions(normalized);
      setQuestionsError(null);
      setResolverQueue((prev) =>
        prev.length === 0 ? normalized : prev.map((item) => byId.get(String(item.id)) ?? item)
      );
      setSelectedQuestion((prev) => (prev ? (byId.get(String(prev.id)) ?? prev) : null));
    } catch (err: any) {
      const msg = err?.message || "Erro ao carregar questões do servidor.";
      console.error("Erro ao carregar questões:", msg);
      if (!silent) setQuestionsError(msg);
    } finally {
      if (!silent) setLoadingQuestions(false);
    }
  }, []);

  // ── Fetch histórico do usuário ────────────
  const fetchUserAnswers = useCallback(async (userId: string) => {
    const localKey = `historico_respostas_local_${userId}`;
    const readLocalRows = (): RawAnswerHistoryRow[] => {
      try {
        const raw = window.localStorage.getItem(localKey);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as RawAnswerHistoryRow[]) : [];
      } catch {
        return [];
      }
    };

    const mergeWithLocal = (dbRows: RawAnswerHistoryRow[]): RawAnswerHistoryRow[] => {
      const localRows = readLocalRows();
      if (localRows.length === 0) return dbRows;
      const localBySig = new Map<string, RawAnswerHistoryRow>();
      for (const lr of localRows) {
        const sig = `${String(lr.questao_id)}|${String(lr.data || "")}|${String(lr.horario || "")}`;
        localBySig.set(sig, lr);
      }
      const seenSigs = new Set<string>();
      const merged = dbRows.map((row) => {
        const sig = `${String(row.questao_id)}|${String(row.data || "")}|${String(row.horario || "")}`;
        seenSigs.add(sig);
        const localMatch = localBySig.get(sig);
        if (!row.classificacao && localMatch?.classificacao) {
          return { ...row, classificacao: localMatch.classificacao };
        }
        return row;
      });
      for (const lr of localRows) {
        const sig = `${String(lr.questao_id)}|${String(lr.data || "")}|${String(lr.horario || "")}`;
        if (!seenSigs.has(sig) && (lr as any)._localOnly) {
          merged.push(lr);
        }
      }
      return merged;
    };

    if (!isSupabaseConfigured || userId === "local-guest") {
      const localRows = readLocalRows();
      setRawAnswerRows(localRows);
      setUserAnswers(buildStatsMap(localRows));
      return;
    }

    try {
      let { data, error } = await fetchAllSupabaseRows((from, to) =>
        supabase
          .from("historico_respostas")
          .select("id, questao_id, resposta_usuario, correto, data, horario, status, classificacao, created_at")
          .eq("User", userId)
          .order("id", { ascending: true })
          .range(from, to)
      );

      if (error && isMissingSupabaseColumnError(error)) {
        const fallback = await fetchAllSupabaseRows((from, to) =>
          supabase
            .from("historico_respostas")
            .select("questao_id, resposta_usuario, correto, data, horario, status")
            .eq("User", userId)
            .order("questao_id", { ascending: true })
            .range(from, to)
        );
        data = fallback.data as any;
        error = fallback.error;
      }

      if (error) {
        if (isMissingTableError(error) || isSupabaseFetchError(error)) {
          const localRows = readLocalRows();
          setRawAnswerRows(localRows);
          setUserAnswers(buildStatsMap(localRows));
          return;
        }
        throw error;
      }
      const mergedRows = mergeWithLocal((data || []) as RawAnswerHistoryRow[]);
      setRawAnswerRows(mergedRows);
      setUserAnswers(buildStatsMap(mergedRows));
    } catch (err: any) {
      if (isMissingTableError(err) || isSupabaseFetchError(err)) {
        const localRows = readLocalRows();
        setRawAnswerRows(localRows);
        setUserAnswers(buildStatsMap(localRows));
        return;
      }
      console.error("Erro ao carregar histórico:", err?.message || err);
    }
  }, []);

  // ── Fetch dúvidas do usuário ───────────────
  const fetchDuvidas = useCallback(async (userId: string) => {
    const localKey = `duvidas_local_${userId}`;
    const readLocalDuvidas = (): Set<string> => {
      try {
        const raw = window.localStorage.getItem(localKey);
        if (!raw) return new Set();
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
      } catch {
        return new Set();
      }
    };

    if (!isSupabaseConfigured || userId === "local-guest") {
      setDuvidas(readLocalDuvidas());
      return;
    }

    try {
      const { data, error } = await fetchAllSupabaseRows((from, to) =>
        supabase
          .from("duvidas")
          .select("questao_id")
          .eq("user_id", userId)
          .order("questao_id", { ascending: true })
          .range(from, to)
      );
      if (error) {
        if (isMissingTableError(error) || isSupabaseFetchError(error)) {
          setDuvidas(readLocalDuvidas());
          return;
        }
        throw error;
      }
      setDuvidas(new Set((data || []).map((r: any) => String(r.questao_id))));
    } catch (err: any) {
      if (isMissingTableError(err) || isSupabaseFetchError(err)) {
        setDuvidas(readLocalDuvidas());
        return;
      }
      console.error("Erro ao carregar dúvidas:", err?.message || err);
    }
  }, []);

  // ── Toggle dúvida (estritamente por usuário na tabela pública `duvidas` com fallback local) ────
  const handleToggleDuvida = useCallback(async (questaoId: any) => {
    const effectiveUserId = user?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
    if (!effectiveUserId) {
      setShowAuthModal(true);
      return;
    }
    const key = String(questaoId);
    const numId = Number(questaoId);
    const isMarked = duvidas.has(key);
    const localKey = `duvidas_local_${effectiveUserId}`;

    // Atualização otimista na interface do usuário + cache local
    const nextSet = new Set(duvidas);
    if (isMarked) nextSet.delete(key);
    else nextSet.add(key);
    setDuvidas(nextSet);
    try {
      window.localStorage.setItem(localKey, JSON.stringify([...nextSet]));
    } catch {
      // ignore storage errors
    }

    if (!isSupabaseConfigured || !user?.id) return;

    try {
      if (isMarked) {
        const res = await supabase.from("duvidas").delete().eq("user_id", user.id).eq("questao_id", key);
        if (res.error && (isMissingTableError(res.error) || isSupabaseFetchError(res.error))) return;
        if (res.error && !isNaN(numId)) {
          const retry = await supabase.from("duvidas").delete().eq("user_id", user.id).eq("questao_id", numId);
          if (retry.error && !isMissingTableError(retry.error) && !isSupabaseFetchError(retry.error)) throw retry.error;
        } else if (res.error) {
          throw res.error;
        }
      } else {
        const payloadId = !isNaN(numId) ? numId : key;
        const res = await supabase.from("duvidas").insert({ user_id: user.id, questao_id: payloadId });
        if (res.error && (isMissingTableError(res.error) || isSupabaseFetchError(res.error))) return;
        if (res.error) {
          const retry = await supabase.from("duvidas").insert({ user_id: user.id, questao_id: key });
          if (retry.error && !isMissingTableError(retry.error) && !isSupabaseFetchError(retry.error)) throw retry.error;
        }
      }
    } catch (err: any) {
      if (isMissingTableError(err) || isSupabaseFetchError(err)) return;
      console.error("Erro ao salvar dúvida do usuário:", err?.message || err);
      // Reverte em caso de erro real
      setDuvidas(prev => {
        const next = new Set(prev);
        if (isMarked) next.add(key); else next.delete(key);
        return next;
      });
    }
  }, [user, duvidas]);

  // ── Fetch dificuldades pessoais do usuário (questao_classificacoes) ─────────
  const fetchUserDifficulties = useCallback(async (userId: string) => {
    const localKey = `dificuldades_local_${userId}`;
    const readLocalDiffs = (): Map<string, string> => {
      try {
        const raw = window.localStorage.getItem(localKey);
        if (!raw) return new Map();
        const parsed = JSON.parse(raw) as Record<string, string>;
        return new Map(Object.entries(parsed));
      } catch {
        return new Map();
      }
    };

    if (!isSupabaseConfigured || userId === "local-guest") {
      setUserDifficulties(readLocalDiffs());
      return;
    }

    try {
      const { data, error } = await fetchAllSupabaseRows((from, to) =>
        supabase
          .from("questao_classificacoes")
          .select("questao_id, classificacao")
          .eq("user_id", userId)
          .order("questao_id", { ascending: true })
          .range(from, to)
      );
      if (error) {
        if (isMissingTableError(error) || isSupabaseFetchError(error)) {
          setUserDifficulties(readLocalDiffs());
          return;
        }
        throw error;
      }
      setUserDifficulties(
        new Map((data || []).map((r: any) => [String(r.questao_id), String(r.classificacao)]))
      );
    } catch (err: any) {
      if (isMissingTableError(err) || isSupabaseFetchError(err)) {
        setUserDifficulties(readLocalDiffs());
        return;
      }
      console.error("Erro ao carregar dificuldades do usuário:", err?.message || err);
    }
  }, []);

  // ── Definir/limpar dificuldade exclusivamente para o usuário logado ──────────
  const handleChangeUserDifficulty = useCallback(
    async (question: BancoQuestion, difficulty: string | null) => {
      const effectiveUserId = user?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
      if (!effectiveUserId) {
        setShowAuthModal(true);
        return;
      }
      const qid = String(question.id);
      const prevValue = userDifficulties.get(qid);
      const localKey = `dificuldades_local_${effectiveUserId}`;

      setUserDifficulties((prev) => {
        const next = new Map(prev);
        if (difficulty) next.set(qid, difficulty);
        else next.delete(qid);
        try {
          window.localStorage.setItem(localKey, JSON.stringify(Object.fromEntries(next)));
        } catch {
          // ignore
        }
        return next;
      });

      // Mantém a última classificação visível na árvore sincronizada quando editada manualmente
      setUserAnswers((prev) => {
        const curr = prev[qid];
        if (!curr) return prev;
        return {
          ...prev,
          [qid]: {
            ...curr,
            lastClassification: difficulty,
          },
        };
      });

      if (!isSupabaseConfigured || !user?.id) return;

      try {
        if (!difficulty) {
          const { error } = await supabase
            .from("questao_classificacoes")
            .delete()
            .eq("user_id", user.id)
            .eq("questao_id", qid);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from("questao_classificacoes")
            .upsert(
              {
                user_id: user.id,
                questao_id: qid,
                classificacao: difficulty,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "user_id,questao_id" }
            );
          if (error) throw error;
        }
      } catch (err: any) {
        if (isMissingTableError(err) || isSupabaseFetchError(err)) return;
        console.error("Erro ao salvar dificuldade do usuário:", err?.message || err);
        setUserDifficulties((prev) => {
          const next = new Map(prev);
          if (prevValue) next.set(qid, prevValue);
          else next.delete(qid);
          return next;
        });
        throw err;
      }
    },
    [user?.id, userDifficulties]
  );

  // Carrega questões no mount
  useEffect(() => { fetchQuestions(); }, [fetchQuestions]);

  // Carrega histórico, dúvidas e dificuldades pessoais sempre que o usuário mudar
  useEffect(() => {
    const activeId = user?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
    if (activeId) {
      fetchUserAnswers(activeId);
      fetchDuvidas(activeId);
      fetchUserDifficulties(activeId);
    } else {
      setUserAnswers({});
      setRawAnswerRows([]);
      setDuvidas(new Set());
      setUserDifficulties(new Map());
    }
  }, [user, fetchUserAnswers, fetchDuvidas, fetchUserDifficulties]);

  // ── Selecionar questão ────────────────────
  // ── Salvar resposta no historico_respostas (com fallback e feedback claro) ─
  const handleAnswer = async (
    questionId: any,
    answer: string,
    isCorrect: boolean,
    options?: { outcome?: "acerto" | "erro" | "nao_sei"; classificacao?: string | null }
  ): Promise<{
    ok: boolean;
    savedTo: "supabase" | "supabase_partial" | "local" | "none";
    message: string;
    rowId?: string | number | null;
    data?: string;
    horario?: string;
  }> => {
    const effectiveUserId = user?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
    if (!effectiveUserId) {
      setShowAuthModal(true);
      const msg = "Entre na sua conta para salvar respostas e histórico no Supabase.";
      showAnswerNotice(msg, "warning");
      return { ok: false, savedTo: "none", message: msg };
    }
    const targetQ =
      questions.find((item) => String(item.id) === String(questionId)) ?? selectedQuestion;
    if (isQuestaoAnulada(targetQ)) {
      return { ok: false, savedTo: "none", message: "Questão anulada." };
    }

    setIsSaving(true);
    const now = new Date();
    const date = formatLocalDateKey(now);
    const time = now.toTimeString().slice(0, 8); // "14:13:00"
    const outcome: "acerto" | "erro" | "nao_sei" =
      options?.outcome ?? (isCorrect ? "acerto" : "erro");
    const corretoValue =
      outcome === "acerto" ? "Sim" : outcome === "erro" ? "Não" : "Não sei";
    const statusValue =
      outcome === "acerto"
        ? "Acertei"
        : outcome === "erro"
        ? "Errei"
        : "Não sei resolver";
    const classificacaoValue = options?.classificacao ?? null;

    const applyLocalSave = (rowId?: string | number | null, localOnly = false) => {
      const savedRow: RawAnswerHistoryRow & { _localOnly?: boolean } = {
        id: rowId !== undefined && rowId !== null ? String(rowId) : undefined,
        questao_id: questionId,
        resposta_usuario: answer,
        correto: corretoValue,
        data: date,
        horario: time,
        status: statusValue,
        classificacao: classificacaoValue,
        created_at: now.toISOString(),
        ...(localOnly ? { _localOnly: true } : {}),
      };

      setRawAnswerRows((prev) => {
        const next = [...prev, savedRow];
        try {
          window.localStorage.setItem(
            `historico_respostas_local_${effectiveUserId}`,
            JSON.stringify(next)
          );
        } catch {
          // ignore storage errors
        }
        setUserAnswers(buildStatsMap(next));
        return next;
      });

      if (activeTimerRef.current) {
        void recordLiveTimerQuestionAnswerRef.current?.({
          isCorrect: outcome === "acerto",
          disciplineHint: targetQ?.disciplina || targetQ?.materia,
          topicHint: targetQ?.tema,
        });
      }
    };

    const syncPersonalClass = async (cls: string | null) => {
      if (!cls) return;
      const qid = String(questionId);
      setUserDifficulties((prev) => {
        const next = new Map(prev);
        next.set(qid, cls);
        try {
          window.localStorage.setItem(
            `dificuldades_local_${effectiveUserId}`,
            JSON.stringify(Object.fromEntries(next))
          );
        } catch {
          // ignore
        }
        return next;
      });
      if (isSupabaseConfigured && user?.id) {
        try {
          await supabase.from("questao_classificacoes").upsert(
            {
              user_id: user.id,
              questao_id: qid,
              classificacao: cls,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,questao_id" }
          );
        } catch {
          // ignore secondary sync failure
        }
      }
    };

    if (!isSupabaseConfigured || !user?.id) {
      applyLocalSave(null, true);
      await syncPersonalClass(classificacaoValue);
      setIsSaving(false);
      const msg = "Resolução salva localmente (preview sem Supabase configurado).";
      showAnswerNotice(msg, "warning");
      return { ok: true, savedTo: "local", message: msg, data: date, horario: time };
    }

    try {
      const baseInsert = {
        questao_id: questionId,
        resposta_usuario: answer,
        correto: corretoValue,
        data: date,
        horario: time,
        status: statusValue,
        User: user.id,
      };
      const insertWithClass = classificacaoValue
        ? { ...baseInsert, classificacao: classificacaoValue }
        : baseInsert;

      let partialColumnMissing = false;
      let savedRowId: string | number | null = null;

      const primary = await supabase
        .from("historico_respostas")
        .insert(insertWithClass)
        .select("id")
        .maybeSingle();

      if (primary.error) {
        if (isMissingSupabaseColumnError(primary.error)) {
          partialColumnMissing = true;
          const retry = await supabase.from("historico_respostas").insert(baseInsert);
          if (retry.error) {
            if (isMissingTableError(retry.error) || isSupabaseFetchError(retry.error)) {
              applyLocalSave(null, true);
              await syncPersonalClass(classificacaoValue);
              const msg = "Salvo localmente (tabela historico_respostas indisponível no Supabase).";
              showAnswerNotice(msg, "warning");
              return { ok: true, savedTo: "local", message: msg, data: date, horario: time };
            }
            throw retry.error;
          }
        } else if (isMissingTableError(primary.error) || isSupabaseFetchError(primary.error)) {
          applyLocalSave(null, true);
          await syncPersonalClass(classificacaoValue);
          const msg = "Salvo localmente (sem conexão com Supabase).";
          showAnswerNotice(msg, "warning");
          return { ok: true, savedTo: "local", message: msg, data: date, horario: time };
        } else {
          throw primary.error;
        }
      } else {
        savedRowId = primary.data?.id ?? null;
      }

      applyLocalSave(savedRowId, false);
      await syncPersonalClass(classificacaoValue);

      if (partialColumnMissing) {
        const msg =
          "Resposta salva no Supabase! Execute setup_notion_blocks_admin.sql para gravar a coluna 'classificacao' na nuvem.";
        showAnswerNotice(msg, "warning");
        return { ok: true, savedTo: "supabase_partial", message: msg, rowId: savedRowId, data: date, horario: time };
      }

      const msg = "Resolução salva no Supabase!";
      showAnswerNotice(msg, "success");
      return { ok: true, savedTo: "supabase", message: msg, rowId: savedRowId, data: date, horario: time };
    } catch (err: any) {
      if (isMissingTableError(err) || isSupabaseFetchError(err)) {
        applyLocalSave(null, true);
        await syncPersonalClass(classificacaoValue);
        const msg = "Resolução salva localmente (falha temporária de rede/tabela no Supabase).";
        showAnswerNotice(msg, "warning");
        return { ok: true, savedTo: "local", message: msg, data: date, horario: time };
      }
      const errMsg = err?.message || "Erro ao salvar resposta no Supabase.";
      console.error("Erro ao salvar resposta:", errMsg);
      showAnswerNotice(`Erro ao salvar no Supabase: ${errMsg}`, "error");
      return { ok: false, savedTo: "none", message: errMsg };
    } finally {
      setIsSaving(false);
    }
  };

  // ── Classificar a resolução atual/mais recente no histórico e na árvore ────
  const handleClassifyAttempt = useCallback(
    async (
      questionId: any,
      classificacao: string,
      target?: { rowId?: string | number | null; data?: string; horario?: string }
    ): Promise<{ ok: boolean; savedTo: "supabase" | "supabase_partial" | "local" | "none"; message: string }> => {
      const effectiveUserId = user?.id ?? (!isSupabaseConfigured ? "local-guest" : null);
      if (!effectiveUserId) {
        setShowAuthModal(true);
        const msg = "Entre na sua conta para salvar a classificação desta resolução.";
        showAnswerNotice(msg, "warning");
        return { ok: false, savedTo: "none", message: msg };
      }
      const qid = String(questionId);

      // Atualiza estado local do histórico (na tentativa alvo ou na última tentativa da questão)
      setRawAnswerRows((prev) => {
        let matchedIdx = -1;
        if (target?.rowId !== undefined && target.rowId !== null) {
          matchedIdx = prev.findIndex((r) => String(r.id) === String(target.rowId));
        }
        if (matchedIdx === -1 && target?.data && target?.horario) {
          for (let i = prev.length - 1; i >= 0; i--) {
            if (
              String(prev[i].questao_id) === qid &&
              String(prev[i].data || "") === target.data &&
              String(prev[i].horario || "") === target.horario
            ) {
              matchedIdx = i;
              break;
            }
          }
        }
        if (matchedIdx === -1) {
          let latestTs = -1;
          for (let i = 0; i < prev.length; i++) {
            if (String(prev[i].questao_id) !== qid) continue;
            const ts = getRowTimestampMs(prev[i]);
            if (ts >= latestTs) {
              latestTs = ts;
              matchedIdx = i;
            }
          }
        }
        if (matchedIdx === -1) return prev;

        const next = prev.map((r, idx) =>
          idx === matchedIdx ? { ...r, classificacao } : r
        );
        try {
          window.localStorage.setItem(
            `historico_respostas_local_${effectiveUserId}`,
            JSON.stringify(next)
          );
        } catch {
          // ignore
        }
        setUserAnswers(buildStatsMap(next));
        return next;
      });

      // Atualiza também questao_classificacoes / dificuldade pessoal para refletir na árvore
      setUserDifficulties((prev) => {
        const next = new Map(prev);
        next.set(qid, classificacao);
        try {
          window.localStorage.setItem(
            `dificuldades_local_${effectiveUserId}`,
            JSON.stringify(Object.fromEntries(next))
          );
        } catch {
          // ignore
        }
        return next;
      });

      if (!isSupabaseConfigured || !user?.id) {
        const msg = `Classificação "${classificacao}" salva localmente nesta resolução.`;
        showAnswerNotice(msg, "warning");
        return { ok: true, savedTo: "local", message: msg };
      }

      let historyUpdatedInSupabase = false;
      let historyColumnMissing = false;

      try {
        let query = supabase
          .from("historico_respostas")
          .update({ classificacao })
          .eq("User", user.id)
          .eq("questao_id", questionId);

        if (target?.rowId !== undefined && target.rowId !== null) {
          query = query.eq("id", target.rowId);
        } else if (target?.data && target?.horario) {
          query = query.eq("data", target.data).eq("horario", target.horario);
        } else {
          // Busca a linha mais recente desta questão para atualizar apenas ela
          const latestRes = await supabase
            .from("historico_respostas")
            .select("id, data, horario")
            .eq("User", user.id)
            .eq("questao_id", questionId)
            .order("data", { ascending: false })
            .order("horario", { ascending: false })
            .limit(1);

          if (latestRes.error && isMissingSupabaseColumnError(latestRes.error)) {
            historyColumnMissing = true;
          } else if (latestRes.data && latestRes.data.length > 0) {
            const latestRow = latestRes.data[0] as any;
            if (latestRow.id !== undefined && latestRow.id !== null) {
              query = query.eq("id", latestRow.id);
            } else if (latestRow.data && latestRow.horario) {
              query = query.eq("data", latestRow.data).eq("horario", latestRow.horario);
            }
          }
        }

        if (!historyColumnMissing) {
          const { error } = await query;
          if (error) {
            if (isMissingSupabaseColumnError(error)) {
              historyColumnMissing = true;
            } else if (!isMissingTableError(error) && !isSupabaseFetchError(error)) {
              throw error;
            }
          } else {
            historyUpdatedInSupabase = true;
          }
        }

        // Sincroniza também questao_classificacoes
        const clsRes = await supabase.from("questao_classificacoes").upsert(
          {
            user_id: user.id,
            questao_id: qid,
            classificacao,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,questao_id" }
        );
        if (clsRes.error && !isMissingTableError(clsRes.error) && !isSupabaseFetchError(clsRes.error)) {
          console.warn("Aviso ao sincronizar questao_classificacoes:", clsRes.error.message);
        }

        if (historyColumnMissing) {
          const msg = `Classificação "${classificacao}" salva na questão! Execute setup_notion_blocks_admin.sql para gravar no histórico de tentativas.`;
          showAnswerNotice(msg, "warning");
          return { ok: true, savedTo: "supabase_partial", message: msg };
        }

        if (historyUpdatedInSupabase) {
          const msg = `Classificação "${classificacao}" registrada no histórico no Supabase!`;
          showAnswerNotice(msg, "success");
          return { ok: true, savedTo: "supabase", message: msg };
        }

        const msg = `Classificação "${classificacao}" salva localmente.`;
        showAnswerNotice(msg, "warning");
        return { ok: true, savedTo: "local", message: msg };
      } catch (err: any) {
        const msg = err?.message || "Erro ao salvar classificação no Supabase.";
        console.error("Erro ao classificar tentativa:", msg);
        showAnswerNotice(`Erro ao salvar classificação: ${msg}`, "error");
        return { ok: false, savedTo: "none", message: msg };
      }
    },
    [user?.id, showAnswerNotice]
  );

  // ── Navegação no resolver ─────────────────
  const handleNext = useCallback(() => {
    setResolverIndex((prev) => {
      if (prev < resolverQueue.length - 1) {
        const n = prev + 1;
        setSelectedQuestion(resolverQueue[n]);
        return n;
      }
      return prev;
    });
  }, [resolverQueue]);

  const handlePrev = useCallback(() => {
    setResolverIndex((prev) => {
      if (prev > 0) {
        const p = prev - 1;
        setSelectedQuestion(resolverQueue[p]);
        return p;
      }
      return prev;
    });
  }, [resolverQueue]);

  const handleRefreshQuestionsSilent = useCallback(() => {
    void fetchQuestions(true);
  }, [fetchQuestions]);

  const handlePatchQuestionsLocal = useCallback(
    (updates: { id: string | number; patch: Partial<BancoQuestion> }[]) => {
      if (updates.length === 0) return;
      const patchMap = new Map<string, Partial<BancoQuestion>>();
      for (const item of updates) {
        patchMap.set(String(item.id), item.patch);
      }
      const applyPatch = (list: BancoQuestion[]) =>
        list.map((q) => {
          const p = patchMap.get(String(q.id));
          return p ? { ...q, ...p } : q;
        });

      setQuestions(applyPatch);
      setResolverQueue(applyPatch);
      setSelectedQuestion((prev) => {
        if (!prev) return null;
        const p = patchMap.get(String(prev.id));
        return p ? { ...prev, ...p } : prev;
      });
    },
    []
  );

  const handleRemoveQuestionsLocal = useCallback((ids: (string | number)[]) => {
    if (ids.length === 0) return;
    const removed = new Set(ids.map((id) => String(id)));
    const keep = (list: BancoQuestion[]) => list.filter((q) => !removed.has(String(q.id)));
    setQuestions(keep);
    setResolverQueue(keep);
    setSelectedQuestion((prev) => (prev && removed.has(String(prev.id)) ? null : prev));
  }, []);

  const handleShowAuthModal = useCallback(() => setShowAuthModal(true), []);
  const handleEditQuestionFromChild = useCallback((q: BancoQuestion) => setEditingQuestion(q), []);

  const handleToggleAjusteQuestion = useCallback(
    async (question: BancoQuestion, nextAjuste: boolean): Promise<string | null> => {
      if (!isAdmin) return "Apenas administradores podem marcar Ajuste.";
      const ts = nextAjuste ? new Date().toISOString() : null;
      const err = await safeUpdateQuestoesByIds([question.id], {
        Ajuste: nextAjuste,
        Ajuste_em: ts,
      });
      if (err) return err;
      handlePatchQuestionsLocal([
        {
          id: question.id,
          patch: { ajuste: nextAjuste, Ajuste: nextAjuste, ajuste_em: ts },
        },
      ]);
      return null;
    },
    [isAdmin, handlePatchQuestionsLocal]
  );

  const handleSelectQuestionForCadernos = useCallback(
    (q: BancoQuestion, queue: BancoQuestion[]) => {
      if (isSupabaseConfigured && !user) {
        setShowAuthModal(true);
        return;
      }
      setResolverQueue(queue);
      const idx = queue.findIndex((x) => x.id === q.id);
      setResolverIndex(idx >= 0 ? idx : 0);
      setSelectedQuestion(q);
      setActiveTab("resolver");
    },
    [user]
  );

  const handleOpenResolverFromAdmin = useCallback(
    (q: BancoQuestion, queue: BancoQuestion[]) => {
      if (isSupabaseConfigured && !user) {
        setShowAuthModal(true);
        return;
      }
      const qList = queue.length > 0 ? queue : [q];
      const idx = qList.findIndex((item) => item.id === q.id);
      setResolverQueue(qList);
      setResolverIndex(idx >= 0 ? idx : 0);
      setSelectedQuestion(q);
      setActiveTab("resolver");
    },
    [user]
  );

  const handleOpenSimuladoInLibrary = useCallback((key: string) => {
    setSelectedSimulado(key);
    setActiveTab("simulados");
  }, []);

  // ── Auth helper ───────────────────────────
  const handleAuthSuccess = async (
    email: string, password?: string,
    mode?: "password" | "otp", isSignUp?: boolean
  ) => {
    const redirectTo = typeof window !== "undefined" ? window.location.origin : undefined;
    if (isSignUp) return supabase.auth.signUp({ email, password: password || "", options: { emailRedirectTo: redirectTo } });
    if (mode === "otp") return supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    return supabase.auth.signInWithPassword({ email, password: password || "" });
  };

  const handleSaveProfileName = async () => {
    const trimmed = profileNameDraft.trim();
    if (!trimmed || savingProfileName) return;
    setSavingProfileName(true);
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: { display_name: trimmed, full_name: trimmed },
      });
      if (!error && data.user) {
        setUser(data.user);
        setEditingProfileName(false);
      }
    } finally {
      setSavingProfileName(false);
    }
  };

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    setEditingProfileName(false);
    await supabase.auth.signOut();
    setUser(null);
  };

  const displayName =
    user?.user_metadata?.display_name ||
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split("@")[0] ||
    "Estudante";

  const personalizedQuestions = useMemo(
    () =>
      questions.map((q) => {
        const personal = userDifficulties.get(String(q.id));
        return personal ? { ...q, dificuldade: personal } : q;
      }),
    [questions, userDifficulties]
  );

  const provasDisponiveis = useMemo(
    () => Array.from(new Set(questions.map(q => q.prova).filter(Boolean))).sort() as string[],
    [questions]
  );

  const activeResolverQuestion = useMemo(() => {
    const active = resolverQueue[resolverIndex];
    if (!active) return active;
    const personal = userDifficulties.get(String(active.id));
    return personal ? { ...active, dificuldade: personal } : active;
  }, [resolverQueue, resolverIndex, userDifficulties]);

  const activeResolverQuestionId = activeResolverQuestion
    ? String(activeResolverQuestion.id)
    : "";

  const handleBackFromResolver = useCallback(() => {
    setActiveTab("simulados");
  }, []);

  const handleEditFromResolver = useCallback((q: BancoQuestion) => {
    setEditingQuestion(q);
  }, []);

  const handleSelectProvaFromResolver = useCallback(
    (provaName: string) => {
      const newQueue = sortQuestoesByOrdem(
        personalizedQuestions.filter((q) => q.prova === provaName)
      );
      if (newQueue.length > 0) {
        setResolverQueue(newQueue);
        setResolverIndex(0);
        setSelectedQuestion(newQueue[0]);
      }
    },
    [personalizedQuestions]
  );

  const ADMIN_ONLY_TABS: ActiveTab[] = ["blocos", "flashcards", "verificador", "admin"];
  const effectiveTab: ActiveTab =
    !isAdmin && ADMIN_ONLY_TABS.includes(activeTab) ? "planejamento" : activeTab;

  const clearSidebarTimers = useCallback(() => {
    if (sidebarOpenTimerRef.current) {
      clearTimeout(sidebarOpenTimerRef.current);
      sidebarOpenTimerRef.current = null;
    }
    if (sidebarCloseTimerRef.current) {
      clearTimeout(sidebarCloseTimerRef.current);
      sidebarCloseTimerRef.current = null;
    }
  }, []);

  const scheduleSidebarOpen = useCallback(() => {
    if (sidebarPinned) return;
    if (sidebarCloseTimerRef.current) {
      clearTimeout(sidebarCloseTimerRef.current);
      sidebarCloseTimerRef.current = null;
    }
    if (sidebarOpen) return;
    sidebarOpenTimerRef.current = setTimeout(() => {
      setSidebarOpen(true);
      sidebarOpenTimerRef.current = null;
    }, 60);
  }, [sidebarOpen, sidebarPinned]);

  const scheduleSidebarClose = useCallback(() => {
    if (sidebarPinned) return;
    if (sidebarOpenTimerRef.current) {
      clearTimeout(sidebarOpenTimerRef.current);
      sidebarOpenTimerRef.current = null;
    }
    sidebarCloseTimerRef.current = setTimeout(() => {
      setSidebarOpen(false);
      sidebarCloseTimerRef.current = null;
    }, 220);
  }, [sidebarPinned]);

  const handleToggleSidebarFromBrand = useCallback(() => {
    clearSidebarTimers();
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setNavMenuOpen((v) => !v);
      return;
    }
    if (sidebarPinned || sidebarOpen) {
      setSidebarPinned(false);
      setSidebarOpen(false);
    } else {
      setSidebarOpen(true);
    }
  }, [clearSidebarTimers, sidebarOpen, sidebarPinned]);

  useEffect(() => {
    return () => clearSidebarTimers();
  }, [clearSidebarTimers]);

  useEffect(() => {
    if (!navMenuOpen && (!sidebarOpen || sidebarPinned)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNavMenuOpen(false);
        if (!sidebarPinned) setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navMenuOpen, sidebarOpen, sidebarPinned]);

  const navTabs = useMemo(
    () => [
      { id: "planejamento" as ActiveTab, icon: CalendarClock, label: "Planejamento" },
      { id: "resolver" as ActiveTab, icon: Layers, label: "Questão Ativa", badge: selectedQuestion ? "●" : null },
      { id: "simulados" as ActiveTab, icon: ClipboardList, label: "Simulados", count: provasDisponiveis.length },
      { id: "notion" as ActiveTab, icon: BookMarked, label: "Notion Question" },
      { id: "cadernos" as ActiveTab, icon: FolderTree, label: "Cadernos" },
      ...(isAdmin
        ? [
            { id: "blocos" as ActiveTab, icon: Blocks, label: "Editor de Blocos" },
            { id: "flashcards" as ActiveTab, icon: RotateCw, label: "Flashcards" },
            { id: "verificador" as ActiveTab, icon: CheckCheck, label: "Confrontar IDs" },
            { id: "admin" as ActiveTab, icon: SlidersHorizontal, label: "Admin" },
          ]
        : []),
    ],
    [isAdmin, provasDisponiveis.length, selectedQuestion]
  );

  const currentTabMeta = navTabs.find((t) => t.id === effectiveTab);

  // ──────────────────────────────────────────────
  // Render
  // ──────────────────────────────────────────────
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#191919] text-slate-200 font-sans flex flex-col">

      {/* Navbar */}
      <nav className="sticky top-0 z-50 h-14 border-b border-white/[0.06] bg-[#191919]/95 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 w-full">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setNavMenuOpen((v) => !v)}
            aria-label={navMenuOpen ? "Fechar menu de abas" : "Abrir menu de abas"}
            aria-expanded={navMenuOpen}
            className={`md:hidden w-9 h-9 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
              navMenuOpen
                ? "bg-blue-500/15 border-blue-400/30 text-blue-300"
                : "bg-white/[0.03] border-white/[0.07] text-slate-300 hover:text-white hover:bg-white/[0.07]"
            }`}
            title="Menu de abas"
          >
            {navMenuOpen ? <X size={17} /> : <Menu size={17} />}
          </button>

          <button
            type="button"
            onClick={handleToggleSidebarFromBrand}
            onMouseEnter={() => {
              if (typeof window !== "undefined" && window.innerWidth >= 768) {
                scheduleSidebarOpen();
              }
            }}
            aria-label={sidebarOpen || sidebarPinned ? "Ocultar menu de navegação" : "Abrir menu de navegação"}
            aria-expanded={sidebarOpen || sidebarPinned}
            title="Clique ou passe o mouse na borda esquerda para abrir o menu"
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
              sidebarOpen || sidebarPinned
                ? "bg-blue-500 ring-2 ring-blue-400/40"
                : "bg-blue-600 hover:bg-blue-500"
            }`}
          >
            <GraduationCap size={16} className="text-white" />
          </button>
          <span className="sm:hidden text-xs font-medium text-white tracking-tight truncate">
            {currentTabMeta?.label || "Banco"}
          </span>
          <div className="hidden sm:flex items-baseline gap-2 min-w-0">
            <h1 className="text-sm font-medium text-white tracking-tight leading-none whitespace-nowrap">
              Banco <span className="text-blue-400">de Questões</span>
            </h1>
            {currentTabMeta && (
              <>
                <span className="text-slate-700 text-xs" aria-hidden="true">·</span>
                <span className="text-[11.5px] font-normal text-slate-400 whitespace-nowrap truncate">
                  {currentTabMeta.label}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Botão Baixar Aplicativo (PWA) */}
          <PWAInstallButton />

          {/* Botão de Destaque Imprimir Simulado na Topbar */}
          <button
            onClick={() => setShowGlobalPrintModal(true)}
            className="flex items-center gap-1.5 sm:gap-2 px-3 min-h-[34px] py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[11.5px] font-medium transition-colors shrink-0 whitespace-nowrap"
          >
            <Printer size={13} />
            <span className="hidden sm:inline">Imprimir Simulado</span>
            <span className="sm:hidden">PDF</span>
          </button>

          <button
            onClick={() => { fetchQuestions(); if (user) { fetchUserAnswers(user.id); fetchUserDifficulties(user.id); } }}
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/[0.03] border border-white/[0.06] text-slate-500 hover:text-blue-400 transition-colors shrink-0"
            title="Atualizar"
          >
            <RefreshCw size={13} className={loadingQuestions ? "animate-spin" : ""} />
          </button>

          {user ? (
            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen((v) => !v);
                  setEditingProfileName(false);
                  setProfileNameDraft(displayName);
                }}
                aria-expanded={accountMenuOpen}
                aria-label="Menu da conta"
                className="flex items-center gap-2 px-2.5 min-h-[34px] py-1 bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] rounded-lg transition-colors"
              >
                <div className="w-5 h-5 rounded-full bg-blue-600/30 flex items-center justify-center shrink-0">
                  <User size={10} className="text-blue-400" />
                </div>
                <span className="hidden sm:inline text-[11.5px] font-normal text-slate-200 max-w-[120px] truncate">
                  {displayName}
                </span>
                <ChevronDown
                  size={12}
                  className={`text-slate-400 transition-transform ${accountMenuOpen ? "rotate-180" : ""}`}
                />
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-[#202020] border border-white/[0.09] rounded-xl shadow-2xl p-2 z-[70]">
                  <div className="px-2.5 py-2 border-b border-white/[0.06] space-y-0.5">
                    {editingProfileName ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={profileNameDraft}
                          onChange={(e) => setProfileNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleSaveProfileName();
                            if (e.key === "Escape") setEditingProfileName(false);
                          }}
                          className="flex-1 min-w-0 bg-[#161616] border border-white/[0.1] rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500/60"
                          placeholder="Seu nome"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveProfileName()}
                          disabled={savingProfileName || !profileNameDraft.trim()}
                          aria-label="Salvar nome"
                          className="w-7 h-7 rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shrink-0 disabled:opacity-40"
                        >
                          {savingProfileName ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-white truncate">
                          {displayName}
                        </span>
                        {isAdmin && (
                          <span className="text-[10px] text-blue-400 font-medium shrink-0">
                            Admin
                          </span>
                        )}
                      </div>
                    )}
                    <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                  </div>

                  <div className="pt-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileNameDraft(displayName);
                        setEditingProfileName(true);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] flex items-center gap-2 transition-colors"
                    >
                      <User size={13} className="text-slate-400" />
                      <span>Alterar nome</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setAuthInitialStep("recovery");
                        setShowAuthModal(true);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] flex items-center gap-2 transition-colors"
                    >
                      <KeyRound size={13} className="text-slate-400" />
                      <span>Definir ou alterar senha</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        openLgpdPrivacyPortal();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] flex items-center gap-2 transition-colors"
                    >
                      <ShieldCheck size={13} className="text-blue-400" />
                      <span>Privacidade e Dados (LGPD)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 flex items-center gap-2 transition-colors"
                    >
                      <LogOut size={13} />
                      <span>Sair da conta</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : isSupabaseConfigured ? (
            <button
              onClick={() => {
                setAuthInitialStep("signin");
                setShowAuthModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 min-h-[34px] py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[11.5px] font-medium transition-colors shrink-0 whitespace-nowrap"
            >
              <Lock size={12} /> Entrar
            </button>
          ) : null}
        </div>
      </nav>

      {/* Drawer de Navegação Mobile */}
      {navMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setNavMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Navegação principal mobile"
            className="relative z-10 w-64 max-w-[84vw] h-full bg-[#14161B] border-r border-white/[0.08] shadow-2xl flex flex-col select-none"
          >
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.07] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center shrink-0">
                  <GraduationCap size={14} className="text-white" />
                </div>
                <span className="text-sm font-semibold text-[#F1F5F9] tracking-tight">
                  Menu
                </span>
              </div>
              <button
                type="button"
                onClick={() => setNavMenuOpen(false)}
                aria-label="Fechar menu"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#9AA5B4] hover:text-white hover:bg-white/[0.07] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
              >
                <X size={16} />
              </button>
            </div>

            <nav className="flex flex-col gap-4 p-3 flex-1 overflow-y-auto no-scrollbar">
              {(
                [
                  {
                    label: "Estudo",
                    ids: ["planejamento", "resolver", "simulados"] as ActiveTab[],
                  },
                  {
                    label: "Biblioteca",
                    ids: ["notion", "cadernos"] as ActiveTab[],
                  },
                  ...(isAdmin
                    ? [
                        {
                          label: "Gestão",
                          ids: ["blocos", "flashcards", "verificador", "admin"] as ActiveTab[],
                        },
                      ]
                    : []),
                ]
              ).map((group, groupIdx) => {
                const items = group.ids
                  .map((id) => navTabs.find((t) => t.id === id))
                  .filter((t): t is NonNullable<typeof t> => Boolean(t));
                if (items.length === 0) return null;

                return (
                  <div
                    key={group.label}
                    className={groupIdx > 0 ? "pt-3 border-t border-white/[0.06] space-y-1" : "space-y-1"}
                  >
                    <p className="px-2.5 pb-1 text-[11px] font-medium text-[#7E8999]">
                      {group.label}
                    </p>
                    {items.map((tab) => {
                      const Icon = tab.icon;
                      const isSelected = effectiveTab === tab.id;
                      const isDisabled = tab.id === "resolver" && !selectedQuestion;

                      return (
                        <Fragment key={tab.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (isDisabled) return;
                              if (!isAdmin && ADMIN_ONLY_TABS.includes(tab.id)) return;
                              setActiveTab(tab.id);
                              setNavMenuOpen(false);
                            }}
                            disabled={isDisabled}
                            aria-current={isSelected ? "page" : undefined}
                            className={`group/item w-full h-9 px-2.5 rounded-lg flex items-center gap-2.5 transition-colors disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                              isSelected
                                ? "bg-[#232730] text-[#F1F5F9] font-medium"
                                : "text-[#A9B4C2] hover:text-[#F1F5F9] hover:bg-white/[0.05]"
                            }`}
                          >
                            <Icon
                              size={15}
                              strokeWidth={1.75}
                              className={`shrink-0 transition-colors ${
                                isSelected
                                  ? "text-blue-400"
                                  : "text-[#7E8999] group-hover/item:text-[#CBD5E1]"
                              }`}
                            />
                            <span className="flex items-center justify-between flex-1 min-w-0">
                              <span className="text-[13px] truncate">{tab.label}</span>
                              {tab.count !== undefined && (
                                <span
                                  className={`ml-2 text-[11px] tabular-nums shrink-0 ${
                                    isSelected ? "text-[#CBD5E1]" : "text-[#7E8999]"
                                  }`}
                                >
                                  {tab.count}
                                </span>
                              )}
                            </span>
                          </button>

                          {tab.id === "planejamento" && (
                            <div className="ml-4 pl-2.5 border-l border-white/[0.08] flex flex-col gap-0.5 my-1">
                              {(
                                [
                                  { id: "bench", label: "Bancada" },
                                  { id: "trail", label: "Trilha" },
                                  { id: "execute", label: "Atividades" },
                                  { id: "timer", label: "Cronômetro" },
                                ] as const
                              ).map((sub) => {
                                const subActive =
                                  effectiveTab === "planejamento" && plannerSubTab === sub.id;
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => {
                                      setActiveTab("planejamento");
                                      setPlannerSubTab(sub.id);
                                      setNavMenuOpen(false);
                                    }}
                                    aria-current={subActive ? "page" : undefined}
                                    className={`h-8 px-2.5 rounded-lg text-left text-xs flex items-center justify-between transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                                      subActive
                                        ? "bg-white/[0.07] text-[#F1F5F9] font-medium"
                                        : "text-[#8E99A8] hover:text-[#F1F5F9] hover:bg-white/[0.04]"
                                    }`}
                                  >
                                    <span className="truncate">{sub.label}</span>
                                    {sub.id === "timer" && activeTimer && (
                                      <span
                                        className={`text-[10px] font-medium shrink-0 ${
                                          activeTimer.isPaused ? "text-amber-300" : "text-emerald-300"
                                        }`}
                                      >
                                        {activeTimer.isPaused ? "Pausa" : "Ativo"}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Workspace Body */}
      <div className="flex flex-1 w-full min-w-0 relative">
        {/* Zona invisível de detecção do mouse na borda esquerda (Desktop) */}
        {!sidebarPinned && !sidebarOpen && (
          <div
            onMouseEnter={scheduleSidebarOpen}
            aria-hidden="true"
            className="hidden md:flex fixed left-0 top-14 bottom-0 w-3 z-40 items-center group cursor-pointer"
          >
            <span className="w-[3px] h-14 rounded-r-full bg-white/[0.10] group-hover:bg-blue-400/60 group-hover:h-20 transition-all duration-150" />
          </div>
        )}

        {/* Barra Lateral Principal (Desktop) — oculta por padrão, abre ao passar o mouse na borda esquerda ou clicar no ícone */}
        <aside
          aria-label="Navegação principal"
          onMouseEnter={() => {
            if (sidebarCloseTimerRef.current) {
              clearTimeout(sidebarCloseTimerRef.current);
              sidebarCloseTimerRef.current = null;
            }
          }}
          onMouseLeave={scheduleSidebarClose}
          className={`hidden md:flex shrink-0 bg-[#14161B]/98 backdrop-blur-md border-r border-white/[0.08] flex-col select-none transition-transform duration-200 ease-out w-[204px] ${
            sidebarPinned
              ? "sticky top-14 h-[calc(100vh-3.5rem)] translate-x-0"
              : `fixed left-0 top-14 h-[calc(100vh-3.5rem)] z-40 shadow-2xl ${
                  sidebarOpen ? "translate-x-0 pointer-events-auto" : "-translate-x-full pointer-events-none"
                }`
          }`}
        >
          <nav className="flex flex-col gap-3 p-2 flex-1 overflow-y-auto no-scrollbar">
            {(
              [
                {
                  label: "Estudo",
                  ids: ["planejamento", "resolver", "simulados"] as ActiveTab[],
                },
                {
                  label: "Biblioteca",
                  ids: ["notion", "cadernos"] as ActiveTab[],
                },
                ...(isAdmin
                  ? [
                      {
                        label: "Gestão",
                        ids: ["blocos", "flashcards", "verificador", "admin"] as ActiveTab[],
                      },
                    ]
                  : []),
              ]
            ).map((group, groupIdx) => {
              const items = group.ids
                .map((id) => navTabs.find((t) => t.id === id))
                .filter((t): t is NonNullable<typeof t> => Boolean(t));
              if (items.length === 0) return null;

              return (
                <div
                  key={group.label}
                  className={
                    groupIdx > 0
                      ? "pt-2.5 border-t border-white/[0.07] space-y-0.5"
                      : "space-y-0.5"
                  }
                >
                  <p className="px-2 pb-1 text-[11px] font-medium text-[#7E8999]">
                    {group.label}
                  </p>

                  {items.map((tab) => {
                    const Icon = tab.icon;
                    const isSelected = effectiveTab === tab.id;
                    const isDisabled = tab.id === "resolver" && !selectedQuestion;

                    return (
                      <Fragment key={tab.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (isDisabled) return;
                            if (!isAdmin && ADMIN_ONLY_TABS.includes(tab.id)) return;
                            setActiveTab(tab.id);
                            if (!sidebarPinned) setSidebarOpen(false);
                          }}
                          disabled={isDisabled}
                          aria-current={isSelected ? "page" : undefined}
                          className={`group/item w-full h-8 rounded-lg flex items-center px-2 gap-2 transition-colors disabled:opacity-35 disabled:cursor-not-allowed shrink-0 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                            isSelected
                              ? "bg-[#232730] text-[#F1F5F9] font-medium"
                              : "text-[#A9B4C2] hover:text-[#F1F5F9] hover:bg-white/[0.05]"
                          }`}
                        >
                          <Icon
                            size={15}
                            strokeWidth={1.75}
                            className={`shrink-0 transition-colors ${
                              isSelected
                                ? "text-blue-400"
                                : "text-[#7E8999] group-hover/item:text-[#CBD5E1]"
                            }`}
                          />
                          <span className="flex items-center justify-between flex-1 min-w-0">
                            <span className="text-[12.5px] truncate">{tab.label}</span>
                            {tab.count !== undefined && (
                              <span
                                className={`ml-1.5 text-[11px] tabular-nums shrink-0 ${
                                  isSelected ? "text-[#CBD5E1]" : "text-[#7E8999]"
                                }`}
                              >
                                {tab.count}
                              </span>
                            )}
                            {tab.badge && (
                              <span className="ml-1.5 text-[10px] font-medium text-blue-400 shrink-0" aria-label="Questão ativa">
                                Ativa
                              </span>
                            )}
                          </span>
                        </button>

                        {tab.id === "planejamento" && (
                          <div className="ml-3.5 pl-2 border-l border-white/[0.08] flex flex-col gap-0.5 my-1">
                            {(
                              [
                                { id: "bench", label: "Bancada" },
                                { id: "trail", label: "Trilha" },
                                { id: "execute", label: "Atividades" },
                                { id: "timer", label: "Cronômetro" },
                              ] as const
                            ).map((sub) => {
                              const subActive =
                                effectiveTab === "planejamento" && plannerSubTab === sub.id;
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveTab("planejamento");
                                    setPlannerSubTab(sub.id);
                                    if (!sidebarPinned) setSidebarOpen(false);
                                  }}
                                  aria-current={subActive ? "page" : undefined}
                                  className={`h-7 px-2 rounded-md text-left text-[11.5px] flex items-center justify-between transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                                    subActive
                                      ? "bg-white/[0.07] text-[#F1F5F9] font-medium"
                                      : "text-[#8E99A8] hover:text-[#F1F5F9] hover:bg-white/[0.04]"
                                  }`}
                                >
                                  <span className="truncate">{sub.label}</span>
                                  {sub.id === "timer" && activeTimer && (
                                    <span
                                      className={`text-[10px] font-medium shrink-0 ${
                                        activeTimer.isPaused ? "text-amber-300" : "text-emerald-300"
                                      }`}
                                    >
                                      {activeTimer.isPaused ? "Pausa" : "Ativo"}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </Fragment>
                    );
                  })}
                </div>
              );
            })}
          </nav>

          <div className="p-2 border-t border-white/[0.07] shrink-0">
            <button
              type="button"
              onClick={() => {
                if (sidebarPinned) {
                  setSidebarPinned(false);
                  setSidebarOpen(false);
                } else {
                  setSidebarPinned(true);
                  setSidebarOpen(true);
                }
              }}
              aria-pressed={sidebarPinned}
              aria-label={sidebarPinned ? "Ocultar automaticamente a barra lateral" : "Fixar barra lateral"}
              title={sidebarPinned ? "Desafixar e ocultar automaticamente" : "Fixar barra lateral aberta"}
              className="w-full h-8 rounded-lg text-[11.5px] text-[#9AA5B4] hover:text-[#F1F5F9] hover:bg-white/[0.06] flex items-center justify-center gap-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
            >
              {sidebarPinned ? (
                <>
                  <ChevronLeft size={14} />
                  <span>Auto-ocultar</span>
                </>
              ) : (
                <>
                  <ChevronRight size={14} />
                  <span>Fixar barra</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0 w-full max-w-none px-2.5 sm:px-4 lg:px-5 py-3 overflow-x-clip">
          {/* ── INÍCIO (oculta) ── */}
          {effectiveTab === "inicio" && (
            <HomeDashboardTab
              userName={displayName}
              isLoggedIn={Boolean(user) || !isSupabaseConfigured}
              isAdmin={isAdmin}
              totalQuestionsCount={questions.length}
              rawAnswerRows={rawAnswerRows}
              studyEntries={studyEntries}
              onOpenAuth={() => {
                setAuthInitialStep("signin");
                setShowAuthModal(true);
              }}
              onGoToQuestoes={() => setActiveTab("cadernos")}
              onGoToPlanner={() => setActiveTab("planejamento")}
              onGoToFlashcards={isAdmin ? () => setActiveTab("flashcards") : undefined}
            />
          )}

          {/* ── PLANO DE ESTUDOS ── */}
          {effectiveTab === "planejamento" && (
            <StudyPlannerTab
              userId={plannerUserKey}
              activeSubTab={plannerSubTab}
              onSubTabChange={setPlannerSubTab}
              entries={studyEntries}
              cycleConfig={cycleConfig}
              loading={loadingStudyEntries}
              activeTimer={activeTimer}
              pendingCompletion={pendingCompletion}
              onStartIntelligentTimer={handleStartIntelligentTimer}
              onLinkActiveTimer={handleLinkActiveTimerToActivity}
              onSwitchTimerTopic={handleSwitchTimerTopic}
              onAddTimerTopic={handleAddTimerTopic}
              onRemoveTimerTopic={handleRemoveTimerTopic}
              onPauseTimer={handlePauseStudyTimer}
              onResumeTimer={handleResumeStudyTimer}
              onAdvancePomodoroPhase={handleAdvancePomodoroPhase}
              onResetCurrentPhase={handleResetCurrentPhase}
              onRequestCompleteTimer={handleRequestCompleteTimer}
              onCancelTimer={handleCancelStudyTimer}
              onToggleTimerSound={handleToggleTimerSound}
              onUpdateTimerSettings={handleUpdateTimerSettings}
              timerSyncError={timerSyncError}
              onClearTimerSyncError={() => setTimerSyncError(null)}
              onLinkPendingToExistingEntry={handleLinkPendingToExistingEntry}
              onCreateEntryFromPendingSession={handleCreateEntryFromPendingSession}
              onDismissPendingCompletion={handleDismissPendingCompletion}
              onCreateEntry={handleCreateStudyEntry}
              onUpdateEntry={handleUpdateStudyEntry}
              onChangeStatus={handleChangeStudyStatus}
              onLogManualSession={handleLogManualStudySession}
              onDeleteEntry={handleDeleteStudyEntry}
              onSaveCycleConfig={handleSaveCycleConfig}
              sharedBundle={{
                disciplines: plannerDisciplines,
                plans: plannerPlans,
                activePlanId: plannerActivePlanId,
                activities: plannerActivities,
                questionLogs,
              }}
              onSharedBundleChange={handleSharedPlannerBundleChange}
              loadError={plannerLoadError}
              onClearLoadError={() => setPlannerLoadError(null)}
            />
          )}

          {/* ── RESOLVER ── */}
          {effectiveTab === "resolver" && selectedQuestion && activeResolverQuestion && (
            <div className="w-full max-w-[1750px] min-w-0 mx-auto px-0 sm:px-4">
              <div className="w-full min-w-0 flex flex-col">
                <QuestionResolver
                  question={activeResolverQuestion}
                  questionIndex={resolverIndex}
                  totalQuestions={resolverQueue.length}
                  resolverQueue={resolverQueue}
                  userAnswers={userAnswers}
                  onSelectQuestion={setResolverIndex}
                  stats={userAnswers[activeResolverQuestionId]}
                  isDuvida={duvidas.has(activeResolverQuestionId)}
                  onToggleDuvida={handleToggleDuvida}
                  userDifficulty={userDifficulties.get(activeResolverQuestionId)}
                  onChangeDifficulty={handleChangeUserDifficulty}
                  onAnswer={handleAnswer}
                  onClassifyAttempt={handleClassifyAttempt}
                  onNext={handleNext}
                  onPrev={handlePrev}
                  onBackToBank={handleBackFromResolver}
                  isSaving={isSaving}
                  provasDisponiveis={provasDisponiveis}
                  isAdmin={isAdmin}
                  onEditQuestion={handleEditFromResolver}
                  onToggleAjuste={handleToggleAjusteQuestion}
                  onSelectProva={handleSelectProvaFromResolver}
                />
              </div>
            </div>
          )}



          {/* ── SIMULADOS ── */}
          {effectiveTab === "simulados" && (
            <SimuladosTab
              questions={personalizedQuestions}
              userAnswers={userAnswers}
              selectedSimuladoKey={selectedSimulado}
              onSelectSimuladoKey={setSelectedSimulado}
              config={simuladosConfig}
              onStartSimulado={(orderedQuestions, startIdx) => {
                if (!user) { setShowAuthModal(true); return; }
                if (orderedQuestions.length === 0) return;
                const safeIdx = Math.max(0, Math.min(startIdx, orderedQuestions.length - 1));
                setSimuladoFocus({ questions: orderedQuestions, initialIndex: safeIdx });
              }}
              onOpenDesempenho={(orderedQuestions) => {
                if (orderedQuestions.length === 0) return;
                setResolverQueue(orderedQuestions);
                setResolverIndex(0);
                setSelectedQuestion(orderedQuestions[0]);
                setActiveTab("resolver");
              }}
            />
          )}

          {/* ── FIXAÇÃO (oculta) ── */}
          {effectiveTab === "fixacao" && (
            <div>
              <FixationDashboardView />
            </div>
          )}

          {/* ── NOTION QUESTION ── */}
          {effectiveTab === "notion" && (
            <div>
              <NotionQuestionTab user={user} onRequireAuth={handleShowAuthModal} />
            </div>
          )}



          {/* ── EDITOR DE BLOCOS ESTILO NOTION (ADMIN APENAS) ── */}
          {effectiveTab === "blocos" && isAdmin && (
            <div className="w-full max-w-[1680px] mx-auto">
              <BlocosEditorTab />
            </div>
          )}

          {/* ── FLASHCARDS 3D (ADMIN APENAS) ── */}
          {effectiveTab === "flashcards" && isAdmin && (
            <div className="w-full max-w-[1600px] mx-auto">
              <FlashcardsView />
            </div>
          )}

          {/* ── CADERNOS ── */}
          {effectiveTab === "cadernos" && (
            <div>
              {loadingQuestions ? (
                <div className="flex flex-col items-center justify-center py-32 gap-6">
                  <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
                  <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-700">
                    Carregando Cadernos...
                  </p>
                </div>
              ) : (
                <CadernosTab
                  questions={questions}
                  userAnswers={userAnswers}
                  duvidas={duvidas}
                  initialOrgNodes={orgNodes}
                  onOrgNodesChanged={setOrgNodes}
                  onSelectQuestion={handleSelectQuestionForCadernos}
                  onAnswer={handleAnswer}
                  onClassifyAttempt={handleClassifyAttempt}
                  onToggleDuvida={handleToggleDuvida}
                  user={user}
                  userId={user?.id}
                  userDifficulties={userDifficulties}
                  onChangeUserDifficulty={handleChangeUserDifficulty}
                  onShowAuth={handleShowAuthModal}
                  onRefreshQuestions={handleRefreshQuestionsSilent}
                  onPatchQuestionsLocal={handlePatchQuestionsLocal}
                  onRemoveQuestionsLocal={handleRemoveQuestionsLocal}
                  isAdmin={isAdmin}
                />
              )}
            </div>
          )}

          {/* ── VERIFICADOR / CONFRONTAR IDS (ADMIN APENAS) ── */}
          {effectiveTab === "verificador" && isAdmin && (
            <div className="w-full max-w-6xl mx-auto">
              <VerificadorIDsTab
                questions={questions}
                isAdmin={isAdmin}
                onSelectQuestion={(q) => {
                  setSelectedQuestion(q);
                  setResolverQueue([q]);
                  setResolverIndex(0);
                  setActiveTab("resolver");
                }}
                onEditQuestion={handleEditQuestionFromChild}
                onRefreshQuestions={handleRefreshQuestionsSilent}
              />
            </div>
          )}

          {/* ── PAINEL ADMIN (ADMIN APENAS) ── */}
          {effectiveTab === "admin" && isAdmin && (
            <div className="w-full max-w-[1680px] mx-auto">
              <AdminManagerTab
                questions={questions}
                orgNodes={orgNodes}
                simuladosConfig={simuladosConfig}
                onSaveSimuladosConfig={handleSaveSimuladosConfig}
                onRefreshQuestions={handleRefreshQuestionsSilent}
                onPatchQuestionsLocal={handlePatchQuestionsLocal}
                onRemoveQuestionsLocal={handleRemoveQuestionsLocal}
                onEditQuestion={handleEditQuestionFromChild}
                onOpenResolver={handleOpenResolverFromAdmin}
                onOpenSimuladoInLibrary={handleOpenSimuladoInLibrary}
              />
            </div>
          )}
          {/* ── RODAPÉ DISCRETO DE CONFORMIDADE LGPD ── */}
          <footer className="mt-10 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
            <span>SimuladosBB · Plataforma de Estudos</span>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/privacidade" className="hover:text-slate-300 transition-colors">
                Política de Privacidade
              </Link>
              <Link href="/termos" className="hover:text-slate-300 transition-colors">
                Termos de Uso
              </Link>
              <button
                type="button"
                onClick={() => openLgpdPrivacyPortal()}
                className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300 transition-colors"
              >
                <ShieldCheck size={12} />
                <span>Direitos LGPD</span>
              </button>
            </div>
          </footer>
      </main>
      </div>

      <AuthModal
        isOpen={showAuthModal}
        initialStep={authInitialStep}
        onClose={() => {
          setShowAuthModal(false);
          setAuthInitialStep("signin");
        }}
        onAuthSuccess={handleAuthSuccess}
      />

      <PrintSimuladoModal
        isOpen={showGlobalPrintModal}
        onClose={() => setShowGlobalPrintModal(false)}
        questions={questions}
        title="SIMULADO BANCO DE QUESTÕES"
        subTitle="Estação de Treinamento — Todas as Questões"
      />

      {editingQuestion && (
        <ModalEditarQuestao
          isOpen={!!editingQuestion}
          onClose={() => setEditingQuestion(null)}
          questao={editingQuestion}
          orgNodes={orgNodes}
          onSuccess={(updated) => {
            setQuestions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
            setResolverQueue((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
            setSelectedQuestion((prev) => (prev && prev.id === updated.id ? updated : prev));
            void fetchQuestions(true);
          }}
        />
      )}
      <FloatingQuestionCounter
        disciplines={plannerDisciplines}
        questionLogs={questionLogs}
        questionSessions={questionSessions}
        activeTimer={activeTimer}
        viewMode={counterViewMode}
        onChangeViewMode={setCounterViewMode}
        todayKey={todayDateKey}
        onLogQuestion={handleLogCounterQuestion}
        onDeleteLog={handleDeleteCounterLog}
        onClearActiveLogs={handleClearCounterLogs}
        onSaveSession={handleSaveCounterSession}
        onDeleteSession={handleDeleteCounterSession}
        onNotice={showAnswerNotice}
      />

      {answerNotice && (
        <div
          role="status"
          className={`fixed bottom-16 right-4 z-[120] max-w-md px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl flex items-center gap-2.5 ${
            answerNotice.tone === "success"
              ? "bg-[#1a241f] border-emerald-500/40 text-emerald-200"
              : answerNotice.tone === "warning"
              ? "bg-[#262116] border-amber-500/40 text-amber-200"
              : "bg-[#2a171b] border-rose-500/40 text-rose-200"
          }`}
        >
          <span className="flex-1 leading-relaxed">{answerNotice.text}</span>
          <button
            type="button"
            onClick={() => setAnswerNotice(null)}
            aria-label="Fechar aviso"
            className="text-white/60 hover:text-white shrink-0"
          >
            <X size={13} />
          </button>
        </div>
      )}
      {simuladoFocus && (
        <SimuladoFocusView
          questions={simuladoFocus.questions}
          initialIndex={simuladoFocus.initialIndex}
          onAnswer={handleAnswer}
          onExit={() => setSimuladoFocus(null)}
          onOpenQuestionInStudy={(qs, idx) => {
            setResolverQueue(qs);
            setResolverIndex(idx);
            setSelectedQuestion(qs[idx]);
            setSimuladoFocus(null);
            setActiveTab("resolver");
          }}
        />
      )}
    </div>
  );
}
