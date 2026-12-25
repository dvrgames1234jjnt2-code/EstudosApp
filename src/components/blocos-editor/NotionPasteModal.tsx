'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ClipboardPaste, Image as ImageIcon, Layers, X } from 'lucide-react';
import {
  parseNotionClipboardData,
  parseNotionDataTransfer,
  type ClipboardParseResult,
  type ParsedBlockNode,
} from '@/lib/notionClipboardParser';

interface NotionPasteModalProps {
  open: boolean;
  hasActivePage: boolean;
  onClose: () => void;
  onInsert: (result: ClipboardParseResult) => void;
}

function countTreeNodes(nodes: ParsedBlockNode[]): number {
  let total = 0;
  for (const n of nodes) {
    total += 1 + countTreeNodes(n.children);
  }
  return total;
}

function PreviewTree({ nodes, depth = 0 }: { nodes: ParsedBlockNode[]; depth?: number }) {
  if (depth > 4) return null;
  const visible = nodes.slice(0, 30);
  return (
    <div className={depth > 0 ? 'ml-4 pl-2 border-l border-white/10 space-y-1' : 'space-y-1'}>
      {visible.map((node, idx) => (
        <div key={`${depth}-${idx}`} className="text-xs text-[#d4d4d1]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9b9a97] shrink-0">
              {node.type === 'toggle'
                ? '▸ toggle'
                : node.type === 'image'
                ? 'imagem'
                : node.type === 'heading_1'
                ? 'H1'
                : node.type === 'heading_2'
                ? 'H2'
                : node.type === 'heading_3'
                ? 'H3'
                : node.type === 'bullet'
                ? 'lista'
                : node.type === 'numbered'
                ? '1.'
                : node.type === 'callout'
                ? 'destaque'
                : node.type === 'code'
                ? 'código'
                : node.type === 'divider'
                ? 'linha'
                : 'texto'}
            </span>
            <span className="truncate">
              {node.type === 'image'
                ? node.imageUrl
                  ? node.imageCaption || 'Imagem pronta'
                  : 'Espaço para imagem (cole print ou envie)'
                : node.content || '(vazio)'}
            </span>
          </div>
          {node.children.length > 0 && (
            <div className="mt-1">
              <PreviewTree nodes={node.children} depth={depth + 1} />
            </div>
          )}
        </div>
      ))}
      {nodes.length > visible.length && (
        <p className="text-[11px] text-[#7c7b77]">
          … e mais {nodes.length - visible.length} bloco(s) neste nível.
        </p>
      )}
    </div>
  );
}

