// Gear and upgrade data for Water Wars. Everything the game reads goes through
// gearStats( state.upgrades ), so buying a level is just state.upgrades[ key ]++ and the stats follow.
//
// Each track: levels[ 0 ] is what you start with; cost is the price of that level (0 for the first); rank (Water
// Tug, the refit's best levels) is the rank it needs (Career.js RANKS index).
// `cat` groups the tracks into the shop's tabs: 'boat' (the Refit tab), 'fishing', 'diving'. (Water Tug: the Water
// Wars weapons, the harpoon and the salvage gear for plunder are gone; Phase 3 made the boat tab the tug's refit.)
export const UPGRADES = {
	// ---------------------------------------------------------------- fishing
	line: { cat: 'fishing', name: 'Fishing line', levels: [
		{ cost: 0, label: '8 lb mono', lineKg: 7 },
		{ cost: 60, label: '15 lb mono', lineKg: 13 },
		{ cost: 180, label: '30 lb braid', lineKg: 26 },
		{ cost: 450, label: '60 lb braid', lineKg: 50 },
		{ cost: 1100, label: '130 lb big-game braid', lineKg: 110 },
		{ cost: 15000, label: '200 lb Dyneema', lineKg: 180 },
		{ cost: 60000, label: '400 lb titanium leader line', lineKg: 300 },
	] },
	reel: { cat: 'fishing', name: 'Reel', levels: [
		{ cost: 0, label: 'Old spinning reel', reelSpeed: 1.1 },
		{ cost: 90, label: 'Smooth spinning reel', reelSpeed: 1.6 },
		{ cost: 320, label: 'Conventional reel', reelSpeed: 2.2 },
		{ cost: 900, label: 'Two-speed big-game reel', reelSpeed: 3.0 },
		{ cost: 12000, label: 'Electric big-game reel', reelSpeed: 4.0 },
		{ cost: 45000, label: 'Hydraulic winch reel', reelSpeed: 5.5 },
	] },
	rod: { cat: 'fishing', name: 'Rod', levels: [
		{ cost: 0, label: 'Hand-me-down rod', castM: 22 },
		{ cost: 75, label: '7 ft graphite rod', castM: 32 },
		{ cost: 260, label: '9 ft surf rod', castM: 45 },
		{ cost: 750, label: '12 ft carbon surf rod', castM: 60 },
		{ cost: 9000, label: 'Tournament carbon rod', castM: 75 },
		{ cost: 30000, label: 'Pro offshore rod', castM: 95 },
	] },
	fishFinder: { cat: 'fishing', name: 'Fish finder', levels: [
		{ cost: 0, label: 'None', finder: false },
		{ cost: 250, label: 'Fish finder (depth and fish on the HUD)', finder: true },
	] },
	lights: { cat: 'fishing', name: 'Deck lights', levels: [
		{ cost: 0, label: 'Nav lights only', deckLights: false },
		{ cost: 140, label: 'Deck floodlights for night fishing', deckLights: true },
	] },
	// better bait brings the rare fish: scales the chance of rare / epic / legendary bites
	bait: { cat: 'fishing', name: 'Bait & lures', levels: [
		{ cost: 0, label: 'Bread and worms', luck: 1 },
		{ cost: 5000, label: 'Live shrimp', luck: 1.15 },
		{ cost: 20000, label: 'Live ballyhoo', luck: 1.35 },
		{ cost: 60000, label: 'Custom trolling lures', luck: 1.6 },
		{ cost: 150000, label: 'Legendary lure spread', luck: 2 },
	] },
	// rod holders on the stern (Water Wars 1.8): extra rods that fish astern while the boat is stopped;
	// press B when one bends over to take the fish onto your rod (src/game/SternRods.js)
	rodHolders: { cat: 'fishing', name: 'Stern rod holders', levels: [
		{ cost: 0, label: 'None', sternRods: 0 },
		{ cost: 8000, label: 'Stern rod holder', sternRods: 1 },
		{ cost: 35000, label: 'Twin stern rod holders', sternRods: 2 },
		{ cost: 90000, label: 'Three-rod trolling spread', sternRods: 3 },
	] },
	// a trawl net (Water Wars 1.13.5): N at sea puts it out astern and hauls it back in. Towed slowly it fills
	// with fish, crabs, lobster and squid, and now and then a dolphin, seal, turtle or manatee that has to
	// be thrown back before the catch can be kept (src/game/Trawl.js). netSize: creatures a haul holds;
	// netRate: how fast it fills
	trawl: { cat: 'fishing', name: 'Trawl net', levels: [
		{ cost: 0, label: 'None', trawlNet: 0, netSize: 0, netRate: 0 },
		{ cost: 30000, label: 'Small otter trawl', trawlNet: 1, netSize: 8, netRate: 1 },
		{ cost: 90000, label: 'Twin-rig trawl', trawlNet: 2, netSize: 12, netRate: 1.25 },
		{ cost: 220000, label: 'Deep-sea factory trawl', trawlNet: 3, netSize: 18, netRate: 1.6 },
	] },
	// chum in the water: fish bite sooner
	chum: { cat: 'fishing', name: 'Chum', levels: [
		{ cost: 0, label: 'None', biteMul: 1 },
		{ cost: 3000, label: 'Chum bucket', biteMul: 0.8 },
		{ cost: 12000, label: 'Chum slick', biteMul: 0.65 },
		{ cost: 40000, label: 'Automatic chum dispenser', biteMul: 0.5 },
	] },

	// ---------------------------------------------------------------- diving (Water Wars 1.19: src/game/Diving.js)
	// airS: seconds of air; diveMul: swimming speed x; depthRating: m, below which the air goes 3x as fast
	scuba: { cat: 'diving', name: 'Scuba gear', levels: [
		{ cost: 0, label: 'Holding your breath', airS: 35, diveMul: 1, depthRating: 15 },
		{ cost: 2500, label: 'Mask, snorkel and fins', airS: 55, diveMul: 1.25, depthRating: 20 },
		{ cost: 12000, label: 'Scuba tank', airS: 150, diveMul: 1.4, depthRating: 40 },
		{ cost: 40000, label: 'Twin tanks and a dive computer', airS: 300, diveMul: 1.6, depthRating: 70 },
		{ cost: 120000, label: 'Closed-circuit rebreather', airS: 600, diveMul: 1.8, depthRating: 100 },
	] },

	// ---------------------------------------------------------------- the tug's refit (Water Tug, Phase 3)
	// fitted to each tug separately (BOAT_TRACKS): Engine Power, Winch Cable Strength, Hull Armour, Fuel Capacity,
	// and damage control. speedMul: x power (BoatCatalog.applyBoat: the bollard pull, a little top speed);
	// lineMul: x the hawser's breaking load (on top of the tug's own rating). The economy pass: the second-best
	// level of each track needs the rank of Harbour Pilot, the best one Salvage Master, so the last two ranks open something
	engine: { cat: 'boat', name: 'Engine power', levels: [
		{ cost: 0, label: 'Tired diesel', speedMul: 1 },
		{ cost: 2000, label: 'Rebuilt diesel', speedMul: 1.15 },
		{ cost: 5000, label: 'Turbo diesel', speedMul: 1.3 },
		{ cost: 12000, label: 'Twin turbo diesels', speedMul: 1.5 },
		{ cost: 30000, label: 'High-output diesels', speedMul: 1.75 },
		{ cost: 80000, label: 'Diesel-electric hybrid', speedMul: 2.0, rank: 4 },
		{ cost: 200000, label: 'Twin power packs', speedMul: 2.25, rank: 5 },
	] },
	winch: { cat: 'boat', name: 'Winch cable', levels: [
		{ cost: 0, label: 'Manila hawser', lineMul: 1 },
		{ cost: 3000, label: 'Polyester hawser', lineMul: 1.35 },
		{ cost: 12000, label: 'Nylon hawser', lineMul: 1.8 },
		{ cost: 40000, label: 'Steel wire towline', lineMul: 2.4, rank: 4 },
		{ cost: 110000, label: 'Dyneema hawser', lineMul: 3.2, rank: 5 },
	] },
	armor: { cat: 'boat', name: 'Hull armour', levels: [
		{ cost: 0, label: 'Standard plating', hullHP: 100 },
		{ cost: 1500, label: 'Doubled plating', hullHP: 160 },
		{ cost: 4000, label: 'Steel bow plates', hullHP: 250 },
		{ cost: 10000, label: 'Full steel cladding', hullHP: 400 },
		{ cost: 25000, label: 'Ice-class plating', hullHP: 650 },
		{ cost: 60000, label: 'Reinforced double hull', hullHP: 1000, rank: 4 },
		{ cost: 150000, label: 'Salvage-grade hull', hullHP: 1600, rank: 5 },
	] },
	fuel: { cat: 'boat', name: 'Fuel capacity', levels: [
		{ cost: 0, label: 'Stock tank', fuelL: 120 },
		{ cost: 1000, label: 'Day tank', fuelL: 240 },
		{ cost: 2500, label: 'Twin tanks', fuelL: 450 },
		{ cost: 6000, label: 'Long-range tanks', fuelL: 900 },
		{ cost: 15000, label: 'Expedition tanks', fuelL: 1800, rank: 4 },
		{ cost: 40000, label: 'Ocean-going tanks', fuelL: 3600, rank: 5 },
	] },
	pumps: { cat: 'boat', name: 'Damage control', levels: [
		{ cost: 0, label: 'A bucket', repairHPs: 0 },
		{ cost: 2500, label: 'Bilge pump and patch kit (slow self-repair)', repairHPs: 0.6 },
		{ cost: 7000, label: 'Damage-control crew (self-repair)', repairHPs: 1.6 },
		{ cost: 18000, label: 'Sealed compartments (fast self-repair)', repairHPs: 3.5 },
		{ cost: 50000, label: 'Repair drones (rapid self-repair)', repairHPs: 7, rank: 4 },
		{ cost: 120000, label: 'Self-sealing hull', repairHPs: 14, rank: 5 },
	] },
	// the fish hold is fitted to the boat too, but it's fishing gear: the Fishing tab
	hold: { cat: 'fishing', name: 'Fish hold', levels: [
		{ cost: 0, label: 'Cooler', holdKg: 30 },
		{ cost: 120, label: 'Ice chest', holdKg: 70 },
		{ cost: 400, label: 'Insulated fish hold', holdKg: 160 },
		{ cost: 1200, label: 'Refrigerated hold', holdKg: 320 },
		{ cost: 15000, label: 'Blast-freezer hold', holdKg: 600 },
		{ cost: 50000, label: 'Factory-ship hold', holdKg: 1200 },
	] },
};

