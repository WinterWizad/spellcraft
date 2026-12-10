# Spellcraft — Product Doc

## What This Is

**Spellcraft** is a 2D browser game where you **craft spells** and then **battle with them in an arena**.

Core fantasy: *You are a wizard who doesn't just pick spells from a list — you design how they behave, then you feel them in a real fight.*

Two halves, one loop:
1. **Craft** — Design a spell's behavior (path, split, mine, growth, snake, etc.)
2. **Battle** — Take that spell into a forest arena and fight waves of enemies with it.

If either half feels generic, the game fails. Both halves must feel personal and juicy.

## Product Vision

- Not a generic wizard shooter. The spell *is* the game.
- Spells must be **different in behavior, not just color**. Fire burns and pushes, Earth comes up from ground and knocks, Water splashes and slows, Storm zigzags, Void pulls.
- Arena must **show off the spell**, not change because of it. The spell demonstrates — it does not permanently terraform the arena. Arena shapes the fight (cover, choke, edge), spells fight inside it.
- Minimal text in UI. Dark Arcane style + Forest theme in battle. Show, don't tell.
- Game must be **buildable in canvas code**. No AAA concept art that can't be replicated in code. If a visual can't be drawn with canvas shapes + glow + particles, we don't use it.

## Current State (Nov 16, 2026)

### Delivered
- **Spell Forge Preview (Artifact 1)** — Early version with sliders, 10 elements, 10 slots, arena waves. Superseded.
- **Recording-based Crafting** — Record spell behavior by performing it. Split / Mine / Burst timeline.
- **Dark Arcane Crafting-only build** — Minimal text, damage display.
- **Assisted Crafting** — Draw roughly, engine helps with speed/curves/direction. 5 elements, distinct behaviors.
- **Dots Crafting** — Chosen concept. Click / drag / resize / cycle dots to define path. Timeline, animation 10x improvement.
- **Arena Ideation (Artifact 3)** — 6 directions rendered in exact game canvas style: Rooftop, Ruins, River, Forest, Colosseum, Clockwork. Uses real components.
- **Forest Battle Game (Artifact 4 — CURRENT MAIN BUILD)** — Playable forest arena battle. This is the build to continue from.
- **Forge → Battle merge (Nov 16, 2026)** — A forged spell saves to any key `0`–`9`, persists in `localStorage`, and casts in the arena with its drawn path and beats. Battle also got the new control scheme (auto-aim, mouse steering, click-dash, right-click targeting).

### Current Main Build: Forest Battle Game
- **Theme:** Forest. Green grass ground with speckles, blue river across middle with sandy banks, wooden bridge center, 8+ trees, 10 bushes, 4 torches.
- **Player:** Wizard with layered purple cloak, gold trim, wide-brim hat, staff with glowing orb. Eyes track mouse. Walk cycle, cloak sway, idle bob.
- **Enemies:** Slime (orange squash), Golem (brown cracked square), Wisp (yellow triangle), Skeleton (white skull), Enemy Wizard (teal cloak). All with shadows, highlights, idle/walk animation.
- **Spells:** 10 slots keyed `1`–`9` then `0`, all open. Preset spells by default; a forged spell replaces its slot. Auto-aim at the locked target, right click to cycle targets.
- **Movement:** mouse steers the sprint, WASD overrides, left click / Space rolls with brief invulnerability.
- **Sound:** Synthesized Web Audio API, no external files. Whoosh, crackle, boom, pop, etc. Mute toggle.

## Core Loop

1. Player moves by pointing the **mouse** (sprint toward cursor) or holding **WASD / Arrows**; rolls with **left click** / **Space**
2. Spells aim themselves at the **locked target** (right click cycles enemies); with no target they fly toward the mouse
3. Player presses **0–9 / Numpad 0–9** to cast. Spell plays its drawn path, hits enemies, shows damage numbers, particles, shake
4. Enemies spawn in waves from forest edges, chase player, deal contact damage
5. Player survives, scores kills, advances waves
6. Player switches to the **Forge** mid-session, edits a spell, saves it to a key, switches back — the running fight still there, the new spell already castable

