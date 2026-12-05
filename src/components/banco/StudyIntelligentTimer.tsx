'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart2,
  Bell,
  BellOff,
  Check,
  Clock,
  Coffee,
  Compass,
  Flame,
  Hourglass,
  Link2,
  Maximize2,
  Minimize2,
  MoreVertical,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Repeat,
  Rocket,
  RotateCcw,
  Search,
  SkipForward,
  Square,
  Timer,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import StudyTimerVisualStage, {
  TIMER_ACCENT_THEMES,
  type TimerAccentTheme,
  type TimerVisualStyle,
} from './StudyTimerVisualStage';
import { ACTION_GAME_META, DisciplineBadgeIcon } from './studyPlannerGameUi';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  addDaysToDateKey,
  computeLiveTimerMetrics,
  formatClockHms,
  formatDateBrShort,
  formatDurationSeconds,
  getDifficultyMetaPlan,
  getStatusMeta,
  OBJECTIVE_SUGGESTIONS,
  STUDY_DIFFICULTY_OPTIONS,
  STUDY_MOOD_OPTIONS,
  STUDY_STATUS_OPTIONS,
  type ActiveTimerState,
  type CompletedPendingSession,
  type PomodoroPhase,
  type StudyCycleConfig,
  type StudyCycleItem,
  type StudyDifficultyType,
  type StudyMoodType,
  type StudyPlanEntry,
  type StudyPlanStatus,
  type StudySessionActionType,
  type StudyTimeSession,
  type TimerMode,
} from '@/types/studyPlanner';
import type { CreateStudyEntryInput } from '@/services/studyPlannerClient';

export interface StartIntelligentTimerOptions {
  entryId?: string | null;
  cycleItemId?: string | null;
  discipline?: string;
  subjectTitle?: string;
  actionType: StudySessionActionType;
  mode: TimerMode;
  targetMinutes: number;
  pomodoroFocusMinutes: number;
  pomodoroShortBreakMinutes: number;
  pomodoroLongBreakMinutes: number;
  pomodoroCyclesBeforeLongBreak: number;
  soundEnabled: boolean;
  autoStartBreaks: boolean;
}

interface PendingCompletionDialogProps {
  pendingCompletion: CompletedPendingSession;
  entries: StudyPlanEntry[];
  todayKey: string;
  onLinkPendingToExistingEntry: (
    entryId: string,
    enrichedSession: StudyTimeSession,
    advanceCycle: boolean
  ) => Promise<void>;
  onCreateEntryFromPendingSession: (
    input: CreateStudyEntryInput,
    advanceCycle: boolean
  ) => Promise<void>;
  onDismiss: () => void;
}

interface StudyIntelligentTimerProps {
  entries: StudyPlanEntry[];
  cycleConfig: StudyCycleConfig;
  activeTimer: ActiveTimerState | null;
  pendingCompletion: CompletedPendingSession | null;
  onStartTimer: (opts: StartIntelligentTimerOptions) => void;
  onPauseTimer: (reason?: string) => void;
  onResumeTimer: () => void;
  onAdvancePomodoroPhase: () => void;
  onResetCurrentPhase: () => void;
  onRequestCompleteTimer: () => void;
  onCancelTimer: () => void;
  onToggleSound: () => void;
  onLinkPendingToExistingEntry: (
    entryId: string,
    enrichedSession: StudyTimeSession,
    advanceCycle: boolean
  ) => Promise<void>;
  onCreateEntryFromPendingSession: (
    input: CreateStudyEntryInput,
    advanceCycle: boolean
  ) => Promise<void>;
  onDismissPendingCompletion: () => void;
}

const ACTION_LABELS: Record<StudySessionActionType, string> = {
  estudo: 'Estudo',
  revisao: 'Revisão',
  pratica: 'Prática',
  retomada: 'Retomada',
};

const PAUSE_REASONS = [
  'Água / Café',
  'Banheiro',
  'Descanso rápido',
  'Interrupção externa',
  'Anotação / Material',
];

const POMODORO_PRESETS = [
  { id: '25_5', label: '25 / 5 · Clássico', focus: 25, short: 5, long: 15 },
  { id: '50_10', label: '50 / 10 · Profundo', focus: 50, short: 10, long: 20 },
  { id: '45_15', label: '45 / 15 · Bloco', focus: 45, short: 15, long: 25 },
];