export const CATEGORIES = [
	{ id: 'boat', name: 'Refit' },
	{ id: 'fishing', name: 'Fishing' },
	{ id: 'diving', name: 'Diving' },
];

export const FUEL_PRICE = 20; // $ per litre of diesel (Water Wars 1.6: was $1.50)
export const REPAIR_PRICE = 25; // $ per hull point (Water Tug's economy pass: was $2, a knock now costs something)
// litres per second at the helm: idle plus a lot more at full rpm, times the engine's power (more
// power burns more: engine upgrades and bigger tugs). Water Wars 1.8.3: ~20% thirstier. Water Tug's economy pass:
// three times the burn and three times the tanks, so diesel is about a tenth of a job's pay and the stock tank
// still lasts ~20 min flat out
export function fuelBurn( rpm, power = 1 ) {

	return ( 0.009 + 0.087 * rpm * rpm ) * power;

}

// next level of a track, or null when maxed
export function nextLevel( upgrades, key ) {

	const lv = UPGRADES[ key ].levels;
	const i = ( upgrades[ key ] | 0 ) + 1;
	return i < lv.length ? { index: i, ...lv[ i ] } : null;

}

// Water Wars 1.11: everything fitted to a boat (engine, armour, hold, tanks, pumps, the fish finder, deck
// lights, stern rod holders) is bought for each boat separately; your own
// tackle (rod, reel, line, bait, chum) goes with you onto every boat
export const CAPTAIN_TRACKS = new Set( [ 'line', 'reel', 'rod', 'bait', 'chum', 'scuba' ] );
export const isBoatTrack = ( key ) => !! UPGRADES[ key ] && ! CAPTAIN_TRACKS.has( key );
export const BOAT_TRACKS = Object.keys( UPGRADES ).filter( isBoatTrack );

export function defaultUpgrades() {

	const u = {};
	for ( const k in UPGRADES ) u[ k ] = 0;
	return u;

}

// merged stats of the current levels
export function gearStats( upgrades ) {

	const s = {};
	for ( const k in UPGRADES ) {

		const lv = UPGRADES[ k ].levels;
		const i = Math.max( 0, Math.min( lv.length - 1, upgrades[ k ] | 0 ) );
		for ( const [ key, v ] of Object.entries( lv[ i ] ) ) if ( key !== 'cost' && key !== 'label' && key !== 'rank' ) s[ key ] = v;

	}

	return s;

}
