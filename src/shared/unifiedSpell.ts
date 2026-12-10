/**
 * Unified Spell System — Dots ARE Nodes
 *
 * Each dot on the path is a graph node that can have components attached.
 * Path order = execution order. Components on a dot activate when the spell
 * reaches that dot during cast.
 */

import type { ComponentType, ComponentDef, SpellNode, ComponentSpell, ElementId } from "./componentSpell";
export type { ElementId } from "./componentSpell";
import type { ForgeDot, DotEvent } from "./path";
export type { ForgeDot, DotEvent } from "./path";
import { COMPONENT_REGISTRY, getComponentDef, computeSpellMana, ELEMENTS } from "./componentSpell";
import { buildDense, pointAtDist, type DensePt } from "./path";

/** A dot on the path, extended with attached components. */
export type UnifiedDot = ForgeDot & {
  /** Components attached to this dot (executed when spell reaches this dot) */
  components: UnifiedComponent[];
};

/** A component instance attached to a dot, with its parameter values. */
export type UnifiedComponent = {
  id: number; // unique instance id
  type: ComponentType;
  params: Record<string, string | number | boolean | { x: number; y: number }>;
};

/** Complete unified spell definition. */
export type UnifiedSpell = {
  id: string;
  name: string;
  slot: number; // 0-9
  dots: UnifiedDot[];
  elements: ElementId[]; // primary elements for visual identity
  createdAt: number;
  totalManaCost: number;
};

export const UNIFIED_SPELL_KEY = "spellcraft.unified.v1";

/** Generate a unique id for dots/components. */
let idCounter = 0;
export function genId(prefix = "u"): number {
  return ++idCounter + Date.now() % 10000;
}

/** Compute total mana from all components on all dots. Additive, transparent. */
export function computeUnifiedSpellMana(dots: UnifiedDot[]): number {
  let total = 0;
  for (const dot of dots) {
    for (const comp of dot.components) {
      const def = COMPONENT_REGISTRY[comp.type];
      if (def) total += def.baseManaCost;
    }
  }
  return total;
}

/** Create a new empty unified spell with one starting dot. */
export function createUnifiedSpell(slot: number, name = "New Spell"): UnifiedSpell {
  const startDot: UnifiedDot = {
    id: genId("dot"),
    x: 380,
    y: 486,
    size: 22,
    event: "none",
    components: [],
  };
  return {
    id: String(genId("spell")),
    name,
    slot,
    dots: [startDot],
    elements: ["Fire"],
    createdAt: Date.now(),
    totalManaCost: 0,
  };
}

/** Validate a unified spell for saving. */
export function validateUnifiedSpell(spell: UnifiedSpell): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!spell.name.trim()) errors.push("Spell needs a name");
  if (spell.dots.length < 2) errors.push("Spell needs at least 2 dots (start + end)");
  if (spell.totalManaCost > 50) errors.push(`Mana cost ${spell.totalManaCost} exceeds limit (50)`);
  const hasOnCast = spell.dots.some(d => d.components.some(c => c.type === "trigger.onCast"));
  if (!hasOnCast) errors.push("Spell needs an 'On Cast' trigger component on some dot");
  return { valid: errors.length === 0, errors };
}

