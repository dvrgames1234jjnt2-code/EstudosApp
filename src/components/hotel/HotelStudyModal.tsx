'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  RotateCcw,
  X,
} from 'lucide-react';
import type { FlashcardDominio } from '@/types/flashcardMemory';
import {
  HOTEL_ROOMS,
  HOTEL_ROOM_MAP,
  type HotelCardEnriched,
  type HotelRoomId,
  computeNextHotelRoom,
  getLocationLabel,
  isDominioCorrect,
} from '@/types/hotel';
import { FlashcardRichRenderer } from '@/components/flashcards/FlashcardRichRenderer';

interface HotelStudyModalProps {
  title: string;
  queue: HotelCardEnriched[];
  stepByStepProgression: boolean;
  showTimer: boolean;
  onClose: () => void;
  onAnswer: (
    item: HotelCardEnriched,
    dominio: FlashcardDominio,
    targetRoom: HotelRoomId,
    elapsedSeconds: number
  ) => Promise<void> | void;
}

const ANSWER_CHOICES: Array<{
  dominio: FlashcardDominio;
  roomId: HotelRoomId;
  shortcut: string;
  title: string;
  subtitle: string;
}> = [
  {
    dominio: 'BRANCO',
    roomId: 'enfermaria',
    shortcut: '1',
    title: 'Não soube / Deu branco',
    subtitle: 'Prioridade máxima → Enfermaria',
  },
  {
    dominio: 'ERREI',
    roomId: 'estudos',
    shortcut: '2',
    title: 'Errei',
    subtitle: 'Reforçar conteúdo → Sala de Estudos',
  },
  {
    dominio: 'ESFORCO',
    roomId: 'academia',
    shortcut: '3',
    title: 'Acertei, mas demorei',
    subtitle: 'Ganhar agilidade → Academia',
  },
  {
    dominio: 'TRANQUILO',
    roomId: 'descanso',
    shortcut: '4',
    title: 'Acertei com facilidade',
    subtitle: 'Manter revisão → Quarto de Descanso',
  },
  {
    dominio: 'DOMINADO',
    roomId: 'piscina',
    shortcut: '5',
    title: 'Dominei completamente',
    subtitle: 'Na ponta da língua → Piscina',
  },
];

