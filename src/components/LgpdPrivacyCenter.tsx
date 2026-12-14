"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Download,
  Trash2,
  X,
  Cookie,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Database,
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { getClientAuthHeaders } from "@/lib/clientAuth";

const CONSENT_STORAGE_KEY = "simuladosbb_lgpd_consent_v1";

interface ConsentRecord {
  essential: true;
  preferences: boolean;
  updatedAt: string;
}

const APP_LOCAL_STORAGE_PREFIXES = [
  "study_planner_",
  "historico_respostas_local_",
  "duvidas_local_",
  "dificuldades_local_",
  "notion_c_",
  "notion_builder_",
  "notion_casos_order_",
  "notion_subcasos_order_",
  "notion_user_token",
  "notion_id_change_alerts",
  "simulados_config",
  "flashcards-tree-snapshot",
];

function clearAllAppLocalCaches(preserveConsent = true) {
  if (typeof window === "undefined") return;
  try {
    const savedConsent = preserveConsent ? window.localStorage.getItem(CONSENT_STORAGE_KEY) : null;
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (APP_LOCAL_STORAGE_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        window.localStorage.removeItem(k);
      }
    }
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i);
      if (!k) continue;
      if (APP_LOCAL_STORAGE_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        window.sessionStorage.removeItem(k);
      }
    }
    if (savedConsent && preserveConsent) {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, savedConsent);
    }
  } catch {
    // ignore storage access errors
  }
}

function collectBrowserLocalData(): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  const result: Record<string, unknown> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      // Nunca exporta tokens secretos locais
      if (key === "notion_user_token") continue;
      if (APP_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        try {
          result[key] = JSON.parse(raw);
        } catch {
          result[key] = raw;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return result;
}

export function openLgpdPrivacyPortal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("open-lgpd-portal"));
  }
}

export function OpenLgpdPortalButton({ label = "Abrir Portal LGPD (Exportar ou Excluir Dados)" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => openLgpdPrivacyPortal()}
      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
    >
      <ShieldCheck size={14} />
      <span>{label}</span>
    </button>
  );
}