/** Save unified spell to localStorage (one per slot). */
export function saveUnifiedSpell(spell: UnifiedSpell): void {
  try {
    const existing = loadUnifiedSpells();
    const next = [...existing.filter((s) => s.slot !== spell.slot), spell];
    localStorage.setItem(UNIFIED_SPELL_KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
}

/** Load all unified spells. */
export function loadUnifiedSpells(): UnifiedSpell[] {
  try {
    const raw = localStorage.getItem(UNIFIED_SPELL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Get unified spell for a slot. */
export function getUnifiedSpellForSlot(slot: number): UnifiedSpell | null {
  return loadUnifiedSpells().find((s) => s.slot === slot) ?? null;
}

/** Delete unified spell for a slot. */
export function deleteUnifiedSpell(slot: number): void {
  try {
    const existing = loadUnifiedSpells();
    localStorage.setItem(UNIFIED_SPELL_KEY, JSON.stringify(existing.filter((s) => s.slot !== slot)));
  } catch { /* storage unavailable */ }
}

/** Convert legacy ForgeDot[] (dots + split/mine/burst events) to UnifiedDot[]. */
export function convertLegacyDotsToUnified(
  dots: ForgeDot[],
  elements: ElementId[]
): UnifiedDot[] {
  return dots.map((dot) => {
    const components: UnifiedComponent[] = [];
    // Convert legacy beat events to equivalent components
    if (dot.event === "split") {
      components.push({
        id: genId("comp"),
        type: "projectile.spread",
        params: { count: 3, angle: 30, damage: 8, speed: 550, lifetime: 1.2, size: 7, element: elements[0] || "Fire" },
      });
    } else if (dot.event === "mine") {
      components.push({
        id: genId("comp"),
        type: "aura.field",
        params: { radius: 95, duration: 0.9, tickRate: 1, damage: 12, element: elements[0] || "Earth", followCaster: false },
      });
      // Timed trigger to detonate
      components.push({
        id: genId("comp"),
        type: "trigger.timed",
        params: { delay: 0.9, repeat: false, interval: 1, maxRepeats: 1 },
      });
    } else if (dot.event === "burst") {
      components.push({
        id: genId("comp"),
        type: "aura.nova",
        params: { maxRadius: 100, speed: 400, damage: 18, thickness: 20, element: elements[0] || "Arcane" },
      });
    }
    return { ...dot, components };
  });
}

/** Convert legacy ComponentSpell (graph) to UnifiedSpell. */
export function convertComponentSpellToUnified(spell: ComponentSpell): UnifiedSpell {
  // For graph spells, create a linear path with components on dots
  // We'll place components on dots in topological order
  const dots: UnifiedDot[] = [];
  
  // Build adjacency from connections
  const nodeMap = new Map(spell.nodes.map(n => [n.id, n]));
  const indegree = new Map<string, number>();
  spell.nodes.forEach(n => indegree.set(n.id, 0));
  spell.nodes.forEach(n => {
    Object.values(n.connections).forEach(conn => {
      indegree.set(conn.nodeId, (indegree.get(conn.nodeId) || 0) + 1);
    });
  });
  
  // Topological sort
  const queue = spell.nodes.filter(n => indegree.get(n.id) === 0);
  const sorted: SpellNode[] = [];
  while (queue.length) {
    const n = queue.shift()!;
    sorted.push(n);
    Object.values(n.connections).forEach(conn => {
      const deg = indegree.get(conn.nodeId)! - 1;
      indegree.set(conn.nodeId, deg);
      if (deg === 0) queue.push(nodeMap.get(conn.nodeId)!);
    });
  }
  
  // Create dots for each node in topological order
  sorted.forEach((node, i) => {
    const x = 380 + (i % 5) * 80 - 160;
    const y = 486 - Math.floor(i / 5) * 80;
    const components: UnifiedComponent[] = [];
    
    // Convert this node to a component on the dot
    if (node.type !== "trigger.onCast") {
      const def = getComponentDef(node.type);
      const params: Record<string, string | number | boolean | { x: number; y: number }> = {};
      def.inputs.forEach(p => {
        params[p.key] = (node.params[p.key] ?? p.default) as string | number | boolean | { x: number; y: number };
      });
      components.push({ id: genId("comp"), type: node.type, params });
    }
    
    dots.push({
      id: genId("dot"),
      x, y,
      size: 22,
      event: "none",
      components,
    });
  });
  
  // Ensure at least 2 dots
  if (dots.length < 2) {
    dots.push({ id: genId("dot"), x: 460, y: 300, size: 22, event: "none", components: [] });
  }
  
  return {
    id: spell.id,
    name: spell.name,
    slot: spell.slot,
    dots,
    elements: ["Fire"],
    createdAt: spell.createdAt,
    totalManaCost: spell.totalManaCost,
  };
}

/** Convert UnifiedSpell to legacy ForgedSpell for backward compatibility. */
export function convertUnifiedToForged(spell: UnifiedSpell): import("./forgedSpell").ForgedSpell {
  // Flatten components into a simple dot path for legacy battle system
  const dots: import("./path").ForgeDot[] = spell.dots.map(d => ({
    id: d.id,
    x: d.x,
    y: d.y,
    size: d.size,
    event: d.components.some(c => c.type === "projectile.spread") ? "split" :
           d.components.some(c => c.type === "aura.field") ? "mine" :
           d.components.some(c => c.type === "aura.nova") ? "burst" : "none",
  }));
  
  // Compute stats from components (rough approximation)
  const totalDamage = spell.dots.reduce((sum, d) => sum + d.components
    .filter(c => c.type.startsWith("projectile") || c.type.startsWith("aura"))
    .reduce((s, c) => s + (c.params.damage as number || 0), 0), 0);
  
  return {
    id: spell.id,
    name: spell.name,
    slot: spell.slot,
    elements: spell.elements,
    dots,
    stats: {
      damage: Math.max(10, Math.min(45, Math.round(totalDamage / Math.max(1, spell.dots.length)))),
      mana: spell.totalManaCost,
      cooldown: Math.max(0.45, Math.min(3.2, 0.5 + spell.totalManaCost * 0.05)),
    },
    createdAt: spell.createdAt,
  };
}

/** Sample the unified spell path into dense points for battle. */
export function buildUnifiedDense(dots: UnifiedDot[]): DensePt[] {
  const legacyDots = dots.map(d => ({ id: d.id, x: d.x, y: d.y, size: d.size, event: d.event }));
  return buildDense(legacyDots);
}

/** Get components at a specific distance along the path. */
export function getComponentsAtDist(
  dots: UnifiedDot[],
  dense: DensePt[],
  dist: number
): UnifiedComponent[] {
  // Find the closest dot to this distance
  let closestDot = dots[0];
  let closestDist = Infinity;
  for (const dot of dots) {
    const dotDense = dense.find(p => p.x === dot.x && p.y === dot.y);
    if (dotDense) {
      const d = Math.abs(dotDense.dist - dist);
      if (d < closestDist) {
        closestDist = d;
        closestDot = dot;
      }
    }
  }
  return closestDot.components;
}