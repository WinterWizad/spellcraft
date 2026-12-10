import { spellColors, type ElementId, type ForgedSpell } from "../shared/forgedSpell";
import { buildDense, dotDistances, pointAtDist, type DensePt, type DotEvent } from "../shared/path";
import type { PathNode } from "../shared/spellLook";
import { TREES } from "./arena";
import { playSound } from "./sound";
import { emitChain, emitImpact, emitRing } from "./spellFx";
import type { Enemy, GameState } from "./types";

/** Forged spells are normalised to roughly this path length in the arena. */
const CAST_LENGTH = 340;
const CAST_SPEED = 560;
const TARGET_RANGE = 620;

export function burst(g: GameState, x: number, y: number, color: string, n: number, speed = 120) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 30 + Math.random() * speed;
    g.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: 0.45 + Math.random() * 0.35,
      max: 0.8,
      color,
      size: 2 + Math.random() * 3,
    });
  }
}

export function damageEnemy(g: GameState, e: Enemy, dmg: number, kx = 0, ky = 0, slow = 0) {
  if (e.hp <= 0) return;
  e.hp -= dmg;
  e.flash = 0.12;
  e.knockX += kx;
  e.knockY += ky;
  if (slow) e.slowUntil = g.time + slow;
  g.floats.push({
    x: e.x,
    y: e.y - e.radius - 8,
    text: String(Math.round(dmg)),
    life: 0.75,
    color: "#f6c945",
  });
  burst(g, e.x, e.y, "#ffd76b", 4, 70);
  playSound("hit");
  if (e.hp <= 0) {
    g.kills += 1;
    g.score += e.score;
    const deathColor =
      e.kind === "slime" ? "#ff8c2e" : e.kind === "golem" ? "#8a5a2e" : e.kind === "wisp" ? "#ffe66d" : "#f1f1f1";
    burst(g, e.x, e.y, deathColor, 22, 180);
    g.shake = Math.max(g.shake, e.kind === "golem" ? 8 : 4);
    playSound("death");
    if (g.novas.length || g.casts.length) g.slowUntil = g.time + 0.15;
    g.enemies = g.enemies.filter((x) => x.id !== e.id);
  }
}

/** Element identity: same damage, different reaction. */
export function applyElementEffects(
  g: GameState,
  e: Enemy,
  dmg: number,
  dx: number,
  dy: number,
  elements: ElementId[]
) {
  if (this_isDead(e)) return;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;

  if (elements.includes("Fire")) {
    e.knockX += ux * 300;
    e.knockY += uy * 300;
    e.burnLeft = 2;
    e.burnNext = g.time + 0.45;
    e.burnDmg = Math.max(3, Math.round(dmg * 0.16));
    burst(g, e.x, e.y, "#ff6b35", 8, 110);
  }
  if (elements.includes("Earth")) {
    e.knockX += ux * 470;
    e.knockY += uy * 470 - 120;
    g.shake = Math.max(g.shake, 5);
    burst(g, e.x, e.y + e.radius * 0.6, "#a16207", 10, 140);
  }
  if (elements.includes("Water")) {
    e.slowUntil = Math.max(e.slowUntil, g.time + 1.6);
    burst(g, e.x, e.y, "#60a5fa", 8, 100);
  }
  if (elements.includes("Air")) {
    for (const other of g.enemies) {
      if (other.id === e.id) continue;
      const ox = other.x - e.x;
      const oy = other.y - e.y;
      const od = Math.hypot(ox, oy);
      if (od < 95 && od > 1) {
        other.knockX += (ox / od) * 240;
        other.knockY += (oy / od) * 240;
      }
    }
    burst(g, e.x, e.y, "#67e8f9", 8, 150);
  }
  if (elements.includes("Lightning")) {
    e.stunUntil = Math.max(e.stunUntil, g.time + 0.9);
    const chain = g.enemies
      .filter((o) => o.id !== e.id)
      .map((o) => ({ o, d: Math.hypot(o.x - e.x, o.y - e.y) }))
      .filter((x) => x.d < 150)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    emitChain(g, { x: e.x, y: e.y }, chain.map(({ o }) => ({ x: o.x, y: o.y })));
    for (const { o } of chain) {
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        g.particles.push({
          x: e.x + (o.x - e.x) * t + (Math.random() - 0.5) * 14,
          y: e.y + (o.y - e.y) * t + (Math.random() - 0.5) * 14,
          vx: 0,
          vy: 0,
          life: 0.25,
          max: 0.25,
          color: "#facc15",
          size: 2,
        });
      }
      damageEnemy(g, o, Math.max(3, Math.round(dmg * 0.4)), 0, 0);
    }
  }
}

