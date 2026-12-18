'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  FolderInput,
  ImagePlus,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  BOOK_COVER_STYLE_OPTIONS,
  DISCIPLINE_COLOR_OPTIONS,
  findDisciplineUsingColor,
  formatDurationSeconds,
  getActivityTopics,
  getActivityWeakPoints,
  getDisciplineColorMeta,
  getDisciplineSubtopics,
  getNextAvailableDisciplineColor,
  normalizeTopicNames,
  type StudyActivityRecord,
  type StudyBookCoverStyle,
  type StudyDiscipline,
} from '@/types/studyPlanner';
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
  onImportBankDisciplines?: () => Promise<number>;
  onOpenDisciplineActivities: (opts: { disciplineId?: string; subjectHint?: string }) => void;
}

export default function StudyBenchWorkspace({
  disciplines,
  activities,
  onCreateDiscipline,
  onUpdateDiscipline,
  onDeleteDiscipline,
  onImportBankDisciplines,
  onOpenDisciplineActivities,
}: StudyBenchWorkspaceProps) {
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string | null>(null);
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

  // Gestão de Tópicos, Subtópicos e Pontos Fracos da disciplina selecionada
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(() => new Set());
  const [addingSubtopicFor, setAddingSubtopicFor] = useState<string | null>(null);
  const [newSubtopicInput, setNewSubtopicInput] = useState('');
  const [groupingTopicName, setGroupingTopicName] = useState<string | null>(null);
  const [newWeakPointInput, setNewWeakPointInput] = useState('');
  const [weakPointBusy, setWeakPointBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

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
    setPanelError(null);
    setSubjectBusy(true);
    try {
      const next = (selectedDiscipline.subjects ?? []).filter((s) => s !== subjectToRemove);
      const nextMap = { ...(selectedDiscipline.subtopicsByTopic ?? {}) };
      delete nextMap[subjectToRemove.trim().toLowerCase()];
      await onUpdateDiscipline(selectedDiscipline.id, {
        subjects: next,
        subtopicsByTopic: nextMap,
      });
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao remover tópico.');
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
    setPanelError(null);
    setSubjectBusy(true);
    try {
      const parentKey = parentTopicName.trim().toLowerCase();
      const currentSubs = getDisciplineSubtopics(selectedDiscipline, parentTopicName);
      const nextSubs = currentSubs.filter(
        (s) => s.trim().toLowerCase() !== subtopicToRemove.trim().toLowerCase()
      );
      const nextMap = { ...(selectedDiscipline.subtopicsByTopic ?? {}) };
      if (nextSubs.length > 0) {
        nextMap[parentKey] = nextSubs;
      } else {
        delete nextMap[parentKey];
      }
      await onUpdateDiscipline(selectedDiscipline.id, { subtopicsByTopic: nextMap });
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Erro ao remover subtópico.');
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

  // Lista de tópicos, subtópicos agrupados (com acompanhamento real agregado) e pontos fracos
  const selectedTopicsAndWeakPoints = useMemo(() => {
    if (!selectedDiscipline) return { topicRows: [], weakPointCounts: new Map<string, number>() };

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
    const weakPointCounts = new Map<string, number>();

    for (const act of activities) {
      if (act.disciplineId !== selectedDiscipline.id) continue;

      for (const wp of getActivityWeakPoints(act)) {
        const key = wp.trim().toLowerCase();
        if (!key) continue;
        weakPointCounts.set(key, (weakPointCounts.get(key) || 0) + 1);
      }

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
        const dur = item.durationSeconds > 0 ? item.durationSeconds : items.length === 1 ? act.durationSeconds || 0 : 0;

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

    return { topicRows, weakPointCounts };
  }, [selectedDiscipline, activities]);

  const selectedColorMeta = selectedDiscipline
    ? getDisciplineColorMeta(selectedDiscipline.color)
    : null;

  // Card à direita da bancada 3D: Configurar identidade e capa da disciplina selecionada
  const configureDisciplineCard = (
    <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 flex flex-col justify-between h-full min-h-[390px] sm:min-h-[430px] gap-4">
      {!selectedDiscipline ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-6 text-center gap-2">
          <SlidersHorizontal size={18} className="text-slate-500" />
          <p className="text-xs font-medium text-slate-300">Nenhuma disciplina selecionada</p>
          <p className="text-xs text-slate-500 max-w-xs">
            Cadastre uma disciplina para personalizar capa, cor única, tópicos e pontos fracos.
          </p>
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
      {/* ── CARD SUPERIOR: CABEÇALHO & AÇÕES DA BANCADA ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen size={15} className="text-blue-400 shrink-0" />
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
            <h2 className="text-sm font-medium text-[#eef0f4]">Bancada de Disciplinas</h2>
            <span className="text-xs text-[#8b92a0] tabular-nums">
              {activeDisciplines.length}{' '}
              {activeDisciplines.length === 1 ? 'disciplina ativa' : 'disciplinas ativas'}
            </span>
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
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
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
              className="px-3 py-1.5 rounded-lg border border-white/[0.09] bg-[#141414] hover:bg-[#262626] disabled:opacity-50 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Layers size={13} />
              <span>{importingBank ? 'Importando...' : 'Importar do banco'}</span>
            </button>
          )}

          {archivedDisciplines.length > 0 && (
            <button
              type="button"
              onClick={() => setShowArchivedList((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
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
            className="px-3 py-1.5 rounded-lg border border-white/[0.09] bg-[#141414] hover:bg-[#262626] text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
          >
            <span>Atividades</span>
            <ArrowUpRight size={13} />
          </button>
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

      {/* ── LINHA 1 DO DASHBOARD: BANCADA 3D + CARD CONFIGURAR DISCIPLINA ── */}
      <StudyDesk3DCarousel
        disciplines={activeDisciplines}
        selectedDisciplineId={selectedDiscipline?.id ?? null}
        onSelectDiscipline={(id) => setSelectedDisciplineId(id)}
        cycleCurrentDisciplineId={null}
        rightPanel={configureDisciplineCard}
        emptyStateActions={
          <div className="flex flex-wrap items-center justify-center gap-2">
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
        }
      />

      {panelError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {panelError}
        </div>
      )}

      {/* ── LINHA 2 DO DASHBOARD: CARDS INDEPENDENTES PARA DISCIPLINAS, TÓPICOS E PONTOS FRACOS ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* CARD 1: Lista rápida de Disciplinas */}
        <section className="lg:col-span-4 rounded-xl bg-[#202020] border border-white/[0.07] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
            <h3 className="text-sm font-medium text-[#eef0f4] flex items-center gap-2">
              <Layers size={14} className="text-blue-400" />
              <span>Disciplinas</span>
            </h3>
            <span className="text-xs text-[#8b92a0] tabular-nums">{activeDisciplines.length}</span>
          </div>

          {activeDisciplines.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-xs text-[#8b92a0]">
              Nenhuma disciplina cadastrada ainda.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto custom-scrollbar pr-0.5">
              {activeDisciplines.map((disc) => {
                const isSelected = disc.id === selectedDiscipline?.id;
                const colorMeta = getDisciplineColorMeta(disc.color);
                const topicCount = (disc.subjects ?? []).length;
                return (
                  <button
                    key={disc.id}
                    type="button"
                    onClick={() => setSelectedDisciplineId(disc.id)}
                    className={`w-full text-left rounded-lg px-3 py-2 border text-xs flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-[#2a2a2a] border-blue-500/45 text-white'
                        : 'bg-[#141414] border-white/[0.06] text-slate-300 hover:bg-[#1b1b1b] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotCls}`} />
                      <span className="truncate font-medium">{disc.name}</span>
                      {disc.code && (
                        <span className="text-[10px] text-[#8b92a0] uppercase shrink-0">
                          {disc.code}
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-[#8b92a0] tabular-nums shrink-0">
                      {topicCount} {topicCount === 1 ? 'tópico' : 'tópicos'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* CARD 2: Tópicos e Assuntos da Disciplina Selecionada */}
        <section className="lg:col-span-4 rounded-xl bg-[#202020] border border-white/[0.07] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
            <h3 className="text-sm font-medium text-[#eef0f4] flex items-center gap-2">
              <Tag size={14} className="text-emerald-400" />
              <span>Tópicos e Assuntos</span>
            </h3>
            <span className="text-xs text-[#8b92a0] tabular-nums">
              {selectedTopicsAndWeakPoints.topicRows.length}
            </span>
          </div>

          {!selectedDiscipline ? (
            <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-xs text-[#8b92a0]">
              Selecione uma disciplina para configurar os tópicos.
            </div>
          ) : (
            <>
              <form onSubmit={(e) => void handleAddSubject(e)} className="flex gap-2">
                <input
                  type="text"
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  placeholder="Novo tópico (ex: Crase, Juros)..."
                  className="flex-1 min-w-0 rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                />
                <button
                  type="submit"
                  disabled={subjectBusy || !newSubjectInput.trim()}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus size={13} />
                  Incluir
                </button>
              </form>

              {selectedTopicsAndWeakPoints.topicRows.length === 0 ? (
                <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-xs text-[#8b92a0]">
                  Nenhum tópico cadastrado ainda para {selectedDiscipline.name}.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.05] rounded-lg bg-[#141414] border border-white/[0.07] max-h-72 overflow-y-auto custom-scrollbar">
                  {selectedTopicsAndWeakPoints.topicRows.map((topic) => {
                    const topicKey = topic.name.trim().toLowerCase();
                    const isExpanded =
                      expandedTopics.has(topicKey) || addingSubtopicFor === topic.name;
                    const otherParents = selectedTopicsAndWeakPoints.topicRows.filter(
                      (t) => t.name !== topic.name
                    );
                    return (
                      <div key={topic.name} className="bg-transparent">
                        <div className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-white/[0.03] transition-colors text-xs">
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
                              onClick={() =>
                                onOpenDisciplineActivities({
                                  disciplineId: selectedDiscipline.id,
                                  subjectHint: topic.name,
                                })
                              }
                              className="min-w-0 flex-1 text-left truncate text-slate-200 hover:text-blue-400 transition-colors"
                              title="Abrir atividades deste tópico"
                            >
                              <span>{topic.name}</span>
                              {topic.subtopics.length > 0 && (
                                <span className="ml-1.5 text-[10.5px] text-sky-400/90 tabular-nums">
                                  ({topic.subtopics.length} sub)
                                </span>
                              )}
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {topic.totalSessions > 0 && (
                              <span
                                className="text-[11px] text-emerald-300/90 tabular-nums"
                                title={
                                  topic.totalSeconds > 0
                                    ? `Total acumulado: ${formatDurationSeconds(topic.totalSeconds)}`
                                    : undefined
                                }
                              >
                                {topic.totalSessions}x
                                {topic.totalSeconds > 0
                                  ? ` · ${Math.round(topic.totalSeconds / 60)}m`
                                  : ''}
                              </span>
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
                              <button
                                type="button"
                                disabled={subjectBusy}
                                onClick={() => void handleRemoveSubject(topic.name)}
                                className="p-0.5 text-slate-500 hover:text-rose-400 transition-colors"
                                title="Remover tópico"
                              >
                                <X size={13} />
                              </button>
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
                            {topic.subtopics.map((sub) => (
                              <div
                                key={sub.name}
                                className="flex items-center justify-between gap-2 py-1 text-[11.5px] text-slate-300"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenDisciplineActivities({
                                      disciplineId: selectedDiscipline.id,
                                      subjectHint: sub.name,
                                    })
                                  }
                                  className="min-w-0 flex-1 text-left truncate hover:text-sky-300 transition-colors flex items-center gap-1.5"
                                  title="Abrir atividades deste subtópico"
                                >
                                  <span className="text-slate-600">↳</span>
                                  <span className="truncate">{sub.name}</span>
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {sub.sessions > 0 && (
                                    <span className="text-[10.5px] text-[#8b92a0] tabular-nums">
                                      {sub.sessions}x
                                      {sub.seconds > 0
                                        ? ` · ${Math.round(sub.seconds / 60)}m`
                                        : ''}
                                    </span>
                                  )}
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
                                  <button
                                    type="button"
                                    disabled={subjectBusy}
                                    onClick={() => void handleRemoveSubtopic(topic.name, sub.name)}
                                    className="text-slate-500 hover:text-rose-400"
                                    title="Remover subtópico"
                                  >
                                    <X size={11} />
                                  </button>
                                </div>
                              </div>
                            ))}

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

        {/* CARD 3: Pontos Fracos da Disciplina Selecionada */}
        <section className="lg:col-span-4 rounded-xl bg-[#202020] border border-white/[0.07] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
            <h3 className="text-sm font-medium text-[#eef0f4] flex items-center gap-2">
              <AlertTriangle size={14} className="text-amber-400" />
              <span>Pontos Fracos</span>
            </h3>
            <span className="text-xs text-[#8b92a0] tabular-nums">
              {selectedDiscipline ? (selectedDiscipline.weakPoints ?? []).length : 0}
            </span>
          </div>

          {!selectedDiscipline ? (
            <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-xs text-[#8b92a0]">
              Selecione uma disciplina para configurar os pontos fracos.
            </div>
          ) : (
            <>
              <form onSubmit={(e) => void handleAddWeakPoint(e)} className="flex gap-2">
                <input
                  type="text"
                  value={newWeakPointInput}
                  onChange={(e) => setNewWeakPointInput(e.target.value)}
                  placeholder="Ex: Regra de sinais, Crase..."
                  className="flex-1 min-w-0 rounded-lg bg-[#141414] border border-white/[0.09] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                />
                <button
                  type="submit"
                  disabled={weakPointBusy || !newWeakPointInput.trim()}
                  className="px-3 py-1.5 rounded-lg bg-[#2a2a2a] hover:bg-[#343434] disabled:opacity-40 border border-white/[0.09] text-xs font-medium text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus size={13} />
                  Incluir
                </button>
              </form>

              {(selectedDiscipline.weakPoints ?? []).length === 0 ? (
                <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] p-5 text-center text-xs text-[#8b92a0]">
                  Nenhum ponto fraco salvo para {selectedDiscipline.name}.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 content-start max-h-60 overflow-y-auto custom-scrollbar">
                  {(selectedDiscipline.weakPoints ?? []).map((wp) => {
                    const count =
                      selectedTopicsAndWeakPoints.weakPointCounts.get(wp.trim().toLowerCase()) ??
                      0;
                    return (
                      <div
                        key={wp}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#141414] border border-white/[0.08] text-xs text-slate-200"
                      >
                        <span>{wp}</span>
                        {count > 0 && (
                          <span className="text-[11px] text-amber-300/90 tabular-nums">
                            {count}x
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={weakPointBusy}
                          onClick={() => void handleRemoveWeakPoint(wp)}
                          className="text-slate-500 hover:text-rose-400 transition-colors"
                          title="Remover ponto fraco"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
