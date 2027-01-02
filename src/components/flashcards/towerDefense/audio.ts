// Chiptune Web Audio FX for Flashcards Tower Defense (zero external files)

let tdCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!tdCtx) {
    try {
      tdCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (tdCtx.state === 'suspended') {
    void tdCtx.resume().catch(() => {});
  }
  return tdCtx;
}

function playTone(
  freqStart: number,
  freqEnd: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0
): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), t);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
    }
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainPeak, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.01);
  } catch {
    // ignore audio issues
  }
}

export function playBuildSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(180, 120, 0.07, 'square', 0.045, 0);
  playTone(320, 480, 0.09, 'square', 0.04, 0.045);
}

export function playUpgradeSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(392, 392, 0.07, 'square', 0.04, 0);
  playTone(523.25, 523.25, 0.07, 'square', 0.04, 0.06);
  playTone(659.25, 784, 0.14, 'triangle', 0.055, 0.12);
}

export function playSellSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(987, 1318, 0.08, 'square', 0.032, 0);
  playTone(1318, 1568, 0.1, 'triangle', 0.035, 0.055);
}

export function playShootSound(
  type: 'archer' | 'cannon' | 'frost' | 'lightning',
  enabled: boolean
): void {
  if (!enabled) return;
  if (type === 'archer') {
    playTone(640, 290, 0.045, 'triangle', 0.025);
  } else if (type === 'cannon') {
    playTone(150, 46, 0.14, 'sawtooth', 0.045);
  } else if (type === 'frost') {
    playTone(1040, 620, 0.065, 'sine', 0.024);
  } else {
    playTone(920, 240, 0.09, 'sawtooth', 0.028);
  }
}

export function playEnemyKillSound(isBoss: boolean, enabled: boolean): void {
  if (!enabled) return;
  if (isBoss) {
    playTone(220, 80, 0.18, 'sawtooth', 0.06, 0);
    playTone(523.25, 783.99, 0.16, 'square', 0.05, 0.08);
    playTone(783.99, 1046.5, 0.24, 'triangle', 0.06, 0.18);
  } else {
    playTone(420, 740, 0.055, 'square', 0.022);
  }
}

export function playCastleHitSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(150, 62, 0.18, 'sawtooth', 0.065, 0);
  playTone(100, 48, 0.15, 'square', 0.04, 0.04);
}

export function playWaveStartSound(isBossWave: boolean, enabled: boolean): void {
  if (!enabled) return;
  if (isBossWave) {
    playTone(196, 196, 0.14, 'sawtooth', 0.05, 0);
    playTone(185, 185, 0.14, 'sawtooth', 0.05, 0.15);
    playTone(146.8, 130.8, 0.3, 'sawtooth', 0.055, 0.3);
  } else {
    playTone(330, 330, 0.07, 'square', 0.036, 0);
    playTone(440, 440, 0.09, 'square', 0.04, 0.08);
  }
}

export function playSpellSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(1200, 180, 0.25, 'sawtooth', 0.05, 0);
  playTone(220, 65, 0.32, 'square', 0.05, 0.08);
  playTone(880, 1320, 0.2, 'triangle', 0.04, 0.16);
}

export function playCardAnswerSound(correct: boolean, streak: number, enabled: boolean): void {
  if (!enabled) return;
  if (correct) {
    const boost = Math.min(streak, 6) * 28;
    playTone(523.25 + boost, 523.25 + boost, 0.07, 'square', 0.042, 0);
    playTone(659.25 + boost, 659.25 + boost, 0.07, 'square', 0.042, 0.065);
    playTone(783.99 + boost, 1046.5 + boost, 0.15, 'triangle', 0.055, 0.13);
  } else {
    playTone(260, 180, 0.12, 'sawtooth', 0.04, 0);
    playTone(190, 130, 0.15, 'square', 0.035, 0.09);
  }
}

export function playEndSound(victory: boolean, enabled: boolean): void {
  if (!enabled) return;
  if (victory) {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => playTone(n, n, i === 4 ? 0.35 : 0.1, 'square', 0.045, i * 0.085));
  } else {
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => playTone(n, n * 0.96, i === 3 ? 0.38 : 0.14, 'triangle', 0.05, i * 0.12));
  }
}
