'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Pencil,
  Plus,
  Route,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateBrShort,
  formatDurationSeconds,
  getActivityTopics,
  getDisciplineColorMeta,
  getDisciplineSubtopics,
  makeTrailSubtopicKey,
  makeTrailTopicKey,
  normalizeTopicNames,
  type StudyActivityRecord,
  type StudyDiscipline,
  type StudyPlan,
  type StudyPlanTrailState,
} from '@/types/studyPlanner';

interface StudyPlanTrailViewProps {
  plans: StudyPlan[];
  activePlanId: string | null;
  disciplines: StudyDiscipline[];
  activities: StudyActivityRecord[];
  onSelectPlan: (planId: string | null) => Promise<void>;
  onCreatePlan: (plan: Partial<StudyPlan>) => Promise<StudyPlan | void>;
  onUpdatePlan: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onUpdateDiscipline: (disciplineId: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onRenameTopic?: (opts: {
    disciplineId: string;
    oldName: string;
    newName: string;
    parentTopicName?: string;
  }) => Promise<void>;
  onOpenActivities: (opts: {
    planId?: string | null;
    disciplineId?: string;
    subjectHint?: string;
  }) => void;
  onGoToBench: () => void;
}

interface MetricAccumulator {
  doneCount: number;
  plannedCount: number;
  revisionsCount: number;
  questionsCount: number;
  seconds: number;
  lastDate: string | null;
}

function emptyMetric(): MetricAccumulator {
  return {
    doneCount: 0,
    plannedCount: 0,
    revisionsCount: 0,
    questionsCount: 0,
    seconds: 0,
    lastDate: null,
  };
}

function getEmptyTrail(): StudyPlanTrailState {
  return {
    completedKeys: [],
    completedDisciplineIds: [],
    subtopicsByTopic: {},
  };
}

export default function StudyPlanTrailView({
  plans,
  activePlanId,
  disciplines,
  activities,
  onSelectPlan,
  onCreatePlan,
  onUpdatePlan,
  onDeletePlan,
  onUpdateDiscipline,
  onRenameTopic,
  onOpenActivities,
  onGoToBench,
}: StudyPlanTrailViewProps) {
  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  // Criação / Edição de Plano
  const [showPlanForm, setShowPlanForm] = useState<'create' | 'edit' | null>(null);
  const [planNameInput, setPlanNameInput] = useState('');
  const [planDescInput, setPlanDescInput] = useState('');
  const [planSelectedDiscIds, setPlanSelectedDiscIds] = useState<string[]>([]);
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [confirmDeletePlan, setConfirmDeletePlan] = useState(false);

  // Filtros e expansão da trilha
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [scopeOnlyPlanActivities, setScopeOnlyPlanActivities] = useState(false);
  const [expandedDisciplineIds, setExpandedDisciplineIds] = useState<Record<string, boolean>>({});

  // Cadastro inline de tópico / subtópico
  const [newTopicInputs, setNewTopicInputs] = useState<Record<string, string>>({});
  const [addingSubtopicTargetKey, setAddingSubtopicTargetKey] = useState<string | null>(null);
  const [newSubtopicInput, setNewSubtopicInput] = useState('');
  const [renamingTopicTargetKey, setRenamingTopicTargetKey] = useState<string | null>(null);
  const [renameTopicValue, setRenameTopicValue] = useState('');
  const [trailBusyKey, setTrailBusyKey] = useState<string | null>(null);
  const [trailError, setTrailError] = useState<string | null>(null);

  const openCreatePlanForm = () => {
    setPlanError(null);
    setConfirmDeletePlan(false);
    setPlanNameInput('');
    setPlanDescInput('');
    setPlanSelectedDiscIds(activeDisciplines.map((d) => d.id));
    setShowPlanForm('create');
  };

  const openEditPlanForm = () => {
    if (!activePlan) return;
    setPlanError(null);
    setConfirmDeletePlan(false);
    setPlanNameInput(activePlan.name);
    setPlanDescInput(activePlan.description ?? '');
    setPlanSelectedDiscIds([...activePlan.disciplineIds]);
    setShowPlanForm('edit');
  };

  const handleSavePlanForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = planNameInput.trim();
    if (!trimmed) {
      setPlanError('Informe o nome do plano (ex: Banco do Brasil).');
      return;
    }
    setPlanBusy(true);
    setPlanError(null);
    try {
      if (showPlanForm === 'create') {
        await onCreatePlan({
          name: trimmed,
          description: planDescInput.trim() || undefined,
          disciplineIds: planSelectedDiscIds,
          organizationMode: 'cycle',
        });
      } else if (showPlanForm === 'edit' && activePlan) {
        await onUpdatePlan(activePlan.id, {
          name: trimmed,
          description: planDescInput.trim() || undefined,
          disciplineIds: planSelectedDiscIds,
        });
      }
      setShowPlanForm(null);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Erro ao salvar plano.');
    } finally {
      setPlanBusy(false);
    }
  };

  const trail: StudyPlanTrailState = activePlan?.trail ?? getEmptyTrail();

  const completedKeySet = useMemo(
    () => new Set(trail.completedKeys ?? []),
    [trail.completedKeys]
  );

  const completedDiscIdSet = useMemo(
    () => new Set(trail.completedDisciplineIds ?? []),
    [trail.completedDisciplineIds]
  );

  const planDisciplines = useMemo(() => {
    if (!activePlan) return [];
    const byId = new Map(activeDisciplines.map((d) => [d.id, d]));
    return activePlan.disciplineIds
      .map((id) => byId.get(id))
      .filter((d): d is StudyDiscipline => Boolean(d));
  }, [activePlan, activeDisciplines]);

  const updatePlanTrail = async (nextTrail: StudyPlanTrailState, busyKey: string) => {
    if (!activePlan) return;
    setTrailBusyKey(busyKey);
    setTrailError(null);
    try {
      await onUpdatePlan(activePlan.id, { trail: nextTrail });
    } catch (err) {
      setTrailError(err instanceof Error ? err.message : 'Erro ao atualizar trilha.');
    } finally {
      setTrailBusyKey(null);
    }
  };

