import { useEffect, useRef, useState } from "react";
import { SLOT_ORDER, type ForgedSpell } from "../shared/forgedSpell";
import SpellIcon from "../shared/SpellIcon";
import { H, W } from "./arena";
import { cycleTarget } from "./combat";
import { resolveSlot } from "./content";
import { castSlot, dash, draw, freshGame, update, preloadSprites } from "./engine";
import { initAudio, isMuted, setMuted } from "./sound";
import type { GameState, ScoreRow } from "./types";

const SCORE_KEY = "spellcraft.scores.v1";

/** Physical key -> spell slot. Number row and numpad both work. */
const SLOT_BY_CODE: Record<string, number> = {
  Digit1: 1,
  Digit2: 2,
  Digit3: 3,
  Digit4: 4,
  Digit5: 5,
  Digit6: 6,
  Digit7: 7,
  Digit8: 8,
  Digit9: 9,
  Digit0: 0,
  Numpad1: 1,
  Numpad2: 2,
  Numpad3: 3,
  Numpad4: 4,
  Numpad5: 5,
  Numpad6: 6,
  Numpad7: 7,
  Numpad8: 8,
  Numpad9: 9,
  Numpad0: 0,
};

const MOVE_CODES = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

type Hud = {
  hp: number;
  mana: number;
  maxHp: number;
  maxMana: number;
  invincible: boolean;
  infiniteMana: boolean;
  wave: number;
  score: number;
  kills: number;
  cooldowns: Record<number, number>;
  message: string;
  target: string;
};

const EMPTY_HUD: Hud = {
  hp: 999999,
  mana: 999999,
  maxHp: 999999,
  maxMana: 999999,
  invincible: true,
  infiniteMana: true,
  wave: 0,
  score: 0,
  kills: 0,
  cooldowns: {},
  message: "",
  target: "",
};

function readScores(): ScoreRow[] {
  try {
    const raw = localStorage.getItem(SCORE_KEY);
    if (!raw) return [];
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    return (rows as ScoreRow[]).sort((a, b) => b.score - a.score).slice(0, 5);
  } catch {
    return [];
  }
}

