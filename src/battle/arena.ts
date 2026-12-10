/**
 * The forest clearing: static map data plus one draw pass.
 * The arena never changes because of a spell — it shapes the fight instead.
 */

export const W = 1920;
export const H = 1200;
export const RIVER_Y = 590;
export const RIVER_H = 140;
export const BRIDGE = { x: 860, y: 556, w: 200, h: 208 };

export const TREES = [
  { x: 62, y: 62 },
  { x: 240, y: 38 },
  { x: 500, y: 48 },
  { x: 760, y: 52 },
  { x: 902, y: 72 },
  { x: 1100, y: 65 },
  { x: 1400, y: 55 },
  { x: 1700, y: 70 },
  { x: 1860, y: 50 },
  { x: 52, y: 520 },
  { x: 300, y: 548 },
  { x: 660, y: 552 },
  { x: 905, y: 525 },
  { x: 1150, y: 540 },
  { x: 1450, y: 530 },
  { x: 1750, y: 545 },
  { x: 1870, y: 520 },
  { x: 240, y: 222 },
  { x: 725, y: 208 },
  { x: 1050, y: 220 },
  { x: 1380, y: 210 },
  { x: 1650, y: 225 },
  { x: 400, y: 900 },
  { x: 800, y: 1000 },
  { x: 1200, y: 1100 },
  { x: 1600, y: 950 },
  { x: 200, y: 1100 },
  { x: 1700, y: 1150 },
];

export const BUSHES = [
  { x: 150, y: 150 },
  { x: 360, y: 120 },
  { x: 620, y: 135 },
  { x: 810, y: 175 },
  { x: 1050, y: 160 },
  { x: 1300, y: 145 },
  { x: 1550, y: 170 },
  { x: 1780, y: 155 },
  { x: 120, y: 420 },
  { x: 330, y: 470 },
  { x: 610, y: 470 },
  { x: 840, y: 430 },
  { x: 1080, y: 450 },
  { x: 1320, y: 420 },
  { x: 1580, y: 460 },
  { x: 1800, y: 435 },
  { x: 205, y: 285 },
  { x: 745, y: 430 },
  { x: 1080, y: 300 },
  { x: 1420, y: 290 },
  { x: 1700, y: 310 },
  { x: 280, y: 750 },
  { x: 560, y: 800 },
  { x: 920, y: 780 },
  { x: 1250, y: 760 },
  { x: 1550, y: 790 },
  { x: 1820, y: 770 },
  { x: 350, y: 1000 },
  { x: 700, y: 1050 },
  { x: 1050, y: 1020 },
  { x: 1400, y: 1030 },
  { x: 1700, y: 1010 },
];

export const TORCHES = [
  { x: 170, y: 255 },
  { x: 790, y: 250 },
  { x: 1150, y: 260 },
  { x: 1450, y: 255 },
  { x: 1750, y: 265 },
  { x: 170, y: 410 },
  { x: 790, y: 405 },
  { x: 1150, y: 415 },
  { x: 1450, y: 405 },
  { x: 1750, y: 415 },
  { x: 170, y: 800 },
  { x: 790, y: 795 },
  { x: 1150, y: 805 },
  { x: 1450, y: 795 },
  { x: 1750, y: 810 },
  { x: 170, y: 950 },
  { x: 790, y: 945 },
  { x: 1150, y: 955 },
  { x: 1450, y: 945 },
  { x: 1750, y: 960 },
];

