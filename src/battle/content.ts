import { forgedForSlot, spellColors, type ForgedSpell } from "../shared/forgedSpell";
import { getUnifiedSpellForSlot } from "../shared/unifiedSpell";
import { seeded } from "./arena";
import type { EnemyKind, SlotId } from "./types";

/** The ten starting spells. Each slot is the number key that casts it. */
export type PresetSpell = {
  slot: SlotId;
  name: string;
  cost: number;
  cooldown: number;
  color: string;
  desc: string;
};

export const PRESETS: PresetSpell[] = [
  { slot: 1, name: "Fireball", cost: 12, cooldown: 0.55, color: "#ff6b1a", desc: "Fast straight burn" },
  { slot: 2, name: "Ember Split", cost: 16, cooldown: 0.85, color: "#ff8c2e", desc: "Splits into 3" },
  { slot: 3, name: "Frost Shard", cost: 10, cooldown: 0.5, color: "#6fcbff", desc: "Slows enemies" },
  { slot: 4, name: "Tide Wave", cost: 18, cooldown: 1.1, color: "#2f9dff", desc: "Grows as it travels" },
  { slot: 5, name: "Earth Boulder", cost: 20, cooldown: 1.25, color: "#8a5a2e", desc: "Slow, huge knockback" },
  { slot: 6, name: "Thorn Mine", cost: 14, cooldown: 1.0, color: "#4fae35", desc: "Mine on target" },
  { slot: 7, name: "Storm Zigzag", cost: 15, cooldown: 0.8, color: "#a855f7", desc: "Lightning snake" },
  { slot: 8, name: "Gale Burst", cost: 14, cooldown: 0.9, color: "#2dd4bf", desc: "Cone pushback" },
  { slot: 9, name: "Void Pull", cost: 26, cooldown: 1.8, color: "#5b21b6", desc: "Pulls, then explodes" },
  { slot: 0, name: "Arcane Nova", cost: 30, cooldown: 2.6, color: "#f6c945", desc: "Nova around wizard" },
];

export const ENEMY_STATS: Record<EnemyKind, { hp: number; speed: number; dmg: number; score: number; radius: number }> = {
  slime: { hp: 30, speed: 72, dmg: 8, score: 10, radius: 20 },
  golem: { hp: 95, speed: 44, dmg: 16, score: 25, radius: 26 },
  wisp: { hp: 20, speed: 122, dmg: 6, score: 15, radius: 16 },
  skeleton: { hp: 52, speed: 86, dmg: 12, score: 20, radius: 19 },
};

export function waveComposition(wave: number): EnemyKind[] {
  if (wave === 1) return ["slime", "slime", "slime", "slime", "slime"];
  if (wave === 2) return ["slime", "slime", "slime", "slime", "wisp", "wisp", "skeleton", "skeleton"];
  if (wave === 3)
    return ["slime", "slime", "slime", "slime", "golem", "golem", "wisp", "wisp", "skeleton", "skeleton"];
  const out: EnemyKind[] = [];
  const n = 6 + wave * 2;
  for (let i = 0; i < n; i++) {
    const r = seeded(wave * 100 + i);
    out.push(r < 0.34 ? "slime" : r < 0.58 ? "skeleton" : r < 0.8 ? "wisp" : "golem");
  }
  return out;
}

/** What a slot currently holds: a forged spell overrides its preset. */
export type SlotView = {
  slot: SlotId;
  name: string;
  cost: number;
  cooldown: number;
  color: string;
  secondColor: string;
  desc: string;
  forged: ForgedSpell | null;
};

export function resolveSlot(forged: ForgedSpell[], slot: SlotId): SlotView {
  const custom = forgedForSlot(forged, slot);
  if (custom) {
    const { primary, secondary } = spellColors(custom);
    const beats = custom.dots.filter((d) => d.event !== "none").length;
    return {
      slot,
      name: custom.name,
      cost: custom.stats.mana,
      cooldown: custom.stats.cooldown,
      color: primary,
      secondColor: secondary,
      desc: beats ? `${beats} beat${beats > 1 ? "s" : ""} · forged` : "Forged path",
      forged: custom,
    };
  }
  // Check for unified spell (new dot-graph system)
  const unified = getUnifiedSpellForSlot(slot);
  if (unified) {
    const { primary, secondary } = spellColors({ elements: unified.elements } as any);
    return {
      slot,
      name: unified.name,
      cost: unified.totalManaCost,
      cooldown: Math.max(0.45, 0.5 + unified.totalManaCost * 0.05),
      color: primary,
      secondColor: secondary,
      desc: `${unified.dots.length} dots · unified`,
      forged: null,
    };
  }
  const preset = PRESETS.find((p) => p.slot === slot) ?? PRESETS[0];
  return {
    slot,
    name: preset.name,
    cost: preset.cost,
    cooldown: preset.cooldown,
    color: preset.color,
    secondColor: preset.color,
    desc: preset.desc,
    forged: null,
  };
}
