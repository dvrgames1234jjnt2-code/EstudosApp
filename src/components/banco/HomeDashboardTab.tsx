'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Lock,
  RefreshCw,
  RotateCw,
  Target,
} from 'lucide-react';
import {
  computeStudyMetrics,
  DAILY_BIBLE_VERSES,
  formatLocalDateKey,
  getDailyVerseIndex,
  getFormattedDatePt,
  getGreetingByHour,
  getWeekdayNamePt,
  type RawAnswerHistoryRow,
} from '@/lib/homeDashboardData';
import {
  formatDateBrShort,
  formatDurationSeconds,
  getDifficultyMetaPlan,
  getNextReviewUrgency,
  getStatusMeta,
  type StudyPlanEntry,
} from '@/types/studyPlanner';
import CuteStudyMascot from './CuteStudyMascot';

interface HomeDashboardTabProps {
  userName: string;
  isLoggedIn: boolean;
  isAdmin: boolean;
  totalQuestionsCount: number;
  rawAnswerRows: RawAnswerHistoryRow[];
  studyEntries: StudyPlanEntry[];
  onOpenAuth: () => void;
  onGoToQuestoes: () => void;
  onGoToPlanner: () => void;
  onGoToFlashcards?: () => void;
}

interface DayActivityDetail {
  questionsTotal: number;
  questionsCorrect: number;
  plannerSessions: number;
  plannerActiveSeconds: number;
  completedEntriesCount: number;
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const CALENDAR_WEEKDAYS_PT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export default function HomeDashboardTab({
  userName,
  isLoggedIn,
  isAdmin,
  totalQuestionsCount,
  rawAnswerRows,
  studyEntries,
  onOpenAuth,
  onGoToQuestoes,
  onGoToPlanner,
  onGoToFlashcards,
}: HomeDashboardTabProps) {
  const [now, setNow] = useState<Date | null>(null);
  const [dailyWindowDays, setDailyWindowDays] = useState<14 | 30>(14);
  const [weekdayRange, setWeekdayRange] = useState<'7d' | '30d' | 'all'>('30d');
  const [hoveredDailyIdx, setHoveredDailyIdx] = useState<number | null>(null);
  const [hoveredWeekdayIdx, setHoveredWeekdayIdx] = useState<number | null>(null);
  const [verseOffset, setVerseOffset] = useState(0);

  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>({
    year: 2026,
    month: 0,
  });
  const [selectedDayKey, setSelectedDayKey] = useState<string>('');

  // Sincroniza data/hora local apenas após a hidratação no navegador para evitar hydration mismatch por fuso horário
  useEffect(() => {
    const syncLocalClock = () => {
      const current = new Date();
      setNow(current);
      setCalendarMonth({ year: current.getFullYear(), month: current.getMonth() });
      setSelectedDayKey((prev) => prev || formatLocalDateKey(current));
    };

    const initTimer = window.setTimeout(syncLocalClock, 0);
    const intervalTimer = window.setInterval(() => {
      setNow(new Date());
    }, 60000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalTimer);
    };
  }, []);

  const todayKey = useMemo(() => (now ? formatLocalDateKey(now) : ''), [now]);
  const greeting = useMemo(() => (now ? getGreetingByHour(now.getHours()) : 'Olá'), [now]);
  const weekdayName = useMemo(() => (now ? getWeekdayNamePt(now) : 'Hoje'), [now]);
  const fullDateStr = useMemo(() => (now ? getFormattedDatePt(now) : 'Painel de estudos'), [now]);

  const baseVerseIdx = useMemo(() => (now ? getDailyVerseIndex(now) : 0), [now]);
  const activeVerseIdx =
    (baseVerseIdx + verseOffset) % DAILY_BIBLE_VERSES.length;
  const activeVerse = DAILY_BIBLE_VERSES[activeVerseIdx];

