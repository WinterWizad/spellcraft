/**
 * Shared spell look: element heads, authored path traces and cast sigils.
 *
 * Pure canvas drawing, no game state, so the Forge preview and the Battle can
 * use the exact same shapes. Colour is the seasoning — the silhouette has to
 * carry the identity on its own.
 */

import type { ElementId } from "./forgedSpell";
import type { DensePt, DotEvent } from "./path";

export type Palette = { main: string; light: string; dark: string };

export const EL_PALETTE: Record<ElementId, Palette> = {
  Fire: { main: "#ff6b1a", light: "#ffe08a", dark: "#7a1f00" },
  Water: { main: "#2f9dff", light: "#cdf4ff", dark: "#0b3a72" },
  Earth: { main: "#a16207", light: "#e8ca8a", dark: "#3f2504" },
  Air: { main: "#67e8f9", light: "#eaffff", dark: "#0d4b56" },
  Lightning: { main: "#facc15", light: "#fffbd1", dark: "#5f4300" },
  Arcane: { main: "#b06bff", light: "#f3ddff", dark: "#3b0a63" },
};

export const ARCANE_PALETTE: Palette = { main: "#b06bff", light: "#f3ddff", dark: "#3b0a63" };

export function paletteFor(elements: ElementId[]): Palette {
  const first = elements[0];
  return first ? EL_PALETTE[first] : ARCANE_PALETTE;
}

export function secondaryPalette(elements: ElementId[]): Palette | null {
  const second = elements[1];
  return second ? EL_PALETTE[second] : null;
}

/** Deterministic jitter: same spell looks the same on every frame and reload. */
export function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export type PathNode = {
  x: number;
  y: number;
  size: number;
  dist: number;
  event: DotEvent;
};

function flamePath(ctx: CanvasRenderingContext2D, s: number, flick: number) {
  ctx.beginPath();
  ctx.moveTo(s * 1.25, 0);
  ctx.bezierCurveTo(s * 0.7, -s * 0.6, -s * 0.2, -s * 0.66, -s * 0.6, -s * 0.22);
  ctx.bezierCurveTo(-s * 1.0, -s * (0.12 + flick), -s * 1.7, -s * 0.34, -s * 2.05, 0);
  ctx.bezierCurveTo(-s * 1.7, s * 0.34, -s * 1.0, s * (0.12 + flick), -s * 0.6, s * 0.22);
  ctx.bezierCurveTo(-s * 0.2, s * 0.66, s * 0.7, s * 0.6, s * 1.25, 0);
  ctx.closePath();
}

function dropPath(ctx: CanvasRenderingContext2D, s: number) {
  ctx.beginPath();
  ctx.moveTo(s * 1.25, 0);
  ctx.bezierCurveTo(s * 0.55, -s * 0.72, -s * 0.15, -s * 0.72, -s * 0.85, -s * 0.3);
  ctx.bezierCurveTo(-s * 0.4, -s * 0.08, -s * 0.4, s * 0.08, -s * 0.85, s * 0.3);
  ctx.bezierCurveTo(-s * 0.15, s * 0.72, s * 0.55, s * 0.72, s * 1.25, 0);
  ctx.closePath();
}

