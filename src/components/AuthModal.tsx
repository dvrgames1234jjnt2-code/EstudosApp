"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

export type AuthStep =
  | "signin"
  | "signup"
  | "otp"
  | "verify_otp"
  | "verify_signup"
  | "forgot"
  | "forgot_sent"
  | "recovery"
  | "done";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialStep?: AuthStep;
  onAuthSuccess?: (
    email: string,
    password?: string,
    mode?: "password" | "otp",
    isSignUp?: boolean
  ) => Promise<unknown>;
  onSuccess?: (user?: User | null) => void;
}

function getSafeRedirectUrl(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.origin}${window.location.pathname}`;
}

function translateAuthError(message?: string): string {
  const msg = (message || "").toLowerCase();
  if (!msg) return "Não foi possível autenticar. Tente novamente.";
  if (msg.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos.";
  }
  if (msg.includes("email not confirmed")) {
    return "Seu e-mail ainda não foi confirmado. Confira sua caixa de entrada ou reenvie o código.";
  }
  if (msg.includes("user already registered") || msg.includes("already been registered")) {
    return "Este e-mail já está cadastrado. Entre com sua senha ou peça um código.";
  }
  if (msg.includes("password should be at least")) {
    return "A senha deve ter pelo menos 6 caracteres.";
  }
  if (msg.includes("same password") || msg.includes("different from the old password")) {
    return "A nova senha precisa ser diferente da senha atual.";
  }
  if (msg.includes("token has expired") || msg.includes("otp_expired") || msg.includes("expired")) {
    return "O código expirou. Solicite um novo código para continuar.";
  }
  if (msg.includes("invalid") && (msg.includes("token") || msg.includes("otp"))) {
    return "Código inválido. Verifique os dígitos enviados para o seu e-mail.";
  }
  if (msg.includes("rate limit") || msg.includes("too many requests") || msg.includes("security purposes")) {
    return "Muitas tentativas em sequência. Aguarde alguns segundos e tente novamente.";
  }
  if (msg.includes("unable to validate email address") || msg.includes("invalid format")) {
    return "Digite um endereço de e-mail válido.";
  }
  if (msg.includes("failed to fetch") || msg.includes("network")) {
    return "Falha de conexão. Verifique sua internet e tente novamente.";
  }
  return message || "Erro inesperado ao autenticar.";
}

function getPasswordStrength(password: string): {
  score: number;
  label: string;
  barClass: string;
  textClass: string;
} {
  if (!password) {
    return { score: 0, label: "", barClass: "bg-white/10", textClass: "text-slate-500" };
  }
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

  if (password.length < 6) {
    return { score: 1, label: "Muito curta (mín. 6)", barClass: "bg-rose-500", textClass: "text-rose-400" };
  }
  if (score <= 2) {
    return { score: 2, label: "Razoável", barClass: "bg-amber-400", textClass: "text-amber-300" };
  }
  if (score === 3) {
    return { score: 3, label: "Boa", barClass: "bg-blue-400", textClass: "text-blue-300" };
  }
  return { score: 4, label: "Forte", barClass: "bg-emerald-400", textClass: "text-emerald-300" };
}

export function AuthModal({
  isOpen,
  onClose,
  initialStep = "signin",
  onSuccess,
}: AuthModalProps) {
  if (!isOpen) return null;
  return (
    <AuthModalContent
      key={initialStep}
      onClose={onClose}
      initialStep={initialStep}
      onSuccess={onSuccess}
    />
  );
}

function AuthModalContent({
  onClose,
  initialStep = "signin",
  onSuccess,
}: Omit<AuthModalProps, "isOpen" | "onAuthSuccess">) {
  const [step, setStep] = useState<AuthStep>(initialStep);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [showUnconfirmedHelp, setShowUnconfirmedHelp] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [doneTitle, setDoneTitle] = useState("Acesso liberado!");
  const [doneSubtitle, setDoneSubtitle] = useState("Redirecionando...");
  const [acceptedLgpd, setAcceptedLgpd] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, onClose]);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const resetAndClose = () => {
    if (loading) return;
    setError("");
    setInfoMsg("");
    setPassword("");
    setConfirmPassword("");
    setOtpCode("");
    setShowUnconfirmedHelp(false);
    onClose();
  };

  const finishAuth = (title: string, subtitle: string, userObj?: User | null) => {
    setDoneTitle(title);
    setDoneSubtitle(subtitle);
    setStep("done");
    onSuccess?.(userObj);
    setTimeout(() => {
      setError("");
      setInfoMsg("");
      setPassword("");
      setConfirmPassword("");
      setOtpCode("");
      onClose();
    }, 950);
  };

  useEffect(() => {
    if (step !== "verify_otp" && step !== "verify_signup") return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session?.user) {
        const name =
          session.user.user_metadata?.display_name ||
          session.user.user_metadata?.full_name ||
          session.user.email?.split("@")[0] ||
          "Estudante";
        setDoneTitle(`Olá, ${name}!`);
        setDoneSubtitle("Autenticação concluída.");
        setStep("done");
        onSuccess?.(session.user);
        setTimeout(() => {
          onClose();
        }, 950);
      }
    });
    return () => subscription.unsubscribe();
  }, [step, onClose, onSuccess]);

  const switchMainTab = (target: "signin" | "signup" | "otp") => {
    if (loading) return;
    setStep(target);
    setError("");
    setInfoMsg("");
    setShowUnconfirmedHelp(false);
    setPassword("");
    setConfirmPassword("");
    setOtpCode("");
  };

  // ── 1. Login com E-mail + Senha ───────────────────────────────────────────
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) return;

    setLoading(true);
    setError("");
    setInfoMsg("");
    setShowUnconfirmedHelp(false);

    try {
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (signInErr) {
        const isUnconfirmed = signInErr.message.toLowerCase().includes("email not confirmed");
        setShowUnconfirmedHelp(isUnconfirmed);
        setError(translateAuthError(signInErr.message));
        return;
      }

      const name =
        data.user?.user_metadata?.display_name ||
        data.user?.user_metadata?.full_name ||
        trimmedEmail.split("@")[0];
      finishAuth(`Olá, ${name}!`, "Sessão iniciada com sucesso.", data.user);
    } catch {
      setError("Erro inesperado ao entrar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  // ── 2. Criar conta com E-mail, Nome e Senha ───────────────────────────────
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim() || trimmedEmail.split("@")[0];

    if (!trimmedEmail) return;
    if (password.length < 6) {
      setError("A senha precisa ter no mínimo 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas não conferem.");
      return;
    }
    if (!acceptedLgpd) {
      setError("Para criar sua conta, leia e aceite os Termos de Uso e a Política de Privacidade.");
      return;
    }

    setLoading(true);
    setError("");
    setInfoMsg("");

    try {
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            display_name: cleanName,
            full_name: cleanName,
            lgpd_consent_at: new Date().toISOString(),
            lgpd_consent_version: "2026-03",
          },
          emailRedirectTo: getSafeRedirectUrl(),
        },
      });

      if (signUpErr) {
        setError(translateAuthError(signUpErr.message));
        return;
      }

      // Supabase retorna identities vazio quando o e-mail já existe e a confirmação está ativa
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError("Este e-mail já possui cadastro. Entre com sua senha ou use o Código no e-mail.");
        return;
      }

      if (data.session) {
        finishAuth(`Bem-vindo(a), ${cleanName}!`, "Conta criada e conectada.", data.user);
        return;
      }

      setCooldown(60);
      setOtpCode("");
      setStep("verify_signup");
    } catch {
      setError("Não foi possível concluir o cadastro. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  // ── 3. Enviar código OTP por E-mail ───────────────────────────────────────
  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;

    setLoading(true);
    setError("");
    setInfoMsg("");

    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: {
          shouldCreateUser: true,
          data: {
            lgpd_consent_at: new Date().toISOString(),
            lgpd_consent_version: "2026-03",
          },
        },
      });

      if (otpErr) {
        setError(translateAuthError(otpErr.message));
        return;
      }

      setCooldown(60);
      setOtpCode("");
      setStep("verify_otp");
    } catch {
      setError("Não foi possível enviar o código agora. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  // ── 4. Validar código OTP (Login sem senha ou Confirmação de cadastro) ───
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    const cleanToken = otpCode.replace(/\D/g, "").trim();
    if (cleanToken.length < 6) {
      setError("Digite os 6 dígitos enviados para o seu e-mail.");
      return;
    }

    setLoading(true);
    setError("");
    setInfoMsg("");

    try {
      const verifyType = step === "verify_signup" ? "signup" : "email";
      const { data, error: verifyErr } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: cleanToken,
        type: verifyType,
      });

      if (verifyErr) {
        setError(translateAuthError(verifyErr.message));
        return;
      }

      const name =
        data.user?.user_metadata?.display_name ||
        data.user?.user_metadata?.full_name ||
        trimmedEmail.split("@")[0];
      finishAuth(
        step === "verify_signup" ? `Conta confirmada, ${name}!` : `Olá, ${name}!`,
        "Autenticação concluída.",
        data.user
      );
    } catch {
      setError("Erro ao verificar o código. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  // ── 5. Reenviar código / e-mail de confirmação com cooldown ───────────────
  const handleResendEmail = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || cooldown > 0 || loading) return;

    setLoading(true);
    setError("");
    setInfoMsg("");

    try {
      if (step === "verify_signup" || showUnconfirmedHelp) {
        const { error: resendErr } = await supabase.auth.resend({
          type: "signup",
          email: trimmedEmail,
          options: { emailRedirectTo: getSafeRedirectUrl() },
        });
        if (resendErr) {
          setError(translateAuthError(resendErr.message));
          return;
        }
        if (showUnconfirmedHelp) {
          setShowUnconfirmedHelp(false);
          setStep("verify_signup");
        }
      } else if (step === "forgot_sent") {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: getSafeRedirectUrl(),
        });
        if (resetErr) {
          setError(translateAuthError(resetErr.message));
          return;
        }
      } else {
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: trimmedEmail,
          options: {
            shouldCreateUser: true,
          },
        });
        if (otpErr) {
          setError(translateAuthError(otpErr.message));
          return;
        }
      }

      setCooldown(60);
      setInfoMsg("Novo e-mail enviado! Confira sua caixa de entrada e spam.");
    } catch {
      setError("Erro ao reenviar e-mail.");
    } finally {
      setLoading(false);
    }
  };

  // ── 6. Esqueci minha senha ────────────────────────────────────────────────
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;

    setLoading(true);
    setError("");
    setInfoMsg("");

    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: getSafeRedirectUrl(),
      });

      if (resetErr) {
        setError(translateAuthError(resetErr.message));
        return;
      }

      setCooldown(60);
      setStep("forgot_sent");
    } catch {
      setError("Não foi possível enviar o link de recuperação.");
    } finally {
      setLoading(false);
    }
  };

  // ── 7. Definir / Alterar nova senha (PASSWORD_RECOVERY ou conta logada) ───
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas não conferem.");
      return;
    }

    setLoading(true);
    setError("");
    setInfoMsg("");

    try {
      const { data, error: updateErr } = await supabase.auth.updateUser({
        password,
      });

      if (updateErr) {
        setError(translateAuthError(updateErr.message));
        return;
      }

      finishAuth("Senha atualizada!", "Sua nova senha já está ativa.", data.user);
    } catch {
      setError("Não foi possível atualizar a senha.");
    } finally {
      setLoading(false);
    }
  };

  const isPrimaryTab = step === "signin" || step === "signup" || step === "otp";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Autenticação de conta"
    >
      <div
        onClick={loading ? undefined : resetAndClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-[410px] bg-[#202020] border border-white/[0.08] rounded-2xl p-6 sm:p-7 shadow-2xl overflow-hidden">
        {step !== "done" && (
          <button
            type="button"
            onClick={resetAndClose}
            disabled={loading}
            aria-label="Fechar janela de login"
            className="absolute right-4 top-4 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* ── DONE ── */}
        {step === "done" && (
          <div className="flex flex-col items-center text-center py-6 gap-4">
            <div className="w-14 h-14 bg-emerald-500/15 rounded-2xl flex items-center justify-center border border-emerald-500/25">
              <CheckCircle2 className="w-7 h-7 text-emerald-400" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-medium text-white">{doneTitle}</h3>
              <p className="text-xs text-slate-400">{doneSubtitle}</p>
            </div>
          </div>
        )}

        {/* ── TELAS PRINCIPAIS (ENTRAR / CRIAR CONTA / CÓDIGO) ── */}
        {isPrimaryTab && (
          <div className="space-y-5">
            <div className="space-y-1.5 pr-6">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center shrink-0">
                  {step === "otp" ? (
                    <KeyRound className="w-4 h-4 text-blue-400" />
                  ) : step === "signup" ? (
                    <UserIcon className="w-4 h-4 text-blue-400" />
                  ) : (
                    <Lock className="w-4 h-4 text-blue-400" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-medium text-white tracking-tight">
                    {step === "signup"
                      ? "Criar sua conta"
                      : step === "otp"
                      ? "Entrar com código"
                      : "Acessar sua conta"}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {step === "signup"
                      ? "Salve seu histórico de questões e simulados."
                      : step === "otp"
                      ? "Receba um código de acesso único no seu e-mail."
                      : "Entre com seu e-mail e senha cadastrados."}
                  </p>
                </div>
              </div>
            </div>

            {/* Navegação de modos */}
            <div
              className="grid grid-cols-3 bg-[#161616] border border-white/[0.07] rounded-xl p-1 gap-1"
              role="tablist"
              aria-label="Modo de acesso"
            >
              {(
                [
                  { id: "signin", label: "Entrar" },
                  { id: "signup", label: "Criar conta" },
                  { id: "otp", label: "Código" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={step === tab.id}
                  onClick={() => switchMainTab(tab.id)}
                  className={`py-1.5 px-2 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 ${
                    step === tab.id
                      ? "bg-blue-600 text-white font-medium"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300 space-y-2">
                <p>{error}</p>
                {showUnconfirmedHelp && (
                  <button
                    type="button"
                    onClick={handleResendEmail}
                    disabled={loading || cooldown > 0}
                    className="inline-flex items-center gap-1.5 text-blue-300 hover:text-blue-200 font-medium underline underline-offset-2 disabled:opacity-50"
                  >
                    <RefreshCw size={12} />
                    <span>
                      {cooldown > 0
                        ? `Aguarde ${cooldown}s para reenviar`
                        : "Reenviar e-mail de confirmação"}
                    </span>
                  </button>
                )}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300">
                {infoMsg}
              </div>
            )}

            {/* Formulário: ENTRAR */}
            {step === "signin" && (
              <form onSubmit={handleSignIn} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="auth-signin-email" className="block text-xs text-slate-300">
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                    <input
                      id="auth-signin-email"
                      type="email"
                      autoComplete="email"
                      required
                      autoFocus
                      placeholder="voce@exemplo.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="auth-signin-pass" className="block text-xs text-slate-300">
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setInfoMsg("");
                        setStep("forgot");
                      }}
                      className="text-[11px] text-blue-400 hover:text-blue-300 transition-colors"
                    >
                      Esqueci minha senha
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                    <input
                      id="auth-signin-pass"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      placeholder="Sua senha"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || !email.trim() || !password}
                  className="w-full min-h-[42px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:pointer-events-none"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>Entrar</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <p className="text-[11px] text-slate-500 text-center leading-relaxed pt-1">
                  Entrava antes sem senha? Use{" "}
                  <button
                    type="button"
                    onClick={() => switchMainTab("otp")}
                    className="text-blue-400 hover:text-blue-300 underline underline-offset-2"
                  >
                    Código no e-mail
                  </button>{" "}
                  ou{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setStep("forgot");
                    }}
                    className="text-blue-400 hover:text-blue-300 underline underline-offset-2"
                  >
                    crie uma senha
                  </button>
                  .
                </p>
              </form>
            )}

            {/* Formulário: CRIAR CONTA */}
            {step === "signup" && (
              <form onSubmit={handleSignUp} className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="auth-signup-name" className="block text-xs text-slate-300">
                    Seu nome
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                    <input
                      id="auth-signup-name"
                      type="text"
                      autoComplete="name"
                      autoFocus
                      placeholder="Como quer ser chamado"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-signup-email" className="block text-xs text-slate-300">
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                    <input
                      id="auth-signup-email"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="voce@exemplo.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-signup-pass" className="block text-xs text-slate-300">
                    Crie uma senha
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                    <input
                      id="auth-signup-pass"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      placeholder="Mínimo 6 caracteres"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>

                  {password && (
                    <div className="space-y-1 pt-0.5">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((lvl) => (
                          <span
                            key={lvl}
                            className={`h-1 rounded-full transition-colors ${
                              strength.score >= lvl ? strength.barClass : "bg-white/[0.08]"
                            }`}
                          />
                        ))}
                      </div>
                      <p className={`text-[10.5px] ${strength.textClass}`}>
                        Força da senha: {strength.label}
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auth-signup-confirm" className="block text-xs text-slate-300">
                    Confirmar senha
                  </label>
                  <div className="relative">
                    <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                    <input
                      id="auth-signup-confirm"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      placeholder="Repita a senha"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-[11px] text-slate-300 leading-relaxed cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={acceptedLgpd}
                    onChange={(e) => setAcceptedLgpd(e.target.checked)}
                    className="mt-0.5 w-3.5 h-3.5 accent-blue-600 rounded shrink-0"
                  />
                  <span>
                    Li e concordo com os{" "}
                    <Link
                      href="/termos"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 hover:underline"
                    >
                      Termos de Uso
                    </Link>{" "}
                    e a{" "}
                    <Link
                      href="/privacidade"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 hover:underline"
                    >
                      Política de Privacidade (LGPD)
                    </Link>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading || !email.trim() || !password || !confirmPassword || !acceptedLgpd}
                  className="w-full min-h-[42px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:pointer-events-none mt-1"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>Criar conta</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* Formulário: CÓDIGO NO E-MAIL (OTP / Magic Link) */}
            {step === "otp" && (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="auth-otp-email" className="block text-xs text-slate-300">
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                    <input
                      id="auth-otp-email"
                      type="email"
                      autoComplete="email"
                      required
                      autoFocus
                      placeholder="voce@exemplo.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="w-full min-h-[42px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:pointer-events-none"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>Enviar código de acesso</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                  Se você ainda não tiver conta, ela será criada automaticamente após confirmar o código,
                  sujeita aos{" "}
                  <Link
                    href="/termos"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 hover:underline"
                  >
                    Termos de Uso
                  </Link>{" "}
                  e à{" "}
                  <Link
                    href="/privacidade"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 hover:underline"
                  >
                    Política de Privacidade (LGPD)
                  </Link>
                  .
                </p>
              </form>
            )}
          </div>
        )}

        {/* ── VERIFICAÇÃO DE CÓDIGO (OTP OU CONFIRMAÇÃO DE CADASTRO) ── */}
        {(step === "verify_otp" || step === "verify_signup") && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setStep(step === "verify_signup" ? "signup" : "otp");
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft size={14} />
              <span>Voltar</span>
            </button>

            <div className="space-y-1.5">
              <div className="w-11 h-11 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center mb-3">
                <Mail className="w-5 h-5 text-blue-400" />
              </div>
              <h3 className="text-base font-medium text-white">
                {step === "verify_signup" ? "Confirme seu e-mail" : "Digite o código recebido"}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Enviamos um e-mail para <strong className="text-slate-200 font-medium">{email}</strong>. Digite o código de 6 dígitos abaixo.
              </p>
              {step === "verify_otp" && (
                <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-2 leading-relaxed mt-2">
                  Se o e-mail trouxe um link de acesso em vez do código, basta clicar nele para entrar automaticamente.
                </p>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleVerifyOtp} className="space-y-3.5">
              <div className="space-y-1.5">
                <label htmlFor="auth-otp-code" className="block text-xs text-slate-300">
                  Código de verificação
                </label>
                <input
                  id="auth-otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  placeholder="000000"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-3 px-4 text-center text-lg font-mono tracking-[0.4em] tabular-nums text-white placeholder:text-slate-700 focus:outline-none focus:border-blue-500/60 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otpCode.length < 6}
                className="w-full min-h-[42px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:pointer-events-none"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>Confirmar código</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="pt-1 flex items-center justify-between text-xs">
              <span className="text-slate-500">Não recebeu?</span>
              <button
                type="button"
                onClick={handleResendEmail}
                disabled={loading || cooldown > 0}
                className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300 disabled:text-slate-500 transition-colors tabular-nums"
              >
                <RefreshCw size={12} />
                <span>
                  {cooldown > 0 ? `Reenviar em ${cooldown}s` : "Reenviar e-mail"}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* ── ESQUECI MINHA SENHA ── */}
        {step === "forgot" && (
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setStep("signin");
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft size={14} />
              <span>Voltar ao login</span>
            </button>

            <div className="space-y-1.5">
              <div className="w-11 h-11 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center mb-3">
                <KeyRound className="w-5 h-5 text-blue-400" />
              </div>
              <h3 className="text-base font-medium text-white">Recuperar acesso</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Informe o e-mail da sua conta para enviarmos um link seguro de redefinição de senha.
              </p>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleForgotPassword} className="space-y-3.5">
              <div className="space-y-1.5">
                <label htmlFor="auth-forgot-email" className="block text-xs text-slate-300">
                  E-mail cadastrado
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                  <input
                    id="auth-forgot-email"
                    type="email"
                    autoComplete="email"
                    required
                    autoFocus
                    placeholder="voce@exemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !email.trim()}
                className="w-full min-h-[42px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:pointer-events-none"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>Enviar link de recuperação</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* ── LINK DE RECUPERAÇÃO ENVIADO ── */}
        {step === "forgot_sent" && (
          <div className="space-y-5">
            <div className="space-y-2 text-center py-2">
              <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center mx-auto mb-2">
                <Mail className="w-5 h-5 text-blue-400" />
              </div>
              <h3 className="text-base font-medium text-white">Verifique sua caixa de entrada</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Se <strong className="text-slate-200 font-medium">{email}</strong> estiver cadastrado, você receberá um link para criar uma nova senha.
              </p>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-300">
                {infoMsg}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleResendEmail}
                disabled={loading || cooldown > 0}
                className="w-full min-h-[40px] py-2 px-4 bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-slate-200 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50 tabular-nums"
              >
                <RefreshCw size={13} />
                <span>
                  {cooldown > 0 ? `Reenviar em ${cooldown}s` : "Reenviar link"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => switchMainTab("signin")}
                className="w-full py-2 text-xs text-slate-400 hover:text-white transition-colors"
              >
                Voltar para o login
              </button>
            </div>
          </div>
        )}

        {/* ── DEFINIR NOVA SENHA (RECOVERY OU CONTA LOGADA) ── */}
        {step === "recovery" && (
          <div className="space-y-5">
            <div className="space-y-1.5 pr-6">
              <div className="w-11 h-11 rounded-xl bg-blue-600/15 border border-blue-500/25 flex items-center justify-center mb-3">
                <ShieldCheck className="w-5 h-5 text-blue-400" />
              </div>
              <h3 className="text-base font-medium text-white">Definir nova senha</h3>
              <p className="text-xs text-slate-400">
                Escolha uma nova senha para proteger sua conta.
              </p>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleUpdatePassword} className="space-y-3.5">
              <div className="space-y-1.5">
                <label htmlFor="auth-recovery-pass" className="block text-xs text-slate-300">
                  Nova senha
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                  <input
                    id="auth-recovery-pass"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    autoFocus
                    minLength={6}
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                {password && (
                  <div className="space-y-1 pt-0.5">
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((lvl) => (
                        <span
                          key={lvl}
                          className={`h-1 rounded-full transition-colors ${
                            strength.score >= lvl ? strength.barClass : "bg-white/[0.08]"
                          }`}
                        />
                      ))}
                    </div>
                    <p className={`text-[10.5px] ${strength.textClass}`}>
                      Força da senha: {strength.label}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-recovery-confirm" className="block text-xs text-slate-300">
                  Confirmar nova senha
                </label>
                <div className="relative">
                  <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
                  <input
                    id="auth-recovery-confirm"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    placeholder="Repita a nova senha"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-[#161616] border border-white/[0.08] rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !password || !confirmPassword}
                className="w-full min-h-[42px] py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:pointer-events-none"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>Salvar nova senha</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
