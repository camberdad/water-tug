// The boats you can own. The lobster boat is Tidewater's procedural boat; the others are imported
// models (tools/boats/convert.mjs -> public/models/boats/<model>.bin/.json). The physics and the
// helm stay the lobster boat's (its hydrodynamics drive every hull); a bought boat swaps the look and
// brings its own stats on top of your upgrades:
//   hullMul  x hull points (armour upgrades scale with it)    speedMul  x engine power
//   holdKg   + fish hold                                       fuelMul   x tank size
//   gun / cannon: where the deck gun and the bow cannon sit (boat frame: +Z forward, +Y up, y 0 = waterline);
//            the height is found on the model (the roof / deck under that point), y here is the fallback
//   hitHalf: half extents of the hit box; length / beam: the model is fitted to these (metres)
//   draft: how deep the keel sits below the waterline (bigger = lower in the water)
//   deckPlanes: [ [ x0, z0, x1, z1, y ] ] extra walkable floor, e.g. over a grating deck
//   floorMin: the lowest walkable deck (m from the waterline) when the deck sits below it
//   helm: [ x, z ] where you stand to take the wheel (else the walkable spot nearest the lobster boat's)
//   fixedMounts: gun / cannon heights are used as given (not found on the model)
//   stern: [ x, y, z ] the harpoon mount (and the stern rod holders); found on the model when absent
//   cut: boxes { min, max, dark } in the boat frame: triangles inside one are removed (dark: only
//        near-black ones), e.g. doors that block the way
// Model axes: `up` and `fwd` name the source axes ('x' | 'y' | 'z', with '-' to flip) that become +Y and +Z.
//
// Water Tug, Phase 3: the four tug tiers (TUG_TIERS) carry a `tug` block:
//   tier     1..4: the jobs she is rated for (Jobs.js minTier)      rank   the career rank she needs (Career.js)
//   pull     kN of bollard pull with the stock engine (BoatController.maxThrust; the engine upgrade adds)
//   pitch    m/s, the propeller's pitch speed (her top speed follows it; the engine upgrade adds)
//   line     x the stock hawser's breaking load (her winch and bitts; the winch cable upgrade adds)
//   mass     x her effective mass in surge and sway (a heavy tug is hard to yank about and carries her way)
//   yaw      x her yaw inertia (about mass x (length / 8.2)^2; the Ocean Salvage tug less, with a bigger rudder,
//            rudderMul, so she still answers the wheel)                    burn   x the fuel she burns for her power
//   azimuth  a Z-drive: her thrusters swing with the wheel, so she turns nearly on the spot (BoatController)
//   speedKn  her top speed with the stock engine, for the shipyard (test/game-logic.mjs measures it)
// Their speedMul is 1: the engine upgrade alone scales the power, on top of `pull` and `pitch`.
export const BOATS = {
	lobster: {
		name: 'Harbor Skiff', price: 0,
		blurb: 'The old Downeast lobster boat you started with, a towing post bolted to her stern: your first tug. Light and quick, cheap to run. Deck barges and small boats.',
		hullMul: 1, speedMul: 1, holdKg: 0, fuelMul: 1,
		tug: { tier: 1, rank: 0, pull: 26, pitch: 16, line: 1, mass: 1, yaw: 1, burn: 1, speedKn: 19 },
	},
	// Water Wars 1.9: an open steel workboat (bow on +x, modelled in centimetres: fitted by length)
	workboat: {
		name: 'Coastal Utility', price: 40000, model: 'workboat',
		blurb: 'An open steel workboat with a capstan and a big engine box: more than twice the skiff\'s pull on a heavier line. Container barges and the boats further out.',
		hullMul: 1.25, speedMul: 1, holdKg: 90, fuelMul: 1.6,
		tug: { tier: 2, rank: 1, pull: 60, pitch: 11, line: 1.8, mass: 2.4, yaw: 3.1, burn: 1.6, speedKn: 18 },
		up: 'y', fwd: 'x', length: 9.3, beam: 3.3, draft: 0.4, rudderMul: 1.1,
		// the deck gun on the engine box, the cannon on the raised foredeck (its deck is a grating: rays
		// fall through it, so the heights are given)
		gun: [ 0, 1.62, - 0.9 ], cannon: [ 0, 1.62, 3.7 ], fixedMounts: true, hitHalf: [ 1.7, 1.6, 4.7 ],
		// the open well between the engine box and the foredeck is a steel grating: walk on it
		deckPlanes: [ [ - 1.25, - 0.3, 1.25, 2.7, 0.12 ], [ - 1.25, - 3.1, 1.25, - 2.1, 0.17 ] ],
		helm: [ 0, - 2.5 ],
	},
	trawler: {
		name: 'Heavy Azimuth', price: 150000, model: 'trawler',
		blurb: 'A stout steel hull on twin Z-drives: her thrusters swing with the wheel, so she turns nearly on the spot and backs almost as hard as she pulls. Thick plating, a heavy line. Ships into their berths, and the long hauls to Midway.',
		hullMul: 1.7, speedMul: 1, holdKg: 220, fuelMul: 2.4, rudderMul: 1.5,
		tug: { tier: 3, rank: 2, pull: 130, pitch: 8.5, line: 3, mass: 5, yaw: 11.6, burn: 2.4, azimuth: true, speedKn: 16 },
		up: 'y', fwd: 'x', length: 12.5, beam: 4.6, draft: 1.1,
		gun: [ 0, 3.3, - 1.5 ], cannon: [ 0, 1.9, 4.4 ], hitHalf: [ 2.4, 2.4, 6.2 ],
	},
	// Water Wars 1.9: a weathered old fishing launch (bow on +z); its hull material is plain white in the
	// source, painted by height here (1.17.2: grey and dark blue): a blue-black bottom, a light grey boot
	// stripe, a dark navy hull and grey topsides, over weathered wooden decks
	oldboat: {
		name: 'Old fishing launch', price: 95000, model: 'oldboat',
		blurb: 'A weathered old fishing launch with tyre fenders and a cavernous hold. Slow and thirsty, but she carries a mountain of fish and takes a beating.',
		hullMul: 1.9, speedMul: 0.95, holdKg: 320, fuelMul: 2.0,
		up: 'y', fwd: 'z', length: 14.4, beam: 5.7, draft: 0.75, rudderMul: 1.4, // 1.12.4: 0.15 m higher out of the water
		paint: [ [ 0.1, [ 0.018, 0.022, 0.035 ] ], [ 0.3, [ 0.52, 0.55, 0.58 ] ], [ 1.15, [ 0.01, 0.024, 0.08 ] ], [ 99, [ 0.34, 0.36, 0.38 ] ] ],
		deckColor: [ 0.26, 0.17, 0.09 ], // weathered wooden decks
		gun: [ 0, 4.0, - 2.0 ], cannon: [ 0, 2.2, 5.0 ], hitHalf: [ 2.85, 2.5, 7.2 ],
	},
	sportfisher: {
		name: 'Sport-fishing yacht', price: 160000, model: 'sportfisher',
		blurb: 'A fast flybridge sport-fisher. Outruns anything on the water and lands the big game fish.',
		hullMul: 1.3, speedMul: 1.6, holdKg: 120, fuelMul: 1.8,
		up: 'y', fwd: 'x', length: 13.5, beam: 4.4, draft: 1.2, rudderMul: 1.2, // 1.12.3: 0.3 m lower (its transom sat clear of the water)
		gun: [ 0, 2.9, - 1.5 ], cannon: [ 0, 2.0, 5.0 ], hitHalf: [ 2.3, 2.3, 6.8 ],
		// the harpoon low on the transom (the model's highest point over the stern is the hardtop)
		stern: [ 0, 1.0, - 6.0 ],
		// the two doors in the back of the cabin
		cut: [ { min: [ - 1.3, 0.15, - 3.62 ], max: [ 1.3, 2.2, - 3.46 ], dark: true } ], // (heights after the 1.12.3 lowering)
	},
	// Water Wars 1.10: the WaveCutter, a sleek bowrider speedboat and the fastest thing on the water (bow on
	// -z in the source, which is 4.6 units long and floats at its own water plane, y -0.06). The hull is
	// left white in the source and painted by height: a navy bottom, a red racing stripe, white topsides
	wavecutter: {
		name: 'WaveCutter speedboat', price: 800000, model: 'wavecutter',
		blurb: 'A sleek bowrider speedboat. The fastest thing on the water by a mile: outrun anything, reach Deep Water first.',
		hullMul: 1.1, speedMul: 2.4, holdKg: 40, fuelMul: 1.5, rudderMul: 0.85,
		// 1.13.6: with the top engine she does about 66 knots, 20 more than before (Game.applyGear)
		engineBoost: { thrust: 1.8, pitch: 1.43 },
		// 1.15: 1.35x bigger (was 8.5 m long, 2.46 m wide, 0.45 m draft): every height and mount below scaled with her
		up: 'y', fwd: '-z', length: 11.5, beam: 3.32, draft: 0.61, // (1.12.2: 0.22 m higher than its own water plane at 8.5 m)
		paint: [ [ 0.07, [ 0.015, 0.025, 0.06 ] ], [ 0.27, [ 0.5, 0.02, 0.02 ] ], [ 99, [ 0.85, 0.85, 0.83 ] ] ],
		deckColor: [ 0.5, 0.51, 0.5 ], deckMaxY: 1.49, // light grey non-skid
		gun: [ 0, 1.62, - 0.95 ], cannon: [ 0, 1.35, 4.73 ], hitHalf: [ 1.69, 1.49, 5.8 ],
		helm: [ - 0.61, 0.14 ], // behind the wheel (starboard of the windshield)
	},
	ship: {
		name: 'Ocean Salvage', price: 400000, model: 'ship',
		blurb: 'A deep-sea salvage tug: a fortress of a hull, huge pull, a hawser that holds a ship, and the tanks to go far out. Dead ships from the Deep Water, and the far hauls.',
		hullMul: 2.8, speedMul: 1, holdKg: 700, fuelMul: 3.5,
		tug: { tier: 4, rank: 3, pull: 240, pitch: 9.5, line: 5, mass: 9, yaw: 12, burn: 3.2, speedKn: 18 },
		// sits deep: its working deck is a little under the waterline (the hull keeps the sea out)
		up: 'y', fwd: 'z', length: 13, beam: 4.6, draft: 1.7, floorMin: - 0.6, rudderMul: 2.2,
		// the hull material is plain white in the source. 1.18.2: sleek greys (was red, white, navy and cream: four
		// hard bands that came out jagged on the big triangles): a charcoal bottom, a dark gunmetal hull and a
		// pale grey house, blended into each other over 0.35 m (paintBlend)
		paint: [ [ 0.1, [ 0.035, 0.038, 0.042 ] ], [ 0.32, [ 0.06, 0.064, 0.07 ] ], [ 2.0, [ 0.13, 0.14, 0.15 ] ], [ 99, [ 0.42, 0.44, 0.46 ] ] ],
		paintBlend: 0.35,
		// its working deck sits below the waterline: wooden decking, not the red antifouling of the bottom
		deckColor: [ 0.3, 0.22, 0.14 ], deckMinY: - 0.55, deckMaxY: 2.5,
		gun: [ 0, 4.5, 1.6 ], cannon: [ 0, 2.6, 5.4 ], hitHalf: [ 2.5, 2.6, 6.8 ],
	},
	// Water Wars 1.13: a 110 m superyacht model (CGTrader, Royalty Free) at 40 m: sealed (ModelKey.js), the
	// game opens it in memory. Bow on +x; the source's origin is its waterline (keel 5.66 m below at 110 m)
	superyacht: {
		name: 'Superyacht', price: 2500000, model: 'superyacht', sealed: true,
		blurb: 'A 40 m superyacht: glass, chrome and teak over a fortress of a hull, a hold for a whole fleet\'s catch, and real speed for her size. The last word in luxury.',
		// 1.13.5: heavier to drive (slower to speed up, stop and turn; a lower top speed) and steady in the
		// waves: her 40 m hull spans them, and fin stabilisers damp the roll (BoatController handling). (1.18:
		// less wave smoothing, 0.5 from 0.75: her buoyancy now spans her whole hull, and she has to ride a storm sea)
		hullMul: 4.2, speedMul: 1.7, holdKg: 2000, fuelMul: 6, rudderMul: 0.6,
		handling: { waveSmooth: 0.5, heaveLag: 0.25, stab: 5, right: 1.6, mass: 2.6, yaw: 4, lever: 0.45, wheel: 0.5, spool: 2 },
		up: 'y', fwd: 'x', length: 40, beam: 8.78, draft: 1.88,
		gun: [ 0, 9, 6 ], cannon: [ 0, 4, 16 ], hitHalf: [ 4.4, 4, 20 ],
	},
};

