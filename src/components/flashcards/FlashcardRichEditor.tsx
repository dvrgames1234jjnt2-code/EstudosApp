'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bold,
  Code2,
  Eye,
  Heading2,
  Highlighter,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Trash2,
  Type,
  Underline,
  Upload,
} from 'lucide-react';
import {
  type FlashcardCalloutTone,
  type FlashcardContentBlock,
  type FlashcardRichContent,
  type FlashcardTextColor,
  type FlashcardTextRun,
  isSafeImageUrl,
  normalizeRichContent,
  plainTextToRichContent,
} from '@/types/flashcardContent';
import { FlashcardRichRenderer } from './FlashcardRichRenderer';

interface FlashcardRichEditorProps {
  label: string;
  value: FlashcardRichContent;
  onChange: (next: FlashcardRichContent) => void;
  placeholder?: string;
  autoFocus?: boolean;
}

const COLOR_OPTIONS: { id: FlashcardTextColor; label: string; dot: string }[] = [
  { id: 'default', label: 'Padrão', dot: 'bg-slate-200' },
  { id: 'amber', label: 'Âmbar', dot: 'bg-amber-300' },
  { id: 'emerald', label: 'Verde', dot: 'bg-emerald-300' },
  { id: 'sky', label: 'Azul', dot: 'bg-sky-300' },
  { id: 'rose', label: 'Rosa', dot: 'bg-rose-300' },
  { id: 'violet', label: 'Violeta', dot: 'bg-violet-300' },
];

const MAX_UPLOAD_BYTES = 1_500_000;

function firstRun(runs: FlashcardTextRun[]): FlashcardTextRun {
  return runs[0] ?? { text: '' };
}

function updatePrimaryRun(
  runs: FlashcardTextRun[],
  patch: Partial<FlashcardTextRun>
): FlashcardTextRun[] {
  const base = firstRun(runs);
  return [{ ...base, ...patch }];
}

