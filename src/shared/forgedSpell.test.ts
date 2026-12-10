import { describe, expect, it, beforeEach } from "vitest";
import {
  FORGED_KEY,
  SLOT_COUNT,
  STAT_BANDS,
  computeSpellStats,
  forgedForSlot,
  loadForged,
  removeForged,
  upsertForged,
  type ForgedSpell,
} from "./forgedSpell";
import type { ForgeDot } from "./path";

let dotId = 0;
const dot = (x: number, y: number, size = 10): ForgeDot => ({ id: ++dotId, x, y, size, event: "none" });

const spell = (id: string, slot: number): ForgedSpell => ({
  id,
  name: id,
  slot,
  elements: ["Fire"],
  dots: [dot(0, 0), dot(60, 0)],
  stats: { damage: 12, mana: 9, cooldown: 0.5 },
  createdAt: Date.now(),
});

describe("computeSpellStats", () => {
  it("keeps a tiny spell inside the battle-legal bands", () => {
    const s = computeSpellStats([dot(0, 0, 2), dot(5, 0, 2)], ["Arcane"]);
    expect(s.damage).toBeGreaterThanOrEqual(STAT_BANDS.damage.min);
    expect(s.mana).toBeGreaterThanOrEqual(STAT_BANDS.mana.min);
    expect(s.cooldown).toBeGreaterThanOrEqual(STAT_BANDS.cooldown.min);
  });

  it("clamps an enormous spell to the upper bands", () => {
    const big = [dot(0, 0, 200), dot(900, 0, 200), dot(900, 900, 200)];
    const s = computeSpellStats(big, ["Earth"]);
    expect(s.damage).toBeLessThanOrEqual(STAT_BANDS.damage.max);
    expect(s.mana).toBeLessThanOrEqual(STAT_BANDS.mana.max);
    expect(s.cooldown).toBeLessThanOrEqual(STAT_BANDS.cooldown.max);
  });

  it("scales damage with the drawn path length", () => {
    const short = computeSpellStats([dot(0, 0), dot(30, 0)], ["Arcane"]);
    const long = computeSpellStats([dot(0, 0), dot(300, 0)], ["Arcane"]);
    expect(long.damage).toBeGreaterThan(short.damage);
  });

  it("weights elements: Earth hits harder than Air on the same dots", () => {
    const dots = [dot(0, 0), dot(120, 0)];
    expect(computeSpellStats(dots, ["Earth"]).damage).toBeGreaterThan(
      computeSpellStats(dots, ["Air"]).damage
    );
  });

  it("never divides by zero when no element is picked", () => {
    const s = computeSpellStats([dot(0, 0), dot(120, 0)], []);
    expect(Number.isFinite(s.damage)).toBe(true);
    expect(s.damage).toBeGreaterThan(0);
  });

  it("derives mana and cooldown from damage", () => {
    const s = computeSpellStats([dot(0, 0), dot(400, 0)], ["Fire"]);
    expect(s.mana).toBe(Math.min(STAT_BANDS.mana.max, Math.round(s.damage * 0.7)));
  });
});

describe("saved spells", () => {
  const memory = new Map();
  beforeEach(() => {
    memory.clear();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => (memory.has(k) ? memory.get(k) : null),
        setItem: (k: string, v: string) => memory.set(k, v),
        removeItem: (k: string) => memory.delete(k),
      },
    });
  });

  it("upsert replaces a slot and keeps the list sorted", () => {
    let list: ForgedSpell[] = [];
    list = upsertForged(list, spell("a", 4));
    list = upsertForged(list, spell("b", 1));
    list = upsertForged(list, spell("c", 4));
    expect(list.map((s) => s.id)).toEqual(["b", "c"]);
    expect(JSON.parse(memory.get(FORGED_KEY) as string).length).toBe(2);
  });

  it("remove drops only the matching id", () => {
    let list = upsertForged(upsertForged([], spell("a", 1)), spell("b", 2));
    list = removeForged(list, "a");
    expect(list.map((s) => s.id)).toEqual(["b"]);
  });

  it("forgedForSlot finds by slot", () => {
    const list = upsertForged([], spell("a", 7));
    expect(forgedForSlot(list, 7)?.id).toBe("a");
    expect(forgedForSlot(list, 8)).toBeNull();
  });

  it("loadForged ignores corrupt data and out-of-range slots", () => {
    memory.set(FORGED_KEY, "{not json");
    expect(loadForged()).toEqual([]);
    memory.set(
      FORGED_KEY,
      JSON.stringify([spell("ok", 2), { ...spell("bad", SLOT_COUNT) }])
    );
    expect(loadForged().map((s) => s.id)).toEqual(["ok"]);
  });
});
