'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  Edit3,
  History,
  ImagePlus,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  addDaysToDateKey,
  BOOK_COVER_STYLE_OPTIONS,
  DISCIPLINE_COLOR_OPTIONS,
  formatDateBrShort,
  formatDurationSeconds,
  getDisciplineColorMeta,
  getMoodMeta,
  getStudyBlockMeta,
  getStudyFocusMeta,
  STUDY_BLOCK_OPTIONS,
  STUDY_FOCUS_OPTIONS,
  STUDY_MOOD_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyBookCoverStyle,
  type StudyCycleRepeatMode,
  type StudyDiscipline,
  type StudyFocusLevel,
  type StudyMoodType,
  type StudyPlan,
  type StudyPlanOrganizationMode,
} from '@/types/studyPlanner';
import StudyDesk3DCarousel from './StudyDesk3DCarousel';

interface StudyBenchWorkspaceProps {
  disciplines: StudyDiscipline[];
  plans: StudyPlan[];
  activePlanId: string | null;
  activities: StudyActivityRecord[];
  onCreateDiscipline: (input: {
    name: string;
    color?: string;
    code?: string;
    coverStyle?: StudyBookCoverStyle;
    coverImageUrl?: string;
    hideCoverTitle?: boolean;
    subjects?: string[];
  }) => Promise<void>;
  onUpdateDiscipline: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onCreatePlan: (plan: Partial<StudyPlan>) => Promise<void>;
  onUpdatePlan: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onSetActivePlan: (planId: string | null) => Promise<void>;
  onAdvancePlanCycle: (planId: string) => Promise<void>;
  onStartNextPlanRound: (planId: string) => Promise<void>;
  onSaveActivity: (activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onOpenFullPlanner: () => void;
}

export default function StudyBenchWorkspace({
  disciplines,
  plans,
  activePlanId,
  activities,
  onCreateDiscipline,
  onUpdateDiscipline,
  onDeleteDiscipline,
  onCreatePlan,
  onUpdatePlan,
  onSetActivePlan,
  onSaveActivity,
  onDeleteActivity,
  onOpenFullPlanner,
}: StudyBenchWorkspaceProps) {
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string | null>(null);
  const [editingDisciplineOpen, setEditingDisciplineOpen] = useState(false);
  const [showArchivedList, setShowArchivedList] = useState(false);

  // Comparativo de desempenho por matéria (Gráfico Rosca Animado)
  const [chartMetric, setChartMetric] = useState<'time' | 'questions'>('time');
  const [filterCycleRound, setFilterCycleRound] = useState<string>('all');
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);

  // Cadastro rápido de disciplina / assunto / plano
  const [showNewDisc, setShowNewDisc] = useState(false);
  const [newDiscName, setNewDiscName] = useState('');
  const [newDiscCode, setNewDiscCode] = useState('');
  const [newDiscColor, setNewDiscColor] = useState('sky');
  const [newDiscCover, setNewDiscCover] = useState<StudyBookCoverStyle>('classic');
  const [newDiscCoverImageUrl, setNewDiscCoverImageUrl] = useState('');
  const [newDiscHideTitle, setNewDiscHideTitle] = useState(false);
  const [newSubjectInput, setNewSubjectInput] = useState('');

