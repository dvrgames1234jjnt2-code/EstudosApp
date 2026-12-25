'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Copy,
  FolderInput,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Repeat2,
  Trash2,
} from 'lucide-react';
import {
  BLOCK_TEXT_COLORS,
  collectSubtreeIds,
  STATUS_DOT_EMOJIS,
  type BlockEditorBlock,
  type BlockEditorBlockType,
  type BlockEditorPage,
} from '@/types/blocosEditor';

const TURN_INTO_OPTIONS: { type: BlockEditorBlockType; label: string }[] = [
  { type: 'toggle', label: 'Toggle (Lista suspensa)' },
  { type: 'paragraph', label: 'Texto' },
  { type: 'heading_1', label: 'Título 1' },
  { type: 'heading_2', label: 'Título 2' },
  { type: 'heading_3', label: 'Título 3' },
  { type: 'bullet', label: 'Lista com marcador' },
  { type: 'numbered', label: 'Lista numerada' },
  { type: 'callout', label: 'Destaque (Callout)' },
  { type: 'code', label: 'Código / Fórmula' },
];

interface BlockHandleMenuProps {
  block: BlockEditorBlock;
  allBlocks: BlockEditorBlock[];
  pages: BlockEditorPage[];
  canIndent: boolean;
  canOutdent: boolean;
  onAddChild: (type: BlockEditorBlockType) => void;
  onTurnInto: (type: BlockEditorBlockType) => void;
  onToggleEmoji: (emoji: string) => void;
  onChangeColor: (color: string | null) => void;
  onMoveTo: (targetPageId: string, targetParentId: string | null) => void;
  onIndent: () => void;
  onOutdent: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export default function BlockHandleMenu({
  block,
  allBlocks,
  pages,
  canIndent,
  canOutdent,
  onAddChild,
  onTurnInto,
  onToggleEmoji,
  onChangeColor,
  onMoveTo,
  onIndent,
  onOutdent,
  onDuplicate,
  onDelete,
  onClose,
}: BlockHandleMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [subMenu, setSubMenu] = useState<'none' | 'turnInto' | 'move' | 'color'>('none');
  const [moveSearch, setMoveSearch] = useState('');

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [onClose]);

  const invalidParentIds = useMemo(() => {
    return new Set(collectSubtreeIds(allBlocks, block.id));
  }, [allBlocks, block.id]);

  const moveTargets = useMemo(() => {
    const q = moveSearch.trim().toLowerCase();
    const pageOptions = pages
      .filter((p) => !q || p.title.toLowerCase().includes(q))
      .map((p) => ({
        key: `page:${p.id}`,
        label: `${p.icon || '📄'} ${p.title || 'Sem título'}`,
        sublabel: 'Raiz da página',
        targetPageId: p.id,
        targetParentId: null as string | null,
      }));

    const pageMap = new Map(pages.map((p) => [p.id, p]));
    const toggleTargets = allBlocks
      .filter((b) => b.type === 'toggle' && !invalidParentIds.has(b.id))
      .filter((b) => !q || b.content.toLowerCase().includes(q))
      .slice(0, 80)
      .map((b) => {
        const pg = pageMap.get(b.pageId);
        return {
          key: `blk:${b.id}`,
          label: `▸ ${b.content.trim() || 'Toggle sem nome'}`,
          sublabel: pg ? `${pg.icon || '📄'} ${pg.title || 'Sem título'}` : 'Toggle',
          targetPageId: b.pageId,
          targetParentId: b.id,
        };
      });

    return [...pageOptions, ...toggleTargets];
  }, [allBlocks, invalidParentIds, moveSearch, pages]);

