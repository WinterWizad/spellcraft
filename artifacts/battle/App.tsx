import React, { useEffect, useRef, useState } from "react";

const W = 960;
const H = 600;
const RIVER_Y = 295;
const RIVER_H = 70;
const BRIDGE = { x: 430, y: 278, w: 100, h: 104 };

type EnemyKind = "slime" | "golem" | "wisp" | "skeleton";
type SpellId = number;

type Enemy = {
  id: number; kind: EnemyKind; x: number; y: number; hp: number; maxHp: number;
  speed: number; dmg: number; score: number; radius: number; slowUntil: number;
  hurtCd: number; knockX: number; knockY: number; flash: number; wobble: number;
};
type Projectile = {
  id: number; spell: SpellId; x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; traveled: number; radius: number; damage: number;
  angle: number; hitIds: number[]; seed: number;
};
type Mine = { id: number; x: number; y: number; arm: number; life: number; exploded: boolean };
type Nova = { x: number; y: number; radius: number; maxRadius: number; damage: number; hitIds: number[]; life: number };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number };
type FloatText = { x: number; y: number; text: string; life: number; color: string };
type ScoreRow = { id: string; score: number; kills: number; wave: number; when: string };

const TREES = [
  { x: 62, y: 62 }, { x: 240, y: 38 }, { x: 500, y: 48 }, { x: 760, y: 52 }, { x: 902, y: 72 },
  { x: 52, y: 520 }, { x: 300, y: 548 }, { x: 660, y: 552 }, { x: 905, y: 525 },
  { x: 240, y: 222 }, { x: 725, y: 208 },
];
const BUSHES = [
  { x: 150, y: 150 }, { x: 360, y: 120 }, { x: 620, y: 135 }, { x: 810, y: 175 }, { x: 120, y: 420 },
  { x: 330, y: 470 }, { x: 610, y: 470 }, { x: 840, y: 430 }, { x: 205, y: 285 }, { x: 745, y: 430 },
];
const TORCHES = [{ x: 170, y: 255 }, { x: 790, y: 250 }, { x: 170, y: 410 }, { x: 790, y: 405 }];

const SPELLS: { id: SpellId; key: string; name: string; cost: number; cooldown: number; color: string; desc: string }[] = [
  { id: 1, key: "1", name: "Fireball", cost: 12, cooldown: 0.55, color: "#ff6b1a", desc: "Fast straight burn" },
  { id: 2, key: "2", name: "Ember Split", cost: 16, cooldown: 0.85, color: "#ff8c2e", desc: "Splits into 3" },
  { id: 3, key: "3", name: "Frost Shard", cost: 10, cooldown: 0.5, color: "#6fcbff", desc: "Slows enemies" },
  { id: 4, key: "4", name: "Tide Wave", cost: 18, cooldown: 1.1, color: "#2f9dff", desc: "Grows as it travels" },
  { id: 5, key: "5", name: "Earth Boulder", cost: 20, cooldown: 1.25, color: "#8a5a2e", desc: "Slow, huge knockback" },
  { id: 6, key: "6", name: "Thorn Mine", cost: 14, cooldown: 1.0, color: "#4fae35", desc: "Mine at mouse" },
  { id: 7, key: "7", name: "Storm Zigzag", cost: 15, cooldown: 0.8, color: "#a855f7", desc: "Lightning snake" },
  { id: 8, key: "8", name: "Gale Burst", cost: 14, cooldown: 0.9, color: "#2dd4bf", desc: "Cone pushback" },
  { id: 9, key: "9", name: "Void Pull", cost: 26, cooldown: 1.8, color: "#5b21b6", desc: "Pulls, then explodes" },
  { id: 0, key: "0", name: "Arcane Nova", cost: 30, cooldown: 2.6, color: "#f6c945", desc: "Nova around wizard" },
];

function seeded(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
const SPECKLES = Array.from({ length: 420 }, (_, i) => ({
  x: seeded(i) * W, y: seeded(i + 900) * H,
  s: 1 + seeded(i + 400) * 2.4,
  c: seeded(i + 700) > 0.5 ? "#2c6120" : "#4d9a38",
}));
const PATCHES = Array.from({ length: 14 }, (_, i) => ({
  x: seeded(i + 20) * W, y: seeded(i + 80) * H, rx: 55 + seeded(i + 30) * 80, ry: 24 + seeded(i + 40) * 34,
  c: i % 2 ? "rgba(43,94,28,.55)" : "rgba(88,155,58,.35)",
}));
const ENEMY_STATS: Record<EnemyKind, { hp: number; speed: number; dmg: number; score: number; radius: number }> = {
  slime: { hp: 30, speed: 72, dmg: 8, score: 10, radius: 20 },
  golem: { hp: 95, speed: 44, dmg: 16, score: 25, radius: 26 },
  wisp: { hp: 20, speed: 122, dmg: 6, score: 15, radius: 16 },
  skeleton: { hp: 52, speed: 86, dmg: 12, score: 20, radius: 19 },
};

// ---------- Detailed character art (canvas only; no game logic here) ----------
type WizardPalette = { outer: string; inner: string; hat: string; band: string; beard: string };
const PLAYER_PALETTE: WizardPalette = { outer: "#3a1560", inner: "#7b3fb0", hat: "#2c0f4d", band: "#d4af37", beard: "#e8e2f2" };
const ENEMY_WIZARD_PALETTE: WizardPalette = { outer: "#0e5a5a", inner: "#1fb6a6", hat: "#083f3f", band: "#7fe8d8", beard: "#d7f5ef" };

function softShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, alpha = 0.3) {
  ctx.fillStyle = `rgba(10, 5, 0, ${alpha})`;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
}
function darkOutline(ctx: CanvasRenderingContext2D) { ctx.strokeStyle = "rgba(18, 8, 2, 0.85)"; ctx.lineWidth = 1; ctx.stroke(); }