// Small guard so an enemy removed by an earlier chain hit is not re-touched.
function this_isDead(e: Enemy) {
  return e.hp <= 0;
}

export function resolveTarget(g: GameState): Enemy | null {
  const current = g.enemies.find((e) => e.id === g.targetId);
  if (current) return current;
  let best: Enemy | null = null;
  let bestD = TARGET_RANGE;
  for (const e of g.enemies) {
    const d = Math.hypot(e.x - g.player.x, e.y - g.player.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

export function cycleTarget(g: GameState) {
  if (!g.enemies.length) {
    g.targetId = null;
    return;
  }
  const sorted = [...g.enemies].sort(
    (a, b) =>
      Math.hypot(a.x - g.player.x, a.y - g.player.y) - Math.hypot(b.x - g.player.x, b.y - g.player.y)
  );
  const index = sorted.findIndex((e) => e.id === g.targetId);
  const next = sorted[(index + 1) % sorted.length];
  g.targetId = next.id;
  g.targetPing = g.time + 0.4;
  playSound("lock");
}

export type WorldPath = {
  pts: DensePt[];
  marks: { dist: number; event: DotEvent }[];
  nodes: PathNode[];
  total: number;
};

/**
 * Place the drawn path in the world: origin on the wizard, rotated onto the aim
 * direction, scaled to a readable arena length.
 */
export function worldPath(spell: ForgedSpell, px: number, py: number, angle: number): WorldPath | null {
  const dense = buildDense(spell.dots);
  if (dense.length < 2) return null;
  const rawTotal = dense[dense.length - 1].dist;
  if (rawTotal < 20) return null;

  const first = dense[0];
  const last = dense[dense.length - 1];
  const baseAngle = Math.atan2(last.y - first.y, last.x - first.x);
  const rot = angle - baseAngle;
  const scale = Math.max(0.4, Math.min(1.9, CAST_LENGTH / rawTotal));
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);

  const pts: DensePt[] = dense.map((p) => {
    const lx = (p.x - first.x) * scale;
    const ly = (p.y - first.y) * scale;
    return {
      x: px + lx * cos - ly * sin,
      y: py + lx * sin + ly * cos,
      size: p.size * scale,
      seg: p.seg,
      dist: p.dist * scale,
    };
  });

  const nodeMarks = dotDistances(spell.dots, dense);
  const marks = nodeMarks
    .filter((m) => m.event !== "none")
    .map((m) => ({ dist: m.dist * scale, event: m.event }));

  // Authored dots become visible nodes on the path, sized from the drawing.
  const nodes: PathNode[] = nodeMarks.map((m) => {
    const dot = spell.dots.find((d) => d.id === m.id);
    const at = pointAtDist(pts, m.dist * scale);
    return {
      x: at.x,
      y: at.y,
      size: (dot?.size ?? 18) * scale,
      dist: m.dist * scale,
      event: m.event,
    };
  });

  return { pts, marks, nodes, total: rawTotal * scale };
}

export function spawnForgedCast(g: GameState, spell: ForgedSpell, angle: number): boolean {
  const p = g.player;
  const path = worldPath(spell, p.x, p.y, angle);
  if (!path) return false;
  const { primary, secondary } = spellColors(spell);
  g.casts.push({
    id: g.nextId++,
    spell,
    pts: path.pts,
    marks: path.marks,
    nodes: path.nodes,
    total: path.total,
    dist: 0,
    speed: CAST_SPEED,
    primary,
    secondary,
    elements: spell.elements,
    damage: spell.stats.damage,
    hitIds: [],
    mineT: 0,
    minePos: null,
    fired: [],
    alive: true,
  });
  return true;
}

function directionAt(pts: DensePt[], dist: number) {
  const a = pointAtDist(pts, Math.max(0, dist - 8));
  const b = pointAtDist(pts, dist);
  const len = Math.max(0.001, Math.hypot(b.x - a.x, b.y - a.y));
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}

export function updateCasts(g: GameState, dt: number) {
  for (const c of g.casts) {
    if (!c.alive) continue;

    // A mine beat parks the orb, arms, then blasts.
    if (c.minePos) {
      c.mineT -= dt;
      if (c.mineT <= 0) {
        const { x, y } = c.minePos;
        burst(g, x, y, c.primary, 26, 240);
        burst(g, x, y, "#ff8c2e", 12, 160);
        emitImpact(g, x, y, 0, c.elements.length ? c.elements : ["Earth"], 26);
        emitRing(g, x, y, c.elements.length ? c.elements : ["Earth"], 20, 0.55);
        g.shake = Math.max(g.shake, 7);
        playSound("boom");
        for (const e of [...g.enemies]) {
          const d = Math.hypot(e.x - x, e.y - y);
          if (d < 95) {
            const dx = (e.x - x) / Math.max(1, d);
            const dy = (e.y - y) / Math.max(1, d);
            damageEnemy(g, e, c.damage * 0.9, dx * 280, dy * 280);
            if (e.hp > 0) applyElementEffects(g, e, c.damage * 0.9, dx, dy, c.elements);
          }
        }
        c.alive = false;
      }
      continue;
    }

    const prev = c.dist;
    c.dist = Math.min(c.total, c.dist + c.speed * dt);

    // Trigger beats crossed on this step.
    c.marks.forEach((mark, index) => {
      if (c.fired.includes(index)) return;
      if (prev < mark.dist && c.dist >= mark.dist) {
        c.fired.push(index);
        const at = pointAtDist(c.pts, mark.dist);

        if (mark.event === "split") {
          const dir = directionAt(c.pts, mark.dist);
          const base = Math.atan2(dir.y, dir.x);
          for (const off of [-0.38, 0, 0.38]) {
            const a = base + off;
            g.projectiles.push({
              id: g.nextId++,
              spell: -1,
              x: at.x,
              y: at.y,
              vx: Math.cos(a) * 430,
              vy: Math.sin(a) * 430,
              life: 0,
              maxLife: 1,
              traveled: 0,
              radius: 8,
              damage: Math.max(3, c.damage * 0.35),
              angle: a,
              hitIds: [...c.hitIds],
              seed: Math.random() * 10,
              gen: 1,
              color: c.primary,
              elements: c.elements,
            });
          }
          burst(g, at.x, at.y, c.primary, 8, 90);
          emitImpact(g, at.x, at.y, base, c.elements, 13);
          playSound("split");
        }

        if (mark.event === "mine") {
          c.minePos = { x: at.x, y: at.y };
          c.mineT = 0.9;
          c.dist = mark.dist;
          emitRing(g, at.x, at.y, c.elements, 16, 0.5);
          playSound("tick");
        }

        if (mark.event === "burst") {
          g.novas.push({
            x: at.x,
            y: at.y,
            radius: 12,
            maxRadius: 110,
            damage: 0,
            hitIds: [],
            life: 0.35,
            color: c.primary,
          });
          burst(g, at.x, at.y, c.primary, 18, 200);
          emitImpact(g, at.x, at.y, 0, c.elements, 22);
          emitRing(g, at.x, at.y, c.elements, 16, 0.5);
          g.shake = Math.max(g.shake, 4);
          playSound("boom");
          for (const e of [...g.enemies]) {
            const d = Math.hypot(e.x - at.x, e.y - at.y);
            if (d < 100) {
              const dx = (e.x - at.x) / Math.max(1, d);
              const dy = (e.y - at.y) / Math.max(1, d);
              damageEnemy(g, e, c.damage * 0.9, dx * 200, dy * 200);
              if (e.hp > 0) applyElementEffects(g, e, c.damage * 0.9, dx, dy, c.elements);
            }
          }
        }
      }
    });

    if (c.minePos) continue;

    const pos = pointAtDist(c.pts, c.dist);
    if (TREES.some((t) => Math.hypot(pos.x - t.x, pos.y - t.y) < 26)) {
      burst(g, pos.x, pos.y, "#d8b26a", 10, 110);
      c.alive = false;
      continue;
    }

    for (const e of [...g.enemies]) {
      if (c.hitIds.includes(e.id)) continue;
      if (Math.hypot(e.x - pos.x, e.y - pos.y) < e.radius + 14) {
        c.hitIds.push(e.id);
        const dir = directionAt(c.pts, c.dist);
        damageEnemy(g, e, c.damage, dir.x * 160, dir.y * 160);
        if (e.hp > 0) applyElementEffects(g, e, c.damage, dir.x, dir.y, c.elements);
        burst(g, pos.x, pos.y, c.primary, 14, 150);
        emitImpact(g, pos.x, pos.y, Math.atan2(dir.y, dir.x), c.elements, 15);
        c.alive = false;
        break;
      }
    }

    if (c.dist >= c.total) {
      burst(g, pos.x, pos.y, c.primary, 8, 90);
      emitImpact(g, pos.x, pos.y, 0, c.elements, 12);
      c.alive = false;
    }
  }

  g.casts = g.casts.filter((c) => c.alive);
}
