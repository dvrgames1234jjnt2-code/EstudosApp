'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  History,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Target,
  Trash2,
} from 'lucide-react';
import {
  addDaysToDateKey,
  blockTypeToActionType,
  computeLiveTimerMetrics,
  computePlanProgress,
  formatClockHms,
  formatDateBrShort,
  formatDurationSeconds,
  getDisciplineColorMeta,
  getStartOfWeekKey,
  getStudyBlockMeta,
  STUDY_BLOCK_OPTIONS,
  type ActiveTimerState,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyDiscipline,
  type StudyPlan,
  type TimerMode,
} from '@/types/studyPlanner';
import type { StartIntelligentTimerOptions } from '@/components/banco/StudyIntelligentTimer';

interface StudyActivityAndWeeklyViewProps {
  plans: StudyPlan[];
  activePlanId: string | null;
  disciplines: StudyDiscipline[];
  activities: StudyActivityRecord[];
  todayKey: string;
  activeTimer: ActiveTimerState | null;
  initialPreselection?: {
    planId?: string | null;
    disciplineId?: string;
    topicId?: string;
    subjectHint?: string;
  } | null;
  onSaveActivity: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>,
    options?: { markTopicCompleted?: boolean }
  ) => Promise<StudyActivityRecord | void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onUpdatePlan: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onStartTimer: (opts: StartIntelligentTimerOptions) => void;
  onPauseTimer: (reason?: string) => void;
  onResumeTimer: () => void;
  onRequestCompleteTimer: () => void;
  onCancelTimer: () => void;
  onOpenFullTimer?: () => void;
  onCelebrate?: () => void;
}

const WEEKDAY_NAMES = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const MINUTE_PRESETS = [25, 45, 60, 90];

