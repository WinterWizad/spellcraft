/**
 * Canvas character art. Uses Ikemen GO sprites for characters and effects.
 * Falls back to programmatic drawing when sprites aren't available.
 */

// Sprite cache
const spriteCache = new Map<string, HTMLImageElement>();

async function loadSprite(path: string): Promise<HTMLImageElement | null> {
  if (spriteCache.has(path)) return spriteCache.get(path)!;
  return new Promise((resolve) => {
    const img = new Image();
    img.src = path;
    img.onload = () => { spriteCache.set(path, img); resolve(img); };
    img.onerror = () => { console.warn(`Failed to load sprite: ${path}`); resolve(null); };
  });
}

// Preload only the essential sprites we actually use
let spritesLoaded = false;
export async function preloadSprites(): Promise<void> {
  if (spritesLoaded) return;
  const paths = [
    // Fire - Ace & Akainu sprites (main fire spell visuals)
    '/assets/sprites/ikemen/fire/ace-sprites.png',
    '/assets/sprites/ikemen/fire/akainu-sprites.png',
    '/assets/sprites/ikemen/fire/charge.png',
    // Lightning - Freeza beams/waves, notation
    '/assets/sprites/ikemen/lightning/freeza-beam.png',
    '/assets/sprites/ikemen/lightning/freeza-wave.png',
    '/assets/sprites/ikemen/lightning/notation-repeat.png',
    '/assets/sprites/ikemen/lightning/zam-dash.png',
    // Energy - generic energy balls/blasts
    '/assets/sprites/ikemen/energy/buu-burst.png',
    '/assets/sprites/ikemen/energy/zam-balls.png',
    '/assets/sprites/ikemen/energy/zam-energy.png',
    // Water/Ice - Freeza ice ball
    '/assets/sprites/ikemen/water/freeza-ball.png',
    // Hit effects from fightfx
    '/assets/sprites/ikemen/energy/buu-burst.png',
  ];
  await Promise.all(paths.map(loadSprite));
  spritesLoaded = true;
}

function getSprite(path: string): HTMLImageElement | null {
  return spriteCache.get(path) ?? null;
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  path: string,
  x: number,
  y: number,
  width: number,
  height: number,
  rotation = 0,
  alpha = 1,
  flipX = false
) {
  const img = getSprite(path);
  if (!img) return false;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rotation) ctx.rotate(rotation);
  if (flipX) ctx.scale(-1, 1);
  ctx.drawImage(img, -width / 2, -height / 2, width, height);
  ctx.restore();
  return true;
}

/**
 * Canvas character art. Uses a curated set of Ikemen GO sprites for spell effects.
 * Falls back to programmatic drawing when sprites aren't available.
 */

export type WizardPalette = { outer: string; inner: string; hat: string; band: string; beard: string };

export const PLAYER_PALETTE: WizardPalette = {
  outer: "#3a1560",
  inner: "#7b3fb0",
  hat: "#2c0f4d",
  band: "#d4af37",
  beard: "#e8e2f2",
};

export const ENEMY_WIZARD_PALETTE: WizardPalette = {
  outer: "#0e5a5a",
  inner: "#1fb6a6",
  hat: "#083f3f",
  band: "#7fe8d8",
  beard: "#d7f5ef",
};

