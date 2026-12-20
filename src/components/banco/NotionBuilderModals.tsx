"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Loader2,
  Check,
  Image as ImageIcon,
  Upload,
  FolderPlus,
  FolderInput,
  CornerDownRight,
  FileText,
  Sparkles,
  Link2,
  Trash2,
  Pencil,
  Folder,
  BookMarked,
} from "lucide-react";
import {
  BuilderCategoryKey,
  CasoTreeNode,
  cleanBlockId,
  createCasoOrSubcaso,
  fetchCadernoCasoTree,
  moveCasoOrSubcaso,
  moveQuestaoToCaso,
  renameCasoOrSubcaso,
  saveQuestaoToCaso,
  uploadNotionImageFile,
} from "../../lib/notionLocalBuilder";

const MODAL_CATEGORIES: Array<{
  key: BuilderCategoryKey;
  label: string;
  emoji: string;
  color: string;
}> = [
  { key: "faceis", label: "Fáceis", emoji: "🟢", color: "#16a34a" },
  { key: "media", label: "Média", emoji: "🟠", color: "#ea580c" },
  { key: "atencao", label: "Atenção", emoji: "🔵", color: "#2563eb" },
  { key: "lacuna", label: "Lacuna", emoji: "⛳", color: "#65a30d" },
  { key: "dificil", label: "Difícil", emoji: "🔴", color: "#dc2626" },
  { key: "ultrahard", label: "Ultrahard", emoji: "🟣", color: "#9333ea" },
  { key: "bonus", label: "Bônus", emoji: "🎉", color: "#d97706" },
  { key: "dominada", label: "Dominada", emoji: "🏆", color: "#0f766e" },
  { key: "treinar", label: "Treinar", emoji: "🧠", color: "#0891b2" },
  { key: "revisar", label: "Revisar", emoji: "🔁", color: "#d97706" },
];

