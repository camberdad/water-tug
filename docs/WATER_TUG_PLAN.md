# Water Tug: the fork plan

Water Tug is a fork of **Water Wars** (itself built on Tidewater). It keeps the engine, the sea and the harbour,
takes out every gun, and makes the game about **working boats**: towing barges, rescuing broken-down vessels,
and piloting ships through the harbour.

The work runs in three phases. Each one ships playable, with `npm test` green.

| Phase | Scope | State |
|---|---|---|
| 1 | Analysis, the asset map, the towline physics, hitching and unhitching | **done** |
| 2 | Jobs (barge hauling, rescue and salvage, harbour piloting), dock zones, waypoints on the minimap, collision penalties | **done** |
| 3 | Career: the money and reputation loop, the shipyard, four tug tiers, upgrades | **done** |

---

## 1. What was kept, changed and removed

### Kept as is (the engine)

| Area | Files |
|---|---|
| WebGPU renderer, materials, shadows, post | `src/engine/**`, `src/materials/**` |
| Ocean: FFT waves, foam, spray, GPU water-height queries | `src/ocean/**` |
| Sky, weather, time of day | `src/sky/**`, `src/game/Weather.js` |
| Island, terrain, harbour props, pier and dock colliders | `src/world/**` |
| Boat physics (120 Hz substeps, buoyancy from the wave queries, rudder and propeller, grounding) | `src/player/BoatController.js` |
| Camera, input, touch controls, audio engine and soundscape | `src/player/**`, `src/ui/**`, `src/audio/**` |
| Boat models and the boat catalogue | `public/models/boats/**`, `src/game/BoatCatalog.js`, `src/game/Boats.js` |
| UI styling (glass cards, tokens), loader, pause menu, guide, help sheet | `src/ui/**`, `src/game/PauseMenu.js`, `src/game/Guide.js` |
| Fishing, stern rods, the trawl net, treasure diving (side activities for now) | `src/game/FishingRod.js`, `SternRods.js`, `Trawl.js`, `Diving.js` |

One change to `BoatController`: a `preStep( h )` hook and an `ext` list of outside forces, so the towline and the
vessels step inside the tug's own 120 Hz substeps.

### Changed (Water Wars → Water Tug)

