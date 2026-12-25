'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Type,
} from 'lucide-react';
import {
  STATUS_DOT_EMOJIS,
  type BlockEditorBlockType,
} from '@/types/blocosEditor';

export interface SlashMenuItem {
  id: string;
  label: string;
  description: string;
  keywords: string;
  kind: 'type' | 'emoji';
  blockType?: BlockEditorBlockType;
  emoji?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SLASH_ITEMS: SlashMenuItem[] = [
  {
    id: 'toggle',
    label: 'Toggle (Lista suspensa)',
    description: 'Esconde e expande questões, respostas e imagens',
    keywords: 'toggle suspensa lista seta questao resposta abrir fechar',
    kind: 'type',
    blockType: 'toggle',
    icon: ChevronRight,
  },
  {
    id: 'image',
    label: 'Imagem',
    description: 'Enviar print, colar (Ctrl+V) ou usar URL',
    keywords: 'imagem foto print screenshot img upload',
    kind: 'type',
    blockType: 'image',
    icon: ImageIcon,
  },
  {
    id: 'paragraph',
    label: 'Texto',
    description: 'Parágrafo simples',
    keywords: 'texto paragrafo p normal',
    kind: 'type',
    blockType: 'paragraph',
    icon: Type,
  },
  {
    id: 'heading_1',
    label: 'Título 1',
    description: 'Seção grande',
    keywords: 'titulo 1 h1 heading grande',
    kind: 'type',
    blockType: 'heading_1',
    icon: Heading1,
  },
  {
    id: 'heading_2',
    label: 'Título 2',
    description: 'Seção média',
    keywords: 'titulo 2 h2 heading media',
    kind: 'type',
    blockType: 'heading_2',
    icon: Heading2,
  },
  {
    id: 'heading_3',
    label: 'Título 3',
    description: 'Subseção pequena',
    keywords: 'titulo 3 h3 heading pequena',
    kind: 'type',
    blockType: 'heading_3',
    icon: Heading3,
  },
  {
    id: 'bullet',
    label: 'Lista com marcadores',
    description: 'Tópicos simples com bolinha',
    keywords: 'lista marcador bullet bolinha topico',
    kind: 'type',
    blockType: 'bullet',
    icon: List,
  },
  {
    id: 'numbered',
    label: 'Lista numerada',
    description: 'Itens em ordem 1, 2, 3',
    keywords: 'lista numerada numero ordem',
    kind: 'type',
    blockType: 'numbered',
    icon: ListOrdered,
  },
  {
    id: 'callout',
    label: 'Destaque (Callout)',
    description: 'Caixa destacada para regras e macetes',
    keywords: 'callout destaque caixa nota macete alerta',
    kind: 'type',
    blockType: 'callout',
    icon: MessageSquareQuote,
  },
  {
    id: 'code',
    label: 'Bloco de código / fórmula',
    description: 'Texto monoespaçado',
    keywords: 'codigo formula mono code',
    kind: 'type',
    blockType: 'code',
    icon: Code2,
  },
  {
    id: 'divider',
    label: 'Divisor',
    description: 'Linha horizontal sutil',
    keywords: 'divisor linha separador hr',
    kind: 'type',
    blockType: 'divider',
    icon: Minus,
  },
];

interface BlockSlashMenuProps {
  query: string;
  onSelectType: (type: BlockEditorBlockType) => void;
  onSelectEmoji: (emoji: string) => void;
  onClose: () => void;
}

export default function BlockSlashMenu({
  query,
  onSelectType,
  onSelectEmoji,
  onClose,
}: BlockSlashMenuProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const typeItems = !q
      ? SLASH_ITEMS
      : SLASH_ITEMS.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.keywords.includes(q) ||
            item.description.toLowerCase().includes(q)
        );
    const emojiItems: SlashMenuItem[] = STATUS_DOT_EMOJIS.filter(
      (st) => !q || st.label.toLowerCase().includes(q) || st.emoji.includes(q)
    ).map((st) => ({
      id: `emoji_${st.emoji}`,
      label: `${st.emoji} ${st.label}`,
      description: 'Adicionar marcador ao bloco',
      keywords: st.label.toLowerCase(),
      kind: 'emoji',
      emoji: st.emoji,
      icon: Type,
    }));
    return [...typeItems, ...(q ? emojiItems : [])];
  }, [query]);

  const safeActiveIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (filtered.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = filtered[safeActiveIndex];
        if (!chosen) return;
        if (chosen.kind === 'type' && chosen.blockType) {
          onSelectType(chosen.blockType);
        } else if (chosen.kind === 'emoji' && chosen.emoji) {
          onSelectEmoji(chosen.emoji);
        }
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [filtered, onClose, onSelectEmoji, onSelectType, safeActiveIndex]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="listbox"
      aria-label="Comandos de bloco"
      className="absolute left-0 top-full mt-1 z-50 w-72 max-h-80 overflow-y-auto rounded-lg border border-white/10 bg-[#252525] shadow-2xl shadow-black/60 p-1.5 text-[#e8e8e6]"
    >
      <div className="px-2 py-1 text-[11px] font-medium text-[#9b9a97] flex items-center justify-between">
        <span>Blocos básicos</span>
        {query && <span className="text-[10px] text-[#7c7b77]">/{query}</span>}
      </div>

      {filtered.length === 0 ? (
        <div className="px-2.5 py-3 text-xs text-[#9b9a97]">Nenhum bloco encontrado.</div>
      ) : (
        <div className="space-y-0.5">
          {filtered.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === safeActiveIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (item.kind === 'type' && item.blockType) {
                    onSelectType(item.blockType);
                  } else if (item.kind === 'emoji' && item.emoji) {
                    onSelectEmoji(item.emoji);
                  }
                }}
                className={`w-full flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors ${
                  active ? 'bg-white/10 text-white' : 'text-[#e8e8e6] hover:bg-white/[0.06]'
                }`}
              >
                <div className="w-8 h-8 rounded border border-white/10 bg-[#191919] flex items-center justify-center shrink-0">
                  {item.kind === 'emoji' && item.emoji ? (
                    <span className="text-base leading-none">{item.emoji}</span>
                  ) : (
                    <Icon className="w-4 h-4 text-[#d4d4d1]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium truncate">{item.label}</p>
                  <p className="text-[11px] text-[#9b9a97] truncate">{item.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {!query && (
        <div className="mt-1.5 pt-1.5 border-t border-white/[0.08] px-1.5 pb-0.5">
          <p className="text-[10px] text-[#9b9a97] px-1 mb-1">Status rápido</p>
          <div className="flex items-center gap-1 flex-wrap">
            {STATUS_DOT_EMOJIS.map((st) => (
              <button
                key={st.emoji}
                type="button"
                title={st.label}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelectEmoji(st.emoji);
                }}
                className="w-7 h-7 rounded hover:bg-white/10 flex items-center justify-center text-sm transition"
              >
                {st.emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