export function LgpdConsentAndPortal() {
  const [consent, setConsent] = useState<ConsentRecord | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const [prefEnabled, setPrefEnabled] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as ConsentRecord;
          setConsent(parsed);
          setPrefEnabled(Boolean(parsed.preferences));
          setShowBanner(false);
        } else {
          setShowBanner(true);
        }
      } catch {
        setShowBanner(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleOpen = () => {
      setFeedback(null);
      setConfirmText("");
      setShowModal(true);
    };
    window.addEventListener("open-lgpd-portal", handleOpen);
    return () => window.removeEventListener("open-lgpd-portal", handleOpen);
  }, []);

  useEffect(() => {
    if (!showModal || !isSupabaseConfigured) return;
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setUserEmail(session?.user?.email ?? null);
      })
      .catch(() => setUserEmail(null));
  }, [showModal]);

  const saveConsentChoice = useCallback(
    (allowPreferences: boolean, source: "banner" | "portal" = "banner") => {
      const updatedAt = new Date().toISOString();
      const next: ConsentRecord = {
        essential: true,
        preferences: allowPreferences,
        updatedAt,
      };
      setConsent(next);
      setPrefEnabled(allowPreferences);
      setShowBanner(false);
      try {
        window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }

      if (isSupabaseConfigured) {
        void getClientAuthHeaders({ "Content-Type": "application/json" })
          .then(async (headers) => {
            if (!headers.Authorization) return;
            await supabase.auth
              .updateUser({
                data: {
                  lgpd_consent_at: updatedAt,
                  lgpd_preferences: allowPreferences,
                  lgpd_consent_version: "2026-03",
                },
              })
              .catch(() => {});
            await fetch("/api/lgpd", {
              method: "POST",
              headers,
              body: JSON.stringify({
                consentType: source,
                preferencesAccepted: allowPreferences,
                policyVersion: "2026-03",
              }),
            }).catch(() => {});
          })
          .catch(() => {});
      }
    },
    []
  );

  const handleExportData = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      let serverBundle: Record<string, unknown> | null = null;
      if (isSupabaseConfigured) {
        const headers = await getClientAuthHeaders();
        if (headers.Authorization) {
          const res = await fetch("/api/lgpd", { headers, cache: "no-store" });
          if (res.ok) {
            serverBundle = (await res.json()) as Record<string, unknown>;
          }
        }
      }

      const payload = {
        exportedAt: new Date().toISOString(),
        lgpdArtigo: "Art. 18, II e V da Lei nº 13.709/2018",
        servidor: serverBundle,
        navegadorLocal: collectBrowserLocalData(),
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `meus-dados-lgpd-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setFeedback({
        type: "ok",
        text: "Arquivo JSON gerado com seus dados de estudo e histórico.",
      });
    } catch {
      setFeedback({
        type: "err",
        text: "Não foi possível concluir a exportação dos seus dados.",
      });
    } finally {
      setExporting(false);
    }
  };

  const handleClearLocalOnly = () => {
    clearAllAppLocalCaches(true);
    setFeedback({
      type: "ok",
      text: "Caches e dados locais do navegador foram removidos com segurança.",
    });
  };

  const handleDeleteAccountAndData = async () => {
    if (confirmText.trim().toUpperCase() !== "EXCLUIR") return;
    setDeleting(true);
    setFeedback(null);

    try {
      if (isSupabaseConfigured) {
        const headers = await getClientAuthHeaders({ "Content-Type": "application/json" });
        if (headers.Authorization) {
          const res = await fetch("/api/lgpd", {
            method: "DELETE",
            headers,
            body: JSON.stringify({ confirmText: "EXCLUIR" }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data.error || "Falha ao eliminar dados no servidor.");
          }
        }
      }

      clearAllAppLocalCaches(false);
      if (isSupabaseConfigured) {
        await supabase.auth.signOut().catch(() => {});
      }
      setUserEmail(null);
      setConfirmText("");
      setFeedback({
        type: "ok",
        text: "Todos os seus dados vinculados e registros locais foram eliminados.",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao eliminar dados.";
      setFeedback({ type: "err", text: msg });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      {showBanner && (
        <div
          role="dialog"
          aria-label="Aviso de privacidade e armazenamento local"
          className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-lg z-[85] rounded-2xl bg-[#1f2026]/98 border border-white/[0.12] shadow-2xl p-4 backdrop-blur-md"
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center shrink-0 mt-0.5">
              <Cookie size={15} className="text-blue-400" />
            </div>
            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="space-y-1">
                <p className="text-xs font-medium text-white">
                  Privacidade e Armazenamento Local (LGPD)
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Utilizamos armazenamento local e sessão autenticada apenas para salvar seu progresso,
                  preferências de estudo e funcionamento offline — sem rastreamento publicitário. Leia nossa{" "}
                  <Link href="/privacidade" className="text-blue-400 hover:underline">
                    Política de Privacidade
                  </Link>{" "}
                  e{" "}
                  <Link href="/termos" className="text-blue-400 hover:underline">
                    Termos de Uso
                  </Link>
                  .
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => saveConsentChoice(true)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium transition-colors"
                >
                  Aceitar tudo
                </button>
                <button
                  type="button"
                  onClick={() => saveConsentChoice(false)}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 text-[11px] transition-colors"
                >
                  Apenas essenciais
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowBanner(false);
                    setShowModal(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-400 hover:text-white transition-colors"
                >
                  Gerenciar LGPD
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#202020] border border-white/[0.1] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center">
                  <ShieldCheck size={16} className="text-blue-400" />
                </div>
                <div>
                  <h2 className="text-sm font-medium text-white">
                    Privacidade &amp; Direitos do Titular (LGPD)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Lei nº 13.709/2018 · Transparência e controle dos seus dados
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Fechar painel de privacidade"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 border ${
                    feedback.type === "ok"
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                      : "bg-rose-500/10 border-rose-500/30 text-rose-200"
                  }`}
                >
                  {feedback.type === "ok" ? (
                    <CheckCircle2 size={14} className="shrink-0" />
                  ) : (
                    <AlertTriangle size={14} className="shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Consentimento */}
              <div className="rounded-xl bg-[#181818] border border-white/[0.07] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-white">Armazenamento Local e Sessão</p>
                    <p className="text-[11px] text-slate-400">
                      {consent
                        ? `Última escolha registrada em ${new Date(consent.updatedAt).toLocaleDateString("pt-BR")}`
                        : "Defina suas preferências de privacidade"}
                    </p>
                  </div>
                </div>
                <label className="flex items-center justify-between gap-3 text-xs text-slate-300 cursor-pointer pt-1">
                  <span>Permitir preferências de estudo e cache offline no navegador</span>
                  <input
                    type="checkbox"
                    checked={prefEnabled}
                    onChange={(e) => saveConsentChoice(e.target.checked, "portal")}
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                </label>
              </div>

              {/* Portabilidade */}
              <div className="rounded-xl bg-[#181818] border border-white/[0.07] p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Database size={14} className="text-blue-400" />
                  <p className="text-xs font-medium text-white">
                    Acesso e Portabilidade (Art. 18, II e V)
                  </p>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Baixe uma cópia estruturada em JSON com seu histórico de resoluções, dúvidas,
                  classificações e plano de estudos{userEmail ? ` (${userEmail})` : ""}.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleExportData()}
                    disabled={exporting}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    <span>Exportar meus dados (JSON)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearLocalOnly}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-slate-200 text-xs transition-colors"
                  >
                    <span>Limpar cache local</span>
                  </button>
                </div>
              </div>

              {/* Eliminação definitiva */}
              <div className="rounded-xl bg-rose-950/20 border border-rose-500/25 p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Trash2 size={14} className="text-rose-400" />
                  <p className="text-xs font-medium text-rose-200">
                    Eliminação de Dados e Conta (Art. 18, VI)
                  </p>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Esta ação remove permanentemente seus registros de estudo, histórico de respostas, dúvidas,
                  planejamento e dados locais no navegador. Digite <strong className="text-white">EXCLUIR</strong> para habilitar:
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="Digite EXCLUIR"
                    className="flex-1 min-w-0 bg-[#141414] border border-rose-500/30 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-rose-400"
                  />
                  <button
                    type="button"
                    disabled={deleting || confirmText.trim().toUpperCase() !== "EXCLUIR"}
                    onClick={() => void handleDeleteAccountAndData()}
                    className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0 flex items-center gap-1.5"
                  >
                    {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    <span>Excluir dados</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                <div className="flex items-center gap-3">
                  <Link
                    href="/privacidade"
                    onClick={() => setShowModal(false)}
                    className="text-blue-400 hover:underline"
                  >
                    Política de Privacidade
                  </Link>
                  <Link
                    href="/termos"
                    onClick={() => setShowModal(false)}
                    className="text-blue-400 hover:underline"
                  >
                    Termos de Uso
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
