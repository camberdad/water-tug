# Water Tug: the fork plan

Water Tug is a fork of **Water Wars** (itself built on Tidewater). It keeps the engine, the sea and the harbour,
takes out every gun, and makes the game about **working boats**: towing barges, rescuing broken-down vessels,
and piloting ships through the harbour.

The work runs in three phases. Each one ships playable, with `npm test` green.

| Phase | Scope | State |
|---|---|---|
| 1 | Analysis, the asset map, the towline physics, hitching and unhitching | **done** |
| 2 | Jobs (barge hauling, rescue and salvage, harbour piloting), dock zones, waypoints on the minimap, collision penalties | next |
| 3 | Career: the money and reputation loop, the shipyard, four tug tiers, upgrades | after |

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

### The Phase 1 sandbox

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

## 3. Phase 2: jobs, dock zones, waypoints, penalties

1. **The job board** (harbour services, `U`): each job has a pickup, a destination, a pay offer, a time window and
   a damage allowance. Jobs spawn and clear their vessels through `Towing.spawn()` and `remove()`.
   - **Barge hauling.** Take a moored barge from a quay to a sea station (or back). Pay scales with distance and
     cargo. Containers are heavier and worth more.
   - **Rescue and salvage.** A boat broken down (adrift, aground or leaking) somewhere in the danger tiers. Reach
     it before it founders or grounds, then tow it to the harbour. A grounded hull has to be pulled off first.
     Pay rises with the danger tier.
   - **Harbour piloting.** Bring a freighter into a berth with a bow line and a stern line, two tugs' worth of work
     done by one. This needs a second line and push-pull mode: pushing with the fendered bow is a contact the
     physics already models.
2. **Dock zones.** Drop-off rectangles at the quays and stations. The tow must come to rest inside, under a speed
   limit, for a few seconds. Moorings then take her.
3. **Minimap and waypoints.** The job's pickup and destination on the minimap, a bearing and distance on the HUD,
   and a world-space marker.
4. **Collision penalties.** Damage to the tow comes out of the pay. Knocks past the allowance fail the job, as
   does a parted line that leaves the tow aground or sunk. Reputation moves with the result.

## 4. Phase 3: career, shipyard, four tug tiers

1. **Career save** (localStorage, `GameState`): cash, reputation and XP (levels unlock job grades), fuel, and
   repair costs.
2. **Four tug tiers**, each a hull, a bollard pull, a line rating and a top speed:

   | Tier | Hull | Notes |
   |---|---|---|
   | Harbor Skiff | the lobster boat | the starter; light barges and small boats |
   | Coastal Utility | the harbour workboat or trawler | container barges |
   | Heavy Azimuth (Z-drive) | a new hull, two azimuth thrusters | turns on the spot; piloting jobs |
   | Ocean Salvage | the deep-sea ship | the freighter; far-tier salvage |

3. **Upgrades** (shipyard, per tug):

   | Upgrade | Raises |
   |---|---|
   | Engine Power | bollard pull (`BoatController.maxThrust`) |
   | Winch Cable Strength | the line's MBL (`stats.lineMul`, already read by `Towing.mbl`) |
   | Hull Armor | the hull's integrity and its knock resistance |
   | Fuel Capacity | tank size |

4. **Shipyard UI**: the existing tabbed shop and boat cards, restyled for tugs.
