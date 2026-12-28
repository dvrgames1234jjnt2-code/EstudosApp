'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Brain,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Sparkles,
  Square,
} from 'lucide-react';
import { DeckRecord, FlashcardRecord } from '@/types/flashcardTree';
import {
  DOMINIO_OPTIONS,
  FlashcardDominio,
  FlashcardMemorySummary,
  FlashcardSessionType,
  FlashcardVisualGroup,
  LiveSessionState,
  SESSION_TYPE_OPTIONS,
  SessionFinalSummary,
} from '@/types/flashcardMemory';
import { compareSummariesDeterministic } from '@/lib/flashcardMemoryEngine';
import { collectSubtreeDeckIds } from '@/lib/flashcardTreeEngine';
import {
  apiAbandonMemorySession,
  apiFetchMemoryBundle,
  apiRespondMemoryAppearance,
  apiSetCardActive,
  apiStartMemorySession,
  MemoryDashboardBundle,
} from '@/services/flashcardMemoryClient';
import { formatDurationSeconds } from '@/types/studyPlanner';
import Flashcard3D from './Flashcard3D';
import { FlashcardRichRenderer } from './FlashcardRichRenderer';
import {
  playCardFlipSound,
  playCardRetrySound,
  playCardSuccessSound,
} from '@/lib/flashcardAudio';
import RecrutaPerformanceStage, {
  computeClampedAnchorCenter,
} from './RecrutaPerformanceReaction';

interface FlashcardMemoryWorkspaceProps {
  decks: DeckRecord[];
  flashcards: FlashcardRecord[];
}

const VISUAL_GROUP_META: {
  id: FlashcardVisualGroup;
  title: string;
  subtitle: string;
  badgeCls: string;
}[] = [
  {
    id: 'esquecendo',
    title: 'Esquecendo / precisa de atenção',
    subtitle: 'Críticos ou fracos com maior tempo sem revisão válida',
    badgeCls: 'border-rose-400/35 bg-rose-500/10 text-rose-200',
  },
  {
    id: 'em_risco',
    title: 'Em risco',
    subtitle: 'Fracos recentes ou estáveis que começaram a envelhecer',
    badgeCls: 'border-amber-400/35 bg-amber-500/10 text-amber-200',
  },
  {
    id: 'estaveis',
    title: 'Estáveis',
    subtitle: 'Recuperação tranquila recente',
    badgeCls: 'border-sky-400/35 bg-sky-500/10 text-sky-200',
  },
  {
    id: 'dominados',
    title: 'Dominados',
    subtitle: 'Avaliados na ponta da língua',
    badgeCls: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200',
  },
  {
    id: 'sem_avaliacao',
    title: 'Sem avaliação',
    subtitle: 'Ainda não avaliados em sessão oficial (não contam como esquecidos)',
    badgeCls: 'border-slate-500/35 bg-slate-500/10 text-slate-300',
  },
];

