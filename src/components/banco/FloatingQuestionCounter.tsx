'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Minimize2,
  PictureInPicture2,
  Plus,
  RotateCcw,
  Save,
  Target,
  X,
} from 'lucide-react';
import {
  computeLiveTimerMetrics,
  formatDurationSeconds,
  getDisciplineColorMeta,
  normalizeTopicNames,
  type ActiveTimerState,
  type StudyDiscipline,
  type StudyQuestionLogItem,
} from '@/types/studyPlanner';

export type CounterViewMode = 'collapsed' | 'compact' | 'expanded';

interface DocumentPictureInPictureApi {
  window: Window | null;
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

interface FloatingQuestionCounterProps {
  disciplines: StudyDiscipline[];
  questionLogs: StudyQuestionLogItem[];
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
  onUndoLastLog: (logId: string) => Promise<void> | void;
  onSaveStandaloneActivity?: (input: {
    disciplineId: string;
    disciplineName: string;
    topic?: string;
    questionsDone: number;
    questionsCorrect: number;
    logIds: string[];
  }) => Promise<void>;
  onNotice?: (text: string, tone?: 'success' | 'warning' | 'error') => void;
}

export default function FloatingQuestionCounter({
  disciplines,
  questionLogs,
  activeTimer,
  viewMode,
  onChangeViewMode,
  todayKey,
  onLogQuestion,
  onUndoLastLog,
  onSaveStandaloneActivity,
  onNotice,
}: FloatingQuestionCounterProps) {
  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [savingActivity, setSavingActivity] = useState(false);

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
    const latestStandalone = questionLogs.find(
      (q) => q.dateKey === todayKey && q.disciplineId
    );
    if (
      latestStandalone &&
      activeDisciplines.some((d) => d.id === latestStandalone.disciplineId)
    ) {
      return latestStandalone.disciplineId;
    }
    return activeDisciplines[0]?.id ?? '__general__';
  }, [
    customDisc,
    discSyncKey,
    activeDisciplines,
    timerMatchedDiscipline,
    questionLogs,
    todayKey,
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

  // Atualiza relógio leve apenas quando cronômetro está rodando e painel visível (ou PiP aberta)
  useEffect(() => {
    if (!activeTimer || activeTimer.isPaused) return;
    if (viewMode === 'collapsed' && !pipWindow) return;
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

  // Logs do escopo atual (sessão do cronômetro se ativo; senão lote avulso de hoje ainda não vinculado)
  const scopedLogs = useMemo(() => {
    if (activeTimer) {
      return questionLogs.filter((q) => q.timerSessionId === activeTimer.sessionId);
    }
    return questionLogs.filter(
      (q) => q.dateKey === todayKey && !q.timerSessionId && !q.activityId
    );
  }, [questionLogs, activeTimer, todayKey]);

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

  const todayTotal = todayAllLogs.length;
  const todayCorrect = useMemo(
    () => todayAllLogs.filter((q) => q.isCorrect).length,
    [todayAllLogs]
  );

  const lastScopedLog = scopedLogs[0] ?? null;

  const disciplineBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { key: string; disciplineId: string; disciplineName: string; correct: number; wrong: number }
    >();
    for (const item of scopedLogs) {
      const key = item.disciplineId || item.disciplineName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        if (item.isCorrect) existing.correct += 1;
        else existing.wrong += 1;
      } else {
        map.set(key, {
          key,
          disciplineId: item.disciplineId,
          disciplineName: item.disciplineName,
          correct: item.isCorrect ? 1 : 0,
          wrong: item.isCorrect ? 0 : 1,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.correct + b.wrong - (a.correct + a.wrong)
    );
  }, [scopedLogs]);

  const standaloneForSelectedDisc = useMemo(() => {
    if (activeTimer) return [];
    const targetId = selectedDiscipline?.id ?? effectiveDisciplineId;
    return scopedLogs.filter((l) =>
      targetId && targetId !== '__general__'
        ? l.disciplineId === targetId
        : l.disciplineName.toLowerCase() === resolvedDisciplineName.toLowerCase()
    );
  }, [activeTimer, scopedLogs, selectedDiscipline, effectiveDisciplineId, resolvedDisciplineName]);

  const handleQuickLog = (isCorrect: boolean) => {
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
      const win = await pipApi.requestWindow({ width: 336, height: 430 });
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

  const handleSaveStandaloneBatch = async () => {
    if (!onSaveStandaloneActivity || activeTimer || !selectedDiscipline) return;
    if (standaloneForSelectedDisc.length === 0) return;
    const done = standaloneForSelectedDisc.length;
    const right = standaloneForSelectedDisc.filter((l) => l.isCorrect).length;
    const topicsUsed = normalizeTopicNames(
      standaloneForSelectedDisc.map((l) => l.topic ?? '').filter(Boolean)
    );
    setSavingActivity(true);
    try {
      await onSaveStandaloneActivity({
        disciplineId: selectedDiscipline.id,
        disciplineName: selectedDiscipline.name,
        topic: topicsUsed.length > 0 ? topicsUsed.join(' · ') : effectiveTopic.trim() || undefined,
        questionsDone: done,
        questionsCorrect: right,
        logIds: standaloneForSelectedDisc.map((l) => l.id),
      });
      onNotice?.(
        `Registrado em Atividades: ${done} questões (${right} acertos) em ${selectedDiscipline.name}.`,
        'success'
      );
    } catch {
      onNotice?.('Erro ao salvar contagem em Atividades.', 'error');
    } finally {
      setSavingActivity(false);
    }
  };

  const renderCounterPanelContent = (inPipWindow: boolean) => (
    <div
      className={
        inPipWindow
          ? 'w-full min-h-screen bg-[#131419] text-slate-100 p-3.5 flex flex-col gap-3'
          : 'w-[310px] sm:w-[324px] rounded-xl bg-[#14151b]/95 backdrop-blur-md border border-white/[0.1] shadow-2xl p-3 flex flex-col gap-2.5'
      }
    >
      {/* Cabeçalho sutil */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
        <div className="flex items-center gap-2 min-w-0">
          <Target size={13} className="text-sky-400 shrink-0" />
          <span className="text-xs font-medium text-white truncate">
            Contador de Questões
          </span>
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

      {/* Resumo numérico */}
      <div className="rounded-lg border border-white/[0.07] bg-[#181a21] px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2.5 tabular-nums">
          <span className="text-slate-300 font-medium">
            {scopedLogs.length}{' '}
            <span className="text-[10.5px] text-slate-500 font-normal">
              {activeTimer ? 'na sessão' : 'no lote'}
            </span>
          </span>
          <span className="text-emerald-300 font-mono">{scopedCorrect}✓</span>
          <span className="text-rose-300 font-mono">{scopedWrong}✕</span>
          {scopedAccuracy !== null && (
            <span className="text-[11px] font-mono text-sky-300">{scopedAccuracy}%</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {lastScopedLog && (
            <button
              type="button"
              onClick={() => void onUndoLastLog(lastScopedLog.id)}
              title={`Desfazer último registro (${lastScopedLog.isCorrect ? 'Acerto' : 'Erro'} · ${lastScopedLog.disciplineName})`}
              className="h-6 px-2 rounded border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-[10.5px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
            >
              <RotateCcw size={10} />
              <span>Desfazer</span>
            </button>
          )}
        </div>
      </div>

      {/* Breakdown discreto por disciplina quando há marcações */}
      {disciplineBreakdown.length > 0 && (
        <div className="space-y-1 max-h-24 overflow-y-auto no-scrollbar">
          {disciplineBreakdown.map((item) => {
            const discObj = activeDisciplines.find((d) => d.id === item.disciplineId);
            const dotCls = discObj
              ? getDisciplineColorMeta(discObj.color).dotCls
              : 'bg-slate-400';
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded bg-[#181a21]/80 border border-white/[0.05]"
              >
                <span className="flex items-center gap-1.5 min-w-0 text-slate-300">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} />
                  <span className="truncate">{item.disciplineName}</span>
                </span>
                <span className="font-mono tabular-nums shrink-0 text-[10.5px] flex items-center gap-1.5">
                  <span className="text-emerald-300">{item.correct}✓</span>
                  <span className="text-rose-300">{item.wrong}✕</span>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Rodapé: total de hoje + salvar avulso em Atividades */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[10.5px] text-slate-400">
        <span className="tabular-nums">
          Hoje: {todayTotal} ({todayCorrect}✓)
        </span>
        {!activeTimer &&
          onSaveStandaloneActivity &&
          selectedDiscipline &&
          standaloneForSelectedDisc.length > 0 && (
            <button
              type="button"
              disabled={savingActivity}
              onClick={() => void handleSaveStandaloneBatch()}
              className="h-6 px-2 rounded-md border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 text-sky-200 text-[10.5px] font-medium inline-flex items-center gap-1 transition-colors"
            >
              <Save size={10} />
              <span>
                {savingActivity ? 'Salvando...' : 'Salvar em Atividades'}
              </span>
            </button>
          )}
      </div>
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
              onClick={() => onChangeViewMode('expanded')}
              title="Expandir contador (disciplina e tópico)"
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
