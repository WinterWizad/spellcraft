/**
 * Spell Engine Core Types
 * 
 * MUGEN-style: Engine defines framework, spells are data.
 * AI generates spell JSON, engine executes it.
 */

// ============================================
// PRIMITIVE TYPES (Engine-Defined)
// ============================================

export type ElementId = "Fire" | "Water" | "Earth" | "Air" | "Lightning" | "Arcane";

export type ComponentType = 
  // Emitters
  | "projectile.linear"
  | "projectile.spiral"
  | "projectile.spread"
  | "projectile.homing"
  | "projectile.orb"
  | "aura.orbital"
  | "aura.nova"
  | "aura.field"
  // Triggers
  | "trigger.onCast"
  | "trigger.onHit"
  | "trigger.onKill"
  | "trigger.onUpdate"
  | "trigger.onTimer"
  | "trigger.onProximity"
  // Modifiers
  | "modifier.damage"
  | "modifier.speed"
  | "modifier.pierce"
  | "modifier.chain"
  | "modifier.homing"
  | "modifier.trail"
  | "modifier.size"
  | "modifier.lifetime"
  | "modifier.gravity"
  | "modifier.element"
  // Conditions
  | "condition.random"
  | "condition.distance"
  | "condition.enemyCount"
  | "condition.health"
  | "condition.element";

export interface ComponentParams {
  [key: string]: number | string | boolean | number[];
}

export interface ConditionNode {
  type: "condition.random" | "condition.distance" | "condition.enemyCount" | "condition.health" | "condition.element";
  params: ComponentParams;
}

export interface ComponentNode {
  type: ComponentType;
  params: ComponentParams;
  lifetime?: number;           // seconds, -1 = infinite
  triggers?: {
    onCast?: ComponentNode[];
    onHit?: ComponentNode[];
    onKill?: ComponentNode[];
    onUpdate?: ComponentNode[];
    onTimer?: { interval: number; children: ComponentNode[] };
    onProximity?: { radius: number; children: ComponentNode[] };
  };
  conditions?: ConditionNode[];
}

export interface SpellMetadata {
  manaCost: number;
  cooldown: number;
  tags: string[];
}

export interface SpellData {
  id: string;
  name: string;
  slot: number;           // 0-9
  version: number;
  root: ComponentNode;
  metadata: SpellMetadata;
}

// ============================================
// RUNTIME TYPES (Engine-internal)
// ============================================

export interface SpellRuntimeContext {
  getTime: () => number;
  getDeltaTime: () => number;
  getPlayer: () => { x: number; y: number; angle: number };
  getEnemies: () => Array<{ id: string; x: number; y: number; radius: number; hp: number; element?: string }>;
  getProjectiles: () => ActiveProjectile[];
  getAuras: () => ActiveAura[];
  
  createProjectile: (config: ProjectileConfig) => ActiveProjectile;
  createAura: (config: AuraConfig) => ActiveAura;
  createModifier: (config: ModifierConfig) => ActiveModifier;
  removeProjectile: (id: string) => void;
  removeAura: (id: string) => void;
  removeModifier: (id: string) => void;
  
  emitHit: (projectile: ActiveProjectile, target: any) => void;
  emitKill: (projectile: ActiveProjectile, target: any) => void;
  emitTimer: (component: ActiveComponent) => void;
  emitProximity: (component: ActiveComponent, target: any) => void;
  
  spawnParticles: (config: ParticleConfig) => void;
  spawnImpact: (config: ImpactConfig) => void;
  
  playSound: (soundId: string) => void;
  consumeMana: (amount: number) => boolean;
  getMana: () => number;
  screenShake: (intensity: number, duration: number) => void;
}

export interface ProjectileConfig {
  x: number;
  y: number;
  angle: number;
  speed: number;
  damage: number;
  size: number;
  element: string;
  lifetime: number;
  pierce: number;
  homing: boolean;
  turnRate: number;
  acquireRange: number;
  trail: TrailConfig | null;
  pierceCount: number;
  chainTargets: number;
  chainRange: number;
  chainFalloff: number;
  gravity: number;
  gravityDir: number;
  damageMultiplier: number;
  speedMultiplier: number;
  sizeMultiplier: number;
  elementOverride: string | null;
}

