'use client';

import React from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  Calculator,
  Cpu,
  DoorClosed,
  Globe2,
  Landmark,
  Layers,
  Scale,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import type { HotelRoomId } from '@/types/hotel';

export function getSubdeckIconComponent(name: string) {
  const n = name.toLowerCase();
  if (n.includes('banco') || n.includes('central') || n.includes('monet') || n.includes('sistema financeiro') || n.includes('cmn') || n.includes('bacen') || n.includes('sfn')) {
    return Landmark;
  }
  if (n.includes('mat') || n.includes('juros') || n.includes('financ') || n.includes('taxa') || n.includes('calc') || n.includes('racioc')) {
    return Calculator;
  }
  if (n.includes('portug') || n.includes('gram') || n.includes('texto') || n.includes('redaç') || n.includes('crase') || n.includes('verbo')) {
    return BookOpen;
  }
  if (n.includes('direito') || n.includes('constit') || n.includes('lei') || n.includes('norma') || n.includes('adm')) {
    return Scale;
  }
  if (n.includes('seguran') || n.includes('lavagem') || n.includes('compliance') || n.includes('etica') || n.includes('ética') || n.includes('lgpd')) {
    return ShieldCheck;
  }
  if (n.includes('info') || n.includes('tecnolog') || n.includes('digital') || n.includes('dados') || n.includes('cyber')) {
    return Cpu;
  }
  if (n.includes('mercado') || n.includes('invest') || n.includes('crédito') || n.includes('credito') || n.includes('ações') || n.includes('acoes')) {
    return TrendingUp;
  }
  if (n.includes('produto') || n.includes('venda') || n.includes('atend') || n.includes('negó') || n.includes('nego')) {
    return Briefcase;
  }
  if (n.includes('atual') || n.includes('geop') || n.includes('câmbio') || n.includes('cambio') || n.includes('internac')) {
    return Globe2;
  }
  if (n.includes('simulado') || n.includes('revis') || n.includes('prova') || n.includes('bônus')) {
    return Award;
  }
  if (n.includes('geral')) {
    return Layers;
  }
  return DoorClosed;
}

