# Spellcraft — Technical Doc

## For AI Agent Maintaining / Building Spellcraft

This doc is for an AI agent (or human dev) who needs to continue building Spellcraft without re-asking the user for context. Read Product Doc first for what to build. This doc is *how* to build it.

## Where the Code Lives

This repo is the extracted, runnable build. The original artifacts are archived under `artifacts/` and are no longer edited.

| Piece | Location | What it is |
|---|---|---|
| Shell | `src/App.tsx` | Holds forged spells, mounts both screens, shows one tab at a time |
| Battle | `src/battle/` | Component + engine + combat + content + arena + art + sound + types + spellFx |
| Forge | `src/forge/ForgeApp.tsx` | Dots editor, dummy simulation, save/load/delete into battle slots |
| Shared contract | `src/shared/forgedSpell.ts` | `ForgedSpell`, stat formula + bands, `localStorage`, `SLOT_ORDER` |
| Shared path maths | `src/shared/path.ts` | Dot chain → dense polyline, point at distance, beat distances |
| Shared spell look | `src/shared/spellLook.ts` | Element palettes, heads, impacts, preset silhouettes, forged path trace, muzzle sigil |
| Spell bar icons | `src/shared/SpellIcon.tsx` | Miniature silhouettes for preset & forged spells (22px source, 40px grayscale test) |

### How to Edit
- Run `npm run dev` and edit under `src/`. `npm run typecheck` and `npm run build` must both pass; the build runs `tsc --noEmit` first.
- Keep the shared modules shared. If the Forge and the Battle disagree about a path sample or a stat, the promise breaks.
- Do not rewrite the canvas art or the enemy AI to "clean it up". They are hand-tuned and the visual style is deliberate.

### Repo Constraints
- No backend. Persistence is `localStorage` only; never claim server-side storage.
- No image files, spritesheets or audio files. Everything is canvas shapes and Web Audio oscillators/noise.
- Keep the frame budget: no unbounded per-frame growth. Projectiles cap at 400, particles at 600, and split children never re-split.

## Tech Stack

- Vite 6 + React 18 + TypeScript (strict) + Tailwind 3, CSS variables scoped by `.battle-scope` / `.forge-scope`.
- Canvas 2D for game rendering (`<canvas>` + `requestAnimationFrame`), fixed 960x600 world scaled by CSS.
- Web Audio API for sound (synthesized, no files).
- No external image assets for characters/spells — all drawn in canvas with shapes, gradients, glow, particles.
- CSS: Dark Arcane UI — background `#0d0a1a`, gold `#d4af37`, purple accents. Forest arena adds green grass.

## Canvas Rendering — Exact Game Style

**Rule:** What you show in ideation must be exactly what game draws. No AI images, no stock images.

### Colors
- Background void: `#0d0a1a`
- Gold: `#d4af37`, gold light `#f0d060`
- Grass base: `#3a7d2c`, speckles: `#2f6b22`, `#4a9a3a`, `#5cb84a`
- River: `#2a7fd4`, ripple `#7cc4ff`, banks `#c2a878`
- Bridge: `#8b5a2b` planks, `#6b4220` edges
- Tree canopy: `#1e4d1a`, `#2a6b22`, `#3d8b2e`, trunk `#5a3a1a`
- Bush: `#2f7a24`
- Torch flame: `#ff9d1a`, glow `#ffb347`

### Drawing Principles
- Use `ctx.save()` / `ctx.restore()` per entity.
- Shadows: `ctx.shadowColor` + `shadowBlur` for glow, but reset after to avoid perf issues. Use ellipse shadow under characters (semi-transparent black).
- All characters: 1px dark outline (`#1a0f2a` or `#000` alpha 0.3), highlight ellipse, idle bob.
- Particles: simple circles/lines with alpha fade, gravity for dust, no images.
- Grass: base fill + ~500 random speckles pre-generated (not per frame) + patches.
- River: rect + sine ripple lines animated with `time`.
- Trees: trunk rect + 3 circles canopy + highlight circle. Collision circle radius = canopy radius * 0.6 (trunk).
- Performance: pre-render static grass/trees to offscreen canvas if possible, then draw dynamic entities each frame. Keep particle count < 500.

