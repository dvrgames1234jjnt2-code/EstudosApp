'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BookOpen, ChevronLeft, ChevronRight, Repeat, Search, X } from 'lucide-react';
import {
  getDisciplineColorMeta,
  type StudyBookCoverStyle,
  type StudyDiscipline,
} from '@/types/studyPlanner';

interface StudyDesk3DCarouselProps {
  disciplines: StudyDiscipline[];
  selectedDisciplineId: string | null;
  onSelectDiscipline: (disciplineId: string) => void;
  cycleCurrentDisciplineId?: string | null;
  rightPanel?: React.ReactNode;
  emptyStateActions?: React.ReactNode;
}

/** Distância circular COM sinal entre o índice i e o centro c (range -len/2 .. +len/2). */
function circularSignedDist(i: number, c: number, len: number): number {
  let d = (((i - c) % len) + len) % len;
  if (d > len / 2) d -= len;
  return d;
}

function createWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#5c3c28';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 180; i++) {
      const y = (i / 180) * 512;
      const alpha = 0.04 + (i % 5) * 0.014;
      ctx.strokeStyle = i % 2 === 0 ? `rgba(28, 16, 8, ${alpha})` : `rgba(130, 88, 58, ${alpha})`;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + ((i % 7) - 3) * 2, 340, y - ((i % 5) - 2) * 2, 512, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawCoverTextOverlay(
  ctx: CanvasRenderingContext2D,
  title: string,
  code: string | undefined,
  coverStyle: StudyBookCoverStyle | undefined,
  hasImage: boolean
) {
  if (hasImage) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, 'rgba(10, 15, 28, 0.45)');
    grad.addColorStop(0.5, 'rgba(10, 15, 28, 0.35)');
    grad.addColorStop(1, 'rgba(10, 15, 28, 0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 384, 512);
  }

  if (coverStyle !== 'minimal') {
    ctx.strokeStyle = 'rgba(226, 194, 125, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(22, 22, 340, 468);
    ctx.strokeStyle = 'rgba(226, 194, 125, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(30, 30, 324, 452);

    // Pequeno emblema dourado no topo
    ctx.fillStyle = 'rgba(226, 194, 125, 0.82)';
    ctx.fillRect(172, 46, 40, 4);
    ctx.fillRect(178, 54, 28, 3);
  }

  if (code) {
    ctx.fillStyle = 'rgba(250, 224, 165, 0.95)';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(code.toUpperCase(), 192, 86);
  }

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 8;
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';

  const words = title.split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';
  for (const w of words) {
    const test = currentLine ? `${currentLine} ${w}` : w;
    if (ctx.measureText(test).width > 274 && currentLine) {
      lines.push(currentLine);
      currentLine = w;
    } else {
      currentLine = test;
    }
  }
  if (currentLine) lines.push(currentLine);
  const visibleLines = lines.slice(0, 3);
  const startY = (hasImage ? 330 : 195) - ((visibleLines.length - 1) * 34) / 2;
  visibleLines.forEach((line, idx) => {
    ctx.fillText(line, 192, startY + idx * 36);
  });

  // Ilustração/ícone dourado discreto abaixo do título
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  if (!hasImage && coverStyle !== 'minimal') {
    const lower = title.toLowerCase();
    ctx.strokeStyle = 'rgba(226, 194, 125, 0.78)';
    ctx.fillStyle = 'rgba(226, 194, 125, 0.78)';
    ctx.lineWidth = 2.5;
    const cy = 345;
    if (lower.includes('matem') || lower.includes('estat')) {
      ctx.font = '600 26px Georgia, serif';
      ctx.fillText('√x   Σ   π', 192, cy - 10);
      ctx.beginPath();
      ctx.moveTo(132, cy + 45);
      ctx.quadraticCurveTo(192, cy + 5, 252, cy + 20);
      ctx.stroke();
    } else if (lower.includes('inform') || /\bti\b/.test(lower) || lower.includes('comput')) {
      ctx.strokeRect(150, cy - 26, 84, 56);
      ctx.font = '700 24px monospace';
      ctx.fillText('</>', 192, cy + 10);
    } else if (lower.includes('banc') || lower.includes('econ') || lower.includes('finan')) {
      ctx.beginPath();
      ctx.moveTo(142, cy - 8);
      ctx.lineTo(192, cy - 36);
      ctx.lineTo(242, cy - 8);
      ctx.closePath();
      ctx.stroke();
      for (const px of [154, 178, 206, 230]) {
        ctx.fillRect(px - 4, cy - 4, 8, 38);
      }
      ctx.fillRect(138, cy + 36, 108, 6);
    } else if (lower.includes('direit') || lower.includes('legis')) {
      ctx.beginPath();
      ctx.moveTo(192, cy - 32);
      ctx.lineTo(192, cy + 36);
      ctx.moveTo(148, cy - 16);
      ctx.lineTo(236, cy - 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(154, cy + 8, 14, 0, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(230, cy + 8, 14, 0, Math.PI);
      ctx.stroke();
    } else {
      // Livro aberto clássico (Português e demais matérias)
      ctx.beginPath();
      ctx.moveTo(142, cy - 20);
      ctx.quadraticCurveTo(167, cy - 28, 192, cy - 14);
      ctx.quadraticCurveTo(217, cy - 28, 242, cy - 20);
      ctx.lineTo(242, cy + 28);
      ctx.quadraticCurveTo(217, cy + 20, 192, cy + 32);
      ctx.quadraticCurveTo(167, cy + 20, 142, cy + 28);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(192, cy - 14);
      ctx.lineTo(192, cy + 32);
      ctx.stroke();
    }
  }

  ctx.fillStyle = 'rgba(226, 194, 125, 0.55)';
  ctx.fillRect(132, hasImage ? 428 : 422, 120, 2);
}

function createBookCoverTexture(
  title: string,
  code: string | undefined,
  baseHex: string,
  coverStyle: StudyBookCoverStyle | undefined,
  coverImageUrl?: string,
  hideCoverTitle?: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 384, 512);

    if (coverStyle === 'linen') {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 512; i += 6) {
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(384, i);
        ctx.stroke();
      }
    } else if (coverStyle === 'leather') {
      const grad = ctx.createRadialGradient(192, 240, 40, 192, 256, 300);
      grad.addColorStop(0, 'rgba(255,255,255,0.12)');
      grad.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 384, 512);
    }

    if (!hideCoverTitle) {
      drawCoverTextOverlay(ctx, title, code, coverStyle, false);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  if (coverImageUrl && ctx) {
    const img = new Image();
    if (!coverImageUrl.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const scale = Math.max(384 / img.width, 512 / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (384 - dw) / 2;
      const dy = (512 - dh) / 2;
      ctx.clearRect(0, 0, 384, 512);
      ctx.drawImage(img, dx, dy, dw, dh);
      if (!hideCoverTitle) {
        drawCoverTextOverlay(ctx, title, code, coverStyle, true);
      }
      tex.needsUpdate = true;
    };
    // Em caso de erro (CORS/404) mantém a capa de cor sólida já desenhada.
    img.onerror = () => {};
    img.src = coverImageUrl;
  }

  return tex;
}

export default function StudyDesk3DCarousel({
  disciplines,
  selectedDisciplineId,
  onSelectDiscipline,
  cycleCurrentDisciplineId,
  rightPanel,
  emptyStateActions,
}: StudyDesk3DCarouselProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const selectedIndex = useMemo(() => {
    if (disciplines.length === 0) return 0;
    const idx = disciplines.findIndex((d) => d.id === selectedDisciplineId);
    return idx >= 0 ? idx : 0;
  }, [disciplines, selectedDisciplineId]);

  const selectedDiscipline = disciplines[selectedIndex] ?? null;

  const targetIndexRef = useRef(selectedIndex);
  const unwrappedTargetRef = useRef(selectedIndex);
  const currentFloatIndexRef = useRef(selectedIndex);
  const prevLenRef = useRef(disciplines.length);
  const disciplinesRef = useRef(disciplines);
  const onSelectRef = useRef(onSelectDiscipline);
  const syncBooksRef = useRef<(() => void) | null>(null);

  // Alvo "desenrolado": gira sempre pelo caminho mais curto.
  // Se o tamanho da lista mudou, reseta tudo para evitar delta errado.
  useEffect(() => {
    const len = disciplines.length;

    if (prevLenRef.current !== len) {
      prevLenRef.current = len;
      unwrappedTargetRef.current = selectedIndex;
      currentFloatIndexRef.current = selectedIndex;
      targetIndexRef.current = selectedIndex;
      return;
    }

    const prev = targetIndexRef.current;
    if (len > 1) {
      let delta = selectedIndex - prev;
      const half = len / 2;
      while (delta > half) delta -= len;
      while (delta < -half) delta += len;
      unwrappedTargetRef.current += delta;
    } else {
      unwrappedTargetRef.current = selectedIndex;
      currentFloatIndexRef.current = selectedIndex;
    }
    targetIndexRef.current = selectedIndex;
  }, [selectedIndex, disciplines.length]);

  // Sincroniza os livros da cena apenas quando a lista muda (não a cada frame).
  useEffect(() => {
    disciplinesRef.current = disciplines;
    syncBooksRef.current?.();
  }, [disciplines]);

  useEffect(() => {
    onSelectRef.current = onSelectDiscipline;
  }, [onSelectDiscipline]);

  // Navegação por teclado (setas esquerda/direita)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const list = disciplinesRef.current;
      if (list.length === 0) return;
      const len = list.length;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (targetIndexRef.current - 1 + len) % len;
        onSelectRef.current(list[prevIdx].id);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (targetIndexRef.current + 1) % len;
        onSelectRef.current(list[nextIdx].id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cena Three.js: bancada iluminada + carrossel giratório
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1322');
    scene.fog = new THREE.FogExp2('#0c1322', 0.04);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
    camera.position.set(0, 1.52, 4.15);
    camera.lookAt(0, 0.7, -0.75);

    // Probe de software WebGL para evitar travamento em dispositivos sem GPU
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      const gpuStr = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      isSoftwareGl = /SwiftShader|llvmpipe|Software Rasterizer/i.test(gpuStr);
      // Libera o contexto do probe imediatamente (evita "Too many WebGL contexts")
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      isSoftwareGl = false;
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.35;
    pmremGenerator.dispose();
    roomEnv.dispose();

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Iluminação quente de mesa de estudos com contraste elegante
    const ambient = new THREE.AmbientLight('#dbeafe', 0.36);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight('#f8fafc', '#3b2416', 1.1);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff2dc', 2.3);
    keyLight.position.set(2.2, 4.6, 4.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -5.5;
    keyLight.shadow.camera.right = 5.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 1.0);
    fillLight.position.set(-3.2, 2.6, 4.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#fde68a', 0.72);
    rimLight.position.set(0.5, 3.2, -3.8);
    scene.add(rimLight);

    // Mesa de madeira ampla sem vãos laterais nem no fundo
    const woodTex = createWoodTexture();
    woodTex.anisotropy = maxAniso;
    const deskGeo = new THREE.BoxGeometry(24, 0.24, 13);
    const deskMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.4,
      metalness: 0.06,
    });
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.position.set(0, -0.12, -1.8);
    desk.receiveShadow = true;
    scene.add(desk);

    // Parede atrás, recuada para nunca atravessar o prato giratório
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#0e172a',
      roughness: 0.92,
      metalness: 0.02,
    });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(24, 8, 0.2), wallMat);
    backWall.position.set(0, 3.2, -5.4);
    backWall.receiveShadow = true;
    scene.add(backWall);

    // ── LUMINÁRIA ARTICULADA DE MESA (ESQUERDA, FORA DO PRATO) ──
    const lampGroup = new THREE.Group();
    lampGroup.position.set(-3.22, 0, -0.35);
    scene.add(lampGroup);

    const lampDarkMetal = new THREE.MeshStandardMaterial({
      color: '#1e2430',
      roughness: 0.35,
      metalness: 0.75,
    });
    const lampBrassMat = new THREE.MeshStandardMaterial({
      color: '#d4b46a',
      roughness: 0.28,
      metalness: 0.8,
    });
    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.05, 32),
      lampDarkMetal
    );
    lampBase.position.y = 0.025;
    lampBase.castShadow = true;
    lampGroup.add(lampBase);

    const lowerArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.028, 0.68, 16),
      lampDarkMetal
    );
    lowerArm.position.set(-0.06, 0.37, 0);
    lowerArm.rotation.z = 0.18;
    lowerArm.castShadow = true;
    lampGroup.add(lowerArm);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 16), lampBrassMat);
    elbowJoint.position.set(-0.12, 0.7, 0);
    lampGroup.add(elbowJoint);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.56, 16),
      lampBrassMat
    );
    upperArm.position.set(0.05, 0.91, 0);
    upperArm.rotation.z = -0.68;
    upperArm.castShadow = true;
    lampGroup.add(upperArm);

    const shadeGroup = new THREE.Group();
    shadeGroup.position.set(0.24, 1.1, 0);
    shadeGroup.rotation.z = -0.65;
    lampGroup.add(shadeGroup);

    const lampShadeMat = new THREE.MeshStandardMaterial({
      color: '#1e2430',
      roughness: 0.4,
      metalness: 0.7,
      side: THREE.DoubleSide,
    });
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.32, 32, 1, true),
      lampShadeMat
    );
    lampShade.castShadow = true;
    shadeGroup.add(lampShade);

    const bulbMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    bulbMesh.position.y = -0.06;
    shadeGroup.add(bulbMesh);

    const lampWarmLight = new THREE.PointLight('#ffcf87', 9.0, 7.5, 1.3);
    lampWarmLight.position.set(0.35, 0.92, 0.16);
    lampGroup.add(lampWarmLight);

    // ── CANECA DE CAFÉ DISCRETA À DIREITA (FORA DO PRATO) ──
    const mugGroup = new THREE.Group();
    mugGroup.position.set(2.98, 0, 0.28);
    scene.add(mugGroup);

    const coasterMat = new THREE.MeshStandardMaterial({ color: '#2e1d12', roughness: 0.8 });
    const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.018, 28), coasterMat);
    coaster.position.y = 0.009;
    coaster.receiveShadow = true;
    mugGroup.add(coaster);

    const ceramicMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.25,
      metalness: 0.05,
    });
    const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.115, 0.25, 32), ceramicMat);
    mugBody.position.y = 0.14;
    mugBody.castShadow = true;
    mugBody.receiveShadow = true;
    mugGroup.add(mugBody);

    const mugHandle = new THREE.Mesh(
      new THREE.TorusGeometry(0.07, 0.018, 12, 24, Math.PI),
      ceramicMat
    );
    mugHandle.rotation.z = -Math.PI / 2;
    mugHandle.position.set(0.12, 0.14, 0);
    mugHandle.castShadow = true;
    mugGroup.add(mugHandle);

    const coffeeSurface = new THREE.Mesh(
      new THREE.CircleGeometry(0.112, 28),
      new THREE.MeshStandardMaterial({ color: '#2b160a', roughness: 0.15, metalness: 0.05 })
    );
    coffeeSurface.rotation.x = -Math.PI / 2;
    coffeeSurface.position.y = 0.266;
    mugGroup.add(coffeeSurface);

    // ── VASOS DE PLANTAS AO FUNDO ──
    const potMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55 });
    const soilMat = new THREE.MeshStandardMaterial({ color: '#2e1d12', roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.55 });
    const plantConfigs: { pos: [number, number, number]; scale: number }[] = [
      { pos: [-3.38, 0, -2.35], scale: 0.95 },
      { pos: [3.38, 0, -2.35], scale: 1.15 },
    ];
    for (const cfg of plantConfigs) {
      const plant = new THREE.Group();
      plant.position.set(...cfg.pos);
      plant.scale.setScalar(cfg.scale);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.34, 24), potMat);
      pot.position.y = 0.17;
      pot.castShadow = true;
      pot.receiveShadow = true;
      plant.add(pot);

      const soil = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), soilMat);
      soil.rotation.x = -Math.PI / 2;
      soil.position.y = 0.341;
      plant.add(soil);

      const leafOffsets: [number, number, number, number][] = [
        [0, 0.54, 0, 0.2],
        [-0.14, 0.48, 0.09, 0.16],
        [0.15, 0.5, -0.07, 0.17],
        [0.05, 0.62, 0.12, 0.15],
        [-0.1, 0.58, -0.11, 0.16],
      ];
      for (const [lx, ly, lz, r] of leafOffsets) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), leafMat);
        leaf.position.set(lx, ly, lz);
        leaf.scale.set(1.15, 0.72, 1.15);
        leaf.castShadow = true;
        plant.add(leaf);
      }
      scene.add(plant);
    }

    // ── PRATO GIRATÓRIO LARGO E BAIXO ──
    const CAROUSEL_CENTER_Z = -1.85;
    const CAROUSEL_RADIUS = 1.55;

    const turntableBaseGroup = new THREE.Group();
    turntableBaseGroup.position.set(0, 0, CAROUSEL_CENTER_Z);
    scene.add(turntableBaseGroup);

    const pedestalMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.42,
      metalness: 0.32,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#d4b46a',
      roughness: 0.3,
      metalness: 0.78,
    });

    const fixedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.72, 0.03, 48),
      pedestalMat
    );
    fixedBase.position.y = 0.015;
    fixedBase.receiveShadow = true;
    turntableBaseGroup.add(fixedBase);

    const rotatingWheel = new THREE.Group();
    rotatingWheel.position.y = 0.03;
    turntableBaseGroup.add(rotatingWheel);

    const platterMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      color: '#d9b592',
      roughness: 0.38,
      metalness: 0.06,
    });
    const platter = new THREE.Mesh(
      new THREE.CylinderGeometry(CAROUSEL_RADIUS + 0.25, CAROUSEL_RADIUS + 0.3, 0.06, 64),
      platterMat
    );
    platter.position.y = 0.03;
    platter.receiveShadow = true;
    platter.castShadow = true;
    rotatingWheel.add(platter);

    const brassRim = new THREE.Mesh(
      new THREE.TorusGeometry(CAROUSEL_RADIUS + 0.26, 0.016, 12, 64),
      brassMat
    );
    brassRim.rotation.x = Math.PI / 2;
    brassRim.position.y = 0.06;
    rotatingWheel.add(brassRim);

    const spokeGeo = new THREE.BoxGeometry(0.02, 0.01, CAROUSEL_RADIUS * 2 + 0.4);
    for (let s = 0; s < 6; s++) {
      const spoke = new THREE.Mesh(spokeGeo, brassMat);
      spoke.position.y = 0.062;
      spoke.rotation.y = (s * Math.PI) / 6;
      rotatingWheel.add(spoke);
    }

    // ── LIVROS ──
    // booksGroup fica no mesmo centro do prato; cada livro é posicionado
    // pelo ângulo RELATIVO ao livro central (não pelo índice absoluto).
    const booksGroup = new THREE.Group();
    booksGroup.position.set(0, 0.06, CAROUSEL_CENTER_Z);
    scene.add(booksGroup);

    const pagesMat = new THREE.MeshStandardMaterial({ color: '#f8f5ec', roughness: 0.85 });

    type BookEntry = {
      group: THREE.Group;
      coverMat: THREE.MeshStandardMaterial;
      geometries: THREE.BufferGeometry[];
    };
    const bookEntries = new Map<string, BookEntry>();
    const coverTextures = new Map<string, { key: string; tex: THREE.CanvasTexture }>();
    let orderedBooks: THREE.Group[] = [];

    const disposeBook = (entry: BookEntry) => {
      booksGroup.remove(entry.group);
      entry.geometries.forEach((g) => g.dispose());
      entry.coverMat.dispose();
    };

    const syncBooks = () => {
      const list = disciplinesRef.current;
      const activeIds = new Set<string>();
      const nextOrdered: THREE.Group[] = [];

      list.forEach((disc, index) => {
        activeIds.add(disc.id);

        const colorMeta = getDisciplineColorMeta(disc.color);
        const texKey = `${disc.name}_${disc.code ?? ''}_${disc.color}_${disc.coverStyle ?? 'classic'}_${disc.coverImageUrl ?? ''}_${disc.hideCoverTitle ? '1' : '0'}`;

        let texEntry = coverTextures.get(disc.id);
        if (!texEntry || texEntry.key !== texKey) {
          texEntry?.tex.dispose();
          const tex = createBookCoverTexture(
            disc.name,
            disc.code,
            colorMeta.hex,
            disc.coverStyle,
            disc.coverImageUrl,
            disc.hideCoverTitle
          );
          tex.anisotropy = maxAniso;
          texEntry = { key: texKey, tex };
          coverTextures.set(disc.id, texEntry);
        }

        let entry = bookEntries.get(disc.id);
        if (!entry) {
          const group = new THREE.Group();
          const thickness = 0.16 + (index % 4) * 0.022;
          const bookHeight = 1.24 + (index % 3) * 0.035;
          const bookWidth = 0.86;

          const coverMat = new THREE.MeshStandardMaterial({
            map: texEntry.tex,
            roughness: disc.coverStyle === 'leather' ? 0.38 : 0.45,
            metalness: 0.05,
          });

          const coverGeo = new THREE.BoxGeometry(bookWidth, bookHeight, 0.022);
          const spineGeo = new THREE.BoxGeometry(0.032, bookHeight, thickness + 0.022);
          const pagesGeo = new THREE.BoxGeometry(
            bookWidth - 0.04,
            bookHeight - 0.05,
            thickness - 0.024
          );

          const frontCover = new THREE.Mesh(coverGeo, coverMat);
          frontCover.position.z = thickness / 2;
          frontCover.castShadow = true;
          frontCover.receiveShadow = true;
          group.add(frontCover);

          const backCover = new THREE.Mesh(coverGeo, coverMat);
          backCover.position.z = -thickness / 2;
          backCover.castShadow = true;
          backCover.receiveShadow = true;
          group.add(backCover);

          const spine = new THREE.Mesh(spineGeo, coverMat);
          spine.position.x = -bookWidth / 2 + 0.004;
          spine.castShadow = true;
          spine.receiveShadow = true;
          group.add(spine);

          const pages = new THREE.Mesh(pagesGeo, pagesMat);
          pages.position.x = 0.01;
          pages.castShadow = true;
          group.add(pages);

          entry = { group, coverMat, geometries: [coverGeo, spineGeo, pagesGeo] };
          bookEntries.set(disc.id, entry);
          booksGroup.add(group);
        } else if (entry.coverMat.map !== texEntry.tex) {
          entry.coverMat.map = texEntry.tex;
          entry.coverMat.needsUpdate = true;
        }

        entry.group.userData = { disciplineId: disc.id, index };
        nextOrdered.push(entry.group);
      });

      // Remove (e libera) livros de disciplinas que saíram da lista
      for (const [id, entry] of [...bookEntries]) {
        if (!activeIds.has(id)) {
          disposeBook(entry);
          bookEntries.delete(id);
        }
      }
      for (const [id, texEntry] of [...coverTextures]) {
        if (!activeIds.has(id)) {
          texEntry.tex.dispose();
          coverTextures.delete(id);
        }
      }

      orderedBooks = nextOrdered;
    };

    syncBooksRef.current = syncBooks;
    syncBooks();

    // ── INTERAÇÃO (arrastar / clicar) ──
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let isDragging = false;
    let dragStartX = 0;
    let dragMoved = false;

    const dom = renderer.domElement;
    dom.style.touchAction = 'pan-y';

    const handlePointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      if (Math.abs(dx) > 10) dragMoved = true;
      const list = disciplinesRef.current;
      if (Math.abs(dx) > 46 && list.length > 0) {
        const len = list.length;
        const step = dx > 0 ? -1 : 1;
        const nextIdx = (targetIndexRef.current + step + len) % len;
        if (nextIdx !== targetIndexRef.current) {
          onSelectRef.current(list[nextIdx].id);
        }
        dragStartX = e.clientX;
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      if (dragMoved) return;

      const rect = dom.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(booksGroup.children, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData?.disciplineId) {
          obj = obj.parent;
        }
        if (obj?.userData?.disciplineId) {
          onSelectRef.current(String(obj.userData.disciplineId));
        }
      }
    };

    // Gesto cancelado pelo navegador: encerra o drag sem disparar clique
    const handlePointerCancel = () => {
      isDragging = false;
      dragMoved = true;
    };

    dom.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    // Redimensionamento acompanha o container (não só a janela)
    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ── LOOP DE ANIMAÇÃO ──
    let rafId = 0;
    let contextLost = false;

    const animate = () => {
      if (contextLost) return;
      rafId = requestAnimationFrame(animate);

      const target = unwrappedTargetRef.current;
      currentFloatIndexRef.current += (target - currentFloatIndexRef.current) * 0.12;
      const centerFloat = currentFloatIndexRef.current;

      const len = orderedBooks.length;
      const ANGLE_STEP = len > 0 ? (Math.PI * 2) / len : 0;

      rotatingWheel.rotation.y = -centerFloat * ANGLE_STEP;

      for (let i = 0; i < len; i++) {
        const book = orderedBooks[i];

        // Distância circular com sinal: 0 = livro na frente do prato
        const signed = circularSignedDist(i, centerFloat, len);
        const dist = Math.abs(signed);
        const angle = signed * ANGLE_STEP;

        // 1 quando está na frente, caindo suavemente para 0 ao se afastar
        const front = Math.max(0, 1 - dist);

        book.position.x = Math.sin(angle) * CAROUSEL_RADIUS;
        book.position.z = Math.cos(angle) * CAROUSEL_RADIUS + 0.12 * front;
        book.position.y = 0.68 + 0.06 * front;

        // Capa apontando para fora do prato
        book.rotation.y = angle;

        const baseScale = Math.max(0.8, 1 - (dist / len) * 0.4);
        book.scale.setScalar(baseScale + (1.18 - baseScale) * front);
      }

      renderer.render(scene, camera);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
    };
    const handleContextRestored = () => {
      contextLost = false;
      animate();
    };
    dom.addEventListener('webglcontextlost', handleContextLost);
    dom.addEventListener('webglcontextrestored', handleContextRestored);

    animate();

    return () => {
      syncBooksRef.current = null;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('webglcontextlost', handleContextLost);
      dom.removeEventListener('webglcontextrestored', handleContextRestored);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);

      bookEntries.forEach(disposeBook);
      bookEntries.clear();
      coverTextures.forEach((t) => t.tex.dispose());
      coverTextures.clear();

      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const stdMat = m as THREE.MeshStandardMaterial;
          if (stdMat.map) stdMat.map.dispose();
          m.dispose();
        }
      });
      woodTex.dispose();
      envRT.dispose();
      renderer.dispose();
      // Sem isso o navegador mantém o contexto vivo (Strict Mode / navegação → tela preta)
      renderer.forceContextLoss();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  const filteredNavList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return disciplines;
    return disciplines.filter(
      (d) => d.name.toLowerCase().includes(q) || (d.code && d.code.toLowerCase().includes(q))
    );
  }, [disciplines, searchQuery]);

  const goPrev = () => {
    if (disciplines.length === 0) return;
    const prevIdx = (selectedIndex - 1 + disciplines.length) % disciplines.length;
    onSelectDiscipline(disciplines[prevIdx].id);
  };

  const goNext = () => {
    if (disciplines.length === 0) return;
    const nextIdx = (selectedIndex + 1) % disciplines.length;
    onSelectDiscipline(disciplines[nextIdx].id);
  };

  const totalStr = String(disciplines.length).padStart(2, '0');
  const currentStr = disciplines.length > 0 ? String(selectedIndex + 1).padStart(2, '0') : '00';
  const isCycleActiveBook =
    Boolean(cycleCurrentDisciplineId) && selectedDiscipline?.id === cycleCurrentDisciplineId;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      {/* ── BANCADA COM CARROSSEL GIRATÓRIO (7 COLUNAS) ── */}
      <div
        className={`${
          rightPanel ? 'lg:col-span-7' : 'lg:col-span-12'
        } relative rounded-2xl overflow-hidden border border-white/[0.08] border-b-2 shadow-[0_14px_40px_-20px_rgba(0,0,0,0.85)] bg-[#162033]`}
      >
        <div
          ref={containerRef}
          style={{ touchAction: 'pan-y' }}
          className="w-full h-[430px] sm:h-[500px] cursor-grab active:cursor-grabbing select-none"
        />

        {/* Filtro de matéria no canto superior esquerdo */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5 z-20">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-light inline-flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors ${
                searchOpen
                  ? 'bg-blue-600 border-blue-400/60 text-white'
                  : 'bg-[#0a101d] hover:bg-[#162033] border-white/[0.18] text-slate-200'
              }`}
            >
              <Search size={12} />
              <span>Filtrar matéria</span>
            </button>
            {isCycleActiveBook && (
              <span className="px-2.5 py-1.5 rounded-xl border bg-[#07261f] border-emerald-400/40 text-[11px] font-light text-emerald-200 inline-flex items-center gap-1 shadow-md">
                <Repeat size={11} />
                Atual do ciclo
              </span>
            )}
          </div>

          {searchOpen && (
            <div className="pointer-events-auto w-64 rounded-xl bg-[#0c1322] border border-white/[0.16] p-2 shadow-2xl space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Search size={12} className="text-slate-400 shrink-0 ml-1" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar matéria..."
                  autoFocus
                  className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none py-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="p-1 text-slate-400 hover:text-white"
                  aria-label="Fechar busca"
                >
                  <X size={12} />
                </button>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-0.5 pr-0.5">
                {filteredNavList.length === 0 ? (
                  <p className="text-[11px] text-slate-500 px-2 py-2">Nenhuma matéria.</p>
                ) : (
                  filteredNavList.map((d) => {
                    const cMeta = getDisciplineColorMeta(d.color);
                    const isSel = d.id === selectedDiscipline?.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          onSelectDiscipline(d.id);
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 ${
                          isSel ? 'bg-blue-600/30 text-white' : 'text-slate-200 hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${cMeta.dotCls}`} />
                          <span className="truncate">{d.name}</span>
                        </span>
                        {d.code && (
                          <span className="text-[10px] font-mono text-amber-300/80 shrink-0">
                            {d.code}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Estado vazio centralizado sobre o prato giratório */}
        {disciplines.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-4">
            <div className="pointer-events-auto max-w-md w-full rounded-2xl bg-[#090f1d]/95 border border-white/[0.15] px-5 py-4 text-center space-y-3 shadow-2xl">
              <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300 mx-auto">
                <BookOpen size={17} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-medium text-white">Nenhuma matéria na bancada</h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Cadastre uma disciplina acima ou importe as matérias do banco de questões para
                  montar os livros.
                </p>
              </div>
              {emptyStateActions}
            </div>
          </div>
        )}

        {/* Setas laterais centralizadas na bancada */}
        {disciplines.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Disciplina anterior"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl bg-[#0a101d] hover:bg-[#1a2438] border border-white/[0.18] text-white flex items-center justify-center shadow-lg transition-colors"
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Próxima disciplina"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl bg-[#0a101d] hover:bg-[#1a2438] border border-white/[0.18] text-white flex items-center justify-center shadow-lg transition-colors"
            >
              <ChevronRight size={17} />
            </button>
          </>
        )}

        {/* Indicador inferior */}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-center z-20">
          <div className="pointer-events-auto inline-flex items-center gap-3 px-3.5 py-1.5 rounded-xl bg-[#090f1d] border border-white/[0.18] shadow-lg">
            <button
              type="button"
              onClick={goPrev}
              disabled={disciplines.length === 0}
              className="text-slate-300 hover:text-white disabled:opacity-30"
              aria-label="Anterior"
            >
              <ChevronLeft size={13} />
            </button>
            <span className="text-xs font-mono font-light text-white tracking-[0.14em] tabular-nums">
              {currentStr} de {totalStr}
            </span>
            <button
              type="button"
              onClick={goNext}
              disabled={disciplines.length === 0}
              className="text-slate-300 hover:text-white disabled:opacity-30"
              aria-label="Próxima"
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* ── PAINEL À DIREITA (DESEMPENHO COMPARATIVO) ── */}
      {rightPanel && <div className="lg:col-span-5 flex flex-col">{rightPanel}</div>}
    </div>
  );
}