export const BOAT_ORDER = Object.keys( BOATS );

// Water Tug, Phase 3: the tugs the shipyard sells, smallest first (the other boats above are from Water Wars:
// not for sale, but a save that has one can still take her out, rated as a Harbor Skiff)
export const TUG_TIERS = [ 'lobster', 'workboat', 'trawler', 'ship' ];
export const tugOf = ( id ) => ( BOATS[ id ] && BOATS[ id ].tug ) || BOATS.lobster.tug;
export const tierName = ( tier ) => BOATS[ TUG_TIERS[ Math.max( 1, Math.min( 4, tier ) ) - 1 ] ].name;

// how she handles (BoatController.handling): the boat's own handling (the superyacht's) with her weight as a tug
export function tugHandling( id ) {

	const b = BOATS[ id ] || BOATS.lobster, t = tugOf( id ), h = b.handling || {};
	if ( ! b.handling && t.mass === 1 && t.yaw === 1 && ! t.azimuth ) return null;
	return { ...h, mass: ( h.mass || 1 ) * t.mass, yaw: ( h.yaw || 1 ) * t.yaw, azimuth: !! t.azimuth, disc: t.pull / BOATS.lobster.tug.pull };

}

// the engine upgrade's power multiplier (engine level x the boat's speedMul), eased toward 2: the hull's physics
// is tuned for a work boat, and past about 2x power it capsizes at speed (every upgrade still adds)
export const easePower = ( m ) => 1 + Math.tanh( m - 1 );

