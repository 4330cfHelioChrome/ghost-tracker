# Ghost Tracker

A 3D browser manhunt prototype. You are the **Ghost**: an invisible operator in a dark cafe corner with a laptop, a coffee and a walkie-talkie. A suspect is fleeing across a Seoul-like city. He never appears on your map. You have to find him on CCTV, tag him, and steer police patrols into the arrest before he reaches a city gate.

**Play:** https://4330cfheliochrome.github.io/ghost-tracker/ (GitHub Pages, deployed from `main`)

## How to play

New here? Click **TRAINING** on the first screen (outlined until you finish it once). A colleague, Han Sol, plays the suspect on a fixed route from Gangnam E5 to E6, and ten short lessons cover the case file, the laptop, tagging, radio orders, patrol dashcams, hacking and TRACE, refreshing a fix, coffee, red lights and the arrest. A card shows what to do and why. The training has no grade or record, he does not break away, and until the last lesson you cannot run out of bandwidth or be locked out. **EXIT** on the card returns to the menu.

1. Pick a suspect and a difficulty, then press **START**.
2. Click the **laptop** (or press Space) to lean in. The laptop runs GHOST_OS. Each tool is its own app, opened from the left dock or with keys **1-6**:
   - **City Map (1)**: full-screen city map with police, cameras, stations, tips and your last fix. It never shows the suspect.
   - **CCTV (2)**: camera network minimap on the left. Click a camera to hack it. The live 3D feed fills the main view, with up to 3 more feeds as thumbnails (click one to swap it in).
   - **Patrol dashcams (V)**: the P1-P3 buttons in the CCTV app, or a click on a patrol in the City Map, put that car's dashcam on the main screen. **V** steps through them, starting with the patrol that is chasing him, or else the one you sent out last. They cost nothing, raise no TRACE and keep working while CCTV is locked, but only show what the car is facing. You can tag him on them like on any feed; a wrong tag still costs 8 bandwidth and 10 TRACE.
   - **Tagging**: find the person (or car) wearing the color from the case file and click them on the main feed. The **TARGET** swatch under the feed list shows the color and outfit to look for. Patrols then chase that fix. A wrong tag costs 8 bandwidth.
   - **Traffic (3)**: traffic map with live car density and signal heads. Click a junction to freeze its lights.
   - **Metro (4)**: schematic of subway lines A and B with live trains. Click a station to lock it.
   - **Ops (5)**: the suspect-specific counter tool.
   - **Intel (6)**: full radio log, last fix and citizen tips.
3. Use the props on the desk:
   - **Walkie-talkie** (R): arm it, then click a map node to send the nearest patrol there.
   - **Coffee** (C): +35 bandwidth per sip, 3 sips.
   - **Case file** (F): the suspect's mugshot, outfit color, escape pattern and counter tool.
4. Places in radio messages use the map grid (columns A-J, rows 1-6), for example `Gangnam E5` or `Yeouido (F3)`.
5. There is no time limit. The clock counts up and your **catch time** is the score; the fastest catch per suspect and difficulty is saved as your record and shown in the suspect list. The end screen also lists hacks, tags, wrong tags, traces and patrol orders.
   - **Test build:** escaping through a city gate is switched off (`ESCAPE_ENABLED` in `js/sim.js`). The suspect roams the city toward places that suit his style, away from patrols and from where he was last seen, and runs when a patrol gets within about 140 m.

### Reading the screen

