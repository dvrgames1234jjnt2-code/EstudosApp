'use client';

import React, { useState } from 'react';
import { Calendar, Save, Target, X } from 'lucide-react';
import {
  DISCIPLINE_COLOR_OPTIONS,
  TOPIC_NUMBERING_OPTIONS,
  type StudyPlan,
  type TopicNumberingStyle,
} from '@/types/studyPlanner';

export interface StudyPlanFormPayload {
  name: string;
  goalLabel?: string;
  description?: string;
  deadline?: string | null;
  weeklyGoalMinutes: number;
  color: string;
  numberingStyle: TopicNumberingStyle;
}

interface StudyPlanModalProps {
  open: boolean;
  editingPlan?: StudyPlan | null;
  onClose: () => void;
  onSave: (payload: StudyPlanFormPayload) => Promise<void>;
}

const WEEKLY_HOUR_PRESETS = [5, 10, 15, 20, 30];

export default function StudyPlanModal({
  open,
  editingPlan = null,
  onClose,
  onSave,
}: StudyPlanModalProps) {
  if (!open) return null;
  return (
    <StudyPlanModalInner
      key={editingPlan?.id ?? 'new_plan'}
      editingPlan={editingPlan}
      onClose={onClose}
      onSave={onSave}
    />
  );
}

function StudyPlanModalInner({
  editingPlan,
  onClose,
  onSave,
}: {
  editingPlan: StudyPlan | null;
  onClose: () => void;
  onSave: (payload: StudyPlanFormPayload) => Promise<void>;
}) {
  const [name, setName] = useState(editingPlan?.name ?? '');
  const [goalLabel, setGoalLabel] = useState(editingPlan?.goalLabel ?? '');
  const [description, setDescription] = useState(editingPlan?.description ?? '');
  const [deadline, setDeadline] = useState(editingPlan?.deadline ?? '');
  const [weeklyHours, setWeeklyHours] = useState(() =>
    String(Math.max(1, Math.round((editingPlan?.weeklyGoalMinutes || 600) / 60)))
  );
  const [color, setColor] = useState(editingPlan?.color ?? 'sky');
  const [numberingStyle, setNumberingStyle] = useState<TopicNumberingStyle>(
    editingPlan?.numberingStyle ?? 'decimal'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Informe o nome do plano de estudos.');
      return;
    }
    const hrs = Math.max(1, Math.min(100, Number(weeklyHours) || 10));
    setBusy(true);
    setError(null);
    try {
      await onSave({
        name: cleanName,
        goalLabel: goalLabel.trim() || undefined,
        description: description.trim() || undefined,
        deadline: deadline.trim() || null,
        weeklyGoalMinutes: Math.round(hrs * 60),
        color,
        numberingStyle,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar plano.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl bg-[#16181f] border border-[#2b2f3a] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#252832]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Target size={16} className="text-[#78a6e8] shrink-0" />
            <h3 className="text-sm font-medium text-[#edf0f5] truncate">
              {editingPlan ? 'Editar Plano de Estudos' : 'Novo Plano de Estudos'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-7 h-7 rounded-lg text-[#8a91a0] hover:text-[#edf0f5] hover:bg-white/[0.06] flex items-center justify-center"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#aeb5c2]">Nome do Plano *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Concurso Banco do Brasil, Vestibular Medicina..."
              autoFocus
              className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-3 py-2 text-xs text-[#edf0f5] placeholder:text-[#5d6473] focus:outline-none focus:border-[#5b87c7]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#aeb5c2]">Objetivo / Meta Principal</label>
              <input
                type="text"
                value={goalLabel}
                onChange={(e) => setGoalLabel(e.target.value)}
                placeholder="Ex: Aprovação 2026, Nota 800+"
                className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-3 py-2 text-xs text-[#edf0f5] placeholder:text-[#5d6473] focus:outline-none focus:border-[#5b87c7]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#aeb5c2] inline-flex items-center gap-1.5">
                <Calendar size={12} className="text-[#8892a3]" />
                <span>Prazo / Data da Prova</span>
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-3 py-2 text-xs text-[#edf0f5] tabular-nums focus:outline-none focus:border-[#5b87c7]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs text-[#aeb5c2]">Meta Semanal (horas)</label>
              <span className="text-xs text-[#7ea7e0] tabular-nums">
                {Math.max(1, Number(weeklyHours) || 10)}h / semana
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {WEEKLY_HOUR_PRESETS.map((h) => {
                const active = Number(weeklyHours) === h;
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setWeeklyHours(String(h))}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs tabular-nums transition-colors ${
                      active
                        ? 'border-[#4e77b5] bg-[#1e293b] text-[#edf0f5]'
                        : 'border-[#272a34] bg-[#111319] text-[#98a0af] hover:text-[#dfe3ec]'
                    }`}
                  >
                    {h}h
                  </button>
                );
              })}
              <input
                type="number"
                min={1}
                max={100}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(e.target.value)}
                aria-label="Horas semanais"
                className="w-20 rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-1.5 text-xs text-[#edf0f5] tabular-nums focus:outline-none focus:border-[#5b87c7]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#aeb5c2]">Numeração padrão dos tópicos</label>
              <select
                value={numberingStyle}
                onChange={(e) => setNumberingStyle(e.target.value as TopicNumberingStyle)}
                className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-2.5 py-2 text-xs text-[#edf0f5] focus:outline-none focus:border-[#5b87c7]"
              >
                {TOPIC_NUMBERING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} ({opt.sample})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#aeb5c2]">Cor do Plano</label>
              <div className="flex flex-wrap items-center gap-2 py-1.5">
                {DISCIPLINE_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setColor(c.id)}
                    title={c.label}
                    className={`w-5 h-5 rounded-full ${c.dotCls} transition-transform ${
                      color === c.id ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#aeb5c2]">Descrição rápida (opcional)</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Foco em banca, edital ou estratégia geral deste plano..."
              className="w-full rounded-lg bg-[#101217] border border-[#2a2e39] px-3 py-2 text-xs text-[#edf0f5] placeholder:text-[#5d6473] focus:outline-none focus:border-[#5b87c7]"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-2 border-t border-[#252832] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-3.5 py-2 rounded-lg border border-[#2b2f3b] text-xs text-[#a5acba] hover:text-[#edf0f5] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#2f5b96] hover:bg-[#3869ab] disabled:opacity-50 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <Save size={13} />
              <span>{busy ? 'Salvando...' : editingPlan ? 'Salvar alterações' : 'Criar Plano'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
