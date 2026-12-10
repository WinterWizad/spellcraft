import type { ForgedSpell } from "../shared/forgedSpell";
import { H, TREES, W, drawArena, inRiver, onBridge } from "./arena";
import {
  ENEMY_WIZARD_PALETTE,
  PLAYER_PALETTE,
  drawGolem,
  drawSkeleton,
  drawSlime,
  drawWisp,
  drawWizard,
} from "./art";
import { burst, damageEnemy, resolveTarget, spawnForgedCast, updateCasts } from "./combat";
import { ENEMY_STATS, resolveSlot, waveComposition } from "./content";
import { playSound } from "./sound";
import {
  drawCastsFx,
  drawFx,
  drawMines,
  drawNovas,
  drawProjectiles,
  emitImpact,
  emitRing,
  emitExplosion,
  presetElements,
  preloadSprites,
  updateFx,
} from "./spellFx";

export { preloadSprites };
import {
  castComponentSpell,
  updateComponentProjectiles,
  updateComponentAuras,
  drawComponentAuras,
} from "./componentCombat";
import {
  castUnifiedSpell,
  updateUnifiedProjectiles,
  updateUnifiedAuras,
  drawUnifiedAuras,
} from "./unifiedCombat";
import { getSpellForSlot, type ComponentSpell } from "../shared/componentSpell";
import { getUnifiedSpellForSlot, type UnifiedSpell } from "../shared/unifiedSpell";
import type { Enemy, GameState, Projectile, SlotId } from "./types";

export const MOUSE_DEADZONE = 34;
export const BASE_SPEED = 228;
export const DASH_TIME = 0.22;
export const DASH_SPEED = 820;
export const DASH_CD = 0.9;
export const DASH_IFRAME = 0.2;

export function dash(g: GameState) {
  if (!g.running || g.over) return;
  const p = g.player;
  if (p.dashCd > 0) return;
  let dx = g.moveDir.x;
  let dy = g.moveDir.y;
  if (!dx && !dy) {
    dx = Math.cos(p.face);
    dy = Math.sin(p.face);
  }
  const len = Math.max(0.001, Math.hypot(dx, dy));
  p.dashX = dx / len;
  p.dashY = dy / len;
  p.dashT = DASH_TIME;
  p.dashCd = DASH_CD;
  p.iframe = DASH_IFRAME;
  playSound("dash");
  burst(g, p.x, p.y, "#b45cff", 10, 120);
}

function moveWithCollision(p: { x: number; y: number }, stepX: number, stepY: number) {
  p.x = Math.max(22, Math.min(W - 22, p.x + stepX));
  p.y = Math.max(28, Math.min(H - 28, p.y + stepY));
  for (const t of TREES) {
    const dx = p.x - t.x;
    const dy = p.y - t.y;
    const d = Math.hypot(dx, dy);
    if (d < 30 && d > 0.01) {
      p.x = t.x + (dx / d) * 30;
      p.y = t.y + (dy / d) * 30;
    }
  }
}

