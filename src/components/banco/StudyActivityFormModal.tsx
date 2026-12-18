'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Search,
  Target,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  addDaysToDateKey,
  distributeSecondsAcrossTopics,
  findParentTopicForSubtopic,
  formatDurationSeconds,
  formatTopicsPackageTitle,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  getDisciplineSubtopics,
  getNextAvailableDisciplineColor,
  getStudyBlockMeta,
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
  onCreateDiscipline?: (input: {
    name: string;
    color?: string;
    subjects?: string[];
  }) => Promise<StudyDiscipline | void>;
  onUpdateDiscipline?: (
    disciplineId: string,
    patch: Partial<StudyDiscipline>
  ) => Promise<void>;
  onStartTimerAfterSave?: (
    activity: StudyActivityRecord | Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => void;
}

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90, 120];

const TOPIC_BLOCK_PILL_STYLES: Record<
  StudyBlockType,
  { active: string; dot: string }
> = {
  revisao: {
    active: 'border-amber-500/60 bg-amber-500/18 text-amber-200',
    dot: 'bg-amber-400',
  },
  estudo: {
    active: 'border-sky-500/60 bg-sky-500/18 text-sky-200',
    dot: 'bg-sky-400',
  },
  questoes: {
    active: 'border-indigo-500/60 bg-indigo-500/18 text-indigo-200',
    dot: 'bg-indigo-400',
  },
  retomada: {
    active: 'border-orange-500/60 bg-orange-500/18 text-orange-200',
    dot: 'bg-orange-400',
  },
};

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
    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-white/[0.07]">
      <div className="flex items-baseline gap-2.5">
        <span className="text-xs font-mono font-semibold text-sky-400/90 tabular-nums tracking-wider">
          {step}
        </span>
        <h4 className="text-base sm:text-[18px] font-semibold text-[#f3f5f9] tracking-[-0.015em]">
          {title}
        </h4>
      </div>
      {hint && <span className="text-[11.5px] text-slate-400">{hint}</span>}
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
  onCreateDiscipline,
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

  // Combobox (lista suspensa pesquisável + criação rápida) para Matérias
  const [discDropdownOpen, setDiscDropdownOpen] = useState(false);
  const [discQuery, setDiscQuery] = useState('');
  const [creatingDiscipline, setCreatingDiscipline] = useState(false);
  const discComboRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!discDropdownOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (
        discComboRef.current &&
        !discComboRef.current.contains(ev.target as Node)
      ) {
        setDiscDropdownOpen(false);
        setDiscQuery('');
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setDiscDropdownOpen(false);
        setDiscQuery('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [discDropdownOpen]);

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
  const [blockType, setBlockType] = useState<StudyBlockType>(
    () => editingActivity?.blockType || 'estudo'
  );
  // Overrides individuais de bloco por tópico (chave = nome normalizado em lowercase)
  const [topicBlockMap, setTopicBlockMap] = useState<
    Record<string, StudyBlockType>
  >(() => {
    const map: Record<string, StudyBlockType> = {};
    for (const t of initialTopics) {
      if (t.blockType) {
        map[t.name.trim().toLowerCase()] = t.blockType;
      }
    }
    return map;
  });

  const [topicSplitMode, setTopicSplitMode] = useState<'equal' | 'custom'>(
    () => {
      if (initialTopics.length >= 2) {
        const first = initialTopics[0]?.durationSeconds ?? 0;
        const differs = initialTopics.some(
          (t) => Math.abs((t.durationSeconds || 0) - first) > 60
        );
        return differs ? 'custom' : 'equal';
      }
      return 'equal';
    }
  );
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
  const [minutes, setMinutes] = useState(() => {
    if (editingActivity) {
      return editingActivity.durationSeconds &&
        editingActivity.durationSeconds > 0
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
            (editingActivity.weakPoints &&
              editingActivity.weakPoints.length > 0))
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

  const filteredDropdownDisciplines = useMemo(() => {
    const q = discQuery.trim().toLowerCase();
    if (!q) return activeDisciplines;
    return activeDisciplines.filter((d) => d.name.toLowerCase().includes(q));
  }, [activeDisciplines, discQuery]);

  const exactDisciplineMatch = useMemo(() => {
    const q = discQuery.trim().toLowerCase();
    if (!q) return null;
    return (
      activeDisciplines.find((d) => d.name.trim().toLowerCase() === q) ?? null
    );
  }, [activeDisciplines, discQuery]);

  const handleCreateQuickDiscipline = async (rawName: string) => {
    const clean = rawName.trim();
    if (!clean || !onCreateDiscipline || creatingDiscipline) return;
    setCreatingDiscipline(true);
    setError(null);
    try {
      const created = await onCreateDiscipline({
        name: clean,
        color: getNextAvailableDisciplineColor(disciplines),
      });
      if (created && created.id) {
        setDisciplineId(created.id);
      }
      setDiscQuery('');
      setDiscDropdownOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao criar nova matéria.'
      );
    } finally {
      setCreatingDiscipline(false);
    }
  };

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

  const groupedTopicSuggestions = useMemo(() => {
    if (!selectedDiscipline) {
      return {
        groups: [] as { parent: string; subtopics: string[] }[],
        loose: subjectSuggestions,
      };
    }
    const subLowerSet = new Set<string>();
    for (const subs of Object.values(selectedDiscipline.subtopicsByTopic ?? {})) {
      if (!Array.isArray(subs)) continue;
      for (const s of subs) {
        const k = s.trim().toLowerCase();
        if (k) subLowerSet.add(k);
      }
    }

    const groups: { parent: string; subtopics: string[] }[] = [];
    const groupedNamesLower = new Set<string>();
    for (const rawParent of selectedDiscipline.subjects ?? []) {
      const parent = rawParent.trim();
      if (!parent) continue;
      const pLower = parent.toLowerCase();
      if (subLowerSet.has(pLower) || groupedNamesLower.has(pLower)) continue;
      const subs = getDisciplineSubtopics(selectedDiscipline, parent);
      if (subs.length > 0) {
        groups.push({ parent, subtopics: subs });
        groupedNamesLower.add(pLower);
        for (const s of subs) groupedNamesLower.add(s.trim().toLowerCase());
      }
    }

    const loose = subjectSuggestions.filter(
      (s) => !groupedNamesLower.has(s.trim().toLowerCase())
    );
    return { groups, loose };
  }, [selectedDiscipline, subjectSuggestions]);

  const effectiveTopicList = useMemo(() => {
    const pending = topicInput.trim();
    return pending
      ? normalizeTopicNames([...selectedTopics, pending])
      : selectedTopics;
  }, [selectedTopics, topicInput]);

  const getBlockForTopic = (topicName: string): StudyBlockType => {
    return topicBlockMap[topicName.trim().toLowerCase()] ?? blockType;
  };

  const setBlockForTopic = (topicName: string, nextBlock: StudyBlockType) => {
    const key = topicName.trim().toLowerCase();
    setTopicBlockMap((prev) => ({ ...prev, [key]: nextBlock }));
  };

  const distinctTopicBlocksCount = useMemo(() => {
    if (effectiveTopicList.length === 0) return 0;
    return new Set(
      effectiveTopicList.map(
        (name) => topicBlockMap[name.trim().toLowerCase()] ?? blockType
      )
    ).size;
  }, [effectiveTopicList, topicBlockMap, blockType]);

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
    setTopicBlockMap((prev) => {
      const k = clean.toLowerCase();
      if (prev[k]) return prev;
      return { ...prev, [k]: blockType };
    });
    setTopicInput('');
  };

  const toggleTopicInPackage = (topicName: string) => {
    const key = topicName.trim().toLowerCase();
    const exists = selectedTopics.some((t) => t.trim().toLowerCase() === key);
    if (exists) {
      setSelectedTopics((prev) =>
        prev.filter((t) => t.trim().toLowerCase() !== key)
      );
      setTopicBlockMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } else {
      setSelectedTopics((prev) => normalizeTopicNames([...prev, topicName]));
      setTopicBlockMap((prev) =>
        prev[key] ? prev : { ...prev, [key]: blockType }
      );
    }
  };

  const removeTopicFromPackage = (topicName: string) => {
    const key = topicName.trim().toLowerCase();
    setSelectedTopics((prev) =>
      prev.filter((t) => t.trim().toLowerCase() !== key)
    );
    setTopicBlockMap((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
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
    if (topicSplitMode !== 'custom' || effectiveTopicList.length < 2)
      return null;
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
      setError('Selecione ou crie uma matéria para continuar.');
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

    const baseTopicAllocations: StudyActivityTopicAllocation[] | undefined =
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

    const topicAllocations: StudyActivityTopicAllocation[] | undefined =
      baseTopicAllocations?.map((item) => {
        const parentTopic = findParentTopicForSubtopic(targetDisc, item.name);
        return {
          ...item,
          blockType:
            topicBlockMap[item.name.trim().toLowerCase()] ?? blockType,
          ...(parentTopic ? { parentTopic } : {}),
        };
      });

    // Se há apenas 1 tópico ou todos compartilham o mesmo bloco, sincroniza o blockType principal
    const resolvedActivityBlockType: StudyBlockType =
      topicAllocations && topicAllocations.length > 0
        ? (() => {
            const unique = Array.from(
              new Set(
                topicAllocations
                  .map((t) => t.blockType)
                  .filter((b): b is StudyBlockType => Boolean(b))
              )
            );
            if (unique.length === 1) return unique[0];
            return blockType;
          })()
        : blockType;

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
          blockType: resolvedActivityBlockType,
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
          blockType: resolvedActivityBlockType,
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
  const selectedDiscColor = getDisciplineColorMeta(selectedDiscipline?.color);

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-2.5 sm:p-5 bg-black/80 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      {/* Card Maior */}
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#111216] border border-white/[0.1] shadow-2xl overflow-hidden">
        {/* Cabeçalho fixo */}
        <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-[#15161b] border-b border-white/[0.08]">
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-semibold text-[#f3f5f9] tracking-[-0.015em] truncate">
              {editingActivity
                ? 'Editar Atividade'
                : isCompletedMode
                ? 'Registrar Atividade Realizada'
                : 'Programar Atividade de Estudo'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {isCompletedMode
                ? 'Organize a sessão por blocos: matéria, tópicos, tempo, desempenho e humor.'
                : 'Defina matéria, tópicos com bloco específico, data desejada e duração prevista.'}
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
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
              className="w-9 h-9 rounded-lg border border-white/[0.08] bg-[#18191e] text-slate-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center shrink-0 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Corpo rolável com cada seção em seu próprio quadrado dentro do card maior */}
        <form
          id="study-activity-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 bg-[#111216]"
        >
          {/* ── QUADRADO 01: CONTEÚDO, MATÉRIA E BLOCOS POR TÓPICO ── */}
          <section className="rounded-xl border border-white/[0.08] bg-[#18191e] p-4 sm:p-5 space-y-5">
            <SectionHeading
              step="01"
              title="Conteúdo e Matéria"
              hint={
                selectedDiscipline
                  ? `Matéria selecionada: ${selectedDiscipline.name}`
                  : 'Escolha ou digite uma matéria e adicione os tópicos'
              }
            />

            {/* Matéria em Lista Suspensa com opção de digitar */}
            <div className="space-y-2" ref={discComboRef}>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-300">
                  Matéria / Disciplina *
                </label>
                {activeDisciplines.length > 0 && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {activeDisciplines.length} cadastrada(s)
                  </span>
                )}
              </div>

              <div className="relative">
                <div
                  className={`flex items-center gap-2 h-11 rounded-lg bg-[#121318] border px-3 transition-colors ${
                    discDropdownOpen
                      ? 'border-sky-500/75'
                      : 'border-white/[0.1] hover:border-white/[0.18]'
                  }`}
                >
                  {selectedDiscipline && !discQuery ? (
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${selectedDiscColor.dotCls}`}
                    />
                  ) : (
                    <Search size={14} className="text-slate-500 shrink-0" />
                  )}

                  <input
                    type="text"
                    value={
                      discDropdownOpen
                        ? discQuery
                        : selectedDiscipline?.name ?? discQuery
                    }
                    onFocus={() => {
                      setDiscDropdownOpen(true);
                    }}
                    onChange={(e) => {
                      setDiscQuery(e.target.value);
                      if (!discDropdownOpen) setDiscDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && discDropdownOpen) {
                        e.preventDefault();
                        if (filteredDropdownDisciplines.length === 1) {
                          setDisciplineId(filteredDropdownDisciplines[0].id);
                          setDiscQuery('');
                          setDiscDropdownOpen(false);
                        } else if (
                          discQuery.trim() &&
                          !exactDisciplineMatch &&
                          onCreateDiscipline
                        ) {
                          void handleCreateQuickDiscipline(discQuery);
                        }
                      }
                    }}
                    placeholder={
                      selectedDiscipline
                        ? `${selectedDiscipline.name} — digite para buscar ou criar...`
                        : 'Digite para buscar ou criar matéria...'
                    }
                    aria-label="Selecionar ou digitar matéria"
                    className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
                  />

                  {discDropdownOpen && discQuery && (
                    <button
                      type="button"
                      onClick={() => setDiscQuery('')}
                      aria-label="Limpar busca de matéria"
                      className="p-1 rounded text-slate-400 hover:text-white"
                    >
                      <X size={13} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setDiscDropdownOpen((prev) => {
                        const next = !prev;
                        if (!next) setDiscQuery('');
                        return next;
                      });
                    }}
                    aria-label="Abrir lista de matérias"
                    className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
                  >
                    <ChevronDown
                      size={15}
                      className={`transition-transform duration-150 ${
                        discDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                {discDropdownOpen && (
                  <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 rounded-xl border border-white/[0.12] bg-[#14151a] shadow-2xl overflow-hidden">
                    <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.05]">
                      {filteredDropdownDisciplines.length === 0 ? (
                        <div className="px-3.5 py-3 text-xs text-slate-400">
                          Nenhuma matéria encontrada para &ldquo;{discQuery}&rdquo;.
                        </div>
                      ) : (
                        filteredDropdownDisciplines.map((d) => {
                          const isSelected = d.id === selectedDiscipline?.id;
                          const colorMeta = getDisciplineColorMeta(d.color);
                          const topicCount = d.subjects?.length ?? 0;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => {
                                setDisciplineId(d.id);
                                setDiscQuery('');
                                setDiscDropdownOpen(false);
                              }}
                              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                                isSelected
                                  ? 'bg-sky-500/15 text-white'
                                  : 'text-slate-200 hover:bg-white/[0.05]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotCls}`}
                                />
                                <span className="font-medium truncate">
                                  {d.name}
                                </span>
                                {topicCount > 0 && (
                                  <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                                    · {topicCount}{' '}
                                    {topicCount === 1 ? 'tópico' : 'tópicos'}
                                  </span>
                                )}
                              </div>
                              {isSelected && (
                                <Check
                                  size={14}
                                  className="text-sky-400 shrink-0"
                                />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>

                    {onCreateDiscipline &&
                      discQuery.trim() &&
                      !exactDisciplineMatch && (
                        <div className="border-t border-white/[0.08] bg-[#18191e] p-1.5">
                          <button
                            type="button"
                            disabled={creatingDiscipline}
                            onClick={() =>
                              void handleCreateQuickDiscipline(discQuery)
                            }
                            className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-sky-300 hover:bg-sky-500/15 inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                          >
                            <Plus size={13} />
                            <span>
                              {creatingDiscipline
                                ? 'Criando matéria...'
                                : `Criar matéria "${discQuery.trim()}"`}
                            </span>
                          </button>
                        </div>
                      )}
                  </div>
                )}
              </div>
            </div>

            {/* Tipo de Bloco Padrão */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-300">
                  Bloco Padrão da Sessão
                </label>
                {distinctTopicBlocksCount > 1 && (
                  <span className="text-[11px] text-sky-300 tabular-nums">
                    Misto ({distinctTopicBlocksCount} blocos diferentes nos tópicos)
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {STUDY_BLOCK_OPTIONS.map((b) => {
                  const active = blockType === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBlockType(b.id)}
                      className={`text-left rounded-lg border px-3 py-2.5 transition-colors ${
                        active
                          ? 'border-sky-500/75 bg-sky-500/12'
                          : 'border-white/[0.08] bg-[#121318] hover:border-white/[0.18]'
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

            {/* Assuntos / Tópicos com bloco individual por tópico */}
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                  <Layers size={13} className="text-sky-400" />
                  <span>Assuntos / Tópicos *</span>
                  {effectiveTopicList.length > 0 && (
                    <span className="text-[11px] font-normal text-sky-300 tabular-nums">
                      ({effectiveTopicList.length} selecionado
                      {effectiveTopicList.length === 1 ? '' : 's'})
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
                        className="rounded border-white/20 bg-[#121318] text-sky-500 focus:ring-0"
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
                      ? 'Adicionar outro tópico e apertar Enter...'
                      : 'Ex: Crase (aperte Enter para adicionar um ou vários tópicos)...'
                  }
                  className="flex-1 min-w-0 h-10 rounded-lg bg-[#121318] border border-white/[0.1] px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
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

              {(groupedTopicSuggestions.groups.length > 0 ||
                groupedTopicSuggestions.loose.length > 0) && (
                <div className="space-y-2">
                  {groupedTopicSuggestions.groups.map((grp) => {
                    const parentSelected = selectedTopics.some(
                      (t) =>
                        t.trim().toLowerCase() === grp.parent.toLowerCase()
                    );
                    const allSubsSelected = grp.subtopics.every((sub) =>
                      selectedTopics.some(
                        (t) => t.trim().toLowerCase() === sub.toLowerCase()
                      )
                    );
                    return (
                      <div
                        key={grp.parent}
                        className="rounded-lg border border-white/[0.08] bg-[#121318] p-2.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleTopicInPackage(grp.parent)}
                            className={`px-2.5 py-1 rounded-md border text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                              parentSelected
                                ? 'border-sky-500/60 bg-sky-500/18 text-sky-200'
                                : 'border-white/[0.08] bg-[#181b22] text-slate-200 hover:border-white/[0.2]'
                            }`}
                          >
                            {parentSelected && (
                              <Check size={11} className="text-sky-300" />
                            )}
                            <span>{grp.parent}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (allSubsSelected) {
                                const subSet = new Set(
                                  grp.subtopics.map((s) => s.toLowerCase())
                                );
                                setSelectedTopics((prev) =>
                                  prev.filter(
                                    (t) => !subSet.has(t.trim().toLowerCase())
                                  )
                                );
                              } else {
                                setSelectedTopics((prev) =>
                                  normalizeTopicNames([
                                    ...prev,
                                    ...grp.subtopics,
                                  ])
                                );
                              }
                            }}
                            className="text-[10.5px] text-sky-400 hover:text-sky-300 transition-colors"
                          >
                            {allSubsSelected
                              ? 'Remover subtópicos'
                              : `+ Todos os subtópicos (${grp.subtopics.length})`}
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pl-2 border-l border-white/[0.08]">
                          {grp.subtopics.map((sub) => {
                            const selected = selectedTopics.some(
                              (t) =>
                                t.trim().toLowerCase() === sub.toLowerCase()
                            );
                            return (
                              <button
                                key={sub}
                                type="button"
                                onClick={() => toggleTopicInPackage(sub)}
                                className={`px-2 py-0.5 rounded-md border text-[11px] inline-flex items-center gap-1 transition-colors ${
                                  selected
                                    ? 'border-sky-500/60 bg-sky-500/18 text-sky-200'
                                    : 'border-white/[0.07] bg-[#171920] text-slate-300 hover:border-white/[0.18] hover:text-white'
                                }`}
                              >
                                {selected ? (
                                  <Check size={10} className="text-sky-300" />
                                ) : (
                                  <span className="text-slate-600">↳</span>
                                )}
                                <span>{sub}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {groupedTopicSuggestions.loose.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500 mr-1">
                        Tópicos da matéria:
                      </span>
                      {groupedTopicSuggestions.loose.map((sug) => {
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
                                : 'border-white/[0.07] bg-[#121318] text-slate-300 hover:border-white/[0.18] hover:text-white'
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
              )}

              {/* Lista dos tópicos selecionados com escolha de bloco individual por tópico */}
              {effectiveTopicList.length > 0 && (
                <div className="rounded-lg border border-white/[0.08] bg-[#121318] divide-y divide-white/[0.06]">
                  <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      Bloco por tópico (selecione blocos diferentes se quiser)
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {effectiveTopicList.length}{' '}
                      {effectiveTopicList.length === 1 ? 'tópico' : 'tópicos'}
                    </span>
                  </div>
                  {effectiveTopicList.map((topicName, idx) => {
                    const currentTopicBlock = getBlockForTopic(topicName);
                    const isDraftOnly =
                      topicInput.trim().toLowerCase() ===
                        topicName.toLowerCase() &&
                      !selectedTopics.some(
                        (t) => t.toLowerCase() === topicName.toLowerCase()
                      );
                    return (
                      <div
                        key={topicName}
                        className="px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="min-w-0 flex-1">
                            {(() => {
                              const parentName = findParentTopicForSubtopic(
                                selectedDiscipline,
                                topicName
                              );
                              return parentName ? (
                                <span className="block text-[10px] text-sky-400/80 truncate">
                                  {parentName} ›
                                </span>
                              ) : null;
                            })()}
                            <span className="block text-xs font-medium text-white truncate">
                              {topicName}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap shrink-0">
                          <div className="flex items-center gap-1">
                            {STUDY_BLOCK_OPTIONS.map((opt) => {
                              const isChosen = currentTopicBlock === opt.id;
                              const styleSpec =
                                TOPIC_BLOCK_PILL_STYLES[opt.id];
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    if (isDraftOnly) {
                                      setSelectedTopics((prev) =>
                                        normalizeTopicNames([
                                          ...prev,
                                          topicName,
                                        ])
                                      );
                                      setTopicInput('');
                                    }
                                    setBlockForTopic(topicName, opt.id);
                                  }}
                                  className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                    isChosen
                                      ? styleSpec.active
                                      : 'border-white/[0.07] bg-[#18191e] text-slate-400 hover:text-slate-200 hover:border-white/[0.15]'
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                      isChosen
                                        ? styleSpec.dot
                                        : 'bg-slate-600'
                                    }`}
                                  />
                                  <span>{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>

                          {!isDraftOnly && (
                            <button
                              type="button"
                              onClick={() => removeTopicFromPackage(topicName)}
                              aria-label={`Remover ${topicName}`}
                              className="w-7 h-7 rounded-md text-slate-500 hover:text-rose-300 hover:bg-white/[0.06] flex items-center justify-center transition-colors shrink-0"
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* ── QUADRADO 02: TEMPO E DATA ── */}
          <section className="rounded-xl border border-white/[0.08] bg-[#18191e] p-4 sm:p-5 space-y-5">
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
                    Tempo calculado pela soma personalizada dos tópicos abaixo.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMinutes('')}
                      className={`h-9 px-3 rounded-lg border text-xs transition-colors whitespace-nowrap ${
                        !minutes.trim() || Number(minutes) <= 0
                          ? 'border-sky-500/75 bg-sky-500/18 text-white'
                          : 'border-white/[0.08] bg-[#121318] text-slate-300 hover:border-white/[0.18]'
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
                              : 'border-white/[0.08] bg-[#121318] text-slate-300 hover:border-white/[0.18]'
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
                      className="w-20 h-9 px-2.5 rounded-lg bg-[#121318] border border-white/[0.1] text-xs font-mono text-white tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                )}

                {effectiveTopicList.length >= 2 && (
                  <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] text-slate-300 tabular-nums">
                        Distribuição entre {effectiveTopicList.length} tópicos:
                      </span>
                      <div className="inline-flex rounded-lg bg-[#121318] border border-white/[0.08] p-0.5 text-[11px]">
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
                      <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.07] bg-[#121318]">
                        {effectiveTopicList.map((topicName) => {
                          const topicBlockMeta = getStudyBlockMeta(
                            getBlockForTopic(topicName)
                          );
                          return (
                            <div
                              key={topicName}
                              className="flex items-center justify-between gap-3 text-xs px-3 py-2"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="text-slate-200 truncate">
                                  {topicName}
                                </span>
                                <span className="text-[10.5px] text-slate-500 shrink-0">
                                  · {topicBlockMeta.label}
                                </span>
                              </div>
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
                          );
                        })}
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
                        className="w-full h-10 px-3 rounded-lg bg-[#121318] border border-emerald-500/30 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-emerald-400"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActualDate(todayKey)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                            actualDate === todayKey
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                              : 'bg-[#121318] border-white/[0.08] text-slate-300 hover:border-emerald-400/40'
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
                              : 'bg-[#121318] border-white/[0.08] text-slate-300 hover:border-emerald-400/40'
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
                          className="w-full h-9 px-2.5 rounded-lg bg-[#121318] border border-amber-500/25 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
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
                      className="w-full h-10 px-3 rounded-lg bg-[#121318] border border-amber-500/30 text-xs font-mono text-white tabular-nums focus:outline-none focus:border-amber-400"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: 'Hoje', val: todayKey },
                        {
                          label: 'Amanhã',
                          val: addDaysToDateKey(todayKey, 1),
                        },
                        {
                          label: '+3 dias',
                          val: addDaysToDateKey(todayKey, 3),
                        },
                        {
                          label: '+7 dias',
                          val: addDaysToDateKey(todayKey, 7),
                        },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => setPlannedDate(chip.val)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                            plannedDate === chip.val
                              ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                              : 'bg-[#121318] border-white/[0.08] text-slate-300 hover:border-amber-400/40'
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

          {/* ── QUADRADO 03: DESEMPENHO E PONTOS FRACOS ── */}
          {isCompletedMode ? (
            <section className="rounded-xl border border-white/[0.08] bg-[#18191e] p-4 sm:p-5 space-y-5">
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
                        className="w-full h-9 px-3 rounded-lg bg-[#121318] border border-white/[0.1] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-indigo-400"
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
                        className="w-full h-9 px-3 rounded-lg bg-[#121318] border border-white/[0.1] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-emerald-400"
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
                            : 'bg-[#121318] border-white/[0.08] text-slate-300 hover:border-indigo-400/40'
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
                      className="flex-1 min-w-0 h-9 rounded-lg bg-[#121318] border border-white/[0.1] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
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
                                : 'border-white/[0.07] bg-[#121318] text-slate-300 hover:border-amber-500/35 hover:text-white'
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
            <section className="rounded-xl border border-white/[0.08] bg-[#18191e] p-4 sm:p-5">
              <button
                type="button"
                onClick={() => setShowPlannedOptionalReview((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-left"
              >
                <div className="flex items-baseline gap-2.5">
                  <span className="text-xs font-mono font-semibold text-sky-400/90 tabular-nums tracking-wider">
                    03
                  </span>
                  <span className="text-base sm:text-[17px] font-semibold text-[#f3f5f9]">
                    Meta de Questões e Pontos de Atenção
                  </span>
                  <span className="text-[11.5px] text-slate-400">
                    (opcional)
                  </span>
                </div>
                <ChevronDown
                  size={16}
                  className={`text-slate-400 transition-transform ${
                    showPlannedOptionalReview ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showPlannedOptionalReview && (
                <div className="mt-4 pt-4 border-t border-white/[0.07] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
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
                      className="w-full h-9 px-3 rounded-lg bg-[#121318] border border-white/[0.1] text-xs font-mono text-white tabular-nums focus:outline-none focus:border-indigo-400"
                    />
                  </div>
                  <div className="lg:col-span-7 space-y-2 lg:pl-6 lg:border-l lg:border-white/[0.07]">
                    <label className="block text-xs font-medium text-amber-200">
                      Pontos fracos para revisar (opcional)
                    </label>
                    {selectedWeakPoints.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedWeakPoints.map((wp) => (
                          <span
                            key={wp}
                            className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/12 text-xs text-amber-100"
                          >
                            <span>{wp}</span>
                            <button
                              type="button"
                              onClick={() => removeWeakPoint(wp)}
                              className="text-amber-300/75 hover:text-white"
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
                        placeholder="Ex: Fórmula fatorada..."
                        className="flex-1 min-w-0 h-9 rounded-lg bg-[#121318] border border-white/[0.1] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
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

          {/* ── QUADRADO 04: HUMOR, FOCO, OBJETIVO E ANOTAÇÕES ── */}
          <section className="rounded-xl border border-white/[0.08] bg-[#18191e] p-4 sm:p-5 space-y-5">
            <SectionHeading
              step="04"
              title={
                isCompletedMode
                  ? 'Humor, Foco e Anotações'
                  : 'Objetivo e Observações'
              }
              hint={
                isCompletedMode
                  ? 'Como você se sentiu na sessão e o que vale registrar'
                  : 'Opcional — defina um foco claro para quando for estudar'
              }
            />

            {isCompletedMode && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 space-y-2.5">
                  <label className="block text-[13px] font-semibold text-slate-100">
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
                              : 'border-white/[0.08] bg-[#121318] text-slate-300 hover:border-white/[0.18]'
                          }`}
                        >
                          <span
                            className="text-sm leading-none"
                            aria-hidden="true"
                          >
                            {m.emoji}
                          </span>
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-2.5 lg:pl-6 lg:border-l lg:border-white/[0.07]">
                  <label className="block text-[13px] font-semibold text-slate-100">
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
                              : 'border-white/[0.08] bg-[#121318] text-slate-400 hover:text-white'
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

            <div
              className={`grid grid-cols-1 md:grid-cols-2 gap-4 items-start ${
                isCompletedMode ? 'pt-4 border-t border-white/[0.07]' : ''
              }`}
            >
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
                  className="w-full h-10 rounded-lg bg-[#121318] border border-white/[0.1] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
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
                          : 'border-white/[0.07] bg-[#121318] text-slate-400 hover:text-slate-200'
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
                  className="w-full rounded-lg bg-[#121318] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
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
        <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-[#15161b] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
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