  return (
    <div
      ref={menuRef}
      className="absolute left-0 top-full mt-1 z-50 w-64 rounded-lg border border-white/10 bg-[#252525] shadow-2xl shadow-black/70 p-1.5 text-[13px] text-[#e8e8e6]"
    >
      {subMenu === 'none' && (
        <div className="space-y-0.5">
          {/* Status rápido */}
          <div className="px-1.5 py-1 border-b border-white/[0.07] mb-1">
            <div className="text-[10px] font-medium text-[#9b9a97] mb-1 px-0.5">
              Status rápido
            </div>
            <div className="flex items-center gap-0.5 flex-wrap">
              {STATUS_DOT_EMOJIS.map((st) => (
                <button
                  key={st.emoji}
                  type="button"
                  title={st.label}
                  onClick={() => {
                    onToggleEmoji(st.emoji);
                    onClose();
                  }}
                  className="w-7 h-7 rounded hover:bg-white/10 flex items-center justify-center text-sm transition"
                >
                  {st.emoji}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onAddChild('toggle');
              onClose();
            }}
            className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
          >
            <Plus className="w-3.5 h-3.5 text-[#9b9a97]" />
            <span>Adicionar sub-toggle dentro</span>
          </button>

          <button
            type="button"
            onClick={() => setSubMenu('turnInto')}
            className="w-full flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
          >
            <span className="flex items-center gap-2">
              <Repeat2 className="w-3.5 h-3.5 text-[#9b9a97]" />
              Transformar em
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#7c7b77]" />
          </button>

          <button
            type="button"
            onClick={() => setSubMenu('move')}
            className="w-full flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
          >
            <span className="flex items-center gap-2">
              <FolderInput className="w-3.5 h-3.5 text-[#9b9a97]" />
              Mover para...
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#7c7b77]" />
          </button>

          <button
            type="button"
            onClick={() => setSubMenu('color')}
            className="w-full flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
          >
            <span className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded-sm border border-white/20 flex items-center justify-center text-[10px] font-bold">
                A
              </span>
              Cor do texto
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#7c7b77]" />
          </button>

          <div className="my-1 border-t border-white/[0.07]" />

          <button
            type="button"
            disabled={!canIndent}
            onClick={() => {
              onIndent();
              onClose();
            }}
            className="w-full flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-white/10 text-left disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-2">
              <IndentIncrease className="w-3.5 h-3.5 text-[#9b9a97]" />
              Mover para dentro
            </span>
            <span className="text-[10px] text-[#7c7b77]">Tab</span>
          </button>

          <button
            type="button"
            disabled={!canOutdent}
            onClick={() => {
              onOutdent();
              onClose();
            }}
            className="w-full flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-white/10 text-left disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <span className="flex items-center gap-2">
              <IndentDecrease className="w-3.5 h-3.5 text-[#9b9a97]" />
              Recuar nível
            </span>
            <span className="text-[10px] text-[#7c7b77]">Shift+Tab</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicate();
              onClose();
            }}
            className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/10 text-left"
          >
            <Copy className="w-3.5 h-3.5 text-[#9b9a97]" />
            <span>Duplicar bloco</span>
          </button>

          <div className="my-1 border-t border-white/[0.07]" />

          <button
            type="button"
            onClick={() => {
              onDelete();
              onClose();
            }}
            className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-rose-300 hover:bg-rose-500/15 text-left"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir</span>
          </button>
        </div>
      )}

      {subMenu === 'turnInto' && (
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => setSubMenu('none')}
            className="w-full px-2 py-1 text-[11px] text-[#9b9a97] hover:text-white text-left"
          >
            ← Transformar em
          </button>
          {TURN_INTO_OPTIONS.map((opt) => (
            <button
              key={opt.type}
              type="button"
              onClick={() => {
                onTurnInto(opt.type);
                onClose();
              }}
              className={`w-full rounded-md px-2 py-1.5 text-left hover:bg-white/10 ${
                block.type === opt.type ? 'bg-white/10 text-white font-medium' : ''
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {subMenu === 'color' && (
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => setSubMenu('none')}
            className="w-full px-2 py-1 text-[11px] text-[#9b9a97] hover:text-white text-left"
          >
            ← Cor do texto
          </button>
          {BLOCK_TEXT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onChangeColor(c.id === 'default' ? null : c.id);
                onClose();
              }}
              className={`w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-white/10 ${
                (block.color ?? 'default') === c.id ? 'bg-white/10 font-medium' : ''
              }`}
            >
              <span className={`font-bold ${c.className}`}>A</span>
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      )}

      {subMenu === 'move' && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setSubMenu('none')}
            className="w-full px-2 py-0.5 text-[11px] text-[#9b9a97] hover:text-white text-left"
          >
            ← Mover bloco para...
          </button>
          <input
            type="text"
            autoFocus
            value={moveSearch}
            onChange={(e) => setMoveSearch(e.target.value)}
            placeholder="Buscar página ou toggle..."
            className="w-full rounded-md bg-[#191919] border border-white/10 px-2 py-1.5 text-xs text-white placeholder:text-[#7c7b77] outline-none focus:border-blue-400/60"
          />
          <div className="max-h-56 overflow-y-auto space-y-0.5">
            {moveTargets.length === 0 ? (
              <p className="px-2 py-2 text-xs text-[#9b9a97]">Nenhum destino encontrado.</p>
            ) : (
              moveTargets.map((target) => (
                <button
                  key={target.key}
                  type="button"
                  onClick={() => {
                    onMoveTo(target.targetPageId, target.targetParentId);
                    onClose();
                  }}
                  className="w-full rounded-md px-2 py-1.5 text-left hover:bg-white/10 transition"
                >
                  <p className="text-xs text-[#e8e8e6] truncate">{target.label}</p>
                  <p className="text-[10px] text-[#7c7b77] truncate">{target.sublabel}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
