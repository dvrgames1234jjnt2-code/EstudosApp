'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eraser,
  Flame,
  History,
  Minimize2,
  PictureInPicture2,
  Plus,
  RotateCcw,
  Save,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeLiveTimerMetrics,
  formatDateBrShort,
  formatDurationSeconds,
  getDisciplineColorMeta,
  normalizeTopicNames,
  STUDY_BLOCK_OPTIONS,
  type ActiveTimerState,
  type StudyBlockType,
  type StudyDiscipline,
  type StudyQuestionLogItem,
  type StudyQuestionSessionDisciplineSummary,
  type StudyQuestionSessionRecord,
} from '@/types/studyPlanner';

export type CounterViewMode = 'collapsed' | 'compact' | 'expanded';
type CounterPanelTab = 'counter' | 'history';
type HistoryRange = 'today' | '7d' | 'all';

interface DocumentPictureInPictureApi {
  window: Window | null;
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

export interface SaveCounterSessionInput {
  title: string;
  dateKey: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  disciplineBreakdown: StudyQuestionSessionDisciplineSummary[];
  notes?: string;
  logIds: string[];
  alsoCreateActivities: boolean;
  blockType: StudyBlockType;
  timerSessionId?: string | null;
}

interface FloatingQuestionCounterProps {
  disciplines: StudyDiscipline[];
  questionLogs: StudyQuestionLogItem[];
  questionSessions: StudyQuestionSessionRecord[];
  activeTimer: ActiveTimerState | null;
  viewMode: CounterViewMode;
  onChangeViewMode: (mode: CounterViewMode) => void;
  todayKey: string;
  onLogQuestion: (input: {
    disciplineId: string;
    disciplineName: string;
    topic?: string;
    isCorrect: boolean;
    timerSessionId?: string | null;
    activityId?: string | null;
  }) => Promise<void> | void;
  onDeleteLog: (logId: string) => Promise<void> | void;
  onClearActiveLogs: (opts: {
    timerSessionId?: string | null;
    logIds?: string[];
  }) => Promise<void>;
  onSaveSession: (input: SaveCounterSessionInput) => Promise<void>;
  onDeleteSession: (sessionId: string, deleteLogs?: boolean) => Promise<void>;
  onNotice?: (text: string, tone?: 'success' | 'warning' | 'error') => void;
}

function formatClockHm(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function computeDateKeyDaysAgo(baseKey: string, daysAgo: number): string {
  const [y, m, d] = baseKey.split('-').map((n) => Number(n));
  if (!y || !m || !d) return baseKey;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - daysAgo);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export default function FloatingQuestionCounter({
  disciplines,
  questionLogs,
  questionSessions,
  activeTimer,
  viewMode,
  onChangeViewMode,
  todayKey,
  onLogQuestion,
  onDeleteLog,
  onClearActiveLogs,
  onSaveSession,
  onDeleteSession,
  onNotice,
}: FloatingQuestionCounterProps) {
  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [panelTab, setPanelTab] = useState<CounterPanelTab>('counter');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [showBatchLogs, setShowBatchLogs] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [clearingBatch, setClearingBatch] = useState(false);
  const [savingSession, setSavingSession] = useState(false);

  // Campos do formulário Salvar Sessão
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionMinutes, setSessionMinutes] = useState('15');
  const [sessionBlockType, setSessionBlockType] = useState<StudyBlockType>('questoes');
  const [sessionNotes, setSessionNotes] = useState('');
  const [alsoCreateActivities, setAlsoCreateActivities] = useState(true);

  // Filtros do Histórico
  const [historyRange, setHistoryRange] = useState<HistoryRange>('7d');
  const [historyDiscFilter, setHistoryDiscFilter] = useState<string>('all');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);
  const [showRawHistoryLogs, setShowRawHistoryLogs] = useState(false);

  // Chaves derivadas para sincronizar automaticamente com o cronômetro ativo sem useEffect setState
  const discSyncKey = activeTimer ? activeTimer.sessionId : 'standalone';
  const topicSyncKey = activeTimer
    ? `${activeTimer.sessionId}::${activeTimer.activeTopic ?? activeTimer.subjectTitle ?? ''}`
    : 'standalone';

  const [customDisc, setCustomDisc] = useState<{
    syncKey: string;
    disciplineId: string;
  } | null>(null);
  const [customTopic, setCustomTopic] = useState<{
    syncKey: string;
    topic: string;
  } | null>(null);

  const timerMatchedDiscipline = useMemo(() => {
    if (!activeTimer) return null;
    if (activeTimer.disciplineId) {
      const byId = activeDisciplines.find((d) => d.id === activeTimer.disciplineId);
      if (byId) return byId;
    }
    const targetName = (activeTimer.discipline || '').trim().toLowerCase();
    if (targetName) {
      const byName = activeDisciplines.find(
        (d) => d.name.trim().toLowerCase() === targetName
      );
      if (byName) return byName;
    }
    return null;
  }, [activeTimer, activeDisciplines]);

  const effectiveDisciplineId = useMemo(() => {
    if (customDisc && customDisc.syncKey === discSyncKey) {
      const exists = activeDisciplines.some((d) => d.id === customDisc.disciplineId);
      if (exists || customDisc.disciplineId === '__general__') {
        return customDisc.disciplineId;
      }
    }
    if (timerMatchedDiscipline) return timerMatchedDiscipline.id;
    const latestActive = questionLogs.find(
      (q) => !q.sessionId && !q.activityId && q.disciplineId
    );
    if (
      latestActive &&
      activeDisciplines.some((d) => d.id === latestActive.disciplineId)
    ) {
      return latestActive.disciplineId;
    }
    return activeDisciplines[0]?.id ?? '__general__';
  }, [
    customDisc,
    discSyncKey,
    activeDisciplines,
    timerMatchedDiscipline,
    questionLogs,
  ]);

