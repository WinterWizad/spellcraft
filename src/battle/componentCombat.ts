/**
 * Component spell execution engine for the battle arena.
 *
 * Takes a ComponentSpell graph and executes it when cast.
 * Handles projectiles, auras, triggers, and modifiers.
 */

import { type ComponentSpell, type SpellNode, type ComponentType, getComponentDef, COMPONENT_REGISTRY, type ElementId } from "../shared/componentSpell";
import type { GameState, Projectile, Cast, Enemy } from "./types";
import { pointAtDist } from "../shared/path";
import { emitImpact, emitRing } from "./spellFx";
import { burst, damageEnemy } from "./combat";
import { playSound } from "./sound";
import { TREES } from "./arena";

const TAU = Math.PI * 2;

// Runtime instances of components during a cast
type RuntimeNode = {
  node: SpellNode;
  def: ReturnType<typeof getComponentDef>;
  state: Record<string, unknown> & { modifiers?: Record<string, { def: ReturnType<typeof getComponentDef>; params: Record<string, unknown> }> };
};

// Active projectile with component graph context
export type ComponentProjectile = Projectile & {
  componentId: string; // originating node ID
  graph: Map<string, RuntimeNode>;
  modifiers: Map<string, unknown>;
  pierceLeft: number;
  chainTargets: number;
  chainRange: number;
  chainFalloff: number;
  statusEffect: { element: ElementId; duration: number; potency: number } | null;
  multishotExtra: number;
  multishotSpread: number;
};

// Active aura
export type ComponentAura = {
  id: number;
  nodeId: string;
  type: "orbital" | "nova" | "field";
  x: number;
  y: number;
  params: Record<string, unknown>;
  startTime: number;
  modifiers: Map<string, unknown>;
  // Orbital specific
  angle?: number;
  projectiles?: Array<{ angle: number; hitIds: number[] }>;
  // Nova specific
  currentRadius?: number;
  // Field specific
  tickTimer?: number;
};

/** Execute a component spell graph when cast. */
export function castComponentSpell(g: GameState, spell: ComponentSpell, angle: number): boolean {
  const p = g.player;
  if (p.mana < spell.totalManaCost) return false;

  // Build runtime graph
  const runtimeNodes = new Map<string, RuntimeNode>();
  for (const node of spell.nodes) {
    runtimeNodes.set(node.id, {
      node,
      def: getComponentDef(node.type),
      state: { ...node.params },
    });
  }

  // Find root triggers (onCast)
  const roots = spell.nodes.filter((n) => n.type === "trigger.onCast");
  if (roots.length === 0) return false;

  p.mana -= spell.totalManaCost;
  g.cooldowns[spell.slot] = 1.0; // base cooldown, could be a component param

  // Emit muzzle flash
  emitRing(g, p.x + Math.cos(angle) * 26, p.y - 4 + Math.sin(angle) * 26, ["Fire"], 8, 0.3, angle, 1.7);

  // Activate each root
  for (const root of roots) {
    activateNode(g, root.id, runtimeNodes, { x: p.x, y: p.y, angle, caster: p, sourceNode: null });
  }

  return true;
}

interface ActivationContext {
  x: number;
  y: number;
  angle: number;
  caster: { x: number; y: number; face: number };
  sourceNode: string | null;
  parentProjectile?: ComponentProjectile;
  parentAura?: ComponentAura;
  targetEnemy?: Enemy;
}

function activateNode(
  g: GameState,
  nodeId: string,
  runtimeNodes: Map<string, RuntimeNode>,
  ctx: ActivationContext
): void {
  const runtime = runtimeNodes.get(nodeId);
  if (!runtime) return;

  const { node, def } = runtime;

  // Execute based on component type
  switch (def.category) {
    case "projectile":
      createProjectile(g, runtime, ctx, runtimeNodes);
      break;
    case "aura":
      createAura(g, runtime, ctx, runtimeNodes);
      break;
    case "trigger":
      // Triggers handle their own activation logic
      handleTrigger(g, runtime, ctx, runtimeNodes);
      break;
    case "modifier":
      // Modifiers are applied to targets, not activated directly
      applyModifier(runtime, ctx, runtimeNodes);
      break;
  }

  // Activate connected outputs
  for (const [outputKey, connection] of Object.entries(node.connections)) {
    activateNode(g, connection.nodeId, runtimeNodes, {
      ...ctx,
      sourceNode: nodeId,
    });
  }
}