function writeScore(score: number, kills: number, wave: number): boolean {
  if (score <= 0) return false;
  try {
    const raw = localStorage.getItem(SCORE_KEY);
    const prev: ScoreRow[] = raw ? JSON.parse(raw) : [];
    const next = [
      ...prev,
      { id: `${Date.now()}`, score, kills, wave, when: new Date().toLocaleDateString() },
    ]
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
    localStorage.setItem(SCORE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

type Props = {
  /** Spells saved in the Forge, keyed by slot. Empty slots fall back to presets. */
  forged: ForgedSpell[];
  /** Both screens stay mounted; only the active one runs its loop. */
  active: boolean;
};

export default function BattleGame({ forged, active }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<GameState>(freshGame(forged));
  const activeRef = useRef(active);
  const forgedRef = useRef(forged);
  const savedRef = useRef(false);
  const overRef = useRef(false);

  const [started, setStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [selected, setSelected] = useState(1);
  const [scores, setScores] = useState<ScoreRow[]>(() => readScores());
  const [saveNote, setSaveNote] = useState("");
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);

  activeRef.current = active;
  forgedRef.current = forged;

  // Forged spells can change while a run is paused behind the Forge tab.
  useEffect(() => {
    gameRef.current.forged = forged;
  }, [forged]);

  // Dev-only inspection hook. The arena is a canvas, so this lets debugging
  // and visual checks read projectile positions instead of guessing pixels.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __spellcraft?: () => GameState }).__spellcraft = () => gameRef.current;
    return () => {
      delete (window as unknown as { __spellcraft?: () => GameState }).__spellcraft;
    };
  }, []);

  const startGame = () => {
    initAudio();
    savedRef.current = false;
    overRef.current = false;
    setSaveNote("");
    const g = freshGame(forgedRef.current);
    g.started = true;
    g.running = true;
    g.wavePause = 0.5;
    gameRef.current = g;
    setStarted(true);
    setGameOver(false);
    setSelected(1);
    setHud({ ...EMPTY_HUD, message: "The forest stirs…" });
    preloadSprites();
  };

  const toggleMute = () => {
    initAudio();
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    let hudAt = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeRef.current) return;
      const g = gameRef.current;
      if (MOVE_CODES.has(e.code)) {
        g.keys.add(e.code);
        e.preventDefault();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        initAudio();
        dash(g);
        return;
      }
      const slot = SLOT_BY_CODE[e.code];
      if (slot === undefined) return;
      e.preventDefault();
      initAudio();
      g.selected = slot;
      setSelected(slot);
      castSlot(g, slot);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      gameRef.current.keys.delete(e.code);
    };

    const toWorld = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return {
        x: ((e.clientX - r.left) / r.width) * W,
        y: ((e.clientY - r.top) / r.height) * H,
      };
    };

    const onMouseMove = (e: MouseEvent) => {
      const g = gameRef.current;
      const p = toWorld(e);
      if (p) g.mouse = p;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!activeRef.current) return;
      const g = gameRef.current;
      const p = toWorld(e);
      if (p) g.mouse = p;
      initAudio();
      if (e.button === 0) {
        dash(g);
      } else if (e.button === 2) {
        e.preventDefault();
        cycleTarget(g);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!activeRef.current) {
        last = now;
        return;
      }
      const g = gameRef.current;
      const raw = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const dt = raw * (g.time < g.slowUntil ? 0.35 : 1);

      if (g.running && !g.over) {
        try {
          update(g, dt);
        } catch (err) {
          // A broken spell must never take the whole tab down.
          console.error("Spellcraft update error", err);
        }
      }

      try {
        draw(ctx, g);
      } catch (err) {
        console.error("Spellcraft draw error", err);
      }

      if (g.over && !overRef.current) {
        overRef.current = true;
        setGameOver(true);
        if (savedRef.current) {
          setSaveNote("This run was already saved.");
        } else {
          const ok = writeScore(g.score, g.kills, g.wave);
          savedRef.current = true;
          setScores(readScores());
          setSaveNote(ok ? "Score saved on this device." : "This run's score was not saved.");
        }
      }

      if (now - hudAt > 90) {
        hudAt = now;
        const target = g.enemies.find((en) => en.id === g.targetId);
        setHud({
          hp: Math.round(g.player.hp),
          mana: Math.round(g.player.mana),
          maxHp: g.player.maxHp,
          maxMana: g.player.maxMana,
          invincible: g.player.invincible,
          infiniteMana: g.player.infiniteMana,
          wave: g.wave,
          score: g.score,
          kills: g.kills,
          cooldowns: { ...g.cooldowns },
          message: g.message && g.time < g.messageUntil ? g.message : "",
          target: target ? target.kind : "",
        });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("contextmenu", onContextMenu);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mousedown", onMouseDown);
      canvas.removeEventListener("contextmenu", onContextMenu);
    };
  }, []);

  const best = scores[0]?.score || 0;
  const slots = SLOT_ORDER.map((slot) => resolveSlot(forged, slot));

  return (
    <div
      data-safe-area-inset-root
      style={{
        boxSizing: "border-box",
        paddingTop: "var(--safe-area-inset-top)",
        minHeight: "100vh",
        background: "var(--surface)",
      }}
      className="battle-scope overflow-x-clip"
    >
      <div className="mx-auto max-w-[1020px] px-3 pb-8 pt-3 sm:px-4">
        <header className="panel flex flex-wrap items-center justify-between gap-3 rounded-t-2xl px-4 py-3">
          <div>
            <h1 className="font-arcane m-0 text-[clamp(22px,4vw,34px)] font-bold leading-none gold-text">SPELLCRAFT</h1>
            <p className="m-0 mt-1 text-xs tracking-[0.22em] text-[#b9ad8f]">FOREST BATTLE • HOLD THE CLEARING</p>
          </div>
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">WAVE</div><div className="font-arcane text-xl font-bold">{hud.wave || "—"}</div></div>
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">SCORE</div><div className="font-arcane text-xl font-bold gold-text">{hud.score}</div></div>
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">KILLS</div><div className="font-arcane text-xl font-bold">{hud.kills}</div></div>
            <div className="text-center"><div className="text-[10px] tracking-widest text-[#b9ad8f]">BEST</div><div className="font-arcane text-xl font-bold">{best}</div></div>
            <button
              onClick={toggleMute}
              className="rounded-full border border-[#4b3a16] bg-[#241b10] px-3 py-2 text-sm text-[#f5ecd0]"
              aria-label={muted ? "Unmute sound" : "Mute sound"}
            >
              {muted ? "🔇 Muted" : "🔊 Sound"}
            </button>
          </div>
        </header>

        <div className="flex flex-wrap gap-3 border-x border-[#4b3a16] bg-[#17122b] px-4 py-2">
          <div className="min-w-[170px] flex-1">
            <div className="mb-1 flex justify-between text-xs"><span>❤️ HEALTH</span><span>{hud.invincible ? "∞" : hud.hp}</span></div>
            <div className="bar-track h-3 rounded-full"><div className="h-full bg-[#d93a2b] transition-all" style={{ width: hud.invincible ? "100%" : `${Math.min(100, (hud.hp / hud.maxHp) * 100)}%` }} /></div>
          </div>
          <div className="min-w-[170px] flex-1">
            <div className="mb-1 flex justify-between text-xs"><span>🔷 MANA</span><span>{hud.infiniteMana ? "∞" : hud.mana}</span></div>
            <div className="bar-track h-3 rounded-full"><div className="h-full bg-[#2f9dff] transition-all" style={{ width: hud.infiniteMana ? "100%" : `${Math.min(100, (hud.mana / hud.maxMana) * 100)}%` }} /></div>
          </div>
          <div className="flex w-full items-center justify-between gap-2 text-xs text-[#e8d9a8] sm:w-auto">
            <span aria-live="polite">
              {hud.message || (hud.target ? `Locked: ${hud.target}` : "Aim is automatic. Move the mouse to sprint.")}
            </span>
          </div>
        </div>

        <div className="relative overflow-hidden border border-[#4b3a16]">
          <canvas ref={canvasRef} width={W} height={H} aria-label="Spellcraft forest battle arena" />
          {!started && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 px-5 text-center">
              <p className="font-arcane m-0 text-[clamp(28px,6vw,52px)] font-bold gold-text">SPELLCRAFT</p>
              <p className="mt-2 max-w-[560px] text-sm leading-6 text-[#f5ecd0]">
                Defend the forest clearing. Enemies pour in from the trees — burn, freeze, and blast them back across the river.
              </p>
              <button onClick={startGame} className="mt-5 rounded-full bg-[#d4af37] px-7 py-3 font-bold text-[#17122b]">▶ Enter the Forest</button>
              <p className="mt-3 max-w-[600px] text-xs leading-5 text-[#b9ad8f]">
                <strong>0–9</strong> cast (auto-aim) • <strong>Mouse</strong> sprints the wizard • <strong>Left click / Space</strong> roll •
                <strong> Right click</strong> switch target • <strong>WASD</strong> overrides steering
              </p>
            </div>
          )}
          {gameOver && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 px-5 text-center">
              <p className="font-arcane m-0 text-[clamp(30px,6vw,52px)] font-bold text-[#ff6b6b]">THE FOREST FALLS</p>
              <p className="mt-2 text-lg">Score <strong className="gold-text">{hud.score}</strong> • {hud.kills} kills • Wave {hud.wave}</p>
              <p className="mt-1 text-sm text-[#b9ad8f]">{saveNote || "This run's score was not saved."}</p>
              <button onClick={startGame} className="mt-5 rounded-full bg-[#d4af37] px-7 py-3 font-bold text-[#17122b]">↻ Play Again</button>
              <p className="mt-3 text-xs text-[#b9ad8f]">Tip: forge a spell in the Forge tab — it replaces that slot instantly.</p>
            </div>
          )}
        </div>

        <section className="panel rounded-b-2xl px-3 py-3 sm:px-4" aria-label="Spell bar">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-arcane m-0 text-sm font-bold tracking-widest gold-text">SPELL BAR</h2>
            <p className="m-0 text-xs text-[#b9ad8f]">Press 0–9 or click a slot to cast. Forged spells override presets.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {slots.map((s) => {
              const cd = hud.cooldowns[s.slot] || 0;
              const cooldown = s.cooldown || 0.5;
              const pct = cd > 0 ? Math.max(0, 100 - (cd / cooldown) * 100) : 100;
              const isActive = selected === s.slot;
              return (
                <button
                  key={s.slot}
                  onClick={() => {
                    initAudio();
                    const g = gameRef.current;
                    g.selected = s.slot;
                    setSelected(s.slot);
                    castSlot(g, s.slot);
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`spell-btn relative w-[86px] rounded-xl border px-2 pb-2 pt-2 text-left ${isActive ? "border-[#d4af37] bg-[#2b2110]" : "border-[#4b3a16] bg-[#17122b]"}`}
                  aria-label={`Cast ${s.name} with key ${s.slot}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-black/50 px-1.5 py-0.5 text-[11px] font-bold text-[#f5ecd0]">{s.slot}</span>
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full border border-white/25 bg-black/40"
                      style={{ boxShadow: `0 0 10px ${s.color}66` }}
                    >
                      <SpellIcon slot={s.slot} forged={s.forged} size={22} />
                    </span>
                  </div>
                  <div className="mt-2 min-h-[28px] text-[12px] font-bold leading-4">{s.name}</div>
                  <div className="text-[10px] text-[#b9ad8f]">{s.desc}</div>
                  <div className="mt-1 flex justify-between text-[10px]"><span>🔷 {s.cost}</span><span>{s.cooldown}s</span></div>
                  <div className="mt-1 h-1 overflow-hidden rounded bg-black/50"><div className="h-full bg-[#d4af37]" style={{ width: `${pct}%` }} /></div>
                  {s.forged && <span className="absolute right-1 top-1 text-[10px] text-[#f2d67c]">✦</span>}
                  {cd > 0 && <span className="absolute right-1 top-8 rounded bg-black/70 px-1 text-[10px]">{cd.toFixed(1)}</span>}
                </button>
              );
            })}
          </div>
          <p className="m-0 mt-3 text-center text-xs text-[#b9ad8f]">
            Mouse steers • Left click rolls • Right click switches target • River slows you • Bridge is fast • Trees block spells
          </p>
        </section>

        <section className="mt-4 grid gap-3 sm:grid-cols-[1fr_1.4fr]">
          <div className="panel rounded-2xl p-4">
            <h2 className="font-arcane m-0 text-base font-bold gold-text">🏆 Forest Leaders</h2>
            {scores.length === 0 ? (
              <p className="mt-2 text-sm text-[#b9ad8f]">No saved runs yet. Finish a run to set the first mark.</p>
            ) : (
              <ol className="m-0 mt-2 list-none p-0">
                {scores.map((r, i) => (
                  <li key={r.id} className="flex justify-between border-b border-white/10 py-2 text-sm last:border-0">
                    <span>{i + 1}. {r.score} pts</span>
                    <span className="text-[#b9ad8f]">Wave {r.wave} • {r.kills} kills • {r.when}</span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-2 text-[11px] text-[#b9ad8f]">Saved on this device.</p>
          </div>
          <div className="panel rounded-2xl p-4">
            <h2 className="font-arcane m-0 text-base font-bold gold-text">HOW TO PLAY</h2>
            <ul className="m-0 mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-[#e8d9a8]">
              <li>Spells aim at your locked target automatically. Right click cycles targets; with none, you aim where you point.</li>
              <li>The wizard sprints toward the mouse. Roll (left click) has brief invulnerability — use it through a crowd.</li>
              <li>Forge a spell and save it to a slot: that key changes immediately, even mid-run.</li>
              <li>Slimes are fast and fragile. Golems are slow tanks. Wisps dart in. Skeletons hit hard.</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