export function SubdeckThemeIcon({
  name,
  size = 16,
  className = '',
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const n = name.toLowerCase();
  if (n.includes('banco') || n.includes('central') || n.includes('monet') || n.includes('sistema financeiro') || n.includes('cmn') || n.includes('bacen') || n.includes('sfn')) {
    return <Landmark size={size} className={className} />;
  }
  if (n.includes('mat') || n.includes('juros') || n.includes('financ') || n.includes('taxa') || n.includes('calc') || n.includes('racioc')) {
    return <Calculator size={size} className={className} />;
  }
  if (n.includes('portug') || n.includes('gram') || n.includes('texto') || n.includes('redaç') || n.includes('crase') || n.includes('verbo')) {
    return <BookOpen size={size} className={className} />;
  }
  if (n.includes('direito') || n.includes('constit') || n.includes('lei') || n.includes('norma') || n.includes('adm')) {
    return <Scale size={size} className={className} />;
  }
  if (n.includes('seguran') || n.includes('lavagem') || n.includes('compliance') || n.includes('etica') || n.includes('ética') || n.includes('lgpd')) {
    return <ShieldCheck size={size} className={className} />;
  }
  if (n.includes('info') || n.includes('tecnolog') || n.includes('digital') || n.includes('dados') || n.includes('cyber')) {
    return <Cpu size={size} className={className} />;
  }
  if (n.includes('mercado') || n.includes('invest') || n.includes('crédito') || n.includes('credito') || n.includes('ações') || n.includes('acoes')) {
    return <TrendingUp size={size} className={className} />;
  }
  if (n.includes('produto') || n.includes('venda') || n.includes('atend') || n.includes('negó') || n.includes('nego')) {
    return <Briefcase size={size} className={className} />;
  }
  if (n.includes('atual') || n.includes('geop') || n.includes('câmbio') || n.includes('cambio') || n.includes('internac')) {
    return <Globe2 size={size} className={className} />;
  }
  if (n.includes('simulado') || n.includes('revis') || n.includes('prova') || n.includes('bônus')) {
    return <Award size={size} className={className} />;
  }
  if (n.includes('geral')) {
    return <Layers size={size} className={className} />;
  }
  return <DoorClosed size={size} className={className} />;
}

/**
 * Topo arquitetônico da maquete do Hotel com letreiro luminoso e bandeira.
 */
export function HotelRoofSvg({ floorCount }: { floorCount: number }) {
  return (
    <svg
      viewBox="0 0 920 68"
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Telhado e fachada principal do Hotel dos Flashcards"
    >
      <defs>
        <linearGradient id="hotelRoofSlate" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#262d38" />
          <stop offset="100%" stopColor="#1b2029" />
        </linearGradient>
        <linearGradient id="hotelBrass" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#9c8256" stopOpacity="0.4" />
          <stop offset="50%" stopColor="#dec08a" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#9c8256" stopOpacity="0.4" />
        </linearGradient>
      </defs>

      {/* Silhueta limpa e suave do telhado */}
      <polygon
        points="16,58 64,18 856,18 904,58"
        fill="url(#hotelRoofSlate)"
        stroke="#475569"
        strokeOpacity="0.28"
        strokeWidth="1"
      />

      {/* Janelinhas discretas laterais */}
      {[150, 224, 696, 770].map((cx) => (
        <rect
          key={cx}
          x={cx - 12}
          y="33"
          width="24"
          height="14"
          rx="3"
          fill="#ebd5a7"
          fillOpacity="0.14"
          stroke="#cbd5e1"
          strokeOpacity="0.16"
          strokeWidth="0.8"
        />
      ))}

      {/* Placa central compacta e suave */}
      <rect
        x="320"
        y="12"
        width="280"
        height="40"
        rx="10"
        fill="#171b23"
        stroke="url(#hotelBrass)"
        strokeWidth="1.2"
      />

      <text
        x="460"
        y="31.5"
        textAnchor="middle"
        fill="#f1e4c9"
        fontSize="13.5"
        fontWeight="600"
        letterSpacing="1.8"
      >
        HOTEL DOS FLASHCARDS
      </text>

      <text
        x="460"
        y="43.5"
        textAnchor="middle"
        fill="#94a3b8"
        fontSize="7.2"
        fontWeight="500"
        letterSpacing="1.2"
      >
        {floorCount === 0
          ? 'COMECE CONSTRUINDO SEU 1º ANDAR'
          : `${floorCount} ${floorCount === 1 ? 'ANDAR' : 'ANDARES'} · ORGANIZADO POR QUARTOS`}
      </text>

      {/* Friso sutil separando o telhado */}
      <line x1="12" y1="59" x2="908" y2="59" stroke="url(#hotelBrass)" strokeWidth="1.5" />
      <rect x="12" y="61" width="896" height="7" fill="#191d25" />
    </svg>
  );
}

/**
 * Térreo / Recepção do Hotel com balcão, chaves, sineta, plantas e recepcionista.
 */
export function HotelLobbySvg({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 156"
      className={className}
      role="img"
      aria-label="Recepção do Hotel dos Flashcards"
    >
      <defs>
        <linearGradient id="lobbyWall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a241f" />
          <stop offset="100%" stopColor="#1b1714" />
        </linearGradient>
        <linearGradient id="lobbyLamp" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Parede quente da recepção */}
      <rect width="360" height="156" rx="12" fill="url(#lobbyWall)" />
      {/* Rodapé e piso de mármore escuro */}
      <rect x="0" y="118" width="360" height="38" fill="#221e1c" />
      <line x1="0" y1="118" x2="360" y2="118" stroke="#c89d54" strokeOpacity="0.45" strokeWidth="2" />
      {/* Reflexos do piso */}
      {[40, 100, 160, 220, 280, 340].map((x) => (
        <line key={x} x1={x} y1="118" x2={x - 16} y2="156" stroke="#ffffff" strokeOpacity="0.04" strokeWidth="1" />
      ))}

      {/* Luminárias pendentes */}
      {[84, 180, 276].map((cx) => (
        <g key={cx}>
          <line x1={cx} y1="0" x2={cx} y2="24" stroke="#d4af37" strokeOpacity="0.7" strokeWidth="1.5" />
          <polygon points={`${cx - 10},32 ${cx + 10},32 ${cx + 5},22 ${cx - 5},22`} fill="#b45309" />
          <circle cx={cx} cy="33" r="4" fill="#fef3c7" />
          <polygon points={`${cx - 32},118 ${cx - 8},34 ${cx + 8},34 ${cx + 32},118`} fill="url(#lobbyLamp)" />
        </g>
      ))}

      {/* Quadro de chaves douradas atrás do balcão */}
      <rect x="116" y="42" width="128" height="44" rx="4" fill="#171311" stroke="#b45309" strokeWidth="1.5" />
      {[0, 1, 2, 3, 4, 5].map((col) =>
        [0, 1].map((row) => {
          const kx = 128 + col * 20;
          const ky = 54 + row * 18;
          return (
            <g key={`${col}-${row}`}>
              <circle cx={kx} cy={ky} r="1.8" fill="#fbbf24" />
              <line x1={kx} y1={ky + 2} x2={kx} y2={ky + 8} stroke="#fbbf24" strokeOpacity="0.75" strokeWidth="1.4" />
              <circle cx={kx} cy={ky + 9.5} r="2.1" fill={row === 0 && col % 2 === 0 ? '#34d399' : '#d6b47c'} />
            </g>
          );
        })
      )}

      {/* Recepcionista SVG */}
      <g transform="translate(180 78)">
        {/* Ombros/uniforme azul marinho com lapela dourada */}
        <path d="M-15 26 C-15 10, 15 10, 15 26 Z" fill="#1e3a5f" />
        <polygon points="0,13 -4,25 4,25" fill="#f8fafc" />
        <line x1="0" y1="15" x2="0" y2="25" stroke="#d97706" strokeWidth="1.8" />
        {/* Cabeça */}
        <circle cx="0" cy="4" r="9.5" fill="#f1c29b" />
        {/* Cabelo */}
        <path d="M-9.5 3 C-10 -8, 10 -8, 9.5 3 C7 -1, -7 -1, -9.5 3 Z" fill="#3b261d" />
        {/* Olhos e sorriso */}
        <circle cx="-3" cy="4" r="1.1" fill="#1e293b" />
        <circle cx="3" cy="4" r="1.1" fill="#1e293b" />
        <path d="M-2.8 8 Q0 10.2 2.8 8" fill="none" stroke="#9a3412" strokeWidth="1.1" strokeLinecap="round" />
      </g>

      {/* Balcão da recepção em nogueira com frisos dourados */}
      <rect x="92" y="96" width="176" height="36" rx="4" fill="#4a2e1d" stroke="#b45309" strokeWidth="1.5" />
      <rect x="86" y="92" width="188" height="7" rx="3" fill="#6b4228" stroke="#d4af37" strokeOpacity="0.65" strokeWidth="1" />
      <rect x="108" y="106" width="44" height="18" rx="2" fill="#3b2315" stroke="#b45309" strokeOpacity="0.45" strokeWidth="1" />
      <rect x="158" y="106" width="44" height="18" rx="2" fill="#3b2315" stroke="#b45309" strokeOpacity="0.45" strokeWidth="1" />
      <rect x="208" y="106" width="44" height="18" rx="2" fill="#3b2315" stroke="#b45309" strokeOpacity="0.45" strokeWidth="1" />

      {/* Sineta de latão sobre o balcão */}
      <path d="M122 92 A7 7 0 0 1 136 92 Z" fill="#fbbf24" />
      <rect x="120" y="91" width="18" height="2" rx="1" fill="#92400e" />
      <circle cx="129" cy="84.5" r="1.6" fill="#fef3c7" />

      {/* Livro de check-in */}
      <rect x="220" y="88" width="24" height="5" rx="1" fill="#e2e8f0" />
      <rect x="220" y="87" width="11" height="5" rx="1" fill="#cbd5e1" />

      {/* Porta giratória de vidro à esquerda */}
      <rect x="20" y="54" width="48" height="68" rx="24" fill="#17202b" stroke="#b45309" strokeWidth="2" />
      <line x1="44" y1="54" x2="44" y2="122" stroke="#d4af37" strokeWidth="1.5" />
      <rect x="29" y="68" width="11" height="48" rx="2" fill="#93c5fd" fillOpacity="0.16" />
      <rect x="48" y="68" width="11" height="48" rx="2" fill="#93c5fd" fillOpacity="0.16" />

      {/* Vaso de planta elegante à direita */}
      <rect x="302" y="100" width="24" height="26" rx="4" fill="#7c4a32" />
      <rect x="299" y="97" width="30" height="5" rx="2" fill="#9a5c3f" />
      <path d="M314 97 C302 82, 294 70, 304 60 C310 68, 313 80, 314 97 Z" fill="#4d7c60" />
      <path d="M314 97 C326 82, 336 72, 326 58 C319 67, 316 80, 314 97 Z" fill="#639a76" />
      <path d="M314 97 C312 76, 308 56, 315 48 C322 58, 318 76, 314 97 Z" fill="#84a98c" />
    </svg>
  );
}