// Water Wars 1.13.5: where a boat lies at its harbour berth, off the east side of the pier head (x, m):
// its side about a metre off the fenders like the lobster boat's, a little more for a wide boat, never
// closer in than the lobster boat (the 8.8 m superyacht lay against the pier at the shared berth)
export const BERTH_X = 64.5; // WORLD.boatDock.position.x
export const PIER_HEAD_EAST = 62; // x of the pier head's east side (WORLD.pier.x + headWidth / 2)
export function berthX( def ) {

	const beam = def && def.beam ? def.beam : 2.9;
	return Math.max( BERTH_X, PIER_HEAD_EAST + 1.05 + beam / 2 + Math.max( 0, beam - 3 ) * 0.25 );

}

// stats of the active boat applied to the gear stats (GameState.stats)
export function applyBoat( stats, id ) {

	const b = BOATS[ id ] || BOATS.lobster;
	stats.hullHP = Math.round( stats.hullHP * b.hullMul );
	stats.speedMul *= b.speedMul;
	stats.holdKg += b.holdKg;
	stats.fuelL = Math.round( stats.fuelL * b.fuelMul );
	stats.boatName = b.name;
	// the tug: her rating, and what the engine and winch upgrades make of her pull, speed and line
	const t = tugOf( id ), e = easePower( stats.speedMul );
	stats.tier = t.tier;
	stats.pullN = t.pull * 1000 * e * e;
	stats.pitch = t.pitch * ( 1 + ( e - 1 ) * 0.35 ); // (a tug's engine is for pulling: a little more speed)
	stats.power = t.burn * e; // the fuel burn's multiplier
	stats.lineMul = ( stats.lineMul || 1 ) * t.line;
	stats.tugMass = t.mass;
	stats.tugYaw = t.yaw;
	stats.azimuth = !! t.azimuth;
	return stats;

}