function drawWizard(ctx: CanvasRenderingContext2D, x: number, y: number, face: number, time: number, moving: boolean, palette: WizardPalette, crystal: string) {
  const flip = Math.cos(face) < 0 ? -1 : 1;
  const bob = moving ? Math.abs(Math.sin(time * 10)) * 1.6 : Math.sin(time * 2.2) * 2;
  const sway = moving ? Math.sin(time * 10) * 2.6 : Math.sin(time * 2) * 1.8;
  const legSwing = moving ? Math.sin(time * 10) * 5 : 0;
  const hatTilt = moving ? Math.sin(time * 10) * 0.06 : Math.sin(time * 2) * 0.04;
  ctx.save(); ctx.translate(x, y + 8 + bob * 0.25); ctx.scale(0.62, 0.62);
  softShadow(ctx, 0, 24, 19, 5, 0.32);
  ctx.save(); ctx.scale(flip, 1); ctx.translate(0, bob * 0.4);
  // Boots / legs — walk cycle alternates, idle stays planted
  ctx.fillStyle = "#241407";
  ctx.fillRect(-9, 12 + legSwing * 0.35, 7, 10); ctx.fillRect(2, 12 - legSwing * 0.35, 7, 10);
  ctx.fillStyle = "#120a04"; ctx.fillRect(-10, 19 + legSwing * 0.35, 9, 4); ctx.fillRect(1, 19 - legSwing * 0.35, 9, 4);
  // Cloak — layered outer + inner, gold trim, fold lines, sway
  const cloakGrad = ctx.createLinearGradient(0, -6, 0, 24); cloakGrad.addColorStop(0, palette.outer); cloakGrad.addColorStop(1, "#160a2a");
  ctx.fillStyle = cloakGrad; ctx.beginPath();
  ctx.moveTo(-15, -4); ctx.quadraticCurveTo(-20 + sway, 12, -18 + sway, 23); ctx.lineTo(18 + sway, 23); ctx.quadraticCurveTo(20 + sway, 12, 15, -4); ctx.closePath(); ctx.fill(); darkOutline(ctx);
  const innerGrad = ctx.createLinearGradient(0, -4, 0, 22); innerGrad.addColorStop(0, palette.inner); innerGrad.addColorStop(1, palette.outer);
  ctx.fillStyle = innerGrad; ctx.beginPath(); ctx.moveTo(-9, -2); ctx.quadraticCurveTo(-11 + sway * 0.7, 12, -10 + sway, 21); ctx.lineTo(10 + sway, 21); ctx.quadraticCurveTo(11 + sway * 0.7, 12, 9, -2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.28)"; ctx.lineWidth = 1.2;
  for (const fx of [-6, 0, 6]) { ctx.beginPath(); ctx.moveTo(fx, 0); ctx.quadraticCurveTo(fx + sway * 0.5, 11, fx + sway, 21); ctx.stroke(); }
  ctx.strokeStyle = "#d4af37"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-18 + sway, 22); ctx.lineTo(18 + sway, 22); ctx.stroke();
  ctx.fillStyle = "#f6c945"; for (const dx of [-12, -4, 4, 12]) { ctx.beginPath(); ctx.arc(dx + sway, 22, 1.1, 0, Math.PI * 2); ctx.fill(); }
  // Belt + gold buckle
  ctx.fillStyle = "#3a2408"; ctx.fillRect(-13, 2, 26, 4.5); ctx.fillStyle = "#d4af37"; ctx.fillRect(-3.5, 1, 7, 6.5); ctx.strokeStyle = "#7a5a10"; ctx.lineWidth = 0.8; ctx.strokeRect(-3.5, 1, 7, 6.5);
  // Staff — wooden shaft with grain, glowing pulsing crystal in the selected spell colour
  ctx.strokeStyle = "#6b4420"; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(16, 24); ctx.lineTo(20, -10); ctx.stroke();
  ctx.strokeStyle = "rgba(40,22,4,0.7)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(17.5, 14); ctx.lineTo(18.5, 2); ctx.moveTo(18, 20); ctx.lineTo(19, 8); ctx.stroke();
  const pulse = 5.5 + Math.sin(time * 4) * 1.1;
  const glow = ctx.createRadialGradient(20, -14, 1, 20, -14, 16); glow.addColorStop(0, crystal); glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalAlpha = 0.55; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(20, -14, 16, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = crystal; ctx.beginPath(); ctx.arc(20, -14, pulse, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
  ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.beginPath(); ctx.arc(18.5, -15.5, 1.8, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 3; i++) { const a = time * 2 + i * 2.1; ctx.fillStyle = crystal; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(20 + Math.cos(a) * 9, -14 + Math.sin(a) * 7, 1.3, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
  // Arms — staff arm + casting hand with glow
  ctx.strokeStyle = palette.outer; ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(17, 8); ctx.stroke();
  const handGlow = ctx.createRadialGradient(-14, 6, 1, -14, 6, 10); handGlow.addColorStop(0, crystal); handGlow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalAlpha = 0.5; ctx.fillStyle = handGlow; ctx.beginPath(); ctx.arc(-14, 6, 10, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.outer; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-14, 6); ctx.stroke();
  ctx.fillStyle = "#f2c99b"; ctx.beginPath(); ctx.arc(-14, 6, 3.4, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
  // Head
  ctx.fillStyle = "#f2c99b"; ctx.beginPath(); ctx.arc(0, -12, 9.5, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
  ctx.fillStyle = palette.beard; ctx.beginPath(); ctx.arc(0, -7.5, 7.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.15)"; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-4, -5); ctx.lineTo(-4, -2); ctx.moveTo(4, -5); ctx.lineTo(4, -2); ctx.stroke();
  // Eyes — pupils track the mouse (in flipped space, forward is +x)
  const lookX = 1.4; const lookY = Math.max(-1.2, Math.min(1.2, Math.sin(face) * 1.4));
  for (const ex of [-3.4, 3.4]) {
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex, -13, 2.6, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
    ctx.fillStyle = "#18101f"; ctx.beginPath(); ctx.arc(ex + lookX, -13 + lookY, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex + lookX + 0.5, -13 + lookY - 0.5, 0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = "#2c1a0a"; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(-6, -17); ctx.quadraticCurveTo(-3.4, -18.5, -1, -17); ctx.moveTo(1, -17); ctx.quadraticCurveTo(3.4, -18.5, 6, -17); ctx.stroke();
  // Hat — wide brim, gold band, bent cone, gold star, slight tilt with movement
  ctx.save(); ctx.translate(0, -20); ctx.rotate(hatTilt);
  ctx.fillStyle = palette.hat; ctx.beginPath(); ctx.ellipse(0, 0, 17.5, 4.6, 0, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
  ctx.fillStyle = palette.hat; ctx.beginPath(); ctx.moveTo(-11, -1); ctx.quadraticCurveTo(-6, -22, 2 + sway * 0.4, -29); ctx.quadraticCurveTo(7, -22, 11, -1); ctx.closePath(); ctx.fill(); darkOutline(ctx);
  ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.beginPath(); ctx.moveTo(-7, -4); ctx.quadraticCurveTo(-4, -18, 0, -25); ctx.lineTo(-2, -4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = palette.band; ctx.fillRect(-11, -4.5, 22, 3.6);
  ctx.fillStyle = "#ffe97a"; ctx.font = "bold 10px Georgia, serif"; ctx.textAlign = "center"; ctx.fillText("★", -1, -11);
  ctx.restore();
  ctx.restore(); ctx.restore();
}

function drawSlime(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, wobble: number, px: number, py: number) {
  ctx.save(); ctx.translate(x, y + Math.abs(Math.sin(time * 4 + wobble)) * -2);
  softShadow(ctx, 0, r * 0.82, r * 1.05, r * 0.28);
  const sq = Math.sin(time * 6 + wobble) * 0.09; ctx.save(); ctx.scale(1 + sq, 1 - sq);
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.15); g.addColorStop(0, "#ffbd4a"); g.addColorStop(0.5, "#ff8c1a"); g.addColorStop(1, "#c65a00");
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.78, 0, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
  ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.beginPath(); ctx.ellipse(-r * 0.42, -r * 0.38, r * 0.32, r * 0.16, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.beginPath(); ctx.ellipse(r * 0.3, r * 0.3, r * 0.18, r * 0.08, 0.4, 0, Math.PI * 2); ctx.fill();
  const lx = Math.max(-2, Math.min(2, (px - x) * 0.04)); const ly = Math.max(-1.5, Math.min(1.5, (py - y) * 0.04));
  for (const ex of [-r * 0.38, r * 0.38]) {
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex, -r * 0.12, r * 0.3, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
    ctx.fillStyle = "#1a0d00"; ctx.beginPath(); ctx.arc(ex + lx, -r * 0.12 + ly, r * 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex + lx + 1, -r * 0.12 + ly - 1, r * 0.05, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = "#5a2800"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, r * 0.12, r * 0.28, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.restore(); ctx.restore();
}

function drawGolem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, wobble: number) {
  ctx.save(); ctx.translate(x, y);
  softShadow(ctx, 0, r * 0.95, r * 1.15, r * 0.28);
  const step = Math.sin(time * 5 + wobble);
  // Heavy-walk dust puffs on each step
  if (step > 0.82) { ctx.fillStyle = "rgba(210,190,150,0.5)"; ctx.beginPath(); ctx.arc(-r * 0.6, r * 0.9, 5, 0, Math.PI * 2); ctx.arc(r * 0.6, r * 0.9, 4, 0, Math.PI * 2); ctx.fill(); }
  // Legs + swinging stone arms
  ctx.fillStyle = "#4a3520"; ctx.fillRect(-r * 0.55, r * 0.55, r * 0.4, r * 0.45); ctx.fillRect(r * 0.15, r * 0.55, r * 0.4, r * 0.45);
  ctx.fillStyle = "#2f2112"; ctx.fillRect(-r * 0.55, r * 0.92, r * 0.5, r * 0.12); ctx.fillRect(r * 0.15, r * 0.92, r * 0.5, r * 0.12);
  ctx.save(); ctx.translate(-r * 0.95, -r * 0.35); ctx.rotate(step * 0.18); ctx.fillStyle = "#6b4e2e"; ctx.fillRect(-6, -4, 12, r * 0.95); ctx.restore();
  ctx.save(); ctx.translate(r * 0.95, -r * 0.35); ctx.rotate(-step * 0.18); ctx.fillStyle = "#6b4e2e"; ctx.fillRect(-6, -4, 12, r * 0.95); ctx.restore();
  // Stone body
  const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, "#8a6a44"); g.addColorStop(0.55, "#7a5a3a"); g.addColorStop(1, "#4a3520");
  ctx.fillStyle = g; ctx.beginPath();
  ctx.moveTo(-r + 8, -r); ctx.lineTo(r - 8, -r); ctx.quadraticCurveTo(r, -r, r, -r + 8); ctx.lineTo(r, r * 0.6); ctx.quadraticCurveTo(r, r * 0.75, r - 8, r * 0.75); ctx.lineTo(-r + 8, r * 0.75); ctx.quadraticCurveTo(-r, r * 0.75, -r, r * 0.6); ctx.lineTo(-r, -r + 8); ctx.quadraticCurveTo(-r, -r, -r + 8, -r); ctx.closePath(); ctx.fill(); darkOutline(ctx);
  // Cracks + moss + highlight
  ctx.strokeStyle = "rgba(25,14,4,0.65)"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.7); ctx.lineTo(-r * 0.15, -r * 0.25); ctx.lineTo(-r * 0.4, 0); ctx.moveTo(r * 0.35, -r * 0.6); ctx.lineTo(r * 0.2, -r * 0.1); ctx.lineTo(r * 0.45, r * 0.3); ctx.stroke();
  ctx.fillStyle = "#5a8a2e"; ctx.beginPath(); ctx.ellipse(-r * 0.45, -r * 0.82, r * 0.32, r * 0.16, 0, 0, Math.PI * 2); ctx.ellipse(r * 0.4, -r * 0.85, r * 0.26, r * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.beginPath(); ctx.ellipse(-r * 0.4, -r * 0.55, r * 0.28, r * 0.12, -0.4, 0, Math.PI * 2); ctx.fill();
  // Rock shoulders + glowing orange eyes
  ctx.fillStyle = "#5f452a"; ctx.beginPath(); ctx.arc(-r * 0.92, -r * 0.55, 8, 0, Math.PI * 2); ctx.arc(r * 0.92, -r * 0.55, 8, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
  for (const ex of [-r * 0.35, r * 0.35]) { ctx.save(); ctx.shadowColor = "#ff7b1c"; ctx.shadowBlur = 10; ctx.fillStyle = "#ff9d2e"; ctx.beginPath(); ctx.arc(ex, -r * 0.35, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex - 1, -r * 0.35 - 1, 1.2, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = "#2d1d0c"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-r * 0.3, r * 0.25); ctx.lineTo(r * 0.3, r * 0.25); ctx.stroke();
  ctx.restore();
}

function drawWisp(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, wobble: number) {
  ctx.save(); ctx.translate(x, y + Math.sin(time * 5 + wobble) * 2);
  softShadow(ctx, 0, r * 1.25, r * 0.8, r * 0.22, 0.22);
  const flick = 1 + Math.sin(time * 9 + wobble) * 0.06 + Math.sin(time * 17 + wobble) * 0.03; ctx.save(); ctx.scale(flick, flick); ctx.globalAlpha = 0.85 + Math.sin(time * 11) * 0.1;
  // Trailing sparks
  for (let i = 0; i < 4; i++) { ctx.fillStyle = "rgba(255,217,59,0.7)"; ctx.beginPath(); ctx.arc(-Math.sin(time * 6 + i) * 4 - i * 3, r * 0.6 + i * 4 + Math.sin(time * 8 + i * 2) * 3, 2.2 - i * 0.4, 0, Math.PI * 2); ctx.fill(); }
  // Wispy tail — sine-wiggle
  ctx.fillStyle = "#ff9d00"; ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.4);
  for (let i = 0; i <= 6; i++) { const t = i / 6; ctx.lineTo(-r * 0.6 + Math.sin(time * 8 + i) * 4 + t * r * 1.2, r * 0.4 + t * r * 0.9); }
  ctx.lineTo(r * 0.6, r * 0.4); ctx.closePath(); ctx.fill();
  // Flame body — outer glow + core
  const glow = ctx.createRadialGradient(0, -r * 0.1, 2, 0, -r * 0.1, r * 1.9); glow.addColorStop(0, "#fff7b0"); glow.addColorStop(0.45, "#ffd93b"); glow.addColorStop(1, "rgba(255,157,0,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -r * 0.1, r * 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffd93b"; ctx.beginPath(); ctx.moveTo(0, -r * 1.55); ctx.quadraticCurveTo(r * 1.05, -r * 0.2, r * 0.75, r * 0.35); ctx.quadraticCurveTo(0, r * 0.85, -r * 0.75, r * 0.35); ctx.quadraticCurveTo(-r * 1.05, -r * 0.2, 0, -r * 1.55); ctx.fill(); darkOutline(ctx);
  ctx.fillStyle = "#fff6c9"; ctx.beginPath(); ctx.ellipse(0, -r * 0.1, r * 0.42, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1a1200"; ctx.beginPath(); ctx.arc(-r * 0.28, -r * 0.15, 1.8, 0, Math.PI * 2); ctx.arc(r * 0.28, -r * 0.15, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.restore(); ctx.restore();
}

function drawSkeleton(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, wobble: number) {
  ctx.save(); ctx.translate(x, y + Math.sin(time * 3 + wobble) * 1);
  softShadow(ctx, 0, r * 1.05, r * 0.9, r * 0.25);
  const walk = Math.sin(time * 8 + wobble);
  // Legs — bone segments, walk cycle
  ctx.strokeStyle = "#e8e8e8"; ctx.lineWidth = 3.4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-5, r * 0.45); ctx.lineTo(-5 + walk * 4, r * 0.75); ctx.lineTo(-5 + walk * 5, r * 1.05); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5, r * 0.45); ctx.lineTo(5 - walk * 4, r * 0.75); ctx.lineTo(5 - walk * 5, r * 1.05); ctx.stroke();
  ctx.fillStyle = "#f5f5f5"; ctx.beginPath(); ctx.arc(-5 + walk * 5, r * 1.05, 3, 0, Math.PI * 2); ctx.arc(5 - walk * 5, r * 1.05, 3, 0, Math.PI * 2); ctx.fill();
  // Tattered cloak behind
  ctx.fillStyle = "#4a4a52"; ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.2); ctx.lineTo(-r * 0.85, r * 0.55); ctx.lineTo(-r * 0.55, r * 0.45); ctx.lineTo(-r * 0.6, r * 0.6); ctx.lineTo(-r * 0.2, r * 0.5); ctx.lineTo(0, r * 0.62); ctx.closePath(); ctx.fill();
  // Spine + ribcage — 3 curved ribs
  ctx.strokeStyle = "#e8e8e8"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(0, -r * 0.15); ctx.lineTo(0, r * 0.45); ctx.stroke();
  for (let i = 0; i < 3; i++) { const ry = -r * 0.1 + i * 7; ctx.beginPath(); ctx.ellipse(0, ry, r * 0.52 - i * 1.5, 4.2, 0, 0, Math.PI * 2); ctx.stroke(); }
  // Arms — bone segments swinging opposite the legs
  ctx.strokeStyle = "#e8e8e8"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.05); ctx.lineTo(-r * 0.7 - walk * 3, r * 0.25); ctx.lineTo(-r * 0.65 - walk * 4, r * 0.45); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(r * 0.5, -r * 0.05); ctx.lineTo(r * 0.7 + walk * 3, r * 0.25); ctx.lineTo(r * 0.65 + walk * 4, r * 0.45); ctx.stroke();
  // Skull — white, glowing purple sockets, nose triangle, teeth
  ctx.fillStyle = "#f5f5f5"; ctx.beginPath(); ctx.arc(0, -r * 0.62, r * 0.62, 0, Math.PI * 2); ctx.fill(); darkOutline(ctx);
  ctx.fillStyle = "#d8d8e2"; ctx.beginPath(); ctx.ellipse(0, -r * 0.62 + 3, r * 0.45, r * 0.38, 0, 0, Math.PI * 2); ctx.fill();
  for (const ex of [-r * 0.26, r * 0.26]) { ctx.save(); ctx.shadowColor = "#a855f7"; ctx.shadowBlur = 9; ctx.fillStyle = "#5b21b6"; ctx.beginPath(); ctx.arc(ex, -r * 0.68, 4.4, 0, Math.PI * 2); ctx.fill(); ctx.restore(); ctx.fillStyle = "#e9d5ff"; ctx.beginPath(); ctx.arc(ex - 1, -r * 0.68 - 1, 1.3, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#222"; ctx.beginPath(); ctx.moveTo(0, -r * 0.5); ctx.lineTo(-2.5, -r * 0.32); ctx.lineTo(2.5, -r * 0.32); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#888"; ctx.lineWidth = 1; for (const tx of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(tx, -r * 0.28); ctx.lineTo(tx, -r * 0.15); ctx.stroke(); }
  ctx.restore();
}


type GameState = {
  player: { x: number; y: number; hp: number; mana: number; hurtCd: number; face: number };
  enemies: Enemy[]; projectiles: Projectile[]; mines: Mine[]; novas: Nova[];
  particles: Particle[]; floats: FloatText[];
  keys: Set<string>; mouse: { x: number; y: number };
  selected: SpellId; cooldowns: Record<number, number>; wave: number; score: number; kills: number;
  spawnQueue: EnemyKind[]; spawnTimer: number; wavePause: number; shake: number;
  slowUntil: number; time: number; nextId: number; running: boolean; over: boolean; started: boolean;
  message: string; messageUntil: number;
};

function freshGame(): GameState {
  return {
    player: { x: 480, y: 200, hp: 100, mana: 100, hurtCd: 0, face: 0 },
    enemies: [], projectiles: [], mines: [], novas: [], particles: [], floats: [],
    keys: new Set(), mouse: { x: 620, y: 180 }, selected: 1,
    cooldowns: {}, wave: 0, score: 0, kills: 0, spawnQueue: [], spawnTimer: 0, wavePause: 0.6,
    shake: 0, slowUntil: 0, time: 0, nextId: 1, running: false, over: false, started: false,
    message: "The forest stirs…", messageUntil: 0,
  };
}

function waveComposition(wave: number): EnemyKind[] {
  if (wave === 1) return ["slime", "slime", "slime", "slime", "slime"];
  if (wave === 2) return ["slime", "slime", "slime", "slime", "wisp", "wisp", "skeleton", "skeleton"];
  if (wave === 3) return ["slime", "slime", "slime", "slime", "golem", "golem", "wisp", "wisp", "skeleton", "skeleton"];
  const out: EnemyKind[] = [];
  const n = 6 + wave * 2;
  for (let i = 0; i < n; i++) {
    const r = seeded(wave * 100 + i);
    out.push(r < 0.34 ? "slime" : r < 0.58 ? "skeleton" : r < 0.8 ? "wisp" : "golem");
  }
  return out;
}
function inRiver(x: number, y: number) { return y >= RIVER_Y && y <= RIVER_Y + RIVER_H && !(x >= BRIDGE.x && x <= BRIDGE.x + BRIDGE.w); }
function onBridge(x: number, y: number) { return x >= BRIDGE.x && x <= BRIDGE.x + BRIDGE.w && y >= BRIDGE.y && y <= BRIDGE.y + BRIDGE.h; }

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameState>(freshGame());
  const audioRef = useRef<AudioContext | null>(null);
  const savedRef = useRef(false);
  const saveKeyRef = useRef("");
  const [started, setStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const [selected, setSelected] = useState<SpellId>(1);
  const [scores, setScores] = useState<ScoreRow[]>([]);
  const [saveNote, setSaveNote] = useState("");
  const [hud, setHud] = useState({ hp: 100, mana: 100, wave: 0, score: 0, kills: 0, cooldowns: {} as Record<number, number>, message: "" });

  const loadScores = async () => {
    try {
      const res = await fetch("actions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "records.list", args: { collection: "spellcraft_scores" } }) });
      const json = await res.json();
      if (!res.ok || json.error) return;
      const rows: ScoreRow[] = (json.data?.records || []).map((r: any) => ({
        id: String(r.id), score: Number(r.value?.score || 0), kills: Number(r.value?.kills || 0), wave: Number(r.value?.wave || 0), when: String(r.value?.when || ""),
      })).sort((a: ScoreRow, b: ScoreRow) => b.score - a.score).slice(0, 5);
      setScores(rows);
    } catch { /* scores are unavailable before publishing */ }
  };
  useEffect(() => { loadScores(); }, []);

  const saveScore = async (score: number, kills: number, wave: number) => {
    if (score <= 0 || savedRef.current) return;
    savedRef.current = true;
    if (!saveKeyRef.current) saveKeyRef.current = `spellcraft-${Date.now()}-${score}`;
    try {
      const res = await fetch("actions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "records.create", args: { collection: "spellcraft_scores", value: { score, kills, wave, when: new Date().toLocaleDateString() }, idempotency_key: saveKeyRef.current } }) });
      const json = await res.json();
      if (!res.ok || json.error) { setSaveNote("Score could not be saved yet."); return; }
      setSaveNote("Score saved to the leaderboard.");
      loadScores();
    } catch { setSaveNote("Score could not be saved yet."); }
  };

  const ensureAudio = () => {
    if (!audioRef.current) { try { audioRef.current = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch { /* no audio */ } }
    if (audioRef.current?.state === "suspended") audioRef.current.resume().catch(() => {});
  };
  const tone = (freq: number, dur: number, type: OscillatorType, vol = 0.12, slide = 0) => {
    if (mutedRef.current || !audioRef.current) return;
    try {
      const ctx = audioRef.current; const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), ctx.currentTime + dur);
      g.gain.setValueAtTime(vol, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + dur + 0.02);
    } catch { /* ignore */ }
  };
  const noise = (dur: number, vol = 0.12, freq = 800) => {
    if (mutedRef.current || !audioRef.current) return;
    try {
      const ctx = audioRef.current; const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(ctx.destination); src.start();
    } catch { /* ignore */ }
  };
  const playSound = (name: string) => {
    if (mutedRef.current) return;
    if (name === "fire") noise(0.18, 0.12, 1200);
    else if (name === "split") { tone(700, 0.08, "square", 0.07); setTimeout(() => tone(850, 0.08, "square", 0.07), 70); setTimeout(() => tone(1000, 0.08, "square", 0.07), 140); }
    else if (name === "frost") { tone(1250, 0.28, "sine", 0.1, 500); tone(1850, 0.2, "sine", 0.06, 300); }
    else if (name === "wave") { tone(280, 0.45, "sine", 0.11, 620); noise(0.35, 0.06, 500); }
    else if (name === "boulder") { tone(70, 0.35, "sine", 0.18, -25); noise(0.18, 0.1, 180); }
    else if (name === "tick") tone(1400, 0.05, "square", 0.05);
    else if (name === "boom") { tone(55, 0.5, "sine", 0.22, -20); noise(0.4, 0.16, 220); }
    else if (name === "storm") { noise(0.16, 0.12, 2600); tone(900, 0.12, "sawtooth", 0.06, -650); }
    else if (name === "gale") noise(0.35, 0.13, 900);
    else if (name === "void") tone(90, 0.6, "sine", 0.12, -35);
    else if (name === "nova") { tone(180, 0.7, "sine", 0.2, 500); noise(0.5, 0.14, 700); }
    else if (name === "hit") { tone(160, 0.08, "triangle", 0.09, -60); }
    else if (name === "death") { tone(420, 0.12, "square", 0.07, -300); noise(0.1, 0.06, 900); }
    else if (name === "hurt") { tone(110, 0.25, "sawtooth", 0.1, -40); }
    else if (name === "drum") { tone(80, 0.35, "sine", 0.18, -25); setTimeout(() => tone(80, 0.35, "sine", 0.16, -25), 220); }
  };

  const burst = (g: GameState, x: number, y: number, color: string, n: number, speed = 120) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2; const v = 30 + Math.random() * speed;
      g.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + Math.random() * 0.35, max: 0.8, color, size: 2 + Math.random() * 3 });
    }
  };
  const damageEnemy = (g: GameState, e: Enemy, dmg: number, kx = 0, ky = 0, slow = 0) => {
    e.hp -= dmg; e.flash = 0.12; e.knockX += kx; e.knockY += ky;
    if (slow) e.slowUntil = g.time + slow;
    g.floats.push({ x: e.x, y: e.y - e.radius - 8, text: String(Math.round(dmg)), life: 0.75, color: "#f6c945" });
    burst(g, e.x, e.y, "#ffd76b", 4, 70);
    playSound("hit");
    if (e.hp <= 0) {
      g.kills += 1; g.score += e.score;
      burst(g, e.x, e.y, e.kind === "slime" ? "#ff8c2e" : e.kind === "golem" ? "#8a5a2e" : e.kind === "wisp" ? "#ffe66d" : "#f1f1f1", 22, 180);
      g.shake = Math.max(g.shake, e.kind === "golem" ? 8 : 4);
      playSound("death");
      if (g.novas.length) g.slowUntil = g.time + 0.15;
      g.enemies = g.enemies.filter((x) => x.id !== e.id);
    }
  };

  const fireSpell = (g: GameState, spellId: SpellId) => {
    if (!g.running || g.over) return;
    const spell = SPELLS.find((s) => s.id === spellId)!;
    if ((g.cooldowns[spellId] || 0) > 0 || g.player.mana < spell.cost) return;
    const p = g.player;
    const dx = g.mouse.x - p.x; const dy = g.mouse.y - p.y;
    const dist = Math.max(1, Math.hypot(dx, dy)); const ux = dx / dist; const uy = dy / dist;
    p.face = Math.atan2(dy, dx);
    g.player.mana -= spell.cost; g.cooldowns[spellId] = spell.cooldown;
    const sx = p.x + ux * 26; const sy = p.y - 4 + uy * 26;
    if (spellId === 6) {
      g.mines.push({ id: g.nextId++, x: g.mouse.x, y: g.mouse.y, arm: 0.8, life: 3.2, exploded: false });
      playSound("tick"); return;
    }
    if (spellId === 8) {
      playSound("gale");
      for (const e of [...g.enemies]) {
        const ex = e.x - p.x; const ey = e.y - p.y; const d = Math.hypot(ex, ey);
        if (d < 230) {
          const dot = (ex * ux + ey * uy) / Math.max(1, d);
          if (dot > 0.35) { damageEnemy(g, e, 14, ux * 260, uy * 260); }
        }
      }
      for (let i = 0; i < 22; i++) g.particles.push({ x: sx, y: sy, vx: ux * (150 + Math.random() * 180) + (Math.random() - 0.5) * 180, vy: uy * (150 + Math.random() * 180) + (Math.random() - 0.5) * 180, life: 0.4, max: 0.4, color: "#5eead4", size: 3 });
      g.shake = Math.max(g.shake, 3); return;
    }
    if (spellId === 0) {
      g.novas.push({ x: p.x, y: p.y, radius: 18, maxRadius: 225, damage: 42, hitIds: [], life: 0.65 });
      playSound("nova"); g.shake = Math.max(g.shake, 9); return;
    }
    const base = { id: g.nextId++, spell: spellId, x: sx, y: sy, vx: ux, vy: uy, life: 0, maxLife: 2, traveled: 0, radius: 12, damage: 20, angle: p.face, hitIds: [], seed: Math.random() * 10 };
    if (spellId === 1) { base.vx *= 520; base.vy *= 520; base.damage = 24; base.radius = 11; playSound("fire"); }
    if (spellId === 2) { base.vx *= 430; base.vy *= 430; base.damage = 16; base.radius = 10; playSound("split"); }
    if (spellId === 3) { base.vx *= 560; base.vy *= 560; base.damage = 17; base.radius = 9; playSound("frost"); }
    if (spellId === 4) { base.vx *= 250; base.vy *= 250; base.damage = 18; base.radius = 18; base.maxLife = 1.5; playSound("wave"); }
    if (spellId === 5) { base.vx *= 210; base.vy *= 210; base.damage = 38; base.radius = 17; base.maxLife = 2.2; playSound("boulder"); }
    if (spellId === 7) { base.vx *= 470; base.vy *= 470; base.damage = 22; base.radius = 10; playSound("storm"); }
    if (spellId === 9) { base.vx *= 150; base.vy *= 150; base.damage = 34; base.radius = 16; base.maxLife = 1.35; playSound("void"); }
    g.projectiles.push(base);
  };

  const startGame = () => {
    ensureAudio(); savedRef.current = false; saveKeyRef.current = ""; setSaveNote("");
    const g = freshGame(); g.started = true; g.running = true; g.wave = 0; g.wavePause = 0.5;
    gameRef.current = g; setStarted(true); setGameOver(false); setSelected(1); setHud({ hp: 100, mana: 100, wave: 0, score: 0, kills: 0, cooldowns: {}, message: "The forest stirs…" });
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0; let last = performance.now(); let hudTimer = 0;
    const keyDown = (e: KeyboardEvent) => {
      const g = gameRef.current;
      const code = e.code;
      if (code.startsWith("Arrow") || code.startsWith("Key")) { g.keys.add(code); if (code.startsWith("Arrow")) e.preventDefault(); }
      const map: Record<string, SpellId> = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit6: 6, Digit7: 7, Digit8: 8, Digit9: 9, Digit0: 0, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4, Numpad5: 5, Numpad6: 6, Numpad7: 7, Numpad8: 8, Numpad9: 9, Numpad0: 0 };
      if (map[code] !== undefined) { g.selected = map[code]; setSelected(map[code]); fireSpell(g, map[code]); }
    };
    const keyUp = (e: KeyboardEvent) => { gameRef.current.keys.delete(e.code); };
    const mouseMove = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect(); const g = gameRef.current;
      g.mouse.x = ((e.clientX - r.left) / r.width) * W; g.mouse.y = ((e.clientY - r.top) / r.height) * H;
    };
    const mouseDown = (e: MouseEvent) => { mouseMove(e); const g = gameRef.current; if (g.running && !g.over) fireSpell(g, g.selected); };
    window.addEventListener("keydown", keyDown); window.addEventListener("keyup", keyUp);
    canvas.addEventListener("mousemove", mouseMove); canvas.addEventListener("mousedown", mouseDown);

    const update = (g: GameState, dt: number) => {
      g.time += dt; const p = g.player;
      if (g.over) return;
      let mx = 0, my = 0;
      if (g.keys.has("KeyA") || g.keys.has("ArrowLeft")) mx -= 1;
      if (g.keys.has("KeyD") || g.keys.has("ArrowRight")) mx += 1;
      if (g.keys.has("KeyW") || g.keys.has("ArrowUp")) my -= 1;
      if (g.keys.has("KeyS") || g.keys.has("ArrowDown")) my += 1;
      const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
      let speed = 195; if (inRiver(p.x, p.y)) speed *= 0.55; if (onBridge(p.x, p.y)) speed = 215;
      p.x = Math.max(22, Math.min(W - 22, p.x + mx * speed * dt)); p.y = Math.max(28, Math.min(H - 28, p.y + my * speed * dt));
      for (const t of TREES) { const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy); if (d < 30 && d > 0.01) { p.x = t.x + (dx / d) * 30; p.y = t.y + (dy / d) * 30; } }
      p.mana = Math.min(100, p.mana + 8.5 * dt); p.hurtCd = Math.max(0, p.hurtCd - dt);
      for (const k in g.cooldowns) g.cooldowns[Number(k)] = Math.max(0, g.cooldowns[Number(k)] - dt);
      if (g.wavePause > 0) { g.wavePause -= dt; if (g.wavePause <= 0) { g.wave += 1; g.spawnQueue = waveComposition(g.wave); g.spawnTimer = 0; g.message = `Wave ${g.wave} — hold the clearing!`; g.messageUntil = g.time + 2.2; playSound("drum"); } }
      if (g.spawnQueue.length) {
        g.spawnTimer -= dt;
        if (g.spawnTimer <= 0) { g.spawnTimer = 0.55; const kind = g.spawnQueue.shift()!; const edge = Math.floor(Math.random() * 4); let x = 60, y = 60;
          if (edge === 0) { x = 40 + Math.random() * (W - 80); y = 45; } if (edge === 1) { x = 40 + Math.random() * (W - 80); y = H - 45; }
          if (edge === 2) { x = 45; y = 45 + Math.random() * (H - 90); } if (edge === 3) { x = W - 45; y = 45 + Math.random() * (H - 90); }
          const s = ENEMY_STATS[kind]; g.enemies.push({ id: g.nextId++, kind, x, y, hp: s.hp + (g.wave - 1) * 5, maxHp: s.hp + (g.wave - 1) * 5, speed: s.speed, dmg: s.dmg, score: s.score, radius: s.radius, slowUntil: 0, hurtCd: 0, knockX: 0, knockY: 0, flash: 0, wobble: Math.random() * 6 });
        }
      } else if (g.enemies.length === 0 && g.wave > 0 && g.running) { if (g.wavePause <= 0) g.wavePause = 2.2; }
      for (const e of [...g.enemies]) {
        e.flash = Math.max(0, e.flash - dt); e.hurtCd = Math.max(0, e.hurtCd - dt);
        let sp = e.speed; if (g.time < e.slowUntil) sp *= 0.45; if (inRiver(e.x, e.y)) sp *= 0.7;
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
        e.x += (dx / d) * sp * dt + e.knockX * dt; e.y += (dy / d) * sp * dt + e.knockY * dt;
        e.knockX *= Math.pow(0.001, dt); e.knockY *= Math.pow(0.001, dt);
        for (const t of TREES) { const tx = e.x - t.x, ty = e.y - t.y, td = Math.hypot(tx, ty); if (td < 28 && td > 0.01) { e.x = t.x + (tx / td) * 28; e.y = t.y + (ty / td) * 28; } }
        for (const o of g.enemies) { if (o.id !== e.id) { const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy); const min = e.radius + o.radius - 6; if (od < min && od > 0.01) { e.x += (ox / od) * (min - od) * 0.4; e.y += (oy / od) * (min - od) * 0.4; } } }
        if (d < e.radius + 20 && p.hurtCd <= 0 && e.hurtCd <= 0) { p.hp -= e.dmg; p.hurtCd = 0.55; e.hurtCd = 0.8; g.shake = Math.max(g.shake, 6); burst(g, p.x, p.y, "#ff3b30", 10, 130); playSound("hurt"); if (p.hp <= 0) { p.hp = 0; g.over = true; g.running = false; setGameOver(true); saveScore(g.score, g.kills, g.wave); } }
      }
      for (const m of g.mines) {
        m.arm -= dt; m.life -= dt;
        const near = g.enemies.some((e) => Math.hypot(e.x - m.x, e.y - m.y) < 52);
        if ((m.arm <= 0 && near) || m.life <= 0) {
          m.exploded = true; burst(g, m.x, m.y, "#7ac74f", 28, 240); burst(g, m.x, m.y, "#ff8c2e", 14, 160); playSound("boom"); g.shake = Math.max(g.shake, 7);
          for (const e of [...g.enemies]) { const d = Math.hypot(e.x - m.x, e.y - m.y); if (d < 95) damageEnemy(g, e, 42, ((e.x - m.x) / Math.max(1, d)) * 280, ((e.y - m.y) / Math.max(1, d)) * 280); }
        }
      }
      g.mines = g.mines.filter((m) => !m.exploded);
      for (const n of g.novas) {
        n.radius += 360 * dt; n.life -= dt;
        for (const e of [...g.enemies]) { if (!n.hitIds.includes(e.id) && Math.hypot(e.x - n.x, e.y - n.y) < n.radius + e.radius) { n.hitIds.push(e.id); damageEnemy(g, e, n.damage, ((e.x - n.x) / Math.max(1, Math.hypot(e.x - n.x, e.y - n.y))) * 220, ((e.y - n.y) / Math.max(1, Math.hypot(e.x - n.x, e.y - n.y))) * 220); } }
      }
      g.novas = g.novas.filter((n) => n.life > 0 && n.radius < n.maxRadius);
      const keep: Projectile[] = [];
      for (const pr of g.projectiles) {
        pr.life += dt; pr.traveled += Math.hypot(pr.vx, pr.vy) * dt;
        let vx = pr.vx, vy = pr.vy;
        if (pr.spell === 9) { for (const e of g.enemies) { const d = Math.hypot(e.x - pr.x, e.y - pr.y); if (d < 150 && d > 1) { e.x += ((pr.x - e.x) / d) * 110 * dt; e.y += ((pr.y - e.y) / d) * 110 * dt; } } }
        if (pr.spell === 7) { const perp = pr.angle + Math.PI / 2; const off = Math.sin(pr.traveled * 0.055) * 62; pr.x += pr.vx * dt + Math.cos(perp) * off * dt; pr.y += pr.vy * dt + Math.sin(perp) * off * dt; }
        else { pr.x += vx * dt; pr.y += vy * dt; }
        if (pr.spell === 4) pr.radius = Math.min(44, 18 + pr.traveled * 0.08);
        let dead = pr.life > pr.maxLife || pr.x < -20 || pr.x > W + 20 || pr.y < -20 || pr.y > H + 20;
        if (TREES.some((t) => Math.hypot(pr.x - t.x, pr.y - t.y) < 26)) { burst(g, pr.x, pr.y, "#d8b26a", 8, 90); dead = true; }
        if (!dead && pr.spell === 2 && pr.traveled > 120 && pr.radius < 20) {
          dead = true;
          for (const a of [-0.38, 0, 0.38]) { const ca = Math.cos(pr.angle + a), sa = Math.sin(pr.angle + a); g.projectiles.push({ id: g.nextId++, spell: 2, x: pr.x, y: pr.y, vx: ca * 430, vy: sa * 430, life: 0.2, maxLife: 1.2, traveled: 999, radius: 8, damage: 13, angle: pr.angle + a, hitIds: [...pr.hitIds], seed: pr.seed }); }
          burst(g, pr.x, pr.y, "#ff8c2e", 8, 80); playSound("split");
        }
        if (!dead) {
          for (const e of [...g.enemies]) {
            if (pr.hitIds.includes(e.id)) continue;
            if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.radius + pr.radius) {
              pr.hitIds.push(e.id);
              const kx = pr.spell === 5 ? (pr.vx / Math.max(1, Math.hypot(pr.vx, pr.vy))) * 420 : pr.vx * 0.12;
              const ky = pr.spell === 5 ? (pr.vy / Math.max(1, Math.hypot(pr.vx, pr.vy))) * 420 : pr.vy * 0.12;
              damageEnemy(g, e, pr.damage, kx, ky, pr.spell === 3 ? 1.6 : 0);
              if (pr.spell === 5) { g.shake = Math.max(g.shake, 6); burst(g, pr.x, pr.y, "#a97a4a", 12, 120); }
              if (pr.spell !== 4 && pr.spell !== 9) dead = true;
              break;
            }
          }
        }
        if (pr.spell === 9 && pr.life > 1.15) { dead = true; burst(g, pr.x, pr.y, "#7c3aed", 30, 230); playSound("boom"); g.shake = Math.max(g.shake, 7); for (const e of [...g.enemies]) if (Math.hypot(e.x - pr.x, e.y - pr.y) < 125) damageEnemy(g, e, pr.damage, 0, 0); }
        if (!dead) keep.push(pr); else if (pr.spell === 1) burst(g, pr.x, pr.y, "#ff6b1a", 5, 60);
      }
      g.projectiles = keep;
      for (const pt of g.particles) { pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= Math.pow(0.02, dt); pt.vy *= Math.pow(0.02, dt); }
      g.particles = g.particles.filter((pt) => pt.life > 0);
      for (const f of g.floats) { f.life -= dt; f.y -= 42 * dt; }
      g.floats = g.floats.filter((f) => f.life > 0);
      g.shake = Math.max(0, g.shake - dt * 28);
    };

    const draw = (g: GameState) => {
      ctx.save();
      if (g.shake > 0) ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
      ctx.fillStyle = "#3a7d2c"; ctx.fillRect(-12, -12, W + 24, H + 24);
      for (const pa of PATCHES) { ctx.fillStyle = pa.c; ctx.beginPath(); ctx.ellipse(pa.x, pa.y, pa.rx, pa.ry, 0.2, 0, Math.PI * 2); ctx.fill(); }
      for (const s of SPECKLES) { ctx.fillStyle = s.c; ctx.fillRect(s.x, s.y, s.s, s.s); }
      ctx.fillStyle = "#c2a878"; ctx.fillRect(0, RIVER_Y - 10, W, 10); ctx.fillRect(0, RIVER_Y + RIVER_H, W, 10);
      ctx.fillStyle = "#2f7fc9"; ctx.fillRect(0, RIVER_Y, W, RIVER_H);
      ctx.strokeStyle = "rgba(190,235,255,.75)"; ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) { const yy = RIVER_Y + 12 + i * 6; const off = Math.sin(g.time * 2 + i) * 8; ctx.beginPath(); ctx.moveTo(20 + off, yy); ctx.bezierCurveTo(300, yy - 5, 620, yy + 5, 940, yy); ctx.stroke(); }
      ctx.fillStyle = "#6b4a22"; ctx.fillRect(BRIDGE.x - 6, BRIDGE.y - 4, BRIDGE.w + 12, BRIDGE.h + 8);
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? "#8a5f2e" : "#7a4f24"; ctx.fillRect(BRIDGE.x, BRIDGE.y + i * 13, BRIDGE.w, 11); ctx.fillStyle = "#4b3012"; ctx.fillRect(BRIDGE.x, BRIDGE.y + i * 13, BRIDGE.w, 1.5); }
      ctx.fillStyle = "#5b3a18"; ctx.fillRect(BRIDGE.x - 5, BRIDGE.y, 6, BRIDGE.h); ctx.fillRect(BRIDGE.x + BRIDGE.w - 1, BRIDGE.y, 6, BRIDGE.h);
      for (const b of BUSHES) { ctx.fillStyle = "#2f7a24"; [[0, 0, 16], [-13, 5, 12], [13, 5, 12], [0, -9, 11]].forEach(([ox, oy, r]) => { ctx.beginPath(); ctx.arc(b.x + ox, b.y + oy, r, 0, Math.PI * 2); ctx.fill(); }); ctx.fillStyle = "#63b84a"; ctx.beginPath(); ctx.arc(b.x - 4, b.y - 5, 5, 0, Math.PI * 2); ctx.fill(); }
      for (const t of TORCHES) { ctx.fillStyle = "#5b3a18"; ctx.fillRect(t.x - 3, t.y - 2, 6, 26); ctx.fillStyle = "#ff7b1c"; const fl = 1 + Math.sin(g.time * 11 + t.x) * 0.25; ctx.beginPath(); ctx.ellipse(t.x, t.y - 9, 7 * fl, 11 * fl, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#ffd23d"; ctx.beginPath(); ctx.ellipse(t.x, t.y - 7, 3.5, 6, 0, 0, Math.PI * 2); ctx.fill(); }
      for (const m of g.mines) { const armed = m.arm <= 0; ctx.fillStyle = armed ? "#ff3b30" : "#2f7a24"; ctx.beginPath(); ctx.arc(m.x, m.y, 11, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = "#d4af37"; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(m.x, m.y, 3, 0, Math.PI * 2); ctx.fill(); }
      for (const t of TREES) {
        ctx.fillStyle = "#5b3a18"; ctx.fillRect(t.x - 9, t.y - 6, 18, 30); ctx.fillStyle = "#7a4f24"; ctx.fillRect(t.x - 9, t.y + 4, 18, 3);
        const cols = ["#1e4d1a", "#2a6b22", "#3d8b2e"]; const offs = [[-24, -8], [24, -8], [0, -26]];
        offs.forEach(([ox, oy], i) => { ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.arc(t.x + ox, t.y + oy, 29, 0, Math.PI * 2); ctx.fill(); });
        ctx.fillStyle = "rgba(180,255,150,.35)"; ctx.beginPath(); ctx.arc(t.x - 10, t.y - 32, 13, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = "rgba(212,175,55,.55)"; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.moveTo(g.player.x, g.player.y); ctx.lineTo(g.mouse.x, g.mouse.y); ctx.stroke(); ctx.setLineDash([]);
      // Teal enemy wizard — same detailed wizard rig, watching from the north treeline.
      drawWizard(ctx, 838 + Math.sin(g.time * 0.35) * 28, 108, Math.atan2(g.player.y - 108, g.player.x - 838), g.time, false, ENEMY_WIZARD_PALETTE, "#5eead4");
      for (const e of g.enemies) {
        const slow = g.time < e.slowUntil; if (slow) { ctx.fillStyle = "rgba(111,203,255,.45)"; ctx.beginPath(); ctx.arc(e.x, e.y, e.radius + 5, 0, Math.PI * 2); ctx.fill(); }
        if (e.kind === "slime") drawSlime(ctx, e.x, e.y, e.radius, g.time, e.wobble, g.player.x, g.player.y);
        else if (e.kind === "golem") drawGolem(ctx, e.x, e.y, e.radius, g.time, e.wobble);
        else if (e.kind === "wisp") drawWisp(ctx, e.x, e.y, e.radius, g.time, e.wobble);
        else drawSkeleton(ctx, e.x, e.y, e.radius, g.time, e.wobble);
        if (e.flash > 0) { ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = "#221a0a"; ctx.fillRect(e.x - 22, e.y - e.radius - 16, 44, 6); ctx.fillStyle = e.hp / e.maxHp > 0.5 ? "#5bc144" : e.hp / e.maxHp > 0.25 ? "#ffae00" : "#ff3b30"; ctx.fillRect(e.x - 22, e.y - e.radius - 16, 44 * Math.max(0, e.hp / e.maxHp), 6);
      }
      const p = g.player;
      const moving = g.keys.has("KeyA") || g.keys.has("KeyD") || g.keys.has("KeyW") || g.keys.has("KeyS") || g.keys.has("ArrowLeft") || g.keys.has("ArrowRight") || g.keys.has("ArrowUp") || g.keys.has("ArrowDown");
      const spellColor = SPELLS.find((s) => s.id === g.selected)?.color || "#b45cff";
      ctx.save(); if (p.hurtCd > 0.3) ctx.globalAlpha = 0.55;
      drawWizard(ctx, p.x, p.y, p.face, g.time, moving, PLAYER_PALETTE, spellColor);
      ctx.restore();
      for (const pr of g.projectiles) {
        if (pr.spell === 1) { ctx.fillStyle = "#ff6b1a"; ctx.beginPath(); ctx.arc(pr.x, pr.y, 11, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#ffd23d"; ctx.beginPath(); ctx.arc(pr.x, pr.y, 5, 0, Math.PI * 2); ctx.fill(); }
        else if (pr.spell === 2) { ctx.fillStyle = "#ff8c2e"; ctx.beginPath(); ctx.arc(pr.x, pr.y, 9, 0, Math.PI * 2); ctx.fill(); }
        else if (pr.spell === 3) { ctx.fillStyle = "#6fcbff"; ctx.beginPath(); ctx.arc(pr.x, pr.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(pr.x - 2, pr.y - 2, 3, 0, Math.PI * 2); ctx.fill(); }
        else if (pr.spell === 4) { ctx.fillStyle = "rgba(47,157,255,.55)"; ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = "#bfeaff"; ctx.lineWidth = 3; ctx.stroke(); }
        else if (pr.spell === 5) { ctx.fillStyle = "#8a5a2e"; ctx.beginPath(); ctx.arc(pr.x, pr.y, 17, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#6b4420"; ctx.beginPath(); ctx.arc(pr.x - 5, pr.y - 4, 6, 0, Math.PI * 2); ctx.fill(); }
        else if (pr.spell === 7) { ctx.strokeStyle = "#d8b4fe"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(pr.x - pr.vx * 0.04, pr.y - pr.vy * 0.04); ctx.lineTo(pr.x, pr.y); ctx.stroke(); ctx.fillStyle = "#a855f7"; ctx.beginPath(); ctx.arc(pr.x, pr.y, 8, 0, Math.PI * 2); ctx.fill(); }
        else if (pr.spell === 9) { ctx.fillStyle = "#2e1065"; ctx.beginPath(); ctx.arc(pr.x, pr.y, 16, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = "#a78bfa"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pr.x, pr.y, 24 + Math.sin(g.time * 10) * 4, 0, Math.PI * 2); ctx.stroke(); }
      }
      for (const n of g.novas) { ctx.strokeStyle = "rgba(246,201,69,.9)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = "rgba(246,201,69,.18)"; ctx.beginPath(); ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2); ctx.fill(); }
      for (const pt of g.particles) { ctx.globalAlpha = Math.max(0, pt.life / pt.max); ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.font = "700 18px Georgia, serif"; ctx.textAlign = "center";
      for (const f of g.floats) { ctx.globalAlpha = Math.max(0, f.life / 0.75); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y); }
      ctx.globalAlpha = 1; ctx.restore();
    };

    const loop = (now: number) => {
      const g = gameRef.current;
      let dt = Math.min(0.033, (now - last) / 1000); last = now;
      if (g.running && !g.over) { const scaled = now < g.slowUntil * 1000 + g.time * 0 ? dt : dt; const factor = performance.now() < 0 ? 1 : 1; void scaled; void factor; const slow = g.time > 0 && g.slowUntil > g.time && g.slowUntil - g.time > 0 ? 0.3 : 1; update(g, dt * slow); }
      else if (g.started) { g.time += dt * 0.2; }
      draw(g);
      hudTimer += dt;
      if (hudTimer > 0.1) { hudTimer = 0; setHud({ hp: Math.max(0, Math.round(g.player.hp)), mana: Math.round(g.player.mana), wave: g.wave, score: g.score, kills: g.kills, cooldowns: { ...g.cooldowns }, message: g.time < g.messageUntil ? g.message : "" }); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); canvas.removeEventListener("mousemove", mouseMove); canvas.removeEventListener("mousedown", mouseDown); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [soundNote, setSoundNote] = useState("");
  const toggleMute = () => {
    ensureAudio();
    if (mutedRef.current) {
      mutedRef.current = false; setMuted(false); setSoundNote("Sound on");
      tone(880, 0.12, "sine", 0.1, 220);
    } else {
      tone(880, 0.1, "sine", 0.1, -220); setSoundNote("Sound off");
      window.setTimeout(() => { mutedRef.current = true; setMuted(true); }, 110);
    }
  };
  const best = scores[0]?.score || 0;

  return (
    <div data-safe-area-inset-root style={{ boxSizing: "border-box", paddingTop: "var(--safe-area-inset-top)", minHeight: "100vh", background: "var(--surface)" }} className="overflow-x-clip">
      <div className="mx-auto max-w-[1020px] px-3 pb-8 pt-3 sm:px-4">
        <header className="panel flex flex-wrap items-center justify-between gap-3 rounded-t-2xl px-4 py-3">
          <div>
            <h1 className="font-arcane m-0 text-[clamp(22px,4vw,34px)] font-bold leading-none gold-text">SPELLCRAFT</h1>
            <p className="m-0 mt-1 text-xs tracking-[0.22em] text-[#b9ad8f]">FOREST BATTLE • HOLD THE CLEARING</p>
          </div>
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">WAVE</div><div className="font-arcane text-xl font-bold">{hud.wave || "—"}</div></div>
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">SCORE</div><div className="font-arcane text-xl font-bold gold-text">{hud.score}</div></div>
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">KILLS</div><div className="font-arcane text-xl font-bold">{hud.kills}</div></div>
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">BEST</div><div className="font-arcane text-xl font-bold">{best}</div></div>
            <div className="flex items-center gap-2"><button onClick={toggleMute} className="rounded-full border border-[#4b3a16] bg-[#241b10] px-3 py-2 text-sm text-[#f5ecd0]" aria-label={muted ? "Unmute sound" : "Mute sound"}>{muted ? "🔇 Muted" : "🔊 Sound"}</button>{soundNote && <span className="text-xs text-[#e8d9a8]">{soundNote}</span>}</div>
          </div>
        </header>

        <div className="flex flex-wrap gap-3 border-x border-[#4b3a16] bg-[#17122b] px-4 py-2">
          <div className="min-w-[170px] flex-1"><div className="mb-1 flex justify-between text-xs"><span>❤️ HEALTH</span><span>{hud.hp}</span></div><div className="bar-track h-3 rounded-full"><div className="h-full bg-[#d93a2b] transition-all" style={{ width: `${hud.hp}%` }} /></div></div>
          <div className="min-w-[170px] flex-1"><div className="mb-1 flex justify-between text-xs"><span>🔷 MANA</span><span>{hud.mana}</span></div><div className="bar-track h-3 rounded-full"><div className="h-full bg-[#2f9dff] transition-all" style={{ width: `${hud.mana}%` }} /></div></div>
          <div className="flex w-full items-center justify-between gap-2 text-xs text-[#e8d9a8] sm:w-auto"><span>{hud.message || "Aim with the mouse. The river slows you — use the bridge."}</span></div>
        </div>

        <div className="relative overflow-hidden border border-[#4b3a16]">
          <canvas ref={canvasRef} width={W} height={H} aria-label="Spellcraft forest battle arena" />
          {!started && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 px-5 text-center">
              <p className="font-arcane m-0 text-[clamp(28px,6vw,52px)] font-bold gold-text">SPELLCRAFT</p>
              <p className="mt-2 max-w-[560px] text-sm leading-6 text-[#f5ecd0]">Defend the forest clearing. Enemies pour in from the trees — burn, freeze, and blast them back across the river.</p>
              <button onClick={startGame} className="mt-5 rounded-full bg-[#d4af37] px-7 py-3 font-bold text-[#17122b]">▶ Enter the Forest</button>
              <p className="mt-3 text-xs text-[#b9ad8f]">WASD move • Mouse aim • 1–0 / Numpad fire • Click a spell, then click the arena</p>
            </div>
          )}
          {gameOver && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 px-5 text-center">
              <p className="font-arcane m-0 text-[clamp(30px,6vw,52px)] font-bold text-[#ff6b6b]">THE FOREST FALLS</p>
              <p className="mt-2 text-lg">Score <strong className="gold-text">{hud.score}</strong> • {hud.kills} kills • Wave {hud.wave}</p>
              <p className="mt-1 text-sm text-[#b9ad8f]">{saveNote || "Your score is recorded for this run."}</p>
              <button onClick={startGame} className="mt-5 rounded-full bg-[#d4af37] px-7 py-3 font-bold text-[#17122b]">↻ Play Again</button>
            </div>
          )}
        </div>

        <section className="panel rounded-b-2xl px-3 py-3 sm:px-4" aria-label="Spell bar">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-arcane m-0 text-sm font-bold tracking-widest gold-text">SPELL BAR</h2><p className="m-0 text-xs text-[#b9ad8f]">Click a spell to select, then click the arena to fire. Or press 1–0 / Numpad 1–0.</p></div>
          <div className="flex flex-wrap justify-center gap-2">
            {SPELLS.map((s) => {
              const cd = hud.cooldowns[s.id] || 0; const pct = cd > 0 ? Math.max(0, 100 - (cd / s.cooldown) * 100) : 100;
              const active = selected === s.id;
              return (
                <button key={s.id} onClick={() => { gameRef.current.selected = s.id; setSelected(s.id); ensureAudio(); }} className={`spell-btn relative w-[86px] rounded-xl border px-2 pb-2 pt-2 text-left ${active ? "border-[#d4af37] bg-[#2b2110]" : "border-[#4b3a16] bg-[#17122b]"}`} aria-label={`Select ${s.name}`}>
                  <div className="flex items-center justify-between"><span className="rounded-md bg-black/50 px-1.5 py-0.5 text-[11px] font-bold text-[#f5ecd0]">{s.key}</span><span className="h-5 w-5 rounded-full border border-white/60" style={{ background: s.color, boxShadow: `0 0 10px ${s.color}` }} /></div>
                  <div className="mt-2 min-h-[28px] text-[12px] font-bold leading-4">{s.name}</div>
                  <div className="text-[10px] text-[#b9ad8f]">{s.desc}</div>
                  <div className="mt-1 flex justify-between text-[10px]"><span>🔷 {s.cost}</span><span>{s.cooldown}s</span></div>
                  <div className="mt-1 h-1 overflow-hidden rounded bg-black/50"><div className="h-full bg-[#d4af37]" style={{ width: `${pct}%` }} /></div>
                  {cd > 0 && <span className="absolute right-1 top-8 rounded bg-black/70 px-1 text-[10px]">{cd.toFixed(1)}</span>}
                </button>
              );
            })}
          </div>
          <p className="m-0 mt-3 text-center text-xs text-[#b9ad8f]">WASD / Arrows Move • Mouse Aim • River slows you • Bridge is fast • Trees block spells • Bushes do not block</p>
        </section>

        <section className="mt-4 grid gap-3 sm:grid-cols-[1fr_1.4fr]">
          <div className="panel rounded-2xl p-4"><h2 className="font-arcane m-0 text-base font-bold gold-text">🏆 Forest Leaders</h2>{scores.length === 0 ? <p className="mt-2 text-sm text-[#b9ad8f]">No saved runs yet. Finish a run to set the first mark.</p> : <ol className="m-0 mt-2 list-none p-0">{scores.map((r, i) => <li key={r.id} className="flex justify-between border-b border-white/10 py-2 text-sm last:border-0"><span>{i + 1}. {r.score} pts</span><span className="text-[#b9ad8f]">Wave {r.wave} • {r.kills} kills • {r.when}</span></li>)}</ol>}</div>
          <div className="panel rounded-2xl p-4"><h2 className="font-arcane m-0 text-base font-bold gold-text">HOW TO PLAY</h2><ul className="m-0 mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-[#e8d9a8]"><li>Slimes are fast and fragile. Golems are slow tanks. Wisps dart in. Skeletons hit hard.</li><li>Thorn Mine lands where your mouse points. Arcane Nova clears everything around you.</li><li>Gold damage numbers show every hit. Watch mana — it returns over time.</li></ul></div>
        </section>
      </div>
    </div>
  );
}
