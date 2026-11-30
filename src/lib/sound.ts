// Tiny synthesized sound effects (no audio files needed). Volume from /settings (lib/settings).
import { getSettings } from "./settings";
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem("chessmove.muted") === "1";
  } catch {
    return false;
  }
})();

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem("chessmove.muted", m ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function knock(freq: number, dur: number, gain: number, delay = 0) {
  gain *= getSettings().volume;
  if (gain <= 0) return;
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  const filter = a.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = freq * 3;
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.5, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(filter).connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function tone(freq: number, dur: number, delay = 0, type: OscillatorType = "sine", gain = 0.15) {
  gain *= getSettings().volume;
  if (gain <= 0) return;
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export const sounds = {
  move: () => knock(320, 0.09, 0.5),
  capture: () => {
    knock(260, 0.1, 0.6);
    knock(520, 0.06, 0.3, 0.03);
  },
  check: () => {
    knock(320, 0.08, 0.5);
    tone(880, 0.15, 0.05, "square", 0.05);
  },
  success: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, i * 0.09)),
  wrong: () => {
    tone(220, 0.18, 0, "sawtooth", 0.06);
    tone(185, 0.25, 0.12, "sawtooth", 0.06);
  },
  notify: () => tone(660, 0.12),
};

export function playMoveSound(san: string) {
  if (san.includes("+") || san.includes("#")) sounds.check();
  else if (san.includes("x")) sounds.capture();
  else sounds.move();
}
