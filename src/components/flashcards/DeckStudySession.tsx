'use client';

import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Flame,
  Sparkles,
  Shuffle,
  ArrowLeftRight,
  Lightbulb,
  Volume2,
  VolumeX,
  Timer,
  Layers,
  Grid2X2,
  HelpCircle,
  Trophy,
  Clock,
  Tag,
  Check,
  AlertTriangle,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import {
  DOMINIO_OPTIONS,
  type FlashcardDominio,
  type FlashcardMemoryState,
  type FlashcardMemorySummary,
  type LiveSessionState,
} from '@/types/flashcardMemory';
import {
  applyAppearanceResponse,
  buildMemorySummary,
  buildSessionFinalSummary,
  createInitialMemoryState,
  createLiveSessionState,
} from '@/lib/flashcardMemoryEngine';
import {
  CardHistoryMetrics,
  DeckRecord,
  EXTRA_CLASSIFICATION_PRESETS,
  FlashcardRecord,
  ReviewStatus,
} from '@/types/flashcardTree';
import { FlashcardRichRenderer } from './FlashcardRichRenderer';
import {
  getExtraClassificationMeta,
  normalizeClassifications,
} from '@/lib/flashcardTreeEngine';
import Flashcard3D from './Flashcard3D';
import NeuralDeckPod, { DeckPulseState, NeuralBucketKey } from './NeuralDeckPod';
import NeuralSynapseOverlay, { SynapseTransferEvent } from './NeuralSynapseOverlay';
import {
  playCardFlipSound,
  playCardRetrySound,
  playCardSuccessSound,
  playCardVictorySound,
  playSynapseTransmitSound,
} from '@/lib/flashcardAudio';
import RecrutaPerformanceStage, {
  computeClampedAnchorCenter,
} from './RecrutaPerformanceReaction';
import FlashcardTowerDefense from './towerDefense/FlashcardTowerDefense';

export interface StudyQueueItem {
  card: FlashcardRecord;
  deckPath: string;
  deckName: string;
  metrics?: CardHistoryMetrics;
}

export type StudyGameMode = 'classic' | 'quiz' | 'match' | 'defense';

interface DeckStudySessionProps {
  title: string;
  items: StudyQueueItem[];
  allDecks: DeckRecord[];
  allFlashcards?: FlashcardRecord[];
  initialMemorySummaries?: Record<string, FlashcardMemorySummary>;
  initialMode?: StudyGameMode;
  onRecordReview: (
    cardId: string,
    reviewStatus: ReviewStatus,
    confidence: number,
    dominio?: FlashcardDominio
  ) => Promise<void>;
  onUpdateCardClassifications?: (
    cardId: string,
    classifications: string[]
  ) => Promise<void>;
  onExit: () => void;
}

interface MatchTile {
  uid: string;
  cardId: string;
  side: 'front' | 'back';
  text: string;
}

const DOMINIO_TO_LEGACY: Record<
  FlashcardDominio,
  { status: ReviewStatus; confidence: number; xp: number; isPositive: boolean }
> = {
  ERREI: { status: 'learning', confidence: 1, xp: 5, isPositive: false },
  BRANCO: { status: 'learning', confidence: 1, xp: 5, isPositive: false },
  ESFORCO: { status: 'reviewing', confidence: 2, xp: 12, isPositive: true },
  TRANQUILO: { status: 'reviewing', confidence: 3, xp: 18, isPositive: true },
  DOMINADO: { status: 'mastered', confidence: 4, xp: 25, isPositive: true },
};

function makeSessionUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `v2_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildInitialV2Session(
  sourceItems: StudyQueueItem[],
  initialMemorySummaries?: Record<string, FlashcardMemorySummary>
): {
  live: LiveSessionState;
  cardStates: Record<string, FlashcardMemoryState>;
} {
  const cardStates: Record<string, FlashcardMemoryState> = {};
  const summaries = sourceItems.map((it) => {
    const existing = initialMemorySummaries?.[it.card.id];
    const base = createInitialMemoryState(it.card.id);
    const st: FlashcardMemoryState = existing
      ? {
          ...base,
          dominio_atual: existing.dominio_atual,
          estado_memoria: existing.estado_memoria,
          estado_grave: existing.estado_grave,
          grave_desde: existing.grave_desde,
          grave_motivo: existing.grave_motivo,
          grave_recuperacoes: existing.grave_recuperacoes,
          grave_resolvido_em: existing.grave_resolvido_em,
          ultima_revisao_valida: existing.ultima_revisao_valida,
          total_revisoes_validas: existing.total_revisoes_validas,
          total_erros: existing.total_erros,
          total_brancos: existing.total_brancos,
          total_esforco: existing.total_esforco,
          total_tranquilo: existing.total_tranquilo,
          total_dominado: existing.total_dominado,
          ativo: existing.ativo,
        }
      : base;
    cardStates[it.card.id] = st;
    return existing ?? buildMemorySummary(st);
  });
  const live = createLiveSessionState({
    sessionId: makeSessionUuid(),
    userId: 'local-session',
    tipoSessao: 'mistura',
    selectedCards: summaries,
    config: {
      deckId: null,
      includeSubdecks: true,
      includeUnassessed: true,
      limit: null,
    },
    makeUuid: makeSessionUuid,
  });
  return { live, cardStates };
}

function shuffleArray<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function buildHintPreview(answerText: string): string {
  const trimmed = answerText.trim();
  if (!trimmed) return 'Sem dica disponível.';
  const words = trimmed.split(/\s+/);
  if (words.length >= 4) {
    const take = Math.max(2, Math.ceil(words.length * 0.35));
    return `${words.slice(0, take).join(' ')} ...`;
  }
  const charCount = Math.max(2, Math.ceil(trimmed.length * 0.4));
  return `${trimmed.slice(0, charCount)}...`;
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildMatchTiles(batch: StudyQueueItem[], swapped: boolean): MatchTile[] {
  const rawTiles: MatchTile[] = [];
  for (const item of batch) {
    const frontTxt = swapped ? item.card.back : item.card.front;
    const backTxt = swapped ? item.card.front : item.card.back;
    rawTiles.push({
      uid: `${item.card.id}-front`,
      cardId: item.card.id,
      side: 'front',
      text: frontTxt,
    });
    rawTiles.push({
      uid: `${item.card.id}-back`,
      cardId: item.card.id,
      side: 'back',
      text: backTxt,
    });
  }
  return shuffleArray(rawTiles);
}

function buildQuizChoices(
  currentItem: StudyQueueItem | undefined,
  queue: StudyQueueItem[],
  allFlashcards: FlashcardRecord[],
  swapped: boolean
): { text: string; isCorrect: boolean }[] {
  if (!currentItem) return [];
  const targetAnswer = (swapped ? currentItem.card.front : currentItem.card.back).trim();
  const distractorPool: string[] = [];
  const seen = new Set<string>([targetAnswer.toLowerCase()]);

  for (const qItem of queue) {
    const candidate = (swapped ? qItem.card.front : qItem.card.back).trim();
    if (candidate && !seen.has(candidate.toLowerCase())) {
      seen.add(candidate.toLowerCase());
      distractorPool.push(candidate);
    }
  }
  for (const c of allFlashcards) {
    const candidate = (swapped ? c.front : c.back).trim();
    if (candidate && !seen.has(candidate.toLowerCase())) {
      seen.add(candidate.toLowerCase());
      distractorPool.push(candidate);
    }
  }

  const chosenDistractors = shuffleArray(distractorPool).slice(0, 3);
  const options = [
    { text: targetAnswer, isCorrect: true },
    ...chosenDistractors.map((d) => ({ text: d, isCorrect: false })),
  ];
  return shuffleArray(options);
}

export default function DeckStudySession({
  title,
  items,
  allFlashcards = [],
  initialMemorySummaries,
  initialMode = 'classic',
  onRecordReview,
  onUpdateCardClassifications,
  onExit,
}: DeckStudySessionProps) {
  const [queue, setQueue] = useState<StudyQueueItem[]>(() => items);
  const [mode, setMode] = useState<StudyGameMode>(initialMode);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dealDir, setDealDir] = useState<'next' | 'prev'>('next');
  const [isFlipped, setIsFlipped] = useState(false);
  const [showClue, setShowClue] = useState(false);
  const [swapped, setSwapped] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);

  // Game HUD stats
  const [xp, setXp] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [xpPopup, setXpPopup] = useState<{ id: number; amount: number } | null>(null);
  const [ratedCounts, setRatedCounts] = useState<Record<number, number>>({});
  const [hardCardIds, setHardCardIds] = useState<string[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Motor v2.0 (Baralho Vivo + Gravidade + Feedbacks)
  const [v2Session, setV2Session] = useState<{
    live: LiveSessionState;
    cardStates: Record<string, FlashcardMemoryState>;
  }>(() => buildInitialV2Session(items, initialMemorySummaries));
  const [v2Feedback, setV2Feedback] = useState<{
    message: string;
    isOfficial: boolean;
    graveTriggered: boolean;
    graveReason: string | null;
  } | null>(null);

  // Estado local instantâneo de Vistos Passados / Acertos / Erros / Tags Extras
  const [metricsDeltaMap, setMetricsDeltaMap] = useState<
    Record<string, { right: number; wrong: number }>
  >({});
  const [tagsOverrideMap, setTagsOverrideMap] = useState<Record<string, string[]>>({});
  const [savingTagId, setSavingTagId] = useState<string | null>(null);

  // Baralhos Neurais (Faltam / Acertaram / Erraram) + Rede Sináptica
  const [rightCardIds, setRightCardIds] = useState<string[]>([]);
  const [wrongCardIds, setWrongCardIds] = useState<string[]>([]);
  const [matchTaintedIds, setMatchTaintedIds] = useState<Set<string>>(() => new Set());
  const [pulseState, setPulseState] = useState<DeckPulseState | null>(null);
  const [synapseEvent, setSynapseEvent] = useState<SynapseTransferEvent | null>(null);
  const [exitFly, setExitFly] = useState<'right' | 'wrong' | null>(null);

  // Mascote Recruta — reação animada nos 5 botões de desempenho
  const [selectedRecruta, setSelectedRecruta] = useState<{
    level: FlashcardDominio;
    seq: number;
  } | null>(null);
  const [pressedDominio, setPressedDominio] = useState<{
    level: FlashcardDominio;
    seq: number;
  } | null>(null);
  const [recrutaAnchorPx, setRecrutaAnchorPx] = useState<number | null>(null);
  const recrutaSeqRef = useRef(0);
  const ratingWrapRef = useRef<HTMLDivElement | null>(null);
  const ratingScrollerRef = useRef<HTMLDivElement | null>(null);
  const ratingBtnRefs = useRef<Partial<Record<FlashcardDominio, HTMLButtonElement | null>>>({});

  const updateRecrutaAnchor = useCallback((level: FlashcardDominio) => {
    const pos = computeClampedAnchorCenter(
      ratingWrapRef.current,
      ratingBtnRefs.current[level] ?? null,
      68
    );
    setRecrutaAnchorPx(pos);
  }, []);

  useEffect(() => {
    if (!selectedRecruta) return;
    const sync = () => updateRecrutaAnchor(selectedRecruta.level);
    sync();
    const scroller = ratingScrollerRef.current;
    window.addEventListener('resize', sync);
    scroller?.addEventListener('scroll', sync, { passive: true });
    return () => {
      window.removeEventListener('resize', sync);
      scroller?.removeEventListener('scroll', sync);
    };
  }, [selectedRecruta, updateRecrutaAnchor]);

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const [leftPortEl, setLeftPortEl] = useState<HTMLSpanElement | null>(null);
  const [rightWinPortEl, setRightWinPortEl] = useState<HTMLSpanElement | null>(null);
  const [rightErrPortEl, setRightErrPortEl] = useState<HTMLSpanElement | null>(null);
  const [centerLeftPortEl, setCenterLeftPortEl] = useState<HTMLSpanElement | null>(null);
  const [centerRightPortEl, setCenterRightPortEl] = useState<HTMLSpanElement | null>(null);

  const registerPortRef = useCallback(
    (bucket: NeuralBucketKey, el: HTMLSpanElement | null) => {
      if (bucket === 'pending') {
        setLeftPortEl((prev) => (prev === el ? prev : el));
      } else if (bucket === 'right') {
        setRightWinPortEl((prev) => (prev === el ? prev : el));
      } else {
        setRightErrPortEl((prev) => (prev === el ? prev : el));
      }
    },
    []
  );

  // Quiz mode state
  const [quizSeed, setQuizSeed] = useState(0);
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);

  // Match mode state (batches of 6 pairs)
  const [matchBatchStart, setMatchBatchStart] = useState(0);
  const [matchTiles, setMatchTiles] = useState<MatchTile[]>(() =>
    buildMatchTiles(items.slice(0, 6), false)
  );
  const [selectedTileUid, setSelectedTileUid] = useState<string | null>(null);
  const [matchedCardIds, setMatchedCardIds] = useState<Set<string>>(() => new Set());
  const [mismatchPair, setMismatchPair] = useState<[string, string] | null>(null);
  const [matchMistakes, setMatchMistakes] = useState(0);

  const xpSeqRef = useRef(0);
  const pulseSeqRef = useRef(0);
  const synapseSeqRef = useRef(0);
  const currentItem = queue[currentIndex];
  const remainingCount = Math.max(0, queue.length - currentIndex - 1);

  const triggerDeckPulse = useCallback((bucket: NeuralBucketKey) => {
    pulseSeqRef.current += 1;
    const pulseId = pulseSeqRef.current;
    setPulseState({ id: pulseId, bucket });
    setTimeout(() => {
      setPulseState((prev) => (prev?.id === pulseId ? null : prev));
    }, 450);
  }, []);

  const fireSynapse = useCallback(
    (kind: 'draw' | 'right' | 'wrong') => {
      synapseSeqRef.current += 1;
      const evId = synapseSeqRef.current;
      setSynapseEvent({ id: evId, kind });
      playSynapseTransmitSound(kind, soundEnabled);
      setTimeout(() => {
        setSynapseEvent((prev) => (prev?.id === evId ? null : prev));
      }, 480);
    },
    [soundEnabled]
  );

  const recordBucketOutcome = useCallback(
    (cardId: string, outcome: 'right' | 'wrong') => {
      setMetricsDeltaMap((prev) => {
        const cur = prev[cardId] ?? { right: 0, wrong: 0 };
        return {
          ...prev,
          [cardId]: {
            right: cur.right + (outcome === 'right' ? 1 : 0),
            wrong: cur.wrong + (outcome === 'wrong' ? 1 : 0),
          },
        };
      });

      if (outcome === 'right') {
        setWrongCardIds((prev) => prev.filter((id) => id !== cardId));
        setRightCardIds((prev) =>
          prev.includes(cardId) ? prev : [...prev, cardId]
        );
        triggerDeckPulse('right');
        fireSynapse('right');
      } else {
        setRightCardIds((prev) => prev.filter((id) => id !== cardId));
        setWrongCardIds((prev) =>
          prev.includes(cardId) ? prev : [...prev, cardId]
        );
        triggerDeckPulse('wrong');
        fireSynapse('wrong');
      }
    },
    [fireSynapse, triggerDeckPulse]
  );

  const handleToggleQuickTag = useCallback(
    async (tagId: string) => {
      if (!currentItem || !onUpdateCardClassifications || savingTagId) return;
      const cardId = currentItem.card.id;
      const baseTags =
        tagsOverrideMap[cardId] ??
        normalizeClassifications(currentItem.card.classifications);
      const nextTags = baseTags.includes(tagId)
        ? baseTags.filter((t) => t !== tagId)
        : [...baseTags, tagId];

      setSavingTagId(tagId);
      setTagsOverrideMap((prev) => ({ ...prev, [cardId]: nextTags }));
      try {
        await onUpdateCardClassifications(cardId, nextTags);
      } finally {
        setSavingTagId(null);
      }
    },
    [currentItem, onUpdateCardClassifications, savingTagId, tagsOverrideMap]
  );

  const queueById = useMemo(
    () => new Map(queue.map((item) => [item.card.id, item])),
    [queue]
  );

  const rightItems = useMemo(
    () =>
      rightCardIds
        .map((id) => queueById.get(id))
        .filter((item): item is StudyQueueItem => Boolean(item)),
    [queueById, rightCardIds]
  );

  const wrongItems = useMemo(
    () =>
      wrongCardIds
        .map((id) => queueById.get(id))
        .filter((item): item is StudyQueueItem => Boolean(item)),
    [queueById, wrongCardIds]
  );

  const pendingItems = useMemo(() => {
    const done = new Set([...rightCardIds, ...wrongCardIds]);
    return queue.filter((item) => !done.has(item.card.id));
  }, [queue, rightCardIds, wrongCardIds]);

  // Cronômetro suave (atualizado apenas dentro de setInterval callback)
  useEffect(() => {
    if (isCompleted) return;
    const interval = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isCompleted]);

  const awardXp = useCallback((baseXp: number, nextCombo: number) => {
    const comboBonus = nextCombo > 1 ? Math.min(nextCombo - 1, 5) * 4 : 0;
    const total = baseXp + comboBonus;
    xpSeqRef.current += 1;
    setXp((prev) => prev + total);
    setXpPopup({ id: xpSeqRef.current, amount: total });
  }, []);

  const quizChoices = useMemo(
    () => {
      void quizSeed;
      return buildQuizChoices(currentItem, queue, allFlashcards, swapped);
    },
    [currentItem, queue, allFlashcards, swapped, quizSeed]
  );

  const activeFront = currentItem
    ? swapped
      ? currentItem.card.back
      : currentItem.card.front
    : '';
  const activeBack = currentItem
    ? swapped
      ? currentItem.card.front
      : currentItem.card.back
    : '';

  const resetMatchBatch = useCallback(
    (sourceQueue: StudyQueueItem[], startIdx: number, nextSwapped: boolean) => {
      const batch = sourceQueue.slice(startIdx, startIdx + 6);
      setMatchBatchStart(startIdx);
      setMatchTiles(buildMatchTiles(batch, nextSwapped));
      setSelectedTileUid(null);
      setMatchedCardIds(new Set());
      setMismatchPair(null);
    },
    []
  );

  const handleSwitchMode = useCallback(
    (nextMode: StudyGameMode) => {
      setMode(nextMode);
      setIsFlipped(false);
      setShowClue(false);
      setSelectedQuizIdx(null);
      if (nextMode === 'match') {
        resetMatchBatch(queue, 0, swapped);
      } else if (nextMode === 'quiz') {
        setQuizSeed((s) => s + 1);
      }
    },
    [queue, resetMatchBatch, swapped]
  );

  const handleFlip = useCallback(
    (next: boolean) => {
      if (isSaving) return;
      playCardFlipSound(soundEnabled);
      setIsFlipped(next);
    },
    [isSaving, soundEnabled]
  );

  const goToPrev = useCallback(() => {
    if (isSaving || currentIndex === 0) return;
    playCardFlipSound(soundEnabled);
    setDealDir('prev');
    setCurrentIndex((prev) => prev - 1);
    setIsFlipped(false);
    setShowClue(false);
    setSelectedQuizIdx(null);
  }, [currentIndex, isSaving, soundEnabled]);

  const goToNext = useCallback(() => {
    if (isSaving || currentIndex >= queue.length - 1) return;
    playCardFlipSound(soundEnabled);
    triggerDeckPulse('pending');
    fireSynapse('draw');
    setDealDir('next');
    setCurrentIndex((prev) => prev + 1);
    setIsFlipped(false);
    setShowClue(false);
    setSelectedQuizIdx(null);
  }, [currentIndex, fireSynapse, isSaving, queue.length, soundEnabled, triggerDeckPulse]);

  const handleShuffleQueue = useCallback(() => {
    if (isSaving) return;
    const shuffled = shuffleArray(queue);
    setQueue(shuffled);
    setCurrentIndex(0);
    setDealDir('next');
    setIsFlipped(false);
    setShowClue(false);
    setSelectedQuizIdx(null);
    setQuizSeed((s) => s + 1);
    if (mode === 'match') {
      resetMatchBatch(shuffled, 0, swapped);
    }
    triggerDeckPulse('pending');
    fireSynapse('draw');
    playCardFlipSound(soundEnabled);
  }, [fireSynapse, isSaving, mode, queue, resetMatchBatch, soundEnabled, swapped, triggerDeckPulse]);

  const handleToggleSwap = useCallback(() => {
    if (isSaving) return;
    const nextSwapped = !swapped;
    setSwapped(nextSwapped);
    setIsFlipped(false);
    setShowClue(false);
    setSelectedQuizIdx(null);
    setQuizSeed((s) => s + 1);
    if (mode === 'match') {
      resetMatchBatch(queue, matchBatchStart, nextSwapped);
    }
    playCardFlipSound(soundEnabled);
  }, [isSaving, matchBatchStart, mode, queue, resetMatchBatch, soundEnabled, swapped]);

  const handleRateDominio = useCallback(
    async (dominio: FlashcardDominio) => {
      if (isSaving || !currentItem) return;
      recrutaSeqRef.current += 1;
      const nextSeq = recrutaSeqRef.current;
      setPressedDominio({ level: dominio, seq: nextSeq });
      setSelectedRecruta({ level: dominio, seq: nextSeq });
      updateRecrutaAnchor(dominio);
      setIsSaving(true);
      const legacy = DOMINIO_TO_LEGACY[dominio];

      setRatedCounts((prev) => ({
        ...prev,
        [legacy.confidence]: (prev[legacy.confidence] ?? 0) + 1,
      }));

      // Executa transição no motor v2.0 (Baralho Vivo + Gravidade)
      const pendingApp = v2Session.live.appearances
        .filter((a) => a.status === 'PENDENTE' && a.card_id === currentItem.card.id)
        .sort((a, b) => a.ordem_fila - b.ordem_fila)[0];

      let nextV2 = v2Session;
      let isOfficialAnswer = true;

      if (pendingApp) {
        const res = applyAppearanceResponse({
          live: v2Session.live,
          cardStates: v2Session.cardStates,
          appearanceId: pendingApp.id,
          resposta: dominio,
          makeUuid: makeSessionUuid,
        });
        nextV2 = { live: res.live, cardStates: res.cardStates };
        setV2Session(nextV2);
        if (res.live.lastFeedback) {
          isOfficialAnswer = res.live.lastFeedback.isOfficial;
          setV2Feedback({
            message: res.live.lastFeedback.message,
            isOfficial: res.live.lastFeedback.isOfficial,
            graveTriggered: res.live.lastFeedback.graveTriggered,
            graveReason: res.live.lastFeedback.graveReason,
          });
        }
      }

      if (!legacy.isPositive) {
        setCombo(0);
        setExitFly('wrong');
        setHardCardIds((prev) =>
          prev.includes(currentItem.card.id) ? prev : [...prev, currentItem.card.id]
        );
        recordBucketOutcome(currentItem.card.id, 'wrong');
        awardXp(legacy.xp, 0);
        playCardRetrySound(soundEnabled);
      } else {
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setBestCombo((b) => Math.max(b, nextCombo));
        setExitFly('right');
        recordBucketOutcome(currentItem.card.id, 'right');
        awardXp(legacy.xp, nextCombo);
        playCardSuccessSound(nextCombo, soundEnabled);
      }

      // Somente a primeira resposta oficial atualiza estatísticas oficiais no backend
      if (isOfficialAnswer) {
        try {
          await onRecordReview(
            currentItem.card.id,
            legacy.status,
            legacy.confidence,
            dominio
          );
        } catch (err) {
          console.error('Erro ao registrar revisão:', err);
        }
      }

      // Atualiza fila dinâmica com eventuais reaparições (DUPLICADA / REVISITA / GRAVE_REFORCO)
      const pendingQueueItems = nextV2.live.appearances
        .filter((a) => a.status === 'PENDENTE')
        .sort((a, b) => a.ordem_fila - b.ordem_fila)
        .map((a) => queueById.get(a.card_id))
        .filter((it): it is StudyQueueItem => Boolean(it));

      setTimeout(() => {
        setExitFly(null);
        setIsFlipped(false);
        setShowClue(false);
        setSelectedQuizIdx(null);

        if (pendingQueueItems.length > 0) {
          const donePrefix = queue.slice(0, currentIndex + 1);
          setQueue([...donePrefix, ...pendingQueueItems]);
          setDealDir('next');
          setCurrentIndex(currentIndex + 1);
          triggerDeckPulse('pending');
          fireSynapse('draw');
        } else if (currentIndex < queue.length - 1) {
          setDealDir('next');
          setCurrentIndex((prev) => prev + 1);
          triggerDeckPulse('pending');
          fireSynapse('draw');
        } else {
          playCardVictorySound(soundEnabled);
          setIsCompleted(true);
        }
        setIsSaving(false);
      }, 280);
    },
    [
      awardXp,
      combo,
      currentIndex,
      currentItem,
      fireSynapse,
      isSaving,
      onRecordReview,
      queue,
      queueById,
      recordBucketOutcome,
      soundEnabled,
      triggerDeckPulse,
      updateRecrutaAnchor,
      v2Session,
    ]
  );

  // ── Quiz Selection Handler ──
  const handleSelectQuizOption = useCallback(
    async (idx: number) => {
      if (isSaving || selectedQuizIdx !== null || !currentItem) return;
      const picked = quizChoices[idx];
      if (!picked) return;

      setSelectedQuizIdx(idx);
      setIsFlipped(true);
      setIsSaving(true);

      if (picked.isCorrect) {
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setBestCombo((b) => Math.max(b, nextCombo));
        setRatedCounts((prev) => ({ ...prev, 3: (prev[3] ?? 0) + 1 }));
        recordBucketOutcome(currentItem.card.id, 'right');
        awardXp(20, nextCombo);
        playCardSuccessSound(nextCombo, soundEnabled);
        try {
          await onRecordReview(currentItem.card.id, 'reviewing', 3, 'TRANQUILO');
        } catch {
          // silent fallback
        }
      } else {
        setCombo(0);
        setHardCardIds((prev) =>
          prev.includes(currentItem.card.id) ? prev : [...prev, currentItem.card.id]
        );
        setRatedCounts((prev) => ({ ...prev, 1: (prev[1] ?? 0) + 1 }));
        recordBucketOutcome(currentItem.card.id, 'wrong');
        awardXp(5, 0);
        playCardRetrySound(soundEnabled);
        try {
          await onRecordReview(currentItem.card.id, 'learning', 1, 'ERREI');
        } catch {
          // silent fallback
        }
      }

      setTimeout(() => {
        setIsSaving(false);
      }, 260);
    },
    [
      awardXp,
      combo,
      currentItem,
      isSaving,
      onRecordReview,
      quizChoices,
      recordBucketOutcome,
      selectedQuizIdx,
      soundEnabled,
    ]
  );

  // ── Match Tile Selection Handler ──
  const currentMatchBatch = useMemo(
    () => queue.slice(matchBatchStart, matchBatchStart + 6),
    [matchBatchStart, queue]
  );

  const handleClickMatchTile = useCallback(
    (tile: MatchTile) => {
      if (mismatchPair || matchedCardIds.has(tile.cardId)) return;

      if (!selectedTileUid) {
        setSelectedTileUid(tile.uid);
        playCardFlipSound(soundEnabled);
        return;
      }

      if (selectedTileUid === tile.uid) {
        setSelectedTileUid(null);
        return;
      }

      const firstTile = matchTiles.find((t) => t.uid === selectedTileUid);
      if (!firstTile) {
        setSelectedTileUid(tile.uid);
        return;
      }

      // Se clicou no mesmo lado (ex: duas perguntas), troca a seleção
      if (firstTile.side === tile.side) {
        setSelectedTileUid(tile.uid);
        playCardFlipSound(soundEnabled);
        return;
      }

      // Par correto!
      if (firstTile.cardId === tile.cardId) {
        const nextMatched = new Set(matchedCardIds);
        nextMatched.add(tile.cardId);
        setMatchedCardIds(nextMatched);
        setSelectedTileUid(null);

        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setBestCombo((b) => Math.max(b, nextCombo));
        setRatedCounts((prev) => ({ ...prev, 3: (prev[3] ?? 0) + 1 }));
        const hadMistake = matchTaintedIds.has(tile.cardId);
        recordBucketOutcome(tile.cardId, hadMistake ? 'wrong' : 'right');
        awardXp(22, nextCombo);
        playCardSuccessSound(nextCombo, soundEnabled);

        void onRecordReview(
          tile.cardId,
          hadMistake ? 'learning' : 'reviewing',
          hadMistake ? 1 : 3,
          hadMistake ? 'ERREI' : 'TRANQUILO'
        ).catch(() => {});

        // Concluiu o bloco atual de pares?
        if (nextMatched.size >= currentMatchBatch.length) {
          const nextBatchStart = matchBatchStart + 6;
          setTimeout(() => {
            if (nextBatchStart < queue.length) {
              resetMatchBatch(queue, nextBatchStart, swapped);
            } else {
              playCardVictorySound(soundEnabled);
              setIsCompleted(true);
            }
          }, 520);
        }
      } else {
        // Par errado
        setCombo(0);
        setMatchMistakes((m) => m + 1);
        setMatchTaintedIds((prev) => {
          const next = new Set(prev);
          next.add(firstTile.cardId);
          next.add(tile.cardId);
          return next;
        });
        setMismatchPair([firstTile.uid, tile.uid]);
        setSelectedTileUid(null);
        triggerDeckPulse('wrong');
        fireSynapse('wrong');
        playCardRetrySound(soundEnabled);
        setTimeout(() => {
          setMismatchPair(null);
        }, 480);
      }
    },
    [
      awardXp,
      combo,
      currentMatchBatch.length,
      fireSynapse,
      matchBatchStart,
      matchTaintedIds,
      matchTiles,
      matchedCardIds,
      mismatchPair,
      onRecordReview,
      queue,
      recordBucketOutcome,
      resetMatchBatch,
      selectedTileUid,
      soundEnabled,
      swapped,
      triggerDeckPulse,
    ]
  );

  // Atalhos de teclado
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isCompleted) return;
      if (e.key === 'Escape') {
        onExit();
        return;
      }
      if (mode === 'classic') {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          handleFlip(!isFlipped);
        } else if (e.key === 'ArrowLeft') {
          goToPrev();
        } else if (e.key === 'ArrowRight') {
          goToNext();
        } else if (e.key.toLowerCase() === 'h' && !isFlipped) {
          setShowClue(true);
        } else if (isFlipped && ['1', '2', '3', '4', '5'].includes(e.key)) {
          const opt = DOMINIO_OPTIONS.find((o) => o.shortcut === e.key);
          if (opt) void handleRateDominio(opt.id);
        }
      } else if (mode === 'quiz') {
        if (selectedQuizIdx !== null && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) {
          e.preventDefault();
          if (currentIndex < queue.length - 1) {
            goToNext();
          } else {
            playCardVictorySound(soundEnabled);
            setIsCompleted(true);
          }
        } else if (selectedQuizIdx === null && ['1', '2', '3', '4'].includes(e.key)) {
          const idx = Number(e.key) - 1;
          if (quizChoices[idx]) void handleSelectQuizOption(idx);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentIndex,
    goToNext,
    goToPrev,
    handleFlip,
    handleRateDominio,
    handleSelectQuizOption,
    isCompleted,
    isFlipped,
    mode,
    onExit,
    queue.length,
    quizChoices,
    selectedQuizIdx,
    soundEnabled,
  ]);

  const restartSession = useCallback(
    (customItems?: StudyQueueItem[]) => {
      const nextQueue = customItems ?? items;
      setQueue(nextQueue);
      setCurrentIndex(0);
      setDealDir('next');
      setIsFlipped(false);
      setShowClue(false);
      setIsCompleted(false);
      setXp(0);
      setCombo(0);
      setBestCombo(0);
      setRatedCounts({});
      setHardCardIds([]);
      setRightCardIds([]);
      setWrongCardIds([]);
      setMatchTaintedIds(new Set());
      setPulseState(null);
      setSynapseEvent(null);
      setExitFly(null);
      setElapsedSeconds(0);
      setV2Session(buildInitialV2Session(nextQueue, initialMemorySummaries));
      setV2Feedback(null);
      setSelectedQuizIdx(null);
      setQuizSeed((s) => s + 1);
      setMatchMistakes(0);
      setSelectedRecruta(null);
      setPressedDominio(null);
      setRecrutaAnchorPx(null);
      if (mode === 'match') {
        resetMatchBatch(nextQueue, 0, swapped);
      }
    },
    [initialMemorySummaries, items, mode, resetMatchBatch, swapped]
  );

  const handleFocusCard = useCallback(
    (cardId: string) => {
      if (isSaving || mode === 'match') return;
      const idx = queue.findIndex((item) => item.card.id === cardId);
      if (idx < 0 || idx === currentIndex) return;
      triggerDeckPulse('pending');
      fireSynapse('draw');
      setDealDir(idx > currentIndex ? 'next' : 'prev');
      setCurrentIndex(idx);
      setIsFlipped(false);
      setShowClue(false);
      setSelectedQuizIdx(null);
      playCardFlipSound(soundEnabled);
    },
    [currentIndex, fireSynapse, isSaving, mode, queue, soundEnabled, triggerDeckPulse]
  );

  const handleReplayWrong = useCallback(() => {
    if (wrongItems.length === 0) return;
    const snapshotWrong = [...wrongItems];
    if (mode === 'match' && snapshotWrong.length < 2) {
      setMode('classic');
    }
    restartSession(snapshotWrong);
  }, [mode, restartSession, wrongItems]);

  // ── MODO TOWER DEFENSE PIXEL ART ──
  if (mode === 'defense') {
    return (
      <FlashcardTowerDefense
        title={title}
        items={items}
        onRecordReview={onRecordReview}
        onExit={() => {
          if (initialMode === 'defense') onExit();
          else setMode('classic');
        }}
      />
    );
  }

  // ── TELA DE VITÓRIA / RESUMO DA RODADA ──
  if (isCompleted || !currentItem) {
    const totalRated = Object.values(ratedCounts).reduce((a, b) => a + b, 0);
    const positiveRatings = (ratedCounts[2] ?? 0) + (ratedCounts[3] ?? 0) + (ratedCounts[4] ?? 0);
    const accuracy =
      mode === 'match'
        ? Math.max(0, Math.round((queue.length / Math.max(1, queue.length + matchMistakes)) * 100))
        : totalRated > 0
        ? Math.round((positiveRatings / totalRated) * 100)
        : 100;

    const hardQueue =
      wrongItems.length > 0
        ? wrongItems
        : items.filter((it) => hardCardIds.includes(it.card.id));

    const v2Summary = mode === 'classic' ? buildSessionFinalSummary(v2Session.live) : null;

    return (
      <div className="fixed inset-0 z-[110] bg-[#191919] text-slate-100 flex flex-col items-center justify-center p-5 text-center overflow-y-auto">
        <div className="w-full max-w-xl rounded-2xl bg-[#202020] border border-white/[0.08] p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center mx-auto text-blue-400">
              <Trophy className="w-6 h-6" />
            </div>
            <h2 className="text-lg sm:text-xl font-medium text-white">Rodada concluída</h2>
            <p className="text-xs sm:text-sm text-slate-400 font-light">
              {v2Summary
                ? `${v2Summary.originalCardsTotal} ${
                    v2Summary.originalCardsTotal === 1 ? 'card original' : 'cards originais'
                  } · ${v2Summary.reinforcementAnsweredCount} reaparições de reforço em `
                : `${queue.length} ${
                    queue.length === 1 ? 'flashcard estudado' : 'flashcards estudados'
                  } em `}
              <span className="text-slate-200">{title}</span>
            </p>
          </div>

          {/* Métricas do jogo */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-[#181818] border border-white/[0.06] px-3 py-2.5">
              <div className="text-[10.5px] text-slate-400">XP ganho</div>
              <div className="text-base font-medium text-blue-400 tabular-nums mt-0.5">
                +{xp}
              </div>
            </div>
            <div className="rounded-xl bg-[#181818] border border-white/[0.06] px-3 py-2.5">
              <div className="text-[10.5px] text-slate-400">Recuperação oficial</div>
              <div className="text-base font-medium text-emerald-400 tabular-nums mt-0.5">
                {v2Summary?.officialRecoveryRatePct !== null &&
                v2Summary?.officialRecoveryRatePct !== undefined
                  ? `${v2Summary.officialRecoveryRatePct}%`
                  : `${accuracy}%`}
              </div>
            </div>
            <div className="rounded-xl bg-[#181818] border border-white/[0.06] px-3 py-2.5">
              <div className="text-[10.5px] text-slate-400">Melhor combo</div>
              <div className="text-base font-medium text-amber-400 tabular-nums mt-0.5">
                {bestCombo}x
              </div>
            </div>
            <div className="rounded-xl bg-[#181818] border border-white/[0.06] px-3 py-2.5">
              <div className="text-[10.5px] text-slate-400">Tempo</div>
              <div className="text-base font-mono text-slate-200 tabular-nums mt-0.5">
                {formatClock(elapsedSeconds)}
              </div>
            </div>
          </div>

          {/* Resumo v2.0: Desempenho Oficial separado de Reforço na Sessão */}
          {v2Summary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left text-xs">
              <div className="rounded-xl bg-[#181818] border border-white/[0.06] p-3 space-y-1.5">
                <div className="text-[10.5px] uppercase tracking-wider text-emerald-300/90 font-medium">
                  Desempenho Oficial (1ª resposta)
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-300">
                  <span>Errei: {v2Summary.officialCounts.ERREI}</span>
                  <span>Branco: {v2Summary.officialCounts.BRANCO}</span>
                  <span>Esforço: {v2Summary.officialCounts.ESFORCO}</span>
                  <span>Tranquilo: {v2Summary.officialCounts.TRANQUILO}</span>
                  <span>Dominado: {v2Summary.officialCounts.DOMINADO}</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#181818] border border-white/[0.06] p-3 space-y-1.5">
                <div className="text-[10.5px] uppercase tracking-wider text-amber-300/90 font-medium">
                  Reforço na Sessão (Reaparições)
                </div>
                <div className="space-y-0.5 text-[11px] text-slate-300">
                  <div>Reaparições respondidas: {v2Summary.reinforcementAnsweredCount}</div>
                  <div>Cards com retorno: {v2Summary.cardsNeedingReinforcementCount}</div>
                  <div className={v2Summary.cardsTriggeringGravityCount > 0 ? 'text-rose-300' : ''}>
                    Atingiram gravidade: {v2Summary.cardsTriggeringGravityCount}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Ações pós-rodada */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            {hardQueue.length > 0 && (
              <button
                type="button"
                onClick={() => restartSession(hardQueue)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Treinar errados ({hardQueue.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => restartSession()}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 text-xs font-normal flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Jogar novamente</span>
            </button>
            <button
              type="button"
              onClick={onExit}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              Voltar ao deck
            </button>
          </div>
        </div>
      </div>
    );
  }

  const progressRatio =
    mode === 'match'
      ? ((matchBatchStart + matchedCardIds.size) / Math.max(1, queue.length)) * 100
      : ((currentIndex + 1) / Math.max(1, queue.length)) * 100;

  return (
    <div className="fixed inset-0 z-[110] bg-[#191919] text-slate-100 flex flex-col font-sans overflow-hidden">
      {/* ── HUD Superior Estilo Jogo ── */}
      <header className="shrink-0 px-3 sm:px-6 py-2.5 border-b border-white/[0.06] bg-[#191919] flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex items-center gap-3">
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-medium text-white truncate max-w-[160px] sm:max-w-[240px]">
              {title}
            </h1>
            <p className="text-[11px] text-slate-400 truncate font-light max-w-[180px] sm:max-w-[260px]">
              {mode === 'match'
                ? `Rodada ${Math.floor(matchBatchStart / 6) + 1} · Combine os pares`
                : currentItem.deckPath}
            </p>
          </div>
        </div>

        {/* Seletor de Modo de Jogo */}
        <div
          className="flex items-center bg-[#141414] border border-white/[0.07] rounded-xl p-0.5 gap-0.5"
          role="tablist"
          aria-label="Modo de estudo"
        >
          {(
            [
              { id: 'classic', label: 'Clássico', icon: Layers },
              { id: 'quiz', label: 'Quiz', icon: HelpCircle },
              { id: 'match', label: 'Pares', icon: Grid2X2 },
              { id: 'defense', label: 'Defesa', icon: Shield },
            ] as const
          ).map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                onClick={() => handleSwitchMode(m.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  mode === m.id
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={12} />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* HUD: Combo, XP, Timer e Ferramentas */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-3 text-xs tabular-nums mr-1">
            <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
              <Flame size={13} className={combo > 0 ? 'text-amber-400' : 'text-slate-600'} />
              <span>{combo}x</span>
            </span>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-blue-300 font-medium">
              <Sparkles size={12} className="text-blue-400" />
              <span>{xp} XP</span>
            </span>
            <span className="text-slate-700" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono text-slate-400">
              <Timer size={12} />
              <span>{formatClock(elapsedSeconds)}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={handleShuffleQueue}
            title="Embaralhar cartas"
            aria-label="Embaralhar cartas"
            className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <Shuffle size={14} />
          </button>

          <button
            type="button"
            onClick={handleToggleSwap}
            title={swapped ? 'Voltar para Pergunta → Resposta' : 'Inverter: mostrar Verso primeiro'}
            aria-label="Inverter frente e verso"
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
              swapped
                ? 'bg-blue-600/20 border-blue-400/40 text-blue-300'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <ArrowLeftRight size={14} />
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            title={soundEnabled ? 'Silenciar efeitos sonoros' : 'Ativar efeitos sonoros'}
            aria-label={soundEnabled ? 'Silenciar efeitos sonoros' : 'Ativar efeitos sonoros'}
            className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>

          <button
            type="button"
            onClick={onExit}
            aria-label="Fechar estudo"
            className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Barra fina de progresso + HUD móvel */}
      <div className="shrink-0 px-3 sm:px-6 py-1.5 bg-[#191919] border-b border-white/[0.04] flex items-center gap-3">
        <div className="flex-1 h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-600 to-sky-400 rounded-full transition-[width] duration-300"
            style={{ width: `${Math.min(100, Math.max(4, progressRatio))}%` }}
          />
        </div>
        <div className="flex items-center gap-2.5 text-[11px] text-slate-400 tabular-nums shrink-0">
          {mode !== 'match' ? (
            <span>
              <strong className="text-slate-200 font-medium">{currentIndex + 1}</strong> / {queue.length}
            </span>
          ) : (
            <span>
              <strong className="text-slate-200 font-medium">{matchedCardIds.size}</strong> / {currentMatchBatch.length} pares
            </span>
          )}
          <span className="md:hidden text-amber-300 font-medium">{combo}x</span>
          <span className="md:hidden text-blue-300 font-medium">{xp} XP</span>
        </div>
      </div>

      {/* ── ARENA NEURAL: BARALHO FALTAM · CONEXÕES DE NEURÔNIOS · CARD CENTRAL · BARALHOS DE RESULTADO ── */}
      <main
        className="relative flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 overflow-y-auto custom-scrollbar"
        style={{
          backgroundImage:
            'radial-gradient(rgba(59, 130, 246, 0.08) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
        }}
      >
        {/* Pop-up flutuante de +XP */}
        {xpPopup && (
          <div
            key={xpPopup.id}
            aria-hidden="true"
            className="fc-xp-float pointer-events-none fixed top-24 right-8 sm:right-16 z-[120] text-sm font-mono font-semibold text-blue-300 drop-shadow-[0_4px_12px_rgba(37,99,235,0.45)]"
          >
            +{xpPopup.amount} XP
          </div>
        )}

        <div
          ref={arenaRef}
          className="relative w-full max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-[195px_minmax(0,1fr)_195px] lg:grid-cols-[225px_minmax(0,1fr)_225px] xl:grid-cols-[245px_minmax(0,1fr)_245px] gap-4 sm:gap-6 lg:gap-8 items-center py-2"
        >
          {/* Rede de Conexões Neurais + Cartas Viajando pelos Axônios */}
          <NeuralSynapseOverlay
            arenaRef={arenaRef}
            leftPortEl={leftPortEl}
            centerLeftPortEl={centerLeftPortEl}
            centerRightPortEl={centerRightPortEl}
            rightWinPortEl={rightWinPortEl}
            rightErrPortEl={rightErrPortEl}
            synapseEvent={synapseEvent}
          />

          {/* LADO ESQUERDO: Baralho 3D Faltam */}
          <div className="order-2 md:order-1 w-full self-start md:self-center relative z-10">
            <NeuralDeckPod
              buckets={['pending']}
              heading="Baralho"
              pendingItems={pendingItems}
              rightItems={rightItems}
              wrongItems={wrongItems}
              totalCards={queue.length}
              activeCardId={mode === 'match' ? undefined : currentItem.card.id}
              pulseState={pulseState}
              canFocusCard={mode !== 'match'}
              onFocusCard={handleFocusCard}
              portSide="left-of-center"
              registerPortRef={registerPortRef}
            />
          </div>

          {/* CENTRO: Card Central Menor com Terminais Sinápticos */}
          <div className="order-1 md:order-2 col-span-2 md:col-span-1 min-w-0 w-full flex flex-col items-center justify-center relative z-10">
            <div className="relative w-full flex flex-col items-center justify-center">
              {/* Terminais neurais esquerdo e direito conectados ao card central */}
              <span
                ref={setCenterLeftPortEl}
                aria-hidden="true"
                className="pointer-events-none absolute left-1 sm:left-2 top-1/2 -translate-y-1/2 z-20 w-3.5 h-3.5 rounded-full border border-sky-400/60 bg-blue-500/20 flex items-center justify-center"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.95)]" />
              </span>

              <span
                ref={setCenterRightPortEl}
                aria-hidden="true"
                className="pointer-events-none absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 z-20 w-3.5 h-3.5 rounded-full border border-emerald-400/50 bg-emerald-500/15 flex items-center justify-center"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
              </span>

              {/* MODO 1: 3D CLÁSSICO RETANGULAR COMPACTO + HUD DE VISTOS PASSADOS */}
              {mode === 'classic' && (
                <div
                  key={`${currentItem.card.id}-${currentIndex}`}
                  className={`relative w-full max-w-[380px] sm:max-w-[420px] space-y-2.5 ${
                    exitFly === 'right'
                      ? 'fc-card-fly-right'
                      : exitFly === 'wrong'
                      ? 'fc-card-fly-wrong'
                      : dealDir === 'prev'
                      ? 'fc-deal-prev'
                      : 'fc-deal-next'
                  }`}
                >
                  {/* Faixa de histórico do cartão + Feedback e Estado v2.0 */}
                  {(() => {
                    const delta = metricsDeltaMap[currentItem.card.id] ?? {
                      right: 0,
                      wrong: 0,
                    };
                    const baseRight = currentItem.metrics?.correctCount ?? 0;
                    const baseWrong = currentItem.metrics?.errorCount ?? 0;
                    const liveRight = baseRight + delta.right;
                    const liveWrong = baseWrong + delta.wrong;
                    const seenLabel =
                      delta.right + delta.wrong > 0
                        ? 'Visto agora'
                        : currentItem.metrics?.unseenLabel ?? 'Nunca visto';

                    const activePendingApp = v2Session.live.appearances
                      .filter((a) => a.status === 'PENDENTE' && a.card_id === currentItem.card.id)
                      .sort((a, b) => a.ordem_fila - b.ordem_fila)[0];
                    const currentSessionCard = v2Session.live.sessionCards.find(
                      (sc) => sc.card_id === currentItem.card.id
                    );
                    const isReinforcement =
                      Boolean(activePendingApp && activePendingApp.tipo !== 'ORIGINAL');
                    const isGraveNow = Boolean(currentSessionCard?.grave_detectado_na_sessao);
                    const pendingReinforcementsCount = v2Session.live.appearances.filter(
                      (a) => a.status === 'PENDENTE' && a.tipo !== 'ORIGINAL'
                    ).length;

                    return (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10.5px] tabular-nums">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-white/[0.08] bg-[#16181f] text-slate-300">
                            <Clock size={10} className="text-blue-400" />
                            <span>{seenLabel}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-300 font-medium">
                            ✓ {liveRight} {liveRight === 1 ? 'acerto' : 'acertos'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md border border-rose-500/25 bg-rose-500/10 text-rose-300 font-medium">
                            ✕ {liveWrong} {liveWrong === 1 ? 'erro' : 'erros'}
                          </span>
                          {pendingReinforcementsCount > 0 && (
                            <span className="px-2 py-0.5 rounded-md border border-amber-400/35 bg-amber-500/12 text-amber-200 font-medium">
                              ↻ +{pendingReinforcementsCount} reforço{pendingReinforcementsCount > 1 ? 's' : ''}
                            </span>
                          )}
                          {isReinforcement && activePendingApp && (
                            <span className="px-2 py-0.5 rounded-md border border-amber-400/45 bg-amber-500/20 text-amber-100 font-medium">
                              Reforço ({activePendingApp.tipo}) · não altera domínio
                            </span>
                          )}
                          {isGraveNow && (
                            <span className="px-2 py-0.5 rounded-md border border-rose-400/50 bg-rose-500/20 text-rose-200 font-medium inline-flex items-center gap-1">
                              <ShieldAlert size={10} />
                              Grave
                            </span>
                          )}
                        </div>

                        {v2Feedback && (
                          <div
                            className={`text-center text-[11px] px-3 py-1 rounded-lg border ${
                              v2Feedback.graveTriggered
                                ? 'border-rose-400/45 bg-rose-950/50 text-rose-200'
                                : 'border-white/[0.07] bg-[#141720] text-slate-300'
                            }`}
                          >
                            {v2Feedback.message}
                            {v2Feedback.graveTriggered && ' · +2 reforços graves agendados'}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="relative">
                    {synapseEvent?.kind === 'draw' && (
                      <div
                        key={`arrive-${synapseEvent.id}`}
                        aria-hidden="true"
                        className="fc-synapse-ripple pointer-events-none absolute -inset-1.5 rounded-2xl border-2 border-sky-400/75 z-20"
                      />
                    )}
                    <Flashcard3D
                      front={
                        <FlashcardRichRenderer
                          text={activeFront}
                          content={swapped ? currentItem.card.back_content : currentItem.card.front_content}
                        />
                      }
                      back={
                        <FlashcardRichRenderer
                          text={activeBack}
                          content={swapped ? currentItem.card.front_content : currentItem.card.back_content}
                        />
                      }
                      flipped={isFlipped}
                      onFlip={handleFlip}
                      frontLabel={swapped ? `${currentItem.deckName} · Verso` : currentItem.deckName}
                      backLabel={swapped ? 'Pergunta Original' : 'Resposta'}
                      statusLabel={
                        (metricsDeltaMap[currentItem.card.id]?.right ?? 0) +
                          (metricsDeltaMap[currentItem.card.id]?.wrong ?? 0) >
                        0
                          ? 'Visto agora'
                          : currentItem.metrics?.unseenLabel ?? 'Nunca visto'
                      }
                      clueText={showClue && !isFlipped ? buildHintPreview(activeBack) : undefined}
                      cardCounter={`#${String(currentIndex + 1).padStart(2, '0')} / ${String(
                        queue.length
                      ).padStart(2, '0')}`}
                      hint="Toque ou Espaço para virar"
                      stackDepth={remainingCount >= 2 ? 2 : remainingCount === 1 ? 1 : 0}
                      size="md"
                      disabled={isSaving}
                      className="aspect-[16/10] min-h-[190px] max-h-[36dvh]"
                    />
                  </div>

                  {/* Classificações Extras Rápidas em 1 clique durante o jogo */}
                  {onUpdateCardClassifications && (
                    <div className="flex flex-wrap items-center justify-center gap-1 pt-0.5">
                      <Tag size={10} className="text-slate-500 mr-0.5" />
                      {EXTRA_CLASSIFICATION_PRESETS.map((preset) => {
                        const activeTags =
                          tagsOverrideMap[currentItem.card.id] ??
                          normalizeClassifications(currentItem.card.classifications);
                        const isActive = activeTags.includes(preset.id);
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={savingTagId !== null}
                            onClick={() => void handleToggleQuickTag(preset.id)}
                            className={`px-1.5 py-0.5 rounded border text-[10px] inline-flex items-center gap-1 transition-all ${
                              isActive
                                ? preset.chipCls
                                : 'border-white/[0.08] bg-[#16181f] text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {isActive && <Check size={9} />}
                            <span>{preset.shortLabel}</span>
                          </button>
                        );
                      })}
                      {(
                        tagsOverrideMap[currentItem.card.id] ??
                        normalizeClassifications(currentItem.card.classifications)
                      )
                        .filter((t) => !EXTRA_CLASSIFICATION_PRESETS.some((p) => p.id === t))
                        .map((customTag) => (
                          <button
                            key={customTag}
                            type="button"
                            onClick={() => void handleToggleQuickTag(customTag)}
                            className={`px-1.5 py-0.5 rounded border text-[10px] inline-flex items-center gap-1 ${
                              getExtraClassificationMeta(customTag).chipCls
                            }`}
                          >
                            <Check size={9} />
                            <span>{customTag}</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* MODO 2: QUIZ RÁPIDO COM CARTA 3D COMPACTA */}
              {mode === 'quiz' && (
                <div
                  key={`quiz-${currentItem.card.id}-${currentIndex}`}
                  className={`w-full max-w-[450px] space-y-3 ${
                    dealDir === 'prev' ? 'fc-deal-prev' : 'fc-deal-next'
                  }`}
                >
                  <Flashcard3D
                    front={
                      <FlashcardRichRenderer
                        text={activeFront}
                        content={swapped ? currentItem.card.back_content : currentItem.card.front_content}
                        compact
                      />
                    }
                    back={
                      <FlashcardRichRenderer
                        text={activeBack}
                        content={swapped ? currentItem.card.front_content : currentItem.card.back_content}
                        compact
                      />
                    }
                    flipped={isFlipped}
                    onFlip={handleFlip}
                    frontLabel={`${currentItem.deckName} · Quiz`}
                    backLabel="Resposta Correta"
                    statusLabel={currentItem.metrics?.unseenLabel ?? 'Nunca visto'}
                    cardCounter={`#${String(currentIndex + 1).padStart(2, '0')} / ${String(
                      queue.length
                    ).padStart(2, '0')}`}
                    hint="Escolha uma alternativa"
                    size="sm"
                    disabled={isSaving}
                    className="h-[160px] sm:h-[174px]"
                  />

                  {quizChoices.length < 2 ? (
                    <div className="rounded-xl bg-[#202020] border border-white/[0.08] p-3 text-center text-xs text-slate-400">
                      Adicione pelo menos 2 cartões diferentes para gerar alternativas no modo Quiz.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {quizChoices.map((opt, idx) => {
                        const isPicked = selectedQuizIdx === idx;
                        const revealed = selectedQuizIdx !== null;
                        let optCls =
                          'bg-[#202020] hover:bg-[#262b36] border-white/[0.09] hover:border-blue-400/45 text-slate-200';
                        if (revealed) {
                          if (opt.isCorrect) {
                            optCls =
                              'bg-emerald-500/[0.14] border-emerald-400/60 text-emerald-100';
                          } else if (isPicked) {
                            optCls =
                              'fc-card-shake bg-rose-500/[0.14] border-rose-400/60 text-rose-100';
                          } else {
                            optCls = 'bg-[#1c1c1c] border-white/[0.05] text-slate-500 opacity-60';
                          }
                        }

                        return (
                          <button
                            key={`${currentItem.card.id}-opt-${idx}`}
                            type="button"
                            disabled={revealed || isSaving}
                            onClick={() => void handleSelectQuizOption(idx)}
                            className={`min-h-[48px] text-left rounded-xl border px-3 py-2 flex items-start gap-2.5 transition-all ${optCls}`}
                          >
                            <span className="w-5 h-5 rounded-md bg-white/[0.06] border border-white/[0.08] font-mono text-[10px] font-medium flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {idx + 1}
                            </span>
                            <span className="text-xs leading-snug break-words line-clamp-3">
                              {opt.text}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* MODO 3: COMBINAR PARES COMPACTO */}
              {mode === 'match' && (
                <div className="w-full max-w-[500px] grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {matchTiles.map((tile) => {
                    const isMatched = matchedCardIds.has(tile.cardId);
                    const isSelected = selectedTileUid === tile.uid;
                    const isMismatch =
                      mismatchPair !== null &&
                      (mismatchPair[0] === tile.uid || mismatchPair[1] === tile.uid);

                    let tileCls =
                      'bg-[#20232a] hover:bg-[#252a34] border-white/[0.09] hover:border-blue-400/45 text-slate-100 hover:-translate-y-0.5';
                    if (isMatched) {
                      tileCls =
                        'bg-emerald-500/[0.1] border-emerald-500/35 text-emerald-200/70 opacity-45 scale-[0.97] pointer-events-none';
                    } else if (isMismatch) {
                      tileCls =
                        'fc-card-shake bg-rose-500/[0.16] border-rose-400/70 text-rose-100';
                    } else if (isSelected) {
                      tileCls =
                        'bg-blue-600/[0.2] border-blue-400 text-white -translate-y-1 shadow-[0_10px_20px_-8px_rgba(37,99,235,0.55)]';
                    }

                    return (
                      <button
                        key={tile.uid}
                        type="button"
                        onClick={() => handleClickMatchTile(tile)}
                        disabled={isMatched}
                        className={`relative aspect-[16/10] min-h-[82px] rounded-xl border p-2.5 text-left flex flex-col justify-between overflow-hidden transition-all duration-150 ${tileCls}`}
                      >
                        <div
                          aria-hidden="true"
                          className={`absolute top-0 inset-x-0 h-[2.5px] ${
                            tile.side === 'front'
                              ? 'bg-gradient-to-r from-blue-500 to-sky-400'
                              : 'bg-gradient-to-r from-emerald-400 to-teal-400'
                          }`}
                        />
                        <span
                          className={`text-[9px] uppercase tracking-[0.12em] font-medium pt-0.5 ${
                            tile.side === 'front' ? 'text-blue-300' : 'text-emerald-300'
                          }`}
                        >
                          {tile.side === 'front' ? 'Pergunta' : 'Resposta'}
                        </span>
                        <p className="text-[11.5px] leading-snug line-clamp-3 break-words my-auto">
                          {tile.text}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* LADO DIREITO: Baralhos 3D Acertaram & Erraram */}
          <div className="order-3 w-full self-start md:self-center relative z-10">
            <NeuralDeckPod
              buckets={['right', 'wrong']}
              heading="Resultados"
              pendingItems={pendingItems}
              rightItems={rightItems}
              wrongItems={wrongItems}
              totalCards={queue.length}
              activeCardId={mode === 'match' ? undefined : currentItem.card.id}
              pulseState={pulseState}
              canFocusCard={mode !== 'match'}
              onFocusCard={handleFocusCard}
              onReplayWrongCards={handleReplayWrong}
              portSide="right-of-center"
              registerPortRef={registerPortRef}
            />
          </div>
        </div>
      </main>

      {/* ── RODAPÉ DE CONTROLES DO JOGO ── */}
      {mode !== 'match' && (
        <footer className="shrink-0 px-3 sm:px-8 py-3 border-t border-white/[0.06] bg-[#191919]">
          <div className="w-full max-w-4xl mx-auto flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goToPrev}
                disabled={currentIndex === 0 || isSaving}
                aria-label="Cartão anterior"
                className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center hover:bg-white/[0.08] disabled:opacity-25 transition-colors shrink-0"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              {mode === 'classic' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleFlip(!isFlipped)}
                    disabled={isSaving}
                    className="flex-1 md:flex-initial min-h-[44px] bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs sm:text-sm px-6 py-2 rounded-xl transition-colors whitespace-nowrap"
                  >
                    {isFlipped ? 'Ver pergunta' : 'Virar carta'}
                  </button>

                  {!isFlipped && (
                    <button
                      type="button"
                      onClick={() => setShowClue((v) => !v)}
                      disabled={isSaving}
                      title="Revelar dica (tecla H)"
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        showClue
                          ? 'bg-blue-500/15 border-blue-400/40 text-blue-200'
                          : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <Lightbulb size={14} />
                      <span>Dica</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (currentIndex < queue.length - 1) {
                      goToNext();
                    } else {
                      playCardVictorySound(soundEnabled);
                      setIsCompleted(true);
                    }
                  }}
                  disabled={selectedQuizIdx === null || isSaving}
                  className="flex-1 md:flex-initial min-h-[44px] bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs sm:text-sm px-6 py-2 rounded-xl disabled:opacity-35 transition-colors whitespace-nowrap"
                >
                  {currentIndex < queue.length - 1 ? 'Próxima carta' : 'Concluir rodada'}
                </button>
              )}

              <button
                type="button"
                onClick={goToNext}
                disabled={currentIndex === queue.length - 1 || isSaving}
                aria-label="Próximo cartão"
                className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center hover:bg-white/[0.08] disabled:opacity-25 transition-colors shrink-0"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {mode === 'classic' && (
              <div ref={ratingWrapRef} className="relative">
                <RecrutaPerformanceStage
                  selectedLevel={selectedRecruta?.level ?? null}
                  triggerSeq={selectedRecruta?.seq ?? 0}
                  anchorLeftPx={recrutaAnchorPx}
                  sizePx={68}
                />
                <div
                  ref={ratingScrollerRef}
                  className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5 md:pb-0"
                >
                  {DOMINIO_OPTIONS.map((opt) => {
                    const isPressed = pressedDominio?.level === opt.id;
                    const isSelected = selectedRecruta?.level === opt.id;
                    return (
                      <button
                        key={
                          isPressed
                            ? `${opt.id}-${pressedDominio?.seq ?? 0}`
                            : opt.id
                        }
                        ref={(el) => {
                          ratingBtnRefs.current[opt.id] = el;
                        }}
                        type="button"
                        onClick={() => void handleRateDominio(opt.id)}
                        disabled={!isFlipped || isSaving}
                        aria-pressed={isSelected}
                        title={opt.label}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-all disabled:opacity-25 disabled:grayscale flex items-center gap-1.5 ${
                          opt.btnCls
                        } ${isPressed ? 'recruta-btn-press' : ''}`}
                      >
                        <span className="text-[10px] opacity-65 font-mono tabular-nums">
                          {opt.shortcut}
                        </span>
                        <span>{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