- **No colours to learn**: the interface has one ink. An inverted block means "now" or "urgent", hatching means a cost or a low gauge, a dotted ring is a citizen tip, a long-dashed ring is a phone tap. Colour appears only where you need it: on the cameras and in the TARGET swatch.
- **Room labels** float over the laptop, coffee, radio and case file with their key, what they do and how much is left.
- **Hunt tracker**: the strip under the top bar shows the four steps **FIND > TAG > CLOSE IN > ARREST**, highlights the current one and gives one line of advice. The app to open pulses in the dock and suggested junctions get turning brackets. It only uses what you can already see. **H** turns the advice off or on (remembered in the browser).
- **Cost preview**: hover a camera, junction, station or tool to see what a click does. The BANDWIDTH and TRACE bars mark the part it would use, then the number floats up from the gauge once you spend it.
- **Digital zoom**: point at the main feed for a sharp close-up. After a correct tag, brackets lock onto him for a few seconds and the zoom follows him. A wrong tag leaves a cross where you clicked.
- **Patrol routes**: moving dashes show where each patrol is driving, with the seconds left next to its name. With the radio armed, hovering a junction shows which patrol would go and when it arrives.
- **Last fix**: rings run out from every new fix, and a growing circle shows how far he can be by now.
- **Warnings**: screen edges flash left and right in a pursuit and glow on both sides at 75+ TRACE, and a torn picture when you are traced.
- **Tools on camera**: net drones, spike strips and closed station shutters appear in the feeds.
- **Arrest and debrief**: a win cuts to a bodycam shot (click to skip). The debrief replays his real route, the patrols and your actions on the map, and a bar shows how far you were from the next grade.

### TRACE: why you cannot just watch every camera

Hacking cameras is noisy. The **TRACE** meter in the top bar goes up by 22 for each new hack (8 to refresh a feed, 10 for a wrong tag). Each open feed past the first keeps it climbing, and it cools down by 2.5/s otherwise. A new feed also needs 2 seconds to connect. At 100, city security cuts every feed, CCTV is locked for 20 s, and the suspect is tipped off: he moves faster and avoids camera junctions for 18 s.

So narrow the area first with the tools that make no trace:
- **Traffic (3)**: lights forced red also work as sensors. If he crosses (on foot) or runs the red (by car) inside the zone, you get a fix.
- **Metro (4)**: a closed station's staff report him if he comes near or turns back on the platform.
- **Patrol dashcams (V)**: look down the street through a patrol car's windscreen. Send a patrol first, then watch from it.
- **Walkie-talkie**: patrols spot him within 40 m (ROOKIE), 34 m (OPERATOR) or 28 m (GHOST); send them where you expect him.
- **Citizen tips** arrive when the trail is cold.
- **Phone taps** arrive about once a minute when the trail is cold. HQ overhears the district he is heading for (long-dashed ring on the map, 40 s). He may change plans, so it is a lead, not a fix: send a patrol ahead to wait there.
- **Clean tags pay back**: a correct new tag refunds 6 bandwidth and lowers TRACE by 8.

### Pursuit

When a pursuit starts, the CCTV app switches to the dashcam of the patrol that is on him, and back to your last view when it ends. If you open something else meanwhile, it stays. Clicks on the picture are ignored for the first 0.7 s, so the switch cannot cause a wrong tag. On that dashcam a frame marks him with his distance while he is on the street ahead; if he is off to one side or behind, a label says which way. The marker goes away as soon as the officers lose sight of him.

When a patrol spots him, a **PURSUIT** starts (flashing bar on top, pulsing ring on the map). He sprints (x1.3) and the patrol drives straight at him. Once per pursuit, as the patrol closes in, he may break away (35/50/65% by difficulty): the patrol is shaken off for 4.5 s and he ducks out of sight for 4 s. Unseen for 3 s, the pursuit is lost and you have to find him again on the cameras. Traffic zones, spike strips and nets slow him down during a chase.

### Grades

A catch is graded **S/A/B/C/D** against the suspect's par time (x1.15 on OPERATOR, x1.3 on GHOST). Each trace adds 25 s and each wrong tag 6 s to the graded time, and each medal takes 5% off. Medals: **GHOST SIGNAL** (never traced), **SHARP EYE** (no wrong tags), **AMBUSH** (he ran into a patrol that was already waiting), **HOT PURSUIT** (he broke away and you still caught him). The best grade per suspect and difficulty is shown in the suspect list.

### Tools

| App | Tool | Cost | Effect |
|---|---|---|---|
| CCTV | CCTV HACK | 15 | Opens a camera feed for 20s (+22 TRACE, 2s to connect) |
| Traffic | TRAFFIC CTRL | 20 | Lights red for 10s: holds other cars at the line, slows road traffic, sensors report him if he crosses |
| Metro | STATION LOCK | 30 | Closes a station for 18s: staff report him if he comes near |
| Ops | Counter tool | 35 | Suspect-specific, 2 charges |