Future loop: Crafting and Battle must be connected — crafted Dots spell becomes a usable spell in Arena. Right now Battle uses 10 ready-made spells as stand-ins.

**Update (Nov 16, 2026):** this is delivered. The Forge saves a spell into a key `0`–`9`; that key immediately casts the forged path instead of the preset. Empty keys keep their preset.

**Visual System (delivered):** Every spell now has a unique silhouette in flight, on impact, in the spell bar, and in the Forge preview. The shared module `src/shared/spellLook.ts` owns all shapes — element heads (primary silhouette + secondary rim/trail), preset silhouettes, forged path trace, split bolts, mine pods, and element impacts. The spell-bar icons are real miniatures (22px native, 40px grayscale test passes). A directional muzzle flash (1.7 rad arc) replaces the old full-circle ring so the spell reads instantly at the wand. A dev-only hook `window.__spellcraft()` exposes the live `GameState` for automated visual verification.

## The 10 Ready-Made Spells (Battle)

These are the default occupants of the ten slots. A forged spell overrides its slot; the rest stay as presets. Each must stay behaviorally distinct:

| Key | Name | Element | Behavior |
|-----|------|---------|----------|
| 1 | Fireball | Fire | Fast straight, smoke puffs, burn |
| 2 | Ember Split | Fire | Straight then splits into 3 after 120px |
| 3 | Frost Shard | Water | Straight, slows enemies |
| 4 | Tide Wave | Water | Grows bigger as it travels |
| 5 | Earth Boulder | Earth | Slow rock + dust, big knockback |
| 6 | Thorn Mine | Earth | Parked at the locked target, waits 0.8s, then circular blast |
| 7 | Storm Zigzag | Storm | Lightning snake / zigzag path |
| 8 | Gale Burst | Air | Cone burst, pushes enemies back |
| 9 | Void Pull | Void | Orb with pull rings, pulls enemies in, then explodes |
| 0 | Arcane Nova | Arcane | Growing nova from wizard, damages all around |

Rules:
- Damage, mana, cooldown, lifetime are **auto-calculated by game logic** — user never uses sliders for these in Crafting.
- No spell is just a recolor. If two spells look same except color, redesign one.
- Spells demonstrate, they do not permanently change arena terrain.

### Forged spells in the Battle (delivered)

- The Forge keeps **ten slots**, one per key. Saving into an occupied key replaces it; deleting returns the key to its preset.
- A forged spell is **name + slot + element mix + dot path** (with split / mine / burst beats). Damage, mana and cooldown come from the same formula the Forge shows, clamped so battle numbers equal forge numbers: damage `10–45`, mana `8–45`, cooldown `0.45–3.2s`.
- In the arena the drawn path is rotated onto the aim direction and normalised to roughly 340px. Beats fire when the orb crosses their point on the path:
  - **split** — 3 straight bolts (children never split again),
  - **mine** — the orb parks for 0.9s then blasts a 95px radius,
  - **burst** — a 100px area hit while the orb keeps travelling.
- Saved spells live in `localStorage['spellcraft.forged.v1']` and are playable after a reload. Forging happens while the Battle screen keeps its run paused, so you can swap a spell mid-fight.

## The 5 Elements (Crafting)

Only 5 for now. Keep scope small:
- **Fire** — Smoke blast, burn, grows, pushes
- **Water** — Splash, slows, spreads
- **Earth** — Comes up from ground, pillar / rock, knockback, mine
- **Storm / Air** — Swirl, zigzag, speed, push
- **Void / Arcane** — Pull, split, dark, nova

Each element must have: different shape, different trail, different impact, different enemy reaction (e.g., Fire knocks back far, Earth knocks up, Water slides, Storm spins, Void pulls in).

## Crafting (Dots Concept — Chosen)

- **Dots concept** is the chosen crafting method.
- User clicks / drags / resizes / cycles dots to define spell path.
- Dots = beats: e.g., Dot 1 = start, Dot 2 = split, Dot 3 = still/mine, Dot 4 = grow.
- Engine assists: understands rough drawing intent, helps with speed, curves, direction.
- User performs / records behavior interactively, e.g., mine that waits then blasts, straight then splits, small then grows, snake path.
- No bars / sliders for damage/mana/cooldown/lifetime. Those are auto-calculated.
- Interface: as little text as possible. Dark Arcane style.
- Animation must be 10x — smooth, juicy, trails, particles. User explicitly asked for this and it was delivered in crafting build.

