'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Filter,
  History,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  formatClockHms,
  formatDateBrShort,
  formatDurationSeconds,
  getDisciplineColorMeta,
  getMoodMeta,
  getStudyBlockMeta,
  STUDY_BLOCK_OPTIONS,
  STUDY_MOOD_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyDiscipline,
  type StudyMoodType,
  type StudyPlan,
} from '@/types/studyPlanner';

interface ExecutionTimerSession {
  disciplineId: string;
  planId: string | null;
  subject: string;
  blockType: StudyBlockType;
  plannedDate: string | null;
  cycleRound: number | null;
  startedAt: string;
  isPaused: boolean;
  pauseStartedAt: string | null;
  accumulatedPauseSeconds: number;
}

const EXEC_TIMER_STORAGE_KEY = 'study_execution_timer_v1';

interface StudyExecutionAndHistoryViewProps {
  disciplines: StudyDiscipline[];
  plans: StudyPlan[];
  activePlanId: string | null;
  activities: StudyActivityRecord[];
  preselectedExecution: {
    planId?: string | null;
    disciplineId?: string;
    subjectHint?: string;
    plannedDate?: string | null;
    cycleRound?: number | null;
  } | null;
  onClearPreselection: () => void;
  onSaveActivity: (activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateActivity?: (activityId: string, patch: Partial<StudyActivityRecord>) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onGoToPlans: () => void;
}

export default function StudyExecutionAndHistoryView({
  disciplines,
  plans,
  activePlanId,
  activities,
  preselectedExecution,
  onClearPreselection,
  onSaveActivity,
  onUpdateActivity,
  onDeleteActivity,
  onGoToPlans,
}: StudyExecutionAndHistoryViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Passos 1-3: configuração da atividade antes de iniciar
  const [selectedDiscId, setSelectedDiscId] = useState<string>(
    () => preselectedExecution?.disciplineId || disciplines[0]?.id || ''
  );
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    () => preselectedExecution?.planId ?? activePlanId ?? null
  );
  const [subject, setSubject] = useState<string>(() => preselectedExecution?.subjectHint || '');
  const [blockType, setBlockType] = useState<StudyBlockType>('estudo');
  const [plannedDate, setPlannedDate] = useState<string>(
    () => preselectedExecution?.plannedDate || ''
  );
  const [cycleRound, setCycleRound] = useState<number | null>(
    () => preselectedExecution?.cycleRound ?? null
  );

