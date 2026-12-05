'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  MoreVertical,
  NotebookPen,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  formatDurationSeconds,
  getNextDateKeyForWeekday,
  summarizeEntryTime,
  WEEKDAY_SCHEDULE_OPTIONS,
  type StudyCycleConfig,
  type StudyCycleItem,
  type StudyPlanEntry,
  type StudySessionActionType,
  type WeekdayId,
  type WeeklyScheduleSlot,
} from '@/types/studyPlanner';
import type { StartIntelligentTimerOptions } from './StudyIntelligentTimer';
import { ACTION_GAME_META, DisciplineBadgeIcon } from './studyPlannerGameUi';

interface StudyCycleScheduleViewProps {
  section?: 'cycle' | 'schedule' | 'both';
  cycleConfig: StudyCycleConfig;
  entries: StudyPlanEntry[];
  highlightedDiscipline?: string | null;
  activeTimerRunning: boolean;
  onSaveCycleConfig: (next: StudyCycleConfig) => Promise<void>;
  onStartTimerFromCycleOrSchedule: (opts: StartIntelligentTimerOptions) => void;
  onCreatePlanFromScheduleOrCycle: (prefill: {
    discipline: string;
    title?: string;
    actionType?: StudySessionActionType;
    scheduledDate?: string;
  }) => void;
}

