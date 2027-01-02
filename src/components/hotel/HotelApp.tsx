'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Building2,
  Database,
  Download,
  Edit3,
  FolderPlus,
  History,
  Home,
  Layers,
  Loader2,
  Menu,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CardReviewRecord,
  DeckRecord,
  FlashcardRecord,
} from '@/types/flashcardTree';
import type {
  FlashcardDominio,
  FlashcardMemorySummary,
} from '@/types/flashcardMemory';
import {
  apiCreateCard,
  apiCreateDeck,
  apiDeleteCards,
  apiDeleteDeck,
  apiRecordReview,
  apiUpdateCard,
  apiUpdateDeck,
  fetchTreeSnapshot,
} from '@/services/flashcardTreeClient';
import { apiFetchMemoryBundle } from '@/services/flashcardMemoryClient';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_HOTEL_SETTINGS,
  HOTEL_ROOMS,
  HOTEL_ROOM_MAP,
  type HotelCardEnriched,
  type HotelDataSource,
  type HotelLocalStore,
  type HotelNavSection,
  type HotelReviewHistoryItem,
  type HotelRoomId,
  type HotelSettings,
  createEmptyRoomCounts,
  getLocationLabel,
  hotelRoomToReviewStatus,
  isDominioCorrect,
  resolveCardHotelLocation,
} from '@/types/hotel';
import {
  createEmptyHotelStore,
  loadHotelCardRooms,
  loadHotelHistory,
  loadHotelLocalStore,
  loadHotelSettings,
  localCreateCard,
  localCreateDeck,
  localDeleteCard,
  localDeleteDeck,
  localRecordHotelReview,
  localUpdateCard,
  localUpdateDeck,
  saveHotelCardRooms,
  saveHotelHistory,
  saveHotelLocalStore,
  saveHotelSettings,
} from '@/lib/hotelStorage';
import HotelMaquette, {
  type HotelFloorModel,
  type HotelSubdeckModel,
} from './HotelMaquette';
import HotelRoomInterior from './HotelRoomInterior';
import HotelSalaPanel from './HotelSalaPanel';
import HotelStudyModal from './HotelStudyModal';
import { HotelRoomSceneSvg } from './HotelScenesSvg';
import {
  CardFormHotelModal,
  ConfirmDeleteHotelModal,
  DeckFormHotelModal,
  SubdeckFormHotelModal,
} from './HotelModals';

type ActiveModal =
  | { type: 'none' }
  | { type: 'create-deck' }
  | { type: 'edit-deck'; deck: DeckRecord }
  | { type: 'create-subdeck'; parentId?: string | null }
  | { type: 'edit-subdeck'; subdeck: DeckRecord }
  | {
      type: 'create-card';
      deckId?: string;
      room?: HotelRoomId | 'checkin';
    }
  | {
      type: 'edit-card';
      card: FlashcardRecord;
      room: HotelRoomId | 'checkin';
    }
  | { type: 'delete-deck'; deck: DeckRecord }
  | { type: 'delete-card'; card: FlashcardRecord }
  | { type: 'clear-local' };

const NAV_ITEMS: Array<{
  id: HotelNavSection;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'inicio', label: 'Início', icon: Home },
  { id: 'decks', label: 'Meus Decks', icon: Layers },
  { id: 'revisoes', label: 'Revisões', icon: Play },
  { id: 'estatisticas', label: 'Estatísticas', icon: BarChart3 },
  { id: 'historico', label: 'Histórico', icon: History },
  { id: 'configuracoes', label: 'Configurações', icon: Settings },
];