## Player

```ts
type Player = {
  x, y, hp, mana, hurtCd, face,
  dashT, dashX, dashY, dashCd, iframe
}
```

- Movement: the mouse steers. If the cursor is more than `MOUSE_DEADZONE = 34px` from the wizard, the move direction is the normalised cursor offset (`BASE_SPEED = 228`). WASD / Arrows override while held. The last direction is kept in `g.moveDir`.
- Dash: left click or Space → `dash(g)`. Direction = `g.moveDir` (falls back to facing). `DASH_TIME = 0.22`, `DASH_SPEED = 820`, `DASH_CD = 0.9`, `DASH_IFRAME = 0.2`. Collisions still apply during the roll.
- Terrain: river ×0.62 speed, bridge `BASE_SPEED + 14`, trees push the player out of a 30px radius, bounds are clamped.
- Aim: **automatic**. `resolveTarget` picks the locked enemy (or nearest within `TARGET_RANGE = 620`); the wizard faces it. With no target, facing follows the mouse direction. `castSlot` uses the same angle.
- Cast: `castSlot(g, slot)` checks cooldown + mana, deducts both, sets facing, then either spawns a forged cast or the slot's preset.
- Mana regen: 8.5 / sec, capped at 100.
- Hurt: 0.55s player invulnerability after contact; dash iframes stack on top.

### Wizard Drawing (Real Component)
- Size 44px tall. Shadow ellipse 30x8.
- Cloak: path triangle with curves, outer #3a1560, inner #7b3fb0, fold lines, gold trim bottom.
- Belt: rect + gold buckle.
- Head: circle skin #f0c090, eyes: white + pupil tracking mouse, beard #2a1a0a small arc.
- Hat: wide brim ellipse #2a0a4a, cone with bend, gold band, star.
- Staff: brown shaft with grain lines, orb: radial gradient, pulse scale 1 + sin(time)*0.1, particles.
- Legs: two boots, alternate when moving (sin walk phase).
- Flip: if mouse left of player, flip horizontally.

## Enemies

```ts
type Enemy = {
  id, type: 'slime'|'golem'|'wisp'|'skeleton'|'wizard',
  x, y, hp, maxHp, speed, damage, radius, animTime, slowUntil
}
```

- AI: seek player, avoid trees (circle push-out) and each other, wisp zigzags, golem slow but tanky, skeleton fast. The enemy wizard is currently a decorative watcher at the treeline (making it a combatant is an open task).
- HP bar: 44x6 above enemy, green → amber → red by fraction.
- Slow: Water sets `slowUntil` (×0.45), Lightning stuns (`stunUntil`, ×0.12), Fire burns 2 ticks.
- Death: spawn 22 particles in enemy color, pop sound, + score, remove immediately.

### Enemy Drawings (Real Components)
- Slime: radial gradient orange, highlight ellipse, squash-stretch: scaleX = 1 + sin(t*6)*0.08, eyes track player, jump offset.
- Golem: rounded square, gradient brown, crack lines, moss patches, arms swing, dust on step, orange glowing eyes.
- Wisp: flame path, outer glow yellow, inner white core, tail sine wave, flicker.
- Skeleton: skull circle white, eye sockets purple glow, teeth lines, ribcage arcs, bone arms/legs walk.
- Enemy Wizard: same as player but teal cloak #0e5a5a / #1fb6a6.

## Spells System

Two layers, one interface.

```ts
// content.ts — the default occupant of each slot
type PresetSpell = { slot: number; name: string; cost: number; cooldown: number; color: string; desc: string }
// forgedSpell.ts — what the Forge saves
type ForgedSpell = {
  id: string; name: string; slot: number; elements: ElementId[];
  dots: ForgeDot[]; stats: { damage: number; mana: number; cooldown: number }; createdAt: number
}
// content.ts — what the spell bar renders
type SlotView = { slot; name; cost; cooldown; color; secondColor; desc; forged: ForgedSpell | null }
```

