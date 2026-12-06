'use client';

import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  CalendarClock,
  Check,
  Clock,
  HelpCircle,
  Play,
  Save,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  addDaysToDateKey,
  formatDurationSeconds,
  getDisciplineColorMeta,
  OBJECTIVE_SUGGESTIONS,
  STUDY_BLOCK_OPTIONS,
  STUDY_FOCUS_OPTIONS,
  STUDY_MOOD_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyDiscipline,
  type StudyFocusLevel,
  type StudyMoodType,
  type StudyPlan,
} from '@/types/studyPlanner';
import { MOOD_GAME_META } from './studyPlannerGameUi';

export interface StudyActivityFormModalProps {
  open: boolean;
  disciplines: StudyDiscipline[];
  plans?: StudyPlan[];
  activePlanId?: string | null;
  activities?: StudyActivityRecord[];
  initialDisciplineId?: string;
  initialMode?: 'completed' | 'planned';
  editingActivity?: StudyActivityRecord | null;
  onClose: () => void;
  onSaveActivity: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => Promise<StudyActivityRecord | void>;
  onUpdateActivity?: (
    activityId: string,
    patch: Partial<StudyActivityRecord>
  ) => Promise<void>;
  onUpdateDiscipline?: (
    disciplineId: string,
    patch: Partial<StudyDiscipline>
  ) => Promise<void>;
  onStartTimerAfterSave?: (activity: StudyActivityRecord | Omit<StudyActivityRecord, 'id' | 'createdAt'>) => void;
}

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90, 120];

export default function StudyActivityFormModal(
  props: StudyActivityFormModalProps
) {
  if (!props.open) return null;
  const formKey = props.editingActivity
    ? `edit_${props.editingActivity.id}`
    : `new_${props.initialMode ?? 'completed'}_${props.initialDisciplineId ?? ''}_${props.activePlanId ?? ''}`;
  return <StudyActivityFormContent key={formKey} {...props} />;
}

