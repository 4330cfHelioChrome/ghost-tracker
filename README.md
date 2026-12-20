# Ghost Tracker

A 3D browser manhunt prototype. You are the **Ghost**: an invisible operator in a dark cafe corner with a laptop, a coffee and a walkie-talkie. A suspect is fleeing across a Seoul-like city. He never appears on your map. You have to find him on CCTV, tag him, and steer police patrols into the arrest before he reaches a city gate.

**Play:** https://4330cfheliochrome.github.io/ghost-tracker/ (GitHub Pages, deployed from `main`)

## How to play

1. Pick a suspect and a difficulty, then press **START OPERATION**.
2. Click the **laptop** (or press Space) to lean in. The laptop runs GHOST_OS:
   - **City grid map**: shows police, cameras, stations and your last fix. It never shows the suspect.
   - **CCTV feeds** (up to 4): hack a camera node and you see the street it watches.
   - **Tagging**: find the person (or car) wearing the color from the case file and click them on a feed. Patrols then chase that fix. A wrong tag costs 8 bandwidth.
3. Use the props on the desk:
   - **Walkie-talkie** (R): arm it, then click a map node to send the nearest patrol there.
   - **Coffee** (C): +35 bandwidth per sip, 3 sips.
   - **Case file** (F): the suspect's mugshot, outfit color, escape pattern and counter tool.
4. You win when a patrol reaches the suspect. You lose if he exits through a gate or time (3:00) runs out.

### Tools (laptop, keys 1-4)

| Key | Tool | Cost | Effect |
|---|---|---|---|
| 1 | CCTV HACK | 15 | Opens a camera feed for 15s |
| 2 | TRAFFIC CTRL | 20 | Freezes lights: roads and highways slowed for 10s |
| 3 | STATION LOCK | 30 | Closes a subway station for 18s |
| 4 | Counter tool | 35 | Suspect-specific, 2 charges |

### Suspects

| Suspect | Escape style | Counter |
|---|---|---|
| Kim Woojin | Alley runner, x1.5 in alleys | Drone Net |
| Lee Minjun | Hijacks shared scooters, x3 speed | Scooter Lock |
| Jung Jian | Changes look in malls, blends into crowds | Face-ID Scan |
| Choi Sungsu | Rides the subway, off every camera | Metro Scan |
| Oh Taesik | Untraceable car, fast on highways | Spike Strip |
| Park Changsu | Sewers and construction tunnels | Thermal Sat |

Other controls: **Esc** / right-click to lean back or cancel, **P** to pause.

## Project structure

```
index.html                 page, HUD overlays, import map for three.js (CDN)
js/main.js                 3D scene: loads the model, camera views, raycasting, coffee/radio/file interactions
js/sim.js                  game simulation: city graph, suspect AI, police, pedestrians, tools
js/laptop.js               GHOST_OS laptop UI drawn to a canvas used as the 3D screen texture, CCTV feed renderer
js/props.js                canvas textures for the case file paper and the walkie-talkie LCD
blender/build_bundle.py    generates every low-poly prop with Blender's Python API (bpy)
assets/ghost_tracker_bundle.blend   the Blender object bundle (one collection per prop group)
assets/room.glb            glTF export of the bundle
assets/room.json           the same GLB as base64 inside JSON (what the web page loads)
```

## Run locally

The page uses ES modules, so serve it over HTTP instead of opening the file directly:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. three.js and the fonts load from CDNs, so an internet connection is needed.

## Regenerate the 3D models

The models are built by a script, not by hand. It needs Blender's Python module (`bpy`), which matches a specific Python version (bpy 5.3.1 uses Python 3.13):

```bash
python3 -m venv .venv
```

```bash
.venv/bin/pip install bpy==5.3.1
```

```bash
.venv/bin/python blender/build_bundle.py
```

This rewrites `assets/ghost_tracker_bundle.blend`, `assets/room.glb` and `assets/room.json`. Open the `.blend` in Blender to inspect the collections: Room, CitySkyline, Desk, Laptop, Coffee, Radio, CaseFile, Pendant.

Interactive objects are found by name in `js/main.js` (`GRP_Laptop`, `GRP_Mug`, `GRP_Radio`, `GRP_CaseFile`, `LaptopScreen`, `RadioLCD`, `CaseFilePaper`, `Coffee`, `RadioLED`). Keep those names if you edit the script.

## Changelog

- **GitHub Pages.** Served from the `main` branch root; `.nojekyll` keeps files as-is.

- **v2: 3D safehouse.** Low-poly cafe corner built with bpy. Laptop OS rendered on the 3D screen. Suspect removed from the map: CCTV feeds with crowds and manual tagging. Walkie-talkie dispatch, coffee bandwidth refills, case file prop, radio chatter and citizen tips. Slower, longer chase (3:00).
- **v1: 2D prototype.** Neon map with direct suspect visibility inside CCTV circles.
