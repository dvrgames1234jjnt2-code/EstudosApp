'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  FolderKanban,
  Layers,
  Timer,
} from 'lucide-react';
import type {
  ActiveTimerState,
  StudyActivityRecord,
  StudyDiscipline,
  StudyPlan,
  StudyTopic,
} from '@/types/studyPlanner';
import StudyPlanOverviewView from './StudyPlanOverviewView';
import StudyPlanWorkspaceView from './StudyPlanWorkspaceView';
import StudyActivityAndWeeklyView from './StudyActivityAndWeeklyView';
import StudyPlanModal, { type StudyPlanFormPayload } from './StudyPlanModal';
import type { StartIntelligentTimerOptions } from '@/components/banco/StudyIntelligentTimer';
import { blockTypeToActionType } from '@/types/studyPlanner';

export type MasterPlannerSection = 'overview' | 'workspace' | 'activities';

interface StudyPlansMasterAppProps {
  plans: StudyPlan[];
  activePlanId: string | null;
  disciplines: StudyDiscipline[];
  activities: StudyActivityRecord[];
  todayKey: string;
  activeTimer: ActiveTimerState | null;
  onSelectActivePlan: (planId: string | null) => Promise<void>;
  onCreatePlan: (plan: Partial<StudyPlan>) => Promise<StudyPlan | void>;
  onUpdatePlan: (planId: string, patch: Partial<StudyPlan>) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onCreateDiscipline: (input: {
    name: string;
    color?: string;
    planId?: string | null;
  }) => Promise<StudyDiscipline | void>;
  onUpdateDiscipline: (disciplineId: string, patch: Partial<StudyDiscipline>) => Promise<void>;
  onSaveActivity: (
    activity: Omit<StudyActivityRecord, 'id' | 'createdAt'>,
    options?: { markTopicCompleted?: boolean }
  ) => Promise<StudyActivityRecord | void>;
  onDeleteActivity: (activityId: string) => Promise<void>;
  onStartTimer: (opts: StartIntelligentTimerOptions) => void;
  onPauseTimer: (reason?: string) => void;
  onResumeTimer: () => void;
  onRequestCompleteTimer: () => void;
  onCancelTimer: () => void;
  onOpenFullTimer?: () => void;
}

