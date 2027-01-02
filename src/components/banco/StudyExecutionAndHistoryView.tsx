'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Folder,
  FolderOpen,
  FolderTree,
  LayoutList,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  formatDateBrShort,
  formatDurationSeconds,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  getStudyBlockMeta,
  STUDY_BLOCK_OPTIONS,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyDiscipline,
  type StudyPlan,
} from '@/types/studyPlanner';
import penguinRevisaoImg from '@/assets/images/penguin_block_revisao_1796570794210.jpg';
import penguinEstudoImg from '@/assets/images/penguin_block_estudo_1796570794845.jpg';
import penguinQuestoesImg from '@/assets/images/penguin_block_questoes_1796570795926.jpg';
import penguinRetomadaImg from '@/assets/images/penguin_block_retomada_1796570796340.jpg';
import StudyActivityFormModal from './StudyActivityFormModal';

type ActivityScope = 'all' | 'overdue' | 'planned' | 'completed';
type ActivitySort = 'priority' | 'date' | 'discipline' | 'time';

function ActivityTreeBranchItem({
  isFirst = false,
  isLast = false,
  elbowCenterPx = 18,
  lineCls = 'border-white/[0.14]',
  stemCls = 'bg-white/[0.14]',
  children,
}: {
  isFirst?: boolean;
  isLast?: boolean;
  elbowCenterPx?: number;
  lineCls?: string;
  stemCls?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative pl-3.5 sm:pl-6">
      <span
        aria-hidden="true"
        style={{
          top: isFirst ? '-6px' : '0px',
          height: isFirst ? `${elbowCenterPx + 6}px` : `${elbowCenterPx}px`,
        }}
        className={`pointer-events-none absolute left-1.5 sm:left-2.5 w-2.5 sm:w-3.5 border-l border-b ${lineCls} rounded-bl-lg`}
      />
      {!isLast && (
        <span
          aria-hidden="true"
          style={{ top: `${elbowCenterPx}px` }}
          className={`pointer-events-none absolute left-1.5 sm:left-2.5 -bottom-1.5 w-px ${stemCls}`}
        />
      )}
      {children}
    </div>
  );
}

function shiftLocalDateKey(baseDateKey: string, deltaDays: number): string {
  const parts = baseDateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + deltaDays);
    return formatLocalDateKey(fallback);
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  return formatLocalDateKey(d);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isValidDateKey(val: string): boolean {
  return ISO_DATE_RE.test(val);
}

function getActivityBlockSummary(act: StudyActivityRecord): {
  isMixed: boolean;
  label: string;
} {
  const topics = getActivityTopics(act);
  const blocks = new Set<StudyBlockType>(
    topics.length > 0 ? topics.map((t) => t.blockType ?? act.blockType) : [act.blockType]
  );
  if (blocks.size > 1) {
    return { isMixed: true, label: 'Misto' };
  }
  const sole = Array.from(blocks)[0] ?? act.blockType;
  return { isMixed: false, label: getStudyBlockMeta(sole).label };
}

function activityHasBlock(act: StudyActivityRecord, block: StudyBlockType): boolean {
  if (act.blockType === block) return true;
  return getActivityTopics(act).some((t) => (t.blockType ?? act.blockType) === block);
}

function getActivityOperationalStatus(
  act: StudyActivityRecord,
  todayKey: string
): {
  key: 'completed' | 'overdue' | 'today' | 'upcoming' | 'unscheduled';
  label: string;
  priority: number;
  textCls: string;
  rowCls: string;
  dotCls: string;
} {
  if (act.actualDate) {
    return {
      key: 'completed',
      label: 'Concluída',
      priority: 4,
      textCls: 'text-emerald-300',
      rowCls: 'hover:bg-white/[0.025]',
      dotCls: 'bg-emerald-400',
    };
  }
  if (act.plannedDate && act.plannedDate < todayKey) {
    return {
      key: 'overdue',
      label: 'Atrasada',
      priority: 0,
      textCls: 'text-rose-300',
      rowCls: 'bg-rose-500/[0.035] hover:bg-rose-500/[0.065]',
      dotCls: 'bg-rose-400',
    };
  }
  if (act.plannedDate === todayKey) {
    return {
      key: 'today',
      label: 'Hoje',
      priority: 1,
      textCls: 'text-amber-200',
      rowCls: 'bg-amber-500/[0.025] hover:bg-amber-500/[0.055]',
      dotCls: 'bg-amber-400',
    };
  }
  if (act.plannedDate) {
    return {
      key: 'upcoming',
      label: 'Programada',
      priority: 2,
      textCls: 'text-slate-300',
      rowCls: 'hover:bg-white/[0.025]',
      dotCls: 'bg-sky-400/80',
    };
  }
  return {
    key: 'unscheduled',
    label: 'Sem data',
    priority: 3,
    textCls: 'text-slate-400',
    rowCls: 'hover:bg-white/[0.025]',
    dotCls: 'bg-slate-500',
  };
}

function formatTopicBreakdown(act: StudyActivityRecord): string | null {
  const actTopics = getActivityTopics(act);
  const blockSummary = getActivityBlockSummary(act);
  const hasPerTopicBlocks =
    blockSummary.isMixed ||
    actTopics.some((t) => Boolean(t.blockType && t.blockType !== act.blockType));
  const hasTopicBreakdown =
    hasPerTopicBlocks ||
    (actTopics.length >= 2 && actTopics.some((t) => t.durationSeconds > 0));
  if (!hasTopicBreakdown) return null;

  return actTopics
    .map((t) => {
      const tBlock = getStudyBlockMeta(t.blockType ?? act.blockType).label;
      if (hasPerTopicBlocks) {
        return t.durationSeconds > 0
          ? `${t.name} (${tBlock} · ${formatDurationSeconds(t.durationSeconds)})`
          : `${t.name} (${tBlock})`;
      }
      return t.durationSeconds > 0
        ? `${t.name} ${formatDurationSeconds(t.durationSeconds)}`
        : t.name;
    })
    .join(' · ');
}

function matchesSearchQuery(
  act: StudyActivityRecord,
  query: string,
  disciplineById: Map<string, StudyDiscipline>
): boolean {
  if (!query) return true;
  const disc = disciplineById.get(act.disciplineId);
  const matchesSubject = act.subject.toLowerCase().includes(query);
  const matchesDisc = act.disciplineName.toLowerCase().includes(query);
  const matchesTopic = getActivityTopics(act).some(
    (t) =>
      t.name.toLowerCase().includes(query) ||
      (t.parentTopic && t.parentTopic.toLowerCase().includes(query)) ||
      (disc?.subtopicsByTopic &&
        Object.entries(disc.subtopicsByTopic).some(
          ([pKey, subs]) =>
            pKey.toLowerCase().includes(query) &&
            Array.isArray(subs) &&
            subs.some((s) => s.trim().toLowerCase() === t.name.trim().toLowerCase())
        ))
  );
  const matchesWeakPoint = getActivityWeakPoints(act).some((w) =>
    w.toLowerCase().includes(query)
  );
  return matchesSubject || matchesDisc || matchesTopic || matchesWeakPoint;
}

const BLOCK_CARD_VISUALS: Record<
  StudyBlockType,
  {
    imageSrc: string;
    imageAlt: string;
    idleSurface: string;
    activeSurface: string;
    idleFadeToCls: string;
    activeFadeToCls: string;
    idleBorder: string;
    activeBorder: string;
    accentTextCls: string;
  }
> = {
  revisao: {
    imageSrc: penguinRevisaoImg.src,
    imageAlt: 'Pinguim segurando livro azul com ícones de revisão',
    idleSurface: 'bg-[#1a1b20]',
    activeSurface: 'bg-[#1e242c]',
    idleFadeToCls: 'from-[#1a1b20]/0 via-[#1a1b20]/70 to-[#1a1b20]',
    activeFadeToCls: 'from-[#1e242c]/0 via-[#1e242c]/70 to-[#1e242c]',
    idleBorder: 'border-[#2a2c34] hover:border-[#3b3f4a]',
    activeBorder: 'border-[#4d6379]',
    accentTextCls: 'text-[#9eb4c8]',
  },
  estudo: {
    imageSrc: penguinEstudoImg.src,
    imageAlt: 'Pinguim estudando no notebook com lâmpada de ideia',
    idleSurface: 'bg-[#1a1b20]',
    activeSurface: 'bg-[#1e222c]',
    idleFadeToCls: 'from-[#1a1b20]/0 via-[#1a1b20]/70 to-[#1a1b20]',
    activeFadeToCls: 'from-[#1e222c]/0 via-[#1e222c]/70 to-[#1e222c]',
    idleBorder: 'border-[#2a2c34] hover:border-[#3b3f4a]',
    activeBorder: 'border-[#50607c]',
    accentTextCls: 'text-[#a3b2cc]',
  },
  questoes: {
    imageSrc: penguinQuestoesImg.src,
    imageAlt: 'Pinguim escrevendo em caderno com lista de questões',
    idleSurface: 'bg-[#1a1b20]',
    activeSurface: 'bg-[#221f2a]',
    idleFadeToCls: 'from-[#1a1b20]/0 via-[#1a1b20]/70 to-[#1a1b20]',
    activeFadeToCls: 'from-[#221f2a]/0 via-[#221f2a]/70 to-[#221f2a]',
    idleBorder: 'border-[#2a2c34] hover:border-[#3b3f4a]',
    activeBorder: 'border-[#645979]',
    accentTextCls: 'text-[#b5aac9]',
  },
  retomada: {
    imageSrc: penguinRetomadaImg.src,
    imageAlt: 'Pinguim lendo livro laranja com relógio de retomada',
    idleSurface: 'bg-[#1a1b20]',
    activeSurface: 'bg-[#24201b]',
    idleFadeToCls: 'from-[#1a1b20]/0 via-[#1a1b20]/70 to-[#1a1b20]',
    activeFadeToCls: 'from-[#24201b]/0 via-[#24201b]/70 to-[#24201b]',
    idleBorder: 'border-[#2a2c34] hover:border-[#3b3f4a]',
    activeBorder: 'border-[#73604c]',
    accentTextCls: 'text-[#c8b298]',
  },
};

function buildFolderTree(
  items: StudyActivityRecord[],
  disciplineById: Map<string, StudyDiscipline>
) {
  const discMap = new Map<
    string,
    {
      disciplineId: string;
      disciplineName: string;
      color?: string;
      totalCount: number;
      totalSeconds: number;
      blockCounts: Record<StudyBlockType, number>;
      items: StudyActivityRecord[];
    }
  >();

  for (const act of items) {
    const disc = disciplineById.get(act.disciplineId);
    const discName = disc?.name ?? act.disciplineName ?? 'Sem disciplina';
    let bucket = discMap.get(act.disciplineId);
    if (!bucket) {
      bucket = {
        disciplineId: act.disciplineId,
        disciplineName: discName,
        color: disc?.color,
        totalCount: 0,
        totalSeconds: 0,
        blockCounts: { revisao: 0, estudo: 0, questoes: 0, retomada: 0 },
        items: [],
      };
      discMap.set(act.disciplineId, bucket);
    }
    bucket.totalCount += 1;
    bucket.totalSeconds += Math.max(0, act.durationSeconds || 0);
    bucket.blockCounts[act.blockType] = (bucket.blockCounts[act.blockType] || 0) + 1;
    bucket.items.push(act);
  }

  return Array.from(discMap.values()).sort((a, b) =>
    a.disciplineName.localeCompare(b.disciplineName, 'pt-BR')
  );
}