function rockPath(ctx: CanvasRenderingContext2D, s: number, seed: number) {
  const n = 8;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = s * (0.74 + hash(seed + i) * 0.42);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * The forged-spell head. One clear silhouette per element, plus a secondary rim
 * when the player mixed two elements.
 */
export function drawElementHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  elements: ElementId[],
  time: number,
  seed = 0
) {
  const s = Math.max(3, size);
  const pal = paletteFor(elements);
  const second = secondaryPalette(elements);
  const primary = elements[0];

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 2.3);
  glow.addColorStop(0, pal.main);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, s * 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (primary === "Fire") {
    const flick = Math.sin(time * 15 + seed * 3) * 0.12;
    const grad = ctx.createLinearGradient(-s * 2, 0, s * 1.3, 0);
    grad.addColorStop(0, "rgba(122,31,0,0.15)");
    grad.addColorStop(0.4, pal.main);
    grad.addColorStop(1, pal.light);
    flamePath(ctx, s, flick);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(40,8,0,0.55)";
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.stroke();
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.ellipse(s * 0.42, 0, s * 0.36, s * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (primary === "Water") {
    const grad = ctx.createLinearGradient(-s * 0.9, 0, s * 1.3, 0);
    grad.addColorStop(0, pal.dark);
    grad.addColorStop(0.55, pal.main);
    grad.addColorStop(1, pal.light);
    dropPath(ctx, s);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(4,28,60,0.55)";
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(s * 0.35, -s * 0.16, s * 0.26, s * 0.11, -0.35, 0, Math.PI * 2);
    ctx.fill();
  } else if (primary === "Earth") {
    const grad = ctx.createLinearGradient(0, -s, 0, s);
    grad.addColorStop(0, pal.light);
    grad.addColorStop(0.45, pal.main);
    grad.addColorStop(1, pal.dark);
    rockPath(ctx, s, seed);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(30,16,2,0.7)";
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.stroke();
    ctx.strokeStyle = "rgba(30,16,2,0.45)";
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(-s * 0.35, -s * 0.55);
    ctx.lineTo(-s * 0.1, s * 0.05);
    ctx.lineTo(-s * 0.42, s * 0.42);
    ctx.moveTo(s * 0.3, -s * 0.5);
    ctx.lineTo(s * 0.18, 0);
    ctx.lineTo(s * 0.48, s * 0.3);
    ctx.stroke();
  } else if (primary === "Air") {
    for (let i = 0; i < 3; i++) {
      const r = s * (0.4 + i * 0.34);
      const a0 = time * 2.2 + i * 2.05;
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a0 + Math.PI * 1.15);
      ctx.strokeStyle = i % 2 === 0 ? pal.light : pal.main;
      ctx.lineWidth = Math.max(1.2, s * 0.16);
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (primary === "Lightning") {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.18;
      const r = i % 2 === 0 ? s * 1.35 : s * 0.4;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = pal.light;
    ctx.fill();
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = Math.max(1, s * 0.12);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Arcane sigil head: ring + ticks, never a filled ball.
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = Math.max(1.2, s * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = pal.light;
    ctx.lineWidth = Math.max(1, s * 0.08);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + time * 1.6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * s * 0.45, Math.sin(a) * s * 0.45);
      ctx.lineTo(Math.cos(a) * s * 0.9, Math.sin(a) * s * 0.9);
      ctx.stroke();
    }
    ctx.fillStyle = pal.light;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  if (second) {
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = second.main;
    ctx.lineWidth = Math.max(1, s * 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, s * 1.05, -1.0, 1.0);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

const TAU = Math.PI * 2;

function crystalPath(ctx: CanvasRenderingContext2D, s: number) {
  ctx.beginPath();
  ctx.moveTo(s * 1.45, 0);
  ctx.lineTo(s * 0.45, -s * 0.98);
  ctx.lineTo(-s * 0.72, -s * 0.62);
  ctx.lineTo(-s * 0.72, s * 0.62);
  ctx.lineTo(s * 0.45, s * 0.98);
  ctx.closePath();
}

function crescentPath(ctx: CanvasRenderingContext2D, s: number) {
  ctx.beginPath();
  ctx.arc(s * 0.1, 0, s, -1.18, 1.18);
  ctx.arc(-s * 0.5, 0, s * 0.9, 0.95, -0.95, true);
  ctx.closePath();
}

function boltPath(ctx: CanvasRenderingContext2D, s: number) {
  ctx.beginPath();
  ctx.moveTo(s * 1.3, 0);
  ctx.lineTo(s * 0.1, -s * 0.78);
  ctx.lineTo(s * 0.3, -s * 0.12);
  ctx.lineTo(-s * 0.95, -s * 0.3);
  ctx.lineTo(-s * 0.05, s * 0.1);
  ctx.lineTo(-s * 0.5, s * 0.5);
  ctx.lineTo(s * 0.32, s * 0.16);
  ctx.closePath();
}

function seedPodPath(ctx: CanvasRenderingContext2D, s: number) {
  ctx.beginPath();
  ctx.moveTo(s * 1.15, 0);
  ctx.bezierCurveTo(s * 0.5, -s * 0.8, -s * 0.7, -s * 0.7, -s * 0.95, 0);
  ctx.bezierCurveTo(-s * 0.7, s * 0.7, s * 0.5, s * 0.8, s * 1.15, 0);
  ctx.closePath();
}

/**
 * One silhouette per preset, drawn around the origin and pointed along +x.
 * The battle projectile and the spell-bar icon call this same function, so a
 * bar icon is literally a miniature of the thing that flies.
 */
export function drawPresetShape(
  ctx: CanvasRenderingContext2D,
  slot: number,
  x: number,
  y: number,
  size: number,
  angle: number,
  time: number,
  seed = 0
) {
  const s = Math.max(3, size);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  if (slot === 1) {
    const flick = Math.sin(time * 18 + seed * 4) * 0.1;
    const grad = ctx.createLinearGradient(-s * 2.4, 0, s * 1.2, 0);
    grad.addColorStop(0, "rgba(255,107,26,0)");
    grad.addColorStop(0.45, "#ff6b1a");
    grad.addColorStop(1, "#ffe08a");
    flamePath(ctx, s * 0.82, flick);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(60,12,0,0.5)";
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.stroke();
    ctx.fillStyle = "#fff6cf";
    ctx.beginPath();
    ctx.arc(s * 0.36, 0, Math.max(1.6, s * 0.3), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = "#ffb03a";
    for (let i = 0; i < 3; i++) {
      const d = s * (1.1 + i * 0.55);
      ctx.beginPath();
      ctx.arc(-d, Math.sin(time * 9 + i + seed) * s * 0.3, Math.max(1, s * 0.16 * (1 - i * 0.2)), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (slot === 2) {
    ctx.rotate(Math.sin(time * 8 + seed) * 0.12);
    const grad = ctx.createLinearGradient(-s, 0, s * 1.2, 0);
    grad.addColorStop(0, "#7a1f00");
    grad.addColorStop(0.5, "#ff8c2e");
    grad.addColorStop(1, "#ffd76b");
    seedPodPath(ctx, s * 0.92);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(50,12,0,0.6)";
    ctx.lineWidth = Math.max(1, s * 0.09);
    ctx.stroke();
    ctx.strokeStyle = "#431200";
    ctx.lineWidth = Math.max(1, s * 0.09);
    ctx.beginPath();
    ctx.moveTo(-s * 0.5, -s * 0.02);
    ctx.lineTo(-s * 0.15, -s * 0.34);
    ctx.lineTo(s * 0.05, s * 0.06);
    ctx.lineTo(s * 0.4, -s * 0.2);
    ctx.stroke();
    ctx.fillStyle = "#ffe08a";
    ctx.beginPath();
    ctx.arc(s * 0.28, s * 0.02, Math.max(1.2, s * 0.16), 0, TAU);
    ctx.fill();
  } else if (slot === 3) {
    ctx.rotate(time * 4.2 + seed);
    const grad = ctx.createLinearGradient(-s, 0, s * 1.5, 0);
    grad.addColorStop(0, "#0b3a72");
    grad.addColorStop(0.55, "#6fcbff");
    grad.addColorStop(1, "#eaffff");
    crystalPath(ctx, s);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(6,40,86,0.65)";
    ctx.lineWidth = Math.max(1, s * 0.09);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(s * 1.3, 0);
    ctx.lineTo(-s * 0.6, 0);
    ctx.moveTo(s * 0.4, -s * 0.9);
    ctx.lineTo(s * 0.05, 0);
    ctx.lineTo(s * 0.4, s * 0.9);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(s * 0.35, 0, Math.max(1, s * 0.14), 0, TAU);
    ctx.fill();
  } else if (slot === 4) {
    const grad = ctx.createLinearGradient(-s * 0.6, 0, s * 1.1, 0);
    grad.addColorStop(0, "rgba(11,58,114,0.25)");
    grad.addColorStop(0.5, "#2f9dff");
    grad.addColorStop(1, "#cdf4ff");
    crescentPath(ctx, s * 0.92);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(6,40,86,0.55)";
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.stroke();
    ctx.strokeStyle = "rgba(160,225,255,0.55)";
    ctx.lineWidth = Math.max(1, s * 0.08);
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(-s * (0.5 + i * 0.34), 0, s * (0.84 - i * 0.12), -0.9, 0.9);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(-s * (0.9 + i * 0.28), Math.sin(time * 8 + i) * s * 0.24, Math.max(1, s * 0.1), 0, TAU);
      ctx.fill();
    }
  } else if (slot === 5) {
    ctx.rotate(Math.sin(time * 3.4 + seed) * 0.2);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(0, s * 1.2, s * 0.95, s * 0.24, 0, 0, TAU);
    ctx.fill();
    const grad = ctx.createLinearGradient(0, -s, 0, s);
    grad.addColorStop(0, "#e8ca8a");
    grad.addColorStop(0.45, "#a16207");
    grad.addColorStop(1, "#3f2504");
    rockPath(ctx, s, seed);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(28,14,2,0.75)";
    ctx.lineWidth = Math.max(1, s * 0.09);
    ctx.stroke();
    ctx.strokeStyle = "rgba(28,14,2,0.5)";
    ctx.lineWidth = Math.max(1, s * 0.07);
    ctx.beginPath();
    ctx.moveTo(-s * 0.4, -s * 0.5);
    ctx.lineTo(-s * 0.12, s * 0.04);
    ctx.lineTo(-s * 0.45, s * 0.4);
    ctx.moveTo(s * 0.34, -s * 0.46);
    ctx.lineTo(s * 0.2, 0);
    ctx.lineTo(s * 0.5, s * 0.28);
    ctx.stroke();
  } else if (slot === 7) {
    const grad = ctx.createLinearGradient(-s, 0, s * 1.3, 0);
    grad.addColorStop(0, "#5f4300");
    grad.addColorStop(0.5, "#facc15");
    grad.addColorStop(1, "#fffbd1");
    boltPath(ctx, s * 0.9);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(65,45,0,0.6)";
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.stroke();
    ctx.strokeStyle = "#fffbd1";
    ctx.lineWidth = Math.max(1, s * 0.09);
    ctx.beginPath();
    ctx.moveTo(-s * 0.2, -s * 0.7);
    ctx.lineTo(-s * 0.6, -s * 1.1);
    ctx.lineTo(-s * 1.1, -s * 1.25);
    ctx.moveTo(-s * 0.1, s * 0.62);
    ctx.lineTo(s * 0.3, s * 1.0);
    ctx.lineTo(s * 0.8, s * 1.15);
    ctx.stroke();
  } else if (slot === 8) {
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const a0 = time * 3.4 + i * 2.1;
      ctx.strokeStyle = i % 2 ? "#eaffff" : "#67e8f9";
      ctx.lineWidth = Math.max(1.2, s * 0.14);
      ctx.beginPath();
      ctx.arc(0, 0, s * (0.55 + i * 0.32), a0, a0 + 1.7);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(234,255,255,0.85)";
    for (let i = 0; i < 2; i++) {
      const a = time * 2.1 + i * 3.1;
      const px = Math.cos(a) * s * 1.1;
      const py = Math.sin(a) * s * 1.1;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(s * 0.3, 0);
      ctx.quadraticCurveTo(0, -s * 0.2, -s * 0.34, 0);
      ctx.quadraticCurveTo(0, s * 0.2, s * 0.3, 0);
      ctx.fill();
      ctx.restore();
    }
  } else if (slot === 9) {
    ctx.fillStyle = "#0b0418";
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.86, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#a78bfa";
    ctx.lineWidth = Math.max(1, s * 0.1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(196,168,255,0.75)";
    ctx.lineWidth = Math.max(1, s * 0.07);
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 1.15, s * 0.42, (i === 0 ? -1 : 1) * 0.75 + time * 0.5, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = "#e9d5ff";
    for (let i = 0; i < 2; i++) {
      const a = time * 2.4 + i * Math.PI;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * s * 1.1, Math.sin(a) * s * 0.4, Math.max(1.2, s * 0.14), 0, TAU);
      ctx.fill();
    }
  } else {
    // Arcane Nova rune ring.
    ctx.strokeStyle = "#f6c945";
    ctx.lineWidth = Math.max(1.2, s * 0.13);
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.9, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "#fff3c4";
    ctx.lineWidth = Math.max(1, s * 0.07);
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.62, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + time * 0.8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * s * 0.68, Math.sin(a) * s * 0.68);
      ctx.lineTo(Math.cos(a) * s * 1.02, Math.sin(a) * s * 1.02);
      ctx.stroke();
    }
    ctx.fillStyle = "#fffbd1";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.4, s * 0.16), 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

/** Forged split child: a chevron bolt, unmistakably not the parent head. */
export function drawSplitBolt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string,
  second: string
) {
  const s = Math.max(4, size);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = second;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = Math.max(1, s * 0.3);
  ctx.beginPath();
  ctx.moveTo(-s * 0.8, 0);
  ctx.lineTo(-s * 2.1, 0);
  ctx.stroke();
  ctx.globalAlpha = 1;
  const grad = ctx.createLinearGradient(-s, 0, s, 0);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "#fff6cf");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(s * 1.1, 0);
  ctx.lineTo(-s * 0.6, -s * 0.62);
  ctx.lineTo(-s * 0.24, 0);
  ctx.lineTo(-s * 0.6, s * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(20,6,40,0.5)";
  ctx.lineWidth = Math.max(1, s * 0.12);
  ctx.stroke();
  ctx.restore();
}

/** Thorn mine: a seed pod that sprouts a vine ring and, when armed, thorns. */
export function drawMinePod(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  armed: boolean,
  time: number,
  color = "#7ac74f"
) {
  const s = Math.max(4, size);
  ctx.save();
  ctx.translate(x, y);
  const pulse = 1 + Math.sin(time * 7) * 0.08;
  ctx.strokeStyle = armed ? "rgba(255,59,48,0.85)" : "rgba(122,199,79,0.7)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, s * (armed ? 1.9 : 2.2) * pulse, 0, TAU);
  ctx.stroke();

  const spikes = armed ? 10 : 6;
  ctx.fillStyle = armed ? "#ff5a3c" : color;
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * TAU + time * (armed ? 1.4 : 0.5);
    const r0 = s * 0.9;
    const r1 = s * (armed ? 2.5 : 1.6) * pulse;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.2) * r0, Math.sin(a - 0.2) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a + 0.2) * r0, Math.sin(a + 0.2) * r0);
    ctx.closePath();
    ctx.fill();
  }

  const grad = ctx.createLinearGradient(-s, 0, s, 0);
  grad.addColorStop(0, "#2f5e1c");
  grad.addColorStop(0.6, color);
  grad.addColorStop(1, "#d9f99d");
  seedPodPath(ctx, s * 0.86);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "rgba(12,36,6,0.7)";
  ctx.lineWidth = Math.max(1, s * 0.1);
  ctx.stroke();

  ctx.fillStyle = armed ? "#3b0606" : "#173d0c";
  ctx.beginPath();
  ctx.arc(s * 0.2, 0, Math.max(1.2, s * 0.18), 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * Element-shaped impact. One call draws the whole beat, so the battle and the
 * forge dummy read identically: fire blooms, water ripples, earth cracks,
 * air spirals, lightning forks, arcane rings.
 */
export function drawElementImpact(
  ctx: CanvasRenderingContext2D,
  el: ElementId | null,
  x: number,
  y: number,
  age: number,
  seed = 0
) {
  const life = 0.72;
  const t = Math.min(1, Math.max(0, age / life));
  if (t >= 1) return;
  const a = 1 - t;
  ctx.save();
  ctx.translate(x, y);

  if (el === "Fire") {
    const r = 8 + t * 58;
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * TAU + hash(seed + i) * 0.5;
      const px = Math.cos(ang) * r;
      const py = Math.sin(ang) * r;
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = i % 2 ? "#ff6b1a" : "#ffd23d";
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(ang) * 9, py + Math.sin(ang) * 9);
      ctx.quadraticCurveTo(px + Math.cos(ang + 0.9) * 8, py + Math.sin(ang + 0.9) * 8, px - Math.cos(ang) * 5, py - Math.sin(ang) * 5);
      ctx.quadraticCurveTo(px + Math.cos(ang - 0.9) * 8, py + Math.sin(ang - 0.9) * 8, px + Math.cos(ang) * 9, py + Math.sin(ang) * 9);
      ctx.fill();
    }
    ctx.globalAlpha = a;
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1, 15 * (1 - t)), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = a * 0.35;
    ctx.fillStyle = "#9ca3af";
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc((hash(seed + i * 3) - 0.5) * 34, -t * 34 - hash(seed + i) * 10, 4 + t * 9, 0, TAU);
      ctx.fill();
    }
  } else if (el === "Water") {
    ctx.strokeStyle = "#7fd4ff";
    for (let i = 0; i < 3; i++) {
      const rr = t * 82 - i * 16;
      if (rr <= 0) continue;
      ctx.globalAlpha = a * (1 - i * 0.22);
      ctx.lineWidth = Math.max(1, 3 - i * 0.7);
      ctx.beginPath();
      ctx.ellipse(0, 0, rr, rr * 0.55, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = a;
    ctx.strokeStyle = "#cdf4ff";
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + 0.2;
      const r0 = 6 + t * 12;
      const r1 = r0 + 10 + t * 18;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1 - t * 10);
      ctx.stroke();
    }
  } else if (el === "Earth") {
    ctx.strokeStyle = "#7c4a12";
    ctx.lineWidth = Math.max(1, 3 * a);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + hash(seed + i) * 0.5;
      const r1 = 12 + t * 48;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 4, Math.sin(ang) * 4);
      ctx.lineTo(Math.cos(ang + 0.12) * r1 * 0.6, Math.sin(ang + 0.12) * r1 * 0.6);
      ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + 0.4;
      const d = 10 + t * 46;
      const px = Math.cos(ang) * d;
      const py = Math.sin(ang) * d;
      ctx.globalAlpha = a;
      ctx.fillStyle = i % 2 ? "#a16207" : "#5c3a0c";
      ctx.beginPath();
      ctx.moveTo(px - 7, py + 5);
      ctx.lineTo(px, py - 9);
      ctx.lineTo(px + 7, py + 5);
      ctx.closePath();
      ctx.fill();
    }
  } else if (el === "Air") {
    ctx.lineCap = "round";
    for (let s = 0; s < 3; s++) {
      ctx.globalAlpha = a * (0.9 - s * 0.2);
      ctx.strokeStyle = s % 2 ? "#eaffff" : "#67e8f9";
      ctx.lineWidth = Math.max(1, 3 - s * 0.6);
      ctx.beginPath();
      for (let k = 0; k <= 16; k++) {
        const ang = s * 2.1 + t * 7 + k * 0.36;
        const rr = 6 + k * (1.6 + t * 2.4);
        const px = Math.cos(ang) * rr;
        const py = Math.sin(ang) * rr * 0.72;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (el === "Lightning") {
    const flash = Math.max(0, 1 - t / 0.35);
    if (flash > 0) {
      ctx.globalAlpha = flash * 0.5;
      ctx.fillStyle = "#fffbd1";
      ctx.beginPath();
      ctx.arc(0, 0, 26 + t * 40, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = a;
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    for (let b = 0; b < 2; b++) {
      const ang = (b === 0 ? -1 : 1) * (0.7 + hash(seed) * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      let px = 0;
      let py = 0;
      for (let k = 1; k <= 4; k++) {
        px = Math.cos(ang) * k * (9 + t * 13) + (hash(seed + k + b * 7) - 0.5) * 16;
        py = Math.sin(ang) * k * (9 + t * 13) + (hash(seed + k * 2 + b) - 0.5) * 16;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.strokeStyle = "#fffbd1";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 3;
    }
    ctx.fillStyle = "#fffbd1";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1, 8 * (1 - t)), 0, TAU);
    ctx.fill();
  } else {
    ctx.strokeStyle = "#b06bff";
    ctx.lineWidth = Math.max(1, 3 * a);
    for (let ring = 0; ring < 2; ring++) {
      const rr = t * (66 - ring * 22) + ring * 4;
      ctx.globalAlpha = a * (ring === 0 ? 0.9 : 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = a;
    ctx.strokeStyle = "#f3ddff";
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU + t * 1.4;
      const rr = 6 + t * 52;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * rr * 0.8, Math.sin(ang) * rr * 0.8);
      ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      ctx.stroke();
    }
    ctx.fillStyle = "#0b0418";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1, 12 * (1 - t)), 0, TAU);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

/**
 * The authored path, made visible: a faint full trace, a bright passed trail,
 * and the player's own dots as nodes that pop when the head crosses them.
 */
export function drawForgedPath(
  ctx: CanvasRenderingContext2D,
  pts: DensePt[],
  nodes: PathNode[],
  progress: number,
  primary: string,
  secondary: string,
  full = true
) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (full) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = primary;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  if (progress > 1) {
    ctx.beginPath();
    let started = false;
    for (const p of pts) {
      if (p.dist > progress) break;
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    if (started) {
      ctx.strokeStyle = primary;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = secondary;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  for (const n of nodes) {
    const near = Math.max(0, 1 - Math.abs(progress - n.dist) / 34);
    const s = Math.max(1.6, n.size * 0.12) * (1 + near * 0.9);
    ctx.globalAlpha = 0.35 + near * 0.6;
    ctx.beginPath();
    ctx.moveTo(n.x, n.y - s);
    ctx.lineTo(n.x + s, n.y);
    ctx.lineTo(n.x, n.y + s);
    ctx.lineTo(n.x - s, n.y);
    ctx.closePath();
    ctx.fillStyle = near > 0.2 ? "#fff6cf" : primary;
    ctx.fill();
    if (n.event !== "none") {
      ctx.strokeStyle = "#f6c945";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(n.x, n.y, s * 2.1, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

/** Short-lived ring + ticks where a spell leaves the staff. */
export function drawMuzzleSigil(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  color: string,
  t: number
) {
  if (t < 0 || t > 1) return;
  const r = 10 + t * 30;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = (1 - t) * 0.8;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + t * 1.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66);
    ctx.lineTo(Math.cos(a) * r * 1.16, Math.sin(a) * r * 1.16);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
