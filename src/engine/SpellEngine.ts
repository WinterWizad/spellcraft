/**
 * Spell Engine - Main execution loop for spell components
 * 
 * Runs component trees each frame, handles physics, collisions, triggers.
 */

import type { 
  SpellData, 
  ComponentNode, 
  SpellRuntimeContext, 
  ActiveComponent,
  ActiveProjectile,
  ActiveAura,
  ActiveModifier,
  ProjectileConfig,
  AuraConfig,
  TrailConfig,
  ParticleConfig,
  ImpactConfig,
  ComponentType
} from "./SpellTypes";
import { COMPONENT_REGISTRY, getExecutor } from "./ComponentRegistry";
import { validateSpell, computeSpellMana } from "./SpellTypes";

// ============================================
// ENGINE-SPECIFIC ENTITY TYPES (Internal)
// ============================================

interface EngineProjectile {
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

interface EngineAura {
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

interface EngineModifier {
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

interface Particle {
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

interface ImpactEffect {
  x: number;
  y: number;
  element: string;
  radius: number;
  age: number;
  maxAge: number;
}

// ============================================
// SPELL ENGINE
// ============================================

export class SpellEngine {
  private projectiles: EngineProjectile[] = [];
  private auras: EngineAura[] = [];
  private modifiers: EngineModifier[] = [];
  private particles: Particle[] = [];
  private impacts: ImpactEffect[] = [];
  
  private context: SpellRuntimeContext;
  private componentIdCounter = 0;
  private projectileIdCounter = 0;
  private auraIdCounter = 0;
  private modifierIdCounter = 0;
  
  constructor(context: SpellRuntimeContext) {
    this.context = this.createContextWrapper(context);
  }
  
  private createContextWrapper(context: SpellRuntimeContext): SpellRuntimeContext {
    return {
      ...context,
      getTime: () => context.getTime(),
      getDeltaTime: () => context.getDeltaTime(),
      getPlayer: context.getPlayer,
      getEnemies: context.getEnemies,
      getProjectiles: () => this.projectiles.filter(p => p.active),
      getAuras: () => this.auras.filter(a => a.active),
      
      createProjectile: (config) => this.createProjectile(config),
      createAura: (config) => this.createAura(config),
      createModifier: (config) => this.createModifier(config),
      removeProjectile: (id) => this.removeProjectile(id),
      removeAura: (id) => this.removeAura(id),
      removeModifier: (id) => this.removeModifier(id),
      
      emitHit: (projectile, target) => this.emitHit(projectile, target),
      emitKill: (projectile, target) => this.emitKill(projectile, target),
      emitTimer: (component) => this.emitTimer(component),
      emitProximity: (component, target) => this.emitProximity(component, target),
      
      spawnParticles: (config) => this.spawnParticles(config),
      spawnImpact: (config) => this.spawnImpact(config),
      
      playSound: context.playSound,
      consumeMana: context.consumeMana,
      getMana: context.getMana,
      screenShake: context.screenShake
    };
  }
  
  // ============================================
  // ENTITY CREATION
  // ============================================
  
  createProjectile(config: any): any {
    const id = `proj_${++this.projectileIdCounter}`;
    const projectile: EngineProjectile = {
      id,
      sourceComponentId: "",
      sourceId: id,
      x: config.x,
      y: config.y,
      angle: config.angle,
      speed: config.speed,
      damage: config.damage,
      size: config.size,
      element: config.element,
      lifetime: config.lifetime,
      age: 0,
      pierce: config.pierce || 0,
      homing: config.homing || false,
      turnRate: config.turnRate || 0,
      acquireRange: config.acquireRange || 0,
      trail: config.trail,
      pierceCount: config.pierceCount || 0,
      chainTargets: config.chainTargets || 0,
      chainRange: config.chainRange || 0,
      chainFalloff: config.chainFalloff || 1,
      gravity: config.gravity || 0,
      gravityDir: config.gravityDir || 0,
      damageMultiplier: config.damageMultiplier || 1,
      speedMultiplier: config.speedMultiplier || 1,
      sizeMultiplier: config.sizeMultiplier || 1,
      elementOverride: config.elementOverride || null,
      hitIds: [],
      active: true,
      sourceComponent: null
    };
    
    this.projectiles.push(projectile);
    return projectile;
  }
  
  createAura(config: any): any {
    const id = `aura_${++this.auraIdCounter}`;
    const aura: EngineAura = {
      id,
      sourceComponentId: "",
      type: config.type,
      x: config.x,
      y: config.y,
      params: config.params,
      lifetime: config.lifetime,
      age: 0,
      state: {},
      active: true
    };
    
    this.auras.push(aura);
    return aura;
  }
  
