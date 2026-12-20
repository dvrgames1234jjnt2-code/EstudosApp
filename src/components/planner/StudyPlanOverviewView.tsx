'use client';

import React, { useMemo } from 'react';
import {
  ArrowRight,
  Calendar,
  Clock,
  Edit3,
  FolderKanban,
  Play,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import {
  addDaysToDateKey,
  computePlanProgress,
  formatDateBrShort,
  formatDurationSeconds,
  getDisciplineColorMeta,
  getStartOfWeekKey,
  type ActiveTimerState,
  type StudyActivityRecord,
  type StudyDiscipline,
  type StudyPlan,
} from '@/types/studyPlanner';
import StudyGameCompanion3D from '@/components/banco/StudyGameCompanion3D';
import { computeStudyGameProgress } from '@/components/banco/studyPlannerGameUi';

interface StudyPlanOverviewViewProps {
  plans: StudyPlan[];
  activePlanId: string | null;
  disciplines: StudyDiscipline[];
  activities: StudyActivityRecord[];
  todayKey: string;
  activeTimer: ActiveTimerState | null;
  celebrateTrigger: number;
  onSelectPlanAndOpenWorkspace: (planId: string) => void;
  onOpenNewPlanModal: () => void;
  onOpenEditPlanModal: (plan: StudyPlan) => void;
  onDeletePlan: (planId: string) => Promise<void>;
  onCreateStarterTemplate: (kind: 'concurso' | 'vestibular' | 'certificacao') => Promise<void>;
  onOpenActivityLogger: (planId?: string | null) => void;
  onOpenTimer: () => void;
}

const WEEKDAY_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export default function StudyPlanOverviewView({
  plans,
  activePlanId,
  disciplines,
  activities,
  todayKey,
  activeTimer,
  celebrateTrigger,
  onSelectPlanAndOpenWorkspace,
  onOpenNewPlanModal,
  onOpenEditPlanModal,
  onDeletePlan,
  onCreateStarterTemplate,
  onOpenActivityLogger,
  onOpenTimer,
}: StudyPlanOverviewViewProps) {
  const disciplineById = useMemo(() => {
    const map = new Map<string, StudyDiscipline>();
    for (const d of disciplines) map.set(d.id, d);
    return map;
  }, [disciplines]);

  const completedActivities = useMemo(
    () => activities.filter((a) => Boolean(a.actualDate)),
    [activities]
  );

  const overallStats = useMemo(() => {
    let totalSeconds = 0;
    let totalQuestions = 0;
    let totalPages = 0;
    const activeDays = new Set<string>();

    for (const act of completedActivities) {
      totalSeconds += act.durationSeconds || 0;
      totalQuestions += act.questionsDone || 0;
      totalPages += act.pagesDone || 0;
      if (act.actualDate) activeDays.add(act.actualDate);
    }

    let streak = 0;
    let cursor = activeDays.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
    while (activeDays.has(cursor)) {
      streak += 1;
      cursor = addDaysToDateKey(cursor, -1);
    }

    const weekStart = getStartOfWeekKey(todayKey);
    const weekBars = WEEKDAY_SHORT.map((label, idx) => {
      const dateKey = addDaysToDateKey(weekStart, idx);
      const sec = completedActivities
        .filter((a) => a.actualDate === dateKey)
        .reduce((acc, a) => acc + (a.durationSeconds || 0), 0);
      return {
        label,
        dateKey,
        minutes: Math.round(sec / 60),
        isToday: dateKey === todayKey,
      };
    });

    const weekTotalMinutes = weekBars.reduce((acc, b) => acc + b.minutes, 0);
    const totalWeeklyGoalMinutes = plans.reduce(
      (acc, p) => acc + Math.max(30, p.weeklyGoalMinutes || 600),
      0
    );
    const combinedWeeklyGoal = totalWeeklyGoalMinutes > 0 ? totalWeeklyGoalMinutes : 600;
    const weeklyPct = Math.min(100, Math.round((weekTotalMinutes / combinedWeeklyGoal) * 100));

    return {
      totalSeconds,
      totalQuestions,
      totalPages,
      streak,
      weekBars,
      weekTotalMinutes,
      combinedWeeklyGoal,
      weeklyPct,
    };
  }, [completedActivities, plans, todayKey]);

  const gameProgress = useMemo(
    () => computeStudyGameProgress(overallStats.totalSeconds, completedActivities.length),
    [overallStats.totalSeconds, completedActivities.length]
  );

  const selectedOrFirstPlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  const selectedPlanSummary = useMemo(
    () =>
      selectedOrFirstPlan
        ? computePlanProgress(selectedOrFirstPlan, activities, todayKey)
        : null,
    [selectedOrFirstPlan, activities, todayKey]
  );

  const activeCompanionColors = useMemo(() => {
    if (!selectedOrFirstPlan) return ['#60a5fa', '#34d399', '#fbbf24'];
    const cols = selectedOrFirstPlan.disciplineIds
      .map((id) => disciplineById.get(id))
      .filter((d): d is StudyDiscipline => Boolean(d))
      .map((d) => getDisciplineColorMeta(d.color).hex);
    return cols.length > 0 ? cols : [getDisciplineColorMeta(selectedOrFirstPlan.color).hex];
  }, [selectedOrFirstPlan, disciplineById]);

  const maxBarMinutes = useMemo(
    () => Math.max(45, ...overallStats.weekBars.map((b) => b.minutes)),
    [overallStats.weekBars]
  );

  return (
    <div className="space-y-4">
      {/* Cabeçalho compacto */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-medium text-[#edf0f5] tracking-[-0.01em] flex items-center gap-2">
            <FolderKanban size={15} className="text-[#7ca5de]" />
            <span>Visão Geral dos Planos</span>
          </h2>
          <p className="text-xs text-[#8991a0] mt-0.5">
            Organize objetivos distintos, metas semanais e acompanhe o progresso em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenActivityLogger(selectedOrFirstPlan?.id ?? null)}
            className="px-3 py-1.5 rounded-lg bg-[#1b222d] hover:bg-[#232b38] border border-[#2f394a] text-xs text-[#cfd8e6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus size={13} className="text-[#78b395]" />
            <span>Registrar Estudo</span>
          </button>

          <button
            type="button"
            onClick={onOpenTimer}
            className="px-3 py-1.5 rounded-lg bg-[#1b2029] hover:bg-[#232936] border border-[#2e3545] text-xs text-[#d6dce8] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Play size={12} className="text-[#7aa6e8]" />
            <span>{activeTimer ? 'Cronômetro Ativo' : 'Iniciar Cronômetro'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewPlanModal}
            className="px-3.5 py-1.5 rounded-lg bg-[#2e5a96] hover:bg-[#3769ad] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus size={13} />
            <span>Novo Plano</span>
          </button>
        </div>
      </div>

      {/* Painel superior: Resumo + Meta Semanal (Esq) + Companheiro 3D (Dir) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        <section className="lg:col-span-7 rounded-xl border border-[#262934] bg-[#16181f] p-4 flex flex-col justify-between gap-4">
          {/* Métricas limpas */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <span className="text-[11px] text-[#838b9b] block">Tempo Total</span>
              <span className="text-base font-medium text-[#edf0f5] tabular-nums">
                {formatDurationSeconds(overallStats.totalSeconds)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[#838b9b] block">Planos Ativos</span>
              <span className="text-base font-medium text-[#edf0f5] tabular-nums">
                {plans.length}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[#838b9b] block">Questões</span>
              <span className="text-base font-medium text-[#8fc7ab] tabular-nums">
                {overallStats.totalQuestions}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-[#838b9b] block">Páginas</span>
              <span className="text-base font-medium text-[#c8b288] tabular-nums">
                {overallStats.totalPages}
              </span>
            </div>
          </div>

          {/* Meta semanal global + barras dos 7 dias */}
          <div className="space-y-2.5 pt-3 border-t border-[#222530]">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#b8c0ce]">Ritmo da Semana</span>
              <span className="text-[#8e97a8] tabular-nums">
                {Math.round(overallStats.weekTotalMinutes / 60 * 10) / 10}h de{' '}
                {Math.round(overallStats.combinedWeeklyGoal / 60)}h ({overallStats.weeklyPct}%)
              </span>
            </div>

            <div className="h-1.5 rounded-full bg-[#222631] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#5c94d8] transition-all duration-500"
                style={{ width: `${overallStats.weeklyPct}%` }}
              />
            </div>

            <div className="grid grid-cols-7 gap-2 pt-2">
              {overallStats.weekBars.map((bar) => {
                const heightPct =
                  bar.minutes > 0 ? Math.max(12, Math.round((bar.minutes / maxBarMinutes) * 100)) : 6;
                return (
                  <div key={bar.dateKey} className="flex flex-col items-center gap-1.5">
                    <div className="w-full h-14 flex items-end justify-center rounded-md bg-[#111319] px-1.5 pb-1">
                      <div
                        title={`${bar.label}: ${bar.minutes} min`}
                        className={`w-full max-w-[20px] rounded-sm transition-all duration-300 ${
                          bar.minutes > 0
                            ? bar.isToday
                              ? 'bg-[#69a2ea]'
                              : 'bg-[#466f9f]'
                            : 'bg-[#242834]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10.5px] tabular-nums ${
                        bar.isToday ? 'text-[#9ec2f3] font-medium' : 'text-[#7c8494]'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Cena 3D interativa de jogo */}
        <div className="lg:col-span-5">
          <StudyGameCompanion3D
            mode={activeTimer && !activeTimer.isPaused ? 'focus' : 'idle'}
            progressPct={selectedPlanSummary?.progressPct ?? 0}
            celebrateTrigger={celebrateTrigger}
            disciplineColors={activeCompanionColors}
            level={gameProgress.level}
            xpPct={gameProgress.nextLevelPct}
            rankTitle={gameProgress.rankTitle}
            streakDays={overallStats.streak}
            className="h-full"
          />
        </div>
      </div>

      {/* Lista / Grade de Planos de Estudo */}
      {plans.length === 0 ? (
        <section className="rounded-xl border border-dashed border-[#2f3442] bg-[#15171e] p-6 text-center space-y-4">
          <div className="max-w-md mx-auto space-y-1.5">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#1f2634] text-[#7ca5de] mx-auto mb-1">
              <Sparkles size={18} />
            </div>
            <h3 className="text-sm font-medium text-[#edf0f5]">
              Crie seu primeiro Plano de Estudos
            </h3>
            <p className="text-xs text-[#8a92a1] leading-relaxed">
              Organize suas disciplinas, ordene e personalize cada tópico, defina estratégias de
              estudo e acompanhe seu avanço automaticamente.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void onCreateStarterTemplate('concurso')}
              className="px-3.5 py-2 rounded-lg bg-[#1d232e] hover:bg-[#252c3b] border border-[#30394a] text-xs text-[#dce2ee] transition-colors"
            >
              Modelo: Concurso Público
            </button>
            <button
              type="button"
              onClick={() => void onCreateStarterTemplate('vestibular')}
              className="px-3.5 py-2 rounded-lg bg-[#1d232e] hover:bg-[#252c3b] border border-[#30394a] text-xs text-[#dce2ee] transition-colors"
            >
              Modelo: Vestibular / ENEM
            </button>
            <button
              type="button"
              onClick={() => void onCreateStarterTemplate('certificacao')}
              className="px-3.5 py-2 rounded-lg bg-[#1d232e] hover:bg-[#252c3b] border border-[#30394a] text-xs text-[#dce2ee] transition-colors"
            >
              Modelo: Certificação
            </button>
            <button
              type="button"
              onClick={onOpenNewPlanModal}
              className="px-4 py-2 rounded-lg bg-[#2e5a96] hover:bg-[#3769ad] text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus size={13} />
              <span>Criar do Zero</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {plans.map((plan) => {
            const summary = computePlanProgress(plan, activities, todayKey);
            const colorMeta = getDisciplineColorMeta(plan.color);
            const isActive = plan.id === selectedOrFirstPlan?.id;

            return (
              <article
                key={plan.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                  isActive
                    ? 'bg-[#181b24] border-[#3d4d68]'
                    : 'bg-[#16181f] border-[#252833] hover:border-[#343948]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                        style={{ backgroundColor: colorMeta.hex }}
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-medium text-[#edf0f5] truncate">
                          {plan.name}
                        </h3>
                        <p className="text-[11.5px] text-[#8d95a5] truncate">
                          {plan.goalLabel || plan.description || 'Objetivo em andamento'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenEditPlanModal(plan)}
                        title="Editar plano"
                        className="p-1.5 rounded-md text-[#7e8696] hover:text-[#edf0f5] hover:bg-white/[0.05] transition-colors"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeletePlan(plan.id)}
                        title="Excluir plano"
                        className="p-1.5 rounded-md text-[#7e8696] hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Barra de progresso geral do plano */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11.5px] tabular-nums">
                      <span className="text-[#9aa3b2]">
                        {summary.completedTopicsCount}/{summary.topicsCount} tópicos ·{' '}
                        {summary.disciplinesCount} disciplinas
                      </span>
                      <span className="text-[#e6eaf2] font-medium">{summary.progressPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#222631] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${summary.progressPct}%`,
                          backgroundColor: colorMeta.hex,
                        }}
                      />
                    </div>
                  </div>

                  {/* Meta semanal & Prazo */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8890a0] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock size={11} className="text-[#7ea4d8]" />
                      {formatDurationSeconds(summary.totalSeconds)} · Sem:{' '}
                      {Math.round((summary.weeklySeconds / 3600) * 10) / 10}h/
                      {Math.round(summary.weeklyGoalMinutes / 60)}h
                    </span>

                    {plan.deadline ? (
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} className="text-[#c5a87a]" />
                        {summary.daysUntilDeadline !== null
                          ? summary.daysUntilDeadline > 0
                            ? `${summary.daysUntilDeadline}d restantes`
                            : summary.daysUntilDeadline === 0
                            ? 'Hoje'
                            : `Vencido há ${Math.abs(summary.daysUntilDeadline)}d`
                          : formatDateBrShort(plan.deadline)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#707888]">
                        <Target size={11} />
                        Ritmo contínuo
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#232630] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenActivityLogger(plan.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#2c313f] bg-[#1c202a] hover:bg-[#242937] text-[11.5px] text-[#cbd3e1] transition-colors whitespace-nowrap"
                  >
                    + Atividade
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPlanAndOpenWorkspace(plan.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#274b7d] hover:bg-[#315d99] text-[11.5px] font-medium text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <span>Abrir Workspace</span>
                    <ArrowRight size={12} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