`resolveSlot(forged, slot)` returns the forged spell if one owns the slot, otherwise the preset.

### Presets
- Slot ids are the key digits; `SLOT_ORDER = [1,2,3,4,5,6,7,8,9,0]`.
- `castSlot` in `engine.ts` owns preset behaviour: mine parks at the lock (or 220px along aim), gale is a forward cone, nova is centred on the wizard, the rest spawn `Projectile`s with per-slot speed/damage/radius. `pr.spell` is the slot id, so the draw switch stays one-to-one.

### Forged casts
- `worldPath(spell, px, py, angle)` samples the dots with `buildDense`, rotates the chain so its first→last axis points at the aim angle, and scales it so the path is about `CAST_LENGTH = 340` px (`scale` clamped 0.4–1.9).
- A `Cast` walks the polyline at `CAST_SPEED = 560`; every authored beat has an arc distance from `dotDistances`.
- Beats:
  - `split` → three straight projectiles at ±0.38 rad, each `gen: 1`. **Children never split.** They are appended to a `spawned` array after the projectile loop, never pushed into the array being iterated.
  - `mine` → orb parks at the beat point for 0.9s, then a 95px blast that ends the cast.
  - `burst` → 100px area damage at the beat point while the orb continues.
- Element reactions (`applyElementEffects`): Fire = knockback + 2 burn ticks, Water = slow, Earth = heavy knockback, Air = radial push on neighbours, Lightning = 2-target chain + 0.9s stun.
- Stats come from `computeSpellStats`, clamped to `STAT_BANDS` (`damage 10–45`, `mana 8–45`, `cooldown 0.45–3.2`). The Forge renders exactly those numbers, so what you see is what the arena honours.

### Frame-budget guards
- Projectiles capped at 400, particles at 600 (`engine.ts` end of `update`).
- A cast can hit each enemy once (`hitIds`), and presets that pierce (Tide, Void) are explicit about it.
- Slain enemies are removed immediately; loops that damage spread copy the enemy list (`[...g.enemies]`).

### Damage Numbers
- On hit: spawn `{x, y, text: damage, life: 0.75, vy: -42}`. Draw gold, fade.

### Spell Drawings (Distinct Shapes — Unified in `src/shared/spellLook.ts`)
The visual system lives in `src/shared/spellLook.ts` so the Forge preview, spell-bar icons, and the arena all draw the exact same shapes.

- **Element palettes** — `EL_PALETTE` (Fire/Water/Earth/Air/Lightning) + `ARCANE_PALETTE`. Each has `main`, `light`, `dark` for head/trail/impact.
- **Element heads** — `drawElementHead(ctx, x, y, angle, size, elements, time, seed)`. Primary element = silhouette; secondary = rim/trail. Frost = rotating crystal, Fire = teardrop + ember puffs, Water = crescent ribbon + droplets, Earth = faceted rock + shadow, Air = wind streaks + leaves, Lightning = jagged fork, Arcane = orbit rings.
- **Preset silhouettes** — `drawPresetShape(ctx, slot, x, y, size, angle, time, seed)`. Each of the 10 slots has a unique shape:
  1. Fireball: comet teardrop + core + smoke puffs
  2. Ember Split: cracked seed pod + fissure lines
  3. Frost Shard: spinning hex crystal + facet lines
  4. Tide Wave: crescent ribbon + inner arcs + droplet nodes
  5. Earth Boulder: faceted tumbling rock + ground shadow
  6. Thorn Mine: seed pod → vine/thorn ring (armed = red thorns)
  7. Storm Zigzag: jagged bolt fork + secondary forks
  8. Gale Burst: 3 wind streaks + leaf shapes
  9. Void Pull: black core + tilted orbit rings + ring nodes
  0. Arcane Nova: double rune ring + 8 radial spokes
