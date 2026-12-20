'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sparkles } from 'lucide-react';

export interface StudyGameCompanion3DProps {
  /** 'idle' = Visão geral/workspace, 'focus' = Cronômetro ativo, 'celebrate' = Atividade salva/concluída */
  mode?: 'idle' | 'focus' | 'celebrate';
  /** 0..100 */
  progressPct: number;
  /** Incrementar para disparar explosão 3D de conquista + pulo alegre */
  celebrateTrigger?: number;
  /** Cores hex das disciplinas ativas no plano (até 8 gemas orbitando) */
  disciplineColors?: string[];
  level: number;
  xpPct: number;
  rankTitle: string;
  streakDays?: number;
  className?: string;
}

const CHEER_MESSAGES = [
  'Cada bloco conta. Continue firme!',
  'Foco limpo vale ouro!',
  'Progresso registrado com sucesso!',
  'Constância vence intensidade!',
  'Mais perto da aprovação!',
];

export default function StudyGameCompanion3D({
  mode = 'idle',
  progressPct,
  celebrateTrigger = 0,
  disciplineColors = ['#60a5fa', '#34d399', '#fbbf24', '#a78bfa'],
  level,
  xpPct,
  rankTitle,
  streakDays = 0,
  className = '',
}: StudyGameCompanion3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef(mode);
  const progressRef = useRef(progressPct);
  const celebrateImpulseRef = useRef(0);
  const colorsRef = useRef(disciplineColors);
  const [cheerIdx, setCheerIdx] = useState(0);
  const [showCheer, setShowCheer] = useState(false);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    progressRef.current = Math.max(0, Math.min(100, progressPct));
  }, [progressPct]);

  useEffect(() => {
    colorsRef.current = disciplineColors;
  }, [disciplineColors]);

  useEffect(() => {
    if (celebrateTrigger <= 0) return;
    celebrateImpulseRef.current = 1.0;
    const showTimer = window.setTimeout(() => {
      setCheerIdx((prev) => (prev + 1) % CHEER_MESSAGES.length);
      setShowCheer(true);
    }, 0);
    const hideTimer = window.setTimeout(() => setShowCheer(false), 3200);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [celebrateTrigger]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const width = Math.max(200, container.clientWidth || 320);
    const height = Math.max(170, container.clientHeight || 210);

    let isSoftwareGl = false;
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      const gpuStr = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      isSoftwareGl = /SwiftShader|llvmpipe|Software Rasterizer/i.test(gpuStr);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      isSoftwareGl = false;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#13161c');

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0.15, 1.55, 4.35);
    camera.lookAt(0.1, 0.68, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.48;
    pmrem.dispose();
    roomEnv.dispose();

    // 3-point matte lighting rig
    const hemi = new THREE.HemisphereLight('#dbeafe', '#1e222b', 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff3db', 2.1);
    keyLight.position.set(2.6, 4.4, 3.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#7dd3fc', 1.1);
    rimLight.position.set(-2.8, 2.2, -2.5);
    scene.add(rimLight);

    // Pedestal Stage (grounded at y = 0)
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const baseMat = new THREE.MeshStandardMaterial({
      color: '#1e232d',
      roughness: 0.55,
      metalness: 0.28,
    });
    const trimGoldMat = new THREE.MeshStandardMaterial({
      color: '#d4b46a',
      roughness: 0.3,
      metalness: 0.78,
    });
    const innerPadMat = new THREE.MeshStandardMaterial({
      color: '#252b38',
      roughness: 0.7,
      metalness: 0.12,
    });

    const hexBase = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.48, 0.16, 6), baseMat);
    hexBase.position.y = 0.08;
    hexBase.receiveShadow = true;
    stageGroup.add(hexBase);

    const innerDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.18, 0.05, 36), innerPadMat);
    innerDisc.position.y = 0.185;
    innerDisc.receiveShadow = true;
    stageGroup.add(innerDisc);

    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.022, 10, 48), trimGoldMat);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.21;
    stageGroup.add(rimRing);

    // ── MASCOTE PINGUIM ESTUDIOSO (Centro-esquerda) ──
    const penguinGroup = new THREE.Group();
    penguinGroup.position.set(-0.42, 0.21, 0.14);
    penguinGroup.rotation.y = 0.28;
    stageGroup.add(penguinGroup);

    const penguinBodyMat = new THREE.MeshStandardMaterial({
      color: '#232a36',
      roughness: 0.58,
      metalness: 0.08,
    });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      roughness: 0.75,
      metalness: 0.02,
    });
    const beakMat = new THREE.MeshStandardMaterial({
      color: '#e0a94d',
      roughness: 0.42,
      metalness: 0.12,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: '#0b0e14',
      roughness: 0.12,
      metalness: 0.2,
    });
    const sparkleMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const blushMat = new THREE.MeshStandardMaterial({
      color: '#e5989b',
      roughness: 0.85,
      metalness: 0.0,
    });
    const scarfMat = new THREE.MeshStandardMaterial({
      color: '#4e78a6',
      roughness: 0.68,
      metalness: 0.05,
    });

    const pBodyRoot = new THREE.Group();
    penguinGroup.add(pBodyRoot);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 20), penguinBodyMat);
    torso.scale.set(0.98, 1.15, 0.9);
    torso.position.y = 0.48;
    torso.castShadow = true;
    pBodyRoot.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 18), bellyMat);
    belly.scale.set(0.92, 1.04, 0.55);
    belly.position.set(0, 0.44, 0.21);
    pBodyRoot.add(belly);

    const pHead = new THREE.Group();
    pHead.position.set(0, 0.96, 0.02);
    pBodyRoot.add(pHead);

    const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.31, 24, 20), penguinBodyMat);
    headSphere.scale.set(1.04, 0.96, 0.98);
    headSphere.castShadow = true;
    pHead.add(headSphere);

    const facePatch = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 18), bellyMat);
    facePatch.scale.set(1.02, 0.86, 0.52);
    facePatch.position.set(0, -0.02, 0.18);
    pHead.add(facePatch);

    // Eyes (scaled on blink)
    const leftEyeGroup = new THREE.Group();
    leftEyeGroup.position.set(-0.1, 0.03, 0.27);
    const rightEyeGroup = new THREE.Group();
    rightEyeGroup.position.set(0.1, 0.03, 0.27);
    pHead.add(leftEyeGroup, rightEyeGroup);

    const eyeGeo = new THREE.SphereGeometry(0.042, 14, 14);
    const shineGeo = new THREE.SphereGeometry(0.014, 8, 8);
    for (const eg of [leftEyeGroup, rightEyeGroup]) {
      const pupil = new THREE.Mesh(eyeGeo, eyeMat);
      eg.add(pupil);
      const shine = new THREE.Mesh(shineGeo, sparkleMat);
      shine.position.set(-0.014, 0.016, 0.034);
      eg.add(shine);
    }

    const cheekGeo = new THREE.SphereGeometry(0.044, 10, 10);
    const cheekL = new THREE.Mesh(cheekGeo, blushMat);
    cheekL.scale.set(1.2, 0.72, 0.5);
    cheekL.position.set(-0.17, -0.04, 0.23);
    const cheekR = cheekL.clone();
    cheekR.position.x = 0.17;
    pHead.add(cheekL, cheekR);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.13, 14), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.03, 0.34);
    pHead.add(beak);

    // Cute scholar cap
    const capGroup = new THREE.Group();
    capGroup.position.set(0, 0.26, -0.01);
    capGroup.rotation.z = -0.08;
    pHead.add(capGroup);

    const capBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.08, 16), penguinBodyMat);
    capGroup.add(capBase);
    const capBoard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.36), penguinBodyMat);
    capBoard.position.y = 0.05;
    capBoard.rotation.y = Math.PI / 4;
    capGroup.add(capBoard);
    const capPin = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), trimGoldMat);
    capPin.position.y = 0.068;
    capGroup.add(capPin);

    // Scarf collar
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.052, 10, 24), scarfMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 0.74, 0.02);
    pBodyRoot.add(scarf);

    // Flippers
    const flipperGeo = new THREE.SphereGeometry(0.14, 14, 14);
    flipperGeo.scale(0.45, 1.5, 0.7);
    const leftFlipper = new THREE.Mesh(flipperGeo, penguinBodyMat);
    leftFlipper.position.set(-0.42, 0.56, 0.02);
    leftFlipper.rotation.z = 0.42;
    leftFlipper.castShadow = true;

    const rightFlipper = new THREE.Mesh(flipperGeo, penguinBodyMat);
    rightFlipper.position.set(0.42, 0.56, 0.02);
    rightFlipper.rotation.z = -0.42;
    rightFlipper.castShadow = true;
    pBodyRoot.add(leftFlipper, rightFlipper);

    // Feet (grounded on top of innerDisc y = 0.21)
    const footGeo = new THREE.SphereGeometry(0.095, 12, 10);
    footGeo.scale(0.95, 0.36, 1.45);
    const leftFoot = new THREE.Mesh(footGeo, beakMat);
    leftFoot.position.set(-0.15, 0.032, 0.12);
    const rightFoot = new THREE.Mesh(footGeo, beakMat);
    rightFoot.position.set(0.15, 0.032, 0.12);
    penguinGroup.add(leftFoot, rightFoot);

    // ── CRISTAL DE MAESTRIA & ANÉIS DE PROGRESSO (Centro-direita) ──
    const shrineGroup = new THREE.Group();
    shrineGroup.position.set(0.68, 0.21, -0.08);
    stageGroup.add(shrineGroup);

    const crystalPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 0.16, 8),
      baseMat
    );
    crystalPlinth.position.y = 0.08;
    crystalPlinth.castShadow = true;
    shrineGroup.add(crystalPlinth);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#7dd3fc',
      emissive: '#38bdf8',
      emissiveIntensity: 0.32,
      roughness: 0.14,
      metalness: 0.18,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.27, 0), crystalMat);
    crystal.scale.set(0.78, 1.28, 0.78);
    crystal.position.y = 0.66;
    crystal.castShadow = true;
    shrineGroup.add(crystal);

    const orbitMat = new THREE.MeshStandardMaterial({
      color: '#d4b46a',
      roughness: 0.26,
      metalness: 0.8,
    });
    const orbitRingA = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.015, 8, 36), orbitMat);
    orbitRingA.position.y = 0.66;
    orbitRingA.rotation.x = Math.PI / 3;
    shrineGroup.add(orbitRingA);

    const orbitRingB = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.012, 8, 32), orbitMat);
    orbitRingB.position.y = 0.66;
    orbitRingB.rotation.y = Math.PI / 4;
    shrineGroup.add(orbitRingB);

    // Orbiting Discipline Gems (up to 8 reusable meshes)
    const gemsGroup = new THREE.Group();
    gemsGroup.position.y = 0.66;
    shrineGroup.add(gemsGroup);
    const gemGeo = new THREE.OctahedronGeometry(0.055, 0);
    const gemMeshes: THREE.Mesh[] = [];
    const gemMats: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 8; i++) {
      const gm = new THREE.MeshStandardMaterial({
        color: '#60a5fa',
        emissive: '#60a5fa',
        emissiveIntensity: 0.2,
        roughness: 0.2,
        metalness: 0.3,
      });
      const mesh = new THREE.Mesh(gemGeo, gm);
      mesh.visible = false;
      gemsGroup.add(mesh);
      gemMeshes.push(mesh);
      gemMats.push(gm);
    }

    // Pre-allocated Celebration Particle Pool (Zero GC inside tick)
    const PARTICLE_COUNT = 26;
    const particleGeo = new THREE.OctahedronGeometry(0.042, 0);
    const particlePalette = ['#fbbf24', '#60a5fa', '#34d399', '#f472b6'];
    const particleMats = particlePalette.map(
      (col) =>
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.35,
          roughness: 0.25,
          metalness: 0.4,
        })
    );
    const particles: {
      mesh: THREE.Mesh;
      vx: number;
      vy: number;
      vz: number;
      life: number;
      maxLife: number;
    }[] = [];

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const m = new THREE.Mesh(particleGeo, particleMats[i % particleMats.length]);
      m.visible = false;
      scene.add(m);
      particles.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1.4 });
    }

    const spawnBurst = () => {
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p = particles[i];
        const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (i % 3) * 0.2;
        const speed = 0.8 + (i % 5) * 0.28;
        p.mesh.position.set(0.15, 0.82, 0);
        p.vx = Math.cos(angle) * speed * 0.72;
        p.vy = 1.65 + (i % 4) * 0.38;
        p.vz = Math.sin(angle) * speed * 0.72;
        p.life = 0.001;
        p.maxLife = 1.15 + (i % 3) * 0.25;
        p.mesh.visible = true;
        p.mesh.scale.setScalar(1);
      }
    };

    // Pointer interaction: hover parallax + click jump
    let pointerX = 0;
    let pointerY = 0;
    let hopVelocity = 0;
    let hopY = 0;

    const dom = renderer.domElement;
    const handlePointerMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };
    const handlePointerDown = () => {
      celebrateImpulseRef.current = 1.0;
      hopVelocity = 2.6;
      setCheerIdx((prev) => (prev + 1) % CHEER_MESSAGES.length);
      setShowCheer(true);
      window.setTimeout(() => setShowCheer(false), 2600);
    };
    dom.addEventListener('pointermove', handlePointerMove);
    dom.addEventListener('pointerdown', handlePointerDown);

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

    const clock = new THREE.Clock();
    const targetColor = new THREE.Color();
    let rafId = 0;
    let elapsed = 0;
    let contextLost = false;
    let disposed = false;

    const animate = () => {
      if (contextLost || disposed) return;
      const dt = Math.min(0.05, clock.getDelta());
      if (!prefersReducedMotion) {
        elapsed += dt;
      }

      // Sync gem colors/visibility cleanly without allocations
      const cols = colorsRef.current;
      const activeGemCount = Math.min(8, Math.max(cols.length, 0));
      for (let i = 0; i < 8; i++) {
        const gm = gemMeshes[i];
        if (i < activeGemCount) {
          gm.visible = true;
          targetColor.set(cols[i] || '#60a5fa');
          gemMats[i].color.copy(targetColor);
          gemMats[i].emissive.copy(targetColor);
          const a = (i / activeGemCount) * Math.PI * 2 + elapsed * 0.7;
          const r = 0.56;
          gm.position.set(Math.cos(a) * r, Math.sin(a * 2 + i) * 0.08, Math.sin(a) * r);
          gm.rotation.y += dt * 1.4;
        } else {
          gm.visible = false;
        }
      }

      // Celebration trigger burst
      if (celebrateImpulseRef.current >= 0.95) {
        spawnBurst();
        if (hopVelocity <= 0.1) hopVelocity = 2.8;
        celebrateImpulseRef.current = 0.8;
      } else if (celebrateImpulseRef.current > 0) {
        celebrateImpulseRef.current = Math.max(0, celebrateImpulseRef.current - dt * 0.7);
      }

      // Spring hop physics for the penguin
      if (hopY > 0 || hopVelocity !== 0) {
        hopY += hopVelocity * dt;
        hopVelocity -= 9.5 * dt;
        if (hopY <= 0) {
          hopY = 0;
          hopVelocity = 0;
        }
      }
      penguinGroup.position.y = 0.21 + hopY;

      const squash = hopY > 0.02 ? 1 + Math.min(0.14, hopVelocity * 0.03) : 1 + Math.sin(elapsed * 2.4) * 0.018;
      pBodyRoot.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));

      // Penguin breathing, blinking & flipper wave
      const currentMode = modeRef.current;
      const isFocus = currentMode === 'focus';
      const blinkCycle = elapsed % 4.6;
      const eyeScaleY = blinkCycle > 4.42 ? 0.12 : 1.0;
      leftEyeGroup.scale.y = eyeScaleY;
      rightEyeGroup.scale.y = eyeScaleY;

      const waveAmp = hopY > 0.05 ? 0.65 : isFocus ? 0.1 : 0.18;
      const waveFreq = hopY > 0.05 ? 11.0 : 2.6;
      leftFlipper.rotation.z = 0.44 + Math.sin(elapsed * waveFreq) * waveAmp;
      rightFlipper.rotation.z = -0.44 - Math.sin(elapsed * waveFreq + 0.5) * waveAmp;

      // Subtle head tracking toward pointer
      const targetHeadYaw = pointerX * 0.25 + Math.sin(elapsed * 0.9) * 0.08;
      const targetHeadPitch = -pointerY * 0.12;
      const smooth = 1 - Math.exp(-6 * dt);
      pHead.rotation.y += (targetHeadYaw - pHead.rotation.y) * smooth;
      pHead.rotation.x += (targetHeadPitch - pHead.rotation.x) * smooth;

      // Crystal state styling (Focus vs Idle vs Celebrate)
      const pct = progressRef.current / 100;
      const spinSpeed = isFocus ? 1.85 : hopY > 0.02 ? 3.2 : 0.75;
      crystal.rotation.y += dt * spinSpeed;
      crystal.position.y = 0.66 + Math.sin(elapsed * 2.2) * 0.055;
      crystal.scale.setScalar(0.84 + pct * 0.22);

      if (isFocus) {
        crystalMat.color.set('#34d399');
        crystalMat.emissive.set('#10b981');
        crystalMat.emissiveIntensity = 0.45 + Math.sin(elapsed * 4) * 0.12;
      } else if (celebrateImpulseRef.current > 0.1) {
        crystalMat.color.set('#fde047');
        crystalMat.emissive.set('#f59e0b');
        crystalMat.emissiveIntensity = 0.72;
      } else {
        crystalMat.color.set('#7dd3fc');
        crystalMat.emissive.set('#38bdf8');
        crystalMat.emissiveIntensity = 0.28 + pct * 0.25;
      }

      orbitRingA.rotation.z += dt * (isFocus ? 1.2 : 0.45);
      orbitRingB.rotation.x += dt * (isFocus ? 0.95 : 0.35);

      // Update particles
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p = particles[i];
        if (!p.mesh.visible) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.mesh.visible = false;
          continue;
        }
        p.vy -= 3.8 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += dt * 4;
        p.mesh.rotation.y += dt * 5;
        const fade = Math.max(0.01, 1 - p.life / p.maxLife);
        p.mesh.scale.setScalar(fade);
      }

      // Gentle camera parallax
      camera.position.x += (0.15 + pointerX * 0.18 - camera.position.x) * (1 - Math.exp(-3.5 * dt));
      camera.position.y += (1.55 + pointerY * 0.08 - camera.position.y) * (1 - Math.exp(-3.5 * dt));
      camera.lookAt(0.1, 0.68, 0);

      renderer.render(scene, camera);

      const scheduleNext = () => {
        if (!contextLost && !disposed) {
          rafId = requestAnimationFrame(animate);
        }
      };

      if (isSoftwareGl) {
        setTimeout(scheduleNext, 33);
      } else {
        scheduleNext();
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
    };
    const handleContextRestored = () => {
      contextLost = false;
      clock.start();
      animate();
    };
    dom.addEventListener('webglcontextlost', handleContextLost);
    dom.addEventListener('webglcontextrestored', handleContextRestored);

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dom.removeEventListener('pointermove', handlePointerMove);
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('webglcontextlost', handleContextLost);
      dom.removeEventListener('webglcontextrestored', handleContextRestored);

      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m) m.dispose();
        }
      });
      envRT.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  return (
    <div
      className={`relative rounded-xl border border-[#282c36] bg-[#13161c] overflow-hidden select-none ${className}`}
    >
      {/* Container dedicado exclusivamente ao canvas Three.js */}
      <div
        ref={mountRef}
        className="w-full h-[196px] sm:h-[214px] cursor-pointer"
        title="Clique para celebrar ou animar o Guardião"
      />

      {/* Slim HUD inferior sem clutter */}
      <div className="px-3.5 py-2.5 border-t border-[#232630] bg-[#161920] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#e5e8ef]">
            <span className="font-medium truncate">{rankTitle}</span>
            <span className="text-[#788091] tabular-nums shrink-0">Nv. {level}</span>
            {streakDays > 0 && (
              <span className="text-[11px] text-[#d6b376] tabular-nums shrink-0">
                · {streakDays}d
              </span>
            )}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-[#222632] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#6094d6] transition-all duration-500"
                style={{ width: `${xpPct}%` }}
              />
            </div>
            <span className="text-[10.5px] text-[#8d95a5] tabular-nums shrink-0">
              {xpPct}% XP
            </span>
          </div>
        </div>

        <span className="text-[11px] text-[#848d9e] shrink-0 hidden sm:inline">
          {mode === 'focus' ? 'Foco ativo' : `${progressPct}% plano`}
        </span>
      </div>

      {/* Balão discreto ao celebrar / clicar */}
      {showCheer && (
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex justify-start">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#1d222d] border border-[#3a4254] px-2.5 py-1 text-[11px] text-[#dfe5f0] shadow-lg animate-fade-in">
            <Sparkles size={11} className="text-[#d4b46a] shrink-0" />
            <span>{CHEER_MESSAGES[cheerIdx]}</span>
          </div>
        </div>
      )}
    </div>
  );
}