  createModifier(config: any): any {
    const id = `mod_${++this.modifierIdCounter}`;
    const modifier: EngineModifier = {
      id,
      sourceComponentId: "",
      targetId: config.targetId,
      type: config.type,
      params: config.params,
      lifetime: config.lifetime,
      age: 0,
      state: {},
      active: true
    };
    
    this.modifiers.push(modifier);
    return modifier;
  }
  
  removeProjectile(id: string) {
    const idx = this.projectiles.findIndex(p => p.id === id);
    if (idx >= 0) this.projectiles[idx].active = false;
  }
  
  removeAura(id: string) {
    const idx = this.auras.findIndex(a => a.id === id);
    if (idx >= 0) this.auras[idx].active = false;
  }
  
  removeModifier(id: string) {
    const idx = this.modifiers.findIndex(m => m.id === id);
    if (idx >= 0) this.modifiers[idx].active = false;
  }
  
  // ============================================
  // EVENT EMISSION
  // ============================================
  
  emitHit(projectile: any, target: any) {
    // Trigger onHit handlers
    // Trigger chain modifiers
    // Spawn impact particles
  }
  
  emitKill(projectile: any, target: any) {
    // Trigger onKill handlers
  }
  
  emitTimer(component: any) {
    // Trigger onTimer children
  }
  
  emitProximity(component: any, target: any) {
    // Trigger onProximity children
  }
  
  spawnParticles(config: any) {
    const { x, y, count, color, size, speed, lifetime, gravity = 0 } = config;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.5 + Math.random() * 0.5);
      this.particles.push({
        x: config.x,
        y: config.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: lifetime * (0.5 + Math.random() * 0.5),
        maxLife: lifetime,
        color,
        size: size * (0.5 + Math.random() * 0.5),
        gravity: gravity
      });
    }
  }
  
  spawnImpact(config: any) {
    this.impacts.push({
      x: config.x,
      y: config.y,
      element: config.element,
      radius: config.radius,
      age: 0,
      maxAge: 0.72
    });
  }
  
  // ============================================
  // MAIN UPDATE LOOP
  // ============================================
  
  update(dt: number) {
    this.updateProjectiles(dt);
    this.updateAuras(dt);
    this.updateModifiers(dt);
    this.updateParticles(dt);
    this.updateImpacts(dt);
    this.cleanup();
  }
  
  private updateProjectiles(dt: number) {
    for (const proj of this.projectiles) {
      if (!proj.active) continue;
      
      proj.age += dt;
      
      // Lifetime check
      if (proj.lifetime > 0 && proj.age >= proj.lifetime) {
        proj.active = false;
        continue;
      }
      
      // Homing
      if (proj.homing && proj.turnRate > 0) {
        const target = this.findHomingTarget(proj);
        if (target) {
          const targetAngle = Math.atan2(target.y - proj.y, target.x - proj.x);
          const angleDiff = this.angleDiff(proj.angle, targetAngle);
          const maxTurn = proj.turnRate * dt;
          
          if (Math.abs(angleDiff) <= maxTurn) {
            proj.angle = targetAngle;
          } else {
            proj.angle += Math.sign(angleDiff) * maxTurn;
          }
        }
      }
      
      // Gravity
      if (proj.gravity > 0) {
        proj.angle += proj.gravity * dt * Math.sign(proj.gravityDir - proj.angle);
      }
      
      // Movement
      const effectiveSpeed = proj.speed * proj.speedMultiplier;
      proj.x += Math.cos(proj.angle) * effectiveSpeed * dt;
      proj.y += Math.sin(proj.angle) * effectiveSpeed * dt;
      
      // Trail
      if (proj.trail) {
        proj.trail.timer -= dt;
        if (proj.trail.timer <= 0) {
          this.spawnParticles({
            x: proj.x,
            y: proj.y,
            count: 1,
            color: proj.trail.color,
            size: proj.size * 0.5,
            speed: 10,
            lifetime: proj.trail.duration
          });
          proj.trail.timer = proj.trail.interval;
        }
      }
      
      // Collision with enemies
      this.checkProjectileCollisions(proj);
    }
  }
  
  private findHomingTarget(proj: any): { x: number; y: number } | null {
    // Get enemies from context - would need access
    // For now return null
    return null;
  }
  
  private angleDiff(a1: number, a2: number): number {
    let diff = a2 - a1;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }
  
  private checkProjectileCollisions(proj: any) {
    // Collision detection with enemies
    // Handled by game engine
  }
  
