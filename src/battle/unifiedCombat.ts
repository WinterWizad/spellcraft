/**
 * Unified Spell Combat — Battle execution for unified spells.
 *
 * Walks the dot path in order. At each dot, activates attached components.
 * Components can be projectiles, auras, triggers, or modifiers.
 */

import {
  UnifiedSpell,
  UnifiedDot,
  UnifiedComponent,
  buildUnifiedDense,
  getComponentsAtDist,
} from "../shared/unifiedSpell";
import { getComponentDef, COMPONENT_REGISTRY, type ComponentType, type ElementId } from "../shared/componentSpell";
import type { GameState, Projectile, Enemy, ComponentAura } from "./types";
import { pointAtDist } from "../shared/path";
import { emitImpact, emitRing } from "./spellFx";
import { burst, damageEnemy } from "./combat";
import { playSound } from "./sound";
import { TREES } from "./arena";

const TAU = Math.PI * 2;

// Runtime instances
type RuntimeComponent = {
  comp: UnifiedComponent;
  def: ReturnType<typeof getComponentDef>;
};

// Active projectile with component context
export type UnifiedProjectile = Projectile & {
  componentId: string;
  sourceDotId: number;
  spellRef: UnifiedSpell; // reference to the full spell for dot lookups
  modifiers: Map<string, unknown>;
  pierceLeft: number;
  chainTargets: number;
  chainRange: number;
  chainFalloff: number;
  statusEffect: { element: ElementId; duration: number; potency: number } | null;
  multishotExtra: number;
  multishotSpread: number;
};

/** Cast a unified spell from the player. */
export function castUnifiedSpell(g: GameState, spell: UnifiedSpell, angle: number): boolean {
  const p = g.player;
  if (p.mana < spell.totalManaCost) return false;

  // Build dense path
  const dense = buildUnifiedDense(spell.dots);
  if (dense.length < 2) return false;

  // Find On Cast trigger components (usually on first dot)
  const firstDot = spell.dots[0];
  const onCastComps = firstDot.components.filter(c => c.type === "trigger.onCast");
  if (onCastComps.length === 0) return false;

  p.mana -= spell.totalManaCost;
  g.cooldowns[spell.slot] = Math.max(0.45, 0.5 + spell.totalManaCost * 0.05);
  p.face = angle;
  g.selected = spell.slot;

  // Muzzle flash
  emitRing(g, p.x + Math.cos(angle) * 26, p.y - 4 + Math.sin(angle) * 26, spell.elements, 8, 0.3, angle, 1.7);

  // Activate On Cast triggers - they spawn the initial projectiles/auras
  for (const comp of onCastComps) {
    activateComponent(g, comp, firstDot.id, { x: p.x, y: p.y, angle, caster: p, dist: 0, dense, spell, sourceDotId: firstDot.id });
  }

  return true;
}

interface ActivationContext {
  x: number; y: number; angle: number;
  caster: { x: number; y: number; face: number };
  sourceDotId: number;
  dist: number;
  dense: ReturnType<typeof buildUnifiedDense>;
  spell: UnifiedSpell;
  parentProjectile?: UnifiedProjectile;
  parentAura?: ComponentAura;
  targetEnemy?: Enemy;
}

