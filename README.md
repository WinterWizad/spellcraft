# Spellcraft

A 2D browser game: **design a spell's behaviour in the Forge, then fight with it in the forest arena — with the key you saved it to.**

[![verify](https://github.com/WinterWizad/spellcraft/actions/workflows/verify.yml/badge.svg)](https://github.com/WinterWizad/spellcraft/actions/workflows/verify.yml)
[![deploy](https://github.com/WinterWizad/spellcraft/actions/workflows/deploy.yml/badge.svg)](https://github.com/WinterWizad/spellcraft/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Play it in the browser](https://winterwizad.github.io/spellcraft/)** - no install, no backend.

![Gameplay: the wizard fighting a wave in the forest arena](docs/screenshots/03-gameplay.gif)

| Screen | What it is | Lives at |
|---|---|---|
| Battle (main build) | Playable forest arena, 10 spell slots, waves, synthesized sound, local leaderboard | `src/battle/` |
| Forge | Dots-based spell editor: path, size, split/mine/burst beats, damage simulation, save to a battle slot | `src/forge/ForgeApp.tsx` |
| Shared | Spell contract, stat formula, path sampling, `localStorage` persistence | `src/shared/` |

The untouched original artifacts are archived in `artifacts/battle/` and `artifacts/craft/` (including their `.clippy` manifests). The product/technical docs stay in the repo root.

![Forge editor](docs/screenshots/02-forge.png)

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run typecheck
npm test         # vitest: stat formula + saved-spell storage
npm run build    # typecheck + production build into dist/
npm run preview  # serve the production build
```

Requires Node 18+. No backend, no external assets: all art is canvas-drawn and all sound is synthesized with the Web Audio API.

`npm run build:pages` builds with the `/spellcraft/` base path used by the GitHub Pages deployment in `.github/workflows/deploy.yml`.

## Structure

```
index.html
src/
  main.tsx                    React entry
  App.tsx                     shell: both screens stay mounted, one tab visible
  index.css                   shared tokens + scoped styles for both screens
  shared/forgedSpell.ts       ForgedSpell type, stat formula + bands, localStorage, slot order
  shared/path.ts              dot chain -> dense polyline sampling (shared by both screens)
  battle/BattleGame.tsx       component: input, loop, HUD, spell bar, overlays
  battle/engine.ts            game state, update, draw, dash, castSlot
  battle/combat.ts            damage, element reactions, forged casts, targeting
  battle/content.ts           preset spells, enemy stats, waves, slot resolution
  battle/types.ts             GameState / Enemy / Projectile / Cast types
  battle/arena.ts             forest map data + one draw pass + collision helpers
  battle/art.ts               wizard / slime / golem / wisp / skeleton drawing
  battle/sound.ts             synthesized Web Audio (no files)
  forge/ForgeApp.tsx          dots editor, dummy simulation, save/load/delete slots
artifacts/
  battle/, craft/             original single-file artifacts, kept for reference
Spellcraft-Product-Doc.md     what to build and why (read first)
Spellcraft-Technical-Doc.md   how it is built, colours, systems, rules
```

Both screens remain mounted and are gated by an `active` prop, so a battle run keeps its state while you edit a spell. Only the visible screen runs its animation loop. Switching tabs does not kill the run.

## Controls — Battle

- **Cast:** `0`–`9` (number row or numpad). All ten slots are open from the start.
- **Aim:** automatic — spells fly at the locked target; with no target they fly toward the mouse. The wizard always faces the lock.
- **Move:** the wizard sprints toward the mouse (deadzone ~34px). WASD / Arrows override steering while held.
- **Dash / roll:** left click on the arena, or Space. Follows the current movement direction, has a short invulnerability window and a 0.9s cooldown.
- **Switch target:** right click cycles living enemies, nearest first, within 620px.
- **Sound:** toggle in the header.
- River slows you, the bridge is fast, trees block movement and spells, bushes do not.

## Controls — Forge

- **Click empty space:** add a dot (max 5)
- **Click the path:** insert a dot on it
- **Drag a dot:** move it
- **Click a dot:** cycle its beat — none → split → mine → burst
- **Drag the ↔ handle:** resize the dot
- **Right-click a dot:** delete it
- **▶ / 🎯 / 🗑 / ↻:** preview, cast at the dummy, clear, reset example
- **Save to Battle:** name the spell, pick key `0`–`9`, save. The slot is live immediately and persists across reloads.
- Damage, mana and cooldown are auto-calculated from path length, dot sizes and elements, then clamped to battle-legal bands. There are no sliders by design.
- Saved spells are listed by key; **Edit** loads one back into the canvas, **✕** returns that key to its preset.

## Storage keys

| Key | Holds |
|---|---|
| `spellcraft.forged.v1` | One forged spell per slot (`ForgedSpell[]`) |
| `spellcraft.scores.v1` | Local leaderboard rows, best 10, top 5 shown |

## What is next

Mini-boss every 5 waves, enemy wizard as a real combatant, death/hurt animations, forest ambience, and touch controls. The forge→battle merge (the old core promise) is delivered: one forged spell per slot, saved locally, cast with its key.

**Visual system (Nov 16, 2026):** All 10 preset spells + forged spells now have unique silhouettes in flight, on impact, in the spell bar, and in the Forge preview. The shared module `src/shared/spellLook.ts` owns all shapes — element heads, preset silhouettes, forged path trace, split bolts, mine pods, element impacts. Spell-bar icons are real miniatures (22px native, 40px grayscale test passes). A directional muzzle flash (1.7 rad arc) replaces the old full-circle ring. Dev-only hook `window.__spellcraft()` exposes live `GameState` for automated visual verification.