function StudyActivityFormContent({
  disciplines,
  activities = [],
  initialDisciplineId,
  initialMode = 'completed',
  editingActivity = null,
  onClose,
  onSaveActivity,
  onUpdateActivity,
  onUpdateDiscipline,
  onStartTimerAfterSave,
}: StudyActivityFormModalProps) {
  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);

  const [disciplineId, setDisciplineId] = useState(() => {
    if (editingActivity) {
      return (
        editingActivity.disciplineId ||
        initialDisciplineId ||
        activeDisciplines[0]?.id ||
        ''
      );
    }
    return initialDisciplineId &&
      activeDisciplines.some((d) => d.id === initialDisciplineId)
      ? initialDisciplineId
      : activeDisciplines[0]?.id ?? '';
  });
  const [mode, setMode] = useState<'completed' | 'planned'>(() =>
    editingActivity
      ? editingActivity.actualDate
        ? 'completed'
        : 'planned'
      : initialMode
  );
  const [subject, setSubject] = useState(() => editingActivity?.subject || '');
  const [saveSubjectToDisc, setSaveSubjectToDisc] = useState(false);
  const [blockType, setBlockType] = useState<StudyBlockType>(
    () => editingActivity?.blockType || 'estudo'
  );
  const [minutes, setMinutes] = useState(() => {
    if (editingActivity) {
      return editingActivity.durationSeconds && editingActivity.durationSeconds > 0
        ? String(Math.max(1, Math.round(editingActivity.durationSeconds / 60)))
        : '';
    }
    return initialMode === 'planned' ? '' : '45';
  });
  const [questionsDone, setQuestionsDone] = useState(() =>
    editingActivity?.questionsDone !== undefined
      ? String(editingActivity.questionsDone)
      : ''
  );
  const [questionsCorrect, setQuestionsCorrect] = useState(() =>
    editingActivity?.questionsCorrect !== undefined
      ? String(editingActivity.questionsCorrect)
      : ''
  );
  const [mood, setMood] = useState<StudyMoodType>(
    () => editingActivity?.mood || 'disciplinado'
  );
  const [focus, setFocus] = useState<StudyFocusLevel>(
    () => editingActivity?.focus ?? 4
  );
  const [objective, setObjective] = useState(() => editingActivity?.objective || '');
  const [plannedDate, setPlannedDate] = useState(() =>
    editingActivity
      ? editingActivity.plannedDate || ''
      : initialMode === 'planned'
      ? todayKey
      : ''
  );
  const [actualDate, setActualDate] = useState(() =>
    editingActivity
      ? editingActivity.actualDate || ''
      : initialMode === 'completed'
      ? todayKey
      : ''
  );
  const [notes, setNotes] = useState(() => editingActivity?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedDiscipline = useMemo(
    () =>
      disciplines.find((d) => d.id === disciplineId) ??
      activeDisciplines[0] ??
      null,
    [disciplines, activeDisciplines, disciplineId]
  );

  // Assuntos sugeridos: da própria disciplina + assuntos recentes usados no histórico dessa disciplina
  const subjectSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];

    for (const sub of selectedDiscipline?.subjects ?? []) {
      const clean = sub.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }

    for (const act of activities) {
      if (selectedDiscipline && act.disciplineId !== selectedDiscipline.id) continue;
      const clean = (act.subject || '').trim();
      if (!clean || clean === 'Estudo geral' || clean === 'Estudo livre') continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
      if (out.length >= 14) break;
    }

    return out;
  }, [selectedDiscipline, activities]);

  const isSubjectAlreadySavedInDisc = useMemo(() => {
    const clean = subject.trim().toLowerCase();
    if (!clean || !selectedDiscipline) return true;
    return (selectedDiscipline.subjects ?? []).some(
      (s) => s.trim().toLowerCase() === clean
    );
  }, [subject, selectedDiscipline]);

  const parsedQDone = questionsDone.trim()
    ? Math.max(0, Math.round(Number(questionsDone) || 0))
    : undefined;
  const parsedQCorrect = questionsCorrect.trim()
    ? Math.max(0, Math.round(Number(questionsCorrect) || 0))
    : undefined;
  const accuracyPct =
    parsedQDone !== undefined && parsedQDone > 0 && parsedQCorrect !== undefined
      ? Math.min(100, Math.round((parsedQCorrect / parsedQDone) * 100))
      : null;

  const submitForm = async (andStartTimer: boolean) => {
    const targetDisc = selectedDiscipline;
    if (!targetDisc) {
      setError('Selecione uma disciplina para continuar.');
      return;
    }

    const trimmedMinutes = minutes.trim();
    const mins = trimmedMinutes ? Math.max(0, Math.round(Number(trimmedMinutes) || 0)) : 0;
    const durationSeconds = mins * 60;
    if (
      parsedQDone !== undefined &&
      parsedQCorrect !== undefined &&
      parsedQCorrect > parsedQDone
    ) {
      setError('Os acertos não podem ser maiores que o total de questões.');
      return;
    }

    const cleanSubject = subject.trim() || 'Estudo geral';
    const nowIso = new Date().toISOString();
    const startIso = new Date(Date.now() - durationSeconds * 1000).toISOString();
    const cleanPlannedDate = plannedDate.trim() || null;
    const cleanActualDate =
      mode === 'planned'
        ? actualDate.trim() || null
        : actualDate.trim() || todayKey;

    setError(null);
    setSaving(true);

    try {
      // Opcionalmente salva o novo assunto na lista da disciplina
      if (
        saveSubjectToDisc &&
        onUpdateDiscipline &&
        subject.trim() &&
        !isSubjectAlreadySavedInDisc
      ) {
        const nextSubjects = Array.from(
          new Set([...(targetDisc.subjects ?? []), subject.trim()])
        );
        await onUpdateDiscipline(targetDisc.id, { subjects: nextSubjects });
      }

      if (editingActivity && onUpdateActivity) {
        const patch: Partial<StudyActivityRecord> = {
          planId: editingActivity.planId ?? null,
          disciplineId: targetDisc.id,
          disciplineName: targetDisc.name,
          subject: cleanSubject,
          blockType,
          durationSeconds,
          mood,
          focus,
          objective: objective.trim() || undefined,
          plannedDate: cleanPlannedDate,
          actualDate: cleanActualDate,
          notes: notes.trim() || undefined,
          questionsDone: parsedQDone,
          questionsCorrect: parsedQCorrect,
        };
        await onUpdateActivity(editingActivity.id, patch);
        if (andStartTimer && onStartTimerAfterSave) {
          onStartTimerAfterSave({ ...editingActivity, ...patch });
        }
      } else {
        const payload: Omit<StudyActivityRecord, 'id' | 'createdAt'> = {
          planId: null,
          disciplineId: targetDisc.id,
          disciplineName: targetDisc.name,
          subject: cleanSubject,
          blockType,
          durationSeconds,
          pausedSeconds: 0,
          mood,
          focus,
          objective: objective.trim() || undefined,
          plannedDate: cleanPlannedDate,
          actualDate: cleanActualDate,
          startedAt: startIso,
          endedAt: nowIso,
          notes: notes.trim() || undefined,
          cycleRound: null,
          questionsDone: parsedQDone,
          questionsCorrect: parsedQCorrect,
        };
        const created = await onSaveActivity(payload);
        if (andStartTimer && onStartTimerAfterSave) {
          onStartTimerAfterSave(created ?? payload);
        }
      }

      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao salvar atividade.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitForm(false);
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#111726] border border-white/[0.12] shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 bg-[#111726]/95 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-sky-500/35 bg-sky-500/15 text-sky-300 flex items-center justify-center shrink-0">
              <Sparkles size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-semibold text-white truncate">
                {editingActivity
                  ? 'Editar Atividade'
                  : mode === 'planned'
                  ? 'Programar Atividade de Estudo'
                  : 'Registrar Atividade Realizada'}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Preencha com atalhos rápidos de assunto, bloco, tempo, foco e objetivo.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Barra superior: Modo (Realizada vs Programada) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-[#090f1d] border border-white/[0.1] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('completed');
                  if (!actualDate) setActualDate(todayKey);
                }}
                className={`px-3.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors ${
                  mode === 'completed'
                    ? 'bg-emerald-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Check size={13} />
                Já realizada
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('planned');
                  setActualDate('');
                  if (!plannedDate) setPlannedDate(todayKey);
                  if (!editingActivity && minutes === '45') setMinutes('');
                }}
                className={`px-3.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors ${
                  mode === 'planned'
                    ? 'bg-amber-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <CalendarClock size={13} />
                Programar
              </button>
            </div>
          </div>

          {/* 1. Humor & Foco (vem antes de todos os campos no registro) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-xl bg-[#090f1d] border border-white/[0.08] p-4">
            <div className="lg:col-span-7 space-y-2">
              <label className="block text-xs font-medium text-slate-200">
                1. Humor / Estado Mental *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {STUDY_MOOD_OPTIONS.map((m) => {
                  const active = mood === m.id;
                  const MIcon = MOOD_GAME_META[m.id].Icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMood(m.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'border-blue-500 bg-blue-500/20 text-white'
                          : 'border-white/[0.08] bg-[#111726] text-slate-300 hover:border-white/[0.18]'
                      }`}
                    >
                      <MIcon
                        size={12}
                        className={active ? 'text-white' : m.textCls}
                      />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-2">
              <label className="block text-xs font-medium text-slate-200">
                Nível de Foco
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {STUDY_FOCUS_OPTIONS.map((f) => {
                  const active = focus === f.level;
                  return (
                    <button
                      key={f.level}
                      type="button"
                      onClick={() => setFocus(f.level)}
                      title={f.label}
                      className={`py-1.5 px-1 rounded-lg border text-center transition-all ${
                        active
                          ? `${f.badgeCls} ring-1 ring-white/30 font-semibold`
                          : 'border-white/[0.08] bg-[#111726] text-slate-400 hover:text-white'
                      }`}
                    >
                      <span className="block text-xs font-mono">
                        {f.shortLabel}
                      </span>
                      <span className="block text-[9px] truncate">
                        {f.label.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. Disciplina (Pills clicáveis) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-200">
                2. Disciplina *
              </label>
              {selectedDiscipline && (
                <span className="text-[11px] text-slate-400">
                  Selecionada:{' '}
                  <strong className="text-white">{selectedDiscipline.name}</strong>
                </span>
              )}
            </div>

            {activeDisciplines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.12] p-3 text-xs text-amber-300">
                Nenhuma disciplina ativa cadastrada. Cadastre uma disciplina primeiro.
              </div>
            ) : activeDisciplines.length <= 12 ? (
              <div className="flex flex-wrap gap-1.5">
                {activeDisciplines.map((d) => {
                  const active = d.id === selectedDiscipline?.id;
                  const colorMeta = getDisciplineColorMeta(d.color);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDisciplineId(d.id)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-2 transition-all ${
                        active
                          ? 'border-sky-500 bg-sky-500/20 text-white ring-1 ring-sky-500/40'
                          : 'border-white/[0.08] bg-[#090f1d] text-slate-300 hover:border-white/[0.2] hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`}
                      />
                      <span>{d.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                value={disciplineId}
                onChange={(e) => setDisciplineId(e.target.value)}
                className="w-full rounded-xl bg-[#090f1d] border border-white/[0.1] px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
              >
                {activeDisciplines.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* 3. Assunto com sugestões inteligentes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-200">
                3. Assunto / Tópico *
              </label>
              {subject.trim() &&
                !isSubjectAlreadySavedInDisc &&
                onUpdateDiscipline &&
                selectedDiscipline && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-sky-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={saveSubjectToDisc}
                      onChange={(e) => setSaveSubjectToDisc(e.target.checked)}
                      className="rounded border-white/20 bg-[#090f1d] text-sky-500 focus:ring-0"
                    />
                    <BookmarkPlus size={12} />
                    <span>Salvar assunto em &ldquo;{selectedDiscipline.name}&rdquo;</span>
                  </label>
                )}
            </div>

            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ex: Sistema Financeiro Nacional, Crase, Juros Compostos..."
              className="w-full rounded-xl bg-[#090f1d] border border-white/[0.12] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />

            {subjectSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">
                  Sugestões:
                </span>
                {subjectSuggestions.map((sug) => {
                  const selected =
                    subject.trim().toLowerCase() === sug.toLowerCase();
                  return (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setSubject(sug)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors ${
                        selected
                          ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                          : 'border-white/[0.08] bg-[#090f1d] text-slate-300 hover:border-white/[0.2] hover:text-white'
                      }`}
                    >
                      {sug}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Tipo de Bloco (4 cards visuais) */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-200">
              4. Tipo de Bloco
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STUDY_BLOCK_OPTIONS.map((b) => {
                const active = blockType === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBlockType(b.id)}
                    className={`text-left rounded-xl border p-2.5 transition-all ${
                      active
                        ? 'border-blue-500 bg-blue-500/15 ring-1 ring-blue-500/40'
                        : 'border-white/[0.08] bg-[#090f1d] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-white">
                        {b.label}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300">
                        {b.suggestedMinutesHint}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 line-clamp-2 leading-snug">
                      {b.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Duração e Datas */}
          <div className="rounded-xl bg-[#090f1d] border border-white/[0.08] p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              {/* Duração */}
              <div className="md:col-span-6 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-200 inline-flex items-center gap-1.5">
                    <Clock size={13} className="text-sky-400" />
                    {mode === 'planned'
                      ? 'Duração estimada (opcional)'
                      : 'Tempo estudado (opcional)'}
                  </label>
                  <span className="text-[11px] font-mono text-sky-300">
                    {minutes.trim() && Number(minutes) > 0
                      ? formatDurationSeconds(Math.round(Number(minutes)) * 60)
                      : 'Não iniciado'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMinutes('')}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                      !minutes.trim() || Number(minutes) <= 0
                        ? 'border-sky-500 bg-sky-500/20 text-white'
                        : 'border-white/[0.08] bg-[#111726] text-slate-300 hover:border-white/[0.2]'
                    }`}
                  >
                    Sem tempo
                  </button>
                  {DURATION_PRESETS.map((preset) => {
                    const active = Number(minutes) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setMinutes(String(preset))}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
                          active
                            ? 'border-sky-500 bg-sky-500/20 text-white'
                            : 'border-white/[0.08] bg-[#111726] text-slate-300 hover:border-white/[0.2]'
                        }`}
                      >
                        {preset}m
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    placeholder="Opcional"
                    aria-label="Minutos customizados"
                    className="w-20 h-8 px-2.5 rounded-lg bg-[#111726] border border-white/[0.12] text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Datas */}
              <div className="md:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-[11px] text-amber-300/90 font-medium">
                    Data desejada
                  </label>
                  <input
                    type="date"
                    value={plannedDate}
                    onChange={(e) => setPlannedDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#111726] border border-amber-500/25 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: 'Hoje', val: todayKey },
                      { label: 'Amanhã', val: addDaysToDateKey(todayKey, 1) },
                      { label: '+3d', val: addDaysToDateKey(todayKey, 3) },
                      { label: '+7d', val: addDaysToDateKey(todayKey, 7) },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => setPlannedDate(chip.val)}
                        className="px-1.5 py-0.5 rounded bg-[#111726] border border-white/[0.08] hover:border-amber-400/40 text-[10px] text-slate-300"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] text-emerald-300/90 font-medium">
                    Data realizada
                  </label>
                  <input
                    type="date"
                    value={actualDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setActualDate(val);
                      setMode(val ? 'completed' : 'planned');
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#111726] border border-emerald-500/25 text-xs font-mono text-white focus:outline-none focus:border-emerald-400"
                  />
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActualDate(todayKey);
                        setMode('completed');
                      }}
                      className="px-1.5 py-0.5 rounded bg-[#111726] border border-white/[0.08] hover:border-emerald-400/40 text-[10px] text-slate-300"
                    >
                      Hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActualDate(addDaysToDateKey(todayKey, -1));
                        setMode('completed');
                      }}
                      className="px-1.5 py-0.5 rounded bg-[#111726] border border-white/[0.08] hover:border-emerald-400/40 text-[10px] text-slate-300"
                    >
                      Ontem
                    </button>
                    {actualDate && (
                      <button
                        type="button"
                        onClick={() => {
                          setActualDate('');
                          setMode('planned');
                        }}
                        className="px-1.5 py-0.5 rounded bg-[#111726] border border-white/[0.08] hover:border-amber-400/40 text-[10px] text-slate-400"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Questões & Acertos (com destaque e cálculo de % de acerto) */}
            <div
              className={`pt-3 border-t border-white/[0.06] rounded-lg ${
                blockType === 'questoes' ? 'bg-indigo-500/[0.05] p-3 border border-indigo-500/25' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-slate-200 inline-flex items-center gap-1.5">
                  <HelpCircle size={13} className="text-indigo-400" />
                  Desempenho em Questões (opcional)
                </span>
                {accuracyPct !== null && (
                  <span
                    className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
                      accuracyPct >= 75
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : accuracyPct >= 50
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {accuracyPct}% de acerto
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      Questões feitas
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={questionsDone}
                      onChange={(e) => setQuestionsDone(e.target.value)}
                      placeholder="Ex: 20"
                      className="w-full h-8 px-2.5 rounded-lg bg-[#111726] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="flex items-center gap-1 pt-4">
                    {[10, 20, 30].map((qPreset) => (
                      <button
                        key={qPreset}
                        type="button"
                        onClick={() => setQuestionsDone(String(qPreset))}
                        className="px-2 py-1 rounded bg-[#111726] border border-white/[0.08] hover:border-indigo-400/40 text-[10px] font-mono text-slate-300"
                      >
                        {qPreset}q
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    Acertos
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={questionsCorrect}
                    onChange={(e) => setQuestionsCorrect(e.target.value)}
                    placeholder="Ex: 16"
                    className="w-full h-8 px-2.5 rounded-lg bg-[#111726] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 5. Objetivo & Observações */}
          <div className="space-y-3">
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-200 inline-flex items-center gap-1.5">
                <Target size={13} className="text-emerald-400" />
                5. Objetivo da Sessão (opcional)
              </label>
              <input
                type="text"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Ex: Dominar os artigos principais e fazer 20 questões..."
                className="w-full rounded-xl bg-[#090f1d] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
              <div className="flex flex-wrap gap-1.5">
                {OBJECTIVE_SUGGESTIONS.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setObjective(sug)}
                    className={`px-2 py-1 rounded-lg border text-[11px] transition-colors ${
                      objective === sug
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/[0.07] bg-[#090f1d] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">
                Observações (opcional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Pontos de atenção, páginas lidas, dúvidas para revisar..."
                className="w-full rounded-xl bg-[#090f1d] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Footer */}
          <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border border-white/[0.1] text-xs text-slate-300 hover:text-white hover:bg-white/[0.04]"
            >
              Cancelar
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {onStartTimerAfterSave && !editingActivity && (
                <button
                  type="button"
                  disabled={saving || activeDisciplines.length === 0}
                  onClick={() => void submitForm(true)}
                  className="px-4 py-2 rounded-xl border border-sky-500/45 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 text-xs font-medium text-sky-200 inline-flex items-center gap-1.5"
                >
                  <Play size={13} />
                  <span>Salvar e Iniciar Cronômetro</span>
                </button>
              )}

              <button
                type="submit"
                disabled={saving || activeDisciplines.length === 0}
                className={`px-5 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40 ${
                  mode === 'planned' && !actualDate
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <Save size={14} />
                <span>
                  {saving
                    ? 'Salvando...'
                    : editingActivity
                    ? 'Salvar Alterações'
                    : mode === 'planned' && !actualDate
                    ? 'Programar Atividade'
                    : 'Registrar Atividade'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