export function seeded(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export const SPECKLES = Array.from({ length: 840 }, (_, i) => ({
  x: seeded(i) * W,
  y: seeded(i + 900) * H,
  s: 1 + seeded(i + 400) * 2.4,
  c: seeded(i + 700) > 0.5 ? "#2c6120" : "#4d9a38",
}));

export const PATCHES = Array.from({ length: 28 }, (_, i) => ({
  x: seeded(i + 20) * W,
  y: seeded(i + 80) * H,
  rx: 55 + seeded(i + 30) * 80,
  ry: 24 + seeded(i + 40) * 34,
  c: i % 2 ? "rgba(43,94,28,.55)" : "rgba(88,155,58,.35)",
}));

export function inRiver(x: number, y: number) {
  return y >= RIVER_Y && y <= RIVER_Y + RIVER_H && !(x >= BRIDGE.x && x <= BRIDGE.x + BRIDGE.w);
}

export function onBridge(x: number, y: number) {
  return x >= BRIDGE.x && x <= BRIDGE.x + BRIDGE.w && y >= BRIDGE.y && y <= BRIDGE.y + BRIDGE.h;
}

/** Keep spell targets inside the playable clearing. */
export function clampToArena(x: number, y: number) {
  return { x: Math.max(30, Math.min(W - 30, x)), y: Math.max(34, Math.min(H - 34, y)) };
}

export function drawArena(ctx: CanvasRenderingContext2D, time: number) {
  ctx.fillStyle = "#3a7d2c";
  ctx.fillRect(-12, -12, W + 24, H + 24);
  for (const pa of PATCHES) {
    ctx.fillStyle = pa.c;
    ctx.beginPath();
    ctx.ellipse(pa.x, pa.y, pa.rx, pa.ry, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of SPECKLES) {
    ctx.fillStyle = s.c;
    ctx.fillRect(s.x, s.y, s.s, s.s);
  }
  // River banks + water + ripples
  ctx.fillStyle = "#c2a878";
  ctx.fillRect(0, RIVER_Y - 10, W, 10);
  ctx.fillRect(0, RIVER_Y + RIVER_H, W, 10);
  ctx.fillStyle = "#2f7fc9";
  ctx.fillRect(0, RIVER_Y, W, RIVER_H);
  ctx.strokeStyle = "rgba(190,235,255,.75)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const yy = RIVER_Y + 12 + i * 6;
    const off = Math.sin(time * 2 + i) * 8;
    ctx.beginPath();
    ctx.moveTo(20 + off, yy);
    ctx.bezierCurveTo(300, yy - 5, 620, yy + 5, 1900, yy);
    ctx.stroke();
  }
  // Bridge
  ctx.fillStyle = "#6b4a22";
  ctx.fillRect(BRIDGE.x - 6, BRIDGE.y - 4, BRIDGE.w + 12, BRIDGE.h + 8);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? "#8a5f2e" : "#7a4f24";
    ctx.fillRect(BRIDGE.x, BRIDGE.y + i * 26, BRIDGE.w, 22);
    ctx.fillStyle = "#4b3012";
    ctx.fillRect(BRIDGE.x, BRIDGE.y + i * 26, BRIDGE.w, 2);
  }
  ctx.fillStyle = "#5b3a18";
  ctx.fillRect(BRIDGE.x - 5, BRIDGE.y, 6, BRIDGE.h);
  ctx.fillRect(BRIDGE.x + BRIDGE.w - 1, BRIDGE.y, 6, BRIDGE.h);
  // Bushes (decorative, no collision)
  for (const b of BUSHES) {
    ctx.fillStyle = "#2f7a24";
    for (const [ox, oy, r] of [
      [0, 0, 16],
      [-13, 5, 12],
      [13, 5, 12],
      [0, -9, 11],
    ]) {
      ctx.beginPath();
      ctx.arc(b.x + ox, b.y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#63b84a";
    ctx.beginPath();
    ctx.arc(b.x - 4, b.y - 5, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Torches
  for (const t of TORCHES) {
    ctx.fillStyle = "#5b3a18";
    ctx.fillRect(t.x - 3, t.y - 2, 6, 26);
    ctx.fillStyle = "#ff7b1c";
    const fl = 1 + Math.sin(time * 11 + t.x) * 0.25;
    ctx.beginPath();
    ctx.ellipse(t.x, t.y - 9, 7 * fl, 11 * fl, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd23d";
    ctx.beginPath();
    ctx.ellipse(t.x, t.y - 7, 3.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Trees (drawn last so canopies sit above the ground detail)
  for (const t of TREES) {
    ctx.fillStyle = "#5b3a18";
    ctx.fillRect(t.x - 9, t.y - 6, 18, 30);
    ctx.fillStyle = "#7a4f24";
    ctx.fillRect(t.x - 9, t.y + 4, 18, 3);
    const cols = ["#1e4d1a", "#2a6b22", "#3d8b2e"];
    const offs = [
      [-24, -8],
      [24, -8],
      [0, -26],
    ];
    offs.forEach(([ox, oy], i) => {
      ctx.fillStyle = cols[i];
      ctx.beginPath();
      ctx.arc(t.x + ox, t.y + oy, 29, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "rgba(180,255,150,.35)";
    ctx.beginPath();
    ctx.arc(t.x - 10, t.y - 32, 13, 0, Math.PI * 2);
    ctx.fill();
  }
}