// ─────────────────────────────────────────────────────────────────────────────
// Zona reutilizável de upload / Ctrl+V / URL de imagens
// ─────────────────────────────────────────────────────────────────────────────
function ImageAttachmentZone({
  label,
  urls,
  onChange,
  prefix,
  accentColor = "indigo",
}: {
  label: string;
  urls: string[];
  onChange: (next: string[]) => void;
  prefix: string;
  accentColor?: "indigo" | "emerald";
}) {
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFiles = async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) return;

    setUploading(true);
    setErr(null);
    try {
      const uploaded: string[] = [];
      for (const file of imageFiles) {
        const url = await uploadNotionImageFile(file, prefix);
        uploaded.push(url);
      }
      onChange([...urls, ...uploaded]);
    } catch (e: any) {
      setErr(e?.message || "Falha ao enviar imagem.");
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      await handleFiles(files);
    }
  };

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onChange([...urls, trimmed]);
    setUrlInput("");
  };

  const borderAccent =
    accentColor === "emerald"
      ? "border-emerald-500/30 hover:border-emerald-400/50 focus-within:border-emerald-400/60"
      : "border-indigo-500/30 hover:border-indigo-400/50 focus-within:border-indigo-400/60";

  return (
    <div className="flex flex-col gap-2.5" onPaste={handlePaste}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-normal text-slate-400 flex items-center gap-1.5">
          <ImageIcon size={12} className={accentColor === "emerald" ? "text-emerald-400" : "text-indigo-400"} />
          {label}
        </span>
        {urls.length > 0 && (
          <span className="text-[11px] font-normal text-slate-500 tabular-nums">
            {urls.length} {urls.length === 1 ? "imagem" : "imagens"}
          </span>
        )}
      </div>

      {/* Drop / Paste / Click Zone */}
      <div
        tabIndex={0}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer?.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`flex flex-col items-center justify-center gap-1.5 px-4 py-4 rounded-xl border border-dashed cursor-pointer transition-colors outline-none ${borderAccent} ${
          dragOver ? "bg-indigo-500/15" : "bg-[#141414] hover:bg-white/[0.02]"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />
        {uploading ? (
          <div className="flex items-center gap-2 text-[12px] font-normal text-indigo-300 py-1">
            <Loader2 size={14} className="animate-spin" />
            <span>Enviando imagem para o Supabase...</span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 text-[12px] font-normal text-slate-300">
              <Upload size={13} className={accentColor === "emerald" ? "text-emerald-400" : "text-indigo-400"} />
              <span>Clique para enviar, arraste ou cole um print (<kbd className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10.5px] font-mono">Ctrl+V</kbd>)</span>
            </div>
            <span className="text-[11px] font-normal text-slate-500">PNG, JPG, WebP — armazenada permanentemente</span>
          </>
        )}
      </div>

      {/* Campo de URL alternativa */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Link2 size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddUrl();
              }
            }}
            placeholder="Ou cole a URL da imagem (https://...)"
            className="w-full pl-8 pr-3 py-2 bg-[#141414] border border-white/[0.08] rounded-xl text-[12px] font-normal text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-400/40 font-mono"
          />
        </div>
        <button
          type="button"
          onClick={handleAddUrl}
          disabled={!urlInput.trim()}
          className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-40 text-[11.5px] font-normal text-slate-300 border border-white/[0.08] transition-colors shrink-0"
        >
          + URL
        </button>
      </div>

      {err && <p className="text-[11.5px] font-normal text-rose-400">{err}</p>}

      {/* Previews */}
      {urls.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-1">
          {urls.map((u, idx) => (
            <div
              key={`${u}-${idx}`}
              className="relative group rounded-xl overflow-hidden border border-white/[0.08] bg-[#141414] aspect-video flex items-center justify-center"
            >
              <img src={u} alt={`Preview ${idx + 1}`} className="w-full h-full object-contain" />
              <button
                type="button"
                onClick={() => onChange(urls.filter((_, i) => i !== idx))}
                title="Remover imagem"
                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-black/80 hover:bg-rose-600 text-white flex items-center justify-center border border-white/15 transition-colors"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Modal Criar Caso / Subcaso
// ─────────────────────────────────────────────────────────────────────────────
export function CreateCasoModal({
  isOpen,
  onClose,
  rootBlockId,
  parentBlockId,
  parentNome,
  isSubcaso = false,
  existingCasos,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  rootBlockId: string;
  parentBlockId: string;
  parentNome: string;
  isSubcaso?: boolean;
  existingCasos?: { id: string; nome: string }[];
  onCreated: (created: { id: string; nome: string }) => void;
}) {
  const [nome, setNome] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNome("");
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      setError("Digite um nome.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await createCasoOrSubcaso({
        rootBlockId,
        parentBlockId,
        nome: nome.trim(),
        isRootCaso: !isSubcaso,
        existingCasos,
      });
      onCreated({ id: res.id, nome: res.nome });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Erro ao criar.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-[#202020] border border-white/[0.09] rounded-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/12 border border-indigo-400/20 flex items-center justify-center shrink-0">
              <FolderPlus size={15} className="text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-normal text-slate-100">
                {isSubcaso ? "Novo Subcaso" : "Novo Caso"}
              </h3>
              <p className="text-[12px] font-normal text-slate-400 truncate">
                Dentro de: <span className="text-indigo-300">{parentNome}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 p-1.5 rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11.5px] font-normal text-slate-400">
              {isSubcaso ? "Nome do Subcaso *" : "Nome do Caso *"}
            </label>
            <input
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder={
                isSubcaso
                  ? "Ex: Subcaso 1 - Casos especiais"
                  : "Ex: Caso 5 - Taxa proporcional"
              }
              className="px-3.5 py-2.5 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
            />
          </div>
          {error && <p className="text-[12px] font-normal text-rose-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-white/[0.06] bg-white/[0.01]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-[12px] font-normal text-slate-400 hover:text-slate-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-50 text-indigo-100 text-[12px] font-normal transition-colors"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            {saving ? "Salvando..." : isSubcaso ? "Criar Subcaso" : "Criar Caso"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Modal Criar / Editar Questão (com Caso, Subcaso, Imagens, Texto e Resposta)
// ─────────────────────────────────────────────────────────────────────────────
export interface QuestaoInitialEdit {
  id: string;
  rootBlockId: string;
  casoId: string;
  casoNome: string;
  numero: string;
  topic: string;
  categoryKey: BuilderCategoryKey;
  enunciadoTexto?: string;
  imageUrls: string[];
  resposta?: string;
  respostaImageUrls: string[];
}

export function QuestaoBuilderModal({
  isOpen,
  onClose,
  blocks,
  defaultRootBlockId,
  defaultCasoId,
  editingQuestao,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  blocks: { id: string; block_id: string; nome: string; materia?: string }[];
  defaultRootBlockId?: string;
  defaultCasoId?: string;
  editingQuestao?: QuestaoInitialEdit | null;
  onSaved: (res: { id: string; rootBlockId: string; targetCasoId: string }) => void;
}) {
  const [selectedRootId, setSelectedRootId] = useState<string>("");
  const [tree, setTree] = useState<CasoTreeNode[]>([]);
  const [loadingTree, setLoadingTree] = useState(false);

  const [selectedCasoId, setSelectedCasoId] = useState<string>("");
  const [selectedSubcasoId, setSelectedSubcasoId] = useState<string>("");

  // Criação inline de Caso / Subcaso dentro do modal
  const [creatingCaso, setCreatingCaso] = useState(false);
  const [novoCasoNome, setNovoCasoNome] = useState("");
  const [savingCaso, setSavingCaso] = useState(false);

  const [creatingSubcaso, setCreatingSubcaso] = useState(false);
  const [novoSubcasoNome, setNovoSubcasoNome] = useState("");
  const [savingSubcaso, setSavingSubcaso] = useState(false);

  // Campos da questão
  const [numero, setNumero] = useState("1");
  const [topico, setTopico] = useState("");
  const [statusSituacao, setStatusSituacao] = useState<"ativa" | "desatualizada" | "inativa" | "anulada">("ativa");
  const [categoria, setCategoria] = useState<BuilderCategoryKey>("faceis");
  const [enunciadoTexto, setEnunciadoTexto] = useState("");
  const [imagensUrls, setImagensUrls] = useState<string[]>([]);
  const [gabaritoTexto, setGabaritoTexto] = useState("");
  const [gabaritoImagensUrls, setGabaritoImagensUrls] = useState<string[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTree = useCallback(async (rootId: string, preferredTargetId?: string) => {
    if (!rootId) {
      setTree([]);
      return;
    }
    setLoadingTree(true);
    try {
      const nodes = await fetchCadernoCasoTree(rootId);
      setTree(nodes);

      // Encontra se preferredTargetId é um Caso raiz ou um Subcaso
      if (preferredTargetId) {
        const targetClean = cleanBlockId(preferredTargetId);
        let matchedCaso = "";
        let matchedSub = "";

        for (const c of nodes) {
          if (cleanBlockId(c.id) === targetClean) {
            matchedCaso = c.id;
            break;
          }
          const findSub = (subs: CasoTreeNode[]): string | null => {
            for (const s of subs) {
              if (cleanBlockId(s.id) === targetClean) return s.id;
              const deeper = findSub(s.subcasos);
              if (deeper) return deeper;
            }
            return null;
          };
          const foundSub = findSub(c.subcasos);
          if (foundSub) {
            matchedCaso = c.id;
            matchedSub = foundSub;
            break;
          }
        }

        if (matchedCaso) {
          setSelectedCasoId(matchedCaso);
          setSelectedSubcasoId(matchedSub);
          return;
        }
      }

      if (nodes.length > 0) {
        setSelectedCasoId((prev) =>
          nodes.some((n) => cleanBlockId(n.id) === cleanBlockId(prev)) ? prev : nodes[0].id
        );
      } else {
        setSelectedCasoId("");
      }
      setSelectedSubcasoId("");
    } finally {
      setLoadingTree(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setCreatingCaso(false);
    setCreatingSubcaso(false);

    if (editingQuestao) {
      const rawTopic = editingQuestao.topic || "";
      const tagMatch = rawTopic.match(/\[(desatualizada|inativa|anulada)\]/i);
      const detectedSituacao = (tagMatch?.[1]?.toLowerCase() as "desatualizada" | "inativa" | "anulada" | undefined) ?? "ativa";
      const cleanTopic = rawTopic
        .replace(/\[(desatualizada|inativa|anulada)\]/gi, "")
        .replace(/\s{2,}/g, " ")
        .trim();
      setSelectedRootId(editingQuestao.rootBlockId);
      setNumero(editingQuestao.numero || "1");
      setTopico(cleanTopic);
      setStatusSituacao(detectedSituacao);
      setCategoria(editingQuestao.categoryKey || "faceis");
      setEnunciadoTexto(editingQuestao.enunciadoTexto || "");
      setImagensUrls(editingQuestao.imageUrls || []);
      setGabaritoTexto(editingQuestao.resposta || "");
      setGabaritoImagensUrls(editingQuestao.respostaImageUrls || []);
      void loadTree(editingQuestao.rootBlockId, editingQuestao.casoId);
    } else {
      const initialRoot =
        defaultRootBlockId || blocks[0]?.block_id || "";
      setSelectedRootId(initialRoot);
      setNumero("1");
      setTopico("");
      setStatusSituacao("ativa");
      setCategoria("faceis");
      setEnunciadoTexto("");
      setImagensUrls([]);
      setGabaritoTexto("");
      setGabaritoImagensUrls([]);
      if (initialRoot) {
        void loadTree(initialRoot, defaultCasoId);
      }
    }
  }, [isOpen, editingQuestao, defaultRootBlockId, defaultCasoId, blocks, loadTree]);

  const selectedCasoNode = tree.find(
    (c) => cleanBlockId(c.id) === cleanBlockId(selectedCasoId)
  );

  // Achata subcasos do caso selecionado (suportando múltiplos níveis)
  const flatSubcasos: Array<{ id: string; nome: string; depth: number }> = [];
  if (selectedCasoNode) {
    const collectSubs = (nodes: CasoTreeNode[], d: number) => {
      for (const n of nodes) {
        flatSubcasos.push({ id: n.id, nome: n.nome, depth: d });
        collectSubs(n.subcasos, d + 1);
      }
    };
    collectSubs(selectedCasoNode.subcasos, 1);
  }

  const handleInlineCreateCaso = async () => {
    if (!selectedRootId || !novoCasoNome.trim()) return;
    setSavingCaso(true);
    setError(null);
    try {
      const created = await createCasoOrSubcaso({
        rootBlockId: selectedRootId,
        parentBlockId: selectedRootId,
        nome: novoCasoNome.trim(),
        isRootCaso: true,
        existingCasos: tree.map((c) => ({ id: c.id, nome: c.nome })),
      });
      setNovoCasoNome("");
      setCreatingCaso(false);
      await loadTree(selectedRootId, created.id);
    } catch (e: any) {
      setError(e?.message || "Erro ao criar caso.");
    } finally {
      setSavingCaso(false);
    }
  };

  const handleInlineCreateSubcaso = async () => {
    if (!selectedRootId || !selectedCasoId || !novoSubcasoNome.trim()) return;
    setSavingSubcaso(true);
    setError(null);
    try {
      const parentForSub = selectedSubcasoId || selectedCasoId;
      const created = await createCasoOrSubcaso({
        rootBlockId: selectedRootId,
        parentBlockId: parentForSub,
        nome: novoSubcasoNome.trim(),
        isRootCaso: false,
      });
      setNovoSubcasoNome("");
      setCreatingSubcaso(false);
      await loadTree(selectedRootId, created.id);
    } catch (e: any) {
      setError(e?.message || "Erro ao criar subcaso.");
    } finally {
      setSavingSubcaso(false);
    }
  };

  const handleQuickGabarito = (val: string) => {
    const prefix = val.length === 1 ? `Letra ${val}` : val;
    setGabaritoTexto((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return prefix;
      const cleaned = trimmed.replace(/^(Letra [A-E]|Certo|Errado)\s*(\n+)?/i, "").trim();
      return cleaned ? `${prefix}\n\n${cleaned}` : prefix;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRootId) {
      setError("Selecione um caderno.");
      return;
    }
    if (!selectedCasoId) {
      setError("Crie ou selecione um Caso antes de salvar a questão.");
      return;
    }
    if (
      !enunciadoTexto.trim() &&
      imagensUrls.length === 0 &&
      !topico.trim() &&
      !gabaritoTexto.trim() &&
      gabaritoImagensUrls.length === 0
    ) {
      setError("Adicione uma imagem, um texto de enunciado ou uma resposta para salvar.");
      return;
    }

    const subNode = flatSubcasos.find(
      (s) => cleanBlockId(s.id) === cleanBlockId(selectedSubcasoId)
    );
    const targetCasoId = subNode ? subNode.id : selectedCasoId;
    const targetCasoNome = subNode
      ? `${selectedCasoNode?.nome || "Caso"} › ${subNode.nome}`
      : selectedCasoNode?.nome || "Geral";

    const cleanBaseTopic = topico
      .replace(/\[(desatualizada|inativa|anulada)\]/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    const statusPrefix =
      statusSituacao === "desatualizada"
        ? "[Desatualizada]"
        : statusSituacao === "inativa"
        ? "[Inativa]"
        : statusSituacao === "anulada"
        ? "[Anulada]"
        : "";
    const finalTopico = statusPrefix
      ? (cleanBaseTopic ? `${statusPrefix} ${cleanBaseTopic}` : statusPrefix)
      : cleanBaseTopic;

    setSaving(true);
    setError(null);
    try {
      const res = await saveQuestaoToCaso({
        id: editingQuestao?.id,
        rootBlockId: selectedRootId,
        targetCasoId,
        targetCasoNome,
        oldCasoId: editingQuestao?.casoId,
        numero: numero.trim() || "1",
        topico: finalTopico,
        categoria,
        enunciadoTexto,
        imagensUrls,
        gabaritoTexto,
        gabaritoImagensUrls,
      });
      onSaved({ id: res.id, rootBlockId: selectedRootId, targetCasoId });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Erro ao salvar questão.");
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-3xl max-h-[92vh] bg-[#202020] border border-white/[0.09] rounded-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/[0.07] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/12 border border-indigo-400/20 flex items-center justify-center shrink-0">
              <FileText size={15} className="text-indigo-300" />
            </div>
            <div>
              <h3 className="text-[15px] font-normal text-slate-100 tracking-tight">
                {editingQuestao ? "Editar Questão" : "Nova Questão no Caderno"}
              </h3>
              <p className="text-[12px] font-normal text-slate-400">
                Escolha Caso/Subcaso, anexe imagem ou escreva a pergunta e coloque a resposta.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 p-1.5 rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <X size={17} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto custom-scrollbar flex flex-col gap-5">
          {/* Bloco 1: Onde salvar (Caderno -> Caso -> Subcaso) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#242424] border border-white/[0.06] flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-normal text-indigo-300">
                1. Onde guardar (Caderno / Caso / Subcaso)
              </span>
              {loadingTree && <Loader2 size={13} className="animate-spin text-indigo-400" />}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {/* Caderno */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-normal text-slate-400">
                  Caderno
                </label>
                <select
                  value={selectedRootId}
                  onChange={(e) => {
                    const nextRoot = e.target.value;
                    setSelectedRootId(nextRoot);
                    setSelectedCasoId("");
                    setSelectedSubcasoId("");
                    void loadTree(nextRoot);
                  }}
                  className="px-3 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-200 focus:outline-none focus:border-indigo-400/50"
                >
                  {blocks.map((b) => (
                    <option key={b.id} value={b.block_id}>
                      {b.nome} {b.materia ? `(${b.materia})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Caso */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11.5px] font-normal text-slate-400">
                    Caso *
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreatingCaso((v) => !v)}
                    className="text-[11px] font-normal text-indigo-300 hover:text-indigo-200 flex items-center gap-0.5"
                  >
                    <Plus size={10} /> Novo Caso
                  </button>
                </div>
                <select
                  value={selectedCasoId}
                  onChange={(e) => {
                    setSelectedCasoId(e.target.value);
                    setSelectedSubcasoId("");
                  }}
                  className="px-3 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-200 focus:outline-none focus:border-indigo-400/50"
                >
                  {tree.length === 0 ? (
                    <option value="">Nenhum caso ainda</option>
                  ) : (
                    tree.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))
                  )}
                </select>
                {creatingCaso && (
                  <div className="flex items-center gap-1.5 mt-1">
                    <input
                      value={novoCasoNome}
                      onChange={(e) => setNovoCasoNome(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleInlineCreateCaso();
                        }
                      }}
                      placeholder="Nome do novo caso..."
                      className="flex-1 min-w-0 px-3 py-1.5 bg-[#141414] border border-indigo-400/35 rounded-lg text-[12px] font-normal text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleInlineCreateCaso}
                      disabled={savingCaso || !novoCasoNome.trim()}
                      className="px-3 py-1.5 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-50 text-indigo-100 text-[11px] font-normal"
                    >
                      {savingCaso ? "..." : "Criar"}
                    </button>
                  </div>
                )}
              </div>

              {/* Subcaso (opcional) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11.5px] font-normal text-slate-400">
                    Subcaso (opcional)
                  </label>
                  {selectedCasoId && (
                    <button
                      type="button"
                      onClick={() => setCreatingSubcaso((v) => !v)}
                      className="text-[11px] font-normal text-indigo-300 hover:text-indigo-200 flex items-center gap-0.5"
                    >
                      <Plus size={10} /> Novo Subcaso
                    </button>
                  )}
                </div>
                <select
                  value={selectedSubcasoId}
                  disabled={!selectedCasoId}
                  onChange={(e) => setSelectedSubcasoId(e.target.value)}
                  className="px-3 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-200 focus:outline-none focus:border-indigo-400/50 disabled:opacity-40"
                >
                  <option value="">Direto no Caso (sem subcaso)</option>
                  {flatSubcasos.map((s) => (
                    <option key={s.id} value={s.id}>
                      {"↳ ".repeat(s.depth)}
                      {s.nome}
                    </option>
                  ))}
                </select>
                {creatingSubcaso && selectedCasoId && (
                  <div className="flex items-center gap-1.5 mt-1">
                    <input
                      value={novoSubcasoNome}
                      onChange={(e) => setNovoSubcasoNome(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleInlineCreateSubcaso();
                        }
                      }}
                      placeholder="Nome do novo subcaso..."
                      className="flex-1 min-w-0 px-3 py-1.5 bg-[#141414] border border-indigo-400/35 rounded-lg text-[12px] font-normal text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleInlineCreateSubcaso}
                      disabled={savingSubcaso || !novoSubcasoNome.trim()}
                      className="px-3 py-1.5 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-50 text-indigo-100 text-[11px] font-normal"
                    >
                      {savingSubcaso ? "..." : "Criar"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bloco 2: Número, Tópico e Classificação */}
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-normal text-slate-400">
                  Número
                </label>
                <input
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  placeholder="Ex: 1"
                  className="px-3.5 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 focus:outline-none focus:border-indigo-400/50 tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-3">
                <label className="text-[11.5px] font-normal text-slate-400">
                  Tópico / Título curto (opcional)
                </label>
                <input
                  value={topico}
                  onChange={(e) => setTopico(e.target.value)}
                  placeholder="Ex: Banca CESGRANRIO — Juros simples"
                  className="px-3.5 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[11.5px] font-normal text-slate-400">
                Classificação / Dificuldade
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                {MODAL_CATEGORIES.map((cat) => {
                  const active = categoria === cat.key;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setCategoria(cat.key)}
                      style={{
                        borderColor: active ? `${cat.color}88` : "rgba(255,255,255,0.08)",
                        backgroundColor: active ? `${cat.color}22` : "#141414",
                        color: active ? "#f1f5f9" : "#94a3b8",
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[12px] font-normal transition-colors"
                    >
                      <span>{cat.emoji}</span>
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[11.5px] font-normal text-slate-400">
                Situação da Questão
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                {[
                  { key: "ativa", label: "Ativa", activeClass: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200" },
                  { key: "desatualizada", label: "Desatualizada", activeClass: "border-amber-400/50 bg-amber-500/15 text-amber-200" },
                  { key: "inativa", label: "Inativa", activeClass: "border-white/25 bg-white/[0.10] text-slate-200" },
                  { key: "anulada", label: "Anulada", activeClass: "border-rose-400/50 bg-rose-500/15 text-rose-200" },
                ].map((opt) => {
                  const active = statusSituacao === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setStatusSituacao(opt.key as "ativa" | "desatualizada" | "inativa" | "anulada")}
                      className={`px-3 py-1.5 rounded-xl border text-[12px] font-normal transition-colors ${
                        active
                          ? opt.activeClass
                          : "border-white/[0.08] bg-[#141414] text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {statusSituacao !== "ativa" && (
                <p className="text-[11px] font-normal text-amber-200/80">
                  Questões {statusSituacao === "desatualizada" ? "desatualizadas" : statusSituacao === "inativa" ? "inativas" : "anuladas"} ficam visíveis com marcação e bloqueiam novas respostas, exibindo apenas o gabarito anterior.
                </p>
              )}
            </div>
          </div>

          {/* Bloco 3: Pergunta (Texto + Imagens) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#242424] border border-white/[0.06] flex flex-col gap-3.5">
            <span className="text-[12.5px] font-normal text-indigo-300">
              2. Pergunta (Escreva e/ou anexe imagem)
            </span>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-normal text-slate-400">
                Texto da Pergunta (opcional)
              </label>
              <textarea
                value={enunciadoTexto}
                onChange={(e) => setEnunciadoTexto(e.target.value)}
                rows={4}
                placeholder="Digite o enunciado da questão, alternativas A–E ou anotações..."
                className="w-full px-3.5 py-2.5 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50 leading-relaxed resize-y"
              />
            </div>

            <ImageAttachmentZone
              label="Imagem(ns) da Pergunta (opcional)"
              urls={imagensUrls}
              onChange={setImagensUrls}
              prefix="pergunta"
              accentColor="indigo"
            />
          </div>

          {/* Bloco 4: Resposta / Gabarito */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#1d2320] border border-emerald-400/18 flex flex-col gap-3.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-[12.5px] font-normal text-emerald-300 flex items-center gap-1.5">
                <Sparkles size={13} /> 3. Resposta e Gabarito
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {["A", "B", "C", "D", "E", "Certo", "Errado"].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleQuickGabarito(opt)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-emerald-500/18 border border-white/[0.08] hover:border-emerald-400/35 text-[11px] font-normal text-slate-300 hover:text-emerald-200 transition-colors"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-normal text-slate-400">
                Resposta / Comentário escrito (opcional)
              </label>
              <textarea
                value={gabaritoTexto}
                onChange={(e) => setGabaritoTexto(e.target.value)}
                rows={3}
                placeholder="Ex: Letra B — Fórmula J = C · i · t..."
                className="w-full px-3.5 py-2.5 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-400/50 leading-relaxed resize-y"
              />
            </div>

            <ImageAttachmentZone
              label="Imagem(ns) da Resposta / Resolução (opcional)"
              urls={gabaritoImagensUrls}
              onChange={setGabaritoImagensUrls}
              prefix="resposta"
              accentColor="emerald"
            />
          </div>

          {error && (
            <div className="px-4 py-3 rounded-xl bg-rose-950/40 border border-rose-400/25 text-[12.5px] font-normal text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-white/[0.07] bg-white/[0.01] shrink-0">
          <span className="text-[11px] font-normal text-slate-500 hidden sm:inline">
            Dica: você pode colar prints direto com Ctrl+V nas áreas de imagem.
          </span>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-[12px] font-normal text-slate-400 hover:text-slate-200 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-50 text-indigo-100 text-[12.5px] font-normal transition-colors"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              {saving ? "Salvando..." : editingQuestao ? "Salvar Alterações" : "Criar Questão"}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Modal Jogar / Mover Questão para Caso ou Subcaso
// ─────────────────────────────────────────────────────────────────────────────
export function MoveQuestaoModal({
  isOpen,
  onClose,
  blocks,
  rootBlockId,
  fromCasoId,
  questao,
  onMoved,
}: {
  isOpen: boolean;
  onClose: () => void;
  blocks?: { id: string; block_id: string; nome: string; materia?: string }[];
  rootBlockId: string;
  fromCasoId: string;
  questao: {
    id: string;
    numero: string;
    topic: string;
    categoryKey: BuilderCategoryKey;
    enunciadoTexto?: string;
    imageUrls: string[];
    resposta?: string;
    respostaImageUrls: string[];
  } | null;
  onMoved: () => void;
}) {
  const [selectedRootId, setSelectedRootId] = useState(rootBlockId);
  const [tree, setTree] = useState<CasoTreeNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [targetName, setTargetName] = useState("");
  const [newSubName, setNewSubName] = useState("");
  const [subParentId, setSubParentId] = useState("");
  const [creatingSub, setCreatingSub] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (targetRootId: string) => {
    if (!targetRootId) return;
    setLoading(true);
    try {
      const nodes = await fetchCadernoCasoTree(targetRootId);
      setTree(nodes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setSelectedRootId(rootBlockId);
      setTargetId(fromCasoId);
      setTargetName("");
      setNewSubName("");
      setSubParentId("");
      setError(null);
      void load(rootBlockId);
    }
  }, [isOpen, rootBlockId, fromCasoId, load]);

  if (!isOpen || !questao || typeof document === "undefined") return null;

  const activeRootId = selectedRootId || rootBlockId;

  const flatList: Array<{ id: string; nome: string; fullPath: string; depth: number }> = [];
  const walkFlat = (nodes: CasoTreeNode[], depth: number, prefix: string) => {
    for (const n of nodes) {
      const fullPath = prefix ? `${prefix} › ${n.nome}` : n.nome;
      flatList.push({ id: n.id, nome: n.nome, fullPath, depth });
      walkFlat(n.subcasos, depth + 1, fullPath);
    }
  };
  walkFlat(tree, 0, "");

  const handleCreateSubAndSelect = async () => {
    const parentId = subParentId || targetId || tree[0]?.id;
    if (!parentId || !newSubName.trim()) return;
    setCreatingSub(true);
    setError(null);
    try {
      const created = await createCasoOrSubcaso({
        rootBlockId: activeRootId,
        parentBlockId: parentId,
        nome: newSubName.trim(),
        isRootCaso: false,
      });
      const parentEntry = flatList.find((x) => cleanBlockId(x.id) === cleanBlockId(parentId));
      setTargetId(created.id);
      setTargetName(parentEntry ? `${parentEntry.fullPath} › ${created.nome}` : created.nome);
      setNewSubName("");
      await load(activeRootId);
    } catch (e: any) {
      setError(e?.message || "Erro ao criar subcaso.");
    } finally {
      setCreatingSub(false);
    }
  };

  const handleConfirmMove = async () => {
    if (!targetId || cleanBlockId(targetId) === cleanBlockId(fromCasoId)) {
      onClose();
      return;
    }
    const chosen = flatList.find((x) => cleanBlockId(x.id) === cleanBlockId(targetId));
    setSaving(true);
    setError(null);
    try {
      await moveQuestaoToCaso({
        fromRootBlockId: rootBlockId,
        rootBlockId: activeRootId,
        questao,
        fromCasoId,
        toCasoId: targetId,
        toCasoNome: chosen?.fullPath || targetName || "Subcaso",
      });
      onMoved();
      onClose();
    } catch (e: any) {
      setError(e?.message || "Erro ao mover questão.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#202020] border border-white/[0.09] rounded-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/12 border border-indigo-400/20 flex items-center justify-center shrink-0">
              <FolderInput size={15} className="text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-normal text-slate-100">Jogar Questão em Caso / Subcaso</h3>
              <p className="text-[12px] font-normal text-slate-400 truncate">
                Questão {questao.numero} {questao.topic ? `— ${questao.topic}` : ""}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200 p-1.5 rounded-lg hover:bg-white/[0.05] transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-4 max-h-[65vh] overflow-y-auto custom-scrollbar">
          {blocks && blocks.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-normal text-slate-400">Caderno de destino</label>
              <select
                value={activeRootId}
                onChange={(e) => {
                  const nextRoot = e.target.value;
                  setSelectedRootId(nextRoot);
                  setTargetId("");
                  setTargetName("");
                  setSubParentId("");
                  void load(nextRoot);
                }}
                className="px-3 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-200 focus:outline-none focus:border-indigo-400/50"
              >
                {blocks.map((b) => (
                  <option key={b.id} value={b.block_id}>
                    {b.nome} {b.materia ? `(${b.materia})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          {loading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-[12.5px] font-normal text-slate-400">
              <Loader2 size={14} className="animate-spin text-indigo-400" /> Carregando casos e subcasos...
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="text-[11.5px] font-normal text-slate-400">
                Selecione o destino (Caso ou Subcaso)
              </span>
              <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto pr-1">
                {flatList.map((item) => {
                  const isCurrent = cleanBlockId(item.id) === cleanBlockId(fromCasoId);
                  const isSelected = cleanBlockId(item.id) === cleanBlockId(targetId);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTargetId(item.id);
                        setTargetName(item.fullPath);
                        setSubParentId(item.id);
                      }}
                      style={{ paddingLeft: `${12 + item.depth * 18}px` }}
                      className={`flex items-center justify-between gap-2 pr-3 py-2 rounded-xl border text-left text-[12.5px] font-normal transition-colors ${
                        isSelected
                          ? "bg-indigo-500/18 border-indigo-400/35 text-slate-100"
                          : "bg-white/[0.02] border-white/[0.06] text-slate-300 hover:bg-white/[0.05]"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0 truncate">
                        {item.depth > 0 && (
                          <CornerDownRight size={12} className="text-indigo-400 shrink-0" />
                        )}
                        <span className="truncate">{item.nome}</span>
                      </span>
                      {isCurrent && (
                        <span className="text-[10.5px] font-normal text-slate-500 shrink-0">
                          Atual
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Criar Subcaso rápido */}
          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-col gap-2.5">
            <span className="text-[11.5px] font-normal text-indigo-300">
              Ou criar um novo Subcaso dentro do item selecionado:
            </span>
            <div className="flex items-center gap-2">
              <input
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleCreateSubAndSelect();
                  }
                }}
                placeholder="Nome do novo subcaso..."
                className="flex-1 px-3 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
              />
              <button
                type="button"
                onClick={handleCreateSubAndSelect}
                disabled={creatingSub || !newSubName.trim()}
                className="px-3.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/25 disabled:opacity-40 text-indigo-100 text-[11.5px] font-normal flex items-center gap-1.5 shrink-0"
              >
                {creatingSub ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />}
                Criar Subcaso
              </button>
            </div>
          </div>

          {error && <p className="text-[12px] font-normal text-rose-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-white/[0.06] bg-white/[0.01]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-[12px] font-normal text-slate-400 hover:text-slate-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmMove}
            disabled={saving || !targetId || cleanBlockId(targetId) === cleanBlockId(fromCasoId)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-40 text-indigo-100 text-[12px] font-normal transition-colors"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            {saving ? "Movendo..." : "Mover Questão"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Modal Editar / Mover Caderno (Nome, Matéria e Descrição)
// ─────────────────────────────────────────────────────────────────────────────
export function EditCadernoModal({
  isOpen,
  onClose,
  caderno,
  materiasDisponiveis,
  onSave,
}: {
  isOpen: boolean;
  onClose: () => void;
  caderno: { id: string; block_id: string; nome: string; materia?: string; descricao?: string } | null;
  materiasDisponiveis: string[];
  onSave: (data: {
    id: string;
    block_id: string;
    nome: string;
    materia?: string;
    descricao?: string;
  }) => Promise<void>;
}) {
  const [nome, setNome] = useState(caderno?.nome || "");
  const [materia, setMateria] = useState(caderno?.materia || "");
  const [descricao, setDescricao] = useState(caderno?.descricao || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !caderno || typeof document === "undefined") return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      setError("Informe o nome do caderno.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: caderno.id,
        block_id: caderno.block_id,
        nome: nome.trim(),
        materia: materia.trim() || undefined,
        descricao: descricao.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Erro ao atualizar caderno.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-[#202020] border border-white/[0.09] rounded-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/12 border border-amber-400/20 flex items-center justify-center shrink-0">
              <BookMarked size={15} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-normal text-slate-100">Editar / Mover Caderno</h3>
              <p className="text-[12px] font-normal text-slate-400 truncate">
                Altere o nome ou mova este caderno para outra matéria.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 p-1.5 rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11.5px] font-normal text-slate-400">Nome do Caderno *</label>
            <input
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex: Caderno Azul"
              className="px-3.5 py-2.5 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11.5px] font-normal text-slate-400">Matéria (pasta)</label>
              {materia.trim() && (
                <button
                  type="button"
                  onClick={() => setMateria("")}
                  className="text-[11px] font-normal text-slate-400 hover:text-slate-200 transition-colors"
                >
                  Sem Matéria
                </button>
              )}
            </div>
            <input
              value={materia}
              onChange={(e) => setMateria(e.target.value)}
              placeholder="Ex: Matemática Financeira"
              list="edit-caderno-materias"
              className="px-3.5 py-2.5 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
            />
            <datalist id="edit-caderno-materias">
              {materiasDisponiveis.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            {materiasDisponiveis.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                {materiasDisponiveis.map((m) => {
                  const active = materia.trim() === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMateria(m)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-normal transition-colors ${
                        active
                          ? "bg-indigo-500/20 border-indigo-400/35 text-indigo-100"
                          : "bg-white/[0.03] border-white/[0.07] text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11.5px] font-normal text-slate-400">Descrição (opcional)</label>
            <input
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex: BB 2026 — Edital completo"
              className="px-3.5 py-2.5 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
            />
          </div>

          {error && <p className="text-[12px] font-normal text-rose-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-white/[0.06] bg-white/[0.01]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-[12px] font-normal text-slate-400 hover:text-slate-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-50 text-indigo-100 text-[12px] font-normal transition-colors"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            {saving ? "Salvando..." : "Salvar Caderno"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Modal Renomear Caso / Subcaso
// ─────────────────────────────────────────────────────────────────────────────
export function RenameCasoModal({
  isOpen,
  onClose,
  rootBlockId,
  parentBlockId,
  casoId,
  currentNome,
  isSubcaso = false,
  parentPathPrefix,
  existingSiblings,
  onRenamed,
}: {
  isOpen: boolean;
  onClose: () => void;
  rootBlockId: string;
  parentBlockId: string;
  casoId: string;
  currentNome: string;
  isSubcaso?: boolean;
  parentPathPrefix?: string;
  existingSiblings?: { id: string; nome: string }[];
  onRenamed: (novoNome: string) => void;
}) {
  const [nome, setNome] = useState(currentNome || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || typeof document === "undefined") return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nome.trim();
    if (!trimmed) {
      setError("Digite um nome.");
      return;
    }
    if (trimmed === currentNome.trim()) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await renameCasoOrSubcaso({
        rootBlockId,
        parentBlockId,
        casoId,
        novoNome: trimmed,
        parentPathPrefix,
        existingSiblings,
      });
      onRenamed(res.nome);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Erro ao renomear.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-[#202020] border border-white/[0.09] rounded-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/12 border border-amber-400/20 flex items-center justify-center shrink-0">
              <Pencil size={15} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-normal text-slate-100">
                {isSubcaso ? "Renomear Subcaso" : "Renomear Caso"}
              </h3>
              <p className="text-[12px] font-normal text-slate-400 truncate">
                Atual: <span className="text-slate-200">{currentNome}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 p-1.5 rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11.5px] font-normal text-slate-400">
              {isSubcaso ? "Novo nome do Subcaso *" : "Novo nome do Caso *"}
            </label>
            <input
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder={isSubcaso ? "Ex: Subcaso 1 - Casos especiais" : "Ex: Caso 2 - Juros compostos"}
              className="px-3.5 py-2.5 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
            />
          </div>
          {error && <p className="text-[12px] font-normal text-rose-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-white/[0.06] bg-white/[0.01]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-[12px] font-normal text-slate-400 hover:text-slate-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-50 text-indigo-100 text-[12px] font-normal transition-colors"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            {saving ? "Salvando..." : "Salvar Nome"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Modal Mover Caso / Subcaso (entre Cadernos ou para outro Caso/Subcaso)
// ─────────────────────────────────────────────────────────────────────────────
export function MoveCasoModal({
  isOpen,
  onClose,
  blocks,
  fromRootBlockId,
  fromParentBlockId,
  casoId,
  casoNome,
  isSubcaso = false,
  existingSiblings,
  onMoved,
}: {
  isOpen: boolean;
  onClose: () => void;
  blocks: { id: string; block_id: string; nome: string; materia?: string }[];
  fromRootBlockId: string;
  fromParentBlockId: string;
  casoId: string;
  casoNome: string;
  isSubcaso?: boolean;
  existingSiblings?: { id: string; nome: string }[];
  onMoved: () => void;
}) {
  const [selectedRootId, setSelectedRootId] = useState(fromRootBlockId);
  const [tree, setTree] = useState<CasoTreeNode[]>([]);
  const [loading, setLoading] = useState(() => Boolean(isOpen && fromRootBlockId));
  const [targetParentId, setTargetParentId] = useState(fromParentBlockId);
  const [newCasoNome, setNewCasoNome] = useState("");
  const [creatingCaso, setCreatingCaso] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (rootId: string) => {
    if (!rootId) return;
    setLoading(true);
    try {
      const nodes = await fetchCadernoCasoTree(rootId);
      setTree(nodes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !fromRootBlockId) return;
    let cancelled = false;
    fetchCadernoCasoTree(fromRootBlockId)
      .then((nodes) => {
        if (!cancelled) setTree(nodes);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, fromRootBlockId]);

  if (!isOpen || typeof document === "undefined") return null;

  const movingClean = cleanBlockId(casoId);

  // Achata árvore excluindo o próprio caso/subcaso sendo movido e todos os seus descendentes
  const flatTargets: Array<{ id: string; nome: string; fullPath: string; depth: number }> = [];
  const walkTargets = (nodes: CasoTreeNode[], depth: number, prefix: string) => {
    for (const n of nodes) {
      if (cleanBlockId(n.id) === movingClean) continue;
      const fullPath = prefix ? `${prefix} › ${n.nome}` : n.nome;
      flatTargets.push({ id: n.id, nome: n.nome, fullPath, depth });
      walkTargets(n.subcasos, depth + 1, fullPath);
    }
  };
  walkTargets(tree, 0, "");

  const isSameParent = cleanBlockId(targetParentId) === cleanBlockId(fromParentBlockId);

  const handleCreateRootCaso = async () => {
    if (!selectedRootId || !newCasoNome.trim()) return;
    setCreatingCaso(true);
    setError(null);
    try {
      const created = await createCasoOrSubcaso({
        rootBlockId: selectedRootId,
        parentBlockId: selectedRootId,
        nome: newCasoNome.trim(),
        isRootCaso: true,
        existingCasos: tree.map((c) => ({ id: c.id, nome: c.nome })),
      });
      setTargetParentId(created.id);
      setNewCasoNome("");
      await load(selectedRootId);
    } catch (e: any) {
      setError(e?.message || "Erro ao criar caso.");
    } finally {
      setCreatingCaso(false);
    }
  };

  const handleConfirmMove = async () => {
    if (!targetParentId || isSameParent) {
      onClose();
      return;
    }
    const targetIsRoot = cleanBlockId(targetParentId) === cleanBlockId(selectedRootId);
    const chosenNode = flatTargets.find((t) => cleanBlockId(t.id) === cleanBlockId(targetParentId));
    setSaving(true);
    setError(null);
    try {
      await moveCasoOrSubcaso({
        fromRootBlockId,
        fromParentBlockId,
        casoId,
        casoNome,
        toRootBlockId: selectedRootId,
        toParentId: targetParentId,
        toParentPath: targetIsRoot ? "" : chosenNode?.fullPath || "",
        fromExistingSiblings: existingSiblings,
        toExistingCasos: tree.map((c) => ({ id: c.id, nome: c.nome })),
      });
      onMoved();
      onClose();
    } catch (e: any) {
      setError(e?.message || "Erro ao mover.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#202020] border border-white/[0.09] rounded-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/12 border border-indigo-400/20 flex items-center justify-center shrink-0">
              <FolderInput size={15} className="text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-normal text-slate-100">
                {isSubcaso ? "Mover Subcaso" : "Mover Caso"}
              </h3>
              <p className="text-[12px] font-normal text-slate-400 truncate">{casoNome}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 p-1.5 rounded-lg hover:bg-white/[0.05] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex flex-col gap-4 max-h-[68vh] overflow-y-auto custom-scrollbar">
          {blocks.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-normal text-slate-400">Caderno de destino</label>
              <select
                value={selectedRootId}
                onChange={(e) => {
                  const nextRoot = e.target.value;
                  setSelectedRootId(nextRoot);
                  setTargetParentId(nextRoot);
                  void load(nextRoot);
                }}
                className="px-3 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12.5px] font-normal text-slate-200 focus:outline-none focus:border-indigo-400/50"
              >
                {blocks.map((b) => (
                  <option key={b.id} value={b.block_id}>
                    {b.nome} {b.materia ? `(${b.materia})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-[12.5px] font-normal text-slate-400">
              <Loader2 size={14} className="animate-spin text-indigo-400" /> Carregando estrutura...
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="text-[11.5px] font-normal text-slate-400">
                Escolha onde colocar (na raiz do caderno ou dentro de outro caso/subcaso)
              </span>
              <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={() => setTargetParentId(selectedRootId)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-[12.5px] font-normal transition-colors ${
                    cleanBlockId(targetParentId) === cleanBlockId(selectedRootId)
                      ? "bg-indigo-500/18 border-indigo-400/35 text-slate-100"
                      : "bg-white/[0.02] border-white/[0.06] text-slate-300 hover:bg-white/[0.05]"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <Folder size={13} className="text-amber-400 shrink-0" />
                    <span className="truncate">Raiz do Caderno (como Caso principal)</span>
                  </span>
                  {cleanBlockId(selectedRootId) === cleanBlockId(fromParentBlockId) && (
                    <span className="text-[10.5px] font-normal text-slate-500 shrink-0">Atual</span>
                  )}
                </button>

                {flatTargets.map((item) => {
                  const isCurrent = cleanBlockId(item.id) === cleanBlockId(fromParentBlockId);
                  const isSelected = cleanBlockId(item.id) === cleanBlockId(targetParentId);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTargetParentId(item.id)}
                      style={{ paddingLeft: `${12 + (item.depth + 1) * 16}px` }}
                      className={`flex items-center justify-between gap-2 pr-3 py-2 rounded-xl border text-left text-[12.5px] font-normal transition-colors ${
                        isSelected
                          ? "bg-indigo-500/18 border-indigo-400/35 text-slate-100"
                          : "bg-white/[0.02] border-white/[0.06] text-slate-300 hover:bg-white/[0.05]"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0 truncate">
                        <CornerDownRight size={12} className="text-indigo-400 shrink-0" />
                        <span className="truncate">Dentro de: {item.nome}</span>
                      </span>
                      {isCurrent && (
                        <span className="text-[10.5px] font-normal text-slate-500 shrink-0">Atual</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Criar novo Caso rápido no caderno de destino */}
          <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-col gap-2">
            <span className="text-[11.5px] font-normal text-indigo-300">
              Ou criar um novo Caso no caderno de destino para recebê-lo:
            </span>
            <div className="flex items-center gap-2">
              <input
                value={newCasoNome}
                onChange={(e) => setNewCasoNome(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleCreateRootCaso();
                  }
                }}
                placeholder="Nome do novo caso..."
                className="flex-1 px-3 py-2 bg-[#141414] border border-white/[0.09] rounded-xl text-[12px] font-normal text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-400/50"
              />
              <button
                type="button"
                onClick={handleCreateRootCaso}
                disabled={creatingCaso || !newCasoNome.trim()}
                className="px-3.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/25 disabled:opacity-40 text-indigo-100 text-[11.5px] font-normal flex items-center gap-1.5 shrink-0"
              >
                {creatingCaso ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />}
                Criar Caso
              </button>
            </div>
          </div>

          {error && <p className="text-[12px] font-normal text-rose-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-white/[0.06] bg-white/[0.01]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-[12px] font-normal text-slate-400 hover:text-slate-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmMove}
            disabled={saving || !targetParentId || isSameParent}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 disabled:opacity-40 text-indigo-100 text-[12px] font-normal transition-colors"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            {saving ? "Movendo..." : isSubcaso ? "Mover Subcaso" : "Mover Caso"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