  // Mapa completo de atividade diária (Questões + Plano de Estudos)
  const { dayActivityMap, plannerStudyDateKeys } = useMemo(() => {
    const map = new Map<string, DayActivityDetail>();
    const plannerDates = new Set<string>();

    const ensure = (key: string): DayActivityDetail => {
      let item = map.get(key);
      if (!item) {
        item = {
          questionsTotal: 0,
          questionsCorrect: 0,
          plannerSessions: 0,
          plannerActiveSeconds: 0,
          completedEntriesCount: 0,
        };
        map.set(key, item);
      }
      return item;
    };

    for (const row of rawAnswerRows) {
      const key = String(row.data ?? '').trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
      const item = ensure(key);
      item.questionsTotal += 1;
      if (String(row.correto ?? '').trim().toLowerCase() === 'sim') {
        item.questionsCorrect += 1;
      }
    }

    for (const entry of studyEntries) {
      if (entry.actualDate && /^\d{4}-\d{2}-\d{2}$/.test(entry.actualDate)) {
        plannerDates.add(entry.actualDate);
        ensure(entry.actualDate).completedEntriesCount += 1;
      }
      for (const s of entry.sessions) {
        const sKey = String(s.endedAt || s.startedAt).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(sKey)) continue;
        plannerDates.add(sKey);
        const item = ensure(sKey);
        item.plannerSessions += 1;
        item.plannerActiveSeconds += s.activeSeconds || 0;
      }
    }

    return {
      dayActivityMap: map,
      plannerStudyDateKeys: Array.from(plannerDates),
    };
  }, [rawAnswerRows, studyEntries]);

  const metrics = useMemo(
    () =>
      computeStudyMetrics(rawAnswerRows, {
        dailyWindowDays,
        weekdayRange,
        now: now ?? new Date(Date.UTC(2026, 0, 1, 12, 0, 0)),
        extraStudyDateKeys: plannerStudyDateKeys,
      }),
    [rawAnswerRows, dailyWindowDays, weekdayRange, now, plannerStudyDateKeys]
  );

  // Matriz do calendário mensal (Seg -> Dom)
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(calendarMonth.year, calendarMonth.month, 1, 12, 0, 0);
    const jsDay = firstOfMonth.getDay(); // 0=Dom, 1=Seg...
    const leadingBlanks = jsDay === 0 ? 6 : jsDay - 1;
    const daysInMonth = new Date(
      calendarMonth.year,
      calendarMonth.month + 1,
      0,
      12,
      0,
      0
    ).getDate();

    const cells: Array<{
      dateKey: string | null;
      dayNum: number | null;
      detail: DayActivityDetail | null;
      isToday: boolean;
    }> = [];

    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push({ dateKey: null, dayNum: null, detail: null, isToday: false });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const mm = String(calendarMonth.month + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      const key = `${calendarMonth.year}-${mm}-${dd}`;
      cells.push({
        dateKey: key,
        dayNum: day,
        detail: dayActivityMap.get(key) ?? null,
        isToday: key === todayKey,
      });
    }

    return cells;
  }, [calendarMonth, dayActivityMap, todayKey]);

  const monthStudiedDaysCount = useMemo(
    () =>
      calendarCells.filter(
        (c) =>
          c.detail !== null &&
          (c.detail.questionsTotal > 0 ||
            c.detail.plannerSessions > 0 ||
            c.detail.completedEntriesCount > 0)
      ).length,
    [calendarCells]
  );

  const selectedDayDetail = useMemo(
    () => dayActivityMap.get(selectedDayKey) ?? null,
    [dayActivityMap, selectedDayKey]
  );

  // Revisões próximas / atrasadas para ficar de olho ("De Olho na Próxima Revisão")
  const upcomingReviews = useMemo(() => {
    return studyEntries
      .map((entry) => ({
        entry,
        urgency: getNextReviewUrgency(entry.nextReviewDate, todayKey),
      }))
      .filter(
        ({ urgency }) =>
          urgency.kind === 'overdue' ||
          urgency.kind === 'today' ||
          (urgency.diffDays !== null && urgency.diffDays <= 7)
      )
      .sort((a, b) => (a.urgency.diffDays ?? 999) - (b.urgency.diffDays ?? 999))
      .slice(0, 5);
  }, [studyEntries, todayKey]);

  const maxDailyCount = useMemo(() => {
    const peak = metrics.dailySeries.reduce(
      (max, item) => Math.max(max, item.total),
      0
    );
    return Math.max(peak, 4);
  }, [metrics.dailySeries]);

  const maxWeekdayCount = useMemo(() => {
    const peak = metrics.weekdayBuckets.reduce(
      (max, item) => Math.max(max, item.total),
      0
    );
    return Math.max(peak, 4);
  }, [metrics.weekdayBuckets]);

  const hoveredDaily =
    hoveredDailyIdx !== null ? metrics.dailySeries[hoveredDailyIdx] ?? null : null;
  const hoveredWeekday =
    hoveredWeekdayIdx !== null
      ? metrics.weekdayBuckets[hoveredWeekdayIdx] ?? null
      : null;

  const shiftCalendarMonth = (delta: number) => {
    setCalendarMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1, 12, 0, 0);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  return (
    <div className="w-full max-w-[1360px] mx-auto space-y-6 pb-8">
      {/* ── BLOCO HERO: SAUDAÇÃO + DIA DA SEMANA + MINIFIGURA FOFA ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-blue-300 font-medium">
                <Calendar size={13} />
                <span>{weekdayName}</span>
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>{fullDateStr}</span>
              {totalQuestionsCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="tabular-nums">
                    {totalQuestionsCount} questões no banco
                  </span>
                </>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
              {greeting}, {userName}.
            </h2>

            <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
              {metrics.studiedToday
                ? metrics.todayCount > 0
                  ? `Hoje (${weekdayName.toLowerCase()}) você já resolveu ${metrics.todayCount} ${
                      metrics.todayCount === 1 ? 'questão' : 'questões'
                    } com ${
                      metrics.todayCount > 0
                        ? Math.round((metrics.todayCorrect / metrics.todayCount) * 100)
                        : 0
                    }% de acerto.`
                  : `Hoje (${weekdayName.toLowerCase()}) você já registrou estudo no seu plano. Continue firme!`
                : metrics.currentStreak > 0
                ? `Sua sequência está em ${metrics.currentStreak} ${
                    metrics.currentStreak === 1 ? 'dia consecutivo' : 'dias consecutivos'
                  }. Resolva questões ou conclua um estudo hoje para manter o ritmo.`
                : isLoggedIn
                ? 'Comece uma bateria de questões ou programe sua rotina no Plano de Estudos para iniciar sua sequência.'
                : 'Entre na sua conta para sincronizar questões ou use o Plano de Estudos e acompanhe seu calendário diário.'}
            </p>

            {/* Ações principais */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onGoToQuestoes}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Target size={14} />
                <span>Ir para Questões</span>
                <ArrowRight size={13} />
              </button>

              <button
                type="button"
                onClick={onGoToPlanner}
                className="px-4 py-2 rounded-lg border border-white/[0.1] bg-[#181a1f] hover:bg-white/[0.06] text-slate-100 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <CalendarClock size={14} className="text-emerald-400" />
                <span>Plano de Estudos</span>
              </button>

              {!isLoggedIn && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3.5 py-2 rounded-lg border border-white/[0.08] bg-[#181a1f] hover:bg-white/[0.06] text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Lock size={12} />
                  <span>Entrar</span>
                </button>
              )}

              {isAdmin && onGoToFlashcards && (
                <button
                  type="button"
                  onClick={onGoToFlashcards}
                  className="px-4 py-2 rounded-lg border border-white/[0.09] bg-[#181a1f] hover:bg-white/[0.06] text-slate-200 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCw size={13} className="text-blue-400" />
                  <span>Flashcards</span>
                </button>
              )}
            </div>
          </div>

          <div className="shrink-0 flex justify-end">
            <CuteStudyMascot
              userName={userName}
              greeting={greeting}
              currentStreak={metrics.currentStreak}
              todayCount={metrics.todayCount}
              studiedToday={metrics.studiedToday}
            />
          </div>
        </div>
      </section>

      {/* ── MENSAGEM BÍBLICA DO DIA + CALENDÁRIO DE DIAS CONSECUTIVOS ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Mensagem Bíblica Diária */}
        <section className="lg:col-span-5 rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <BookOpen size={14} className="text-amber-300 shrink-0" />
              <span className="font-medium text-slate-200">Palavra do Dia</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>{activeVerse.theme}</span>
            </div>

            <div className="flex items-center gap-2">
              {verseOffset !== 0 && (
                <button
                  type="button"
                  onClick={() => setVerseOffset(0)}
                  className="text-[11px] text-blue-300 hover:text-blue-200 whitespace-nowrap"
                >
                  Hoje
                </button>
              )}
              <button
                type="button"
                onClick={() => setVerseOffset((v) => v + 1)}
                title="Ler outro versículo"
                className="px-2.5 py-1 rounded-lg border border-white/[0.08] bg-[#181a1f] hover:bg-white/[0.06] text-[11px] text-slate-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw size={11} />
                <span>Outro versículo</span>
              </button>
            </div>
          </div>

          <blockquote className="space-y-3 py-1">
            <p className="text-base sm:text-lg font-normal text-slate-100 leading-relaxed">
              &ldquo;{activeVerse.text}&rdquo;
            </p>
            <footer className="text-xs font-medium text-amber-300/90">
              {activeVerse.reference}
            </footer>
          </blockquote>

          <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500">
            <span>Atualiza automaticamente a cada dia</span>
            <span className="tabular-nums font-mono">
              {activeVerseIdx + 1} / {DAILY_BIBLE_VERSES.length}
            </span>
          </div>
        </section>

        {/* Dias de Estudos Consecutivos + Calendário Mensal de Dias Estudados */}
        <section className="lg:col-span-7 rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Flame
                  size={14}
                  className={
                    metrics.currentStreak > 0 ? 'text-amber-400' : 'text-slate-500'
                  }
                />
                <span className="font-medium text-slate-200">
                  Dias de Estudos Consecutivos & Calendário
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-0.5">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold text-white tabular-nums font-mono">
                    {metrics.currentStreak}
                  </span>
                  <span className="text-xs text-slate-400">
                    {metrics.currentStreak === 1 ? 'dia seguido' : 'dias seguidos'}
                  </span>
                </div>
                <span className="text-slate-600 text-xs">·</span>
                <span className="text-xs text-slate-400 tabular-nums">
                  Recorde:{' '}
                  <strong className="text-slate-100 font-mono">
                    {metrics.longestStreak}d
                  </strong>
                </span>
                <span className="text-slate-600 text-xs">·</span>
                <span className="text-xs text-slate-400 tabular-nums">
                  Dias ativos:{' '}
                  <strong className="text-slate-100 font-mono">
                    {metrics.totalActiveDays}
                  </strong>
                </span>
              </div>
            </div>

            {/* Controle do mês do calendário */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftCalendarMonth(-1)}
                aria-label="Mês anterior"
                className="w-7 h-7 rounded-lg border border-white/[0.08] bg-[#181a1f] hover:bg-white/[0.06] text-slate-300 flex items-center justify-center"
              >
                <ChevronLeft size={14} />
              </button>
              <div className="px-2.5 h-7 rounded-lg border border-white/[0.08] bg-[#181a1f] flex items-center text-xs font-medium text-slate-200 min-w-[132px] justify-center">
                {MONTH_NAMES_PT[calendarMonth.month]} {calendarMonth.year}
              </div>
              <button
                type="button"
                onClick={() => shiftCalendarMonth(1)}
                aria-label="Próximo mês"
                className="w-7 h-7 rounded-lg border border-white/[0.08] bg-[#181a1f] hover:bg-white/[0.06] text-slate-300 flex items-center justify-center"
              >
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  setCalendarMonth({ year: d.getFullYear(), month: d.getMonth() });
                  setSelectedDayKey(formatLocalDateKey(d));
                }}
                className="px-2.5 h-7 rounded-lg border border-white/[0.08] bg-[#181a1f] hover:bg-white/[0.06] text-[11px] text-blue-300"
              >
                Hoje
              </button>
            </div>
          </div>

          {/* Grade Mensal do Calendário */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-7 gap-1 text-center">
              {CALENDAR_WEEKDAYS_PT.map((wd) => (
                <div
                  key={wd}
                  className="text-[10.5px] font-medium text-slate-500 py-1"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateKey || !cell.dayNum) {
                  return <div key={`blank-${idx}`} className="h-9 rounded-lg" />;
                }

                const d = cell.detail;
                const hasStudied =
                  d !== null &&
                  (d.questionsTotal > 0 ||
                    d.plannerSessions > 0 ||
                    d.completedEntriesCount > 0);
                const isSelected = selectedDayKey === cell.dateKey;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDayKey(cell.dateKey!)}
                    title={
                      hasStudied
                        ? `${formatDateBrShort(cell.dateKey)}: ${
                            d?.questionsTotal ?? 0
                          } questões, ${d?.plannerSessions ?? 0} sessões`
                        : `${formatDateBrShort(cell.dateKey)}: sem registro`
                    }
                    className={`h-9 rounded-lg border text-xs font-mono tabular-nums flex flex-col items-center justify-center relative transition-colors ${
                      hasStudied
                        ? 'border-emerald-500/45 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/28'
                        : 'border-white/[0.06] bg-[#181a1f] text-slate-400 hover:bg-white/[0.05]'
                    } ${cell.isToday ? 'ring-1 ring-blue-400' : ''} ${
                      isSelected ? 'ring-2 ring-white/60' : ''
                    }`}
                  >
                    <span>{String(cell.dayNum).padStart(2, '0')}</span>
                    {hasStudied && (
                      <span className="w-1 h-1 rounded-full bg-emerald-300 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Rodapé interativo do dia selecionado no calendário */}
          <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="text-slate-300 tabular-nums">
              <strong className="font-mono text-white">
                {selectedDayKey ? `${formatDateBrShort(selectedDayKey)}:` : 'Hoje:'}
              </strong>{' '}
              {selectedDayDetail &&
              (selectedDayDetail.questionsTotal > 0 ||
                selectedDayDetail.plannerSessions > 0 ||
                selectedDayDetail.completedEntriesCount > 0) ? (
                <span>
                  {selectedDayDetail.questionsTotal > 0
                    ? `${selectedDayDetail.questionsTotal} questões (${selectedDayDetail.questionsCorrect} acertos)`
                    : '0 questões'}
                  {' · '}
                  {selectedDayDetail.plannerSessions > 0
                    ? `${selectedDayDetail.plannerSessions} sessões (${formatDurationSeconds(
                        selectedDayDetail.plannerActiveSeconds
                      )})`
                    : selectedDayDetail.completedEntriesCount > 0
                    ? `${selectedDayDetail.completedEntriesCount} tópico(s) concluído(s)`
                    : '0 sessões no plano'}
                </span>
              ) : (
                <span className="text-slate-500">Nenhum estudo registrado nesta data.</span>
              )}
            </div>

            <div className="text-slate-400 tabular-nums">
              <span className="font-mono text-emerald-300 font-medium">
                {monthStudiedDaysCount}
              </span>{' '}
              {monthStudiedDaysCount === 1 ? 'dia estudado' : 'dias estudados'} no mês
            </div>
          </div>
        </section>
      </div>

      {/* ── DE OLHO NA PRÓXIMA REVISÃO (INTEGRAÇÃO COM O PLANO DE ESTUDOS) ── */}
      <section className="rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Eye size={14} className="text-amber-300 shrink-0" />
              <span className="font-semibold text-white text-sm">
                De Olho na Próxima Revisão
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Acompanhe datas programadas vs. realizadas e conteúdos com revisão para hoje ou nos próximos dias.
            </p>
          </div>

          <button
            type="button"
            onClick={onGoToPlanner}
            className="px-3.5 py-1.5 rounded-lg border border-white/[0.09] bg-[#181a1f] hover:bg-white/[0.06] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>Gerenciar no Plano de Estudos</span>
            <ChevronRight size={13} />
          </button>
        </div>

        {upcomingReviews.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#181a1f] px-4 py-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-400">
              Nenhuma revisão pendente nos próximos 7 dias. Programe ou registre estudos para ativar os alertas automáticos de revisão.
            </span>
            <button
              type="button"
              onClick={onGoToPlanner}
              className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/35 text-xs text-blue-200 font-medium"
            >
              Abrir Plano de Estudos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {upcomingReviews.map(({ entry, urgency }) => {
              const st = getStatusMeta(entry.status);
              const diff = getDifficultyMetaPlan(entry.difficulty);
              return (
                <div
                  key={entry.id}
                  className="rounded-lg border border-white/[0.07] bg-[#181a1f] p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">
                        {entry.title}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {entry.discipline} ·{' '}
                        <span className={diff.textCls}>{diff.label}</span>
                      </div>
                    </div>
                    <span className={`text-[11px] shrink-0 ${urgency.cls}`}>
                      {urgency.label}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                    <span>
                      Prog: {formatDateBrShort(entry.scheduledDate)} · Real:{' '}
                      {entry.actualDate
                        ? formatDateBrShort(entry.actualDate)
                        : 'Pendente'}
                    </span>
                    <span className="text-slate-200">
                      Próx: {formatDateBrShort(entry.nextReviewDate)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                    <span>Status: {st.label}</span>
                    {entry.objective && (
                      <span className="truncate max-w-[180px]">
                        Obj: {entry.objective}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── KPIs OBJETIVOS (4 NÚMEROS TABULARES) ── */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3.5 space-y-1">
          <div className="text-xs text-slate-400">Resolvidas hoje</div>
          <div className="text-2xl font-semibold text-white font-mono tabular-nums">
            {metrics.todayCount}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {metrics.todayCorrect} acertos hoje
          </div>
        </div>

        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3.5 space-y-1">
          <div className="text-xs text-slate-400">Total de resoluções</div>
          <div className="text-2xl font-semibold text-white font-mono tabular-nums">
            {metrics.totalResolved}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {metrics.totalCorrect} acertos · {metrics.totalWrong} erros
          </div>
        </div>

        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3.5 space-y-1">
          <div className="text-xs text-slate-400">Taxa de acerto</div>
          <div className="text-2xl font-semibold text-emerald-400 font-mono tabular-nums">
            {metrics.overallAccuracyPct}%
          </div>
          <div className="text-[11px] text-slate-500">Média geral acumulada</div>
        </div>

        <div className="rounded-xl bg-[#202020] border border-white/[0.07] px-4 py-3.5 space-y-1">
          <div className="text-xs text-slate-400">Dia atual</div>
          <div className="text-lg sm:text-xl font-semibold text-blue-300 truncate">
            {weekdayName}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {metrics.weekdayBuckets.find((b) => b.isToday)?.total ?? 0} resoluções
            neste dia da semana
          </div>
        </div>
      </section>

      {/* ── GRÁFICOS: RESOLUÇÕES DIÁRIAS & POR DIA DA SEMANA ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Gráfico 1: Resoluções de Questões por Dia */}
        <section className="xl:col-span-7 rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-white">
                Resoluções de Questões por Dia
              </h3>
              <p className="text-xs text-slate-400">
                Acertos e erros registrados nos últimos {dailyWindowDays} dias
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#16181d] p-0.5">
              {([14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    setDailyWindowDays(days);
                    setHoveredDailyIdx(null);
                  }}
                  className={`px-3 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    dailyWindowDays === days
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {days} dias
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-h-[24px]">
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                <span>Acertos</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                <span>Erros</span>
              </span>
            </div>

            {hoveredDaily ? (
              <div className="text-[11px] text-slate-200 font-mono tabular-nums">
                {hoveredDaily.weekdayShort} {hoveredDaily.shortLabel} ·{' '}
                {hoveredDaily.total} total ({hoveredDaily.correct} acertos /{' '}
                {hoveredDaily.wrong} erros · {hoveredDaily.accuracyPct}%)
              </div>
            ) : (
              <div className="text-[11px] text-slate-500">
                Passe o mouse ou toque em uma barra para detalhar
              </div>
            )}
          </div>

          {metrics.totalResolved === 0 ? (
            <div className="h-[220px] rounded-lg border border-dashed border-white/[0.08] bg-[#181a1f] flex flex-col items-center justify-center p-6 text-center gap-2">
              <p className="text-xs text-slate-300">
                Nenhuma questão resolvida registrada ainda.
              </p>
              <button
                type="button"
                onClick={isLoggedIn ? onGoToQuestoes : onOpenAuth}
                className="px-3.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs text-slate-100 inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{isLoggedIn ? 'Ir para Questões' : 'Entrar agora'}</span>
                <ChevronRight size={13} />
              </button>
            </div>
          ) : (
            <div className="w-full overflow-x-auto no-scrollbar">
              <div className="min-w-[460px] h-[220px] flex flex-col justify-end">
                <div className="relative flex-1 flex items-end gap-1.5 pt-4 pb-1 border-b border-white/[0.08]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-4 bottom-1 flex flex-col justify-between"
                  >
                    {[1, 0.5, 0].map((ratio) => (
                      <div
                        key={ratio}
                        className="w-full border-t border-white/[0.04] flex justify-end"
                      >
                        <span className="-mt-2.5 text-[9.5px] font-mono text-slate-600 tabular-nums pr-1">
                          {Math.round(maxDailyCount * ratio)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {metrics.dailySeries.map((day, idx) => {
                    const correctPct = (day.correct / maxDailyCount) * 100;
                    const wrongPct = (day.wrong / maxDailyCount) * 100;
                    const isHovered = hoveredDailyIdx === idx;

                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onMouseEnter={() => setHoveredDailyIdx(idx)}
                        onMouseLeave={() => setHoveredDailyIdx(null)}
                        onFocus={() => setHoveredDailyIdx(idx)}
                        onBlur={() => setHoveredDailyIdx(null)}
                        aria-label={`${day.weekdayShort} ${day.shortLabel}: ${day.total} questões, ${day.correct} acertos, ${day.wrong} erros`}
                        className="relative z-10 flex-1 h-full flex flex-col justify-end items-center group focus:outline-none"
                      >
                        <div
                          className={`w-full max-w-[22px] rounded-t-md overflow-hidden flex flex-col justify-end transition-opacity ${
                            isHovered ? 'opacity-100 ring-1 ring-white/30' : 'opacity-90'
                          }`}
                          style={{ height: '100%' }}
                        >
                          {day.wrong > 0 && (
                            <div
                              className="w-full bg-rose-500/85"
                              style={{ height: `${Math.max(wrongPct, 2)}%` }}
                            />
                          )}
                          {day.correct > 0 && (
                            <div
                              className="w-full bg-emerald-500/90"
                              style={{ height: `${Math.max(correctPct, 2)}%` }}
                            />
                          )}
                          {day.total === 0 && (
                            <div className="w-full h-[2px] bg-white/[0.08] rounded-full" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 pt-2">
                  {metrics.dailySeries.map((day, idx) => {
                    const showLabel =
                      dailyWindowDays === 14 || idx % 3 === 0 || day.isToday;
                    return (
                      <div
                        key={`${day.dateKey}-lbl`}
                        className={`flex-1 text-center text-[9.5px] font-mono tabular-nums truncate ${
                          day.isToday ? 'text-blue-300 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        {showLabel ? day.shortLabel : ''}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Gráfico 2: Resoluções por Dia da Semana (Seg -> Dom) */}
        <section className="xl:col-span-5 rounded-xl bg-[#202020] border border-white/[0.07] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-white">
                Desempenho por Dia da Semana
              </h3>
              <p className="text-xs text-slate-400">
                Volume e acerto de segunda a domingo
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#16181d] p-0.5">
              {(
                [
                  { id: '7d', label: '7d' },
                  { id: '30d', label: '30d' },
                  { id: 'all', label: 'Tudo' },
                ] as const
              ).map((rng) => (
                <button
                  key={rng.id}
                  type="button"
                  onClick={() => {
                    setWeekdayRange(rng.id);
                    setHoveredWeekdayIdx(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    weekdayRange === rng.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {rng.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-[24px] text-[11px] tabular-nums">
            {hoveredWeekday ? (
              <span className="text-slate-200 font-mono">
                {hoveredWeekday.fullLabel} · {hoveredWeekday.total} resolvidas (
                {hoveredWeekday.correct} acertos · {hoveredWeekday.accuracyPct}%)
              </span>
            ) : (
              <span className="text-slate-500">
                Hoje: {weekdayName} · destaque em azul
              </span>
            )}
          </div>

          <div className="h-[220px] flex flex-col justify-end">
            <div className="flex-1 grid grid-cols-7 gap-2 items-end pt-5 pb-1 border-b border-white/[0.08]">
              {metrics.weekdayBuckets.map((wd, idx) => {
                const totalHeightPct =
                  wd.total > 0 ? Math.max((wd.total / maxWeekdayCount) * 100, 6) : 0;
                const correctSharePct =
                  wd.total > 0 ? (wd.correct / wd.total) * 100 : 0;
                const isHovered = hoveredWeekdayIdx === idx;

                return (
                  <button
                    key={wd.shortLabel}
                    type="button"
                    onMouseEnter={() => setHoveredWeekdayIdx(idx)}
                    onMouseLeave={() => setHoveredWeekdayIdx(null)}
                    onFocus={() => setHoveredWeekdayIdx(idx)}
                    onBlur={() => setHoveredWeekdayIdx(null)}
                    aria-label={`${wd.fullLabel}: ${wd.total} questões, ${wd.accuracyPct}% de acerto`}
                    className="h-full flex flex-col justify-end items-center gap-1 group focus:outline-none"
                  >
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 group-hover:text-white">
                      {wd.total > 0 ? wd.total : ''}
                    </span>

                    <div className="w-full flex-1 flex items-end justify-center">
                      {wd.total > 0 ? (
                        <div
                          className={`w-full max-w-[30px] rounded-t-md overflow-hidden flex flex-col justify-end transition-transform duration-150 ${
                            isHovered ? 'scale-[1.04]' : ''
                          } ${wd.isToday ? 'ring-1 ring-blue-400/70' : ''}`}
                          style={{ height: `${totalHeightPct}%` }}
                        >
                          <div
                            className="w-full bg-rose-500/80"
                            style={{ height: `${100 - correctSharePct}%` }}
                          />
                          <div
                            className="w-full bg-blue-500"
                            style={{ height: `${correctSharePct}%` }}
                          />
                        </div>
                      ) : (
                        <div className="w-full max-w-[30px] h-[3px] rounded-full bg-white/[0.07]" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-7 gap-2 pt-2 text-center">
              {metrics.weekdayBuckets.map((wd) => (
                <div key={`${wd.shortLabel}-axis`} className="space-y-0.5">
                  <div
                    className={`text-[11px] font-medium ${
                      wd.isToday ? 'text-blue-300' : 'text-slate-400'
                    }`}
                  >
                    {wd.shortLabel}
                  </div>
                  <div className="text-[9.5px] font-mono tabular-nums text-slate-500">
                    {wd.total > 0 ? `${wd.accuracyPct}%` : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
