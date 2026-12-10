'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderTree,
  Layers,
  List,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Timer,
  Trash2,
} from 'lucide-react';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  formatDateBrShort,
  formatDurationSeconds,
  getActivityTopics,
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
import penguinFolderImg from '@/assets/images/penguin_folder_organizer_1796581838006.jpg';
import StudyActivityFormModal from './StudyActivityFormModal';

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

function MiniPenguinBadge({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <ellipse cx="16" cy="17" rx="11" ry="12" fill="#1e293b" />
      <ellipse cx="16" cy="20" rx="7.2" ry="7.8" fill="#f1f5f9" />
      <circle cx="12.6" cy="13.2" r="3.4" fill="#f1f5f9" />
      <circle cx="19.4" cy="13.2" r="3.4" fill="#f1f5f9" />
      <circle cx="12.8" cy="13" r="1.4" fill="#0f172a" />
      <circle cx="19.2" cy="13" r="1.4" fill="#0f172a" />
      <circle cx="12.3" cy="12.4" r="0.5" fill="#ffffff" />
      <circle cx="18.7" cy="12.4" r="0.5" fill="#ffffff" />
      <ellipse cx="10.2" cy="15.2" rx="1.6" ry="0.9" fill="#e5a9b5" opacity="0.65" />
      <ellipse cx="21.8" cy="15.2" rx="1.6" ry="0.9" fill="#e5a9b5" opacity="0.65" />
      <path d="M13.5 15 L18.5 15 L16 17.8 Z" fill="#d49b4b" />
      <ellipse cx="11.5" cy="28.2" rx="3" ry="1.4" fill="#d49b4b" />
      <ellipse cx="20.5" cy="28.2" rx="3" ry="1.4" fill="#d49b4b" />
    </svg>
  );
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
        items: [],
      };
      discMap.set(act.disciplineId, bucket);
    }
    bucket.totalCount += 1;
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
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);
  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>({});
  const [topicRankingOpen, setTopicRankingOpen] = useState(true);
  const [topicRankingSort, setTopicRankingSort] = useState<'count' | 'time'>('count');
  const [topicRankingOnlyRevisions, setTopicRankingOnlyRevisions] = useState(false);
  const [topicRankingExpanded, setTopicRankingExpanded] = useState(false);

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
    if (!optionsMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        setOptionsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOptionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [optionsMenuOpen]);

  useEffect(() => {
    if (!preselectedExecution) return;
    onClearPreselection();
  }, [preselectedExecution, onClearPreselection]);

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
    setCollapsedNodes((prev) => ({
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
      const matchesQuery =
        !q ||
        act.subject.toLowerCase().includes(q) ||
        act.disciplineName.toLowerCase().includes(q) ||
        getActivityTopics(act).some((t) => t.name.toLowerCase().includes(q));
      if (!matchesQuery) {
        continue;
      }
      counts[act.blockType] = (counts[act.blockType] || 0) + 1;
    }
    return counts;
  }, [activities, historyDiscFilter, historySearch, dateFrom, dateTo]);

  const filteredActivities = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return activities.filter((act) => {
      if (historyDiscFilter !== 'all' && act.disciplineId !== historyDiscFilter) return false;
      if (historyBlockFilter !== 'all' && act.blockType !== historyBlockFilter) return false;
      const actDateKey = act.actualDate || act.plannedDate || '';
      if (dateFrom && (!actDateKey || actDateKey < dateFrom)) return false;
      if (dateTo && (!actDateKey || actDateKey > dateTo)) return false;
      if (q) {
        const matchesSubject = act.subject.toLowerCase().includes(q);
        const matchesDisc = act.disciplineName.toLowerCase().includes(q);
        const matchesTopic = getActivityTopics(act).some((t) =>
          t.name.toLowerCase().includes(q)
        );
        if (!matchesSubject && !matchesDisc && !matchesTopic) {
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

  const expandAllTree = () => setCollapsedNodes({});
  const collapseAllTree = () => {
    const next: Record<string, boolean> = {
      'root:planned': true,
      'root:completed': true,
    };
    for (const grp of plannedTree) next[`disc:planned:${grp.disciplineId}`] = true;
    for (const grp of completedTree) next[`disc:completed:${grp.disciplineId}`] = true;
    setCollapsedNodes(next);
  };

  const last7FromKey = useMemo(() => shiftLocalDateKey(todayKey, -6), [todayKey]);
  const monthStartKey = useMemo(() => `${todayKey.slice(0, 7)}-01`, [todayKey]);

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
      if (topicRankingOnlyRevisions && act.blockType !== 'revisao') continue;
      if (!topicRankingOnlyRevisions && historyBlockFilter !== 'all' && act.blockType !== historyBlockFilter) {
        continue;
      }

      const disc = disciplineById.get(act.disciplineId);
      const discName = disc?.name ?? act.disciplineName ?? 'Disciplina';
      const topics = getActivityTopics(act);

      for (const topic of topics) {
        const cleanName = topic.name.trim();
        const lowerName = cleanName.toLowerCase();
        if (!cleanName || genericNames.has(lowerName)) continue;

        const key = `${act.disciplineId}::${lowerName}`;
        const existing = statsMap.get(key);
        const isRev = act.blockType === 'revisao';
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

  return (
    <div className="space-y-4">
      {/* ── BLOCOS DE FILTRO COMPACTOS E FOSCOS ── */}
      {activeDisciplines.length === 0 ? (
        <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-6 text-center space-y-3">
          <p className="text-[13px] font-normal text-[#cfd4de]">
            Cadastre sua primeira disciplina antes de organizar suas atividades.
          </p>
          <button
            type="button"
            onClick={onGoToPlans}
            className="px-4 py-2 rounded-lg bg-[#272a33] hover:bg-[#313540] border border-[#3a3f4d] text-xs font-normal text-[#e6e8ec] transition-colors"
          >
            Cadastrar Disciplinas
          </button>
        </section>
      ) : (
        <section aria-label="Filtrar atividades por bloco" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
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
                className={`group relative overflow-hidden rounded-xl border text-left transition-colors duration-150 h-[62px] flex items-stretch ${
                  isFiltered ? visual.activeSurface : visual.idleSurface
                } ${isFiltered ? visual.activeBorder : visual.idleBorder}`}
              >
                <div className="relative w-14 shrink-0 overflow-hidden bg-[#141519]">
                  <img
                    src={visual.imageSrc}
                    alt={visual.imageAlt}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <div
                    className={`pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-r ${
                      isFiltered ? visual.activeFadeToCls : visual.idleFadeToCls
                    }`}
                  />
                </div>

                <div className="relative z-10 flex-1 min-w-0 px-3 py-2 flex flex-col justify-center gap-0.5">
                  <span className="text-[13px] font-normal tracking-[-0.01em] text-[#e6e8ec] leading-tight truncate">
                    {b.label}
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px] font-normal tabular-nums">
                    <span className="text-[#8a909d]">{countForBlock}</span>
                    {isFiltered && (
                      <span className={visual.accentTextCls}>· Filtro</span>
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
        <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setTopicRankingOpen((v) => !v)}
              className="flex items-center gap-2.5 text-left group min-w-0"
            >
              {topicRankingOpen ? (
                <ChevronDown size={14} className="text-[#888f9c] shrink-0" />
              ) : (
                <ChevronRight size={14} className="text-[#888f9c] shrink-0" />
              )}
              <BarChart3 size={14} className="text-[#8ca8c7] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-[13.5px] font-normal tracking-[-0.01em] text-[#e8eaef] truncate">
                  {topicRankingOnlyRevisions ? 'Assuntos Mais Revisados' : 'Assuntos Mais Estudados & Revisados'}
                </h3>
                <p className="text-[11px] font-normal text-[#858c99] tabular-nums">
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
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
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
                            className={`text-left rounded-lg border px-3 py-2 transition-colors space-y-1.5 ${
                              isFiltered
                                ? 'bg-[#212731] border-[#4b5b73]'
                                : 'bg-[#16171b] border-[#262831] hover:border-[#363a47]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[10.5px] font-mono text-[#767d8b] tabular-nums w-4 shrink-0">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 opacity-85 ${discColor.dotCls}`}
                                />
                                <span className="text-[12.5px] font-normal text-[#e5e7ec] truncate">
                                  {item.name}
                                </span>
                                <span className="text-[11px] font-normal text-[#7e8594] truncate hidden sm:inline">
                                  · {item.disciplineName}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums shrink-0">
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
                            <div className="h-1 w-full rounded-full bg-[#23262f] overflow-hidden">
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

      {/* ── PASTAS & HISTÓRICO DE ATIVIDADES ── */}
      <section className="rounded-xl bg-[#1c1d21] border border-[#2b2d34] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={penguinFolderImg.src}
              alt="Pinguim organizando pastas"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-[#30333d] shrink-0"
            />
            <div className="min-w-0">
              <h3 className="text-[14.5px] font-normal tracking-[-0.01em] text-[#e8eaef] flex items-center gap-2">
                <FolderTree size={14} className="text-[#b89f78] shrink-0" />
                <span>Atividades</span>
              </h3>
              <p className="text-[11.5px] font-normal text-[#89909d] tabular-nums truncate">
                {historySummary.plannedCount} programadas · {historySummary.completedCount} realizadas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0" ref={optionsMenuRef}>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllHistoryFilters}
                className="text-[11.5px] font-normal text-[#a5b3c7] hover:text-[#e2e7ef] transition-colors whitespace-nowrap"
              >
                Limpar filtros
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setOptionsMenuOpen((prev) => !prev)}
                aria-label="Opções e filtros das atividades"
                aria-expanded={optionsMenuOpen}
                className={`relative p-2 rounded-lg border transition-colors ${
                  optionsMenuOpen || activeFilterCount > 0
                    ? 'bg-[#16171b] border-[#4c5466] text-[#e8eaef]'
                    : 'bg-[#16171b] border-[#2a2c34] text-[#9ea4b2] hover:text-[#e8eaef] hover:border-[#3b3f4b]'
                }`}
                title="Opções, visualização e filtros"
              >
                <MoreVertical size={15} />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#9aa8bd] ring-2 ring-[#1c1d21]" />
                )}
              </button>

              {optionsMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-[310px] sm:w-[340px] max-w-[calc(100vw-2rem)] z-40 rounded-xl bg-[#17181d] border border-[#2d3039] shadow-xl p-3.5 space-y-3.5">
                  {activeDisciplines.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-normal text-[#8b92a0]">
                        Ações
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setOptionsMenuOpen(false);
                            openNewRecord('planned');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#28231c] hover:bg-[#312b22] border border-[#4b4032] text-[#d5c3a8] text-xs font-normal inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <CalendarClock size={13} />
                          <span>Programar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOptionsMenuOpen(false);
                            openNewRecord('completed');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#1d2722] hover:bg-[#24302a] border border-[#374b40] text-[#bcd1c5] text-xs font-normal inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Plus size={13} />
                          <span>Registrar</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-2.5 border-t border-[#252730]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-normal text-[#8b92a0]">
                        Visualização
                      </span>
                      {historyViewMode === 'tree' && (
                        <div className="flex items-center gap-2 text-[11px] font-normal text-[#8b92a0]">
                          <button
                            type="button"
                            onClick={expandAllTree}
                            className="hover:text-[#e4e6eb] transition-colors"
                          >
                            Expandir
                          </button>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={collapseAllTree}
                            className="hover:text-[#e4e6eb] transition-colors"
                          >
                            Recolher
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 rounded-lg bg-[#121317] border border-[#262830] p-0.5">
                      <button
                        type="button"
                        onClick={() => setHistoryViewMode('tree')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-normal inline-flex items-center justify-center gap-1.5 transition-colors ${
                          historyViewMode === 'tree'
                            ? 'bg-[#262932] text-[#eaecf0]'
                            : 'text-[#888f9c] hover:text-[#d5d8e0]'
                        }`}
                      >
                        <FolderTree size={12} />
                        <span>Pastas</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryViewMode('list')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-normal inline-flex items-center justify-center gap-1.5 transition-colors ${
                          historyViewMode === 'list'
                            ? 'bg-[#262932] text-[#eaecf0]'
                            : 'text-[#888f9c] hover:text-[#d5d8e0]'
                        }`}
                      >
                        <List size={12} />
                        <span>Lista</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2.5 border-t border-[#252730]">
                    <span className="block text-[11px] font-normal text-[#8b92a0]">
                      Exibir
                    </span>
                    <div className="grid grid-cols-3 rounded-lg bg-[#121317] border border-[#262830] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setHistoryScope('all')}
                        className={`px-2 py-1 rounded-md font-normal transition-colors truncate ${
                          historyScope === 'all'
                            ? 'bg-[#262932] text-[#eaecf0]'
                            : 'text-[#888f9c] hover:text-[#d5d8e0]'
                        }`}
                      >
                        Todas ({historySummary.count})
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryScope('planned')}
                        className={`px-2 py-1 rounded-md font-normal transition-colors truncate ${
                          historyScope === 'planned'
                            ? 'bg-[#2a241c] text-[#d5c1a3]'
                            : 'text-[#888f9c] hover:text-[#d5c1a3]'
                        }`}
                      >
                        Progr. ({historySummary.plannedCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryScope('completed')}
                        className={`px-2 py-1 rounded-md font-normal transition-colors truncate ${
                          historyScope === 'completed'
                            ? 'bg-[#1d2722] text-[#bad0c3]'
                            : 'text-[#888f9c] hover:text-[#bad0c3]'
                        }`}
                      >
                        Realiz. ({historySummary.completedCount})
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2.5 border-t border-[#252730]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-normal text-[#8b92a0] inline-flex items-center gap-1.5">
                        <Calendar size={11} className="text-[#95a4ba]" />
                        <span>Filtro de Data</span>
                      </span>
                      {(dateFrom || dateTo) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDateFrom('');
                            setDateTo('');
                          }}
                          className="text-[11px] font-normal text-[#a5b3c7] hover:text-[#e2e7ef]"
                        >
                          Limpar data
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setDateFrom('');
                          setDateTo('');
                        }}
                        className={`px-2 py-1 rounded-md border font-normal transition-colors ${
                          !dateFrom && !dateTo
                            ? 'border-[#4c5566] bg-[#242832] text-[#e8eaef]'
                            : 'border-[#262830] bg-[#121317] text-[#8d94a1] hover:text-[#e0e3e9]'
                        }`}
                      >
                        Todas
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDateFrom(todayKey);
                          setDateTo(todayKey);
                        }}
                        className={`px-2 py-1 rounded-md border font-normal transition-colors ${
                          dateFrom === todayKey && dateTo === todayKey
                            ? 'border-[#4c5566] bg-[#242832] text-[#e8eaef]'
                            : 'border-[#262830] bg-[#121317] text-[#8d94a1] hover:text-[#e0e3e9]'
                        }`}
                      >
                        Hoje
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDateFrom(last7FromKey);
                          setDateTo(todayKey);
                        }}
                        className={`px-2 py-1 rounded-md border font-normal transition-colors ${
                          dateFrom === last7FromKey && dateTo === todayKey
                            ? 'border-[#4c5566] bg-[#242832] text-[#e8eaef]'
                            : 'border-[#262830] bg-[#121317] text-[#8d94a1] hover:text-[#e0e3e9]'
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
                        className={`px-2 py-1 rounded-md border font-normal transition-colors ${
                          dateFrom === monthStartKey && dateTo === todayKey
                            ? 'border-[#4c5566] bg-[#242832] text-[#e8eaef]'
                            : 'border-[#262830] bg-[#121317] text-[#8d94a1] hover:text-[#e0e3e9]'
                        }`}
                      >
                        Mês
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="block text-[10.5px] font-normal text-[#858c99]">De</span>
                        <input
                          type="date"
                          value={dateFrom}
                          onChange={(e) => setDateFrom(e.target.value)}
                          className="w-full rounded-lg bg-[#121317] border border-[#282a32] px-2 py-1 text-[11px] font-normal text-[#d9dde5] focus:outline-none focus:border-[#4b5364]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10.5px] font-normal text-[#858c99]">Até</span>
                        <input
                          type="date"
                          value={dateTo}
                          onChange={(e) => setDateTo(e.target.value)}
                          className="w-full rounded-lg bg-[#121317] border border-[#282a32] px-2 py-1 text-[11px] font-normal text-[#d9dde5] focus:outline-none focus:border-[#4b5364]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2.5 border-t border-[#252730]">
                    <span className="block text-[11px] font-normal text-[#8b92a0]">
                      Buscar & Filtrar
                    </span>
                    <div className="relative">
                      <Search
                        size={13}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6d7482]"
                      />
                      <input
                        type="text"
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                        placeholder="Buscar assunto ou disciplina..."
                        className="w-full rounded-lg bg-[#121317] border border-[#282a32] pl-8 pr-3 py-1.5 text-xs font-normal text-[#e2e5ec] placeholder:text-[#686f7c] focus:outline-none focus:border-[#4b5364]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={historyDiscFilter}
                        onChange={(e) => setHistoryDiscFilter(e.target.value)}
                        className="w-full rounded-lg bg-[#121317] border border-[#282a32] px-2 py-1.5 text-xs font-normal text-[#d5d9e2] focus:outline-none focus:border-[#4b5364]"
                      >
                        <option value="all">Disciplinas</option>
                        {disciplines.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={historyBlockFilter}
                        onChange={(e) =>
                          setHistoryBlockFilter(e.target.value as StudyBlockType | 'all')
                        }
                        className="w-full rounded-lg bg-[#121317] border border-[#282a32] px-2 py-1.5 text-xs font-normal text-[#d5d9e2] focus:outline-none focus:border-[#4b5364]"
                      >
                        <option value="all">Blocos</option>
                        {STUDY_BLOCK_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {activeFilterCount > 0 && (
                    <div className="pt-2.5 border-t border-[#252730] flex justify-end">
                      <button
                        type="button"
                        onClick={clearAllHistoryFilters}
                        className="text-xs font-normal text-[#b3bac8] hover:text-[#edf0f5] inline-flex items-center gap-1.5"
                      >
                        <RotateCcw size={12} />
                        <span>Limpar todos os filtros</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── MODO ÁRVORE DE PASTAS (2 NÍVEIS LIMPOS) ── */}
        {historyViewMode === 'tree' && (
          <div className="space-y-3">
            {(
              [
                {
                  kind: 'planned' as const,
                  visible: historyScope === 'all' || historyScope === 'planned',
                  title: 'Programadas',
                  items: plannedActivities,
                  groups: plannedTree,
                  rootKey: 'root:planned',
                  accentCls: 'text-[#cdb48e]',
                  folderCls: 'text-[#b59970] fill-[#b59970]/15',
                  emptyText: 'Nenhuma atividade programada.',
                },
                {
                  kind: 'completed' as const,
                  visible: historyScope === 'all' || historyScope === 'completed',
                  title: 'Realizadas',
                  items: completedActivities,
                  groups: completedTree,
                  rootKey: 'root:completed',
                  accentCls: 'text-[#93b3a1]',
                  folderCls: 'text-[#7c9f8b] fill-[#7c9f8b]/15',
                  emptyText: 'Nenhuma atividade realizada.',
                },
              ] as const
            )
              .filter((sec) => sec.visible)
              .map((sec) => {
                const rootCollapsed = Boolean(collapsedNodes[sec.rootKey]);
                return (
                  <div
                    key={sec.kind}
                    className="rounded-xl bg-[#16171b] border border-[#282a32] p-3.5 space-y-2"
                  >
                    {/* Pasta Raiz */}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleTreeNode(sec.rootKey)}
                        className="flex items-center gap-2 text-left group"
                      >
                        {rootCollapsed ? (
                          <ChevronRight size={14} className="text-[#787f8d] group-hover:text-[#d9dde5]" />
                        ) : (
                          <ChevronDown size={14} className="text-[#787f8d] group-hover:text-[#d9dde5]" />
                        )}
                        {rootCollapsed ? (
                          <Folder size={15} className={sec.folderCls} />
                        ) : (
                          <FolderOpen size={15} className={sec.folderCls} />
                        )}
                        <MiniPenguinBadge className="w-4 h-4 shrink-0" />
                        <span className={`text-[13px] font-normal ${sec.accentCls}`}>
                          {sec.title}
                        </span>
                        <span className="text-[11px] font-normal text-[#7e8594] tabular-nums">
                          ({sec.items.length})
                        </span>
                      </button>

                      {activeDisciplines.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openNewRecord(sec.kind)}
                          className="text-[11px] font-normal text-[#8b92a0] hover:text-[#e2e5ec] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Plus size={12} />
                          <span>Adicionar</span>
                        </button>
                      )}
                    </div>

                    {/* Pastas das Disciplinas */}
                    {!rootCollapsed && (
                      <div className="ml-2.5 pl-3 border-l border-[#262831] space-y-1.5">
                        {sec.groups.length === 0 ? (
                          <div className="py-3 px-2 flex items-center gap-2.5 text-xs font-normal text-[#888f9c]">
                            <MiniPenguinBadge className="w-5 h-5 shrink-0 opacity-80" />
                            <span>{sec.emptyText}</span>
                            {activeFilterCount > 0 && (
                              <button
                                type="button"
                                onClick={clearAllHistoryFilters}
                                className="text-[#a5b3c7] hover:text-[#e2e7ef] underline underline-offset-2"
                              >
                                Limpar filtros
                              </button>
                            )}
                          </div>
                        ) : (
                          sec.groups.map((discGroup) => {
                            const discKey = `disc:${sec.kind}:${discGroup.disciplineId}`;
                            const discCollapsed = Boolean(collapsedNodes[discKey]);
                            const discColorMeta = getDisciplineColorMeta(discGroup.color);
                            return (
                              <div key={discKey} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 rounded-md hover:bg-white/[0.03] px-2 py-1 transition-colors">
                                  <button
                                    type="button"
                                    onClick={() => toggleTreeNode(discKey)}
                                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                                  >
                                    {discCollapsed ? (
                                      <ChevronRight size={13} className="text-[#6e7583] shrink-0" />
                                    ) : (
                                      <ChevronDown size={13} className="text-[#888f9c] shrink-0" />
                                    )}
                                    {discCollapsed ? (
                                      <Folder
                                        size={14}
                                        className="text-[#b59970]/85 fill-[#b59970]/15 shrink-0"
                                      />
                                    ) : (
                                      <FolderOpen
                                        size={14}
                                        className="text-[#b59970] fill-[#b59970]/15 shrink-0"
                                      />
                                    )}
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 opacity-80 ${discColorMeta.dotCls}`}
                                    />
                                    <span className="text-[12.5px] font-normal text-[#dfe2e8] truncate">
                                      {discGroup.disciplineName}
                                    </span>
                                    <span className="text-[11px] font-normal text-[#787f8d] tabular-nums shrink-0">
                                      ({discGroup.totalCount})
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openNewRecord(sec.kind, discGroup.disciplineId)}
                                    title={`Adicionar em ${discGroup.disciplineName}`}
                                    className="p-1 rounded text-[#747b89] hover:text-[#e0e3e9] hover:bg-white/[0.05] shrink-0 transition-colors"
                                  >
                                    <Plus size={12} />
                                  </button>
                                </div>

                                {!discCollapsed && (
                                  <div className="ml-3 pl-3 border-l border-[#24262e] space-y-0.5">
                                    {discGroup.items.map((act) => {
                                      const blockMeta = getStudyBlockMeta(act.blockType);
                                      const blockVisual = BLOCK_CARD_VISUALS[act.blockType];
                                      const actTopics = getActivityTopics(act);
                                      const hasTopicBreakdown =
                                        actTopics.length >= 2 &&
                                        actTopics.some((t) => t.durationSeconds > 0);
                                      return (
                                        <div
                                          key={act.id}
                                          className="group flex items-center justify-between gap-2 rounded-md hover:bg-white/[0.03] px-2 py-1.5 transition-colors"
                                        >
                                          <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex items-center gap-2 min-w-0">
                                              <img
                                                src={blockVisual.imageSrc}
                                                alt={blockMeta.label}
                                                referrerPolicy="no-referrer"
                                                className="w-4 h-4 rounded object-cover shrink-0 opacity-85"
                                              />
                                              <span className="text-[12.5px] font-normal text-[#d8dce4] truncate">
                                                {act.subject}
                                              </span>
                                              {actTopics.length >= 2 && (
                                                <span className="text-[10.5px] font-mono text-[#8ca8c7] shrink-0 inline-flex items-center gap-1 tabular-nums">
                                                  <Layers size={10} />
                                                  <span>{actTopics.length}</span>
                                                </span>
                                              )}
                                              <span className="hidden sm:inline text-[11px] font-normal text-[#7e8594] whitespace-nowrap shrink-0 tabular-nums">
                                                · {blockMeta.label}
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
                                              <div className="pl-6 text-[10.5px] font-mono text-[#7c8494] truncate tabular-nums">
                                                {actTopics
                                                  .map((t) =>
                                                    t.durationSeconds > 0
                                                      ? `${t.name} ${formatDurationSeconds(t.durationSeconds)}`
                                                      : t.name
                                                  )
                                                  .join(' · ')}
                                              </div>
                                            )}
                                          </div>

                                          <div className="flex items-center gap-1 shrink-0">
                                            {sec.kind === 'planned' && onStartTimerForActivity && (
                                              <button
                                                type="button"
                                                onClick={() => onStartTimerForActivity(act)}
                                                className={`px-2 py-0.5 rounded border text-[11px] font-normal inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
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
                                            {sec.kind === 'planned' && onUpdateActivity && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onUpdateActivity(act.id, { actualDate: todayKey })
                                                }
                                                className="px-2 py-0.5 rounded border border-[#364a3e] bg-[#1d2722] hover:bg-[#24322b] text-[11px] font-normal text-[#b4cbbd] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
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
                                                className="p-1 rounded text-[#757c8a] hover:text-[#cfd5e0] hover:bg-white/[0.05] opacity-80 group-hover:opacity-100 transition-colors"
                                                title="Editar"
                                              >
                                                <Pencil size={12} />
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => onDeleteActivity(act.id)}
                                              className="p-1 rounded text-[#757c8a] hover:text-[#cfa0a0] hover:bg-white/[0.05] opacity-80 group-hover:opacity-100 transition-colors"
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
                  <p className="py-3 text-center text-xs font-normal text-[#7c8391]">
                    Nenhuma atividade programada.
                  </p>
                ) : (
                  <div className="divide-y divide-[#23252d]">
                    {plannedActivities.map((act) => {
                      const disc = disciplineById.get(act.disciplineId);
                      const colorMeta = getDisciplineColorMeta(disc?.color);
                      const blockMeta = getStudyBlockMeta(act.blockType);
                      const actTopics = getActivityTopics(act);
                      return (
                        <div
                          key={act.id}
                          className="py-2 flex flex-wrap items-center justify-between gap-2"
                        >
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
                              · {blockMeta.label}
                              {act.plannedDate ? ` · ${formatDateBrShort(act.plannedDate)}` : ''}
                            </span>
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
                  <p className="py-3 text-center text-xs font-normal text-[#7c8391]">
                    Nenhuma atividade realizada.
                  </p>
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
                          const blockMeta = getStudyBlockMeta(act.blockType);
                          const actTopics = getActivityTopics(act);
                          const hasTopicBreakdown =
                            actTopics.length >= 2 && actTopics.some((t) => t.durationSeconds > 0);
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
                                      .map((t) =>
                                        t.durationSeconds > 0
                                          ? `${t.name} ${formatDurationSeconds(t.durationSeconds)}`
                                          : t.name
                                      )
                                      .join(' · ')}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pr-3 font-normal text-[#9da4b2]">{blockMeta.label}</td>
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
