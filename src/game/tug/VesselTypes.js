// Water Tug: the vessels a tug works with. Plain data (the node tests read it without the renderer).
//
// The Water Wars enemy fleet, re-rigged: the pirate warship's fishing-ship hull (the Iron Kraken, 34 m) is the
// coastal freighter; the gunboats' imported hulls (the old launch, the sport-fisher, the trawler) are the
// broken-down boats waiting for a tow; and the deck barges are built here, procedurally (Vessel.js).
//
//   category    'barge' | 'ship' | 'disabled' (the HUD colours, the minimap markers; the jobs in Phase 2)
//   length / beam / draft   m: the hull at the waterline and how deep the keel sits (grounding, lateral area)
//   freeboard   m: the deck above the waterline (procedural barges; the label height on models)
//   mass        kg displacement (its inertia: a heavy tow takes a long time to get going, and to stop)
//   ct          resistance coefficient on the wetted surface (bluff barges ~0.01, a ship's hull ~0.004)
//   cd          cross-flow drag coefficient (sideways through the water)
//   cl          hull lift slope (sideways force per |surge| x sway): with `skeg` (weighted aft) it keeps the hull
//               tracking straight under tow; a hull without skegs sheers about behind the tug
//   munk        x the Munk moment (a hull moving at an angle to its course turns broadside to it)
//   windage     N of wind push at the game's nominal 7 m/s wind (~27 N per m^2 of side above the water; boats
//               adrift make leeway at a few percent of the wind's speed)
//   tow         where a towline can be made fast, boat frame (x port, y up, z forward): { bow, stern }
//   dmgK        integrity lost per m/s of closing speed over the free bump (a fibreglass yacht is fragile)
//   model       an imported hull (Boats.loadBoatGeometry fitting) or null for a procedural barge
//   cargo       procedural barges: 'containers' | 'none'
export const VESSEL_TYPES = {
	flat: {
		id: 'flat', category: 'barge', label: 'Deck barge', short: 'Barge',
		length: 18, beam: 6, draft: 0.55, freeboard: 1.2, mass: 50000,
		ct: 0.010, cd: 1.1, cl: 3, skeg: 0.5, munk: 0.3, windage: 600, dmgK: 0.025,
		tow: { bow: [ 0, 1.75, 8.1 ], stern: [ 0, 1.75, - 8.1 ] },
		cargo: 'none', model: null, labelY: 3.2,
		names: [ 'Mud Hen', 'Flat Betty', 'Scow 12', 'Plank', 'Low Tide' ],
	},
	barge: {
		id: 'barge', category: 'barge', label: 'Container barge', short: 'Barge',
		length: 24, beam: 8, draft: 1.3, freeboard: 1.5, mass: 230000,
		ct: 0.011, cd: 1.1, cl: 3, skeg: 0.6, munk: 0.3, windage: 1500, dmgK: 0.02,
		tow: { bow: [ 0, 2.05, 10.9 ], stern: [ 0, 2.05, - 10.9 ] },
		cargo: 'containers', model: null, labelY: 7.4,
		names: [ 'Ironside 7', 'Big Dot', 'Harbour Mule', 'Stack Jack', 'Boxcar' ],
	},
	freighter: {
		id: 'freighter', category: 'ship', label: 'Coastal freighter', short: 'Freighter',
		length: 40, beam: 9.5, draft: 2.6, freeboard: 3.5, mass: 520000,
		ct: 0.0045, cd: 0.9, cl: 3.2, skeg: 1.0, munk: 0.3, windage: 4500, dmgK: 0.012,
		tow: { bow: [ 0, 6.2, 18.4 ], stern: [ 0, 3.4, - 18.6 ] },
		cargo: null, labelY: 15,
		// the Iron Kraken's hull (the fishing ship at 40 m), repainted: a red bottom, a dark green hull, cream upperworks
		model: {
			model: 'ship', up: 'y', fwd: 'z', length: 40, beam: 9.5, draft: 2.6,
			paint: [ [ 0.25, [ 0.32, 0.03, 0.02 ] ], [ 0.7, [ 0.55, 0.55, 0.52 ] ], [ 5.6, [ 0.02, 0.07, 0.045 ] ], [ 99, [ 0.62, 0.58, 0.48 ] ] ],
			paintBlend: 0.3,
			deckColor: [ 0.2, 0.17, 0.13 ], deckMinY: 0.25, deckMaxY: 8,
		},
		names: [ 'Coral Trader', 'Island Pride', 'Mary Jane Flynn', 'Southern Belle', 'Tern' ],
	},
	launch: {
		id: 'launch', category: 'disabled', label: 'Fishing launch', short: 'Launch',
		length: 14.4, beam: 5.7, draft: 0.75, freeboard: 1.6, mass: 26000,
		ct: 0.008, cd: 1.0, cl: 2.6, skeg: 0.8, munk: 0.3, windage: 900, dmgK: 0.04,
		tow: { bow: [ 0, 2.3, 6.6 ], stern: [ 0, 1.6, - 6.6 ] },
		cargo: null, labelY: 6.4,
		// the old fishing launch (the Crimson Corsair's hull, at her own size), in tired work-boat colours
		model: {
			model: 'oldboat', up: 'y', fwd: 'z', length: 14.4, beam: 5.7, draft: 0.75,
			paint: [ [ 0.1, [ 0.05, 0.03, 0.02 ] ], [ 0.3, [ 0.6, 0.58, 0.5 ] ], [ 1.15, [ 0.09, 0.2, 0.32 ] ], [ 99, [ 0.55, 0.52, 0.45 ] ] ],
			deckColor: [ 0.26, 0.17, 0.09 ],
		},
		names: [ 'Mary Lou', 'Salty Sue', 'Codfather', 'Knot Working', 'Lucky Lou' ],
	},
	sportfisher: {
		id: 'sportfisher', category: 'disabled', label: 'Sport-fisher', short: 'Yacht',
		length: 13.5, beam: 4.4, draft: 1.2, freeboard: 1.6, mass: 18000,
		ct: 0.006, cd: 0.9, cl: 2.4, skeg: 0.6, munk: 0.3, windage: 800, dmgK: 0.06,
		tow: { bow: [ 0, 2.2, 6.2 ], stern: [ 0, 1.2, - 6.0 ] },
		cargo: null, labelY: 6.2,
		model: { model: 'sportfisher', up: 'y', fwd: 'x', length: 13.5, beam: 4.4, draft: 1.2 },
		names: [ 'Reel Fortune', 'Fin & Tonic', 'Hooked', 'Tuna Turner', 'Wet Dream' ],
	},
	trawler: {
		id: 'trawler', category: 'disabled', label: 'Trawler', short: 'Trawler',
		length: 12.5, beam: 4.6, draft: 1.1, freeboard: 1.5, mass: 40000,
		ct: 0.008, cd: 1.0, cl: 2.8, skeg: 0.9, munk: 0.3, windage: 1000, dmgK: 0.03,
		tow: { bow: [ 0, 2.2, 5.6 ], stern: [ 0, 1.7, - 5.7 ] },
		cargo: null, labelY: 7.2,
		model: { model: 'trawler', up: 'y', fwd: 'x', length: 12.5, beam: 4.6, draft: 1.1 },
		names: [ 'Northern Star', 'Sea Biscuit', 'Bait & Switch', 'Marlin Mary', 'Reel Deal' ],
	},
};

