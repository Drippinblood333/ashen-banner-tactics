# ashen-banner-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Drippinblood333/ashen-banner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Drippinblood333/ashen-banner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Ashen Banner** — an original turn-based tactics campaign in four
battles. Five banner-sworn heroes (knight, archer, ember mage, cleric,
ash rider) fight raiders across a river ford, cinder terraces, a
sunken chapel and the barred Banner Gate. Speed decides the turn order — the queue runs across the
top of the screen — and terrain, damage forecasts and skills decide the
rest. Static files, no libraries, no network: every unit and tile is
drawn in code on canvas, every sound is synthesised with WebAudio.

## The game

- **Four battles, four objectives** — rout the raiders at the Ember
  Ford, seize the Ember Shrine (or rout them) on the Cinder Terraces,
  slay the Ashen Prior in the Sunken Chapel, and break the Gate Warden
  at the Banner Gate. Later battles send in reinforcement waves on a
  warned round. Star ratings for
  winning, losing nobody, and beating par; Story / Normal / Hard.
- **Speed-ordered turns** — every unit acts once per round, fastest
  first, heroes and foes interleaved. Move and act in either order,
  undo a move before you commit.
- **Forecasts before you commit** — click a red-ringed foe to see exact
  damage, hit %, crit and the counterattack, then click again to strike.
- **Six skills** — Shieldwall, Sky Volley, Ember Nova (burning cross
  blast), Mend, Gallop (charge bonus after a long ride) and the enemy
  Withering Hex, all on cooldowns shown on the unit card.
- **Terrain that changes the plan** — cinderwood cover, high ground,
  ruins, slow exposed marsh, healing shrines and forts, a plank bridge
  over impassable water, basalt walls.
- **An AI that thinks** — foes score every reachable tile and target:
  expected damage, kills, counterattack risk, cover, finishing the
  wounded, sniping the cleric, hexing your strongest, and nova-ing a
  clustered banner.
- **Ember Draughts** — every hero carries one draught: drink it as
  your action to restore 12 HP, once per battle. Save it for the Warden.
- **Polish** — path preview with movement cost, range overlays, combat
  animation with projectiles, damage numbers and particles, battle log,
  pause / help / mute, keyboard (WASD + Enter, 1/2/3/E/U/Esc/M/H) and
  mouse, seeded battles (`?seed=`), synthesised music and effects.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand-in (copies `game/` and `screenshots/` to `/output` and writes
`dossier.json` with the vendored make.fun library):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots and an automated play-test (real mouse/keyboard input
through a full round, a forecast strike, an Ember Nova and the victory
screen, failing on any console error):

```sh
node serve.ts --port 8791 &
node shoot.mjs http://localhost:8791 screenshots
```

Source layout: `game/src/data.js` (terrain, classes, maps),
`state.js` (battle + turn queue), `rules.js` (movement, forecasts,
skills), `ai.js` (enemy planning), `render.js` (all drawing),
`audio.js` (synthesised sound), `shots.js` (staged screenshot scenes),
`main.js` (loop, input, orchestration).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