Crafting and Battle are now one app. Save a spell to key `0`–`9` in the Forge and it is castable there immediately; the two screens stay mounted so the fight survives the trip.

## Arena — Forest Theme (Chosen)

User chose **Forest** after rejecting many ideas:
- Rejected: 4 biomes / 4 stages, cartoonish 3D concept art, demonstration-only arena, arena that changes because of spells, complex terrain that can't be built in canvas.
- Liked: Option 1 Archipelago + Option 3 Pillars as directions, but said they were "just direction, not decided."
- Then liked 6 directions, chose **Forest**.
- Forest requirements: ground green like grass, river, trees, bushes, etc.

### Forest Arena Spec
- **Ground:** Green grass #3a7d2c with speckles/patches, not flat.
- **River:** Horizontal blue band, ripple lines, sandy banks, wooden bridge center. River slows player slightly, bridge is fast.
- **Trees:** Trunk + 3 overlapping green circles for canopy. Block movement and spells.
- **Bushes:** Small green circle clusters. Do not block.
- **Torches:** Orange flame flicker, flare on big hits.
- **Surroundings:** Crowd silhouettes (if Colosseum) not needed for Forest — keep forest edges dark, stars/void beyond.

### Arena Design Principles (from research)
Learned from Hades, Vampire Survivors, Brawl Stars, Enter the Gungeon, Magicraft/Noita:
- **Hades:** Small hand-made chambers, 1-2 open spaces, pillars/walls divide space, Asphodel archipelago = islands + lava gaps. Traps can help or hurt.
- **Vampire Survivors / Soulstone Survivors:** Open arena, swarm from all sides, circling/kite is optimal, power-curve: start weak, become apocalypse.
- **Brawl Stars Showdown:** Two open areas + condensed choke in middle (Dark Passage). Choke funnels combat.
- **Enter the Gungeon:** Pillars/pits/tables block shots, give cover but limit dodge. Boss arenas vary: 4 corner pillars, 18 small pillars, pits.
- **General:** Choke points funnel enemies, cover controls sightlines, arena size + cover amount controls difficulty.
- **Spellcraft rule:** Arena is static. Spell does not change arena. Arena shapes fight via cover, choke, edge, river, trees.

### What Makes Boring 2D Fun (Juice)
- **Enemy reactions:** Dummies/enemies fly differently per element. Fire = far knockback, Earth = up, Water = slide, Storm = spin, Void = pull.
- **Crystals shatter:** 20 shards, slow-mo 150-200ms, tiny shake.
- **Trails:** Every spell leaves glowing trail showing its Dots path.
- **Damage numbers:** Big gold numbers float up, fade. Combo x2, x3.
- **Slow-mo on big hits:** Last hit in combo goes slow-mo.
- **Screen shake, flash, particles:** On big hits, not every hit.
- **Crowd / torches:** Torches flare on big hits, crowd jumps (if applicable).
- **Sound:** Every spell has distinct sound. Hit = thud, death = pop, hurt = buzz.

## Characters — Real Components

Characters were given a major upgrade. Do not regress to flat triangles.

