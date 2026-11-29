"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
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
  RotateCcw,
  Flame,
  Printer,
  Target,
  ClipboardList,
  BookMarked,
  CheckCheck,
  LampDesk,
  RotateCw,
  SlidersHorizontal,
  FolderTree,
  Pin,
  PinOff,
  PanelLeft,
} from "lucide-react";
import { supabase, supabasePublic } from "../../lib/supabase";
import { AuthModal } from "../../components/AuthModal";
import QuestionsTable, { BancoQuestion } from "../../components/banco/QuestionsTable";
import QuestionResolver from "../../components/banco/QuestionResolver";
import FixationDashboardView from "../../components/fixacao/FixationDashboardView";
import { PrintSimuladoModal } from "../../components/banco/PrintSimuladoModal";
import NotionQuestionTab from "../../components/banco/NotionQuestionTab";
import CadernosTab from "../../components/banco/CadernosTab";
import { ModalEditarQuestao } from "../../components/banco/ModalEditarQuestao";
import VerificadorIDsTab from "../../components/banco/VerificadorIDsTab";
import StudyCorner3DTab from "../../components/banco/StudyCorner3DTab";
import FlashcardsView from "../../components/flashcards/FlashcardsView";
import SimuladosTab from "../../components/banco/SimuladosTab";
import AdminManagerTab from "../../components/banco/AdminManagerTab";
import {
  DEFAULT_SIMULADOS_CONFIG,
  SIMULADOS_CONFIG_STORAGE_KEY,
  normalizeSimuladosConfig,
  type SimuladosConfig,
} from "../../lib/simuladosConfig";
import { normalizarQuestao, sortQuestoesByOrdem, isQuestaoAnulada } from "../../lib/questionService";
import { PWAInstallButton } from "../../components/PWAInstallButton";

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────

/** O que sabemos sobre as respostas de um usuário para uma questão */
export interface QuestionStats {
  lastAnswer: string;          // última letra escolhida (A-E)
  isCorrect: boolean;          // se a última foi correta
  totalAttempts: number;       // total de tentativas
  errorCount: number;          // quantas vezes errou
  correctCount: number;        // quantas vezes acertou
  timestamp: number;           // epoch da última resposta
}

/** Mapa questao_id → stats (derivado do histórico completo) */
type UserAnswers = Record<string, QuestionStats>;

