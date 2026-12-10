/**
 * Component-based spell system.
 *
 * A spell is a directed graph of nodes. Each node is a Component with typed
 * inputs/outputs. The graph executes topologically each cast.
 *
 * Mana = sum of component base costs (additive). No hidden formulas.
 */

export type ComponentType =
  // Projectiles
  | "projectile.bullet"
  | "projectile.spread"
  | "projectile.homing"
  | "projectile.orb"
  // Auras (persistent zones around caster or position)
  | "aura.orbital"
  | "aura.nova"
  | "aura.field"
  // Triggers (when to activate child components)
  | "trigger.onCast"
  | "trigger.onHit"
  | "trigger.onKill"
  | "trigger.timed"
  | "trigger.proximity"
  // Modifiers (alter other components' behaviour)
  | "modifier.damage"
  | "modifier.speed"
  | "modifier.pierce"
  | "modifier.chain"
  | "modifier.status"
  | "modifier.multishot"
  | "modifier.lifetime";

export type ParamType = "number" | "vector2" | "element" | "boolean" | "componentRef";

export type ComponentParam = {
  key: string;
  label: string;
  type: ParamType;
  default: number | { x: number; y: number } | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  /** For componentRef: which component type(s) this can connect to */
  accepts?: ComponentType[];
};

export type ComponentDef = {
  type: ComponentType;
  name: string;
  category: "projectile" | "aura" | "trigger" | "modifier";
  description: string;
  baseManaCost: number;
  inputs: ComponentParam[];
  outputs: ComponentParam[];
  /** Visual colour for the node */
  color: string;
};

