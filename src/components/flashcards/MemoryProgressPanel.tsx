'use client';

import React from 'react';
import {
  AlertTriangle,
  Brain,
  Calendar,
  ChevronRight,
  Feather,
  Gem,
  Info,
  Layers,
  Plus,
  Sun,
  XCircle,
} from 'lucide-react';
import { DeckRecord, DeckTreeNode } from '@/types/flashcardTree';
import { FlashcardSessionType } from '@/types/flashcardMemory';

export interface MemoryProgressCounts {
  total: number;
  critico: number;
  fraco: number;
  estavel: number;
  dominado: number;
  sem_avaliacao: number;
  graves: number;
}

interface MemoryProgressPanelProps {
  counts: MemoryProgressCounts;
  decks: DeckRecord[];
  nodeMap: Map<string, DeckTreeNode>;
  selectedDeckFilter: string;
  onChangeDeckFilter: (deckId: string) => void;
  totalGlobalCards: number;
  onStartSessionType?: (tipo: FlashcardSessionType) => void;
}

function TactileIconBlock({
  children,
  glowCls,
}: {
  children: React.ReactNode;
  glowCls: string;
}) {
  return (
    <div className="relative shrink-0 w-12 h-11 rounded-xl bg-gradient-to-b from-[#232936] to-[#11151d] border border-white/[0.1] border-b-[3px] border-b-black/80 shadow-[0_10px_22px_-8px_rgba(0,0,0,0.9)] flex items-center justify-center overflow-hidden">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-2 inset-x-1 h-4 blur-md opacity-70 ${glowCls}`}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export default function MemoryProgressPanel({
  counts,
  decks,
  nodeMap,
  selectedDeckFilter,
  onChangeDeckFilter,
  totalGlobalCards,
  onStartSessionType,
}: MemoryProgressPanelProps) {
  const evaluatedTotal =
    counts.dominado + counts.estavel + counts.fraco + counts.critico;
  const gravesRatioPct =
    evaluatedTotal > 0
      ? Math.min(100, Math.round((counts.graves / evaluatedTotal) * 100))
      : counts.graves > 0
      ? 100
      : 0;

  return (
    <section className="rounded-2xl bg-[#10131a] border border-white/[0.08] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.95)] p-5 space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#171c26] border border-white/[0.08] flex items-center justify-center text-slate-300 shrink-0">
            <Brain size={19} strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-normal tracking-tight text-white">
              Seu Progresso
            </h2>
            <p className="text-[11.5px] font-light text-slate-400 truncate">
              O retrato atual da sua memória
            </p>
          </div>
        </div>

        {/* Filtro de escopo por deck */}
        <label className="inline-flex items-center gap-2 rounded-xl bg-[#161a24] border border-white/[0.1] px-2.5 py-1.5 text-[11px] text-slate-300 cursor-pointer">
          <Calendar size={13} className="text-slate-400 shrink-0" />
          <select
            value={selectedDeckFilter}
            onChange={(e) => onChangeDeckFilter(e.target.value)}
            className="bg-transparent text-xs font-light text-slate-200 focus:outline-none cursor-pointer max-w-[155px]"
          >
            <option value="all" className="bg-[#121620]">
              Todos ({totalGlobalCards})
            </option>
            {decks.map((d) => (
              <option key={d.id} value={d.id} className="bg-[#121620]">
                {nodeMap.get(d.id)?.fullPath ?? d.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Grade 2x2: Dominados, Estáveis, Fracos, Críticos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Dominados */}
        <button
          type="button"
          onClick={() => onStartSessionType?.('manter')}
          className="group text-left rounded-xl bg-gradient-to-br from-[#161d2b] via-[#131722] to-[#11141c] border border-blue-400/20 hover:border-blue-400/45 p-3.5 transition-all flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <TactileIconBlock glowCls="bg-blue-500">
              <Feather size={19} className="text-blue-400 drop-shadow-[0_0_8px_rgba(96,165,250,0.7)]" />
            </TactileIconBlock>
            <div className="min-w-0">
              <span className="block text-xs font-normal text-slate-200">
                Dominados
              </span>
              <span className="block text-2xl font-medium tracking-tight text-blue-400 tabular-nums leading-tight">
                {counts.dominado}
              </span>
              <span className="block text-[10.5px] font-light text-slate-400 leading-snug mt-0.5">
                Conhecimento consolidado.
              </span>
            </div>
          </div>
          <ChevronRight
            size={15}
            className="text-slate-500 group-hover:text-blue-300 group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </button>

        {/* Estáveis */}
        <button
          type="button"
          onClick={() => onStartSessionType?.('manter')}
          className="group text-left rounded-xl bg-gradient-to-br from-[#152029] via-[#131722] to-[#11141c] border border-cyan-400/20 hover:border-cyan-400/45 p-3.5 transition-all flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <TactileIconBlock glowCls="bg-cyan-400">
              <Gem size={19} className="text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)]" />
            </TactileIconBlock>
            <div className="min-w-0">
              <span className="block text-xs font-normal text-slate-200">
                Estáveis
              </span>
              <span className="block text-2xl font-medium tracking-tight text-cyan-300 tabular-nums leading-tight">
                {counts.estavel}
              </span>
              <span className="block text-[10.5px] font-light text-slate-400 leading-snug mt-0.5">
                Cards recuperados tranquilamente.
              </span>
            </div>
          </div>
          <ChevronRight
            size={15}
            className="text-slate-500 group-hover:text-cyan-300 group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </button>

        {/* Fracos */}
        <button
          type="button"
          onClick={() => onStartSessionType?.('fracos')}
          className="group text-left rounded-xl bg-gradient-to-br from-[#231c15] via-[#141720] to-[#11141c] border border-amber-400/20 hover:border-amber-400/45 p-3.5 transition-all flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <TactileIconBlock glowCls="bg-amber-400">
              <Sun size={19} className="text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.7)]" />
            </TactileIconBlock>
            <div className="min-w-0">
              <span className="block text-xs font-normal text-slate-200">
                Fracos
              </span>
              <span className="block text-2xl font-medium tracking-tight text-amber-400 tabular-nums leading-tight">
                {counts.fraco}
              </span>
              <span className="block text-[10.5px] font-light text-slate-400 leading-snug mt-0.5">
                Conhecimento que ainda precisa de reforço.
              </span>
            </div>
          </div>
          <ChevronRight
            size={15}
            className="text-slate-500 group-hover:text-amber-300 group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </button>

        {/* Críticos */}
        <button
          type="button"
          onClick={() => onStartSessionType?.('esquecendo')}
          className="group text-left rounded-xl bg-gradient-to-br from-[#25161a] via-[#14161f] to-[#11141c] border border-rose-400/20 hover:border-rose-400/45 p-3.5 transition-all flex items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <TactileIconBlock glowCls="bg-rose-500">
              <Plus size={21} strokeWidth={2.8} className="text-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.75)]" />
            </TactileIconBlock>
            <div className="min-w-0">
              <span className="block text-xs font-normal text-slate-200">
                Críticos
              </span>
              <span className="block text-2xl font-medium tracking-tight text-rose-400 tabular-nums leading-tight">
                {counts.critico}
              </span>
              <span className="block text-[10.5px] font-light text-slate-400 leading-snug mt-0.5">
                Erros e brancos na avaliação.
              </span>
            </div>
          </div>
          <ChevronRight
            size={15}
            className="text-slate-500 group-hover:text-rose-300 group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </button>
      </div>

      {/* Faixa de Graves (Dificuldade persistente) */}
      <button
        type="button"
        onClick={() => onStartSessionType?.('criticos_graves')}
        className="w-full text-left rounded-xl bg-gradient-to-r from-rose-950/35 via-[#17151f] to-[#12151f] border border-rose-500/35 hover:border-rose-400/60 p-4 space-y-2.5 transition-all"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <TactileIconBlock glowCls="bg-rose-500">
              <AlertTriangle size={18} className="text-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.75)]" />
            </TactileIconBlock>
            <div className="min-w-0">
              <span className="block text-sm font-normal text-white">Graves</span>
              <span className="block text-[11px] font-light text-rose-300/90">
                Dificuldade persistente
              </span>
            </div>
          </div>

          <span className="text-2xl font-medium text-rose-400 tabular-nums shrink-0">
            {counts.graves}
          </span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-400 transition-[width] duration-500"
            style={{ width: `${gravesRatioPct}%` }}
          />
        </div>

        <div className="flex items-center gap-1.5 text-[10.5px] font-light text-slate-400">
          <Info size={12} className="text-slate-400 shrink-0" />
          <span>
            Indicador independente. Um card pode ser crítico e grave ao mesmo tempo.
          </span>
        </div>
      </button>

      {/* Barra inferior de resumo */}
      <div className="rounded-xl bg-[#141822] border border-white/[0.06] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px]">
        <div className="flex items-center gap-2 shrink-0">
          <Layers size={15} className="text-slate-400" />
          <div className="leading-tight">
            <span className="block text-sm font-medium text-white tabular-nums">
              {evaluatedTotal}
            </span>
            <span className="text-[10px] font-light text-slate-400">
              Cards avaliados
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] tabular-nums">
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            <strong className="font-medium text-white">{counts.dominado}</strong> Dominados
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-300" />
            <strong className="font-medium text-white">{counts.estavel}</strong> Estáveis
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <strong className="font-medium text-white">{counts.fraco}</strong> Fracos
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            <strong className="font-medium text-white">{counts.critico}</strong> Críticos
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
            <strong className="font-medium text-white">{counts.graves}</strong> Graves
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <XCircle size={11} className="text-slate-500" />
            <strong className="font-medium text-slate-300">{counts.sem_avaliacao}</strong> Sem avaliação
          </span>
        </div>
      </div>

      <p className="text-center text-[10.5px] italic font-light text-slate-500 pt-0.5">
        Segundo Cérebro · Sistema de Flashcards
      </p>
    </section>
  );
}
