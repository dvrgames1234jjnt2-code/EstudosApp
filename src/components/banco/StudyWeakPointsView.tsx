'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  formatDateBrShort,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  type StudyActivityRecord,
  type StudyDiscipline,
} from '@/types/studyPlanner';

type WeakPointScope = 'all' | 'selected';
type WeakPointOriginFilter = 'all' | 'saved' | 'recurring' | 'activity_only';
type WeakPointSort = 'occurrences' | 'recent' | 'alpha' | 'discipline';

interface WeakPointRow {
  key: string;
  name: string;
  disciplineId: string;
  disciplineName: string;
  disciplineCode?: string;
  colorDotCls: string;
  saved: boolean;
  occurrences: number;
  lastDate: string | null;
  relatedTopics: string[];
}

interface StudyWeakPointsViewProps {
  disciplines: StudyDiscipline[];
  selectedDiscipline: StudyDiscipline | null;
  activities: StudyActivityRecord[];
  onUpdateDiscipline: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onOpenDisciplineActivities: (opts: { disciplineId?: string; subjectHint?: string }) => void;
  onSelectDiscipline: (disciplineId: string) => void;
}

function formatRelativeDay(dateKey: string, todayKey: string): string {
  const [y1, m1, d1] = todayKey.split('-').map(Number);
  const [y2, m2, d2] = dateKey.split('-').map(Number);
  if ([y1, m1, d1, y2, m2, d2].some((n) => Number.isNaN(n))) {
    return formatDateBrShort(dateKey);
  }
  const t1 = new Date(y1, (m1 || 1) - 1, d1 || 1, 12, 0, 0).getTime();
  const t2 = new Date(y2, (m2 || 1) - 1, d2 || 1, 12, 0, 0).getTime();
  const diffDays = Math.round((t2 - t1) / 86400000);
  if (diffDays === 0) return 'Hoje';
  if (diffDays === -1) return 'Ontem';
  if (diffDays < 0) return `há ${Math.abs(diffDays)}d`;
  return formatDateBrShort(dateKey);
}