function createProjectile(
  g: GameState,
  runtime: RuntimeNode,
  ctx: ActivationContext,
  runtimeNodes: Map<string, RuntimeNode>
): void {
  const { node, def, state } = runtime;
  const params = { ...def.inputs.reduce((acc, p) => { acc[p.key] = state[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };

  // Base projectile properties
  const proj: ComponentProjectile = {
    id: g.nextId++,
    spell: -2, // marker for component projectile
    x: ctx.x,
    y: ctx.y,
    vx: Math.cos(ctx.angle) * (params.speed as number),
    vy: Math.sin(ctx.angle) * (params.speed as number),
    life: 0,
    maxLife: params.lifetime as number,
    traveled: 0,
    radius: params.size as number,
    damage: params.damage as number,
    angle: ctx.angle,
    hitIds: [],
    seed: Math.random() * 100,
    gen: 0,
    elements: [(params.element as ElementId) ?? "Fire"],

    // Component-specific
    componentId: node.id,
    graph: runtimeNodes,
    modifiers: new Map(),
    pierceLeft: 0,
    chainTargets: 0,
    chainRange: 0,
    chainFalloff: 1,
    statusEffect: null,
    multishotExtra: 0,
    multishotSpread: 0,
  };

  // Apply any modifiers from parent context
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

  // Multishot: spawn extra projectiles
  if (proj.multishotExtra > 0) {
    for (let i = 1; i <= proj.multishotExtra; i++) {
      const spread = proj.multishotSpread * (Math.random() - 0.5) * 2;
      const extraAngle = ctx.angle + spread * TAU / 360;
      const extraProj: ComponentProjectile = {
        ...proj,
        id: g.nextId++,
        vx: Math.cos(extraAngle) * (params.speed as number),
        vy: Math.sin(extraAngle) * (params.speed as number),
        angle: extraAngle,
        gen: 1,
      };
      g.projectiles.push(extraProj);
    }
  }

  g.projectiles.push(proj);
}

function createAura(
  g: GameState,
  runtime: RuntimeNode,
  ctx: ActivationContext,
  runtimeNodes: Map<string, RuntimeNode>
): void {
  const { node, def, state } = runtime;
  const params = { ...def.inputs.reduce((acc, p) => { acc[p.key] = state[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };

  const aura: ComponentAura = {
    id: g.nextId++,
    nodeId: node.id,
    type: def.type === "aura.orbital" ? "orbital" : def.type === "aura.nova" ? "nova" : "field",
    x: ctx.x,
    y: ctx.y,
    params,
    startTime: g.time,
    modifiers: new Map(),
  };

  if (aura.type === "orbital") {
    const count = params.count as number;
    const radius = params.radius as number;
    aura.angle = 0;
    aura.projectiles = [];
    for (let i = 0; i < count; i++) {
      aura.projectiles.push({
        angle: (i / count) * TAU,
        hitIds: [],
      });
    }
  } else if (aura.type === "nova") {
    aura.currentRadius = 0;
  } else if (aura.type === "field") {
    aura.tickTimer = 0;
  }

  // TODO: store auras in game state (add auras array to GameState)
  // For now, we'll handle via a global array attached to game state
  if (!g.auras) g.auras = [];
  g.auras.push(aura);
}

function handleTrigger(
  g: GameState,
  runtime: RuntimeNode,
  ctx: ActivationContext,
  runtimeNodes: Map<string, RuntimeNode>
): void {
  const { node, def, state } = runtime;
  const params = { ...def.inputs.reduce((acc, p) => { acc[p.key] = state[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };

  if (def.type === "trigger.onCast") {
    // Already handled by root activation
    return;
  }

  if (def.type === "trigger.timed") {
    const delay = params.delay as number;
    const repeat = params.repeat as boolean;
    const interval = params.interval as number;
    const maxRepeats = params.maxRepeats as number;

    let repeats = 0;
    const execute = () => {
      // Activate connected outputs
      for (const [outputKey, connection] of Object.entries(node.connections)) {
        activateNode(g, connection.nodeId, runtimeNodes, {
          ...ctx,
          sourceNode: node.id,
        });
      }
      if (repeat && repeats < maxRepeats) {
        repeats++;
        setTimeout(execute, interval * 1000);
      }
    };
    setTimeout(execute, delay * 1000);
  }
  // onHit, onKill, proximity are handled in projectile/aura update
}

function applyModifier(
  runtime: RuntimeNode,
  ctx: ActivationContext,
  runtimeNodes: Map<string, RuntimeNode>
): void {
  const { node, def, state } = runtime;
  const params = { ...def.inputs.reduce((acc, p) => { acc[p.key] = state[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };

  const targetNodeId = params.target as string;
  const targetRuntime = targetNodeId ? runtimeNodes.get(targetNodeId) : null;
  if (!targetRuntime) return;

  // Store modifier on target for later application
  const modKey = `${node.id}:${def.type}`;
  targetRuntime.state.modifiers = targetRuntime.state.modifiers || {};
  targetRuntime.state.modifiers[modKey] = { def, params };
}

/** Update component projectiles (called from engine.ts update loop) */
export function updateComponentProjectiles(g: GameState, dt: number): void {
  const keep: ComponentProjectile[] = [];
  const spawned: ComponentProjectile[] = [];

  for (const proj of g.projectiles) {
    if (proj.spell !== -2) continue;

    const cproj = proj as ComponentProjectile;

    // Update position
    cproj.x += cproj.vx * dt;
    cproj.y += cproj.vy * dt;
    cproj.traveled += Math.hypot(cproj.vx, cproj.vy) * dt;
    cproj.life += dt;

    // Check lifetime
    if (cproj.life >= cproj.maxLife) continue;

    // Check tree collision
    let hitTree = false;
    for (const t of TREES) {
      if (Math.hypot(cproj.x - t.x, cproj.y - t.y) < 30) {
        hitTree = true;
        break;
      }
    }
    if (hitTree) {
      burst(g, cproj.x, cproj.y, "#d8b26a", 10, 110);
      continue;
    }

    // Check enemy collision
    let hitEnemy = false;
    for (const e of g.enemies) {
      if (cproj.hitIds.includes(e.id)) continue;
      if (Math.hypot(e.x - cproj.x, e.y - cproj.y) < e.radius + cproj.radius + 4) {
        cproj.hitIds.push(e.id);
        hitEnemy = true;

        // Damage
        const dir = { x: cproj.vx, y: cproj.vy };
        const len = Math.hypot(dir.x, dir.y) || 1;
        dir.x /= len; dir.y /= len;
        damageEnemy(g, e, cproj.damage, dir.x * 160, dir.y * 160);

        // Impact FX
        emitImpact(g, cproj.x, cproj.y, cproj.angle, cproj.elements ?? ["Fire"], cproj.radius);

        // Status effect
        if (cproj.statusEffect) {
          // TODO: apply status effect
        }

        // Chain lightning
        if (cproj.chainTargets > 0) {
          const targets = g.enemies
            .filter((t) => t.id !== e.id && Math.hypot(t.x - e.x, t.y - e.y) < cproj.chainRange)
            .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))
            .slice(0, cproj.chainTargets);
          if (targets.length > 0) {
            emitRing(g, e.x, e.y, ["Lightning"], 12, 0.3);
            // Apply chain damage
            for (let i = 0; i < targets.length; i++) {
              const t = targets[i];
              const chainDmg = cproj.damage * Math.pow(cproj.chainFalloff, i + 1);
              damageEnemy(g, t, chainDmg, 0, 0);
              emitImpact(g, t.x, t.y, 0, ["Lightning"], 10);
            }
          }
        }

        // On-hit triggers
        const runtime = cproj.graph.get(cproj.componentId);
        if (runtime) {
          for (const [outputKey, connection] of Object.entries(runtime.node.connections)) {
            if (outputKey === "projectile") {
              const targetRuntime = cproj.graph.get(connection.nodeId);
              if (targetRuntime && targetRuntime.def.category === "trigger") {
                const triggerParams = { ...targetRuntime.def.inputs.reduce((acc, p) => { acc[p.key] = targetRuntime.state[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };
                if (targetRuntime.def.type === "trigger.onHit") {
                  if (Math.random() < (triggerParams.chance as number)) {
                    activateNode(g, connection.nodeId, cproj.graph, {
                      x: cproj.x, y: cproj.y, angle: cproj.angle,
                      caster: g.player, sourceNode: cproj.componentId,
                      parentProjectile: cproj, targetEnemy: e,
                    });
                  }
                }
              }
            }
          }
        }

        // Pierce logic
        if (cproj.pierceLeft > 0) {
          cproj.pierceLeft--;
        } else {
          // On-kill triggers
          if (e.hp <= 0) {
            const runtime = cproj.graph.get(cproj.componentId);
            if (runtime) {
              for (const [outputKey, connection] of Object.entries(runtime.node.connections)) {
                const targetRuntime = cproj.graph.get(connection.nodeId);
                if (targetRuntime && targetRuntime.def.category === "trigger" && targetRuntime.def.type === "trigger.onKill") {
                  const triggerParams = { ...targetRuntime.def.inputs.reduce((acc, p) => { acc[p.key] = targetRuntime.state[p.key] ?? p.default; return acc; }, {} as Record<string, unknown>) };
                  if (Math.random() < (triggerParams.chance as number)) {
                    activateNode(g, connection.nodeId, cproj.graph, {
                      x: cproj.x, y: cproj.y, angle: cproj.angle,
                      caster: g.player, sourceNode: cproj.componentId,
                      parentProjectile: cproj, targetEnemy: e,
                    });
                  }
                }
              }
            }
          }
        }

        if (cproj.pierceLeft <= 0) {
          hitEnemy = true; // destroy unless pierce
        }
      }
    }

    if (!hitEnemy) keep.push(cproj);
  }

  g.projectiles = keep.concat(spawned);
}

/** Update component auras (called from engine.ts update loop) */
export function updateComponentAuras(g: GameState, dt: number): void {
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
        op.angle = aura.angle + op.angle; // maintain relative position
        const x = aura.x + Math.cos(op.angle) * radius;
        const y = aura.y + Math.sin(op.angle) * radius;

        // Check enemies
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

      // Check enemies in ring
      for (const e of g.enemies) {
        const d = Math.hypot(e.x - aura.x, e.y - aura.y);
        const thickness = aura.params.thickness as number || 20;
        if (d >= aura.currentRadius - thickness && d <= aura.currentRadius + thickness) {
          damageEnemy(g, e, damage, 0, 0);
          emitImpact(g, e.x, e.y, 0, [element], 15);
        }
      }

      if (aura.currentRadius >= maxRadius) continue;
    } else if (aura.type === "field") {
      const tickRate = aura.params.tickRate as number || 2;
      const damage = aura.params.damage as number || 5;
      const radius = aura.params.radius as number || 100;
      const element = (aura.params.element as ElementId) || "Air";
      const followCaster = aura.params.followCaster as boolean || false;

      if (followCaster) {
        aura.x = g.player.x;
        aura.y = g.player.y;
      }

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

/** Draw component auras (called from engine.ts draw loop) */
export function drawComponentAuras(ctx: CanvasRenderingContext2D, g: GameState): void {
  if (!g.auras) return;

  for (const aura of g.auras) {
    const age = g.time - aura.startTime;
    const duration = aura.params.duration as number || 999;
    const alpha = Math.max(0, 1 - age / duration);

    ctx.save();
    ctx.globalAlpha = alpha * 0.6;

    if (aura.type === "orbital" && aura.projectiles) {
      const size = aura.params.size as number || 10;
      const element = (aura.params.element as ElementId) || "Earth";
      const color = element === "Fire" ? "#ff6b35" : element === "Water" ? "#2f9dff" : element === "Earth" ? "#4fae35" : element === "Air" ? "#67e8f9" : element === "Lightning" ? "#facc15" : "#b06bff";

      for (const op of aura.projectiles) {
        const x = aura.x + Math.cos(op.angle) * (aura.params.radius as number || 120);
        const y = aura.y + Math.sin(op.angle) * (aura.params.radius as number || 120);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else if (aura.type === "nova") {
      const color = (aura.params.element as ElementId) === "Arcane" ? "#b06bff" : "#facc15";
      ctx.strokeStyle = color;
      ctx.lineWidth = (aura.params.thickness as number || 20) * alpha;
      ctx.beginPath();
      ctx.arc(aura.x, aura.y, aura.currentRadius || 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(aura.x, aura.y, aura.currentRadius || 0, 0, TAU);
      ctx.fill();
    } else if (aura.type === "field") {
      const color = (aura.params.element as ElementId) === "Air" ? "#67e8f9" : "#4fae35";
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(aura.x, aura.y, aura.params.radius as number || 100, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = alpha * 0.05;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(aura.x, aura.y, aura.params.radius as number || 100, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }
}