/**
 * 1. PISCINA — DOMINADOS (Azul e Verde)
 * Piscina em SVG, água, escada, boia e personagem relaxando.
 */
export function RoomPiscinaSvg({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 140"
      className={className}
      role="img"
      aria-label="Ambiente Piscina — Cards Dominados"
    >
      <defs>
        <linearGradient id="poolWater" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0ea5e9" />
          <stop offset="55%" stopColor="#06b6d4" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
        <linearGradient id="poolDeck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#163038" />
          <stop offset="100%" stopColor="#0d1e24" />
        </linearGradient>
      </defs>

      {/* Deck/azulejos */}
      <rect width="260" height="140" rx="12" fill="url(#poolDeck)" />
      {/* Folhas tropicais no canto */}
      <path d="M10 38 C16 14, 34 8, 48 16 C34 22, 22 30, 10 38 Z" fill="#10b981" fillOpacity="0.65" />
      <path d="M10 38 C24 22, 42 22, 54 32 C38 32, 24 34, 10 38 Z" fill="#34d399" fillOpacity="0.55" />

      {/* Guarda-sol estiloso no canto direito */}
      <line x1="226" y1="62" x2="226" y2="28" stroke="#cbd5e1" strokeWidth="2.5" />
      <path d="M196 34 Q226 10 256 34 Z" fill="#14b8a6" />
      <path d="M208 34 Q226 15 244 34 Z" fill="#ecfeff" fillOpacity="0.7" />
      <circle cx="226" cy="18" r="2.2" fill="#fde68a" />

      {/* Borda da piscina */}
      <rect x="20" y="54" width="220" height="72" rx="14" fill="#cffafe" fillOpacity="0.22" stroke="#67e8f9" strokeOpacity="0.55" strokeWidth="2" />
      {/* Água */}
      <rect x="28" y="62" width="204" height="56" rx="10" fill="url(#poolWater)" />

      {/* Ondinhas e brilho da água */}
      <path d="M40 76 Q54 70 68 76 T96 76" fill="none" stroke="#e0f2fe" strokeOpacity="0.55" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M158 78 Q172 72 186 78 T214 78" fill="none" stroke="#ecfeff" strokeOpacity="0.5" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M46 105 Q64 99 82 105 T118 105" fill="none" stroke="#ccfbf1" strokeOpacity="0.45" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M168 106 Q184 100 200 106" fill="none" stroke="#e0f2fe" strokeOpacity="0.45" strokeWidth="1.8" strokeLinecap="round" />

      {/* Escada metálica cromada */}
      <g stroke="#e2e8f0" strokeWidth="2.8" strokeLinecap="round" fill="none">
        <path d="M44 48 V78" />
        <path d="M62 48 V78" />
        <path d="M44 48 C44 40, 50 40, 50 46" strokeWidth="2.2" />
        <path d="M62 48 C62 40, 68 40, 68 46" strokeWidth="2.2" />
        <line x1="44" y1="62" x2="62" y2="62" strokeWidth="2.2" />
        <line x1="44" y1="71" x2="62" y2="71" strokeWidth="2.2" />
      </g>

      {/* Boia inflável listrada + personagem relaxando */}
      <g transform="translate(132 90)">
        {/* Sombra na água */}
        <ellipse cx="0" cy="12" rx="34" ry="12" fill="#0f766e" fillOpacity="0.45" />
        {/* Corpo da boia */}
        <ellipse cx="0" cy="4" rx="32" ry="14" fill="#f8fafc" stroke="#0e7490" strokeWidth="1" />
        <path d="M-24 -3 L-14 14" stroke="#10b981" strokeWidth="6" strokeLinecap="round" />
        <path d="M18 -5 L24 12" stroke="#10b981" strokeWidth="6" strokeLinecap="round" />
        <ellipse cx="0" cy="4" rx="14" ry="6" fill="#0891b2" />
        {/* Personagem relaxado */}
        <path d="M-22 -2 Q-8 4 6 2" stroke="#f1c29b" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="-12" cy="-10" r="8.5" fill="#f1c29b" />
        <path d="M-20 -11 C-20 -20, -4 -20, -4 -11 Z" fill="#1e293b" />
        {/* Óculos escuros */}
        <rect x="-18.5" y="-12" width="6" height="3.6" rx="1.2" fill="#0f172a" />
        <rect x="-10.5" y="-12" width="6" height="3.6" rx="1.2" fill="#0f172a" />
        <line x1="-12.5" y1="-10.5" x2="-10.5" y2="-10.5" stroke="#0f172a" strokeWidth="1" />
        {/* Sorriso tranquilo */}
        <path d="M-15 -6.5 Q-12 -4.5 -9 -6.5" fill="none" stroke="#9a3412" strokeWidth="1.1" strokeLinecap="round" />
        {/* Copinho de água/suco verde */}
        <rect x="20" y="-11" width="7" height="10" rx="1.5" fill="#a7f3d0" />
        <line x1="25" y1="-11" x2="29" y2="-18" stroke="#fef3c7" strokeWidth="1.3" />
      </g>

      {/* Sol / brilho de domínio */}
      <circle cx="88" cy="26" r="9" fill="#fde68a" fillOpacity="0.85" />
      <circle cx="88" cy="26" r="14" fill="#fde68a" fillOpacity="0.18" />
    </svg>
  );
}

