'use client';

import React from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Feather,
  Filter,
  Gem,
  Plus,
  Sun,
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
  const totalBase = Math.max(1, counts.total);

  const pct = (value: number) => Math.round((value / totalBase) * 100);
  const gravesRatioPct =
    evaluatedTotal > 0
      ? Math.min(100, Math.round((counts.graves / evaluatedTotal) * 100))
      : counts.graves > 0
      ? 100
      : 0;

  const stateTiles = [
    {
      id: 'dominado',
      label: 'Dominados',
      hint: 'Memória consolidada',
      count: counts.dominado,
      sessionType: 'manter' as FlashcardSessionType,
      icon: Feather,
      accentText: 'text-[#9CB9D6]',
      iconColor: 'text-[#7DA2C8]',
      barColor: 'bg-[#5E84AD]',
    },
    {
      id: 'estavel',
      label: 'Estáveis',
      hint: 'Recuperação tranquila',
      count: counts.estavel,
      sessionType: 'manter' as FlashcardSessionType,
      icon: Gem,
      accentText: 'text-[#99BFA9]',
      iconColor: 'text-[#78A68F]',
      barColor: 'bg-[#5C8A73]',
    },
    {
      id: 'fraco',
      label: 'Fracos',
      hint: 'Precisam de reforço',
      count: counts.fraco,
      sessionType: 'fracos' as FlashcardSessionType,
      icon: Sun,
      accentText: 'text-[#CEB487]',
      iconColor: 'text-[#B89966]',
      barColor: 'bg-[#9E8254]',
    },
    {
      id: 'critico',
      label: 'Críticos',
      hint: 'Erros e brancos recentes',
      count: counts.critico,
      sessionType: 'esquecendo' as FlashcardSessionType,
      icon: Plus,
      accentText: 'text-[#D0959B]',
      iconColor: 'text-[#B5767D]',
      barColor: 'bg-[#9B5F66]',
    },
  ];

  return (
    <section
      aria-labelledby="memory-progress-heading"
      className="rounded-xl bg-[#191B20] border border-white/[0.08] p-5 space-y-5 h-full flex flex-col"
    >
      {/* Cabeçalho com hierarquia clara e filtro alinhado */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="memory-progress-heading"
            className="text-[15px] font-semibold tracking-tight text-[#F1F5F9]"
          >
            Seu progresso
          </h2>
          <p className="text-xs text-[#9AA5B4] mt-0.5 tabular-nums">
            {evaluatedTotal} avaliadas · {counts.sem_avaliacao} sem avaliação
          </p>
        </div>

        <label className="inline-flex items-center gap-1.5 h-8 rounded-lg bg-[#121418] border border-white/[0.08] px-2.5 text-xs text-[#CBD5E1] cursor-pointer focus-within:border-blue-400/70 focus-within:ring-1 focus-within:ring-blue-400/40">
          <Filter size={12} aria-hidden="true" className="text-[#8E99A8] shrink-0" />
          <span className="sr-only">Filtrar progresso por baralho</span>
          <select
            value={selectedDeckFilter}
            onChange={(e) => onChangeDeckFilter(e.target.value)}
            className="bg-transparent text-xs text-[#E2E8F0] focus:outline-none cursor-pointer max-w-[150px]"
          >
            <option value="all" className="bg-[#191B20]">
              Todos ({totalGlobalCards})
            </option>
            {decks.map((d) => (
              <option key={d.id} value={d.id} className="bg-[#191B20]">
                {nodeMap.get(d.id)?.fullPath ?? d.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Barra de distribuição limpa (zero ruído, proporção visual imediata) */}
      <div className="space-y-2">
        <div
          className="h-2 w-full rounded-full bg-[#242830] overflow-hidden flex"
          role="img"
          aria-label={`Distribuição de memória: ${counts.dominado} dominados, ${counts.estavel} estáveis, ${counts.fraco} fracos, ${counts.critico} críticos, ${counts.sem_avaliacao} sem avaliação`}
        >
          {counts.dominado > 0 && (
            <div
              className="h-full bg-[#5E84AD] transition-[width] duration-300"
              style={{ width: `${pct(counts.dominado)}%` }}
            />
          )}
          {counts.estavel > 0 && (
            <div
              className="h-full bg-[#5C8A73] transition-[width] duration-300"
              style={{ width: `${pct(counts.estavel)}%` }}
            />
          )}
          {counts.fraco > 0 && (
            <div
              className="h-full bg-[#9E8254] transition-[width] duration-300"
              style={{ width: `${pct(counts.fraco)}%` }}
            />
          )}
          {counts.critico > 0 && (
            <div
              className="h-full bg-[#9B5F66] transition-[width] duration-300"
              style={{ width: `${pct(counts.critico)}%` }}
            />
          )}
        </div>
        <div className="flex items-center justify-between text-[11px] text-[#8E99A8] tabular-nums">
          <span>
            {counts.total > 0
              ? `${Math.round(((counts.dominado + counts.estavel) / totalBase) * 100)}% consolidado`
              : 'Sem cartas ainda'}
          </span>
          <span>{counts.total} no total</span>
        </div>
      </div>

      {/* Grade 2x2 de estados — superfícies foscas e limpas, sem neon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {stateTiles.map((item) => {
          const Icon = item.icon;
          const isEmpty = item.count === 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onStartSessionType?.(item.sessionType)}
              aria-label={`Estudar ${item.label.toLowerCase()}: ${item.count} cartas`}
              className={`group text-left rounded-lg bg-[#20232A] hover:bg-[#262A33] border border-white/[0.06] hover:border-white/[0.14] p-3.5 transition-colors flex flex-col justify-between gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                isEmpty ? 'opacity-80' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]">
                  <Icon
                    size={13}
                    aria-hidden="true"
                    className={`${item.iconColor} shrink-0`}
                  />
                  <span>{item.label}</span>
                </span>
                <ChevronRight
                  size={13}
                  aria-hidden="true"
                  className="text-[#6E7A8A] group-hover:text-[#E2E8F0] group-hover:translate-x-0.5 transition-all shrink-0"
                />
              </div>

              <div>
                <span
                  className={`block text-2xl font-semibold tracking-tight tabular-nums leading-none ${
                    isEmpty ? 'text-[#8E99A8]' : item.accentText
                  }`}
                >
                  {item.count}
                </span>
                <span className="block text-[11px] text-[#8E99A8] mt-1.5">
                  {item.hint}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Atenção prioritária: Graves (contraste discreto e fosco) */}
      <button
        type="button"
        onClick={() => onStartSessionType?.('criticos_graves')}
        aria-label={`Estudar dificuldades graves: ${counts.graves} cartas`}
        className={`mt-auto w-full text-left rounded-lg border p-3.5 space-y-2.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#A3666D]/80 ${
          counts.graves > 0
            ? 'bg-[#261C1E] hover:bg-[#2E2225] border-[#946066]/45 hover:border-[#B0777D]/65'
            : 'bg-[#20232A] hover:bg-[#272B34] border-white/[0.06] hover:border-white/[0.14]'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle
              size={15}
              aria-hidden="true"
              className={counts.graves > 0 ? 'text-[#C27E85] shrink-0' : 'text-[#8791A0] shrink-0'}
            />
            <div className="min-w-0">
              <span className="block text-[13px] font-medium text-[#EAECEF]">
                Graves
              </span>
              <span className="block text-[11px] text-[#8D96A5] truncate">
                Dificuldade persistente · indicador independente
              </span>
            </div>
          </div>

          <span
            className={`text-xl font-semibold tabular-nums shrink-0 ${
              counts.graves > 0 ? 'text-[#D0959B]' : 'text-[#8791A0]'
            }`}
          >
            {counts.graves}
          </span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#A65F67] transition-[width] duration-300"
            style={{ width: `${gravesRatioPct}%` }}
          />
        </div>
      </button>
    </section>
  );
}
