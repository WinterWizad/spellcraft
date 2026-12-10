/**
 * Synthesised audio. No files, no <audio>, no network.
 * The context is created on the first user gesture (browser policy).
 */

let ctx: AudioContext | null = null;
let muted = false;

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

export function initAudio(): void {
  if (!ctx) {
    try {
      const w = window as AudioWindow;
      const Ctor = window.AudioContext || w.webkitAudioContext;
      if (Ctor) ctx = new Ctor();
    } catch {
      ctx = null;
    }
  }
  if (ctx?.state === "suspended") ctx.resume().catch(() => {});
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}

export function tone(freq: number, dur: number, type: OscillatorType, vol = 0.12, slide = 0): void {
  if (muted || !ctx) return;
  try {
    const c = ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), c.currentTime + dur);
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur + 0.02);
  } catch {
    /* audio is a nicety, never a blocker */
  }
}

export function noise(dur: number, vol = 0.12, freq = 800): void {
  if (muted || !ctx) return;
  try {
    const c = ctx;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(c.destination);
    src.start();
  } catch {
    /* ignore */
  }
}

export function playSound(name: string): void {
  if (muted) return;
  switch (name) {
    case "fire":
      noise(0.18, 0.12, 1200);
      break;
    case "split":
      tone(700, 0.08, "square", 0.07);
      setTimeout(() => tone(850, 0.08, "square", 0.07), 70);
      setTimeout(() => tone(1000, 0.08, "square", 0.07), 140);
      break;
    case "frost":
      tone(1250, 0.28, "sine", 0.1, 500);
      tone(1850, 0.2, "sine", 0.06, 300);
      break;
    case "wave":
      tone(280, 0.45, "sine", 0.11, 620);
      noise(0.35, 0.06, 500);
      break;
    case "boulder":
      tone(70, 0.35, "sine", 0.18, -25);
      noise(0.18, 0.1, 180);
      break;
    case "tick":
      tone(1400, 0.05, "square", 0.05);
      break;
    case "boom":
      tone(55, 0.5, "sine", 0.22, -20);
      noise(0.4, 0.16, 220);
      break;
    case "storm":
      noise(0.16, 0.12, 2600);
      tone(900, 0.12, "sawtooth", 0.06, -650);
      break;
    case "gale":
      noise(0.35, 0.13, 900);
      break;
    case "void":
      tone(90, 0.6, "sine", 0.12, -35);
      break;
    case "nova":
      tone(180, 0.7, "sine", 0.2, 500);
      noise(0.5, 0.14, 700);
      break;
    case "dash":
      noise(0.2, 0.1, 700);
      tone(300, 0.18, "sine", 0.07, 420);
      break;
    case "lock":
      tone(1180, 0.07, "sine", 0.05, -160);
      break;
    case "hit":
      tone(160, 0.08, "triangle", 0.09, -60);
      break;
    case "death":
      tone(420, 0.12, "square", 0.07, -300);
      noise(0.1, 0.06, 900);
      break;
    case "hurt":
      tone(110, 0.25, "sawtooth", 0.1, -40);
      break;
    case "drum":
      tone(80, 0.35, "sine", 0.18, -25);
      setTimeout(() => tone(80, 0.35, "sine", 0.16, -25), 220);
      break;
    default:
      break;
  }
}
