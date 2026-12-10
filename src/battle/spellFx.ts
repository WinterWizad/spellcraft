/**
 * Battle-side spell rendering.
 *
 * Every preset gets its own silhouette; the forged path keeps the authored
 * shape. All of the actual shapes live in `shared/spellLook.ts` so the Forge
 * preview and the spell-bar icons draw the same thing the arena does.
 */

import type { ElementId } from "../shared/forgedSpell";
import { pointAtDist } from "../shared/path";
import {
  drawElementHead,
  drawElementImpact,
  drawForgedPath,
  drawMinePod,
  drawPresetShape,
  drawSplitBolt,
  paletteFor,
  secondaryPalette,
} from "../shared/spellLook";
import {
  drawFireProjectile,
  drawWaterProjectile,
  drawLightningProjectile,
  drawEnergyProjectile,
  drawExplosion,
  drawHitImpact,
  preloadSprites,
} from "./art";
import type { FxEvent, GameState, Nova, Projectile } from "./types";

export { preloadSprites };

const TAU = Math.PI * 2;
const FX_CAP = 60;
const FX_LIFE = 0.72;

/** Visual element identity for each preset. Damage never reads this. */
export function presetElements(slot: number): ElementId[] {
  switch (slot) {
    case 1:
    case 2:
      return ["Fire"];
    case 3:
    case 4:
      return ["Water"];
    case 5:
    case 6:
      return ["Earth"];
    case 7:
      return ["Lightning"];
    case 8:
      return ["Air"];
    default:
      return [];
  }
}

function pushFx(g: GameState, fx: FxEvent) {
  g.fx.push(fx);
  if (g.fx.length > FX_CAP) g.fx.splice(0, g.fx.length - FX_CAP);
}

export function emitImpact(
  g: GameState,
  x: number,
  y: number,
  angle: number,
  elements: ElementId[],
  size = 16
) {
  const pal = paletteFor(elements);
  const primaryElement = elements[0] ?? "energy";
  pushFx(g, {
    kind: "impact",
    x,
    y,
    angle,
    age: 0,
    life: FX_LIFE,
    size,
    elements,
    color: pal.main,
    seed: Math.random() * 100,
    element: primaryElement,
  });
}

/**
 * Expanding ring. With `arc` it becomes a direction-facing muzzle burst, so a
 * cast leaves a flash at the wand instead of a bubble the spell has to fight.
 */
export function emitRing(
  g: GameState,
  x: number,
  y: number,
  elements: ElementId[],
  size = 12,
  life = 0.42,
  angle = 0,
  arc = 0
) {
  const pal = paletteFor(elements);
  pushFx(g, {
    kind: "ring",
    x,
    y,
    angle,
    age: 0,
    life,
    size,
    elements,
    color: pal.light,
    seed: Math.random() * 100,
    arc,
  });
}

/** Explosion effect - expanding burst with element-specific sprite. */
export function emitExplosion(
  g: GameState,
  x: number,
  y: number,
  radius: number,
  element: ElementId = "Arcane"
) {
  pushFx(g, {
    kind: "explosion",
    x,
    y,
    angle: 0,
    age: 0,
    life: 0.8,
    size: radius,
    elements: [element],
    color: paletteFor([element]).main,
    seed: Math.random() * 100,
    element,
  });
}

/** Lightning chain arcs between an enemy and its neighbours. */
export function emitChain(g: GameState, from: { x: number; y: number }, targets: { x: number; y: number }[]) {
  if (!targets.length) return;
  const points = targets.map((to) => {
    const pts: { x: number; y: number }[] = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const jitter = i === 0 || i === steps ? 0 : 10;
      pts.push({
        x: from.x + (to.x - from.x) * t + (Math.random() - 0.5) * jitter,
        y: from.y + (to.y - from.y) * t + (Math.random() - 0.5) * jitter,
      });
    }
    return pts;
  });
  pushFx(g, {
    kind: "chain",
    x: from.x,
    y: from.y,
    angle: 0,
    age: 0,
    life: 0.3,
    size: 0,
    elements: ["Lightning"],
    color: "#facc15",
    seed: Math.random() * 100,
    points,
  });
}

export function updateFx(g: GameState, dt: number) {
  for (const f of g.fx) f.age += dt;
  g.fx = g.fx.filter((f) => f.age < f.life);
  if (g.fx.length > FX_CAP) g.fx.splice(0, g.fx.length - FX_CAP);
}