- **Forged path trace** — `drawForgedPath(ctx, pts, nodes, progress, primary, secondary, full)`. Faint full trace (dashed), bright passed trail (tapered), pop-in diamond nodes at authored dots.
- **Split bolt** — `drawSplitBolt`: chevron shape, unmistakably not the parent head.
- **Mine pod** — `drawMinePod`: seed pod with pulsing ring and sprouting thorns when armed.
- **Element impacts** — `drawElementImpact(ctx, el, x, y, age, seed)`. 720ms life. Fire blooms, Water ripples, Earth cracks, Air spirals, Lightning forks, Arcane rings. Secondary element (if any) draws at 0.85× age for depth.
- **Muzzle sigil (directional ring)** — `emitRing` with `angle` + `arc` (default 1.7 rad). A directional flash at the wand, not a bubble the spell fights through.
- **Spell-bar icons** — `SpellIcon.tsx` renders at 22px native, upscaled to 40px grayscale with `image-rendering: pixelated`. Presets call `drawPresetShape`; forged calls `drawForgedPath` + `drawElementHead`. Same code path as battle.

### Dev Inspection Hook
- In `BattleGame.tsx` (dev only, gated by `import.meta.env.DEV`): `window.__spellcraft()` returns the live `GameState`. Used by headless CDP harness for deterministic visual capture and frame-heartbeat checks.

### Damage Numbers
- On hit: spawn `{x, y, text: damage, life: 0.8, vy: -40}`. Draw gold, fade.

## Arena — Forest Map

```ts
type Arena = {
  w: 960, h: 600,
  riverY: 295, riverH: 70,
  bridge: { x: 430, y: 278, w: 100, h: 104 },
  trees: {x,y}[],   // 11, collision radius 30 (player) / 28 (enemy)
  bushes: {x,y}[],  // 10, decorative
  torches: {x,y}[]  // 4
}
```

- Grass: pre-generated speckles array.
- River: rect, ripple lines animated.
- Bridge: planks (5 horizontal lines), posts.
- Trees: collision circles, block movement + spells.
- Bushes: no collision, decorative.
- Torches: flame: 2 circles flicker (scale sin), glow.
- Spawn points: 4 gates at edges (top-left, top-right, bottom-left, bottom-right) — enemies spawn there.

## Waves

```ts
type Wave = { n: number, enemies: EnemyKind[], spawned: number, delay: number }
```

- Wave 1: 5 slimes. Wave 2: 4 slimes + 2 wisps + 2 skeletons. Wave 3: 4 slimes + 2 golems + 2 wisps + 2 skeletons. Wave 4+: `6 + wave * 2` enemies whose mix is seeded from the wave number (slime 34%, skeleton 24%, wisp 22%, golem rest).
- Enemy HP grows `+5` per wave on top of its base stat; speed/damage/radius stay per kind.
- Spawns arrive one at a time (`spawnTimer = 0.55`) from a random edge.
- Wave start: drum sound + banner "Wave N — hold the clearing!"; between waves: 2.2s pause.
- Score: each enemy's `score` value on kill (slime 10, wisp 15, skeleton 20, golem 25). No wave-clear bonus.
- Game over writes the run to `spellcraft.scores.v1` once; top 5 shown in the leaders panel.

## Sound — Web Audio API

```ts
// sound.ts
let ctx: AudioContext | null
let muted = false
function playSound(type: 'fire'|'split'|'frost'|'wave'|'boulder'|'mine'|'storm'|'gale'|'void'|'nova'|'hit'|'death'|'hurt'|'waveStart')
```

- Create `AudioContext` on first user gesture (click/key).
- Fireball: noise buffer + bandpass sweep 800->200, 0.2s.
- Frost: sine 1200->800, 0.15s + chime.
- Boulder: sine 80Hz, 0.3s, lowpass.
- Mine: tick (square 1000Hz, 0.05s) x3, then boom (noise + low sine).
- Storm: random noise + highpass crackle.
- Gale: noise + lowpass sweep.
- Void: sine 60Hz hum 0.5s + reverse sweep.
- Nova: noise + sine 40Hz boom 0.6s.
- Hit: short thud (sine 200Hz).
- Death: pop (sine 600->100, 0.1s).
- Hurt: buzz (sawtooth 100Hz, 0.2s).
- Wave: drum (sine 120Hz).
- Master gain 0.5, mute toggles gain 0.
- No external files. Do not use `<audio src>`.

