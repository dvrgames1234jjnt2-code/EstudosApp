'use client';

import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Calendar,
  CheckCircle2,
  FolderKanban,
  Layers,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  DISCIPLINE_COLOR_OPTIONS,
  formatDateBrShort,
  getDisciplineColorMeta,
  type StudyCycleRepeatMode,
  type StudyDiscipline,
  type StudyPlan,
  type StudyPlanCycleItem,
  type StudyPlanOrganizationMode,
  type StudyPlanScheduleItem,
} from '@/types/studyPlanner';

interface StudyPlansAndDisciplinesViewProps {
  disciplines: StudyDiscipline[];
  plans: StudyPlan[];
  activePlanId: string | null;
  onCreateDiscipline: (input: { name: string; color?: string; planId?: string | null }) => Promise<StudyDiscipline | void>;
  onUpdateDiscipline: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onCreatePlan: (plan: Partial<StudyPlan>) => Promise<void>;
  onUpdatePlan: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onSetActivePlan: (planId: string | null) => Promise<void>;
  onAdvancePlanCycle: (planId: string) => Promise<void>;
  onStartNextPlanRound: (planId: string) => Promise<void>;
  onStartExecutionForDiscipline: (opts: {
    planId?: string | null;
    disciplineId: string;
    subjectHint?: string;
    plannedDate?: string | null;
    cycleRound?: number | null;
  }) => void;
}

