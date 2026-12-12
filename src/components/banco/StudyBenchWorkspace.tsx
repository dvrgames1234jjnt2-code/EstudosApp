'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  ImagePlus,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Tag,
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
  getNextAvailableDisciplineColor,
  STUDY_BLOCK_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyBookCoverStyle,
  type StudyDiscipline,
} from '@/types/studyPlanner';
import StudyActivityFormModal from './StudyActivityFormModal';
import StudyDesk3DCarousel from './StudyDesk3DCarousel';

interface StudyBenchWorkspaceProps {
  disciplines: StudyDiscipline[];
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
  onSaveActivity: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => Promise<StudyActivityRecord | void>;
  onUpdateActivity?: (activityId: string, patch: Partial<StudyActivityRecord>) => Promise<void>;
  onStartTimerForActivity?: (activity: StudyActivityRecord) => void;
  onImportBankDisciplines?: () => Promise<number>;
  onOpenDisciplineActivities: (opts: { disciplineId: string; subjectHint?: string }) => void;
}

export default function StudyBenchWorkspace({
  disciplines,
  activities,
  onCreateDiscipline,
  onUpdateDiscipline,
  onDeleteDiscipline,
  onSaveActivity,
  onUpdateActivity,
  onStartTimerForActivity,
  onImportBankDisciplines,
  onOpenDisciplineActivities,
}: StudyBenchWorkspaceProps) {
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string | null>(null);
  const [editingDisciplineOpen, setEditingDisciplineOpen] = useState(false);
  const [showArchivedList, setShowArchivedList] = useState(false);
  const [importingBank, setImportingBank] = useState(false);

  // Comparativo de desempenho por matéria (Gráfico Rosca Animado)
  const [chartMetric, setChartMetric] = useState<'time' | 'questions'>('time');
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);

  // Cadastro rápido de disciplina
  const [showNewDisc, setShowNewDisc] = useState(false);
  const [newDiscName, setNewDiscName] = useState('');
  const [newDiscCode, setNewDiscCode] = useState('');
  const [newDiscColor, setNewDiscColor] = useState('sky');
  const [newDiscCover, setNewDiscCover] = useState<StudyBookCoverStyle>('classic');
  const [newDiscCoverImageUrl, setNewDiscCoverImageUrl] = useState('');
  const [newDiscHideTitle, setNewDiscHideTitle] = useState(false);
  const [discBusy, setDiscBusy] = useState(false);
  const [discError, setDiscError] = useState<string | null>(null);

  // Rascunhos do painel Editar Matéria (capa, cor, identidade)
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editCoverStyle, setEditCoverStyle] = useState<StudyBookCoverStyle>('classic');
  const [editColor, setEditColor] = useState('sky');
  const [editCoverImageUrl, setEditCoverImageUrl] = useState('');
  const [editHideCoverTitle, setEditHideCoverTitle] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Gestão de Tópicos e Pontos Fracos da disciplina selecionada
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [newWeakPointInput, setNewWeakPointInput] = useState('');
  const [weakPointBusy, setWeakPointBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  // Modal unificado de registro/programação de atividade
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [activityModalMode, setActivityModalMode] = useState<'completed' | 'planned'>('completed');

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

  useEffect(() => {
    if (activeDisciplines.length === 0) {
      setSelectedDisciplineId(null);
      return;
    }
    if (!selectedDisciplineId || !activeDisciplines.some((d) => d.id === selectedDisciplineId)) {
      setSelectedDisciplineId(activeDisciplines[0].id);
    }
  }, [activeDisciplines, selectedDisciplineId]);

  const selectedDiscipline = useMemo(
    () => activeDisciplines.find((d) => d.id === selectedDisciplineId) ?? activeDisciplines[0] ?? null,
    [activeDisciplines, selectedDisciplineId]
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
    setPanelError(null);
  }, [selectedDiscipline, editingDisciplineOpen]);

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

  const handleAddSubject = async (e?: React.FormEvent, explicitName?: string) => {
    if (e) e.preventDefault();
    if (!selectedDiscipline) return;
    const raw = (explicitName ?? newSubjectInput).trim();
    if (!raw) return;
    setPanelError(null);
    setSubjectBusy(true);
    try {
      const current = selectedDiscipline.subjects ?? [];
      if (current.some((s) => s.trim().toLowerCase() === raw.toLowerCase())) {
        if (!explicitName) setNewSubjectInput('');
        return;
      }
      await onUpdateDiscipline(selectedDiscipline.id, { subjects: [...current, raw] });
      if (!explicitName) setNewSubjectInput('');
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao incluir tópico.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleRemoveSubject = async (subjectToRemove: string) => {
    if (!selectedDiscipline) return;
    setPanelError(null);
    setSubjectBusy(true);
    try {
      const next = (selectedDiscipline.subjects ?? []).filter((s) => s !== subjectToRemove);
      await onUpdateDiscipline(selectedDiscipline.id, { subjects: next });
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao remover tópico.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleAddWeakPoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscipline) return;
    const raw = newWeakPointInput.trim();
    if (!raw) return;
    setPanelError(null);
    setWeakPointBusy(true);
    try {
      const current = selectedDiscipline.weakPoints ?? [];
      if (current.some((w) => w.trim().toLowerCase() === raw.toLowerCase())) {
        setNewWeakPointInput('');
        return;
      }
      await onUpdateDiscipline(selectedDiscipline.id, { weakPoints: [...current, raw] });
      setNewWeakPointInput('');
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao incluir ponto fraco.');
    } finally {
      setWeakPointBusy(false);
    }
  };

  const handleRemoveWeakPoint = async (weakPointToRemove: string) => {
    if (!selectedDiscipline) return;
    setPanelError(null);
    setWeakPointBusy(true);
    try {
      const next = (selectedDiscipline.weakPoints ?? []).filter((w) => w !== weakPointToRemove);
      await onUpdateDiscipline(selectedDiscipline.id, { weakPoints: next });
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao remover ponto fraco.');
    } finally {
      setWeakPointBusy(false);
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
    setActivityModalMode(mode);
    setActivityModalOpen(true);
  };

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);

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

    for (const d of activeDisciplines) {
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
  }, [activities, activeDisciplines, disciplines]);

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

  // Métricas, horas por bloco, tópicos e pontos fracos da disciplina selecionada
  const selectedDisciplineInsight = useMemo(() => {
    if (!selectedDiscipline) return null;

    const discActivities = activities.filter((a) => a.disciplineId === selectedDiscipline.id);
    const completed = discActivities.filter((a) => Boolean(a.actualDate));
    const planned = discActivities.filter((a) => !a.actualDate);

    let totalSeconds = 0;
    let plannedSeconds = 0;
    let questionsDone = 0;
    let questionsCorrect = 0;
    let focusSum = 0;

    const blockBreakdown: Record<StudyBlockType, { seconds: number; sessions: number }> = {
      estudo: { seconds: 0, sessions: 0 },
      revisao: { seconds: 0, sessions: 0 },
      questoes: { seconds: 0, sessions: 0 },
      retomada: { seconds: 0, sessions: 0 },
    };

    const topicMap = new Map<
      string,
      {
        name: string;
        seconds: number;
        sessions: number;
        revisions: number;
        plannedCount: number;
        lastDate: string;
        saved: boolean;
      }
    >();

    for (const savedTopic of selectedDiscipline.subjects ?? []) {
      const clean = savedTopic.trim();
      if (!clean) continue;
      topicMap.set(clean.toLowerCase(), {
        name: clean,
        seconds: 0,
        sessions: 0,
        revisions: 0,
        plannedCount: 0,
        lastDate: '',
        saved: true,
      });
    }

    const weakPointCounts = new Map<string, number>();

    for (const act of discActivities) {
      const isDone = Boolean(act.actualDate);
      const dur = Math.max(0, act.durationSeconds || 0);
      const topics = getActivityTopics(act);

      if (isDone) {
        totalSeconds += dur;
        questionsDone += Math.max(0, act.questionsDone || 0);
        questionsCorrect += Math.max(0, act.questionsCorrect || 0);
        focusSum += act.focus || 3;

        // Distribuição precisa de horas e sessões por bloco
        if (topics.length > 0 && topics.some((t) => t.durationSeconds > 0)) {
          let attributedSec = 0;
          const blocksSeenInAct = new Set<StudyBlockType>();
          for (const t of topics) {
            const b = t.blockType ?? act.blockType;
            const tSec = Math.max(0, t.durationSeconds || 0);
            blockBreakdown[b].seconds += tSec;
            attributedSec += tSec;
            blocksSeenInAct.add(b);
          }
          if (dur > attributedSec) {
            blockBreakdown[act.blockType].seconds += dur - attributedSec;
          }
          for (const b of blocksSeenInAct) {
            blockBreakdown[b].sessions += 1;
          }
        } else {
          blockBreakdown[act.blockType].seconds += dur;
          blockBreakdown[act.blockType].sessions += 1;
        }
      } else {
        plannedSeconds += dur;
      }

      // Contagem de pontos fracos nas atividades da disciplina
      for (const wp of getActivityWeakPoints(act)) {
        const key = wp.trim().toLowerCase();
        if (!key) continue;
        weakPointCounts.set(key, (weakPointCounts.get(key) || 0) + 1);
      }

      // Acumulado por tópico
      const topicEntries =
        topics.length > 0
          ? topics
          : act.subject.trim()
          ? [{ name: act.subject.trim(), durationSeconds: dur, blockType: act.blockType }]
          : [];

      const singleTopic = topicEntries.length === 1;
      for (const t of topicEntries) {
        const cleanName = t.name.trim();
        if (!cleanName) continue;
        const key = cleanName.toLowerCase();
        const existing = topicMap.get(key) ?? {
          name: cleanName,
          seconds: 0,
          sessions: 0,
          revisions: 0,
          plannedCount: 0,
          lastDate: '',
          saved: false,
        };
        if (isDone) {
          existing.sessions += 1;
          if ((t.blockType ?? act.blockType) === 'revisao') {
            existing.revisions += 1;
          }
          const topicSec =
            t.durationSeconds > 0 ? t.durationSeconds : singleTopic ? dur : 0;
          existing.seconds += topicSec;
          const actDate = act.actualDate || '';
          if (actDate > existing.lastDate) existing.lastDate = actDate;
        } else {
          existing.plannedCount += 1;
        }
        topicMap.set(key, existing);
      }
    }

    const topicRows = Array.from(topicMap.values()).sort((a, b) => {
      if (b.seconds !== a.seconds) return b.seconds - a.seconds;
      if (b.sessions !== a.sessions) return b.sessions - a.sessions;
      if (a.saved !== b.saved) return a.saved ? -1 : 1;
      return a.name.localeCompare(b.name, 'pt-BR');
    });

    const accuracyPct =
      questionsDone > 0 ? Math.round((questionsCorrect / questionsDone) * 100) : null;
    const avgFocus =
      completed.length > 0 ? Number((focusSum / completed.length).toFixed(1)) : null;

    return {
      totalSeconds,
      plannedSeconds,
      completedCount: completed.length,
      plannedCount: planned.length,
      questionsDone,
      questionsCorrect,
      accuracyPct,
      avgFocus,
      blockBreakdown,
      topicRows,
      weakPointCounts,
    };
  }, [selectedDiscipline, activities]);

  const focusedSegment = useMemo(
    () =>
      donutData.segments.find((s) => s.id === (hoveredSliceId ?? selectedDiscipline?.id)) ?? null,
    [donutData.segments, hoveredSliceId, selectedDiscipline?.id]
  );

  // Painel à direita do carrossel: Desempenho Comparativo (Gráfico Rosca Animado)
  const comparativeDonutPanel = (
    <section className="card-editorial p-5 flex flex-col justify-between h-full min-h-[410px] sm:min-h-[460px] gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={14} className="text-sky-400/90" />
          <h3 className="text-sm font-light tracking-tight text-white">Desempenho Comparativo</h3>
        </div>

        <div className="inline-flex rounded-lg bg-[#090e1a] border border-white/[0.12] p-0.5 text-[10px] shrink-0">
          <button
            type="button"
            onClick={() => setChartMetric('time')}
            className={`px-2.5 py-0.5 rounded-md font-light transition-colors whitespace-nowrap ${
              chartMetric === 'time' ? 'bg-blue-600/90 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Tempo
          </button>
          <button
            type="button"
            onClick={() => setChartMetric('questions')}
            className={`px-2.5 py-0.5 rounded-md font-light transition-colors whitespace-nowrap ${
              chartMetric === 'questions'
                ? 'bg-blue-600/90 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Questões
          </button>
        </div>
      </div>

      {donutData.segments.length === 0 ? (
        <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-xs font-light text-slate-400">
          Registre atividades realizadas para visualizar o desempenho comparativo.
        </div>
      ) : (
        <>
          <div className="flex items-center justify-center py-1">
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
                    <span className="text-base font-bold text-white font-mono tabular-nums">
                      {chartMetric === 'time'
                        ? formatDurationSeconds(focusedSegment.seconds)
                        : `${focusedSegment.questionsDone} q`}
                    </span>
                    <span className="text-[11px] font-semibold text-sky-300 font-mono tabular-nums">
                      {focusedSegment.pct}%
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400">
                      {chartMetric === 'time' ? 'Tempo total' : 'Questões'}
                    </span>
                    <span className="text-base font-bold text-white font-mono tabular-nums">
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

          <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-1 max-h-36">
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
                    <span className="font-mono tabular-nums text-sky-300 shrink-0">{seg.pct}%</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                    <span className="text-slate-200">{formatDurationSeconds(seg.seconds)}</span>
                    <span className="text-indigo-300">{seg.questionsDone}q</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mini evolução dos últimos 7 dias */}
          <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400 shrink-0">
              Últimos 7 dias · {weeklySummary.streak}{' '}
              {weeklySummary.streak === 1 ? 'dia' : 'dias'} seguidos
            </span>
            <svg viewBox="0 0 140 24" className="w-32 h-6 overflow-visible shrink-0">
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

  const selectedColorMeta = selectedDiscipline
    ? getDisciplineColorMeta(selectedDiscipline.color)
    : null;

  return (
    <div className="space-y-5">
      {/* ── BARRA COMPACTA DE BANCADA & DISCIPLINAS ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 card-editorial px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="text-xs font-light text-slate-300 font-mono tabular-nums flex items-center gap-1.5">
            <BookOpen size={13} className="text-sky-400 shrink-0" />
            <span>{activeDisciplines.length} disciplinas</span>
            <span className="text-slate-600">·</span>
            <span>{formatDurationSeconds(weeklySummary.totalAllSec)}</span>
            <span className="text-slate-600">·</span>
            <span>{weeklySummary.totalAllQuestions} questões</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDiscError(null);
                setNewDiscColor(getNextAvailableDisciplineColor(activeDisciplines));
                setShowNewDisc((v) => !v);
              }}
              className={`btn-carton px-2.5 py-1.5 text-xs font-light inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                showNewDisc
                  ? 'border-sky-400/50 bg-sky-600/25 text-sky-200'
                  : 'bg-white/[0.03] hover:bg-white/[0.07] text-slate-200'
              }`}
            >
              <Plus size={12} />
              Disciplina
            </button>

            {selectedDiscipline && (
              <button
                type="button"
                onClick={() => setEditingDisciplineOpen((v) => !v)}
                className={`btn-carton px-2.5 py-1.5 text-xs font-light inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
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
                className={`btn-carton px-2.5 py-1.5 text-xs font-light inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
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
        </div>

        {activeDisciplines.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openNewActivityForm('planned')}
              className="btn-carton px-2.5 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-xs font-light text-amber-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <CalendarClock size={12} />
              Programar
            </button>
            <button
              type="button"
              onClick={() => openNewActivityForm('completed')}
              className="btn-carton px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-xs font-light text-emerald-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus size={12} />
              Registrar Atividade
            </button>
          </div>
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

      {/* ── PAINEL DE EDIÇÃO DA MATÉRIA (CAPA, IDENTIDADE, ARQUIVO/EXCLUSÃO) ── */}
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

          <form onSubmit={handleSaveDisciplineEdits} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-6 space-y-3">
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
            </div>

            <div className="md:col-span-6 space-y-3">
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
          </form>
        </section>
      )}

      {/* ── BANCADA 3D + DESEMPENHO COMPARATIVO ── */}
      <StudyDesk3DCarousel
        disciplines={activeDisciplines}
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

      {/* ── PAINEL UNIFICADO DA DISCIPLINA SELECIONADA (ATIVIDADES, HORAS, TÓPICOS E PONTOS FRACOS) ── */}
      {selectedDiscipline && selectedDisciplineInsight && (
        <section className="card-editorial p-5 sm:p-6 space-y-6">
          {/* Cabeçalho da disciplina selecionada na bancada */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`w-3 h-3 rounded-full shrink-0 ${selectedColorMeta?.dotCls ?? 'bg-sky-400'}`}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-medium tracking-tight text-white truncate">
                    {selectedDiscipline.name}
                  </h2>
                  {selectedDiscipline.code && (
                    <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-amber-300/90">
                      {selectedDiscipline.code}
                    </span>
                  )}
                </div>
                <p className="text-xs font-light text-slate-400">
                  Horas acumuladas, distribuição por bloco, tópicos e pontos fracos desta matéria.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onOpenDisciplineActivities({ disciplineId: selectedDiscipline.id })
              }
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Ver atividades da matéria</span>
              <ArrowUpRight size={14} />
            </button>
          </div>

          {panelError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {panelError}
            </div>
          )}

          {/* Indicadores principais da disciplina (sem caixas aninhadas — divisórias finas) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06] border-b border-white/[0.07] pb-5">
            <div className="pr-4 py-2 lg:py-0">
              <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-slate-400 font-light">
                <Clock size={12} className="text-sky-400" />
                Horas Estudadas
              </span>
              <div className="mt-1 text-xl font-mono font-light text-white tabular-nums">
                {formatDurationSeconds(selectedDisciplineInsight.totalSeconds)}
              </div>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {selectedDisciplineInsight.completedCount}{' '}
                {selectedDisciplineInsight.completedCount === 1
                  ? 'atividade realizada'
                  : 'atividades realizadas'}
              </span>
            </div>

            <div className="pl-0 sm:pl-4 lg:px-5 py-2 lg:py-0">
              <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-slate-400 font-light">
                <CalendarClock size={12} className="text-amber-400" />
                Programadas
              </span>
              <div className="mt-1 text-xl font-mono font-light text-amber-300 tabular-nums">
                {selectedDisciplineInsight.plannedCount}
              </div>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {selectedDisciplineInsight.plannedSeconds > 0
                  ? `${formatDurationSeconds(selectedDisciplineInsight.plannedSeconds)} previstos`
                  : 'Sem carga prevista'}
              </span>
            </div>

            <div className="pr-4 lg:px-5 py-2 lg:py-0">
              <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-slate-400 font-light">
                <CheckCircle2 size={12} className="text-emerald-400" />
                Questões
              </span>
              <div className="mt-1 text-xl font-mono font-light text-emerald-300 tabular-nums">
                {selectedDisciplineInsight.questionsDone}
              </div>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {selectedDisciplineInsight.accuracyPct !== null
                  ? `${selectedDisciplineInsight.accuracyPct}% de acerto (${selectedDisciplineInsight.questionsCorrect})`
                  : 'Nenhuma questão registrada'}
              </span>
            </div>

            <div className="pl-0 sm:pl-4 lg:pl-5 py-2 lg:py-0">
              <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-slate-400 font-light">
                <Tag size={12} className="text-indigo-400" />
                Tópicos Ativos
              </span>
              <div className="mt-1 text-xl font-mono font-light text-white tabular-nums">
                {selectedDisciplineInsight.topicRows.length}
              </div>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {selectedDisciplineInsight.avgFocus !== null
                  ? `Foco médio ${selectedDisciplineInsight.avgFocus}/5`
                  : 'Sem avaliações de foco'}
              </span>
            </div>
          </div>

          {/* Horas e sessões por bloco dentro desta disciplina */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] uppercase tracking-[0.14em] text-slate-400 font-light">
              Horas e Sessões por Bloco
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {STUDY_BLOCK_OPTIONS.map((b) => {
                const stats = selectedDisciplineInsight.blockBreakdown[b.id];
                const sharePct =
                  selectedDisciplineInsight.totalSeconds > 0
                    ? Math.round((stats.seconds / selectedDisciplineInsight.totalSeconds) * 100)
                    : 0;
                return (
                  <div
                    key={b.id}
                    className="rounded-xl bg-[#0a101d] border border-white/[0.06] px-3.5 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-normal text-slate-200">{b.label}</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">
                        {stats.sessions} {stats.sessions === 1 ? 'sessão' : 'sessões'}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono tabular-nums text-sm text-white">
                        {formatDurationSeconds(stats.seconds)}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-sky-300/90">
                        {sharePct}%
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-400/80 transition-all"
                        style={{ width: `${sharePct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tópicos / Assuntos (7 cols) + Pontos Fracos Salvos (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2 border-t border-white/[0.06]">
            {/* Tópicos / Assuntos */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Tag size={13} className="text-sky-400" />
                  Tópicos e Assuntos ({selectedDisciplineInsight.topicRows.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Clique em um tópico para abrir suas atividades
                </span>
              </div>

              <form onSubmit={(e) => void handleAddSubject(e)} className="flex gap-2">
                <input
                  type="text"
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  placeholder="Adicionar tópico (ex: Juros Compostos, Crase, SFN)..."
                  className="flex-1 min-w-0 rounded-lg bg-[#0a101d] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  disabled={subjectBusy || !newSubjectInput.trim()}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus size={13} />
                  Incluir
                </button>
              </form>

              {selectedDisciplineInsight.topicRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/[0.09] p-6 text-center text-xs text-slate-500">
                  Nenhum tópico cadastrado ou estudado ainda nesta disciplina.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.05] rounded-xl bg-[#0a101d] border border-white/[0.06] max-h-72 overflow-y-auto">
                  {selectedDisciplineInsight.topicRows.map((topic) => (
                    <div
                      key={topic.name}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-white/[0.025] transition-colors text-xs"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDisciplineActivities({
                            disciplineId: selectedDiscipline.id,
                            subjectHint: topic.name,
                          })
                        }
                        className="min-w-0 flex-1 text-left flex items-center gap-2 group"
                        title="Abrir atividades deste tópico"
                      >
                        <span className="truncate text-slate-200 group-hover:text-sky-300 transition-colors">
                          {topic.name}
                        </span>
                        {topic.lastDate && (
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {formatDateBrShort(topic.lastDate).slice(0, 5)}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                        <span className="text-[11px] text-slate-400">
                          {topic.sessions}x
                          {topic.revisions > 0 ? ` · ${topic.revisions} rev` : ''}
                          {topic.plannedCount > 0 ? ` · ${topic.plannedCount} prog` : ''}
                        </span>
                        <span className="text-xs text-white min-w-[52px] text-right">
                          {topic.seconds > 0 ? formatDurationSeconds(topic.seconds) : '—'}
                        </span>
                        {topic.saved ? (
                          <button
                            type="button"
                            disabled={subjectBusy}
                            onClick={() => void handleRemoveSubject(topic.name)}
                            className="p-0.5 text-slate-500 hover:text-rose-400 transition-colors"
                            title="Remover tópico salvo"
                          >
                            <X size={13} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={subjectBusy}
                            onClick={() => void handleAddSubject(undefined, topic.name)}
                            className="text-[10.5px] font-sans text-sky-400 hover:text-sky-300 transition-colors"
                            title="Salvar como tópico fixo da matéria"
                          >
                            + Salvar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pontos Fracos Salvos */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <AlertTriangle size={13} className="text-amber-400" />
                  Pontos Fracos ({(selectedDiscipline.weakPoints ?? []).length})
                </h3>
                <span className="text-[11px] text-slate-500">Contagem nas atividades</span>
              </div>

              <form onSubmit={(e) => void handleAddWeakPoint(e)} className="flex gap-2">
                <input
                  type="text"
                  value={newWeakPointInput}
                  onChange={(e) => setNewWeakPointInput(e.target.value)}
                  placeholder="Ex: Regra de sinais, Crase facultativa..."
                  className="flex-1 min-w-0 rounded-lg bg-[#0a101d] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={weakPointBusy || !newWeakPointInput.trim()}
                  className="px-3.5 py-2 rounded-lg bg-amber-600/80 hover:bg-amber-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus size={13} />
                  Incluir
                </button>
              </form>

              {(selectedDiscipline.weakPoints ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/[0.09] p-6 text-center text-xs text-slate-500">
                  Nenhum ponto fraco salvo ainda para esta disciplina.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(selectedDiscipline.weakPoints ?? []).map((wp) => {
                    const count =
                      selectedDisciplineInsight.weakPointCounts.get(wp.trim().toLowerCase()) ?? 0;
                    return (
                      <div
                        key={wp}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#161411] border border-amber-500/25 text-xs text-amber-100"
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
          </div>
        </section>
      )}

      <StudyActivityFormModal
        open={activityModalOpen}
        disciplines={disciplines}
        activities={activities}
        initialDisciplineId={selectedDiscipline?.id}
        initialMode={activityModalMode}
        editingActivity={null}
        onClose={() => setActivityModalOpen(false)}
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
