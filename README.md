# G1593: Gondola Theodolite

**Cable-Sheave Laser Viaduct Engineering & Crosswind Strategy**

G1593: Gondola Theodolite is a 10-level HTML5 Canvas engineering puzzle-strategy game set across an alpine aerial tramway corridor. Players operate cable-suspended optical theodolites, rotate 45° mirror relays, time locks against crosswind gusts, and route laser viaducts around moving mountain gondolas to energize target pylon receivers.

---

## Key Features

- **10-Sector Alpine Campaign (`LevelManager`)**: Escalating mountain viaduct puzzles across 10 sectors with star ratings (★–★★★), persistent local save (`localStorage`), and a Grand Finale Victory screen.
- **Ray-Traced Laser Solver (`LaserSystem` & `LaserBeam`)**: Real-time beam propagation, 45° mirror reflections, gondola occlusion, and target receiver locking.
- **Crosswind & Catenary Sway Physics (`WindSystem`, `CableSystem`, `Theodolite`)**: Dynamic wind gusts sway suspended cables and shift theodolite sight angles; players must lock alignments during calm windows or compensate for sway.
- **45° Relay Mirrors & Switches (`MirrorPanel`, `MirrorSwitch`)**: Clickable switches and keyboard shortcuts rotate linked mirror panels in 45° increments.
- **Moving Aerial Gondolas (`Gondola`)**: Moving cable cars traverse tramway spans and block beams if not routed around or timed properly.
- **Interactive Tutorial & Telemetry HUD (`HUD`)**: Multi-tab Field Surveyor Manual with a live `<canvas>` demo, real-time sight angle/sway readouts, crosswind compass, cable stability bar, and viaduct progress meters.
- **Audio Engine (`AudioManager`)**: Hybrid Web Audio synthesizer (ambient mountain wind + harmonic bed) paired with `.wav` sound effects for clicks, switches, mirror rotations, target locks, level completion, and game over.

---

## Controls

| Action | Input |
| :--- | :--- |
| **Aim Theodolite** | Mouse drag on canvas, `↑` / `↓`, `←` / `→`, or `A` / `D` |
| **Fine Micro-Adjustment** | HUD `-5°`, `-0.5°`, `+0.5°`, `+5°` buttons |
| **Rotate Linked Mirror (+45°)** | Click mirror switch or press `E` |
| **Lock Viaduct Alignment** | `SPACE` or click **LOCK VIADUCT** |
| **Restart Level** | `R` or HUD Restart button |
| **Pause / Resume** | `P` or HUD Pause button |
| **Return to Menu** | `ESC` (from pause overlay) |

---

## Project Structure

```text
gondola-theodolite/
├── index.html                      # App shell, menus, tutorial, settings, HUD, and outcome overlays
├── style.css                       # Glassmorphic alpine UI theme, HUD layout, and modal styling
├── script.js                       # Game engine: math, AudioManager, physics, ray-tracing, levels, HUD
├── README.md                       # Project documentation
└── assets/
    ├── backgrounds/
    │   └── alpine-peaks.svg        # Layered alpine mountain backdrop
    ├── images/
    │   └── logo-emblem.svg         # Project G1593 surveyor emblem
    ├── sounds/
    │   ├── click.wav               # UI click feedback
    │   ├── switch.wav              # Relay switch toggle
    │   ├── mirror_rotate.wav       # 45° mirror servo rotation
    │   ├── target_lock.wav         # Receiver target lock chime
    │   ├── level_complete.wav      # Sector completion fanfare
    │   └── game_over.wav           # Alignment failure alert
    └── sprites/
        ├── gondola.svg             # Aerial tramway gondola sprite
        ├── mirror-panel.svg        # 45° optical mirror relay sprite
        └── theodolite.svg          # Cable-suspended theodolite sprite
```

---

## Running Locally

No build step or external dependencies are required—the game runs directly in any modern browser:

1. Clone the repository:
   ```bash
   git clone https://github.com/Mukesh1500/G1593-Gondola-Theodolite.git
   cd G1593-Gondola-Theodolite
   ```
2. Open `index.html` in a browser, or serve the folder with any static HTTP server (e.g., `npx serve .` or `python -m http.server 8080`).