/** All available components — the "palette" the Forge shows. */
export const COMPONENT_REGISTRY: Record<ComponentType, ComponentDef> = {
  // PROJECTILES
  "projectile.bullet": {
    type: "projectile.bullet",
    name: "Bullet",
    category: "projectile",
    description: "A single straight projectile.",
    baseManaCost: 4,
    color: "#ff6b35",
    inputs: [
      { key: "damage", label: "Damage", type: "number", default: 10, min: 1, max: 100 },
      { key: "speed", label: "Speed", type: "number", default: 600, min: 100, max: 2000 },
      { key: "lifetime", label: "Lifetime (s)", type: "number", default: 1.5, min: 0.2, max: 10 },
      { key: "size", label: "Size", type: "number", default: 8, min: 2, max: 40 },
      { key: "element", label: "Element", type: "element", default: "Fire" },
    ],
    outputs: [
      { key: "projectile", label: "Projectile", type: "componentRef", default: "", accepts: ["trigger.onHit", "trigger.onKill", "modifier.damage", "modifier.speed", "modifier.pierce", "modifier.chain", "modifier.status", "modifier.multishot", "modifier.lifetime"] },
    ],
  },
  "projectile.spread": {
    type: "projectile.spread",
    name: "Spread Shot",
    category: "projectile",
    description: "Multiple projectiles in a cone.",
    baseManaCost: 6,
    color: "#ff8c2e",
    inputs: [
      { key: "count", label: "Count", type: "number", default: 3, min: 2, max: 12 },
      { key: "angle", label: "Spread Angle (°)", type: "number", default: 30, min: 5, max: 180 },
      { key: "damage", label: "Damage Each", type: "number", default: 8, min: 1, max: 80 },
      { key: "speed", label: "Speed", type: "number", default: 550, min: 100, max: 2000 },
      { key: "lifetime", label: "Lifetime (s)", type: "number", default: 1.2, min: 0.2, max: 10 },
      { key: "size", label: "Size", type: "number", default: 7, min: 2, max: 30 },
      { key: "element", label: "Element", type: "element", default: "Fire" },
    ],
    outputs: [
      { key: "projectile", label: "Projectiles", type: "componentRef", default: "", accepts: ["trigger.onHit", "trigger.onKill", "modifier.damage", "modifier.speed", "modifier.pierce", "modifier.chain", "modifier.status", "modifier.multishot", "modifier.lifetime"] },
    ],
  },
  "projectile.homing": {
    type: "projectile.homing",
    name: "Homing Missile",
    category: "projectile",
    description: "Seeks nearest enemy within range.",
    baseManaCost: 8,
    color: "#a855f7",
    inputs: [
      { key: "damage", label: "Damage", type: "number", default: 12, min: 1, max: 100 },
      { key: "speed", label: "Speed", type: "number", default: 400, min: 100, max: 1500 },
      { key: "turnRate", label: "Turn Rate", type: "number", default: 4, min: 0.5, max: 20 },
      { key: "range", label: "Acquire Range", type: "number", default: 500, min: 100, max: 1200 },
      { key: "lifetime", label: "Lifetime (s)", type: "number", default: 3, min: 0.5, max: 15 },
      { key: "size", label: "Size", type: "number", default: 10, min: 3, max: 40 },
      { key: "element", label: "Element", type: "element", default: "Lightning" },
    ],
    outputs: [
      { key: "projectile", label: "Projectile", type: "componentRef", default: "", accepts: ["trigger.onHit", "trigger.onKill", "modifier.damage", "modifier.speed", "modifier.pierce", "modifier.chain", "modifier.status", "modifier.lifetime"] },
    ],
  },
  "projectile.orb": {
    type: "projectile.orb",
    name: "Orb",
    category: "projectile",
    description: "Slow, large projectile with area on impact.",
    baseManaCost: 10,
    color: "#6fcbff",
    inputs: [
      { key: "damage", label: "Damage", type: "number", default: 25, min: 5, max: 150 },
      { key: "radius", label: "Explosion Radius", type: "number", default: 80, min: 20, max: 300 },
      { key: "speed", label: "Speed", type: "number", default: 300, min: 50, max: 1000 },
      { key: "lifetime", label: "Lifetime (s)", type: "number", default: 4, min: 0.5, max: 20 },
      { key: "size", label: "Size", type: "number", default: 18, min: 5, max: 60 },
      { key: "element", label: "Element", type: "element", default: "Water" },
    ],
    outputs: [
      { key: "projectile", label: "Projectile", type: "componentRef", default: "", accepts: ["trigger.onHit", "trigger.onKill", "modifier.damage", "modifier.speed", "modifier.pierce", "modifier.chain", "modifier.status", "modifier.lifetime"] },
    ],
  },

  // AURAS
  "aura.orbital": {
    type: "aura.orbital",
    name: "Orbiting Projectiles",
    category: "aura",
    description: "Projectiles that orbit the caster, damaging on contact.",
    baseManaCost: 12,
    color: "#4fae35",
    inputs: [
      { key: "count", label: "Orbit Count", type: "number", default: 4, min: 1, max: 16 },
      { key: "radius", label: "Orbit Radius", type: "number", default: 120, min: 40, max: 400 },
      { key: "speed", label: "Orbit Speed (°/s)", type: "number", default: 180, min: 20, max: 720 },
      { key: "damage", label: "Damage Per Hit", type: "number", default: 8, min: 1, max: 60 },
      { key: "duration", label: "Duration (s)", type: "number", default: 6, min: 1, max: 30 },
      { key: "size", label: "Projectile Size", type: "number", default: 10, min: 3, max: 40 },
      { key: "element", label: "Element", type: "element", default: "Earth" },
    ],
    outputs: [
      { key: "aura", label: "Aura", type: "componentRef", default: "", accepts: ["modifier.damage", "modifier.status", "modifier.lifetime"] },
    ],
  },
  "aura.nova": {
    type: "aura.nova",
    name: "Expanding Nova",
    category: "aura",
    description: "A ring that expands from the caster, damaging enemies.",
    baseManaCost: 14,
    color: "#facc15",
    inputs: [
      { key: "maxRadius", label: "Max Radius", type: "number", default: 250, min: 50, max: 600 },
      { key: "speed", label: "Expansion Speed", type: "number", default: 400, min: 100, max: 1200 },
      { key: "damage", label: "Damage", type: "number", default: 20, min: 5, max: 120 },
      { key: "thickness", label: "Ring Thickness", type: "number", default: 20, min: 5, max: 80 },
      { key: "element", label: "Element", type: "element", default: "Arcane" },
    ],
    outputs: [
      { key: "aura", label: "Aura", type: "componentRef", default: "", accepts: ["modifier.damage", "modifier.status"] },
    ],
  },
  "aura.field": {
    type: "aura.field",
    name: "Persistent Field",
    category: "aura",
    description: "A stationary zone that applies effects to enemies inside.",
    baseManaCost: 10,
    color: "#67e8f9",
    inputs: [
      { key: "radius", label: "Radius", type: "number", default: 100, min: 30, max: 300 },
      { key: "duration", label: "Duration (s)", type: "number", default: 5, min: 1, max: 30 },
      { key: "tickRate", label: "Tick Rate (Hz)", type: "number", default: 2, min: 0.5, max: 20 },
      { key: "damage", label: "Damage Per Tick", type: "number", default: 5, min: 1, max: 50 },
      { key: "element", label: "Element", type: "element", default: "Air" },
      { key: "followCaster", label: "Follow Caster", type: "boolean", default: false },
    ],
    outputs: [
      { key: "aura", label: "Aura", type: "componentRef", default: "", accepts: ["modifier.damage", "modifier.status", "modifier.lifetime"] },
    ],
  },

  // TRIGGERS
  "trigger.onCast": {
    type: "trigger.onCast",
    name: "On Cast",
    category: "trigger",
    description: "Activates connected components immediately when spell is cast. Root trigger.",
    baseManaCost: 0,
    color: "#d4af37",
    inputs: [],
    outputs: [
      { key: "activate", label: "Activate", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.orbital", "aura.nova", "aura.field", "trigger.timed"] },
    ],
  },
  "trigger.onHit": {
    type: "trigger.onHit",
    name: "On Hit",
    category: "trigger",
    description: "Activates when the parent projectile hits an enemy.",
    baseManaCost: 2,
    color: "#ff6b35",
    inputs: [
      { key: "chance", label: "Chance", type: "number", default: 1, min: 0, max: 1, step: 0.1 },
      { key: "maxTriggers", label: "Max Triggers", type: "number", default: 3, min: 1, max: 10 },
    ],
    outputs: [
      { key: "activate", label: "Activate", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.nova", "aura.field"] },
    ],
  },
  "trigger.onKill": {
    type: "trigger.onKill",
    name: "On Kill",
    category: "trigger",
    description: "Activates when the parent projectile kills an enemy.",
    baseManaCost: 3,
    color: "#a855f7",
    inputs: [
      { key: "chance", label: "Chance", type: "number", default: 1, min: 0, max: 1, step: 0.1 },
    ],
    outputs: [
      { key: "activate", label: "Activate", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.nova", "aura.field"] },
    ],
  },
  "trigger.timed": {
    type: "trigger.timed",
    name: "Timed Trigger",
    category: "trigger",
    description: "Activates connected components after a delay, optionally repeating.",
    baseManaCost: 2,
    color: "#67e8f9",
    inputs: [
      { key: "delay", label: "Delay (s)", type: "number", default: 1, min: 0, max: 30 },
      { key: "repeat", label: "Repeat", type: "boolean", default: false },
      { key: "interval", label: "Interval (s)", type: "number", default: 1, min: 0.1, max: 30 },
      { key: "maxRepeats", label: "Max Repeats", type: "number", default: 5, min: 1, max: 50 },
    ],
    outputs: [
      { key: "activate", label: "Activate", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.orbital", "aura.nova", "aura.field"] },
    ],
  },
  "trigger.proximity": {
    type: "trigger.proximity",
    name: "Proximity Trigger",
    category: "trigger",
    description: "Activates when an enemy enters range of the parent aura/projectile.",
    baseManaCost: 3,
    color: "#4fae35",
    inputs: [
      { key: "radius", label: "Radius", type: "number", default: 80, min: 20, max: 300 },
      { key: "cooldown", label: "Cooldown (s)", type: "number", default: 0.5, min: 0, max: 10 },
    ],
    outputs: [
      { key: "activate", label: "Activate", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.nova", "aura.field"] },
    ],
  },

  // MODIFIERS
  "modifier.damage": {
    type: "modifier.damage",
    name: "Damage Modifier",
    category: "modifier",
    description: "Multiplies damage of connected projectile/aura.",
    baseManaCost: 2,
    color: "#ff6b35",
    inputs: [
      { key: "multiplier", label: "Multiplier", type: "number", default: 1.5, min: 0.1, max: 5, step: 0.1 },
      { key: "target", label: "Target", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.orbital", "aura.nova", "aura.field"] },
    ],
    outputs: [],
  },
  "modifier.speed": {
    type: "modifier.speed",
    name: "Speed Modifier",
    category: "modifier",
    description: "Multiplies speed of connected projectile.",
    baseManaCost: 1,
    color: "#ff8c2e",
    inputs: [
      { key: "multiplier", label: "Multiplier", type: "number", default: 1.3, min: 0.2, max: 3, step: 0.1 },
      { key: "target", label: "Target", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb"] },
    ],
    outputs: [],
  },
  "modifier.pierce": {
    type: "modifier.pierce",
    name: "Pierce",
    category: "modifier",
    description: "Allows projectile to pass through N enemies.",
    baseManaCost: 3,
    color: "#a855f7",
    inputs: [
      { key: "count", label: "Pierce Count", type: "number", default: 2, min: 1, max: 10 },
      { key: "target", label: "Target", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb"] },
    ],
    outputs: [],
  },
  "modifier.chain": {
    type: "modifier.chain",
    name: "Chain Lightning",
    category: "modifier",
    description: "On hit, arcs to nearby enemies.",
    baseManaCost: 5,
    color: "#facc15",
    inputs: [
      { key: "targets", label: "Chain Targets", type: "number", default: 2, min: 1, max: 8 },
      { key: "range", label: "Chain Range", type: "number", default: 200, min: 50, max: 600 },
      { key: "damageFalloff", label: "Damage Falloff", type: "number", default: 0.7, min: 0.1, max: 1, step: 0.1 },
      { key: "target", label: "Target", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb"] },
    ],
    outputs: [],
  },
  "modifier.status": {
    type: "modifier.status",
    name: "Status Effect",
    category: "modifier",
    description: "Applies a status effect on hit.",
    baseManaCost: 3,
    color: "#6fcbff",
    inputs: [
      { key: "effect", label: "Effect", type: "element", default: "Fire" },
      { key: "duration", label: "Duration (s)", type: "number", default: 3, min: 0.5, max: 20 },
      { key: "potency", label: "Potency", type: "number", default: 1, min: 0.1, max: 5, step: 0.1 },
      { key: "target", label: "Target", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.orbital", "aura.nova", "aura.field"] },
    ],
    outputs: [],
  },
  "modifier.multishot": {
    type: "modifier.multishot",
    name: "Multishot",
    category: "modifier",
    description: "Fires additional projectiles alongside the target.",
    baseManaCost: 4,
    color: "#ff8c2e",
    inputs: [
      { key: "extra", label: "Extra Projectiles", type: "number", default: 1, min: 1, max: 5 },
      { key: "spread", label: "Spread Angle (°)", type: "number", default: 15, min: 1, max: 90 },
      { key: "target", label: "Target", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.homing"] },
    ],
    outputs: [],
  },
  "modifier.lifetime": {
    type: "modifier.lifetime",
    name: "Extended Lifetime",
    category: "modifier",
    description: "Increases lifetime of projectile or aura.",
    baseManaCost: 1,
    color: "#67e8f9",
    inputs: [
      { key: "multiplier", label: "Lifetime Multiplier", type: "number", default: 2, min: 0.5, max: 10, step: 0.1 },
      { key: "target", label: "Target", type: "componentRef", default: "", accepts: ["projectile.bullet", "projectile.spread", "projectile.homing", "projectile.orb", "aura.orbital", "aura.field"] },
    ],
    outputs: [],
  },
};

// ElementId and ELEMENTS are re-exported from forgedSpell for consistency
export { type ElementId, ELEMENTS } from "./forgedSpell";

export function getComponentDef(type: ComponentType): ComponentDef {
  return COMPONENT_REGISTRY[type];
}

export function getComponentsByCategory(category: ComponentDef["category"]): ComponentDef[] {
  return Object.values(COMPONENT_REGISTRY).filter((c) => c.category === category);
}

/** A node instance in a spell graph. */
export type SpellNode = {
  id: string;
  type: ComponentType;
  position: { x: number; y: number };
  /** Parameter values keyed by param.key */
  params: Record<string, number | { x: number; y: number } | string | boolean>;
  /** Output connections: outputKey -> { targetNodeId, targetInputKey } */
  connections: Record<string, { nodeId: string; inputKey: string }>;
};

/** A complete spell definition. */
export type ComponentSpell = {
  id: string;
  name: string;
  slot: number; // 0-9
  nodes: SpellNode[];
  createdAt: number;
  /** Total mana cost = sum of all node baseManaCost */
  totalManaCost: number;
};

/** Compute total mana from nodes. Additive, transparent. */
export function computeSpellMana(nodes: SpellNode[]): number {
  return nodes.reduce((sum, node) => sum + COMPONENT_REGISTRY[node.type].baseManaCost, 0);
}

export const SPELL_STORAGE_KEY = "spellcraft.spells.v2";

export function saveSpell(spell: ComponentSpell): void {
  try {
    const existing = loadSpells();
    const next = [...existing.filter((s) => s.slot !== spell.slot), spell];
    localStorage.setItem(SPELL_STORAGE_KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
}

export function loadSpells(): ComponentSpell[] {
  try {
    const raw = localStorage.getItem(SPELL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function deleteSpell(slot: number): void {
  try {
    const existing = loadSpells();
    localStorage.setItem(SPELL_STORAGE_KEY, JSON.stringify(existing.filter((s) => s.slot !== slot)));
  } catch { /* storage unavailable */ }
}

export function getSpellForSlot(slot: number): ComponentSpell | null {
  return loadSpells().find((s) => s.slot === slot) ?? null;
}

export function generateSpellId(): string {
  return `spell_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}