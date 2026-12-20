'use client';

import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { DeckRecord, FlashcardRecord } from '@/types/flashcardTree';
import { HOTEL_ROOMS, type HotelRoomId } from '@/types/hotel';

function ModalBackdrop({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#181c26] border border-white/[0.1] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.07]">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors"
          >
            <X size={15} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function DeckFormHotelModal({
  mode,
  initialDeck,
  onClose,
  onSave,
}: {
  mode: 'create' | 'edit';
  initialDeck?: DeckRecord;
  onClose: () => void;
  onSave: (name: string, description: string) => Promise<void> | void;
}) {
  const [name, setName] = useState(initialDeck?.name ?? '');
  const [description, setDescription] = useState(initialDeck?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Informe o nome do Deck (Andar).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(name.trim(), description.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar Deck.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      title={mode === 'create' ? 'Novo Deck (Construir Andar)' : 'Editar Deck (Andar)'}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="hotel-deck-name" className="block text-xs font-medium text-slate-300">
            Nome do Deck (Andar)
          </label>
          <input
            id="hotel-deck-name"
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Conhecimentos Bancários"
            className="w-full h-10 rounded-xl bg-[#11151d] border border-white/[0.1] px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="hotel-deck-desc" className="block text-xs font-medium text-slate-300">
            Descrição (opcional)
          </label>
          <textarea
            id="hotel-deck-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Objetivo ou assuntos reunidos neste andar..."
            className="w-full rounded-xl bg-[#11151d] border border-white/[0.1] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60 resize-none"
          />
        </div>

        {error && <p className="text-xs text-rose-300">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-xs font-medium"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-semibold"
          >
            {saving ? 'Salvando...' : mode === 'create' ? 'Criar Andar' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function SubdeckFormHotelModal({
  mode,
  floors,
  defaultParentId,
  initialSubdeck,
  onClose,
  onSave,
}: {
  mode: 'create' | 'edit';
  floors: DeckRecord[];
  defaultParentId?: string | null;
  initialSubdeck?: DeckRecord;
  onClose: () => void;
  onSave: (parentId: string, name: string, description: string) => Promise<void> | void;
}) {
  const [parentId, setParentId] = useState(
    initialSubdeck?.parent_id ?? defaultParentId ?? floors[0]?.id ?? ''
  );
  const [name, setName] = useState(initialSubdeck?.name ?? '');
  const [description, setDescription] = useState(initialSubdeck?.description ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parentId) {
      setError('Selecione um Andar (Deck) para hospedar este quarto.');
      return;
    }
    if (!name.trim()) {
      setError('Informe o nome do Subdeck (Quarto).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(parentId, name.trim(), description.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar Subdeck.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      title={mode === 'create' ? 'Novo Subdeck (Abrir Quarto)' : 'Editar Subdeck (Quarto)'}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="hotel-sub-floor" className="block text-xs font-medium text-slate-300">
            Andar (Deck principal)
          </label>
          <select
            id="hotel-sub-floor"
            value={parentId}
            disabled={mode === 'edit'}
            onChange={(e) => setParentId(e.target.value)}
            className="w-full h-10 rounded-xl bg-[#11151d] border border-white/[0.1] px-3 text-sm text-white focus:outline-none focus:border-amber-400/60 disabled:opacity-60"
          >
            {floors.map((f, i) => (
              <option key={f.id} value={f.id}>
                {i + 1}º Andar · {f.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="hotel-sub-name" className="block text-xs font-medium text-slate-300">
            Nome do Assunto (Quarto)
          </label>
          <input
            id="hotel-sub-name"
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Banco Central"
            className="w-full h-10 rounded-xl bg-[#11151d] border border-white/[0.1] px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="hotel-sub-desc" className="block text-xs font-medium text-slate-300">
            Descrição (opcional)
          </label>
          <textarea
            id="hotel-sub-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detalhes deste assunto..."
            className="w-full rounded-xl bg-[#11151d] border border-white/[0.1] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60 resize-none"
          />
        </div>

        {error && <p className="text-xs text-rose-300">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-xs font-medium"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || floors.length === 0}
            className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-semibold"
          >
            {saving ? 'Salvando...' : mode === 'create' ? 'Criar Quarto' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function CardFormHotelModal({
  mode,
  decks,
  defaultDeckId,
  defaultRoom,
  initialCard,
  onClose,
  onSave,
}: {
  mode: 'create' | 'edit';
  decks: DeckRecord[];
  defaultDeckId?: string;
  defaultRoom?: HotelRoomId | 'checkin';
  initialCard?: FlashcardRecord;
  onClose: () => void;
  onSave: (payload: {
    deckId: string;
    front: string;
    back: string;
    room: HotelRoomId | 'checkin';
  }) => Promise<void> | void;
}) {
  const [deckId, setDeckId] = useState(
    initialCard?.deck_id ?? defaultDeckId ?? decks[0]?.id ?? ''
  );
  const [front, setFront] = useState(initialCard?.front ?? '');
  const [back, setBack] = useState(initialCard?.back ?? '');
  const [room, setRoom] = useState<HotelRoomId | 'checkin'>(defaultRoom ?? 'checkin');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deckLabelMap = new Map<string, string>();
  const byId = new Map(decks.map((d) => [d.id, d]));
  for (const d of decks) {
    if (d.parent_id && byId.has(d.parent_id)) {
      deckLabelMap.set(d.id, `${byId.get(d.parent_id)!.name} → ${d.name}`);
    } else {
      deckLabelMap.set(d.id, `${d.name} (Andar)`);
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deckId) {
      setError('Selecione um Deck/Subdeck.');
      return;
    }
    if (!front.trim() || !back.trim()) {
      setError('Preencha a frente e o verso do flashcard.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ deckId, front: front.trim(), back: back.trim(), room });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar flashcard.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      title={mode === 'create' ? 'Novo Flashcard' : 'Editar Flashcard'}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="hotel-card-deck" className="block text-xs font-medium text-slate-300">
              Quarto / Deck
            </label>
            <select
              id="hotel-card-deck"
              value={deckId}
              onChange={(e) => setDeckId(e.target.value)}
              className="w-full h-9 rounded-xl bg-[#11151d] border border-white/[0.1] px-2.5 text-xs text-white focus:outline-none focus:border-amber-400/60"
            >
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {deckLabelMap.get(d.id) ?? d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="hotel-card-room" className="block text-xs font-medium text-slate-300">
              Ambiente (Sala)
            </label>
            <select
              id="hotel-card-room"
              value={room}
              onChange={(e) => setRoom(e.target.value as HotelRoomId | 'checkin')}
              className="w-full h-9 rounded-xl bg-[#11151d] border border-white/[0.1] px-2.5 text-xs text-white focus:outline-none focus:border-amber-400/60"
            >
              <option value="checkin">Recepção (Aguardando revisão)</option>
              {HOTEL_ROOMS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.categoryLabel})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="hotel-card-front" className="block text-xs font-medium text-slate-300">
            Frente (Pergunta)
          </label>
          <textarea
            id="hotel-card-front"
            rows={3}
            autoFocus
            value={front}
            onChange={(e) => setFront(e.target.value)}
            placeholder="Digite a pergunta ou conceito..."
            className="w-full rounded-xl bg-[#11151d] border border-white/[0.1] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60 resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="hotel-card-back" className="block text-xs font-medium text-slate-300">
            Verso (Resposta)
          </label>
          <textarea
            id="hotel-card-back"
            rows={3}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            placeholder="Digite a resposta completa..."
            className="w-full rounded-xl bg-[#11151d] border border-white/[0.1] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60 resize-none"
          />
        </div>

        {error && <p className="text-xs text-rose-300">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-xs font-medium"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || decks.length === 0}
            className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-semibold"
          >
            {saving ? 'Salvando...' : mode === 'create' ? 'Criar Flashcard' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function ConfirmDeleteHotelModal({
  title,
  message,
  onClose,
  onConfirm,
}: {
  title: string;
  message: string;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalBackdrop title={title} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 text-xs text-slate-300 leading-relaxed">
          <AlertTriangle size={18} className="text-rose-400 shrink-0 mt-0.5" />
          <p>{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-xs font-medium"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold"
          >
            {busy ? 'Excluindo...' : 'Confirmar exclusão'}
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
