# Backgammon — SPEC

718labs client-only game. Zero-build vanilla HTML/CSS/ES modules, no server-side
components. Mobile-first responsive, modern clean gamey UI modeled on Five Dice /
Five Letters / Solitaire. Unified Pointer Events: desktop mouse/trackpad and
mobile/tablet touch use the same input paths; hover styles gated behind
`@media (hover: hover) and (pointer: fine)` and never required.

## Gameplay
- Standard setup (2/5/3/5), two-player pass-and-play, editable names.
- White moves first (friendly simplification of the opening roll-off).
- Animated dice roll; doubles played four times; used dice dim.
- Legal-move highlights: movable checkers ringed amber, destinations dashed green.
- Full rules: blocked points, hitting blots to the bar, bar entry before other
  moves, bearing off (exact, or oversize only from highest occupied point),
  use-both-dice and higher-die rules enforced by maximal-sequence search.
- Pip counts, borne-off counts, bar counts in player cards.
- Undo within the current turn (snapshot stack; cleared when turn passes).
- Win / gammon / backgammon detection; rematch or review board.
- **No doubling cube in v1** — friendly stakes only. Candidate for a later
  match-play mode with cube + match score.
- Save/resume in localStorage; win/gammon stats; move log.
- Web Audio sounds with mute; Wood/Felt/Dark themes; rules dialog teaching the
  game with permanent "Install on your phone" section.

## Engine
`src/engine.js` pure/immutable/DOM-free: `newGame`, `rollDice`, `legalMoves`,
`applyMove`, `endTurn`, `isStuck`, `pipCount`, serialize/deserialize with
checker-conservation validation. AI-ready: a bot needs only legalMoves +
applyMove + pipCount-based evaluation.

## PWA
Manifest standalone, 192/512/maskable icons, service worker precache + offline,
install button via beforeinstallprompt, iOS Share → Add to Home Screen hint,
Apple/mobile meta tags. Each game installs separately.

## Assets / versioning
CSS/JS URLs carry a shared `?v=YYYYMMDD-<tag>` version (currently
`20261223-bg00001`); bump it and the service-worker cache name together on any
CSS/JS change. PNG/ICO/Apple-touch favicons in repo root (binary upload route).

## Tests
`npm test` — setup/pips, opening moves, blocking, hit, bar entry/stuck,
doubles, bear-off exact/oversize, use-both-dice/higher-die, win types,
serialize validation, random playouts conserving checkers, PWA wiring.
`npm run check` — syntax.
