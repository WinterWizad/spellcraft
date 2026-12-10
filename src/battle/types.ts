import type { ElementId, ForgedSpell } from "../shared/forgedSpell";
import type { DensePt, DotEvent } from "../shared/path";
import type { PathNode } from "../shared/spellLook";

export type ComponentAura = {
  id: number;
  nodeId: string;
  type: "orbital" | "nova" | "field";
  x: number;
  y: number;
  params: Record<string, unknown>;
  startTime: number;
  modifiers: Map<string, unknown>;
  angle?: number;
  projectiles?: Array<{ angle: number; hitIds: number[] }>;
  currentRadius?: number;
  tickTimer?: number;
};

export type EnemyKind = "slime" | "golem" | "wisp" | "skeleton";

/** A spell slot: the number key that casts it (0-9). */
export type SlotId = number;

export type Enemy = {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  score: number;
  radius: number;
  slowUntil: number;
  hurtCd: number;
  knockX: number;
  knockY: number;
  flash: number;
  wobble: number;
  /** Fire burns: remaining ticks, next tick time, damage per tick. */
  burnLeft: number;
  burnNext: number;
  burnDmg: number;
  /** Lightning briefly locks a target in place. */
  stunUntil: number;
};

export type Projectile = {
  id: number;
  spell: SlotId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  traveled: number;
  radius: number;
  damage: number;
  angle: number;
  hitIds: number[];
  seed: number;
  /** 0 = the authored spell, 1+ = a child (children never split again). */
  gen: number;
  color?: string;
  /** Visual identity only: used to pick the impact bloom, never the damage. */
  elements?: ElementId[];
};

export type Mine = {
  id: number;
  x: number;
  y: number;
  arm: number;
  life: number;
  exploded: boolean;
  damage?: number;
  radius?: number;
  color?: string;
};

export type Nova = {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  damage: number;
  hitIds: number[];
  life: number;
  color?: string;
};

/** Short-lived visual beat. Never read by damage, only by the renderer. */
export type FxKind = "impact" | "ring" | "chain" | "explosion";

export type FxEvent = {
  kind: FxKind;
  x: number;
  y: number;
  angle: number;
  age: number;
  life: number;
  size: number;
  elements: ElementId[];
  color: string;
  seed: number;
  /** Ring sweep in radians. 0 = full circle; smaller = a directional muzzle burst. */
  arc?: number;
  /** Chain arcs: one polyline per target. */
  points?: { x: number; y: number }[][];
  /** For explosion: which element's sprite to use */
  element?: ElementId;
};

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
};

export type FloatText = { x: number; y: number; text: string; life: number; color: string };

export type ScoreRow = { id: string; score: number; kills: number; wave: number; when: string };

/** A forged spell in flight: the drawn dot path, walked in world space. */
export type Cast = {
  id: number;
  spell: ForgedSpell;
  pts: DensePt[];
  marks: { dist: number; event: DotEvent }[];
  /** Authored dots placed in the world, drawn as popping nodes. */
  nodes: PathNode[];
  total: number;
  dist: number;
  speed: number;
  primary: string;
  secondary: string;
  elements: ForgedSpell["elements"];
  damage: number;
  hitIds: number[];
  /** Set while a mine beat waits to detonate. */
  mineT: number;
  minePos: { x: number; y: number } | null;
  fired: number[];
  alive: boolean;
};

export type Player = {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  hurtCd: number;
  face: number;
  dashT: number;
  dashX: number;
  dashY: number;
  dashCd: number;
  iframe: number;
  invincible: boolean;
  infiniteMana: boolean;
};

export type GameState = {
  player: Player;
  enemies: Enemy[];
  projectiles: Projectile[];
  mines: Mine[];
  novas: Nova[];
  casts: Cast[];
  fx: FxEvent[];
  particles: Particle[];
  /** Active component auras (orbital, nova, field) */
  auras: ComponentAura[];
  floats: FloatText[];
  keys: Set<string>;
  mouse: { x: number; y: number };
  moveDir: { x: number; y: number };
  forged: ForgedSpell[];
  selected: SlotId;
  cooldowns: Record<number, number>;
  targetId: number | null;
  targetPing: number;
  wave: number;
  score: number;
  kills: number;
  spawnQueue: EnemyKind[];
  spawnTimer: number;
  wavePause: number;
  shake: number;
  slowUntil: number;
  time: number;
  nextId: number;
  running: boolean;
  over: boolean;
  started: boolean;
  message: string;
  messageUntil: number;
};