/**
 * 2. QUARTO DE DESCANSO — FÁCEIS (Verde suave e Bege)
 * Cama, travesseiro, abajur e personagem descansando.
 */
export function RoomDescansoSvg({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 140"
      className={className}
      role="img"
      aria-label="Ambiente Quarto de Descanso — Cards Fáceis"
    >
      <defs>
        <linearGradient id="restWall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#263329" />
          <stop offset="100%" stopColor="#1b241d" />
        </linearGradient>
        <radialGradient id="lampGlowRest" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#fef3c7" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="260" height="140" rx="12" fill="url(#restWall)" />
      {/* Piso bege quente */}
      <rect x="0" y="106" width="260" height="34" fill="#3a332b" />
      <line x1="0" y1="106" x2="260" y2="106" stroke="#c8beac" strokeOpacity="0.28" strokeWidth="1.5" />

      {/* Quadro minimalista na parede */}
      <rect x="98" y="18" width="64" height="38" rx="4" fill="#e9e2d4" fillOpacity="0.14" stroke="#d8cdb8" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M120 46 Q130 28 140 46 Z" fill="#84a98c" fillOpacity="0.7" />
      <circle cx="136" cy="30" r="3.5" fill="#e9e2d4" fillOpacity="0.65" />

      {/* Luminosidade suave do abajur */}
      <circle cx="204" cy="64" r="38" fill="url(#lampGlowRest)" />

      {/* Criado-mudo e abajur */}
      <rect x="186" y="78" width="36" height="34" rx="4" fill="#6f5a46" stroke="#a68d74" strokeOpacity="0.45" strokeWidth="1" />
      <circle cx="204" cy="92" r="2" fill="#e9e2d4" />
      <rect x="202" y="68" width="4" height="10" fill="#d8cdb8" />
      <polygon points="191,68 217,68 212,50 196,50" fill="#f3e9d2" stroke="#d4a373" strokeOpacity="0.5" strokeWidth="1" />

      {/* Cabeceira e cama aconchegante */}
      <rect x="28" y="54" width="144" height="34" rx="7" fill="#5e4b3c" stroke="#c8beac" strokeOpacity="0.3" strokeWidth="1" />
      {/* Base/colchão */}
      <rect x="34" y="76" width="132" height="36" rx="6" fill="#ede4d3" />
      {/* Travesseiro fofo */}
      <rect x="44" y="66" width="42" height="18" rx="7" fill="#faf6ee" stroke="#d6cbb7" strokeWidth="1" />

      {/* Personagem descansando */}
      <g>
        <circle cx="66" cy="68" r="9" fill="#f1c29b" />
        <path d="M57 67 C57 58, 75 58, 75 67 Z" fill="#4a3728" />
        {/* Olhos fechados tranquilos */}
        <path d="M61 69 Q63 70.5 65 69" fill="none" stroke="#334155" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M67 69 Q69 70.5 71 69" fill="none" stroke="#334155" strokeWidth="1.2" strokeLinecap="round" />
        {/* Zzz suave */}
        <text x="82" y="54" fill="#d7eadb" fontSize="9" fontWeight="600" fillOpacity="0.85">z</text>
        <text x="90" y="46" fill="#d7eadb" fontSize="11" fontWeight="600" fillOpacity="0.65">Z</text>
      </g>

      {/* Edredom verde sálvia */}
      <path d="M74 74 Q120 68 164 78 V108 Q164 112 158 112 H76 Z" fill="#6d9777" />
      <path d="M74 74 Q108 72 132 76 V84 Q106 82 74 84 Z" fill="#a3c4aa" />

      {/* Pés de madeira da cama */}
      <rect x="38" y="112" width="7" height="10" rx="2" fill="#4c3c2f" />
      <rect x="155" y="112" width="7" height="10" rx="2" fill="#4c3c2f" />
    </svg>
  );
}