export function FlashcardRichEditor({
  label,
  value,
  onChange,
  placeholder = 'Digite o texto...',
  autoFocus = false,
}: FlashcardRichEditorProps) {
  const [tab, setTab] = useState<'edit' | 'preview' | 'json'>('edit');
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImageIdxRef = useRef<number | null>(null);

  const blocks = value.blocks.length > 0 ? value.blocks : plainTextToRichContent('').blocks;

  const setBlocks = (nextBlocks: FlashcardContentBlock[]) => {
    onChange({ version: 1, blocks: nextBlocks });
  };

  const ensureAtLeastOneBlock = (): FlashcardContentBlock[] => {
    if (blocks.length > 0) return blocks;
    return [{ type: 'paragraph', runs: [{ text: '' }] }];
  };

  const updateBlock = (index: number, nextBlock: FlashcardContentBlock) => {
    const copy = [...ensureAtLeastOneBlock()];
    copy[index] = nextBlock;
    setBlocks(copy);
  };

  const removeBlock = (index: number) => {
    const copy = blocks.filter((_, idx) => idx !== index);
    setBlocks(copy);
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setBlocks(copy);
  };

  const addBlock = (type: FlashcardContentBlock['type']) => {
    let created: FlashcardContentBlock;
    switch (type) {
      case 'heading':
        created = { type: 'heading', level: 2, runs: [{ text: '' }] };
        break;
      case 'bullet_list':
        created = { type: 'bullet_list', items: [[{ text: '' }]] };
        break;
      case 'numbered_list':
        created = { type: 'numbered_list', items: [[{ text: '' }]] };
        break;
      case 'quote':
        created = { type: 'quote', runs: [{ text: '' }] };
        break;
      case 'code':
        created = { type: 'code', language: '', text: '' };
        break;
      case 'callout':
        created = { type: 'callout', tone: 'info', title: '', runs: [{ text: '' }] };
        break;
      case 'divider':
        created = { type: 'divider' };
        break;
      case 'image':
        created = { type: 'image', url: '', alt: '', caption: '', width: 'md' };
        break;
      default:
        created = { type: 'paragraph', runs: [{ text: '' }] };
        break;
    }
    setBlocks([...blocks, created]);
    setTab('edit');
  };

  const handleOpenTab = (next: 'edit' | 'preview' | 'json') => {
    if (next === 'json') {
      setJsonDraft(JSON.stringify(value, null, 2));
      setJsonError(null);
    }
    setTab(next);
  };

  const handleApplyJson = () => {
    try {
      const parsed = JSON.parse(jsonDraft);
      const normalized = normalizeRichContent(parsed);
      if (!normalized) {
        setJsonError('JSON inválido: informe {"version": 1, "blocks": [...]}.');
        return;
      }
      setJsonError(null);
      onChange(normalized);
      setTab('preview');
    } catch {
      setJsonError('Sintaxe JSON inválida.');
    }
  };

  const handlePickLocalImage = (blockIdx: number) => {
    setUploadError(null);
    pendingImageIdxRef.current = blockIdx;
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const idx = pendingImageIdxRef.current;
    pendingImageIdxRef.current = null;
    if (!file || idx === null) return;

    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      setUploadError('Use apenas imagens PNG, JPG, WebP ou GIF.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('A imagem deve ter no máximo 1,5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!isSafeImageUrl(result)) {
        setUploadError('Não foi possível validar o arquivo selecionado.');
        return;
      }
      const existing = blocks[idx];
      if (existing && existing.type === 'image') {
        updateBlock(idx, {
          ...existing,
          url: result,
          alt: existing.alt || file.name.replace(/\.[^.]+$/, ''),
        });
      }
      setUploadError(null);
    };
    reader.readAsDataURL(file);
  };

  const activeBlocks =
    blocks.length > 0 ? blocks : ([{ type: 'paragraph', runs: [{ text: '' }] }] as FlashcardContentBlock[]);

  return (
    <div className="space-y-1.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Cabeçalho + abas */}
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] text-slate-400 font-normal">{label}</label>
        <div className="inline-flex items-center rounded-md bg-[#141414] border border-white/[0.08] p-0.5 text-[10.5px]">
          <button
            type="button"
            onClick={() => handleOpenTab('edit')}
            className={`px-2 py-0.5 rounded transition-colors ${
              tab === 'edit' ? 'bg-white/[0.12] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Editar
          </button>
          <button
            type="button"
            onClick={() => handleOpenTab('preview')}
            className={`px-2 py-0.5 rounded inline-flex items-center gap-1 transition-colors ${
              tab === 'preview' ? 'bg-white/[0.12] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye size={10} />
            Prévia
          </button>
          <button
            type="button"
            onClick={() => handleOpenTab('json')}
            className={`px-2 py-0.5 rounded transition-colors ${
              tab === 'json' ? 'bg-white/[0.12] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            JSON
          </button>
        </div>
      </div>

      {/* Barra para adicionar blocos */}
      {tab === 'edit' && (
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#161616] border border-white/[0.07] p-1">
          <button
            type="button"
            onClick={() => addBlock('paragraph')}
            title="Adicionar parágrafo"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <Type size={11} /> Texto
          </button>
          <button
            type="button"
            onClick={() => addBlock('heading')}
            title="Adicionar título"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <Heading2 size={11} /> Título
          </button>
          <button
            type="button"
            onClick={() => addBlock('bullet_list')}
            title="Adicionar lista"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <List size={11} /> Lista
          </button>
          <button
            type="button"
            onClick={() => addBlock('numbered_list')}
            title="Adicionar lista numerada"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <ListOrdered size={11} /> Numerada
          </button>
          <button
            type="button"
            onClick={() => addBlock('callout')}
            title="Adicionar caixa de destaque"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <AlertTriangle size={11} /> Destaque
          </button>
          <button
            type="button"
            onClick={() => addBlock('quote')}
            title="Adicionar citação"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <Quote size={11} /> Citação
          </button>
          <button
            type="button"
            onClick={() => addBlock('code')}
            title="Adicionar código"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <Code2 size={11} /> Código
          </button>
          <button
            type="button"
            onClick={() => addBlock('divider')}
            title="Adicionar divisor"
            className="px-2 py-1 rounded text-[10.5px] text-slate-300 hover:bg-white/[0.07] inline-flex items-center gap-1"
          >
            <Minus size={11} /> Linha
          </button>
          <button
            type="button"
            onClick={() => addBlock('image')}
            title="Adicionar imagem"
            className="px-2 py-1 rounded text-[10.5px] text-amber-200 hover:bg-amber-500/15 inline-flex items-center gap-1"
          >
            <ImagePlus size={11} /> Imagem
          </button>
        </div>
      )}

      {uploadError && (
        <p className="text-[11px] text-rose-400">{uploadError}</p>
      )}

      {/* Modo Prévia */}
      {tab === 'preview' && (
        <div className="min-h-[96px] rounded-lg bg-[#141414] border border-white/[0.09] p-3.5 text-sm text-slate-100">
          {value.blocks.length > 0 ? (
            <FlashcardRichRenderer content={value} />
          ) : (
            <p className="text-xs text-slate-500">Nada para pré-visualizar ainda.</p>
          )}
        </div>
      )}

      {/* Modo JSON */}
      {tab === 'json' && (
        <div className="space-y-2">
          <textarea
            rows={8}
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            className="w-full rounded-lg bg-[#101216] border border-white/[0.09] p-3 font-mono text-[11.5px] text-sky-100 focus:outline-none focus:border-white/25 resize-y"
          />
          {jsonError && <p className="text-[11px] text-rose-400">{jsonError}</p>}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleApplyJson}
              className="px-3 py-1.5 rounded-md bg-white/[0.1] hover:bg-white/[0.16] text-xs text-white transition-colors"
            >
              Aplicar JSON
            </button>
          </div>
        </div>
      )}

      {/* Modo Editor de Blocos */}
      {tab === 'edit' && (
        <div className="space-y-2">
          {activeBlocks.map((block, idx) => {
            const isDeletable = blocks.length > 1 || blocks.length === 1;
            const run =
              block.type === 'paragraph' ||
              block.type === 'heading' ||
              block.type === 'quote' ||
              block.type === 'callout'
                ? firstRun(block.runs)
                : null;

            return (
              <div
                key={`edit-block-${idx}`}
                className="rounded-lg bg-[#141414] border border-white/[0.09] p-2.5 space-y-2"
              >
                {/* Barra do bloco */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {run && (
                      <>
                        <button
                          type="button"
                          title="Negrito"
                          onClick={() => {
                            if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote' || block.type === 'callout') {
                              updateBlock(idx, { ...block, runs: updatePrimaryRun(block.runs, { bold: !run.bold }) });
                            }
                          }}
                          className={`w-6 h-6 rounded flex items-center justify-center ${
                            run.bold ? 'bg-white/[0.16] text-white' : 'text-slate-400 hover:bg-white/[0.07]'
                          }`}
                        >
                          <Bold size={11} />
                        </button>
                        <button
                          type="button"
                          title="Itálico"
                          onClick={() => {
                            if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote' || block.type === 'callout') {
                              updateBlock(idx, { ...block, runs: updatePrimaryRun(block.runs, { italic: !run.italic }) });
                            }
                          }}
                          className={`w-6 h-6 rounded flex items-center justify-center ${
                            run.italic ? 'bg-white/[0.16] text-white' : 'text-slate-400 hover:bg-white/[0.07]'
                          }`}
                        >
                          <Italic size={11} />
                        </button>
                        <button
                          type="button"
                          title="Sublinhado"
                          onClick={() => {
                            if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote' || block.type === 'callout') {
                              updateBlock(idx, { ...block, runs: updatePrimaryRun(block.runs, { underline: !run.underline }) });
                            }
                          }}
                          className={`w-6 h-6 rounded flex items-center justify-center ${
                            run.underline ? 'bg-white/[0.16] text-white' : 'text-slate-400 hover:bg-white/[0.07]'
                          }`}
                        >
                          <Underline size={11} />
                        </button>
                        <button
                          type="button"
                          title="Marca-texto"
                          onClick={() => {
                            if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote' || block.type === 'callout') {
                              updateBlock(idx, { ...block, runs: updatePrimaryRun(block.runs, { highlight: !run.highlight }) });
                            }
                          }}
                          className={`w-6 h-6 rounded flex items-center justify-center ${
                            run.highlight ? 'bg-amber-400/25 text-amber-200' : 'text-slate-400 hover:bg-white/[0.07]'
                          }`}
                        >
                          <Highlighter size={11} />
                        </button>
                        <button
                          type="button"
                          title="Código inline"
                          onClick={() => {
                            if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote' || block.type === 'callout') {
                              updateBlock(idx, { ...block, runs: updatePrimaryRun(block.runs, { code: !run.code }) });
                            }
                          }}
                          className={`w-6 h-6 rounded flex items-center justify-center ${
                            run.code ? 'bg-sky-500/25 text-sky-200' : 'text-slate-400 hover:bg-white/[0.07]'
                          }`}
                        >
                          <Code2 size={11} />
                        </button>
                        <div className="flex items-center gap-1 ml-1">
                          {COLOR_OPTIONS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              title={`Cor: ${c.label}`}
                              onClick={() => {
                                if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote' || block.type === 'callout') {
                                  updateBlock(idx, { ...block, runs: updatePrimaryRun(block.runs, { color: c.id }) });
                                }
                              }}
                              className={`w-3 h-3 rounded-full ${c.dot} transition-transform ${
                                (run.color ?? 'default') === c.id ? 'ring-1 ring-white scale-110' : 'opacity-45 hover:opacity-80'
                              }`}
                            />
                          ))}
                        </div>
                      </>
                    )}
                    {!run && (
                      <span className="text-[10.5px] uppercase tracking-wider text-slate-500 px-1">
                        {block.type === 'image'
                          ? 'Imagem'
                          : block.type === 'code'
                          ? 'Código'
                          : block.type === 'bullet_list'
                          ? 'Lista'
                          : block.type === 'numbered_list'
                          ? 'Numerada'
                          : 'Divisor'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5">
                    {blocks.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => moveBlock(idx, -1)}
                          disabled={idx === 0}
                          className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:text-slate-200 disabled:opacity-30"
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveBlock(idx, 1)}
                          disabled={idx === blocks.length - 1}
                          className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:text-slate-200 disabled:opacity-30"
                        >
                          <ArrowDown size={11} />
                        </button>
                      </>
                    )}
                    {isDeletable && blocks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => removeBlock(idx)}
                        title="Remover bloco"
                        className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Corpo do bloco */}
                {(block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote') && (
                  <textarea
                    rows={block.type === 'heading' ? 1 : 2}
                    autoFocus={autoFocus && idx === 0}
                    value={firstRun(block.runs).text}
                    onChange={(e) =>
                      updateBlock(idx, {
                        ...block,
                        runs: updatePrimaryRun(block.runs, { text: e.target.value }),
                      })
                    }
                    placeholder={
                      block.type === 'heading'
                        ? 'Título da seção...'
                        : block.type === 'quote'
                        ? 'Citação ou artigo de lei...'
                        : placeholder
                    }
                    className={`w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none resize-y ${
                      block.type === 'heading' ? 'font-semibold' : ''
                    } ${block.type === 'quote' ? 'italic border-l-2 border-amber-300/40 pl-2.5' : ''}`}
                  />
                )}

                {block.type === 'callout' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <select
                        value={block.tone ?? 'info'}
                        onChange={(e) =>
                          updateBlock(idx, {
                            ...block,
                            tone: e.target.value as FlashcardCalloutTone,
                          })
                        }
                        className="bg-[#1b1f27] border border-white/[0.1] rounded px-2 py-1 text-[11px] text-slate-200"
                      >
                        <option value="info">Info</option>
                        <option value="tip">Dica</option>
                        <option value="warning">Atenção</option>
                        <option value="danger">Pegadinha</option>
                      </select>
                      <input
                        type="text"
                        value={block.title ?? ''}
                        onChange={(e) => updateBlock(idx, { ...block, title: e.target.value })}
                        placeholder="Título do destaque (opcional)"
                        className="flex-1 bg-[#1b1f27] border border-white/[0.1] rounded px-2 py-1 text-[11.5px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={firstRun(block.runs).text}
                      onChange={(e) =>
                        updateBlock(idx, {
                          ...block,
                          runs: updatePrimaryRun(block.runs, { text: e.target.value }),
                        })
                      }
                      placeholder="Texto do destaque..."
                      className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none resize-y"
                    />
                  </div>
                )}

                {(block.type === 'bullet_list' || block.type === 'numbered_list') && (
                  <textarea
                    rows={3}
                    value={block.items.map((it) => firstRun(it).text).join('\n')}
                    onChange={(e) => {
                      const lines = e.target.value.split('\n').map((t) => [{ text: t }]);
                      updateBlock(idx, { ...block, items: lines });
                    }}
                    placeholder="Um item por linha..."
                    className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none resize-y"
                  />
                )}

                {block.type === 'code' && (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={block.language ?? ''}
                      onChange={(e) => updateBlock(idx, { ...block, language: e.target.value })}
                      placeholder="Linguagem (ex.: sql, js, formula)"
                      className="w-48 bg-[#1b1f27] border border-white/[0.1] rounded px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
                    />
                    <textarea
                      rows={3}
                      value={block.text}
                      onChange={(e) => updateBlock(idx, { ...block, text: e.target.value })}
                      placeholder="Cole o código ou fórmula..."
                      className="w-full bg-[#0d1016] rounded p-2 font-mono text-[11.5px] text-sky-100 placeholder:text-slate-600 focus:outline-none resize-y"
                    />
                  </div>
                )}

                {block.type === 'image' && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={block.url}
                        onChange={(e) => updateBlock(idx, { ...block, url: e.target.value })}
                        placeholder="Cole a URL da imagem (https://...) ou envie um arquivo"
                        className="flex-1 min-w-[200px] bg-[#1b1f27] border border-white/[0.1] rounded px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handlePickLocalImage(idx)}
                        className="px-2.5 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] text-amber-200 inline-flex items-center gap-1.5 shrink-0"
                      >
                        <Upload size={11} />
                        Enviar
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={block.caption ?? ''}
                        onChange={(e) => updateBlock(idx, { ...block, caption: e.target.value })}
                        placeholder="Legenda (opcional)"
                        className="flex-1 min-w-[140px] bg-[#1b1f27] border border-white/[0.1] rounded px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
                      />
                      <select
                        value={block.width ?? 'md'}
                        onChange={(e) =>
                          updateBlock(idx, {
                            ...block,
                            width: e.target.value as 'sm' | 'md' | 'full',
                          })
                        }
                        className="bg-[#1b1f27] border border-white/[0.1] rounded px-2 py-1 text-[11px] text-slate-200"
                      >
                        <option value="sm">Pequena</option>
                        <option value="md">Média</option>
                        <option value="full">Largura total</option>
                      </select>
                    </div>
                    {block.url && isSafeImageUrl(block.url) && (
                      <div className="rounded-lg bg-black/30 p-2 flex justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={block.url}
                          alt={block.alt || block.caption || 'Prévia'}
                          className="max-h-[140px] w-auto rounded object-contain"
                        />
                      </div>
                    )}
                    {block.url && !isSafeImageUrl(block.url) && (
                      <p className="text-[11px] text-rose-400">
                        URL inválida ou esquema não permitido (use https://, /... ou imagem PNG/JPG/WebP/GIF).
                      </p>
                    )}
                  </div>
                )}

                {block.type === 'divider' && (
                  <hr className="border-white/[0.12] my-1" />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