export function softShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.3
) {
  ctx.fillStyle = `rgba(10, 5, 0, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function darkOutline(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "rgba(18, 8, 2, 0.85)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawWizard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number,
  time: number,
  moving: boolean,
  palette: WizardPalette,
  crystal: string
) {
  const flip = Math.cos(face) < 0 ? -1 : 1;
  const bob = moving ? Math.abs(Math.sin(time * 10)) * 1.6 : Math.sin(time * 2.2) * 2;
  const sway = moving ? Math.sin(time * 10) * 2.6 : Math.sin(time * 2) * 1.8;
  const legSwing = moving ? Math.sin(time * 10) * 5 : 0;
  const hatTilt = moving ? Math.sin(time * 10) * 0.06 : Math.sin(time * 2) * 0.04;
  ctx.save();
  ctx.translate(x, y + 8 + bob * 0.25);
  ctx.scale(0.62, 0.62);
  softShadow(ctx, 0, 24, 19, 5, 0.32);
  ctx.save();
  ctx.scale(flip, 1);
  ctx.translate(0, bob * 0.4);
  // Boots / legs — walk cycle alternates, idle stays planted
  ctx.fillStyle = "#241407";
  ctx.fillRect(-9, 12 + legSwing * 0.35, 7, 10);
  ctx.fillRect(2, 12 - legSwing * 0.35, 7, 10);
  ctx.fillStyle = "#120a04";
  ctx.fillRect(-10, 19 + legSwing * 0.35, 9, 4);
  ctx.fillRect(1, 19 - legSwing * 0.35, 9, 4);
  // Cloak — layered outer + inner, gold trim, fold lines, sway
  const cloakGrad = ctx.createLinearGradient(0, -6, 0, 24);
  cloakGrad.addColorStop(0, palette.outer);
  cloakGrad.addColorStop(1, "#160a2a");
  ctx.fillStyle = cloakGrad;
  ctx.beginPath();
  ctx.moveTo(-15, -4);
  ctx.quadraticCurveTo(-20 + sway, 12, -18 + sway, 23);
  ctx.lineTo(18 + sway, 23);
  ctx.quadraticCurveTo(20 + sway, 12, 15, -4);
  ctx.closePath();
  ctx.fill();
  darkOutline(ctx);
  const innerGrad = ctx.createLinearGradient(0, -4, 0, 22);
  innerGrad.addColorStop(0, palette.inner);
  innerGrad.addColorStop(1, palette.outer);
  ctx.fillStyle = innerGrad;
  ctx.beginPath();
  ctx.moveTo(-9, -2);
  ctx.quadraticCurveTo(-11 + sway * 0.7, 12, -10 + sway, 21);
  ctx.lineTo(10 + sway, 21);
  ctx.quadraticCurveTo(11 + sway * 0.7, 12, 9, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.28)";
  ctx.lineWidth = 1.2;
  for (const fx of [-6, 0, 6]) {
    ctx.beginPath();
    ctx.moveTo(fx, 0);
    ctx.quadraticCurveTo(fx + sway * 0.5, 11, fx + sway, 21);
    ctx.stroke();
  }
  ctx.strokeStyle = "#d4af37";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18 + sway, 22);
  ctx.lineTo(18 + sway, 22);
  ctx.stroke();
  ctx.fillStyle = "#f6c945";
  for (const dx of [-12, -4, 4, 12]) {
    ctx.beginPath();
    ctx.arc(dx + sway, 22, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Belt + gold buckle
  ctx.fillStyle = "#3a2408";
  ctx.fillRect(-13, 2, 26, 4.5);
  ctx.fillStyle = "#d4af37";
  ctx.fillRect(-3.5, 1, 7, 6.5);
  ctx.strokeStyle = "#7a5a10";
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-3.5, 1, 7, 6.5);
  // Staff — wooden shaft with grain, glowing pulsing crystal in the selected spell colour
  ctx.strokeStyle = "#6b4420";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(16, 24);
  ctx.lineTo(20, -10);
  ctx.stroke();
  ctx.strokeStyle = "rgba(40,22,4,0.7)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(17.5, 14);
  ctx.lineTo(18.5, 2);
  ctx.moveTo(18, 20);
  ctx.lineTo(19, 8);
  ctx.stroke();
  const pulse = 5.5 + Math.sin(time * 4) * 1.1;
  const glow = ctx.createRadialGradient(20, -14, 1, 20, -14, 16);
  glow.addColorStop(0, crystal);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(20, -14, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = crystal;
  ctx.beginPath();
  ctx.arc(20, -14, pulse, 0, Math.PI * 2);
  ctx.fill();
  darkOutline(ctx);
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.arc(18.5, -15.5, 1.8, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = time * 2 + i * 2.1;
    ctx.fillStyle = crystal;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(20 + Math.cos(a) * 9, -14 + Math.sin(a) * 7, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Arms — staff arm + casting hand with glow
  ctx.strokeStyle = palette.outer;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(17, 8);
  ctx.stroke();
  const handGlow = ctx.createRadialGradient(-14, 6, 1, -14, 6, 10);
  handGlow.addColorStop(0, crystal);
  handGlow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = handGlow;
  ctx.beginPath();
  ctx.arc(-14, 6, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.outer;
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(-14, 6);
  ctx.stroke();
  ctx.fillStyle = "#f2c99b";
  ctx.beginPath();
  ctx.arc(-14, 6, 3.4, 0, Math.PI * 2);
  ctx.fill();
  darkOutline(ctx);
  // Head
  ctx.fillStyle = "#f2c99b";
  ctx.beginPath();
  ctx.arc(0, -12, 9.5, 0, Math.PI * 2);
  ctx.fill();
  darkOutline(ctx);
  ctx.fillStyle = palette.beard;
  ctx.beginPath();
  ctx.arc(0, -7.5, 7.5, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.15)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-4, -5);
  ctx.lineTo(-4, -2);
  ctx.moveTo(4, -5);
  ctx.lineTo(4, -2);
  ctx.stroke();
  // Eyes — pupils track the mouse (in flipped space, forward is +x)
  const lookX = 1.4;
  const lookY = Math.max(-1.2, Math.min(1.2, Math.sin(face) * 1.4));
  for (const ex of [-3.4, 3.4]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex, -13, 2.6, 0, Math.PI * 2);
    ctx.fill();
    darkOutline(ctx);
    ctx.fillStyle = "#18101f";
    ctx.beginPath();
    ctx.arc(ex + lookX, -13 + lookY, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex + lookX + 0.5, -13 + lookY - 0.5, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#2c1a0a";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-6, -17);
  ctx.quadraticCurveTo(-3.4, -18.5, -1, -17);
  ctx.moveTo(1, -17);
  ctx.quadraticCurveTo(3.4, -18.5, 6, -17);
  ctx.stroke();
  // Hat — wide brim, gold band, bent cone, gold star, slight tilt with movement
  ctx.save();
  ctx.translate(0, -20);
  ctx.rotate(hatTilt);
  ctx.fillStyle = palette.hat;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17.5, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  darkOutline(ctx);
  ctx.fillStyle = palette.hat;
  ctx.beginPath();
  ctx.moveTo(-11, -1);
  ctx.quadraticCurveTo(-6, -22, 2 + sway * 0.4, -29);
  ctx.quadraticCurveTo(7, -22, 11, -1);
  ctx.closePath();
  ctx.fill();
  darkOutline(ctx);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(-7, -4);
  ctx.quadraticCurveTo(-4, -18, 0, -25);
  ctx.lineTo(-2, -4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = palette.band;
  ctx.fillRect(-11, -4.5, 22, 3.6);
  ctx.fillStyle = "#ffe97a";
  ctx.font = "bold 10px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("★", -1, -11);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

export function drawSlime(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  time: number,
  wobble: number,
  px: number,
  py: number
) {
  ctx.save();
  ctx.translate(x, y + Math.abs(Math.sin(time * 4 + wobble)) * -2);
  softShadow(ctx, 0, r * 0.82, r * 1.05, r * 0.28);
  const sq = Math.sin(time * 6 + wobble) * 0.09;
  ctx.save();
  ctx.scale(1 + sq, 1 - sq);
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.15);
  g.addColorStop(0, "#ffbd4a");
  g.addColorStop(0.5, "#ff8c1a");
  g.addColorStop(1, "#c65a00");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  darkOutline(ctx);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.42, -r * 0.38, r * 0.32, r * 0.16, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.ellipse(r * 0.3, r * 0.3, r * 0.18, r * 0.08, 0.4, 0, Math.PI * 2);
  ctx.fill();
  const lx = Math.max(-2, Math.min(2, (px - x) * 0.04));
  const ly = Math.max(-1.5, Math.min(1.5, (py - y) * 0.04));
  for (const ex of [-r * 0.38, r * 0.38]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex, -r * 0.12, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    darkOutline(ctx);
    ctx.fillStyle = "#1a0d00";
    ctx.beginPath();
    ctx.arc(ex + lx, -r * 0.12 + ly, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex + lx + 1, -r * 0.12 + ly - 1, r * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#5a2800";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, r * 0.12, r * 0.28, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

export function drawGolem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, wobble: number) {
  ctx.save();
  ctx.translate(x, y);
  softShadow(ctx, 0, r * 0.95, r * 1.15, r * 0.28);
  const step = Math.sin(time * 5 + wobble);
  // Heavy-walk dust puffs on each step
  if (step > 0.82) {
    ctx.fillStyle = "rgba(210,190,150,0.5)";
    ctx.beginPath();
    ctx.arc(-r * 0.6, r * 0.9, 5, 0, Math.PI * 2);
    ctx.arc(r * 0.6, r * 0.9, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Legs + swinging stone arms
  ctx.fillStyle = "#4a3520";
  ctx.fillRect(-r * 0.55, r * 0.55, r * 0.4, r * 0.45);
  ctx.fillRect(r * 0.15, r * 0.55, r * 0.4, r * 0.45);
  ctx.fillStyle = "#2f2112";
  ctx.fillRect(-r * 0.55, r * 0.92, r * 0.5, r * 0.12);
  ctx.fillRect(r * 0.15, r * 0.92, r * 0.5, r * 0.12);
  ctx.save();
  ctx.translate(-r * 0.95, -r * 0.35);
  ctx.rotate(step * 0.18);
  ctx.fillStyle = "#6b4e2e";
  ctx.fillRect(-6, -4, 12, r * 0.95);
  ctx.restore();
  ctx.save();
  ctx.translate(r * 0.95, -r * 0.35);
  ctx.rotate(-step * 0.18);
  ctx.fillStyle = "#6b4e2e";
  ctx.fillRect(-6, -4, 12, r * 0.95);
  ctx.restore();
  // Stone body
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, "#8a6a44");
  g.addColorStop(0.55, "#7a5a3a");
  g.addColorStop(1, "#4a3520");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-r + 8, -r);
  ctx.lineTo(r - 8, -r);
  ctx.quadraticCurveTo(r, -r, r, -r + 8);
  ctx.lineTo(r, r * 0.6);
  ctx.quadraticCurveTo(r, r * 0.75, r - 8, r * 0.75);
  ctx.lineTo(-r + 8, r * 0.75);
  ctx.quadraticCurveTo(-r, r * 0.75, -r, r * 0.6);
  ctx.lineTo(-r, -r + 8);
  ctx.quadraticCurveTo(-r, -r, -r + 8, -r);
  ctx.closePath();
  ctx.fill();
  darkOutline(ctx);
  // Cracks + moss + highlight
  ctx.strokeStyle = "rgba(25,14,4,0.65)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, -r * 0.7);
  ctx.lineTo(-r * 0.15, -r * 0.25);
  ctx.lineTo(-r * 0.4, 0);
  ctx.moveTo(r * 0.35, -r * 0.6);
  ctx.lineTo(r * 0.2, -r * 0.1);
  ctx.lineTo(r * 0.45, r * 0.3);
  ctx.stroke();
  ctx.fillStyle = "#5a8a2e";
  ctx.beginPath();
  ctx.ellipse(-r * 0.45, -r * 0.82, r * 0.32, r * 0.16, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.4, -r * 0.85, r * 0.26, r * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.55, r * 0.28, r * 0.12, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Rock shoulders + glowing orange eyes
  ctx.fillStyle = "#5f452a";
  ctx.beginPath();
  ctx.arc(-r * 0.92, -r * 0.55, 8, 0, Math.PI * 2);
  ctx.arc(r * 0.92, -r * 0.55, 8, 0, Math.PI * 2);
  ctx.fill();
  darkOutline(ctx);
  for (const ex of [-r * 0.35, r * 0.35]) {
    ctx.save();
    ctx.shadowColor = "#ff7b1c";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ff9d2e";
    ctx.beginPath();
    ctx.arc(ex, -r * 0.35, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex - 1, -r * 0.35 - 1, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#2d1d0c";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, r * 0.25);
  ctx.lineTo(r * 0.3, r * 0.25);
  ctx.stroke();
  ctx.restore();
}

export function drawWisp(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, wobble: number) {
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 5 + wobble) * 2);
  softShadow(ctx, 0, r * 1.25, r * 0.8, r * 0.22, 0.22);
  const flick = 1 + Math.sin(time * 9 + wobble) * 0.06 + Math.sin(time * 17 + wobble) * 0.03;
  ctx.save();
  ctx.scale(flick, flick);
  ctx.globalAlpha = 0.85 + Math.sin(time * 11) * 0.1;
  // Trailing sparks
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = "rgba(255,217,59,0.7)";
    ctx.beginPath();
    ctx.arc(-Math.sin(time * 6 + i) * 4 - i * 3, r * 0.6 + i * 4 + Math.sin(time * 8 + i * 2) * 3, 2.2 - i * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Wispy tail — sine-wiggle
  ctx.fillStyle = "#ff9d00";
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, r * 0.4);
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    ctx.lineTo(-r * 0.6 + Math.sin(time * 8 + i) * 4 + t * r * 1.2, r * 0.4 + t * r * 0.9);
  }
  ctx.lineTo(r * 0.6, r * 0.4);
  ctx.closePath();
  ctx.fill();
  // Flame body — outer glow + core
  const glow = ctx.createRadialGradient(0, -r * 0.1, 2, 0, -r * 0.1, r * 1.9);
  glow.addColorStop(0, "#fff7b0");
  glow.addColorStop(0.45, "#ffd93b");
  glow.addColorStop(1, "rgba(255,157,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -r * 0.1, r * 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffd93b";
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.55);
  ctx.quadraticCurveTo(r * 1.05, -r * 0.2, r * 0.75, r * 0.35);
  ctx.quadraticCurveTo(0, r * 0.85, -r * 0.75, r * 0.35);
  ctx.quadraticCurveTo(-r * 1.05, -r * 0.2, 0, -r * 1.55);
  ctx.fill();
  darkOutline(ctx);
  ctx.fillStyle = "#fff6c9";
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.1, r * 0.42, r * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1200";
  ctx.beginPath();
  ctx.arc(-r * 0.28, -r * 0.15, 1.8, 0, Math.PI * 2);
  ctx.arc(r * 0.28, -r * 0.15, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

export function drawSkeleton(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, wobble: number) {
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 3 + wobble) * 1);
  softShadow(ctx, 0, r * 1.05, r * 0.9, r * 0.25);
  const walk = Math.sin(time * 8 + wobble);
  // Legs — bone segments, walk cycle
  ctx.strokeStyle = "#e8e8e8";
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-5, r * 0.45);
  ctx.lineTo(-5 + walk * 4, r * 0.75);
  ctx.lineTo(-5 + walk * 5, r * 1.05);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(5, r * 0.45);
  ctx.lineTo(5 - walk * 4, r * 0.75);
  ctx.lineTo(5 - walk * 5, r * 1.05);
  ctx.stroke();
  ctx.fillStyle = "#f5f5f5";
  ctx.beginPath();
  ctx.arc(-5 + walk * 5, r * 1.05, 3, 0, Math.PI * 2);
  ctx.arc(5 - walk * 5, r * 1.05, 3, 0, Math.PI * 2);
  ctx.fill();
  // Tattered cloak behind
  ctx.fillStyle = "#4a4a52";
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, -r * 0.2);
  ctx.lineTo(-r * 0.85, r * 0.55);
  ctx.lineTo(-r * 0.55, r * 0.45);
  ctx.lineTo(-r * 0.6, r * 0.6);
  ctx.lineTo(-r * 0.2, r * 0.5);
  ctx.lineTo(0, r * 0.62);
  ctx.closePath();
  ctx.fill();
  // Spine + ribcage — 3 curved ribs
  ctx.strokeStyle = "#e8e8e8";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.15);
  ctx.lineTo(0, r * 0.45);
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const ry = -r * 0.1 + i * 7;
    ctx.beginPath();
    ctx.ellipse(0, ry, r * 0.52 - i * 1.5, 4.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Arms — bone segments swinging opposite the legs
  ctx.strokeStyle = "#e8e8e8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 0.05);
  ctx.lineTo(-r * 0.7 - walk * 3, r * 0.25);
  ctx.lineTo(-r * 0.65 - walk * 4, r * 0.45);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(r * 0.5, -r * 0.05);
  ctx.lineTo(r * 0.7 + walk * 3, r * 0.25);
  ctx.lineTo(r * 0.65 + walk * 4, r * 0.45);
  ctx.stroke();
  // Skull — white, glowing purple sockets, nose triangle, teeth
  ctx.fillStyle = "#f5f5f5";
  ctx.beginPath();
  ctx.arc(0, -r * 0.62, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  darkOutline(ctx);
  ctx.fillStyle = "#d8d8e2";
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.62 + 3, r * 0.45, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const ex of [-r * 0.26, r * 0.26]) {
    ctx.save();
    ctx.shadowColor = "#a855f7";
    ctx.shadowBlur = 9;
    ctx.fillStyle = "#5b21b6";
    ctx.beginPath();
    ctx.arc(ex, -r * 0.68, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#e9d5ff";
    ctx.beginPath();
    ctx.arc(ex - 1, -r * 0.68 - 1, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#222";
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.5);
  ctx.lineTo(-2.5, -r * 0.32);
  ctx.lineTo(2.5, -r * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#888";
  ctx.lineWidth = 1;
  for (const tx of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.moveTo(tx, -r * 0.28);
    ctx.lineTo(tx, -r * 0.15);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw a fire projectile using Ikemen sprite or fallback
 */
export function drawFireProjectile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  time: number
) {
  const sprite = getSprite('/assets/sprites/ikemen/fire/ace-sprites.png');
  if (sprite) {
    drawSprite(ctx, '/assets/sprites/ikemen/fire/ace-sprites.png', x, y, size * 2, size * 2, angle, 1, Math.cos(angle) < 0);
    return;
  }
  // Fallback programmatic fire
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 1.5);
  g.addColorStop(0, "#fff3b0");
  g.addColorStop(0.3, "#ffd93b");
  g.addColorStop(0.6, "#ff6b35");
  g.addColorStop(1, "rgba(255,107,53,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.2, size * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a water/ice projectile using Ikemen sprite or fallback
 */
export function drawWaterProjectile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  time: number
) {
  const sprite = getSprite('/assets/sprites/ikemen/water/freeza-ball.png');
  if (sprite) {
    drawSprite(ctx, '/assets/sprites/ikemen/water/freeza-ball.png', x, y, size * 2, size * 2, angle, 1, Math.cos(angle) < 0);
    return;
  }
  // Fallback programmatic water/ice
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 1.5);
  g.addColorStop(0, "#b0f0ff");
  g.addColorStop(0.5, "#2f9dff");
  g.addColorStop(1, "rgba(47,157,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.2, size * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a lightning projectile using Ikemen sprite or fallback
 */
export function drawLightningProjectile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  time: number
) {
  const sprite = getSprite('/assets/sprites/ikemen/lightning/freeza-beam.png');
  if (sprite) {
    drawSprite(ctx, '/assets/sprites/ikemen/lightning/freeza-beam.png', x, y, size * 2.5, size, angle, 1, Math.cos(angle) < 0);
    return;
  }
  // Fallback programmatic lightning
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createLinearGradient(-size * 1.5, 0, size * 1.5, 0);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.5, "#facc15");
  g.addColorStop(1, "rgba(250,204,21,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-size * 1.5, -size * 0.3);
  ctx.lineTo(0, -size * 0.6);
  ctx.lineTo(size * 1.5, -size * 0.3);
  ctx.lineTo(size * 1.5, size * 0.3);
  ctx.lineTo(0, size * 0.6);
  ctx.lineTo(-size * 1.5, size * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draw an energy/ki blast projectile using Ikemen sprite or fallback
 */
export function drawEnergyProjectile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  time: number,
  element: 'fire' | 'water' | 'lightning' | 'energy' = 'energy'
) {
  // Try element-specific sprite first
  let spritePath = '/assets/sprites/ikemen/energy/zam-energy.png';
  if (element === 'fire') spritePath = '/assets/sprites/ikemen/fire/ace-sprites.png';
  else if (element === 'water') spritePath = '/assets/sprites/ikemen/water/freeza-ball.png';
  else if (element === 'lightning') spritePath = '/assets/sprites/ikemen/lightning/freeza-beam.png';
  
  const sprite = getSprite(spritePath);
  if (sprite) {
    const w = element === 'lightning' ? size * 2.5 : size * 2;
    const h = element === 'lightning' ? size : size * 2;
    drawSprite(ctx, spritePath, x, y, w, h, angle, 1, Math.cos(angle) < 0);
    return;
  }
  // Fallback
  drawEnergyProjectile(ctx, x, y, angle, size, time, element);
}

/**
 * Draw an explosion/burst effect using Ikemen sprite or fallback
 */
export function drawExplosion(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  time: number,
  element: 'fire' | 'water' | 'lightning' | 'energy' = 'energy'
) {
  const progress = Math.min(1, time * 3);
  if (progress >= 1) return;
  
  const sprite = getSprite('/assets/sprites/ikemen/energy/buu-burst.png');
  if (sprite) {
    const alpha = 1 - progress;
    drawSprite(ctx, '/assets/sprites/ikemen/energy/buu-burst.png', x, y, radius * 2, radius * 2, 0, alpha);
    return;
  }
  // Fallback programmatic explosion
  ctx.save();
  ctx.translate(x, y);
  const alpha = 1 - progress;
  const g = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius);
  const color = element === 'fire' ? '#ff6b35' : element === 'water' ? '#2f9dff' : element === 'lightning' ? '#facc15' : '#b06bff';
  g.addColorStop(0, `${color}ff`);
  g.addColorStop(0.5, `${color}88`);
  g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(0, 0, radius * progress, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

/**
 * Draw a hit impact effect using Ikemen sprite or fallback
 */
export function drawHitImpact(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  element: 'fire' | 'water' | 'lightning' | 'energy' = 'energy'
) {
  const spritePath = element === 'fire' 
    ? '/assets/sprites/ikemen/fire/charge.png'
    : element === 'water'
      ? '/assets/sprites/ikemen/water/freeza-ball.png'
      : element === 'lightning'
        ? '/assets/sprites/ikemen/lightning/notation-repeat.png'
        : '/assets/sprites/ikemen/energy/zam-energy.png';
  
  const sprite = getSprite(spritePath);
  if (sprite) {
    drawSprite(ctx, spritePath, x, y, size * 1.5, size * 1.5, angle, 0.8, Math.cos(angle) < 0);
    return;
  }
  // Fallback programmatic impact
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 1.5);
  const color = element === 'fire' ? '#ff6b35' : element === 'water' ? '#2f9dff' : element === 'lightning' ? '#facc15' : '#b06bff';
  g.addColorStop(0, `${color}ff`);
  g.addColorStop(0.5, `${color}88`);
  g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.2, size * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