/**
 * 3. ACADEMIA — LENTOS (Laranja e Amarelo)
 * Esteira, halteres, cronômetro e personagem se exercitando.
 */
export function RoomAcademiaSvg({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 140"
      className={className}
      role="img"
      aria-label="Ambiente Academia — Cards Lentos"
    >
      <defs>
        <linearGradient id="gymWall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2e2112" />
          <stop offset="100%" stopColor="#1e150c" />
        </linearGradient>
      </defs>

      <rect width="260" height="140" rx="12" fill="url(#gymWall)" />
      {/* Piso emborrachado da academia */}
      <rect x="0" y="108" width="260" height="32" fill="#291e14" />
      <line x1="0" y1="108" x2="260" y2="108" stroke="#f59e0b" strokeOpacity="0.35" strokeWidth="2" />

      {/* Cronômetro grande na parede */}
      <g transform="translate(206 42)">
        <rect x="-5" y="-23" width="10" height="5" rx="1.5" fill="#fbbf24" />
        <circle cx="0" cy="0" r="19" fill="#1c1917" stroke="#f59e0b" strokeWidth="2.5" />
        <circle cx="0" cy="0" r="15" fill="none" stroke="#fde68a" strokeOpacity="0.25" strokeWidth="1" />
        <line x1="0" y1="0" x2="0" y2="-10" stroke="#fef3c7" strokeWidth="2" strokeLinecap="round" />
        <line x1="0" y1="0" x2="8" y2="5" stroke="#fb923c" strokeWidth="2" strokeLinecap="round" />
        <circle cx="0" cy="0" r="2.2" fill="#f59e0b" />
      </g>

      {/* Esteira (treadmill) */}
      <g>
        {/* Base */}
        <rect x="34" y="96" width="104" height="14" rx="5" fill="#44403c" stroke="#f59e0b" strokeOpacity="0.55" strokeWidth="1" />
        <rect x="40" y="100" width="90" height="6" rx="3" fill="#1c1917" />
        {/* Painel vertical e guidão */}
        <line x1="126" y1="96" x2="136" y2="48" stroke="#a8a29e" strokeWidth="4" strokeLinecap="round" />
        <rect x="120" y="42" width="26" height="12" rx="3" fill="#ea580c" stroke="#fde68a" strokeWidth="1" />
        <line x1="114" y1="62" x2="133" y2="62" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
      </g>

      {/* Personagem correndo na esteira */}
      <g transform="translate(86 58)">
        {/* Linhas de velocidade */}
        <line x1="-26" y1="-2" x2="-16" y2="-2" stroke="#fbbf24" strokeOpacity="0.7" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="-30" y1="6" x2="-18" y2="6" stroke="#fb923c" strokeOpacity="0.6" strokeWidth="1.8" strokeLinecap="round" />
        {/* Cabeça + faixa esportiva */}
        <circle cx="4" cy="-12" r="8.5" fill="#f1c29b" />
        <rect x="-4.5" y="-17" width="17" height="3.2" rx="1.5" fill="#f59e0b" />
        {/* Tronco inclinado */}
        <path d="M2 -2 L-4 20" stroke="#fb923c" strokeWidth="9" strokeLinecap="round" />
        {/* Braços em movimento */}
        <path d="M2 2 L14 6 L20 -2" fill="none" stroke="#f1c29b" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M0 4 L-10 12" fill="none" stroke="#f1c29b" strokeWidth="4.2" strokeLinecap="round" />
        {/* Pernas correndo */}
        <path d="M-4 20 L8 28 L4 38" fill="none" stroke="#fef3c7" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M-4 20 L-16 30 L-22 36" fill="none" stroke="#cbd5e1" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Halteres apoiados à direita */}
      <g transform="translate(178 96)">
        <rect x="0" y="6" width="54" height="5" rx="2.5" fill="#d6d3d1" />
        <rect x="4" y="-2" width="8" height="21" rx="3" fill="#f59e0b" />
        <rect x="13" y="1" width="5" height="15" rx="2" fill="#fbbf24" />
        <rect x="36" y="1" width="5" height="15" rx="2" fill="#fbbf24" />
        <rect x="42" y="-2" width="8" height="21" rx="3" fill="#f59e0b" />
      </g>

      {/* Garrafinha de água */}
      <rect x="156" y="88" width="10" height="20" rx="3" fill="#fde68a" fillOpacity="0.85" />
      <rect x="158" y="84" width="6" height="4" rx="1" fill="#ea580c" />
    </svg>
  );
}