  private updateAuras(dt: number) {
    for (const aura of this.auras) {
      if (!aura.active) continue;
      
      aura.age += dt;
      if (aura.age >= aura.lifetime) {
        aura.active = false;
        continue;
      }
      
      switch (aura.type) {
        case "orbital":
          this.updateOrbitalAura(aura, dt);
          break;
        case "nova":
          this.updateNovaAura(aura, dt);
          break;
        case "field":
          this.updateFieldAura(aura, dt);
          break;
      }
    }
  }
  
  private updateOrbitalAura(aura: any, dt: number) {
    const params = aura.params;
    // Orbital aura state managed by component executor
  }
  
  private updateNovaAura(aura: any, dt: number) {
    const params = aura.params;
    if (!aura.state.currentRadius) aura.state.currentRadius = 0;
    
    aura.state.currentRadius += params.speed * dt;
    
    if (aura.state.currentRadius >= params.maxRadius) {
      aura.active = false;
    }
  }
  
  private updateFieldAura(aura: any, dt: number) {
    const params = aura.params;
    if (!aura.state.tickTimer) aura.state.tickTimer = 0;
    
    aura.state.tickTimer += dt;
    if (aura.state.tickTimer >= 1 / params.tickRate) {
      aura.state.tickTimer = 0;
      // Damage enemies in radius
    }
  }
  
  private updateModifiers(dt: number) {
    for (const mod of this.modifiers) {
      if (!mod.active) continue;
      
      mod.age += dt;
      if (mod.age >= mod.lifetime) {
        mod.active = false;
        continue;
      }
      
      // Modifier updates handled by component executors
    }
  }
  
  private updateParticles(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.vx *= 0.99;
      p.vy *= 0.99;
    }
    
    this.particles = this.particles.filter(p => p.life > 0);
  }
  
  private updateImpacts(dt: number) {
    for (const impact of this.impacts) {
      impact.age += dt;
    }
    this.impacts = this.impacts.filter(i => i.age < i.maxAge);
  }
  
  private cleanup() {
    this.projectiles = this.projectiles.filter(p => p.active);
    this.auras = this.auras.filter(a => a.active);
    this.modifiers = this.modifiers.filter(m => m.active);
  }
  
  // ============================================
  // SPELL EXECUTION
  // ============================================
  
  executeSpell(spellData: any, context: any) {
    const root = spellData.root;
    this.executeComponent(root, null, context, 0);
  }
  
  private executeComponent(node: any, parentId: string | null, context: any, depth: number) {
    if (depth > 5) return;
    
    const executor = this.getExecutor(node.type);
    if (!executor) return;
    
    const componentId = `comp_${++this.componentIdCounter}`;
    const activeComponent = {
      id: componentId,
      type: node.type,
      params: node.params,
      parentId,
      depth,
      lifetime: node.lifetime || -1,
      age: 0,
      state: {},
      active: true,
      triggers: node.triggers || {},
      conditions: node.conditions || []
    };
    
    if (executor?.init) {
      executor.init({ ...activeComponent, state: {} }, this.context);
    }
    
    // Execute triggers
    if (node.triggers?.onCast) {
      node.triggers.onCast.forEach((child: any) => {
        this.executeComponent(child, componentId, this.context, depth + 1);
      });
    }
    
    // Register triggers for later
    // (onHit, onKill, onTimer, onProximity handled in update loop)
  }
  
  private getExecutor(type: string) {
    return COMPONENT_REGISTRY[type] || null;
  }
}

// ============================================
// SPELL LOADER
// ============================================

export class SpellLoader {
  static loadSpell(json: string): SpellData {
    const data = JSON.parse(json);
    
    // Validate structure
    if (!data.id || !data.name || typeof data.slot !== "number" || !data.root) {
      throw new Error("Invalid spell data: missing required fields");
    }
    
    // Validate component tree
    const validation = validateSpell(data.root);
    if (!validation.valid) {
      throw new Error(`Spell validation failed: ${validation.errors.join(", ")}`);
    }
    
    // Compute mana cost
    const manaCost = computeSpellMana(data.root);
    if (manaCost > 50) {
      throw new Error(`Spell mana cost ${manaCost} exceeds limit (50)`);
    }
    
    return data as SpellData;
  }
  
  static async loadSpellFile(url: string): Promise<any> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to load spell: ${response.statusText}`);
    const json = await response.text();
    return this.loadSpell(json);
  }
  
  static validateSpellData(data: any): { valid: boolean; errors: string[] } {
    if (!data.id || !data.name || typeof data.slot !== "number" || !data.root) {
      return { valid: false, errors: ["Missing required fields"] };
    }
    
    return validateSpell(data.root);
  }
}

export type { SpellData } from "./SpellTypes";