| Water Wars | Water Tug | What changed |
|---|---|---|
| `combat/Combat.js` | `tug/TugOps.js` (`game.ops`) | Guns, plunder, the wanted level, ramming and the respawn-on-death loop are gone. It keeps the boat in use (berth, deck, helm, hull outline), hull integrity (`damageTug`: knocks, not gunfire), harbour services, the danger tiers and righting the boat. It also adds the **tow post** (`mounts.hook`) on every boat. |
| `combat/CombatHUD.js` | `tug/TugHUD.js` | Ammo, gun heat, wanted stars and the crosshair are gone. In their place: line strain (tension against the breaking load, with the recent peak marked), line paid out, speed made good, the tow's integrity, vessel labels and minimap dots by kind. |
| `combat/CombatFX.js` | `src/fx/MarineFX.js` | Tracers, muzzle flashes and explosions are gone. Kept: splashes, smoke, sparks and splinters (collisions, a vessel sinking). |
| `combat/CombatSFX.js` | `src/audio/ImpactSFX.js` | Gunfire is gone. Hull knocks, the winch's clank and tick, the line's groan and the snap were added. The audio group is now "Impacts & machinery". |
| `combat/HullContact.js` (ramming) | `tug/HullContact.js` | The same outline-overlap test, now used for the tug against vessels and vessel against vessel. |
| The Iron Kraken (the boss, on the fishing ship's hull) | **Freighter** (`VesselTypes.freighter`, model `ship`) | 40 m, 520 t, repainted merchant colours, at anchor. |
| The Crimson Corsair (the boss, on the old launch's hull) | **Disabled launch** (`launch`, model `oldboat`) | 14 m, 26 t, adrift with engine failure. |
| NPC fishers and traders | **Disabled sportfisher** and **disabled trawler** (models `sportfisher`, `trawler`) | Adrift, waiting for a tow. |
| (none) | **Flat-top barge** and **container barge** (procedural, `tug/Vessel.js`) | A raked scow hull, boot stripe, deck, coamings, yellow bitts at the tow points, stacked containers. |
| Giant fish towed on a harpoon tether | The **towline** (`tug/TowPhysics.js`, `tug/Towline.js`, `tug/Towing.js`) | A real hawser model. Details below. |
| `GameState`: shells, wanted, pirate record | (removed) | The save keeps money, gear, boats, hull and fish. Phase 3 adds career fields. |
| `Gear.js`: weapon, salvage and harpoon tracks; the Weapons tab | (removed) | The boat tracks (engine, armour, hold, fuel, pumps) remain. Phase 3 maps them onto the tug upgrades. |

### Removed

- `src/game/combat/**`: Combat, NPCBoats, Boss, Leviathan, Missiles, WeaponModels, CombatFX, CombatHUD, CombatSFX
- `src/game/Giants.js`: giant fish and the harpoon
- Weapon and plunder upgrade tracks, the wanted level and fines, pirate stats in the high scores, shots and boss damage in multiplayer
- Multiplayer now uses its own room (`water-tug-open-sea-v1`) and never mixes with Water Wars players. The high-score board runs offline until it is given a database of its own (`LEADERBOARD_CONFIG.DATABASE_URL`).

---

## 2. Phase 1: the towing physics (done)

### Modules

| File | Role |
|---|---|
| `src/game/tug/VesselTypes.js` | Pure data: the six vessel types and `TOWLINE`, the stock hawser |
| `src/game/tug/TowPhysics.js` | Pure physics, no rendering: `Hull2D` (a towed hull on the water), `TowlineModel` (the hawser), `lineSag`, `contact` |
| `src/game/tug/Vessel.js` | One vessel in the world: a `Hull2D` body, its mesh (a boat model repainted, or a procedural barge), wave pose, integrity, leaking and sinking |
| `src/game/tug/Towline.js` | The rope as drawn: a tube that hangs, tightens and whips, and recoils when it parts |
| `src/game/tug/Towing.js` | The glue (`game.towing`): spawning vessels, the substep coupling, contacts and damage, hitching, the winch, the snap, prompts |

### The towline (`TowlineModel`)

- **Elastic and slack.** A nylon hawser has its stiffness set by its breaking load:
  k = MBL / (strain at break × length), with 15% strain at break (a nylon-polyester hawser). Tension only exists when the line is stretched;
  a slack line never pushes. A short line is stiff and a long one is springy.
- **Damping.** c = 2ζ√(k·m), with ζ = 0.2 and m the reduced mass of the tug and the tow along the line. A snatch
  rings down instead of bouncing forever.
- **Momentum transfer.** The tension acts on both ends inside the tug's 120 Hz substeps. A 230 t barge takes the
  tug's whole pull to get going (about 2 m/s after 30 s). It carries its way when the tug stops, and will run the
  tug down if the tug isn't careful.
- **Snap threshold.** The line parts at once above 1.25 × MBL, or after 0.15 s above MBL. A line snatched taut
  from slack at full speed is the classic way to part it (64 kN on a 20 m line with 12 m of slack). At half
  speed it holds, a long line rides the same snatch out, and taking up the strain gently never parts it.
- **Winch.** Hold `Q` to heave in at 1.2 m/s, slowing under load and stalling at 55% of MBL. Hold `Z` to pay out at
  2 m/s. The line runs from 6 to 60 m.
- **Where it pulls.** The line is measured from, and pulls at, the tow post's position along the keel, eased 55%
  toward the centre of mass and at its height. A tug pivots under its tow, and a pull from high up would roll her
  over. Because measurement and pull use the same point, the line can only take energy out of the motion.

### The towed hulls (`Hull2D`)

A planar rigid body (surge, sway, yaw) on the wave-queried water:

- Surge resistance ½ρS·Ct·u|u|.
- Eight lateral strips with cross-flow drag plus hull lift, weighted aft by the skeg (directional stability).
- The Munk moment.
- Added mass: 8% in surge, 90% in sway, 60% in yaw.
- Wind (windage per type, leeway a few percent of the wind's speed) and wave slope forces.
- Mooring springs for moored vessels.
- Seven grounding probes with capped friction: a light boat can be dragged off a beach.
- The dock colliders push the hull's outline.
- Three water queries per vessel (bow and both quarters) give the wave slope forces, and the heave, pitch and roll
  as drawn.

### Contacts and damage

Penalty contacts between hull outlines, tug against vessel and vessel against vessel:

- k = 140 × m_red, damping ratio 0.6, friction 0.25.
- The contact point is the average of the corners inside the other hull.
- The first 1.2 m/s of closing speed is free. Above that, damage scales with the speed and the other hull's mass,
  and lands on the tug's hull (`TugOps.damageTug`) and on the vessel's integrity.
- A holed vessel leaks, founders and sinks, then respawns 45 s later.

### Controls

| Key | Action |
|---|---|
| `G` | Within 16 m of a vessel's bow or stern bitts, at under 2.5 m/s relative speed: make the towline fast. With a line on: cast it off. |
| hold `Q` | Heave in on the winch |
| hold `Z` | Pay out |

On touch screens: the Towline button and the winch buttons swap in when a line is on.

### The Phase 1 sandbox (replaced by the jobs in Phase 2)

Six vessels around the harbour approaches, each returning to its place after it sinks or drifts too far:

- moored: a flat-top barge, a container barge, a freighter
- adrift: a launch, a sportfisher, a trawler

### Tests (`npm test`)

`test/game-logic.mjs` has a Water Tug section:

- vessel data sanity
- `TowlineModel`: slack, stiffness, the winch, stalling, paying out, parting
- integrated runs with the real `BoatController` and the same coupling as `Towing.preStep`:
  - a steady tow
  - following a 40° turn
  - carrying her way after the tug stops
  - a light launch against the barge and the freighter
  - snatch loads, and a weak line parting
- `Hull2D`: drifting, moorings, leeway, grounding and being dragged off, hull contact

---

## 3. Phase 2: jobs, dock zones, waypoints, penalties (done)

The Phase 1 sandbox is gone: every vessel on the water now belongs to a job.

### Modules

| File | What it does |
|---|---|
| `src/game/tug/Jobs.js` | Pure, no engine: the dock zones, the zone test, pay and reputation, and the seeded offer generator |
| `src/game/tug/JobBoard.js` | `game.jobs`: offers, the active job, spawning and retiring its vessel, the hold timer, the job card, the waypoint, the zone buoys and the deepwater berth's dolphins |
| `src/game/GameHUD.js` | The **Jobs** tab, first at harbour services (the pier, the dock kiosk, any sea station) |
| `src/game/GameState.js` | `career`: reputation, jobs done and failed, job pay, jobs by kind (saved with the rest) |

### The jobs

Three offers at a time (one of each kind), new ones every 5 minutes and after every job. One job at a time.

| Kind | From | To | Pay |
|---|---|---|---|
| **Barge hauling** | a moored barge at the barge berth or a sea station | another of those | (2,500 + 12/m) × 1.6 for a container barge |
| **Rescue and salvage** | a boat adrift, aground or leaking, 260 to 620 m out (band 1) or 760 to 1,250 m (band 2, from reputation 6) | the pier berth | (2,000 + 10/m) × 1.6 in band 2 × 1.4 aground or 1.3 leaking; the clock starts when you take it |
| **Harbour piloting** | a freighter at the outer anchorage, or at the deepwater berth | the deepwater berth, or the anchorage | $18,000 in, $14,000 out; needs reputation 15 |

- The clock starts when your line goes on (at once, for a rescue). Time allowed scales with distance.
- A grounded boat is placed where the water is 45 to 85% of her draft: she has to be pulled off first.
- A leaking boat founders on a timer. If she founders, or you give the job up, the job fails and costs reputation
  (3 and 2).

### Dock zones

| Zone | Where | Size (m) | Lined up |
|---|---|---|---|
| Pier berth | beside the pier | 10 × 18 | within 0.4 rad, either way round |
| Barge berth | the barge moorings | 14 × 32 | within 0.5 rad |
| Deepwater berth | outside the harbour, marked by three dolphins | 15 × 48 | within 0.26 rad |
| Outer anchorage | off the harbour mouth | 60 × 80 | any heading |
| Four sea stations | 15 m off each station's side | 14 × 32 | within 0.45 rad |

A delivery counts when all of her hull is inside (at the anchorage, her middle), she is under 0.35 m/s and barely turning, and she is lined up,
for 4 s. Then your lines come off, she moors, and the job pays. Yellow spar buoys mark the destination's corners.
The dolphins are solid (piles in the dock colliders).

### Pay and penalties

- **Knocks:** each 1% of her integrity lost to knocks (`Vessel.knocked`, not leaks) takes 2.5% off the pay. A 40%
  dent pays nothing.
- **Late:** 20% off per minute late, never below 40%.
- **Reputation:** the job's reputation, minus 1 for knocks over 10%, another 1 over 25%, and 1 for more than a
  minute late; never below 1 for a delivery.
- Pay is rounded to $10. Pay as it stands shows on the job card and on the Jobs tab.

### Waypoint and minimap

- **Job card** (top left): the kind, the vessel, where to pick her up or deliver her, the distance, the pay with
  any dents, and the clock. "Hold her still" with a progress bar while she's in the zone.
- **Waypoint:** an on-screen marker over the tow (yellow) or her destination (green), clamped to the screen edge
  with an arrow when it's off screen.
- **Minimap:** the job's vessel blinks yellow; the destination is green.

### Two lines: push-pull

- The **towline** from the stern post (reach 16 m) and a short **bow line** from the foredeck bitt (reach 8 m,
  2 to 15 m long).
- Barges and ships have side bitts (port and starboard, bow and quarter) as well as bow and stern.
- Both lines can be on the same vessel at once: nose up to her side on the bow line and run the towline to
  another bitt. Ahead pushes her, astern pulls her.
- `Q` / `Z` work the towline, or the bow line when it's the only one out. With both out, the bow line tends
  itself (a constant-tension capstan): it takes in the slack as she pushes in, so going astern doesn't snatch it.
  The tug is light and quick (3.4 t, 26 kN), so without that a short run astern through 2 m of slack parts a 6 t
  line.
- `G` makes fast whichever is in reach,
  and casts off everything when nothing is.
- The bow is fendered: contacts on its forward 1.6 m are free up to 2.2 m/s (1.2 m/s elsewhere) and do half the
  damage, to both hulls.

### Tests

`test/game-logic.mjs` has a Phase 2 block:

- every zone is in deep enough water; the dolphins stand clear of the deepwater berth
- `zoneCheck`: inside, still and lined up, either way round
- pay and reputation for knocks and lateness
- offers over 300 seeds: always one of each kind, valid zones and pay
- a container barge pays more than a flat one
- the career saves and loads

## 4. Phase 3: career, shipyard, four tug tiers (done)

### Modules

| File | What it does |
|---|---|
| `src/game/BoatCatalog.js` | `TUG_TIERS` and each tier's `tug` block; `applyBoat` turns them, with the refit, into `stats` (`tier`, `pullN`, `pitch`, `lineMul`, `power`, `azimuth`); `tugHandling` |
| `src/game/tug/Career.js` | Pure: the ranks (`rankOf`), what a tug needs before it can be bought (`tugLock`), the tugs a rank opens |
| `src/game/Gear.js` | The Refit tracks: engine power, winch cable (new), hull armour, fuel capacity, damage control |
| `src/game/Game.js` | `applyGear`: the tug in use's bollard pull, propeller pitch, astern power and handling into `BoatController` |
| `src/player/BoatController.js` | `handling.azimuth` (the Z-drive) and `handling.disc` (a bigger propeller) |
| `src/game/GameHUD.js` | The **Shipyard**, **Refit** and **Career** tabs |
| `src/game/tug/Jobs.js`, `JobBoard.js` | Each job's `minTier`, the ocean salvage job, the promotion toast |

### The career

Reputation is the career's experience: every job delivered adds some (less for a battered or late tow), a job
failed or given up takes some away. It sets your rank, and each rank opens the next tug at the Shipyard. A bigger
tug is rated for bigger jobs: that is how a rank opens the bigger work.

| Rank | Reputation | Opens |
|---|---|---|
| Deckhand | 0 | (the Harbor Skiff) |
| Mate | 10 | the Coastal Utility |
| Skipper | 30 | the Heavy Azimuth |
| Tug Master | 60 | the Ocean Salvage tug |
| Harbour Pilot | 100 | |
| Salvage Master | 160 | |

The save (`GameState`, localStorage) keeps the money, the lifetime earnings, the career (reputation, jobs done and
failed by kind, job pay), the tugs owned and each tug's own refit, her fuel and her hull. Diesel is $20 a litre,
repairs $2 a hull point.

### The four tug tiers

| Tier | Tug | Hull | Price | Rank | Bollard pull | Line | Top speed | Mass | Rated for |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Harbor Skiff | the lobster boat, 8.2 m | free | Deckhand | 26 kN (2.7 t) | 6.1 t | 19 kn | ×1 | deck barges, rescues in band 1 |
| 2 | Coastal Utility | the workboat, 9.3 m | $40,000 | Mate | 60 kN (6.1 t) | 11 t | 18 kn | ×2.4 | container barges, rescues in band 2 |
| 3 | Heavy Azimuth | the trawler, 12.5 m, Z-drive | $150,000 | Skipper | 130 kN (13 t) | 18 t | 16 kn | ×5 | harbour piloting |
| 4 | Ocean Salvage | the ship, 13 m | $400,000 | Tug Master | 240 kN (24 t) | 31 t | 18 kn | ×9 | ocean salvage |

- A bigger tug can do all the smaller work. Each tier's stock line holds more than her stock pull.
- **Mass** is her effective mass in surge and sway (`handling.mass`): a heavy tug is hard to yank about and carries
  her way. Her **yaw inertia** is about mass × (length / 8.2)², since `setHull` scales pitch and roll but not yaw.
  The Ocean Salvage tug has less, and a bigger rudder, so she still answers her wheel.
- **`handling.disc`**: a bigger tug swings a bigger propeller, so the race over her rudder runs no faster for her
  greater thrust. Without it, the bigger tugs spun at up to 110°/s.
- **The Z-drive** (`handling.azimuth`): the thrust swings with the wheel, up to about 30°. Part of the push goes
  sideways at the stern, so she turns nearly on the spot, ahead or astern, with no prop walk. Astern she has 85% of
  her push (a rudder tug has 45%).
- Fuel burn and tank size rise with each tier: 21 to 23 minutes flat out on a stock tank, whichever the tug.
- The plan called for a new hull for the Heavy Azimuth. It uses the trawler's model with the Z-drive physics.
- Boats from Water Wars that a save already has (the launch, the sport-fisher, the WaveCutter, the superyacht)
  aren't for sale. They can still go out, rated as a Harbor Skiff.

Measured on the real hull (`test/game-logic.mjs`): half throttle, full wheel, 12 s from rest.

| Tug | Turned | Moved |
|---|---|---|
| Harbor Skiff | 176° | 23 m |
| Coastal Utility | 115° | 29 m |
| Heavy Azimuth | 239° | 16 m (75° on a plain rudder) |
| Ocean Salvage | 93° | 34 m |

### The Refit (per tug)

| Upgrade | Levels | Raises |
|---|---|---|
| Engine power | 7, to $200,000 | Bollard pull (the power eases toward 2×, so pull toward about 3.4×), and a little top speed (35% of the power gain) |
| Winch cable | 5, to $110,000 | The line's breaking load: ×1.35, ×1.8, ×2.4, ×3.2 on top of her own rating (towline and bow line) |
| Hull armour | 7, to $150,000 | Hull points (× her hull's own multiplier) |
| Fuel capacity | 6, to $40,000 | Tank size |
| Damage control | 6, to $120,000 | Self-repair after a while without a knock |

Each refit is fitted to one tug: a new tug starts with the basics. With a bigger engine her pull can pass her line's
rating, so the winch cable comes first. The fish hold moved to the Fishing tab.

### The jobs by grade

| Kind | Grade | Needs |
|---|---|---|
| Barge hauling | deck barge / container barge | tier 1 / tier 2 |
| Rescue and salvage | band 1 (260 to 620 m) / band 2 (760 to 1,250 m) | tier 1 / tier 2 |
| Harbour piloting | the freighter in or out | tier 3 |
| **Ocean salvage** (new) | a dead freighter 1,480 to 2,050 m out in the Deep Water, drifting or sinking, to the outer anchorage: about $46,000 to $62,000, up to $80,000 for a sinking one | tier 4 |

- The board has four offers, one of each kind. A job above your tug's rating shows locked: "Needs a Coastal
  Utility tug or bigger".
- The board leans toward your tug: a skiff's board is mostly deck barges and always has work she's rated for.
  A new tug deals a new board.
- A promotion shows on the job card and in a toast that names the tug it opens.

### The UI

- **Shipyard** (was Boats): the four tugs with tier badges, bollard pull, line, hull, top speed, tank and the
  Z-drive, as they'd sail with their own refit. Each shows what it is rated for, and either a price or what it
  still needs (the rank, or the money).
- **Refit** (was Boat): the five tracks. The engine reads as bollard pull and the winch cable as a breaking load,
  in tonnes.
- **Career**: rank and the bar to the next, jobs by kind, failures, job pay, your tug and her numbers, the next tug
  to aim for, lifetime earnings.
- The Jobs tab footer shows your rank and your tug's tier.

### Tests

`test/game-logic.mjs` has a Phase 3 block:

- the tiers rise in price, rank, pull, line and mass; each stock line out-holds her pull; the skiff is unchanged
  from Phase 2
- the Refit tracks, tug labels, and the winch and engine in the stats
- ranks and progress; the shipyard's rank-then-money lock
- the job grades over 300 boards; a skiff always has work; ocean salvage lies in the Deep Water
- on the real hull, each tier's top speed matches the shipyard; the Z-drive turns nearly on the spot; nothing spins