  // Constrói a árvore completa (Disciplina -> Tópicos -> Subtópicos + Métricas reais)
  const trailRows = useMemo(() => {
    if (!activePlan) return [];

    return planDisciplines.map((disc) => {
      const discActivities = activities.filter((act) => {
        if (act.disciplineId !== disc.id) return false;
        if (scopeOnlyPlanActivities) return act.planId === activePlan.id;
        return true;
      });

      const discMetrics = emptyMetric();
      const topicMetricsMap = new Map<string, MetricAccumulator>();
      const topicNamesMap = new Map<string, string>();

      for (const savedTopic of disc.subjects ?? []) {
        const clean = savedTopic.trim();
        if (!clean) continue;
        topicNamesMap.set(clean.toLowerCase(), clean);
      }

      for (const act of discActivities) {
        const isDone = Boolean(act.actualDate);
        const allocs = getActivityTopics(act);
        const hasTopicRevision = allocs.some((a) => a.blockType === 'revisao');

        if (isDone) {
          discMetrics.doneCount += 1;
          if (act.blockType === 'revisao' || hasTopicRevision) {
            discMetrics.revisionsCount += 1;
          }
          discMetrics.questionsCount += act.questionsDone || 0;
          discMetrics.seconds += act.durationSeconds || 0;
          if (act.actualDate && (!discMetrics.lastDate || act.actualDate > discMetrics.lastDate)) {
            discMetrics.lastDate = act.actualDate;
          }
        } else {
          discMetrics.plannedCount += 1;
        }

        const matchedThisAct = new Set<string>();
        const actTokens =
          allocs.length > 0
            ? allocs
            : act.subject.trim()
            ? [{ name: act.subject.trim(), durationSeconds: act.durationSeconds || 0, blockType: act.blockType }]
            : [];

        for (const item of actTokens) {
          const clean = item.name.trim();
          if (!clean) continue;
          const lower = clean.toLowerCase();

          // Registra como tópico caso não exista ainda na lista de assuntos nem seja apenas subtópico cadastrado
          const isRegisteredSubtopic = Object.entries(trail.subtopicsByTopic ?? {}).some(
            ([tKey, subs]) =>
              tKey.startsWith(`${disc.id}::`) &&
              subs.some((s) => s.trim().toLowerCase() === lower)
          );
          if (!isRegisteredSubtopic && !topicNamesMap.has(lower)) {
            topicNamesMap.set(lower, clean);
          }

          const acc = topicMetricsMap.get(lower) ?? emptyMetric();
          if (isDone) {
            if (!matchedThisAct.has(lower)) {
              acc.doneCount += 1;
              matchedThisAct.add(lower);
            }
            const effBlock = item.blockType ?? act.blockType;
            if (effBlock === 'revisao') {
              acc.revisionsCount += 1;
            }
            acc.seconds += item.durationSeconds > 0 ? item.durationSeconds : actTokens.length === 1 ? act.durationSeconds || 0 : 0;
            if (actTokens.length === 1) {
              acc.questionsCount += act.questionsDone || 0;
            }
            if (act.actualDate && (!acc.lastDate || act.actualDate > acc.lastDate)) {
              acc.lastDate = act.actualDate;
            }
          } else if (!matchedThisAct.has(lower)) {
            acc.plannedCount += 1;
            matchedThisAct.add(lower);
          }
          topicMetricsMap.set(lower, acc);
        }
      }

      // Preserva a ordem cadastrada em disc.subjects primeiro e depois descobertos
      const orderedTopicKeys: string[] = [];
      for (const s of disc.subjects ?? []) {
        const k = s.trim().toLowerCase();
        if (k && !orderedTopicKeys.includes(k)) orderedTopicKeys.push(k);
      }
      for (const k of topicNamesMap.keys()) {
        if (!orderedTopicKeys.includes(k)) orderedTopicKeys.push(k);
      }

      const savedSubjectSet = new Set((disc.subjects ?? []).map((s) => s.trim().toLowerCase()));

      const topics = orderedTopicKeys.map((topicLower) => {
        const topicName = topicNamesMap.get(topicLower) ?? topicLower;
        const tKey = makeTrailTopicKey(disc.id, topicName);
        const discSubtopics = getDisciplineSubtopics(disc, topicName);
        const subtopicNames = normalizeTopicNames([
          ...discSubtopics,
          ...(trail.subtopicsByTopic?.[tKey] ?? []),
        ]);
        const subtopics = subtopicNames.map((subName) => {
          const sKey = makeTrailSubtopicKey(disc.id, topicName, subName);
          const sMetrics = topicMetricsMap.get(subName.trim().toLowerCase()) ?? emptyMetric();
          return {
            name: subName,
            key: sKey,
            completed: completedKeySet.has(sKey),
            metrics: sMetrics,
          };
        });

        const completedSubCount = subtopics.filter((s) => s.completed).length;
        const explicitTopicDone = completedKeySet.has(tKey);
        const allSubsDone = subtopics.length > 0 && completedSubCount === subtopics.length;
        const completed = explicitTopicDone || allSubsDone;

        return {
          name: topicName,
          key: tKey,
          savedInDiscipline: savedSubjectSet.has(topicLower),
          completed,
          explicitTopicDone,
          subtopics,
          completedSubCount,
          metrics: topicMetricsMap.get(topicLower) ?? emptyMetric(),
        };
      });

      const totalTopics = topics.length;
      const completedTopics = topics.filter((t) => t.completed).length;
      const manualDiscCompleted = completedDiscIdSet.has(disc.id);
      const isDisciplineCompleted =
        totalTopics > 0 ? completedTopics === totalTopics : manualDiscCompleted;
      const progressPct =
        totalTopics > 0
          ? Math.round((completedTopics / totalTopics) * 100)
          : isDisciplineCompleted
          ? 100
          : 0;

      return {
        discipline: disc,
        topics,
        totalTopics,
        completedTopics,
        isDisciplineCompleted,
        progressPct,
        metrics: discMetrics,
      };
    });
  }, [
    activePlan,
    planDisciplines,
    activities,
    scopeOnlyPlanActivities,
    trail.subtopicsByTopic,
    completedKeySet,
    completedDiscIdSet,
  ]);