function activateComponent(
  g: GameState,
  comp: UnifiedComponent,
  sourceDotId: number,
  ctx: ActivationContext
): void {
  const def = getComponentDef(comp.type);
  const params = { ...def.inputs.reduce((acc, p) => { acc[p.key] = comp.params[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };

  switch (def.category) {
    case "projectile":
      createProjectile(g, comp, def, params, ctx);
      break;
    case "aura":
      createAura(g, comp, def, params, ctx);
      break;
    case "trigger":
      if (comp.type !== "trigger.onCast") handleTrigger(g, comp, def, params, ctx);
      break;
    case "modifier":
      // Modifiers are applied to targets at creation time
      break;
  }
}

function createProjectile(
  g: GameState,
  comp: UnifiedComponent,
  def: ReturnType<typeof getComponentDef>,
  params: Record<string, unknown>,
  ctx: ActivationContext
): void {
  const proj: UnifiedProjectile = {
    id: g.nextId++,
    spell: -3, // unified projectile marker
    x: ctx.x,
    y: ctx.y,
    vx: Math.cos(ctx.angle) * (params.speed as number || 600),
    vy: Math.sin(ctx.angle) * (params.speed as number || 600),
    life: 0,
    maxLife: params.lifetime as number || 2,
    traveled: 0,
    radius: params.size as number || 8,
    damage: params.damage as number || 10,
    angle: ctx.angle,
    hitIds: [],
    seed: Math.random() * 100,
    gen: 0,
    elements: [(params.element as ElementId) || ctx.spell.elements[0] || "Fire"],

    // Component-specific
    componentId: String(comp.id),
    sourceDotId: ctx.sourceDotId,
    spellRef: ctx.spell,
    modifiers: new Map(),
    pierceLeft: 0,
    chainTargets: 0,
    chainRange: 0,
    chainFalloff: 1,
    statusEffect: null,
    multishotExtra: 0,
    multishotSpread: 0,
  };

  // Apply inherited modifiers from parent
  if (ctx.parentProjectile) {
    Object.assign(proj.modifiers, ctx.parentProjectile.modifiers);
    proj.pierceLeft = ctx.parentProjectile.pierceLeft;
    proj.chainTargets = ctx.parentProjectile.chainTargets;
    proj.chainRange = ctx.parentProjectile.chainRange;
    proj.chainFalloff = ctx.parentProjectile.chainFalloff;
    proj.statusEffect = ctx.parentProjectile.statusEffect;
    proj.multishotExtra = ctx.parentProjectile.multishotExtra;
    proj.multishotSpread = ctx.parentProjectile.multishotSpread;
  }

  // Check for modifier components on the same dot
  const sourceDot = ctx.spell.dots.find(d => d.id === ctx.sourceDotId);
  if (sourceDot) {
    for (const modComp of sourceDot.components) {
      if (modComp.type.startsWith("modifier.")) {
        applyModifierToProjectile(proj, modComp);
      }
    }
  }

  // Multishot
  if (proj.multishotExtra > 0) {
    for (let i = 1; i <= proj.multishotExtra; i++) {
      const spread = proj.multishotSpread * (Math.random() - 0.5) * 2;
      const extraAngle = ctx.angle + spread * TAU / 360;
      const extra: UnifiedProjectile = {
        ...proj,
        id: g.nextId++,
        vx: Math.cos(extraAngle) * (params.speed as number || 600),
        vy: Math.sin(extraAngle) * (params.speed as number || 600),
        angle: extraAngle,
        gen: 1,
      };
      g.projectiles.push(extra);
    }
  }

  g.projectiles.push(proj);
}

function applyModifierToProjectile(proj: UnifiedProjectile, modComp: UnifiedComponent): void {
  const def = getComponentDef(modComp.type);
  const params = { ...def.inputs.reduce((acc, p) => { acc[p.key] = modComp.params[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };

  switch (modComp.type) {
    case "modifier.damage":
      proj.damage = Math.round(proj.damage * (params.multiplier as number || 1));
      break;
    case "modifier.speed":
      const speedMult = params.multiplier as number || 1;
      proj.vx *= speedMult; proj.vy *= speedMult;
      break;
    case "modifier.pierce":
      proj.pierceLeft = params.count as number || 1;
      break;
    case "modifier.chain":
      proj.chainTargets = params.targets as number || 2;
      proj.chainRange = params.range as number || 200;
      proj.chainFalloff = params.damageFalloff as number || 0.7;
      break;
    case "modifier.status":
      proj.statusEffect = {
        element: params.effect as ElementId || "Fire",
        duration: params.duration as number || 3,
        potency: params.potency as number || 1,
      };
      break;
    case "modifier.multishot":
      proj.multishotExtra = params.extra as number || 1;
      proj.multishotSpread = params.spread as number || 15;
      break;
    case "modifier.lifetime":
      proj.maxLife *= params.multiplier as number || 1;
      break;
  }
}

function createAura(
  g: GameState,
  comp: UnifiedComponent,
  def: ReturnType<typeof getComponentDef>,
  params: Record<string, unknown>,
  ctx: ActivationContext
): void {
  const aura: ComponentAura = {
    id: g.nextId++,
    nodeId: String(comp.id),
    type: def.type === "aura.orbital" ? "orbital" : def.type === "aura.nova" ? "nova" : "field",
    x: ctx.x,
    y: ctx.y,
    params,
    startTime: g.time,
    modifiers: new Map(),
  };

  if (aura.type === "orbital") {
    const count = params.count as number || 4;
    const radius = params.radius as number || 120;
    aura.angle = 0;
    aura.projectiles = [];
    for (let i = 0; i < count; i++) {
      aura.projectiles.push({ angle: (i / count) * TAU, hitIds: [] });
    }
  } else if (aura.type === "nova") {
    aura.currentRadius = 0;
  } else if (aura.type === "field") {
    aura.tickTimer = 0;
  }

  // Apply modifiers from source dot
  const sourceDot = ctx.spell.dots.find(d => d.id === ctx.sourceDotId);
  if (sourceDot) {
    for (const modComp of sourceDot.components) {
      if (modComp.type.startsWith("modifier.")) {
        // Store for aura update
        const modKey = `${modComp.id}:${modComp.type}`;
        aura.modifiers.set(modKey, modComp);
      }
    }
  }

  if (!g.auras) g.auras = [];
  g.auras.push(aura);
}

function handleTrigger(
  g: GameState,
  comp: UnifiedComponent,
  def: ReturnType<typeof getComponentDef>,
  params: Record<string, unknown>,
  ctx: ActivationContext
): void {
  if (comp.type === "trigger.timed") {
    const delay = params.delay as number || 1;
    const repeat = params.repeat as boolean || false;
    const interval = params.interval as number || 1;
    const maxRepeats = params.maxRepeats as number || 5;
    let repeats = 0;

    const execute = () => {
      // Activate components on the same dot (or connected dots in full graph version)
      const sourceDot = ctx.spell.dots.find(d => d.id === ctx.sourceDotId);
      if (sourceDot) {
        for (const childComp of sourceDot.components) {
          if (childComp.type !== comp.type && childComp.type !== "trigger.onCast") {
            activateComponent(g, childComp, ctx.sourceDotId, ctx);
          }
        }
      }
      if (repeat && repeats < maxRepeats) {
        repeats++;
        setTimeout(execute, interval * 1000);
      }
    };
    setTimeout(execute, delay * 1000);
  }
  // onHit, onKill, proximity handled in update loop
}

/** Update unified projectiles (called from engine.ts) */
export function updateUnifiedProjectiles(g: GameState, dt: number): void {
  const keep: UnifiedProjectile[] = [];

  for (const proj of g.projectiles) {
    if (proj.spell !== -3) { keep.push(proj as any); continue; }

    const uproj = proj as UnifiedProjectile;

    uproj.x += uproj.vx * dt;
    uproj.y += uproj.vy * dt;
    uproj.traveled += Math.hypot(uproj.vx, uproj.vy) * dt;
    uproj.life += dt;

    if (uproj.life >= uproj.maxLife) continue;

    // Tree collision
    let hitTree = false;
    for (const t of TREES) {
      if (Math.hypot(uproj.x - t.x, uproj.y - t.y) < 30) { hitTree = true; break; }
    }
    if (hitTree) { burst(g, uproj.x, uproj.y, "#d8b26a", 10, 110); continue; }

    // Enemy collision
    let hitEnemy = false;
    for (const e of g.enemies) {
      if (uproj.hitIds.includes(e.id)) continue;
      if (Math.hypot(e.x - uproj.x, e.y - uproj.y) < e.radius + uproj.radius + 4) {
        uproj.hitIds.push(e.id);
        hitEnemy = true;

        const dir = { x: uproj.vx, y: uproj.vy };
        const len = Math.hypot(dir.x, dir.y) || 1;
        dir.x /= len; dir.y /= len;
        damageEnemy(g, e, uproj.damage, dir.x * 160, dir.y * 160);
        emitImpact(g, uproj.x, uproj.y, uproj.angle, uproj.elements ?? ["Fire"], uproj.radius);

        // Status effect
        if (uproj.statusEffect) {
          // TODO: apply status
        }

        // Chain
        if (uproj.chainTargets > 0) {
          const targets = g.enemies
            .filter(t => t.id !== e.id && Math.hypot(t.x - e.x, t.y - e.y) < uproj.chainRange)
            .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))
            .slice(0, uproj.chainTargets);
          if (targets.length > 0) {
            emitRing(g, e.x, e.y, ["Lightning"], 12, 0.3);
            for (let i = 0; i < targets.length; i++) {
              const t = targets[i];
              const chainDmg = uproj.damage * Math.pow(uproj.chainFalloff, i + 1);
              damageEnemy(g, t, chainDmg, 0, 0);
              emitImpact(g, t.x, t.y, 0, ["Lightning"], 10);
            }
          }
        }

        // On-hit triggers on source dot
        const sourceDot = uproj.spellRef.dots.find(d => d.id === uproj.sourceDotId);
        if (sourceDot) {
          for (const comp of sourceDot.components) {
            if (comp.type === "trigger.onHit") {
              const triggerParams = { ...getComponentDef(comp.type).inputs.reduce((acc, p) => { acc[p.key] = comp.params[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };
              if (Math.random() < (triggerParams.chance as number || 1)) {
                for (const childComp of sourceDot.components) {
                  if (childComp.type !== "trigger.onHit" && childComp.type !== "trigger.onCast") {
                    activateComponent(g, childComp, uproj.sourceDotId, {
                      x: uproj.x, y: uproj.y, angle: uproj.angle,
                      caster: g.player, sourceDotId: uproj.sourceDotId,
                      dist: uproj.traveled, dense: buildUnifiedDense(uproj.spellRef.dots), spell: uproj.spellRef,
                      parentProjectile: uproj, targetEnemy: e,
                    });
                  }
                }
              }
            }
          }
        }

        // Pierce / On-kill
        if (uproj.pierceLeft > 0) {
          uproj.pierceLeft--;
        } else {
          if (e.hp <= 0) {
            // On-kill triggers
            if (sourceDot) {
              for (const comp of sourceDot.components) {
                if (comp.type === "trigger.onKill") {
                  const triggerParams = { ...getComponentDef(comp.type).inputs.reduce((acc, p) => { acc[p.key] = comp.params[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };
                  if (Math.random() < (triggerParams.chance as number || 1)) {
                    for (const childComp of sourceDot.components) {
                      if (childComp.type !== "trigger.onKill" && childComp.type !== "trigger.onCast") {
                        activateComponent(g, childComp, uproj.sourceDotId, {
                          x: uproj.x, y: uproj.y, angle: uproj.angle,
                          caster: g.player, sourceDotId: uproj.sourceDotId,
                          dist: uproj.traveled, dense: buildUnifiedDense(uproj.spellRef.dots), spell: uproj.spellRef,
                          parentProjectile: uproj, targetEnemy: e,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        }

        if (uproj.pierceLeft <= 0) hitEnemy = true;
      }
    }

    if (!hitEnemy) keep.push(uproj);
  }

  g.projectiles = keep;
}

/** Update auras */
export function updateUnifiedAuras(g: GameState, dt: number): void {
  if (!g.auras) return;
  const keep: ComponentAura[] = [];

  for (const aura of g.auras) {
    const age = g.time - aura.startTime;
    const duration = aura.params.duration as number || 999;
    if (age >= duration) continue;

    if (aura.type === "orbital" && aura.projectiles) {
      const speed = (aura.params.speed as number || 180) * TAU / 360;
      const radius = aura.params.radius as number || 120;
      const damage = aura.params.damage as number || 8;
      const element = (aura.params.element as ElementId) || "Earth";
      const size = aura.params.size as number || 10;

      aura.angle = (aura.angle || 0) + speed * dt;
      for (const op of aura.projectiles) {
        const x = aura.x + Math.cos(aura.angle + op.angle) * radius;
        const y = aura.y + Math.sin(aura.angle + op.angle) * radius;
        for (const e of g.enemies) {
          if (op.hitIds.includes(e.id)) continue;
          if (Math.hypot(e.x - x, e.y - y) < e.radius + size + 4) {
            op.hitIds.push(e.id);
            const dir = { x: e.x - x, y: e.y - y };
            const len = Math.hypot(dir.x, dir.y) || 1;
            dir.x /= len; dir.y /= len;
            damageEnemy(g, e, damage, dir.x * 100, dir.y * 100);
            emitImpact(g, x, y, 0, [element], size);
          }
        }
      }
    } else if (aura.type === "nova") {
      const speed = aura.params.speed as number || 400;
      const maxRadius = aura.params.maxRadius as number || 250;
      const damage = aura.params.damage as number || 20;
      const element = (aura.params.element as ElementId) || "Arcane";

      aura.currentRadius = (aura.currentRadius || 0) + speed * dt;
      for (const e of g.enemies) {
        const d = Math.hypot(e.x - aura.x, e.y - aura.y);
        const thickness = aura.params.thickness as number || 20;
        if (d >= aura.currentRadius! - thickness && d <= aura.currentRadius! + thickness) {
          damageEnemy(g, e, damage, 0, 0);
          emitImpact(g, e.x, e.y, 0, [element], 15);
        }
      }
      if (aura.currentRadius! >= maxRadius) continue;
    } else if (aura.type === "field") {
      const tickRate = aura.params.tickRate as number || 2;
      const damage = aura.params.damage as number || 5;
      const radius = aura.params.radius as number || 100;
      const element = (aura.params.element as ElementId) || "Air";
      const followCaster = aura.params.followCaster as boolean || false;

      if (followCaster) { aura.x = g.player.x; aura.y = g.player.y; }
      aura.tickTimer = (aura.tickTimer || 0) + dt;
      if (aura.tickTimer >= 1 / tickRate) {
        aura.tickTimer = 0;
        for (const e of g.enemies) {
          if (Math.hypot(e.x - aura.x, e.y - aura.y) < radius) {
            damageEnemy(g, e, damage, 0, 0);
            emitImpact(g, aura.x, aura.y, 0, [element], 10);
          }
        }
      }
    }

    keep.push(aura);
  }
  g.auras = keep;
}

/** Draw auras */
export function drawUnifiedAuras(ctx: CanvasRenderingContext2D, g: GameState): void {
  if (!g.auras) return;
  for (const aura of g.auras) {
    const age = g.time - aura.startTime;
    const duration = aura.params.duration as number || 999;
    const alpha = Math.max(0, 1 - age / duration);
    ctx.save(); ctx.globalAlpha = alpha * 0.6;

    if (aura.type === "orbital" && aura.projectiles) {
      const size = aura.params.size as number || 10;
      const element = (aura.params.element as ElementId) || "Earth";
      const color = element === "Fire" ? "#ff6b35" : element === "Water" ? "#2f9dff" : element === "Earth" ? "#4fae35" : element === "Air" ? "#67e8f9" : element === "Lightning" ? "#facc15" : "#b06bff";
      const baseAngle = aura.angle ?? 0;
      for (const op of aura.projectiles) {
        const x = aura.x + Math.cos(baseAngle + op.angle) * (aura.params.radius as number || 120);
        const y = aura.y + Math.sin(baseAngle + op.angle) * (aura.params.radius as number || 120);
        ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1; ctx.stroke();
      }
    } else if (aura.type === "nova") {
      const color = (aura.params.element as ElementId) === "Arcane" ? "#b06bff" : "#facc15";
      ctx.strokeStyle = color; ctx.lineWidth = (aura.params.thickness as number || 20) * alpha;
      ctx.beginPath(); ctx.arc(aura.x, aura.y, aura.currentRadius || 0, 0, TAU); ctx.stroke();
      ctx.globalAlpha = alpha * 0.1; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(aura.x, aura.y, aura.currentRadius || 0, 0, TAU); ctx.fill();
    } else if (aura.type === "field") {
      const color = (aura.params.element as ElementId) === "Air" ? "#67e8f9" : "#4fae35";
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.arc(aura.x, aura.y, aura.params.radius as number || 100, 0, TAU); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = alpha * 0.05; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(aura.x, aura.y, aura.params.radius as number || 100, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
}