  const selectedDiscipline = useMemo(
    () => activeDisciplines.find((d) => d.id === effectiveDisciplineId) ?? null,
    [activeDisciplines, effectiveDisciplineId]
  );

  const resolvedDisciplineName = useMemo(() => {
    if (selectedDiscipline) return selectedDiscipline.name;
    if (activeTimer?.discipline?.trim()) return activeTimer.discipline.trim();
    return 'Geral';
  }, [selectedDiscipline, activeTimer]);

  const disciplineColorMeta = useMemo(
    () =>
      selectedDiscipline ? getDisciplineColorMeta(selectedDiscipline.color) : null,
    [selectedDiscipline]
  );

  const defaultTimerTopic = useMemo(() => {
    if (!activeTimer) return '';
    return (activeTimer.activeTopic || activeTimer.topicItems?.[0] || '').trim();
  }, [activeTimer]);

  const effectiveTopic = useMemo(() => {
    if (customTopic && customTopic.syncKey === topicSyncKey) {
      return customTopic.topic;
    }
    return defaultTimerTopic;
  }, [customTopic, topicSyncKey, defaultTimerTopic]);

  const isFollowingTimerTopic = Boolean(
    activeTimer &&
      defaultTimerTopic &&
      effectiveTopic.trim().toLowerCase() === defaultTimerTopic.toLowerCase()
  );

  const topicSuggestions = useMemo(() => {
    const raw: string[] = [];
    if (activeTimer?.topicItems) raw.push(...activeTimer.topicItems);
    if (selectedDiscipline?.subjects) raw.push(...selectedDiscipline.subjects);
    return normalizeTopicNames(raw).slice(0, 10);
  }, [activeTimer, selectedDiscipline]);

  // Atualiza relógio leve quando painel visível/PiP aberto e há timer ou lote ativo
  useEffect(() => {
    if (viewMode === 'collapsed' && !pipWindow) return;
    if (!activeTimer || activeTimer.isPaused) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer, viewMode, pipWindow]);

  useEffect(() => {
    return () => {
      if (pipWindow && !pipWindow.closed) {
        pipWindow.close();
      }
    };
  }, [pipWindow]);

  const liveTimerMetrics = useMemo(
    () => (activeTimer ? computeLiveTimerMetrics(activeTimer, nowMs) : null),
    [activeTimer, nowMs]
  );

  // Logs do escopo atual (sessão do cronômetro se ativo; senão lote avulso ainda não salvo)
  const scopedLogs = useMemo(() => {
    if (activeTimer) {
      return questionLogs.filter((q) => q.timerSessionId === activeTimer.sessionId);
    }
    return questionLogs.filter(
      (q) => !q.timerSessionId && !q.activityId && !q.sessionId
    );
  }, [questionLogs, activeTimer]);

  const todayAllLogs = useMemo(
    () => questionLogs.filter((q) => q.dateKey === todayKey),
    [questionLogs, todayKey]
  );

  const scopedCorrect = useMemo(
    () => scopedLogs.filter((q) => q.isCorrect).length,
    [scopedLogs]
  );
  const scopedWrong = scopedLogs.length - scopedCorrect;
  const scopedAccuracy =
    scopedLogs.length > 0 ? Math.round((scopedCorrect / scopedLogs.length) * 100) : null;

  // Sequência atual de acertos consecutivos (streak)
  const currentStreak = useMemo(() => {
    let count = 0;
    for (const item of scopedLogs) {
      if (item.isCorrect) count += 1;
      else break;
    }
    return count;
  }, [scopedLogs]);

  const todayTotal = todayAllLogs.length;
  const todayCorrect = useMemo(
    () => todayAllLogs.filter((q) => q.isCorrect).length,
    [todayAllLogs]
  );

  const lastScopedLog = scopedLogs[0] ?? null;

  // Tempo decorrido estimado do lote atual
  const batchTiming = useMemo(() => {
    if (scopedLogs.length === 0) {
      const iso = new Date().toISOString();
      return { startedAt: iso, endedAt: iso, estimatedMinutes: 1 };
    }
    const chronological = [...scopedLogs].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
    const firstIso = chronological[0].createdAt;
    const lastIso = chronological[chronological.length - 1].createdAt;
    const startMs = Date.parse(firstIso);
    const endMs = Date.parse(lastIso);
    const diffSec =
      !Number.isNaN(startMs) && !Number.isNaN(endMs)
        ? Math.max(60, Math.round((endMs - startMs) / 1000) + 45)
        : Math.max(60, scopedLogs.length * 90);
    return {
      startedAt: firstIso,
      endedAt: lastIso,
      estimatedMinutes: Math.max(1, Math.round(diffSec / 60)),
    };
  }, [scopedLogs]);