export interface AuraConfig {
  type: "orbital" | "nova" | "field";
  x: number;
  y: number;
  params: Record<string, any>;
  lifetime: number;
}

export interface ModifierConfig {
  targetId: string;
  type: string;
  params: Record<string, any>;
  lifetime: number;
}

export interface TrailConfig {
  color: string;
  duration: number;
  interval: number;
  timer: number;
}

export interface ParticleConfig {
  x: number;
  y: number;
  count: number;
  color: string;
  size: number;
  speed: number;
  lifetime: number;
  gravity?: number;
}

export interface ImpactConfig {
  x: number;
  y: number;
  element: string;
  radius: number;
}

export interface ActiveComponent {
  id: string;
  type: string;
  params: Record<string, any>;
  parentId: string | null;
  depth: number;
  lifetime: number;
  age: number;
  state: Record<string, any>;
  active: boolean;
  triggers: Record<string, any>;
  conditions: any[];
}

export interface ActiveProjectile {
  id: string;
  sourceComponentId: string;
  sourceId: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  damage: number;
  size: number;
  element: string;
  lifetime: number;
  age: number;
  pierce: number;
  homing: boolean;
  turnRate: number;
  acquireRange: number;
  trail: TrailConfig | null;
  pierceCount: number;
  chainTargets: number;
  chainRange: number;
  chainFalloff: number;
  gravity: number;
  gravityDir: number;
  damageMultiplier: number;
  speedMultiplier: number;
  sizeMultiplier: number;
  elementOverride: string | null;
  hitIds: string[];
  active: boolean;
  sourceComponent: any;
}

export interface ActiveAura {
  id: string;
  sourceComponentId: string;
  type: "orbital" | "nova" | "field";
  x: number;
  y: number;
  params: Record<string, any>;
  lifetime: number;
  age: number;
  state: Record<string, any>;
  active: boolean;
}

export interface ActiveModifier {
  id: string;
  sourceComponentId: string;
  targetId: string;
  type: string;
  params: Record<string, any>;
  lifetime: number;
  age: number;
  state: Record<string, any>;
  active: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  gravity: number;
}

export interface ImpactEffect {
  x: number;
  y: number;
  element: string;
  radius: number;
  age: number;
  maxAge: number;
}

// ============================================
// PARAMETER SCHEMAS (for validation)
// ============================================

