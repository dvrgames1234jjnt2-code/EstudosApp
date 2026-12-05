'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart3,
  CalendarClock,
  Check,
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
  STUDY_BLOCK_OPTIONS,
  STUDY_MOOD_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyBookCoverStyle,
  type StudyCycleRepeatMode,
  type StudyDiscipline,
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
    planId?: string | null;
  }) => Promise<StudyDiscipline | void>;
  onUpdateDiscipline: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onCreatePlan: (plan: Partial<StudyPlan>) => Promise<void>;
  onUpdatePlan: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onSetActivePlan: (planId: string | null) => Promise<void>;
  onAdvancePlanCycle: (planId: string) => Promise<void>;
  onStartNextPlanRound: (planId: string) => Promise<void>;
  onSaveActivity: (activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>) => Promise<void>;
  onUpdateActivity?: (activityId: string, patch: Partial<StudyActivityRecord>) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onImportBankDisciplines?: () => Promise<number>;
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
  onUpdateActivity,
  onDeleteActivity,
  onImportBankDisciplines,
  onOpenFullPlanner,
}: StudyBenchWorkspaceProps) {
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string | null>(null);
  const [editingDisciplineOpen, setEditingDisciplineOpen] = useState(false);
  const [showArchivedList, setShowArchivedList] = useState(false);
  const [showAllInCarousel, setShowAllInCarousel] = useState(false);
  const [importingBank, setImportingBank] = useState(false);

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
  const [newDiscIncludeInPlan, setNewDiscIncludeInPlan] = useState(true);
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

  const [showNewPlan, setShowNewPlan] = useState(false);
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanMode, setNewPlanMode] = useState<StudyPlanOrganizationMode>('cycle');
  const [newPlanRepeat, setNewPlanRepeat] = useState<StudyCycleRepeatMode>('auto_loop');
  const [newPlanCoverImageUrl, setNewPlanCoverImageUrl] = useState('');
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Registro rápido de atividade na matéria selecionada (realizada ou programada)
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [regDisciplineId, setRegDisciplineId] = useState('');
  const [regMode, setRegMode] = useState<'completed' | 'planned'>('completed');
  const [regSubject, setRegSubject] = useState('');
  const [regBlockType, setRegBlockType] = useState<StudyBlockType>('estudo');
  const [regMinutes, setRegMinutes] = useState('45');
  const [regQuestionsDone, setRegQuestionsDone] = useState('');
  const [regQuestionsCorrect, setRegQuestionsCorrect] = useState('');
  const [regMood, setRegMood] = useState<StudyMoodType>('disciplinado');
  const [regObjective, setRegObjective] = useState('');
  const [regPlannedDate, setRegPlannedDate] = useState('');
  const [regActualDate, setRegActualDate] = useState(() => formatLocalDateKey(new Date()));
  const [regNotes, setRegNotes] = useState('');
  const [savingReg, setSavingReg] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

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

  const planFilteredDisciplines = useMemo(() => {
    if (activePlan && activePlan.disciplineIds.length > 0) {
      const idSet = new Set(activePlan.disciplineIds);
      const filtered = activeDisciplines.filter((d) => idSet.has(d.id));
      if (filtered.length > 0) return filtered;
    }
    return activeDisciplines;
  }, [activePlan, activeDisciplines]);

  const carouselDisciplines = useMemo(() => {
    if (showAllInCarousel) return activeDisciplines;
    return planFilteredDisciplines;
  }, [showAllInCarousel, activeDisciplines, planFilteredDisciplines]);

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

  const cycleCurrentDisciplineId = useMemo(() => {
    if (!activePlan || activePlan.organizationMode !== 'cycle' || activePlan.cycle.isRoundCompleted) {
      return null;
    }
    return activePlan.cycle.items[activePlan.cycle.currentIndex]?.disciplineId ?? null;
  }, [activePlan]);

  const handleCreateQuickDiscipline = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDiscName.trim();
    if (!trimmed) {
      setDiscError('Informe o nome da disciplina.');
      return;
    }
    setDiscBusy(true);
    setDiscError(null);
    try {
      const linkPlanId = newDiscIncludeInPlan && activePlan ? activePlan.id : null;
      const created = await onCreateDiscipline({
        name: trimmed,
        code: newDiscCode.trim() || undefined,
        color: newDiscColor,
        coverStyle: newDiscCover,
        coverImageUrl: newDiscCoverImageUrl.trim() || undefined,
        hideCoverTitle: newDiscHideTitle,
        planId: linkPlanId,
      });
      if (created?.id) {
        if (!linkPlanId && activePlan && activePlan.disciplineIds.length > 0) {
          setShowAllInCarousel(true);
        }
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

  const handleCreateQuickPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlanName.trim();
    if (!trimmed) {
      setPlanError('Informe o nome do plano de estudos.');
      return;
    }
    setPlanBusy(true);
    setPlanError(null);
    try {
      const discIds = activeDisciplines.map((d) => d.id);
      await onCreatePlan({
        name: trimmed,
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
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Erro ao criar plano.');
    } finally {
      setPlanBusy(false);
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

  const openNewActivityForm = () => {
    setEditingActivityId(null);
    setRegDisciplineId(selectedDiscipline?.id ?? activeDisciplines[0]?.id ?? '');
    setRegMode('completed');
    setRegSubject('');
    setRegBlockType('estudo');
    setRegMinutes('45');
    setRegQuestionsDone('');
    setRegQuestionsCorrect('');
    setRegMood('disciplinado');
    setRegObjective('');
    setRegPlannedDate('');
    setRegActualDate(formatLocalDateKey(new Date()));
    setRegNotes('');
    setRegError(null);
    setShowRegisterForm(true);
  };

  const openEditActivityForm = (act: StudyActivityRecord) => {
    setEditingActivityId(act.id);
    setRegDisciplineId(act.disciplineId || selectedDiscipline?.id || activeDisciplines[0]?.id || '');
    setRegMode(act.actualDate ? 'completed' : 'planned');
    setRegSubject(act.subject || '');
    setRegBlockType(act.blockType || 'estudo');
    setRegMinutes(String(Math.max(1, Math.round((act.durationSeconds || 0) / 60))));
    setRegQuestionsDone(act.questionsDone !== undefined ? String(act.questionsDone) : '');
    setRegQuestionsCorrect(act.questionsCorrect !== undefined ? String(act.questionsCorrect) : '');
    setRegMood(act.mood || 'disciplinado');
    setRegObjective(act.objective || '');
    setRegPlannedDate(act.plannedDate || '');
    setRegActualDate(act.actualDate || '');
    setRegNotes(act.notes || '');
    setRegError(null);
    setShowRegisterForm(true);
  };

  const handleSaveManualActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetDisc =
      disciplines.find((d) => d.id === regDisciplineId) ?? selectedDiscipline;
    if (!targetDisc) return;
    const mins = Math.max(1, Math.round(Number(regMinutes) || 0));
    const qDone = regQuestionsDone.trim()
      ? Math.max(0, Math.round(Number(regQuestionsDone) || 0))
      : undefined;
    const qCorrect = regQuestionsCorrect.trim()
      ? Math.max(0, Math.round(Number(regQuestionsCorrect) || 0))
      : undefined;
    if (qDone !== undefined && qCorrect !== undefined && qCorrect > qDone) {
      setRegError('Acertos não podem ser maiores que o total de questões.');
      return;
    }
    const nowIso = new Date().toISOString();
    const startIso = new Date(Date.now() - mins * 60000).toISOString();
    const plannedDate = regPlannedDate.trim() || null;
    const actualDate =
      regMode === 'planned'
        ? regActualDate.trim() || null
        : regActualDate.trim() || formatLocalDateKey(new Date());
    setRegError(null);
    setSavingReg(true);
    try {
      if (editingActivityId && onUpdateActivity) {
        await onUpdateActivity(editingActivityId, {
          disciplineId: targetDisc.id,
          disciplineName: targetDisc.name,
          subject: regSubject.trim() || 'Estudo geral',
          blockType: regBlockType,
          durationSeconds: mins * 60,
          mood: regMood,
          objective: regObjective.trim() || undefined,
          plannedDate,
          actualDate,
          notes: regNotes.trim() || undefined,
          questionsDone: qDone,
          questionsCorrect: qCorrect,
        });
      } else {
        await onSaveActivity({
          planId: activePlan?.id ?? null,
          disciplineId: targetDisc.id,
          disciplineName: targetDisc.name,
          subject: regSubject.trim() || 'Estudo geral',
          blockType: regBlockType,
          durationSeconds: mins * 60,
          pausedSeconds: 0,
          mood: regMood,
          objective: regObjective.trim() || undefined,
          plannedDate,
          actualDate,
          startedAt: startIso,
          endedAt: nowIso,
          notes: regNotes.trim() || undefined,
          cycleRound: activePlan?.organizationMode === 'cycle' ? activePlan.cycle.currentRound : null,
          questionsDone: qDone,
          questionsCorrect: qCorrect,
        });
      }
      setEditingActivityId(null);
      setRegSubject('');
      setRegObjective('');
      setRegQuestionsDone('');
      setRegQuestionsCorrect('');
      setRegNotes('');
      setRegPlannedDate('');
      setShowRegisterForm(false);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Erro ao registrar atividade.');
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
      const refDate = a.actualDate || a.plannedDate || '';
      if (minDate && (!refDate || refDate < minDate)) return false;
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
    const uniqueDays = new Set<string>();
    const byBlock: Record<StudyBlockType, number> = {
      revisao: 0,
      estudo: 0,
      questoes: 0,
      retomada: 0,
    };

    for (const a of filteredActivities) {
      if (a.actualDate) {
        totalSec += a.durationSeconds || 0;
        totalQuestions += a.questionsDone || 0;
        uniqueDays.add(a.actualDate);
      }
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
    <section className="card-editorial p-5 flex flex-col justify-between h-full min-h-[430px] sm:min-h-[500px] gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 size={14} className="text-sky-400/90" />
          <h3 className="text-sm font-light tracking-tight text-white">Desempenho Comparativo</h3>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={filterCycleRound}
            onChange={(e) => setFilterCycleRound(e.target.value)}
            className="rounded-lg bg-[#090e1a] border border-white/[0.08] px-2 py-1 text-[11px] font-light text-slate-300 focus:outline-none max-w-[130px]"
          >
            <option value="all">Todos ciclos</option>
            {activePlan && <option value="active_plan">Plano ativo</option>}
            {availableCycleRounds.map((r) => (
              <option key={r} value={`round_${r}`}>
                Volta {r}
              </option>
            ))}
          </select>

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
      {/* ── BARRA COMPACTA DE PLANO & MATÉRIAS ── */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 card-editorial px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {activePlan?.coverImageUrl && (
            <img
              src={activePlan.coverImageUrl}
              alt={activePlan.name}
              className="w-7 h-7 rounded-lg object-cover border border-white/[0.15]"
            />
          )}
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#080d1a] border border-white/[0.12] border-b-2 px-3 py-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <select
              value={activePlan?.id ?? ''}
              onChange={(e) => onSetActivePlan(e.target.value || null)}
              className="bg-transparent text-xs font-light tracking-wide text-white focus:outline-none cursor-pointer"
            >
              {plans.length === 0 ? (
                <option value="" className="bg-[#080e1c]">
                  Geral ({activeDisciplines.length} matérias)
                </option>
              ) : (
                plans.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#080e1c]">
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </div>
          {activePlan && (
            <label className="btn-carton px-2.5 py-1.5 bg-white/[0.03] hover:bg-white/[0.07] text-xs font-light text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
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
            onClick={() => {
              setPlanError(null);
              setShowNewPlan((v) => !v);
            }}
            className="btn-carton px-2.5 py-1.5 bg-white/[0.03] hover:bg-white/[0.07] text-xs font-light text-slate-200 inline-flex items-center gap-1"
          >
            <Plus size={12} />
            Plano
          </button>
          <button
            type="button"
            onClick={() => {
              setDiscError(null);
              setShowNewDisc((v) => !v);
            }}
            className="btn-carton px-2.5 py-1.5 bg-white/[0.03] hover:bg-white/[0.07] text-xs font-light text-slate-200 inline-flex items-center gap-1"
          >
            <Plus size={12} />
            Disciplina
          </button>
          {activePlan && activeDisciplines.length > planFilteredDisciplines.length && (
            <button
              type="button"
              onClick={() => setShowAllInCarousel((v) => !v)}
              className={`btn-carton px-2.5 py-1.5 text-xs font-light inline-flex items-center gap-1 ${
                showAllInCarousel
                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                  : 'bg-white/[0.03] hover:bg-white/[0.07] text-slate-300'
              }`}
              title="Alternar entre matérias do plano ativo e todas as matérias cadastradas"
            >
              <Layers size={12} />
              {showAllInCarousel
                ? `Todas (${activeDisciplines.length})`
                : `No plano (${planFilteredDisciplines.length}/${activeDisciplines.length})`}
            </button>
          )}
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
            {activePlan && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newDiscIncludeInPlan}
                  onChange={(e) => setNewDiscIncludeInPlan(e.target.checked)}
                  className="rounded border-white/20 bg-[#0c1322] text-emerald-500 focus:ring-0"
                />
                <span>Incluir em &ldquo;{activePlan.name}&rdquo;</span>
              </label>
            )}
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
              disabled={planBusy}
              className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white"
            >
              {planBusy ? 'Salvando...' : 'Criar'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPlanError(null);
                setShowNewPlan(false);
              }}
              className="px-2 py-1.5 text-xs text-slate-400 hover:text-white"
            >
              Fechar
            </button>
          </div>
          {planError && (
            <div className="sm:col-span-12 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
              {planError}
            </div>
          )}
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
                  <label className="block text-[10px] text-slate-400 mb-1">Cor do livro</label>
                  <div className="flex flex-wrap gap-1.5 py-1.5">
                    {DISCIPLINE_COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setEditColor(c.id)}
                        className={`w-4 h-4 rounded-full ${c.dotCls} ${
                          editColor === c.id ? 'ring-2 ring-white scale-110' : 'opacity-60'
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
        cycleCurrentDisciplineId={cycleCurrentDisciplineId}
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

      {/* ── LINHA INFERIOR: HISTÓRICO RECENTE LIMPO (7 COLS) + RESUMO GERAL (5 COLS) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <section className="lg:col-span-7 card-editorial p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <History size={15} className="text-amber-300/90" />
              <h3 className="text-sm font-light tracking-tight text-white">Histórico Recente</h3>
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

            <div className="flex items-center gap-3">
              {selectedDiscipline && (
                <button
                  type="button"
                  onClick={() => {
                    if (showRegisterForm && !editingActivityId) {
                      setShowRegisterForm(false);
                    } else {
                      openNewActivityForm();
                    }
                  }}
                  className="btn-carton px-3 py-1 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-xs font-light text-emerald-200 inline-flex items-center gap-1.5"
                >
                  <Plus size={12} />
                  Registrar / Programar
                </button>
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

        {/* Formulário de registro rápido ou edição (realizada ou programada) */}
        {showRegisterForm && (selectedDiscipline || editingActivityId) && (
          <form
            onSubmit={handleSaveManualActivity}
            className="card-carton bg-[#090f1d] border-emerald-500/35 p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium tracking-wide text-slate-200">
                  {editingActivityId ? 'Editar registro' : 'Novo registro'}
                </span>
                <select
                  value={regDisciplineId || selectedDiscipline?.id || ''}
                  onChange={(e) => setRegDisciplineId(e.target.value)}
                  className="rounded-md bg-[#0d1526] border border-white/[0.12] px-2 py-1 text-[11px] font-light text-slate-200 focus:outline-none"
                >
                  {disciplines.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="inline-flex rounded-lg bg-[#0c1322] border border-white/[0.12] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setRegMode('completed');
                    if (!regActualDate) setRegActualDate(formatLocalDateKey(new Date()));
                  }}
                  className={`px-2.5 py-1 rounded-md font-light inline-flex items-center gap-1 transition-colors ${
                    regMode === 'completed'
                      ? 'bg-emerald-600/85 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Check size={11} />
                  Já realizada
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRegMode('planned');
                    setRegActualDate('');
                    if (!regPlannedDate) setRegPlannedDate(formatLocalDateKey(new Date()));
                  }}
                  className={`px-2.5 py-1 rounded-md font-light inline-flex items-center gap-1 transition-colors ${
                    regMode === 'planned'
                      ? 'bg-amber-600/85 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <CalendarClock size={11} />
                  Programar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1 font-light">Assunto</label>
                <input
                  type="text"
                  value={regSubject}
                  onChange={(e) => setRegSubject(e.target.value)}
                  placeholder="Ex: Crase, Copom..."
                  className="w-full rounded-lg bg-[#0d1526] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-white focus:outline-none focus:border-sky-500/60"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1 font-light">Bloco</label>
                <select
                  value={regBlockType}
                  onChange={(e) => setRegBlockType(e.target.value as StudyBlockType)}
                  className="w-full rounded-lg bg-[#0d1526] border border-white/[0.1] px-2 py-1.5 text-xs font-light text-white focus:outline-none"
                >
                  {STUDY_BLOCK_OPTIONS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1 font-light">Minutos</label>
                <input
                  type="number"
                  min={1}
                  value={regMinutes}
                  onChange={(e) => setRegMinutes(e.target.value)}
                  className="w-full rounded-lg bg-[#0d1526] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-amber-300/90 mb-1 font-light">Data desejada</label>
                <input
                  type="date"
                  value={regPlannedDate}
                  onChange={(e) => setRegPlannedDate(e.target.value)}
                  className="w-full rounded-lg bg-[#0d1526] border border-amber-500/25 px-2 py-1.5 text-[11px] font-light text-white focus:outline-none focus:border-amber-400/60"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-emerald-300/90 mb-1 font-light">Data realizada</label>
                <input
                  type="date"
                  value={regActualDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRegActualDate(val);
                    setRegMode(val ? 'completed' : 'planned');
                  }}
                  className="w-full rounded-lg bg-[#0d1526] border border-emerald-500/25 px-2 py-1.5 text-[11px] font-light text-white focus:outline-none focus:border-emerald-400/60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1 font-light">Questões</label>
                <input
                  type="number"
                  min={0}
                  value={regQuestionsDone}
                  onChange={(e) => setRegQuestionsDone(e.target.value)}
                  placeholder="Ex: 20"
                  className="w-full rounded-lg bg-[#0d1526] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1 font-light">Acertos</label>
                <input
                  type="number"
                  min={0}
                  value={regQuestionsCorrect}
                  onChange={(e) => setRegQuestionsCorrect(e.target.value)}
                  placeholder="Ex: 16"
                  className="w-full rounded-lg bg-[#0d1526] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1 font-light">Humor</label>
                <select
                  value={regMood}
                  onChange={(e) => setRegMood(e.target.value as StudyMoodType)}
                  className="w-full rounded-lg bg-[#0d1526] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-white focus:outline-none"
                >
                  {STUDY_MOOD_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1 font-light">Objetivo</label>
                <input
                  type="text"
                  value={regObjective}
                  onChange={(e) => setRegObjective(e.target.value)}
                  placeholder="Ex: Entender juros compostos e resolver 20 questões"
                  className="w-full rounded-lg bg-[#0d1526] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-white focus:outline-none focus:border-sky-500/60"
                />
              </div>
            </div>

            {regError && (
              <p className="text-xs text-rose-400">{regError}</p>
            )}

            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={regNotes}
                onChange={(e) => setRegNotes(e.target.value)}
                placeholder="Observações (opcional)..."
                className="flex-1 rounded-lg bg-[#0d1526] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setRegError(null);
                  setEditingActivityId(null);
                  setShowRegisterForm(false);
                }}
                className="px-3 py-1.5 text-xs font-light text-slate-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingReg}
                className={`btn-carton px-4 py-1.5 text-xs font-light text-white inline-flex items-center gap-1.5 ${
                  regMode === 'planned' && !regActualDate
                    ? 'bg-amber-600/90 hover:bg-amber-500 border-amber-400/50'
                    : 'bg-emerald-600/90 hover:bg-emerald-500 border-emerald-400/50'
                }`}
              >
                <Save size={13} />
                {savingReg
                  ? 'Salvando...'
                  : editingActivityId
                  ? 'Salvar alterações'
                  : regMode === 'planned' && !regActualDate
                  ? 'Programar'
                  : 'Salvar'}
              </button>
            </div>
          </form>
        )}

        {filteredActivities.length === 0 ? (
          <p className="text-xs font-light text-slate-500 py-8 text-center">
            Nenhuma atividade registrada ainda.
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
                {filteredActivities.slice(0, 6).map((act) => {
                  const disc = disciplines.find((d) => d.id === act.disciplineId);
                  const blockMeta = getStudyBlockMeta(act.blockType);
                  const mins = Math.max(1, Math.round((act.durationSeconds || 0) / 60));
                  const isPlannedOnly = !act.actualDate;
                  const moodEmoji =
                    act.mood === 'feliz' || act.mood === 'motivado'
                      ? '😄'
                      : act.mood === 'disciplinado' || act.mood === 'focado'
                      ? '🙂'
                      : act.mood === 'cansado'
                      ? '😴'
                      : act.mood === 'ansioso' || act.mood === 'desanimado' || act.mood === 'triste'
                      ? '😟'
                      : '😐';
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
                      <td className="py-2.5 pr-3 font-light text-slate-300 truncate max-w-[150px]">
                        {act.subject}
                      </td>
                      <td className="py-2.5 pr-3 font-light text-slate-300">{blockMeta.label}</td>
                      <td className="py-2.5 pr-3 font-light text-slate-300 tabular-nums">{mins} min</td>
                      <td
                        className="py-2.5 pr-3 text-center text-sm"
                        title={getMoodMeta(act.mood).label}
                      >
                        {moodEmoji}
                      </td>
                      <td className="py-2.5 text-right font-light text-slate-300">
                        <span className="inline-flex items-center justify-end gap-2 max-w-[210px]">
                          <span className="truncate">{act.objective || '—'}</span>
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
            <div className="card-carton bg-[#0b1222] p-3 text-center">
              <span className="block text-xl font-extralight tracking-tight text-purple-300">{plans.length}</span>
              <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Planos</span>
            </div>
            <div className="card-carton bg-[#0b1222] p-3 text-center">
              <span className="block text-xl font-extralight tracking-tight text-emerald-300">{activities.length}</span>
              <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Sessões</span>
            </div>
            <div className="card-carton bg-[#0b1222] p-3 text-center">
              <span className="block text-xl font-extralight tracking-tight text-amber-300">
                {metrics.cycleProgress !== null ? `${metrics.cycleProgress}%` : '—'}
              </span>
              <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Conclusão</span>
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
    </div>
  );
}
