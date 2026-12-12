'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  HelpCircle,
  Layers,
  Play,
  Plus,
  Save,
  Target,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  addDaysToDateKey,
  distributeSecondsAcrossTopics,
  formatDurationSeconds,
  formatTopicsPackageTitle,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  normalizeTopicNames,
  OBJECTIVE_SUGGESTIONS,
  STUDY_BLOCK_OPTIONS,
  STUDY_FOCUS_OPTIONS,
  STUDY_MOOD_OPTIONS,
  type StudyActivityRecord,
  type StudyActivityTopicAllocation,
  type StudyBlockType,
  type StudyDiscipline,
  type StudyFocusLevel,
  type StudyMoodType,
  type StudyPlan,
} from '@/types/studyPlanner';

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
  onStartTimerAfterSave?: (
    activity: StudyActivityRecord | Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => void;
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

function SectionHeading({
  step,
  title,
  hint,
}: {
  step: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <span className="text-[11px] font-mono font-semibold text-slate-400 tabular-nums tracking-wider">
          {step}
        </span>
        <h4 className="text-[13.5px] font-semibold text-[#eef0f4] tracking-[-0.01em]">
          {title}
        </h4>
      </div>
      {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
    </div>
  );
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

  const initialTopics = useMemo<StudyActivityTopicAllocation[]>(() => {
    if (!editingActivity) return [];
    const extracted = getActivityTopics(editingActivity);
    if (
      extracted.length === 1 &&
      (extracted[0].name === 'Estudo geral' ||
        extracted[0].name === 'Estudo livre')
    ) {
      return [];
    }
    return extracted;
  }, [editingActivity]);

  const [selectedTopics, setSelectedTopics] = useState<string[]>(() =>
    initialTopics.map((t) => t.name)
  );
  const [topicInput, setTopicInput] = useState('');
  const [topicSplitMode, setTopicSplitMode] = useState<'equal' | 'custom'>(() => {
    if (initialTopics.length >= 2) {
      const first = initialTopics[0]?.durationSeconds ?? 0;
      const differs = initialTopics.some(
        (t) => Math.abs((t.durationSeconds || 0) - first) > 60
      );
      return differs ? 'custom' : 'equal';
    }
    return 'equal';
  });
  const [customTopicMinutes, setCustomTopicMinutes] = useState<
    Record<string, string>
  >(() => {
    const map: Record<string, string> = {};
    for (const t of initialTopics) {
      map[t.name] =
        t.durationSeconds > 0
          ? String(Math.max(0, Math.round(t.durationSeconds / 60)))
          : '';
    }
    return map;
  });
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
  const [objective, setObjective] = useState(
    () => editingActivity?.objective || ''
  );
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
  const [showPlannedOriginInCompleted, setShowPlannedOriginInCompleted] =
    useState(() => Boolean(editingActivity?.plannedDate));
  const [showPlannedOptionalReview, setShowPlannedOptionalReview] = useState(
    () =>
      Boolean(
        editingActivity &&
          (editingActivity.questionsDone !== undefined ||
            (editingActivity.weakPoints && editingActivity.weakPoints.length > 0))
      )
  );
  const [notes, setNotes] = useState(() => editingActivity?.notes || '');
  const [selectedWeakPoints, setSelectedWeakPoints] = useState<string[]>(() =>
    editingActivity ? getActivityWeakPoints(editingActivity) : []
  );
  const [weakPointInput, setWeakPointInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedDiscipline = useMemo(
    () =>
      disciplines.find((d) => d.id === disciplineId) ??
      activeDisciplines[0] ??
      null,
    [disciplines, activeDisciplines, disciplineId]
  );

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
      if (selectedDiscipline && act.disciplineId !== selectedDiscipline.id)
        continue;
      const items = getActivityTopics(act);
      for (const item of items) {
        const clean = item.name.trim();
        if (!clean || clean === 'Estudo geral' || clean === 'Estudo livre')
          continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(clean);
        }
        if (out.length >= 16) break;
      }
      if (out.length >= 16) break;
    }

    return out;
  }, [selectedDiscipline, activities]);

  const effectiveTopicList = useMemo(() => {
    const pending = topicInput.trim();
    return pending
      ? normalizeTopicNames([...selectedTopics, pending])
      : selectedTopics;
  }, [selectedTopics, topicInput]);

  const unsavedTopicsInDisc = useMemo(() => {
    if (!selectedDiscipline || effectiveTopicList.length === 0) return [];
    const existingSet = new Set(
      (selectedDiscipline.subjects ?? []).map((s) => s.trim().toLowerCase())
    );
    return effectiveTopicList.filter(
      (t) => !existingSet.has(t.trim().toLowerCase())
    );
  }, [effectiveTopicList, selectedDiscipline]);

  const addTopicToPackage = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setSelectedTopics((prev) => normalizeTopicNames([...prev, clean]));
    setTopicInput('');
  };

  const toggleTopicInPackage = (topicName: string) => {
    const key = topicName.trim().toLowerCase();
    setSelectedTopics((prev) => {
      const exists = prev.some((t) => t.trim().toLowerCase() === key);
      if (exists) {
        return prev.filter((t) => t.trim().toLowerCase() !== key);
      }
      return normalizeTopicNames([...prev, topicName]);
    });
  };

  const removeTopicFromPackage = (topicName: string) => {
    const key = topicName.trim().toLowerCase();
    setSelectedTopics((prev) =>
      prev.filter((t) => t.trim().toLowerCase() !== key)
    );
  };

  const weakPointSuggestions = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();

    for (const wp of selectedDiscipline?.weakPoints ?? []) {
      const clean = wp.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!counts.has(key)) {
        counts.set(key, { name: clean, count: 0 });
      }
    }

    for (const act of activities) {
      if (selectedDiscipline && act.disciplineId !== selectedDiscipline.id)
        continue;
      for (const wp of getActivityWeakPoints(act)) {
        const clean = wp.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        const existing = counts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(key, { name: clean, count: 1 });
        }
      }
    }

    return Array.from(counts.values())
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.name.localeCompare(b.name, 'pt-BR');
      })
      .slice(0, 18);
  }, [selectedDiscipline, activities]);

  const effectiveWeakPoints = useMemo(() => {
    const pending = weakPointInput.trim();
    return pending
      ? normalizeTopicNames([...selectedWeakPoints, pending])
      : selectedWeakPoints;
  }, [selectedWeakPoints, weakPointInput]);

  const addWeakPoint = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setSelectedWeakPoints((prev) => normalizeTopicNames([...prev, clean]));
    setWeakPointInput('');
  };

  const toggleWeakPoint = (wpName: string) => {
    const key = wpName.trim().toLowerCase();
    setSelectedWeakPoints((prev) => {
      const exists = prev.some((w) => w.trim().toLowerCase() === key);
      if (exists) {
        return prev.filter((w) => w.trim().toLowerCase() !== key);
      }
      return normalizeTopicNames([...prev, wpName]);
    });
  };

  const removeWeakPoint = (wpName: string) => {
    const key = wpName.trim().toLowerCase();
    setSelectedWeakPoints((prev) =>
      prev.filter((w) => w.trim().toLowerCase() !== key)
    );
  };

  const switchToCustomTopicSplit = (topicNames: string[]) => {
    const totalMins = Math.max(0, Math.round(Number(minutes) || 0));
    const equalAlloc = distributeSecondsAcrossTopics(topicNames, totalMins * 60);
    const nextMap: Record<string, string> = {};
    for (const item of equalAlloc) {
      nextMap[item.name] =
        item.durationSeconds > 0
          ? String(Math.round(item.durationSeconds / 60))
          : '';
    }
    setCustomTopicMinutes(nextMap);
    setTopicSplitMode('custom');
  };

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

  const customSplitTotalMinutes = useMemo(() => {
    if (topicSplitMode !== 'custom' || effectiveTopicList.length < 2) return null;
    return effectiveTopicList.reduce(
      (acc, name) =>
        acc +
        Math.max(0, Math.round(Number(customTopicMinutes[name] || 0) || 0)),
      0
    );
  }, [topicSplitMode, effectiveTopicList, customTopicMinutes]);

  const submitForm = async (andStartTimer: boolean) => {
    const targetDisc = selectedDiscipline;
    if (!targetDisc) {
      setError('Selecione uma disciplina para continuar.');
      return;
    }

    if (
      parsedQDone !== undefined &&
      parsedQCorrect !== undefined &&
      parsedQCorrect > parsedQDone
    ) {
      setError('Os acertos não podem ser maiores que o total de questões.');
      return;
    }

    const finalTopicNames = effectiveTopicList;
    const isCustomMultiSplit =
      finalTopicNames.length >= 2 && topicSplitMode === 'custom';

    const trimmedMinutes = minutes.trim();
    const mins = isCustomMultiSplit
      ? finalTopicNames.reduce(
          (acc, name) =>
            acc +
            Math.max(
              0,
              Math.round(Number(customTopicMinutes[name] || 0) || 0)
            ),
          0
        )
      : trimmedMinutes
      ? Math.max(0, Math.round(Number(trimmedMinutes) || 0))
      : 0;
    const durationSeconds = mins * 60;

    const topicAllocations: StudyActivityTopicAllocation[] | undefined =
      finalTopicNames.length > 0
        ? isCustomMultiSplit
          ? finalTopicNames.map((name) => ({
              name,
              durationSeconds:
                Math.max(
                  0,
                  Math.round(Number(customTopicMinutes[name] || 0) || 0)
                ) * 60,
            }))
          : distributeSecondsAcrossTopics(finalTopicNames, durationSeconds)
        : undefined;

    const cleanSubject = formatTopicsPackageTitle(
      finalTopicNames,
      'Estudo geral'
    );
    const nowIso = new Date().toISOString();
    const startIso = new Date(
      Date.now() - durationSeconds * 1000
    ).toISOString();
    const cleanPlannedDate = plannedDate.trim() || null;
    const cleanActualDate =
      mode === 'planned'
        ? actualDate.trim() || null
        : actualDate.trim() || todayKey;

    setError(null);
    setSaving(true);

    try {
      if (
        saveSubjectToDisc &&
        onUpdateDiscipline &&
        unsavedTopicsInDisc.length > 0
      ) {
        const nextSubjects = normalizeTopicNames([
          ...(targetDisc.subjects ?? []),
          ...unsavedTopicsInDisc,
        ]);
        await onUpdateDiscipline(targetDisc.id, { subjects: nextSubjects });
      }

      if (editingActivity && onUpdateActivity) {
        const patch: Partial<StudyActivityRecord> = {
          planId: editingActivity.planId ?? null,
          disciplineId: targetDisc.id,
          disciplineName: targetDisc.name,
          subject: cleanSubject,
          topics: topicAllocations ?? [],
          blockType,
          durationSeconds,
          mood,
          focus,
          objective: objective.trim() || undefined,
          plannedDate: cleanPlannedDate,
          actualDate: cleanActualDate,
          notes: notes.trim() || undefined,
          weakPoints: effectiveWeakPoints,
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
          ...(topicAllocations ? { topics: topicAllocations } : {}),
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
          ...(effectiveWeakPoints.length > 0
            ? { weakPoints: effectiveWeakPoints }
            : {}),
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

  const selectedDurationDisplay =
    customSplitTotalMinutes !== null
      ? customSplitTotalMinutes > 0
        ? formatDurationSeconds(customSplitTotalMinutes * 60)
        : 'Sem tempo'
      : minutes.trim() && Number(minutes) > 0
      ? formatDurationSeconds(Math.round(Number(minutes)) * 60)
      : 'Sem tempo';

  const isCompletedMode = mode === 'completed';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-2.5 sm:p-5 bg-black/80 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#18191e] border border-white/[0.1] shadow-2xl overflow-hidden">
        {/* Cabeçalho fixo */}
        <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-[#18191e] border-b border-white/[0.08]">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-semibold text-[#eef0f4] tracking-[-0.01em] truncate">
              {editingActivity
                ? 'Editar Atividade'
                : isCompletedMode
                ? 'Registrar Atividade Realizada'
                : 'Programar Atividade de Estudo'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {isCompletedMode
                ? 'Preencha em etapas: conteúdo, tempo realizado, desempenho e observações.'
                : 'Defina matéria, assuntos, data desejada e tempo previsto para o plano.'}
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            {/* Seletor de tipo de registro */}
            <div className="inline-flex rounded-xl bg-[#111216] border border-white/[0.08] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('completed');
                  if (!actualDate) setActualDate(todayKey);
                }}
                className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isCompletedMode
                    ? 'bg-emerald-600/90 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Check size={13} />
                <span>Já realizada</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('planned');
                  setActualDate('');
                  if (!plannedDate) setPlannedDate(todayKey);
                  if (!editingActivity && minutes === '45') setMinutes('');
                }}
                className={`px-3 py-1.5 rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  !isCompletedMode
                    ? 'bg-amber-600/90 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CalendarClock size={13} />
                <span>Programar</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="w-9 h-9 rounded-lg border border-white/[0.08] bg-[#131418] text-slate-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Corpo rolável */}
        <form
          id="study-activity-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6"
        >
          {/* ── 01. CONTEÚDO E FORMATO ── */}
          <section className="space-y-4">
            <SectionHeading
              step="01"
              title="Conteúdo e Formato"
              hint={
                selectedDiscipline
                  ? `Disciplina: ${selectedDiscipline.name}`
                  : 'Escolha a disciplina e os tópicos'
              }
            />

            {/* Disciplina */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Disciplina *
              </label>

              {activeDisciplines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/[0.12] bg-[#131418] p-3.5 text-xs text-amber-300">
                  Nenhuma disciplina ativa cadastrada. Cadastre uma disciplina primeiro.
                </div>
              ) : activeDisciplines.length <= 12 ? (
                <div className="flex flex-wrap gap-2">
                  {activeDisciplines.map((d) => {
                    const active = d.id === selectedDiscipline?.id;
                    const colorMeta = getDisciplineColorMeta(d.color);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDisciplineId(d.id)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                          active
                            ? 'border-sky-500/75 bg-sky-500/15 text-white'
                            : 'border-white/[0.08] bg-[#131418] text-slate-300 hover:border-white/[0.2] hover:text-white'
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
                  className="w-full h-10 rounded-lg bg-[#131418] border border-white/[0.1] px-3 text-xs text-white focus:outline-none focus:border-sky-500"
                >
                  {activeDisciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Assuntos / Tópicos */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                  <Layers size={13} className="text-sky-400" />
                  <span>Assuntos / Tópicos *</span>
                  {effectiveTopicList.length > 1 && (
                    <span className="text-[11px] font-normal text-sky-300 tabular-nums">
                      ({effectiveTopicList.length} no pacote)
                    </span>
                  )}
                </label>

                {unsavedTopicsInDisc.length > 0 &&
                  onUpdateDiscipline &&
                  selectedDiscipline && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-sky-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={saveSubjectToDisc}
                        onChange={(e) => setSaveSubjectToDisc(e.target.checked)}
                        className="rounded border-white/20 bg-[#131418] text-sky-500 focus:ring-0"
                      />
                      <BookmarkPlus size={12} />
                      <span>
                        Salvar{' '}
                        {unsavedTopicsInDisc.length === 1
                          ? 'novo assunto'
                          : `${unsavedTopicsInDisc.length} novos assuntos`}{' '}
                        em &ldquo;{selectedDiscipline.name}&rdquo;
                      </span>
                    </label>
                  )}
              </div>

              {selectedTopics.length > 0 && (
                <div className="flex flex-wrap gap-1.5 py-2 px-2.5 rounded-lg bg-[#131418] border border-sky-500/25">
                  {selectedTopics.map((topicName, idx) => (
                    <span
                      key={topicName}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md border border-sky-500/35 bg-sky-500/12 text-xs text-sky-100"
                    >
                      <span className="text-[10px] font-mono text-sky-300/80 tabular-nums">
                        {idx + 1}.
                      </span>
                      <span>{topicName}</span>
                      <button
                        type="button"
                        onClick={() => removeTopicFromPackage(topicName)}
                        aria-label={`Remover ${topicName}`}
                        className="p-0.5 rounded text-sky-300/70 hover:text-white hover:bg-white/[0.08]"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && topicInput.trim()) {
                      e.preventDefault();
                      addTopicToPackage(topicInput);
                    }
                  }}
                  placeholder={
                    selectedTopics.length > 0
                      ? 'Adicionar outro assunto e apertar Enter...'
                      : 'Ex: Crase (aperte Enter para adicionar um ou vários assuntos)...'
                  }
                  className="flex-1 min-w-0 h-10 rounded-lg bg-[#131418] border border-white/[0.1] px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  disabled={!topicInput.trim()}
                  onClick={() => addTopicToPackage(topicInput)}
                  className="h-10 px-4 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 text-xs font-medium text-sky-200 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <Plus size={14} />
                  <span>Incluir</span>
                </button>
              </div>

              {subjectSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-slate-500 mr-1">
                    Sugestões rápidas:
                  </span>
                  {subjectSuggestions.map((sug) => {
                    const selected = selectedTopics.some(
                      (t) => t.trim().toLowerCase() === sug.toLowerCase()
                    );
                    return (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => toggleTopicInPackage(sug)}
                        className={`px-2.5 py-1 rounded-md border text-[11.5px] inline-flex items-center gap-1 transition-colors ${
                          selected
                            ? 'border-sky-500/60 bg-sky-500/18 text-sky-200'
                            : 'border-white/[0.07] bg-[#131418] text-slate-300 hover:border-white/[0.18] hover:text-white'
                        }`}
                      >
                        {selected && (
                          <Check size={11} className="text-sky-300" />
                        )}
                        <span>{sug}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tipo de Bloco */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Tipo de Bloco
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {STUDY_BLOCK_OPTIONS.map((b) => {
                  const active = blockType === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBlockType(b.id)}
                      className={`text-left rounded-xl border p-3 transition-colors ${
                        active
                          ? 'border-sky-500/75 bg-sky-500/12'
                          : 'border-white/[0.08] bg-[#131418] hover:border-white/[0.18]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-[#eef0f4]">
                          {b.label}
                        </span>
                        <span className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                          {b.suggestedMinutesHint}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-snug">
                        {b.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* ── 02. TEMPO E DATA ── */}
          <section className="pt-5 border-t border-white/[0.07] space-y-4">
            <SectionHeading
              step="02"
              title="Tempo e Data"
              hint={
                isCompletedMode
                  ? 'Informe quanto tempo durou e quando foi feita'
                  : 'Defina para quando quer agendar e a duração prevista'
              }
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Duração */}
              <div className="lg:col-span-7 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                    <Clock size={13} className="text-sky-400" />
                    <span>
                      {isCompletedMode
                        ? 'Tempo estudado (opcional)'
                        : 'Duração estimada (opcional)'}
                    </span>
                  </label>
                  <span className="text-xs font-mono text-sky-300 tabular-nums">
                    {selectedDurationDisplay}
                  </span>
                </div>

                {topicSplitMode === 'custom' &&
                effectiveTopicList.length >= 2 ? (
                  <p className="text-xs text-slate-400">
                    Tempo calculado pela soma personalizada dos assuntos abaixo.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMinutes('')}
                      className={`h-9 px-3 rounded-lg border text-xs transition-colors whitespace-nowrap ${
                        !minutes.trim() || Number(minutes) <= 0
                          ? 'border-sky-500/75 bg-sky-500/18 text-white'
                          : 'border-white/[0.08] bg-[#131418] text-slate-300 hover:border-white/[0.18]'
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
                          className={`h-9 px-2.5 rounded-lg border text-xs font-mono tabular-nums transition-colors ${
                            active
                              ? 'border-sky-500/75 bg-sky-500/18 text-white'
                              : 'border-white/[0.08] bg-[#131418] text-slate-300 hover:border-white/[0.18]'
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
                      placeholder="min"
                      aria-label="Minutos customizados"
                      className="w-20 h-9 px-2.5 rounded-lg bg-[#131418] border border-white/[0.1] text-xs font-mono text-white tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                )}

                {effectiveTopicList.length >= 2 && (
                  <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] text-slate-300 tabular-nums">
                        Distribuição entre {effectiveTopicList.length} assuntos:
                      </span>
                      <div className="inline-flex rounded-lg bg-[#131418] border border-white/[0.08] p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            if (customSplitTotalMinutes !== null) {
                              setMinutes(
                                customSplitTotalMinutes > 0
                                  ? String(customSplitTotalMinutes)
                                  : ''
                              );
                            }
                            setTopicSplitMode('equal');
                          }}
                          className={`px-2.5 py-1 rounded-md transition-colors ${
                            topicSplitMode === 'equal'
                              ? 'bg-sky-600/85 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Igualitária
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            switchToCustomTopicSplit(effectiveTopicList)
                          }
                          className={`px-2.5 py-1 rounded-md transition-colors ${
                            topicSplitMode === 'custom'
                              ? 'bg-sky-600/85 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Personalizada
                        </button>
                      </div>
                    </div>

                    {topicSplitMode === 'custom' && (
                      <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.07] bg-[#131418]">
                        {effectiveTopicList.map((topicName) => (
                          <div
                            key={topicName}
                            className="flex items-center justify-between gap-3 text-xs px-3 py-2"
                          >
                            <span className="text-slate-200 truncate">
                              {topicName}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="number"
                                min={0}
                                max={600}
                                value={customTopicMinutes[topicName] ?? ''}
                                onChange={(e) =>
                                  setCustomTopicMinutes((prev) => ({
                                    ...prev,
                                    [topicName]: e.target.value,
                                  }))
                                }
                                placeholder="0"
                                className="w-16 h-8 px-2 rounded bg-[#18191e] border border-white/[0.1] text-xs font-mono text-white text-right tabular-nums"
                              />
                              <span className="text-[11px] text-slate-500">
                                min
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Data principal conforme o modo */}
              <div className="lg:col-span-5 space-y-3 lg:pl-6 lg:border-l lg:border-white/[0.07]">
                {isCompletedMode ? (
                  <>
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-emerald-300 inline-flex items-center gap-1.5">
                        <Calendar size={13} />
                        <span>Data realizada</span>
                      </label>
                      <input
                        type="date"
                        value={actualDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setActualDate(val);
                          if (!val) setMode('planned');
                        }}
                        className="w-full h-10 px-3 rounded-lg bg-[#131418] border border-emerald-500/30 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-emerald-400"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActualDate(todayKey)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                            actualDate === todayKey
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                              : 'bg-[#131418] border-white/[0.08] text-slate-300 hover:border-emerald-400/40'
                          }`}
                        >
                          Hoje
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActualDate(addDaysToDateKey(todayKey, -1))
                          }
                          className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                            actualDate === addDaysToDateKey(todayKey, -1)
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                              : 'bg-[#131418] border-white/[0.08] text-slate-300 hover:border-emerald-400/40'
                          }`}
                        >
                          Ontem
                        </button>
                      </div>
                    </div>

                    {showPlannedOriginInCompleted || plannedDate ? (
                      <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] text-amber-300/90 font-medium">
                            Data prevista original (opcional)
                          </label>
                          {plannedDate && (
                            <button
                              type="button"
                              onClick={() => {
                                setPlannedDate('');
                                setShowPlannedOriginInCompleted(false);
                              }}
                              className="text-[10.5px] text-slate-400 hover:text-slate-200"
                            >
                              Limpar
                            </button>
                          )}
                        </div>
                        <input
                          type="date"
                          value={plannedDate}
                          onChange={(e) => setPlannedDate(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#131418] border border-amber-500/25 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowPlannedOriginInCompleted(true)}
                        className="text-[11px] text-slate-400 hover:text-slate-200 inline-flex items-center gap-1 transition-colors"
                      >
                        <Plus size={11} />
                        <span>Vincular data prevista original</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-amber-300 inline-flex items-center gap-1.5">
                      <CalendarClock size={13} />
                      <span>Data desejada</span>
                    </label>
                    <input
                      type="date"
                      value={plannedDate}
                      onChange={(e) => setPlannedDate(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#131418] border border-amber-500/30 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: 'Hoje', val: todayKey },
                        { label: 'Amanhã', val: addDaysToDateKey(todayKey, 1) },
                        { label: '+3 dias', val: addDaysToDateKey(todayKey, 3) },
                        { label: '+7 dias', val: addDaysToDateKey(todayKey, 7) },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => setPlannedDate(chip.val)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                            plannedDate === chip.val
                              ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                              : 'bg-[#131418] border-white/[0.08] text-slate-300 hover:border-amber-400/40'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ── 03. DESEMPENHO E PONTOS FRACOS ── */}
          {isCompletedMode ? (
            <section className="pt-5 border-t border-white/[0.07] space-y-4">
              <SectionHeading
                step="03"
                title="Desempenho e Pontos Fracos"
                hint="Opcional — acompanhe acertos e dificuldades recorrentes"
              />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Questões */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                      <HelpCircle size={13} className="text-indigo-400" />
                      <span>Questões feitas e acertos</span>
                    </span>
                    {accuracyPct !== null && (
                      <span
                        className={`text-xs font-mono font-semibold tabular-nums ${
                          accuracyPct >= 75
                            ? 'text-emerald-300'
                            : accuracyPct >= 50
                            ? 'text-amber-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {accuracyPct}% acerto
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Total feitas
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={questionsDone}
                        onChange={(e) => setQuestionsDone(e.target.value)}
                        placeholder="Ex: 20"
                        className="w-full h-9 px-3 rounded-lg bg-[#131418] border border-white/[0.1] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-indigo-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Acertos
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={questionsCorrect}
                        onChange={(e) => setQuestionsCorrect(e.target.value)}
                        placeholder="Ex: 16"
                        className="w-full h-9 px-3 rounded-lg bg-[#131418] border border-white/[0.1] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 mr-1">
                      Atalhos:
                    </span>
                    {[10, 20, 30, 50].map((qPreset) => (
                      <button
                        key={qPreset}
                        type="button"
                        onClick={() => setQuestionsDone(String(qPreset))}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums transition-colors ${
                          Number(questionsDone) === qPreset
                            ? 'border-indigo-500/60 bg-indigo-500/18 text-indigo-200'
                            : 'bg-[#131418] border-white/[0.08] text-slate-300 hover:border-indigo-400/40'
                        }`}
                      >
                        {qPreset}q
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pontos Fracos */}
                <div className="lg:col-span-7 space-y-2.5 lg:pl-6 lg:border-l lg:border-white/[0.07]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-amber-200 inline-flex items-center gap-1.5">
                      <AlertTriangle size={13} className="text-amber-400" />
                      <span>Pontos Fracos / O que esqueceu</span>
                    </label>
                    {effectiveWeakPoints.length > 0 && (
                      <span className="text-[11px] font-mono text-amber-300/90 tabular-nums">
                        {effectiveWeakPoints.length} marcado(s)
                      </span>
                    )}
                  </div>

                  {selectedWeakPoints.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedWeakPoints.map((wp) => (
                        <span
                          key={wp}
                          className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/12 text-xs text-amber-100"
                        >
                          <span>{wp}</span>
                          <button
                            type="button"
                            onClick={() => removeWeakPoint(wp)}
                            aria-label={`Remover ponto fraco ${wp}`}
                            className="p-0.5 rounded text-amber-300/75 hover:text-white hover:bg-white/[0.08]"
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={weakPointInput}
                      onChange={(e) => setWeakPointInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && weakPointInput.trim()) {
                          e.preventDefault();
                          addWeakPoint(weakPointInput);
                        }
                      }}
                      placeholder={
                        selectedWeakPoints.length > 0
                          ? 'Adicionar outro ponto fraco e apertar Enter...'
                          : 'Ex: Fórmula fatorada (fica salvo para contar recorrência)...'
                      }
                      className="flex-1 min-w-0 h-9 rounded-lg bg-[#131418] border border-white/[0.1] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      disabled={!weakPointInput.trim()}
                      onClick={() => addWeakPoint(weakPointInput)}
                      className="h-9 px-3 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-35 text-xs font-medium text-amber-200 inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <Plus size={12} />
                      <span>Incluir</span>
                    </button>
                  </div>

                  {weakPointSuggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] text-slate-500 mr-0.5">
                        Já salvos:
                      </span>
                      {weakPointSuggestions.map((item) => {
                        const selected = selectedWeakPoints.some(
                          (w) =>
                            w.trim().toLowerCase() === item.name.toLowerCase()
                        );
                        return (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => toggleWeakPoint(item.name)}
                            className={`px-2 py-0.5 rounded-md border text-[11px] inline-flex items-center gap-1.5 transition-colors ${
                              selected
                                ? 'border-amber-500/60 bg-amber-500/18 text-amber-100'
                                : 'border-white/[0.07] bg-[#131418] text-slate-300 hover:border-amber-500/35 hover:text-white'
                            }`}
                          >
                            {selected && (
                              <Check size={10} className="text-amber-300" />
                            )}
                            <span>{item.name}</span>
                            {item.count > 0 && (
                              <span className="text-[10px] font-mono text-amber-300/80 tabular-nums">
                                {item.count}x
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>
          ) : (
            <section className="pt-4 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={() => setShowPlannedOptionalReview((v) => !v)}
                className="text-xs text-slate-400 hover:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
              >
                <ChevronDown
                  size={14}
                  className={`transition-transform ${
                    showPlannedOptionalReview ? 'rotate-180' : ''
                  }`}
                />
                <span>
                  {showPlannedOptionalReview
                    ? 'Ocultar meta de questões e pontos de atenção'
                    : 'Definir meta de questões ou pontos fracos para revisar (opcional)'}
                </span>
              </button>

              {showPlannedOptionalReview && (
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-5 space-y-2">
                    <label className="block text-xs font-medium text-slate-300">
                      Meta de questões (opcional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={questionsDone}
                      onChange={(e) => setQuestionsDone(e.target.value)}
                      placeholder="Ex: 20"
                      className="w-full h-9 px-3 rounded-lg bg-[#131418] border border-white/[0.1] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div className="lg:col-span-7 space-y-2 lg:pl-6 lg:border-l lg:border-white/[0.07]">
                    <label className="block text-xs font-medium text-amber-200">
                      Pontos fracos para revisar (opcional)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={weakPointInput}
                        onChange={(e) => setWeakPointInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && weakPointInput.trim()) {
                            e.preventDefault();
                            addWeakPoint(weakPointInput);
                          }
                        }}
                        placeholder="Ex: Fórmula fatorada..."
                        className="flex-1 min-w-0 h-9 rounded-lg bg-[#131418] border border-white/[0.1] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        disabled={!weakPointInput.trim()}
                        onClick={() => addWeakPoint(weakPointInput)}
                        className="h-9 px-3 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-35 text-xs font-medium text-amber-200 inline-flex items-center gap-1 shrink-0"
                      >
                        <Plus size={12} />
                        <span>Incluir</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ── 04. ESTADO MENTAL, OBJETIVO E OBSERVAÇÕES ── */}
          <section className="pt-5 border-t border-white/[0.07] space-y-4">
            <SectionHeading
              step={isCompletedMode ? '04' : '03'}
              title={
                isCompletedMode
                  ? 'Estado Mental e Anotações'
                  : 'Objetivo e Observações'
              }
              hint={
                isCompletedMode
                  ? 'Como você se sentiu e o que vale registrar'
                  : 'Opcional — defina um foco claro para quando for estudar'
              }
            />

            {isCompletedMode && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Humor / Estado Mental *
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {STUDY_MOOD_OPTIONS.map((m) => {
                      const active = mood === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMood(m.id)}
                          className={`h-9 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                            active
                              ? 'border-sky-500/75 bg-sky-500/18 text-white'
                              : 'border-white/[0.08] bg-[#131418] text-slate-300 hover:border-white/[0.18]'
                          }`}
                        >
                          <span className="text-sm leading-none" aria-hidden="true">
                            {m.emoji}
                          </span>
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-2 lg:pl-6 lg:border-l lg:border-white/[0.07]">
                  <label className="block text-xs font-medium text-slate-300">
                    Nível de Foco (1–5)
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
                          className={`py-1.5 px-1 rounded-lg border text-center transition-colors ${
                            active
                              ? `${f.badgeCls} ring-1 ring-white/25 font-semibold`
                              : 'border-white/[0.08] bg-[#131418] text-slate-400 hover:text-white'
                          }`}
                        >
                          <span className="block text-xs font-mono tabular-nums">
                            {f.shortLabel}
                          </span>
                          <span className="block text-[9.5px] truncate">
                            {f.label.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                  <Target size={13} className="text-emerald-400" />
                  <span>Objetivo da Sessão (opcional)</span>
                </label>
                <input
                  type="text"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  placeholder="Ex: Dominar os artigos principais e fazer 20 questões..."
                  className="w-full h-10 rounded-lg bg-[#131418] border border-white/[0.1] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
                <div className="flex flex-wrap gap-1.5">
                  {OBJECTIVE_SUGGESTIONS.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setObjective(sug)}
                      className={`px-2 py-1 rounded-md border text-[11px] transition-colors ${
                        objective === sug
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/[0.07] bg-[#131418] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Observações (opcional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Pontos de atenção, páginas lidas, dúvidas para revisar..."
                  className="w-full rounded-lg bg-[#131418] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </section>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}
        </form>

        {/* Rodapé fixo */}
        <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-[#14151a] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-10 px-4 rounded-lg border border-white/[0.1] bg-[#18191e] text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.04] transition-colors"
          >
            Cancelar
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {onStartTimerAfterSave && !editingActivity && (
              <button
                type="button"
                disabled={saving || activeDisciplines.length === 0}
                onClick={() => void submitForm(true)}
                className="h-10 px-4 rounded-lg border border-sky-500/45 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 text-xs font-medium text-sky-200 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Play size={13} />
                <span>Salvar e Iniciar Cronômetro</span>
              </button>
            )}

            <button
              type="submit"
              form="study-activity-form"
              disabled={saving || activeDisciplines.length === 0}
              className={`h-10 px-5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap transition-colors ${
                !isCompletedMode && !actualDate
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
                  : !isCompletedMode && !actualDate
                  ? 'Programar Atividade'
                  : 'Registrar Atividade'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