### Suspects

| Suspect | Escape style | Counter |
|---|---|---|
| Kim Woojin | Alley runner, x1.5 in alleys | Drone Net |
| Lee Minjun | Hijacks shared scooters, x3 speed | Scooter Lock |
| Jung Jian | Changes look in malls, blends into crowds | Face-ID Scan |
| Choi Sungsu | Rides the subway, off every camera | Metro Scan |
| Oh Taesik | Untraceable car, fast on highways | Spike Strip |
| Park Changsu | Sewers and construction tunnels | Thermal Sat |
| Baek Doyun | Three doubles wear his white coat; only he carries a red case | Gait Scan |

**Baek Doyun's doubles** wander the blocks around him. Point at a white coat to zoom in (6x on his case) and look for the red case. Tagging a double counts as a wrong tag; he takes the coat off, and a new one turns up out of sight 25-40 s later. A patrol that passes a double stops for 5 s to check him, and about a third of the citizen tips point at a double. Gait Scan puts a light over the real one for 10 s.

Other controls: **1-6** open a laptop app, **V** patrol dashcams, **Esc** / right-click to lean back or cancel, **H** to turn hints on or off, **M** to mute, **P** to pause.

## Sound

All sound is synthesised in the browser with the **Web Audio API** (built into every modern browser), so there are no audio files and no library to install. Browsers block sound until the first click or key press; after that it starts by itself.

- **Music** follows the hunt: calm on the menu, a slow pulse while he is lost, a faster beat for 14 s after a fix, and a driving track in a pursuit.
- **Cameras have ears**: on the CCTV app you hear the street, the traffic near that camera and the sirens of nearby patrols, left or right.
- **Radio**: each speaker has a voice of their own. It is walkie-talkie mumble, not words; read the subtitles.
- **Warnings**: a heartbeat grows as TRACE passes about 75, and separate sounds mark a fix, a wrong tag, a pursuit, a lost trail and a trace.
- **Settings**: the speaker button (bottom left) opens MASTER, MUSIC and EFFECTS sliders. **M** mutes. The browser remembers them.

## Performance

Add `?perf` to the URL to show a meter (FPS, frame time, quality, draw calls and triangles), for example `https://4330cfheliochrome.github.io/ghost-tracker/?perf`.

The game picks its quality by itself: if the frame rate stays under about 42 FPS for 4 seconds while the laptop is open, it steps down from HIGH to MED to LOW (lower pixel ratio, smaller main CCTV render, less MSAA, laptop screen and main feed redrawn every 2nd or 3rd frame). Force a level with `?q=high`, `?q=med` or `?q=low` (they combine: `?perf&q=med`).

Static street props are grouped into 330 m map cells, so a CCTV camera only draws the cells in its view, and small props (bollards, AC units, rails, tables...) are skipped beyond 240 m. Cars and people far from every open feed are simulated but not drawn. Cars and people use full models near the camera and light `_Lo` models further away. Lower quality levels switch to the light models sooner and skip small props closer to the camera. A CCTV view averages about 850k triangles on HIGH and 800k on LOW.

## Project structure