  // Passo 4: cronômetro em andamento
  const [runningTimer, setRunningTimer] = useState<ExecutionTimerSession | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(EXEC_TIMER_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ExecutionTimerSession) : null;
    } catch {
      return null;
    }
  });

  // Passos 5-6: fechamento da atividade (humor, foco, datas, salvar)
  const [finishedDraft, setFinishedDraft] = useState<{
    disciplineId: string;
    planId: string | null;
    subject: string;
    blockType: StudyBlockType;
    durationSeconds: number;
    pausedSeconds: number;
    startedAt: string;
    endedAt: string;
    plannedDate: string | null;
    cycleRound: number | null;
  } | null>(null);

  const [mood, setMood] = useState<StudyMoodType>('focado');
  const [objectiveInput, setObjectiveInput] = useState('');
  const [actualDate, setActualDate] = useState(() => formatLocalDateKey(new Date()));
  const [questionsDoneInput, setQuestionsDoneInput] = useState('');
  const [questionsCorrectInput, setQuestionsCorrectInput] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Filtros do histórico
  const [historySearch, setHistorySearch] = useState('');
  const [historyDiscFilter, setHistoryDiscFilter] = useState<string>('all');
  const [historyBlockFilter, setHistoryBlockFilter] = useState<StudyBlockType | 'all'>('all');

  // Edição de registro existente no histórico
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [editDiscId, setEditDiscId] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editBlockType, setEditBlockType] = useState<StudyBlockType>('estudo');
  const [editMinutes, setEditMinutes] = useState('30');
  const [editMood, setEditMood] = useState<StudyMoodType>('disciplinado');
  const [editObjective, setEditObjective] = useState('');
  const [editPlannedDate, setEditPlannedDate] = useState('');
  const [editActualDate, setEditActualDate] = useState('');
  const [editQuestionsDone, setEditQuestionsDone] = useState('');
  const [editQuestionsCorrect, setEditQuestionsCorrect] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  useEffect(() => {
    if (!runningTimer) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [runningTimer]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (runningTimer) {
        window.localStorage.setItem(EXEC_TIMER_STORAGE_KEY, JSON.stringify(runningTimer));
      } else {
        window.localStorage.removeItem(EXEC_TIMER_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }, [runningTimer]);

  useEffect(() => {
    if (!preselectedExecution) return;
    if (preselectedExecution.disciplineId) {
      setSelectedDiscId(preselectedExecution.disciplineId);
    }
    if (preselectedExecution.planId !== undefined) {
      setSelectedPlanId(preselectedExecution.planId);
    }
    if (preselectedExecution.subjectHint !== undefined) {
      setSubject(preselectedExecution.subjectHint);
    }
    if (preselectedExecution.plannedDate !== undefined) {
      setPlannedDate(preselectedExecution.plannedDate || '');
    }
    if (preselectedExecution.cycleRound !== undefined) {
      setCycleRound(preselectedExecution.cycleRound ?? null);
    }
    onClearPreselection();
  }, [preselectedExecution, onClearPreselection]);

  useEffect(() => {
    if ((!selectedDiscId || !activeDisciplines.some((d) => d.id === selectedDiscId)) && activeDisciplines.length > 0) {
      setSelectedDiscId(activeDisciplines[0].id);
    }
  }, [activeDisciplines, selectedDiscId]);

  const disciplineById = useMemo(() => {
    const map = new Map<string, StudyDiscipline>();
    for (const d of disciplines) map.set(d.id, d);
    return map;
  }, [disciplines]);

  const liveMetrics = useMemo(() => {
    if (!runningTimer) return { activeSeconds: 0, pausedSeconds: 0 };
    const startMs = Date.parse(runningTimer.startedAt);
    const elapsedSec = Math.max(
      0,
      Math.floor((nowMs - (Number.isNaN(startMs) ? nowMs : startMs)) / 1000)
    );
    let currentPauseSec = 0;
    if (runningTimer.isPaused && runningTimer.pauseStartedAt) {
      const pMs = Date.parse(runningTimer.pauseStartedAt);
      if (!Number.isNaN(pMs)) {
        currentPauseSec = Math.max(0, Math.floor((nowMs - pMs) / 1000));
      }
    }
    const pausedSeconds = (runningTimer.accumulatedPauseSeconds || 0) + currentPauseSec;
    const activeSeconds = Math.max(0, elapsedSec - pausedSeconds);
    return { activeSeconds, pausedSeconds };
  }, [runningTimer, nowMs]);

  const handleStartTimer = () => {
    if (!selectedDiscId) return;
    const nowIso = new Date().toISOString();
    setFinishedDraft(null);
    setNowMs(Date.now());
    setRunningTimer({
      disciplineId: selectedDiscId,
      planId: selectedPlanId,
      subject: subject.trim() || 'Estudo geral',
      blockType,
      plannedDate: plannedDate || null,
      cycleRound,
      startedAt: nowIso,
      isPaused: false,
      pauseStartedAt: null,
      accumulatedPauseSeconds: 0,
    });
  };

  const handleTogglePause = () => {
    if (!runningTimer) return;
    const nowIso = new Date().toISOString();
    if (!runningTimer.isPaused) {
      setRunningTimer({
        ...runningTimer,
        isPaused: true,
        pauseStartedAt: nowIso,
      });
    } else {
      const pMs = runningTimer.pauseStartedAt ? Date.parse(runningTimer.pauseStartedAt) : NaN;
      const extraPause = !Number.isNaN(pMs) ? Math.max(0, Math.floor((Date.now() - pMs) / 1000)) : 0;
      setRunningTimer({
        ...runningTimer,
        isPaused: false,
        pauseStartedAt: null,
        accumulatedPauseSeconds: (runningTimer.accumulatedPauseSeconds || 0) + extraPause,
      });
    }
  };

  const handleFinishTimer = () => {
    if (!runningTimer) return;
    const endedAt = new Date().toISOString();
    const { activeSeconds, pausedSeconds } = liveMetrics;
    setFinishedDraft({
      disciplineId: runningTimer.disciplineId,
      planId: runningTimer.planId,
      subject: runningTimer.subject,
      blockType: runningTimer.blockType,
      durationSeconds: Math.max(1, activeSeconds),
      pausedSeconds,
      startedAt: runningTimer.startedAt,
      endedAt,
      plannedDate: runningTimer.plannedDate,
      cycleRound: runningTimer.cycleRound,
    });
    setActualDate(formatLocalDateKey(new Date()));
    setRunningTimer(null);
  };

  const handleSaveCompletedActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishedDraft) return;
    const disc = disciplineById.get(finishedDraft.disciplineId);
    const doneNum = questionsDoneInput.trim()
      ? Math.max(0, Math.round(Number(questionsDoneInput) || 0))
      : undefined;
    const rawCorrect = questionsCorrectInput.trim()
      ? Math.max(0, Math.round(Number(questionsCorrectInput) || 0))
      : undefined;
    if (rawCorrect !== undefined && doneNum !== undefined && rawCorrect > doneNum) {
      setSaveError('A quantidade de acertos não pode ser maior que as questões feitas.');
      return;
    }
    setSaveError(null);
    setSaving(true);
    try {
      await onSaveActivity({
        planId: finishedDraft.planId,
        disciplineId: finishedDraft.disciplineId,
        disciplineName: disc?.name ?? 'Disciplina',
        subject: finishedDraft.subject,
        blockType: finishedDraft.blockType,
        durationSeconds: finishedDraft.durationSeconds,
        pausedSeconds: finishedDraft.pausedSeconds,
        mood,
        objective: objectiveInput.trim() || undefined,
        plannedDate: finishedDraft.plannedDate,
        actualDate,
        startedAt: finishedDraft.startedAt,
        endedAt: finishedDraft.endedAt,
        notes: notes.trim() || undefined,
        cycleRound: finishedDraft.cycleRound,
        questionsDone: doneNum,
        questionsCorrect: rawCorrect,
      });
      setFinishedDraft(null);
      setSubject('');
      setObjectiveInput('');
      setQuestionsDoneInput('');
      setQuestionsCorrectInput('');
      setNotes('');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Erro ao salvar atividade.');
    } finally {
      setSaving(false);
    }
  };

  const openEditRecord = (act: StudyActivityRecord) => {
    setEditingActivityId(act.id);
    setEditDiscId(act.disciplineId);
    setEditSubject(act.subject || '');
    setEditBlockType(act.blockType || 'estudo');
    setEditMinutes(String(Math.max(1, Math.round((act.durationSeconds || 0) / 60))));
    setEditMood(act.mood || 'disciplinado');
    setEditObjective(act.objective || '');
    setEditPlannedDate(act.plannedDate || '');
    setEditActualDate(act.actualDate || '');
    setEditQuestionsDone(act.questionsDone !== undefined ? String(act.questionsDone) : '');
    setEditQuestionsCorrect(act.questionsCorrect !== undefined ? String(act.questionsCorrect) : '');
    setEditNotes(act.notes || '');
    setEditError(null);
  };

  const handleSaveEditedRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingActivityId || !onUpdateActivity) return;
    const mins = Math.max(1, Math.round(Number(editMinutes) || 0));
    const qDone = editQuestionsDone.trim()
      ? Math.max(0, Math.round(Number(editQuestionsDone) || 0))
      : undefined;
    const qCorrect = editQuestionsCorrect.trim()
      ? Math.max(0, Math.round(Number(editQuestionsCorrect) || 0))
      : undefined;
    if (qDone !== undefined && qCorrect !== undefined && qCorrect > qDone) {
      setEditError('A quantidade de acertos não pode ser maior que as questões feitas.');
      return;
    }
    const targetDisc = disciplineById.get(editDiscId);
    setEditError(null);
    setSavingEdit(true);
    try {
      await onUpdateActivity(editingActivityId, {
        disciplineId: targetDisc?.id ?? editDiscId,
        disciplineName: targetDisc?.name ?? 'Disciplina',
        subject: editSubject.trim() || 'Estudo geral',
        blockType: editBlockType,
        durationSeconds: mins * 60,
        mood: editMood,
        objective: editObjective.trim() || undefined,
        plannedDate: editPlannedDate.trim() || null,
        actualDate: editActualDate.trim() || null,
        questionsDone: qDone,
        questionsCorrect: qCorrect,
        notes: editNotes.trim() || undefined,
      });
      setEditingActivityId(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao atualizar registro.');
    } finally {
      setSavingEdit(false);
    }
  };

  const filteredActivities = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return activities.filter((act) => {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) return false;
      if (historyBlockFilter !== 'all' && act.blockType !== historyBlockFilter) return false;
      if (
        q &&
        !act.subject.toLowerCase().includes(q) &&
        !act.disciplineName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activities, historySearch, historyDiscFilter, historyBlockFilter]);

  const historySummary = useMemo(() => {
    let totalSeconds = 0;
    const byBlock: Record<StudyBlockType, number> = {
      revisao: 0,
      estudo: 0,
      questoes: 0,
      retomada: 0,
    };
    for (const act of filteredActivities) {
      totalSeconds += act.durationSeconds || 0;
      byBlock[act.blockType] = (byBlock[act.blockType] || 0) + 1;
    }
    return { totalSeconds, byBlock, count: filteredActivities.length };
  }, [filteredActivities]);

  return (
    <div className="space-y-6">
      {/* ── ÁREA DE EXECUÇÃO (PASSOS 1 A 6) ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Clock size={15} className="text-blue-400" />
              Execução dos Estudos
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Escolha livremente disciplina, assunto e bloco. O cronômetro preenche o tempo
              automaticamente.
            </p>
          </div>
          {plans.length > 0 && !runningTimer && !finishedDraft && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Plano vinculado:</span>
              <select
                value={selectedPlanId ?? ''}
                onChange={(e) => setSelectedPlanId(e.target.value || null)}
                className="rounded-lg bg-[#16181d] border border-white/[0.09] px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
              >
                <option value="">Avulso (sem plano)</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Estado 1: Preparar e iniciar cronômetro */}
        {!runningTimer && !finishedDraft && (
          <>
            {activeDisciplines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.12] p-6 text-center space-y-3">
                <p className="text-sm text-slate-300 font-medium">
                  Cadastre sua primeira disciplina antes de iniciar uma execução.
                </p>
                <button
                  type="button"
                  onClick={onGoToPlans}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                >
                  Ir para Disciplinas & Planos
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-4">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      1. Disciplina
                    </label>
                    <select
                      value={selectedDiscId}
                      onChange={(e) => setSelectedDiscId(e.target.value)}
                      className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      {activeDisciplines.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-[11px] text-slate-400 mb-1">2. Assunto</label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Ex: Sistema Financeiro Nacional, Crase, Porcentagem..."
                      className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Data planejada (opcional)
                    </label>
                    <input
                      type="date"
                      value={plannedDate}
                      onChange={(e) => setPlannedDate(e.target.value)}
                      className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Passo 3: Escolha livre do tipo de bloco */}
                <div>
                  <label className="block text-[11px] text-slate-400 mb-2">
                    3. Tipo de Bloco (escolha livremente, sem ordem obrigatória)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {STUDY_BLOCK_OPTIONS.map((b) => {
                      const active = blockType === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setBlockType(b.id)}
                          className={`text-left rounded-xl border p-3 transition-all ${
                            active
                              ? 'border-blue-500 bg-blue-500/12 ring-1 ring-blue-500/40'
                              : 'border-white/[0.07] bg-[#16181d] hover:border-white/[0.16]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-xs font-semibold text-white">{b.label}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300">
                              {b.suggestedMinutesHint}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            {b.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleStartTimer}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-2 shadow-lg shadow-blue-600/20"
                  >
                    <Play size={14} />
                    4. Iniciar Cronômetro
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Estado 2: Cronômetro ativo */}
        {runningTimer && (
          <div className="rounded-xl bg-[#16181d] border border-blue-500/40 p-5 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-blue-300">
                  {disciplineById.get(runningTimer.disciplineId)?.name ?? 'Disciplina'}
                </span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full border ${
                    getStudyBlockMeta(runningTimer.blockType).badgeCls
                  }`}
                >
                  {getStudyBlockMeta(runningTimer.blockType).label}
                </span>
                {runningTimer.isPaused && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                    Pausado
                  </span>
                )}
              </div>
              <p className="text-sm font-medium text-white">{runningTimer.subject}</p>
              <p className="text-3xl font-mono font-bold text-white tracking-wider pt-1">
                {formatClockHms(liveMetrics.activeSeconds)}
              </p>
              {liveMetrics.pausedSeconds > 0 && (
                <p className="text-[11px] text-slate-400">
                  Tempo em pausa: {formatDurationSeconds(liveMetrics.pausedSeconds)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="px-4 py-2 rounded-lg border border-white/[0.1] bg-[#202020] hover:bg-white/[0.06] text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                {runningTimer.isPaused ? <Play size={14} /> : <Pause size={14} />}
                {runningTimer.isPaused ? 'Retomar' : 'Pausar'}
              </button>
              <button
                type="button"
                onClick={handleFinishTimer}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <CheckCircle2 size={14} />
                5. Finalizar Atividade
              </button>
              <button
                type="button"
                onClick={() => setRunningTimer(null)}
                className="px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-rose-400 inline-flex items-center gap-1"
              >
                <Square size={12} />
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Estado 3: Passo 6 — Registrar Humor, Foco e Salvar no Histórico */}
        {finishedDraft && (
          <form
            onSubmit={handleSaveCompletedActivity}
            className="rounded-xl bg-[#16181d] border border-emerald-500/40 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div>
                <h4 className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
                  <Sparkles size={14} />
                  6. Registrar Humor, Foco e Salvar
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {disciplineById.get(finishedDraft.disciplineId)?.name ?? 'Disciplina'} ·{' '}
                  {finishedDraft.subject} ·{' '}
                  <strong>{getStudyBlockMeta(finishedDraft.blockType).label}</strong>
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-slate-400 block">Minutagem efetiva</span>
                <span className="text-base font-mono font-bold text-white">
                  {formatDurationSeconds(finishedDraft.durationSeconds)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Humor</label>
                <select
                  value={mood}
                  onChange={(e) => setMood(e.target.value as StudyMoodType)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                >
                  {STUDY_MOOD_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Objetivo</label>
                <input
                  type="text"
                  value={objectiveInput}
                  onChange={(e) => setObjectiveInput(e.target.value)}
                  placeholder="Ex: Dominar o tema e fazer 20 questões"
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Data realizada</label>
                <input
                  type="date"
                  value={actualDate}
                  onChange={(e) => setActualDate(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Questões feitas (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={questionsDoneInput}
                  onChange={(e) => setQuestionsDoneInput(e.target.value)}
                  placeholder="Ex: 25"
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Acertos (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={questionsCorrectInput}
                  onChange={(e) => setQuestionsCorrectInput(e.target.value)}
                  placeholder="Ex: 20"
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Observações (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Errei 2 questões sobre Copom, revisar amanhã"
                className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>

            {saveError && <p className="text-xs text-rose-400">{saveError}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFinishedDraft(null)}
                className="px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white inline-flex items-center gap-1"
              >
                <RotateCcw size={13} />
                Descartar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Save size={14} />
                {saving ? 'Salvando...' : 'Salvar no Histórico'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* ── HISTÓRICO INDEPENDENTE DE ATIVIDADES ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <History size={15} className="text-amber-400" />
              Histórico de Atividades
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Registro independente de tudo que foi efetivamente executado.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-md bg-[#16181d] border border-white/[0.07] text-slate-300">
              {historySummary.count} registros ·{' '}
              <strong className="text-white">
                {formatDurationSeconds(historySummary.totalSeconds)}
              </strong>
            </span>
            {STUDY_BLOCK_OPTIONS.map((b) => (
              <span
                key={b.id}
                className={`px-2 py-0.5 rounded-md border text-[11px] ${b.badgeCls}`}
              >
                {b.label}: {historySummary.byBlock[b.id] || 0}
              </span>
            ))}
          </div>
        </div>

        {/* Filtros */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Buscar por assunto ou disciplina..."
              className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter size={13} className="text-slate-500 shrink-0" />
            <select
              value={historyDiscFilter}
              onChange={(e) => setHistoryDiscFilter(e.target.value)}
              className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
            >
              <option value="all">Todas as disciplinas</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <select
            value={historyBlockFilter}
            onChange={(e) => setHistoryBlockFilter(e.target.value as StudyBlockType | 'all')}
            className="w-full rounded-lg bg-[#16181d] border border-white/[0.09] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">Todos os blocos</option>
            {STUDY_BLOCK_OPTIONS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>

        {/* Painel de Edição de Registro */}
        {editingActivityId && onUpdateActivity && (
          <form
            onSubmit={handleSaveEditedRecord}
            className="rounded-xl bg-[#16181d] border border-blue-500/40 p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
              <span className="text-xs font-semibold text-blue-300 flex items-center gap-1.5">
                <Pencil size={13} />
                Editar Registro de Estudo
              </span>
              <button
                type="button"
                onClick={() => setEditingActivityId(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X size={14} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Disciplina</label>
                <select
                  value={editDiscId}
                  onChange={(e) => setEditDiscId(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  {disciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-slate-400 mb-1">Assunto</label>
                <input
                  type="text"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Bloco</label>
                <select
                  value={editBlockType}
                  onChange={(e) => setEditBlockType(e.target.value as StudyBlockType)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  {STUDY_BLOCK_OPTIONS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Tempo (minutos)</label>
                <input
                  type="number"
                  min={1}
                  value={editMinutes}
                  onChange={(e) => setEditMinutes(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Humor</label>
                <select
                  value={editMood}
                  onChange={(e) => setEditMood(e.target.value as StudyMoodType)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  {STUDY_MOOD_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Data planejada</label>
                <input
                  type="date"
                  value={editPlannedDate}
                  onChange={(e) => setEditPlannedDate(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Data realizada</label>
                <input
                  type="date"
                  value={editActualDate}
                  onChange={(e) => setEditActualDate(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3 grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Questões</label>
                  <input
                    type="number"
                    min={0}
                    value={editQuestionsDone}
                    onChange={(e) => setEditQuestionsDone(e.target.value)}
                    className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2 py-1.5 text-xs text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Acertos</label>
                  <input
                    type="number"
                    min={0}
                    value={editQuestionsCorrect}
                    onChange={(e) => setEditQuestionsCorrect(e.target.value)}
                    className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2 py-1.5 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Objetivo</label>
                <input
                  type="text"
                  value={editObjective}
                  onChange={(e) => setEditObjective(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Observações</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            {editError && <p className="text-xs text-rose-400">{editError}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingActivityId(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5"
              >
                <Save size={13} />
                {savingEdit ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </form>
        )}

        {filteredActivities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center text-xs text-slate-400">
            Nenhuma atividade registrada ainda. Inicie o cronômetro acima para gerar seu primeiro
            registro no histórico.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2 pr-3 font-medium">Disciplina</th>
                  <th className="py-2 pr-3 font-medium">Assunto</th>
                  <th className="py-2 pr-3 font-medium">Bloco</th>
                  <th className="py-2 pr-3 font-medium">Tempo</th>
                  <th className="py-2 pr-3 font-medium">Humor</th>
                  <th className="py-2 pr-3 font-medium">Objetivo</th>
                  <th className="py-2 pr-3 font-medium">Planejada</th>
                  <th className="py-2 pr-3 font-medium">Realizada</th>
                  <th className="py-2 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredActivities.map((act) => {
                  const disc = disciplineById.get(act.disciplineId);
                  const colorMeta = getDisciplineColorMeta(disc?.color);
                  const blockMeta = getStudyBlockMeta(act.blockType);
                  const moodMeta = getMoodMeta(act.mood);
                  return (
                    <tr key={act.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                          <span className="font-medium text-white">
                            {disc?.name ?? act.disciplineName}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-200">
                        <div>{act.subject}</div>
                        {act.notes && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                            {act.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] ${blockMeta.badgeCls}`}>
                          {blockMeta.label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-white">
                        {formatDurationSeconds(act.durationSeconds)}
                      </td>
                      <td className={`py-2.5 pr-3 ${moodMeta.textCls}`}>{moodMeta.label}</td>
                      <td className="py-2.5 pr-3 text-slate-300 max-w-[200px] truncate">
                        {act.objective || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-400">
                        {formatDateBrShort(act.plannedDate)}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-200">
                        {act.actualDate ? (
                          formatDateBrShort(act.actualDate)
                        ) : (
                          <span className="px-2 py-0.5 rounded-md border border-amber-400/35 bg-amber-500/10 text-[10px] font-light text-amber-200">
                            Programada
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {onUpdateActivity && (
                            <button
                              type="button"
                              onClick={() => openEditRecord(act)}
                              className="p-1.5 rounded text-slate-400 hover:text-sky-300 hover:bg-sky-500/10"
                              title="Editar registro"
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteActivity(act.id)}
                            className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                            title="Excluir registro"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