function makeLocalTopicId() {
  return `top_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function StudyPlansMasterApp({
  plans,
  activePlanId,
  disciplines,
  activities,
  todayKey,
  activeTimer,
  onSelectActivePlan,
  onCreatePlan,
  onUpdatePlan,
  onDeletePlan,
  onCreateDiscipline,
  onUpdateDiscipline,
  onSaveActivity,
  onDeleteActivity,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onRequestCompleteTimer,
  onCancelTimer,
  onOpenFullTimer,
}: StudyPlansMasterAppProps) {
  const [section, setSection] = useState<MasterPlannerSection>('overview');
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<StudyPlan | null>(null);
  const [celebrateTrigger, setCelebrateTrigger] = useState(0);
  const [activityPreselection, setActivityPreselection] = useState<{
    planId?: string | null;
    disciplineId?: string;
    topicId?: string;
    subjectHint?: string;
  } | null>(null);
  const [activityPreselectionKey, setActivityPreselectionKey] = useState(0);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  const triggerCelebration = () => {
    setCelebrateTrigger((n) => n + 1);
  };

  const handleSavePlanModal = async (payload: StudyPlanFormPayload) => {
    if (editingPlan) {
      await onUpdatePlan(editingPlan.id, payload);
    } else {
      const created = await onCreatePlan({
        ...payload,
        organizationMode: 'cycle',
        disciplineIds: [],
        topics: [],
      });
      if (created?.id) {
        await onSelectActivePlan(created.id);
        setSection('workspace');
      }
      triggerCelebration();
    }
  };

  const handleCreateStarterTemplate = async (
    kind: 'concurso' | 'vestibular' | 'certificacao'
  ) => {
    const nowIso = new Date().toISOString();
    const templates = {
      concurso: {
        name: 'Concurso Público · Foco Total',
        goalLabel: 'Aprovação no próximo edital',
        weeklyGoalMinutes: 900,
        color: 'sky',
        disciplines: [
          {
            name: 'Língua Portuguesa',
            color: 'sky',
            topics: [
              { title: 'Interpretação de Texto', priorityTag: 'Essencial', method: 'Bateria de Questões', icon: 'book' as const },
              { title: 'Crase e Regência', priorityTag: 'Alta', method: 'Leitura + Resumo', icon: 'target' as const },
              { title: 'Pontuação e Sintaxe', priorityTag: 'Alta', method: 'Revisão Ativa / Flashcards', icon: 'brain' as const },
            ],
          },
          {
            name: 'Raciocínio Lógico',
            color: 'indigo',
            topics: [
              { title: 'Proposições e Tabela-Verdade', priorityTag: 'Essencial', method: 'Bateria de Questões', icon: 'calculator' as const },
              { title: 'Porcentagem e Juros Compostos', priorityTag: 'Foco em Prova', method: 'Videoaula + Mapa Mental', icon: 'flame' as const },
            ],
          },
        ],
      },
      vestibular: {
        name: 'Vestibular & ENEM',
        goalLabel: 'Nota 800+ na média geral',
        weeklyGoalMinutes: 1200,
        color: 'emerald',
        disciplines: [
          {
            name: 'Redação Nota 1000',
            color: 'emerald',
            topics: [
              { title: 'Estrutura Dissertativa-Argumentativa', priorityTag: 'Essencial', method: 'Leitura + Resumo', icon: 'sparkles' as const },
              { title: 'Repertório Sociocultural', priorityTag: 'Alta', method: 'Revisão Ativa / Flashcards', icon: 'star' as const },
            ],
          },
          {
            name: 'Matemática e Suas Tecnologias',
            color: 'amber',
            topics: [
              { title: 'Funções e Gráficos', priorityTag: 'Essencial', method: 'Bateria de Questões', icon: 'calculator' as const },
              { title: 'Probabilidade e Estatística', priorityTag: 'Alta', method: 'Bateria de Questões', icon: 'target' as const },
            ],
          },
        ],
      },
      certificacao: {
        name: 'Certificação Profissional',
        goalLabel: 'Domínio prático e aprovação',
        weeklyGoalMinutes: 600,
        color: 'purple',
        disciplines: [
          {
            name: 'Arquitetura & Fundamentos',
            color: 'purple',
            topics: [
              { title: 'Conceitos Core e Segurança', priorityTag: 'Essencial', method: 'Videoaula + Mapa Mental', icon: 'code' as const },
              { title: 'Simulado Cronometrado', priorityTag: 'Foco em Prova', method: 'Simulado Cronometrado', icon: 'trophy' as const },
            ],
          },
        ],
      },
    }[kind];

    const createdPlan = await onCreatePlan({
      name: templates.name,
      goalLabel: templates.goalLabel,
      weeklyGoalMinutes: templates.weeklyGoalMinutes,
      color: templates.color,
      numberingStyle: 'decimal',
      organizationMode: 'cycle',
      disciplineIds: [],
      topics: [],
    });

    if (!createdPlan?.id) return;

    const discIds: string[] = [];
    const topics: StudyTopic[] = [];

    for (const discTpl of templates.disciplines) {
      let existing = disciplines.find(
        (d) => !d.archived && d.name.trim().toLowerCase() === discTpl.name.toLowerCase()
      );
      if (!existing) {
        const res = await onCreateDiscipline({
          name: discTpl.name,
          color: discTpl.color,
          planId: createdPlan.id,
        });
        if (res) existing = res;
      }
      if (!existing) continue;
      discIds.push(existing.id);

      discTpl.topics.forEach((t, idx) => {
        topics.push({
          id: makeLocalTopicId(),
          disciplineId: existing!.id,
          title: t.title,
          order: idx,
          color: discTpl.color,
          priorityTag: t.priorityTag,
          icon: t.icon,
          method: t.method,
          targetMinutes: 60,
          completed: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      });
    }

    await onUpdatePlan(createdPlan.id, {
      disciplineIds: discIds,
      topics,
    });
    await onSelectActivePlan(createdPlan.id);
    setSection('workspace');
    triggerCelebration();
  };

  return (
    <div className="space-y-4">
      {/* Barra de navegação interna slim */}
      <nav
        aria-label="Navegação do Plano de Estudos"
        className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#232733]"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('overview')}
            className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              section === 'overview'
                ? 'bg-[#232836] text-[#edf0f5] font-medium'
                : 'text-[#8c95a5] hover:text-[#e2e6ef] hover:bg-white/[0.04]'
            }`}
          >
            <FolderKanban size={13} />
            <span>Visão Geral</span>
          </button>

          <button
            type="button"
            disabled={!selectedPlan}
            onClick={() => setSection('workspace')}
            className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap ${
              section === 'workspace'
                ? 'bg-[#232836] text-[#edf0f5] font-medium'
                : 'text-[#8c95a5] hover:text-[#e2e6ef] hover:bg-white/[0.04]'
            }`}
          >
            <Layers size={13} />
            <span>
              Workspace{selectedPlan ? ` · ${selectedPlan.name}` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('activities')}
            className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              section === 'activities'
                ? 'bg-[#232836] text-[#edf0f5] font-medium'
                : 'text-[#8c95a5] hover:text-[#e2e6ef] hover:bg-white/[0.04]'
            }`}
          >
            <Activity size={13} />
            <span>Atividades & Metas Semanais</span>
          </button>
        </div>

        {onOpenFullTimer && (
          <button
            type="button"
            onClick={onOpenFullTimer}
            className="px-2.5 py-1.5 rounded-lg border border-[#2a2e3b] bg-[#161922] hover:bg-[#1e2330] text-xs text-[#b5bfd1] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Timer size={12} className="text-[#7ca5de]" />
            <span>{activeTimer ? 'Cronômetro Ativo' : 'Cronômetro 3D'}</span>
          </button>
        )}
      </nav>

      {/* Conteúdo principal */}
      {section === 'overview' && (
        <StudyPlanOverviewView
          plans={plans}
          activePlanId={selectedPlan?.id ?? null}
          disciplines={disciplines}
          activities={activities}
          todayKey={todayKey}
          activeTimer={activeTimer}
          celebrateTrigger={celebrateTrigger}
          onSelectPlanAndOpenWorkspace={(planId) => {
            void onSelectActivePlan(planId);
            setSection('workspace');
          }}
          onOpenNewPlanModal={() => {
            setEditingPlan(null);
            setPlanModalOpen(true);
          }}
          onOpenEditPlanModal={(plan) => {
            setEditingPlan(plan);
            setPlanModalOpen(true);
          }}
          onDeletePlan={onDeletePlan}
          onCreateStarterTemplate={handleCreateStarterTemplate}
          onOpenActivityLogger={(planId) => {
            setActivityPreselection({ planId });
            setActivityPreselectionKey((k) => k + 1);
            setSection('activities');
          }}
          onOpenTimer={() => {
            if (onOpenFullTimer) {
              onOpenFullTimer();
            } else {
              setSection('activities');
            }
          }}
        />
      )}

      {section === 'workspace' && selectedPlan && (
        <StudyPlanWorkspaceView
          plan={selectedPlan}
          allPlans={plans}
          disciplines={disciplines}
          activities={activities}
          todayKey={todayKey}
          activeTimer={activeTimer}
          onSelectPlan={(id) => void onSelectActivePlan(id)}
          onBackToOverview={() => setSection('overview')}
          onEditPlanModal={(p) => {
            setEditingPlan(p);
            setPlanModalOpen(true);
          }}
          onUpdatePlan={onUpdatePlan}
          onCreateDiscipline={onCreateDiscipline}
          onUpdateDiscipline={onUpdateDiscipline}
          onStartTimerOnTopic={({ planId, discipline, topic }) => {
            onStartTimer({
              planId,
              disciplineId: discipline.id,
              topicId: topic?.id ?? null,
              blockType: 'estudo',
              discipline: discipline.name,
              subjectTitle: topic?.title || discipline.name,
              actionType: blockTypeToActionType('estudo'),
              mode: 'pomodoro',
              targetMinutes: topic?.targetMinutes || 50,
              pomodoroFocusMinutes: 25,
              pomodoroShortBreakMinutes: 5,
              pomodoroLongBreakMinutes: 15,
              pomodoroCyclesBeforeLongBreak: 4,
              soundEnabled: true,
              autoStartBreaks: true,
            });
            if (onOpenFullTimer) {
              onOpenFullTimer();
            } else {
              setSection('activities');
            }
          }}
          onLogActivityOnTopic={(opts) => {
            setActivityPreselection(opts);
            setActivityPreselectionKey((k) => k + 1);
            setSection('activities');
          }}
          onCelebrate={triggerCelebration}
        />
      )}

      {section === 'activities' && (
        <StudyActivityAndWeeklyView
          key={`act_${activityPreselectionKey}`}
          plans={plans}
          activePlanId={selectedPlan?.id ?? null}
          disciplines={disciplines}
          activities={activities}
          todayKey={todayKey}
          activeTimer={activeTimer}
          initialPreselection={activityPreselection}
          onSaveActivity={async (act, opts) => {
            const saved = await onSaveActivity(act, opts);
            triggerCelebration();
            return saved;
          }}
          onDeleteActivity={onDeleteActivity}
          onUpdatePlan={onUpdatePlan}
          onStartTimer={onStartTimer}
          onPauseTimer={onPauseTimer}
          onResumeTimer={onResumeTimer}
          onRequestCompleteTimer={onRequestCompleteTimer}
          onCancelTimer={onCancelTimer}
          onOpenFullTimer={onOpenFullTimer}
          onCelebrate={triggerCelebration}
        />
      )}

      <StudyPlanModal
        open={planModalOpen}
        editingPlan={editingPlan}
        onClose={() => {
          setPlanModalOpen(false);
          setEditingPlan(null);
        }}
        onSave={handleSavePlanModal}
      />
    </div>
  );
}