  const disciplineBreakdown = useMemo<StudyQuestionSessionDisciplineSummary[]>(() => {
    const map = new Map<
      string,
      {
        disciplineId: string;
        disciplineName: string;
        total: number;
        correct: number;
        wrong: number;
        topics: string[];
      }
    >();
    for (const item of scopedLogs) {
      const key = item.disciplineId || item.disciplineName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.total += 1;
        if (item.isCorrect) existing.correct += 1;
        else existing.wrong += 1;
        if (item.topic) {
          existing.topics = normalizeTopicNames([...existing.topics, item.topic]);
        }
      } else {
        map.set(key, {
          disciplineId: item.disciplineId,
          disciplineName: item.disciplineName,
          total: 1,
          correct: item.isCorrect ? 1 : 0,
          wrong: item.isCorrect ? 0 : 1,
          topics: item.topic ? [item.topic] : [],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [scopedLogs]);

  // Dados filtrados para a aba Histórico
  const minHistoryDateKey = useMemo(() => {
    if (historyRange === 'today') return todayKey;
    if (historyRange === '7d') return computeDateKeyDaysAgo(todayKey, 6);
    return '0000-00-00';
  }, [historyRange, todayKey]);

  const filteredHistoryLogs = useMemo(() => {
    return questionLogs.filter((q) => {
      if (q.dateKey < minHistoryDateKey) return false;
      if (historyDiscFilter !== 'all') {
        const matchesId = q.disciplineId === historyDiscFilter;
        const matchedDisc = activeDisciplines.find((d) => d.id === historyDiscFilter);
        const matchesName =
          matchedDisc &&
          q.disciplineName.trim().toLowerCase() === matchedDisc.name.trim().toLowerCase();
        if (!matchesId && !matchesName) return false;
      }
      return true;
    });
  }, [questionLogs, minHistoryDateKey, historyDiscFilter, activeDisciplines]);

  const filteredHistorySessions = useMemo(() => {
    return questionSessions.filter((s) => {
      if (s.dateKey < minHistoryDateKey) return false;
      if (historyDiscFilter !== 'all') {
        const matchedDisc = activeDisciplines.find((d) => d.id === historyDiscFilter);
        const hasDisc = s.disciplineBreakdown.some(
          (b) =>
            b.disciplineId === historyDiscFilter ||
            (matchedDisc &&
              b.disciplineName.trim().toLowerCase() ===
                matchedDisc.name.trim().toLowerCase())
        );
        if (!hasDisc) return false;
      }
      return true;
    });
  }, [questionSessions, minHistoryDateKey, historyDiscFilter, activeDisciplines]);

  const historySummary = useMemo(() => {
    const total = filteredHistoryLogs.length;
    const correct = filteredHistoryLogs.filter((l) => l.isCorrect).length;
    const wrong = total - correct;
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

    const byDiscMap = new Map<
      string,
      { key: string; disciplineId: string; disciplineName: string; total: number; correct: number }
    >();
    for (const l of filteredHistoryLogs) {
      const key = l.disciplineId || l.disciplineName.toLowerCase();
      const prev = byDiscMap.get(key);
      if (prev) {
        prev.total += 1;
        if (l.isCorrect) prev.correct += 1;
      } else {
        byDiscMap.set(key, {
          key,
          disciplineId: l.disciplineId,
          disciplineName: l.disciplineName,
          total: 1,
          correct: l.isCorrect ? 1 : 0,
        });
      }
    }
    const byDiscipline = Array.from(byDiscMap.values()).sort((a, b) => b.total - a.total);
    return { total, correct, wrong, pct, byDiscipline };
  }, [filteredHistoryLogs]);

  const handleQuickLog = (isCorrect: boolean) => {
    setConfirmReset(false);
    const cleanTopic = effectiveTopic.trim();
    void onLogQuestion({
      disciplineId: selectedDiscipline?.id ?? effectiveDisciplineId,
      disciplineName: resolvedDisciplineName,
      ...(cleanTopic ? { topic: cleanTopic } : {}),
      isCorrect,
      timerSessionId: activeTimer?.sessionId ?? null,
      activityId: activeTimer?.activityId ?? null,
    });
  };

  const handleConfirmReset = async () => {
    if (scopedLogs.length === 0) return;
    setClearingBatch(true);
    try {
      await onClearActiveLogs({
        timerSessionId: activeTimer?.sessionId ?? null,
        logIds: scopedLogs.map((l) => l.id),
      });
      setConfirmReset(false);
      setShowSaveForm(false);
      onNotice?.('Contador zerado.', 'success');
    } catch {
      onNotice?.('Não foi possível zerar o contador.', 'error');
    } finally {
      setClearingBatch(false);
    }
  };

  const openSaveSessionForm = () => {
    if (scopedLogs.length === 0) return;
    const allTopics = normalizeTopicNames(
      disciplineBreakdown.flatMap((d) => d.topics)
    );
    const discNames = disciplineBreakdown.map((d) => d.disciplineName);
    const suggestedTitle =
      allTopics.length > 0
        ? allTopics.slice(0, 3).join(' · ')
        : discNames.length === 1
        ? `Questões de ${discNames[0]}`
        : `Bateria mista (${discNames.length} disciplinas)`;
    setSessionTitle(suggestedTitle.slice(0, 140));
    setSessionMinutes(
      activeTimer && liveTimerMetrics
        ? String(Math.max(1, Math.round(liveTimerMetrics.activeSeconds / 60)))
        : String(batchTiming.estimatedMinutes)
    );
    setSessionBlockType('questoes');
    setSessionNotes('');
    setAlsoCreateActivities(!activeTimer);
    setShowSaveForm(true);
    setConfirmReset(false);
  };

  const handleSubmitSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scopedLogs.length === 0) return;
    setSavingSession(true);
    try {
      const mins = Math.max(1, Math.round(Number(sessionMinutes) || batchTiming.estimatedMinutes));
      await onSaveSession({
        title: sessionTitle.trim() || 'Sessão de questões',
        dateKey: todayKey,
        startedAt: activeTimer?.startedAt ?? batchTiming.startedAt,
        endedAt: new Date().toISOString(),
        durationSeconds:
          activeTimer && liveTimerMetrics
            ? Math.max(60, liveTimerMetrics.activeSeconds)
            : mins * 60,
        totalQuestions: scopedLogs.length,
        correctCount: scopedCorrect,
        wrongCount: scopedWrong,
        disciplineBreakdown,
        notes: sessionNotes.trim() || undefined,
        logIds: scopedLogs.map((l) => l.id),
        alsoCreateActivities,
        blockType: sessionBlockType,
        timerSessionId: activeTimer?.sessionId ?? null,
      });
      setShowSaveForm(false);
      setShowBatchLogs(false);
      onNotice?.(
        `Sessão salva (${scopedLogs.length} questões · ${scopedCorrect} acertos).`,
        'success'
      );
    } catch {
      onNotice?.('Erro ao salvar sessão de questões.', 'error');
    } finally {
      setSavingSession(false);
    }
  };

  const handleTogglePipWindow = async () => {
    if (typeof window === 'undefined') return;
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      setPipWindow(null);
      return;
    }

    const pipApi = (
      window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi }
    ).documentPictureInPicture;

    if (!pipApi || typeof pipApi.requestWindow !== 'function') {
      onNotice?.(
        'Janela suspensa externa usa Document Picture-in-Picture (Chrome/Edge desktop). Aqui dentro da plataforma o contador já acompanha todas as abas.',
        'warning'
      );
      return;
    }

    try {
      const win = await pipApi.requestWindow({ width: 356, height: 500 });
      Array.from(document.styleSheets).forEach((sheet) => {
        try {
          if (sheet.cssRules) {
            const style = win.document.createElement('style');
            style.textContent = Array.from(sheet.cssRules)
              .map((r) => r.cssText)
              .join('\n');
            win.document.head.appendChild(style);
          }
        } catch {
          if (sheet.href) {
            const link = win.document.createElement('link');
            link.rel = 'stylesheet';
            link.href = sheet.href;
            win.document.head.appendChild(link);
          }
        }
      });
      win.document.title = 'Contador de Questões';
      win.document.documentElement.className = document.documentElement.className;
      win.document.body.className =
        'bg-[#131419] text-slate-100 antialiased m-0 p-0 overflow-x-hidden';
      win.addEventListener('pagehide', () => {
        setPipWindow(null);
      });
      setPipWindow(win);
    } catch {
      onNotice?.('Não foi possível abrir a janela suspensa neste navegador.', 'warning');
    }
  };