export default function HotelApp() {
  const [navSection, setNavSection] = useState<HotelNavSection>('inicio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Estado de fonte de dados (Supabase real ou localStorage real — zero mock!)
  const [loading, setLoading] = useState(true);
  const [dataSource, setDataSource] = useState<HotelDataSource>('local');
  const [decks, setDecks] = useState<DeckRecord[]>([]);
  const [flashcards, setFlashcards] = useState<FlashcardRecord[]>([]);
  const [reviews, setReviews] = useState<CardReviewRecord[]>([]);
  const [memorySummaries, setMemorySummaries] = useState<
    Record<string, FlashcardMemorySummary>
  >({});
  const [explicitRooms, setExplicitRooms] = useState<Record<string, HotelRoomId>>({});
  const [history, setHistory] = useState<HotelReviewHistoryItem[]>([]);
  const [settings, setSettings] = useState<HotelSettings>(DEFAULT_HOTEL_SETTINGS);
  const [localStore, setLocalStore] = useState<HotelLocalStore>(() =>
    createEmptyHotelStore()
  );
  const [toast, setToast] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Navegação dentro do Hotel: Hotel -> Andar/Quarto -> Sala
  const [selectedFloorId, setSelectedFloorId] = useState<string | null>(null);
  const [selectedSubdeckId, setSelectedSubdeckId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<HotelRoomId | null>(null);

  // Sessão de revisão
  const [studySession, setStudySession] = useState<{
    title: string;
    queue: HotelCardEnriched[];
  } | null>(null);

  // Modais
  const [modal, setModal] = useState<ActiveModal>({ type: 'none' });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setSyncError(null);
    const loadedSettings = loadHotelSettings();
    setSettings(loadedSettings);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        const snapshot = await fetchTreeSnapshot();
        setDecks(snapshot.decks);
        setFlashcards(snapshot.flashcards);
        setReviews(snapshot.reviews);
        setExplicitRooms(loadHotelCardRooms());
        setHistory(loadHotelHistory());
        setDataSource('supabase');

        try {
          const bundle = await apiFetchMemoryBundle();
          setMemorySummaries(bundle.summaries ?? {});
        } catch {
          setMemorySummaries({});
        }
        setLoading(false);
        return;
      }
    } catch {
      // Sem permissão admin ou offline: cai limpo para persistência local real
    }

    const store = loadHotelLocalStore();
    setLocalStore(store);
    setDecks(store.decks);
    setFlashcards(store.flashcards);
    setReviews(store.reviews);
    setExplicitRooms(store.cardRooms);
    setHistory(store.history);
    setMemorySummaries({});
    setSettings(store.settings ?? loadedSettings);
    setDataSource('local');
    setLoading(false);
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  useEffect(() => {
    const refreshSilently = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        const [snapshot, bundle] = await Promise.all([
          fetchTreeSnapshot(),
          apiFetchMemoryBundle().catch(() => null),
        ]);
        setDecks(snapshot.decks);
        setFlashcards(snapshot.flashcards);
        setReviews(snapshot.reviews);
        if (bundle?.summaries) {
          setMemorySummaries(bundle.summaries);
        }
      } catch {
        // Silencioso em refresh de foco
      }
    };
    window.addEventListener('focus', refreshSilently);
    document.addEventListener('visibilitychange', refreshSilently);
    return () => {
      window.removeEventListener('focus', refreshSilently);
      document.removeEventListener('visibilitychange', refreshSilently);
    };
  }, []);

  // Enriquecimento dos cards com andar, quarto e sala (sem mover por tempo!)
  const reviewByCardId = useMemo(() => {
    const map = new Map<string, CardReviewRecord>();
    for (const r of reviews) map.set(r.card_id, r);
    return map;
  }, [reviews]);

  const deckById = useMemo(() => {
    const map = new Map<string, DeckRecord>();
    for (const d of decks) map.set(d.id, d);
    return map;
  }, [decks]);

  const getRootDeckId = useCallback(
    (deckId: string): string => {
      let cur = deckById.get(deckId);
      const seen = new Set<string>();
      while (cur && cur.parent_id && deckById.has(cur.parent_id) && !seen.has(cur.id)) {
        seen.add(cur.id);
        cur = deckById.get(cur.parent_id);
      }
      return cur?.id ?? deckId;
    },
    [deckById]
  );

  const enrichedCards = useMemo<HotelCardEnriched[]>(() => {
    return flashcards.map((card) => {
      const floorId = getRootDeckId(card.deck_id);
      const subdeckId = card.deck_id !== floorId ? card.deck_id : null;
      const rev = reviewByCardId.get(card.id);
      const mem = memorySummaries[card.id];
      const location = resolveCardHotelLocation(card.id, explicitRooms, mem, rev);

      const correctCount =
        mem?.total_esforco !== undefined
          ? (mem.total_esforco ?? 0) + (mem.total_tranquilo ?? 0) + (mem.total_dominado ?? 0)
          : rev?.correct_count ?? 0;
      const errorCount =
        mem?.total_erros !== undefined
          ? (mem.total_erros ?? 0) + (mem.total_brancos ?? 0)
          : rev?.error_count ?? 0;
      const totalReviews =
        mem?.total_revisoes_validas ?? rev?.views_count ?? correctCount + errorCount;

      return {
        card,
        deckId: card.deck_id,
        floorId,
        subdeckId,
        location,
        lastReviewedAt: mem?.ultima_revisao_valida ?? rev?.reviewed_at ?? null,
        totalReviews,
        correctCount,
        errorCount,
      };
    });
  }, [flashcards, getRootDeckId, reviewByCardId, memorySummaries, explicitRooms]);

  // Constrói Andares (Decks raiz) e Quartos (Subdecks)
  const floors = useMemo<HotelFloorModel[]>(() => {
    const rootDecks = [...decks]
      .filter((d) => !d.parent_id || !deckById.has(d.parent_id))
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'));

    return rootDecks.map((rootDeck, floorIdx) => {
      const floorNumber = floorIdx + 1;
      const floorCards = enrichedCards.filter((c) => c.floorId === rootDeck.id);
      const directCards = floorCards.filter((c) => c.deckId === rootDeck.id);

      // Quartos = subdecks diretos deste andar (ou descendentes agrupados)
      const childDecks = [...decks]
        .filter((d) => d.parent_id === rootDeck.id)
        .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'));

      const subdecks: HotelSubdeckModel[] = childDecks.map((sub, subIdx) => {
        // Inclui cards do subdeck e eventuais sub-subdecks abaixo dele
        const subIds = new Set<string>([sub.id]);
        let added = true;
        while (added) {
          added = false;
          for (const d of decks) {
            if (d.parent_id && subIds.has(d.parent_id) && !subIds.has(d.id)) {
              subIds.add(d.id);
              added = true;
            }
          }
        }
        const subCards = floorCards.filter((c) => subIds.has(c.deckId));
        const counts = createEmptyRoomCounts();
        for (const c of subCards) {
          counts[c.location] += 1;
          counts.total += 1;
        }
        const masteryPct =
          counts.total > 0
            ? Math.round(((counts.piscina + counts.descanso * 0.75) / counts.total) * 100)
            : 0;

        return {
          deck: sub,
          roomNumber: `${floorNumber}${String(subIdx + 1).padStart(2, '0')}`,
          counts,
          masteryPct,
        };
      });

      // Se existem cards direto no andar (sem subdeck), mostra como "Quarto Principal"
      if (directCards.length > 0 || subdecks.length === 0) {
        const counts = createEmptyRoomCounts();
        for (const c of directCards) {
          counts[c.location] += 1;
          counts.total += 1;
        }
        const masteryPct =
          counts.total > 0
            ? Math.round(((counts.piscina + counts.descanso * 0.75) / counts.total) * 100)
            : 0;

        subdecks.unshift({
          deck: rootDeck,
          roomNumber: `${floorNumber}00`,
          counts,
          masteryPct,
          isVirtualGeneral: true,
        });
      }

      const floorCounts = createEmptyRoomCounts();
      let floorCorrectSum = 0;
      let floorErrorSum = 0;
      for (const c of floorCards) {
        floorCounts[c.location] += 1;
        floorCounts.total += 1;
        floorCorrectSum += c.correctCount;
        floorErrorSum += c.errorCount;
      }

      const totalAttempts = floorCorrectSum + floorErrorSum;
      const accuracyPct =
        totalAttempts > 0 ? Math.round((floorCorrectSum / totalAttempts) * 100) : null;
      const masteryPct =
        floorCounts.total > 0
          ? Math.round(
              ((floorCounts.piscina + floorCounts.descanso * 0.75) / floorCounts.total) * 100
            )
          : 0;

      return {
        floorNumber,
        deck: rootDeck,
        subdecks,
        counts: floorCounts,
        masteryPct,
        accuracyPct,
      };
    });
  }, [decks, deckById, enrichedCards]);

  // Totais reais da Recepção e Estatísticas
  const globalStats = useMemo(() => {
    const counts = createEmptyRoomCounts();
    let totalCorrect = 0;
    let totalErrors = 0;
    for (const c of enrichedCards) {
      counts[c.location] += 1;
      counts.total += 1;
      totalCorrect += c.correctCount;
      totalErrors += c.errorCount;
    }
    const pending =
      counts.enfermaria + counts.estudos + counts.academia + counts.checkin;
    const attempts = totalCorrect + totalErrors;
    const accuracyPct =
      attempts > 0 ? Math.round((totalCorrect / attempts) * 100) : null;
    const progressPct =
      counts.total > 0
        ? Math.round(
            ((counts.piscina + counts.descanso * 0.75 + counts.academia * 0.35) /
              counts.total) *
              100
          )
        : 0;

    return {
      counts,
      pending,
      totalCorrect,
      totalErrors,
      attempts,
      accuracyPct,
      progressPct,
    };
  }, [enrichedCards]);

  const activeFloor = useMemo(
    () => floors.find((f) => f.deck.id === selectedFloorId) ?? null,
    [floors, selectedFloorId]
  );

  const activeSubdeck = useMemo(
    () => activeFloor?.subdecks.find((s) => s.deck.id === selectedSubdeckId) ?? null,
    [activeFloor, selectedSubdeckId]
  );

  const activeSubdeckCards = useMemo(() => {
    if (!activeFloor || !activeSubdeck) return [];
    if (activeSubdeck.isVirtualGeneral) {
      return enrichedCards.filter((c) => c.deckId === activeFloor.deck.id);
    }
    const subIds = new Set<string>([activeSubdeck.deck.id]);
    let added = true;
    while (added) {
      added = false;
      for (const d of decks) {
        if (d.parent_id && subIds.has(d.parent_id) && !subIds.has(d.id)) {
          subIds.add(d.id);
          added = true;
        }
      }
    }
    return enrichedCards.filter((c) => subIds.has(c.deckId));
  }, [activeFloor, activeSubdeck, enrichedCards, decks]);

  // ── Ações CRUD reais (Supabase ou localStorage) ──
  const handleCreateDeck = async (name: string, description: string) => {
    if (dataSource === 'supabase') {
      const res = await apiCreateDeck({ name, parent_id: null, description });
      setDecks(res.snapshot.decks);
      setFlashcards(res.snapshot.flashcards);
      setReviews(res.snapshot.reviews);
    } else {
      const { store } = localCreateDeck(localStore, { name, parent_id: null, description });
      saveHotelLocalStore(store);
      setLocalStore(store);
      setDecks(store.decks);
    }
    showToast(`Andar "${name}" construído no hotel.`);
  };

  const handleEditDeck = async (deck: DeckRecord, name: string, description: string) => {
    if (dataSource === 'supabase') {
      const res = await apiUpdateDeck({ id: deck.id, name, description });
      setDecks(res.snapshot.decks);
    } else {
      const store = localUpdateDeck(localStore, { id: deck.id, name, description });
      saveHotelLocalStore(store);
      setLocalStore(store);
      setDecks(store.decks);
    }
    showToast(`"${name}" atualizado.`);
  };

  const handleCreateSubdeck = async (
    parentId: string,
    name: string,
    description: string
  ) => {
    if (dataSource === 'supabase') {
      const res = await apiCreateDeck({ name, parent_id: parentId, description });
      setDecks(res.snapshot.decks);
    } else {
      const { store } = localCreateDeck(localStore, {
        name,
        parent_id: parentId,
        description,
      });
      saveHotelLocalStore(store);
      setLocalStore(store);
      setDecks(store.decks);
    }
    showToast(`Quarto "${name}" aberto.`);
  };

  const handleDeleteDeck = async (deck: DeckRecord) => {
    if (dataSource === 'supabase') {
      const res = await apiDeleteDeck({ id: deck.id, mode: 'cascade' });
      setDecks(res.snapshot.decks);
      setFlashcards(res.snapshot.flashcards);
      setReviews(res.snapshot.reviews);
    } else {
      const store = localDeleteDeck(localStore, deck.id);
      saveHotelLocalStore(store);
      setLocalStore(store);
      setDecks(store.decks);
      setFlashcards(store.flashcards);
      setReviews(store.reviews);
      setExplicitRooms(store.cardRooms);
      setHistory(store.history);
    }
    if (selectedFloorId === deck.id) {
      setSelectedFloorId(null);
      setSelectedSubdeckId(null);
      setSelectedRoomId(null);
    } else if (selectedSubdeckId === deck.id) {
      setSelectedSubdeckId(null);
      setSelectedRoomId(null);
    }
    showToast(`"${deck.name}" removido do hotel.`);
  };

  const handleSaveCard = async (
    mode: 'create' | 'edit',
    existingCard: FlashcardRecord | undefined,
    payload: {
      deckId: string;
      front: string;
      back: string;
      room: HotelRoomId | 'checkin';
    }
  ) => {
    if (dataSource === 'supabase') {
      let targetCardId = existingCard?.id ?? '';
      if (mode === 'create') {
        const res = await apiCreateCard({
          deck_id: payload.deckId,
          front: payload.front,
          back: payload.back,
        });
        setFlashcards(res.snapshot.flashcards);
        setReviews(res.snapshot.reviews);
        targetCardId = res.createdId;
      } else if (existingCard) {
        const res = await apiUpdateCard({
          id: existingCard.id,
          deck_id: payload.deckId,
          front: payload.front,
          back: payload.back,
        });
        setFlashcards(res.snapshot.flashcards);
      }
      if (targetCardId) {
        const nextRooms = { ...explicitRooms };
        if (payload.room === 'checkin') {
          delete nextRooms[targetCardId];
        } else {
          nextRooms[targetCardId] = payload.room;
          const mapped = hotelRoomToReviewStatus(payload.room);
          const targetDom = HOTEL_ROOM_MAP[payload.room].dominio;
          try {
            const revRes = await apiRecordReview({
              card_id: targetCardId,
              review_status: mapped.reviewStatus,
              confidence: mapped.confidence,
              dominio: targetDom,
              clearGrave: payload.room !== 'enfermaria',
            });
            setReviews(revRes.snapshot.reviews);
            if (revRes.memorySummary) {
              setMemorySummaries((prev) => ({
                ...prev,
                [targetCardId!]: revRes.memorySummary!,
              }));
            }
          } catch {
            // mantém sala explícita salva localmente
          }
        }
        setExplicitRooms(nextRooms);
        saveHotelCardRooms(nextRooms);
      }
    } else {
      const initialRoom = payload.room === 'checkin' ? null : payload.room;
      const store =
        mode === 'create'
          ? localCreateCard(localStore, {
              deck_id: payload.deckId,
              front: payload.front,
              back: payload.back,
              initialRoom,
            }).store
          : localUpdateCard(localStore, {
              id: existingCard!.id,
              deck_id: payload.deckId,
              front: payload.front,
              back: payload.back,
              room: payload.room,
            });
      saveHotelLocalStore(store);
      setLocalStore(store);
      setFlashcards(store.flashcards);
      setExplicitRooms(store.cardRooms);
    }
    showToast(mode === 'create' ? 'Flashcard criado.' : 'Flashcard atualizado.');
  };

  const handleDeleteCard = async (card: FlashcardRecord) => {
    if (dataSource === 'supabase') {
      const res = await apiDeleteCards({ card_ids: [card.id] });
      setFlashcards(res.snapshot.flashcards);
      setReviews(res.snapshot.reviews);
      const nextRooms = { ...explicitRooms };
      delete nextRooms[card.id];
      setExplicitRooms(nextRooms);
      saveHotelCardRooms(nextRooms);
    } else {
      const store = localDeleteCard(localStore, card.id);
      saveHotelLocalStore(store);
      setLocalStore(store);
      setFlashcards(store.flashcards);
      setReviews(store.reviews);
      setExplicitRooms(store.cardRooms);
      setHistory(store.history);
    }
    showToast('Flashcard excluído.');
  };

  const handleQuickMoveCard = async (card: FlashcardRecord, targetRoom: HotelRoomId) => {
    const currentItem = enrichedCards.find((c) => c.card.id === card.id);
    const fromRoom = currentItem?.location ?? 'checkin';
    const targetMeta = HOTEL_ROOM_MAP[targetRoom];
    const mapped = hotelRoomToReviewStatus(targetRoom);

    if (dataSource === 'supabase') {
      const nextRooms = { ...explicitRooms, [card.id]: targetRoom };
      setExplicitRooms(nextRooms);
      saveHotelCardRooms(nextRooms);

      try {
        const res = await apiRecordReview({
          card_id: card.id,
          review_status: mapped.reviewStatus,
          confidence: mapped.confidence,
          dominio: targetMeta.dominio,
          clearGrave: targetRoom !== 'enfermaria',
        });
        setReviews(res.snapshot.reviews);
        if (res.memorySummary) {
          setMemorySummaries((prev) => ({
            ...prev,
            [card.id]: res.memorySummary!,
          }));
        }
      } catch {
        setSyncError('A sala foi atualizada localmente, mas não foi possível sincronizar.');
      }

      const entry: HotelReviewHistoryItem = {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        cardId: card.id,
        deckId: card.deck_id,
        frontPreview: card.front.slice(0, 120),
        fromRoom,
        toRoom: targetRoom,
        dominio: targetMeta.dominio,
        isCorrect: isDominioCorrect(targetMeta.dominio),
        elapsedSeconds: 0,
        reviewedAt: new Date().toISOString(),
      };
      const nextHistory = [entry, ...history].slice(0, 500);
      setHistory(nextHistory);
      saveHotelHistory(nextHistory);
    } else {
      const { store } = localRecordHotelReview(localStore, {
        card,
        fromRoom,
        toRoom: targetRoom,
        dominio: targetMeta.dominio,
        elapsedSeconds: 0,
      });
      saveHotelLocalStore(store);
      setLocalStore(store);
      setReviews(store.reviews);
      setExplicitRooms(store.cardRooms);
      setHistory(store.history);
    }

    showToast(`Card movido para ${targetMeta.name} (${targetMeta.categoryLabel}).`);
  };

  const handleRecordAnswer = async (
    item: HotelCardEnriched,
    dominio: FlashcardDominio,
    targetRoom: HotelRoomId,
    elapsedSeconds: number
  ) => {
    const mapped = hotelRoomToReviewStatus(targetRoom);

    if (dataSource === 'supabase') {
      const nextRooms = { ...explicitRooms, [item.card.id]: targetRoom };
      setExplicitRooms(nextRooms);
      saveHotelCardRooms(nextRooms);

      try {
        const res = await apiRecordReview({
          card_id: item.card.id,
          review_status: mapped.reviewStatus,
          confidence: mapped.confidence,
          dominio,
          clearGrave: targetRoom !== 'enfermaria',
        });
        setReviews(res.snapshot.reviews);
        if (res.memorySummary) {
          setMemorySummaries((prev) => ({
            ...prev,
            [item.card.id]: res.memorySummary!,
          }));
        }
      } catch {
        setSyncError('Resposta registrada localmente; tente sincronizar depois.');
      }

      const entry: HotelReviewHistoryItem = {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        cardId: item.card.id,
        deckId: item.card.deck_id,
        frontPreview: item.card.front.slice(0, 120),
        fromRoom: item.location,
        toRoom: targetRoom,
        dominio,
        isCorrect: isDominioCorrect(dominio),
        elapsedSeconds,
        reviewedAt: new Date().toISOString(),
      };
      const nextHistory = [entry, ...history].slice(0, 500);
      setHistory(nextHistory);
      saveHotelHistory(nextHistory);
    } else {
      const { store } = localRecordHotelReview(localStore, {
        card: item.card,
        fromRoom: item.location,
        toRoom: targetRoom,
        dominio,
        elapsedSeconds,
      });
      saveHotelLocalStore(store);
      setLocalStore(store);
      setReviews(store.reviews);
      setExplicitRooms(store.cardRooms);
      setHistory(store.history);
    }
  };

  const handleUpdateSettings = (patch: Partial<HotelSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveHotelSettings(next);
    if (dataSource === 'local') {
      const nextStore = { ...localStore, settings: next };
      saveHotelLocalStore(nextStore);
      setLocalStore(nextStore);
    }
  };

  const handleExportJson = () => {
    const payload = {
      app: 'Hotel dos Flashcards',
      exported_at: new Date().toISOString(),
      source: dataSource,
      decks,
      flashcards,
      reviews,
      cardRooms: explicitRooms,
      history,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hotel-dos-flashcards-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado.');
  };

  const handleContinueStudying = () => {
    // Prioridade: Enfermaria (Graves) -> Estudos (Erros) -> Check-in -> Academia (Lentos) -> Descanso -> Piscina
    const priorityOrder: Array<HotelRoomId | 'checkin'> = [
      'enfermaria',
      'estudos',
      'checkin',
      'academia',
      'descanso',
      'piscina',
    ];
    const sorted = [...enrichedCards].sort(
      (a, b) =>
        priorityOrder.indexOf(a.location) - priorityOrder.indexOf(b.location)
    );
    if (sorted.length === 0) {
      setModal({ type: 'create-deck' });
      return;
    }
    setStudySession({
      title: 'Fila Prioritária do Hotel',
      queue: sorted,
    });
  };

  const navigateToSection = (section: HotelNavSection) => {
    setNavSection(section);
    setSelectedFloorId(null);
    setSelectedSubdeckId(null);
    setSelectedRoomId(null);
    setMobileMenuOpen(false);
  };

  const floorDecksOnly = useMemo(
    () => decks.filter((d) => !d.parent_id || !deckById.has(d.parent_id)),
    [decks, deckById]
  );

  // ── Sidebar (reutilizada em desktop e gaveta mobile) ──
  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#11141a] border-r border-white/[0.05]">
      {/* Identidade */}
      <div className="h-12 px-3.5 border-b border-white/[0.05] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => navigateToSection('inicio')}
          className="flex items-center gap-2 min-w-0 text-left"
        >
          <div className="w-7 h-7 rounded-lg bg-amber-200/15 text-amber-200 flex items-center justify-center shrink-0">
            <Building2 size={14} />
          </div>
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-slate-100 truncate leading-tight">
              Hotel dos Flashcards
            </div>
            <div className="text-[10px] text-slate-500 truncate leading-tight">
              {dataSource === 'supabase' ? 'Supabase' : 'Local'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden w-7 h-7 rounded-lg text-slate-400 hover:text-white flex items-center justify-center"
          aria-label="Fechar menu"
        >
          <X size={15} />
        </button>
      </div>

      {/* Navegação */}
      <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto" aria-label="Menu principal do Hotel">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = navSection === item.id && !selectedSubdeckId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateToSection(item.id)}
              className={`w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs transition-colors ${
                active
                  ? 'bg-white/[0.07] text-slate-100 font-medium'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              <Icon size={14} className={active ? 'text-amber-200/90' : 'text-slate-500'} />
              <span className="truncate">{item.label}</span>
              {item.id === 'revisoes' && globalStats.pending > 0 && (
                <span className="ml-auto text-[10px] font-mono text-rose-200/80 tabular-nums">
                  {globalStats.pending}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-3 mt-3 border-t border-white/[0.05] space-y-1.5">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setModal({ type: 'create-deck' });
            }}
            className="w-full h-8 px-2.5 rounded-lg bg-amber-200/12 hover:bg-amber-200/20 text-amber-100 text-xs font-medium flex items-center gap-2 transition-colors"
          >
            <Plus size={13} />
            <span>Adicionar Deck</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              if (floorDecksOnly.length === 0) {
                setModal({ type: 'create-deck' });
              } else {
                setModal({ type: 'create-subdeck', parentId: selectedFloorId });
              }
            }}
            className="w-full h-8 px-2.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] text-slate-300 text-xs flex items-center gap-2 transition-colors"
          >
            <FolderPlus size={13} className="text-slate-400" />
            <span>Adicionar Subdeck</span>
          </button>
        </div>
      </nav>

      {/* Rodapé com retorno ao Banco de Questões */}
      <div className="p-2.5 border-t border-white/[0.05] shrink-0">
        <Link
          href="/banco"
          className="w-full h-8 px-2.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] text-xs inline-flex items-center gap-2 transition-colors"
        >
          <ArrowLeft size={12} />
          <span>Voltar ao Banco</span>
        </Link>
      </div>
    </div>
  );

  // ── Renderização do conteúdo central ──
  const renderContent = () => {
    if (loading) {
      return (
        <div className="flex flex-col items-center justify-center py-28 gap-3 text-slate-400">
          <Loader2 size={26} className="animate-spin text-amber-400" />
          <span className="text-xs">Abrindo portas do Hotel dos Flashcards...</span>
        </div>
      );
    }

    // 1. Dentro de uma Sala específica (Piscina, Descanso, Academia, Estudos, Enfermaria)
    if (activeFloor && activeSubdeck && selectedRoomId) {
      const roomCards = activeSubdeckCards.filter((c) => c.location === selectedRoomId);
      const roomCardIds = new Set(activeSubdeckCards.map((c) => c.card.id));
      const roomHistory = history.filter(
        (h) =>
          roomCardIds.has(h.cardId) &&
          (h.toRoom === selectedRoomId || h.fromRoom === selectedRoomId)
      );

      return (
        <HotelSalaPanel
          floor={activeFloor}
          subdeck={activeSubdeck}
          roomId={selectedRoomId}
          cards={roomCards}
          roomHistory={roomHistory}
          onBackToRoom={() => setSelectedRoomId(null)}
          onSelectOtherRoom={(rid) => setSelectedRoomId(rid)}
          onStartReview={(cardsToReview) => {
            if (cardsToReview.length === 0) return;
            setStudySession({
              title: `${HOTEL_ROOM_MAP[selectedRoomId].name} · ${activeSubdeck.deck.name}`,
              queue: cardsToReview,
            });
          }}
          onAddCard={(initialRoom) =>
            setModal({
              type: 'create-card',
              deckId: activeSubdeck.deck.id,
              room: initialRoom,
            })
          }
          onEditCard={(card, currentRoom) =>
            setModal({ type: 'edit-card', card, room: currentRoom })
          }
          onDeleteCard={(card) => setModal({ type: 'delete-card', card })}
          onQuickMoveCard={(card, target) => void handleQuickMoveCard(card, target)}
        />
      );
    }

    // 2. Dentro de um Quarto (Subdeck) mostrando os 5 ambientes temáticos
    if (activeFloor && activeSubdeck) {
      return (
        <HotelRoomInterior
          floor={activeFloor}
          subdeck={activeSubdeck}
          cards={activeSubdeckCards}
          enableAnimations={settings.enableAnimations}
          onBack={() => {
            setSelectedFloorId(null);
            setSelectedSubdeckId(null);
            setSelectedRoomId(null);
          }}
          onSelectSala={(rid) => setSelectedRoomId(rid)}
          onStartReviewAll={() =>
            setStudySession({
              title: `Quarto ${activeSubdeck.roomNumber} · ${activeSubdeck.deck.name}`,
              queue: activeSubdeckCards,
            })
          }
          onStartReviewCheckin={() =>
            setStudySession({
              title: `Check-in · ${activeSubdeck.deck.name}`,
              queue: activeSubdeckCards.filter((c) => c.location === 'checkin'),
            })
          }
          onAddCard={() =>
            setModal({
              type: 'create-card',
              deckId: activeSubdeck.deck.id,
              room: 'checkin',
            })
          }
          onEditSubdeck={() =>
            setModal({ type: 'edit-subdeck', subdeck: activeSubdeck.deck })
          }
        />
      );
    }

    // 3. Seções do menu lateral
    switch (navSection) {
      case 'inicio':
        return (
          <HotelMaquette
            floors={floors}
            totalCards={globalStats.counts.total}
            totalPending={globalStats.pending}
            accuracyPct={globalStats.accuracyPct}
            overallProgressPct={globalStats.progressPct}
            enableAnimations={settings.enableAnimations}
            onContinueStudying={handleContinueStudying}
            onOpenSubdeck={(floor, sub) => {
              setSelectedFloorId(floor.deck.id);
              setSelectedSubdeckId(sub.deck.id);
              setSelectedRoomId(null);
            }}
            onAddDeck={() => setModal({ type: 'create-deck' })}
            onEditDeck={(deck) => setModal({ type: 'edit-deck', deck })}
            onDeleteDeck={(deck) => setModal({ type: 'delete-deck', deck })}
            onAddSubdeck={(floorDeckId) =>
              setModal({ type: 'create-subdeck', parentId: floorDeckId })
            }
            onEditSubdeck={(deck) => setModal({ type: 'edit-subdeck', subdeck: deck })}
            onDeleteSubdeck={(deck) => setModal({ type: 'delete-deck', deck })}
          />
        );

      case 'decks':
        return (
          <div className="w-full max-w-[1040px] mx-auto space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06]">
              <div>
                <h2 className="text-base sm:text-lg font-medium text-slate-100">Meus Decks</h2>
                <p className="text-xs text-slate-400">Andares e quartos do seu hotel.</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setModal({ type: 'create-deck' })}
                  className="h-8 px-3 rounded-lg bg-[#d9b26f] hover:bg-[#e3c287] text-[#15181e] text-xs font-medium inline-flex items-center gap-1"
                >
                  <Plus size={13} />
                  <span>Novo Deck</span>
                </button>
                <button
                  type="button"
                  disabled={floors.length === 0}
                  onClick={() => setModal({ type: 'create-subdeck' })}
                  className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] disabled:opacity-50 text-slate-200 text-xs inline-flex items-center gap-1"
                >
                  <FolderPlus size={13} className="text-slate-400" />
                  <span>Novo Subdeck</span>
                </button>
              </div>
            </div>

            {floors.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#161a24] p-10 text-center space-y-3">
                <p className="text-sm text-slate-200 font-medium">Nenhum Deck criado ainda.</p>
                <button
                  type="button"
                  onClick={() => setModal({ type: 'create-deck' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold"
                >
                  <Plus size={14} />
                  <span>Criar primeiro Deck (1º Andar)</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {floors.map((floor) => (
                  <div
                    key={floor.deck.id}
                    className="rounded-2xl bg-[#181c26] border border-white/[0.08] overflow-hidden"
                  >
                    <div className="px-4 py-3.5 bg-[#1e2330] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[10.5px] font-mono text-amber-300">
                          {floor.floorNumber}º ANDAR
                        </div>
                        <h3 className="text-sm font-semibold text-white">{floor.deck.name}</h3>
                        {floor.deck.description && (
                          <p className="text-xs text-slate-400 mt-0.5">{floor.deck.description}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-400 tabular-nums mr-1">
                          {floor.counts.total} cards · {floor.masteryPct}% dom.
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setModal({ type: 'create-subdeck', parentId: floor.deck.id })
                          }
                          className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <Plus size={12} />
                          <span>Quarto</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setModal({ type: 'edit-deck', deck: floor.deck })}
                          aria-label={`Editar ${floor.deck.name}`}
                          className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 flex items-center justify-center"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setModal({ type: 'delete-deck', deck: floor.deck })}
                          aria-label={`Excluir ${floor.deck.name}`}
                          className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-red-500/15 text-slate-400 hover:text-red-300 flex items-center justify-center"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="divide-y divide-white/[0.05]">
                      {floor.subdecks.map((sub) => (
                        <div
                          key={sub.deck.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedFloorId(floor.deck.id);
                              setSelectedSubdeckId(sub.deck.id);
                              setSelectedRoomId(null);
                            }}
                            className="text-left min-w-0 flex-1 flex items-center gap-3"
                          >
                            <span className="font-mono text-[11px] text-amber-300/85 bg-amber-500/10 border border-amber-400/25 px-2 py-0.5 rounded-md shrink-0">
                              {sub.roomNumber}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm text-slate-100 font-medium truncate">
                                {sub.deck.name}
                              </div>
                              <div className="text-[11px] text-slate-400 tabular-nums">
                                {sub.counts.total} cards · Piscina: {sub.counts.piscina} · Descanso:{' '}
                                {sub.counts.descanso} · Academia: {sub.counts.academia} · Estudos:{' '}
                                {sub.counts.estudos} · Enfermaria: {sub.counts.enfermaria}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setModal({
                                  type: 'create-card',
                                  deckId: sub.deck.id,
                                  room: 'checkin',
                                })
                              }
                              className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200 inline-flex items-center gap-1"
                            >
                              <Plus size={12} />
                              <span>Card</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedFloorId(floor.deck.id);
                                setSelectedSubdeckId(sub.deck.id);
                                setSelectedRoomId(null);
                              }}
                              className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-xs text-amber-200 inline-flex items-center gap-1"
                            >
                              <span>Abrir</span>
                              <ArrowRight size={11} />
                            </button>
                            {!sub.isVirtualGeneral && (
                              <button
                                type="button"
                                onClick={() => setModal({ type: 'delete-deck', deck: sub.deck })}
                                aria-label={`Excluir ${sub.deck.name}`}
                                className="w-7 h-7 rounded-lg text-slate-500 hover:text-red-300 hover:bg-red-500/15 flex items-center justify-center"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'revisoes':
        return (
          <div className="w-full max-w-[1040px] mx-auto space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06]">
              <div>
                <h2 className="text-base sm:text-lg font-medium text-slate-100">Revisões</h2>
                <p className="text-xs text-slate-400">
                  Cards agrupados pelos 5 ambientes de domínio.
                </p>
              </div>
              <button
                type="button"
                disabled={enrichedCards.length === 0}
                onClick={handleContinueStudying}
                className="h-8 px-3 rounded-lg bg-[#d9b26f] hover:bg-[#e3c287] disabled:opacity-45 text-[#15181e] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Play size={12} className="fill-current" />
                <span>Estudar Tudo ({enrichedCards.length})</span>
              </button>
            </div>

            {globalStats.counts.checkin > 0 && (
              <div className="rounded-xl bg-[#1d222b] border border-amber-200/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-xs text-slate-300">
                  <strong className="text-slate-100">{globalStats.counts.checkin}</strong> cards novos aguardando check-in.
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setStudySession({
                      title: 'Check-in · Cards Novos',
                      queue: enrichedCards.filter((c) => c.location === 'checkin'),
                    })
                  }
                  className="h-7 px-3 rounded-lg bg-amber-200/15 hover:bg-amber-200/25 text-amber-100 text-xs font-medium inline-flex items-center gap-1"
                >
                  <Play size={11} className="fill-current" />
                  <span>Check-in</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {HOTEL_ROOMS.map((room) => {
                const roomCards = enrichedCards.filter((c) => c.location === room.id);
                return (
                  <div
                    key={room.id}
                    className={`rounded-xl border p-2.5 flex flex-col gap-2.5 ${room.surfaceClass} ${room.borderClass}`}
                  >
                    <div className="rounded-lg overflow-hidden">
                      <HotelRoomSceneSvg roomId={room.id} className="w-full h-auto block" />
                    </div>
                    <div className="space-y-0.5 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <h3 className="text-[13px] font-medium text-slate-100 truncate">
                          {room.name}
                        </h3>
                        <span className="text-[10.5px] font-mono text-slate-300 tabular-nums">
                          {roomCards.length}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                        {room.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={roomCards.length === 0}
                      onClick={() =>
                        setStudySession({
                          title: `${room.name} (${room.categoryLabel})`,
                          queue: roomCards,
                        })
                      }
                      className="h-7 w-full rounded-lg bg-black/25 hover:bg-black/40 disabled:opacity-40 text-slate-200 text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors"
                    >
                      <Play size={10} className="fill-current" />
                      <span>{roomCards.length > 0 ? 'Revisar' : 'Vazia'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'estatisticas':
        return (
          <div className="w-full max-w-[1160px] mx-auto space-y-5">
            <div className="pb-4 border-b border-white/[0.07]">
              <h2 className="text-xl font-semibold text-white">Estatísticas do Hotel</h2>
              <p className="text-xs text-slate-400">
                Indicadores reais calculados exclusivamente a partir dos seus cards e revisões registradas.
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] p-4">
                <div className="text-xs text-slate-400">Total de Flashcards</div>
                <div className="text-2xl font-semibold text-white tabular-nums mt-1">
                  {globalStats.counts.total}
                </div>
              </div>
              <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] p-4">
                <div className="text-xs text-slate-400">Taxa de Acertos</div>
                <div className="text-2xl font-semibold text-emerald-300 tabular-nums mt-1">
                  {globalStats.accuracyPct !== null ? `${globalStats.accuracyPct}%` : '—'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] p-4">
                <div className="text-xs text-slate-400">Total de Respostas</div>
                <div className="text-2xl font-semibold text-amber-200 tabular-nums mt-1">
                  {globalStats.attempts}
                </div>
              </div>
              <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] p-4">
                <div className="text-xs text-slate-400">Na Piscina (Dominados)</div>
                <div className="text-2xl font-semibold text-cyan-300 tabular-nums mt-1">
                  {globalStats.counts.piscina}
                </div>
              </div>
            </div>

            {/* Distribuição pelos 5 ambientes */}
            <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] p-5 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                Ocupação por Ambiente (Salas)
              </h3>
              <div className="space-y-3">
                {HOTEL_ROOMS.map((room) => {
                  const val = globalStats.counts[room.id];
                  const pct =
                    globalStats.counts.total > 0
                      ? Math.round((val / globalStats.counts.total) * 100)
                      : 0;
                  return (
                    <div key={room.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-slate-200 font-medium">
                          {room.name}{' '}
                          <span className="text-slate-500">({room.categoryLabel})</span>
                        </span>
                        <span className={room.textClass}>
                          {val} {val === 1 ? 'card' : 'cards'} · {pct}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${room.barClass} transition-all duration-300`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-200 font-medium">
                      Recepção <span className="text-slate-500">(Aguardando check-in)</span>
                    </span>
                    <span className="text-slate-300">
                      {globalStats.counts.checkin} cards
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-slate-400 transition-all duration-300"
                      style={{
                        width: `${
                          globalStats.counts.total > 0
                            ? Math.round(
                                (globalStats.counts.checkin / globalStats.counts.total) * 100
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Desempenho por Andar */}
            <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Domínio por Andar (Deck)</h3>
              {floors.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  Adicione seu primeiro andar para acompanhar as estatísticas por deck.
                </p>
              ) : (
                <div className="space-y-3">
                  {floors.map((f) => (
                    <div
                      key={f.deck.id}
                      className="rounded-xl bg-[#12161f] border border-white/[0.06] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-slate-100 font-medium">
                          {f.floorNumber}º Andar · {f.deck.name}
                        </span>
                        <span className="text-cyan-300">{f.masteryPct}% dominado</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400"
                          style={{ width: `${f.masteryPct}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {f.counts.total} cards · Taxa de acertos:{' '}
                        {f.accuracyPct !== null ? `${f.accuracyPct}%` : 'sem revisões ainda'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );

      case 'historico':
        return (
          <div className="w-full max-w-[1160px] mx-auto space-y-5">
            <div className="pb-4 border-b border-white/[0.07]">
              <h2 className="text-xl font-semibold text-white">Histórico de Movimentações</h2>
              <p className="text-xs text-slate-400">
                Registro cronológico real das revisões e mudanças de sala dos seus flashcards.
              </p>
            </div>

            {history.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#161a24] p-12 text-center space-y-2">
                <History size={24} className="mx-auto text-slate-500" />
                <p className="text-sm text-slate-300 font-medium">
                  Nenhuma revisão registrada ainda.
                </p>
                <p className="text-xs text-slate-400">
                  Assim que você revisar flashcards no Hotel, todas as transições aparecerão aqui.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] divide-y divide-white/[0.06] overflow-hidden">
                {history.map((h) => {
                  const targetMeta = HOTEL_ROOM_MAP[h.toRoom];
                  return (
                    <div
                      key={h.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs sm:text-sm text-slate-100 font-medium truncate">
                          {h.frontPreview}
                        </p>
                        <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                          <span>{getLocationLabel(h.fromRoom)}</span>
                          <ArrowRight size={11} className="text-slate-500" />
                          <span className={`font-medium ${targetMeta.textClass}`}>
                            {targetMeta.name} ({targetMeta.categoryLabel})
                          </span>
                        </div>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0 flex items-center gap-3">
                        <span className={h.isCorrect ? 'text-emerald-400' : 'text-rose-400'}>
                          {h.isCorrect ? 'Acerto' : 'Reforço'}
                        </span>
                        <span>
                          {new Date(h.reviewedAt).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );

      case 'configuracoes':
        return (
          <div className="w-full max-w-[820px] mx-auto space-y-5">
            <div className="pb-4 border-b border-white/[0.07]">
              <h2 className="text-xl font-semibold text-white">Configurações do Hotel</h2>
              <p className="text-xs text-slate-400">
                Ajuste regras de progressão, experiência visual e backup dos seus dados.
              </p>
            </div>

            <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] p-5 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <Database size={18} className="text-amber-300 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">
                    Fonte de Persistência:{' '}
                    {dataSource === 'supabase' ? 'Supabase (Sincronizado)' : 'Armazenamento Local'}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {dataSource === 'supabase'
                      ? 'Seus decks, subdecks, flashcards e revisões estão conectados diretamente às tabelas oficiais do Supabase.'
                      : 'Seus decks, subdecks, flashcards, salas e histórico estão salvos localmente neste navegador. Faça login na sua conta no Banco de Questões para sincronizar com o Supabase.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadData()}
                className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs text-slate-200 inline-flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw size={12} />
                <span>Atualizar</span>
              </button>
            </div>

            <div className="rounded-2xl bg-[#181c26] border border-white/[0.08] divide-y divide-white/[0.06]">
              <label className="p-5 flex items-start justify-between gap-4 cursor-pointer">
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-white">
                    Progressão passo a passo
                  </div>
                  <p className="text-xs text-slate-400">
                    Ao acertar um card em Graves ou Erros, ele sobe no máximo um ambiente por revisão (Graves → Erros → Lentos → Fáceis → Dominados).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.stepByStepProgression}
                  onChange={(e) =>
                    handleUpdateSettings({ stepByStepProgression: e.target.checked })
                  }
                  className="mt-1 w-4 h-4 accent-amber-500"
                />
              </label>

              <label className="p-5 flex items-start justify-between gap-4 cursor-pointer">
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-white">
                    Cronômetro informativo na revisão
                  </div>
                  <p className="text-xs text-slate-400">
                    Exibe o tempo de resposta apenas para autoconhecimento. Nenhum card muda de sala automaticamente apenas pelo tempo decorrido.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.showTimerInReview}
                  onChange={(e) =>
                    handleUpdateSettings({ showTimerInReview: e.target.checked })
                  }
                  className="mt-1 w-4 h-4 accent-amber-500"
                />
              </label>

              <label className="p-5 flex items-start justify-between gap-4 cursor-pointer">
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-white">
                    Animações suaves de portas e transições
                  </div>
                  <p className="text-xs text-slate-400">
                    Ativa o efeito arquitetônico de abertura das portas dos quartos e transições sutis entre salas.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.enableAnimations}
                  onChange={(e) =>
                    handleUpdateSettings({ enableAnimations: e.target.checked })
                  }
                  className="mt-1 w-4 h-4 accent-amber-500"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExportJson}
                className="h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-slate-100 text-xs font-medium inline-flex items-center gap-2"
              >
                <Download size={14} className="text-amber-300" />
                <span>Exportar Backup JSON</span>
              </button>

              {dataSource === 'local' && (
                <button
                  type="button"
                  onClick={() => setModal({ type: 'clear-local' })}
                  className="h-10 px-4 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/35 text-rose-200 text-xs font-medium inline-flex items-center gap-2"
                >
                  <Trash2 size={14} />
                  <span>Limpar dados locais</span>
                </button>
              )}
            </div>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#13161c] text-slate-100 flex">
      {/* Sidebar Desktop mais estreita e leve */}
      <aside className="hidden lg:block w-52 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-56 max-w-[80vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar enxuta */}
        <header className="sticky top-0 z-30 h-12 bg-[#13161c]/90 backdrop-blur-md border-b border-white/[0.05] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-8 h-8 rounded-lg bg-white/[0.04] text-slate-300 flex items-center justify-center shrink-0"
              aria-label="Abrir menu lateral"
            >
              <Menu size={16} />
            </button>
            <div className="text-xs sm:text-[13px] font-medium text-slate-300 truncate">
              {selectedRoomId && activeSubdeck
                ? `${HOTEL_ROOM_MAP[selectedRoomId].name} · ${activeSubdeck.deck.name}`
                : activeSubdeck
                ? `Quarto ${activeSubdeck.roomNumber} · ${activeSubdeck.deck.name}`
                : NAV_ITEMS.find((n) => n.id === navSection)?.label ?? 'Hotel dos Flashcards'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {decks.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setModal({
                    type: 'create-card',
                    deckId: activeSubdeck?.deck.id ?? decks[0]?.id,
                    room: selectedRoomId ?? 'checkin',
                  })
                }
                className="h-7 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] text-slate-200 text-xs inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus size={12} />
                <span className="hidden sm:inline">Novo Card</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleContinueStudying}
              disabled={enrichedCards.length === 0}
              className="h-7 px-3 rounded-lg bg-[#d9b26f] hover:bg-[#e3c287] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#15181e] text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Play size={11} className="fill-current" />
              <span>Estudar</span>
            </button>
          </div>
        </header>

        {/* Aviso discreto de sincronização */}
        {syncError && (
          <div className="mx-4 sm:mx-6 mt-3 rounded-lg bg-amber-200/10 border border-amber-200/20 px-3.5 py-2 text-xs text-amber-100 flex items-center justify-between gap-2">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="text-amber-200 hover:text-white"
            >
              <X size={13} />
            </button>
          </div>
        )}

        <main className="flex-1 px-3 sm:px-5 lg:px-6 py-4 sm:py-5">
          {renderContent()}
        </main>
      </div>

      {/* Toast discreto */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-lg bg-[#202530] border border-white/[0.1] px-3.5 py-2 text-xs text-slate-100 shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* Sessão de Revisão em Tela Cheia */}
      {studySession && (
        <HotelStudyModal
          title={studySession.title}
          queue={studySession.queue}
          stepByStepProgression={settings.stepByStepProgression}
          showTimer={settings.showTimerInReview}
          onClose={() => setStudySession(null)}
          onAnswer={handleRecordAnswer}
        />
      )}

      {/* Modais CRUD */}
      {modal.type === 'create-deck' && (
        <DeckFormHotelModal
          mode="create"
          onClose={() => setModal({ type: 'none' })}
          onSave={handleCreateDeck}
        />
      )}
      {modal.type === 'edit-deck' && (
        <DeckFormHotelModal
          mode="edit"
          initialDeck={modal.deck}
          onClose={() => setModal({ type: 'none' })}
          onSave={(name, desc) => handleEditDeck(modal.deck, name, desc)}
        />
      )}
      {modal.type === 'create-subdeck' && (
        <SubdeckFormHotelModal
          mode="create"
          floors={floorDecksOnly}
          defaultParentId={modal.parentId}
          onClose={() => setModal({ type: 'none' })}
          onSave={handleCreateSubdeck}
        />
      )}
      {modal.type === 'edit-subdeck' && (
        <SubdeckFormHotelModal
          mode="edit"
          floors={floorDecksOnly}
          initialSubdeck={modal.subdeck}
          onClose={() => setModal({ type: 'none' })}
          onSave={(_parentId, name, desc) =>
            handleEditDeck(modal.subdeck, name, desc)
          }
        />
      )}
      {modal.type === 'create-card' && (
        <CardFormHotelModal
          mode="create"
          decks={decks}
          defaultDeckId={modal.deckId}
          defaultRoom={modal.room}
          onClose={() => setModal({ type: 'none' })}
          onSave={(payload) => handleSaveCard('create', undefined, payload)}
        />
      )}
      {modal.type === 'edit-card' && (
        <CardFormHotelModal
          mode="edit"
          decks={decks}
          initialCard={modal.card}
          defaultRoom={modal.room}
          onClose={() => setModal({ type: 'none' })}
          onSave={(payload) => handleSaveCard('edit', modal.card, payload)}
        />
      )}
      {modal.type === 'delete-deck' && (
        <ConfirmDeleteHotelModal
          title="Excluir Deck / Subdeck"
          message={`Tem certeza que deseja excluir "${modal.deck.name}"? Todos os subdecks e flashcards dentro dele também serão removidos.`}
          onClose={() => setModal({ type: 'none' })}
          onConfirm={() => handleDeleteDeck(modal.deck)}
        />
      )}
      {modal.type === 'delete-card' && (
        <ConfirmDeleteHotelModal
          title="Excluir Flashcard"
          message="Tem certeza que deseja excluir este flashcard permanentemente?"
          onClose={() => setModal({ type: 'none' })}
          onConfirm={() => handleDeleteCard(modal.card)}
        />
      )}
      {modal.type === 'clear-local' && (
        <ConfirmDeleteHotelModal
          title="Limpar dados locais do Hotel"
          message="Isso removerá todos os decks, subdecks, flashcards e histórico salvos localmente neste navegador. Essa ação não pode ser desfeita."
          onClose={() => setModal({ type: 'none' })}
          onConfirm={() => {
            const empty = createEmptyHotelStore();
            saveHotelLocalStore(empty);
            saveHotelHistory([]);
            saveHotelCardRooms({});
            setLocalStore(empty);
            setDecks([]);
            setFlashcards([]);
            setReviews([]);
            setExplicitRooms({});
            setHistory([]);
            setSelectedFloorId(null);
            setSelectedSubdeckId(null);
            setSelectedRoomId(null);
            showToast('Dados locais removidos.');
          }}
        />
      )}
    </div>
  );
}