export const PARAM_SCHEMAS: Record<ComponentType, Record<string, { type: string; required: boolean; default?: any; min?: number; max?: number; enum?: string[] }>> = {
  // Emitters
  "projectile.linear": {
    speed: { type: "number", required: true, min: 50, max: 2000 },
    damage: { type: "number", required: true, min: 1, max: 200 },
    size: { type: "number", required: true, min: 2, max: 60 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] },
    maxDistance: { type: "number", required: false, default: 800, min: 50, max: 2000 }
  },
  "projectile.spiral": {
    radius: { type: "number", required: true, min: 20, max: 300 },
    speed: { type: "number", required: true, min: 50, max: 1500 },
    damage: { type: "number", required: true, min: 1, max: 200 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] },
    revolutions: { type: "number", required: false, default: 3, min: 0.5, max: 20 }
  },
  "projectile.spread": {
    count: { type: "number", required: true, min: 2, max: 16 },
    angle: { type: "number", required: true, min: 5, max: 180 },
    speed: { type: "number", required: true, min: 50, max: 2000 },
    damage: { type: "number", required: true, min: 1, max: 150 },
    size: { type: "number", required: true, min: 2, max: 40 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] }
  },
  "projectile.homing": {
    speed: { type: "number", required: true, min: 50, max: 1500 },
    turnRate: { type: "number", required: true, min: 0.5, max: 20 },
    acquireRange: { type: "number", required: true, min: 50, max: 1000 },
    damage: { type: "number", required: true, min: 1, max: 200 },
    size: { type: "number", required: true, min: 3, max: 50 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] }
  },
  "projectile.orb": {
    speed: { type: "number", required: true, min: 50, max: 1000 },
    damage: { type: "number", required: true, min: 5, max: 300 },
    radius: { type: "number", required: true, min: 20, max: 400 },
    size: { type: "number", required: true, min: 5, max: 80 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] }
  },
  "aura.orbital": {
    count: { type: "number", required: true, min: 1, max: 20 },
    radius: { type: "number", required: true, min: 30, max: 500 },
    speed: { type: "number", required: true, min: 20, max: 720 },
    damage: { type: "number", required: true, min: 1, max: 100 },
    size: { type: "number", required: true, min: 3, max: 50 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] },
    duration: { type: "number", required: true, min: 1, max: 30 }
  },
  "aura.nova": {
    maxRadius: { type: "number", required: true, min: 50, max: 800 },
    speed: { type: "number", required: true, min: 50, max: 2000 },
    damage: { type: "number", required: true, min: 5, max: 200 },
    thickness: { type: "number", required: true, min: 5, max: 100 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] }
  },
  "aura.field": {
    radius: { type: "number", required: true, min: 20, max: 400 },
    duration: { type: "number", required: true, min: 1, max: 60 },
    tickRate: { type: "number", required: true, min: 0.5, max: 20 },
    damage: { type: "number", required: true, min: 1, max: 100 },
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] },
    followCaster: { type: "boolean", required: false, default: false }
  },

  // Triggers
  "trigger.onCast": {},
  "trigger.onHit": {
    chance: { type: "number", required: false, default: 1, min: 0, max: 1 },
    maxTriggers: { type: "number", required: false, default: 3, min: 1, max: 10 }
  },
  "trigger.onKill": {
    chance: { type: "number", required: false, default: 1, min: 0, max: 1 }
  },
  "trigger.onUpdate": {},
  "trigger.onTimer": {
    interval: { type: "number", required: true, min: 0.1, max: 30 }
  },
  "trigger.onProximity": {
    radius: { type: "number", required: true, min: 20, max: 500 }
  },

  // Modifiers
  "modifier.damage": {
    multiplier: { type: "number", required: true, min: 0.1, max: 10 }
  },
  "modifier.speed": {
    multiplier: { type: "number", required: true, min: 0.1, max: 5 }
  },
  "modifier.pierce": {
    count: { type: "number", required: true, min: 1, max: 20 }
  },
  "modifier.chain": {
    targets: { type: "number", required: true, min: 1, max: 10 },
    range: { type: "number", required: true, min: 50, max: 800 },
    damageFalloff: { type: "number", required: false, default: 0.7, min: 0.1, max: 1 }
  },
  "modifier.homing": {
    turnRate: { type: "number", required: true, min: 0.5, max: 30 },
    acquireRange: { type: "number", required: true, min: 50, max: 1000 }
  },
  "modifier.trail": {
    color: { type: "string", required: true },
    duration: { type: "number", required: true, min: 0.1, max: 10 },
    interval: { type: "number", required: false, default: 0.05, min: 0.01, max: 1 }
  },
  "modifier.size": {
    multiplier: { type: "number", required: true, min: 0.1, max: 5 }
  },
  "modifier.lifetime": {
    multiplier: { type: "number", required: true, min: 0.1, max: 20 }
  },
  "modifier.gravity": {
    strength: { type: "number", required: true, min: 0, max: 1000 },
    direction: { type: "string", required: false, default: "down" }
  },
  "modifier.element": {
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] }
  },

  // Conditions
  "condition.random": {
    probability: { type: "number", required: true, min: 0, max: 1 }
  },
  "condition.distance": {
    maxDistance: { type: "number", required: true, min: 10, max: 2000 }
  },
  "condition.enemyCount": {
    minCount: { type: "number", required: true, min: 1, max: 20 },
    maxDistance: { type: "number", required: false, default: 500 }
  },
  "condition.health": {
    maxHealthPercent: { type: "number", required: true, min: 0, max: 1 }
  },
  "condition.element": {
    element: { type: "string", required: true, enum: ["Fire", "Water", "Earth", "Air", "Lightning", "Arcane"] }
  }
};