## Input

- All listeners are attached in `BattleGame.tsx` (window for keys, canvas for mouse) and check `activeRef` first, so the hidden screen never steals a key or a click.
- Keydown tracks movement codes in `g.keys`; `Arrow*` is `preventDefault`ed. `Space` dashes. `SLOT_BY_CODE` maps `Digit0`–`Digit9` and `Numpad0`–`Numpad9` to slots; pressing a slot both selects and casts it. Every mapped key calls `preventDefault` (stops Numpad scroll / browser find).
- Mouse move converts client coords through the canvas bounding rect into 960x600 world coords — the canvas is CSS-scaled, so never assume pixel parity.
- Canvas `mousedown`: button 0 → `dash(g)`, button 2 → `cycleTarget(g)`. `contextmenu` is `preventDefault`ed. Spell-bar buttons cast directly; they are not canvas clicks, so clicking the bar never rolls.
- Because aim is automatic, mouse direction only decides movement and the fallback aim when nothing is locked.

## HUD / UI

- Top bar: Wave, Score, Kills, Best, Sound toggle; HP and Mana bars below, plus the current wave message or `Locked: <enemy>`.
- Spell bar: ten 86px cards in `SLOT_ORDER`, each showing key digit, name, description, mana, cooldown and a cooldown fill. Forged slots get a ✦ marker and the forge's name/colours.
- Controls hint lives under the bar. Start overlay explains auto-aim, mouse sprint, roll and right-click targeting.
- Game Over: overlay with score, kills, wave and restart; score is written to `spellcraft.scores.v1` at most once per run (`savedRef`/`overRef`).
- Minimal text. No sliders for damage/mana in Battle. Those live in the Forge's derived stats.

## Performance

- Keep particles ≤ 600 and projectiles ≤ 400 (enforced). Split children are appended after iteration — an event must never spawn into the array being walked.
- Static arena art is drawn per frame from precomputed arrays (`SPECKLES`, `PATCHES`, `TREES`, `BUSHES`, `TORCHES`); no randomness is generated for the map at runtime.
- Use `requestAnimationFrame`, delta time clamped to 0.05s. Slow-mo scales dt by 0.35 while `g.time < g.slowUntil`.
- Avoid `shadowBlur` on every particle — use radial gradients for glow.
- Test on 960x600 canvas, scale with CSS for responsiveness, but game logic uses 960x600 coords.
- Both screens stay mounted; the hidden one skips its update/draw each frame (`active` prop → ref).

## How to Maintain / Extend

### Adding a New Preset Spell
1. Add an entry to `PRESETS` in `src/battle/content.ts` with its slot, cost, cooldown, colour and description.
2. Add its case in `castSlot` (`src/battle/engine.ts`) — projectile stats, or a special shape (mine / cone / nova).
3. Add its drawing branch in `drawProjectile` (`engine.ts`) if it needs a unique look.
4. Add/choose a sound in `sound.ts` (`presetSound` maps slots to names).
5. Test: fire with its key, check cooldown, mana, collision, particles, and that it keeps the frame heartbeat alive.

### Adding a New Enemy
1. Add the kind to `EnemyKind` in `src/battle/types.ts` and stats to `ENEMY_STATS` in `content.ts`.
2. Add its drawing function in `art.ts` and a branch in `drawEnemy` (`engine.ts`).
3. Add it to `waveComposition` — keep the wave mix seeded and deterministic.
4. Test: spawn behaviour, collision push-out, slow/stun/burn reactions, death particles.

### Adding a New Arena (Future)
1. Create the map data + draw pass in `arena.ts` — trees/bushes/river/bridge/torches.
2. Keep the same helpers: `inRiver`, `onBridge`, tree push-out inside `moveWithCollision`, and `drawArena`.
3. Keep the canvas at 960x600 for consistency with the sprite math.
4. Do NOT add permanent terrain change from spells. Keep the rule: the spell demonstrates, it does not affect the arena.