export default function StudyWeakPointsView({
  disciplines,
  selectedDiscipline,
  activities,
  onUpdateDiscipline,
  onOpenDisciplineActivities,
  onSelectDiscipline,
}: StudyWeakPointsViewProps) {
  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const [scope, setScope] = useState<WeakPointScope>('all');
  const [originFilter, setOriginFilter] = useState<WeakPointOriginFilter>('all');
  const [sortBy, setSortBy] = useState<WeakPointSort>('occurrences');
  const [searchQuery, setSearchQuery] = useState('');
  const [addDiscId, setAddDiscId] = useState<string>(selectedDiscipline?.id ?? '');
  const [newWeakPointInput, setNewWeakPointInput] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resolvedAddDiscId =
    scope === 'selected' && selectedDiscipline
      ? selectedDiscipline.id
      : activeDisciplines.some((d) => d.id === addDiscId)
      ? addDiscId
      : selectedDiscipline?.id ?? activeDisciplines[0]?.id ?? '';

  const allRows = useMemo<WeakPointRow[]>(() => {
    const discMap = new Map<string, StudyDiscipline>();
    for (const d of activeDisciplines) discMap.set(d.id, d);

    const rowMap = new Map<
      string,
      WeakPointRow & { topicSet: Set<string>; topicDisplay: string[] }
    >();

    const ensureRow = (disc: StudyDiscipline, rawName: string) => {
      const cleanName = rawName.trim();
      const lower = cleanName.toLowerCase();
      const compositeKey = `${disc.id}::${lower}`;
      let row = rowMap.get(compositeKey);
      if (!row) {
        row = {
          key: compositeKey,
          name: cleanName,
          disciplineId: disc.id,
          disciplineName: disc.name,
          disciplineCode: disc.code,
          colorDotCls: getDisciplineColorMeta(disc.color).dotCls,
          saved: false,
          occurrences: 0,
          lastDate: null,
          relatedTopics: [],
          topicSet: new Set<string>(),
          topicDisplay: [],
        };
        rowMap.set(compositeKey, row);
      }
      return row;
    };

    for (const disc of activeDisciplines) {
      for (const wp of disc.weakPoints ?? []) {
        if (!wp || !wp.trim()) continue;
        const row = ensureRow(disc, wp);
        row.saved = true;
      }
    }

    for (const act of activities) {
      const disc = discMap.get(act.disciplineId);
      if (!disc) continue;
      const wps = getActivityWeakPoints(act);
      if (wps.length === 0) continue;

      const actDate = act.actualDate || act.plannedDate || null;
      const topics = getActivityTopics(act);
      const topicNames =
        topics.length > 0
          ? topics.map((t) => t.name.trim()).filter(Boolean)
          : act.subject?.trim()
          ? [act.subject.trim()]
          : [];

      const seenInAct = new Set<string>();
      for (const wp of wps) {
        const cleanWp = wp.trim();
        if (!cleanWp) continue;
        const wpLower = cleanWp.toLowerCase();
        const row = ensureRow(disc, cleanWp);
        if (!seenInAct.has(wpLower)) {
          row.occurrences += 1;
          seenInAct.add(wpLower);
        }
        if (actDate && (!row.lastDate || actDate > row.lastDate)) {
          row.lastDate = actDate;
        }
        for (const tn of topicNames) {
          const tnLower = tn.toLowerCase();
          if (!row.topicSet.has(tnLower)) {
            row.topicSet.add(tnLower);
            row.topicDisplay.push(tn);
          }
        }
      }
    }

    return Array.from(rowMap.values()).map(({ topicDisplay, ...rest }) => ({
      ...rest,
      relatedTopics: topicDisplay.slice(0, 4),
    }));
  }, [activeDisciplines, activities]);

  const scopedRows = useMemo(() => {
    if (scope === 'selected' && selectedDiscipline) {
      return allRows.filter((r) => r.disciplineId === selectedDiscipline.id);
    }
    return allRows;
  }, [allRows, scope, selectedDiscipline]);

  const kpis = useMemo(() => {
    let savedCount = 0;
    let activityOnlyCount = 0;
    let totalOccurrences = 0;
    const discIds = new Set<string>();

    for (const r of scopedRows) {
      if (r.saved) savedCount += 1;
      else activityOnlyCount += 1;
      totalOccurrences += r.occurrences;
      discIds.add(r.disciplineId);
    }

    return {
      total: scopedRows.length,
      savedCount,
      activityOnlyCount,
      totalOccurrences,
      disciplinesCount: discIds.size,
    };
  }, [scopedRows]);

  const originCounts = useMemo(() => {
    let saved = 0;
    let recurring = 0;
    let activityOnly = 0;
    for (const r of scopedRows) {
      if (r.saved) saved += 1;
      if (r.occurrences >= 2) recurring += 1;
      if (!r.saved && r.occurrences > 0) activityOnly += 1;
    }
    return { all: scopedRows.length, saved, recurring, activity_only: activityOnly };
  }, [scopedRows]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedRows
      .filter((r) => {
        if (originFilter === 'saved' && !r.saved) return false;
        if (originFilter === 'recurring' && r.occurrences < 2) return false;
        if (originFilter === 'activity_only' && (r.saved || r.occurrences === 0)) return false;
        if (!q) return true;
        if (r.name.toLowerCase().includes(q)) return true;
        if (r.disciplineName.toLowerCase().includes(q)) return true;
        return r.relatedTopics.some((t) => t.toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if (sortBy === 'occurrences') {
          if (b.occurrences !== a.occurrences) return b.occurrences - a.occurrences;
          if ((b.lastDate ?? '') !== (a.lastDate ?? '')) {
            return (b.lastDate ?? '').localeCompare(a.lastDate ?? '');
          }
          return a.name.localeCompare(b.name, 'pt-BR');
        }
        if (sortBy === 'recent') {
          if ((b.lastDate ?? '') !== (a.lastDate ?? '')) {
            return (b.lastDate ?? '').localeCompare(a.lastDate ?? '');
          }
          return b.occurrences - a.occurrences;
        }
        if (sortBy === 'discipline') {
          const dCmp = a.disciplineName.localeCompare(b.disciplineName, 'pt-BR');
          if (dCmp !== 0) return dCmp;
          return a.name.localeCompare(b.name, 'pt-BR');
        }
        return a.name.localeCompare(b.name, 'pt-BR');
      });
  }, [originFilter, scopedRows, searchQuery, sortBy]);

  const handleSaveWeakPoint = async (disciplineId: string, name: string) => {
    const disc = activeDisciplines.find((d) => d.id === disciplineId);
    if (!disc) return;
    const clean = name.trim();
    if (!clean) return;

    setErrorMsg(null);
    setBusyKey(`${disciplineId}::${clean.toLowerCase()}`);
    try {
      const current = disc.weakPoints ?? [];
      if (current.some((w) => w.trim().toLowerCase() === clean.toLowerCase())) return;
      await onUpdateDiscipline(disc.id, { weakPoints: [...current, clean] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar ponto fraco.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedAddDiscId || !newWeakPointInput.trim()) return;
    const targetName = newWeakPointInput.trim();
    await handleSaveWeakPoint(resolvedAddDiscId, targetName);
    setNewWeakPointInput('');
  };

  const handleRemoveWeakPoint = async (disciplineId: string, name: string) => {
    const disc = activeDisciplines.find((d) => d.id === disciplineId);
    if (!disc) return;
    setErrorMsg(null);
    setBusyKey(`${disciplineId}::${name.trim().toLowerCase()}`);
    try {
      const lower = name.trim().toLowerCase();
      const next = (disc.weakPoints ?? []).filter((w) => w.trim().toLowerCase() !== lower);
      await onUpdateDiscipline(disc.id, { weakPoints: next });
      setDeletingKey(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover ponto fraco.');
    } finally {
      setBusyKey(null);
    }
  };

  const hasFilters = Boolean(searchQuery.trim()) || originFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* KPI operacional de pontos fracos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3">
          <p className="text-[11px] text-[#8b92a0]">Salvos na bancada</p>
          <p className="mt-1 text-xl font-semibold text-[#eef0f4] tabular-nums leading-none">
            {kpis.savedCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3">
          <p className="text-[11px] text-[#8b92a0]">Só em atividades</p>
          <p className="mt-1 text-xl font-semibold text-amber-300 tabular-nums leading-none">
            {kpis.activityOnlyCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3">
          <p className="text-[11px] text-[#8b92a0]">Ocorrências totais</p>
          <p className="mt-1 text-xl font-semibold text-[#eef0f4] tabular-nums leading-none">
            {kpis.totalOccurrences}
          </p>
        </div>
        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3">
          <p className="text-[11px] text-[#8b92a0]">Disciplinas afetadas</p>
          <p className="mt-1 text-xl font-semibold text-[#eef0f4] tabular-nums leading-none">
            {kpis.disciplinesCount}
          </p>
        </div>
      </div>

      {/* Painel principal de Pontos Fracos */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
          <div className="min-w-0">
            <h3 className="text-sm font-medium text-[#eef0f4] flex items-center gap-2">
              <AlertTriangle size={14} className="text-amber-400 shrink-0" />
              <span>Central de Pontos Fracos</span>
            </h3>
            <p className="text-xs text-[#8b92a0] mt-0.5">
              Gerencie dificuldades salvas e pontos identificados automaticamente nas suas atividades.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex items-center p-1 rounded-lg bg-[#141414] border border-white/[0.07] shrink-0">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                scope === 'all'
                  ? 'bg-[#2a2a2a] text-white'
                  : 'text-[#8b92a0] hover:text-slate-200'
              }`}
            >
              Todas ({allRows.length})
            </button>
            <button
              type="button"
              disabled={!selectedDiscipline}
              onClick={() => setScope('selected')}
              className={`px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-md text-xs font-medium whitespace-nowrap truncate max-w-[180px] disabled:opacity-40 transition-colors ${
                scope === 'selected'
                  ? 'bg-[#2a2a2a] text-white'
                  : 'text-[#8b92a0] hover:text-slate-200'
              }`}
              title={selectedDiscipline ? `Somente ${selectedDiscipline.name}` : undefined}
            >
              {selectedDiscipline ? selectedDiscipline.code || selectedDiscipline.name : 'Disciplina'}
            </button>
          </div>
        </div>

        {/* Cadastro rápido */}
        <form
          onSubmit={(e) => void handleAddSubmit(e)}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
        >
          {scope === 'all' && (
            <div className="sm:col-span-4">
              <select
                value={resolvedAddDiscId}
                onChange={(e) => {
                  setAddDiscId(e.target.value);
                  if (e.target.value) onSelectDiscipline(e.target.value);
                }}
                disabled={activeDisciplines.length === 0}
                aria-label="Disciplina do ponto fraco"
                className="w-full h-10 sm:h-9 rounded-lg bg-[#141414] border border-white/[0.09] px-3 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              >
                {activeDisciplines.length === 0 ? (
                  <option value="">Sem disciplinas ativas</option>
                ) : (
                  activeDisciplines.map((d) => (
                    <option key={d.id} value={d.id} className="bg-[#191919] text-slate-200">
                      {d.name}
                      {d.code ? ` (${d.code})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div className={scope === 'all' ? 'sm:col-span-6' : 'sm:col-span-10'}>
            <input
              type="text"
              value={newWeakPointInput}
              onChange={(e) => setNewWeakPointInput(e.target.value)}
              disabled={activeDisciplines.length === 0}
              placeholder={
                scope === 'selected' && selectedDiscipline
                  ? `Novo ponto fraco em ${selectedDiscipline.name}...`
                  : 'Descreva o ponto fraco (ex: Regra de sinais, Crase, Juros compostos)...'
              }
              className="w-full h-10 sm:h-9 rounded-lg bg-[#141414] border border-white/[0.09] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={
                !resolvedAddDiscId ||
                !newWeakPointInput.trim() ||
                busyKey !== null
              }
              className="w-full h-10 sm:h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Plus size={13} />
              Incluir
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-300/70 hover:text-white"
              aria-label="Fechar erro"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Barra de busca, filtros de origem e ordenação */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-1">
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar ponto fraco, disciplina ou tópico..."
              className="w-full h-10 sm:h-8 rounded-lg bg-[#141414] border border-white/[0.08] pl-8 pr-8 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-white"
                aria-label="Limpar busca"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#141414] border border-white/[0.07] overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'Todos', count: originCounts.all },
                  { id: 'saved', label: 'Salvos', count: originCounts.saved },
                  { id: 'recurring', label: 'Recorrentes', count: originCounts.recurring },
                  {
                    id: 'activity_only',
                    label: 'Só em atividades',
                    count: originCounts.activity_only,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOriginFilter(tab.id)}
                  className={`px-2.5 py-1.5 sm:py-1 rounded-md text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    originFilter === tab.id
                      ? 'bg-[#2a2a2a] text-white'
                      : 'text-[#8b92a0] hover:text-slate-200'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as WeakPointSort)}
              aria-label="Ordenar pontos fracos"
              className="h-10 sm:h-8 rounded-lg bg-[#141414] border border-white/[0.08] px-2.5 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="occurrences" className="bg-[#191919]">
                Mais recorrentes
              </option>
              <option value="recent" className="bg-[#191919]">
                Mais recentes
              </option>
              <option value="discipline" className="bg-[#191919]">
                Por disciplina
              </option>
              <option value="alpha" className="bg-[#191919]">
                Ordem alfabética
              </option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setOriginFilter('all');
                }}
                className="text-xs text-[#8b92a0] hover:text-white px-2 py-1 whitespace-nowrap"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Estado vazio */}
        {visibleRows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.08] px-6 py-10 text-center space-y-2">
            <p className="text-xs font-medium text-slate-300">
              {hasFilters
                ? 'Nenhum ponto fraco encontrado neste filtro.'
                : 'Nenhum ponto fraco registrado ainda.'}
            </p>
            <p className="text-xs text-[#8b92a0] max-w-md mx-auto">
              {hasFilters
                ? 'Ajuste a busca ou limpe os filtros para ver todos os registros.'
                : 'Adicione pontos fracos acima ou registre-os ao concluir suas atividades para acompanhar a recorrência por disciplina e tópico.'}
            </p>
          </div>
        ) : (
          <>
            {/* Tabela operacional Desktop */}
            <div className="hidden md:block overflow-x-auto rounded-lg border border-white/[0.07] bg-[#141414]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[11px] font-medium text-[#8b92a0]">
                    <th className="py-2.5 pl-4 pr-3">Ponto fraco</th>
                    <th className="py-2.5 px-3">Disciplina</th>
                    <th className="py-2.5 px-3">Tópicos relacionados</th>
                    <th className="py-2.5 px-3 text-right">Ocorrências</th>
                    <th className="py-2.5 px-3 text-right">Último registro</th>
                    <th className="py-2.5 pl-3 pr-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {visibleRows.map((row) => {
                    const isBusy = busyKey === row.key;
                    const isDeleting = deletingKey === row.key;
                    const originLabel = row.saved
                      ? row.occurrences > 0
                        ? 'Salvo · Em atividades'
                        : 'Salvo'
                      : 'Só em atividades';

                    return (
                      <tr
                        key={row.key}
                        className="hover:bg-white/[0.025] transition-colors"
                      >
                        <td className="py-2.5 pl-4 pr-3 min-w-[200px]">
                          <div className="font-medium text-[#eef0f4]">{row.name}</div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              row.saved ? 'text-[#8b92a0]' : 'text-amber-300/90'
                            }`}
                          >
                            {originLabel}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2 text-slate-300">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${row.colorDotCls}`} />
                            <span>{row.disciplineName}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-[260px]">
                          {row.relatedTopics.length > 0 ? (
                            <span className="text-slate-300 text-[11.5px] leading-relaxed">
                              {row.relatedTopics.join(' · ')}
                            </span>
                          ) : (
                            <span className="text-[#69707d]">Sem vínculo em sessões</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          <span
                            className={
                              row.occurrences >= 2
                                ? 'font-medium text-amber-300'
                                : row.occurrences === 1
                                ? 'text-slate-200'
                                : 'text-[#69707d]'
                            }
                          >
                            {row.occurrences > 0 ? `${row.occurrences}x` : '—'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-[#8b92a0]">
                          {row.lastDate ? (
                            <span>
                              {formatRelativeDay(row.lastDate, todayKey)} ·{' '}
                              {formatDateBrShort(row.lastDate)}
                            </span>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {!row.saved && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleSaveWeakPoint(row.disciplineId, row.name)}
                                className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-blue-600/25 border border-white/[0.09] hover:border-blue-500/40 text-[11px] font-medium text-slate-200 hover:text-blue-200 inline-flex items-center gap-1 disabled:opacity-40 transition-colors"
                                title="Salvar ponto fraco na lista fixa da disciplina"
                              >
                                {isBusy ? <Check size={11} /> : <BookmarkPlus size={11} />}
                                Salvar
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                onOpenDisciplineActivities({
                                  disciplineId: row.disciplineId,
                                  subjectHint: row.name,
                                })
                              }
                              className="px-2 py-1 rounded-md bg-[#1f1f1f] hover:bg-[#2a2a2a] border border-white/[0.08] text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
                              title="Filtrar atividades relacionadas"
                            >
                              <span>Atividades</span>
                              <ArrowUpRight size={11} />
                            </button>

                            {row.saved &&
                              (isDeleting ? (
                                <span className="inline-flex items-center gap-1 pl-0.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleRemoveWeakPoint(row.disciplineId, row.name)
                                    }
                                    className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-[11px] font-medium text-white transition-colors"
                                  >
                                    Remover
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setDeletingKey(null)}
                                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08]"
                                    aria-label="Cancelar remoção"
                                  >
                                    <X size={12} />
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setDeletingKey(row.key)}
                                  className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                                  title="Remover ponto fraco salvo"
                                  aria-label={`Remover ${row.name}`}
                                >
                                  <Trash2 size={13} />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cards mobile */}
            <div className="md:hidden space-y-2.5">
              {visibleRows.map((row) => {
                const isBusy = busyKey === row.key;
                const isDeleting = deletingKey === row.key;
                const originLabel = row.saved
                  ? row.occurrences > 0
                    ? 'Salvo · Em atividades'
                    : 'Salvo'
                  : 'Só em atividades';

                return (
                  <div
                    key={row.key}
                    className="rounded-lg border border-white/[0.07] bg-[#141414] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[#eef0f4] break-words">
                          {row.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8b92a0]">
                          <span className="inline-flex items-center gap-1.5 text-slate-300">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${row.colorDotCls}`} />
                            <span>{row.disciplineName}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={row.saved ? '' : 'text-amber-300/90'}>
                            {originLabel}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`text-xs font-semibold tabular-nums shrink-0 ${
                          row.occurrences >= 2
                            ? 'text-amber-300'
                            : row.occurrences === 1
                            ? 'text-slate-200'
                            : 'text-[#69707d]'
                        }`}
                      >
                        {row.occurrences > 0 ? `${row.occurrences}x` : '—'}
                      </span>
                    </div>

                    {(row.relatedTopics.length > 0 || row.lastDate) && (
                      <div className="text-[11.5px] text-slate-300 space-y-1">
                        {row.relatedTopics.length > 0 && (
                          <p className="text-[#b8bec9]">{row.relatedTopics.join(' · ')}</p>
                        )}
                        {row.lastDate && (
                          <p className="text-[11px] text-[#8b92a0] tabular-nums">
                            Último registro: {formatRelativeDay(row.lastDate, todayKey)} ·{' '}
                            {formatDateBrShort(row.lastDate)}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                      {!row.saved && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveWeakPoint(row.disciplineId, row.name)}
                          className="min-h-[38px] px-3 rounded-lg bg-white/[0.06] hover:bg-blue-600/25 border border-white/[0.09] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
                        >
                          <BookmarkPlus size={13} />
                          Salvar na disciplina
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onOpenDisciplineActivities({
                            disciplineId: row.disciplineId,
                            subjectHint: row.name,
                          })
                        }
                        className="min-h-[38px] px-3 rounded-lg bg-[#1f1f1f] hover:bg-[#2a2a2a] border border-white/[0.08] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
                      >
                        <span>Atividades</span>
                        <ArrowUpRight size={13} />
                      </button>

                      {row.saved &&
                        (isDeleting ? (
                          <div className="flex items-center gap-1.5 ml-auto">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleRemoveWeakPoint(row.disciplineId, row.name)
                              }
                              className="min-h-[38px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white"
                            >
                              Remover
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeletingKey(null)}
                              className="min-h-[38px] px-2.5 rounded-lg bg-white/[0.05] text-xs text-slate-300"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setDeletingKey(row.key)}
                            className="ml-auto min-h-[38px] min-w-[38px] rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 inline-flex items-center justify-center"
                            aria-label={`Remover ${row.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
