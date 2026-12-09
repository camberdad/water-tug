# Water Tug

**Work the harbour.** A browser game about tugboats, forked from Water Wars and built on
[Tidewater](https://github.com/dgreenheck/tidewater) (MIT, © DRG Software Solutions LLC). It keeps Tidewater's
island, ocean, sky and boats, and Water Wars' harbour, boats, upgrades and multiplayer. The guns are gone: you tow
barges, rescue boats that have broken down, pilot ships into their berths and bring dead freighters in from the
Deep Water, on towlines with real physics. Every job builds your reputation; your rank opens bigger tugs, and a
bigger tug opens bigger work.

The plan, the map of what was kept and changed, and the roadmap are in [docs/WATER_TUG_PLAN.md](docs/WATER_TUG_PLAN.md).

## Play

Double-click **`Play Water Tug.bat`**, or run:

```sh
npm install
npm run dev      # then open http://127.0.0.1:5190
```

You need a browser with WebGPU (recent Chrome or Edge). The first load compiles shaders and can take a minute.

## How to play

- **Start.** Choose a captain name on the start screen, then **Click to set sail**, or **🌐 Multiplayer** to share
  the open sea with other Water Tug players (peer-to-peer through public Nostr relays and WebRTC: no game
  server, and its own room, apart from Water Wars).
- **Take the helm.** Board your boat at the pier and press `E` at the wheel. `W A S D` for throttle and rudder.
- **Take a job.** Press `U` at harbour services (aboard alongside the pier or at any sea station, or on foot at the
  harbour office kiosk on the pier, the orange **U** on the minimap, or beside your tug):
  the **Jobs** tab has one offer of each kind and at least three your tug can do (those first), with new ones every
  5 minutes and after each job. Each job is rated for a tug: an offer your tug is too small for says which one it
  needs. A new captain's board opens with a short deck-barge haul, a good first job.
  - **The pay** is by the minute a clean run takes (out to her, making fast, the tow, laying her in the berth),
    at a rate for the job's grade: about $700 a minute for a skiff's work, $1,150 for a Coastal Utility's, $1,700
    for a Heavy Azimuth's and $2,100 for the Ocean Salvage tug's. A heavy tow, a long way or a hard job (aground,
    sinking, inbound to the deepwater berth) pays more. The clock gives you half as long again as a clean run.
  - **Barge hauling:** a moored barge from the barge berth or a sea station to another. Container barges pay more
    and need a Coastal Utility. **Long hauls** run a container barge out to Midway, on the Open Sea (a Heavy
    Azimuth), and the furthest to Southern Cross, Eastmost and Westmost, across the Deep Water (the Ocean Salvage
    tug).
  - **Rescue and salvage:** a boat adrift, aground on a shoal in the Coastal Waters (pull her off first) or leaking
    (she founders on a timer), out on the water. Bring her to the pier berth. The clock starts when you take it. Those on the Open Sea need a
    Coastal Utility, those in the Deep Water a Heavy Azimuth.
  - **Harbour piloting** (a Heavy Azimuth): bring a freighter from the outer anchorage into the deepwater berth
    between the dolphins, or take one out.
  - **Ocean salvage** (an Ocean Salvage tug): a dead freighter 1.5 to 2 km out in the Deep Water, drifting or
    sinking. Bring her in to the outer anchorage. Take up the strain gently and give her a long line for the swell.
- **Find her.** The job card (top left) says where she is and how far. An on-screen marker points to her
  (yellow) and then to where she's going (green); on the minimap she blinks yellow and the destination is green.
  Where the straight line runs across the island, the marker leads round it **by sea**, turning point by turning
  point, and the job is paid and timed by that way round.
- **Towing.** Bring your stern within 16 m of one of her bitts (bow or stern; barges and ships have side bitts
  too), slow to her speed, and press **`G`** to make the towline fast. Moorings are cast off. Then:
  - **Hold `Q`** to heave in on the winch. It slows under load and stalls past half the line's breaking load.
  - **Hold `Z`** to pay out (6 to 60 m of line).
  - **`G`** with nothing in reach casts off.
- **The bow line: push-pull.** Nose your bow within 8 m of a bitt and press `G` for a short bow line (2 to 15 m).
  You can have both lines on one vessel: on her side by the bow line, the towline to another bitt. Ahead pushes
  her (your bow is fendered), astern pulls her. With both out, `Q` / `Z` work the towline and the bow line takes
  in its own slack.
- **Deliver her.** Bring her inside the destination's yellow buoys, all of her, and (at a berth) lined up with it.
  Under about 1.6 knots the **dock hands take her lines** (at the outer anchorage she lets go her anchor), which
  stops her; 4 seconds still and you're paid.
  - Every knock she takes comes off the pay (1% of her integrity costs 2.5%), and so does lateness (20% a minute,
    never below 40%).
  - Reputation rises with each job (less if she's battered or late).
  - **Failing costs.** Give a job up and you pay the owner 15% of its pay and lose half its reputation; lose her
    (she founders) and it's 25% and all of it.
- **The line is a real hawser.** It stretches and hangs slack, and the HUD shows its strain against its breaking
  load.
  - **Take up the strain gently.** A slack line snatched taut at speed takes a shock, and past its breaking load it
    **parts**: the ends whip back and the tow is adrift again.
  - A heavy barge takes your whole pull to get going and carries her way when you stop. She will run you down if
    you stop dead in front of her.
  - A short line is stiff; a long one is springy and forgiving.
- **Knocks.** Hull-on-hull contact past a gentle bump (a firmer one on your fendered bow) dents your tug and the
  vessel, and so do the dock and the seabed. A holed vessel leaks, founders and sinks. Your tug's pumps patch
  her up after a while without a knock. Repairs are a harbour service (`U`, $25 a hull point). If your tug's hull
  runs out, the yard tows her in for a flat fee: $2,000 for a skiff, up to $15,000 for the Ocean Salvage tug.
- **Diesel** costs money: about a tenth of a job's pay, in a tug sized for the job. Mind the gauge and fill up at
  harbour services. A bigger tug burns more (a big tug on a small job eats much of the pay), and her bigger hull
  has more points to repair.
- **On the side:** fishing from the beach, the pier or the boat (`R`), stern rods, the trawl net (not while
  towing) and treasure diving on the sunken wrecks are still here from Water Wars. They pay far less than they
  did there (the best fish sells for about $7,000): the money is in the towing.
- **Your career.** Reputation is your experience. It sets your rank: Deckhand, Mate (20), Skipper (110), Tug
  Master (250), Harbour Pilot (425), Salvage Master (700). A job pays about 0.6 reputation a clean minute, more
  for a hard one. The first four ranks open the tugs; Harbour Pilot and Salvage Master open the best refits. A
  promotion is announced when you deliver, and the harbour services' **Career** tab shows your rank, the bar to
  the next, what it opens and your jobs by kind. Played well, the top rank is about 16 hours away.
- **The Shipyard** (harbour services, `U`). Four tugs, each opened by a rank and then bought:

  | Tug | Price | Rank | Bollard pull | Rated for |
  |---|---|---|---|---|
  | Harbor Skiff | yours at the start | Deckhand | 2.7 t | deck barges, Coastal Waters rescues |
  | Coastal Utility | $40,000 | Mate | 6.1 t | container barges, Open Sea rescues |
  | Heavy Azimuth | $150,000 | Skipper | 13 t | harbour piloting, long hauls to Midway, Deep Water rescues |
  | Ocean Salvage | $400,000 | Tug Master | 24 t | ocean salvage, far hauls |

  A bigger tug is heavier and slower to turn, and burns more diesel. The Heavy Azimuth has a **Z-drive**: the
  wheel swings her propeller, so with some throttle she turns nearly on the spot, ahead or astern, and backs nearly as
  hard as she pulls.
- **Refit** (harbour services, `U`): each tug's own upgrades. The best two levels of each need a Harbour Pilot
  and a Salvage Master.
  - **Engine power:** more bollard pull and a faster prop.
  - **Winch cable:** a stronger towline (up to 3.2 times the breaking load). Fit it before a bigger engine.
  - **Hull armour:** more hull points.
  - **Fuel capacity:** a bigger tank.
  - **Damage control:** from a bilge pump to a self-sealing hull, she patches her own dents at sea, faster at
    each level.

| Key | Action |
|---|---|
| W A S D | Move / throttle and rudder at the helm |
| Mouse | Look (click to capture the mouse) |
| E | Board, take or leave the helm, talk to Joe and Marta |
| G | Make the towline (stern) or bow line (bow) fast to a bitt in reach · with nothing in reach, cast off |
| hold Q | Heave in on the winch (the towline, or the bow line when it's the only one) |
| hold Z | Pay out |
| U | Harbour services and the job board (alongside the pier, at the dock kiosk or at a sea station) |
| V | Boat camera, 1st / 3rd person |
| R | Fishing rod |
| B | Grab a bent stern rod (rod holder upgrade) |
| I / Tab | Cooler and fish log |
| K | High scores |
| Esc | The menu: resume, settings, the home dock, the title screen, audio |
| F1 | All controls and the guide |

## High scores

**Water Tug runs the board offline for now** (scores stay on this device): `LEADERBOARD_CONFIG.DATABASE_URL` in
`src/game/HighScores.js` is empty, so it never writes to Water Wars' board. Give it a Realtime Database of its own
to go online. Online, it is a shared, live high-score board in a [Firebase](https://firebase.google.com) project: its
Realtime Database holds one row per captain (`/scores/<captain>`), read and written straight from the page
over Firebase's REST API (no SDK). Captains are ranked by **lifetime earnings** (spending doesn't
lower it), with their fish caught, the furthest
danger tier they reached, their boat and their total time at sea. While you play, your row syncs about every
10 seconds and is marked active, so the board shows who is at sea right now (green rows). Open it with the
**High Scores** button on the start screen or **K** in game; it refreshes every 15 seconds while open. If the
database can't be reached the board shows this device's scores. The database URL is at the top of
`src/game/HighScores.js`. Its security rules are in `firebase/database.rules.json` (paste them into the
Firebase console: Realtime Database > Rules): anyone may read the board and write a row, but every field is
checked (types, lengths, ranges, no extra fields), rows can't be deleted, and a captain's earnings and time at
sea can never go down. (Until 1.22 the board was a [jsonbin.io](https://jsonbin.io) bin.)

## Live updates

The game keeps itself up to date. Every build publishes `version.json`; the game checks it at start-up, every
30 seconds and when you come back to the tab. On the loading or home screen a new release installs itself (an
"Updating Water Tug" card, then a reload into the new version); while you play, a notice asks you to return
to the home screen, with a button that saves your progress and installs it. The version is in `package.json`.

## What's new on top of Tidewater

| File | What it does |
|---|---|
| `src/game/tug/TowPhysics.js` | Towing physics, pure: `TowlineModel` (an elastic, damped hawser that goes slack, stalls the winch and parts past its breaking load) and `Hull2D` (a towed hull: resistance, lateral strips, the Munk moment, added mass, wind, moorings, grounding) |
| `src/game/tug/Towing.js` | The towing game: the jobs' vessels, the towline and bow line coupled into the tug's 120 Hz substeps, hull contacts and knock damage (the fendered bow), hitching (`G`), the winch (`Q` / `Z`), the snap |
| `src/game/tug/Jobs.js` | The jobs, pure: dock zones, the delivery test, pay by the clean minute and the grade, reputation, the clock, failure costs, the seeded offers, the tug tier each job needs |
| `src/game/tug/Career.js` | The career, pure: the ranks, your rank for a reputation, which tugs the shipyard will sell you, which refits a rank opens |
| `src/game/tug/JobBoard.js` | The job board (`game.jobs`): offers, the active job and its vessel, the hold timer, the job card, the waypoint, zone buoys and the deepwater berth's dolphins |
| `src/game/tug/Vessel.js`, `VesselTypes.js` | The vessels: barges (procedural), the freighter and the disabled boats (repainted boat models), their wave pose, integrity, leaking and sinking |
| `src/game/tug/Towline.js` | The rope as drawn: hanging, taut, and whipping back when it parts |
| `src/game/tug/TugOps.js` | The tug and the harbour (`game.ops`): the boat in use, the tow post, hull integrity, harbour services, the danger tiers |
| `src/game/tug/TugHUD.js` | Line strain, line out, speed made good, the tow's integrity, vessel labels and minimap dots |
| `src/game/tug/HullContact.js` | Hull outlines and the overlap test the contacts use |
| `src/fx/MarineFX.js`, `src/audio/ImpactSFX.js` | Splashes, smoke, sparks; synthesised knocks, winch and line sounds |
| `src/game/Diving.js` | Treasure diving: the sunken wrecks, their chests and loot, treasure maps, air, the sharks |
| `src/game/Trawl.js`, `SternRods.js` | The trawl net and the stern rod holders |
| `src/game/PauseMenu.js`, `src/audio/AudioSettings.js` | The Escape menu and the player's sound settings |
| `src/game/BoatCatalog.js`, `Boats.js` | The four tug tiers (pull, line, mass, turning, the Z-drive, model fitting) and their loader |
| `src/game/DangerZones.js`, `Harbours.js` | The distance tiers and their buoys; safe zones and the eight sea stations |
| `src/game/FishTable.js`, `Bites.js` | The species, rarity tiers, values and bite odds |
| `tools/routes/sea-routes.mjs` | The ways by water between the dock zones, measured on the terrain: the distances hauls are paid by and the turning points the marker leads through (`SEA_ROUTES`, `SEA_LANES` in `Jobs.js`) |
| `src/game/HighScores.js`, `firebase/database.rules.json` | The high-score board (offline until `LEADERBOARD_CONFIG.DATABASE_URL` is set) and its database rules |
| `src/game/Multiplayer.js` | Open-world multiplayer: joining, sending your boat, drawing other players |
| `src/game/Gear.js`, `GameState.js`, `GameHUD.js` | Upgrade tracks by category (the Refit), the save (with the career: reputation and jobs), the tabbed harbour services (Jobs, Services, Shipyard, Refit, Career) |
| `tools/boats/convert.mjs` | Converts the boat models (OBJ/FBX) into `public/models/boats/` |

The rest (rendering engine, ocean, sky, world, audio, fishing) is Tidewater's. See below and `CREDITS.md`.

---

# Tidewater (upstream)

An island fishing game for the browser. Cast from the pier, the beach or your own boat, fight the fish,
sell your catch to Joe at the fish stand, and spend it on better gear at Marta's chandlery. Around it is a
real-time tropical island and ocean: swim the reef, drive the boat out to deep water, and watch a humpback
breach. It runs directly on WebGPU and WGSL with its own small rendering engine, no framework.

**Play it:** https://dgreenheck.github.io/tidewater/

![Fishing off the pier at golden hour](docs/screenshot.jpg)

![The beach in the late afternoon](docs/screenshot-beach.jpg)

## Phones and tablets

On a phone or tablet the game switches itself into **mobile mode**: on-screen touch controls, a HUD laid out
for small screens (inside the notch and home-bar safe areas) and a lighter graphics profile. Desktop play is
unchanged.

| Touch | Does |
|---|---|
| Left half of the screen | A joystick where your thumb lands: walk, swim, throttle and steer. Push to the rim to run / boost |
| Right half | Drag to look and aim |
| **Cast** / **Heave** (big, red) | The left mouse button, held: cast and reel. Aboard with a towline on (and the rod away) it is **Heave** (`Q`, the winch) |
| **Reel** / **Pay out** | The right mouse button, held: reel in. With a towline on it is **Pay out** (`Z`) |
| **Use** | E: board, take the helm, talk, open chests |
| **▲ / ▼** | Space / C, held: jump or swim up, crouch or dive |
| **☰** | The menu (resume, settings, audio, the home dock) |
| **⋯** | More: **towline** (`G`), cooler, harbour services, trawl net, stern rod, rod, camera, right the boat, high scores, light, and **Controls**: the help sheet, in its touch version on a phone (F1 on a computer shows the keys) |
| The prompt | Tap the "E  Board boat" style prompt at the bottom to press its key |

How it decides: a finger as the main pointer (`pointer: coarse`, no hover), or touch points on a phone-sized
screen without a mouse, means mobile; then the input you actually use wins, so a touch-screen laptop switches
to touch controls when you touch the screen and back when you use the mouse or keyboard. To force one, pick
**Auto / Mobile / Desktop** in Settings > Performance > Device (kept in the browser), or add `?mode=mobile`,
`?mode=desktop` or `?mode=auto` to the URL.

**Full screen.** On Android and iPad the game goes full screen (and turns sideways) when you tap **Tap to set
sail**, and the **⛶** button in the touch controls toggles it. iPhone Safari only lets videos go full screen, so on
an iPhone the game plays in the browser (no ⛶ button there). The loading and start screens fit a phone held
sideways under the browser's bar, and the game fills the screen when the phone turns. (`src/core/Fullscreen.js`)

The mobile graphics profile (`src/core/GraphicsProfile.js`) renders at 60% internal resolution (the temporal
upscaler rebuilds the output), with 1024 instead of 2048 shadow maps, a coarser ocean mesh, a half-resolution
refraction pass, and no water reflections, sun shafts or motion blur. Image textures load at 512 px at most (the whale's 4096 maps, the scanned debris, the stalls,
the characters): a phone's browser gives a page far less GPU memory, and at full size the game ran out on an
iPhone while loading (about 650 MB on a phone instead of 900 MB). The output is capped at one pixel per CSS
pixel on high-density screens, as on desktop. Switching mode while playing changes the live settings at once;
the shadow maps and the ocean mesh follow on the next load. If the browser has no WebGPU the loading screen
says which browsers do, and if the phone takes the GPU back (often after switching apps) the game offers a
reload instead of freezing (your progress is saved).

## Requirements

- A browser with WebGPU: a recent Chrome, Edge or Safari (on phones: Chrome on Android 12 or newer, Safari
  on iOS / iPadOS 26).
- A capable GPU. It targets 60 fps at 2560×1267 on an Apple M5 Pro, and dynamic resolution scales
  the render down on slower machines.
- The first load compiles several hundred shaders, which can take a minute or more. Later visits are
  faster because the browser caches them.

## Features

**Fishing**
- A spinning rod and reel that cast, reel and bend under load, with the bail, rotor and crank animated.
- Bites that depend on the water (shallows, pier, reef, bay, deep water), depth and time of day, across
  18 Caribbean species.
- A line-tension fight: keep the tension in the green band, ease off when the fish runs.
- A full-screen catch card with the fish's length and weight, a fish log with records, and a cooler.
- Joe's fish stand buys your catch; Marta's chandlery sells line, reels, rods, a bigger hold, fuel, a rebuilt
  engine, a fish finder and deck floodlights for night fishing.
- Walk the deck and the wheelhouse while the boat drifts; the boat burns fuel.
- A first-play guide, contextual tips and a minimap. Progress is saved in the browser.

**Ocean**
- Four-cascade FFT ocean (Tessendorf spectra) with foam, whitecaps, wind streaks and swell.
- Depth-aware breaking waves with peeling shoulders, whitewater, spray and foam lace.
- A shallow-water simulation for swash running up and down the sand.
- Boat wake and bow spray, and a whale wake.
- Caustics on the seabed and in the water, with light shafts.
- A split underwater/above-water view at the waterline, with water droplets on the lens after surfacing.
- Refraction of the seabed through the surface, including behind the pier and boats.

**Sky**
- Physically based atmosphere (Hillaire 2020) with a sun, moon and stars.
- Volumetric cumulus and wispy cirrus with cloud shadows on the land.
- Aerial perspective and sea haze.
- God rays, and a lens flare with occlusion.

**World**
- An island with a beach, hills, headlands and rocks.
- A fishing village, a pier, and the vendors' stalls built from Poly Haven scans.
- Realistic vendor characters (Microsoft Rocketbox) with skinned animation.
- A coral reef with fish.
- Palms, bananas, monstera, elephant ear, heliconia, bird of paradise, broadleaf trees, shrubs and dune
  grass, with impostors and dithered LOD fades.
- Beach debris.
- Birds, crabs and marine snow.
- A humpback whale with an escort of fish, blows, fluke dives and breaches.

**Lighting and post**
- Cascaded shadows with contact-hardening penumbrae, and screen-space contact shadows.
- Ground bounce light.
- GTAO ambient occlusion.
- Temporal upscaling and sharpening.
- Bloom, auto exposure and motion blur.
- Night lighting from lanterns, windows and the boat, plus a flashlight that also works underwater.

**Audio**
- Positional audio from real CC0 field recordings: surf timed to each breaking wave, wind, birds, the boat
  engine, footsteps by surface, underwater ambience, whale song, and the rod and reel (casts, the bail,
  reeling, the drag, line snaps, splashes).

## Controls

| Key | Action |
|---|---|
| W A S D | Move |
| Mouse | Look (click to capture the mouse, Esc to release) |
| Shift | Sprint / boat boost |
| Space | Jump / swim up |
| C | Crouch / dive (swimming: down to the wrecks) |
| E | Interact: board the boat, take or leave the helm, step ashore, trade with the fish buyer or the chandlery |
| V | Boat camera at the helm (1st / 3rd person) |
| R | Take out / put away the fishing rod |
| Left mouse | Hold to wind up, release to cast · strike when a fish takes the bait · hold to reel |
| Right mouse | Reel an empty line in |
| I or Tab | Cooler / fish hold and the fish log |
| F | Free camera |
| L | Flashlight |
| T | Pause time |
| M | Mute (also in the Audio tab of the Esc menu) |
| H | Settings panel |
| P | Photo mode |
| F1 or ? | All controls |

### Fishing

Walk the deck of the boat while it drifts, or fish from the pier and the beach. Cast, wait for the bobber
to dip and strike when it's pulled under, then play the fish: keep the line tension in the green band,
ease off when it runs. Different water holds different fish (the shallows, the pier, the reef, the bay and
deep water offshore), and some bite best at dawn, dusk or night. Sell your catch to Joe at the fish stand
on the beach by the pier, and spend it at Marta's chandlery by the boathouse: stronger line, a faster reel,
a longer rod, a bigger fish hold, a larger fuel tank, a rebuilt engine, a fish finder and deck floodlights for
night fishing. The boat burns diesel at the helm; fill up at the chandlery. Progress is saved in the browser.

The settings panel (H) exposes the sea state, time of day, sun azimuth, clouds, haze, post-processing and
more.

## URL options

Add these to the URL, for example `?fly&noAudio`:

| Option | Effect |
|---|---|
| `fly` | Start in the free camera |
| `noAudio` | Disable sound |
| `noClouds` | Skip the volumetric clouds |
| `noHaze` | Skip the haze and sun shafts |
| `noCaustics` | Skip caustics |
| `noVeg` | Skip vegetation |
| `noSim` | Skip the swash (shallow-water) simulation |
| `mode=mobile` / `mode=desktop` / `mode=auto` | Force mobile mode (touch controls, the small-screen HUD, the lighter graphics) or desktop mode, or go back to choosing by itself (kept in the browser) |

## Running locally

```sh
npm install
npm run dev      # http://127.0.0.1:5189
npm run build    # static build in dist/
```

Every push to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Project layout

| Folder | Contents |
|---|---|
| `src/game/` | The fishing game: rod, bites, the fight, catch card, cooler and log, vendors and stalls, guide, minimap, HUD |
| `src/engine/` | The rendering engine: math, scene graph and geometry, GPU resources, WGSL shader composition, materials, lighting and shadows |
| `src/ocean/` | FFT ocean, water surface and material, shore waves, breakers, swash, wake, caustics, underwater lighting |
| `src/sky/` | Atmosphere, clouds, sky and environment |
| `src/world/` | Terrain, village, pier, reef, fish, vegetation, rocks, debris, wildlife, whale, boat |
| `src/post/` | Post chain: AO, underwater composite, haze, TAAU, motion blur, bloom, lens flare, droplets |
| `src/materials/` | Shared lighting: shadow filtering, bounce light, contact shadows, local lights, LOD fades |
| `src/player/` | Walking, swimming, the boat and the free camera |
| `src/audio/` | The sample-based soundscape |
| `src/ui/` | Settings panel, loading screen and HUD; `TouchControls.js` and `mobile.css`: the touch controls and the small-screen HUD |
| `src/core/DeviceMode.js`, `GraphicsProfile.js`, `Fullscreen.js` | Mobile or desktop: detection, live switching and the override; the two graphics profiles; full screen (the Fullscreen API) |
| `tools/` | Scripts that fetch and convert the characters, stall props and fishing sounds |
| `test/` | Headless engine smoke test and game-logic tests (`npm test`), and HUD / loader dev pages |

## Credits and license

The code is released under the MIT license; see [LICENSE](LICENSE). Third-party assets (CC0 audio from
Freesound, CC0 scans from Poly Haven, MIT characters from Microsoft Rocketbox, OFL / Apache fonts) and
technique references are listed in [CREDITS.md](CREDITS.md).

The **Superyacht** boat model is a third-party model licensed from CGTrader under its Royalty Free licence. It is
**not** covered by the MIT licence: it ships only sealed (`public/models/boats/superyacht.dat`, opened in memory by
`src/game/ModelKey.js`) and may not be extracted, reused or redistributed.
