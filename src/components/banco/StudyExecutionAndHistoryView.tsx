'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderTree,
  List,
  MoreVertical,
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
    <div className="relative pl-5 sm:pl-6">
      <span
        aria-hidden="true"
        style={{
          top: isFirst ? '-6px' : '0px',
          height: isFirst ? `${elbowCenterPx + 6}px` : `${elbowCenterPx}px`,
        }}
        className={`pointer-events-none absolute left-2 sm:left-2.5 w-3 sm:w-3.5 border-l border-b ${lineCls} rounded-bl-lg`}
      />
      {!isLast && (
        <span
          aria-hidden="true"
          style={{ top: `${elbowCenterPx}px` }}
          className={`pointer-events-none absolute left-2 sm:left-2.5 -bottom-1.5 w-px ${stemCls}`}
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
  const [historyScope, setHistoryScope] = useState<'all' | 'planned' | 'completed'>('all');
  const [historyViewMode, setHistoryViewMode] = useState<'tree' | 'list'>('tree');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [topicRankingOpen, setTopicRankingOpen] = useState(false);
  const [topicRankingSort, setTopicRankingSort] = useState<'count' | 'time'>('count');
  const [topicRankingOnlyRevisions, setTopicRankingOnlyRevisions] = useState(false);
  const [topicRankingExpanded, setTopicRankingExpanded] = useState(false);
  const [weakPointRankingOpen, setWeakPointRankingOpen] = useState(false);
  const [weakPointRankingExpanded, setWeakPointRankingExpanded] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!preselectedExecution) return;
    if (preselectedExecution.disciplineId) {
      setHistoryDiscFilter(preselectedExecution.disciplineId);
    }
    if (preselectedExecution.subjectHint !== undefined) {
      setHistorySearch(preselectedExecution.subjectHint);
    }
    onClearPreselection();
  }, [preselectedExecution, onClearPreselection]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);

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

  const toggleTreeNode = (nodeKey: string) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [nodeKey]: !prev[nodeKey],
    }));
  };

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
      if (dateFrom && (!actDateKey || actDateKey < dateFrom)) continue;
      if (dateTo && (!actDateKey || actDateKey > dateTo)) continue;
      const disc = disciplineById.get(act.disciplineId);
      const matchesQuery =
        !q ||
        act.subject.toLowerCase().includes(q) ||
        act.disciplineName.toLowerCase().includes(q) ||
        getActivityTopics(act).some(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.parentTopic && t.parentTopic.toLowerCase().includes(q)) ||
            (disc?.subtopicsByTopic &&
              Object.entries(disc.subtopicsByTopic).some(
                ([pKey, subs]) =>
                  pKey.toLowerCase().includes(q) &&
                  Array.isArray(subs) &&
                  subs.some((s) => s.trim().toLowerCase() === t.name.trim().toLowerCase())
              ))
        ) ||
        getActivityWeakPoints(act).some((w) => w.toLowerCase().includes(q));
      if (!matchesQuery) {
        continue;
      }
      const actTopics = getActivityTopics(act);
      const blocksInAct = new Set<StudyBlockType>(
        actTopics.length > 0 ? actTopics.map((t) => t.blockType ?? act.blockType) : [act.blockType]
      );
      for (const b of blocksInAct) {
        counts[b] = (counts[b] || 0) + 1;
      }
    }
    return counts;
  }, [activities, historyDiscFilter, historySearch, dateFrom, dateTo]);

  const filteredActivities = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return activities.filter((act) => {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) return false;
      if (historyBlockFilter !== 'all' && !activityHasBlock(act, historyBlockFilter)) return false;
      const actDateKey = act.actualDate || act.plannedDate || '';
      if (dateFrom && (!actDateKey || actDateKey < dateFrom)) return false;
      if (dateTo && (!actDateKey || actDateKey > dateTo)) return false;
      if (q) {
        const disc = disciplineById.get(act.disciplineId);
        const matchesSubject = act.subject.toLowerCase().includes(q);
        const matchesDisc = act.disciplineName.toLowerCase().includes(q);
        const matchesTopic = getActivityTopics(act).some(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.parentTopic && t.parentTopic.toLowerCase().includes(q)) ||
            (disc?.subtopicsByTopic &&
              Object.entries(disc.subtopicsByTopic).some(
                ([pKey, subs]) =>
                  pKey.toLowerCase().includes(q) &&
                  Array.isArray(subs) &&
                  subs.some((s) => s.trim().toLowerCase() === t.name.trim().toLowerCase())
              ))
        );
        const matchesWeakPoint = getActivityWeakPoints(act).some((w) =>
          w.toLowerCase().includes(q)
        );
        if (!matchesSubject && !matchesDisc && !matchesTopic && !matchesWeakPoint) {
          return false;
        }
      }
      return true;
    });
  }, [activities, historySearch, historyDiscFilter, historyBlockFilter, dateFrom, dateTo]);

  const plannedActivities = useMemo(() => {
    return filteredActivities
      .filter((act) => !act.actualDate)
      .sort((a, b) => {
        const da = a.plannedDate || '9999-12-31';
        const db = b.plannedDate || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [filteredActivities]);

  const completedActivities = useMemo(() => {
    return filteredActivities
      .filter((act) => Boolean(act.actualDate))
      .sort((a, b) => {
        const da = a.actualDate || '';
        const db = b.actualDate || '';
        if (da !== db) return db.localeCompare(da);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [filteredActivities]);

  const plannedTree = useMemo(
    () => buildFolderTree(plannedActivities, disciplineById),
    [plannedActivities, disciplineById]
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

  const yesterdayKey = useMemo(() => shiftLocalDateKey(todayKey, -1), [todayKey]);
  const last7FromKey = useMemo(() => shiftLocalDateKey(todayKey, -6), [todayKey]);
  const monthStartKey = useMemo(() => `${todayKey.slice(0, 7)}-01`, [todayKey]);

  const isSingleDay = Boolean(dateFrom && dateTo && dateFrom === dateTo);
  const singleDayLabel = isSingleDay
    ? dateFrom === todayKey
      ? 'Hoje'
      : dateFrom === yesterdayKey
        ? 'Ontem'
        : formatDateBrShort(dateFrom)
    : '';

  const selectSingleDay = (dayKey: string) => {
    setDateFrom(dayKey);
    setDateTo(dayKey);
  };

  const stepSingleDay = (deltaDays: number) => {
    const baseKey = isSingleDay
      ? dateFrom
      : deltaDays < 0
        ? todayKey
        : yesterdayKey;
    const nextKey = shiftLocalDateKey(baseKey, deltaDays);
    selectSingleDay(nextKey);
  };

  const activeFilterCount =
    (historySearch.trim() ? 1 : 0) +
    (historyDiscFilter !== 'all' ? 1 : 0) +
    (historyBlockFilter !== 'all' ? 1 : 0) +
    (historyScope !== 'all' ? 1 : 0) +
    (dateFrom || dateTo ? 1 : 0);

  const clearAllHistoryFilters = () => {
    setHistorySearch('');
    setHistoryDiscFilter('all');
    setHistoryBlockFilter('all');
    setHistoryScope('all');
    setDateFrom('');
    setDateTo('');
  };

  const historySummary = useMemo(() => {
    let totalSeconds = 0;
    for (const act of completedActivities) {
      totalSeconds += act.durationSeconds || 0;
    }
    return {
      totalSeconds,
      completedCount: completedActivities.length,
      plannedCount: plannedActivities.length,
      count: filteredActivities.length,
    };
  }, [filteredActivities, completedActivities, plannedActivities]);

  const activeChartDateKey = isSingleDay ? dateFrom : todayKey;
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
      if (dateFrom && act.actualDate < dateFrom) continue;
      if (dateTo && act.actualDate > dateTo) continue;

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
    dateFrom,
    dateTo,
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
      if (dateFrom && (!actDateKey || actDateKey < dateFrom)) continue;
      if (dateTo && (!actDateKey || actDateKey > dateTo)) continue;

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
  }, [activities, disciplineById, historyDiscFilter, historyBlockFilter, dateFrom, dateTo]);

  return (
    <div className="space-y-6">
      {/* ── BLOCOS DE FILTRO AMPLIADOS E CLEAN ── */}
      {activeDisciplines.length === 0 ? (
        <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-7 text-center space-y-3">
          <p className="text-[14px] font-normal text-[#cfd4de]">
            Cadastre sua primeira disciplina antes de organizar suas atividades.
          </p>
          <button
            type="button"
            onClick={onGoToPlans}
            className="px-4 py-2 rounded-lg bg-[#272a33] hover:bg-[#313540] border border-[#3a3f4d] text-xs font-normal text-[#e6e8ec] transition-colors"
          >
            Ir para Bancada
          </button>
        </section>
      ) : (
        <section aria-label="Filtrar atividades por bloco" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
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
                className={`group relative overflow-hidden rounded-xl border text-left transition-colors duration-150 h-[86px] sm:h-[96px] flex items-stretch ${
                  isFiltered ? visual.activeSurface : visual.idleSurface
                } ${isFiltered ? visual.activeBorder : visual.idleBorder}`}
              >
                <div className="relative w-24 sm:w-28 shrink-0 overflow-hidden bg-[#141519]">
                  <img
                    src={visual.imageSrc}
                    alt={visual.imageAlt}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-[1.04]"
                  />
                  <div
                    className={`pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-r ${
                      isFiltered ? visual.activeFadeToCls : visual.idleFadeToCls
                    }`}
                  />
                </div>

                <div className="relative z-10 flex-1 min-w-0 px-4 py-3 flex flex-col justify-center gap-1">
                  <span className="text-[15px] sm:text-[15.5px] font-medium tracking-[-0.01em] text-[#eef0f4] leading-tight truncate">
                    {b.label}
                  </span>
                  <div className="flex items-center gap-1.5 text-[12.5px] font-normal tabular-nums">
                    <span className="text-[#9aa1ae]">
                      {countForBlock} {countForBlock === 1 ? 'atividade' : 'atividades'}
                    </span>
                    {isFiltered && (
                      <span className={visual.accentTextCls}>· Filtrado</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* ── ASSUNTOS MAIS REVISADOS / ESTUDADOS ── */}
      {topicAnalytics.length > 0 && (
        <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-5 sm:p-6 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setTopicRankingOpen((v) => !v)}
              className="flex items-center gap-2.5 text-left group min-w-0"
            >
              {topicRankingOpen ? (
                <ChevronDown size={15} className="text-[#888f9c] shrink-0" />
              ) : (
                <ChevronRight size={15} className="text-[#888f9c] shrink-0" />
              )}
              <BarChart3 size={16} className="text-[#8ca8c7] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-[15px] font-medium tracking-[-0.01em] text-[#eef0f4] truncate">
                  {topicRankingOnlyRevisions ? 'Assuntos Mais Revisados' : 'Assuntos Mais Estudados & Revisados'}
                </h3>
                <p className="text-[12px] font-normal text-[#8b92a0] tabular-nums">
                  {topicAnalytics.length} {topicAnalytics.length === 1 ? 'assunto contabilizado' : 'assuntos contabilizados'} · clique para filtrar
                </p>
              </div>
            </button>

            {topicRankingOpen && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-[#141519] border border-[#282a32] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTopicRankingOnlyRevisions(false)}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      !topicRankingOnlyRevisions
                        ? 'bg-[#262932] text-[#eaecf0]'
                        : 'text-[#888f9c] hover:text-[#d5d8e0]'
                    }`}
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopicRankingOnlyRevisions(true)}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      topicRankingOnlyRevisions
                        ? 'bg-[#212b36] text-[#a7c2dc]'
                        : 'text-[#888f9c] hover:text-[#a7c2dc]'
                    }`}
                  >
                    Só revisões
                  </button>
                </div>

                <div className="inline-flex rounded-lg bg-[#141519] border border-[#282a32] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTopicRankingSort('count')}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      topicRankingSort === 'count'
                        ? 'bg-[#262932] text-[#eaecf0]'
                        : 'text-[#888f9c] hover:text-[#d5d8e0]'
                    }`}
                  >
                    Frequência
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopicRankingSort('time')}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      topicRankingSort === 'time'
                        ? 'bg-[#262932] text-[#eaecf0]'
                        : 'text-[#888f9c] hover:text-[#d5d8e0]'
                    }`}
                  >
                    Tempo
                  </button>
                </div>
              </div>
            )}
          </div>

          {topicRankingOpen && (
            <div className="space-y-1.5">
              {(() => {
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
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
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
                            className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors space-y-2 ${
                              isFiltered
                                ? 'bg-[#212731] border-[#4b5b73]'
                                : 'bg-[#16171b] border-[#262831] hover:border-[#363a47]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[11px] font-mono text-[#767d8b] tabular-nums w-5 shrink-0">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 opacity-85 ${discColor.dotCls}`}
                                />
                                <span className="text-[13.5px] font-normal text-[#e9ebf0] truncate">
                                  {item.name}
                                </span>
                                <span className="text-[12px] font-normal text-[#7e8594] truncate hidden sm:inline">
                                  · {item.disciplineName}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[12px] font-mono tabular-nums shrink-0">
                                <span className="text-[#a8bfd6]">
                                  {displayCount}x
                                </span>
                                {!topicRankingOnlyRevisions && item.revisionSessions > 0 && (
                                  <span className="text-[#7c8c9c]">
                                    ({item.revisionSessions} rev)
                                  </span>
                                )}
                                <span className="text-[#69707d]">·</span>
                                <span className="text-[#cfd5e0]">
                                  {formatDurationSeconds(displaySec)}
                                </span>
                              </div>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#23262f] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#5b7a99] transition-all"
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {topicAnalytics.length > 6 && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setTopicRankingExpanded((v) => !v)}
                          className="text-[11px] text-[#95a4ba] hover:text-[#e2e7ef] transition-colors"
                        >
                          {topicRankingExpanded
                            ? 'Mostrar apenas top 6'
                            : `Ver todos (${topicAnalytics.length})`}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </section>
      )}

      {/* ── PONTOS FRACOS RECORRENTES ── */}
      {weakPointAnalytics.length > 0 && (
        <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-5 sm:p-6 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setWeakPointRankingOpen((v) => !v)}
              className="flex items-center gap-2.5 text-left group min-w-0"
            >
              {weakPointRankingOpen ? (
                <ChevronDown size={15} className="text-[#888f9c] shrink-0" />
              ) : (
                <ChevronRight size={15} className="text-[#888f9c] shrink-0" />
              )}
              <AlertTriangle size={16} className="text-[#c89d66] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-[15px] font-medium tracking-[-0.01em] text-[#eef0f4] truncate">
                  Pontos Fracos Recorrentes
                </h3>
                <p className="text-[12px] font-normal text-[#8b92a0] tabular-nums">
                  {weakPointAnalytics.length}{' '}
                  {weakPointAnalytics.length === 1 ? 'ponto fraco registrado' : 'pontos fracos registrados'} · clique para filtrar
                </p>
              </div>
            </button>
          </div>

          {weakPointRankingOpen && (
            <div className="space-y-2">
              {(() => {
                const visibleRows = weakPointRankingExpanded
                  ? weakPointAnalytics
                  : weakPointAnalytics.slice(0, 6);
                const maxCount = Math.max(1, ...visibleRows.map((r) => r.count));

                return (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {visibleRows.map((item, idx) => {
                        const discColor = getDisciplineColorMeta(item.disciplineColor);
                        const barPct = Math.max(8, Math.round((item.count / maxCount) * 100));
                        const isFiltered =
                          historySearch.trim().toLowerCase() === item.name.toLowerCase();
                        const subjectsPreview = item.subjects.slice(0, 2).join(', ');

                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() =>
                              setHistorySearch((prev) =>
                                prev.trim().toLowerCase() === item.name.toLowerCase() ? '' : item.name
                              )
                            }
                            className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors space-y-2 ${
                              isFiltered
                                ? 'bg-[#2a241d] border-[#6b573b]'
                                : 'bg-[#16171b] border-[#262831] hover:border-[#3c362c]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[11px] font-mono text-[#767d8b] tabular-nums w-5 shrink-0">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 opacity-85 ${discColor.dotCls}`}
                                />
                                <span className="text-[13.5px] font-normal text-[#e9ebf0] truncate">
                                  {item.name}
                                </span>
                                <span className="text-[12px] font-normal text-[#7e8594] truncate hidden sm:inline">
                                  · {item.disciplineName}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[12px] font-mono tabular-nums shrink-0">
                                <span className="text-[#dcb684]">{item.count}x</span>
                                {item.lastDate && (
                                  <>
                                    <span className="text-[#69707d]">·</span>
                                    <span className="text-[#9fa6b4]">
                                      {formatDateBrShort(item.lastDate).slice(0, 5)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            {subjectsPreview && (
                              <p className="pl-7 text-[11.5px] text-[#838a98] truncate">
                                {subjectsPreview}
                              </p>
                            )}
                            <div className="h-1.5 w-full rounded-full bg-[#23262f] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#b0864f] transition-all"
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {weakPointAnalytics.length > 6 && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setWeakPointRankingExpanded((v) => !v)}
                          className="text-[11px] text-[#baa281] hover:text-[#e7d6be] transition-colors"
                        >
                          {weakPointRankingExpanded
                            ? 'Mostrar apenas top 6'
                            : `Ver todos (${weakPointAnalytics.length})`}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </section>
      )}

      {/* ── PASTAS & HISTÓRICO DE ATIVIDADES (ESTILO CADERNOS) ── */}
      <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-5 sm:p-6 space-y-5">
        {/* Cabeçalho limpo sem imagem */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0 space-y-1">
              <h3 className="text-lg sm:text-[20px] font-medium tracking-[-0.015em] text-[#eef0f4] flex items-center gap-2.5">
                <FolderTree size={18} className="text-amber-400 shrink-0" />
                <span>Atividades</span>
              </h3>
              <p className="text-[13px] font-normal text-[#949ba8] tabular-nums">
                {historySummary.plannedCount}{' '}
                {historySummary.plannedCount === 1 ? 'programada' : 'programadas'} ·{' '}
                {historySummary.completedCount}{' '}
                {historySummary.completedCount === 1 ? 'realizada' : 'realizadas'}
                {historySummary.totalSeconds > 0 &&
                  ` · ${formatDurationSeconds(historySummary.totalSeconds)} estudados`}
                {isSingleDay && (
                  <span className="text-[#cbb086]">{` · Dia ${singleDayLabel}`}</span>
                )}
              </p>
            </div>
          </div>

          {activeDisciplines.length > 0 && (
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => openNewRecord('planned')}
                className="px-3.5 py-2 rounded-lg bg-[#27221b] hover:bg-[#312a21] border border-[#4c4031] text-[#dec8a6] text-[12.5px] font-normal inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <CalendarClock size={14} />
                <span>+ Programar</span>
              </button>
              <button
                type="button"
                onClick={() => openNewRecord('completed')}
                className="px-3.5 py-2 rounded-lg bg-[#1d2822] hover:bg-[#23322a] border border-[#384e42] text-[#c2d9cb] text-[12.5px] font-normal inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Plus size={14} />
                <span>+ Registrar</span>
              </button>
            </div>
          )}
        </div>

        {/* Barra limpa: Busca + Filtro por dia + Menu 3 pontinhos */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <div className="relative flex-1 min-w-[200px] sm:max-w-[320px]">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#737b8a] pointer-events-none"
            />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Buscar assunto, ponto fraco ou disciplina..."
              className="w-full h-9 bg-[#15161a] border border-white/[0.08] focus:border-white/25 rounded-lg pl-9 pr-8 text-[13px] text-slate-200 placeholder:text-[#6f7785] focus:outline-none transition-colors"
            />
            {historySearch && (
              <button
                type="button"
                onClick={() => setHistorySearch('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            {/* Filtro rápido por dia */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (dateFrom === todayKey && dateTo === todayKey) {
                    setDateFrom('');
                    setDateTo('');
                  } else {
                    selectSingleDay(todayKey);
                  }
                }}
                title={
                  dateFrom === todayKey && dateTo === todayKey
                    ? 'Mostrando hoje (clique para mostrar todos os dias)'
                    : 'Filtrar atividades de hoje'
                }
                className={`h-9 px-2.5 rounded-lg border text-[12px] font-normal transition-colors whitespace-nowrap ${
                  dateFrom === todayKey && dateTo === todayKey
                    ? 'bg-[#252832] border-[#4e5970] text-[#eef0f4]'
                    : 'bg-[#15161a] border-white/[0.08] text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
                }`}
              >
                Hoje
              </button>

              <div
                className={`inline-flex items-center h-9 rounded-lg border transition-colors ${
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
                  className="h-full px-2 text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] rounded-l-lg transition-colors"
                >
                  <ChevronLeft size={14} />
                </button>
                <div className="relative flex items-center h-full px-1.5 border-x border-white/[0.06]">
                  <Calendar size={13} className="text-[#8e95a3] mr-1.5 shrink-0 pointer-events-none" />
                  <input
                    type="date"
                    value={isSingleDay ? dateFrom : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) {
                        selectSingleDay(val);
                      } else {
                        setDateFrom('');
                        setDateTo('');
                      }
                    }}
                    aria-label="Filtrar por dia"
                    title="Filtrar por dia"
                    className="h-full bg-transparent text-[12px] text-slate-200 focus:outline-none cursor-pointer [color-scheme:dark] w-[114px]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => stepSingleDay(1)}
                  title="Próximo dia"
                  aria-label="Próximo dia"
                  className="h-full px-2 text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] rounded-r-lg transition-colors"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  title="Mostrar todos os dias"
                  aria-label="Limpar filtro de dia"
                  className="w-8 h-9 rounded-lg bg-[#15161a] border border-white/[0.08] text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] inline-flex items-center justify-center transition-colors"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="relative shrink-0" ref={menuContainerRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Filtros e opções de visualização"
                title="Filtros e opções"
                className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                  menuOpen || activeFilterCount > 0
                    ? 'bg-white/[0.08] text-slate-100 border border-white/[0.14]'
                    : 'bg-[#15161a] border border-white/[0.08] text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
                }`}
              >
                <MoreVertical size={16} />
                {activeFilterCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-indigo-400" />
                )}
              </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-[300px] sm:w-[320px] rounded-xl bg-[#16171d] border border-white/[0.1] shadow-2xl p-3.5 space-y-3.5 z-40"
              >
                {/* Escopo */}
                <div className="space-y-1.5">
                  <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                    Escopo
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#111216] border border-white/[0.06] p-0.5 text-[11.5px]">
                    {(
                      [
                        { id: 'all', label: 'Todas' },
                        { id: 'planned', label: 'Programadas' },
                        { id: 'completed', label: 'Realizadas' },
                      ] as const
                    ).map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setHistoryScope(sc.id)}
                        className={`px-2 py-1.5 rounded-md transition-colors truncate ${
                          historyScope === sc.id
                            ? 'bg-[#262932] text-[#eef0f4]'
                            : 'text-[#8e95a3] hover:text-[#e2e5ec]'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Disciplina */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="activities-disc-filter"
                    className="block text-[11px] uppercase tracking-wider text-slate-400"
                  >
                    Disciplina
                  </label>
                  <select
                    id="activities-disc-filter"
                    value={historyDiscFilter}
                    onChange={(e) => setHistoryDiscFilter(e.target.value)}
                    className="w-full h-8 bg-[#111216] border border-white/[0.08] rounded-lg px-2.5 text-[12px] text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="all" style={{ backgroundColor: '#191919', color: '#e2e8f0' }}>
                      Todas as disciplinas
                    </option>
                    {disciplines.map((d) => (
                      <option
                        key={d.id}
                        value={d.id}
                        style={{ backgroundColor: '#191919', color: '#e2e8f0' }}
                      >
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Bloco */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="activities-block-filter"
                    className="block text-[11px] uppercase tracking-wider text-slate-400"
                  >
                    Bloco de estudo
                  </label>
                  <select
                    id="activities-block-filter"
                    value={historyBlockFilter}
                    onChange={(e) =>
                      setHistoryBlockFilter(e.target.value as StudyBlockType | 'all')
                    }
                    className="w-full h-8 bg-[#111216] border border-white/[0.08] rounded-lg px-2.5 text-[12px] text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="all" style={{ backgroundColor: '#191919', color: '#e2e8f0' }}>
                      Todos os blocos
                    </option>
                    {STUDY_BLOCK_OPTIONS.map((opt) => (
                      <option
                        key={opt.id}
                        value={opt.id}
                        style={{ backgroundColor: '#191919', color: '#e2e8f0' }}
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Período */}
                <div className="space-y-1.5">
                  <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                    <Calendar size={11} />
                    <span>Período</span>
                  </span>
                  <div className="grid grid-cols-5 gap-1 rounded-lg bg-[#111216] border border-white/[0.06] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setDateFrom('');
                        setDateTo('');
                      }}
                      className={`py-1 rounded-md transition-colors ${
                        !dateFrom && !dateTo
                          ? 'bg-[#262932] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Tudo
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSingleDay(todayKey)}
                      className={`py-1 rounded-md transition-colors ${
                        dateFrom === todayKey && dateTo === todayKey
                          ? 'bg-[#262932] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSingleDay(yesterdayKey)}
                      className={`py-1 rounded-md transition-colors ${
                        dateFrom === yesterdayKey && dateTo === yesterdayKey
                          ? 'bg-[#262932] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Ontem
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDateFrom(last7FromKey);
                        setDateTo(todayKey);
                      }}
                      className={`py-1 rounded-md transition-colors ${
                        dateFrom === last7FromKey && dateTo === todayKey
                          ? 'bg-[#262932] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      7 dias
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDateFrom(monthStartKey);
                        setDateTo(todayKey);
                      }}
                      className={`py-1 rounded-md transition-colors ${
                        dateFrom === monthStartKey && dateTo === todayKey
                          ? 'bg-[#262932] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Mês
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      aria-label="Data inicial"
                      className="h-8 rounded-lg bg-[#111216] border border-white/[0.08] px-2 text-[11.5px] text-slate-200 focus:outline-none focus:border-white/25 [color-scheme:dark]"
                    />
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      aria-label="Data final"
                      className="h-8 rounded-lg bg-[#111216] border border-white/[0.08] px-2 text-[11.5px] text-slate-200 focus:outline-none focus:border-white/25 [color-scheme:dark]"
                    />
                  </div>
                </div>

                {/* Visualização e Árvore */}
                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                    Visualização
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#111216] border border-white/[0.06] p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => setHistoryViewMode('tree')}
                      className={`py-1.5 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
                        historyViewMode === 'tree'
                          ? 'bg-[#262932] text-[#eef0f4]'
                          : 'text-[#8e95a3] hover:text-[#e2e5ec]'
                      }`}
                    >
                      <FolderTree size={12} />
                      <span>Árvore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryViewMode('list')}
                      className={`py-1.5 rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
                        historyViewMode === 'list'
                          ? 'bg-[#262932] text-[#eef0f4]'
                          : 'text-[#8e95a3] hover:text-[#e2e5ec]'
                      }`}
                    >
                      <List size={12} />
                      <span>Lista</span>
                    </button>
                  </div>

                  {historyViewMode === 'tree' && (
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => {
                          expandAllTree();
                          setMenuOpen(false);
                        }}
                        className="h-8 rounded-lg bg-[#111216] hover:bg-white/[0.05] border border-white/[0.07] text-slate-300 hover:text-white transition-colors"
                      >
                        Expandir tudo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          collapseAllTree();
                          setMenuOpen(false);
                        }}
                        className="h-8 rounded-lg bg-[#111216] hover:bg-white/[0.05] border border-white/[0.07] text-slate-300 hover:text-white transition-colors"
                      >
                        Recolher tudo
                      </button>
                    </div>
                  )}
                </div>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearAllHistoryFilters();
                        setMenuOpen(false);
                      }}
                      className="w-full h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[12px] text-slate-300 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <RotateCcw size={12} />
                      <span>Limpar filtros ({activeFilterCount})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── GRÁFICO DA SITUAÇÃO DO DIA ── */}
        {(() => {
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

          return (
            <div className="rounded-xl bg-[#15161a] border border-white/[0.07] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2 min-w-0">
                  <BarChart3 size={15} className="text-emerald-400 shrink-0" />
                  <h4 className="text-[13.5px] font-medium text-[#eef0f4] truncate">
                    Situação do dia ·{' '}
                    <span className="text-[#cbb086] font-normal">{activeChartDateLabel}</span>
                  </h4>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Realizadas ({daySituation.completedCount})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span>Programadas ({daySituation.plannedCount})</span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-4 items-center">
                {/* Donut de progresso do dia */}
                <div className="flex items-center gap-4">
                  <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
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
                      <span className="text-[17px] font-semibold text-white tabular-nums leading-none">
                        {daySituation.completionPct}%
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                        {daySituation.completedCount}/{daySituation.totalCount}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-slate-500">
                        Concluído
                      </p>
                      <p className="text-[14px] font-medium text-emerald-300 tabular-nums">
                        {daySituation.completedCount}{' '}
                        {daySituation.completedCount === 1 ? 'atividade' : 'atividades'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-slate-500">
                        Pendente
                      </p>
                      <p className="text-[13px] font-normal text-amber-300 tabular-nums">
                        {daySituation.plannedCount}{' '}
                        {daySituation.plannedCount === 1 ? 'programada' : 'programadas'}
                      </p>
                    </div>
                    {daySituation.studiedSeconds > 0 && (
                      <p className="text-[11.5px] font-mono text-slate-300 tabular-nums pt-0.5">
                        {formatDurationSeconds(daySituation.studiedSeconds)} hoje
                      </p>
                    )}
                  </div>
                </div>

                {/* Gráfico de barras por bloco de estudo no dia */}
                <div className="space-y-2">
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
                      <div key={opt.id} className="grid grid-cols-[84px_1fr_68px] items-center gap-2.5 text-[11.5px]">
                        <span className="text-slate-300 truncate">{opt.label}</span>
                        <div className="h-2.5 rounded-full bg-white/[0.06] overflow-hidden flex">
                          {completedWidthPct > 0 && (
                            <div
                              style={{ width: `${completedWidthPct}%` }}
                              className="h-full bg-emerald-400/90 transition-all duration-300"
                              title={`${stats.completed} realizadas`}
                            />
                          )}
                          {plannedWidthPct > 0 && (
                            <div
                              style={{ width: `${plannedWidthPct}%` }}
                              className="h-full bg-amber-400/85 transition-all duration-300"
                              title={`${stats.planned} programadas`}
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
              </div>
            </div>
          );
        })()}

        {/* ── ÁRVORE DE ATIVIDADES (ESTILO CADERNOS) ── */}
        {historyViewMode === 'tree' && (
          <div className="flex flex-col gap-2 min-w-0">
            {(
              [
                {
                  kind: 'planned' as const,
                  visible: historyScope === 'all' || historyScope === 'planned',
                  title: 'Programadas',
                  items: plannedActivities,
                  groups: plannedTree,
                  rootKey: 'root:planned',
                  rootRowCls:
                    'bg-amber-500/[0.045] hover:bg-amber-500/[0.08] border border-amber-400/[0.16]',
                  accentCls: 'text-amber-200',
                  folderCls: 'text-amber-400 fill-amber-400/85',
                  discFolderCls: 'text-amber-400 fill-amber-400/80',
                  branchLineCls: 'border-amber-400/20',
                  branchStemCls: 'bg-amber-400/20',
                  itemDotCls: 'bg-amber-400/90',
                  emptyText: 'Nenhuma atividade programada.',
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
                    {/* Nível 1: Raiz (estilo Cadernos com diferenciação Programadas x Realizadas) */}
                    <div
                      onClick={() => toggleTreeNode(sec.rootKey)}
                      className={`flex items-center justify-between gap-2.5 px-3 py-1.5 min-h-[40px] rounded-xl cursor-pointer transition-colors group ${sec.rootRowCls}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-4 h-4 flex items-center justify-center text-slate-400 group-hover:text-white shrink-0">
                          <ChevronDown
                            size={14}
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
                        <span className={`text-[13.5px] font-medium tracking-wide truncate ${sec.accentCls}`}>
                          {sec.title}
                        </span>
                        <span className="text-[11px] text-slate-400 font-normal tabular-nums shrink-0">
                          {sec.items.length}a
                        </span>
                      </div>

                      <div
                        className="flex items-center gap-2.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {rootTotalSeconds > 0 && (
                          <span className="hidden sm:inline text-[11.5px] font-mono text-slate-400 tabular-nums">
                            {formatDurationSeconds(rootTotalSeconds)}
                          </span>
                        )}
                        {activeDisciplines.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openNewRecord(sec.kind)}
                            className="px-2 py-1 rounded-lg text-[11.5px] font-normal text-slate-300 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <Plus size={12.5} />
                            <span>Adicionar</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Nível 2: Pastas das Disciplinas conectadas por ramos curvos em L */}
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
                            <div className="py-2.5 px-3 rounded-xl bg-white/[0.02] flex flex-wrap items-center gap-2 text-[12.5px] font-normal text-slate-400">
                              <span>{sec.emptyText}</span>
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
                                    className={`flex items-center justify-between gap-2.5 px-3 py-1.5 min-h-[38px] rounded-xl cursor-pointer transition-colors group ${
                                      discExpanded
                                        ? 'bg-white/[0.05] hover:bg-white/[0.07] text-white'
                                        : 'bg-white/[0.025] hover:bg-white/[0.05] text-slate-200 hover:text-white'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                      <span className="w-4 h-4 flex items-center justify-center text-slate-400 group-hover:text-white shrink-0">
                                        <ChevronDown
                                          size={14}
                                          className={`transition-transform duration-150 ${
                                            discExpanded ? '' : '-rotate-90'
                                          }`}
                                        />
                                      </span>
                                      {discExpanded ? (
                                        <FolderOpen
                                          size={15}
                                          className={`${sec.discFolderCls} shrink-0`}
                                        />
                                      ) : (
                                        <Folder
                                          size={15}
                                          className={`${sec.discFolderCls} shrink-0`}
                                        />
                                      )}
                                      <span
                                        className={`w-2 h-2 rounded-full shrink-0 ${discColorMeta.dotCls}`}
                                      />
                                      <span className="text-[13px] font-medium tracking-wide truncate">
                                        {discGroup.disciplineName}
                                      </span>
                                      <span className="text-[11px] text-slate-400 font-normal tabular-nums shrink-0">
                                        {discGroup.totalCount}a
                                      </span>
                                    </div>

                                    <div
                                      className="flex items-center gap-2.5 shrink-0"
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
                                          style={{
                                            width: `${(discGroup.blockCounts.revisao / totalDiscItems) * 100}%`,
                                          }}
                                        />
                                        <span
                                          className="h-full bg-indigo-400/85"
                                          style={{
                                            width: `${(discGroup.blockCounts.estudo / totalDiscItems) * 100}%`,
                                          }}
                                        />
                                        <span
                                          className="h-full bg-violet-400/85"
                                          style={{
                                            width: `${(discGroup.blockCounts.questoes / totalDiscItems) * 100}%`,
                                          }}
                                        />
                                        <span
                                          className="h-full bg-amber-400/85"
                                          style={{
                                            width: `${(discGroup.blockCounts.retomada / totalDiscItems) * 100}%`,
                                          }}
                                        />
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openNewRecord(sec.kind, discGroup.disciplineId)
                                        }
                                        title={`Adicionar em ${discGroup.disciplineName}`}
                                        className="w-6 h-6 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors shrink-0"
                                      >
                                        <Plus size={13.5} />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Nível 3: Atividades com ramos curvos em L e linhas compactas estilo Cadernos */}
                                  {discExpanded && (
                                    <div className="flex flex-col gap-0.5 pt-1 pb-0.5">
                                      {discGroup.items.map((act, actIdx) => {
                                        const actTopics = getActivityTopics(act);
                                        const actWeakPoints = getActivityWeakPoints(act);
                                        const blockSummary = getActivityBlockSummary(act);
                                        const hasPerTopicBlocks =
                                          blockSummary.isMixed ||
                                          actTopics.some((t) =>
                                            Boolean(t.blockType && t.blockType !== act.blockType)
                                          );
                                        const hasTopicBreakdown =
                                          hasPerTopicBlocks ||
                                          (actTopics.length >= 2 &&
                                            actTopics.some((t) => t.durationSeconds > 0));
                                        return (
                                          <ActivityTreeBranchItem
                                            key={act.id}
                                            isFirst={actIdx === 0}
                                            isLast={actIdx === discGroup.items.length - 1}
                                            elbowCenterPx={16}
                                            lineCls={sec.branchLineCls}
                                            stemCls={sec.branchStemCls}
                                          >
                                            <div className="group flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 rounded-lg border-0 bg-transparent hover:bg-white/[0.045] px-2.5 py-1 min-h-[32px] transition-colors">
                                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                                <span
                                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${sec.itemDotCls}`}
                                                />
                                                <div className="min-w-0 flex-1">
                                                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                                                    <span className="text-[12px] font-normal text-slate-200 group-hover:text-white truncate">
                                                      {act.subject}
                                                    </span>
                                                    <span className="text-[10.5px] font-normal text-slate-500 whitespace-nowrap tabular-nums">
                                                      · {blockSummary.label}
                                                      {actTopics.length >= 2 &&
                                                        ` · ${actTopics.length} assuntos`}
                                                      {sec.kind === 'planned'
                                                        ? act.plannedDate
                                                          ? ` · ${formatDateBrShort(act.plannedDate)}`
                                                          : ''
                                                        : ` · ${formatDurationSeconds(act.durationSeconds)} · ${formatDateBrShort(
                                                            act.actualDate
                                                          )}`}
                                                    </span>
                                                  </div>
                                                  {hasTopicBreakdown && (
                                                    <div className="text-[10.5px] font-mono text-slate-500 truncate tabular-nums">
                                                      {actTopics
                                                        .map((t) => {
                                                          const tBlock = getStudyBlockMeta(
                                                            t.blockType ?? act.blockType
                                                          ).label;
                                                          if (hasPerTopicBlocks) {
                                                            return t.durationSeconds > 0
                                                              ? `${t.name} (${tBlock} · ${formatDurationSeconds(t.durationSeconds)})`
                                                              : `${t.name} (${tBlock})`;
                                                          }
                                                          return t.durationSeconds > 0
                                                            ? `${t.name} ${formatDurationSeconds(t.durationSeconds)}`
                                                            : t.name;
                                                        })
                                                        .join(' · ')}
                                                    </div>
                                                  )}
                                                  {actWeakPoints.length > 0 && (
                                                    <div className="text-[10.5px] text-amber-300/80 flex items-center gap-1 truncate">
                                                      <AlertTriangle size={10} className="shrink-0" />
                                                      <span className="truncate">
                                                        Pontos fracos: {actWeakPoints.join(' · ')}
                                                      </span>
                                                    </div>
                                                  )}
                                                </div>
                                              </div>

                                              <div className="flex items-center gap-1 shrink-0 ml-auto">
                                                {sec.kind === 'planned' && onStartTimerForActivity && (
                                                  <button
                                                    type="button"
                                                    onClick={() => onStartTimerForActivity(act)}
                                                    className={`px-2 py-0.5 rounded text-[11px] font-normal inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                                      activeTimerActivityId === act.id
                                                        ? 'bg-[#29303d] text-[#eceef2]'
                                                        : 'bg-white/[0.05] hover:bg-white/[0.09] text-[#cfd5e0]'
                                                    }`}
                                                    title="Iniciar cronômetro"
                                                  >
                                                    <Timer size={11} />
                                                    <span>Iniciar</span>
                                                  </button>
                                                )}
                                                {sec.kind === 'planned' && onUpdateActivity && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      onUpdateActivity(act.id, { actualDate: todayKey })
                                                    }
                                                    className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-normal text-emerald-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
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
                                                    className="w-6 h-6 flex items-center justify-center rounded text-slate-500 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
                                                    title="Editar"
                                                  >
                                                    <Pencil size={12} />
                                                  </button>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => onDeleteActivity(act.id)}
                                                  className="w-6 h-6 flex items-center justify-center rounded text-slate-500 hover:text-rose-300 hover:bg-white/[0.06] transition-colors"
                                                  title="Excluir"
                                                >
                                                  <Trash2 size={12} />
                                                </button>
                                              </div>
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

        {/* ── MODO LISTA SIMPLIFICADA ── */}
        {historyViewMode === 'list' && (
          <div className="space-y-4">
            {/* Programadas */}
            {(historyScope === 'all' || historyScope === 'planned') && (
              <div className="rounded-xl bg-[#16171b] border border-[#2f2b25] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[13px] font-normal text-[#cdb48e] flex items-center gap-1.5">
                    <CalendarClock size={14} />
                    <span>Programadas ({plannedActivities.length})</span>
                  </h4>
                  {activeDisciplines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => openNewRecord('planned')}
                      className="text-[11px] font-normal text-[#bba481] hover:text-[#e2d2ba] inline-flex items-center gap-1 transition-colors"
                    >
                      <Plus size={12} />
                      <span>Nova</span>
                    </button>
                  )}
                </div>

                {plannedActivities.length === 0 ? (
                  <div className="py-3 text-center text-xs font-normal text-[#7c8391] flex flex-wrap items-center justify-center gap-2">
                    <span>Nenhuma atividade programada.</span>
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
                ) : (
                  <div className="divide-y divide-[#23252d]">
                    {plannedActivities.map((act) => {
                      const disc = disciplineById.get(act.disciplineId);
                      const colorMeta = getDisciplineColorMeta(disc?.color);
                      const actTopics = getActivityTopics(act);
                      const actWeakPoints = getActivityWeakPoints(act);
                      const blockSummary = getActivityBlockSummary(act);
                      const hasPerTopicBlocks =
                        blockSummary.isMixed ||
                        actTopics.some((t) => Boolean(t.blockType && t.blockType !== act.blockType));
                      return (
                        <div
                          key={act.id}
                          className="py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-2 h-2 rounded-full shrink-0 opacity-80 ${colorMeta.dotCls}`} />
                              <span className="text-[12.5px] font-normal text-[#e2e5ec] truncate">
                                {disc?.name ?? act.disciplineName}
                              </span>
                              <span className="text-[12.5px] font-normal text-[#a9b0bd] truncate">
                                {act.subject}
                              </span>
                              {actTopics.length >= 2 && (
                                <span className="text-[10.5px] font-mono text-[#8ca8c7] shrink-0 tabular-nums">
                                  ({actTopics.length} assuntos)
                                </span>
                              )}
                              <span className="text-[11px] font-normal text-[#7c8391] tabular-nums">
                                · {blockSummary.label}
                                {act.plannedDate ? ` · ${formatDateBrShort(act.plannedDate)}` : ''}
                              </span>
                            </div>
                            {hasPerTopicBlocks && (
                              <div className="pl-4 text-[10.5px] font-mono text-[#7c8494] truncate tabular-nums">
                                {actTopics
                                  .map(
                                    (t) =>
                                      `${t.name} (${getStudyBlockMeta(t.blockType ?? act.blockType).label})`
                                  )
                                  .join(' · ')}
                              </div>
                            )}
                            {actWeakPoints.length > 0 && (
                              <div className="pl-4 text-[10.5px] text-[#c89d66] flex items-center gap-1 truncate">
                                <AlertTriangle size={10} className="shrink-0" />
                                <span className="truncate">
                                  Pontos fracos: {actWeakPoints.join(' · ')}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {onStartTimerForActivity && (
                              <button
                                type="button"
                                onClick={() => onStartTimerForActivity(act)}
                                className={`px-2 py-0.5 rounded border text-[11px] font-normal inline-flex items-center gap-1 transition-colors ${
                                  activeTimerActivityId === act.id
                                    ? 'border-[#4e5970] bg-[#29303d] text-[#eceef2]'
                                    : 'border-[#373d4a] bg-[#22262f] hover:bg-[#2a2f3a] text-[#cfd5e0]'
                                }`}
                              >
                                <Timer size={11} />
                                <span>Iniciar</span>
                              </button>
                            )}
                            {onUpdateActivity && (
                              <button
                                type="button"
                                onClick={() => onUpdateActivity(act.id, { actualDate: todayKey })}
                                className="px-2 py-0.5 rounded border border-[#364a3e] bg-[#1d2722] hover:bg-[#24322b] text-[11px] font-normal text-[#b4cbbd] inline-flex items-center gap-1 transition-colors"
                              >
                                <Check size={11} />
                                <span>Concluir</span>
                              </button>
                            )}
                            {onUpdateActivity && (
                              <button
                                type="button"
                                onClick={() => openEditRecord(act)}
                                className="p-1 rounded text-[#757c8a] hover:text-[#cfd5e0] transition-colors"
                                title="Editar"
                              >
                                <Pencil size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteActivity(act.id)}
                              className="p-1 rounded text-[#757c8a] hover:text-[#cfa0a0] transition-colors"
                              title="Excluir"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Realizadas */}
            {(historyScope === 'all' || historyScope === 'completed') && (
              <div className="rounded-xl bg-[#16171b] border border-[#282a32] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[13px] font-normal text-[#93b3a1] flex items-center gap-1.5">
                    <CheckCircle2 size={14} />
                    <span>Realizadas ({completedActivities.length})</span>
                  </h4>
                  <span className="text-[11px] font-normal text-[#8a919e] tabular-nums">
                    Total:{' '}
                    <span className="text-[#cfd5e0]">
                      {formatDurationSeconds(historySummary.totalSeconds)}
                    </span>
                  </span>
                </div>

                {completedActivities.length === 0 ? (
                  <div className="py-3 text-center text-xs font-normal text-[#7c8391] flex flex-wrap items-center justify-center gap-2">
                    <span>Nenhuma atividade realizada.</span>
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
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs font-normal">
                      <thead>
                        <tr className="border-b border-[#252730] text-[#848b99]">
                          <th className="py-2 pr-3 font-normal">Disciplina</th>
                          <th className="py-2 pr-3 font-normal">Assunto</th>
                          <th className="py-2 pr-3 font-normal">Bloco</th>
                          <th className="py-2 pr-3 font-normal">Tempo</th>
                          <th className="py-2 pr-3 font-normal">Realizada</th>
                          <th className="py-2 text-right font-normal">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#22242c]">
                        {completedActivities.map((act) => {
                          const disc = disciplineById.get(act.disciplineId);
                          const colorMeta = getDisciplineColorMeta(disc?.color);
                          const actTopics = getActivityTopics(act);
                          const actWeakPoints = getActivityWeakPoints(act);
                          const blockSummary = getActivityBlockSummary(act);
                          const hasPerTopicBlocks =
                            blockSummary.isMixed ||
                            actTopics.some((t) => Boolean(t.blockType && t.blockType !== act.blockType));
                          const hasTopicBreakdown =
                            hasPerTopicBlocks ||
                            (actTopics.length >= 2 && actTopics.some((t) => t.durationSeconds > 0));
                          return (
                            <tr key={act.id} className="hover:bg-white/[0.02] transition-colors">
                              <td className="py-2 pr-3">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 opacity-80 ${colorMeta.dotCls}`}
                                  />
                                  <span className="font-normal text-[#e2e5ec]">
                                    {disc?.name ?? act.disciplineName}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 pr-3 font-normal text-[#c2c7d1]">
                                <span>{act.subject}</span>
                                {hasTopicBreakdown && (
                                  <span className="block text-[10.5px] font-mono text-[#7c8494] tabular-nums">
                                    {actTopics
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
                                      .join(' · ')}
                                  </span>
                                )}
                                {actWeakPoints.length > 0 && (
                                  <span className="block text-[10.5px] text-[#c89d66]">
                                    Pontos fracos: {actWeakPoints.join(' · ')}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pr-3 font-normal text-[#9da4b2]">{blockSummary.label}</td>
                              <td className="py-2 pr-3 font-mono font-normal text-[#d8dce4] tabular-nums">
                                {formatDurationSeconds(act.durationSeconds)}
                              </td>
                              <td className="py-2 pr-3 font-normal text-[#9da4b2] tabular-nums">
                                {formatDateBrShort(act.actualDate)}
                              </td>
                              <td className="py-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  {onUpdateActivity && (
                                    <button
                                      type="button"
                                      onClick={() => openEditRecord(act)}
                                      className="p-1.5 rounded text-[#757c8a] hover:text-[#cfd5e0] hover:bg-white/[0.05] transition-colors"
                                      title="Editar registro"
                                    >
                                      <Pencil size={13} />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onDeleteActivity(act.id)}
                                    className="p-1.5 rounded text-[#757c8a] hover:text-[#cfa0a0] hover:bg-white/[0.05] transition-colors"
                                    title="Excluir registro"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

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