export default function NotionPasteModal({
  open,
  hasActivePage,
  onClose,
  onInsert,
}: NotionPasteModalProps) {
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [rawText, setRawText] = useState('');
  const [result, setResult] = useState<ClipboardParseResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => boxRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  const totalCount = result ? countTreeNodes(result.nodes) : 0;

  const handlePasteInside = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const dt = e.clipboardData;
    if (!dt) return;
    e.preventDefault();
    setErrorMsg(null);
    const parsed = parseNotionDataTransfer(dt, { allowSinglePlainParagraph: true });
    setResult(parsed);
    const plainPreview = dt.getData('text/plain') || '';
    if (plainPreview) {
      setRawText(plainPreview.slice(0, 6000));
    } else if (parsed.nodes.length > 0) {
      setRawText(`${countTreeNodes(parsed.nodes)} bloco(s) detectado(s) do Notion.`);
    }
    if (parsed.nodes.length === 0) {
      setErrorMsg(
        'Não foi possível extrair blocos desse conteúdo. Copie novamente os blocos no Notion e pressione Ctrl+V aqui.'
      );
    }
  };

  const handleManualParse = (value: string) => {
    setRawText(value);
    setErrorMsg(null);
    if (!value.trim()) {
      setResult(null);
      return;
    }
    setResult(parseNotionClipboardData('', value, { allowSinglePlainParagraph: true }));
  };

  const handleResetAndClose = () => {
    setRawText('');
    setResult(null);
    setErrorMsg(null);
    onClose();
  };

  const handleConfirm = () => {
    if (!result || result.nodes.length === 0) return;
    onInsert(result);
    handleResetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={handleResetAndClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Colar blocos do Notion"
        className="w-full max-w-2xl rounded-xl border border-white/10 bg-[#202020] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Colar blocos do Notion</h3>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Fechar"
            className="w-7 h-7 rounded flex items-center justify-center text-[#9b9a97] hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <p className="text-xs text-[#b5b4b0]">
            Selecione os blocos no Notion (<kbd className="px-1 py-0.5 rounded bg-white/10">Ctrl+C</kbd>) e
            pressione <kbd className="px-1 py-0.5 rounded bg-white/10">Ctrl+V</kbd> no campo abaixo.
            Toggles, títulos, listas, formatação e links serão preservados.
          </p>

          <textarea
            ref={boxRef}
            rows={4}
            value={rawText}
            onPaste={handlePasteInside}
            onChange={(e) => handleManualParse(e.target.value)}
            placeholder="Clique aqui e pressione Ctrl+V para colar os blocos copiados do Notion..."
            className="w-full rounded-lg bg-[#161616] border border-white/15 px-3 py-2.5 text-xs text-white placeholder:text-[#6e6e6a] outline-none focus:border-sky-400/60 resize-none"
          />

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {result && result.nodes.length > 0 && (
            <div className="rounded-lg border border-white/10 bg-[#181818] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#b5b4b0]">
                <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-2 py-0.5 text-white font-medium">
                  <Layers className="w-3 h-3 text-sky-400" />
                  {totalCount} bloco(s)
                </span>
                <span className="rounded bg-white/[0.06] px-2 py-0.5">
                  Origem:{' '}
                  {result.source === 'notion-json'
                    ? 'Notion nativo'
                    : result.source === 'html'
                    ? 'HTML formatado'
                    : result.source === 'markdown'
                    ? 'Markdown / identado'
                    : 'Texto'}
                </span>
                {result.imageCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-2 py-0.5">
                    <ImageIcon className="w-3 h-3 text-emerald-400" />
                    {result.imageCount} imagem(ns)
                  </span>
                )}
              </div>

              {(result.hasExpiringNotionImage || result.skippedUnsupportedImages > 0) && (
                <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-100">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                  <span>
                    {result.skippedUnsupportedImages > 0
                      ? `${result.skippedUnsupportedImages} imagem(ns) privada(s) do Notion não puderam ser importadas pelo link e ficaram como espaço reservado para você colar o print.`
                      : 'As imagens copiadas usam links temporários privados do Notion que expiram com o tempo. Para fixar, cole o print direto (Ctrl+V) ou envie o arquivo.'}
                  </span>
                </div>
              )}

              <div className="max-h-56 overflow-y-auto pr-1">
                <PreviewTree nodes={result.nodes} />
              </div>
            </div>
          )}

          {result && result.nodes.length === 0 && result.detectedTypes.length > 0 && (
            <p className="text-[11px] text-[#7c7b77]">
              Formatos detectados na área de transferência: {result.detectedTypes.join(', ')}
            </p>
          )}
        </div>

        <div className="px-4 py-3 border-t border-white/[0.08] flex items-center justify-end gap-2 bg-[#1b1b1b]">
          <button
            type="button"
            onClick={handleResetAndClose}
            className="px-3 py-1.5 rounded-md text-xs text-[#b5b4b0] hover:text-white hover:bg-white/10 transition"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!result || result.nodes.length === 0}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-xs font-medium text-white transition"
          >
            <Check className="w-3.5 h-3.5" />
            {hasActivePage ? 'Inserir na página' : 'Criar página e inserir'}
          </button>
        </div>
      </div>
    </div>
  );
}