### Forged Spell Pipeline (delivered)
- The Forge stores the authored dots — not a baked animation. Both screens sample the same chain via `src/shared/path.ts`, so a drawn curve cannot drift between editor and arena.
- Save path: `ForgeApp.saveSpell()` → `computeSpellStats` → `ForgedSpell` → `App.onSave` → `upsertForged` (one spell per slot) → `localStorage['spellcraft.forged.v1']`.
- Load path: `App` reads `loadForged()` once, passes it to both screens. `BattleGame` mirrors it into `gameRef.current.forged`, so a save is castable without restarting the run.
- Validation: `loadForged` filters malformed rows (`isForged`), caps the list at 10 and never throws when storage is blocked.
- If you change the dot or stat schema, bump `FORGED_KEY` — do not silently reinterpret old saves.

### Adding a Forged Spell Capability
1. Add a new `DotEvent` in `src/shared/path.ts` and its icon in `src/shared/forgedSpell.ts`.
2. Extend `NEXT_EVENT` in the Forge so the click cycle reaches it.
3. Handle the event in `combat.ts` `updateCasts` (trigger) and, if it changes the orb's life, in `drawCasts`.
4. Keep the event deterministic and bounded: no event may spawn projectiles into the array currently being iterated.

### Debugging Checklist
- [ ] Casting any key keeps frame heartbeat advancing (a frozen tab means a runaway spawn loop).
- [ ] `Digit0` and `Numpad0` both cast slot 0; `preventDefault` stops page scroll.
- [ ] Split children have `gen: 1` and never split again.
- [ ] Forged path starts at the wizard and points at the lock; degenerate paths refund mana instead of eating a cast.
- [ ] Right click cycles targets and the HUD shows `Locked: …`.
- [ ] Left click rolls (can pass through a crowd) but does not fire a spell.
- [ ] Saving to an occupied slot replaces it; deleting returns the preset.
- [ ] Reload keeps forged spells and the leaderboard (`spellcraft.forged.v1`, `spellcraft.scores.v1`).
- [ ] Trees block spells and movement; the river slows and the bridge does not.
- [ ] Sounds only start after a gesture (AudioContext resume).
- [ ] Game Over + Play Again resets HP/mana/waves/score/cooldown/target/casts.

## What NOT To Change Without User Approval

- Do NOT change the control scheme: keys `0`–`9` / Numpad cast, auto-aim at the lock, mouse steering, left-click roll, right-click target cycle. The user explicitly asked for this.
- Do NOT add sliders for damage/mana/cooldown in Crafting.
- Do NOT make the arena change permanently from spells.
- Do NOT switch to AI images / external assets for characters/spells.
- Do NOT add 4 biomes / stages.
- Do NOT add print / PDF / share buttons inside the app.
- Do NOT claim server-side storage: `localStorage` is the only persistence here.

## Testing

- Automated headless pass: start a run, press every slot key twice in order while sampling `requestAnimationFrame` heartbeat; all ten and the numpad path must keep ~60fps and log no exceptions. Repeat the cast of the forged slot after a page reload.
- Manual: move with mouse + WASD, roll through a slime, right-click to cycle, fire each preset, check mine waits then blasts, check split splits, check nova expands, check river slow, check tree block, check wave progression, check sound toggle, check game over + restart.
- Forge: draw/drag/resize/cycle dots, cast at the dummy, save to an occupied slot, reload, edit the saved spell, delete it, confirm the preset returns.
- Edge: press Numpad 0 on a laptop without a numpad — normal `0` must also work.
- Edge: cast while dashing — the spell must aim at the lock, not the roll direction.
- Edge: enemy stuck behind a tree — should slide around, not freeze.

## References

- Product Doc: `Spellcraft-Product-Doc.md` (this repo)
- Source: `src/` (see "Where the Code Lives")
- Original artifacts: `artifacts/battle/` (Forest Battle Game) and `artifacts/craft/` (Dots crafting)
- Archived previews referenced by the original docs: `spellcraft_forest_battle_game_agentic_artifact_4_51b78e3bab32.html`, `spellcraft_record_your_spell_agentic_artifact_2_297bbd2361ae.html`