export default function HotelStudyModal({
  title,
  queue,
  stepByStepProgression,
  showTimer,
  onClose,
  onAnswer,
}: HotelStudyModalProps) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [lastMoveMsg, setLastMoveMsg] = useState<{
    room: HotelRoomId;
    text: string;
  } | null>(null);
  const [results, setResults] = useState<
    Array<{
      cardId: string;
      dominio: FlashcardDominio;
      targetRoom: HotelRoomId;
      isCorrect: boolean;
    }>
  >([]);

  const currentItem = queue[index];

  // Cronômetro puramente informativo (nunca move cards automaticamente)
  useEffect(() => {
    if (finished || revealed || !showTimer) return;
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [finished, revealed, showTimer]);

  const handleSelectDominio = useCallback(
    async (dominio: FlashcardDominio) => {
      if (!currentItem || !revealed || submitting) return;
      setSubmitting(true);
      const targetRoom = computeNextHotelRoom(
        currentItem.location,
        dominio,
        stepByStepProgression
      );
      const targetMeta = HOTEL_ROOM_MAP[targetRoom];

      try {
        await onAnswer(currentItem, dominio, targetRoom, elapsed);
        setResults((prev) => [
          ...prev,
          {
            cardId: currentItem.card.id,
            dominio,
            targetRoom,
            isCorrect: isDominioCorrect(dominio),
          },
        ]);
        setLastMoveMsg({
          room: targetRoom,
          text: `Transferido para ${targetMeta.name} (${targetMeta.categoryLabel})`,
        });

        if (index + 1 >= queue.length) {
          setFinished(true);
        } else {
          setIndex((i) => i + 1);
          setRevealed(false);
          setElapsed(0);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [currentItem, revealed, submitting, stepByStepProgression, onAnswer, elapsed, index, queue.length]
  );

  // Atalhos de teclado: Espaço revela, 1–5 classifica, Esc fecha
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (finished) return;
      if (e.key === ' ' && !revealed) {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      if (revealed && ['1', '2', '3', '4', '5'].includes(e.key)) {
        const choice = ANSWER_CHOICES[Number(e.key) - 1];
        if (choice) {
          e.preventDefault();
          void handleSelectDominio(choice.dominio);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finished, revealed, onClose, handleSelectDominio]);

  const correctCount = results.filter((r) => r.isCorrect).length;
  const errorCount = results.length - correctCount;
  const sessionAccPct =
    results.length > 0 ? Math.round((correctCount / results.length) * 100) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0b0e14]/95 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`Sessão de revisão: ${title}`}
    >
      {/* Topo da Revisão */}
      <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#12161f] px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[10.5px] text-amber-300 font-medium truncate">
            Revisão · Hotel dos Flashcards
          </div>
          <h2 className="text-sm font-semibold text-white truncate">{title}</h2>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!finished && showTimer && (
            <div
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono text-slate-300 bg-white/[0.05] border border-white/[0.08] px-2.5 py-1 rounded-lg tabular-nums"
              title="Tempo de reflexão (apenas informativo — não move cards automaticamente)"
            >
              <Clock size={12} className="text-amber-300" />
              <span>
                {String(Math.floor(elapsed / 60)).padStart(2, '0')}:
                {String(elapsed % 60).padStart(2, '0')}
              </span>
            </div>
          )}

          {!finished && (
            <span className="text-xs font-mono text-slate-300 tabular-nums">
              {index + 1} / {queue.length}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Encerrar revisão"
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-slate-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      {/* Barra de progresso da fila */}
      <div className="h-1 w-full bg-white/[0.06] shrink-0">
        <div
          className="h-full bg-amber-400 transition-all duration-300"
          style={{
            width: `${
              queue.length > 0
                ? Math.round(((finished ? queue.length : index) / queue.length) * 100)
                : 0
            }%`,
          }}
        />
      </div>

      {/* Corpo */}
      <main className="flex-1 overflow-y-auto px-4 py-6 sm:py-10 flex flex-col items-center justify-center">
        {finished ? (
          <div className="w-full max-w-lg rounded-2xl bg-[#161a24] border border-white/[0.1] p-6 sm:p-8 text-center space-y-6">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center mx-auto">
              <CheckCircle2 size={28} />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xl font-semibold text-white">
                Sessão concluída!
              </h3>
              <p className="text-xs sm:text-sm text-slate-400">
                Todos os cards avaliados foram realocados nas salas correspondentes e o histórico foi salvo.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#11151d] border border-white/[0.07] p-3">
                <div className="text-[11px] text-slate-400">Revisados</div>
                <div className="text-xl font-semibold text-white tabular-nums">
                  {results.length}
                </div>
              </div>
              <div className="rounded-xl bg-[#11151d] border border-white/[0.07] p-3">
                <div className="text-[11px] text-slate-400">Acertos</div>
                <div className="text-xl font-semibold text-emerald-300 tabular-nums">
                  {correctCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#11151d] border border-white/[0.07] p-3">
                <div className="text-[11px] text-slate-400">Erros / Graves</div>
                <div className="text-xl font-semibold text-rose-300 tabular-nums">
                  {errorCount}
                </div>
              </div>
            </div>

            {sessionAccPct !== null && (
              <div className="text-xs text-slate-300 tabular-nums">
                Taxa de acertos nesta sessão:{' '}
                <strong className="text-emerald-300">{sessionAccPct}%</strong>
              </div>
            )}

            {/* Distribuição real da sessão pelos 5 ambientes */}
            <div className="flex flex-wrap justify-center gap-2">
              {HOTEL_ROOMS.map((room) => {
                const count = results.filter((r) => r.targetRoom === room.id).length;
                if (count === 0) return null;
                return (
                  <span
                    key={room.id}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium tabular-nums ${room.badgeClass}`}
                  >
                    {room.name}: {count}
                  </span>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIndex(0);
                  setRevealed(false);
                  setElapsed(0);
                  setResults([]);
                  setLastMoveMsg(null);
                  setFinished(false);
                }}
                className="h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw size={14} />
                <span>Revisar novamente</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
              >
                Voltar ao Hotel
              </button>
            </div>
          </div>
        ) : currentItem ? (
          <div className="w-full max-w-2xl space-y-5">
            {/* Feedback discreto de movimentação do card anterior */}
            {lastMoveMsg && (
              <div
                className={`rounded-xl border px-3.5 py-2 text-xs flex items-center justify-center gap-2 ${HOTEL_ROOM_MAP[lastMoveMsg.room].badgeClass}`}
              >
                <ArrowRight size={13} />
                <span>{lastMoveMsg.text}</span>
              </div>
            )}

            {/* Localização atual do card */}
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                Sala atual:{' '}
                <strong className="text-slate-200">
                  {getLocationLabel(currentItem.location)}
                </strong>
              </span>
              {stepByStepProgression && (
                <span className="text-[11px] text-amber-300/90">
                  Modo passo a passo ativo
                </span>
              )}
            </div>

            {/* Cartão Frente / Verso */}
            <div className="rounded-2xl bg-[#161a24] border border-white/[0.1] shadow-[0_24px_56px_-24px_rgba(0,0,0,0.85)] overflow-hidden">
              <div className="p-6 sm:p-8 space-y-3 border-b border-white/[0.06]">
                <div className="text-[11px] font-semibold tracking-wider text-amber-300/90">
                  FRENTE
                </div>
                <div className="text-base sm:text-xl text-white font-medium leading-relaxed">
                  <FlashcardRichRenderer
                    text={currentItem.card.front}
                    content={currentItem.card.front_content}
                  />
                </div>
              </div>

              {revealed ? (
                <div className="p-6 sm:p-8 bg-[#12161f] space-y-3">
                  <div className="text-[11px] font-semibold tracking-wider text-emerald-300/90">
                    VERSO (RESPOSTA)
                  </div>
                  <div className="text-sm sm:text-base text-slate-200 leading-relaxed">
                    <FlashcardRichRenderer
                      text={currentItem.card.back}
                      content={currentItem.card.back_content}
                    />
                  </div>
                </div>
              ) : (
                <div className="p-6 sm:p-8 bg-[#12161f] flex flex-col items-center justify-center gap-3 text-center">
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="h-11 px-6 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold inline-flex items-center gap-2 transition-colors shadow-[0_8px_22px_rgba(245,158,11,0.28)]"
                  >
                    <Eye size={16} />
                    <span>Revelar Resposta</span>
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Ou pressione a barra de espaço
                  </span>
                </div>
              )}
            </div>

            {/* Botões de classificação / mudança de sala */}
            {revealed && (
              <div className="space-y-2.5">
                <div className="text-center text-xs text-slate-400">
                  Como foi sua recuperação? Escolha o ambiente de destino:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {ANSWER_CHOICES.map((choice) => {
                    const projectedRoom = computeNextHotelRoom(
                      currentItem.location,
                      choice.dominio,
                      stepByStepProgression
                    );
                    const meta = HOTEL_ROOM_MAP[projectedRoom];

                    return (
                      <button
                        key={choice.dominio}
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleSelectDominio(choice.dominio)}
                        className={`rounded-xl border p-3 text-left flex flex-col gap-1 transition-all duration-150 hover:-translate-y-0.5 disabled:opacity-60 ${meta.surfaceClass} ${meta.borderClass}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[10.5px] font-semibold ${meta.textClass}`}>
                            {meta.name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            [{choice.shortcut}]
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-white leading-snug">
                          {choice.title}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-snug">
                          → {meta.categoryLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
