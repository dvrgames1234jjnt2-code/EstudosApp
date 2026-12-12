'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  Edit3,
  History,
  ImagePlus,
  Layers,
  Play,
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
  findDisciplineUsingColor,
  formatDateBrShort,
  formatDurationSeconds,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  getMoodMeta,
  getNextAvailableDisciplineColor,
  getStudyBlockMeta,
  STUDY_BLOCK_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyBookCoverStyle,
  type StudyDiscipline,
  type StudyPlan,
} from '@/types/studyPlanner';
import StudyActivityFormModal from './StudyActivityFormModal';
import StudyDesk3DCarousel from './StudyDesk3DCarousel';

interface StudyBenchWorkspaceProps {
  disciplines: StudyDiscipline[];
  plans?: StudyPlan[];
  activePlanId?: string | null;
  activities: StudyActivityRecord[];
  onCreateDiscipline: (input: {
    name: string;
    color?: string;
    code?: string;
    coverStyle?: StudyBookCoverStyle;
    coverImageUrl?: string;
    hideCoverTitle?: boolean;
    subjects?: string[];
    planId?: string | null;
  }) => Promise<StudyDiscipline | void>;
  onUpdateDiscipline: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onCreatePlan?: (plan: Partial<StudyPlan>) => Promise<void>;
  onUpdatePlan?: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onSetActivePlan?: (planId: string | null) => Promise<void>;
  onAdvancePlanCycle?: (planId: string) => Promise<void>;
  onStartNextPlanRound?: (planId: string) => Promise<void>;
  onSaveActivity: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => Promise<StudyActivityRecord | void>;
  onUpdateActivity?: (activityId: string, patch: Partial<StudyActivityRecord>) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  activeTimerActivityId?: string | null;
  onStartTimerForActivity?: (activity: StudyActivityRecord) => void;
  onImportBankDisciplines?: () => Promise<number>;
  onOpenFullPlanner: () => void;
}