/**
 * 4. SALA DE ESTUDOS — ERROS (Vermelho suave)
 * Mesa de estudos, livros, luminária, lápis e personagem estudando.
 */
export function RoomEstudosSvg({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 140"
      className={className}
      role="img"
      aria-label="Ambiente Sala de Estudos — Cards com Erros"
    >
      <defs>
        <linearGradient id="studyWall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2e1b1d" />
          <stop offset="100%" stopColor="#1e1314" />
        </linearGradient>
        <linearGradient id="studyLampBeam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#fca5a5" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="260" height="140" rx="12" fill="url(#studyWall)" />
      <rect x="0" y="108" width="260" height="32" fill="#251618" />
      <line x1="0" y1="108" x2="260" y2="108" stroke="#fb7185" strokeOpacity="0.28" strokeWidth="1.5" />

      {/* Prateleira de livros no fundo */}
      <rect x="26" y="26" width="84" height="5" rx="2" fill="#6b4448" />
      <rect x="34" y="8" width="9" height="18" rx="1.5" fill="#e16363" />
      <rect x="44" y="11" width="11" height="15" rx="1.5" fill="#fca5a5" />
      <rect x="57" y="7" width="8" height="19" rx="1.5" fill="#fda4af" />
      <rect x="67" y="12" width="12" height="14" rx="1.5" fill="#fecaca" />

      {/* Cone de luz da luminária */}
      <polygon points="164,84 188,44 218,44 242,84" fill="url(#studyLampBeam)" />

      {/* Personagem estudando focado */}
      <g transform="translate(124 54)">
        {/* Cadeira */}
        <rect x="-18" y="8" width="10" height="40" rx="4" fill="#523337" />
        {/* Tronco */}
        <path d="M-12 34 C-12 12, 16 12, 18 34 Z" fill="#e16363" />
        {/* Cabeça inclinada olhando o livro */}
        <circle cx="4" cy="2" r="9.5" fill="#f1c29b" />
        <path d="M-5.5 1 C-6 -9, 14 -9, 13.5 1 C8 -3, -1 -3, -5.5 1 Z" fill="#2c1d1e" />
        <circle cx="8" cy="3" r="1.1" fill="#1e293b" />
        {/* Braço com lápis */}
        <path d="M12 22 L28 29" stroke="#f1c29b" strokeWidth="4.5" strokeLinecap="round" />
        <line x1="25" y1="30" x2="36" y2="23" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
      </g>

      {/* Mesa de estudos */}
      <rect x="34" y="82" width="194" height="9" rx="3" fill="#7c4a46" stroke="#fda4af" strokeOpacity="0.35" strokeWidth="1" />
      <rect x="46" y="91" width="9" height="29" rx="2" fill="#573230" />
      <rect x="206" y="91" width="9" height="29" rx="2" fill="#573230" />

      {/* Pilha de livros à esquerda da mesa */}
      <rect x="48" y="74" width="38" height="8" rx="1.5" fill="#dc6b6b" />
      <rect x="52" y="67" width="32" height="7" rx="1.5" fill="#f5d0c5" />
      <rect x="55" y="61" width="26" height="6" rx="1.5" fill="#be4b5a" />

      {/* Caderno aberto na frente do estudante */}
      <polygon points="130,82 150,76 168,78 152,82" fill="#fef2f2" />
      <polygon points="150,76 170,82 152,82" fill="#fecaca" />

      {/* Porta-lápis */}
      <rect x="174" y="70" width="13" height="12" rx="2" fill="#9f4d57" />
      <line x1="177" y1="70" x2="175" y2="60" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
      <line x1="181" y1="70" x2="182" y2="59" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
      <line x1="184" y1="70" x2="186" y2="62" stroke="#fca5a5" strokeWidth="2" strokeLinecap="round" />

      {/* Luminária articulada */}
      <rect x="196" y="78" width="22" height="4" rx="2" fill="#d6d3d1" />
      <path d="M208 78 L216 58 L202 44" fill="none" stroke="#e2e8f0" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M192 48 Q202 36 212 48 Z" fill="#f87171" />
      <circle cx="202" cy="49" r="3" fill="#fef3c7" />
    </svg>
  );
}

