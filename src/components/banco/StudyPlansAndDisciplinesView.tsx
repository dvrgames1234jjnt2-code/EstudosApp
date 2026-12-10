'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  Clock,
  Edit3,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DISCIPLINE_COLOR_OPTIONS,
  findDisciplineUsingColor,
  formatDurationSeconds,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  getNextAvailableDisciplineColor,
  normalizeTopicNames,
  type StudyActivityRecord,
  type StudyDiscipline,
  type StudyPlan,
} from '@/types/studyPlanner';

interface StudyPlansAndDisciplinesViewProps {
  disciplines: StudyDiscipline[];
  plans?: StudyPlan[];
  activePlanId?: string | null;
  activities?: StudyActivityRecord[];
  onCreateDiscipline: (input: {
    name: string;
    color?: string;
    planId?: string | null;
  }) => Promise<StudyDiscipline | void>;
  onUpdateDiscipline: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onCreatePlan?: (plan: Partial<StudyPlan>) => Promise<void>;
  onUpdatePlan?: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onDeletePlan?: (planId: string) => Promise<void>;
  onSetActivePlan?: (planId: string | null) => Promise<void>;
  onAdvancePlanCycle?: (planId: string) => Promise<void>;
  onStartNextPlanRound?: (planId: string) => Promise<void>;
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
  activities = [],
  onCreateDiscipline,
  onUpdateDiscipline,
  onDeleteDiscipline,
  onStartExecutionForDiscipline,
}: StudyPlansAndDisciplinesViewProps) {
  const [newDiscName, setNewDiscName] = useState('');
  const [newDiscColor, setNewDiscColor] = useState('sky');
  const [discBusy, setDiscBusy] = useState(false);
  const [discError, setDiscError] = useState<string | null>(null);
  const [editingDiscId, setEditingDiscId] = useState<string | null>(null);
  const [editingDiscName, setEditingDiscName] = useState('');
  const [selectedDiscId, setSelectedDiscId] = useState<string | null>(null);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [newWeakPointInput, setNewWeakPointInput] = useState('');
  const [weakPointBusy, setWeakPointBusy] = useState(false);
  const [showArchivedDiscs, setShowArchivedDiscs] = useState(false);

  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const archivedDisciplines = useMemo(
    () => disciplines.filter((d) => Boolean(d.archived)),
    [disciplines]
  );

  const selectedDiscipline = useMemo(
    () =>
      activeDisciplines.find((d) => d.id === selectedDiscId) ??
      activeDisciplines[0] ??
      null,
    [activeDisciplines, selectedDiscId]
  );

  const statsByDiscipline = useMemo(() => {
    const map = new Map<
      string,
      { totalSeconds: number; completedCount: number; plannedCount: number }
    >();
    for (const act of activities) {
      const prev = map.get(act.disciplineId) ?? {
        totalSeconds: 0,
        completedCount: 0,
        plannedCount: 0,
      };
      if (act.actualDate) {
        prev.completedCount += 1;
        prev.totalSeconds += act.durationSeconds || 0;
      } else {
        prev.plannedCount += 1;
      }
      map.set(act.disciplineId, prev);
    }
    return map;
  }, [activities]);

  const weakPointCountsByDiscipline = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const act of activities) {
      const wps = getActivityWeakPoints(act);
      if (wps.length === 0) continue;
      let inner = map.get(act.disciplineId);
      if (!inner) {
        inner = new Map<string, number>();
        map.set(act.disciplineId, inner);
      }
      for (const wp of wps) {
        const key = wp.toLowerCase();
        inner.set(key, (inner.get(key) ?? 0) + 1);
      }
    }
    return map;
  }, [activities]);

  const resolvedNewDiscColor = useMemo(() => {
    if (!findDisciplineUsingColor(newDiscColor, activeDisciplines)) {
      return newDiscColor;
    }
    return getNextAvailableDisciplineColor(activeDisciplines);
  }, [newDiscColor, activeDisciplines]);

  const handleCreateDiscipline = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDiscName.trim();
    if (!trimmed) {
      setDiscError('Informe o nome da disciplina.');
      return;
    }
    const colorConflict = findDisciplineUsingColor(resolvedNewDiscColor, activeDisciplines);
    if (colorConflict) {
      const colorLabel = getDisciplineColorMeta(resolvedNewDiscColor).label;
      setDiscError(`A cor "${colorLabel}" já está em uso por "${colorConflict.name}". Escolha outra cor.`);
      return;
    }
    setDiscBusy(true);
    setDiscError(null);
    try {
      const created = await onCreateDiscipline({ name: trimmed, color: resolvedNewDiscColor });
      setNewDiscName('');
      if (created?.id) setSelectedDiscId(created.id);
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

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscipline) return;
    const trimmed = newSubjectInput.trim();
    if (!trimmed) return;
    setSubjectBusy(true);
    setDiscError(null);
    try {
      const next = Array.from(new Set([...(selectedDiscipline.subjects ?? []), trimmed]));
      await onUpdateDiscipline(selectedDiscipline.id, { subjects: next });
      setNewSubjectInput('');
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao adicionar assunto.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleRemoveSubject = async (subjectToRemove: string) => {
    if (!selectedDiscipline) return;
    setSubjectBusy(true);
    try {
      const next = (selectedDiscipline.subjects ?? []).filter(
        (s) => s !== subjectToRemove
      );
      await onUpdateDiscipline(selectedDiscipline.id, { subjects: next });
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleAddWeakPoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscipline) return;
    const trimmed = newWeakPointInput.trim();
    if (!trimmed) return;
    setWeakPointBusy(true);
    setDiscError(null);
    try {
      const next = normalizeTopicNames([...(selectedDiscipline.weakPoints ?? []), trimmed]);
      await onUpdateDiscipline(selectedDiscipline.id, { weakPoints: next });
      setNewWeakPointInput('');
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao adicionar ponto fraco.');
    } finally {
      setWeakPointBusy(false);
    }
  };

  const handleRemoveWeakPoint = async (wpToRemove: string) => {
    if (!selectedDiscipline) return;
    setWeakPointBusy(true);
    try {
      const targetLower = wpToRemove.trim().toLowerCase();
      const next = (selectedDiscipline.weakPoints ?? []).filter(
        (w) => w.trim().toLowerCase() !== targetLower
      );
      await onUpdateDiscipline(selectedDiscipline.id, { weakPoints: next });
    } finally {
      setWeakPointBusy(false);
    }
  };

  const selectedStats = selectedDiscipline
    ? statsByDiscipline.get(selectedDiscipline.id) ?? {
        totalSeconds: 0,
        completedCount: 0,
        plannedCount: 0,
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-[#1a1d24] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-300">
          <BookOpen size={15} className="text-sky-400 shrink-0" />
          <span>
            <strong className="text-white">Disciplinas e Assuntos:</strong> cadastre suas matérias
            e organize os tópicos de cada uma para preencher atividades e iniciar o cronômetro em
            segundos.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* ── COLUNA ESQUERDA: DISCIPLINAS CADASTRADAS ── */}
        <section className="lg:col-span-5 rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <BookOpen size={15} className="text-sky-400" />
                Disciplinas Cadastradas
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Clique em uma disciplina para gerenciar assuntos.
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
              <span className="text-[11px] text-slate-500 mr-1">Cor única:</span>
              {DISCIPLINE_COLOR_OPTIONS.map((c) => {
                const usedBy = findDisciplineUsingColor(c.id, activeDisciplines);
                const selected = resolvedNewDiscColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={Boolean(usedBy)}
                    onClick={() => {
                      setDiscError(null);
                      setNewDiscColor(c.id);
                    }}
                    title={usedBy ? `${c.label} (em uso por ${usedBy.name})` : c.label}
                    className={`w-4 h-4 rounded-full ${c.dotCls} transition-transform ${
                      usedBy
                        ? 'opacity-20 cursor-not-allowed ring-1 ring-white/20'
                        : selected
                        ? 'ring-2 ring-white scale-110'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
            {discError && <p className="text-xs text-rose-400">{discError}</p>}
          </form>

          {activeDisciplines.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.1] p-4 text-center text-xs text-slate-400">
              Nenhuma disciplina ativa cadastrada. Crie Português, Matemática, Informática, etc.
            </div>
          ) : (
            <ul className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {activeDisciplines.map((disc) => {
                const colorMeta = getDisciplineColorMeta(disc.color);
                const isEditing = editingDiscId === disc.id;
                const isSelected = selectedDiscipline?.id === disc.id;
                const st = statsByDiscipline.get(disc.id);

                return (
                  <li
                    key={disc.id}
                    onClick={() => !isEditing && setSelectedDiscId(disc.id)}
                    className={`rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-sky-500/10 border-sky-500/45'
                        : 'bg-[#16181d] border-white/[0.06] hover:border-white/[0.16]'
                    }`}
                  >
                    {isEditing ? (
                      <div
                        className="flex-1 flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={editingDiscName}
                          onChange={(e) => setEditingDiscName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveRenameDiscipline(disc.id);
                            }
                          }}
                          className="flex-1 min-w-0 rounded bg-[#202020] border border-blue-500/60 px-2 py-1 text-xs text-white focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={discBusy}
                          onClick={() => void handleSaveRenameDiscipline(disc.id)}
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
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotCls}`}
                            />
                            <span className="text-xs font-medium text-slate-100 truncate">
                              {disc.name}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-slate-500 pl-4 mt-0.5">
                            {(disc.subjects ?? []).length} assuntos ·{' '}
                            {st ? `${st.completedCount} feitas` : '0 feitas'}
                          </div>
                        </div>
                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onStartExecutionForDiscipline({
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
                                setDiscError(
                                  err instanceof Error ? err.message : 'Erro ao arquivar.'
                                );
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
                                setDiscError(
                                  err instanceof Error ? err.message : 'Erro ao excluir.'
                                );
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
                {showArchivedDiscs ? 'Ocultar arquivadas' : 'Ver arquivadas'} (
                {archivedDisciplines.length})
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
                            setDiscError(
                              err instanceof Error ? err.message : 'Erro ao desarquivar.'
                            );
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

        {/* ── COLUNA DIREITA: ASSUNTOS E RESUMO DA DISCIPLINA ── */}
        <section className="lg:col-span-7 rounded-xl bg-[#202020] border border-white/[0.07] p-5 space-y-5">
          {!selectedDiscipline ? (
            <div className="rounded-xl border border-dashed border-white/[0.1] p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">
                Selecione ou cadastre uma disciplina
              </p>
              <p className="text-xs text-slate-500">
                Os assuntos salvos em cada disciplina aparecem como atalhos ao registrar atividades
                e iniciar o cronômetro.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-3 border-b border-white/[0.06] pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-3 h-3 rounded-full shrink-0 ${
                        getDisciplineColorMeta(selectedDiscipline.color).dotCls
                      }`}
                    />
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-white truncate">
                        {selectedDiscipline.name}
                      </h3>
                      <p className="text-xs text-slate-400">
                        Gerencie assuntos favoritos e acompanhe as atividades desta disciplina.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onStartExecutionForDiscipline({
                        disciplineId: selectedDiscipline.id,
                      })
                    }
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white inline-flex items-center gap-1.5"
                  >
                    <Play size={13} />
                    Estudar esta disciplina
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-400 mr-1">Cor exclusiva:</span>
                  {DISCIPLINE_COLOR_OPTIONS.map((c) => {
                    const usedBy = findDisciplineUsingColor(
                      c.id,
                      activeDisciplines,
                      selectedDiscipline.id
                    );
                    const isCurrent = selectedDiscipline.color === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={Boolean(usedBy) || isCurrent}
                        onClick={async () => {
                          setDiscError(null);
                          try {
                            await onUpdateDiscipline(selectedDiscipline.id, { color: c.id });
                          } catch (err) {
                            setDiscError(
                              err instanceof Error ? err.message : 'Erro ao alterar cor.'
                            );
                          }
                        }}
                        title={
                          isCurrent
                            ? `${c.label} (atual)`
                            : usedBy
                            ? `${c.label} (em uso por ${usedBy.name})`
                            : `Mudar para ${c.label}`
                        }
                        className={`w-4 h-4 rounded-full ${c.dotCls} transition-transform ${
                          isCurrent
                            ? 'ring-2 ring-white scale-110'
                            : usedBy
                            ? 'opacity-20 cursor-not-allowed ring-1 ring-white/20'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {selectedStats && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg bg-[#16181d] border border-white/[0.06] p-3">
                    <span className="text-[10.5px] text-slate-400 flex items-center gap-1">
                      <Clock size={11} className="text-sky-400" />
                      Tempo Estudado
                    </span>
                    <div className="text-base font-semibold text-white font-mono mt-0.5">
                      {formatDurationSeconds(selectedStats.totalSeconds)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#16181d] border border-white/[0.06] p-3">
                    <span className="text-[10.5px] text-slate-400 flex items-center gap-1">
                      <Layers size={11} className="text-emerald-400" />
                      Realizadas
                    </span>
                    <div className="text-base font-semibold text-emerald-300 font-mono mt-0.5">
                      {selectedStats.completedCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#16181d] border border-white/[0.06] p-3">
                    <span className="text-[10.5px] text-slate-400 flex items-center gap-1">
                      <Tag size={11} className="text-amber-400" />
                      Programadas
                    </span>
                    <div className="text-base font-semibold text-amber-300 font-mono mt-0.5">
                      {selectedStats.plannedCount}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Tag size={13} className="text-sky-400" />
                    Assuntos / Tópicos ({(selectedDiscipline.subjects ?? []).length})
                  </h4>
                </div>

                <form onSubmit={handleAddSubject} className="flex gap-2">
                  <input
                    type="text"
                    value={newSubjectInput}
                    onChange={(e) => setNewSubjectInput(e.target.value)}
                    placeholder="Adicionar assunto (ex: Juros Compostos, Crase, SFN)..."
                    className="flex-1 min-w-0 rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={subjectBusy || !newSubjectInput.trim()}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Plus size={13} />
                    Incluir Assunto
                  </button>
                </form>

                {(selectedDiscipline.subjects ?? []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/[0.09] p-5 text-center text-xs text-slate-500">
                    Nenhum assunto salvo ainda para esta disciplina.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {(selectedDiscipline.subjects ?? []).map((sub) => (
                      <div
                        key={sub}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#16181d] border border-white/[0.08] text-xs text-slate-200"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onStartExecutionForDiscipline({
                              disciplineId: selectedDiscipline.id,
                              subjectHint: sub,
                            })
                          }
                          className="hover:text-sky-300 transition-colors text-left"
                          title="Iniciar atividade com este assunto"
                        >
                          {sub}
                        </button>
                        <button
                          type="button"
                          disabled={subjectBusy}
                          onClick={() => void handleRemoveSubject(sub)}
                          className="text-slate-500 hover:text-rose-400"
                          title="Remover assunto"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <AlertTriangle size={13} className="text-amber-400" />
                    Pontos Fracos Salvos ({(selectedDiscipline.weakPoints ?? []).length})
                  </h4>
                  <span className="text-[10.5px] text-slate-400">
                    Contagem automática nas atividades
                  </span>
                </div>

                <form onSubmit={handleAddWeakPoint} className="flex gap-2">
                  <input
                    type="text"
                    value={newWeakPointInput}
                    onChange={(e) => setNewWeakPointInput(e.target.value)}
                    placeholder="Adicionar ponto fraco (ex: Fórmula fatorada, Regra de sinais)..."
                    className="flex-1 min-w-0 rounded-lg bg-[#16181d] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    disabled={weakPointBusy || !newWeakPointInput.trim()}
                    className="px-3.5 py-2 rounded-lg bg-amber-600/80 hover:bg-amber-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Plus size={13} />
                    Incluir Ponto Fraco
                  </button>
                </form>

                {(selectedDiscipline.weakPoints ?? []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/[0.09] p-4 text-center text-xs text-slate-500">
                    Nenhum ponto fraco catalogado ainda para esta disciplina.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {(selectedDiscipline.weakPoints ?? []).map((wp) => {
                      const count =
                        weakPointCountsByDiscipline
                          .get(selectedDiscipline.id)
                          ?.get(wp.trim().toLowerCase()) ?? 0;
                      return (
                        <div
                          key={wp}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1c1915] border border-amber-500/20 text-xs text-amber-100"
                        >
                          <span>{wp}</span>
                          <span className="text-[10.5px] font-mono tabular-nums text-amber-300/90">
                            {count}x
                          </span>
                          <button
                            type="button"
                            disabled={weakPointBusy}
                            onClick={() => void handleRemoveWeakPoint(wp)}
                            className="text-slate-500 hover:text-rose-400"
                            title="Remover ponto fraco"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