// ---------------------------------------------------------------------------
// Projectiles

export function drawProjectiles(ctx: CanvasRenderingContext2D, g: GameState) {
  for (const pr of g.projectiles) {
    // Unified projectiles (spell === -3): element sprite + motion trail
    if (pr.spell === -3) {
      const element = pr.elements?.[0] ?? "Arcane";
      const speed = Math.hypot(pr.vx, pr.vy) || 1;
      const ux = pr.vx / speed;
      const uy = pr.vy / speed;
      const r = Math.max(10, pr.radius * 1.6);

      for (let i = 3; i >= 1; i--) {
        const back = i * r * 0.7;
        ctx.globalAlpha = 0.12 * (4 - i);
        drawSpriteForElement(ctx, element, pr.x - ux * back, pr.y - uy * back, pr.angle, r * (1 - i * 0.12), g.time);
      }
      ctx.globalAlpha = 1;
      drawSpriteForElement(ctx, element, pr.x, pr.y, pr.angle, r, g.time);
      continue;
    }

    // Component spells (spell === -1) - handled by componentCombat
    if (pr.spell === -1) {
      drawSplitBolt(ctx, pr.x, pr.y, pr.angle, Math.max(5, pr.radius * 0.9), pr.color ?? "#a855f7", "#f3ddff");
      continue;
    }

    // Preset spells (0-9) - use sprite-based drawing
    const element = presetElements(pr.spell)[0] ?? "Fire";
    const s = pr.radius;
    const speed = Math.hypot(pr.vx, pr.vy) || 1;
    const ux = pr.vx / speed;
    const uy = pr.vy / speed;

    // Fading ghosts behind the body: a trail that reads as motion, not an orb.
    for (let i = 3; i >= 1; i--) {
      const back = i * (pr.spell === 5 ? pr.radius * 0.5 : pr.radius * 0.85);
      ctx.globalAlpha = 0.1 * (4 - i);
      drawPresetShape(
        ctx,
        pr.spell,
        pr.x - ux * back,
        pr.y - uy * back,
        pr.radius * (1 - i * 0.1),
        pr.angle,
        g.time - i * 0.02,
        pr.seed + i
      );
    }
    ctx.globalAlpha = 1;

    // Draw main projectile with sprite
    switch (element) {
      case "Fire":
        drawFireProjectile(ctx, pr.x, pr.y, pr.angle, pr.radius, g.time);
        break;
      case "Water":
        drawWaterProjectile(ctx, pr.x, pr.y, pr.angle, pr.radius, g.time);
        break;
      case "Lightning":
        drawLightningProjectile(ctx, pr.x, pr.y, pr.angle, pr.radius, g.time);
        break;
      default:
        // Earth, Air, Arcane - use energy sprite
        drawEnergyProjectile(ctx, pr.x, pr.y, pr.angle, pr.radius, g.time, "energy");
        break;
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------
// Mines / novas

export function drawMines(ctx: CanvasRenderingContext2D, g: GameState) {
  for (const m of g.mines) {
    drawMinePod(ctx, m.x, m.y, 10, m.arm <= 0, g.time, m.color ?? "#7ac74f");
  }
}

function drawNova(ctx: CanvasRenderingContext2D, g: GameState, n: Nova) {
  const fade = Math.max(0, Math.min(1, n.life / 0.65));
  ctx.save();
  ctx.strokeStyle = n.color ?? "#f6c945";
  ctx.globalAlpha = 0.9 * fade;
  ctx.lineWidth = 7 * fade + 1;
  ctx.beginPath();
  ctx.arc(n.x, n.y, n.radius, 0, TAU);
  ctx.stroke();

  ctx.globalAlpha = 0.65 * fade;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#fff3c4";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + g.time * 2;
    const r0 = n.radius * 0.86;
    const r1 = n.radius * 0.98;
    ctx.beginPath();
    ctx.moveTo(n.x + Math.cos(a) * r0, n.y + Math.sin(a) * r0);
    ctx.lineTo(n.x + Math.cos(a) * r1, n.y + Math.sin(a) * r1);
    ctx.stroke();
  }

  ctx.globalAlpha = 0.1 * fade;
  ctx.fillStyle = n.color ?? "#f6c945";
  ctx.beginPath();
  ctx.arc(n.x, n.y, n.radius, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawNovas(ctx: CanvasRenderingContext2D, g: GameState) {
  for (const n of g.novas) drawNova(ctx, g, n);
}

// ---------------------------------------------------------------------------
// Forged casts

export function drawCastsFx(ctx: CanvasRenderingContext2D, g: GameState) {
  for (const c of g.casts) {
    drawForgedPath(ctx, c.pts, c.nodes, c.dist, c.primary, c.secondary, true);

    if (c.minePos) {
      const armed = c.mineT < 0.45;
      drawMinePod(ctx, c.minePos.x, c.minePos.y, 10, armed, g.time, c.primary);
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = "#f6c945";
      ctx.lineWidth = 2;
      const arc = Math.max(0.08, 1 - c.mineT / 0.9);
      ctx.beginPath();
      ctx.arc(c.minePos.x, c.minePos.y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * arc);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    const head = pointAtDist(c.pts, c.dist);
    const ahead = pointAtDist(c.pts, Math.min(c.total, c.dist + 8));
    const angle = Math.atan2(ahead.y - head.y, ahead.x - head.x);
    const size = Math.min(15, Math.max(7, head.size * 0.4));
    drawElementHead(ctx, head.x, head.y, angle, size, c.elements, g.time, c.id);
  }
}

// ---------------------------------------------------------------------------

// Helper to map ElementId to sprite-compatible element
function mapElementForSprite(element: ElementId): 'fire' | 'water' | 'lightning' | 'energy' {
  switch (element) {
    case "Fire": return "fire";
    case "Water": return "water";
    case "Lightning": return "lightning";
    case "Earth": return "energy";
    case "Air": return "energy";
    case "Arcane": return "energy";
    default: return "energy";
  }
}

/** Draw a projectile using the element's Ikemen sprite (with programmatic fallback). */
function drawSpriteForElement(
  ctx: CanvasRenderingContext2D,
  element: ElementId,
  x: number,
  y: number,
  angle: number,
  radius: number,
  time: number
) {
  switch (element) {
    case "Fire":
      drawFireProjectile(ctx, x, y, angle, radius, time);
      break;
    case "Water":
      drawWaterProjectile(ctx, x, y, angle, radius, time);
      break;
    case "Lightning":
      drawLightningProjectile(ctx, x, y, angle, radius, time);
      break;
    default:
      drawEnergyProjectile(ctx, x, y, angle, radius, time, "energy");
      break;
  }
}

export function drawFx(ctx: CanvasRenderingContext2D, g: GameState) {
  for (const f of g.fx) {
    if (f.kind === "impact") {
      // Use new sprite-based hit impact
      drawHitImpact(ctx, f.x, f.y, f.angle, f.size, mapElementForSprite(f.elements[0] ?? "Arcane"));
      if (f.elements[1]) {
        drawHitImpact(ctx, f.x, f.y, f.angle, f.size, mapElementForSprite(f.elements[1]));
      }
    } else if (f.kind === "explosion") {
      // New sprite-based explosion
      drawExplosion(ctx, f.x, f.y, f.size, f.age, mapElementForSprite(f.element ?? "Arcane"));
    } else if (f.kind === "ring") {
      const t = Math.min(1, f.age / f.life);
      const directional = (f.arc ?? 0) > 0;
      const sweep = f.arc ?? TAU;
      const r = f.size + t * f.size * (directional ? 2.2 : 3.4);
      const from = directional ? f.angle - sweep / 2 : 0;
      const to = directional ? f.angle + sweep / 2 : TAU;
      ctx.save();
      ctx.globalAlpha = (1 - t) * (directional ? 0.8 : 0.75);
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 3 * (1 - t) + 0.8;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, from, to);
      ctx.stroke();
      ctx.globalAlpha = (1 - t) * 0.45;
      ctx.lineWidth = 1.4;
      const ticks = directional ? 3 : 6;
      for (let i = 0; i < ticks; i++) {
        const a = directional
          ? from + ((i + 0.5) / ticks) * sweep
          : (i / ticks) * TAU + t * 1.5;
        ctx.beginPath();
        ctx.moveTo(f.x + Math.cos(a) * r * 0.7, f.y + Math.sin(a) * r * 0.7);
        ctx.lineTo(f.x + Math.cos(a) * r * 1.1, f.y + Math.sin(a) * r * 1.1);
        ctx.stroke();
      }
      ctx.restore();
    } else if (f.kind === "chain" && f.points) {
      const t = Math.min(1, f.age / f.life);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 10;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 3;
      for (const pts of f.points) {
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#fffbd1";
      ctx.lineWidth = 1.2;
      for (const pts of f.points) {
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
