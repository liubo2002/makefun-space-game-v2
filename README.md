# Starfall Cartographer

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/liubo2002/makefun-space-game-v2/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/liubo2002/makefun-space-game-v2/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

Starfall Cartographer is a real-time 2D space exploration game rendered on an offline HTML5 canvas with procedural WebAudio synthesis and zero external assets or build steps. Launch from Meridian Dock into a seeded 28-system galaxy, chart at least 12 star systems, scan and harvest distant worlds, recover the 3 ancient relics hidden in the farthest frontier systems, and return safely to Meridian Dock.

## Controls

- **WASD / Arrow Keys**: Thrust (cancels autopilot)
- **Shift**: Afterburner boost
- **Click in space**: Plot / engage autopilot waypoint
- **Hold E**: Scan nearby planet, harvest deposits, recover relics, or dock at a station (when slowed)
- **Space**: Fire blaster
- **M**: Toggle Star Map (click a system to plot a course; **Esc** or **M** closes)
- **1–7 (at Dock)**: Buy fuel, hull repair, or ship upgrades (**E** / **Esc** undocks)
- **P**: Pause / Resume
- **R**: Restart after mission end

## Running Locally

Serve the game locally:

```bash
node serve.ts
```

Then open `http://localhost:8080` (use `?seed=N` for custom galaxies).

Generate the competition output bundle:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

Built for [make.fun](https://make.fun/r/3dypg9cb).
