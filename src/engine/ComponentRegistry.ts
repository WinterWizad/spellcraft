/**
 * Component Registry
 * Maps component types to their executor functions.
 * Engine uses this to execute spell components.
 */

import type { 
  ComponentType, 
  ComponentNode, 
  ComponentParams, 
  SpellRuntimeContext, 
  ActiveComponent,
  ActiveProjectile,
  ActiveAura,
  ActiveModifier,
  ProjectileConfig,
  AuraConfig,
  ModifierConfig,
  TrailConfig,
  ParticleConfig,
  ImpactConfig
} from "./SpellTypes";
import { PARAM_SCHEMAS } from "./SpellTypes";

export interface ComponentExecutor {
  init: (component: ActiveComponent, context: SpellRuntimeContext) => void;
  update: (component: ActiveComponent, context: SpellRuntimeContext, dt: number) => void;
  onHit?: (component: ActiveComponent, target: any, context: SpellRuntimeContext) => void;
  onKill?: (component: ActiveComponent, target: any, context: SpellRuntimeContext) => void;
  onTimer?: (component: ActiveComponent, context: SpellRuntimeContext) => void;
  onProximity?: (component: ActiveComponent, target: any, context: SpellRuntimeContext) => void;
}

// ============================================
// COMPONENT EXECUTORS
// ============================================

// --- Helper functions ---
function getPlayer(context: SpellRuntimeContext) {
  return context.getPlayer();
}

function getEnemies(context: SpellRuntimeContext) {
  return context.getEnemies();
}

function findNearestEnemy(x: number, y: number, range: number, context: SpellRuntimeContext) {
  const enemies = getEnemies(context);
  let nearest = null;
  let nearestDist = range;
  
  for (const enemy of enemies) {
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = enemy;
    }
  }
  return nearest ? { ...nearest, dist: nearestDist } : null;
}

function applyDamage(target: any, damage: number, knockbackX = 0, knockbackY = 0, context: SpellRuntimeContext) {
  // Damage application handled by game engine
  // Here we just trigger the event
  // The actual game engine will handle HP reduction
}

function spawnParticles(context: SpellRuntimeContext, x: number, y: number, color: string, count: number, speed: number, size: number, lifetime: number) {
  context.spawnParticles({ x, y, count, color, size, speed, lifetime });
}

function createTrail(projectile: any, context: SpellRuntimeContext, color: string, duration: number, interval: number) {
  // Trail handled by projectile system
  projectile.trail = { color, duration, interval, timer: 0 };
}

// ============================================
// EMITTER EXECUTORS
// ============================================

const projectileLinearExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    const angle = component.state?.angle || 0;
    
    context.createProjectile({
      x: player.x,
      y: player.y,
      angle,
      speed: params.speed,
      damage: params.damage,
      size: params.size,
      element: params.element,
      lifetime: component.lifetime,
      pierce: 0,
      homing: false,
      turnRate: 0,
      acquireRange: 0,
      trail: null,
      pierceCount: 0,
      chainTargets: 0,
      chainRange: 0,
      chainFalloff: 1,
      gravity: 0,
      gravityDir: 0,
      damageMultiplier: 1,
      speedMultiplier: 1,
      sizeMultiplier: 1,
      elementOverride: null
    });
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    // Projectile handles its own movement
  }
};

const projectileSpiralExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    
    context.createProjectile({
      x: player.x + Math.cos(0) * params.radius,
      y: player.y + Math.sin(0) * params.radius,
      angle: 0,
      speed: params.speed,
      damage: params.damage,
      size: params.size,
      element: params.element,
      lifetime: component.lifetime,
      pierce: 0,
      homing: false,
      turnRate: 0,
      acquireRange: 0,
      trail: null,
      pierceCount: 0,
      chainTargets: 0,
      chainRange: 0,
      chainFalloff: 1,
      gravity: 0,
      gravityDir: 0,
      damageMultiplier: 1,
      speedMultiplier: 1,
      sizeMultiplier: 1,
      elementOverride: null
    });
    
    // Store spiral state
    component.state = {
      angle: 0,
      centerX: 0,
      centerY: 0,
      radius: params.radius,
      speed: params.speed,
      revolutions: params.revolutions || 3,
      completedRevolutions: 0
    };
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    // Spiral movement handled in physics system
    // Here we just track revolutions
    if (component.state) {
      const proj = context.getProjectiles().find(p => p.sourceId === component.id);
      if (proj) {
        const angleChange = proj.angle - component.state.lastAngle;
        if (angleChange > Math.PI) component.state.completedRevolutions += angleChange / (2 * Math.PI);
        else if (angleChange < -Math.PI) component.state.completedRevolutions -= angleChange / (2 * Math.PI);
        component.state.lastAngle = proj.angle;
        
        if (component.state.completedRevolutions >= component.state.revolutions) {
          component.active = false;
        }
      }
    }
  }
};

const projectileSpreadExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    const baseAngle = component.state?.angle || 0;
    const halfAngle = (params.angle * Math.PI / 180) / 2;
    
    for (let i = 0; i < params.count; i++) {
      const angle = baseAngle - halfAngle + (halfAngle * 2 * i) / Math.max(1, params.count - 1);
      context.createProjectile({
        x: player.x,
        y: player.y,
        angle,
        speed: params.speed,
        damage: params.damage,
        size: params.size,
        element: params.element,
        lifetime: component.lifetime,
        pierce: 0,
        homing: false,
        turnRate: 0,
        acquireRange: 0,
        trail: null,
        pierceCount: 0,
        chainTargets: 0,
        chainRange: 0,
        chainFalloff: 1,
        gravity: 0,
        gravityDir: 0,
        damageMultiplier: 1,
        speedMultiplier: 1,
        sizeMultiplier: 1,
        elementOverride: null
      });
    }
  },
  update: () => {}
};

const projectileHomingExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    const angle = component.state?.angle || 0;
    
    context.createProjectile({
      x: player.x,
      y: player.y,
      angle,
      speed: params.speed,
      damage: params.damage,
      size: params.size,
      element: params.element,
      lifetime: component.lifetime,
      pierce: 0,
      homing: true,
      turnRate: params.turnRate,
      acquireRange: params.acquireRange,
      trail: null,
      pierceCount: 0,
      chainTargets: 0,
      chainRange: 0,
      chainFalloff: 1,
      gravity: 0,
      gravityDir: 0,
      damageMultiplier: 1,
      speedMultiplier: 1,
      sizeMultiplier: 1,
      elementOverride: null
    });
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    // Homing logic in physics system
  }
};

const projectileOrbExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    const angle = component.state?.angle || 0;
    
    context.createProjectile({
      x: player.x,
      y: player.y,
      angle,
      speed: params.speed,
      damage: params.damage,
      size: params.size,
      element: params.element,
      lifetime: component.lifetime,
      pierce: 0,
      homing: false,
      turnRate: 0,
      acquireRange: 0,
      trail: null,
      pierceCount: 0,
      chainTargets: 0,
      chainRange: 0,
      chainFalloff: 1,
      gravity: 0,
      gravityDir: 0,
      damageMultiplier: 1,
      speedMultiplier: 1,
      sizeMultiplier: 1,
      elementOverride: null
    });
  },
  update: () => {}
};

// ============================================
// AURA EXECUTORS
// ============================================

const auraOrbitalExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    
    component.state = {
      angle: 0,
      projectiles: []
    };
    
    // Create orbital projectiles
    for (let i = 0; i < params.count; i++) {
      const angle = (i / params.count) * Math.PI * 2;
      // Orbital projectiles are created as special auras
      // They orbit the player
    }
    
    component.state.projectiles = Array(params.count).fill(null).map((_, i) => ({
      angle: (i / params.count) * Math.PI * 2,
      hitIds: []
    }));
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    if (!component.state) return;
    
    const params = component.params;
    const player = getPlayer(context);
    
    // Update orbital angle
    component.state.angle += (params.speed * Math.PI / 180) * dt;
    
    // Check collisions with enemies
    const enemies = context.getEnemies();
    const radius = params.radius;
    
    for (const proj of component.state.projectiles) {
      const angle = component.state.angle + proj.angle;
      const x = player.x + Math.cos(angle) * radius;
      const y = player.y + Math.sin(angle) * radius;
      
      for (const enemy of enemies) {
        if (proj.hitIds.includes(enemy.id)) continue;
        const dist = Math.hypot(enemy.x - x, enemy.y - y);
        if (dist < enemy.radius + 10) {
          proj.hitIds.push(enemy.id);
          // Damage handled by game engine
          // Emit hit event
        }
      }
    }
  }
};

const auraNovaExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    
    component.state = {
      currentRadius: 0,
      hitIds: []
    };
    
    context.createAura({
      type: "nova",
      x: player.x,
      y: player.y,
      params: { ...params, currentRadius: 0 },
      lifetime: component.lifetime
    });
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    if (!component.state) return;
    
    const params = component.params;
    const player = getPlayer(context);
    
    component.state.currentRadius += params.speed * dt;
    
    // Check enemies in ring
    const enemies = context.getEnemies();
    const thickness = params.thickness;
    
    for (const enemy of context.getEnemies()) {
      if (component.state.hitIds.includes(enemy.id)) continue;
      const dist = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (dist >= component.state.currentRadius - thickness && dist <= component.state.currentRadius + thickness) {
        component.state.hitIds.push(enemy.id);
        // Damage enemy
      }
    }
    
    if (component.state.currentRadius >= params.maxRadius) {
      component.active = false;
    }
  }
};

const auraFieldExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    const params = component.params;
    const player = getPlayer(context);
    
    component.state = {
      tickTimer: 0,
      followCaster: params.followCaster || false
    };
    
    context.createAura({
      type: "field",
      x: params.followCaster ? player.x : component.state.x || 0,
      y: params.followCaster ? player.y : component.state.y || 0,
      params: { ...params, followCaster: params.followCaster },
      lifetime: component.lifetime
    });
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    if (!component.state) return;
    
    const params = component.params;
    const player = getPlayer(context);
    
    if (component.state.followCaster) {
      // Field follows player
    }
    
    component.state.tickTimer += dt;
    if (component.state.tickTimer >= 1 / params.tickRate) {
      component.state.tickTimer = 0;
      // Damage enemies in radius
      for (const enemy of context.getEnemies()) {
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) < params.radius) {
          // Damage enemy
        }
      }
    }
  }
};

// ============================================
// TRIGGER EXECUTORS
// ============================================

const triggerOnCastExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    // Fire onCast children immediately
    if (component.triggers?.onCast) {
      component.triggers.onCast.forEach((child: any) => {
        // Child will be initialized by parent
      });
    }
  },
  update: () => {}
};

const triggerOnHitExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    // Register hit handler
  },
  onHit: (component: any, target: any, context: SpellRuntimeContext) => {
    const params = component.params;
    if (Math.random() > (params.chance || 1)) return;
    
    // Fire onHit children
    // Children will be initialized by the trigger system
  }
};

const triggerOnKillExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {},
  onKill: (component: any, target: any, context: SpellRuntimeContext) => {
    const params = component.params;
    if (Math.random() > (params.chance || 1)) return;
    
    // Fire onKill children
  }
};

const triggerOnUpdateExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {},
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    // Fire onUpdate children every frame
  }
};

const triggerOnTimerExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { timer: 0 };
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    if (!component.triggers?.onTimer) return;
    
    component.state.timer += dt;
    if (component.state.timer >= component.triggers.onTimer.interval) {
      component.state.timer = 0;
      // Fire timer children
    }
  }
};

const triggerOnProximityExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { triggered: new Set() };
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    if (!component.triggers?.onProximity) return;
    
    const radius = component.triggers.onProximity.radius;
    const player = context.getPlayer();
    
    for (const enemy of context.getEnemies()) {
      if (component.state.triggered.has(enemy.id)) continue;
      
      const dist = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (dist <= radius) {
        component.state.triggered.add(enemy.id);
        // Fire proximity children
      }
    }
  }
};

// ============================================
// MODIFIER EXECUTORS
// ============================================

const modifierDamageExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { multiplier: component.params.multiplier };
  }
};

const modifierSpeedExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { multiplier: component.params.multiplier };
  }
};

const modifierPierceExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { pierceCount: component.params.count };
  }
};

const modifierChainExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = {
      targets: component.params.targets,
      range: component.params.range,
      falloff: component.params.damageFalloff || 0.7
    };
  },
  onHit: (component: any, target: any, context: SpellRuntimeContext) => {
    const state = component.state;
    if (!state.targets) return;
    
    // Find nearby enemies
    const enemies = context.getEnemies().filter(e => e.id !== target.id);
    const nearby = enemies
      .map(e => ({ enemy: e, dist: Math.hypot(e.x - target.x, e.y - target.y) }))
      .filter(d => d.dist <= state.range)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, state.targets);
    
    nearby.forEach((d, i) => {
      const damage = 1 * Math.pow(state.falloff, i + 1);
      // Apply damage to d.enemy
    });
  }
};

const modifierHomingExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = {
      turnRate: component.params.turnRate,
      acquireRange: component.params.acquireRange
    };
  }
};

const modifierTrailExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = {
      color: component.params.color,
      duration: component.params.duration,
      interval: component.params.interval || 0.05,
      timer: 0
    };
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    // Trail particles spawned by projectile system
  }
};

const modifierSizeExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { multiplier: component.params.multiplier };
  }
};

const modifierLifetimeExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { multiplier: component.params.multiplier };
  }
};

const modifierGravityExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = {
      strength: component.params.strength,
      direction: component.params.direction || "down"
    };
  },
  update: (component: any, context: SpellRuntimeContext, dt: number) => {
    // Apply gravity to projectile
  }
};

const modifierElementExecutor = {
  init: (component: any, context: SpellRuntimeContext) => {
    component.state = { element: component.params.element };
  }
};

// ============================================
// CONDITION EXECUTORS
// ============================================

const conditionRandomExecutor = {
  check: (component: any, context: SpellRuntimeContext): boolean => {
    return Math.random() < (component.params.probability || 0.5);
  }
};

const conditionDistanceExecutor = {
  check: (component: any, context: SpellRuntimeContext): boolean => {
    const player = context.getPlayer();
    const enemies = context.getEnemies();
    const maxDist = component.params.maxDistance;
    
    return enemies.some(e => {
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      return dist <= maxDist;
    });
  }
};

const conditionEnemyCountExecutor = {
  check: (component: any, context: SpellRuntimeContext): boolean => {
    const player = context.getPlayer();
    const maxDist = component.params.maxDistance || 500;
    const count = context.getEnemies().filter(e => 
      Math.hypot(e.x - player.x, e.y - player.y) <= maxDist
    ).length;
    
    return count >= component.params.minCount;
  }
};

const conditionHealthExecutor = {
  check: (component: any, context: SpellRuntimeContext): boolean => {
    // Check player or target health
    return true;
  }
};

const conditionElementExecutor = {
  check: (component: any, context: SpellRuntimeContext): boolean => {
    // Check if target has element
    return true;
  }
};

// ============================================
// REGISTRY
// ============================================

export const COMPONENT_REGISTRY: Record<string, any> = {
  // Emitters
  "projectile.linear": projectileLinearExecutor,
  "projectile.spiral": projectileSpiralExecutor,
  "projectile.spread": projectileSpreadExecutor,
  "projectile.homing": projectileHomingExecutor,
  "projectile.orb": projectileOrbExecutor,
  
  // Auras
  "aura.orbital": auraOrbitalExecutor,
  "aura.nova": auraNovaExecutor,
  "aura.field": auraFieldExecutor,
  
  // Triggers
  "trigger.onCast": triggerOnCastExecutor,
  "trigger.onHit": triggerOnHitExecutor,
  "trigger.onKill": triggerOnKillExecutor,
  "trigger.onUpdate": triggerOnUpdateExecutor,
  "trigger.onTimer": triggerOnTimerExecutor,
  "trigger.onProximity": triggerOnProximityExecutor,
  
  // Modifiers
  "modifier.damage": modifierDamageExecutor,
  "modifier.speed": modifierSpeedExecutor,
  "modifier.pierce": modifierPierceExecutor,
  "modifier.chain": modifierChainExecutor,
  "modifier.homing": modifierHomingExecutor,
  "modifier.trail": modifierTrailExecutor,
  "modifier.size": modifierSizeExecutor,
  "modifier.lifetime": modifierLifetimeExecutor,
  "modifier.gravity": modifierGravityExecutor,
  "modifier.element": modifierElementExecutor,
  
  // Conditions
  "condition.random": conditionRandomExecutor,
  "condition.distance": conditionDistanceExecutor,
  "condition.enemyCount": conditionEnemyCountExecutor,
  "condition.health": conditionHealthExecutor,
  "condition.element": conditionElementExecutor
};

export function getExecutor(type: string) {
  return COMPONENT_REGISTRY[type];
}

export function hasExecutor(type: string): boolean {
  return type in COMPONENT_REGISTRY;
}