export function update(g: GameState, dt: number) {
  g.time += dt;
  const p = g.player;
  if (g.over) return;

  p.dashCd = Math.max(0, p.dashCd - dt);
  p.iframe = Math.max(0, p.iframe - dt);
  p.hurtCd = Math.max(0, p.hurtCd - dt);

  // ---------------- movement: mouse steers the sprint, WASD overrides ----------
  let mx = 0;
  let my = 0;
  if (g.keys.has("KeyA") || g.keys.has("ArrowLeft")) mx -= 1;
  if (g.keys.has("KeyD") || g.keys.has("ArrowRight")) mx += 1;
  if (g.keys.has("KeyW") || g.keys.has("ArrowUp")) my -= 1;
  if (g.keys.has("KeyS") || g.keys.has("ArrowDown")) my += 1;

  if (mx || my) {
    const len = Math.hypot(mx, my) || 1;
    mx /= len;
    my /= len;
    g.moveDir = { x: mx, y: my };
  } else {
    const dx = g.mouse.x - p.x;
    const dy = g.mouse.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > MOUSE_DEADZONE) {
      mx = dx / d;
      my = dy / d;
      g.moveDir = { x: mx, y: my };
    }
  }

  let speed = BASE_SPEED;
  if (inRiver(p.x, p.y)) speed *= 0.62;
  if (onBridge(p.x, p.y)) speed = BASE_SPEED + 14;

  if (p.dashT > 0) {
    const t = p.dashT / DASH_TIME;
    const dashSpeed = DASH_SPEED * (0.4 + 0.6 * t);
    moveWithCollision(p, p.dashX * dashSpeed * dt, p.dashY * dashSpeed * dt);
    p.dashT = Math.max(0, p.dashT - dt);
    g.particles.push({
      x: p.x - p.dashX * 10,
      y: p.y - p.dashY * 10,
      vx: -p.dashX * 40 + (Math.random() - 0.5) * 50,
      vy: -p.dashY * 40 + (Math.random() - 0.5) * 50,
      life: 0.26,
      max: 0.26,
      color: "#b45cff",
      size: 3,
    });
  } else {
    moveWithCollision(p, mx * speed * dt, my * speed * dt);
  }

  if (p.infiniteMana) {
    p.mana = p.maxMana;
  } else {
    p.mana = Math.min(p.maxMana, p.mana + 8.5 * dt);
  }
  for (const k in g.cooldowns) g.cooldowns[Number(k)] = Math.max(0, g.cooldowns[Number(k)] - dt);

  // ---------------- waves ----------------
  if (g.wavePause > 0) {
    g.wavePause -= dt;
    if (g.wavePause <= 0) {
      g.wave += 1;
      g.spawnQueue = waveComposition(g.wave);
      g.spawnTimer = 0;
      g.message = `Wave ${g.wave} — hold the clearing!`;
      g.messageUntil = g.time + 2.2;
      playSound("drum");
    }
  }
  if (g.spawnQueue.length) {
    g.spawnTimer -= dt;
    if (g.spawnTimer <= 0) {
      g.spawnTimer = 0.55;
      const kind = g.spawnQueue.shift()!;
      const edge = Math.floor(Math.random() * 4);
      let x = 60;
      let y = 60;
      if (edge === 0) {
        x = 40 + Math.random() * (W - 80);
        y = 45;
      }
      if (edge === 1) {
        x = 40 + Math.random() * (W - 80);
        y = H - 45;
      }
      if (edge === 2) {
        x = 45;
        y = 45 + Math.random() * (H - 90);
      }
      if (edge === 3) {
        x = W - 45;
        y = 45 + Math.random() * (H - 90);
      }
      const s = ENEMY_STATS[kind];
      const hp = s.hp + (g.wave - 1) * 5;
      g.enemies.push({
        id: g.nextId++,
        kind,
        x,
        y,
        hp,
        maxHp: hp,
        speed: s.speed,
        dmg: s.dmg,
        score: s.score,
        radius: s.radius,
        slowUntil: 0,
        hurtCd: 0,
        knockX: 0,
        knockY: 0,
        flash: 0,
        wobble: Math.random() * 6,
        burnLeft: 0,
        burnNext: 0,
        burnDmg: 0,
        stunUntil: 0,
      });
    }
  } else if (g.enemies.length === 0 && g.wave > 0 && g.running) {
    if (g.wavePause <= 0) g.wavePause = 2.2;
  }

  // ---------------- enemies ----------------
  for (const e of [...g.enemies]) {
    e.flash = Math.max(0, e.flash - dt);
    e.hurtCd = Math.max(0, e.hurtCd - dt);

    if (e.burnLeft > 0 && g.time >= e.burnNext) {
      e.burnLeft -= 1;
      e.burnNext = g.time + 0.6;
      damageEnemy(g, e, e.burnDmg, 0, 0);
      if (e.hp <= 0) continue;
    }

    let sp = e.speed;
    if (g.time < e.slowUntil) sp *= 0.45;
    if (g.time < e.stunUntil) sp *= 0.12;
    if (inRiver(e.x, e.y)) sp *= 0.7;

    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    e.x += (dx / d) * sp * dt + e.knockX * dt;
    e.y += (dy / d) * sp * dt + e.knockY * dt;
    e.knockX *= Math.pow(0.001, dt);
    e.knockY *= Math.pow(0.001, dt);

    for (const t of TREES) {
      const tx = e.x - t.x;
      const ty = e.y - t.y;
      const td = Math.hypot(tx, ty);
      if (td < 28 && td > 0.01) {
        e.x = t.x + (tx / td) * 28;
        e.y = t.y + (ty / td) * 28;
      }
    }
    for (const o of g.enemies) {
      if (o.id !== e.id) {
        const ox = e.x - o.x;
        const oy = e.y - o.y;
        const od = Math.hypot(ox, oy);
        const min = e.radius + o.radius - 6;
        if (od < min && od > 0.01) {
          e.x += (ox / od) * (min - od) * 0.4;
          e.y += (oy / od) * (min - od) * 0.4;
        }
      }
    }

    if (d < e.radius + 20 && p.hurtCd <= 0 && p.iframe <= 0 && e.hurtCd <= 0) {
      if (!p.invincible) {
        p.hp -= e.dmg;
        if (p.hp <= 0) {
          p.hp = 0;
          g.over = true;
          g.running = false;
        }
      }
      p.hurtCd = 0.55;
      e.hurtCd = 0.8;
      g.shake = Math.max(g.shake, 6);
      burst(g, p.x, p.y, "#ff3b30", 10, 130);
      playSound("hurt");
    }
  }

  // ---------------- target lock ----------------
  const target = resolveTarget(g);
  g.targetId = target ? target.id : null;
  if (target) {
    p.face = Math.atan2(target.y - p.y, target.x - p.x);
  } else if (g.moveDir.x || g.moveDir.y) {
    p.face = Math.atan2(g.moveDir.y, g.moveDir.x);
  }

  // ---------------- mines ----------------
  for (const m of g.mines) {
    m.arm -= dt;
    m.life -= dt;
    const near = g.enemies.some((e) => Math.hypot(e.x - m.x, e.y - m.y) < 52);
    if ((m.arm <= 0 && near) || m.life <= 0) {
      m.exploded = true;
      const color = m.color ?? "#7ac74f";
      burst(g, m.x, m.y, color, 28, 240);
      burst(g, m.x, m.y, "#ff8c2e", 14, 160);
      emitImpact(g, m.x, m.y, 0, ["Earth"], 28);
      emitRing(g, m.x, m.y, ["Earth"], 20, 0.5);
      playSound("boom");
      g.shake = Math.max(g.shake, 7);
      const radius = m.radius ?? 95;
      const dmg = m.damage ?? 42;
      for (const e of [...g.enemies]) {
        const d = Math.hypot(e.x - m.x, e.y - m.y);
        if (d < radius) {
          const dx = (e.x - m.x) / Math.max(1, d);
          const dy = (e.y - m.y) / Math.max(1, d);
          damageEnemy(g, e, dmg, dx * 280, dy * 280);
        }
      }
    }
  }
  g.mines = g.mines.filter((m) => !m.exploded);

  // ---------------- novas ----------------
  for (const n of g.novas) {
    n.radius += 360 * dt;
    n.life -= dt;
    if (n.damage > 0) {
      for (const e of [...g.enemies]) {
        if (n.hitIds.includes(e.id)) continue;
        const dx = e.x - n.x;
        const dy = e.y - n.y;
        const d = Math.hypot(dx, dy);
        if (d < n.radius + e.radius) {
          n.hitIds.push(e.id);
          damageEnemy(g, e, n.damage, (dx / Math.max(1, d)) * 220, (dy / Math.max(1, d)) * 220);
        }
      }
    }
  }
  g.novas = g.novas.filter((n) => n.life > 0 && n.radius < n.maxRadius);

  // ---------------- projectiles ----------------
  const keep: Projectile[] = [];
  const spawned: Projectile[] = [];
  for (const pr of g.projectiles) {
    pr.life += dt;
    pr.traveled += Math.hypot(pr.vx, pr.vy) * dt;

    if (pr.spell === 9) {
      for (const e of g.enemies) {
        const d = Math.hypot(e.x - pr.x, e.y - pr.y);
        if (d < 150 && d > 1) {
          e.x += ((pr.x - e.x) / d) * 110 * dt;
          e.y += ((pr.y - e.y) / d) * 110 * dt;
        }
      }
    }

    if (pr.spell === 7) {
      const perp = pr.angle + Math.PI / 2;
      const off = Math.sin(pr.traveled * 0.055) * 62;
      pr.x += pr.vx * dt + Math.cos(perp) * off * dt;
      pr.y += pr.vy * dt + Math.sin(perp) * off * dt;
    } else {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
    }

    if (pr.spell === 4) pr.radius = Math.min(44, 18 + pr.traveled * 0.08);

    let dead =
      pr.life > pr.maxLife || pr.x < -20 || pr.x > W + 20 || pr.y < -20 || pr.y > H + 20;

    if (TREES.some((t) => Math.hypot(pr.x - t.x, pr.y - t.y) < 26)) {
      burst(g, pr.x, pr.y, "#d8b26a", 8, 90);
      dead = true;
    }

    // Split only the authored projectile. Children are gen 1 and never split,
    // and they are appended after this loop — mutating the array mid-iteration
    // used to branch 3^n inside a single frame and freeze the tab.
    if (!dead && pr.spell === 2 && pr.gen === 0 && pr.traveled > 120) {
      dead = true;
      for (const a of [-0.38, 0, 0.38]) {
        const ca = Math.cos(pr.angle + a);
        const sa = Math.sin(pr.angle + a);
        spawned.push({
          id: g.nextId++,
          spell: 2,
          x: pr.x,
          y: pr.y,
          vx: ca * 430,
          vy: sa * 430,
          life: 0.2,
          maxLife: 1.2,
          traveled: 0,
          radius: 8,
          damage: 13,
          angle: pr.angle + a,
          hitIds: [...pr.hitIds],
          seed: pr.seed,
          gen: 1,
          elements: ["Fire"],
        });
      }
      burst(g, pr.x, pr.y, "#ff8c2e", 8, 80);
      playSound("split");
    }

    if (!dead) {
      for (const e of [...g.enemies]) {
        if (pr.hitIds.includes(e.id)) continue;
        if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.radius + pr.radius) {
          pr.hitIds.push(e.id);
          const speed = Math.max(1, Math.hypot(pr.vx, pr.vy));
          const kx = pr.spell === 5 ? (pr.vx / speed) * 420 : pr.vx * 0.12;
          const ky = pr.spell === 5 ? (pr.vy / speed) * 420 : pr.vy * 0.12;
          damageEnemy(g, e, pr.damage, kx, ky, pr.spell === 3 ? 1.6 : 0);
          emitImpact(g, pr.x, pr.y, pr.angle, pr.elements ?? presetElements(pr.spell), pr.radius);
          if (pr.spell === 5) {
            g.shake = Math.max(g.shake, 6);
            burst(g, pr.x, pr.y, "#a97a4a", 12, 120);
          }
          if (pr.spell !== 4 && pr.spell !== 9) dead = true;
          break;
        }
      }
    }

    if (pr.spell === 9 && pr.life > 1.15) {
      dead = true;
      burst(g, pr.x, pr.y, "#7c3aed", 30, 230);
      emitImpact(g, pr.x, pr.y, 0, [], 26);
      emitRing(g, pr.x, pr.y, [], 22, 0.55);
      playSound("boom");
      g.shake = Math.max(g.shake, 7);
      for (const e of [...g.enemies]) {
        if (Math.hypot(e.x - pr.x, e.y - pr.y) < 125) damageEnemy(g, e, pr.damage, 0, 0);
      }
    }

    if (!dead) keep.push(pr);
    else if (pr.spell === 1) burst(g, pr.x, pr.y, "#ff6b1a", 5, 60);
  }
  g.projectiles = keep.concat(spawned);

  // ---------------- forged casts ----------------
  updateCasts(g, dt);
  updateFx(g, dt);

  // ---------------- particles / floats ----------------
  for (const pt of g.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.pow(0.02, dt);
    pt.vy *= Math.pow(0.02, dt);
  }
  g.particles = g.particles.filter((pt) => pt.life > 0);
  for (const f of g.floats) {
    f.life -= dt;
    f.y -= 42 * dt;
  }
  g.floats = g.floats.filter((f) => f.life > 0);

  // Component spell updates (graph system)
  updateComponentProjectiles(g, dt);
  updateComponentAuras(g, dt);

  // Unified spell updates (dot-graph system)
  updateUnifiedProjectiles(g, dt);
  updateUnifiedAuras(g, dt);

  g.shake = Math.max(0, g.shake - dt * 28);

  // Hard ceilings so no spell can snowball the frame budget.
  if (g.projectiles.length > 400) g.projectiles.length = 400;
  if (g.particles.length > 600) g.particles.splice(0, g.particles.length - 600);
  if (g.auras && g.auras.length > 50) g.auras.length = 50;
}