type ActiveTab = "banco" | "resolver" | "simulados" | "fixacao" | "notion" | "flashcards" | "cadernos" | "verificador" | "admin";

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────
/** Agrupa as linhas brutas do historico_respostas em stats por questão */
function buildStatsMap(rows: any[]): UserAnswers {
  const map: Record<string, {
    rows: { correto: string; resposta_usuario: string; data: string; horario: string }[];
  }> = {};

  for (const row of rows) {
    const key = String(row.questao_id);
    if (!map[key]) map[key] = { rows: [] };
    map[key].rows.push(row);
  }

  const result: UserAnswers = {};
  for (const [qid, { rows: qrows }] of Object.entries(map)) {
    // Ordena por data+hora de forma robusta para pegar a última
    const sorted = [...qrows].sort((a, b) => {
      const dateAStr = a.data && a.horario ? `${a.data}T${a.horario}` : a.data || "";
      const dateBStr = b.data && b.horario ? `${b.data}T${b.horario}` : b.data || "";
      const da = dateAStr ? new Date(dateAStr).getTime() : 0;
      const db = dateBStr ? new Date(dateBStr).getTime() : 0;
      return da - db;
    });
    const last = sorted[sorted.length - 1];
    const dateStr = last.data && last.horario ? `${last.data}T${last.horario}` : last.data || "";
    const parsedTime = dateStr ? new Date(dateStr).getTime() : Date.now();
    const errorCount  = qrows.filter(r => r.correto === "Não").length;
    const correctCount = qrows.filter(r => r.correto === "Sim").length;

    result[qid] = {
      lastAnswer: last.resposta_usuario,
      isCorrect: last.correto === "Sim",
      totalAttempts: qrows.length,
      errorCount,
      correctCount,
      timestamp: parsedTime,
    };
  }
  return result;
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
  const [showGlobalPrintModal, setShowGlobalPrintModal] = useState(false);

  // Data
  const [questions, setQuestions]   = useState<BancoQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [userAnswers, setUserAnswers] = useState<UserAnswers>({});
  const [duvidas, setDuvidas] = useState<Set<string>>(new Set());
  const [userDifficulties, setUserDifficulties] = useState<Map<string, string>>(new Map());

  // UI
  const [activeTab, setActiveTab]   = useState<ActiveTab>("simulados");
  const [selectedQuestion, setSelectedQuestion] = useState<BancoQuestion | null>(null);
  const [resolverQueue, setResolverQueue] = useState<BancoQuestion[]>([]);
  const [resolverIndex, setResolverIndex] = useState(0);
  // Última lista filtrada pela tabela do Banco — usada como fila quando o usuário entra no resolver via filtro
  const [filteredQuestions, setFilteredQuestions] = useState<BancoQuestion[]>([]);
  const [isSaving, setIsSaving]     = useState(false);
  const [selectedSimulado, setSelectedSimulado] = useState<string | null>(null);
  const [isAdmin, setIsAdmin]       = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<BancoQuestion | null>(null);
  const [orgNodes, setOrgNodes]     = useState<any[]>([]);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [simuladosConfig, setSimuladosConfig] = useState<SimuladosConfig>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(SIMULADOS_CONFIG_STORAGE_KEY);
        if (raw) return normalizeSimuladosConfig(JSON.parse(raw));
      } catch {
        // ignore storage errors
      }
    }
    return DEFAULT_SIMULADOS_CONFIG;
  });

  useEffect(() => {
    let cancelled = false;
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
      await fetch("/api/simulados-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(normalized),
      });
    } catch (err) {
      console.error("Erro ao salvar configurações de simulados:", err);
    }
  }, []);

  const fetchOrgNodes = useCallback(async () => {
    try {
      const { data } = await supabase
        .from("organizacao_nos")
        .select("*")
        .order("ordem", { ascending: true });
      if (data) setOrgNodes(data);
    } catch (err) {
      console.error("Erro ao carregar nós de organização:", err);
    }
  }, []);

  useEffect(() => {
    fetchOrgNodes();
  }, [fetchOrgNodes]);

  useEffect(() => {
    if (!user?.email) { setIsAdmin(false); return; }
    (async () => {
      try {
        const { data } = await supabase.from("notion_blocks_admins")
          .select("email")
          .ilike("email", user.email)
          .maybeSingle();
        setIsAdmin(!!data);
      } catch (e) {
        setIsAdmin(false);
      }
    })();
  }, [user?.email]);

  // ── Auth ──────────────────────────────────
  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        setUser(session?.user ?? null);
        setLoadingUser(false);
      })
      .catch(() => {
        setUser(null);
        setLoadingUser(false);
      });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  // ── Fetch questions ───────────────────────
  const fetchQuestions = useCallback(async (silent = false) => {
    if (!silent) setLoadingQuestions(true);
    try {
      // Usa supabasePublic (sem JWT do usuário) para não ser bloqueado pela RLS
      const { data, error } = await supabasePublic
        .from("questoes")
        .select("*")
        .order("id", { ascending: true });
      if (error) throw error;

      const normalized: BancoQuestion[] = (data || []).map(normalizarQuestao);
      const byId = new Map(normalized.map((q) => [String(q.id), q]));
      setQuestions(normalized);
      setResolverQueue((prev) =>
        prev.length === 0 ? normalized : prev.map((item) => byId.get(String(item.id)) ?? item)
      );
      setSelectedQuestion((prev) => (prev ? (byId.get(String(prev.id)) ?? prev) : null));
    } catch (err: any) {
      console.error("Erro ao carregar questões:", err.message);
    } finally {
      if (!silent) setLoadingQuestions(false);
    }
  }, []);

  // ── Fetch histórico do usuário ────────────
  const fetchUserAnswers = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("historico_respostas")
        .select("questao_id, resposta_usuario, correto, data, horario, status")
        .eq("User", userId);          // coluna "User" conforme screenshot

      if (error) throw error;
      setUserAnswers(buildStatsMap(data || []));
    } catch (err: any) {
      console.error("Erro ao carregar histórico:", err.message);
    }
  }, []);

  // ── Fetch dúvidas do usuário ───────────────
  const fetchDuvidas = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("duvidas")
        .select("questao_id")
        .eq("user_id", userId);
      if (error) throw error;
      setDuvidas(new Set((data || []).map((r: any) => String(r.questao_id))));
    } catch (err: any) {
      console.error("Erro ao carregar dúvidas:", err.message);
    }
  }, []);

  // ── Toggle dúvida (estritamente por usuário na tabela pública `duvidas`) ────
  const handleToggleDuvida = useCallback(async (questaoId: any) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    const key = String(questaoId);
    const numId = Number(questaoId);
    const isMarked = duvidas.has(key);

    // Atualização otimista na interface do usuário
    setDuvidas(prev => {
      const next = new Set(prev);
      if (isMarked) next.delete(key); else next.add(key);
      return next;
    });

    try {
      if (isMarked) {
        // Remove da tabela `duvidas` do usuário logado
        let res = await supabase.from("duvidas").delete().eq("user_id", user.id).eq("questao_id", key);
        if (res.error && !isNaN(numId)) {
          await supabase.from("duvidas").delete().eq("user_id", user.id).eq("questao_id", numId);
        }
      } else {
        // Insere na tabela `duvidas` do usuário logado
        const payloadId = !isNaN(numId) ? numId : key;
        const res = await supabase.from("duvidas").insert({ user_id: user.id, questao_id: payloadId });
        if (res.error) {
          // Fallback se a coluna for do tipo text
          await supabase.from("duvidas").insert({ user_id: user.id, questao_id: key });
        }
      }
    } catch (err: any) {
      console.error("Erro ao salvar dúvida do usuário:", err.message);
      // Reverte em caso de erro
      setDuvidas(prev => {
        const next = new Set(prev);
        if (isMarked) next.add(key); else next.delete(key);
        return next;
      });
    }
  }, [user, duvidas]);

  // ── Fetch dificuldades pessoais do usuário (questao_classificacoes) ─────────
  const fetchUserDifficulties = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from("questao_classificacoes")
        .select("questao_id, classificacao")
        .eq("user_id", userId);
      if (error) throw error;
      setUserDifficulties(
        new Map((data || []).map((r: any) => [String(r.questao_id), String(r.classificacao)]))
      );
    } catch (err: any) {
      console.error("Erro ao carregar dificuldades do usuário:", err?.message || err);
    }
  }, []);

  // ── Definir/limpar dificuldade exclusivamente para o usuário logado ──────────
  const handleChangeUserDifficulty = useCallback(
    async (question: BancoQuestion, difficulty: string | null) => {
      if (!user?.id) {
        setShowAuthModal(true);
        return;
      }
      const qid = String(question.id);
      const prevValue = userDifficulties.get(qid);

      setUserDifficulties((prev) => {
        const next = new Map(prev);
        if (difficulty) next.set(qid, difficulty);
        else next.delete(qid);
        return next;
      });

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
    if (user) {
      fetchUserAnswers(user.id);
      fetchDuvidas(user.id);
      fetchUserDifficulties(user.id);
    } else {
      setUserAnswers({});
      setDuvidas(new Set());
      setUserDifficulties(new Map());
    }
  }, [user, fetchUserAnswers, fetchDuvidas, fetchUserDifficulties]);

  // ── Selecionar questão ────────────────────
  const handleFilteredQuestionsChange = useCallback((filtered: BancoQuestion[]) => {
    setFilteredQuestions(prev => {
      if (
        prev.length === filtered.length &&
        prev[0]?.id === filtered[0]?.id &&
        prev[prev.length - 1]?.id === filtered[filtered.length - 1]?.id
      ) {
        return prev;
      }
      return filtered;
    });
    setResolverQueue(prev => {
      if (
        prev.length === filtered.length &&
        prev[0]?.id === filtered[0]?.id &&
        prev[prev.length - 1]?.id === filtered[filtered.length - 1]?.id
      ) {
        return prev;
      }
      return filtered;
    });
  }, []);

  const handleSelectQuestion = (q: BancoQuestion, filteredList?: BancoQuestion[]) => {
    if (!user) { setShowAuthModal(true); return; }
    // Prioridade: filteredList passada pelo clique > filteredQuestions do filtro ativo > resolverQueue > todas as questões
    const queueToUse = (filteredList && filteredList.length > 0)
      ? filteredList
      : (filteredQuestions.length > 0 ? filteredQuestions : (resolverQueue.length > 0 ? resolverQueue : questions));
    setResolverQueue(queueToUse);
    const idx = queueToUse.findIndex(x => x.id === q.id);
    setResolverIndex(idx >= 0 ? idx : 0);
    setSelectedQuestion(q);
    setActiveTab("resolver");
  };

  const handleGenerateTest = (qs: BancoQuestion[]) => {
    if (!user) { setShowAuthModal(true); return; }
    if (qs.length === 0) return;
    setResolverQueue(qs);
    setResolverIndex(0);
    setSelectedQuestion(qs[0]);
    setActiveTab("resolver");
  };

  // ── Salvar resposta no historico_respostas ─
  const handleAnswer = async (questionId: any, answer: string, isCorrect: boolean) => {
    if (!user) return;
    const targetQ =
      questions.find((item) => String(item.id) === String(questionId)) ?? selectedQuestion;
    if (isQuestaoAnulada(targetQ)) return;
    setIsSaving(true);
    const now   = new Date();
    const date  = now.toISOString().slice(0, 10);          // "2026-07-19"
    const time  = now.toTimeString().slice(0, 8);          // "14:13:00"

    try {
      const { error } = await supabase.from("historico_respostas").insert({
        questao_id:       questionId,
        resposta_usuario: answer,
        correto:          isCorrect ? "Sim" : "Não",
        data:             date,
        horario:          time,
        status:           isCorrect ? "Acertei" : "Errei",
        User:             user.id,
      });
      if (error) throw error;

      // Atualiza estado local imediatamente (sem re-fetch)
      setUserAnswers(prev => {
        const existing = prev[String(questionId)];
        const errorCount   = (existing?.errorCount   ?? 0) + (isCorrect ? 0 : 1);
        const correctCount = (existing?.correctCount  ?? 0) + (isCorrect ? 1 : 0);
        return {
          ...prev,
          [String(questionId)]: {
            lastAnswer:   answer,
            isCorrect,
            totalAttempts: (existing?.totalAttempts ?? 0) + 1,
            errorCount,
            correctCount,
            timestamp:    Date.now(),
          },
        };
      });
    } catch (err: any) {
      console.error("Erro ao salvar resposta:", err.message);
    } finally {
      setIsSaving(false);
    }
  };

  // ── Navegação no resolver ─────────────────
  const handleNext = () => {
    if (resolverIndex < resolverQueue.length - 1) {
      const n = resolverIndex + 1;
      setResolverIndex(n);
      setSelectedQuestion(resolverQueue[n]);
    }
  };
  const handlePrev = () => {
    if (resolverIndex > 0) {
      const p = resolverIndex - 1;
      setResolverIndex(p);
      setSelectedQuestion(resolverQueue[p]);
    }
  };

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
      setFilteredQuestions(applyPatch);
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
    setFilteredQuestions(keep);
    setResolverQueue(keep);
    setSelectedQuestion((prev) => (prev && removed.has(String(prev.id)) ? null : prev));
  }, []);

  const handleShowAuthModal = useCallback(() => setShowAuthModal(true), []);
  const handleEditQuestionFromChild = useCallback((q: BancoQuestion) => setEditingQuestion(q), []);

  const handleSelectQuestionForCadernos = useCallback(
    (q: BancoQuestion, queue: BancoQuestion[]) => {
      if (!user) {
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
      if (!user) {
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
    if (mode === "otp") return supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
    return supabase.auth.signInWithPassword({ email, password: password || "" });
  };

  const displayName = user?.user_metadata?.display_name || user?.email?.split("@")[0] || "Usuário";

  // QuestionsTable usa { isCorrect, answer, timestamp } — extraímos da última resposta
  const tableAnswers: Record<string, { isCorrect: boolean; answer: string; timestamp: number }> =
    useMemo(
      () =>
        Object.fromEntries(
          Object.entries(userAnswers).map(([k, v]) => [
            k,
            { isCorrect: v.isCorrect, answer: v.lastAnswer, timestamp: v.timestamp },
          ])
        ),
      [userAnswers]
    );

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

  const ADMIN_ONLY_TABS: ActiveTab[] = ["notion", "flashcards", "cadernos", "verificador", "admin"];
  const effectiveTab: ActiveTab =
    !isAdmin && ADMIN_ONLY_TABS.includes(activeTab) ? "simulados" : activeTab;

  const isSidebarOpen = sidebarPinned || sidebarHovered;

  const navTabs = useMemo(
    () => [
      { id: "resolver" as ActiveTab, icon: Layers, label: "Questão Ativa", badge: selectedQuestion ? "●" : null },
      { id: "simulados" as ActiveTab, icon: ClipboardList, label: "Simulados", count: provasDisponiveis.length },
      ...(isAdmin
        ? [
            { id: "notion" as ActiveTab, icon: BookMarked, label: "Notion Question" },
            { id: "flashcards" as ActiveTab, icon: RotateCw, label: "Flashcards 3D" },
            { id: "cadernos" as ActiveTab, icon: FolderTree, label: "Cadernos" },
            { id: "verificador" as ActiveTab, icon: CheckCheck, label: "Confrontar IDs" },
            { id: "admin" as ActiveTab, icon: SlidersHorizontal, label: "Admin" },
          ]
        : []),
    ],
    [isAdmin, provasDisponiveis.length, selectedQuestion]
  );

  // ──────────────────────────────────────────────
  // Render
  // ──────────────────────────────────────────────
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#191919] text-slate-200 font-sans flex flex-col">

      {/* Navbar */}
      <nav className="sticky top-0 z-50 h-14 border-b border-white/[0.06] bg-[#191919]/95 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 w-full">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 bg-blue-600 rounded-xl flex items-center justify-center shrink-0">
            <GraduationCap size={16} className="text-white" />
          </div>
          <span className="sm:hidden text-xs font-medium text-white tracking-tight truncate">
            Banco
          </span>
          <div className="hidden sm:flex items-baseline gap-2 min-w-0">
            <h1 className="text-sm font-medium text-white tracking-tight leading-none whitespace-nowrap">
              Banco <span className="text-blue-400">de Questões</span>
            </h1>
            <span className="text-slate-700 text-xs" aria-hidden="true">·</span>
            <span className="text-[11px] font-normal text-slate-500 whitespace-nowrap">
              Estação de Treinamento
            </span>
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
            <div className="flex items-center gap-2 px-2.5 min-h-[34px] py-1 bg-white/[0.03] border border-white/[0.06] rounded-lg">
              <div className="w-5 h-5 rounded-full bg-blue-600/30 flex items-center justify-center shrink-0">
                <User size={10} className="text-blue-400" />
              </div>
              <span className="hidden sm:inline text-[11.5px] font-normal text-slate-300 max-w-[120px] truncate">{displayName}</span>
            </div>
          ) : (
            <button
              onClick={() => setShowAuthModal(true)}
              className="flex items-center gap-1.5 px-3.5 min-h-[34px] py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11.5px] font-medium transition-colors shrink-0 whitespace-nowrap"
            >
              <Lock size={12} /> Entrar
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Tab Strip (touch devices < md) */}
      <div className="md:hidden sticky top-14 z-40 border-b border-white/[0.06] bg-[#191919]/95 backdrop-blur-md px-2.5">
        <div className="flex items-center gap-1 w-full overflow-x-auto py-1.5 no-scrollbar">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isSelected = effectiveTab === tab.id;
            const isDisabled = tab.id === "resolver" && !selectedQuestion;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  if (isDisabled) return;
                  if (!isAdmin && ADMIN_ONLY_TABS.includes(tab.id)) return;
                  setActiveTab(tab.id);
                }}
                disabled={isDisabled}
                className={`relative px-2.5 py-1.5 rounded-lg text-[11.5px] font-normal flex items-center gap-1.5 transition-colors disabled:opacity-35 disabled:cursor-not-allowed shrink-0 whitespace-nowrap ${
                  isSelected
                    ? "bg-blue-500/15 text-blue-300 border border-blue-400/25"
                    : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <Icon size={13} className={isSelected ? "text-blue-400" : "text-slate-500"} />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="text-[10px] text-slate-500 tabular-nums">{tab.count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Workspace Body: Desktop Hover-Expandable Icon Rail + Main Content */}
      <div className="flex flex-1 w-full min-w-0 relative">
        {/* Desktop Sidebar Rail Placeholder (reserves compact icon width or pinned width) */}
        <div
          className={`hidden md:block shrink-0 transition-[width] duration-200 ease-out ${
            sidebarPinned ? "w-[224px]" : "w-[58px]"
          }`}
          aria-hidden="true"
        />

        {/* Desktop Fixed Icon-Only Rail (expands smoothly on mouse hover) */}
        <aside
          onMouseEnter={() => setSidebarHovered(true)}
          onMouseLeave={() => setSidebarHovered(false)}
          aria-label="Navegação principal"
          className={`hidden md:flex fixed top-14 left-0 bottom-0 z-40 flex-col border-r border-white/[0.06] bg-[#161616]/95 backdrop-blur-xl transition-[width,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden select-none ${
            isSidebarOpen
              ? "w-[224px] shadow-[16px_0_40px_rgba(0,0,0,0.6)]"
              : "w-[58px]"
          }`}
        >
          {/* Header da Barra Lateral */}
          <div className="h-10 px-3 flex items-center justify-between border-b border-white/[0.05] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 flex items-center justify-center shrink-0 text-slate-500">
                <PanelLeft size={14} />
              </div>
              <span
                className={`text-[11px] font-medium text-slate-400 tracking-wide whitespace-nowrap transition-opacity duration-150 ${
                  isSidebarOpen ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                Navegação
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSidebarPinned((v) => !v)}
              title={sidebarPinned ? "Recolher automaticamente" : "Fixar barra lateral aberta"}
              className={`w-6 h-6 rounded-md flex items-center justify-center transition-all shrink-0 ${
                isSidebarOpen ? "opacity-100" : "opacity-0 pointer-events-none"
              } ${
                sidebarPinned
                  ? "bg-blue-500/20 text-blue-300"
                  : "text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]"
              }`}
            >
              {sidebarPinned ? <PinOff size={12} /> : <Pin size={12} />}
            </button>
          </div>

          {/* Itens de Navegação */}
          <nav className="flex flex-col gap-1 p-2 flex-1 overflow-y-auto overflow-x-hidden no-scrollbar">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = effectiveTab === tab.id;
              const isDisabled = tab.id === "resolver" && !selectedQuestion;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (isDisabled) return;
                    if (!isAdmin && ADMIN_ONLY_TABS.includes(tab.id)) return;
                    setActiveTab(tab.id);
                  }}
                  disabled={isDisabled}
                  title={!isSidebarOpen ? tab.label : undefined}
                  aria-current={isSelected ? "page" : undefined}
                  className={`group/item relative h-10 px-2.5 rounded-xl flex items-center gap-3 transition-colors disabled:opacity-30 disabled:cursor-not-allowed shrink-0 whitespace-nowrap ${
                    isSelected
                      ? "bg-blue-500/15 text-blue-200 border border-blue-400/25"
                      : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] border border-transparent"
                  }`}
                >
                  <span className="relative w-5 h-5 flex items-center justify-center shrink-0">
                    <Icon
                      size={16}
                      className={`transition-colors ${
                        isSelected
                          ? "text-blue-400"
                          : "text-slate-400 group-hover/item:text-slate-100"
                      }`}
                    />
                    {tab.badge && !isSidebarOpen && (
                      <span
                        className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-blue-400"
                        aria-hidden="true"
                      />
                    )}
                  </span>

                  <span
                    className={`flex items-center justify-between flex-1 min-w-0 transition-opacity duration-150 ${
                      isSidebarOpen ? "opacity-100" : "opacity-0 pointer-events-none"
                    }`}
                  >
                    <span className="text-[12.5px] font-normal truncate">
                      {tab.label}
                    </span>
                    {tab.count !== undefined && (
                      <span
                        className={`ml-2 text-[10.5px] tabular-nums shrink-0 ${
                          isSelected ? "text-blue-300" : "text-slate-500"
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                    {tab.badge && (
                      <span className="ml-2 text-[9px] text-blue-400 shrink-0">
                        {tab.badge}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0 w-full max-w-[1860px] mx-auto px-2.5 sm:px-6 lg:px-8 py-3 sm:py-5 overflow-x-clip">
          {/* ── BANCO ── */}
          {effectiveTab === "banco" && (
            <div>
              {loadingQuestions || loadingUser ? (
                <div className="flex flex-col items-center justify-center py-32 gap-6">
                  <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
                  <p className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-700">
                    Carregando Banco de Questões...
                  </p>
                </div>
              ) : (
                <>
                  {/* Banner suave para usuário não logado */}
                  {!user && (
                    <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-600/10 border border-blue-500/20">
                      <div className="flex items-center gap-2.5">
                        <Lock size={14} className="text-blue-400 shrink-0" />
                        <p className="text-[11px] text-slate-400">
                          Faça login para salvar seu progresso e ver seu histórico de respostas.
                        </p>
                      </div>
                      <button
                        onClick={() => setShowAuthModal(true)}
                        className="shrink-0 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-black text-[10px] uppercase tracking-widest transition-colors"
                      >
                        Entrar
                      </button>
                    </div>
                  )}
                  <QuestionsTable
                    questions={personalizedQuestions}
                    userAnswers={tableAnswers}
                    duvidas={duvidas}
                    userDifficulties={userDifficulties}
                    onChangeUserDifficulty={handleChangeUserDifficulty}
                    onToggleDuvida={handleToggleDuvida}
                    onSelect={handleSelectQuestion}
                    onGenerateTest={handleGenerateTest}
                    onFilteredQuestionsChange={handleFilteredQuestionsChange}
                    isAdmin={isAdmin}
                    onRefresh={() => fetchQuestions(true)}
                    onEdit={(q) => setEditingQuestion(q)}
                  />
                </>
              )}
            </div>
          )}

          {/* ── RESOLVER ── */}
          {effectiveTab === "resolver" && selectedQuestion && (
            <div className="w-full max-w-[1750px] min-w-0 mx-auto px-0 sm:px-4">
              <div className="w-full min-w-0 flex flex-col">
                <QuestionResolver
                  question={
                    (() => {
                      const active = resolverQueue[resolverIndex];
                      if (!active) return active;
                      const personal = userDifficulties.get(String(active.id));
                      return personal ? { ...active, dificuldade: personal } : active;
                    })()
                  }
                  questionIndex={resolverIndex}
                  totalQuestions={resolverQueue.length}
                  resolverQueue={resolverQueue}
                  userAnswers={userAnswers}
                  onSelectQuestion={(idx) => setResolverIndex(idx)}
                  stats={userAnswers[String(resolverQueue[resolverIndex]?.id)]}
                  isDuvida={duvidas.has(String(resolverQueue[resolverIndex]?.id))}
                  onToggleDuvida={handleToggleDuvida}
                  userDifficulty={userDifficulties.get(String(resolverQueue[resolverIndex]?.id))}
                  onChangeDifficulty={handleChangeUserDifficulty}
                  onAnswer={handleAnswer}
                  onNext={handleNext}
                  onPrev={handlePrev}
                  onBackToBank={() => setActiveTab("simulados")}
                  isSaving={isSaving}
                  provasDisponiveis={provasDisponiveis}
                  isAdmin={isAdmin}
                  onEditQuestion={(q) => setEditingQuestion(q)}
                  onSelectProva={(provaName) => {
                    const newQueue = sortQuestoesByOrdem(personalizedQuestions.filter(q => q.prova === provaName));
                    if (newQueue.length > 0) {
                      setResolverQueue(newQueue);
                      setResolverIndex(0);
                      setSelectedQuestion(newQueue[0]);
                    }
                  }}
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
                setResolverQueue(orderedQuestions);
                setResolverIndex(safeIdx);
                setSelectedQuestion(orderedQuestions[safeIdx]);
                setActiveTab("resolver");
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

          {/* ── NOTION QUESTION (ADMIN APENAS) ── */}
          {effectiveTab === "notion" && isAdmin && (
            <div>
              <NotionQuestionTab user={user} />
            </div>
          )}



          {/* ── FLASHCARDS 3D (ADMIN APENAS) ── */}
          {effectiveTab === "flashcards" && isAdmin && (
            <div className="w-full max-w-[1600px] mx-auto">
              <FlashcardsView />
            </div>
          )}

          {/* ── CADERNOS (ADMIN APENAS) ── */}
          {effectiveTab === "cadernos" && isAdmin && (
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
      </main>
      </div>

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      <PrintSimuladoModal
        isOpen={showGlobalPrintModal}
        onClose={() => setShowGlobalPrintModal(false)}
        questions={filteredQuestions.length > 0 ? filteredQuestions : questions}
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
            setFilteredQuestions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
            setResolverQueue((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
            setSelectedQuestion((prev) => (prev && prev.id === updated.id ? updated : prev));
            void fetchQuestions(true);
          }}
        />
      )}
    </div>
  );
}
