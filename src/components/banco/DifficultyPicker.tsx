"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, RotateCcw, Tag } from "lucide-react";
import { USER_DIFFICULTY_LEVELS, getDifficultyMeta, normalizeDifficultyLabel } from "../../lib/questionService";
import type { BancoQuestion } from "./QuestionsTable";

interface UserDifficultyPickerProps {
  question: BancoQuestion;
  /** Dificuldade definida especificamente pelo usuário logado (se existir) */
  userDifficulty?: string | null;
  /** Callback por usuário: null remove a marcação pessoal e volta ao padrão */
  onChangeDifficulty?: (question: BancoQuestion, difficulty: string | null) => Promise<void> | void;
  /** Estilo visual adaptado para cada superfície */
  variant?: "tree" | "resolver" | "table";
  /** Alinhamento do menu popover */
  align?: "left" | "right";
}

export function UserDifficultyPicker({
  question,
  userDifficulty,
  onChangeDifficulty,
  variant = "resolver",
  align = "right",
}: UserDifficultyPickerProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const personalNormalized = normalizeDifficultyLabel(userDifficulty);
  const effectiveLabel = personalNormalized || normalizeDifficultyLabel(question.dificuldade);
  const meta = getDifficultyMeta(effectiveLabel);
  const isPersonal = Boolean(personalNormalized);

  const handleSelect = async (nextValue: string | null) => {
    if (!onChangeDifficulty || saving) return;
    if (nextValue === personalNormalized) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await onChangeDifficulty(question, nextValue);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const triggerContent = (() => {
    if (variant === "tree") {
      return (
        <button
          type="button"
          disabled={saving || !onChangeDifficulty}
          onClick={(e) => {
            e.stopPropagation();
            if (onChangeDifficulty) setOpen((v) => !v);
          }}
          title={
            isPersonal
              ? `Sua dificuldade: ${effectiveLabel} (clique para alterar)`
              : effectiveLabel
              ? `Padrão: ${effectiveLabel} (clique para definir sua dificuldade)`
              : "Definir sua dificuldade nesta questão"
          }
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-normal shrink-0 transition-colors ${
            isPersonal
              ? "bg-white/[0.08] hover:bg-white/[0.13]"
              : effectiveLabel
              ? "bg-white/[0.04] hover:bg-white/[0.09]"
              : "bg-white/[0.03] hover:bg-white/[0.08] text-slate-500 hover:text-slate-300 opacity-75 sm:opacity-50 sm:group-hover:opacity-100"
          }`}
          style={meta ? { color: meta.textColor } : undefined}
        >
          {meta ? (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: meta.dotColor }}
            />
          ) : (
            <Tag size={10} className="shrink-0 opacity-70" />
          )}
          <span className="truncate max-w-[82px]">
            {saving ? "..." : effectiveLabel || "Dificuldade"}
          </span>
          {isPersonal && (
            <span className="text-[8.5px] uppercase tracking-wider opacity-75">
              • minha
            </span>
          )}
        </button>
      );
    }

    if (variant === "table") {
      return (
        <button
          type="button"
          disabled={saving || !onChangeDifficulty}
          onClick={(e) => {
            e.stopPropagation();
            if (onChangeDifficulty) setOpen((v) => !v);
          }}
          title={
            isPersonal
              ? `Sua dificuldade: ${effectiveLabel}`
              : effectiveLabel
              ? `Padrão: ${effectiveLabel} (clique para personalizar)`
              : "Definir minha dificuldade"
          }
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10.5px] font-medium transition-colors shrink-0 ${
            isPersonal
              ? "bg-white/[0.08] hover:bg-white/[0.13]"
              : "bg-white/[0.035] hover:bg-white/[0.08] text-slate-400"
          }`}
          style={meta ? { color: meta.textColor } : undefined}
        >
          {meta ? (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: meta.dotColor }}
            />
          ) : (
            <Tag size={10} className="shrink-0 opacity-60" />
          )}
          <span>{saving ? "Salvando..." : effectiveLabel || "Definir"}</span>
          <ChevronDown size={10} className={`opacity-60 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      );
    }

    // variant === "resolver"
    return (
      <button
        type="button"
        disabled={saving || !onChangeDifficulty}
        onClick={(e) => {
          e.stopPropagation();
          if (onChangeDifficulty) setOpen((v) => !v);
        }}
        title={
          isPersonal
            ? `Sua dificuldade pessoal: ${effectiveLabel} (clique para alterar)`
            : "Definir sua dificuldade pessoal para esta questão"
        }
        className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
          isPersonal
            ? "bg-white/[0.07] border-white/[0.16] hover:bg-white/[0.11]"
            : "bg-white/[0.03] border-white/[0.07] text-slate-400 hover:text-slate-200 hover:bg-white/[0.06]"
        }`}
        style={meta ? { color: meta.textColor } : undefined}
      >
        {meta ? (
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: meta.dotColor }}
          />
        ) : (
          <Tag size={11} className="shrink-0 text-slate-400" />
        )}
        <span>
          {saving
            ? "Salvando..."
            : effectiveLabel
            ? isPersonal
              ? `Minha: ${effectiveLabel}`
              : effectiveLabel
            : "Definir dificuldade"}
        </span>
        <ChevronDown size={11} className={`opacity-70 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
    );
  })();

  return (
    <div
      ref={containerRef}
      className="relative inline-flex shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      {triggerContent}

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-[90] w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-white/10 bg-[#202020] p-2 shadow-2xl ${
            align === "left" ? "left-0" : "right-0"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                Minha dificuldade
              </p>
              <p className="text-[9.5px] text-slate-500">
                Salvo apenas para o seu usuário
              </p>
            </div>
            {isPersonal && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSelect(null)}
                title="Remover marcação pessoal"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[9.5px] text-slate-400 hover:text-white transition-colors"
              >
                <RotateCcw size={9} />
                Limpar
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1">
            {USER_DIFFICULTY_LEVELS.map((level) => {
              const isSelected = personalNormalized?.toLowerCase() === level.value.toLowerCase();
              return (
                <button
                  key={level.value}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSelect(level.value)}
                  className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-[9.5px] transition-colors ${
                    isSelected
                      ? "border-blue-400/50 bg-blue-500/15 text-white font-medium"
                      : "border-white/[0.06] bg-white/[0.025] text-slate-400 hover:border-white/15 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <span className="text-sm leading-none">{level.emoji}</span>
                  <span className="truncate max-w-full">{level.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
