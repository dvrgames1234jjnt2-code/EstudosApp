'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit3,
  Eye,
  FileText,
  GripVertical,
  Play,
  Plus,
  Settings2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeDisciplineProgress,
  computePlanProgress,
  computeTopicProgress,
  DISCIPLINE_COLOR_OPTIONS,
  formatDateBrShort,
  formatDurationSeconds,
  formatTopicNumber,
  getDisciplineColorMeta,
  getTopicPriorityStyle,
  STUDY_STRATEGY_PRESETS,
  TOPIC_NUMBERING_OPTIONS,
  TOPIC_PRIORITY_PRESETS,
  type ActiveTimerState,
  type StudyActivityRecord,
  type StudyDiscipline,
  type StudyPlan,
  type StudyTopic,
  type TopicNumberingStyle,
} from '@/types/studyPlanner';
import { getTopicIconComponent, TOPIC_ICON_OPTIONS } from './topicIcons';

interface StudyPlanWorkspaceViewProps {
  plan: StudyPlan;
  allPlans: StudyPlan[];
  disciplines: StudyDiscipline[];
  activities: StudyActivityRecord[];
  todayKey: string;
  activeTimer: ActiveTimerState | null;
  onSelectPlan: (planId: string) => void;
  onBackToOverview: () => void;
  onEditPlanModal: (plan: StudyPlan) => void;
  onUpdatePlan: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onCreateDiscipline: (input: {
    name: string;
    color?: string;
    planId?: string | null;
  }) => Promise<StudyDiscipline | void>;
  onUpdateDiscipline: (disciplineId: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onStartTimerOnTopic: (opts: {
    planId: string;
    discipline: StudyDiscipline;
    topic?: StudyTopic;
  }) => void;
  onLogActivityOnTopic: (opts: {
    planId: string;
    disciplineId: string;
    topicId?: string;
    subjectHint?: string;
  }) => void;
  onCelebrate?: () => void;
}

function makeTopicId() {
  return `top_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function StudyPlanWorkspaceView({
  plan,
  allPlans,
  disciplines,
  activities,
  todayKey,
  activeTimer,
  onSelectPlan,
  onBackToOverview,
  onEditPlanModal,
  onUpdatePlan,
  onCreateDiscipline,
  onUpdateDiscipline,
  onStartTimerOnTopic,
  onLogActivityOnTopic,
  onCelebrate,
}: StudyPlanWorkspaceViewProps) {
  const [workspaceMode, setWorkspaceMode] = useState<'view' | 'edit'>('view');
  const [addingDisciplineName, setAddingDisciplineName] = useState('');
  const [addingDisciplineColor, setAddingDisciplineColor] = useState('sky');
  const [attachExistingDiscId, setAttachExistingDiscId] = useState('');
  const [discBusy, setDiscBusy] = useState(false);
  const [discError, setDiscError] = useState<string | null>(null);

  // Inline rename discipline
  const [renamingDiscId, setRenamingDiscId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Inline add topic per discipline
  const [newTopicInputs, setNewTopicInputs] = useState<Record<string, string>>({});
  const [expandedNotesTopicIds, setExpandedNotesTopicIds] = useState<Record<string, boolean>>({});
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [iconPickerTopicId, setIconPickerTopicId] = useState<string | null>(null);

  // Drag state
  const [dragState, setDragState] = useState<{
    disciplineId: string;
    topicId: string;
  } | null>(null);

  const planSummary = useMemo(
    () => computePlanProgress(plan, activities, todayKey),
    [plan, activities, todayKey]
  );

  const planColorMeta = getDisciplineColorMeta(plan.color);

  const disciplineById = useMemo(() => {
    const map = new Map<string, StudyDiscipline>();
    for (const d of disciplines) map.set(d.id, d);
    return map;
  }, [disciplines]);

  const planDisciplines = useMemo(() => {
    const list: StudyDiscipline[] = [];
    for (const id of plan.disciplineIds) {
      const found = disciplineById.get(id);
      if (found && !found.archived) list.push(found);
    }
    return list;
  }, [plan.disciplineIds, disciplineById]);

  const availableToAttach = useMemo(
    () =>
      disciplines.filter(
        (d) => !d.archived && !plan.disciplineIds.includes(d.id)
      ),
    [disciplines, plan.disciplineIds]
  );

  const topicsByDiscipline = useMemo(() => {
    const map = new Map<string, StudyTopic[]>();
    const allTopics = [...(plan.topics ?? [])].sort((a, b) => a.order - b.order);
    for (const t of allTopics) {
      const arr = map.get(t.disciplineId) ?? [];
      arr.push(t);
      map.set(t.disciplineId, arr);
    }
    return map;
  }, [plan.topics]);

  const updatePlanTopics = async (nextTopics: StudyTopic[]) => {
    await onUpdatePlan(plan.id, { topics: nextTopics });
  };

  const handleToggleCollapseDiscipline = async (discId: string) => {
    const prevSettings = plan.disciplineSettings ?? {};
    const curr = prevSettings[discId] ?? {};
    await onUpdatePlan(plan.id, {
      disciplineSettings: {
        ...prevSettings,
        [discId]: { ...curr, collapsed: !curr.collapsed },
      },
    });
  };

  const handleExpandCollapseAll = async (collapsed: boolean) => {
    const nextSettings = { ...(plan.disciplineSettings ?? {}) };
    for (const d of planDisciplines) {
      nextSettings[d.id] = { ...(nextSettings[d.id] ?? {}), collapsed };
    }
    await onUpdatePlan(plan.id, { disciplineSettings: nextSettings });
  };

  const handleChangeDiscNumbering = async (discId: string, style: TopicNumberingStyle) => {
    const prevSettings = plan.disciplineSettings ?? {};
    const curr = prevSettings[discId] ?? {};
    await onUpdatePlan(plan.id, {
      disciplineSettings: {
        ...prevSettings,
        [discId]: { ...curr, numberingStyle: style },
      },
    });
  };

  const handleAddDisciplineToPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = addingDisciplineName.trim();
    if (!clean) return;
    setDiscBusy(true);
    setDiscError(null);
    try {
      const existingMatch = disciplines.find(
        (d) => !d.archived && d.name.trim().toLowerCase() === clean.toLowerCase()
      );
      if (existingMatch) {
        if (!plan.disciplineIds.includes(existingMatch.id)) {
          await onUpdatePlan(plan.id, {
            disciplineIds: [...plan.disciplineIds, existingMatch.id],
          });
        }
      } else {
        await onCreateDiscipline({
          name: clean,
          color: addingDisciplineColor,
          planId: plan.id,
        });
      }
      setAddingDisciplineName('');
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao adicionar disciplina.');
    } finally {
      setDiscBusy(false);
    }
  };

  const handleAttachExistingDiscipline = async (discId: string) => {
    if (!discId || plan.disciplineIds.includes(discId)) return;
    setDiscBusy(true);
    try {
      await onUpdatePlan(plan.id, {
        disciplineIds: [...plan.disciplineIds, discId],
      });
      setAttachExistingDiscId('');
    } finally {
      setDiscBusy(false);
    }
  };

  const handleRemoveDisciplineFromPlan = async (discId: string) => {
    const nextIds = plan.disciplineIds.filter((id) => id !== discId);
    const nextTopics = (plan.topics ?? []).filter((t) => t.disciplineId !== discId);
    await onUpdatePlan(plan.id, {
      disciplineIds: nextIds,
      topics: nextTopics,
    });
  };

  const handleSaveRenameDiscipline = async (discId: string) => {
    const clean = renameDraft.trim();
    if (!clean) return;
    setDiscBusy(true);
    setDiscError(null);
    try {
      await onUpdateDiscipline(discId, { name: clean });
      setRenamingDiscId(null);
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao renomear.');
    } finally {
      setDiscBusy(false);
    }
  };

  const handleAddTopic = async (discId: string, e: React.FormEvent) => {
    e.preventDefault();
    const title = (newTopicInputs[discId] ?? '').trim();
    if (!title) return;
    const nowIso = new Date().toISOString();
    const discTopics = topicsByDiscipline.get(discId) ?? [];
    const newTopic: StudyTopic = {
      id: makeTopicId(),
      disciplineId: discId,
      title,
      order: discTopics.length,
      color: 'sky',
      icon: 'book',
      method: 'Leitura + Resumo',
      targetMinutes: 60,
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await updatePlanTopics([...(plan.topics ?? []), newTopic]);
    setNewTopicInputs((prev) => ({ ...prev, [discId]: '' }));
  };

  const handleUpdateTopic = async (topicId: string, patch: Partial<StudyTopic>) => {
    const nowIso = new Date().toISOString();
    const next = (plan.topics ?? []).map((t) =>
      t.id === topicId ? { ...t, ...patch, updatedAt: nowIso } : t
    );
    await updatePlanTopics(next);
    if (patch.completed === true) {
      onCelebrate?.();
    }
  };

  const handleDeleteTopic = async (topicId: string) => {
    const next = (plan.topics ?? []).filter((t) => t.id !== topicId);
    await updatePlanTopics(next);
  };

  const handleReorderTopicsInDiscipline = async (
    discId: string,
    orderedIds: string[]
  ) => {
    const otherTopics = (plan.topics ?? []).filter((t) => t.disciplineId !== discId);
    const discMap = new Map(
      (plan.topics ?? [])
        .filter((t) => t.disciplineId === discId)
        .map((t) => [t.id, t])
    );
    const reordered = orderedIds
      .map((id, idx) => {
        const item = discMap.get(id);
        return item ? { ...item, order: idx } : null;
      })
      .filter((t): t is StudyTopic => Boolean(t));
    await updatePlanTopics([...otherTopics, ...reordered]);
  };

  const handleMoveTopicStep = async (discId: string, topicId: string, delta: -1 | 1) => {
    const list = topicsByDiscipline.get(discId) ?? [];
    const idx = list.findIndex((t) => t.id === topicId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
    const copy = list.map((t) => t.id);
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    await handleReorderTopicsInDiscipline(discId, copy);
  };

  const handleDropTopic = async (targetDiscId: string, targetTopicId: string) => {
    if (!dragState || dragState.disciplineId !== targetDiscId) {
      setDragState(null);
      return;
    }
    if (dragState.topicId === targetTopicId) {
      setDragState(null);
      return;
    }
    const list = topicsByDiscipline.get(targetDiscId) ?? [];
    const ids = list.map((t) => t.id);
    const fromIdx = ids.indexOf(dragState.topicId);
    const toIdx = ids.indexOf(targetTopicId);
    if (fromIdx < 0 || toIdx < 0) {
      setDragState(null);
      return;
    }
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    setDragState(null);
    await handleReorderTopicsInDiscipline(targetDiscId, ids);
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho do Workspace do Plano */}
      <section className="rounded-xl border border-[#262934] bg-[#16181f] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToOverview}
              className="px-2.5 py-1.5 rounded-lg border border-[#2a2e3a] bg-[#1b1e27] hover:bg-[#232733] text-xs text-[#aeb5c4] hover:text-[#edf0f5] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ArrowLeft size={13} />
              <span>Planos</span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: planColorMeta.hex }}
              />
              {allPlans.length > 1 ? (
                <select
                  value={plan.id}
                  onChange={(e) => onSelectPlan(e.target.value)}
                  aria-label="Selecionar plano"
                  className="bg-transparent text-sm sm:text-base font-medium text-[#edf0f5] focus:outline-none cursor-pointer pr-1"
                >
                  {allPlans.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#16181f] text-[#edf0f5]">
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <h2 className="text-sm sm:text-base font-medium text-[#edf0f5] truncate">
                  {plan.name}
                </h2>
              )}
            </div>

            {plan.goalLabel && (
              <span className="text-xs text-[#8a93a3] truncate">· {plan.goalLabel}</span>
            )}
          </div>

          {/* Segmented control: Modo Visualização vs Edição/Organização */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg bg-[#101217] border border-[#282b36] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('view');
                  setEditingTopicId(null);
                  setIconPickerTopicId(null);
                }}
                className={`px-3 py-1.5 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  workspaceMode === 'view'
                    ? 'bg-[#252a37] text-[#edf0f5] font-medium'
                    : 'text-[#8991a0] hover:text-[#dce1ec]'
                }`}
              >
                <Eye size={13} />
                <span>Visualização</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode('edit')}
                className={`px-3 py-1.5 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  workspaceMode === 'edit'
                    ? 'bg-[#264673] text-white font-medium'
                    : 'text-[#8991a0] hover:text-[#dce1ec]'
                }`}
              >
                <SlidersHorizontal size={13} />
                <span>Organizar & Editar</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onEditPlanModal(plan)}
              title="Configurações e meta do plano"
              className="p-2 rounded-lg border border-[#282b36] bg-[#111319] hover:bg-[#1e222c] text-[#9aa3b2] hover:text-[#edf0f5] transition-colors"
            >
              <Settings2 size={14} />
            </button>
          </div>
        </div>

        {/* Barra de Progresso Geral + Meta Semanal */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 pt-2 border-t border-[#222530] items-center">
          <div className="md:col-span-7 space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-[#aeb6c5]">
                Progresso Geral · {planSummary.completedTopicsCount}/{planSummary.topicsCount}{' '}
                tópicos concluídos
              </span>
              <span className="text-[#edf0f5] font-medium">{planSummary.progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#222631] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${planSummary.progressPct}%`,
                  backgroundColor: planColorMeta.hex,
                }}
              />
            </div>
          </div>

          <div className="md:col-span-5 flex flex-wrap items-center justify-between md:justify-end gap-x-4 gap-y-1 text-xs text-[#8d96a6] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Clock size={12} className="text-[#78a6e8]" />
              <span>{formatDurationSeconds(planSummary.totalSeconds)} dedicados</span>
            </span>
            <span>
              Semana: {Math.round((planSummary.weeklySeconds / 3600) * 10) / 10}h/
              {Math.round(planSummary.weeklyGoalMinutes / 60)}h ({planSummary.weeklyPct}%)
            </span>
            {plan.deadline && (
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} className="text-[#c8aa7a]" />
                {formatDateBrShort(plan.deadline)}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Barra de controles das disciplinas */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#8d95a5]">
          <span>{planDisciplines.length} disciplinas no plano</span>
          {planDisciplines.length > 0 && (
            <>
              <span>·</span>
              <button
                type="button"
                onClick={() => void handleExpandCollapseAll(false)}
                className="hover:text-[#edf0f5] transition-colors"
              >
                Expandir todas
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => void handleExpandCollapseAll(true)}
                className="hover:text-[#edf0f5] transition-colors"
              >
                Recolher todas
              </button>
            </>
          )}
        </div>

        {workspaceMode === 'edit' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#858d9e]">Numeração padrão:</span>
            <select
              value={plan.numberingStyle ?? 'decimal'}
              onChange={(e) =>
                void onUpdatePlan(plan.id, {
                  numberingStyle: e.target.value as TopicNumberingStyle,
                })
              }
              className="rounded-lg bg-[#16181f] border border-[#2b2f3b] px-2.5 py-1 text-xs text-[#e2e6ef] focus:outline-none"
            >
              {TOPIC_NUMBERING_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.sample})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Painel rápido para adicionar/vincular disciplina no plano */}
      {(workspaceMode === 'edit' || planDisciplines.length === 0) && (
        <section className="rounded-xl border border-[#272b37] bg-[#15171e] p-3.5 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
            <form
              onSubmit={handleAddDisciplineToPlan}
              className="lg:col-span-8 flex flex-wrap sm:flex-nowrap items-center gap-2"
            >
              <input
                type="text"
                value={addingDisciplineName}
                onChange={(e) => setAddingDisciplineName(e.target.value)}
                placeholder="Nova disciplina neste plano (ex: Português, Direito Constitucional)..."
                className="flex-1 min-w-[200px] rounded-lg bg-[#101217] border border-[#2a2e39] px-3 py-1.5 text-xs text-[#edf0f5] placeholder:text-[#5d6473] focus:outline-none focus:border-[#5b87c7]"
              />
              <div className="flex items-center gap-1 shrink-0">
                {DISCIPLINE_COLOR_OPTIONS.slice(0, 6).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setAddingDisciplineColor(c.id)}
                    title={c.label}
                    className={`w-4 h-4 rounded-full ${c.dotCls} ${
                      addingDisciplineColor === c.id ? 'ring-2 ring-white scale-110' : 'opacity-60'
                    }`}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={discBusy || !addingDisciplineName.trim()}
                className="px-3 py-1.5 rounded-lg bg-[#2e5a96] hover:bg-[#3769ad] disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 transition-colors whitespace-nowrap"
              >
                <Plus size={13} />
                <span>Adicionar Disciplina</span>
              </button>
            </form>

            {availableToAttach.length > 0 && (
              <div className="lg:col-span-4 flex items-center gap-2">
                <select
                  value={attachExistingDiscId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAttachExistingDiscId(val);
                    if (val) void handleAttachExistingDiscipline(val);
                  }}
                  className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#cfd5e2] focus:outline-none"
                >
                  <option value="">Ou importar disciplina já criada...</option>
                  {availableToAttach.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {discError && <p className="text-xs text-rose-300">{discError}</p>}
        </section>
      )}

      {/* Lista de Disciplinas e seus Tópicos Personalizáveis */}
      {planDisciplines.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#2c303c] bg-[#15171d] p-8 text-center text-xs text-[#8991a0]">
          Adicione a primeira disciplina acima para começar a montar a sequência de tópicos deste
          plano.
        </div>
      ) : (
        <div className="space-y-3">
          {planDisciplines.map((disc) => {
            const discSettings = plan.disciplineSettings?.[disc.id] ?? {};
            const isCollapsed = Boolean(discSettings.collapsed);
            const numberingStyle: TopicNumberingStyle =
              discSettings.numberingStyle ?? plan.numberingStyle ?? 'decimal';
            const discColorMeta = getDisciplineColorMeta(disc.color);
            const discTopics = topicsByDiscipline.get(disc.id) ?? [];
            const discProg = computeDisciplineProgress(plan, disc.id, activities);
            const isRenaming = renamingDiscId === disc.id;

            return (
              <section
                key={disc.id}
                className="rounded-xl border border-[#262a35] bg-[#16181f] overflow-hidden"
              >
                {/* Cabeçalho da Disciplina */}
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 bg-[#181b23]">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => void handleToggleCollapseDiscipline(disc.id)}
                      aria-label={isCollapsed ? 'Expandir disciplina' : 'Recolher disciplina'}
                      className="p-1 rounded-md text-[#858d9e] hover:text-[#edf0f5] hover:bg-white/[0.05] shrink-0"
                    >
                      {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                    </button>

                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: discColorMeta.hex }}
                    />

                    {isRenaming ? (
                      <div className="flex items-center gap-1.5 flex-1 max-w-sm">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveRenameDiscipline(disc.id);
                            } else if (e.key === 'Escape') {
                              setRenamingDiscId(null);
                            }
                          }}
                          autoFocus
                          className="flex-1 rounded bg-[#101217] border border-[#5b87c7] px-2 py-1 text-xs text-[#edf0f5] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveRenameDiscipline(disc.id)}
                          className="p-1 text-emerald-300 hover:text-emerald-200"
                          title="Salvar"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingDiscId(null)}
                          className="p-1 text-[#8a92a1] hover:text-[#edf0f5]"
                          title="Cancelar"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleToggleCollapseDiscipline(disc.id)}
                        className="min-w-0 text-left flex items-center gap-2.5"
                      >
                        <span className="text-[13.5px] font-medium text-[#edf0f5] truncate">
                          {disc.name}
                        </span>
                        <span className="text-[11px] text-[#838b9b] tabular-nums shrink-0">
                          {discProg.completedTopicsCount}/{discTopics.length} tópicos ·{' '}
                          {formatDurationSeconds(discProg.totalSeconds)}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Progresso da disciplina + Controles */}
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <div className="flex items-center gap-2 w-28 sm:w-36">
                      <div className="flex-1 h-1.5 rounded-full bg-[#242834] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${discProg.progressPct}%`,
                            backgroundColor: discColorMeta.hex,
                          }}
                        />
                      </div>
                      <span className="text-[11px] text-[#cfd5e2] tabular-nums w-8 text-right">
                        {discProg.progressPct}%
                      </span>
                    </div>

                    {workspaceMode === 'edit' ? (
                      <div className="flex items-center gap-1">
                        <select
                          value={numberingStyle}
                          onChange={(e) =>
                            void handleChangeDiscNumbering(
                              disc.id,
                              e.target.value as TopicNumberingStyle
                            )
                          }
                          title="Estilo de numeração"
                          className="rounded-md bg-[#111319] border border-[#2b2f3b] px-2 py-1 text-[11px] text-[#cdd3df] focus:outline-none"
                        >
                          {TOPIC_NUMBERING_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.sample}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingDiscId(disc.id);
                            setRenameDraft(disc.name);
                          }}
                          title="Renomear disciplina"
                          className="p-1.5 rounded-md text-[#8890a0] hover:text-[#edf0f5] hover:bg-white/[0.05]"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveDisciplineFromPlan(disc.id)}
                          title="Remover do plano"
                          className="p-1.5 rounded-md text-[#8890a0] hover:text-rose-300 hover:bg-rose-500/10"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onLogActivityOnTopic({
                            planId: plan.id,
                            disciplineId: disc.id,
                          })
                        }
                        className="px-2.5 py-1 rounded-md border border-[#2c313e] bg-[#1e222d] hover:bg-[#252b38] text-[11px] text-[#cfd6e3] whitespace-nowrap transition-colors"
                      >
                        + Atividade
                      </button>
                    )}
                  </div>
                </div>

                {/* Corpo da Disciplina (Tópicos) */}
                {!isCollapsed && (
                  <div className="px-4 py-3 space-y-2 border-t border-[#222530]">
                    {discTopics.length === 0 ? (
                      <p className="text-xs text-[#7b8393] py-1">
                        Nenhum tópico adicionado ainda nesta disciplina.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {discTopics.map((topic, idx) => {
                          const topicNum = formatTopicNumber(idx, numberingStyle);
                          const tColorMeta = getDisciplineColorMeta(topic.color || disc.color);
                          const TopicIcon = getTopicIconComponent(topic.icon);
                          const tProg = computeTopicProgress(topic, plan.id, activities);
                          const isExpandedNotes = Boolean(expandedNotesTopicIds[topic.id]);
                          const isEditingTopic = editingTopicId === topic.id;
                          const isTimerActiveHere =
                            activeTimer &&
                            activeTimer.disciplineId === disc.id &&
                            (activeTimer.topicId === topic.id ||
                              activeTimer.subjectTitle === topic.title);

                          return (
                            <div
                              key={topic.id}
                              draggable={workspaceMode === 'edit'}
                              onDragStart={() =>
                                setDragState({ disciplineId: disc.id, topicId: topic.id })
                              }
                              onDragOver={(e) => {
                                if (workspaceMode === 'edit') e.preventDefault();
                              }}
                              onDrop={() => void handleDropTopic(disc.id, topic.id)}
                              className={`rounded-lg border px-3 py-2 transition-colors ${
                                topic.completed
                                  ? 'bg-[#141918] border-[#25362e]'
                                  : 'bg-[#12141a] border-[#242834] hover:border-[#323747]'
                              }`}
                            >
                              {/* Linha principal do Tópico */}
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  {workspaceMode === 'edit' && (
                                    <span
                                      className="cursor-grab active:cursor-grabbing text-[#666e7e] hover:text-[#cfd5e2] shrink-0"
                                      title="Arraste para reordenar"
                                    >
                                      <GripVertical size={14} />
                                    </span>
                                  )}

                                  {/* Check de conclusão */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateTopic(topic.id, {
                                        completed: !topic.completed,
                                      })
                                    }
                                    title={
                                      topic.completed
                                        ? 'Reabrir tópico'
                                        : 'Marcar tópico como concluído'
                                    }
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                      topic.completed
                                        ? 'bg-[#388664] border-[#4ca47d] text-white'
                                        : 'border-[#3a4050] bg-[#161922] hover:border-[#6087c2]'
                                    }`}
                                  >
                                    {topic.completed && <Check size={11} />}
                                  </button>

                                  {/* Numeração configurada */}
                                  {topicNum ? (
                                    <span className="text-[11.5px] font-mono text-[#848d9e] tabular-nums shrink-0 min-w-[20px]">
                                      {topicNum}
                                    </span>
                                  ) : (
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: tColorMeta.hex }}
                                    />
                                  )}

                                  {/* Ícone personalizado */}
                                  <span
                                    className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
                                    style={{
                                      backgroundColor: `${tColorMeta.hex}20`,
                                      color: tColorMeta.hex,
                                    }}
                                  >
                                    <TopicIcon size={13} />
                                  </span>

                                  {/* Título e detalhes */}
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`text-[13px] truncate ${
                                          topic.completed
                                            ? 'text-[#9cb4a8] line-through'
                                            : 'text-[#e8ecf3]'
                                        }`}
                                      >
                                        {topic.title}
                                      </span>

                                      {topic.priorityTag && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded border text-[10px] leading-none shrink-0 ${getTopicPriorityStyle(
                                            topic.priorityTag
                                          )}`}
                                        >
                                          {topic.priorityTag}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#7f8798] mt-0.5 tabular-nums">
                                      {topic.method && <span>{topic.method}</span>}
                                      <span>
                                        · {formatDurationSeconds(tProg.totalSeconds)} /{' '}
                                        {tProg.targetMinutes}m
                                      </span>
                                      {tProg.questionsDone > 0 && (
                                        <span>· {tProg.questionsDone}q</span>
                                      )}
                                      {tProg.pagesDone > 0 && <span>· {tProg.pagesDone}p</span>}
                                    </div>
                                  </div>
                                </div>

                                {/* Barra do tópico + Ações */}
                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="hidden sm:flex items-center gap-1.5 w-20">
                                    <div className="flex-1 h-1.5 rounded-full bg-[#222631] overflow-hidden">
                                      <div
                                        className="h-full rounded-full transition-all duration-400"
                                        style={{
                                          width: `${tProg.progressPct}%`,
                                          backgroundColor: topic.completed
                                            ? '#4ca47d'
                                            : tColorMeta.hex,
                                        }}
                                      />
                                    </div>
                                    <span className="text-[10.5px] text-[#8f97a8] tabular-nums w-7 text-right">
                                      {tProg.progressPct}%
                                    </span>
                                  </div>

                                  {workspaceMode === 'view' ? (
                                    <div className="flex items-center gap-1">
                                      {topic.notes && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedNotesTopicIds((prev) => ({
                                              ...prev,
                                              [topic.id]: !prev[topic.id],
                                            }))
                                          }
                                          title="Ver anotações"
                                          className={`p-1.5 rounded-md transition-colors ${
                                            isExpandedNotes
                                              ? 'bg-[#252a36] text-[#edf0f5]'
                                              : 'text-[#848c9c] hover:text-[#edf0f5] hover:bg-white/[0.05]'
                                          }`}
                                        >
                                          <FileText size={13} />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onStartTimerOnTopic({
                                            planId: plan.id,
                                            discipline: disc,
                                            topic,
                                          })
                                        }
                                        title="Iniciar cronômetro neste tópico"
                                        className={`px-2 py-1 rounded-md border text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                          isTimerActiveHere
                                            ? 'border-[#4a7ab8] bg-[#1e324d] text-[#dbeafe]'
                                            : 'border-[#2c313f] bg-[#191c25] hover:bg-[#232836] text-[#cbd3e1]'
                                        }`}
                                      >
                                        <Play size={10} />
                                        <span>Timer</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onLogActivityOnTopic({
                                            planId: plan.id,
                                            disciplineId: disc.id,
                                            topicId: topic.id,
                                            subjectHint: topic.title,
                                          })
                                        }
                                        title="Registrar estudo manual neste tópico"
                                        className="px-2 py-1 rounded-md border border-[#2c313f] bg-[#191c25] hover:bg-[#232836] text-[11px] text-[#9ec4b0] transition-colors whitespace-nowrap"
                                      >
                                        + Log
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() =>
                                          void handleMoveTopicStep(disc.id, topic.id, -1)
                                        }
                                        title="Mover para cima"
                                        className="p-1.5 rounded text-[#858d9e] hover:text-[#edf0f5] disabled:opacity-25"
                                      >
                                        <ArrowUp size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === discTopics.length - 1}
                                        onClick={() =>
                                          void handleMoveTopicStep(disc.id, topic.id, 1)
                                        }
                                        title="Mover para baixo"
                                        className="p-1.5 rounded text-[#858d9e] hover:text-[#edf0f5] disabled:opacity-25"
                                      >
                                        <ArrowDown size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingTopicId((prev) =>
                                            prev === topic.id ? null : topic.id
                                          )
                                        }
                                        title="Personalizar tópico, método e anotações"
                                        className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 transition-colors ${
                                          isEditingTopic
                                            ? 'bg-[#2a4975] text-white'
                                            : 'text-[#aeb6c4] hover:text-white hover:bg-white/[0.06]'
                                        }`}
                                      >
                                        <Edit3 size={12} />
                                        <span>Enfeitar</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteTopic(topic.id)}
                                        title="Excluir tópico"
                                        className="p-1.5 rounded text-[#858d9e] hover:text-rose-300 hover:bg-rose-500/10"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Anotações expandidas no modo Visualização */}
                              {workspaceMode === 'view' && isExpandedNotes && topic.notes && (
                                <div className="mt-2 pt-2 border-t border-[#222530] text-xs text-[#a5adbc] whitespace-pre-wrap leading-relaxed pl-7">
                                  {topic.notes}
                                </div>
                              )}

                              {/* Painel de customização completa no modo Edição */}
                              {workspaceMode === 'edit' && isEditingTopic && (
                                <div className="mt-2.5 pt-3 border-t border-[#232733] space-y-3 pl-2 sm:pl-6">
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                    <div className="sm:col-span-6 space-y-1">
                                      <label className="block text-[10.5px] text-[#848c9c]">
                                        Nome do tópico
                                      </label>
                                      <input
                                        type="text"
                                        defaultValue={topic.title}
                                        onBlur={(e) => {
                                          const v = e.target.value.trim();
                                          if (v && v !== topic.title) {
                                            void handleUpdateTopic(topic.id, { title: v });
                                          }
                                        }}
                                        className="w-full rounded-md bg-[#161820] border border-[#2b303c] px-2.5 py-1.5 text-xs text-[#edf0f5] focus:outline-none focus:border-[#5b87c7]"
                                      />
                                    </div>

                                    <div className="sm:col-span-4 space-y-1">
                                      <label className="block text-[10.5px] text-[#848c9c]">
                                        Forma de conduzir (estratégia)
                                      </label>
                                      <select
                                        value={
                                          STUDY_STRATEGY_PRESETS.includes(topic.method || '')
                                            ? topic.method
                                            : '__custom__'
                                        }
                                        onChange={(e) => {
                                          if (e.target.value !== '__custom__') {
                                            void handleUpdateTopic(topic.id, {
                                              method: e.target.value,
                                            });
                                          }
                                        }}
                                        className="w-full rounded-md bg-[#161820] border border-[#2b303c] px-2.5 py-1.5 text-xs text-[#edf0f5] focus:outline-none"
                                      >
                                        {STUDY_STRATEGY_PRESETS.map((m) => (
                                          <option key={m} value={m}>
                                            {m}
                                          </option>
                                        ))}
                                        <option value="__custom__">Personalizado</option>
                                      </select>
                                    </div>

                                    <div className="sm:col-span-2 space-y-1">
                                      <label className="block text-[10.5px] text-[#848c9c]">
                                        Meta (min)
                                      </label>
                                      <input
                                        type="number"
                                        min={10}
                                        max={1200}
                                        defaultValue={topic.targetMinutes || 60}
                                        onBlur={(e) => {
                                          const m = Math.max(
                                            10,
                                            Math.min(1200, Number(e.target.value) || 60)
                                          );
                                          if (m !== topic.targetMinutes) {
                                            void handleUpdateTopic(topic.id, { targetMinutes: m });
                                          }
                                        }}
                                        className="w-full rounded-md bg-[#161820] border border-[#2b303c] px-2.5 py-1.5 text-xs text-[#edf0f5] tabular-nums focus:outline-none"
                                      />
                                    </div>
                                  </div>

                                  {/* Personalização visual: Cor, Prioridade, Ícone */}
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                                    <div className="sm:col-span-4 space-y-1">
                                      <label className="block text-[10.5px] text-[#848c9c]">
                                        Cor destaque
                                      </label>
                                      <div className="flex flex-wrap gap-1.5 py-1">
                                        {DISCIPLINE_COLOR_OPTIONS.map((c) => (
                                          <button
                                            key={c.id}
                                            type="button"
                                            onClick={() =>
                                              void handleUpdateTopic(topic.id, { color: c.id })
                                            }
                                            className={`w-4 h-4 rounded-full ${c.dotCls} ${
                                              (topic.color || disc.color) === c.id
                                                ? 'ring-2 ring-white scale-110'
                                                : 'opacity-55 hover:opacity-100'
                                            }`}
                                            title={c.label}
                                          />
                                        ))}
                                      </div>
                                    </div>

                                    <div className="sm:col-span-4 space-y-1">
                                      <label className="block text-[10.5px] text-[#848c9c]">
                                        Etiqueta / Prioridade
                                      </label>
                                      <select
                                        value={topic.priorityTag ?? ''}
                                        onChange={(e) =>
                                          void handleUpdateTopic(topic.id, {
                                            priorityTag: e.target.value || undefined,
                                          })
                                        }
                                        className="w-full rounded-md bg-[#161820] border border-[#2b303c] px-2.5 py-1.5 text-xs text-[#edf0f5] focus:outline-none"
                                      >
                                        <option value="">Sem etiqueta</option>
                                        {TOPIC_PRIORITY_PRESETS.map((p) => (
                                          <option key={p.id} value={p.label}>
                                            {p.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="sm:col-span-4 space-y-1">
                                      <label className="block text-[10.5px] text-[#848c9c]">
                                        Ícone personalizado
                                      </label>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setIconPickerTopicId((prev) =>
                                            prev === topic.id ? null : topic.id
                                          )
                                        }
                                        className="w-full rounded-md bg-[#161820] border border-[#2b303c] px-2.5 py-1.5 text-xs text-[#edf0f5] flex items-center justify-between"
                                      >
                                        <span className="inline-flex items-center gap-1.5">
                                          <TopicIcon size={13} style={{ color: tColorMeta.hex }} />
                                          <span>
                                            {TOPIC_ICON_OPTIONS.find((o) => o.id === topic.icon)
                                              ?.label || 'Livro'}
                                          </span>
                                        </span>
                                        <ChevronDown size={12} className="text-[#7b8393]" />
                                      </button>
                                    </div>
                                  </div>

                                  {iconPickerTopicId === topic.id && (
                                    <div className="flex flex-wrap gap-1.5 rounded-lg bg-[#161820] border border-[#2b303c] p-2">
                                      {TOPIC_ICON_OPTIONS.map((opt) => {
                                        const OptIcon = opt.Icon;
                                        const active = (topic.icon || 'book') === opt.id;
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => {
                                              void handleUpdateTopic(topic.id, { icon: opt.id });
                                              setIconPickerTopicId(null);
                                            }}
                                            title={opt.label}
                                            className={`px-2 py-1 rounded border text-[11px] inline-flex items-center gap-1 transition-colors ${
                                              active
                                                ? 'border-[#5a84c2] bg-[#1e2d45] text-white'
                                                : 'border-[#272b37] bg-[#111319] text-[#a0a8b7] hover:text-white'
                                            }`}
                                          >
                                            <OptIcon size={12} />
                                            <span>{opt.label}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}

                                  <div className="space-y-1">
                                    <label className="block text-[10.5px] text-[#848c9c]">
                                      Estratégia personalizada & Anotações
                                    </label>
                                    <input
                                      type="text"
                                      defaultValue={topic.method ?? ''}
                                      placeholder="Ex: Videoaula 2x + 20 questões comentadas..."
                                      onBlur={(e) => {
                                        const v = e.target.value.trim();
                                        if (v !== (topic.method ?? '')) {
                                          void handleUpdateTopic(topic.id, {
                                            method: v || undefined,
                                          });
                                        }
                                      }}
                                      className="w-full rounded-md bg-[#161820] border border-[#2b303c] px-2.5 py-1.5 text-xs text-[#edf0f5] placeholder:text-[#5b6270] focus:outline-none"
                                    />
                                    <textarea
                                      rows={2}
                                      defaultValue={topic.notes ?? ''}
                                      placeholder="Anotações importantes, links de referência, pontos de revisão..."
                                      onBlur={(e) => {
                                        const v = e.target.value.trim();
                                        if (v !== (topic.notes ?? '')) {
                                          void handleUpdateTopic(topic.id, {
                                            notes: v || undefined,
                                          });
                                        }
                                      }}
                                      className="w-full rounded-md bg-[#161820] border border-[#2b303c] px-2.5 py-1.5 text-xs text-[#edf0f5] placeholder:text-[#5b6270] focus:outline-none"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Input rápido para criar tópico nesta disciplina */}
                    <form
                      onSubmit={(e) => void handleAddTopic(disc.id, e)}
                      className="flex items-center gap-2 pt-1"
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
                        className="flex-1 min-w-0 rounded-lg bg-[#111319] border border-[#252834] px-3 py-1.5 text-xs text-[#e6eaf2] placeholder:text-[#5b6270] focus:outline-none focus:border-[#4c74af]"
                      />
                      <button
                        type="submit"
                        disabled={!(newTopicInputs[disc.id] ?? '').trim()}
                        className="px-3 py-1.5 rounded-lg bg-[#1f2634] hover:bg-[#283144] disabled:opacity-35 border border-[#303849] text-xs text-[#d6dce8] inline-flex items-center gap-1 shrink-0 transition-colors whitespace-nowrap"
                      >
                        <Plus size={12} />
                        <span>Tópico</span>
                      </button>
                    </form>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