```
index.html                 page, HUD overlays, import map for three.js (CDN)
js/main.js                 3D scene: loads the model, camera views, raycasting, coffee/radio/file interactions
js/sim.js                  game simulation: city graph, suspect AI, police, pedestrians, tools
js/laptop.js               GHOST_OS: multi-app laptop UI (map, CCTV, traffic, metro, ops, intel) drawn to the screen canvas
js/guide.js                the hunt tracker: which step you are in and what to try next
js/tutorial.js             the training case: Han Sol's route, the ten lessons and when each one is done
js/paths.js                walking lines that bend around street furniture
js/traffic.js              signals, car following, junction turns and zebra crossings
js/crowd.js                people giving way to each other
js/audio.js                all sound: music, ambience and effects, synthesised with the Web Audio API
js/debrief.js              end screen: map replay of the chase and the grade bar
js/city3d.js               low-poly 3D city rendered from each hacked camera (streets, crowds, cars, neon, police)
js/props.js                canvas textures for the case file paper and the walkie-talkie LCD
blender/build_bundle.py    generates every low-poly room prop with Blender's Python API (bpy)
blender/build_street.py    generates the street kit for the CCTV city (cars, taxi, bus, police car, people, lamps, traffic lights, pedestrian lights, poles, trees, metro entrances, street-food tents, guard rails, CCTV masts...)
assets/ghost_tracker_bundle.blend   the Blender object bundle (one collection per prop group)
assets/room.glb            glTF export of the bundle
assets/room.json           the same GLB as base64 inside JSON (what the web page loads)
assets/street_bundle.blend / street.glb / street.json   the street kit, same three formats
assets/favicon.svg         favicon (ghost with a CCTV lens eye); favicon-32.png and apple-touch-icon.png are PNG copies
scripts/check.mjs          headless smoke test: runs every suspect/difficulty with all tools, checks the dashcams, plays the training case at three speeds, checks the music score and effect names, validates room.json and street.json
.github/workflows/pages.yml  CI: syntax + smoke test, then deploys to GitHub Pages
```

## Run locally

The page uses ES modules, so serve it over HTTP instead of opening the file directly:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. three.js and the fonts load from CDNs, so an internet connection is needed.

## Checks and deploy (GitHub Actions)

`.github/workflows/pages.yml` runs on every push and pull request:

1. **check**: `node --check` on every script, then `npm run check` (`scripts/check.mjs`, no dependencies needed).
2. **deploy** (pushes to `main` only): copies `index.html`, `js/` and `assets/` (without the `.blend`) into `_site` and publishes it to GitHub Pages.

For this to deploy, set **Settings > Pages > Build and deployment > Source** to **GitHub Actions**. Run the check locally with:

```bash
npm run check
```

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

```bash
.venv/bin/python blender/build_street.py
```

This rewrites `assets/ghost_tracker_bundle.blend`, `assets/room.glb` and `assets/room.json`. Open the `.blend` in Blender to inspect the collections: Room, CitySkyline, Desk, Laptop, Coffee, Radio, CaseFile, Pendant.

`build_street.py` rewrites `assets/street_bundle.blend`, `assets/street.glb` and `assets/street.json`. Each prop is one collection with a root empty named `P_<Name>` (for example `P_Car_Sedan`, `P_TrafficLight`). `js/city3d.js` finds props by that name and draws every material as one instanced mesh, so thousands of cars, people and lamps cost few draw calls. Materials ending in `_Tint` (car paint, clothes, skin, hair, leaves, umbrellas) are white in Blender and get a color per instance in the browser. Props face Blender -Y (forward) and their +X side faces the road.

Interactive objects are found by name in `js/main.js` (`GRP_Laptop`, `GRP_Mug`, `GRP_Radio`, `GRP_CaseFile`, `LaptopScreen`, `RadioLCD`, `CaseFilePaper`, `Coffee`, `RadioLED`). Keep those names if you edit the script.

## Changelog