  const renderCounterPanelContent = (inPipWindow: boolean) => (
    <div
      className={
        inPipWindow
          ? 'w-full min-h-screen bg-[#131419] text-slate-100 p-3.5 flex flex-col gap-2.5'
          : 'w-[336px] sm:w-[356px] max-h-[80vh] overflow-y-auto no-scrollbar rounded-xl bg-[#14151b]/95 backdrop-blur-md border border-white/[0.1] shadow-2xl p-3 flex flex-col gap-2.5'
      }
    >
      {/* Cabeçalho + abas Contador / Histórico */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Target size={13} className="text-sky-400 shrink-0" />
          <div className="inline-flex rounded-lg bg-[#1b1d24] border border-white/[0.07] p-0.5">
            <button
              type="button"
              onClick={() => setPanelTab('counter')}
              className={`h-6 px-2 rounded-md text-[11px] font-medium transition-colors ${
                panelTab === 'counter'
                  ? 'bg-sky-600/80 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Contador
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('history')}
              className={`h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                panelTab === 'history'
                  ? 'bg-sky-600/80 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <History size={10.5} />
              <span>Histórico</span>
              {(questionSessions.length > 0 || questionLogs.length > 0) && (
                <span className="text-[9.5px] font-mono opacity-80 tabular-nums">
                  ({questionSessions.length || questionLogs.length})
                </span>
              )}
            </button>
          </div>
          {activeTimer && (
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-mono tabular-nums shrink-0 ${
                activeTimer.isPaused
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              <Clock size={9} />
              {liveTimerMetrics
                ? formatDurationSeconds(liveTimerMetrics.activeSeconds)
                : 'Ativo'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleTogglePipWindow()}
            title={
              pipWindow
                ? 'Voltar para janela principal'
                : 'Fixar em janela suspensa (outras janelas)'
            }
            className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
              pipWindow
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <PictureInPicture2 size={12.5} />
          </button>

          {!inPipWindow && (
            <>
              <button
                type="button"
                onClick={() => onChangeViewMode('compact')}
                title="Modo compacto"
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <ChevronDown size={13} />
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('collapsed')}
                title="Minimizar sutilmente"
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <Minimize2 size={12} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* ABA 1: CONTADOR */}
      {panelTab === 'counter' && (
        <>
          {showSaveForm ? (
            <form
              onSubmit={(e) => void handleSubmitSaveSession(e)}
              className="rounded-lg border border-sky-500/25 bg-[#181a22] p-2.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-sky-200 inline-flex items-center gap-1.5">
                  <Save size={12} />
                  <span>Salvar Sessão ({scopedLogs.length} questões)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowSaveForm(false)}
                  className="text-slate-400 hover:text-white"
                  aria-label="Voltar"
                >
                  <X size={13} />
                </button>
              </div>

              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">
                  Título / Resumo
                </label>
                <input
                  type="text"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="Ex: Bateria de Constitucional e Português"
                  className="w-full h-8 px-2.5 rounded-lg bg-[#12141a] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-sky-500/60"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10.5px] text-slate-400 mb-1">
                    Duração (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={sessionMinutes}
                    onChange={(e) => setSessionMinutes(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg bg-[#12141a] border border-white/[0.09] text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-slate-400 mb-1">
                    Tipo de Bloco
                  </label>
                  <select
                    value={sessionBlockType}
                    onChange={(e) => setSessionBlockType(e.target.value as StudyBlockType)}
                    className="w-full h-8 px-2 rounded-lg bg-[#12141a] border border-white/[0.09] text-xs text-white"
                  >
                    {STUDY_BLOCK_OPTIONS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">
                  Observações (opcional)
                </label>
                <input
                  type="text"
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="Pontos de atenção ou caderno usado..."
                  className="w-full h-8 px-2.5 rounded-lg bg-[#12141a] border border-white/[0.09] text-xs text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={alsoCreateActivities}
                  onChange={(e) => setAlsoCreateActivities(e.target.checked)}
                  className="rounded border-white/20 bg-[#12141a] accent-sky-500"
                />
                <span>Registrar também na aba Atividades do Plano</span>
              </label>

              <div className="rounded-md bg-[#12141a] border border-white/[0.06] p-2 space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                  <span>Resumo incluído:</span>
                  <span className="font-mono tabular-nums text-white">
                    {scopedCorrect}✓ · {scopedWrong}✕ ({scopedAccuracy ?? 0}%)
                  </span>
                </div>
                {disciplineBreakdown.map((b) => (
                  <div
                    key={b.disciplineId || b.disciplineName}
                    className="flex items-center justify-between text-[10.5px] text-slate-300"
                  >
                    <span className="truncate">{b.disciplineName}</span>
                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                      {b.correct}/{b.total}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSaveForm(false)}
                  className="h-8 px-2.5 rounded-lg border border-white/[0.08] text-[11px] text-slate-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingSession}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-[11px] font-medium inline-flex items-center gap-1.5"
                >
                  <Check size={12} />
                  <span>{savingSession ? 'Salvando...' : 'Confirmar e Salvar'}</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Disciplina & Tópico opcional */}
              <div className="space-y-2">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-[10.5px] text-slate-400">Disciplina</label>
                    {activeTimer &&
                      timerMatchedDiscipline &&
                      selectedDiscipline?.id !== timerMatchedDiscipline.id && (
                        <button
                          type="button"
                          onClick={() => setCustomDisc(null)}
                          className="text-[10px] text-sky-300 hover:text-sky-200"
                        >
                          Usar do cronômetro
                        </button>
                      )}
                  </div>
                  {activeDisciplines.length > 0 ? (
                    <div className="relative flex items-center">
                      <span
                        className={`absolute left-2.5 w-2 h-2 rounded-full pointer-events-none ${
                          disciplineColorMeta?.dotCls ?? 'bg-slate-400'
                        }`}
                      />
                      <select
                        value={selectedDiscipline?.id ?? '__general__'}
                        onChange={(e) =>
                          setCustomDisc({
                            syncKey: discSyncKey,
                            disciplineId: e.target.value,
                          })
                        }
                        className="w-full h-8 pl-6 pr-2.5 rounded-lg bg-[#1b1d24] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-sky-500/60"
                      >
                        {activeDisciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                        {!selectedDiscipline && <option value="__general__">Geral</option>}
                      </select>
                    </div>
                  ) : (
                    <div className="h-8 px-2.5 rounded-lg bg-[#1b1d24] border border-white/[0.08] text-[11px] text-slate-400 flex items-center">
                      Geral (cadastre disciplinas em Plano de Estudos)
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-[10.5px] text-slate-400">
                      Tópico / Assunto (opcional)
                    </label>
                    {activeTimer && defaultTimerTopic && !isFollowingTimerTopic && (
                      <button
                        type="button"
                        onClick={() => setCustomTopic(null)}
                        className="text-[10px] text-sky-300 hover:text-sky-200 truncate max-w-[140px]"
                      >
                        Sincronizar tópico
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      value={effectiveTopic}
                      onChange={(e) =>
                        setCustomTopic({ syncKey: topicSyncKey, topic: e.target.value })
                      }
                      placeholder="Deixe vazio ou informe o assunto..."
                      className="w-full h-8 px-2.5 pr-7 rounded-lg bg-[#1b1d24] border border-white/[0.09] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500/60"
                    />
                    {effectiveTopic && (
                      <button
                        type="button"
                        onClick={() => setCustomTopic({ syncKey: topicSyncKey, topic: '' })}
                        aria-label="Limpar tópico"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>

                  {topicSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5 max-h-14 overflow-y-auto no-scrollbar">
                      {topicSuggestions.map((sug) => {
                        const active =
                          effectiveTopic.trim().toLowerCase() === sug.toLowerCase();
                        return (
                          <button
                            key={sug}
                            type="button"
                            onClick={() =>
                              setCustomTopic({
                                syncKey: topicSyncKey,
                                topic: active ? '' : sug,
                              })
                            }
                            className={`px-1.5 py-0.5 rounded border text-[10px] truncate max-w-[145px] transition-colors ${
                              active
                                ? 'border-sky-500/55 bg-sky-500/20 text-sky-200'
                                : 'border-white/[0.07] bg-[#181a20] text-slate-400 hover:text-white'
                            }`}
                          >
                            {sug}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Botões principais Acerto / Erro */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickLog(true)}
                  className="h-10 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/22 active:scale-[0.98] text-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                >
                  <Plus size={13} />
                  <Check size={13} />
                  <span>Acerto</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickLog(false)}
                  className="h-10 rounded-lg border border-rose-500/35 bg-rose-500/12 hover:bg-rose-500/22 active:scale-[0.98] text-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                >
                  <Plus size={13} />
                  <X size={13} />
                  <span>Erro</span>
                </button>
              </div>

              {/* Resumo numérico + Streak */}
              <div className="rounded-lg border border-white/[0.07] bg-[#181a21] px-2.5 py-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 tabular-nums">
                    <span className="text-white font-semibold">
                      {scopedLogs.length}{' '}
                      <span className="text-[10.5px] text-slate-400 font-normal">
                        {activeTimer ? 'na sessão' : 'no lote'}
                      </span>
                    </span>
                    <span className="text-emerald-300 font-mono">{scopedCorrect}✓</span>
                    <span className="text-rose-300 font-mono">{scopedWrong}✕</span>
                    {scopedAccuracy !== null && (
                      <span className="text-[11px] font-mono text-sky-300">
                        {scopedAccuracy}%
                      </span>
                    )}
                  </div>
                  {currentStreak >= 2 && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-amber-300 tabular-nums">
                      <Flame size={11} />
                      <span>{currentStreak}</span>
                    </span>
                  )}
                </div>

                {/* Ações da sessão: Desfazer, Zerar, Salvar Sessão */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/[0.06]">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!lastScopedLog}
                      onClick={() => lastScopedLog && void onDeleteLog(lastScopedLog.id)}
                      title="Desfazer última marcação"
                      className="h-6 px-2 rounded border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] disabled:opacity-35 text-[10.5px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                    >
                      <RotateCcw size={10} />
                      <span>Desfazer</span>
                    </button>

                    {!confirmReset ? (
                      <button
                        type="button"
                        disabled={scopedLogs.length === 0}
                        onClick={() => setConfirmReset(true)}
                        title="Zerar contagem atual"
                        className="h-6 px-2 rounded border border-white/[0.08] bg-white/[0.03] hover:bg-rose-500/15 hover:border-rose-500/35 hover:text-rose-200 disabled:opacity-35 text-[10.5px] text-slate-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <Eraser size={10} />
                        <span>Zerar</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={clearingBatch}
                          onClick={() => void handleConfirmReset()}
                          className="h-6 px-2 rounded border border-rose-500/50 bg-rose-500/20 hover:bg-rose-500/30 text-[10.5px] text-rose-100 font-medium"
                        >
                          {clearingBatch ? 'Zerando...' : 'Confirmar zerar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="h-6 px-1.5 rounded border border-white/[0.08] text-[10px] text-slate-400 hover:text-white"
                        >
                          Não
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={scopedLogs.length === 0}
                    onClick={openSaveSessionForm}
                    className="h-6 px-2.5 rounded border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 text-[10.5px] font-medium text-sky-200 inline-flex items-center gap-1 transition-colors"
                  >
                    <Save size={10} />
                    <span>Salvar Sessão</span>
                  </button>
                </div>
              </div>

              {/* Breakdown por disciplina do lote atual */}
              {disciplineBreakdown.length > 0 && (
                <div className="space-y-1 max-h-24 overflow-y-auto no-scrollbar">
                  {disciplineBreakdown.map((item) => {
                    const discObj = activeDisciplines.find(
                      (d) => d.id === item.disciplineId
                    );
                    const dotCls = discObj
                      ? getDisciplineColorMeta(discObj.color).dotCls
                      : 'bg-slate-400';
                    const pct = Math.round((item.correct / Math.max(1, item.total)) * 100);
                    return (
                      <div
                        key={item.disciplineId || item.disciplineName}
                        className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded bg-[#181a21]/80 border border-white/[0.05]"
                      >
                        <span className="flex items-center gap-1.5 min-w-0 text-slate-300">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} />
                          <span className="truncate">{item.disciplineName}</span>
                          {item.topics.length > 0 && (
                            <span className="text-[10px] text-slate-500 truncate max-w-[90px]">
                              · {item.topics[0]}
                            </span>
                          )}
                        </span>
                        <span className="font-mono tabular-nums shrink-0 text-[10.5px] flex items-center gap-1.5">
                          <span className="text-emerald-300">{item.correct}✓</span>
                          <span className="text-rose-300">{item.wrong}✕</span>
                          <span className="text-slate-500">({pct}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Lista expansível das últimas marcações do lote (permite excluir erro individual) */}
              {scopedLogs.length > 0 && (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setShowBatchLogs((v) => !v)}
                    className="w-full flex items-center justify-between text-[10.5px] text-slate-400 hover:text-white px-1 py-0.5"
                  >
                    <span>Marcações deste lote ({scopedLogs.length})</span>
                    {showBatchLogs ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                  </button>
                  {showBatchLogs && (
                    <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5 no-scrollbar">
                      {scopedLogs.map((item, idx) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#12141a] border border-white/[0.05] text-[10.5px]"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-mono font-semibold shrink-0 ${
                                item.isCorrect ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {item.isCorrect ? '✓' : '✕'}
                            </span>
                            <span className="text-slate-500 font-mono tabular-nums shrink-0">
                              #{scopedLogs.length - idx}
                            </span>
                            <span className="text-slate-200 truncate">
                              {item.disciplineName}
                            </span>
                            {item.topic && (
                              <span className="text-slate-500 truncate">· {item.topic}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[9.5px] font-mono text-slate-500 tabular-nums">
                              {formatClockHm(item.createdAt)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void onDeleteLog(item.id)}
                              title="Remover esta marcação"
                              className="text-slate-500 hover:text-rose-300"
                            >
                              <X size={10.5} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Rodapé sutil */}
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[10.5px] text-slate-400">
                <span className="tabular-nums">
                  Hoje no total: {todayTotal} ({todayCorrect}✓)
                </span>
                <button
                  type="button"
                  onClick={() => setPanelTab('history')}
                  className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
                >
                  <span>Ver histórico</span>
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* ABA 2: HISTÓRICO */}
      {panelTab === 'history' && (
        <div className="space-y-2.5">
          {/* Filtros */}
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-lg bg-[#1b1d24] border border-white/[0.07] p-0.5 shrink-0">
              {(
                [
                  { id: 'today', label: 'Hoje' },
                  { id: '7d', label: '7 dias' },
                  { id: 'all', label: 'Tudo' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHistoryRange(opt.id)}
                  className={`h-6 px-2 rounded-md text-[10.5px] transition-colors ${
                    historyRange === opt.id
                      ? 'bg-white/[0.12] text-white font-medium'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={historyDiscFilter}
              onChange={(e) => setHistoryDiscFilter(e.target.value)}
              className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[#1b1d24] border border-white/[0.08] text-[11px] text-white"
            >
              <option value="all">Todas disciplinas</option>
              {activeDisciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* Resumo do período */}
          <div className="rounded-lg border border-white/[0.07] bg-[#181a21] p-2.5 space-y-2">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-slate-300">
                <strong className="text-white">{historySummary.total}</strong> questões
              </span>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="text-emerald-300">{historySummary.correct}✓</span>
                <span className="text-rose-300">{historySummary.wrong}✕</span>
                <span className="text-sky-300 font-semibold">{historySummary.pct}%</span>
              </div>
            </div>

            {historySummary.byDiscipline.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-white/[0.06] max-h-28 overflow-y-auto no-scrollbar">
                {historySummary.byDiscipline.map((d) => {
                  const discObj = activeDisciplines.find(
                    (item) => item.id === d.disciplineId
                  );
                  const dotCls = discObj
                    ? getDisciplineColorMeta(discObj.color).dotCls
                    : 'bg-sky-400';
                  const pct = Math.round((d.correct / Math.max(1, d.total)) * 100);
                  return (
                    <div key={d.key} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="flex items-center gap-1.5 min-w-0 text-slate-300">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} />
                          <span className="truncate">{d.disciplineName}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-400 shrink-0">
                          {d.correct}/{d.total} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full bg-emerald-400/70 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sessões Salvas */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] text-slate-400 px-0.5">
              <span className="inline-flex items-center gap-1 font-medium text-slate-300">
                <Calendar size={11} className="text-sky-400" />
                <span>Sessões Salvas ({filteredHistorySessions.length})</span>
              </span>
              {filteredHistoryLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowRawHistoryLogs((v) => !v)}
                  className="text-sky-300 hover:text-sky-200"
                >
                  {showRawHistoryLogs
                    ? 'Ver só sessões'
                    : `Marcações (${filteredHistoryLogs.length})`}
                </button>
              )}
            </div>

            {!showRawHistoryLogs ? (
              filteredHistorySessions.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/[0.09] bg-[#181a21]/60 p-3 text-center space-y-1">
                  <p className="text-[11px] text-slate-400">
                    Nenhuma sessão salva neste filtro.
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Conte questões na aba Contador e clique em &quot;Salvar Sessão&quot;.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5 no-scrollbar">
                  {filteredHistorySessions.map((sess) => {
                    const pct =
                      sess.totalQuestions > 0
                        ? Math.round((sess.correctCount / sess.totalQuestions) * 100)
                        : 0;
                    const isExpanded = expandedSessionId === sess.id;
                    const sessionLogs = isExpanded
                      ? questionLogs.filter((q) => q.sessionId === sess.id)
                      : [];
                    return (
                      <div
                        key={sess.id}
                        className="rounded-lg border border-white/[0.08] bg-[#181a21] p-2 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSessionId(isExpanded ? null : sess.id)
                            }
                            className="min-w-0 text-left flex-1"
                          >
                            <div className="text-[11.5px] font-medium text-white truncate">
                              {sess.title}
                            </div>
                            <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                              <span>{formatDateBrShort(sess.dateKey)}</span>
                              <span>·</span>
                              <span>{formatDurationSeconds(sess.durationSeconds)}</span>
                              {sess.activityIds && sess.activityIds.length > 0 && (
                                <span className="text-emerald-300/90">· Em Atividades</span>
                              )}
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-mono tabular-nums text-emerald-300">
                              {sess.correctCount}/{sess.totalQuestions}{' '}
                              <span className="text-sky-300">({pct}%)</span>
                            </span>
                            {confirmDeleteSessionId === sess.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteSession(sess.id, true);
                                  setConfirmDeleteSessionId(null);
                                }}
                                className="px-1.5 py-0.5 rounded bg-rose-500/25 border border-rose-500/45 text-[9.5px] text-rose-100"
                              >
                                Excluir
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSessionId(sess.id)}
                                title="Excluir sessão"
                                className="text-slate-500 hover:text-rose-300 p-0.5"
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        </div>

                        {sess.disciplineBreakdown.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {sess.disciplineBreakdown.map((b) => (
                              <span
                                key={`${sess.id}_${b.disciplineId || b.disciplineName}`}
                                className="px-1.5 py-0.5 rounded bg-[#12141a] border border-white/[0.06] text-[10px] text-slate-300 tabular-nums"
                              >
                                {b.disciplineName}: {b.correct}/{b.total}
                              </span>
                            ))}
                          </div>
                        )}

                        {sess.notes && (
                          <p className="text-[10px] text-slate-400 italic truncate">
                            {sess.notes}
                          </p>
                        )}

                        {isExpanded && sessionLogs.length > 0 && (
                          <div className="pt-1 border-t border-white/[0.06] space-y-1 max-h-24 overflow-y-auto no-scrollbar">
                            {sessionLogs.map((log, i) => (
                              <div
                                key={log.id}
                                className="flex items-center justify-between text-[10px] text-slate-300"
                              >
                                <span className="truncate">
                                  <span
                                    className={
                                      log.isCorrect
                                        ? 'text-emerald-300 font-mono mr-1'
                                        : 'text-rose-300 font-mono mr-1'
                                    }
                                  >
                                    {log.isCorrect ? '✓' : '✕'}
                                  </span>
                                  #{sessionLogs.length - i} {log.disciplineName}
                                  {log.topic ? ` · ${log.topic}` : ''}
                                </span>
                                <span className="font-mono text-slate-500 shrink-0 ml-2">
                                  {formatClockHm(log.createdAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="space-y-1 max-h-52 overflow-y-auto pr-0.5 no-scrollbar">
                {filteredHistoryLogs.slice(0, 80).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#181a21] border border-white/[0.05] text-[10.5px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`font-mono font-semibold shrink-0 ${
                          log.isCorrect ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {log.isCorrect ? '✓' : '✕'}
                      </span>
                      <span className="text-slate-200 truncate">
                        {log.disciplineName}
                      </span>
                      {log.topic && (
                        <span className="text-slate-500 truncate">· {log.topic}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[9.5px] font-mono text-slate-500 tabular-nums">
                        {formatDateBrShort(log.dateKey)} {formatClockHm(log.createdAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteLog(log.id)}
                        title="Excluir registro"
                        className="text-slate-500 hover:text-rose-300"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const pipPortal =
    pipWindow && !pipWindow.closed
      ? createPortal(renderCounterPanelContent(true), pipWindow.document.body)
      : null;

  return (
    <>
      {pipPortal}

      <div className="fixed bottom-4 right-4 z-[85] select-none">
        {pipWindow && !pipWindow.closed ? (
          <div className="h-9 px-2.5 rounded-xl bg-[#14151b]/95 backdrop-blur-md border border-sky-500/30 shadow-xl flex items-center gap-2 text-[11px] text-slate-200">
            <PictureInPicture2 size={12} className="text-sky-400 shrink-0" />
            <span className="tabular-nums font-mono text-[11px]">
              {scopedCorrect}✓ · {scopedWrong}✕
            </span>
            <button
              type="button"
              onClick={() => {
                pipWindow.close();
                setPipWindow(null);
              }}
              className="text-[10.5px] text-sky-300 hover:text-white ml-0.5"
            >
              Trazer
            </button>
          </div>
        ) : viewMode === 'collapsed' ? (
          <button
            type="button"
            onClick={() => onChangeViewMode(activeTimer ? 'compact' : 'expanded')}
            title="Abrir contador rápido de questões"
            className="h-9 px-2.5 rounded-xl bg-[#14151b]/90 hover:bg-[#191b23] backdrop-blur-md border border-white/[0.09] hover:border-white/[0.18] shadow-lg flex items-center gap-2 text-[11px] text-slate-300 hover:text-white transition-all"
          >
            <Target size={12.5} className="text-sky-400 shrink-0" />
            {scopedLogs.length > 0 || todayTotal > 0 ? (
              <span className="font-mono tabular-nums text-[11px]">
                <span className="text-emerald-300">
                  {activeTimer ? scopedCorrect : todayCorrect}✓
                </span>
                <span className="text-slate-600 mx-1">·</span>
                <span className="text-rose-300">
                  {activeTimer ? scopedWrong : todayTotal - todayCorrect}✕
                </span>
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">Questões</span>
            )}
            {activeTimer && !activeTimer.isPaused && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>
        ) : viewMode === 'compact' ? (
          <div className="h-10 px-2.5 rounded-xl bg-[#14151b]/95 backdrop-blur-md border border-white/[0.1] shadow-2xl flex items-center gap-2 max-w-[92vw]">
            <button
              type="button"
              onClick={() => {
                setPanelTab('counter');
                onChangeViewMode('expanded');
              }}
              title="Expandir contador (disciplina, tópico, zerar, salvar, histórico)"
              className="flex items-center gap-1.5 min-w-0 text-left hover:opacity-90"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  disciplineColorMeta?.dotCls ?? 'bg-sky-400'
                }`}
              />
              <span className="text-[11.5px] font-medium text-white truncate max-w-[110px] sm:max-w-[140px]">
                {resolvedDisciplineName}
              </span>
              {effectiveTopic && (
                <span className="hidden sm:inline text-[10.5px] text-slate-400 truncate max-w-[95px]">
                  · {effectiveTopic}
                </span>
              )}
            </button>

            <div className="h-4 w-px bg-white/[0.08] shrink-0" />

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleQuickLog(true)}
                title="Marcar +1 acerto"
                className="h-7 px-2 rounded-lg border border-emerald-500/35 bg-emerald-500/12 hover:bg-emerald-500/24 active:scale-95 text-emerald-200 text-[11px] font-mono tabular-nums inline-flex items-center gap-1 transition-all"
              >
                <span>+</span>
                <span>{scopedCorrect}✓</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickLog(false)}
                title="Marcar +1 erro"
                className="h-7 px-2 rounded-lg border border-rose-500/35 bg-rose-500/12 hover:bg-rose-500/24 active:scale-95 text-rose-200 text-[11px] font-mono tabular-nums inline-flex items-center gap-1 transition-all"
              >
                <span>+</span>
                <span>{scopedWrong}✕</span>
              </button>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {scopedLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPanelTab('counter');
                    onChangeViewMode('expanded');
                    openSaveSessionForm();
                  }}
                  title="Salvar sessão"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-sky-300 hover:text-white hover:bg-sky-500/20"
                >
                  <Save size={11.5} />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPanelTab('history');
                  onChangeViewMode('expanded');
                }}
                title="Ver histórico de questões"
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <History size={12} />
              </button>
              <button
                type="button"
                onClick={() => void handleTogglePipWindow()}
                title="Fixar em janela suspensa"
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <PictureInPicture2 size={12} />
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('expanded')}
                title="Expandir opções"
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <ChevronUp size={13} />
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('collapsed')}
                title="Recolher"
                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <Minimize2 size={11.5} />
              </button>
            </div>
          </div>
        ) : (
          renderCounterPanelContent(false)
        )}
      </div>
    </>
  );
}