// ---------------------------------------------------------------------------

function drawTargetLock(ctx: CanvasRenderingContext2D, g: GameState) {
  const target = g.enemies.find((e) => e.id === g.targetId);
  if (!target) return;
  const bob = Math.sin(g.time * 5) * 3;
  const { x, y, radius } = target;

  ctx.strokeStyle = "rgba(212,175,55,.22)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(g.player.x, g.player.y);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "rgba(246,201,69,.85)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.85, radius * 1.15, radius * 0.42, 0, 0, Math.PI * 2);
  ctx.stroke();

  const ty = y - radius - 28 + bob;
  ctx.fillStyle = "#f6c945";
  ctx.beginPath();
  ctx.moveTo(x, ty + 9);
  ctx.lineTo(x - 7, ty - 3);
  ctx.lineTo(x + 7, ty - 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(30,20,4,.7)";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (g.targetPing > g.time) {
    const t = 1 - (g.targetPing - g.time) / 0.4;
    ctx.strokeStyle = `rgba(246,201,69,${Math.max(0, 1 - t)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 18 + t * 48, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawEnemy(ctx: CanvasRenderingContext2D, g: GameState, e: Enemy) {
  if (g.time < e.slowUntil) {
    ctx.fillStyle = "rgba(111,203,255,.45)";
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius + 5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (e.kind === "slime") drawSlime(ctx, e.x, e.y, e.radius, g.time, e.wobble, g.player.x, g.player.y);
  else if (e.kind === "golem") drawGolem(ctx, e.x, e.y, e.radius, g.time, e.wobble);
  else if (e.kind === "wisp") drawWisp(ctx, e.x, e.y, e.radius, g.time, e.wobble);
  else drawSkeleton(ctx, e.x, e.y, e.radius, g.time, e.wobble);

  if (e.flash > 0) {
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  if (e.burnLeft > 0) {
    ctx.fillStyle = "rgba(255,90,20,.5)";
    ctx.beginPath();
    ctx.arc(e.x + Math.sin(g.time * 14 + e.wobble) * 5, e.y - e.radius * 0.7, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "#221a0a";
  ctx.fillRect(e.x - 22, e.y - e.radius - 16, 44, 6);
  const pct = Math.max(0, e.hp / e.maxHp);
  ctx.fillStyle = pct > 0.5 ? "#5bc144" : pct > 0.25 ? "#ffae00" : "#ff3b30";
  ctx.fillRect(e.x - 22, e.y - e.radius - 16, 44 * pct, 6);
}

export function draw(ctx: CanvasRenderingContext2D, g: GameState) {
  ctx.save();
  if (g.shake > 0) ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);

  drawArena(ctx, g.time);

  // Decorative enemy wizard watching from the north treeline.
  drawWizard(
    ctx,
    838 + Math.sin(g.time * 0.35) * 28,
    108,
    Math.atan2(g.player.y - 108, g.player.x - 838),
    g.time,
    false,
    ENEMY_WIZARD_PALETTE,
    "#5eead4"
  );

  for (const e of g.enemies) drawEnemy(ctx, g, e);

  // Mines sit on the ground but must stay readable, so they draw over enemies.
  drawMines(ctx, g);

  drawTargetLock(ctx, g);

  const p = g.player;
  const moving =
    g.running &&
    (Math.hypot(g.mouse.x - p.x, g.mouse.y - p.y) > MOUSE_DEADZONE ||
      g.keys.has("KeyA") ||
      g.keys.has("KeyD") ||
      g.keys.has("KeyW") ||
      g.keys.has("KeyS"));
  const spellColor = resolveSlot(g.forged, g.selected).color;
  ctx.save();
  if (p.hurtCd > 0.3 || p.iframe > 0) ctx.globalAlpha = 0.6;
  drawWizard(ctx, p.x, p.y, p.face, g.time, !!moving, PLAYER_PALETTE, spellColor);
  ctx.restore();

  drawProjectiles(ctx, g);

  drawCastsFx(ctx, g);
  drawNovas(ctx, g);
  drawComponentAuras(ctx, g);
  drawUnifiedAuras(ctx, g);
  drawFx(ctx, g);

  for (const pt of g.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.font = "700 18px Georgia, serif";
  ctx.textAlign = "center";
  for (const f of g.floats) {
    ctx.globalAlpha = Math.max(0, f.life / 0.75);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Casting

function presetSound(slot: SlotId): string {
  switch (slot) {
    case 1:
      return "fire";
    case 2:
      return "split";
    case 3:
      return "frost";
    case 4:
      return "wave";
    case 5:
      return "boulder";
    case 6:
      return "tick";
    case 7:
      return "storm";
    case 8:
      return "gale";
    case 9:
      return "void";
    case 0:
      return "nova";
    default:
      return "fire";
  }
}

function forgedSound(spell: ForgedSpell): string {
  const first = spell.elements[0];
  if (first === "Water") return "wave";
  if (first === "Earth") return "boulder";
  if (first === "Air") return "gale";
  if (first === "Lightning") return "storm";
  return "fire";
}

/**
 * Fire one slot. Forged spells walk their drawn path; an empty slot falls back
 * to its preset. Aim is automatic: the locked target if there is one, else the
 * mouse direction, so the player never has to steer a shot by hand.
 */
export function castSlot(g: GameState, slot: SlotId) {
  if (!g.running || g.over) return;

  // Check for unified spell first (newest system)
  const unifiedSpell = getUnifiedSpellForSlot(slot);
  if (unifiedSpell) {
    const p = g.player;
    const target = resolveTarget(g);
    const angle = target
      ? Math.atan2(target.y - p.y, target.x - p.x)
      : Math.atan2(g.mouse.y - p.y, g.mouse.x - p.x);

    if ((g.cooldowns[slot] ?? 0) > 0 || (!p.infiniteMana && p.mana < unifiedSpell.totalManaCost)) return;

    if (!p.infiniteMana) p.mana -= unifiedSpell.totalManaCost;
    g.cooldowns[slot] = Math.max(0.45, 0.5 + unifiedSpell.totalManaCost * 0.05);
    p.face = angle;
    g.selected = slot;

    castUnifiedSpell(g, unifiedSpell, angle);
    return;
  }

  // Check for component spell (graph system)
  const componentSpell = getSpellForSlot(slot);
  if (componentSpell) {
    const p = g.player;
    const target = resolveTarget(g);
    const angle = target
      ? Math.atan2(target.y - p.y, target.x - p.x)
      : Math.atan2(g.mouse.y - p.y, g.mouse.x - p.x);

    if ((g.cooldowns[slot] ?? 0) > 0 || (!p.infiniteMana && p.mana < componentSpell.totalManaCost)) return;

    if (!p.infiniteMana) p.mana -= componentSpell.totalManaCost;
    g.cooldowns[slot] = 1.0; // base cooldown
    p.face = angle;
    g.selected = slot;

    castComponentSpell(g, componentSpell, angle);
    return;
  }

  const view = resolveSlot(g.forged, slot);
  const p = g.player;
  if ((g.cooldowns[slot] ?? 0) > 0 || (!p.infiniteMana && p.mana < view.cost)) return;

  const target = resolveTarget(g);
  const angle = target
    ? Math.atan2(target.y - p.y, target.x - p.x)
    : Math.atan2(g.mouse.y - p.y, g.mouse.x - p.x);

  if (!p.infiniteMana) p.mana -= view.cost;
  g.cooldowns[slot] = view.cooldown;
  p.face = angle;
  g.selected = slot;

  if (view.forged) {
    emitRing(
      g,
      p.x + Math.cos(angle) * 26,
      p.y - 4 + Math.sin(angle) * 26,
      view.forged.elements,
      8,
      0.3,
      angle,
      1.7
    );
    const out = spawnForgedCast(g, view.forged, angle);
    if (!out) {
      // Degenerate path: refund so the slot never eats mana for nothing.
      p.mana += view.cost;
      g.cooldowns[slot] = 0;
      return;
    }
    playSound(forgedSound(view.forged));
    return;
  }

  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const sx = p.x + ux * 26;
  const sy = p.y - 4 + uy * 26;

  if (slot === 6) {
    const mx = target ? target.x : p.x + ux * 220;
    const my = target ? target.y : p.y + uy * 220;
    g.mines.push({ id: g.nextId++, x: mx, y: my, arm: 0.8, life: 3.2, exploded: false });
    emitRing(g, mx, my, ["Earth"], 16, 0.5);
    playSound(presetSound(slot));
    return;
  }

  if (slot === 8) {
    playSound(presetSound(slot));
    for (const e of [...g.enemies]) {
      const ex = e.x - p.x;
      const ey = e.y - p.y;
      const d = Math.hypot(ex, ey);
      if (d < 230) {
        const dot = (ex * ux + ey * uy) / Math.max(1, d);
        if (dot > 0.35) damageEnemy(g, e, 14, ux * 260, uy * 260);
      }
    }
    for (let i = 0; i < 22; i++) {
      g.particles.push({
        x: sx,
        y: sy,
        vx: ux * (150 + Math.random() * 180) + (Math.random() - 0.5) * 180,
        vy: uy * (150 + Math.random() * 180) + (Math.random() - 0.5) * 180,
        life: 0.4,
        max: 0.4,
        color: "#5eead4",
        size: 3,
      });
    }
    emitImpact(g, p.x + ux * 90, p.y + uy * 90, angle, ["Air"], 30);
    emitRing(g, sx, sy, ["Air"], 12, 0.4);
    g.shake = Math.max(g.shake, 3);
    return;
  }

  if (slot === 0) {
    g.novas.push({ x: p.x, y: p.y, radius: 18, maxRadius: 225, damage: 42, hitIds: [], life: 0.65 });
    emitRing(g, p.x, p.y, [], 18, 0.5);
    playSound(presetSound(slot));
    g.shake = Math.max(g.shake, 9);
    return;
  }

  const base: Projectile = {
    id: g.nextId++,
    spell: slot,
    x: sx,
    y: sy,
    vx: ux,
    vy: uy,
    life: 0,
    maxLife: 2,
    traveled: 0,
    radius: 12,
    damage: 20,
    angle: p.face,
    hitIds: [],
    seed: Math.random() * 10,
    gen: 0,
    elements: presetElements(slot),
  };
  if (slot === 1) {
    base.vx *= 520;
    base.vy *= 520;
    base.damage = 24;
    base.radius = 11;
  }
  if (slot === 2) {
    base.vx *= 430;
    base.vy *= 430;
    base.damage = 16;
    base.radius = 10;
  }
  if (slot === 3) {
    base.vx *= 560;
    base.vy *= 560;
    base.damage = 17;
    base.radius = 9;
  }
  if (slot === 4) {
    base.vx *= 250;
    base.vy *= 250;
    base.damage = 18;
    base.radius = 18;
    base.maxLife = 1.5;
  }
  if (slot === 5) {
    base.vx *= 210;
    base.vy *= 210;
    base.damage = 38;
    base.radius = 17;
    base.maxLife = 2.2;
  }
  if (slot === 7) {
    base.vx *= 470;
    base.vy *= 470;
    base.damage = 22;
    base.radius = 10;
  }
  if (slot === 9) {
    base.vx *= 150;
    base.vy *= 150;
    base.damage = 34;
    base.radius = 16;
    base.maxLife = 1.35;
  }
  g.projectiles.push(base);
  emitRing(g, sx, sy, presetElements(slot), 8, 0.28, angle, 1.7);
  playSound(presetSound(slot));
}

/** A blank run: no enemies, no forged overrides, not started. */
export function freshGame(forged: ForgedSpell[] = []): GameState {
  return {
    player: {
      x: 960,
      y: 600,
      hp: 999999,
      maxHp: 999999,
      mana: 999999,
      maxMana: 999999,
      hurtCd: 0,
      face: 0,
      dashT: 0,
      dashX: 0,
      dashY: 0,
      dashCd: 0,
      iframe: 0,
      invincible: true,
      infiniteMana: true,
    },
    enemies: [],
    projectiles: [],
    mines: [],
    novas: [],
    casts: [],
    fx: [],
    particles: [],
    floats: [],
    auras: [],
    keys: new Set(),
    mouse: { x: 620, y: 180 },
    moveDir: { x: 0, y: 0 },
    forged,
    selected: 1,
    cooldowns: {},
    targetId: null,
    targetPing: 0,
    wave: 0,
    score: 0,
    kills: 0,
    spawnQueue: [],
    spawnTimer: 0,
    wavePause: 0.6,
    shake: 0,
    slowUntil: 0,
    time: 0,
    nextId: 1,
    running: false,
    over: false,
    started: false,
    message: "",
    messageUntil: 0,
  };
}