function formatIsoClock(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function phaseLabel(phase: PomodoroPhase): string {
  if (phase === 'focus') return 'Bloco de Foco';
  if (phase === 'short_break') return 'Pausa Curta';
  return 'Pausa Longa';
}

export function PendingCompletionDialog({
  pendingCompletion,
  entries,
  todayKey,
  onLinkPendingToExistingEntry,
  onCreateEntryFromPendingSession,
  onDismiss,
}: PendingCompletionDialogProps) {
  const initialSuggested = useMemo(() => {
    if (
      pendingCompletion.suggestedEntryId &&
      entries.some((e) => e.id === pendingCompletion.suggestedEntryId)
    ) {
      return { mode: 'existing' as const, entryId: pendingCompletion.suggestedEntryId };
    }
    const targetDisc = (pendingCompletion.discipline || '').trim().toLowerCase();
    if (entries.length > 0 && targetDisc) {
      const sameDisc = entries.find(
        (e) => e.discipline.toLowerCase() === targetDisc
      );
      if (sameDisc) return { mode: 'existing' as const, entryId: sameDisc.id };
    }
    return {
      mode: entries.length > 0 ? ('existing' as const) : ('create' as const),
      entryId: entries[0]?.id ?? '',
    };
  }, [entries, pendingCompletion.discipline, pendingCompletion.suggestedEntryId]);

  const act = pendingCompletion.session.actionType;
  const defaultNewStatus: StudyPlanStatus =
    act === 'revisao'
      ? 'revisado'
      : act === 'pratica'
      ? 'praticado'
      : act === 'retomada'
      ? 'retomado'
      : 'estudado';

  const [linkMode, setLinkMode] = useState<'existing' | 'create'>(initialSuggested.mode);
  const [linkSearch, setLinkSearch] = useState('');
  const [chosenEntryId, setChosenEntryId] = useState<string>(initialSuggested.entryId);
  const [moodAfter, setMoodAfter] = useState<StudyMoodType>('disciplinado');
  const [questionsDone, setQuestionsDone] = useState('');
  const [questionsCorrect, setQuestionsCorrect] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');
  const [advanceCycleOnFinish, setAdvanceCycleOnFinish] = useState<boolean>(
    Boolean(pendingCompletion.cycleItemId)
  );
  const [savingFinish, setSavingFinish] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  const [newDiscipline, setNewDiscipline] = useState(pendingCompletion.discipline || '');
  const [newTitle, setNewTitle] = useState(pendingCompletion.subjectTitle || '');
  const [newObjective, setNewObjective] = useState('');
  const [newStatus, setNewStatus] = useState<StudyPlanStatus>(defaultNewStatus);
  const [newDifficulty, setNewDifficulty] = useState<StudyDifficultyType>('moderada');
  const [newNextReviewDate, setNewNextReviewDate] = useState(() =>
    addDaysToDateKey(todayKey, 4)
  );

  const filteredEntriesForLink = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    const targetDisc = (pendingCompletion.discipline || '').trim().toLowerCase();
    return [...entries]
      .filter((e) => {
        if (!q) return true;
        return `${e.title} ${e.discipline} ${e.objective}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aMatch = targetDisc && a.discipline.toLowerCase() === targetDisc ? 1 : 0;
        const bMatch = targetDisc && b.discipline.toLowerCase() === targetDisc ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [entries, linkSearch, pendingCompletion.discipline]);

  const handleConfirmLinkExisting = async () => {
    if (!chosenEntryId) {
      setFinishError('Selecione um plano de estudos para vincular.');
      return;
    }
    setSavingFinish(true);
    setFinishError(null);
    try {
      const qDone = questionsDone.trim() ? Math.max(0, Number(questionsDone) || 0) : undefined;
      const qRight = questionsCorrect.trim()
        ? Math.max(0, Number(questionsCorrect) || 0)
        : undefined;
      const enriched: StudyTimeSession = {
        ...pendingCompletion.session,
        moodAfter,
        questionsDone: qDone,
        questionsCorrect: qRight,
        sessionNotes: sessionNotes.trim() || undefined,
      };
      await onLinkPendingToExistingEntry(
        chosenEntryId,
        enriched,
        Boolean(pendingCompletion.cycleItemId && advanceCycleOnFinish)
      );
    } catch (err) {
      setFinishError(err instanceof Error ? err.message : 'Erro ao vincular sessão.');
    } finally {
      setSavingFinish(false);
    }
  };

  const handleConfirmCreateAndLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setFinishError('Informe o assunto / conteúdo estudado para criar o plano.');
      return;
    }
    setSavingFinish(true);
    setFinishError(null);
    try {
      const qDone = questionsDone.trim() ? Math.max(0, Number(questionsDone) || 0) : undefined;
      const qRight = questionsCorrect.trim()
        ? Math.max(0, Number(questionsCorrect) || 0)
        : undefined;
      const enriched: StudyTimeSession = {
        ...pendingCompletion.session,
        moodAfter,
        questionsDone: qDone,
        questionsCorrect: qRight,
        sessionNotes: sessionNotes.trim() || undefined,
        discipline: newDiscipline.trim() || pendingCompletion.discipline || 'Geral',
        subjectHint: newTitle.trim(),
      };
      await onCreateEntryFromPendingSession(
        {
          title: newTitle.trim(),
          discipline: newDiscipline.trim() || 'Geral',
          objective: newObjective.trim(),
          status: newStatus,
          difficulty: newDifficulty,
          mood: moodAfter,
          scheduledDate: todayKey,
          actualDate: todayKey,
          nextReviewDate:
            newNextReviewDate.trim() ||
            addDaysToDateKey(todayKey, getDifficultyMetaPlan(newDifficulty).suggestedNextDays),
          notes: sessionNotes.trim(),
          initialSession: enriched,
        },
        Boolean(pendingCompletion.cycleItemId && advanceCycleOnFinish)
      );
    } catch (err) {
      setFinishError(err instanceof Error ? err.message : 'Erro ao criar plano.');
    } finally {
      setSavingFinish(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#202020] border border-white/[0.1] p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.07]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
              <Check size={14} />
              <span>Sessão Finalizada — Registrar e Vincular</span>
            </div>
            <h3 className="text-lg font-semibold text-white">
              Vincule a um Plano de Estudos ou Crie um Novo
            </h3>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
          >
            <X size={16} />
          </button>
        </div>

        {/* Resumo automático capturado pelo temporizador */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2">
            <div className="text-[10.5px] text-slate-400">Tempo Líquido</div>
            <div className="text-sm font-semibold text-emerald-300 font-mono tabular-nums">
              {formatDurationSeconds(pendingCompletion.session.activeSeconds)}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2">
            <div className="text-[10.5px] text-slate-400">Pausas</div>
            <div className="text-sm font-semibold text-amber-300 font-mono tabular-nums">
              {pendingCompletion.session.pauseCount} (
              {formatDurationSeconds(pendingCompletion.session.pausedSeconds)})
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2">
            <div className="text-[10.5px] text-slate-400">Horário</div>
            <div className="text-[11px] font-mono text-slate-200 tabular-nums mt-0.5">
              {formatIsoClock(pendingCompletion.session.startedAt).slice(0, 5)} →{' '}
              {formatIsoClock(pendingCompletion.session.endedAt).slice(0, 5)}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2">
            <div className="text-[10.5px] text-slate-400">Modo / Ciclos</div>
            <div className="text-xs font-mono text-slate-200 mt-0.5">
              {pendingCompletion.session.timerMode === 'pomodoro'
                ? `Pomodoro (${pendingCompletion.session.pomodoroCyclesCompleted ?? 0}c)`
                : pendingCompletion.session.timerMode === 'countdown'
                ? 'Meta'
                : 'Livre'}
            </div>
          </div>
        </div>

        {/* Humor, questões & notas da sessão */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">
              Humor ao concluir
            </label>
            <select
              value={moodAfter}
              onChange={(e) => setMoodAfter(e.target.value as StudyMoodType)}
              className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
            >
              {STUDY_MOOD_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Questões feitas (opc.)
            </label>
            <input
              type="number"
              min={0}
              value={questionsDone}
              onChange={(e) => setQuestionsDone(e.target.value)}
              placeholder="0"
              className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Acertos (opc.)
            </label>
            <input
              type="number"
              min={0}
              value={questionsCorrect}
              onChange={(e) => setQuestionsCorrect(e.target.value)}
              placeholder="0"
              className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
            />
          </div>
          <div className="sm:col-span-4">
            <input
              type="text"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder="Anotação rápida do que rendeu ou ficou pendente nesta sessão (opcional)..."
              className="w-full h-8 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
            />
          </div>
        </div>

        {pendingCompletion.cycleItemId && (
          <label className="flex items-center gap-2 text-xs text-blue-200 cursor-pointer">
            <input
              type="checkbox"
              checked={advanceCycleOnFinish}
              onChange={(e) => setAdvanceCycleOnFinish(e.target.checked)}
            />
            <span>Avançar automaticamente para a próxima matéria do Ciclo de Estudos</span>
          </label>
        )}

        {finishError && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {finishError}
          </div>
        )}

        {/* Alternância: Vincular a Existente OU Criar Novo */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#16181d] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setLinkMode('existing')}
            className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              linkMode === 'existing'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Link2 size={13} />
            <span>Vincular a Plano Existente ({entries.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setLinkMode('create')}
            className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
              linkMode === 'create'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Plus size={13} />
            <span>Criar Novo Plano Agora</span>
          </button>
        </div>

        {linkMode === 'existing' ? (
          <div className="space-y-3">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="text"
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
                placeholder="Filtrar plano existente por matéria ou assunto..."
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-white"
              />
            </div>

            {filteredEntriesForLink.length === 0 ? (
              <div className="p-4 rounded-lg border border-dashed border-white/[0.08] bg-[#181a1f] text-center space-y-2">
                <p className="text-xs text-slate-400">
                  Nenhum plano encontrado para vincular.
                </p>
                <button
                  type="button"
                  onClick={() => setLinkMode('create')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                >
                  Criar Novo Plano Agora
                </button>
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {filteredEntriesForLink.map((entry) => {
                  const selected = chosenEntryId === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setChosenEntryId(entry.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                        selected
                          ? 'border-blue-500/60 bg-blue-500/12'
                          : 'border-white/[0.07] bg-[#181a1f] hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">
                          {entry.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {entry.discipline} · {getStatusMeta(entry.status).label} · Prog:{' '}
                          {formatDateBrShort(entry.scheduledDate)}
                        </div>
                      </div>
                      {selected && <Check size={14} className="text-blue-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="px-3.5 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={savingFinish || !chosenEntryId}
                onClick={() => void handleConfirmLinkExisting()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <span>{savingFinish ? 'Vinculando...' : 'Salvar no Plano Selecionado'}</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmCreateAndLink} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Matéria / Disciplina
                </label>
                <input
                  type="text"
                  value={newDiscipline}
                  onChange={(e) => setNewDiscipline(e.target.value)}
                  placeholder="Ex: Direito Constitucional"
                  className="w-full h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Assunto Estudado *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ex: Controle de Constitucionalidade"
                  className="w-full h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Status Resultante
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as StudyPlanStatus)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                >
                  {STUDY_STATUS_OPTIONS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Dificuldade Percebida
                </label>
                <select
                  value={newDifficulty}
                  onChange={(e) => {
                    const d = e.target.value as StudyDifficultyType;
                    setNewDifficulty(d);
                    setNewNextReviewDate(
                      addDaysToDateKey(todayKey, getDifficultyMetaPlan(d).suggestedNextDays)
                    );
                  }}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                >
                  {STUDY_DIFFICULTY_OPTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label} (+{d.suggestedNextDays}d)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Objetivo / Finalidade (opcional)
                </label>
                <input
                  type="text"
                  value={newObjective}
                  onChange={(e) => setNewObjective(e.target.value)}
                  list="timer-objective-suggestions"
                  placeholder="Ex: Revisão ativa"
                  className="w-full h-9 px-3 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs text-white"
                />
                <datalist id="timer-objective-suggestions">
                  {OBJECTIVE_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Próxima Revisão (Automática)
                </label>
                <input
                  type="date"
                  value={newNextReviewDate}
                  onChange={(e) => setNewNextReviewDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#16181d] border border-white/[0.09] text-xs font-mono text-white"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="px-3.5 py-2 rounded-lg border border-white/[0.09] text-xs text-slate-300"
              >
                Descartar
              </button>
              <button
                type="submit"
                disabled={savingFinish}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Check size={13} />
                <span>{savingFinish ? 'Criando...' : 'Criar Plano e Vincular Sessão'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function StudyIntelligentTimer({
  entries,
  cycleConfig,
  activeTimer,
  pendingCompletion,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onAdvancePomodoroPhase,
  onResetCurrentPhase,
  onRequestCompleteTimer,
  onCancelTimer,
  onToggleSound,
  onLinkPendingToExistingEntry,
  onCreateEntryFromPendingSession,
  onDismissPendingCompletion,
}: StudyIntelligentTimerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [mode, setMode] = useState<TimerMode>('pomodoro');
  const [actionType, setActionType] = useState<StudySessionActionType>('estudo');
  const [targetMinutes, setTargetMinutes] = useState<number>(50);
  const [pomoFocus, setPomoFocus] = useState<number>(25);
  const [pomoShortBreak, setPomoShortBreak] = useState<number>(5);
  const [pomoLongBreak, setPomoLongBreak] = useState<number>(15);
  const [pomoCyclesLong, setPomoCyclesLong] = useState<number>(4);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [autoStartBreaks, setAutoStartBreaks] = useState<boolean>(true);

  const [sourceKind, setSourceKind] = useState<'free' | 'cycle' | 'entry'>(() =>
    cycleConfig.items.length > 0 ? 'cycle' : 'free'
  );
  const [selectedCycleItemId, setSelectedCycleItemId] = useState<string>(() => {
    const cur = cycleConfig.items[cycleConfig.currentCycleIndex] ?? cycleConfig.items[0];
    return cur?.id ?? '';
  });
  const [selectedEntryId, setSelectedEntryId] = useState<string>('');
  const [freeDiscipline, setFreeDiscipline] = useState<string>('');
  const [freeSubjectTitle, setFreeSubjectTitle] = useState<string>('');

  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [customPauseReason, setCustomPauseReason] = useState('');
  const [view3D, setView3D] = useState(true);
  const [showSetup3D, setShowSetup3D] = useState(true);
  const [visualStyle, setVisualStyle] = useState<TimerVisualStyle>('orbital');
  const [accentTheme, setAccentTheme] = useState<TimerAccentTheme>('sky');
  const [fullscreenFocus, setFullscreenFocus] = useState(false);
  const [setupPrefsOpen, setSetupPrefsOpen] = useState(false);
  const [activeMenuOpen, setActiveMenuOpen] = useState(false);

  useEffect(() => {
    const ms = activeTimer ? 1000 : 15000;
    const id = setInterval(() => setNowMs(Date.now()), ms);
    return () => clearInterval(id);
  }, [activeTimer]);

  const todayKey = useMemo(() => formatLocalDateKey(new Date(nowMs)), [nowMs]);

  const currentCycleItem: StudyCycleItem | null = useMemo(() => {
    if (cycleConfig.items.length === 0) return null;
    return (
      cycleConfig.items.find((i) => i.id === selectedCycleItemId) ??
      cycleConfig.items[cycleConfig.currentCycleIndex] ??
      cycleConfig.items[0] ??
      null
    );
  }, [cycleConfig.items, cycleConfig.currentCycleIndex, selectedCycleItemId]);

  const selectedPlanEntry = useMemo(
    () => entries.find((e) => e.id === selectedEntryId) ?? null,
    [entries, selectedEntryId]
  );

  const live = useMemo(
    () => (activeTimer ? computeLiveTimerMetrics(activeTimer, nowMs) : null),
    [activeTimer, nowMs]
  );

  const activeLinkedEntry = useMemo(
    () =>
      activeTimer?.entryId
        ? entries.find((e) => e.id === activeTimer.entryId) ?? null
        : null,
    [activeTimer, entries]
  );

  const handleStartConfigured = () => {
    let entryId: string | null = null;
    let cycleItemId: string | null = null;
    let discipline = freeDiscipline.trim();
    let subjectTitle = freeSubjectTitle.trim();
    let resolvedAction = actionType;
    let resolvedTargetMinutes = targetMinutes;

    if (sourceKind === 'cycle' && currentCycleItem) {
      cycleItemId = currentCycleItem.id;
      discipline = currentCycleItem.discipline;
      subjectTitle = freeSubjectTitle.trim() || `Ciclo: ${currentCycleItem.discipline}`;
      resolvedAction = currentCycleItem.defaultActionType;
      if (mode === 'countdown') {
        resolvedTargetMinutes = currentCycleItem.targetMinutes || targetMinutes;
      }
    } else if (sourceKind === 'entry' && selectedPlanEntry) {
      entryId = selectedPlanEntry.id;
      discipline = selectedPlanEntry.discipline;
      subjectTitle = selectedPlanEntry.title;
      resolvedAction = getStatusMeta(selectedPlanEntry.status).actionType;
    }

    onStartTimer({
      entryId,
      cycleItemId,
      discipline: discipline || undefined,
      subjectTitle: subjectTitle || undefined,
      actionType: resolvedAction,
      mode,
      targetMinutes: resolvedTargetMinutes,
      pomodoroFocusMinutes: pomoFocus,
      pomodoroShortBreakMinutes: pomoShortBreak,
      pomodoroLongBreakMinutes: pomoLongBreak,
      pomodoroCyclesBeforeLongBreak: pomoCyclesLong,
      soundEnabled,
      autoStartBreaks,
    });
  };

  const ringRadius = 92;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringDashOffset = live
    ? activeTimer?.mode === 'stopwatch'
      ? ringCirc * (1 - ((live.activeSeconds % 3600) / 3600))
      : ringCirc * (1 - live.progressRatio)
    : 0;

  const activeDisplayText =
    activeTimer && live
      ? activeTimer.mode === 'stopwatch'
        ? formatClockHms(live.activeSeconds)
        : activeTimer.mode === 'countdown' && live.isPhaseFinished
        ? `+${formatClockHms(live.phaseActiveSeconds - live.phaseLimitSeconds)}`
        : formatClockHms(live.remainingSeconds)
      : mode === 'pomodoro'
      ? formatClockHms(pomoFocus * 60)
      : mode === 'countdown'
      ? formatClockHms(targetMinutes * 60)
      : '00:00:00';

  const activePhaseBadge =
    activeTimer && live
      ? activeTimer.isPaused
        ? 'Pausado'
        : activeTimer.mode === 'pomodoro'
        ? phaseLabel(activeTimer.pomodoroPhase)
        : activeTimer.mode === 'countdown'
        ? live.isPhaseFinished
          ? 'Meta Batida'
          : 'Meta Fixa'
        : 'Contagem Livre'
      : mode === 'pomodoro'
      ? `Pomodoro ${pomoFocus}/${pomoShortBreak}`
      : mode === 'countdown'
      ? `Meta ${targetMinutes}m`
      : 'Contagem Livre';

  const activeProgress3D =
    activeTimer && live
      ? activeTimer.mode === 'stopwatch'
        ? (live.activeSeconds % 3600) / 3600
        : live.progressRatio
      : 0.72;

  return (
    <div className="space-y-5">
      {activeTimer && live ? (
        <section className="rounded-xl bg-[#202020] border border-white/[0.08] p-4 sm:p-6 space-y-5">
          {/* Cabeçalho limpo do Cronômetro Ativo */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-blue-500/40 bg-blue-500/15 text-blue-300 flex items-center justify-center shrink-0">
                <Clock size={19} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-semibold text-white truncate">
                  {activeLinkedEntry?.title ||
                    activeTimer.subjectTitle ||
                    activeTimer.discipline ||
                    'Cronômetro'}
                </h3>
                <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400 font-mono tabular-nums">
                  <span className="text-blue-300">{ACTION_LABELS[activeTimer.actionType]}</span>
                  <span className="text-slate-600">·</span>
                  <span>Início {formatIsoClock(activeTimer.startedAt).slice(0, 5)}</span>
                </div>
              </div>
            </div>

            <div className="relative flex items-center gap-1.5 shrink-0">
              {view3D && (
                <button
                  type="button"
                  onClick={() => setFullscreenFocus((v) => !v)}
                  title={fullscreenFocus ? 'Restaurar' : 'Tela cheia'}
                  className="w-8 h-8 rounded-lg border border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300 flex items-center justify-center transition-colors"
                >
                  {fullscreenFocus ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveMenuOpen((v) => !v)}
                title="Preferências e opções da sessão"
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                  activeMenuOpen
                    ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                    : 'border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300'
                }`}
              >
                <MoreVertical size={15} />
              </button>

              {activeMenuOpen && (
                <div className="absolute right-0 top-10 z-30 w-64 rounded-xl border border-white/[0.12] bg-[#16181d] p-3 shadow-2xl space-y-2.5 text-xs">
                  {view3D && (
                    <div className="space-y-2 pb-2 border-b border-white/[0.07]">
                      <div className="text-[11px] font-medium text-slate-400">Visor & Cor</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'orbital', label: 'Orbital', Icon: Compass },
                            { id: 'cockpit', label: 'Painel', Icon: BarChart2 },
                            { id: 'zen', label: 'Zen', Icon: Activity },
                          ] as const
                        ).map(({ id, label, Icon }) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setVisualStyle(id)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1 border transition-colors ${
                              visualStyle === id
                                ? 'border-sky-500/50 bg-sky-500/20 text-white'
                                : 'border-white/[0.07] bg-[#12151c] text-slate-400 hover:text-white'
                            }`}
                          >
                            <Icon size={11} />
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(Object.keys(TIMER_ACCENT_THEMES) as TimerAccentTheme[]).map((tid) => {
                          const spec = TIMER_ACCENT_THEMES[tid];
                          return (
                            <button
                              key={tid}
                              type="button"
                              onClick={() => setAccentTheme(tid)}
                              className={`px-1.5 py-1 rounded border text-[10px] flex items-center justify-center gap-1 ${
                                accentTheme === tid
                                  ? 'border-white text-white bg-white/[0.08]'
                                  : 'border-white/[0.08] text-slate-400 hover:text-white'
                              }`}
                            >
                              <span
                                className="w-2 h-2 rounded-sm shrink-0"
                                style={{ backgroundColor: spec.primary }}
                              />
                              <span>{spec.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setView3D((v) => !v);
                        setActiveMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center gap-2 text-left"
                    >
                      <Compass size={13} className="text-sky-400" />
                      <span>{view3D ? 'Usar Anel Simples' : 'Usar Visor Completo'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onToggleSound();
                        setActiveMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center gap-2 text-left"
                    >
                      {activeTimer.soundEnabled ? (
                        <>
                          <Bell size={13} className="text-blue-400" />
                          <span>Som ativo (Silenciar)</span>
                        </>
                      ) : (
                        <>
                          <BellOff size={13} className="text-slate-500" />
                          <span>Mudo (Ativar som)</span>
                        </>
                      )}
                    </button>

                    {activeTimer.mode === 'pomodoro' && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetCurrentPhase();
                          setActiveMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center gap-2 text-left"
                      >
                        <RotateCcw size={13} className="text-slate-400" />
                        <span>Reiniciar fase</span>
                      </button>
                    )}

                    {!activeTimer.isPaused && (
                      <button
                        type="button"
                        onClick={() => {
                          setPauseMenuOpen((v) => !v);
                          setActiveMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-amber-200 flex items-center gap-2 text-left"
                      >
                        <Pause size={13} />
                        <span>Pausar com motivo...</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-1 border-t border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMenuOpen(false);
                        onCancelTimer();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-rose-300 flex items-center gap-2 text-left"
                    >
                      <Trash2 size={13} />
                      <span>Descartar sessão</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {view3D ? (
            <StudyTimerVisualStage
              isActive={true}
              isPaused={activeTimer.isPaused}
              mode={activeTimer.mode}
              pomodoroPhase={activeTimer.pomodoroPhase}
              pomodoroCyclesCompleted={activeTimer.pomodoroCyclesCompleted}
              pomodoroCyclesBeforeLongBreak={activeTimer.pomodoroCyclesBeforeLongBreak}
              displayTimeText={activeDisplayText}
              activeSeconds={live.activeSeconds}
              pausedSeconds={live.pausedSeconds}
              pauseCount={live.pauseCount}
              pauses={activeTimer.pauses}
              progressRatio={activeProgress3D}
              title={
                activeLinkedEntry?.title ||
                activeTimer.subjectTitle ||
                activeTimer.discipline ||
                'Sessão de Estudo'
              }
              subtitle={
                activeLinkedEntry?.discipline ||
                activeTimer.discipline ||
                ACTION_LABELS[activeTimer.actionType]
              }
              phaseBadge={activePhaseBadge}
              isGoalReached={activeTimer.mode === 'countdown' && live.isPhaseFinished}
              hideHeader={true}
              visualStyle={visualStyle}
              onChangeVisualStyle={setVisualStyle}
              accentTheme={accentTheme}
              onChangeAccentTheme={setAccentTheme}
              fullscreenFocus={fullscreenFocus}
              onToggleFullscreen={() => setFullscreenFocus((v) => !v)}
              onPause={() => onPauseTimer('Pausa manual')}
              onResume={onResumeTimer}
              onAdvancePhase={onAdvancePomodoroPhase}
              onComplete={onRequestCompleteTimer}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-4">
              <div className="relative w-[220px] h-[220px] flex items-center justify-center">
                <svg
                  className="w-full h-full -rotate-90"
                  viewBox="0 0 210 210"
                  aria-hidden="true"
                >
                  <circle
                    cx="105"
                    cy="105"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="8"
                  />
                  <circle
                    cx="105"
                    cy="105"
                    r={ringRadius}
                    fill="none"
                    stroke={
                      activeTimer.isPaused
                        ? '#f59e0b'
                        : activeTimer.mode === 'pomodoro' &&
                          activeTimer.pomodoroPhase !== 'focus'
                        ? '#10b981'
                        : '#3b82f6'
                    }
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringDashOffset}
                    className="transition-all duration-500"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                  <span className="text-[11px] font-medium text-slate-400">
                    {activePhaseBadge}
                  </span>

                  <div className="text-3xl sm:text-4xl font-semibold text-white font-mono tabular-nums tracking-tight mt-1">
                    {activeDisplayText}
                  </div>

                  <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-1.5">
                    {formatClockHms(live.activeSeconds)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-4">
            {!view3D && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Líquido</div>
                  <div className="text-base font-semibold text-white font-mono tabular-nums mt-0.5">
                    {formatClockHms(live.activeSeconds)}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Pausado</div>
                  <div className="text-base font-semibold text-amber-300 font-mono tabular-nums mt-0.5">
                    {formatClockHms(live.pausedSeconds)}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Pausas</div>
                  <div className="text-base font-semibold text-white font-mono tabular-nums mt-0.5">
                    {live.pauseCount}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-[#181a1f] px-3 py-2.5">
                  <div className="text-[10.5px] text-slate-400">Pomodoros</div>
                  <div className="text-base font-semibold text-emerald-300 font-mono tabular-nums mt-0.5">
                    {activeTimer.pomodoroCyclesCompleted}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {activeTimer.isPaused ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPauseMenuOpen(false);
                      onResumeTimer();
                    }}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Play size={13} />
                    <span>Retomar</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onPauseTimer('Pausa manual')}
                      className="px-4 py-2 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Pause size={13} />
                      <span>Pausar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPauseTimer('Água / Café')}
                      className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#181a1f] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <Coffee size={13} className="text-amber-300" />
                      <span>Café</span>
                    </button>
                  </>
                )}

                {activeTimer.mode === 'pomodoro' && (
                  <button
                    type="button"
                    onClick={onAdvancePomodoroPhase}
                    className="px-3 py-2 rounded-lg border border-white/[0.09] bg-[#181a1f] hover:bg-white/[0.06] text-xs text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <SkipForward size={13} className="text-blue-400" />
                    <span>
                      {activeTimer.pomodoroPhase === 'focus' ? 'Descanso' : 'Foco'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onRequestCompleteTimer}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Square size={12} />
                  <span>Concluir & Vincular</span>
                </button>
              </div>

              {pauseMenuOpen && !activeTimer.isPaused && (
                <div className="p-3 rounded-lg border border-white/[0.08] bg-[#181a1f] space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PAUSE_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => {
                          onPauseTimer(reason);
                          setPauseMenuOpen(false);
                        }}
                        className="px-2.5 py-1 rounded-md border border-white/[0.1] bg-[#202020] hover:bg-white/[0.07] text-[11px] text-slate-200"
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customPauseReason}
                      onChange={(e) => setCustomPauseReason(e.target.value)}
                      placeholder="Motivo..."
                      className="flex-1 h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.08] text-xs text-white focus:outline-none focus:border-blue-500/60"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onPauseTimer(customPauseReason.trim() || 'Pausa manual');
                        setCustomPauseReason('');
                        setPauseMenuOpen(false);
                      }}
                      className="h-8 px-3 rounded bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium"
                    >
                      Pausar
                    </button>
                  </div>
                </div>
              )}
            </div>

            {activeTimer.pauses.length > 0 && (
              <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-2">
                {activeTimer.pauses.map((p, idx) => (
                  <div
                    key={`live-p-${idx}`}
                    className="px-2.5 py-1 rounded-md border border-white/[0.07] bg-[#181a1f] text-[11px] font-mono text-slate-300 tabular-nums"
                  >
                    #{idx + 1} · {formatIsoClock(p.pausedAt).slice(0, 5)} →{' '}
                    {p.resumedAt ? formatIsoClock(p.resumedAt).slice(0, 5) : 'pausa'}
                    {p.reason ? (
                      <span className="font-sans text-slate-400 ml-1.5">
                        ({p.reason})
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 space-y-5">
          {/* Topo único do Card do Cronômetro */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-sky-500/35 bg-sky-500/12 text-sky-300 flex items-center justify-center shrink-0">
                <Clock size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-semibold text-white truncate">
                  {sourceKind === 'cycle' && currentCycleItem
                    ? currentCycleItem.discipline
                    : sourceKind === 'entry' && selectedPlanEntry
                    ? selectedPlanEntry.title
                    : freeSubjectTitle.trim() || freeDiscipline.trim() || 'Cronômetro'}
                </h3>
                <div className="text-[11px] font-mono text-sky-300 tabular-nums">
                  {activePhaseBadge} · {ACTION_LABELS[actionType]}
                </div>
              </div>
            </div>

            <div className="relative flex items-center gap-1.5 shrink-0">
              {showSetup3D && (
                <button
                  type="button"
                  onClick={() => setFullscreenFocus((v) => !v)}
                  title={fullscreenFocus ? 'Restaurar' : 'Tela cheia'}
                  className="w-8 h-8 rounded-lg border border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300 flex items-center justify-center transition-colors"
                >
                  {fullscreenFocus ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSetupPrefsOpen((v) => !v)}
                title="Preferências do Cronômetro"
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                  setupPrefsOpen
                    ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                    : 'border-white/[0.09] bg-[#16181d] hover:bg-white/[0.06] text-slate-300'
                }`}
              >
                <MoreVertical size={15} />
              </button>

              {setupPrefsOpen && (
                <div className="absolute right-0 top-10 z-30 w-72 rounded-xl border border-white/[0.12] bg-[#16181d] p-4 shadow-2xl space-y-3.5 text-xs">
                  <div className="text-[11px] font-semibold text-slate-200">
                    Preferências do Cronômetro
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setShowSetup3D((v) => !v)}
                      className="w-full px-2.5 py-2 rounded-lg border border-white/[0.07] bg-[#12151c] hover:bg-white/[0.04] flex items-center justify-between text-slate-200"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Compass size={13} className="text-sky-400" />
                        <span>Painel visual</span>
                      </span>
                      <span className="text-[11px] font-mono text-sky-300">
                        {showSetup3D ? 'Ativo' : 'Oculto'}
                      </span>
                    </button>

                    {showSetup3D && (
                      <div className="p-2 rounded-lg border border-white/[0.07] bg-[#12151c] space-y-2">
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'orbital', label: 'Orbital', Icon: Compass },
                              { id: 'cockpit', label: 'Painel', Icon: BarChart2 },
                              { id: 'zen', label: 'Zen', Icon: Activity },
                            ] as const
                          ).map(({ id, label, Icon }) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setVisualStyle(id)}
                              className={`px-2 py-1.5 rounded text-[11px] font-medium inline-flex items-center justify-center gap-1 border ${
                                visualStyle === id
                                  ? 'border-sky-500/50 bg-sky-500/20 text-white'
                                  : 'border-white/[0.07] bg-[#0e1118] text-slate-400 hover:text-white'
                              }`}
                            >
                              <Icon size={11} />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {(Object.keys(TIMER_ACCENT_THEMES) as TimerAccentTheme[]).map((tid) => {
                            const spec = TIMER_ACCENT_THEMES[tid];
                            return (
                              <button
                                key={tid}
                                type="button"
                                onClick={() => setAccentTheme(tid)}
                                className={`px-1.5 py-1 rounded border text-[10px] flex items-center justify-center gap-1 ${
                                  accentTheme === tid
                                    ? 'border-white text-white bg-white/[0.08]'
                                    : 'border-white/[0.08] text-slate-400 hover:text-white'
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-sm shrink-0"
                                  style={{ backgroundColor: spec.primary }}
                                />
                                <span>{spec.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setSoundEnabled((v) => !v)}
                      className="w-full px-2.5 py-2 rounded-lg border border-white/[0.07] bg-[#12151c] hover:bg-white/[0.04] flex items-center justify-between text-slate-200"
                    >
                      <span className="inline-flex items-center gap-2">
                        {soundEnabled ? (
                          <Bell size={13} className="text-blue-400" />
                        ) : (
                          <BellOff size={13} className="text-slate-500" />
                        )}
                        <span>Alerta sonoro</span>
                      </span>
                      <span className="text-[11px] font-mono text-blue-300">
                        {soundEnabled ? 'Ativo' : 'Mudo'}
                      </span>
                    </button>
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.07] space-y-2.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      Tempos Pomodoro (min)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Foco
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={180}
                          value={pomoFocus}
                          onChange={(e) =>
                            setPomoFocus(Math.max(5, Number(e.target.value) || 25))
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Pausa Curta
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={pomoShortBreak}
                          onChange={(e) =>
                            setPomoShortBreak(Math.max(1, Number(e.target.value) || 5))
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Pausa Longa
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={60}
                          value={pomoLongBreak}
                          onChange={(e) =>
                            setPomoLongBreak(Math.max(5, Number(e.target.value) || 15))
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Ciclos Longa
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={8}
                          value={pomoCyclesLong}
                          onChange={(e) =>
                            setPomoCyclesLong(Math.max(2, Number(e.target.value) || 4))
                          }
                          className="w-full h-8 px-2 rounded bg-[#101218] border border-white/[0.09] text-xs font-mono text-white"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={autoStartBreaks}
                        onChange={(e) => setAutoStartBreaks(e.target.checked)}
                        className="rounded border-white/20 bg-[#101218]"
                      />
                      <span>Troca automática foco/descanso</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>

          {showSetup3D && (
            <StudyTimerVisualStage
              isActive={false}
              isPaused={false}
              mode={mode}
              pomodoroPhase="focus"
              pomodoroCyclesCompleted={0}
              pomodoroCyclesBeforeLongBreak={pomoCyclesLong}
              displayTimeText={activeDisplayText}
              activeSeconds={0}
              pausedSeconds={0}
              pauseCount={0}
              progressRatio={activeProgress3D}
              title={
                sourceKind === 'cycle' && currentCycleItem
                  ? currentCycleItem.discipline
                  : sourceKind === 'entry' && selectedPlanEntry
                  ? selectedPlanEntry.title
                  : freeSubjectTitle.trim() || freeDiscipline.trim() || 'Cronômetro'
              }
              subtitle={
                sourceKind === 'cycle' && currentCycleItem
                  ? currentCycleItem.discipline
                  : sourceKind === 'entry' && selectedPlanEntry
                  ? selectedPlanEntry.discipline
                  : freeDiscipline.trim() || ACTION_LABELS[actionType]
              }
              phaseBadge={activePhaseBadge}
              hideHeader={true}
              visualStyle={visualStyle}
              onChangeVisualStyle={setVisualStyle}
              accentTheme={accentTheme}
              onChangeAccentTheme={setAccentTheme}
              fullscreenFocus={fullscreenFocus}
              onToggleFullscreen={() => setFullscreenFocus((v) => !v)}
            />
          )}

          {/* Configuração Estruturada em 3 Blocos Claros */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 space-y-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                1. Modo de Contagem
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pomodoro', label: 'Pomodoro', Icon: Flame, iconCls: 'text-amber-300' },
                    { id: 'countdown', label: 'Meta Fixa', Icon: Hourglass, iconCls: 'text-sky-300' },
                    { id: 'stopwatch', label: 'Contagem Livre', Icon: Timer, iconCls: 'text-emerald-300' },
                  ] as const
                ).map((m) => {
                  const ModeIcon = m.Icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className={`px-2.5 py-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        mode === m.id
                          ? 'border-blue-500/60 bg-blue-500/12 text-white'
                          : 'border-white/[0.08] bg-[#181a1f] text-slate-300 hover:bg-white/[0.05]'
                      }`}
                    >
                      <ModeIcon size={14} className={m.iconCls} />
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {mode === 'pomodoro' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] flex flex-wrap items-center gap-1.5">
                  {POMODORO_PRESETS.map((pr) => {
                    const active =
                      pomoFocus === pr.focus &&
                      pomoShortBreak === pr.short &&
                      pomoLongBreak === pr.long;
                    return (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => {
                          setPomoFocus(pr.focus);
                          setPomoShortBreak(pr.short);
                          setPomoLongBreak(pr.long);
                        }}
                        className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
                          active
                            ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                            : 'border-white/[0.08] bg-[#202020] text-slate-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        {pr.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {mode === 'countdown' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] flex flex-wrap items-center gap-1.5">
                  {[25, 45, 50, 60, 90, 120].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTargetMinutes(m)}
                      className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono border ${
                        targetMinutes === m
                          ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                          : 'border-white/[0.08] bg-[#202020] text-slate-300'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={5}
                    max={360}
                    value={targetMinutes}
                    onChange={(e) =>
                      setTargetMinutes(Math.max(5, Number(e.target.value) || 50))
                    }
                    aria-label="Minutos customizados"
                    className="w-16 h-7 px-2 rounded bg-[#14161a] border border-white/[0.09] text-xs font-mono text-white ml-auto"
                  />
                </div>
              )}
            </div>

            <div className="lg:col-span-6 space-y-2.5">
              <div className="text-[11px] font-medium text-slate-400">
                2. Vínculo do Estudo
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setSourceKind('cycle')}
                  className={`px-2.5 py-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    sourceKind === 'cycle'
                      ? 'border-blue-500/60 bg-blue-500/12 text-white'
                      : 'border-white/[0.08] bg-[#181a1f] text-slate-300'
                  }`}
                >
                  <Repeat size={13} className="text-sky-300" />
                  <span>Do Ciclo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceKind('entry')}
                  className={`px-2.5 py-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    sourceKind === 'entry'
                      ? 'border-blue-500/60 bg-blue-500/12 text-white'
                      : 'border-white/[0.08] bg-[#181a1f] text-slate-300'
                  }`}
                >
                  <NotebookPen size={13} className="text-amber-300" />
                  <span>Do Plano</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceKind('free')}
                  className={`px-2.5 py-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 ${
                    sourceKind === 'free'
                      ? 'border-blue-500/60 bg-blue-500/12 text-white'
                      : 'border-white/[0.08] bg-[#181a1f] text-slate-300'
                  }`}
                >
                  <Zap size={13} className="text-emerald-300" />
                  <span>Avulso</span>
                </button>
              </div>

              {sourceKind === 'cycle' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] space-y-2">
                  {cycleConfig.items.length === 0 ? (
                    <div className="text-xs text-slate-400">Nenhuma matéria no ciclo.</div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        {currentCycleItem && (
                          <DisciplineBadgeIcon
                            discipline={currentCycleItem.discipline}
                            size={13}
                          />
                        )}
                        <select
                          value={currentCycleItem?.id || ''}
                          onChange={(e) => setSelectedCycleItemId(e.target.value)}
                          className="flex-1 h-9 px-2.5 rounded-lg bg-[#14161a] border border-white/[0.09] text-xs text-white"
                        >
                          {cycleConfig.items.map((it, idx) => (
                            <option key={it.id} value={it.id}>
                              #{idx + 1} · {it.discipline} ({it.targetMinutes}m)
                            </option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="text"
                        value={freeSubjectTitle}
                        onChange={(e) => setFreeSubjectTitle(e.target.value)}
                        placeholder="Assunto (opcional)..."
                        className="w-full h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                      />
                    </>
                  )}
                </div>
              )}

              {sourceKind === 'entry' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f]">
                  {entries.length === 0 ? (
                    <div className="text-xs text-slate-400">
                      Nenhuma atividade cadastrada no Plano de Estudos.
                    </div>
                  ) : (
                    <select
                      value={selectedEntryId}
                      onChange={(e) => setSelectedEntryId(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[#14161a] border border-white/[0.09] text-xs text-white"
                    >
                      <option value="">Selecionar atividade do Plano...</option>
                      {entries.map((ent) => (
                        <option key={ent.id} value={ent.id}>
                          [{getStatusMeta(ent.status).label}] {ent.discipline} — {ent.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {sourceKind === 'free' && (
                <div className="p-3 rounded-lg border border-white/[0.07] bg-[#181a1f] grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={freeDiscipline}
                    onChange={(e) => setFreeDiscipline(e.target.value)}
                    placeholder="Matéria (opcional)"
                    className="w-full h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                  />
                  <input
                    type="text"
                    value={freeSubjectTitle}
                    onChange={(e) => setFreeSubjectTitle(e.target.value)}
                    placeholder="Assunto (opcional)"
                    className="w-full h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['estudo', 'revisao', 'pratica', 'retomada'] as const).map((act) => {
                    const ActIcon = ACTION_GAME_META[act].Icon;
                    return (
                      <button
                        key={act}
                        type="button"
                        onClick={() => setActionType(act)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 ${
                          actionType === act
                            ? 'border-blue-500/50 bg-blue-600/20 text-blue-200'
                            : 'border-white/[0.08] bg-[#181a1f] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <ActIcon size={12} className={ACTION_GAME_META[act].colorCls} />
                        <span>{ACTION_LABELS[act]}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleStartConfigured}
                  disabled={
                    (sourceKind === 'entry' && !selectedEntryId) ||
                    (sourceKind === 'cycle' && !currentCycleItem)
                  }
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Play size={14} />
                  <span>Iniciar Sessão</span>
                </button>
              </div>
            </div>
          </div>

          {/* Atalho 1-Clique do Ciclo */}
          <div className="p-3.5 rounded-xl border border-sky-500/25 bg-[#151a24] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-300 flex items-center justify-center shrink-0">
                <Rocket size={15} />
              </div>
              <div className="text-xs font-semibold text-white">
                {currentCycleItem
                  ? `Atalho do Ciclo · ${currentCycleItem.discipline}`
                  : 'Atalho 1-Clique'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onStartTimer({
                    cycleItemId: currentCycleItem?.id ?? null,
                    discipline: currentCycleItem?.discipline,
                    subjectTitle: currentCycleItem
                      ? `Ciclo: ${currentCycleItem.discipline}`
                      : undefined,
                    actionType: currentCycleItem?.defaultActionType ?? 'estudo',
                    mode: 'pomodoro',
                    targetMinutes: currentCycleItem?.targetMinutes ?? 25,
                    pomodoroFocusMinutes: 25,
                    pomodoroShortBreakMinutes: 5,
                    pomodoroLongBreakMinutes: 15,
                    pomodoroCyclesBeforeLongBreak: 4,
                    soundEnabled,
                    autoStartBreaks: true,
                  })
                }
                className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Flame size={13} />
                <span>Pomodoro 25/5</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onStartTimer({
                    cycleItemId: currentCycleItem?.id ?? null,
                    discipline: currentCycleItem?.discipline,
                    subjectTitle: currentCycleItem
                      ? `Ciclo: ${currentCycleItem.discipline}`
                      : undefined,
                    actionType: currentCycleItem?.defaultActionType ?? 'estudo',
                    mode: 'countdown',
                    targetMinutes: currentCycleItem?.targetMinutes ?? 50,
                    pomodoroFocusMinutes: 25,
                    pomodoroShortBreakMinutes: 5,
                    pomodoroLongBreakMinutes: 15,
                    pomodoroCyclesBeforeLongBreak: 4,
                    soundEnabled,
                    autoStartBreaks: true,
                  })
                }
                className="px-3 py-2 rounded-lg border border-white/[0.1] bg-[#1e2330] hover:bg-white/[0.08] text-slate-100 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Hourglass size={13} className="text-sky-300" />
                <span>Meta {currentCycleItem?.targetMinutes ?? 50}m</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onStartTimer({
                    discipline: currentCycleItem?.discipline,
                    actionType: 'estudo',
                    mode: 'stopwatch',
                    targetMinutes: 50,
                    pomodoroFocusMinutes: 25,
                    pomodoroShortBreakMinutes: 5,
                    pomodoroLongBreakMinutes: 15,
                    pomodoroCyclesBeforeLongBreak: 4,
                    soundEnabled,
                    autoStartBreaks: true,
                  })
                }
                className="px-3 py-2 rounded-lg border border-white/[0.1] bg-[#1e2330] hover:bg-white/[0.08] text-slate-100 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Zap size={13} className="text-emerald-300" />
                <span>Contagem Livre</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {pendingCompletion && (
        <PendingCompletionDialog
          key={pendingCompletion.session.id}
          pendingCompletion={pendingCompletion}
          entries={entries}
          todayKey={todayKey}
          onLinkPendingToExistingEntry={onLinkPendingToExistingEntry}
          onCreateEntryFromPendingSession={onCreateEntryFromPendingSession}
          onDismiss={onDismissPendingCompletion}
        />
      )}
    </div>
  );
}