- **Suspect marker.** In a pursuit the chasing patrol's dashcam frames him, or says which side he is on.
- **Pursuit dashcam.** The chasing patrol's dashcam comes up by itself when a pursuit starts.
- **Dashcam lesson.** The training case now has ten lessons: after the radio order you look through the dashcam of the patrol you sent.
- **Patrol dashcams.** See through the windscreen of P1, P2 and P3 (V, or the buttons in the CCTV app) and tag him from there. They are free and stay on while CCTV is locked. Patrol cars now steer round corners, and a parked one faces a street.
- **Lights for people.** Every zebra crossing has a new pedestrian light on both kerbs: red man, green man, and a green bar that runs down with the walk time. The green man flashes for the last 4 seconds. They follow the same cycle people obey.
- **Cars and people share the street.** Junctions now run a 32 s signal cycle with a walk phase. Cars stop at the line, keep their distance and give way when turning; people wait at the kerb and use the zebra. Patrols do not stop for lights: they take the centre line, and people get out of their way (`js/traffic.js`).
- **People give way to each other.** Passers-by step aside before they meet instead of walking through one another, the suspect or his doubles, and stay clear of street furniture while they do (`js/crowd.js`).
- **People walk around things.** Passers-by, suspects and doubles no longer pass through pavement tables, food tents, bus stops, metro entrances, planters, signs or trees: each walking line bends around whatever stands on it (`js/paths.js`). Tables and planters no longer sit inside metro entrances.
- **Monochrome interface.** Menu, laptop, desk labels, case file, radio screen, debrief and favicon now use one ink on black, in the style of [Pulsar](https://github.com/4330cfHelioChrome/pulsar): Syne headlines, JetBrains Mono text, hairlines, and inversion for whatever matters now. The first screen is a plain two-column menu with a suspect list. Only camera pictures, the 3D room and the suspect's outfit keep their colour. Also fixed: the COFFEE label on the desk flickered.
- **Sound.** Rain on the cafe window, street and traffic noise through each camera, music that follows the hunt, radio voices, a sound for every tool and prop, and a sound panel with three sliders and a mute key (**M**). See [Sound](#sound).
- **People and cars.** Knees and elbows bend, and steps follow walking speed. Passers-by now differ in build, hair, jackets, coats, skirts, hats, masks and bags; some check a phone or hold an umbrella. New vehicles: delivery truck, van, city car and delivery rider. Wheels roll and show their alloy rims (they used to be hidden behind a black disc). Doyun's case now hangs from his hand, and street light no longer washes over shoes and tyres.
- **Buildings.** All 154 houses had their walls facing inwards, so cameras looked through the front and saw the back wall from inside. They now face the street. Shops are real rooms behind glass (shelves, counters, guests), with raised signboards, pillars and street doors for the upper floors. Houses differ in paint and window pattern, tall ones step back near the top, and concrete fins, columns and pilasters add relief. CAM-29 no longer hangs inside a house.
- **New suspect: Baek Doyun.** Body doubles in the same white coat, a red briefcase that gives him away in the zoom, the Gait Scan counter, a new `Wear_Case` model, and a CI check for the doubles. The suspect cards are now a 4-column grid and the training case is the last card.
- **Training case.** Guided lessons with a scripted suspect, a lesson card, a pointer that shows him if you do not find him, and a closing list of what changes in a real case.
- **Models and readability.** Room rebuilt with a brick wall, plank desk, sprung brass lamp, potted plant, books, headphones, phone, notebook, and a more detailed laptop, mug and radio. Smoother cars, taxis, SUVs, police cars, buses, people, trees, lamps and traffic lights, with light versions for distance. Each suspect has his own outfit parts. New hunt tracker with advice, room labels, cost previews, floating gauge numbers, digital zoom and lock-on, patrol routes with arrival times, radio order preview, pursuit and TRACE screen effects, visible drones, spike strips and shutters, bodycam arrest shot, and a debrief with map replay and grade bar. Fixed: phone-tap rings are now really green (they were drawn amber like citizen tips), the pursuit pill no longer covers TRACE, and the back button no longer covers the radio card.
- **Fun pass.** Pursuits with sprinting, breakaways and lost contact; phone taps that hint where he is heading; clean tags refund bandwidth and TRACE; S-D grades with par times and four medals; best grade on the cards; sounds for tags, pursuits, phone taps, trace warnings and the result.
- **Performance.** Cell-based culling for static props, distance culling for small props and far NPCs, lighter guard rail and wall AC models, pixel ratio capped at 1.5, automatic HIGH/MED/LOW quality, and a `?perf` meter.
- **v9: Han River.** The river is now an animated water shader with swell, rain rings and a sky sheen, plus long wobbling reflections of the bank and bridge lights that always run toward the camera watching them. Stepped concrete revetments, a riverside park with a red bike path and a walking path, park lamps, benches and trees. Bridges got girders, piers in the water and rows of rail lights. Two lit tour boats (new `CruiseBoat` prop, plus `Bench`) cruise up and down the river. Bus windows are dimmer. Cameras with no street behind them now hang at the corner instead of inside a block.
- **v8: building facades.** Sharper facade textures (1024 px) with window reveals, blinds, curtains, pot plants, glass glints, spandrel bands, brick courses, ceramic tiles and panel joints. Real geometry on the walls: floor ledges, balconies with see-through railings on villas and apartments, lit 2nd and 3rd floor signboards (academies, clinics, PC rooms), drain pipes, and set-back penthouses on taller roofs. Wall normals are checked against the block centre, so signs, rooftop billboards and blade signs never read mirrored.
- **v7: CCTV detail.** New street-kit props: Seoul metro entrances (granite walls, stairs, glass canopy, lit sign), orange pojangmacha street-food tents with warm light, convenience-store plastic tables, planters, sandwich boards, parked delivery bikes, pedestrian guard rails along the kerb, and the city's own CCTV masts (each camera can be seen from the others). Buses got window pillars, doors, a lit rear window, route number, ad panel, roof unit and mirrors; all cars got number plates. Shop fronts got striped canvas awnings. Each camera now hangs on a mast at the kerb, and lamps, trees, poles and traffic-light arms no longer stand right in front of a lens.
- **v6: playtest fixes.** Tuned from many bot games and browser playthroughs. The suspect now starts 1-2 junctions away from where he was reported, and the free camera does not always see him. Patrols are slower in alleys, and harder difficulties have slower patrols with a shorter spotting range. Radio replies run on game time (no late or doubled "Copy" messages), repeat tags on the same camera no longer spam the log, and places use grid refs instead of a vague district name. CCTV shows a TARGET swatch, the radio card moved to the bottom right so it no longer covers the main feed, the hover hint no longer shows in laptop view or over menus, the dock no longer shows METRO twice for Choi, Intel shows the real fix source, suspect cards show the best catch time, and the end screen shows play stats.
- **Favicon.** Ghost with a CCTV lens eye in the GHOST_OS palette (SVG, plus 32 px and 180 px PNGs).
- **v5: TRACE and calmer UI.** Pedestrians and cars glide between streets instead of popping in and out of feeds. Gate escapes paused for testing; the suspect roams and flees patrols. New TRACE meter and 2 s camera connect time stop the watch-every-camera strategy, and traffic lights and station locks now report sightings. Laptop and menus use a muted, flat palette with no glow.
- **v4: real streets, no time limit.** The clock counts up and the catch time is the score (best time saved per suspect and difficulty). The CCTV city was rebuilt for realism: a Blender street kit (sedans, SUVs, taxis, city buses, police cars, e-scooters, pedestrians with umbrellas and backpacks, street lamps, Korean-style traffic lights that change and turn red under TRAFFIC CTRL, utility poles with sagging wires, trees, bus stops, vending machines, trash bags, bollards, rooftop AC units, water tanks and antennas). Asphalt and paving textures, raised sidewalks with curbs, double yellow center lines, stop lines, zebra crossings, speed bumps, manholes and puddles. Buildings got six facade styles, lit shop fronts with English shop signs, vertical neon blade signs, rooftop LED billboards, wall-mounted AC units and parapets. Alleys are narrow with buildings close to the kerb, and the city edge is closed by an outer ring of buildings. Rain, headlight beams, shop light on the pavement, a light-polluted sky and wet reflections.
- **v3: GHOST_OS apps.** The laptop no longer shows everything at once: City Map, CCTV, Traffic, Metro, Ops and Intel are separate apps (dock or keys 1-6). CCTV feeds are now real 3D renders of a low-poly city (lit windows, neon, street lamps, animated pedestrians and cars, police lightbars) with lens grading. The map was redrawn with river, parks, building footprints, road casings, labels, grid and scale bar. Radio messages appear as an in-OS notification. GitHub Actions workflow for checks and Pages deploy.
- **GitHub Pages.** `.nojekyll` keeps files as-is.

- **v2: 3D safehouse.** Low-poly cafe corner built with bpy. Laptop OS rendered on the 3D screen. Suspect removed from the map: CCTV feeds with crowds and manual tagging. Walkie-talkie dispatch, coffee bandwidth refills, case file prop, radio chatter and citizen tips. Slower, longer chase (3:00).
- **v1: 2D prototype.** Neon map with direct suspect visibility inside CCTV circles.
