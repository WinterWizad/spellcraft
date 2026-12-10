# Security

## Scope

Spellcraft is a client-side browser game with no backend and no network calls. Everything runs in the page, and progress lives in `localStorage`.

## What that means

- No server, no accounts, no data leaves the browser.
- Saved spells and the leaderboard are stored under `spellcraft.forged.v1` and `spellcraft.scores.v1` in the origin's `localStorage` - anyone with access to that browser profile can read them.
- The only dependency risk is the npm supply chain, so keep `npm audit` clean and update Vite / React when you rebuild.

## Reporting

If you find a vulnerability (for example an XSS vector in note or spell names), open an issue at <https://github.com/WinterWizad/spellcraft/issues>. There is no bounty program.