  const [showNewPlan, setShowNewPlan] = useState(false);
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanMode, setNewPlanMode] = useState<StudyPlanOrganizationMode>('cycle');
  const [newPlanRepeat, setNewPlanRepeat] = useState<StudyCycleRepeatMode>('auto_loop');
  const [newPlanCoverImageUrl, setNewPlanCoverImageUrl] = useState('');

  // Registro rápido de atividade na matéria selecionada
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [regSubject, setRegSubject] = useState('');
  const [regBlockType, setRegBlockType] = useState<StudyBlockType>('estudo');
  const [regMinutes, setRegMinutes] = useState('45');
  const [regQuestionsDone, setRegQuestionsDone] = useState('');
  const [regQuestionsCorrect, setRegQuestionsCorrect] = useState('');
  const [regMood, setRegMood] = useState<StudyMoodType>('disciplinado');
  const [regFocus, setRegFocus] = useState<StudyFocusLevel>(4);
  const [regActualDate, setRegActualDate] = useState(() => formatLocalDateKey(new Date()));
  const [regNotes, setRegNotes] = useState('');
  const [savingReg, setSavingReg] = useState(false);

  // Filtros do histórico (por padrão filtra pela matéria selecionada no carrossel)
  const [onlySelectedDiscipline, setOnlySelectedDiscipline] = useState(true);
  const [filterBlock, setFilterBlock] = useState<StudyBlockType | 'all'>('all');
  const [filterPeriod, setFilterPeriod] = useState<'all' | 'today' | '7d' | '30d'>('all');

  const resizeImageFileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 480;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(String(reader.result));
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = reject;
        img.src = String(reader.result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const archivedDisciplines = useMemo(
    () => disciplines.filter((d) => Boolean(d.archived)),
    [disciplines]
  );

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  const carouselDisciplines = useMemo(() => {
    if (activePlan && activePlan.disciplineIds.length > 0) {
      const idSet = new Set(activePlan.disciplineIds);
      const filtered = activeDisciplines.filter((d) => idSet.has(d.id));
      if (filtered.length > 0) return filtered;
    }
    return activeDisciplines;
  }, [activePlan, activeDisciplines]);

  useEffect(() => {
    if (carouselDisciplines.length === 0) {
      setSelectedDisciplineId(null);
      return;
    }
    if (!selectedDisciplineId || !carouselDisciplines.some((d) => d.id === selectedDisciplineId)) {
      setSelectedDisciplineId(carouselDisciplines[0].id);
    }
  }, [carouselDisciplines, selectedDisciplineId]);

  const selectedDiscipline = useMemo(
    () => carouselDisciplines.find((d) => d.id === selectedDisciplineId) ?? carouselDisciplines[0] ?? null,
    [carouselDisciplines, selectedDisciplineId]
  );

  const cycleCurrentDisciplineId = useMemo(() => {
    if (!activePlan || activePlan.organizationMode !== 'cycle' || activePlan.cycle.isRoundCompleted) {
      return null;
    }
    return activePlan.cycle.items[activePlan.cycle.currentIndex]?.disciplineId ?? null;
  }, [activePlan]);

  const handleCreateQuickDiscipline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDiscName.trim()) return;
    await onCreateDiscipline({
      name: newDiscName.trim(),
      code: newDiscCode.trim() || undefined,
      color: newDiscColor,
      coverStyle: newDiscCover,
      coverImageUrl: newDiscCoverImageUrl.trim() || undefined,
      hideCoverTitle: newDiscHideTitle,
    });
    setNewDiscName('');
    setNewDiscCode('');
    setNewDiscCoverImageUrl('');
    setNewDiscHideTitle(false);
    setShowNewDisc(false);
  };

  const handleAddSubjectToSelected = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscipline || !newSubjectInput.trim()) return;
    const next = Array.from(
      new Set([...(selectedDiscipline.subjects ?? []), newSubjectInput.trim()])
    );
    await onUpdateDiscipline(selectedDiscipline.id, { subjects: next });
    setNewSubjectInput('');
  };

  const handleCreateQuickPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlanName.trim()) return;
    const discIds = activeDisciplines.map((d) => d.id);
    await onCreatePlan({
      name: newPlanName.trim(),
      coverImageUrl: newPlanCoverImageUrl.trim() || undefined,
      organizationMode: newPlanMode,
      disciplineIds: discIds,
      cycle: {
        items: discIds.map((id, idx) => ({ id: `pcyc_${idx}_${Date.now()}`, disciplineId: id, order: idx })),
        currentIndex: 0,
        currentRound: 1,
        repeatMode: newPlanRepeat,
        isRoundCompleted: false,
      },
      schedule: [],
    });
    setNewPlanName('');
    setNewPlanCoverImageUrl('');
    setShowNewPlan(false);
  };

  const handleSaveManualActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscipline) return;
    const mins = Math.max(1, Math.round(Number(regMinutes) || 0));
    const nowIso = new Date().toISOString();
    const startIso = new Date(Date.now() - mins * 60000).toISOString();
    setSavingReg(true);
    try {
      await onSaveActivity({
        planId: activePlan?.id ?? null,
        disciplineId: selectedDiscipline.id,
        disciplineName: selectedDiscipline.name,
        subject: regSubject.trim() || 'Estudo geral',
        blockType: regBlockType,
        durationSeconds: mins * 60,
        pausedSeconds: 0,
        mood: regMood,
        focus: regFocus,
        plannedDate: null,
        actualDate: regActualDate || formatLocalDateKey(new Date()),
        startedAt: startIso,
        endedAt: nowIso,
        notes: regNotes.trim() || undefined,
        cycleRound: activePlan?.organizationMode === 'cycle' ? activePlan.cycle.currentRound : null,
        questionsDone: regQuestionsDone.trim()
          ? Math.max(0, Math.round(Number(regQuestionsDone) || 0))
          : undefined,
        questionsCorrect: regQuestionsCorrect.trim()
          ? Math.max(0, Math.round(Number(regQuestionsCorrect) || 0))
          : undefined,
      });
      setRegSubject('');
      setRegQuestionsDone('');
      setRegQuestionsCorrect('');
      setRegNotes('');
      setShowRegisterForm(false);
    } finally {
      setSavingReg(false);
    }
  };

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);

  const availableCycleRounds = useMemo(() => {
    const set = new Set<number>();
    for (const a of activities) {
      if (a.cycleRound && a.cycleRound > 0) set.add(a.cycleRound);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [activities]);

  const filteredActivities = useMemo(() => {
    const minDate =
      filterPeriod === 'today'
        ? todayKey
        : filterPeriod === '7d'
        ? addDaysToDateKey(todayKey, -6)
        : filterPeriod === '30d'
        ? addDaysToDateKey(todayKey, -29)
        : null;

    return activities.filter((a) => {
      if (onlySelectedDiscipline && selectedDiscipline && a.disciplineId !== selectedDiscipline.id) {
        return false;
      }
      if (filterBlock !== 'all' && a.blockType !== filterBlock) return false;
      if (minDate && a.actualDate < minDate) return false;
      if (filterCycleRound === 'active_plan' && activePlan && a.planId !== activePlan.id) {
        return false;
      }
      if (
        filterCycleRound.startsWith('round_') &&
        a.cycleRound !== Number(filterCycleRound.replace('round_', ''))
      ) {
        return false;
      }
      return true;
    });
  }, [
    activities,
    onlySelectedDiscipline,
    selectedDiscipline,
    filterBlock,
    filterPeriod,
    filterCycleRound,
    activePlan,
    todayKey,
  ]);

  const comparativeRows = useMemo(() => {
    const baseActivities = activities.filter((a) => {
      if (filterCycleRound === 'active_plan' && activePlan && a.planId !== activePlan.id) {
        return false;
      }
      if (
        filterCycleRound.startsWith('round_') &&
        a.cycleRound !== Number(filterCycleRound.replace('round_', ''))
      ) {
        return false;
      }
      return true;
    });

    const map = new Map<
      string,
      {
        id: string;
        name: string;
        color: string;
        seconds: number;
        questionsDone: number;
        questionsCorrect: number;
        sessions: number;
        focusSum: number;
      }
    >();

    for (const d of carouselDisciplines) {
      map.set(d.id, {
        id: d.id,
        name: d.name,
        color: d.color,
        seconds: 0,
        questionsDone: 0,
        questionsCorrect: 0,
        sessions: 0,
        focusSum: 0,
      });
    }

    for (const a of baseActivities) {
      const disc = disciplines.find((d) => d.id === a.disciplineId);
      const row = map.get(a.disciplineId) ?? {
        id: a.disciplineId,
        name: disc?.name ?? a.disciplineName,
        color: disc?.color ?? 'sky',
        seconds: 0,
        questionsDone: 0,
        questionsCorrect: 0,
        sessions: 0,
        focusSum: 0,
      };
      row.seconds += a.durationSeconds || 0;
      row.questionsDone += a.questionsDone || 0;
      row.questionsCorrect += a.questionsCorrect || 0;
      row.sessions += 1;
      row.focusSum += a.focus || 3;
      map.set(a.disciplineId, row);
    }

    return Array.from(map.values())
      .map((r) => ({
        ...r,
        avgFocus: r.sessions > 0 ? Number((r.focusSum / r.sessions).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.seconds - a.seconds);
  }, [activities, carouselDisciplines, disciplines, filterCycleRound, activePlan]);

  const donutData = useMemo(() => {
    const totalValue = comparativeRows.reduce(
      (acc, r) => acc + (chartMetric === 'time' ? r.seconds : r.questionsDone),
      0
    );
    const radius = 78;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    const segments = comparativeRows
      .filter((r) => (chartMetric === 'time' ? r.seconds > 0 : r.questionsDone > 0))
      .map((r) => {
        const val = chartMetric === 'time' ? r.seconds : r.questionsDone;
        const ratio = totalValue > 0 ? val / totalValue : 0;
        const dashLength = ratio * circumference;
        const dashOffset = -cumulative * circumference;
        cumulative += ratio;
        return {
          ...r,
          val,
          pct: Math.round(ratio * 100),
          dashLength,
          dashOffset,
          hex: getDisciplineColorMeta(r.color).hex,
        };
      });

    return { totalValue, radius, circumference, segments };
  }, [comparativeRows, chartMetric]);

  const weeklySummary = useMemo(() => {
    const allDays = new Set(activities.map((a) => a.actualDate));
    let streak = 0;
    let cursor = allDays.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
    while (allDays.has(cursor)) {
      streak += 1;
      cursor = addDaysToDateKey(cursor, -1);
    }

    const last7: { dateKey: string; minutes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dk = addDaysToDateKey(todayKey, -i);
      const sec = activities
        .filter((a) => a.actualDate === dk)
        .reduce((acc, a) => acc + (a.durationSeconds || 0), 0);
      last7.push({ dateKey: dk, minutes: Math.round(sec / 60) });
    }
    const totalAllSec = activities.reduce((acc, a) => acc + (a.durationSeconds || 0), 0);
    const totalAllQuestions = activities.reduce((acc, a) => acc + (a.questionsDone || 0), 0);
    return { streak, last7, totalAllSec, totalAllQuestions };
  }, [activities, todayKey]);

  const metrics = useMemo(() => {
    let totalSec = 0;
    let totalQuestions = 0;
    const uniqueDays = new Set<string>();
    const byBlock: Record<StudyBlockType, number> = {
      revisao: 0,
      estudo: 0,
      questoes: 0,
      retomada: 0,
    };

    for (const a of filteredActivities) {
      totalSec += a.durationSeconds || 0;
      totalQuestions += a.questionsDone || 0;
      uniqueDays.add(a.actualDate);
      byBlock[a.blockType] = (byBlock[a.blockType] || 0) + 1;
    }

    const cycleProgress =
      activePlan && activePlan.organizationMode === 'cycle' && activePlan.cycle.items.length > 0
        ? Math.round(
            ((activePlan.cycle.isRoundCompleted
              ? activePlan.cycle.items.length
              : activePlan.cycle.currentIndex) /
              activePlan.cycle.items.length) *
              100
          )
        : null;

    return {
      totalSec,
      totalQuestions,
      sessions: filteredActivities.length,
      frequencyDays: uniqueDays.size,
      byBlock,
      cycleProgress,
    };
  }, [filteredActivities, activePlan]);

  const focusedSegment = useMemo(
    () =>
      donutData.segments.find((s) => s.id === (hoveredSliceId ?? selectedDiscipline?.id)) ?? null,
    [donutData.segments, hoveredSliceId, selectedDiscipline?.id]
  );

  // Painel à direita do carrossel: Desempenho Comparativo (Gráfico Rosca Animado)
  const comparativeDonutPanel = (
    <section className="rounded-2xl bg-[#131a29] border border-white/[0.08] p-4 flex flex-col justify-between h-full min-h-[380px] sm:min-h-[430px] gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={14} className="text-sky-400" />
          <h3 className="text-xs font-semibold text-white">Desempenho Comparativo</h3>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={filterCycleRound}
            onChange={(e) => setFilterCycleRound(e.target.value)}
            className="rounded-md bg-[#0c1322] border border-white/[0.1] px-2 py-1 text-[11px] text-slate-200 focus:outline-none max-w-[130px]"
          >
            <option value="all">Todos ciclos</option>
            {activePlan && <option value="active_plan">Plano ativo</option>}
            {availableCycleRounds.map((r) => (
              <option key={r} value={`round_${r}`}>
                Volta {r}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-md bg-[#0c1322] border border-white/[0.1] p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setChartMetric('time')}
              className={`px-2 py-0.5 rounded transition-colors ${
                chartMetric === 'time' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Tempo
            </button>
            <button
              type="button"
              onClick={() => setChartMetric('questions')}
              className={`px-2 py-0.5 rounded transition-colors ${
                chartMetric === 'questions'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Questões
            </button>
          </div>
        </div>
      </div>

      {donutData.segments.length === 0 ? (
        <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-white/[0.1] p-4 text-center text-xs text-slate-400">
          Registre atividades para ver a relação de desempenho entre todas as matérias.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center rounded-xl bg-[#0c1322]/75 border border-white/[0.06] px-2.5 py-2">
            <div>
              <span className="block text-[10px] text-slate-400">Tempo</span>
              <span className="text-xs font-mono font-bold text-white">
                {formatDurationSeconds(weeklySummary.totalAllSec)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-400">Questões</span>
              <span className="text-xs font-mono font-bold text-emerald-300">
                {weeklySummary.totalAllQuestions}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-400">Sequência</span>
              <span className="text-xs font-mono font-bold text-amber-300">
                {weeklySummary.streak} {weeklySummary.streak === 1 ? 'dia' : 'dias'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-center py-0.5">
            <div className="relative w-44 h-44 flex items-center justify-center group">
              <svg
                viewBox="0 0 200 200"
                className="w-full h-full animate-[spin_28s_linear_infinite] group-hover:[animation-play-state:paused]"
              >
                <circle
                  cx="100"
                  cy="100"
                  r={donutData.radius}
                  fill="transparent"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="26"
                />
                {donutData.segments.map((seg) => {
                  const isActive =
                    seg.id === hoveredSliceId || seg.id === selectedDiscipline?.id;
                  return (
                    <circle
                      key={seg.id}
                      cx="100"
                      cy="100"
                      r={donutData.radius}
                      fill="transparent"
                      stroke={seg.hex}
                      strokeWidth={isActive ? '31' : '26'}
                      strokeDasharray={`${seg.dashLength} ${donutData.circumference}`}
                      strokeDashoffset={seg.dashOffset}
                      className="cursor-pointer transition-all duration-300"
                      onMouseEnter={() => setHoveredSliceId(seg.id)}
                      onMouseLeave={() => setHoveredSliceId(null)}
                      onClick={() => setSelectedDisciplineId(seg.id)}
                    />
                  );
                })}
              </svg>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-5">
                {focusedSegment ? (
                  <>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 truncate max-w-[96px]">
                      {focusedSegment.name}
                    </span>
                    <span className="text-base font-bold text-white font-mono">
                      {chartMetric === 'time'
                        ? formatDurationSeconds(focusedSegment.seconds)
                        : `${focusedSegment.questionsDone} q`}
                    </span>
                    <span className="text-[11px] font-semibold text-sky-300">
                      {focusedSegment.pct}%
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">
                      {chartMetric === 'time' ? 'Tempo total' : 'Questões'}
                    </span>
                    <span className="text-base font-bold text-white font-mono">
                      {chartMetric === 'time'
                        ? formatDurationSeconds(donutData.totalValue)
                        : donutData.totalValue}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {donutData.segments.length} matérias
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-1 max-h-28">
            {donutData.segments.map((seg) => {
              const isSelected = seg.id === selectedDiscipline?.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  onMouseEnter={() => setHoveredSliceId(seg.id)}
                  onMouseLeave={() => setHoveredSliceId(null)}
                  onClick={() => setSelectedDisciplineId(seg.id)}
                  className={`w-full text-left rounded-lg px-2.5 py-1.5 border text-[11px] flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-white/[0.07] border-sky-500/50'
                      : 'bg-[#0c1322]/70 border-white/[0.05] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.hex }}
                    />
                    <span className="font-medium text-white truncate">{seg.name}</span>
                    <span className="font-semibold text-sky-300 shrink-0">{seg.pct}%</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-slate-200">
                      {formatDurationSeconds(seg.seconds)}
                    </span>
                    <span className="text-indigo-300">{seg.questionsDone}q</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mini evolução dos últimos 7 dias */}
          <div className="pt-1 border-t border-white/[0.06] flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400 shrink-0">Últimos 7 dias</span>
            <svg viewBox="0 0 140 24" className="w-36 h-6 overflow-visible">
              {(() => {
                const maxM = Math.max(10, ...weeklySummary.last7.map((d) => d.minutes));
                const pts = weeklySummary.last7
                  .map((d, idx) => {
                    const x = idx * 22 + 4;
                    const y = 20 - Math.round((d.minutes / maxM) * 16);
                    return `${x},${y}`;
                  })
                  .join(' ');
                return (
                  <>
                    <polyline
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={pts}
                    />
                    {weeklySummary.last7.map((d, idx) => {
                      const x = idx * 22 + 4;
                      const y = 20 - Math.round((d.minutes / maxM) * 16);
                      return <circle key={d.dateKey} cx={x} cy={y} r="2.2" fill="#7dd3fc" />;
                    })}
                  </>
                );
              })()}
            </svg>
          </div>
        </>
      )}
    </section>
  );

  return (
    <div className="space-y-5">
      {/* ── BARRA SUPERIOR: PLANO ATIVO + AÇÕES RÁPIDAS + ARQUIVADAS ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#131a29] border border-white/[0.08] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {activePlan?.coverImageUrl && (
            <img
              src={activePlan.coverImageUrl}
              alt={activePlan.name}
              className="w-8 h-8 rounded-lg object-cover border border-white/[0.15]"
            />
          )}
          <span className="text-xs text-slate-400">Plano na bancada:</span>
          <select
            value={activePlan?.id ?? ''}
            onChange={(e) => onSetActivePlan(e.target.value || null)}
            className="rounded-lg bg-[#0c1322] border border-white/[0.1] px-3 py-1.5 text-xs text-white focus:outline-none"
          >
            {plans.length === 0 ? (
              <option value="">Todas as disciplinas ({activeDisciplines.length})</option>
            ) : (
              plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.organizationMode === 'cycle' ? 'Ciclo' : 'Cronograma'})
                </option>
              ))
            )}
          </select>
          {activePlan && (
            <label className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer">
              <ImagePlus size={12} />
              <span>Capa do plano</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const dataUrl = await resizeImageFileToDataUrl(file);
                  await onUpdatePlan(activePlan.id, { coverImageUrl: dataUrl });
                }}
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => setShowNewPlan((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs text-slate-200 inline-flex items-center gap-1"
          >
            <Plus size={12} />
            Plano
          </button>
          <button
            type="button"
            onClick={() => setShowNewDisc((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-xs text-slate-200 inline-flex items-center gap-1"
          >
            <Plus size={12} />
            Disciplina
          </button>
          {selectedDiscipline && (
            <button
              type="button"
              onClick={() => setEditingDisciplineOpen((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1.5 transition-colors ${
                editingDisciplineOpen
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-slate-200'
              }`}
            >
              <Edit3 size={12} />
              Editar matéria
            </button>
          )}
          {archivedDisciplines.length > 0 && (
            <button
              type="button"
              onClick={() => setShowArchivedList((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1.5 transition-colors ${
                showArchivedList
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                  : 'border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-amber-300'
              }`}
            >
              <Archive size={12} />
              Arquivadas ({archivedDisciplines.length})
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenFullPlanner}
          className="text-xs text-sky-300 hover:text-sky-200 inline-flex items-center gap-1.5"
        >
          <Layers size={13} />
          Gerenciar planos completos
        </button>
      </div>

      {/* Painel de disciplinas arquivadas para desarquivar */}
      {showArchivedList && archivedDisciplines.length > 0 && (
        <section className="rounded-xl bg-[#131a29] border border-amber-500/35 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
              <Archive size={13} />
              Disciplinas Arquivadas
            </h4>
            <button
              type="button"
              onClick={() => setShowArchivedList(false)}
              className="text-slate-400 hover:text-white"
            >
              <X size={14} />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {archivedDisciplines.map((d) => (
              <div
                key={d.id}
                className="rounded-lg bg-[#0c1322] border border-white/[0.08] px-3 py-1.5 flex items-center gap-2.5 text-xs"
              >
                <span className="text-slate-200">{d.name}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateDiscipline(d.id, { archived: false });
                    if (archivedDisciplines.length <= 1) setShowArchivedList(false);
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-[11px] text-emerald-200 inline-flex items-center gap-1"
                >
                  <RotateCcw size={11} />
                  Desarquivar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Formulário rápido: Nova Disciplina */}
      {showNewDisc && (
        <form
          onSubmit={handleCreateQuickDiscipline}
          className="rounded-xl bg-[#131a29] border border-sky-500/30 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-4">
            <label className="block text-[11px] text-slate-400 mb-1">Nome da disciplina</label>
            <input
              type="text"
              value={newDiscName}
              onChange={(e) => setNewDiscName(e.target.value)}
              placeholder="Ex: Conhecimentos Bancários"
              className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-3 py-1.5 text-xs text-white focus:outline-none"
              autoFocus
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Código</label>
            <input
              type="text"
              value={newDiscCode}
              onChange={(e) => setNewDiscCode(e.target.value)}
              placeholder="Ex: CB"
              className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-3 py-1.5 text-xs text-white uppercase focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Capa</label>
            <select
              value={newDiscCover}
              onChange={(e) => setNewDiscCover(e.target.value as StudyBookCoverStyle)}
              className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {BOOK_COVER_STYLE_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Cor</label>
            <div className="flex flex-wrap gap-1.5 py-1">
              {DISCIPLINE_COLOR_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setNewDiscColor(c.id)}
                  className={`w-4 h-4 rounded-full ${c.dotCls} ${
                    newDiscColor === c.id ? 'ring-2 ring-white scale-110' : 'opacity-60'
                  }`}
                  title={c.label}
                />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
            >
              Criar
            </button>
            <button
              type="button"
              onClick={() => setShowNewDisc(false)}
              className="px-2 py-1.5 text-xs text-slate-400 hover:text-white"
            >
              Fechar
            </button>
          </div>
          <div className="sm:col-span-12 flex flex-wrap items-center gap-3 pt-1 border-t border-white/[0.06]">
            <label className="px-2.5 py-1 rounded-lg border border-white/[0.1] bg-[#0c1322] hover:bg-white/[0.05] text-[11px] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
              <ImagePlus size={12} />
              <span>Enviar imagem da capa</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setNewDiscCoverImageUrl(await resizeImageFileToDataUrl(file));
                }}
              />
            </label>
            <input
              type="url"
              value={newDiscCoverImageUrl}
              onChange={(e) => setNewDiscCoverImageUrl(e.target.value)}
              placeholder="Ou cole a URL da imagem de capa..."
              className="flex-1 min-w-[200px] rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1 text-[11px] text-white focus:outline-none"
            />
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newDiscHideTitle}
                onChange={(e) => setNewDiscHideTitle(e.target.checked)}
                className="rounded border-white/20 bg-[#0c1322] text-blue-600 focus:ring-0"
              />
              <span>Ocultar nome na capa</span>
            </label>
          </div>
        </form>
      )}

      {/* Formulário rápido: Novo Plano */}
      {showNewPlan && (
        <form
          onSubmit={handleCreateQuickPlan}
          className="rounded-xl bg-[#131a29] border border-emerald-500/30 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-5">
            <label className="block text-[11px] text-slate-400 mb-1">Nome do plano</label>
            <input
              type="text"
              value={newPlanName}
              onChange={(e) => setNewPlanName(e.target.value)}
              placeholder="Ex: Plano Banco do Brasil"
              className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-3 py-1.5 text-xs text-white focus:outline-none"
              autoFocus
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] text-slate-400 mb-1">Organização</label>
            <select
              value={newPlanMode}
              onChange={(e) => setNewPlanMode(e.target.value as StudyPlanOrganizationMode)}
              className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="cycle">Ciclo de Estudos</option>
              <option value="schedule">Cronograma</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Fim do ciclo</label>
            <select
              value={newPlanRepeat}
              onChange={(e) => setNewPlanRepeat(e.target.value as StudyCycleRepeatMode)}
              className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="auto_loop">Repetir</option>
              <option value="stop_at_end">Parar</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white"
            >
              Criar
            </button>
            <button
              type="button"
              onClick={() => setShowNewPlan(false)}
              className="px-2 py-1.5 text-xs text-slate-400 hover:text-white"
            >
              Fechar
            </button>
          </div>
          <div className="sm:col-span-12 flex flex-wrap items-center gap-2 pt-1 border-t border-white/[0.06]">
            <label className="px-2.5 py-1 rounded-lg border border-white/[0.1] bg-[#0c1322] hover:bg-white/[0.05] text-[11px] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
              <ImagePlus size={12} />
              <span>Imagem de capa do plano</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setNewPlanCoverImageUrl(await resizeImageFileToDataUrl(file));
                }}
              />
            </label>
            <input
              type="url"
              value={newPlanCoverImageUrl}
              onChange={(e) => setNewPlanCoverImageUrl(e.target.value)}
              placeholder="Ou cole a URL da imagem do plano..."
              className="flex-1 min-w-[200px] rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1 text-[11px] text-white focus:outline-none"
            />
          </div>
        </form>
      )}

      {/* ── MODAL/PAINEL DE EDIÇÃO DA MATÉRIA (SÓ APARECE AO CLICAR EM EDITAR MATÉRIA) ── */}
      {editingDisciplineOpen && selectedDiscipline && (
        <section className="rounded-xl bg-[#131a29] border border-blue-500/40 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
            <div className="flex items-center gap-2">
              <Edit3 size={14} className="text-sky-400" />
              <h3 className="text-sm font-semibold text-white">
                Editar matéria: {selectedDiscipline.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setEditingDisciplineOpen(false)}
              className="p-1 rounded text-slate-400 hover:text-white"
              title="Fechar edição"
            >
              <X size={15} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Capa</label>
                  <select
                    value={selectedDiscipline.coverStyle ?? 'classic'}
                    onChange={(e) =>
                      onUpdateDiscipline(selectedDiscipline.id, {
                        coverStyle: e.target.value as StudyBookCoverStyle,
                      })
                    }
                    className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                  >
                    {BOOK_COVER_STYLE_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Cor do livro</label>
                  <div className="flex flex-wrap gap-1.5 py-1.5">
                    {DISCIPLINE_COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          onUpdateDiscipline(selectedDiscipline.id, { color: c.id })
                        }
                        className={`w-4 h-4 rounded-full ${c.dotCls} ${
                          selectedDiscipline.color === c.id
                            ? 'ring-2 ring-white scale-110'
                            : 'opacity-60'
                        }`}
                        title={c.label}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-[#0c1322] hover:bg-white/[0.05] text-[11px] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
                    <ImagePlus size={12} />
                    <span>Enviar imagem na capa</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const dataUrl = await resizeImageFileToDataUrl(file);
                        await onUpdateDiscipline(selectedDiscipline.id, { coverImageUrl: dataUrl });
                      }}
                    />
                  </label>
                  {selectedDiscipline.coverImageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDiscipline(selectedDiscipline.id, { coverImageUrl: '' })
                      }
                      className="text-[11px] text-rose-300 hover:text-rose-200"
                    >
                      Remover imagem
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={
                    selectedDiscipline.coverImageUrl?.startsWith('data:')
                      ? ''
                      : selectedDiscipline.coverImageUrl ?? ''
                  }
                  onChange={(e) =>
                    onUpdateDiscipline(selectedDiscipline.id, {
                      coverImageUrl: e.target.value,
                    })
                  }
                  placeholder="Ou cole a URL da imagem para atualizar a capa..."
                  className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedDiscipline.hideCoverTitle)}
                    onChange={(e) =>
                      onUpdateDiscipline(selectedDiscipline.id, {
                        hideCoverTitle: e.target.checked,
                      })
                    }
                    className="rounded border-white/20 bg-[#0c1322] text-blue-600 focus:ring-0"
                  />
                  <span>Ocultar nome da matéria na capa</span>
                </label>
              </div>
            </div>

            <div className="space-y-3">
              <form onSubmit={handleAddSubjectToSelected} className="flex gap-2">
                <input
                  type="text"
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  placeholder="Novo assunto da disciplina..."
                  className="flex-1 min-w-0 rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                >
                  Incluir
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {(selectedDiscipline.subjects ?? []).map((sub) => (
                  <span
                    key={sub}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0c1322] border border-white/[0.08] text-[11px] text-slate-300"
                  >
                    {sub}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDiscipline(selectedDiscipline.id, {
                          subjects: (selectedDiscipline.subjects ?? []).filter((s) => s !== sub),
                        })
                      }
                      className="text-slate-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateDiscipline(selectedDiscipline.id, { archived: true });
                    setEditingDisciplineOpen(false);
                  }}
                  className="text-xs text-slate-400 hover:text-amber-300 inline-flex items-center gap-1"
                >
                  <Archive size={12} />
                  Arquivar disciplina
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteDiscipline(selectedDiscipline.id);
                    setEditingDisciplineOpen(false);
                  }}
                  className="text-xs text-slate-400 hover:text-rose-400 inline-flex items-center gap-1"
                >
                  <Trash2 size={12} />
                  Excluir
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── BANCADA COM CARROSSEL + DESEMPENHO COMPARATIVO À DIREITA ── */}
      <StudyDesk3DCarousel
        disciplines={carouselDisciplines}
        selectedDisciplineId={selectedDiscipline?.id ?? null}
        onSelectDiscipline={(id) => setSelectedDisciplineId(id)}
        cycleCurrentDisciplineId={cycleCurrentDisciplineId}
        rightPanel={comparativeDonutPanel}
      />

      {/* ── LINHA INFERIOR: HISTÓRICO RECENTE (7 COLS) + RESUMO GERAL (5 COLS) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section className="lg:col-span-7 rounded-2xl bg-[#131a29] border border-white/[0.08] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <History size={15} className="text-amber-300" />
            <h3 className="text-sm font-semibold text-white">
              Registro & Histórico
              {onlySelectedDiscipline && selectedDiscipline
                ? ` — ${selectedDiscipline.name}`
                : ' (Todas as matérias)'}
            </h3>
            {selectedDiscipline && (
              <button
                type="button"
                onClick={() => setShowRegisterForm((v) => !v)}
                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white inline-flex items-center gap-1"
              >
                <Plus size={12} />
                Registrar atividade
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <span>
              Total: <strong className="text-white">{formatDurationSeconds(metrics.totalSec)}</strong>
            </span>
            <span>·</span>
            <span>
              Questões: <strong className="text-indigo-300">{metrics.totalQuestions}</strong>
            </span>
            <span>·</span>
            <span>
              Sessões: <strong className="text-white">{metrics.sessions}</strong>
            </span>
            <span>·</span>
            <span>
              Frequência: <strong className="text-white">{metrics.frequencyDays} dias</strong>
            </span>
            {metrics.cycleProgress !== null && (
              <>
                <span>·</span>
                <span>
                  Ciclo: <strong className="text-emerald-300">{metrics.cycleProgress}%</strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Formulário de registro rápido vinculado à matéria selecionada */}
        {showRegisterForm && selectedDiscipline && (
          <form
            onSubmit={handleSaveManualActivity}
            className="rounded-xl bg-[#0c1322] border border-emerald-500/35 p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-slate-400 mb-1">Assunto</label>
                <input
                  type="text"
                  value={regSubject}
                  onChange={(e) => setRegSubject(e.target.value)}
                  placeholder="Ex: Crase, Copom..."
                  className="w-full rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Bloco</label>
                <select
                  value={regBlockType}
                  onChange={(e) => setRegBlockType(e.target.value as StudyBlockType)}
                  className="w-full rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  {STUDY_BLOCK_OPTIONS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Minutos</label>
                <input
                  type="number"
                  min={1}
                  value={regMinutes}
                  onChange={(e) => setRegMinutes(e.target.value)}
                  className="w-full rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Data realizada</label>
                <input
                  type="date"
                  value={regActualDate}
                  onChange={(e) => setRegActualDate(e.target.value)}
                  className="w-full rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Questões</label>
                <input
                  type="number"
                  min={0}
                  value={regQuestionsDone}
                  onChange={(e) => setRegQuestionsDone(e.target.value)}
                  placeholder="Ex: 20"
                  className="w-full rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Acertos</label>
                <input
                  type="number"
                  min={0}
                  value={regQuestionsCorrect}
                  onChange={(e) => setRegQuestionsCorrect(e.target.value)}
                  placeholder="Ex: 16"
                  className="w-full rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">Humor</label>
                <select
                  value={regMood}
                  onChange={(e) => setRegMood(e.target.value as StudyMoodType)}
                  className="w-full rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                >
                  {STUDY_MOOD_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] text-slate-400 mb-1">Foco (1 a 5)</label>
                <div className="grid grid-cols-5 gap-1">
                  {STUDY_FOCUS_OPTIONS.map((f) => (
                    <button
                      key={f.level}
                      type="button"
                      onClick={() => setRegFocus(f.level)}
                      className={`py-1.5 rounded text-xs font-semibold border ${
                        regFocus === f.level
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/[0.08] bg-[#131a29] text-slate-400'
                      }`}
                    >
                      {f.level}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={regNotes}
                onChange={(e) => setRegNotes(e.target.value)}
                placeholder="Observações (opcional)..."
                className="flex-1 rounded-lg bg-[#131a29] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowRegisterForm(false)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingReg}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <Save size={13} />
                {savingReg ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] border-y border-white/[0.06] py-2.5">
          {STUDY_BLOCK_OPTIONS.map((b) => (
            <span key={b.id} className={`px-2 py-0.5 rounded border ${b.badgeCls}`}>
              {b.label}: {metrics.byBlock[b.id] || 0}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setOnlySelectedDiscipline((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs text-left transition-colors ${
              onlySelectedDiscipline
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                : 'border-white/[0.1] bg-[#0c1322] text-slate-300'
            }`}
          >
            {onlySelectedDiscipline && selectedDiscipline
              ? `Filtrando: ${selectedDiscipline.name}`
              : 'Mostrando todas as matérias'}
          </button>

          <select
            value={filterPeriod}
            onChange={(e) => setFilterPeriod(e.target.value as 'all' | 'today' | '7d' | '30d')}
            className="rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">Todo o período</option>
            <option value="today">Hoje</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
          </select>

          <select
            value={filterBlock}
            onChange={(e) => setFilterBlock(e.target.value as StudyBlockType | 'all')}
            className="rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">Todos os blocos</option>
            {STUDY_BLOCK_OPTIONS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>

        {filteredActivities.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            Nenhuma atividade registrada para esta seleção.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-2 pr-3 font-medium">Data</th>
                  <th className="py-2 pr-3 font-medium">Disciplina</th>
                  <th className="py-2 pr-3 font-medium">Assunto</th>
                  <th className="py-2 pr-3 font-medium">Bloco</th>
                  <th className="py-2 pr-3 font-medium">Duração</th>
                  <th className="py-2 pr-3 font-medium">Questões</th>
                  <th className="py-2 pr-3 font-medium">Humor</th>
                  <th className="py-2 pr-3 font-medium">Foco</th>
                  <th className="py-2 text-right font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredActivities.map((act) => {
                  const disc = disciplines.find((d) => d.id === act.disciplineId);
                  const colorMeta = getDisciplineColorMeta(disc?.color);
                  const blockMeta = getStudyBlockMeta(act.blockType);
                  const moodMeta = getMoodMeta(act.mood);
                  const focusMeta = getStudyFocusMeta(act.focus);
                  return (
                    <tr key={act.id} className="hover:bg-white/[0.02]">
                      <td className="py-2 pr-3 text-slate-300">
                        {formatDateBrShort(act.actualDate)}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="inline-flex items-center gap-1.5 font-medium text-white">
                          <span className={`w-2 h-2 rounded-full ${colorMeta.dotCls}`} />
                          {disc?.name ?? act.disciplineName}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-300">{act.subject}</td>
                      <td className="py-2 pr-3">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] ${blockMeta.badgeCls}`}>
                          {blockMeta.label}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono text-white">
                        {formatDurationSeconds(act.durationSeconds)}
                      </td>
                      <td className="py-2 pr-3 text-indigo-300">
                        {act.questionsDone !== undefined
                          ? `${act.questionsDone}${
                              act.questionsCorrect !== undefined
                                ? ` (${act.questionsCorrect} ✓)`
                                : ''
                            }`
                          : '—'}
                      </td>
                      <td className={`py-2 pr-3 ${moodMeta.textCls}`}>{moodMeta.label}</td>
                      <td className="py-2 pr-3">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] ${focusMeta.badgeCls}`}>
                          {focusMeta.shortLabel}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteActivity(act.id)}
                          className="p-1 text-slate-500 hover:text-rose-400"
                          title="Excluir registro"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

        {/* RESUMO GERAL + DISTRIBUIÇÃO DOS BLOCOS (5 COLS) */}
        <section className="lg:col-span-5 rounded-2xl bg-[#131a29] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-2">
            <BarChart3 size={15} className="text-amber-300" />
            <h3 className="text-sm font-semibold text-white">Resumo Geral</h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#0c1322] border border-white/[0.06] p-3 text-center">
              <span className="block text-lg font-bold text-white">{activeDisciplines.length}</span>
              <span className="text-[11px] text-slate-400">Disciplinas</span>
            </div>
            <div className="rounded-xl bg-[#0c1322] border border-white/[0.06] p-3 text-center">
              <span className="block text-lg font-bold text-purple-300">{plans.length}</span>
              <span className="text-[11px] text-slate-400">Planos</span>
            </div>
            <div className="rounded-xl bg-[#0c1322] border border-white/[0.06] p-3 text-center">
              <span className="block text-lg font-bold text-emerald-300">{activities.length}</span>
              <span className="text-[11px] text-slate-400">Sessões</span>
            </div>
            <div className="rounded-xl bg-[#0c1322] border border-white/[0.06] p-3 text-center">
              <span className="block text-lg font-bold text-amber-300">
                {metrics.cycleProgress !== null ? `${metrics.cycleProgress}%` : '—'}
              </span>
              <span className="text-[11px] text-slate-400">Conclusão</span>
            </div>
          </div>

          {/* Distribuição dos Blocos */}
          <div className="rounded-xl bg-[#0c1322] border border-white/[0.06] p-3.5 space-y-2.5">
            <span className="block text-xs font-medium text-slate-300">
              Distribuição dos Blocos
            </span>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {STUDY_BLOCK_OPTIONS.map((b) => {
                const count = metrics.byBlock[b.id] || 0;
                const pct =
                  metrics.sessions > 0 ? Math.round((count / metrics.sessions) * 100) : 0;
                return (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-lg bg-[#131a29] px-2.5 py-1.5 border border-white/[0.05]"
                  >
                    <span className="text-slate-300">{b.label}</span>
                    <span className="font-mono font-semibold text-white">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