// ============================================
// COMPONENT COSTS (for mana calculation)
// ============================================

export const COMPONENT_COSTS: Record<ComponentType, number> = {
  "projectile.linear": 4,
  "projectile.spiral": 8,
  "projectile.spread": 6,
  "projectile.homing": 10,
  "projectile.orb": 12,
  "aura.orbital": 14,
  "aura.nova": 16,
  "aura.field": 10,
  "trigger.onCast": 0,
  "trigger.onHit": 2,
  "trigger.onKill": 3,
  "trigger.onUpdate": 1,
  "trigger.onTimer": 2,
  "trigger.onProximity": 3,
  "modifier.damage": 2,
  "modifier.speed": 1,
  "modifier.pierce": 3,
  "modifier.chain": 5,
  "modifier.homing": 4,
  "modifier.trail": 2,
  "modifier.size": 1,
  "modifier.lifetime": 1,
  "modifier.gravity": 3,
  "modifier.element": 2,
  "condition.random": 0,
  "condition.distance": 1,
  "condition.enemyCount": 1,
  "condition.health": 1,
  "condition.element": 1
};

// ============================================
// UTILITY FUNCTIONS
// ============================================

export function computeSpellMana(root: ComponentNode): number {
  let total = COMPONENT_COSTS[root.type] || 0;
  
  if (root.triggers) {
    Object.values(root.triggers).forEach(children => {
      if (Array.isArray(children)) {
        children.forEach(child => total += computeSpellMana(child));
      } else if (children && 'children' in children) {
        children.children.forEach(child => total += computeSpellMana(child));
      }
    });
  }
  
  return total;
}

export function validateParams(type: ComponentType, params: ComponentParams): { valid: boolean; errors: string[] } {
  const schema = PARAM_SCHEMAS[type];
  if (!schema) return { valid: false, errors: [`Unknown component type: ${type}`] };
  
  const errors: string[] = [];
  
  // Check required params
  for (const [key, spec] of Object.entries(schema)) {
    if (spec.required && !(key in params)) {
      errors.push(`Missing required parameter: ${key}`);
      continue;
    }
    if (!(key in params)) continue;
    
    const value = params[key];
    
    // Type check
    if (spec.type === "number" && typeof value !== "number") {
      errors.push(`Parameter ${key} must be a number`);
    } else if (spec.type === "string" && typeof value !== "string") {
      errors.push(`Parameter ${key} must be a string`);
    } else if (spec.type === "boolean" && typeof value !== "boolean") {
      errors.push(`Parameter ${key} must be a boolean`);
    }
    
    // Range/enum checks
    if (typeof value === "number") {
      if (spec.min !== undefined && value < spec.min) errors.push(`${key} must be >= ${spec.min}`);
      if (spec.max !== undefined && value > spec.max) errors.push(`${key} must be <= ${spec.max}`);
    }
    if (typeof value === "string" && spec.enum && !spec.enum.includes(value)) {
      errors.push(`${key} must be one of: ${spec.enum.join(", ")}`);
    }
  }
  
  // Check for unknown params
  for (const key of Object.keys(params)) {
    if (!(key in schema)) {
      errors.push(`Unknown parameter: ${key}`);
    }
  }
  
  return { valid: errors.length === 0, errors };
}

export function validateSpell(root: ComponentNode, depth = 0): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  
  if (depth > 5) {
    errors.push("Max component depth exceeded (5)");
    return { valid: false, errors };
  }
  
  const paramValidation = validateParams(root.type, root.params);
  errors.push(...paramValidation.errors);
  
  if (root.triggers) {
    Object.entries(root.triggers).forEach(([event, children]) => {
      if (Array.isArray(children)) {
        children.forEach(child => {
          const childValidation = validateSpell(child, depth + 1);
          errors.push(...childValidation.errors);
        });
      } else if (children && 'children' in children) {
        children.children.forEach(child => {
          const childValidation = validateSpell(child, depth + 1);
          errors.push(...childValidation.errors);
        });
      }
    });
  }
  
  return { valid: errors.length === 0, errors };
}