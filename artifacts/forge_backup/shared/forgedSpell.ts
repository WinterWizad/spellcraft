/**
 * Forged spells: the contract between the Forge and the Battle.
 *
 * A spell is the dot chain the player drew plus the elements they picked. Its
 * damage / mana / cooldown are derived with the same formula in both screens,
 * clamped to battle-legal bands, so the forge never shows a number the arena
 * will not honour.
 */

import type { DotEvent, ForgeDot } from "./path";

export type ElementId = "Fire" | "Water" | "Earth" | "Air" | "Lightning" | "Arcane";

export const ELEMENTS: { id: ElementId; color: string; emoji: string }[] = [
  { id: "Fire", color: "#ff6b35", emoji: "🔥" },
  { id: "Water", color: "#3b82f6", emoji: "💧" },
  { id: "Earth", color: "#a16207", emoji: "🪨" },
  { id: "Air", color: "#67e8f9", emoji: "🌪" },
  { id: "Lightning", color: "#facc15", emoji: "⚡" },
  { id: "Arcane", color: "#b06bff", emoji: "✨" },
];

export const DOT_EVENT_ICON: Record<DotEvent, string> = {
  none: "○",
  split: "✦",
  mine: "💣",
  burst: "💥",
};

export function elColor(id: ElementId): string {
  return ELEMENTS.find((e) => e.id === id)?.color ?? "#a855f7";
}

export type SpellStats = { damage: number; mana: number; cooldown: number };

export type ForgedSpell = {
  id: string;
  name: string;
  slot: number; // 0-9, the key that casts it in battle
  elements: ElementId[];
  dots: ForgeDot[];
  stats: SpellStats;
  createdAt: number;
};

export const SLOT_COUNT = 10;
export const SLOT_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];

/** Battle-legal bands. A doodle must never out-damage a boulder. */
export const STAT_BANDS = {
  damage: { min: 10, max: 45 },
  mana: { min: 8, max: 45 },
  cooldown: { min: 0.45, max: 3.2 },
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/**
 * Same maths the forge has always used: swept area of the dot chain, scaled by
 * the element mix, then clamped so it can live in the arena.
 */
export function computeSpellStats(dots: ForgeDot[], elements: ElementId[]): SpellStats {
  let total = 0;
  for (let i = 0; i < dots.length - 1; i++) {
    const a = dots[i];
    const b = dots[i + 1];
    const spacing = Math.hypot(b.x - a.x, b.y - a.y);
    const avg = (a.size + b.size) / 2;
    total += avg * spacing;
  }
  let damage = Math.max(8, Math.round(total / 100));
  const factor =
    elements.reduce(
      (s, e) => s + (e === "Air" ? 0.7 : e === "Earth" ? 1.15 : e === "Lightning" ? 1.05 : e === "Water" ? 0.9 : 1.0),
      0
    ) / Math.max(1, elements.length);
  damage = Math.max(8, Math.round(damage * factor));

  const rawMana = Math.round(damage * 0.7);
  const rawCooldown = Math.round((rawMana / 20) * 10) / 10;

  return {
    damage: clamp(damage, STAT_BANDS.damage.min, STAT_BANDS.damage.max),
    mana: clamp(rawMana, STAT_BANDS.mana.min, STAT_BANDS.mana.max),
    cooldown: clamp(rawCooldown, STAT_BANDS.cooldown.min, STAT_BANDS.cooldown.max),
  };
}

export const FORGED_KEY = "spellcraft.forged.v1";

function isForged(v: unknown): v is ForgedSpell {
  if (!v || typeof v !== "object") return false;
  const s = v as Partial<ForgedSpell>;
  return (
    typeof s.id === "string" &&
    typeof s.name === "string" &&
    typeof s.slot === "number" &&
    s.slot >= 0 &&
    s.slot < SLOT_COUNT &&
    Array.isArray(s.elements) &&
    Array.isArray(s.dots) &&
    s.dots.length >= 2 &&
    !!s.stats &&
    typeof s.stats.damage === "number"
  );
}

export function loadForged(): ForgedSpell[] {
  try {
    const raw = localStorage.getItem(FORGED_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isForged).slice(0, SLOT_COUNT);
  } catch {
    return [];
  }
}

export function persistForged(list: ForgedSpell[]): void {
  try {
    localStorage.setItem(FORGED_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: the session still works, it just will not persist */
  }
}

/** One spell per slot: saving into an occupied slot replaces it. */
export function upsertForged(list: ForgedSpell[], spell: ForgedSpell): ForgedSpell[] {
  const next = [...list.filter((s) => s.slot !== spell.slot), spell].sort((a, b) => a.slot - b.slot);
  persistForged(next);
  return next;
}

export function removeForged(list: ForgedSpell[], id: string): ForgedSpell[] {
  const next = list.filter((s) => s.id !== id);
  persistForged(next);
  return next;
}

export function forgedForSlot(list: ForgedSpell[], slot: number): ForgedSpell | null {
  return list.find((s) => s.slot === slot) ?? null;
}

export function makeForgedId(): string {
  return `f${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Primary/secondary colours used for the orb, trail and bar icon. */
export function spellColors(spell: ForgedSpell): { primary: string; secondary: string } {
  const primary = spell.elements.length ? elColor(spell.elements[0]) : "#a855f7";
  const secondary = spell.elements.length > 1 ? elColor(spell.elements[1]) : primary;
  return { primary, secondary };
}
