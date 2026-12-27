'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Image as ImageIcon,
  Layers,
  X,
} from 'lucide-react';
import {
  parseNotionDataTransfer,
  parsePlainTextToBlocks,
} from '@/lib/notionClipboardParser';
import {
  convertParsedNodesToFlashcards,
  type ImportedFlashcardDraft,
} from '@/lib/flashcardNotionImport';

interface FlashcardPasteModalProps {
  open: boolean;
  deckName: string;
  onClose: () => void;
  onImport: (drafts: ImportedFlashcardDraft[]) => Promise<void>;
}

export default function FlashcardPasteModal({
  open,
  deckName,
  onClose,
  onImport,
}: FlashcardPasteModalProps) {
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [rawText, setRawText] = useState('');
  const [drafts, setDrafts] = useState<ImportedFlashcardDraft[]>([]);
  const [imageCount, setImageCount] = useState(0);
  const [hasExpiringImage, setHasExpiringImage] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => boxRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const dt = e.clipboardData;
    if (!dt) return;
    e.preventDefault();
    setErrorMsg(null);
    const parsed = parseNotionDataTransfer(dt, { allowSinglePlainParagraph: true });
    const plain = dt.getData('text/plain') || '';
    const converted = convertParsedNodesToFlashcards(parsed.nodes, plain);
    setDrafts(converted);
    setImageCount(parsed.imageCount);
    setHasExpiringImage(parsed.hasExpiringNotionImage);
    setRawText(
      plain
        ? plain.slice(0, 6000)
        : converted.length > 0
        ? `${converted.length} flashcard(s) detectado(s) do Notion.`
        : ''
    );
    if (converted.length === 0) {
      setErrorMsg(
        'Não foi possível detectar flashcards nesse conteúdo. Cole toggles do Notion ou linhas no formato "Pergunta :: Resposta".'
      );
    }
  };

  const handlePlainChange = (value: string) => {
    setRawText(value);
    setErrorMsg(null);
    if (!value.trim()) {
      setDrafts([]);
      setImageCount(0);
      setHasExpiringImage(false);
      return;
    }
    const parsed = parsePlainTextToBlocks(value);
    const converted = convertParsedNodesToFlashcards(parsed.nodes, value);
    setDrafts(converted);
    setImageCount(parsed.imageCount);
    setHasExpiringImage(parsed.hasExpiringNotionImage);
  };

  const handleConfirm = async () => {
    if (drafts.length === 0 || importing) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      await onImport(drafts);
      setRawText('');
      setDrafts([]);
      setImageCount(0);
      setHasExpiringImage(false);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao importar flashcards.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="flashcard-paste-title"
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-white/[0.1] bg-[#191B20] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="flashcard-paste-title"
              className="text-sm font-semibold text-[#EAECEF] flex items-center gap-2"
            >
              <ClipboardPaste size={15} className="text-[#8EB0D3]" />
              <span>Colar do Notion como flashcards</span>
            </h3>
            <p className="text-[11.5px] text-[#8D96A5] mt-0.5 truncate">
              Destino: {deckName} · toggles viram Frente/Verso (ou use &quot;Pergunta :: Resposta&quot;)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8D96A5] hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <textarea
            ref={boxRef}
            rows={5}
            value={rawText}
            onPaste={handlePaste}
            onChange={(e) => handlePlainChange(e.target.value)}
            placeholder="Clique aqui e pressione Ctrl+V para colar toggles do Notion (inclusive com imagens e sub-toggle Resposta) ou digite linhas no formato Pergunta :: Resposta"
            className="w-full rounded-lg bg-[#121418] border border-white/[0.1] p-3 text-xs text-[#EAECEF] placeholder:text-[#6B7485] focus:outline-none focus:border-[#6E94BD]/70 resize-y"
          />

          {errorMsg && (
            <div className="rounded-lg bg-rose-950/40 border border-rose-500/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {hasExpiringImage && (
            <div className="rounded-lg bg-amber-950/35 border border-amber-400/30 px-3 py-2 text-[11.5px] text-amber-200 flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>
                Algumas imagens do Notion usam links temporários. Depois de importar, você pode colar o print diretamente (Ctrl+V) no card para salvar de forma permanente.
              </span>
            </div>
          )}

          {drafts.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11.5px] text-[#9AA5B4]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#D8DEE8]">
                  <Layers size={13} className="text-[#8EB0D3]" />
                  {drafts.length}{' '}
                  {drafts.length === 1 ? 'flashcard pronto' : 'flashcards prontos'}
                </span>
                {imageCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[#C8AD7D]">
                    <ImageIcon size={12} />
                    {imageCount} {imageCount === 1 ? 'imagem detectada' : 'imagens detectadas'}
                  </span>
                )}
              </div>

              <div className="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#14161B]">
                {drafts.slice(0, 25).map((d, idx) => (
                  <div key={idx} className="px-3 py-2 space-y-1 text-xs">
                    <div className="text-[#EAECEF] font-medium line-clamp-2">
                      {d.front}
                    </div>
                    <div className="text-[#8D96A5] line-clamp-2 pl-2.5 border-l border-white/[0.12]">
                      {d.back}
                    </div>
                  </div>
                ))}
                {drafts.length > 25 && (
                  <div className="px-3 py-2 text-[11px] text-[#7D8696]">
                    … e mais {drafts.length - 25} flashcard(s).
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-white/[0.08] bg-[#15171C] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg border border-white/[0.09] bg-[#20232A] hover:bg-[#272B34] text-xs text-[#D8DEE8] transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={drafts.length === 0 || importing}
            onClick={() => void handleConfirm()}
            className="h-8 px-3.5 rounded-lg bg-[#3A6491] hover:bg-[#4572A3] disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <Check size={13} />
            <span>
              {importing
                ? 'Importando...'
                : `Importar ${drafts.length || ''} ${
                    drafts.length === 1 ? 'flashcard' : 'flashcards'
                  }`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