export default function FlashcardMemoryWorkspace({
  decks,
  flashcards,
}: FlashcardMemoryWorkspaceProps) {
  const [bundle, setBundle] = useState<MemoryDashboardBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filtros de sessão
  const [filterDeckId, setFilterDeckId] = useState<string>('all');
  const [limitCount, setLimitCount] = useState<number | null>(20);
  const [includeUnassessed, setIncludeUnassessed] = useState(true);
  const [showInactive, setShowInactive] = useState(false);

  // Sessão ativa em tela e resumo final
  const [liveSession, setLiveSession] = useState<LiveSessionState | null>(null);
  const [finalSummary, setFinalSummary] = useState<SessionFinalSummary | null>(null);
  const [revealed, setRevealed] = useState(false);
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
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [selectedRecruta, updateRecrutaAnchor]);

  const cardById = useMemo(() => {
    const map = new Map<string, FlashcardRecord>();
    for (const c of flashcards) map.set(c.id, c);
    return map;
  }, [flashcards]);

  const deckNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of decks) map.set(d.id, d.name);
    return map;
  }, [decks]);

  const loadBundle = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await apiFetchMemoryBundle();
      setBundle(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar Espelho de Memória.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const filteredCards = useMemo(() => {
    if (filterDeckId === 'all') return flashcards;
    const ids = new Set(collectSubtreeDeckIds(decks, filterDeckId));
    return flashcards.filter((c) => ids.has(c.deck_id));
  }, [flashcards, decks, filterDeckId]);

  const cardRows = useMemo(() => {
    const summaries = bundle?.summaries ?? {};
    return filteredCards
      .map((card) => {
        const sum: FlashcardMemorySummary = summaries[card.id] ?? {
          card_id: card.id,
          dominio_atual: null,
          estado_memoria: 'SEM_AVALIACAO',
          estado_grave: false,
          grave_desde: null,
          grave_motivo: null,
          grave_recuperacoes: 0,
          grave_resolvido_em: null,
          ultima_revisao_valida: null,
          hours_since_last_review: null,
          natural_band: 'SEM_HISTORICO',
          natural_band_label: 'Sem avaliação',
          interpretation_label: 'Card ainda sem avaliação oficial.',
          visual_group: 'sem_avaliacao',
          priority_level: 11,
          total_revisoes_validas: 0,
          total_erros: 0,
          total_brancos: 0,
          total_esforco: 0,
          total_tranquilo: 0,
          total_dominado: 0,
          official_recovery_rate_pct: null,
          ativo: true,
        };
        return { card, summary: sum };
      })
      .filter((r) => (showInactive ? true : r.summary.ativo))
      .sort((a, b) => compareSummariesDeterministic(a.summary, b.summary));
  }, [filteredCards, bundle?.summaries, showInactive]);

  // Totais por estado (sem duplicar contagem de graves no total geral)
  const stateCounts = useMemo(() => {
    const activeRows = cardRows.filter((r) => r.summary.ativo);
    const counts = {
      total: activeRows.length,
      critico: 0,
      fraco: 0,
      estavel: 0,
      dominado: 0,
      sem_avaliacao: 0,
      graves: 0,
    };
    for (const { summary } of activeRows) {
      if (summary.estado_memoria === 'CRITICO') counts.critico += 1;
      else if (summary.estado_memoria === 'FRACO') counts.fraco += 1;
      else if (summary.estado_memoria === 'ESTAVEL') counts.estavel += 1;
      else if (summary.estado_memoria === 'DOMINADO') counts.dominado += 1;
      else counts.sem_avaliacao += 1;

      if (summary.estado_grave) counts.graves += 1;
    }
    return counts;
  }, [cardRows]);

  const handleStartSession = async (tipoSessao: FlashcardSessionType) => {
    setBusy(true);
    setErrorMsg(null);
    setFinalSummary(null);
    try {
      const res = await apiStartMemorySession({
        tipoSessao,
        deckId: filterDeckId === 'all' ? null : filterDeckId,
        includeSubdecks: true,
        includeUnassessed,
        limit: limitCount,
      });
      if (res.live.session.quantidade_original === 0) {
        setErrorMsg(
          'Nenhum card elegível encontrado para este objetivo e filtro. Ajuste o deck ou tente outra sessão.'
        );
        return;
      }
      setRevealed(false);
      setLiveSession(res.live);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível iniciar a sessão.');
    } finally {
      setBusy(false);
    }
  };

  const currentPendingAppearance = useMemo(() => {
    if (!liveSession) return null;
    return (
      liveSession.appearances
        .filter((a) => a.status === 'PENDENTE')
        .sort((a, b) => a.ordem_fila - b.ordem_fila)[0] ?? null
    );
  }, [liveSession]);

  const handleAnswer = useCallback(
    async (resposta: FlashcardDominio | null, skip = false) => {
      if (!liveSession || !currentPendingAppearance || busy) return;
      if (!skip && resposta) {
        recrutaSeqRef.current += 1;
        const nextSeq = recrutaSeqRef.current;
        setPressedDominio({ level: resposta, seq: nextSeq });
        setSelectedRecruta({ level: resposta, seq: nextSeq });
        updateRecrutaAnchor(resposta);
      }
      setBusy(true);
      setErrorMsg(null);
      try {
        const res = await apiRespondMemoryAppearance({
          sessionId: liveSession.session.id,
          appearanceId: currentPendingAppearance.id,
          resposta,
          skip,
        });
        if (!skip && resposta) {
          if (resposta === 'ERREI' || resposta === 'BRANCO') {
            playCardRetrySound();
          } else {
            playCardSuccessSound();
          }
        }
        setRevealed(false);
        setLiveSession(res.live);
        if (res.finalSummary) {
          setFinalSummary(res.finalSummary);
          setSelectedRecruta(null);
          setPressedDominio(null);
          setRecrutaAnchorPx(null);
          void loadBundle();
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao registrar resposta.');
      } finally {
        setBusy(false);
      }
    },
    [liveSession, currentPendingAppearance, busy, loadBundle, updateRecrutaAnchor]
  );

  const handleAbandon = async () => {
    if (!liveSession || busy) return;
    setBusy(true);
    try {
      const res = await apiAbandonMemorySession(liveSession.session.id);
      setLiveSession(res.live);
      setFinalSummary(res.finalSummary);
      void loadBundle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao encerrar sessão.');
    } finally {
      setBusy(false);
    }
  };

  // Atalhos de teclado 1-5 e Espaço na sessão
  useEffect(() => {
    if (!liveSession || finalSummary || !currentPendingAppearance) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setRevealed((v) => !v);
        return;
      }
      if (!revealed) return;
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
      if (idx >= 0) {
        e.preventDefault();
        void handleAnswer(DOMINIO_OPTIONS[idx].id, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [liveSession, finalSummary, currentPendingAppearance, revealed, handleAnswer]);

  // ──────────────────────────────────────────────────────────────────────────────
  // TELA 3: RESUMO FINAL DA SESSÃO (Oficial separado de Reforço)
  // ──────────────────────────────────────────────────────────────────────────────
  if (finalSummary) {
    const suggestedMeta = SESSION_TYPE_OPTIONS.find(
      (s) => s.id === finalSummary.suggestedNextSession
    );
    return (
      <div className="card-editorial p-6 space-y-6 max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div>
            <span className="text-[10px] uppercase tracking-[0.16em] text-slate-400 font-light">
              {finalSummary.status === 'CONCLUIDA' ? 'Sessão Concluída' : 'Sessão Encerrada (Abandonada)'}
            </span>
            <h2 className="text-xl font-extralight tracking-tight text-white mt-0.5">
              Resumo da Recuperação
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="card-carton px-3 py-1.5 bg-[#0b1222] text-xs font-mono font-light text-slate-200 inline-flex items-center gap-1.5">
              <Clock size={12} className="text-sky-400" />
              {formatDurationSeconds(finalSummary.durationSeconds)}
            </span>
            <button
              type="button"
              onClick={() => {
                setFinalSummary(null);
                setLiveSession(null);
              }}
              className="btn-carton px-4 py-1.5 bg-blue-600/85 hover:bg-blue-500 border-blue-400/50 text-xs font-light text-white"
            >
              Voltar ao Espelho
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Bloco A: Desempenho Oficial */}
          <div className="card-carton bg-[#0a101e] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-light text-white flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-400" />
                Desempenho Oficial (1ª resposta)
              </h3>
              <span className="text-xs font-mono text-emerald-300">
                {finalSummary.officialRecoveryRatePct !== null
                  ? `${finalSummary.officialRecoveryRatePct}% recup.`
                  : '—'}
              </span>
            </div>
            <p className="text-[11px] font-light text-slate-400">
              Originais revisados: {finalSummary.officialAnsweredCount} de{' '}
              {finalSummary.originalCardsTotal}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {DOMINIO_OPTIONS.map((opt) => (
                <div
                  key={opt.id}
                  className="rounded-lg bg-[#0d1527] border border-white/[0.06] px-2.5 py-2 flex items-center justify-between"
                >
                  <span className="font-light text-slate-300">{opt.shortLabel}</span>
                  <span className="font-mono text-white">
                    {finalSummary.officialCounts[opt.id]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Bloco B: Reforço na Sessão (Reaparições) */}
          <div className="card-carton bg-[#0a101e] p-5 space-y-4">
            <h3 className="text-sm font-light text-white flex items-center gap-2">
              <Flame size={15} className="text-amber-400" />
              Reforço na Sessão (Reaparições)
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg bg-[#0d1527] border border-white/[0.06] p-2.5">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Reaparições
                </span>
                <span className="text-lg font-extralight text-white">
                  {finalSummary.reinforcementAnsweredCount} /{' '}
                  {finalSummary.reinforcementAppearancesTotal}
                </span>
              </div>
              <div className="rounded-lg bg-[#0d1527] border border-white/[0.06] p-2.5">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Precisaram reforço
                </span>
                <span className="text-lg font-extralight text-amber-300">
                  {finalSummary.cardsNeedingReinforcementCount}
                </span>
              </div>
              <div className="rounded-lg bg-[#0d1527] border border-white/[0.06] p-2.5">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Atingiram gravidade
                </span>
                <span className="text-lg font-extralight text-rose-300">
                  {finalSummary.cardsTriggeringGravityCount}
                </span>
              </div>
              <div className="rounded-lg bg-[#0d1527] border border-white/[0.06] p-2.5">
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Sinais de recuperação
                </span>
                <span className="text-lg font-extralight text-emerald-300">
                  {finalSummary.cardsShowingRecoverySignalCount}
                </span>
              </div>
            </div>
          </div>
        </div>

        {suggestedMeta && (
          <div className="rounded-xl bg-[#090f1d] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] uppercase tracking-[0.14em] text-slate-400">
                Sugestão opcional (sem agendamento)
              </span>
              <p className="text-xs font-light text-slate-200 mt-0.5">
                Próxima sessão sugerida: <strong className="font-normal text-white">{suggestedMeta.label}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleStartSession(suggestedMeta.id)}
              className="btn-carton px-3.5 py-1.5 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-light text-white inline-flex items-center gap-1.5"
            >
              <Play size={12} />
              Iniciar agora
            </button>
          </div>
        )}
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────────
  // TELA 2: SESSÃO ATIVA (BARALHO VIVO)
  // ──────────────────────────────────────────────────────────────────────────────
  if (liveSession && currentPendingAppearance) {
    const card = cardById.get(currentPendingAppearance.card_id);
    const cardSum = bundle?.summaries[currentPendingAppearance.card_id];
    const sessionCard = liveSession.sessionCards.find(
      (sc) => sc.id === currentPendingAppearance.session_card_id
    );
    const originalsAnswered = liveSession.appearances.filter(
      (a) => a.tipo === 'ORIGINAL' && a.status !== 'PENDENTE'
    ).length;
    const pendingReinforcements = liveSession.appearances.filter(
      (a) => a.tipo !== 'ORIGINAL' && a.status === 'PENDENTE'
    ).length;
    const isReinforcement = currentPendingAppearance.tipo !== 'ORIGINAL';
    const isGrave = Boolean(
      sessionCard?.grave_detectado_na_sessao || cardSum?.estado_grave
    );

    return (
      <div className="card-editorial p-6 space-y-5 max-w-3xl mx-auto">
        {/* Topo: progresso separado e controles */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="card-carton px-2.5 py-1 bg-[#0b1222] text-[11px] font-light text-sky-200">
              Originais: {originalsAnswered} / {liveSession.session.quantidade_original}
            </span>
            <span className="card-carton px-2.5 py-1 bg-[#0b1222] text-[11px] font-light text-amber-200">
              Reforços pendentes: {pendingReinforcements}
            </span>
            {isGrave && (
              <span className="card-carton px-2.5 py-1 bg-rose-950/70 border-rose-400/50 text-[11px] font-light text-rose-200 inline-flex items-center gap-1">
                <ShieldAlert size={12} />
                Grave
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLiveSession(null)}
              className="btn-carton px-3 py-1 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-light text-slate-300"
            >
              Pausar
            </button>
            <button
              type="button"
              onClick={() => void handleAbandon()}
              disabled={busy}
              className="btn-carton px-3 py-1 bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-xs font-light text-rose-200 inline-flex items-center gap-1"
            >
              <Square size={11} />
              Encerrar
            </button>
          </div>
        </div>

        {/* Feedback da resposta anterior */}
        {liveSession.lastFeedback && (
          <div
            className={`rounded-xl border px-3.5 py-2 text-xs font-light flex items-center justify-between gap-2 ${
              liveSession.lastFeedback.graveTriggered
                ? 'bg-rose-950/45 border-rose-400/40 text-rose-200'
                : 'bg-[#090f1d] border-white/[0.07] text-slate-300'
            }`}
          >
            <span>{liveSession.lastFeedback.message}</span>
            {liveSession.lastFeedback.graveTriggered && (
              <span className="text-[11px] text-rose-300">
                Gravidade detectada: +2 reforços agendados
              </span>
            )}
          </div>
        )}

        {/* Aviso explícito de reaparição */}
        {isReinforcement && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-3.5 py-2 text-xs font-light text-amber-200 flex items-center gap-2">
            <RotateCcw size={13} />
            <span>
              Aparição de reforço ({currentPendingAppearance.tipo}) — não altera seu domínio oficial.
            </span>
          </div>
        )}

        {/* Card atual com Flashcard3D (giro 180° + inclinação 3D + baralho) */}
        {card ? (
          <Flashcard3D
            front={
              <FlashcardRichRenderer
                text={card.front}
                content={card.front_content}
              />
            }
            back={
              <FlashcardRichRenderer
                text={card.back}
                content={card.back_content}
              />
            }
            flipped={revealed}
            onFlip={(next) => {
              playCardFlipSound();
              setRevealed(next);
            }}
            frontLabel={`${deckNameById.get(card.deck_id) ?? 'Deck'} · ${
              cardSum?.natural_band_label ?? 'Sem avaliação'
            }`}
            backLabel={
              isReinforcement
                ? `Reforço (${currentPendingAppearance.tipo})`
                : 'Resposta Oficial'
            }
            cardCounter={`${originalsAnswered + (isReinforcement ? 0 : 1)} / ${
              liveSession.session.quantidade_original
            }`}
            statusLabel={
              isGrave
                ? 'Grave'
                : cardSum?.estado_memoria && cardSum.estado_memoria !== 'SEM_AVALIACAO'
                ? cardSum.estado_memoria
                : undefined
            }
            statusTone={
              isGrave || cardSum?.estado_memoria === 'CRITICO'
                ? 'learning'
                : cardSum?.estado_memoria === 'DOMINADO'
                ? 'mastered'
                : cardSum?.estado_memoria === 'ESTAVEL'
                ? 'reviewing'
                : 'neutral'
            }
            stackDepth={
              pendingReinforcements > 0
                ? 2
                : liveSession.session.quantidade_original - originalsAnswered > 1
                ? 1
                : 0
            }
            hint="Toque no cartão ou pressione Espaço para virar"
          />
        ) : (
          <div className="card-carton bg-[#0a101e] p-6 min-h-[200px] flex items-center justify-center">
            <p className="text-xs text-slate-400">
              Este card foi removido da árvore principal; pule esta aparição para preservar o histórico.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          {!revealed ? (
            <button
              type="button"
              onClick={() => {
                playCardFlipSound();
                setRevealed(true);
              }}
              className="btn-carton px-4 py-2 bg-blue-600/85 hover:bg-blue-500 border-blue-400/50 text-xs font-light text-white inline-flex items-center gap-2"
            >
              <Eye size={14} />
              Virar carta (Espaço)
            </button>
          ) : (
            <span className="text-[11px] font-light text-slate-400">
              Avalie sua recuperação (atalhos 1–5):
            </span>
          )}

          <button
            type="button"
            onClick={() => void handleAnswer(null, true)}
            disabled={busy}
            className="text-xs font-light text-slate-400 hover:text-white inline-flex items-center gap-1"
          >
            <SkipForward size={13} />
            Pular
          </button>
        </div>

        {/* 5 opções de domínio + palco flutuante do Recruta */}
        <div ref={ratingWrapRef} className="relative pt-1">
          <RecrutaPerformanceStage
            selectedLevel={selectedRecruta?.level ?? null}
            triggerSeq={selectedRecruta?.seq ?? 0}
            anchorLeftPx={recrutaAnchorPx}
            sizePx={68}
          />
          {revealed && (
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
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
                    disabled={busy}
                    aria-pressed={isSelected}
                    onClick={() => void handleAnswer(opt.id, false)}
                    className={`btn-carton p-3 text-left flex flex-col justify-between gap-1.5 ${
                      opt.btnCls
                    } ${isPressed ? 'recruta-btn-press' : ''}`}
                  >
                    <span className="text-[10px] font-mono opacity-70">[{opt.shortcut}]</span>
                    <span className="text-xs font-light leading-snug">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────────────────────────
  // TELA 1: ESPELHO DE MEMÓRIA (VISÃO PRINCIPAL)
  // ──────────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      {/* Banner de retomada de sessão ativa */}
      {bundle?.activeSession && (
        <div className="card-carton bg-sky-950/35 border-sky-400/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-light text-sky-100">
            <Brain size={16} className="text-sky-300" />
            <span>
              Sessão em andamento ({bundle.activeSession.session.quantidade_original} cards originais).
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRevealed(false);
                setFinalSummary(null);
                setLiveSession(bundle.activeSession);
              }}
              className="btn-carton px-3.5 py-1.5 bg-sky-600/90 hover:bg-sky-500 border-sky-400/50 text-xs font-light text-white inline-flex items-center gap-1.5"
            >
              <Play size={12} />
              Retomar sessão
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-950/40 border border-rose-500/35 px-4 py-2.5 text-xs font-light text-rose-200 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Resumo de estados + Graves (sem duplicar contagem no total geral) */}
      <div className="card-editorial p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-light tracking-tight text-white flex items-center gap-2">
              <Brain size={17} className="text-sky-400" />
              Espelho de Memória (v2.0)
            </h2>
            <p className="text-[11px] font-light text-slate-400 mt-0.5">
              Estado observado do conhecimento — você escolhe quando e o que recuperar, sem agenda obrigatória.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadBundle()}
            disabled={loading}
            className="btn-carton px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-light text-slate-300 inline-flex items-center gap-1.5"
          >
            {loading ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            Atualizar
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="card-carton bg-[#0b1222] p-3 text-center">
            <span className="block text-xl font-extralight text-white">{stateCounts.total}</span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Total ativos</span>
          </div>
          <div className="card-carton bg-[#0b1222] p-3 text-center">
            <span className="block text-xl font-extralight text-rose-300">{stateCounts.critico}</span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Críticos</span>
          </div>
          <div className="card-carton bg-[#0b1222] p-3 text-center">
            <span className="block text-xl font-extralight text-amber-300">{stateCounts.fraco}</span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Fracos</span>
          </div>
          <div className="card-carton bg-[#0b1222] p-3 text-center">
            <span className="block text-xl font-extralight text-sky-300">{stateCounts.estavel}</span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Estáveis</span>
          </div>
          <div className="card-carton bg-[#0b1222] p-3 text-center">
            <span className="block text-xl font-extralight text-emerald-300">{stateCounts.dominado}</span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-slate-400 font-light">Dominados</span>
          </div>
          <div className="card-carton bg-rose-950/30 border-rose-400/40 p-3 text-center">
            <span className="block text-xl font-extralight text-rose-200">{stateCounts.graves}</span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-rose-300/90 font-light">
              Graves (sinal)
            </span>
          </div>
        </div>
      </div>

      {/* Controles e 6 tipos de sessão */}
      <div className="card-editorial p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-light text-slate-300 flex items-center gap-2">
            <Sparkles size={14} className="text-amber-300" />
            Escolha o objetivo da sessão
          </span>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={filterDeckId}
              onChange={(e) => setFilterDeckId(e.target.value)}
              className="rounded-lg bg-[#090e1a] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-slate-200 focus:outline-none"
            >
              <option value="all">Todos os decks</option>
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={limitCount === null ? 'unlimited' : String(limitCount)}
              onChange={(e) =>
                setLimitCount(e.target.value === 'unlimited' ? null : Number(e.target.value))
              }
              className="rounded-lg bg-[#090e1a] border border-white/[0.1] px-2.5 py-1.5 text-xs font-light text-slate-200 focus:outline-none"
            >
              <option value="10">10 originais</option>
              <option value="20">20 originais</option>
              <option value="30">30 originais</option>
              <option value="50">50 originais</option>
              <option value="unlimited">Sem limite</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-[11px] font-light text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeUnassessed}
                onChange={(e) => setIncludeUnassessed(e.target.checked)}
                className="rounded border-white/20 bg-[#090e1a]"
              />
              Incluir sem avaliação
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SESSION_TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={busy}
              onClick={() => void handleStartSession(opt.id)}
              className={`btn-carton p-3.5 text-left space-y-1 ${opt.accentCls}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-normal text-white">{opt.label}</span>
                <Play size={12} className="shrink-0 opacity-80" />
              </div>
              <p className="text-[11px] font-light opacity-80 leading-snug">{opt.description}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Grupos visuais (ordem determinística) */}
      <div className="card-editorial p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-light text-slate-300 flex items-center gap-2">
            <Layers size={14} className="text-sky-400" />
            Mapa Determinístico de Memória ({cardRows.length} cards)
          </span>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-light text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded border-white/20 bg-[#090e1a]"
            />
            Mostrar inativos/arquivados
          </label>
        </div>

        {VISUAL_GROUP_META.map((grp) => {
          const rows = cardRows.filter((r) => r.summary.visual_group === grp.id);
          if (rows.length === 0) return null;
          return (
            <div key={grp.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] pb-1.5">
                <div>
                  <span className="text-xs font-normal text-white">{grp.title}</span>
                  <span className="ml-2 text-[11px] font-light text-slate-500">{grp.subtitle}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] ${grp.badgeCls}`}>
                  {rows.length}
                </span>
              </div>

              <div className="divide-y divide-white/[0.04]">
                {rows.slice(0, 12).map(({ card, summary }) => (
                  <div
                    key={card.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {summary.estado_grave && (
                          <span className="px-1.5 py-0.5 rounded border border-rose-400/45 bg-rose-500/15 text-[10px] text-rose-200 inline-flex items-center gap-1 shrink-0">
                            <AlertTriangle size={10} />
                            Grave
                          </span>
                        )}
                        <span className="font-light text-white truncate">{card.front}</span>
                      </div>
                      <span className="text-[11px] font-light text-slate-500">
                        {deckNameById.get(card.deck_id) ?? 'Deck'} · {summary.interpretation_label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-light text-slate-400">
                        {summary.natural_band_label}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiSetCardActive(card.id, !summary.ativo);
                          void loadBundle();
                        }}
                        className="p-1 rounded text-slate-500 hover:text-amber-300"
                        title={summary.ativo ? 'Arquivar/Inativar' : 'Reativar'}
                      >
                        <Archive size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