/**
 * 5. ENFERMARIA — GRAVES (Vermelho escuro e Branco)
 * Maca hospitalar, cruz médica, estetoscópio, maleta e personagem médico/paciente.
 */
export function RoomEnfermariaSvg({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 260 140"
      className={className}
      role="img"
      aria-label="Ambiente Enfermaria — Cards Graves"
    >
      <defs>
        <linearGradient id="clinicWall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#351419" />
          <stop offset="100%" stopColor="#200b0f" />
        </linearGradient>
      </defs>

      <rect width="260" height="140" rx="12" fill="url(#clinicWall)" />
      {/* Faixa branca clínica */}
      <rect x="0" y="72" width="260" height="4" fill="#f8fafc" fillOpacity="0.18" />
      <rect x="0" y="108" width="260" height="32" fill="#2c1014" />
      <line x1="0" y1="108" x2="260" y2="108" stroke="#fca5a5" strokeOpacity="0.3" strokeWidth="1.5" />

      {/* Grande cruz médica luminosa na parede */}
      <g transform="translate(130 34)">
        <rect x="-20" y="-20" width="40" height="40" rx="10" fill="#fef2f2" />
        <rect x="-5" y="-12" width="10" height="24" rx="2" fill="#b91c1c" />
        <rect x="-12" y="-5" width="24" height="10" rx="2" fill="#b91c1c" />
      </g>

      {/* Maca hospitalar */}
      <g>
        <rect x="36" y="78" width="128" height="18" rx="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
        {/* Travesseiro */}
        <rect x="44" y="68" width="32" height="12" rx="5" fill="#e2e8f0" />
        {/* Paciente descansando sob manta vermelho escuro */}
        <circle cx="62" cy="68" r="8" fill="#f1c29b" />
        <path d="M54 67 C54 59, 70 59, 70 67 Z" fill="#334155" />
        <path d="M76 74 Q118 68 158 76 V92 H76 Z" fill="#991b1b" />
        <rect x="76" y="74" width="12" height="18" rx="2" fill="#fef2f2" fillOpacity="0.9" />
        {/* Estrutura/rodinhas da maca */}
        <rect x="48" y="96" width="104" height="4" rx="2" fill="#cbd5e1" />
        <line x1="58" y1="100" x2="58" y2="114" stroke="#e2e8f0" strokeWidth="3" />
        <line x1="142" y1="100" x2="142" y2="114" stroke="#e2e8f0" strokeWidth="3" />
        <circle cx="58" cy="116" r="4" fill="#64748b" stroke="#f8fafc" strokeWidth="1.2" />
        <circle cx="142" cy="116" r="4" fill="#64748b" stroke="#f8fafc" strokeWidth="1.2" />
      </g>

      {/* Personagem médico(a) com estetoscópio */}
      <g transform="translate(198 76)">
        {/* Jaleco branco */}
        <path d="M-15 36 C-15 10, 15 10, 15 36 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
        <polygon points="0,12 -4,26 4,26" fill="#b91c1c" />
        {/* Estetoscópio */}
        <path d="M-7 13 C-10 26, 10 26, 7 13" fill="none" stroke="#334155" strokeWidth="2" />
        <circle cx="0" cy="24" r="3" fill="#94a3b8" stroke="#1e293b" strokeWidth="1" />
        {/* Cabeça */}
        <circle cx="0" cy="0" r="9.5" fill="#f1c29b" />
        <path d="M-9.5 -1 C-10 -10, 10 -10, 9.5 -1 Z" fill="#1e293b" />
        <circle cx="-3" cy="0" r="1.1" fill="#1e293b" />
        <circle cx="3" cy="0" r="1.1" fill="#1e293b" />
        <path d="M-2.8 4 Q0 6 2.8 4" fill="none" stroke="#9a3412" strokeWidth="1.1" strokeLinecap="round" />
      </g>

      {/* Maleta de primeiros socorros */}
      <g transform="translate(216 96)">
        <rect x="7" y="-5" width="16" height="6" rx="2" fill="none" stroke="#f8fafc" strokeWidth="2" />
        <rect x="0" y="0" width="30" height="22" rx="4" fill="#fef2f2" stroke="#991b1b" strokeWidth="1.5" />
        <rect x="13" y="5" width="4" height="12" rx="1" fill="#b91c1c" />
        <rect x="9" y="9" width="12" height="4" rx="1" fill="#b91c1c" />
      </g>
    </svg>
  );
}

export function HotelRoomSceneSvg({
  roomId,
  className = 'w-full h-auto',
}: {
  roomId: HotelRoomId;
  className?: string;
}) {
  switch (roomId) {
    case 'piscina':
      return <RoomPiscinaSvg className={className} />;
    case 'descanso':
      return <RoomDescansoSvg className={className} />;
    case 'academia':
      return <RoomAcademiaSvg className={className} />;
    case 'estudos':
      return <RoomEstudosSvg className={className} />;
    case 'enfermaria':
      return <RoomEnfermariaSvg className={className} />;
  }
}
