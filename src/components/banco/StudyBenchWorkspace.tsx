'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FolderInput,
  ImagePlus,
  Layers,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Tag,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import StudyWeakPointsView from './StudyWeakPointsView';
import { formatLocalDateKey } from '@/lib/homeDashboardData';
import {
  BOOK_COVER_STYLE_OPTIONS,
  DISCIPLINE_COLOR_OPTIONS,
  STUDY_BLOCK_OPTIONS,
  findDisciplineUsingColor,
  formatDateBrShort,
  formatDurationSeconds,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  getDisciplineSubtopics,
  getNextAvailableDisciplineColor,
  getStudyBlockMeta,
  normalizeTopicNames,
  type StudyActivityRecord,
  type StudyBlockType,
  type StudyBookCoverStyle,
  type StudyDiscipline,
  type StudyQuestionLogItem,
} from '@/types/studyPlanner';

type StatsPopoverTarget =
  | {
      kind: 'discipline';
      disciplineId: string;
      name: string;
    }
  | {
      kind: 'topic';
      disciplineId: string;
      name: string;
    }
  | {
      kind: 'subtopic';
      disciplineId: string;
      parentTopicName: string;
      name: string;
    };

interface StatsPopoverAnchor {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface ComputedItemStats {
  kind: 'discipline' | 'topic' | 'subtopic';
  title: string;
  subtitle: string;
  disciplineId: string;
  disciplineName: string;
  subjectHint?: string;
  colorDotCls: string;
  completedSessions: number;
  plannedCount: number;
  totalSeconds: number;
  avgSeconds: number;
  lastActualDate: string | null;
  nextPlannedDate: string | null;
  avgFocus: number | null;
  blockCounts: Record<StudyBlockType, { count: number; seconds: number }>;
  questionsTotal: number;
  questionsCorrect: number;
  questionsWrong: number;
  weakPoints: { name: string; count: number }[];
  childrenSummary?: {
    label: string;
    total: number;
    studied: number;
  };
}

function formatRelativeDayLabel(dateKey: string, todayKey: string): string {
  if (typeof dateKey !== 'string' || !dateKey) return '—';
  const [y1, m1, d1] = todayKey.split('-').map(Number);
  const [y2, m2, d2] = dateKey.split('-').map(Number);
  if ([y1, m1, d1, y2, m2, d2].some((n) => Number.isNaN(n))) return formatDateBrShort(dateKey);
  const t1 = new Date(y1, (m1 || 1) - 1, d1 || 1, 12, 0, 0).getTime();
  const t2 = new Date(y2, (m2 || 1) - 1, d2 || 1, 12, 0, 0).getTime();
  const diffDays = Math.round((t2 - t1) / 86400000);
  if (diffDays === 0) return 'Hoje';
  if (diffDays === -1) return 'Ontem';
  if (diffDays === 1) return 'Amanhã';
  if (diffDays < 0) return `há ${Math.abs(diffDays)} dias`;
  return `em ${diffDays} dias`;
}

interface StudyBenchWorkspaceProps {
  disciplines: StudyDiscipline[];
  activities: StudyActivityRecord[];
  questionLogs?: StudyQuestionLogItem[];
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
  onRenameTopic?: (opts: {
    disciplineId: string;
    oldName: string;
    newName: string;
    parentTopicName?: string;
  }) => Promise<void>;
  onDeleteTopic?: (opts: {
    disciplineId: string;
    name: string;
    parentTopicName?: string;
  }) => Promise<void>;
  onMoveTopic?: (opts: {
    sourceDisciplineId: string;
    targetDisciplineId: string;
    name: string;
    parentTopicName?: string;
  }) => Promise<void>;
  onDeleteDiscipline: (id: string) => Promise<void>;
  onImportBankDisciplines?: () => Promise<number>;
  onOpenDisciplineActivities: (opts: { disciplineId?: string; subjectHint?: string }) => void;
}

export default function StudyBenchWorkspace({
  disciplines,
  activities,
  questionLogs = [],
  onCreateDiscipline,
  onUpdateDiscipline,
  onRenameTopic,
  onDeleteTopic,
  onMoveTopic,
  onDeleteDiscipline,
  onImportBankDisciplines,
  onOpenDisciplineActivities,
}: StudyBenchWorkspaceProps) {
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string | null>(null);
  const [benchSection, setBenchSection] = useState<'structure' | 'weak_points'>('structure');
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [disciplineSearch, setDisciplineSearch] = useState('');
  const [topicSearch, setTopicSearch] = useState('');
  const [showArchivedList, setShowArchivedList] = useState(false);
  const [importingBank, setImportingBank] = useState(false);

  // Cadastro rápido de disciplina
  const [showNewDisc, setShowNewDisc] = useState(false);
  const [newDiscName, setNewDiscName] = useState('');
  const [newDiscCode, setNewDiscCode] = useState('');
  const [newDiscColor, setNewDiscColor] = useState('sky');
  const [newDiscCover, setNewDiscCover] = useState<StudyBookCoverStyle>('classic');
  const [newDiscCoverImageUrl, setNewDiscCoverImageUrl] = useState('');
  const [newDiscHideTitle, setNewDiscHideTitle] = useState(false);
  const [showNewDiscAppearance, setShowNewDiscAppearance] = useState(false);
  const [discBusy, setDiscBusy] = useState(false);
  const [discError, setDiscError] = useState<string | null>(null);

  // Rascunhos do card Configurar Disciplina (capa, cor, identidade)
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editCoverStyle, setEditCoverStyle] = useState<StudyBookCoverStyle>('classic');
  const [editColor, setEditColor] = useState('sky');
  const [editCoverImageUrl, setEditCoverImageUrl] = useState('');
  const [editHideCoverTitle, setEditHideCoverTitle] = useState(false);
  const [showEditAppearance, setShowEditAppearance] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editSavedNotice, setEditSavedNotice] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Gestão de Tópicos e Subtópicos da disciplina selecionada
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(() => new Set());
  const [addingSubtopicFor, setAddingSubtopicFor] = useState<string | null>(null);
  const [newSubtopicInput, setNewSubtopicInput] = useState('');
  const [groupingTopicName, setGroupingTopicName] = useState<string | null>(null);
  const [renamingItem, setRenamingItem] = useState<{
    kind: 'topic' | 'subtopic';
    oldName: string;
    parentTopicName?: string;
  } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deletingItem, setDeletingItem] = useState<{
    kind: 'topic' | 'subtopic';
    disciplineId: string;
    name: string;
    parentTopicName?: string;
  } | null>(null);
  const [movingItem, setMovingItem] = useState<{
    kind: 'topic' | 'subtopic';
    disciplineId: string;
    name: string;
    parentTopicName?: string;
  } | null>(null);
  const [moveTargetDiscId, setMoveTargetDiscId] = useState('');
  const [moveNotice, setMoveNotice] = useState<{
    text: string;
    targetDisciplineId: string;
    targetDisciplineName: string;
  } | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  // Tooltip/Card flutuante de estatísticas (disciplina / tópico / subtópico)
  const [statsPopover, setStatsPopover] = useState<{
    target: StatsPopoverTarget;
    anchor: StatsPopoverAnchor;
  } | null>(null);
  const statsPopoverRef = useRef<HTMLDivElement>(null);
  const statsAnchorElRef = useRef<HTMLElement | null>(null);
  const [statsPopoverHeight, setStatsPopoverHeight] = useState<number>(420);

  const todayKey = useMemo(() => formatLocalDateKey(new Date()), []);

  const makeTargetKey = (t: StatsPopoverTarget) =>
    t.kind === 'subtopic'
      ? `sub:${t.disciplineId}:${t.parentTopicName.trim().toLowerCase()}:${t.name.trim().toLowerCase()}`
      : `${t.kind}:${t.disciplineId}:${t.name.trim().toLowerCase()}`;

  const toggleStatsPopover = useCallback(
    (target: StatsPopoverTarget, el: HTMLElement | null) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const nextKey = makeTargetKey(target);
      setStatsPopover((prev) => {
        if (prev && makeTargetKey(prev.target) === nextKey) {
          statsAnchorElRef.current = null;
          return null;
        }
        statsAnchorElRef.current = el;
        return {
          target,
          anchor: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
          },
        };
      });
    },
    []
  );

  const statsPopoverOpen = Boolean(statsPopover);
  const statsPopoverTargetKey = statsPopover ? makeTargetKey(statsPopover.target) : null;

  useLayoutEffect(() => {
    if (!statsPopoverTargetKey || !statsPopoverRef.current) return;
    const measured = Math.ceil(statsPopoverRef.current.getBoundingClientRect().height);
    if (measured > 0) {
      setStatsPopoverHeight((prev) => (Math.abs(measured - prev) > 4 ? measured : prev));
    }
  }, [statsPopoverTargetKey]);

  useEffect(() => {
    if (!statsPopoverOpen) return;
    let rafId = 0;
    const syncAnchorOrClose = () => {
      rafId = 0;
      const anchorEl = statsAnchorElRef.current;
      if (!anchorEl || !anchorEl.isConnected) {
        statsAnchorElRef.current = null;
        setStatsPopover(null);
        return;
      }
      const rect = anchorEl.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        statsAnchorElRef.current = null;
        setStatsPopover(null);
        return;
      }
      setStatsPopover((prev) => {
        if (!prev) return null;
        if (
          Math.abs(prev.anchor.top - rect.top) < 1 &&
          Math.abs(prev.anchor.bottom - rect.bottom) < 1 &&
          Math.abs(prev.anchor.left - rect.left) < 1 &&
          Math.abs(prev.anchor.right - rect.right) < 1
        ) {
          return prev;
        }
        return {
          ...prev,
          anchor: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
          },
        };
      });
    };
    const scheduleSync = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(syncAnchorOrClose);
    };
    const handlePointerDown = (event: PointerEvent) => {
      const targetNode = event.target as HTMLElement | null;
      if (!targetNode) return;
      if (statsPopoverRef.current?.contains(targetNode)) return;
      if (targetNode.closest('[data-stats-trigger="true"]')) return;
      statsAnchorElRef.current = null;
      setStatsPopover(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        statsAnchorElRef.current = null;
        setStatsPopover(null);
      }
    };
    const handleScroll = (event: Event) => {
      const targetNode = event.target as Node | null;
      if (targetNode && statsPopoverRef.current?.contains(targetNode)) return;
      scheduleSync();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', scheduleSync);
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('scroll', handleScroll, { capture: true });
    };
  }, [statsPopoverOpen]);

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

  const lastSyncedDisciplineIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!selectedDiscipline) {
      lastSyncedDisciplineIdRef.current = null;
      return;
    }
    const switchedDiscipline = lastSyncedDisciplineIdRef.current !== selectedDiscipline.id;
    lastSyncedDisciplineIdRef.current = selectedDiscipline.id;
    if (!switchedDiscipline) return;

    setEditName(selectedDiscipline.name);
    setEditCode(selectedDiscipline.code ?? '');
    setEditCoverStyle(selectedDiscipline.coverStyle ?? 'classic');
    setEditColor(selectedDiscipline.color ?? 'sky');
    setEditCoverImageUrl(selectedDiscipline.coverImageUrl ?? '');
    setEditHideCoverTitle(Boolean(selectedDiscipline.hideCoverTitle));
    setEditError(null);
    setEditSavedNotice(false);
    setPanelError(null);
  }, [selectedDiscipline]);

  const hasUnusedColorForNew = useMemo(
    () =>
      DISCIPLINE_COLOR_OPTIONS.some(
        (c) => !findDisciplineUsingColor(c.id, activeDisciplines)
      ),
    [activeDisciplines]
  );

  const hasUnusedColorForEdit = useMemo(() => {
    if (!selectedDiscipline) return true;
    return DISCIPLINE_COLOR_OPTIONS.some(
      (c) => !findDisciplineUsingColor(c.id, activeDisciplines, selectedDiscipline.id)
    );
  }, [activeDisciplines, selectedDiscipline]);

  const resolvedNewDiscColor = useMemo(() => {
    if (!hasUnusedColorForNew || !findDisciplineUsingColor(newDiscColor, activeDisciplines)) {
      return newDiscColor;
    }
    return getNextAvailableDisciplineColor(activeDisciplines);
  }, [newDiscColor, activeDisciplines, hasUnusedColorForNew]);

  const handleCreateQuickDiscipline = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDiscName.trim();
    if (!trimmed) {
      setDiscError('Informe o nome da disciplina.');
      return;
    }
    const colorConflict = hasUnusedColorForNew
      ? findDisciplineUsingColor(resolvedNewDiscColor, activeDisciplines)
      : undefined;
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
    const colorConflict = hasUnusedColorForEdit
      ? findDisciplineUsingColor(editColor, activeDisciplines, selectedDiscipline.id)
      : undefined;
    if (colorConflict) {
      const colorLabel = getDisciplineColorMeta(editColor).label;
      setEditError(`A cor "${colorLabel}" já está em uso por "${colorConflict.name}". Escolha outra cor.`);
      return;
    }
    setEditBusy(true);
    setEditError(null);
    setEditSavedNotice(false);
    try {
      await onUpdateDiscipline(selectedDiscipline.id, {
        name: trimmedName,
        code: editCode.trim(),
        coverStyle: editCoverStyle,
        color: editColor,
        coverImageUrl: editCoverImageUrl.trim(),
        hideCoverTitle: editHideCoverTitle,
      });
      setEditSavedNotice(true);
      window.setTimeout(() => setEditSavedNotice(false), 1800);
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
    const removeLower = subjectToRemove.trim().toLowerCase();
    setPanelError(null);
    setSubjectBusy(true);
    try {
      if (onDeleteTopic) {
        await onDeleteTopic({
          disciplineId: selectedDiscipline.id,
          name: subjectToRemove,
        });
      } else {
        const next = (selectedDiscipline.subjects ?? []).filter(
          (s) => s.trim().toLowerCase() !== removeLower
        );
        const nextMap: Record<string, string[]> = {};
        for (const [k, list] of Object.entries(selectedDiscipline.subtopicsByTopic ?? {})) {
          if (k.trim().toLowerCase() !== removeLower) {
            nextMap[k] = list;
          }
        }
        await onUpdateDiscipline(selectedDiscipline.id, {
          subjects: next,
          subtopicsByTopic: nextMap,
        });
      }
      setExpandedTopics((prev) => {
        if (!prev.has(removeLower)) return prev;
        const nextSet = new Set(prev);
        nextSet.delete(removeLower);
        return nextSet;
      });
      if (addingSubtopicFor && addingSubtopicFor.trim().toLowerCase() === removeLower) {
        setAddingSubtopicFor(null);
      }
      if (
        renamingItem &&
        ((renamingItem.kind === 'topic' && renamingItem.oldName.trim().toLowerCase() === removeLower) ||
          (renamingItem.kind === 'subtopic' &&
            (renamingItem.parentTopicName ?? '').trim().toLowerCase() === removeLower))
      ) {
        setRenamingItem(null);
        setRenameValue('');
      }
      setStatsPopover((prev) => {
        if (!prev || prev.target.disciplineId !== selectedDiscipline.id) return prev;
        if (prev.target.kind === 'topic' && prev.target.name.trim().toLowerCase() === removeLower) {
          return null;
        }
        if (
          prev.target.kind === 'subtopic' &&
          prev.target.parentTopicName.trim().toLowerCase() === removeLower
        ) {
          return null;
        }
        return prev;
      });
      setDeletingItem(null);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao excluir tópico.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleAddSubtopic = async (parentTopicName: string, explicitSub?: string) => {
    if (!selectedDiscipline) return;
    const raw = (explicitSub ?? newSubtopicInput).trim();
    if (!raw) return;
    if (raw.toLowerCase() === parentTopicName.trim().toLowerCase()) {
      setPanelError('O subtópico não pode ter o mesmo nome do tópico maior.');
      return;
    }
    setPanelError(null);
    setSubjectBusy(true);
    try {
      const parentKey = parentTopicName.trim().toLowerCase();
      const currentSubjects = selectedDiscipline.subjects ?? [];
      // Garante que o tópico maior está salvo e remove o subtópico da lista solta caso estivesse lá
      const nextSubjects = normalizeTopicNames([
        ...currentSubjects.filter((s) => s.trim().toLowerCase() !== raw.toLowerCase()),
        parentTopicName.trim(),
      ]);
      const currentSubs = getDisciplineSubtopics(selectedDiscipline, parentTopicName);
      const nextSubs = normalizeTopicNames([...currentSubs, raw]);
      const nextMap = {
        ...(selectedDiscipline.subtopicsByTopic ?? {}),
        [parentKey]: nextSubs,
      };
      await onUpdateDiscipline(selectedDiscipline.id, {
        subjects: nextSubjects,
        subtopicsByTopic: nextMap,
      });
      setExpandedTopics((prev) => new Set(prev).add(parentKey));
      if (!explicitSub) {
        setNewSubtopicInput('');
      }
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao incluir subtópico.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleRemoveSubtopic = async (parentTopicName: string, subtopicToRemove: string) => {
    if (!selectedDiscipline) return;
    const parentKey = parentTopicName.trim().toLowerCase();
    const subLower = subtopicToRemove.trim().toLowerCase();
    setPanelError(null);
    setSubjectBusy(true);
    try {
      if (onDeleteTopic) {
        await onDeleteTopic({
          disciplineId: selectedDiscipline.id,
          name: subtopicToRemove,
          parentTopicName,
        });
      } else {
        const currentSubs = getDisciplineSubtopics(selectedDiscipline, parentTopicName);
        const nextSubs = currentSubs.filter((s) => s.trim().toLowerCase() !== subLower);
        const nextMap = { ...(selectedDiscipline.subtopicsByTopic ?? {}) };
        if (nextSubs.length > 0) {
          nextMap[parentKey] = nextSubs;
        } else {
          delete nextMap[parentKey];
        }
        await onUpdateDiscipline(selectedDiscipline.id, { subtopicsByTopic: nextMap });
      }
      setStatsPopover((prev) => {
        if (!prev || prev.target.disciplineId !== selectedDiscipline.id) return prev;
        if (
          prev.target.kind === 'subtopic' &&
          prev.target.parentTopicName.trim().toLowerCase() === parentKey &&
          prev.target.name.trim().toLowerCase() === subLower
        ) {
          return null;
        }
        return prev;
      });
      setDeletingItem(null);
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao excluir subtópico.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleUngroupSubtopicToMain = async (parentTopicName: string, subtopicName: string) => {
    if (!selectedDiscipline) return;
    setPanelError(null);
    setSubjectBusy(true);
    try {
      const parentKey = parentTopicName.trim().toLowerCase();
      const currentSubs = getDisciplineSubtopics(selectedDiscipline, parentTopicName);
      const nextSubs = currentSubs.filter(
        (s) => s.trim().toLowerCase() !== subtopicName.trim().toLowerCase()
      );
      const nextMap = { ...(selectedDiscipline.subtopicsByTopic ?? {}) };
      if (nextSubs.length > 0) nextMap[parentKey] = nextSubs;
      else delete nextMap[parentKey];

      const nextSubjects = normalizeTopicNames([
        ...(selectedDiscipline.subjects ?? []),
        subtopicName.trim(),
      ]);
      await onUpdateDiscipline(selectedDiscipline.id, {
        subjects: nextSubjects,
        subtopicsByTopic: nextMap,
      });
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao desagrupar subtópico.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const handleGroupLooseTopicIntoParent = async (looseTopicName: string, parentTopicName: string) => {
    setGroupingTopicName(null);
    await handleAddSubtopic(parentTopicName, looseTopicName);
  };

  const handleConfirmMoveTopic = async () => {
    if (!selectedDiscipline || !movingItem || !moveTargetDiscId || !onMoveTopic) return;
    if (moveTargetDiscId === selectedDiscipline.id) return;
    const targetDisc = activeDisciplines.find((d) => d.id === moveTargetDiscId);
    if (!targetDisc) return;

    const movedLower = movingItem.name.trim().toLowerCase();
    setPanelError(null);
    setSubjectBusy(true);
    try {
      await onMoveTopic({
        sourceDisciplineId: selectedDiscipline.id,
        targetDisciplineId: targetDisc.id,
        name: movingItem.name,
        ...(movingItem.kind === 'subtopic' && movingItem.parentTopicName
          ? { parentTopicName: movingItem.parentTopicName }
          : {}),
      });
      if (movingItem.kind === 'topic') {
        setExpandedTopics((prev) => {
          if (!prev.has(movedLower)) return prev;
          const next = new Set(prev);
          next.delete(movedLower);
          return next;
        });
        if (addingSubtopicFor && addingSubtopicFor.trim().toLowerCase() === movedLower) {
          setAddingSubtopicFor(null);
        }
      }
      setStatsPopover((prev) => {
        if (!prev || prev.target.disciplineId !== selectedDiscipline.id) return prev;
        if (
          movingItem.kind === 'topic' &&
          ((prev.target.kind === 'topic' && prev.target.name.trim().toLowerCase() === movedLower) ||
            (prev.target.kind === 'subtopic' &&
              prev.target.parentTopicName.trim().toLowerCase() === movedLower))
        ) {
          return null;
        }
        if (
          movingItem.kind === 'subtopic' &&
          prev.target.kind === 'subtopic' &&
          prev.target.name.trim().toLowerCase() === movedLower &&
          prev.target.parentTopicName.trim().toLowerCase() ===
            (movingItem.parentTopicName ?? '').trim().toLowerCase()
        ) {
          return null;
        }
        return prev;
      });
      setMoveNotice({
        text: `${movingItem.kind === 'subtopic' ? 'Subtópico' : 'Tópico'} "${movingItem.name}" movido para ${targetDisc.name}.`,
        targetDisciplineId: targetDisc.id,
        targetDisciplineName: targetDisc.name,
      });
      setMovingItem(null);
      setMoveTargetDiscId('');
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao mover tópico.');
    } finally {
      setSubjectBusy(false);
    }
  };

  const startRenamingTopic = (topicName: string) => {
    setPanelError(null);
    setGroupingTopicName(null);
    setRenamingItem({ kind: 'topic', oldName: topicName });
    setRenameValue(topicName);
  };

  const startRenamingSubtopic = (parentTopicName: string, subtopicName: string) => {
    setPanelError(null);
    setGroupingTopicName(null);
    setRenamingItem({ kind: 'subtopic', oldName: subtopicName, parentTopicName });
    setRenameValue(subtopicName);
  };

  const handleCommitRename = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedDiscipline || !renamingItem) return;
    const cleanNew = renameValue.trim().replace(/\s+/g, ' ');
    if (!cleanNew) {
      setPanelError('Informe o novo nome do tópico.');
      return;
    }
    if (cleanNew === renamingItem.oldName) {
      setRenamingItem(null);
      setRenameValue('');
      return;
    }

    const oldLower = renamingItem.oldName.trim().toLowerCase();
    const newLower = cleanNew.toLowerCase();
    setPanelError(null);
    setSubjectBusy(true);
    try {
      if (onRenameTopic) {
        await onRenameTopic({
          disciplineId: selectedDiscipline.id,
          oldName: renamingItem.oldName,
          newName: cleanNew,
          ...(renamingItem.kind === 'subtopic' && renamingItem.parentTopicName
            ? { parentTopicName: renamingItem.parentTopicName }
            : {}),
        });
      } else if (renamingItem.kind === 'subtopic' && renamingItem.parentTopicName) {
        const parentKey = renamingItem.parentTopicName.trim().toLowerCase();
        const subs = getDisciplineSubtopics(selectedDiscipline, renamingItem.parentTopicName).map(
          (s) => (s.trim().toLowerCase() === oldLower ? cleanNew : s)
        );
        await onUpdateDiscipline(selectedDiscipline.id, {
          subtopicsByTopic: {
            ...(selectedDiscipline.subtopicsByTopic ?? {}),
            [parentKey]: normalizeTopicNames(subs),
          },
        });
      } else {
        const nextSubjects = normalizeTopicNames(
          (selectedDiscipline.subjects ?? []).map((s) =>
            s.trim().toLowerCase() === oldLower ? cleanNew : s
          )
        );
        const nextMap = { ...(selectedDiscipline.subtopicsByTopic ?? {}) };
        if (oldLower !== newLower && Array.isArray(nextMap[oldLower])) {
          nextMap[newLower] = normalizeTopicNames([
            ...(nextMap[newLower] ?? []),
            ...nextMap[oldLower],
          ]);
          delete nextMap[oldLower];
        }
        await onUpdateDiscipline(selectedDiscipline.id, {
          subjects: nextSubjects,
          subtopicsByTopic: nextMap,
        });
      }

      if (renamingItem.kind === 'topic') {
        setExpandedTopics((prev) => {
          if (!prev.has(oldLower)) return prev;
          const next = new Set(prev);
          next.delete(oldLower);
          next.add(newLower);
          return next;
        });
        if (addingSubtopicFor && addingSubtopicFor.trim().toLowerCase() === oldLower) {
          setAddingSubtopicFor(cleanNew);
        }
      }

      setStatsPopover((prev) => {
        if (!prev || prev.target.disciplineId !== selectedDiscipline.id) return prev;
        if (
          renamingItem.kind === 'topic' &&
          prev.target.kind === 'topic' &&
          prev.target.name.trim().toLowerCase() === oldLower
        ) {
          return { ...prev, target: { ...prev.target, name: cleanNew } };
        }
        if (
          renamingItem.kind === 'topic' &&
          prev.target.kind === 'subtopic' &&
          prev.target.parentTopicName.trim().toLowerCase() === oldLower
        ) {
          return { ...prev, target: { ...prev.target, parentTopicName: cleanNew } };
        }
        if (
          renamingItem.kind === 'subtopic' &&
          prev.target.kind === 'subtopic' &&
          prev.target.name.trim().toLowerCase() === oldLower &&
          prev.target.parentTopicName.trim().toLowerCase() ===
            (renamingItem.parentTopicName ?? '').trim().toLowerCase()
        ) {
          return { ...prev, target: { ...prev.target, name: cleanNew } };
        }
        return prev;
      });

      setRenamingItem(null);
      setRenameValue('');
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao renomear tópico.');
    } finally {
      setSubjectBusy(false);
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

  const benchSummary = useMemo(() => {
    const activeIds = new Set(activeDisciplines.map((d) => d.id));
    let totalTopics = 0;
    let totalSubtopics = 0;
    const weakPointKeys = new Set<string>();

    for (const d of activeDisciplines) {
      const registeredSubLower = new Set<string>();
      for (const subs of Object.values(d.subtopicsByTopic ?? {})) {
        if (!Array.isArray(subs)) continue;
        for (const s of subs) {
          const clean = s.trim().toLowerCase();
          if (clean) registeredSubLower.add(clean);
        }
      }
      const uniqueTopics = new Set<string>();
      for (const subj of d.subjects ?? []) {
        const lower = subj.trim().toLowerCase();
        if (lower && !registeredSubLower.has(lower)) uniqueTopics.add(lower);
      }
      totalTopics += uniqueTopics.size;
      totalSubtopics += registeredSubLower.size;
      for (const wp of d.weakPoints ?? []) {
        const clean = wp.trim().toLowerCase();
        if (clean) weakPointKeys.add(`${d.id}::${clean}`);
      }
    }

    for (const act of activities) {
      if (!activeIds.has(act.disciplineId)) continue;
      for (const wp of getActivityWeakPoints(act)) {
        const clean = wp.trim().toLowerCase();
        if (clean) weakPointKeys.add(`${act.disciplineId}::${clean}`);
      }
    }

    return {
      totalTopics,
      totalSubtopics,
      totalWeakPoints: weakPointKeys.size,
    };
  }, [activeDisciplines, activities]);

  const filteredDisciplines = useMemo(() => {
    const q = disciplineSearch.trim().toLowerCase();
    if (!q) return activeDisciplines;
    return activeDisciplines.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.code ?? '').toLowerCase().includes(q)
    );
  }, [activeDisciplines, disciplineSearch]);

  const disciplineCountsMap = useMemo(() => {
    const map = new Map<string, { topics: number; subtopics: number }>();
    for (const d of activeDisciplines) {
      const subSet = new Set<string>();
      for (const subs of Object.values(d.subtopicsByTopic ?? {})) {
        if (!Array.isArray(subs)) continue;
        for (const s of subs) {
          const clean = s.trim().toLowerCase();
          if (clean) subSet.add(clean);
        }
      }
      const topicSet = new Set<string>();
      for (const subj of d.subjects ?? []) {
        const lower = subj.trim().toLowerCase();
        if (lower && !subSet.has(lower)) topicSet.add(lower);
      }
      map.set(d.id, { topics: topicSet.size, subtopics: subSet.size });
    }
    return map;
  }, [activeDisciplines]);

  // Lista de tópicos e subtópicos agrupados (com acompanhamento real agregado)
  const selectedTopicsAndWeakPoints = useMemo(() => {
    if (!selectedDiscipline) return { topicRows: [] };

    const registeredSubtopicLowerSet = new Set<string>();
    for (const subs of Object.values(selectedDiscipline.subtopicsByTopic ?? {})) {
      if (!Array.isArray(subs)) continue;
      for (const s of subs) {
        const clean = s.trim().toLowerCase();
        if (clean) registeredSubtopicLowerSet.add(clean);
      }
    }

    const topicMap = new Map<
      string,
      {
        name: string;
        sessions: number;
        seconds: number;
        saved: boolean;
      }
    >();

    for (const savedTopic of selectedDiscipline.subjects ?? []) {
      const clean = savedTopic.trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (registeredSubtopicLowerSet.has(lower)) continue;
      topicMap.set(lower, {
        name: clean,
        sessions: 0,
        seconds: 0,
        saved: true,
      });
    }

    const subStatsMap = new Map<string, { sessions: number; seconds: number }>();

    for (const act of activities) {
      if (act.disciplineId !== selectedDiscipline.id) continue;

      const topics = getActivityTopics(act);
      const items =
        topics.length > 0
          ? topics
          : act.subject.trim()
          ? [{ name: act.subject.trim(), durationSeconds: act.durationSeconds || 0 }]
          : [];

      const seenInAct = new Set<string>();
      for (const item of items) {
        const cleanName = item.name.trim();
        if (!cleanName) continue;
        const key = cleanName.toLowerCase();
        const dur =
          item.durationSeconds > 0
            ? item.durationSeconds
            : items.length === 1
            ? act.durationSeconds || 0
            : 0;

        if (registeredSubtopicLowerSet.has(key)) {
          const prevSub = subStatsMap.get(key) ?? { sessions: 0, seconds: 0 };
          if (act.actualDate) {
            if (!seenInAct.has(key)) {
              prevSub.sessions += 1;
              seenInAct.add(key);
            }
            prevSub.seconds += dur;
          }
          subStatsMap.set(key, prevSub);
          continue;
        }

        const existing = topicMap.get(key) ?? {
          name: cleanName,
          sessions: 0,
          seconds: 0,
          saved: false,
        };
        if (act.actualDate) {
          if (!seenInAct.has(key)) {
            existing.sessions += 1;
            seenInAct.add(key);
          }
          existing.seconds += dur;
        }
        topicMap.set(key, existing);
      }
    }

    const topicRows = Array.from(topicMap.values())
      .map((row) => {
        const subNames = getDisciplineSubtopics(selectedDiscipline, row.name);
        const subtopics = subNames.map((subName) => {
          const st = subStatsMap.get(subName.trim().toLowerCase()) ?? { sessions: 0, seconds: 0 };
          return {
            name: subName,
            sessions: st.sessions,
            seconds: st.seconds,
          };
        });
        const totalSessions =
          row.sessions + subtopics.reduce((acc, s) => acc + s.sessions, 0);
        const totalSeconds =
          row.seconds + subtopics.reduce((acc, s) => acc + s.seconds, 0);
        return {
          ...row,
          subtopics,
          totalSessions,
          totalSeconds,
        };
      })
      .sort((a, b) => {
        if (a.saved !== b.saved) return a.saved ? -1 : 1;
        if (a.subtopics.length !== b.subtopics.length) {
          return b.subtopics.length - a.subtopics.length;
        }
        return a.name.localeCompare(b.name, 'pt-BR');
      });

    return { topicRows };
  }, [selectedDiscipline, activities]);

  const selectedDisciplineTotals = useMemo(() => {
    const rows = selectedTopicsAndWeakPoints.topicRows;
    let subtopics = 0;
    let seconds = 0;
    for (const r of rows) {
      subtopics += r.subtopics.length;
      seconds += r.totalSeconds;
    }
    return { topics: rows.length, subtopics, seconds };
  }, [selectedTopicsAndWeakPoints.topicRows]);

  const filteredTopicRows = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    if (!q) return selectedTopicsAndWeakPoints.topicRows;
    return selectedTopicsAndWeakPoints.topicRows
      .map((row) => {
        const topicMatches = row.name.toLowerCase().includes(q);
        const matchingSubs = row.subtopics.filter((s) => s.name.toLowerCase().includes(q));
        if (topicMatches) return row;
        if (matchingSubs.length > 0) return { ...row, subtopics: matchingSubs };
        return null;
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }, [selectedTopicsAndWeakPoints.topicRows, topicSearch]);

  const expandableTopicKeys = useMemo(
    () =>
      selectedTopicsAndWeakPoints.topicRows
        .filter((t) => t.subtopics.length > 0)
        .map((t) => t.name.trim().toLowerCase()),
    [selectedTopicsAndWeakPoints.topicRows]
  );

  const allTopicsExpanded =
    expandableTopicKeys.length > 0 &&
    expandableTopicKeys.every((k) => expandedTopics.has(k));

  const selectedColorMeta = selectedDiscipline
    ? getDisciplineColorMeta(selectedDiscipline.color)
    : null;

  const activeItemStats = useMemo<ComputedItemStats | null>(() => {
    if (!statsPopover) return null;
    const { target } = statsPopover;
    const disc = disciplines.find((d) => d.id === target.disciplineId);
    if (!disc) return null;

    const colorMeta = getDisciplineColorMeta(disc.color);
    const matchNamesLower = new Set<string>();
    let subtitle = disc.name;
    let subjectHint: string | undefined;

    if (target.kind === 'topic') {
      const tLower = target.name.trim().toLowerCase();
      matchNamesLower.add(tLower);
      for (const sub of getDisciplineSubtopics(disc, target.name)) {
        const sLower = sub.trim().toLowerCase();
        if (sLower) matchNamesLower.add(sLower);
      }
      subtitle = `Tópico · ${disc.name}`;
      subjectHint = target.name;
    } else if (target.kind === 'subtopic') {
      matchNamesLower.add(target.name.trim().toLowerCase());
      subtitle = `Subtópico de ${target.parentTopicName} · ${disc.name}`;
      subjectHint = target.name;
    } else {
      subtitle = disc.code ? `Disciplina · ${disc.code}` : 'Disciplina';
      subjectHint = undefined;
    }

    const blockCounts: Record<StudyBlockType, { count: number; seconds: number }> = {
      revisao: { count: 0, seconds: 0 },
      estudo: { count: 0, seconds: 0 },
      questoes: { count: 0, seconds: 0 },
      retomada: { count: 0, seconds: 0 },
    };

    let completedSessions = 0;
    let plannedCount = 0;
    let totalSeconds = 0;
    let lastActualDate: string | null = null;
    let nextPlannedDate: string | null = null;
    let focusSum = 0;
    let focusCount = 0;
    let questionsTotal = 0;
    let questionsCorrect = 0;
    const matchedActIdsWithQuestions = new Set<string>();
    const weakPointMap = new Map<string, { name: string; count: number }>();

    const targetTopicLower = target.kind === 'topic' ? target.name.trim().toLowerCase() : '';
    const topicLogActIds = new Set<string>();
    if (target.kind !== 'discipline') {
      for (const log of questionLogs) {
        if (log.disciplineId !== disc.id) continue;
        if (log.activityId && log.topic && log.topic.trim()) {
          topicLogActIds.add(log.activityId);
        }
      }
    }

    for (const act of activities) {
      if (act.disciplineId !== disc.id) continue;

      let matched = false;
      let allItemsMatched = true;
      let matchedSeconds = 0;
      const matchedBlockSeconds: Partial<Record<StudyBlockType, number>> = {};
      const matchedBlocksInAct = new Set<StudyBlockType>();

      const normalizeBlock = (raw: StudyBlockType | undefined): StudyBlockType =>
        raw && blockCounts[raw] ? raw : 'estudo';

      if (target.kind === 'discipline') {
        matched = true;
        matchedSeconds = Math.max(0, act.durationSeconds || 0);
        const safeBlock = normalizeBlock(act.blockType);
        matchedBlocksInAct.add(safeBlock);
        matchedBlockSeconds[safeBlock] = matchedSeconds;
      } else {
        const topics = getActivityTopics(act);
        const actSubjectTrimmed = (act.subject ?? '').trim();
        const items =
          topics.length > 0
            ? topics
            : actSubjectTrimmed
            ? [
                {
                  name: actSubjectTrimmed,
                  durationSeconds: act.durationSeconds || 0,
                  blockType: act.blockType,
                  parentTopic: undefined,
                },
              ]
            : [];
        if (items.length === 0) {
          allItemsMatched = false;
        }
        for (const item of items) {
          const key = item.name.trim().toLowerCase();
          const parentLower = item.parentTopic?.trim().toLowerCase() ?? '';
          const itemMatches =
            matchNamesLower.has(key) ||
            (target.kind === 'topic' && Boolean(parentLower) && parentLower === targetTopicLower);
          if (!itemMatches) {
            allItemsMatched = false;
            continue;
          }
          matched = true;
          const itemBlock = normalizeBlock(item.blockType ?? act.blockType);
          const dur =
            item.durationSeconds > 0
              ? item.durationSeconds
              : items.length === 1
              ? Math.max(0, act.durationSeconds || 0)
              : 0;
          matchedSeconds += dur;
          matchedBlocksInAct.add(itemBlock);
          matchedBlockSeconds[itemBlock] = (matchedBlockSeconds[itemBlock] ?? 0) + dur;
        }
      }

      if (!matched) continue;

      if (act.actualDate) {
        completedSessions += 1;
        totalSeconds += matchedSeconds;
        for (const blk of matchedBlocksInAct) {
          if (!blockCounts[blk]) continue;
          blockCounts[blk].count += 1;
          blockCounts[blk].seconds += matchedBlockSeconds[blk] ?? 0;
        }
        if (!lastActualDate || act.actualDate > lastActualDate) {
          lastActualDate = act.actualDate;
        }
        if (typeof act.focus === 'number' && act.focus >= 1 && act.focus <= 5) {
          focusSum += act.focus;
          focusCount += 1;
        }
        const shouldCountActQuestions =
          typeof act.questionsDone === 'number' &&
          act.questionsDone > 0 &&
          (target.kind === 'discipline' || (!topicLogActIds.has(act.id) && allItemsMatched));
        if (shouldCountActQuestions) {
          questionsTotal += act.questionsDone ?? 0;
          questionsCorrect += Math.max(0, act.questionsCorrect ?? 0);
          matchedActIdsWithQuestions.add(act.id);
        }
      } else {
        plannedCount += 1;
        if (act.plannedDate) {
          if (!nextPlannedDate || act.plannedDate < nextPlannedDate) {
            nextPlannedDate = act.plannedDate;
          }
        }
      }

      for (const wp of getActivityWeakPoints(act)) {
        const wpKey = wp.trim().toLowerCase();
        if (!wpKey) continue;
        const prev = weakPointMap.get(wpKey);
        if (prev) prev.count += 1;
        else weakPointMap.set(wpKey, { name: wp.trim(), count: 1 });
      }
    }

    // Complementa com questionLogs que não estejam já contabilizados via activity.questionsDone
    for (const log of questionLogs) {
      if (log.disciplineId !== disc.id) continue;
      if (log.activityId && matchedActIdsWithQuestions.has(log.activityId)) continue;
      if (target.kind !== 'discipline') {
        const logTopic = String(log.topic ?? '').trim().toLowerCase();
        if (!logTopic || !matchNamesLower.has(logTopic)) continue;
      }
      questionsTotal += 1;
      if (log.isCorrect) questionsCorrect += 1;
    }

    let childrenSummary: ComputedItemStats['childrenSummary'];
    if (target.kind === 'topic') {
      const subs = getDisciplineSubtopics(disc, target.name);
      if (subs.length > 0) {
        const studiedSet = new Set<string>();
        for (const act of activities) {
          if (act.disciplineId !== disc.id || !act.actualDate) continue;
          for (const t of getActivityTopics(act)) {
            studiedSet.add(t.name.trim().toLowerCase());
          }
          if (act.subject.trim()) studiedSet.add(act.subject.trim().toLowerCase());
        }
        const studiedCount = subs.filter((s) => studiedSet.has(s.trim().toLowerCase())).length;
        childrenSummary = {
          label: 'Subtópicos estudados',
          total: subs.length,
          studied: studiedCount,
        };
      }
    } else if (target.kind === 'discipline') {
      const savedTopics = disc.subjects ?? [];
      if (savedTopics.length > 0) {
        const studiedSet = new Set<string>();
        for (const act of activities) {
          if (act.disciplineId !== disc.id || !act.actualDate) continue;
          for (const t of getActivityTopics(act)) {
            studiedSet.add(t.name.trim().toLowerCase());
          }
          if (act.subject.trim()) studiedSet.add(act.subject.trim().toLowerCase());
        }
        const studiedCount = savedTopics.filter((tp) => {
          const tpLower = tp.trim().toLowerCase();
          if (studiedSet.has(tpLower)) return true;
          return getDisciplineSubtopics(disc, tp).some((s) =>
            studiedSet.has(s.trim().toLowerCase())
          );
        }).length;
        childrenSummary = {
          label: 'Tópicos estudados',
          total: savedTopics.length,
          studied: studiedCount,
        };
      }
    }

    const weakPoints = Array.from(weakPointMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    return {
      kind: target.kind,
      title: target.name,
      subtitle,
      disciplineId: disc.id,
      disciplineName: disc.name,
      subjectHint,
      colorDotCls: colorMeta.dotCls,
      completedSessions,
      plannedCount,
      totalSeconds,
      avgSeconds: completedSessions > 0 ? Math.round(totalSeconds / completedSessions) : 0,
      lastActualDate,
      nextPlannedDate,
      avgFocus: focusCount > 0 ? Number((focusSum / focusCount).toFixed(1)) : null,
      blockCounts,
      questionsTotal,
      questionsCorrect,
      questionsWrong: Math.max(0, questionsTotal - questionsCorrect),
      weakPoints,
      childrenSummary,
    };
  }, [statsPopover, disciplines, activities, questionLogs]);

  const activeStatsKey = statsPopover ? makeTargetKey(statsPopover.target) : null;

  // Card: Configurar identidade e capa da disciplina selecionada (Bancada 3D oculta temporariamente)
  const configureDisciplineCard = (
    <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 flex flex-col justify-between gap-4">
      {!selectedDiscipline ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.08] py-8 px-6 text-center gap-3">
          <SlidersHorizontal size={18} className="text-slate-500" />
          <p className="text-xs font-medium text-slate-300">Nenhuma disciplina selecionada</p>
          <p className="text-xs text-slate-500 max-w-md">
            Cadastre uma disciplina para personalizar capa, cor única, tópicos e pontos fracos.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setDiscError(null);
                setShowNewDisc(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white inline-flex items-center gap-1.5"
            >
              <Plus size={13} />
              Cadastrar disciplina
            </button>
            {onImportBankDisciplines && (
              <button
                type="button"
                disabled={importingBank}
                onClick={handleImportFromBank}
                className="px-3.5 py-2 rounded-lg border border-white/[0.1] bg-[#141414] hover:bg-[#262626] disabled:opacity-50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5"
              >
                <Layers size={13} />
                {importingBank ? 'Importando...' : 'Importar matérias do banco'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  selectedColorMeta?.dotCls ?? 'bg-blue-400'
                }`}
              />
              <div className="min-w-0">
                <h3 className="text-sm font-medium text-[#eef0f4] truncate">
                  Configurar Disciplina
                </h3>
                <p className="text-xs text-[#8b92a0] truncate">
                  {selectedDiscipline.name}
                  {selectedDiscipline.code ? ` · ${selectedDiscipline.code}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onOpenDisciplineActivities({ disciplineId: selectedDiscipline.id })
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#141414] hover:bg-[#262626] border border-white/[0.08] text-xs font-medium text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Ver atividades</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          <form
            onSubmit={handleSaveDisciplineEdits}
            className="flex-1 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3.5">
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-8">
                  <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
                    Nome da disciplina
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                <div className="col-span-4">
                  <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
                    Código
                  </label>
                  <input
                    type="text"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    placeholder="Ex: CB"
                    className="w-full rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-2 text-xs text-white uppercase focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowEditAppearance((v) => !v)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#141414] hover:bg-[#1a1a1a] border border-white/[0.07] text-[11.5px] text-slate-300 hover:text-white transition-colors"
                >
                  <Palette size={12} className="text-slate-400" />
                  <span>Personalizar capa e cor</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      getDisciplineColorMeta(editColor).dotCls
                    }`}
                  />
                  <span className="text-[11px] text-[#8b92a0]">
                    {BOOK_COVER_STYLE_OPTIONS.find((b) => b.id === editCoverStyle)?.label ?? 'Clássica'}
                  </span>
                  <ChevronDown
                    size={12}
                    className={`text-slate-400 transition-transform ${
                      showEditAppearance ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showEditAppearance && (
                  <div className="mt-2.5 rounded-lg bg-[#161616] border border-white/[0.07] p-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
                          Estilo da capa
                        </label>
                        <select
                          value={editCoverStyle}
                          onChange={(e) => setEditCoverStyle(e.target.value as StudyBookCoverStyle)}
                          className="w-full rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500 transition-colors"
                        >
                          {BOOK_COVER_STYLE_OPTIONS.map((c) => (
                            <option key={c.id} value={c.id} className="bg-[#191919] text-slate-200">
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
                          Cor do livro
                        </label>
                        <div className="flex flex-wrap gap-1.5 py-1.5">
                          {DISCIPLINE_COLOR_OPTIONS.map((c) => {
                            const usedBy = hasUnusedColorForEdit
                              ? findDisciplineUsingColor(
                                  c.id,
                                  activeDisciplines,
                                  selectedDiscipline.id
                                )
                              : undefined;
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

                    <div className="space-y-2 pt-1 border-t border-white/[0.06]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label className="px-2.5 py-1 rounded-lg border border-white/[0.09] bg-[#141414] hover:bg-[#262626] text-[11px] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                            <ImagePlus size={12} />
                            <span>Imagem da capa</span>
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
                              className="text-[11px] text-rose-400 hover:text-rose-300"
                            >
                              Remover imagem
                            </button>
                          )}
                        </div>

                        <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={editHideCoverTitle}
                            onChange={(e) => setEditHideCoverTitle(e.target.checked)}
                            className="rounded border-white/20 bg-[#141414] text-blue-600 focus:ring-0"
                          />
                          <span>Ocultar nome na capa</span>
                        </label>
                      </div>

                      <input
                        type="url"
                        value={editCoverImageUrl.startsWith('data:') ? '' : editCoverImageUrl}
                        onChange={(e) => setEditCoverImageUrl(e.target.value)}
                        placeholder="Ou cole a URL da imagem de capa..."
                        className="w-full rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-1.5 text-[11.5px] text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                      />
                    </div>
                  </div>
                )}
              </div>

              {editError && <p className="text-xs text-rose-400">{editError}</p>}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.07]">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await onUpdateDiscipline(selectedDiscipline.id, { archived: true });
                    } catch (err) {
                      setEditError(err instanceof Error ? err.message : 'Erro ao arquivar.');
                    }
                  }}
                  className="text-xs text-slate-400 hover:text-amber-300 inline-flex items-center gap-1 transition-colors"
                >
                  <Archive size={12} />
                  Arquivar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await onDeleteDiscipline(selectedDiscipline.id);
                    } catch (err) {
                      setEditError(err instanceof Error ? err.message : 'Erro ao excluir.');
                    }
                  }}
                  className="text-xs text-slate-400 hover:text-rose-400 inline-flex items-center gap-1 transition-colors"
                >
                  <Trash2 size={12} />
                  Excluir
                </button>
              </div>

              <button
                type="submit"
                disabled={editBusy}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
              >
                {editSavedNotice ? <Check size={13} /> : <Save size={13} />}
                <span>
                  {editBusy ? 'Salvando...' : editSavedNotice ? 'Salvo' : 'Salvar alterações'}
                </span>
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );

  return (
    <div className="space-y-4 font-sans">
      {/* ── CARD SUPERIOR: CABEÇALHO, ABAS & AÇÕES DA BANCADA ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen size={15} className="text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-[#eef0f4]">Bancada de Disciplinas</h2>
              <p className="text-xs text-[#8b92a0] tabular-nums truncate">
                {activeDisciplines.length}{' '}
                {activeDisciplines.length === 1 ? 'disciplina' : 'disciplinas'}
                <span aria-hidden="true"> · </span>
                {benchSummary.totalTopics}{' '}
                {benchSummary.totalTopics === 1 ? 'tópico' : 'tópicos'}
                <span aria-hidden="true"> · </span>
                {benchSummary.totalSubtopics}{' '}
                {benchSummary.totalSubtopics === 1 ? 'subtópico' : 'subtópicos'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDiscError(null);
                setNewDiscColor(getNextAvailableDisciplineColor(activeDisciplines));
                setShowNewDisc((v) => !v);
              }}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                showNewDisc
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-[#141414] hover:bg-[#262626] border-white/[0.09] text-slate-200'
              }`}
            >
              <Plus size={13} />
              Nova Disciplina
            </button>

            {onImportBankDisciplines && (
              <button
                type="button"
                disabled={importingBank}
                onClick={handleImportFromBank}
                className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg border border-white/[0.09] bg-[#141414] hover:bg-[#262626] disabled:opacity-50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Layers size={13} />
                <span>{importingBank ? 'Importando...' : 'Importar do banco'}</span>
              </button>
            )}

            {archivedDisciplines.length > 0 && (
              <button
                type="button"
                onClick={() => setShowArchivedList((v) => !v)}
                className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  showArchivedList
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : 'border-white/[0.09] bg-[#141414] hover:bg-[#262626] text-amber-300'
                }`}
              >
                <Archive size={13} />
                <span>Arquivadas ({archivedDisciplines.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenDisciplineActivities({})}
              className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg border border-white/[0.09] bg-[#141414] hover:bg-[#262626] text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Atividades</span>
              <ArrowUpRight size={13} />
            </button>
          </div>
        </div>

        {/* Segregação principal: Estrutura (Disciplinas / Tópicos / Subtópicos) vs Pontos Fracos */}
        <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-white/[0.06]">
          <div
            role="tablist"
            aria-label="Seções da bancada"
            className="grid grid-cols-2 sm:inline-flex items-center p-1 rounded-lg bg-[#141414] border border-white/[0.07] w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={benchSection === 'structure'}
              onClick={() => setBenchSection('structure')}
              className={`min-h-[38px] sm:min-h-0 px-3.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                benchSection === 'structure'
                  ? 'bg-[#2a2a2a] text-white'
                  : 'text-[#8b92a0] hover:text-slate-200'
              }`}
            >
              <Tag size={12} />
              <span>Disciplinas e tópicos</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={benchSection === 'weak_points'}
              onClick={() => {
                setBenchSection('weak_points');
                setStatsPopover(null);
                statsAnchorElRef.current = null;
              }}
              className={`min-h-[38px] sm:min-h-0 px-3.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                benchSection === 'weak_points'
                  ? 'bg-[#2a2a2a] text-white'
                  : 'text-[#8b92a0] hover:text-slate-200'
              }`}
            >
              <AlertTriangle size={12} className={benchSection === 'weak_points' ? 'text-amber-400' : ''} />
              <span>Pontos fracos ({benchSummary.totalWeakPoints})</span>
            </button>
          </div>
        </div>
      </section>

      {/* Card: Disciplinas Arquivadas */}
      {showArchivedList && archivedDisciplines.length > 0 && (
        <section className="rounded-xl bg-[#202020] border border-amber-500/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-amber-200 flex items-center gap-1.5">
              <Archive size={13} />
              Disciplinas Arquivadas
            </h3>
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
                className="rounded-lg bg-[#141414] border border-white/[0.08] px-3 py-1.5 flex items-center gap-2.5 text-xs"
              >
                <span className="text-slate-200">{d.name}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateDiscipline(d.id, { archived: false });
                    if (archivedDisciplines.length <= 1) setShowArchivedList(false);
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-[11px] text-emerald-200 inline-flex items-center gap-1"
                >
                  <RotateCcw size={11} />
                  Desarquivar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Card: Cadastro Rápido de Nova Disciplina */}
      {showNewDisc && (
        <form
          onSubmit={handleCreateQuickDiscipline}
          className="rounded-xl bg-[#202020] border border-white/[0.10] p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
              Nome da disciplina
            </label>
            <input
              type="text"
              value={newDiscName}
              onChange={(e) => setNewDiscName(e.target.value)}
              placeholder="Ex: Conhecimentos Bancários"
              className="w-full rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500"
              autoFocus
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">Código</label>
            <input
              type="text"
              value={newDiscCode}
              onChange={(e) => setNewDiscCode(e.target.value)}
              placeholder="Ex: CB"
              className="w-full rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-1.5 text-xs text-white uppercase focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="button"
              onClick={() => setShowNewDiscAppearance((v) => !v)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#141414] hover:bg-[#1b1b1b] border border-white/[0.08] text-xs text-slate-300 hover:text-white inline-flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    getDisciplineColorMeta(resolvedNewDiscColor).dotCls
                  }`}
                />
                <span className="truncate">Capa e cor</span>
              </span>
              <ChevronDown
                size={12}
                className={`text-slate-400 shrink-0 transition-transform ${
                  showNewDiscAppearance ? 'rotate-180' : ''
                }`}
              />
            </button>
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
          {showNewDiscAppearance && (
            <div className="sm:col-span-12 rounded-lg bg-[#161616] border border-white/[0.07] p-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">Capa</label>
                <select
                  value={newDiscCover}
                  onChange={(e) => setNewDiscCover(e.target.value as StudyBookCoverStyle)}
                  className="w-full rounded-lg bg-[#141414] border border-white/[0.09] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {BOOK_COVER_STYLE_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id} className="bg-[#191919] text-slate-200">
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-9">
                <label className="block text-[11px] font-medium text-[#8b92a0] mb-1">
                  Cor do livro
                </label>
                <div className="flex flex-wrap gap-1.5 py-1">
                  {DISCIPLINE_COLOR_OPTIONS.map((c) => {
                    const usedBy = hasUnusedColorForNew
                      ? findDisciplineUsingColor(c.id, activeDisciplines)
                      : undefined;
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
              <div className="sm:col-span-12 flex flex-wrap items-center gap-3 pt-2 border-t border-white/[0.06]">
                <label className="px-2.5 py-1 rounded-lg border border-white/[0.09] bg-[#141414] hover:bg-[#262626] text-[11px] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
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
                  className="flex-1 min-w-[200px] rounded-lg bg-[#141414] border border-white/[0.09] px-2.5 py-1 text-[11px] text-white focus:outline-none focus:border-blue-500"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newDiscHideTitle}
                    onChange={(e) => setNewDiscHideTitle(e.target.checked)}
                    className="rounded border-white/20 bg-[#141414] text-blue-600 focus:ring-0"
                  />
                  <span>Ocultar nome na capa</span>
                </label>
              </div>
            </div>
          )}
        </form>
      )}

      {/* ── SEÇÃO SEGREGADA: PONTOS FRACOS ── */}
      {benchSection === 'weak_points' ? (
        <StudyWeakPointsView
          disciplines={disciplines}
          selectedDiscipline={selectedDiscipline}
          activities={activities}
          onUpdateDiscipline={onUpdateDiscipline}
          onOpenDisciplineActivities={onOpenDisciplineActivities}
          onSelectDiscipline={(discId) => setSelectedDisciplineId(discId)}
        />
      ) : (
        <>
          {/* ── CARD CONFIGURAR DISCIPLINA (recolhido por padrão para focar em Disciplinas, Tópicos e Subtópicos) ── */}
          {(showConfigPanel || !selectedDiscipline) && configureDisciplineCard}

          {panelError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300 flex items-start justify-between gap-3">
              <span className="break-words">{panelError}</span>
              <button
                type="button"
                onClick={() => setPanelError(null)}
                className="text-rose-300/70 hover:text-white shrink-0"
                aria-label="Fechar erro"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {moveNotice && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2">
              <span>{moveNotice.text}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDisciplineId(moveNotice.targetDisciplineId);
                    setMoveNotice(null);
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-600/30 hover:bg-emerald-600/45 border border-emerald-500/40 text-[11px] font-medium text-emerald-100 transition-colors"
                >
                  Abrir {moveNotice.targetDisciplineName}
                </button>
                <button
                  type="button"
                  onClick={() => setMoveNotice(null)}
                  className="text-emerald-300/70 hover:text-white"
                  aria-label="Fechar aviso"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}

          {/* ── WORKSPACE PRINCIPAL: ESQUERDA (DISCIPLINAS) | DIREITA (TÓPICOS E SUBTÓPICOS) ── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Coluna esquerda (4 cols): Disciplinas */}
            <section className="lg:col-span-4 rounded-xl bg-[#202020] border border-white/[0.07] p-4 sm:p-5 flex flex-col gap-3 min-w-0">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
                <h3 className="text-sm font-medium text-[#eef0f4] flex items-center gap-2">
                  <Layers size={14} className="text-blue-400" />
                  <span>Disciplinas</span>
                </h3>
                <span className="text-xs text-[#8b92a0] tabular-nums">
                  {activeDisciplines.length}
                </span>
              </div>

              {activeDisciplines.length > 4 && (
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={disciplineSearch}
                    onChange={(e) => setDisciplineSearch(e.target.value)}
                    placeholder="Filtrar disciplina..."
                    className="w-full h-9 sm:h-8 rounded-lg bg-[#141414] border border-white/[0.08] pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  {disciplineSearch && (
                    <button
                      type="button"
                      onClick={() => setDisciplineSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                      aria-label="Limpar filtro de disciplinas"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )}

              {activeDisciplines.length === 0 ? (
                <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-xs text-[#8b92a0]">
                  Nenhuma disciplina cadastrada ainda.
                </div>
              ) : filteredDisciplines.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/[0.08] p-4 text-center text-xs text-[#8b92a0]">
                  Nenhuma disciplina encontrada para &quot;{disciplineSearch}&quot;.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[540px] overflow-y-auto custom-scrollbar pr-0.5">
                  {filteredDisciplines.map((disc) => {
                    const isSelected = disc.id === selectedDiscipline?.id;
                    const colorMeta = getDisciplineColorMeta(disc.color);
                    const dc = disciplineCountsMap.get(disc.id) ?? { topics: 0, subtopics: 0 };
                    return (
                      <button
                        key={disc.id}
                        type="button"
                        onClick={() => {
                          setSelectedDisciplineId(disc.id);
                          setTopicSearch('');
                          setStatsPopover(null);
                          statsAnchorElRef.current = null;
                        }}
                        className={`w-full min-h-[44px] sm:min-h-0 rounded-lg px-3 py-2.5 border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer text-left ${
                          isSelected
                            ? 'bg-[#2a2a2a] border-blue-500/45 text-white'
                            : 'bg-[#141414] border-white/[0.06] text-slate-300 hover:bg-[#1b1b1b] hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 flex-1">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                          <span className="truncate font-medium">{disc.name}</span>
                          {disc.code && (
                            <span className="text-[10.5px] text-[#8b92a0] uppercase shrink-0">
                              {disc.code}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-[#8b92a0] tabular-nums shrink-0 whitespace-nowrap">
                          {dc.topics} tóp.{dc.subtopics > 0 ? ` · ${dc.subtopics} sub.` : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Coluna direita (8 cols): Tópicos e Subtópicos amplos */}
            <section className="lg:col-span-8 rounded-xl bg-[#202020] border border-white/[0.07] p-4 sm:p-5 flex flex-col gap-3 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-white/[0.07]">
                <div className="min-w-0">
                  <h3 className="text-sm font-medium text-[#eef0f4] flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        selectedColorMeta?.dotCls ?? 'bg-emerald-400'
                      }`}
                    />
                    <span className="truncate">
                      {selectedDiscipline ? selectedDiscipline.name : 'Tópicos e Subtópicos'}
                    </span>
                    {selectedDiscipline?.code && (
                      <span className="text-[11px] text-[#8b92a0] uppercase font-normal shrink-0">
                        {selectedDiscipline.code}
                      </span>
                    )}
                  </h3>
                  {selectedDiscipline && (
                    <p className="text-[11.5px] text-[#8b92a0] mt-0.5 tabular-nums">
                      {selectedDisciplineTotals.topics}{' '}
                      {selectedDisciplineTotals.topics === 1 ? 'tópico' : 'tópicos'}
                      <span aria-hidden="true"> · </span>
                      {selectedDisciplineTotals.subtopics}{' '}
                      {selectedDisciplineTotals.subtopics === 1 ? 'subtópico' : 'subtópicos'}
                      {selectedDisciplineTotals.seconds > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          {formatDurationSeconds(selectedDisciplineTotals.seconds)} estudadas
                        </>
                      )}
                    </p>
                  )}
                </div>

                {selectedDiscipline && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowConfigPanel((v) => !v)}
                      className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        showConfigPanel
                          ? 'bg-blue-600/20 border-blue-500/45 text-blue-200'
                          : 'bg-[#141414] hover:bg-[#262626] border-white/[0.08] text-slate-300 hover:text-white'
                      }`}
                    >
                      <SlidersHorizontal size={12} />
                      <span>{showConfigPanel ? 'Ocultar ajustes' : 'Configurar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDisciplineActivities({ disciplineId: selectedDiscipline.id })
                      }
                      className="min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-lg bg-[#141414] hover:bg-[#262626] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                    >
                      <span>Atividades</span>
                      <ArrowUpRight size={12} />
                    </button>
                  </div>
                )}
              </div>

              {!selectedDiscipline ? (
                <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-xs text-[#8b92a0]">
                  Selecione uma disciplina para gerenciar tópicos e subtópicos.
                </div>
              ) : (
                <>
                  {/* Inclusão rápida de tópico */}
                  <form onSubmit={(e) => void handleAddSubject(e)} className="flex gap-2">
                    <input
                      type="text"
                      value={newSubjectInput}
                      onChange={(e) => setNewSubjectInput(e.target.value)}
                      placeholder={`Novo tópico em ${selectedDiscipline.name} (ex: Crase, Juros compostos)...`}
                      className="flex-1 min-w-0 h-10 sm:h-9 rounded-lg bg-[#141414] border border-white/[0.09] px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                    />
                    <button
                      type="submit"
                      disabled={subjectBusy || !newSubjectInput.trim()}
                      className="h-10 sm:h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Plus size={13} />
                      Incluir
                    </button>
                  </form>

                  {/* Busca e expandir/recolher subtópicos */}
                  {selectedTopicsAndWeakPoints.topicRows.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="relative flex-1 min-w-[180px] max-w-sm">
                        <Search
                          size={13}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={topicSearch}
                          onChange={(e) => setTopicSearch(e.target.value)}
                          placeholder="Buscar tópico ou subtópico..."
                          className="w-full h-9 sm:h-8 rounded-lg bg-[#141414] border border-white/[0.07] pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                        />
                        {topicSearch && (
                          <button
                            type="button"
                            onClick={() => setTopicSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                            aria-label="Limpar busca de tópicos"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>

                      {expandableTopicKeys.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (allTopicsExpanded) {
                              setExpandedTopics(new Set());
                            } else {
                              setExpandedTopics(new Set(expandableTopicKeys));
                            }
                          }}
                          className="min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-[#141414] hover:bg-[#1f1f1f] border border-white/[0.07] text-[11.5px] text-slate-300 hover:text-white whitespace-nowrap transition-colors"
                        >
                          {allTopicsExpanded ? 'Recolher subtópicos' : 'Expandir subtópicos'}
                        </button>
                      )}
                    </div>
                  )}

                  {selectedTopicsAndWeakPoints.topicRows.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-8 text-center text-xs text-[#8b92a0]">
                      Nenhum tópico cadastrado ainda para {selectedDiscipline.name}.
                    </div>
                  ) : filteredTopicRows.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/[0.08] p-6 text-center text-xs text-[#8b92a0]">
                      Nenhum tópico ou subtópico encontrado para &quot;{topicSearch}&quot;.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.05] rounded-lg bg-[#141414] border border-white/[0.07] max-h-[580px] overflow-y-auto custom-scrollbar">
                      {filteredTopicRows.map((topic) => {
                        const topicKey = topic.name.trim().toLowerCase();
                        const isExpanded =
                          expandedTopics.has(topicKey) ||
                          addingSubtopicFor === topic.name ||
                          Boolean(topicSearch.trim());
                        const otherParents = selectedTopicsAndWeakPoints.topicRows.filter(
                          (t) => t.name !== topic.name
                        );
                    const isTopicStatsOpen =
                      activeStatsKey === `topic:${selectedDiscipline.id}:${topicKey}`;
                    const isRenamingTopic =
                      renamingItem?.kind === 'topic' &&
                      renamingItem.oldName.trim().toLowerCase() === topicKey;
                    return (
                      <div key={topic.name} className="bg-transparent">
                        {isRenamingTopic ? (
                          <form
                            onSubmit={(e) => void handleCommitRename(e)}
                            className="flex items-center gap-1.5 px-3 py-2 bg-[#181b22] text-xs"
                          >
                            <input
                              type="text"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setRenamingItem(null);
                                  setRenameValue('');
                                }
                              }}
                              placeholder="Novo nome do tópico..."
                              autoFocus
                              disabled={subjectBusy}
                              className="flex-1 min-w-0 rounded bg-[#111318] border border-blue-500/50 px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-400"
                            />
                            <button
                              type="submit"
                              disabled={subjectBusy || !renameValue.trim()}
                              className="p-1.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white shrink-0"
                              title="Salvar novo nome"
                            >
                              <Check size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={subjectBusy}
                              onClick={() => {
                                setRenamingItem(null);
                                setRenameValue('');
                              }}
                              className="p-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-slate-400 hover:text-white shrink-0"
                              title="Cancelar"
                            >
                              <X size={12} />
                            </button>
                          </form>
                        ) : (
                        <div
                          className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors text-xs ${
                            isTopicStatsOpen ? 'bg-blue-500/10' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {topic.subtopics.length > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTopics((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(topicKey)) next.delete(topicKey);
                                    else next.add(topicKey);
                                    return next;
                                  })
                                }
                                className="p-0.5 text-slate-400 hover:text-white shrink-0"
                                title={isExpanded ? 'Recolher subtópicos' : 'Expandir subtópicos'}
                              >
                                {isExpanded ? (
                                  <ChevronDown size={13} />
                                ) : (
                                  <ChevronRight size={13} />
                                )}
                              </button>
                            ) : (
                              <span className="w-4 shrink-0" />
                            )}

                            <button
                              type="button"
                              data-stats-trigger="true"
                              onClick={(e) =>
                                toggleStatsPopover(
                                  {
                                    kind: 'topic',
                                    disciplineId: selectedDiscipline.id,
                                    name: topic.name,
                                  },
                                  e.currentTarget
                                )
                              }
                              className={`min-w-0 flex-1 text-left truncate transition-colors cursor-pointer inline-flex items-center gap-1.5 group ${
                                isTopicStatsOpen
                                  ? 'text-blue-300 font-medium'
                                  : 'text-slate-200 hover:text-blue-400'
                              }`}
                              title="Ver estatísticas deste tópico"
                            >
                              <span className="truncate">{topic.name}</span>
                              {topic.subtopics.length > 0 && (
                                <span className="text-[10.5px] text-sky-400/90 tabular-nums shrink-0">
                                  ({topic.subtopics.length} sub)
                                </span>
                              )}
                              <BarChart3
                                size={11}
                                className={`shrink-0 transition-opacity ${
                                  isTopicStatsOpen
                                    ? 'opacity-100 text-blue-300'
                                    : 'opacity-0 group-hover:opacity-70 text-blue-400'
                                }`}
                              />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {topic.totalSessions > 0 && (
                              <button
                                type="button"
                                data-stats-trigger="true"
                                onClick={(e) =>
                                  toggleStatsPopover(
                                    {
                                      kind: 'topic',
                                      disciplineId: selectedDiscipline.id,
                                      name: topic.name,
                                    },
                                    e.currentTarget
                                  )
                                }
                                className="text-[11px] text-emerald-300/90 hover:text-emerald-200 tabular-nums transition-colors cursor-pointer"
                                title="Ver estatísticas deste tópico"
                              >
                                {topic.totalSessions}x
                                {topic.totalSeconds > 0
                                  ? ` · ${Math.round(topic.totalSeconds / 60)}m`
                                  : ''}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setAddingSubtopicFor((prev) =>
                                  prev === topic.name ? null : topic.name
                                );
                                setNewSubtopicInput('');
                                setExpandedTopics((prev) => new Set(prev).add(topicKey));
                              }}
                              className="px-1.5 py-0.5 rounded bg-white/[0.04] hover:bg-sky-500/20 text-[10.5px] text-sky-300 transition-colors"
                              title="Adicionar subtópico dentro deste tópico"
                            >
                              + Sub
                            </button>
                            <button
                              type="button"
                              disabled={subjectBusy}
                              onClick={() => startRenamingTopic(topic.name)}
                              className="p-0.5 text-slate-400 hover:text-blue-300 transition-colors"
                              title="Renomear tópico"
                              aria-label={`Renomear tópico ${topic.name}`}
                            >
                              <Pencil size={12} />
                            </button>
                            {onMoveTopic &&
                              topic.saved &&
                              activeDisciplines.some((d) => d.id !== selectedDiscipline.id) && (
                                <button
                                  type="button"
                                  disabled={subjectBusy}
                                  onClick={() => {
                                    setRenamingItem(null);
                                    setDeletingItem(null);
                                    setGroupingTopicName(null);
                                    const isSame =
                                      movingItem?.kind === 'topic' &&
                                      movingItem.disciplineId === selectedDiscipline.id &&
                                      movingItem.name.trim().toLowerCase() === topicKey;
                                    if (isSame) {
                                      setMovingItem(null);
                                      setMoveTargetDiscId('');
                                    } else {
                                      setMovingItem({
                                        kind: 'topic',
                                        disciplineId: selectedDiscipline.id,
                                        name: topic.name,
                                      });
                                      setMoveTargetDiscId('');
                                    }
                                  }}
                                  className={`p-0.5 rounded transition-colors ${
                                    movingItem?.kind === 'topic' &&
                                    movingItem.disciplineId === selectedDiscipline.id &&
                                    movingItem.name.trim().toLowerCase() === topicKey
                                      ? 'text-violet-300 bg-violet-500/15'
                                      : 'text-slate-400 hover:text-violet-300'
                                  }`}
                                  title="Mudar disciplina deste tópico"
                                  aria-label={`Mudar disciplina de ${topic.name}`}
                                >
                                  <ArrowRightLeft size={12} />
                                </button>
                              )}
                            {topic.subtopics.length === 0 && otherParents.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setGroupingTopicName((prev) =>
                                    prev === topic.name ? null : topic.name
                                  )
                                }
                                className="p-0.5 text-slate-400 hover:text-amber-300 transition-colors"
                                title="Agrupar este tópico dentro de um tópico maior"
                              >
                                <FolderInput size={12} />
                              </button>
                            )}
                            {topic.saved ? (
                              deletingItem?.kind === 'topic' &&
                              deletingItem.disciplineId === selectedDiscipline.id &&
                              deletingItem.name.trim().toLowerCase() === topicKey ? (
                                <span className="inline-flex items-center gap-1 pl-1">
                                  <button
                                    type="button"
                                    disabled={subjectBusy}
                                    onClick={() => void handleRemoveSubject(topic.name)}
                                    className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-[10.5px] font-medium text-white whitespace-nowrap transition-colors"
                                    title="Confirmar exclusão do tópico e subtópicos"
                                  >
                                    Excluir
                                  </button>
                                  <button
                                    type="button"
                                    disabled={subjectBusy}
                                    onClick={() => setDeletingItem(null)}
                                    className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                                    title="Cancelar exclusão"
                                    aria-label="Cancelar exclusão"
                                  >
                                    <X size={12} />
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={subjectBusy}
                                  onClick={() => {
                                    setRenamingItem(null);
                                    setGroupingTopicName(null);
                                    setDeletingItem({
                                      kind: 'topic',
                                      disciplineId: selectedDiscipline.id,
                                      name: topic.name,
                                    });
                                  }}
                                  className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                                  title="Excluir tópico"
                                  aria-label={`Excluir tópico ${topic.name}`}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                disabled={subjectBusy}
                                onClick={() => void handleAddSubject(undefined, topic.name)}
                                className="text-[11px] font-medium text-blue-400 hover:text-blue-300 transition-colors"
                                title="Salvar como tópico fixo"
                              >
                                + Salvar
                              </button>
                            )}
                          </div>
                        </div>
                        )}

                        {/* Seletor para mudar disciplina do tópico */}
                        {movingItem?.kind === 'topic' &&
                          movingItem.disciplineId === selectedDiscipline.id &&
                          movingItem.name.trim().toLowerCase() === topicKey && (
                            <div className="px-8 pb-2.5 pt-1.5 flex flex-wrap items-center gap-2 bg-[#14131c] border-t border-violet-500/20">
                              <select
                                value={moveTargetDiscId}
                                onChange={(e) => setMoveTargetDiscId(e.target.value)}
                                disabled={subjectBusy}
                                className="flex-1 min-w-[180px] rounded bg-[#1b1926] border border-violet-500/35 px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                              >
                                <option value="">Mover tópico para qual disciplina?</option>
                                {activeDisciplines
                                  .filter((d) => d.id !== selectedDiscipline.id)
                                  .map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {d.name}
                                      {d.code ? ` (${d.code})` : ''}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={subjectBusy || !moveTargetDiscId}
                                onClick={() => void handleConfirmMoveTopic()}
                                className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-[11px] font-medium text-white transition-colors"
                              >
                                Mover
                              </button>
                              <button
                                type="button"
                                disabled={subjectBusy}
                                onClick={() => {
                                  setMovingItem(null);
                                  setMoveTargetDiscId('');
                                }}
                                className="text-[11px] text-slate-400 hover:text-white"
                              >
                                Cancelar
                              </button>
                            </div>
                          )}

                        {/* Seletor para agrupar tópico solto dentro de um tópico maior */}
                        {groupingTopicName === topic.name && otherParents.length > 0 && (
                          <div className="px-8 pb-2.5 pt-1 flex items-center gap-2 bg-[#111318]">
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  void handleGroupLooseTopicIntoParent(topic.name, e.target.value);
                                }
                              }}
                              className="flex-1 min-w-0 rounded bg-[#181b22] border border-amber-500/35 px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                            >
                              <option value="">Mover para dentro de qual tópico maior?</option>
                              {otherParents.map((p) => (
                                <option key={p.name} value={p.name}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => setGroupingTopicName(null)}
                              className="text-[11px] text-slate-400 hover:text-white"
                            >
                              Cancelar
                            </button>
                          </div>
                        )}

                        {/* Lista de subtópicos + input inline */}
                        {isExpanded && (
                          <div className="pl-7 pr-3 pb-2 space-y-1 bg-[#111318]/60 border-t border-white/[0.04]">
                            {topic.subtopics.map((sub) => {
                              const subLower = sub.name.trim().toLowerCase();
                              const isSubStatsOpen =
                                activeStatsKey ===
                                `sub:${selectedDiscipline.id}:${topicKey}:${subLower}`;
                              const isRenamingSub =
                                renamingItem?.kind === 'subtopic' &&
                                renamingItem.oldName.trim().toLowerCase() === subLower &&
                                (renamingItem.parentTopicName ?? '').trim().toLowerCase() === topicKey;
                              return isRenamingSub ? (
                                <form
                                  key={sub.name}
                                  onSubmit={(e) => void handleCommitRename(e)}
                                  className="flex items-center gap-1.5 py-1 text-[11.5px]"
                                >
                                  <span className="text-slate-600">↳</span>
                                  <input
                                    type="text"
                                    value={renameValue}
                                    onChange={(e) => setRenameValue(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') {
                                        setRenamingItem(null);
                                        setRenameValue('');
                                      }
                                    }}
                                    placeholder="Novo nome do subtópico..."
                                    autoFocus
                                    disabled={subjectBusy}
                                    className="flex-1 min-w-0 rounded bg-[#181b22] border border-sky-500/50 px-2 py-0.5 text-[11px] text-white focus:outline-none focus:border-sky-400"
                                  />
                                  <button
                                    type="submit"
                                    disabled={subjectBusy || !renameValue.trim()}
                                    className="p-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white shrink-0"
                                    title="Salvar novo nome"
                                  >
                                    <Check size={11} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={subjectBusy}
                                    onClick={() => {
                                      setRenamingItem(null);
                                      setRenameValue('');
                                    }}
                                    className="p-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-slate-400 hover:text-white shrink-0"
                                    title="Cancelar"
                                  >
                                    <X size={11} />
                                  </button>
                                </form>
                              ) : (
                              <div
                                key={sub.name}
                                className={`flex items-center justify-between gap-2 py-1 px-1.5 -mx-1.5 rounded text-[11.5px] transition-colors ${
                                  isSubStatsOpen ? 'bg-sky-500/12 text-sky-200' : 'text-slate-300'
                                }`}
                              >
                                <button
                                  type="button"
                                  data-stats-trigger="true"
                                  onClick={(e) =>
                                    toggleStatsPopover(
                                      {
                                        kind: 'subtopic',
                                        disciplineId: selectedDiscipline.id,
                                        parentTopicName: topic.name,
                                        name: sub.name,
                                      },
                                      e.currentTarget
                                    )
                                  }
                                  className={`min-w-0 flex-1 text-left truncate transition-colors flex items-center gap-1.5 cursor-pointer group ${
                                    isSubStatsOpen
                                      ? 'text-sky-300 font-medium'
                                      : 'hover:text-sky-300'
                                  }`}
                                  title="Ver estatísticas deste subtópico"
                                >
                                  <span className="text-slate-600">↳</span>
                                  <span className="truncate">{sub.name}</span>
                                  <BarChart3
                                    size={10}
                                    className={`shrink-0 transition-opacity ${
                                      isSubStatsOpen
                                        ? 'opacity-100 text-sky-300'
                                        : 'opacity-0 group-hover:opacity-70 text-sky-400'
                                    }`}
                                  />
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {sub.sessions > 0 && (
                                    <button
                                      type="button"
                                      data-stats-trigger="true"
                                      onClick={(e) =>
                                        toggleStatsPopover(
                                          {
                                            kind: 'subtopic',
                                            disciplineId: selectedDiscipline.id,
                                            parentTopicName: topic.name,
                                            name: sub.name,
                                          },
                                          e.currentTarget
                                        )
                                      }
                                      className="text-[10.5px] text-[#8b92a0] hover:text-sky-300 tabular-nums transition-colors cursor-pointer"
                                      title="Ver estatísticas deste subtópico"
                                    >
                                      {sub.sessions}x
                                      {sub.seconds > 0
                                        ? ` · ${Math.round(sub.seconds / 60)}m`
                                        : ''}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={subjectBusy}
                                    onClick={() => startRenamingSubtopic(topic.name, sub.name)}
                                    className="text-slate-500 hover:text-sky-300 transition-colors"
                                    title="Renomear subtópico"
                                    aria-label={`Renomear subtópico ${sub.name}`}
                                  >
                                    <Pencil size={10} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={subjectBusy}
                                    onClick={() =>
                                      void handleUngroupSubtopicToMain(topic.name, sub.name)
                                    }
                                    className="text-[10px] text-slate-500 hover:text-sky-300"
                                    title="Transformar em tópico principal"
                                  >
                                    ↑
                                  </button>
                                  {onMoveTopic &&
                                    activeDisciplines.some((d) => d.id !== selectedDiscipline.id) && (
                                      <button
                                        type="button"
                                        disabled={subjectBusy}
                                        onClick={() => {
                                          setRenamingItem(null);
                                          setDeletingItem(null);
                                          setGroupingTopicName(null);
                                          const isSame =
                                            movingItem?.kind === 'subtopic' &&
                                            movingItem.disciplineId === selectedDiscipline.id &&
                                            movingItem.name.trim().toLowerCase() === subLower &&
                                            (movingItem.parentTopicName ?? '')
                                              .trim()
                                              .toLowerCase() === topicKey;
                                          if (isSame) {
                                            setMovingItem(null);
                                            setMoveTargetDiscId('');
                                          } else {
                                            setMovingItem({
                                              kind: 'subtopic',
                                              disciplineId: selectedDiscipline.id,
                                              name: sub.name,
                                              parentTopicName: topic.name,
                                            });
                                            setMoveTargetDiscId('');
                                          }
                                        }}
                                        className={`p-0.5 rounded transition-colors ${
                                          movingItem?.kind === 'subtopic' &&
                                          movingItem.disciplineId === selectedDiscipline.id &&
                                          movingItem.name.trim().toLowerCase() === subLower &&
                                          (movingItem.parentTopicName ?? '')
                                            .trim()
                                            .toLowerCase() === topicKey
                                            ? 'text-violet-300 bg-violet-500/15'
                                            : 'text-slate-500 hover:text-violet-300'
                                        }`}
                                        title="Mover subtópico para outra disciplina"
                                        aria-label={`Mover subtópico ${sub.name} para outra disciplina`}
                                      >
                                        <ArrowRightLeft size={10} />
                                      </button>
                                    )}
                                  {deletingItem?.kind === 'subtopic' &&
                                  deletingItem.disciplineId === selectedDiscipline.id &&
                                  deletingItem.name.trim().toLowerCase() === subLower &&
                                  (deletingItem.parentTopicName ?? '').trim().toLowerCase() ===
                                    topicKey ? (
                                    <span className="inline-flex items-center gap-1 pl-0.5">
                                      <button
                                        type="button"
                                        disabled={subjectBusy}
                                        onClick={() =>
                                          void handleRemoveSubtopic(topic.name, sub.name)
                                        }
                                        className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-[10px] font-medium text-white whitespace-nowrap transition-colors"
                                        title="Confirmar exclusão do subtópico"
                                      >
                                        Excluir
                                      </button>
                                      <button
                                        type="button"
                                        disabled={subjectBusy}
                                        onClick={() => setDeletingItem(null)}
                                        className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                                        title="Cancelar exclusão"
                                        aria-label="Cancelar exclusão"
                                      >
                                        <X size={10} />
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={subjectBusy}
                                      onClick={() => {
                                        setRenamingItem(null);
                                        setGroupingTopicName(null);
                                        setDeletingItem({
                                          kind: 'subtopic',
                                          disciplineId: selectedDiscipline.id,
                                          name: sub.name,
                                          parentTopicName: topic.name,
                                        });
                                      }}
                                      className="p-0.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                                      title="Excluir subtópico"
                                      aria-label={`Excluir subtópico ${sub.name}`}
                                    >
                                      <Trash2 size={10} />
                                    </button>
                                  )}
                                </div>
                              </div>
                              );
                            })}

                            {movingItem?.kind === 'subtopic' &&
                              movingItem.disciplineId === selectedDiscipline.id &&
                              (movingItem.parentTopicName ?? '').trim().toLowerCase() ===
                                topicKey && (
                                <div className="mt-1 px-2 py-1.5 rounded flex flex-wrap items-center gap-2 bg-[#14131c] border border-violet-500/25">
                                  <span className="text-[10.5px] text-violet-200 truncate">
                                    Mover &quot;{movingItem.name}&quot;:
                                  </span>
                                  <select
                                    value={moveTargetDiscId}
                                    onChange={(e) => setMoveTargetDiscId(e.target.value)}
                                    disabled={subjectBusy}
                                    className="flex-1 min-w-[150px] rounded bg-[#1b1926] border border-violet-500/35 px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none"
                                  >
                                    <option value="">Escolha a disciplina...</option>
                                    {activeDisciplines
                                      .filter((d) => d.id !== selectedDiscipline.id)
                                      .map((d) => (
                                        <option key={d.id} value={d.id}>
                                          {d.name}
                                          {d.code ? ` (${d.code})` : ''}
                                        </option>
                                      ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={subjectBusy || !moveTargetDiscId}
                                    onClick={() => void handleConfirmMoveTopic()}
                                    className="px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-[10.5px] font-medium text-white transition-colors"
                                  >
                                    Mover
                                  </button>
                                  <button
                                    type="button"
                                    disabled={subjectBusy}
                                    onClick={() => {
                                      setMovingItem(null);
                                      setMoveTargetDiscId('');
                                    }}
                                    className="text-[10.5px] text-slate-400 hover:text-white"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              )}

                            {addingSubtopicFor === topic.name && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void handleAddSubtopic(topic.name);
                                }}
                                className="flex items-center gap-1.5 pt-1"
                              >
                                <input
                                  type="text"
                                  value={newSubtopicInput}
                                  onChange={(e) => setNewSubtopicInput(e.target.value)}
                                  placeholder={`Novo subtópico em "${topic.name}"...`}
                                  autoFocus
                                  className="flex-1 min-w-0 rounded bg-[#181b22] border border-sky-500/35 px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={subjectBusy || !newSubtopicInput.trim()}
                                  className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-[11px] text-white"
                                >
                                  OK
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>
        </>
      )}

      {/* ── TOOLTIP / CARD FLUTUANTE DE ESTATÍSTICAS (DISCIPLINA / TÓPICO / SUBTÓPICO) ── */}
      {statsPopover &&
        activeItemStats &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const width = Math.min(340, Math.max(260, vw - 24));
            const estHeight = Math.min(statsPopoverHeight || 420, vh - 24);
            const { anchor } = statsPopover;

            let left: number;
            let top: number;
            if (anchor.right + 12 + width <= vw - 12) {
              left = anchor.right + 12;
              top = anchor.top - 12;
            } else if (anchor.left - 12 - width >= 12) {
              left = anchor.left - 12 - width;
              top = anchor.top - 12;
            } else {
              left = Math.min(Math.max(12, anchor.left), Math.max(12, vw - width - 12));
              const spaceBelow = vh - anchor.bottom - 12;
              const spaceAbove = anchor.top - 12;
              if (spaceBelow >= estHeight || spaceBelow >= spaceAbove) {
                top = anchor.bottom + 8;
              } else {
                top = Math.max(12, anchor.top - estHeight - 8);
              }
            }

            if (top + estHeight > vh - 12) {
              top = Math.max(12, vh - estHeight - 12);
            }
            if (top < 12) top = 12;

            const accuracyPct =
              activeItemStats.questionsTotal > 0
                ? Math.round(
                    (activeItemStats.questionsCorrect / activeItemStats.questionsTotal) * 100
                  )
                : null;

            const totalBlockSessions = Math.max(
              1,
              STUDY_BLOCK_OPTIONS.reduce(
                (sum, opt) => sum + activeItemStats.blockCounts[opt.id].count,
                0
              )
            );
            const hasAnyBlock = STUDY_BLOCK_OPTIONS.some(
              (opt) => activeItemStats.blockCounts[opt.id].count > 0
            );

            return (
              <div
                ref={statsPopoverRef}
                role="dialog"
                aria-label={`Estatísticas de ${activeItemStats.title}`}
                style={{
                  position: 'fixed',
                  top: `${Math.round(top)}px`,
                  left: `${Math.round(left)}px`,
                  width: `${width}px`,
                }}
                className="z-[130] max-h-[calc(100vh-24px)] overflow-y-auto custom-scrollbar rounded-xl bg-[#18191e] border border-white/[0.12] shadow-2xl p-4 space-y-3.5 text-slate-200 font-sans"
              >
                {/* Cabeçalho */}
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${activeItemStats.colorDotCls}`}
                      />
                      <h4 className="text-[13.5px] font-medium text-white truncate">
                        {activeItemStats.title}
                      </h4>
                    </div>
                    <p className="text-[11px] text-[#8b92a0] truncate pl-3.5">
                      {activeItemStats.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStatsPopover(null)}
                    aria-label="Fechar estatísticas"
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.07] shrink-0 transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>

                {/* Grade principal de métricas */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-[#121317] border border-white/[0.06] px-2.5 py-2 space-y-0.5">
                    <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
                      <CheckCircle2 size={10} className="text-emerald-400" />
                      Sessões
                    </span>
                    <p className="text-[15px] font-semibold text-white tabular-nums leading-tight">
                      {activeItemStats.completedSessions}
                      {activeItemStats.plannedCount > 0 && (
                        <span className="ml-1.5 text-[11px] font-normal text-amber-300">
                          +{activeItemStats.plannedCount} prog.
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#121317] border border-white/[0.06] px-2.5 py-2 space-y-0.5">
                    <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
                      <Clock size={10} className="text-sky-400" />
                      Tempo total
                    </span>
                    <p className="text-[15px] font-semibold text-white tabular-nums leading-tight">
                      {activeItemStats.totalSeconds > 0
                        ? formatDurationSeconds(activeItemStats.totalSeconds)
                        : '—'}
                    </p>
                    {activeItemStats.avgSeconds > 0 && activeItemStats.completedSessions > 1 && (
                      <p className="text-[10px] text-slate-400 tabular-nums">
                        Média {formatDurationSeconds(activeItemStats.avgSeconds)}/sessão
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg bg-[#121317] border border-white/[0.06] px-2.5 py-2 space-y-0.5">
                    <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
                      <CalendarClock size={10} className="text-slate-400" />
                      Último estudo
                    </span>
                    <p className="text-[12.5px] font-medium text-slate-200 tabular-nums leading-tight">
                      {activeItemStats.lastActualDate
                        ? formatDateBrShort(activeItemStats.lastActualDate)
                        : 'Nunca'}
                    </p>
                    {activeItemStats.lastActualDate && (
                      <p className="text-[10px] text-slate-400">
                        {formatRelativeDayLabel(activeItemStats.lastActualDate, todayKey)}
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg bg-[#121317] border border-white/[0.06] px-2.5 py-2 space-y-0.5">
                    <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500">
                      <Target size={10} className="text-amber-400" />
                      {activeItemStats.avgFocus !== null ? 'Foco médio' : 'Próxima'}
                    </span>
                    {activeItemStats.avgFocus !== null ? (
                      <p className="text-[13.5px] font-semibold text-white tabular-nums leading-tight">
                        {activeItemStats.avgFocus}/5
                      </p>
                    ) : (
                      <p className="text-[12.5px] font-medium text-slate-200 tabular-nums leading-tight">
                        {activeItemStats.nextPlannedDate
                          ? formatDateBrShort(activeItemStats.nextPlannedDate)
                          : '—'}
                      </p>
                    )}
                    {activeItemStats.avgFocus !== null && activeItemStats.nextPlannedDate && (
                      <p className="text-[10px] text-amber-300/90 tabular-nums">
                        Próx: {formatDateBrShort(activeItemStats.nextPlannedDate)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progresso de subtópicos/tópicos filhos */}
                {activeItemStats.childrenSummary && (
                  <div className="rounded-lg bg-[#121317] border border-white/[0.06] px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">
                        {activeItemStats.childrenSummary.label}
                      </span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {activeItemStats.childrenSummary.studied}/
                        {activeItemStats.childrenSummary.total}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className="h-full bg-sky-400/90 transition-all"
                        style={{
                          width: `${Math.round(
                            (activeItemStats.childrenSummary.studied /
                              Math.max(1, activeItemStats.childrenSummary.total)) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Desempenho em questões */}
                <div className="rounded-lg bg-[#121317] border border-white/[0.06] px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Questões registradas</span>
                    {activeItemStats.questionsTotal > 0 ? (
                      <span className="font-mono tabular-nums text-slate-200">
                        <span className="text-emerald-300">
                          {activeItemStats.questionsCorrect}✓
                        </span>{' '}
                        <span className="text-rose-300">{activeItemStats.questionsWrong}✕</span>{' '}
                        <span className="text-slate-400">({accuracyPct}%)</span>
                      </span>
                    ) : (
                      <span className="text-slate-500">Sem registros</span>
                    )}
                  </div>
                  {accuracyPct !== null && (
                    <div className="h-1.5 rounded-full bg-rose-500/30 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400/90 transition-all"
                        style={{ width: `${accuracyPct}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Distribuição por bloco */}
                {hasAnyBlock && (
                  <div className="space-y-1.5">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                      Distribuição por bloco
                    </span>
                    <div className="space-y-1.5">
                      {STUDY_BLOCK_OPTIONS.filter(
                        (opt) => activeItemStats.blockCounts[opt.id].count > 0
                      ).map((opt) => {
                        const bc = activeItemStats.blockCounts[opt.id];
                        const pct = Math.max(8, Math.round((bc.count / totalBlockSessions) * 100));
                        const barCls =
                          opt.id === 'revisao'
                            ? 'bg-amber-400/90'
                            : opt.id === 'estudo'
                            ? 'bg-sky-400/90'
                            : opt.id === 'questoes'
                            ? 'bg-indigo-400/90'
                            : 'bg-orange-400/90';
                        const blockMeta = getStudyBlockMeta(opt.id);
                        return (
                          <div
                            key={opt.id}
                            className="grid grid-cols-[72px_1fr_auto] items-center gap-2 text-[11px]"
                          >
                            <span className="text-slate-300 truncate">{blockMeta.label}</span>
                            <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barCls}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="font-mono text-[10.5px] text-slate-400 tabular-nums whitespace-nowrap">
                              {bc.count}x
                              {bc.seconds > 0 ? ` · ${Math.round(bc.seconds / 60)}m` : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Pontos fracos relacionados */}
                {activeItemStats.weakPoints.length > 0 && (
                  <div className="space-y-1">
                    <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-amber-300/80">
                      <AlertTriangle size={10} />
                      Pontos fracos registrados
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeItemStats.weakPoints.map((wp) => (
                        <span
                          key={wp.name}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-[10.5px] text-amber-200"
                        >
                          <span>{wp.name}</span>
                          {wp.count > 1 && (
                            <span className="font-mono text-amber-300/90">{wp.count}x</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Ação opcional para abrir atividades */}
                <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2">
                  <span className="text-[10.5px] text-slate-500">
                    {activeItemStats.completedSessions === 0 &&
                    activeItemStats.plannedCount === 0
                      ? 'Nenhuma atividade registrada ainda.'
                      : `${
                          activeItemStats.completedSessions + activeItemStats.plannedCount
                        } registro(s) no histórico`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const targetDiscId = activeItemStats.disciplineId;
                      const targetHint = activeItemStats.subjectHint;
                      setStatsPopover(null);
                      onOpenDisciplineActivities({
                        disciplineId: targetDiscId,
                        subjectHint: targetHint,
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-blue-600/25 border border-white/[0.09] hover:border-blue-500/40 text-[11px] font-medium text-slate-200 hover:text-blue-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>Ver atividades</span>
                    <ArrowUpRight size={12} />
                  </button>
                </div>
              </div>
            );
          })(),
          document.body
        )}
    </div>
  );
}