  const filteredTrailRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trailRows
      .map((row) => {
        if (!q && statusFilter === 'all') return row;

        const discMatches =
          !q ||
          row.discipline.name.toLowerCase().includes(q) ||
          (row.discipline.code && row.discipline.code.toLowerCase().includes(q));

        const filteredTopics = row.topics.filter((t) => {
          if (statusFilter === 'completed' && !t.completed) return false;
          if (statusFilter === 'pending' && t.completed) return false;
          if (!q || discMatches) return true;
          return (
            t.name.toLowerCase().includes(q) ||
            t.subtopics.some((s) => s.name.toLowerCase().includes(q))
          );
        });

        const statusMatchesDisc =
          statusFilter === 'all' ||
          (statusFilter === 'completed' && row.isDisciplineCompleted) ||
          (statusFilter === 'pending' && !row.isDisciplineCompleted);

        if (q) {
          if (!discMatches && filteredTopics.length === 0) return null;
          if (!discMatches) return { ...row, topics: filteredTopics };
        }

        if (!statusMatchesDisc && filteredTopics.length === 0) return null;
        if (statusFilter !== 'all' && row.totalTopics > 0) {
          if (filteredTopics.length === 0 && !statusMatchesDisc) return null;
          return { ...row, topics: filteredTopics };
        }
        return row;
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [trailRows, searchQuery, statusFilter]);

  // Totais do plano inteiro para a barra de progressão no topo
  const planSummary = useMemo(() => {
    const totalDiscs = trailRows.length;
    let completedDiscs = 0;
    let totalTopics = 0;
    let completedTopics = 0;
    let totalSubtopics = 0;
    let completedSubtopics = 0;
    let totalActivities = 0;
    let totalRevisions = 0;
    let totalQuestions = 0;
    let totalSeconds = 0;

    for (const r of trailRows) {
      if (r.isDisciplineCompleted) completedDiscs += 1;
      totalTopics += r.totalTopics;
      completedTopics += r.completedTopics;
      for (const t of r.topics) {
        totalSubtopics += t.subtopics.length;
        completedSubtopics += t.completedSubCount;
      }
      totalActivities += r.metrics.doneCount;
      totalRevisions += r.metrics.revisionsCount;
      totalQuestions += r.metrics.questionsCount;
      totalSeconds += r.metrics.seconds;
    }

    const overallPct =
      totalTopics > 0
        ? Math.round((completedTopics / totalTopics) * 100)
        : totalDiscs > 0
        ? Math.round((completedDiscs / totalDiscs) * 100)
        : 0;

    return {
      totalDiscs,
      completedDiscs,
      totalTopics,
      completedTopics,
      totalSubtopics,
      completedSubtopics,
      totalActivities,
      totalRevisions,
      totalQuestions,
      totalSeconds,
      overallPct,
    };
  }, [trailRows]);

  const toggleExpandDiscipline = (discId: string) => {
    setExpandedDisciplineIds((prev) => ({
      ...prev,
      [discId]: !prev[discId],
    }));
  };

  const expandAll = () => {
    const next: Record<string, boolean> = {};
    for (const r of trailRows) next[r.discipline.id] = true;
    setExpandedDisciplineIds(next);
  };

  const collapseAll = () => {
    setExpandedDisciplineIds({});
  };

  const handleToggleDisciplineCompleted = async (
    discId: string,
    topicKeys: string[],
    subtopicKeys: string[],
    currentlyCompleted: boolean
  ) => {
    const nextDiscSet = new Set(trail.completedDisciplineIds ?? []);
    const nextKeySet = new Set(trail.completedKeys ?? []);

    if (topicKeys.length === 0) {
      if (currentlyCompleted) nextDiscSet.delete(discId);
      else nextDiscSet.add(discId);
    } else {
      if (currentlyCompleted) {
        nextDiscSet.delete(discId);
        for (const k of topicKeys) nextKeySet.delete(k);
        for (const sk of subtopicKeys) nextKeySet.delete(sk);
      } else {
        nextDiscSet.add(discId);
        for (const k of topicKeys) nextKeySet.add(k);
        for (const sk of subtopicKeys) nextKeySet.add(sk);
      }
    }

    await updatePlanTrail(
      {
        ...trail,
        completedKeys: Array.from(nextKeySet),
        completedDisciplineIds: Array.from(nextDiscSet),
      },
      `disc:${discId}`
    );
  };

  const handleToggleTopicCompleted = async (
    discId: string,
    topicKey: string,
    subtopicKeys: string[],
    currentlyCompleted: boolean
  ) => {
    const nextKeySet = new Set(trail.completedKeys ?? []);
    if (currentlyCompleted) {
      nextKeySet.delete(topicKey);
      for (const sk of subtopicKeys) nextKeySet.delete(sk);
    } else {
      nextKeySet.add(topicKey);
      for (const sk of subtopicKeys) nextKeySet.add(sk);
    }
    await updatePlanTrail(
      {
        ...trail,
        completedKeys: Array.from(nextKeySet),
      },
      topicKey
    );
  };

  const handleToggleSubtopicCompleted = async (
    topicKey: string,
    subtopicKey: string,
    siblingSubKeys: string[],
    currentlyCompleted: boolean
  ) => {
    const nextKeySet = new Set(trail.completedKeys ?? []);
    if (currentlyCompleted) {
      nextKeySet.delete(subtopicKey);
      nextKeySet.delete(topicKey);
    } else {
      nextKeySet.add(subtopicKey);
      const allNowDone = siblingSubKeys.every((sk) => nextKeySet.has(sk));
      if (allNowDone && siblingSubKeys.length > 0) {
        nextKeySet.add(topicKey);
      }
    }
    await updatePlanTrail(
      {
        ...trail,
        completedKeys: Array.from(nextKeySet),
      },
      subtopicKey
    );
  };

  const handleAddTopicInline = async (disc: StudyDiscipline) => {
    const raw = (newTopicInputs[disc.id] ?? '').trim();
    if (!raw) return;
    setTrailBusyKey(`add-topic:${disc.id}`);
    setTrailError(null);
    try {
      const current = disc.subjects ?? [];
      if (!current.some((s) => s.trim().toLowerCase() === raw.toLowerCase())) {
        await onUpdateDiscipline(disc.id, { subjects: [...current, raw] });
      }
      setNewTopicInputs((prev) => ({ ...prev, [disc.id]: '' }));
    } catch (err) {
      setTrailError(err instanceof Error ? err.message : 'Erro ao incluir tópico.');
    } finally {
      setTrailBusyKey(null);
    }
  };

  const handleCommitRenameTopicInTrail = async (
    disc: StudyDiscipline,
    topicKey: string,
    oldName: string
  ) => {
    const cleanNew = renameTopicValue.trim().replace(/\s+/g, ' ');
    if (!cleanNew) {
      setTrailError('Informe o novo nome do tópico.');
      return;
    }
    if (cleanNew === oldName) {
      setRenamingTopicTargetKey(null);
      setRenameTopicValue('');
      return;
    }
    setTrailBusyKey(`rename:${topicKey}`);
    setTrailError(null);
    try {
      if (onRenameTopic) {
        await onRenameTopic({
          disciplineId: disc.id,
          oldName,
          newName: cleanNew,
        });
      } else {
        const oldLower = oldName.trim().toLowerCase();
        const nextSubjects = normalizeTopicNames(
          (disc.subjects ?? []).map((s) => (s.trim().toLowerCase() === oldLower ? cleanNew : s))
        );
        await onUpdateDiscipline(disc.id, { subjects: nextSubjects });
      }
      setRenamingTopicTargetKey(null);
      setRenameTopicValue('');
    } catch (err) {
      setTrailError(err instanceof Error ? err.message : 'Erro ao renomear tópico.');
    } finally {
      setTrailBusyKey(null);
    }
  };

  const handleAddSubtopicInline = async (topicKey: string) => {
    const raw = newSubtopicInput.trim();
    if (!raw) return;
    const currentSubs = trail.subtopicsByTopic?.[topicKey] ?? [];
    if (currentSubs.some((s) => s.trim().toLowerCase() === raw.toLowerCase())) {
      setNewSubtopicInput('');
      setAddingSubtopicTargetKey(null);
      return;
    }
    const nextMap = {
      ...(trail.subtopicsByTopic ?? {}),
      [topicKey]: [...currentSubs, raw],
    };
    const nextKeySet = new Set(trail.completedKeys ?? []);
    // Se o tópico já estava concluído e ganhou um novo subtópico pendente, desmarca conclusão automática
    nextKeySet.delete(topicKey);

    await updatePlanTrail(
      {
        ...trail,
        completedKeys: Array.from(nextKeySet),
        subtopicsByTopic: nextMap,
      },
      `add-sub:${topicKey}`
    );
    setNewSubtopicInput('');
    setAddingSubtopicTargetKey(null);
  };

  const handleRemoveSubtopic = async (topicKey: string, subtopicName: string, subtopicKey: string) => {
    const currentSubs = trail.subtopicsByTopic?.[topicKey] ?? [];
    const nextSubs = currentSubs.filter((s) => s !== subtopicName);
    const nextMap = { ...(trail.subtopicsByTopic ?? {}) };
    if (nextSubs.length > 0) nextMap[topicKey] = nextSubs;
    else delete nextMap[topicKey];

    const nextKeySet = new Set(trail.completedKeys ?? []);
    nextKeySet.delete(subtopicKey);

    await updatePlanTrail(
      {
        ...trail,
        completedKeys: Array.from(nextKeySet),
        subtopicsByTopic: nextMap,
      },
      `del-sub:${subtopicKey}`
    );
  };

  const handleAttachDisciplineToPlan = async (discId: string) => {
    if (!activePlan) return;
    if (activePlan.disciplineIds.includes(discId)) return;
    await onUpdatePlan(activePlan.id, {
      disciplineIds: [...activePlan.disciplineIds, discId],
    });
  };

  const unattachedDisciplines = useMemo(() => {
    if (!activePlan) return [];
    const inPlan = new Set(activePlan.disciplineIds);
    return activeDisciplines.filter((d) => !inPlan.has(d.id));
  }, [activePlan, activeDisciplines]);

  const allExpanded =
    trailRows.length > 0 && trailRows.every((r) => Boolean(expandedDisciplineIds[r.discipline.id]));

  return (
    <div className="space-y-4 font-sans text-[#eef0f4]">
      {/* ── CABEÇALHO DO PLANO & SELETOR ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-3.5 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <Route size={15} className="text-emerald-400 shrink-0" />
            <h2 className="text-sm font-medium text-[#eef0f4] whitespace-nowrap">
              Trilha do Plano
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
            {plans.length > 0 && (
              <select
                aria-label="Selecionar plano de estudos"
                value={activePlan?.id ?? ''}
                onChange={(e) => void onSelectPlan(e.target.value || null)}
                className="w-full sm:w-auto sm:min-w-[180px] sm:max-w-[260px] min-h-[40px] sm:min-h-0 rounded-lg bg-[#141414] border border-white/[0.09] px-3 sm:px-2.5 py-2 sm:py-1 text-xs font-medium text-white focus:outline-none focus:border-blue-500"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#191919] text-slate-200">
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            {activePlan?.description && (
              <span className="text-xs text-[#8b92a0] truncate max-w-full sm:max-w-md">
                {activePlan.description}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreatePlanForm}
            className="flex-1 sm:flex-none justify-center min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg bg-[#141414] hover:bg-[#262626] border border-white/[0.09] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus size={13} />
            Novo plano
          </button>

          {activePlan && (
            <>
              <button
                type="button"
                onClick={openEditPlanForm}
                className="flex-1 sm:flex-none justify-center min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-lg bg-[#141414] hover:bg-[#262626] border border-white/[0.08] text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Pencil size={12} />
                Configurar
              </button>

              {confirmDeletePlan ? (
                <div className="inline-flex items-center gap-2 rounded-lg bg-[#141414] border border-rose-500/40 px-3 min-h-[40px] sm:min-h-0 py-1.5 sm:py-1 text-xs">
                  <span className="text-rose-300">Excluir plano?</span>
                  <button
                    type="button"
                    disabled={planBusy}
                    onClick={async () => {
                      setPlanBusy(true);
                      try {
                        await onDeletePlan(activePlan.id);
                        setConfirmDeletePlan(false);
                      } finally {
                        setPlanBusy(false);
                      }
                    }}
                    className="text-rose-300 hover:text-rose-200 font-medium px-1.5 py-1"
                  >
                    Sim
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePlan(false)}
                    className="text-slate-400 hover:text-white px-1.5 py-1"
                  >
                    Não
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePlan(true)}
                  aria-label="Excluir plano"
                  title="Excluir plano"
                  className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 rounded-lg bg-[#141414] hover:bg-[#262626] border border-white/[0.08] text-slate-400 hover:text-rose-400 inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* ── FORMULÁRIO DE CRIAÇÃO / CONFIGURAÇÃO DO PLANO ── */}
      {showPlanForm && (
        <form
          onSubmit={handleSavePlanForm}
          className="rounded-xl bg-[#202020] border border-white/[0.10] p-3.5 sm:p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
            <h3 className="text-xs font-medium text-[#eef0f4] truncate">
              {showPlanForm === 'create'
                ? 'Criar novo plano de estudos'
                : `Configurar plano · ${activePlan?.name ?? ''}`}
            </h3>
            <button
              type="button"
              onClick={() => setShowPlanForm(null)}
              aria-label="Fechar formulário"
              className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
            >
              <X size={15} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
                Nome do plano
              </label>
              <input
                type="text"
                value={planNameInput}
                onChange={(e) => setPlanNameInput(e.target.value)}
                placeholder="Ex: Banco do Brasil (BB)"
                autoFocus
                className="w-full min-h-[42px] sm:min-h-0 rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-2 sm:py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="sm:col-span-7">
              <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
                Descrição ou meta (opcional)
              </label>
              <input
                type="text"
                value={planDescInput}
                onChange={(e) => setPlanDescInput(e.target.value)}
                placeholder="Ex: Edital Escriturário · Fechar trilha antes da prova"
                className="w-full min-h-[42px] sm:min-h-0 rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-2 sm:py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#8b92a0]">
                Disciplinas neste plano ({planSelectedDiscIds.length} selecionadas)
              </span>
              {activeDisciplines.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (planSelectedDiscIds.length === activeDisciplines.length) {
                      setPlanSelectedDiscIds([]);
                    } else {
                      setPlanSelectedDiscIds(activeDisciplines.map((d) => d.id));
                    }
                  }}
                  className="text-[11.5px] sm:text-[11px] text-blue-400 hover:text-blue-300 py-1"
                >
                  {planSelectedDiscIds.length === activeDisciplines.length
                    ? 'Desmarcar todas'
                    : 'Selecionar todas'}
                </button>
              )}
            </div>

            {activeDisciplines.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#141414] p-3 text-xs text-[#8b92a0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>Nenhuma disciplina ativa na bancada ainda.</span>
                <button
                  type="button"
                  onClick={onGoToBench}
                  className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap text-left sm:text-right py-1"
                >
                  Ir para Bancada →
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-1.5 max-h-60 sm:max-h-48 overflow-y-auto custom-scrollbar pr-0.5">
                {activeDisciplines.map((d) => {
                  const checked = planSelectedDiscIds.includes(d.id);
                  return (
                    <label
                      key={d.id}
                      className={`flex items-center gap-2.5 sm:gap-2 rounded-lg border px-3 sm:px-2.5 py-2.5 sm:py-1.5 min-h-[42px] sm:min-h-0 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#282828] border-white/[0.16] text-white'
                          : 'bg-[#141414] border-white/[0.06] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setPlanSelectedDiscIds((prev) =>
                            prev.includes(d.id)
                              ? prev.filter((id) => id !== d.id)
                              : [...prev, d.id]
                          )
                        }
                        className="w-4 h-4 sm:w-3.5 sm:h-3.5 rounded border-white/20 bg-[#141414] text-emerald-500 focus:ring-0 shrink-0"
                      />
                      <span className="truncate">{d.name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {planError && <p className="text-xs text-rose-400">{planError}</p>}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={() => setShowPlanForm(null)}
              className="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/[0.04]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={planBusy}
              className="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-4 sm:px-3.5 py-2 sm:py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white"
            >
              {planBusy
                ? 'Salvando...'
                : showPlanForm === 'create'
                ? 'Criar plano'
                : 'Salvar plano'}
            </button>
          </div>
        </form>
      )}

      {trailError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
          {trailError}
        </div>
      )}

      {/* ── SEM PLANOS CRIADOS ── */}
      {!activePlan ? (
        <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-6 sm:p-8 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#141414] border border-white/[0.08] text-emerald-400 mx-auto">
            <Route size={18} />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-medium text-[#eef0f4]">
              Crie um plano para acompanhar sua trilha
            </h3>
            <p className="text-xs text-[#8b92a0] leading-relaxed">
              Organize as disciplinas de um concurso ou objetivo (ex: Banco do Brasil), cadastre tópicos e subtópicos e acompanhe o que já foi concluído e revisado.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreatePlanForm}
            className="min-h-[42px] sm:min-h-0 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white inline-flex items-center gap-1.5"
          >
            <Plus size={14} />
            Criar plano de estudos
          </button>
        </section>
      ) : (
        <>
          {/* ── BARRA DE PROGRESSÃO GERAL DO PLANO ── */}
          <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2.5">
              <div className="flex items-baseline justify-between sm:justify-start gap-2.5 min-w-0">
                <span className="text-sm font-medium text-[#eef0f4] truncate">{activePlan.name}</span>
                <span className="sm:hidden text-sm font-medium text-emerald-400 tabular-nums shrink-0">
                  {planSummary.overallPct}%
                </span>
              </div>

              <span className="hidden sm:inline text-xs text-[#8b92a0] tabular-nums">
                {planSummary.completedDiscs} de {planSummary.totalDiscs}{' '}
                {planSummary.totalDiscs === 1 ? 'disciplina concluída' : 'disciplinas concluídas'}
                <span className="mx-1.5 text-white/20">·</span>
                {planSummary.completedTopics} de {planSummary.totalTopics}{' '}
                {planSummary.totalTopics === 1 ? 'tópico concluído' : 'tópicos concluídos'}
                {planSummary.totalSubtopics > 0 && (
                  <>
                    <span className="mx-1.5 text-white/20">·</span>
                    {planSummary.completedSubtopics}/{planSummary.totalSubtopics} subtópicos
                  </>
                )}
              </span>

              <div className="hidden sm:flex items-center gap-3 text-xs text-[#8b92a0] tabular-nums shrink-0">
                <span>{planSummary.totalActivities} atividades</span>
                <span className="text-white/20">·</span>
                <span>{planSummary.totalRevisions} revisões</span>
                {planSummary.totalQuestions > 0 && (
                  <>
                    <span className="text-white/20">·</span>
                    <span>{planSummary.totalQuestions} questões</span>
                  </>
                )}
                <span className="text-white/20">·</span>
                <span>{formatDurationSeconds(planSummary.totalSeconds)}</span>
                <span className="text-sm font-medium text-emerald-400">
                  {planSummary.overallPct}%
                </span>
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500/80 transition-[width] duration-300"
                style={{ width: `${planSummary.overallPct}%` }}
              />
            </div>

            {/* Resumo compacto em grade no mobile */}
            <div className="grid grid-cols-3 sm:hidden gap-2 pt-0.5 text-[11px] tabular-nums">
              <div className="rounded-lg bg-[#16171b] border border-white/[0.05] px-2.5 py-2">
                <span className="block text-[10px] text-[#7e8594]">Disciplinas</span>
                <span className="text-xs font-medium text-[#eef0f4]">
                  {planSummary.completedDiscs}/{planSummary.totalDiscs}
                </span>
              </div>
              <div className="rounded-lg bg-[#16171b] border border-white/[0.05] px-2.5 py-2">
                <span className="block text-[10px] text-[#7e8594]">Tópicos</span>
                <span className="text-xs font-medium text-[#eef0f4]">
                  {planSummary.completedTopics}/{planSummary.totalTopics}
                </span>
              </div>
              <div className="rounded-lg bg-[#16171b] border border-white/[0.05] px-2.5 py-2">
                <span className="block text-[10px] text-[#7e8594]">Tempo</span>
                <span className="text-xs font-medium text-[#eef0f4]">
                  {formatDurationSeconds(planSummary.totalSeconds)}
                </span>
              </div>
              <div className="rounded-lg bg-[#16171b] border border-white/[0.05] px-2.5 py-2">
                <span className="block text-[10px] text-[#7e8594]">Atividades</span>
                <span className="text-xs font-medium text-slate-200">{planSummary.totalActivities}</span>
              </div>
              <div className="rounded-lg bg-[#16171b] border border-white/[0.05] px-2.5 py-2">
                <span className="block text-[10px] text-[#7e8594]">Revisões</span>
                <span className="text-xs font-medium text-slate-200">{planSummary.totalRevisions}</span>
              </div>
              <div className="rounded-lg bg-[#16171b] border border-white/[0.05] px-2.5 py-2">
                <span className="block text-[10px] text-[#7e8594]">
                  {planSummary.totalQuestions > 0 ? 'Questões' : 'Subtópicos'}
                </span>
                <span className="text-xs font-medium text-slate-200">
                  {planSummary.totalQuestions > 0
                    ? planSummary.totalQuestions
                    : `${planSummary.completedSubtopics}/${planSummary.totalSubtopics}`}
                </span>
              </div>
            </div>

            {/* Toolbar discreta da tabela */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                <div className="relative w-full sm:w-56">
                  <Search
                    size={13}
                    className="absolute left-3 sm:left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filtrar disciplina ou tópico..."
                    className="w-full min-h-[40px] sm:min-h-0 rounded-lg bg-[#141414] border border-white/[0.08] pl-8 sm:pl-7 pr-8 py-2 sm:py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:inline-flex items-center rounded-lg bg-[#141414] border border-white/[0.07] p-0.5 text-[11.5px] sm:text-[11px]">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'pending', label: 'Pendentes' },
                      { id: 'completed', label: 'Concluídos' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`min-h-[34px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-md transition-colors text-center ${
                        statusFilter === opt.id
                          ? 'bg-[#2a2a2a] text-white font-medium'
                          : 'text-[#8b92a0] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 text-[11.5px] sm:text-[11px] text-[#8b92a0]">
                <label className="inline-flex items-center gap-2 sm:gap-1.5 cursor-pointer select-none hover:text-slate-200 min-h-[36px] sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={scopeOnlyPlanActivities}
                    onChange={(e) => setScopeOnlyPlanActivities(e.target.checked)}
                    className="w-4 h-4 sm:w-3.5 sm:h-3.5 rounded border-white/20 bg-[#141414] text-blue-600 focus:ring-0"
                  />
                  <span>Somente deste plano</span>
                </label>

                {trailRows.length > 0 && (
                  <button
                    type="button"
                    onClick={allExpanded ? collapseAll : expandAll}
                    className="min-h-[36px] sm:min-h-0 px-2 sm:px-0 rounded-lg text-slate-300 hover:text-white transition-colors"
                  >
                    {allExpanded ? 'Recolher tudo' : 'Expandir tudo'}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* ── TABELA EXPANSÍVEL DA TRILHA (DESKTOP + CARDS MOBILE) ── */}
          <section className="rounded-xl bg-[#202020] border border-white/[0.07] overflow-hidden">
            {planDisciplines.length === 0 ? (
              <div className="p-6 sm:p-8 text-center space-y-3">
                <p className="text-xs text-[#8b92a0]">
                  Este plano ainda não tem disciplinas selecionadas.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openEditPlanForm}
                    className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                  >
                    Selecionar disciplinas
                  </button>
                  <button
                    type="button"
                    onClick={onGoToBench}
                    className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#141414] hover:bg-[#262626] border border-white/[0.09] text-xs text-slate-200"
                  >
                    Cadastrar na Bancada
                  </button>
                </div>
              </div>
            ) : filteredTrailRows.length === 0 ? (
              <div className="p-6 sm:p-8 text-center text-xs text-[#8b92a0]">
                Nenhuma disciplina ou tópico corresponde aos filtros atuais.
              </div>
            ) : (
              <>
                {/* ── VISUALIZAÇÃO MOBILE EM ACCORDION (SEM SCROLL HORIZONTAL) ── */}
                <div className="md:hidden divide-y divide-white/[0.06]">
                  {filteredTrailRows.map((row) => {
                    const disc = row.discipline;
                    const isExpanded = Boolean(expandedDisciplineIds[disc.id]);
                    const colorMeta = getDisciplineColorMeta(disc.color);
                    const topicKeys = row.topics.map((t) => t.key);
                    const allSubKeys = row.topics.flatMap((t) =>
                      t.subtopics.map((s) => s.key)
                    );

                    return (
                      <div key={disc.id} className={isExpanded ? 'bg-[#191a1e]' : 'bg-transparent'}>
                        {/* Cabeçalho da disciplina */}
                        <div
                          onClick={() => toggleExpandDiscipline(disc.id)}
                          className="p-3.5 flex flex-col gap-2.5 cursor-pointer active:bg-white/[0.03] transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              disabled={trailBusyKey === `disc:${disc.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggleDisciplineCompleted(
                                  disc.id,
                                  topicKeys,
                                  allSubKeys,
                                  row.isDisciplineCompleted
                                );
                              }}
                              aria-label={
                                row.isDisciplineCompleted
                                  ? `Marcar ${disc.name} como pendente`
                                  : `Marcar ${disc.name} como concluída`
                              }
                              className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                                row.isDisciplineCompleted
                                  ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                                  : row.completedTopics > 0
                                  ? 'bg-white/[0.04] border-white/25 text-slate-300'
                                  : 'bg-[#141414] border-white/15 text-transparent'
                              }`}
                            >
                              {row.isDisciplineCompleted ? (
                                <Check size={14} />
                              ) : row.completedTopics > 0 ? (
                                <span className="w-2 h-2 rounded-sm bg-emerald-400" />
                              ) : null}
                            </button>

                            <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`text-[13.5px] font-medium truncate ${
                                    row.isDisciplineCompleted ? 'text-slate-300' : 'text-[#eef0f4]'
                                  }`}
                                >
                                  {disc.name}
                                </span>
                                {disc.code && (
                                  <span className="text-[10px] text-[#8b92a0] shrink-0">
                                    {disc.code}
                                  </span>
                                )}
                              </div>
                            </div>

                            <span className="text-slate-400 shrink-0 pl-1">
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </span>
                          </div>

                          {/* Progresso e métricas compactas */}
                          <div className="flex items-center gap-2.5 pl-9">
                            <div className="flex-1 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-500/75 transition-[width] duration-200"
                                style={{ width: `${row.progressPct}%` }}
                              />
                            </div>
                            <span className="text-[11px] text-[#a0a7b5] tabular-nums shrink-0">
                              {row.totalTopics > 0
                                ? `${row.completedTopics}/${row.totalTopics}`
                                : row.isDisciplineCompleted
                                ? 'Concluída'
                                : 'Pendente'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 pl-9 text-[11px] text-[#8b92a0] tabular-nums">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                              <span>
                                {row.metrics.doneCount} ativ.
                                {row.metrics.plannedCount > 0 ? ` (+${row.metrics.plannedCount})` : ''}
                              </span>
                              {row.metrics.revisionsCount > 0 && (
                                <span>{row.metrics.revisionsCount} rev.</span>
                              )}
                              {row.metrics.questionsCount > 0 && (
                                <span>{row.metrics.questionsCount} q.</span>
                              )}
                              {row.metrics.seconds > 0 && (
                                <span>{formatDurationSeconds(row.metrics.seconds)}</span>
                              )}
                              {row.metrics.lastDate && (
                                <span>{formatDateBrShort(row.metrics.lastDate)}</span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenActivities({
                                  planId: activePlan.id,
                                  disciplineId: disc.id,
                                });
                              }}
                              className="min-h-[32px] px-2 rounded-md bg-white/[0.04] border border-white/[0.07] text-[11px] text-slate-200 inline-flex items-center gap-0.5 shrink-0"
                            >
                              <span>Atividades</span>
                              <ArrowUpRight size={11} />
                            </button>
                          </div>
                        </div>

                        {/* Tópicos & subtópicos expandidos */}
                        {isExpanded && (
                          <div className="border-t border-white/[0.05] bg-[#151619] px-3 py-2.5 space-y-2">
                            {row.topics.length === 0 && (
                              <p className="text-xs text-[#8b92a0] px-1 py-1.5">
                                Nenhum tópico cadastrado ainda para {disc.name}.
                              </p>
                            )}

                            {row.topics.map((topic) => {
                              const subKeys = topic.subtopics.map((s) => s.key);
                              const isAddingSub = addingSubtopicTargetKey === topic.key;

                              return (
                                <div
                                  key={topic.key}
                                  className="rounded-lg bg-[#1c1d22] border border-white/[0.06] overflow-hidden"
                                >
                                  <div className="p-2.5 space-y-2">
                                    <div className="flex items-start gap-2.5">
                                      <button
                                        type="button"
                                        disabled={trailBusyKey === topic.key}
                                        onClick={() =>
                                          void handleToggleTopicCompleted(
                                            disc.id,
                                            topic.key,
                                            subKeys,
                                            topic.completed
                                          )
                                        }
                                        aria-label={
                                          topic.completed
                                            ? `Marcar ${topic.name} como pendente`
                                            : `Marcar ${topic.name} como concluído`
                                        }
                                        className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                                          topic.completed
                                            ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                                            : topic.completedSubCount > 0
                                            ? 'bg-white/[0.04] border-white/25 text-slate-300'
                                            : 'bg-[#141414] border-white/15 text-transparent'
                                        }`}
                                      >
                                        {topic.completed ? (
                                          <Check size={12} />
                                        ) : topic.completedSubCount > 0 ? (
                                          <Circle size={7} className="fill-emerald-400 text-emerald-400" />
                                        ) : null}
                                      </button>

                                      <div className="min-w-0 flex-1">
                                        {renamingTopicTargetKey === topic.key ? (
                                          <form
                                            onSubmit={(e) => {
                                              e.preventDefault();
                                              void handleCommitRenameTopicInTrail(
                                                disc,
                                                topic.key,
                                                topic.name
                                              );
                                            }}
                                            className="flex flex-col gap-2"
                                          >
                                            <input
                                              type="text"
                                              value={renameTopicValue}
                                              onChange={(e) => setRenameTopicValue(e.target.value)}
                                              autoFocus
                                              disabled={trailBusyKey === `rename:${topic.key}`}
                                              className="w-full min-h-[38px] rounded-md bg-[#141414] border border-blue-500/50 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                                            />
                                            <div className="flex items-center gap-2">
                                              <button
                                                type="submit"
                                                disabled={
                                                  trailBusyKey === `rename:${topic.key}` ||
                                                  !renameTopicValue.trim()
                                                }
                                                className="flex-1 min-h-[36px] rounded-md bg-blue-600 disabled:opacity-40 text-xs font-medium text-white"
                                              >
                                                Salvar
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setRenamingTopicTargetKey(null);
                                                  setRenameTopicValue('');
                                                }}
                                                className="flex-1 min-h-[36px] rounded-md bg-white/[0.05] text-xs text-slate-300"
                                              >
                                                Cancelar
                                              </button>
                                            </div>
                                          </form>
                                        ) : (
                                          <>
                                            <p
                                              className={`text-[13px] leading-snug break-words ${
                                                topic.completed
                                                  ? 'text-slate-400 line-through decoration-white/20'
                                                  : 'text-slate-100'
                                              }`}
                                            >
                                              {topic.name}
                                            </p>
                                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums text-[#8b92a0]">
                                              <span
                                                className={
                                                  topic.completed
                                                    ? 'text-emerald-400'
                                                    : topic.metrics.doneCount > 0 || topic.completedSubCount > 0
                                                    ? 'text-slate-300'
                                                    : 'text-[#6c7380]'
                                                }
                                              >
                                                {topic.completed
                                                  ? 'Concluído'
                                                  : topic.metrics.doneCount > 0 || topic.completedSubCount > 0
                                                  ? 'Em estudo'
                                                  : 'Pendente'}
                                              </span>
                                              {topic.subtopics.length > 0 && (
                                                <span>
                                                  · {topic.completedSubCount}/{topic.subtopics.length} sub
                                                </span>
                                              )}
                                              {topic.metrics.doneCount > 0 && (
                                                <span>· {topic.metrics.doneCount} ativ.</span>
                                              )}
                                              {topic.metrics.revisionsCount > 0 && (
                                                <span>· {topic.metrics.revisionsCount} rev.</span>
                                              )}
                                              {topic.metrics.seconds > 0 && (
                                                <span>· {formatDurationSeconds(topic.metrics.seconds)}</span>
                                              )}
                                              {topic.metrics.lastDate && (
                                                <span>· {formatDateBrShort(topic.metrics.lastDate)}</span>
                                              )}
                                            </div>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    {renamingTopicTargetKey !== topic.key && (
                                      <div className="flex items-center justify-end gap-1.5 pl-8">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setAddingSubtopicTargetKey(
                                              isAddingSub ? null : topic.key
                                            );
                                            setNewSubtopicInput('');
                                          }}
                                          className="min-h-[34px] px-2.5 rounded-md bg-white/[0.04] border border-white/[0.06] text-[11px] text-slate-300 inline-flex items-center gap-1"
                                        >
                                          <Plus size={11} />
                                          Subtópico
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRenamingTopicTargetKey(topic.key);
                                            setRenameTopicValue(topic.name);
                                          }}
                                          aria-label={`Renomear tópico ${topic.name}`}
                                          className="min-w-[34px] min-h-[34px] rounded-md bg-white/[0.04] border border-white/[0.06] text-slate-300 inline-flex items-center justify-center"
                                        >
                                          <Pencil size={12} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenActivities({
                                              planId: activePlan.id,
                                              disciplineId: disc.id,
                                              subjectHint: topic.name,
                                            })
                                          }
                                          aria-label={`Atividades de ${topic.name}`}
                                          className="min-w-[34px] min-h-[34px] rounded-md bg-white/[0.04] border border-white/[0.06] text-slate-300 inline-flex items-center justify-center"
                                        >
                                          <ArrowUpRight size={13} />
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {/* Subtópicos mobile */}
                                  {(topic.subtopics.length > 0 || isAddingSub) && (
                                    <div className="border-t border-white/[0.05] bg-[#141519] px-2.5 py-2 space-y-1.5">
                                      {topic.subtopics.map((sub) => (
                                        <div
                                          key={sub.key}
                                          className="flex items-center gap-2 py-1 pl-2 pr-1"
                                        >
                                          <button
                                            type="button"
                                            disabled={trailBusyKey === sub.key}
                                            onClick={() =>
                                              void handleToggleSubtopicCompleted(
                                                topic.key,
                                                sub.key,
                                                subKeys,
                                                sub.completed
                                              )
                                            }
                                            aria-label={`Marcar subtópico ${sub.name}`}
                                            className={`w-6 h-6 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                              sub.completed
                                                ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                                                : 'bg-[#1c1d22] border-white/15 text-transparent'
                                            }`}
                                          >
                                            {sub.completed && <Check size={11} />}
                                          </button>
                                          <div className="min-w-0 flex-1">
                                            <p
                                              className={`text-xs break-words ${
                                                sub.completed
                                                  ? 'text-slate-500 line-through decoration-white/15'
                                                  : 'text-slate-300'
                                              }`}
                                            >
                                              {sub.name}
                                            </p>
                                            {(sub.metrics.doneCount > 0 || sub.metrics.seconds > 0) && (
                                              <p className="text-[10.5px] text-[#7c8391] tabular-nums">
                                                {sub.metrics.doneCount > 0 ? `${sub.metrics.doneCount} ativ.` : ''}
                                                {sub.metrics.doneCount > 0 && sub.metrics.seconds > 0 ? ' · ' : ''}
                                                {sub.metrics.seconds > 0 ? formatDurationSeconds(sub.metrics.seconds) : ''}
                                              </p>
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleRemoveSubtopic(
                                                topic.key,
                                                sub.name,
                                                sub.key
                                              )
                                            }
                                            aria-label={`Remover subtópico ${sub.name}`}
                                            className="min-w-[34px] min-h-[34px] rounded-md text-slate-500 hover:text-rose-400 inline-flex items-center justify-center shrink-0"
                                          >
                                            <X size={13} />
                                          </button>
                                        </div>
                                      ))}

                                      {isAddingSub && (
                                        <form
                                          onSubmit={(e) => {
                                            e.preventDefault();
                                            void handleAddSubtopicInline(topic.key);
                                          }}
                                          className="flex flex-col gap-2 pt-1"
                                        >
                                          <input
                                            type="text"
                                            value={newSubtopicInput}
                                            onChange={(e) => setNewSubtopicInput(e.target.value)}
                                            placeholder={`Novo subtópico em "${topic.name}"...`}
                                            autoFocus
                                            className="w-full min-h-[40px] rounded-md bg-[#1c1d22] border border-white/[0.1] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                                          />
                                          <div className="flex items-center gap-2">
                                            <button
                                              type="submit"
                                              disabled={!newSubtopicInput.trim()}
                                              className="flex-1 min-h-[38px] rounded-md bg-blue-600 disabled:opacity-40 text-xs font-medium text-white"
                                            >
                                              Salvar subtópico
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setAddingSubtopicTargetKey(null)}
                                              className="flex-1 min-h-[38px] rounded-md bg-white/[0.05] text-xs text-slate-300"
                                            >
                                              Cancelar
                                            </button>
                                          </div>
                                        </form>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}

                            {/* Adicionar tópico inline mobile */}
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleAddTopicInline(disc);
                              }}
                              className="flex flex-col gap-2 pt-1"
                            >
                              <input
                                type="text"
                                value={newTopicInputs[disc.id] ?? ''}
                                onChange={(e) =>
                                  setNewTopicInputs((prev) => ({
                                    ...prev,
                                    [disc.id]: e.target.value,
                                  }))
                                }
                                placeholder={`Adicionar tópico em ${disc.name}...`}
                                className="w-full min-h-[40px] rounded-lg bg-[#1c1d22] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                              />
                              <button
                                type="submit"
                                disabled={
                                  trailBusyKey === `add-topic:${disc.id}` ||
                                  !(newTopicInputs[disc.id] ?? '').trim()
                                }
                                className="w-full min-h-[40px] rounded-lg bg-[#24262e] border border-white/[0.09] disabled:opacity-40 text-xs text-slate-100 inline-flex items-center justify-center gap-1.5"
                              >
                                <Plus size={13} />
                                Adicionar tópico
                              </button>
                            </form>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* ── VISUALIZAÇÃO DESKTOP EM TABELA ── */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/[0.07] bg-[#1b1b1b] text-[11px] font-medium text-[#8b92a0]">
                        <th className="py-2.5 pl-4 pr-3 min-w-[260px]">
                          Disciplina / Tópicos da trilha
                        </th>
                        <th className="py-2.5 px-3 w-36">Progressão</th>
                        <th className="py-2.5 px-3 text-right w-24 tabular-nums">Atividades</th>
                        <th className="py-2.5 px-3 text-right w-24 tabular-nums">Revisões</th>
                        <th className="py-2.5 px-3 text-right w-24 tabular-nums">Questões</th>
                        <th className="py-2.5 px-3 text-right w-24 tabular-nums">Tempo</th>
                        <th className="py-2.5 px-3 text-right w-28 tabular-nums">Último estudo</th>
                        <th className="py-2.5 pl-2 pr-4 text-right w-24" />
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-white/[0.05] text-xs">
                      {filteredTrailRows.map((row) => {
                        const disc = row.discipline;
                        const isExpanded = Boolean(expandedDisciplineIds[disc.id]);
                        const colorMeta = getDisciplineColorMeta(disc.color);
                        const topicKeys = row.topics.map((t) => t.key);
                        const allSubKeys = row.topics.flatMap((t) =>
                          t.subtopics.map((s) => s.key)
                        );

                        return (
                          <React.Fragment key={disc.id}>
                            {/* Linha principal da Disciplina */}
                            <tr
                              onClick={() => toggleExpandDiscipline(disc.id)}
                              className={`cursor-pointer transition-colors ${
                                isExpanded
                                  ? 'bg-[#262626]'
                                  : 'hover:bg-white/[0.03]'
                              }`}
                            >
                              <td className="py-3 pl-4 pr-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <button
                                    type="button"
                                    disabled={trailBusyKey === `disc:${disc.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleToggleDisciplineCompleted(
                                        disc.id,
                                        topicKeys,
                                        allSubKeys,
                                        row.isDisciplineCompleted
                                      );
                                    }}
                                    title={
                                      row.isDisciplineCompleted
                                        ? 'Marcar disciplina como pendente'
                                        : 'Marcar disciplina como concluída'
                                    }
                                    className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                      row.isDisciplineCompleted
                                        ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                                        : row.completedTopics > 0
                                        ? 'bg-white/[0.04] border-white/25 text-slate-300'
                                        : 'bg-[#141414] border-white/15 text-transparent hover:border-white/35'
                                    }`}
                                  >
                                    {row.isDisciplineCompleted ? (
                                      <Check size={11} />
                                    ) : row.completedTopics > 0 ? (
                                      <span className="w-1.5 h-1.5 rounded-sm bg-emerald-400" />
                                    ) : null}
                                  </button>

                                  <span className="text-slate-400 shrink-0">
                                    {isExpanded ? (
                                      <ChevronDown size={14} />
                                    ) : (
                                      <ChevronRight size={14} />
                                    )}
                                  </span>

                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorMeta.dotCls}`}
                                  />

                                  <span
                                    className={`font-medium truncate ${
                                      row.isDisciplineCompleted
                                        ? 'text-slate-300'
                                        : 'text-[#eef0f4]'
                                    }`}
                                  >
                                    {disc.name}
                                  </span>

                                  {disc.code && (
                                    <span className="text-[10px] text-[#8b92a0] shrink-0">
                                      {disc.code}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1 rounded-full bg-white/[0.07] overflow-hidden min-w-[44px]">
                                    <div
                                      className="h-full rounded-full bg-emerald-500/75 transition-[width] duration-200"
                                      style={{ width: `${row.progressPct}%` }}
                                    />
                                  </div>
                                  <span className="text-[11px] text-[#8b92a0] tabular-nums whitespace-nowrap">
                                    {row.totalTopics > 0
                                      ? `${row.completedTopics}/${row.totalTopics}`
                                      : row.isDisciplineCompleted
                                      ? 'Concluída'
                                      : 'Pendente'}
                                  </span>
                                </div>
                              </td>

                              <td className="py-3 px-3 text-right tabular-nums text-slate-300">
                                {row.metrics.doneCount > 0 || row.metrics.plannedCount > 0 ? (
                                  <>
                                    <span>{row.metrics.doneCount}</span>
                                    {row.metrics.plannedCount > 0 && (
                                      <span className="text-[10px] text-[#8b92a0] ml-1">
                                        (+{row.metrics.plannedCount})
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-[#5d6472]">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3 text-right tabular-nums text-slate-300">
                                {row.metrics.revisionsCount > 0 ? (
                                  row.metrics.revisionsCount
                                ) : (
                                  <span className="text-[#5d6472]">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3 text-right tabular-nums text-slate-300">
                                {row.metrics.questionsCount > 0 ? (
                                  row.metrics.questionsCount
                                ) : (
                                  <span className="text-[#5d6472]">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3 text-right tabular-nums text-slate-300">
                                {row.metrics.seconds > 0 ? (
                                  formatDurationSeconds(row.metrics.seconds)
                                ) : (
                                  <span className="text-[#5d6472]">—</span>
                                )}
                              </td>

                              <td className="py-3 px-3 text-right tabular-nums text-[#8b92a0]">
                                {row.metrics.lastDate ? (
                                  formatDateBrShort(row.metrics.lastDate)
                                ) : (
                                  <span className="text-[#5d6472]">—</span>
                                )}
                              </td>

                              <td
                                className="py-3 pl-2 pr-4 text-right"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenActivities({
                                      planId: activePlan.id,
                                      disciplineId: disc.id,
                                    })
                                  }
                                  className="text-[11px] text-[#8b92a0] hover:text-white inline-flex items-center gap-0.5 transition-colors"
                                  title="Abrir atividades desta disciplina"
                                >
                                  <span>Atividades</span>
                                  <ArrowUpRight size={11} />
                                </button>
                              </td>
                            </tr>

                            {/* Linhas expandidas: Tópicos e Subtópicos em formato de trilha */}
                            {isExpanded && row.topics.length === 0 && (
                              <tr className="bg-[#161616]">
                                <td colSpan={8} className="py-3 pl-12 pr-4 text-xs text-[#8b92a0]">
                                  Nenhum tópico cadastrado ainda para {disc.name}. Adicione o primeiro tópico da trilha abaixo.
                                </td>
                              </tr>
                            )}

                            {isExpanded &&
                              row.topics.map((topic, tIdx) => {
                                const isLastTopic = tIdx === row.topics.length - 1;
                                const subKeys = topic.subtopics.map((s) => s.key);
                                const isAddingSub = addingSubtopicTargetKey === topic.key;

                                return (
                                  <React.Fragment key={topic.key}>
                                    {/* Linha do Tópico */}
                                    <tr className="bg-[#161616] hover:bg-white/[0.02] transition-colors">
                                      <td className="py-2.5 pl-11 pr-3 relative">
                                        <span
                                          aria-hidden="true"
                                          className={`absolute left-[26px] w-px bg-white/[0.09] top-0 ${
                                            isLastTopic &&
                                            topic.subtopics.length === 0 &&
                                            !isAddingSub
                                              ? 'bottom-1/2'
                                              : 'bottom-0'
                                          }`}
                                        />
                                        <span
                                          aria-hidden="true"
                                          className="absolute left-[26px] top-1/2 w-3 h-px bg-white/[0.09]"
                                        />

                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <button
                                            type="button"
                                            disabled={trailBusyKey === topic.key}
                                            onClick={() =>
                                              void handleToggleTopicCompleted(
                                                disc.id,
                                                topic.key,
                                                subKeys,
                                                topic.completed
                                              )
                                            }
                                            title={
                                              topic.completed
                                                ? 'Marcar tópico como pendente'
                                                : 'Marcar tópico como concluído'
                                            }
                                            className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                                              topic.completed
                                                ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                                                : topic.completedSubCount > 0
                                                ? 'bg-white/[0.04] border-white/25 text-slate-300'
                                                : 'bg-[#141414] border-white/15 text-transparent hover:border-white/35'
                                            }`}
                                          >
                                            {topic.completed ? (
                                              <Check size={10} />
                                            ) : topic.completedSubCount > 0 ? (
                                              <Circle size={6} className="fill-emerald-400 text-emerald-400" />
                                            ) : null}
                                          </button>

                                          {renamingTopicTargetKey === topic.key ? (
                                            <form
                                              onSubmit={(e) => {
                                                e.preventDefault();
                                                void handleCommitRenameTopicInTrail(
                                                  disc,
                                                  topic.key,
                                                  topic.name
                                                );
                                              }}
                                              className="flex items-center gap-1.5 flex-1 min-w-0"
                                            >
                                              <input
                                                type="text"
                                                value={renameTopicValue}
                                                onChange={(e) => setRenameTopicValue(e.target.value)}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Escape') {
                                                    setRenamingTopicTargetKey(null);
                                                    setRenameTopicValue('');
                                                  }
                                                }}
                                                autoFocus
                                                disabled={trailBusyKey === `rename:${topic.key}`}
                                                className="flex-1 min-w-[140px] max-w-xs rounded bg-[#1e1e1e] border border-blue-500/50 px-2 py-0.5 text-xs text-white focus:outline-none"
                                              />
                                              <button
                                                type="submit"
                                                disabled={
                                                  trailBusyKey === `rename:${topic.key}` ||
                                                  !renameTopicValue.trim()
                                                }
                                                className="p-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white"
                                                title="Salvar nome"
                                              >
                                                <Check size={11} />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setRenamingTopicTargetKey(null);
                                                  setRenameTopicValue('');
                                                }}
                                                className="p-1 text-slate-400 hover:text-white"
                                                title="Cancelar"
                                              >
                                                <X size={11} />
                                              </button>
                                            </form>
                                          ) : (
                                            <>
                                              <span
                                                className={`truncate ${
                                                  topic.completed
                                                    ? 'text-slate-400 line-through decoration-white/20'
                                                    : 'text-slate-200'
                                                }`}
                                              >
                                                {topic.name}
                                              </span>

                                              {topic.subtopics.length > 0 && (
                                                <span className="text-[10.5px] text-[#8b92a0] tabular-nums shrink-0">
                                                  {topic.completedSubCount}/{topic.subtopics.length} sub
                                                </span>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      </td>

                                      <td className="py-2.5 px-3 text-[11px] tabular-nums">
                                        {topic.completed ? (
                                          <span className="text-emerald-400">Concluído</span>
                                        ) : topic.metrics.doneCount > 0 ||
                                          topic.completedSubCount > 0 ? (
                                          <span className="text-slate-300">Em estudo</span>
                                        ) : (
                                          <span className="text-[#6c7380]">Pendente</span>
                                        )}
                                      </td>

                                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                                        {topic.metrics.doneCount > 0 ? (
                                          topic.metrics.doneCount
                                        ) : (
                                          <span className="text-[#5d6472]">—</span>
                                        )}
                                      </td>

                                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                                        {topic.metrics.revisionsCount > 0 ? (
                                          topic.metrics.revisionsCount
                                        ) : (
                                          <span className="text-[#5d6472]">—</span>
                                        )}
                                      </td>

                                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                                        {topic.metrics.questionsCount > 0 ? (
                                          topic.metrics.questionsCount
                                        ) : (
                                          <span className="text-[#5d6472]">—</span>
                                        )}
                                      </td>

                                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                                        {topic.metrics.seconds > 0 ? (
                                          formatDurationSeconds(topic.metrics.seconds)
                                        ) : (
                                          <span className="text-[#5d6472]">—</span>
                                        )}
                                      </td>

                                      <td className="py-2.5 px-3 text-right tabular-nums text-[#8b92a0]">
                                        {topic.metrics.lastDate ? (
                                          formatDateBrShort(topic.metrics.lastDate)
                                        ) : (
                                          <span className="text-[#5d6472]">—</span>
                                        )}
                                      </td>

                                      <td className="py-2.5 pl-2 pr-4">
                                        <div className="flex items-center justify-end gap-2">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setAddingSubtopicTargetKey(
                                                isAddingSub ? null : topic.key
                                              );
                                              setNewSubtopicInput('');
                                            }}
                                            className="text-[11px] text-[#8b92a0] hover:text-white whitespace-nowrap transition-colors"
                                            title="Adicionar subtópico"
                                          >
                                            + Subtópico
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setRenamingTopicTargetKey(topic.key);
                                              setRenameTopicValue(topic.name);
                                            }}
                                            className="text-[#8b92a0] hover:text-blue-300 transition-colors"
                                            title="Renomear tópico"
                                            aria-label={`Renomear tópico ${topic.name}`}
                                          >
                                            <Pencil size={12} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onOpenActivities({
                                                planId: activePlan.id,
                                                disciplineId: disc.id,
                                                subjectHint: topic.name,
                                              })
                                            }
                                            className="text-[#8b92a0] hover:text-white transition-colors"
                                            title="Abrir atividades deste tópico"
                                          >
                                            <ArrowUpRight size={12} />
                                          </button>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Linhas dos Subtópicos */}
                                    {topic.subtopics.map((sub, sIdx) => {
                                      const isLastSub =
                                        sIdx === topic.subtopics.length - 1 && !isAddingSub;
                                      return (
                                        <tr
                                          key={sub.key}
                                          className="group bg-[#141414]/75 hover:bg-white/[0.02] transition-colors"
                                        >
                                          <td className="py-2 pl-16 pr-3 relative">
                                            <span
                                              aria-hidden="true"
                                              className={`absolute left-[26px] top-0 w-px bg-white/[0.09] ${
                                                isLastTopic && isLastSub ? 'bottom-1/2' : 'bottom-0'
                                              }`}
                                            />
                                            <span
                                              aria-hidden="true"
                                              className={`absolute left-[48px] top-0 w-px bg-white/[0.06] ${
                                                isLastSub ? 'bottom-1/2' : 'bottom-0'
                                              }`}
                                            />
                                            <span
                                              aria-hidden="true"
                                              className="absolute left-[48px] top-1/2 w-2.5 h-px bg-white/[0.06]"
                                            />

                                            <div className="flex items-center gap-2 min-w-0">
                                              <button
                                                type="button"
                                                disabled={trailBusyKey === sub.key}
                                                onClick={() =>
                                                  void handleToggleSubtopicCompleted(
                                                    topic.key,
                                                    sub.key,
                                                    subKeys,
                                                    sub.completed
                                                  )
                                                }
                                                className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                                  sub.completed
                                                    ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                                                    : 'bg-[#141414] border-white/15 text-transparent hover:border-white/35'
                                                }`}
                                              >
                                                {sub.completed && <Check size={9} />}
                                              </button>

                                              <span
                                                className={`text-[11.5px] truncate ${
                                                  sub.completed
                                                    ? 'text-slate-500 line-through decoration-white/15'
                                                    : 'text-slate-300'
                                                }`}
                                              >
                                                {sub.name}
                                              </span>
                                            </div>
                                          </td>

                                          <td className="py-2 px-3 text-[10.5px] tabular-nums">
                                            {sub.completed ? (
                                              <span className="text-emerald-400/90">Concluído</span>
                                            ) : (
                                              <span className="text-[#626975]">Pendente</span>
                                            )}
                                          </td>

                                          <td className="py-2 px-3 text-right text-[11px] tabular-nums text-slate-400">
                                            {sub.metrics.doneCount > 0 ? (
                                              sub.metrics.doneCount
                                            ) : (
                                              <span className="text-[#4c525e]">—</span>
                                            )}
                                          </td>

                                          <td className="py-2 px-3 text-right text-[11px] tabular-nums text-slate-400">
                                            {sub.metrics.revisionsCount > 0 ? (
                                              sub.metrics.revisionsCount
                                            ) : (
                                              <span className="text-[#4c525e]">—</span>
                                            )}
                                          </td>

                                          <td className="py-2 px-3 text-right text-[11px] tabular-nums text-slate-400">
                                            {sub.metrics.questionsCount > 0 ? (
                                              sub.metrics.questionsCount
                                            ) : (
                                              <span className="text-[#4c525e]">—</span>
                                            )}
                                          </td>

                                          <td className="py-2 px-3 text-right text-[11px] tabular-nums text-slate-400">
                                            {sub.metrics.seconds > 0 ? (
                                              formatDurationSeconds(sub.metrics.seconds)
                                            ) : (
                                              <span className="text-[#4c525e]">—</span>
                                            )}
                                          </td>

                                          <td className="py-2 px-3 text-right text-[11px] tabular-nums text-[#6c7380]">
                                            {sub.metrics.lastDate ? (
                                              formatDateBrShort(sub.metrics.lastDate)
                                            ) : (
                                              <span className="text-[#4c525e]">—</span>
                                            )}
                                          </td>

                                          <td className="py-2 pl-2 pr-4 text-right">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void handleRemoveSubtopic(
                                                  topic.key,
                                                  sub.name,
                                                  sub.key
                                                )
                                              }
                                              title="Remover subtópico"
                                              className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 transition-opacity"
                                            >
                                              <X size={12} />
                                            </button>
                                          </td>
                                        </tr>
                                      );
                                    })}

                                    {/* Input inline para novo subtópico */}
                                    {isAddingSub && (
                                      <tr className="bg-[#141414]">
                                        <td colSpan={8} className="py-2 pl-16 pr-4 relative">
                                          <span
                                            aria-hidden="true"
                                            className={`absolute left-[26px] top-0 w-px bg-white/[0.09] ${
                                              isLastTopic ? 'bottom-1/2' : 'bottom-0'
                                            }`}
                                          />
                                          <form
                                            onSubmit={(e) => {
                                              e.preventDefault();
                                              void handleAddSubtopicInline(topic.key);
                                            }}
                                            className="flex items-center gap-2"
                                          >
                                            <input
                                              type="text"
                                              value={newSubtopicInput}
                                              onChange={(e) => setNewSubtopicInput(e.target.value)}
                                              placeholder={`Novo subtópico em "${topic.name}"...`}
                                              autoFocus
                                              className="flex-1 max-w-sm rounded-md bg-[#1c1c1c] border border-white/[0.1] px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                                            />
                                            <button
                                              type="submit"
                                              disabled={!newSubtopicInput.trim()}
                                              className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-[11px] font-medium text-white"
                                            >
                                              Salvar
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setAddingSubtopicTargetKey(null)}
                                              className="px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                                            >
                                              Cancelar
                                            </button>
                                          </form>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}

                            {/* Linha inline para cadastrar novo tópico na disciplina */}
                            {isExpanded && (
                              <tr className="bg-[#151515]">
                                <td colSpan={8} className="py-2.5 pl-11 pr-4">
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      void handleAddTopicInline(disc);
                                    }}
                                    className="flex flex-wrap items-center gap-2"
                                  >
                                    <input
                                      type="text"
                                      value={newTopicInputs[disc.id] ?? ''}
                                      onChange={(e) =>
                                        setNewTopicInputs((prev) => ({
                                          ...prev,
                                          [disc.id]: e.target.value,
                                        }))
                                      }
                                      placeholder={`Adicionar tópico em ${disc.name}...`}
                                      className="flex-1 min-w-[200px] max-w-sm rounded-md bg-[#1e1e1e] border border-white/[0.08] px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                                    />
                                    <button
                                      type="submit"
                                      disabled={
                                        trailBusyKey === `add-topic:${disc.id}` ||
                                        !(newTopicInputs[disc.id] ?? '').trim()
                                      }
                                      className="px-2.5 py-1 rounded-md bg-[#242424] hover:bg-[#2d2d2d] border border-white/[0.09] disabled:opacity-40 text-[11px] text-slate-200 inline-flex items-center gap-1"
                                    >
                                      <Plus size={12} />
                                      Adicionar tópico
                                    </button>
                                  </form>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* ── DISCIPLINAS DA BANCADA AINDA FORA DO PLANO (ATALHO SUTIL) ── */}
          {unattachedDisciplines.length > 0 && (
            <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-3.5 sm:px-4 sm:py-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#8b92a0] w-full sm:w-auto sm:mr-1">
                Incluir no plano {activePlan.name}:
              </span>
              {unattachedDisciplines.slice(0, 8).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => void handleAttachDisciplineToPlan(d.id)}
                  className="min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-md bg-[#141414] hover:bg-[#262626] border border-white/[0.08] text-[11.5px] sm:text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                >
                  <Plus size={11} />
                  {d.name}
                </button>
              ))}
              {unattachedDisciplines.length > 8 && (
                <button
                  type="button"
                  onClick={openEditPlanForm}
                  className="min-h-[36px] sm:min-h-0 px-2 text-[11.5px] sm:text-[11px] text-blue-400 hover:text-blue-300 sm:ml-1"
                >
                  +{unattachedDisciplines.length - 8} outras
                </button>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