export default function StudyBenchWorkspace({
  disciplines,
  activities,
  onCreateDiscipline,
  onUpdateDiscipline,
  onDeleteDiscipline,
  onSaveActivity,
  onUpdateActivity,
  onDeleteActivity,
  activeTimerActivityId,
  onStartTimerForActivity,
  onImportBankDisciplines,
  onOpenFullPlanner,
}: StudyBenchWorkspaceProps) {
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string | null>(null);
  const [editingDisciplineOpen, setEditingDisciplineOpen] = useState(false);
  const [showArchivedList, setShowArchivedList] = useState(false);
  const [importingBank, setImportingBank] = useState(false);

  // Comparativo de desempenho por matéria (Gráfico Rosca Animado)
  const [chartMetric, setChartMetric] = useState<'time' | 'questions'>('time');
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);

  // Cadastro rápido de disciplina / assunto
  const [showNewDisc, setShowNewDisc] = useState(false);
  const [newDiscName, setNewDiscName] = useState('');
  const [newDiscCode, setNewDiscCode] = useState('');
  const [newDiscColor, setNewDiscColor] = useState('sky');
  const [newDiscCover, setNewDiscCover] = useState<StudyBookCoverStyle>('classic');
  const [newDiscCoverImageUrl, setNewDiscCoverImageUrl] = useState('');
  const [newDiscHideTitle, setNewDiscHideTitle] = useState(false);
  const [discBusy, setDiscBusy] = useState(false);
  const [discError, setDiscError] = useState<string | null>(null);
  const [newSubjectInput, setNewSubjectInput] = useState('');

  // Rascunhos do painel Editar Matéria
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editCoverStyle, setEditCoverStyle] = useState<StudyBookCoverStyle>('classic');
  const [editColor, setEditColor] = useState('sky');
  const [editCoverImageUrl, setEditCoverImageUrl] = useState('');
  const [editHideCoverTitle, setEditHideCoverTitle] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Modal melhorado de registro/programação/edição de atividade
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [activityModalMode, setActivityModalMode] = useState<'completed' | 'planned'>('completed');
  const [editingActivity, setEditingActivity] = useState<StudyActivityRecord | null>(null);

  // Filtros do histórico (por padrão filtra pela matéria selecionada no carrossel)
  const [onlySelectedDiscipline, setOnlySelectedDiscipline] = useState(true);
  const [benchListFilter, setBenchListFilter] = useState<'all' | 'planned' | 'completed'>('all');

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

  const carouselDisciplines = activeDisciplines;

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

  useEffect(() => {
    if (!selectedDiscipline) return;
    setEditName(selectedDiscipline.name);
    setEditCode(selectedDiscipline.code ?? '');
    setEditCoverStyle(selectedDiscipline.coverStyle ?? 'classic');
    setEditColor(selectedDiscipline.color ?? 'sky');
    setEditCoverImageUrl(selectedDiscipline.coverImageUrl ?? '');
    setEditHideCoverTitle(Boolean(selectedDiscipline.hideCoverTitle));
    setEditError(null);
  }, [selectedDiscipline?.id, editingDisciplineOpen]);

  const resolvedNewDiscColor = useMemo(() => {
    if (!findDisciplineUsingColor(newDiscColor, activeDisciplines)) {
      return newDiscColor;
    }
    return getNextAvailableDisciplineColor(activeDisciplines);
  }, [newDiscColor, activeDisciplines]);

  const handleCreateQuickDiscipline = async (e: React.FormEvent) => {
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
      const created = await onCreateDiscipline({
        name: trimmed,
        code: newDiscCode.trim() || undefined,
        color: resolvedNewDiscColor,
        coverStyle: newDiscCover,
        coverImageUrl: newDiscCoverImageUrl.trim() || undefined,
        hideCoverTitle: newDiscHideTitle,
        planId: null,
      });
      if (created?.id) {
        setSelectedDisciplineId(created.id);
      }
      setNewDiscName('');
      setNewDiscCode('');
      setNewDiscCoverImageUrl('');
      setNewDiscHideTitle(false);
      setShowNewDisc(false);
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao criar disciplina.');
    } finally {
      setDiscBusy(false);
    }
  };

  const handleSaveDisciplineEdits = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedDiscipline) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError('O nome da matéria não pode ficar vazio.');
      return;
    }
    const colorConflict = findDisciplineUsingColor(
      editColor,
      activeDisciplines,
      selectedDiscipline.id
    );
    if (colorConflict) {
      const colorLabel = getDisciplineColorMeta(editColor).label;
      setEditError(`A cor "${colorLabel}" já está em uso por "${colorConflict.name}". Escolha outra cor.`);
      return;
    }
    setEditBusy(true);
    setEditError(null);
    try {
      await onUpdateDiscipline(selectedDiscipline.id, {
        name: trimmedName,
        code: editCode.trim(),
        coverStyle: editCoverStyle,
        color: editColor,
        coverImageUrl: editCoverImageUrl.trim(),
        hideCoverTitle: editHideCoverTitle,
      });
      setEditingDisciplineOpen(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao atualizar matéria.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleAddSubjectToSelected = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscipline || !newSubjectInput.trim()) return;
    setEditError(null);
    setEditBusy(true);
    try {
      const next = Array.from(
        new Set([...(selectedDiscipline.subjects ?? []), newSubjectInput.trim()])
      );
      await onUpdateDiscipline(selectedDiscipline.id, { subjects: next });
      setNewSubjectInput('');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao incluir assunto.');
    } finally {
      setEditBusy(false);
    }
  };



  const handleImportFromBank = async () => {
    if (!onImportBankDisciplines || importingBank) return;
    setImportingBank(true);
    setDiscError(null);
    try {
      await onImportBankDisciplines();
    } catch (err) {
      setDiscError(err instanceof Error ? err.message : 'Erro ao importar matérias do banco.');
    } finally {
      setImportingBank(false);
    }
  };

  const openNewActivityForm = (mode: 'completed' | 'planned' = 'completed') => {
    setEditingActivity(null);
    setActivityModalMode(mode);
    setActivityModalOpen(true);
  };

  const openEditActivityForm = (act: StudyActivityRecord) => {
    setEditingActivity(act);
    setActivityModalMode(act.actualDate ? 'completed' : 'planned');
    setActivityModalOpen(true);
  };

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);

  const filteredActivities = useMemo(() => {
    return activities.filter((a) => {
      if (onlySelectedDiscipline && selectedDiscipline && a.disciplineId !== selectedDiscipline.id) {
        return false;
      }
      return true;
    });
  }, [activities, onlySelectedDiscipline, selectedDiscipline]);

  const plannedBenchActivities = useMemo(
    () =>
      filteredActivities
        .filter((a) => !a.actualDate)
        .sort((a, b) => (a.plannedDate || '9999-12-31').localeCompare(b.plannedDate || '9999-12-31')),
    [filteredActivities]
  );

  const completedBenchActivities = useMemo(
    () =>
      filteredActivities
        .filter((a) => Boolean(a.actualDate))
        .sort((a, b) => (b.actualDate || '').localeCompare(a.actualDate || '')),
    [filteredActivities]
  );

  const displayedBenchActivities = useMemo(() => {
    if (benchListFilter === 'planned') return plannedBenchActivities;
    if (benchListFilter === 'completed') return completedBenchActivities;
    return filteredActivities;
  }, [benchListFilter, filteredActivities, plannedBenchActivities, completedBenchActivities]);

  const comparativeRows = useMemo(() => {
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

    for (const a of activities) {
      if (!a.actualDate) continue;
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
  }, [activities, carouselDisciplines, disciplines]);

  const donutData = useMemo(() => {
    const totalValue = comparativeRows.reduce(
      (acc, r) => acc + (chartMetric === 'time' ? r.seconds : r.questionsDone),
      0
    );
    const radius = 78;
    const circumference = 2 * Math.PI * radius;

    const segments = comparativeRows
      .filter((r) => (chartMetric === 'time' ? r.seconds > 0 : r.questionsDone > 0))
      .reduce<{
        cumulative: number;
        list: Array<
          (typeof comparativeRows)[number] & {
            val: number;
            pct: number;
            dashLength: number;
            dashOffset: number;
            hex: string;
          }
        >;
      }>(
        (acc, r) => {
          const val = chartMetric === 'time' ? r.seconds : r.questionsDone;
          const ratio = totalValue > 0 ? val / totalValue : 0;
          const dashLength = ratio * circumference;
          const dashOffset = -acc.cumulative * circumference;
          return {
            cumulative: acc.cumulative + ratio,
            list: [
              ...acc.list,
              {
                ...r,
                val,
                pct: Math.round(ratio * 100),
                dashLength,
                dashOffset,
                hex: getDisciplineColorMeta(r.color).hex,
              },
            ],
          };
        },
        { cumulative: 0, list: [] }
      ).list;

    return { totalValue, radius, circumference, segments };
  }, [comparativeRows, chartMetric]);

  const weeklySummary = useMemo(() => {
    const completed = activities.filter((a) => Boolean(a.actualDate));
    const allDays = new Set(completed.map((a) => a.actualDate as string));
    let streak = 0;
    let cursor = allDays.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
    while (allDays.has(cursor)) {
      streak += 1;
      cursor = addDaysToDateKey(cursor, -1);
    }

    const last7: { dateKey: string; minutes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dk = addDaysToDateKey(todayKey, -i);
      const sec = completed
        .filter((a) => a.actualDate === dk)
        .reduce((acc, a) => acc + (a.durationSeconds || 0), 0);
      last7.push({ dateKey: dk, minutes: Math.round(sec / 60) });
    }
    const totalAllSec = completed.reduce((acc, a) => acc + (a.durationSeconds || 0), 0);
    const totalAllQuestions = completed.reduce((acc, a) => acc + (a.questionsDone || 0), 0);
    return { streak, last7, totalAllSec, totalAllQuestions };
  }, [activities, todayKey]);

  const metrics = useMemo(() => {
    let totalSec = 0;
    let totalQuestions = 0;
    let completedCount = 0;
    let plannedCount = 0;
    const uniqueDays = new Set<string>();
    const byBlock: Record<StudyBlockType, number> = {
      revisao: 0,
      estudo: 0,
      questoes: 0,
      retomada: 0,
    };

    for (const a of activities) {
      if (a.actualDate) {
        completedCount += 1;
      } else {
        plannedCount += 1;
      }
    }

    for (const a of filteredActivities) {
      if (a.actualDate) {
        totalSec += a.durationSeconds || 0;
        totalQuestions += a.questionsDone || 0;
        uniqueDays.add(a.actualDate);
      }
      byBlock[a.blockType] = (byBlock[a.blockType] || 0) + 1;
    }

    return {
      totalSec,
      totalQuestions,
      sessions: filteredActivities.length,
      completedCount,
      plannedCount,
      frequencyDays: uniqueDays.size,
      byBlock,
    };
  }, [activities, filteredActivities]);

  const focusedSegment = useMemo(
    () =>
      donutData.segments.find((s) => s.id === (hoveredSliceId ?? selectedDiscipline?.id)) ?? null,
    [donutData.segments, hoveredSliceId, selectedDiscipline?.id]
  );

  // Painel à direita do carrossel: Desempenho Comparativo (Gráfico Rosca Animado)
  const comparativeDonutPanel = (
    <section className="card-editorial p-5 flex flex-col justify-between h-full min-h-[430px] sm:min-h-[500px] gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={14} className="text-sky-400/90" />
          <h3 className="text-sm font-light tracking-tight text-white">Desempenho Comparativo</h3>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg bg-[#090e1a] border border-white/[0.12] border-b-2 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setChartMetric('time')}
              className={`px-2 py-0.5 rounded-md font-light transition-colors ${
                chartMetric === 'time' ? 'bg-blue-600/90 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Tempo
            </button>
            <button
              type="button"
              onClick={() => setChartMetric('questions')}
              className={`px-2 py-0.5 rounded-md font-light transition-colors ${
                chartMetric === 'questions'
                  ? 'bg-blue-600/90 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Questões
            </button>
          </div>
        </div>
      </div>

      {donutData.segments.length === 0 ? (
        <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-xs font-light text-slate-400">
          Registre atividades realizadas para visualizar o desempenho comparativo.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center rounded-xl bg-[#090e1a]/80 border border-white/[0.06] px-2.5 py-2.5">
            <div>
              <span className="block text-[9px] uppercase tracking-[0.14em] text-slate-500">Tempo</span>
              <span className="text-xs font-mono font-light text-white">
                {formatDurationSeconds(weeklySummary.totalAllSec)}
              </span>
            </div>
            <div>
              <span className="block text-[9px] uppercase tracking-[0.14em] text-slate-500">Questões</span>
              <span className="text-xs font-mono font-light text-emerald-300">
                {weeklySummary.totalAllQuestions}
              </span>
            </div>
            <div>
              <span className="block text-[9px] uppercase tracking-[0.14em] text-slate-500">Sequência</span>
              <span className="text-xs font-mono font-light text-amber-300">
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
      {/* ── BARRA COMPACTA DE DISCIPLINAS & ATIVIDADES ── */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 card-editorial px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#080d1a] border border-white/[0.12] border-b-2 px-3 py-1 text-xs font-light text-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span>{activeDisciplines.length} disciplinas</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setDiscError(null);
              setNewDiscColor(getNextAvailableDisciplineColor(activeDisciplines));
              setShowNewDisc((v) => !v);
            }}
            className="btn-carton px-2.5 py-1.5 bg-white/[0.03] hover:bg-white/[0.07] text-xs font-light text-slate-200 inline-flex items-center gap-1"
          >
            <Plus size={12} />
            Disciplina
          </button>
          {selectedDiscipline && (
            <button
              type="button"
              onClick={() => setEditingDisciplineOpen((v) => !v)}
              className={`btn-carton px-2.5 py-1.5 text-xs font-light inline-flex items-center gap-1.5 ${
                editingDisciplineOpen
                  ? 'border-blue-400/60 bg-blue-600/80 text-white'
                  : 'bg-white/[0.03] hover:bg-white/[0.07] text-slate-200'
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
              className={`btn-carton px-2.5 py-1.5 text-xs font-light inline-flex items-center gap-1.5 ${
                showArchivedList
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                  : 'bg-white/[0.03] hover:bg-white/[0.07] text-amber-300'
              }`}
            >
              <Archive size={12} />
              Arquivadas ({archivedDisciplines.length})
            </button>
          )}
        </div>

        {activeDisciplines.length > 0 && (
          <button
            type="button"
            onClick={() => openNewActivityForm('completed')}
            className="btn-carton px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-xs font-light text-emerald-200 inline-flex items-center gap-1.5"
          >
            <Plus size={12} />
            Nova Atividade
          </button>
        )}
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
            <label className="block text-[11px] text-slate-400 mb-1">Cor única</label>
            <div className="flex flex-wrap gap-1.5 py-1">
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
                    className={`relative w-4 h-4 rounded-full ${c.dotCls} transition-transform ${
                      usedBy
                        ? 'opacity-20 cursor-not-allowed ring-1 ring-white/20'
                        : selected
                        ? 'ring-2 ring-white scale-110'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                    title={usedBy ? `${c.label} (em uso por ${usedBy.name})` : c.label}
                  />
                );
              })}
            </div>
          </div>
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              disabled={discBusy}
              className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white"
            >
              {discBusy ? 'Salvando...' : 'Criar'}
            </button>
            <button
              type="button"
              onClick={() => {
                setDiscError(null);
                setShowNewDisc(false);
              }}
              className="px-2 py-1.5 text-xs text-slate-400 hover:text-white"
            >
              Fechar
            </button>
          </div>
          {discError && (
            <div className="sm:col-span-12 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
              {discError}
            </div>
          )}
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
            <form onSubmit={handleSaveDisciplineEdits} className="space-y-3">
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-8">
                  <label className="block text-[10px] text-slate-400 mb-1">Nome da matéria</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="col-span-4">
                  <label className="block text-[10px] text-slate-400 mb-1">Código</label>
                  <input
                    type="text"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    placeholder="Ex: CB"
                    className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-xs text-white uppercase focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Capa</label>
                  <select
                    value={editCoverStyle}
                    onChange={(e) => setEditCoverStyle(e.target.value as StudyBookCoverStyle)}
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
                  <label className="block text-[10px] text-slate-400 mb-1">Cor do livro (única)</label>
                  <div className="flex flex-wrap gap-1.5 py-1.5">
                    {DISCIPLINE_COLOR_OPTIONS.map((c) => {
                      const usedBy = findDisciplineUsingColor(
                        c.id,
                        activeDisciplines,
                        selectedDiscipline.id
                      );
                      const selected = editColor === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={Boolean(usedBy)}
                          onClick={() => {
                            setEditError(null);
                            setEditColor(c.id);
                          }}
                          className={`w-4 h-4 rounded-full ${c.dotCls} transition-transform ${
                            usedBy
                              ? 'opacity-20 cursor-not-allowed ring-1 ring-white/20'
                              : selected
                              ? 'ring-2 ring-white scale-110'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                          title={usedBy ? `${c.label} (em uso por ${usedBy.name})` : c.label}
                        />
                      );
                    })}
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
                        setEditCoverImageUrl(dataUrl);
                      }}
                    />
                  </label>
                  {editCoverImageUrl && (
                    <button
                      type="button"
                      onClick={() => setEditCoverImageUrl('')}
                      className="text-[11px] text-rose-300 hover:text-rose-200"
                    >
                      Remover imagem
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={editCoverImageUrl.startsWith('data:') ? '' : editCoverImageUrl}
                  onChange={(e) => setEditCoverImageUrl(e.target.value)}
                  placeholder="Ou cole a URL da imagem para atualizar a capa..."
                  className="w-full rounded-lg bg-[#0c1322] border border-white/[0.1] px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editHideCoverTitle}
                      onChange={(e) => setEditHideCoverTitle(e.target.checked)}
                      className="rounded border-white/20 bg-[#0c1322] text-blue-600 focus:ring-0"
                    />
                    <span>Ocultar nome da matéria na capa</span>
                  </label>
                  <button
                    type="submit"
                    disabled={editBusy}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5"
                  >
                    <Save size={12} />
                    {editBusy ? 'Salvando...' : 'Salvar alterações'}
                  </button>
                </div>
                {editError && <p className="text-xs text-rose-400">{editError}</p>}
              </div>
            </form>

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
                  disabled={editBusy}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white"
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
                    try {
                      await onUpdateDiscipline(selectedDiscipline.id, { archived: true });
                      setEditingDisciplineOpen(false);
                    } catch (err) {
                      setEditError(err instanceof Error ? err.message : 'Erro ao arquivar.');
                    }
                  }}
                  className="text-xs text-slate-400 hover:text-amber-300 inline-flex items-center gap-1"
                >
                  <Archive size={12} />
                  Arquivar disciplina
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await onDeleteDiscipline(selectedDiscipline.id);
                      setEditingDisciplineOpen(false);
                    } catch (err) {
                      setEditError(err instanceof Error ? err.message : 'Erro ao excluir.');
                    }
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
        cycleCurrentDisciplineId={null}
        rightPanel={comparativeDonutPanel}
        emptyStateActions={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDiscError(null);
                setShowNewDisc(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white inline-flex items-center gap-1.5"
            >
              <Plus size={13} />
              Cadastrar disciplina
            </button>
            {onImportBankDisciplines && (
              <button
                type="button"
                disabled={importingBank}
                onClick={handleImportFromBank}
                className="px-3.5 py-2 rounded-xl border border-white/[0.16] bg-[#131b2e] hover:bg-[#1a253d] disabled:opacity-50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
              >
                <Layers size={13} />
                {importingBank ? 'Importando...' : 'Importar matérias do banco'}
              </button>
            )}
          </div>
        }
      />

      {/* ── LINHA INFERIOR: HISTÓRICO & PROGRAMADAS (7 COLS) + RESUMO GERAL (5 COLS) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section className="lg:col-span-7 card-editorial p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <History size={15} className="text-amber-300/90" />
              <h3 className="text-sm font-light tracking-tight text-white">
                {benchListFilter === 'planned'
                  ? 'Atividades Programadas'
                  : benchListFilter === 'completed'
                  ? 'Atividades Realizadas'
                  : 'Histórico Recente'}
              </h3>
              <button
                type="button"
                onClick={() => setOnlySelectedDiscipline((v) => !v)}
                className="text-[11px] font-light px-2.5 py-0.5 rounded-full border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] text-slate-300 transition-colors"
              >
                {onlySelectedDiscipline && selectedDiscipline
                  ? selectedDiscipline.name
                  : 'Todas'}
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {activeDisciplines.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => openNewActivityForm('planned')}
                    className="btn-carton px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-xs font-light text-amber-200 inline-flex items-center gap-1"
                  >
                    <CalendarClock size={12} />
                    Programar
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewActivityForm('completed')}
                    className="btn-carton px-2.5 py-1 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-xs font-light text-emerald-200 inline-flex items-center gap-1"
                  >
                    <Plus size={12} />
                    Registrar
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onOpenFullPlanner}
                className="text-xs font-light text-sky-400/90 hover:text-sky-300 inline-flex items-center gap-1 transition-colors"
              >
                Ver Todos →
              </button>
            </div>
          </div>

          {/* Separador: Todas / Programadas / Realizadas */}
          <div className="inline-flex rounded-xl bg-[#090e1a] border border-white/[0.08] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setBenchListFilter('all')}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                benchListFilter === 'all'
                  ? 'bg-white/[0.12] text-white font-medium'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Todas ({filteredActivities.length})
            </button>
            <button
              type="button"
              onClick={() => setBenchListFilter('planned')}
              className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 transition-colors ${
                benchListFilter === 'planned'
                  ? 'bg-amber-500/25 text-amber-200 font-medium'
                  : 'text-slate-400 hover:text-amber-200'
              }`}
            >
              <CalendarClock size={11} />
              <span>Programadas ({plannedBenchActivities.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setBenchListFilter('completed')}
              className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 transition-colors ${
                benchListFilter === 'completed'
                  ? 'bg-emerald-500/25 text-emerald-200 font-medium'
                  : 'text-slate-400 hover:text-emerald-200'
              }`}
            >
              <CheckCircle2 size={11} />
              <span>Realizadas ({completedBenchActivities.length})</span>
            </button>
          </div>

        {displayedBenchActivities.length === 0 ? (
          <p className="text-xs font-light text-slate-500 py-8 text-center">
            {benchListFilter === 'planned'
              ? 'Nenhuma atividade programada ainda.'
              : benchListFilter === 'completed'
              ? 'Nenhuma atividade realizada ainda.'
              : 'Nenhuma atividade registrada ainda.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] text-[10px] uppercase tracking-[0.12em] text-slate-500">
                  <th className="py-2.5 pr-3 font-light">Data</th>
                  <th className="py-2.5 pr-3 font-light">Disciplina</th>
                  <th className="py-2.5 pr-3 font-light">Assunto</th>
                  <th className="py-2.5 pr-3 font-light">Bloco</th>
                  <th className="py-2.5 pr-3 font-light">Tempo</th>
                  <th className="py-2.5 pr-3 font-light text-center">Humor</th>
                  <th className="py-2.5 font-light text-right">Objetivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {displayedBenchActivities.slice(0, benchListFilter === 'all' ? 6 : 12).map((act) => {
                  const disc = disciplines.find((d) => d.id === act.disciplineId);
                  const actTopics = getActivityTopics(act);
                  const distinctTopicBlocks = Array.from(
                    new Set(
                      actTopics.length > 0
                        ? actTopics.map((t) => t.blockType ?? act.blockType)
                        : [act.blockType]
                    )
                  );
                  const isMixedBlock = distinctTopicBlocks.length > 1;
                  const hasPerTopicBlocks =
                    isMixedBlock ||
                    actTopics.some((t) => Boolean(t.blockType && t.blockType !== act.blockType));
                  const blockLabel = isMixedBlock
                    ? 'Misto'
                    : getStudyBlockMeta(distinctTopicBlocks[0] ?? act.blockType).label;
                  const actWeakPoints = getActivityWeakPoints(act);
                  const durationSec = act.durationSeconds || 0;
                  const hasDuration = durationSec > 0;
                  const mins = Math.round(durationSec / 60);
                  const isPlannedOnly = !act.actualDate;
                  const moodMeta = getMoodMeta(act.mood);
                  const moodEmoji = moodMeta.emoji;
                  return (
                    <tr key={act.id} className="group hover:bg-white/[0.02] transition-colors">
                      <td className="py-2.5 pr-3 tabular-nums">
                        {isPlannedOnly ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded-md border border-amber-400/35 border-b-2 bg-amber-500/10 text-[10px] font-light text-amber-200">
                              Prog. {act.plannedDate ? formatDateBrShort(act.plannedDate).slice(0, 5) : '—'}
                            </span>
                            {onUpdateActivity && (
                              <button
                                type="button"
                                onClick={() => onUpdateActivity(act.id, { actualDate: todayKey })}
                                className="p-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 transition-colors"
                                title="Marcar como realizada hoje"
                              >
                                <Check size={10} />
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="leading-tight">
                            <span className="font-light text-slate-200">
                              {formatDateBrShort(act.actualDate).slice(0, 5)}
                            </span>
                            {act.plannedDate && (
                              <span className="block text-[9px] font-light text-slate-500">
                                Des. {formatDateBrShort(act.plannedDate).slice(0, 5)}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-normal text-white/95">
                        {disc?.name ?? act.disciplineName}
                      </td>
                      <td className="py-2.5 pr-3 font-light text-slate-300 max-w-[190px]">
                        <span className="block truncate" title={act.subject}>
                          {act.subject}
                        </span>
                        {(actTopics.length >= 2 || hasPerTopicBlocks) && (
                          <span
                            className="block text-[10px] text-slate-500 font-mono tabular-nums truncate"
                            title={actTopics
                              .map((t) => {
                                const tBlock = getStudyBlockMeta(t.blockType ?? act.blockType).label;
                                if (hasPerTopicBlocks) {
                                  return t.durationSeconds > 0
                                    ? `${t.name} (${tBlock} · ${formatDurationSeconds(t.durationSeconds)})`
                                    : `${t.name} (${tBlock})`;
                                }
                                return t.durationSeconds > 0
                                  ? `${t.name}: ${formatDurationSeconds(t.durationSeconds)}`
                                  : t.name;
                              })
                              .join(' · ')}
                          >
                            {hasPerTopicBlocks || actTopics.some((t) => t.durationSeconds > 0)
                              ? actTopics
                                  .map((t) => {
                                    const tBlock = getStudyBlockMeta(t.blockType ?? act.blockType).label;
                                    if (hasPerTopicBlocks) {
                                      return t.durationSeconds > 0
                                        ? `${t.name} (${tBlock} · ${formatDurationSeconds(t.durationSeconds)})`
                                        : `${t.name} (${tBlock})`;
                                    }
                                    return t.durationSeconds > 0
                                      ? `${t.name} (${formatDurationSeconds(t.durationSeconds)})`
                                      : t.name;
                                  })
                                  .join(' · ')
                              : `${actTopics.length} assuntos`}
                          </span>
                        )}
                        {actWeakPoints.length > 0 && (
                          <span
                            className="block text-[10px] text-amber-300/80 truncate"
                            title={`Pontos fracos: ${actWeakPoints.join(' · ')}`}
                          >
                            Pontos fracos: {actWeakPoints.join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-light text-slate-300">{blockLabel}</td>
                      <td className="py-2.5 pr-3 font-light tabular-nums">
                        {hasDuration ? (
                          <span className="text-slate-300">
                            {durationSec < 60 ? `${durationSec}s` : `${mins} min`}
                          </span>
                        ) : (
                          <span className="text-slate-500">Não iniciado</span>
                        )}
                      </td>
                      <td
                        className="py-2.5 pr-3 text-center text-sm"
                        title={getMoodMeta(act.mood).label}
                      >
                        {moodEmoji}
                      </td>
                      <td className="py-2.5 text-right font-light text-slate-300">
                        <span className="inline-flex items-center justify-end gap-2 max-w-[240px]">
                          <span className="truncate">{act.objective || '—'}</span>
                          {onStartTimerForActivity && isPlannedOnly && (
                            <button
                              type="button"
                              onClick={() => onStartTimerForActivity(act)}
                              className={`p-1 rounded transition-opacity shrink-0 ${
                                activeTimerActivityId === act.id
                                  ? 'text-sky-300 bg-sky-500/20 opacity-100'
                                  : 'opacity-70 sm:opacity-35 group-hover:opacity-100 text-emerald-300 hover:bg-emerald-500/15'
                              }`}
                              title="Iniciar cronômetro vinculado a esta atividade"
                            >
                              <Play size={12} />
                            </button>
                          )}
                          {onUpdateActivity && (
                            <button
                              type="button"
                              onClick={() => openEditActivityForm(act)}
                              className="opacity-70 sm:opacity-30 group-hover:opacity-100 text-slate-400 hover:text-sky-300 transition-opacity shrink-0"
                              title="Editar registro"
                            >
                              <Edit3 size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteActivity(act.id)}
                            className="opacity-70 sm:opacity-30 group-hover:opacity-100 text-slate-500 hover:text-rose-400 transition-opacity shrink-0"
                            title="Excluir"
                          >
                            <Trash2 size={12} />
                          </button>
                        </span>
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
        <section className="lg:col-span-5 card-editorial p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-2">
            <BarChart3 size={15} className="text-amber-300/90" />
            <h3 className="text-sm font-light tracking-tight text-white">Resumo Geral</h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
            <div className="card-carton bg-[#0b1222] p-3 text-center">
              <span className="block text-xl font-extralight tracking-tight text-white">{activeDisciplines.length}</span>
              <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Disciplinas</span>
            </div>
            <button
              type="button"
              onClick={() =>
                setBenchListFilter((cur) => (cur === 'completed' ? 'all' : 'completed'))
              }
              className={`card-carton bg-[#0b1222] p-3 text-center transition-all ${
                benchListFilter === 'completed' ? 'ring-1 ring-emerald-400/70' : 'hover:border-white/[0.15]'
              }`}
              title="Filtrar atividades realizadas"
            >
              <span className="block text-xl font-extralight tracking-tight text-emerald-300">{metrics.completedCount}</span>
              <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Realizadas</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setBenchListFilter((cur) => (cur === 'planned' ? 'all' : 'planned'))
              }
              className={`card-carton bg-[#0b1222] p-3 text-center transition-all ${
                benchListFilter === 'planned' ? 'ring-1 ring-amber-400/70' : 'hover:border-white/[0.15]'
              }`}
              title="Filtrar atividades programadas"
            >
              <span className="block text-xl font-extralight tracking-tight text-amber-300">{metrics.plannedCount}</span>
              <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Programadas</span>
            </button>
            <div className="card-carton bg-[#0b1222] p-3 text-center">
              <span className="block text-xl font-extralight tracking-tight text-sky-300">
                {formatDurationSeconds(weeklySummary.totalAllSec)}
              </span>
              <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Tempo Total</span>
            </div>
          </div>

          {/* Distribuição dos Blocos */}
          <div className="rounded-xl bg-[#090e1a]/80 border border-white/[0.06] p-3.5 space-y-2.5">
            <span className="block text-[10px] uppercase tracking-[0.12em] font-light text-slate-400">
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
                    className="flex items-center justify-between rounded-lg bg-[#0d1424] px-2.5 py-1.5 border border-white/[0.05]"
                  >
                    <span className="font-light text-slate-300">{b.label}</span>
                    <span className="font-mono font-light text-white">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      <StudyActivityFormModal
        open={activityModalOpen}
        disciplines={disciplines}
        activities={activities}
        initialDisciplineId={selectedDiscipline?.id}
        initialMode={activityModalMode}
        editingActivity={editingActivity}
        onClose={() => {
          setActivityModalOpen(false);
          setEditingActivity(null);
        }}
        onSaveActivity={onSaveActivity}
        onUpdateActivity={onUpdateActivity}
        onUpdateDiscipline={onUpdateDiscipline}
        onCreateDiscipline={onCreateDiscipline}
        onStartTimerAfterSave={
          onStartTimerForActivity
            ? (saved) => {
                if ('id' in saved) {
                  onStartTimerForActivity(saved);
                }
              }
            : undefined
        }
      />
    </div>
  );
}