export default function StudyActivityAndWeeklyView({
  plans,
  activePlanId,
  disciplines,
  activities,
  todayKey,
  activeTimer,
  initialPreselection,
  onSaveActivity,
  onDeleteActivity,
  onUpdatePlan,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onRequestCompleteTimer,
  onCancelTimer,
  onOpenFullTimer,
  onCelebrate,
}: StudyActivityAndWeeklyViewProps) {
  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  // Live 1s tick when timer is running
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!activeTimer) return;
    const id = window.setInterval(() => setTickNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTimer]);

  const liveMetrics = useMemo(
    () => (activeTimer ? computeLiveTimerMetrics(activeTimer, tickNowMs) : null),
    [activeTimer, tickNowMs]
  );

  // Campos iniciais sincronizados via mount/key pela preseleção externa
  const defaultPlanId =
    initialPreselection?.planId ?? activePlanId ?? plans[0]?.id ?? '';
  const [selectedPlanId, setSelectedPlanId] = useState<string>(defaultPlanId);
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string>(
    initialPreselection?.disciplineId ?? ''
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string>(
    initialPreselection?.topicId ?? ''
  );
  const [freeSubject, setFreeSubject] = useState<string>(
    initialPreselection?.subjectHint ?? ''
  );
  const [blockType, setBlockType] = useState<StudyBlockType>('estudo');
  const [minutes, setMinutes] = useState('45');
  const [questionsDone, setQuestionsDone] = useState('');
  const [questionsCorrect, setQuestionsCorrect] = useState('');
  const [pagesDone, setPagesDone] = useState('');
  const [actualDate, setActualDate] = useState(todayKey);
  const [notes, setNotes] = useState('');
  const [markTopicCompleted, setMarkTopicCompleted] = useState(false);
  const [timerModeChoice, setTimerModeChoice] = useState<TimerMode>('pomodoro');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? plans[0] ?? null,
    [plans, selectedPlanId]
  );

  const planDisciplines = useMemo(() => {
    if (!selectedPlan || selectedPlan.disciplineIds.length === 0) {
      return activeDisciplines;
    }
    const filtered = activeDisciplines.filter((d) =>
      selectedPlan.disciplineIds.includes(d.id)
    );
    return filtered.length > 0 ? filtered : activeDisciplines;
  }, [selectedPlan, activeDisciplines]);

  const effectiveDiscipline = useMemo(
    () =>
      planDisciplines.find((d) => d.id === selectedDisciplineId) ??
      planDisciplines[0] ??
      null,
    [planDisciplines, selectedDisciplineId]
  );

  const topicsForDiscipline = useMemo(() => {
    if (!selectedPlan || !effectiveDiscipline) return [];
    return (selectedPlan.topics ?? [])
      .filter((t) => t.disciplineId === effectiveDiscipline.id)
      .sort((a, b) => a.order - b.order);
  }, [selectedPlan, effectiveDiscipline]);

  const selectedTopic = useMemo(
    () => topicsForDiscipline.find((t) => t.id === selectedTopicId) ?? null,
    [topicsForDiscipline, selectedTopicId]
  );

  // History & Weekly filters
  const [historyPlanFilter, setHistoryPlanFilter] = useState<string>('all');
  const [historyBlockFilter, setHistoryBlockFilter] = useState<StudyBlockType | 'all'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [dateWindow, setDateWindow] = useState<'all' | 'today' | '7d' | 'month'>('all');

  const weekStart = useMemo(() => getStartOfWeekKey(todayKey), [todayKey]);
  const weekDays = useMemo(
    () =>
      WEEKDAY_NAMES.map((label, idx) => {
        const key = addDaysToDateKey(weekStart, idx);
        const targetActivities = activities.filter((act) => {
          if (!act.actualDate || act.actualDate !== key) return false;
          if (selectedPlan && act.planId && act.planId !== selectedPlan.id) return false;
          return true;
        });
        const mins = Math.round(
          targetActivities.reduce((acc, a) => acc + (a.durationSeconds || 0), 0) / 60
        );
        return { label, key, mins, isToday: key === todayKey };
      }),
    [weekStart, activities, selectedPlan, todayKey]
  );

  const selectedPlanSummary = useMemo(
    () =>
      selectedPlan ? computePlanProgress(selectedPlan, activities, todayKey) : null,
    [selectedPlan, activities, todayKey]
  );

  const maxWeekDayMins = useMemo(
    () => Math.max(60, ...weekDays.map((d) => d.mins)),
    [weekDays]
  );

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const sevenDaysFrom = addDaysToDateKey(todayKey, -6);
    const monthStart = `${todayKey.slice(0, 7)}-01`;

    return activities
      .filter((a) => Boolean(a.actualDate))
      .filter((a) => {
        if (historyPlanFilter !== 'all' && a.planId !== historyPlanFilter) return false;
        if (historyBlockFilter !== 'all' && a.blockType !== historyBlockFilter) return false;
        if (dateWindow === 'today' && a.actualDate !== todayKey) return false;
        if (
          dateWindow === '7d' &&
          (!a.actualDate || a.actualDate < sevenDaysFrom || a.actualDate > todayKey)
        ) {
          return false;
        }
        if (dateWindow === 'month' && (!a.actualDate || a.actualDate < monthStart)) {
          return false;
        }
        if (
          q &&
          !a.subject.toLowerCase().includes(q) &&
          !a.disciplineName.toLowerCase().includes(q) &&
          !(a.notes || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [activities, historyPlanFilter, historyBlockFilter, historySearch, dateWindow, todayKey]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDiscipline) {
      setFormError('Crie ou selecione uma disciplina no plano antes de registrar.');
      return;
    }
    const mins = Math.max(1, Math.round(Number(minutes) || 0));
    const qDone = questionsDone.trim() ? Math.max(0, Math.round(Number(questionsDone) || 0)) : undefined;
    const qCorr = questionsCorrect.trim()
      ? Math.max(0, Math.round(Number(questionsCorrect) || 0))
      : undefined;
    const pDone = pagesDone.trim() ? Math.max(0, Math.round(Number(pagesDone) || 0)) : undefined;

    if (qDone !== undefined && qCorr !== undefined && qCorr > qDone) {
      setFormError('Os acertos não podem exceder o total de questões.');
      return;
    }

    const durationSeconds = mins * 60;
    const nowIso = new Date().toISOString();
    const startIso = new Date(Date.now() - durationSeconds * 1000).toISOString();
    const subjectLabel =
      selectedTopic?.title || freeSubject.trim() || 'Estudo dirigido';

    setSaving(true);
    setFormError(null);
    try {
      await onSaveActivity(
        {
          planId: selectedPlan?.id ?? null,
          disciplineId: effectiveDiscipline.id,
          disciplineName: effectiveDiscipline.name,
          topicId: selectedTopic?.id ?? null,
          subject: subjectLabel,
          blockType,
          durationSeconds,
          pausedSeconds: 0,
          mood: 'focado',
          focus: 4,
          plannedDate: null,
          actualDate: actualDate || todayKey,
          startedAt: startIso,
          endedAt: nowIso,
          notes: notes.trim() || undefined,
          questionsDone: qDone,
          questionsCorrect: qCorr,
          pagesDone: pDone,
        },
        { markTopicCompleted: Boolean(selectedTopic && markTopicCompleted) }
      );
      setFreeSubject('');
      setQuestionsDone('');
      setQuestionsCorrect('');
      setPagesDone('');
      setNotes('');
      setMarkTopicCompleted(false);
      onCelebrate?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao registrar atividade.');
    } finally {
      setSaving(false);
    }
  };

  const handleLaunchIntegratedTimer = () => {
    if (!effectiveDiscipline) return;
    onStartTimer({
      planId: selectedPlan?.id ?? null,
      disciplineId: effectiveDiscipline.id,
      topicId: selectedTopic?.id ?? null,
      blockType,
      discipline: effectiveDiscipline.name,
      subjectTitle: selectedTopic?.title || freeSubject.trim() || effectiveDiscipline.name,
      actionType: blockTypeToActionType(blockType),
      mode: timerModeChoice,
      targetMinutes: Math.max(10, Math.round(Number(minutes) || 45)),
      pomodoroFocusMinutes: 25,
      pomodoroShortBreakMinutes: 5,
      pomodoroLongBreakMinutes: 15,
      pomodoroCyclesBeforeLongBreak: 4,
      soundEnabled: true,
      autoStartBreaks: true,
    });
  };

  const planNameById = useMemo(() => {
    const map = new Map<string, { name: string; color?: string }>();
    for (const p of plans) map.set(p.id, { name: p.name, color: p.color });
    return map;
  }, [plans]);

  return (
    <div className="space-y-4">
      {/* Barra viva do Cronômetro / Pomodoro se ativo */}
      {activeTimer && liveMetrics && (
        <section className="rounded-xl border border-[#3a557c] bg-[#161e2b] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#22344f] text-[#8db8f2] flex items-center justify-center shrink-0">
              <Clock size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#a9c2e8]">
                <span>
                  {activeTimer.mode === 'pomodoro'
                    ? `Pomodoro · ${activeTimer.pomodoroPhase === 'focus' ? 'Foco' : 'Pausa'}`
                    : activeTimer.mode === 'countdown'
                    ? 'Regressivo'
                    : 'Cronômetro'}
                </span>
                {activeTimer.isPaused && (
                  <span className="text-amber-300">· Pausado</span>
                )}
              </div>
              <div className="text-sm font-medium text-[#edf0f5] truncate">
                {activeTimer.discipline || 'Estudo'}
                {activeTimer.subjectTitle ? ` · ${activeTimer.subjectTitle}` : ''}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="text-xl font-mono text-[#edf0f5] tabular-nums pr-1">
              {activeTimer.mode === 'stopwatch'
                ? formatClockHms(liveMetrics.activeSeconds)
                : formatClockHms(liveMetrics.remainingSeconds)}
            </span>

            {activeTimer.isPaused ? (
              <button
                type="button"
                onClick={onResumeTimer}
                className="px-3 py-1.5 rounded-lg bg-[#2e6950] hover:bg-[#377d5f] text-xs font-medium text-white inline-flex items-center gap-1"
              >
                <Play size={12} />
                <span>Retomar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onPauseTimer()}
                className="px-3 py-1.5 rounded-lg bg-[#2a3140] hover:bg-[#343c4e] text-xs text-[#dce2ee] inline-flex items-center gap-1"
              >
                <Pause size={12} />
                <span>Pausar</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRequestCompleteTimer}
              className="px-3 py-1.5 rounded-lg bg-[#2e5a96] hover:bg-[#396cb0] text-xs font-medium text-white inline-flex items-center gap-1"
            >
              <Check size={12} />
              <span>Concluir & Vincular</span>
            </button>

            {onOpenFullTimer && (
              <button
                type="button"
                onClick={onOpenFullTimer}
                className="px-2.5 py-1.5 rounded-lg border border-[#343d50] text-xs text-[#b5bfd1] hover:text-white"
              >
                Tela cheia
              </button>
            )}

            <button
              type="button"
              onClick={onCancelTimer}
              title="Descartar cronômetro"
              className="p-1.5 rounded-lg text-[#8992a3] hover:text-rose-300"
            >
              <Square size={13} />
            </button>
          </div>
        </section>
      )}

      {/* Grid Principal: Registro de Atividade (7 cols) + Metas Semanais (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Registro Manual + Lançador de Cronômetro vinculado ao Plano */}
        <section className="lg:col-span-7 rounded-xl border border-[#262a35] bg-[#16181f] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[#edf0f5] flex items-center gap-2">
                <Plus size={14} className="text-[#7ab396]" />
                <span>Registrar ou Cronometrar Atividade</span>
              </h3>
              <p className="text-[11.5px] text-[#858e9e] mt-0.5">
                Toda atividade atualiza automaticamente o tempo total e o progresso do tópico,
                disciplina e plano.
              </p>
            </div>
          </div>

          <form onSubmit={handleManualSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">Plano de Estudos</label>
                <select
                  value={selectedPlan?.id ?? ''}
                  onChange={(e) => {
                    setSelectedPlanId(e.target.value);
                    setSelectedTopicId('');
                  }}
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] focus:outline-none focus:border-[#5b87c7]"
                >
                  {plans.length === 0 ? (
                    <option value="">Sem plano ativo</option>
                  ) : (
                    plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">Disciplina *</label>
                <select
                  value={effectiveDiscipline?.id ?? ''}
                  onChange={(e) => {
                    setSelectedDisciplineId(e.target.value);
                    setSelectedTopicId('');
                  }}
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] focus:outline-none focus:border-[#5b87c7]"
                >
                  {planDisciplines.length === 0 ? (
                    <option value="">Cadastre uma disciplina</option>
                  ) : (
                    planDisciplines.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">Tópico do Plano (opc.)</label>
                <select
                  value={selectedTopicId}
                  onChange={(e) => setSelectedTopicId(e.target.value)}
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] focus:outline-none focus:border-[#5b87c7]"
                >
                  <option value="">Livre / Sem tópico fixo</option>
                  {topicsForDiscipline.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} {t.completed ? '✓' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!selectedTopic && (
              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">
                  Descrição / Assunto estudado
                </label>
                <input
                  type="text"
                  value={freeSubject}
                  onChange={(e) => setFreeSubject(e.target.value)}
                  placeholder="Ex: Revisão geral, Crase, 30 questões da banca..."
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-3 py-1.5 text-xs text-[#edf0f5] placeholder:text-[#5b6270] focus:outline-none focus:border-[#5b87c7]"
                />
              </div>
            )}

            {/* Tipo de atividade + Tempo */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
              <div className="sm:col-span-6 space-y-1.5">
                <label className="block text-[11px] text-[#959eae]">Tipo de atividade</label>
                <div className="grid grid-cols-4 gap-1">
                  {STUDY_BLOCK_OPTIONS.map((opt) => {
                    const active = blockType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBlockType(opt.id)}
                        className={`px-2 py-1.5 rounded-md border text-[11px] transition-colors truncate ${
                          active
                            ? 'border-[#5079b5] bg-[#1e2c42] text-white font-medium'
                            : 'border-[#272a35] bg-[#111319] text-[#9199a8] hover:text-[#dfe4ee]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-6 space-y-1.5">
                <label className="block text-[11px] text-[#959eae]">Tempo dedicado (min)</label>
                <div className="flex items-center gap-1.5">
                  {MINUTE_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMinutes(String(m))}
                      className={`px-2 py-1.5 rounded-md border text-[11px] tabular-nums transition-colors ${
                        Number(minutes) === m
                          ? 'border-[#5079b5] bg-[#1e2c42] text-white'
                          : 'border-[#272a35] bg-[#111319] text-[#9199a8] hover:text-[#dfe4ee]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    aria-label="Minutos"
                    className="w-16 rounded-md bg-[#101217] border border-[#2a2e39] px-2 py-1.5 text-xs text-[#edf0f5] tabular-nums focus:outline-none focus:border-[#5b87c7]"
                  />
                </div>
              </div>
            </div>

            {/* Quantidade de questões, acertos, páginas e data */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">Questões feitas</label>
                <input
                  type="number"
                  min={0}
                  value={questionsDone}
                  onChange={(e) => setQuestionsDone(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] tabular-nums focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">Acertos</label>
                <input
                  type="number"
                  min={0}
                  value={questionsCorrect}
                  onChange={(e) => setQuestionsCorrect(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] tabular-nums focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">Páginas lidas</label>
                <input
                  type="number"
                  min={0}
                  value={pagesDone}
                  onChange={(e) => setPagesDone(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] tabular-nums focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-[#959eae]">Data</label>
                <input
                  type="date"
                  value={actualDate}
                  onChange={(e) => setActualDate(e.target.value)}
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observações sobre esta sessão (opcional)..."
                className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-3 py-2 text-xs text-[#edf0f5] placeholder:text-[#5b6270] focus:outline-none focus:border-[#5b87c7]"
              />
              {selectedTopic && !selectedTopic.completed && (
                <label className="inline-flex items-center gap-2 text-xs text-[#9ec4b0] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={markTopicCompleted}
                    onChange={(e) => setMarkTopicCompleted(e.target.checked)}
                    className="rounded border-[#3a4050] bg-[#101217] text-[#4ca47d] focus:ring-0"
                  />
                  <span>Marcar tópico &ldquo;{selectedTopic.title}&rdquo; como concluído</span>
                </label>
              )}
            </div>

            {formError && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            {/* Barra de ações: Iniciar Pomodoro/Cronômetro OU Salvar Registro Manual */}
            <div className="pt-2 border-t border-[#222530] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5">
                <select
                  value={timerModeChoice}
                  onChange={(e) => setTimerModeChoice(e.target.value as TimerMode)}
                  aria-label="Modo do cronômetro"
                  className="rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#cdd4e2] focus:outline-none"
                >
                  <option value="pomodoro">Pomodoro (25/5)</option>
                  <option value="stopwatch">Cronômetro livre</option>
                  <option value="countdown">Regressiva ({minutes || 45}m)</option>
                </select>
                <button
                  type="button"
                  disabled={!effectiveDiscipline}
                  onClick={handleLaunchIntegratedTimer}
                  className="px-3 py-1.5 rounded-lg bg-[#1d2838] hover:bg-[#253347] disabled:opacity-40 border border-[#324663] text-xs text-[#b5cff2] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Play size={12} />
                  <span>Iniciar Timer</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={saving || !effectiveDiscipline}
                className="px-4 py-2 rounded-lg bg-[#2b6b50] hover:bg-[#337e5f] disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Check size={13} />
                <span>{saving ? 'Registrando...' : 'Registrar Atividade'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Metas Semanais */}
        <section className="lg:col-span-5 rounded-xl border border-[#262a35] bg-[#16181f] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[#edf0f5] flex items-center gap-2">
                <Target size={14} className="text-[#c5a673]" />
                <span>Metas Semanais</span>
              </h3>
              <p className="text-[11.5px] text-[#858e9e] mt-0.5">
                {selectedPlan ? `Plano: ${selectedPlan.name}` : 'Progresso da semana atual'}
              </p>
            </div>

            {selectedPlan && (
              <div className="flex items-center gap-1 text-xs tabular-nums">
                <button
                  type="button"
                  onClick={() =>
                    void onUpdatePlan(selectedPlan.id, {
                      weeklyGoalMinutes: Math.max(
                        60,
                        (selectedPlan.weeklyGoalMinutes || 600) - 60
                      ),
                    })
                  }
                  className="w-6 h-6 rounded border border-[#2a2e39] bg-[#111319] text-[#aeb5c4] hover:text-white"
                  title="Reduzir 1h da meta semanal"
                >
                  -
                </button>
                <span className="px-2 text-[#e2e6ef]">
                  {Math.round((selectedPlan.weeklyGoalMinutes || 600) / 60)}h/sem
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void onUpdatePlan(selectedPlan.id, {
                      weeklyGoalMinutes: Math.min(
                        6000,
                        (selectedPlan.weeklyGoalMinutes || 600) + 60
                      ),
                    })
                  }
                  className="w-6 h-6 rounded border border-[#2a2e39] bg-[#111319] text-[#aeb5c4] hover:text-white"
                  title="Aumentar 1h na meta semanal"
                >
                  +
                </button>
              </div>
            )}
          </div>

          {selectedPlanSummary && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-[#a8b0bf]">
                  {formatDurationSeconds(selectedPlanSummary.weeklySeconds)} estudados nesta semana
                </span>
                <span className="text-[#edf0f5] font-medium">
                  {selectedPlanSummary.weeklyPct}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#222631] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#5b94d8] transition-all duration-500"
                  style={{ width: `${selectedPlanSummary.weeklyPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Barras diárias Seg..Dom */}
          <div className="space-y-2 pt-2 border-t border-[#222530]">
            {weekDays.map((day) => {
              const barPct = day.mins > 0 ? Math.max(4, Math.round((day.mins / maxWeekDayMins) * 100)) : 0;
              return (
                <div key={day.key} className="flex items-center gap-2.5 text-xs tabular-nums">
                  <span
                    className={`w-8 shrink-0 ${
                      day.isToday ? 'text-[#8db8f2] font-medium' : 'text-[#848c9c]'
                    }`}
                  >
                    {day.label}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-[#111319] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        day.isToday ? 'bg-[#609ae6]' : 'bg-[#426a99]'
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <span className="w-12 text-right text-[#9aa3b2] text-[11px]">
                    {day.mins > 0 ? `${day.mins}m` : '—'}
                  </span>
                </div>
              );
            })}
          </div>

          {selectedPlanSummary && (
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#222530] text-center">
              <div className="rounded-lg bg-[#111319] px-2 py-2">
                <span className="text-[10.5px] text-[#7f8798] block">Sessões</span>
                <span className="text-sm font-medium text-[#edf0f5] tabular-nums">
                  {selectedPlanSummary.sessionsCount}
                </span>
              </div>
              <div className="rounded-lg bg-[#111319] px-2 py-2">
                <span className="text-[10.5px] text-[#7f8798] block">Questões</span>
                <span className="text-sm font-medium text-[#8fc7ab] tabular-nums">
                  {selectedPlanSummary.questionsDone}
                </span>
              </div>
              <div className="rounded-lg bg-[#111319] px-2 py-2">
                <span className="text-[10.5px] text-[#7f8798] block">Páginas</span>
                <span className="text-sm font-medium text-[#c9b187] tabular-nums">
                  {selectedPlanSummary.pagesDone}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Histórico Claro de Atividades */}
      <section className="rounded-xl border border-[#262a35] bg-[#16181f] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History size={15} className="text-[#7ca5de]" />
            <h3 className="text-sm font-medium text-[#edf0f5]">Histórico de Atividades</h3>
            <span className="text-xs text-[#828a9a] tabular-nums">
              ({filteredHistory.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6b7382]"
              />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar tópico ou nota..."
                className="rounded-lg bg-[#101217] border border-[#292d38] pl-8 pr-3 py-1.5 text-xs text-[#edf0f5] placeholder:text-[#5c6371] focus:outline-none w-44 sm:w-52"
              />
            </div>

            <select
              value={historyPlanFilter}
              onChange={(e) => setHistoryPlanFilter(e.target.value)}
              className="rounded-lg bg-[#101217] border border-[#292d38] px-2.5 py-1.5 text-xs text-[#cfd5e2] focus:outline-none"
            >
              <option value="all">Todos os planos</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              value={historyBlockFilter}
              onChange={(e) =>
                setHistoryBlockFilter(e.target.value as StudyBlockType | 'all')
              }
              className="rounded-lg bg-[#101217] border border-[#292d38] px-2.5 py-1.5 text-xs text-[#cfd5e2] focus:outline-none"
            >
              <option value="all">Todos os tipos</option>
              {STUDY_BLOCK_OPTIONS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>

            <select
              value={dateWindow}
              onChange={(e) =>
                setDateWindow(e.target.value as 'all' | 'today' | '7d' | 'month')
              }
              className="rounded-lg bg-[#101217] border border-[#292d38] px-2.5 py-1.5 text-xs text-[#cfd5e2] focus:outline-none"
            >
              <option value="all">Todo período</option>
              <option value="today">Hoje</option>
              <option value="7d">Últimos 7 dias</option>
              <option value="month">Este mês</option>
            </select>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#2a2e39] p-6 text-center text-xs text-[#848c9c]">
            Nenhuma atividade encontrada para os filtros selecionados.
          </div>
        ) : (
          <div className="divide-y divide-[#222530] border border-[#232733] rounded-lg overflow-hidden bg-[#12141a]">
            {filteredHistory.map((act) => {
              const blockMeta = getStudyBlockMeta(act.blockType);
              const linkedPlan = act.planId ? planNameById.get(act.planId) : null;
              const planColor = linkedPlan
                ? getDisciplineColorMeta(linkedPlan.color).hex
                : '#64748b';

              return (
                <div
                  key={act.id}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#e6eaf2]">
                      <span className="font-medium truncate">{act.subject}</span>
                      <span className="text-[#7c8494]">· {act.disciplineName}</span>
                      {linkedPlan && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#9ea6b5]">
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: planColor }}
                          />
                          <span>{linkedPlan.name}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#838b9b] tabular-nums">
                      <span>{blockMeta.label}</span>
                      <span>· {formatDurationSeconds(act.durationSeconds)}</span>
                      {act.questionsDone !== undefined && act.questionsDone > 0 && (
                        <span>
                          · {act.questionsDone}q
                          {act.questionsCorrect !== undefined
                            ? ` (${act.questionsCorrect} acertos)`
                            : ''}
                        </span>
                      )}
                      {act.pagesDone !== undefined && act.pagesDone > 0 && (
                        <span>· {act.pagesDone} pág</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        · <Calendar size={10} /> {formatDateBrShort(act.actualDate)}
                      </span>
                      {act.notes && (
                        <span className="text-[#959eae] truncate max-w-md">
                          · &ldquo;{act.notes}&rdquo;
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void onDeleteActivity(act.id)}
                    title="Excluir registro"
                    className="p-1.5 rounded-md text-[#798191] hover:text-rose-300 hover:bg-rose-500/10 transition-colors shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