export const VESSEL_IDS = Object.keys( VESSEL_TYPES );

// where a line can go on a vessel: bow and stern on every one; barges and ships have bitts on both sides too,
// fore and aft (a tug works a ship from her shoulders and quarters, or lies alongside on two lines)
export const BITT_NAMES = { bow: 'bow', stern: 'stern', portBow: 'port bow', stbdBow: 'starboard bow', portQtr: 'port quarter', stbdQtr: 'starboard quarter' };

// the towline (Phase 1: one grade, the winch upgrades of Phase 3 scale it)
export const TOWLINE = {
	mbl: 60000, // N: minimum breaking load of the stock hawser (about 2.3x the lobster boat's bollard pull)
	minLength: 6, // m: hove right in
	maxLength: 60, // m: all of it paid out
	stretchAtBreak: 0.15, // a nylon-polyester hawser stretches about a seventh of its length before it parts: a
	//                       full-speed snatch from slack parts the stock line, a half-speed one doesn't
	zeta: 0.2, // damping ratio of the line's spring (nylon is lively)
	heaveRate: 1.2, // m/s the winch heaves in (slowing under load, stalling past winchPull)
	payRate: 2.0, // m/s it pays out
	winchPull: 0.55, // x mbl: the most the winch drum can heave against
	reach: 16, // m from the tow hook to a vessel's tow point to make fast
	relSpeed: 2.5, // m/s: the most the two can be moving apart (or together) to get a line across
};

// Phase 2: the bow line, from a bitt on the tug's foredeck: a short, stout line (the same rope) for working a
// ship push-pull (bow against her side, pushing ahead, pulling astern on the line) or lying alongside her on two
// lines. Its capstan heaves and pays out like the winch when it is the only line out.
export const BOWLINE = { minLength: 2, maxLength: 15, reach: 8 };