const ACTION_LABELS: Record<StudySessionActionType, string> = {
  estudo: 'Estudo',
  revisao: 'Revisão',
  pratica: 'Prática',
  retomada: 'Retomada',
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function StudyCycleScheduleView({
  section = 'both',
  cycleConfig,
  entries,
  highlightedDiscipline,
  activeTimerRunning,
  onSaveCycleConfig,
  onStartTimerFromCycleOrSchedule,
  onCreatePlanFromScheduleOrCycle,
}: StudyCycleScheduleViewProps) {
  const [saving, setSaving] = useState(false);

  // Preferências visuais guardadas nos menus ...
  const [cyclePrefsOpen, setCyclePrefsOpen] = useState(false);
  const [schedulePrefsOpen, setSchedulePrefsOpen] = useState(false);
  const [showAddCycleForm, setShowAddCycleForm] = useState(
    () => cycleConfig.items.length === 0
  );
  const [showCycleGoals, setShowCycleGoals] = useState(true);
  const [hideEmptyDays, setHideEmptyDays] = useState(false);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);

  // Novo item do ciclo
  const [newDisc, setNewDisc] = useState('');
  const [newMinutes, setNewMinutes] = useState('50');
  const [newWeeklyGoal, setNewWeeklyGoal] = useState('150');
  const [newActionType, setNewActionType] = useState<StudySessionActionType>('estudo');

  // Novo slot no cronograma semanal
  const [addingSlotDay, setAddingSlotDay] = useState<WeekdayId | null>(null);
  const [slotDiscipline, setSlotDiscipline] = useState('');
  const [slotTopic, setSlotTopic] = useState('');
  const [slotMinutes, setSlotMinutes] = useState('50');
  const [slotTime, setSlotTime] = useState('');
  const [slotActionType, setSlotActionType] = useState<StudySessionActionType>('estudo');

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const todayMonIdx = useMemo(() => {
    const js = new Date().getDay();
    return (js === 0 ? 6 : js - 1) as WeekdayId;
  }, []);

  const loggedSecondsByDiscipline = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      const k = e.discipline.trim().toLowerCase();
      if (!k) continue;
      const sum = summarizeEntryTime(e).totalActiveSeconds;
      map.set(k, (map.get(k) ?? 0) + sum);
    }
    return map;
  }, [entries]);

  const knownDisciplines = useMemo(() => {
    const set = new Set<string>();
    for (const item of cycleConfig.items) set.add(item.discipline);
    for (const slot of cycleConfig.weeklySlots) set.add(slot.discipline);
    for (const e of entries) if (e.discipline) set.add(e.discipline);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cycleConfig.items, cycleConfig.weeklySlots, entries]);

  const persist = async (next: StudyCycleConfig) => {
    setSaving(true);
    try {
      await onSaveCycleConfig({
        ...next,
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddCycleItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDisc.trim()) return;
    const item: StudyCycleItem = {
      id: makeId('cyc'),
      discipline: newDisc.trim(),
      targetMinutes: Math.max(10, Math.min(360, Number(newMinutes) || 50)),
      defaultActionType: newActionType,
      weeklyGoalMinutes: Math.max(15, Math.min(2400, Number(newWeeklyGoal) || 150)),
      notes: '',
      order: cycleConfig.items.length,
    };
    const nextItems = [...cycleConfig.items, item].map((it, idx) => ({
      ...it,
      order: idx,
    }));
    await persist({
      ...cycleConfig,
      items: nextItems,
    });
    setNewDisc('');
    setShowAddCycleForm(false);
  };

  const handleMoveCycleItem = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= cycleConfig.items.length) return;
    const copy = [...cycleConfig.items];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    await persist({
      ...cycleConfig,
      items: copy.map((it, i) => ({ ...it, order: i })),
    });
  };

  const handleDeleteCycleItem = async (id: string) => {
    const nextItems = cycleConfig.items
      .filter((it) => it.id !== id)
      .map((it, i) => ({ ...it, order: i }));
    const nextIdx =
      nextItems.length > 0
        ? Math.min(cycleConfig.currentCycleIndex, nextItems.length - 1)
        : 0;
    await persist({
      ...cycleConfig,
      items: nextItems,
      currentCycleIndex: nextIdx,
    });
  };

  const handleAdvanceCycle = async () => {
    if (cycleConfig.items.length === 0) return;
    const nextIdx = (cycleConfig.currentCycleIndex + 1) % cycleConfig.items.length;
    await persist({
      ...cycleConfig,
      currentCycleIndex: nextIdx,
    });
  };

  const handleSelectCycleIndex = async (idx: number) => {
    await persist({
      ...cycleConfig,
      currentCycleIndex: idx,
    });
  };

  const openAddSlot = (day: WeekdayId) => {
    setAddingSlotDay(day);
    setSlotDiscipline(highlightedDiscipline || cycleConfig.items[0]?.discipline || '');
    setSlotTopic('');
    setSlotMinutes('50');
    setSlotTime('');
    setSlotActionType('estudo');
  };

  const handleAddWeeklySlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingSlotDay === null || !slotDiscipline.trim()) return;
    const matchedCycle = cycleConfig.items.find(
      (i) => i.discipline.toLowerCase() === slotDiscipline.trim().toLowerCase()
    );
    const slot: WeeklyScheduleSlot = {
      id: makeId('slot'),
      weekday: addingSlotDay,
      discipline: slotDiscipline.trim(),
      topicHint: slotTopic.trim(),
      plannedMinutes: Math.max(10, Math.min(360, Number(slotMinutes) || 50)),
      actionType: slotActionType,
      timeSlot: slotTime.trim(),
      cycleItemId: matchedCycle?.id ?? null,
    };
    await persist({
      ...cycleConfig,
      weeklySlots: [...cycleConfig.weeklySlots, slot],
    });
    setAddingSlotDay(null);
  };

  const handleDeleteSlot = async (slotId: string) => {
    await persist({
      ...cycleConfig,
      weeklySlots: cycleConfig.weeklySlots.filter((s) => s.id !== slotId),
    });
  };

  const totalCycleMinutes = useMemo(
    () => cycleConfig.items.reduce((acc, it) => acc + it.targetMinutes, 0),
    [cycleConfig.items]
  );

  const totalWeeklyPlannedMinutes = useMemo(
    () => cycleConfig.weeklySlots.reduce((acc, s) => acc + s.plannedMinutes, 0),
    [cycleConfig.weeklySlots]
  );

  const visibleWeekdays = useMemo(
    () =>
      hideEmptyDays
        ? WEEKDAY_SCHEDULE_OPTIONS.filter(
            (wd) =>
              wd.id === todayMonIdx ||
              cycleConfig.weeklySlots.some((s) => s.weekday === wd.id)
          )
        : WEEKDAY_SCHEDULE_OPTIONS,
    [cycleConfig.weeklySlots, hideEmptyDays, todayMonIdx]
  );

  return (
    <div className="space-y-6">
      <datalist id="cycle-known-disciplines">
        {knownDisciplines.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>

      {/* ── SEÇÃO 1: CICLO DE ESTUDOS ── */}
      {(section === 'both' || section === 'cycle') && (
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-blue-500/35 bg-blue-500/12 text-blue-300 flex items-center justify-center shrink-0">
              <Repeat size={19} />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-white truncate">
                Ciclo de Estudos
              </h3>
              <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                {cycleConfig.items.length}{' '}
                {cycleConfig.items.length === 1 ? 'matéria' : 'matérias'} ·{' '}
                {Math.floor(totalCycleMinutes / 60)}h{' '}
                {String(totalCycleMinutes % 60).padStart(2, '0')}m
                {saving ? ' · Salvando...' : ''}
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAddCycleForm((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                showAddCycleForm
                  ? 'border border-white/[0.12] bg-[#181a1f] text-slate-200'
                  : 'bg-blue-600 hover:bg-blue-500 text-white'
              }`}
            >
              {showAddCycleForm ? <X size={13} /> : <Plus size={13} />}
              <span>{showAddCycleForm ? 'Fechar' : 'Matéria'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCyclePrefsOpen((v) => !v)}
              title="Opções do Ciclo"
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                cyclePrefsOpen
                  ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                  : 'border-white/[0.09] bg-[#181a1f] hover:bg-white/[0.06] text-slate-300'
              }`}
            >
              <MoreVertical size={15} />
            </button>

            {cyclePrefsOpen && (
              <div className="absolute right-0 top-10 z-30 w-56 rounded-xl border border-white/[0.12] bg-[#16181d] p-2 shadow-2xl space-y-1 text-xs">
                {cycleConfig.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleAdvanceCycle();
                      setCyclePrefsOpen(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center gap-2 text-left"
                  >
                    <SkipForward size={13} className="text-blue-400" />
                    <span>Avançar fila do ciclo</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowCycleGoals((v) => !v);
                    setCyclePrefsOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center justify-between text-left"
                >
                  <span>Barras de meta semanal</span>
                  {showCycleGoals && <Check size={13} className="text-emerald-400" />}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Formulário inline opcional de adicionar matéria */}
        {showAddCycleForm && (
          <form
            onSubmit={handleAddCycleItem}
            className="p-3.5 rounded-lg border border-white/[0.08] bg-[#181a1f] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-[10.5px] text-slate-400 mb-1">Matéria *</label>
              <input
                type="text"
                required
                list="cycle-known-disciplines"
                value={newDisc}
                onChange={(e) => setNewDisc(e.target.value)}
                placeholder="Ex: Direito Administrativo"
                className="w-full h-9 px-3 rounded-lg bg-[#14161a] border border-white/[0.09] text-xs text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10.5px] text-slate-400 mb-1">Bloco (min)</label>
              <input
                type="number"
                min={10}
                max={360}
                value={newMinutes}
                onChange={(e) => setNewMinutes(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-[#14161a] border border-white/[0.09] text-xs font-mono text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10.5px] text-slate-400 mb-1">
                Meta Sem. (min)
              </label>
              <input
                type="number"
                min={15}
                max={2400}
                value={newWeeklyGoal}
                onChange={(e) => setNewWeeklyGoal(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-[#14161a] border border-white/[0.09] text-xs font-mono text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10.5px] text-slate-400 mb-1">Ação</label>
              <select
                value={newActionType}
                onChange={(e) => setNewActionType(e.target.value as StudySessionActionType)}
                className="w-full h-9 px-2 rounded-lg bg-[#14161a] border border-white/[0.09] text-xs text-white"
              >
                <option value="estudo">Estudo</option>
                <option value="revisao">Revisão</option>
                <option value="pratica">Prática</option>
                <option value="retomada">Retomada</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
              >
                <Plus size={14} />
                <span>Adicionar</span>
              </button>
            </div>
          </form>
        )}

        {/* Cards do Ciclo */}
        {cycleConfig.items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#181a1f] p-8 text-center space-y-3">
            <p className="text-xs text-slate-400">
              Nenhuma matéria cadastrada no ciclo rotativo.
            </p>
            <button
              type="button"
              onClick={() => setShowAddCycleForm(true)}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Plus size={13} />
              <span>Adicionar primeira matéria</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {cycleConfig.items.map((item, idx) => {
              const isCurrent = idx === cycleConfig.currentCycleIndex;
              const isHighlighted =
                highlightedDiscipline &&
                item.discipline.toLowerCase() === highlightedDiscipline.toLowerCase();
              const loggedSec =
                loggedSecondsByDiscipline.get(item.discipline.trim().toLowerCase()) ?? 0;
              const weeklyGoalSec = Math.max(60, (item.weeklyGoalMinutes || 150) * 60);
              const goalPct = Math.min(100, Math.round((loggedSec / weeklyGoalSec) * 100));
              const ActMeta = ACTION_GAME_META[item.defaultActionType];
              const ActIcon = ActMeta.Icon;
              const cardMenuOpen = openCardMenuId === item.id;

              return (
                <div
                  key={item.id}
                  className={`relative rounded-lg border p-4 space-y-3 transition-colors ${
                    isCurrent
                      ? 'border-blue-500/55 bg-blue-500/[0.08]'
                      : isHighlighted
                      ? 'border-emerald-500/50 bg-emerald-500/[0.07]'
                      : 'border-white/[0.07] bg-[#181a1f]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <DisciplineBadgeIcon discipline={item.discipline} size={15} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="font-mono font-semibold text-blue-300">
                            #{idx + 1}
                          </span>
                          <span>·</span>
                          <ActIcon size={11} className={ActMeta.colorCls} />
                          <span>{ACTION_LABELS[item.defaultActionType]}</span>
                          {isCurrent && (
                            <>
                              <span>·</span>
                              <span className="text-sky-300 font-semibold">Vez</span>
                            </>
                          )}
                        </div>
                        <h4 className="text-sm font-semibold text-white truncate mt-0.5">
                          {item.discipline}
                        </h4>
                      </div>
                    </div>

                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCardMenuId((prev) => (prev === item.id ? null : item.id))
                        }
                        title="Opções da matéria"
                        className="w-7 h-7 rounded-md border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center"
                      >
                        <MoreVertical size={13} />
                      </button>

                      {cardMenuOpen && (
                        <div className="absolute right-0 top-8 z-30 w-44 rounded-lg border border-white/[0.12] bg-[#141720] p-1.5 shadow-2xl space-y-0.5 text-xs">
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={() => {
                                void handleSelectCycleIndex(idx);
                                setOpenCardMenuId(null);
                              }}
                              className="w-full px-2.5 py-1.5 rounded hover:bg-white/[0.06] text-sky-300 flex items-center gap-2 text-left"
                            >
                              <Check size={12} />
                              <span>Marcar atual</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              void handleMoveCycleItem(idx, -1);
                              setOpenCardMenuId(null);
                            }}
                            className="w-full px-2.5 py-1.5 rounded hover:bg-white/[0.06] disabled:opacity-30 text-slate-200 flex items-center gap-2 text-left"
                          >
                            <ArrowUp size={12} />
                            <span>Subir na fila</span>
                          </button>
                          <button
                            type="button"
                            disabled={idx === cycleConfig.items.length - 1}
                            onClick={() => {
                              void handleMoveCycleItem(idx, 1);
                              setOpenCardMenuId(null);
                            }}
                            className="w-full px-2.5 py-1.5 rounded hover:bg-white/[0.06] disabled:opacity-30 text-slate-200 flex items-center gap-2 text-left"
                          >
                            <ArrowDown size={12} />
                            <span>Descer na fila</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void handleDeleteCycleItem(item.id);
                              setOpenCardMenuId(null);
                            }}
                            className="w-full px-2.5 py-1.5 rounded hover:bg-rose-500/15 text-rose-300 flex items-center gap-2 text-left"
                          >
                            <Trash2 size={12} />
                            <span>Remover</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {showCycleGoals && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                        <span>{item.targetMinutes}m</span>
                        <span className="text-emerald-300">
                          {formatDurationSeconds(loggedSec)} / {item.weeklyGoalMinutes}m (
                          {goalPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            goalPct >= 100 ? 'bg-emerald-400' : 'bg-sky-400'
                          }`}
                          style={{ width: `${goalPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-white/[0.06] flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={activeTimerRunning}
                      onClick={() =>
                        onStartTimerFromCycleOrSchedule({
                          cycleItemId: item.id,
                          discipline: item.discipline,
                          subjectTitle: `Ciclo: ${item.discipline}`,
                          actionType: item.defaultActionType,
                          mode: 'countdown',
                          targetMinutes: item.targetMinutes,
                          pomodoroFocusMinutes: 25,
                          pomodoroShortBreakMinutes: 5,
                          pomodoroLongBreakMinutes: 15,
                          pomodoroCyclesBeforeLongBreak: 4,
                          soundEnabled: true,
                          autoStartBreaks: true,
                        })
                      }
                      className="flex-1 px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-35 text-white text-[11px] font-medium inline-flex items-center justify-center gap-1"
                    >
                      <Play size={11} />
                      <span>Iniciar ({item.targetMinutes}m)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onCreatePlanFromScheduleOrCycle({
                          discipline: item.discipline,
                          actionType: item.defaultActionType,
                          scheduledDate: todayKey,
                        })
                      }
                      title="Programar esta matéria no Plano de Estudos"
                      className="px-2.5 py-1.5 rounded-md border border-white/[0.1] bg-[#202020] hover:bg-white/[0.07] text-[11px] text-slate-200 inline-flex items-center gap-1"
                    >
                      <NotebookPen size={11} className="text-amber-300" />
                      <span>No Plano</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* ── SEÇÃO 2: CRONOGRAMA SEMANAL ── */}
      {(section === 'both' || section === 'schedule') && (
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-emerald-500/35 bg-emerald-500/12 text-emerald-300 flex items-center justify-center shrink-0">
              <CalendarDays size={19} />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-white truncate">
                Cronograma Semanal
              </h3>
              <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                {Math.floor(totalWeeklyPlannedMinutes / 60)}h{' '}
                {String(totalWeeklyPlannedMinutes % 60).padStart(2, '0')}m
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSchedulePrefsOpen((v) => !v)}
              title="Preferências do Cronograma"
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                schedulePrefsOpen
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-white/[0.09] bg-[#181a1f] hover:bg-white/[0.06] text-slate-300'
              }`}
            >
              <MoreVertical size={15} />
            </button>

            {schedulePrefsOpen && (
              <div className="absolute right-0 top-10 z-30 w-56 rounded-xl border border-white/[0.12] bg-[#16181d] p-2 shadow-2xl space-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setHideEmptyDays((v) => !v);
                    setSchedulePrefsOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-white/[0.06] text-slate-200 flex items-center justify-between text-left"
                >
                  <span>Ocultar dias vazios</span>
                  {hideEmptyDays && <Check size={13} className="text-emerald-400" />}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Form inline para adicionar slot ao dia */}
        {addingSlotDay !== null && (
          <form
            onSubmit={handleAddWeeklySlot}
            className="p-4 rounded-lg border border-blue-500/35 bg-[#181a1f] space-y-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                {WEEKDAY_SCHEDULE_OPTIONS.find((w) => w.id === addingSlotDay)?.full}
              </span>
              <button
                type="button"
                onClick={() => setAddingSlotDay(null)}
                className="text-slate-400 hover:text-white"
              >
                <X size={14} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3">
                <label className="block text-[10.5px] text-slate-400 mb-1">Matéria *</label>
                <input
                  type="text"
                  required
                  list="cycle-known-disciplines"
                  value={slotDiscipline}
                  onChange={(e) => setSlotDiscipline(e.target.value)}
                  placeholder="Ex: Português"
                  className="w-full h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10.5px] text-slate-400 mb-1">Tópico</label>
                <input
                  type="text"
                  value={slotTopic}
                  onChange={(e) => setSlotTopic(e.target.value)}
                  placeholder="Opcional"
                  className="w-full h-8 px-2.5 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10.5px] text-slate-400 mb-1">Horário</label>
                <input
                  type="time"
                  value={slotTime}
                  onChange={(e) => setSlotTime(e.target.value)}
                  className="w-full h-8 px-2 rounded bg-[#14161a] border border-white/[0.09] text-xs font-mono text-white"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[10.5px] text-slate-400 mb-1">Min</label>
                <input
                  type="number"
                  min={10}
                  max={360}
                  value={slotMinutes}
                  onChange={(e) => setSlotMinutes(e.target.value)}
                  className="w-full h-8 px-2 rounded bg-[#14161a] border border-white/[0.09] text-xs font-mono text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10.5px] text-slate-400 mb-1">Tipo</label>
                <select
                  value={slotActionType}
                  onChange={(e) =>
                    setSlotActionType(e.target.value as StudySessionActionType)
                  }
                  className="w-full h-8 px-2 rounded bg-[#14161a] border border-white/[0.09] text-xs text-white"
                >
                  <option value="estudo">Estudo</option>
                  <option value="revisao">Revisão</option>
                  <option value="pratica">Prática</option>
                  <option value="retomada">Retomada</option>
                </select>
              </div>
              <div className="sm:col-span-1">
                <button
                  type="submit"
                  className="w-full h-8 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                >
                  Salvar
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Grade de Dias */}
        <div
          className={`grid grid-cols-1 md:grid-cols-2 ${
            visibleWeekdays.length <= 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-7'
          } gap-3`}
        >
          {visibleWeekdays.map((wd) => {
            const slots = cycleConfig.weeklySlots
              .filter((s) => s.weekday === wd.id)
              .sort((a, b) => (a.timeSlot || '99:99').localeCompare(b.timeSlot || '99:99'));
            const isToday = wd.id === todayMonIdx;
            const dayTotalMin = slots.reduce((sum, s) => sum + s.plannedMinutes, 0);
            const targetDateForDay = getNextDateKeyForWeekday(wd.id, todayKey);

            return (
              <div
                key={wd.id}
                className={`rounded-lg border p-3 flex flex-col justify-between gap-3 ${
                  isToday
                    ? 'border-blue-500/45 bg-blue-500/[0.05]'
                    : 'border-white/[0.07] bg-[#181a1f]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-1 pb-2 border-b border-white/[0.06]">
                    <div>
                      <div
                        className={`text-xs font-semibold ${
                          isToday ? 'text-blue-300' : 'text-white'
                        }`}
                      >
                        {wd.short} {isToday ? '· Hoje' : ''}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-500 tabular-nums">
                        {dayTotalMin > 0 ? `${dayTotalMin}m` : '—'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddSlot(wd.id)}
                      title={`Adicionar em ${wd.full}`}
                      className="w-6 h-6 rounded border border-white/[0.09] bg-[#202020] hover:bg-white/[0.08] text-slate-300 flex items-center justify-center"
                    >
                      <Plus size={12} />
                    </button>
                  </div>

                  {slots.length > 0 && (
                    <div className="space-y-2">
                      {slots.map((slot) => {
                        const isMatch =
                          highlightedDiscipline &&
                          slot.discipline.toLowerCase() ===
                            highlightedDiscipline.toLowerCase();
                        const SlotActIcon = ACTION_GAME_META[slot.actionType].Icon;

                        return (
                          <div
                            key={slot.id}
                            className={`rounded-md border p-2.5 space-y-1.5 ${
                              isMatch
                                ? 'border-emerald-500/50 bg-emerald-500/10'
                                : 'border-white/[0.07] bg-[#202020]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <DisciplineBadgeIcon
                                  discipline={slot.discipline}
                                  size={12}
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-white truncate">
                                    {slot.discipline}
                                  </div>
                                  {slot.topicHint && (
                                    <div className="text-[10.5px] text-slate-400 truncate">
                                      {slot.topicHint}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSlot(slot.id)}
                                title="Remover"
                                className="text-slate-500 hover:text-rose-300 shrink-0"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>

                            <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                              <span>
                                {slot.timeSlot ? `${slot.timeSlot} · ` : ''}
                                {slot.plannedMinutes}m
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <SlotActIcon
                                  size={10}
                                  className={ACTION_GAME_META[slot.actionType].colorCls}
                                />
                                <span>{ACTION_LABELS[slot.actionType]}</span>
                              </span>
                            </div>

                            <div className="flex items-center gap-1 pt-1 border-t border-white/[0.05]">
                              <button
                                type="button"
                                disabled={activeTimerRunning}
                                onClick={() =>
                                  onStartTimerFromCycleOrSchedule({
                                    cycleItemId: slot.cycleItemId ?? null,
                                    discipline: slot.discipline,
                                    subjectTitle:
                                      slot.topicHint || `${wd.short}: ${slot.discipline}`,
                                    actionType: slot.actionType,
                                    mode: 'countdown',
                                    targetMinutes: slot.plannedMinutes,
                                    pomodoroFocusMinutes: 25,
                                    pomodoroShortBreakMinutes: 5,
                                    pomodoroLongBreakMinutes: 15,
                                    pomodoroCyclesBeforeLongBreak: 4,
                                    soundEnabled: true,
                                    autoStartBreaks: true,
                                  })
                                }
                                title="Iniciar esta matéria no Cronômetro"
                                className="flex-1 h-6 rounded bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/30 text-[10.5px] text-blue-200 inline-flex items-center justify-center gap-1 disabled:opacity-35"
                              >
                                <Play size={10} />
                                <span>Timer</span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  onCreatePlanFromScheduleOrCycle({
                                    discipline: slot.discipline,
                                    title: slot.topicHint,
                                    actionType: slot.actionType,
                                    scheduledDate: targetDateForDay,
                                  })
                                }
                                title={`Programar no Plano de Estudos para ${wd.short}`}
                                className="flex-1 h-6 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[10.5px] text-slate-200 inline-flex items-center justify-center gap-1"
                              >
                                <NotebookPen size={10} className="text-amber-300" />
                                <span>No Plano</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
}