- **Player Wizard:** 44px tall, layered cloak (outer #3a1560, inner #7b3fb0), gold trim, belt + buckle, face with eyes tracking mouse, beard, wide-brim hat with gold band + star, wooden staff with grain + glowing orb (color = selected spell), shadow ellipse, walk cycle, cloak sway, idle bob.
- **Enemy Wizard:** Same structure, teal cloak #0e5a5a / #1fb6a6.
- **Slime:** Orange gradient, white highlight, squash-stretch wobble, eyes track player, jump move.
- **Golem:** Stone gradient, crack lines, moss patches, stone arms swing, heavy walk + dust, glowing orange eyes.
- **Wisp:** Flame shape, outer glow yellow, inner core white, wispy tail sine wiggle, flicker, spark trail.
- **Skeleton:** White skull, glowing purple eye sockets, teeth lines, ribcage 3 lines, bone arms/legs walk cycle, tattered cloak.

All characters: soft shadow, 1px dark outline, highlight, idle animation.

## Controls

- **Cast:** `0`–`9` on the number row or numpad, or click a slot in the spell bar. All ten available.
- **Aim:** automatic. Spells track the locked enemy; with no lock they fly toward the mouse.
- **Move:** point the mouse — the wizard sprints toward it. WASD / Arrows override while held.
- **Dash:** left click or Space. Rolls in the movement direction, brief invulnerability, 0.9s cooldown.
- **Target:** right click cycles enemies (nearest first, 620px range).
- **Mute:** toggle button

Must support Numpad explicitly — user asked for it. Also support normal numbers for laptops without numpad.

## Sound

- Synthesized via Web Audio API, no external files.
- Each spell distinct: Fireball whoosh, Split triple pop, Frost chime, Wave sweep, Boulder low thud, Mine tick + boom, Storm crackle, Gale wind, Void hum + suck, Nova big boom.
- Hit thud, death pop, player hurt buzz, wave start drum.
- Mute toggle must exist.

## Design Style

- **Chosen style:** Dark Arcane (Option 1 from 4 static styles: Dark Arcane, Paper Spellbook, Neon Cyber, Pixel Retro)
- **Battle adds Forest:** Green grass, but UI stays Dark Arcane + gold.
- **Minimal text** in interface. Icons + numbers only where needed.
- **Elements coded, not assets.** No external image assets for spells/characters. All drawn in canvas.
- **Flat + Glow + Particles.** Not detailed 3D, not cartoonish with big faces.

## What NOT To Do

- Do not show AI concept art as "what game will look like." Only show canvas-rendered visuals that are exactly what game will draw.
- Do not add 4 biomes / 4 stages unless user asks again. User rejected them.
- Do not make arena change because of spells (no permanent lava pools, etc.) unless user explicitly changes rule. Current rule: spell demonstrates, does not affect arena.
- Do not add sliders/bars for damage/mana/cooldown in Crafting. Auto-calculate.
- Do not make spells just recolors. Behavior must differ.
- Do not stick to one arena direction without exploring. User wants multiple directions ideated, then decide.
- Do not use cartoonish big faces / 3D detailed art. Keep flat + glow, code-friendly.
- Do not start code when user says plan/ideate first. Lock design before building.

## User Preferences (Inferred)

- User is direct, short messages, iterative. Wants visuals to judge, not long text.
- User gets frustrated when options are "worse, not good" — means they want real quality, not least-bad choice. Push further, don't settle.
- User cares about "exactly as it will be in game" — hates concept art that lies.
- User wants creativity but also buildability — "difficult and cartoonish during execution" is a rejection.
- User wants to see real components for characters/spells/objects, not placeholders.
- User wants forest + green grass + river + trees + bushes specifically.
- User wants Numpad controls explicitly.
- User wants sound if possible.

## Open Tasks / Next Steps

1. **Polish Forest Battle:** Balance waves, verify tree/river/bridge behaviour under the new dash and auto-aim, keep the frame budget safe.
2. ~~**Connect Crafting to Battle**~~ — **done.** Forged spells save to keys `0`–`9`, persist locally, and cast with their drawn path.
3. **Add more enemy variety / Boss:** Currently 4 enemy types + enemy wizard backdrop. Add mini-boss every 5 waves.
4. **Make the enemy wizard a combatant:** It watches from the treeline; give it real attacks.
5. **Character polish:** Attack animations, hurt flashes, death animations.
6. **Sound polish:** Ensure sounds don't overlap harshly, add background ambience (forest wind, river).
7. **Mobile / Touch:** Not requested yet, but consider later.
8. ~~**Save / Progression**~~ — forged spells and the leaderboard now persist in `localStorage`; add longer-term progression (unlocks, spellbook) later.

## Success Criteria

- A new player can: move, aim, fire 10 spells with Numpad, understand each spell is different without reading, feel juice (shake, particles, sound), survive waves, and want to craft a crazier spell.
- A returning player can: craft a spell with Dots, see it in Battle, and feel it is *their* spell.
- Visuals in ideation match visuals in game 1:1. No bait-and-switch.