export default function StudyPlansAndDisciplinesView({
  disciplines,
  plans,
  activePlanId,
  onCreateDiscipline,
  onUpdateDiscipline,
  onDeleteDiscipline,
  onCreatePlan,
  onUpdatePlan,
  onDeletePlan,
  onSetActivePlan,
  onAdvancePlanCycle,
  onStartNextPlanRound,
  onStartExecutionForDiscipline,
}: StudyPlansAndDisciplinesViewProps) {
  // Cadastro rápido de disciplina
  const [newDiscName, setNewDiscName] = useState('');
  const [newDiscColor, setNewDiscColor] = useState('sky');
  const [discBusy, setDiscBusy] = useState(false);
  const [discError, setDiscError] = useState<string | null>(null);
  const [editingDiscId, setEditingDiscId] = useState<string | null>(null);
  const [editingDiscName, setEditingDiscName] = useState('');

  // Criação de plano de estudos
  const [showNewPlanForm, setShowNewPlanForm] = useState(false);
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanMode, setNewPlanMode] = useState<StudyPlanOrganizationMode>('cycle');
  const [newPlanRepeatMode, setNewPlanRepeatMode] = useState<StudyCycleRepeatMode>('auto_loop');
  const [newPlanDiscIds, setNewPlanDiscIds] = useState<string[]>([]);
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Adição de item ao Cronograma do plano selecionado
  const [schedDiscId, setSchedDiscId] = useState('');
  const [schedDate, setSchedDate] = useState(() => formatLocalDateKey(new Date()));
  const [schedTimeSlot, setSchedTimeSlot] = useState('');
  const [schedSubjectHint, setSchedSubjectHint] = useState('');

  // Adição de disciplina ao Ciclo do plano selecionado
  const [cycleAddDiscId, setCycleAddDiscId] = useState('');

  const [showArchivedDiscs, setShowArchivedDiscs] = useState(false);

  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const archivedDisciplines = useMemo(
    () => disciplines.filter((d) => Boolean(d.archived)),
    [disciplines]
  );

  const disciplineById = useMemo(() => {
    const map = new Map<string, StudyDiscipline>();
    for (const d of disciplines) map.set(d.id, d);
    return map;
  }, [disciplines]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  const handleCreateDiscipline = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDiscName.trim();
    if (!trimmed) {
      setDiscError('Informe o nome da disciplina.');
      return;
    }
    setDiscBusy(true);
    setDiscError(null);
    try {
      await onCreateDiscipline({ name: trimmed, color: newDiscColor });
      setNewDiscName('');
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao criar disciplina.');
    } finally {
      setDiscBusy(false);
    }
  };

  const handleSaveRenameDiscipline = async (id: string) => {
    const trimmed = editingDiscName.trim();
    if (!trimmed) {
      setDiscError('Informe um nome válido para a disciplina.');
      return;
    }
    setDiscBusy(true);
    setDiscError(null);
    try {
      await onUpdateDiscipline(id, { name: trimmed });
      setEditingDiscId(null);
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao renomear disciplina.');
    } finally {
      setDiscBusy(false);
    }
  };

  const toggleNewPlanDisc = (id: string) => {
    setNewPlanDiscIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlanName.trim();
    if (!trimmed) {
      setPlanError('Informe o nome do plano de estudos.');
      return;
    }
    setPlanBusy(true);
    setPlanError(null);
    try {
      const cycleItems: StudyPlanCycleItem[] = newPlanDiscIds.map((discId, idx) => ({
        id: `pcyc_${Date.now().toString(36)}_${idx}`,
        disciplineId: discId,
        order: idx,
      }));
      await onCreatePlan({
        name: trimmed,
        organizationMode: newPlanMode,
        disciplineIds: newPlanDiscIds,
        cycle: {
          items: cycleItems,
          currentIndex: 0,
          currentRound: 1,
          repeatMode: newPlanRepeatMode,
          isRoundCompleted: false,
        },
        schedule: [],
      });
      setNewPlanName('');
      setNewPlanDiscIds([]);
      setShowNewPlanForm(false);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Erro ao criar plano.');
    } finally {
      setPlanBusy(false);
    }
  };

  const handleMoveCycleItem = async (plan: StudyPlan, idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= plan.cycle.items.length) return;
    const nextItems = [...plan.cycle.items];
    const [moved] = nextItems.splice(idx, 1);
    nextItems.splice(target, 0, moved);
    const reordered = nextItems.map((item, i) => ({ ...item, order: i }));

    let nextIndex = plan.cycle.currentIndex;
    if (plan.cycle.currentIndex === idx) nextIndex = target;
    else if (plan.cycle.currentIndex === target) nextIndex = idx;

    await onUpdatePlan(plan.id, {
      cycle: { ...plan.cycle, items: reordered, currentIndex: nextIndex },
    });
  };

  const handleRemoveCycleItem = async (plan: StudyPlan, itemId: string) => {
    const nextItems = plan.cycle.items
      .filter((i) => i.id !== itemId)
      .map((i, idx) => ({ ...i, order: idx }));
    const nextIndex =
      nextItems.length > 0 ? Math.min(plan.cycle.currentIndex, nextItems.length - 1) : 0;
    await onUpdatePlan(plan.id, {
      cycle: { ...plan.cycle, items: nextItems, currentIndex: nextIndex },
    });
  };

  const handleAddCycleDiscipline = async (plan: StudyPlan) => {
    if (!cycleAddDiscId) return;
    setPlanError(null);
    try {
      const nextItems: StudyPlanCycleItem[] = [
        ...plan.cycle.items,
        {
          id: `pcyc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          disciplineId: cycleAddDiscId,
          order: plan.cycle.items.length,
        },
      ];
      const nextDiscIds = Array.from(new Set([...plan.disciplineIds, cycleAddDiscId]));
      await onUpdatePlan(plan.id, {
        disciplineIds: nextDiscIds,
        cycle: { ...plan.cycle, items: nextItems, isRoundCompleted: false },
      });
      setCycleAddDiscId('');
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Erro ao incluir disciplina no ciclo.');
    }
  };

  const handleAddScheduleItem = async (e: React.FormEvent, plan: StudyPlan) => {
    e.preventDefault();
    const discId = schedDiscId || activeDisciplines[0]?.id || '';
    if (!discId || !schedDate) return;
    setPlanError(null);
    try {
      const newItem: StudyPlanScheduleItem = {
        id: `psch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        disciplineId: discId,
        plannedDate: schedDate,
        timeSlot: schedTimeSlot.trim() || undefined,
        subjectHint: schedSubjectHint.trim() || undefined,
      };
      const nextDiscIds = Array.from(new Set([...plan.disciplineIds, discId]));
      await onUpdatePlan(plan.id, {
        disciplineIds: nextDiscIds,
        schedule: [...plan.schedule, newItem],
      });
      setSchedSubjectHint('');
      setSchedTimeSlot('');
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Erro ao agendar disciplina.');
    }
  };

  const handleRemoveScheduleItem = async (plan: StudyPlan, itemId: string) => {
    setPlanError(null);
    try {
      await onUpdatePlan(plan.id, {
        schedule: plan.schedule.filter((s) => s.id !== itemId),
      });
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Erro ao remover agendamento.');
    }
  };

  return (
    <div className="space-y-6">
      {/* ── PRINCÍPIO ORIENTADOR ── */}
      <div className="rounded-xl bg-[#1a1d24] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-300">
          <FolderKanban size={15} className="text-sky-400 shrink-0" />
          <span>
            <strong className="text-white">Planejamento separado da execução:</strong> cadastre suas
            disciplinas uma única vez e organize-as em planos por{' '}
            <strong className="text-sky-300">Ciclo</strong> ou{' '}
            <strong className="text-emerald-300">Cronograma</strong>.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* ── COLUNA ESQUERDA: DISCIPLINAS REUTILIZÁVEIS ── */}
        <section className="lg:col-span-4 rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <BookOpen size={15} className="text-sky-400" />
                Disciplinas Cadastradas
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Disponíveis para qualquer plano de estudos.
              </p>
            </div>
            <span className="text-xs px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300">
              {activeDisciplines.length}
            </span>
          </div>

          <form onSubmit={handleCreateDiscipline} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={newDiscName}
                onChange={(e) => setNewDiscName(e.target.value)}
                placeholder="Ex: Conhecimentos Bancários"
                className="flex-1 min-w-0 rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={discBusy}
                className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus size={14} />
                Adicionar
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 mr-1">Cor:</span>
              {DISCIPLINE_COLOR_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setNewDiscColor(c.id)}
                  title={c.label}
                  className={`w-4 h-4 rounded-full ${c.dotCls} transition-transform ${
                    newDiscColor === c.id ? 'ring-2 ring-white scale-110' : 'opacity-60 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
            {discError && <p className="text-xs text-rose-400">{discError}</p>}
          </form>

          {activeDisciplines.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.1] p-4 text-center text-xs text-slate-400">
              Nenhuma disciplina ativa cadastrada. Crie Português, Matemática, Informática, etc.
            </div>
          ) : (
            <ul className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {activeDisciplines.map((disc) => {
                const colorMeta = getDisciplineColorMeta(disc.color);
                const isEditing = editingDiscId === disc.id;
                return (
                  <li
                    key={disc.id}
                    className="rounded-lg bg-[#16181d] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2"
                  >
                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingDiscName}
                          onChange={(e) => setEditingDiscName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveRenameDiscipline(disc.id);
                            }
                          }}
                          className="flex-1 min-w-0 rounded bg-[#202020] border border-blue-500/60 px-2 py-1 text-xs text-white focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={discBusy}
                          onClick={() => handleSaveRenameDiscipline(disc.id)}
                          className="p-1 text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                          title="Salvar"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDiscId(null)}
                          className="p-1 text-slate-400 hover:text-white"
                          title="Cancelar"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {disc.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onStartExecutionForDiscipline({
                                planId: activePlan?.id ?? null,
                                disciplineId: disc.id,
                              })
                            }
                            className="p-1.5 rounded text-sky-400 hover:bg-sky-500/10"
                            title="Estudar esta disciplina agora"
                          >
                            <Play size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDiscId(disc.id);
                              setEditingDiscName(disc.name);
                              setDiscError(null);
                            }}
                            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/[0.06]"
                            title="Renomear"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setDiscError(null);
                              try {
                                await onUpdateDiscipline(disc.id, { archived: true });
                              } catch (err) {
                                setDiscError(err instanceof Error ? err.message : 'Erro ao arquivar.');
                              }
                            }}
                            className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-amber-500/10"
                            title="Arquivar disciplina"
                          >
                            <Archive size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setDiscError(null);
                              try {
                                await onDeleteDiscipline(disc.id);
                              } catch (err) {
                                setDiscError(err instanceof Error ? err.message : 'Erro ao excluir.');
                              }
                            }}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                            title="Excluir disciplina"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {archivedDisciplines.length > 0 && (
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <button
                type="button"
                onClick={() => setShowArchivedDiscs((v) => !v)}
                className="text-[11px] text-amber-300/90 hover:text-amber-200 inline-flex items-center gap-1.5"
              >
                <Archive size={12} />
                {showArchivedDiscs ? 'Ocultar arquivadas' : 'Ver arquivadas'} ({archivedDisciplines.length})
              </button>
              {showArchivedDiscs && (
                <ul className="space-y-1.5">
                  {archivedDisciplines.map((d) => (
                    <li
                      key={d.id}
                      className="rounded-lg bg-[#12151b] border border-amber-500/20 px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-300 truncate">{d.name}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          setDiscError(null);
                          try {
                            await onUpdateDiscipline(d.id, { archived: false });
                          } catch (err) {
                            setDiscError(err instanceof Error ? err.message : 'Erro ao desarquivar.');
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-[11px] text-emerald-200 inline-flex items-center gap-1 shrink-0"
                      >
                        <RotateCcw size={10} />
                        Desarquivar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* ── COLUNA DIREITA: PLANOS DE ESTUDOS (CICLO OU CRONOGRAMA) ── */}
        <section className="lg:col-span-8 rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Layers size={15} className="text-emerald-400" />
                Planos de Estudos
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Organize suas disciplinas por Ciclo de Estudos ou Cronograma por datas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewPlanForm((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              Novo Plano
            </button>
          </div>

          {showNewPlanForm && (
            <form
              onSubmit={handleCreatePlan}
              className="rounded-xl bg-[#16181d] border border-emerald-500/30 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Nome do Plano</label>
                  <input
                    type="text"
                    value={newPlanName}
                    onChange={(e) => setNewPlanName(e.target.value)}
                    placeholder="Ex: Ciclo de estudos 01 — Banco do Brasil"
                    className="w-full rounded-lg bg-[#202020] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Modalidade de Organização
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewPlanMode('cycle')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border inline-flex items-center justify-center gap-1.5 ${
                        newPlanMode === 'cycle'
                          ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                          : 'border-white/[0.08] bg-[#202020] text-slate-400'
                      }`}
                    >
                      <Repeat size={13} />
                      Ciclo de Estudos
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewPlanMode('schedule')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border inline-flex items-center justify-center gap-1.5 ${
                        newPlanMode === 'schedule'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                          : 'border-white/[0.08] bg-[#202020] text-slate-400'
                      }`}
                    >
                      <Calendar size={13} />
                      Cronograma
                    </button>
                  </div>
                </div>
              </div>

              {newPlanMode === 'cycle' && (
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Ao concluir a última disciplina do ciclo:
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setNewPlanRepeatMode('auto_loop')}
                      className={`px-3 py-1.5 rounded-lg text-xs border ${
                        newPlanRepeatMode === 'auto_loop'
                          ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                          : 'border-white/[0.08] text-slate-400'
                      }`}
                    >
                      Voltar automaticamente para a 1ª (contínuo)
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewPlanRepeatMode('stop_at_end')}
                      className={`px-3 py-1.5 rounded-lg text-xs border ${
                        newPlanRepeatMode === 'stop_at_end'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                          : 'border-white/[0.08] text-slate-400'
                      }`}
                    >
                      Parar ao concluir a volta
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] text-slate-400 mb-1.5">
                  Selecionar Disciplinas para este plano ({newPlanDiscIds.length} selecionadas)
                </label>
                {disciplines.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Cadastre disciplinas na coluna ao lado primeiro.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {disciplines.map((d) => {
                      const selected = newPlanDiscIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleNewPlanDisc(d.id)}
                          className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                            selected
                              ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                              : 'border-white/[0.08] bg-[#202020] text-slate-400 hover:text-white'
                          }`}
                        >
                          {selected ? '✓ ' : '+ '}
                          {d.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {planError && <p className="text-xs text-rose-400">{planError}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowNewPlanForm(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={planBusy}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white"
                >
                  Criar Plano
                </button>
              </div>
            </form>
          )}

          {/* Seletor de Planos existentes */}
          {plans.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] pb-3">
              {plans.map((p) => {
                const isSelected = activePlan?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSetActivePlan(p.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-2 transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-600/20 text-white'
                        : 'border-white/[0.08] bg-[#16181d] text-slate-400 hover:text-white'
                    }`}
                  >
                    {p.organizationMode === 'cycle' ? (
                      <Repeat size={12} className="text-sky-400" />
                    ) : (
                      <Calendar size={12} className="text-emerald-400" />
                    )}
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!activePlan ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">
                Nenhum plano de estudos criado ainda
              </p>
              <p className="text-xs text-slate-500">
                Clique em <strong>Novo Plano</strong> acima para organizar suas disciplinas em um
                Ciclo de Estudos ou Cronograma.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cabeçalho do Plano Ativo */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#16181d] border border-white/[0.06] p-3.5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-white">{activePlan.name}</h4>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full border ${
                        activePlan.organizationMode === 'cycle'
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      }`}
                    >
                      {activePlan.organizationMode === 'cycle' ? 'Ciclo de Estudos' : 'Cronograma'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlan(activePlan.id, {
                        organizationMode:
                          activePlan.organizationMode === 'cycle' ? 'schedule' : 'cycle',
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-[#202020] hover:bg-white/[0.06] text-xs text-slate-300"
                  >
                    Alternar para{' '}
                    {activePlan.organizationMode === 'cycle' ? 'Cronograma' : 'Ciclo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePlan(activePlan.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Excluir plano"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* MODO A: CICLO DE ESTUDOS */}
              {activePlan.organizationMode === 'cycle' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-200 font-medium">
                        Volta {activePlan.cycle.currentRound}
                      </span>
                      <select
                        value={activePlan.cycle.repeatMode}
                        onChange={(e) =>
                          onUpdatePlan(activePlan.id, {
                            cycle: {
                              ...activePlan.cycle,
                              repeatMode: e.target.value as StudyCycleRepeatMode,
                              isRoundCompleted: false,
                            },
                          })
                        }
                        className="rounded-md bg-[#16181d] border border-white/[0.09] px-2.5 py-1 text-xs text-slate-300 focus:outline-none"
                      >
                        <option value="auto_loop">Repetir automaticamente ao fim</option>
                        <option value="stop_at_end">Parar ao concluir a volta</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={cycleAddDiscId}
                        onChange={(e) => setCycleAddDiscId(e.target.value)}
                        className="rounded-lg bg-[#16181d] border border-white/[0.09] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                      >
                        <option value="">+ Adicionar disciplina ao ciclo...</option>
                        {activeDisciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!cycleAddDiscId}
                        onClick={() => handleAddCycleDiscipline(activePlan)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white"
                      >
                        Incluir
                      </button>
                    </div>
                  </div>

                  {activePlan.cycle.items.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/[0.1] p-6 text-center text-xs text-slate-400">
                      Adicione disciplinas acima para montar a sequência do seu ciclo.
                    </div>
                  ) : (
                    <>
                      {activePlan.cycle.isRoundCompleted ? (
                        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-sm font-semibold text-emerald-200">
                              Volta {activePlan.cycle.currentRound} concluída!
                            </p>
                            <p className="text-xs text-emerald-300/80">
                              Todas as disciplinas desta volta foram finalizadas.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onStartNextPlanRound(activePlan.id)}
                            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white inline-flex items-center gap-1.5"
                          >
                            <RotateCcw size={14} />
                            Iniciar Volta {activePlan.cycle.currentRound + 1}
                          </button>
                        </div>
                      ) : null}

                      <div className="space-y-2">
                        {activePlan.cycle.items.map((item, idx) => {
                          const disc = disciplineById.get(item.disciplineId);
                          const discName = disc?.name ?? 'Disciplina removida';
                          const colorMeta = getDisciplineColorMeta(disc?.color);
                          const isCurrent =
                            !activePlan.cycle.isRoundCompleted &&
                            idx === activePlan.cycle.currentIndex;
                          const isNext =
                            !activePlan.cycle.isRoundCompleted &&
                            activePlan.cycle.items.length > 1 &&
                            idx ===
                              (activePlan.cycle.currentIndex + 1) % activePlan.cycle.items.length;

                          return (
                            <div
                              key={item.id}
                              className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                                isCurrent
                                  ? 'bg-sky-500/10 border-sky-500/50'
                                  : 'bg-[#16181d] border-white/[0.06]'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                                    isCurrent
                                      ? 'bg-sky-500 text-white'
                                      : 'bg-white/[0.06] text-slate-400'
                                  }`}
                                >
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-medium text-white truncate">
                                      {discName}
                                    </span>
                                    {isCurrent && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 font-semibold">
                                        Ativo
                                      </span>
                                    )}
                                    {isNext && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300">
                                        Próxima
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {isCurrent && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onStartExecutionForDiscipline({
                                          planId: activePlan.id,
                                          disciplineId: item.disciplineId,
                                          cycleRound: activePlan.cycle.currentRound,
                                        })
                                      }
                                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white inline-flex items-center gap-1.5"
                                    >
                                      <Play size={12} />
                                      Executar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onAdvancePlanCycle(activePlan.id)}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-medium text-emerald-200 inline-flex items-center gap-1.5"
                                      title="Só avance quando concluir esta disciplina (sem obrigação de terminar hoje)"
                                    >
                                      <CheckCircle2 size={13} />
                                      Concluir & Avançar
                                      <ArrowRight size={12} />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveCycleItem(activePlan, idx, -1)}
                                  className="p-1.5 rounded text-slate-400 hover:text-white disabled:opacity-30"
                                  title="Subir na ordem"
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === activePlan.cycle.items.length - 1}
                                  onClick={() => handleMoveCycleItem(activePlan, idx, 1)}
                                  className="p-1.5 rounded text-slate-400 hover:text-white disabled:opacity-30"
                                  title="Descer na ordem"
                                >
                                  <ArrowDown size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCycleItem(activePlan, item.id)}
                                  className="p-1.5 rounded text-slate-400 hover:text-rose-400"
                                  title="Remover do ciclo"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        O ciclo só avança quando você concluir a disciplina atual. Se não estudar em
                        algum dia, ele permanece exatamente na mesma posição.
                      </p>
                    </>
                  )}
                </div>
              )}

              {/* MODO B: CRONOGRAMA POR DATAS */}
              {activePlan.organizationMode === 'schedule' && (
                <div className="space-y-4">
                  <form
                    onSubmit={(e) => handleAddScheduleItem(e, activePlan)}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 rounded-lg bg-[#16181d] border border-white/[0.06] p-3"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-slate-400 mb-1">Disciplina</label>
                      <select
                        value={schedDiscId || activeDisciplines[0]?.id || ''}
                        onChange={(e) => setSchedDiscId(e.target.value)}
                        className="w-full rounded-md bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                      >
                        {activeDisciplines.length === 0 ? (
                          <option value="">Cadastre uma disciplina</option>
                        ) : (
                          activeDisciplines.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] text-slate-400 mb-1">Data planejada</label>
                      <input
                        type="date"
                        value={schedDate}
                        onChange={(e) => setSchedDate(e.target.value)}
                        className="w-full rounded-md bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        Assunto (opcional)
                      </label>
                      <input
                        type="text"
                        value={schedSubjectHint}
                        onChange={(e) => setSchedSubjectHint(e.target.value)}
                        placeholder="Ex: Juros Compostos"
                        className="w-full rounded-md bg-[#202020] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-end">
                      <button
                        type="submit"
                        disabled={activeDisciplines.length === 0}
                        className="w-full px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium text-white"
                      >
                        Agendar
                      </button>
                    </div>
                  </form>

                  {activePlan.schedule.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/[0.1] p-6 text-center text-xs text-slate-400">
                      Nenhuma data agendada neste cronograma ainda.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activePlan.schedule.map((slot) => {
                        const disc = disciplineById.get(slot.disciplineId);
                        const colorMeta = getDisciplineColorMeta(disc?.color);
                        return (
                          <div
                            key={slot.id}
                            className="rounded-lg bg-[#16181d] border border-white/[0.06] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/[0.06] text-emerald-300">
                                {formatDateBrShort(slot.plannedDate)}
                              </span>
                              <span className={`w-2 h-2 rounded-full ${colorMeta.dotCls}`} />
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-white truncate">
                                  {disc?.name ?? 'Disciplina removida'}
                                </p>
                                {slot.subjectHint && (
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {slot.subjectHint}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onStartExecutionForDiscipline({
                                    planId: activePlan.id,
                                    disciplineId: slot.disciplineId,
                                    subjectHint: slot.subjectHint,
                                    plannedDate: slot.plannedDate,
                                  })
                                }
                                className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white inline-flex items-center gap-1"
                              >
                                <Play size={11} />
                                Executar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveScheduleItem(activePlan, slot.id)}
                                className="p-1.5 rounded text-slate-400 hover:text-rose-400"
                                title="Remover do cronograma"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