interface StudyExecutionAndHistoryViewProps {
  disciplines: StudyDiscipline[];
  plans: StudyPlan[];
  activePlanId: string | null;
  activities: StudyActivityRecord[];
  preselectedExecution: {
    planId?: string | null;
    disciplineId?: string;
    subjectHint?: string;
    plannedDate?: string | null;
    cycleRound?: number | null;
  } | null;
  onClearPreselection: () => void;
  onSaveActivity: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>
  ) => Promise<StudyActivityRecord | void>;
  onUpdateActivity?: (activityId: string, patch: Partial<StudyActivityRecord>) => Promise<void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onUpdateDiscipline?: (id: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onCreateDiscipline?: (input: {
    name: string;
    color?: string;
    subjects?: string[];
  }) => Promise<StudyDiscipline | void>;
  activeTimerActivityId?: string | null;
  onStartTimerForActivity?: (activity: StudyActivityRecord) => void;
  onGoToPlans: () => void;
}

export default function StudyExecutionAndHistoryView({
  disciplines,
  activities,
  preselectedExecution,
  onClearPreselection,
  onSaveActivity,
  onUpdateActivity,
  onDeleteActivity,
  onUpdateDiscipline,
  onCreateDiscipline,
  activeTimerActivityId,
  onStartTimerForActivity,
  onGoToPlans,
}: StudyExecutionAndHistoryViewProps) {
  const [historySearch, setHistorySearch] = useState(
    () => preselectedExecution?.subjectHint || ''
  );
  const [historyDiscFilter, setHistoryDiscFilter] = useState<string>(
    () => preselectedExecution?.disciplineId || 'all'
  );
  const [historyBlockFilter, setHistoryBlockFilter] = useState<StudyBlockType | 'all'>('all');
  const [historyScope, setHistoryScope] = useState<ActivityScope>('all');
  const [historyViewMode, setHistoryViewMode] = useState<'list' | 'tree'>('tree');
  const [sortBy, setSortBy] = useState<ActivitySort>('priority');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showCustomRange, setShowCustomRange] = useState(false);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>(() => ({
    'root:planned': true,
    'root:completed': true,
    ...(preselectedExecution?.disciplineId
      ? {
          [`disc:planned:${preselectedExecution.disciplineId}`]: true,
          [`disc:completed:${preselectedExecution.disciplineId}`]: true,
        }
      : {}),
  }));
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyActivityId, setBusyActivityId] = useState<string | null>(null);

  const [insightsTab, setInsightsTab] = useState<'topics' | 'weak'>('topics');
  const [topicRankingSort, setTopicRankingSort] = useState<'count' | 'time'>('count');
  const [topicRankingOnlyRevisions, setTopicRankingOnlyRevisions] = useState(false);
  const [topicRankingExpanded, setTopicRankingExpanded] = useState(false);
  const [weakPointRankingExpanded, setWeakPointRankingExpanded] = useState(false);

  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [activityModalMode, setActivityModalMode] = useState<'completed' | 'planned'>('completed');
  const [activityModalDisciplineId, setActivityModalDisciplineId] = useState<string | undefined>(
    undefined
  );
  const [editingActivity, setEditingActivity] = useState<StudyActivityRecord | null>(null);

  const activeDisciplines = useMemo(
    () => disciplines.filter((d) => !d.archived),
    [disciplines]
  );

  const disciplineById = useMemo(() => {
    const map = new Map<string, StudyDiscipline>();
    for (const d of disciplines) map.set(d.id, d);
    return map;
  }, [disciplines]);

  const [lastPreselected, setLastPreselected] = useState(preselectedExecution);
  if (preselectedExecution !== lastPreselected) {
    setLastPreselected(preselectedExecution);
    if (preselectedExecution) {
      if (preselectedExecution.disciplineId) {
        setHistoryDiscFilter(preselectedExecution.disciplineId);
        setExpandedNodes((prev) => ({
          ...prev,
          'root:planned': true,
          'root:completed': true,
          [`disc:planned:${preselectedExecution.disciplineId}`]: true,
          [`disc:completed:${preselectedExecution.disciplineId}`]: true,
        }));
      }
      if (preselectedExecution.subjectHint !== undefined) {
        setHistorySearch(preselectedExecution.subjectHint);
      }
    }
  }

  useEffect(() => {
    if (!preselectedExecution) return;
    onClearPreselection();
  }, [preselectedExecution, onClearPreselection]);

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const yesterdayKey = useMemo(() => shiftLocalDateKey(todayKey, -1), [todayKey]);
  const last7FromKey = useMemo(() => shiftLocalDateKey(todayKey, -6), [todayKey]);
  const monthStartKey = useMemo(() => `${todayKey.slice(0, 7)}-01`, [todayKey]);

  const openEditRecord = (act: StudyActivityRecord) => {
    setEditingActivity(act);
    setActivityModalMode(act.actualDate ? 'completed' : 'planned');
    setActivityModalDisciplineId(act.disciplineId);
    setActivityModalOpen(true);
  };

  const openNewRecord = (mode: 'completed' | 'planned', discId?: string) => {
    setEditingActivity(null);
    setActivityModalMode(mode);
    setActivityModalDisciplineId(discId);
    setActivityModalOpen(true);
  };

  const handleQuickComplete = async (act: StudyActivityRecord) => {
    if (!onUpdateActivity) return;
    setBusyActivityId(act.id);
    try {
      await onUpdateActivity(act.id, { actualDate: todayKey });
    } finally {
      setBusyActivityId(null);
    }
  };

  const handleConfirmDelete = async (activityId: string) => {
    setBusyActivityId(activityId);
    try {
      await onDeleteActivity(activityId);
      setConfirmDeleteId(null);
    } finally {
      setBusyActivityId(null);
    }
  };

  const toggleTreeNode = (nodeKey: string) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [nodeKey]: !prev[nodeKey],
    }));
  };

  const [effectiveDateFrom, effectiveDateTo] = useMemo(() => {
    const f = isValidDateKey(dateFrom) ? dateFrom : '';
    const t = isValidDateKey(dateTo) ? dateTo : '';
    if (f && t && f > t) return [t, f] as const;
    return [f, t] as const;
  }, [dateFrom, dateTo]);

  const isSingleDay = Boolean(
    effectiveDateFrom && effectiveDateTo && effectiveDateFrom === effectiveDateTo
  );
  const singleDayLabel = isSingleDay
    ? effectiveDateFrom === todayKey
      ? 'Hoje'
      : effectiveDateFrom === yesterdayKey
        ? 'Ontem'
        : formatDateBrShort(effectiveDateFrom)
    : '';

  const isPreset7d =
    effectiveDateFrom === last7FromKey && effectiveDateTo === todayKey;
  const isPresetMonth =
    effectiveDateFrom === monthStartKey && effectiveDateTo === todayKey;
  const isCustomRangeActive = Boolean(
    (effectiveDateFrom || effectiveDateTo) &&
      !isSingleDay &&
      !isPreset7d &&
      !isPresetMonth
  );

  const selectSingleDay = (dayKey: string) => {
    if (!isValidDateKey(dayKey)) return;
    setDateFrom(dayKey);
    setDateTo(dayKey);
    setShowCustomRange(false);
  };

  const clearDateFilter = () => {
    setDateFrom('');
    setDateTo('');
    setShowCustomRange(false);
  };

  const stepSingleDay = (deltaDays: number) => {
    const baseKey = isSingleDay
      ? effectiveDateFrom
      : deltaDays < 0
        ? todayKey
        : yesterdayKey;
    selectSingleDay(shiftLocalDateKey(baseKey, deltaDays));
  };

  const handleSelectDisciplineTab = (discId: string) => {
    if (discId === 'all') {
      setHistoryDiscFilter('all');
      return;
    }
    const nextId = historyDiscFilter === discId ? 'all' : discId;
    setHistoryDiscFilter(nextId);
    if (nextId !== 'all') {
      setExpandedNodes((prev) => ({
        ...prev,
        'root:planned': true,
        'root:completed': true,
        [`disc:planned:${nextId}`]: true,
        [`disc:completed:${nextId}`]: true,
      }));
    }
  };

  const clearAllHistoryFilters = () => {
    setHistorySearch('');
    setHistoryDiscFilter('all');
    setHistoryBlockFilter('all');
    setHistoryScope('all');
    setDateFrom('');
    setDateTo('');
    setShowCustomRange(false);
  };

  const activeFilterCount =
    (historySearch.trim() ? 1 : 0) +
    (historyDiscFilter !== 'all' ? 1 : 0) +
    (historyBlockFilter !== 'all' ? 1 : 0) +
    (historyScope !== 'all' ? 1 : 0) +
    (effectiveDateFrom || effectiveDateTo ? 1 : 0);

  // KPIs operacionais globais (atrasadas e hoje sempre visíveis independente da janela de data)
  const operationalAlerts = useMemo(() => {
    let overdueCount = 0;
    let dueTodayCount = 0;
    let doneTodayCount = 0;
    let doneTodaySeconds = 0;

    for (const act of activities) {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) continue;
      if (act.actualDate === todayKey) {
        doneTodayCount += 1;
        doneTodaySeconds += Math.max(0, act.durationSeconds || 0);
      } else if (!act.actualDate && act.plannedDate) {
        if (act.plannedDate < todayKey) overdueCount += 1;
        else if (act.plannedDate === todayKey) dueTodayCount += 1;
      }
    }
    return { overdueCount, dueTodayCount, doneTodayCount, doneTodaySeconds };
  }, [activities, historyDiscFilter, todayKey]);

  // Contagem por matéria para as abas/pastinhas alternantes (considerando busca, bloco e data)
  const disciplineTabs = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const countMap = new Map<string, { count: number; overdueCount: number }>();
    let totalMatching = 0;
    let totalOverdue = 0;

    for (const act of activities) {
      if (historyBlockFilter !== 'all' && !activityHasBlock(act, historyBlockFilter)) continue;
      const actDateKey = act.actualDate || act.plannedDate || '';
      if (effectiveDateFrom && (!actDateKey || actDateKey < effectiveDateFrom)) continue;
      if (effectiveDateTo && (!actDateKey || actDateKey > effectiveDateTo)) continue;
      if (!matchesSearchQuery(act, q, disciplineById)) continue;

      totalMatching += 1;
      const isOverdue = !act.actualDate && Boolean(act.plannedDate && act.plannedDate < todayKey);
      if (isOverdue) totalOverdue += 1;

      const cur = countMap.get(act.disciplineId) ?? { count: 0, overdueCount: 0 };
      cur.count += 1;
      if (isOverdue) cur.overdueCount += 1;
      countMap.set(act.disciplineId, cur);
    }

    const tabs: {
      id: string;
      name: string;
      code?: string;
      color?: string;
      count: number;
      overdueCount: number;
    }[] = [];

    const included = new Set<string>();
    for (const d of activeDisciplines) {
      const stats = countMap.get(d.id) ?? { count: 0, overdueCount: 0 };
      tabs.push({
        id: d.id,
        name: d.name,
        code: d.code,
        color: d.color,
        count: stats.count,
        overdueCount: stats.overdueCount,
      });
      included.add(d.id);
    }

    for (const [discId, stats] of countMap.entries()) {
      if (included.has(discId)) continue;
      const disc = disciplineById.get(discId);
      tabs.push({
        id: discId,
        name: disc?.name ?? 'Disciplina',
        code: disc?.code,
        color: disc?.color,
        count: stats.count,
        overdueCount: stats.overdueCount,
      });
    }

    return { tabs, totalMatching, totalOverdue };
  }, [
    activities,
    activeDisciplines,
    disciplineById,
    historyBlockFilter,
    historySearch,
    effectiveDateFrom,
    effectiveDateTo,
    todayKey,
  ]);

  const blockTotalCounts = useMemo(() => {
    const counts: Record<StudyBlockType, number> = {
      revisao: 0,
      estudo: 0,
      questoes: 0,
      retomada: 0,
    };
    const q = historySearch.trim().toLowerCase();
    for (const act of activities) {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) continue;
      const actDateKey = act.actualDate || act.plannedDate || '';
      if (effectiveDateFrom && (!actDateKey || actDateKey < effectiveDateFrom)) continue;
      if (effectiveDateTo && (!actDateKey || actDateKey > effectiveDateTo)) continue;
      if (!matchesSearchQuery(act, q, disciplineById)) continue;

      const actTopics = getActivityTopics(act);
      const blocksInAct = new Set<StudyBlockType>(
        actTopics.length > 0 ? actTopics.map((t) => t.blockType ?? act.blockType) : [act.blockType]
      );
      for (const b of blocksInAct) {
        counts[b] = (counts[b] || 0) + 1;
      }
    }
    return counts;
  }, [
    activities,
    historyDiscFilter,
    historySearch,
    effectiveDateFrom,
    effectiveDateTo,
    disciplineById,
  ]);

  // Atividades filtradas por disciplina/bloco/data/busca (base para contadores de escopo)
  const baseFilteredActivities = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return activities.filter((act) => {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) return false;
      if (historyBlockFilter !== 'all' && !activityHasBlock(act, historyBlockFilter)) return false;
      const actDateKey = act.actualDate || act.plannedDate || '';
      if (effectiveDateFrom && (!actDateKey || actDateKey < effectiveDateFrom)) return false;
      if (effectiveDateTo && (!actDateKey || actDateKey > effectiveDateTo)) return false;
      return matchesSearchQuery(act, q, disciplineById);
    });
  }, [
    activities,
    historySearch,
    historyDiscFilter,
    historyBlockFilter,
    effectiveDateFrom,
    effectiveDateTo,
    disciplineById,
  ]);

  const plannedActivities = useMemo(() => {
    return baseFilteredActivities
      .filter((act) => !act.actualDate)
      .sort((a, b) => {
        const da = a.plannedDate || '9999-12-31';
        const db = b.plannedDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [baseFilteredActivities]);

  const overdueInPeriod = useMemo(
    () => plannedActivities.filter((act) => Boolean(act.plannedDate && act.plannedDate < todayKey)),
    [plannedActivities, todayKey]
  );

  const completedActivities = useMemo(() => {
    return baseFilteredActivities
      .filter((act) => Boolean(act.actualDate))
      .sort((a, b) => {
        const da = a.actualDate || '';
        const db = b.actualDate || '';
        if (da !== db) return db.localeCompare(da);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [baseFilteredActivities]);

  const scopeFilteredActivities = useMemo(() => {
    let list: StudyActivityRecord[];
    if (historyScope === 'overdue') {
      list = overdueInPeriod;
    } else if (historyScope === 'planned') {
      list = plannedActivities;
    } else if (historyScope === 'completed') {
      list = completedActivities;
    } else {
      list = [...plannedActivities, ...completedActivities];
    }

    return [...list].sort((a, b) => {
      if (sortBy === 'discipline') {
        const da = disciplineById.get(a.disciplineId)?.name ?? a.disciplineName ?? '';
        const db = disciplineById.get(b.disciplineId)?.name ?? b.disciplineName ?? '';
        const cmp = da.localeCompare(db, 'pt-BR');
        if (cmp !== 0) return cmp;
        return a.subject.localeCompare(b.subject, 'pt-BR');
      }
      if (sortBy === 'time') {
        return (b.durationSeconds || 0) - (a.durationSeconds || 0);
      }
      if (sortBy === 'date') {
        const da = a.actualDate || a.plannedDate || '0000-00-00';
        const db = b.actualDate || b.plannedDate || '0000-00-00';
        if (da !== db) return db.localeCompare(da);
        return b.createdAt.localeCompare(a.createdAt);
      }
      // Prioridade operacional: atrasadas -> hoje -> programadas -> sem data -> concluídas
      const sa = getActivityOperationalStatus(a, todayKey).priority;
      const sb = getActivityOperationalStatus(b, todayKey).priority;
      if (sa !== sb) return sa - sb;
      const da = a.actualDate || a.plannedDate || '9999-12-31';
      const db = b.actualDate || b.plannedDate || '9999-12-31';
      if (sa === 4) return db.localeCompare(da);
      return da.localeCompare(db);
    });
  }, [
    historyScope,
    overdueInPeriod,
    plannedActivities,
    completedActivities,
    sortBy,
    disciplineById,
    todayKey,
  ]);

  const historySummary = useMemo(() => {
    let totalSeconds = 0;
    for (const act of completedActivities) {
      totalSeconds += Math.max(0, act.durationSeconds || 0);
    }
    const total = plannedActivities.length + completedActivities.length;
    const completionPct = total > 0 ? Math.round((completedActivities.length / total) * 100) : 0;
    return {
      totalSeconds,
      completedCount: completedActivities.length,
      plannedCount: plannedActivities.length,
      overdueCount: overdueInPeriod.length,
      total,
      completionPct,
    };
  }, [completedActivities, plannedActivities, overdueInPeriod]);

  const treePlannedSource = historyScope === 'overdue' ? overdueInPeriod : plannedActivities;

  const plannedTree = useMemo(
    () => buildFolderTree(treePlannedSource, disciplineById),
    [treePlannedSource, disciplineById]
  );
  const completedTree = useMemo(
    () => buildFolderTree(completedActivities, disciplineById),
    [completedActivities, disciplineById]
  );

  const expandAllTree = () => {
    const next: Record<string, boolean> = {
      'root:planned': true,
      'root:completed': true,
    };
    for (const grp of plannedTree) next[`disc:planned:${grp.disciplineId}`] = true;
    for (const grp of completedTree) next[`disc:completed:${grp.disciplineId}`] = true;
    setExpandedNodes(next);
  };
  const collapseAllTree = () => setExpandedNodes({});

  const activeChartDateKey = isSingleDay ? effectiveDateFrom : todayKey;
  const activeChartDateLabel = isSingleDay ? singleDayLabel : 'Hoje';

  const daySituation = useMemo(() => {
    const byBlock: Record<
      StudyBlockType,
      { planned: number; completed: number; seconds: number }
    > = {
      revisao: { planned: 0, completed: 0, seconds: 0 },
      estudo: { planned: 0, completed: 0, seconds: 0 },
      questoes: { planned: 0, completed: 0, seconds: 0 },
      retomada: { planned: 0, completed: 0, seconds: 0 },
    };

    let plannedCount = 0;
    let completedCount = 0;
    let studiedSeconds = 0;

    for (const act of activities) {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) continue;
      if (historyBlockFilter !== 'all' && !activityHasBlock(act, historyBlockFilter)) continue;

      const isCompletedOnDay = act.actualDate === activeChartDateKey;
      const isPlannedOnDay = !act.actualDate && act.plannedDate === activeChartDateKey;
      if (!isCompletedOnDay && !isPlannedOnDay) continue;

      const block = act.blockType;
      if (isCompletedOnDay) {
        completedCount += 1;
        const sec = Math.max(0, act.durationSeconds || 0);
        studiedSeconds += sec;
        byBlock[block].completed += 1;
        byBlock[block].seconds += sec;
      } else {
        plannedCount += 1;
        byBlock[block].planned += 1;
      }
    }

    const totalCount = plannedCount + completedCount;
    const completionPct =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    const maxBlockTotal = Math.max(
      1,
      ...STUDY_BLOCK_OPTIONS.map((b) => byBlock[b.id].planned + byBlock[b.id].completed)
    );

    return {
      plannedCount,
      completedCount,
      totalCount,
      completionPct,
      studiedSeconds,
      byBlock,
      maxBlockTotal,
    };
  }, [activities, activeChartDateKey, historyDiscFilter, historyBlockFilter]);

  const topicAnalytics = useMemo(() => {
    const genericNames = new Set([
      'estudo geral',
      'estudo livre',
      'revisão livre',
      'questões livre',
      'retomada livre',
    ]);
    const statsMap = new Map<
      string,
      {
        key: string;
        name: string;
        disciplineId: string;
        disciplineName: string;
        disciplineColor?: string;
        totalSessions: number;
        revisionSessions: number;
        totalSeconds: number;
        revisionSeconds: number;
        lastDate: string;
      }
    >();

    for (const act of activities) {
      if (!act.actualDate) continue;
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) continue;
      if (effectiveDateFrom && act.actualDate < effectiveDateFrom) continue;
      if (effectiveDateTo && act.actualDate > effectiveDateTo) continue;

      const disc = disciplineById.get(act.disciplineId);
      const discName = disc?.name ?? act.disciplineName ?? 'Disciplina';
      const topics = getActivityTopics(act);

      for (const topic of topics) {
        const topicBlock = topic.blockType ?? act.blockType;
        if (topicRankingOnlyRevisions && topicBlock !== 'revisao') continue;
        if (
          !topicRankingOnlyRevisions &&
          historyBlockFilter !== 'all' &&
          topicBlock !== historyBlockFilter
        ) {
          continue;
        }
        const cleanName = topic.name.trim();
        const lowerName = cleanName.toLowerCase();
        if (!cleanName || genericNames.has(lowerName)) continue;

        const key = `${act.disciplineId}::${lowerName}`;
        const existing = statsMap.get(key);
        const isRev = topicBlock === 'revisao';
        const sec = Math.max(0, topic.durationSeconds || 0);

        if (existing) {
          existing.totalSessions += 1;
          if (isRev) existing.revisionSessions += 1;
          existing.totalSeconds += sec;
          if (isRev) existing.revisionSeconds += sec;
          if (act.actualDate > existing.lastDate) existing.lastDate = act.actualDate;
        } else {
          statsMap.set(key, {
            key,
            name: cleanName,
            disciplineId: act.disciplineId,
            disciplineName: discName,
            disciplineColor: disc?.color,
            totalSessions: 1,
            revisionSessions: isRev ? 1 : 0,
            totalSeconds: sec,
            revisionSeconds: isRev ? sec : 0,
            lastDate: act.actualDate,
          });
        }
      }
    }

    const list = Array.from(statsMap.values());
    list.sort((a, b) => {
      if (topicRankingSort === 'time') {
        const tA = topicRankingOnlyRevisions ? a.revisionSeconds : a.totalSeconds;
        const tB = topicRankingOnlyRevisions ? b.revisionSeconds : b.totalSeconds;
        if (tB !== tA) return tB - tA;
        const cA = topicRankingOnlyRevisions ? a.revisionSessions : a.totalSessions;
        const cB = topicRankingOnlyRevisions ? b.revisionSessions : b.totalSessions;
        return cB - cA;
      }
      const cA = topicRankingOnlyRevisions ? a.revisionSessions : a.totalSessions;
      const cB = topicRankingOnlyRevisions ? b.revisionSessions : b.totalSessions;
      if (cB !== cA) return cB - cA;
      const tA = topicRankingOnlyRevisions ? a.revisionSeconds : a.totalSeconds;
      const tB = topicRankingOnlyRevisions ? b.revisionSeconds : b.totalSeconds;
      return tB - tA;
    });
    return list;
  }, [
    activities,
    disciplineById,
    historyDiscFilter,
    historyBlockFilter,
    effectiveDateFrom,
    effectiveDateTo,
    topicRankingOnlyRevisions,
    topicRankingSort,
  ]);

  const weakPointAnalytics = useMemo(() => {
    const statsMap = new Map<
      string,
      {
        key: string;
        name: string;
        disciplineId: string;
        disciplineName: string;
        disciplineColor?: string;
        count: number;
        lastDate: string;
        subjects: string[];
      }
    >();

    for (const act of activities) {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) continue;
      if (historyBlockFilter !== 'all' && !activityHasBlock(act, historyBlockFilter)) continue;
      const actDateKey = act.actualDate || act.plannedDate || '';
      if (effectiveDateFrom && (!actDateKey || actDateKey < effectiveDateFrom)) continue;
      if (effectiveDateTo && (!actDateKey || actDateKey > effectiveDateTo)) continue;

      const weakPoints = getActivityWeakPoints(act);
      if (weakPoints.length === 0) continue;

      const disc = disciplineById.get(act.disciplineId);
      const discName = disc?.name ?? act.disciplineName ?? 'Disciplina';

      for (const wp of weakPoints) {
        const cleanName = wp.trim();
        const lowerName = cleanName.toLowerCase();
        if (!cleanName) continue;

        const key = `${act.disciplineId}::${lowerName}`;
        const existing = statsMap.get(key);
        if (existing) {
          existing.count += 1;
          if (actDateKey && (!existing.lastDate || actDateKey > existing.lastDate)) {
            existing.lastDate = actDateKey;
          }
          if (act.subject && !existing.subjects.includes(act.subject)) {
            existing.subjects.push(act.subject);
          }
        } else {
          statsMap.set(key, {
            key,
            name: cleanName,
            disciplineId: act.disciplineId,
            disciplineName: discName,
            disciplineColor: disc?.color,
            count: 1,
            lastDate: actDateKey,
            subjects: act.subject ? [act.subject] : [],
          });
        }
      }
    }

    const list = Array.from(statsMap.values());
    list.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.lastDate.localeCompare(a.lastDate);
    });
    return list;
  }, [
    activities,
    disciplineById,
    historyDiscFilter,
    historyBlockFilter,
    effectiveDateFrom,
    effectiveDateTo,
  ]);

  const activePeriodLabel = useMemo(() => {
    if (!effectiveDateFrom && !effectiveDateTo) return 'Todo o histórico';
    if (isSingleDay) return singleDayLabel;
    if (isPreset7d) return 'Últimos 7 dias';
    if (isPresetMonth) return 'Este mês';
    if (effectiveDateFrom && effectiveDateTo) {
      return `${formatDateBrShort(effectiveDateFrom)} – ${formatDateBrShort(effectiveDateTo)}`;
    }
    if (effectiveDateFrom) return `Desde ${formatDateBrShort(effectiveDateFrom)}`;
    return `Até ${formatDateBrShort(effectiveDateTo)}`;
  }, [effectiveDateFrom, effectiveDateTo, isSingleDay, singleDayLabel, isPreset7d, isPresetMonth]);

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const completedLen =
    daySituation.totalCount > 0
      ? (daySituation.completedCount / daySituation.totalCount) * circumference
      : 0;
  const plannedLen =
    daySituation.totalCount > 0
      ? (daySituation.plannedCount / daySituation.totalCount) * circumference
      : 0;

  if (activeDisciplines.length === 0) {
    return (
      <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-7 sm:p-10 text-center space-y-3">
        <p className="text-[14px] font-normal text-[#cfd4de]">
          Cadastre sua primeira disciplina antes de operar suas atividades.
        </p>
        <button
          type="button"
          onClick={onGoToPlans}
          className="min-h-[42px] sm:min-h-0 px-4 py-2 rounded-lg bg-[#272a33] hover:bg-[#313540] border border-[#3a3f4d] text-xs font-medium text-[#e6e8ec] transition-colors"
        >
          Ir para Bancada
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── CABEÇALHO OPERACIONAL ── */}
      <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-3.5 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-[16px] sm:text-[18px] font-medium tracking-[-0.015em] text-[#eef0f4]">
              Central de Atividades
            </h2>
            <span className="text-[11.5px] text-[#8b92a0] tabular-nums">
              {activePeriodLabel}
            </span>
          </div>
          <p className="text-[12px] text-[#949ba8] tabular-nums">
            {operationalAlerts.overdueCount > 0 ? (
              <span className="text-rose-300">
                {operationalAlerts.overdueCount}{' '}
                {operationalAlerts.overdueCount === 1 ? 'atrasada' : 'atrasadas'}
              </span>
            ) : (
              <span className="text-emerald-300/90">Nenhuma atrasada</span>
            )}
            <span className="mx-1.5 text-white/20">·</span>
            <span>
              {operationalAlerts.dueTodayCount} para hoje
            </span>
            <span className="mx-1.5 text-white/20">·</span>
            <span>
              {operationalAlerts.doneTodayCount} concluídas hoje
              {operationalAlerts.doneTodaySeconds > 0
                ? ` (${formatDurationSeconds(operationalAlerts.doneTodaySeconds)})`
                : ''}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Modo de visualização"
            className="grid grid-cols-2 sm:inline-flex items-center rounded-lg bg-[#141519] border border-white/[0.08] p-0.5 text-xs shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={historyViewMode === 'tree'}
              onClick={() => setHistoryViewMode('tree')}
              className={`min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                historyViewMode === 'tree'
                  ? 'bg-[#262932] text-[#eef0f4] font-medium'
                  : 'text-[#8e95a3] hover:text-[#e2e5ec]'
              }`}
            >
              <FolderTree size={13} />
              <span>Pastas</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={historyViewMode === 'list'}
              onClick={() => setHistoryViewMode('list')}
              className={`min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                historyViewMode === 'list'
                  ? 'bg-[#262932] text-[#eef0f4] font-medium'
                  : 'text-[#8e95a3] hover:text-[#e2e5ec]'
              }`}
            >
              <LayoutList size={13} />
              <span>Tabela</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openNewRecord('planned')}
            className="flex-1 sm:flex-none justify-center min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg bg-[#27221b] hover:bg-[#312a21] border border-[#4c4031] text-[#dec8a6] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <CalendarClock size={14} />
            <span>Programar</span>
          </button>

          <button
            type="button"
            onClick={() => openNewRecord('completed')}
            className="flex-1 sm:flex-none justify-center min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#1d2822] hover:bg-[#23322a] border border-[#384e42] text-[#c2d9cb] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus size={14} />
            <span>Registrar</span>
          </button>
        </div>
      </section>

      {/* ── KPIs OPERACIONAIS CLICÁVEIS ── */}
      <section
        aria-label="Indicadores operacionais"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
      >
        <button
          type="button"
          onClick={() => {
            if (historyScope === 'overdue') {
              setHistoryScope('all');
            } else {
              clearDateFilter();
              setHistoryScope('overdue');
            }
          }}
          className={`text-left rounded-xl border px-3.5 py-3 transition-colors ${
            historyScope === 'overdue'
              ? 'bg-[#281b1e] border-rose-500/45'
              : 'bg-[#1c1d21] border-[#2b2d34] hover:border-white/[0.16]'
          }`}
        >
          <span className="flex items-center justify-between text-[11px] text-[#8b92a0]">
            <span>Atrasadas</span>
            <AlertTriangle
              size={13}
              className={operationalAlerts.overdueCount > 0 ? 'text-rose-400' : 'text-[#5b6270]'}
            />
          </span>
          <p
            className={`mt-1 text-xl font-medium tabular-nums leading-tight ${
              operationalAlerts.overdueCount > 0 ? 'text-rose-300' : 'text-[#eef0f4]'
            }`}
          >
            {operationalAlerts.overdueCount}
          </p>
          <span className="text-[10.5px] text-[#7c8391]">
            {operationalAlerts.overdueCount > 0 ? 'Clique para priorizar' : 'Em dia'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (isSingleDay && effectiveDateFrom === todayKey && historyScope === 'planned') {
              clearDateFilter();
              setHistoryScope('all');
            } else {
              selectSingleDay(todayKey);
              setHistoryScope('planned');
            }
          }}
          className={`text-left rounded-xl border px-3.5 py-3 transition-colors ${
            isSingleDay && effectiveDateFrom === todayKey && historyScope === 'planned'
              ? 'bg-[#26221b] border-amber-500/45'
              : 'bg-[#1c1d21] border-[#2b2d34] hover:border-white/[0.16]'
          }`}
        >
          <span className="flex items-center justify-between text-[11px] text-[#8b92a0]">
            <span>Para hoje</span>
            <CalendarClock
              size={13}
              className={operationalAlerts.dueTodayCount > 0 ? 'text-amber-300' : 'text-[#5b6270]'}
            />
          </span>
          <p
            className={`mt-1 text-xl font-medium tabular-nums leading-tight ${
              operationalAlerts.dueTodayCount > 0 ? 'text-amber-200' : 'text-[#eef0f4]'
            }`}
          >
            {operationalAlerts.dueTodayCount}
          </p>
          <span className="text-[10.5px] text-[#7c8391]">Fila pendente de hoje</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (isSingleDay && effectiveDateFrom === todayKey && historyScope === 'planned') {
              clearDateFilter();
            } else {
              setHistoryScope((prev) => (prev === 'planned' ? 'all' : 'planned'));
            }
          }}
          className={`text-left rounded-xl border px-3.5 py-3 transition-colors ${
            historyScope === 'planned' && !(isSingleDay && effectiveDateFrom === todayKey)
              ? 'bg-[#22252d] border-white/[0.22]'
              : 'bg-[#1c1d21] border-[#2b2d34] hover:border-white/[0.16]'
          }`}
        >
          <span className="flex items-center justify-between text-[11px] text-[#8b92a0]">
            <span>Em aberto</span>
            <Clock size={13} className="text-sky-300/80" />
          </span>
          <p className="mt-1 text-xl font-medium tabular-nums leading-tight text-[#eef0f4]">
            {historySummary.plannedCount}
          </p>
          <span className="text-[10.5px] text-[#7c8391]">
            {historySummary.overdueCount > 0
              ? `${historySummary.overdueCount} vencida(s) no filtro`
              : 'No filtro atual'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setHistoryScope((prev) => (prev === 'completed' ? 'all' : 'completed'))}
          className={`text-left rounded-xl border px-3.5 py-3 transition-colors ${
            historyScope === 'completed'
              ? 'bg-[#19241e] border-emerald-500/40'
              : 'bg-[#1c1d21] border-[#2b2d34] hover:border-white/[0.16]'
          }`}
        >
          <span className="flex items-center justify-between text-[11px] text-[#8b92a0]">
            <span>Concluídas</span>
            <CheckCircle2 size={13} className="text-emerald-400" />
          </span>
          <p className="mt-1 text-xl font-medium tabular-nums leading-tight text-emerald-300">
            {historySummary.completedCount}
          </p>
          <span className="text-[10.5px] text-[#7c8391] tabular-nums">
            {historySummary.total > 0
              ? `${historySummary.completionPct}% de execução`
              : 'Sem atividades'}
          </span>
        </button>

        <div className="col-span-2 sm:col-span-1 rounded-xl border bg-[#1c1d21] border-[#2b2d34] px-3.5 py-3">
          <span className="flex items-center justify-between text-[11px] text-[#8b92a0]">
            <span>Tempo executado</span>
            <Timer size={13} className="text-[#8ca8c7]" />
          </span>
          <p className="mt-1 text-xl font-medium font-mono tabular-nums leading-tight text-[#eef0f4]">
            {formatDurationSeconds(historySummary.totalSeconds)}
          </p>
          <div className="mt-1.5 h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500/80 transition-[width] duration-300"
              style={{ width: `${historySummary.completionPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* ── FILTRO VISUAL COMPACTO POR BLOCO ── */}
      <section
        aria-label="Filtrar atividades por bloco"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5"
      >
        {STUDY_BLOCK_OPTIONS.map((b) => {
          const isFiltered = historyBlockFilter === b.id;
          const visual = BLOCK_CARD_VISUALS[b.id];
          const countForBlock = blockTotalCounts[b.id] || 0;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setHistoryBlockFilter((prev) => (prev === b.id ? 'all' : b.id))}
              aria-pressed={isFiltered}
              className={`group relative overflow-hidden rounded-xl border text-left transition-colors duration-150 h-[62px] sm:h-[70px] flex items-stretch ${
                isFiltered ? visual.activeSurface : visual.idleSurface
              } ${isFiltered ? visual.activeBorder : visual.idleBorder}`}
            >
              <div className="relative w-14 sm:w-20 shrink-0 overflow-hidden bg-[#141519]">
                <img
                  src={visual.imageSrc}
                  alt={visual.imageAlt}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-[1.04]"
                />
                <div
                  className={`pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-r ${
                    isFiltered ? visual.activeFadeToCls : visual.idleFadeToCls
                  }`}
                />
              </div>

              <div className="relative z-10 flex-1 min-w-0 px-2.5 sm:px-3 py-2 flex flex-col justify-center gap-0.5">
                <span className="text-[13px] sm:text-[13.5px] font-medium text-[#eef0f4] leading-tight truncate">
                  {b.label}
                </span>
                <div className="flex items-center gap-1 text-[11px] sm:text-[11.5px] font-normal tabular-nums">
                  <span className="text-[#9aa1ae]">{countForBlock}</span>
                  <span className="hidden sm:inline text-[#9aa1ae]">
                    {countForBlock === 1 ? 'atividade' : 'atividades'}
                  </span>
                  {isFiltered && (
                    <span className={`${visual.accentTextCls} truncate`}>· ativo</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* ── ÁREA PRINCIPAL: PASTINHAS POR MATÉRIA + FILTROS + ATIVIDADES ── */}
      <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34]">
        {/* Alternantes por matéria (pastinhas) */}
        <div
          role="tablist"
          aria-label="Filtrar atividades por matéria"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3.5 sm:px-4 pt-3 pb-2.5 border-b border-white/[0.06]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={historyDiscFilter === 'all'}
            onClick={() => handleSelectDisciplineTab('all')}
            className={`inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[34px] px-3 rounded-lg border text-xs whitespace-nowrap shrink-0 transition-colors tabular-nums ${
              historyDiscFilter === 'all'
                ? 'bg-[#262932] border-white/[0.16] text-[#eef0f4] font-medium'
                : 'bg-transparent border-transparent text-[#8e95a3] hover:text-slate-200 hover:bg-white/[0.04]'
            }`}
          >
            {historyDiscFilter === 'all' ? (
              <FolderOpen size={13} className="text-slate-200 shrink-0" />
            ) : (
              <Folder size={13} className="text-slate-500 shrink-0" />
            )}
            <span>Todas</span>
            <span className="text-[11px] opacity-70">{disciplineTabs.totalMatching}</span>
          </button>

          {disciplineTabs.tabs.map((tab) => {
            const isSelected = historyDiscFilter === tab.id;
            const colorMeta = getDisciplineColorMeta(tab.color);
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleSelectDisciplineTab(tab.id)}
                title={tab.name}
                className={`inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[34px] px-3 rounded-lg border text-xs whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                  isSelected
                    ? 'bg-[#262932] border-white/[0.16] text-[#eef0f4] font-medium'
                    : 'bg-transparent border-transparent text-[#949ba8] hover:text-slate-200 hover:bg-white/[0.04]'
                }`}
              >
                {isSelected ? (
                  <FolderOpen size={13} className="shrink-0" style={{ color: colorMeta.hex }} />
                ) : (
                  <Folder size={13} className="shrink-0 opacity-85" style={{ color: colorMeta.hex }} />
                )}
                <span className="max-w-[160px] truncate">{tab.name}</span>
                <span className="text-[11px] opacity-70">{tab.count}</span>
                {tab.overdueCount > 0 && (
                  <span className="text-[10.5px] text-rose-300/90">
                    · {tab.overdueCount} atr.
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Barra operacional de busca e data */}
        <div className="p-3.5 sm:p-4 border-b border-white/[0.06] space-y-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center gap-2">
            {/* Busca */}
            <div className="relative flex-1 min-w-0">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737b8a] pointer-events-none"
              />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar assunto, ponto fraco ou matéria..."
                className="w-full h-10 sm:h-9 bg-[#15161a] border border-white/[0.08] focus:border-white/25 rounded-lg pl-9 pr-8 text-xs text-slate-200 placeholder:text-[#6f7785] focus:outline-none transition-colors"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1.5"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Período rápido + Seletor de dia + Intervalo (todos na mesma altura) */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center h-10 sm:h-9 gap-0.5 rounded-lg bg-[#15161a] border border-white/[0.08] p-0.5 text-[11.5px] overflow-x-auto no-scrollbar max-w-full">
                {[
                  {
                    id: 'all',
                    label: 'Tudo',
                    active: !effectiveDateFrom && !effectiveDateTo,
                    onClick: clearDateFilter,
                  },
                  {
                    id: 'today',
                    label: 'Hoje',
                    active: isSingleDay && effectiveDateFrom === todayKey,
                    onClick: () => selectSingleDay(todayKey),
                  },
                  {
                    id: 'yesterday',
                    label: 'Ontem',
                    active: isSingleDay && effectiveDateFrom === yesterdayKey,
                    onClick: () => selectSingleDay(yesterdayKey),
                  },
                  {
                    id: '7d',
                    label: '7d',
                    active: isPreset7d,
                    onClick: () => {
                      setDateFrom(last7FromKey);
                      setDateTo(todayKey);
                      setShowCustomRange(false);
                    },
                  },
                  {
                    id: 'month',
                    label: 'Mês',
                    active: isPresetMonth,
                    onClick: () => {
                      setDateFrom(monthStartKey);
                      setDateTo(todayKey);
                      setShowCustomRange(false);
                    },
                  },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={preset.active}
                    onClick={preset.onClick}
                    className={`h-full px-2.5 rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center ${
                      preset.active
                        ? 'bg-[#262932] text-[#eef0f4] font-medium'
                        : 'text-[#8e95a3] hover:text-slate-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div
                className={`inline-flex items-center h-10 sm:h-9 rounded-lg border transition-colors shrink-0 ${
                  isSingleDay
                    ? 'bg-[#1b1e26] border-[#4e5970]/80 text-slate-100'
                    : 'bg-[#15161a] border-white/[0.08] text-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => stepSingleDay(-1)}
                  title="Dia anterior"
                  aria-label="Dia anterior"
                  className="h-full w-8 flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] rounded-l-lg transition-colors"
                >
                  <ChevronLeft size={14} />
                </button>
                <div className="relative h-full flex items-center border-x border-white/[0.06] hover:bg-white/[0.04] transition-colors">
                  <span className="inline-flex items-center gap-1.5 px-2.5 text-[11.5px] whitespace-nowrap tabular-nums pointer-events-none select-none">
                    <Calendar size={12} className={isSingleDay ? 'text-sky-300' : 'text-[#8e95a3]'} />
                    <span>{isSingleDay ? singleDayLabel : 'Escolher dia'}</span>
                  </span>
                  <input
                    type="date"
                    value={isSingleDay ? effectiveDateFrom : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        clearDateFilter();
                      } else if (isValidDateKey(val)) {
                        selectSingleDay(val);
                      }
                    }}
                    aria-label="Escolher dia específico"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:dark]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => stepSingleDay(1)}
                  title="Próximo dia"
                  aria-label="Próximo dia"
                  className="h-full w-8 flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] rounded-r-lg transition-colors"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              <button
                type="button"
                aria-expanded={showCustomRange}
                onClick={() => setShowCustomRange((v) => !v)}
                className={`h-10 sm:h-9 px-3 rounded-lg border text-[11.5px] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 tabular-nums ${
                  showCustomRange || isCustomRangeActive
                    ? 'bg-[#262932] border-white/[0.18] text-[#eef0f4] font-medium'
                    : 'bg-[#15161a] border-white/[0.08] text-slate-400 hover:text-slate-100'
                }`}
              >
                <span>
                  {isCustomRangeActive
                    ? activePeriodLabel
                    : 'Intervalo'}
                </span>
              </button>
            </div>
          </div>

          {showCustomRange && (
            <div className="flex flex-wrap items-end gap-2.5 rounded-lg bg-[#15161a] border border-white/[0.07] p-3">
              <label className="flex flex-col gap-1 text-[11px] text-[#8b92a0] flex-1 min-w-[140px] sm:flex-none">
                <span>De</span>
                <input
                  type="date"
                  value={dateFrom}
                  max={isValidDateKey(dateTo) ? dateTo : undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDateFrom(val);
                    if (isValidDateKey(val) && isValidDateKey(dateTo) && val > dateTo) {
                      setDateTo(val);
                    }
                  }}
                  aria-label="Data inicial"
                  className="h-9 rounded-lg bg-[#1c1d21] border border-white/[0.09] px-2.5 text-xs text-slate-200 focus:outline-none focus:border-white/25 [color-scheme:dark]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#8b92a0] flex-1 min-w-[140px] sm:flex-none">
                <span>Até</span>
                <input
                  type="date"
                  value={dateTo}
                  min={isValidDateKey(dateFrom) ? dateFrom : undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDateTo(val);
                    if (isValidDateKey(val) && isValidDateKey(dateFrom) && val < dateFrom) {
                      setDateFrom(val);
                    }
                  }}
                  aria-label="Data final"
                  className="h-9 rounded-lg bg-[#1c1d21] border border-white/[0.09] px-2.5 text-xs text-slate-200 focus:outline-none focus:border-white/25 [color-scheme:dark]"
                />
              </label>
              <div className="flex items-center gap-1.5 ml-auto">
                {(dateFrom || dateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFrom('');
                      setDateTo('');
                    }}
                    className="h-9 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11.5px] text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                  >
                    Limpar datas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCustomRange(false)}
                  className="h-9 px-3 rounded-lg bg-[#262932] hover:bg-[#303440] border border-white/[0.12] text-[11.5px] text-slate-100 font-medium transition-colors whitespace-nowrap"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}

          {/* Segunda linha: abas de escopo + ordenação / árvore + limpar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  { id: 'all', label: 'Todas', count: historySummary.total },
                  { id: 'overdue', label: 'Atrasadas', count: historySummary.overdueCount },
                  { id: 'planned', label: 'Programadas', count: historySummary.plannedCount },
                  { id: 'completed', label: 'Realizadas', count: historySummary.completedCount },
                ] as const
              ).map((tab) => {
                const isActive = historyScope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryScope(tab.id)}
                    className={`min-h-[34px] sm:min-h-0 px-2.5 sm:py-1 rounded-md border text-[11.5px] whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                      isActive
                        ? tab.id === 'overdue'
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-200 font-medium'
                          : 'bg-[#262932] border-white/[0.14] text-[#eef0f4] font-medium'
                        : 'bg-transparent border-transparent text-[#8b92a0] hover:text-slate-200 hover:bg-white/[0.04]'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className={isActive ? 'opacity-90' : 'opacity-65'}>({tab.count})</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
              {historyViewMode === 'list' ? (
                <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#8b92a0]">
                  <ArrowUpDown size={12} className="shrink-0" />
                  <select
                    aria-label="Ordenar atividades"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as ActivitySort)}
                    className="h-9 sm:h-7 bg-[#15161a] border border-white/[0.08] rounded-md px-2 text-[11.5px] text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="priority" className="bg-[#191919]">Prioridade</option>
                    <option value="date" className="bg-[#191919]">Data</option>
                    <option value="discipline" className="bg-[#191919]">Disciplina</option>
                    <option value="time" className="bg-[#191919]">Tempo</option>
                  </select>
                </label>
              ) : (
                <div className="flex items-center gap-1.5 text-[11.5px]">
                  <button
                    type="button"
                    onClick={expandAllTree}
                    className="min-h-[34px] sm:min-h-0 px-2.5 sm:py-1 rounded-md bg-[#15161a] border border-white/[0.08] text-slate-300 hover:text-white"
                  >
                    Expandir
                  </button>
                  <button
                    type="button"
                    onClick={collapseAllTree}
                    className="min-h-[34px] sm:min-h-0 px-2.5 sm:py-1 rounded-md bg-[#15161a] border border-white/[0.08] text-slate-300 hover:text-white"
                  >
                    Recolher
                  </button>
                </div>
              )}

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllHistoryFilters}
                  className="min-h-[34px] sm:min-h-0 px-2.5 sm:py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11.5px] text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <RotateCcw size={11} />
                  <span>Limpar ({activeFilterCount})</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── MODO TABELA / FILA OPERACIONAL ── */}
        {historyViewMode === 'list' && (
          <>
            {scopeFilteredActivities.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-3">
                <p className="text-xs text-[#8b92a0]">
                  {activeFilterCount > 0
                    ? 'Nenhuma atividade corresponde aos filtros atuais.'
                    : 'Nenhuma atividade registrada ainda.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {historyScope === 'overdue' &&
                    (effectiveDateFrom || effectiveDateTo) &&
                    operationalAlerts.overdueCount > 0 && (
                      <button
                        type="button"
                        onClick={clearDateFilter}
                        className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#281b1e] hover:bg-[#322226] border border-rose-500/40 text-xs text-rose-200"
                      >
                        Ver todas as {operationalAlerts.overdueCount} atrasadas
                      </button>
                    )}
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={clearAllHistoryFilters}
                      className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] text-xs text-slate-200"
                    >
                      Limpar filtros
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openNewRecord('completed')}
                    className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#1d2822] hover:bg-[#23322a] border border-[#384e42] text-xs font-medium text-[#c2d9cb] inline-flex items-center gap-1.5"
                  >
                    <Plus size={13} />
                    Registrar atividade
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Cards empilhados no mobile */}
                <div className="md:hidden divide-y divide-white/[0.06]">
                  {scopeFilteredActivities.map((act) => {
                    const disc = disciplineById.get(act.disciplineId);
                    const colorMeta = getDisciplineColorMeta(disc?.color);
                    const status = getActivityOperationalStatus(act, todayKey);
                    const blockSummary = getActivityBlockSummary(act);
                    const actWeakPoints = getActivityWeakPoints(act);
                    const breakdown = formatTopicBreakdown(act);
                    const isPlanned = !act.actualDate;
                    const isBusy = busyActivityId === act.id;
                    const isConfirmingDelete = confirmDeleteId === act.id;
                    const dateVal = act.actualDate || act.plannedDate || '';

                    return (
                      <div key={act.id} className={`p-3.5 space-y-2.5 ${status.rowCls}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${status.textCls}`}>
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotCls}`} />
                                {status.label}
                              </span>
                              <span className="text-white/20 text-[10px]">·</span>
                              <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-300 truncate max-w-[180px]">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                                {disc?.name ?? act.disciplineName}
                              </span>
                            </div>

                            <p className="text-[13.5px] text-[#eef0f4] leading-snug break-words">
                              {act.subject}
                            </p>

                            {breakdown && (
                              <p className="text-[11px] font-mono text-[#7c8494] break-words tabular-nums">
                                {breakdown}
                              </p>
                            )}

                            {actWeakPoints.length > 0 && (
                              <p className="text-[11px] text-[#c89d66] flex items-center gap-1 break-words">
                                <AlertTriangle size={11} className="shrink-0" />
                                <span>{actWeakPoints.join(' · ')}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-[#8b92a0] tabular-nums">
                          <span>{blockSummary.label}</span>
                          {dateVal && <span>· {formatDateBrShort(dateVal)}</span>}
                          {!isPlanned && act.durationSeconds > 0 && (
                            <span className="font-mono text-slate-300">
                              · {formatDurationSeconds(act.durationSeconds)}
                            </span>
                          )}
                        </div>

                        {isConfirmingDelete ? (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#27181b] border border-rose-500/35 px-3 py-2 text-xs">
                            <span className="text-rose-200">Excluir atividade?</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmDelete(act.id)}
                                className="min-h-[34px] px-3 rounded-md bg-rose-600 text-white font-medium"
                              >
                                Sim
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[34px] px-2.5 rounded-md bg-white/[0.06] text-slate-300"
                              >
                                Não
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 pt-0.5">
                            {isPlanned && onStartTimerForActivity && (
                              <button
                                type="button"
                                onClick={() => onStartTimerForActivity(act)}
                                className={`flex-1 min-h-[38px] px-2.5 rounded-lg border text-xs inline-flex items-center justify-center gap-1.5 transition-colors ${
                                  activeTimerActivityId === act.id
                                    ? 'border-[#4e5970] bg-[#29303d] text-[#eceef2]'
                                    : 'border-[#373d4a] bg-[#22262f] text-[#cfd5e0]'
                                }`}
                              >
                                <Timer size={13} />
                                <span>Timer</span>
                              </button>
                            )}
                            {isPlanned && onUpdateActivity && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleQuickComplete(act)}
                                className="flex-1 min-h-[38px] px-2.5 rounded-lg border border-[#364a3e] bg-[#1d2722] disabled:opacity-50 text-xs text-[#b4cbbd] inline-flex items-center justify-center gap-1.5"
                              >
                                <Check size={13} />
                                <span>Concluir</span>
                              </button>
                            )}
                            {onUpdateActivity && (
                              <button
                                type="button"
                                onClick={() => openEditRecord(act)}
                                aria-label={`Editar ${act.subject}`}
                                className="min-w-[38px] min-h-[38px] rounded-lg bg-white/[0.04] border border-white/[0.07] text-slate-300 inline-flex items-center justify-center"
                              >
                                <Pencil size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(act.id)}
                              aria-label={`Excluir ${act.subject}`}
                              className="min-w-[38px] min-h-[38px] rounded-lg bg-white/[0.04] border border-white/[0.07] text-slate-400 hover:text-rose-300 inline-flex items-center justify-center"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Tabela operacional de alta densidade no desktop */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.07] bg-[#16171b] text-[11px] text-[#848b99]">
                        <th className="py-2.5 pl-4 pr-3 font-medium w-28">Status</th>
                        <th className="py-2.5 px-3 font-medium w-44">Disciplina</th>
                        <th className="py-2.5 px-3 font-medium">Assunto / Detalhes</th>
                        <th className="py-2.5 px-3 font-medium w-24">Bloco</th>
                        <th className="py-2.5 px-3 font-medium w-24 tabular-nums">Data</th>
                        <th className="py-2.5 px-3 font-medium text-right w-24 tabular-nums">Tempo</th>
                        <th className="py-2.5 pl-3 pr-4 font-medium text-right w-52">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {scopeFilteredActivities.map((act) => {
                        const disc = disciplineById.get(act.disciplineId);
                        const colorMeta = getDisciplineColorMeta(disc?.color);
                        const status = getActivityOperationalStatus(act, todayKey);
                        const blockSummary = getActivityBlockSummary(act);
                        const actWeakPoints = getActivityWeakPoints(act);
                        const breakdown = formatTopicBreakdown(act);
                        const isPlanned = !act.actualDate;
                        const isBusy = busyActivityId === act.id;
                        const isConfirmingDelete = confirmDeleteId === act.id;
                        const dateVal = act.actualDate || act.plannedDate || '';

                        return (
                          <tr key={act.id} className={`transition-colors ${status.rowCls}`}>
                            <td className="py-2.5 pl-4 pr-3 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1.5 text-[11.5px] ${status.textCls}`}>
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotCls}`} />
                                {status.label}
                              </span>
                            </td>

                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`w-2 h-2 rounded-full shrink-0 opacity-85 ${colorMeta.dotCls}`} />
                                <span className="text-[#e2e5ec] truncate">
                                  {disc?.name ?? act.disciplineName}
                                </span>
                              </div>
                            </td>

                            <td className="py-2.5 px-3 min-w-[200px]">
                              <p className="text-[#eef0f4] leading-snug">{act.subject}</p>
                              {breakdown && (
                                <p className="text-[10.5px] font-mono text-[#7c8494] tabular-nums mt-0.5">
                                  {breakdown}
                                </p>
                              )}
                              {actWeakPoints.length > 0 && (
                                <p className="text-[10.5px] text-[#c89d66] flex items-center gap-1 mt-0.5">
                                  <AlertTriangle size={10} className="shrink-0" />
                                  <span>{actWeakPoints.join(' · ')}</span>
                                </p>
                              )}
                            </td>

                            <td className="py-2.5 px-3 text-[#9da4b2] whitespace-nowrap">
                              {blockSummary.label}
                            </td>

                            <td className="py-2.5 px-3 text-[#9da4b2] tabular-nums whitespace-nowrap">
                              {dateVal ? formatDateBrShort(dateVal) : <span className="text-[#565c68]">—</span>}
                            </td>

                            <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {!isPlanned && act.durationSeconds > 0 ? (
                                <span className="text-[#d8dce4]">
                                  {formatDurationSeconds(act.durationSeconds)}
                                </span>
                              ) : (
                                <span className="text-[#565c68]">—</span>
                              )}
                            </td>

                            <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                              {isConfirmingDelete ? (
                                <div className="inline-flex items-center gap-1.5 text-[11px]">
                                  <span className="text-rose-300">Excluir?</span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleConfirmDelete(act.id)}
                                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium"
                                  >
                                    Sim
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-0.5 rounded bg-white/[0.06] text-slate-300 hover:text-white"
                                  >
                                    Não
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  {isPlanned && onStartTimerForActivity && (
                                    <button
                                      type="button"
                                      onClick={() => onStartTimerForActivity(act)}
                                      className={`px-2 py-1 rounded border text-[11px] inline-flex items-center gap-1 transition-colors ${
                                        activeTimerActivityId === act.id
                                          ? 'border-[#4e5970] bg-[#29303d] text-[#eceef2]'
                                          : 'border-[#373d4a] bg-[#22262f] hover:bg-[#2a2f3a] text-[#cfd5e0]'
                                      }`}
                                      title="Iniciar cronômetro"
                                    >
                                      <Timer size={11} />
                                      <span>Iniciar</span>
                                    </button>
                                  )}
                                  {isPlanned && onUpdateActivity && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleQuickComplete(act)}
                                      className="px-2 py-1 rounded border border-[#364a3e] bg-[#1d2722] hover:bg-[#24322b] disabled:opacity-50 text-[11px] text-[#b4cbbd] inline-flex items-center gap-1 transition-colors"
                                      title="Concluir hoje"
                                    >
                                      <Check size={11} />
                                      <span>Concluir</span>
                                    </button>
                                  )}
                                  {onUpdateActivity && (
                                    <button
                                      type="button"
                                      onClick={() => openEditRecord(act)}
                                      className="p-1.5 rounded text-[#757c8a] hover:text-[#cfd5e0] hover:bg-white/[0.05] transition-colors"
                                      title="Editar"
                                    >
                                      <Pencil size={13} />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(act.id)}
                                    className="p-1.5 rounded text-[#757c8a] hover:text-rose-300 hover:bg-white/[0.05] transition-colors"
                                    title="Excluir"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {/* ── MODO PASTAS / ÁRVORE HIERÁRQUICA ── */}
        {historyViewMode === 'tree' && (
          <div className="p-3.5 sm:p-4 flex flex-col gap-2 min-w-0">
            {(
              [
                {
                  kind: 'planned' as const,
                  visible:
                    historyScope === 'all' ||
                    historyScope === 'planned' ||
                    historyScope === 'overdue',
                  title: historyScope === 'overdue' ? 'Atrasadas' : 'Programadas',
                  items: treePlannedSource,
                  groups: plannedTree,
                  rootKey: 'root:planned',
                  rootRowCls:
                    historyScope === 'overdue'
                      ? 'bg-rose-500/[0.06] hover:bg-rose-500/[0.09] border border-rose-400/[0.2]'
                      : 'bg-amber-500/[0.045] hover:bg-amber-500/[0.08] border border-amber-400/[0.16]',
                  accentCls: historyScope === 'overdue' ? 'text-rose-200' : 'text-amber-200',
                  folderCls:
                    historyScope === 'overdue'
                      ? 'text-rose-400 fill-rose-400/80'
                      : 'text-amber-400 fill-amber-400/85',
                  discFolderCls:
                    historyScope === 'overdue'
                      ? 'text-rose-400 fill-rose-400/75'
                      : 'text-amber-400 fill-amber-400/80',
                  branchLineCls:
                    historyScope === 'overdue' ? 'border-rose-400/20' : 'border-amber-400/20',
                  branchStemCls:
                    historyScope === 'overdue' ? 'bg-rose-400/20' : 'bg-amber-400/20',
                  itemDotCls:
                    historyScope === 'overdue' ? 'bg-rose-400/90' : 'bg-amber-400/90',
                  emptyText:
                    historyScope === 'overdue'
                      ? 'Nenhuma atividade atrasada.'
                      : 'Nenhuma atividade programada.',
                },
                {
                  kind: 'completed' as const,
                  visible: historyScope === 'all' || historyScope === 'completed',
                  title: 'Realizadas',
                  items: completedActivities,
                  groups: completedTree,
                  rootKey: 'root:completed',
                  rootRowCls:
                    'bg-emerald-500/[0.045] hover:bg-emerald-500/[0.08] border border-emerald-400/[0.16]',
                  accentCls: 'text-emerald-200',
                  folderCls: 'text-emerald-400 fill-emerald-400/80',
                  discFolderCls: 'text-emerald-400 fill-emerald-400/75',
                  branchLineCls: 'border-emerald-400/20',
                  branchStemCls: 'bg-emerald-400/20',
                  itemDotCls: 'bg-emerald-400/90',
                  emptyText: 'Nenhuma atividade realizada.',
                },
              ] as const
            )
              .filter((sec) => sec.visible)
              .map((sec) => {
                const rootExpanded = Boolean(expandedNodes[sec.rootKey]);
                const rootTotalSeconds = sec.items.reduce(
                  (sum, a) => sum + Math.max(0, a.durationSeconds || 0),
                  0
                );
                return (
                  <div key={sec.kind} className="flex flex-col select-none">
                    <div
                      onClick={() => toggleTreeNode(sec.rootKey)}
                      className={`flex items-center justify-between gap-2 px-3 py-1.5 min-h-[44px] sm:min-h-[40px] rounded-xl cursor-pointer transition-colors group ${sec.rootRowCls}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 flex items-center justify-center text-slate-400 group-hover:text-white shrink-0">
                          <ChevronDown
                            size={15}
                            className={`transition-transform duration-150 ${
                              rootExpanded ? '' : '-rotate-90'
                            }`}
                          />
                        </span>
                        {rootExpanded ? (
                          <FolderOpen size={15} className={`${sec.folderCls} shrink-0`} />
                        ) : (
                          <Folder size={15} className={`${sec.folderCls} shrink-0`} />
                        )}
                        <span className={`text-[13.5px] font-medium truncate ${sec.accentCls}`}>
                          {sec.title}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {sec.items.length}a
                        </span>
                      </div>

                      <div
                        className="flex items-center gap-2 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {rootTotalSeconds > 0 && (
                          <span className="hidden sm:inline text-[11.5px] font-mono text-slate-400 tabular-nums">
                            {formatDurationSeconds(rootTotalSeconds)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openNewRecord(sec.kind)}
                          className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded-lg text-[11.5px] text-slate-300 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                        >
                          <Plus size={13} />
                          <span className="hidden sm:inline">Adicionar</span>
                        </button>
                      </div>
                    </div>

                    {rootExpanded && (
                      <div className="flex flex-col gap-1.5 pt-1.5 pb-0.5">
                        {sec.groups.length === 0 ? (
                          <ActivityTreeBranchItem
                            isFirst
                            isLast
                            elbowCenterPx={18}
                            lineCls={sec.branchLineCls}
                            stemCls={sec.branchStemCls}
                          >
                            <div className="py-2.5 px-3 rounded-xl bg-white/[0.02] flex flex-wrap items-center gap-2 text-xs text-slate-400">
                              <span>{sec.emptyText}</span>
                              {historyScope === 'overdue' &&
                                (effectiveDateFrom || effectiveDateTo) &&
                                operationalAlerts.overdueCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={clearDateFilter}
                                    className="text-rose-300 hover:text-rose-200 underline underline-offset-2"
                                  >
                                    Ver todas as {operationalAlerts.overdueCount} atrasadas
                                  </button>
                                )}
                              {activeFilterCount > 0 && (
                                <button
                                  type="button"
                                  onClick={clearAllHistoryFilters}
                                  className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
                                >
                                  Limpar filtros
                                </button>
                              )}
                            </div>
                          </ActivityTreeBranchItem>
                        ) : (
                          sec.groups.map((discGroup, discIdx) => {
                            const discKey = `disc:${sec.kind}:${discGroup.disciplineId}`;
                            const discExpanded = Boolean(expandedNodes[discKey]);
                            const discColorMeta = getDisciplineColorMeta(discGroup.color);
                            const totalDiscItems = Math.max(1, discGroup.totalCount);
                            return (
                              <ActivityTreeBranchItem
                                key={discKey}
                                isFirst={discIdx === 0}
                                isLast={discIdx === sec.groups.length - 1}
                                elbowCenterPx={19}
                                lineCls={sec.branchLineCls}
                                stemCls={sec.branchStemCls}
                              >
                                <div className="flex flex-col">
                                  <div
                                    onClick={() => toggleTreeNode(discKey)}
                                    className={`flex items-center justify-between gap-2 px-3 py-1.5 min-h-[42px] sm:min-h-[38px] rounded-xl cursor-pointer transition-colors group ${
                                      discExpanded
                                        ? 'bg-white/[0.05] hover:bg-white/[0.07] text-white'
                                        : 'bg-white/[0.025] hover:bg-white/[0.05] text-slate-200 hover:text-white'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      <ChevronDown
                                        size={14}
                                        className={`text-slate-400 shrink-0 transition-transform duration-150 ${
                                          discExpanded ? '' : '-rotate-90'
                                        }`}
                                      />
                                      {discExpanded ? (
                                        <FolderOpen size={15} className={`${sec.discFolderCls} shrink-0`} />
                                      ) : (
                                        <Folder size={15} className={`${sec.discFolderCls} shrink-0`} />
                                      )}
                                      <span className={`w-2 h-2 rounded-full shrink-0 ${discColorMeta.dotCls}`} />
                                      <span className="text-[13px] font-medium truncate">
                                        {discGroup.disciplineName}
                                      </span>
                                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                        {discGroup.totalCount}a
                                      </span>
                                    </div>

                                    <div
                                      className="flex items-center gap-2 shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {discGroup.totalSeconds > 0 && (
                                        <span className="hidden sm:inline text-[11px] font-mono text-slate-400 tabular-nums">
                                          {formatDurationSeconds(discGroup.totalSeconds)}
                                        </span>
                                      )}
                                      <span
                                        className="hidden md:flex w-14 h-1.5 rounded-full bg-white/[0.08] overflow-hidden shrink-0"
                                        title="Distribuição por bloco"
                                      >
                                        <span
                                          className="h-full bg-sky-400/85"
                                          style={{ width: `${(discGroup.blockCounts.revisao / totalDiscItems) * 100}%` }}
                                        />
                                        <span
                                          className="h-full bg-indigo-400/85"
                                          style={{ width: `${(discGroup.blockCounts.estudo / totalDiscItems) * 100}%` }}
                                        />
                                        <span
                                          className="h-full bg-violet-400/85"
                                          style={{ width: `${(discGroup.blockCounts.questoes / totalDiscItems) * 100}%` }}
                                        />
                                        <span
                                          className="h-full bg-amber-400/85"
                                          style={{ width: `${(discGroup.blockCounts.retomada / totalDiscItems) * 100}%` }}
                                        />
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => openNewRecord(sec.kind, discGroup.disciplineId)}
                                        title={`Adicionar em ${discGroup.disciplineName}`}
                                        className="w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors shrink-0"
                                      >
                                        <Plus size={14} />
                                      </button>
                                    </div>
                                  </div>

                                  {discExpanded && (
                                    <div className="flex flex-col gap-1 pt-1 pb-0.5">
                                      {discGroup.items.map((act, actIdx) => {
                                        const actWeakPoints = getActivityWeakPoints(act);
                                        const blockSummary = getActivityBlockSummary(act);
                                        const breakdown = formatTopicBreakdown(act);
                                        const isOverdue =
                                          !act.actualDate &&
                                          Boolean(act.plannedDate && act.plannedDate < todayKey);
                                        const isConfirmingDelete = confirmDeleteId === act.id;
                                        const isBusy = busyActivityId === act.id;

                                        return (
                                          <ActivityTreeBranchItem
                                            key={act.id}
                                            isFirst={actIdx === 0}
                                            isLast={actIdx === discGroup.items.length - 1}
                                            elbowCenterPx={18}
                                            lineCls={sec.branchLineCls}
                                            stemCls={sec.branchStemCls}
                                          >
                                            <div className="group flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-white/[0.02] sm:bg-transparent hover:bg-white/[0.045] px-2.5 py-2 sm:py-1 min-h-[42px] sm:min-h-[34px] transition-colors">
                                              <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                                                <span
                                                  className={`mt-1.5 sm:mt-0 w-1.5 h-1.5 rounded-full shrink-0 ${
                                                    isOverdue ? 'bg-rose-400' : sec.itemDotCls
                                                  }`}
                                                />
                                                <div className="min-w-0 flex-1">
                                                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                                                    <span className="text-[12.5px] sm:text-[12px] text-slate-200 group-hover:text-white break-words">
                                                      {act.subject}
                                                    </span>
                                                    {isOverdue && (
                                                      <span className="text-[10.5px] text-rose-300 font-medium">
                                                        · Atrasada
                                                      </span>
                                                    )}
                                                    <span className="text-[11px] sm:text-[10.5px] text-slate-500 whitespace-nowrap tabular-nums">
                                                      · {blockSummary.label}
                                                      {sec.kind === 'planned'
                                                        ? act.plannedDate
                                                          ? ` · ${formatDateBrShort(act.plannedDate)}`
                                                          : ''
                                                        : ` · ${formatDurationSeconds(act.durationSeconds)} · ${formatDateBrShort(
                                                            act.actualDate
                                                          )}`}
                                                    </span>
                                                  </div>
                                                  {breakdown && (
                                                    <div className="text-[10.5px] font-mono text-slate-500 truncate tabular-nums">
                                                      {breakdown}
                                                    </div>
                                                  )}
                                                  {actWeakPoints.length > 0 && (
                                                    <div className="text-[10.5px] text-amber-300/80 flex items-center gap-1 truncate">
                                                      <AlertTriangle size={10} className="shrink-0" />
                                                      <span className="truncate">
                                                        {actWeakPoints.join(' · ')}
                                                      </span>
                                                    </div>
                                                  )}
                                                </div>
                                              </div>

                                              {isConfirmingDelete ? (
                                                <div className="flex items-center justify-end gap-1.5 shrink-0 text-[11px]">
                                                  <span className="text-rose-300">Excluir?</span>
                                                  <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => void handleConfirmDelete(act.id)}
                                                    className="min-h-[30px] sm:min-h-0 px-2.5 sm:px-2 py-0.5 rounded bg-rose-600 text-white font-medium"
                                                  >
                                                    Sim
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteId(null)}
                                                    className="min-h-[30px] sm:min-h-0 px-2 py-0.5 rounded bg-white/[0.06] text-slate-300"
                                                  >
                                                    Não
                                                  </button>
                                                </div>
                                              ) : (
                                                <div className="flex items-center justify-end gap-1.5 sm:gap-1 shrink-0">
                                                  {sec.kind === 'planned' && onStartTimerForActivity && (
                                                    <button
                                                      type="button"
                                                      onClick={() => onStartTimerForActivity(act)}
                                                      className={`min-h-[34px] sm:min-h-0 px-2.5 sm:px-2 py-1 sm:py-0.5 rounded text-[11px] inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                                        activeTimerActivityId === act.id
                                                          ? 'bg-[#29303d] text-[#eceef2]'
                                                          : 'bg-white/[0.05] hover:bg-white/[0.09] text-[#cfd5e0]'
                                                      }`}
                                                    >
                                                      <Timer size={11} />
                                                      <span>Iniciar</span>
                                                    </button>
                                                  )}
                                                  {sec.kind === 'planned' && onUpdateActivity && (
                                                    <button
                                                      type="button"
                                                      disabled={isBusy}
                                                      onClick={() => void handleQuickComplete(act)}
                                                      className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-2 py-1 sm:py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-[11px] text-emerald-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                                                    >
                                                      <Check size={11} />
                                                      <span>Concluir</span>
                                                    </button>
                                                  )}
                                                  {onUpdateActivity && (
                                                    <button
                                                      type="button"
                                                      onClick={() => openEditRecord(act)}
                                                      className="w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center rounded bg-white/[0.04] sm:bg-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
                                                      title="Editar"
                                                    >
                                                      <Pencil size={12} />
                                                    </button>
                                                  )}
                                                  <button
                                                    type="button"
                                                    onClick={() => setConfirmDeleteId(act.id)}
                                                    className="w-8 h-8 sm:w-6 sm:h-6 flex items-center justify-center rounded bg-white/[0.04] sm:bg-transparent text-slate-400 hover:text-rose-300 hover:bg-white/[0.06] transition-colors"
                                                    title="Excluir"
                                                  >
                                                    <Trash2 size={12} />
                                                  </button>
                                                </div>
                                              )}
                                            </div>
                                          </ActivityTreeBranchItem>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </ActivityTreeBranchItem>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </section>

      {/* ── INSIGHTS OPERACIONAIS (SITUAÇÃO DO DIA + ASSUNTOS & PONTOS FRACOS) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Situação do dia */}
        <section className="lg:col-span-5 rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3 size={15} className="text-emerald-400 shrink-0" />
              <h3 className="text-[14px] font-medium text-[#eef0f4] truncate">
                Situação do dia ·{' '}
                <span className="text-[#cbb086] font-normal">{activeChartDateLabel}</span>
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {daySituation.completedCount}/{daySituation.totalCount}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 88 88" className="w-full h-full -rotate-90">
                <circle
                  cx="44"
                  cy="44"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth="8"
                />
                {daySituation.plannedCount > 0 && (
                  <circle
                    cx="44"
                    cy="44"
                    r={radius}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="8"
                    strokeDasharray={`${plannedLen} ${circumference}`}
                    strokeDashoffset={-completedLen}
                    strokeLinecap="butt"
                  />
                )}
                {daySituation.completedCount > 0 && (
                  <circle
                    cx="44"
                    cy="44"
                    r={radius}
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="8"
                    strokeDasharray={`${completedLen} ${circumference}`}
                    strokeLinecap="round"
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[16px] font-semibold text-white tabular-nums leading-none">
                  {daySituation.completionPct}%
                </span>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0 flex-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Concluídas
                </span>
                <span className="font-mono text-emerald-300 tabular-nums">
                  {daySituation.completedCount}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  Programadas
                </span>
                <span className="font-mono text-amber-300 tabular-nums">
                  {daySituation.plannedCount}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-white/[0.06]">
                <span className="text-slate-500">Tempo no dia</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatDurationSeconds(daySituation.studiedSeconds)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {STUDY_BLOCK_OPTIONS.map((opt) => {
              const stats = daySituation.byBlock[opt.id];
              const blockTotal = stats.planned + stats.completed;
              const completedWidthPct =
                daySituation.maxBlockTotal > 0
                  ? (stats.completed / daySituation.maxBlockTotal) * 100
                  : 0;
              const plannedWidthPct =
                daySituation.maxBlockTotal > 0
                  ? (stats.planned / daySituation.maxBlockTotal) * 100
                  : 0;

              return (
                <div
                  key={opt.id}
                  className="grid grid-cols-[78px_1fr_44px] items-center gap-2.5 text-[11.5px]"
                >
                  <span className="text-slate-300 truncate">{opt.label}</span>
                  <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden flex">
                    {completedWidthPct > 0 && (
                      <div
                        style={{ width: `${completedWidthPct}%` }}
                        className="h-full bg-emerald-400/90 transition-all duration-300"
                      />
                    )}
                    {plannedWidthPct > 0 && (
                      <div
                        style={{ width: `${plannedWidthPct}%` }}
                        className="h-full bg-amber-400/85 transition-all duration-300"
                      />
                    )}
                  </div>
                  <span className="text-right font-mono text-[11px] tabular-nums text-slate-400">
                    {blockTotal === 0 ? (
                      <span className="text-slate-600">0</span>
                    ) : (
                      <>
                        <span className="text-emerald-300">{stats.completed}</span>
                        <span className="text-slate-600">/</span>
                        <span className="text-amber-300">{blockTotal}</span>
                      </>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Assuntos & Pontos fracos em abas */}
        <section className="lg:col-span-7 rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-[#141519] border border-[#282a32] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setInsightsTab('topics')}
                className={`min-h-[34px] sm:min-h-0 px-3 sm:py-1 rounded-md transition-colors tabular-nums ${
                  insightsTab === 'topics'
                    ? 'bg-[#262932] text-[#eef0f4] font-medium'
                    : 'text-[#888f9c] hover:text-[#d5d8e0]'
                }`}
              >
                Assuntos ({topicAnalytics.length})
              </button>
              <button
                type="button"
                onClick={() => setInsightsTab('weak')}
                className={`min-h-[34px] sm:min-h-0 px-3 sm:py-1 rounded-md transition-colors tabular-nums ${
                  insightsTab === 'weak'
                    ? 'bg-[#2a241d] text-[#e7d6be] font-medium'
                    : 'text-[#888f9c] hover:text-[#e7d6be]'
                }`}
              >
                Pontos fracos ({weakPointAnalytics.length})
              </button>
            </div>

            {insightsTab === 'topics' && topicAnalytics.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-lg bg-[#141519] border border-[#282a32] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTopicRankingOnlyRevisions(false)}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      !topicRankingOnlyRevisions ? 'bg-[#262932] text-[#eaecf0]' : 'text-[#888f9c]'
                    }`}
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopicRankingOnlyRevisions(true)}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      topicRankingOnlyRevisions ? 'bg-[#212b36] text-[#a7c2dc]' : 'text-[#888f9c]'
                    }`}
                  >
                    Revisões
                  </button>
                </div>

                <div className="inline-flex rounded-lg bg-[#141519] border border-[#282a32] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTopicRankingSort('count')}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      topicRankingSort === 'count' ? 'bg-[#262932] text-[#eaecf0]' : 'text-[#888f9c]'
                    }`}
                  >
                    Freq.
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopicRankingSort('time')}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      topicRankingSort === 'time' ? 'bg-[#262932] text-[#eaecf0]' : 'text-[#888f9c]'
                    }`}
                  >
                    Tempo
                  </button>
                </div>
              </div>
            )}
          </div>

          {insightsTab === 'topics' ? (
            topicAnalytics.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#7c8391]">
                Nenhum assunto concluído neste filtro.
              </p>
            ) : (() => {
              const visibleRows = topicRankingExpanded
                ? topicAnalytics
                : topicAnalytics.slice(0, 6);
              const maxVal = Math.max(
                1,
                ...visibleRows.map((r) =>
                  topicRankingSort === 'time'
                    ? topicRankingOnlyRevisions
                      ? r.revisionSeconds
                      : r.totalSeconds
                    : topicRankingOnlyRevisions
                    ? r.revisionSessions
                    : r.totalSessions
                )
              );

              return (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {visibleRows.map((item, idx) => {
                      const discColor = getDisciplineColorMeta(item.disciplineColor);
                      const activeMetric =
                        topicRankingSort === 'time'
                          ? topicRankingOnlyRevisions
                            ? item.revisionSeconds
                            : item.totalSeconds
                          : topicRankingOnlyRevisions
                          ? item.revisionSessions
                          : item.totalSessions;
                      const barPct = Math.max(6, Math.round((activeMetric / maxVal) * 100));
                      const isFiltered =
                        historySearch.trim().toLowerCase() === item.name.toLowerCase();
                      const displaySec = topicRankingOnlyRevisions
                        ? item.revisionSeconds
                        : item.totalSeconds;
                      const displayCount = topicRankingOnlyRevisions
                        ? item.revisionSessions
                        : item.totalSessions;

                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            setHistorySearch((prev) =>
                              prev.trim().toLowerCase() === item.name.toLowerCase() ? '' : item.name
                            )
                          }
                          className={`text-left rounded-lg border px-3 py-2.5 transition-colors space-y-1.5 ${
                            isFiltered
                              ? 'bg-[#212731] border-[#4b5b73]'
                              : 'bg-[#16171b] border-[#262831] hover:border-[#363a47]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[10.5px] font-mono text-[#767d8b] tabular-nums w-4 shrink-0">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className={`w-2 h-2 rounded-full shrink-0 opacity-85 ${discColor.dotCls}`} />
                              <span className="text-xs text-[#e9ebf0] truncate">{item.name}</span>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-[#cfd5e0] shrink-0">
                              <span className="text-[#a8bfd6]">{displayCount}x</span>
                              <span className="text-[#69707d] mx-1">·</span>
                              {formatDurationSeconds(displaySec)}
                            </span>
                          </div>
                          <div className="h-1 w-full rounded-full bg-[#23262f] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#5b7a99]"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {topicAnalytics.length > 6 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setTopicRankingExpanded((v) => !v)}
                        className="text-[11.5px] text-[#95a4ba] hover:text-[#e2e7ef] py-1"
                      >
                        {topicRankingExpanded
                          ? 'Mostrar top 6'
                          : `Ver todos (${topicAnalytics.length})`}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()
          ) : weakPointAnalytics.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#7c8391]">
              Nenhum ponto fraco registrado neste filtro.
            </p>
          ) : (() => {
            const visibleRows = weakPointRankingExpanded
              ? weakPointAnalytics
              : weakPointAnalytics.slice(0, 6);
            const maxCount = Math.max(1, ...visibleRows.map((r) => r.count));

            return (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {visibleRows.map((item, idx) => {
                    const discColor = getDisciplineColorMeta(item.disciplineColor);
                    const barPct = Math.max(8, Math.round((item.count / maxCount) * 100));
                    const isFiltered =
                      historySearch.trim().toLowerCase() === item.name.toLowerCase();

                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setHistorySearch((prev) =>
                            prev.trim().toLowerCase() === item.name.toLowerCase() ? '' : item.name
                          )
                        }
                        className={`text-left rounded-lg border px-3 py-2.5 transition-colors space-y-1.5 ${
                          isFiltered
                            ? 'bg-[#2a241d] border-[#6b573b]'
                            : 'bg-[#16171b] border-[#262831] hover:border-[#3c362c]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[10.5px] font-mono text-[#767d8b] tabular-nums w-4 shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className={`w-2 h-2 rounded-full shrink-0 opacity-85 ${discColor.dotCls}`} />
                            <span className="text-xs text-[#e9ebf0] truncate">{item.name}</span>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[#dcb684] shrink-0">
                            {item.count}x
                            {item.lastDate && (
                              <span className="text-[#8e95a3] ml-1">
                                · {formatDateBrShort(item.lastDate).slice(0, 5)}
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-1 w-full rounded-full bg-[#23262f] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#b0864f]"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {weakPointAnalytics.length > 6 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setWeakPointRankingExpanded((v) => !v)}
                      className="text-[11.5px] text-[#baa281] hover:text-[#e7d6be] py-1"
                    >
                      {weakPointRankingExpanded
                        ? 'Mostrar top 6'
                        : `Ver todos (${weakPointAnalytics.length})`}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
        </section>
      </div>

      <StudyActivityFormModal
        open={activityModalOpen}
        disciplines={disciplines}
        activities={activities}
        initialDisciplineId={activityModalDisciplineId || activeDisciplines[0]?.id || undefined}
        initialMode={activityModalMode}
        editingActivity={editingActivity}
        onClose={() => {
          setActivityModalOpen(false);
          setEditingActivity(null);
          setActivityModalDisciplineId(undefined);
        }}
        onSaveActivity={onSaveActivity}
        onUpdateActivity={onUpdateActivity}
        onUpdateDiscipline={onUpdateDiscipline}
        onCreateDiscipline={onCreateDiscipline}
        onStartTimerAfterSave={
          onStartTimerForActivity
            ? (saved) => {
                if ('id' in saved && !saved.actualDate) {
                  onStartTimerForActivity(saved);
                }
              }
            : undefined
        }
      />
    </div>
  );
}
