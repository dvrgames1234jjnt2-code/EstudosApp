'use client';

import React, { useState, useMemo } from 'react';

interface CuteStudyMascotProps {
  userName: string;
  greeting: string;
  currentStreak: number;
  todayCount: number;
  studiedToday: boolean;
}

export default function CuteStudyMascot({
  userName,
  greeting,
  currentStreak,
  todayCount,
  studiedToday,
}: CuteStudyMascotProps) {
  const [tapIndex, setTapIndex] = useState(0);
  const [isHappyExpr, setIsHappyExpr] = useState(false);

  const messages = useMemo(() => {
    const firstWord = userName.trim().split(/\s+/)[0] || 'estudante';
    const list: string[] = [];

    if (currentStreak >= 3) {
      list.push(`${currentStreak} dias seguidos, ${firstWord}! Que constância linda!`);
    } else if (studiedToday) {
      list.push(`Você já resolveu ${todayCount} ${todayCount === 1 ? 'questão' : 'questões'} hoje!`);
    } else {
      list.push(`${greeting}, ${firstWord}! Vamos começar os estudos de hoje?`);
    }

    list.push(`Um passo de cada vez também leva longe, ${firstWord}.`);
    list.push('Leia a palavra do dia com calma antes da primeira questão!');
    list.push('Estou aqui torcendo pela sua aprovação!');

    return list;
  }, [currentStreak, greeting, studiedToday, todayCount, userName]);

  const activeMessage = messages[tapIndex % messages.length];

  const handleTapMascot = () => {
    setTapIndex((prev) => prev + 1);
    setIsHappyExpr(true);
    setTimeout(() => {
      setIsHappyExpr(false);
    }, 1100);
  };

  return (
    <div className="mascot-peek-in flex flex-col sm:flex-row sm:items-end justify-end gap-2.5 select-none">
      {/* Balão de fala interativo */}
      <div className="relative max-w-[240px] rounded-xl border border-white/[0.09] bg-[#181a21] px-3.5 py-2.5 text-left shadow-sm">
        <p className="text-[12px] leading-relaxed text-slate-200 font-normal">
          {activeMessage}
        </p>
        <p className="mt-1 text-[10px] text-slate-500">
          Clique na personagem para interagir
        </p>
      </div>

      {/* Minifigura fofa estilo anime chibi animada */}
      <button
        type="button"
        onClick={handleTapMascot}
        aria-label="Interagir com a personagem de estudos"
        className="group relative w-[124px] h-[132px] shrink-0 self-end rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60 cursor-pointer"
      >
        <div className="mascot-breathe w-full h-full flex items-end justify-center transition-transform duration-200 group-hover:scale-[1.04] group-active:scale-[0.97]">
          <svg
            viewBox="0 0 180 190"
            className="w-full h-full drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="chibiHairGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#d8e3ff" />
                <stop offset="55%" stopColor="#9db4e8" />
                <stop offset="100%" stopColor="#6c84bd" />
              </linearGradient>
              <linearGradient id="chibiDressGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#2e4a7d" />
                <stop offset="100%" stopColor="#1b2b4b" />
              </linearGradient>
              <linearGradient id="chibiEyeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#1d4ed8" />
                <stop offset="65%" stopColor="#60a5fa" />
                <stop offset="100%" stopColor="#bfdbfe" />
              </linearGradient>
            </defs>

            {/* Estrelinhas flutuantes delicadas */}
            <g className="mascot-sparkle" style={{ animationDelay: '0ms' }}>
              <path
                d="M28 48 L30.5 54 L36.5 56.5 L30.5 59 L28 65 L25.5 59 L19.5 56.5 L25.5 54 Z"
                fill={isHappyExpr ? '#fbbf24' : '#93c5fd'}
              />
            </g>
            <g className="mascot-sparkle" style={{ animationDelay: '900ms' }}>
              <path
                d="M154 34 L156 38.5 L160.5 40.5 L156 42.5 L154 47 L152 42.5 L147.5 40.5 L152 38.5 Z"
                fill={isHappyExpr ? '#f472b6' : '#bae6fd'}
              />
            </g>

            {/* Sombra suave no piso */}
            <ellipse cx="90" cy="180" rx="34" ry="5.5" fill="rgba(0,0,0,0.45)" />

            {/* Maria-chiquinha Esquerda (balança suave) */}
            <g className="mascot-hair-left">
              <path
                d="M52 58 C34 62, 24 88, 30 116 C35 130, 46 132, 52 120 C50 102, 53 84, 58 68 Z"
                fill="url(#chibiHairGrad)"
                stroke="#2b3856"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {/* Laço esquerdo */}
              <path
                d="M49 58 C42 52, 38 60, 46 64 C39 68, 43 74, 51 67 Z"
                fill="#f472b6"
                stroke="#831843"
                strokeWidth="1.4"
              />
            </g>

            {/* Maria-chiquinha Direita (balança suave) */}
            <g className="mascot-hair-right">
              <path
                d="M128 58 C146 62, 156 88, 150 116 C145 130, 134 132, 128 120 C130 102, 127 84, 122 68 Z"
                fill="url(#chibiHairGrad)"
                stroke="#2b3856"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {/* Laço direito */}
              <path
                d="M131 58 C138 52, 142 60, 134 64 C141 68, 137 74, 129 67 Z"
                fill="#f472b6"
                stroke="#831843"
                strokeWidth="1.4"
              />
            </g>

            {/* Cabelo de trás da cabeça */}
            <ellipse
              cx="90"
              cy="64"
              rx="43"
              ry="40"
              fill="url(#chibiHairGrad)"
              stroke="#2b3856"
              strokeWidth="2.2"
            />

            {/* Perninhas e sapatinhos */}
            <g>
              <rect x="74" y="152" width="11" height="20" rx="5" fill="#fde2d2" stroke="#7c5347" strokeWidth="1.6" />
              <rect x="95" y="152" width="11" height="20" rx="5" fill="#fde2d2" stroke="#7c5347" strokeWidth="1.6" />
              {/* Meias brancas */}
              <rect x="74" y="162" width="11" height="8" rx="2" fill="#f1f5f9" />
              <rect x="95" y="162" width="11" height="8" rx="2" fill="#f1f5f9" />
              {/* Sapatinhos */}
              <ellipse cx="78.5" cy="174" rx="8" ry="4.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.6" />
              <ellipse cx="101.5" cy="174" rx="8" ry="4.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.6" />
            </g>

            {/* Braço direito acenando */}
            <g className="mascot-wave">
              <path
                d="M114 114 C129 108, 140 96, 139 84 C138 78, 130 78, 128 84 C126 92, 120 100, 110 105 Z"
                fill="#33538c"
                stroke="#1e293b"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="135" cy="82" r="5.8" fill="#ffe6d8" stroke="#7c5347" strokeWidth="1.6" />
            </g>

            {/* Vestidinho / Cardigan de estudos */}
            <path
              d="M68 108 L112 108 L122 156 C105 161, 75 161, 58 156 Z"
              fill="url(#chibiDressGrad)"
              stroke="#111827"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Gola branca e lacinho */}
            <path
              d="M73 108 L90 121 L107 108 Z"
              fill="#f8fafc"
              stroke="#334155"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="90" cy="119" r="3.4" fill="#f472b6" />
            <path d="M88 120 L83 128 L89 124 Z" fill="#ec4899" />
            <path d="M92 120 L97 128 L91 124 Z" fill="#ec4899" />

            {/* Braço esquerdo segurando caderno */}
            <g>
              <path
                d="M68 112 C56 120, 54 134, 66 138"
                fill="none"
                stroke="#294475"
                strokeWidth="9"
                strokeLinecap="round"
              />
              <circle cx="67" cy="138" r="5.5" fill="#ffe6d8" stroke="#7c5347" strokeWidth="1.6" />
              {/* Livrinho azul de estudos */}
              <rect
                x="50"
                y="124"
                width="22"
                height="26"
                rx="3"
                transform="rotate(-12 61 137)"
                fill="#3b82f6"
                stroke="#1e3a8a"
                strokeWidth="1.8"
              />
              <line
                x1="57"
                y1="127"
                x2="61"
                y2="147"
                stroke="#dbeafe"
                strokeWidth="1.6"
              />
            </g>

            {/* Pescoço e rosto chibi */}
            <rect x="84" y="96" width="12" height="14" rx="4" fill="#ffe0cf" />
            <path
              d="M52 68 C52 44, 128 44, 128 68 C128 93, 112 106, 90 106 C68 106, 52 93, 52 68 Z"
              fill="#ffe8dc"
              stroke="#7c5347"
              strokeWidth="2"
            />

            {/* Bochechas rosadas */}
            <ellipse cx="64" cy="84" rx="7" ry="4" fill="#fda4af" opacity="0.65" />
            <ellipse cx="116" cy="84" rx="7" ry="4" fill="#fda4af" opacity="0.65" />

            {/* Olhos expressivos anime */}
            {isHappyExpr ? (
              <g>
                <path
                  d="M63 75 Q71 67 79 75"
                  fill="none"
                  stroke="#3b2621"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M101 75 Q109 67 117 75"
                  fill="none"
                  stroke="#3b2621"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </g>
            ) : (
              <g className="mascot-blink">
                {/* Olho esquerdo */}
                <ellipse cx="71" cy="74" rx="8.2" ry="10" fill="url(#chibiEyeGrad)" />
                <ellipse cx="71" cy="75.5" rx="4.5" ry="5.6" fill="#0f172a" opacity="0.65" />
                <circle cx="68.2" cy="70.2" r="3" fill="#ffffff" />
                <circle cx="74" cy="79" r="1.4" fill="#ffffff" opacity="0.9" />
                <path
                  d="M62 68 Q71 61 80 68"
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />

                {/* Olho direito */}
                <ellipse cx="109" cy="74" rx="8.2" ry="10" fill="url(#chibiEyeGrad)" />
                <ellipse cx="109" cy="75.5" rx="4.5" ry="5.6" fill="#0f172a" opacity="0.65" />
                <circle cx="106.2" cy="70.2" r="3" fill="#ffffff" />
                <circle cx="112" cy="79" r="1.4" fill="#ffffff" opacity="0.9" />
                <path
                  d="M100 68 Q109 61 118 68"
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* Boquinha fofa */}
            {isHappyExpr ? (
              <path
                d="M84 88 Q90 96 96 88 Z"
                fill="#fb7185"
                stroke="#7c5347"
                strokeWidth="1.5"
              />
            ) : (
              <path
                d="M85 89 Q90 93.5 95 89"
                fill="none"
                stroke="#7c5347"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            )}

            {/* Franja detalhada + fiozinho no topo (ahoge) */}
            <path
              d="M47 64 C49 36, 72 24, 90 24 C108 24, 131 36, 133 64 C127 52, 120 48, 114 60 C108 46, 100 45, 95 61 C90 44, 82 44, 78 60 C72 47, 63 48, 58 61 C54 50, 50 53, 47 64 Z"
              fill="url(#chibiHairGrad)"
              stroke="#2b3856"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            {/* Fiozinho fofo no topo */}
            <path
              d="M90 24 C88 12, 99 10, 103 18 C96 17, 93 20, 92 25"
              fill="none"
              stroke="#9db4e8"
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Presilha estrelinha na franja */}
            <circle cx="113" cy="46" r="3.4" fill="#fbbf24" stroke="#92400e" strokeWidth="1" />
          </svg>
        </div>
      </button>
    </div>
  );
}
